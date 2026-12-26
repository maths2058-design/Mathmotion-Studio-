import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftToLine,
  ArrowRightToLine,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  GitBranch,
  Link2,
  Lock,
  Magnet,
  Maximize2,
  Pause,
  Play,
  Scissors,
  SkipBack,
  SkipForward,
  Sparkles,
  Trash2,
  Unlock,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  clampEditorNumber,
  computeSyncWarnings,
  evaluateClipSpeedAtSourceSec,
  getClipTimelineDuration,
  getTrackIncompatibilityReason,
  isTrackCompatible,
  sanitizeSpeedKeys,
  type EditorClip,
  type EditorEaseKind,
  type EditorMarker,
  type EditorState,
  type EditorSyncWarning,
  type EditorTrack,
  type EditorTrackId,
  type SpeedKey,
} from '../../../shared/editorTypes';
import {
  applyMovedClipsToState,
  formatShortSec,
  formatTimecode,
  getTimelineEndSec,
  snapTimelineTime,
} from './editorHistory';

const TRACK_HEADER_WIDTH = 176;
const ROW_HEIGHT = 50;
const SPEED_SNAP_PRESETS = [0.25, 0.5, 1.0, 2.0, 4.0];

interface EditorTimelineProps {
  editor: EditorState;
  playheadSec: number;
  isPlaying: boolean;
  selectedClipIds: Set<string>;
  onChangePlayhead: (sec: number) => void;
  onTogglePlay: () => void;
  onStepFrame: (dir: -1 | 1) => void;
  onSelectClips: (ids: Set<string>) => void;
  onLivePreviewEditor: (next: EditorState) => void;
  onCommitEditor: (next: EditorState, label: string) => void;
  onSplitAtPlayhead: () => void;
  onCutLeftAtPlayhead: () => void;
  onCutRightAtPlayhead: () => void;
  onDeleteSelection: (ripple: boolean) => void;
  onSplitAtMark: () => void;
  onAddMarker: () => void;
  onFixSyncWarning: (w: EditorSyncWarning) => void;
  onZoomToSelection: () => void;
  onZoomToFit: () => void;
  onUpdateTrack: (trackId: EditorTrackId, patch: Partial<EditorTrack>) => void;
  onUpdateSettings: (patch: Partial<EditorState['settings']>) => void;
}

type DragOpState =
  | { type: 'playhead' }
  | { type: 'marker'; markerId: string; baseState: EditorState }
  | {
      type: 'move';
      anchorClipId: string;
      baseState: EditorState;
      startX: number;
      startY: number;
      movingIds: string[];
      origStarts: Map<string, { startSec: number; track: EditorTrackId }>;
      ghostStartSec: number;
      ghostEndSec: number;
      cursorX: number;
      cursorY: number;
      forbiddenReason: string;
    }
  | {
      type: 'trim';
      edge: 'left' | 'right';
      clipId: string;
      baseState: EditorState;
      startX: number;
      origClip: EditorClip;
      cursorX: number;
      cursorY: number;
    }
  | {
      type: 'stretch';
      clipId: string;
      baseState: EditorState;
      startX: number;
      origClip: EditorClip;
      liveSpeed: number;
      cursorX: number;
      cursorY: number;
    }
  | {
      type: 'speedKey';
      clipId: string;
      keyIndex: number;
      baseState: EditorState;
      laneRect: DOMRect;
    }
  | {
      type: 'marquee';
      startX: number;
      startY: number;
      curX: number;
      curY: number;
    };

export const EditorTimeline: React.FC<EditorTimelineProps> = ({
  editor,
  playheadSec,
  isPlaying,
  selectedClipIds,
  onChangePlayhead,
  onTogglePlay,
  onStepFrame,
  onSelectClips,
  onLivePreviewEditor,
  onCommitEditor,
  onSplitAtPlayhead,
  onCutLeftAtPlayhead,
  onCutRightAtPlayhead,
  onDeleteSelection,
  onSplitAtMark,
  onAddMarker,
  onFixSyncWarning,
  onZoomToSelection,
  onZoomToFit,
  onUpdateTrack,
  onUpdateSettings,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const trackAreaRef = useRef<HTMLDivElement>(null);
  const latestEditorRef = useRef(editor);
  latestEditorRef.current = editor;

  const [viewportWidth, setViewportWidth] = useState(900);
  const [scrollLeft, setScrollLeft] = useState(0);
  const [snapGuideSec, setSnapGuideSec] = useState<number | null>(null);
  const [voiceMarkGuideSec, setVoiceMarkGuideSec] = useState<number | null>(null);
  const [showSpeedCurve, setShowSpeedCurve] = useState(false);
  const [selectedSpeedKeyIdx, setSelectedSpeedKeyIdx] = useState<number | null>(null);
  const [dragOp, setDragOp] = useState<DragOpState | null>(null);

  const dragOpRef = useRef<DragOpState | null>(null);
  dragOpRef.current = dragOp;

  const pxPerSec = clampEditorNumber(editor.settings.zoomPxPerSec, 8, 260, 44);
  const timelineEndSec = getTimelineEndSec(editor);
  // Allow extra runway when moving a clip past right edge
  const dragExtraRunway = dragOp?.type === 'move' ? Math.max(timelineEndSec, dragOp.ghostEndSec + 6) : timelineEndSec;
  const totalWidthPx = Math.max(
    viewportWidth - TRACK_HEADER_WIDTH,
    Math.ceil(dragExtraRunway * pxPerSec) + 220
  );

  const tracksOrdered = useMemo(
    () => [...editor.tracks].sort((a, b) => a.order - b.order),
    [editor.tracks]
  );
  const trackRowIndex = useMemo(() => {
    const map = new Map<EditorTrackId, number>();
    tracksOrdered.forEach((t, idx) => map.set(t.id, idx));
    return map;
  }, [tracksOrdered]);

  const syncWarnings = useMemo(
    () => computeSyncWarnings(editor.clips, editor.markers, editor.settings.syncWarnThresholdSec),
    [editor.clips, editor.markers, editor.settings.syncWarnThresholdSec]
  );

  // Map overlapped tail seconds on scene clips so timeline renders a red hatch indicator
  const overlapTailBySceneId = useMemo(() => {
    const map = new Map<string, { cutAtSec: number; overlapSec: number; hasCrossDissolve: boolean }>();
    const scenes = editor.clips
      .filter((c) => c.kind === 'scene' && !c.muted)
      .sort((a, b) => a.startSec - b.startSec);
    for (let i = 0; i < scenes.length - 1; i++) {
      const cur = scenes[i];
      const nxt = scenes[i + 1];
      const curEnd = cur.startSec + getClipTimelineDuration(cur);
      const ov = curEnd - nxt.startSec;
      if (ov > 0.05) {
        map.set(cur.id, {
          cutAtSec: nxt.startSec,
          overlapSec: ov,
          hasCrossDissolve: Boolean(cur.crossDissolveSec && cur.crossDissolveSec >= 0.3),
        });
      }
    }
    return map;
  }, [editor.clips]);

  // Measure viewport width for virtualization
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const measure = () => setViewportWidth(Math.max(320, el.clientWidth));
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  const visStartSec = Math.max(0, (scrollLeft - TRACK_HEADER_WIDTH) / pxPerSec - 3);
  const visEndSec = Math.max(visStartSec + 5, (scrollLeft + viewportWidth) / pxPerSec + 3);

  const visibleClipsByTrack = useMemo(() => {
    const grouped = new Map<EditorTrackId, EditorClip[]>();
    for (const tr of tracksOrdered) grouped.set(tr.id, []);
    for (const c of editor.clips) {
      const cEnd = c.startSec + getClipTimelineDuration(c);
      if (selectedClipIds.has(c.id) || (cEnd >= visStartSec && c.startSec <= visEndSec)) {
        const list = grouped.get(c.track);
        if (list) list.push(c);
      }
    }
    return grouped;
  }, [editor.clips, tracksOrdered, visStartSec, visEndSec, selectedClipIds]);

  const timeFromClientX = (clientX: number): number => {
    const el = scrollRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const xInTrack = clientX - rect.left + el.scrollLeft - TRACK_HEADER_WIDTH;
    return Math.max(0, xInTrack / pxPerSec);
  };

  // Edge auto-scroll + requestAnimationFrame-throttled pointer drag + Escape cancel
  useEffect(() => {
    if (!dragOp) return;

    let rafId = 0;
    let pendingEvent: PointerEvent | null = null;
    let scrollRafId = 0;

    const autoScrollLoop = () => {
      const op = dragOpRef.current;
      const el = scrollRef.current;
      if (op && el && (op.type === 'move' || op.type === 'trim' || op.type === 'stretch')) {
        const rect = el.getBoundingClientRect();
        const cx = 'cursorX' in op ? op.cursorX : 0;
        const leftEdge = rect.left + TRACK_HEADER_WIDTH + 24;
        const rightEdge = rect.right - 28;
        if (cx > rightEdge) {
          el.scrollLeft += Math.min(28, (cx - rightEdge) * 0.45);
          setScrollLeft(el.scrollLeft);
        } else if (cx < leftEdge && el.scrollLeft > 0) {
          el.scrollLeft = Math.max(0, el.scrollLeft - Math.min(28, (leftEdge - cx) * 0.45));
          setScrollLeft(el.scrollLeft);
        }
      }
      scrollRafId = requestAnimationFrame(autoScrollLoop);
    };
    scrollRafId = requestAnimationFrame(autoScrollLoop);

    const processPointerMove = (e: PointerEvent) => {
      const op = dragOpRef.current;
      if (!op) return;
      const altFree = e.altKey;

      if (op.type === 'playhead') {
        const raw = timeFromClientX(e.clientX);
        const snap = snapTimelineTime({
          rawSec: raw,
          state: latestEditorRef.current,
          playheadSec: raw,
          zoomPxPerSec: pxPerSec,
          altFree,
        });
        setSnapGuideSec(snap.guideSec);
        onChangePlayhead(snap.snappedSec);
        return;
      }

      if (op.type === 'marker') {
        const raw = timeFromClientX(e.clientX);
        const snap = snapTimelineTime({
          rawSec: raw,
          state: op.baseState,
          playheadSec,
          zoomPxPerSec: pxPerSec,
          altFree,
        });
        setSnapGuideSec(snap.guideSec);
        onLivePreviewEditor({
          ...op.baseState,
          markers: op.baseState.markers.map((m) =>
            m.id === op.markerId ? { ...m, timeSec: Number(snap.snappedSec.toFixed(2)) } : m
          ),
        });
        return;
      }

      if (op.type === 'move') {
        const dxSec = (e.clientX - op.startX) / pxPerSec;
        const anchorOrig = op.origStarts.get(op.anchorClipId)!;
        const anchorClip = op.baseState.clips.find((c) => c.id === op.anchorClipId)!;
        const rawAnchorStart = Math.max(0, anchorOrig.startSec + dxSec);
        const excludeSet = new Set(op.movingIds);

        // Find matching scene_mark when dragging a voice clip so teacher sees & snaps to its exact mark
        let matchedSceneMarkSec: number | null = null;
        const extraCandidates: number[] = [];
        if (anchorClip.kind === 'voice' && typeof anchorClip.blockIndex === 'number') {
          const blockMarks = op.baseState.markers.filter(
            (m) => m.kind === 'scene_mark' && m.blockIndex === anchorClip.blockIndex
          );
          const sIdx = anchorClip.sentenceIndex ?? 0;
          const exact =
            blockMarks.find((m) => m.sentenceIndex === sIdx) ??
            blockMarks.find((m) => m.markNumber === sIdx + 1) ??
            blockMarks[sIdx] ??
            null;
          if (exact) {
            matchedSceneMarkSec = exact.timeSec;
            extraCandidates.push(exact.timeSec);
          }
        }
        setVoiceMarkGuideSec(matchedSceneMarkSec);

        const snap = snapTimelineTime({
          rawSec: rawAnchorStart,
          state: op.baseState,
          playheadSec,
          excludeClipIds: excludeSet,
          zoomPxPerSec: pxPerSec,
          altFree,
          extraCandidates,
        });
        setSnapGuideSec(snap.guideSec);
        let appliedDelta = snap.snappedSec - anchorOrig.startSec;

        for (const id of op.movingIds) {
          const orig = op.origStarts.get(id)!;
          if (orig.startSec + appliedDelta < 0) appliedDelta = -orig.startSec;
        }

        // Cross-track drop check + incompatibility tooltip
        let targetAnchorTrack = anchorOrig.track;
        let forbiddenReason = '';
        if (trackAreaRef.current) {
          const rect = trackAreaRef.current.getBoundingClientRect();
          const rowIdx = Math.floor((e.clientY - rect.top) / ROW_HEIGHT);
          const hoveredTrack = tracksOrdered[rowIdx];
          if (hoveredTrack && hoveredTrack.id !== anchorOrig.track) {
            if (hoveredTrack.locked) {
              forbiddenReason = `${hoveredTrack.name} is locked.`;
            } else if (isTrackCompatible(anchorClip.kind, hoveredTrack.id)) {
              targetAnchorTrack = hoveredTrack.id;
            } else {
              forbiddenReason = getTrackIncompatibilityReason(anchorClip.kind, hoveredTrack.id);
            }
          }
        }

        const deltas = new Map<string, { startSec: number; track: EditorTrackId }>();
        for (const id of op.movingIds) {
          const orig = op.origStarts.get(id)!;
          deltas.set(id, {
            startSec: Number(Math.max(0, orig.startSec + appliedDelta).toFixed(2)),
            track: id === op.anchorClipId ? targetAnchorTrack : orig.track,
          });
        }

        const anchorNewStart = Number(Math.max(0, anchorOrig.startSec + appliedDelta).toFixed(2));
        const anchorDur = getClipTimelineDuration(anchorClip);
        const anchorOrigEnd = anchorOrig.startSec + anchorDur;
        const nextState = applyMovedClipsToState({
          baseState: op.baseState,
          movedClipDeltas: deltas,
          anchorDeltaSec: appliedDelta,
          anchorOriginalEndSec: anchorOrigEnd,
          anchorTrack: anchorOrig.track,
        });
        onLivePreviewEditor(nextState);
        setDragOp((prev) =>
          prev && prev.type === 'move'
            ? {
                ...prev,
                ghostStartSec: anchorNewStart,
                ghostEndSec: Number((anchorNewStart + anchorDur).toFixed(2)),
                cursorX: e.clientX,
                cursorY: e.clientY,
                forbiddenReason,
              }
            : prev
        );
        return;
      }

      if (op.type === 'stretch') {
        const dxSec = (e.clientX - op.startX) / pxPerSec;
        const c = op.origClip;
        const origDur = getClipTimelineDuration(c);
        const srcSpan = Math.max(0.1, c.outSec - c.inSec);
        const targetDur = Math.max(0.25, origDur + dxSec);
        const minSpd = c.kind === 'voice' ? 0.5 : 0.25;
        const maxSpd = c.kind === 'voice' ? 2.0 : 4.0;
        let nextSpd = clampEditorNumber(srcSpan / targetDur, minSpd, maxSpd, 1.0);

        // Snap speed within 3% to clean presets (0.25, 0.5, 1, 2, 4)
        for (const preset of SPEED_SNAP_PRESETS) {
          if (preset >= minSpd && preset <= maxSpd && Math.abs(nextSpd - preset) / preset <= 0.03) {
            nextSpd = preset;
            break;
          }
        }
        nextSpd = Number(nextSpd.toFixed(2));

        const nextClip: EditorClip = {
          ...c,
          speed: nextSpd,
          speedKeys: undefined,
          holdSec: 0,
          extendMode: 'speed',
        };
        onLivePreviewEditor({
          ...op.baseState,
          clips: op.baseState.clips.map((x) => (x.id === c.id ? nextClip : x)),
        });
        setDragOp((prev) =>
          prev && prev.type === 'stretch'
            ? { ...prev, liveSpeed: nextSpd, cursorX: e.clientX, cursorY: e.clientY }
            : prev
        );
        return;
      }

      if (op.type === 'trim') {
        const dxSec = (e.clientX - op.startX) / pxPerSec;
        const c = op.origClip;
        const spd = clampEditorNumber(c.speed, 0.25, 4.0, 1.0);
        const origDur = getClipTimelineDuration(c);

        if (op.edge === 'left') {
          const maxShiftRight = Math.max(0, origDur - 0.15);
          const minShiftLeft =
            c.kind === 'annotation' || c.kind === 'caption'
              ? -c.startSec
              : Math.max(-c.startSec, -c.inSec / spd);
          const delta = Math.max(minShiftLeft, Math.min(maxShiftRight, dxSec));
          const rawStart = c.startSec + delta;
          const snap = snapTimelineTime({
            rawSec: rawStart,
            state: op.baseState,
            playheadSec,
            excludeClipIds: new Set([c.id]),
            zoomPxPerSec: pxPerSec,
            altFree,
          });
          setSnapGuideSec(snap.guideSec);
          const actualDelta = snap.snappedSec - c.startSec;
          const nextIn =
            c.kind === 'annotation' || c.kind === 'caption'
              ? c.inSec
              : clampEditorNumber(c.inSec + actualDelta * spd, 0, Math.max(0, c.outSec - 0.1), c.inSec);
          const nextOut =
            c.kind === 'annotation' || c.kind === 'caption'
              ? Math.max(0.2, c.outSec - actualDelta)
              : c.outSec;
          const nextClip: EditorClip = {
            ...c,
            startSec: Number(Math.max(0, snap.snappedSec).toFixed(2)),
            inSec: Number(nextIn.toFixed(2)),
            outSec: Number(nextOut.toFixed(2)),
          };
          onLivePreviewEditor({
            ...op.baseState,
            clips: op.baseState.clips.map((x) => (x.id === c.id ? nextClip : x)),
          });
        } else {
          const rawEnd = Math.max(c.startSec + 0.15, c.startSec + origDur + dxSec);
          const snap = snapTimelineTime({
            rawSec: rawEnd,
            state: op.baseState,
            playheadSec,
            excludeClipIds: new Set([c.id]),
            zoomPxPerSec: pxPerSec,
            altFree,
          });
          setSnapGuideSec(snap.guideSec);
          const nextDur = Math.max(0.15, snap.snappedSec - c.startSec);

          let nextOut = c.outSec;
          let nextHold = c.holdSec;
          let nextMediaDur = c.mediaDurationSec;

          if (c.kind === 'annotation' || c.kind === 'caption') {
            nextOut = c.inSec + nextDur;
            nextMediaDur = Math.max(c.mediaDurationSec, nextOut);
          } else {
            const maxPlayDur = Math.max(0.05, (c.mediaDurationSec - c.inSec) / spd);
            if (nextDur <= maxPlayDur) {
              nextOut = clampEditorNumber(
                c.inSec + nextDur * spd,
                c.inSec + 0.05,
                c.mediaDurationSec,
                c.mediaDurationSec
              );
              nextHold = 0;
            } else if (c.kind === 'scene') {
              nextOut = c.mediaDurationSec;
              nextHold = Math.max(0, nextDur - maxPlayDur);
            } else {
              nextOut = c.mediaDurationSec;
            }
          }

          const nextClip: EditorClip = {
            ...c,
            outSec: Number(nextOut.toFixed(2)),
            holdSec: Number(nextHold.toFixed(2)),
            mediaDurationSec: Number(nextMediaDur.toFixed(2)),
          };
          onLivePreviewEditor({
            ...op.baseState,
            clips: op.baseState.clips.map((x) => (x.id === c.id ? nextClip : x)),
          });
        }
        setDragOp((prev) =>
          prev && prev.type === 'trim' ? { ...prev, cursorX: e.clientX, cursorY: e.clientY } : prev
        );
        return;
      }

      if (op.type === 'speedKey') {
        const target = op.baseState.clips.find((c) => c.id === op.clipId);
        if (!target || !target.speedKeys?.[op.keyIndex]) return;
        const rect = op.laneRect;
        const relX = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
        const relY = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
        const newT = Number((target.inSec + relX * Math.max(0.05, target.outSec - target.inSec)).toFixed(2));
        // Top of lane = 4.0x, bottom = 0.25x (log-ish curve for comfortable control around 1.0x)
        const newSpd = Number(clampEditorNumber(4.0 * Math.pow(0.25 / 4.0, relY), 0.25, 4.0, 1.0).toFixed(2));

        const updatedKeys = target.speedKeys.map((k, idx) =>
          idx === op.keyIndex ? { ...k, t: newT, speed: newSpd } : k
        );
        onLivePreviewEditor({
          ...op.baseState,
          clips: op.baseState.clips.map((c) =>
            c.id === target.id ? { ...c, speedKeys: sanitizeSpeedKeys(updatedKeys, c.mediaDurationSec) } : c
          ),
        });
        return;
      }

      if (op.type === 'marquee') {
        setDragOp((prev) =>
          prev && prev.type === 'marquee' ? { ...prev, curX: e.clientX, curY: e.clientY } : prev
        );
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      pendingEvent = e;
      if (!rafId) {
        rafId = requestAnimationFrame(() => {
          rafId = 0;
          if (pendingEvent) {
            processPointerMove(pendingEvent);
            pendingEvent = null;
          }
        });
      }
    };

    const handlePointerUp = () => {
      if (rafId) cancelAnimationFrame(rafId);
      cancelAnimationFrame(scrollRafId);
      const op = dragOpRef.current;
      setSnapGuideSec(null);
      setVoiceMarkGuideSec(null);
      if (!op) return;

      const cur = latestEditorRef.current;
      if (op.type === 'marker') {
        onCommitEditor(cur, 'Move Marker');
      } else if (op.type === 'move') {
        onCommitEditor(
          cur,
          op.movingIds.length > 1 ? `Move ${op.movingIds.length} Clips` : 'Move Clip'
        );
      } else if (op.type === 'trim') {
        onCommitEditor(cur, `Trim ${op.origClip.label}`);
      } else if (op.type === 'stretch') {
        onCommitEditor(cur, `Speed Stretch (${op.liveSpeed.toFixed(2)}x)`);
      } else if (op.type === 'speedKey') {
        onCommitEditor(cur, 'Edit Speed Ramp');
      } else if (op.type === 'marquee' && trackAreaRef.current) {
        const rect = trackAreaRef.current.getBoundingClientRect();
        const x1 = Math.min(op.startX, op.curX);
        const x2 = Math.max(op.startX, op.curX);
        const y1 = Math.min(op.startY, op.curY);
        const y2 = Math.max(op.startY, op.curY);
        if (x2 - x1 > 6 || y2 - y1 > 6) {
          const tStart = timeFromClientX(x1);
          const tEnd = timeFromClientX(x2);
          const nextSel = new Set<string>();
          for (const c of cur.clips) {
            const row = trackRowIndex.get(c.track);
            if (row === undefined) continue;
            const rowTop = rect.top + row * ROW_HEIGHT;
            const rowBot = rowTop + ROW_HEIGHT;
            const cEnd = c.startSec + getClipTimelineDuration(c);
            if (rowBot >= y1 && rowTop <= y2 && cEnd >= tStart && c.startSec <= tEnd) {
              nextSel.add(c.id);
            }
          }
          onSelectClips(nextSel);
        }
      }
      setDragOp(null);
    };

    const handleCancelKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dragOpRef.current) {
        e.preventDefault();
        const op = dragOpRef.current;
        if ('baseState' in op) {
          onLivePreviewEditor(op.baseState);
        }
        setSnapGuideSec(null);
        setVoiceMarkGuideSec(null);
        setDragOp(null);
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('keydown', handleCancelKey);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      cancelAnimationFrame(scrollRafId);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('keydown', handleCancelKey);
    };
  }, [Boolean(dragOp), onChangePlayhead, onCommitEditor, onLivePreviewEditor, onSelectClips, playheadSec, pxPerSec, trackRowIndex, tracksOrdered]);

  // Selected scene clip for optional SVG Speed Curve Lane
  const selectedSceneClip = useMemo(() => {
    if (!showSpeedCurve) return null;
    return (
      editor.clips.find((c) => c.kind === 'scene' && selectedClipIds.has(c.id)) ||
      editor.clips.find((c) => c.kind === 'scene') ||
      null
    );
  }, [showSpeedCurve, editor.clips, selectedClipIds]);

  const speedLaneRef = useRef<SVGSVGElement>(null);

  const rulerStepSec = pxPerSec < 16 ? 10 : pxPerSec < 35 ? 5 : pxPerSec < 80 ? 2 : 1;
  const ticks: number[] = [];
  for (let t = 0; t <= timelineEndSec; t += rulerStepSec) ticks.push(t);

  const marqueeBox =
    dragOp?.type === 'marquee' && trackAreaRef.current
      ? (() => {
          const rect = trackAreaRef.current.getBoundingClientRect();
          const left = Math.min(dragOp.startX, dragOp.curX) - rect.left;
          const top = Math.min(dragOp.startY, dragOp.curY) - rect.top;
          const width = Math.abs(dragOp.curX - dragOp.startX);
          const height = Math.abs(dragOp.curY - dragOp.startY);
          return { left, top, width, height };
        })()
      : null;

  const cycleEase = (e: EditorEaseKind): EditorEaseKind => {
    if (e === 'linear') return 'in';
    if (e === 'in') return 'out';
    if (e === 'out') return 'inOut';
    return 'linear';
  };

  return (
    <div className="relative flex flex-col border-t border-slate-200 bg-white select-none">
      {/* Transport & Wrapping Timeline Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-1.5">
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            aria-label="Jump to start"
            title="Start (Home)"
            onClick={() => onChangePlayhead(0)}
            className="rounded p-1.5 text-slate-700 hover:bg-slate-200 cursor-pointer"
          >
            <SkipBack className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            aria-label="Step 1 frame back"
            title="Step 1 Frame Back (Left Arrow)"
            onClick={() => onStepFrame(-1)}
            className="rounded p-1.5 text-slate-700 hover:bg-slate-200 cursor-pointer"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            aria-label={isPlaying ? 'Pause preview' : 'Play preview'}
            title="Play / Pause (Space / K)"
            onClick={onTogglePlay}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white hover:bg-slate-800 cursor-pointer"
          >
            {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 ml-0.5" />}
          </button>
          <button
            type="button"
            aria-label="Step 1 frame forward"
            title="Step 1 Frame Forward (Right Arrow)"
            onClick={() => onStepFrame(1)}
            className="rounded p-1.5 text-slate-700 hover:bg-slate-200 cursor-pointer"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            aria-label="Jump to end"
            title="End (End)"
            onClick={() => onChangePlayhead(Math.max(0, timelineEndSec - 4))}
            className="rounded p-1.5 text-slate-700 hover:bg-slate-200 cursor-pointer"
          >
            <SkipForward className="h-3.5 w-3.5" />
          </button>

          <span className="ml-2 font-mono text-xs font-medium text-slate-800 tabular-nums whitespace-nowrap">
            {formatTimecode(playheadSec)}{' '}
            <span className="text-slate-400">/ {formatTimecode(Math.max(playheadSec, timelineEndSec - 4))}</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            aria-label="Cut or split clip at playhead"
            onClick={onSplitAtPlayhead}
            title="Cut / Split clip at playhead (B)"
            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
          >
            <Scissors className="h-3.5 w-3.5" />
            <span>Cut / Split</span>
          </button>

          <button
            type="button"
            aria-label="Cut left side before playhead"
            onClick={onCutLeftAtPlayhead}
            title="Cut Left — trim start of clip up to playhead ([)"
            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
          >
            <ArrowLeftToLine className="h-3.5 w-3.5" />
            <span>Cut Left</span>
          </button>

          <button
            type="button"
            aria-label="Cut right side after playhead"
            onClick={onCutRightAtPlayhead}
            title="Cut Right — trim end of clip from playhead (])"
            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
          >
            <ArrowRightToLine className="h-3.5 w-3.5" />
            <span>Cut Right</span>
          </button>

          <button
            type="button"
            aria-label="Delete selected clips"
            disabled={selectedClipIds.size === 0}
            onClick={() => onDeleteSelection(false)}
            title="Delete selected clip (Del)"
            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-red-50 hover:text-red-700 disabled:opacity-40 cursor-pointer whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Delete</span>
          </button>

          <button
            type="button"
            aria-label="Ripple cut selected clips"
            disabled={selectedClipIds.size === 0}
            onClick={() => onDeleteSelection(true)}
            title="Ripple Cut — delete selected clip & close gap (Shift+Del)"
            className="inline-flex items-center gap-1 rounded border border-rose-200 bg-rose-50 px-2 py-1 text-xs font-medium text-rose-800 hover:bg-rose-100 disabled:opacity-40 cursor-pointer whitespace-nowrap"
          >
            <Scissors className="h-3.5 w-3.5" />
            <span>Ripple Cut</span>
          </button>

          <button
            type="button"
            aria-label="Split clip at nearest scene mark"
            onClick={onSplitAtMark}
            title="Split clip at nearest sentence mark (Shift+S)"
            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="h-3.5 w-3.5 text-blue-700" />
            <span>Split at mark</span>
          </button>

          <button
            type="button"
            aria-label="Add marker at playhead"
            onClick={onAddMarker}
            title="Add timeline cue marker (M)"
            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
          >
            <Bookmark className="h-3.5 w-3.5" />
            <span>Marker</span>
          </button>

          <button
            type="button"
            aria-label="Toggle magnetic snap"
            onClick={() => onUpdateSettings({ snapEnabled: !editor.settings.snapEnabled })}
            title="Toggle Magnetic Snapping (S · hold Alt while dragging to bypass)"
            className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-xs font-medium cursor-pointer whitespace-nowrap ${
              editor.settings.snapEnabled
                ? 'border-blue-300 bg-blue-50 text-blue-800'
                : 'border-slate-300 bg-white text-slate-600'
            }`}
          >
            <Magnet className="h-3.5 w-3.5" />
            <span>Snap</span>
          </button>

          <button
            type="button"
            aria-label="Toggle link voice to scene"
            onClick={() => onUpdateSettings({ linkVoiceToScene: !editor.settings.linkVoiceToScene })}
            title="Link voice to scene (when ON, dragging/deleting a scene carries its block voice clips & markers)"
            className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-xs font-medium cursor-pointer whitespace-nowrap ${
              editor.settings.linkVoiceToScene
                ? 'border-blue-300 bg-blue-50 text-blue-800'
                : 'border-slate-300 bg-white text-slate-600'
            }`}
          >
            <Link2 className="h-3.5 w-3.5" />
            <span>Link voice</span>
          </button>

          <button
            type="button"
            aria-label="Fill gaps with hold frame"
            onClick={() => onUpdateSettings({ fillGapsWithHold: !editor.settings.fillGapsWithHold })}
            title="When ON, scene gaps hold the previous scene's last frame instead of black"
            className={`rounded border px-2 py-1 text-xs font-medium cursor-pointer whitespace-nowrap ${
              editor.settings.fillGapsWithHold
                ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
                : 'border-slate-300 bg-white text-slate-600'
            }`}
          >
            Fill gaps
          </button>

          <button
            type="button"
            aria-label="Toggle ripple mode"
            onClick={() => onUpdateSettings({ rippleMove: !editor.settings.rippleMove })}
            title="Ripple move/delete (shifts later clips cleanly)"
            className={`rounded border px-2 py-1 text-xs font-medium cursor-pointer whitespace-nowrap ${
              editor.settings.rippleMove
                ? 'border-amber-300 bg-amber-50 text-amber-800'
                : 'border-slate-300 bg-white text-slate-600'
            }`}
          >
            Ripple
          </button>

          {editor.settings.rippleMove && (
            <button
              type="button"
              aria-label="Ripple across all tracks"
              onClick={() => onUpdateSettings({ rippleAllTracks: !editor.settings.rippleAllTracks })}
              title="Apply ripple shifts across all unlocked tracks"
              className={`rounded border px-2 py-1 text-xs font-medium cursor-pointer whitespace-nowrap ${
                editor.settings.rippleAllTracks
                  ? 'border-amber-400 bg-amber-100 text-amber-900'
                  : 'border-slate-300 bg-white text-slate-600'
              }`}
            >
              All Tracks
            </button>
          )}

          <button
            type="button"
            aria-label="Toggle speed ramp curve lane"
            onClick={() => setShowSpeedCurve((v) => !v)}
            title="Show/edit speed ramp curve under selected scene clip"
            className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-xs font-medium cursor-pointer whitespace-nowrap ${
              showSpeedCurve
                ? 'border-purple-300 bg-purple-50 text-purple-800'
                : 'border-slate-300 bg-white text-slate-600'
            }`}
          >
            <GitBranch className="h-3.5 w-3.5" />
            <span>Speed curve</span>
          </button>

          <div className="flex items-center gap-0.5 border-l border-slate-200 pl-2">
            <button
              type="button"
              aria-label="Zoom out timeline"
              title="Zoom Out (-)"
              onClick={() =>
                onUpdateSettings({ zoomPxPerSec: Math.max(10, Number((pxPerSec * 0.78).toFixed(1))) })
              }
              className="rounded p-1 text-slate-600 hover:bg-slate-200 cursor-pointer"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="Zoom in timeline"
              title="Zoom In (+)"
              onClick={() =>
                onUpdateSettings({ zoomPxPerSec: Math.min(240, Number((pxPerSec * 1.28).toFixed(1))) })
              }
              className="rounded p-1 text-slate-600 hover:bg-slate-200 cursor-pointer"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="Zoom to selected clips"
              onClick={onZoomToSelection}
              title="Zoom to selection (Z)"
              className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
            >
              Zoom sel
            </button>
            <button
              type="button"
              aria-label="Zoom timeline to fit"
              onClick={onZoomToFit}
              title="Zoom to fit (Shift+Z or \)"
              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
            >
              <Maximize2 className="h-3 w-3" />
              <span>Fit</span>
            </button>
          </div>
        </div>
      </div>

      {/* Per-Sentence Drift (>0.35s) & Scene Truncated Sync Strip with 1-Click Fix */}
      {syncWarnings.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto border-b border-amber-200 bg-amber-50 px-3 py-1.5 text-[11px] text-amber-900">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
          <span className="font-semibold shrink-0">Sync Check ({syncWarnings.length}):</span>
          {syncWarnings.map((w) => (
            <div
              key={w.id}
              className="inline-flex shrink-0 items-center overflow-hidden rounded border border-amber-300 bg-white"
            >
              <button
                type="button"
                onClick={() => {
                  onChangePlayhead(w.timeSec);
                  onSelectClips(new Set([w.clipId]));
                }}
                className="px-2 py-0.5 font-medium text-amber-950 hover:bg-amber-100 cursor-pointer whitespace-nowrap"
              >
                {w.message}
              </button>
              <button
                type="button"
                aria-label={`Fix sync warning ${w.id}`}
                onClick={() => onFixSyncWarning(w)}
                className="border-l border-amber-300 bg-amber-100/80 px-2 py-0.5 font-semibold text-amber-950 hover:bg-amber-200 cursor-pointer whitespace-nowrap"
              >
                Fix
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Optional Speed Ramp Keyframe Curve Editor for Selected Scene Clip */}
      {showSpeedCurve && selectedSceneClip && (
        <div className="border-b border-purple-200 bg-purple-50/40 px-3 py-2">
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-2 font-semibold text-purple-950">
              <span>Speed Curve: {selectedSceneClip.label}</span>
              <span className="font-normal text-purple-700">
                Click curve to add point · Drag point to adjust · Right-click point to remove (0.25x–4.0x)
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {selectedSceneClip.speedKeys &&
                selectedSpeedKeyIdx !== null &&
                selectedSceneClip.speedKeys[selectedSpeedKeyIdx] && (
                  <button
                    type="button"
                    onClick={() => {
                      const nextKeys = selectedSceneClip.speedKeys!.map((k, idx) =>
                        idx === selectedSpeedKeyIdx ? { ...k, ease: cycleEase(k.ease) } : k
                      );
                      onCommitEditor(
                        {
                          ...editor,
                          clips: editor.clips.map((c) =>
                            c.id === selectedSceneClip.id ? { ...c, speedKeys: nextKeys } : c
                          ),
                        },
                        'Change Speed Key Ease'
                      );
                    }}
                    className="rounded border border-purple-300 bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-purple-900 hover:bg-purple-100 cursor-pointer"
                  >
                    Ease: {selectedSceneClip.speedKeys[selectedSpeedKeyIdx].ease}
                  </button>
                )}
              <button
                type="button"
                onClick={() => {
                  setSelectedSpeedKeyIdx(null);
                  onCommitEditor(
                    {
                      ...editor,
                      clips: editor.clips.map((c) =>
                        c.id === selectedSceneClip.id ? { ...c, speedKeys: undefined } : c
                      ),
                    },
                    'Clear Speed Curve'
                  );
                }}
                className="rounded border border-purple-200 bg-white px-2 py-0.5 text-[10px] font-medium text-purple-800 hover:bg-purple-100 cursor-pointer"
              >
                Reset Curve
              </button>
            </div>
          </div>

          <svg
            ref={speedLaneRef}
            viewBox="0 0 600 64"
            preserveAspectRatio="none"
            className="h-16 w-full cursor-crosshair rounded border border-purple-200 bg-white"
            onPointerDown={(e) => {
              if (e.button !== 0 || (e.target as HTMLElement).tagName === 'circle') return;
              const rect = e.currentTarget.getBoundingClientRect();
              const relX = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
              const relY = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
              const srcLen = Math.max(0.1, selectedSceneClip.outSec - selectedSceneClip.inSec);
              const tVal = Number((selectedSceneClip.inSec + relX * srcLen).toFixed(2));
              const spdVal = Number(clampEditorNumber(4.0 * Math.pow(0.25 / 4.0, relY), 0.25, 4.0, 1.0).toFixed(2));
              const existing: SpeedKey[] =
                selectedSceneClip.speedKeys && selectedSceneClip.speedKeys.length > 0
                  ? selectedSceneClip.speedKeys
                  : [
                      { t: selectedSceneClip.inSec, speed: selectedSceneClip.speed || 1.0, ease: 'linear' },
                      { t: selectedSceneClip.outSec, speed: selectedSceneClip.speed || 1.0, ease: 'inOut' },
                    ];
              const nextKeys = sanitizeSpeedKeys(
                [...existing, { t: tVal, speed: spdVal, ease: 'inOut' }],
                selectedSceneClip.mediaDurationSec
              );
              onCommitEditor(
                {
                  ...editor,
                  clips: editor.clips.map((c) =>
                    c.id === selectedSceneClip.id ? { ...c, speedKeys: nextKeys } : c
                  ),
                },
                'Add Speed Keyframe'
              );
            }}
          >
            {/* 1.0x reference line */}
            <line x1="0" y1="32" x2="600" y2="32" stroke="#CBD5E1" strokeDasharray="4 4" strokeWidth="1" />
            {/* Sampled speed curve path */}
            <path
              fill="none"
              stroke="#7C3AED"
              strokeWidth="2"
              d={(() => {
                const srcLen = Math.max(0.1, selectedSceneClip.outSec - selectedSceneClip.inSec);
                const pts: string[] = [];
                for (let i = 0; i <= 40; i++) {
                  const u = i / 40;
                  const s = evaluateClipSpeedAtSourceSec(selectedSceneClip, selectedSceneClip.inSec + u * srcLen);
                  const yNorm = Math.log(s / 4.0) / Math.log(0.25 / 4.0);
                  const x = (u * 600).toFixed(1);
                  const y = (Math.max(4, Math.min(60, yNorm * 64))).toFixed(1);
                  pts.push(`${i === 0 ? 'M' : 'L'} ${x} ${y}`);
                }
                return pts.join(' ');
              })()}
            />
            {(selectedSceneClip.speedKeys || []).map((k, kIdx) => {
              const srcLen = Math.max(0.1, selectedSceneClip.outSec - selectedSceneClip.inSec);
              const u = Math.max(0, Math.min(1, (k.t - selectedSceneClip.inSec) / srcLen));
              const cx = u * 600;
              const cy = Math.max(5, Math.min(59, (Math.log(k.speed / 4.0) / Math.log(0.25 / 4.0)) * 64));
              return (
                <circle
                  key={`${k.t}-${kIdx}`}
                  cx={cx}
                  cy={cy}
                  r={selectedSpeedKeyIdx === kIdx ? 6 : 4.5}
                  fill={selectedSpeedKeyIdx === kIdx ? '#6D28D9' : '#FFFFFF'}
                  stroke="#6D28D9"
                  strokeWidth="2"
                  className="cursor-grab"
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const remaining = (selectedSceneClip.speedKeys || []).filter((_, idx) => idx !== kIdx);
                    setSelectedSpeedKeyIdx(null);
                    onCommitEditor(
                      {
                        ...editor,
                        clips: editor.clips.map((c) =>
                          c.id === selectedSceneClip.id
                            ? { ...c, speedKeys: remaining.length ? remaining : undefined }
                            : c
                        ),
                      },
                      'Delete Speed Keyframe'
                    );
                  }}
                  onPointerDown={(e) => {
                    if (e.button !== 0 || !speedLaneRef.current) return;
                    e.stopPropagation();
                    setSelectedSpeedKeyIdx(kIdx);
                    setDragOp({
                      type: 'speedKey',
                      clipId: selectedSceneClip.id,
                      keyIndex: kIdx,
                      baseState: editor,
                      laneRect: speedLaneRef.current.getBoundingClientRect(),
                    });
                  }}
                />
              );
            })}
          </svg>
        </div>
      )}

      {/* Multi-Track Timeline Grid */}
      <div
        ref={scrollRef}
        onScroll={(e) => setScrollLeft(e.currentTarget.scrollLeft)}
        style={{ cursor: dragOp?.type === 'move' && dragOp.forbiddenReason ? 'not-allowed' : undefined }}
        className="relative max-h-[350px] overflow-x-auto overflow-y-auto bg-slate-100"
      >
        <div className="relative" style={{ width: `${TRACK_HEADER_WIDTH + totalWidthPx}px` }}>
          {/* Ruler Header Row */}
          <div className="sticky top-0 z-20 flex h-8 border-b border-slate-300 bg-slate-50">
            <div
              className="sticky left-0 z-30 flex shrink-0 items-center border-r border-slate-300 bg-slate-100 px-3 text-[11px] font-semibold uppercase tracking-wide text-slate-600"
              style={{ width: `${TRACK_HEADER_WIDTH}px` }}
            >
              Tracks ({editor.clips.length} clips)
            </div>
            <div
              className="relative flex-1 cursor-pointer"
              onPointerDown={(e) => {
                e.stopPropagation();
                (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
                const sec = timeFromClientX(e.clientX);
                onChangePlayhead(sec);
                setDragOp({ type: 'playhead' });
              }}
            >
              {ticks.map((t) => (
                <div
                  key={t}
                  className="absolute top-0 bottom-0 border-l border-slate-300"
                  style={{ left: `${t * pxPerSec}px` }}
                >
                  <span className="pl-1 font-mono text-[10px] text-slate-500 tabular-nums">
                    {formatShortSec(t)}
                  </span>
                </div>
              ))}

              {editor.markers.map((m: EditorMarker) => {
                const isSceneMark = m.kind === 'scene_mark';
                return (
                  <div
                    key={m.id}
                    title={
                      isSceneMark
                        ? `${m.label} (${m.timeSec.toFixed(2)}s · script mark)`
                        : `${m.label} (${m.timeSec.toFixed(2)}s · drag to move)`
                    }
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
                      onChangePlayhead(m.timeSec);
                      if (!isSceneMark && !m.locked) {
                        setDragOp({ type: 'marker', markerId: m.id, baseState: editor });
                      }
                    }}
                    style={{ left: `${m.timeSec * pxPerSec}px` }}
                    className={`group absolute bottom-0 -translate-x-1/2 px-1 ${
                      isSceneMark ? 'cursor-pointer' : 'cursor-ew-resize'
                    }`}
                  >
                    <div
                      className={`h-3.5 w-2.5 rounded-t-xs border shadow-xs ${
                        isSceneMark ? 'border-blue-700 bg-blue-600' : 'border-amber-600 bg-amber-400'
                      }`}
                    />
                  </div>
                );
              })}
            </div>
          </div>

          {/* Track Rows + Overlay Guides */}
          <div className="relative flex">
            {/* Sticky Left Track Headers */}
            <div
              className="sticky left-0 z-20 shrink-0 border-r border-slate-300 bg-white"
              style={{ width: `${TRACK_HEADER_WIDTH}px` }}
            >
              {tracksOrdered.map((track) => (
                <div
                  key={track.id}
                  style={{ height: `${ROW_HEIGHT}px` }}
                  className={`flex items-center justify-between border-b border-slate-200 px-2.5 ${
                    track.muted ? 'bg-slate-50 text-slate-400' : 'bg-white text-slate-800'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate text-[11px] font-semibold">{track.name}</div>
                    <div className="text-[10px] font-mono text-slate-400">{track.id}</div>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      aria-label={track.locked ? `Unlock ${track.id}` : `Lock ${track.id}`}
                      title={track.locked ? 'Unlock track' : 'Lock track'}
                      onClick={() => onUpdateTrack(track.id, { locked: !track.locked })}
                      className={`rounded p-1 cursor-pointer ${
                        track.locked ? 'text-blue-700 bg-blue-50' : 'text-slate-400 hover:text-slate-700'
                      }`}
                    >
                      {track.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                    </button>
                    <button
                      type="button"
                      aria-label={track.muted ? `Unmute ${track.id}` : `Mute ${track.id}`}
                      title={track.muted ? 'Unmute track' : 'Mute track'}
                      onClick={() => onUpdateTrack(track.id, { muted: !track.muted })}
                      className={`rounded p-1 cursor-pointer ${
                        track.muted ? 'text-red-600 bg-red-50' : 'text-slate-400 hover:text-slate-700'
                      }`}
                    >
                      {track.muted ? <VolumeX className="h-3 w-3" /> : <Volume2 className="h-3 w-3" />}
                    </button>
                    {(track.kind === 'voice' || track.kind === 'music') && (
                      <button
                        type="button"
                        aria-label={`Solo ${track.id}`}
                        title="Solo track"
                        onClick={() => onUpdateTrack(track.id, { solo: !track.solo })}
                        className={`rounded px-1 py-0.5 font-mono text-[10px] font-bold cursor-pointer ${
                          track.solo ? 'bg-amber-400 text-slate-950' : 'text-slate-400 hover:text-slate-700'
                        }`}
                      >
                        S
                      </button>
                    )}
                    {(track.kind === 'scene' || track.kind === 'annotation' || track.kind === 'caption') && (
                      <button
                        type="button"
                        aria-label={track.visible ? `Hide ${track.id}` : `Show ${track.id}`}
                        title={track.visible ? 'Hide track' : 'Show track'}
                        onClick={() => onUpdateTrack(track.id, { visible: !track.visible })}
                        className={`rounded p-1 cursor-pointer ${
                          !track.visible ? 'text-amber-600 bg-amber-50' : 'text-slate-400 hover:text-slate-700'
                        }`}
                      >
                        {track.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Track Lanes Canvas */}
            <div
              ref={trackAreaRef}
              className="relative flex-1 bg-slate-100"
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                if (!e.shiftKey && !e.ctrlKey && !e.metaKey) {
                  onSelectClips(new Set());
                }
                setDragOp({
                  type: 'marquee',
                  startX: e.clientX,
                  startY: e.clientY,
                  curX: e.clientX,
                  curY: e.clientY,
                });
              }}
            >
              {tracksOrdered.map((track) => {
                const laneClips = visibleClipsByTrack.get(track.id) || [];
                const totalInTrack = editor.clips.filter((c) => c.track === track.id).length;

                // Show translucent ghost clip from dragOp if anchor belongs here
                const showGhost =
                  dragOp?.type === 'move' &&
                  dragOp.baseState.clips.find((c) => c.id === dragOp.anchorClipId)?.track === track.id;

                return (
                  <div
                    key={track.id}
                    style={{ height: `${ROW_HEIGHT}px` }}
                    className={`relative border-b border-slate-200 ${
                      track.locked ? 'bg-slate-200/40' : 'bg-slate-50/50'
                    }`}
                  >
                    {totalInTrack === 0 && (track.kind === 'scene' || track.kind === 'voice' || track.kind === 'music') && (
                      <div className="pointer-events-none flex h-full items-center pl-3 text-[11px] text-slate-400">
                        {track.kind === 'scene'
                          ? 'No scenes on T1'
                          : track.kind === 'voice'
                            ? track.id === 'T3'
                              ? 'No voice clips on T3'
                              : 'Drop voice clips onto T3b'
                            : 'Drop or upload background music onto T4'}
                      </div>
                    )}

                    {/* Original translucent shadow ghost at start position during active move */}
                    {showGhost &&
                      dragOp?.type === 'move' &&
                      (() => {
                        const orig = dragOp.origStarts.get(dragOp.anchorClipId);
                        const origClip = dragOp.baseState.clips.find((c) => c.id === dragOp.anchorClipId);
                        if (!orig || !origClip) return null;
                        const w = Math.max(14, getClipTimelineDuration(origClip) * pxPerSec);
                        return (
                          <div
                            style={{ left: `${orig.startSec * pxPerSec}px`, width: `${w}px` }}
                            className="pointer-events-none absolute top-1 bottom-1 rounded-md border border-dashed border-slate-500/70 bg-slate-400/20"
                          />
                        );
                      })()}

                    {laneClips.map((clip) => {
                      const clipDur = getClipTimelineDuration(clip);
                      const leftPx = clip.startSec * pxPerSec;
                      const widthPx = Math.max(14, clipDur * pxPerSec);
                      const isSelected = selectedClipIds.has(clip.id);
                      const bgCol =
                        clip.kind === 'scene'
                          ? '#1E293B'
                          : clip.kind === 'music'
                            ? '#065F46'
                            : clip.kind === 'annotation'
                              ? '#7C3AED'
                              : clip.kind === 'caption'
                                ? '#475569'
                                : clip.color || '#0284C7';

                      const holdWidthPx =
                        clip.kind === 'scene' && clip.holdSec > 0.02
                          ? Math.min(widthPx, clip.holdSec * pxPerSec)
                          : 0;

                      const ovInfo = clip.kind === 'scene' ? overlapTailBySceneId.get(clip.id) : undefined;
                      const ovWidthPx = ovInfo ? Math.min(widthPx, ovInfo.overlapSec * pxPerSec) : 0;

                      const effSpeedDisplay =
                        clip.kind === 'voice'
                          ? clip.speed !== 1
                            ? clip.speed
                            : clip.voiceSpeed && Math.abs(clip.voiceSpeed - 1) > 0.01
                              ? clip.voiceSpeed
                              : 1
                          : clip.speed;
                      const hasSpeedBadge =
                        Math.abs(effSpeedDisplay - 1) > 0.01 || Boolean(clip.speedKeys && clip.speedKeys.length > 0);

                      const displayTitle =
                        clip.kind === 'voice' && clip.text?.trim()
                          ? clip.text.trim().slice(0, 25) + (clip.text.trim().length > 25 ? '…' : '')
                          : clip.label;

                      return (
                        <div
                          key={clip.id}
                          style={{
                            left: `${leftPx}px`,
                            width: `${widthPx}px`,
                            backgroundColor: bgCol,
                          }}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            if (e.button !== 0) return;
                            const nextSel = new Set(
                              e.shiftKey || e.ctrlKey || e.metaKey ? selectedClipIds : []
                            );
                            if ((e.shiftKey || e.ctrlKey || e.metaKey) && nextSel.has(clip.id)) {
                              nextSel.delete(clip.id);
                            } else {
                              nextSel.add(clip.id);
                              if (clip.groupId) {
                                for (const peer of editor.clips) {
                                  if (peer.groupId === clip.groupId) nextSel.add(peer.id);
                                }
                              }
                            }
                            onSelectClips(nextSel);

                            if (clip.locked || track.locked) return;
                            const tracksMap = new Map(editor.tracks.map((t) => [t.id, t]));
                            const movingIds = Array.from(nextSel).filter((id) => {
                              const mc = editor.clips.find((x) => x.id === id);
                              return mc && !mc.locked && !tracksMap.get(mc.track)?.locked;
                            });
                            if (!movingIds.includes(clip.id)) movingIds.push(clip.id);
                            const origStarts = new Map<string, { startSec: number; track: EditorTrackId }>();
                            for (const id of movingIds) {
                              const mc = editor.clips.find((x) => x.id === id);
                              if (mc) origStarts.set(id, { startSec: mc.startSec, track: mc.track });
                            }
                            (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
                            setDragOp({
                              type: 'move',
                              anchorClipId: clip.id,
                              baseState: editor,
                              startX: e.clientX,
                              startY: e.clientY,
                              movingIds,
                              origStarts,
                              ghostStartSec: clip.startSec,
                              ghostEndSec: Number((clip.startSec + clipDur).toFixed(2)),
                              cursorX: e.clientX,
                              cursorY: e.clientY,
                              forbiddenReason: '',
                            });
                          }}
                          className={`group absolute top-1 bottom-1 overflow-hidden rounded-md text-white shadow-xs transition-shadow ${
                            clip.locked || track.locked ? 'cursor-not-allowed' : 'cursor-grab active:cursor-grabbing'
                          } ${isSelected ? 'ring-2 ring-amber-400 ring-offset-1 z-10' : 'ring-1 ring-black/20'} ${
                            clip.muted ? 'opacity-45' : ''
                          }`}
                        >
                          {/* Scene Thumbnail Strip for T1 */}
                          {clip.kind === 'scene' &&
                            clip.thumbnailUrls &&
                            clip.thumbnailUrls.length > 0 &&
                            widthPx > 56 && (
                              <div className="pointer-events-none absolute inset-0 flex opacity-45">
                                {clip.thumbnailUrls.slice(0, 5).map((u, ti) => (
                                  <img
                                    key={ti}
                                    src={u}
                                    alt=""
                                    loading="lazy"
                                    className="h-full flex-1 object-cover border-r border-black/20 last:border-r-0"
                                  />
                                ))}
                              </div>
                            )}

                          {/* Audio Waveform SVG (downsampled visually from 500 peaks) */}
                          {(clip.kind === 'voice' || clip.kind === 'music') &&
                            clip.waveformPeaks &&
                            clip.waveformPeaks.length > 0 && (
                              <svg
                                viewBox={`0 0 ${clip.waveformPeaks.length} 24`}
                                preserveAspectRatio="none"
                                className="pointer-events-none absolute inset-x-0 bottom-0 h-5 w-full opacity-55"
                              >
                                <path
                                  d={
                                    `M 0 24 ` +
                                    clip.waveformPeaks
                                      .map((p, idx) => `L ${idx} ${(24 - p * 21).toFixed(1)}`)
                                      .join(' ') +
                                    ` L ${clip.waveformPeaks.length} 24 Z`
                                  }
                                  fill="#FFFFFF"
                                />
                              </svg>
                            )}

                          {/* Hold-Frame Tail Indicator */}
                          {holdWidthPx > 4 && (
                            <div
                              style={{ width: `${holdWidthPx}px` }}
                              title={`Hold Last Frame (+${clip.holdSec.toFixed(1)}s)`}
                              className="pointer-events-none absolute top-0 right-0 bottom-0 border-l border-dashed border-amber-300/80 bg-amber-500/25"
                            />
                          )}

                          {/* Red Diagonal Overlap Hatch on Truncated Scene Tail */}
                          {ovWidthPx > 3 && (
                            <div
                              style={{
                                width: `${ovWidthPx}px`,
                                backgroundImage: ovInfo?.hasCrossDissolve
                                  ? 'repeating-linear-gradient(45deg, rgba(16,185,129,0.45), rgba(16,185,129,0.45) 4px, transparent 4px, transparent 8px)'
                                  : 'repeating-linear-gradient(45deg, rgba(239,68,68,0.65), rgba(239,68,68,0.65) 4px, rgba(127,29,29,0.25) 4px, rgba(127,29,29,0.25) 8px)',
                              }}
                              title={
                                ovInfo?.hasCrossDissolve
                                  ? `Cross-dissolve (${clip.crossDissolveSec}s)`
                                  : `Overlapped & cut by ${ovInfo?.overlapSec.toFixed(2)}s`
                              }
                              className="pointer-events-none absolute top-0 right-0 bottom-0 border-l-2 border-red-400"
                            />
                          )}

                          {/* Top Row: Badges + Clip Label + Duration */}
                          <div className="relative flex items-center justify-between gap-1 px-1.5 pt-0.5 text-[10px] font-medium leading-tight">
                            <div className="flex items-center gap-1 min-w-0">
                              {clip.locked && <Lock className="h-2.5 w-2.5 shrink-0 text-amber-300" />}
                              {hasSpeedBadge && (
                                <span className="shrink-0 rounded bg-black/55 px-1 py-0.2 font-mono text-[9px] text-amber-300 tabular-nums">
                                  {clip.speedKeys?.length ? 'RAMP' : `${effSpeedDisplay.toFixed(2)}x`}
                                </span>
                              )}
                              {clip.holdSec > 0.02 && (
                                <span className="shrink-0 rounded bg-amber-500/80 px-1 py-0.2 font-mono text-[9px] text-slate-950 tabular-nums">
                                  ⏸ {clip.holdSec.toFixed(1)}s
                                </span>
                              )}
                              {clip.reversed && (
                                <span className="shrink-0 rounded bg-rose-600 px-1 py-0.2 font-mono text-[9px] text-white">
                                  REV
                                </span>
                              )}
                              {clip.crossDissolveSec && (
                                <span className="shrink-0 rounded bg-emerald-600 px-1 py-0.2 font-mono text-[9px] text-white">
                                  ×{clip.crossDissolveSec.toFixed(1)}s
                                </span>
                              )}
                              <span className="truncate drop-shadow-xs">{displayTitle}</span>
                            </div>
                            {widthPx > 64 && (
                              <span className="shrink-0 font-mono text-[9px] text-white/80 tabular-nums">
                                {clipDur.toFixed(1)}s
                              </span>
                            )}
                          </div>

                          {/* Annotation Keyframe Diamonds on T2 Clips */}
                          {clip.kind === 'annotation' &&
                            clip.annotation?.keyframes &&
                            clip.annotation.keyframes.length > 0 && (
                              <div className="pointer-events-none absolute inset-x-0 bottom-1 h-2.5">
                                {clip.annotation.keyframes.map((kf, ki) => {
                                  const frac = Math.max(0, Math.min(1, kf.t / Math.max(0.1, clipDur)));
                                  return (
                                    <span
                                      key={ki}
                                      style={{ left: `${frac * 100}%` }}
                                      className="absolute top-0.5 h-2 w-2 -translate-x-1/2 rotate-45 bg-amber-300 ring-1 ring-slate-900"
                                    />
                                  );
                                })}
                              </div>
                            )}

                          {/* Left & Right Trim / Alt-Drag Speed-Stretch Handles */}
                          {!clip.locked && !track.locked && (
                            <>
                              <div
                                title="Trim Start (hold Alt to bypass snap)"
                                onPointerDown={(e) => {
                                  e.stopPropagation();
                                  (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
                                  setDragOp({
                                    type: 'trim',
                                    edge: 'left',
                                    clipId: clip.id,
                                    baseState: editor,
                                    startX: e.clientX,
                                    origClip: { ...clip },
                                    cursorX: e.clientX,
                                    cursorY: e.clientY,
                                  });
                                }}
                                className="absolute top-0 bottom-0 left-0 w-1.5 cursor-ew-resize bg-white/0 group-hover:bg-white/40"
                              />
                              <div
                                title="Trim End / Hold (hold Alt+Drag to Speed-Stretch)"
                                onPointerDown={(e) => {
                                  e.stopPropagation();
                                  (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
                                  if (e.altKey && (clip.kind === 'scene' || clip.kind === 'voice')) {
                                    setDragOp({
                                      type: 'stretch',
                                      clipId: clip.id,
                                      baseState: editor,
                                      startX: e.clientX,
                                      origClip: { ...clip },
                                      liveSpeed: clip.speed || 1.0,
                                      cursorX: e.clientX,
                                      cursorY: e.clientY,
                                    });
                                  } else {
                                    setDragOp({
                                      type: 'trim',
                                      edge: 'right',
                                      clipId: clip.id,
                                      baseState: editor,
                                      startX: e.clientX,
                                      origClip: { ...clip },
                                      cursorX: e.clientX,
                                      cursorY: e.clientY,
                                    });
                                  }
                                }}
                                className="absolute top-0 right-0 bottom-0 w-1.5 cursor-ew-resize bg-white/0 group-hover:bg-white/40"
                              />
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })}

              {/* Vertical Marker Dashed Lines */}
              {editor.markers.map((m) => (
                <div
                  key={`line-${m.id}`}
                  style={{ left: `${m.timeSec * pxPerSec}px` }}
                  className={`pointer-events-none absolute top-0 bottom-0 border-l border-dashed ${
                    m.kind === 'scene_mark' ? 'border-blue-400/50' : 'border-amber-400/60'
                  }`}
                />
              ))}

              {/* Matching Scene Mark Highlight Line while dragging a voice clip */}
              {voiceMarkGuideSec !== null && (
                <div
                  style={{ left: `${voiceMarkGuideSec * pxPerSec}px` }}
                  className="pointer-events-none absolute top-0 bottom-0 z-20 border-l-2 border-emerald-500"
                />
              )}

              {/* Magnetic Snap Guide Line */}
              {snapGuideSec !== null && (
                <div
                  style={{ left: `${snapGuideSec * pxPerSec}px` }}
                  className="pointer-events-none absolute top-0 bottom-0 z-20 border-l-2 border-cyan-500"
                />
              )}

              {/* Playhead Needle */}
              <div
                style={{ left: `${playheadSec * pxPerSec}px` }}
                className="pointer-events-none absolute top-0 bottom-0 z-30 w-0.5 bg-red-600 shadow-xs"
              />

              {/* Rubber-Band Marquee Box */}
              {marqueeBox && marqueeBox.width > 4 && (
                <div
                  style={{
                    left: `${marqueeBox.left}px`,
                    top: `${marqueeBox.top}px`,
                    width: `${marqueeBox.width}px`,
                    height: `${marqueeBox.height}px`,
                  }}
                  className="pointer-events-none absolute z-30 border border-blue-600 bg-blue-500/15"
                />
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Floating Cursor Tooltip for Move Times, Alt-Drag Speed Stretch, or Incompatible Track Drop */}
      {dragOp && (dragOp.type === 'move' || dragOp.type === 'stretch') && (
        <div
          style={{
            left: `${dragOp.cursorX + 14}px`,
            top: `${Math.max(12, dragOp.cursorY - 34)}px`,
          }}
          className={`pointer-events-none fixed z-50 rounded-md px-2 py-1 font-mono text-[11px] font-semibold shadow-lg tabular-nums ${
            dragOp.type === 'move' && dragOp.forbiddenReason
              ? 'bg-red-700 text-white'
              : 'bg-slate-900 text-white'
          }`}
        >
          {dragOp.type === 'stretch'
            ? `${dragOp.liveSpeed.toFixed(2)}x`
            : dragOp.forbiddenReason
              ? dragOp.forbiddenReason
              : `${dragOp.ghostStartSec.toFixed(2)}s → ${dragOp.ghostEndSec.toFixed(2)}s`}
        </div>
      )}
    </div>
  );
};

import React, { useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2, Move } from 'lucide-react';
import {
  DEFAULT_WATERMARK_SETTINGS,
  STUDIO_COLOR_PALETTES,
  WATERMARK_DEFAULT_TEXT,
  normalizePaletteId,
  type PdfPaletteId,
  type WatermarkSettings,
} from '../../../shared/studioOptions';
import {
  computeSpeedRampSegments,
  evaluateAnnotationAtTime,
  evaluateClipSpeedAtSourceSec,
  getClipTimelineDuration,
  mapClipTimelineOffsetToSourceSec,
  type EditorAnnotationData,
  type EditorState,
} from '../../../shared/editorTypes';

interface EditorCanvasPreviewProps {
  editor: EditorState;
  orientation: '16:9' | '9:16';
  colorPalette?: PdfPaletteId;
  watermark?: Partial<WatermarkSettings>;
  playheadSec: number;
  isPlaying: boolean;
  playbackRate: number;
  selectedClipIds: Set<string>;
  onSelectClip: (clipId: string) => void;
  onUpdateAnnotation: (clipId: string, nextAnn: EditorAnnotationData, commit: boolean) => void;
  onToggleZoom: () => void;
  onToggleSafeArea: () => void;
  previewVideoUrl?: string | null;
}

export const EditorCanvasPreview: React.FC<EditorCanvasPreviewProps> = ({
  editor,
  orientation,
  colorPalette,
  watermark,
  playheadSec,
  isPlaying,
  playbackRate,
  selectedClipIds,
  onSelectClip,
  onUpdateAnnotation,
  onToggleZoom,
  onToggleSafeArea,
  previewVideoUrl,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioBufCacheRef = useRef<Map<string, AudioBuffer>>(new Map());
  const activeSourcesRef = useRef<Array<{ src: AudioBufferSourceNode; clipId: string }>>([]);
  const stageRef = useRef<HTMLDivElement>(null);
  const [dragAnn, setDragAnn] = useState<{
    clipId: string;
    mode: 'move' | 'resize';
    startX: number;
    startY: number;
    orig: EditorAnnotationData;
  } | null>(null);

  const paletteHex = STUDIO_COLOR_PALETTES[normalizePaletteId(colorPalette || 'classic_white')]?.bg || '#FFFFFF';
  const tracksById = new Map(editor.tracks.map((t) => [t.id, t]));
  const t1Track = tracksById.get('T1');
  const t2Track = tracksById.get('T2');
  const t4Track = tracksById.get('T4');
  const t5Track = tracksById.get('T5');

  const t1Visible = t1Track ? t1Track.visible && !t1Track.muted : true;
  const scenesOrdered = t1Visible
    ? editor.clips
        .filter((c) => c.kind === 'scene' && !c.muted)
        .sort((a, b) => a.startSec - b.startSec)
    : [];

  // Later overlapping clip wins, matching FFmpeg composition ordering
  const coveringScenes = scenesOrdered.filter(
    (c) => playheadSec >= c.startSec - 0.01 && playheadSec <= c.startSec + getClipTimelineDuration(c) + 0.01
  );
  const activeScene = coveringScenes.length > 0 ? coveringScenes[coveringScenes.length - 1] : undefined;

  // If in a gap & fillGapsWithHold is ON, hold the last frame of the latest prior scene
  const holdGapScene =
    !activeScene && t1Visible && editor.settings.fillGapsWithHold
      ? [...scenesOrdered]
          .filter((c) => c.startSec + getClipTimelineDuration(c) < playheadSec)
          .pop()
      : undefined;

  // Check if activeScene sits inside a previous clip's crossDissolve overlap tail
  const activeSceneIndex = activeScene ? scenesOrdered.findIndex((s) => s.id === activeScene.id) : -1;
  const prevScene = activeSceneIndex > 0 ? scenesOrdered[activeSceneIndex - 1] : undefined;
  const crossDissolveOpacity = (() => {
    if (!activeScene || !prevScene || !prevScene.crossDissolveSec) return 1;
    const prevEnd = prevScene.startSec + getClipTimelineDuration(prevScene);
    if (prevEnd > activeScene.startSec && playheadSec <= prevEnd) {
      const span = Math.max(0.15, Math.min(prevScene.crossDissolveSec, prevEnd - activeScene.startSec));
      return Math.max(0, Math.min(1, (playheadSec - activeScene.startSec) / span));
    }
    return 1;
  })();

  const activeAnnotations =
    t2Track && (!t2Track.visible || t2Track.muted)
      ? []
      : editor.clips.filter(
          (c) =>
            c.kind === 'annotation' &&
            !c.muted &&
            c.annotation &&
            playheadSec >= c.startSec &&
            playheadSec <= c.startSec + getClipTimelineDuration(c)
        );

  const captionsVisible =
    Boolean(editor.settings.captionsEnabled) && Boolean(t5Track && t5Track.visible && !t5Track.muted);
  const activeCaption = captionsVisible
    ? editor.clips.find(
        (c) =>
          c.kind === 'caption' &&
          !c.muted &&
          c.text?.trim() &&
          playheadSec >= c.startSec &&
          playheadSec <= c.startSec + getClipTimelineDuration(c)
      )
    : undefined;

  // Compute source time inside the active T1 clip (shared math with export via speedKeys + reverse + hold)
  const effectiveScene = activeScene || holdGapScene;
  const sceneSrcUrl = previewVideoUrl || effectiveScene?.src || '';
  const targetVideoTimeSec = (() => {
    if (previewVideoUrl) return Math.max(0, playheadSec);
    if (holdGapScene) {
      return Math.max(
        holdGapScene.inSec,
        Math.min(holdGapScene.outSec - 0.04, holdGapScene.reversed ? holdGapScene.inSec : holdGapScene.outSec - 0.04)
      );
    }
    if (!activeScene) return 0;
    const elapsed = Math.max(0, playheadSec - activeScene.startSec);
    const { totalPlayDurSec } = computeSpeedRampSegments(activeScene);
    const clampedElapsed = Math.min(totalPlayDurSec, elapsed);
    const srcTime = mapClipTimelineOffsetToSourceSec(activeScene, clampedElapsed);
    return Math.max(activeScene.inSec, Math.min(activeScene.outSec - 0.02, srcTime));
  })();

  // Instant speed for HTML5 playbackRate approximation (exact frame parity still holds via speed-ramp mapping)
  const activeInstantSpeed = (() => {
    if (previewVideoUrl) return 1.0;
    if (!activeScene) return 1.0;
    return evaluateClipSpeedAtSourceSec(activeScene, targetVideoTimeSec);
  })();

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || !sceneSrcUrl) return;
    const desiredRate = previewVideoUrl
      ? Math.max(0.25, Math.min(4.0, Math.abs(playbackRate) || 1.0))
      : Math.max(0.25, Math.min(4.0, activeInstantSpeed * Math.abs(playbackRate || 1.0)));

    const playDur = activeScene ? computeSpeedRampSegments(activeScene).totalPlayDurSec : 0;
    const inHoldTail =
      Boolean(holdGapScene) ||
      (!previewVideoUrl && Boolean(activeScene) && playheadSec - activeScene!.startSec > playDur);

    const needsReverseStepping = Boolean(activeScene?.reversed) || Boolean(activeScene?.speedKeys?.length);

    if (vid.readyState >= 1) {
      if (Math.abs(vid.playbackRate - desiredRate) > 0.03) {
        vid.playbackRate = desiredRate;
      }
      if (Math.abs(vid.currentTime - targetVideoTimeSec) > (isPlaying && !needsReverseStepping ? 0.2 : 0.035)) {
        try {
          vid.currentTime = targetVideoTimeSec;
        } catch {
          // ignore seek race
        }
      }
      if (isPlaying && playbackRate > 0 && !inHoldTail && !activeScene?.reversed && !vid.ended) {
        if (vid.paused) void vid.play().catch(() => {});
      } else if (!vid.paused) {
        vid.pause();
      }
    }
  }, [
    sceneSrcUrl,
    targetVideoTimeSec,
    isPlaying,
    playbackRate,
    previewVideoUrl,
    activeScene,
    holdGapScene,
    activeInstantSpeed,
    playheadSec,
  ]);

  // Web Audio Multi-Track Engine (T3 + T3_B + T4 with gains, fades, speed, solo/mute, and auto-duck)
  const stopAllWebAudio = () => {
    for (const item of activeSourcesRef.current) {
      try {
        item.src.stop();
        item.src.disconnect();
      } catch {
        // already stopped
      }
    }
    activeSourcesRef.current = [];
  };

  useEffect(() => {
    if (previewVideoUrl || !isPlaying || playbackRate <= 0) {
      stopAllWebAudio();
      return;
    }

    let cancelled = false;
    const AudioCtxCtor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtxCtor) return;
    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioCtxCtor();
    }
    const ctx = audioCtxRef.current;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const audioTracks = editor.tracks.filter((t) => t.kind === 'voice' || t.kind === 'music');
    const anyTrackSolo = audioTracks.some((t) => t.solo);
    const anyClipSolo = editor.clips.some((c) => (c.kind === 'voice' || c.kind === 'music') && c.solo);

    const activeAudio = editor.clips.filter((c) => {
      if ((c.kind !== 'voice' && c.kind !== 'music') || !c.src || c.muted) return false;
      const tr = tracksById.get(c.track);
      if (!tr || tr.muted) return false;
      if (anyTrackSolo && !tr.solo) return false;
      if (anyClipSolo && !c.solo) return false;
      const endSec = c.startSec + getClipTimelineDuration(c);
      return endSec > playheadSec;
    });

    const voiceClipsForDuck = editor.clips.filter(
      (c) =>
        c.kind === 'voice' &&
        !c.muted &&
        !(tracksById.get(c.track)?.muted)
    );
    const shouldDuck = Boolean(editor.settings.autoDuckMusic && (t4Track?.autoDuck ?? true));
    const duckVol = editor.settings.duckLevel ?? 0.25;

    const scheduleAll = async () => {
      stopAllWebAudio();
      const basePlayhead = playheadSec;
      const ctxOrigin = ctx.currentTime + 0.02;

      await Promise.all(
        activeAudio.map(async (clip) => {
          if (!clip.src || cancelled) return;
          let buf = audioBufCacheRef.current.get(clip.src);
          if (!buf) {
            try {
              const resp = await fetch(clip.src);
              if (!resp.ok) return;
              const arr = await resp.arrayBuffer();
              buf = await ctx.decodeAudioData(arr);
              audioBufCacheRef.current.set(clip.src, buf);
            } catch {
              return;
            }
          }
          if (cancelled || !buf) return;

          const speed = Math.min(4.0, Math.max(0.25, (clip.speed || 1.0) * playbackRate));
          const clipTimelineDur = getClipTimelineDuration(clip) / playbackRate;
          const offsetIntoClipTimeline = Math.max(0, basePlayhead - clip.startSec);
          const delaySec = Math.max(0, (clip.startSec - basePlayhead) / playbackRate);
          const srcOffset = Math.min(
            Math.max(0, clip.outSec - 0.02),
            clip.inSec + offsetIntoClipTimeline * (clip.speed || 1.0)
          );
          const srcRemain = Math.max(0.02, clip.outSec - srcOffset);
          const playRealDur = Math.max(0.02, srcRemain / speed);

          const node = ctx.createBufferSource();
          node.buffer = buf;
          node.playbackRate.value = speed;

          const gainNode = ctx.createGain();
          const startAtCtx = ctxOrigin + delaySec;
          const endAtCtx = startAtCtx + playRealDur;
          const baseGain = Math.max(0, Math.min(3.0, clip.gain ?? 1.0));
          const fadeIn = Math.min(playRealDur * 0.45, Math.max(0, clip.fadeIn || 0));
          const fadeOut = Math.min(playRealDur * 0.45, Math.max(0, clip.fadeOut || 0));

          if (fadeIn > 0.01 && offsetIntoClipTimeline < fadeIn) {
            gainNode.gain.setValueAtTime(0.001, startAtCtx);
            gainNode.gain.linearRampToValueAtTime(baseGain, startAtCtx + (fadeIn - offsetIntoClipTimeline));
          } else {
            gainNode.gain.setValueAtTime(baseGain, startAtCtx);
          }

          if (clip.kind === 'music' && shouldDuck && voiceClipsForDuck.length > 0) {
            for (const vc of voiceClipsForDuck) {
              const vEnd = vc.startSec + getClipTimelineDuration(vc);
              if (vEnd < basePlayhead) continue;
              const tStart = ctxOrigin + Math.max(0, vc.startSec - basePlayhead) / playbackRate;
              const tEnd = ctxOrigin + Math.max(0, vEnd - basePlayhead) / playbackRate;
              if (tStart < endAtCtx && tEnd > startAtCtx) {
                gainNode.gain.setValueAtTime(baseGain * duckVol, Math.max(startAtCtx, tStart));
                gainNode.gain.setValueAtTime(baseGain, Math.min(endAtCtx, tEnd));
              }
            }
          }

          if (fadeOut > 0.01 && clipTimelineDur > fadeOut) {
            const foStart = Math.max(startAtCtx, endAtCtx - fadeOut);
            gainNode.gain.setValueAtTime(baseGain, foStart);
            gainNode.gain.linearRampToValueAtTime(0.001, endAtCtx);
          }

          node.connect(gainNode);
          gainNode.connect(ctx.destination);
          node.start(startAtCtx, srcOffset, srcRemain);
          activeSourcesRef.current.push({ src: node, clipId: clip.id });
        })
      );
    };

    void scheduleAll();

    return () => {
      cancelled = true;
      stopAllWebAudio();
    };
    // Re-schedule when play starts, rate changes, or tracks mute/solo change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying, playbackRate, previewVideoUrl, editor.tracks, editor.settings.autoDuckMusic, editor.settings.duckLevel]);

  // Interactive drag/resize of T2 annotations right over the preview canvas
  useEffect(() => {
    if (!dragAnn) return;
    const onMove = (e: PointerEvent) => {
      const stage = stageRef.current;
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 1 || rect.height <= 1) return;
      const dxPct = ((e.clientX - dragAnn.startX) / rect.width) * 100;
      const dyPct = ((e.clientY - dragAnn.startY) / rect.height) * 100;
      if (dragAnn.mode === 'move') {
        onUpdateAnnotation(
          dragAnn.clipId,
          {
            ...dragAnn.orig,
            xPct: Number(Math.max(0, Math.min(95, dragAnn.orig.xPct + dxPct)).toFixed(1)),
            yPct: Number(Math.max(0, Math.min(95, dragAnn.orig.yPct + dyPct)).toFixed(1)),
          },
          false
        );
      } else {
        onUpdateAnnotation(
          dragAnn.clipId,
          {
            ...dragAnn.orig,
            wPct: Number(Math.max(6, Math.min(100, dragAnn.orig.wPct + dxPct)).toFixed(1)),
            hPct: Number(Math.max(5, Math.min(100, dragAnn.orig.hPct + dyPct)).toFixed(1)),
          },
          false
        );
      }
    };
    const onUp = (e: PointerEvent) => {
      const stage = stageRef.current;
      if (stage) {
        const rect = stage.getBoundingClientRect();
        const dxPct = ((e.clientX - dragAnn.startX) / Math.max(1, rect.width)) * 100;
        const dyPct = ((e.clientY - dragAnn.startY) / Math.max(1, rect.height)) * 100;
        if (dragAnn.mode === 'move') {
          onUpdateAnnotation(
            dragAnn.clipId,
            {
              ...dragAnn.orig,
              xPct: Number(Math.max(0, Math.min(95, dragAnn.orig.xPct + dxPct)).toFixed(1)),
              yPct: Number(Math.max(0, Math.min(95, dragAnn.orig.yPct + dyPct)).toFixed(1)),
            },
            true
          );
        } else {
          onUpdateAnnotation(
            dragAnn.clipId,
            {
              ...dragAnn.orig,
              wPct: Number(Math.max(6, Math.min(100, dragAnn.orig.wPct + dxPct)).toFixed(1)),
              hPct: Number(Math.max(5, Math.min(100, dragAnn.orig.hPct + dyPct)).toFixed(1)),
            },
            true
          );
        }
      }
      setDragAnn(null);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [dragAnn, onUpdateAnnotation]);

  const wmText = watermark?.text || DEFAULT_WATERMARK_SETTINGS.text || WATERMARK_DEFAULT_TEXT;
  const wmEnabled = watermark?.enabled ?? DEFAULT_WATERMARK_SETTINGS.enabled;
  const wmOpacity = watermark?.opacity ?? 0.55;
  const isPortrait = orientation === '9:16';

  return (
    <div className="relative flex h-full w-full flex-col items-center justify-center bg-slate-900/95 p-3 overflow-hidden select-none">
      {/* Preview Toolbar */}
      <div className="mb-2 flex w-full items-center justify-between gap-2 text-[11px] text-slate-300">
        <div className="flex items-center gap-2 font-mono tabular-nums">
          <span>{orientation}</span>
          <span>·</span>
          <span>
            {previewVideoUrl
              ? 'FFmpeg 540p Preview'
              : activeScene
                ? `${activeScene.label}${activeScene.reversed ? ' (REV)' : ''}`
                : holdGapScene
                  ? `${holdGapScene.label} (Hold)`
                  : 'Black Gap'}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Toggle safe area guides"
            title="Toggle safe area guides"
            onClick={onToggleSafeArea}
            className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
              editor.settings.safeAreaGuides
                ? 'bg-blue-600 text-white'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            Safe Guides
          </button>
          <button
            type="button"
            aria-label="Toggle canvas preview zoom"
            title="Switch between Fit and 100%"
            onClick={onToggleZoom}
            className="inline-flex items-center gap-1 rounded bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-300 hover:bg-slate-700 cursor-pointer whitespace-nowrap"
          >
            {editor.settings.previewZoom === '100' ? (
              <>
                <Minimize2 className="h-3 w-3" />
                <span>100%</span>
              </>
            ) : (
              <>
                <Maximize2 className="h-3 w-3" />
                <span>Fit</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Video Stage Box */}
      <div className="flex flex-1 w-full items-center justify-center overflow-auto">
        <div
          ref={stageRef}
          className={`relative overflow-hidden rounded-lg shadow-2xl ring-1 ring-white/15 ${
            editor.settings.previewZoom === '100'
              ? isPortrait
                ? 'w-[360px] h-[640px]'
                : 'w-[640px] h-[360px]'
              : isPortrait
                ? 'h-full max-h-[430px] aspect-[9/16]'
                : 'w-full max-w-[660px] aspect-video'
          }`}
          style={{ backgroundColor: sceneSrcUrl ? paletteHex : '#000000' }}
        >
          {sceneSrcUrl ? (
            <video
              ref={videoRef}
              src={sceneSrcUrl}
              muted={!previewVideoUrl}
              playsInline
              preload="auto"
              style={{ opacity: crossDissolveOpacity }}
              className="h-full w-full object-contain pointer-events-none transition-opacity duration-75"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-xs text-slate-400">
              {editor.clips.some((c) => c.kind === 'scene')
                ? 'Gap in T1 (renders black · turn on Fill gaps to hold)'
                : 'No scene clips on T1'}
            </div>
          )}

          {/* Safe-Area Guides */}
          {editor.settings.safeAreaGuides && (
            <div className="pointer-events-none absolute inset-[8%] border border-dashed border-cyan-400/70">
              <div className="absolute inset-x-0 top-1/2 border-t border-dashed border-cyan-400/40" />
              <div className="absolute inset-y-0 left-1/2 border-l border-dashed border-cyan-400/40" />
            </div>
          )}

          {/* T2 Interactive Annotations (interpolated via Keyframes when present) */}
          {activeAnnotations.map((clip) => {
            const evalAnn = evaluateAnnotationAtTime(clip, playheadSec);
            const baseAnn = clip.annotation!;
            const isSel = selectedClipIds.has(clip.id);
            const rotStr = evalAnn.rotationDeg ? `rotate(${evalAnn.rotationDeg}deg)` : '';
            const scaleStr = evalAnn.scale !== 1 ? ` scale(${evalAnn.scale})` : '';
            return (
              <div
                key={clip.id}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onSelectClip(clip.id);
                  setDragAnn({
                    clipId: clip.id,
                    mode: 'move',
                    startX: e.clientX,
                    startY: e.clientY,
                    orig: { ...baseAnn },
                  });
                }}
                style={{
                  left: `${evalAnn.xPct}%`,
                  top: `${evalAnn.yPct}%`,
                  width: `${evalAnn.wPct}%`,
                  height: `${evalAnn.hPct}%`,
                  opacity: evalAnn.opacity,
                  transform: `${rotStr}${scaleStr}`.trim() || undefined,
                }}
                className={`group absolute cursor-move ${
                  isSel ? 'ring-2 ring-blue-500 ring-offset-1' : 'hover:ring-1 hover:ring-blue-400'
                }`}
              >
                {evalAnn.kind === 'highlight' && (
                  <div
                    className="h-full w-full rounded"
                    style={{
                      backgroundColor: evalAnn.fillColor || '#FEF08A',
                      opacity: evalAnn.fillOpacity ?? 0.35,
                    }}
                  />
                )}

                {evalAnn.kind === 'rect' && (
                  <div
                    className="h-full w-full rounded"
                    style={{
                      border: `${evalAnn.strokeWidth || 4}px solid ${evalAnn.color}`,
                      backgroundColor: evalAnn.fillColor || 'transparent',
                      opacity: 0.9,
                    }}
                  />
                )}

                {evalAnn.kind === 'arrow' && (
                  <svg viewBox="0 0 100 30" preserveAspectRatio="none" className="h-full w-full overflow-visible">
                    <line
                      x1="4"
                      y1="15"
                      x2="86"
                      y2="15"
                      stroke={evalAnn.color}
                      strokeWidth={evalAnn.strokeWidth || 4}
                      strokeLinecap="round"
                    />
                    <polygon points="84,5 98,15 84,25" fill={evalAnn.color} />
                  </svg>
                )}

                {evalAnn.kind === 'text' && (
                  <div
                    className={`flex h-full w-full items-center rounded px-2.5 py-1.5 leading-snug ${
                      evalAnn.fontFamily === 'sans' ? 'font-sans' : 'font-math-serif'
                    }`}
                    style={{
                      color: evalAnn.color,
                      backgroundColor:
                        evalAnn.fillOpacity && evalAnn.fillOpacity > 0.02
                          ? evalAnn.fillColor || '#FEF3C7'
                          : 'transparent',
                      fontSize: `${Math.max(11, Math.round((evalAnn.fontSize || 28) * 0.45))}px`,
                    }}
                  >
                    <span className="w-full break-words">{evalAnn.text}</span>
                  </div>
                )}

                {isSel && (
                  <button
                    type="button"
                    aria-label="Resize annotation"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setDragAnn({
                        clipId: clip.id,
                        mode: 'resize',
                        startX: e.clientX,
                        startY: e.clientY,
                        orig: { ...baseAnn },
                      });
                    }}
                    className="absolute -right-1.5 -bottom-1.5 flex h-4 w-4 items-center justify-center rounded-sm bg-blue-600 text-white shadow cursor-nwse-resize"
                  >
                    <Move className="h-2.5 w-2.5" />
                  </button>
                )}
              </div>
            );
          })}

          {/* Optional T5 Captions Overlay (OFF by default) */}
          {activeCaption && (
            <div className="pointer-events-none absolute inset-x-[8%] bottom-[10%] flex justify-center">
              <div className="rounded-lg bg-slate-900/85 px-3 py-1.5 text-center text-xs font-medium text-white shadow">
                {activeCaption.text}
              </div>
            </div>
          )}

          {/* Locked Non-Editable Corner Watermark Overlay (shown on preview canvas UI only; baked ONLY on final export) */}
          {wmEnabled && editor.settings.showWatermarkOverlay && !previewVideoUrl && (
            <>
              <div
                aria-hidden="true"
                className="pointer-events-none select-none absolute top-2 left-2.5 text-[10px] font-medium tracking-tight text-slate-700/80"
                style={{ opacity: wmOpacity }}
              >
                {wmText}
              </div>
              <div
                aria-hidden="true"
                className="pointer-events-none select-none absolute bottom-2 right-2.5 text-[10px] font-medium tracking-tight text-slate-700/80"
                style={{ opacity: wmOpacity }}
              >
                {wmText}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

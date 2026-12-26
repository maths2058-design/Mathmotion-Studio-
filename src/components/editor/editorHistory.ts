import {
  clampEditorNumber,
  computeSpeedRampSegments,
  evaluateClipSpeedAtSourceSec,
  getClipTimelineDuration,
  isTrackCompatible,
  mapClipTimelineOffsetToSourceSec,
  sanitizeSpeedKeys,
  type EditorClip,
  type EditorMarker,
  type EditorState,
  type EditorSyncWarning,
  type EditorTrackId,
  type SpeedKey,
} from '../../../shared/editorTypes';

export interface HistoryEntry {
  id: string;
  label: string;
  state: EditorState;
  timestamp: number;
}

export const MAX_UNDO_STEPS = 200;

export function cloneEditorState(s: EditorState): EditorState {
  return JSON.parse(JSON.stringify(s)) as EditorState;
}

export function formatTimecode(sec: number, fps = 30): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  const secs = Math.floor(rem);
  const frames = Math.min(fps - 1, Math.floor((rem - secs) * fps));
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(frames).padStart(2, '0')}`;
}

export function formatShortSec(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  if (safe < 60) return `${safe.toFixed(1)}s`;
  const m = Math.floor(safe / 60);
  const s = Math.floor(safe % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function getTimelineEndSec(state: EditorState): number {
  const clipMax = state.clips.reduce(
    (max, c) => Math.max(max, c.startSec + getClipTimelineDuration(c)),
    0
  );
  const markMax = state.markers.reduce((max, m) => Math.max(max, m.timeSec), 0);
  return Math.max(10, Math.ceil(Math.max(clipMax, markMax) + 4));
}

export interface SnapResult {
  snappedSec: number;
  guideSec: number | null;
}

/**
 * Snap within 8px to playhead, clip edges, markers, scene marks, or optional 0.5s grid.
 * When Alt is held (`altFree`), snapping and grid quantization are both bypassed (0.01s free precision).
 */
export function snapTimelineTime(opts: {
  rawSec: number;
  state: EditorState;
  playheadSec: number;
  excludeClipIds?: Set<string>;
  zoomPxPerSec: number;
  altFree?: boolean;
  extraCandidates?: number[];
}): SnapResult {
  const clamped = Math.max(0, opts.rawSec);
  if (opts.altFree || !opts.state.settings.snapEnabled) {
    return { snappedSec: Number(clamped.toFixed(2)), guideSec: null };
  }

  const pxPerSec = Math.max(8, opts.zoomPxPerSec);
  const thresholdSec = Math.max(0.05, Math.min(0.45, 8 / pxPerSec));
  const candidates: number[] = [0, opts.playheadSec, ...(opts.extraCandidates || [])];

  for (const m of opts.state.markers) {
    candidates.push(m.timeSec);
  }
  for (const c of opts.state.clips) {
    if (opts.excludeClipIds?.has(c.id)) continue;
    candidates.push(c.startSec, c.startSec + getClipTimelineDuration(c));
  }

  let bestTarget: number | null = null;
  let bestDist = thresholdSec;
  for (const cand of candidates) {
    const d = Math.abs(cand - clamped);
    if (d <= bestDist) {
      bestDist = d;
      bestTarget = cand;
    }
  }

  if (bestTarget !== null) {
    return { snappedSec: Number(Math.max(0, bestTarget).toFixed(3)), guideSec: bestTarget };
  }

  const grid = Number(opts.state.settings.snapGridSec) || 0;
  if (grid > 0.04) {
    const gridSnapped = Math.round(clamped / grid) * grid;
    if (Math.abs(gridSnapped - clamped) <= thresholdSec) {
      return { snappedSec: Number(Math.max(0, gridSnapped).toFixed(3)), guideSec: null };
    }
  }
  return { snappedSec: Number(clamped.toFixed(2)), guideSec: null };
}

export function deleteClipsFromState(
  state: EditorState,
  clipIds: Set<string>,
  ripple: boolean
): EditorState {
  if (clipIds.size === 0) return state;
  const tracksById = new Map(state.tracks.map((t) => [t.id, t]));
  const removed = state.clips.filter((c) => clipIds.has(c.id) && !c.locked && !tracksById.get(c.track)?.locked);
  if (removed.length === 0) return state;

  const removedIds = new Set(removed.map((c) => c.id));
  const linkVoice = Boolean(state.settings.linkVoiceToScene);
  let nextClips = state.clips.filter((c) => !removedIds.has(c.id));
  let nextMarkers = [...state.markers];

  if (ripple) {
    const affectedTracks = state.settings.rippleAllTracks
      ? null
      : new Set(removed.map((r) => r.track));
    // Process deletions right-to-left so downstream shifts compose cleanly
    const sortedRemoved = [...removed].sort((a, b) => b.startSec - a.startSec);
    for (const r of sortedRemoved) {
      const gap = getClipTimelineDuration(r);
      const cutAt = r.startSec;
      const cutEnd = cutAt + gap;
      const deletingLinkedScene = linkVoice && r.kind === 'scene';
      const deletedBlock = typeof r.blockIndex === 'number' ? r.blockIndex : null;

      // Also carry/remove linked voice clips & markers when deleting a scene with linkVoiceToScene ON
      nextClips = nextClips
        .filter((c) => {
          if (deletingLinkedScene && deletedBlock !== null && c.kind === 'voice' && c.blockIndex === deletedBlock) {
            return false;
          }
          return true;
        })
        .map((c) => {
          if (c.locked || tracksById.get(c.track)?.locked) return c;
          const onVoiceLayer = deletingLinkedScene && c.kind === 'voice';
          if (affectedTracks && !affectedTracks.has(c.track) && !onVoiceLayer) return c;
          if (c.startSec >= cutAt - 0.01) {
            return { ...c, startSec: Number(Math.max(0, c.startSec - gap).toFixed(3)) };
          }
          return c;
        });

      // Ripple markers: remove markers belonging strictly inside the removed scene span (if scene deleted),
      // and shift all downstream markers left by the ripple gap!
      nextMarkers = nextMarkers
        .filter((m) => {
          if (r.kind === 'scene' && deletedBlock !== null && m.kind === 'scene_mark' && m.blockIndex === deletedBlock) {
            return false;
          }
          if (r.kind === 'scene' && m.timeSec >= cutAt + 0.02 && m.timeSec < cutEnd - 0.02) {
            return false;
          }
          return true;
        })
        .map((m) =>
          m.timeSec >= cutAt - 0.01
            ? { ...m, timeSec: Number(Math.max(0, m.timeSec - gap).toFixed(3)) }
            : m
        );
    }
  }

  return {
    ...state,
    clips: nextClips,
    markers: nextMarkers.sort((a, b) => a.timeSec - b.timeSec),
    updatedAt: new Date().toISOString(),
  };
}

export function splitClipClient(
  state: EditorState,
  clipId: string,
  atSec: number
): { editor: EditorState; error?: undefined } | { editor?: undefined; error: string } {
  const target = state.clips.find((c) => c.id === clipId);
  if (!target) return { error: 'Select a clip to split.' };
  const track = state.tracks.find((t) => t.id === target.track);
  if (target.locked || track?.locked) return { error: 'Cannot split a locked clip or track.' };

  const dur = getClipTimelineDuration(target);
  const clipStart = target.startSec;
  const clipEnd = clipStart + dur;
  if (atSec <= clipStart + 0.08 || atSec >= clipEnd - 0.08) {
    return { error: 'Move the playhead inside the clip to split it.' };
  }

  const speed = clampEditorNumber(target.speed, 0.25, 4.0, 1.0);
  const leftDur = atSec - clipStart;
  const mediaPlayDur =
    target.kind === 'scene' && target.speedKeys?.length
      ? computeSpeedRampSegments(target).totalPlayDurSec
      : Math.max(0.05, (target.outSec - target.inSec) / speed);
  const uid = Math.random().toString(36).slice(2, 8);

  let leftClip: EditorClip;
  let rightClip: EditorClip;

  if (target.kind === 'scene' && leftDur >= mediaPlayDur - 0.02) {
    const leftHold = Math.max(0, leftDur - mediaPlayDur);
    const rightHold = Math.max(0, clipEnd - atSec - 0.05 / speed);
    const tailIn = Math.max(target.inSec, target.outSec - 0.06);
    leftClip = { ...target, holdSec: Number(leftHold.toFixed(3)) };
    rightClip = {
      ...target,
      id: `${target.id}-p2-${uid}`,
      label: `${target.label} (pt 2)`,
      inSec: Number(tailIn.toFixed(3)),
      outSec: target.outSec,
      startSec: Number(atSec.toFixed(3)),
      holdSec: Number(rightHold.toFixed(3)),
      speedKeys: undefined,
      groupId: undefined,
    };
  } else {
    const rawSplitPoint =
      target.kind === 'scene' && target.speedKeys?.length
        ? mapClipTimelineOffsetToSourceSec(target, leftDur)
        : target.inSec + leftDur * speed;
    const splitPoint = Math.min(target.outSec - 0.04, Math.max(target.inSec + 0.04, rawSplitPoint));

    let leftSpeedKeys: SpeedKey[] | undefined;
    let rightSpeedKeys: SpeedKey[] | undefined;
    if (target.kind === 'scene' && target.speedKeys?.length) {
      const splitSpeed = Number(evaluateClipSpeedAtSourceSec(target, splitPoint).toFixed(3));
      leftSpeedKeys = sanitizeSpeedKeys(
        [
          ...target.speedKeys.filter((k) => k.t < splitPoint - 0.01),
          { t: Number(splitPoint.toFixed(3)), speed: splitSpeed, ease: 'linear' },
        ],
        target.mediaDurationSec
      );
      rightSpeedKeys = sanitizeSpeedKeys(
        [
          { t: Number(splitPoint.toFixed(3)), speed: splitSpeed, ease: 'linear' },
          ...target.speedKeys.filter((k) => k.t > splitPoint + 0.01),
        ],
        target.mediaDurationSec
      );
    }

    leftClip = {
      ...target,
      outSec: Number(splitPoint.toFixed(3)),
      holdSec: 0,
      ...(leftSpeedKeys ? { speedKeys: leftSpeedKeys } : {}),
    };
    rightClip = {
      ...target,
      id: `${target.id}-p2-${uid}`,
      label: `${target.label} (pt 2)`,
      inSec: Number(splitPoint.toFixed(3)),
      outSec: target.outSec,
      startSec: Number(atSec.toFixed(3)),
      holdSec: target.holdSec,
      ...(rightSpeedKeys ? { speedKeys: rightSpeedKeys } : {}),
      groupId: undefined,
    };
  }

  return {
    editor: {
      ...state,
      clips: state.clips.flatMap((c) => (c.id === clipId ? [leftClip, rightClip] : [c])),
      updatedAt: new Date().toISOString(),
    },
  };
}

export function splitClipAtMarkClient(
  state: EditorState,
  clipId: string,
  nearSec: number
): { editor: EditorState; splitAtSec: number; marker: EditorMarker } | { error: string } {
  const target = state.clips.find((c) => c.id === clipId);
  if (!target) return { error: 'Select a clip inside the timeline first.' };
  const clipStart = target.startSec;
  const clipEnd = clipStart + getClipTimelineDuration(target);
  const inside = state.markers.filter((m) => m.timeSec > clipStart + 0.08 && m.timeSec < clipEnd - 0.08);
  if (inside.length === 0) {
    return { error: 'No scene mark lies inside the selected clip.' };
  }
  inside.sort((a, b) => Math.abs(a.timeSec - nearSec) - Math.abs(b.timeSec - nearSec));
  const chosen = inside[0];
  const res = splitClipClient(state, clipId, chosen.timeSec);
  if ('error' in res && res.error) return { error: res.error };
  return { editor: res.editor!, splitAtSec: chosen.timeSec, marker: chosen };
}

/** Cut Left (trim start up to playhead) or Cut Right (trim end from playhead onward). */
export function trimClipEdgeToPlayheadClient(
  state: EditorState,
  clipId: string,
  edge: 'left' | 'right',
  playheadSec: number
): { editor: EditorState; error?: undefined } | { editor?: undefined; error: string } {
  const target = state.clips.find((c) => c.id === clipId);
  if (!target) return { error: 'Select a clip to cut.' };

  const splitRes = splitClipClient(state, clipId, playheadSec);
  if ('error' in splitRes && splitRes.error) {
    return { error: splitRes.error.replace(/split/gi, 'cut') };
  }

  const splitClips = splitRes.editor!.clips;
  const leftIdx = splitClips.findIndex((c) => c.id === clipId);
  const rightIdx = splitClips.findIndex((c) => c.id.startsWith(`${clipId}-p2-`));
  if (leftIdx < 0 || rightIdx < 0) {
    return { error: 'Could not cut clip at playhead.' };
  }

  const leftClip = splitClips[leftIdx];
  const rightClip = splitClips[rightIdx];

  if (edge === 'right') {
    // Keep leftClip (drop rightClip). If rippleMove is ON, shift downstream clips left.
    const removedDur = getClipTimelineDuration(rightClip);
    let nextState: EditorState = {
      ...splitRes.editor!,
      clips: splitClips.filter((_, idx) => idx !== rightIdx),
      updatedAt: new Date().toISOString(),
    };
    if (state.settings.rippleMove && removedDur > 0.01) {
      const tracksById = new Map(state.tracks.map((t) => [t.id, t]));
      const rippleAll = Boolean(state.settings.rippleAllTracks);
      nextState = {
        ...nextState,
        clips: nextState.clips.map((c) => {
          if (c.id === leftClip.id || c.locked || tracksById.get(c.track)?.locked) return c;
          if (!rippleAll && c.track !== target.track) return c;
          if (c.startSec >= playheadSec - 0.02) {
            return { ...c, startSec: Number(Math.max(0, c.startSec - removedDur).toFixed(3)) };
          }
          return c;
        }),
      };
    }
    return { editor: nextState };
  }

  // edge === 'left': keep rightClip (preserving target id & label), drop leftClip
  const removedLeftDur = getClipTimelineDuration(leftClip);
  const preservedRight: EditorClip = {
    ...rightClip,
    id: target.id,
    label: target.label,
    groupId: target.groupId,
  };
  let nextClips = splitClips
    .filter((_, idx) => idx !== leftIdx)
    .map((c) => (c.id === rightClip.id ? preservedRight : c));

  if (state.settings.rippleMove && removedLeftDur > 0.01) {
    const tracksById = new Map(state.tracks.map((t) => [t.id, t]));
    const rippleAll = Boolean(state.settings.rippleAllTracks);
    nextClips = nextClips.map((c) => {
      if (c.locked || tracksById.get(c.track)?.locked) return c;
      if (!rippleAll && c.track !== target.track) return c;
      if (c.id === target.id || c.startSec >= playheadSec - 0.02) {
        return { ...c, startSec: Number(Math.max(0, c.startSec - removedLeftDur).toFixed(3)) };
      }
      return c;
    });
  }

  return {
    editor: {
      ...splitRes.editor!,
      clips: nextClips,
      updatedAt: new Date().toISOString(),
    },
  };
}

export function nudgeClipsInState(
  state: EditorState,
  selectedIds: Set<string>,
  deltaSec: number
): EditorState {
  if (selectedIds.size === 0 || Math.abs(deltaSec) < 1e-4) return state;
  const tracksById = new Map(state.tracks.map((t) => [t.id, t]));
  let minAllowedDelta = deltaSec;
  for (const c of state.clips) {
    if (!selectedIds.has(c.id)) continue;
    if (c.locked || tracksById.get(c.track)?.locked) continue;
    if (c.startSec + minAllowedDelta < 0) {
      minAllowedDelta = -c.startSec;
    }
  }
  const movedBlocks = new Map<number, number>();
  if (state.settings.linkVoiceToScene) {
    for (const c of state.clips) {
      if (selectedIds.has(c.id) && c.kind === 'scene' && typeof c.blockIndex === 'number' && !c.locked) {
        movedBlocks.set(c.blockIndex, minAllowedDelta);
      }
    }
  }

  const nextClips = state.clips.map((c) => {
    const blkDelta =
      c.kind === 'voice' && typeof c.blockIndex === 'number' ? movedBlocks.get(c.blockIndex) : undefined;
    if (!selectedIds.has(c.id) && blkDelta === undefined) return c;
    if (c.locked || tracksById.get(c.track)?.locked) return c;
    const d = selectedIds.has(c.id) ? minAllowedDelta : blkDelta!;
    return {
      ...c,
      startSec: Number(Math.max(0, c.startSec + d).toFixed(3)),
    };
  });

  const nextMarkers =
    movedBlocks.size > 0
      ? state.markers.map((m) => {
          if (typeof m.blockIndex === 'number' && movedBlocks.has(m.blockIndex)) {
            return {
              ...m,
              timeSec: Number(Math.max(0, m.timeSec + movedBlocks.get(m.blockIndex)!).toFixed(3)),
            };
          }
          return m;
        })
      : state.markers;

  return {
    ...state,
    clips: nextClips,
    markers: nextMarkers,
    updatedAt: new Date().toISOString(),
  };
}

export function applyMovedClipsToState(opts: {
  baseState: EditorState;
  movedClipDeltas: Map<string, { startSec: number; track: EditorTrackId }>;
  anchorDeltaSec: number;
  anchorOriginalEndSec: number;
  anchorTrack: EditorTrackId;
}): EditorState {
  const { baseState, movedClipDeltas, anchorDeltaSec, anchorOriginalEndSec, anchorTrack } = opts;
  const tracksById = new Map(baseState.tracks.map((t) => [t.id, t]));
  const useRipple = Boolean(baseState.settings.rippleMove) && Math.abs(anchorDeltaSec) > 0.005;
  const rippleAll = Boolean(baseState.settings.rippleAllTracks);
  const linkVoice = Boolean(baseState.settings.linkVoiceToScene);

  // Track which scene blocks moved explicitly so linked voices & scene_marks ride along when Link is ON
  const movedSceneBlockDeltas = new Map<number, number>();
  if (linkVoice) {
    for (const c of baseState.clips) {
      const m = movedClipDeltas.get(c.id);
      if (m && c.kind === 'scene' && typeof c.blockIndex === 'number') {
        movedSceneBlockDeltas.set(c.blockIndex, Number((m.startSec - c.startSec).toFixed(3)));
      }
    }
  }

  const nextClips = baseState.clips.map((c) => {
    const moved = movedClipDeltas.get(c.id);
    if (moved) {
      const targetTrack =
        isTrackCompatible(c.kind, moved.track) && !tracksById.get(moved.track)?.locked
          ? moved.track
          : c.track;
      return {
        ...c,
        startSec: Number(Math.max(0, moved.startSec).toFixed(3)),
        track: targetTrack,
      };
    }

    if (linkVoice && c.kind === 'voice' && typeof c.blockIndex === 'number' && !c.locked && !tracksById.get(c.track)?.locked) {
      const blkDelta = movedSceneBlockDeltas.get(c.blockIndex);
      if (blkDelta !== undefined) {
        return {
          ...c,
          startSec: Number(Math.max(0, c.startSec + blkDelta).toFixed(3)),
        };
      }
    }

    if (useRipple && !c.locked && !tracksById.get(c.track)?.locked) {
      const linkedVoiceCarry = linkVoice && anchorTrack === 'T1' && c.kind === 'voice';
      const sameOrAll = rippleAll || c.track === anchorTrack || linkedVoiceCarry;
      if (sameOrAll && c.startSec >= anchorOriginalEndSec - 0.05) {
        return {
          ...c,
          startSec: Number(Math.max(0, c.startSec + anchorDeltaSec).toFixed(3)),
        };
      }
    }
    return c;
  });

  // Move markers attached to moved scene blocks or shifted via ripple move
  const nextMarkers = baseState.markers.map((m) => {
    if (linkVoice && typeof m.blockIndex === 'number' && movedSceneBlockDeltas.has(m.blockIndex)) {
      return {
        ...m,
        timeSec: Number(Math.max(0, m.timeSec + movedSceneBlockDeltas.get(m.blockIndex)!).toFixed(3)),
      };
    }
    if (useRipple && m.timeSec >= anchorOriginalEndSec - 0.05) {
      return {
        ...m,
        timeSec: Number(Math.max(0, m.timeSec + anchorDeltaSec).toFixed(3)),
      };
    }
    return m;
  });

  return {
    ...baseState,
    clips: nextClips,
    markers: nextMarkers,
    updatedAt: new Date().toISOString(),
  };
}

export function duplicateOrPasteClips(
  state: EditorState,
  sourceClips: EditorClip[],
  targetStartSec: number
): { state: EditorState; newIds: string[] } {
  if (sourceClips.length === 0) return { state, newIds: [] };
  const minStart = Math.min(...sourceClips.map((c) => c.startSec));
  const created: EditorClip[] = [];
  const newIds: string[] = [];

  for (const src of sourceClips) {
    const uid = Math.random().toString(36).slice(2, 8);
    const id = `${src.kind}-${uid}`;
    const offset = src.startSec - minStart;
    created.push({
      ...src,
      id,
      startSec: Number(Math.max(0, targetStartSec + offset).toFixed(3)),
      locked: false,
      groupId: undefined,
    });
    newIds.push(id);
  }

  return {
    state: {
      ...state,
      clips: [...state.clips, ...created],
      updatedAt: new Date().toISOString(),
    },
    newIds,
  };
}

export function toggleGroupSelection(state: EditorState, selectedIds: Set<string>, group: boolean): EditorState {
  if (group) {
    if (selectedIds.size < 2) return state;
    const gid = `grp_${Math.random().toString(36).slice(2, 8)}`;
    return {
      ...state,
      clips: state.clips.map((c) => (selectedIds.has(c.id) ? { ...c, groupId: gid } : c)),
      updatedAt: new Date().toISOString(),
    };
  }
  const groupIds = new Set<string>();
  for (const c of state.clips) {
    if (selectedIds.has(c.id) && c.groupId) groupIds.add(c.groupId);
  }
  if (groupIds.size === 0) return state;
  return {
    ...state,
    clips: state.clips.map((c) => (c.groupId && groupIds.has(c.groupId) ? { ...c, groupId: undefined } : c)),
    updatedAt: new Date().toISOString(),
  };
}

export function createMarkerAtTime(
  state: EditorState,
  timeSec: number,
  label?: string
): { state: EditorState; marker: EditorMarker } {
  const teacherCount = state.markers.filter((m) => m.kind === 'teacher').length;
  const marker: EditorMarker = {
    id: `m-${Math.random().toString(36).slice(2, 8)}`,
    timeSec: Number(Math.max(0, timeSec).toFixed(3)),
    label: (label && label.trim()) || `Cue ${teacherCount + 1}`,
    kind: 'teacher',
    locked: false,
  };
  return {
    state: {
      ...state,
      markers: [...state.markers, marker].sort((a, b) => a.timeSec - b.timeSec),
      updatedAt: new Date().toISOString(),
    },
    marker,
  };
}

/** Freeze frame here: split scene clip at playhead and set holdSec on the left slice cleanly. */
export function createFreezeFrameSplit(
  state: EditorState,
  clipId: string,
  playheadSec: number,
  holdDurationSec: number
): { editor: EditorState } | { error: string } {
  const hold = clampEditorNumber(holdDurationSec, 0.5, 15, 2.0);
  const clip = state.clips.find((c) => c.id === clipId && c.kind === 'scene');
  if (!clip) return { error: 'Select a scene clip on T1 to insert a freeze frame.' };
  const clipEnd = clip.startSec + getClipTimelineDuration(clip);
  if (playheadSec >= clipEnd - 0.12 && playheadSec <= clipEnd + 0.12) {
    // At the tail of the scene clip: simply extend holdSec
    return {
      editor: {
        ...state,
        clips: state.clips.map((c) =>
          c.id === clip.id ? { ...c, holdSec: Number(((c.holdSec || 0) + hold).toFixed(3)) } : c
        ),
        updatedAt: new Date().toISOString(),
      },
    };
  }
  const splitRes = splitClipClient(state, clipId, playheadSec);
  if ('error' in splitRes && splitRes.error) return { error: splitRes.error };
  const splitClips = splitRes.editor!.clips;
  const rightIdx = splitClips.findIndex((c) => c.id.startsWith(`${clipId}-p2-`));
  const leftIdx = splitClips.findIndex((c) => c.id === clipId);
  if (leftIdx < 0) return { error: 'Could not split scene for freeze frame.' };

  const updated = splitClips.map((c, idx) => {
    if (idx === leftIdx) {
      return { ...c, holdSec: Number(((c.holdSec || 0) + hold).toFixed(3)) };
    }
    if (idx === rightIdx) {
      return { ...c, startSec: Number((c.startSec + hold).toFixed(3)) };
    }
    return c;
  });
  return {
    editor: {
      ...splitRes.editor!,
      clips: updated,
      updatedAt: new Date().toISOString(),
    },
  };
}

/** Fix a single voice_drift or scene_truncated sync warning in one click. */
export function fixSingleSyncWarningInState(state: EditorState, warning: EditorSyncWarning): EditorState {
  if (warning.kind === 'voice_drift' && typeof warning.expectedSec === 'number') {
    return {
      ...state,
      clips: state.clips.map((c) =>
        c.id === warning.clipId
          ? { ...c, startSec: Number(Math.max(0, warning.expectedSec!).toFixed(3)) }
          : c
      ),
      updatedAt: new Date().toISOString(),
    };
  }
  if (warning.kind === 'scene_truncated' && typeof warning.expectedSec === 'number') {
    return resolveSceneOverlapTrim(state, warning.clipId, warning.expectedSec);
  }
  return state;
}

/** Trim earlier overlapping scene clip cleanly so it ends right at nextSceneStart. */
export function resolveSceneOverlapTrim(state: EditorState, clipId: string, trimEndAtSec: number): EditorState {
  return {
    ...state,
    clips: state.clips.map((c) => {
      if (c.id !== clipId || c.kind !== 'scene') return c;
      const targetDur = Math.max(0.15, trimEndAtSec - c.startSec);
      const spd = clampEditorNumber(c.speed, 0.25, 4.0, 1.0);
      const srcPlayDur =
        c.speedKeys?.length
          ? computeSpeedRampSegments(c).totalPlayDurSec
          : (c.outSec - c.inSec) / spd;
      if (targetDur <= srcPlayDur) {
        const nextOut = clampEditorNumber(
          c.inSec + targetDur * spd,
          c.inSec + 0.08,
          c.mediaDurationSec,
          c.outSec
        );
        return { ...c, outSec: Number(nextOut.toFixed(3)), holdSec: 0, crossDissolveSec: undefined };
      }
      return {
        ...c,
        holdSec: Number(Math.max(0, targetDur - srcPlayDur).toFixed(3)),
        crossDissolveSec: undefined,
      };
    }),
    updatedAt: new Date().toISOString(),
  };
}

export function resolveSceneOverlapCrossDissolve(
  state: EditorState,
  clipId: string,
  durationSec = 0.5
): EditorState {
  const cleanDur = Number(clampEditorNumber(durationSec, 0.3, 1.0, 0.5).toFixed(2));
  return {
    ...state,
    clips: state.clips.map((c) =>
      c.id === clipId && c.kind === 'scene' ? { ...c, crossDissolveSec: cleanDur } : c
    ),
    updatedAt: new Date().toISOString(),
  };
}

/** Duplicate read-only scene_mark entries as editable teacher cue markers without duplicates. */
export function importSceneMarksAsTeacherMarkers(state: EditorState): { state: EditorState; addedCount: number } {
  const sceneMarks = state.markers.filter((m) => m.kind === 'scene_mark');
  const existingTeacher = state.markers.filter((m) => m.kind === 'teacher');
  const added: EditorMarker[] = [];

  for (const sm of sceneMarks) {
    const alreadyExists = existingTeacher.some(
      (tm) => Math.abs(tm.timeSec - sm.timeSec) < 0.08 && tm.label === sm.label
    );
    if (alreadyExists) continue;
    added.push({
      id: `m-imp-${sm.markNumber || Math.random().toString(36).slice(2, 6)}-${Math.random().toString(36).slice(2, 5)}`,
      timeSec: Number(sm.timeSec.toFixed(3)),
      label: sm.label,
      kind: 'teacher',
      locked: false,
      blockIndex: sm.blockIndex,
      markNumber: sm.markNumber,
    });
  }
  if (added.length === 0) return { state, addedCount: 0 };
  return {
    state: {
      ...state,
      markers: [...state.markers, ...added].sort((a, b) => a.timeSec - b.timeSec),
      updatedAt: new Date().toISOString(),
    },
    addedCount: added.length,
  };
}

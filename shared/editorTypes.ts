import type { PdfPaletteId, TtsNumberMode, VoiceEngineId, WatermarkSettings } from './studioOptions.ts';

export type EditorTrackId = 'T5' | 'T4' | 'T3' | 'T3_B' | 'T2' | 'T1';
export type EditorClipKind = 'scene' | 'voice' | 'music' | 'annotation' | 'caption';

export type EditorExtendMode = 'hold' | 'speed';

export type EditorEaseKind = 'linear' | 'in' | 'out' | 'inOut';

export interface SpeedKey {
  /** Time in seconds inside the source clip ([0 .. mediaDurationSec]) */
  t: number;
  /** Playback speed multiplier (0.25 .. 4.0) */
  speed: number;
  ease: EditorEaseKind;
}

export type AnnotationEaseKind = 'linear' | 'easeInOut';

export interface AnnotationKeyframe {
  /** Time in seconds relative to annotation clip start ([0 .. duration]) */
  t: number;
  xPct: number;
  yPct: number;
  scale: number;
  opacity: number;
  ease: AnnotationEaseKind;
}

export type EditorAnnotationKind = 'text' | 'arrow' | 'rect' | 'highlight';

export interface EditorAnnotationData {
  kind: EditorAnnotationKind;
  text?: string;
  /** Position & size normalized to 0..100 percentages of the video canvas */
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
  fontSize?: number;
  color: string;
  fillColor?: string;
  fillOpacity?: number;
  strokeWidth?: number;
  fontFamily?: 'serif' | 'sans';
  rotationDeg?: number;
  scale?: number;
  opacity?: number;
  keyframes?: AnnotationKeyframe[];
}

export interface EditorTrack {
  id: EditorTrackId;
  name: string;
  kind: EditorClipKind;
  order: number;
  locked: boolean;
  muted: boolean;
  solo: boolean;
  visible: boolean;
  autoDuck?: boolean;
}

export interface EditorClip {
  id: string;
  track: EditorTrackId;
  kind: EditorClipKind;
  label: string;
  /** Server asset URL e.g. /api/editor/asset/<projectId>/<file> or /api/editor/music/<file> */
  src?: string;
  methodName?: string;
  cacheKey?: string;
  blockIndex?: number;
  sentenceIndex?: number;
  /** Original un-trimmed media duration in seconds */
  mediaDurationSec: number;
  /** Source in-point in seconds (>= 0) */
  inSec: number;
  /** Source out-point in seconds (<= mediaDurationSec) */
  outSec: number;
  /** Timeline placement start in seconds (>= 0) */
  startSec: number;
  /** Playback speed multiplier (0.25 .. 4.0) */
  speed: number;
  /** Variable speed ramp keyframes for T1 scene clips */
  speedKeys?: SpeedKey[];
  /** Play scene clip backwards via FFmpeg reverse (allowed for clips < 20s) */
  reversed?: boolean;
  /** Cross-dissolve duration when overlapping next/prev scene (0 or 0.3..1.0s) */
  crossDissolveSec?: number;
  /** Extra freeze-frame hold after outSec (for T1 scene clips in hold mode) */
  holdSec: number;
  extendMode?: EditorExtendMode;
  /** Audio volume linear gain (0.0 .. 3.0, default 1.0) */
  gain: number;
  /** Audio fade in seconds */
  fadeIn: number;
  /** Audio fade out seconds */
  fadeOut: number;
  locked: boolean;
  muted: boolean;
  solo?: boolean;
  groupId?: string;
  color?: string;
  /** Sentence text for voice / caption clips */
  text?: string;
  voiceName?: string;
  voiceLanguage?: 'English' | 'Nepali';
  voiceSpeed?: number;
  /** Cached thumbnail sprite/frames metadata URL or peak samples (up to 500 points) */
  thumbnailUrls?: string[];
  waveformPeaks?: number[];
  annotation?: EditorAnnotationData;
}

export interface EditorMarker {
  id: string;
  timeSec: number;
  label: string;
  kind: 'scene_mark' | 'teacher';
  locked?: boolean;
  blockIndex?: number;
  markNumber?: number;
  sentenceIndex?: number;
  sentenceDur?: number;
}

export interface EditorSettings {
  snapEnabled: boolean;
  snapGridSec: number;
  rippleMove: boolean;
  rippleAllTracks: boolean;
  linkVoiceToScene: boolean;
  fillGapsWithHold: boolean;
  captionsEnabled: boolean;
  safeAreaGuides: boolean;
  showWatermarkOverlay: boolean;
  previewZoom: 'fit' | '100';
  zoomPxPerSec: number;
  autoDuckMusic: boolean;
  duckLevel: number;
  syncWarnThresholdSec: number;
  preciseSync: boolean;
}

export interface EditorState {
  version: 14;
  editorVersion?: 14;
  projectId: string;
  tracks: EditorTrack[];
  clips: EditorClip[];
  markers: EditorMarker[];
  settings: EditorSettings;
  updatedAt: string;
}

export interface VoiceBlockMeta {
  id: string;
  blockIndex: number;
  sentenceIndex: number;
  text: string;
  spokenText: string;
  file: string;
  src: string;
  durationSec: number;
  startSec: number;
  endSec: number;
  voiceName?: string;
  voiceLanguage?: 'English' | 'Nepali';
  voiceSpeed?: number;
  waveformPeaks: number[];
  color: string;
}

export interface StageAssetMeta {
  index: number;
  methodName: string;
  label: string;
  cacheKey?: string;
  file: string;
  src: string;
  startSec: number;
  endSec: number;
  durationSec: number;
  thumbnailUrls: string[];
}

export interface TimingSentenceEntry {
  k: number;
  dur: number;
  startSec?: number;
  text?: string;
}

export interface TimelineTimingJson {
  version: 14;
  projectId: string;
  orientation: '16:9' | '9:16';
  fps: number;
  totalDurationSec: number;
  stages: StageAssetMeta[];
  voiceBlocks: VoiceBlockMeta[];
  sceneMarks: Array<{
    k: number;
    timeSec: number;
    label: string;
    blockIndex?: number;
    sentenceIndex?: number;
    sentenceDur?: number;
  }>;
  blocks?: Record<string, { sentences: TimingSentenceEntry[] }>;
  musicAssets?: Array<{ id: string; label: string; src: string; durationSec: number; waveformPeaks: number[] }>;
}

export interface EditorSyncWarning {
  id: string;
  kind: 'voice_drift' | 'scene_truncated';
  clipId: string;
  blockIndex: number;
  sentenceIndex?: number;
  timeSec: number;
  diffSec: number;
  expectedSec?: number;
  nextClipId?: string;
  message: string;
}

export interface EditorExportOptions {
  projectId: string;
  resolution: '540p' | '720p' | '1080p' | '1440p' | '4k';
  isPreview?: boolean;
  watermark?: WatermarkSettings;
  colorPalette?: PdfPaletteId;
  ttsNumberMode?: TtsNumberMode;
  voiceEngine?: VoiceEngineId;
}

export const EDITOR_VERSION = 14 as const;
export const MAX_SCENE_REVERSE_SEC = 20;
export const DEFAULT_SYNC_WARN_THRESHOLD_SEC = 0.35;

export const VOICE_BLOCK_COLORS = [
  '#0284C7',
  '#0D9488',
  '#2563EB',
  '#4F46E5',
  '#0891B2',
  '#059669',
  '#D97706',
  '#7C3AED',
];

export const DEFAULT_EDITOR_SETTINGS: EditorSettings = {
  snapEnabled: true,
  snapGridSec: 0.5,
  rippleMove: false,
  rippleAllTracks: false,
  linkVoiceToScene: false,
  fillGapsWithHold: false,
  captionsEnabled: false,
  safeAreaGuides: false,
  showWatermarkOverlay: true,
  previewZoom: 'fit',
  zoomPxPerSec: 44,
  autoDuckMusic: true,
  duckLevel: 0.25,
  syncWarnThresholdSec: DEFAULT_SYNC_WARN_THRESHOLD_SEC,
  preciseSync: false,
};

export interface EditorShortcutSpec {
  id: string;
  keys: string;
  description: string;
  category: 'Transport' | 'Edit' | 'Tools & View';
}

export const EDITOR_SHORTCUTS: EditorShortcutSpec[] = [
  { id: 'play_pause', keys: 'Space / K', description: 'Play or pause timeline preview', category: 'Transport' },
  { id: 'shuttle_rev', keys: 'J', description: 'Shuttle reverse (press again for -2x, -4x)', category: 'Transport' },
  { id: 'shuttle_fwd', keys: 'L', description: 'Shuttle forward (1x, 2x, 4x)', category: 'Transport' },
  { id: 'step_frame', keys: '← / →', description: 'Step 1 frame back or forward', category: 'Transport' },
  { id: 'home_end', keys: 'Home / End', description: 'Jump to timeline start or end', category: 'Transport' },
  { id: 'split', keys: 'B', description: 'Cut / Split selected clip at playhead', category: 'Edit' },
  { id: 'cut_left', keys: '[', description: 'Cut Left (trim clip start up to playhead)', category: 'Edit' },
  { id: 'cut_right', keys: ']', description: 'Cut Right (trim clip end from playhead)', category: 'Edit' },
  { id: 'split_mark', keys: 'Shift+S', description: 'Split clip at nearest scene mark', category: 'Edit' },
  { id: 'delete', keys: 'Delete', description: 'Delete selected clips', category: 'Edit' },
  { id: 'ripple_delete', keys: 'Shift+Delete', description: 'Ripple Cut selected clips (closes gap)', category: 'Edit' },
  { id: 'undo', keys: 'Ctrl/Cmd+Z', description: 'Undo (up to 200 steps)', category: 'Edit' },
  { id: 'redo', keys: 'Ctrl/Cmd+Shift+Z / Y', description: 'Redo', category: 'Edit' },
  { id: 'copy_cut_paste', keys: 'Ctrl/Cmd+C / X / V', description: 'Copy, cut, or paste clips at playhead', category: 'Edit' },
  { id: 'duplicate', keys: 'Ctrl/Cmd+D', description: 'Duplicate selected clips', category: 'Edit' },
  { id: 'group', keys: 'Ctrl/Cmd+G / Shift+G', description: 'Group or ungroup selected clips', category: 'Edit' },
  { id: 'nudge', keys: 'Alt+← / → (Shift: 1s)', description: 'Nudge selected clips by 0.1s (or 1.0s)', category: 'Edit' },
  { id: 'speed_stretch', keys: 'Alt+Drag Right Edge', description: 'Speed-stretch clip (0.25x–4.0x) with preset snaps', category: 'Edit' },
  { id: 'drag_free', keys: 'Alt+Drag Clip', description: 'Temporarily disable snapping while dragging', category: 'Tools & View' },
  { id: 'drag_cancel', keys: 'Esc', description: 'Cancel active drag and restore clip', category: 'Tools & View' },
  { id: 'marker', keys: 'M', description: 'Add teacher marker at playhead', category: 'Tools & View' },
  { id: 'snap', keys: 'S', description: 'Toggle timeline snapping ON/OFF', category: 'Tools & View' },
  { id: 'zoom_steps', keys: '+ / - / \\', description: 'Zoom timeline in, out, or fit', category: 'Tools & View' },
  { id: 'zoom_sel', keys: 'Z / Shift+Z', description: 'Zoom to selection / Zoom to fit timeline', category: 'Tools & View' },
  { id: 'help', keys: '?', description: 'Toggle this keyboard shortcuts reference', category: 'Tools & View' },
];

export function createDefaultEditorTracks(): EditorTrack[] {
  return [
    { id: 'T5', name: 'T5 Captions', kind: 'caption', order: 0, locked: false, muted: true, solo: false, visible: false },
    { id: 'T4', name: 'T4 Music / SFX', kind: 'music', order: 1, locked: false, muted: false, solo: false, visible: true, autoDuck: true },
    { id: 'T3_B', name: 'T3b Voice Layer', kind: 'voice', order: 2, locked: false, muted: false, solo: false, visible: true },
    { id: 'T3', name: 'T3 Voice-over', kind: 'voice', order: 3, locked: false, muted: false, solo: false, visible: true },
    { id: 'T2', name: 'T2 Annotations', kind: 'annotation', order: 4, locked: false, muted: false, solo: false, visible: true },
    { id: 'T1', name: 'T1 Animation', kind: 'scene', order: 5, locked: false, muted: false, solo: false, visible: true },
  ];
}

export function applySpeedEase(u: number, ease: EditorEaseKind): number {
  const x = Math.max(0, Math.min(1, u));
  if (ease === 'in') return x * x;
  if (ease === 'out') return 1 - (1 - x) * (1 - x);
  if (ease === 'inOut') return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
  return x;
}

export function applyAnnotationEase(u: number, ease: AnnotationEaseKind): number {
  const x = Math.max(0, Math.min(1, u));
  if (ease === 'easeInOut') return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
  return x;
}

export function evaluateClipSpeedAtSourceSec(
  clip: Pick<EditorClip, 'speed' | 'speedKeys'>,
  sourceSec: number
): number {
  const baseSpeed = Math.min(4.0, Math.max(0.25, Number(clip.speed) || 1.0));
  const keys = clip.speedKeys;
  if (!keys || keys.length === 0) return baseSpeed;
  if (keys.length === 1) return Math.min(4.0, Math.max(0.25, keys[0].speed));
  if (sourceSec <= keys[0].t) return Math.min(4.0, Math.max(0.25, keys[0].speed));
  const last = keys[keys.length - 1];
  if (sourceSec >= last.t) return Math.min(4.0, Math.max(0.25, last.speed));
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (sourceSec >= a.t && sourceSec <= b.t) {
      const span = Math.max(1e-5, b.t - a.t);
      const frac = applySpeedEase((sourceSec - a.t) / span, b.ease || a.ease || 'linear');
      const val = a.speed + (b.speed - a.speed) * frac;
      return Math.min(4.0, Math.max(0.25, val));
    }
  }
  return baseSpeed;
}

export interface SpeedRampSegment {
  srcStart: number;
  srcEnd: number;
  avgSpeed: number;
  timelineStart: number;
  timelineDur: number;
}

/**
 * Shared speed-ramp piecewise integration (identical between preview & FFmpeg export).
 * Uses ~0.1s source steps so total timeline duration equals the integral of 1 / speed(t) dt.
 */
export function computeSpeedRampSegments(
  clip: Pick<EditorClip, 'inSec' | 'outSec' | 'speed' | 'speedKeys'>,
  stepSec = 0.1
): { segments: SpeedRampSegment[]; totalPlayDurSec: number } {
  const inS = Number(clip.inSec) || 0;
  const outS = Math.max(inS + 0.05, Number(clip.outSec) || inS + 0.05);
  const srcLen = outS - inS;
  const keys = clip.speedKeys;
  if (!keys || keys.length === 0) {
    const spd = Math.min(4.0, Math.max(0.25, Number(clip.speed) || 1.0));
    const dur = srcLen / spd;
    return {
      segments: [{ srcStart: inS, srcEnd: outS, avgSpeed: spd, timelineStart: 0, timelineDur: dur }],
      totalPlayDurSec: dur,
    };
  }

  // Adaptive step so very long clips stay <= 180 segments while short clips keep ~0.1s resolution
  const effStep = Math.max(0.05, stepSec, srcLen / 180);
  const nSteps = Math.max(1, Math.round(srcLen / effStep));
  const actualStep = srcLen / nSteps;

  const segments: SpeedRampSegment[] = [];
  let tCursor = 0;
  for (let i = 0; i < nSteps; i++) {
    const s0 = inS + i * actualStep;
    const s1 = i === nSteps - 1 ? outS : inS + (i + 1) * actualStep;
    const mid = (s0 + s1) * 0.5;
    // Simpson-like 3-point speed average for tight ease parity
    const v0 = evaluateClipSpeedAtSourceSec(clip, s0);
    const vm = evaluateClipSpeedAtSourceSec(clip, mid);
    const v1 = evaluateClipSpeedAtSourceSec(clip, s1);
    const invAvg = (1 / v0 + 4 / vm + 1 / v1) / 6;
    const tlDur = Math.max(0.01, (s1 - s0) * invAvg);
    const effAvgSpeed = (s1 - s0) / tlDur;
    segments.push({
      srcStart: Number(s0.toFixed(4)),
      srcEnd: Number(s1.toFixed(4)),
      avgSpeed: Number(effAvgSpeed.toFixed(4)),
      timelineStart: Number(tCursor.toFixed(4)),
      timelineDur: Number(tlDur.toFixed(4)),
    });
    tCursor += tlDur;
  }

  return { segments, totalPlayDurSec: tCursor };
}

/** Map timeline offset inside clip (relative to clip.startSec) -> source video timestamp (seconds). */
export function mapClipTimelineOffsetToSourceSec(
  clip: Pick<EditorClip, 'inSec' | 'outSec' | 'speed' | 'speedKeys' | 'reversed'>,
  offsetSec: number
): number {
  const { segments, totalPlayDurSec } = computeSpeedRampSegments(clip);
  const clampedOff = Math.max(0, Math.min(totalPlayDurSec, offsetSec));
  let srcTime = Number(clip.inSec) || 0;
  for (const seg of segments) {
    if (clampedOff <= seg.timelineStart + seg.timelineDur + 1e-6) {
      const local = Math.max(0, Math.min(seg.timelineDur, clampedOff - seg.timelineStart));
      const frac = seg.timelineDur > 1e-6 ? local / seg.timelineDur : 0;
      srcTime = seg.srcStart + frac * (seg.srcEnd - seg.srcStart);
      break;
    }
    srcTime = seg.srcEnd;
  }
  if (clip.reversed) {
    const inS = Number(clip.inSec) || 0;
    const outS = Math.max(inS + 0.05, Number(clip.outSec) || inS + 0.05);
    return Math.max(inS, Math.min(outS, inS + outS - srcTime));
  }
  return srcTime;
}

/** Evaluate interpolated annotation transform at timeline time `tAbsSec`. */
export function evaluateAnnotationAtTime(
  clip: Pick<EditorClip, 'startSec' | 'inSec' | 'outSec' | 'speed' | 'holdSec' | 'kind' | 'annotation'>,
  tAbsSec: number
): EditorAnnotationData & { scale: number; opacity: number } {
  const base = clip.annotation!;
  const baseScale = clampEditorNumber(base.scale, 0.2, 3.0, 1.0);
  const baseOpacity = clampEditorNumber(base.opacity, 0, 1, 1.0);
  const kfs = base.keyframes;
  if (!kfs || kfs.length === 0) {
    return { ...base, scale: baseScale, opacity: baseOpacity };
  }
  const relT = Math.max(0, tAbsSec - clip.startSec);
  const sorted = [...kfs].sort((a, b) => a.t - b.t);
  if (relT <= sorted[0].t) {
    return {
      ...base,
      xPct: sorted[0].xPct,
      yPct: sorted[0].yPct,
      scale: sorted[0].scale,
      opacity: sorted[0].opacity,
    };
  }
  const last = sorted[sorted.length - 1];
  if (relT >= last.t) {
    return {
      ...base,
      xPct: last.xPct,
      yPct: last.yPct,
      scale: last.scale,
      opacity: last.opacity,
    };
  }
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (relT >= a.t && relT <= b.t) {
      const span = Math.max(1e-5, b.t - a.t);
      const u = applyAnnotationEase((relT - a.t) / span, b.ease || a.ease || 'linear');
      return {
        ...base,
        xPct: Number((a.xPct + (b.xPct - a.xPct) * u).toFixed(2)),
        yPct: Number((a.yPct + (b.yPct - a.yPct) * u).toFixed(2)),
        scale: Number((a.scale + (b.scale - a.scale) * u).toFixed(3)),
        opacity: Number((a.opacity + (b.opacity - a.opacity) * u).toFixed(3)),
      };
    }
  }
  return { ...base, scale: baseScale, opacity: baseOpacity };
}

export function getClipTimelineDuration(
  clip: Pick<EditorClip, 'inSec' | 'outSec' | 'speed' | 'holdSec' | 'kind' | 'speedKeys'>
): number {
  const hold = clip.kind === 'scene' ? Math.max(0, Number(clip.holdSec) || 0) : 0;
  if (clip.kind === 'scene' && clip.speedKeys && clip.speedKeys.length > 0) {
    const { totalPlayDurSec } = computeSpeedRampSegments(clip);
    return Number((totalPlayDurSec + hold).toFixed(3));
  }
  const srcLen = Math.max(0.05, Number(clip.outSec) - Number(clip.inSec));
  const spd = Math.min(4.0, Math.max(0.25, Number(clip.speed) || 1.0));
  return Number((srcLen / spd + hold).toFixed(3));
}

export function isTrackCompatible(clipKind: EditorClipKind, targetTrack: EditorTrackId): boolean {
  if (clipKind === 'scene') return targetTrack === 'T1';
  if (clipKind === 'voice') return targetTrack === 'T3' || targetTrack === 'T3_B';
  if (clipKind === 'annotation') return targetTrack === 'T2';
  if (clipKind === 'music') return targetTrack === 'T4';
  if (clipKind === 'caption') return targetTrack === 'T5';
  return false;
}

export function getTrackIncompatibilityReason(clipKind: EditorClipKind, targetTrack: EditorTrackId): string {
  if (isTrackCompatible(clipKind, targetTrack)) return '';
  if (clipKind === 'scene') return 'Video scene clips belong on T1 Animation.';
  if (clipKind === 'voice') return 'Voice clips can only be placed on T3 Voice-over or T3b Voice Layer.';
  if (clipKind === 'music') return 'Music & SFX clips belong on T4 Music / SFX.';
  if (clipKind === 'annotation') return 'Annotations belong on T2 Annotations.';
  return 'Captions belong on T5 Captions.';
}

export function clampEditorNumber(val: unknown, min: number, max: number, fallback: number): number {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

export function sanitizeSpeedKeys(raw: unknown, mediaDurationSec: number): SpeedKey[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const parsed: SpeedKey[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const k = item as Partial<SpeedKey>;
    const ease: EditorEaseKind =
      k.ease === 'in' || k.ease === 'out' || k.ease === 'inOut' || k.ease === 'linear' ? k.ease : 'linear';
    parsed.push({
      t: Number(clampEditorNumber(k.t, 0, Math.max(0.05, mediaDurationSec), 0).toFixed(3)),
      speed: Number(clampEditorNumber(k.speed, 0.25, 4.0, 1.0).toFixed(3)),
      ease,
    });
  }
  if (parsed.length === 0) return undefined;
  parsed.sort((a, b) => a.t - b.t);
  return parsed.slice(0, 32);
}

export function sanitizeAnnotationKeyframes(raw: unknown): AnnotationKeyframe[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const out: AnnotationKeyframe[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const k = item as Partial<AnnotationKeyframe>;
    out.push({
      t: Number(clampEditorNumber(k.t, 0, 7200, 0).toFixed(3)),
      xPct: Number(clampEditorNumber(k.xPct, 0, 95, 10).toFixed(2)),
      yPct: Number(clampEditorNumber(k.yPct, 0, 95, 15).toFixed(2)),
      scale: Number(clampEditorNumber(k.scale, 0.2, 3.0, 1.0).toFixed(3)),
      opacity: Number(clampEditorNumber(k.opacity, 0, 1, 1.0).toFixed(3)),
      ease: k.ease === 'easeInOut' ? 'easeInOut' : 'linear',
    });
  }
  if (out.length === 0) return undefined;
  out.sort((a, b) => a.t - b.t);
  return out.slice(0, 32);
}

export function sanitizeEditorState(raw: unknown, projectId: string): EditorState {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const defaultTracks = createDefaultEditorTracks();
  const rawTracks = Array.isArray(obj.tracks) ? obj.tracks : [];
  const trackMap = new Map<EditorTrackId, EditorTrack>();
  for (const dt of defaultTracks) trackMap.set(dt.id, dt);
  for (const rt of rawTracks) {
    if (!rt || typeof rt !== 'object') continue;
    const t = rt as Partial<EditorTrack>;
    if (t.id && trackMap.has(t.id)) {
      const base = trackMap.get(t.id)!;
      trackMap.set(t.id, {
        ...base,
        locked: Boolean(t.locked),
        muted: Boolean(t.muted),
        solo: Boolean(t.solo),
        visible: typeof t.visible === 'boolean' ? t.visible : base.visible,
        autoDuck: typeof t.autoDuck === 'boolean' ? t.autoDuck : base.autoDuck,
      });
    }
  }

  const rawSettings = obj.settings && typeof obj.settings === 'object' ? (obj.settings as Record<string, unknown>) : {};
  const settings: EditorSettings = {
    snapEnabled: typeof rawSettings.snapEnabled === 'boolean' ? rawSettings.snapEnabled : DEFAULT_EDITOR_SETTINGS.snapEnabled,
    snapGridSec: clampEditorNumber(rawSettings.snapGridSec, 0.05, 5, DEFAULT_EDITOR_SETTINGS.snapGridSec),
    rippleMove: Boolean(rawSettings.rippleMove),
    rippleAllTracks: Boolean(rawSettings.rippleAllTracks),
    linkVoiceToScene:
      typeof rawSettings.linkVoiceToScene === 'boolean'
        ? rawSettings.linkVoiceToScene
        : DEFAULT_EDITOR_SETTINGS.linkVoiceToScene,
    fillGapsWithHold: Boolean(rawSettings.fillGapsWithHold),
    captionsEnabled: Boolean(rawSettings.captionsEnabled),
    safeAreaGuides: Boolean(rawSettings.safeAreaGuides),
    showWatermarkOverlay:
      typeof rawSettings.showWatermarkOverlay === 'boolean' ? rawSettings.showWatermarkOverlay : true,
    previewZoom: rawSettings.previewZoom === '100' ? '100' : 'fit',
    zoomPxPerSec: clampEditorNumber(rawSettings.zoomPxPerSec, 8, 260, DEFAULT_EDITOR_SETTINGS.zoomPxPerSec),
    autoDuckMusic: typeof rawSettings.autoDuckMusic === 'boolean' ? rawSettings.autoDuckMusic : true,
    duckLevel: clampEditorNumber(rawSettings.duckLevel, 0.05, 0.9, DEFAULT_EDITOR_SETTINGS.duckLevel),
    syncWarnThresholdSec: clampEditorNumber(
      rawSettings.syncWarnThresholdSec,
      0.1,
      5.0,
      DEFAULT_EDITOR_SETTINGS.syncWarnThresholdSec
    ),
    preciseSync: Boolean(rawSettings.preciseSync),
  };

  const validKinds = new Set<EditorClipKind>(['scene', 'voice', 'music', 'annotation', 'caption']);
  const validTracks = new Set<EditorTrackId>(['T5', 'T4', 'T3', 'T3_B', 'T2', 'T1']);

  const rawClips = Array.isArray(obj.clips) ? obj.clips : [];
  const clips: EditorClip[] = [];
  for (const rc of rawClips) {
    if (!rc || typeof rc !== 'object') continue;
    const c = rc as Partial<EditorClip>;
    if (typeof c.id !== 'string' || !c.id.trim()) continue;
    if (!c.kind || !validKinds.has(c.kind)) continue;
    const targetTrack: EditorTrackId =
      c.track && validTracks.has(c.track) && isTrackCompatible(c.kind, c.track)
        ? c.track
        : c.kind === 'scene'
          ? 'T1'
          : c.kind === 'voice'
            ? 'T3'
            : c.kind === 'annotation'
              ? 'T2'
              : c.kind === 'music'
                ? 'T4'
                : 'T5';

    const mediaDur = clampEditorNumber(c.mediaDurationSec, 0.1, 7200, 4);
    const inSec = clampEditorNumber(c.inSec, 0, Math.max(0, mediaDur - 0.05), 0);
    const outSec = clampEditorNumber(c.outSec, Math.min(mediaDur, inSec + 0.05), mediaDur, mediaDur);
    const startSec = clampEditorNumber(c.startSec, 0, 14400, 0);
    const speed = clampEditorNumber(c.speed, 0.25, 4.0, 1.0);
    const holdSec = c.kind === 'scene' ? clampEditorNumber(c.holdSec, 0, 120, 0) : 0;
    const speedKeys = c.kind === 'scene' ? sanitizeSpeedKeys(c.speedKeys, mediaDur) : undefined;
    const reversed = c.kind === 'scene' && Boolean(c.reversed) && (outSec - inSec) < MAX_SCENE_REVERSE_SEC;
    const crossDissolveSec =
      c.kind === 'scene' && typeof c.crossDissolveSec === 'number' && c.crossDissolveSec > 0.05
        ? Number(clampEditorNumber(c.crossDissolveSec, 0.3, 1.0, 0.5).toFixed(2))
        : undefined;

    clips.push({
      id: c.id.trim().slice(0, 80),
      track: targetTrack,
      kind: c.kind,
      label: typeof c.label === 'string' && c.label.trim() ? c.label.trim().slice(0, 120) : c.kind,
      ...(typeof c.src === 'string' && c.src.startsWith('/api/editor/') ? { src: c.src } : {}),
      ...(typeof c.methodName === 'string' ? { methodName: c.methodName.slice(0, 80) } : {}),
      ...(typeof c.cacheKey === 'string' ? { cacheKey: c.cacheKey.slice(0, 80) } : {}),
      ...(typeof c.blockIndex === 'number' && Number.isFinite(c.blockIndex) ? { blockIndex: c.blockIndex } : {}),
      ...(typeof c.sentenceIndex === 'number' && Number.isFinite(c.sentenceIndex) ? { sentenceIndex: c.sentenceIndex } : {}),
      mediaDurationSec: Number(mediaDur.toFixed(3)),
      inSec: Number(inSec.toFixed(3)),
      outSec: Number(outSec.toFixed(3)),
      startSec: Number(startSec.toFixed(3)),
      speed: Number(speed.toFixed(3)),
      ...(speedKeys ? { speedKeys } : {}),
      ...(reversed ? { reversed: true } : {}),
      ...(crossDissolveSec ? { crossDissolveSec } : {}),
      holdSec: Number(holdSec.toFixed(3)),
      extendMode: c.extendMode === 'speed' ? 'speed' : 'hold',
      gain: clampEditorNumber(c.gain, 0, 3.0, 1.0),
      fadeIn: clampEditorNumber(c.fadeIn, 0, 15, 0),
      fadeOut: clampEditorNumber(c.fadeOut, 0, 15, 0),
      locked: Boolean(c.locked),
      muted: Boolean(c.muted),
      solo: Boolean(c.solo),
      ...(typeof c.groupId === 'string' && c.groupId.trim() ? { groupId: c.groupId.trim().slice(0, 64) } : {}),
      ...(typeof c.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(c.color) ? { color: c.color } : {}),
      ...(typeof c.text === 'string' ? { text: c.text.slice(0, 2000) } : {}),
      ...(typeof c.voiceName === 'string' ? { voiceName: c.voiceName.slice(0, 64) } : {}),
      ...(c.voiceLanguage === 'Nepali' || c.voiceLanguage === 'English' ? { voiceLanguage: c.voiceLanguage } : {}),
      ...(typeof c.voiceSpeed === 'number' ? { voiceSpeed: clampEditorNumber(c.voiceSpeed, 0.5, 2.0, 1.0) } : {}),
      ...(Array.isArray(c.thumbnailUrls)
        ? {
            thumbnailUrls: c.thumbnailUrls
              .filter((u): u is string => typeof u === 'string' && u.startsWith('/api/editor/'))
              .slice(0, 24),
          }
        : {}),
      ...(Array.isArray(c.waveformPeaks)
        ? {
            waveformPeaks: c.waveformPeaks
              .filter((n): n is number => typeof n === 'number' && Number.isFinite(n))
              .map((n) => Math.max(0, Math.min(1, Number(n.toFixed(3)))))
              .slice(0, 500),
          }
        : {}),
      ...(c.annotation && typeof c.annotation === 'object'
        ? {
            annotation: {
              kind:
                c.annotation.kind === 'arrow' ||
                c.annotation.kind === 'rect' ||
                c.annotation.kind === 'highlight' ||
                c.annotation.kind === 'text'
                  ? c.annotation.kind
                  : 'text',
              ...(typeof c.annotation.text === 'string' ? { text: c.annotation.text.slice(0, 300) } : {}),
              xPct: clampEditorNumber(c.annotation.xPct, 0, 95, 10),
              yPct: clampEditorNumber(c.annotation.yPct, 0, 95, 15),
              wPct: clampEditorNumber(c.annotation.wPct, 4, 100, 60),
              hPct: clampEditorNumber(c.annotation.hPct, 4, 100, 14),
              fontSize: clampEditorNumber(c.annotation.fontSize, 12, 96, 28),
              color:
                typeof c.annotation.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(c.annotation.color)
                  ? c.annotation.color
                  : '#0F172A',
              fillColor:
                typeof c.annotation.fillColor === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(c.annotation.fillColor)
                  ? c.annotation.fillColor
                  : '#FEF08A',
              fillOpacity: clampEditorNumber(c.annotation.fillOpacity, 0, 1, 0.25),
              strokeWidth: clampEditorNumber(c.annotation.strokeWidth, 1, 16, 4),
              fontFamily: c.annotation.fontFamily === 'sans' ? 'sans' : 'serif',
              rotationDeg: clampEditorNumber(c.annotation.rotationDeg, -180, 180, 0),
              scale: clampEditorNumber(c.annotation.scale, 0.2, 3.0, 1.0),
              opacity: clampEditorNumber(c.annotation.opacity, 0, 1, 1.0),
              ...(c.annotation.keyframes
                ? { keyframes: sanitizeAnnotationKeyframes(c.annotation.keyframes) }
                : {}),
            },
          }
        : {}),
    });
  }

  const rawMarkers = Array.isArray(obj.markers) ? obj.markers : [];
  const markers: EditorMarker[] = [];
  for (const rm of rawMarkers) {
    if (!rm || typeof rm !== 'object') continue;
    const m = rm as Partial<EditorMarker>;
    if (typeof m.id !== 'string' || !m.id.trim()) continue;
    markers.push({
      id: m.id.trim().slice(0, 80),
      timeSec: clampEditorNumber(m.timeSec, 0, 14400, 0),
      label: typeof m.label === 'string' && m.label.trim() ? m.label.trim().slice(0, 64) : 'Marker',
      kind: m.kind === 'scene_mark' ? 'scene_mark' : 'teacher',
      locked: m.kind === 'scene_mark' ? true : Boolean(m.locked),
      ...(typeof m.blockIndex === 'number' && Number.isFinite(m.blockIndex) ? { blockIndex: m.blockIndex } : {}),
      ...(typeof m.markNumber === 'number' && Number.isFinite(m.markNumber) ? { markNumber: m.markNumber } : {}),
      ...(typeof m.sentenceIndex === 'number' && Number.isFinite(m.sentenceIndex)
        ? { sentenceIndex: m.sentenceIndex }
        : {}),
      ...(typeof m.sentenceDur === 'number' && Number.isFinite(m.sentenceDur)
        ? { sentenceDur: Number(clampEditorNumber(m.sentenceDur, 0.05, 3600, 1).toFixed(3)) }
        : {}),
    });
  }

  return {
    version: EDITOR_VERSION,
    editorVersion: EDITOR_VERSION,
    projectId,
    tracks: Array.from(trackMap.values()).sort((a, b) => a.order - b.order),
    clips,
    markers,
    settings,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : new Date().toISOString(),
  };
}

/** Compute expected timeline start for a specific voice sentence clip anchored to its block scene and scene marks. */
export function computeExpectedVoiceStartSec(
  voice: EditorClip,
  scenes: EditorClip[],
  sceneMarks: EditorMarker[],
  voicesInBlock?: EditorClip[]
): number | null {
  const blk = typeof voice.blockIndex === 'number' ? voice.blockIndex : null;
  if (blk === null) return null;
  const scene = scenes.find((s) => s.blockIndex === blk) ?? scenes[blk];
  if (!scene) return null;

  const sIdx = typeof voice.sentenceIndex === 'number' ? voice.sentenceIndex : 0;
  const blockMarks = sceneMarks
    .filter((m) => m.blockIndex === blk)
    .sort((a, b) => (a.markNumber ?? a.timeSec) - (b.markNumber ?? b.timeSec));

  const blockStartMarkSec = blockMarks.length > 0 ? blockMarks[0].timeSec : scene.startSec;
  const spd = Math.min(4.0, Math.max(0.25, Number(scene.speed) || 1.0));

  // Match sentence k by sentenceIndex, markNumber === sIdx + 1, or positional mark within block
  const matchedMark =
    blockMarks.find((m) => m.sentenceIndex === sIdx) ??
    blockMarks.find((m) => m.markNumber === sIdx + 1 && blockMarks.length > 1) ??
    (blockMarks.length > sIdx ? blockMarks[sIdx] : undefined) ??
    (sIdx === 0 ? sceneMarks.find((m) => m.markNumber === blk + 1 && m.blockIndex === undefined) : undefined);

  if (matchedMark) {
    const rawMarkOffset = Math.max(0, matchedMark.timeSec - blockStartMarkSec);
    return Number((scene.startSec + rawMarkOffset / spd).toFixed(3));
  }

  // Fallback: back-to-back within same block anchored to scene.startSec
  if (voicesInBlock && voicesInBlock.length > 0) {
    const ordered = [...voicesInBlock].sort(
      (a, b) => (a.sentenceIndex ?? 0) - (b.sentenceIndex ?? 0) || a.startSec - b.startSec
    );
    let cursor = scene.startSec;
    for (const item of ordered) {
      if (item.id === voice.id) return Number(cursor.toFixed(3));
      cursor += getClipTimelineDuration(item) + 0.05;
    }
  }
  return sIdx === 0 ? Number(scene.startSec.toFixed(3)) : null;
}

export function computeSyncWarnings(
  clips: EditorClip[],
  markers: EditorMarker[] = [],
  thresholdSec = DEFAULT_SYNC_WARN_THRESHOLD_SEC
): EditorSyncWarning[] {
  const scenes = clips
    .filter((c) => c.kind === 'scene' && !c.muted)
    .sort((a, b) => a.startSec - b.startSec);
  const voices = clips
    .filter((c) => c.kind === 'voice' && !c.muted && typeof c.blockIndex === 'number')
    .sort((a, b) => (a.blockIndex ?? 0) - (b.blockIndex ?? 0) || (a.sentenceIndex ?? 0) - (b.sentenceIndex ?? 0) || a.startSec - b.startSec);
  const sceneMarks = markers.filter((m) => m.kind === 'scene_mark');
  const limit = Math.max(0.1, Number.isFinite(thresholdSec) ? thresholdSec : DEFAULT_SYNC_WARN_THRESHOLD_SEC);

  const warnings: EditorSyncWarning[] = [];

  // 1) Detect overlapped / truncated T1 scene clips
  for (let i = 0; i < scenes.length - 1; i++) {
    const cur = scenes[i];
    const nxt = scenes[i + 1];
    const curEnd = cur.startSec + getClipTimelineDuration(cur);
    const overlapSec = Number((curEnd - nxt.startSec).toFixed(2));
    if (overlapSec > 0.05 && !(cur.crossDissolveSec && cur.crossDissolveSec >= 0.3)) {
      warnings.push({
        id: `trunc-${cur.id}-${nxt.id}`,
        kind: 'scene_truncated',
        clipId: cur.id,
        nextClipId: nxt.id,
        blockIndex: cur.blockIndex ?? i,
        timeSec: nxt.startSec,
        diffSec: overlapSec,
        expectedSec: nxt.startSec,
        message: `${cur.label} overlaps ${nxt.label} by ${overlapSec.toFixed(2)}s (tail cut at ${nxt.startSec.toFixed(2)}s)`,
      });
    }
  }

  // 2) Per-sentence voice drift against scene start + per-sentence mark(k)
  const voicesByBlock = new Map<number, EditorClip[]>();
  for (const v of voices) {
    const blk = v.blockIndex!;
    const arr = voicesByBlock.get(blk) || [];
    arr.push(v);
    voicesByBlock.set(blk, arr);
  }

  for (const v of voices) {
    const blk = v.blockIndex!;
    const expectedSec = computeExpectedVoiceStartSec(v, scenes, sceneMarks, voicesByBlock.get(blk));
    if (expectedSec === null) continue;
    const diff = Number((v.startSec - expectedSec).toFixed(2));
    if (Math.abs(diff) > limit) {
      const sentNum = (v.sentenceIndex ?? 0) + 1;
      warnings.push({
        id: `sync-${blk}-s${sentNum}-${v.id}`,
        kind: 'voice_drift',
        clipId: v.id,
        blockIndex: blk,
        sentenceIndex: v.sentenceIndex ?? 0,
        timeSec: v.startSec,
        diffSec: diff,
        expectedSec,
        message:
          diff > 0
            ? `Block ${blk + 1} · S${sentNum} is ${diff.toFixed(2)}s late (expected ${expectedSec.toFixed(2)}s)`
            : `Block ${blk + 1} · S${sentNum} is ${Math.abs(diff).toFixed(2)}s early (expected ${expectedSec.toFixed(2)}s)`,
      });
    }
  }

  return warnings;
}

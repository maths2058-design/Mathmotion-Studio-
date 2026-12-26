import React, { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowLeftToLine,
  ArrowRightToLine,
  BookmarkPlus,
  Crosshair,
  Diamond,
  Lock,
  Loader2,
  PauseCircle,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Scissors,
  Trash2,
  Unlock,
  Volume2,
  VolumeX,
  Wand2,
} from 'lucide-react';
import {
  VOICE_ENGINE_OPTIONS,
  type VoiceEngineId,
} from '../../../shared/studioOptions';
import {
  MAX_SCENE_REVERSE_SEC,
  clampEditorNumber,
  evaluateAnnotationAtTime,
  getClipTimelineDuration,
  sanitizeAnnotationKeyframes,
  type AnnotationKeyframe,
  type EditorClip,
  type EditorExtendMode,
  type EditorMarker,
  type EditorState,
  type EditorTrack,
} from '../../../shared/editorTypes';

const VOICE_OPTIONS: Array<{ id: string; label: string }> = [
  { id: 'rohan_male', label: 'Rohan (Male · Teacher)' },
  { id: 'ananya_female', label: 'Ananya (Female · Clear)' },
  { id: 'arav_boy', label: 'Arav (Young Male)' },
  { id: 'diya_girl', label: 'Diya (Young Female)' },
  { id: 'hari_elder_male', label: 'Hari (Senior Male)' },
  { id: 'shanti_elder_female', label: 'Shanti (Senior Female)' },
];

interface EditorPropertiesPanelProps {
  editor: EditorState;
  playheadSec: number;
  selectedClipIds: Set<string>;
  onUpdateClip: (clipId: string, patch: Partial<EditorClip>, commit?: boolean) => void;
  onUpdateTrack: (trackId: EditorTrack['id'], patch: Partial<EditorTrack>) => void;
  onUpdateSettings: (patch: Partial<EditorState['settings']>) => void;
  onFitSceneToVoice: (clipId: string, mode: EditorExtendMode) => Promise<void>;
  onFitSceneToSentence: (clipId: string) => Promise<void>;
  onFreezeFrameHere: (clipId: string, holdSec: number) => void;
  onTrimSceneOverlap: (clipId: string, trimEndSec: number) => void;
  onSetSceneCrossDissolve: (clipId: string, durationSec: number) => void;
  onRegenerateVoiceClip: (opts: {
    clipId: string;
    text: string;
    voiceName?: string;
    voiceLanguage?: 'English' | 'Nepali';
    voiceSpeed?: number;
    voiceEngine?: VoiceEngineId;
  }) => Promise<void>;
  onImportScriptMarks: () => void;
  onJumpToMarker: (m: EditorMarker) => void;
  onUpdateMarker: (markerId: string, patch: Partial<EditorMarker>) => void;
  onDeleteMarker: (markerId: string) => void;
  onPlayClip: (clip: EditorClip) => void;
  onPlayFrom: (sec: number) => void;
  onSplitAtPlayhead: () => void;
  onCutLeftAtPlayhead: () => void;
  onCutRightAtPlayhead: () => void;
  onDeleteSelection: (ripple: boolean) => void;
  busyAction?: string | null;
}

export const EditorPropertiesPanel: React.FC<EditorPropertiesPanelProps> = ({
  editor,
  playheadSec,
  selectedClipIds,
  onUpdateClip,
  onUpdateTrack,
  onUpdateSettings,
  onFitSceneToVoice,
  onFitSceneToSentence,
  onFreezeFrameHere,
  onTrimSceneOverlap,
  onSetSceneCrossDissolve,
  onRegenerateVoiceClip,
  onImportScriptMarks,
  onJumpToMarker,
  onUpdateMarker,
  onDeleteMarker,
  onPlayClip,
  onPlayFrom,
  onSplitAtPlayhead,
  onCutLeftAtPlayhead,
  onCutRightAtPlayhead,
  onDeleteSelection,
  busyAction,
}) => {
  const selectedClips = editor.clips.filter((c) => selectedClipIds.has(c.id));
  const clip = selectedClips.length === 1 ? selectedClips[0] : null;

  const [voiceDraftText, setVoiceDraftText] = useState('');
  const [voiceDraftLang, setVoiceDraftLang] = useState<'English' | 'Nepali'>('Nepali');
  const [voiceDraftPersona, setVoiceDraftPersona] = useState('rohan_male');
  const [voiceDraftSpeed, setVoiceDraftSpeed] = useState(1.0);
  const [voiceDraftEngine, setVoiceDraftEngine] = useState<VoiceEngineId>('auto');
  const [freezeDur, setFreezeDur] = useState(2.0);
  const [dissolveDur, setDissolveDur] = useState(0.5);
  const [fitError, setFitError] = useState<string | null>(null);

  useEffect(() => {
    setFitError(null);
    if (clip && clip.kind === 'voice') {
      setVoiceDraftText(clip.text || '');
      setVoiceDraftLang(clip.voiceLanguage || 'Nepali');
      setVoiceDraftPersona(clip.voiceName || 'rohan_male');
      setVoiceDraftSpeed(clip.voiceSpeed || 1.0);
    }
    if (clip && clip.kind === 'scene' && clip.crossDissolveSec) {
      setDissolveDur(clip.crossDissolveSec);
    }
  }, [clip?.id, clip?.text, clip?.voiceLanguage, clip?.voiceName, clip?.voiceSpeed, clip?.crossDissolveSec]);

  const t4Track = editor.tracks.find((t) => t.id === 'T4');
  const t5Track = editor.tracks.find((t) => t.id === 'T5');

  // Check if selected scene overlaps with the subsequent scene
  const overlappingNextScene = (() => {
    if (!clip || clip.kind !== 'scene') return null;
    const scenes = editor.clips
      .filter((c) => c.kind === 'scene' && !c.muted)
      .sort((a, b) => a.startSec - b.startSec);
    const idx = scenes.findIndex((s) => s.id === clip.id);
    if (idx < 0 || idx >= scenes.length - 1) return null;
    const nxt = scenes[idx + 1];
    const curEnd = clip.startSec + getClipTimelineDuration(clip);
    return curEnd > nxt.startSec + 0.05 ? nxt : null;
  })();

  const sortedMarkers = [...editor.markers].sort((a, b) => a.timeSec - b.timeSec);

  return (
    <aside className="flex h-full flex-col border-l border-slate-200 bg-white">
      <div className="border-b border-slate-200 px-3.5 py-2.5">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          {selectedClips.length > 1
            ? `Selection (${selectedClips.length} clips)`
            : clip
              ? `${clip.kind.toUpperCase()} Properties`
              : 'Timeline, Audio & Markers'}
        </h3>
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-4 text-xs">
        {selectedClips.length > 1 && (
          <div className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3">
            <p className="text-slate-700 font-medium">
              {selectedClips.length} clips selected across tracks{' '}
              {Array.from(new Set(selectedClips.map((c) => c.track))).join(', ')}.
            </p>
            <p className="text-[11px] text-slate-500">
              Drag together on the timeline, press Ctrl+G to group, Alt+Arrows to nudge (Shift: 1s), or Del / Shift+Del to remove.
            </p>
          </div>
        )}

        {!clip && selectedClips.length === 0 && (
          <div className="space-y-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
              <div className="font-semibold text-slate-800">Music & Ducking (T4)</div>
              <label className="flex items-center justify-between gap-2 text-slate-700 cursor-pointer">
                <span>Auto-duck music under voice</span>
                <input
                  type="checkbox"
                  checked={editor.settings.autoDuckMusic}
                  onChange={(e) => {
                    onUpdateSettings({ autoDuckMusic: e.target.checked });
                    if (t4Track) onUpdateTrack('T4', { autoDuck: e.target.checked });
                  }}
                />
              </label>
              <div>
                <div className="flex justify-between text-[11px] text-slate-600 mb-1">
                  <span>Duck Level</span>
                  <span className="font-mono tabular-nums">{Math.round((editor.settings.duckLevel ?? 0.25) * 100)}%</span>
                </div>
                <input
                  type="range"
                  aria-label="Music duck level"
                  min={0.05}
                  max={0.8}
                  step={0.05}
                  value={editor.settings.duckLevel ?? 0.25}
                  onChange={(e) => onUpdateSettings({ duckLevel: Number(e.target.value) })}
                  className="w-full"
                />
              </div>
              <label className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/80 text-slate-700">
                <span>Sync drift threshold (s)</span>
                <input
                  type="number"
                  aria-label="Sync drift threshold seconds"
                  min={0.1}
                  max={3.0}
                  step={0.05}
                  value={editor.settings.syncWarnThresholdSec ?? 0.35}
                  onChange={(e) =>
                    onUpdateSettings({
                      syncWarnThresholdSec: clampEditorNumber(e.target.value, 0.1, 3.0, 0.35),
                    })
                  }
                  className="w-16 rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-xs tabular-nums"
                />
              </label>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-2">
              <div className="font-semibold text-slate-800">Optional Captions (T5)</div>
              <label className="flex items-center justify-between gap-2 text-slate-700 cursor-pointer">
                <span>Burn T5 captions at export</span>
                <input
                  type="checkbox"
                  checked={editor.settings.captionsEnabled}
                  onChange={(e) => {
                    const en = e.target.checked;
                    onUpdateSettings({ captionsEnabled: en });
                    if (t5Track) onUpdateTrack('T5', { visible: en, muted: !en });
                  }}
                />
              </label>
              <p className="text-[11px] text-slate-500 leading-snug">
                Off by default to keep math lessons clean and subtitle-free.
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-1.5">
              <div className="font-semibold text-slate-800">Locked Watermark</div>
              <p className="text-[11px] text-slate-600">
                Corner watermark (<span className="font-mono">@math&apos;s stuff by Prem sir</span>) stays locked over preview and is baked only at final export.
              </p>
            </div>

            {/* Marker List Panel */}
            <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-900">Markers ({sortedMarkers.length})</span>
                <button
                  type="button"
                  aria-label="Import marks from script"
                  onClick={onImportScriptMarks}
                  className="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-900 hover:bg-blue-100 cursor-pointer whitespace-nowrap"
                >
                  <BookmarkPlus className="h-3 w-3" />
                  <span>Import marks from script</span>
                </button>
              </div>
              {sortedMarkers.length === 0 ? (
                <p className="py-2 text-center text-[11px] text-slate-400">
                  No markers yet. Press <kbd className="font-mono">M</kbd> to drop a cue or import from script.
                </p>
              ) : (
                <div className="max-h-48 space-y-1.5 overflow-y-auto pr-0.5">
                  {sortedMarkers.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-1.5 rounded border border-slate-200 bg-slate-50/70 px-2 py-1"
                    >
                      <button
                        type="button"
                        onClick={() => onJumpToMarker(m)}
                        title="Jump playhead to marker"
                        className="shrink-0 rounded bg-slate-200 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-800 hover:bg-blue-100 hover:text-blue-900 cursor-pointer tabular-nums"
                      >
                        {m.timeSec.toFixed(2)}s
                      </button>
                      {m.kind === 'scene_mark' ? (
                        <span className="min-w-0 flex-1 truncate text-[11px] text-slate-700" title={m.label}>
                          {m.label}
                        </span>
                      ) : (
                        <input
                          type="text"
                          aria-label={`Marker label for ${m.label}`}
                          value={m.label}
                          onChange={(e) => onUpdateMarker(m.id, { label: e.target.value })}
                          className="min-w-0 flex-1 rounded border border-transparent bg-transparent px-1 text-[11px] text-slate-800 focus:border-slate-300 focus:bg-white focus:outline-none"
                        />
                      )}
                      {m.kind === 'teacher' && (
                        <button
                          type="button"
                          aria-label={`Delete marker ${m.label}`}
                          onClick={() => onDeleteMarker(m.id)}
                          className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {clip && (
          <>
            {/* Shared Header Controls: StartSec, Place at playhead, Duration, Play, Lock, Mute */}
            <div className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-semibold text-slate-900">{clip.label}</span>
                <span className="shrink-0 font-mono text-[11px] text-slate-500">{clip.track}</span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="text-[11px] text-slate-500">Start (s)</span>
                  <input
                    type="number"
                    aria-label="Clip start seconds"
                    min={0}
                    step={0.05}
                    disabled={clip.locked}
                    value={Number(clip.startSec.toFixed(2))}
                    onChange={(e) =>
                      onUpdateClip(clip.id, { startSec: Math.max(0, Number(e.target.value) || 0) }, true)
                    }
                    className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs tabular-nums"
                  />
                </label>
                <div>
                  <span className="text-[11px] text-slate-500">Duration</span>
                  <div className="mt-0.5 rounded border border-slate-200 bg-slate-100 px-2 py-1 font-mono text-xs text-slate-700 tabular-nums">
                    {getClipTimelineDuration(clip).toFixed(2)}s
                  </div>
                </div>
              </div>

              <button
                type="button"
                disabled={clip.locked}
                aria-label="Place clip at playhead"
                onClick={() => onUpdateClip(clip.id, { startSec: Number(Math.max(0, playheadSec).toFixed(2)) }, true)}
                className="flex w-full items-center justify-center gap-1.5 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
              >
                <Crosshair className="h-3 w-3 text-blue-700" />
                <span>Place at playhead ({playheadSec.toFixed(2)}s)</span>
              </button>

              <div className="flex flex-wrap gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={() => onPlayClip(clip)}
                  className="inline-flex items-center gap-1 rounded bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                >
                  <Play className="h-3 w-3" />
                  <span>Play clip</span>
                </button>
                <button
                  type="button"
                  onClick={() => onPlayFrom(clip.startSec)}
                  className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  <span>Play from here</span>
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateClip(clip.id, { muted: !clip.muted }, true)}
                  aria-label="Toggle clip mute"
                  className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium cursor-pointer ${
                    clip.muted
                      ? 'border-amber-300 bg-amber-50 text-amber-800'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {clip.muted ? <VolumeX className="h-3 w-3" /> : <Volume2 className="h-3 w-3" />}
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateClip(clip.id, { locked: !clip.locked }, true)}
                  aria-label="Toggle clip lock"
                  className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium cursor-pointer ${
                    clip.locked
                      ? 'border-blue-300 bg-blue-50 text-blue-800'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {clip.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-slate-200/80">
                <button
                  type="button"
                  disabled={clip.locked}
                  onClick={onSplitAtPlayhead}
                  title="Cut / Split clip at playhead (B)"
                  className="inline-flex items-center justify-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-45 cursor-pointer"
                >
                  <Scissors className="h-3 w-3" />
                  <span>Cut / Split</span>
                </button>
                <button
                  type="button"
                  disabled={clip.locked}
                  onClick={() => onDeleteSelection(true)}
                  title="Ripple Cut — remove clip and close gap (Shift+Del)"
                  className="inline-flex items-center justify-center gap-1 rounded border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-medium text-rose-800 hover:bg-rose-100 disabled:opacity-45 cursor-pointer"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>Ripple Cut</span>
                </button>
                <button
                  type="button"
                  disabled={clip.locked}
                  onClick={onCutLeftAtPlayhead}
                  title="Cut Left — trim start up to playhead ([)"
                  className="inline-flex items-center justify-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-45 cursor-pointer"
                >
                  <ArrowLeftToLine className="h-3 w-3" />
                  <span>Cut Left</span>
                </button>
                <button
                  type="button"
                  disabled={clip.locked}
                  onClick={onCutRightAtPlayhead}
                  title="Cut Right — trim end from playhead (])"
                  className="inline-flex items-center justify-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-45 cursor-pointer"
                >
                  <ArrowRightToLine className="h-3 w-3" />
                  <span>Cut Right</span>
                </button>
              </div>
            </div>

            {/* T1 Scene Speed, Hold, Freeze, Reverse, Overlap & Fit Controls */}
            {clip.kind === 'scene' && (
              <div className="space-y-3 rounded-lg border border-slate-200 p-3">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900">Scene Speed & Pacing</span>
                  {clip.methodName && (
                    <span className="font-mono text-[11px] text-slate-500">{clip.methodName}()</span>
                  )}
                </div>

                {/* Speed Slider + Number Input + Reset */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600">
                    <span>Speed (0.25–4.0x)</span>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        aria-label="Scene speed multiplier"
                        min={0.25}
                        max={4.0}
                        step={0.05}
                        disabled={clip.locked}
                        value={Number(clip.speed.toFixed(2))}
                        onChange={(e) =>
                          onUpdateClip(
                            clip.id,
                            {
                              speed: clampEditorNumber(e.target.value, 0.25, 4.0, 1.0),
                              speedKeys: undefined,
                              extendMode: 'speed',
                            },
                            true
                          )
                        }
                        className="w-14 rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[11px] tabular-nums"
                      />
                      <button
                        type="button"
                        aria-label="Reset scene speed to 1.0x"
                        disabled={clip.locked || (Math.abs(clip.speed - 1) < 0.01 && !clip.speedKeys?.length)}
                        onClick={() =>
                          onUpdateClip(clip.id, { speed: 1.0, speedKeys: undefined }, true)
                        }
                        title="Reset speed to 1.0x"
                        className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                      >
                        <RotateCcw className="h-2.5 w-2.5" />
                        <span>Reset</span>
                      </button>
                    </div>
                  </div>
                  <input
                    type="range"
                    aria-label="Playback speed slider"
                    min={0.25}
                    max={4.0}
                    step={0.05}
                    disabled={clip.locked}
                    value={clip.speed}
                    onChange={(e) =>
                      onUpdateClip(
                        clip.id,
                        { speed: Number(e.target.value), speedKeys: undefined, extendMode: 'speed' },
                        false
                      )
                    }
                    onMouseUp={() => onUpdateClip(clip.id, {}, true)}
                    className="w-full"
                  />
                </div>

                {/* Hold Last Frame + Freeze frame here */}
                <div>
                  <div className="flex justify-between text-[11px] text-slate-600 mb-1">
                    <span>Hold Last Frame</span>
                    <span className="font-mono tabular-nums">{(clip.holdSec || 0).toFixed(2)}s</span>
                  </div>
                  <input
                    type="range"
                    aria-label="Hold last frame duration"
                    min={0}
                    max={30}
                    step={0.1}
                    disabled={clip.locked}
                    value={clip.holdSec || 0}
                    onChange={(e) =>
                      onUpdateClip(clip.id, { holdSec: Number(e.target.value), extendMode: 'hold' }, false)
                    }
                    onMouseUp={() => onUpdateClip(clip.id, {}, true)}
                    className="w-full"
                  />
                </div>

                <div className="flex items-center gap-1.5 pt-1 border-t border-slate-100">
                  <input
                    type="number"
                    aria-label="Freeze frame duration seconds"
                    min={0.5}
                    max={10}
                    step={0.5}
                    value={freezeDur}
                    onChange={(e) => setFreezeDur(clampEditorNumber(e.target.value, 0.5, 10, 2.0))}
                    className="w-14 rounded border border-slate-300 bg-white px-1.5 py-1 font-mono text-[11px] tabular-nums"
                  />
                  <button
                    type="button"
                    disabled={clip.locked}
                    onClick={() => onFreezeFrameHere(clip.id, freezeDur)}
                    className="flex-1 inline-flex items-center justify-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-45 cursor-pointer"
                  >
                    <PauseCircle className="h-3.5 w-3.5 text-amber-600" />
                    <span>Freeze frame here</span>
                  </button>
                </div>

                {/* Reverse clip toggle (< 20s limit clearly communicated) */}
                {(() => {
                  const srcSpan = clip.outSec - clip.inSec;
                  const tooLong = srcSpan >= MAX_SCENE_REVERSE_SEC;
                  return (
                    <div className="rounded border border-slate-200 bg-slate-50 px-2.5 py-2 space-y-1">
                      <label className="flex items-center justify-between gap-2 text-slate-800 cursor-pointer">
                        <span className="font-medium">Reverse clip playback</span>
                        <input
                          type="checkbox"
                          aria-label="Reverse scene playback"
                          disabled={clip.locked || tooLong}
                          checked={Boolean(clip.reversed)}
                          onChange={(e) => onUpdateClip(clip.id, { reversed: e.target.checked }, true)}
                        />
                      </label>
                      <p className="text-[10px] text-slate-500">
                        {tooLong
                          ? `Clip is ${srcSpan.toFixed(1)}s — reverse is limited to clips under ${MAX_SCENE_REVERSE_SEC}s.`
                          : `Optional FFmpeg reverse (supported for scenes under ${MAX_SCENE_REVERSE_SEC}s).`}
                      </p>
                    </div>
                  );
                })()}

                {/* Scene Overlap Resolution (Trim previous or Cross-dissolve) */}
                {overlappingNextScene && (
                  <div className="rounded border border-red-200 bg-red-50/70 p-2 space-y-1.5">
                    <div className="text-[11px] font-semibold text-red-900">
                      Overlap with &ldquo;{overlappingNextScene.label}&rdquo;
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => onTrimSceneOverlap(clip.id, overlappingNextScene.startSec)}
                        className="inline-flex items-center gap-1 rounded border border-red-300 bg-white px-2 py-1 text-[10px] font-medium text-red-800 hover:bg-red-100 cursor-pointer"
                      >
                        <Scissors className="h-3 w-3" />
                        <span>Trim previous clip</span>
                      </button>
                      <div className="inline-flex items-center gap-1">
                        <input
                          type="number"
                          aria-label="Cross-dissolve seconds"
                          min={0.3}
                          max={1.0}
                          step={0.1}
                          value={dissolveDur}
                          onChange={(e) => setDissolveDur(clampEditorNumber(e.target.value, 0.3, 1.0, 0.5))}
                          className="w-12 rounded border border-emerald-300 bg-white px-1 py-0.5 font-mono text-[10px]"
                        />
                        <button
                          type="button"
                          onClick={() => onSetSceneCrossDissolve(clip.id, dissolveDur)}
                          className="rounded border border-emerald-300 bg-emerald-50 px-2 py-1 text-[10px] font-medium text-emerald-900 hover:bg-emerald-100 cursor-pointer"
                        >
                          Make overlap cross-dissolve
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Fit Scene to Voice & Fit to Sentence */}
                <div className="pt-1 border-t border-slate-100 space-y-1.5">
                  <div className="text-[11px] font-medium text-slate-700 flex items-center gap-1">
                    <Wand2 className="h-3.5 w-3.5 text-blue-700" />
                    <span>Fit Scene & Sentence Timing</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={busyAction === 'fit'}
                      onClick={async () => {
                        setFitError(null);
                        try {
                          await onFitSceneToVoice(clip.id, 'hold');
                        } catch (err: unknown) {
                          setFitError(err instanceof Error ? err.message : 'Failed to fit.');
                        }
                      }}
                      className="rounded border border-blue-200 bg-blue-50 px-2 py-1.5 text-[11px] font-medium text-blue-800 hover:bg-blue-100 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      Hold Last Frame
                    </button>
                    <button
                      type="button"
                      disabled={busyAction === 'fit'}
                      onClick={async () => {
                        setFitError(null);
                        try {
                          await onFitSceneToVoice(clip.id, 'speed');
                        } catch (err: unknown) {
                          setFitError(err instanceof Error ? err.message : 'Failed to fit.');
                        }
                      }}
                      className="rounded border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      Scale Speed
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={busyAction === 'fit'}
                    onClick={async () => {
                      setFitError(null);
                      try {
                        await onFitSceneToSentence(clip.id);
                      } catch (err: unknown) {
                        setFitError(err instanceof Error ? err.message : 'Failed to fit sentence.');
                      }
                    }}
                    className="w-full rounded border border-purple-200 bg-purple-50 px-2 py-1.5 text-[11px] font-medium text-purple-900 hover:bg-purple-100 disabled:opacity-50 cursor-pointer"
                  >
                    Fit to sentence at playhead (speed ramp pair)
                  </button>
                  {fitError && <p className="text-[11px] text-red-600">{fitError}</p>}
                </div>
              </div>
            )}

            {/* T3 / T3_B Voice Sentence Controls */}
            {clip.kind === 'voice' && (
              <div className="space-y-3 rounded-lg border border-slate-200 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">Voice Sentence</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateClip(clip.id, { track: clip.track === 'T3' ? 'T3_B' : 'T3' }, true)
                    }
                    className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
                  >
                    <ArrowLeftRight className="h-3 w-3" />
                    <span>Move to {clip.track === 'T3' ? 'T3b' : 'T3'}</span>
                  </button>
                </div>

                <div>
                  <div className="flex justify-between text-[11px] text-slate-600 mb-0.5">
                    <span>Clip Playback Speed</span>
                    <span className="font-mono tabular-nums">{clip.speed.toFixed(2)}x</span>
                  </div>
                  <input
                    type="range"
                    aria-label="Voice clip playback speed"
                    min={0.5}
                    max={2.0}
                    step={0.05}
                    disabled={clip.locked}
                    value={clampEditorNumber(clip.speed, 0.5, 2.0, 1.0)}
                    onChange={(e) => onUpdateClip(clip.id, { speed: Number(e.target.value) }, false)}
                    onMouseUp={() => onUpdateClip(clip.id, {}, true)}
                    className="w-full"
                  />
                </div>

                <label className="block">
                  <span className="text-[11px] text-slate-500">Sentence Script (editable)</span>
                  <textarea
                    rows={3}
                    value={voiceDraftText}
                    onChange={(e) => setVoiceDraftText(e.target.value)}
                    className="mt-1 w-full rounded border border-slate-300 bg-white p-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
                  />
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="text-[11px] text-slate-500">Voice</span>
                    <select
                      value={voiceDraftPersona}
                      onChange={(e) => setVoiceDraftPersona(e.target.value)}
                      className="mt-0.5 w-full rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px]"
                    >
                      {VOICE_OPTIONS.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="text-[11px] text-slate-500">Language</span>
                    <select
                      value={voiceDraftLang}
                      onChange={(e) => setVoiceDraftLang(e.target.value === 'English' ? 'English' : 'Nepali')}
                      className="mt-0.5 w-full rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px]"
                    >
                      <option value="Nepali">Nepali</option>
                      <option value="English">English</option>
                    </select>
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="text-[11px] text-slate-500">TTS Engine</span>
                    <select
                      value={voiceDraftEngine}
                      onChange={(e) => setVoiceDraftEngine(e.target.value as VoiceEngineId)}
                      className="mt-0.5 w-full rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px]"
                    >
                      {VOICE_ENGINE_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.shortLabel}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="text-[11px] text-slate-500">TTS Speed ({voiceDraftSpeed.toFixed(2)}x)</span>
                    <input
                      type="range"
                      min={0.5}
                      max={2.0}
                      step={0.05}
                      value={voiceDraftSpeed}
                      onChange={(e) => setVoiceDraftSpeed(Number(e.target.value))}
                      className="mt-2 w-full"
                    />
                  </label>
                </div>

                <button
                  type="button"
                  disabled={busyAction === 'regen' || !voiceDraftText.trim()}
                  onClick={() =>
                    void onRegenerateVoiceClip({
                      clipId: clip.id,
                      text: voiceDraftText,
                      voiceName: voiceDraftPersona,
                      voiceLanguage: voiceDraftLang,
                      voiceSpeed: voiceDraftSpeed,
                      voiceEngine: voiceDraftEngine,
                    })
                  }
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-3 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
                >
                  {busyAction === 'regen' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  <span>{busyAction === 'regen' ? 'Regenerating Audio…' : 'Regenerate Voice Clip'}</span>
                </button>
              </div>
            )}

            {/* Shared Audio Envelope Controls (T3 / T3_B / T4) */}
            {(clip.kind === 'voice' || clip.kind === 'music') && (
              <div className="space-y-2.5 rounded-lg border border-slate-200 p-3">
                <div className="font-semibold text-slate-900">Audio Level & Fades</div>
                <div>
                  <div className="flex justify-between text-[11px] text-slate-600 mb-0.5">
                    <span>Gain</span>
                    <span className="font-mono tabular-nums">{Math.round((clip.gain ?? 1) * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    aria-label="Audio clip gain"
                    min={0}
                    max={2.5}
                    step={0.05}
                    value={clip.gain ?? 1.0}
                    onChange={(e) => onUpdateClip(clip.id, { gain: Number(e.target.value) }, false)}
                    onMouseUp={() => onUpdateClip(clip.id, {}, true)}
                    className="w-full"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="text-[11px] text-slate-500">Fade In (s)</span>
                    <input
                      type="number"
                      min={0}
                      max={10}
                      step={0.1}
                      value={clip.fadeIn}
                      onChange={(e) =>
                        onUpdateClip(clip.id, { fadeIn: Math.max(0, Number(e.target.value) || 0) }, true)
                      }
                      className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs tabular-nums"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11px] text-slate-500">Fade Out (s)</span>
                    <input
                      type="number"
                      min={0}
                      max={10}
                      step={0.1}
                      value={clip.fadeOut}
                      onChange={(e) =>
                        onUpdateClip(clip.id, { fadeOut: Math.max(0, Number(e.target.value) || 0) }, true)
                      }
                      className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs tabular-nums"
                    />
                  </label>
                </div>
              </div>
            )}

            {/* T2 Annotation Styling & Keyframes */}
            {clip.kind === 'annotation' && clip.annotation && (
              <div className="space-y-3 rounded-lg border border-slate-200 p-3">
                <div className="font-semibold text-slate-900">Overlay Styling (T2)</div>
                <label className="block">
                  <span className="text-[11px] text-slate-500">Display Duration (s)</span>
                  <input
                    type="number"
                    min={0.3}
                    max={120}
                    step={0.2}
                    value={Number((clip.outSec - clip.inSec).toFixed(2))}
                    onChange={(e) => {
                      const d = Math.max(0.3, Number(e.target.value) || 1);
                      onUpdateClip(clip.id, { inSec: 0, outSec: d, mediaDurationSec: Math.max(d, clip.mediaDurationSec) }, true);
                    }}
                    className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs tabular-nums"
                  />
                </label>

                {clip.annotation.kind === 'text' && (
                  <>
                    <label className="block">
                      <span className="text-[11px] text-slate-500">Annotation Text</span>
                      <textarea
                        rows={2}
                        value={clip.annotation.text || ''}
                        onChange={(e) =>
                          onUpdateClip(
                            clip.id,
                            {
                              label: e.target.value.slice(0, 42) || 'Text Box',
                              annotation: { ...clip.annotation!, text: e.target.value },
                            },
                            true
                          )
                        }
                        className="mt-0.5 w-full rounded border border-slate-300 bg-white p-1.5 text-xs"
                      />
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="block">
                        <span className="text-[11px] text-slate-500">Font</span>
                        <select
                          value={clip.annotation.fontFamily || 'serif'}
                          onChange={(e) =>
                            onUpdateClip(
                              clip.id,
                              { annotation: { ...clip.annotation!, fontFamily: e.target.value === 'sans' ? 'sans' : 'serif' } },
                              true
                            )
                          }
                          className="mt-0.5 w-full rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px]"
                        >
                          <option value="serif">Math Serif</option>
                          <option value="sans">Clean Sans</option>
                        </select>
                      </label>
                      <label className="block">
                        <span className="text-[11px] text-slate-500">Size (px)</span>
                        <input
                          type="number"
                          min={14}
                          max={72}
                          value={clip.annotation.fontSize || 28}
                          onChange={(e) =>
                            onUpdateClip(
                              clip.id,
                              { annotation: { ...clip.annotation!, fontSize: Number(e.target.value) || 28 } },
                              true
                            )
                          }
                          className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs tabular-nums"
                        />
                      </label>
                    </div>
                  </>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <label className="flex items-center justify-between rounded border border-slate-200 px-2 py-1">
                    <span className="text-[11px] text-slate-600">Ink</span>
                    <input
                      type="color"
                      value={clip.annotation.color}
                      onChange={(e) =>
                        onUpdateClip(clip.id, { annotation: { ...clip.annotation!, color: e.target.value } }, true)
                      }
                      className="h-5 w-7 cursor-pointer border-0 bg-transparent p-0"
                    />
                  </label>
                  <label className="flex items-center justify-between rounded border border-slate-200 px-2 py-1">
                    <span className="text-[11px] text-slate-600">Fill</span>
                    <input
                      type="color"
                      value={clip.annotation.fillColor || '#FEF08A'}
                      onChange={(e) =>
                        onUpdateClip(clip.id, { annotation: { ...clip.annotation!, fillColor: e.target.value } }, true)
                      }
                      className="h-5 w-7 cursor-pointer border-0 bg-transparent p-0"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="text-[11px] text-slate-500">Rotation (°)</span>
                    <input
                      type="number"
                      min={-180}
                      max={180}
                      value={clip.annotation.rotationDeg || 0}
                      onChange={(e) =>
                        onUpdateClip(
                          clip.id,
                          { annotation: { ...clip.annotation!, rotationDeg: Number(e.target.value) || 0 } },
                          true
                        )
                      }
                      className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs tabular-nums"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11px] text-slate-500">Stroke Width</span>
                    <input
                      type="number"
                      min={1}
                      max={14}
                      value={clip.annotation.strokeWidth || 4}
                      onChange={(e) =>
                        onUpdateClip(
                          clip.id,
                          { annotation: { ...clip.annotation!, strokeWidth: Number(e.target.value) || 4 } },
                          true
                        )
                      }
                      className="mt-0.5 w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs tabular-nums"
                    />
                  </label>
                </div>

                {/* Keyframes (Annotations Only) */}
                {(() => {
                  const evalNow = evaluateAnnotationAtTime(clip, playheadSec);
                  const relT = Number(
                    Math.max(0, Math.min(getClipTimelineDuration(clip), playheadSec - clip.startSec)).toFixed(2)
                  );
                  const kfs = clip.annotation.keyframes || [];
                  const addOrUpdateKeyframeAtPlayhead = () => {
                    const nextKf: AnnotationKeyframe = {
                      t: relT,
                      xPct: evalNow.xPct,
                      yPct: evalNow.yPct,
                      scale: evalNow.scale,
                      opacity: evalNow.opacity,
                      ease: 'linear',
                    };
                    const merged = [...kfs.filter((k) => Math.abs(k.t - relT) > 0.04), nextKf];
                    onUpdateClip(
                      clip.id,
                      { annotation: { ...clip.annotation!, keyframes: sanitizeAnnotationKeyframes(merged) } },
                      true
                    );
                  };

                  return (
                    <div className="space-y-2 border-t border-slate-200 pt-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 font-semibold text-slate-900">
                          <Diamond className="h-3 w-3 text-amber-500" />
                          <span>Keyframes</span>
                        </span>
                        <button
                          type="button"
                          aria-label="Add annotation keyframe at playhead"
                          onClick={addOrUpdateKeyframeAtPlayhead}
                          className="inline-flex items-center gap-1 rounded border border-purple-300 bg-purple-50 px-2 py-0.5 text-[11px] font-medium text-purple-900 hover:bg-purple-100 cursor-pointer"
                        >
                          <Plus className="h-3 w-3" />
                          <span>Add keyframe ({relT.toFixed(1)}s)</span>
                        </button>
                      </div>
                      <p className="text-[10px] text-slate-500">
                        Keyframes apply to annotations only (text, arrows, highlights, boxes).
                      </p>
                      <div className="grid grid-cols-2 gap-1.5 rounded bg-slate-50 p-1.5 font-mono text-[10px] text-slate-700 tabular-nums">
                        <span>X: {evalNow.xPct.toFixed(1)}%</span>
                        <span>Y: {evalNow.yPct.toFixed(1)}%</span>
                        <span>Scale: {evalNow.scale.toFixed(2)}x</span>
                        <span>Opacity: {Math.round(evalNow.opacity * 100)}%</span>
                      </div>

                      {kfs.length > 0 && (
                        <div className="space-y-1.5 max-h-44 overflow-y-auto">
                          {kfs.map((kf, kIdx) => (
                            <div key={kIdx} className="rounded border border-slate-200 bg-slate-50 p-1.5 space-y-1">
                              <div className="flex items-center justify-between gap-1">
                                <button
                                  type="button"
                                  onClick={() => onPlayFrom(clip.startSec + kf.t)}
                                  className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-blue-800 border border-slate-200 cursor-pointer"
                                >
                                  @{kf.t.toFixed(2)}s
                                </button>
                                <select
                                  aria-label={`Keyframe ${kIdx + 1} ease`}
                                  value={kf.ease}
                                  onChange={(e) => {
                                    const nextKfs = kfs.map((item, idx) =>
                                      idx === kIdx
                                        ? { ...item, ease: e.target.value === 'easeInOut' ? ('easeInOut' as const) : ('linear' as const) }
                                        : item
                                    );
                                    onUpdateClip(clip.id, { annotation: { ...clip.annotation!, keyframes: nextKfs } }, true);
                                  }}
                                  className="rounded border border-slate-200 bg-white px-1 py-0.5 text-[10px]"
                                >
                                  <option value="linear">linear</option>
                                  <option value="easeInOut">easeInOut</option>
                                </select>
                                <button
                                  type="button"
                                  aria-label={`Delete keyframe ${kIdx + 1}`}
                                  onClick={() => {
                                    const rem = kfs.filter((_, idx) => idx !== kIdx);
                                    onUpdateClip(
                                      clip.id,
                                      { annotation: { ...clip.annotation!, keyframes: rem.length ? rem : undefined } },
                                      true
                                    );
                                  }}
                                  className="rounded p-0.5 text-slate-400 hover:text-red-600 cursor-pointer"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </div>
                              <div className="grid grid-cols-4 gap-1 font-mono text-[10px]">
                                <input
                                  type="number"
                                  aria-label="Keyframe X percent"
                                  step={1}
                                  value={kf.xPct}
                                  onChange={(e) => {
                                    const nextKfs = kfs.map((item, idx) =>
                                      idx === kIdx ? { ...item, xPct: clampEditorNumber(e.target.value, 0, 95, item.xPct) } : item
                                    );
                                    onUpdateClip(clip.id, { annotation: { ...clip.annotation!, keyframes: nextKfs } }, true);
                                  }}
                                  className="rounded border border-slate-200 bg-white px-1 py-0.5"
                                  title="X %"
                                />
                                <input
                                  type="number"
                                  aria-label="Keyframe Y percent"
                                  step={1}
                                  value={kf.yPct}
                                  onChange={(e) => {
                                    const nextKfs = kfs.map((item, idx) =>
                                      idx === kIdx ? { ...item, yPct: clampEditorNumber(e.target.value, 0, 95, item.yPct) } : item
                                    );
                                    onUpdateClip(clip.id, { annotation: { ...clip.annotation!, keyframes: nextKfs } }, true);
                                  }}
                                  className="rounded border border-slate-200 bg-white px-1 py-0.5"
                                  title="Y %"
                                />
                                <input
                                  type="number"
                                  aria-label="Keyframe scale"
                                  step={0.1}
                                  min={0.2}
                                  max={3.0}
                                  value={kf.scale}
                                  onChange={(e) => {
                                    const nextKfs = kfs.map((item, idx) =>
                                      idx === kIdx ? { ...item, scale: clampEditorNumber(e.target.value, 0.2, 3.0, item.scale) } : item
                                    );
                                    onUpdateClip(clip.id, { annotation: { ...clip.annotation!, keyframes: nextKfs } }, true);
                                  }}
                                  className="rounded border border-slate-200 bg-white px-1 py-0.5"
                                  title="Scale"
                                />
                                <input
                                  type="number"
                                  aria-label="Keyframe opacity"
                                  step={0.1}
                                  min={0}
                                  max={1}
                                  value={kf.opacity}
                                  onChange={(e) => {
                                    const nextKfs = kfs.map((item, idx) =>
                                      idx === kIdx ? { ...item, opacity: clampEditorNumber(e.target.value, 0, 1, item.opacity) } : item
                                    );
                                    onUpdateClip(clip.id, { annotation: { ...clip.annotation!, keyframes: nextKfs } }, true);
                                  }}
                                  className="rounded border border-slate-200 bg-white px-1 py-0.5"
                                  title="Opacity"
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            )}
          </>
        )}
      </div>
    </aside>
  );
};

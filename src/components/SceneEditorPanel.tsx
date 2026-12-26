import React, { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  FastForward,
  Film,
  Loader2,
  Play,
  RefreshCw,
  Send,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  PDF_PALETTE_LIST,
  resolveFrameScale,
  type PdfPaletteId,
} from '../../shared/studioOptions';

export interface SceneSegmentItem {
  index: number;
  label: string;
  lineStart: number;
  lineEnd: number;
  estimatedDurationSec: number;
  actualStartSec?: number;
  actualEndSec?: number;
  codeExcerpt: string;
  narration: string;
  speed: number;
  muted?: boolean;
}

interface SceneEditorPanelProps {
  jobId?: string;
  videoUrl?: string;
  pythonCode: string;
  sceneClassName?: string;
  initialSegments?: SceneSegmentItem[];
  voiceoverEnabled?: boolean;
  voiceoverScript?: string;
  playbackSpeed: number;
  onPlaybackSpeedChange: (speed: number) => void;
  onApplyGlobalSpeed: (speed: number) => Promise<void>;
  applyingGlobalSpeed: boolean;
  textScale: number;
  onTextScaleChange: (scale: number) => void;
  objectScale: number;
  onObjectScaleChange: (scale: number) => void;
  colorPalette: PdfPaletteId;
  onColorPaletteChange: (paletteId: PdfPaletteId) => void;
  onRerenderVisualScale: () => void;
  isRendering?: boolean;
  onSeekToSec: (sec: number) => void;
  onApplySceneEdits: (params: {
    targetSceneIndex: number;
    instruction: string;
    segments: SceneSegmentItem[];
  }) => Promise<void>;
  applyingSceneEdit: boolean;
}

const SPEED_OPTIONS = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0];

function formatTimeSec(sec?: number): string {
  if (typeof sec !== 'number' || !Number.isFinite(sec)) return '0.0s';
  return `${Math.max(0, sec).toFixed(1)}s`;
}

export const SceneEditorPanel: React.FC<SceneEditorPanelProps> = ({
  jobId,
  pythonCode,
  sceneClassName,
  initialSegments,
  voiceoverEnabled,
  voiceoverScript,
  playbackSpeed,
  onPlaybackSpeedChange,
  onApplyGlobalSpeed,
  applyingGlobalSpeed,
  textScale,
  onTextScaleChange,
  objectScale,
  onObjectScaleChange,
  colorPalette,
  onColorPaletteChange,
  onRerenderVisualScale,
  isRendering = false,
  onSeekToSec,
  onApplySceneEdits,
  applyingSceneEdit,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [segments, setSegments] = useState<SceneSegmentItem[]>(initialSegments || []);
  const [loadingBreakdown, setLoadingBreakdown] = useState(false);
  const [selectedIdx, setSelectedIdx] = useState<number>(0);
  const [chatInstruction, setChatInstruction] = useState<string>('');
  const [statusNote, setStatusNote] = useState<string | null>(null);

  useEffect(() => {
    setSegments(initialSegments || []);
    setSelectedIdx(0);
    setStatusNote(null);
  }, [jobId, initialSegments]);

  useEffect(() => {
    if (!expanded || !pythonCode.trim()) return;
    if (segments.length > 0) return;

    let cancelled = false;
    setLoadingBreakdown(true);
    fetch('/api/jobs/scene-breakdown', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: pythonCode,
        sceneName: sceneClassName || '',
        voiceoverScript,
      }),
    })
      .then((r) => r.json())
      .then((data: { sceneSegments?: SceneSegmentItem[] }) => {
        if (!cancelled && Array.isArray(data.sceneSegments)) {
          setSegments(data.sceneSegments);
          setSelectedIdx(0);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingBreakdown(false);
      });

    return () => {
      cancelled = true;
    };
  }, [expanded, pythonCode, sceneClassName, voiceoverScript, segments.length]);

  const activeSegment = segments.find((s) => s.index === selectedIdx) || segments[0];

  const updateSegmentField = (
    idx: number,
    patch: Partial<Pick<SceneSegmentItem, 'narration' | 'speed' | 'muted'>>
  ) => {
    setSegments((prev) =>
      prev.map((seg) => (seg.index === idx ? { ...seg, ...patch } : seg))
    );
  };

  const handleSceneAiSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSegment || !chatInstruction.trim() || applyingSceneEdit) return;
    setStatusNote(null);
    try {
      await onApplySceneEdits({
        targetSceneIndex: activeSegment.index,
        instruction: chatInstruction.trim(),
        segments,
      });
      setChatInstruction('');
    } catch (err: unknown) {
      setStatusNote(err instanceof Error ? err.message : 'Scene AI edit failed.');
    }
  };

  const handleApplyVoiceAndSpeedChanges = async () => {
    if (applyingSceneEdit || segments.length === 0) return;
    setStatusNote(null);
    try {
      await onApplySceneEdits({
        targetSceneIndex: activeSegment?.index ?? 0,
        instruction: '',
        segments,
      });
    } catch (err: unknown) {
      setStatusNote(err instanceof Error ? err.message : 'Could not update scene timings/voice.');
    }
  };

  const frameScalePct = Math.round(resolveFrameScale(textScale, objectScale) * 100);

  return (
    <div className="border-t border-slate-100 pt-3">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className="flex min-h-[42px] w-full items-center justify-between text-xs font-semibold text-slate-800 hover:text-slate-950 cursor-pointer"
      >
        <span className="inline-flex items-center gap-2">
          <Film className="w-4 h-4 text-blue-700" />
          <span>Scene &amp; Frame Regulators</span>
          <span className="font-normal text-slate-500">
            (Frame Scale · Voice &amp; Scene AI Chat)
          </span>
        </span>
        {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
      </button>

      {expanded && (
        <div className="mt-3 space-y-4 rounded-xl border border-slate-200 bg-slate-50/80 p-4">
          {/* Quick Global Speed Control (Instant preview + fast MP4 export) */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-800">
              <FastForward className="w-4 h-4 text-slate-500" />
              <span>Video Speed</span>
              <span className="font-mono text-slate-500 tabular-nums">
                {playbackSpeed.toFixed(2)}x
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {SPEED_OPTIONS.map((spd) => (
                <button
                  key={spd}
                  type="button"
                  onClick={() => onPlaybackSpeedChange(spd)}
                  className={`min-h-[34px] rounded-lg px-2.5 text-xs font-medium tabular-nums transition-colors whitespace-nowrap cursor-pointer ${
                    Math.abs(playbackSpeed - spd) < 0.01
                      ? 'bg-slate-900 text-white'
                      : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {spd}x
                </button>
              ))}
              {Math.abs(playbackSpeed - 1.0) >= 0.04 && (
                <button
                  type="button"
                  disabled={applyingGlobalSpeed || applyingSceneEdit}
                  onClick={() => void onApplyGlobalSpeed(playbackSpeed)}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-blue-700 px-3 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                >
                  {applyingGlobalSpeed ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : null}
                  <span>{applyingGlobalSpeed ? 'Applying...' : 'Bake Speed to MP4'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Whole-Frame Scale Regulator + Palette Re-render */}
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-slate-900">
                <SlidersHorizontal className="w-4 h-4 text-blue-700" />
                <span>Frame Scale &amp; Canvas Palette</span>
              </div>
              <button
                type="button"
                disabled={isRendering || applyingSceneEdit}
                onClick={onRerenderVisualScale}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Re-render Frame Scale</span>
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-medium text-slate-700">
                <label htmlFor="regulator-frame-scale">Frame Scale (Canvas Zoom)</label>
                <span className="font-mono text-slate-900 tabular-nums">{frameScalePct}%</span>
              </div>
              <input
                id="regulator-frame-scale"
                type="range"
                min={70}
                max={150}
                step={5}
                value={frameScalePct}
                onChange={(e) => {
                  const next = Number(e.target.value) / 100;
                  onTextScaleChange(next);
                  onObjectScaleChange(next);
                }}
                className="w-full accent-blue-700 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-slate-400 font-mono">
                <span>70% (Wide)</span>
                <span>100%</span>
                <span>150% (Zoomed)</span>
              </div>
              <p className="text-[11px] text-slate-500">
                Scales the camera frame once instead of individual objects so diagrams and labels stay aligned without overlap.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <label htmlFor="editor-palette-select" className="text-xs font-medium text-slate-700">
                Scene Color Palette
              </label>
              <select
                id="editor-palette-select"
                value={colorPalette}
                onChange={(e) => onColorPaletteChange(e.target.value as PdfPaletteId)}
                className="min-h-[36px] rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-800"
              >
                {PDF_PALETTE_LIST.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.bg} · {p.mode === 'light' ? 'Light' : 'Dark'})
                  </option>
                ))}
              </select>
            </div>

          </div>

          {/* Scene Selector Timeline */}
          {loadingBreakdown ? (
            <div className="flex items-center gap-2 py-4 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Detecting scenes &amp; narration segments...</span>
            </div>
          ) : segments.length === 0 ? (
            <p className="text-xs text-slate-500">
              No modular scenes detected yet for this script.
            </p>
          ) : (
            <div className="space-y-3">
              {/* Scene Tabs */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {segments.map((seg, i) => {
                  const isActive = seg.index === activeSegment?.index;
                  return (
                    <button
                      key={seg.index}
                      type="button"
                      onClick={() => setSelectedIdx(seg.index)}
                      className={`inline-flex min-h-[40px] shrink-0 items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        isActive
                          ? 'border-blue-600 bg-blue-50 text-blue-900'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <span>Scene {i + 1}</span>
                      <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                        {formatTimeSec(seg.actualStartSec)}
                      </span>
                      {seg.muted && <VolumeX className="w-3.5 h-3.5 text-slate-400" />}
                    </button>
                  );
                })}
              </div>

              {/* Active Scene Controls */}
              {activeSegment && (
                <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-900">
                        <span>
                          Scene {segments.findIndex((s) => s.index === activeSegment.index) + 1}: {activeSegment.label}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500 font-mono tabular-nums">
                        {formatTimeSec(activeSegment.actualStartSec)} – {formatTimeSec(activeSegment.actualEndSec)} · Lines {activeSegment.lineStart}–{activeSegment.lineEnd}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onSeekToSec(activeSegment.actualStartSec ?? 0)}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>Jump Here</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          updateSegmentField(activeSegment.index, {
                            muted: !activeSegment.muted,
                          })
                        }
                        className={`inline-flex min-h-[36px] items-center gap-1 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
                          activeSegment.muted
                            ? 'border-amber-200 bg-amber-50 text-amber-800'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {activeSegment.muted ? (
                          <>
                            <VolumeX className="w-3.5 h-3.5" />
                            <span>Muted</span>
                          </>
                        ) : (
                          <>
                            <Volume2 className="w-3.5 h-3.5" />
                            <span>Voice ON</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Scene Speed Selector */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor={`scene-speed-${activeSegment.index}`}
                      className="text-xs font-medium text-slate-700"
                    >
                      Scene Render Pacing ({activeSegment.speed.toFixed(2)}x)
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        id={`scene-speed-${activeSegment.index}`}
                        type="range"
                        min={0.5}
                        max={2.0}
                        step={0.25}
                        value={activeSegment.speed}
                        onChange={(e) =>
                          updateSegmentField(activeSegment.index, {
                            speed: Number(e.target.value),
                          })
                        }
                        className="w-28 accent-blue-700 cursor-pointer"
                      />
                      <span className="w-11 text-right font-mono text-xs text-slate-700 tabular-nums">
                        {activeSegment.speed.toFixed(2)}x
                      </span>
                    </div>
                  </div>

                  {/* Per-Scene Voiceover Narration Textarea */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor={`scene-narr-${activeSegment.index}`}
                        className="text-xs font-medium text-slate-700"
                      >
                        Scene Voice Narration {voiceoverEnabled ? '' : '(turn Voiceover ON to synthesize)'}
                      </label>
                      <button
                        type="button"
                        disabled={applyingSceneEdit}
                        onClick={() => void handleApplyVoiceAndSpeedChanges()}
                        className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-[11px] font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                      >
                        {applyingSceneEdit ? <Loader2 className="w-3 h-3 animate-spin" /> : null}
                        <span>Re-render Narration &amp; Speed</span>
                      </button>
                    </div>
                    <textarea
                      id={`scene-narr-${activeSegment.index}`}
                      rows={2}
                      disabled={Boolean(activeSegment.muted)}
                      value={activeSegment.narration}
                      onChange={(e) =>
                        updateSegmentField(activeSegment.index, { narration: e.target.value })
                      }
                      placeholder={
                        activeSegment.muted
                          ? 'Scene voice is muted.'
                          : 'Edit what the narrator explains during this scene...'
                      }
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none disabled:opacity-50"
                    />
                  </div>

                  {/* Scene AI Chat Instruction */}
                  <form onSubmit={handleSceneAiSubmit} className="space-y-1.5 border-t border-slate-100 pt-2.5">
                    <label
                      htmlFor={`scene-ai-${activeSegment.index}`}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-blue-700" />
                      <span>
                        Chat with AI to edit Scene {segments.findIndex((s) => s.index === activeSegment.index) + 1} visuals &amp; narration
                      </span>
                    </label>
                    <div className="flex gap-2">
                      <input
                        id={`scene-ai-${activeSegment.index}`}
                        type="text"
                        value={chatInstruction}
                        onChange={(e) => setChatInstruction(e.target.value)}
                        placeholder="e.g., Highlight triangle edges in teal, slow pause, simplify explanation"
                        className="min-h-[40px] flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={!chatInstruction.trim() || applyingSceneEdit}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap cursor-pointer"
                      >
                        {applyingSceneEdit ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Send className="w-3.5 h-3.5" />
                        )}
                        <span>Apply AI Edit</span>
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {statusNote && (
                <p className="text-xs text-red-700">{statusNote}</p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};


import React, { useEffect, useState } from 'react';
import { CheckCircle2, Film, Loader2, Play, Sparkles, X } from 'lucide-react';
import {
  STUDIO_COLOR_PALETTES,
  type PdfPaletteId,
  type StoryboardPlan,
  type StoryboardSceneFrame,
} from '../../shared/studioOptions';

interface StoryboardModalProps {
  open: boolean;
  loading: boolean;
  plan: StoryboardPlan | null;
  error: string | null;
  colorPalette: PdfPaletteId;
  onClose: () => void;
  onApproveAndRender: (editedPlan: StoryboardPlan) => void;
}

const DiagramPreviewSvg: React.FC<{
  frame: StoryboardSceneFrame;
  paletteId: PdfPaletteId;
}> = ({ frame, paletteId }) => {
  const pal = STUDIO_COLOR_PALETTES[paletteId] || STUDIO_COLOR_PALETTES.warm_editorial;

  const renderShape = () => {
    switch (frame.diagramType) {
      case 'triangle':
        return (
          <g>
            <line x1="28" y1="26" x2="172" y2="26" stroke={pal.construction} strokeWidth="1.5" strokeDasharray="4 3" />
            <polygon
              points="96,26 42,102 158,102"
              fill={pal.secondary}
              fillOpacity="0.22"
              stroke={pal.secondary}
              strokeWidth="2.4"
            />
            <path d="M 86 26 A 14 14 0 0 0 106 26" fill="none" stroke={pal.highlight} strokeWidth="2.2" />
            <path d="M 42 86 A 16 16 0 0 1 58 102" fill="none" stroke={pal.result} strokeWidth="2.2" />
            <path d="M 142 102 A 16 16 0 0 1 154 88" fill="none" stroke={pal.alert} strokeWidth="2.2" />
            <circle cx="96" cy="26" r="3" fill={pal.primary} />
            <circle cx="42" cy="102" r="3" fill={pal.primary} />
            <circle cx="158" cy="102" r="3" fill={pal.primary} />
          </g>
        );
      case 'circle':
        return (
          <g>
            <circle cx="100" cy="64" r="42" fill={pal.secondary} fillOpacity="0.14" stroke={pal.secondary} strokeWidth="2.4" />
            <circle cx="100" cy="64" r="3" fill={pal.primary} />
            <line x1="100" y1="64" x2="66" y2="88" stroke={pal.construction} strokeWidth="1.6" />
            <line x1="100" y1="64" x2="134" y2="88" stroke={pal.construction} strokeWidth="1.6" />
            <polyline points="66,88 105,24 134,88" fill="none" stroke={pal.highlight} strokeWidth="2.4" />
            <line x1="66" y1="88" x2="134" y2="88" stroke={pal.result} strokeWidth="2" />
          </g>
        );
      case 'axes_curve':
        return (
          <g>
            <line x1="28" y1="98" x2="176" y2="98" stroke={pal.primary} strokeWidth="1.8" />
            <line x1="42" y1="18" x2="42" y2="108" stroke={pal.primary} strokeWidth="1.8" />
            <path d="M 42 96 Q 92 92 158 24" fill="none" stroke={pal.secondary} strokeWidth="2.6" />
            <line x1="72" y1="92" x2="152" y2="30" stroke={pal.highlight} strokeWidth="2.2" />
            <line x1="88" y1="78" x2="134" y2="78" stroke={pal.result} strokeWidth="1.6" strokeDasharray="3 2" />
            <line x1="134" y1="78" x2="134" y2="44" stroke={pal.result} strokeWidth="1.6" strokeDasharray="3 2" />
            <circle cx="88" cy="78" r="3.2" fill={pal.primary} />
            <circle cx="134" cy="44" r="3.2" fill={pal.highlight} />
          </g>
        );
      case 'matrix_grid':
        return (
          <g>
            <line x1="24" y1="64" x2="176" y2="64" stroke={pal.construction} strokeWidth="1.2" />
            <line x1="100" y1="16" x2="100" y2="112" stroke={pal.construction} strokeWidth="1.2" />
            <polygon
              points="100,64 142,56 164,28 122,36"
              fill={pal.secondary}
              fillOpacity="0.28"
              stroke={pal.secondary}
              strokeWidth="2.2"
            />
            <line x1="100" y1="64" x2="142" y2="56" stroke={pal.result} strokeWidth="2.6" />
            <line x1="100" y1="64" x2="122" y2="36" stroke={pal.highlight} strokeWidth="2.6" />
          </g>
        );
      case 'surface_3d':
        return (
          <g>
            <line x1="100" y1="66" x2="156" y2="84" stroke={pal.construction} strokeWidth="1.4" />
            <line x1="100" y1="66" x2="46" y2="86" stroke={pal.construction} strokeWidth="1.4" />
            <line x1="100" y1="66" x2="100" y2="18" stroke={pal.construction} strokeWidth="1.4" />
            <path d="M 46 72 Q 100 22 154 70 Q 100 100 46 72 Z" fill={pal.secondary} fillOpacity="0.32" stroke={pal.secondary} strokeWidth="2" />
            <path d="M 62 66 Q 100 36 138 66" fill="none" stroke={pal.result} strokeWidth="2" />
            <path d="M 74 56 Q 100 76 126 56" fill="none" stroke={pal.highlight} strokeWidth="1.8" />
          </g>
        );
      case 'venn_blocks':
        return (
          <g>
            <rect x="26" y="20" width="148" height="88" rx="8" fill={pal.cardFill} stroke={pal.construction} strokeWidth="1.6" />
            <circle cx="82" cy="64" r="30" fill={pal.secondary} fillOpacity="0.25" stroke={pal.secondary} strokeWidth="2.2" />
            <circle cx="118" cy="64" r="30" fill={pal.result} fillOpacity="0.25" stroke={pal.result} strokeWidth="2.2" />
          </g>
        );
      case 'formula_card':
      default:
        return (
          <g>
            <rect x="28" y="24" width="144" height="78" rx="10" fill={pal.cardFill} stroke={pal.secondary} strokeWidth="2.2" />
            <line x1="48" y1="52" x2="152" y2="52" stroke={pal.primary} strokeWidth="2.6" strokeLinecap="round" />
            <line x1="62" y1="74" x2="138" y2="74" stroke={pal.highlight} strokeWidth="2.4" strokeLinecap="round" />
          </g>
        );
    }
  };

  return (
    <svg
      viewBox="0 0 200 124"
      className="w-full h-auto rounded-lg border border-slate-200"
      style={{ backgroundColor: pal.bg }}
      aria-label={`${frame.title} visual frame preview`}
    >
      {renderShape()}
      {frame.keyFormula ? (
        <text
          x="100"
          y="115"
          textAnchor="middle"
          fill={pal.primary}
          fontSize="9.5"
          fontFamily="ui-monospace, SFMono-Regular, monospace"
        >
          {frame.keyFormula.slice(0, 34)}
        </text>
      ) : null}
    </svg>
  );
};

export const StoryboardModal: React.FC<StoryboardModalProps> = ({
  open,
  loading,
  plan,
  error,
  colorPalette,
  onClose,
  onApproveAndRender,
}) => {
  const [draftPlan, setDraftPlan] = useState<StoryboardPlan | null>(plan);

  useEffect(() => {
    setDraftPlan(plan);
  }, [plan]);

  if (!open) return null;

  const pal = STUDIO_COLOR_PALETTES[colorPalette] || STUDIO_COLOR_PALETTES.warm_editorial;

  const updateSceneNarration = (sceneNumber: number, nextNarration: string) => {
    setDraftPlan((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        scenes: prev.scenes.map((sc) =>
          sc.sceneNumber === sceneNumber ? { ...sc, narration: nextNarration } : sc
        ),
      };
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="storyboard-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div className="min-w-0">
            <h2 id="storyboard-modal-title" className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Film className="w-4 h-4 text-blue-700 shrink-0" />
              <span>Pre-Animation Storyboard &amp; Concept Hook</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Review visual shot framing in <strong>{pal.name}</strong> ({pal.bg}) and edit the spoken hook before rendering.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close storyboard planner"
            className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-14 text-center">
              <Loader2 className="w-8 h-8 animate-spin text-blue-700 mb-3" />
              <p className="text-sm font-medium text-slate-900">Planning visual storyboard &amp; curiosity hook...</p>
              <p className="text-xs text-slate-500 mt-1">
                Mapping each math theorem step into clean visual frames before Manim compiles.
              </p>
            </div>
          ) : error ? (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-800">
              {error}
            </div>
          ) : draftPlan ? (
            <>
              {/* Hook & Learning Goal */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">{draftPlan.topicTitle}</h3>
                    <p className="text-xs text-slate-600 mt-0.5">{draftPlan.learningGoal}</p>
                  </div>
                  <span className="text-xs font-mono text-slate-500 tabular-nums">
                    {draftPlan.scenes.length} storyboard shots
                  </span>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="storyboard-hook-input" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                    <Sparkles className="w-3.5 h-3.5 text-blue-700" />
                    <span>Opening Curiosity Hook (Spoken before Scene 1, e.g. &ldquo;के तपाईंलाई थाहा छ?...&rdquo;)</span>
                  </label>
                  <input
                    id="storyboard-hook-input"
                    type="text"
                    value={draftPlan.hookPhrase}
                    onChange={(e) =>
                      setDraftPlan((prev) => (prev ? { ...prev, hookPhrase: e.target.value } : prev))
                    }
                    className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              {/* Storyboard Shot Cards */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {draftPlan.scenes.map((frame) => (
                  <div
                    key={frame.sceneNumber}
                    className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs text-slate-500">
                          Shot {frame.sceneNumber} · {frame.sceneType.replace('_', ' ')} · ~{frame.durationSec}s
                        </p>
                        <h4 className="text-sm font-semibold text-slate-900 mt-0.5">{frame.title}</h4>
                      </div>
                    </div>

                    <DiagramPreviewSvg frame={frame} paletteId={colorPalette} />

                    <div className="text-xs text-slate-600 space-y-1">
                      <p>
                        <span className="font-semibold text-slate-800">Visual elements:</span>{' '}
                        {frame.visualElements.join(' · ')}
                      </p>
                      <p>
                        <span className="font-semibold text-slate-800">Camera / motion:</span> {frame.cameraNote}
                      </p>
                    </div>

                    <div className="space-y-1 mt-auto pt-1">
                      <label
                        htmlFor={`sb-narr-${frame.sceneNumber}`}
                        className="block text-[11px] font-medium text-slate-700"
                      >
                        Shot Narration
                      </label>
                      <textarea
                        id={`sb-narr-${frame.sceneNumber}`}
                        rows={2}
                        value={frame.narration}
                        onChange={(e) => updateSceneNarration(frame.sceneNumber, e.target.value)}
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : null}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3.5">
          <p className="text-xs text-slate-500">
            Palette locked: <strong>{pal.name}</strong> ({pal.bg})
          </p>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] rounded-xl border border-slate-200 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Back to Prompt
            </button>
            <button
              type="button"
              disabled={loading || !draftPlan}
              onClick={() => draftPlan && onApproveAndRender(draftPlan)}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-blue-700 px-5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
            >
              {draftPlan ? <CheckCircle2 className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              <span>Approve Storyboard &amp; Render Video</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

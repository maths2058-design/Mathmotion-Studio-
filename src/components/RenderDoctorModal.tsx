import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Settings,
  X,
  XCircle,
} from 'lucide-react';
import {
  RENDER_QUALITY_PRESETS,
  type RenderDoctorReport,
  type RenderQualityPreset,
  type RenderReliabilityConfig,
} from '../../shared/studioOptions';

interface RenderDoctorModalProps {
  open: boolean;
  onClose: () => void;
  doctorReport: RenderDoctorReport | null;
  doctorLoading: boolean;
  doctorError: string | null;
  onRunDoctor: (force?: boolean) => Promise<void>;
  config: RenderReliabilityConfig;
  onSaveConfig: (next: RenderReliabilityConfig) => Promise<void>;
  savingConfig?: boolean;
}

export const RenderDoctorModal: React.FC<RenderDoctorModalProps> = ({
  open,
  onClose,
  doctorReport,
  doctorLoading,
  doctorError,
  onRunDoctor,
  config,
  onSaveConfig,
  savingConfig = false,
}) => {
  const [draft, setDraft] = useState<RenderReliabilityConfig>(config);
  const [showAllFonts, setShowAllFonts] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);

  React.useEffect(() => {
    setDraft(config);
  }, [config, open]);

  if (!open) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveConfig(draft);
    setSavedBanner(true);
    window.setTimeout(() => setSavedBanner(false), 2200);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="render-doctor-title"
    >
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-xl">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Activity className="w-5 h-5 text-blue-700" />
            <div>
              <h2 id="render-doctor-title" className="text-base font-semibold text-slate-900">
                Settings &amp; Render Doctor
              </h2>
              <p className="text-xs text-slate-500">
                Environment check, font probe, 1-second speed benchmark, and chapter reliability limits.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Settings and Render Doctor"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-6 p-5">
          {/* Render Doctor Section */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Render Doctor Check</h3>
                {doctorReport && (
                  <p className="text-[11px] text-slate-500 tabular-nums">
                    Mode: {doctorReport.mode === 'remote' ? 'Remote Render Service' : 'Local Container'} · Checked{' '}
                    {new Date(doctorReport.checkedAt).toLocaleTimeString()}
                  </p>
                )}
              </div>
              <button
                type="button"
                disabled={doctorLoading}
                onClick={() => void onRunDoctor(true)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
              >
                {doctorLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-700" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                <span>{doctorLoading ? 'Running 1s Benchmark...' : 'Re-run Render Doctor'}</span>
              </button>
            </div>

            {doctorError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900">
                {doctorError}
              </div>
            )}

            {!doctorReport && doctorLoading && (
              <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-6 text-xs text-slate-600">
                <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
                <span>Probing Manim, Pango fonts, ffmpeg, LaTeX, and running a 1-second 12 fps benchmark...</span>
              </div>
            )}

            {doctorReport && (
              <>
                <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
                  {doctorReport.checks.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        {item.status === 'green' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" />
                        ) : item.status === 'amber' ? (
                          <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
                        ) : (
                          <XCircle className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900">{item.label}</p>
                          <p className="text-xs text-slate-700 [overflow-wrap:anywhere]">{item.value}</p>
                          {item.fixHint && (
                            <p className="mt-0.5 text-[11px] text-amber-800">{item.fixHint}</p>
                          )}
                        </div>
                      </div>
                      <span
                        className={`self-start shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                          item.status === 'green'
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                            : item.status === 'amber'
                              ? 'border-amber-200 bg-amber-50 text-amber-800'
                              : 'border-red-200 bg-red-50 text-red-800'
                        }`}
                      >
                        {item.status === 'green' ? 'OK' : item.status === 'amber' ? 'Note' : 'Fix needed'}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Quality Speed Multipliers Summary */}
                <div className="grid grid-cols-3 gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                  {(['quick', 'preview', 'final'] as RenderQualityPreset[]).map((q) => (
                    <div key={q} className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                      <span className="block text-[10px] font-medium text-slate-500">
                        {RENDER_QUALITY_PRESETS[q].label}
                      </span>
                      <span className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                        {doctorReport.benchmark.secondsPerVideoSecond[q].toFixed(2)}s / video sec
                      </span>
                    </div>
                  ))}
                </div>

                {/* Installed Fonts Disclosure */}
                {doctorReport.installedFonts.length > 0 && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-700">
                        Installed Pango Fonts ({doctorReport.installedFonts.length}) · Selected:{' '}
                        <strong className="text-slate-900">
                          {doctorReport.chosenMathFont || 'Default'}
                        </strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowAllFonts((p) => !p)}
                        className="text-[11px] font-medium text-blue-700 hover:underline cursor-pointer"
                      >
                        {showAllFonts ? 'Hide list' : 'Show installed fonts'}
                      </button>
                    </div>
                    {showAllFonts && (
                      <div className="max-h-32 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2 font-mono text-[11px] text-slate-700">
                        {doctorReport.installedFonts.join(', ')}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </section>

          {/* Configurable Reliability Settings (Section 7) */}
          <section className="border-t border-slate-200 pt-5 space-y-3">
            <div className="flex items-center gap-2">
              <Settings className="w-4 h-4 text-slate-700" />
              <h3 className="text-sm font-semibold text-slate-900">
                Render Reliability &amp; Timeout Settings
              </h3>
            </div>

            <form onSubmit={(e) => void handleSave(e)} className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="cfg-timeout" className="block text-xs font-medium text-slate-700 mb-1">
                    Render Timeout per Job (sec)
                  </label>
                  <input
                    id="cfg-timeout"
                    type="number"
                    min={60}
                    max={3600}
                    value={draft.RENDER_TIMEOUT_SEC}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, RENDER_TIMEOUT_SEC: Number(e.target.value) || 648 }))
                    }
                    className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 tabular-nums"
                  />
                </div>

                <div>
                  <label htmlFor="cfg-parallel" className="block text-xs font-medium text-slate-700 mb-1">
                    Max Parallel Chapter Renders
                  </label>
                  <input
                    id="cfg-parallel"
                    type="number"
                    min={1}
                    max={6}
                    value={draft.MAX_PARALLEL_RENDERS}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, MAX_PARALLEL_RENDERS: Number(e.target.value) || 2 }))
                    }
                    className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 tabular-nums"
                  />
                </div>

                <div>
                  <label htmlFor="cfg-stall" className="block text-xs font-medium text-slate-700 mb-1">
                    Stuck / No-Output Heartbeat (sec)
                  </label>
                  <input
                    id="cfg-stall"
                    type="number"
                    min={30}
                    max={600}
                    value={draft.STALL_SECONDS}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, STALL_SECONDS: Number(e.target.value) || 120 }))
                    }
                    className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 tabular-nums"
                  />
                </div>

                <div>
                  <label htmlFor="cfg-chapter-target" className="block text-xs font-medium text-slate-700 mb-1">
                    Target Video Length per Chapter (sec)
                  </label>
                  <input
                    id="cfg-chapter-target"
                    type="number"
                    min={30}
                    max={300}
                    value={draft.CHAPTER_TARGET_SECONDS}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        CHAPTER_TARGET_SECONDS: Number(e.target.value) || 110,
                      }))
                    }
                    className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900 tabular-nums"
                  />
                </div>

                <div>
                  <label htmlFor="cfg-default-quality" className="block text-xs font-medium text-slate-700 mb-1">
                    Default Render Quality Preset
                  </label>
                  <select
                    id="cfg-default-quality"
                    value={draft.DEFAULT_QUALITY}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        DEFAULT_QUALITY: e.target.value as RenderQualityPreset,
                      }))
                    }
                    className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900"
                  >
                    {(['quick', 'preview', 'final'] as RenderQualityPreset[]).map((q) => (
                      <option key={q} value={q}>
                        {RENDER_QUALITY_PRESETS[q].shortLabel}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="cfg-font-pref" className="block text-xs font-medium text-slate-700 mb-1">
                    Preferred Math Font (empty = auto)
                  </label>
                  <input
                    id="cfg-font-pref"
                    type="text"
                    value={draft.MATH_FONT_PREFERENCE}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, MATH_FONT_PREFERENCE: e.target.value }))
                    }
                    placeholder="Auto (_pick_math_font)"
                    className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                {savedBanner ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Settings saved and applied.</span>
                  </span>
                ) : (
                  <span className="text-[11px] text-slate-500">
                    Auto-chapter switches on when estimate exceeds 70% of timeout ({Math.round(draft.RENDER_TIMEOUT_SEC * 0.7)}s).
                  </span>
                )}
                <button
                  type="submit"
                  disabled={savingConfig}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
                >
                  {savingConfig ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                  <span>Save Settings</span>
                </button>
              </div>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
};

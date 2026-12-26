import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Code2,
  Download,
  Loader2,
  Maximize2,
  Minimize2,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  Play,
  Presentation,
  Repeat,
  RotateCcw,
  Save,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  MANIM_SLIDE_TEMPLATES,
  computeSlideEndedAction,
  type ManimSlideTemplate,
  type SlideDeckManifest,
  type SlideEndedAction,
} from '../../../shared/manimSlides';

export { computeSlideEndedAction, type SlideEndedAction };

interface SlidePresenterWorkspaceProps {
  activeDeckId: string | null;
  onSelectDeckId: (deckId: string | null) => void;
  onLoadTemplateCode: (template: ManimSlideTemplate) => void;
  onEditDeckCode: (code: string, sceneClassName: string, title: string) => void;
  refreshSignal?: number;
}

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;
const SLIDE_AUDIO_PREFS_KEY = 'mathmotion_slide_audio_prefs';

function loadSlideAudioPrefs(): { muted: boolean; volume: number } {
  try {
    const raw = window.localStorage.getItem(SLIDE_AUDIO_PREFS_KEY);
    if (!raw) return { muted: false, volume: 1 };
    const parsed = JSON.parse(raw) as { muted?: boolean; volume?: number };
    const vol = typeof parsed.volume === 'number' && Number.isFinite(parsed.volume)
      ? Math.max(0, Math.min(1, parsed.volume))
      : 1;
    return { muted: Boolean(parsed.muted), volume: vol };
  } catch {
    return { muted: false, volume: 1 };
  }
}

function formatDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0.0s';
  return sec >= 60
    ? `${Math.floor(sec / 60)}m ${Math.round(sec % 60)}s`
    : `${sec.toFixed(1)}s`;
}

export function SlidePresenterWorkspace({
  activeDeckId,
  onSelectDeckId,
  onLoadTemplateCode,
  onEditDeckCode,
  refreshSignal = 0,
}: SlidePresenterWorkspaceProps) {
  const [decks, setDecks] = useState<SlideDeckManifest[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [slideIndex, setSlideIndex] = useState<number>(0);
  const [manualLoop, setManualLoop] = useState<boolean>(false);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [notesOpen, setNotesOpen] = useState<boolean>(true);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [savingMeta, setSavingMeta] = useState<boolean>(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<boolean>(false);
  const [draftDeckTitle, setDraftDeckTitle] = useState<string>('');
  const [draftSlideTitle, setDraftSlideTitle] = useState<string>('');
  const [draftSlideNotes, setDraftSlideNotes] = useState<string>('');
  const initialAudioPrefs = useMemo(() => loadSlideAudioPrefs(), []);
  const [userMuted, setUserMuted] = useState<boolean>(initialAudioPrefs.muted);
  const [volume, setVolume] = useState<number>(initialAudioPrefs.volume);
  const [loopMutedActive, setLoopMutedActive] = useState<boolean>(false);
  const [playAllActive, setPlayAllActive] = useState<boolean>(false);
  const [playAllPaused, setPlayAllPaused] = useState<boolean>(false);
  const [slideProgress, setSlideProgress] = useState<number>(0);
  const [exportingHtml, setExportingHtml] = useState<boolean>(false);
  const [exportError, setExportError] = useState<{ message: string; zipUrl?: string } | null>(null);

  const presenterRootRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const fetchDecks = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch('/api/slides', { cache: 'no-store' });
      if (!resp.ok) throw new Error('Could not load saved slide decks.');
      const data = (await resp.json()) as { decks?: SlideDeckManifest[] };
      const list = Array.isArray(data.decks) ? data.decks : [];
      setDecks(list);
      if (list.length > 0 && (!activeDeckId || !list.some((d) => d.id === activeDeckId))) {
        onSelectDeckId(list[0].id);
      } else if (list.length === 0 && activeDeckId) {
        onSelectDeckId(null);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load slide decks.');
    } finally {
      setLoading(false);
    }
  }, [activeDeckId, onSelectDeckId]);

  useEffect(() => {
    void fetchDecks();
  }, [refreshSignal]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeDeck = useMemo(
    () => decks.find((d) => d.id === activeDeckId) || decks[0] || null,
    [decks, activeDeckId]
  );

  const slides = activeDeck?.slides || [];
  const currentSlide = slides[slideIndex] || slides[0] || null;
  const nextSlide = slideIndex + 1 < slides.length ? slides[slideIndex + 1] : null;
  const effectiveLoop = manualLoop || Boolean(currentSlide?.loop);

  useEffect(() => {
    try {
      window.localStorage.setItem(SLIDE_AUDIO_PREFS_KEY, JSON.stringify({ muted: userMuted, volume }));
    } catch {
      // ignore storage errors
    }
  }, [userMuted, volume]);

  useEffect(() => {
    setSlideIndex(0);
    setConfirmDeleteId(null);
    setSaveFeedback(null);
    setExportError(null);
    setPlayAllActive(false);
    setPlayAllPaused(false);
    setLoopMutedActive(false);
    setSlideProgress(0);
  }, [activeDeck?.id]);

  useEffect(() => {
    setDraftDeckTitle(activeDeck?.title || '');
    setDraftSlideTitle(currentSlide?.title || '');
    setDraftSlideNotes(currentSlide?.notes || '');
    setSaveFeedback(null);
    setLoopMutedActive(false);
    setSlideProgress(0);
  }, [activeDeck?.id, activeDeck?.title, currentSlide?.index, currentSlide?.title, currentSlide?.notes]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v || !currentSlide?.clipUrl) return;
    v.playbackRate = playbackRate;
    v.volume = volume;
    // S6 fix: start every slide WITH audio (respecting user mute pref), never native loop.
    v.muted = userMuted;
    v.loop = false;
    v.currentTime = 0;
    if (playAllActive && playAllPaused) return;
    v.play().catch(() => {});
  }, [currentSlide?.clipUrl, currentSlide?.index, activeDeck?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.volume = volume;
      if (!loopMutedActive) {
        videoRef.current.muted = userMuted;
      }
    }
  }, [volume, userMuted, loopMutedActive]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const goToSlide = useCallback(
    (idx: number) => {
      if (!slides.length) return;
      setLoopMutedActive(false);
      setSlideIndex(Math.max(0, Math.min(slides.length - 1, idx)));
    },
    [slides.length]
  );

  const replaySlide = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    setLoopMutedActive(false);
    v.muted = userMuted;
    v.volume = volume;
    v.currentTime = 0;
    v.play().catch(() => {});
  }, [userMuted, volume]);

  const togglePlayAll = useCallback(() => {
    if (!slides.length) return;
    const v = videoRef.current;
    if (!playAllActive) {
      setLoopMutedActive(false);
      setPlayAllActive(true);
      setPlayAllPaused(false);
      if (slideIndex >= slides.length - 1) {
        setSlideIndex(0);
      } else if (v) {
        v.muted = userMuted;
        v.volume = volume;
        v.play().catch(() => {});
      }
      return;
    }
    if (playAllPaused) {
      setPlayAllPaused(false);
      if (v) {
        v.muted = loopMutedActive ? true : userMuted;
        v.play().catch(() => {});
      }
    } else {
      setPlayAllPaused(true);
      v?.pause();
    }
  }, [slides.length, playAllActive, playAllPaused, slideIndex, userMuted, volume, loopMutedActive]);

  const toggleFullscreen = useCallback(() => {
    const el = presenterRootRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }
      if (!slides.length) return;
      if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'Enter' || e.key === 'PageDown') {
        e.preventDefault();
        if (slideIndex < slides.length - 1) goToSlide(slideIndex + 1);
      } else if (e.key === 'ArrowLeft' || e.key === 'Backspace' || e.key === 'PageUp') {
        e.preventDefault();
        if (slideIndex > 0) goToSlide(slideIndex - 1);
      } else if (e.key.toLowerCase() === 'r') {
        e.preventDefault();
        replaySlide();
      } else if (e.key.toLowerCase() === 'p') {
        e.preventDefault();
        togglePlayAll();
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        setUserMuted((prev) => !prev);
      } else if (e.key.toLowerCase() === 'l') {
        e.preventDefault();
        setManualLoop((prev) => !prev);
      } else if (e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setNotesOpen((prev) => !prev);
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        toggleFullscreen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [slides.length, slideIndex, goToSlide, replaySlide, togglePlayAll, toggleFullscreen]);

  const handleSaveMeta = async () => {
    if (!activeDeck || !currentSlide || savingMeta) return;
    setSavingMeta(true);
    setSaveFeedback(null);
    try {
      const resp = await fetch(`/api/slides/${encodeURIComponent(activeDeck.id)}/update-meta`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: draftDeckTitle.trim() || activeDeck.title,
          slides: [
            {
              index: currentSlide.index,
              title: draftSlideTitle.trim() || currentSlide.title,
              notes: draftSlideNotes,
            },
          ],
        }),
      });
      if (!resp.ok) throw new Error('Could not save slide notes.');
      const data = (await resp.json()) as { deck?: SlideDeckManifest };
      if (data.deck) {
        setDecks((prev) => prev.map((d) => (d.id === data.deck!.id ? data.deck! : d)));
        setSaveFeedback('Saved');
      }
    } catch (err: unknown) {
      setSaveFeedback(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSavingMeta(false);
    }
  };

  const handleDeleteDeck = async (deckId: string) => {
    if (deleting) return;
    setDeleting(true);
    try {
      const resp = await fetch(`/api/slides/${encodeURIComponent(deckId)}`, {
        method: 'DELETE',
      });
      if (!resp.ok) throw new Error('Could not delete slide deck.');
      const remaining = decks.filter((d) => d.id !== deckId);
      setDecks(remaining);
      setConfirmDeleteId(null);
      onSelectDeckId(remaining[0]?.id || null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setDeleting(false);
    }
  };

  const handleExportHtml = async () => {
    if (!activeDeck || exportingHtml) return;
    setExportingHtml(true);
    setExportError(null);
    try {
      const url = `/api/slides/${encodeURIComponent(activeDeck.id)}/export-html`;
      const resp = await fetch(url);
      if (resp.status === 413) {
        const data = (await resp.json().catch(() => ({}))) as { error?: string; zipUrl?: string };
        setExportError({
          message: data.error || 'This narrated deck exceeds the 50 MB standalone HTML limit.',
          zipUrl: data.zipUrl || `/api/slides/${encodeURIComponent(activeDeck.id)}/export-zip`,
        });
        return;
      }
      if (!resp.ok) {
        throw new Error('Could not export HTML slide deck.');
      }
      const blob = await resp.blob();
      const disp = resp.headers.get('content-disposition') || '';
      const fnMatch = /filename="([^"]+)"/.exec(disp);
      const filename = fnMatch?.[1] || `${activeDeck.id}_slides.html`;
      const a = document.createElement('a');
      const objUrl = URL.createObjectURL(blob);
      a.href = objUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objUrl);
    } catch (err: unknown) {
      setExportError({ message: err instanceof Error ? err.message : 'Export failed.' });
    } finally {
      setExportingHtml(false);
    }
  };

  const handleVideoEnded = () => {
    const action = computeSlideEndedAction({
      slideLoop: Boolean(currentSlide?.loop),
      manualLoop,
      autoNext: Boolean(currentSlide?.autoNext),
      playAllActive,
      isLastSlide: slideIndex >= slides.length - 1,
    });
    if (action.type === 'advance') {
      goToSlide(slideIndex + 1);
      return;
    }
    if (action.type === 'loop_muted') {
      const v = videoRef.current;
      if (v) {
        setLoopMutedActive(true);
        v.muted = true;
        v.currentTime = 0;
        v.play().catch(() => {});
      }
      return;
    }
    if (playAllActive) {
      setPlayAllActive(false);
      setPlayAllPaused(false);
    }
  };

  if (loading && decks.length === 0) {
    return (
      <div className="flex min-h-[340px] items-center justify-center rounded-2xl border border-slate-200 bg-white">
        <div className="flex items-center gap-2.5 text-sm text-slate-600">
          <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
          <span>Loading Manim Slide decks...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      {!activeDeck ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 space-y-6">
          <div className="max-w-2xl space-y-2">
            <h2 className="text-xl font-semibold tracking-tight text-slate-900">
              Interactive Manim Slides Presenter
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Present 3Blue1Brown-style mathematical animations step-by-step like PowerPoint. Paste any{' '}
              <span className="font-mono text-slate-800">from manim_slides import Slide</span> script in Python Code Mode,
              or load a starter template below to render your first clickable slide deck.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {MANIM_SLIDE_TEMPLATES.map((tpl) => (
              <article
                key={tpl.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-4"
              >
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-slate-500 tabular-nums">
                    {tpl.level} · {tpl.slideCount} slides
                  </p>
                  <h3 className="text-base font-semibold text-slate-900">{tpl.title}</h3>
                  <p className="text-xs text-slate-600 leading-relaxed">{tpl.summary}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onLoadTemplateCode(tpl)}
                  className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Code2 className="w-3.5 h-3.5" />
                  <span>Load into Python Mode</span>
                </button>
              </article>
            ))}
          </div>
        </div>
      ) : (
        <div
          ref={presenterRootRef}
          className={`flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white ${
            isFullscreen ? 'h-screen w-screen rounded-none border-0' : ''
          }`}
        >
          {/* Top Deck Header & Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-3">
              <div className="flex items-center gap-2 text-slate-900">
                <Presentation className="w-4 h-4 text-blue-700 shrink-0" />
                <label htmlFor="slide-deck-select" className="sr-only">
                  Active Slide Deck
                </label>
                <select
                  id="slide-deck-select"
                  value={activeDeck.id}
                  onChange={(e) => onSelectDeckId(e.target.value)}
                  className="max-w-[260px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-semibold text-slate-900 focus:border-blue-600 focus:outline-none cursor-pointer"
                >
                  {decks.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.title} ({d.slideCount} slides)
                    </option>
                  ))}
                </select>
              </div>
              <span className="text-xs text-slate-600 tabular-nums whitespace-nowrap">
                Slide {slideIndex + 1} of {slides.length} · {activeDeck.resolution.toUpperCase()} · {activeDeck.fps}fps ·{' '}
                {formatDuration(activeDeck.totalDurationSec)}
                {activeDeck.silentVoiceLimit
                  ? ' · Silent (voice limit)'
                  : activeDeck.hasVoiceover
                    ? ` · ${activeDeck.voiceoverLanguage || 'Voice'}${activeDeck.voiceoverVoice ? ` (${activeDeck.voiceoverVoice})` : ''}`
                    : ''}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {activeDeck.pythonCode && (
                <button
                  type="button"
                  onClick={() =>
                    onEditDeckCode(
                      activeDeck.pythonCode || '',
                      activeDeck.sceneClassName,
                      activeDeck.title
                    )
                  }
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Code2 className="w-3.5 h-3.5" />
                  <span>Edit Code</span>
                </button>
              )}

              <button
                type="button"
                disabled={exportingHtml}
                onClick={() => void handleExportHtml()}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-900 hover:bg-blue-100 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
              >
                {exportingHtml ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                <span>Export HTML Deck</span>
              </button>

              {confirmDeleteId === activeDeck.id ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={() => void handleDeleteDeck(activeDeck.id)}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {deleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                    <span>Confirm Delete</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(null)}
                    className="inline-flex min-h-[36px] items-center rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 whitespace-nowrap cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(activeDeck.id)}
                  aria-label="Delete slide deck"
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:border-red-200 hover:bg-red-50 hover:text-red-700 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {exportError && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-950">
              <span className="min-w-0 flex-1">{exportError.message}</span>
              {exportError.zipUrl && (
                <a
                  href={exportError.zipUrl}
                  className="inline-flex min-h-[32px] shrink-0 items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1 text-xs font-semibold text-amber-950 hover:bg-amber-100"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export clips as ZIP</span>
                </a>
              )}
            </div>
          )}

          {/* Two-Zone Side-by-Side Stage & Concept/Notes Rail */}
          <div
            className={`grid flex-1 min-h-0 ${
              notesOpen ? 'grid-cols-1 lg:grid-cols-12' : 'grid-cols-1'
            }`}
          >
            {/* Left / Center Stage (≈68%) */}
            <div
              className={`flex flex-col bg-slate-950 ${
                notesOpen ? 'lg:col-span-8' : ''
              }`}
            >
              <div
                role="button"
                tabIndex={0}
                title="Click stage to advance to the next slide"
                onClick={() => {
                  if (slideIndex < slides.length - 1) goToSlide(slideIndex + 1);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (slideIndex < slides.length - 1) goToSlide(slideIndex + 1);
                  }
                }}
                className={`relative flex w-full flex-1 items-center justify-center overflow-hidden bg-slate-950 cursor-pointer select-none ${
                  isFullscreen ? 'min-h-0' : 'aspect-video max-h-[62vh]'
                }`}
              >
                {currentSlide?.clipUrl ? (
                  <video
                    ref={videoRef}
                    key={`${activeDeck.id}-${currentSlide.index}`}
                    src={currentSlide.clipUrl}
                    poster={currentSlide.thumbnailUrl}
                    playsInline
                    preload="auto"
                    onEnded={handleVideoEnded}
                    onTimeUpdate={(e) => {
                      const el = e.currentTarget;
                      if (el.duration > 0) setSlideProgress(Math.min(1, el.currentTime / el.duration));
                    }}
                    className="h-full w-full object-contain bg-slate-950"
                  />
                ) : (
                  <p className="text-sm text-slate-400">Slide clip unavailable.</p>
                )}

                {/* Preload next slide silently so Next click starts immediately with zero gap */}
                {nextSlide?.clipUrl && (
                  <video
                    key={`preload-${activeDeck.id}-${nextSlide.index}`}
                    src={nextSlide.clipUrl}
                    preload="auto"
                    muted
                    aria-hidden="true"
                    className="hidden"
                  />
                )}

                <div className="pointer-events-none absolute bottom-3 right-3 rounded-md bg-slate-900/75 px-2.5 py-1 text-[11px] font-medium text-slate-200 tabular-nums">
                  {loopMutedActive
                    ? 'Looping silently · click Next'
                    : slideIndex < slides.length - 1
                      ? 'Click or press Space for next slide'
                      : 'Final slide'}
                </div>
              </div>

              {playAllActive && (
                <div className="h-1 w-full bg-slate-800">
                  <div
                    className="h-full bg-blue-500 transition-all duration-150"
                    style={{
                      width: `${Math.min(
                        100,
                        ((slideIndex + slideProgress) / Math.max(1, slides.length)) * 100
                      )}%`,
                    }}
                  />
                </div>
              )}

              {/* Bottom Slide Control Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-slate-900 px-3 py-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={slideIndex === 0}
                    onClick={() => goToSlide(slideIndex - 1)}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-100 hover:bg-slate-700 disabled:opacity-40 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span>Prev</span>
                  </button>
                  <button
                    type="button"
                    onClick={replaySlide}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 transition-colors whitespace-nowrap cursor-pointer"
                    title="Replay slide (R)"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Replay</span>
                  </button>
                  <button
                    type="button"
                    disabled={slideIndex >= slides.length - 1}
                    onClick={() => goToSlide(slideIndex + 1)}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-40 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <span>Next Slide</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={togglePlayAll}
                    className={`inline-flex min-h-[36px] items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      playAllActive && !playAllPaused
                        ? 'border-blue-500 bg-blue-950 text-blue-200'
                        : 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                    }`}
                    title="Play all slides in order with narration (P)"
                  >
                    {playAllActive && !playAllPaused ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    <span>{playAllActive && !playAllPaused ? 'Pause All' : 'Play All'}</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <div className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2 py-1">
                    <button
                      type="button"
                      onClick={() => setUserMuted((v) => !v)}
                      aria-label={userMuted ? 'Unmute narration' : 'Mute narration'}
                      title={userMuted ? 'Unmute (M)' : 'Mute (M)'}
                      className="text-slate-200 hover:text-white cursor-pointer"
                    >
                      {userMuted || volume === 0 ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                    </button>
                    <input
                      type="range"
                      aria-label="Narration volume"
                      min={0}
                      max={1}
                      step={0.05}
                      value={userMuted ? 0 : volume}
                      onChange={(e) => {
                        const nextVol = Number(e.target.value);
                        setVolume(nextVol);
                        if (nextVol > 0 && userMuted) setUserMuted(false);
                      }}
                      className="w-16 accent-blue-500 cursor-pointer"
                    />
                  </div>
                  <select
                    aria-label="Slide playback speed"
                    value={playbackRate}
                    onChange={(e) => setPlaybackRate(Number(e.target.value))}
                    className="min-h-[36px] rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-xs font-medium text-slate-100 tabular-nums focus:outline-none cursor-pointer"
                  >
                    {SPEED_OPTIONS.map((sp) => (
                      <option key={sp} value={sp}>
                        {sp}x
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setManualLoop((v) => !v)}
                    className={`inline-flex min-h-[36px] items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      effectiveLoop
                        ? 'border-blue-500 bg-blue-950 text-blue-200'
                        : 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                    title="Toggle loop (L) — plays once with audio, then loops video silently"
                  >
                    <Repeat className="w-3.5 h-3.5" />
                    <span>{effectiveLoop ? 'Loop On' : 'Loop Off'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setNotesOpen((v) => !v)}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 transition-colors whitespace-nowrap cursor-pointer"
                    title="Toggle notes rail (N)"
                  >
                    {notesOpen ? <PanelRightClose className="w-3.5 h-3.5" /> : <PanelRightOpen className="w-3.5 h-3.5" />}
                    <span>{notesOpen ? 'Hide Rail' : 'Notes'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={toggleFullscreen}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 transition-colors whitespace-nowrap cursor-pointer"
                    title="Toggle fullscreen (F)"
                  >
                    {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            </div>

            {/* Right Collapsible Concept, Notes & Slide Thumbnails Rail (≈32%) */}
            {notesOpen && (
              <aside className="flex flex-col border-t border-slate-200 bg-white lg:col-span-4 lg:border-l lg:border-t-0 min-h-0 max-h-[72vh]">
                <div className="space-y-3 border-b border-slate-200 p-4">
                  <div className="space-y-1">
                    <label
                      htmlFor="slide-deck-title-input"
                      className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500"
                    >
                      Deck Title
                    </label>
                    <input
                      id="slide-deck-title-input"
                      type="text"
                      value={draftDeckTitle}
                      onChange={(e) => setDraftDeckTitle(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm font-medium text-slate-900 focus:border-blue-600 focus:outline-none"
                    />
                  </div>

                  {currentSlide && (
                    <>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-slate-500 tabular-nums">
                          <label htmlFor="slide-title-input">Slide {currentSlide.slideNumber} Title</label>
                          <span>{formatDuration(currentSlide.durationSec)}</span>
                        </div>
                        <input
                          id="slide-title-input"
                          type="text"
                          value={draftSlideTitle}
                          onChange={(e) => setDraftSlideTitle(e.target.value)}
                          className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                        />
                      </div>

                      <div className="space-y-1">
                        <label
                          htmlFor="slide-notes-input"
                          className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500"
                        >
                          Presenter Notes
                        </label>
                        <textarea
                          id="slide-notes-input"
                          rows={3}
                          value={draftSlideNotes}
                          onChange={(e) => setDraftSlideNotes(e.target.value)}
                          placeholder="Add teaching cues, questions to ask students, or proof highlights..."
                          className="w-full resize-none rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 leading-relaxed focus:border-blue-600 focus:outline-none"
                        />
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-slate-500">
                          {saveFeedback || 'Shortcuts: Space / Arrows / R / L / F'}
                        </span>
                        <button
                          type="button"
                          disabled={savingMeta}
                          onClick={() => void handleSaveMeta()}
                          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
                        >
                          {savingMeta ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                          <span>Save</span>
                        </button>
                      </div>
                    </>
                  )}
                </div>

                {/* Slide Sequence Thumbnails */}
                <div className="flex-1 overflow-y-auto p-3 space-y-2">
                  <p className="px-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500 tabular-nums">
                    All Slides ({slides.length})
                  </p>
                  <div className="space-y-1.5">
                    {slides.map((slide, idx) => {
                      const isActive = idx === slideIndex;
                      return (
                        <button
                          key={`${activeDeck.id}-thumb-${slide.index}`}
                          type="button"
                          onClick={() => goToSlide(idx)}
                          className={`flex w-full items-center gap-2.5 rounded-xl border p-2 text-left transition-colors cursor-pointer ${
                            isActive
                              ? 'border-blue-600 bg-blue-50 text-slate-900'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <div className="h-10 w-16 shrink-0 overflow-hidden rounded-md bg-slate-900">
                            {slide.thumbnailUrl ? (
                              <img
                                src={slide.thumbnailUrl}
                                alt={slide.title}
                                className="h-full w-full object-cover"
                              />
                            ) : null}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold">
                              {slide.slideNumber}. {slide.title}
                            </p>
                            <p className="text-[11px] text-slate-500 tabular-nums">
                              {formatDuration(slide.durationSec)}
                              {slide.loop ? ' · Loop' : ''}
                              {slide.autoNext ? ' · Auto-next' : ''}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </aside>
            )}
          </div>
        </div>
      )}

      {/* Starter Math Slide Templates Drawer when a deck is already open */}
      {activeDeck && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Starter Manim Slide Templates
            </h3>
            <span className="text-xs text-slate-500">
              Load any template into Python Code Mode to customize &amp; render
            </span>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {MANIM_SLIDE_TEMPLATES.map((tpl) => (
              <div
                key={tpl.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-slate-900">{tpl.title}</p>
                  <p className="text-[11px] text-slate-500 tabular-nums">
                    {tpl.level} · {tpl.slideCount} slides
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLoadTemplateCode(tpl)}
                  className="inline-flex min-h-[34px] shrink-0 items-center rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap cursor-pointer"
                >
                  Load
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

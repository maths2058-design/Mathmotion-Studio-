import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Download,
  Film,
  HardDrive,
  Info,
  Loader2,
  Maximize2,
  Pause,
  Play,
  Presentation,
  RefreshCw,
  RotateCcw,
  Share2,
  Square,
  Terminal,
  Volume2,
  Wrench,
  X,
} from 'lucide-react';
import { PythonCodeEditor } from './PythonCodeEditor';
import { SceneEditorPanel, type SceneSegmentItem } from './SceneEditorPanel';
import { NotebookDetailPanel } from './NotebookDetailPanel';
import { buildDownloadMp4Url, canShareMp4, downloadMp4, shareMp4 } from '../utils/downloadVideo';
import { parseRenderLog, type RenderLogFixActionId } from '../utils/renderLog';
import {
  fixCodeWithGenerator,
  runExtendedStaticCheck,
} from '../../shared/manimStaticCheck';
import {
  DEFAULT_VOICE_SPEED,
  VOICE_PERSONAS,
  normalizeVoicePersona,
  type PdfPaletteId,
  type VoiceEngineId,
  type VoiceLimitPolicy,
} from '../../shared/studioOptions';
import type {
  DetailReport,
  NotebookDetailLevel,
  NotebookSolutionPlan,
  TeacherNote,
} from '../../shared/notebookDetail';

export type VideoResolution = '360p' | '480p' | '720p' | '1080p' | '1440p' | '4k';

export interface ScenePlanStep {
  sceneNumber: number;
  title: string;
  objective: string;
  durationHintSec: number;
}

export type JobStatus =
  | 'idle'
  | 'preparing'
  | 'queued'
  | 'generating_code'
  | 'checking_code'
  | 'rendering'
  | 'finalising'
  | 'voice_paused'
  | 'needs_clarification'
  | 'completed'
  | 'cancelled'
  | 'failed';

export interface AstWarningItem {
  kind: string;
  line: number;
  message: string;
  severity?: 'warning' | 'info';
}

export interface ChapterJobItemView {
  id: string;
  title: string;
  blocks: string[];
  estVideoSeconds: number;
  estRenderSeconds: number;
  status: 'pending' | 'rendering' | 'completed' | 'failed' | 'cancelled';
  logs?: string;
  error?: string;
  videoUrl?: string;
  filename?: string;
  durationSec?: number;
  lastSyncBlock?: number | null;
}

export interface ChapterMarkerView {
  id: string;
  title: string;
  startSec: number;
  endSec: number;
  videoUrl?: string;
  filename?: string;
}

export interface ActiveJobView {
  jobId?: string;
  mode: 'text' | 'python';
  status: JobStatus;
  statusLabel: string;
  logs: string[];
  attempt?: number;
  queuePosition?: number;
  progress?: { stage: string; current: number; total: number; percent: number };
  lastSyncBlock?: number | null;
  totalBlocks?: number;
  mayBeStuck?: boolean;
  stallElapsedSec?: number;
  isChapterRender?: boolean;
  chapters?: ChapterJobItemView[];
  chapterMarkers?: ChapterMarkerView[];
  astWarnings?: AstWarningItem[];
  fastPreview?: boolean;
  topicIdentified?: string;
  grade?: string;
  subject?: string;
  learningObjective?: string;
  scenePlan?: ScenePlanStep[];
  sceneClassName?: string;
  pythonCode?: string;
  videoUrl?: string;
  filename?: string;
  orientation: '16:9' | '9:16';
  resolution: VideoResolution;
  fps?: number;
  hasVoiceover?: boolean;
  voiceoverVoice?: string;
  voiceoverLanguage?: 'English' | 'Nepali';
  voiceoverSpeed?: number;
  voiceoverScript?: string;
  voiceoverWarning?: string;
  voiceEngine?: VoiceEngineId;
  voiceStudioModel?: string;
  voiceStudioVoice?: string;
  sceneSegments?: SceneSegmentItem[];
  colorPalette?: PdfPaletteId;
  includeBrandingOutro?: boolean;
  autoCorrected?: boolean;
  autoCorrectionSummary?: string;
  renderLogs?: string;
  detailLevel?: NotebookDetailLevel;
  notebookPlan?: NotebookSolutionPlan;
  detailReport?: DetailReport;
  teacherNotes?: TeacherNote[];
  libraryItemId?: string;
  libraryVersionId?: string;
  libraryItemName?: string;
  isSlideDeck?: boolean;
  slideDeckId?: string;
  slideCount?: number;
  voiceLimitPolicy?: VoiceLimitPolicy;
  apiKeyEnvName?: string;
  voiceUsed?: string;
  voiceStatusLabel?: string;
  blocksTotal?: number;
  blocksDone?: number;
  silentVoiceLimit?: boolean;
  pauseReason?: string;
  isDailyQuota?: boolean;
  retryAtMs?: number;
  resumeNepalTime?: string;
  doneSentences?: number;
  totalSentences?: number;
  pausedBlockIndex?: number;
  pausedSentenceIndex?: number;
  seriesKey?: string;
  waitingOnJobId?: string;
  error?: string;
}

interface VideoPreviewStageProps {
  job: ActiveJobView;
  onRefine?: (instruction: string) => void;
  onRerenderEditedCode?: (editedCode: string, sceneName: string) => void;
  onExportHighQuality?: (
    targetResolution: '720p' | '1080p' | '1440p' | '4k',
    targetFps: 30 | 60
  ) => Promise<void>;
  exportingQuality?: '720p' | '1080p' | '1440p' | '4k' | null;
  exportingFps?: 30 | 60 | null;
  exportProgressLabel?: string | null;
  readyExport?: { resolution: string; fps?: number; videoUrl: string; filename: string } | null;
  onCancelRender?: () => void;
  onAutoFixAndRerender?: () => void;
  autoFixRerendering?: boolean;
  astWarnings?: AstWarningItem[];
  onApplyGlobalSpeed?: (speed: number) => Promise<void>;
  applyingGlobalSpeed?: boolean;
  textScale: number;
  onTextScaleChange: (scale: number) => void;
  objectScale: number;
  onObjectScaleChange: (scale: number) => void;
  colorPalette: PdfPaletteId;
  onColorPaletteChange: (paletteId: PdfPaletteId) => void;
  onRerenderVisualScale: () => void;
  onApplySceneEdits?: (params: {
    targetSceneIndex: number;
    instruction: string;
    segments: SceneSegmentItem[];
  }) => Promise<void>;
  applyingSceneEdit?: boolean;
  onRequestSuggestFix?: () => void;
  suggestingFix?: boolean;
  fixSuggestion?: {
    explanation: string;
    suggestedCode: string;
    sceneClassName: string;
  } | null;
  onApplySuggestedFix?: () => void;
  onDismissSuggestedFix?: () => void;
  onSwitchToPythonMode?: () => void;
  onFixWithGenerator?: () => void;
  onRenderInChapters?: () => void;
  onRetryChapter?: (chapterId: string) => void;
  retryingChapterId?: string | null;
  onSwitchToQuickQuality?: () => void;
  onOpenRenderDoctor?: () => void;
  onRetryWithoutVoice?: () => void;
  teacherNotes?: TeacherNote[];
  onTeacherNotesChange?: (notes: TeacherNote[]) => void;
  onNotebookPlanChange?: (next: {
    plan: NotebookSolutionPlan;
    report: DetailReport;
    pythonCode?: string;
  }) => void;
  onOpenInEditor?: () => void;
  onOpenSlideDeck?: (deckId: string) => void;
  onSaveToDevice?: () => Promise<void> | void;
  savedOnDevice?: boolean;
  onResumePausedJob?: (jobId: string, opts?: { apiKeyEnvName?: string; voiceLimitPolicy?: VoiceLimitPolicy }) => Promise<void>;
  onUseBackupForRemaining?: (jobId: string) => Promise<void>;
  onAddVoiceLater?: () => void;
  onRestoreLastWorkingVersion?: () => void;
  lastWorkingVersionLabel?: string | null;
}

const REFINEMENT_PRESETS = [
  'Make the labels larger',
  'Slow down the animation',
  'Show the angle arcs more clearly',
  'Use a white background',
  'Show the algebraic steps one by one',
];

const PIPELINE_STEPS: Array<{ key: JobStatus; label: string }> = [
  { key: 'preparing', label: 'Preparing animation' },
  { key: 'generating_code', label: 'Generating Manim code' },
  { key: 'checking_code', label: 'Checking code' },
  { key: 'rendering', label: 'Rendering' },
  { key: 'finalising', label: 'Finalising video' },
];

export const VideoPreviewStage: React.FC<VideoPreviewStageProps> = ({
  job,
  onRefine,
  onRerenderEditedCode,
  onExportHighQuality,
  exportingQuality,
  exportingFps = 30,
  exportProgressLabel,
  readyExport,
  onCancelRender,
  onAutoFixAndRerender,
  autoFixRerendering = false,
  astWarnings,
  onApplyGlobalSpeed,
  applyingGlobalSpeed = false,
  textScale,
  onTextScaleChange,
  objectScale,
  onObjectScaleChange,
  colorPalette,
  onColorPaletteChange,
  onRerenderVisualScale,
  onApplySceneEdits,
  applyingSceneEdit = false,
  onRequestSuggestFix,
  suggestingFix,
  fixSuggestion,
  onApplySuggestedFix,
  onDismissSuggestedFix,
  onSwitchToPythonMode,
  onFixWithGenerator,
  onRenderInChapters,
  onRetryChapter,
  retryingChapterId = null,
  onSwitchToQuickQuality,
  onOpenRenderDoctor,
  onRetryWithoutVoice,
  teacherNotes = [],
  onTeacherNotesChange,
  onNotebookPlanChange,
  onOpenInEditor,
  onOpenSlideDeck,
  onSaveToDevice,
  savedOnDevice = false,
  onResumePausedJob,
  onUseBackupForRemaining,
  onAddVoiceLater,
  onRestoreLastWorkingVersion,
  lastWorkingVersionLabel,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [savingToDevice, setSavingToDevice] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1.0);
  const [exportTarget, setExportTarget] = useState<'720p' | '1080p' | '1440p' | '4k'>('1080p');
  const [exportFps, setExportFps] = useState<30 | 60>(30);
  const [showLogs, setShowLogs] = useState(false);
  const [showFailureLogs, setShowFailureLogs] = useState(false);
  const [failureLogsFilter, setFailureLogsFilter] = useState<'summary' | 'all' | 'errors'>('summary');
  const [copiedLogs, setCopiedLogs] = useState(false);
  const [showCodePanel, setShowCodePanel] = useState(false);
  const [showVoiceoverScript, setShowVoiceoverScript] = useState(false);
  const [editedCode, setEditedCode] = useState('');
  const [editedScene, setEditedScene] = useState('');
  const [openChapterLogId, setOpenChapterLogId] = useState<string | null>(null);
  const [refineInput, setRefineInput] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [shareSupported, setShareSupported] = useState(false);
  const [videoLoadError, setVideoLoadError] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [dismissedNotesSig, setDismissedNotesSig] = useState<string | null>(null);
  const [availableKeySlots, setAvailableKeySlots] = useState<string[]>([]);
  const [selectedKeySlot, setSelectedKeySlot] = useState<string>('');
  const [confirmBackupOpen, setConfirmBackupOpen] = useState(false);
  const [pausedActionBusy, setPausedActionBusy] = useState(false);

  React.useEffect(() => {
    void canShareMp4().then(setShareSupported);
  }, []);

  React.useEffect(() => {
    if (job.status !== 'voice_paused') {
      setConfirmBackupOpen(false);
      return;
    }
    let cancelled = false;
    fetch('/api/voice/keys')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { keys?: string[] } | null) => {
        if (!cancelled && Array.isArray(d?.keys)) {
          setAvailableKeySlots(d.keys);
          if (job.apiKeyEnvName && d.keys.includes(job.apiKeyEnvName)) {
            setSelectedKeySlot(job.apiKeyEnvName);
          }
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [job.status, job.apiKeyEnvName]);

  React.useEffect(() => {
    setShowFailureLogs(false);
    setFailureLogsFilter('summary');
    setCopiedLogs(false);
    setPlaybackSpeed(1.0);
    setDismissedNotesSig(null);
    setDownloadError(null);
    setConfirmBackupOpen(false);
  }, [job.jobId]);

  React.useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = playbackSpeed;
    }
  }, [playbackSpeed, job.videoUrl]);

  // Sync generated code into expandable inspection panel when new code arrives
  React.useEffect(() => {
    if (job.pythonCode) {
      setEditedCode(job.pythonCode);
      setEditedScene(job.sceneClassName || '');
    }
    setVideoLoadError(false);
  }, [job.pythonCode, job.sceneClassName, job.videoUrl]);

  const isWorking =
    job.status === 'preparing' ||
    job.status === 'queued' ||
    job.status === 'generating_code' ||
    job.status === 'checking_code' ||
    job.status === 'rendering' ||
    job.status === 'finalising';

  const mergedAstWarnings = astWarnings && astWarnings.length > 0 ? astWarnings : job.astWarnings || [];
  const visibleAstNotes = mergedAstWarnings.filter((w) => {
    const isInfoOnly = w.severity === 'info' || w.kind === 'high_play_count' || w.kind === 'wide_text';
    if (job.status === 'completed' && isInfoOnly) {
      return false;
    }
    return true;
  });
  const safetyWarnings = visibleAstNotes.filter((w) => w.severity !== 'info' && w.kind !== 'high_play_count');
  const pacingInfos = visibleAstNotes.filter((w) => w.severity === 'info' || w.kind === 'high_play_count');
  const notesSig = visibleAstNotes.map((w) => `${w.kind}:${w.line}:${w.message}`).join('|');
  const showNotesBanner = visibleAstNotes.length > 0 && dismissedNotesSig !== notesSig;

  const togglePlayPause = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play();
    } else {
      el.pause();
    }
  };

  const handleFullscreen = () => {
    const el = videoRef.current as
      | (HTMLVideoElement & {
          webkitRequestFullscreen?: () => Promise<void> | void;
          webkitEnterFullscreen?: () => void;
        })
      | null;
    if (!el) return;
    if (el.requestFullscreen) {
      void el.requestFullscreen().catch(() => {
        el.webkitEnterFullscreen?.();
      });
    } else if (el.webkitRequestFullscreen) {
      void el.webkitRequestFullscreen();
    } else if (el.webkitEnterFullscreen) {
      el.webkitEnterFullscreen();
    }
  };

  const handleDownload = async () => {
    if (!job.videoUrl || downloading) return;
    setDownloading(true);
    setDownloadError(null);
    try {
      const ok = await downloadMp4(job.videoUrl, job.filename || 'mathmotion_animation.mp4');
      if (!ok) {
        setDownloadError('Video file is unavailable or expired on the server. Re-render to save a fresh MP4.');
      }
    } finally {
      setDownloading(false);
    }
  };

  const handleShare = async () => {
    if (!job.videoUrl || sharing) return;
    setSharing(true);
    try {
      await shareMp4(
        job.videoUrl,
        job.filename || 'mathmotion_animation.mp4',
        job.topicIdentified || 'MathMotion Studio Animation'
      );
    } catch {
      // User cancelled share sheet
    } finally {
      setSharing(false);
    }
  };

  return (
    <div className="flex flex-col gap-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
      {/* Rendering Area Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Rendering Stage</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {job.status === 'idle'
              ? 'Ready to render Manim Community Edition MP4 video'
              : job.statusLabel}
          </p>
        </div>

        <div className="flex items-center gap-3">
          {isWorking && (
            <>
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>
                  {job.status === 'queued' && job.queuePosition
                    ? `Queued (#${job.queuePosition})`
                    : job.statusLabel}
                </span>
              </span>
              {onCancelRender && (
                <button
                  type="button"
                  onClick={onCancelRender}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-100 transition-colors cursor-pointer"
                >
                  <Square className="w-3 h-3 fill-current" />
                  <span>Cancel</span>
                </button>
              )}
            </>
          )}
          {job.status === 'voice_paused' && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-800">
              <Pause className="w-4 h-4" />
              <span>Voice paused</span>
            </span>
          )}
          {job.status === 'completed' && (
            <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${job.silentVoiceLimit ? 'text-amber-800' : 'text-emerald-700'}`}>
              {job.silentVoiceLimit ? <AlertCircle className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
              <span>
                {job.silentVoiceLimit
                  ? 'Silent (voice limit)'
                  : `Completed${job.fastPreview ? ' · Fast Preview' : ''}`}
              </span>
            </span>
          )}
          {job.status === 'cancelled' && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
              <AlertCircle className="w-4 h-4" />
              <span>Cancelled</span>
            </span>
          )}
          {job.status === 'failed' && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700">
              <AlertCircle className="w-4 h-4" />
              <span>Failed</span>
            </span>
          )}
        </div>
      </div>

      {/* Honest Stage Stepper + Live SYNC Block Progress + Stall Alert while active */}
      {isWorking && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
          {job.mayBeStuck && (
            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs text-amber-950">
              <div className="flex items-start gap-2 min-w-0 flex-1">
                <AlertTriangle className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" />
                <div>
                  <p className="font-semibold text-amber-950">
                    May be stuck — no output for {job.stallElapsedSec ?? 120}s
                  </p>
                  <p className="text-[11px] text-amber-800">
                    Long animations or missing fonts can pause Manim. Cancel and switch to chapter rendering if this stalls.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {onCancelRender && (
                  <button
                    type="button"
                    onClick={() => {
                      onCancelRender();
                      if (onRenderInChapters && !job.isChapterRender) {
                        onRenderInChapters();
                      }
                    }}
                    className="min-h-[34px] rounded-lg border border-amber-400 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-950 hover:bg-amber-100 cursor-pointer"
                  >
                    {onRenderInChapters && !job.isChapterRender ? 'Cancel & Render in Chapters' : 'Cancel Stuck Job'}
                  </button>
                )}
              </div>
            </div>
          )}

          {job.progress && (
            <div className="space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-slate-700">
                <span>{job.statusLabel}</span>
                <div className="flex items-center gap-2 font-mono tabular-nums">
                  {typeof job.lastSyncBlock === 'number' && (
                    <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] text-slate-700">
                      Block {job.lastSyncBlock + 1}
                      {job.totalBlocks ? ` / ${job.totalBlocks}` : ''}
                    </span>
                  )}
                  <span className="text-blue-700">{job.progress.percent}%</span>
                </div>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-lg bg-slate-200">
                <div
                  className="h-full bg-blue-700 transition-all duration-300"
                  style={{ width: `${Math.max(5, Math.min(100, job.progress.percent))}%` }}
                />
              </div>
            </div>
          )}
          <div className="space-y-2.5">
            {PIPELINE_STEPS.filter((s) => !(job.mode === 'python' && s.key === 'generating_code')).map(
              (step, idx, arr) => {
                const effectiveStatus = job.status === 'queued' ? 'rendering' : job.status;
                const currentIdx = arr.findIndex((x) => x.key === effectiveStatus);
                const isDone = currentIdx > idx;
                const isCurrent = currentIdx === idx;
                return (
                  <div key={step.key} className="flex items-center gap-3 text-sm">
                    {isDone ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : isCurrent ? (
                      <Loader2 className="w-4 h-4 text-blue-700 animate-spin shrink-0" />
                    ) : (
                      <span className="h-4 w-4 rounded-sm border border-slate-300 shrink-0" />
                    )}
                    <span
                      className={
                        isCurrent
                          ? 'font-medium text-slate-900'
                          : isDone
                          ? 'text-slate-600'
                          : 'text-slate-400'
                      }
                    >
                      {isCurrent && job.statusLabel ? job.statusLabel : step.label}
                    </span>
                  </div>
                );
              }
            )}
          </div>
          {job.attempt && job.attempt > 1 && (
            <p className="mt-2 text-xs text-amber-700">
              Verified code fix applied — completing final render pass.
            </p>
          )}
        </div>
      )}

      {/* Chapter Jobs List (Progress, Per-Chapter Retry & Individual Downloads) */}
      {job.chapters && job.chapters.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
            <div>
              <h3 className="text-xs font-semibold text-slate-900">
                Chapter Render Progress ({job.chapters.filter((c) => c.status === 'completed').length}/{job.chapters.length} finished)
              </h3>
              <p className="text-[11px] text-slate-500">
                Each chapter renders independently with its own timeout. Failed chapters can be retried without losing completed ones.
              </p>
            </div>
            {job.status === 'completed' && job.videoUrl && (
              <button
                type="button"
                disabled={downloading}
                onClick={() => void handleDownload()}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Joined Full Video</span>
              </button>
            )}
          </div>

          <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-slate-50/60">
            {job.chapters.map((ch) => {
              const marker = job.chapterMarkers?.find((m) => m.id === ch.id);
              const statusColor =
                ch.status === 'completed'
                  ? 'text-emerald-700 border-emerald-200 bg-emerald-50'
                  : ch.status === 'rendering'
                    ? 'text-blue-700 border-blue-200 bg-blue-50'
                    : ch.status === 'failed'
                      ? 'text-red-700 border-red-200 bg-red-50'
                      : 'text-slate-600 border-slate-200 bg-white';
              const showChLog = openChapterLogId === ch.id;
              return (
                <div key={ch.id} className="p-2.5 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="font-mono text-[11px] font-semibold text-slate-700">
                        Ch {ch.id}
                      </span>
                      <span className="font-medium text-slate-900 truncate">{ch.title}</span>
                      <span className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase ${statusColor}`}>
                        {ch.status}
                      </span>
                      <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                        {ch.durationSec ? `${ch.durationSec.toFixed(1)}s` : `~${ch.estVideoSeconds}s`}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {marker && job.status === 'completed' && job.videoUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            const el = videoRef.current;
                            if (!el) return;
                            el.currentTime = Math.max(0, marker.startSec);
                            void el.play().catch(() => {});
                          }}
                          className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-800 hover:bg-slate-100 cursor-pointer tabular-nums"
                        >
                          <Play className="w-3 h-3" />
                          <span>Jump ({marker.startSec.toFixed(0)}s)</span>
                        </button>
                      )}
                      {ch.videoUrl && ch.status === 'completed' && (
                        <button
                          type="button"
                          onClick={() => void downloadMp4(ch.videoUrl!, ch.filename || `chapter_${ch.id}.mp4`)}
                          className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          <Download className="w-3 h-3" />
                          <span>Ch {ch.id}</span>
                        </button>
                      )}
                      {ch.status === 'failed' && onRetryChapter && (
                        <button
                          type="button"
                          disabled={Boolean(retryingChapterId) || isWorking}
                          onClick={() => onRetryChapter(ch.id)}
                          className="inline-flex min-h-[30px] items-center gap-1 rounded-md bg-blue-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
                        >
                          {retryingChapterId === ch.id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <RefreshCw className="w-3 h-3" />
                          )}
                          <span>Retry Chapter {ch.id}</span>
                        </button>
                      )}
                      {ch.logs && (
                        <button
                          type="button"
                          onClick={() => setOpenChapterLogId(showChLog ? null : ch.id)}
                          className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                        >
                          <Terminal className="w-3 h-3" />
                          <span>{showChLog ? 'Hide Log' : 'Log'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                  {ch.error && (
                    <p className="text-[11px] text-red-800 [overflow-wrap:anywhere]">{ch.error}</p>
                  )}
                  {showChLog && ch.logs && (
                    <pre className="max-h-40 overflow-auto rounded-lg border border-slate-800 bg-slate-950 p-2 font-mono text-[10px] leading-relaxed text-slate-300">
                      {parseRenderLog(ch.logs).summaryLines.join('\n')}
                    </pre>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Pre-render AST Safety & Pacing Notes */}
      {showNotesBanner && safetyWarnings.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-950 space-y-1">
          <div className="flex items-center justify-between gap-2 font-semibold text-amber-900">
            <span className="flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>Pre-render safety check ({safetyWarnings.length} note{safetyWarnings.length === 1 ? '' : 's'})</span>
            </span>
            <button
              type="button"
              onClick={() => setDismissedNotesSig(notesSig)}
              className="rounded p-0.5 text-amber-700 hover:bg-amber-100 hover:text-amber-950"
              aria-label="Dismiss note"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <ul className="list-disc pl-5 space-y-0.5 text-[11px] text-amber-900">
            {safetyWarnings.slice(0, 4).map((w, idx) => (
              <li key={idx}>{w.message}</li>
            ))}
          </ul>
        </div>
      )}
      {showNotesBanner && pacingInfos.length > 0 && (
        <div className="rounded-xl border border-sky-200 bg-sky-50/80 px-3.5 py-2.5 text-xs text-sky-950 space-y-1">
          <div className="flex items-center justify-between gap-2 font-semibold text-sky-900">
            <span className="flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 shrink-0" />
              <span>Animation pacing tip (not an error)</span>
            </span>
            <button
              type="button"
              onClick={() => setDismissedNotesSig(notesSig)}
              className="rounded p-0.5 text-sky-700 hover:bg-sky-100 hover:text-sky-950"
              aria-label="Dismiss tip"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <ul className="list-disc pl-5 space-y-0.5 text-[11px] text-sky-900">
            {pacingInfos.slice(0, 2).map((w, idx) => (
              <li key={idx}>{w.message}</li>
            ))}
          </ul>
        </div>
      )}
      {job.voiceoverWarning && !(job.status === 'completed' && job.videoUrl) && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
          <AlertCircle className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" />
          <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{job.voiceoverWarning}</span>
        </div>
      )}

      {/* Video Player Viewport */}
      {job.status === 'completed' && job.videoUrl ? (
        <div className="space-y-3">
          <div
            className={`relative overflow-hidden rounded-xl border border-slate-200 bg-slate-950 ${
              job.orientation === '9:16' ? 'mx-auto w-full max-w-[360px] aspect-[9/16]' : 'aspect-video w-full'
            }`}
          >
            {videoLoadError ? (
              <div className="flex h-full w-full flex-col items-center justify-center p-6 text-center text-slate-300">
                <AlertCircle className="w-7 h-7 text-amber-400 mb-2" />
                <p className="text-sm font-medium text-white">Video file could not be loaded</p>
                <p className="mt-1 text-xs text-slate-400">
                  Check your connection or regenerate this animation.
                </p>
              </div>
            ) : (
              <video
                ref={videoRef}
                key={job.videoUrl}
                src={job.videoUrl}
                controls
                playsInline
                preload="metadata"
                onLoadedMetadata={() => {
                  if (videoRef.current) videoRef.current.playbackRate = playbackSpeed;
                }}
                onPlay={() => setIsPlaying(true)}
                onPause={() => setIsPlaying(false)}
                onEnded={() => setIsPlaying(false)}
                onError={() => setVideoLoadError(true)}
                className="h-full w-full object-contain"
              />
            )}
          </div>

          {/* Primary Play/Pause, Fullscreen, Share & Download MP4 Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={togglePlayPause}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer"
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                <span>{isPlaying ? 'Pause' : 'Play'}</span>
              </button>
              <button
                type="button"
                onClick={handleFullscreen}
                aria-label="Fullscreen video"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
              >
                <Maximize2 className="w-4 h-4" />
              </button>
              <span className="text-xs text-slate-500 font-mono tabular-nums">
                {job.resolution.toUpperCase()}
                {job.fps ? ` · ${job.fps}FPS` : ''} · {job.orientation} · MP4
                {job.hasVoiceover
                  ? ` · Voice (${job.voiceoverLanguage === 'Nepali' ? 'Nepali' : 'English'} · ${VOICE_PERSONAS[normalizeVoicePersona(job.voiceoverVoice)].displayName} · ${(job.voiceoverSpeed ?? DEFAULT_VOICE_SPEED).toFixed(2).replace(/\.?0+$/, '')}x${
                      job.voiceEngine === 'voice_studio'
                        ? ` · VoiceStudio${job.voiceStudioVoice ? `/${job.voiceStudioVoice}` : ''}`
                        : job.voiceEngine === 'neural_backup'
                          ? ' · Edge'
                          : job.voiceEngine === 'gemini'
                            ? ' · Gemini'
                            : ''
                    })`
                  : ''}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {shareSupported && (
                <button
                  type="button"
                  disabled={sharing}
                  onClick={handleShare}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
                >
                  {sharing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Share2 className="w-4 h-4" />}
                  <span>Share</span>
                </button>
              )}

              {onOpenSlideDeck && job.slideDeckId && (
                <button
                  type="button"
                  onClick={() => onOpenSlideDeck(job.slideDeckId!)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-900 hover:bg-blue-100 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Presentation className="w-4 h-4" />
                  <span>
                    Open in Slide Presenter{job.slideCount ? ` (${job.slideCount})` : ''}
                  </span>
                </button>
              )}

              {onOpenInEditor && job.videoUrl && (
                <button
                  type="button"
                  onClick={onOpenInEditor}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm font-semibold text-indigo-800 hover:bg-indigo-100 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Film className="w-4 h-4" />
                  <span>Open in Editor</span>
                </button>
              )}

              {onSaveToDevice && job.videoUrl && (
                <button
                  type="button"
                  disabled={savingToDevice}
                  onClick={async () => {
                    setSavingToDevice(true);
                    try {
                      await onSaveToDevice();
                    } finally {
                      setSavingToDevice(false);
                    }
                  }}
                  className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60 ${
                    savedOnDevice
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                      : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  {savingToDevice ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : savedOnDevice ? (
                    <Check className="w-4 h-4" />
                  ) : (
                    <HardDrive className="w-4 h-4" />
                  )}
                  <span>
                    {savingToDevice ? 'Saving...' : savedOnDevice ? 'Saved on Device' : 'Save to Device'}
                  </span>
                </button>
              )}

              <button
                type="button"
                disabled={downloading}
                onClick={handleDownload}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
              >
                {downloading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                <span>
                  {downloading
                    ? 'Saving...'
                    : `Download ${job.resolution.toUpperCase()}${job.fps === 60 ? ' · 60FPS' : ''}`}
                </span>
              </button>
            </div>
          </div>

          {/* Crisp Native HD / 2K / 4K Re-render & Download Bar */}
          {onExportHighQuality && job.pythonCode && (
            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-200 bg-slate-50/90 px-3.5 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-slate-800">
                  High-Resolution Export (Full Timing &amp; Vector Quality)
                </p>
                <p className="text-[11px] text-slate-500">
                  {exportProgressLabel ||
                    'Preview rendered fast; export exact Manim vectors at native 720p, 1080p, 1440p (2K), or 4K at 30fps or 60fps.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <select
                  aria-label="Export Download Resolution"
                  value={exportTarget}
                  disabled={Boolean(exportingQuality)}
                  onChange={(e) => setExportTarget(e.target.value as '720p' | '1080p' | '1440p' | '4k')}
                  className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800"
                >
                  <option value="720p">720p HD</option>
                  <option value="1080p">1080p Full HD</option>
                  <option value="1440p">1440p 2K QHD</option>
                  <option value="4k">4K Ultra HD</option>
                </select>
                <select
                  aria-label="Export Frame Rate"
                  value={exportFps}
                  disabled={Boolean(exportingQuality)}
                  onChange={(e) => setExportFps(Number(e.target.value) === 60 ? 60 : 30)}
                  className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800"
                >
                  <option value={30}>30 fps</option>
                  <option value={60}>60 fps (Smooth)</option>
                </select>
                <button
                  type="button"
                  disabled={Boolean(exportingQuality) || isWorking}
                  onClick={() => void onExportHighQuality(exportTarget, exportFps)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
                >
                  {exportingQuality ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {exportingQuality
                      ? `Rendering ${exportingQuality.toUpperCase()}${exportingFps === 60 ? ' · 60FPS' : ''}...`
                      : `Render & Download ${exportTarget.toUpperCase()}${exportFps === 60 ? ' · 60FPS' : ''}`}
                  </span>
                </button>
                {readyExport && readyExport.videoUrl && (
                  <a
                    href={buildDownloadMp4Url(readyExport.videoUrl, readyExport.filename).url}
                    download={readyExport.filename}
                    onClick={(e) => {
                      e.preventDefault();
                      setDownloadError(null);
                      void downloadMp4(readyExport.videoUrl, readyExport.filename).then((ok) => {
                        if (!ok) {
                          setDownloadError('High-resolution MP4 file could not be downloaded. Try rendering again.');
                        }
                      });
                    }}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>
                      Save {readyExport.resolution.toUpperCase()}
                      {readyExport.fps === 60 ? ' · 60FPS' : ''} MP4
                    </span>
                  </a>
                )}
              </div>
            </div>
          )}

          {downloadError && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900">
              <AlertCircle className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
              <span className="min-w-0 flex-1">{downloadError}</span>
            </div>
          )}

          {job.autoCorrected && job.autoCorrectionSummary && (
            <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-950">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" />
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                <strong>Updated:</strong> {job.autoCorrectionSummary}
              </span>
            </div>
          )}
          {job.silentVoiceLimit && (
            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">
              <div className="flex items-start gap-2 min-w-0 flex-1">
                <AlertCircle className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" />
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  <strong>Silent (voice limit).</strong>{' '}
                  {job.voiceoverWarning || 'The voice quota was reached before narration could be generated.'}
                </span>
              </div>
              {onAddVoiceLater && (
                <button
                  type="button"
                  onClick={onAddVoiceLater}
                  className="inline-flex min-h-[32px] shrink-0 items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100 cursor-pointer"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>Add voice later</span>
                </button>
              )}
            </div>
          )}
          {job.voiceoverWarning && !job.silentVoiceLimit && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
              <AlertCircle className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" />
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{job.voiceoverWarning}</span>
            </div>
          )}

          {/* Scene-Wise Video, Size Regulators & Audio AI Editor */}
          {job.pythonCode && onApplySceneEdits && onApplyGlobalSpeed && (
            <SceneEditorPanel
              jobId={job.jobId}
              videoUrl={job.videoUrl}
              pythonCode={job.pythonCode}
              sceneClassName={job.sceneClassName}
              initialSegments={job.sceneSegments}
              voiceoverEnabled={job.hasVoiceover}
              voiceoverScript={job.voiceoverScript}
              playbackSpeed={playbackSpeed}
              onPlaybackSpeedChange={setPlaybackSpeed}
              onApplyGlobalSpeed={onApplyGlobalSpeed}
              applyingGlobalSpeed={applyingGlobalSpeed}
              textScale={textScale}
              onTextScaleChange={onTextScaleChange}
              objectScale={objectScale}
              onObjectScaleChange={onObjectScaleChange}
              colorPalette={colorPalette}
              onColorPaletteChange={onColorPaletteChange}
              onRerenderVisualScale={onRerenderVisualScale}
              isRendering={isWorking}
              onSeekToSec={(sec) => {
                const el = videoRef.current;
                if (!el) return;
                el.currentTime = Math.max(0, sec);
                void el.play().catch(() => {});
              }}
              onApplySceneEdits={onApplySceneEdits}
              applyingSceneEdit={applyingSceneEdit}
            />
          )}
        </div>
      ) : (
        /* Empty or Active Render Placeholder Stage */
        <div
          className={`flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 px-6 py-10 text-center ${
            job.orientation === '9:16' ? 'mx-auto w-full max-w-[360px] aspect-[9/16]' : 'aspect-video w-full'
          }`}
        >
          {isWorking ? (
            <>
              <Loader2 className="w-8 h-8 text-blue-700 animate-spin mb-3" />
              <p className="text-sm font-medium text-slate-900">{job.statusLabel}...</p>
              <p className="mt-1 text-xs text-slate-500 max-w-sm">
                Manim Community Edition is compiling the mathematical scenes and encoding your MP4 video.
              </p>
            </>
          ) : job.status === 'voice_paused' ? (
            <div className="w-full max-w-xl text-left space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
              <div className="flex items-start gap-2.5">
                <Pause className="w-5 h-5 text-amber-700 mt-0.5 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-amber-950 tabular-nums">
                    Voice paused – quota
                    {typeof job.blocksTotal === 'number' && job.blocksTotal > 0
                      ? ` · ${job.blocksDone ?? 0} / ${job.blocksTotal} blocks saved`
                      : ` · ${job.doneSentences ?? 0} / ${job.totalSentences ?? 0} sentences`}
                    {job.waitingOnJobId
                      ? ' · waiting for earlier part'
                      : job.resumeNepalTime
                        ? ` · resumes about ${job.resumeNepalTime} (Nepal time)`
                        : ''}
                  </p>
                  <p className="mt-1 text-xs text-amber-900 [overflow-wrap:anywhere]">
                    {job.pauseReason || 'Progress is saved. Already generated blocks and rendered scenes will be reused when resuming.'}
                  </p>
                  {job.voiceUsed && (
                    <p className="mt-1 text-[11px] font-medium text-amber-800">
                      Voice engine used: {job.voiceUsed}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {job.jobId && onResumePausedJob && (
                  <button
                    type="button"
                    disabled={pausedActionBusy}
                    onClick={async () => {
                      setPausedActionBusy(true);
                      try {
                        await onResumePausedJob(job.jobId!, {
                          apiKeyEnvName: selectedKeySlot || undefined,
                          voiceLimitPolicy: 'pause',
                        });
                      } finally {
                        setPausedActionBusy(false);
                      }
                    }}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Resume now</span>
                  </button>
                )}

                {job.jobId && onResumePausedJob && availableKeySlots.length > 0 && (
                  <div className="inline-flex items-center gap-1.5">
                    <select
                      aria-label="Use another configured key slot"
                      value={selectedKeySlot}
                      onChange={(e) => setSelectedKeySlot(e.target.value)}
                      className="min-h-[34px] rounded-lg border border-amber-300 bg-white px-2.5 text-xs text-slate-800"
                    >
                      <option value="">Default key</option>
                      {availableKeySlots.map((slot) => (
                        <option key={slot} value={slot}>
                          {slot}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={pausedActionBusy || !selectedKeySlot}
                      onClick={async () => {
                        if (!selectedKeySlot) return;
                        setPausedActionBusy(true);
                        try {
                          await onResumePausedJob(job.jobId!, {
                            apiKeyEnvName: selectedKeySlot,
                            voiceLimitPolicy: 'pause',
                          });
                        } finally {
                          setPausedActionBusy(false);
                        }
                      }}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs font-medium text-amber-950 hover:bg-amber-100 disabled:opacity-50 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Use another key</span>
                    </button>
                  </div>
                )}

                {job.jobId && onUseBackupForRemaining && !confirmBackupOpen && (
                  <button
                    type="button"
                    disabled={pausedActionBusy}
                    onClick={() => setConfirmBackupOpen(true)}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-medium text-amber-950 hover:bg-amber-100 disabled:opacity-50 cursor-pointer"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>Use backup voice for remaining</span>
                  </button>
                )}

                {onCancelRender && (
                  <button
                    type="button"
                    onClick={onCancelRender}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 cursor-pointer"
                  >
                    <Square className="w-3 h-3 fill-current" />
                    <span>Cancel</span>
                  </button>
                )}
              </div>

              {confirmBackupOpen && job.jobId && onUseBackupForRemaining && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs text-amber-950">
                  <span>
                    The voice will change from sentence {(job.doneSentences ?? 0) + 1} onward. Continue with backup voice?
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={pausedActionBusy}
                      onClick={async () => {
                        setPausedActionBusy(true);
                        try {
                          setConfirmBackupOpen(false);
                          await onUseBackupForRemaining(job.jobId!);
                        } finally {
                          setPausedActionBusy(false);
                        }
                      }}
                      className="rounded-md bg-amber-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-amber-800 cursor-pointer"
                    >
                      Yes, switch remaining
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmBackupOpen(false)}
                      className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Keep waiting
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : job.status === 'cancelled' ? (
            <>
              <AlertCircle className="w-8 h-8 text-amber-600 mb-3" />
              <p className="text-sm font-medium text-slate-900">Render cancelled</p>
              <p className="mt-1 text-xs text-slate-500 max-w-md">
                You cancelled the active render. Edit your prompt or code and click Render whenever ready.
              </p>
            </>
          ) : job.status === 'failed' ? (
            <>
              <AlertCircle className="w-8 h-8 text-red-600 mb-3" />
              <p className="text-sm font-medium text-slate-900">Animation could not be rendered</p>
              <p className="mt-1 text-xs text-slate-500 max-w-md">
                Review the error details below to auto-fix &amp; re-render or inspect the Manim render logs.
              </p>
            </>
          ) : (
            <>
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-white text-blue-700">
                <Play className="w-5 h-5" />
              </div>
              <p className="text-sm font-medium text-slate-900">No animation rendered yet</p>
              <p className="mt-1 text-xs text-slate-500 max-w-sm">
                {job.mode === 'text'
                  ? 'Describe a Class 9 or Class 10 maths concept or choose an example prompt to generate a real Manim MP4 video.'
                  : 'Paste a valid Manim Community Edition Scene script and press Render Code.'}
              </p>
            </>
          )}
        </div>
      )}

      {/* Notebook Detail Engine Report, Timeline, One-Tap Add & Teacher's Pen */}
      {(job.notebookPlan || job.detailReport) && onTeacherNotesChange && onNotebookPlanChange && (
        <NotebookDetailPanel
          plan={job.notebookPlan}
          report={job.detailReport}
          pythonCode={job.pythonCode}
          sceneClassName={job.sceneClassName}
          detailLevel={job.detailLevel}
          colorPalette={colorPalette}
          voiceoverLanguage={job.voiceoverLanguage || 'Nepali'}
          voiceoverVoice={job.voiceoverVoice || 'Aarav'}
          voiceoverSpeed={job.voiceoverSpeed ?? DEFAULT_VOICE_SPEED}
          voiceEngine={job.voiceEngine}
          voiceStudioModel={job.voiceStudioModel}
          voiceStudioVoice={job.voiceStudioVoice}
          teacherNotes={job.teacherNotes || teacherNotes}
          onTeacherNotesChange={onTeacherNotesChange}
          onPlanAndReportChange={onNotebookPlanChange}
          onRerenderUpdatedCode={onRerenderEditedCode}
          isRendering={isWorking}
        />
      )}

      {/* Error Display + Clear Log Diagnostics + Suggest Fix */}
      {job.status === 'failed' && job.error && (() => {
        const detailedFailureText = (
          job.renderLogs ||
          (job.logs.length > 0 ? job.logs.join('\n') : '') ||
          job.error ||
          ''
        ).trim();
        const inferredTotalBlocks =
          job.progress?.total ||
          job.detailReport?.voiceoverBlockCount ||
          job.detailReport?.sceneCount ||
          job.sceneSegments?.length ||
          job.scenePlan?.length ||
          null;
        const parsed = parseRenderLog(detailedFailureText, {
          totalBlocks: inferredTotalBlocks,
          rawError: job.error,
        });
        const diagnostic = parsed.primaryDiagnostic;
        const diagnosticLineRe =
          /(scene\.py:\d+|bezier\.py|interpolate|Traceback|Error:|Exception:|UFuncTypeError|ValueError|TypeError|AttributeError|NameError|KeyError|IndexError|RuntimeError|\[Timeout\]|SYNC\s+(?:block|overrun)|=== Render Attempt|WARNING\s+Font)/i;
        const baseLines =
          failureLogsFilter === 'summary'
            ? parsed.summaryLines
            : failureLogsFilter === 'errors'
              ? parsed.collapsedLines.filter((line) => diagnosticLineRe.test(line))
              : parsed.collapsedLines;
        const visibleLines = baseLines.length > 0 ? baseLines : parsed.summaryLines;

        const handleCopyFailureLogs = async () => {
          if (!detailedFailureText) return;
          try {
            await navigator.clipboard.writeText(detailedFailureText);
            setCopiedLogs(true);
            window.setTimeout(() => setCopiedLogs(false), 1800);
          } catch {
            // Clipboard unavailable
          }
        };

        const handleDownloadFullLog = () => {
          if (!detailedFailureText) return;
          const blob = new Blob([detailedFailureText], { type: 'text/plain;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `${(job.sceneClassName || 'mathmotion_render').replace(/[^a-zA-Z0-9_-]/g, '_')}_log.txt`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          URL.revokeObjectURL(url);
        };

        const renderActionButton = (actionId: RenderLogFixActionId) => {
          if (actionId === 'fix_with_generator' && onFixWithGenerator && job.pythonCode) {
            return (
              <button
                key={actionId}
                type="button"
                onClick={onFixWithGenerator}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-blue-300 bg-white px-3 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-50 transition-colors cursor-pointer"
              >
                <Wrench className="w-3.5 h-3.5" />
                <span>Fix with Generator</span>
              </button>
            );
          }
          if (actionId === 'render_chapters' && onRenderInChapters) {
            return (
              <button
                key={actionId}
                type="button"
                onClick={onRenderInChapters}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Render in Chapters</span>
              </button>
            );
          }
          if (actionId === 'use_quick_quality' && onSwitchToQuickQuality) {
            return (
              <button
                key={actionId}
                type="button"
                onClick={onSwitchToQuickQuality}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Switch to Quick Check</span>
              </button>
            );
          }
          if (actionId === 'open_render_doctor' && onOpenRenderDoctor) {
            return (
              <button
                key={actionId}
                type="button"
                onClick={onOpenRenderDoctor}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer"
              >
                <Info className="w-3.5 h-3.5" />
                <span>Open Render Doctor</span>
              </button>
            );
          }
          if (actionId === 'retry_without_voice' && onRetryWithoutVoice) {
            return (
              <button
                key={actionId}
                type="button"
                onClick={onRetryWithoutVoice}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-50 transition-colors cursor-pointer"
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span>Retry Without Voice</span>
              </button>
            );
          }
          return null;
        };

        return (
          <div className="overflow-hidden rounded-xl border border-red-200 bg-red-50/70 p-4 space-y-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertCircle className="w-4 h-4 text-red-700 mt-0.5 shrink-0" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold text-red-900">
                    {diagnostic
                      ? diagnostic.title
                      : job.mode === 'text' && !job.pythonCode
                        ? 'Animation Generation Error'
                        : 'Manim Render Error'}
                  </h3>
                  {parsed.stoppedAtLabel && (
                    <span className="rounded-md border border-red-300 bg-white px-2 py-0.5 font-mono text-[11px] font-medium text-red-900 tabular-nums">
                      {parsed.stoppedAtLabel}
                    </span>
                  )}
                  {diagnostic?.targetLine && (
                    <span className="rounded-md border border-red-200 bg-white px-2 py-0.5 font-mono text-[11px] text-red-800 tabular-nums">
                      Line {diagnostic.targetLine}
                    </span>
                  )}
                </div>

                <p className="text-xs leading-relaxed text-red-900 [overflow-wrap:anywhere]">
                  {diagnostic ? diagnostic.englishSummary : parsed.conciseErrorText || job.error}
                </p>

                {diagnostic?.nepaliHint && (
                  <p className="text-xs leading-relaxed text-red-800/90">{diagnostic.nepaliHint}</p>
                )}

                {(parsed.deduplicatedRepeatCount > 0 || parsed.collapsedFontListCount > 0) && (
                  <p className="text-[11px] text-red-700/80 tabular-nums">
                    Log cleanup: collapsed {parsed.deduplicatedRepeatCount.toLocaleString('en-US')} repeated lines
                    {parsed.collapsedFontListCount > 0
                      ? ` and ${parsed.collapsedFontListCount.toLocaleString('en-US')} Pango font lists`
                      : ''}
                    .
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              {diagnostic?.actionIds.map((actionId) => renderActionButton(actionId))}

              <button
                type="button"
                onClick={() => setShowFailureLogs((prev) => !prev)}
                aria-expanded={showFailureLogs}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-red-300 bg-white px-3.5 py-1.5 text-xs font-medium text-red-900 hover:bg-red-50 transition-colors cursor-pointer"
              >
                <Terminal className="w-3.5 h-3.5" />
                <span>{showFailureLogs ? 'Hide Render Logs' : 'View Clean Logs'}</span>
                {showFailureLogs ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>

              {detailedFailureText && (
                <button
                  type="button"
                  onClick={handleDownloadFullLog}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-900 hover:bg-red-50 transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Full Log</span>
                </button>
              )}

              {job.mode === 'text' &&
                onSwitchToPythonMode &&
                /quota|rate limit|Python Code Mode|API key/i.test(job.error) && (
                  <button
                    type="button"
                    onClick={onSwitchToPythonMode}
                    className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-red-300 bg-white px-3.5 py-1.5 text-xs font-medium text-red-900 hover:bg-red-50 transition-colors cursor-pointer"
                  >
                    <Code2 className="w-3.5 h-3.5" />
                    <span>Open Python Code Mode</span>
                  </button>
                )}

              {onAutoFixAndRerender && job.pythonCode && (
                <button
                  type="button"
                  disabled={autoFixRerendering}
                  onClick={onAutoFixAndRerender}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {autoFixRerendering ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  <span>{autoFixRerendering ? 'Auto-Fixing...' : 'Auto-fix & Re-render'}</span>
                </button>
              )}

              {job.mode === 'python' && onRequestSuggestFix && (
                <button
                  type="button"
                  disabled={suggestingFix}
                  onClick={onRequestSuggestFix}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-red-300 bg-white px-3.5 py-1.5 text-xs font-medium text-red-900 hover:bg-red-50 disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {suggestingFix ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Wrench className="w-3.5 h-3.5" />
                  )}
                  <span>{suggestingFix ? 'Analysing Error...' : 'Suggest Fix'}</span>
                </button>
              )}
              {onRestoreLastWorkingVersion && (
                <button
                  type="button"
                  onClick={onRestoreLastWorkingVersion}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>
                    Restore Last Working Version
                    {lastWorkingVersionLabel ? ` (${lastWorkingVersionLabel})` : ''}
                  </span>
                </button>
              )}
            </div>

            {showFailureLogs && (
              <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950 text-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/90 px-3 py-2">
                  <div className="flex items-center gap-2 text-xs font-medium text-slate-200">
                    <Terminal className="w-3.5 h-3.5 text-slate-400" />
                    <span>Render Logs</span>
                    <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                      {visibleLines.length}/{parsed.totalRawLines} lines
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setFailureLogsFilter('summary')}
                      className={`min-h-[30px] rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                        failureLogsFilter === 'summary'
                          ? 'bg-slate-700 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Summary (40/80)
                    </button>
                    <button
                      type="button"
                      onClick={() => setFailureLogsFilter('all')}
                      className={`min-h-[30px] rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                        failureLogsFilter === 'all'
                          ? 'bg-slate-700 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      All Collapsed
                    </button>
                    <button
                      type="button"
                      onClick={() => setFailureLogsFilter('errors')}
                      className={`min-h-[30px] rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                        failureLogsFilter === 'errors'
                          ? 'bg-red-900/80 text-red-100'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Trace &amp; Errors
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopyFailureLogs()}
                      className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700 transition-colors cursor-pointer"
                    >
                      {copiedLogs ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-400" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copy Full</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
                <div className="max-h-80 overflow-auto p-3 font-mono text-[11px] leading-relaxed">
                  {visibleLines.map((line, idx) => {
                    const isAttemptHeader = line.startsWith('=== Render Attempt');
                    const isSceneOrBezier = /scene\.py:\d+|bezier\.py|interpolate/.test(line);
                    const isErrorLine =
                      /(Traceback|Error:|Exception:|UFuncTypeError|ValueError|TypeError|AttributeError|NameError|\[Timeout\])/.test(
                        line
                      );
                    const isSyncLine = /\bSYNC\s+block\b/i.test(line);
                    const isStderr = line.startsWith('[stderr]');
                    const rowClass = isAttemptHeader
                      ? 'text-sky-300 font-semibold pt-1'
                      : isErrorLine
                        ? 'bg-red-500/15 text-red-200 rounded px-1'
                        : isSceneOrBezier
                          ? 'bg-amber-500/15 text-amber-200 rounded px-1'
                          : isSyncLine
                            ? 'text-emerald-300'
                            : isStderr
                              ? 'text-slate-200'
                              : 'text-slate-400';

                    return (
                      <div key={idx} className={`flex gap-2.5 whitespace-pre-wrap break-words ${rowClass}`}>
                        <span className="w-7 shrink-0 select-none text-right text-slate-600 tabular-nums">
                          {idx + 1}
                        </span>
                        <span className="min-w-0 flex-1">{line}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* Proposed Fix Review Card (Requires Teacher Permission Before Modifying Code) */}
      {fixSuggestion && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Proposed Fix (Review Before Applying)</h3>
              <p className="mt-1 text-xs text-slate-700 leading-relaxed">{fixSuggestion.explanation}</p>
            </div>
          </div>
          <pre className="max-h-48 overflow-auto rounded-lg border border-slate-200 bg-slate-950 p-3 font-mono text-xs text-slate-100">
            {fixSuggestion.suggestedCode}
          </pre>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onApplySuggestedFix}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-800 transition-colors cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Apply Suggested Fix</span>
            </button>
            <button
              type="button"
              onClick={onDismissSuggestedFix}
              className="inline-flex min-h-[40px] items-center rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              Keep Original Code
            </button>
          </div>
        </div>
      )}

      {/* Lesson Structure Breakdown (when available) */}
      {job.topicIdentified && (
        <div className="border-t border-slate-100 pt-4 space-y-3">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>{job.grade}</span>
              <span aria-hidden="true">·</span>
              <span>{job.subject}</span>
              {job.sceneClassName && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{job.sceneClassName}</span>
                </>
              )}
            </div>
            <h3 className="mt-1 text-sm font-semibold text-slate-900">{job.topicIdentified}</h3>
            {job.learningObjective && (
              <p className="mt-0.5 text-xs text-slate-600 leading-relaxed">{job.learningObjective}</p>
            )}
          </div>

          {job.scenePlan && job.scenePlan.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-slate-700">Lesson Scene Sequence</p>
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-slate-50/70">
                {job.scenePlan.map((step) => (
                  <div key={step.sceneNumber} className="flex items-start justify-between gap-3 px-3 py-2 text-xs">
                    <div>
                      <span className="font-medium text-slate-900">
                        {step.sceneNumber}. {step.title}
                      </span>
                      <span className="block text-slate-500 mt-0.5">{step.objective}</span>
                    </div>
                    <span className="shrink-0 font-mono text-slate-500 tabular-nums">
                      ~{step.durationHintSec}s
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {job.voiceoverScript && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/70">
              <button
                type="button"
                onClick={() => setShowVoiceoverScript((prev) => !prev)}
                className="flex min-h-[40px] w-full items-center justify-between gap-2 px-3 py-2 text-xs font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Volume2 className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                  <span>
                    Voice-over script (for the teacher)
                    {job.hasVoiceover
                      ? ` · ${job.voiceoverLanguage === 'Nepali' ? 'Nepali' : 'English'} · ${VOICE_PERSONAS[normalizeVoicePersona(job.voiceoverVoice)].displayName}`
                      : ' · Preview'}
                  </span>
                </span>
                {showVoiceoverScript ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
              </button>
              {showVoiceoverScript && (
                <div className="border-t border-slate-200/70 px-3 py-2.5">
                  <p className="text-xs text-slate-600 leading-relaxed">{job.voiceoverScript}</p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Refinement Bar (Text-to-Animation completed state) */}
      {job.mode === 'text' && job.status === 'completed' && onRefine && (
        <div className="border-t border-slate-100 pt-4 space-y-2.5">
          <p className="text-xs font-medium text-slate-700">Refine this animation</p>
          <div className="flex flex-wrap gap-1.5">
            {REFINEMENT_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => onRefine(preset)}
                className="min-h-[36px] rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                {preset}
              </button>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (refineInput.trim()) {
                onRefine(refineInput.trim());
                setRefineInput('');
              }
            }}
            className="flex gap-2 pt-1"
          >
            <input
              type="text"
              value={refineInput}
              onChange={(e) => setRefineInput(e.target.value)}
              placeholder="Custom change (e.g., Highlight vertex B in red)"
              className="min-h-[44px] flex-1 rounded-xl border border-slate-200 bg-white px-3 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!refineInput.trim()}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Update</span>
            </button>
          </form>
        </div>
      )}

      {/* Expandable Code Inspection for Text-to-Animation Mode */}
      {job.mode === 'text' && job.pythonCode && (
        <div className="border-t border-slate-100 pt-3">
          <button
            type="button"
            onClick={() => setShowCodePanel((prev) => !prev)}
            className="flex min-h-[40px] w-full items-center justify-between text-xs font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
          >
            <span className="inline-flex items-center gap-2">
              <Code2 className="w-4 h-4 text-slate-500" />
              <span>View Generated Manim Code</span>
            </span>
            {showCodePanel ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          {showCodePanel && (() => {
            const codeCheck = runExtendedStaticCheck(editedCode, { requireStudioContract: false });
            const hasDownloadBlockers = codeCheck.errors.length > 0;
            return (
              <div className="mt-3 space-y-3">
                <PythonCodeEditor
                  code={editedCode}
                  onChange={setEditedCode}
                  detectedScenes={editedScene ? [editedScene] : []}
                  selectedScene={editedScene}
                  onSelectScene={setEditedScene}
                  compact
                />
                {(codeCheck.errors.length > 0 || codeCheck.warnings.length > 0) && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs space-y-1.5">
                    <p className="font-semibold text-amber-950">
                      Static Check ({codeCheck.errors.length} error{codeCheck.errors.length === 1 ? '' : 's'}, {codeCheck.warnings.length} warning{codeCheck.warnings.length === 1 ? '' : 's'})
                    </p>
                    <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-amber-900">
                      {[...codeCheck.errors, ...codeCheck.warnings].slice(0, 4).map((iss, idx) => (
                        <li key={idx}>{iss.line ? `Line ${iss.line}: ` : ''}{iss.message}</li>
                      ))}
                    </ul>
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  {onRerenderEditedCode && (
                    <button
                      type="button"
                      disabled={isWorking || !editedCode.trim()}
                      onClick={() => onRerenderEditedCode(editedCode, editedScene)}
                      className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Re-render Edited Code</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const fixed = fixCodeWithGenerator(editedCode);
                      setEditedCode(fixed.code);
                    }}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-100 cursor-pointer"
                  >
                    <Wrench className="w-3.5 h-3.5" />
                    <span>Fix with Generator</span>
                  </button>
                  <button
                    type="button"
                    disabled={hasDownloadBlockers || !editedCode.trim()}
                    title={hasDownloadBlockers ? 'Run Fix with Generator before downloading' : 'Download Python script'}
                    onClick={() => {
                      const blob = new Blob([editedCode], { type: 'text/x-python;charset=utf-8' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `${(editedScene || 'mathmotion_scene').replace(/[^a-zA-Z0-9_-]/g, '_')}.py`;
                      document.body.appendChild(a);
                      a.click();
                      a.remove();
                      URL.revokeObjectURL(url);
                    }}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download .py</span>
                  </button>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* Expandable Real Manim Output Logs */}
      {(job.logs.length > 0 || job.renderLogs) && (() => {
        const rawText = (job.renderLogs || job.logs.join('\n')).trim();
        const parsedOut = parseRenderLog(rawText);
        return (
          <div className="border-t border-slate-100 pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowLogs((prev) => !prev)}
                className="flex min-h-[36px] flex-1 items-center justify-between text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <Terminal className="w-3.5 h-3.5" />
                  <span>
                    Manim Render Output ({parsedOut.summaryLines.length} summary / {parsedOut.totalRawLines} raw lines)
                  </span>
                </span>
                {showLogs ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  const blob = new Blob([rawText], { type: 'text/plain;charset=utf-8' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `${(job.sceneClassName || 'mathmotion_render').replace(/[^a-zA-Z0-9_-]/g, '_')}_log.txt`;
                  document.body.appendChild(a);
                  a.click();
                  a.remove();
                  URL.revokeObjectURL(url);
                }}
                className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                <Download className="w-3 h-3" />
                <span>Full Log</span>
              </button>
            </div>
            {showLogs && (
              <pre className="mt-2 max-h-64 overflow-auto rounded-lg border border-slate-200 bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-slate-300">
                {parsedOut.summaryLines.join('\n')}
              </pre>
            )}
          </div>
        );
      })()}
    </div>
  );
};

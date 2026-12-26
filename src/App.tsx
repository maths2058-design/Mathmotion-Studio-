import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  BookOpen,
  Camera,
  ChevronDown,
  ChevronUp,
  Clock,
  Code2,
  Film,
  FolderOpen,
  HardDrive,
  History,
  LayoutTemplate,
  ListOrdered,
  Loader2,
  Play,
  Presentation,
  RefreshCw,
  Save,
  Send,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  WifiOff,
} from 'lucide-react';
import { CreatorGallerySection, type CreatorTemplate } from './components/CreatorGallerySection';
import { DeviceStorageModal } from './components/DeviceStorageModal';
import { VoiceQueueModal } from './components/VoiceQueueModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { PythonCodeEditor } from './components/PythonCodeEditor';
import { type SceneSegmentItem } from './components/SceneEditorPanel';
import { StoryboardModal } from './components/StoryboardModal';
import { NotebookImportModal } from './components/NotebookImportModal';
import { RenderDoctorModal } from './components/RenderDoctorModal';
import {
  getAutoSaveToDevice,
  listDeviceFiles,
  saveVideoFromUrlToDevice,
  setAutoSaveToDevice as persistAutoSaveToDevice,
} from './lib/deviceStorage';
import { loadChapterTeacherNotes } from './components/NotebookDetailPanel';
import {
  VideoPreviewStage,
  type ActiveJobView,
  type AstWarningItem,
  type ChapterJobItemView,
  type ChapterMarkerView,
  type ScenePlanStep,
  type VideoResolution,
} from './components/VideoPreviewStage';
import {
  RecentProjectsSection,
  type RenderProjectRecord,
} from './components/RecentProjectsSection';
import { VibeCodingPanel } from './components/VibeCodingPanel';
import { VideoEditorWorkspace } from './components/editor/VideoEditorWorkspace';
import { SlidePresenterWorkspace } from './components/slides/SlidePresenterWorkspace';
import { LibraryScreen } from './components/library/LibraryScreen';
import { LibraryPickerModal } from './components/library/LibraryPickerModal';
import {
  PreRenderNameModal,
  SaveOrEditLibraryModal,
  SecretKeyWarningModal,
  type SaveMetadataFormValues,
} from './components/library/LibraryModals';
import { VersionHistoryDrawer } from './components/library/VersionHistoryDrawer';
import {
  addLibraryVersion,
  createLibraryItem,
  fetchLibraryItem,
  fetchLibraryList,
  LibraryApiError,
  restoreLibraryVersion,
} from './components/library/libraryApi';
import {
  formatCodeItemSeriesBadge,
  guessCodeTitleFromPython,
  maskSecretsInText,
  scanCodeForSecrets,
  type CodeItem,
  type CodeSourceType,
  type CodeVersion,
  type SecretScanMatch,
} from '../shared/codeLibraryTypes';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { downloadMp4 } from './utils/downloadVideo';
import {
  ARENA_MODEL_PRESETS,
  DEFAULT_AI_CODE_PROVIDER,
  DEFAULT_ARENA_MODEL,
  DEFAULT_QUALITY,
  DEFAULT_TTS_NUMBER_MODE,
  DEFAULT_VOICE_ENGINE,
  DEFAULT_VOICE_LIMIT_POLICY,
  DEFAULT_DAILY_VOICE_REQUEST_LIMIT,
  DEFAULT_VOICE_REQUEST_MODE,
  DEFAULT_VOICE_SPEED,
  DEFAULT_VOICE_STUDIO_MODEL,
  DEFAULT_VOICE_STUDIO_URL,
  DEFAULT_WATERMARK_SETTINGS,
  PDF_PALETTE_LIST,
  RENDER_QUALITY_PRESETS,
  STUDIO_COLOR_PALETTES,
  VOICE_ENGINE_OPTIONS,
  VOICE_LIMIT_POLICY_OPTIONS,
  VOICE_REQUEST_MODE_OPTIONS,
  VOICE_PERSONAS,
  VOICE_PERSONA_LIST,
  VOICE_SPEED_MAX,
  VOICE_SPEED_MIN,
  VOICE_SPEED_OPTIONS,
  VOICE_SPEED_PRESETS,
  VOICE_SPEED_STEP,
  VOICE_STUDIO_MODELS,
  estimateLessonRenderDuration,
  estimateRenderTime,
  estimateTtsCost,
  formatEstimateDuration,
  formatVoiceSpeed,
  getPaletteMode,
  normalizeAiCodeProvider,
  normalizeArenaModel,
  normalizeDailyVoiceRequestLimit,
  normalizePaletteId,
  normalizeRenderQuality,
  normalizeRenderReliabilityConfig,
  normalizeTtsNumberMode,
  normalizeVoiceEngine,
  normalizeVoiceLimitPolicy,
  normalizeVoiceRequestMode,
  normalizeVoicePersona,
  normalizeVoiceSpeed,
  normalizeVoiceStudioModel,
  normalizeVoiceStudioUrl,
  normalizeVoiceStudioVoice,
  normalizeWatermarkSettings,
  resolveVoiceoverSpeedWithMigration,
  type AiCodeProvider,
  type ArenaModelSpec,
  type PdfPaletteId,
  type RenderDoctorReport,
  type RenderFpsPreference,
  type RenderQualityPreset,
  type RenderReliabilityConfig,
  type StoryboardPlan,
  type TtsNumberMode,
  type VoiceEngineId,
  type VoiceLimitPolicy,
  type VoiceRequestMode,
  type VoicePersonaId,
  type WatermarkCorner,
  type WatermarkSettings,
} from '../shared/studioOptions';
import {
  NEPAL_CDC_TOPICS,
  EXAMPLE_PROMPTS,
  HOOK_LIBRARY,
  buildLongPrompt,
  type CurriculumClassLevel as ClassLevel,
  type CurriculumSubjectType as SubjectType,
  type PromptTier,
} from '../shared/defaultPrompts';
import {
  extractChaptersFromCode,
  fixCodeWithGenerator,
  runExtendedStaticCheck,
} from '../shared/manimStaticCheck';
import {
  ALL_PATTERN_IDS,
  NOTEBOOK_PATTERN_META,
  detectTopicPlaybook,
  estimateNotebookVideoDuration,
  type DetailReport,
  type NotebookDetailLevel,
  type NotebookPatternId,
  type NotebookSolutionPlan,
  type TeacherNote,
} from '../shared/notebookDetail';

const DEFAULT_PYTHON_SAMPLE = `from manim import *

class TriangleAngleSum(Scene):
    def construct(self):
        title = Text("Sum of Angles in a Triangle = 180°", font_size=36, color=BLUE)
        title.to_edge(UP)
        triangle = Polygon([-2.5, -1.5, 0], [2.5, -1.5, 0], [0.4, 1.5, 0], color=BLUE, stroke_width=4)
        formula = MathTex(r"\\alpha + \\beta + \\gamma = 180^\\circ", font_size=42, color=TEAL)
        formula.to_edge(DOWN, buff=0.7)

        self.play(Write(title))
        self.play(Create(triangle))
        self.play(Write(formula))
        self.wait(1.5)
`;

type CreationMode = 'text' | 'python' | 'slides' | 'editor' | 'library';

interface JobPollResponse {
  jobId: string;
  mode: 'text' | 'python';
  status: ActiveJobView['status'];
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
  qualityPreset?: RenderQualityPreset;
  astWarnings?: AstWarningItem[];
  fastPreview?: boolean;
  clarificationQuestion?: string;
  topicIdentified?: string;
  grade?: string;
  subject?: string;
  learningObjective?: string;
  scenePlan?: ScenePlanStep[];
  sceneClassName?: string;
  pythonCode?: string;
  videoUrl?: string;
  filename?: string;
  orientation?: '16:9' | '9:16';
  resolution?: VideoResolution;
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

const INITIAL_JOB: ActiveJobView = {
  mode: 'text',
  status: 'idle',
  statusLabel: 'Ready',
  logs: [],
  orientation: '16:9',
  resolution: RENDER_QUALITY_PRESETS[DEFAULT_QUALITY].resolution,
};

const RECENT_PROJECTS_STORAGE_KEY = 'mathmotion_recent_projects';
const ACTIVE_JOB_STORAGE_KEY = 'mathmotion_active_job';
const VOICE_SETTINGS_STORAGE_KEY = 'mathmotion_voice_settings';
const WATERMARK_SETTINGS_STORAGE_KEY = 'mathmotion_watermark_settings';
const AI_ENGINE_STORAGE_KEY = 'mathmotion_ai_engine_v1';

const DURATION_PRESETS = [
  { value: 15, label: '15 sec (Quick)' },
  { value: 30, label: '30 sec (Default)' },
  { value: 45, label: '45 sec' },
  { value: 60, label: '1 min (60s)' },
  { value: 90, label: '1.5 min (90s)' },
  { value: 120, label: '2 min' },
  { value: 180, label: '3 min' },
  { value: 300, label: '5 min' },
] as const;

function normalizeClientResolution(raw: unknown, fallback: VideoResolution = '480p'): VideoResolution {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (s === '360p' || s === '480p' || s === '720p' || s === '1080p' || s === '1440p' || s === '4k') {
    return s;
  }
  return fallback;
}

function formatDurationLabel(sec: number): string {
  const s = Math.max(15, Math.min(600, Math.round(sec)));
  if (s < 60) return `${s}s`;
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  if (rem === 0) return `${mins} min`;
  return `${mins}m ${rem}s`;
}

function loadCachedProjects(): RenderProjectRecord[] {
  try {
    const raw = window.localStorage.getItem(RECENT_PROJECTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((proj) => {
      if (!proj || typeof proj !== 'object') return proj;
      const p = proj as RenderProjectRecord;
      if (typeof p.voiceoverSpeed === 'number') {
        return {
          ...p,
          voiceoverSpeed: resolveVoiceoverSpeedWithMigration({
            savedSpeed: p.voiceoverSpeed,
            customSelected: p.voiceoverSpeedCustom,
            migratedVersion: p.voiceoverSpeedVersion,
          }),
        };
      }
      return p;
    });
  } catch {
    return [];
  }
}

function saveCachedProjects(list: RenderProjectRecord[]): void {
  try {
    window.localStorage.setItem(RECENT_PROJECTS_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota errors
  }
}

interface SavedVoiceSettings {
  voiceEngine: VoiceEngineId;
  voiceStudioUrl: string;
  voiceStudioModel: string;
  voiceStudioVoice: string;
  ttsNumberMode: TtsNumberMode;
  voiceLimitPolicy: VoiceLimitPolicy;
  voiceRequestMode: VoiceRequestMode;
  dailyVoiceLimit: number;
  voiceoverSpeed: number;
  voiceoverSpeedCustom: boolean;
  voiceoverSpeedVersion: number;
}

function loadSavedVoiceSettings(): SavedVoiceSettings {
  const defaults: SavedVoiceSettings = {
    voiceEngine: DEFAULT_VOICE_ENGINE,
    voiceStudioUrl: '',
    voiceStudioModel: DEFAULT_VOICE_STUDIO_MODEL,
    voiceStudioVoice: '',
    ttsNumberMode: DEFAULT_TTS_NUMBER_MODE,
    voiceLimitPolicy: DEFAULT_VOICE_LIMIT_POLICY,
    voiceRequestMode: DEFAULT_VOICE_REQUEST_MODE,
    dailyVoiceLimit: DEFAULT_DAILY_VOICE_REQUEST_LIMIT,
    voiceoverSpeed: DEFAULT_VOICE_SPEED,
    voiceoverSpeedCustom: false,
    voiceoverSpeedVersion: 2,
  };
  try {
    const raw = window.localStorage.getItem(VOICE_SETTINGS_STORAGE_KEY);
    if (!raw) {
      return defaults;
    }
    const parsed = JSON.parse(raw) as Partial<SavedVoiceSettings>;
    const resolvedSpeed = resolveVoiceoverSpeedWithMigration({
      savedSpeed: parsed.voiceoverSpeed,
      customSelected: Boolean(parsed.voiceoverSpeedCustom),
      migratedVersion: typeof parsed.voiceoverSpeedVersion === 'number' ? parsed.voiceoverSpeedVersion : undefined,
    });
    const migratedCustom =
      Boolean(parsed.voiceoverSpeedCustom) &&
      typeof parsed.voiceoverSpeed === 'number' &&
      !(Math.abs(normalizeVoiceSpeed(parsed.voiceoverSpeed) - 1.5) < 0.001 && !parsed.voiceoverSpeedCustom && parsed.voiceoverSpeedVersion !== 2);
    const result: SavedVoiceSettings = {
      voiceEngine: normalizeVoiceEngine(parsed.voiceEngine),
      voiceStudioUrl: typeof parsed.voiceStudioUrl === 'string' ? parsed.voiceStudioUrl : '',
      voiceStudioModel: normalizeVoiceStudioModel(parsed.voiceStudioModel),
      voiceStudioVoice: typeof parsed.voiceStudioVoice === 'string' ? normalizeVoiceStudioVoice(parsed.voiceStudioVoice) : '',
      ttsNumberMode: normalizeTtsNumberMode(parsed.ttsNumberMode),
      voiceLimitPolicy: normalizeVoiceLimitPolicy(parsed.voiceLimitPolicy),
      voiceRequestMode: normalizeVoiceRequestMode(parsed.voiceRequestMode),
      dailyVoiceLimit: normalizeDailyVoiceRequestLimit(parsed.dailyVoiceLimit),
      voiceoverSpeed: resolvedSpeed,
      voiceoverSpeedCustom: migratedCustom,
      voiceoverSpeedVersion: 2,
    };
    if (
      typeof parsed.voiceoverSpeed === 'number' &&
      Math.abs(parsed.voiceoverSpeed - 1.5) < 0.001 &&
      !parsed.voiceoverSpeedCustom &&
      parsed.voiceoverSpeedVersion !== 2
    ) {
      window.localStorage.setItem(VOICE_SETTINGS_STORAGE_KEY, JSON.stringify(result));
    }
    return result;
  } catch {
    return defaults;
  }
}

function loadSavedWatermarkSettings(): WatermarkSettings {
  try {
    const raw = window.localStorage.getItem(WATERMARK_SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_WATERMARK_SETTINGS };
    return normalizeWatermarkSettings(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_WATERMARK_SETTINGS };
  }
}

function loadSavedAiEngineSettings(): { aiProvider: AiCodeProvider; arenaModel: string } {
  try {
    const raw = window.localStorage.getItem(AI_ENGINE_STORAGE_KEY);
    if (!raw) return { aiProvider: DEFAULT_AI_CODE_PROVIDER, arenaModel: DEFAULT_ARENA_MODEL };
    const parsed = JSON.parse(raw) as { aiProvider?: unknown; arenaModel?: unknown };
    return {
      aiProvider: normalizeAiCodeProvider(parsed.aiProvider),
      arenaModel: normalizeArenaModel(parsed.arenaModel),
    };
  } catch {
    return { aiProvider: DEFAULT_AI_CODE_PROVIDER, arenaModel: DEFAULT_ARENA_MODEL };
  }
}

function persistActiveJobMeta(meta: {
  jobId: string;
  mode: 'text' | 'python';
  orientation: '16:9' | '9:16';
  resolution: VideoResolution;
} | null): void {
  try {
    if (!meta) {
      window.sessionStorage.removeItem(ACTIVE_JOB_STORAGE_KEY);
    } else {
      window.sessionStorage.setItem(ACTIVE_JOB_STORAGE_KEY, JSON.stringify(meta));
    }
  } catch {
    // Ignore sessionStorage restrictions
  }
}

interface ApiJsonResult<T> {
  ok: boolean;
  status: number;
  data: T | null;
  error?: string;
  isHtmlFallback?: boolean;
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

async function parseJsonOrDetectHtml<T>(resp: Response): Promise<{
  data: T | null;
  isHtml: boolean;
}> {
  const contentType = (resp.headers.get('content-type') || '').toLowerCase();
  const raw = await resp.text();
  const trimmed = raw.trim();
  const looksLikeHtml =
    contentType.includes('text/html') ||
    trimmed.startsWith('<!doctype') ||
    trimmed.startsWith('<!DOCTYPE') ||
    trimmed.startsWith('<html');

  if (!trimmed) {
    return { data: null, isHtml: looksLikeHtml };
  }
  try {
    return { data: JSON.parse(trimmed) as T, isHtml: false };
  } catch {
    return { data: null, isHtml: looksLikeHtml || !contentType.includes('application/json') };
  }
}

async function waitForBackendReady(maxWaitMs = 5000): Promise<boolean> {
  const deadline = Date.now() + maxWaitMs;
  while (Date.now() < deadline) {
    try {
      const ping = await fetch('/api/health', { cache: 'no-store' });
      const { data, isHtml } = await parseJsonOrDetectHtml<{ ok?: boolean }>(ping);
      if (ping.ok && !isHtml && data?.ok) {
        return true;
      }
    } catch {
      // Server still starting up
    }
    await waitMs(1000);
  }
  return false;
}

async function fetchApiJson<T>(
  url: string,
  init?: RequestInit,
  options?: {
    retryOnWakeup?: boolean;
    maxRetries?: number;
    onWaiting?: (attempt: number) => void;
  }
): Promise<ApiJsonResult<T>> {
  const maxRetries = options?.retryOnWakeup ? (options.maxRetries ?? 3) : 0;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const resp = await fetch(url, init);
    const { data, isHtml } = await parseJsonOrDetectHtml<T>(resp);
    const isTransientProxy =
      isHtml || resp.status === 502 || resp.status === 503 || resp.status === 504;

    if (!isTransientProxy) {
      return {
        ok: resp.ok,
        status: resp.status,
        data,
      };
    }

    if (attempt < maxRetries && navigator.onLine) {
      options?.onWaiting?.(attempt + 1);
      await waitForBackendReady(4500);
      await waitMs(350 * (attempt + 1));
      continue;
    }

    return {
      ok: false,
      status: resp.status,
      data: null,
      isHtmlFallback: true,
      error: resp.redirected
        ? 'Preview session was interrupted and returned a login/loading page. Please refresh the page once and try again.'
        : 'The render server was starting up and returned a loading page instead of an API response. Please wait a few seconds and try again, or refresh the page.',
    };
  }

  return {
    ok: false,
    status: 503,
    data: null,
    isHtmlFallback: true,
    error: 'The render server is waking up. Please try again in a few seconds.',
  };
}

export default function App() {
  const isOnline = useOnlineStatus();
  const [deviceStorageOpen, setDeviceStorageOpen] = useState(false);
  const [deviceFileCount, setDeviceFileCount] = useState(0);
  const [deviceRefreshKey, setDeviceRefreshKey] = useState(0);
  const [autoSaveDevice, setAutoSaveDevice] = useState<boolean>(() => getAutoSaveToDevice());
  const [savedVideoUrls, setSavedVideoUrls] = useState<Record<string, boolean>>({});
  const autoSavedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    void listDeviceFiles()
      .then((list) => setDeviceFileCount(list.length))
      .catch(() => {});
  }, []);

  // Curriculum & Creation Mode
  const [mode, setMode] = useState<CreationMode>('text');
  const [editorProjectId, setEditorProjectId] = useState<string | null>(null);
  const [classLevel, setClassLevel] = useState<ClassLevel>('Class 9');
  const [subject, setSubject] = useState<SubjectType>('Compulsory Mathematics');
  const [selectedTopicId, setSelectedTopicId] = useState<string>('');

  // Mode A: Text-to-Animation State
  const [prompt, setPrompt] = useState<string>('');
  const [clarificationQuestion, setClarificationQuestion] = useState<string | null>(null);
  const [clarificationReply, setClarificationReply] = useState<string>('');

  // Render Settings (Quick check default so users never wait on a slow full render first)
  const [showSettings, setShowSettings] = useState<boolean>(false);
  const [durationSec, setDurationSec] = useState<number>(30);
  const [isCustomDuration, setIsCustomDuration] = useState<boolean>(false);
  const [customMinutesInput, setCustomMinutesInput] = useState<string>('2');
  const [qualityPreset, setQualityPreset] = useState<RenderQualityPreset>(DEFAULT_QUALITY);
  const [resolution, setResolution] = useState<VideoResolution>(
    RENDER_QUALITY_PRESETS[DEFAULT_QUALITY].resolution
  );
  const [renderFps, setRenderFps] = useState<RenderFpsPreference>('auto');
  const [fastPreview, setFastPreview] = useState<boolean>(
    RENDER_QUALITY_PRESETS[DEFAULT_QUALITY].fastPreview
  );
  const [forceSingleJob, setForceSingleJob] = useState<boolean>(false);
  const [retryingChapterId, setRetryingChapterId] = useState<string | null>(null);
  const userPickedQualityRef = useRef<boolean>(false);
  const [orientation, setOrientation] = useState<'16:9' | '9:16'>('16:9');
  const [complexity, setComplexity] = useState<'Simple educational' | 'Detailed step-by-step'>(
    'Simple educational'
  );
  const [backgroundColor, setBackgroundColor] = useState<'dark' | 'white'>('white');
  const [colorPalette, setColorPalette] = useState<PdfPaletteId>('classic_white');
  const [textScale, setTextScale] = useState<number>(1.0);
  const [objectScale, setObjectScale] = useState<number>(1.0);
  const [language, setLanguage] = useState<string>('English');
  const [voiceoverEnabled, setVoiceoverEnabled] = useState<boolean>(false);
  const [voiceoverLanguage, setVoiceoverLanguage] = useState<'English' | 'Nepali'>('English');
  const [voiceoverVoice, setVoiceoverVoice] = useState<VoicePersonaId>('rohan_male');
  const initialVoiceSettings = useMemo(() => loadSavedVoiceSettings(), []);
  const [voiceoverSpeed, setVoiceoverSpeed] = useState<number>(initialVoiceSettings.voiceoverSpeed);
  const [voiceoverSpeedCustom, setVoiceoverSpeedCustom] = useState<boolean>(initialVoiceSettings.voiceoverSpeedCustom);
  const handleSelectVoiceoverSpeed = useCallback((rawSpeed: number | string) => {
    setVoiceoverSpeed(normalizeVoiceSpeed(rawSpeed));
    setVoiceoverSpeedCustom(true);
  }, []);
  const [voiceEngine, setVoiceEngine] = useState<VoiceEngineId>(initialVoiceSettings.voiceEngine);
  const [voiceStudioUrl, setVoiceStudioUrl] = useState<string>(initialVoiceSettings.voiceStudioUrl);
  const [voiceStudioModel, setVoiceStudioModel] = useState<string>(initialVoiceSettings.voiceStudioModel);
  const [voiceStudioVoice, setVoiceStudioVoice] = useState<string>(initialVoiceSettings.voiceStudioVoice);
  const [ttsNumberMode, setTtsNumberMode] = useState<TtsNumberMode>(initialVoiceSettings.ttsNumberMode);
  const [voiceLimitPolicy, setVoiceLimitPolicy] = useState<VoiceLimitPolicy>(initialVoiceSettings.voiceLimitPolicy);
  const [voiceRequestMode, setVoiceRequestMode] = useState<VoiceRequestMode>(initialVoiceSettings.voiceRequestMode);
  const [dailyVoiceLimit, setDailyVoiceLimit] = useState<number>(initialVoiceSettings.dailyVoiceLimit);
  const [voiceUsageToday, setVoiceUsageToday] = useState<{
    usedRequests: number;
    dailyLimit: number;
    remainingToday: number;
    dateKey?: string;
    nextResetNepalTime?: string;
  } | null>(null);
  const [voiceRequestPreview, setVoiceRequestPreview] = useState<{
    requestCount: number;
    uncachedRequestCount: number;
    charCount: number;
    enoughQuota: boolean;
    message: string;
    usedToday: number;
    dailyLimit: number;
    remainingToday: number;
  } | null>(null);
  const [voiceRequestPreviewBusy, setVoiceRequestPreviewBusy] = useState<boolean>(false);
  const [voiceQueueOpen, setVoiceQueueOpen] = useState<boolean>(false);
  const [preciseSync, setPreciseSync] = useState<boolean>(false);
  const [testingNumberVoice, setTestingNumberVoice] = useState<boolean>(false);
  const [watermark, setWatermark] = useState<WatermarkSettings>(() => loadSavedWatermarkSettings());
  const initialAiEngine = useMemo(() => loadSavedAiEngineSettings(), []);
  const [aiProvider, setAiProvider] = useState<AiCodeProvider>(initialAiEngine.aiProvider);
  const [arenaModel, setArenaModel] = useState<string>(initialAiEngine.arenaModel);
  const [arenaModels, setArenaModels] = useState<ArenaModelSpec[]>(ARENA_MODEL_PRESETS);
  const [arenaConfigured, setArenaConfigured] = useState<boolean>(false);
  const [topicSearchQuery, setTopicSearchQuery] = useState<string>('');
  const [hookIndex, setHookIndex] = useState<number>(0);
  const [activePresetTopicId, setActivePresetTopicId] = useState<string>('');
  const [voiceStudioStatus, setVoiceStudioStatus] = useState<{
    available: boolean;
    configured: boolean;
    baseUrl: string;
    statusLabel: string;
    voices: Array<{ id: string; name: string; engine?: string; language?: string; gender?: string }>;
    models: string[];
    loading: boolean;
    error?: string;
  }>({
    available: false,
    configured: false,
    baseUrl: DEFAULT_VOICE_STUDIO_URL,
    statusLabel: 'Not checked yet',
    voices: [],
    models: VOICE_STUDIO_MODELS.map((m) => m.id),
    loading: false,
  });
  const [includeBrandingOutro, setIncludeBrandingOutro] = useState<boolean>(true);
  const [narrateBrandingOutro, setNarrateBrandingOutro] = useState<boolean>(true);
  const [includeHookIntro, setIncludeHookIntro] = useState<boolean>(true);

  // Voice Preview & Pre-Animation Storyboard Modal State
  const [previewingVoice, setPreviewingVoice] = useState<boolean>(false);
  const [voicePreviewError, setVoicePreviewError] = useState<string | null>(null);
  const [doctorOpen, setDoctorOpen] = useState<boolean>(false);
  const [doctorReport, setDoctorReport] = useState<RenderDoctorReport | null>(null);
  const [doctorLoading, setDoctorLoading] = useState<boolean>(false);
  const [doctorError, setDoctorError] = useState<string | null>(null);
  const [reliabilityConfig, setReliabilityConfig] = useState<RenderReliabilityConfig>(() =>
    normalizeRenderReliabilityConfig()
  );
  const [savingConfig, setSavingConfig] = useState<boolean>(false);
  const [voicePreviewNote, setVoicePreviewNote] = useState<string | null>(null);
  const audioPreviewRef = useRef<HTMLAudioElement | null>(null);
  const voicePreviewUrlRef = useRef<string | null>(null);
  const [storyboardOpen, setStoryboardOpen] = useState<boolean>(false);
  const [storyboardLoading, setStoryboardLoading] = useState<boolean>(false);
  const [storyboardPlan, setStoryboardPlan] = useState<StoryboardPlan | null>(null);
  const [storyboardError, setStoryboardError] = useState<string | null>(null);

  // Notebook Detail Engine State
  const [detailLevel, setDetailLevel] = useState<NotebookDetailLevel>('notebook');
  const [enabledPatterns, setEnabledPatterns] = useState<NotebookPatternId[]>(ALL_PATTERN_IDS);
  const [showPatternToggles, setShowPatternToggles] = useState<boolean>(false);
  const [notebookImportOpen, setNotebookImportOpen] = useState<boolean>(false);
  const [teacherNotes, setTeacherNotes] = useState<TeacherNote[]>([]);

  // Prompt Tier & Animo Prompt Enhancer State
  const [promptTierFilter, setPromptTierFilter] = useState<'all' | PromptTier>('advanced');
  const [suggestingAnimoPrompt, setSuggestingAnimoPrompt] = useState<boolean>(false);
  const [animoPromptResult, setAnimoPromptResult] = useState<{
    assessment: string;
    enhancedPrompt: string;
    alternativeLabel: string;
    alternativePrompt: string;
  } | null>(null);
  const [animoPromptError, setAnimoPromptError] = useState<string | null>(null);

  // Mode B: Python Code Mode State
  const [pythonCode, setPythonCode] = useState<string>(DEFAULT_PYTHON_SAMPLE);
  const [detectedScenes, setDetectedScenes] = useState<string[]>(['TriangleAngleSum']);
  const [selectedScene, setSelectedScene] = useState<string>('TriangleAngleSum');
  const [syntaxError, setSyntaxError] = useState<string | undefined>(undefined);
  const [autoCorrectPython, setAutoCorrectPython] = useState<boolean>(true);
  const [autoFixingCode, setAutoFixingCode] = useState<boolean>(false);
  const [autoFixMessage, setAutoFixMessage] = useState<string | null>(null);
  const [autoFixIsError, setAutoFixIsError] = useState<boolean>(false);
  const [embeddedNarrationInfo, setEmbeddedNarrationInfo] = useState<{
    count: number;
    preview?: string;
  } | null>(null);
  const [pythonSlideInfo, setPythonSlideInfo] = useState<{
    isSlideDeck: boolean;
    slideCount: number;
    slideClassNames: string[];
  } | null>(null);
  const [activeSlideDeckId, setActiveSlideDeckId] = useState<string | null>(null);
  const [slideDeckRefreshSignal, setSlideDeckRefreshSignal] = useState<number>(0);
  const userToggledVoiceoverRef = useRef<boolean>(false);
  const prevHasEmbeddedNarrationRef = useRef<boolean>(false);

  // AI Code Edit, Math Audit & Visual Alternatives State
  const [aiCodeInstruction, setAiCodeInstruction] = useState<string>('');
  const [runningAiCodeEdit, setRunningAiCodeEdit] = useState<boolean>(false);
  const [aiCodeAnalysis, setAiCodeAnalysis] = useState<{
    relevanceStatus: 'aligned' | 'partial_drift' | 'unrelated_or_broken';
    relevanceSummary: string;
    issuesDetected: string[];
    mathAudit?: {
      status: 'sound' | 'minor_ambiguity' | 'math_error';
      summary: string;
      findings: string[];
    };
    visualAlternatives?: Array<{
      title: string;
      creatorStyle: string;
      description: string;
      aiEditInstruction: string;
    }>;
    editedCode: string;
    sceneClassName: string;
    editSummary: string;
    shouldSuggestAnimoPrompt: boolean;
    animoPromptSuggestion: string;
    promptRationale: string;
  } | null>(null);
  const [aiCodeError, setAiCodeError] = useState<string | null>(null);

  // Active Render Job, Export Quality & Scene Editor State
  const [activeJob, setActiveJob] = useState<ActiveJobView>(INITIAL_JOB);

  // Auto-save finished renders to Android / browser on-device storage vault
  useEffect(() => {
    if (!autoSaveDevice || activeJob.status !== 'completed' || !activeJob.videoUrl) return;
    const url = activeJob.videoUrl;
    if (autoSavedRef.current.has(url) || savedVideoUrls[url]) return;
    autoSavedRef.current.add(url);
    const id = `vid_${activeJob.jobId || Date.now().toString(36)}`;
    void saveVideoFromUrlToDevice({
      id,
      title: activeJob.topicIdentified || activeJob.sceneClassName || 'MathMotion Animation',
      videoUrl: url,
      filename: activeJob.filename || `${activeJob.sceneClassName || 'mathmotion'}.mp4`,
      resolution: activeJob.resolution,
      fps: activeJob.fps,
      orientation: activeJob.orientation,
      pythonCode: activeJob.pythonCode,
    })
      .then(async () => {
        setSavedVideoUrls((prev) => ({ ...prev, [url]: true }));
        setDeviceRefreshKey((k) => k + 1);
        const list = await listDeviceFiles().catch(() => []);
        setDeviceFileCount(list.length);
      })
      .catch(() => {
        autoSavedRef.current.delete(url);
      });
  }, [
    autoSaveDevice,
    activeJob.status,
    activeJob.videoUrl,
    activeJob.jobId,
    activeJob.topicIdentified,
    activeJob.sceneClassName,
    activeJob.filename,
    activeJob.resolution,
    activeJob.fps,
    activeJob.orientation,
    activeJob.pythonCode,
    savedVideoUrls,
  ]);
  const [exportingQuality, setExportingQuality] = useState<'720p' | '1080p' | '1440p' | '4k' | null>(null);
  const [exportingFps, setExportingFps] = useState<30 | 60>(30);
  const [exportProgressLabel, setExportProgressLabel] = useState<string | null>(null);
  const [readyExport, setReadyExport] = useState<{
    resolution: string;
    fps?: number;
    videoUrl: string;
    filename: string;
  } | null>(null);
  const [codeHistory, setCodeHistory] = useState<string[]>([]);
  const [pythonAstWarnings, setPythonAstWarnings] = useState<AstWarningItem[]>([]);
  const [autoFixRerendering, setAutoFixRerendering] = useState<boolean>(false);
  const autoFixAttemptsRef = useRef<number>(0);
  const [applyingGlobalSpeed, setApplyingGlobalSpeed] = useState<boolean>(false);
  const [applyingSceneEdit, setApplyingSceneEdit] = useState<boolean>(false);
  const [suggestingFix, setSuggestingFix] = useState<boolean>(false);
  const [fixSuggestion, setFixSuggestion] = useState<{
    explanation: string;
    suggestedCode: string;
    sceneClassName: string;
  } | null>(null);

  // Recent Projects & Backend Engine Health
  const [projects, setProjects] = useState<RenderProjectRecord[]>(() => loadCachedProjects());
  const [engineWarning, setEngineWarning] = useState<string | null>(null);
  const [engineInstalling, setEngineInstalling] = useState<boolean>(false);

  // Code Library & Version History State
  const [activeLibraryItem, setActiveLibraryItem] = useState<CodeItem | null>(null);
  const [activeLibraryParentId, setActiveLibraryParentId] = useState<string | null>(null);
  const [unlinkedCodeImported, setUnlinkedCodeImported] = useState<boolean>(false);
  const unlinkedImportSourceRef = useRef<CodeSourceType>('pasted');
  const unlinkedImportFilenameRef = useRef<string | undefined>(undefined);
  const lastSyncedLibraryCodeRef = useRef<string>('');
  const [autoSaveBadge, setAutoSaveBadge] = useState<string | null>(null);
  const [libraryPickerState, setLibraryPickerState] = useState<{
    open: boolean;
    initialTab: 'all' | 'templates';
  }>({ open: false, initialTab: 'all' });
  const [libraryHistoryItemId, setLibraryHistoryItemId] = useState<string | null>(null);
  const [saveLibraryModal, setSaveLibraryModal] = useState<{
    open: boolean;
    forceTemplate: boolean;
    busy: boolean;
    error: string | null;
  }>({ open: false, forceTemplate: false, busy: false, error: null });
  const [preRenderNameState, setPreRenderNameState] = useState<{
    open: boolean;
    suggestedName: string;
    actionLabel: string;
    pendingAction: ((createdItem: CodeItem) => void) | null;
  }>({ open: false, suggestedName: '', actionLabel: 'Render', pendingAction: null });
  const [secretWarningState, setSecretWarningState] = useState<{
    open: boolean;
    matches: SecretScanMatch[];
    onMaskAndSave: (() => void) | null;
  }>({ open: false, matches: [], onMaskAndSave: null });

  const pollTimerRef = useRef<number | null>(null);
  const pollOnceRef = useRef<(() => Promise<void>) | null>(null);
  const lastValidPythonCodeRef = useRef<string>(DEFAULT_PYTHON_SAMPLE);

  const pushPythonHistory = useCallback((snapshot: string) => {
    if (!snapshot || !snapshot.trim()) return;
    setCodeHistory((prev) => {
      if (prev.length > 0 && prev[prev.length - 1] === snapshot) return prev;
      return [...prev.slice(-24), snapshot];
    });
  }, []);

  const filteredTopics = useMemo(
    () =>
      NEPAL_CDC_TOPICS.filter(
        (t) => t.classLevel === classLevel && t.subject === subject
      ),
    [classLevel, subject]
  );

  const selectedTopicObj = useMemo(
    () => filteredTopics.find((t) => t.id === selectedTopicId),
    [filteredTopics, selectedTopicId]
  );

  const healthLoopActiveRef = useRef<boolean>(false);
  const healthAbortRef = useRef<AbortController | null>(null);

  const checkHealth = useCallback(async (waitMode = false): Promise<boolean> => {
    try {
      healthAbortRef.current?.abort();
      const controller = new AbortController();
      healthAbortRef.current = controller;
      const resp = await fetch(waitMode ? '/api/health?wait=1' : '/api/health', {
        signal: controller.signal,
        cache: 'no-store',
      });
      const { data, isHtml } = await parseJsonOrDetectHtml<{
        available?: boolean;
        installing?: boolean;
        latexAvailable?: boolean;
        details?: string;
      }>(resp);
      if (isHtml) {
        setEngineInstalling(true);
        setEngineWarning('Waking up the MathMotion rendering server…');
        await waitMs(1500);
        return true;
      }
      if (!resp.ok || !data) {
        setEngineInstalling(false);
        setEngineWarning('Render server returned an unexpected error.');
        return false;
      }
      if (data.available === false) {
        const isSetupError = Boolean(data.details && /failed/i.test(data.details));
        const stillInstalling = Boolean(data.installing) && !isSetupError;
        setEngineInstalling(stillInstalling);
        setEngineWarning(
          data.details ||
            (data.installing
              ? 'Preparing the Manim animation engine on the server (~30–60 seconds on a fresh start). No action needed—this disappears automatically once ready.'
              : 'Manim rendering engine is currently unavailable on the server.')
        );
        return Boolean(data.installing);
      } else {
        setEngineInstalling(false);
        setEngineWarning(null);
        return false;
      }
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return false;
      }
      if (navigator.onLine) {
        setEngineInstalling(false);
        setEngineWarning('Cannot reach the MathMotion rendering server right now.');
      }
      return false;
    }
  }, []);

  const fetchProjects = useCallback(async () => {
    try {
      const resp = await fetch('/api/projects', { cache: 'no-store' });
      if (resp.ok) {
        const { data, isHtml } = await parseJsonOrDetectHtml<{ projects: RenderProjectRecord[] }>(resp);
        if (!isHtml && data) {
          const next = data.projects || [];
          setProjects(next);
          saveCachedProjects(next);
        }
      }
    } catch {
      // Retain cached projects when offline
    }
  }, []);

  const openProjectInEditor = useCallback(
    (preferredProjectId?: string) => {
      let targetId = preferredProjectId || null;
      if (!targetId && activeJob.videoUrl) {
        const matched = projects.find((p) => p.videoUrl === activeJob.videoUrl || p.id === activeJob.jobId);
        if (matched) targetId = matched.id;
      }
      if (!targetId && projects.length > 0) {
        targetId = projects[0].id;
      }
      if (targetId) {
        setEditorProjectId(targetId);
      }
      setMode('editor');
      void fetchProjects();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [activeJob.jobId, activeJob.videoUrl, fetchProjects, projects]
  );

  const resolvedVoiceStudioUrl = useMemo(
    () => (voiceStudioUrl.trim() ? normalizeVoiceStudioUrl(voiceStudioUrl) : undefined),
    [voiceStudioUrl]
  );

  const voiceStudioUrlInvalid = useMemo(
    () => voiceStudioUrl.trim().length > 0 && !resolvedVoiceStudioUrl,
    [voiceStudioUrl, resolvedVoiceStudioUrl]
  );

  useEffect(() => {
    try {
      window.localStorage.setItem(
        VOICE_SETTINGS_STORAGE_KEY,
        JSON.stringify({
          voiceEngine,
          voiceStudioUrl,
          voiceStudioModel,
          voiceStudioVoice,
          ttsNumberMode,
          voiceLimitPolicy,
          voiceRequestMode,
          dailyVoiceLimit,
          voiceoverSpeed,
          voiceoverSpeedCustom,
          voiceoverSpeedVersion: 2,
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [voiceEngine, voiceStudioUrl, voiceStudioModel, voiceStudioVoice, ttsNumberMode, voiceLimitPolicy, voiceRequestMode, dailyVoiceLimit, voiceoverSpeed, voiceoverSpeedCustom]);

  const refreshVoiceUsage = useCallback(async () => {
    try {
      const res = await fetch(`/api/voice/usage?dailyLimit=${encodeURIComponent(String(dailyVoiceLimit))}`);
      if (!res.ok) return;
      const data = await res.json();
      setVoiceUsageToday(data);
    } catch {
      // non-fatal
    }
  }, [dailyVoiceLimit]);

  useEffect(() => {
    void refreshVoiceUsage();
  }, [refreshVoiceUsage]);

  const handlePreviewVoiceRequests = useCallback(async () => {
    setVoiceRequestPreviewBusy(true);
    try {
      const codeForPreview = mode === 'python' ? pythonCode : activeJob.pythonCode || '';
      const payload = codeForPreview.trim()
        ? {
            code: codeForPreview,
            sceneName: selectedScene || activeJob.sceneClassName || '',
            voiceRequestMode,
            dailyVoiceLimit,
            voiceoverVoice,
            voiceoverLanguage,
            voiceoverSpeed,
            voiceEngine,
            ttsNumberMode,
          }
        : {
            script: prompt,
            voiceRequestMode,
            dailyVoiceLimit,
            voiceoverVoice,
            voiceoverLanguage,
            voiceoverSpeed,
            voiceEngine,
            ttsNumberMode,
          };
      const res = await fetch('/api/voice/preview-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) return;
      const data = await res.json();
      setVoiceRequestPreview(data);
      setVoiceUsageToday({
        usedRequests: data.usedToday,
        dailyLimit: data.dailyLimit,
        remainingToday: data.remainingToday,
        dateKey: data.dateKey,
        nextResetNepalTime: data.nextResetNepalTime,
      });
    } catch {
      // ignore transient error
    } finally {
      setVoiceRequestPreviewBusy(false);
    }
  }, [mode, pythonCode, activeJob.pythonCode, activeJob.sceneClassName, selectedScene, prompt, voiceRequestMode, dailyVoiceLimit, voiceoverVoice, voiceoverLanguage, voiceoverSpeed, voiceEngine, ttsNumberMode]);

  useEffect(() => {
    try {
      window.localStorage.setItem(WATERMARK_SETTINGS_STORAGE_KEY, JSON.stringify(watermark));
    } catch {
      // Ignore storage quota errors
    }
  }, [watermark]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        AI_ENGINE_STORAGE_KEY,
        JSON.stringify({ aiProvider, arenaModel })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [aiProvider, arenaModel]);

  const fetchAiProviders = useCallback(async (refresh = false) => {
    try {
      const qs = refresh ? '?refresh=1' : '';
      const res = await fetchApiJson<{
        arenaConfigured?: boolean;
        arenaModels?: ArenaModelSpec[];
      }>(`/api/ai/providers${qs}`);
      if (res.ok && res.data) {
        setArenaConfigured(Boolean(res.data.arenaConfigured));
        if (Array.isArray(res.data.arenaModels) && res.data.arenaModels.length > 0) {
          setArenaModels(res.data.arenaModels);
        }
      }
    } catch {
      // Keep default Arena presets offline
    }
  }, []);

  const fetchVoiceProviders = useCallback(
    async (urlOverride?: string, refresh = false) => {
      const targetUrl = (urlOverride ?? voiceStudioUrl).trim();
      setVoiceStudioStatus((prev) => ({ ...prev, loading: true, error: undefined }));
      try {
        const qs = new URLSearchParams();
        if (targetUrl) qs.set('voiceStudioUrl', targetUrl);
        if (refresh) qs.set('refresh', '1');
        const res = await fetchApiJson<{
          voiceStudio?: {
            available?: boolean;
            configured?: boolean;
            baseUrl?: string;
            statusLabel?: string;
            voices?: Array<{ id: string; name: string; engine?: string; language?: string; gender?: string }>;
            models?: string[];
            defaultModel?: string;
            error?: string;
          };
        }>(`/api/voiceover/providers?${qs.toString()}`);
        const vs = res.data?.voiceStudio;
        if (!res.ok || !vs) {
          setVoiceStudioStatus((prev) => ({
            ...prev,
            available: false,
            loading: false,
            statusLabel: 'Could not query VoiceStudio providers',
            error: res.error,
          }));
          return;
        }
        setVoiceStudioStatus({
          available: Boolean(vs.available),
          configured: Boolean(vs.configured),
          baseUrl: vs.baseUrl || DEFAULT_VOICE_STUDIO_URL,
          statusLabel: vs.statusLabel || (vs.available ? 'VoiceStudio Connected' : 'VoiceStudio Offline'),
          voices: Array.isArray(vs.voices) ? vs.voices : [],
          models:
            Array.isArray(vs.models) && vs.models.length > 0
              ? vs.models
              : VOICE_STUDIO_MODELS.map((m) => m.id),
          loading: false,
          error: vs.error,
        });
      } catch {
        setVoiceStudioStatus((prev) => ({
          ...prev,
          available: false,
          loading: false,
          statusLabel: 'VoiceStudio probe failed',
        }));
      }
    },
    [voiceStudioUrl]
  );

  const selectQualityPreset = useCallback((nextPreset: RenderQualityPreset) => {
    const norm = normalizeRenderQuality(nextPreset);
    const spec = RENDER_QUALITY_PRESETS[norm];
    userPickedQualityRef.current = true;
    setQualityPreset(norm);
    setResolution(spec.resolution);
    setFastPreview(spec.fastPreview);
    if (!userToggledVoiceoverRef.current) {
      setVoiceoverEnabled(spec.voiceoverDefault);
    }
  }, []);

  const fetchReliabilityConfig = useCallback(async () => {
    try {
      const res = await fetchApiJson<{ config?: RenderReliabilityConfig }>('/api/config');
      if (res.ok && res.data?.config) {
        const cfg = normalizeRenderReliabilityConfig(res.data.config);
        setReliabilityConfig(cfg);
        if (!userPickedQualityRef.current) {
          const defSpec = RENDER_QUALITY_PRESETS[cfg.DEFAULT_QUALITY];
          setQualityPreset(cfg.DEFAULT_QUALITY);
          setResolution(defSpec.resolution);
          setFastPreview(defSpec.fastPreview);
        }
      }
    } catch {
      // Keep default config offline
    }
  }, []);

  const runRenderDoctorCheck = useCallback(
    async (force = false) => {
      if (!force && doctorReport) return;
      setDoctorLoading(true);
      setDoctorError(null);
      try {
        const qs = new URLSearchParams();
        if (force) qs.set('refresh', '1');
        qs.set('voiceEngine', voiceEngine);
        qs.set('policy', voiceLimitPolicy);
        if (resolvedVoiceStudioUrl) qs.set('voiceStudioUrl', resolvedVoiceStudioUrl);
        const res = await fetchApiJson<RenderDoctorReport>(`/api/render/doctor?${qs.toString()}`);
        if (res.ok && res.data) {
          setDoctorReport(res.data);
        } else {
          setDoctorError(res.error || 'Failed to run Render Doctor check.');
        }
      } catch {
        setDoctorError('Could not contact Render Doctor endpoint.');
      } finally {
        setDoctorLoading(false);
      }
    },
    [doctorReport, voiceEngine, voiceLimitPolicy, resolvedVoiceStudioUrl]
  );

  const openRenderDoctor = useCallback(
    (force = false) => {
      setDoctorOpen(true);
      void runRenderDoctorCheck(force);
    },
    [runRenderDoctorCheck]
  );

  const saveReliabilityConfig = useCallback(async (next: RenderReliabilityConfig) => {
    setSavingConfig(true);
    try {
      const res = await fetchApiJson<{ config?: RenderReliabilityConfig }>('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(next),
      });
      if (res.ok && res.data?.config) {
        setReliabilityConfig(normalizeRenderReliabilityConfig(res.data.config));
      } else {
        setReliabilityConfig(normalizeRenderReliabilityConfig(next));
      }
    } finally {
      setSavingConfig(false);
    }
  }, []);

  useEffect(() => {
    void fetchProjects();
    if (isOnline) {
      void fetchLibraryList({ sort: 'recent' }).catch(() => {});
      void fetchVoiceProviders();
      void fetchAiProviders();
      void fetchReliabilityConfig();
    }
    let cancelled = false;
    const runHealthMonitor = async () => {
      if (!isOnline || healthLoopActiveRef.current) return;
      healthLoopActiveRef.current = true;
      try {
        let shouldWait = await checkHealth(false);
        while (!cancelled && shouldWait && navigator.onLine) {
          shouldWait = await checkHealth(true);
        }
      } finally {
        healthLoopActiveRef.current = false;
      }
    };
    if (isOnline) {
      void runHealthMonitor();
    }
    return () => {
      cancelled = true;
      healthAbortRef.current?.abort();
      if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
    };
  }, [fetchProjects, fetchVoiceProviders, fetchReliabilityConfig, checkHealth, isOnline]);

  // Reset topic selection when class or subject changes if invalid
  useEffect(() => {
    if (selectedTopicId && !filteredTopics.some((t) => t.id === selectedTopicId)) {
      setSelectedTopicId('');
    }
  }, [filteredTopics, selectedTopicId]);

  const renderEstimate = useMemo(
    () =>
      estimateRenderTime({
        mode: mode === 'python' ? 'python' : 'text',
        prompt,
        pythonCode,
        complexity,
        durationSec,
        resolution,
        fps: renderFps === 'auto' ? undefined : renderFps,
        fastPreview,
        includeBrandingOutro,
        includeHookIntro,
        voiceoverEnabled,
        voiceoverSpeed,
      }),
    [
      mode,
      prompt,
      pythonCode,
      complexity,
      durationSec,
      resolution,
      renderFps,
      fastPreview,
      includeBrandingOutro,
      includeHookIntro,
      voiceoverEnabled,
      voiceoverSpeed,
    ]
  );

  const pythonChapters = useMemo(() => {
    if (!pythonCode.trim()) return [];
    return extractChaptersFromCode(
      pythonCode,
      qualityPreset,
      doctorReport?.benchmark?.secondsPerVideoSecond?.[qualityPreset]
    );
  }, [pythonCode, qualityPreset, doctorReport]);

  const pythonStaticCheck = useMemo(() => {
    if (mode !== 'python' || !pythonCode.trim()) return null;
    return runExtendedStaticCheck(pythonCode, {
      quality: qualityPreset,
      renderTimeoutSec: reliabilityConfig.RENDER_TIMEOUT_SEC,
      secondsPerVideoSecondOverride: doctorReport?.benchmark?.secondsPerVideoSecond?.[qualityPreset],
      requireStudioContract: false,
    });
  }, [mode, pythonCode, qualityPreset, reliabilityConfig.RENDER_TIMEOUT_SEC, doctorReport]);

  const lessonEstimateAssessment = useMemo(() => {
    const chapterSumSec = pythonChapters.reduce((sum, ch) => sum + ch.est_video_seconds, 0);
    const estVideoSeconds =
      mode === 'python'
        ? chapterSumSec > 0
          ? chapterSumSec
          : renderEstimate.effectiveVideoDurationSec
        : Math.max(15, durationSec);
    return estimateLessonRenderDuration({
      estVideoSeconds,
      quality: qualityPreset,
      secondsPerVideoSecondOverride: doctorReport?.benchmark?.secondsPerVideoSecond?.[qualityPreset],
      renderTimeoutSec: reliabilityConfig.RENDER_TIMEOUT_SEC,
      hasChapters: pythonChapters.length >= 2,
    });
  }, [
    mode,
    durationSec,
    pythonChapters,
    renderEstimate.effectiveVideoDurationSec,
    qualityPreset,
    doctorReport,
    reliabilityConfig.RENDER_TIMEOUT_SEC,
  ]);

  // Debounced Scene & embedded narration detection in Python Code Mode
  useEffect(() => {
    if (mode !== 'python') return;
    const handle = window.setTimeout(async () => {
      if (!pythonCode.trim()) {
        setDetectedScenes([]);
        setSelectedScene('');
        setSyntaxError(undefined);
        setPythonAstWarnings([]);
        setEmbeddedNarrationInfo(null);
        setPythonSlideInfo(null);
        prevHasEmbeddedNarrationRef.current = false;
        return;
      }
      try {
        const resp = await fetch('/api/python/inspect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: pythonCode }),
        });
        if (resp.ok) {
          const { data, isHtml } = await parseJsonOrDetectHtml<{
            validSyntax: boolean;
            syntaxError?: string;
            scenes: string[];
            astWarnings?: AstWarningItem[];
            hasEmbeddedNarration?: boolean;
            embeddedNarrationCount?: number;
            embeddedNarrationPreview?: string;
            isSlideDeck?: boolean;
            slideCount?: number;
            slideClassNames?: string[];
          }>(resp);
          if (isHtml || !data) return;
          setSyntaxError(data.validSyntax ? undefined : data.syntaxError);
          setPythonAstWarnings(Array.isArray(data.astWarnings) ? data.astWarnings : []);
          setDetectedScenes(data.scenes || []);
          if (data.validSyntax && data.scenes && data.scenes.length > 0) {
            lastValidPythonCodeRef.current = pythonCode;
          }
          if (!data.scenes || data.scenes.length === 0) {
            setSelectedScene('');
          } else if (!data.scenes.includes(selectedScene)) {
            setSelectedScene(data.scenes[0]);
          }
          const hasNarr = Boolean(data.hasEmbeddedNarration);
          if (hasNarr) {
            setEmbeddedNarrationInfo({
              count: data.embeddedNarrationCount || 1,
              preview: data.embeddedNarrationPreview,
            });
            if (!prevHasEmbeddedNarrationRef.current && !userToggledVoiceoverRef.current) {
              setVoiceoverEnabled(true);
            }
          } else {
            setEmbeddedNarrationInfo(null);
          }
          prevHasEmbeddedNarrationRef.current = hasNarr;
          if (data.isSlideDeck) {
            setPythonSlideInfo({
              isSlideDeck: true,
              slideCount: Math.max(1, data.slideCount || 1),
              slideClassNames: Array.isArray(data.slideClassNames) ? data.slideClassNames : [],
            });
          } else {
            setPythonSlideInfo(null);
          }
        }
      } catch {
        // Ignore transient inspection errors
      }
    }, 180);
    return () => window.clearTimeout(handle);
  }, [pythonCode, mode, selectedScene]);

  const startPollingJob = useCallback(
    (jobId: string, jobMode: 'text' | 'python', jobOrientation: '16:9' | '9:16', jobResolution: VideoResolution) => {
      if (pollTimerRef.current) {
        window.clearInterval(pollTimerRef.current);
      }
      persistActiveJobMeta({
        jobId,
        mode: jobMode,
        orientation: jobOrientation,
        resolution: jobResolution,
      });

      const pollOnce = async () => {
        try {
          const resp = await fetch(`/api/jobs/${jobId}`, { cache: 'no-store' });
          const { data, isHtml } = await parseJsonOrDetectHtml<JobPollResponse>(resp);
          if (isHtml) return;
          if (resp.status === 404) {
            if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
            pollOnceRef.current = null;
            persistActiveJobMeta(null);
            return;
          }
          if (!resp.ok || !data) return;

          if (data.status === 'needs_clarification') {
            if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
            pollOnceRef.current = null;
            persistActiveJobMeta(null);
            setClarificationQuestion(
              data.clarificationQuestion || 'Could you specify the exact equation or geometric figure?'
            );
            setActiveJob((prev) => ({
              ...prev,
              status: 'idle',
              statusLabel: 'Clarification needed',
            }));
            return;
          }

          setActiveJob((prev) => ({
            jobId: data.jobId,
            mode: jobMode,
            status: data.status,
            statusLabel: data.statusLabel,
            logs: data.logs || [],
            attempt: data.attempt,
            queuePosition: data.queuePosition,
            progress: data.progress,
            lastSyncBlock: data.lastSyncBlock,
            totalBlocks: data.totalBlocks,
            mayBeStuck: data.mayBeStuck,
            stallElapsedSec: data.stallElapsedSec,
            isChapterRender: data.isChapterRender,
            chapters: data.chapters,
            chapterMarkers: data.chapterMarkers,
            astWarnings: data.astWarnings,
            fastPreview: data.fastPreview,
            topicIdentified: data.topicIdentified,
            grade: data.grade,
            subject: data.subject,
            learningObjective: data.learningObjective,
            scenePlan: data.scenePlan,
            sceneClassName: data.sceneClassName,
            pythonCode: data.pythonCode,
            videoUrl: data.videoUrl,
            filename: data.filename,
            orientation: data.orientation || jobOrientation,
            resolution: data.resolution || jobResolution,
            fps: data.fps ?? prev.fps,
            hasVoiceover: data.hasVoiceover,
            voiceoverVoice: data.voiceoverVoice,
            voiceoverLanguage: data.voiceoverLanguage,
            voiceoverSpeed: data.voiceoverSpeed,
            voiceoverScript: data.voiceoverScript,
            voiceoverWarning: data.voiceoverWarning,
            voiceEngine: data.voiceEngine,
            voiceStudioModel: data.voiceStudioModel,
            voiceStudioVoice: data.voiceStudioVoice,
            sceneSegments: data.sceneSegments,
            colorPalette: data.colorPalette ? normalizePaletteId(data.colorPalette) : prev.colorPalette,
            includeBrandingOutro: data.includeBrandingOutro,
            autoCorrected: data.autoCorrected,
            autoCorrectionSummary: data.autoCorrectionSummary,
            renderLogs: data.renderLogs,
            detailLevel: data.detailLevel,
            notebookPlan: data.notebookPlan,
            detailReport: data.detailReport,
            teacherNotes: data.teacherNotes,
            libraryItemId: data.libraryItemId,
            libraryVersionId: data.libraryVersionId,
            libraryItemName: data.libraryItemName,
            isSlideDeck: data.isSlideDeck,
            slideDeckId: data.slideDeckId,
            slideCount: data.slideCount,
            voiceLimitPolicy: data.voiceLimitPolicy,
            apiKeyEnvName: data.apiKeyEnvName,
            voiceUsed: data.voiceUsed,
            silentVoiceLimit: data.silentVoiceLimit,
            pauseReason: data.pauseReason,
            isDailyQuota: data.isDailyQuota,
            retryAtMs: data.retryAtMs,
            resumeNepalTime: data.resumeNepalTime,
            doneSentences: data.doneSentences,
            totalSentences: data.totalSentences,
            pausedBlockIndex: data.pausedBlockIndex,
            pausedSentenceIndex: data.pausedSentenceIndex,
            seriesKey: data.seriesKey,
            waitingOnJobId: data.waitingOnJobId,
            error: data.error,
          }));

          if (data.status === 'voice_paused') {
            // Stop rapid polling while waiting on quota; user action or auto-resume restarts polling.
            if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
            pollOnceRef.current = null;
          }

          if (data.status === 'completed' || data.status === 'failed' || data.status === 'cancelled') {
            if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
            pollOnceRef.current = null;
            persistActiveJobMeta(null);
            const targetLibId = data.libraryItemId || activeLibraryItem?.id;
            if (targetLibId) {
              void fetchLibraryItem(targetLibId)
                .then((libData) => {
                  setActiveLibraryItem(libData.item);
                  if (libData.currentVersion?.code) {
                    lastSyncedLibraryCodeRef.current = libData.currentVersion.code;
                  }
                })
                .catch(() => {});
            }
            if (data.status === 'completed') {
              if (data.slideDeckId) {
                setActiveSlideDeckId(data.slideDeckId);
                setSlideDeckRefreshSignal((n) => n + 1);
              }
              autoFixAttemptsRef.current = 0;
              if (jobMode === 'python' && data.autoCorrected && data.pythonCode) {
                setPythonCode((cur) => {
                  if (cur && cur !== data.pythonCode) {
                    pushPythonHistory(cur);
                  }
                  return data.pythonCode!;
                });
                lastValidPythonCodeRef.current = data.pythonCode;
                if (data.sceneClassName) {
                  setSelectedScene(data.sceneClassName);
                }
                setSyntaxError(undefined);
                setAutoFixIsError(false);
                setAutoFixMessage(
                  data.autoCorrectionSummary
                    ? `Auto-corrected: ${data.autoCorrectionSummary}`
                    : 'Auto-corrected code applied.'
                );
              } else if (jobMode === 'python' && data.pythonCode) {
                lastValidPythonCodeRef.current = data.pythonCode;
              }
              void fetchProjects();
            }
          }
        } catch {
          // Keep polling on transient glitch
        }
      };

      pollOnceRef.current = pollOnce;
      void pollOnce();
      pollTimerRef.current = window.setInterval(pollOnce, 1200);
    },
    [fetchProjects, activeLibraryItem?.id]
  );

  // Resume active render job if Android suspended/reloaded the PWA tab or user returns to app
  useEffect(() => {
    try {
      const saved = window.sessionStorage.getItem(ACTIVE_JOB_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as {
          jobId?: string;
          mode?: 'text' | 'python';
          orientation?: '16:9' | '9:16';
          resolution?: string;
        };
        if (parsed.jobId) {
          startPollingJob(
            parsed.jobId,
            parsed.mode === 'python' ? 'python' : 'text',
            parsed.orientation === '9:16' ? '9:16' : '16:9',
            normalizeClientResolution(parsed.resolution, '480p')
          );
        }
      }
    } catch {
      // Ignore malformed session state
    }

    const handleResume = () => {
      if (document.visibilityState === 'visible' && pollOnceRef.current) {
        void pollOnceRef.current();
      }
    };
    document.addEventListener('visibilitychange', handleResume);
    window.addEventListener('focus', handleResume);
    return () => {
      document.removeEventListener('visibilitychange', handleResume);
      window.removeEventListener('focus', handleResume);
    };
  }, [startPollingJob]);

  const isRendering =
    activeJob.status === 'preparing' ||
    activeJob.status === 'queued' ||
    activeJob.status === 'generating_code' ||
    activeJob.status === 'checking_code' ||
    activeJob.status === 'rendering' ||
    activeJob.status === 'finalising';

  const selectColorPalette = useCallback((paletteId: PdfPaletteId) => {
    const norm = normalizePaletteId(paletteId);
    setColorPalette(norm);
    setBackgroundColor(getPaletteMode(norm));
  }, []);

  const buildCurrentVoiceSettings = useCallback(
    () => ({
      voiceoverEnabled,
      voiceoverLanguage,
      voiceoverVoice,
      voiceoverSpeed,
      voiceEngine,
      voiceStudioUrl,
      voiceStudioModel,
      voiceStudioVoice,
      ttsNumberMode,
      preciseSync,
      colorPalette,
      watermark,
    }),
    [
      voiceoverEnabled,
      voiceoverLanguage,
      voiceoverVoice,
      voiceoverSpeed,
      voiceEngine,
      voiceStudioUrl,
      voiceStudioModel,
      voiceStudioVoice,
      ttsNumberMode,
      preciseSync,
      colorPalette,
      watermark,
    ]
  );

  const applyLibraryItemToWorkspace = useCallback(
    (item: CodeItem, version: CodeVersion, opts?: { switchToPython?: boolean; parentId?: string | null }) => {
      if (item.classLevel === 'Class 8' || item.classLevel === 'Class 9' || item.classLevel === 'Class 10' || item.classLevel === 'Higher Mathematics') {
        setClassLevel(item.classLevel);
      }
      if (
        item.subject === 'Compulsory Mathematics' ||
        item.subject === 'Optional Mathematics' ||
        item.subject === 'Calculus & Real Analysis' ||
        item.subject === 'Linear Algebra & Complex'
      ) {
        setSubject(item.subject);
      }
      setOrientation(item.orientation || '16:9');
      const vs = item.voiceSettings;
      if (vs) {
        if (typeof vs.voiceoverEnabled === 'boolean') {
          userToggledVoiceoverRef.current = true;
          setVoiceoverEnabled(vs.voiceoverEnabled);
        }
        if (vs.voiceoverLanguage === 'English' || vs.voiceoverLanguage === 'Nepali') {
          setVoiceoverLanguage(vs.voiceoverLanguage);
        }
        if (vs.voiceoverVoice) setVoiceoverVoice(normalizeVoicePersona(vs.voiceoverVoice));
        if (typeof vs.voiceoverSpeed === 'number') setVoiceoverSpeed(normalizeVoiceSpeed(vs.voiceoverSpeed));
        if (vs.voiceEngine) setVoiceEngine(normalizeVoiceEngine(vs.voiceEngine));
        if (typeof vs.voiceStudioUrl === 'string') setVoiceStudioUrl(vs.voiceStudioUrl);
        if (vs.voiceStudioModel) setVoiceStudioModel(normalizeVoiceStudioModel(vs.voiceStudioModel));
        if (typeof vs.voiceStudioVoice === 'string') setVoiceStudioVoice(vs.voiceStudioVoice);
        if (vs.ttsNumberMode) setTtsNumberMode(normalizeTtsNumberMode(vs.ttsNumberMode));
        if (typeof vs.preciseSync === 'boolean') setPreciseSync(vs.preciseSync);
        if (vs.colorPalette) selectColorPalette(vs.colorPalette as PdfPaletteId);
        if (vs.watermark) setWatermark(normalizeWatermarkSettings(vs.watermark));
      }
      if (version.narrationScript && !prompt.trim()) {
        setPrompt(version.narrationScript);
      }
      setPythonCode(version.code);
      lastValidPythonCodeRef.current = version.code;
      lastSyncedLibraryCodeRef.current = version.code;
      if (item.sceneClassName) setSelectedScene(item.sceneClassName);
      setSyntaxError(undefined);
      setFixSuggestion(null);
      setAutoFixIsError(false);
      setAutoFixMessage(`Loaded "${item.name}" (v${version.versionNumber}) from Code Library.`);
      setUnlinkedCodeImported(false);
      setActiveLibraryItem(item);
      if (opts?.parentId !== undefined) {
        setActiveLibraryParentId(opts.parentId);
      } else {
        setActiveLibraryParentId(item.parentItemId || null);
      }
      if (opts?.switchToPython !== false) {
        setMode('python');
      }
    },
    [prompt, selectColorPalette]
  );

  // 10-second debounced auto-save for linked Library items in Python Code Mode
  useEffect(() => {
    if (mode !== 'python' || !activeLibraryItem || !isOnline) return;
    if (!pythonCode.trim() || pythonCode === lastSyncedLibraryCodeRef.current) return;

    const itemId = activeLibraryItem.id;
    const codeSnapshot = pythonCode;
    const sceneSnapshot = selectedScene;
    const voiceSnap = buildCurrentVoiceSettings();

    const timer = window.setTimeout(() => {
      const scan = scanCodeForSecrets(codeSnapshot);
      if (scan.hasSecrets) {
        setSecretWarningState({
          open: true,
          matches: scan.matches,
          onMaskAndSave: () => {
            const masked = maskSecretsInText(codeSnapshot);
            setPythonCode(masked);
            lastValidPythonCodeRef.current = masked;
            void addLibraryVersion(itemId, {
              code: masked,
              label: 'auto',
              sceneClassName: sceneSnapshot,
              voiceSettings: voiceSnap,
              maskSecrets: true,
            })
              .then((res) => {
                lastSyncedLibraryCodeRef.current = masked;
                setActiveLibraryItem(res.item);
                const curVer = res.item.versions.find((v) => v.versionId === res.item.currentVersionId);
                setAutoSaveBadge(`Auto-saved v${curVer?.versionNumber || res.item.versions.length} (masked)`);
              })
              .catch(() => {});
          },
        });
        return;
      }

      void addLibraryVersion(itemId, {
        code: codeSnapshot,
        label: 'auto',
        sceneClassName: sceneSnapshot,
        voiceSettings: voiceSnap,
      })
        .then((res) => {
          lastSyncedLibraryCodeRef.current = codeSnapshot;
          setActiveLibraryItem(res.item);
          if (!res.deduplicated) {
            const curVer = res.item.versions.find((v) => v.versionId === res.item.currentVersionId);
            setAutoSaveBadge(
              `Auto-saved v${curVer?.versionNumber || res.item.versions.length} · ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
            );
          }
        })
        .catch(() => {});
    }, 10000);

    return () => window.clearTimeout(timer);
  }, [pythonCode, mode, activeLibraryItem, isOnline, selectedScene, buildCurrentVoiceSettings]);

  const lastWorkingLibraryVersion = useMemo(() => {
    if (!activeLibraryItem || activeJob.status !== 'failed') return null;
    const desc = [...activeLibraryItem.versions].reverse();
    return desc.find((v) => v.renderResult?.status === 'success') || null;
  }, [activeLibraryItem, activeJob.status]);

  const handleRestoreLastWorkingLibraryVersion = useCallback(async () => {
    if (!activeLibraryItem || !lastWorkingLibraryVersion) return;
    try {
      const res = await restoreLibraryVersion(
        activeLibraryItem.id,
        lastWorkingLibraryVersion.versionId,
        `Restored last working v${lastWorkingLibraryVersion.versionNumber} after render failure`
      );
      applyLibraryItemToWorkspace(res.item, res.version, { switchToPython: mode === 'python' });
      setActiveJob((prev) => ({
        ...prev,
        pythonCode: res.version.code,
        error: undefined,
        status: 'idle',
        statusLabel: `Restored v${lastWorkingLibraryVersion.versionNumber}`,
      }));
    } catch (err) {
      setAutoFixIsError(true);
      setAutoFixMessage(err instanceof Error ? err.message : 'Failed to restore last working version.');
    }
  }, [activeLibraryItem, lastWorkingLibraryVersion, applyLibraryItemToWorkspace, mode]);

  const ensureLibraryNamedBeforeAction = useCallback(
    (actionLabel: string, onReady: (libraryItem?: CodeItem) => void): boolean => {
      const needsPrompt =
        !activeLibraryItem &&
        isOnline &&
        (unlinkedCodeImported ||
          (pythonCode.trim().length > 0 && pythonCode.trim() !== DEFAULT_PYTHON_SAMPLE.trim()));
      if (!needsPrompt) {
        onReady(activeLibraryItem || undefined);
        return true;
      }
      const fallbackName =
        unlinkedImportFilenameRef.current?.replace(/\.py$/i, '') || selectedScene || 'Untitled Lesson';
      setPreRenderNameState({
        open: true,
        suggestedName: guessCodeTitleFromPython(pythonCode, fallbackName),
        actionLabel,
        pendingAction: (createdItem) => onReady(createdItem),
      });
      return false;
    },
    [activeLibraryItem, isOnline, unlinkedCodeImported, pythonCode, selectedScene]
  );

  const handleConfirmPreRenderName = useCallback(
    async (opts: { name: string; series?: string; partNo?: number | null; partOf?: number | null }) => {
      const action = preRenderNameState.pendingAction;
      const runCreate = async (codeToSave: string, maskSecrets: boolean) => {
        try {
          const created = await createLibraryItem({
            name: opts.name,
            code: codeToSave,
            series: opts.series,
            partNo: opts.partNo ?? null,
            partOf: opts.partOf ?? null,
            classLevel,
            subject,
            topic: selectedTopicObj?.title || activeJob.topicIdentified || '',
            sceneClassName: selectedScene,
            orientation,
            language: voiceoverLanguage === 'Nepali' ? 'Both' : 'English',
            parentItemId: activeLibraryParentId,
            source: unlinkedImportSourceRef.current || 'pasted',
            label: 'manual',
            voiceSettings: buildCurrentVoiceSettings(),
            maskSecrets,
          });
          setActiveLibraryItem(created.item);
          lastSyncedLibraryCodeRef.current = created.version.code;
          setUnlinkedCodeImported(false);
          setPreRenderNameState({ open: false, suggestedName: '', actionLabel: 'Render', pendingAction: null });
          if (action) action(created.item);
        } catch (err) {
          if (err instanceof LibraryApiError && err.code === 'SECRET_DETECTED' && err.matches) {
            setSecretWarningState({
              open: true,
              matches: err.matches,
              onMaskAndSave: () => {
                const masked = maskSecretsInText(codeToSave);
                setPythonCode(masked);
                lastValidPythonCodeRef.current = masked;
                void runCreate(masked, true);
              },
            });
            return;
          }
          setAutoFixIsError(true);
          setAutoFixMessage(err instanceof Error ? err.message : 'Could not save code to Library.');
          setPreRenderNameState({ open: false, suggestedName: '', actionLabel: 'Render', pendingAction: null });
          if (action) action(undefined as unknown as CodeItem);
        }
      };

      const scan = scanCodeForSecrets(pythonCode);
      if (scan.hasSecrets) {
        setSecretWarningState({
          open: true,
          matches: scan.matches,
          onMaskAndSave: () => {
            const masked = maskSecretsInText(pythonCode);
            setPythonCode(masked);
            lastValidPythonCodeRef.current = masked;
            void runCreate(masked, true);
          },
        });
        return;
      }
      await runCreate(pythonCode, false);
    },
    [
      preRenderNameState.pendingAction,
      classLevel,
      subject,
      selectedTopicObj?.title,
      activeJob.topicIdentified,
      selectedScene,
      orientation,
      voiceoverLanguage,
      activeLibraryParentId,
      buildCurrentVoiceSettings,
      pythonCode,
    ]
  );

  const handleSaveModalSubmit = useCallback(
    async (values: SaveMetadataFormValues) => {
      setSaveLibraryModal((prev) => ({ ...prev, busy: true, error: null }));
      const runSave = async (codeToSave: string, maskSecrets: boolean) => {
        try {
          const created = await createLibraryItem({
            ...values,
            code: codeToSave,
            sceneClassName: selectedScene,
            orientation,
            language: voiceoverLanguage === 'Nepali' ? 'Both' : 'English',
            parentItemId: activeLibraryParentId,
            source: unlinkedImportSourceRef.current || 'pasted',
            label: 'manual',
            voiceSettings: buildCurrentVoiceSettings(),
            maskSecrets,
          });
          setActiveLibraryItem(created.item);
          lastSyncedLibraryCodeRef.current = created.version.code;
          setUnlinkedCodeImported(false);
          setSaveLibraryModal({ open: false, forceTemplate: false, busy: false, error: null });
          setAutoFixIsError(false);
          setAutoFixMessage(
            values.isTemplate
              ? `Saved "${created.item.name}" as a reusable Library template.`
              : `Saved "${created.item.name}" to Code Library.`
          );
        } catch (err) {
          if (err instanceof LibraryApiError && err.code === 'SECRET_DETECTED' && err.matches) {
            setSaveLibraryModal((prev) => ({ ...prev, busy: false }));
            setSecretWarningState({
              open: true,
              matches: err.matches,
              onMaskAndSave: () => {
                const masked = maskSecretsInText(codeToSave);
                setPythonCode(masked);
                lastValidPythonCodeRef.current = masked;
                void runSave(masked, true);
              },
            });
            return;
          }
          setSaveLibraryModal((prev) => ({
            ...prev,
            busy: false,
            error: err instanceof Error ? err.message : 'Failed to save to library.',
          }));
        }
      };

      const scan = scanCodeForSecrets(pythonCode);
      if (scan.hasSecrets) {
        setSaveLibraryModal((prev) => ({ ...prev, busy: false }));
        setSecretWarningState({
          open: true,
          matches: scan.matches,
          onMaskAndSave: () => {
            const masked = maskSecretsInText(pythonCode);
            setPythonCode(masked);
            lastValidPythonCodeRef.current = masked;
            void runSave(masked, true);
          },
        });
        return;
      }
      await runSave(pythonCode, false);
    },
    [
      selectedScene,
      orientation,
      voiceoverLanguage,
      activeLibraryParentId,
      buildCurrentVoiceSettings,
      pythonCode,
    ]
  );

  const playAudioUrlAndWait = (url: string): Promise<void> =>
    new Promise((resolve) => {
      const el = audioPreviewRef.current;
      if (!el) {
        resolve();
        return;
      }
      if (voicePreviewUrlRef.current && voicePreviewUrlRef.current.startsWith('blob:')) {
        URL.revokeObjectURL(voicePreviewUrlRef.current);
      }
      voicePreviewUrlRef.current = url;
      const done = () => {
        el.onended = null;
        el.onerror = null;
        resolve();
      };
      el.onended = done;
      el.onerror = done;
      el.src = url;
      el.play().catch(done);
    });

  const handlePreviewVoice = async () => {
    if (previewingVoice || testingNumberVoice) return;
    setPreviewingVoice(true);
    setVoicePreviewError(null);
    setVoicePreviewNote(null);
    try {
      const res = await fetchApiJson<{
        audioDataUrl?: string;
        engineUsed?: string;
        warning?: string;
        error?: string;
      }>('/api/voiceover/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          voiceoverVoice,
          voiceoverLanguage,
          voiceoverSpeed,
          voiceEngine,
          ttsNumberMode,
          ...(resolvedVoiceStudioUrl ? { voiceStudioUrl: resolvedVoiceStudioUrl } : {}),
          voiceStudioModel,
          ...(voiceStudioVoice ? { voiceStudioVoice } : {}),
        }),
      });
      if (!res.ok || !res.data?.audioDataUrl) {
        throw new Error(
          res.data?.error || res.error || `Voice preview failed (HTTP ${res.status})`
        );
      }
      if (res.data.warning) {
        setVoicePreviewNote(res.data.warning);
      } else if (res.data.engineUsed) {
        setVoicePreviewNote(`Playing continuous voice via ${res.data.engineUsed}.`);
      }
      if (voicePreviewUrlRef.current && voicePreviewUrlRef.current.startsWith('blob:')) {
        URL.revokeObjectURL(voicePreviewUrlRef.current);
      }
      voicePreviewUrlRef.current = res.data.audioDataUrl;
      if (audioPreviewRef.current) {
        audioPreviewRef.current.src = res.data.audioDataUrl;
        await audioPreviewRef.current.play();
      }
    } catch (err: unknown) {
      setVoicePreviewError(err instanceof Error ? err.message : 'Could not preview narrator voice.');
    } finally {
      setPreviewingVoice(false);
    }
  };

  const handleTestNumberVoice = async () => {
    if (testingNumberVoice || previewingVoice) return;
    setTestingNumberVoice(true);
    setVoicePreviewError(null);
    setVoicePreviewNote('Preparing Latin English number sample...');
    try {
      const latinRes = await fetchApiJson<{
        audioDataUrl?: string;
        engineUsed?: string;
        sampleText?: string;
        error?: string;
      }>('/api/voiceover/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          voiceoverVoice,
          voiceoverLanguage,
          voiceoverSpeed,
          voiceEngine,
          ttsNumberMode: 'latin',
          testNumbers: true,
          ...(resolvedVoiceStudioUrl ? { voiceStudioUrl: resolvedVoiceStudioUrl } : {}),
          voiceStudioModel,
          ...(voiceStudioVoice ? { voiceStudioVoice } : {}),
        }),
      });
      if (!latinRes.ok || !latinRes.data?.audioDataUrl) {
        throw new Error(latinRes.data?.error || latinRes.error || 'Latin number voice test failed.');
      }

      const phoneticRes = await fetchApiJson<{
        audioDataUrl?: string;
        engineUsed?: string;
        sampleText?: string;
        error?: string;
      }>('/api/voiceover/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          voiceoverVoice,
          voiceoverLanguage,
          voiceoverSpeed,
          voiceEngine,
          ttsNumberMode: 'devanagari_phonetic',
          testNumbers: true,
          ...(resolvedVoiceStudioUrl ? { voiceStudioUrl: resolvedVoiceStudioUrl } : {}),
          voiceStudioModel,
          ...(voiceStudioVoice ? { voiceStudioVoice } : {}),
        }),
      });
      if (!phoneticRes.ok || !phoneticRes.data?.audioDataUrl) {
        throw new Error(phoneticRes.data?.error || phoneticRes.error || 'Phonetic number voice test failed.');
      }

      setVoicePreviewNote(
        `1/2 Playing Latin ("${latinRes.data.sampleText || 'seven plus forty nine equals fifty six, three over five'}")`
      );
      await playAudioUrlAndWait(latinRes.data.audioDataUrl);

      setVoicePreviewNote(
        `2/2 Playing Devanagari phonetic ("${phoneticRes.data.sampleText || 'सेभेन ...'}")`
      );
      await playAudioUrlAndWait(phoneticRes.data.audioDataUrl);

      setVoicePreviewNote('Finished testing both number voice modes (Latin then Devanagari phonetic).');
    } catch (err: unknown) {
      setVoicePreviewError(err instanceof Error ? err.message : 'Could not test number voice modes.');
    } finally {
      setTestingNumberVoice(false);
    }
  };

  const handlePlanStoryboard = async () => {
    const targetPrompt = prompt.trim();
    if (!targetPrompt || storyboardLoading || isRendering) return;
    setStoryboardOpen(true);
    setStoryboardLoading(true);
    setStoryboardError(null);
    try {
      const res = await fetchApiJson<{ storyboard?: StoryboardPlan; error?: string }>(
        '/api/storyboard/plan',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: targetPrompt,
            classLevel,
            subject,
            topic: selectedTopicObj?.title,
            durationSec,
            language: voiceoverLanguage,
            colorPalette,
            aiProvider,
            arenaModel,
          }),
        },
        { retryOnWakeup: true }
      );
      if (!res.ok || !res.data?.storyboard) {
        setStoryboardError(res.data?.error || res.error || 'Could not plan storyboard.');
        return;
      }
      setStoryboardPlan(res.data.storyboard);
    } catch (err: unknown) {
      setStoryboardError(err instanceof Error ? err.message : 'Network error planning storyboard.');
    } finally {
      setStoryboardLoading(false);
    }
  };

  const handleGenerateFromText = async (
    overridePrompt?: string,
    approvedStoryboard?: StoryboardPlan | null
  ) => {
    const targetPrompt = (overridePrompt ?? prompt).trim();
    if (!targetPrompt || isRendering) return;
    if (!isOnline) {
      setActiveJob((prev) => ({
        ...prev,
        mode: 'text',
        status: 'failed',
        statusLabel: 'Offline',
        error: 'You appear to be offline. Reconnect to the internet to generate and render new animations.',
      }));
      return;
    }

    setClarificationQuestion(null);
    setClarificationReply('');
    setFixSuggestion(null);
    setReadyExport(null);
    autoFixAttemptsRef.current = 0;
    const useFastPreview = fastPreview && (resolution === '360p' || resolution === '480p');
    setActiveJob({
      mode: 'text',
      status: 'preparing',
      statusLabel: 'Preparing animation',
      logs: [],
      orientation,
      resolution,
      ...(renderFps !== 'auto' ? { fps: renderFps } : {}),
      fastPreview: useFastPreview,
      colorPalette,
    });

    try {
      const result = await fetchApiJson<{ jobId?: string; error?: string }>(
        '/api/jobs/text-to-animation',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: targetPrompt,
            classLevel,
            subject,
            topic: selectedTopicObj?.title,
            durationSec,
            language,
            complexity,
            orientation,
            resolution,
            ...(renderFps !== 'auto' ? { fps: renderFps } : {}),
            fastPreview: useFastPreview,
            backgroundColor,
            colorPalette,
            textScale,
            objectScale,
            includeHookIntro,
            storyboard: approvedStoryboard ?? undefined,
            includeBrandingOutro,
            narrateBrandingOutro,
            voiceoverEnabled,
            voiceoverVoice,
            voiceoverLanguage,
            voiceoverSpeed,
            ttsNumberMode,
            voiceLimitPolicy,
            preciseSync,
            watermark,
            voiceEngine,
            ...(resolvedVoiceStudioUrl ? { voiceStudioUrl: resolvedVoiceStudioUrl } : {}),
            voiceStudioModel,
            ...(voiceStudioVoice ? { voiceStudioVoice } : {}),
            detailLevel,
            enabledPatterns,
            qualityPreset,
            forceSingleJob,
            aiProvider,
            arenaModel,
            ...(activeLibraryItem ? {
              libraryItemId: activeLibraryItem.id,
              libraryName: activeLibraryItem.name,
              librarySeries: activeLibraryItem.series,
              libraryPartNo: activeLibraryItem.partNo,
              libraryPartOf: activeLibraryItem.partOf,
            } : {}),
            ...(activeLibraryParentId ? { libraryParentItemId: activeLibraryParentId } : {}),
            ...(teacherNotes.length > 0 ? { teacherNotes } : {}),
          }),
        },
        {
          retryOnWakeup: true,
          onWaiting: () => {
            setActiveJob((prev) => ({
              ...prev,
              statusLabel: 'Waking up render server',
            }));
          },
        }
      );
      if (!result.ok || !result.data?.jobId) {
        setActiveJob((prev) => ({
          ...prev,
          status: 'failed',
          statusLabel: 'Failed',
          error:
            result.data?.error ||
            result.error ||
            `Could not start animation job (HTTP ${result.status}).`,
        }));
        return;
      }
      startPollingJob(result.data.jobId, 'text', orientation, resolution);
    } catch (err: unknown) {
      setActiveJob((prev) => ({
        ...prev,
        status: 'failed',
        statusLabel: 'Failed',
        error: err instanceof Error ? err.message : 'Network error submitting render job.',
      }));
    }
  };

  const handleRefineAnimation = async (instruction: string) => {
    if (!activeJob.pythonCode || isRendering) return;
    if (!isOnline) {
      setActiveJob((prev) => ({
        ...prev,
        status: 'failed',
        statusLabel: 'Offline',
        error: 'You appear to be offline. Reconnect to refine this animation.',
      }));
      return;
    }
    setFixSuggestion(null);
    setReadyExport(null);
    autoFixAttemptsRef.current = 0;
    const useFastPreview = fastPreview && (resolution === '360p' || resolution === '480p');
    setActiveJob((prev) => ({
      ...prev,
      status: 'preparing',
      statusLabel: 'Preparing refinement',
      logs: [],
      fastPreview: useFastPreview,
      error: undefined,
    }));

    try {
      const result = await fetchApiJson<{ jobId?: string; error?: string }>(
        '/api/jobs/refine-animation',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            originalPrompt: prompt,
            currentCode: activeJob.pythonCode,
            refinementInstruction: instruction,
            classLevel,
            subject,
            topic: activeJob.topicIdentified || selectedTopicObj?.title,
            orientation,
            resolution,
            ...(renderFps !== 'auto' ? { fps: renderFps } : {}),
            fastPreview: useFastPreview,
            backgroundColor,
            colorPalette,
            textScale,
            objectScale,
            includeBrandingOutro,
            narrateBrandingOutro,
            voiceoverEnabled,
            voiceoverVoice,
            voiceoverLanguage,
            voiceoverSpeed,
            ttsNumberMode,
            voiceLimitPolicy,
            preciseSync,
            watermark,
            voiceEngine,
            ...(resolvedVoiceStudioUrl ? { voiceStudioUrl: resolvedVoiceStudioUrl } : {}),
            voiceStudioModel,
            ...(voiceStudioVoice ? { voiceStudioVoice } : {}),
            language,
            aiProvider,
            arenaModel,
            ...(activeLibraryItem ? { libraryItemId: activeLibraryItem.id } : {}),
            ongoingPlan: {
              prompt: prompt.trim() || undefined,
              topic: activeJob.topicIdentified || selectedTopicObj?.title,
              classLevel,
              subject,
              scenePlan: activeJob.scenePlan,
            },
          }),
        },
        {
          retryOnWakeup: true,
          onWaiting: () => {
            setActiveJob((prev) => ({
              ...prev,
              statusLabel: 'Waking up render server',
            }));
          },
        }
      );
      if (!result.ok || !result.data?.jobId) {
        setActiveJob((prev) => ({
          ...prev,
          status: 'failed',
          statusLabel: 'Failed',
          error:
            result.data?.error ||
            result.error ||
            `Could not refine animation (HTTP ${result.status}).`,
        }));
        return;
      }
      startPollingJob(result.data.jobId, 'text', orientation, resolution);
    } catch (err: unknown) {
      setActiveJob((prev) => ({
        ...prev,
        status: 'failed',
        statusLabel: 'Failed',
        error: err instanceof Error ? err.message : 'Network error refining animation.',
      }));
    }
  };

  const handleRenderChapters = async (
    codeToRender: string,
    sceneToRender: string,
    originMode: 'text' | 'python' = mode === 'python' ? 'python' : 'text',
    overrideVoiceEnabled?: boolean,
    chapterIdsFilter?: string[],
    fastChapterPreview = false,
    libraryOverride?: CodeItem
  ) => {
    const rawCode = codeToRender.trim();
    if (!rawCode) return;
    if (!isOnline) {
      setActiveJob((prev) => ({
        ...prev,
        mode: originMode,
        status: 'failed',
        statusLabel: 'Offline',
        error: 'You appear to be offline. Reconnect to render chapters.',
      }));
      return;
    }

    // Cancel any existing running render if user invoked from stuck alert
    if (isRendering && activeJob.jobId) {
      await fetch(`/api/jobs/${activeJob.jobId}/cancel`, { method: 'POST' }).catch(() => {});
      if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
      pollOnceRef.current = null;
    }

    const effQuality: RenderQualityPreset = fastChapterPreview ? 'quick' : qualityPreset;
    const effRes: VideoResolution = fastChapterPreview
      ? resolution === '480p'
        ? '480p'
        : '360p'
      : RENDER_QUALITY_PRESETS[effQuality]?.resolution || resolution;
    const effFastPreview = fastChapterPreview ? true : (RENDER_QUALITY_PRESETS[effQuality]?.fastPreview ?? fastPreview);
    const effVoice = overrideVoiceEnabled ?? voiceoverEnabled;
    let chaptersToRun = extractChaptersFromCode(
      rawCode,
      effQuality,
      doctorReport?.benchmark?.secondsPerVideoSecond?.[effQuality]
    );
    let finalCode = rawCode;
    if (chaptersToRun.length < 2 && (!chapterIdsFilter || chapterIdsFilter.length === 0)) {
      const fixed = fixCodeWithGenerator(rawCode, {
        chapterTargetSeconds: reliabilityConfig.CHAPTER_TARGET_SECONDS,
      });
      finalCode = fixed.code;
      chaptersToRun = extractChaptersFromCode(
        finalCode,
        effQuality,
        doctorReport?.benchmark?.secondsPerVideoSecond?.[effQuality]
      );
      if (originMode === 'python' && fixed.fixesApplied.length > 0) {
        pushPythonHistory(rawCode);
        setPythonCode(finalCode);
      }
    }

    const targetLabelCount =
      chapterIdsFilter && chapterIdsFilter.length > 0
        ? chapterIdsFilter.length
        : Math.max(1, chaptersToRun.length);

    setFixSuggestion(null);
    setAutoFixMessage(null);
    setReadyExport(null);
    setActiveJob((prev) => ({
      ...prev,
      mode: originMode,
      status: 'preparing',
      statusLabel:
        chapterIdsFilter && chapterIdsFilter.length > 0
          ? `Previewing changed chapter${chapterIdsFilter.length > 1 ? 's' : ''} (${chapterIdsFilter.join(', ')}) at ${effRes}...`
          : `This lesson is long. Rendering in ${targetLabelCount} chapters.`,
      logs: [`Preparing ${targetLabelCount} chapter${targetLabelCount === 1 ? '' : 's'}...`],
      isChapterRender: true,
      mayBeStuck: false,
      orientation,
      resolution: effRes,
      ...(renderFps !== 'auto' ? { fps: renderFps } : {}),
      fastPreview: effFastPreview,
      colorPalette,
      error: undefined,
    }));

    try {
      const res = await fetchApiJson<{ jobId?: string; error?: string }>(
        '/api/jobs/render-chapters',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code: finalCode,
            sceneName: sceneToRender || selectedScene,
            resolution: effRes,
            ...(renderFps !== 'auto' ? { fps: renderFps } : {}),
            qualityPreset: effQuality,
            fastPreview: effFastPreview,
            orientation,
            mode: originMode,
            title: originMode === 'text' ? activeJob.topicIdentified || prompt.slice(0, 60) : sceneToRender,
            prompt: originMode === 'text' ? prompt : undefined,
            colorPalette,
            textScale,
            objectScale,
            includeBrandingOutro,
            narrateBrandingOutro,
            voiceoverEnabled: effVoice,
            voiceoverVoice,
            voiceoverLanguage,
            voiceoverSpeed,
            ttsNumberMode,
            voiceLimitPolicy,
            voiceRequestMode,
            dailyVoiceLimit,
            watermark,
            voiceEngine,
            ...(resolvedVoiceStudioUrl ? { voiceStudioUrl: resolvedVoiceStudioUrl } : {}),
            voiceStudioModel,
            ...(voiceStudioVoice ? { voiceStudioVoice } : {}),
            chapters: chaptersToRun.length > 0 ? chaptersToRun : undefined,
            ...(chapterIdsFilter && chapterIdsFilter.length > 0 ? { chapterIds: chapterIdsFilter } : {}),
            ...(() => {
              const effLib = libraryOverride || activeLibraryItem;
              return effLib ? {
                libraryItemId: effLib.id,
                libraryName: effLib.name,
                librarySeries: effLib.series,
                libraryPartNo: effLib.partNo,
                libraryPartOf: effLib.partOf,
              } : {};
            })(),
          }),
        },
        { retryOnWakeup: true }
      );
      if (!res.ok || !res.data?.jobId) {
        setActiveJob((prev) => ({
          ...prev,
          status: 'failed',
          statusLabel: 'Failed',
          error: res.data?.error || res.error || 'Could not start chapter render job.',
        }));
        return;
      }
      startPollingJob(res.data.jobId, originMode, orientation, effRes);
    } catch (err: unknown) {
      setActiveJob((prev) => ({
        ...prev,
        status: 'failed',
        statusLabel: 'Failed',
        error: err instanceof Error ? err.message : 'Network error starting chapter render.',
      }));
    }
  };

  const handleRetryChapter = async (chapterId: string) => {
    if (!activeJob.jobId || retryingChapterId) return;
    setRetryingChapterId(chapterId);
    try {
      const res = await fetchApiJson<{ ok?: boolean; error?: string }>(
        `/api/jobs/${activeJob.jobId}/retry-chapter/${encodeURIComponent(chapterId)}`,
        { method: 'POST' }
      );
      if (!res.ok) {
        setActiveJob((prev) => ({
          ...prev,
          error: res.data?.error || res.error || `Could not retry Chapter ${chapterId}.`,
        }));
        return;
      }
      startPollingJob(
        activeJob.jobId,
        activeJob.mode,
        activeJob.orientation || orientation,
        activeJob.resolution || resolution
      );
    } finally {
      setRetryingChapterId(null);
    }
  };

  const handleRenderDirectPython = async (
    codeToRender: string,
    sceneToRender: string,
    originMode: 'text' | 'python',
    overrideResolution?: VideoResolution,
    overrideVoiceEnabled?: boolean,
    libraryOverride?: CodeItem
  ) => {
    const effResolution = overrideResolution || resolution;
    if (!codeToRender.trim() || isRendering) return;
    if (!isOnline) {
      setActiveJob((prev) => ({
        ...prev,
        mode: originMode,
        status: 'failed',
        statusLabel: 'Offline',
        error: 'You appear to be offline. Reconnect to render Manim scripts on the server.',
      }));
      return;
    }

    // Section 6 Static Check Gate before rendering
    const staticCheck = runExtendedStaticCheck(codeToRender, {
      quality: qualityPreset,
      renderTimeoutSec: reliabilityConfig.RENDER_TIMEOUT_SEC,
      secondsPerVideoSecondOverride: doctorReport?.benchmark?.secondsPerVideoSecond?.[qualityPreset],
      requireStudioContract: false,
    });
    const forbiddenErr = staticCheck.errors.find((e) => e.code === 'forbidden_os_access');
    if (forbiddenErr) {
      setActiveJob((prev) => ({
        ...prev,
        mode: originMode,
        status: 'failed',
        statusLabel: 'Static check blocked',
        error: forbiddenErr.message,
      }));
      return;
    }
    if (originMode === 'python' && !autoCorrectPython && staticCheck.errors.length > 0) {
      setActiveJob((prev) => ({
        ...prev,
        mode: originMode,
        status: 'failed',
        statusLabel: 'Static check failed',
        error: `${staticCheck.errors.map((e) => e.message).join(' ')} Enable Auto-Correct or click "Fix with Generator".`,
      }));
      return;
    }

    // Auto-switch to Chapter Mode when estimated render exceeds 70% of service limit (unless user forced single job)
    const codeChapters = extractChaptersFromCode(
      codeToRender,
      qualityPreset,
      doctorReport?.benchmark?.secondsPerVideoSecond?.[qualityPreset]
    );
    const estCodeSec =
      codeChapters.reduce((sum, ch) => sum + ch.est_video_seconds, 0) ||
      staticCheck.estVideoSeconds;
    const codeEstimate = estimateLessonRenderDuration({
      estVideoSeconds: estCodeSec,
      quality: qualityPreset,
      secondsPerVideoSecondOverride: doctorReport?.benchmark?.secondsPerVideoSecond?.[qualityPreset],
      renderTimeoutSec: reliabilityConfig.RENDER_TIMEOUT_SEC,
      hasChapters: codeChapters.length >= 2,
    });
    if (!overrideResolution && !forceSingleJob && codeChapters.length >= 2 && codeEstimate.autoChapterMode) {
      await handleRenderChapters(
        codeToRender,
        sceneToRender,
        originMode,
        overrideVoiceEnabled,
        undefined,
        false,
        libraryOverride
      );
      return;
    }

    setFixSuggestion(null);
    setAutoFixMessage(null);
    setReadyExport(null);
    const useFastPreview =
      !overrideResolution && fastPreview && (effResolution === '360p' || effResolution === '480p');
    setActiveJob((prev) => ({
      ...prev,
      mode: originMode,
      status: 'preparing',
      statusLabel: 'Preparing animation',
      logs: [],
      isChapterRender: false,
      chapters: undefined,
      chapterMarkers: undefined,
      mayBeStuck: false,
      orientation,
      resolution: effResolution,
      ...(renderFps !== 'auto' ? { fps: renderFps } : {}),
      fastPreview: useFastPreview,
      colorPalette,
      error: undefined,
    }));

    const ongoingPlan = {
      prompt: prompt.trim() || undefined,
      topic: activeJob.topicIdentified || selectedTopicObj?.title,
      classLevel,
      subject,
      scenePlan: activeJob.scenePlan,
    };
    const previousCodeSnapshot =
      originMode === 'text'
        ? activeJob.pythonCode && activeJob.pythonCode !== codeToRender
          ? activeJob.pythonCode
          : undefined
        : lastValidPythonCodeRef.current && lastValidPythonCodeRef.current !== codeToRender
        ? lastValidPythonCodeRef.current
        : undefined;

    const hasInlineNarrationSyntax =
      originMode === 'python' &&
      (/(?:with\s+self\.voiceover\s*\(|self\.narrate\s*\(|self\.add_voiceover|^\s*#\s*(?:Narration|Voice\s*-?\s*over|VO|Spoken|Audio|Script)\s*(?:\([^)]*\))?(?:\s*\d+)?\s*:|^\s*(?:narration|voiceover|voiceover_script|narration_script)\s*=)/im.test(
        codeToRender
      ) ||
        Boolean(embeddedNarrationInfo));
    const effectiveVoiceoverEnabled =
      overrideVoiceEnabled !== undefined
        ? overrideVoiceEnabled
        : voiceoverEnabled || (!userToggledVoiceoverRef.current && hasInlineNarrationSyntax);
    if (overrideVoiceEnabled === undefined && effectiveVoiceoverEnabled && !voiceoverEnabled) {
      setVoiceoverEnabled(true);
    }

    try {
      const result = await fetchApiJson<{ jobId?: string; error?: string }>(
        '/api/jobs/render-python',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code: codeToRender,
            sceneName: sceneToRender,
            resolution: effResolution,
            ...(renderFps !== 'auto' ? { fps: renderFps } : {}),
            fastPreview: useFastPreview,
            orientation,
            mode: originMode,
            title: originMode === 'text' ? activeJob.topicIdentified || prompt.slice(0, 60) : sceneToRender,
            prompt: originMode === 'text' ? prompt : undefined,
            colorPalette,
            textScale,
            objectScale,
            includeBrandingOutro,
            narrateBrandingOutro,
            voiceoverEnabled: effectiveVoiceoverEnabled,
            voiceoverVoice,
            voiceoverLanguage,
            voiceoverSpeed,
            ttsNumberMode,
            voiceLimitPolicy,
            voiceRequestMode,
            dailyVoiceLimit,
            preciseSync,
            watermark,
            voiceEngine,
            ...(resolvedVoiceStudioUrl ? { voiceStudioUrl: resolvedVoiceStudioUrl } : {}),
            voiceStudioModel,
            ...(voiceStudioVoice ? { voiceStudioVoice } : {}),
            autoCorrect: originMode === 'python' ? autoCorrectPython : true,
            previousCode: previousCodeSnapshot,
            ongoingPlan,
            aiProvider,
            arenaModel,
            ...(() => {
              const effLib = libraryOverride || activeLibraryItem;
              return effLib ? {
                libraryItemId: effLib.id,
                libraryName: effLib.name,
                librarySeries: effLib.series,
                libraryPartNo: effLib.partNo,
                libraryPartOf: effLib.partOf,
                ...(effLib.series ? { seriesKey: effLib.series } : {}),
              } : {};
            })(),
          }),
        },
        {
          retryOnWakeup: true,
          onWaiting: () => {
            setActiveJob((prev) => ({
              ...prev,
              statusLabel: 'Waking up render server',
            }));
          },
        }
      );
      if (!result.ok || !result.data?.jobId) {
        setActiveJob((prev) => ({
          ...prev,
          status: 'failed',
          statusLabel: 'Failed',
          error:
            result.data?.error ||
            result.error ||
            `Failed to start Manim render (HTTP ${result.status}).`,
        }));
        return;
      }
      startPollingJob(result.data.jobId, originMode, orientation, effResolution);
    } catch (err: unknown) {
      setActiveJob((prev) => ({
        ...prev,
        status: 'failed',
        statusLabel: 'Failed',
        error: err instanceof Error ? err.message : 'Network error rendering Python code.',
      }));
    }
  };

  const handleFixWithGenerator = (targetCode?: string, targetScene?: string) => {
    const src = (targetCode ?? activeJob.pythonCode ?? pythonCode).trim();
    if (!src) return;
    const fixed = fixCodeWithGenerator(src, {
      chapterTargetSeconds: reliabilityConfig.CHAPTER_TARGET_SECONDS,
    });
    pushPythonHistory(src);
    if (mode === 'python' || activeJob.mode === 'python') {
      setPythonCode(fixed.code);
      if (targetScene || selectedScene) setSelectedScene(targetScene || selectedScene);
    }
    setActiveJob((prev) => ({
      ...prev,
      pythonCode: fixed.code,
      autoCorrected: true,
      autoCorrectionSummary:
        fixed.fixesApplied.length > 0
          ? fixed.fixesApplied.join('; ')
          : 'Verified runtime font probe, voice sync helpers, and chapters.',
      error: undefined,
    }));
    setAutoFixIsError(false);
    setAutoFixMessage(
      fixed.fixesApplied.length > 0
        ? `Fixed with Generator: ${fixed.fixesApplied.join('; ')}`
        : 'Script already satisfies font, voice-sync, and chapter safety checks.'
    );
  };

  const handleDownloadPythonFile = (codeToDownload: string, filenameBase: string) => {
    const check = runExtendedStaticCheck(codeToDownload, {
      quality: qualityPreset,
      renderTimeoutSec: reliabilityConfig.RENDER_TIMEOUT_SEC,
      secondsPerVideoSecondOverride: doctorReport?.benchmark?.secondsPerVideoSecond?.[qualityPreset],
      requireStudioContract: false,
    });
    if (!check.passed) {
      setAutoFixIsError(true);
      setAutoFixMessage(
        `Download blocked by safety check: ${check.errors.map((e) => e.message).join(' ')} Click "Fix with Generator" first.`
      );
      return;
    }
    const safeName = `${(filenameBase || 'mathmotion_scene').replace(/[^a-zA-Z0-9_-]+/g, '_')}.py`;
    const blob = new Blob([codeToDownload], { type: 'text/x-python;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = safeName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setAutoFixIsError(false);
    setAutoFixMessage(`Downloaded ${safeName} (static checks passed).`);
  };

  const handleSwitchToQuickQuality = () => {
    selectQualityPreset('quick');
    setRenderFps('auto');
    setAutoFixIsError(false);
    setAutoFixMessage('Switched to Quick check (360p draft, 12fps, voice optional) for faster rendering.');
  };

  const handleRetryWithoutVoice = () => {
    userToggledVoiceoverRef.current = true;
    setVoiceoverEnabled(false);
    const targetCode = activeJob.pythonCode || (mode === 'python' ? pythonCode : '');
    const targetScene = activeJob.sceneClassName || selectedScene;
    if (targetCode.trim()) {
      void handleRenderDirectPython(
        targetCode,
        targetScene,
        activeJob.mode || mode,
        undefined,
        false
      );
    }
  };

  const handleAutoFixPythonCode = async (skipNamePrompt = false) => {
    if (!pythonCode.trim() || autoFixingCode || isRendering) return;
    if (!skipNamePrompt && !ensureLibraryNamedBeforeAction('Check & Fix', () => {
      void handleAutoFixPythonCode(true);
    })) {
      return;
    }
    setAutoFixingCode(true);
    setAutoFixMessage(null);
    setAutoFixIsError(false);
    const previousCodeSnapshot =
      lastValidPythonCodeRef.current && lastValidPythonCodeRef.current !== pythonCode
        ? lastValidPythonCodeRef.current
        : undefined;
    const ongoingPlan = {
      prompt: prompt.trim() || undefined,
      topic: activeJob.topicIdentified || selectedTopicObj?.title,
      classLevel,
      subject,
      scenePlan: activeJob.scenePlan,
    };
    try {
      const result = await fetchApiJson<{
        correctedCode?: string;
        sceneClassName?: string;
        changed?: boolean;
        summary?: string;
        error?: string;
      }>(
        '/api/python/auto-correct',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code: pythonCode,
            sceneName: selectedScene,
            orientation,
            error: syntaxError || activeJob.error || '',
            previousCode: previousCodeSnapshot,
            ongoingPlan,
            aiProvider,
            arenaModel,
          }),
        },
        { retryOnWakeup: true }
      );
      const data = result.data;
      if (result.ok && data?.correctedCode) {
        pushPythonHistory(pythonCode);
        setPythonCode(data.correctedCode);
        lastValidPythonCodeRef.current = data.correctedCode;
        if (data.sceneClassName) {
          setSelectedScene(data.sceneClassName);
        }
        setSyntaxError(undefined);
        setFixSuggestion(null);
        setAutoFixIsError(false);
        setAutoFixMessage(data.summary || 'Code verified and fixed.');
      } else {
        if (data?.correctedCode) {
          pushPythonHistory(pythonCode);
          setPythonCode(data.correctedCode);
        }
        setAutoFixIsError(true);
        setAutoFixMessage(
          data?.error || result.error || `Could not auto-correct code (HTTP ${result.status}).`
        );
      }
    } catch (err: unknown) {
      setAutoFixIsError(true);
      setAutoFixMessage(
        err instanceof Error ? err.message : 'Network error while auto-correcting code.'
      );
    } finally {
      setAutoFixingCode(false);
    }
  };

  const handleUndoPythonCode = () => {
    setCodeHistory((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setPythonCode(last);
      setSyntaxError(undefined);
      setAutoFixMessage('Reverted to previous code snapshot.');
      setAutoFixIsError(false);
      return prev.slice(0, -1);
    });
  };

  const handleCancelRender = async () => {
    if (!activeJob.jobId) return;
    try {
      await fetch(`/api/jobs/${activeJob.jobId}/cancel`, { method: 'POST' });
    } catch {
      // Proceed updating UI
    }
    if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
    pollOnceRef.current = null;
    persistActiveJobMeta(null);
    setActiveJob((prev) => ({
      ...prev,
      status: 'cancelled',
      statusLabel: 'Cancelled',
      error: 'Render cancelled by user.',
    }));
  };

  const handleAutoFixAndRerender = async () => {
    const codeToFix = activeJob.pythonCode || pythonCode;
    if (!codeToFix.trim() || autoFixRerendering || isRendering) return;
    if (autoFixAttemptsRef.current >= 2) {
      setActiveJob((prev) => ({
        ...prev,
        error: `${prev.error || ''}\n\nReached maximum automatic fix attempts (2). Please review Render Logs or adjust the script directly.`,
      }));
      return;
    }
    autoFixAttemptsRef.current += 1;
    setAutoFixRerendering(true);
    try {
      const result = await fetchApiJson<{
        correctedCode?: string;
        sceneClassName?: string;
        summary?: string;
        error?: string;
      }>(
        '/api/python/auto-correct',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code: codeToFix,
            sceneName: activeJob.sceneClassName || selectedScene,
            orientation: activeJob.orientation || orientation,
            error: activeJob.error || '',
            ongoingPlan: {
              prompt: prompt.trim() || undefined,
              topic: activeJob.topicIdentified || selectedTopicObj?.title,
              classLevel,
              subject,
              scenePlan: activeJob.scenePlan,
            },
            aiProvider,
            arenaModel,
          }),
        },
        { retryOnWakeup: true }
      );
      if (result.ok && result.data?.correctedCode) {
        const nextCode = result.data.correctedCode;
        const nextScene = result.data.sceneClassName || activeJob.sceneClassName || selectedScene;
        if (activeJob.mode === 'python') {
          pushPythonHistory(pythonCode);
          setPythonCode(nextCode);
          lastValidPythonCodeRef.current = nextCode;
          if (nextScene) setSelectedScene(nextScene);
        }
        await handleRenderDirectPython(nextCode, nextScene, activeJob.mode);
      } else {
        setActiveJob((prev) => ({
          ...prev,
          error: `${prev.error || ''}\n\nAuto-fix could not repair the script: ${
            result.data?.error || result.error || `HTTP ${result.status}`
          }`,
        }));
      }
    } catch (err: unknown) {
      setActiveJob((prev) => ({
        ...prev,
        error: `${prev.error || ''}\n\nAuto-fix error: ${
          err instanceof Error ? err.message : 'Network error'
        }`,
      }));
    } finally {
      setAutoFixRerendering(false);
    }
  };

  const handleRequestSuggestFix = async () => {
    if (!activeJob.error || !pythonCode.trim()) return;
    setSuggestingFix(true);
    const previousCodeSnapshot =
      lastValidPythonCodeRef.current && lastValidPythonCodeRef.current !== pythonCode
        ? lastValidPythonCodeRef.current
        : undefined;
    try {
      const result = await fetchApiJson<{
        explanation?: string;
        suggestedCode?: string;
        sceneClassName?: string;
        error?: string;
      }>(
        '/api/python/suggest-fix',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code: pythonCode,
            error: activeJob.error,
            sceneName: selectedScene,
            previousCode: previousCodeSnapshot,
            ongoingPlan: {
              prompt: prompt.trim() || undefined,
              topic: activeJob.topicIdentified || selectedTopicObj?.title,
              classLevel,
              subject,
              scenePlan: activeJob.scenePlan,
            },
            aiProvider,
            arenaModel,
          }),
        },
        { retryOnWakeup: true }
      );
      const data = result.data;
      if (result.ok && data?.suggestedCode && data?.explanation) {
        setFixSuggestion({
          explanation: data.explanation,
          suggestedCode: data.suggestedCode,
          sceneClassName: data.sceneClassName || selectedScene,
        });
      } else {
        setActiveJob((prev) => ({
          ...prev,
          error: `${prev.error || ''}\n\nCould not suggest automatic fix: ${
            data?.error || result.error || `HTTP ${result.status}`
          }`,
        }));
      }
    } catch (err: unknown) {
      setActiveJob((prev) => ({
        ...prev,
        error: `${prev.error || ''}\n\nCould not reach AI fix service: ${err instanceof Error ? err.message : 'Network error'}`,
      }));
    } finally {
      setSuggestingFix(false);
    }
  };

  const handleSuggestAnimoPrompt = async () => {
    if (!prompt.trim() || suggestingAnimoPrompt) return;
    setSuggestingAnimoPrompt(true);
    setAnimoPromptError(null);
    try {
      const res = await fetchApiJson<{
        assessment?: string;
        enhancedPrompt?: string;
        alternativeLabel?: string;
        alternativePrompt?: string;
        error?: string;
      }>('/api/prompts/suggest-animo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt,
          classLevel,
          subject,
          backgroundColor,
          colorPalette,
          orientation,
          durationSec,
          aiProvider,
          arenaModel,
        }),
      });
      if (res.ok && res.data?.enhancedPrompt) {
        setAnimoPromptResult({
          assessment: res.data.assessment || '',
          enhancedPrompt: res.data.enhancedPrompt,
          alternativeLabel: res.data.alternativeLabel || 'Alternative Visual Approach',
          alternativePrompt: res.data.alternativePrompt || '',
        });
      } else {
        setAnimoPromptError(res.data?.error || res.error || 'Could not generate Animo prompt suggestion.');
      }
    } catch (err: unknown) {
      setAnimoPromptError(err instanceof Error ? err.message : 'Network error suggesting prompt.');
    } finally {
      setSuggestingAnimoPrompt(false);
    }
  };

  const handleRunAiCodeEditAndCheck = async (customInstruction?: string, libraryOverride?: CodeItem) => {
    if (!pythonCode.trim() || runningAiCodeEdit || isRendering) return;
    const effLib = libraryOverride || activeLibraryItem;
    setRunningAiCodeEdit(true);
    setAiCodeError(null);
    const previousSnapshot =
      lastValidPythonCodeRef.current && lastValidPythonCodeRef.current !== pythonCode
        ? lastValidPythonCodeRef.current
        : activeJob.pythonCode && activeJob.pythonCode !== pythonCode
        ? activeJob.pythonCode
        : undefined;
    try {
      const res = await fetchApiJson<{
        relevanceStatus?: 'aligned' | 'partial_drift' | 'unrelated_or_broken';
        relevanceSummary?: string;
        issuesDetected?: string[];
        mathAudit?: {
          status: 'sound' | 'minor_ambiguity' | 'math_error';
          summary: string;
          findings: string[];
        };
        visualAlternatives?: Array<{
          title: string;
          creatorStyle: string;
          description: string;
          aiEditInstruction: string;
        }>;
        editedCode?: string;
        sceneClassName?: string;
        editSummary?: string;
        shouldSuggestAnimoPrompt?: boolean;
        animoPromptSuggestion?: string;
        promptRationale?: string;
        libraryVersionId?: string;
        error?: string;
      }>('/api/python/ai-edit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: pythonCode,
          previousCode: previousSnapshot,
          editInstruction: (customInstruction ?? aiCodeInstruction).trim() || undefined,
          sceneName: selectedScene,
          orientation,
          backgroundColor,
          colorPalette,
          ongoingPlan: {
            prompt: prompt.trim() || undefined,
            topic: activeJob.topicIdentified || selectedTopicObj?.title,
            classLevel,
            subject,
            scenePlan: activeJob.scenePlan,
          },
          aiProvider,
          arenaModel,
          ...(effLib ? { libraryItemId: effLib.id } : {}),
        }),
      });
      if (res.ok && res.data?.editedCode) {
        if (effLib && res.data.libraryVersionId) {
          void fetchLibraryItem(effLib.id).then((d) => setActiveLibraryItem(d.item)).catch(() => {});
        }
        setAiCodeAnalysis({
          relevanceStatus: res.data.relevanceStatus || 'aligned',
          relevanceSummary: res.data.relevanceSummary || '',
          issuesDetected: res.data.issuesDetected || [],
          mathAudit: res.data.mathAudit,
          visualAlternatives: res.data.visualAlternatives || [],
          editedCode: res.data.editedCode,
          sceneClassName: res.data.sceneClassName || selectedScene,
          editSummary: res.data.editSummary || '',
          shouldSuggestAnimoPrompt: Boolean(res.data.shouldSuggestAnimoPrompt),
          animoPromptSuggestion: res.data.animoPromptSuggestion || '',
          promptRationale: res.data.promptRationale || '',
        });
      } else {
        setAiCodeError(res.data?.error || res.error || 'AI code analysis failed.');
      }
    } catch (err: unknown) {
      setAiCodeError(err instanceof Error ? err.message : 'Network error during AI code edit.');
    } finally {
      setRunningAiCodeEdit(false);
    }
  };

  const handleExportHighQuality = async (
    targetResolution: '720p' | '1080p' | '1440p' | '4k',
    targetFps: 30 | 60 = 30
  ) => {
    if (!activeJob.pythonCode || exportingQuality) return;
    setExportingQuality(targetResolution);
    setExportingFps(targetFps);
    setReadyExport(null);
    const fpsBadge = targetFps === 60 ? ' · 60FPS' : '';
    setExportProgressLabel(`Starting ${targetResolution.toUpperCase()}${fpsBadge} full-timing Manim vector render...`);
    try {
      const startRes = await fetchApiJson<{ jobId?: string; error?: string }>(
        '/api/jobs/export-quality',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code: activeJob.pythonCode,
            sceneName: activeJob.sceneClassName || selectedScene,
            resolution: targetResolution,
            fps: targetFps,
            orientation: activeJob.orientation,
            mode: activeJob.mode,
            title: activeJob.topicIdentified || activeJob.sceneClassName || 'math_animation',
            prompt,
            colorPalette,
            textScale,
            objectScale,
            includeBrandingOutro: activeJob.includeBrandingOutro ?? includeBrandingOutro,
            narrateBrandingOutro,
            voiceoverEnabled: Boolean(
              activeJob.hasVoiceover || activeJob.voiceoverWarning || voiceoverEnabled
            ),
            voiceoverVoice: activeJob.voiceoverVoice || voiceoverVoice,
            voiceoverLanguage: activeJob.voiceoverLanguage || voiceoverLanguage,
            voiceoverSpeed: activeJob.voiceoverSpeed ?? voiceoverSpeed,
            ttsNumberMode,
            preciseSync,
            watermark,
            voiceEngine: activeJob.voiceEngine || voiceEngine,
            ...(resolvedVoiceStudioUrl ? { voiceStudioUrl: resolvedVoiceStudioUrl } : {}),
            voiceStudioModel: activeJob.voiceStudioModel || voiceStudioModel,
            ...(activeJob.voiceStudioVoice || voiceStudioVoice
              ? { voiceStudioVoice: activeJob.voiceStudioVoice || voiceStudioVoice }
              : {}),
            sceneSegments: activeJob.sceneSegments,
            ...((activeJob.libraryItemId || activeLibraryItem?.id) ? { libraryItemId: activeJob.libraryItemId || activeLibraryItem?.id } : {}),
          }),
        }
      );
      if (!startRes.ok || !startRes.data?.jobId) {
        setExportProgressLabel(
          startRes.data?.error || startRes.error || 'Could not start high-resolution export.'
        );
        return;
      }
      const exportJobId = startRes.data.jobId;
      // Poll export job cleanly until completion
      for (let i = 0; i < 450; i++) {
        await waitMs(1500);
        const pollResp = await fetch(`/api/jobs/${exportJobId}`, { cache: 'no-store' });
        const { data, isHtml } = await parseJsonOrDetectHtml<JobPollResponse>(pollResp);
        if (isHtml) continue;
        if (pollResp.status === 404) {
          setExportProgressLabel('Export job expired on the server. Please click Render & Download again.');
          return;
        }
        if (!pollResp.ok || !data) continue;
        if (data.status === 'completed' && data.videoUrl) {
          const effFps = data.fps ?? targetFps;
          const exportFilename =
            data.filename ||
            `mathmotion_${targetResolution}${effFps === 60 ? '_60fps' : ''}.mp4`;
          setReadyExport({
            resolution: targetResolution,
            fps: effFps,
            videoUrl: data.videoUrl,
            filename: exportFilename,
          });
          setActiveJob((prev) => ({
            ...prev,
            videoUrl: data.videoUrl,
            filename: exportFilename,
            resolution: targetResolution,
            fps: effFps,
            fastPreview: false,
            hasVoiceover: data.hasVoiceover ?? prev.hasVoiceover,
            voiceoverVoice: data.voiceoverVoice || prev.voiceoverVoice,
            voiceoverLanguage: data.voiceoverLanguage || prev.voiceoverLanguage,
            voiceoverSpeed: data.voiceoverSpeed ?? prev.voiceoverSpeed,
            voiceoverScript: data.voiceoverScript || prev.voiceoverScript,
            voiceoverWarning: data.voiceoverWarning,
            voiceEngine: data.voiceEngine || prev.voiceEngine,
            voiceStudioModel: data.voiceStudioModel || prev.voiceStudioModel,
            voiceStudioVoice: data.voiceStudioVoice || prev.voiceStudioVoice,
            includeBrandingOutro: data.includeBrandingOutro ?? prev.includeBrandingOutro,
            sceneSegments: data.sceneSegments || prev.sceneSegments,
          }));
          setExportProgressLabel(
            data.voiceoverWarning
              ? `${targetResolution.toUpperCase()}${effFps === 60 ? ' · 60FPS' : ''} MP4 ready (${data.voiceoverWarning})`
              : `${targetResolution.toUpperCase()}${effFps === 60 ? ' · 60FPS' : ''} MP4 ready! Click "Save ${targetResolution.toUpperCase()}${effFps === 60 ? ' · 60FPS' : ''} MP4" if download did not start.`
          );
          await downloadMp4(data.videoUrl, exportFilename);
          return;
        }
        if (data.status === 'cancelled') {
          setExportProgressLabel('Export cancelled.');
          return;
        }
        if (data.status === 'failed') {
          setExportProgressLabel(data.error || `${targetResolution.toUpperCase()}${fpsBadge} export failed.`);
          return;
        }
        setExportProgressLabel(
          `${targetResolution.toUpperCase()}${fpsBadge} export: ${data.statusLabel || 'Rendering'}...`
        );
      }
      setExportProgressLabel('Export timed out waiting for completion.');
    } catch (err: unknown) {
      setExportProgressLabel(err instanceof Error ? err.message : 'High-res export error.');
    } finally {
      setExportingQuality(null);
    }
  };

  const handleApplyGlobalSpeed = async (speedMultiplier: number) => {
    if (!activeJob.videoUrl || applyingGlobalSpeed) return;
    setApplyingGlobalSpeed(true);
    try {
      const res = await fetchApiJson<{
        jobId?: string;
        videoUrl?: string;
        filename?: string;
        error?: string;
      }>('/api/jobs/apply-speed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          videoUrl: activeJob.videoUrl,
          speedMultiplier,
          title: activeJob.topicIdentified || activeJob.sceneClassName || 'math_animation',
          resolution: activeJob.resolution,
          ...(activeJob.fps ? { fps: activeJob.fps } : {}),
        }),
      });
      if (res.ok && res.data?.videoUrl) {
        setActiveJob((prev) => ({
          ...prev,
          videoUrl: res.data!.videoUrl,
          filename: res.data!.filename || prev.filename,
          autoCorrected: true,
          autoCorrectionSummary: `Video speed baked to ${speedMultiplier.toFixed(2)}x.`,
        }));
      }
    } finally {
      setApplyingGlobalSpeed(false);
    }
  };

  const handleApplySceneEdits = async (params: {
    targetSceneIndex: number;
    instruction: string;
    segments: SceneSegmentItem[];
  }) => {
    if (!activeJob.pythonCode || applyingSceneEdit || isRendering) return;
    setApplyingSceneEdit(true);
    try {
      const sceneEditFps =
        activeJob.fps || (renderFps !== 'auto' ? renderFps : undefined);
      const res = await fetchApiJson<{ jobId?: string; changeSummary?: string; error?: string }>(
        '/api/jobs/edit-scene',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code: activeJob.pythonCode,
            sceneName: activeJob.sceneClassName || selectedScene,
            targetSceneIndex: params.targetSceneIndex,
            instruction: params.instruction,
            sceneSegments: params.segments,
            resolution: activeJob.resolution || resolution,
            ...(sceneEditFps ? { fps: sceneEditFps } : {}),
            orientation: activeJob.orientation || orientation,
            backgroundColor,
            colorPalette,
            textScale,
            objectScale,
            mode: activeJob.mode,
            title: activeJob.topicIdentified || activeJob.sceneClassName,
            prompt,
            includeBrandingOutro: activeJob.includeBrandingOutro ?? includeBrandingOutro,
            narrateBrandingOutro,
            voiceoverEnabled: Boolean(activeJob.hasVoiceover ?? voiceoverEnabled),
            voiceoverVoice: activeJob.voiceoverVoice || voiceoverVoice,
            voiceoverLanguage: activeJob.voiceoverLanguage || voiceoverLanguage,
            voiceoverSpeed: activeJob.voiceoverSpeed ?? voiceoverSpeed,
            ttsNumberMode,
            preciseSync,
            watermark,
            voiceEngine: activeJob.voiceEngine || voiceEngine,
            ...(resolvedVoiceStudioUrl ? { voiceStudioUrl: resolvedVoiceStudioUrl } : {}),
            voiceStudioModel: activeJob.voiceStudioModel || voiceStudioModel,
            ...(activeJob.voiceStudioVoice || voiceStudioVoice
              ? { voiceStudioVoice: activeJob.voiceStudioVoice || voiceStudioVoice }
              : {}),
            aiProvider,
            arenaModel,
            ...((activeJob.libraryItemId || activeLibraryItem?.id) ? { libraryItemId: activeJob.libraryItemId || activeLibraryItem?.id } : {}),
          }),
        }
      );
      if (!res.ok || !res.data?.jobId) {
        throw new Error(res.data?.error || res.error || 'Could not start scene edit.');
      }
      startPollingJob(
        res.data.jobId,
        activeJob.mode,
        activeJob.orientation || orientation,
        activeJob.resolution || resolution
      );
    } finally {
      setApplyingSceneEdit(false);
    }
  };

  const handleRerenderVisualScale = () => {
    if (!activeJob.pythonCode || isRendering) return;
    void handleRenderDirectPython(
      activeJob.pythonCode,
      activeJob.sceneClassName || selectedScene,
      activeJob.mode
    );
  };

  const handleLoadCreatorTemplate = (tpl: CreatorTemplate) => {
    setMode('python');
    setPythonCode(tpl.code);
    lastValidPythonCodeRef.current = tpl.code;
    setSelectedScene(tpl.sceneClassName);
    setFixSuggestion(null);
    setAutoFixMessage(null);
    setAiCodeAnalysis(null);
    setAiCodeInstruction('Upgrade colors & smoothness with extra explanatory intuition labels');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleRenderCreatorTemplateHd = (tpl: CreatorTemplate) => {
    setMode('python');
    setPythonCode(tpl.code);
    lastValidPythonCodeRef.current = tpl.code;
    setSelectedScene(tpl.sceneClassName);
    setFixSuggestion(null);
    setAutoFixMessage(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    void handleRenderDirectPython(tpl.code, tpl.sceneClassName, 'python', '1080p');
  };

  const handleResetWorkspace = () => {
    if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
    pollOnceRef.current = null;
    persistActiveJobMeta(null);
    setPrompt('');
    setClarificationQuestion(null);
    setClarificationReply('');
    setAnimoPromptResult(null);
    setAnimoPromptError(null);
    setAiCodeAnalysis(null);
    setAiCodeError(null);
    setFixSuggestion(null);
    setActiveJob({
      ...INITIAL_JOB,
      mode: mode === 'python' ? 'python' : 'text',
      orientation,
      resolution,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDeleteProject = async (id: string) => {
    const resp = await fetch(`/api/projects/${id}`, { method: 'DELETE' });
    if (resp.ok) {
      const { data, isHtml } = await parseJsonOrDetectHtml<{ projects: RenderProjectRecord[] }>(resp);
      if (!isHtml && data) {
        const next = data.projects || [];
        setProjects(next);
        saveCachedProjects(next);
      }
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Offline Banner */}
      {!isOnline && (
        <div className="bg-amber-600 px-4 py-2 text-center text-xs font-medium text-white">
          <span className="inline-flex items-center gap-1.5">
            <WifiOff className="w-3.5 h-3.5" />
            <span>You are offline. Reconnect to render new Manim animations.</span>
          </span>
        </div>
      )}

      {/* Top Bar Contract: 3 zones separated by gap-8 + Android safe-area support */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 sm:gap-8 py-3 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] sm:px-6">
          <a
            href="#studio"
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            MathMotion Studio
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a href="#studio" className="hover:text-slate-900 hover:underline underline-offset-4 whitespace-nowrap shrink-0">
              Studio
            </a>
            {filteredTopics.length > 0 && (
              <a href="#curriculum" className="hover:text-slate-900 hover:underline underline-offset-4 whitespace-nowrap shrink-0">
                Nepal CDC Syllabus
              </a>
            )}
            <a href="#history" className="hover:text-slate-900 hover:underline underline-offset-4 whitespace-nowrap shrink-0">
              Recent Animations
            </a>
            <a href="#guide" className="hover:text-slate-900 hover:underline underline-offset-4 whitespace-nowrap shrink-0">
              Teacher Guide
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setVoiceQueueOpen(true)}
              title="Sequential Voice Queue (renders silent first, then voices within daily limit)"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 sm:px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 cursor-pointer whitespace-nowrap shrink-0"
            >
              <ListOrdered className="w-3.5 h-3.5 text-blue-700" />
              <span className="hidden sm:inline">Queue</span>
            </button>
            <button
              type="button"
              onClick={() => setDeviceStorageOpen(true)}
              title="On-device Android storage (offline videos, slides & scripts)"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 sm:px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 cursor-pointer whitespace-nowrap shrink-0"
            >
              <HardDrive className="w-3.5 h-3.5 text-emerald-700" />
              <span className="hidden sm:inline">Device</span>
              {deviceFileCount > 0 && (
                <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-slate-900 px-1 text-[10px] font-semibold text-white tabular-nums">
                  {deviceFileCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => openRenderDoctor(false)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 sm:px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
            >
              <Activity className="w-3.5 h-3.5 text-blue-700" />
              <span className="hidden sm:inline">Render Doctor</span>
            </button>
            <PWAInstallButton onNewLesson={handleResetWorkspace} />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl pt-4 pb-[calc(2rem+env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] sm:px-6 sm:py-8 space-y-10 sm:space-y-12">
        {/* Android / Mobile Quick-Jump Strip */}
        <nav
          aria-label="Mobile quick sections"
          className="flex md:hidden items-center gap-2 overflow-x-auto pb-1 text-xs font-medium text-slate-600"
        >
          <a
            href="#studio"
            className="inline-flex min-h-[38px] items-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-slate-800 whitespace-nowrap shrink-0"
          >
            Studio
          </a>
          {filteredTopics.length > 0 && (
            <a
              href="#curriculum"
              className="inline-flex min-h-[38px] items-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 whitespace-nowrap shrink-0"
            >
              Syllabus
            </a>
          )}
          <a
            href="#history"
            className="inline-flex min-h-[38px] items-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 whitespace-nowrap shrink-0"
          >
            Recent ({projects.length})
          </a>
          <a
            href="#guide"
            className="inline-flex min-h-[38px] items-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 whitespace-nowrap shrink-0"
          >
            Guide
          </a>
        </nav>

        {/* Backend Render Engine Availability Notice */}
        {isOnline && engineWarning && (
          <div
            className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-xs ${
              engineInstalling
                ? 'border-blue-200 bg-blue-50 text-blue-950'
                : 'border-amber-200 bg-amber-50 text-amber-950'
            }`}
          >
            {engineInstalling ? (
              <Loader2 className="w-4 h-4 text-blue-600 mt-0.5 shrink-0 animate-spin" />
            ) : (
              <AlertCircle className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" />
            )}
            <span>{engineWarning}</span>
          </div>
        )}

        {/* Studio Intro & Subject Settings */}
        <section id="studio" className="space-y-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 text-balance">
                Mathematics Animation Studio
              </h1>
              <p className="mt-1 text-sm sm:text-base text-slate-600">
                AI-powered text-to-Manim studio for Nepal CDC Class 8–10 &amp; 3Blue1Brown-style Higher Mathematics.
              </p>
            </div>

            {/* Creation Mode Tabs */}
            <div
              role="tablist"
              aria-label="Creation Mode"
              className="inline-flex w-full sm:w-auto rounded-xl border border-slate-200 bg-slate-100 p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'text'}
                onClick={() => {
                  setMode('text');
                  if (activeJob.status === 'idle') {
                    setActiveJob((p) => ({ ...p, mode: 'text' }));
                  }
                }}
                className={`flex-1 sm:flex-none inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === 'text'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Sparkles className="w-4 h-4" />
                <span>Text-to-Animation</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'python'}
                onClick={() => {
                  setMode('python');
                  if (activeJob.status === 'idle') {
                    setActiveJob((p) => ({ ...p, mode: 'python' }));
                  }
                }}
                className={`flex-1 sm:flex-none inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === 'python'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Code2 className="w-4 h-4" />
                <span>Python Code Mode</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'slides'}
                onClick={() => {
                  setMode('slides');
                  setSlideDeckRefreshSignal((n) => n + 1);
                }}
                className={`flex-1 sm:flex-none inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === 'slides'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Presentation className="w-4 h-4" />
                <span>Slides</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'editor'}
                onClick={() => {
                  if (!editorProjectId && projects.length > 0) {
                    const matched = activeJob.videoUrl
                      ? projects.find((p) => p.videoUrl === activeJob.videoUrl || p.id === activeJob.jobId)
                      : undefined;
                    setEditorProjectId(matched?.id || projects[0].id);
                  }
                  setMode('editor');
                  void fetchProjects();
                }}
                className={`flex-1 sm:flex-none inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === 'editor'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Film className="w-4 h-4" />
                <span>Editor</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'library'}
                onClick={() => setMode('library')}
                className={`flex-1 sm:flex-none inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === 'library'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <BookOpen className="w-4 h-4" />
                <span>Library</span>
              </button>
            </div>
          </div>

          {/* Subject Settings Bar (Visible in Text-to-Animation) */}
          {mode === 'text' && (
            <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap items-center gap-3">
                {/* Class / Level Selector */}
                <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
                  {(['Class 8', 'Class 9', 'Class 10', 'Higher Mathematics'] as ClassLevel[]).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => {
                        setClassLevel(lvl);
                        if (lvl === 'Class 8') {
                          setSubject('Compulsory Mathematics');
                        } else if (lvl === 'Higher Mathematics') {
                          if (subject !== 'Calculus & Real Analysis' && subject !== 'Linear Algebra & Complex') {
                            setSubject('Calculus & Real Analysis');
                          }
                        } else if (subject !== 'Compulsory Mathematics' && subject !== 'Optional Mathematics') {
                          setSubject('Compulsory Mathematics');
                        }
                      }}
                      className={`min-h-[40px] rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        classLevel === lvl
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>

                {/* Subject Selector */}
                <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
                  {(classLevel === 'Higher Mathematics'
                    ? (['Calculus & Real Analysis', 'Linear Algebra & Complex'] as SubjectType[])
                    : (['Compulsory Mathematics', 'Optional Mathematics'] as SubjectType[])
                  ).map((subj) => {
                    const disabledForClass8 = classLevel === 'Class 8' && subj === 'Optional Mathematics';
                    return (
                      <button
                        key={subj}
                        type="button"
                        disabled={disabledForClass8}
                        title={disabledForClass8 ? 'Optional Mathematics begins in Class 9' : undefined}
                        onClick={() => setSubject(subj)}
                        className={`min-h-[40px] rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                          disabledForClass8
                            ? 'text-slate-400 cursor-not-allowed'
                            : subject === subj
                            ? 'bg-white text-slate-900 shadow-sm cursor-pointer'
                            : 'text-slate-600 hover:text-slate-900 cursor-pointer'
                        }`}
                      >
                        {subj}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Optional Topic Selector */}
              {filteredTopics.length > 0 && (
                <div className="flex items-center gap-2 lg:min-w-[290px]">
                  <label htmlFor="topic-select" className="text-xs font-medium text-slate-500 whitespace-nowrap">
                    Topic:
                  </label>
                  <select
                    id="topic-select"
                    value={selectedTopicId}
                    onChange={(e) => setSelectedTopicId(e.target.value)}
                    className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 focus:border-blue-600 focus:outline-none"
                  >
                    <option value="">Auto-detect from description</option>
                    {filteredTopics.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.unit}: {t.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          {/* Main Workspace: Library, Full-Width Video Editor, or Two-Column Generator */}
          {mode === 'library' ? (
            <LibraryScreen
              currentEditorCode={pythonCode}
              currentEditorScene={selectedScene}
              currentEditorOrientation={orientation}
              activeLibraryItemId={activeLibraryItem?.id}
              onOpenInCodeMode={(item, version) => {
                applyLibraryItemToWorkspace(item, version, { switchToPython: true });
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onOpenInEditor={(item) => {
                const matched = projects.find(
                  (p) => p.libraryItemId === item.id || (item.lastVideoUrl && p.videoUrl === item.lastVideoUrl)
                );
                if (matched) {
                  openProjectInEditor(matched.id);
                } else {
                  setAutoFixIsError(true);
                  setAutoFixMessage(`"${item.name}" has not been rendered into the Video Editor yet. Click Render first.`);
                  void fetchLibraryItem(item.id)
                    .then((res) => {
                      if (res.currentVersion) {
                        applyLibraryItemToWorkspace(res.item, res.currentVersion, { switchToPython: true });
                      }
                    })
                    .catch(() => {});
                }
              }}
              onRenderAgain={(item, version) => {
                applyLibraryItemToWorkspace(item, version, { switchToPython: true });
                window.scrollTo({ top: 0, behavior: 'smooth' });
                void handleRenderDirectPython(
                  version.code,
                  item.sceneClassName || selectedScene,
                  'python',
                  undefined,
                  undefined,
                  item
                );
              }}
              onActiveItemChanged={(item, version) => {
                if (activeLibraryItem?.id === item.id) {
                  setActiveLibraryItem(item);
                  if (version) {
                    setPythonCode(version.code);
                    lastSyncedLibraryCodeRef.current = version.code;
                  }
                }
              }}
              onActiveItemDeleted={(deletedId) => {
                if (activeLibraryItem?.id === deletedId) {
                  setActiveLibraryItem(null);
                  lastSyncedLibraryCodeRef.current = '';
                }
              }}
            />
          ) : mode === 'slides' ? (
            <SlidePresenterWorkspace
              activeDeckId={activeSlideDeckId}
              onSelectDeckId={setActiveSlideDeckId}
              refreshSignal={slideDeckRefreshSignal}
              onLoadTemplateCode={(tpl) => {
                pushPythonHistory(pythonCode);
                setPythonCode(tpl.code);
                lastValidPythonCodeRef.current = tpl.code;
                setSelectedScene(tpl.sceneClassName);
                setActiveLibraryItem(null);
                setUnlinkedCodeImported(false);
                setMode('python');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onEditDeckCode={(code, sceneClassName) => {
                pushPythonHistory(pythonCode);
                setPythonCode(code);
                lastValidPythonCodeRef.current = code;
                setSelectedScene(sceneClassName);
                setMode('python');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          ) : mode === 'editor' ? (
            <VideoEditorWorkspace
              projects={projects}
              activeProjectId={editorProjectId}
              onSelectProjectId={setEditorProjectId}
              onProjectCreated={(created) => {
                setProjects((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
                setEditorProjectId(created.id);
                void fetchProjects();
              }}
              onProjectExported={() => {
                void fetchProjects();
              }}
              onOpenLibraryItem={(libId) => {
                setLibraryHistoryItemId(libId);
              }}
            />
          ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
            {/* Left Column: Input Deck */}
            <div className="lg:col-span-6 space-y-5">
              {mode === 'text' ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <label
                        htmlFor="animation-prompt"
                        className="block text-sm font-semibold text-slate-900"
                      >
                        Describe your mathematics animation
                      </label>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={isRendering}
                          onClick={() => setLibraryPickerState({ open: true, initialTab: 'all' })}
                          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 py-1 text-xs font-medium text-indigo-800 hover:bg-indigo-100/80 disabled:opacity-45 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <FolderOpen className="w-3.5 h-3.5" />
                          <span>Use saved code</span>
                        </button>
                        <button
                          type="button"
                          disabled={isRendering}
                          onClick={() => setNotebookImportOpen(true)}
                          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-45 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Camera className="w-3.5 h-3.5 text-blue-700" />
                          <span>Import notebook photo</span>
                        </button>
                        <button
                          type="button"
                          disabled={!prompt.trim() || suggestingAnimoPrompt || isRendering}
                          onClick={() => void handleSuggestAnimoPrompt()}
                          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-1 text-xs font-medium text-blue-800 hover:bg-blue-100/80 disabled:opacity-45 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {suggestingAnimoPrompt ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Sparkles className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {suggestingAnimoPrompt ? 'Enhancing...' : 'Suggest Animo Prompt'}
                          </span>
                        </button>
                      </div>
                    </div>
                    <textarea
                      id="animation-prompt"
                      value={prompt}
                      onChange={(e) => {
                        setPrompt(e.target.value);
                        setAnimoPromptError(null);
                      }}
                      rows={5}
                      placeholder="Describe the mathematical animation you want to create, or tap a 3Blue1Brown / Animo preset below..."
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-base leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
                    />
                  </div>

                  {/* Vibe Coding Box (Pre-code idea helper & Post-code surgical diff editor) */}
                  <VibeCodingPanel
                    scopeKey={`idea_${selectedTopicId || activeJob.sceneClassName || 'default'}`}
                    code={activeJob.pythonCode || ''}
                    sceneName={activeJob.sceneClassName || selectedScene}
                    prompt={prompt}
                    classLevel={classLevel}
                    subject={subject}
                    topic={selectedTopicObj?.title}
                    palette={colorPalette}
                    backgroundColor={backgroundColor}
                    orientation={orientation}
                    durationSec={durationSec}
                    voiceoverLanguage={voiceoverLanguage}
                    chapters={extractChaptersFromCode(
                      activeJob.pythonCode || '',
                      qualityPreset,
                      doctorReport?.benchmark?.secondsPerVideoSecond?.[qualityPreset]
                    )}
                    isRendering={isRendering}
                    onApplyPrompt={(nextPrompt) => {
                      setPrompt(nextPrompt);
                      setComplexity('Detailed step-by-step');
                      if (durationSec < 60) setDurationSec(60);
                    }}
                    onApplyPatchedCode={(nextCode, nextScene, summary) => {
                      setPythonCode(nextCode);
                      lastValidPythonCodeRef.current = nextCode;
                      if (nextScene) setSelectedScene(nextScene);
                      setActiveJob((prev) => ({
                        ...prev,
                        pythonCode: nextCode,
                        ...(nextScene ? { sceneClassName: nextScene } : {}),
                        ...(summary ? { autoCorrectionSummary: summary } : {}),
                      }));
                    }}
                    onPreviewChapters={(chapterIds, updatedCode) => {
                      void handleRenderChapters(
                        updatedCode,
                        activeJob.sceneClassName || selectedScene,
                        'text',
                        undefined,
                        chapterIds,
                        true
                      );
                    }}
                    aiProvider={aiProvider}
                    arenaModel={arenaModel}
                    arenaModels={arenaModels}
                    arenaConfigured={arenaConfigured}
                    onChangeAiProvider={setAiProvider}
                    onChangeArenaModel={setArenaModel}
                    onRefreshArenaModels={() => void fetchAiProviders(true)}
                  />

                  {animoPromptError && (
                    <p className="text-xs text-red-700">{animoPromptError}</p>
                  )}

                  {animoPromptResult && (
                    <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3.5 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-semibold text-slate-900">
                            Animo &amp; 3Blue1Brown Prompt Suggestion
                          </p>
                          <p className="mt-0.5 text-xs text-slate-600 leading-relaxed">
                            {animoPromptResult.assessment}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setAnimoPromptResult(null)}
                          className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
                        >
                          Dismiss
                        </button>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-white p-2.5 text-xs text-slate-700 leading-relaxed">
                        {animoPromptResult.enhancedPrompt}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setPrompt(animoPromptResult.enhancedPrompt);
                            setComplexity('Detailed step-by-step');
                            if (durationSec < 60) setDurationSec(60);
                            setAnimoPromptResult(null);
                          }}
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap cursor-pointer"
                        >
                          Use Enhanced Prompt
                        </button>
                        {animoPromptResult.alternativePrompt && (
                          <button
                            type="button"
                            onClick={() => {
                              setPrompt(animoPromptResult.alternativePrompt);
                              setComplexity('Detailed step-by-step');
                              if (durationSec < 60) setDurationSec(60);
                              setAnimoPromptResult(null);
                            }}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                          >
                            Use {animoPromptResult.alternativeLabel}
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Quick Format (Portrait / Landscape), Language & Duration (Seconds / Minutes) Bar */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Video Format
                      </span>
                      <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
                        <button
                          type="button"
                          onClick={() => setOrientation('16:9')}
                          className={`min-h-[38px] rounded-lg px-2 text-xs font-medium transition-colors cursor-pointer ${
                            orientation === '16:9'
                              ? 'bg-white text-slate-900 shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          16:9 Landscape
                        </button>
                        <button
                          type="button"
                          onClick={() => setOrientation('9:16')}
                          className={`min-h-[38px] rounded-lg px-2 text-xs font-medium transition-colors cursor-pointer ${
                            orientation === '9:16'
                              ? 'bg-white text-slate-900 shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          9:16 Portrait
                        </button>
                      </div>
                    </div>

                    <div>
                      <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Explanation Language
                      </span>
                      <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
                        <button
                          type="button"
                          onClick={() => {
                            setVoiceoverLanguage('English');
                            if (/nepali/i.test(language)) {
                              setLanguage('English');
                            }
                          }}
                          className={`min-h-[38px] rounded-lg px-2 text-xs font-medium transition-colors cursor-pointer ${
                            voiceoverLanguage === 'English'
                              ? 'bg-white text-slate-900 shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          English
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setVoiceoverLanguage('Nepali');
                            setLanguage('Nepali (Natural Nepali explanation with English technical terms)');
                          }}
                          className={`min-h-[38px] rounded-lg px-2 text-xs font-medium transition-colors cursor-pointer ${
                            voiceoverLanguage === 'Nepali'
                              ? 'bg-white text-slate-900 shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          नेपाली + Eng Terms
                        </button>
                      </div>
                    </div>

                    <div>
                      <label htmlFor="quick-duration" className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Duration (Sec / Min)
                      </label>
                      <select
                        id="quick-duration"
                        value={isCustomDuration ? 'custom' : String(durationSec)}
                        onChange={(e) => {
                          if (e.target.value === 'custom') {
                            setIsCustomDuration(true);
                            const parsed = Number.parseFloat(customMinutesInput);
                            const mins = Number.isFinite(parsed) && parsed > 0 ? parsed : 2;
                            setDurationSec(Math.min(600, Math.max(15, Math.round(mins * 60))));
                          } else {
                            setIsCustomDuration(false);
                            setDurationSec(Number(e.target.value));
                          }
                        }}
                        className="min-h-[46px] w-full rounded-xl border border-slate-200 bg-slate-100 px-3 text-xs font-medium text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                      >
                        {DURATION_PRESETS.map((opt) => (
                          <option key={opt.value} value={String(opt.value)}>
                            {opt.label}
                          </option>
                        ))}
                        <option value="custom">Custom (minutes)…</option>
                      </select>
                    </div>
                  </div>
                  {isCustomDuration && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
                      <label htmlFor="custom-minutes-quick" className="text-xs font-medium text-slate-700">
                        Custom duration in minutes (0.25 – 10 min):
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          id="custom-minutes-quick"
                          type="number"
                          min={0.25}
                          max={10}
                          step={0.25}
                          value={customMinutesInput}
                          onChange={(e) => {
                            const raw = e.target.value;
                            setCustomMinutesInput(raw);
                            const val = Number.parseFloat(raw);
                            if (Number.isFinite(val) && val > 0) {
                              setDurationSec(Math.min(600, Math.max(15, Math.round(val * 60))));
                            }
                          }}
                          className="min-h-[38px] w-24 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-900 focus:border-blue-600 focus:outline-none"
                        />
                        <span className="text-xs text-slate-600 font-medium">
                          min ({formatDurationLabel(durationSec)})
                        </span>
                      </div>
                    </div>
                  )}
                  {voiceoverLanguage === 'Nepali' && (
                    <p className="text-[11px] text-blue-800 bg-blue-50/70 border border-blue-100 rounded-lg px-3 py-2">
                      Explains naturally in spoken Nepali while keeping mathematical &amp; technical terms in English (available in both 16:9 Landscape and 9:16 Portrait).
                    </p>
                  )}

                  {/* Notebook Detail Level & Pattern Controls */}
                  {(() => {
                    const detectedPlaybook = detectTopicPlaybook(prompt, selectedTopicObj?.title);
                    const durEstimate = estimateNotebookVideoDuration(
                      detailLevel,
                      detectedPlaybook,
                      enabledPatterns
                    );
                    const savedNotes = loadChapterTeacherNotes(detectedPlaybook);
                    return (
                      <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <BookOpen className="w-4 h-4 text-blue-700 shrink-0" />
                            <div>
                              <span className="text-xs font-semibold text-slate-900">
                                Notebook Detail Level
                              </span>
                              <p className="text-[11px] text-slate-500">
                                {durEstimate.label}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setShowPatternToggles((v) => !v)}
                            className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                          >
                            <span>Patterns ({enabledPatterns.length}/16)</span>
                            {showPatternToggles ? (
                              <ChevronUp className="w-3 h-3" />
                            ) : (
                              <ChevronDown className="w-3 h-3" />
                            )}
                          </button>
                        </div>

                        <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-200/70 p-1">
                          {(
                            [
                              { id: 'standard', label: 'Standard' },
                              { id: 'notebook', label: 'Notebook' },
                              { id: 'exam_revision', label: 'Exam Revision' },
                            ] as const
                          ).map((lvl) => (
                            <button
                              key={lvl.id}
                              type="button"
                              onClick={() => setDetailLevel(lvl.id)}
                              className={`min-h-[34px] rounded-lg px-2 text-xs font-medium transition-colors cursor-pointer ${
                                detailLevel === lvl.id
                                  ? 'bg-white text-slate-900 shadow-xs'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              {lvl.label}
                            </button>
                          ))}
                        </div>

                        {showPatternToggles && (
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-1">
                            {ALL_PATTERN_IDS.map((pid) => {
                              const active = enabledPatterns.includes(pid);
                              const meta = NOTEBOOK_PATTERN_META[pid];
                              return (
                                <button
                                  key={pid}
                                  type="button"
                                  title={meta.description}
                                  onClick={() => {
                                    setEnabledPatterns((prev) =>
                                      prev.includes(pid)
                                        ? prev.filter((id) => id !== pid)
                                        : [...prev, pid]
                                    );
                                  }}
                                  className={`rounded-lg border px-2 py-1 text-left text-[11px] font-medium transition-colors cursor-pointer ${
                                    active
                                      ? 'border-blue-300 bg-blue-50 text-blue-900'
                                      : 'border-slate-200 bg-white text-slate-500'
                                  }`}
                                >
                                  <span className="font-mono font-semibold">{pid}</span>{' '}
                                  {meta.shortName}
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {savedNotes.length > 0 && (
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-blue-200 bg-white px-2.5 py-1.5 text-[11px]">
                            <span className="text-slate-700">
                              {savedNotes.length} saved Teacher’s Pen note(s) for{' '}
                              <strong className="font-mono">{detectedPlaybook}</strong>
                            </span>
                            <button
                              type="button"
                              onClick={() => setTeacherNotes(savedNotes)}
                              className="font-semibold text-blue-700 hover:underline cursor-pointer"
                            >
                              Attach saved notes
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* PDF Animation Color Palette Swatch Picker (Light Mode Default) */}
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-700">
                        Color Palette ({STUDIO_COLOR_PALETTES[colorPalette].name})
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {STUDIO_COLOR_PALETTES[colorPalette].tag}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {PDF_PALETTE_LIST.map((pal) => {
                        const isSelected = pal.id === colorPalette;
                        return (
                          <button
                            key={pal.id}
                            type="button"
                            onClick={() => selectColorPalette(pal.id)}
                            className={`flex flex-col items-start gap-1.5 rounded-xl border p-2 text-left transition-colors cursor-pointer ${
                              isSelected
                                ? 'border-blue-600 bg-blue-50/70'
                                : 'border-slate-200 bg-white hover:bg-slate-50'
                            }`}
                          >
                            <div className="flex w-full items-center justify-between gap-1">
                              <div className="flex items-center gap-1">
                                <span
                                  className="h-3.5 w-3.5 rounded-sm border border-slate-300"
                                  style={{ backgroundColor: pal.bg }}
                                />
                                <span
                                  className="h-3.5 w-3.5 rounded-sm"
                                  style={{ backgroundColor: pal.secondary }}
                                />
                                <span
                                  className="h-3.5 w-3.5 rounded-sm"
                                  style={{ backgroundColor: pal.highlight }}
                                />
                                <span
                                  className="h-3.5 w-3.5 rounded-sm"
                                  style={{ backgroundColor: pal.result }}
                                />
                              </div>
                              <span className="text-[10px] font-mono text-slate-400">
                                {pal.mode === 'light' ? 'Light' : 'Dark'}
                              </span>
                            </div>
                            <span className="text-[11px] font-medium text-slate-800 line-clamp-1">
                              {pal.name}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* AI Voiceover, Curiosity Hook & Branding Outro Options */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Volume2 className="w-4 h-4 text-blue-700 shrink-0" />
                        <div>
                          <p className="text-xs font-semibold text-slate-900">
                            Natural AI Voiceover (Boy · Girl · Adult · Elder)
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Narrates every scene naturally with optional curiosity hook
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={voiceoverEnabled}
                        onClick={() => {
                          userToggledVoiceoverRef.current = true;
                          setVoiceoverEnabled((v) => {
                            const next = !v;
                            if (next) setNarrateBrandingOutro(true);
                            return next;
                          });
                        }}
                        className={`min-h-[36px] rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                          voiceoverEnabled
                            ? 'bg-blue-700 text-white'
                            : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {voiceoverEnabled ? 'Voiceover: ON' : 'Voiceover: OFF'}
                      </button>
                    </div>

                    {voiceoverEnabled && (
                      <div className="space-y-3 border-t border-slate-200/80 pt-2.5">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div className="flex flex-col gap-1">
                            <label htmlFor="voice-lang-select" className="text-[11px] font-medium text-slate-600">
                              Voiceover Language
                            </label>
                            <select
                              id="voice-lang-select"
                              value={voiceoverLanguage}
                              onChange={(e) => {
                                const nextLang = e.target.value as 'English' | 'Nepali';
                                setVoiceoverLanguage(nextLang);
                                setLanguage(
                                  nextLang === 'Nepali'
                                    ? 'Nepali (Natural Nepali explanation with English technical terms)'
                                    : 'English'
                                );
                              }}
                              className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800"
                            >
                              <option value="English">English — Clear Teacher</option>
                              <option value="Nepali">Nepali (नेपाली + English Terms)</option>
                            </select>
                          </div>
                          <div className="flex flex-col gap-1">
                            <label htmlFor="voice-select" className="text-[11px] font-medium text-slate-600">
                              Narrator Persona
                            </label>
                            <div className="flex items-center gap-1.5">
                              <select
                                id="voice-select"
                                value={voiceoverVoice}
                                onChange={(e) =>
                                  setVoiceoverVoice(normalizeVoicePersona(e.target.value))
                                }
                                className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800"
                              >
                                {VOICE_PERSONA_LIST.map((vp) => (
                                  <option key={vp.id} value={vp.id}>
                                    {vp.shortLabel}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                disabled={previewingVoice}
                                onClick={() => void handlePreviewVoice()}
                                className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                              >
                                {previewingVoice ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Volume2 className="w-3.5 h-3.5 text-blue-700" />
                                )}
                                <span>Preview</span>
                              </button>
                            </div>
                          </div>
                        </div>

                        <div className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <label
                              htmlFor="voice-speed-slider"
                              className="text-[11px] font-semibold text-slate-700"
                            >
                              Voiceover Speed ({VOICE_SPEED_MIN}x – {VOICE_SPEED_MAX}x)
                            </label>
                            <span className="rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-800 tabular-nums">
                              {VOICE_SPEED_OPTIONS.find((opt) => Math.abs(opt.value - voiceoverSpeed) < 0.001)?.label ??
                                formatVoiceSpeed(voiceoverSpeed)}
                            </span>
                          </div>
                          <input
                            id="voice-speed-slider"
                            aria-label="Voiceover Speed"
                            type="range"
                            min={VOICE_SPEED_MIN}
                            max={VOICE_SPEED_MAX}
                            step={VOICE_SPEED_STEP}
                            value={voiceoverSpeed}
                            onChange={(e) => handleSelectVoiceoverSpeed(e.target.value)}
                            className="w-full accent-blue-700 cursor-pointer"
                          />
                          <div className="flex flex-wrap items-center justify-between gap-1">
                            {VOICE_SPEED_PRESETS.map((preset) => {
                              const active = Math.abs(voiceoverSpeed - preset) < 0.01;
                              return (
                                <button
                                  key={preset}
                                  type="button"
                                  onClick={() => handleSelectVoiceoverSpeed(preset)}
                                  className={`min-h-[26px] rounded-md px-2 py-0.5 text-[10px] font-semibold tabular-nums transition-colors cursor-pointer ${
                                    active
                                      ? 'bg-blue-700 text-white'
                                      : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                                  }`}
                                >
                                  {formatVoiceSpeed(preset)}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <label
                              htmlFor="prompt-voice-engine-select"
                              className="text-[11px] font-semibold text-slate-700"
                            >
                              Voice Engine (Consistent Across Scenes)
                            </label>
                            <span
                              className={`text-[11px] font-medium ${
                                voiceStudioStatus.available ? 'text-emerald-700' : 'text-slate-500'
                              }`}
                            >
                              {voiceStudioStatus.statusLabel}
                            </span>
                          </div>
                          <select
                            id="prompt-voice-engine-select"
                            value={voiceEngine}
                            onChange={(e) => setVoiceEngine(normalizeVoiceEngine(e.target.value))}
                            className="min-h-[36px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800"
                          >
                            {VOICE_ENGINE_OPTIONS.map((opt) => (
                              <option key={opt.id} value={opt.id}>
                                {opt.label} — {opt.description}
                              </option>
                            ))}
                          </select>

                          {(voiceEngine === 'voice_studio' || voiceEngine === 'auto') && (
                            <div className="space-y-2 border-t border-slate-100 pt-2">
                              <div className="flex items-center gap-1.5">
                                <input
                                  aria-label="VoiceStudio Server URL"
                                  type="url"
                                  value={voiceStudioUrl}
                                  onChange={(e) => setVoiceStudioUrl(e.target.value)}
                                  placeholder={`VoiceStudio URL (default ${DEFAULT_VOICE_STUDIO_URL})`}
                                  className="min-h-[34px] flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-800 placeholder:text-slate-400"
                                />
                                <button
                                  type="button"
                                  disabled={voiceStudioStatus.loading}
                                  onClick={() => void fetchVoiceProviders(voiceStudioUrl, true)}
                                  className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
                                >
                                  {voiceStudioStatus.loading ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <RefreshCw className="w-3.5 h-3.5 text-blue-700" />
                                  )}
                                  <span>Test</span>
                                </button>
                              </div>
                              {voiceStudioUrlInvalid && (
                                <p className="text-[11px] text-red-700">
                                  Enter a valid http:// or https:// endpoint without embedded credentials.
                                </p>
                              )}
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <div className="flex flex-col gap-1">
                                  <label
                                    htmlFor="prompt-vs-model"
                                    className="text-[10px] font-medium text-slate-500"
                                  >
                                    VoiceStudio Model
                                  </label>
                                  <select
                                    id="prompt-vs-model"
                                    value={voiceStudioModel}
                                    onChange={(e) =>
                                      setVoiceStudioModel(normalizeVoiceStudioModel(e.target.value))
                                    }
                                    className="min-h-[34px] w-full rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-800"
                                  >
                                    {Array.from(
                                      new Set([
                                        ...VOICE_STUDIO_MODELS.map((m) => m.id),
                                        ...voiceStudioStatus.models,
                                      ])
                                    ).map((modelId) => {
                                      const spec = VOICE_STUDIO_MODELS.find((m) => m.id === modelId);
                                      return (
                                        <option key={modelId} value={modelId}>
                                          {spec ? spec.label : modelId}
                                        </option>
                                      );
                                    })}
                                  </select>
                                </div>
                                <div className="flex flex-col gap-1">
                                  <label
                                    htmlFor="prompt-vs-voice"
                                    className="text-[10px] font-medium text-slate-500"
                                  >
                                    VoiceStudio Voice ID
                                  </label>
                                  <select
                                    id="prompt-vs-voice"
                                    value={voiceStudioVoice}
                                    onChange={(e) =>
                                      setVoiceStudioVoice(
                                        e.target.value ? normalizeVoiceStudioVoice(e.target.value) : ''
                                      )
                                    }
                                    className="min-h-[34px] w-full rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-800"
                                  >
                                    <option value="">
                                      Match Persona ({VOICE_PERSONAS[voiceoverVoice].voiceStudioVoice})
                                    </option>
                                    {(voiceStudioStatus.voices.length > 0
                                      ? voiceStudioStatus.voices.map((v) => ({
                                          id: v.id,
                                          label: v.language ? `${v.name} (${v.language})` : v.name,
                                        }))
                                      : Array.from(
                                          new Set(VOICE_PERSONA_LIST.map((p) => p.voiceStudioVoice))
                                        ).map((id) => ({ id, label: id }))
                                    ).map((v) => (
                                      <option key={v.id} value={v.id}>
                                        {v.label}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold text-slate-700">
                              Number Pronunciation in TTS
                            </span>
                            <button
                              type="button"
                              disabled={testingNumberVoice || previewingVoice}
                              onClick={() => void handleTestNumberVoice()}
                              className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 text-[11px] font-medium text-blue-900 hover:bg-blue-100 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                            >
                              {testingNumberVoice ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Volume2 className="w-3 h-3 text-blue-700" />
                              )}
                              <span>Test number voice</span>
                            </button>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={() => setTtsNumberMode('latin')}
                              className={`min-h-[32px] rounded-md border px-2 text-left text-[11px] cursor-pointer ${
                                ttsNumberMode === 'latin'
                                  ? 'border-blue-600 bg-blue-50 text-blue-950 font-semibold'
                                  : 'border-slate-200 bg-slate-50 text-slate-700'
                              }`}
                            >
                              Latin English words (&ldquo;seven&rdquo;)
                            </button>
                            <button
                              type="button"
                              onClick={() => setTtsNumberMode('devanagari_phonetic')}
                              className={`min-h-[32px] rounded-md border px-2 text-left text-[11px] cursor-pointer ${
                                ttsNumberMode === 'devanagari_phonetic'
                                  ? 'border-blue-600 bg-blue-50 text-blue-950 font-semibold'
                                  : 'border-slate-200 bg-slate-50 text-slate-700'
                              }`}
                            >
                              Devanagari phonetic (&ldquo;सेभेन&rdquo;)
                            </button>
                          </div>
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 space-y-1.5">
                          <label className="block text-[11px] font-semibold text-slate-700">
                            If the voice limit is reached
                          </label>
                          <select
                            aria-label="If the voice limit is reached"
                            value={voiceLimitPolicy}
                            onChange={(e) => setVoiceLimitPolicy(normalizeVoiceLimitPolicy(e.target.value))}
                            className="w-full min-h-[34px] rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-800"
                          >
                            {VOICE_LIMIT_POLICY_OPTIONS.map((opt) => (
                              <option key={opt.id} value={opt.id}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                          <p className="text-[10px] text-slate-500">
                            {VOICE_LIMIT_POLICY_OPTIONS.find((o) => o.id === voiceLimitPolicy)?.description}
                          </p>
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 space-y-2">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                              Voice request mode
                            </label>
                            <select
                              aria-label="Voice request mode"
                              value={voiceRequestMode}
                              onChange={(e) => setVoiceRequestMode(normalizeVoiceRequestMode(e.target.value))}
                              className="w-full min-h-[34px] rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-800"
                            >
                              {VOICE_REQUEST_MODE_OPTIONS.map((opt) => (
                                <option key={opt.id} value={opt.id}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                            <p className="mt-1 text-[10px] text-slate-500">
                              {VOICE_REQUEST_MODE_OPTIONS.find((o) => o.id === voiceRequestMode)?.description}
                            </p>
                          </div>
                          <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100">
                            <label className="text-[11px] font-medium text-slate-700">
                              My daily request limit
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={10000}
                              aria-label="My daily request limit"
                              value={dailyVoiceLimit}
                              onChange={(e) => setDailyVoiceLimit(normalizeDailyVoiceRequestLimit(e.target.value))}
                              className="w-20 min-h-[30px] rounded-md border border-slate-200 bg-slate-50 px-2 text-xs text-right tabular-nums text-slate-800"
                            />
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[10px] text-slate-600 tabular-nums">
                              Used today: {voiceUsageToday?.usedRequests ?? 0} / {dailyVoiceLimit} (resets midnight Asia/Kathmandu)
                            </span>
                            <button
                              type="button"
                              disabled={voiceRequestPreviewBusy}
                              onClick={() => void handlePreviewVoiceRequests()}
                              className="inline-flex min-h-[28px] items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-blue-900 hover:bg-blue-100 disabled:opacity-50 cursor-pointer"
                            >
                              {voiceRequestPreviewBusy ? 'Counting…' : 'Preview request count'}
                            </button>
                          </div>
                          {voiceRequestPreview && (
                            <p
                              className={`rounded-md border px-2 py-1.5 text-[11px] ${
                                voiceRequestPreview.enoughQuota
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                                  : 'border-amber-200 bg-amber-50 text-amber-950'
                              }`}
                            >
                              {voiceRequestPreview.message}
                            </p>
                          )}
                        </div>
                        {voicePreviewNote && (
                          <p className="text-[11px] text-slate-600">{voicePreviewNote}</p>
                        )}
                        {voicePreviewError && (
                          <p className="text-[11px] text-red-700">{voicePreviewError}</p>
                        )}
                        {includeBrandingOutro && (
                          <div className="flex items-center justify-between gap-2 rounded-lg border border-blue-100 bg-white/80 px-2.5 py-2">
                            <span className="text-[11px] font-medium text-slate-700">
                              Narrate Branding Outro (Follow Math&apos;s Stuff, Comment, Like &amp; Share)
                            </span>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={narrateBrandingOutro}
                              onClick={() => setNarrateBrandingOutro((v) => !v)}
                              className={`min-h-[30px] rounded-md px-2.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                                narrateBrandingOutro
                                  ? 'bg-blue-700 text-white'
                                  : 'border border-slate-200 bg-white text-slate-600'
                              }`}
                            >
                              {narrateBrandingOutro ? 'ON (Default)' : 'OFF'}
                            </button>
                          </div>
                        )}
                        <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2">
                          <div>
                            <p className="text-[11px] font-semibold text-slate-800">
                              Precise sync (two-pass mark muxing)
                            </p>
                            <p className="text-[10px] text-slate-500">
                              Places every voice sentence at its measured Manim mark() timestamp with FFmpeg
                            </p>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-label="Toggle Precise sync"
                            aria-checked={preciseSync}
                            onClick={() => setPreciseSync((v) => !v)}
                            className={`min-h-[30px] shrink-0 rounded-md px-2.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                              preciseSync
                                ? 'bg-blue-700 text-white'
                                : 'border border-slate-200 bg-slate-50 text-slate-600'
                            }`}
                          >
                            {preciseSync ? 'ON' : 'OFF'}
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-2.5">
                      <div>
                        <p className="text-xs font-semibold text-slate-900">
                          Curiosity Hook Opener (&ldquo;के तपाईंलाई थाहा छ?...&rdquo; / &ldquo;Did you know?...&rdquo;)
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Opens every lesson with an engaging real-world curiosity question before proving the theorem
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={includeHookIntro}
                        onClick={() => setIncludeHookIntro((v) => !v)}
                        className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                          includeHookIntro
                            ? 'bg-blue-700 text-white'
                            : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {includeHookIntro ? 'Hook: ON' : 'Hook: OFF'}
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-2.5">
                      <div>
                        <p className="text-xs font-semibold text-slate-900">
                          Ending Outro: Follow Math&apos;s Stuff
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Animated Follow Math&apos;s Stuff, Comment, Like &amp; Share buttons at the end
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={includeBrandingOutro}
                        onClick={() => setIncludeBrandingOutro((v) => !v)}
                        className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                          includeBrandingOutro
                            ? 'bg-emerald-700 text-white'
                            : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {includeBrandingOutro ? 'Outro: ON' : 'Outro: OFF'}
                      </button>
                    </div>
                  </div>

                  {/* Quality Preset & Pre-Render Estimate Gate (Quick check default) */}
                  <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900">Render Quality</span>
                      <span className="text-[11px] font-medium text-slate-600 tabular-nums">
                        Est. render: <strong>{formatEstimateDuration(lessonEstimateAssessment.estRenderSeconds)}</strong> /{' '}
                        {formatEstimateDuration(lessonEstimateAssessment.timeoutLimitSec)} limit
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['quick', 'preview', 'final'] as RenderQualityPreset[]).map((pid) => {
                        const spec = RENDER_QUALITY_PRESETS[pid];
                        const active = qualityPreset === pid;
                        return (
                          <button
                            key={pid}
                            type="button"
                            onClick={() => selectQualityPreset(pid)}
                            className={`rounded-lg border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                              active
                                ? 'border-blue-600 bg-blue-50 text-blue-950'
                                : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            <span className="block text-xs font-semibold">{spec.label}</span>
                            <span className="block text-[10px] text-slate-500">
                              {spec.resolution} · {spec.fps}fps{spec.voiceoverDefault ? ' · Voice' : ''}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    {lessonEstimateAssessment.autoChapterMode && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-950">
                        <span>
                          <strong>This lesson is long. Rendering in chapters.</strong>{' '}
                          <span className="tabular-nums">
                            ({Math.round(lessonEstimateAssessment.ratioOfLimit * 100)}% of service limit)
                          </span>
                        </span>
                        <label className="inline-flex items-center gap-1.5 font-medium cursor-pointer">
                          <input
                            type="checkbox"
                            checked={forceSingleJob}
                            onChange={(e) => setForceSingleJob(e.target.checked)}
                            className="rounded border-amber-400 text-amber-700"
                          />
                          <span>Force single job</span>
                        </label>
                      </div>
                    )}
                  </div>

                  {/* Primary Action Buttons */}
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={isRendering || !prompt.trim()}
                      onClick={() => handleGenerateFromText()}
                      className="inline-flex min-h-[48px] flex-1 sm:flex-none items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      {isRendering ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Play className="w-4 h-4" />
                      )}
                      <span>{isRendering ? 'Rendering Animation...' : 'Generate Animation'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={isRendering || storyboardLoading || !prompt.trim()}
                      onClick={() => void handlePlanStoryboard()}
                      className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50/80 px-4 py-3 text-sm font-medium text-blue-900 hover:bg-blue-100 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      {storyboardLoading ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Sparkles className="w-4 h-4" />
                      )}
                      <span>Plan Storyboard</span>
                    </button>

                    <button
                      type="button"
                      disabled={isRendering}
                      onClick={() => {
                        setPrompt('');
                        setClarificationQuestion(null);
                      }}
                      className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>

                  {/* Short Clarification Prompt (if AI asks to clarify ambiguity) */}
                  {clarificationQuestion && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-3">
                      <p className="text-sm font-medium text-amber-950">
                        Quick clarification needed: {clarificationQuestion}
                      </p>
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (!clarificationReply.trim()) return;
                          const merged = `${prompt.trim()} — Clarification: ${clarificationReply.trim()}`;
                          setPrompt(merged);
                          void handleGenerateFromText(merged);
                        }}
                        className="flex gap-2"
                      >
                        <input
                          type="text"
                          value={clarificationReply}
                          onChange={(e) => setClarificationReply(e.target.value)}
                          placeholder="Type your clarification..."
                          className="min-h-[44px] flex-1 rounded-xl border border-amber-300 bg-white px-3 text-base sm:text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={!clarificationReply.trim()}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>Continue</span>
                        </button>
                      </form>
                    </div>
                  )}

                  {/* Searchable Pre-built 24 CDC Topics (Quick & 3B1B Animo Long + Another Hook) */}
                  {NEPAL_CDC_TOPICS.length > 0 && (
                    <div className="border-t border-slate-100 pt-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-semibold text-slate-700">
                            Pre-built Nepal CDC Prompts ({NEPAL_CDC_TOPICS.length} topics · Quick &amp; Long)
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Active focus hook: <strong className="text-slate-700">{HOOK_LIBRARY[hookIndex % HOOK_LIBRARY.length].label}</strong>
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              const nextIdx = (hookIndex + 1) % HOOK_LIBRARY.length;
                              setHookIndex(nextIdx);
                              const targetTopic =
                                NEPAL_CDC_TOPICS.find((t) => t.id === (activePresetTopicId || selectedTopicId)) ||
                                NEPAL_CDC_TOPICS.find((t) =>
                                  prompt.toLowerCase().includes(t.title.toLowerCase())
                                );
                              if (targetTopic) {
                                setPrompt(
                                  buildLongPrompt(targetTopic, nextIdx, {
                                    orientation,
                                    palette: STUDIO_COLOR_PALETTES[colorPalette].name,
                                  })
                                );
                              }
                            }}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-blue-200 bg-blue-50/70 px-2.5 text-[11px] font-medium text-blue-900 hover:bg-blue-100 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <RefreshCw className="w-3 h-3" />
                            <span>Another hook</span>
                          </button>
                          <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[11px] font-medium">
                            {([
                              { key: 'advanced', label: '3B1B Animo (Long)' },
                              { key: 'basic', label: 'Quick Basic' },
                              { key: 'all', label: 'All' },
                            ] as const).map((tab) => (
                              <button
                                key={tab.key}
                                type="button"
                                onClick={() => setPromptTierFilter(tab.key)}
                                className={`rounded-md px-2.5 py-1 transition-colors whitespace-nowrap cursor-pointer ${
                                  promptTierFilter === tab.key
                                    ? 'bg-white text-slate-900 shadow-sm'
                                    : 'text-slate-600 hover:text-slate-900'
                                }`}
                              >
                                {tab.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      <input
                        type="search"
                        value={topicSearchQuery}
                        onChange={(e) => setTopicSearchQuery(e.target.value)}
                        placeholder="Search 24 topics (e.g. sphere, indices, probability, quartiles)..."
                        className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
                      />

                      <div className="max-h-64 overflow-y-auto space-y-1.5 pr-1">
                        {NEPAL_CDC_TOPICS.filter((topic) => {
                          const q = topicSearchQuery.trim().toLowerCase();
                          if (!q) return true;
                          return (
                            topic.title.toLowerCase().includes(q) ||
                            topic.unit.toLowerCase().includes(q) ||
                            topic.classLevel.toLowerCase().includes(q)
                          );
                        }).map((topic) => {
                          const matchedQuick = EXAMPLE_PROMPTS.find(
                            (ex) => ex.topicId === topic.id && ex.tier === 'basic'
                          );
                          return (
                            <div
                              key={topic.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2"
                            >
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-semibold text-slate-900 truncate">
                                  {topic.classLevel} · {topic.title}
                                </p>
                                <p className="text-[11px] text-slate-500 truncate">{topic.unit}</p>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {(promptTierFilter === 'all' || promptTierFilter === 'basic') && matchedQuick && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setActivePresetTopicId(topic.id);
                                      setSelectedTopicId(topic.id);
                                      setClassLevel(topic.classLevel);
                                      setSubject(topic.subject);
                                      setComplexity('Simple educational');
                                      setDurationSec(topic.durationHintSecQuick);
                                      setPrompt(matchedQuick.prompt);
                                    }}
                                    className="min-h-[34px] rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap cursor-pointer"
                                  >
                                    Quick
                                  </button>
                                )}
                                {(promptTierFilter === 'all' || promptTierFilter === 'advanced') && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setActivePresetTopicId(topic.id);
                                      setSelectedTopicId(topic.id);
                                      setClassLevel(topic.classLevel);
                                      setSubject(topic.subject);
                                      setComplexity('Detailed step-by-step');
                                      setDurationSec(topic.durationHintSecLong);
                                      setPrompt(
                                        buildLongPrompt(topic, hookIndex, {
                                          orientation,
                                          palette: STUDIO_COLOR_PALETTES[colorPalette].name,
                                        })
                                      );
                                    }}
                                    className="min-h-[34px] rounded-lg border border-blue-200 bg-blue-50 px-2.5 text-[11px] font-semibold text-blue-900 hover:bg-blue-100 whitespace-nowrap cursor-pointer"
                                  >
                                    Long
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Compact Expandable Render Settings */}
                  <div className="border-t border-slate-100 pt-3">
                    <button
                      type="button"
                      onClick={() => setShowSettings((prev) => !prev)}
                      className="flex min-h-[42px] w-full items-center justify-between gap-2 text-xs font-semibold text-slate-700 hover:text-slate-900 cursor-pointer"
                    >
                      <span className="inline-flex flex-wrap items-center gap-2 text-left">
                        <SlidersHorizontal className="w-4 h-4 text-slate-500 shrink-0" />
                        <span>Render Settings</span>
                        <span className="font-normal text-slate-500">
                          ({formatDurationLabel(durationSec)} · {resolution} · {orientation} · {STUDIO_COLOR_PALETTES[colorPalette].name})
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-800 tabular-nums">
                          <Clock className="w-3 h-3" />
                          <span>Est. {renderEstimate.formattedRange}</span>
                        </span>
                      </span>
                      {showSettings ? (
                        <ChevronUp className="w-4 h-4 shrink-0" />
                      ) : (
                        <ChevronDown className="w-4 h-4 shrink-0" />
                      )}
                    </button>

                    {showSettings && (
                      <div className="mt-3 grid grid-cols-1 gap-3.5 sm:grid-cols-2 rounded-xl border border-slate-200 bg-slate-50 p-4">
                        <div className="sm:col-span-2 rounded-xl border border-blue-200 bg-white p-3.5 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                              <Clock className="w-4 h-4 text-blue-700" />
                              <span>Estimated Render Time</span>
                            </span>
                            <div className="flex items-center gap-2.5">
                              <span className="text-sm font-bold text-blue-800 tabular-nums">
                                {renderEstimate.formattedRange}
                              </span>
                              <button
                                type="button"
                                onClick={() => openRenderDoctor(false)}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                              >
                                <Activity className="w-3 h-3 text-blue-700" />
                                <span>Render Doctor</span>
                              </button>
                            </div>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                            <div className="rounded-lg bg-slate-50 px-2.5 py-1.5">
                              <span className="block text-[10px] text-slate-500">Complexity</span>
                              <span className="font-semibold text-slate-800">
                                {renderEstimate.metrics.complexityTier}
                              </span>
                            </div>
                            <div className="rounded-lg bg-slate-50 px-2.5 py-1.5">
                              <span className="block text-[10px] text-slate-500">Est. Objects</span>
                              <span className="font-semibold text-slate-800 tabular-nums">
                                ~{renderEstimate.metrics.estimatedObjects} objects
                              </span>
                            </div>
                            <div className="rounded-lg bg-slate-50 px-2.5 py-1.5">
                              <span className="block text-[10px] text-slate-500">Math / LaTeX</span>
                              <span className="font-semibold text-slate-800 tabular-nums">
                                ~{renderEstimate.metrics.estimatedLatexCount} expr
                              </span>
                            </div>
                            <div className="rounded-lg bg-slate-50 px-2.5 py-1.5">
                              <span className="block text-[10px] text-slate-500">Render Duration</span>
                              <span className="font-semibold text-slate-800 tabular-nums">
                                {formatEstimateDuration(renderEstimate.effectiveVideoDurationSec)}
                              </span>
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-1.5 pt-0.5">
                            {renderEstimate.factors.map((factor) => (
                              <span
                                key={factor}
                                className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-600"
                              >
                                {factor}
                              </span>
                            ))}
                          </div>
                        </div>

                        <div>
                          <label htmlFor="set-duration" className="block text-xs font-medium text-slate-700 mb-1">
                            Duration
                          </label>
                          <select
                            id="set-duration"
                            value={isCustomDuration ? 'custom' : String(durationSec)}
                            onChange={(e) => {
                              if (e.target.value === 'custom') {
                                setIsCustomDuration(true);
                                const parsed = Number.parseFloat(customMinutesInput);
                                const mins = Number.isFinite(parsed) && parsed > 0 ? parsed : 2;
                                setDurationSec(Math.min(600, Math.max(15, Math.round(mins * 60))));
                              } else {
                                setIsCustomDuration(false);
                                setDurationSec(Number(e.target.value));
                              }
                            }}
                            className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800"
                          >
                            {DURATION_PRESETS.map((opt) => (
                              <option key={opt.value} value={String(opt.value)}>
                                ~{opt.label}
                              </option>
                            ))}
                            <option value="custom">Custom (minutes)…</option>
                          </select>
                          {isCustomDuration && (
                            <div className="mt-2 flex items-center gap-2">
                              <input
                                aria-label="Custom duration in minutes"
                                type="number"
                                min={0.25}
                                max={10}
                                step={0.25}
                                value={customMinutesInput}
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  setCustomMinutesInput(raw);
                                  const val = Number.parseFloat(raw);
                                  if (Number.isFinite(val) && val > 0) {
                                    setDurationSec(Math.min(600, Math.max(15, Math.round(val * 60))));
                                  }
                                }}
                                className="min-h-[38px] w-24 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800"
                              />
                              <span className="text-[11px] text-slate-500">
                                min ({formatDurationLabel(durationSec)})
                              </span>
                            </div>
                          )}
                        </div>

                        <div>
                          <label htmlFor="set-fps" className="block text-xs font-medium text-slate-700 mb-1">
                            Frame Rate (FPS)
                          </label>
                          <select
                            id="set-fps"
                            value={String(renderFps)}
                            onChange={(e) => {
                              const v = e.target.value;
                              setRenderFps(v === '60' ? 60 : v === '30' ? 30 : 'auto');
                            }}
                            className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800"
                          >
                            <option value="auto">Auto (Quality default FPS)</option>
                            <option value="30">30 fps (Standard)</option>
                            <option value="60">60 fps (Ultra-Smooth)</option>
                          </select>
                        </div>

                        <div>
                          <label htmlFor="set-resolution" className="block text-xs font-medium text-slate-700 mb-1">
                            Preview Render Quality
                          </label>
                          <select
                            id="set-resolution"
                            value={resolution}
                            onChange={(e) => setResolution(e.target.value as VideoResolution)}
                            className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800"
                          >
                            <option value="360p">360p (Ultra-fast draft · 15fps)</option>
                            <option value="480p">480p (Fast preview · Default)</option>
                            <option value="720p">720p (HD · 30fps)</option>
                            <option value="1080p">1080p (Full HD · 30fps)</option>
                          </select>
                          {(resolution === '360p' || resolution === '480p') && (
                            <label className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={fastPreview}
                                onChange={(e) => setFastPreview(e.target.checked)}
                                className="rounded border-slate-300 text-blue-700"
                              />
                              <span>
                                {resolution === '360p'
                                  ? 'Fast Preview (0.5x timings, skip outro at 360p)'
                                  : 'Fast Preview (0.5x timings; exports restore full timing)'}
                              </span>
                            </label>
                          )}
                        </div>

                        <div>
                          <label htmlFor="set-fps" className="block text-xs font-medium text-slate-700 mb-1">
                            Frame Rate (FPS)
                          </label>
                          <select
                            id="set-fps"
                            value={String(renderFps)}
                            onChange={(e) => {
                              const v = e.target.value;
                              setRenderFps(v === '60' ? 60 : v === '30' ? 30 : 'auto');
                            }}
                            className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800"
                          >
                            <option value="auto">Auto (Quality default FPS)</option>
                            <option value="30">30 fps (Standard)</option>
                            <option value="60">60 fps (Ultra-Smooth)</option>
                          </select>
                        </div>

                        <div>
                          <label htmlFor="set-orientation" className="block text-xs font-medium text-slate-700 mb-1">
                            Orientation
                          </label>
                          <select
                            id="set-orientation"
                            value={orientation}
                            onChange={(e) => setOrientation(e.target.value as '16:9' | '9:16')}
                            className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800"
                          >
                            <option value="16:9">Landscape 16:9 (Projector / YouTube)</option>
                            <option value="9:16">Portrait 9:16 (Mobile / Shorts)</option>
                          </select>
                        </div>

                        <div>
                          <label htmlFor="set-complexity" className="block text-xs font-medium text-slate-700 mb-1">
                            Animation Complexity
                          </label>
                          <select
                            id="set-complexity"
                            value={complexity}
                            onChange={(e) =>
                              setComplexity(
                                e.target.value as 'Simple educational' | 'Detailed step-by-step'
                              )
                            }
                            className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800"
                          >
                            <option value="Simple educational">Simple educational</option>
                            <option value="Detailed step-by-step">Detailed step-by-step</option>
                          </select>
                        </div>

                        <div>
                          <label htmlFor="set-bg" className="block text-xs font-medium text-slate-700 mb-1">
                            Color Palette
                          </label>
                          <select
                            id="set-bg"
                            value={colorPalette}
                            onChange={(e) => selectColorPalette(e.target.value as PdfPaletteId)}
                            className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800"
                          >
                            {PDF_PALETTE_LIST.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name} ({p.mode === 'light' ? 'Light' : 'Dark'})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label htmlFor="set-lang" className="block text-xs font-medium text-slate-700 mb-1">
                            Explanation Language
                          </label>
                          <select
                            id="set-lang"
                            value={language}
                            onChange={(e) => {
                              const val = e.target.value;
                              setLanguage(val);
                              setVoiceoverLanguage(/nepali/i.test(val) ? 'Nepali' : 'English');
                            }}
                            className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800"
                          >
                            <option value="English">English (Nepal CDC Standard)</option>
                            <option value="Simple English with clear classroom labels">
                              Simple Classroom English
                            </option>
                            <option value="Nepali (Natural Nepali explanation with English technical terms)">
                              Nepali (नेपाली + English Technical Terms)
                            </option>
                          </select>
                        </div>

                        {/* Channel Watermark Settings */}
                        <div className="sm:col-span-2 rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <span className="block text-xs font-semibold text-slate-900">
                                Channel Watermark
                              </span>
                              <span className="block text-[11px] text-slate-500">
                                Fixed corner overlay: bottom-right (24 s) and top-left (6 s) with smooth 0.4 s fade
                              </span>
                            </div>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={watermark.enabled}
                              onClick={() =>
                                setWatermark((prev) => ({ ...prev, enabled: !prev.enabled }))
                              }
                              className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold transition-colors cursor-pointer ${
                                watermark.enabled
                                  ? 'bg-blue-700 text-white'
                                  : 'border border-slate-200 bg-slate-50 text-slate-700'
                              }`}
                            >
                              {watermark.enabled ? 'Watermark: ON' : 'Watermark: OFF'}
                            </button>
                          </div>

                          {watermark.enabled && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 border-t border-slate-100 pt-2.5">
                              <div className="sm:col-span-2">
                                <label htmlFor="wm-text" className="block text-[11px] font-medium text-slate-600 mb-1">
                                  Watermark Text
                                </label>
                                <input
                                  id="wm-text"
                                  type="text"
                                  value={watermark.text}
                                  onChange={(e) =>
                                    setWatermark((prev) => ({ ...prev, text: e.target.value }))
                                  }
                                  placeholder="@math's stuff by Prem sir"
                                  className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                                />
                              </div>

                              <div>
                                <span className="block text-[11px] font-medium text-slate-600 mb-1">
                                  Size &amp; Schedule
                                </span>
                                <div className="flex items-center gap-1.5">
                                  {(['small', 'medium'] as const).map((sz) => (
                                    <button
                                      key={sz}
                                      type="button"
                                      onClick={() => setWatermark((prev) => ({ ...prev, size: sz }))}
                                      className={`flex-1 min-h-[34px] rounded-lg border px-2 text-xs font-medium capitalize cursor-pointer ${
                                        watermark.size === sz
                                          ? 'border-blue-600 bg-blue-50 text-blue-900'
                                          : 'border-slate-200 bg-white text-slate-700'
                                      }`}
                                    >
                                      {sz}
                                    </button>
                                  ))}
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setWatermark((prev) => ({ ...prev, floating: !prev.floating }))
                                    }
                                    className={`flex-1 min-h-[34px] rounded-lg border px-2 text-xs font-medium cursor-pointer ${
                                      watermark.floating
                                        ? 'border-blue-600 bg-blue-50 text-blue-900'
                                        : 'border-slate-200 bg-white text-slate-700'
                                    }`}
                                  >
                                    {watermark.floating ? '2-Corner Fade' : 'Single Corner'}
                                  </button>
                                </div>
                              </div>

                              <div>
                                <label htmlFor="wm-corner" className="block text-[11px] font-medium text-slate-600 mb-1">
                                  Start Corner
                                </label>
                                <select
                                  id="wm-corner"
                                  value={watermark.startCorner}
                                  onChange={(e) =>
                                    setWatermark((prev) => ({
                                      ...prev,
                                      startCorner: e.target.value as WatermarkCorner,
                                    }))
                                  }
                                  className="min-h-[34px] w-full rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-800"
                                >
                                  <option value="bottom_right">Bottom Right</option>
                                  <option value="top_left">Top Left</option>
                                  <option value="bottom_left">Bottom Left</option>
                                  <option value="top_right">Top Right</option>
                                </select>
                              </div>

                              <div className="sm:col-span-2">
                                <div className="flex items-center justify-between text-[11px] font-medium text-slate-600 mb-1">
                                  <label htmlFor="wm-opacity">Opacity (30% – 80%)</label>
                                  <span className="font-semibold text-slate-800 tabular-nums">
                                    {Math.round(watermark.opacity * 100)}%
                                  </span>
                                </div>
                                <input
                                  id="wm-opacity"
                                  type="range"
                                  min={0.3}
                                  max={0.8}
                                  step={0.05}
                                  value={watermark.opacity}
                                  onChange={(e) =>
                                    setWatermark((prev) => ({
                                      ...prev,
                                      opacity: Number.parseFloat(e.target.value) || 0.55,
                                    }))
                                  }
                                  className="w-full accent-blue-700 cursor-pointer"
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                /* Mode B: Direct Manim Python Code Mode */
                <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-semibold text-slate-900">
                        Manim Community Edition Script
                      </h2>
                      <p className="text-xs text-slate-500">
                        Paste full or partial Manim CE scripts — missing imports, syntax errors, and Scene wrappers are fixed automatically when Auto-Correct is ON.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isRendering}
                        onClick={() => setLibraryPickerState({ open: true, initialTab: 'all' })}
                        className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50/70 px-2.5 py-1 text-xs font-medium text-indigo-800 hover:bg-indigo-100 disabled:opacity-45 transition-colors cursor-pointer"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        <span>Use saved code</span>
                      </button>
                      {activeLibraryItem && (
                        <button
                          type="button"
                          onClick={() => setLibraryHistoryItemId(activeLibraryItem.id)}
                          className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                        >
                          <History className="w-3.5 h-3.5 text-indigo-600" />
                          <span>History</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={!pythonCode.trim()}
                        onClick={() =>
                          setSaveLibraryModal({
                            open: true,
                            forceTemplate: false,
                            busy: false,
                            error: null,
                          })
                        }
                        className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-45 transition-colors cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5 text-emerald-700" />
                        <span>{activeLibraryItem ? 'Save as New' : 'Save to Library'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={!pythonCode.trim()}
                        onClick={() =>
                          setSaveLibraryModal({
                            open: true,
                            forceTemplate: true,
                            busy: false,
                            error: null,
                          })
                        }
                        className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-45 transition-colors cursor-pointer"
                      >
                        <LayoutTemplate className="w-3.5 h-3.5 text-violet-700" />
                        <span>Save as template</span>
                      </button>
                    </div>
                  </div>

                  {activeLibraryItem && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-100 bg-indigo-50/60 px-3 py-1.5 text-xs">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <BookOpen className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                        <span className="font-semibold text-indigo-950 truncate">
                          {activeLibraryItem.name}
                        </span>
                        {formatCodeItemSeriesBadge(activeLibraryItem) && (
                          <span className="rounded bg-white px-1.5 py-0.5 text-[11px] font-medium text-indigo-700 border border-indigo-200">
                            {formatCodeItemSeriesBadge(activeLibraryItem)}
                          </span>
                        )}
                        <span className="text-[11px] text-indigo-700">
                          v{activeLibraryItem.versions.find((v) => v.versionId === activeLibraryItem.currentVersionId)?.versionNumber || activeLibraryItem.versions.length}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        {autoSaveBadge && (
                          <span className="text-[11px] text-emerald-700">{autoSaveBadge}</span>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setActiveLibraryItem(null);
                            lastSyncedLibraryCodeRef.current = '';
                            setAutoSaveBadge(null);
                          }}
                          className="text-[11px] font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
                        >
                          Unlink
                        </button>
                      </div>
                    </div>
                  )}

                  <PythonCodeEditor
                    code={pythonCode}
                    onChange={(next) => {
                      setPythonCode(next);
                      setSyntaxError(undefined);
                      setFixSuggestion(null);
                      setAutoFixMessage(null);
                    }}
                    detectedScenes={detectedScenes}
                    selectedScene={selectedScene}
                    onSelectScene={setSelectedScene}
                    syntaxError={syntaxError}
                    onUndo={handleUndoPythonCode}
                    canUndo={codeHistory.length > 0}
                    onAutoFix={handleAutoFixPythonCode}
                    autoFixing={autoFixingCode}
                    autoFixMessage={autoFixMessage}
                    autoFixIsError={autoFixIsError}
                    onClear={() => {
                      pushPythonHistory(pythonCode);
                      setPythonCode('');
                      setSyntaxError(undefined);
                      setPythonAstWarnings([]);
                      setDetectedScenes([]);
                      setSelectedScene('');
                      setFixSuggestion(null);
                      setAutoFixMessage(null);
                      setAutoFixIsError(false);
                      setEmbeddedNarrationInfo(null);
                      setUnlinkedCodeImported(false);
                      unlinkedImportFilenameRef.current = undefined;
                      prevHasEmbeddedNarrationRef.current = false;
                      userToggledVoiceoverRef.current = false;
                    }}
                    onCodeImported={(importedCode, source, filename) => {
                      if (!activeLibraryItem && importedCode.trim() !== DEFAULT_PYTHON_SAMPLE.trim()) {
                        setUnlinkedCodeImported(true);
                        unlinkedImportSourceRef.current = source;
                        unlinkedImportFilenameRef.current = filename;
                      }
                    }}
                  />

                  {/* Vibe Coding Box (Python Code Mode) + Audit & Polish */}
                  <VibeCodingPanel
                    scopeKey={`python_${selectedScene || 'custom'}`}
                    code={pythonCode}
                    sceneName={selectedScene}
                    prompt={prompt}
                    classLevel={classLevel}
                    subject={subject}
                    topic={activeJob.topicIdentified || selectedTopicObj?.title}
                    palette={colorPalette}
                    backgroundColor={backgroundColor}
                    orientation={orientation}
                    durationSec={durationSec}
                    voiceoverLanguage={voiceoverLanguage}
                    chapters={pythonChapters}
                    isRendering={isRendering}
                    libraryItemId={activeLibraryItem?.id}
                    onApplyPrompt={(nextPrompt) => {
                      setMode('text');
                      setPrompt(nextPrompt);
                    }}
                    onApplyPatchedCode={(nextCode, nextScene, summary, libraryMeta) => {
                      pushPythonHistory(pythonCode);
                      setPythonCode(nextCode);
                      lastValidPythonCodeRef.current = nextCode;
                      if (nextScene) setSelectedScene(nextScene);
                      setSyntaxError(undefined);
                      if (summary) {
                        setAutoFixIsError(false);
                        setAutoFixMessage(summary);
                      }
                      if (activeLibraryItem && libraryMeta?.libraryVersionId) {
                        void fetchLibraryItem(activeLibraryItem.id)
                          .then((d) => setActiveLibraryItem(d.item))
                          .catch(() => {});
                      }
                    }}
                    onPreviewChapters={(chapterIds, updatedCode) => {
                      void handleRenderChapters(
                        updatedCode,
                        selectedScene,
                        'python',
                        undefined,
                        chapterIds,
                        true
                      );
                    }}
                    onRunAuditPolish={(instr) => {
                      ensureLibraryNamedBeforeAction('AI Edit & Check', (libItem) => {
                        void handleRunAiCodeEditAndCheck(instr, libItem);
                      });
                    }}
                    runningAuditPolish={runningAiCodeEdit}
                    aiProvider={aiProvider}
                    arenaModel={arenaModel}
                    arenaModels={arenaModels}
                    arenaConfigured={arenaConfigured}
                    onChangeAiProvider={setAiProvider}
                    onChangeArenaModel={setArenaModel}
                    onRefreshArenaModels={() => void fetchAiProviders(true)}
                  />

                  {aiCodeError && (
                    <p className="text-xs text-red-700">{aiCodeError}</p>
                  )}

                    {aiCodeAnalysis && (
                      <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900">
                            Code Relevance:{' '}
                            <span
                              className={
                                aiCodeAnalysis.relevanceStatus === 'aligned'
                                  ? 'text-emerald-700'
                                  : aiCodeAnalysis.relevanceStatus === 'partial_drift'
                                  ? 'text-amber-700'
                                  : 'text-red-700'
                              }
                            >
                              {aiCodeAnalysis.relevanceStatus === 'aligned'
                                ? 'Aligned with previous code'
                                : aiCodeAnalysis.relevanceStatus === 'partial_drift'
                                ? 'Partial drift detected'
                                : 'Broken or unrelated drift'}
                            </span>
                          </span>
                          <button
                            type="button"
                            onClick={() => setAiCodeAnalysis(null)}
                            className="text-slate-400 hover:text-slate-700 cursor-pointer"
                          >
                            Dismiss
                          </button>
                        </div>

                        <p className="text-slate-600 leading-relaxed">{aiCodeAnalysis.relevanceSummary}</p>

                        {aiCodeAnalysis.issuesDetected.length > 0 && (
                          <ul className="list-disc pl-4 text-slate-600 space-y-0.5">
                            {aiCodeAnalysis.issuesDetected.slice(0, 4).map((iss, idx) => (
                              <li key={idx}>{iss}</li>
                            ))}
                          </ul>
                        )}

                        {aiCodeAnalysis.mathAudit && (
                          <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-2.5 space-y-1">
                            <p className="font-semibold text-slate-900">
                              Math &amp; Proof Audit:{' '}
                              <span
                                className={
                                  aiCodeAnalysis.mathAudit.status === 'sound'
                                    ? 'text-emerald-700'
                                    : aiCodeAnalysis.mathAudit.status === 'minor_ambiguity'
                                    ? 'text-amber-700'
                                    : 'text-red-700'
                                }
                              >
                                {aiCodeAnalysis.mathAudit.status === 'sound'
                                  ? 'Mathematically Sound'
                                  : aiCodeAnalysis.mathAudit.status === 'minor_ambiguity'
                                  ? 'Minor Ambiguity / Unclear Step'
                                  : 'Math / Logic Error Fixed'}
                              </span>
                            </p>
                            <p className="text-slate-600">{aiCodeAnalysis.mathAudit.summary}</p>
                            {aiCodeAnalysis.mathAudit.findings.length > 0 && (
                              <ul className="list-disc pl-4 text-slate-600 space-y-0.5">
                                {aiCodeAnalysis.mathAudit.findings.slice(0, 4).map((f, idx) => (
                                  <li key={idx}>{f}</li>
                                ))}
                              </ul>
                            )}
                          </div>
                        )}

                        {aiCodeAnalysis.editSummary && (
                          <p className="text-slate-800">
                            <strong>Exclusive Upgraded Code Ready:</strong> {aiCodeAnalysis.editSummary}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              pushPythonHistory(pythonCode);
                              setPythonCode(aiCodeAnalysis.editedCode);
                              lastValidPythonCodeRef.current = aiCodeAnalysis.editedCode;
                              if (aiCodeAnalysis.sceneClassName) {
                                setSelectedScene(aiCodeAnalysis.sceneClassName);
                              }
                              setAutoFixIsError(false);
                              setAutoFixMessage(aiCodeAnalysis.editSummary || 'Applied AI code edit.');
                              if (activeLibraryItem && isOnline) {
                                void addLibraryVersion(activeLibraryItem.id, {
                                  code: aiCodeAnalysis.editedCode,
                                  label: 'ai-edit',
                                  note: aiCodeAnalysis.editSummary || 'Applied AI edit',
                                  sceneClassName: aiCodeAnalysis.sceneClassName || selectedScene,
                                  voiceSettings: buildCurrentVoiceSettings(),
                                })
                                  .then((res) => {
                                    lastSyncedLibraryCodeRef.current = res.version.code;
                                    setActiveLibraryItem(res.item);
                                  })
                                  .catch(() => {});
                              }
                              setAiCodeAnalysis(null);
                            }}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 font-medium text-white hover:bg-blue-800 whitespace-nowrap cursor-pointer"
                          >
                            Apply AI Edited Code
                          </button>
                        </div>

                        {aiCodeAnalysis.visualAlternatives && aiCodeAnalysis.visualAlternatives.length > 0 && (
                          <div className="border-t border-slate-100 pt-2.5 space-y-2">
                            <p className="font-semibold text-slate-900">
                              Creator Visual Alternatives (Animo · 3Blue1Brown · Think Twice)
                            </p>
                            <div className="space-y-2">
                              {aiCodeAnalysis.visualAlternatives.map((alt, idx) => (
                                <div
                                  key={idx}
                                  className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 flex flex-col gap-1.5"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="font-semibold text-slate-900">
                                      {alt.title} · <span className="font-normal text-blue-700">{alt.creatorStyle}</span>
                                    </span>
                                    <button
                                      type="button"
                                      disabled={runningAiCodeEdit}
                                      onClick={() => {
                                        setAiCodeInstruction(alt.aiEditInstruction);
                                        void handleRunAiCodeEditAndCheck(alt.aiEditInstruction);
                                      }}
                                      className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-blue-200 bg-white px-2.5 py-1 text-[11px] font-medium text-blue-800 hover:bg-blue-50 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                                    >
                                      Apply Visual Upgrade
                                    </button>
                                  </div>
                                  <p className="text-slate-600 leading-relaxed">{alt.description}</p>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {aiCodeAnalysis.animoPromptSuggestion && (
                          <div className="border-t border-slate-100 pt-2.5 space-y-1.5">
                            <p className="font-semibold text-slate-800">
                              Suggested Animo-Style Prompt
                              {aiCodeAnalysis.shouldSuggestAnimoPrompt ? ' (Recommended alternative)' : ''}
                            </p>
                            <p className="text-slate-600">{aiCodeAnalysis.promptRationale}</p>
                            <p className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-slate-700 leading-relaxed">
                              {aiCodeAnalysis.animoPromptSuggestion}
                            </p>
                            <button
                              type="button"
                              onClick={() => {
                                setMode('text');
                                setPrompt(aiCodeAnalysis.animoPromptSuggestion);
                                setComplexity('Detailed step-by-step');
                                if (durationSec < 60) setDurationSec(60);
                                setAiCodeAnalysis(null);
                                window.scrollTo({ top: 0, behavior: 'smooth' });
                              }}
                              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1 font-medium text-blue-800 hover:bg-blue-100 whitespace-nowrap cursor-pointer"
                            >
                              Use Suggested Animo Prompt
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                  {/* Render Quality Preset, Resolution, Orientation & Palette for Code Mode */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900">Quality Preset</span>
                      <span className="text-[11px] text-slate-600 tabular-nums">
                        {RENDER_QUALITY_PRESETS[qualityPreset].shortLabel}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['quick', 'preview', 'final'] as RenderQualityPreset[]).map((pid) => {
                        const spec = RENDER_QUALITY_PRESETS[pid];
                        const active = qualityPreset === pid;
                        return (
                          <button
                            key={pid}
                            type="button"
                            onClick={() => selectQualityPreset(pid)}
                            className={`rounded-lg border px-2.5 py-1.5 text-left transition-colors cursor-pointer ${
                              active
                                ? 'border-blue-600 bg-blue-50 text-blue-950'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            <span className="block text-xs font-semibold">{spec.label}</span>
                            <span className="block text-[10px] text-slate-500">
                              {spec.resolution} · {spec.fps}fps
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <label htmlFor="py-res" className="block text-xs font-medium text-slate-600 mb-1">
                        Preview Quality
                      </label>
                      <select
                        id="py-res"
                        value={resolution}
                        onChange={(e) => setResolution(e.target.value as VideoResolution)}
                        className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-800"
                      >
                        <option value="360p">360p Ultra-Fast (15fps)</option>
                        <option value="480p">480p Fast Preview</option>
                        <option value="720p">720p HD (30fps)</option>
                        <option value="1080p">1080p Full HD (30fps)</option>
                      </select>
                      {(resolution === '360p' || resolution === '480p') && (
                        <label className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={fastPreview}
                            onChange={(e) => setFastPreview(e.target.checked)}
                            className="rounded border-slate-300 text-blue-700"
                          />
                          <span>
                            {resolution === '360p'
                              ? 'Fast Preview (0.5x timings, skip outro at 360p)'
                              : 'Fast Preview (0.5x timings; exports restore full timing)'}
                          </span>
                        </label>
                      )}
                    </div>
                    <div>
                      <label htmlFor="py-fps" className="block text-xs font-medium text-slate-600 mb-1">
                        Frame Rate (FPS)
                      </label>
                      <select
                        id="py-fps"
                        value={String(renderFps)}
                        onChange={(e) => {
                          const v = e.target.value;
                          setRenderFps(v === '60' ? 60 : v === '30' ? 30 : 'auto');
                        }}
                        className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-800"
                      >
                        <option value="auto">Auto (Default)</option>
                        <option value="30">30 fps</option>
                        <option value="60">60 fps (Smooth)</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="py-ori" className="block text-xs font-medium text-slate-600 mb-1">
                        Orientation
                      </label>
                      <select
                        id="py-ori"
                        value={orientation}
                        onChange={(e) => setOrientation(e.target.value as '16:9' | '9:16')}
                        className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-800"
                      >
                        <option value="16:9">Landscape</option>
                        <option value="9:16">Portrait (9:16)</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="py-palette" className="block text-xs font-medium text-slate-600 mb-1">
                        Color Palette
                      </label>
                      <select
                        id="py-palette"
                        value={colorPalette}
                        onChange={(e) => selectColorPalette(e.target.value as PdfPaletteId)}
                        className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-800"
                      >
                        {PDF_PALETTE_LIST.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Estimated Render Time, Chapter Detection & Pre-Render Static Check for Code Mode */}
                  <div className="rounded-xl border border-blue-200 bg-blue-50/40 px-3.5 py-2.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                        <Clock className="w-4 h-4 text-blue-700" />
                        <span>Estimated Render Time</span>
                      </span>
                      <span className="text-sm font-bold text-blue-800 tabular-nums">
                        {formatEstimateDuration(lessonEstimateAssessment.estRenderSeconds)} ({renderEstimate.formattedRange})
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600 tabular-nums">
                      <span>
                        Complexity: <strong className="text-slate-800">{renderEstimate.metrics.complexityTier}</strong>
                      </span>
                      <span>
                        Objects: <strong className="text-slate-800">~{renderEstimate.metrics.estimatedObjects}</strong>
                      </span>
                      <span>
                        LaTeX: <strong className="text-slate-800">{renderEstimate.metrics.estimatedLatexCount}</strong>
                      </span>
                      <span>
                        Est. clip: <strong className="text-slate-800">{formatEstimateDuration(lessonEstimateAssessment.estVideoSeconds)}</strong>
                      </span>
                      {pythonChapters.length >= 2 && (
                        <span>
                          Chapters: <strong className="text-blue-800">{pythonChapters.length} detected</strong>
                        </span>
                      )}
                    </div>
                    {lessonEstimateAssessment.autoChapterMode && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-950">
                        <span>
                          <strong>This lesson is long. Rendering in chapters.</strong>{' '}
                          ({Math.round(lessonEstimateAssessment.ratioOfLimit * 100)}% of {lessonEstimateAssessment.timeoutLimitSec}s limit)
                        </span>
                        <label className="inline-flex items-center gap-1.5 font-medium cursor-pointer">
                          <input
                            type="checkbox"
                            checked={forceSingleJob}
                            onChange={(e) => setForceSingleJob(e.target.checked)}
                            className="rounded border-amber-400 text-amber-700"
                          />
                          <span>Force single job</span>
                        </label>
                      </div>
                    )}
                    {pythonStaticCheck && (pythonStaticCheck.errors.length > 0 || pythonStaticCheck.warnings.length > 0) && (
                      <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[11px] space-y-1">
                        {pythonStaticCheck.errors.map((err, i) => (
                          <p key={`pe-${i}`} className="text-red-700">
                            {err.message}
                          </p>
                        ))}
                        {pythonStaticCheck.warnings.map((warn, i) => (
                          <p key={`pw-${i}`} className="text-amber-800">
                            {warn.message}
                          </p>
                        ))}
                        {pythonStaticCheck.errors.some((e) => e.fixableWithGenerator) && (
                          <button
                            type="button"
                            onClick={() => handleFixWithGenerator(pythonCode, selectedScene)}
                            className="mt-1 inline-flex min-h-[28px] items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-blue-900 hover:bg-blue-100 cursor-pointer"
                          >
                            <span>Fix with Generator</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Python Code Mode Audio & Branding Outro Controls */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                        <Volume2 className="w-4 h-4 text-blue-700" />
                        <span>AI Voiceover (Start to End)</span>
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        {voiceoverEnabled && (
                          <>
                            <select
                              aria-label="Voiceover Language"
                              value={voiceoverLanguage}
                              onChange={(e) =>
                                setVoiceoverLanguage(e.target.value as 'English' | 'Nepali')
                              }
                              className="min-h-[34px] rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-800"
                            >
                              <option value="English">English</option>
                              <option value="Nepali">Nepali (नेपाली + Eng Terms)</option>
                            </select>
                            <select
                              aria-label="Narrator Persona"
                              value={voiceoverVoice}
                              onChange={(e) =>
                                setVoiceoverVoice(normalizeVoicePersona(e.target.value))
                              }
                              className="min-h-[34px] rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-800"
                            >
                              {VOICE_PERSONA_LIST.map((vp) => (
                                <option key={vp.id} value={vp.id}>
                                  {vp.shortLabel}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              disabled={previewingVoice}
                              onClick={() => void handlePreviewVoice()}
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-800 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
                            >
                              {previewingVoice ? <Loader2 className="w-3 h-3 animate-spin" /> : <Volume2 className="w-3 h-3 text-blue-700" />}
                              <span>Preview</span>
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          role="switch"
                          aria-checked={voiceoverEnabled}
                          onClick={() => {
                            userToggledVoiceoverRef.current = true;
                            setVoiceoverEnabled((v) => {
                              const next = !v;
                              if (next) setNarrateBrandingOutro(true);
                              return next;
                            });
                          }}
                          className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold transition-colors cursor-pointer ${
                            voiceoverEnabled
                              ? 'bg-blue-700 text-white'
                              : 'border border-slate-200 bg-white text-slate-700'
                          }`}
                        >
                          {voiceoverEnabled ? 'ON' : 'OFF'}
                        </button>
                      </div>
                    </div>

                    {voiceoverEnabled && (
                      <>
                        <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label
                            htmlFor="py-voice-speed-slider"
                            className="text-[11px] font-semibold text-slate-700"
                          >
                            Voiceover Speed ({VOICE_SPEED_MIN}x – {VOICE_SPEED_MAX}x)
                          </label>
                          <span className="rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-800 tabular-nums">
                            {VOICE_SPEED_OPTIONS.find((opt) => Math.abs(opt.value - voiceoverSpeed) < 0.001)?.label ??
                              formatVoiceSpeed(voiceoverSpeed)}
                          </span>
                        </div>
                        <input
                          id="py-voice-speed-slider"
                          aria-label="Voice Speed"
                          type="range"
                          min={VOICE_SPEED_MIN}
                          max={VOICE_SPEED_MAX}
                          step={VOICE_SPEED_STEP}
                          value={voiceoverSpeed}
                          onChange={(e) => handleSelectVoiceoverSpeed(e.target.value)}
                          className="w-full accent-blue-700 cursor-pointer"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          {VOICE_SPEED_PRESETS.map((preset) => {
                            const active = Math.abs(voiceoverSpeed - preset) < 0.01;
                            return (
                              <button
                                key={preset}
                                type="button"
                                onClick={() => handleSelectVoiceoverSpeed(preset)}
                                className={`min-h-[24px] rounded-md px-2 py-0.5 text-[10px] font-semibold tabular-nums transition-colors cursor-pointer ${
                                  active
                                    ? 'bg-blue-700 text-white'
                                    : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                                }`}
                              >
                                {formatVoiceSpeed(preset)}
                              </button>
                            );
                          })}
                        </div>
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <label
                              htmlFor="py-voice-engine-select"
                              className="text-[11px] font-semibold text-slate-700"
                            >
                              Voice Engine (Consistent Across Scenes)
                            </label>
                            <span
                              className={`text-[11px] font-medium ${
                                voiceStudioStatus.available ? 'text-emerald-700' : 'text-slate-500'
                              }`}
                            >
                              {voiceStudioStatus.statusLabel}
                            </span>
                          </div>
                          <select
                            id="py-voice-engine-select"
                            value={voiceEngine}
                            onChange={(e) => setVoiceEngine(normalizeVoiceEngine(e.target.value))}
                            className="min-h-[34px] w-full rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-800"
                          >
                            {VOICE_ENGINE_OPTIONS.map((opt) => (
                              <option key={opt.id} value={opt.id}>
                                {opt.label}
                              </option>
                            ))}
                          </select>

                          {(voiceEngine === 'voice_studio' || voiceEngine === 'auto') && (
                            <div className="space-y-2 border-t border-slate-100 pt-2">
                              <div className="flex items-center gap-1.5">
                                <input
                                  aria-label="VoiceStudio Server URL (Python Mode)"
                                  type="url"
                                  value={voiceStudioUrl}
                                  onChange={(e) => setVoiceStudioUrl(e.target.value)}
                                  placeholder={`VoiceStudio URL (default ${DEFAULT_VOICE_STUDIO_URL})`}
                                  className="min-h-[32px] flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-800 placeholder:text-slate-400"
                                />
                                <button
                                  type="button"
                                  disabled={voiceStudioStatus.loading}
                                  onClick={() => void fetchVoiceProviders(voiceStudioUrl, true)}
                                  className="inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
                                >
                                  {voiceStudioStatus.loading ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <RefreshCw className="w-3 h-3 text-blue-700" />
                                  )}
                                  <span>Test</span>
                                </button>
                              </div>
                              {voiceStudioUrlInvalid && (
                                <p className="text-[11px] text-red-700">
                                  Enter a valid http:// or https:// endpoint without embedded credentials.
                                </p>
                              )}
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <select
                                  aria-label="VoiceStudio Model (Python Mode)"
                                  value={voiceStudioModel}
                                  onChange={(e) =>
                                    setVoiceStudioModel(normalizeVoiceStudioModel(e.target.value))
                                  }
                                  className="min-h-[32px] w-full rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-800"
                                >
                                  {Array.from(
                                    new Set([
                                      ...VOICE_STUDIO_MODELS.map((m) => m.id),
                                      ...voiceStudioStatus.models,
                                    ])
                                  ).map((modelId) => {
                                    const spec = VOICE_STUDIO_MODELS.find((m) => m.id === modelId);
                                    return (
                                      <option key={modelId} value={modelId}>
                                        {spec ? spec.label : modelId}
                                      </option>
                                    );
                                  })}
                                </select>
                                <select
                                  aria-label="VoiceStudio Voice (Python Mode)"
                                  value={voiceStudioVoice}
                                  onChange={(e) =>
                                    setVoiceStudioVoice(
                                      e.target.value ? normalizeVoiceStudioVoice(e.target.value) : ''
                                    )
                                  }
                                  className="min-h-[32px] w-full rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-800"
                                >
                                  <option value="">
                                    Match Persona ({VOICE_PERSONAS[voiceoverVoice].voiceStudioVoice})
                                  </option>
                                  {(voiceStudioStatus.voices.length > 0
                                    ? voiceStudioStatus.voices.map((v) => ({
                                        id: v.id,
                                        label: v.language ? `${v.name} (${v.language})` : v.name,
                                      }))
                                    : Array.from(
                                        new Set(VOICE_PERSONA_LIST.map((p) => p.voiceStudioVoice))
                                      ).map((id) => ({ id, label: id }))
                                  ).map((v) => (
                                    <option key={v.id} value={v.id}>
                                      {v.label}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>
                          )}
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold text-slate-700">
                              Number Pronunciation in TTS
                            </span>
                            <button
                              type="button"
                              disabled={testingNumberVoice || previewingVoice}
                              onClick={() => void handleTestNumberVoice()}
                              className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 text-[11px] font-medium text-blue-900 hover:bg-blue-100 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                            >
                              {testingNumberVoice ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Volume2 className="w-3 h-3 text-blue-700" />
                              )}
                              <span>Test number voice</span>
                            </button>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={() => setTtsNumberMode('latin')}
                              className={`min-h-[32px] rounded-md border px-2 text-left text-[11px] cursor-pointer ${
                                ttsNumberMode === 'latin'
                                  ? 'border-blue-600 bg-blue-50 text-blue-950 font-semibold'
                                  : 'border-slate-200 bg-slate-50 text-slate-700'
                              }`}
                            >
                              Latin English words (&ldquo;seven&rdquo;)
                            </button>
                            <button
                              type="button"
                              onClick={() => setTtsNumberMode('devanagari_phonetic')}
                              className={`min-h-[32px] rounded-md border px-2 text-left text-[11px] cursor-pointer ${
                                ttsNumberMode === 'devanagari_phonetic'
                                  ? 'border-blue-600 bg-blue-50 text-blue-950 font-semibold'
                                  : 'border-slate-200 bg-slate-50 text-slate-700'
                              }`}
                            >
                              Devanagari phonetic (&ldquo;सेभेन&rdquo;)
                            </button>
                          </div>
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 space-y-1.5">
                          <label className="block text-[11px] font-semibold text-slate-700">
                            If the voice limit is reached
                          </label>
                          <select
                            aria-label="If the voice limit is reached"
                            value={voiceLimitPolicy}
                            onChange={(e) => setVoiceLimitPolicy(normalizeVoiceLimitPolicy(e.target.value))}
                            className="w-full min-h-[34px] rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-800"
                          >
                            {VOICE_LIMIT_POLICY_OPTIONS.map((opt) => (
                              <option key={opt.id} value={opt.id}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                          <p className="text-[10px] text-slate-500">
                            {VOICE_LIMIT_POLICY_OPTIONS.find((o) => o.id === voiceLimitPolicy)?.description}
                          </p>
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 space-y-2">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                              Voice request mode
                            </label>
                            <select
                              aria-label="Voice request mode (Python Mode)"
                              value={voiceRequestMode}
                              onChange={(e) => setVoiceRequestMode(normalizeVoiceRequestMode(e.target.value))}
                              className="w-full min-h-[34px] rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-800"
                            >
                              {VOICE_REQUEST_MODE_OPTIONS.map((opt) => (
                                <option key={opt.id} value={opt.id}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                            <p className="mt-1 text-[10px] text-slate-500">
                              {VOICE_REQUEST_MODE_OPTIONS.find((o) => o.id === voiceRequestMode)?.description}
                            </p>
                          </div>
                          <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100">
                            <label className="text-[11px] font-medium text-slate-700">
                              My daily request limit
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={10000}
                              aria-label="My daily request limit (Python Mode)"
                              value={dailyVoiceLimit}
                              onChange={(e) => setDailyVoiceLimit(normalizeDailyVoiceRequestLimit(e.target.value))}
                              className="w-20 min-h-[30px] rounded-md border border-slate-200 bg-slate-50 px-2 text-xs text-right tabular-nums text-slate-800"
                            />
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[10px] text-slate-600 tabular-nums">
                              Used today: {voiceUsageToday?.usedRequests ?? 0} / {dailyVoiceLimit} (resets midnight Asia/Kathmandu)
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={voiceRequestPreviewBusy}
                                onClick={() => void handlePreviewVoiceRequests()}
                                className="inline-flex min-h-[28px] items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-medium text-blue-900 hover:bg-blue-100 disabled:opacity-50 cursor-pointer"
                              >
                                {voiceRequestPreviewBusy ? 'Counting…' : 'Preview request count'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setVoiceQueueOpen(true)}
                                className="inline-flex min-h-[28px] items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                              >
                                Voice queue
                              </button>
                            </div>
                          </div>
                          {voiceRequestPreview && (
                            <p
                              className={`rounded-md border px-2 py-1.5 text-[11px] ${
                                voiceRequestPreview.enoughQuota
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                                  : 'border-amber-200 bg-amber-50 text-amber-950'
                              }`}
                            >
                              {voiceRequestPreview.message}
                            </p>
                          )}
                        </div>
                        {voicePreviewNote && (
                          <p className="text-[11px] text-slate-600">{voicePreviewNote}</p>
                        )}
                        {voicePreviewError && (
                          <p className="text-[11px] text-red-700">{voicePreviewError}</p>
                        )}
                        <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
                          <div>
                            <p className="text-[11px] font-semibold text-slate-800">
                              Precise sync (mark muxing)
                            </p>
                            <p className="text-[10px] text-slate-500">
                              Places sentences at measured Manim mark() timestamps via FFmpeg
                            </p>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-label="Toggle Precise sync (Python Mode)"
                            aria-checked={preciseSync}
                            onClick={() => setPreciseSync((v) => !v)}
                            className={`min-h-[28px] shrink-0 rounded-md px-2 text-[11px] font-semibold transition-colors cursor-pointer ${
                              preciseSync
                                ? 'bg-blue-700 text-white'
                                : 'border border-slate-200 bg-slate-50 text-slate-600'
                            }`}
                          >
                            {preciseSync ? 'ON' : 'OFF'}
                          </button>
                        </div>
                      </>
                    )}

                    {pythonSlideInfo?.isSlideDeck && (
                      <div className="rounded-lg border border-blue-200 bg-blue-50/80 px-2.5 py-2 text-[11px] leading-relaxed text-blue-950">
                        <p className="font-semibold">
                          Manim Slides detected · {pythonSlideInfo.slideCount} clickable slide{pythonSlideInfo.slideCount === 1 ? '' : 's'}
                        </p>
                        <p className="mt-0.5 text-[10px] text-blue-800">
                          Render as interactive slides to click through animations side-by-side like PowerPoint or export an offline HTML deck.
                        </p>
                      </div>
                    )}

                    {embeddedNarrationInfo && (
                      <div
                        className={`rounded-lg border px-2.5 py-2 text-[11px] leading-relaxed ${
                          voiceoverEnabled
                            ? 'border-emerald-200 bg-emerald-50/80 text-emerald-900'
                            : 'border-amber-200 bg-amber-50/80 text-amber-900'
                        }`}
                      >
                        <p className="font-semibold">
                          {voiceoverEnabled
                            ? `Using exact narration found in your Python code (${embeddedNarrationInfo.count} section${embeddedNarrationInfo.count === 1 ? '' : 's'}).`
                            : `Narration detected in your Python code (${embeddedNarrationInfo.count} section${embeddedNarrationInfo.count === 1 ? '' : 's'}) — turn Voiceover ON to speak your exact script.`}
                        </p>
                        {embeddedNarrationInfo.preview && (
                          <p className="mt-0.5 text-[10px] opacity-85 line-clamp-2">
                            &ldquo;{embeddedNarrationInfo.preview}&rdquo;
                          </p>
                        )}
                      </div>
                    )}

                    {voiceoverEnabled && includeBrandingOutro && (
                      <div className="flex items-center justify-between gap-2 rounded-lg border border-blue-100 bg-white/80 px-2.5 py-1.5">
                        <span className="text-[11px] font-medium text-slate-700">
                          Narrate Branding Outro (Follow Math&apos;s Stuff)
                        </span>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={narrateBrandingOutro}
                          onClick={() => setNarrateBrandingOutro((v) => !v)}
                          className={`min-h-[28px] rounded-md px-2 text-[11px] font-semibold transition-colors cursor-pointer ${
                            narrateBrandingOutro
                              ? 'bg-blue-700 text-white'
                              : 'border border-slate-200 bg-white text-slate-600'
                          }`}
                        >
                          {narrateBrandingOutro ? 'ON (Default)' : 'OFF'}
                        </button>
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 border-t border-slate-200/80 pt-2">
                      <span className="text-xs font-medium text-slate-700">
                        Ending Outro (Follow Math&apos;s Stuff · Comment · Like · Share)
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={includeBrandingOutro}
                        onClick={() => setIncludeBrandingOutro((v) => !v)}
                        className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold transition-colors cursor-pointer ${
                          includeBrandingOutro
                            ? 'bg-emerald-700 text-white'
                            : 'border border-slate-200 bg-white text-slate-700'
                        }`}
                      >
                        {includeBrandingOutro ? 'ON' : 'OFF'}
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-2 border-t border-slate-200/80 pt-2">
                      <div>
                        <span className="block text-xs font-medium text-slate-700">
                          Auto-Correct Errors &amp; Missing Code
                        </span>
                        <span className="block text-[11px] text-slate-500">
                          Automatically fixes syntax, missing imports, missing Scene class, and Manim errors
                        </span>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={autoCorrectPython}
                        onClick={() => setAutoCorrectPython((v) => !v)}
                        className={`min-h-[34px] shrink-0 rounded-lg px-3 text-xs font-semibold transition-colors cursor-pointer ${
                          autoCorrectPython
                            ? 'bg-emerald-700 text-white'
                            : 'border border-slate-200 bg-white text-slate-700'
                        }`}
                      >
                        {autoCorrectPython ? 'ON' : 'OFF'}
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={isRendering || !pythonCode.trim() || (!autoCorrectPython && !!syntaxError)}
                      onClick={() => {
                        ensureLibraryNamedBeforeAction('Render', (libItem) => {
                          void handleRenderDirectPython(
                            pythonCode,
                            selectedScene,
                            'python',
                            undefined,
                            undefined,
                            libItem
                          );
                        });
                      }}
                      className="inline-flex min-h-[48px] flex-1 sm:flex-none items-center justify-center gap-2 rounded-xl bg-blue-700 px-6 py-3 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      {isRendering ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Play className="w-4 h-4" />
                      )}
                      <span>
                        {isRendering
                          ? 'Rendering Code...'
                          : !forceSingleJob && lessonEstimateAssessment.autoChapterMode && pythonChapters.length >= 2
                          ? `Render ${pythonChapters.length} Chapters`
                          : 'Render Code'}
                      </span>
                    </button>

                    {pythonSlideInfo?.isSlideDeck && (
                      <button
                        type="button"
                        disabled={isRendering || !pythonCode.trim() || (!autoCorrectPython && !!syntaxError)}
                        onClick={async () => {
                          setFixSuggestion(null);
                          setAutoFixMessage(null);
                          setReadyExport(null);
                          const effResolution = resolution;
                          const useFastPreview = fastPreview && (effResolution === '360p' || effResolution === '480p');
                          setActiveJob((prev) => ({
                            ...prev,
                            mode: 'python',
                            status: 'preparing',
                            statusLabel: 'Preparing Manim Slides',
                            logs: [],
                            isSlideDeck: true,
                            slideDeckId: undefined,
                            slideCount: pythonSlideInfo.slideCount,
                            orientation,
                            resolution: effResolution,
                            ...(renderFps !== 'auto' ? { fps: renderFps } : {}),
                            fastPreview: useFastPreview,
                            colorPalette,
                            error: undefined,
                          }));
                          try {
                            const hasEmbeddedVo =
                              /class\s+\w+\s*\([^)]*\b(?:LessonSlide|VoiceoverSlide)\b[^)]*\)/.test(pythonCode) &&
                              /\bself\.voiceover\s*\(/.test(pythonCode);
                            const result = await fetchApiJson<{ jobId?: string; error?: string }>(
                              '/api/jobs/render-slides',
                              {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                  code: pythonCode,
                                  sceneName: selectedScene || pythonSlideInfo.slideClassNames[0] || '',
                                  title: selectedScene || 'Manim Slide Deck',
                                  resolution: effResolution,
                                  ...(renderFps !== 'auto' ? { fps: renderFps } : {}),
                                  fastPreview: useFastPreview,
                                  orientation,
                                  colorPalette,
                                  textScale,
                                  objectScale,
                                  watermark,
                                  autoCorrect: autoCorrectPython,
                                  narrated: hasEmbeddedVo || voiceoverEnabled,
                                  voiceoverVoice,
                                  voiceoverLanguage,
                                  voiceoverSpeed,
                                  voiceEngine,
                                  ...(resolvedVoiceStudioUrl ? { voiceStudioUrl: resolvedVoiceStudioUrl } : {}),
                                  voiceStudioModel,
                                  ...(voiceStudioVoice ? { voiceStudioVoice } : {}),
                                  ttsNumberMode,
                                  voiceLimitPolicy,
                                  voiceRequestMode,
                                  dailyVoiceLimit,
                                  libraryItemId: activeLibraryItem?.id,
                                  libraryName: activeLibraryItem?.name,
                                  librarySeries: activeLibraryItem?.series,
                                  libraryPartNo: activeLibraryItem?.partNo,
                                  libraryPartOf: activeLibraryItem?.partOf,
                                  ...(activeLibraryItem?.series ? { seriesKey: activeLibraryItem.series } : {}),
                                  aiProvider,
                                  arenaModel,
                                }),
                              }
                            );
                            if (!result.ok || !result.data?.jobId) {
                              setActiveJob((prev) => ({
                                ...prev,
                                status: 'failed',
                                statusLabel: 'Failed',
                                error: result.error || result.data?.error || 'Could not start slide render.',
                              }));
                              return;
                            }
                            startPollingJob(result.data.jobId, 'python', orientation, effResolution);
                          } catch (err: unknown) {
                            setActiveJob((prev) => ({
                              ...prev,
                              status: 'failed',
                              statusLabel: 'Failed',
                              error: err instanceof Error ? err.message : 'Could not start slide render.',
                            }));
                          }
                        }}
                        className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs font-semibold text-blue-900 hover:bg-blue-100 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <Presentation className="w-4 h-4" />
                        <span>Render Slides ({pythonSlideInfo.slideCount})</span>
                      </button>
                    )}

                    {pythonSlideInfo?.isSlideDeck && (
                      <div className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
                        <strong className="text-slate-800">Narrated slides tip:</strong>{' '}
                        Inherit from <code className="font-mono">LessonSlide</code>, put one{' '}
                        <code className="font-mono">with self.voiceover(text=...)</code> block per slide, and call{' '}
                        <code className="font-mono">self.next_slide(title=...)</code> after the block closes.
                        {voiceoverEnabled && pythonCode.trim().length > 0 && (() => {
                          const est = estimateTtsCost([pythonCode], voiceoverSpeed);
                          return est.sentenceCount > 0 ? (
                            <span className="ml-2 text-slate-500 tabular-nums">
                              · Est. {est.sentenceCount} sentences ({est.estimatedMinutes} min, ~${est.estimatedCostUsd.toFixed(4)})
                            </span>
                          ) : null;
                        })()}
                      </div>
                    )}

                    {pythonChapters.length >= 2 && (
                      <button
                        type="button"
                        disabled={isRendering || !pythonCode.trim()}
                        onClick={() => {
                          ensureLibraryNamedBeforeAction('Render Chapters', (libItem) => {
                            void handleRenderChapters(
                              pythonCode,
                              selectedScene,
                              'python',
                              undefined,
                              undefined,
                              false,
                              libItem
                            );
                          });
                        }}
                        className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs font-semibold text-blue-900 hover:bg-blue-100 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        Render in Chapters ({pythonChapters.length})
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={!pythonCode.trim()}
                      onClick={() => handleDownloadPythonFile(pythonCode, selectedScene || 'mathmotion_scene')}
                      className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      Download .py
                    </button>

                    <button
                      type="button"
                      disabled={isRendering}
                      onClick={() => {
                        setPythonCode(DEFAULT_PYTHON_SAMPLE);
                        lastValidPythonCodeRef.current = DEFAULT_PYTHON_SAMPLE;
                        setSelectedScene('TriangleAngleSum');
                        setFixSuggestion(null);
                        setAutoFixMessage(null);
                        setActiveLibraryItem(null);
                        setUnlinkedCodeImported(false);
                        lastSyncedLibraryCodeRef.current = '';
                      }}
                      className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      Load Sample Scene
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Right Column: Rendering Stage & Video Output */}
            <div className="lg:col-span-6">
              <VideoPreviewStage
                job={activeJob}
                onRefine={handleRefineAnimation}
                onRerenderEditedCode={(edited, scene) =>
                  handleRenderDirectPython(edited, scene, 'text')
                }
                onExportHighQuality={handleExportHighQuality}
                exportingQuality={exportingQuality}
                exportingFps={exportingFps}
                exportProgressLabel={exportProgressLabel}
                readyExport={readyExport}
                onCancelRender={handleCancelRender}
                onAutoFixAndRerender={handleAutoFixAndRerender}
                autoFixRerendering={autoFixRerendering}
                astWarnings={mode === 'python' ? pythonAstWarnings : activeJob.astWarnings}
                onApplyGlobalSpeed={handleApplyGlobalSpeed}
                applyingGlobalSpeed={applyingGlobalSpeed}
                textScale={textScale}
                onTextScaleChange={setTextScale}
                objectScale={objectScale}
                onObjectScaleChange={setObjectScale}
                colorPalette={colorPalette}
                onColorPaletteChange={selectColorPalette}
                onRerenderVisualScale={handleRerenderVisualScale}
                onApplySceneEdits={handleApplySceneEdits}
                applyingSceneEdit={applyingSceneEdit}
                onRequestSuggestFix={handleRequestSuggestFix}
                suggestingFix={suggestingFix}
                fixSuggestion={fixSuggestion}
                onApplySuggestedFix={() => {
                  if (!fixSuggestion) return;
                  pushPythonHistory(pythonCode);
                  setPythonCode(fixSuggestion.suggestedCode);
                  if (fixSuggestion.sceneClassName) {
                    setSelectedScene(fixSuggestion.sceneClassName);
                  }
                  setFixSuggestion(null);
                }}
                onDismissSuggestedFix={() => setFixSuggestion(null)}
                onSwitchToPythonMode={() => {
                  setMode('python');
                  setActiveJob({
                    ...INITIAL_JOB,
                    mode: 'python',
                    orientation,
                    resolution,
                    colorPalette,
                  });
                }}
                onFixWithGenerator={() =>
                  handleFixWithGenerator(
                    activeJob.pythonCode || pythonCode,
                    activeJob.sceneClassName || selectedScene
                  )
                }
                onRenderInChapters={() => {
                  const targetCode = activeJob.pythonCode || pythonCode;
                  const targetScene = activeJob.sceneClassName || selectedScene;
                  void handleRenderChapters(targetCode, targetScene, activeJob.mode || mode);
                }}
                onRetryChapter={handleRetryChapter}
                retryingChapterId={retryingChapterId}
                onSwitchToQuickQuality={handleSwitchToQuickQuality}
                onRetryWithoutVoice={handleRetryWithoutVoice}
                onOpenRenderDoctor={() => openRenderDoctor(false)}
                teacherNotes={teacherNotes}
                onTeacherNotesChange={(notes) => {
                  setTeacherNotes(notes);
                  setActiveJob((prev) => ({
                    ...prev,
                    teacherNotes: notes,
                  }));
                }}
                onNotebookPlanChange={({ plan, report, pythonCode: nextCode }) => {
                  setActiveJob((prev) => ({
                    ...prev,
                    notebookPlan: plan,
                    detailReport: report,
                    ...(nextCode ? { pythonCode: nextCode } : {}),
                  }));
                  if (nextCode && mode === 'python') {
                    setPythonCode(nextCode);
                  }
                }}
                onOpenInEditor={() => openProjectInEditor()}
                onOpenSlideDeck={(deckId) => {
                  setActiveSlideDeckId(deckId);
                  setSlideDeckRefreshSignal((n) => n + 1);
                  setMode('slides');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                savedOnDevice={Boolean(activeJob.videoUrl && savedVideoUrls[activeJob.videoUrl])}
                onSaveToDevice={
                  activeJob.videoUrl
                    ? async () => {
                        const url = activeJob.videoUrl!;
                        const id = `vid_${activeJob.jobId || Date.now().toString(36)}`;
                        await saveVideoFromUrlToDevice({
                          id,
                          title: activeJob.topicIdentified || activeJob.sceneClassName || 'MathMotion Animation',
                          videoUrl: url,
                          filename: activeJob.filename || `${activeJob.sceneClassName || 'mathmotion'}.mp4`,
                          resolution: activeJob.resolution,
                          fps: activeJob.fps,
                          orientation: activeJob.orientation,
                          pythonCode: activeJob.pythonCode,
                        });
                        setSavedVideoUrls((prev) => ({ ...prev, [url]: true }));
                        setDeviceRefreshKey((k) => k + 1);
                        const list = await listDeviceFiles().catch(() => []);
                        setDeviceFileCount(list.length);
                      }
                    : undefined
                }
                onResumePausedJob={async (jobId, opts) => {
                  const res = await fetchApiJson<{ ok?: boolean; error?: string }>(
                    `/api/jobs/${encodeURIComponent(jobId)}/resume`,
                    {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify(opts || {}),
                    }
                  );
                  if (res.ok) {
                    startPollingJob(jobId, activeJob.mode || 'python', activeJob.orientation || orientation, activeJob.resolution || resolution);
                  } else if (res.error) {
                    setActiveJob((prev) => ({ ...prev, pauseReason: res.error }));
                  }
                }}
                onUseBackupForRemaining={async (jobId) => {
                  const res = await fetchApiJson<{ ok?: boolean; error?: string }>(
                    `/api/jobs/${encodeURIComponent(jobId)}/use-backup-remaining`,
                    { method: 'POST' }
                  );
                  if (res.ok) {
                    startPollingJob(jobId, activeJob.mode || 'python', activeJob.orientation || orientation, activeJob.resolution || resolution);
                  } else if (res.error) {
                    setActiveJob((prev) => ({ ...prev, pauseReason: res.error }));
                  }
                }}
                onAddVoiceLater={() => {
                  void openProjectInEditor();
                }}
                lastWorkingVersionLabel={
                  lastWorkingLibraryVersion ? `v${lastWorkingLibraryVersion.versionNumber}` : null
                }
                onRestoreLastWorkingVersion={
                  lastWorkingLibraryVersion ? () => void handleRestoreLastWorkingLibraryVersion() : undefined
                }
              />
            </div>
          </div>
          )}
        </section>

        {/* Creator & Animator Code Showcase Library */}
        <CreatorGallerySection
          isRendering={isRendering}
          onLoadAndAiUpgrade={handleLoadCreatorTemplate}
          onRenderAndDownloadHd={handleRenderCreatorTemplateHd}
        />

        {/* Nepal CDC Curriculum Browser */}
        {filteredTopics.length > 0 && (
          <section id="curriculum" className="border-t border-slate-200 pt-10 space-y-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="text-xl font-semibold text-slate-900">
                  {classLevel === 'Higher Mathematics'
                    ? 'Higher Mathematics (3Blue1Brown Style Topics)'
                    : 'Nepal CDC Class 8–10 Curriculum Topics'}
                </h2>
                <p className="text-sm text-slate-500 mt-0.5">
                  Showing topics for {classLevel} · {subject}. Choose Quick Basic or 3B1B Animo style for any topic.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {filteredTopics.map((topic) => (
                <div
                  key={topic.id}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4"
                >
                  <div>
                    <span className="text-xs font-medium text-blue-700">{topic.unit}</span>
                    <h3 className="mt-1 text-sm font-semibold text-slate-900">{topic.title}</h3>
                    <p className="mt-1.5 text-xs text-slate-600 line-clamp-2 leading-relaxed">
                      {topic.samplePrompt}
                    </p>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                    <button
                      type="button"
                      onClick={() => {
                        setMode('text');
                        setSelectedTopicId(topic.id);
                        setPrompt(topic.samplePrompt);
                        setComplexity('Simple educational');
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="min-h-[36px] rounded-lg border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      Quick Basic
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('text');
                        setSelectedTopicId(topic.id);
                        setPrompt(topic.advancedPrompt);
                        setComplexity('Detailed step-by-step');
                        if (durationSec < 60) setDurationSec(60);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="min-h-[36px] rounded-lg border border-blue-200 bg-blue-50/80 px-3 py-1 text-xs font-medium text-blue-800 hover:bg-blue-100 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      3B1B Animo (Long)
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Recent Projects & Render History */}
        <RecentProjectsSection
          projects={projects}
          onViewVideo={(proj) => {
            if (proj.colorPalette) selectColorPalette(proj.colorPalette);
            if (typeof proj.voiceoverSpeed === 'number') {
              const resolvedProjSpeed = resolveVoiceoverSpeedWithMigration({
                savedSpeed: proj.voiceoverSpeed,
                customSelected: proj.voiceoverSpeedCustom,
                migratedVersion: proj.voiceoverSpeedVersion,
              });
              setVoiceoverSpeed(resolvedProjSpeed);
            }
            if (proj.ttsNumberMode) setTtsNumberMode(normalizeTtsNumberMode(proj.ttsNumberMode));
            if (proj.watermark) setWatermark(normalizeWatermarkSettings(proj.watermark));
            setActiveJob({
              mode: proj.mode,
              status: 'completed',
              statusLabel: 'Completed',
              logs: [],
              topicIdentified: proj.title,
              grade: proj.classLevel,
              subject: proj.subject,
              sceneClassName: proj.sceneClassName,
              pythonCode: proj.pythonCode,
              videoUrl: proj.videoUrl,
              filename: proj.filename,
              orientation: proj.orientation,
              resolution: proj.resolution,
              fps: proj.fps,
              hasVoiceover: proj.hasVoiceover,
              voiceoverVoice: proj.voiceoverVoice,
              voiceoverLanguage: proj.voiceoverLanguage,
              voiceoverSpeed: proj.voiceoverSpeed,
              voiceoverScript: proj.voiceoverScript,
              voiceEngine: proj.voiceEngine,
              voiceStudioModel: proj.voiceStudioModel,
              voiceStudioVoice: proj.voiceStudioVoice,
              sceneSegments: proj.sceneSegments,
              colorPalette: proj.colorPalette,
              includeBrandingOutro: proj.includeBrandingOutro,
              detailLevel: proj.detailLevel,
              notebookPlan: proj.notebookPlan,
              detailReport: proj.detailReport,
              teacherNotes: proj.teacherNotes,
              chapterMarkers: proj.chapterMarkers,
              isChapterRender: Boolean(proj.chapterMarkers && proj.chapterMarkers.length > 0),
            });
            if (proj.teacherNotes) {
              setTeacherNotes(proj.teacherNotes);
            }
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onReopenPrompt={(proj) => {
            setMode('text');
            if (proj.prompt) setPrompt(proj.prompt);
            if (
              proj.classLevel === 'Class 8' ||
              proj.classLevel === 'Class 9' ||
              proj.classLevel === 'Class 10' ||
              proj.classLevel === 'Higher Mathematics'
            ) {
              setClassLevel(proj.classLevel);
            }
            if (
              proj.subject === 'Compulsory Mathematics' ||
              (proj.subject === 'Optional Mathematics' && proj.classLevel !== 'Class 8') ||
              proj.subject === 'Calculus & Real Analysis' ||
              proj.subject === 'Linear Algebra & Complex'
            ) {
              setSubject(proj.subject);
            }
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onReuseCode={(proj) => {
            setMode('python');
            setPythonCode(proj.pythonCode);
            lastValidPythonCodeRef.current = proj.pythonCode;
            setSelectedScene(proj.sceneClassName);
            setFixSuggestion(null);
            setAutoFixMessage(null);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onOpenInEditor={(proj) => openProjectInEditor(proj.id)}
          onDeleteProject={handleDeleteProject}
        />

        {/* Concise Teacher Guide */}
        <section id="guide" className="border-t border-slate-200 pt-10 pb-6">
          <h2 className="text-xl font-semibold text-slate-900">How to use MathMotion Studio</h2>
          <div className="mt-4 grid grid-cols-1 gap-6 md:grid-cols-3 text-sm text-slate-600 leading-relaxed">
            <div>
              <h3 className="font-semibold text-slate-900">1. Choose Class &amp; Subject</h3>
              <p className="mt-1">
                Select Class 8, Class 9, or Class 10 and Compulsory or Optional Mathematics so lessons
                match Nepal CDC notation and depth.
              </p>
            </div>
            <div>
              <h3 className="font-semibold text-slate-900">2. Render Lesson or Paste Code</h3>
              <p className="mt-1">
                Write a plain English instruction in Text-to-Animation, or switch to Python Code Mode
                to render Manim Community Edition scripts directly.
              </p>
            </div>
            <div>
              <h3 className="font-semibold text-slate-900">3. Fine-Tune in Editor &amp; Export</h3>
              <p className="mt-1">
                Click <strong>Open in Editor</strong> after rendering to snap voiceover sentences with
                Auto-Align, drag/trim/split stages, fit scenes to voiceover without re-running Manim,
                add board callouts, preview, and export final MP4.
              </p>
            </div>
          </div>
        </section>
      </main>

      <StoryboardModal
        open={storyboardOpen}
        loading={storyboardLoading}
        plan={storyboardPlan}
        error={storyboardError}
        colorPalette={colorPalette}
        onClose={() => setStoryboardOpen(false)}
        onApproveAndRender={(editedPlan) => {
          setStoryboardPlan(editedPlan);
          setStoryboardOpen(false);
          void handleGenerateFromText(prompt, editedPlan);
        }}
      />

      <NotebookImportModal
        open={notebookImportOpen}
        onClose={() => setNotebookImportOpen(false)}
        classLevel={classLevel}
        subject={subject}
        voiceoverLanguage={voiceoverLanguage}
        onApplyImportedLesson={({
          question,
          teacherNotes: importedNotes,
          plan,
          report,
          pythonCode: importedCode,
          sceneClassName: importedScene,
        }) => {
          setMode('text');
          setPrompt(question);
          setDetailLevel('notebook');
          setTeacherNotes(importedNotes);
          setPythonCode(importedCode);
          setSelectedScene(importedScene);
          setActiveJob((prev) => ({
            ...prev,
            mode: 'text',
            status: 'idle',
            statusLabel: 'Notebook imported',
            topicIdentified: question.slice(0, 72),
            pythonCode: importedCode,
            sceneClassName: importedScene,
            detailLevel: 'notebook',
            notebookPlan: plan,
            detailReport: report,
            teacherNotes: importedNotes,
            error: undefined,
          }));
        }}
      />

      <RenderDoctorModal
        open={doctorOpen}
        onClose={() => setDoctorOpen(false)}
        doctorReport={doctorReport}
        doctorLoading={doctorLoading}
        doctorError={doctorError}
        onRunDoctor={runRenderDoctorCheck}
        config={reliabilityConfig}
        onSaveConfig={saveReliabilityConfig}
        savingConfig={savingConfig}
      />

      <LibraryPickerModal
        open={libraryPickerState.open}
        initialTab={libraryPickerState.initialTab}
        onClose={() => setLibraryPickerState((p) => ({ ...p, open: false }))}
        onSelect={({ item, version, asNewLessonFromTemplate }) => {
          if (asNewLessonFromTemplate) {
            void createLibraryItem({
              name: asNewLessonFromTemplate.newName,
              code: version.code,
              series: item.series,
              classLevel: item.classLevel,
              subject: item.subject,
              topic: item.topic,
              chapter: item.chapter,
              tags: item.tags,
              sceneClassName: item.sceneClassName,
              orientation: item.orientation,
              language: item.language,
              isTemplate: false,
              parentItemId: asNewLessonFromTemplate.parentItemId,
              source: 'from-render',
              label: 'manual',
              narrationScript: version.narrationScript,
              voiceSettings: item.voiceSettings,
            })
              .then((created) => {
                applyLibraryItemToWorkspace(created.item, created.version, {
                  switchToPython: true,
                  parentId: asNewLessonFromTemplate.parentItemId,
                });
              })
              .catch(() => {
                applyLibraryItemToWorkspace(item, version, {
                  switchToPython: true,
                  parentId: asNewLessonFromTemplate.parentItemId,
                });
              });
            return;
          }
          applyLibraryItemToWorkspace(item, version, {
            switchToPython: true,
            parentId: item.id,
          });
        }}
      />

      <PreRenderNameModal
        open={preRenderNameState.open}
        suggestedName={preRenderNameState.suggestedName}
        actionLabel={preRenderNameState.actionLabel}
        onCancel={() =>
          setPreRenderNameState({
            open: false,
            suggestedName: '',
            actionLabel: 'Render',
            pendingAction: null,
          })
        }
        onConfirm={(opts) => void handleConfirmPreRenderName(opts)}
      />

      <SaveOrEditLibraryModal
        open={saveLibraryModal.open}
        mode="create"
        initialItem={{
          name: activeLibraryItem
            ? `${activeLibraryItem.name} (copy)`
            : guessCodeTitleFromPython(pythonCode, selectedScene || 'Untitled Lesson'),
          series: activeLibraryItem?.series || '',
          classLevel,
          subject,
          topic: selectedTopicObj?.title || activeJob.topicIdentified || '',
          tags: activeLibraryItem?.tags || [],
          isTemplate: saveLibraryModal.forceTemplate,
        }}
        code={pythonCode}
        busy={saveLibraryModal.busy}
        error={saveLibraryModal.error}
        onClose={() => setSaveLibraryModal({ open: false, forceTemplate: false, busy: false, error: null })}
        onSubmit={handleSaveModalSubmit}
      />

      <SecretKeyWarningModal
        open={secretWarningState.open}
        matches={secretWarningState.matches}
        onCancel={() => setSecretWarningState({ open: false, matches: [], onMaskAndSave: null })}
        onMaskAndSave={() => {
          const cb = secretWarningState.onMaskAndSave;
          setSecretWarningState({ open: false, matches: [], onMaskAndSave: null });
          if (cb) cb();
        }}
      />

      <VersionHistoryDrawer
        open={Boolean(libraryHistoryItemId)}
        itemId={libraryHistoryItemId}
        liveEditorCode={
          activeLibraryItem?.id === libraryHistoryItemId && mode === 'python' ? pythonCode : undefined
        }
        onClose={() => setLibraryHistoryItemId(null)}
        onVersionRestored={(restoredItem, restoredVersion) => {
          if (activeLibraryItem?.id === restoredItem.id || mode === 'python') {
            applyLibraryItemToWorkspace(restoredItem, restoredVersion, {
              switchToPython: mode === 'python',
            });
          }
        }}
        onItemUpdated={(updated) => {
          if (activeLibraryItem?.id === updated.id) {
            setActiveLibraryItem(updated);
          }
        }}
      />

      <DeviceStorageModal
        open={deviceStorageOpen}
        onClose={() => setDeviceStorageOpen(false)}
        autoSaveEnabled={autoSaveDevice}
        onToggleAutoSave={(next) => {
          setAutoSaveDevice(next);
          persistAutoSaveToDevice(next);
        }}
        onFilesChanged={setDeviceFileCount}
        refreshKey={deviceRefreshKey}
        onLoadScript={(code, title) => {
          setPythonCode(code);
          lastValidPythonCodeRef.current = code;
          setMode('python');
          setActiveJob((prev) => ({ ...prev, topicIdentified: title }));
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      <VoiceQueueModal
        open={voiceQueueOpen}
        onClose={() => setVoiceQueueOpen(false)}
        dailyLimit={dailyVoiceLimit}
        canAddCurrent={Boolean((mode === 'python' ? pythonCode : activeJob.pythonCode || '').trim())}
        currentLabel={selectedScene || activeJob.topicIdentified || 'Current video'}
        onAddCurrent={async () => {
          const code = mode === 'python' ? pythonCode : activeJob.pythonCode || '';
          if (!code.trim()) return 'No Python code loaded yet.';
          try {
            const res = await fetch('/api/voice/queue', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                name: selectedScene || activeJob.topicIdentified || 'Untitled video',
                code,
                sceneName: selectedScene || activeJob.sceneClassName || '',
                resolution: '480p',
                orientation,
                voiceoverVoice,
                voiceoverLanguage,
                voiceoverSpeed,
                voiceEngine,
                voiceStudioUrl: resolvedVoiceStudioUrl || undefined,
                voiceStudioModel,
                voiceStudioVoice: voiceStudioVoice || undefined,
                ttsNumberMode,
                voiceRequestMode,
                dailyVoiceLimit,
                includeBrandingOutro,
                narrateBrandingOutro,
                renderAsSlides: Boolean(pythonSlideInfo?.isSlideDeck),
              }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) return data.error || 'Could not add video to voice queue.';
            return null;
          } catch {
            return 'Network error adding to voice queue.';
          }
        }}
      />

      <audio ref={audioPreviewRef} className="hidden" />
    </div>
  );
}

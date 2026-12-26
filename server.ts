import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import {
  generateManimFromPrompt,
  generateAnimationStoryboard,
  generateVoicePreviewSample,
  fixGeneratedManimCode,
  suggestFixForUserCode,
  autoCorrectUserPythonCode,
  refineManimAnimation,
  editSceneWithAi,
  analyzeAndAiEditCode,
  suggestAnimoPrompt,
  generateVoiceoverScriptForCode,
  generateSegmentedVoiceoverForCode,
  generateMissingDetailAnnotation,
  importNotebookPages,
  getOutroVoiceoverScript,
  isWavBufferSilent,
  normalizeTextForTts,
  synthesizeVoiceoverWav,
  concatWavBuffers,
  buildVoiceStyleHint,
  clearVoiceQuotaCache,
  getVoiceQuotaStatus,
  isGeminiTtsCooldownActive,
  isVoiceQuotaPausedError,
  listConfiguredGeminiKeyEnvNames,
  verifyGeminiModelsOnStartup,
  vibeEditManimCode,
  type AppClassLevel,
  type AppSubjectType,
  type OngoingPlanContext,
  type ScenePlanStep,
  type VibeEditHistoryItem,
  type VibeEditTarget,
  type VibeModelTier,
  type VoiceoverLanguage,
  type VoiceoverVoice,
  type VoiceQuotaPausedError,
} from './server/geminiService.ts';
import {
  AI_CODE_PROVIDER_OPTIONS,
  DEFAULT_AI_CODE_PROVIDER,
  DEFAULT_ARENA_MODEL,
  DEFAULT_TTS_NUMBER_MODE,
  DEFAULT_VOICE_ENGINE,
  DEFAULT_VOICE_LIMIT_POLICY,
  DEFAULT_VOICE_SPEED,
  DEFAULT_VOICE_STUDIO_MODEL,
  RENDER_QUALITY_PRESETS,
  VOICE_ENGINE_OPTIONS,
  VOICE_LIMIT_POLICY_OPTIONS,
  VOICE_STUDIO_MODELS,
  estimateLessonRenderDuration,
  estimateTtsCost,
  formatNepalTime,
  getPaletteMode,
  getVoiceFallbackPolicy,
  normalizeAiCodeProvider,
  normalizeArenaModel,
  normalizeExportFps,
  normalizePaletteId,
  normalizeRenderFps,
  normalizeRenderQuality,
  normalizeTtsNumberMode,
  normalizeVoiceEngine,
  normalizeVoiceLimitPolicy,
  normalizeVoicePersona,
  normalizeVoiceSpeed,
  normalizeVoiceStudioModel,
  normalizeVoiceStudioUrl,
  normalizeVoiceStudioVoice,
  normalizeVoiceoverLookupKey,
  DEFAULT_DAILY_VOICE_REQUEST_LIMIT,
  DEFAULT_VOICE_REQUEST_MODE,
  MAX_VOICE_QUEUE_ITEMS,
  NOT_ENOUGH_VOICE_REQUESTS_MSG,
  VOICE_BLOCK_MAX_CHARS,
  VOICE_REQUEST_MODE_OPTIONS,
  computeNextKathmanduMidnightMs,
  getKathmanduDateKey,
  normalizeDailyVoiceRequestLimit,
  normalizeVoiceRequestMode,
  normalizeWatermarkSettings,
  type AiCodeProvider,
  type ChapterSpec,
  type PdfPaletteId,
  type RenderQualityPreset,
  type StoryboardPlan,
  type TtsNumberMode,
  type VoiceEngineId,
  type VoiceLimitPolicy,
  type VoiceRequestMode,
  type WatermarkSettings,
} from './shared/studioOptions.ts';
import { convertNumbersAndMathSpeechToEnglish } from './shared/teachingRules.ts';
import {
  ALL_PATTERN_IDS,
  buildGoldenDemoPlanByTopic,
  buildGoldenIndicesPlan,
  detectTopicPlaybook,
  lintNepaliEnglishNarration,
  synthesizeNotebookLessonPython,
  type DetailReport,
  type NotebookDetailLevel,
  type NotebookPatternId,
  type NotebookSolutionPlan,
  type TeacherNote,
} from './shared/notebookDetail.ts';
import {
  applyChapterSelectionToCode,
  extractChaptersFromCode,
} from './shared/manimStaticCheck.ts';
import { verifyAndFilterNotebookPlan } from './server/notebookVerifier.ts';
import {
  detectManimSlideDeck,
  remapSlideEventsToPostMuxTimeline,
} from './shared/manimSlides.ts';
import {
  buildSlideDeckFromVideo,
  deleteSlideDeck,
  exportSlideDeckHtmlBuffer,
  exportSlideDeckZipBuffer,
  getSlideDeck,
  listSlideDecks,
  resolveSlideMediaFile,
  updateSlideDeckMeta,
} from './server/slidesService.ts';
import {
  deletePersistedVoiceJob,
  loadAllPersistedVoiceJobs,
  loadJobBlockWav,
  loadPersistedVoiceJob,
  saveJobBlockWav,
  savePersistedVoiceJob,
  type PersistedSentenceStatus,
  type PersistedVoiceJobRecord,
} from './server/voiceJobStore.ts';
import {
  computeBlockCacheKey,
  cutBlockWavIntoScenes,
  packScenesIntoVoiceBlocks,
  previewVoiceRequestPlan,
  readCachedBlockWav,
  writeCachedBlockWav,
} from './server/voiceBlockService.ts';
import {
  getDailyVoiceUsage,
  incrementDailyVoiceUsage,
} from './server/voiceUsageStore.ts';
import {
  addVoiceQueueItem,
  listVoiceQueue,
  removeVoiceQueueItem,
  updateVoiceQueueItem,
  type VoiceQueueItem,
} from './server/voiceQueueStore.ts';
import { checkVoiceStudioStatus } from './server/voiceStudioService.ts';
import {
  fetchArenaModels,
  getActiveAiRouting,
  isArenaConfigured,
  runWithAiRouting,
} from './server/arenaService.ts';
import {
  MEDIA_DIR,
  __testing as manimTesting,
  analyzeManimSegments,
  applyCornerWatermarkToFinalMp4,
  applyVideoSpeedFilter,
  cancelManimJob,
  checkManimEnvironment,
  collapseAndCapLogs,
  concatMainAndOutroWithoutAudio,
  concatenateChapterVideos,
  dryRunManimScene,
  ensureManimInstalled,
  evaluateScriptStudioReady,
  executeManimRender,
  extractEmbeddedNarrationFromCode,
  getRenderReliabilityConfig,
  getResolutionSpec,
  inspectPythonScenes,
  muxPreciseMarkVoiceover,
  muxSyncedLessonAndOutro,
  muxSyncedSegmentedLessonAndOutro,
  normalizeVideoResolution,
  probeWavBufferDurationWithFfprobe,
  repairPythonCodeDeterministically,
  repairPythonCodeFromError,
  repairPythonCodeIteratively,
  rewriteSafeFontSubprocess,
  runRenderDoctor,
  sanitizeGeneratedManimCode,
  scriptHasVoiceoverBlocks,
  stripRestrictedBoilerplateImports,
  updateRenderReliabilityConfig,
  validatePythonSecurity,
  waitForManimSetupStep,
  type AstCrashWarning,
  type ManimRenderedSegment,
  type ManimSceneMark,
  type ManimSegmentPacingTarget,
  type ManimSegmentSpec,
  type VideoResolution,
} from './server/manimRunner.ts';
import {
  deleteProject,
  getProject,
  listProjects,
  saveProject,
  updateProjectEditor,
  type RenderProjectRecord,
  type StoredSceneSegment,
} from './server/projectStore.ts';
import {
  OUTRO_AUDIO_CACHE_DIR,
  ensureStorageDirectories,
} from './server/storagePaths.ts';
import {
  addNewVoiceTtsClip,
  autoAlignVoiceClipsState,
  buildEditorAssetsAndStateForProject,
  cancelEditorRenderJob,
  createBlankEditorProject,
  createEditorProjectFromVideoFile,
  ensureProjectEditorHydrated,
  fitSceneClipToVoiceState,
  fitSceneSegmentToSentenceState,
  getEditorRenderJob,
  regenerateVoiceBlockClip,
  resolveMusicFilePath,
  resolveProjectAssetFile,
  saveUploadedMusicAsset,
  saveUploadedVideoClipForProject,
  saveUploadedVoiceAssetForProject,
  splitEditorClipAtMark,
  splitEditorClipAtTime,
  splitIntoSentences,
  startAsyncEditorRenderJob,
} from './server/editorService.ts';
import {
  sanitizeEditorState,
  type EditorExtendMode,
} from './shared/editorTypes.ts';
import {
  CodeSecretDetectedError,
  LibraryValidationError,
  addCodeVersion,
  attachRenderResultToVersion,
  bulkUpdateCodeItems,
  createCodeItem,
  createLibraryBackup,
  duplicateCodeItem,
  exportLibraryAsZipBuffer,
  getCodeItem,
  getCodeVersion,
  importLibraryFromPayload,
  listCodeItems,
  migrateProjectsIntoLibraryOnce,
  purgeExpiredLibraryTrash,
  restoreCodeVersion,
  runNightlyBackupIfDue,
  softDeleteCodeItem,
  untrashCodeItem,
  updateCodeItem,
} from './server/codeLibrary.ts';
import {
  CODE_LIBRARY_MAX_BYTES,
  CODE_LIBRARY_MAX_TAGS,
  buildLibraryPythonFilename,
  buildLibraryVideoDownloadName,
  guessCodeTitleFromPython,
  maskSecretsInText,
  type CodeLibraryVoiceSettings,
  type CodeSourceType,
} from './shared/codeLibraryTypes.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const portArgIdx = process.argv.indexOf('--port');
const cliPort = portArgIdx !== -1 ? Number(process.argv[portArgIdx + 1]) : NaN;
const PORT = Number.isFinite(cliPort) && cliPort > 0 ? cliPort : Number(process.env.PORT || 3000);

type JobStatus =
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

export interface ChapterJobItem {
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
  mp4Path?: string;
  durationSec?: number;
  mainDurationSec?: number;
  lastSyncBlock?: number | null;
}

interface ChapterRenderPayload {
  code: string;
  sceneName: string;
  resolution: VideoResolution;
  fps?: number;
  qualityPreset: RenderQualityPreset;
  fastPreview?: boolean;
  orientation: '16:9' | '9:16';
  mode: 'text' | 'python';
  title?: string;
  prompt?: string;
  colorPalette?: PdfPaletteId;
  textScale?: number;
  objectScale?: number;
  includeBrandingOutro: boolean;
  narrateBrandingOutro?: boolean;
  voiceoverEnabled: boolean;
  voiceoverVoice: VoiceoverVoice;
  voiceoverLanguage: VoiceoverLanguage;
  voiceoverSpeed?: number;
  voiceEngine?: VoiceEngineId;
  voiceStudioUrl?: string;
  voiceStudioModel?: string;
  voiceStudioVoice?: string;
  ttsNumberMode?: TtsNumberMode;
  voiceLimitPolicy?: VoiceLimitPolicy;
  apiKeyEnvName?: string;
  watermark?: WatermarkSettings;
  parallel?: boolean;
  allChaptersForPhase?: ChapterJobItem[];
  libraryItemId?: string;
  libraryName?: string;
  librarySeries?: string;
  libraryPartNo?: number | null;
  libraryPartOf?: number | null;
}

interface RenderJobState {
  jobId: string;
  mode: 'text' | 'python';
  status: JobStatus;
  statusLabel: string;
  logs: string[];
  attempt: number;
  queuePosition?: number;
  progress?: { stage: string; current: number; total: number; percent: number };
  astWarnings?: AstCrashWarning[];
  fastPreview?: boolean;
  qualityPreset?: RenderQualityPreset;
  lastSyncBlock?: number | null;
  totalBlocks?: number;
  mayBeStuck?: boolean;
  stallElapsedSec?: number;
  isChapterRender?: boolean;
  chapters?: ChapterJobItem[];
  chapterMarkers?: Array<{
    id: string;
    title: string;
    startSec: number;
    endSec: number;
    videoUrl?: string;
    filename?: string;
  }>;
  cancelled?: boolean;
  clarificationQuestion?: string;
  topicIdentified?: string;
  grade?: string;
  subject?: string;
  learningObjective?: string;
  mathematicalObjects?: string[];
  scenePlan?: ScenePlanStep[];
  sceneClassName?: string;
  pythonCode?: string;
  videoUrl?: string;
  filename?: string;
  orientation?: '16:9' | '9:16';
  resolution?: VideoResolution;
  fps?: number;
  hasVoiceover?: boolean;
  voiceoverVoice?: VoiceoverVoice;
  voiceoverLanguage?: VoiceoverLanguage;
  voiceoverSpeed?: number;
  voiceoverScript?: string;
  voiceoverWarning?: string;
  voiceEngine?: VoiceEngineId;
  voiceStudioUrl?: string;
  voiceStudioModel?: string;
  voiceStudioVoice?: string;
  ttsNumberMode?: TtsNumberMode;
  sceneSegments?: StoredSceneSegment[];
  includeBrandingOutro?: boolean;
  colorPalette?: PdfPaletteId;
  textScale?: number;
  objectScale?: number;
  watermark?: WatermarkSettings;
  autoCorrected?: boolean;
  autoCorrectionSummary?: string;
  aiProviderUsed?: 'gemini' | 'arena';
  aiModelUsed?: string;
  renderLogs?: string;
  detailLevel?: NotebookDetailLevel;
  notebookPlan?: NotebookSolutionPlan;
  detailReport?: DetailReport;
  teacherNotes?: TeacherNote[];
  libraryItemId?: string;
  libraryVersionId?: string;
  libraryItemName?: string;
  librarySeries?: string;
  libraryPartNo?: number | null;
  isSlideDeck?: boolean;
  slideDeckId?: string;
  slideCount?: number;
  voiceLimitPolicy?: VoiceLimitPolicy;
  voiceRequestMode?: VoiceRequestMode;
  dailyVoiceLimit?: number;
  apiKeyEnvName?: string;
  voiceUsed?: string;
  voiceStatusLabel?: string;
  silentVoiceLimit?: boolean;
  blocksTotal?: number;
  blocksDone?: number;
  completedBlockIndices?: number[];
  blockCacheKeys?: string[];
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
  createdAt: number;
}

const jobs = new Map<string, RenderJobState>();
const chapterJobConfigs = new Map<string, ChapterRenderPayload>();

function sanitizeFilename(raw: string, suffix: string): string {
  const clean = (raw || 'math_animation')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return `${clean || 'math_animation'}_${suffix}.mp4`;
}

function resolveJobDownloadFilename(
  job: RenderJobState,
  fallbackRaw: string,
  resolution: VideoResolution,
  fps?: number
): string {
  const effectiveFps = fps ?? job.fps;
  if (job.libraryItemName) {
    return buildLibraryVideoDownloadName({
      name: job.libraryItemName,
      series: job.librarySeries,
      partNo: job.libraryPartNo,
      resolution,
      fps: effectiveFps,
    });
  }
  const suffix = typeof effectiveFps === 'number' && effectiveFps >= 48 ? `${resolution}_${Math.round(effectiveFps)}fps` : resolution;
  return sanitizeFilename(fallbackRaw, suffix);
}

async function ensureLibraryVersionForJob(
  job: RenderJobState,
  opts: {
    code: string;
    label: 'render' | 'ai-edit';
    note: string;
    sceneName?: string;
    title?: string;
    orientation: '16:9' | '9:16';
    classLevel?: string;
    subject?: string;
    topic?: string;
    language?: 'English' | 'Nepali';
    source?: CodeSourceType;
    voiceSettings?: CodeLibraryVoiceSettings;
    libraryItemId?: string;
    libraryName?: string;
    librarySeries?: string;
    libraryPartNo?: number | null;
    libraryPartOf?: number | null;
  }
): Promise<void> {
  if (!opts.code || !opts.code.trim()) return;
  try {
    const targetItemId = opts.libraryItemId || job.libraryItemId;
    if (targetItemId) {
      const existing = await getCodeItem(targetItemId);
      if (existing) {
        const res = await addCodeVersion(targetItemId, {
          code: opts.code,
          label: opts.label,
          note: opts.note,
          sceneClassName: opts.sceneName,
          voiceSettings: opts.voiceSettings,
          maskSecrets: true,
        });
        job.libraryItemId = res.item.id;
        job.libraryVersionId = res.version.versionId;
        job.libraryItemName = res.item.name;
        job.librarySeries = res.item.series;
        job.libraryPartNo = res.item.partNo;
        return;
      }
    }

    const fallbackName =
      (opts.libraryName || opts.title || '').trim() ||
      guessCodeTitleFromPython(opts.code, opts.sceneName || 'Untitled Lesson');
    const created = await createCodeItem({
      name: fallbackName.replace(/[/\\:\x00-\x1f]/g, ' ').trim().slice(0, 120) || 'Untitled Lesson',
      code: opts.code,
      series: opts.librarySeries,
      partNo: opts.libraryPartNo,
      partOf: opts.libraryPartOf,
      classLevel: opts.classLevel,
      subject: opts.subject,
      topic: opts.topic,
      sceneClassName: opts.sceneName,
      orientation: opts.orientation,
      language: opts.language,
      source: opts.source || 'from-render',
      label: opts.label,
      note: opts.note,
      voiceSettings: opts.voiceSettings,
      maskSecrets: true,
    });
    job.libraryItemId = created.item.id;
    job.libraryVersionId = created.version.versionId;
    job.libraryItemName = created.item.name;
    job.librarySeries = created.item.series;
    job.libraryPartNo = created.item.partNo;
  } catch (err) {
    pushJobLog(
      job,
      `[Library] Warning: could not record code version (${err instanceof Error ? err.message : 'unknown error'}).`
    );
  }
}

async function recordLibraryRenderSuccess(
  job: RenderJobState,
  opts: {
    videoUrl: string;
    filename: string;
    timingUrl?: string;
    timingData?: Parameters<typeof attachRenderResultToVersion>[2]['timingData'];
    durationSec?: number | null;
    sceneClassName?: string;
  }
): Promise<void> {
  if (!job.libraryItemId || !job.libraryVersionId) return;
  try {
    await attachRenderResultToVersion(job.libraryItemId, job.libraryVersionId, {
      status: 'success',
      videoUrl: opts.videoUrl,
      filename: opts.filename,
      timingUrl: opts.timingUrl,
      timingData: opts.timingData,
      durationSec: opts.durationSec,
      sceneClassName: opts.sceneClassName,
    });
  } catch {
    // Non-fatal
  }
}

async function recordLibraryRenderFailure(job: RenderJobState, rawError?: string): Promise<void> {
  if (!job.libraryItemId || !job.libraryVersionId) return;
  try {
    const errText = maskSecretsInText(rawError || job.error || 'Render failed.').slice(0, 4096);
    await attachRenderResultToVersion(job.libraryItemId, job.libraryVersionId, {
      status: 'failed',
      error: errText,
    });
  } catch {
    // Non-fatal
  }
}

function createJob(mode: 'text' | 'python'): RenderJobState {
  const jobId = crypto.randomUUID().slice(0, 12);
  const state: RenderJobState = {
    jobId,
    mode,
    status: 'preparing',
    statusLabel: 'Preparing animation',
    logs: [],
    attempt: 1,
    createdAt: Date.now(),
  };
  jobs.set(jobId, state);
  // Prune jobs older than 2 hours
  const cutoff = Date.now() - 2 * 60 * 60 * 1000;
  for (const [k, v] of jobs.entries()) {
    if (v.createdAt < cutoff) jobs.delete(k);
  }
  return state;
}

function pushJobLog(job: RenderJobState, line: string): void {
  const parts = String(line || '').split(/\r\n|\r|\n/).map((l) => l.trimEnd()).filter(Boolean);
  if (parts.length === 0) return;
  job.logs = collapseAndCapLogs([...job.logs, ...parts], 300);
}

function appendJobRenderLogs(
  job: RenderJobState,
  attempt: number,
  sceneName: string,
  rawLogs?: string
): void {
  const trimmed = (rawLogs || '').trim();
  if (!trimmed) return;
  const cleanedLines = collapseAndCapLogs(trimmed.split(/\r\n|\r|\n/), 300);
  const section = `=== Render Attempt ${attempt} (${sceneName || 'Scene'}) ===\n${cleanedLines.join('\n')}`;
  const combined = job.renderLogs ? `${job.renderLogs}\n\n${section}` : section;
  const combinedLines = collapseAndCapLogs(combined.split(/\r\n|\r|\n/), 320);
  job.renderLogs = combinedLines.join('\n');
}

async function buildSceneSegmentsForJob(params: {
  code: string;
  sceneName: string;
  segmentTimeline?: ManimRenderedSegment[];
  narrations?: Record<number, string>;
  speeds?: Record<number, number>;
  mutedFlags?: Record<number, boolean>;
  targets?: ManimSegmentPacingTarget[];
  fallbackVoiceoverScript?: string;
}): Promise<StoredSceneSegment[]> {
  const specs = await analyzeManimSegments(params.code, params.sceneName, 8);
  const timelineByIdx = new Map<number, ManimRenderedSegment>();
  for (const t of params.segmentTimeline || []) {
    timelineByIdx.set(t.index, t);
  }
  const targetByIdx = new Map<number, ManimSegmentPacingTarget>();
  for (const t of params.targets || []) {
    targetByIdx.set(t.index, t);
  }
  const fallbackWords = (params.fallbackVoiceoverScript || '').trim().split(/\s+/).filter(Boolean);
  const totalEst =
    specs.reduce((acc, s) => {
      const tgt = targetByIdx.get(s.index);
      return acc + Math.max(0.5, tgt && tgt.targetAudioDurSec > 0 ? tgt.targetAudioDurSec : s.estimatedDurationSec);
    }, 0) || 1;
  let wordCursor = 0;
  let timeCursor = 0;

  return specs.map((seg, i) => {
    const timeline = timelineByIdx.get(seg.index);
    const tgt = targetByIdx.get(seg.index);
    const speed = params.speeds?.[seg.index] ?? 1.0;
    const estDur =
      tgt && tgt.targetAudioDurSec > 0
        ? Math.max(0.5, Number(tgt.targetAudioDurSec.toFixed(2)))
        : Math.max(0.5, Number((seg.estimatedDurationSec / Math.max(0.5, speed)).toFixed(2)));
    const actualStartSec = timeline ? timeline.startSec : Number(timeCursor.toFixed(2));
    const actualEndSec = timeline ? timeline.endSec : Number((timeCursor + estDur).toFixed(2));
    timeCursor = actualEndSec;

    let narration = params.narrations?.[seg.index] ?? '';
    if (!narration && fallbackWords.length > 0) {
      const segWeight = tgt && tgt.targetAudioDurSec > 0 ? tgt.targetAudioDurSec : seg.estimatedDurationSec;
      const share = i === specs.length - 1
        ? fallbackWords.length - wordCursor
        : Math.max(1, Math.round((segWeight / totalEst) * fallbackWords.length));
      narration = fallbackWords.slice(wordCursor, wordCursor + share).join(' ');
      wordCursor += share;
    }

    return {
      index: seg.index,
      label: seg.label,
      lineStart: seg.lineStart,
      lineEnd: seg.lineEnd,
      estimatedDurationSec: estDur,
      actualStartSec,
      actualEndSec,
      codeExcerpt: seg.codeExcerpt,
      narration,
      speed,
      muted: Boolean(params.mutedFlags?.[seg.index]),
    };
  });
}

async function runTextToAnimationJob(
  job: RenderJobState,
  payload: {
    prompt: string;
    classLevel: AppClassLevel;
    subject: AppSubjectType;
    topic?: string;
    durationSec: number;
    language: string;
    complexity: 'Simple educational' | 'Detailed step-by-step';
    orientation: '16:9' | '9:16';
    resolution: VideoResolution;
    fps?: number;
    fastPreview?: boolean;
    backgroundColor: 'dark' | 'white';
    colorPalette: PdfPaletteId;
    textScale: number;
    objectScale: number;
    storyboard?: StoryboardPlan;
    includeHookIntro?: boolean;
    includeBrandingOutro: boolean;
    narrateBrandingOutro?: boolean;
    voiceoverEnabled: boolean;
    voiceoverVoice: VoiceoverVoice;
    voiceoverLanguage: VoiceoverLanguage;
    voiceoverSpeed?: number;
    voiceEngine?: VoiceEngineId;
    voiceStudioUrl?: string;
    voiceStudioModel?: string;
    voiceStudioVoice?: string;
    ttsNumberMode?: TtsNumberMode;
    voiceLimitPolicy?: VoiceLimitPolicy;
    voiceRequestMode?: VoiceRequestMode;
    dailyVoiceLimit?: number;
    apiKeyEnvName?: string;
    watermark?: WatermarkSettings;
    detailLevel?: NotebookDetailLevel;
    enabledPatterns?: NotebookPatternId[];
    teacherNotes?: TeacherNote[];
    qualityPreset?: RenderQualityPreset;
    forceSingleJob?: boolean;
    preciseSync?: boolean;
    aiProvider?: AiCodeProvider;
    arenaModel?: string;
    libraryItemId?: string;
    libraryName?: string;
    librarySeries?: string;
    libraryPartNo?: number | null;
    libraryPartOf?: number | null;
  }
) {
  return await runWithAiRouting(
    { aiProvider: payload.aiProvider, arenaModel: payload.arenaModel },
    async () => {
  try {
    job.status = 'generating_code';
    job.statusLabel = 'Generating Manim code';
    job.orientation = payload.orientation;
    job.resolution = payload.resolution;
    job.fps = getResolutionSpec(payload.resolution, payload.orientation, payload.fps).fps;
    job.fastPreview = Boolean(payload.fastPreview);
    job.includeBrandingOutro = payload.includeBrandingOutro;
    job.detailLevel = payload.detailLevel || 'notebook';
    job.teacherNotes = payload.teacherNotes;
    job.voiceoverVoice = payload.voiceoverEnabled ? payload.voiceoverVoice : undefined;
    job.voiceoverLanguage = payload.voiceoverEnabled ? payload.voiceoverLanguage : undefined;
    job.voiceoverSpeed = payload.voiceoverEnabled
      ? normalizeVoiceSpeed(payload.voiceoverSpeed)
      : undefined;
    job.voiceEngine = payload.voiceoverEnabled ? normalizeVoiceEngine(payload.voiceEngine) : undefined;
    job.voiceStudioModel = payload.voiceoverEnabled && payload.voiceStudioModel ? normalizeVoiceStudioModel(payload.voiceStudioModel) : undefined;
    job.voiceStudioVoice = payload.voiceoverEnabled && payload.voiceStudioVoice ? normalizeVoiceStudioVoice(payload.voiceStudioVoice) : undefined;
    job.ttsNumberMode = payload.ttsNumberMode || DEFAULT_TTS_NUMBER_MODE;
    job.voiceLimitPolicy = normalizeVoiceLimitPolicy(payload.voiceLimitPolicy);
    job.voiceRequestMode = normalizeVoiceRequestMode(payload.voiceRequestMode);
    job.dailyVoiceLimit = normalizeDailyVoiceRequestLimit(payload.dailyVoiceLimit);
    if (payload.apiKeyEnvName) job.apiKeyEnvName = payload.apiKeyEnvName;
    job.colorPalette = payload.colorPalette;
    job.textScale = payload.textScale;
    job.objectScale = payload.objectScale;
    job.watermark = payload.watermark;
    if (payload.libraryItemId) job.libraryItemId = payload.libraryItemId;
    if (payload.libraryName) job.libraryItemName = payload.libraryName;
    if (payload.librarySeries) job.librarySeries = payload.librarySeries;
    if (payload.libraryPartNo !== undefined) job.libraryPartNo = payload.libraryPartNo;

    const routingCtx = getActiveAiRouting();
    if (routingCtx && (routingCtx.aiProvider === 'arena' || (routingCtx.aiProvider === 'auto' && isArenaConfigured()))) {
      pushJobLog(
        job,
        `[AI Engine] Mode=${routingCtx.aiProvider} | Arena fallback/model=${routingCtx.arenaModel}`
      );
    }

    const generated = await generateManimFromPrompt({
      prompt: payload.prompt,
      classLevel: payload.classLevel,
      subject: payload.subject,
      topic: payload.topic,
      durationSec: payload.durationSec,
      language: payload.language,
      complexity: payload.complexity,
      orientation: payload.orientation,
      backgroundColor: payload.backgroundColor,
      colorPalette: payload.colorPalette,
      storyboard: payload.storyboard,
      includeHookIntro: payload.includeHookIntro,
      voiceoverEnabled: payload.voiceoverEnabled,
      voiceoverLanguage: payload.voiceoverLanguage,
      includeBrandingOutro: payload.includeBrandingOutro,
      detailLevel: payload.detailLevel || 'notebook',
      enabledPatterns: payload.enabledPatterns,
      teacherNotes: payload.teacherNotes,
    });

    if (generated.needsClarification) {
      job.status = 'needs_clarification';
      job.statusLabel = 'Clarification needed';
      job.clarificationQuestion = generated.clarificationQuestion;
      return;
    }

    const aiUsage = getActiveAiRouting();
    if (aiUsage?.lastProviderUsed) {
      job.aiProviderUsed = aiUsage.lastProviderUsed;
      job.aiModelUsed = aiUsage.lastModelUsed;
      pushJobLog(job, `[AI Engine] Code generated via ${aiUsage.lastProviderUsed} (${aiUsage.lastModelUsed || 'default'})`);
    }

    job.topicIdentified = generated.topicIdentified;
    job.grade = generated.grade;
    job.subject = generated.subject;
    job.learningObjective = generated.learningObjective;
    job.mathematicalObjects = generated.mathematicalObjects;
    job.scenePlan = generated.scenePlan;
    job.sceneClassName = generated.sceneClassName;
    job.pythonCode = generated.pythonCode;
    job.voiceoverScript = generated.voiceoverScript;
    job.notebookPlan = generated.notebookPlan;
    job.detailReport = generated.detailReport;
    if (generated.notebookPlan?.teacher_notes?.length) {
      job.teacherNotes = generated.notebookPlan.teacher_notes;
    }

    await ensureLibraryVersionForJob(job, {
      code: generated.pythonCode,
      label: 'ai-edit',
      note: `AI generated from prompt: ${payload.prompt.slice(0, 100)}`,
      sceneName: generated.sceneClassName,
      title: payload.libraryName || generated.topicIdentified || payload.topic || payload.prompt.slice(0, 72),
      orientation: payload.orientation,
      classLevel: payload.classLevel,
      subject: payload.subject,
      topic: generated.topicIdentified || payload.topic,
      language: payload.voiceoverLanguage,
      source: 'ai-generated',
      libraryItemId: payload.libraryItemId,
      libraryName: payload.libraryName,
      librarySeries: payload.librarySeries,
      libraryPartNo: payload.libraryPartNo,
      libraryPartOf: payload.libraryPartOf,
      voiceSettings: {
        voiceoverEnabled: payload.voiceoverEnabled,
        voiceoverLanguage: payload.voiceoverLanguage,
        voiceoverVoice: payload.voiceoverVoice,
        voiceoverSpeed: normalizeVoiceSpeed(payload.voiceoverSpeed),
        ttsNumberMode: payload.ttsNumberMode,
        voiceEngine: payload.voiceEngine,
        voiceStudioModel: payload.voiceStudioModel,
        voiceStudioVoice: payload.voiceStudioVoice,
        preciseSync: payload.preciseSync,
        includeBrandingOutro: payload.includeBrandingOutro,
        colorPalette: payload.colorPalette,
        watermark: payload.watermark,
        prompt: payload.prompt,
      },
    });

    const effQuality = payload.qualityPreset || (payload.resolution === '1080p' ? 'final' : payload.fastPreview ? 'quick' : 'preview');
    const extractedChapters = extractChaptersFromCode(generated.pythonCode, effQuality);
    const estVideoSeconds = Math.max(
      payload.durationSec,
      extractedChapters.reduce((sum, ch) => sum + ch.est_video_seconds, 0)
    );
    const limitCheck = estimateLessonRenderDuration({
      estVideoSeconds,
      quality: effQuality,
      renderTimeoutSec: getRenderReliabilityConfig().RENDER_TIMEOUT_SEC,
      hasChapters: extractedChapters.length >= 2,
    });

    if (!payload.forceSingleJob && extractedChapters.length >= 2 && limitCheck.autoChapterMode) {
      pushJobLog(job, `This lesson is long (~${limitCheck.estRenderSeconds}s est vs ${limitCheck.timeoutLimitSec}s limit). Rendering in ${extractedChapters.length} chapters.`);
      job.isChapterRender = true;
      job.qualityPreset = effQuality;
      job.chapters = extractedChapters.map((c) => ({
        id: c.id,
        title: c.title,
        blocks: c.blocks,
        estVideoSeconds: c.est_video_seconds,
        estRenderSeconds: c.est_render_seconds,
        status: 'pending',
      }));
      job.totalBlocks = extractedChapters.reduce((s, c) => s + Math.max(1, c.blocks.length), 0);
      const chapCfg: ChapterRenderPayload = {
        code: generated.pythonCode,
        sceneName: generated.sceneClassName,
        resolution: payload.resolution,
        fps: payload.fps,
        qualityPreset: effQuality,
        fastPreview: Boolean(payload.fastPreview),
        orientation: payload.orientation,
        mode: 'text',
        title: generated.topicIdentified || payload.topic,
        prompt: payload.prompt,
        colorPalette: payload.colorPalette,
        textScale: payload.textScale,
        objectScale: payload.objectScale,
        includeBrandingOutro: payload.includeBrandingOutro,
        narrateBrandingOutro: payload.narrateBrandingOutro !== false,
        voiceoverEnabled: payload.voiceoverEnabled,
        voiceoverVoice: payload.voiceoverVoice,
        voiceoverLanguage: payload.voiceoverLanguage,
        voiceoverSpeed: normalizeVoiceSpeed(payload.voiceoverSpeed),
        voiceEngine: payload.voiceEngine,
        voiceStudioUrl: payload.voiceStudioUrl,
        voiceStudioModel: payload.voiceStudioModel,
        voiceStudioVoice: payload.voiceStudioVoice,
        ttsNumberMode: payload.ttsNumberMode || DEFAULT_TTS_NUMBER_MODE,
        voiceLimitPolicy: job.voiceLimitPolicy,
        apiKeyEnvName: job.apiKeyEnvName,
        watermark: payload.watermark,
        libraryItemId: job.libraryItemId,
        libraryName: job.libraryItemName,
        librarySeries: job.librarySeries,
        libraryPartNo: job.libraryPartNo,
        libraryPartOf: payload.libraryPartOf,
      };
      chapterJobConfigs.set(job.jobId, chapCfg);
      await runChaptersRenderJob(job, chapCfg);
      return;
    }

    await executeWithAutoFix(job, {
      originalPrompt: payload.prompt,
      initialCode: generated.pythonCode,
      initialSceneName: generated.sceneClassName,
      resolution: payload.resolution,
      fps: payload.fps,
      fastPreview: payload.fastPreview,
      orientation: payload.orientation,
      backgroundColor: payload.backgroundColor,
      colorPalette: payload.colorPalette,
      textScale: payload.textScale,
      objectScale: payload.objectScale,
      watermark: payload.watermark,
      filenameBase: generated.suggestedFilename || generated.topicIdentified,
      mode: 'text',
      classLevel: payload.classLevel,
      subject: payload.subject,
      topic: generated.topicIdentified,
      includeBrandingOutro: payload.includeBrandingOutro,
      narrateBrandingOutro: payload.narrateBrandingOutro !== false,
      voiceoverEnabled: payload.voiceoverEnabled,
      voiceoverVoice: payload.voiceoverVoice,
      voiceoverLanguage: payload.voiceoverLanguage,
      voiceoverSpeed: normalizeVoiceSpeed(payload.voiceoverSpeed),
      voiceoverScript: generated.voiceoverScript,
      voiceEngine: payload.voiceEngine,
      voiceStudioUrl: payload.voiceStudioUrl,
      voiceStudioModel: payload.voiceStudioModel,
      voiceStudioVoice: payload.voiceStudioVoice,
      ttsNumberMode: payload.ttsNumberMode || DEFAULT_TTS_NUMBER_MODE,
      voiceLimitPolicy: job.voiceLimitPolicy,
      apiKeyEnvName: job.apiKeyEnvName,
      language: payload.language,
      targetDurationSec: payload.durationSec,
      preciseSync: payload.preciseSync,
      ongoingPlan: {
        prompt: payload.prompt,
        topic: generated.topicIdentified || payload.topic,
        classLevel: payload.classLevel,
        subject: payload.subject,
        scenePlan: generated.scenePlan,
      },
    });
  } catch (err: unknown) {
    job.status = 'failed';
    job.statusLabel = 'Failed';
    job.error = err instanceof Error ? err.message : 'Unexpected server error while generating animation.';
    await recordLibraryRenderFailure(job, job.error);
  }
    }
  );
}

async function runRefineJob(
  job: RenderJobState,
  payload: {
    originalPrompt: string;
    currentCode: string;
    refinementInstruction: string;
    classLevel: AppClassLevel;
    subject: AppSubjectType;
    topic?: string;
    orientation: '16:9' | '9:16';
    resolution: VideoResolution;
    fps?: number;
    fastPreview?: boolean;
    backgroundColor: 'dark' | 'white';
    colorPalette: PdfPaletteId;
    textScale: number;
    objectScale: number;
    includeBrandingOutro: boolean;
    narrateBrandingOutro?: boolean;
    voiceoverEnabled: boolean;
    voiceoverVoice: VoiceoverVoice;
    voiceoverLanguage: VoiceoverLanguage;
    voiceoverSpeed?: number;
    voiceEngine?: VoiceEngineId;
    voiceStudioUrl?: string;
    voiceStudioModel?: string;
    voiceStudioVoice?: string;
    ttsNumberMode?: TtsNumberMode;
    voiceLimitPolicy?: VoiceLimitPolicy;
    apiKeyEnvName?: string;
    watermark?: WatermarkSettings;
    language: string;
    ongoingPlan?: OngoingPlanContext;
    preciseSync?: boolean;
    aiProvider?: AiCodeProvider;
    arenaModel?: string;
    libraryItemId?: string;
    libraryName?: string;
    librarySeries?: string;
    libraryPartNo?: number | null;
    libraryPartOf?: number | null;
  }
) {
  return await runWithAiRouting(
    { aiProvider: payload.aiProvider, arenaModel: payload.arenaModel },
    async () => {
  try {
    job.status = 'generating_code';
    job.statusLabel = 'Updating Manim code';
    job.orientation = payload.orientation;
    job.resolution = payload.resolution;
    job.fps = getResolutionSpec(payload.resolution, payload.orientation, payload.fps).fps;
    job.fastPreview = Boolean(payload.fastPreview);
    job.includeBrandingOutro = payload.includeBrandingOutro;
    job.voiceoverVoice = payload.voiceoverEnabled ? payload.voiceoverVoice : undefined;
    job.voiceoverLanguage = payload.voiceoverEnabled ? payload.voiceoverLanguage : undefined;
    job.voiceoverSpeed = payload.voiceoverEnabled
      ? normalizeVoiceSpeed(payload.voiceoverSpeed)
      : undefined;
    job.voiceEngine = payload.voiceoverEnabled ? normalizeVoiceEngine(payload.voiceEngine) : undefined;
    job.voiceStudioModel = payload.voiceoverEnabled && payload.voiceStudioModel ? normalizeVoiceStudioModel(payload.voiceStudioModel) : undefined;
    job.voiceStudioVoice = payload.voiceoverEnabled && payload.voiceStudioVoice ? normalizeVoiceStudioVoice(payload.voiceStudioVoice) : undefined;
    job.ttsNumberMode = payload.ttsNumberMode || DEFAULT_TTS_NUMBER_MODE;
    job.voiceLimitPolicy = normalizeVoiceLimitPolicy(payload.voiceLimitPolicy);
    if (payload.apiKeyEnvName) job.apiKeyEnvName = payload.apiKeyEnvName;
    job.colorPalette = payload.colorPalette;
    job.textScale = payload.textScale;
    job.objectScale = payload.objectScale;
    job.watermark = payload.watermark;
    if (payload.libraryItemId) job.libraryItemId = payload.libraryItemId;
    if (payload.libraryName) job.libraryItemName = payload.libraryName;
    if (payload.librarySeries) job.librarySeries = payload.librarySeries;
    if (payload.libraryPartNo !== undefined) job.libraryPartNo = payload.libraryPartNo;

    const ongoingPlan: OngoingPlanContext = payload.ongoingPlan || {
      prompt: payload.originalPrompt,
      topic: payload.topic,
      classLevel: payload.classLevel,
      subject: payload.subject,
    };

    const refined = await refineManimAnimation({
      originalPrompt: payload.originalPrompt,
      currentCode: payload.currentCode,
      refinementInstruction: payload.refinementInstruction,
      orientation: payload.orientation,
      backgroundColor: payload.backgroundColor,
      colorPalette: payload.colorPalette,
      classLevel: payload.classLevel,
      subject: payload.subject,
      ongoingPlan,
    });

    const aiUsage = getActiveAiRouting();
    if (aiUsage?.lastProviderUsed) {
      job.aiProviderUsed = aiUsage.lastProviderUsed;
      job.aiModelUsed = aiUsage.lastModelUsed;
    }

    job.scenePlan = refined.scenePlan;
    job.sceneClassName = refined.sceneClassName;
    job.pythonCode = refined.pythonCode;
    job.topicIdentified = payload.topic || payload.originalPrompt.slice(0, 60);

    await ensureLibraryVersionForJob(job, {
      code: refined.pythonCode,
      label: 'ai-edit',
      note: `Refined: ${payload.refinementInstruction.slice(0, 100)}`,
      sceneName: refined.sceneClassName,
      title: payload.libraryName || job.topicIdentified,
      orientation: payload.orientation,
      classLevel: payload.classLevel,
      subject: payload.subject,
      topic: payload.topic,
      language: payload.voiceoverLanguage,
      source: 'ai-generated',
      libraryItemId: payload.libraryItemId,
      libraryName: payload.libraryName,
      librarySeries: payload.librarySeries,
      libraryPartNo: payload.libraryPartNo,
      libraryPartOf: payload.libraryPartOf,
      voiceSettings: {
        voiceoverEnabled: payload.voiceoverEnabled,
        voiceoverLanguage: payload.voiceoverLanguage,
        voiceoverVoice: payload.voiceoverVoice,
        voiceoverSpeed: normalizeVoiceSpeed(payload.voiceoverSpeed),
        ttsNumberMode: payload.ttsNumberMode,
        voiceEngine: payload.voiceEngine,
        voiceStudioModel: payload.voiceStudioModel,
        voiceStudioVoice: payload.voiceStudioVoice,
        preciseSync: payload.preciseSync,
        includeBrandingOutro: payload.includeBrandingOutro,
        colorPalette: payload.colorPalette,
        watermark: payload.watermark,
        prompt: payload.originalPrompt,
      },
    });

    await executeWithAutoFix(job, {
      originalPrompt: `${payload.originalPrompt} (${payload.refinementInstruction})`,
      initialCode: refined.pythonCode,
      initialSceneName: refined.sceneClassName,
      resolution: payload.resolution,
      fps: payload.fps,
      fastPreview: payload.fastPreview,
      orientation: payload.orientation,
      backgroundColor: payload.backgroundColor,
      colorPalette: payload.colorPalette,
      textScale: payload.textScale,
      objectScale: payload.objectScale,
      watermark: payload.watermark,
      filenameBase: payload.topic || payload.originalPrompt.slice(0, 32),
      mode: 'text',
      classLevel: payload.classLevel,
      subject: payload.subject,
      topic: payload.topic,
      includeBrandingOutro: payload.includeBrandingOutro,
      narrateBrandingOutro: payload.narrateBrandingOutro !== false,
      voiceoverEnabled: payload.voiceoverEnabled,
      voiceoverVoice: payload.voiceoverVoice,
      voiceoverLanguage: payload.voiceoverLanguage,
      voiceoverSpeed: normalizeVoiceSpeed(payload.voiceoverSpeed),
      voiceEngine: payload.voiceEngine,
      voiceStudioUrl: payload.voiceStudioUrl,
      voiceStudioModel: payload.voiceStudioModel,
      voiceStudioVoice: payload.voiceStudioVoice,
      ttsNumberMode: payload.ttsNumberMode || DEFAULT_TTS_NUMBER_MODE,
      voiceLimitPolicy: job.voiceLimitPolicy,
      apiKeyEnvName: job.apiKeyEnvName,
      language: payload.language,
      previousCode: payload.currentCode,
      preciseSync: payload.preciseSync,
      libraryItemId: job.libraryItemId,
      libraryName: job.libraryItemName,
      librarySeries: job.librarySeries,
      libraryPartNo: job.libraryPartNo,
      libraryPartOf: payload.libraryPartOf,
      ongoingPlan: {
        ...ongoingPlan,
        scenePlan: refined.scenePlan,
      },
    });
  } catch (err: unknown) {
    job.status = 'failed';
    job.statusLabel = 'Failed';
    job.error = err instanceof Error ? err.message : 'Unexpected error while refining animation.';
    await recordLibraryRenderFailure(job, job.error);
  }
    }
  );
}

async function getOrSynthesizeOutroWav(
  voiceoverLanguage: VoiceoverLanguage,
  voiceName: VoiceoverVoice,
  voiceSpeed: number = DEFAULT_VOICE_SPEED,
  onLog?: (msg: string) => void,
  engineOpts?: {
    voiceEngine?: VoiceEngineId;
    voiceStudioUrl?: string;
    voiceStudioModel?: string;
    voiceStudioVoice?: string;
    voiceLimitPolicy?: VoiceLimitPolicy;
    apiKeyEnvName?: string;
  }
): Promise<Buffer | undefined> {
  try {
    const normSpeed = normalizeVoiceSpeed(voiceSpeed);
    const eng = normalizeVoiceEngine(engineOpts?.voiceEngine || DEFAULT_VOICE_ENGINE);
    const vsModel = normalizeVoiceStudioModel(engineOpts?.voiceStudioModel || DEFAULT_VOICE_STUDIO_MODEL);
    const vsVoice = normalizeVoiceStudioVoice(engineOpts?.voiceStudioVoice) || 'persona';
    const buildCachePath = (engineGroup: string) => {
      const engineTag = crypto
        .createHash('sha256')
        .update(
          `${engineGroup}:${engineGroup === 'voice_studio' ? `${vsModel}:${vsVoice}:${engineOpts?.voiceStudioUrl || ''}` : 'std'}`
        )
        .digest('hex')
        .slice(0, 10);
      return path.join(
        OUTRO_AUDIO_CACHE_DIR,
        `outro_v7_${voiceoverLanguage}_${voiceName}_s${normSpeed.toFixed(2)}_${engineTag}.wav`
      );
    };

    await ensureStorageDirectories();
    await fs.mkdir(OUTRO_AUDIO_CACHE_DIR, { recursive: true });
    if (eng !== 'auto') {
      const cacheFile = buildCachePath(eng);
      try {
        const cached = await fs.readFile(cacheFile);
        if (cached.length > 100) {
          return cached;
        }
      } catch {
        // Cache miss — generate once and save
      }
    }

    const outroRes = await synthesizeVoiceoverWav({
      script: getOutroVoiceoverScript(voiceoverLanguage),
      voiceName,
      voiceoverLanguage,
      voiceSpeed: normSpeed,
      voiceLimitPolicy: engineOpts?.voiceLimitPolicy ?? DEFAULT_VOICE_LIMIT_POLICY,
      apiKeyEnvName: engineOpts?.apiKeyEnvName,
      voiceEngine: engineOpts?.voiceEngine,
      voiceStudioUrl: engineOpts?.voiceStudioUrl,
      voiceStudioModel: engineOpts?.voiceStudioModel,
      voiceStudioVoice: engineOpts?.voiceStudioVoice,
    });
    if (outroRes.wavBuffer.length > 100) {
      const isSilentTrack =
        Boolean(outroRes.isSilentFallback) ||
        isWavBufferSilent(outroRes.wavBuffer) ||
        Boolean(outroRes.warning && /silent timed audio/i.test(outroRes.warning));
      if (!isSilentTrack) {
        const actualGroup = outroRes.engineUsed?.startsWith('VoiceStudio')
          ? 'voice_studio'
          : outroRes.engineUsed === 'gemini-tts'
            ? 'gemini'
            : 'neural_backup';
        const actualCacheFile = buildCachePath(actualGroup);
        await fs.writeFile(actualCacheFile, outroRes.wavBuffer).catch(() => {});
        return outroRes.wavBuffer;
      }
    }
  } catch (err: unknown) {
    onLog?.(
      `[Outro] Voiceover unavailable (${err instanceof Error ? err.message : 'TTS error'}); keeping visual outro.`
    );
  }
  return undefined;
}

const VOICEOVER_ESTIMATE_WARNING = 'Voice length estimated – sync may drift';

function formatVoMeasurementLog(key: string, realSec: number, source: 'wav' | 'estimate'): string {
  const shortKey = key.replace(/"/g, "'").slice(0, 40);
  return `VO key="${shortKey}" real=${realSec.toFixed(3)} source=${source}`;
}

interface PreparedSentenceWavEntry {
  sentenceIndex: number;
  text: string;
  spokenText: string;
  wavBuffer: Buffer;
  dur: number;
  voiceName?: string;
  voiceLanguage?: 'English' | 'Nepali';
  voiceSpeed?: number;
}

interface PreparedSegmentedVoiceoverPlan {
  segments: ManimSegmentSpec[];
  targets: ManimSegmentPacingTarget[];
  segmentWavs: Array<{ index: number; wavBuffer: Buffer }>;
  outroWav?: Buffer;
  narrationsByIndex: Record<number, string>;
  durationsByText: Record<string, number>;
  segmentDurations: number[];
  fullScript: string;
  resolvedEngine?: VoiceEngineId;
  allSilent?: boolean;
  usesVoiceoverTracker?: boolean;
  timingBlocks?: Record<string, {
    sentences: Array<{ k: number; dur: number; startSec?: number; text?: string }>;
  }>;
  sentenceWavsByBlock?: Array<{
    blockIndex: number;
    sentences: PreparedSentenceWavEntry[];
  }>;
}

async function prepareSegmentedVoiceoverPlan(
  job: RenderJobState,
  opts: {
    code: string;
    sceneName: string;
    topic?: string;
    voiceoverLanguage: VoiceoverLanguage;
    voiceoverVoice: VoiceoverVoice;
    voiceoverSpeed?: number;
    voiceEngine?: VoiceEngineId;
    voiceStudioUrl?: string;
    voiceStudioModel?: string;
    voiceStudioVoice?: string;
    ttsNumberMode?: TtsNumberMode;
    voiceLimitPolicy?: VoiceLimitPolicy;
    voiceRequestMode?: VoiceRequestMode;
    dailyVoiceLimit?: number;
    apiKeyEnvName?: string;
    cachedPlan?: PreparedSegmentedVoiceoverPlan | null;
    customNarrations?: Record<number, string>;
    sceneSpeeds?: Record<number, number>;
    sceneMuted?: Record<number, boolean>;
    includeBrandingOutro?: boolean;
    narrateBrandingOutro?: boolean;
  }
): Promise<{
  plan: PreparedSegmentedVoiceoverPlan | null;
  ttsError?: string;
  allBlocksFailed?: boolean;
  pausedError?: VoiceQuotaPausedError;
  sentenceStatuses?: PersistedSentenceStatus[];
  doneSentences?: number;
  totalSentences?: number;
  blocksTotal?: number;
  blocksDone?: number;
  completedBlockIndices?: number[];
  blockCacheKeys?: string[];
  voiceUsed?: string;
}> {
  try {
    const normSpeed = normalizeVoiceSpeed(opts.voiceoverSpeed);
    const ttsNumMode = normalizeTtsNumberMode(opts.ttsNumberMode);
    const effectivePolicy = normalizeVoiceLimitPolicy(opts.voiceLimitPolicy);
    const policyFlags = getVoiceFallbackPolicy(effectivePolicy);
    const requestedEngine = normalizeVoiceEngine(opts.voiceEngine || DEFAULT_VOICE_ENGINE);
    const vsModel = normalizeVoiceStudioModel(
      opts.voiceStudioModel || process.env.VOICE_STUDIO_MODEL || DEFAULT_VOICE_STUDIO_MODEL
    );
    const vsVoice = normalizeVoiceStudioVoice(opts.voiceStudioVoice);
    const usesVoiceoverTracker = scriptHasVoiceoverBlocks(opts.code);
    const normVoKey = (t: string) => normalizeVoiceoverLookupKey(t);
    const recordVoDur = (map: Record<string, number>, text: string, dur: number) => {
      const k1 = normVoKey(text);
      if (k1) map[k1] = dur;
      const k2 = normVoKey(convertNumbersAndMathSpeechToEnglish(text));
      if (k2) map[k2] = dur;
    };
    const segments = await analyzeManimSegments(opts.code, opts.sceneName, 8);
    if (segments.length === 0) {
      return { plan: null };
    }

    const computeSlowFactor = (seg: ManimSegmentSpec, audioDur: number, hasCustomAudio: boolean): number => {
      if (usesVoiceoverTracker || seg.usesTrackerDuration) {
        return 1.0;
      }
      const speed = Math.min(2.0, Math.max(0.5, opts.sceneSpeeds?.[seg.index] ?? 1.0));
      const baseVisDur = Math.max(0.5, seg.visualDurationSec ?? seg.estimatedDurationSec);
      if (!hasCustomAudio) {
        return Number((1.0 / speed).toFixed(3));
      }
      const desiredDur = audioDur / speed + 0.3;
      const rawRatio = desiredDur / baseVisDur;
      if (rawRatio >= 1.0) {
        return Number(Math.min(3.5, Math.max(1.0 / speed, rawRatio)).toFixed(3));
      }
      return Number(Math.max(0.5, 1.0 / speed).toFixed(3));
    };

    if (
      opts.cachedPlan &&
      !opts.customNarrations &&
      !opts.sceneSpeeds &&
      !opts.sceneMuted &&
      opts.cachedPlan.segments.length === segments.length &&
      opts.cachedPlan.segmentWavs.length === segments.length
    ) {
      const updatedTargets: ManimSegmentPacingTarget[] = segments.map((seg, i) => {
        const prevTarget = opts.cachedPlan!.targets[i];
        const audioDur = prevTarget?.targetAudioDurSec || 6;
        return {
          index: seg.index,
          lineStart: seg.lineStart,
          lineEnd: seg.lineEnd,
          slowFactor: computeSlowFactor(seg, audioDur, true),
          targetAudioDurSec: Number(audioDur.toFixed(3)),
        };
      });
      return {
        plan: {
          ...opts.cachedPlan,
          segments,
          targets: updatedTargets,
          durationsByText: opts.cachedPlan.durationsByText || {},
          segmentDurations: updatedTargets.map((t) => t.targetAudioDurSec),
        },
      };
    }

    const prevStatus = job.status;
    job.status = 'checking_code';

    // Priority: 1) User Scene Editor customNarrations -> 2) Exact embedded narration in Python code -> 3) AI-generated narration for remaining scenes
    const customMap = opts.customNarrations || {};
    const hasAllCustom = segments.every((s) => typeof customMap[s.index] === 'string' && customMap[s.index].trim().length > 0);
    const embedded = !hasAllCustom
      ? await extractEmbeddedNarrationFromCode(opts.code, segments, opts.sceneName)
      : { hasEmbeddedNarration: false, perSegment: {}, narratedCount: 0, inlineCalls: [] };
    const embeddedMap = embedded.perSegment || {};
    const voInlineCalls = (embedded.inlineCalls || []).filter(
      (c) => (c.kind === 'manim_voiceover' || c.kind === 'calls') && Boolean(c.text?.trim())
    );

    const resolvedMap: Record<number, string> = {};
    for (const s of segments) {
      const customText = typeof customMap[s.index] === 'string' ? customMap[s.index].trim() : '';
      const codeText = typeof embeddedMap[s.index] === 'string' ? embeddedMap[s.index].trim() : '';
      if (customText) {
        resolvedMap[s.index] = customText;
      } else if (codeText) {
        resolvedMap[s.index] = codeText;
      }
    }

    const hasAllResolved = segments.every((s) => Boolean(resolvedMap[s.index]));
    let narrations: Array<{ index: number; narration: string }>;

    if (hasAllResolved) {
      if (!hasAllCustom && Object.keys(embeddedMap).length > 0) {
        job.logs.push(
          `[Voiceover] Using exact narration found inside Python code for all ${segments.length} scene(s).`
        );
      }
      narrations = segments.map((s) => ({
        index: s.index,
        narration: resolvedMap[s.index],
      }));
    } else {
      const embeddedCount = Object.keys(embeddedMap).length;
      if (embeddedCount > 0) {
        job.logs.push(
          `[Voiceover] Using exact code narration for ${embeddedCount} scene(s) and generating ${segments.length - embeddedCount} remaining scene(s)...`
        );
      } else {
        job.logs.push(`[Sync] Analyzing ${segments.length} visual scene segment(s) for slow study-explain alignment...`);
      }
      job.statusLabel = `Writing scene-aligned ${opts.voiceoverLanguage} narration`;
      const generated = await generateSegmentedVoiceoverForCode({
        code: opts.code,
        segments,
        topic: opts.topic,
        voiceoverLanguage: opts.voiceoverLanguage,
      });
      narrations = segments.map((s, idx) => ({
        index: s.index,
        narration: resolvedMap[s.index] || generated[idx]?.narration || 'Now observe this step carefully.',
      }));
    }

    const narrationsByIndex: Record<number, string> = {};
    for (const n of narrations) {
      narrationsByIndex[n.index] = n.narration;
    }

    const fullScript = narrations
      .filter((n) => !opts.sceneMuted?.[n.index])
      .map((n) => n.narration)
      .join(' ')
      .trim();
    job.voiceoverScript = fullScript;
    job.statusLabel = `Synthesizing ${opts.voiceoverLanguage} voiceover (${narrations.length} scenes)`;

    // Resolve & lock one continuous TTS engine across ALL scenes + Outro so voices never switch mid-video
    let lockedEngine: VoiceEngineId = requestedEngine;
    if (requestedEngine === 'auto' || requestedEngine === 'voice_studio') {
      const vsProbe = await checkVoiceStudioStatus(opts.voiceStudioUrl, { timeoutMs: 1800 });
      if (vsProbe.available) {
        lockedEngine = 'voice_studio';
        job.logs.push(
          `[Voiceover] Continuous scene-by-scene narration using VoiceStudio (${vsModel}${vsVoice ? ` · ${vsVoice}` : ''}) across ${segments.length} scenes.`
        );
      } else {
        lockedEngine =
          policyFlags.allowFallback && isGeminiTtsCooldownActive(opts.apiKeyEnvName)
            ? 'neural_backup'
            : 'gemini';
        if (requestedEngine === 'voice_studio') {
          job.logs.push(
            `[Voiceover] VoiceStudio offline (${vsProbe.statusLabel}) — locking ${lockedEngine === 'gemini' ? 'Gemini TTS' : 'Edge Neural'} across all scenes + outro.`
          );
        }
      }
    }
    job.voiceEngine = lockedEngine;

    const wavResults: Array<{ index: number; wavBuffer: Buffer; audioDur: number; muted: boolean; silent?: boolean }> = new Array(segments.length);
    const sentenceEntriesBySegIndex: Array<PreparedSentenceWavEntry[]> = segments.map(() => []);
    const durationsByText: Record<string, number> = {};
    let ttsFailureMsg: string | undefined;
    let pausedError: VoiceQuotaPausedError | undefined;
    let voiceUsedLabel: string | undefined;
    const sentenceStatuses: PersistedSentenceStatus[] = [];
    // Compute total sentence count upfront so voice_paused reports accurate X / Y progress
    let totalSentenceCount = 0;
    for (let ti = 0; ti < segments.length; ti++) {
      if (opts.sceneMuted?.[segments[ti].index]) continue;
      const customText = opts.customNarrations?.[segments[ti].index];
      const astSegCalls = (embedded.perSegmentCalls?.[segments[ti].index] || []).filter(
        (c) => (c.kind === 'manim_voiceover' || c.kind === 'calls') && Boolean(c.text?.trim())
      );
      if (!customText && astSegCalls.length >= 2) {
        totalSentenceCount += astSegCalls.length;
      } else {
        const segNarr = narrations[ti]?.narration || 'Now observe this next mathematical step carefully.';
        const rs = splitIntoSentences(segNarr);
        totalSentenceCount += Math.max(1, rs.length);
      }
    }
    let doneSentenceCount = 0;
    job.totalSentences = totalSentenceCount;
    job.doneSentences = 0;

    const segmentEnginesUsed: Array<VoiceEngineId | undefined> = new Array(segments.length);
    // v17 Block Voice Mode (default: 'blocks', max 1,100 chars per request; also supports 'scene' and 'sentence')
    const effectiveRequestMode = normalizeVoiceRequestMode(opts.voiceRequestMode ?? job.voiceRequestMode);
    job.voiceRequestMode = effectiveRequestMode;
    if (opts.dailyVoiceLimit !== undefined) {
      job.dailyVoiceLimit = normalizeDailyVoiceRequestLimit(opts.dailyVoiceLimit);
    }

    if (effectiveRequestMode === 'blocks' || effectiveRequestMode === 'scene') {
      const nonMutedScenes = segments
        .map((seg, idx) => ({
          segPos: idx,
          sceneIndex: seg.index,
          text: narrations[idx]?.narration || '',
          muted: Boolean(opts.sceneMuted?.[seg.index]),
        }))
        .filter((s) => !s.muted && s.text.trim().length > 0);

      // Mark muted segments immediately
      for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        if (opts.sceneMuted?.[seg.index]) {
          wavResults[i] = {
            index: seg.index,
            wavBuffer: Buffer.alloc(0),
            audioDur: Math.max(1.5, seg.estimatedDurationSec),
            muted: true,
            silent: true,
          };
        }
      }

      const packedBlocks = packScenesIntoVoiceBlocks(
        nonMutedScenes.map((s) => ({ sceneIndex: s.sceneIndex, text: s.text })),
        { mode: effectiveRequestMode, maxChars: VOICE_BLOCK_MAX_CHARS }
      );
      const segPosBySceneIndex = new Map<number, number>();
      segments.forEach((s, i) => segPosBySceneIndex.set(s.index, i));

      const personaForCache = normalizeVoicePersona(opts.voiceoverVoice);
      const styleForCache = buildVoiceStyleHint(personaForCache, opts.voiceoverLanguage);
      const blockCacheKeys: string[] = packedBlocks.map((b) =>
        computeBlockCacheKey({
          voice: `${personaForCache}:${lockedEngine}:${vsModel}:${vsVoice}:${normSpeed.toFixed(2)}:${ttsNumMode}`,
          language: opts.voiceoverLanguage,
          style: styleForCache,
          text: b.text,
        })
      );

      job.blocksTotal = packedBlocks.length;
      job.blocksDone = 0;
      job.blockCacheKeys = blockCacheKeys;
      const completedBlockIndices: number[] = [];
      let nonSilentBlockCount = 0;
      let blockPausedErr: VoiceQuotaPausedError | undefined;
      let blockFailureMsg: string | undefined;

      // Accumulate cut scene WAVs (a single scene may rarely span 2 blocks if >1,100 chars)
      const sceneCutPieces = new Map<number, Buffer[]>();
      const sceneStartText = new Map<number, string>();

      pushJobLog(
        job,
        `[VoiceBlocks] Mode=${effectiveRequestMode} · ${nonMutedScenes.length} scene(s) packed into ${packedBlocks.length} block(s) (≤${VOICE_BLOCK_MAX_CHARS} chars each).`
      );

      for (let bIdx = 0; bIdx < packedBlocks.length; bIdx++) {
        if (job.cancelled) break;
        const blk = packedBlocks[bIdx];
        const bKey = blockCacheKeys[bIdx];
        let blockWav: Buffer | null = null;
        let fromCache = false;
        let engineLabel: string | undefined;
        let isSilent = false;
        let usedFallback = false;

        job.statusLabel = `Synthesizing voice block ${bIdx + 1}/${packedBlocks.length}`;

        // 1) Check persisted per-job block file (survives server restarts & resume)
        const jobSaved = await loadJobBlockWav(job.jobId, bIdx);
        if (jobSaved && !isWavBufferSilent(jobSaved)) {
          blockWav = jobSaved;
          fromCache = true;
          engineLabel = job.voiceUsed || (lockedEngine === 'neural_backup' ? 'edge-tts' : 'gemini-tts');
        }

        // 2) Check global per-block cache keyed by (voice, language, style, exact block text)
        if (!blockWav) {
          const cached = await readCachedBlockWav(bKey);
          if (cached && !isWavBufferSilent(cached)) {
            blockWav = cached;
            fromCache = true;
            engineLabel = job.voiceUsed || (lockedEngine === 'neural_backup' ? 'edge-tts' : 'gemini-tts');
            await saveJobBlockWav(job.jobId, bIdx, cached).catch(() => {});
          }
        }

        if (!blockWav) {
          try {
            const synthRes = await synthesizeVoiceoverWav({
              script: blk.text,
              voiceName: opts.voiceoverVoice,
              voiceoverLanguage: opts.voiceoverLanguage,
              voiceSpeed: normSpeed,
              voiceLimitPolicy: effectivePolicy,
              apiKeyEnvName: opts.apiKeyEnvName,
              voiceEngine: lockedEngine,
              voiceStudioUrl: opts.voiceStudioUrl,
              voiceStudioModel: vsModel,
              voiceStudioVoice: vsVoice,
              ttsNumberMode: ttsNumMode,
              preserveParagraphs: true,
              progressContext: {
                doneSentences: doneSentenceCount,
                totalSentences: totalSentenceCount,
                blockIndex: bIdx,
                sentenceIndex: 0,
              },
            });
            blockWav = synthRes.wavBuffer;
            engineLabel = synthRes.engineUsed;
            isSilent = Boolean(synthRes.isSilentFallback) || isWavBufferSilent(blockWav);
            usedFallback = Boolean(synthRes.usedFallback);
            if (synthRes.usedFallback && synthRes.warning && !job.voiceoverWarning) {
              job.voiceoverWarning = synthRes.warning;
              pushJobLog(job, `[Voiceover] ${synthRes.warning}`);
            }

            // Never silently switch engine mid-video unless user explicitly picked 'backup' policy
            if (policyFlags.allowFallback && (synthRes.engineUsed === 'edge-tts' || synthRes.engineUsed === 'gtts')) {
              lockedEngine = 'neural_backup';
            }

            // Count toward today's Asia/Kathmandu request counter only for live Gemini calls (not cache hits / backup)
            if (
              !synthRes.cacheHit &&
              !usedFallback &&
              !isSilent &&
              (!engineLabel || engineLabel === 'gemini-tts')
            ) {
              await incrementDailyVoiceUsage(1).catch(() => {});
            }

            // Save finished block immediately to disk so later failures/429 never throw it away
            if (!isSilent && blockWav.length > 44) {
              await saveJobBlockWav(job.jobId, bIdx, blockWav).catch(() => {});
              if (!usedFallback) {
                await writeCachedBlockWav(bKey, blockWav).catch(() => {});
              }
            }
          } catch (err: unknown) {
            if (isVoiceQuotaPausedError(err)) {
              blockPausedErr = err;
              job.blocksDone = completedBlockIndices.length;
              job.completedBlockIndices = [...completedBlockIndices];
              break;
            }
            const msg = err instanceof Error ? err.message : String(err || '');
            blockFailureMsg = msg.trim() || 'Block voice synthesis failed.';
            pushJobLog(job, `[VoiceBlocks] Block ${bIdx + 1}/${packedBlocks.length} failed: ${blockFailureMsg.slice(0, 180)}`);
            continue;
          }
        }

        if (engineLabel) {
          voiceUsedLabel = engineLabel;
          job.voiceUsed = engineLabel;
        }

        if (!blockWav || isSilent || isWavBufferSilent(blockWav)) {
          continue;
        }

        nonSilentBlockCount++;
        completedBlockIndices.push(bIdx);
        job.blocksDone = completedBlockIndices.length;
        job.completedBlockIndices = [...completedBlockIndices];
        if (fromCache) {
          pushJobLog(job, `[VoiceBlocks] Block ${bIdx + 1}/${packedBlocks.length} reused from cache (0 requests used).`);
        } else {
          pushJobLog(job, `[VoiceBlocks] Block ${bIdx + 1}/${packedBlocks.length} saved (${blk.charCount} chars, ${blk.scenes.length} scene(s)).`);
        }

        // Update sentence progress cleanly
        for (const sc of blk.scenes) {
          doneSentenceCount += Math.max(1, sc.sentences.length);
          sentenceStatuses.push({
            blockIndex: bIdx,
            sentenceIndex: sc.sceneIndex,
            status: 'ok',
            engineUsed: engineLabel,
          });
        }
        job.doneSentences = Math.min(totalSentenceCount, doneSentenceCount);

        // Cut returned block WAV back into scenes using ffmpeg silencedetect (±1.2s around proportional estimate)
        job.statusLabel = `Aligning voice block ${bIdx + 1}/${packedBlocks.length}`;
        const cutScenes = await cutBlockWavIntoScenes({
          blockWavBuffer: blockWav,
          block: blk,
          onLog: (m) => pushJobLog(job, m),
        });
        for (const cut of cutScenes) {
          const arr = sceneCutPieces.get(cut.sceneIndex) || [];
          arr.push(cut.wavBuffer);
          sceneCutPieces.set(cut.sceneIndex, arr);
          if (!sceneStartText.has(cut.sceneIndex)) sceneStartText.set(cut.sceneIndex, cut.text);
        }
      }

      if (job.cancelled) {
        return { plan: null, ttsError: 'Render cancelled by user.' };
      }

      if (blockPausedErr) {
        return {
          plan: null,
          pausedError: blockPausedErr,
          sentenceStatuses,
          doneSentences: job.doneSentences,
          totalSentences: totalSentenceCount,
          blocksTotal: packedBlocks.length,
          blocksDone: completedBlockIndices.length,
          completedBlockIndices,
          blockCacheKeys,
          voiceUsed: voiceUsedLabel,
        };
      }

      // If every block failed (0 real audio blocks produced), never report success — mark "Voice not generated"
      if (packedBlocks.length > 0 && nonSilentBlockCount === 0) {
        job.status = prevStatus;
        job.voiceStatusLabel = 'Voice not generated';
        return {
          plan: null,
          allBlocksFailed: true,
          ttsError: blockFailureMsg || 'Voice not generated',
          blocksTotal: packedBlocks.length,
          blocksDone: 0,
          completedBlockIndices: [],
          blockCacheKeys,
        };
      }

      // Finalize per-scene WAVs so Manim pacing stretches each scene to real audio length
      for (const sInfo of nonMutedScenes) {
        const i = sInfo.segPos;
        const seg = segments[i];
        const pieces = sceneCutPieces.get(sInfo.sceneIndex) || [];
        const segNarr = sInfo.text;
        const segWav =
          pieces.length === 0
            ? Buffer.alloc(0)
            : pieces.length === 1
              ? pieces[0]
              : await concatWavBuffers(pieces, usesVoiceoverTracker ? 0 : 40);
        const hasRealWav = segWav.length > 44 && !isWavBufferSilent(segWav);
        const probed = hasRealWav ? await probeWavBufferDurationWithFfprobe(segWav) : 0;
        const spokenNorm = normalizeTextForTts(segNarr, opts.voiceoverLanguage, ttsNumMode);
        const devaCount = (spokenNorm.match(/[\u0904-\u0939\u0958-\u0961]/g) || []).length;
        const wordFallback = Math.max(
          1.6,
          spokenNorm.split(/\s+/).length / (2.0 * normSpeed),
          devaCount / (8.5 * normSpeed)
        );
        const segSource: 'wav' | 'estimate' = probed > 0.05 ? 'wav' : 'estimate';
        const audioDur = segSource === 'wav' ? probed : wordFallback;
        const exactDur = Number(audioDur.toFixed(3));
        recordVoDur(durationsByText, segNarr, exactDur);
        const segCalls = (embedded.perSegmentCalls?.[seg.index] || []).filter(
          (c) => (c.kind === 'manim_voiceover' || c.kind === 'calls') && Boolean(c.text?.trim())
        );
        if (segCalls.length === 1) {
          recordVoDur(durationsByText, segCalls[0].text, exactDur);
        }
        sentenceEntriesBySegIndex[i] = [
          {
            sentenceIndex: 0,
            text: segNarr,
            spokenText: spokenNorm,
            wavBuffer: segWav,
            dur: exactDur,
            voiceName: opts.voiceoverVoice,
            voiceLanguage: opts.voiceoverLanguage,
            voiceSpeed: normSpeed,
          },
        ];
        wavResults[i] = {
          index: seg.index,
          wavBuffer: segWav,
          audioDur,
          muted: false,
          silent: !hasRealWav,
        };
      }
    } else {
    // Run sequentially for VoiceStudio (single GPU/RAM model) and Gemini TTS (already rate-gated; avoids out-of-order engine flip-flops).
    // Only Edge Neural backup uses concurrency 2.
    const workerCount = lockedEngine === 'neural_backup' ? Math.min(2, segments.length) : 1;
    const workers = Array.from({ length: workerCount }, async (_, workerOffset) => {
      for (let i = workerOffset; i < segments.length; i += workerCount) {
        if (ttsFailureMsg || pausedError) return;
        const seg = segments[i];
        if (opts.sceneMuted?.[seg.index]) {
          wavResults[i] = {
            index: seg.index,
            wavBuffer: Buffer.alloc(0),
            audioDur: Math.max(1.5, seg.estimatedDurationSec),
            muted: true,
            silent: true,
          };
          continue;
        }
        const customText = typeof customMap[seg.index] === 'string' ? customMap[seg.index].trim() : '';
        const astSegCalls =
          !customText && embedded.perSegmentCalls?.[seg.index]?.length
            ? embedded.perSegmentCalls[seg.index].filter(
                (c) => (c.kind === 'manim_voiceover' || c.kind === 'calls') && Boolean(c.text?.trim())
              )
            : [];
        const segInlineCalls =
          astSegCalls.length > 0
            ? astSegCalls
            : !customText
              ? voInlineCalls.filter((c) => c.line >= seg.lineStart && c.line <= seg.lineEnd)
              : [];
        const segNarr = narrations[i]?.narration || 'Now observe this next mathematical step carefully.';
        try {
          if (segInlineCalls.length >= 2) {
            const callWavs: Buffer[] = [];
            const callSentences: PreparedSentenceWavEntry[] = [];
            let callSegEngine: VoiceEngineId = lockedEngine;
            for (let cIdx = 0; cIdx < segInlineCalls.length; cIdx++) {
              const ic = segInlineCalls[cIdx];
              const callText = normVoKey(ic.text);
              const callRes = await synthesizeVoiceoverWav({
                script: callText,
                voiceName: opts.voiceoverVoice,
                voiceoverLanguage: opts.voiceoverLanguage,
                voiceSpeed: normSpeed,
                voiceLimitPolicy: effectivePolicy,
                apiKeyEnvName: opts.apiKeyEnvName,
                voiceEngine: lockedEngine,
                voiceStudioUrl: opts.voiceStudioUrl,
                voiceStudioModel: vsModel,
                voiceStudioVoice: vsVoice,
                ttsNumberMode: ttsNumMode,
                progressContext: {
                  doneSentences: doneSentenceCount,
                  totalSentences: totalSentenceCount,
                  blockIndex: i,
                  sentenceIndex: cIdx,
                },
              });
              doneSentenceCount++;
              job.doneSentences = doneSentenceCount;
              voiceUsedLabel = callRes.engineUsed || voiceUsedLabel;
              if (callRes.engineUsed) job.voiceUsed = callRes.engineUsed;
              sentenceStatuses.push({
                blockIndex: i,
                sentenceIndex: cIdx,
                status: callRes.isSilentFallback ? 'pending' : 'ok',
                engineUsed: callRes.engineUsed,
              });
              if (callRes.usedFallback && callRes.warning && !job.voiceoverWarning) {
                job.voiceoverWarning = callRes.warning;
                pushJobLog(job, `[Voiceover] ${callRes.warning}`);
              }
              if (policyFlags.allowFallback && (callRes.engineUsed === 'edge-tts' || callRes.engineUsed === 'gtts')) {
                lockedEngine = 'neural_backup';
                callSegEngine = 'neural_backup';
              } else if (callRes.engineUsed === 'gemini-tts' && lockedEngine !== 'neural_backup') {
                lockedEngine = 'gemini';
                callSegEngine = 'gemini';
              }
              const spokenCall = normalizeTextForTts(callText, opts.voiceoverLanguage, ttsNumMode);
              const callDeva = (spokenCall.match(/[\u0904-\u0939\u0958-\u0961]/g) || []).length;
              const callFallback = Math.max(2.0, spokenCall.split(/\s+/).length / (2.0 * normSpeed), callDeva / (8.5 * normSpeed));
              const hasRealWav =
                !callRes.isSilentFallback &&
                callRes.wavBuffer.length > 44 &&
                !isWavBufferSilent(callRes.wavBuffer);
              const probedDur = hasRealWav ? await probeWavBufferDurationWithFfprobe(callRes.wavBuffer) : 0;
              const callSource: 'wav' | 'estimate' = probedDur > 0.05 ? 'wav' : 'estimate';
              const callDur = Number((callSource === 'wav' ? probedDur : callFallback).toFixed(3));
              if (callSource === 'estimate') {
                job.voiceoverWarning = VOICEOVER_ESTIMATE_WARNING;
              }
              pushJobLog(job, formatVoMeasurementLog(callText, callDur, callSource));
              recordVoDur(durationsByText, callText, callDur);
              callWavs.push(callRes.wavBuffer);
              callSentences.push({
                sentenceIndex: cIdx,
                text: callText,
                spokenText: spokenCall,
                wavBuffer: callRes.wavBuffer,
                dur: callDur,
                voiceName: opts.voiceoverVoice,
                voiceLanguage: opts.voiceoverLanguage,
                voiceSpeed: normSpeed,
              });
            }
            const mergedWav = await concatWavBuffers(callWavs, usesVoiceoverTracker ? 0 : 40);
            const mergedDur = await probeWavBufferDurationWithFfprobe(mergedWav);
            const sumFallback = segInlineCalls.reduce((acc, ic) => acc + (durationsByText[normVoKey(ic.text)] || 2.0), 0);
            const audioDur = mergedDur > 0.05 ? mergedDur : sumFallback;
            recordVoDur(durationsByText, segNarr, Number(audioDur.toFixed(3)));
            segmentEnginesUsed[i] = callSegEngine;
            sentenceEntriesBySegIndex[i] = callSentences;
            wavResults[i] = {
              index: seg.index,
              wavBuffer: mergedWav,
              audioDur,
              muted: false,
              silent: isWavBufferSilent(mergedWav),
            };
            continue;
          }

          // Synthesize per-sentence so timing.json & editor voice clips match exact ffprobe durations
          const rawSentences = splitIntoSentences(segNarr);
          const sentencesToSynth = rawSentences.length > 0 ? rawSentences : [segNarr];
          const sentWavs: Buffer[] = [];
          const sentEntries: PreparedSentenceWavEntry[] = [];
          let segEngineUsed: VoiceEngineId = lockedEngine;

          for (let sIdx = 0; sIdx < sentencesToSynth.length; sIdx++) {
            const sentText = sentencesToSynth[sIdx];
            const ttsRes = await synthesizeVoiceoverWav({
              script: sentText,
              voiceName: opts.voiceoverVoice,
              voiceoverLanguage: opts.voiceoverLanguage,
              voiceSpeed: normSpeed,
              voiceLimitPolicy: effectivePolicy,
              apiKeyEnvName: opts.apiKeyEnvName,
              voiceEngine: lockedEngine,
              voiceStudioUrl: opts.voiceStudioUrl,
              voiceStudioModel: vsModel,
              voiceStudioVoice: vsVoice,
              ttsNumberMode: ttsNumMode,
              progressContext: {
                doneSentences: doneSentenceCount,
                totalSentences: totalSentenceCount,
                blockIndex: i,
                sentenceIndex: sIdx,
              },
            });
            doneSentenceCount++;
            job.doneSentences = doneSentenceCount;
            voiceUsedLabel = ttsRes.engineUsed || voiceUsedLabel;
            if (ttsRes.engineUsed) job.voiceUsed = ttsRes.engineUsed;
            sentenceStatuses.push({
              blockIndex: i,
              sentenceIndex: sIdx,
              status: ttsRes.isSilentFallback ? 'pending' : 'ok',
              engineUsed: ttsRes.engineUsed,
            });
            if (ttsRes.usedFallback && ttsRes.warning && !job.voiceoverWarning) {
              job.voiceoverWarning = ttsRes.warning;
              pushJobLog(job, `[Voiceover] ${ttsRes.warning}`);
            }
            if (policyFlags.allowFallback && (ttsRes.engineUsed === 'edge-tts' || ttsRes.engineUsed === 'gtts')) {
              lockedEngine = 'neural_backup';
              segEngineUsed = 'neural_backup';
            } else if (ttsRes.engineUsed === 'gemini-tts') {
              if (lockedEngine !== 'neural_backup') lockedEngine = 'gemini';
              segEngineUsed = lockedEngine;
            }
            const spokenSent = normalizeTextForTts(sentText, opts.voiceoverLanguage, ttsNumMode);
            const devaCount = (spokenSent.match(/[\u0904-\u0939\u0958-\u0961]/g) || []).length;
            const wordFallback = Math.max(
              1.6,
              spokenSent.split(/\s+/).length / (2.0 * normSpeed),
              devaCount / (8.5 * normSpeed)
            );
            const hasRealWav =
              !ttsRes.isSilentFallback &&
              ttsRes.wavBuffer.length > 44 &&
              !isWavBufferSilent(ttsRes.wavBuffer);
            const probedSentDur = hasRealWav ? await probeWavBufferDurationWithFfprobe(ttsRes.wavBuffer) : 0;
            const sentSource: 'wav' | 'estimate' = probedSentDur > 0.05 ? 'wav' : 'estimate';
            const sentDur = Number((sentSource === 'wav' ? probedSentDur : wordFallback).toFixed(3));
            if (sentSource === 'estimate') {
              job.voiceoverWarning = VOICEOVER_ESTIMATE_WARNING;
            }
            sentWavs.push(ttsRes.wavBuffer);
            sentEntries.push({
              sentenceIndex: sIdx,
              text: sentText,
              spokenText: spokenSent,
              wavBuffer: ttsRes.wavBuffer,
              dur: sentDur,
              voiceName: opts.voiceoverVoice,
              voiceLanguage: opts.voiceoverLanguage,
              voiceSpeed: normSpeed,
            });
          }

          segmentEnginesUsed[i] = segEngineUsed;
          sentenceEntriesBySegIndex[i] = sentEntries;
          const mergedSegWav =
            sentWavs.length === 1
              ? sentWavs[0]
              : await concatWavBuffers(sentWavs, usesVoiceoverTracker ? 0 : 40);
          const mergedProbed = !isWavBufferSilent(mergedSegWav)
            ? await probeWavBufferDurationWithFfprobe(mergedSegWav)
            : 0;
          const sumSentDur = sentEntries.reduce((acc, s) => acc + s.dur, 0);
          const segSource: 'wav' | 'estimate' = mergedProbed > 0.05 ? 'wav' : 'estimate';
          const audioDur = segSource === 'wav' ? mergedProbed : Math.max(2.0, sumSentDur);
          const exactDur = Number(audioDur.toFixed(3));
          const logKey = segInlineCalls.length === 1 ? normVoKey(segInlineCalls[0].text) : normVoKey(segNarr);
          pushJobLog(job, formatVoMeasurementLog(logKey, exactDur, segSource));
          recordVoDur(durationsByText, segNarr, exactDur);
          if (segInlineCalls.length === 1) {
            recordVoDur(durationsByText, segInlineCalls[0].text, exactDur);
          }
          wavResults[i] = {
            index: seg.index,
            wavBuffer: mergedSegWav,
            audioDur,
            muted: false,
            silent: isWavBufferSilent(mergedSegWav),
          };
        } catch (err: unknown) {
          if (isVoiceQuotaPausedError(err)) {
            if (!pausedError) {
              pausedError = err;
            }
            return;
          }
          const msg = err instanceof Error ? err.message : String(err || '');
          const cleanMsg =
            msg && msg.trim() && msg.trim() !== 'undefined'
              ? msg.trim()
              : 'AI voiceover synthesis failed.';
          if (!ttsFailureMsg) {
            ttsFailureMsg = cleanMsg;
          }
          return;
        }
      }
    });
    await Promise.all(workers);

    if (pausedError) {
      return {
        plan: null,
        pausedError,
        sentenceStatuses,
        doneSentences: doneSentenceCount,
        totalSentences: totalSentenceCount,
        voiceUsed: voiceUsedLabel,
      };
    }

    if (ttsFailureMsg) {
      job.status = prevStatus;
      return { plan: null, ttsError: ttsFailureMsg };
    }
    } // end sentence-mode else branch

    // Only align earlier non-muted scenes onto Edge Neural when policy explicitly allows backup voice (B1)
    if (policyFlags.allowFallback && lockedEngine === 'neural_backup') {
      for (let i = 0; i < segments.length; i++) {
        if (opts.sceneMuted?.[segments[i].index]) continue;
        if (segmentEnginesUsed[i] && segmentEnginesUsed[i] !== 'neural_backup') {
          const seg = segments[i];
          const segNarr = narrations[i]?.narration || 'Now observe this next mathematical step carefully.';
          const rawSentences = splitIntoSentences(segNarr);
          const sentencesToSynth = rawSentences.length > 0 ? rawSentences : [segNarr];
          const sentWavs: Buffer[] = [];
          const sentEntries: PreparedSentenceWavEntry[] = [];
          for (let sIdx = 0; sIdx < sentencesToSynth.length; sIdx++) {
            const sentText = sentencesToSynth[sIdx];
            const alignedRes = await synthesizeVoiceoverWav({
              script: sentText,
              voiceName: opts.voiceoverVoice,
              voiceoverLanguage: opts.voiceoverLanguage,
              voiceSpeed: normSpeed,
              voiceLimitPolicy: 'backup',
              voiceEngine: 'neural_backup',
              ttsNumberMode: ttsNumMode,
            });
            const spokenSent = normalizeTextForTts(sentText, opts.voiceoverLanguage, ttsNumMode);
            const devaCount = (spokenSent.match(/[\u0904-\u0939\u0958-\u0961]/g) || []).length;
            const wordFallback = Math.max(1.6, spokenSent.split(/\s+/).length / (2.0 * normSpeed), devaCount / (8.5 * normSpeed));
            const hasRealWav =
              !alignedRes.isSilentFallback &&
              alignedRes.wavBuffer.length > 44 &&
              !isWavBufferSilent(alignedRes.wavBuffer);
            const probedSentDur = hasRealWav ? await probeWavBufferDurationWithFfprobe(alignedRes.wavBuffer) : 0;
            const sentDur = Number((probedSentDur > 0.05 ? probedSentDur : wordFallback).toFixed(3));
            sentWavs.push(alignedRes.wavBuffer);
            sentEntries.push({
              sentenceIndex: sIdx,
              text: sentText,
              spokenText: spokenSent,
              wavBuffer: alignedRes.wavBuffer,
              dur: sentDur,
              voiceName: opts.voiceoverVoice,
              voiceLanguage: opts.voiceoverLanguage,
              voiceSpeed: normSpeed,
            });
          }
          sentenceEntriesBySegIndex[i] = sentEntries;
          const mergedAlignedWav =
            sentWavs.length === 1
              ? sentWavs[0]
              : await concatWavBuffers(sentWavs, usesVoiceoverTracker ? 0 : 40);
          const probedDur = !isWavBufferSilent(mergedAlignedWav)
            ? await probeWavBufferDurationWithFfprobe(mergedAlignedWav)
            : 0;
          const alignedSource: 'wav' | 'estimate' = probedDur > 0.05 ? 'wav' : 'estimate';
          const sumSentDur = sentEntries.reduce((acc, s) => acc + s.dur, 0);
          const audioDur = alignedSource === 'wav' ? probedDur : Math.max(2.0, sumSentDur);
          const exactDur = Number(audioDur.toFixed(3));
          if (alignedSource === 'estimate') {
            job.voiceoverWarning = VOICEOVER_ESTIMATE_WARNING;
          }
          const matchingCalls =
            embedded.perSegmentCalls?.[seg.index]?.length
              ? embedded.perSegmentCalls[seg.index]
              : voInlineCalls.filter((c) => c.line >= seg.lineStart && c.line <= seg.lineEnd);
          const logKey = matchingCalls.length === 1 ? normVoKey(matchingCalls[0].text) : normVoKey(segNarr);
          pushJobLog(job, formatVoMeasurementLog(logKey, exactDur, alignedSource));
          recordVoDur(durationsByText, segNarr, exactDur);
          if (matchingCalls.length === 1) {
            recordVoDur(durationsByText, matchingCalls[0].text, exactDur);
          }
          wavResults[i] = {
            index: seg.index,
            wavBuffer: mergedAlignedWav,
            audioDur,
            muted: false,
            silent: isWavBufferSilent(mergedAlignedWav),
          };
        }
      }
    }

    job.voiceEngine = lockedEngine;

    const timingBlocks: Record<string, { sentences: Array<{ k: number; dur: number; startSec?: number; text?: string }> }> = {};
    const sentenceWavsByBlock: Array<{ blockIndex: number; sentences: PreparedSentenceWavEntry[] }> = [];
    for (let i = 0; i < segments.length; i++) {
      const blkIdx = segments[i].index;
      const entries = sentenceEntriesBySegIndex[i] || [];
      if (entries.length > 0) {
        let localCursor = 0;
        timingBlocks[String(blkIdx)] = {
          sentences: entries.map((s) => {
            const st = Number(localCursor.toFixed(3));
            localCursor += s.dur;
            return { k: s.sentenceIndex + 1, dur: s.dur, startSec: st, text: s.text };
          }),
        };
        sentenceWavsByBlock.push({ blockIndex: blkIdx, sentences: entries });
      }
    }

    const targets: ManimSegmentPacingTarget[] = segments.map((seg, i) => {
      const entry = wavResults[i];
      const audioDur = entry?.audioDur || 5.0;
      const hasAudio = Boolean(entry && !entry.muted && entry.wavBuffer.length > 44);
      return {
        index: seg.index,
        lineStart: seg.lineStart,
        lineEnd: seg.lineEnd,
        slowFactor: computeSlowFactor(seg, audioDur, hasAudio),
        targetAudioDurSec: Number(audioDur.toFixed(3)),
      };
    });
    const segmentDurations = targets.map((t) => t.targetAudioDurSec);

    const summary = targets
      .map((t, i) => {
        const vis = segments[i].visualDurationSec ?? segments[i].estimatedDurationSec;
        return `S${i + 1}: ${vis.toFixed(1)}s×${t.slowFactor.toFixed(2)}↔${t.targetAudioDurSec.toFixed(1)}s`;
      })
      .join(', ');
    pushJobLog(job, `[Sync] Scene pacing locked using real TTS durations (${summary}).`);

    const outroWav =
      opts.includeBrandingOutro !== false && opts.narrateBrandingOutro !== false
        ? await getOrSynthesizeOutroWav(
            opts.voiceoverLanguage,
            opts.voiceoverVoice,
            normSpeed,
            (msg) => pushJobLog(job, msg),
            {
              voiceEngine: lockedEngine,
              voiceStudioUrl: opts.voiceStudioUrl,
              voiceStudioModel: vsModel,
              voiceStudioVoice: vsVoice,
              voiceLimitPolicy: effectivePolicy,
              apiKeyEnvName: opts.apiKeyEnvName,
            }
          )
        : undefined;

    const activeAudioSegs = wavResults.filter((w) => w && !w.muted && w.wavBuffer.length > 44);
    const allSilent =
      activeAudioSegs.length === 0 ||
      activeAudioSegs.every((w) => Boolean(w.silent) || isWavBufferSilent(w.wavBuffer));

    return {
      plan: {
        segments,
        targets,
        segmentWavs: wavResults.map((w) => ({ index: w.index, wavBuffer: w.wavBuffer })),
        outroWav,
        narrationsByIndex,
        durationsByText,
        segmentDurations,
        fullScript,
        resolvedEngine: lockedEngine,
        allSilent,
        usesVoiceoverTracker,
        timingBlocks,
        sentenceWavsByBlock,
      },
      sentenceStatuses,
      doneSentences: doneSentenceCount,
      totalSentences: totalSentenceCount,
      voiceUsed: voiceUsedLabel,
    };
  } catch (err: unknown) {
    if (isVoiceQuotaPausedError(err)) {
      return {
        plan: null,
        pausedError: err,
        sentenceStatuses: undefined,
        doneSentences: job.doneSentences,
        totalSentences: job.totalSentences,
        voiceUsed: job.voiceUsed,
      };
    }
    job.logs.push(
      `[Sync] Falling back to single-track sync (${err instanceof Error ? err.message : 'segmentation unavailable'}).`
    );
    return { plan: null };
  }
}

async function attachSegmentedVoiceoverIfEnabled(
  job: RenderJobState,
  opts: {
    mp4Path: string;
    outroMp4Path?: string;
    plan: PreparedSegmentedVoiceoverPlan;
    segmentTimeline: ManimRenderedSegment[];
    sceneMarks?: ManimSceneMark[];
    preciseSync?: boolean;
    code: string;
    topic?: string;
    durationSec?: number;
    includeBrandingOutro: boolean;
    narrateBrandingOutro?: boolean;
    voiceoverVoice: VoiceoverVoice;
    voiceoverLanguage: VoiceoverLanguage;
    voiceoverSpeed?: number;
    voiceEngine?: VoiceEngineId;
    voiceStudioUrl?: string;
    voiceStudioModel?: string;
    voiceStudioVoice?: string;
  }
): Promise<{ segmentTimeline?: ManimRenderedSegment[]; mainDurationSec?: number }> {
  const normSpeed = normalizeVoiceSpeed(opts.voiceoverSpeed);
  const effectiveEngine = opts.plan.resolvedEngine || opts.voiceEngine;
  try {
    job.status = 'finalising';
    job.statusLabel = 'Syncing voiceover with scenes';
    job.voiceoverScript = opts.plan.fullScript;

    let outroWav: Buffer | undefined = opts.plan.outroWav;
    if (!outroWav && opts.includeBrandingOutro && opts.narrateBrandingOutro !== false && opts.outroMp4Path) {
      outroWav = await getOrSynthesizeOutroWav(
        opts.voiceoverLanguage,
        opts.voiceoverVoice,
        normSpeed,
        (msg) => {
          job.logs.push(msg);
        },
        {
          voiceEngine: effectiveEngine,
          voiceStudioUrl: opts.voiceStudioUrl,
          voiceStudioModel: opts.voiceStudioModel,
          voiceStudioVoice: opts.voiceStudioVoice,
          voiceLimitPolicy: job.voiceLimitPolicy ?? DEFAULT_VOICE_LIMIT_POLICY,
          apiKeyEnvName: job.apiKeyEnvName,
        }
      );
    }

    let muxRes: {
      success: boolean;
      durationSec?: number;
      mainDurationSec?: number;
      segmentTimeline?: ManimRenderedSegment[];
      error?: string;
    } | null = null;

    if (
      opts.preciseSync &&
      opts.sceneMarks &&
      opts.sceneMarks.length > 0 &&
      opts.plan.sentenceWavsByBlock &&
      opts.plan.sentenceWavsByBlock.length > 0
    ) {
      pushJobLog(job, `[Sync] Running FFmpeg-only two-pass mark alignment (${opts.sceneMarks.length} marks)...`);
      const preciseRes = await muxPreciseMarkVoiceover({
        mp4Path: opts.mp4Path,
        outroMp4Path: opts.outroMp4Path,
        sceneMarks: opts.sceneMarks,
        sentenceWavsByBlock: opts.plan.sentenceWavsByBlock,
        outroWav,
        onLog: (line) => pushJobLog(job, line),
      });
      if (preciseRes.success) {
        muxRes = {
          success: true,
          durationSec: preciseRes.durationSec,
          mainDurationSec: preciseRes.mainDurationSec,
          segmentTimeline: opts.segmentTimeline,
        };
      } else {
        pushJobLog(job, `[Sync] Two-pass mark sync fallback (${preciseRes.error || 'mux failed'}); using standard mux.`);
      }
    }

    if (!muxRes) {
      if (opts.plan.usesVoiceoverTracker) {
        const orderedWavs = [...opts.plan.segmentWavs]
          .sort((a, b) => a.index - b.index)
          .map((sw) => sw.wavBuffer)
          .filter((b) => b.length > 44);
        const mergedLessonWav =
          orderedWavs.length > 0 ? await concatWavBuffers(orderedWavs, 0) : Buffer.alloc(0);
        const singleRes = await muxSyncedLessonAndOutro({
          mp4Path: opts.mp4Path,
          outroMp4Path: opts.outroMp4Path,
          lessonWav: mergedLessonWav,
          outroWav,
          onLog: (line) => pushJobLog(job, line),
        });
        const builtTimeline: ManimRenderedSegment[] = [];
        let cursor = 0;
        for (let idx = 0; idx < opts.plan.segments.length; idx++) {
          const dur = Math.max(0.1, Number(opts.plan.segmentDurations[idx] || 1));
          builtTimeline.push({
            index: opts.plan.segments[idx].index,
            startSec: Number(cursor.toFixed(3)),
            endSec: Number((cursor + dur).toFixed(3)),
          });
          cursor += dur;
        }
        muxRes = {
          ...singleRes,
          segmentTimeline: builtTimeline,
        };
      } else {
        muxRes = await muxSyncedSegmentedLessonAndOutro({
          mp4Path: opts.mp4Path,
          outroMp4Path: opts.outroMp4Path,
          segmentTimeline: opts.segmentTimeline,
          segmentWavs: opts.plan.segmentWavs,
          outroWav,
          onLog: (line) => pushJobLog(job, line),
        });
      }
    }

    if (muxRes.success) {
      const allSilent = Boolean(opts.plan.allSilent);
      job.hasVoiceover = !allSilent;
      if (allSilent) {
        job.silentVoiceLimit = true;
        if (!job.voiceoverWarning) {
          job.voiceoverWarning =
            'Silent (voice limit): rendered with silent timing track. Use "Add voice later" to attach narration.';
        }
      }
      job.voiceoverVoice = opts.voiceoverVoice;
      job.voiceoverLanguage = opts.voiceoverLanguage;
      job.voiceoverSpeed = normSpeed;
      if (effectiveEngine) job.voiceEngine = effectiveEngine;
      return {
        segmentTimeline: muxRes.segmentTimeline,
        mainDurationSec: opts.outroMp4Path ? muxRes.mainDurationSec : undefined,
      };
    }

    job.logs.push(`[Sync] Segmented mux fallback (${muxRes.error || 'unknown error'}); trying whole-clip sync...`);
  } catch (err: unknown) {
    if (isVoiceQuotaPausedError(err)) {
      throw err;
    }
    job.logs.push(
      `[Sync] Segmented mux fallback (${err instanceof Error ? err.message : 'error'}); trying whole-clip sync...`
    );
  }

  const singleRes = await attachVoiceoverIfEnabled(job, {
    mp4Path: opts.mp4Path,
    outroMp4Path: opts.outroMp4Path,
    code: opts.code,
    topic: opts.topic,
    durationSec: opts.durationSec,
    includeBrandingOutro: opts.includeBrandingOutro,
    narrateBrandingOutro: opts.narrateBrandingOutro,
    voiceoverEnabled: true,
    voiceoverVoice: opts.voiceoverVoice,
    voiceoverLanguage: opts.voiceoverLanguage,
    voiceoverSpeed: normSpeed,
    voiceEngine: effectiveEngine,
    voiceStudioUrl: opts.voiceStudioUrl,
    voiceStudioModel: opts.voiceStudioModel,
    voiceStudioVoice: opts.voiceStudioVoice,
    existingScript: opts.plan.fullScript,
  });
  return { mainDurationSec: singleRes.mainDurationSec };
}

async function attachVoiceoverIfEnabled(
  job: RenderJobState,
  opts: {
    mp4Path: string;
    outroMp4Path?: string;
    code: string;
    topic?: string;
    durationSec?: number;
    includeBrandingOutro: boolean;
    narrateBrandingOutro?: boolean;
    voiceoverEnabled: boolean;
    voiceoverVoice: VoiceoverVoice;
    voiceoverLanguage: VoiceoverLanguage;
    voiceoverSpeed?: number;
    voiceEngine?: VoiceEngineId;
    voiceStudioUrl?: string;
    voiceStudioModel?: string;
    voiceStudioVoice?: string;
    ttsNumberMode?: TtsNumberMode;
    existingScript?: string;
  }
): Promise<{ mainDurationSec?: number }> {
  if (!opts.voiceoverEnabled) {
    if (opts.outroMp4Path) {
      const cRes = await concatMainAndOutroWithoutAudio(opts.mp4Path, opts.outroMp4Path).catch((err) => {
        job.logs.push(`[Outro] Warning: could not append outro (${err instanceof Error ? err.message : 'unknown error'}).`);
        return {} as { mainDurationSec?: number };
      });
      return { mainDurationSec: cRes.mainDurationSec };
    }
    return {};
  }

  try {
    const normSpeed = normalizeVoiceSpeed(opts.voiceoverSpeed);
    job.status = 'finalising';
    job.statusLabel = `Generating ${opts.voiceoverLanguage} voiceover`;

    let script = (opts.existingScript || '').trim();
    if (!script) {
      const embedded = await extractEmbeddedNarrationFromCode(opts.code, []);
      if (embedded.hasEmbeddedNarration && embedded.fullScript) {
        script = embedded.fullScript.trim();
        job.logs.push('[Voiceover] Using exact narration found inside Python code.');
      }
    }
    if (!script) {
      job.logs.push(`[Voiceover] Writing synchronized ${opts.voiceoverLanguage} narration script...`);
      script = await generateVoiceoverScriptForCode({
        code: opts.code,
        topic: opts.topic,
        targetDurationSec: opts.durationSec || 20,
        voiceoverLanguage: opts.voiceoverLanguage,
      });
    }
    if (!script) {
      job.voiceoverWarning = 'Voiceover narration script could not be generated; video saved without audio.';
      if (opts.outroMp4Path) {
        const cRes = await concatMainAndOutroWithoutAudio(opts.mp4Path, opts.outroMp4Path).catch((err) => {
          job.logs.push(`[Outro] Warning: could not append outro (${err instanceof Error ? err.message : 'unknown error'}).`);
          return {} as { mainDurationSec?: number };
        });
        return { mainDurationSec: cRes.mainDurationSec };
      }
      return {};
    }

    job.voiceoverScript = script;
    const engLabel = opts.voiceEngine === 'voice_studio' ? `VoiceStudio (${opts.voiceStudioModel || DEFAULT_VOICE_STUDIO_MODEL})` : opts.voiceEngine || 'auto';
    job.logs.push(`[Voiceover] Synthesizing ${opts.voiceoverLanguage} speech (${engLabel} · ${opts.voiceoverVoice} · ${normSpeed}x)...`);
    const lessonTtsRes = await synthesizeVoiceoverWav({
      script,
      voiceName: opts.voiceoverVoice,
      voiceoverLanguage: opts.voiceoverLanguage,
      voiceSpeed: normSpeed,
      voiceLimitPolicy: job.voiceLimitPolicy ?? DEFAULT_VOICE_LIMIT_POLICY,
      apiKeyEnvName: job.apiKeyEnvName,
      voiceEngine: opts.voiceEngine,
      voiceStudioUrl: opts.voiceStudioUrl,
      voiceStudioModel: opts.voiceStudioModel,
      voiceStudioVoice: opts.voiceStudioVoice,
      ttsNumberMode: normalizeTtsNumberMode(opts.ttsNumberMode),
    });
    if (lessonTtsRes.usedFallback && lessonTtsRes.warning) {
      job.voiceoverWarning = lessonTtsRes.warning;
      job.logs.push(`[Voiceover] ${lessonTtsRes.warning}`);
    }

    let outroWav: Buffer | undefined;
    if (opts.includeBrandingOutro && opts.narrateBrandingOutro !== false && opts.outroMp4Path) {
      outroWav = await getOrSynthesizeOutroWav(
        opts.voiceoverLanguage,
        opts.voiceoverVoice,
        normSpeed,
        (msg) => {
          job.logs.push(msg);
        },
        {
          voiceEngine: opts.voiceEngine,
          voiceStudioUrl: opts.voiceStudioUrl,
          voiceStudioModel: opts.voiceStudioModel,
          voiceStudioVoice: opts.voiceStudioVoice,
          voiceLimitPolicy: job.voiceLimitPolicy ?? DEFAULT_VOICE_LIMIT_POLICY,
          apiKeyEnvName: job.apiKeyEnvName,
        }
      );
    }

    job.statusLabel = 'Syncing voiceover with scenes';
    const muxRes = await muxSyncedLessonAndOutro({
      mp4Path: opts.mp4Path,
      outroMp4Path: opts.outroMp4Path,
      lessonWav: lessonTtsRes.wavBuffer,
      outroWav,
      onLog: (line) => {
        job.logs.push(line);
        if (job.logs.length > 250) job.logs.shift();
      },
    });

    if (muxRes.success) {
      const lessonIsSilent =
        Boolean(lessonTtsRes.isSilentFallback) || isWavBufferSilent(lessonTtsRes.wavBuffer);
      job.hasVoiceover = !lessonIsSilent;
      if (lessonIsSilent && !job.voiceoverWarning) {
        job.voiceoverWarning =
          lessonTtsRes.warning ||
          'Voiceover audio services are offline or out of quota; rendered video with silent timing track.';
      }
      job.voiceoverVoice = opts.voiceoverVoice;
      job.voiceoverLanguage = opts.voiceoverLanguage;
      job.voiceoverSpeed = normSpeed;
      return { mainDurationSec: opts.outroMp4Path ? muxRes.mainDurationSec : undefined };
    } else {
      job.voiceoverWarning = muxRes.error || 'Voiceover audio could not be mixed into the video.';
      job.logs.push(`[Voiceover] Mux warning: ${job.voiceoverWarning}`);
      if (opts.outroMp4Path) {
        const cRes = await concatMainAndOutroWithoutAudio(opts.mp4Path, opts.outroMp4Path).catch((err) => {
          job.logs.push(`[Outro] Warning: could not append outro (${err instanceof Error ? err.message : 'unknown error'}).`);
          return {} as { mainDurationSec?: number };
        });
        return { mainDurationSec: cRes.mainDurationSec };
      }
      return {};
    }
  } catch (err: unknown) {
    if (isVoiceQuotaPausedError(err)) {
      throw err;
    }
    const msg = err instanceof Error ? err.message : 'AI voiceover generation failed.';
    job.voiceoverWarning = `Video rendered cleanly, but AI voiceover could not be attached: ${msg}`;
    job.logs.push(`[Voiceover] Warning: ${msg}`);
    if (opts.outroMp4Path) {
      const cRes = await concatMainAndOutroWithoutAudio(opts.mp4Path, opts.outroMp4Path).catch((err2) => {
        job.logs.push(`[Outro] Warning: could not append outro (${err2 instanceof Error ? err2.message : 'unknown error'}).`);
        return {} as { mainDurationSec?: number };
      });
      return { mainDurationSec: cRes.mainDurationSec };
    }
    return {};
  }
}

async function executeWithAutoFix(
  job: RenderJobState,
  opts: {
    originalPrompt: string;
    initialCode: string;
    initialSceneName: string;
    resolution: VideoResolution;
    fps?: number;
    fastPreview?: boolean;
    orientation: '16:9' | '9:16';
    backgroundColor: 'dark' | 'white';
    colorPalette?: PdfPaletteId;
    textScale?: number;
    objectScale?: number;
    filenameBase: string;
    mode: 'text' | 'python';
    classLevel: string;
    subject: string;
    topic?: string;
    includeBrandingOutro: boolean;
    narrateBrandingOutro?: boolean;
    voiceoverEnabled: boolean;
    voiceoverVoice: VoiceoverVoice;
    voiceoverLanguage: VoiceoverLanguage;
    voiceoverSpeed?: number;
    voiceoverScript?: string;
    voiceEngine?: VoiceEngineId;
    voiceStudioUrl?: string;
    voiceStudioModel?: string;
    voiceStudioVoice?: string;
    ttsNumberMode?: TtsNumberMode;
    voiceLimitPolicy?: VoiceLimitPolicy;
    apiKeyEnvName?: string;
    watermark?: WatermarkSettings;
    language?: string;
    targetDurationSec?: number;
    previousCode?: string;
    ongoingPlan?: OngoingPlanContext;
    preciseSync?: boolean;
    libraryItemId?: string;
    libraryName?: string;
    librarySeries?: string;
    libraryPartNo?: number | null;
    libraryPartOf?: number | null;
  }
) {
  let code = sanitizeGeneratedManimCode(opts.initialCode);
  let sceneName = opts.initialSceneName;
  const maxAttempts = 2;
  let cachedPlan: PreparedSegmentedVoiceoverPlan | null = null;
  let abortedTtsError: string | undefined;

  await ensureLibraryVersionForJob(job, {
    code,
    label: 'render',
    note: `Render started (${opts.resolution})`,
    sceneName,
    title: opts.libraryName || job.topicIdentified || opts.topic || opts.originalPrompt.slice(0, 72),
    orientation: opts.orientation,
    classLevel: opts.classLevel,
    subject: opts.subject,
    topic: opts.topic,
    language: opts.voiceoverLanguage,
    source: 'ai-generated',
    libraryItemId: opts.libraryItemId,
    libraryName: opts.libraryName,
    librarySeries: opts.librarySeries,
    libraryPartNo: opts.libraryPartNo,
    libraryPartOf: opts.libraryPartOf,
    voiceSettings: {
      voiceoverEnabled: opts.voiceoverEnabled,
      voiceoverLanguage: opts.voiceoverLanguage,
      voiceoverVoice: opts.voiceoverVoice,
      voiceoverSpeed: normalizeVoiceSpeed(opts.voiceoverSpeed),
      ttsNumberMode: opts.ttsNumberMode,
      voiceEngine: opts.voiceEngine,
      voiceStudioModel: opts.voiceStudioModel,
      voiceStudioVoice: opts.voiceStudioVoice,
      preciseSync: opts.preciseSync,
      includeBrandingOutro: opts.includeBrandingOutro,
      colorPalette: opts.colorPalette,
      watermark: opts.watermark,
      prompt: opts.originalPrompt,
    },
  });
  let recordedRenderCode = code;

  // Step 0: Fast pre-render deterministic repair + dry-run verification BEFORE Voiceover TTS or full rendering
  job.attempt = 1;
  job.status = 'checking_code';
  job.statusLabel = 'Checking & verifying code';
  job.progress = { stage: 'Checking code', current: 0, total: 1, percent: 8 };

  const preRepair = await repairPythonCodeIteratively(code, undefined, {
    previousCode: opts.previousCode,
    sceneName,
  });
  if (preRepair.code !== code) {
    code = sanitizeGeneratedManimCode(preRepair.code);
    job.pythonCode = code;
    if (preRepair.fixesApplied.length > 0) {
      pushJobLog(job, `[Pre-Check] ${preRepair.fixesApplied.join('; ')}`);
    }
  }
  let preInspect = preRepair.inspection;
  job.astWarnings = preInspect.astWarnings;
  if (preInspect.scenes.length > 0 && !preInspect.scenes.includes(sceneName)) {
    sceneName = preInspect.scenes[0];
    job.sceneClassName = sceneName;
  }

  // Fix any static syntax / missing-scene / undefined-symbol issue once before dry-run
  if (!preInspect.validSyntax || preInspect.scenes.length === 0 || (preInspect.undefinedNames && preInspect.undefinedNames.length > 0)) {
    const staticReason = !preInspect.validSyntax
      ? `SyntaxError: ${preInspect.syntaxError}`
      : preInspect.scenes.length === 0
        ? 'No Manim Scene subclass found in script.'
        : `NameError: undefined Manim symbol(s): ${preInspect.undefinedNames!.join(', ')}. Replace any non-existent animations (like SlideIn/ZoomIn/ShowCreation) with valid Manim CE v0.22 equivalents (FadeIn(..., shift=...), GrowFromCenter, Create).`;
    job.logs.push(`[Pre-Check] ${staticReason.split('\n')[0]}. Fixing before render...`);
    job.statusLabel = 'Editing code before render';
    const fixed = await fixGeneratedManimCode({
      originalPrompt: opts.originalPrompt,
      pythonCode: code,
      manimError: staticReason,
      orientation: opts.orientation,
      backgroundColor: opts.backgroundColor,
      previousCode: opts.previousCode,
      ongoingPlan: opts.ongoingPlan,
    });
    const postStatic = await repairPythonCodeIteratively(sanitizeGeneratedManimCode(fixed.pythonCode), undefined, {
      previousCode: opts.previousCode,
      sceneName: fixed.sceneClassName || sceneName,
    });
    code = sanitizeGeneratedManimCode(postStatic.code);
    sceneName = postStatic.inspection.scenes.includes(fixed.sceneClassName)
      ? fixed.sceneClassName
      : postStatic.inspection.scenes[0] || fixed.sceneClassName || sceneName;
    job.pythonCode = code;
    job.sceneClassName = sceneName;
    preInspect = postStatic.inspection;
  }

  // Fast ~2s Manim --dry_run catches runtime/LaTeX errors early BEFORE slow TTS or full MP4 render
  if (preInspect.validSyntax && preInspect.scenes.length > 0) {
    job.statusLabel = 'Verifying scene before render';
    const dryRes = await dryRunManimScene({
      code,
      sceneName,
      orientation: opts.orientation,
      colorPalette: opts.colorPalette,
      textScale: opts.textScale,
      objectScale: opts.objectScale,
    });
    if (!dryRes.success && dryRes.error) {
      job.logs.push(`[Fast Verify] Caught runtime issue in ${(dryRes.durationMs / 1000).toFixed(1)}s: ${dryRes.error.split('\n')[0]}`);
      // Try 0ms deterministic fix first
      const ruleTry = repairPythonCodeFromError(code, dryRes.error, {
        previousCode: opts.previousCode,
        sceneName,
      });
      let needsAiFix = true;
      if (ruleTry.code !== code) {
        code = sanitizeGeneratedManimCode(ruleTry.code);
        job.pythonCode = code;
        const reDry = await dryRunManimScene({
          code,
          sceneName,
          orientation: opts.orientation,
          colorPalette: opts.colorPalette,
          textScale: opts.textScale,
          objectScale: opts.objectScale,
        });
        if (reDry.success) {
          needsAiFix = false;
          job.logs.push(`[Fast Verify] Fixed instantly before render (${ruleTry.fixesApplied.join('; ') || 'rule patch'}).`);
        }
      }
      if (needsAiFix) {
        job.statusLabel = 'Applying fast code fix before render';
        const fixed = await fixGeneratedManimCode({
          originalPrompt: opts.originalPrompt,
          pythonCode: code,
          manimError: [dryRes.error, dryRes.logs.slice(-1800)].filter(Boolean).join('\n'),
          orientation: opts.orientation,
          backgroundColor: opts.backgroundColor,
          previousCode: opts.previousCode,
          ongoingPlan: opts.ongoingPlan,
        });
        const postFixed = await repairPythonCodeIteratively(sanitizeGeneratedManimCode(fixed.pythonCode), undefined, {
          previousCode: opts.previousCode,
          sceneName: fixed.sceneClassName || sceneName,
        });
        code = sanitizeGeneratedManimCode(postFixed.code);
        sceneName = postFixed.inspection.scenes.includes(fixed.sceneClassName)
          ? fixed.sceneClassName
          : postFixed.inspection.scenes[0] || fixed.sceneClassName || sceneName;
        job.pythonCode = code;
        job.sceneClassName = sceneName;
        if (fixed.fixSummary) job.logs.push(`[Fast Fix] ${fixed.fixSummary}`);
      }
    }
  }

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    job.attempt = attempt;
    job.status = 'checking_code';
    job.statusLabel = attempt === 1 ? 'Checking code' : 'Verifying updated code';

    code = sanitizeGeneratedManimCode(code);
    job.pythonCode = code;

    const sec = validatePythonSecurity(code);
    if (!sec.safe) {
      job.status = 'failed';
      job.statusLabel = 'Failed';
      job.error = sec.reason;
      await recordLibraryRenderFailure(job, job.error);
      return;
    }

    const inspection = await inspectPythonScenes(code);
    if (!inspection.validSyntax) {
      if (attempt < maxAttempts) {
        job.logs.push(`[Code Edit] Syntax check failed: ${inspection.syntaxError}. Fixing...`);
        const fixed = await fixGeneratedManimCode({
          originalPrompt: opts.originalPrompt,
          pythonCode: code,
          manimError: `SyntaxError: ${inspection.syntaxError}`,
          orientation: opts.orientation,
          backgroundColor: opts.backgroundColor,
          previousCode: opts.previousCode,
          ongoingPlan: opts.ongoingPlan,
        });
        code = fixed.pythonCode;
        sceneName = fixed.sceneClassName;
        job.pythonCode = code;
        job.sceneClassName = sceneName;
        continue;
      }
      job.status = 'failed';
      job.statusLabel = 'Failed';
      job.error = `Python syntax error: ${inspection.syntaxError}`;
      await recordLibraryRenderFailure(job, job.error);
      return;
    }

    if (inspection.scenes.length > 0 && !inspection.scenes.includes(sceneName)) {
      sceneName = inspection.scenes[0];
      job.sceneClassName = sceneName;
    }

    if (inspection.scenes.length === 0) {
      if (attempt < maxAttempts) {
        const fixed = await fixGeneratedManimCode({
          originalPrompt: opts.originalPrompt,
          pythonCode: code,
          manimError: 'No Manim Scene subclass found in script.',
          orientation: opts.orientation,
          backgroundColor: opts.backgroundColor,
          previousCode: opts.previousCode,
          ongoingPlan: opts.ongoingPlan,
        });
        code = fixed.pythonCode;
        sceneName = fixed.sceneClassName;
        job.pythonCode = code;
        job.sceneClassName = sceneName;
        continue;
      }
      job.status = 'failed';
      job.statusLabel = 'Failed';
      job.error = 'No Manim Scene class was found in the generated script.';
      await recordLibraryRenderFailure(job, job.error);
      return;
    }

    if (inspection.undefinedNames && inspection.undefinedNames.length > 0 && attempt < maxAttempts) {
      const missing = inspection.undefinedNames.join(', ');
      job.logs.push(`[Code Edit] Fixing undefined Manim symbol(s): ${missing}...`);
      const fixed = await fixGeneratedManimCode({
        originalPrompt: opts.originalPrompt,
        pythonCode: code,
        manimError: `NameError: undefined Manim symbol(s): ${missing}. Replace any non-existent animations (like SlideIn/ZoomIn/ShowCreation) with valid Manim CE v0.22 equivalents (FadeIn(..., shift=...), GrowFromCenter, Create).`,
        orientation: opts.orientation,
        backgroundColor: opts.backgroundColor,
        previousCode: opts.previousCode,
        ongoingPlan: opts.ongoingPlan,
      });
      code = fixed.pythonCode;
      sceneName = fixed.sceneClassName;
      job.pythonCode = code;
      job.sceneClassName = sceneName;
      continue;
    }

    let preparedPlan: PreparedSegmentedVoiceoverPlan | null = null;
    if (opts.voiceoverEnabled && !abortedTtsError) {
      const effectivePolicy = normalizeVoiceLimitPolicy(opts.voiceLimitPolicy ?? job.voiceLimitPolicy);
      job.voiceLimitPolicy = effectivePolicy;
      if (opts.apiKeyEnvName) job.apiKeyEnvName = opts.apiKeyEnvName;
      const prep = await prepareSegmentedVoiceoverPlan(job, {
        code,
        sceneName,
        topic: job.topicIdentified || opts.originalPrompt,
        voiceoverLanguage: opts.voiceoverLanguage,
        voiceoverVoice: opts.voiceoverVoice,
        voiceoverSpeed: opts.voiceoverSpeed,
        voiceEngine: opts.voiceEngine,
        voiceStudioUrl: opts.voiceStudioUrl,
        voiceStudioModel: opts.voiceStudioModel,
        voiceStudioVoice: opts.voiceStudioVoice,
        ttsNumberMode: opts.ttsNumberMode,
        voiceLimitPolicy: effectivePolicy,
        apiKeyEnvName: job.apiKeyEnvName,
        cachedPlan,
        includeBrandingOutro: opts.includeBrandingOutro,
        narrateBrandingOutro: opts.narrateBrandingOutro,
      });
      if (prep.voiceUsed) job.voiceUsed = prep.voiceUsed;
      if (prep.doneSentences !== undefined) job.doneSentences = prep.doneSentences;
      if (prep.totalSentences !== undefined) job.totalSentences = prep.totalSentences;
      if (prep.pausedError) {
        const pe = prep.pausedError;
        const pausePayload: DirectPythonJobPayload = {
          code,
          sceneName,
          resolution: opts.resolution,
          fps: opts.fps,
          fastPreview: opts.fastPreview,
          orientation: opts.orientation,
          mode: opts.mode,
          title: job.topicIdentified || opts.topic || opts.originalPrompt.slice(0, 72),
          prompt: opts.originalPrompt,
          colorPalette: opts.colorPalette,
          textScale: opts.textScale,
          objectScale: opts.objectScale,
          includeBrandingOutro: opts.includeBrandingOutro,
          narrateBrandingOutro: opts.narrateBrandingOutro !== false,
          voiceoverEnabled: true,
          voiceoverVoice: opts.voiceoverVoice,
          voiceoverLanguage: opts.voiceoverLanguage,
          voiceoverSpeed: opts.voiceoverSpeed,
          voiceEngine: opts.voiceEngine,
          voiceStudioUrl: opts.voiceStudioUrl,
          voiceStudioModel: opts.voiceStudioModel,
          voiceStudioVoice: opts.voiceStudioVoice,
          ttsNumberMode: opts.ttsNumberMode,
          voiceLimitPolicy: effectivePolicy,
          apiKeyEnvName: job.apiKeyEnvName,
          watermark: opts.watermark,
          autoCorrect: true,
          previousCode: opts.previousCode,
          ongoingPlan: opts.ongoingPlan,
          preciseSync: opts.preciseSync,
          libraryItemId: job.libraryItemId,
          libraryName: job.libraryItemName,
          librarySeries: job.librarySeries,
          libraryPartNo: job.libraryPartNo,
          libraryPartOf: opts.libraryPartOf,
        };
        job.status = 'voice_paused';
        job.pauseReason = pe.reason;
        job.isDailyQuota = pe.isDailyQuota;
        job.retryAtMs = pe.retryAtMs;
        job.resumeNepalTime = pe.retryAtMs ? formatNepalTime(pe.retryAtMs) : undefined;
        job.doneSentences = prep.doneSentences ?? pe.doneSentences;
        job.totalSentences = prep.totalSentences ?? pe.totalSentences;
        job.pausedBlockIndex = pe.blockIndex;
        job.pausedSentenceIndex = pe.sentenceIndex;
        const reasonShort = pe.isDailyQuota ? 'daily quota reached' : 'rate limit';
        const resumeLabel = job.resumeNepalTime ? ` · resumes about ${job.resumeNepalTime} (Nepal time)` : '';
        job.statusLabel = `Voice ${job.doneSentences} / ${job.totalSentences} sentences · paused: ${reasonShort}${resumeLabel}`;
        pushJobLog(job, `[VoicePause] ${job.statusLabel} (${pe.reason})`);
        await persistVoiceJobState(job, pausePayload, {
          status: 'voice_paused',
          currentStage: 'voice',
          sentenceStatuses: prep.sentenceStatuses,
        });
        scheduleVoiceJobResume(job.jobId, pe.retryAtMs);
        return;
      }
      if (prep.plan) {
        preparedPlan = prep.plan;
        cachedPlan = prep.plan;
      } else if (prep.ttsError) {
        abortedTtsError = prep.ttsError;
        if (effectivePolicy === 'silent') job.silentVoiceLimit = true;
        job.voiceoverWarning = `Video rendered cleanly, but AI voiceover could not be attached: ${prep.ttsError}`;
        job.logs.push(`[Voiceover] Warning: ${prep.ttsError}`);
      }
    }

    if (job.cancelled) {
      job.status = 'cancelled';
      job.statusLabel = 'Cancelled';
      return;
    }

    job.astWarnings = inspection.astWarnings;
    job.status = 'rendering';
    job.statusLabel = attempt === 1 ? 'Rendering' : 'Re-rendering verified fix';
    job.progress = { stage: 'Rendering', current: 0, total: Math.max(1, inspection.playCount || 1), percent: 15 };

    job.totalBlocks = preparedPlan?.segments?.length || job.totalBlocks;
    const result = await executeManimRender({
      externalJobId: job.jobId,
      code,
      sceneName,
      resolution: opts.resolution,
      fps: opts.fps,
      fastPreview: opts.fastPreview,
      orientation: opts.orientation,
      includeBrandingOutro: opts.includeBrandingOutro,
      separateOutro: opts.voiceoverEnabled && opts.includeBrandingOutro && opts.resolution !== '360p',
      backgroundColor: opts.backgroundColor,
      colorPalette: opts.colorPalette,
      textScale: opts.textScale,
      objectScale: opts.objectScale,
      watermark: opts.watermark,
      targetDurationSec: opts.targetDurationSec,
      segmentTimingTargets: preparedPlan?.targets,
      voiceoverDurationsByText: preparedPlan?.durationsByText,
      voiceoverSegmentDurations: preparedPlan?.segmentDurations,
      voiceoverTimingBlocks: preparedPlan?.timingBlocks,
      totalBlocks: job.totalBlocks,
      onQueueState: (state, pos) => {
        if (job.cancelled) return;
        if (state === 'queued') {
          job.status = 'queued';
          job.queuePosition = pos;
          job.statusLabel = pos ? `Queued (#${pos})` : 'Queued for render';
        } else {
          job.status = 'rendering';
          job.queuePosition = undefined;
          job.statusLabel = attempt === 1 ? 'Rendering' : 'Re-rendering verified fix';
        }
      },
      onProgress: (current, total) => {
        if (job.cancelled) return;
        job.mayBeStuck = false;
        job.stallElapsedSec = undefined;
        const pct = total > 0 ? Math.min(92, Math.max(15, Math.round(15 + (current / total) * 75))) : 50;
        job.progress = { stage: 'Rendering', current, total, percent: pct };
        job.statusLabel = `Rendering (${current}/${total})`;
      },
      onSyncBlock: ({ block }) => {
        if (job.cancelled) return;
        job.lastSyncBlock = block;
        job.mayBeStuck = false;
        job.stallElapsedSec = undefined;
        const total = job.totalBlocks || preparedPlan?.segments?.length || 1;
        const pct = total > 0 ? Math.min(92, Math.max(15, Math.round(15 + ((block + 1) / total) * 75))) : 50;
        job.progress = { stage: 'Rendering', current: Math.min(total, block + 1), total, percent: pct };
        job.statusLabel = `Rendering block ${block + 1}${total > 1 ? ` of ${total}` : ''}`;
      },
      onStall: (idleSec) => {
        if (job.cancelled) return;
        job.mayBeStuck = true;
        job.stallElapsedSec = idleSec;
        job.statusLabel = `May be stuck (no output for ${idleSec}s)`;
      },
      onLog: (line) => {
        job.mayBeStuck = false;
        pushJobLog(job, line);
      },
    });
    appendJobRenderLogs(job, attempt, sceneName, result.detailedLogs || result.logs);

    if (result.cancelled || job.cancelled) {
      job.status = 'cancelled';
      job.statusLabel = 'Cancelled';
      job.error = result.error || 'Render cancelled by user.';
      return;
    }

    if (result.success && result.videoUrl && result.mp4Path) {
      let postMuxTimeline = result.segmentTimeline;
      let maxMainDurationSec: number | undefined = result.mainDurationSec;
      try {
        if (opts.voiceoverEnabled && abortedTtsError) {
          if (result.outroMp4Path) {
            const cRes = await concatMainAndOutroWithoutAudio(result.mp4Path, result.outroMp4Path).catch((err) => {
              job.logs.push(`[Outro] Warning: could not append outro (${err instanceof Error ? err.message : 'unknown error'}).`);
              return {} as { mainDurationSec?: number };
            });
            if (cRes.mainDurationSec) maxMainDurationSec = cRes.mainDurationSec;
          }
        } else if (opts.voiceoverEnabled && preparedPlan && preparedPlan.segmentWavs.length > 0) {
          const segAttach = await attachSegmentedVoiceoverIfEnabled(job, {
            mp4Path: result.mp4Path,
            outroMp4Path: result.outroMp4Path,
            plan: preparedPlan,
            segmentTimeline: result.segmentTimeline || [],
            sceneMarks: result.sceneMarks,
            preciseSync: opts.preciseSync,
            code,
            topic: job.topicIdentified || opts.originalPrompt,
            durationSec: result.durationSec,
            includeBrandingOutro: opts.includeBrandingOutro,
            narrateBrandingOutro: opts.narrateBrandingOutro !== false,
            voiceoverVoice: opts.voiceoverVoice,
            voiceoverLanguage: opts.voiceoverLanguage,
            voiceoverSpeed: opts.voiceoverSpeed,
            voiceEngine: opts.voiceEngine,
            voiceStudioUrl: opts.voiceStudioUrl,
            voiceStudioModel: opts.voiceStudioModel,
            voiceStudioVoice: opts.voiceStudioVoice,
          });
          if (segAttach.segmentTimeline && segAttach.segmentTimeline.length > 0) {
            postMuxTimeline = segAttach.segmentTimeline;
          }
          if (segAttach.mainDurationSec) maxMainDurationSec = segAttach.mainDurationSec;
        } else {
          const voAttach = await attachVoiceoverIfEnabled(job, {
            mp4Path: result.mp4Path,
            outroMp4Path: result.outroMp4Path,
            code,
            topic: job.topicIdentified || opts.originalPrompt,
            durationSec: result.durationSec,
            includeBrandingOutro: opts.includeBrandingOutro,
            narrateBrandingOutro: opts.narrateBrandingOutro !== false,
            voiceoverEnabled: opts.voiceoverEnabled,
            voiceoverVoice: opts.voiceoverVoice,
            voiceoverLanguage: opts.voiceoverLanguage,
            voiceoverSpeed: opts.voiceoverSpeed,
            voiceEngine: opts.voiceEngine,
            voiceStudioUrl: opts.voiceStudioUrl,
            voiceStudioModel: opts.voiceStudioModel,
            voiceStudioVoice: opts.voiceStudioVoice,
            existingScript: preparedPlan?.fullScript || opts.voiceoverScript,
          });
          if (voAttach.mainDurationSec) maxMainDurationSec = voAttach.mainDurationSec;
        }
      } catch (attachErr: unknown) {
        if (isVoiceQuotaPausedError(attachErr)) {
          const effectivePolicy = normalizeVoiceLimitPolicy(opts.voiceLimitPolicy ?? job.voiceLimitPolicy);
          const pausePayload: DirectPythonJobPayload = {
            code,
            sceneName,
            resolution: opts.resolution,
            fps: opts.fps,
            fastPreview: opts.fastPreview,
            orientation: opts.orientation,
            mode: opts.mode,
            title: job.topicIdentified || opts.topic || opts.originalPrompt.slice(0, 72),
            prompt: opts.originalPrompt,
            colorPalette: opts.colorPalette,
            textScale: opts.textScale,
            objectScale: opts.objectScale,
            includeBrandingOutro: opts.includeBrandingOutro,
            narrateBrandingOutro: opts.narrateBrandingOutro !== false,
            voiceoverEnabled: true,
            voiceoverVoice: opts.voiceoverVoice,
            voiceoverLanguage: opts.voiceoverLanguage,
            voiceoverSpeed: opts.voiceoverSpeed,
            voiceEngine: opts.voiceEngine,
            voiceStudioUrl: opts.voiceStudioUrl,
            voiceStudioModel: opts.voiceStudioModel,
            voiceStudioVoice: opts.voiceStudioVoice,
            ttsNumberMode: opts.ttsNumberMode,
            voiceLimitPolicy: effectivePolicy,
            apiKeyEnvName: job.apiKeyEnvName,
            watermark: opts.watermark,
            autoCorrect: true,
            previousCode: opts.previousCode,
            ongoingPlan: opts.ongoingPlan,
            preciseSync: opts.preciseSync,
            libraryItemId: job.libraryItemId,
            libraryName: job.libraryItemName,
            librarySeries: job.librarySeries,
            libraryPartNo: job.libraryPartNo,
            libraryPartOf: opts.libraryPartOf,
            skipRenderWithCachedMp4: true,
            cachedMp4Path: result.mp4Path,
            cachedOutroMp4Path: result.outroMp4Path,
            cachedVideoUrl: result.videoUrl,
            cachedDurationSec: result.durationSec,
            cachedMainDurationSec: result.mainDurationSec,
            cachedSegmentTimeline: result.segmentTimeline,
            cachedSceneMarks: result.sceneMarks,
          };
          job.status = 'voice_paused';
          job.pauseReason = attachErr.reason;
          job.isDailyQuota = attachErr.isDailyQuota;
          job.retryAtMs = attachErr.retryAtMs;
          job.resumeNepalTime = attachErr.retryAtMs ? formatNepalTime(attachErr.retryAtMs) : undefined;
          job.doneSentences = attachErr.doneSentences;
          job.totalSentences = attachErr.totalSentences;
          job.pausedBlockIndex = attachErr.blockIndex;
          job.pausedSentenceIndex = attachErr.sentenceIndex;
          const reasonShort = attachErr.isDailyQuota ? 'daily quota reached' : 'rate limit';
          const resumeLabel = job.resumeNepalTime ? ` · resumes about ${job.resumeNepalTime} (Nepal time)` : '';
          job.statusLabel = `Voice ${job.doneSentences} / ${job.totalSentences} sentences · paused: ${reasonShort}${resumeLabel}`;
          pushJobLog(job, `[VoicePause] ${job.statusLabel} (video kept for resume)`);
          await persistVoiceJobState(job, pausePayload, {
            status: 'voice_paused',
            currentStage: 'mux',
            renderedMp4Path: result.mp4Path,
            renderedOutroMp4Path: result.outroMp4Path,
            renderedVideoUrl: result.videoUrl,
            renderedDurationSec: result.durationSec,
            segmentTimeline: result.segmentTimeline,
          });
          scheduleVoiceJobResume(job.jobId, attachErr.retryAtMs);
          return;
        }
        throw attachErr;
      } finally {
        if (result.outroMp4Path && job.status !== 'voice_paused') {
          await fs.rm(result.outroMp4Path, { force: true }).catch(() => {});
        }
      }

      job.status = 'finalising';
      job.statusLabel = 'Applying watermark & finalising video';
      await applyCornerWatermarkToFinalMp4({
        mp4Path: result.mp4Path,
        watermark: opts.watermark,
        maxMainDurationSec,
        onLog: (line) => pushJobLog(job, line),
      }).catch((wmErr) => {
        pushJobLog(job, `[Watermark] Warning: ${wmErr instanceof Error ? wmErr.message : 'could not apply watermark'}`);
      });
      const sceneSegments = await buildSceneSegmentsForJob({
        code,
        sceneName,
        segmentTimeline: postMuxTimeline,
        narrations: preparedPlan?.narrationsByIndex,
        targets: preparedPlan?.targets,
        fallbackVoiceoverScript: job.voiceoverScript || preparedPlan?.fullScript,
      }).catch(() => undefined);
      const effectiveFps = getResolutionSpec(opts.resolution, opts.orientation, opts.fps).fps;
      job.sceneSegments = sceneSegments;
      job.resolution = opts.resolution;
      job.fps = effectiveFps;

      const filename = resolveJobDownloadFilename(job, opts.filenameBase, opts.resolution, effectiveFps);
      job.videoUrl = result.videoUrl;
      job.filename = filename;

      if (job.libraryItemId && code !== recordedRenderCode) {
        try {
          const updatedVer = await addCodeVersion(job.libraryItemId, {
            code,
            label: 'render',
            note: 'Auto-corrected & rendered',
            sceneClassName: sceneName,
            maskSecrets: true,
          });
          job.libraryVersionId = updatedVer.version.versionId;
          recordedRenderCode = code;
        } catch {
          // Non-fatal
        }
      }

      if (job.notebookPlan) {
        const staticCheck = await evaluateScriptStudioReady(code, sceneName).catch(() => undefined);
        const reVerified = verifyAndFilterNotebookPlan(job.notebookPlan, {
          language: opts.voiceoverLanguage || 'Nepali',
          ...(staticCheck || {}),
        });
        job.notebookPlan = reVerified.verifiedPlan;
        job.detailReport = reVerified.report;
      }

      const builtEditor = await buildEditorAssetsAndStateForProject({
        projectId: result.jobId,
        mainMp4Path: result.mp4Path,
        orientation: opts.orientation,
        fps: effectiveFps,
        segmentTimeline: postMuxTimeline,
        sceneSegments,
        sceneMarks: result.sceneMarks,
        stageWavs: preparedPlan?.segmentWavs.map((sw, idx) => ({
          index: sw.index,
          wavBuffer: sw.wavBuffer,
          narration: preparedPlan?.narrationsByIndex?.[sw.index] || sceneSegments?.[idx]?.narration,
        })),
        sentenceWavsByBlock: preparedPlan?.sentenceWavsByBlock,
        voiceName: job.voiceoverVoice,
        voiceLanguage: job.voiceoverLanguage,
        voiceSpeed: job.voiceoverSpeed,
        ttsNumberMode: opts.ttsNumberMode,
        maxMainDurationSec,
      }).catch(() => undefined);

      const record: RenderProjectRecord = {
        id: result.jobId,
        title: job.topicIdentified || opts.originalPrompt.slice(0, 72),
        mode: opts.mode,
        prompt: opts.originalPrompt,
        classLevel: opts.classLevel,
        subject: opts.subject,
        topic: opts.topic,
        sceneClassName: sceneName,
        pythonCode: code,
        videoUrl: result.videoUrl,
        filename,
        orientation: opts.orientation,
        resolution: opts.resolution,
        fps: effectiveFps,
        hasVoiceover: job.hasVoiceover,
        voiceoverVoice: job.voiceoverVoice,
        voiceoverLanguage: job.voiceoverLanguage,
        voiceoverSpeed: job.voiceoverSpeed,
        voiceoverSpeedVersion: 2,
        voiceoverScript: job.voiceoverScript,
        voiceEngine: job.voiceEngine,
        voiceStudioModel: job.voiceStudioModel,
        voiceStudioVoice: job.voiceStudioVoice,
        ttsNumberMode: opts.ttsNumberMode,
        sceneSegments,
        includeBrandingOutro: opts.includeBrandingOutro,
        colorPalette: opts.colorPalette,
        textScale: opts.textScale,
        objectScale: opts.objectScale,
        watermark: opts.watermark,
        detailLevel: job.detailLevel,
        notebookPlan: job.notebookPlan,
        detailReport: job.detailReport,
        teacherNotes: job.teacherNotes,
        ...(job.libraryItemId ? { libraryItemId: job.libraryItemId } : {}),
        ...(job.libraryVersionId ? { libraryVersionId: job.libraryVersionId } : {}),
        ...(job.libraryItemName ? { libraryItemName: job.libraryItemName } : {}),
        ...(builtEditor ? { timingUrl: builtEditor.timingUrl, editor: builtEditor.editor } : {}),
        createdAt: new Date().toISOString(),
      };
      await saveProject(record);

      await recordLibraryRenderSuccess(job, {
        videoUrl: result.videoUrl,
        filename,
        timingUrl: builtEditor?.timingUrl,
        timingData: builtEditor?.timing,
        durationSec: result.durationSec,
        sceneClassName: sceneName,
      });

      job.status = 'completed';
      job.statusLabel = 'Completed';
      return;
    }

    // Attempt self-healing correction on AI-generated code
    if (attempt < maxAttempts) {
      job.logs.push(`[Attempt ${attempt}] Render error detected. Analysing and correcting Manim code...`);
      const fixed = await fixGeneratedManimCode({
        originalPrompt: opts.originalPrompt,
        pythonCode: code,
        manimError: [result.error, result.logs.slice(-2200)].filter(Boolean).join('\n'),
        orientation: opts.orientation,
        backgroundColor: opts.backgroundColor,
        previousCode: opts.previousCode,
        ongoingPlan: opts.ongoingPlan,
      });
      code = fixed.pythonCode;
      sceneName = fixed.sceneClassName;
      job.pythonCode = code;
      job.sceneClassName = sceneName;
    } else {
      job.status = 'failed';
      job.statusLabel = 'Failed';
      job.error = result.error || 'Manim failed to render this animation after automatic correction attempts.';
      await recordLibraryRenderFailure(job, [job.error, result.logs.slice(-1800)].filter(Boolean).join('\n'));
    }
  }
}

const voiceJobTimers = new Map<string, NodeJS.Timeout>();
const voiceJobPayloads = new Map<string, DirectPythonJobPayload>();

interface DirectPythonJobPayload {
  code: string;
  sceneName: string;
  resolution: VideoResolution;
  fps?: number;
  fastPreview?: boolean;
  orientation: '16:9' | '9:16';
  mode: 'text' | 'python';
  title?: string;
  prompt?: string;
  colorPalette?: PdfPaletteId;
  textScale?: number;
  objectScale?: number;
  includeBrandingOutro: boolean;
  narrateBrandingOutro?: boolean;
  voiceoverEnabled: boolean;
  voiceoverVoice: VoiceoverVoice;
  voiceoverLanguage: VoiceoverLanguage;
  voiceoverSpeed?: number;
  voiceEngine?: VoiceEngineId;
  voiceStudioUrl?: string;
  voiceStudioModel?: string;
  voiceStudioVoice?: string;
  ttsNumberMode?: TtsNumberMode;
  voiceLimitPolicy?: VoiceLimitPolicy;
  voiceRequestMode?: VoiceRequestMode;
  dailyVoiceLimit?: number;
  apiKeyEnvName?: string;
  seriesKey?: string;
  watermark?: WatermarkSettings;
  autoCorrect: boolean;
  previousCode?: string;
  ongoingPlan?: OngoingPlanContext;
  customNarrations?: Record<number, string>;
  sceneSpeeds?: Record<number, number>;
  sceneMuted?: Record<number, boolean>;
  skipProjectSave?: boolean;
  preciseSync?: boolean;
  aiProvider?: AiCodeProvider;
  arenaModel?: string;
  libraryItemId?: string;
  libraryName?: string;
  librarySeries?: string;
  libraryPartNo?: number | null;
  libraryPartOf?: number | null;
  librarySource?: CodeSourceType;
  renderAsSlides?: boolean;
  skipRenderWithCachedMp4?: boolean;
  cachedMp4Path?: string;
  cachedOutroMp4Path?: string;
  cachedVideoUrl?: string;
  cachedFilename?: string;
  cachedDurationSec?: number;
  cachedMainDurationSec?: number;
  cachedSegmentTimeline?: ManimRenderedSegment[];
  cachedSlideEvents?: Array<{
    index: number;
    startSec: number;
    endSec: number;
    segmentIndex?: number;
    title?: string;
    notes?: string;
    narration?: string;
    loop?: boolean;
    autoNext?: boolean;
    playbackRate?: number;
  }>;
  cachedSceneMarks?: ManimSceneMark[];
}

function clearVoiceJobTimer(jobId: string): void {
  const existing = voiceJobTimers.get(jobId);
  if (existing) {
    clearTimeout(existing);
    voiceJobTimers.delete(jobId);
  }
}

function scheduleVoiceJobResume(jobId: string, retryAtMs?: number): void {
  clearVoiceJobTimer(jobId);
  if (!retryAtMs || !Number.isFinite(retryAtMs)) return;
  const delayMs = Math.max(5_000, Math.min(24 * 60 * 60 * 1000, retryAtMs - Date.now() + 2_000));
  const timer = setTimeout(() => {
    voiceJobTimers.delete(jobId);
    void resumeVoiceJob(jobId).catch((err) => {
      console.warn(`[VoicePause] Auto-resume failed for ${jobId}:`, err instanceof Error ? err.message : err);
    });
  }, delayMs);
  timer.unref?.();
  voiceJobTimers.set(jobId, timer);
}

async function persistVoiceJobState(
  job: RenderJobState,
  payload: DirectPythonJobPayload,
  extra: {
    status: PersistedVoiceJobRecord['status'];
    currentStage: PersistedVoiceJobRecord['currentStage'];
    sentenceStatuses?: PersistedSentenceStatus[];
    renderedMp4Path?: string;
    renderedOutroMp4Path?: string;
    renderedVideoUrl?: string;
    renderedFilename?: string;
    renderedDurationSec?: number;
    segmentTimeline?: ManimRenderedSegment[];
    slideEvents?: PersistedVoiceJobRecord['slideEvents'];
  }
): Promise<void> {
  const effectivePolicy = normalizeVoiceLimitPolicy(payload.voiceLimitPolicy ?? job.voiceLimitPolicy);
  const rec: PersistedVoiceJobRecord = {
    jobId: job.jobId,
    mode: payload.mode,
    status: extra.status,
    title: payload.title || job.libraryItemName || payload.sceneName,
    sceneName: job.sceneClassName || payload.sceneName || '',
    codeHash: '',
    pythonCode: payload.code,
    resolution: payload.resolution,
    fps: payload.fps,
    fastPreview: payload.fastPreview,
    orientation: payload.orientation,
    colorPalette: payload.colorPalette,
    textScale: payload.textScale,
    objectScale: payload.objectScale,
    watermark: payload.watermark,
    includeBrandingOutro: payload.includeBrandingOutro,
    narrateBrandingOutro: payload.narrateBrandingOutro,
    voiceoverEnabled: payload.voiceoverEnabled,
    voiceoverVoice: payload.voiceoverVoice,
    voiceoverLanguage: payload.voiceoverLanguage,
    voiceoverSpeed: normalizeVoiceSpeed(payload.voiceoverSpeed),
    voiceEngine: payload.voiceEngine,
    voiceStudioUrl: payload.voiceStudioUrl,
    voiceStudioModel: payload.voiceStudioModel,
    voiceStudioVoice: payload.voiceStudioVoice,
    ttsNumberMode: payload.ttsNumberMode,
    voiceLimitPolicy: effectivePolicy,
    voiceRequestMode: normalizeVoiceRequestMode(payload.voiceRequestMode ?? job.voiceRequestMode),
    dailyVoiceLimit: normalizeDailyVoiceRequestLimit(payload.dailyVoiceLimit ?? job.dailyVoiceLimit),
    // Security: store env var NAME only, never the key value.
    apiKeyEnvName: payload.apiKeyEnvName || job.apiKeyEnvName,
    renderAsSlides: payload.renderAsSlides,
    preciseSync: payload.preciseSync,
    seriesKey: payload.seriesKey || job.seriesKey,
    libraryItemId: payload.libraryItemId || job.libraryItemId,
    libraryName: payload.libraryName || job.libraryItemName,
    librarySeries: payload.librarySeries || job.librarySeries,
    libraryPartNo: payload.libraryPartNo ?? job.libraryPartNo ?? null,
    libraryPartOf: payload.libraryPartOf ?? null,
    currentStage: extra.currentStage,
    doneSentences: job.doneSentences ?? 0,
    totalSentences: job.totalSentences ?? 0,
    blocksTotal: job.blocksTotal,
    blocksDone: job.blocksDone,
    completedBlockIndices: job.completedBlockIndices,
    blockCacheKeys: job.blockCacheKeys,
    blockIndex: job.pausedBlockIndex,
    sentenceIndex: job.pausedSentenceIndex,
    sentenceStatuses: extra.sentenceStatuses || [],
    voiceUsed: job.voiceUsed,
    voiceStatusLabel: job.voiceStatusLabel,
    pauseReason: job.pauseReason,
    isDailyQuota: job.isDailyQuota,
    retryAtMs: job.retryAtMs,
    renderedMp4Path: extra.renderedMp4Path ?? payload.cachedMp4Path,
    renderedOutroMp4Path: extra.renderedOutroMp4Path ?? payload.cachedOutroMp4Path,
    renderedVideoUrl: extra.renderedVideoUrl ?? payload.cachedVideoUrl ?? job.videoUrl,
    renderedFilename: extra.renderedFilename ?? payload.cachedFilename ?? job.filename,
    renderedDurationSec: extra.renderedDurationSec ?? payload.cachedDurationSec,
    segmentTimeline: extra.segmentTimeline ?? payload.cachedSegmentTimeline,
    slideEvents: extra.slideEvents ?? payload.cachedSlideEvents,
    createdAt: job.createdAt,
    updatedAt: Date.now(),
  };
  await savePersistedVoiceJob(rec).catch((err) => {
    console.warn(`[VoicePause] Failed to persist job ${job.jobId}:`, err instanceof Error ? err.message : err);
  });
}

function findBlockingSeriesJob(job: RenderJobState, seriesKey?: string, partNo?: number | null): RenderJobState | null {
  if (!seriesKey) return null;
  for (const other of jobs.values()) {
    if (other.jobId === job.jobId) continue;
    if (other.seriesKey !== seriesKey) continue;
    if (other.status !== 'voice_paused') continue;
    if (other.waitingOnJobId) continue; // only block on the root paused part
    if (
      typeof partNo === 'number' &&
      typeof other.libraryPartNo === 'number' &&
      other.libraryPartNo < partNo
    ) {
      return other;
    }
    if (partNo == null && other.createdAt < job.createdAt) {
      return other;
    }
  }
  return null;
}

function resumeWaitingSeriesJobs(completedJob: RenderJobState): void {
  const sKey = completedJob.seriesKey;
  if (!sKey) return;
  const waiting = Array.from(jobs.values())
    .filter(
      (other) =>
        other.jobId !== completedJob.jobId &&
        other.status === 'voice_paused' &&
        (other.waitingOnJobId === completedJob.jobId || other.seriesKey === sKey)
    )
    .sort((a, b) => (a.libraryPartNo ?? 9999) - (b.libraryPartNo ?? 9999) || a.createdAt - b.createdAt);
  const next = waiting[0];
  if (next) {
    next.waitingOnJobId = undefined;
    void resumeVoiceJob(next.jobId).catch(() => {});
  }
}

async function hydrateJobFromPersisted(rec: PersistedVoiceJobRecord): Promise<{ job: RenderJobState; payload: DirectPythonJobPayload }> {
  let job = jobs.get(rec.jobId);
  if (!job) {
    job = {
      jobId: rec.jobId,
      mode: rec.mode,
      status: rec.status === 'running-voice' ? 'voice_paused' : rec.status,
      statusLabel:
        rec.status === 'voice_paused'
          ? `Voice ${rec.doneSentences} / ${rec.totalSentences} sentences · paused`
          : rec.status,
      logs: [],
      attempt: 1,
      cancelled: rec.status === 'cancelled',
      sceneClassName: rec.sceneName,
      pythonCode: rec.pythonCode,
      orientation: rec.orientation,
      resolution: rec.resolution,
      fps: rec.fps,
      fastPreview: rec.fastPreview,
      includeBrandingOutro: rec.includeBrandingOutro,
      voiceoverVoice: rec.voiceoverVoice as VoiceoverVoice,
      voiceoverLanguage: rec.voiceoverLanguage,
      voiceoverSpeed: rec.voiceoverSpeed,
      voiceEngine: rec.voiceEngine,
      voiceStudioUrl: rec.voiceStudioUrl,
      voiceStudioModel: rec.voiceStudioModel,
      voiceStudioVoice: rec.voiceStudioVoice,
      ttsNumberMode: rec.ttsNumberMode,
      voiceLimitPolicy: rec.voiceLimitPolicy,
      voiceRequestMode: normalizeVoiceRequestMode(rec.voiceRequestMode),
      dailyVoiceLimit: normalizeDailyVoiceRequestLimit(rec.dailyVoiceLimit),
      apiKeyEnvName: rec.apiKeyEnvName,
      voiceUsed: rec.voiceUsed,
      voiceStatusLabel: rec.voiceStatusLabel,
      blocksTotal: rec.blocksTotal,
      blocksDone: rec.blocksDone,
      completedBlockIndices: rec.completedBlockIndices,
      blockCacheKeys: rec.blockCacheKeys,
      pauseReason: rec.pauseReason,
      isDailyQuota: rec.isDailyQuota,
      retryAtMs: rec.retryAtMs,
      resumeNepalTime: rec.retryAtMs ? formatNepalTime(rec.retryAtMs) : undefined,
      doneSentences: rec.doneSentences,
      totalSentences: rec.totalSentences,
      pausedBlockIndex: rec.blockIndex,
      pausedSentenceIndex: rec.sentenceIndex,
      seriesKey: rec.seriesKey,
      libraryItemId: rec.libraryItemId,
      libraryItemName: rec.libraryName,
      librarySeries: rec.librarySeries,
      libraryPartNo: rec.libraryPartNo,
      isSlideDeck: Boolean(rec.renderAsSlides),
      createdAt: rec.createdAt,
    };
    jobs.set(job.jobId, job);
  }

  let hasCachedMp4 = false;
  if (rec.renderedMp4Path) {
    try {
      const st = await fs.stat(rec.renderedMp4Path);
      hasCachedMp4 = st.size > 0;
    } catch {
      hasCachedMp4 = false;
    }
  }

  const payload: DirectPythonJobPayload = {
    code: rec.pythonCode,
    sceneName: rec.sceneName,
    resolution: rec.resolution,
    fps: rec.fps,
    fastPreview: rec.fastPreview,
    orientation: rec.orientation,
    mode: rec.mode,
    title: rec.title,
    colorPalette: rec.colorPalette,
    textScale: rec.textScale,
    objectScale: rec.objectScale,
    includeBrandingOutro: rec.includeBrandingOutro,
    narrateBrandingOutro: rec.narrateBrandingOutro,
    voiceoverEnabled: rec.voiceoverEnabled,
    voiceoverVoice: rec.voiceoverVoice as VoiceoverVoice,
    voiceoverLanguage: rec.voiceoverLanguage,
    voiceoverSpeed: rec.voiceoverSpeed,
    voiceEngine: rec.voiceEngine,
    voiceStudioUrl: rec.voiceStudioUrl,
    voiceStudioModel: rec.voiceStudioModel,
    voiceStudioVoice: rec.voiceStudioVoice,
    ttsNumberMode: rec.ttsNumberMode,
    voiceLimitPolicy: rec.voiceLimitPolicy,
    voiceRequestMode: normalizeVoiceRequestMode(rec.voiceRequestMode),
    dailyVoiceLimit: normalizeDailyVoiceRequestLimit(rec.dailyVoiceLimit),
    apiKeyEnvName: rec.apiKeyEnvName,
    seriesKey: rec.seriesKey,
    watermark: rec.watermark,
    autoCorrect: false,
    preciseSync: rec.preciseSync,
    libraryItemId: rec.libraryItemId,
    libraryName: rec.libraryName,
    librarySeries: rec.librarySeries,
    libraryPartNo: rec.libraryPartNo,
    libraryPartOf: rec.libraryPartOf,
    renderAsSlides: rec.renderAsSlides,
    skipRenderWithCachedMp4: hasCachedMp4,
    cachedMp4Path: hasCachedMp4 ? rec.renderedMp4Path : undefined,
    cachedOutroMp4Path: rec.renderedOutroMp4Path,
    cachedVideoUrl: rec.renderedVideoUrl,
    cachedFilename: rec.renderedFilename,
    cachedDurationSec: rec.renderedDurationSec,
    cachedSegmentTimeline: rec.segmentTimeline,
    cachedSlideEvents: rec.slideEvents,
  };
  voiceJobPayloads.set(job.jobId, payload);
  return { job, payload };
}

async function resumeVoiceJob(
  jobId: string,
  overrides?: {
    voiceLimitPolicy?: VoiceLimitPolicy;
    apiKeyEnvName?: string;
    clearQuota?: boolean;
  }
): Promise<{ ok: boolean; error?: string; job?: RenderJobState }> {
  clearVoiceJobTimer(jobId);
  let job = jobs.get(jobId);
  let payload = voiceJobPayloads.get(jobId);

  if (!job || !payload) {
    const rec = await loadPersistedVoiceJob(jobId);
    if (!rec) return { ok: false, error: 'Persisted voice job not found.' };
    if (rec.status === 'cancelled') return { ok: false, error: 'Job was cancelled.' };
    if (rec.status === 'completed') return { ok: false, error: 'Job is already completed.' };
    const hydrated = await hydrateJobFromPersisted(rec);
    job = hydrated.job;
    payload = hydrated.payload;
  }

  if (job.cancelled || job.status === 'cancelled') {
    return { ok: false, error: 'Job was cancelled.' };
  }
  if (job.status === 'completed') {
    return { ok: true, job };
  }

  if (overrides?.clearQuota) {
    clearVoiceQuotaCache();
  }
  if (overrides?.voiceLimitPolicy) {
    const nextPolicy = normalizeVoiceLimitPolicy(overrides.voiceLimitPolicy);
    payload.voiceLimitPolicy = nextPolicy;
    job.voiceLimitPolicy = nextPolicy;
  }
  if (overrides?.apiKeyEnvName !== undefined) {
    const cleanedKeyEnv = String(overrides.apiKeyEnvName || '').trim();
    const allowed = listConfiguredGeminiKeyEnvNames();
    if (cleanedKeyEnv && !allowed.includes(cleanedKeyEnv)) {
      return { ok: false, error: `Unknown configured key slot: ${cleanedKeyEnv}` };
    }
    payload.apiKeyEnvName = cleanedKeyEnv || undefined;
    job.apiKeyEnvName = cleanedKeyEnv || undefined;
  }

  // Reuse cached rendered MP4 if present so resume never re-renders finished scenes.
  if (payload.cachedMp4Path) {
    try {
      const st = await fs.stat(payload.cachedMp4Path);
      if (st.size > 0) payload.skipRenderWithCachedMp4 = true;
    } catch {
      payload.skipRenderWithCachedMp4 = false;
    }
  }

  job.cancelled = false;
  job.pauseReason = undefined;
  job.waitingOnJobId = undefined;
  job.retryAtMs = undefined;
  job.resumeNepalTime = undefined;
  job.status = 'checking_code';
  job.statusLabel = 'Resuming voiceover from saved progress';
  pushJobLog(job, `[VoicePause] Resuming job ${job.jobId} (policy=${payload.voiceLimitPolicy || DEFAULT_VOICE_LIMIT_POLICY}, key=${payload.apiKeyEnvName || 'default'}).`);

  void runDirectPythonJob(job, payload);
  return { ok: true, job };
}

async function restorePersistedVoiceJobsOnStartup(): Promise<void> {
  try {
    const all = await loadAllPersistedVoiceJobs();
    let restored = 0;
    for (const rec of all) {
      if (rec.status !== 'voice_paused' && rec.status !== 'running-voice') continue;
      const { job, payload } = await hydrateJobFromPersisted(rec);
      restored++;
      if (rec.retryAtMs && rec.retryAtMs <= Date.now()) {
        // Past resume time — arm short resume trigger so server settles first.
        scheduleVoiceJobResume(job.jobId, Date.now() + 8_000);
      } else if (rec.retryAtMs) {
        scheduleVoiceJobResume(job.jobId, rec.retryAtMs);
      } else {
        await persistVoiceJobState(job, payload, {
          status: 'voice_paused',
          currentStage: rec.currentStage,
          sentenceStatuses: rec.sentenceStatuses,
        });
      }
    }
    if (restored > 0) {
      console.log(`[VoicePause] Restored ${restored} paused voice job(s) from disk.`);
    }
  } catch (err) {
    console.warn('[VoicePause] Startup recovery warning:', err instanceof Error ? err.message : err);
  }
}

async function runDirectPythonJob(
  job: RenderJobState,
  payload: DirectPythonJobPayload
) {
  return await runWithAiRouting(
    { aiProvider: payload.aiProvider, arenaModel: payload.arenaModel },
    async () => {
  try {
    let code = payload.code;
    let currentSceneName = payload.sceneName;
    const correctionNotes: string[] = [];
    const repairContext = {
      previousCode: payload.previousCode,
      sceneName: currentSceneName || undefined,
    };

    const effectivePolicy = normalizeVoiceLimitPolicy(payload.voiceLimitPolicy ?? job.voiceLimitPolicy);
    payload.voiceLimitPolicy = effectivePolicy;
    job.voiceLimitPolicy = effectivePolicy;
    if (payload.apiKeyEnvName !== undefined) job.apiKeyEnvName = payload.apiKeyEnvName;
    const derivedSeriesKey = payload.seriesKey || payload.librarySeries || undefined;
    if (derivedSeriesKey) {
      payload.seriesKey = derivedSeriesKey;
      job.seriesKey = derivedSeriesKey;
    }
    voiceJobPayloads.set(job.jobId, payload);

    job.status = 'checking_code';
    job.statusLabel = payload.skipRenderWithCachedMp4 ? 'Resuming voiceover' : 'Checking code';
    job.orientation = payload.orientation;
    job.resolution = payload.resolution;
    job.fps = getResolutionSpec(payload.resolution, payload.orientation, payload.fps).fps;
    job.fastPreview = Boolean(payload.fastPreview);
    job.progress = { stage: 'Checking code', current: 0, total: 1, percent: 8 };
    job.pythonCode = code;
    job.sceneClassName = currentSceneName;
    job.includeBrandingOutro = payload.includeBrandingOutro;
    job.voiceoverVoice = payload.voiceoverEnabled ? payload.voiceoverVoice : undefined;
    job.voiceoverLanguage = payload.voiceoverEnabled ? payload.voiceoverLanguage : undefined;
    job.voiceoverSpeed = payload.voiceoverEnabled
      ? normalizeVoiceSpeed(payload.voiceoverSpeed)
      : undefined;
    job.voiceEngine = payload.voiceoverEnabled ? normalizeVoiceEngine(payload.voiceEngine) : undefined;
    job.voiceStudioModel = payload.voiceoverEnabled && payload.voiceStudioModel ? normalizeVoiceStudioModel(payload.voiceStudioModel) : undefined;
    job.voiceStudioVoice = payload.voiceoverEnabled && payload.voiceStudioVoice ? normalizeVoiceStudioVoice(payload.voiceStudioVoice) : undefined;
    job.ttsNumberMode = payload.ttsNumberMode || DEFAULT_TTS_NUMBER_MODE;
    job.colorPalette = payload.colorPalette;
    job.textScale = payload.textScale;
    job.objectScale = payload.objectScale;
    job.watermark = payload.watermark;
    if (payload.libraryItemId) job.libraryItemId = payload.libraryItemId;
    if (payload.libraryName) job.libraryItemName = payload.libraryName;
    if (payload.librarySeries) job.librarySeries = payload.librarySeries;
    if (payload.libraryPartNo !== undefined) job.libraryPartNo = payload.libraryPartNo;

    // B8: Series queue guard — never skip ahead of an earlier paused part in the same series.
    if (payload.voiceoverEnabled && derivedSeriesKey) {
      const blocker = findBlockingSeriesJob(job, derivedSeriesKey, payload.libraryPartNo);
      if (blocker) {
        job.status = 'voice_paused';
        job.waitingOnJobId = blocker.jobId;
        job.pauseReason = `Waiting for Part ${blocker.libraryPartNo ?? '?'} (${blocker.libraryItemName || blocker.sceneClassName || blocker.jobId}) to finish voiceover.`;
        job.retryAtMs = blocker.retryAtMs;
        job.resumeNepalTime = blocker.resumeNepalTime;
        job.statusLabel = `Part ${payload.libraryPartNo ?? '?'} waiting · Part ${blocker.libraryPartNo ?? '?'} paused`;
        pushJobLog(job, `[VoicePause] ${job.statusLabel}`);
        await persistVoiceJobState(job, payload, {
          status: 'voice_paused',
          currentStage: 'voice',
        });
        return;
      }
    }

    await ensureLibraryVersionForJob(job, {
      code,
      label: 'render',
      note: `Render started (${payload.resolution})`,
      sceneName: currentSceneName,
      title: payload.libraryName || payload.title || currentSceneName,
      orientation: payload.orientation,
      classLevel: payload.ongoingPlan?.classLevel,
      subject: payload.ongoingPlan?.subject,
      topic: payload.ongoingPlan?.topic,
      language: payload.voiceoverLanguage,
      source: payload.librarySource || (payload.mode === 'text' ? 'ai-generated' : 'pasted'),
      libraryItemId: payload.libraryItemId,
      libraryName: payload.libraryName,
      librarySeries: payload.librarySeries,
      libraryPartNo: payload.libraryPartNo,
      libraryPartOf: payload.libraryPartOf,
      voiceSettings: {
        voiceoverEnabled: payload.voiceoverEnabled,
        voiceoverLanguage: payload.voiceoverLanguage,
        voiceoverVoice: payload.voiceoverVoice,
        voiceoverSpeed: normalizeVoiceSpeed(payload.voiceoverSpeed),
        ttsNumberMode: payload.ttsNumberMode,
        voiceEngine: payload.voiceEngine,
        voiceStudioModel: payload.voiceStudioModel,
        voiceStudioVoice: payload.voiceStudioVoice,
        preciseSync: payload.preciseSync,
        includeBrandingOutro: payload.includeBrandingOutro,
        colorPalette: payload.colorPalette,
        watermark: payload.watermark,
        prompt: payload.prompt || payload.ongoingPlan?.prompt,
      },
    });
    let recordedRenderCode = code;

    if (payload.autoCorrect) {
      const fontSafe = rewriteSafeFontSubprocess(code);
      if (fontSafe.rewritten) {
        code = fontSafe.code;
        job.pythonCode = code;
        const note = 'Converted font detection subprocess into safe in-process manimpango lookup';
        correctionNotes.push(note);
        job.logs.push(`[Auto-Correct] ${note}`);
      }
    }

    let secInitial = validatePythonSecurity(code);
    if (!secInitial.safe) {
      if (payload.autoCorrect && secInitial.fixableByAutoCorrect) {
        const cleaned = stripRestrictedBoilerplateImports(code);
        if (cleaned.removedModules.length > 0 && cleaned.code !== code) {
          code = cleaned.code;
          job.pythonCode = code;
          const note = `Removed restricted import(s): ${cleaned.removedModules.join(', ')}`;
          correctionNotes.push(note);
          job.logs.push(`[Auto-Correct] ${note}`);
          secInitial = validatePythonSecurity(code);
        }
        if (!secInitial.safe && secInitial.fixableByAutoCorrect) {
          try {
            job.logs.push(
              `[Auto-Correct] Rewriting unsafe expression (${secInitial.matchedSymbol || 'restricted construct'}) into safe Manim code...`
            );
            const fixed = await autoCorrectUserPythonCode({
              pythonCode: code,
              manimError:
                secInitial.reason ||
                'Restricted system module or dynamic eval expression must be removed or rewritten as pure Manim Python.',
              sceneName: currentSceneName,
              orientation: payload.orientation,
              previousCode: payload.previousCode,
              ongoingPlan: payload.ongoingPlan,
            });
            if (fixed.pythonCode && fixed.pythonCode.trim()) {
              const strippedFixed = stripRestrictedBoilerplateImports(fixed.pythonCode).code;
              const repaired = repairPythonCodeDeterministically(strippedFixed, {
                previousCode: payload.previousCode,
                sceneName: fixed.sceneClassName || currentSceneName || undefined,
              });
              const postSec = validatePythonSecurity(repaired.code);
              if (postSec.safe) {
                code = repaired.code;
                currentSceneName = fixed.sceneClassName || currentSceneName;
                job.pythonCode = code;
                job.sceneClassName = currentSceneName;
                if (fixed.fixSummary) {
                  correctionNotes.push(fixed.fixSummary);
                  job.logs.push(`[Auto-Correct] ${fixed.fixSummary}`);
                }
                secInitial = postSec;
              }
            }
          } catch {
            // Keep original security failure if AI rewrite is unavailable
          }
        }
      }
      if (!secInitial.safe) {
        job.status = 'failed';
        job.statusLabel = 'Failed';
        job.error = secInitial.reason;
        await recordLibraryRenderFailure(job, job.error);
        return;
      }
    }

    const tryAiAutoCorrect = async (reasonLabel: string): Promise<boolean> => {
      if (!payload.autoCorrect) return false;

      // Layer 1: Try fast iterative deterministic repair first (0ms AI wait, preserves plan 100%)
      const ruleIterative = await repairPythonCodeIteratively(code, reasonLabel, {
        previousCode: payload.previousCode,
        sceneName: currentSceneName || undefined,
      });
      if (
        ruleIterative.code !== code &&
        ruleIterative.inspection.validSyntax &&
        ruleIterative.inspection.scenes.length > 0 &&
        (!ruleIterative.inspection.undefinedNames || ruleIterative.inspection.undefinedNames.length === 0)
      ) {
        code = ruleIterative.code;
        job.pythonCode = code;
        if (ruleIterative.fixesApplied.length > 0) {
          correctionNotes.push(...ruleIterative.fixesApplied);
          job.logs.push(`[Auto-Correct] ${ruleIterative.fixesApplied.join('; ')}`);
        }
        return true;
      }
      if (ruleIterative.code !== code && ruleIterative.fixesApplied.length > 0) {
        code = ruleIterative.code;
        job.pythonCode = code;
        correctionNotes.push(...ruleIterative.fixesApplied);
      }

      // Layer 2: Targeted surgical AI patch / single-pass holistic fix
      job.logs.push(`[Auto-Correct] ${reasonLabel.split('\n')[0]}. Applying fast fix...`);
      job.statusLabel = 'Applying fast code fix';
      try {
        const fixed = await autoCorrectUserPythonCode({
          pythonCode: code,
          manimError: reasonLabel,
          sceneName: currentSceneName,
          orientation: payload.orientation,
          previousCode: payload.previousCode,
          ongoingPlan: payload.ongoingPlan,
        });
        if (fixed.pythonCode && fixed.pythonCode.trim()) {
          const strippedFixed = stripRestrictedBoilerplateImports(fixed.pythonCode).code;
          const postIterative = await repairPythonCodeIteratively(strippedFixed, undefined, {
            previousCode: payload.previousCode,
            sceneName: fixed.sceneClassName || currentSceneName || undefined,
          });
          if (postIterative.code !== code) {
            code = postIterative.code;
            currentSceneName = fixed.sceneClassName || postIterative.inspection.scenes[0] || currentSceneName;
            job.pythonCode = code;
            job.sceneClassName = currentSceneName;
            if (fixed.fixSummary) {
              correctionNotes.push(fixed.fixSummary);
              job.logs.push(`[Auto-Correct] ${fixed.fixSummary}`);
            }
            return true;
          }
        }
      } catch (aiErr: unknown) {
        job.logs.push(
          `[Auto-Correct] AI correction unavailable (${aiErr instanceof Error ? aiErr.message : 'API error'}), applying built-in repair rules...`
        );
      }

      const ruleFix = repairPythonCodeFromError(code, reasonLabel, {
        previousCode: payload.previousCode,
        sceneName: currentSceneName || undefined,
      });
      if (ruleFix.code !== code && ruleFix.fixesApplied.length > 0) {
        code = ruleFix.code;
        job.pythonCode = code;
        correctionNotes.push(...ruleFix.fixesApplied);
        job.logs.push(`[Auto-Correct] ${ruleFix.fixesApplied.join('; ')}`);
        return true;
      }
      return false;
    };

    if (payload.autoCorrect) {
      const preIterative = await repairPythonCodeIteratively(code, undefined, repairContext);
      if (preIterative.fixesApplied.length > 0 && preIterative.code !== code) {
        code = preIterative.code;
        job.pythonCode = code;
        correctionNotes.push(...preIterative.fixesApplied);
        job.logs.push(`[Pre-Check] ${preIterative.fixesApplied.join('; ')}`);
      }

      // Resolve any remaining static syntax / missing scene / undefined name BEFORE dry-run or full render
      let preInspect = preIterative.inspection;
      if (!preInspect.validSyntax || preInspect.scenes.length === 0 || (preInspect.undefinedNames && preInspect.undefinedNames.length > 0)) {
        const staticErr = !preInspect.validSyntax
          ? `SyntaxError: ${preInspect.syntaxError || 'Invalid Python syntax'}`
          : preInspect.scenes.length === 0
            ? 'No Manim Scene class detected (missing class inheriting from Scene or ThreeDScene)'
            : `Undefined symbol(s) or missing imports: ${preInspect.undefinedNames!.join(', ')}`;
        await tryAiAutoCorrect(staticErr);
        preInspect = await inspectPythonScenes(code);
      }

      // Fast ~2s Manim --dry_run catches runtime/LaTeX issues BEFORE Voiceover TTS or full video render
      if (preInspect.validSyntax && preInspect.scenes.length > 0) {
        const dryScene = preInspect.scenes.includes(currentSceneName) ? currentSceneName : preInspect.scenes[0];
        currentSceneName = dryScene;
        job.sceneClassName = dryScene;
        job.statusLabel = 'Verifying scene before render';
        const dryRes = await dryRunManimScene({
          code,
          sceneName: dryScene,
          orientation: payload.orientation,
          colorPalette: payload.colorPalette,
          textScale: payload.textScale,
          objectScale: payload.objectScale,
        });
        if (!dryRes.success && dryRes.error) {
          job.logs.push(`[Fast Verify] Caught runtime issue in ${(dryRes.durationMs / 1000).toFixed(1)}s: ${dryRes.error.split('\n')[0]}`);
          const fixedDry = await tryAiAutoCorrect([dryRes.error, dryRes.logs.slice(-1800)].filter(Boolean).join('\n'));
          if (fixedDry) {
            const reInspectDry = await inspectPythonScenes(code);
            const nextDryScene = reInspectDry.scenes.includes(currentSceneName)
              ? currentSceneName
              : reInspectDry.scenes[0] || currentSceneName;
            currentSceneName = nextDryScene;
            job.sceneClassName = nextDryScene;
            if (reInspectDry.validSyntax && reInspectDry.scenes.length > 0) {
              const dryVerify2 = await dryRunManimScene({
                code,
                sceneName: nextDryScene,
                orientation: payload.orientation,
                colorPalette: payload.colorPalette,
                textScale: payload.textScale,
                objectScale: payload.objectScale,
              });
              if (dryVerify2.success) {
                job.logs.push(`[Fast Verify] Scene verified clean before full render (${(dryVerify2.durationMs / 1000).toFixed(1)}s).`);
              }
            }
          }
        }
      }
    }

    const maxAttempts = payload.autoCorrect ? 2 : 1;
    let renderedResult: Awaited<ReturnType<typeof executeManimRender>> | null = null;
    let finalSceneName = currentSceneName;
    let cachedPlan: PreparedSegmentedVoiceoverPlan | null = null;
    let activePlan: PreparedSegmentedVoiceoverPlan | null = null;
    let abortedTtsError: string | undefined;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      job.attempt = attempt;
      job.status = 'checking_code';
      job.statusLabel = attempt === 1 ? 'Checking code' : 'Verifying updated code';

      const sec = validatePythonSecurity(code);
      if (!sec.safe) {
        job.status = 'failed';
        job.statusLabel = 'Failed';
        job.error = sec.reason;
        await recordLibraryRenderFailure(job, job.error);
        return;
      }

      const inspection = await inspectPythonScenes(code);

      if (!inspection.validSyntax) {
        if (attempt < maxAttempts && (await tryAiAutoCorrect(`SyntaxError: ${inspection.syntaxError || 'Invalid Python syntax'}`))) {
          continue;
        }
        job.status = 'failed';
        job.statusLabel = 'Failed';
        job.error = `SyntaxError — ${inspection.syntaxError}`;
        await recordLibraryRenderFailure(job, job.error);
        return;
      }

      if (inspection.scenes.length === 0) {
        if (
          attempt < maxAttempts &&
          (await tryAiAutoCorrect('No Manim Scene class detected (missing class inheriting from Scene or ThreeDScene)'))
        ) {
          continue;
        }
        job.status = 'failed';
        job.statusLabel = 'Failed';
        job.error = 'No Manim Scene class detected. Define a class inheriting from Scene or ThreeDScene.';
        await recordLibraryRenderFailure(job, job.error);
        return;
      }

      if (payload.autoCorrect && inspection.undefinedNames && inspection.undefinedNames.length > 0 && attempt < maxAttempts) {
        const missing = inspection.undefinedNames.join(', ');
        if (await tryAiAutoCorrect(`Undefined symbol(s) or missing imports: ${missing}`)) {
          continue;
        }
      }

      finalSceneName = inspection.scenes.includes(currentSceneName)
        ? currentSceneName
        : inspection.scenes[0];
      currentSceneName = finalSceneName;
      job.sceneClassName = finalSceneName;

      let preparedPlan: PreparedSegmentedVoiceoverPlan | null = null;
      if (payload.voiceoverEnabled && !abortedTtsError) {
        const prep = await prepareSegmentedVoiceoverPlan(job, {
          code,
          sceneName: finalSceneName,
          topic: payload.title || payload.ongoingPlan?.topic || finalSceneName,
          voiceoverLanguage: payload.voiceoverLanguage,
          voiceoverVoice: payload.voiceoverVoice,
          voiceoverSpeed: payload.voiceoverSpeed,
          voiceEngine: payload.voiceEngine,
          voiceStudioUrl: payload.voiceStudioUrl,
          voiceStudioModel: payload.voiceStudioModel,
          voiceStudioVoice: payload.voiceStudioVoice,
          ttsNumberMode: payload.ttsNumberMode,
          voiceLimitPolicy: effectivePolicy,
          voiceRequestMode: normalizeVoiceRequestMode(payload.voiceRequestMode ?? job.voiceRequestMode),
          dailyVoiceLimit: normalizeDailyVoiceRequestLimit(payload.dailyVoiceLimit ?? job.dailyVoiceLimit),
          apiKeyEnvName: job.apiKeyEnvName,
          cachedPlan,
          customNarrations: payload.customNarrations,
          sceneSpeeds: payload.sceneSpeeds,
          sceneMuted: payload.sceneMuted,
          includeBrandingOutro: payload.includeBrandingOutro,
          narrateBrandingOutro: payload.narrateBrandingOutro,
        });
        if (prep.voiceUsed) job.voiceUsed = prep.voiceUsed;
        if (prep.doneSentences !== undefined) job.doneSentences = prep.doneSentences;
        if (prep.totalSentences !== undefined) job.totalSentences = prep.totalSentences;
        if (prep.blocksTotal !== undefined) job.blocksTotal = prep.blocksTotal;
        if (prep.blocksDone !== undefined) job.blocksDone = prep.blocksDone;
        if (prep.completedBlockIndices) job.completedBlockIndices = prep.completedBlockIndices;
        if (prep.blockCacheKeys) job.blockCacheKeys = prep.blockCacheKeys;
        if (prep.pausedError) {
          const pe = prep.pausedError;
          job.status = 'voice_paused';
          job.voiceStatusLabel = 'Voice paused – quota';
          job.pauseReason = pe.reason;
          job.isDailyQuota = pe.isDailyQuota;
          job.retryAtMs = pe.retryAtMs;
          job.resumeNepalTime = pe.retryAtMs ? formatNepalTime(pe.retryAtMs) : undefined;
          job.doneSentences = prep.doneSentences ?? pe.doneSentences;
          job.totalSentences = prep.totalSentences ?? pe.totalSentences;
          job.pausedBlockIndex = pe.blockIndex;
          job.pausedSentenceIndex = pe.sentenceIndex;
          const blockTag =
            typeof job.blocksTotal === 'number' && job.blocksTotal > 0
              ? ` (${job.blocksDone ?? 0}/${job.blocksTotal} blocks saved)`
              : '';
          job.statusLabel = `Voice paused – quota${blockTag}`;
          pushJobLog(job, `[VoicePause] ${job.statusLabel} (${pe.reason})`);
          await persistVoiceJobState(job, payload, {
            status: 'voice_paused',
            currentStage: 'voice',
            sentenceStatuses: prep.sentenceStatuses,
          });
          scheduleVoiceJobResume(job.jobId, pe.retryAtMs);
          return;
        }
        if (prep.allBlocksFailed) {
          job.status = 'failed';
          job.statusLabel = 'Voice not generated';
          job.voiceStatusLabel = 'Voice not generated';
          job.error = prep.ttsError || 'Voice not generated';
          job.voiceoverWarning = 'Voice not generated';
          pushJobLog(job, `[VoiceBlocks] All blocks failed — marking job as "Voice not generated".`);
          await recordLibraryRenderFailure(job, job.error);
          return;
        }
        if (prep.plan) {
          preparedPlan = prep.plan;
          cachedPlan = prep.plan;
        } else if (prep.ttsError) {
          abortedTtsError = prep.ttsError;
          if (effectivePolicy === 'silent') job.silentVoiceLimit = true;
          job.voiceoverWarning = `Video rendered cleanly, but AI voiceover could not be attached: ${prep.ttsError}`;
          job.logs.push(`[Voiceover] Warning: ${prep.ttsError}`);
        }
      } else if (payload.sceneSpeeds && Object.keys(payload.sceneSpeeds).length > 0) {
        const segs = await analyzeManimSegments(code, finalSceneName, 8).catch(() => []);
        if (segs.length > 0) {
          preparedPlan = {
            segments: segs,
            targets: segs.map((s) => {
              const spd = Math.min(2.0, Math.max(0.5, payload.sceneSpeeds?.[s.index] ?? 1.0));
              const factor = Number((1.0 / spd).toFixed(3));
              return {
                index: s.index,
                lineStart: s.lineStart,
                lineEnd: s.lineEnd,
                slowFactor: factor,
                targetAudioDurSec: Number((s.estimatedDurationSec * factor).toFixed(3)),
              };
            }),
            segmentWavs: [],
            narrationsByIndex: {},
            durationsByText: {},
            segmentDurations: [],
            fullScript: '',
          };
        }
      }

      if (job.cancelled) {
        job.status = 'cancelled';
        job.statusLabel = 'Cancelled';
        return;
      }

      job.astWarnings = inspection.astWarnings;
      job.status = 'rendering';
      job.statusLabel = attempt === 1 ? 'Rendering' : 'Re-rendering verified fix';
      job.progress = { stage: 'Rendering', current: 0, total: Math.max(1, inspection.playCount || 1), percent: 15 };

      if (payload.skipRenderWithCachedMp4 && payload.cachedMp4Path) {
        try {
          const cachedStat = await fs.stat(payload.cachedMp4Path);
          if (cachedStat.size > 0) {
            pushJobLog(job, '[VoicePause] Reusing already-rendered video (skipping Manim re-render).');
            renderedResult = {
              success: true,
              jobId: job.jobId,
              videoUrl: payload.cachedVideoUrl || `/api/media/${path.basename(payload.cachedMp4Path)}`,
              mp4Path: payload.cachedMp4Path,
              outroMp4Path: payload.cachedOutroMp4Path,
              durationSec: payload.cachedDurationSec,
              mainDurationSec: payload.cachedMainDurationSec,
              segmentTimeline: payload.cachedSegmentTimeline,
              slideEvents: payload.cachedSlideEvents,
              sceneMarks: payload.cachedSceneMarks,
              logs: '',
            };
            activePlan = preparedPlan;
            break;
          }
        } catch {
          payload.skipRenderWithCachedMp4 = false;
        }
      }

      job.totalBlocks = preparedPlan?.segments?.length || job.totalBlocks;
      const result = await executeManimRender({
        externalJobId: job.jobId,
        code,
        sceneName: finalSceneName,
        resolution: payload.resolution,
        fps: payload.fps,
        fastPreview: payload.fastPreview,
        orientation: payload.orientation,
        includeBrandingOutro: payload.includeBrandingOutro,
        separateOutro: payload.voiceoverEnabled && payload.includeBrandingOutro && payload.resolution !== '360p',
        colorPalette: payload.colorPalette,
        textScale: payload.textScale,
        objectScale: payload.objectScale,
        watermark: payload.watermark,
        segmentTimingTargets: preparedPlan?.targets,
        voiceoverDurationsByText: preparedPlan?.durationsByText,
        voiceoverSegmentDurations: preparedPlan?.segmentDurations,
        voiceoverTimingBlocks: preparedPlan?.timingBlocks,
        totalBlocks: job.totalBlocks,
        onQueueState: (state, pos) => {
          if (job.cancelled) return;
          if (state === 'queued') {
            job.status = 'queued';
            job.queuePosition = pos;
            job.statusLabel = pos ? `Queued (#${pos})` : 'Queued for render';
          } else {
            job.status = 'rendering';
            job.queuePosition = undefined;
            job.statusLabel = attempt === 1 ? 'Rendering' : 'Re-rendering verified fix';
          }
        },
        onProgress: (current, total) => {
          if (job.cancelled) return;
          job.mayBeStuck = false;
          job.stallElapsedSec = undefined;
          const pct = total > 0 ? Math.min(92, Math.max(15, Math.round(15 + (current / total) * 75))) : 50;
          job.progress = { stage: 'Rendering', current, total, percent: pct };
          job.statusLabel = `Rendering (${current}/${total})`;
        },
        onSyncBlock: ({ block }) => {
          if (job.cancelled) return;
          job.lastSyncBlock = block;
          job.mayBeStuck = false;
          job.stallElapsedSec = undefined;
          const total = job.totalBlocks || preparedPlan?.segments?.length || 1;
          const pct = total > 0 ? Math.min(92, Math.max(15, Math.round(15 + ((block + 1) / total) * 75))) : 50;
          job.progress = { stage: 'Rendering', current: Math.min(total, block + 1), total, percent: pct };
          job.statusLabel = `Rendering block ${block + 1}${total > 1 ? ` of ${total}` : ''}`;
        },
        onStall: (idleSec) => {
          if (job.cancelled) return;
          job.mayBeStuck = true;
          job.stallElapsedSec = idleSec;
          job.statusLabel = `May be stuck (no output for ${idleSec}s)`;
        },
        onLog: (line) => {
          job.mayBeStuck = false;
          pushJobLog(job, line);
        },
      });
      appendJobRenderLogs(job, attempt, finalSceneName, result.detailedLogs || result.logs);

      if (result.cancelled || job.cancelled) {
        job.status = 'cancelled';
        job.statusLabel = 'Cancelled';
        job.error = result.error || 'Render cancelled by user.';
        return;
      }

      if (result.success && result.videoUrl && result.mp4Path) {
        renderedResult = result;
        activePlan = preparedPlan;
        payload.cachedMp4Path = result.mp4Path;
        payload.cachedOutroMp4Path = result.outroMp4Path;
        payload.cachedVideoUrl = result.videoUrl;
        payload.cachedDurationSec = result.durationSec;
        payload.cachedMainDurationSec = result.mainDurationSec;
        payload.cachedSegmentTimeline = result.segmentTimeline;
        payload.cachedSlideEvents = result.slideEvents;
        payload.cachedSceneMarks = result.sceneMarks;
        break;
      }

      const fullErrorContext = [result.error, result.logs.slice(-2200)].filter(Boolean).join('\n');
      if (attempt < maxAttempts && (await tryAiAutoCorrect(fullErrorContext || 'Manim runtime error'))) {
        continue;
      }

      job.status = 'failed';
      job.statusLabel = 'Failed';
      job.error = result.error || 'Manim rendering failed.';
      await recordLibraryRenderFailure(job, [job.error, result.logs.slice(-1800)].filter(Boolean).join('\n'));
      return;
    }

    if (!renderedResult || !renderedResult.videoUrl || !renderedResult.mp4Path) {
      job.status = 'failed';
      job.statusLabel = 'Failed';
      job.error = 'Manim rendering failed after auto-correction attempts.';
      await recordLibraryRenderFailure(job, job.error);
      return;
    }

    if (correctionNotes.length > 0) {
      job.autoCorrected = true;
      job.autoCorrectionSummary = Array.from(new Set(correctionNotes)).join(' · ');
    }

    let postMuxTimeline = renderedResult.segmentTimeline;
    let maxMainDurationSec: number | undefined = renderedResult.mainDurationSec;
    try {
      if (payload.voiceoverEnabled && abortedTtsError) {
        if (renderedResult.outroMp4Path) {
          const cRes = await concatMainAndOutroWithoutAudio(renderedResult.mp4Path, renderedResult.outroMp4Path).catch((err) => {
            job.logs.push(`[Outro] Warning: could not append outro (${err instanceof Error ? err.message : 'unknown error'}).`);
            return {} as { mainDurationSec?: number };
          });
          if (cRes.mainDurationSec) maxMainDurationSec = cRes.mainDurationSec;
        }
      } else if (
        payload.voiceoverEnabled &&
        activePlan &&
        activePlan.segmentWavs.length > 0
      ) {
        const segAttach = await attachSegmentedVoiceoverIfEnabled(job, {
          mp4Path: renderedResult.mp4Path,
          outroMp4Path: renderedResult.outroMp4Path,
          plan: activePlan,
          segmentTimeline: renderedResult.segmentTimeline || [],
          sceneMarks: renderedResult.sceneMarks,
          preciseSync: payload.preciseSync,
          code,
          topic: payload.title || finalSceneName,
          durationSec: renderedResult.durationSec,
          includeBrandingOutro: payload.includeBrandingOutro,
          narrateBrandingOutro: payload.narrateBrandingOutro !== false,
          voiceoverVoice: payload.voiceoverVoice,
          voiceoverLanguage: payload.voiceoverLanguage,
          voiceoverSpeed: payload.voiceoverSpeed,
          voiceEngine: payload.voiceEngine,
          voiceStudioUrl: payload.voiceStudioUrl,
          voiceStudioModel: payload.voiceStudioModel,
          voiceStudioVoice: payload.voiceStudioVoice,
        });
        if (segAttach.segmentTimeline && segAttach.segmentTimeline.length > 0) {
          postMuxTimeline = segAttach.segmentTimeline;
        }
        if (segAttach.mainDurationSec) maxMainDurationSec = segAttach.mainDurationSec;
      } else if (payload.voiceoverEnabled) {
        const voAttach = await attachVoiceoverIfEnabled(job, {
          mp4Path: renderedResult.mp4Path,
          outroMp4Path: renderedResult.outroMp4Path,
          code,
          topic: payload.title || finalSceneName,
          durationSec: renderedResult.durationSec,
          includeBrandingOutro: payload.includeBrandingOutro,
          narrateBrandingOutro: payload.narrateBrandingOutro !== false,
          voiceoverEnabled: payload.voiceoverEnabled,
          voiceoverVoice: payload.voiceoverVoice,
          voiceoverLanguage: payload.voiceoverLanguage,
          voiceoverSpeed: payload.voiceoverSpeed,
          voiceEngine: payload.voiceEngine,
          voiceStudioUrl: payload.voiceStudioUrl,
          voiceStudioModel: payload.voiceStudioModel,
          voiceStudioVoice: payload.voiceStudioVoice,
          existingScript: activePlan?.fullScript,
        });
        if (voAttach.mainDurationSec) maxMainDurationSec = voAttach.mainDurationSec;
      } else if (renderedResult.outroMp4Path) {
        const cRes = await concatMainAndOutroWithoutAudio(renderedResult.mp4Path, renderedResult.outroMp4Path).catch((err) => {
          job.logs.push(`[Outro] Warning: could not append outro (${err instanceof Error ? err.message : 'unknown error'}).`);
          return {} as { mainDurationSec?: number };
        });
        if (cRes.mainDurationSec) maxMainDurationSec = cRes.mainDurationSec;
      }
    } catch (attachErr: unknown) {
      if (isVoiceQuotaPausedError(attachErr)) {
        job.status = 'voice_paused';
        job.pauseReason = attachErr.reason;
        job.isDailyQuota = attachErr.isDailyQuota;
        job.retryAtMs = attachErr.retryAtMs;
        job.resumeNepalTime = attachErr.retryAtMs ? formatNepalTime(attachErr.retryAtMs) : undefined;
        job.doneSentences = attachErr.doneSentences;
        job.totalSentences = attachErr.totalSentences;
        job.pausedBlockIndex = attachErr.blockIndex;
        job.pausedSentenceIndex = attachErr.sentenceIndex;
        const reasonShort = attachErr.isDailyQuota ? 'daily quota reached' : 'rate limit';
        const resumeLabel = job.resumeNepalTime ? ` · resumes about ${job.resumeNepalTime} (Nepal time)` : '';
        job.statusLabel = `Voice ${job.doneSentences} / ${job.totalSentences} sentences · paused: ${reasonShort}${resumeLabel}`;
        pushJobLog(job, `[VoicePause] ${job.statusLabel} (video kept for resume)`);
        await persistVoiceJobState(job, payload, {
          status: 'voice_paused',
          currentStage: 'mux',
          renderedMp4Path: renderedResult.mp4Path,
          renderedOutroMp4Path: renderedResult.outroMp4Path,
          renderedVideoUrl: renderedResult.videoUrl,
          renderedDurationSec: renderedResult.durationSec,
          segmentTimeline: renderedResult.segmentTimeline,
          slideEvents: renderedResult.slideEvents,
        });
        scheduleVoiceJobResume(job.jobId, attachErr.retryAtMs);
        return;
      }
      throw attachErr;
    } finally {
      if (renderedResult.outroMp4Path && job.status !== 'voice_paused') {
        await fs.rm(renderedResult.outroMp4Path, { force: true }).catch(() => {});
      }
    }

    job.status = 'finalising';
    job.statusLabel = 'Applying watermark & finalising video';
    await applyCornerWatermarkToFinalMp4({
      mp4Path: renderedResult.mp4Path,
      watermark: payload.watermark,
      maxMainDurationSec,
      onLog: (line) => pushJobLog(job, line),
    }).catch((wmErr) => {
      pushJobLog(job, `[Watermark] Warning: ${wmErr instanceof Error ? wmErr.message : 'could not apply watermark'}`);
    });

    const sceneSegments = await buildSceneSegmentsForJob({
      code,
      sceneName: finalSceneName,
      segmentTimeline: postMuxTimeline,
      narrations: activePlan?.narrationsByIndex || payload.customNarrations,
      speeds: payload.sceneSpeeds,
      mutedFlags: payload.sceneMuted,
      targets: activePlan?.targets,
      fallbackVoiceoverScript: job.voiceoverScript || activePlan?.fullScript,
    }).catch(() => undefined);
    const effectiveFps = getResolutionSpec(payload.resolution, payload.orientation, payload.fps).fps;
    job.sceneSegments = sceneSegments;
    job.resolution = payload.resolution;
    job.fps = effectiveFps;

    const filename = resolveJobDownloadFilename(job, payload.title || finalSceneName, payload.resolution, effectiveFps);
    job.videoUrl = renderedResult.videoUrl;
    job.filename = filename;

    if (job.libraryItemId && code !== recordedRenderCode) {
      try {
        const updatedVer = await addCodeVersion(job.libraryItemId, {
          code,
          label: 'render',
          note: correctionNotes.length > 0 ? 'Auto-corrected & rendered' : 'Rendered',
          sceneClassName: finalSceneName,
          maskSecrets: true,
        });
        job.libraryVersionId = updatedVer.version.versionId;
        recordedRenderCode = code;
      } catch {
        // Non-fatal
      }
    }

    let builtEditorForLibrary: Awaited<ReturnType<typeof buildEditorAssetsAndStateForProject>> | undefined;

    if (!payload.skipProjectSave) {
      builtEditorForLibrary = await buildEditorAssetsAndStateForProject({
        projectId: renderedResult.jobId,
        mainMp4Path: renderedResult.mp4Path,
        orientation: payload.orientation,
        fps: effectiveFps,
        segmentTimeline: postMuxTimeline,
        sceneSegments,
        sceneMarks: renderedResult.sceneMarks,
        stageWavs: activePlan?.segmentWavs.map((sw, idx) => ({
          index: sw.index,
          wavBuffer: sw.wavBuffer,
          narration: activePlan?.narrationsByIndex?.[sw.index] || sceneSegments?.[idx]?.narration,
        })),
        sentenceWavsByBlock: activePlan?.sentenceWavsByBlock,
        voiceName: job.voiceoverVoice,
        voiceLanguage: job.voiceoverLanguage,
        voiceSpeed: job.voiceoverSpeed,
        ttsNumberMode: payload.ttsNumberMode,
        maxMainDurationSec,
        onProgress: (current, total) => {
          job.statusLabel = `Preparing editor clips (${current}/${total})`;
          job.progress = {
            stage: 'Finalising',
            current,
            total,
            percent: Math.min(98, Math.max(92, Math.round(92 + (current / Math.max(1, total)) * 6))),
          };
        },
      }).catch(() => undefined);

      await saveProject({
        id: renderedResult.jobId,
        title: payload.title || finalSceneName,
        mode: payload.mode,
        prompt: payload.prompt || payload.ongoingPlan?.prompt,
        classLevel: payload.ongoingPlan?.classLevel,
        subject: payload.ongoingPlan?.subject,
        topic: payload.ongoingPlan?.topic,
        sceneClassName: finalSceneName,
        pythonCode: code,
        videoUrl: renderedResult.videoUrl,
        filename,
        orientation: payload.orientation,
        resolution: payload.resolution,
        fps: effectiveFps,
        hasVoiceover: job.hasVoiceover,
        voiceoverVoice: job.voiceoverVoice,
        voiceoverLanguage: job.voiceoverLanguage,
        voiceoverSpeed: job.voiceoverSpeed,
        voiceoverSpeedVersion: 2,
        voiceoverScript: job.voiceoverScript,
        voiceEngine: job.voiceEngine,
        voiceEngineUsed: job.voiceUsed,
        silentVoiceLimit: job.silentVoiceLimit,
        voiceLimitPolicy: job.voiceLimitPolicy,
        voiceStudioModel: job.voiceStudioModel,
        voiceStudioVoice: job.voiceStudioVoice,
        ttsNumberMode: payload.ttsNumberMode,
        sceneSegments,
        includeBrandingOutro: payload.includeBrandingOutro,
        colorPalette: payload.colorPalette,
        textScale: payload.textScale,
        objectScale: payload.objectScale,
        watermark: payload.watermark,
        ...(job.libraryItemId ? { libraryItemId: job.libraryItemId } : {}),
        ...(job.libraryVersionId ? { libraryVersionId: job.libraryVersionId } : {}),
        ...(job.libraryItemName ? { libraryItemName: job.libraryItemName } : {}),
        ...(builtEditorForLibrary ? { timingUrl: builtEditorForLibrary.timingUrl, editor: builtEditorForLibrary.editor } : {}),
        createdAt: new Date().toISOString(),
      });
    }

    await recordLibraryRenderSuccess(job, {
      videoUrl: renderedResult.videoUrl,
      filename,
      timingUrl: builtEditorForLibrary?.timingUrl,
      timingData: builtEditorForLibrary?.timing,
      durationSec: renderedResult.durationSec,
      sceneClassName: finalSceneName,
    });

    const shouldBuildSlides =
      Boolean(payload.renderAsSlides) ||
      Boolean(renderedResult.slideEvents && renderedResult.slideEvents.length > 0 && detectManimSlideDeck(code).isSlideDeck);
    if (shouldBuildSlides) {
      try {
        job.statusLabel = 'Slicing interactive slides';
        job.progress = { stage: 'Slicing slides', current: 0, total: 1, percent: 95 };
        // A4 / fix S3: remap raw Manim slide boundaries onto post-voice-mux timeline BEFORE slicing.
        if (renderedResult.slideEvents && renderedResult.slideEvents.length > 0) {
          renderedResult.slideEvents = remapSlideEventsToPostMuxTimeline({
            slideEvents: renderedResult.slideEvents,
            rawTimeline: renderedResult.segmentTimeline,
            postMuxTimeline,
            totalFinalDurationSec: maxMainDurationSec || renderedResult.durationSec,
            narrationsBySegment: activePlan?.narrationsByIndex,
            onLog: (line) => pushJobLog(job, line),
          });
        }
        const deck = await buildSlideDeckFromVideo({
          sourceMp4Path: renderedResult.mp4Path,
          slideEvents: renderedResult.slideEvents,
          code,
          sceneClassName: finalSceneName,
          title: payload.title || finalSceneName,
          orientation: payload.orientation,
          resolution: payload.resolution,
          fps: effectiveFps,
          colorPalette: payload.colorPalette,
          fullVideoUrl: renderedResult.videoUrl,
          libraryItemId: job.libraryItemId,
          hasVoiceover: Boolean(job.hasVoiceover),
          voiceoverVoice: job.voiceoverVoice,
          voiceoverLanguage: job.voiceoverLanguage,
          voiceoverSpeed: job.voiceoverSpeed,
          voiceoverScript: job.voiceoverScript || activePlan?.fullScript,
          voiceEngineUsed: job.voiceUsed,
          silentVoiceLimit: job.silentVoiceLimit,
          onLog: (line) => job.logs.push(line),
        });
        job.isSlideDeck = true;
        job.slideDeckId = deck.id;
        job.slideCount = deck.slideCount;
      } catch (slideErr: unknown) {
        job.logs.push(
          `[Slides] Could not slice slide deck: ${slideErr instanceof Error ? slideErr.message : 'Unknown error'}`
        );
      }
    }

    clearVoiceJobTimer(job.jobId);
    if (payload.voiceoverEnabled && job.voiceStatusLabel === 'Voice not generated') {
      job.status = 'failed';
      job.statusLabel = 'Voice not generated';
      await recordLibraryRenderFailure(job, 'Voice not generated');
    } else if (payload.voiceoverEnabled && job.silentVoiceLimit && effectivePolicy !== 'silent') {
      job.status = 'completed';
      job.statusLabel = 'Completed (silent — voice limit reached)';
      job.voiceoverWarning =
        job.voiceoverWarning || 'Voice quota limit reached; video finished silently. Use "Add voice later" to narrate.';
    } else if (payload.voiceoverEnabled && job.silentVoiceLimit) {
      job.status = 'completed';
      job.statusLabel = 'Silent (voice limit)';
    } else {
      job.status = 'completed';
      job.statusLabel = 'Completed';
    }
    await deletePersistedVoiceJob(job.jobId).catch(() => {});
    resumeWaitingSeriesJobs(job);
  } catch (err: unknown) {
    if (isVoiceQuotaPausedError(err)) {
      job.status = 'voice_paused';
      job.pauseReason = err.reason;
      job.isDailyQuota = err.isDailyQuota;
      job.retryAtMs = err.retryAtMs;
      job.resumeNepalTime = err.retryAtMs ? formatNepalTime(err.retryAtMs) : undefined;
      job.doneSentences = err.doneSentences;
      job.totalSentences = err.totalSentences;
      job.pausedBlockIndex = err.blockIndex;
      job.pausedSentenceIndex = err.sentenceIndex;
      const reasonShort = err.isDailyQuota ? 'daily quota reached' : 'rate limit';
      const resumeLabel = job.resumeNepalTime ? ` · resumes about ${job.resumeNepalTime} (Nepal time)` : '';
      job.statusLabel = `Voice ${job.doneSentences} / ${job.totalSentences} sentences · paused: ${reasonShort}${resumeLabel}`;
      pushJobLog(job, `[VoicePause] ${job.statusLabel}`);
      await persistVoiceJobState(job, payload, { status: 'voice_paused', currentStage: 'voice' });
      scheduleVoiceJobResume(job.jobId, err.retryAtMs);
      return;
    }
    job.status = 'failed';
    job.statusLabel = 'Failed';
    job.error = err instanceof Error ? err.message : 'Unexpected server error during rendering.';
    await recordLibraryRenderFailure(job, job.error);
  }
    }
  );
}

function extractBlockVoiceoversFromCode(code: string): Map<string, string> {
  const map = new Map<string, string>();
  const lines = code.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const wantMatch = lines[i].match(/^(\s*)if\s+self\._want\s*\(\s*['"]?(\d+)['"]?\s*\)\s*:/);
    if (!wantMatch) continue;
    const baseIndent = wantMatch[1].length;
    const blkId = wantMatch[2];
    const bodyLines: string[] = [];
    for (let j = i + 1; j < lines.length; j++) {
      const ln = lines[j];
      if (ln.trim() && (ln.length - ln.trimStart().length) <= baseIndent) break;
      bodyLines.push(ln);
    }
    const blockBody = bodyLines.join('\n');
    const voMatch = blockBody.match(/self\.voiceover\s*\(\s*text\s*=\s*(?:\(([\s\S]*?)\)|(['"])((?:\\.|(?!\2).)*)\2)/);
    if (voMatch) {
      const raw = voMatch[1] ?? voMatch[3] ?? '';
      const cleaned = raw
        .replace(/(['"])((?:\\.|(?!\1).)*)\1/g, '$2')
        .replace(/\\n/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (cleaned) {
        map.set(blkId, cleaned);
      }
    }
  }
  return map;
}

async function executeSingleChapter(
  job: RenderJobState,
  cfg: ChapterRenderPayload,
  chapterItem: ChapterJobItem,
  isLastChapter: boolean,
  watermarkPhaseSec = 0
): Promise<boolean> {
  if (job.cancelled) {
    chapterItem.status = 'cancelled';
    return false;
  }

  const safeChId = chapterItem.id.replace(/[^a-zA-Z0-9_-]/g, '') || 'part';
  chapterItem.status = 'rendering';
  chapterItem.error = undefined;
  chapterItem.lastSyncBlock = null;
  job.mayBeStuck = false;
  job.stallElapsedSec = undefined;

  const totalChapters = job.chapters?.length || 1;
  const completedCount = (job.chapters || []).filter((c) => c.status === 'completed').length;
  job.status = 'rendering';
  job.statusLabel = `Rendering chapter ${chapterItem.id}: ${chapterItem.title} (${completedCount}/${totalChapters} done)`;
  pushJobLog(job, `[Chapter ${chapterItem.id}] Starting "${chapterItem.title}" (blocks ${chapterItem.blocks.join(', ')})...`);

  const chapterCode = applyChapterSelectionToCode(cfg.code, chapterItem.id);
  const normSpeed = normalizeVoiceSpeed(cfg.voiceoverSpeed);
  const ttsNumMode = normalizeTtsNumberMode(cfg.ttsNumberMode);
  const normVoKey = (t: string) => normalizeVoiceoverLookupKey(t);
  const recordChapterVoDur = (map: Record<string, number>, text: string, dur: number) => {
    const k1 = normVoKey(text);
    if (k1) map[k1] = dur;
    const k2 = normVoKey(convertNumbersAndMathSpeechToEnglish(text));
    if (k2) map[k2] = dur;
  };

  // Part B: AST extractor first, regex extractor only if AST parsing fails
  const astNarration = await extractEmbeddedNarrationFromCode(cfg.code, [], cfg.sceneName);
  const regexBlockVoiceovers = !astNarration.astValid
    ? extractBlockVoiceoversFromCode(cfg.code)
    : new Map<string, string>();
  const inlineFallbackList = astNarration.astValid
    ? (astNarration.inlineCalls || []).map((c) => c.text).filter(Boolean)
    : [];

  const getBlockTexts = (blkId: string): string[] => {
    if (astNarration.astValid) {
      const fromAst = astNarration.byBlock?.[blkId];
      if (Array.isArray(fromAst) && fromAst.length > 0) {
        return fromAst.map((t) => t.trim()).filter(Boolean);
      }
      const blkIdxNum = Number.parseInt(blkId, 10);
      if (Number.isFinite(blkIdxNum) && inlineFallbackList[blkIdxNum]) {
        return [inlineFallbackList[blkIdxNum].trim()];
      }
      return [];
    }
    const fromRegex = regexBlockVoiceovers.get(blkId);
    return fromRegex ? [fromRegex.trim()] : [];
  };

  const chapterWavs: Buffer[] = [];
  const durationsByText: Record<string, number> = {};
  const chapterScriptParts: string[] = [];

  if (cfg.voiceoverEnabled && chapterItem.blocks.length > 0) {
    try {
      const vsModel = normalizeVoiceStudioModel(
        cfg.voiceStudioModel || process.env.VOICE_STUDIO_MODEL || DEFAULT_VOICE_STUDIO_MODEL
      );
      const vsVoice = normalizeVoiceStudioVoice(cfg.voiceStudioVoice);
      const chPolicy = normalizeVoiceLimitPolicy(cfg.voiceLimitPolicy ?? job.voiceLimitPolicy);
      const chPolicyFlags = getVoiceFallbackPolicy(chPolicy);
      let chEngine: VoiceEngineId = normalizeVoiceEngine(cfg.voiceEngine || DEFAULT_VOICE_ENGINE);
      if (chEngine === 'auto' || chEngine === 'voice_studio') {
        const vsProbe = await checkVoiceStudioStatus(cfg.voiceStudioUrl, { timeoutMs: 1600 });
        if (vsProbe.available) {
          chEngine = 'voice_studio';
        } else {
          chEngine =
            chPolicyFlags.allowFallback && isGeminiTtsCooldownActive(cfg.apiKeyEnvName ?? job.apiKeyEnvName)
              ? 'neural_backup'
              : 'gemini';
        }
      }

      let anyRealAudio = false;
      for (const blkId of chapterItem.blocks) {
        const blockTexts = getBlockTexts(blkId);
        for (const text of blockTexts) {
          if (!text) continue;
          chapterScriptParts.push(text);

          const ttsRes = await synthesizeVoiceoverWav({
            script: text,
            voiceName: cfg.voiceoverVoice,
            voiceoverLanguage: cfg.voiceoverLanguage,
            voiceSpeed: normSpeed,
            voiceLimitPolicy: chPolicy,
            apiKeyEnvName: cfg.apiKeyEnvName ?? job.apiKeyEnvName,
            voiceEngine: chEngine,
            voiceStudioUrl: cfg.voiceStudioUrl,
            voiceStudioModel: vsModel,
            voiceStudioVoice: vsVoice,
            ttsNumberMode: ttsNumMode,
          });
          if (ttsRes.usedFallback && ttsRes.warning && !job.voiceoverWarning) {
            job.voiceoverWarning = ttsRes.warning;
            pushJobLog(job, `[Chapter ${chapterItem.id}] ${ttsRes.warning}`);
          }
          if (ttsRes.engineUsed === 'edge-tts' || ttsRes.engineUsed === 'gtts') {
            chEngine = 'neural_backup';
          }
          const hasRealWav =
            !ttsRes.isSilentFallback &&
            ttsRes.wavBuffer.length > 44 &&
            !isWavBufferSilent(ttsRes.wavBuffer);
          if (hasRealWav) {
            anyRealAudio = true;
          }
          const spokenTxt = convertNumbersAndMathSpeechToEnglish(text);
          const probedDur = hasRealWav ? await probeWavBufferDurationWithFfprobe(ttsRes.wavBuffer) : 0;
          const devaCount = (spokenTxt.match(/[\u0904-\u0939\u0958-\u0961]/g) || []).length;
          const estDur = Math.max(2.0, spokenTxt.split(/\s+/).length / (2.0 * normSpeed), devaCount / (8.5 * normSpeed));
          const voSource: 'wav' | 'estimate' = probedDur > 0.05 ? 'wav' : 'estimate';
          const finalDur = Number((voSource === 'wav' ? probedDur : estDur).toFixed(3));
          if (voSource === 'estimate') {
            job.voiceoverWarning = VOICEOVER_ESTIMATE_WARNING;
          }
          pushJobLog(job, formatVoMeasurementLog(normVoKey(text), finalDur, voSource));
          recordChapterVoDur(durationsByText, text, finalDur);
          chapterWavs.push(ttsRes.wavBuffer);
        }
      }
      if (anyRealAudio && chapterWavs.length > 0) {
        job.hasVoiceover = true;
      } else if (chapterWavs.length > 0) {
        job.voiceoverWarning = VOICEOVER_ESTIMATE_WARNING;
      }
    } catch (voErr: unknown) {
      if (isVoiceQuotaPausedError(voErr)) {
        throw voErr;
      }
      const msg = voErr instanceof Error ? voErr.message : 'Chapter voiceover failed';
      for (const blkId of chapterItem.blocks) {
        for (const text of getBlockTexts(blkId)) {
          const spokenTxt = convertNumbersAndMathSpeechToEnglish(text);
          const devaCount = (spokenTxt.match(/[\u0904-\u0939\u0958-\u0961]/g) || []).length;
          const estDur = Number(
            Math.max(2.0, spokenTxt.split(/\s+/).length / (2.0 * normSpeed), devaCount / (8.5 * normSpeed)).toFixed(3)
          );
          pushJobLog(job, formatVoMeasurementLog(normVoKey(text), estDur, 'estimate'));
          recordChapterVoDur(durationsByText, text, estDur);
        }
      }
      job.voiceoverWarning = VOICEOVER_ESTIMATE_WARNING;
      pushJobLog(job, `[Chapter ${chapterItem.id}] Voiceover warning (${VOICEOVER_ESTIMATE_WARNING}): ${msg}`);
      chapterWavs.length = 0;
    }
  }

  const childExternalId = `${job.jobId}:ch:${safeChId}`;
  const renderRes = await executeManimRender({
    externalJobId: childExternalId,
    code: chapterCode,
    sceneName: cfg.sceneName,
    resolution: cfg.resolution,
    fps: cfg.fps,
    fastPreview: cfg.fastPreview,
    orientation: cfg.orientation,
    includeBrandingOutro: isLastChapter && cfg.includeBrandingOutro,
    separateOutro: isLastChapter && cfg.voiceoverEnabled && cfg.includeBrandingOutro && cfg.resolution !== '360p',
    colorPalette: cfg.colorPalette,
    textScale: cfg.textScale,
    objectScale: cfg.objectScale,
    watermark: cfg.watermark,
    watermarkPhaseSec,
    voiceoverDurationsByText: Object.keys(durationsByText).length > 0 ? durationsByText : undefined,
    totalBlocks: Math.max(1, chapterItem.blocks.length),
    onSyncBlock: ({ block }) => {
      if (job.cancelled) return;
      chapterItem.lastSyncBlock = block;
      job.lastSyncBlock = block;
      job.mayBeStuck = false;
      job.stallElapsedSec = undefined;
      const done = (job.chapters || []).filter((c) => c.status === 'completed').length;
      const blkPos = Math.max(0, chapterItem.blocks.indexOf(String(block)));
      const chFraction = chapterItem.blocks.length > 0 ? (blkPos + 1) / chapterItem.blocks.length : 0.5;
      const pct = Math.min(92, Math.max(8, Math.round(8 + ((done + chFraction) / totalChapters) * 84)));
      job.progress = {
        stage: `Chapter ${chapterItem.id}`,
        current: done + 1,
        total: totalChapters,
        percent: pct,
      };
      job.statusLabel = `Chapter ${chapterItem.id} (${chapterItem.title}) — block ${blkPos + 1}/${Math.max(1, chapterItem.blocks.length)}`;
    },
    onStall: (idleSec) => {
      if (job.cancelled) return;
      job.mayBeStuck = true;
      job.stallElapsedSec = idleSec;
      job.statusLabel = `Chapter ${chapterItem.id} may be stuck (no output for ${idleSec}s)`;
    },
    onLog: (line) => {
      job.mayBeStuck = false;
      pushJobLog(job, `[Ch ${chapterItem.id}] ${line}`);
    },
  });

  chapterItem.logs = renderRes.detailedLogs || renderRes.logs;
  appendJobRenderLogs(job, 1, `${cfg.sceneName} [Chapter ${chapterItem.id}]`, chapterItem.logs);

  if (renderRes.cancelled || job.cancelled) {
    chapterItem.status = 'cancelled';
    chapterItem.error = 'Chapter render cancelled by user.';
    return false;
  }

  if (!renderRes.success || !renderRes.mp4Path) {
    chapterItem.status = 'failed';
    chapterItem.error = renderRes.error || `Chapter ${chapterItem.id} failed to render.`;
    pushJobLog(job, `[Chapter ${chapterItem.id}] Failed: ${chapterItem.error}`);
    return false;
  }

  // Per-chapter clips are ALWAYS clean/unwatermarked; watermark is applied once after joining all chapters.
  let chapterMainDurationSec: number | undefined = renderRes.mainDurationSec;
  try {
    if (chapterWavs.length > 0) {
      const mergedWav = await concatWavBuffers(chapterWavs, 0);
      let outroWav: Buffer | undefined;
      if (isLastChapter && cfg.includeBrandingOutro && cfg.narrateBrandingOutro !== false && renderRes.outroMp4Path) {
        const chPolicyOutro = normalizeVoiceLimitPolicy(cfg.voiceLimitPolicy ?? job.voiceLimitPolicy);
        const chResolvedOutroEngine = normalizeVoiceEngine(cfg.voiceEngine || DEFAULT_VOICE_ENGINE);
        outroWav = await getOrSynthesizeOutroWav(
          cfg.voiceoverLanguage,
          cfg.voiceoverVoice,
          normSpeed,
          (m) => pushJobLog(job, m),
          {
            voiceEngine: chResolvedOutroEngine === 'auto' ? undefined : chResolvedOutroEngine,
            voiceStudioUrl: cfg.voiceStudioUrl,
            voiceStudioModel: cfg.voiceStudioModel,
            voiceStudioVoice: cfg.voiceStudioVoice,
            voiceLimitPolicy: chPolicyOutro,
            apiKeyEnvName: cfg.apiKeyEnvName ?? job.apiKeyEnvName,
          }
        );
      }
      const chMux = await muxSyncedLessonAndOutro({
        mp4Path: renderRes.mp4Path,
        outroMp4Path: renderRes.outroMp4Path,
        lessonWav: mergedWav,
        outroWav,
        onLog: (l) => pushJobLog(job, `[Ch ${chapterItem.id}] ${l}`),
      });
      if (isLastChapter && cfg.includeBrandingOutro && renderRes.outroMp4Path && chMux.mainDurationSec) {
        chapterMainDurationSec = chMux.mainDurationSec;
      }
    } else if (renderRes.outroMp4Path) {
      const cRes = await concatMainAndOutroWithoutAudio(renderRes.mp4Path, renderRes.outroMp4Path).catch(() => ({}) as { mainDurationSec?: number });
      if (cRes.mainDurationSec) chapterMainDurationSec = cRes.mainDurationSec;
    }
  } finally {
    if (renderRes.outroMp4Path) {
      await fs.rm(renderRes.outroMp4Path, { force: true }).catch(() => {});
    }
  }

  const chapterFilename = `${job.jobId}_ch_${safeChId}.mp4`;
  const chapterMediaPath = path.join(MEDIA_DIR, chapterFilename);
  await fs.mkdir(MEDIA_DIR, { recursive: true });
  await fs.copyFile(renderRes.mp4Path, chapterMediaPath);

  // Clean temporary single-chapter media file created by executeManimRender so MEDIA_DIR stays tidy
  if (renderRes.mp4Path !== chapterMediaPath) {
    await fs.rm(renderRes.mp4Path, { force: true }).catch(() => {});
  }

  const chDur = await manimTesting.probeMediaDurationSec(chapterMediaPath);
  chapterItem.status = 'completed';
  chapterItem.mp4Path = chapterMediaPath;
  chapterItem.videoUrl = `/api/media/${chapterFilename}`;
  chapterItem.filename = sanitizeFilename(`${cfg.title || cfg.sceneName}_ch${safeChId}`, cfg.resolution);
  chapterItem.durationSec = chDur > 0 ? Number(chDur.toFixed(2)) : chapterItem.estVideoSeconds;
  chapterItem.mainDurationSec =
    chapterMainDurationSec && chapterMainDurationSec > 0
      ? Number(chapterMainDurationSec.toFixed(3))
      : chapterItem.durationSec;
  pushJobLog(job, `[Chapter ${chapterItem.id}] Completed (${chapterItem.durationSec}s).`);
  return true;
}

async function finalizeJoinedChapterVideo(job: RenderJobState, cfg: ChapterRenderPayload): Promise<void> {
  const chapters = job.chapters || [];
  if (chapters.length === 0 || chapters.some((c) => c.status !== 'completed' || !c.mp4Path)) {
    const failedCh = chapters.find((c) => c.status === 'failed');
    job.status = job.cancelled ? 'cancelled' : 'failed';
    job.statusLabel = job.cancelled ? 'Cancelled' : 'Chapter render failed';
    if (failedCh) {
      job.error = `Chapter ${failedCh.id} (${failedCh.title}) failed: ${failedCh.error || 'Unknown error'}. Click "Retry Chapter ${failedCh.id}" to resume without re-rendering completed chapters.`;
    }
    if (!job.cancelled) {
      await recordLibraryRenderFailure(job, job.error || 'Chapter render failed.');
    }
    return;
  }

  job.status = 'finalising';
  job.statusLabel = 'Joining rendered chapters cleanly';
  pushJobLog(job, `[Chapters] Joining ${chapters.length} chapters with ffmpeg...`);

  const joinedFilename = `${job.jobId}.mp4`;
  const joinedPath = path.join(MEDIA_DIR, joinedFilename);
  const joinRes = await concatenateChapterVideos({
    chapters: chapters.map((c) => ({
      id: c.id,
      title: c.title,
      mp4Path: c.mp4Path!,
    })),
    outMp4Path: joinedPath,
  });

  // Compute total main lesson duration BEFORE outro so watermark disappears on the closing outro
  const lastCh = chapters[chapters.length - 1];
  let maxMainDurationSec: number | undefined;
  if (
    cfg.includeBrandingOutro &&
    lastCh &&
    typeof lastCh.mainDurationSec === 'number' &&
    typeof lastCh.durationSec === 'number' &&
    lastCh.mainDurationSec < lastCh.durationSec - 0.15
  ) {
    let mainSum = 0;
    for (let idx = 0; idx < chapters.length - 1; idx++) {
      mainSum += Math.max(0, Number(chapters[idx].durationSec ?? 0));
    }
    mainSum += lastCh.mainDurationSec;
    if (mainSum > 0) {
      maxMainDurationSec = Number(mainSum.toFixed(3));
    }
  }

  // Apply watermark ONCE across the entire continuous timeline (never per-chapter)
  job.statusLabel = 'Applying watermark & finalising joined video';
  await applyCornerWatermarkToFinalMp4({
    mp4Path: joinedPath,
    watermark: cfg.watermark,
    maxMainDurationSec,
    onLog: (line) => pushJobLog(job, line),
  }).catch((wmErr) => {
    pushJobLog(job, `[Watermark] Warning: ${wmErr instanceof Error ? wmErr.message : 'could not apply watermark'}`);
  });

  const markers = joinRes.markers.map((m) => {
    const ch = chapters.find((c) => c.id === m.id);
    return {
      ...m,
      videoUrl: ch?.videoUrl,
      filename: ch?.filename,
    };
  });

  const effectiveFps = getResolutionSpec(cfg.resolution, cfg.orientation, cfg.fps).fps;
  const downloadName = resolveJobDownloadFilename(job, cfg.title || cfg.sceneName, cfg.resolution, effectiveFps);
  job.videoUrl = `/api/media/${joinedFilename}`;
  job.filename = downloadName;
  job.resolution = cfg.resolution;
  job.fps = effectiveFps;
  job.chapterMarkers = markers;
  job.progress = { stage: 'Completed', current: chapters.length, total: chapters.length, percent: 100 };

  const storedChapters: ChapterSpec[] = chapters.map((c) => ({
    id: c.id,
    title: c.title,
    blocks: c.blocks,
    est_video_seconds: c.estVideoSeconds,
    est_render_seconds: c.estRenderSeconds,
  }));

  const builtEditor = await buildEditorAssetsAndStateForProject({
    projectId: job.jobId,
    mainMp4Path: joinedPath,
    orientation: cfg.orientation,
    fps: effectiveFps,
    segmentTimeline: markers.map((m, idx) => ({
      index: idx,
      startSec: m.startSec,
      endSec: m.endSec,
    })),
    voiceName: job.voiceoverVoice,
    voiceLanguage: job.voiceoverLanguage,
    voiceSpeed: job.voiceoverSpeed,
    ttsNumberMode: cfg.ttsNumberMode,
    maxMainDurationSec,
  }).catch(() => undefined);

  await saveProject({
    id: job.jobId,
    title: cfg.title || cfg.sceneName,
    mode: cfg.mode,
    prompt: cfg.prompt,
    sceneClassName: cfg.sceneName,
    pythonCode: cfg.code,
    videoUrl: job.videoUrl,
    filename: downloadName,
    orientation: cfg.orientation,
    resolution: cfg.resolution,
    fps: effectiveFps,
    hasVoiceover: job.hasVoiceover,
    voiceoverVoice: job.voiceoverVoice,
    voiceoverLanguage: job.voiceoverLanguage,
    voiceoverSpeed: job.voiceoverSpeed,
    voiceoverSpeedVersion: 2,
    voiceoverScript: job.voiceoverScript,
    voiceEngine: job.voiceEngine,
    voiceStudioModel: job.voiceStudioModel,
    voiceStudioVoice: job.voiceStudioVoice,
    ttsNumberMode: cfg.ttsNumberMode,
    includeBrandingOutro: cfg.includeBrandingOutro,
    colorPalette: cfg.colorPalette,
    textScale: cfg.textScale,
    objectScale: cfg.objectScale,
    watermark: cfg.watermark,
    chapters: storedChapters,
    chapterMarkers: markers,
    ...(job.libraryItemId ? { libraryItemId: job.libraryItemId } : {}),
    ...(job.libraryVersionId ? { libraryVersionId: job.libraryVersionId } : {}),
    ...(job.libraryItemName ? { libraryItemName: job.libraryItemName } : {}),
    ...(builtEditor ? { timingUrl: builtEditor.timingUrl, editor: builtEditor.editor } : {}),
    createdAt: new Date().toISOString(),
  });

  const totalDur =
    markers.length > 0 ? markers[markers.length - 1].endSec : chapters.reduce((s, c) => s + (c.durationSec || 0), 0);

  await recordLibraryRenderSuccess(job, {
    videoUrl: job.videoUrl,
    filename: downloadName,
    timingUrl: builtEditor?.timingUrl,
    timingData: builtEditor?.timing,
    durationSec: totalDur > 0 ? Number(totalDur.toFixed(2)) : undefined,
    sceneClassName: cfg.sceneName,
  });

  job.status = 'completed';
  job.statusLabel = 'Completed';
}

function computeChapterPhaseSec(
  allChapters: ChapterJobItem[],
  targetChapterId: string
): number {
  let acc = 0;
  for (const ch of allChapters) {
    if (ch.id === targetChapterId) break;
    acc += Math.max(0, Number(ch.durationSec ?? ch.estVideoSeconds ?? 0));
  }
  return Number(acc.toFixed(3));
}

async function runChaptersRenderJob(job: RenderJobState, cfg: ChapterRenderPayload): Promise<void> {
  try {
    await ensureLibraryVersionForJob(job, {
      code: cfg.code,
      label: 'render',
      note: `Chapter render started (${cfg.resolution})`,
      sceneName: cfg.sceneName,
      title: cfg.libraryName || cfg.title || cfg.sceneName,
      orientation: cfg.orientation,
      language: cfg.voiceoverLanguage,
      source: cfg.mode === 'text' ? 'ai-generated' : 'pasted',
      libraryItemId: cfg.libraryItemId,
      libraryName: cfg.libraryName,
      librarySeries: cfg.librarySeries,
      libraryPartNo: cfg.libraryPartNo,
      libraryPartOf: cfg.libraryPartOf,
      voiceSettings: {
        voiceoverEnabled: cfg.voiceoverEnabled,
        voiceoverLanguage: cfg.voiceoverLanguage,
        voiceoverVoice: cfg.voiceoverVoice,
        voiceoverSpeed: normalizeVoiceSpeed(cfg.voiceoverSpeed),
        ttsNumberMode: cfg.ttsNumberMode,
        voiceEngine: cfg.voiceEngine,
        voiceStudioModel: cfg.voiceStudioModel,
        voiceStudioVoice: cfg.voiceStudioVoice,
        includeBrandingOutro: cfg.includeBrandingOutro,
        colorPalette: cfg.colorPalette,
        watermark: cfg.watermark,
        prompt: cfg.prompt,
      },
    });

    const chapters = job.chapters || [];
    const phaseRefList = cfg.allChaptersForPhase && cfg.allChaptersForPhase.length > 0 ? cfg.allChaptersForPhase : chapters;
    const maxParallel = cfg.parallel
      ? Math.max(1, getRenderReliabilityConfig().MAX_PARALLEL_RENDERS)
      : 1;

    if (maxParallel <= 1) {
      for (let i = 0; i < chapters.length; i++) {
        if (job.cancelled) break;
        const phaseSec = computeChapterPhaseSec(phaseRefList, chapters[i].id);
        const ok = await executeSingleChapter(job, cfg, chapters[i], i === chapters.length - 1, phaseSec);
        if (!ok && !job.cancelled) {
          await finalizeJoinedChapterVideo(job, cfg);
          return;
        }
      }
    } else {
      let nextIdx = 0;
      const runWorker = async () => {
        while (nextIdx < chapters.length && !job.cancelled) {
          const i = nextIdx++;
          const phaseSec = computeChapterPhaseSec(phaseRefList, chapters[i].id);
          await executeSingleChapter(job, cfg, chapters[i], i === chapters.length - 1, phaseSec);
        }
      };
      await Promise.all(
        Array.from({ length: Math.min(maxParallel, chapters.length) }, () => runWorker())
      );
    }

    if (job.cancelled) {
      job.status = 'cancelled';
      job.statusLabel = 'Cancelled';
      return;
    }

    await finalizeJoinedChapterVideo(job, cfg);
  } catch (err: unknown) {
    if (isVoiceQuotaPausedError(err)) {
      job.status = 'voice_paused';
      job.pauseReason = err.reason;
      job.isDailyQuota = err.isDailyQuota;
      job.retryAtMs = err.retryAtMs;
      job.resumeNepalTime = err.retryAtMs ? formatNepalTime(err.retryAtMs) : undefined;
      const reasonShort = err.isDailyQuota ? 'daily quota reached' : 'rate limit';
      const resumeLabel = job.resumeNepalTime ? ` · resumes about ${job.resumeNepalTime} (Nepal time)` : '';
      job.statusLabel = `Chapter voice paused: ${reasonShort}${resumeLabel}`;
      pushJobLog(job, `[VoicePause] ${job.statusLabel} (${err.reason})`);
      return;
    }
    job.status = 'failed';
    job.statusLabel = 'Failed';
    job.error = err instanceof Error ? err.message : 'Unexpected chapter render error.';
    await recordLibraryRenderFailure(job, job.error);
  }
}

async function retryFailedChapter(
  job: RenderJobState,
  cfg: ChapterRenderPayload,
  chapterId: string
): Promise<void> {
  try {
    const chapters = job.chapters || [];
    const idx = chapters.findIndex((c) => c.id === chapterId);
    if (idx === -1) return;
    job.cancelled = false;
    job.error = undefined;
    job.mayBeStuck = false;
    job.stallElapsedSec = undefined;

    const phaseRefList = cfg.allChaptersForPhase && cfg.allChaptersForPhase.length > 0 ? cfg.allChaptersForPhase : chapters;
    const phaseSec = computeChapterPhaseSec(phaseRefList, chapters[idx].id);
    await executeSingleChapter(job, cfg, chapters[idx], idx === chapters.length - 1, phaseSec);
    if (job.cancelled) {
      job.status = 'cancelled';
      job.statusLabel = 'Cancelled';
      return;
    }
    await finalizeJoinedChapterVideo(job, cfg);
  } catch (err: unknown) {
    if (isVoiceQuotaPausedError(err)) {
      job.status = 'voice_paused';
      job.pauseReason = err.reason;
      job.isDailyQuota = err.isDailyQuota;
      job.retryAtMs = err.retryAtMs;
      job.resumeNepalTime = err.retryAtMs ? formatNepalTime(err.retryAtMs) : undefined;
      const reasonShort = err.isDailyQuota ? 'daily quota reached' : 'rate limit';
      const resumeLabel = job.resumeNepalTime ? ` · resumes about ${job.resumeNepalTime} (Nepal time)` : '';
      job.statusLabel = `Chapter voice paused: ${reasonShort}${resumeLabel}`;
      pushJobLog(job, `[VoicePause] ${job.statusLabel} (${err.reason})`);
      return;
    }
    job.status = 'failed';
    job.statusLabel = 'Failed';
    job.error = err instanceof Error ? err.message : 'Failed to retry chapter.';
    await recordLibraryRenderFailure(job, job.error);
  }
}

async function startServer() {
  await ensureStorageDirectories();
  await fs.mkdir(MEDIA_DIR, { recursive: true });
  const app = express();
  const defaultJsonParser = express.json({ limit: '4mb' });
  app.use((req, res, next) => {
    if (
      req.path === '/api/notebook/import' ||
      req.path === '/api/library/import' ||
      req.path === '/api/editor/upload-music' ||
      req.path === '/api/editor/upload-voice' ||
      req.path === '/api/editor/create-from-video' ||
      req.path === '/api/editor/upload-video-clip'
    ) {
      next();
      return;
    }
    defaultJsonParser(req, res, next);
  });

  app.get('/api/health', async (req, res) => {
    if (req.query.wait === '1') {
      await waitForManimSetupStep(12000);
    }
    const env = await checkManimEnvironment();
    res.json({ ok: true, ...env, config: getRenderReliabilityConfig() });
  });

  app.get('/api/config', (_req, res) => {
    res.json({
      config: getRenderReliabilityConfig(),
      presets: RENDER_QUALITY_PRESETS,
    });
  });

  app.post('/api/config', (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const updated = updateRenderReliabilityConfig({
      ...(body.RENDER_TIMEOUT_SEC !== undefined ? { RENDER_TIMEOUT_SEC: Number(body.RENDER_TIMEOUT_SEC) } : {}),
      ...(body.MAX_PARALLEL_RENDERS !== undefined
        ? { MAX_PARALLEL_RENDERS: Number(body.MAX_PARALLEL_RENDERS) }
        : {}),
      ...(body.STALL_SECONDS !== undefined ? { STALL_SECONDS: Number(body.STALL_SECONDS) } : {}),
      ...(body.CHAPTER_TARGET_SECONDS !== undefined
        ? { CHAPTER_TARGET_SECONDS: Number(body.CHAPTER_TARGET_SECONDS) }
        : {}),
      ...(body.DEFAULT_QUALITY !== undefined
        ? { DEFAULT_QUALITY: body.DEFAULT_QUALITY as 'quick' | 'preview' | 'final' }
        : {}),
      ...(typeof body.MATH_FONT_PREFERENCE === 'string'
        ? { MATH_FONT_PREFERENCE: body.MATH_FONT_PREFERENCE }
        : {}),
    });
    res.json({ config: updated, presets: RENDER_QUALITY_PRESETS });
  });

  app.get('/api/render/doctor', async (req, res) => {
    const rawUrl = typeof req.query.voiceStudioUrl === 'string' ? req.query.voiceStudioUrl : undefined;
    const configuredEngine =
      typeof req.query.voiceEngine === 'string' ? req.query.voiceEngine : DEFAULT_VOICE_ENGINE;
    const policy = normalizeVoiceLimitPolicy(req.query.policy);
    const force = req.query.refresh === '1';

    const voiceStudio = await checkVoiceStudioStatus(rawUrl, { force });
    const quota = getVoiceQuotaStatus();
    const geminiCooldown = quota.dailyExhausted;
    let voiceAvailable = true;
    let voiceDetail =
      policy === 'pause'
        ? 'Gemini TTS ready (pauses cleanly if daily limit is reached)'
        : policy === 'silent'
          ? 'Gemini TTS ready (renders silent if limit is reached)'
          : 'Edge Neural & Gemini TTS backup ready';
    if (configuredEngine === 'voice_studio') {
      voiceAvailable = voiceStudio.available;
      voiceDetail = voiceStudio.available
        ? `VoiceStudio connected (${voiceStudio.voices.length} voices)`
        : voiceStudio.statusLabel || 'VoiceStudio offline';
    } else if (configuredEngine === 'gemini') {
      voiceAvailable = !geminiCooldown;
      if (geminiCooldown) {
        const resumeNepal = quota.retryAtMs ? formatNepalTime(quota.retryAtMs) : '';
        const resumeStr = resumeNepal ? ` · resumes about ${resumeNepal} (Nepal time)` : '';
        voiceDetail =
          policy === 'pause'
            ? `Gemini quota reached — jobs will pause${resumeStr}`
            : policy === 'silent'
              ? `Gemini quota reached — renders will be silent${resumeStr}`
              : `Gemini quota reached — Edge Neural backup active${resumeStr}`;
      } else {
        voiceDetail = 'Gemini TTS ready';
      }
    } else if (voiceStudio.available) {
      voiceDetail = `VoiceStudio connected (${voiceStudio.voices.length} voices)`;
    } else if (geminiCooldown) {
      const resumeNepal = quota.retryAtMs ? formatNepalTime(quota.retryAtMs) : '';
      const resumeStr = resumeNepal ? ` · resumes about ${resumeNepal} (Nepal time)` : '';
      voiceDetail =
        policy === 'pause'
          ? `Gemini quota reached — jobs will pause${resumeStr}`
          : policy === 'silent'
            ? `Gemini quota reached — renders will be silent${resumeStr}`
            : `Gemini quota reached — Edge Neural backup active${resumeStr}`;
    }

    const report = await runRenderDoctor({
      force,
      voiceStatus: {
        configuredEngine,
        available: voiceAvailable,
        detail: voiceDetail,
      },
    });
    res.json(report);
  });

  app.get('/api/health/voice', (req, res) => {
    const policy = normalizeVoiceLimitPolicy(req.query.policy);
    const keyEnvName = typeof req.query.keyEnv === 'string' && req.query.keyEnv.trim() ? req.query.keyEnv.trim() : undefined;
    const quota = getVoiceQuotaStatus(keyEnvName);
    const resumeNepal = quota.retryAtMs ? formatNepalTime(quota.retryAtMs) : '';
    const resumeStr = resumeNepal ? ` · resumes about ${resumeNepal} (Nepal time)` : '';
    let statusLabel = 'Gemini TTS ready';
    let ok = true;
    if (quota.dailyExhausted) {
      if (policy === 'pause') {
        ok = false;
        statusLabel = `Gemini quota reached — jobs will pause${resumeStr}`;
      } else if (policy === 'silent') {
        ok = false;
        statusLabel = `Gemini quota reached — jobs will render silent${resumeStr}`;
      } else {
        statusLabel = `Gemini quota reached — Edge Neural backup active${resumeStr}`;
      }
    }
    res.json({
      ok,
      policy,
      statusLabel,
      ...quota,
      configuredKeySlots: listConfiguredGeminiKeyEnvNames(),
    });
  });

  app.get('/api/voice/keys', (_req, res) => {
    res.json({ keys: listConfiguredGeminiKeyEnvNames() });
  });

  app.post('/api/voice/estimate', async (req, res) => {
    try {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const speed = normalizeVoiceSpeed(body.voiceoverSpeed ?? body.speed);
      let scripts: string[] = [];
      if (Array.isArray(body.scripts)) {
        scripts = body.scripts.map((s) => String(s || '')).filter((s) => s.trim().length > 0);
      } else if (typeof body.code === 'string' && body.code.trim()) {
        const extracted = await extractEmbeddedNarrationFromCode(body.code, []).catch(() => null);
        if (extracted && extracted.fullScript) {
          scripts = [extracted.fullScript];
        }
      }
      res.json(estimateTtsCost(scripts, speed));
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to estimate voice cost.' });
    }
  });

  // v17: Daily voice request usage counter (resets at midnight Asia/Kathmandu)
  app.get('/api/voice/usage', async (req, res) => {
    try {
      const limit = normalizeDailyVoiceRequestLimit(req.query.dailyLimit ?? DEFAULT_DAILY_VOICE_REQUEST_LIMIT);
      const snapshot = await getDailyVoiceUsage(limit);
      res.json(snapshot);
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load voice usage.' });
    }
  });

  // v17: Preview exact request count & char count WITHOUT calling Gemini
  app.post('/api/voice/preview-requests', async (req, res) => {
    try {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const mode = normalizeVoiceRequestMode(body.voiceRequestMode ?? body.mode ?? DEFAULT_VOICE_REQUEST_MODE);
      const dailyLimit = normalizeDailyVoiceRequestLimit(body.dailyVoiceLimit ?? body.dailyLimit ?? DEFAULT_DAILY_VOICE_REQUEST_LIMIT);
      const voice = normalizeVoice(body.voiceoverVoice ?? body.voice);
      const language = normalizeVoiceLanguage(body.voiceoverLanguage ?? body.language);
      const speed = normalizeVoSpeed(body.voiceoverSpeed ?? body.speed);
      const ttsNumMode = normalizeTtsNumberMode(body.ttsNumberMode);
      const engine = normalizeVoiceEngine(body.voiceEngine);
      const persona = normalizeVoicePersona(voice);
      const style = buildVoiceStyleHint(persona, language);

      let scenes: Array<{ sceneIndex: number; text: string }> = [];
      if (Array.isArray(body.scenes)) {
        scenes = body.scenes
          .map((s, idx) => ({
            sceneIndex: typeof (s as { sceneIndex?: unknown })?.sceneIndex === 'number' ? Number((s as { sceneIndex: number }).sceneIndex) : idx,
            text: String((s as { text?: unknown; narration?: unknown })?.text ?? (s as { narration?: unknown })?.narration ?? '').trim(),
          }))
          .filter((s) => s.text.length > 0);
      } else if (Array.isArray(body.scripts)) {
        scenes = body.scripts
          .map((s, idx) => ({ sceneIndex: idx, text: String(s || '').trim() }))
          .filter((s) => s.text.length > 0);
      } else if (typeof body.script === 'string' && body.script.trim()) {
        scenes = [{ sceneIndex: 0, text: body.script.trim() }];
      } else if (typeof body.code === 'string' && body.code.trim()) {
        const segs = await analyzeManimSegments(body.code, String(body.sceneName || ''), 8).catch(() => []);
        const extracted = await extractEmbeddedNarrationFromCode(body.code, segs, String(body.sceneName || '')).catch(() => null);
        if (extracted && Object.keys(extracted.perSegment || {}).length > 0) {
          scenes = segs
            .map((seg, i) => ({
              sceneIndex: seg.index ?? i,
              text: String(extracted.perSegment[seg.index] || '').trim(),
            }))
            .filter((s) => s.text.length > 0);
        } else if (extracted?.fullScript?.trim()) {
          scenes = [{ sceneIndex: 0, text: extracted.fullScript.trim() }];
        } else if (segs.length > 0) {
          // Estimate ~120 chars per un-narrated scene when Python has no embedded voiceover text
          scenes = segs.map((seg, i) => ({
            sceneIndex: seg.index ?? i,
            text: 'Now observe this mathematical step carefully as the diagram updates.',
          }));
        }
      }

      const preview = await previewVoiceRequestPlan(scenes, {
        mode,
        maxChars: VOICE_BLOCK_MAX_CHARS,
        voice: `${persona}:${engine}:${speed.toFixed(2)}:${ttsNumMode}`,
        language,
        style,
      });
      const usage = await getDailyVoiceUsage(dailyLimit);
      const enoughQuota = engine === 'neural_backup' || engine === 'voice_studio' || preview.uncachedRequestCount <= usage.remainingToday;

      res.json({
        ...preview,
        usedToday: usage.usedRequests,
        dailyLimit: usage.dailyLimit,
        remainingToday: usage.remainingToday,
        dateKey: usage.dateKey,
        nextResetMs: usage.nextResetMs,
        nextResetNepalTime: usage.nextResetNepalTime,
        enoughQuota,
        message: enoughQuota
          ? `This video needs ${preview.uncachedRequestCount} voice request${preview.uncachedRequestCount === 1 ? '' : 's'} (about ${preview.charCount} characters).`
          : NOT_ENOUGH_VOICE_REQUESTS_MSG,
      });
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to preview voice request count.' });
    }
  });

  // v17: Sequential Voice Queue (max 10 videos, renders silent first, voices until daily limit, waits for tomorrow)
  let queueWorkerRunning = false;
  let queueAutoResumeTimer: NodeJS.Timeout | null = null;

  const scheduleQueueAutoResume = (retryAtMs: number) => {
    if (queueAutoResumeTimer) clearTimeout(queueAutoResumeTimer);
    const delayMs = Math.max(5_000, Math.min(24 * 60 * 60 * 1000, retryAtMs - Date.now() + 2_000));
    queueAutoResumeTimer = setTimeout(() => {
      queueAutoResumeTimer = null;
      void processVoiceQueue();
    }, delayMs);
    queueAutoResumeTimer.unref?.();
  };

  const processVoiceQueue = async (): Promise<void> => {
    if (queueWorkerRunning) return;
    queueWorkerRunning = true;
    try {
      while (true) {
        const items = await listVoiceQueue();
        const nextItem = items.find(
          (i) => i.status === 'pending' || i.status === 'waiting_tomorrow'
        );
        if (!nextItem) break;

        if (nextItem.status === 'waiting_tomorrow' && nextItem.retryAtMs && nextItem.retryAtMs > Date.now()) {
          scheduleQueueAutoResume(nextItem.retryAtMs);
          break;
        }

        const p = nextItem.payload;
        const dailyLimit = normalizeDailyVoiceRequestLimit(p.dailyVoiceLimit ?? DEFAULT_DAILY_VOICE_REQUEST_LIMIT);
        const mode = normalizeVoiceRequestMode(p.voiceRequestMode ?? DEFAULT_VOICE_REQUEST_MODE);
        const targetRes = normalizeVideoResolution(p.resolution, '480p');
        const targetFps = normalizeRenderFps(p.fps);
        const orientation = p.orientation === '9:16' ? '9:16' : '16:9';

        // Step 1: Render silent video first (if not already rendered)
        let cachedMp4 = nextItem.renderedMp4Path;
        let hasCachedMp4 = false;
        if (cachedMp4) {
          try {
            hasCachedMp4 = (await fs.stat(cachedMp4)).size > 0;
          } catch {
            hasCachedMp4 = false;
          }
        }
        if (!hasCachedMp4) {
          await updateVoiceQueueItem(nextItem.id, {
            status: 'rendering_silent',
            statusLabel: 'Rendering silent video',
          });
          const silentJob = createJob('python');
          await runDirectPythonJob(silentJob, {
            code: p.code,
            sceneName: p.sceneName || '',
            resolution: targetRes,
            fps: targetFps,
            fastPreview: targetRes === '360p' || targetRes === '480p',
            orientation,
            mode: 'python',
            title: nextItem.name,
            includeBrandingOutro: p.includeBrandingOutro !== false,
            narrateBrandingOutro: p.narrateBrandingOutro !== false,
            voiceoverEnabled: false,
            voiceoverVoice: normalizeVoice(p.voiceoverVoice),
            voiceoverLanguage: normalizeVoiceLanguage(p.voiceoverLanguage),
            voiceoverSpeed: normalizeVoSpeed(p.voiceoverSpeed),
            voiceEngine: normalizeVoiceEngine(p.voiceEngine),
            ttsNumberMode: normalizeTtsNumberMode(p.ttsNumberMode),
            voiceLimitPolicy: 'pause',
            voiceRequestMode: mode,
            dailyVoiceLimit: dailyLimit,
            autoCorrect: true,
            renderAsSlides: Boolean(p.renderAsSlides),
            skipProjectSave: false,
          });
          if (silentJob.status !== 'completed' || !silentJob.videoUrl) {
            await updateVoiceQueueItem(nextItem.id, {
              status: 'failed',
              statusLabel: 'Silent render failed',
              jobId: silentJob.jobId,
              error: silentJob.error || 'Could not render silent video.',
            });
            continue;
          }
          cachedMp4 = path.join(MEDIA_DIR, path.basename(silentJob.videoUrl));
          await updateVoiceQueueItem(nextItem.id, {
            jobId: silentJob.jobId,
            renderedMp4Path: cachedMp4,
            renderedVideoUrl: silentJob.videoUrl,
          });
        }

        // Step 2: Check today's remaining requests before starting voice
        const usage = await getDailyVoiceUsage(dailyLimit);
        const remainingNeeded = Math.max(0, nextItem.requestsNeeded - nextItem.requestsDone);
        const usesGemini = p.voiceEngine !== 'neural_backup' && p.voiceEngine !== 'voice_studio';
        if (usesGemini && remainingNeeded > 0 && usage.remainingToday <= 0) {
          const resetMs = computeNextKathmanduMidnightMs();
          await updateVoiceQueueItem(nextItem.id, {
            status: 'waiting_tomorrow',
            statusLabel: 'Waiting for tomorrow',
            retryAtMs: resetMs,
          });
          scheduleQueueAutoResume(resetMs);
          break;
        }

        await updateVoiceQueueItem(nextItem.id, {
          status: 'voicing',
          statusLabel: `Voicing (${nextItem.requestsDone}/${nextItem.requestsNeeded})`,
        });

        const voiceJob = createJob('python');
        voiceJob.voiceRequestMode = mode;
        voiceJob.dailyVoiceLimit = dailyLimit;
        await runDirectPythonJob(voiceJob, {
          code: p.code,
          sceneName: p.sceneName || '',
          resolution: targetRes,
          fps: targetFps,
          fastPreview: targetRes === '360p' || targetRes === '480p',
          orientation,
          mode: 'python',
          title: nextItem.name,
          includeBrandingOutro: p.includeBrandingOutro !== false,
          narrateBrandingOutro: p.narrateBrandingOutro !== false,
          voiceoverEnabled: true,
          voiceoverVoice: normalizeVoice(p.voiceoverVoice),
          voiceoverLanguage: normalizeVoiceLanguage(p.voiceoverLanguage),
          voiceoverSpeed: normalizeVoSpeed(p.voiceoverSpeed),
          voiceEngine: normalizeVoiceEngine(p.voiceEngine),
          voiceStudioUrl: normalizeVoiceStudioUrl(p.voiceStudioUrl),
          voiceStudioModel: p.voiceStudioModel ? normalizeVoiceStudioModel(p.voiceStudioModel) : undefined,
          voiceStudioVoice: p.voiceStudioVoice ? normalizeVoiceStudioVoice(p.voiceStudioVoice) : undefined,
          ttsNumberMode: normalizeTtsNumberMode(p.ttsNumberMode),
          voiceLimitPolicy: 'pause',
          voiceRequestMode: mode,
          dailyVoiceLimit: dailyLimit,
          apiKeyEnvName: p.apiKeyEnvName,
          autoCorrect: false,
          renderAsSlides: Boolean(p.renderAsSlides),
          skipRenderWithCachedMp4: Boolean(cachedMp4),
          cachedMp4Path: cachedMp4,
          cachedVideoUrl: nextItem.renderedVideoUrl,
        });

        if (voiceJob.status === 'voice_paused') {
          const resetMs = computeNextKathmanduMidnightMs();
          await updateVoiceQueueItem(nextItem.id, {
            status: 'waiting_tomorrow',
            statusLabel: 'Waiting for tomorrow',
            jobId: voiceJob.jobId,
            requestsDone: voiceJob.blocksDone ?? nextItem.requestsDone,
            retryAtMs: resetMs,
          });
          scheduleQueueAutoResume(resetMs);
          break;
        }
        if (voiceJob.status === 'completed') {
          await updateVoiceQueueItem(nextItem.id, {
            status: 'completed',
            statusLabel: 'Completed',
            jobId: voiceJob.jobId,
            requestsDone: Math.max(nextItem.requestsNeeded, voiceJob.blocksDone ?? nextItem.requestsNeeded),
            renderedVideoUrl: voiceJob.videoUrl || nextItem.renderedVideoUrl,
          });
        } else {
          await updateVoiceQueueItem(nextItem.id, {
            status: 'failed',
            statusLabel: voiceJob.statusLabel || 'Voice not generated',
            jobId: voiceJob.jobId,
            error: voiceJob.error || 'Voice not generated',
          });
        }
      }
    } finally {
      queueWorkerRunning = false;
    }
  };

  app.get('/api/voice/queue', async (req, res) => {
    try {
      const items = await listVoiceQueue();
      const rawLimit = Number(req.query.dailyLimit);
      const usage = await getDailyVoiceUsage(Number.isFinite(rawLimit) && rawLimit > 0 ? rawLimit : undefined);
      res.json({
        items: items.map((i) => ({
          id: i.id,
          name: i.name,
          requestsNeeded: i.requestsNeeded,
          requestsDone: i.requestsDone,
          charCount: i.charCount,
          status: i.status,
          statusLabel: i.statusLabel,
          jobId: i.jobId,
          renderedVideoUrl: i.renderedVideoUrl,
          error: i.error,
          retryAtMs: i.retryAtMs,
          createdAt: i.createdAt,
          updatedAt: i.updatedAt,
        })),
        maxItems: MAX_VOICE_QUEUE_ITEMS,
        usage,
      });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load voice queue.' });
    }
  });

  app.post('/api/voice/queue', async (req, res) => {
    try {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const code = String(body.code || '');
      if (!code.trim()) {
        res.status(400).json({ error: 'Python code is required to add to voice queue.' });
        return;
      }
      const sec = validatePythonSecurity(code);
      if (!sec.safe) {
        res.status(400).json({ error: sec.reason || 'Script rejected by security check.' });
        return;
      }
      const mode = normalizeVoiceRequestMode(body.voiceRequestMode ?? DEFAULT_VOICE_REQUEST_MODE);
      const dailyLimit = normalizeDailyVoiceRequestLimit(body.dailyVoiceLimit ?? DEFAULT_DAILY_VOICE_REQUEST_LIMIT);
      const voice = normalizeVoice(body.voiceoverVoice);
      const language = normalizeVoiceLanguage(body.voiceoverLanguage);
      const segs = await analyzeManimSegments(code, String(body.sceneName || ''), 8).catch(() => []);
      const extracted = await extractEmbeddedNarrationFromCode(code, segs, String(body.sceneName || '')).catch(() => null);
      const scenes =
        extracted && Object.keys(extracted.perSegment || {}).length > 0
          ? segs.map((s, i) => ({ sceneIndex: s.index ?? i, text: String(extracted.perSegment[s.index] || '').trim() })).filter((s) => s.text)
          : extracted?.fullScript?.trim()
            ? [{ sceneIndex: 0, text: extracted.fullScript.trim() }]
            : [];
      const persona = normalizeVoicePersona(voice);
      const preview = await previewVoiceRequestPlan(scenes, {
        mode,
        maxChars: VOICE_BLOCK_MAX_CHARS,
        voice: persona,
        language,
        style: buildVoiceStyleHint(persona, language),
      });
      const added = await addVoiceQueueItem({
        name: String(body.name || body.title || body.sceneName || 'Untitled video'),
        requestsNeeded: Math.max(1, preview.requestCount),
        charCount: preview.charCount,
        payload: {
          code,
          sceneName: body.sceneName ? String(body.sceneName) : undefined,
          resolution: body.resolution ? String(body.resolution) : '480p',
          fps: body.fps !== undefined ? Number(body.fps) : undefined,
          orientation: body.orientation === '9:16' ? '9:16' : '16:9',
          voiceoverVoice: voice,
          voiceoverLanguage: language,
          voiceoverSpeed: normalizeVoSpeed(body.voiceoverSpeed),
          voiceEngine: normalizeVoiceEngine(body.voiceEngine),
          voiceStudioUrl: body.voiceStudioUrl ? String(body.voiceStudioUrl) : undefined,
          voiceStudioModel: body.voiceStudioModel ? String(body.voiceStudioModel) : undefined,
          voiceStudioVoice: body.voiceStudioVoice ? String(body.voiceStudioVoice) : undefined,
          ttsNumberMode: normalizeTtsNumberMode(body.ttsNumberMode),
          voiceRequestMode: mode,
          dailyVoiceLimit: dailyLimit,
          includeBrandingOutro: body.includeBrandingOutro !== false,
          narrateBrandingOutro: body.narrateBrandingOutro !== false,
          renderAsSlides: Boolean(body.renderAsSlides),
          apiKeyEnvName: typeof body.apiKeyEnvName === 'string' && body.apiKeyEnvName.trim() ? body.apiKeyEnvName.trim() : undefined,
        },
      });
      if (!added.ok) {
        res.status(400).json({ error: added.error });
        return;
      }
      void processVoiceQueue();
      res.json({ ok: true, item: added.item });
    } catch (err: unknown) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to enqueue video.' });
    }
  });

  app.post('/api/voice/queue/resume', async (_req, res) => {
    const items = await listVoiceQueue();
    for (const item of items) {
      if (item.status === 'waiting_tomorrow') {
        await updateVoiceQueueItem(item.id, { status: 'pending', statusLabel: 'Queued', retryAtMs: undefined });
      }
    }
    void processVoiceQueue();
    res.json({ ok: true });
  });

  app.delete('/api/voice/queue/:id', async (req, res) => {
    const ok = await removeVoiceQueueItem(req.params.id);
    if (!ok) {
      res.status(404).json({ error: 'Queue item not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/voice/paused-jobs', async (_req, res) => {
    try {
      const items = new Map<string, Record<string, unknown>>();
      for (const j of jobs.values()) {
        if (j.status !== 'voice_paused') continue;
        items.set(j.jobId, {
          jobId: j.jobId,
          status: j.status,
          statusLabel: j.statusLabel,
          title: j.libraryItemName || j.sceneClassName || j.jobId,
          sceneClassName: j.sceneClassName,
          voiceUsed: j.voiceUsed,
          voiceoverVoice: j.voiceoverVoice,
          voiceoverLanguage: j.voiceoverLanguage,
          voiceLimitPolicy: j.voiceLimitPolicy,
          apiKeyEnvName: j.apiKeyEnvName,
          pauseReason: j.pauseReason,
          isDailyQuota: j.isDailyQuota,
          retryAtMs: j.retryAtMs,
          resumeNepalTime: j.resumeNepalTime,
          doneSentences: j.doneSentences ?? 0,
          totalSentences: j.totalSentences ?? 0,
          pausedBlockIndex: j.pausedBlockIndex,
          pausedSentenceIndex: j.pausedSentenceIndex,
          seriesKey: j.seriesKey,
          libraryPartNo: j.libraryPartNo,
          waitingOnJobId: j.waitingOnJobId,
          isSlideDeck: j.isSlideDeck,
          createdAt: j.createdAt,
        });
      }
      const persisted = await loadAllPersistedVoiceJobs();
      for (const rec of persisted) {
        if (rec.status !== 'voice_paused' && rec.status !== 'running-voice') continue;
        if (items.has(rec.jobId)) continue;
        items.set(rec.jobId, {
          jobId: rec.jobId,
          status: 'voice_paused',
          statusLabel: `Voice ${rec.doneSentences} / ${rec.totalSentences} sentences · paused`,
          title: rec.title || rec.libraryName || rec.sceneName || rec.jobId,
          sceneClassName: rec.sceneName,
          voiceUsed: rec.voiceUsed,
          voiceoverVoice: rec.voiceoverVoice,
          voiceoverLanguage: rec.voiceoverLanguage,
          voiceLimitPolicy: rec.voiceLimitPolicy,
          apiKeyEnvName: rec.apiKeyEnvName,
          pauseReason: rec.pauseReason,
          isDailyQuota: rec.isDailyQuota,
          retryAtMs: rec.retryAtMs,
          resumeNepalTime: rec.retryAtMs ? formatNepalTime(rec.retryAtMs) : undefined,
          doneSentences: rec.doneSentences,
          totalSentences: rec.totalSentences,
          pausedBlockIndex: rec.blockIndex,
          pausedSentenceIndex: rec.sentenceIndex,
          seriesKey: rec.seriesKey,
          libraryPartNo: rec.libraryPartNo,
          isSlideDeck: Boolean(rec.renderAsSlides),
          createdAt: rec.createdAt,
        });
      }
      res.json({ jobs: Array.from(items.values()) });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to list paused voice jobs.' });
    }
  });

  app.post('/api/jobs/:jobId/resume', async (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const voiceLimitPolicy =
      body.voiceLimitPolicy !== undefined ? normalizeVoiceLimitPolicy(body.voiceLimitPolicy) : undefined;
    const apiKeyEnvName =
      typeof body.apiKeyEnvName === 'string' ? body.apiKeyEnvName : undefined;
    const result = await resumeVoiceJob(req.params.jobId, {
      voiceLimitPolicy,
      apiKeyEnvName,
      clearQuota: true,
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error || 'Could not resume job.' });
      return;
    }
    res.json({ ok: true, jobId: req.params.jobId, job: result.job });
  });

  app.post('/api/jobs/:jobId/use-backup-remaining', async (req, res) => {
    const result = await resumeVoiceJob(req.params.jobId, {
      voiceLimitPolicy: 'backup',
      clearQuota: false,
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error || 'Could not resume with backup voice.' });
      return;
    }
    res.json({ ok: true, jobId: req.params.jobId, job: result.job });
  });

  const normalizeVoice = (raw: unknown): VoiceoverVoice => normalizeVoicePersona(raw);
  const normalizeVoSpeed = (raw: unknown): number => normalizeVoiceSpeed(raw);
  const normalizeScale = (raw: unknown): number => {
    const n = Number(raw);
    if (!Number.isFinite(n)) return 1.0;
    return Math.max(0.7, Math.min(1.5, Number(n.toFixed(2))));
  };
  const normalizeVoiceLanguage = (raw: unknown, fallbackLang?: unknown): VoiceoverLanguage => {
    if (raw === 'Nepali') return 'Nepali';
    if (raw === 'English') return 'English';
    if (typeof fallbackLang === 'string' && /nepali|नेपाली/i.test(fallbackLang)) return 'Nepali';
    return 'English';
  };

  const normalizeClassLevel = (raw: unknown): AppClassLevel => {
    if (raw === 'Class 8' || raw === 'Class 9' || raw === 'Class 10' || raw === 'Higher Mathematics') {
      return raw;
    }
    return 'Class 9';
  };
  const normalizeSubject = (raw: unknown, level: AppClassLevel): AppSubjectType => {
    if (level === 'Higher Mathematics') {
      return raw === 'Linear Algebra & Complex' ? 'Linear Algebra & Complex' : 'Calculus & Real Analysis';
    }
    return raw === 'Optional Mathematics' && level !== 'Class 8'
      ? 'Optional Mathematics'
      : 'Compulsory Mathematics';
  };
  const parseOngoingPlan = (raw: unknown): OngoingPlanContext | undefined => {
    if (!raw || typeof raw !== 'object') return undefined;
    const obj = raw as Record<string, unknown>;
    const scenePlan = Array.isArray(obj.scenePlan)
      ? obj.scenePlan.filter(
          (s): s is ScenePlanStep =>
            Boolean(s && typeof s === 'object' && typeof (s as ScenePlanStep).title === 'string')
        )
      : undefined;
    const plan: OngoingPlanContext = {
      prompt: obj.prompt ? String(obj.prompt).trim() : undefined,
      topic: obj.topic ? String(obj.topic).trim() : undefined,
      classLevel: obj.classLevel ? String(obj.classLevel).trim() : undefined,
      subject: obj.subject ? String(obj.subject).trim() : undefined,
      scenePlan,
    };
    if (!plan.prompt && !plan.topic && !plan.classLevel && !plan.subject && (!plan.scenePlan || plan.scenePlan.length === 0)) {
      return undefined;
    }
    return plan;
  };

  app.get('/api/voiceover/providers', async (req, res) => {
    const rawUrl = typeof req.query.voiceStudioUrl === 'string' ? req.query.voiceStudioUrl : undefined;
    const forceRefresh = req.query.refresh === '1';
    const voiceStudio = await checkVoiceStudioStatus(rawUrl, { force: forceRefresh });
    res.json({
      engines: VOICE_ENGINE_OPTIONS,
      voiceStudio,
      voiceStudioModels: VOICE_STUDIO_MODELS,
      geminiCooldownActive: isGeminiTtsCooldownActive(),
    });
  });

  const parseAiRoutingBody = (rawBody: unknown): { aiProvider: AiCodeProvider; arenaModel: string } => {
    const obj = rawBody && typeof rawBody === 'object' ? (rawBody as Record<string, unknown>) : {};
    return {
      aiProvider: normalizeAiCodeProvider(obj.aiProvider),
      arenaModel: normalizeArenaModel(obj.arenaModel),
    };
  };

  app.get('/api/ai/providers', async (req, res) => {
    const force = req.query.refresh === '1';
    const arenaInfo = await fetchArenaModels({ force });
    res.json({
      providers: AI_CODE_PROVIDER_OPTIONS,
      defaultProvider: DEFAULT_AI_CODE_PROVIDER,
      arenaConfigured: arenaInfo.configured,
      arenaModels: arenaInfo.models,
      defaultArenaModel: DEFAULT_ARENA_MODEL,
      ...(arenaInfo.error ? { arenaError: arenaInfo.error } : {}),
    });
  });

  const normalizeDetailLevel = (raw: unknown): NotebookDetailLevel => {
    if (raw === 'standard' || raw === 'notebook' || raw === 'exam_revision') return raw;
    return 'notebook';
  };
  const parseEnabledPatterns = (raw: unknown): NotebookPatternId[] | undefined => {
    if (!Array.isArray(raw)) return undefined;
    const validSet = new Set<string>(ALL_PATTERN_IDS);
    const filtered = raw.map(String).filter((id): id is NotebookPatternId => validSet.has(id));
    return filtered.length > 0 ? filtered : undefined;
  };
  const parseTeacherNotes = (raw: unknown): TeacherNote[] | undefined => {
    if (!Array.isArray(raw)) return undefined;
    const validKinds = new Set(['margin_note', 'shortcut', 'alt_form', 'reason_last', 'substitution', 'factor_table', 'rule_reminder']);
    const cleaned: TeacherNote[] = [];
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const text = String(obj.text || '').trim().slice(0, 80);
      if (!text) continue;
      const kind = validKinds.has(String(obj.kind)) ? (String(obj.kind) as TeacherNote['kind']) : 'margin_note';
      cleaned.push({
        step: Number.isFinite(Number(obj.step)) ? Math.max(0, Math.round(Number(obj.step))) : 1,
        kind,
        text,
        narration: obj.narration ? String(obj.narration).trim().slice(0, 240) : undefined,
        chapter: obj.chapter ? String(obj.chapter).trim().slice(0, 64) : undefined,
        source: obj.source === 'imported' ? 'imported' : 'manual',
      });
    }
    return cleaned.length > 0 ? cleaned : undefined;
  };

  app.post('/api/jobs/text-to-animation', (req, res) => {
    const body = req.body ?? {};
    const prompt = String(body.prompt || '').trim();
    if (!prompt) {
      res.status(400).json({ error: 'Please describe the mathematical animation you want to create.' });
      return;
    }
    const job = createJob('text');
    const requestedLevel = normalizeClassLevel(body.classLevel);
    const paletteId = normalizePaletteId(body.colorPalette, body.backgroundColor === 'dark' ? 'dark' : 'light');
    const targetRes = normalizeVideoResolution(body.resolution, '480p');
    const targetFps = normalizeRenderFps(body.fps);
    const fastPreview = typeof body.fastPreview === 'boolean' ? body.fastPreview : (targetRes === '360p' || targetRes === '480p');
    void runTextToAnimationJob(job, {
      prompt,
      classLevel: requestedLevel,
      subject: normalizeSubject(body.subject, requestedLevel),
      topic: body.topic ? String(body.topic) : undefined,
      durationSec: Math.min(600, Math.max(15, Math.round(Number(body.durationSec || 30)))),
      language: String(body.language || 'English'),
      complexity: body.complexity === 'Detailed step-by-step' ? 'Detailed step-by-step' : 'Simple educational',
      orientation: body.orientation === '9:16' ? '9:16' : '16:9',
      resolution: targetRes,
      fps: targetFps,
      fastPreview,
      backgroundColor: getPaletteMode(paletteId),
      colorPalette: paletteId,
      textScale: normalizeScale(body.textScale),
      objectScale: normalizeScale(body.objectScale),
      storyboard: body.storyboard && typeof body.storyboard === 'object' ? (body.storyboard as StoryboardPlan) : undefined,
      includeHookIntro: body.includeHookIntro !== false,
      includeBrandingOutro: body.includeBrandingOutro !== false,
      narrateBrandingOutro: body.narrateBrandingOutro !== false,
      voiceoverEnabled: Boolean(body.voiceoverEnabled),
      voiceoverVoice: normalizeVoice(body.voiceoverVoice),
      voiceoverLanguage: normalizeVoiceLanguage(body.voiceoverLanguage, body.language),
      voiceoverSpeed: normalizeVoSpeed(body.voiceoverSpeed),
      voiceEngine: normalizeVoiceEngine(body.voiceEngine),
      voiceStudioUrl: normalizeVoiceStudioUrl(body.voiceStudioUrl),
      voiceStudioModel: body.voiceStudioModel ? normalizeVoiceStudioModel(body.voiceStudioModel) : undefined,
      voiceStudioVoice: body.voiceStudioVoice ? normalizeVoiceStudioVoice(body.voiceStudioVoice) : undefined,
      ttsNumberMode: normalizeTtsNumberMode(body.ttsNumberMode),
      voiceLimitPolicy: normalizeVoiceLimitPolicy(body.voiceLimitPolicy),
      voiceRequestMode: normalizeVoiceRequestMode(body.voiceRequestMode),
      dailyVoiceLimit: normalizeDailyVoiceRequestLimit(body.dailyVoiceLimit),
      apiKeyEnvName: typeof body.apiKeyEnvName === 'string' && body.apiKeyEnvName.trim() ? body.apiKeyEnvName.trim() : undefined,
      watermark: normalizeWatermarkSettings(body.watermark),
      detailLevel: normalizeDetailLevel(body.detailLevel),
      enabledPatterns: parseEnabledPatterns(body.enabledPatterns),
      teacherNotes: parseTeacherNotes(body.teacherNotes),
      qualityPreset: body.qualityPreset ? normalizeRenderQuality(body.qualityPreset) : undefined,
      forceSingleJob: Boolean(body.forceSingleJob),
      preciseSync: Boolean(body.preciseSync),
      libraryItemId: body.libraryItemId ? String(body.libraryItemId) : undefined,
      libraryName: body.libraryName ? String(body.libraryName) : undefined,
      librarySeries: body.librarySeries ? String(body.librarySeries) : undefined,
      libraryPartNo: body.libraryPartNo !== undefined && body.libraryPartNo !== null ? Number(body.libraryPartNo) : undefined,
      libraryPartOf: body.libraryPartOf !== undefined && body.libraryPartOf !== null ? Number(body.libraryPartOf) : undefined,
      ...parseAiRoutingBody(body),
    });
    res.json({ jobId: job.jobId });
  });

  app.post('/api/jobs/refine-animation', (req, res) => {
    const body = req.body ?? {};
    const originalPrompt = String(body.originalPrompt || '').trim();
    const currentCode = String(body.currentCode || '').trim();
    const refinementInstruction = String(body.refinementInstruction || '').trim();
    if (!currentCode || !refinementInstruction) {
      res.status(400).json({ error: 'Current code and refinement instruction are required.' });
      return;
    }
    const job = createJob('text');
    const requestedLevel = normalizeClassLevel(body.classLevel);
    const subject = normalizeSubject(body.subject, requestedLevel);
    const paletteId = normalizePaletteId(body.colorPalette, body.backgroundColor === 'dark' ? 'dark' : 'light');
    const targetRes = normalizeVideoResolution(body.resolution, '480p');
    const targetFps = normalizeRenderFps(body.fps);
    const fastPreview = typeof body.fastPreview === 'boolean' ? body.fastPreview : (targetRes === '360p' || targetRes === '480p');
    void runRefineJob(job, {
      originalPrompt: originalPrompt || 'Mathematics Animation',
      currentCode,
      refinementInstruction,
      classLevel: requestedLevel,
      subject,
      topic: body.topic ? String(body.topic) : undefined,
      orientation: body.orientation === '9:16' ? '9:16' : '16:9',
      resolution: targetRes,
      fps: targetFps,
      fastPreview,
      backgroundColor: getPaletteMode(paletteId),
      colorPalette: paletteId,
      textScale: normalizeScale(body.textScale),
      objectScale: normalizeScale(body.objectScale),
      includeBrandingOutro: body.includeBrandingOutro !== false,
      narrateBrandingOutro: body.narrateBrandingOutro !== false,
      voiceoverEnabled: Boolean(body.voiceoverEnabled),
      voiceoverVoice: normalizeVoice(body.voiceoverVoice),
      voiceoverLanguage: normalizeVoiceLanguage(body.voiceoverLanguage, body.language),
      voiceoverSpeed: normalizeVoSpeed(body.voiceoverSpeed),
      voiceEngine: normalizeVoiceEngine(body.voiceEngine),
      voiceStudioUrl: normalizeVoiceStudioUrl(body.voiceStudioUrl),
      voiceStudioModel: body.voiceStudioModel ? normalizeVoiceStudioModel(body.voiceStudioModel) : undefined,
      voiceStudioVoice: body.voiceStudioVoice ? normalizeVoiceStudioVoice(body.voiceStudioVoice) : undefined,
      ttsNumberMode: normalizeTtsNumberMode(body.ttsNumberMode),
      voiceLimitPolicy: normalizeVoiceLimitPolicy(body.voiceLimitPolicy),
      apiKeyEnvName: typeof body.apiKeyEnvName === 'string' && body.apiKeyEnvName.trim() ? body.apiKeyEnvName.trim() : undefined,
      watermark: normalizeWatermarkSettings(body.watermark),
      language: String(body.language || 'English'),
      ongoingPlan: parseOngoingPlan(body.ongoingPlan),
      preciseSync: Boolean(body.preciseSync),
      libraryItemId: body.libraryItemId ? String(body.libraryItemId) : undefined,
      libraryName: body.libraryName ? String(body.libraryName) : undefined,
      librarySeries: body.librarySeries ? String(body.librarySeries) : undefined,
      libraryPartNo: body.libraryPartNo !== undefined && body.libraryPartNo !== null ? Number(body.libraryPartNo) : undefined,
      libraryPartOf: body.libraryPartOf !== undefined && body.libraryPartOf !== null ? Number(body.libraryPartOf) : undefined,
      ...parseAiRoutingBody(body),
    });
    res.json({ jobId: job.jobId });
  });

  app.post('/api/python/inspect', async (req, res) => {
    const code = String(req.body?.code || '');
    const sec = validatePythonSecurity(code);
    if (!sec.safe) {
      res.json({
        validSyntax: false,
        syntaxError: sec.reason,
        scenes: [],
        hasEmbeddedNarration: false,
        embeddedNarrationCount: 0,
      });
      return;
    }
    const [inspection, embedded] = await Promise.all([
      inspectPythonScenes(code),
      extractEmbeddedNarrationFromCode(code, []),
    ]);
    const slideInfo = detectManimSlideDeck(code);
    const preview = embedded.fullScript
      ? embedded.fullScript.length > 140
        ? `${embedded.fullScript.slice(0, 137)}...`
        : embedded.fullScript
      : undefined;
    res.json({
      ...inspection,
      hasEmbeddedNarration: embedded.hasEmbeddedNarration,
      embeddedNarrationCount: embedded.narratedCount,
      embeddedNarrationPreview: preview,
      isSlideDeck: slideInfo.isSlideDeck,
      slideCount: slideInfo.slideCount,
      slideClassNames: slideInfo.slideClassNames,
      slidePreviews: slideInfo.slides,
    });
  });

  const checkDailyQuotaBeforeRender = async (params: {
    code: string;
    sceneName: string;
    voiceoverEnabled: boolean;
    voiceEngine: VoiceEngineId;
    voiceLimitPolicy: VoiceLimitPolicy;
    voiceRequestMode: VoiceRequestMode;
    dailyVoiceLimit: number;
    voiceoverVoice: VoiceoverVoice;
    voiceoverLanguage: VoiceoverLanguage;
    voiceoverSpeed: number;
    ttsNumberMode: TtsNumberMode;
  }): Promise<{ blocked: boolean; error?: string; requestCount?: number; remainingToday?: number; charCount?: number }> => {
    if (!params.voiceoverEnabled) return { blocked: false };
    if (params.voiceLimitPolicy !== 'pause') return { blocked: false };
    if (params.voiceEngine === 'neural_backup' || params.voiceEngine === 'voice_studio') return { blocked: false };
    try {
      const segs = await analyzeManimSegments(params.code, params.sceneName, 8).catch(() => []);
      const extracted = await extractEmbeddedNarrationFromCode(params.code, segs, params.sceneName).catch(() => null);
      const scenes =
        extracted && Object.keys(extracted.perSegment || {}).length > 0
          ? segs
              .map((s, i) => ({ sceneIndex: s.index ?? i, text: String(extracted.perSegment[s.index] || '').trim() }))
              .filter((s) => s.text.length > 0)
          : extracted?.fullScript?.trim()
            ? [{ sceneIndex: 0, text: extracted.fullScript.trim() }]
            : [];
      if (scenes.length === 0) return { blocked: false };
      const persona = normalizeVoicePersona(params.voiceoverVoice);
      const preview = await previewVoiceRequestPlan(scenes, {
        mode: params.voiceRequestMode,
        maxChars: VOICE_BLOCK_MAX_CHARS,
        voice: `${persona}:${params.voiceEngine}:${params.voiceoverSpeed.toFixed(2)}:${params.ttsNumberMode}`,
        language: params.voiceoverLanguage,
        style: buildVoiceStyleHint(persona, params.voiceoverLanguage),
      });
      const usage = await getDailyVoiceUsage(params.dailyVoiceLimit);
      if (preview.uncachedRequestCount > usage.remainingToday) {
        return {
          blocked: true,
          error: NOT_ENOUGH_VOICE_REQUESTS_MSG,
          requestCount: preview.uncachedRequestCount,
          remainingToday: usage.remainingToday,
          charCount: preview.charCount,
        };
      }
      return {
        blocked: false,
        requestCount: preview.uncachedRequestCount,
        remainingToday: usage.remainingToday,
        charCount: preview.charCount,
      };
    } catch {
      return { blocked: false };
    }
  };

  app.post('/api/jobs/render-python', async (req, res) => {
    const body = req.body ?? {};
    const code = String(body.code || '');
    const sceneName = String(body.sceneName || '');
    if (!code.trim()) {
      res.status(400).json({ error: 'Python script cannot be empty.' });
      return;
    }
    const voiceoverEnabled = Boolean(body.voiceoverEnabled);
    const voiceEngine = normalizeVoiceEngine(body.voiceEngine);
    const voiceLimitPolicy = normalizeVoiceLimitPolicy(body.voiceLimitPolicy);
    const voiceRequestMode = normalizeVoiceRequestMode(body.voiceRequestMode);
    const dailyVoiceLimit = normalizeDailyVoiceRequestLimit(body.dailyVoiceLimit);
    const voiceoverVoice = normalizeVoice(body.voiceoverVoice);
    const voiceoverLanguage = normalizeVoiceLanguage(body.voiceoverLanguage);
    const voiceoverSpeed = normalizeVoSpeed(body.voiceoverSpeed);
    const ttsNumberMode = normalizeTtsNumberMode(body.ttsNumberMode);

    if (!body.skipQuotaCheck) {
      const qCheck = await checkDailyQuotaBeforeRender({
        code,
        sceneName,
        voiceoverEnabled,
        voiceEngine,
        voiceLimitPolicy,
        voiceRequestMode,
        dailyVoiceLimit,
        voiceoverVoice,
        voiceoverLanguage,
        voiceoverSpeed,
        ttsNumberMode,
      });
      if (qCheck.blocked) {
        res.status(429).json({
          error: qCheck.error,
          code: 'DAILY_VOICE_LIMIT',
          requestCount: qCheck.requestCount,
          remainingToday: qCheck.remainingToday,
          charCount: qCheck.charCount,
        });
        return;
      }
    }

    const job = createJob(body.mode === 'text' ? 'text' : 'python');
    job.voiceRequestMode = voiceRequestMode;
    job.dailyVoiceLimit = dailyVoiceLimit;
    const paletteId = body.colorPalette ? normalizePaletteId(body.colorPalette) : undefined;
    const targetRes = normalizeVideoResolution(body.resolution, '480p');
    const targetFps = normalizeRenderFps(body.fps);
    const fastPreview = typeof body.fastPreview === 'boolean' ? body.fastPreview : (targetRes === '360p' || targetRes === '480p');
    void runDirectPythonJob(job, {
      code,
      sceneName,
      resolution: targetRes,
      fps: targetFps,
      fastPreview,
      orientation: body.orientation === '9:16' ? '9:16' : '16:9',
      mode: body.mode === 'text' ? 'text' : 'python',
      title: body.title ? String(body.title) : undefined,
      prompt: body.prompt ? String(body.prompt) : undefined,
      colorPalette: paletteId,
      textScale: normalizeScale(body.textScale),
      objectScale: normalizeScale(body.objectScale),
      includeBrandingOutro: body.includeBrandingOutro !== false,
      narrateBrandingOutro: body.narrateBrandingOutro !== false,
      voiceoverEnabled,
      voiceoverVoice,
      voiceoverLanguage,
      voiceoverSpeed,
      voiceEngine,
      voiceStudioUrl: normalizeVoiceStudioUrl(body.voiceStudioUrl),
      voiceStudioModel: body.voiceStudioModel ? normalizeVoiceStudioModel(body.voiceStudioModel) : undefined,
      voiceStudioVoice: body.voiceStudioVoice ? normalizeVoiceStudioVoice(body.voiceStudioVoice) : undefined,
      ttsNumberMode,
      voiceLimitPolicy,
      voiceRequestMode,
      dailyVoiceLimit,
      apiKeyEnvName: typeof body.apiKeyEnvName === 'string' && body.apiKeyEnvName.trim() ? body.apiKeyEnvName.trim() : undefined,
      seriesKey: typeof body.seriesKey === 'string' && body.seriesKey.trim() ? body.seriesKey.trim() : undefined,
      watermark: normalizeWatermarkSettings(body.watermark),
      autoCorrect: body.autoCorrect !== false,
      previousCode: body.previousCode ? String(body.previousCode) : undefined,
      ongoingPlan: parseOngoingPlan(body.ongoingPlan),
      preciseSync: Boolean(body.preciseSync),
      libraryItemId: body.libraryItemId ? String(body.libraryItemId) : undefined,
      libraryName: body.libraryName ? String(body.libraryName) : undefined,
      librarySeries: body.librarySeries ? String(body.librarySeries) : undefined,
      libraryPartNo: body.libraryPartNo !== undefined && body.libraryPartNo !== null ? Number(body.libraryPartNo) : undefined,
      libraryPartOf: body.libraryPartOf !== undefined && body.libraryPartOf !== null ? Number(body.libraryPartOf) : undefined,
      librarySource: body.librarySource as CodeSourceType | undefined,
      renderAsSlides: Boolean(body.renderAsSlides),
      ...parseAiRoutingBody(body),
    });
    res.json({ jobId: job.jobId });
  });

  app.post('/api/jobs/render-slides', async (req, res) => {
    const body = req.body ?? {};
    const code = String(body.code || '');
    const sceneName = String(body.sceneName || '');
    if (!code.trim()) {
      res.status(400).json({ error: 'Python script cannot be empty.' });
      return;
    }
    const sec = validatePythonSecurity(code);
    if (!sec.safe) {
      res.status(400).json({ error: sec.reason || 'Script rejected by security check.' });
      return;
    }
    const slideInfo = detectManimSlideDeck(code);
    const usesNarratedSlideClass =
      /class\s+\w+\s*\([^)]*\b(?:LessonSlide|VoiceoverSlide)\b[^)]*\)/.test(code) &&
      /\bself\.voiceover\s*\(/.test(code);
    const narrated = typeof body.narrated === 'boolean' ? body.narrated : usesNarratedSlideClass;
    const voiceEngine = normalizeVoiceEngine(body.voiceEngine);
    const voiceLimitPolicy = normalizeVoiceLimitPolicy(body.voiceLimitPolicy);
    const voiceRequestMode = normalizeVoiceRequestMode(body.voiceRequestMode);
    const dailyVoiceLimit = normalizeDailyVoiceRequestLimit(body.dailyVoiceLimit);
    const voiceoverVoice = normalizeVoice(body.voiceoverVoice);
    const voiceoverLanguage = normalizeVoiceLanguage(body.voiceoverLanguage);
    const voiceoverSpeed = normalizeVoSpeed(body.voiceoverSpeed);
    const ttsNumberMode = normalizeTtsNumberMode(body.ttsNumberMode);

    if (narrated && !body.skipQuotaCheck) {
      const qCheck = await checkDailyQuotaBeforeRender({
        code,
        sceneName: sceneName || slideInfo.slideClassNames[0] || '',
        voiceoverEnabled: true,
        voiceEngine,
        voiceLimitPolicy,
        voiceRequestMode,
        dailyVoiceLimit,
        voiceoverVoice,
        voiceoverLanguage,
        voiceoverSpeed,
        ttsNumberMode,
      });
      if (qCheck.blocked) {
        res.status(429).json({
          error: qCheck.error,
          code: 'DAILY_VOICE_LIMIT',
          requestCount: qCheck.requestCount,
          remainingToday: qCheck.remainingToday,
          charCount: qCheck.charCount,
        });
        return;
      }
    }

    const job = createJob('python');
    job.isSlideDeck = true;
    job.slideCount = Math.max(1, slideInfo.slideCount);
    job.voiceRequestMode = voiceRequestMode;
    job.dailyVoiceLimit = dailyVoiceLimit;
    const paletteId = body.colorPalette ? normalizePaletteId(body.colorPalette) : undefined;
    const targetRes = normalizeVideoResolution(body.resolution, '720p');
    const targetFps = normalizeRenderFps(body.fps);
    const fastPreview = typeof body.fastPreview === 'boolean' ? body.fastPreview : (targetRes === '360p' || targetRes === '480p');
    void runDirectPythonJob(job, {
      code,
      sceneName: sceneName || slideInfo.slideClassNames[0] || '',
      resolution: targetRes,
      fps: targetFps,
      fastPreview,
      orientation: body.orientation === '9:16' ? '9:16' : '16:9',
      mode: 'python',
      title: body.title ? String(body.title).slice(0, 140) : undefined,
      colorPalette: paletteId,
      textScale: normalizeScale(body.textScale),
      objectScale: normalizeScale(body.objectScale),
      // Exclude branding outro from interactive slide decks so the final slide stays clean.
      includeBrandingOutro: false,
      narrateBrandingOutro: false,
      voiceoverEnabled: narrated,
      voiceoverVoice,
      voiceoverLanguage,
      voiceoverSpeed,
      voiceEngine,
      voiceStudioUrl: normalizeVoiceStudioUrl(body.voiceStudioUrl),
      voiceStudioModel: body.voiceStudioModel ? normalizeVoiceStudioModel(body.voiceStudioModel) : undefined,
      voiceStudioVoice: body.voiceStudioVoice ? normalizeVoiceStudioVoice(body.voiceStudioVoice) : undefined,
      ttsNumberMode,
      voiceLimitPolicy,
      voiceRequestMode,
      dailyVoiceLimit,
      apiKeyEnvName: typeof body.apiKeyEnvName === 'string' && body.apiKeyEnvName.trim() ? body.apiKeyEnvName.trim() : undefined,
      seriesKey: typeof body.seriesKey === 'string' && body.seriesKey.trim() ? body.seriesKey.trim() : undefined,
      watermark: normalizeWatermarkSettings(body.watermark),
      autoCorrect: body.autoCorrect !== false,
      libraryItemId: body.libraryItemId ? String(body.libraryItemId) : undefined,
      libraryName: body.libraryName ? String(body.libraryName) : undefined,
      librarySeries: body.librarySeries ? String(body.librarySeries) : undefined,
      libraryPartNo: body.libraryPartNo !== undefined && body.libraryPartNo !== null ? Number(body.libraryPartNo) : undefined,
      libraryPartOf: body.libraryPartOf !== undefined && body.libraryPartOf !== null ? Number(body.libraryPartOf) : undefined,
      librarySource: body.librarySource as CodeSourceType | undefined,
      renderAsSlides: true,
      ...parseAiRoutingBody(body),
    });
    res.json({ jobId: job.jobId, slideCount: job.slideCount, narrated });
  });

  app.get('/api/slides', async (_req, res) => {
    try {
      const decks = await listSlideDecks();
      res.json({ decks });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to list slide decks.' });
    }
  });

  app.get('/api/slides/:deckId', async (req, res) => {
    try {
      const deck = await getSlideDeck(req.params.deckId);
      if (!deck) {
        res.status(404).json({ error: 'Slide deck not found.' });
        return;
      }
      res.json({ deck });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load slide deck.' });
    }
  });

  app.get('/api/slides/:deckId/media/:filename', async (req, res) => {
    const filePath = resolveSlideMediaFile(req.params.deckId, req.params.filename);
    if (!filePath) {
      res.status(400).json({ error: 'Invalid slide media path.' });
      return;
    }
    let stat: fsSync.Stats;
    try {
      stat = await fs.stat(filePath);
    } catch {
      res.status(404).json({ error: 'Slide media file not found.' });
      return;
    }

    const lower = filePath.toLowerCase();
    const contentType = lower.endsWith('.mp4')
      ? 'video/mp4'
      : lower.endsWith('.png')
        ? 'image/png'
        : 'image/jpeg';

    res.setHeader('Content-Type', contentType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Accept-Ranges', 'bytes');

    const range = req.headers.range;
    if (range && lower.endsWith('.mp4')) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (!match) {
        res.status(416).setHeader('Content-Range', `bytes */${stat.size}`).end();
        return;
      }
      const start = match[1] ? Number.parseInt(match[1], 10) : 0;
      const end = match[2] ? Number.parseInt(match[2], 10) : stat.size - 1;
      if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end >= stat.size || start > end) {
        res.status(416).setHeader('Content-Range', `bytes */${stat.size}`).end();
        return;
      }
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`);
      res.setHeader('Content-Length', String(end - start + 1));
      fsSync.createReadStream(filePath, { start, end }).pipe(res);
      return;
    }

    res.setHeader('Content-Length', String(stat.size));
    fsSync.createReadStream(filePath).pipe(res);
  });

  app.get('/api/slides/:deckId/export-html', async (req, res) => {
    try {
      const exported = await exportSlideDeckHtmlBuffer(req.params.deckId);
      if (!exported) {
        res.status(404).json({ error: 'Slide deck not found.' });
        return;
      }
      if (exported.exceededLimit) {
        res.status(413).json({
          error: exported.error || 'Slide deck exceeds standalone HTML size limit.',
          totalBytes: exported.totalBytes,
          zipUrl: `/api/slides/${encodeURIComponent(req.params.deckId)}/export-zip`,
        });
        return;
      }
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${exported.filename}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-Slide-Embedded-Media', exported.embeddedMedia ? 'true' : 'false');
      res.send(exported.html);
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to export HTML slide deck.' });
    }
  });

  app.get('/api/slides/:deckId/export-zip', async (req, res) => {
    try {
      const exported = await exportSlideDeckZipBuffer(req.params.deckId);
      if (!exported) {
        res.status(404).json({ error: 'Slide deck not found.' });
        return;
      }
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${exported.filename}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Length', String(exported.zipBuffer.length));
      res.send(exported.zipBuffer);
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to export slide deck ZIP.' });
    }
  });

  const updateSlideMetaSchema = z.object({
    title: z.string().max(140).optional(),
    slides: z
      .array(
        z.object({
          index: z.number().int().min(0).max(500),
          title: z.string().max(160).optional(),
          notes: z.string().max(4000).optional(),
          loop: z.boolean().optional(),
          autoNext: z.boolean().optional(),
        })
      )
      .max(500)
      .optional(),
  });

  app.post('/api/slides/:deckId/update-meta', async (req, res) => {
    const parsed = updateSlideMetaSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid slide metadata update payload.' });
      return;
    }
    try {
      const updated = await updateSlideDeckMeta(req.params.deckId, parsed.data);
      if (!updated) {
        res.status(404).json({ error: 'Slide deck not found.' });
        return;
      }
      res.json({ deck: updated });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to update slide metadata.' });
    }
  });

  app.delete('/api/slides/:deckId', async (req, res) => {
    try {
      const ok = await deleteSlideDeck(req.params.deckId);
      if (!ok) {
        res.status(404).json({ error: 'Slide deck not found.' });
        return;
      }
      res.json({ ok: true });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to delete slide deck.' });
    }
  });

  app.post('/api/jobs/render-chapters', async (req, res) => {
    try {
      const body = req.body ?? {};
      const code = String(body.code || '').trim();
      if (!code) {
        res.status(400).json({ error: 'Python script cannot be empty.' });
        return;
      }
      const sec = validatePythonSecurity(code);
      if (!sec.safe) {
        res.status(400).json({ error: sec.reason || 'Script rejected by security check.' });
        return;
      }
      const inspection = await inspectPythonScenes(code);
      if (!inspection.validSyntax || inspection.scenes.length === 0) {
        res.status(400).json({
          error: inspection.syntaxError || 'No valid Manim Scene class detected for chapter rendering.',
        });
        return;
      }

      const sceneName = inspection.scenes.includes(String(body.sceneName || ''))
        ? String(body.sceneName)
        : inspection.scenes[0];
      const qualityPreset = normalizeRenderQuality(body.qualityPreset);
      const presetSpec = RENDER_QUALITY_PRESETS[qualityPreset];
      const targetRes = normalizeVideoResolution(body.resolution, presetSpec.resolution);
      const targetFps = normalizeRenderFps(body.fps);
      const fastPreview = typeof body.fastPreview === 'boolean' ? body.fastPreview : presetSpec.fastPreview;

      const rawChapters: ChapterSpec[] =
        Array.isArray(body.chapters) && body.chapters.length > 0
          ? body.chapters
          : extractChaptersFromCode(code, qualityPreset);

      const allChapters: ChapterSpec[] =
        rawChapters.length > 0
          ? rawChapters
          : [
              {
                id: '1',
                title: sceneName || 'Full Lesson',
                blocks: ['0'],
                est_video_seconds: 60,
                est_render_seconds: Math.round(60 * presetSpec.defaultSecPerVideoSec),
              },
            ];

      const requestedChapterIds = Array.isArray(body.chapterIds)
        ? body.chapterIds.map((id: unknown) => String(id).trim()).filter(Boolean)
        : [];
      const filteredChapters =
        requestedChapterIds.length > 0
          ? allChapters.filter((c) => requestedChapterIds.includes(String(c.id)))
          : allChapters;
      const finalChapters = filteredChapters.length > 0 ? filteredChapters : allChapters;

      const toJobChapterItem = (c: ChapterSpec): ChapterJobItem => ({
        id: String(c.id),
        title: String(c.title || `Chapter ${c.id}`),
        blocks: Array.isArray(c.blocks) ? c.blocks.map(String) : [],
        estVideoSeconds: Number(c.est_video_seconds || 30),
        estRenderSeconds: Number(c.est_render_seconds || 30),
        status: 'pending',
      });

      const job = createJob(body.mode === 'text' ? 'text' : 'python');
      job.isChapterRender = true;
      job.qualityPreset = qualityPreset;
      job.fastPreview = fastPreview;
      job.pythonCode = code;
      job.sceneClassName = sceneName;
      job.orientation = body.orientation === '9:16' ? '9:16' : '16:9';
      job.resolution = targetRes;
      job.fps = getResolutionSpec(targetRes, job.orientation, targetFps).fps;
      job.topicIdentified = body.title ? String(body.title) : sceneName;
      job.includeBrandingOutro = body.includeBrandingOutro !== false;
      job.colorPalette = body.colorPalette ? normalizePaletteId(body.colorPalette) : undefined;
      job.watermark = normalizeWatermarkSettings(body.watermark);
      job.ttsNumberMode = normalizeTtsNumberMode(body.ttsNumberMode);
      job.voiceLimitPolicy = normalizeVoiceLimitPolicy(body.voiceLimitPolicy);
      if (typeof body.apiKeyEnvName === 'string' && body.apiKeyEnvName.trim()) {
        job.apiKeyEnvName = body.apiKeyEnvName.trim();
      }
      job.voiceoverVoice = body.voiceoverEnabled ? normalizeVoice(body.voiceoverVoice) : undefined;
      job.voiceoverLanguage = body.voiceoverEnabled ? normalizeVoiceLanguage(body.voiceoverLanguage) : undefined;
      job.voiceoverSpeed = body.voiceoverEnabled ? normalizeVoSpeed(body.voiceoverSpeed) : undefined;
      job.voiceEngine = body.voiceoverEnabled ? normalizeVoiceEngine(body.voiceEngine) : undefined;
      job.chapters = finalChapters.map(toJobChapterItem);
      job.totalBlocks = finalChapters.reduce((sum, c) => sum + Math.max(1, c.blocks.length), 0);
      job.progress = { stage: 'Chapters queued', current: 0, total: finalChapters.length, percent: 5 };
      job.statusLabel = `Preparing ${finalChapters.length} chapter${finalChapters.length === 1 ? '' : 's'}`;
      if (body.libraryItemId) job.libraryItemId = String(body.libraryItemId);
      if (body.libraryName) job.libraryItemName = String(body.libraryName);
      if (body.librarySeries) job.librarySeries = String(body.librarySeries);
      if (body.libraryPartNo !== undefined && body.libraryPartNo !== null) {
        job.libraryPartNo = Number(body.libraryPartNo);
      }

      const cfg: ChapterRenderPayload = {
        code,
        sceneName,
        resolution: targetRes,
        fps: targetFps,
        qualityPreset,
        fastPreview,
        orientation: body.orientation === '9:16' ? '9:16' : '16:9',
        mode: body.mode === 'text' ? 'text' : 'python',
        title: body.title ? String(body.title) : undefined,
        prompt: body.prompt ? String(body.prompt) : undefined,
        colorPalette: job.colorPalette,
        textScale: normalizeScale(body.textScale),
        objectScale: normalizeScale(body.objectScale),
        includeBrandingOutro: body.includeBrandingOutro !== false,
        narrateBrandingOutro: body.narrateBrandingOutro !== false,
        voiceoverEnabled: Boolean(body.voiceoverEnabled),
        voiceoverVoice: normalizeVoice(body.voiceoverVoice),
        voiceoverLanguage: normalizeVoiceLanguage(body.voiceoverLanguage),
        voiceoverSpeed: normalizeVoSpeed(body.voiceoverSpeed),
        voiceEngine: normalizeVoiceEngine(body.voiceEngine),
        voiceStudioUrl: normalizeVoiceStudioUrl(body.voiceStudioUrl),
        voiceStudioModel: body.voiceStudioModel ? normalizeVoiceStudioModel(body.voiceStudioModel) : undefined,
        voiceStudioVoice: body.voiceStudioVoice ? normalizeVoiceStudioVoice(body.voiceStudioVoice) : undefined,
        ttsNumberMode: job.ttsNumberMode,
        voiceLimitPolicy: job.voiceLimitPolicy,
        apiKeyEnvName: job.apiKeyEnvName,
        watermark: job.watermark,
        parallel: Boolean(body.parallel),
        allChaptersForPhase: allChapters.map(toJobChapterItem),
        libraryItemId: job.libraryItemId,
        libraryName: job.libraryItemName,
        librarySeries: job.librarySeries,
        libraryPartNo: job.libraryPartNo,
        libraryPartOf:
          body.libraryPartOf !== undefined && body.libraryPartOf !== null ? Number(body.libraryPartOf) : undefined,
      };
      chapterJobConfigs.set(job.jobId, cfg);

      void runChaptersRenderJob(job, cfg);
      res.json({ jobId: job.jobId, chapters: job.chapters });
    } catch (err: unknown) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to start chapter render.',
      });
    }
  });

  app.post('/api/jobs/:jobId/retry-chapter/:chapterId', (req, res) => {
    const job = jobs.get(req.params.jobId);
    const cfg = chapterJobConfigs.get(req.params.jobId);
    if (!job || !cfg || !job.chapters) {
      res.status(404).json({ error: 'Chapter render job or config not found.' });
      return;
    }
    const chapterId = String(req.params.chapterId || '');
    const ch = job.chapters.find((c) => c.id === chapterId);
    if (!ch) {
      res.status(404).json({ error: `Chapter ${chapterId} not found.` });
      return;
    }
    if (job.status === 'rendering' || job.status === 'finalising') {
      res.status(409).json({ error: 'Another chapter render pass is currently running.' });
      return;
    }
    void retryFailedChapter(job, cfg, chapterId);
    res.json({ ok: true, jobId: job.jobId, chapterId });
  });

  app.post('/api/python/auto-correct', async (req, res) => {
    try {
      await runWithAiRouting(parseAiRoutingBody(req.body), async () => {
      const rawCode = String(req.body?.code || '');
      const sceneName = req.body?.sceneName ? String(req.body.sceneName) : undefined;
      const orientation = req.body?.orientation === '9:16' ? '9:16' : '16:9';
      const lastError = req.body?.error ? String(req.body.error) : '';
      const previousCode = req.body?.previousCode ? String(req.body.previousCode) : undefined;
      const ongoingPlan = parseOngoingPlan(req.body?.ongoingPlan);

      const repairContext = { previousCode, sceneName };
      let workingCode = rawCode;
      const notes: string[] = [];

      const fontSafeInitial = rewriteSafeFontSubprocess(workingCode);
      if (fontSafeInitial.rewritten) {
        workingCode = fontSafeInitial.code;
        notes.push('Converted font detection subprocess into safe in-process manimpango lookup');
      }

      let sec = validatePythonSecurity(workingCode);
      const initialSecuritySymbol = sec.matchedSymbol;
      let clearedSecurityByStrip = fontSafeInitial.rewritten;
      if (!sec.safe) {
        if (!sec.fixableByAutoCorrect) {
          res.status(400).json({ error: sec.reason || 'Script rejected by security check.' });
          return;
        }
        const cleaned = stripRestrictedBoilerplateImports(workingCode);
        if (cleaned.removedModules.length > 0 && cleaned.code !== workingCode) {
          workingCode = cleaned.code;
          notes.push(`Removed restricted import(s): ${cleaned.removedModules.join(', ')}`);
          sec = validatePythonSecurity(workingCode);
          if (sec.safe) {
            clearedSecurityByStrip = true;
          }
        }
        if (!sec.safe && sec.fixableByAutoCorrect) {
          const aiFixed = await autoCorrectUserPythonCode({
            pythonCode: workingCode,
            manimError:
              lastError ||
              sec.reason ||
              'Restricted system module or dynamic eval expression must be removed or rewritten cleanly for Manim.',
            sceneName,
            orientation,
            previousCode,
            ongoingPlan,
          });
          const aiStripped = stripRestrictedBoilerplateImports(aiFixed.pythonCode).code;
          const aiRepaired = repairPythonCodeDeterministically(aiStripped, {
            previousCode,
            sceneName: aiFixed.sceneClassName || sceneName,
          });
          workingCode = aiRepaired.code;
          if (aiFixed.fixSummary) notes.push(aiFixed.fixSummary);
          sec = validatePythonSecurity(workingCode);
        }
        if (!sec.safe) {
          res.status(400).json({ error: sec.reason || 'Script rejected by security check.' });
          return;
        }
      }

      const preIterative = await repairPythonCodeIteratively(workingCode, lastError || undefined, repairContext);
      workingCode = preIterative.code;
      notes.push(...preIterative.fixesApplied);

      const preInspectSec = validatePythonSecurity(workingCode);
      if (!preInspectSec.safe) {
        res.status(400).json({ error: preInspectSec.reason || 'Script rejected by security check.' });
        return;
      }

      const inspection = preIterative.inspection;

      const issues: string[] = [];
      if (!inspection.validSyntax) {
        issues.push(`SyntaxError: ${inspection.syntaxError || 'Invalid syntax'}`);
      }
      if (inspection.scenes.length === 0) {
        issues.push('No Manim Scene class detected (missing class inheriting from Scene or ThreeDScene).');
      }
      if (inspection.undefinedNames && inspection.undefinedNames.length > 0) {
        issues.push(`Undefined symbols / missing imports: ${inspection.undefinedNames.join(', ')}`);
      }
      const lastErrorWasSecurity =
        Boolean(initialSecuritySymbol) ||
        /Restricted system or network module import|Direct OS command|Dynamic code execution builtin|File system mutation/i.test(lastError);
      if (lastError && issues.length === 0 && !(clearedSecurityByStrip && lastErrorWasSecurity) && preIterative.fixesApplied.length === 0) {
        issues.push(lastError);
      }

      let resolvedScene = inspection.scenes.includes(sceneName || '')
        ? (sceneName as string)
        : inspection.scenes[0] || sceneName || 'AutoCorrectedScene';

      if (issues.length > 0) {
        const errorContext = issues.join('\n');
        const iterFix = await repairPythonCodeIteratively(workingCode, errorContext, repairContext);
        if (iterFix.code !== workingCode) {
          workingCode = iterFix.code;
          notes.push(...iterFix.fixesApplied);
        }

        const ruleSec = validatePythonSecurity(workingCode);
        if (!ruleSec.safe) {
          res.status(400).json({ error: ruleSec.reason || 'Script rejected by security check.' });
          return;
        }

        const reInspect = iterFix.inspection;
        const stillBroken =
          !reInspect.validSyntax ||
          reInspect.scenes.length === 0 ||
          (reInspect.undefinedNames && reInspect.undefinedNames.length > 0) ||
          Boolean(lastError && iterFix.fixesApplied.length === 0 && preIterative.fixesApplied.length === 0);

        if (stillBroken) {
          const remainingErrContext = [
            !reInspect.validSyntax ? `SyntaxError: ${reInspect.syntaxError || 'Invalid syntax'}` : '',
            reInspect.scenes.length === 0 ? 'No Manim Scene class detected.' : '',
            reInspect.undefinedNames && reInspect.undefinedNames.length > 0
              ? `Undefined symbols: ${reInspect.undefinedNames.join(', ')}`
              : '',
            lastError || '',
          ]
            .filter(Boolean)
            .join('\n');

          try {
            const aiFixed = await autoCorrectUserPythonCode({
              pythonCode: workingCode,
              manimError: remainingErrContext || errorContext,
              sceneName: resolvedScene,
              orientation,
              previousCode,
              ongoingPlan,
            });
            const postStripped = stripRestrictedBoilerplateImports(aiFixed.pythonCode).code;
            const postIterative = await repairPythonCodeIteratively(postStripped, undefined, {
              previousCode,
              sceneName: aiFixed.sceneClassName || resolvedScene,
            });
            const aiSec = validatePythonSecurity(postIterative.code);
            if (!aiSec.safe) {
              res.status(400).json({ error: aiSec.reason || 'Script rejected by security check.' });
              return;
            }
            workingCode = postIterative.code;
            const postInspect = postIterative.inspection;
            resolvedScene =
              postInspect.scenes.includes(aiFixed.sceneClassName)
                ? aiFixed.sceneClassName
                : postInspect.scenes[0] || aiFixed.sceneClassName || resolvedScene;
            if (aiFixed.fixSummary) notes.push(aiFixed.fixSummary);
          } catch (aiErr: unknown) {
            const postRuleCheck = await inspectPythonScenes(workingCode);
            const isNowValid =
              postRuleCheck.validSyntax &&
              postRuleCheck.scenes.length > 0 &&
              (!postRuleCheck.undefinedNames || postRuleCheck.undefinedNames.length === 0);
            if (!isNowValid) {
              const aiMsg = aiErr instanceof Error ? aiErr.message : 'AI auto-correct unavailable.';
              const remainingDetail = !postRuleCheck.validSyntax
                ? `Remaining syntax issue — ${postRuleCheck.syntaxError || 'invalid syntax'}`
                : postRuleCheck.scenes.length === 0
                  ? 'No Manim Scene class detected.'
                  : `Undefined symbols: ${postRuleCheck.undefinedNames?.join(', ')}`;
              res.status(400).json({
                correctedCode: workingCode !== rawCode ? workingCode : undefined,
                changed: workingCode !== rawCode,
                sceneClassName: postRuleCheck.scenes[0] || resolvedScene,
                error: `${remainingDetail}. ${aiMsg}`,
              });
              return;
            }
            resolvedScene = postRuleCheck.scenes[0] || resolvedScene;
          }
        } else {
          resolvedScene =
            reInspect.scenes.includes(sceneName || '')
              ? (sceneName as string)
              : reInspect.scenes[0] || resolvedScene;
        }
      }

      res.json({
        correctedCode: workingCode,
        sceneClassName: resolvedScene,
        changed: workingCode !== rawCode,
        summary:
          notes.length > 0
            ? Array.from(new Set(notes)).join(' · ')
            : 'Code verified — no issues found.',
      });
      });
    } catch (err: unknown) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to auto-correct Python script.',
      });
    }
  });

  app.post('/api/python/suggest-fix', async (req, res) => {
    try {
      const code = String(req.body?.code || '');
      const error = String(req.body?.error || '');
      const sceneName = req.body?.sceneName ? String(req.body.sceneName) : undefined;
      const previousCode = req.body?.previousCode ? String(req.body.previousCode) : undefined;
      const ongoingPlan = parseOngoingPlan(req.body?.ongoingPlan);
      if (!code.trim() || !error.trim()) {
        res.status(400).json({ error: 'Python code and Manim error output are required.' });
        return;
      }
      const suggestion = await runWithAiRouting(parseAiRoutingBody(req.body), () =>
        suggestFixForUserCode({
          pythonCode: code,
          manimError: error,
          sceneName,
          previousCode,
          ongoingPlan,
        })
      );
      res.json(suggestion);
    } catch (err: unknown) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to generate fix suggestion.',
      });
    }
  });

  app.post('/api/python/ai-edit', async (req, res) => {
    try {
      const code = String(req.body?.code || '');
      const previousCode = req.body?.previousCode ? String(req.body.previousCode) : undefined;
      const editInstruction = req.body?.editInstruction ? String(req.body.editInstruction) : undefined;
      const sceneName = req.body?.sceneName ? String(req.body.sceneName) : undefined;
      const orientation = req.body?.orientation === '9:16' ? '9:16' : '16:9';
      const paletteId = normalizePaletteId(
        req.body?.colorPalette,
        req.body?.backgroundColor === 'dark' ? 'dark' : 'light'
      );
      const backgroundColor = getPaletteMode(paletteId);
      const ongoingPlan = parseOngoingPlan(req.body?.ongoingPlan);
      if (!code.trim()) {
        res.status(400).json({ error: 'Python code cannot be empty.' });
        return;
      }
      await runWithAiRouting(parseAiRoutingBody(req.body), async () => {
        const result = await analyzeAndAiEditCode({
          pythonCode: code,
          previousCode,
          editInstruction,
          sceneName,
          orientation,
          backgroundColor,
          colorPalette: paletteId,
          ongoingPlan,
        });

        let cleanedCode = stripRestrictedBoilerplateImports(result.editedCode || code).code;
        const repaired = await repairPythonCodeIteratively(cleanedCode, undefined, {
          previousCode: previousCode || code,
          sceneName: result.sceneClassName || sceneName,
        });
        cleanedCode = repaired.code;
        const sec = validatePythonSecurity(cleanedCode);
        if (!sec.safe) {
          res.status(400).json({ error: sec.reason || 'AI edited code failed security verification.' });
          return;
        }
        const resolvedScene =
          repaired.inspection.scenes.includes(result.sceneClassName)
            ? result.sceneClassName
            : repaired.inspection.scenes[0] || result.sceneClassName || sceneName || 'MainScene';

        let savedLibraryInfo: { libraryItemId: string; libraryVersionId: string; libraryVersionNumber: number } | undefined;
        const reqLibId = req.body?.libraryItemId ? String(req.body.libraryItemId) : undefined;
        if (reqLibId) {
          try {
            const vRes = await addCodeVersion(reqLibId, {
              code: cleanedCode,
              label: 'ai-edit',
              note: editInstruction ? `AI edit: ${editInstruction.slice(0, 100)}` : 'AI inspect & fix',
              sceneClassName: resolvedScene,
              maskSecrets: true,
            });
            savedLibraryInfo = {
              libraryItemId: vRes.item.id,
              libraryVersionId: vRes.version.versionId,
              libraryVersionNumber: vRes.version.versionNumber,
            };
          } catch {
            // Do not block AI edit response if library item doesn't exist
          }
        }

        const usage = getActiveAiRouting();
        res.json({
          ...result,
          editedCode: cleanedCode,
          sceneClassName: resolvedScene,
          ...(savedLibraryInfo || {}),
          ...(usage?.lastProviderUsed ? { providerUsed: usage.lastProviderUsed } : {}),
          ...(usage?.lastModelUsed ? { modelUsed: usage.lastModelUsed } : {}),
        });
      });
    } catch (err: unknown) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'AI code analysis and edit failed.',
      });
    }
  });

  app.post('/api/vibe/edit', async (req, res) => {
    try {
      const body = req.body ?? {};
      const code = String(body.code || '');
      const instruction = String(body.instruction || '').trim();
      if (!code.trim()) {
        res.status(400).json({ error: 'Python code cannot be empty.' });
        return;
      }
      if (!instruction) {
        res.status(400).json({ error: 'Please tell AI what to change in this animation.' });
        return;
      }
      const rawHistory = Array.isArray(body.history) ? body.history : [];
      const history: VibeEditHistoryItem[] = rawHistory
        .slice(-6)
        .filter((h: unknown): h is Record<string, unknown> => Boolean(h && typeof h === 'object'))
        .map((h: Record<string, unknown>) => ({
          role: h.role === 'assistant' ? 'assistant' : 'user',
          text: String(h.text || '').slice(0, 400),
        }))
        .filter((h: VibeEditHistoryItem) => h.text.trim().length > 0);
      const editTarget: VibeEditTarget = body.editTarget === 'voice' ? 'voice' : 'picture';
      const modelTier: VibeModelTier = body.modelTier === 'careful' ? 'careful' : 'fast';
      const orientation = body.orientation === '9:16' ? '9:16' : '16:9';
      const paletteId = normalizePaletteId(body.palette ?? body.colorPalette, 'light');
      const routing = parseAiRoutingBody(body);
      const chapterContext = Array.isArray(body.chapterContext)
        ? body.chapterContext
            .filter((c: unknown): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
            .map((c: Record<string, unknown>) => ({
              id: String(c.id || ''),
              title: String(c.title || ''),
              blocks: Array.isArray(c.blocks) ? c.blocks.map(String) : [],
            }))
        : undefined;

      const result = await vibeEditManimCode({
        code,
        instruction,
        history,
        palette: paletteId,
        orientation,
        chapterContext,
        editTarget,
        modelTier,
        aiProvider: routing.aiProvider,
        arenaModel: routing.arenaModel,
        sceneName: body.sceneName ? String(body.sceneName) : undefined,
        classLevel: body.classLevel ? String(body.classLevel) : undefined,
        subject: body.subject ? String(body.subject) : undefined,
        topic: body.topic ? String(body.topic) : undefined,
        voiceoverLanguage: normalizeVoiceLanguage(body.voiceoverLanguage ?? body.language, 'Nepali'),
      });

      const patchedCode = result.patchedCode || code;
      const blockMap = extractBlockVoiceoversFromCode(patchedCode);
      const lintIssues: Array<{ blockId: string; issues: string[] }> = [];
      for (const [blkId, voText] of blockMap.entries()) {
        const lint = lintNepaliEnglishNarration(voText);
        if (!lint.passed) {
          lintIssues.push({ blockId: blkId, issues: lint.issues });
        }
      }

      let savedLibraryInfo: { libraryItemId: string; libraryVersionId: string; libraryVersionNumber: number } | undefined;
      const reqLibId = body.libraryItemId ? String(body.libraryItemId) : undefined;
      if (reqLibId) {
        try {
          const vRes = await addCodeVersion(reqLibId, {
            code: patchedCode,
            label: 'ai-edit',
            note: `Vibe edit: ${instruction.slice(0, 100)}`,
            sceneClassName: result.sceneClassName,
            maskSecrets: true,
          });
          savedLibraryInfo = {
            libraryItemId: vRes.item.id,
            libraryVersionId: vRes.version.versionId,
            libraryVersionNumber: vRes.version.versionNumber,
          };
        } catch {
          // Non-fatal if item missing
        }
      }

      res.json({
        patchedCode,
        sceneClassName: result.sceneClassName,
        summary: result.summary,
        changedBlocks: result.changedBlocks,
        risks: result.risks,
        tokensUsed: result.tokensUsed,
        lintIssues,
        ...(savedLibraryInfo || {}),
        ...(result.providerUsed ? { providerUsed: result.providerUsed } : {}),
        ...(result.modelUsed ? { modelUsed: result.modelUsed } : {}),
      });
    } catch (err: unknown) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Vibe edit failed.',
      });
    }
  });

  app.post('/api/prompts/suggest-animo', async (req, res) => {
    try {
      const promptText = String(req.body?.prompt || '').trim();
      if (!promptText) {
        res.status(400).json({ error: 'Please write a short prompt or topic first.' });
        return;
      }
      const requestedLevel = normalizeClassLevel(req.body?.classLevel);
      const subject = normalizeSubject(req.body?.subject, requestedLevel);
      const paletteId = normalizePaletteId(
        req.body?.colorPalette,
        req.body?.backgroundColor === 'dark' ? 'dark' : 'light'
      );
      const backgroundColor = getPaletteMode(paletteId);
      const orientation = req.body?.orientation === '9:16' ? '9:16' : '16:9';
      const durationSec = Math.min(600, Math.max(15, Math.round(Number(req.body?.durationSec || 60))));

      await runWithAiRouting(parseAiRoutingBody(req.body), async () => {
        const suggestion = await suggestAnimoPrompt({
          prompt: promptText,
          classLevel: requestedLevel,
          subject,
          backgroundColor,
          colorPalette: paletteId,
          orientation,
          durationSec,
        });
        const usage = getActiveAiRouting();
        res.json({
          ...suggestion,
          ...(usage?.lastProviderUsed ? { providerUsed: usage.lastProviderUsed } : {}),
          ...(usage?.lastModelUsed ? { modelUsed: usage.lastModelUsed } : {}),
        });
      });
    } catch (err: unknown) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Could not suggest Animo prompt.',
      });
    }
  });

  app.post('/api/storyboard/plan', async (req, res) => {
    try {
      const promptText = String(req.body?.prompt || '').trim();
      if (!promptText) {
        res.status(400).json({ error: 'Please describe your animation concept first to plan a storyboard.' });
        return;
      }
      const requestedLevel = normalizeClassLevel(req.body?.classLevel);
      const subject = normalizeSubject(req.body?.subject, requestedLevel);
      const durationSec = Math.min(600, Math.max(15, Math.round(Number(req.body?.durationSec || 60))));
      const voiceoverLanguage = normalizeVoiceLanguage(req.body?.voiceoverLanguage, req.body?.language);
      const colorPalette = normalizePaletteId(req.body?.colorPalette, req.body?.backgroundColor === 'dark' ? 'dark' : 'light');

      await runWithAiRouting(parseAiRoutingBody(req.body), async () => {
        const storyboard = await generateAnimationStoryboard({
          prompt: promptText,
          classLevel: requestedLevel,
          subject,
          durationSec,
          voiceoverLanguage,
          colorPalette,
        });
        const usage = getActiveAiRouting();
        res.json({
          storyboard,
          ...(usage?.lastProviderUsed ? { providerUsed: usage.lastProviderUsed } : {}),
          ...(usage?.lastModelUsed ? { modelUsed: usage.lastModelUsed } : {}),
        });
      });
    } catch (err: unknown) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to build storyboard plan.',
      });
    }
  });

  app.post('/api/voiceover/preview', async (req, res) => {
    try {
      const voiceoverVoice = normalizeVoice(req.body?.voiceoverVoice ?? req.body?.voice);
      const voiceoverLanguage = normalizeVoiceLanguage(
        req.body?.voiceoverLanguage ?? req.body?.language
      );
      const voiceSpeed = normalizeVoSpeed(req.body?.voiceoverSpeed ?? req.body?.speed);
      const voiceEngine = normalizeVoiceEngine(req.body?.voiceEngine);
      const voiceStudioUrl = normalizeVoiceStudioUrl(req.body?.voiceStudioUrl);
      const voiceStudioModel = req.body?.voiceStudioModel
        ? normalizeVoiceStudioModel(req.body.voiceStudioModel)
        : undefined;
      const voiceStudioVoice = req.body?.voiceStudioVoice
        ? normalizeVoiceStudioVoice(req.body.voiceStudioVoice)
        : undefined;
      const ttsNumberMode = normalizeTtsNumberMode(req.body?.ttsNumberMode);
      const testNumbers = Boolean(req.body?.testNumbers);
      const sampleTextOverride =
        typeof req.body?.sampleTextOverride === 'string' && req.body.sampleTextOverride.trim()
          ? req.body.sampleTextOverride.trim()
          : typeof req.body?.script === 'string' && req.body.script.trim()
            ? req.body.script.trim()
            : undefined;

      const sample = await generateVoicePreviewSample(
        voiceoverVoice,
        voiceoverLanguage,
        voiceSpeed,
        {
          voiceEngine,
          voiceStudioUrl,
          voiceStudioModel,
          voiceStudioVoice,
          ttsNumberMode,
          testNumbers,
          sampleTextOverride,
        }
      );
      const audioDataUrl = `data:audio/wav;base64,${sample.wavBuffer.toString('base64')}`;
      res.json({
        audioDataUrl,
        mimeType: 'audio/wav',
        usedFallback: sample.usedFallback,
        engineUsed: sample.engineUsed,
        personaDisplayName: sample.personaDisplayName,
        voiceSpeed,
        ttsNumberMode,
        sampleText: sample.spokenText,
        ...(sample.warning ? { warning: sample.warning } : {}),
        ...(sample.fallbackReason ? { fallbackReason: sample.fallbackReason } : {}),
      });
    } catch (err: unknown) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Could not preview selected voice.',
      });
    }
  });

  app.post('/api/jobs/scene-breakdown', async (req, res) => {
    try {
      const code = String(req.body?.code || '');
      const sceneName = String(req.body?.sceneName || '');
      const voiceoverScript = req.body?.voiceoverScript ? String(req.body.voiceoverScript) : undefined;
      if (!code.trim()) {
        res.json({ sceneSegments: [] });
        return;
      }
      const sceneSegments = await buildSceneSegmentsForJob({
        code,
        sceneName,
        fallbackVoiceoverScript: voiceoverScript,
      });
      res.json({ sceneSegments });
    } catch (err: unknown) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to parse scene segments.',
      });
    }
  });

  app.post('/api/jobs/export-quality', (req, res) => {
    const body = req.body ?? {};
    const code = String(body.code || '');
    const sceneName = String(body.sceneName || '');
    if (!code.trim()) {
      res.status(400).json({ error: 'Python code is required to export high-resolution video.' });
      return;
    }
    const targetRes = normalizeVideoResolution(body.resolution, '1080p');
    const targetFps = normalizeExportFps(body.fps, 30);
    const customNarrations: Record<number, string> = {};
    const sceneSpeeds: Record<number, number> = {};
    const sceneMuted: Record<number, boolean> = {};
    if (Array.isArray(body.sceneSegments)) {
      for (const seg of body.sceneSegments as StoredSceneSegment[]) {
        if (typeof seg?.index === 'number') {
          if (typeof seg.narration === 'string' && seg.narration.trim()) {
            customNarrations[seg.index] = seg.narration.trim();
          }
          if (typeof seg.speed === 'number' && seg.speed > 0) {
            sceneSpeeds[seg.index] = seg.speed;
          }
          if (seg.muted) {
            sceneMuted[seg.index] = true;
          }
        }
      }
    }

    const job = createJob(body.mode === 'text' ? 'text' : 'python');
    job.statusLabel = targetFps === 60
      ? `Rendering ${targetRes.toUpperCase()} · 60FPS export`
      : `Rendering ${targetRes.toUpperCase()} export`;
    job.fastPreview = false;
    job.fps = targetFps;
    const paletteId = body.colorPalette ? normalizePaletteId(body.colorPalette) : undefined;
    void runDirectPythonJob(job, {
      code,
      sceneName,
      resolution: targetRes,
      fps: targetFps,
      fastPreview: false,
      orientation: body.orientation === '9:16' ? '9:16' : '16:9',
      mode: body.mode === 'text' ? 'text' : 'python',
      title: body.title ? String(body.title) : undefined,
      prompt: body.prompt ? String(body.prompt) : undefined,
      colorPalette: paletteId,
      textScale: normalizeScale(body.textScale),
      objectScale: normalizeScale(body.objectScale),
      includeBrandingOutro: body.includeBrandingOutro !== false,
      narrateBrandingOutro: body.narrateBrandingOutro !== false,
      voiceoverEnabled: Boolean(body.voiceoverEnabled),
      voiceoverVoice: normalizeVoice(body.voiceoverVoice),
      voiceoverLanguage: normalizeVoiceLanguage(body.voiceoverLanguage),
      voiceoverSpeed: normalizeVoSpeed(body.voiceoverSpeed),
      voiceEngine: normalizeVoiceEngine(body.voiceEngine),
      voiceStudioUrl: normalizeVoiceStudioUrl(body.voiceStudioUrl),
      voiceStudioModel: body.voiceStudioModel ? normalizeVoiceStudioModel(body.voiceStudioModel) : undefined,
      voiceStudioVoice: body.voiceStudioVoice ? normalizeVoiceStudioVoice(body.voiceStudioVoice) : undefined,
      ttsNumberMode: normalizeTtsNumberMode(body.ttsNumberMode),
      watermark: normalizeWatermarkSettings(body.watermark),
      autoCorrect: true,
      customNarrations: Object.keys(customNarrations).length > 0 ? customNarrations : undefined,
      sceneSpeeds: Object.keys(sceneSpeeds).length > 0 ? sceneSpeeds : undefined,
      sceneMuted: Object.keys(sceneMuted).length > 0 ? sceneMuted : undefined,
      skipProjectSave: true,
      preciseSync: Boolean(body.preciseSync),
      libraryItemId: body.libraryItemId ? String(body.libraryItemId) : undefined,
      libraryName: body.libraryName ? String(body.libraryName) : undefined,
      librarySeries: body.librarySeries ? String(body.librarySeries) : undefined,
      libraryPartNo: body.libraryPartNo !== undefined && body.libraryPartNo !== null ? Number(body.libraryPartNo) : undefined,
      libraryPartOf: body.libraryPartOf !== undefined && body.libraryPartOf !== null ? Number(body.libraryPartOf) : undefined,
    });
    res.json({ jobId: job.jobId, resolution: targetRes, fps: targetFps });
  });

  app.post('/api/jobs/edit-scene', async (req, res) => {
    try {
      const body = req.body ?? {};
      let code = String(body.code || '');
      let sceneName = String(body.sceneName || '');
      const instruction = String(body.instruction || '').trim();
      const targetSceneIndex = Number(body.targetSceneIndex ?? 0);
      const orientation = body.orientation === '9:16' ? '9:16' : '16:9';
      const paletteId = body.colorPalette
        ? normalizePaletteId(body.colorPalette)
        : body.backgroundColor === 'dark'
        ? 'deep_slate'
        : 'warm_editorial';
      const backgroundColor = getPaletteMode(paletteId);
      const resolution = normalizeVideoResolution(body.resolution, '480p');
      const targetFps = normalizeRenderFps(body.fps);
      const voLang = normalizeVoiceLanguage(body.voiceoverLanguage);
      const voVoice = normalizeVoice(body.voiceoverVoice);
      const sceneSegmentsInput = Array.isArray(body.sceneSegments) ? (body.sceneSegments as StoredSceneSegment[]) : [];

      if (!code.trim()) {
        res.status(400).json({ error: 'Python code is required to edit a scene.' });
        return;
      }

      const customNarrations: Record<number, string> = {};
      const sceneSpeeds: Record<number, number> = {};
      const sceneMuted: Record<number, boolean> = {};
      for (const seg of sceneSegmentsInput) {
        if (typeof seg?.index === 'number') {
          if (typeof seg.narration === 'string' && seg.narration.trim()) {
            customNarrations[seg.index] = seg.narration.trim();
          }
          if (typeof seg.speed === 'number' && seg.speed > 0) {
            sceneSpeeds[seg.index] = seg.speed;
          }
          if (seg.muted) {
            sceneMuted[seg.index] = true;
          }
        }
      }

      let changeNote: string | undefined;
      if (instruction) {
        const targetSeg =
          sceneSegmentsInput.find((s) => s.index === targetSceneIndex) ||
          (await analyzeManimSegments(code, sceneName, 8))[targetSceneIndex];
        if (!targetSeg) {
          res.status(400).json({ error: 'Target scene segment could not be located in script.' });
          return;
        }
        const routing = parseAiRoutingBody(body);
        const aiEdited = await runWithAiRouting(routing, () =>
          editSceneWithAi({
            pythonCode: code,
            sceneClassName: sceneName,
            targetSceneIndex: targetSeg.index,
            targetSceneLabel: targetSeg.label,
            lineStart: targetSeg.lineStart,
            lineEnd: targetSeg.lineEnd,
            codeExcerpt: targetSeg.codeExcerpt,
            instruction,
            currentNarration: customNarrations[targetSeg.index],
            speedMultiplier: sceneSpeeds[targetSeg.index],
            orientation,
            backgroundColor,
            voiceoverLanguage: voLang,
          })
        );
        code = aiEdited.pythonCode;
        sceneName = aiEdited.sceneClassName || sceneName;
        if (aiEdited.updatedSceneNarration?.trim()) {
          customNarrations[targetSeg.index] = aiEdited.updatedSceneNarration.trim();
        }
        changeNote = aiEdited.changeSummary;
      }

      const job = createJob(body.mode === 'text' ? 'text' : 'python');
      if (changeNote) {
        job.autoCorrected = true;
        job.autoCorrectionSummary = changeNote;
      }
      void runDirectPythonJob(job, {
        code,
        sceneName,
        resolution,
        fps: targetFps,
        orientation,
        mode: body.mode === 'text' ? 'text' : 'python',
        title: body.title ? String(body.title) : undefined,
        prompt: body.prompt ? String(body.prompt) : undefined,
        colorPalette: paletteId,
        textScale: normalizeScale(body.textScale),
        objectScale: normalizeScale(body.objectScale),
        includeBrandingOutro: body.includeBrandingOutro !== false,
        narrateBrandingOutro: body.narrateBrandingOutro !== false,
        voiceoverEnabled: Boolean(body.voiceoverEnabled),
        voiceoverVoice: voVoice,
        voiceoverLanguage: voLang,
        voiceoverSpeed: normalizeVoSpeed(body.voiceoverSpeed),
        voiceEngine: normalizeVoiceEngine(body.voiceEngine),
        voiceStudioUrl: normalizeVoiceStudioUrl(body.voiceStudioUrl),
        voiceStudioModel: body.voiceStudioModel ? normalizeVoiceStudioModel(body.voiceStudioModel) : undefined,
        voiceStudioVoice: body.voiceStudioVoice ? normalizeVoiceStudioVoice(body.voiceStudioVoice) : undefined,
        ttsNumberMode: normalizeTtsNumberMode(body.ttsNumberMode),
        watermark: normalizeWatermarkSettings(body.watermark),
        autoCorrect: true,
        previousCode: String(body.code || ''),
        customNarrations: Object.keys(customNarrations).length > 0 ? customNarrations : undefined,
        sceneSpeeds: Object.keys(sceneSpeeds).length > 0 ? sceneSpeeds : undefined,
        sceneMuted: Object.keys(sceneMuted).length > 0 ? sceneMuted : undefined,
        preciseSync: Boolean(body.preciseSync),
        libraryItemId: body.libraryItemId ? String(body.libraryItemId) : undefined,
        libraryName: body.libraryName ? String(body.libraryName) : undefined,
        librarySeries: body.librarySeries ? String(body.librarySeries) : undefined,
        libraryPartNo: body.libraryPartNo !== undefined && body.libraryPartNo !== null ? Number(body.libraryPartNo) : undefined,
        libraryPartOf: body.libraryPartOf !== undefined && body.libraryPartOf !== null ? Number(body.libraryPartOf) : undefined,
        ...parseAiRoutingBody(body),
      });
      res.json({ jobId: job.jobId, changeSummary: changeNote });
    } catch (err: unknown) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to apply scene edit.',
      });
    }
  });

  app.post('/api/jobs/apply-speed', async (req, res) => {
    try {
      const videoUrl = String(req.body?.videoUrl || '').trim();
      const speedMultiplier = Number(req.body?.speedMultiplier || 1.0);
      const title = req.body?.title ? String(req.body.title) : 'math_animation';
      const resolution = normalizeVideoResolution(req.body?.resolution, '480p');
      const targetFps = normalizeRenderFps(req.body?.fps);
      if (!videoUrl) {
        res.status(400).json({ error: 'Source video URL is required.' });
        return;
      }
      const speedRes = await applyVideoSpeedFilter({
        sourceVideoUrlOrFilename: videoUrl,
        speedMultiplier,
      });
      const resSuffix = targetFps && targetFps >= 48 ? `${resolution}_${Math.round(targetFps)}fps` : resolution;
      const filename = sanitizeFilename(`${title}_${speedMultiplier.toFixed(2)}x`, resSuffix);
      res.json({
        ...speedRes,
        filename,
        speedMultiplier,
      });
    } catch (err: unknown) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to change video speed.',
      });
    }
  });

  app.get('/api/jobs/:jobId', (req, res) => {
    const job = jobs.get(req.params.jobId);
    if (!job) {
      res.status(404).json({ error: 'Render job not found.' });
      return;
    }
    res.json(job);
  });

  app.post('/api/jobs/:jobId/cancel', async (req, res) => {
    const jobId = req.params.jobId;
    clearVoiceJobTimer(jobId);
    const job = jobs.get(jobId);
    if (!job) {
      const persisted = await loadPersistedVoiceJob(jobId);
      if (!persisted) {
        res.status(404).json({ error: 'Render job not found.' });
        return;
      }
      await savePersistedVoiceJob({ ...persisted, status: 'cancelled' });
      res.json({ ok: true, jobId });
      return;
    }
    job.cancelled = true;
    cancelManimJob(job.jobId);
    for (const ch of job.chapters || []) {
      const safeId = ch.id.replace(/[^a-zA-Z0-9_-]/g, '') || 'part';
      cancelManimJob(`${job.jobId}:ch:${safeId}`);
      if (ch.status === 'rendering' || ch.status === 'pending') {
        ch.status = 'cancelled';
      }
    }
    if (job.status !== 'completed' && job.status !== 'failed') {
      job.status = 'cancelled';
      job.statusLabel = 'Cancelled';
      job.error = 'Render cancelled by user.';
    }
    const persisted = await loadPersistedVoiceJob(jobId);
    if (persisted) {
      await savePersistedVoiceJob({ ...persisted, status: 'cancelled' }).catch(() => {});
    }
    res.json({ ok: true, jobId: job.jobId });
  });

  app.get('/api/media/:filename', async (req, res) => {
    const safeName = path.basename(req.params.filename);
    if (!safeName.endsWith('.mp4')) {
      res.status(400).json({ error: 'Invalid media filename.' });
      return;
    }
    const filePath = path.join(MEDIA_DIR, safeName);
    try {
      await fs.access(filePath);
    } catch {
      res.status(404).json({ error: 'Video file not found.' });
      return;
    }
    const downloadName = typeof req.query.download === 'string' && req.query.download
      ? path.basename(req.query.download).replace(/[^a-zA-Z0-9_.-]/g, '_')
      : null;
    if (downloadName) {
      res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
    }
    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(filePath);
  });

  app.post('/api/notebook/evaluate', async (req, res) => {
    try {
      const body = req.body ?? {};
      const language = normalizeVoiceLanguage(body.language, 'Nepali');
      const plan = body.plan && typeof body.plan === 'object' ? (body.plan as NotebookSolutionPlan) : undefined;
      const pythonCode = typeof body.pythonCode === 'string' ? body.pythonCode : '';
      const sceneClassName = typeof body.sceneClassName === 'string' ? body.sceneClassName : undefined;
      const enabledPatterns = parseEnabledPatterns(body.enabledPatterns);

      let workingPlan = plan;
      let synthesizedCode = pythonCode;
      if (!workingPlan && body.question) {
        const playbookId = detectTopicPlaybook(String(body.question), '');
        workingPlan =
          playbookId === 'indices_surds'
            ? buildGoldenIndicesPlan(normalizeDetailLevel(body.detailLevel))
            : buildGoldenDemoPlanByTopic(playbookId, normalizeDetailLevel(body.detailLevel));
      }
      if (workingPlan && !synthesizedCode) {
        const synth = synthesizeNotebookLessonPython({
          plan: workingPlan,
          paletteId: body.colorPalette ? normalizePaletteId(body.colorPalette) : undefined,
        });
        synthesizedCode = synth.code;
      }

      const staticCheck = synthesizedCode
        ? await evaluateScriptStudioReady(synthesizedCode, sceneClassName)
        : undefined;

      if (!workingPlan) {
        res.status(400).json({ error: 'Provide either a notebook plan or question.' });
        return;
      }

      const { verifiedPlan, report } = verifyAndFilterNotebookPlan(workingPlan, {
        language,
        enabledPatterns,
        ...(staticCheck || {}),
      });
      res.json({
        plan: verifiedPlan,
        report,
        pythonCode: synthesizedCode || undefined,
      });
    } catch (err: unknown) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to evaluate notebook detail score.',
      });
    }
  });

  app.post('/api/notebook/add-detail', async (req, res) => {
    try {
      const body = req.body ?? {};
      const plan = body.plan && typeof body.plan === 'object' ? (body.plan as NotebookSolutionPlan) : undefined;
      const rawPattern = String(body.patternId || '').trim();
      if (!plan || !ALL_PATTERN_IDS.includes(rawPattern as NotebookPatternId)) {
        res.status(400).json({ error: 'Valid notebook plan and patternId (D1–D16) are required.' });
        return;
      }
      const result = await runWithAiRouting(parseAiRoutingBody(body), () =>
        generateMissingDetailAnnotation({
          plan,
          patternId: rawPattern as NotebookPatternId,
          language: normalizeVoiceLanguage(body.language, 'Nepali'),
          paletteId: body.colorPalette ? normalizePaletteId(body.colorPalette) : undefined,
        })
      );
      res.json(result);
    } catch (err: unknown) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to generate missing notebook detail.',
      });
    }
  });

  app.post('/api/notebook/import', express.json({ limit: '25mb' }), async (req, res) => {
    try {
      const body = req.body ?? {};
      const filesRaw = Array.isArray(body.files) ? body.files : [];
      if (filesRaw.length === 0 || filesRaw.length > 6) {
        res.status(400).json({ error: 'Please upload between 1 and 6 notebook images or PDF pages.' });
        return;
      }
      const allowedMimes = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'application/pdf']);
      const maxDecodedBytes = 6 * 1024 * 1024;
      const validatedFiles: { mimeType: string; dataBase64: string; name?: string }[] = [];
      for (const f of filesRaw) {
        if (!f || typeof f !== 'object') {
          res.status(400).json({ error: 'Malformed file entry in notebook import request.' });
          return;
        }
        const mime = String((f as Record<string, unknown>).mimeType || '').toLowerCase().trim();
        let dataBase64 = String((f as Record<string, unknown>).dataBase64 || '').trim();
        if (dataBase64.startsWith('data:')) {
          const commaIdx = dataBase64.indexOf(',');
          if (commaIdx !== -1) dataBase64 = dataBase64.slice(commaIdx + 1);
        }
        if (!allowedMimes.has(mime)) {
          res.status(400).json({ error: `Unsupported file type "${mime}". Allowed: PNG, JPEG, WEBP, PDF.` });
          return;
        }
        if (!dataBase64 || Buffer.byteLength(dataBase64, 'base64') > maxDecodedBytes) {
          res.status(400).json({ error: 'Each notebook file must be non-empty and under 6 MB.' });
          return;
        }
        validatedFiles.push({
          mimeType: mime,
          dataBase64,
          name: (f as Record<string, unknown>).name ? String((f as Record<string, unknown>).name).slice(0, 120) : undefined,
        });
      }

      const result = await runWithAiRouting(parseAiRoutingBody(body), () =>
        importNotebookPages({
          files: validatedFiles,
          classLevel: body.classLevel ? String(body.classLevel) : undefined,
          subject: body.subject ? String(body.subject) : undefined,
          language: normalizeVoiceLanguage(body.language, 'Nepali'),
        })
      );
      res.json(result);
    } catch (err: unknown) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to import handwritten notebook pages.',
      });
    }
  });

  app.get('/api/notebook/demo', async (req, res) => {
    try {
      const prompt = String(req.query.prompt || '');
      const rawPlaybook = String(req.query.playbookId || '').trim();
      const playbookId = (rawPlaybook || detectTopicPlaybook(prompt, '')) as Parameters<
        typeof buildGoldenDemoPlanByTopic
      >[0];
      const detailLevel = normalizeDetailLevel(req.query.detailLevel);
      const paletteId = req.query.colorPalette ? normalizePaletteId(req.query.colorPalette) : 'classic_white';
      const language = normalizeVoiceLanguage(req.query.language, 'Nepali');
      const plan =
        playbookId === 'indices_surds'
          ? buildGoldenIndicesPlan(detailLevel)
          : buildGoldenDemoPlanByTopic(playbookId, detailLevel);
      const synth = synthesizeNotebookLessonPython({ plan, paletteId });
      const staticCheck = await evaluateScriptStudioReady(synth.code, synth.sceneClassName);
      const { verifiedPlan, report } = verifyAndFilterNotebookPlan(plan, {
        language,
        ...staticCheck,
        assertCount: synth.assertCount,
      });
      res.json({
        plan: verifiedPlan,
        report,
        pythonCode: synth.code,
        sceneClassName: synth.sceneClassName,
      });
    } catch (err: unknown) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to build notebook demo lesson.',
      });
    }
  });

  app.get('/api/projects', async (_req, res) => {
    const projects = await listProjects();
    res.json({ projects });
  });

  app.delete('/api/projects/:id', async (req, res) => {
    const projects = await deleteProject(req.params.id);
    res.json({ projects });
  });

  // ============================================================================
  // Code Library & History Endpoints (v15)
  // ============================================================================

  const formatZodError = (err: z.ZodError): string =>
    err.issues
      .map((i) => `${i.path.length > 0 ? `${i.path.join('.')}: ` : ''}${i.message}`)
      .slice(0, 3)
      .join('; ') || 'Invalid request payload.';

  const zSafeNameSchema = z
    .string()
    .trim()
    .min(1, 'Name must be 1–120 characters.')
    .max(120, 'Name must be 120 characters or fewer.')
    .refine((v) => !/[\\/:*?"<>|\x00-\x1f]/.test(v) && !v.includes('..'), {
      message: 'Name cannot contain path characters (/ \\ : * ? " < > |).',
    });

  const zSafeCodeSchema = z
    .string()
    .min(1, 'Python code cannot be empty.')
    .refine((v) => Buffer.byteLength(v, 'utf8') <= CODE_LIBRARY_MAX_BYTES, {
      message: 'Code exceeds 500 KB maximum limit.',
    });

  const zTagsArraySchema = z
    .array(z.string().trim().min(1).max(40))
    .max(CODE_LIBRARY_MAX_TAGS, `At most ${CODE_LIBRARY_MAX_TAGS} tags allowed.`);

  const zVoiceSettingsSchema = z
    .object({
      voiceoverEnabled: z.boolean().optional(),
      voiceoverLanguage: z.enum(['English', 'Nepali']).optional(),
      voiceoverVoice: z.string().max(60).optional(),
      voiceoverSpeed: z.number().min(0.5).max(2.0).optional(),
      ttsNumberMode: z.string().max(40).optional(),
      voiceEngine: z.string().max(40).optional(),
      voiceStudioModel: z.string().max(80).optional(),
      voiceStudioVoice: z.string().max(80).optional(),
      preciseSync: z.boolean().optional(),
      includeBrandingOutro: z.boolean().optional(),
      colorPalette: z.string().max(40).optional(),
      watermark: z.unknown().optional(),
      prompt: z.string().max(8000).optional(),
    })
    .passthrough()
    .optional();

  const zCreateLibraryItemSchema = z.object({
    name: zSafeNameSchema,
    code: zSafeCodeSchema,
    series: z.string().max(80).optional(),
    partNo: z.number().int().positive().nullable().optional(),
    partOf: z.number().int().positive().nullable().optional(),
    classLevel: z.string().max(40).optional(),
    subject: z.string().max(60).optional(),
    topic: z.string().max(120).optional(),
    chapter: z.string().max(80).optional(),
    tags: zTagsArraySchema.optional(),
    notes: z.string().max(4000).optional(),
    sceneClassName: z.string().max(80).optional(),
    orientation: z.enum(['16:9', '9:16']).optional(),
    language: z.enum(['Nepali', 'English', 'Both']).optional(),
    isTemplate: z.boolean().optional(),
    parentItemId: z.string().max(80).nullable().optional(),
    source: z.enum(['pasted', 'ai-generated', 'uploaded-file', 'from-render']).optional(),
    label: z.enum(['auto', 'render', 'manual', 'ai-edit', 'restore']).optional(),
    note: z.string().max(160).optional(),
    narrationScript: z.string().max(20000).optional(),
    voiceSettings: zVoiceSettingsSchema,
    maskSecrets: z.boolean().optional(),
  });

  const zUpdateLibraryItemSchema = z.object({
    name: zSafeNameSchema.optional(),
    series: z.string().max(80).optional(),
    partNo: z.number().int().positive().nullable().optional(),
    partOf: z.number().int().positive().nullable().optional(),
    classLevel: z.string().max(40).optional(),
    subject: z.string().max(60).optional(),
    topic: z.string().max(120).optional(),
    chapter: z.string().max(80).optional(),
    tags: zTagsArraySchema.optional(),
    notes: z.string().max(4000).optional(),
    sceneClassName: z.string().max(80).optional(),
    orientation: z.enum(['16:9', '9:16']).optional(),
    language: z.enum(['Nepali', 'English', 'Both']).optional(),
    starred: z.boolean().optional(),
    archived: z.boolean().optional(),
    isTemplate: z.boolean().optional(),
    voiceSettings: zVoiceSettingsSchema,
    versionIdForNote: z.string().max(80).optional(),
    versionNote: z.string().max(160).optional(),
  });

  const zAddVersionSchema = z.object({
    code: zSafeCodeSchema,
    label: z.enum(['auto', 'render', 'manual', 'ai-edit', 'restore']).optional(),
    note: z.string().max(160).optional(),
    narrationScript: z.string().max(20000).optional(),
    sceneClassName: z.string().max(80).optional(),
    voiceSettings: zVoiceSettingsSchema,
    maskSecrets: z.boolean().optional(),
  });

  const zRestoreVersionSchema = z.object({
    note: z.string().max(160).optional(),
  });

  const zDuplicateLibraryItemSchema = z.object({
    newName: zSafeNameSchema.optional(),
    newPartNo: z.number().int().positive().nullable().optional(),
    clearTemplate: z.boolean().optional(),
  });

  const zBulkLibrarySchema = z.object({
    itemIds: z.array(z.string().min(1).max(80)).min(1, 'Select at least one library item.').max(200),
    action: z.enum(['add-tag', 'set-series', 'archive', 'unarchive']),
    value: z.string().max(80).optional(),
  });

  const zImportLibrarySchema = z.object({
    zipBase64: z.string().optional(),
    jsonData: z.unknown().optional(),
    filename: z.string().max(180).optional(),
    dryRun: z.boolean().optional(),
    conflictResolutions: z.record(z.string(), z.enum(['keep-both', 'replace', 'skip'])).optional(),
  });

  function sendLibraryError(res: express.Response, err: unknown) {
    if (err instanceof CodeSecretDetectedError) {
      res.status(400).json({
        error: err.message,
        code: 'SECRET_DETECTED',
        matches: err.matches,
      });
      return;
    }
    if (err instanceof LibraryValidationError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Code library request failed.',
    });
  }

  app.get('/api/library', async (req, res) => {
    try {
      const starredParam = req.query.starred;
      const archivedParam = req.query.archived;
      const failedParam = req.query.failed;
      const templatesParam = req.query.templates;
      const trashedParam = req.query.trashed;
      const sortParam = String(req.query.sort || 'recent');
      const result = await listCodeItems({
        query: req.query.query ? String(req.query.query) : undefined,
        series: req.query.series ? String(req.query.series) : undefined,
        classLevel: req.query.class ? String(req.query.class) : req.query.classLevel ? String(req.query.classLevel) : undefined,
        subject: req.query.subject ? String(req.query.subject) : undefined,
        tag: req.query.tag ? String(req.query.tag) : undefined,
        starred: starredParam === '1' || starredParam === 'true' ? true : undefined,
        archived:
          archivedParam === 'all'
            ? 'all'
            : archivedParam === '1' || archivedParam === 'true'
            ? true
            : false,
        failedOnly: failedParam === '1' || failedParam === 'true',
        templatesOnly: templatesParam === '1' || templatesParam === 'true',
        trashed: trashedParam === 'only' ? 'only' : trashedParam === 'include' ? 'include' : 'exclude',
        sort: sortParam === 'name' || sortParam === 'mostRendered' ? sortParam : 'recent',
      });
      res.json(result);
    } catch (err) {
      sendLibraryError(res, err);
    }
  });

  app.post('/api/library', async (req, res) => {
    try {
      const parsed = zCreateLibraryItemSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: formatZodError(parsed.error) });
        return;
      }
      const created = await createCodeItem(parsed.data as Parameters<typeof createCodeItem>[0]);
      res.status(201).json(created);
    } catch (err) {
      sendLibraryError(res, err);
    }
  });

  app.get('/api/library/export', async (req, res) => {
    try {
      const idsRaw = req.query.ids ? String(req.query.ids) : '';
      const itemIds = idsRaw
        ? idsRaw
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined;
      const includeTrashed = req.query.includeTrashed === '1' || req.query.includeTrashed === 'true';
      const exported = await exportLibraryAsZipBuffer({ itemIds, includeTrashed });
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${exported.filename}"`);
      res.setHeader('Cache-Control', 'no-store');
      res.send(exported.buffer);
    } catch (err) {
      sendLibraryError(res, err);
    }
  });

  app.post('/api/library/import', express.json({ limit: '30mb' }), async (req, res) => {
    try {
      const parsed = zImportLibrarySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: formatZodError(parsed.error) });
        return;
      }
      const dryRun =
        req.query.dryRun === '1' ||
        req.query.dryRun === 'true' ||
        Boolean(parsed.data.dryRun);
      const result = await importLibraryFromPayload({
        ...parsed.data,
        dryRun,
      });
      res.json(result);
    } catch (err) {
      sendLibraryError(res, err);
    }
  });

  app.post('/api/library/backup', async (_req, res) => {
    try {
      const result = await createLibraryBackup();
      res.json({ ok: true, backedUpAt: result.backedUpAt, totalBackups: result.totalBackups });
    } catch (err) {
      sendLibraryError(res, err);
    }
  });

  app.post('/api/library/bulk', async (req, res) => {
    try {
      const parsed = zBulkLibrarySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: formatZodError(parsed.error) });
        return;
      }
      const result = await bulkUpdateCodeItems(
        parsed.data.itemIds,
        parsed.data.action,
        parsed.data.value
      );
      res.json(result);
    } catch (err) {
      sendLibraryError(res, err);
    }
  });

  app.get('/api/library/:id', async (req, res) => {
    try {
      const loaded = await getCodeItem(req.params.id);
      if (!loaded) {
        res.status(404).json({ error: 'Library item not found.' });
        return;
      }
      res.json(loaded);
    } catch (err) {
      sendLibraryError(res, err);
    }
  });

  app.put('/api/library/:id', async (req, res) => {
    try {
      const parsed = zUpdateLibraryItemSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: formatZodError(parsed.error) });
        return;
      }
      const item = await updateCodeItem(
        req.params.id,
        parsed.data as Parameters<typeof updateCodeItem>[1]
      );
      res.json({ item });
    } catch (err) {
      sendLibraryError(res, err);
    }
  });

  app.post('/api/library/:id/versions', async (req, res) => {
    try {
      const parsed = zAddVersionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: formatZodError(parsed.error) });
        return;
      }
      const result = await addCodeVersion(
        req.params.id,
        parsed.data as Parameters<typeof addCodeVersion>[1]
      );
      res.status(result.deduplicated ? 200 : 201).json(result);
    } catch (err) {
      sendLibraryError(res, err);
    }
  });

  app.get('/api/library/:id/versions/:vid', async (req, res) => {
    try {
      const version = await getCodeVersion(req.params.id, req.params.vid);
      if (!version) {
        res.status(404).json({ error: 'Code version not found.' });
        return;
      }
      res.json({ version });
    } catch (err) {
      sendLibraryError(res, err);
    }
  });

  app.post('/api/library/:id/restore/:vid', async (req, res) => {
    try {
      const parsed = zRestoreVersionSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: formatZodError(parsed.error) });
        return;
      }
      const result = await restoreCodeVersion(
        req.params.id,
        req.params.vid,
        parsed.data.note
      );
      res.json(result);
    } catch (err) {
      sendLibraryError(res, err);
    }
  });

  app.post('/api/library/:id/duplicate', async (req, res) => {
    try {
      const parsed = zDuplicateLibraryItemSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: formatZodError(parsed.error) });
        return;
      }
      const result = await duplicateCodeItem(req.params.id, parsed.data);
      res.status(201).json(result);
    } catch (err) {
      sendLibraryError(res, err);
    }
  });

  app.delete('/api/library/:id', async (req, res) => {
    try {
      const permanent = req.query.permanent === '1' || req.query.permanent === 'true';
      const result = await softDeleteCodeItem(req.params.id, permanent);
      res.json(result);
    } catch (err) {
      sendLibraryError(res, err);
    }
  });

  app.post('/api/library/:id/untrash', async (req, res) => {
    try {
      const item = await untrashCodeItem(req.params.id);
      res.json({ item });
    } catch (err) {
      sendLibraryError(res, err);
    }
  });

  // ============================================================================
  // Camtasia-Style Non-Destructive Video Editor Endpoints (v12 / v13 / v14)
  // ============================================================================

  const zEditorStateSchema = z
    .object({
      version: z.number().optional(),
      clips: z.array(z.unknown()),
      markers: z.array(z.unknown()).optional(),
      tracks: z.array(z.unknown()).optional(),
      settings: z.record(z.string(), z.unknown()).optional(),
      updatedAt: z.string().optional(),
    })
    .passthrough();

  const zPutEditorBodySchema = z.union([
    z
      .object({
        editor: zEditorStateSchema,
        expectedUpdatedAt: z.string().optional(),
      })
      .passthrough(),
    zEditorStateSchema,
  ]);

  const zUploadMusicSchema = z.object({
    filename: z.string().trim().min(1, 'filename is required').max(200),
    dataBase64: z.string().trim().min(1, 'dataBase64 is required'),
  });

  const zSplitStageSchema = z.object({
    projectId: z.string().trim().min(1, 'projectId is required'),
    clipId: z.string().trim().min(1, 'clipId is required'),
    atSec: z.coerce.number().finite('atSec must be a finite number'),
    mode: z.enum(['playhead', 'mark']).optional(),
    editor: zEditorStateSchema.optional(),
  });

  const zFitSceneToVoiceSchema = z.object({
    projectId: z.string().trim().min(1, 'projectId is required'),
    clipId: z.string().trim().min(1, 'clipId is required'),
    mode: z.enum(['hold', 'speed']).optional(),
    editor: zEditorStateSchema.optional(),
  });

  const zFitToSentenceSchema = z.object({
    projectId: z.string().trim().min(1, 'projectId is required'),
    clipId: z.string().trim().min(1, 'clipId is required'),
    markerTimeSec: z.coerce.number().finite('markerTimeSec must be a finite number').min(0),
    editor: zEditorStateSchema.optional(),
  });

  const zAutoAlignSchema = z.object({
    projectId: z.string().trim().min(1, 'projectId is required'),
    editor: zEditorStateSchema.optional(),
  });

  const zRegenerateVoiceSchema = z.object({
    projectId: z.string().trim().min(1, 'projectId is required'),
    clipId: z.string().trim().min(1, 'clipId is required'),
    text: z.string().trim().min(1, 'text is required').max(2000),
    voiceName: z.string().optional(),
    voiceLanguage: z.enum(['English', 'Nepali']).optional(),
    voiceSpeed: z.coerce.number().finite().min(0.5).max(2.0).optional(),
    ttsNumberMode: z.string().optional(),
    voiceEngine: z.string().optional(),
    voiceStudioUrl: z.string().optional(),
    voiceStudioModel: z.string().optional(),
    voiceStudioVoice: z.string().optional(),
    editor: zEditorStateSchema.optional(),
  });

  const zAddVoiceClipSchema = z.object({
    projectId: z.string().trim().min(1, 'projectId is required'),
    text: z.string().trim().min(1, 'text is required').max(2000),
    startSec: z.coerce.number().finite().min(0).max(14400).optional(),
    track: z.enum(['T3', 'T3_B']).optional(),
    voiceName: z.string().optional(),
    voiceLanguage: z.enum(['English', 'Nepali']).optional(),
    voiceSpeed: z.coerce.number().finite().min(0.5).max(2.0).optional(),
    ttsNumberMode: z.string().optional(),
    voiceEngine: z.string().optional(),
    voiceStudioUrl: z.string().optional(),
    voiceStudioModel: z.string().optional(),
    voiceStudioVoice: z.string().optional(),
    editor: zEditorStateSchema.optional(),
  });

  const zCreateBlankEditorSchema = z.object({
    title: z.string().trim().max(80).optional(),
    orientation: z.enum(['16:9', '9:16']).optional(),
  });

  async function readRequestStreamToTempFile(
    req: express.Request,
    maxBytes: number
  ): Promise<string> {
    const tmpPath = path.join(os.tmpdir(), `mm-upload-${crypto.randomUUID()}.bin`);
    let written = 0;
    const stream = fsSync.createWriteStream(tmpPath);
    try {
      await new Promise<void>((resolve, reject) => {
        let settled = false;
        const fail = (err: Error) => {
          if (settled) return;
          settled = true;
          stream.destroy();
          reject(err);
        };
        req.on('data', (chunk: Buffer) => {
          written += chunk.length;
          if (written > maxBytes) {
            req.pause();
            fail(new Error(`File is too large (max ${Math.round(maxBytes / (1024 * 1024))} MB).`));
            return;
          }
          if (!stream.write(chunk)) {
            req.pause();
            stream.once('drain', () => req.resume());
          }
        });
        req.on('end', () => {
          stream.end(() => {
            if (!settled) {
              settled = true;
              resolve();
            }
          });
        });
        req.on('error', (err) => fail(err));
        req.on('aborted', () => fail(new Error('Upload aborted by client.')));
        stream.on('error', (err) => fail(err));
      });
      if (written < 128) {
        throw new Error('Uploaded file is empty or too small.');
      }
      return tmpPath;
    } catch (err) {
      await fs.rm(tmpPath, { force: true }).catch(() => {});
      throw err;
    }
  }

  const zRenderPreviewSchema = z.object({
    projectId: z.string().trim().min(1, 'projectId is required'),
    editor: zEditorStateSchema.optional(),
  });

  const zExportSchema = z.object({
    projectId: z.string().trim().min(1, 'projectId is required'),
    resolution: z.enum(['720p', '1080p', '1440p', '4k']).optional(),
    fps: z.union([z.literal(30), z.literal(60), z.literal('30'), z.literal('60')]).optional(),
    watermark: z.unknown().optional(),
    editor: zEditorStateSchema.optional(),
  });

  app.get('/api/editor/project/:projectId', async (req, res) => {
    try {
      const hydrated = await ensureProjectEditorHydrated(req.params.projectId);
      res.json(hydrated);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load editor project.';
      res.status(msg.includes('not found') ? 404 : 400).json({ error: msg });
    }
  });

  app.put('/api/editor/project/:projectId', async (req, res) => {
    try {
      const parsed = zPutEditorBodySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: formatZodError(parsed.error) });
        return;
      }
      const existing = await getProject(req.params.projectId);
      if (!existing) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }
      const bodyObj = parsed.data as { editor?: unknown; expectedUpdatedAt?: string };
      const expectedUpdatedAt =
        typeof bodyObj.expectedUpdatedAt === 'string' ? bodyObj.expectedUpdatedAt : undefined;
      if (expectedUpdatedAt && existing.editor?.updatedAt) {
        const expectedMs = Date.parse(expectedUpdatedAt);
        const serverMs = Date.parse(existing.editor.updatedAt);
        if (Number.isFinite(expectedMs) && Number.isFinite(serverMs) && serverMs > expectedMs + 50) {
          res.status(409).json({
            error: 'Project was modified in another session.',
            serverUpdatedAt: existing.editor.updatedAt,
            serverEditor: existing.editor,
          });
          return;
        }
      }
      const rawEditor = 'editor' in bodyObj && bodyObj.editor ? bodyObj.editor : parsed.data;
      const sanitized = sanitizeEditorState(rawEditor, existing.id);
      const updated = await updateProjectEditor(existing.id, {
        ...sanitized,
        updatedAt: new Date().toISOString(),
      });
      res.json({ project: updated, editor: updated?.editor || sanitized });
    } catch (err: unknown) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to save editor state.',
      });
    }
  });

  app.get('/api/editor/asset/:projectId/:filename', async (req, res) => {
    try {
      const filePath = resolveProjectAssetFile(req.params.projectId, req.params.filename);
      await fs.access(filePath);
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(filePath);
    } catch {
      res.status(404).json({ error: 'Editor asset not found.' });
    }
  });

  app.get('/api/editor/music/:filename', async (req, res) => {
    try {
      const filePath = resolveMusicFilePath(req.params.filename);
      await fs.access(filePath);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.sendFile(filePath);
    } catch {
      res.status(404).json({ error: 'Music asset not found.' });
    }
  });

  app.post('/api/editor/upload-music', express.json({ limit: '30mb' }), async (req, res) => {
    try {
      const parsed = zUploadMusicSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: formatZodError(parsed.error) });
        return;
      }
      const asset = await saveUploadedMusicAsset({
        filename: parsed.data.filename,
        dataBase64: parsed.data.dataBase64,
      });
      res.json({ asset });
    } catch (err: unknown) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to upload music asset.',
      });
    }
  });

  app.post('/api/editor/split-stage', async (req, res) => {
    try {
      const parsed = zSplitStageSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: formatZodError(parsed.error) });
        return;
      }
      const { projectId, clipId, atSec, mode, editor } = parsed.data;
      const hydrated = await ensureProjectEditorHydrated(projectId);
      const baseEditor = editor ? sanitizeEditorState(editor, projectId) : hydrated.editor;
      if (mode === 'mark') {
        const markRes = splitEditorClipAtMark(baseEditor, clipId, atSec);
        await updateProjectEditor(projectId, markRes.editor);
        res.json({ editor: markRes.editor, splitAtSec: markRes.splitAtSec, marker: markRes.marker });
        return;
      }
      const nextEditor = splitEditorClipAtTime(baseEditor, clipId, atSec);
      await updateProjectEditor(projectId, nextEditor);
      res.json({ editor: nextEditor });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to split clip.';
      res.status(400).json({
        error: msg,
        ...(msg.includes('inside the clip') ? { code: 'EDGE_PROXIMITY' } : {}),
      });
    }
  });

  app.post('/api/editor/fit-scene-to-voice', async (req, res) => {
    try {
      const parsed = zFitSceneToVoiceSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: formatZodError(parsed.error) });
        return;
      }
      const { projectId, clipId, editor } = parsed.data;
      const mode: EditorExtendMode = parsed.data.mode === 'speed' ? 'speed' : 'hold';
      const hydrated = await ensureProjectEditorHydrated(projectId);
      const baseEditor = editor ? sanitizeEditorState(editor, projectId) : hydrated.editor;
      const result = fitSceneClipToVoiceState(baseEditor, clipId, mode);
      await updateProjectEditor(projectId, result.editor);
      res.json(result);
    } catch (err: unknown) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to fit scene to voice.',
      });
    }
  });

  app.post('/api/editor/fit-to-sentence', async (req, res) => {
    try {
      const parsed = zFitToSentenceSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: formatZodError(parsed.error) });
        return;
      }
      const { projectId, clipId, markerTimeSec, editor } = parsed.data;
      const hydrated = await ensureProjectEditorHydrated(projectId);
      const baseEditor = editor ? sanitizeEditorState(editor, projectId) : hydrated.editor;
      const result = fitSceneSegmentToSentenceState(baseEditor, clipId, markerTimeSec);
      await updateProjectEditor(projectId, result.editor);
      res.json(result);
    } catch (err: unknown) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to fit scene segment to sentence.',
      });
    }
  });

  app.post('/api/editor/auto-align', async (req, res) => {
    try {
      const parsed = zAutoAlignSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: formatZodError(parsed.error) });
        return;
      }
      const { projectId, editor } = parsed.data;
      const hydrated = await ensureProjectEditorHydrated(projectId);
      const baseEditor = editor ? sanitizeEditorState(editor, projectId) : hydrated.editor;
      const nextEditor = autoAlignVoiceClipsState(baseEditor);
      await updateProjectEditor(projectId, nextEditor);
      res.json({ editor: nextEditor });
    } catch (err: unknown) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to auto-align timeline.',
      });
    }
  });

  app.post('/api/voiceblocks/regenerate', async (req, res) => {
    try {
      const parsed = zRegenerateVoiceSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: formatZodError(parsed.error) });
        return;
      }
      const data = parsed.data;
      const hydrated = await ensureProjectEditorHydrated(data.projectId);
      const baseEditor = data.editor ? sanitizeEditorState(data.editor, data.projectId) : hydrated.editor;
      const regen = await regenerateVoiceBlockClip({
        project: hydrated.project,
        state: baseEditor,
        clipId: data.clipId,
        text: data.text,
        voiceName: data.voiceName,
        voiceLanguage: data.voiceLanguage,
        voiceSpeed: data.voiceSpeed,
        ttsNumberMode: data.ttsNumberMode ? normalizeTtsNumberMode(data.ttsNumberMode) : undefined,
        voiceEngine: data.voiceEngine ? normalizeVoiceEngine(data.voiceEngine) : undefined,
        voiceStudioUrl: data.voiceStudioUrl,
        voiceStudioModel: data.voiceStudioModel,
        voiceStudioVoice: data.voiceStudioVoice,
      });
      res.json(regen);
    } catch (err: unknown) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to regenerate voice clip.',
      });
    }
  });

  app.post('/api/editor/create-blank', async (req, res) => {
    try {
      const parsed = zCreateBlankEditorSchema.safeParse(req.body || {});
      if (!parsed.success) {
        res.status(400).json({ error: formatZodError(parsed.error) });
        return;
      }
      const created = await createBlankEditorProject({
        title: parsed.data.title,
        orientation: parsed.data.orientation,
      });
      res.json(created);
    } catch (err: unknown) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to create blank timeline project.',
      });
    }
  });

  app.post('/api/editor/create-from-video', async (req, res) => {
    let tmpPath = '';
    try {
      const rawFilename = String(req.query.filename || req.header('x-file-name') || 'imported_video.mp4');
      const rawTitle = typeof req.query.title === 'string' ? req.query.title : undefined;
      const extractAudio = String(req.query.extractAudio ?? '1') !== '0';
      tmpPath = await readRequestStreamToTempFile(req, 250 * 1024 * 1024);
      const created = await createEditorProjectFromVideoFile({
        tempFilePath: tmpPath,
        originalFilename: rawFilename,
        title: rawTitle,
        extractAudio,
      });
      res.json(created);
    } catch (err: unknown) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to import video into Video Editor.',
      });
    } finally {
      if (tmpPath) await fs.rm(tmpPath, { force: true }).catch(() => {});
    }
  });

  app.post('/api/editor/upload-video-clip', async (req, res) => {
    let tmpPath = '';
    try {
      const projectId = String(req.query.projectId || '').trim();
      if (!projectId) {
        res.status(400).json({ error: 'projectId query parameter is required.' });
        return;
      }
      const rawFilename = String(req.query.filename || req.header('x-file-name') || 'clip.mp4');
      tmpPath = await readRequestStreamToTempFile(req, 250 * 1024 * 1024);
      const uploaded = await saveUploadedVideoClipForProject({
        projectId,
        tempFilePath: tmpPath,
        originalFilename: rawFilename,
      });
      res.json(uploaded);
    } catch (err: unknown) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to upload video clip.',
      });
    } finally {
      if (tmpPath) await fs.rm(tmpPath, { force: true }).catch(() => {});
    }
  });

  app.post('/api/editor/upload-voice', async (req, res) => {
    let tmpPath = '';
    try {
      const projectId = String(req.query.projectId || '').trim();
      if (!projectId) {
        res.status(400).json({ error: 'projectId query parameter is required.' });
        return;
      }
      const rawFilename = String(req.query.filename || req.header('x-file-name') || 'voice.wav');
      tmpPath = await readRequestStreamToTempFile(req, 50 * 1024 * 1024);
      const asset = await saveUploadedVoiceAssetForProject({
        projectId,
        filename: rawFilename,
        tempFilePath: tmpPath,
      });
      res.json({ asset });
    } catch (err: unknown) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to upload voice narration audio.',
      });
    } finally {
      if (tmpPath) await fs.rm(tmpPath, { force: true }).catch(() => {});
    }
  });

  app.post('/api/editor/add-voice-clip', async (req, res) => {
    try {
      const parsed = zAddVoiceClipSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: formatZodError(parsed.error) });
        return;
      }
      const data = parsed.data;
      const hydrated = await ensureProjectEditorHydrated(data.projectId);
      const baseEditor = data.editor ? sanitizeEditorState(data.editor, data.projectId) : hydrated.editor;
      const added = await addNewVoiceTtsClip({
        project: hydrated.project,
        state: baseEditor,
        text: data.text,
        startSec: data.startSec ?? 0,
        track: data.track,
        voiceName: data.voiceName,
        voiceLanguage: data.voiceLanguage,
        voiceSpeed: data.voiceSpeed,
        ttsNumberMode: data.ttsNumberMode ? normalizeTtsNumberMode(data.ttsNumberMode) : undefined,
        voiceEngine: data.voiceEngine ? normalizeVoiceEngine(data.voiceEngine) : undefined,
        voiceStudioUrl: data.voiceStudioUrl,
        voiceStudioModel: data.voiceStudioModel,
        voiceStudioVoice: data.voiceStudioVoice,
      });
      res.json(added);
    } catch (err: unknown) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to generate voice narration clip.',
      });
    }
  });

  app.post('/api/editor/render-preview', async (req, res) => {
    try {
      const parsed = zRenderPreviewSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: formatZodError(parsed.error) });
        return;
      }
      const { projectId, editor } = parsed.data;
      if (editor) {
        const sanitized = sanitizeEditorState(editor, projectId);
        await updateProjectEditor(projectId, sanitized);
      } else {
        await ensureProjectEditorHydrated(projectId);
      }
      const job = startAsyncEditorRenderJob({
        projectId,
        resolution: '540p',
        isPreview: true,
      });
      res.json({ renderJobId: job.renderJobId, job });
    } catch (err: unknown) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to start editor preview render.',
      });
    }
  });

  app.post('/api/editor/export', async (req, res) => {
    try {
      const parsed = zExportSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: formatZodError(parsed.error) });
        return;
      }
      const { projectId, editor, resolution = '1080p', fps, watermark } = parsed.data;
      const targetFps = normalizeExportFps(fps, 30);
      if (editor) {
        const sanitized = sanitizeEditorState(editor, projectId);
        await updateProjectEditor(projectId, sanitized);
      } else {
        await ensureProjectEditorHydrated(projectId);
      }
      const job = startAsyncEditorRenderJob({
        projectId,
        resolution,
        fps: targetFps,
        isPreview: false,
        watermark: watermark ? normalizeWatermarkSettings(watermark) : undefined,
      });
      res.json({ renderJobId: job.renderJobId, job });
    } catch (err: unknown) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to start editor FFmpeg export.',
      });
    }
  });

  app.get('/api/editor/render-job/:renderJobId', (req, res) => {
    const job = getEditorRenderJob(req.params.renderJobId);
    if (!job) {
      res.status(404).json({ error: 'Editor render job not found.' });
      return;
    }
    res.json({ job });
  });

  app.post('/api/editor/render-job/:renderJobId/cancel', (req, res) => {
    const ok = cancelEditorRenderJob(req.params.renderJobId);
    res.json({ cancelled: ok });
  });

  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use('/api', (err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    const status =
      typeof err === 'object' &&
      err !== null &&
      'status' in err &&
      typeof (err as { status?: unknown }).status === 'number'
        ? (err as { status: number }).status
        : 500;
    const message = err instanceof Error ? err.message : 'Unexpected API error.';
    res.status(status >= 400 && status < 600 ? status : 500).json({ error: message });
  });

  // Frontend Vite middleware (dev) or static dist (prod)
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          if (
            filePath.endsWith('sw.js') ||
            filePath.endsWith('manifest.webmanifest') ||
            filePath.endsWith('index.html')
          ) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/') || /\.(js|css|png|svg|ico|webmanifest|mp4)$/i.test(req.path)) {
        res.status(404).end();
        return;
      }
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const devCleanupSwScript = `
self.addEventListener('install', () => {
  self.skipWaiting();
});
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    try {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    } catch {}
    try {
      await self.registration.unregister();
    } catch {}
  })());
});
`.trimStart();

    app.get(['/dev-sw.js', '/sw.js'], (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.send(devCleanupSwScript);
    });

    app.get('/manifest.webmanifest', (_req, res) => {
      res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.json({
        id: '/',
        name: 'MathMotion Studio',
        short_name: 'MathMotion',
        description:
          'AI-powered text-to-Manim mathematics animation studio for Nepal CDC Class 9–10.',
        theme_color: '#0F172A',
        background_color: '#F8FAFC',
        display: 'standalone',
        orientation: 'any',
        categories: ['education', 'utilities'],
        prefer_related_applications: false,
        start_url: '/',
        scope: '/',
        icons: [
          {
            src: '/pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/pwa-maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      });
    });

    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    if (process.env.ENABLE_HMR !== 'true') {
      app.get('/@vite/client', (_req, res) => {
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.send(`
const sheetsMap = new Map();
function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptDeps() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
function injectQuery(url) { return url; }
class ErrorOverlay {}
export { ErrorOverlay, createHotContext, injectQuery, removeStyle, updateStyle };
`.trimStart());
      });
    }
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MathMotion Studio server listening on http://0.0.0.0:${PORT}`);
    // Automatically ensure Manim CE + LaTeX exist on container cold starts without blocking port binding
    void ensureManimInstalled();
    void verifyGeminiModelsOnStartup();
    void restorePersistedVoiceJobsOnStartup();
    void processVoiceQueue().catch(() => {});
    // Safety poll every 5 minutes to pick up any paused job or waiting_tomorrow queue item.
    setInterval(() => {
      void processVoiceQueue().catch(() => {});
      void loadAllPersistedVoiceJobs()
        .then((all) => {
          const now = Date.now();
          for (const rec of all) {
            if (rec.status !== 'voice_paused') continue;
            if (rec.retryAtMs && rec.retryAtMs <= now && !voiceJobTimers.has(rec.jobId)) {
              const live = jobs.get(rec.jobId);
              if (live && live.status !== 'voice_paused') continue;
              void resumeVoiceJob(rec.jobId, { clearQuota: true }).catch(() => {});
            }
          }
        })
        .catch(() => {});
    }, 5 * 60 * 1000).unref();
    void migrateProjectsIntoLibraryOnce()
      .then(() => runNightlyBackupIfDue(20))
      .catch((err) => {
        console.warn('[CodeLibrary] Startup migration/backup warning:', err instanceof Error ? err.message : err);
      });
    setInterval(() => {
      void runNightlyBackupIfDue(20).catch(() => {});
    }, 24 * 60 * 60 * 1000).unref();
  });
}

startServer().catch((err) => {
  console.error('Failed to start MathMotion Studio server:', err);
  process.exit(1);
});

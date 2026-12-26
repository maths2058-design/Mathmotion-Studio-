// MathMotion Studio self-test: fast checks that need NO Manim, NO network and NO API key.
// Run from the project root:   npm run selftest
// (For a real end-to-end render check use:  npm run smoke)
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import {
  __testing,
  analyzeManimSegments,
  collapseAndCapLogs,
  concatenateChapterVideos,
  evaluateScriptStudioReady,
  extractEmbeddedNarrationFromCode,
  getResolutionSpec,
  probeMediaDurationSec,
  repairPythonCodeDeterministically,
  repairPythonCodeFromError,
  validatePythonSecurity,
} from '../server/manimRunner.ts';
import {
  clearVoiceQuotaCache,
  isVoiceQuotaPausedError,
  isWavBufferSilent,
  setGeminiTtsTestHook,
} from '../server/geminiService.ts';
import {
  MANIM_SLIDE_TEMPLATES,
  computeSlideEndedAction,
  detectManimSlideDeck,
  remapSlideEventsToPostMuxTimeline,
  rewriteManimSlidesImports,
} from '../shared/manimSlides.ts';
import {
  MAX_EMBEDDED_HTML_BYTES,
  buildSlideDeckFromVideo,
  deleteSlideDeck,
  exportSlideDeckHtmlBuffer,
  exportSlideDeckZipBuffer,
  normalizeSlideIntervals,
  resolveSlideMediaFile,
  updateSlideDeckMeta,
} from '../server/slidesService.ts';
import {
  deletePersistedVoiceJob,
  listJobBlockIndices,
  loadAllPersistedVoiceJobs,
  loadJobBlockWav,
  loadPersistedVoiceJob,
  saveJobBlockWav,
  savePersistedVoiceJob,
} from '../server/voiceJobStore.ts';
import {
  buildSilenceWavBuffer,
  computeBlockCacheKey,
  cutBlockWavIntoScenes,
  packScenesIntoVoiceBlocks,
  previewVoiceRequestPlan,
  readCachedBlockWav,
  writeCachedBlockWav,
} from '../server/voiceBlockService.ts';
import {
  getDailyVoiceUsage,
  incrementDailyVoiceUsage,
  setDailyVoiceUsageRecord,
} from '../server/voiceUsageStore.ts';
import {
  addVoiceQueueItem,
  listVoiceQueue,
  removeVoiceQueueItem,
} from '../server/voiceQueueStore.ts';
import {
  DEFAULT_VOICE_REQUEST_MODE,
  VOICE_BLOCK_HARD_MAX_CHARS,
  VOICE_BLOCK_MAX_CHARS,
  computeNextKathmanduMidnightMs,
  computeNextPacificMidnightMs,
  estimateTtsCost,
  formatNepalTime,
  getKathmanduDateKey,
  getVoiceFallbackPolicy,
} from '../shared/studioOptions.ts';
import {
  applyChapterSelectionToCode,
  extractChaptersFromCode,
  fixCodeWithGenerator,
  runExtendedStaticCheck,
} from '../shared/manimStaticCheck.ts';
import { parseRenderLog } from '../src/utils/renderLog.ts';
import {
  buildGoldenDemoPlanByTopic,
  buildGoldenIndicesPlan,
  buildLinear2x2KeySequence,
  buildQuadraticKeySequence,
  computeDetailReport,
  detectTopicPlaybook,
  findFactorPairs,
  fixNarrationNumbers,
  latexToDsl,
  lintNepaliEnglishNarration,
  synthesizeNotebookLessonPython,
  wrapLineTo40,
} from '../shared/notebookDetail.ts';
import {
  TTS_NUMBER_MODE_TEST_PHRASE,
  convertEnglishNumberWordsToDevanagariPhonetic,
  convertNumbersAndMathSpeechToEnglish,
} from '../shared/teachingRules.ts';
import {
  EXAMPLE_PROMPTS,
  HOOK_LIBRARY,
  NEPAL_CDC_TOPICS,
} from '../shared/defaultPrompts.ts';
import { CREATOR_TEMPLATES } from '../src/components/CreatorGallerySection.tsx';
import {
  areExpressionsNumericallyEqual,
  verifyAndFilterNotebookPlan,
  verifyBridgeAnnotation,
  verifyFactorTableAnnotation,
  verifyKeySequenceAnnotation,
  verifyReasonLastAnnotation,
  verifySecondMethodAnnotation,
  verifyShortcutAnnotation,
} from '../server/notebookVerifier.ts';
import {
  DEFAULT_VOICE_SPEED,
  VOICE_ENGINE_OPTIONS,
  VOICE_PERSONA_LIST,
  VOICE_SPEED_OPTIONS,
  computeScaledFrameSize,
  estimateLessonRenderDuration,
  estimateRenderTime,
  normalizeVoiceEngine,
  normalizeVoiceSpeed,
  normalizeVoiceStudioModel,
  normalizeVoiceStudioUrl,
  normalizeVoiceoverLookupKey,
  resolveFrameScale,
  resolveVoiceoverSpeedWithMigration,
  AI_CODE_PROVIDER_OPTIONS,
  ARENA_MODEL_PRESETS,
  DEFAULT_ARENA_MODEL,
  EXPORT_FPS_OPTIONS,
  normalizeAiCodeProvider,
  normalizeArenaModel,
  normalizeExportFps,
  normalizeRenderFps,
} from '../shared/studioOptions.ts';
import {
  __arenaTesting,
  extractArenaJsonPayload,
  fetchArenaModels,
  generateWithArena,
  resolveArenaBaseUrl,
  runWithAiRouting,
} from '../server/arenaService.ts';
import {
  applyTempoToWavBuffer,
  concatWavBuffers,
  extractRetryDelayMs,
  generateManimFromPrompt,
  getWavDurationSec,
  isDailyQuotaExhausted,
  normalizeTextForTts,
  splitScriptIntoTtsChunks,
  synthesizeVoiceoverWav,
  vibeEditManimCode,
} from '../server/geminiService.ts';
import {
  checkVoiceStudioStatus,
  clearVoiceStudioProbeCache,
  synthesizeWithVoiceStudio,
} from '../server/voiceStudioService.ts';
import { NEPALI_MATH_PRONUNCIATION_RULES } from '../server/nepaliTtsPronunciation.ts';
import {
  analyzeStageIsolation,
  computeIsolatedStageKey,
  readCachedStage,
  readNarrationManifestCache,
  readSyncedSegmentCache,
  writeCachedStage,
  writeNarrationManifestCache,
  writeSyncedSegmentCache,
} from '../server/segmentCache.ts';
import {
  autoAlignVoiceClipsState,
  buildEditorAssetsAndStateForProject,
  createBlankEditorProject,
  createEditorProjectFromVideoFile,
  fitSceneClipToVoiceState,
  fitSceneSegmentToSentenceState,
  renderEditorComposition,
  resolveMusicFilePath,
  resolveProjectAssetDir,
  resolveProjectAssetFile,
  saveUploadedVideoClipForProject,
  saveUploadedVoiceAssetForProject,
  splitEditorClipAtMark,
  splitEditorClipAtTime,
} from '../server/editorService.ts';
import {
  deleteProject,
  getProject,
  saveProject,
  updateProjectEditor,
} from '../server/projectStore.ts';
import { MEDIA_DIR, ensureStorageDirectories } from '../server/storagePaths.ts';
import {
  DEFAULT_EDITOR_SETTINGS,
  EDITOR_SHORTCUTS,
  EDITOR_VERSION,
  computeSpeedRampSegments,
  computeSyncWarnings,
  createDefaultEditorTracks,
  evaluateAnnotationAtTime,
  getClipTimelineDuration,
  mapClipTimelineOffsetToSourceSec,
  sanitizeEditorState,
  type EditorClip,
  type EditorState,
  type EditorTrackId,
} from '../shared/editorTypes.ts';
import {
  applyMovedClipsToState,
  cloneEditorState,
  deleteClipsFromState,
  fixSingleSyncWarningInState,
  snapTimelineTime,
  splitClipAtMarkClient,
  splitClipClient,
  trimClipEdgeToPlayheadClient,
} from '../src/components/editor/editorHistory.ts';
import {
  buildLibraryPythonFilename,
  buildLibraryVideoDownloadName,
  CODE_LIBRARY_MAX_AUTO_VERSIONS,
  CODE_LIBRARY_MAX_BYTES,
  CODE_LIBRARY_MAX_TAGS,
  computeLineDiff,
} from '../shared/codeLibraryTypes.ts';
import {
  addCodeVersion,
  attachRenderResultToVersion,
  CodeSecretDetectedError,
  createCodeItem,
  duplicateCodeItem,
  exportLibraryAsZipBuffer,
  getCodeItem,
  importLibraryFromPayload,
  LibraryValidationError,
  listCodeItems,
  migrateProjectsIntoLibraryOnce,
  purgeExpiredLibraryTrash,
  restoreCodeVersion,
  softDeleteCodeItem,
  untrashCodeItem,
  type LibraryStorageDirs,
} from '../server/codeLibrary.ts';

const execFileAsync = promisify(execFile);

let passed = 0;
let failed = 0;
async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed++;
    console.log(`  PASS  ${name}`);
  } catch (err) {
    failed++;
    console.log(`  FAIL  ${name}\n        ${err instanceof Error ? err.message : String(err)}`);
  }
}

(async () => {
  console.log('MathMotion Studio self-test');

  // ---- log hygiene ----
  await test('progress-bar lines are filtered, tracebacks are kept', () => {
    const raw =
      'Animation 36: Transform(VGroup of 2 submobjects), etc.:  92%|█████████▏| 66/72 [00:11<00:00,  6.11it/s]\r' +
      'Animation 36: Transform(VGroup of 2 submobjects), etc.:  93%|█████████▎| 67/72 [00:11<00:00,  6.03it/s]\n' +
      'Traceback (most recent call last):\n  File "scene.py", line 12, in construct\nValueError: boom';
    const kept = raw
      .split(__testing.TERMINAL_LINE_SPLIT_RE)
      .filter((l) => l.trim() && !__testing.isProgressNoise(l));
    assert.equal(kept.length, 3);
    assert.ok(kept[2].startsWith('ValueError'));
  });

  await test('stored logs are capped', () => {
    const capped = __testing.capLogLines(Array.from({ length: 2000 }, (_, i) => `line ${i}`));
    assert.ok(capped.length <= 401);
    assert.equal(capped[capped.length - 1], 'line 1999');
  });

  // ---- resolution table ----
  await test('9:16 1080p is exactly 1080x1920', () => {
    const r = getResolutionSpec('1080p', '9:16');
    assert.equal(r.width, 1080);
    assert.equal(r.height, 1920);
  });
  await test('360p preview is 640x360 at 15 fps', () => {
    const r = getResolutionSpec('360p', '16:9');
    assert.deepEqual([r.width, r.height, r.fps], [640, 360, 15]);
  });

  // ---- render queue ----
  await test('render queue never exceeds the limit and releases cleanly', async () => {
    let running = 0;
    let peak = 0;
    const job = async () => {
      const release = await __testing.acquireRenderSlot();
      running++;
      peak = Math.max(peak, running);
      await new Promise((r) => setTimeout(r, 15));
      running--;
      release();
      release(); // double release must be harmless
    };
    await Promise.all(Array.from({ length: 8 }, job));
    assert.ok(peak <= 2, `peak concurrency was ${peak}`);
    assert.equal(__testing.getActiveRenders(), 0);
  });

  // ---- cache keys ----
  await test('cache key changes when any input changes', () => {
    const k = __testing.computeRenderCacheKey;
    assert.equal(k(['v2', 'code', 15]), k(['v2', 'code', 15]));
    assert.notEqual(k(['v2', 'code', 15]), k(['v2', 'code2', 15]));
    assert.notEqual(k(['v2', 'code', 15, 'libA']), k(['v2', 'code', 15, 'libB']));
  });
  await test('helper library fingerprint is available from the project root', () => {
    assert.match(__testing.getHelperLibFingerprint(), /^[0-9a-f]{12}$/);
  });

  // ---- deterministic code repair ----
  await test('repair: old ShowCreation becomes Create', () => {
    const out = repairPythonCodeDeterministically(
      'from manim import *\nclass A(Scene):\n    def construct(self):\n        self.play(ShowCreation(Circle()))\n'
    );
    assert.ok(out.code.includes('Create(Circle())'));
    assert.ok(!out.code.includes('ShowCreation'));
  });
  await test('repair: missing manim import is added', () => {
    const out = repairPythonCodeDeterministically(
      'class A(Scene):\n    def construct(self):\n        self.play(Create(Circle()))\n'
    );
    assert.ok(/from manim import \*/.test(out.code));
  });
  await test('repair: bare construct() is wrapped in a Scene class', () => {
    const out = repairPythonCodeDeterministically(
      'from manim import *\ndef construct(self):\n    self.play(Create(Circle()))\n'
    );
    assert.ok(/class\s+\w+\(Scene\)/.test(out.code));
  });
  await test('repair: unicode symbols inside MathTex become LaTeX', () => {
    const out = repairPythonCodeDeterministically(
      'from manim import *\nclass A(Scene):\n    def construct(self):\n        t = MathTex("30° + θ")\n        self.add(t)\n'
    );
    const mathLine = out.code.split('\n').find((l) => l.includes('MathTex(')) || '';
    assert.ok(!mathLine.includes('°') && !mathLine.includes('θ'), mathLine);
  });
  await test('repair: a scene with no play/wait gets a wait so a video is produced', () => {
    const out = repairPythonCodeDeterministically(
      'from manim import *\nclass A(Scene):\n    def construct(self):\n        self.add(Circle())\n'
    );
    assert.ok(/self\.wait\(/.test(out.code));
  });

  // ---- voice speed & chunking ----
  await test('v11 Part A: voice speed defaults to 1.0x, migrates uncustomized 1.5x, and preserves deliberate choices', () => {
    assert.equal(DEFAULT_VOICE_SPEED, 1.0);
    assert.equal(normalizeVoiceSpeed(undefined), 1.0);
    assert.equal(normalizeVoiceSpeed('bad'), 1.0);
    assert.equal(normalizeVoiceSpeed('0.8'), 0.8);
    assert.equal(normalizeVoiceSpeed('0.9'), 0.9);
    assert.equal(normalizeVoiceSpeed('1.75'), 1.75);
    assert.equal(normalizeVoiceSpeed(0.2), 0.5);
    assert.equal(normalizeVoiceSpeed(3.0), 3.0);
    assert.equal(normalizeVoiceSpeed(4.5), 3.0);
    assert.equal(
      VOICE_SPEED_OPTIONS.find((o) => Math.abs(o.value - 1.0) < 0.001)?.label,
      '1.0x (Standard · Default)'
    );
    assert.equal(
      VOICE_SPEED_OPTIONS.find((o) => Math.abs(o.value - 1.5) < 0.001)?.label,
      '1.5x (Fast)'
    );
    assert.equal(
      resolveVoiceoverSpeedWithMigration({ savedSpeed: 1.5, customSelected: false }),
      1.0
    );
    assert.equal(
      resolveVoiceoverSpeedWithMigration({ savedSpeed: 1.5, customSelected: true }),
      1.5
    );
    assert.equal(
      resolveVoiceoverSpeedWithMigration({ savedSpeed: 1.5, migratedVersion: 2 }),
      1.5
    );
    assert.equal(
      resolveVoiceoverSpeedWithMigration({ savedSpeed: 1.2, customSelected: false }),
      1.2
    );
    assert.equal(VOICE_PERSONA_LIST.length, 6);
    for (const p of VOICE_PERSONA_LIST) {
      assert.equal(p.edgeRate, '+0%');
      assert.ok(!/slowly|unhurried/i.test(p.styleEnglish), p.styleEnglish);
    }
  });

  await test('estimateRenderTime scales with complexity, detected objects, duration, and resolution', () => {
    const quick = estimateRenderTime({
      mode: 'text',
      prompt: 'Simple triangle angle sum',
      complexity: 'Simple educational',
      durationSec: 30,
      resolution: '480p',
      fastPreview: true,
    });
    const hd3d = estimateRenderTime({
      mode: 'text',
      prompt: 'Detailed 3D sphere and cone surface area proof step by step with integral',
      complexity: 'Detailed step-by-step',
      durationSec: 120,
      resolution: '1080p',
      fastPreview: false,
      voiceoverEnabled: true,
      voiceoverSpeed: 0.9,
    });
    assert.equal(hd3d.metrics.is3d, true);
    assert.equal(hd3d.metrics.complexityTier, 'Heavy 3D');
    assert.ok(hd3d.metrics.estimatedObjects > quick.metrics.estimatedObjects);
    assert.ok(hd3d.minSec > quick.maxSec);

    const pySample = `from manim import *
class ProbScene(Scene):
    def construct(self):
        t = MathTex(r"\\dfrac{3}{5}")
        c1 = Circle()
        c2 = Square()
        self.play(Write(t), Create(c1))
        self.play(Create(c2), run_time=2.5)
        self.wait(2)`;
    const pyEst = estimateRenderTime({
      mode: 'python',
      pythonCode: pySample,
      resolution: '480p',
      fastPreview: false,
    });
    assert.ok(pyEst.metrics.estimatedLatexCount >= 1);
    assert.ok(pyEst.metrics.estimatedObjects >= 3);
    assert.ok(pyEst.formattedRange.startsWith('~'));
  });

  await test('splitScriptIntoTtsChunks preserves every word cleanly across sentence boundaries', () => {
    const script =
      'Welcome students to our proof! First draw a right triangle with sides a and b. ' +
      'Next build squares on each side so we compare areas clearly। Finally notice a squared plus b squared equals c squared.';
    const chunks = splitScriptIntoTtsChunks(script, 90);
    assert.ok(chunks.length >= 2, `expected >= 2 chunks, got ${chunks.length}`);
    for (const c of chunks) {
      assert.ok(c.length <= 90, `chunk exceeded maxChars: ${c.length}`);
    }
    assert.equal(chunks.join(' '), script);
  });

  // ---- live FFmpeg tempo, WAV concat, segment sync, and audio mixer ----
  await test('applyTempoToWavBuffer(1.5) speeds audio to ~2.67s without truncation', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mm_selftest_tempo_'));
    try {
      const tonePath = path.join(tmpDir, 'tone4s.wav');
      await execFileAsync('ffmpeg', [
        '-y',
        '-f', 'lavfi',
        '-i', 'sine=frequency=440:sample_rate=24000:duration=4.0',
        '-ac', '1',
        '-c:a', 'pcm_s16le',
        tonePath,
      ]);
      const wav4s = await fs.readFile(tonePath);
      const sped = await applyTempoToWavBuffer(wav4s, 1.5);
      const spedDur = getWavDurationSec(sped);
      assert.ok(spedDur >= 2.5 && spedDur <= 2.85, `expected ~2.67s, got ${spedDur}`);

      const concatenated = await concatWavBuffers([sped, sped], 70);
      const concatDur = getWavDurationSec(concatenated);
      assert.ok(concatDur >= 5.15 && concatDur <= 5.8, `expected ~5.41s, got ${concatDur}`);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  await test('syncSingleClipWithAudio preserves full voiceover when voice exceeds video', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mm_selftest_sync_'));
    try {
      const video2s = path.join(tmpDir, 'vid2s.mp4');
      const voice3s = path.join(tmpDir, 'voice3s.wav');
      const syncedMkv = path.join(tmpDir, 'synced.mkv');

      await execFileAsync('ffmpeg', [
        '-y',
        '-f', 'lavfi',
        '-i', 'color=c=black:s=320x180:r=30:d=2.0',
        '-c:v', 'libx264',
        '-pix_fmt', 'yuv420p',
        video2s,
      ]);
      await execFileAsync('ffmpeg', [
        '-y',
        '-f', 'lavfi',
        '-i', 'sine=frequency=523.25:sample_rate=24000:duration=3.0',
        '-ac', '1',
        '-c:a', 'pcm_s16le',
        voice3s,
      ]);

      const mkvDur = await __testing.syncSingleClipWithAudio({
        videoPath: video2s,
        audioPath: voice3s,
        outPath: syncedMkv,
        leadInSec: 0.2,
        tailSilenceSec: 0.4,
        maxVisualSlowFactor: 4.0,
        minVoiceTempo: 0.88, // ensures floor clamp at >= 1.0 still protects speed
        maxVoiceTempo: 1.15,
        outputFormat: 'mkv',
        label: 'TestScene',
      });
      assert.ok(mkvDur >= 3.5, `expected synced mkv >= 3.5s, got ${mkvDur}`);
      const vDurAfter = await __testing.probeStreamDurationSec(syncedMkv, 'v:0');
      const aDurAfter = await __testing.probeStreamDurationSec(syncedMkv, 'a:0');
      assert.ok(aDurAfter >= 3.0, `audio truncated by sync: ${aDurAfter}s`);
      assert.ok(vDurAfter >= 3.0, `video not extended to match voice: ${vDurAfter}s`);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  // ---- real Pass-1 TTS durations & tracker pacing ----
  await test('analyzeManimSegments separates visualDurationSec and detects tracker.duration usage', async () => {
    const samplePy = `from manim import *
class TriProof(VoiceoverScene):
    def construct(self):
        with self.voiceover("पाइथागोरस प्रमेयको समकोण त्रिभुजमा कर्णको वर्ग अन्य दुई भुजाहरूको वर्गको योगफल बराबर हुन्छ।") as tracker:
            tri = Polygon([0,0,0],[3,0,0],[0,2,0])
            self.play(Create(tri), run_time=tracker.duration)
        with self.voiceover("Now let us compare areas visually.") as tracker:
            sq = Square()
            self.play(Create(sq), run_time=1.5)
            self.wait(0.5)`;
    const segs = await analyzeManimSegments(samplePy, 'TriProof', 8);
    assert.equal(segs.length, 2);
    assert.equal(segs[0].usesTrackerDuration, true);
    assert.equal(segs[0].visualDurationSec, 1);
    assert.ok(segs[0].estimatedDurationSec >= 6.0, `Devanagari fallback should reflect long compound words, got ${segs[0].estimatedDurationSec}`);
    assert.equal(segs[1].usesTrackerDuration, false);
    assert.equal(segs[1].visualDurationSec, 2);

    const emb = await extractEmbeddedNarrationFromCode(samplePy, segs, 'TriProof');
    assert.equal(emb.hasEmbeddedNarration, true);
    assert.equal(emb.narratedCount, 2);
    assert.equal(emb.inlineCalls?.length, 2);
  });

  await test('cdc_math_lib VoiceoverTracker uses real injected Pass-1 TTS durations over word-count guess', async () => {
    const pyCheck = `
import json, sys, types

# Provide a lightweight stub only if manim is absent in minimal test envs
try:
    import manim
except ImportError:
    m = types.ModuleType("manim")
    class _DummyMob:
        def __init__(self, *a, **kw): pass
        def scale(self, *a, **kw): return self
        def scale_to_fit_width(self, *a, **kw): return self
        def interpolate(self, *a, **kw): return self
    class _DummyText(_DummyMob): pass
    class _DummyScene:
        def __init__(self): self.time = 0.0
        def play(self, *a, **kw): pass
        def wait(self, d=1.0, *a, **kw): self.time += float(d)
        def add(self, *a, **kw): pass
        def clear(self, *a, **kw): pass
    class _DummyConfig:
        frame_width = 14.222
        frame_height = 8.0
    m.Scene = _DummyScene
    m.ThreeDScene = _DummyScene
    m.MovingCameraScene = _DummyScene
    m.Mobject = _DummyMob
    m.VMobject = _DummyMob
    m.straight_path = lambda: (lambda a, b, alpha: a)
    m.Text = _DummyText
    m.MarkupText = _DummyText
    m.MathTex = _DummyMob
    m.Tex = _DummyMob
    m.VGroup = _DummyMob
    m.Polyhedron = _DummyMob
    m.Cube = _DummyMob
    m.Cone = _DummyMob
    m.Cylinder = _DummyMob
    m.Sphere = _DummyMob
    m.Torus = _DummyMob
    m.Prism = _DummyMob
    m.ThreeDAxes = _DummyMob
    m.Surface = _DummyMob
    m.ParametricFunction = _DummyMob
    m.Angle = _DummyMob
    m.SurroundingRectangle = _DummyMob
    m.Create = _DummyMob
    m.FadeIn = _DummyMob
    m.FadeOut = _DummyMob
    m.GrowFromCenter = _DummyMob
    m.WHITE = "#FFFFFF"
    m.BLACK = "#000000"
    m.BLUE = "#58C4DD"
    m.BLUE_C = "#58C4DD"
    m.BLUE_E = "#1C758A"
    m.RED = "#FC6255"
    m.RED_C = "#FC6255"
    m.GREEN = "#83C167"
    m.GREEN_C = "#83C167"
    m.YELLOW = "#FFFF00"
    m.YELLOW_C = "#FFFF00"
    m.ORANGE = "#FF862F"
    m.PURPLE = "#9A72AC"
    m.TEAL = "#5CD0B3"
    m.GOLD = "#F0AC5F"
    m.GREY = "#888888"
    m.GRAY = "#888888"
    m.DARK_GREY = "#444444"
    for _base in ("BLUE", "RED", "GREEN", "YELLOW", "ORANGE", "PURPLE", "TEAL", "GOLD", "GREY", "GRAY", "MAROON"):
        if not hasattr(m, _base):
            setattr(m, _base, "#888888")
        for _sfx in ("A", "B", "C", "D", "E"):
            setattr(m, f"{_base}_{_sfx}", getattr(m, _base))
    m.PINK = "#D147BD"
    m.LIGHT_GRAY = "#BBBBBB"
    m.LIGHT_GREY = "#BBBBBB"
    m.DARKER_GRAY = "#222222"
    m.DARKER_GREY = "#222222"
    m.RIGHT = [1, 0, 0]
    m.LEFT = [-1, 0, 0]
    m.UP = [0, 1, 0]
    m.DOWN = [0, -1, 0]
    m.OUT = [0, 0, 1]
    m.IN = [0, 0, -1]
    m.ORIGIN = [0, 0, 0]
    m.UL = [-1, 1, 0]
    m.UR = [1, 1, 0]
    m.DL = [-1, -1, 0]
    m.DR = [1, -1, 0]
    m.PI = 3.141592653589793
    m.TAU = 6.283185307179586
    m.DEGREES = 3.141592653589793 / 180.0
    m.NORMAL = "NORMAL"
    m.BOLD = "BOLD"
    m.config = _DummyConfig()
    sys.modules["manim"] = m

try:
    import numpy
except ImportError:
    np_m = types.ModuleType("numpy")
    np_m.ndarray = object
    np_m.array = lambda x, *a, **kw: x
    np_m.linalg = types.SimpleNamespace(norm=lambda v: 1.0)
    sys.modules["numpy"] = np_m

sys.path.insert(0, "manim_helpers")
import cdc_math_lib as lib

nepali = "पाइथागोरस प्रमेयअनुसार समकोण त्रिभुजमा कर्णको वर्ग बराबर हुन्छ।"
# Fallback when no Pass-1 TTS is injected should reflect Devanagari aksharas (> words/2.05)
fb_dur, fb_real = lib._mm_resolve_vo_duration(nepali)
assert fb_real is False
assert fb_dur > (len(nepali.split()) / 2.05)

# Injected Pass-1 TTS durations must take precedence exactly
class DummyDemo(lib.VoiceoverScene):
    def __init__(self):
        self.time = 0.0
        self._mm_pace_state = {"current": 0, "seg_start": 0.0, "timeline": []}
    def wait(self, d=1.0, *a, **kw):
        self.time += float(d)

lib._mm_install_visual_regulators(
    DummyDemo,
    voiceover_durations={nepali: 7.42},
    voiceover_segment_durations=[7.42, 5.18],
)
sc = DummyDemo()
with sc.voiceover(nepali) as tr1:
    dur1, rem1, real1 = tr1.duration, tr1.get_remaining_duration(), tr1._mm_has_real_duration
    sc.time += 2.0
    rem_mid = tr1.get_remaining_duration()

# Segment index fallback when text was customized and differs from Python string literal
sc._mm_pace_state["current"] = 1
with sc.voiceover("Unmatched inline prompt text") as tr2:
    dur2, real2 = tr2.duration, tr2._mm_has_real_duration

print(json.dumps({
    "fb_dur": fb_dur,
    "dur1": dur1,
    "rem1": rem1,
    "rem_mid": rem_mid,
    "real1": real1,
    "dur2": dur2,
    "real2": real2,
}))
`;
    const { stdout } = await execFileAsync('python3', ['-c', pyCheck], { cwd: process.cwd() });
    const res = JSON.parse(stdout.trim()) as {
      fb_dur: number;
      dur1: number;
      rem1: number;
      rem_mid: number;
      real1: boolean;
      dur2: number;
      real2: boolean;
    };
    assert.equal(res.real1, true);
    assert.equal(res.dur1, 7.42);
    assert.equal(res.rem1, 7.42);
    assert.equal(Number(res.rem_mid.toFixed(2)), 5.42);
    assert.equal(res.real2, true);
    assert.equal(res.dur2, 5.18);
    assert.ok(res.fb_dur >= 4.2 && res.fb_dur > 8 / 2.05, `expected Devanagari fallback > word guess, got ${res.fb_dur}`);
  });

  // ---- whole-frame scaling ----
  await test('computeScaledFrameSize scales frame dimensions once instead of individual objects', () => {
    assert.equal(resolveFrameScale(1.0, 1.0), 1.0);
    assert.equal(resolveFrameScale(1.25, 1.0), 1.25);
    assert.equal(resolveFrameScale(1.0, 0.8), 0.8);
    assert.equal(resolveFrameScale(2.5, 2.5), 1.5);
    assert.equal(resolveFrameScale(0.2, 0.2), 0.7);

    const zoomedIn = computeScaledFrameSize('16:9', 1.25, 1.25);
    assert.equal(zoomedIn.frameScale, 1.25);
    assert.ok(Math.abs(zoomedIn.frameWidth - 14.222222 / 1.25) < 1e-4, String(zoomedIn.frameWidth));
    assert.equal(zoomedIn.frameHeight, 6.4);

    const zoomedOutPortrait = computeScaledFrameSize('9:16', 0.8, 0.8);
    assert.equal(zoomedOutPortrait.frameScale, 0.8);
    assert.equal(zoomedOutPortrait.frameWidth, 10.0);
    assert.ok(Math.abs(zoomedOutPortrait.frameHeight - 14.222222 / 0.8) < 1e-4, String(zoomedOutPortrait.frameHeight));
  });

  await test('cdc_math_lib scales camera frame once and keeps individual mobject & font scales untouched', async () => {
    const pyScaleCheck = `
import json, sys, types

try:
    import manim
except ImportError:
    m = types.ModuleType("manim")
    class _DummyMob:
        def __init__(self, *a, **kw):
            self.font_size = kw.get("font_size", 36)
            self.scale_calls = []
            self.width = kw.get("width", 2.0)
        def scale(self, factor, *a, **kw):
            self.scale_calls.append(factor)
            return self
        def scale_to_fit_width(self, w, *a, **kw):
            self.width = w
            return self
        def interpolate(self, *a, **kw): return self
    class _DummyText(_DummyMob):
        def __init__(self, text="", *a, **kw):
            super().__init__(text, *a, **kw)
    class _DummyVMob(_DummyMob): pass
    class _DummyVGroup(_DummyMob): pass
    class _DummyMathTex(_DummyMob): pass
    class _DummyTex(_DummyMob): pass
    class _DummyAngle(_DummyMob): pass
    class _DummyParametric(_DummyMob): pass
    class _DummyCam:
        def __init__(self, fw=14.222222, fh=8.0):
            self.frame_width = fw
            self.frame_height = fh
            self.background_color = "#FFFFFF"
    class _DummyScene:
        def __init__(self):
            self.time = 0.0
            self.camera = _DummyCam()
        def setup(self): pass
        def play(self, *a, **kw): pass
        def wait(self, d=1.0, *a, **kw): self.time += float(d)
        def add(self, *a, **kw): pass
        def clear(self, *a, **kw): pass
    class _DummyConfig:
        frame_width = 14.222222222222221
        frame_height = 8.0
    m.Scene = _DummyScene
    m.ThreeDScene = _DummyScene
    m.MovingCameraScene = _DummyScene
    m.Mobject = _DummyMob
    m.VMobject = _DummyVMob
    m.straight_path = lambda: (lambda a, b, alpha: a)
    m.Text = _DummyText
    m.MarkupText = _DummyText
    m.MathTex = _DummyMathTex
    m.Tex = _DummyTex
    m.VGroup = _DummyVGroup
    for _cls_name in (
        "Polyhedron", "Cube", "Cone", "Cylinder", "Sphere", "Torus", "Prism",
        "ThreeDAxes", "Surface", "SurroundingRectangle", "Create", "FadeIn",
        "FadeOut", "GrowFromCenter",
    ):
        setattr(m, _cls_name, type(f"_Dummy{_cls_name}", (_DummyMob,), {}))
    m.ParametricFunction = _DummyParametric
    m.Angle = _DummyAngle
    m.WHITE = "#FFFFFF"
    m.BLACK = "#000000"
    for _base in ("BLUE", "RED", "GREEN", "YELLOW", "ORANGE", "PURPLE", "TEAL", "GOLD", "GREY", "GRAY", "MAROON"):
        setattr(m, _base, "#888888")
        for _sfx in ("A", "B", "C", "D", "E"):
            setattr(m, f"{_base}_{_sfx}", "#888888")
    m.PINK = "#D147BD"
    m.LIGHT_GRAY = "#BBBBBB"
    m.LIGHT_GREY = "#BBBBBB"
    m.DARK_GREY = "#444444"
    m.DARKER_GRAY = "#222222"
    m.DARKER_GREY = "#222222"
    m.RIGHT = [1, 0, 0]
    m.LEFT = [-1, 0, 0]
    m.UP = [0, 1, 0]
    m.DOWN = [0, -1, 0]
    m.OUT = [0, 0, 1]
    m.IN = [0, 0, -1]
    m.ORIGIN = [0, 0, 0]
    m.UL = [-1, 1, 0]
    m.UR = [1, 1, 0]
    m.DL = [-1, -1, 0]
    m.DR = [1, -1, 0]
    m.PI = 3.141592653589793
    m.TAU = 6.283185307179586
    m.DEGREES = 3.141592653589793 / 180.0
    m.NORMAL = "NORMAL"
    m.BOLD = "BOLD"
    m.config = _DummyConfig()
    sys.modules["manim"] = m

try:
    import numpy
except ImportError:
    np_m = types.ModuleType("numpy")
    np_m.ndarray = object
    np_m.array = lambda x, *a, **kw: x
    np_m.linalg = types.SimpleNamespace(norm=lambda v: 1.0)
    sys.modules["numpy"] = np_m

sys.path.insert(0, "manim_helpers")
import cdc_math_lib as lib
import manim as m

class ScaleDemo(m.Scene):
    pass

lib._mm_install_visual_regulators(ScaleDemo, text_scale=1.25, object_scale=1.25)
fw_125 = float(m.config.frame_width)
fh_125 = float(m.config.frame_height)

sc = ScaleDemo()
sc.setup()
cam_fw = float(sc.camera.frame_width)
cam_fh = float(sc.camera.frame_height)

mob = m.Mobject()
sc.add(mob)
sc.play(mob)
t_mob = m.Text("Tree Node", font_size=32)
math_mob = lib.MathTex(r"x^2", font_size=36)

# Re-install with a new scale should adjust relative to previous applied scale (no compounding)
lib._mm_install_visual_regulators(ScaleDemo, text_scale=0.8, object_scale=0.8)
fw_080 = float(m.config.frame_width)
fh_080 = float(m.config.frame_height)

# When cfg already applied the frame scale, config.frame_width must NOT be scaled again
m.config.frame_width = 14.222222222222221 / 1.25
m.config.frame_height = 8.0 / 1.25
lib._mm_install_visual_regulators(
    ScaleDemo,
    frame_scale=1.25,
    frame_scale_applied_in_cfg=True,
)
fw_cfg = float(m.config.frame_width)
fh_cfg = float(m.config.frame_height)

print(json.dumps({
    "fw_125": fw_125,
    "fh_125": fh_125,
    "cam_fw": cam_fw,
    "cam_fh": cam_fh,
    "mob_scales": mob.scale_calls,
    "t_fs": t_mob.font_size,
    "math_fs": math_mob.font_size,
    "has_latex": bool(lib._HAS_LATEX),
    "fw_080": fw_080,
    "fh_080": fh_080,
    "fw_cfg": fw_cfg,
    "fh_cfg": fh_cfg,
}))
`;
    const { stdout } = await execFileAsync('python3', ['-c', pyScaleCheck], { cwd: process.cwd() });
    const jsonLine = stdout.trim().split(/\r?\n/).filter((l) => l.trim().startsWith('{')).pop() || '{}';
    const res = JSON.parse(jsonLine) as {
      fw_125: number;
      fh_125: number;
      cam_fw: number;
      cam_fh: number;
      mob_scales: number[];
      t_fs: number;
      math_fs: number;
      has_latex: boolean;
      fw_080: number;
      fh_080: number;
      fw_cfg: number;
      fh_cfg: number;
    };
    assert.ok(Math.abs(res.fw_125 - 14.222222 / 1.25) < 1e-4, String(res.fw_125));
    assert.ok(Math.abs(res.fh_125 - 6.4) < 1e-4, String(res.fh_125));
    assert.ok(Math.abs(res.cam_fw - res.fw_125) < 1e-4);
    assert.ok(Math.abs(res.cam_fh - res.fh_125) < 1e-4);
    assert.deepEqual(res.mob_scales, []);
    assert.equal(res.t_fs, 32);
    assert.equal(res.math_fs, res.has_latex ? 36 : 26);
    assert.ok(Math.abs(res.fw_080 - 14.222222 / 0.8) < 1e-4, String(res.fw_080));
    assert.ok(Math.abs(res.fh_080 - 10.0) < 1e-4, String(res.fh_080));
    assert.ok(Math.abs(res.fw_cfg - 14.222222 / 1.25) < 1e-4, String(res.fw_cfg));
    assert.ok(Math.abs(res.fh_cfg - 6.4) < 1e-4, String(res.fh_cfg));
  });

  // ---- Class 10 curriculum library & LessonScene integration ----
  await test('repair: auto-imports cdc_math_lib when LessonScene or unit helpers are used', () => {
    const out = repairPythonCodeDeterministically(
      'from manim import *\nclass BagProb(LessonScene):\n    def concept(self):\n        tree = probability_tree(2, [("R", 3), ("B", 2)])\n        self.play(Create(tree))\n'
    );
    assert.ok(/from cdc_math_lib import \*/.test(out.code), out.code);
  });

  await test('analyzeManimSegments and extractEmbeddedNarrationFromCode split LessonScene stages cleanly', async () => {
    const lessonPy = `from manim import *
from cdc_math_lib import *

class CircleTheoremLesson(LessonScene):
    def question(self):
        with self.voiceover("Let us explore central and inscribed angles on the same arc.") as tracker:
            q = question_card("Prove central angle is twice the inscribed angle.", ["central", "inscribed"])
            self.play(FadeIn(q), run_time=tracker.duration)

    def given_find(self):
        with self.voiceover("We are given circle with center O and arc AB.") as tracker:
            gf = given_find_card("Center O, Arc AB", "angle AOB = 2 angle ACB")
            self.play(FadeIn(gf), run_time=1.0)

    def concept(self):
        # Narration: Notice how moving point C keeps angle x fixed while center angle stays 2x.
        th = circle_theorem("central_inscribed")
        self.play(Create(th), run_time=1.2)

    def steps(self):
        with self.voiceover("Triangle OAC is isosceles so base angles equal alpha.") as tracker:
            eq = equation_steps(["OA = OC (radii)", "angle AOB = 2 angle ACB"])
            self.play(*eq.reveal_all(), run_time=1.5)

    def summary(self):
        with self.voiceover("Therefore the central angle is always double the inscribed angle.") as tracker:
            rb = result_box("AOB = 2 x ACB")
            self.play(FadeIn(rb), run_time=1.0)`;
    const segs = await analyzeManimSegments(lessonPy, 'CircleTheoremLesson', 8);
    assert.equal(segs.length, 5);
    assert.deepEqual(
      segs.map((s) => s.label),
      ['question', 'given_find', 'concept', 'steps', 'summary']
    );
    assert.equal(segs[0].usesTrackerDuration, true);

    const emb = await extractEmbeddedNarrationFromCode(lessonPy, segs, 'CircleTheoremLesson');
    assert.equal(emb.hasEmbeddedNarration, true);
    assert.equal(emb.narratedCount, 5);
  });

  await test('cdc_math_lib exposes all Class 10 curriculum helpers, wraps <= 40 chars, and fits portrait/landscape zones', async () => {
    const pyCheck = `
import json, sys, types
try:
    import manim
except ImportError:
    m = types.ModuleType("manim")
    class _DM:
        def __init__(self, *a, **kw): pass
        def scale(self, *a, **kw): return self
        def scale_to_fit_width(self, *a, **kw): return self
        def interpolate(self, *a, **kw): return self
    class _DT(_DM): pass
    class _DS:
        def __init__(self): self.time = 0.0
        def play(self, *a, **kw): pass
        def wait(self, d=1.0, *a, **kw): self.time += float(d)
        def add(self, *a, **kw): pass
        def clear(self, *a, **kw): pass
    class _DC:
        frame_width = 8.0
        frame_height = 14.222222222222221
    for nm in ("Scene", "ThreeDScene", "MovingCameraScene"): setattr(m, nm, _DS)
    for nm in ("Mobject", "VMobject", "VGroup", "MathTex", "Tex", "Polyhedron", "Cube", "Cone", "Cylinder", "Sphere", "Torus", "Prism", "ThreeDAxes", "Surface", "ParametricFunction", "Angle", "SurroundingRectangle", "Create", "FadeIn", "FadeOut", "GrowFromCenter"):
        setattr(m, nm, _DM)
    for nm in ("Text", "MarkupText"): setattr(m, nm, _DT)
    m.straight_path = lambda: (lambda a, b, alpha: a)
    m.WHITE = "#FFFFFF"; m.BLACK = "#000000"; m.PINK = "#D147BD"
    m.LIGHT_GRAY = m.LIGHT_GREY = "#BBBBBB"
    m.DARK_GREY = m.DARKER_GRAY = m.DARKER_GREY = "#333333"
    for _base in ("BLUE", "RED", "GREEN", "YELLOW", "ORANGE", "PURPLE", "TEAL", "GOLD", "GREY", "GRAY", "MAROON"):
        setattr(m, _base, "#888888")
        for _sfx in ("A", "B", "C", "D", "E"): setattr(m, f"{_base}_{_sfx}", "#888888")
    m.RIGHT = [1,0,0]; m.LEFT = [-1,0,0]; m.UP = [0,1,0]; m.DOWN = [0,-1,0]
    m.OUT = [0,0,1]; m.IN = [0,0,-1]; m.ORIGIN = [0,0,0]
    m.UL = [-1,1,0]; m.UR = [1,1,0]; m.DL = [-1,-1,0]; m.DR = [1,-1,0]
    m.PI = 3.141592653589793; m.TAU = 6.283185307179586; m.DEGREES = m.PI / 180.0
    m.NORMAL = "NORMAL"; m.BOLD = "BOLD"
    m.config = _DC()
    sys.modules["manim"] = m
try:
    import numpy
except ImportError:
    np_m = types.ModuleType("numpy")
    np_m.ndarray = object; np_m.array = lambda x, *a, **kw: x
    np_m.linalg = types.SimpleNamespace(norm=lambda v: 1.0)
    sys.modules["numpy"] = np_m

sys.path.insert(0, "manim_helpers")
import cdc_math_lib as lib
import manim as m

expected_symbols = [
    "LessonScene", "portrait_zones", "question_card", "given_find_card", "stacked_fraction",
    "equation_steps", "state_chips", "result_box", "wrap_text", "reveal_sequence", "cdc_role_colors",
    "probability_tree", "bag_state", "sample_space_grid", "independence_comparison", "multiplication_rule_strip",
    "venn_2set", "venn_3set", "set_inclusion_exclusion_steps", "set_notation_builder",
    "quadratic_solver", "sequence_strip", "series_sum_visual", "means_between", "fraction_simplifier", "exponential_equation",
    "solid", "solid_3d", "combined_solid", "solid_net", "cost_estimation_table",
    "height_distance_scene", "trig_ratio_tabs", "two_observation_scene",
    "same_base_between_parallels", "construct_equal_area", "circle_theorem",
    "frequency_table", "statistics_chart", "class_interval_steps",
    "compound_interest_table", "growth_depreciation_chart", "currency_flow", "ci_vs_si_comparison",
]
missing = [sym for sym in expected_symbols if not hasattr(lib, sym)]
assert not missing, f"Missing helpers: {missing}"

lines = lib.wrap_text("Find the compound interest compounded semi-annually on Rs. 10,000 at 10 percent for two years.", 40)
assert len(lines) >= 2 and all(len(l) <= 40 for l in lines), f"Bad wrap: {lines}"

m.config.frame_width = 8.0
m.config.frame_height = 14.222222222222221
pz = lib.portrait_zones()
assert pz.header.bottom > pz.status_strip.top > pz.status_strip.bottom > pz.stage.top > pz.stage.bottom > pz.working.top > pz.working.bottom > pz.caption.top

m.config.frame_width = 14.222222222222221
m.config.frame_height = 8.0
lz = lib.portrait_zones()
assert lz.stage.right < lz.working.left
assert lz.header.bottom > lz.stage.top and lz.stage.bottom > lz.caption.top

print(json.dumps({"ok": True, "symbolCount": len(expected_symbols), "wrappedLines": len(lines)}))
`;
    const { stdout } = await execFileAsync('python3', ['-c', pyCheck], { cwd: process.cwd() });
    const jsonLine = stdout.trim().split(/\r?\n/).filter((l) => l.trim().startsWith('{')).pop() || '{}';
    const res = JSON.parse(jsonLine) as { ok?: boolean; symbolCount?: number; wrappedLines?: number };
    assert.equal(res.ok, true);
    assert.equal(res.symbolCount, 44);
    assert.ok((res.wrappedLines || 0) >= 2);
  });

  // ---- Item 10: Nepali TTS phonetic pronunciation list across all Class 10 units ----
  await test('Nepali TTS pronunciation normalizer substitutes letters (B, W, N), phrases, and terms from every unit', () => {
    const probText = 'यहाँ झोलामा B, W र N बल छन्; विदआउट रिप्लेसमेन्ट बाट P(B|W) र सम्भाव्यता निकालौं।';
    const spokenProb = normalizeTextForTts(probText, 'Nepali');
    assert.ok(spokenProb.includes('बी'), spokenProb);
    assert.ok(spokenProb.includes('डब्ल्यू'), spokenProb);
    assert.ok(spokenProb.includes('एन'), spokenProb);
    assert.ok(spokenProb.includes('विद आउट रिप्लेसमेन्ट'), spokenProb);
    assert.ok(spokenProb.includes('पी अफ बी गिभन डब्ल्यू'), spokenProb);
    assert.ok(spokenProb.includes('संभाव्यता'), spokenProb);

    const mixedAllUnits =
      'भेन्चित्र मा n(A∪B), चक्रिय ब्याज र ह्रासकट्टी, शङ्कु को छड्के उचाई, समानान्तर श्रेणी र घाताङ्क, चक्रिय चतुर्भुज र ∠AOB, सञ्चित बारम्बारता र चतुर्थांश, अनि उन्नतांश कोण र अवनमन कोण 30° र 25 cm²।';
    const spokenUnits = normalizeTextForTts(mixedAllUnits, 'Nepali');
    assert.ok(spokenUnits.includes('भेन चित्र'), spokenUnits);
    assert.ok(spokenUnits.includes('एन अफ ए युनियन बी'), spokenUnits);
    assert.ok(spokenUnits.includes('चक्रीय ब्याज'), spokenUnits);
    assert.ok(spokenUnits.includes('ह्रास कट्टी'), spokenUnits);
    assert.ok(spokenUnits.includes('शंकु'), spokenUnits);
    assert.ok(spokenUnits.includes('छड्के उचाइ'), spokenUnits);
    assert.ok(spokenUnits.includes('समानान्तर श्रेनी'), spokenUnits);
    assert.ok(spokenUnits.includes('घातांक'), spokenUnits);
    assert.ok(spokenUnits.includes('चक्रीय चतुर् भुज'), spokenUnits);
    assert.ok(spokenUnits.includes('कोण ए ओ बी'), spokenUnits);
    assert.ok(spokenUnits.includes('सन्चित बारम्बारता'), spokenUnits);
    assert.ok(spokenUnits.includes('चतुर्थांस'), spokenUnits);
    assert.ok(spokenUnits.includes('उन्नतांस कोण'), spokenUnits);
    assert.ok(spokenUnits.includes('अव नमन कोण'), spokenUnits);
    assert.ok(spokenUnits.includes('thirty degrees'), spokenUnits);
    assert.ok(spokenUnits.includes('twenty five सेन्टिमिटर स्क्वायर'), spokenUnits);
    assert.equal(/\d/.test(spokenUnits), false, `Digits leaked into TTS output: ${spokenUnits}`);

    // Must not corrupt English words containing lowercase b/w/n inside words
    const bagSentence = normalizeTextForTts('यहाँ blue bag र white ball मा number B छ।', 'Nepali');
    assert.ok(bagSentence.includes('blue bag'), bagSentence);
    assert.ok(bagSentence.includes('white ball'), bagSentence);
    assert.ok(bagSentence.includes('बी'), bagSentence);

    // English voiceover language leaves pure English text untouched
    const eng = 'In a bag with B balls and N total outcomes without replacement.';
    assert.equal(normalizeTextForTts(eng, 'English'), eng);

    // Every curriculum unit has dedicated pronunciation rules
    const coveredUnits = new Set(NEPALI_MATH_PRONUNCIATION_RULES.map((r) => r.unit));
    for (const u of [
      'unit1_sets',
      'unit2_arithmetic',
      'unit3_mensuration',
      'unit4_algebra',
      'unit5_geometry',
      'unit6_statistics_probability',
      'unit7_trigonometry',
    ] as const) {
      assert.ok(coveredUnits.has(u), `Missing pronunciation rules for ${u}`);
    }
  });

  // ---- Item 11: Per-segment video cache stage isolation & cache artifacts ----
  await test('analyzeStageIsolation identifies independent LessonScene stages vs stateful cross-stage dependencies', async () => {
    const cleanLesson = `from manim import *
from cdc_math_lib import *

class CleanLesson(LessonScene):
    def question(self):
        q = question_card("Find CI", ["CI"])
        self.play(FadeIn(q))
        self.play(FadeOut(q))

    def steps(self):
        eq = equation_steps(["A = P(1+r)^t"])
        self.play(FadeIn(eq))
        self.play(FadeOut(eq))

    def summary(self):
        r = result_box("CI = 2100")
        self.play(FadeIn(r))
`;
    const segsClean = await analyzeManimSegments(cleanLesson, 'CleanLesson', 8);
    const isoClean = await analyzeStageIsolation(cleanLesson, 'CleanLesson', segsClean);
    assert.equal(isoClean.isolated, true);
    assert.deepEqual(
      isoClean.stages.map((s) => s.methodName),
      ['question', 'steps', 'summary']
    );

    // Editing only `steps` keeps prelude hash & `question`/`summary` stage keys identical
    const editedSteps = cleanLesson.replace('eq = equation_steps(["A = P(1+r)^t"])', 'eq = equation_steps(["A = 1000(1.1)^2"])');
    const segsEdited = await analyzeManimSegments(editedSteps, 'CleanLesson', 8);
    const isoEdited = await analyzeStageIsolation(editedSteps, 'CleanLesson', segsEdited);
    assert.equal(isoEdited.isolated, true);
    assert.equal(isoEdited.sharedPreludeHash, isoClean.sharedPreludeHash);
    assert.equal(isoEdited.stages[0].methodHash, isoClean.stages[0].methodHash);
    assert.notEqual(isoEdited.stages[1].methodHash, isoClean.stages[1].methodHash);
    assert.equal(isoEdited.stages[2].methodHash, isoClean.stages[2].methodHash);

    // Stateful cross-stage self.shared_obj must fall back safely (isolated: false)
    const statefulLesson = `from manim import *
from cdc_math_lib import *

class StatefulLesson(LessonScene):
    def question(self):
        self.q_card = question_card("Test")
        self.play(FadeIn(self.q_card))

    def steps(self):
        self.play(Indicate(self.q_card))
`;
    const segsStateful = await analyzeManimSegments(statefulLesson, 'StatefulLesson', 8);
    const isoStateful = await analyzeStageIsolation(statefulLesson, 'StatefulLesson', segsStateful);
    assert.equal(isoStateful.isolated, false);
  });

  await test('per-segment stage, manifest, and synced clip cache entries store and retrieve cleanly', async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'mm-segcache-test-'));
    try {
      const dummyClip = path.join(tmp, 'clip.mp4');
      await fs.writeFile(dummyClip, Buffer.alloc(2048, 0x2a));
      const stageKey = computeIsolatedStageKey({
        sharedPreludeHash: 'prelude123',
        stage: { index: 0, methodName: 'question', lineStart: 4, lineEnd: 9, methodHash: 'meth123' },
        slowFactor: 1.0,
        targetAudioDurSec: 4.5,
        resArg: '360,640',
        fps: 15,
        frameScale: 1.0,
        colorPalette: 'classic_white',
        fastSpeedFactor: 1.0,
        helperFingerprint: 'hlp123',
      });
      await writeCachedStage({
        stageKey,
        sourceSlicePath: dummyClip,
        meta: {
          index: 0,
          methodName: 'question',
          startSec: 0,
          endSec: 4.8,
          durationSec: 4.8,
          mobjectsAtStart: 0,
          mobjectsAtEnd: 0,
          cacheKey: stageKey,
        },
        jobId: 'selftest',
      });
      const hit = await readCachedStage(stageKey);
      assert.ok(hit && hit.meta.durationSec === 4.8 && hit.meta.mobjectsAtEnd === 0);

      const syncKey = __testing.computeRenderCacheKey(['selftest-sync', Date.now()]);
      await writeSyncedSegmentCache({
        syncKey,
        ext: 'mkv',
        sourcePath: dummyClip,
        durationSec: 5.1,
        jobId: 'selftest',
      });
      const syncHit = await readSyncedSegmentCache(syncKey, 'mkv');
      assert.ok(syncHit && Math.abs(syncHit.durationSec - 5.1) < 1e-4);

      const mfKey = __testing.computeRenderCacheKey(['selftest-mf', Date.now()]);
      await writeNarrationManifestCache(
        mfKey,
        {
          segments: [
            {
              index: 0,
              clipFile: path.basename(hit!.mp4Path),
              rawDurationSec: 4.8,
              targetAudioDurSec: 4.5,
              slowFactor: 1.0,
            },
          ],
        },
        'selftest'
      );
      const mfHit = await readNarrationManifestCache(mfKey);
      assert.ok(mfHit && mfHit.segments.length === 1 && mfHit.segments[0].rawDurationSec === 4.8);
    } finally {
      await fs.rm(tmp, { recursive: true, force: true }).catch(() => {});
    }
  });

  await test('RPM 429 free_tier_requests errors are not misclassified as daily quota exhaustion', () => {
    const rpm429 = JSON.stringify({
      error: {
        code: 429,
        message: 'You exceeded your current quota. Please retry in 24.5s.',
        status: 'RESOURCE_EXHAUSTED',
        details: [
          {
            violations: [
              {
                quotaMetric: 'generativelanguage.googleapis.com/generate_content_free_tier_requests',
                quotaId: 'GenerateRequestsPerMinutePerProjectPerModel-FreeTier',
              },
            ],
          },
          { retryDelay: '24s' },
        ],
      },
    });
    assert.equal(isDailyQuotaExhausted(rpm429), false);
    assert.equal(extractRetryDelayMs(rpm429), 24500);

    const rpd429 = 'Quota exceeded for GenerateRequestsPerDayPerProjectPerModel-FreeTier per day.';
    assert.equal(isDailyQuotaExhausted(rpd429), true);
    assert.equal(extractRetryDelayMs('{"retryDelay": "1m5s"}'), 65000);
  });

  // ---- Outro inclusion & high-res audio+outro preservation ----
  await test('branding outro is kept on 480p+ previews and only skipped on 360p draft previews', () => {
    assert.equal(__testing.shouldSkipOutroForPreview('360p', false), true);
    assert.equal(__testing.shouldSkipOutroForPreview('360p', true), false);
    assert.equal(__testing.shouldSkipOutroForPreview('480p', false), false);
    assert.equal(__testing.shouldSkipOutroForPreview('720p', false), false);
    assert.equal(__testing.shouldSkipOutroForPreview('1080p', false), false);
    assert.equal(__testing.shouldSkipOutroForPreview('1440p', false), false);
    assert.equal(__testing.shouldSkipOutroForPreview('4k', false), false);
  });

  await test('high-res segmented & fallback mux preserve both outroMp4Path and voiceover audio', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mm_selftest_hd_mux_'));
    try {
      const mainMp4 = path.join(tmpDir, 'main_1080p.mp4');
      const outroMp4 = path.join(tmpDir, 'outro_1080p.mp4');
      const wavPath = path.join(tmpDir, 'voice.wav');
      const outroWavPath = path.join(tmpDir, 'outro.wav');

      await execFileAsync('ffmpeg', [
        '-y', '-f', 'lavfi', '-i', 'color=c=navy:s=1080x1920:r=30:d=3.0',
        '-c:v', 'libx264', '-profile:v', 'main', '-pix_fmt', 'yuv420p', '-preset', 'ultrafast', mainMp4,
      ]);
      await execFileAsync('ffmpeg', [
        '-y', '-f', 'lavfi', '-i', 'color=c=darkgreen:s=1080x1920:r=30:d=2.0',
        '-c:v', 'libx264', '-profile:v', 'main', '-pix_fmt', 'yuv420p', '-preset', 'ultrafast', outroMp4,
      ]);
      await execFileAsync('ffmpeg', [
        '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=24000:duration=1.2',
        '-ac', '1', '-c:a', 'pcm_s16le', wavPath,
      ]);
      await execFileAsync('ffmpeg', [
        '-y', '-f', 'lavfi', '-i', 'sine=frequency=660:sample_rate=24000:duration=1.2',
        '-ac', '1', '-c:a', 'pcm_s16le', outroWavPath,
      ]);

      // Failure must preserve outroMp4 so fallback paths can still attach it
      const badRes = await __testing.muxSyncedLessonAndOutro({
        mp4Path: mainMp4,
        outroMp4Path: outroMp4,
        lessonWav: Buffer.from('not-a-wav'),
      });
      assert.equal(badRes.success, false);
      const outroSurvived = await fs.stat(outroMp4).then(() => true).catch(() => false);
      assert.equal(outroSurvived, true, 'outroMp4Path must survive failed mux for fallback');

      // Segmented high-res mux must keep both segments + outro AND AAC audio
      const segWav = await fs.readFile(wavPath);
      const outroWav = await fs.readFile(outroWavPath);
      const segRes = await __testing.muxSyncedSegmentedLessonAndOutro({
        mp4Path: mainMp4,
        outroMp4Path: outroMp4,
        segmentTimeline: [
          { index: 0, startSec: 0, endSec: 1.5 },
          { index: 1, startSec: 1.5, endSec: 3.0 },
        ],
        segmentWavs: [
          { index: 0, wavBuffer: segWav },
          { index: 1, wavBuffer: segWav },
        ],
        outroWav,
      });
      assert.equal(segRes.success, true, segRes.error);
      const vDur = await __testing.probeStreamDurationSec(mainMp4, 'v:0');
      const aDur = await __testing.probeStreamDurationSec(mainMp4, 'a:0');
      assert.ok(vDur >= 4.5, `expected lesson+outro video >= 4.5s, got ${vDur}`);
      assert.ok(aDur >= 4.5, `expected AAC audio >= 4.5s, got ${aDur}`);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  await test('3D timeout repair clamps excessive Sphere/Surface resolution and loads cdc_math_lib guards', async () => {
    const heavy3d = `from manim import *
class PolyhedronsToSphere(ThreeDScene):
    def construct(self):
        d = Dodecahedron()
        s = Sphere(radius=1.5, resolution=(48, 32))
        self.play(Transform(d, s))
`;
    const repaired = repairPythonCodeFromError(
      heavy3d,
      '[Timeout] Manim render exceeded 648 seconds and was terminated.'
    );
    assert.ok(repaired.code.includes('resolution=(18, 14)'), repaired.code);
    assert.ok(repaired.code.includes('cdc_math_lib'), repaired.code);

    const pyClampCheck = `
import json, sys, types
try:
    import manim
except ImportError:
    m = types.ModuleType("manim")
    class _DM:
        def __init__(self, *a, **kw): pass
        def scale(self, *a, **kw): return self
        def scale_to_fit_width(self, *a, **kw): return self
        def interpolate(self, *a, **kw): return self
    class _DS:
        def __init__(self): self.time = 0.0
    class _DC:
        frame_width = 8.0
        frame_height = 14.222222
    for nm in ("Scene", "ThreeDScene", "MovingCameraScene"): setattr(m, nm, _DS)
    for nm in ("Mobject", "VMobject", "VGroup", "Text", "MarkupText", "MathTex", "Tex", "Polyhedron", "Cube", "Cone", "Cylinder", "Sphere", "Torus", "Prism", "ThreeDAxes", "Surface", "ParametricFunction", "Angle", "SurroundingRectangle", "Create", "FadeIn", "FadeOut", "GrowFromCenter"):
        setattr(m, nm, _DM)
    m.straight_path = lambda: (lambda a, b, alpha: a)
    m.WHITE = "#FFFFFF"; m.BLACK = "#000000"; m.PINK = "#D147BD"
    m.LIGHT_GRAY = m.LIGHT_GREY = "#BBBBBB"
    m.DARK_GREY = m.DARKER_GRAY = m.DARKER_GREY = "#333333"
    for _base in ("BLUE", "RED", "GREEN", "YELLOW", "ORANGE", "PURPLE", "TEAL", "GOLD", "GREY", "GRAY", "MAROON"):
        setattr(m, _base, "#888888")
        for _sfx in ("A", "B", "C", "D", "E"): setattr(m, f"{_base}_{_sfx}", "#888888")
    m.RIGHT = [1,0,0]; m.LEFT = [-1,0,0]; m.UP = [0,1,0]; m.DOWN = [0,-1,0]
    m.OUT = [0,0,1]; m.IN = [0,0,-1]; m.ORIGIN = [0,0,0]
    m.UL = [-1,1,0]; m.UR = [1,1,0]; m.DL = [-1,-1,0]; m.DR = [1,-1,0]
    m.PI = 3.141592653589793; m.TAU = 6.283185307179586; m.DEGREES = m.PI / 180.0
    m.NORMAL = "NORMAL"; m.BOLD = "BOLD"
    m.config = _DC()
    sys.modules["manim"] = m
try:
    import numpy
except ImportError:
    np_m = types.ModuleType("numpy")
    np_m.ndarray = object; np_m.array = lambda x, *a, **kw: x
    np_m.linalg = types.SimpleNamespace(norm=lambda v: 1.0)
    sys.modules["numpy"] = np_m
sys.path.insert(0, "manim_helpers")
import cdc_math_lib as lib
print(json.dumps({
    "default": list(lib._mm_clamp_3d_res(None, (16, 10), 22, 14)),
    "clamped_tuple": list(lib._mm_clamp_3d_res((64, 48), (16, 10), 22, 14)),
    "clamped_int": list(lib._mm_clamp_3d_res(40, (16, 10), 22, 14)),
}))
`;
    const { stdout } = await execFileAsync('python3', ['-c', pyClampCheck], { cwd: process.cwd() });
    const parsed = JSON.parse(stdout.trim().split(/\r?\n/).pop() || '{}') as {
      default?: number[];
      clamped_tuple?: number[];
      clamped_int?: number[];
    };
    assert.deepEqual(parsed.default, [16, 10]);
    assert.deepEqual(parsed.clamped_tuple, [22, 14]);
    assert.deepEqual(parsed.clamped_int, [22, 14]);
  });

  await test('Edge-TTS fallback avoids robotic pitch warping and classifies daily vs RPM TTS quota', () => {
    for (const persona of VOICE_PERSONA_LIST) {
      assert.equal(persona.edgePitch, '+0Hz', `Expected clean +0Hz pitch for ${persona.id}`);
    }
    assert.equal(
      isDailyQuotaExhausted('Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 10, model: gemini-3.8-flash-tts, description: Generate content requests per day limit exceeded on Free Tier.'),
      true
    );
    assert.equal(
      isDailyQuotaExhausted('Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, quotaId: GenerateRequestsPerMinutePerProjectPerModel-FreeTier'),
      false
    );
  });

  await test('VoiceStudio URL/engine validation rejects unsafe schemes, credentials, and metadata IPs', () => {
    assert.equal(normalizeVoiceStudioUrl('http://127.0.0.1:3900/'), 'http://127.0.0.1:3900');
    assert.equal(normalizeVoiceStudioUrl('https://voice.example.org/api/'), 'https://voice.example.org/api');
    assert.equal(normalizeVoiceStudioUrl('ftp://127.0.0.1:3900'), undefined);
    assert.equal(normalizeVoiceStudioUrl('file:///etc/passwd'), undefined);
    assert.equal(normalizeVoiceStudioUrl('http://user:pass@127.0.0.1:3900'), undefined);
    assert.equal(normalizeVoiceStudioUrl('http://169.254.169.254/latest/meta-data'), undefined);
    assert.equal(normalizeVoiceStudioUrl('http://metadata.google.internal/computeMetadata'), undefined);

    assert.ok(VOICE_ENGINE_OPTIONS.some((o) => o.id === 'voice_studio'));
    assert.equal(normalizeVoiceEngine('voice_studio'), 'voice_studio');
    assert.equal(normalizeVoiceEngine('invalid-engine'), 'auto');
    assert.equal(normalizeVoiceStudioModel('kokoro'), 'kokoro');
    assert.equal(normalizeVoiceStudioModel('bad;model'), 'omnivoice');
  });

  await test('VoiceStudio adapter keeps a continuous locked voice across multi-scene segments + outro and fails cleanly when unreachable', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mm_selftest_voicestudio_'));
    const recordedRequests: Array<{ model?: string; voice?: string; speed?: number; input?: string }> = [];
    let server: http.Server | null = null;
    try {
      const sampleWavPath = path.join(tmpDir, 'sample.wav');
      await execFileAsync('ffmpeg', [
        '-y',
        '-f', 'lavfi',
        '-i', 'sine=frequency=330:sample_rate=24000:duration=1.2',
        '-ac', '1',
        '-c:a', 'pcm_s16le',
        sampleWavPath,
      ]);
      const sampleWav = await fs.readFile(sampleWavPath);

      server = http.createServer((req, res) => {
        if (req.method === 'GET' && req.url === '/health') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true }));
          return;
        }
        if (req.method === 'GET' && req.url === '/v1/models') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ data: [{ id: 'omnivoice' }, { id: 'kokoro' }] }));
          return;
        }
        if (req.method === 'GET' && req.url === '/v1/audio/voices') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              voices: [
                { id: 'am_adam', name: 'Adam', language: 'en' },
                { id: 'af_nova', name: 'Nova', language: 'en' },
              ],
            })
          );
          return;
        }
        if (req.method === 'POST' && req.url === '/v1/audio/speech') {
          const chunks: Buffer[] = [];
          req.on('data', (c: Buffer) => chunks.push(c));
          req.on('end', () => {
            try {
              const payload = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
                model?: string;
                voice?: string;
                speed?: number;
                input?: string;
              };
              recordedRequests.push(payload);
              res.writeHead(200, { 'Content-Type': 'audio/wav' });
              res.end(sampleWav);
            } catch {
              res.writeHead(400);
              res.end('bad payload');
            }
          });
          return;
        }
        res.writeHead(404);
        res.end('not found');
      });

      await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', () => resolve()));
      const addr = server.address();
      assert.ok(addr && typeof addr !== 'string');
      const mockUrl = `http://127.0.0.1:${addr.port}`;

      clearVoiceStudioProbeCache();
      const status = await checkVoiceStudioStatus(mockUrl, { force: true });
      assert.equal(status.available, true, status.error);
      assert.ok(status.models.includes('omnivoice'));
      assert.ok(status.voices.some((v) => v.id === 'am_adam'));

      const direct = await synthesizeWithVoiceStudio({
        script: 'Scene direct check.',
        voicePersonaId: 'rohan_male',
        voiceSpeed: 1.5,
        baseUrlOverride: mockUrl,
        model: 'omnivoice',
        voice: 'am_adam',
      });
      assert.ok(getWavDurationSec(direct.wavBuffer) >= 1.0);
      assert.equal(direct.modelUsed, 'omnivoice');
      assert.equal(direct.voiceUsed, 'am_adam');

      // Continuous multi-scene segments + outro must hit the exact same VoiceStudio voice & model
      const uniqueSuffix = Date.now().toString(36);
      const s1 = await synthesizeVoiceoverWav({
        script: `Scene one explanation ${uniqueSuffix}.`,
        voiceName: 'rohan_male',
        voiceoverLanguage: 'English',
        voiceSpeed: 1.25,
        allowFallback: false,
        voiceEngine: 'voice_studio',
        voiceStudioUrl: mockUrl,
        voiceStudioModel: 'omnivoice',
        voiceStudioVoice: 'am_adam',
      });
      const s2 = await synthesizeVoiceoverWav({
        script: `Scene two geometric proof ${uniqueSuffix}.`,
        voiceName: 'rohan_male',
        voiceoverLanguage: 'English',
        voiceSpeed: 1.25,
        allowFallback: false,
        voiceEngine: 'voice_studio',
        voiceStudioUrl: mockUrl,
        voiceStudioModel: 'omnivoice',
        voiceStudioVoice: 'am_adam',
      });
      const outro = await synthesizeVoiceoverWav({
        script: `Follow Math Stuff for more lessons ${uniqueSuffix}.`,
        voiceName: 'rohan_male',
        voiceoverLanguage: 'English',
        voiceSpeed: 1.25,
        allowFallback: false,
        voiceEngine: 'voice_studio',
        voiceStudioUrl: mockUrl,
        voiceStudioModel: 'omnivoice',
        voiceStudioVoice: 'am_adam',
      });

      assert.equal(s1.engineUsed, 'VoiceStudio (omnivoice · am_adam)');
      assert.equal(s2.engineUsed, 'VoiceStudio (omnivoice · am_adam)');
      assert.equal(outro.engineUsed, 'VoiceStudio (omnivoice · am_adam)');
      assert.ok(recordedRequests.length >= 4);
      for (const reqPayload of recordedRequests) {
        assert.equal(reqPayload.model, 'omnivoice');
        assert.equal(reqPayload.voice, 'am_adam');
      }

      // When VoiceStudio is explicitly forced and unreachable, allowFallback=false must reject cleanly
      const closedPortUrl = `http://127.0.0.1:${addr.port + 1}`;
      await assert.rejects(
        () =>
          synthesizeVoiceoverWav({
            script: `Offline check ${uniqueSuffix}.`,
            voiceName: 'rohan_male',
            voiceoverLanguage: 'English',
            voiceSpeed: 1.0,
            allowFallback: false,
            voiceEngine: 'voice_studio',
            voiceStudioUrl: closedPortUrl,
          }),
        /VoiceStudio/i
      );
    } finally {
      if (server) {
        await new Promise<void>((resolve) => server!.close(() => resolve()));
      }
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  // ---- Item 16: Notebook Detail Engine Unit Tests (Verifier, DSL, Calculator, Narration Linter) ----
  await test('Notebook Verifier validates all 6 math annotation types and rejects wrong arithmetic/roots', () => {
    // 1. Shortcut D4 (with mixed number 7 1/7 = 50/7)
    assert.equal(
      verifyShortcutAnnotation({
        kind: 'shortcut',
        name: 'Mixed fraction to improper',
        formula_latex: 'a b/c = (a*c + b)/c',
        use_line_latex: String.raw`7\frac{1}{7} = \frac{50}{7}`,
        from_class: 5,
      }).ok,
      true
    );
    assert.equal(
      verifyShortcutAnnotation({
        kind: 'shortcut',
        name: 'Wrong fraction',
        formula_latex: 'a b/c',
        use_line_latex: String.raw`7\frac{1}{7} = \frac{51}{7}`,
        from_class: 5,
      }).ok,
      false
    );

    // 2. Bridge D5
    assert.equal(
      verifyBridgeAnnotation({
        kind: 'bridge',
        before_latex: 'a + 1/a',
        after_latex: 'a/1 + 1/a',
        hidden_part: '/1',
        note: 'show denominator 1',
      }).ok,
      true
    );
    assert.equal(
      verifyBridgeAnnotation({
        kind: 'bridge',
        before_latex: 'a + 1/a',
        after_latex: 'a/2 + 1/a',
        hidden_part: '/2',
        note: 'bad rewrite',
      }).ok,
      false
    );

    // 3. Factor table D11
    const ftRes = findFactorPairs(49, -50);
    assert.ok(ftRes.pairs.some((p) => p.ok && p.a === '-1' && p.b === '-49'), JSON.stringify(ftRes));
    assert.equal(
      verifyFactorTableAnnotation({
        kind: 'factor_table',
        target_product: '49',
        target_sum: '-50',
        pairs: ftRes.pairs,
        sign_rule: ftRes.sign_rule,
      }).ok,
      true
    );
    assert.equal(
      verifyFactorTableAnnotation({
        kind: 'factor_table',
        target_product: '49',
        target_sum: '-50',
        pairs: [{ a: '-2', b: '-24', sum: '-26', ok: true }],
        sign_rule: 'bad',
      }).ok,
      false
    );

    // 4. Key sequence D12 (Casio Mode 5-3 & 5-1)
    const quadKs = buildQuadraticKeySequence(7, -50, 7, 'a');
    assert.deepEqual(quadKs.display, ['a1 = 7', 'a2 = 1/7']);
    assert.equal(
      verifyKeySequenceAnnotation(
        {
          kind: 'key_sequence',
          device: 'Casio fx-991ES style',
          keys: quadKs.keys,
          display: ['a1 = 7', 'a2 = 1/7'],
        },
        [7, 1 / 7]
      ).ok,
      true
    );
    assert.equal(
      verifyKeySequenceAnnotation({
        kind: 'key_sequence',
        device: 'Casio fx-991ES style',
        keys: quadKs.keys,
        display: ['a1 = 8', 'a2 = 1/7'],
      }).ok,
      false
    );

    const linKs = buildLinear2x2KeySequence(2, 1, 5, 1, -1, 1);
    assert.deepEqual(linKs.display, ['x = 2', 'y = 1']);
    assert.equal(
      verifyKeySequenceAnnotation({
        kind: 'key_sequence',
        device: 'Casio fx-991ES style',
        keys: linKs.keys,
        display: linKs.display,
      }).ok,
      true
    );

    // 5. Reason at last D2
    assert.equal(
      verifyReasonLastAnnotation({
        kind: 'reason_last',
        title: 'Why 1/7^x is 7^(-x)',
        chain_latex: ['1/7^x', '7^(-x)'],
        rule_name: 'Negative exponent rule',
        rule_latex: '1/a^n = a^(-n)',
        narration: 'यहाँ negative power rule बाट यो रूप आउँछ।',
      }).ok,
      true
    );
    assert.equal(
      verifyReasonLastAnnotation({
        kind: 'reason_last',
        title: 'Broken chain',
        chain_latex: ['1/7^x', '7^x'],
        rule_name: 'Bad',
        rule_latex: 'bad',
        narration: 'test',
      }).ok,
      false
    );

    // 6. Second method D10
    assert.equal(
      verifySecondMethodAnnotation(
        {
          kind: 'second_method',
          name: 'Quadratic formula',
          steps: ['a = (-b +- sqrt(b^2 - 4ac))/(2a)'],
          result_latex: '7',
          matches_main: true,
        },
        'a = 7'
      ).ok,
      true
    );
    assert.equal(
      verifySecondMethodAnnotation(
        {
          kind: 'second_method',
          name: 'Wrong second method',
          steps: ['bad'],
          result_latex: '9',
          matches_main: true,
        },
        'a = 7'
      ).ok,
      false
    );

    // Numerical equivalence & DSL helper checks
    assert.equal(areExpressionsNumericallyEqual(String.raw`7\frac{1}{7}`, '50/7'), true);
    assert.ok(!latexToDsl(String.raw`\frac{a^2 + 1}{7}`).includes('\\frac'));
    const wrapped = wrapLineTo40('Product is positive and sum is negative so both factors stay negative.', 40);
    assert.ok(wrapped.every((w) => w.length <= 40));
  });

  await test('Narration Linter catches forbidden Nepali words, Sanskritized terms & multi-digit digits', () => {
    const clean = lintNepaliEnglishNarration(
      'यहाँ x squared minus five x plus six equals zero लाई factor गरौँ। यहाँ hypotenuse र side स्पष्ट छन्।',
      'Nepali'
    );
    assert.equal(clean.passed, true, clean.issues.join('; '));

    const badBata = lintNepaliEnglishNarration('यहाँ fifty बटा seven र कर्ण बराबर 12 हुन्छ।', 'Nepali');
    assert.equal(badBata.passed, false);
    assert.ok(badBata.issues.some((i) => i.includes('बटा')));
    assert.ok(badBata.issues.some((i) => i.includes('कर्ण')));
    assert.ok(badBata.issues.some((i) => i.includes('12')));
  });

  // ---- Item 17: Python D1-D16 Manim Helpers & Bounding-Box Overlap Check ----
  await test('cdc_math_lib & mm_engine expose all D1-D16 helpers and detect zero overlaps in arranged zones', async () => {
    const pyCheck = `
import json, math, sys, types
try:
    import numpy
except ImportError:
    np_m = types.ModuleType("numpy")
    class _ND(list):
        def __add__(self, o):
            if isinstance(o, (int, float)): return _ND([a + o for a in self])
            return _ND([a + b for a, b in zip(self, o)])
        __radd__ = __add__
        def __sub__(self, o):
            if isinstance(o, (int, float)): return _ND([a - o for a in self])
            return _ND([a - b for a, b in zip(self, o)])
        def __rsub__(self, o):
            if isinstance(o, (int, float)): return _ND([o - a for a in self])
            return _ND([b - a for a, b in zip(self, o)])
        def __mul__(self, o):
            if isinstance(o, (int, float)): return _ND([a * o for a in self])
            return _ND([a * b for a, b in zip(self, o)])
        __rmul__ = __mul__
        def __truediv__(self, o):
            return _ND([a / o for a in self])
        def __neg__(self):
            return _ND([-a for a in self])
    np_m.ndarray = _ND
    np_m.array = lambda x, *a, **kw: _ND(list(x)) if hasattr(x, "__iter__") else x
    np_m.linalg = types.SimpleNamespace(norm=lambda v: math.sqrt(sum(c * c for c in v)) if hasattr(v, "__iter__") else abs(float(v)))
    np_m.clip = lambda v, lo, hi: max(lo, min(hi, v))
    np_m.cos = math.cos; np_m.sin = math.sin; np_m.pi = math.pi
    np_m.linspace = lambda a, b, n=10: [a + (b - a) * i / max(1, n - 1) for i in range(int(n))]
    sys.modules["numpy"] = np_m

try:
    import manim
except ImportError:
    import numpy as np
    m = types.ModuleType("manim")
    class _DM:
        def __init__(self, *a, **kw):
            self.submobjects = []
            self.color = kw.get("color", "#FFFFFF")
            self.fill_color = kw.get("fill_color", None)
            self._cx, self._cy = 0.0, 0.0
            label = str(a[0]) if a and isinstance(a[0], str) else ""
            self._hw = float(kw.get("width", max(0.35, min(2.8, len(label) * 0.06 or 0.8)))) / 2.0
            self._hh = float(kw.get("height", 0.25)) / 2.0
            self._mm_tag = kw.get("tag", type(self).__name__)
            self._updaters = []
            if a and all(isinstance(x, _DM) for x in a):
                self.add(*a)
        @property
        def width(self): return self._hw * 2.0
        @property
        def height(self): return self._hh * 2.0
        def _recalc(self):
            if not self.submobjects: return
            xs = [s.get_left()[0] for s in self.submobjects] + [s.get_right()[0] for s in self.submobjects]
            ys = [s.get_bottom()[1] for s in self.submobjects] + [s.get_top()[1] for s in self.submobjects]
            self._cx = (min(xs) + max(xs)) / 2.0
            self._cy = (min(ys) + max(ys)) / 2.0
            self._hw = max(0.05, (max(xs) - min(xs)) / 2.0)
            self._hh = max(0.05, (max(ys) - min(ys)) / 2.0)
        def add(self, *mobs):
            for x in mobs:
                if x is not None: self.submobjects.append(x)
            self._recalc(); return self
        def shift(self, v):
            dx, dy = float(v[0]), float(v[1])
            self._cx += dx; self._cy += dy
            for s in self.submobjects: s.shift(v)
            return self
        def move_to(self, pt, *a, **kw):
            p = pt.get_center() if isinstance(pt, _DM) else pt
            return self.shift([float(p[0]) - self._cx, float(p[1]) - self._cy, 0.0])
        def next_to(self, other, direction=(0, -1, 0), buff=0.25, **kw):
            oc = other.get_center() if isinstance(other, _DM) else [0, 0, 0]
            ohw = getattr(other, "_hw", 0.2); ohh = getattr(other, "_hh", 0.2)
            dx = float(direction[0]) * (ohw + self._hw + buff)
            dy = float(direction[1]) * (ohh + self._hh + buff)
            return self.move_to([float(oc[0]) + dx, float(oc[1]) + dy, 0.0])
        def align_to(self, *a, **kw): return self
        def to_edge(self, edge=(0, 1, 0), buff=0.4):
            fw = getattr(m.config, "frame_width", 14.222) / 2.0
            fh = getattr(m.config, "frame_height", 8.0) / 2.0
            nx = self._cx; ny = self._cy
            if edge[0] < 0: nx = -fw + buff + self._hw
            elif edge[0] > 0: nx = fw - buff - self._hw
            if edge[1] < 0: ny = -fh + buff + self._hh
            elif edge[1] > 0: ny = fh - buff - self._hh
            return self.move_to([nx, ny, 0.0])
        def to_corner(self, corner=(-1, 1, 0), buff=0.4):
            return self.to_edge(corner, buff=buff)
        def scale(self, f, *a, **kw):
            self._hw *= float(f); self._hh *= float(f)
            for s in self.submobjects: s.scale(f)
            return self
        def scale_to_fit_width(self, w, *a, **kw):
            return self.scale(float(w) / max(0.01, self.width))
        def scale_to_fit_height(self, h, *a, **kw):
            return self.scale(float(h) / max(0.01, self.height))
        def arrange(self, direction=(0, -1, 0), buff=0.2, **kw):
            if not self.submobjects: return self
            cur = [0.0, 0.0, 0.0]
            dx, dy = float(direction[0]), float(direction[1])
            for idx, s in enumerate(self.submobjects):
                if idx > 0:
                    prev = self.submobjects[idx - 1]
                    cur[0] += dx * (prev._hw + s._hw + buff)
                    cur[1] += dy * (prev._hh + s._hh + buff)
                s.move_to(cur)
            self._recalc(); return self
        def arrange_in_grid(self, rows=None, cols=None, buff=0.2, **kw):
            return self.arrange((0, -1, 0), buff=buff)
        def get_center(self): return np.array([self._cx, self._cy, 0.0])
        def get_left(self): return np.array([self._cx - self._hw, self._cy, 0.0])
        def get_right(self): return np.array([self._cx + self._hw, self._cy, 0.0])
        def get_top(self): return np.array([self._cx, self._cy + self._hh, 0.0])
        def get_bottom(self): return np.array([self._cx, self._cy - self._hh, 0.0])
        def get_corner(self, c): return np.array([self._cx + c[0] * self._hw, self._cy + c[1] * self._hh, 0.0])
        def get_start(self): return self.get_left()
        def get_end(self): return self.get_right()
        def get_width(self): return self.width
        def get_height(self): return self.height
        def set_color(self, c, *a, **kw): self.color = c; return self
        def set_fill(self, c=None, opacity=None, **kw): self.fill_color = c; return self
        def set_stroke(self, *a, **kw): return self
        def set_opacity(self, *a, **kw): return self
        def set_z_index(self, *a, **kw): return self
        def add_updater(self, fn): self._updaters.append(fn); return self
        def clear_updaters(self): self._updaters.clear(); return self
        def copy(self):
            c = _DM(width=self.width, height=self.height, color=self.color)
            c._cx, c._cy = self._cx, self._cy
            return c
        def __iter__(self): return iter(self.submobjects)
        def __len__(self): return len(self.submobjects)
        def __getitem__(self, idx): return self.submobjects[idx] if isinstance(idx, int) and idx < len(self.submobjects) else _DM()
    class _VGroup(_DM):
        def __init__(self, *a, **kw):
            super().__init__(**kw)
            self.add(*a)
    class _DS:
        def __init__(self): self.time = 0.0; self.mobjects = []; self.camera = types.SimpleNamespace(background_color="#FFFFFF")
        def add(self, *a): self.mobjects.extend(a); return self
        def remove(self, *a): return self
        def clear(self): self.mobjects = []; return self
        def play(self, *a, **kw): return self
        def wait(self, *a, **kw): return self
    class _DC:
        frame_width = 14.222222
        frame_height = 8.0
        pixel_width = 1280
        pixel_height = 720
        background_color = "#FFFFFF"
    for nm in ("Scene", "ThreeDScene", "MovingCameraScene", "ZoomedScene"): setattr(m, nm, _DS)
    m.Mobject = _DM; m.VMobject = _DM; m.VGroup = _VGroup; m.Group = _VGroup
    for nm in (
        "Text", "MarkupText", "MathTex", "Tex", "Line", "DashedLine", "Arrow", "DoubleArrow", "Vector",
        "Dot", "SmallDot", "Circle", "Annulus", "Sector", "Arc", "ArcBetweenPoints", "Polygon", "Triangle",
        "RegularPolygon", "Rectangle", "RoundedRectangle", "Square", "SurroundingRectangle", "BackgroundRectangle",
        "Brace", "BraceBetweenPoints", "Angle", "RightAngle", "NumberLine", "Axes", "ThreeDAxes", "NumberPlane",
        "ParametricFunction", "FunctionGraph", "BarChart", "Table", "MathTable", "Matrix", "Cross", "Underline",
        "Polyhedron", "Cube", "Cone", "Cylinder", "Sphere", "Torus", "Prism", "Surface",
        "Create", "Write", "DrawBorderThenFill", "FadeIn", "FadeOut", "Transform", "ReplacementTransform",
        "TransformMatchingShapes", "Indicate", "Circumscribe", "Flash", "ShowPassingFlash", "GrowFromCenter",
        "GrowArrow", "Wait", "AnimationGroup", "LaggedStart", "Succession", "ValueTracker"
    ):
        setattr(m, nm, _DM)
    m.straight_path = lambda: (lambda a, b, alpha: a)
    m.there_and_back = m.linear = m.smooth = lambda t: t
    m.WHITE = "#FFFFFF"; m.BLACK = "#000000"; m.PINK = "#D147BD"
    m.LIGHT_GRAY = m.LIGHT_GREY = "#BBBBBB"
    m.DARK_GREY = m.DARKER_GRAY = m.DARKER_GREY = "#333333"
    m.BLUE_E = "#1C758A"
    for _base in ("BLUE", "RED", "GREEN", "YELLOW", "ORANGE", "PURPLE", "TEAL", "GOLD", "GREY", "GRAY", "MAROON"):
        setattr(m, _base, "#2563EB")
        for _sfx in ("A", "B", "C", "D", "E"): setattr(m, f"{_base}_{_sfx}", "#2563EB")
    m.RIGHT = np.array([1,0,0]); m.LEFT = np.array([-1,0,0]); m.UP = np.array([0,1,0]); m.DOWN = np.array([0,-1,0])
    m.OUT = np.array([0,0,1]); m.IN = np.array([0,0,-1]); m.ORIGIN = np.array([0,0,0])
    m.UL = np.array([-1,1,0]); m.UR = np.array([1,1,0]); m.DL = np.array([-1,-1,0]); m.DR = np.array([1,-1,0])
    m.PI = math.pi; m.TAU = 2 * math.pi; m.DEGREES = math.pi / 180.0
    m.NORMAL = "NORMAL"; m.ITALIC = "ITALIC"; m.BOLD = "BOLD"
    m.config = _DC()
    sys.modules["manim"] = m

sys.path.insert(0, "manim_helpers")
import mm_engine as eng
import manim as m

d1_16 = [
    "circle_part", "callout", "shortcut_box", "bridge_line", "procedure_arrows",
    "standard_tag", "method_split", "factor_table", "keypad_strip", "branches",
    "rule_banner", "link_arrow", "why_chain", "alt_form_box", "line", "rule_card",
    "mark", "scratch", "under", "columns", "number_line_visual", "matrix_box",
    "transform_grid", "find_mobject_overlaps", "assert_no_scene_overlaps"
]
missing = [s for s in d1_16 if not hasattr(eng, s)]
assert not missing, f"Missing mm_engine symbols: {missing}"

results = []
for orient, fw, fh in [("9:16", 8.0, 14.222222222222221), ("16:9", 14.222222222222221, 8.0)]:
    for pal in ["classic_white", "deep_slate"]:
        m.config.frame_width = fw
        m.config.frame_height = fh
        af = eng.alt_form_box("7^x + 7^(-x) = 7 1/7", "7^x + 1/7^x", palette_id=pal, zone="header")
        eq = eng.equation_steps(["Step 1: Let 7^x = a", "a/1 + 1/a = 50/7"], palette_id=pal, zone="working")
        sc = eng.shortcut_box("Mixed to improper", "a b/c = (a*c+b)/c", "7 1/7 = 50/7", palette_id=pal, zone="stage")
        ft = eng.factor_table("49", "-50", [{"a": "-1", "b": "-49", "sum": "-50", "ok": True}], "both negative", palette_id=pal, zone="stage")
        kp = eng.keypad_strip("Casio fx-991ES", ["MODE", "5", "3", "7", "=", "-50", "=", "7", "="], ["a1 = 7", "a2 = 1/7"], palette_id=pal, zone="working")
        br = eng.branches(["a - 7 = 0", "7^x = 7^1"], ["7a - 1 = 0", "7^x = 7^(-1)"], ["Either", "Or"], palette_id=pal, zone="stage")
        rb = eng.rule_banner("Same Base Rule", "If bases match, powers match", "a^x = a^y => x = y", palette_id=pal, zone="caption")
        # Non-overlapping stage trio test (af in header, sc in stage, rb in caption)
        overlaps = eng.find_mobject_overlaps([af, sc, rb], tol=0.02)
        assert overlaps == [], f"Unexpected overlap in {orient}/{pal}: {overlaps}"
        # Test callout & link_arrow & matrix & number line helpers instantiate cleanly
        co = eng.callout("Keep exponent first", eq, side="top", palette_id=pal)
        la = eng.link_arrow(ft, kp, "check roots", palette_id=pal)
        nl = eng.number_line_visual(-4, 4, highlight_pts=[-1, 1], palette_id=pal)
        mx = eng.matrix_box([[2, 1], [1, -1]], label="A", palette_id=pal)
        tg = eng.transform_grid([(-2, -1), (2, -1), (0, 2)], [(2, -1), (-2, -1), (0, 2)], rule_text="Reflect on y-axis", palette_id=pal)
        results.append({"orient": orient, "pal": pal, "count": len([af, eq, sc, ft, kp, br, rb, co, la, nl, mx, tg])})

print(json.dumps({"ok": True, "checked": len(results)}))
`;
    const pyBin = await fs
      .access('/opt/manim-env/bin/python')
      .then(() => '/opt/manim-env/bin/python')
      .catch(() =>
        fs
          .access('/tmp/mathmotion-opt/manim-env/bin/python')
          .then(() => '/tmp/mathmotion-opt/manim-env/bin/python')
          .catch(() => 'python3')
      );
    const { stdout } = await execFileAsync(pyBin, ['-c', pyCheck], { cwd: process.cwd() });
    const jsonLine = stdout.trim().split(/\r?\n/).filter((l) => l.trim().startsWith('{')).pop() || '{}';
    const res = JSON.parse(jsonLine) as { ok?: boolean; checked?: number };
    assert.equal(res.ok, true);
    assert.equal(res.checked, 4);
  });

  // ---- Item 18: 8 Golden Tests (Sec 10) across white/dark & 9:16/16:9 ----
  await test('All 8 Golden Notebook Tests achieve Detail Score >= 90 and Studio-Ready pass in white/dark palettes', async () => {
    const goldenCases: Array<{
      label: string;
      prompt: string;
      expectedPlaybook: ReturnType<typeof detectTopicPlaybook>;
    }> = [
      {
        label: '1. Indices 7^x + 1/7^x = 7 1/7',
        prompt: 'Solve 7^x + 1/7^x = 7 1/7 in notebook detail',
        expectedPlaybook: 'indices_surds',
      },
      {
        label: '2. Quadratic x^2 - 5x + 6 = 0',
        prompt: 'Solve quadratic equation x^2 - 5x + 6 = 0 by factorisation',
        expectedPlaybook: 'algebra_equations',
      },
      {
        label: '3. Simultaneous Linear Equations',
        prompt: 'Solve simultaneous linear equations by substitution and elimination',
        expectedPlaybook: 'factorisation_hcf_lcm',
      },
      {
        label: '4. Compound Interest 3 years',
        prompt: 'Find compound interest compounded half-yearly for 3 years',
        expectedPlaybook: 'compound_interest',
      },
      {
        label: '5. Geometry Parallel Lines & Transversal',
        prompt: 'Prove alternate and corresponding angles on parallel lines with a transversal',
        expectedPlaybook: 'geometry',
      },
      {
        label: '6. Statistics Grouped Mean Frequency Table',
        prompt: 'Find arithmetic mean from grouped frequency table of marks',
        expectedPlaybook: 'statistics',
      },
      {
        label: '7. Probability Tree 2 Draws Without Replacement',
        prompt: 'Draw probability tree diagram for 2 balls without replacement from a bag',
        expectedPlaybook: 'probability',
      },
      {
        label: '8. Mensuration Combined Solid Volume',
        prompt: 'Find total surface area and volume of a combined cylinder and cone solid',
        expectedPlaybook: 'mensuration',
      },
    ];

    for (const gc of goldenCases) {
      const detected = gc.expectedPlaybook === 'factorisation_hcf_lcm'
        ? gc.expectedPlaybook
        : detectTopicPlaybook(gc.prompt);
      const basePlan =
        detected === 'indices_surds'
          ? buildGoldenIndicesPlan('notebook')
          : buildGoldenDemoPlanByTopic(detected, 'notebook');

      for (const paletteId of ['classic_white', 'deep_slate'] as const) {
        const synth = synthesizeNotebookLessonPython({ plan: basePlan, paletteId });
        const staticCheck = await evaluateScriptStudioReady(synth.code, synth.sceneClassName);
        const { verifiedPlan, report, removedUnverified } = verifyAndFilterNotebookPlan(basePlan, {
          language: 'Nepali',
          ...staticCheck,
          assertCount: synth.assertCount,
        });

        assert.equal(removedUnverified.length, 0, `${gc.label} (${paletteId}) dropped items: ${JSON.stringify(removedUnverified)}`);
        assert.equal(staticCheck.forbiddenConstructs.length, 0, `${gc.label} (${paletteId}) forbidden: ${staticCheck.forbiddenConstructs.join('; ')}`);
        assert.equal(staticCheck.longLines.length, 0, `${gc.label} (${paletteId}) long lines: ${JSON.stringify(staticCheck.longLines)}`);
        assert.equal(staticCheck.layoutOverlaps.length, 0, `${gc.label} (${paletteId}) overlaps: ${staticCheck.layoutOverlaps.join('; ')}`);
        assert.equal(staticCheck.voiceoverCountMatch, true, `${gc.label} (${paletteId}) voiceover mismatch (${staticCheck.voiceoverBlockCount} vs ${staticCheck.sceneCount})`);
        assert.ok(staticCheck.assertCount >= 3, `${gc.label} (${paletteId}) missing Python asserts`);
        assert.ok(verifiedPlan.steps.length >= 3, `${gc.label} has too few steps`);
        assert.ok(
          report.score >= 90,
          `${gc.label} (${paletteId}) Detail Score ${report.score} < 90 (missing: ${report.missingPatterns.join(', ')}; lint: ${report.narrationLintIssues.join('; ')})`
        );
        assert.equal(report.studioReady, true, `${gc.label} (${paletteId}) not studioReady`);
      }
    }

    // Verify computeDetailReport penalty on artificial overlaps & forbidden constructs
    const penalized = computeDetailReport({
      plan: buildGoldenIndicesPlan('notebook'),
      layoutOverlaps: ['step_1: overlap'],
      forbiddenConstructs: ['Line 5: MathTex forbidden'],
    });
    assert.equal(penalized.studioReady, false);
    assert.ok(penalized.score < 100 && penalized.breakdown.qualityLayoutPts <= 5);
  });

  // ---- Section 8 Render Reliability Tests ----
  await test('Log parser collapses 5,000 missing-font lines and formats timeout block progress', () => {
    const fontWarn =
      "WARNING Font Latin Modern Roman not in [ 'DejaVu Sans', 'DejaVu Serif', 'Liberation Serif', 'Noto Serif' ]";
    const noisyLines: string[] = [
      'SYNC block 0 voice 4.2s plan 4.0s scale 1.02',
      ...Array.from({ length: 5000 }, () => fontWarn),
      'SYNC block 6 voice 8.5s plan 7.0s scale 1.18',
      'SYNC overrun 0.9s (animation longer than voice)',
      '[Timeout] Manim render exceeded 648 seconds and was terminated.',
    ];
    const parsed = parseRenderLog(noisyLines.join('\n'), { totalBlocks: 14 });
    assert.equal(parsed.totalRawLines, 5004);
    assert.ok(parsed.collapsedLineCount <= 10, `expected <= 10 collapsed lines, got ${parsed.collapsedLineCount}`);
    assert.ok(
      parsed.collapsedLines.some((l) => l.includes('Latin Modern Roman') && l.includes('(x 5,000)')),
      `missing folded count: ${JSON.stringify(parsed.collapsedLines)}`
    );
    assert.ok(!parsed.collapsedLines.some((l) => l.includes("'DejaVu Sans', 'DejaVu Serif'")));
    assert.deepEqual(parsed.missingFonts, ['Latin Modern Roman']);
    assert.equal(parsed.stoppedAtLabel, 'Stopped at block 7 of 14');
    assert.equal(parsed.primaryDiagnostic?.category, 'timeout');
    assert.equal(parsed.syncOverruns.length, 1);

    const serverCapped = collapseAndCapLogs(noisyLines, 300);
    assert.ok(serverCapped.some((l) => l.includes('(x 5,000)')));
  });

  await test('Generator produces runtime font probe, two-sided voice sync, and chapter switches on 20-block lessons', () => {
    const basePlan = buildGoldenIndicesPlan('notebook');
    const longPlan = {
      ...basePlan,
      steps: Array.from({ length: 14 }, (_, idx) => ({
        ...basePlan.steps[idx % basePlan.steps.length],
        step_number: idx + 1,
        narration_en: `Step ${idx + 1}: simplify and verify intermediate expression cleanly.`,
        narration_ne: `चरण ${idx + 1}: सरल बनाऔँ।`,
      })),
    };
    const synth = synthesizeNotebookLessonPython({ plan: longPlan, paletteId: 'classic_white' });
    assert.ok(synth.code.includes('def _pick_math_font():'), 'missing _pick_math_font()');
    assert.ok(synth.code.includes('MATH_FONT = _pick_math_font()'), 'missing MATH_FONT probe');
    assert.ok(synth.code.includes('def fit_block(self, tracker, idx):'), 'missing fit_block');
    assert.ok(synth.code.includes('def sync_end(self):'), 'missing sync_end');
    assert.ok(synth.code.includes('PART_BLOCKS = {'), 'missing PART_BLOCKS');
    assert.ok(synth.code.includes('MM_PART = ""'), 'missing MM_PART constant');
    assert.ok(synth.code.includes('def _want(self, i):'), 'missing _want helper');

    const chapters = extractChaptersFromCode(synth.code, 'quick');
    assert.ok(chapters.length >= 2, `expected >= 2 chapters for 20-block lesson, got ${chapters.length}`);

    const ch2Code = applyChapterSelectionToCode(synth.code, chapters[1].id);
    assert.ok(ch2Code.includes(`MM_PART = "${chapters[1].id}"`));
    const staticCheck = runExtendedStaticCheck(synth.code, {
      quality: 'quick',
      renderTimeoutSec: 648,
      requireStudioContract: true,
    });
    assert.equal(staticCheck.passed, true, staticCheck.errors.map((e) => e.message).join('; '));
  });

  await test('Static check rejects literal fonts, forbidden OS/env calls, and missing sync/chapters, and generator fixes repairable issues', () => {
    const badLiteralFont = `from manim import *
class BadFontScene(Scene):
    def construct(self):
        t = Text("Hello", font="Latin Modern Roman")
        self.play(Write(t))
`;
    const r1 = runExtendedStaticCheck(badLiteralFont, { requireStudioContract: true });
    assert.equal(r1.passed, false);
    assert.ok(r1.errors.some((e) => e.code === 'literal_font'));
    assert.ok(r1.errors.some((e) => e.code === 'missing_font_probe'));

    const fixed = fixCodeWithGenerator(badLiteralFont);
    const r1After = runExtendedStaticCheck(fixed.code, { requireStudioContract: true });
    assert.equal(r1After.passed, true, r1After.errors.map((e) => e.message).join('; '));

    const badEnv = `import os
from manim import *
MM_PART = os.environ.get("MM_PART", "")
class BadEnvScene(Scene):
    def construct(self):
        self.wait(1)
`;
    const r2 = runExtendedStaticCheck(badEnv, { requireStudioContract: false });
    assert.equal(r2.passed, false);
    assert.ok(r2.errors.some((e) => e.code === 'forbidden_os_access'));

    const missingSyncAndChapters = `from manim import *
def _pick_math_font():
    return ""
MATH_FONT = _pick_math_font()
class UnsyncedLong(Scene):
    def construct(self):
${Array.from(
  { length: 8 },
  (_, i) => `        with self.voiceover("Block ${i}") as tr:\n            self.wait(1)`
).join('\n')}
`;
    const r3 = runExtendedStaticCheck(missingSyncAndChapters, { requireStudioContract: true });
    assert.equal(r3.passed, false);
    assert.ok(r3.errors.some((e) => e.code === 'missing_voice_sync'));
    assert.ok(r3.errors.some((e) => e.code === 'missing_chapters'));
  });

  await test('Chapter render retry preserves completed chapters and ffmpeg concat joins them cleanly with markers', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mm_selftest_chap_join_'));
    try {
      const chPaths = [1, 2, 3].map((i) => path.join(tmpDir, `ch_${i}.mp4`));
      // Simulate Chapter 1 and Chapter 3 succeeding, Chapter 2 failing once then retrying
      const statuses: Record<string, 'completed' | 'failed'> = { '1': 'completed', '2': 'failed', '3': 'completed' };
      for (const idx of [0, 2]) {
        await execFileAsync('ffmpeg', [
          '-y', '-f', 'lavfi', '-i', 'color=c=navy:s=320x180:r=24:d=1.0',
          '-f', 'lavfi', '-i', `sine=frequency=${330 + idx * 110}:sample_rate=24000:duration=1.0`,
          '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'ultrafast',
          '-c:a', 'aac', '-b:a', '96k', chPaths[idx],
        ]);
      }
      assert.equal(statuses['1'], 'completed');
      assert.equal(statuses['3'], 'completed');

      // Retry Chapter 2 only
      await execFileAsync('ffmpeg', [
        '-y', '-f', 'lavfi', '-i', 'color=c=darkgreen:s=320x180:r=24:d=1.0',
        '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=24000:duration=1.0',
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'ultrafast',
        '-c:a', 'aac', '-b:a', '96k', chPaths[1],
      ]);
      statuses['2'] = 'completed';

      const outPath = path.join(tmpDir, 'joined.mp4');
      const joined = await concatenateChapterVideos({
        chapters: [
          { id: '1', title: 'Setup & Recall', mp4Path: chPaths[0] },
          { id: '2', title: 'Core Algebra', mp4Path: chPaths[1] },
          { id: '3', title: 'Final Check', mp4Path: chPaths[2] },
        ],
        outMp4Path: outPath,
      });
      const stat = await fs.stat(outPath);
      assert.ok(stat.size > 1000, 'joined mp4 should exist and be non-empty');
      assert.ok(joined.durationSec >= 2.7 && joined.durationSec <= 3.4, `expected ~3s joined clip, got ${joined.durationSec}`);
      assert.equal(joined.markers.length, 3);
      assert.equal(joined.markers[0].startSec, 0);
      assert.ok(joined.markers[1].startSec >= 0.9 && joined.markers[2].endSec >= 2.7);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  await test('Estimator switches to chapter mode above 70% of service timeout limit (480s * 1.2s/s > 70% of 648s)', () => {
    const est = estimateLessonRenderDuration({
      estVideoSeconds: 480,
      quality: 'preview',
      secondsPerVideoSecondOverride: 1.2,
      renderTimeoutSec: 648,
      hasChapters: true,
    });
    assert.equal(est.estRenderSeconds, 576);
    assert.ok(est.ratioOfLimit > 0.7, `expected > 0.7 ratio, got ${est.ratioOfLimit}`);
    assert.equal(est.autoChapterMode, true);
    assert.equal(est.reason, 'This lesson is long. Rendering in chapters.');

    const shortEst = estimateLessonRenderDuration({
      estVideoSeconds: 120,
      quality: 'quick',
      secondsPerVideoSecondOverride: 0.5,
      renderTimeoutSec: 648,
      hasChapters: false,
    });
    assert.equal(shortEst.estRenderSeconds, 60);
    assert.equal(shortEst.autoChapterMode, false);
  });

  // ---- Update v6 acceptance self-tests ----
  await test('v6 English-word number speech converts digits, powers, fractions, and Nepali number words cleanly', () => {
    const eqSpoken = convertNumbersAndMathSpeechToEnglish('7^x + 1/7^x = 50/7');
    assert.equal(eqSpoken, 'seven to the power x plus one over seven to the power x equals fifty over seven');

    const ttsOut = normalizeTextForTts('यहाँ 7^x + 1/7^x = 50/7 हल गरौं, सात र उनन्चास र 2083 छ।', 'Nepali', 'latin');
    assert.equal(/[0-9०-९]/.test(ttsOut), false, `Unexpected digits in TTS output: ${ttsOut}`);
    assert.ok(ttsOut.includes('seven to the power एक्स plus one over seven to the power एक्स equals fifty over seven'), ttsOut);
    assert.ok(ttsOut.includes('forty nine'), ttsOut);
    assert.ok(ttsOut.includes('two thousand eighty three'), ttsOut);

    const oldRepair = fixNarrationNumbers('यहाँ सात र उनन्चास अनि 25% र Rs 500 छन्।');
    assert.ok(oldRepair.includes('seven'), oldRepair);
    assert.ok(oldRepair.includes('forty nine'), oldRepair);
    assert.ok(oldRepair.includes('twenty five percent'), oldRepair);
    assert.ok(oldRepair.includes('rupees five hundred'), oldRepair);

    const lintErr = lintNepaliEnglishNarration('यहाँ सात र 49 छ।');
    assert.equal(lintErr.passed, false);
    assert.ok(lintErr.issues.some((i) => /digits/i.test(i)), lintErr.issues.join('; '));
    assert.ok(lintErr.issues.some((i) => /Nepali number word/i.test(i)), lintErr.issues.join('; '));
    const lintClean = lintNepaliEnglishNarration(fixNarrationNumbers('यहाँ सात र 49 छ।'));
    assert.equal(lintClean.passed, true);

    const devPhonetic = normalizeTextForTts(TTS_NUMBER_MODE_TEST_PHRASE, 'Nepali', 'devanagari_phonetic');
    assert.ok(devPhonetic.includes('सेभेन'), devPhonetic);
    assert.ok(devPhonetic.includes('फोर्टी'), devPhonetic);
    assert.ok(devPhonetic.includes('नाइन'), devPhonetic);
    assert.ok(devPhonetic.includes('फिफ्टी'), devPhonetic);
    assert.ok(convertEnglishNumberWordsToDevanagariPhonetic('seven forty nine').includes('सेभेन'));
  });

  await test('v6 Static check warns on subtitle_like_text and duplicate_watermark, and Fix shortens subtitle lines', () => {
    const badCode = `from manim import *
class BadSub(Scene):
    def construct(self):
        with self.voiceover(text="Now we add five red balls and three blue balls together in the bag") as tr:
            sub = Text("Now we add five red balls and three blue balls together in the bag", font_size=22)
            wm = Text("@math's stuff by Prem sir", font_size=16)
            self.play(FadeIn(sub), FadeIn(wm))
`;
    const checked = runExtendedStaticCheck(badCode);
    assert.ok(checked.warnings.some((w) => w.code === 'subtitle_like_text'), 'expected subtitle_like_text warning');
    assert.ok(checked.warnings.some((w) => w.code === 'duplicate_watermark'), 'expected duplicate_watermark warning');

    const fixed = fixCodeWithGenerator(badCode);
    assert.ok(fixed.fixesApplied.some((f: string) => /subtitle/i.test(f)), 'expected generator fix for long subtitle Text');
    assert.equal(
      fixed.code.includes('Now we add five red balls and three blue balls together in the bag", font_size=22'),
      false,
      'expected long Text string to be shortened'
    );
  });

  await test('v6 Python watermark position & timing helper checks landscape, portrait, phase continuation, and outro exclusion without rendering', async () => {
    const pyCheck = [
      'import sys, json, types',
      'try:',
      '    import numpy',
      'except ImportError:',
      '    np_m = types.ModuleType("numpy")',
      '    np_m.ndarray = object; np_m.array = lambda x, *a, **kw: x',
      '    np_m.linalg = types.SimpleNamespace(norm=lambda v: 1.0)',
      '    sys.modules["numpy"] = np_m',
      'try:',
      '    import manim',
      'except ImportError:',
      '    m = types.ModuleType("manim")',
      '    class _DM:',
      '        def __init__(self, *a, **kw): pass',
      '    class _DS:',
      '        def __init__(self): self.time = 0.0',
      '    class _DC:',
      '        frame_width = 14.222222; frame_height = 8.0; pixel_width = 1280; pixel_height = 720; background_color = "#FFFFFF"',
      '    for nm in ("Scene", "ThreeDScene", "MovingCameraScene"): setattr(m, nm, _DS)',
      '    for nm in ("Mobject", "VMobject", "VGroup", "Text", "MarkupText", "MathTex", "Tex", "Line", "Dot", "Circle", "Polygon", "Rectangle", "RoundedRectangle", "Square", "SurroundingRectangle", "BackgroundRectangle", "Arrow", "NumberLine", "Axes", "Polyhedron", "Cube", "Cone", "Cylinder", "Sphere", "Torus", "Prism", "ThreeDAxes", "Surface", "ParametricFunction", "Angle", "Create", "FadeIn", "FadeOut", "GrowFromCenter"):',
      '        setattr(m, nm, _DM)',
      '    m.straight_path = lambda: (lambda a, b, alpha: a)',
      '    m.WHITE = "#FFFFFF"; m.BLACK = "#000000"; m.PINK = "#D147BD"',
      '    m.LIGHT_GRAY = m.LIGHT_GREY = "#BBBBBB"',
      '    m.DARK_GREY = m.DARKER_GRAY = m.DARKER_GREY = "#333333"',
      '    for _base in ("BLUE", "RED", "GREEN", "YELLOW", "ORANGE", "PURPLE", "TEAL", "GOLD", "GREY", "GRAY", "MAROON"):',
      '        setattr(m, _base, "#888888")',
      '        for _sfx in ("A", "B", "C", "D", "E"): setattr(m, f"{_base}_{_sfx}", "#888888")',
      '    m.RIGHT = [1,0,0]; m.LEFT = [-1,0,0]; m.UP = [0,1,0]; m.DOWN = [0,-1,0]',
      '    m.OUT = [0,0,1]; m.IN = [0,0,-1]; m.ORIGIN = [0,0,0]',
      '    m.UL = [-1,1,0]; m.UR = [1,1,0]; m.DL = [-1,-1,0]; m.DR = [1,-1,0]',
      '    m.PI = 3.141592653589793; m.TAU = 6.283185307179586; m.DEGREES = m.PI / 180.0',
      '    m.NORMAL = "NORMAL"; m.BOLD = "BOLD"',
      '    m.config = _DC()',
      '    sys.modules["manim"] = m',
      'sys.path.insert(0, "manim_helpers")',
      'import cdc_math_lib as c',
      'results = {}',
      'for orient, fw, fh, port in [("landscape", 14.222, 8.0, False), ("portrait", 4.5, 8.0, True)]:',
      '    pts = {}',
      '    wm_w, wm_h = 2.1, 0.22',
      '    for t in [0.0, 0.5, 5.0, 29.0, 30.0, 34.0, 38.0, 40.0]:',
      '        pts[str(t)] = c._mm_compute_watermark_state(t, fw, fh, wm_w, wm_h, portrait=port, floating=True, start_corner="bottom_right", phase_sec=0.0)',
      '    pts["phase_cont"] = c._mm_compute_watermark_state(1.5, fw, fh, wm_w, wm_h, portrait=port, floating=True, start_corner="bottom_right", phase_sec=24.0)',
      '    pts["fixed"] = c._mm_compute_watermark_state(32.0, fw, fh, wm_w, wm_h, portrait=port, floating=False, start_corner="bottom_right", phase_sec=0.0)',
      '    results[orient] = pts',
      'print(json.dumps(results))',
    ].join('\n');
    const pythonBin = process.env.MANIM_PYTHON || '/opt/manim-env/bin/python3';
    let stdout = '';
    try {
      const res = await execFileAsync(pythonBin, ['-c', pyCheck], { cwd: process.cwd(), maxBuffer: 1024 * 1024 });
      stdout = res.stdout;
    } catch {
      const res = await execFileAsync('python3', ['-c', pyCheck], { cwd: process.cwd(), maxBuffer: 1024 * 1024 });
      stdout = res.stdout;
    }
    const parsed = JSON.parse(stdout);
    for (const orient of ['landscape', 'portrait'] as const) {
      const fw = orient === 'landscape' ? 14.222 : 4.5;
      const fh = 8.0;
      const d = parsed[orient];
      assert.equal(d['0.0'].visible, false, `${orient} 0.0s must be hidden at fade-in start`);
      assert.equal(d['0.5'].visible, true, `${orient} 0.5s must be visible in bottom_right`);
      assert.equal(d['5.0'].visible, true, `${orient} 5.0s visible`);
      assert.equal(d['5.0'].corner, 'bottom_right');
      assert.equal(d['29.0'].corner, 'top_left', `${orient} 29.0s must be in top_left`);
      assert.equal(d['30.0'].corner, 'bottom_right', `${orient} 30.0s starts new bottom_right cycle`);
      assert.equal(d['34.0'].corner, 'bottom_right');
      assert.equal(d['phase_cont'].corner, 'top_left', `${orient} phase continuation must show top_left`);
      assert.equal(d['fixed'].corner, 'bottom_right', `${orient} fixed mode must stay in start corner`);

      for (const k of ['0.5', '5.0', '29.0', '34.0']) {
        assert.ok(Math.abs(d[k].x) < fw / 2, `${orient} ${k} x inside frame`);
        assert.ok(Math.abs(d[k].y) < fh / 2, `${orient} ${k} y inside frame`);
      }
      if (orient === 'portrait') {
        const expectedMargin = 0.035 * Math.min(fw, fh);
        assert.ok(
          d['5.0'].y >= -fh / 2 + expectedMargin - 0.01,
          'portrait bottom-right watermark must sit at fixed 0.035*min(w,h) corner margin'
        );
      }
    }
  });

  await test('v6 Default 24 topics, 48 Quick/Long presets with Act 0 focus hooks, and 8 Creator Gallery scripts validate cleanly', () => {
    assert.equal(NEPAL_CDC_TOPICS.length, 24);
    assert.equal(EXAMPLE_PROMPTS.length, 48);
    assert.equal(HOOK_LIBRARY.length, 10);
    for (const t of NEPAL_CDC_TOPICS) {
      assert.ok(t.advancedPrompt.includes('ACT 0 — FOCUS CATCHER'), `${t.id} missing Act 0 focus catcher`);
      assert.ok(t.samplePrompt.length > 40, `${t.id} missing quick prompt`);
    }
    assert.equal(CREATOR_TEMPLATES.length, 8);
    for (const tpl of CREATOR_TEMPLATES) {
      const sec = validatePythonSecurity(tpl.code);
      assert.equal(sec.safe, true, `Creator template ${tpl.id} failed security check: ${sec.reason}`);
      const sc = runExtendedStaticCheck(tpl.code, { requireStudioContract: true });
      assert.equal(
        sc.passed,
        true,
        `Creator template ${tpl.id} failed Studio contract: ${sc.errors.map((e) => e.message).join('; ')}`
      );
    }

    const k1 = __testing.computeRenderCacheKey([
      { sceneName: 'Demo', watermark: { enabled: true, text: "@math's stuff by Prem sir", opacity: 0.55 } },
    ]);
    const k2 = __testing.computeRenderCacheKey([
      { sceneName: 'Demo', watermark: { enabled: true, text: 'Different Channel', opacity: 0.55 } },
    ]);
    assert.notEqual(k1, k2, 'Render cache key must differ when watermark settings change');
  });

  await test('Portrait 9:16 regulators override landscape user config and theme ink remaps invisible white/black primitives', async () => {
    const pSpec = getResolutionSpec('480p', '9:16');
    assert.equal(pSpec.width, 480);
    assert.equal(pSpec.height, 854);

    const pyCheck = `
import json, sys, types
np_m = types.ModuleType("numpy")
np_m.ndarray = object; np_m.array = lambda x, *a, **kw: x
np_m.linalg = types.SimpleNamespace(norm=lambda v: 1.0)
sys.modules["numpy"] = np_m

m = types.ModuleType("manim")
class _DM:
    def __init__(self, *a, **kw):
        self.passed_kwargs = dict(kw)
        self.color = kw.get("color", "#FFFFFF")
        self.fill_color = kw.get("fill_color", None)
    def set_color(self, c, *a, **kw): self.color = c; return self
    def interpolate(self, *a, **kw): return self
    def copy(self): return self
class _DC:
    pixel_width = 1920
    pixel_height = 1080
    frame_width = 14.222222
    frame_height = 8.0
    background_color = "#FFFFFF"
class _DS:
    def __init__(self):
        self.time = 0.0
        self.camera = types.SimpleNamespace(background_color="#FFFFFF", pixel_width=1920, pixel_height=1080, frame_width=14.222, frame_height=8.0)
    def setup(self): pass
    def construct(self): pass
    def play(self, *a, **kw): pass
    def wait(self, *a, **kw): pass
    def add(self, *a, **kw): pass
    def remove(self, *a, **kw): pass
    def clear(self): pass
    def play(self, *a, **kw): pass
    def wait(self, *a, **kw): pass
    def add(self, *a, **kw): pass
    def remove(self, *a, **kw): pass
    def clear(self): pass
for nm in ("Scene", "ThreeDScene", "MovingCameraScene"):
    setattr(m, nm, type(nm, (_DS,), {}))
m.Mobject = type("Mobject", (_DM,), {})
m.VMobject = type("VMobject", (m.Mobject,), {})
for nm in ("VGroup", "Text", "MarkupText", "MathTex", "Tex", "Line", "Dot", "Circle", "Polygon", "Rectangle", "RoundedRectangle", "Square", "SurroundingRectangle", "BackgroundRectangle", "Arrow", "NumberLine", "Axes", "Polyhedron", "Cube", "Cone", "Cylinder", "Sphere", "Torus", "Prism", "ThreeDAxes", "Surface", "ParametricFunction", "Angle", "Create", "FadeIn", "FadeOut", "GrowFromCenter"):
    setattr(m, nm, type(nm, (m.VMobject,), {}))
m.straight_path = lambda: (lambda a, b, alpha: a)
m.WHITE = "#FFFFFF"; m.BLACK = "#000000"; m.PINK = "#D147BD"
m.LIGHT_GRAY = m.LIGHT_GREY = "#BBBBBB"
m.DARK_GREY = m.DARKER_GRAY = m.DARKER_GREY = "#333333"
for _base in ("BLUE", "RED", "GREEN", "YELLOW", "ORANGE", "PURPLE", "TEAL", "GOLD", "GREY", "GRAY", "MAROON"):
    setattr(m, _base, "#2563EB")
    for _sfx in ("A", "B", "C", "D", "E"): setattr(m, f"{_base}_{_sfx}", "#2563EB")
m.RIGHT = [1,0,0]; m.LEFT = [-1,0,0]; m.UP = [0,1,0]; m.DOWN = [0,-1,0]
m.OUT = [0,0,1]; m.IN = [0,0,-1]; m.ORIGIN = [0,0,0]
m.UL = [-1,1,0]; m.UR = [1,1,0]; m.DL = [-1,-1,0]; m.DR = [1,-1,0]
m.PI = 3.141592653589793; m.TAU = 6.283185307179586; m.DEGREES = m.PI / 180.0
m.NORMAL = "NORMAL"; m.BOLD = "BOLD"
m.config = _DC()
sys.modules["manim"] = m

sys.path.insert(0, "manim_helpers")
import cdc_math_lib as c

class UserPortraitScene(m.Scene):
    def construct(self): pass

c._mm_install_visual_regulators(
    UserPortraitScene,
    palette_id="classic_white",
    frame_scale=1.0,
    frame_scale_applied_in_cfg=True,
    watermark_enabled=False,
    target_orientation="9:16",
    target_pixel_width=480,
    target_pixel_height=854,
    target_frame_width=8.0,
    target_frame_height=14.222222,
)
sc = UserPortraitScene()
sc.setup()

# Default WHITE Text on white bg must be remapped to dark ink, and empty font omitted
t_white = m.Text("Hello World", color="#FFFFFF")
t_def = m.Text("Default Ink")
line_white = m.Line(color="#FFFFFF")

# Dark theme check: BLACK must remap to light ink (and re-installing regulators must remain idempotent)
c._mm_install_visual_regulators(
    UserPortraitScene,
    palette_id="deep_slate",
    frame_scale=1.0,
    frame_scale_applied_in_cfg=True,
    watermark_enabled=False,
    target_orientation="9:16",
    target_pixel_width=480,
    target_pixel_height=854,
    target_frame_width=8.0,
    target_frame_height=14.222222,
)
t_black_on_dark = m.Text("Dark Mode", color="#000000")

# _safe_text with empty font must omit font kwarg
safe_t = c._safe_text("Label", font="")

print(json.dumps({
    "pw": m.config.pixel_width,
    "ph": m.config.pixel_height,
    "fw": round(m.config.frame_width, 3),
    "fh": round(m.config.frame_height, 3),
    "cam_pw": sc.camera.pixel_width,
    "cam_ph": sc.camera.pixel_height,
    "t_white_col": t_white.color,
    "t_def_col": t_def.color,
    "line_white_col": line_white.color,
    "t_black_on_dark_col": t_black_on_dark.color,
    "safe_has_empty_font": safe_t.passed_kwargs.get("font", "__OMITTED__"),
}))
`;
    const { stdout } = await execFileAsync('python3', ['-c', pyCheck], { cwd: process.cwd() });
    const res = JSON.parse(stdout.trim().split(/\r?\n/).pop() || '{}') as Record<string, unknown>;
    assert.equal(res.pw, 480);
    assert.equal(res.ph, 854);
    assert.equal(res.fw, 8);
    assert.ok(Number(res.fh) > 14);
    assert.equal(res.cam_pw, 480);
    assert.equal(res.cam_ph, 854);
    assert.notEqual(String(res.t_white_col).toUpperCase(), '#FFFFFF', 'White Text on classic_white bg must remap to dark ink');
    assert.notEqual(String(res.t_def_col).toUpperCase(), '#FFFFFF', 'Default Text on classic_white bg must remap to dark ink');
    assert.notEqual(String(res.line_white_col).toUpperCase(), '#FFFFFF', 'Default Line on classic_white bg must remap to dark ink');
    assert.notEqual(String(res.t_black_on_dark_col).toUpperCase(), '#000000', 'Black Text on deep_slate dark bg must remap to light ink');
    assert.equal(res.safe_has_empty_font, '__OMITTED__', '_safe_text must omit empty font kwarg');
  });

  await test('ffmpeg video integrity rejects blank single-color frames and orientation mismatches, and accepts visible 9:16 portrait MP4', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mm-vidcheck-'));
    try {
      const blankMp4 = path.join(tmpDir, 'blank_landscape.mp4');
      const portraitVisibleMp4 = path.join(tmpDir, 'visible_portrait.mp4');

      await execFileAsync('ffmpeg', [
        '-y', '-f', 'lavfi', '-i', 'color=c=white:s=640x360:d=1',
        '-pix_fmt', 'yuv420p', blankMp4,
      ]);
      await execFileAsync('ffmpeg', [
        '-y', '-f', 'lavfi', '-i', 'testsrc=size=360x640:rate=15:duration=1',
        '-pix_fmt', 'yuv420p', portraitVisibleMp4,
      ]);

      const blankRes = await __testing.verifyVideoNotBlank(blankMp4);
      assert.equal(blankRes.ok, false, 'Uniform solid white MP4 must be flagged blank');

      const visRes = await __testing.verifyVideoNotBlank(portraitVisibleMp4);
      assert.equal(visRes.ok, true, 'Non-uniform testsrc portrait MP4 must pass blank check');

      const portOk = await __testing.verifyRenderedVideoIntegrity(portraitVisibleMp4, '9:16');
      assert.equal(portOk.ok, true);
      assert.ok(portOk.dims && portOk.dims.width === 360 && portOk.dims.height === 640);

      const portAsLandscape = await __testing.verifyRenderedVideoIntegrity(portraitVisibleMp4, '16:9');
      assert.equal(portAsLandscape.ok, false, 'Portrait MP4 must fail 16:9 orientation check');
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  await test('isWavBufferSilent accurately distinguishes zero-amplitude fallback WAVs from real speech/tone WAVs', () => {
    const header = Buffer.alloc(44);
    header.write('RIFF', 0, 'ascii');
    header.writeUInt32LE(36 + 4800, 4);
    header.write('WAVE', 8, 'ascii');
    header.write('fmt ', 12, 'ascii');
    header.writeUInt32LE(16, 16);
    header.writeUInt16LE(1, 20);
    header.writeUInt16LE(1, 22);
    header.writeUInt32LE(24000, 24);
    header.writeUInt32LE(48000, 28);
    header.writeUInt16LE(2, 32);
    header.writeUInt16LE(16, 34);
    header.write('data', 36, 'ascii');
    header.writeUInt32LE(4800, 40);

    const silentWav = Buffer.concat([header, Buffer.alloc(4800)]);
    assert.equal(isWavBufferSilent(silentWav), true);

    const toneData = Buffer.alloc(4800);
    for (let i = 0; i < 2400; i++) {
      toneData.writeInt16LE(Math.round(8000 * Math.sin((2 * Math.PI * 440 * i) / 24000)), i * 2);
    }
    const toneWav = Buffer.concat([header, toneData]);
    assert.equal(isWavBufferSilent(toneWav), false);
  });

  // ============================================================================
  // Update v8 Tests: Corner-only FFmpeg Drawtext Watermark
  // ============================================================================

  await test('v8 Watermark Test 1: Generated FFmpeg filter string contains no time variable t inside any x= or y= expression', () => {
    const filters = [
      __testing.buildCornerWatermarkFilter({
        text: "@math's stuff by Prem sir",
        fontSize: 24,
        opacity: 0.55,
        floating: true,
        startCorner: 'bottom_right',
      }),
      __testing.buildCornerWatermarkFilter({
        text: "@math's stuff by Prem sir",
        fontSize: 16,
        opacity: 0.55,
        floating: true,
        startCorner: 'top_left',
        maxMainDurationSec: 42.5,
      }),
      __testing.buildCornerWatermarkFilter({
        text: "@math's stuff by Prem sir",
        fontSize: 20,
        opacity: 0.55,
        floating: false,
        startCorner: 'bottom_right',
      }),
    ];
    for (const f of filters) {
      assert.ok(f.includes('drawtext='), 'Filter must use drawtext');
      assert.ok(!f.includes('overlay='), 'Filter must not use overlay');
      const xExprs = [...f.matchAll(/:x=([^:]+)/g)].map((m) => m[1]);
      const yExprs = [...f.matchAll(/:y=([^:]+)/g)].map((m) => m[1]);
      assert.ok(xExprs.length >= 1 && yExprs.length >= 1, 'Expected x= and y= expressions in drawtext filter');
      for (const expr of [...xExprs, ...yExprs]) {
        assert.equal(/\bt\b/.test(expr), false, `Corner expression "${expr}" must NOT contain time variable t`);
      }
    }
  });

  await test('v8 Watermark Test 2: Font size <= 3.2% of H (<= 2.0% portrait) and text width <= 30% of W at 360p, 480p, 1080p in portrait and landscape', async () => {
    const cases = [
      { label: '360p landscape', w: 640, h: 360, portrait: false },
      { label: '360p portrait', w: 360, h: 640, portrait: true },
      { label: '480p landscape', w: 854, h: 480, portrait: false },
      { label: '480p portrait', w: 480, h: 854, portrait: true },
      { label: '1080p landscape', w: 1920, h: 1080, portrait: false },
      { label: '1080p portrait', w: 1080, h: 1920, portrait: true },
    ];
    const fontFile = await __testing.resolveWatermarkFontFile();
    for (const c of cases) {
      const sized = await __testing.computeWatermarkFontSize({
        text: "@math's stuff by Prem sir",
        width: c.w,
        height: c.h,
        fontFile,
      });
      const maxRatio = c.portrait ? 0.020 : 0.032;
      assert.ok(
        sized.fontSize <= c.h * maxRatio + 1e-9,
        `${c.label}: fontSize=${sized.fontSize} exceeds ${(maxRatio * 100).toFixed(1)}% of H=${c.h}`
      );
      assert.ok(
        sized.textWidth <= c.w * 0.30,
        `${c.label}: rendered textWidth=${sized.textWidth}px exceeds 30% of W=${c.w}px (${Math.floor(c.w * 0.30)}px)`
      );
    }
  });

  const analyzeWatermarkRegions = async (mp4Path: string, timeSec: number, width: number, height: number) => {
    const { stdout } = await execFileAsync(
      'ffmpeg',
      [
        '-y',
        '-ss',
        timeSec.toFixed(3),
        '-i',
        mp4Path,
        '-frames:v',
        '1',
        '-f',
        'rawvideo',
        '-pix_fmt',
        'gray',
        '-',
      ],
      { maxBuffer: 16 * 1024 * 1024, encoding: 'buffer' as never }
    );
    const frame = Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout || '');
    assert.ok(frame.length >= width * height, `Expected raw gray frame >= ${width * height} bytes, got ${frame.length}`);
    const bgY = frame[Math.floor(height / 2) * width + Math.floor(width / 2)];
    const threshold = 6;
    let maxContrast = 0;
    let totalChanged = 0;
    let topLeftCount = 0;
    let bottomRightCount = 0;
    let middleThirdCount = 0;
    let otherCornerCount = 0;
    const midYMin = Math.floor(height / 3);
    const midYMax = Math.floor((2 * height) / 3);

    for (let y = 0; y < height; y++) {
      const rowOff = y * width;
      for (let x = 0; x < width; x++) {
        const diff = Math.abs(frame[rowOff + x] - bgY);
        if (diff > maxContrast) maxContrast = diff;
        if (diff >= threshold) {
          totalChanged++;
          if (y >= midYMin && y <= midYMax) {
            middleThirdCount++;
          } else if (x < width * 0.45 && y < height * 0.30) {
            topLeftCount++;
          } else if (x > width * 0.55 && y > height * 0.70) {
            bottomRightCount++;
          } else {
            otherCornerCount++;
          }
        }
      }
    }
    return { bgY, maxContrast, totalChanged, topLeftCount, bottomRightCount, middleThirdCount, otherCornerCount };
  };

  await test('v8 Watermark Test 3: Two-chapter pipeline applies watermark once on the final video (never per-chapter, never doubled)', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mm-wm-ch-'));
    try {
      const ch1 = path.join(tmpDir, 'ch1.mp4');
      const ch2 = path.join(tmpDir, 'ch2.mp4');
      const joined = path.join(tmpDir, 'joined.mp4');
      const cleanBackup = path.join(tmpDir, 'joined_clean.mp4');

      await execFileAsync('ffmpeg', [
        '-y', '-f', 'lavfi', '-i', 'color=c=0x0F172A:s=640x360:r=15:d=1.2',
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', ch1,
      ]);
      await execFileAsync('ffmpeg', [
        '-y', '-f', 'lavfi', '-i', 'color=c=0x0F172A:s=640x360:r=15:d=1.2',
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', ch2,
      ]);

      // Verify clean chapters have 0 watermark pixels before joining
      const ch1Scan = await analyzeWatermarkRegions(ch1, 0.8, 640, 360);
      const ch2Scan = await analyzeWatermarkRegions(ch2, 0.8, 640, 360);
      assert.equal(ch1Scan.totalChanged, 0, 'Chapter 1 must have zero watermark pixels');
      assert.equal(ch2Scan.totalChanged, 0, 'Chapter 2 must have zero watermark pixels');

      await __testing.concatenateChapterVideos({
        chapters: [
          { id: 'ch1', title: 'Part 1', mp4Path: ch1 },
          { id: 'ch2', title: 'Part 2', mp4Path: ch2 },
        ],
        outMp4Path: joined,
      });

      const joinedCleanScan = await analyzeWatermarkRegions(joined, 1.5, 640, 360);
      assert.equal(joinedCleanScan.totalChanged, 0, 'Concatenated pre-watermark MP4 must stay clean');

      await fs.copyFile(joined, cleanBackup);
      const wmOpts = {
        mp4Path: joined,
        cleanSourcePath: cleanBackup,
        watermark: {
          enabled: true,
          text: "@math's stuff by Prem sir",
          opacity: 0.55,
          floating: true,
          startCorner: 'bottom_right' as const,
        },
      };
      const pass1 = await __testing.applyCornerWatermarkToFinalMp4({ ...wmOpts, bypassCache: true });
      assert.equal(pass1.applied, true);
      assert.equal(pass1.drawtextPasses, 1, 'Watermark must apply in a single drawtext pass');

      const finalScan = await analyzeWatermarkRegions(joined, 1.5, 640, 360);
      assert.ok(finalScan.bottomRightCount > 0, 'Final MP4 must show watermark in bottom-right corner');

      // Re-export from clean backup must hit cache / never apply drawtext twice on top of an already-watermarked frame
      const pass2 = await __testing.applyCornerWatermarkToFinalMp4(wmOpts);
      assert.equal(pass2.applied, true);
      assert.equal(pass2.cached, true);
      assert.equal(pass2.drawtextPasses, 0, 'Re-export from clean source must reuse cache instead of double-watermarking');
      const reexportScan = await analyzeWatermarkRegions(joined, 1.5, 640, 360);
      assert.equal(reexportScan.bottomRightCount, finalScan.bottomRightCount);
      assert.equal(reexportScan.maxContrast, finalScan.maxContrast);

      // Verify server.ts executes applyCornerWatermarkToFinalMp4 in finalizeJoinedChapterVideo (not executeSingleChapter)
      const serverSrc = await fs.readFile(path.join(process.cwd(), 'server.ts'), 'utf8');
      const singleChBody = serverSrc.split('async function executeSingleChapter')[1]?.split('async function finalizeJoinedChapterVideo')[0] || '';
      assert.equal(singleChBody.includes('applyCornerWatermarkToFinalMp4'), false, 'executeSingleChapter must never watermark chapters');
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  await test("v8 Watermark Test 4: '@math\\'s stuff by Prem sir' succeeds on dark & white backgrounds with ffprobe ok, maxContrast > 0, and bottom-right corner pixels at 5s", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mm-wm-bg-'));
    try {
      for (const bg of [
        { name: 'dark', color: '0x0F172A' },
        { name: 'white', color: '0xFFFFFF' },
      ]) {
        const vidPath = path.join(tmpDir, `${bg.name}.mp4`);
        await execFileAsync('ffmpeg', [
          '-y', '-f', 'lavfi', '-i', `color=c=${bg.color}:s=640x360:r=10:d=6.2`,
          '-c:v', 'libx264', '-pix_fmt', 'yuv420p', vidPath,
        ]);
        const res = await __testing.applyCornerWatermarkToFinalMp4({
          mp4Path: vidPath,
          watermark: {
            enabled: true,
            text: "@math's stuff by Prem sir",
            opacity: 0.55,
            floating: true,
            startCorner: 'bottom_right',
          },
        });
        assert.equal(res.applied, true);
        const dims = await __testing.probeVideoDimensions(vidPath);
        const dur = await __testing.probeMediaDurationSec(vidPath);
        assert.ok(dims && dims.width === 640 && dims.height === 360, `${bg.name}: ffprobe dimensions failed`);
        assert.ok(dur >= 5.5, `${bg.name}: ffprobe duration failed (${dur})`);

        const scan5 = await analyzeWatermarkRegions(vidPath, 5.0, 640, 360);
        assert.ok(scan5.maxContrast > 0, `${bg.name}: expected maxContrast > 0 at 5s, got ${scan5.maxContrast}`);
        assert.ok(scan5.bottomRightCount > 0, `${bg.name}: expected pixels in bottom-right corner at 5s`);
        assert.equal(scan5.topLeftCount, 0, `${bg.name}: expected zero pixels in top-left corner at 5s`);
        assert.equal(scan5.middleThirdCount, 0, `${bg.name}: expected zero pixels in middle third at 5s`);
        assert.equal(scan5.otherCornerCount, 0, `${bg.name}: expected zero stray pixels outside bottom-right at 5s`);
      }
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  await test('v8 Watermark Test 5: In 30s video, 26s is top-left only and 0.5s, 5s, 23.8s, 24.2s, 26s show zero pixels in the middle third', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mm-wm-30s-'));
    try {
      const vidPath = path.join(tmpDir, 'cycle30.mp4');
      await execFileAsync('ffmpeg', [
        '-y', '-f', 'lavfi', '-i', 'color=c=0x0F172A:s=640x360:r=10:d=30.5',
        '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', vidPath,
      ]);
      const res = await __testing.applyCornerWatermarkToFinalMp4({
        mp4Path: vidPath,
        watermark: {
          enabled: true,
          text: "@math's stuff by Prem sir",
          opacity: 0.55,
          floating: true,
          startCorner: 'bottom_right',
        },
      });
      assert.equal(res.applied, true);

      const scan26 = await analyzeWatermarkRegions(vidPath, 26.0, 640, 360);
      assert.ok(scan26.topLeftCount > 0, 'At 26s watermark must appear in top-left corner');
      assert.equal(scan26.bottomRightCount, 0, 'At 26s bottom-right corner must be empty');
      assert.equal(scan26.otherCornerCount, 0, 'At 26s no pixels outside top-left corner');

      for (const ts of [0.5, 5.0, 23.8, 24.2, 26.0]) {
        const s = await analyzeWatermarkRegions(vidPath, ts, 640, 360);
        assert.equal(s.middleThirdCount, 0, `At ${ts}s there must be zero pixels in the middle third`);
        if (ts < 24.0) {
          assert.ok(s.bottomRightCount > 0 && s.topLeftCount === 0, `At ${ts}s expected bottom-right only`);
        } else {
          assert.ok(s.topLeftCount > 0 && s.bottomRightCount === 0, `At ${ts}s expected top-left only`);
        }
      }
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  await test('v11 Part B: AST extractor parses multi-line voiceover blocks and ffprobe measures post-speed WAV duration', async () => {
    const sampleCode = `
from manim import *
from cdc_math_lib import *

class CompoundInterestDemo(LessonScene):
    def helper_step(self):
        with self.voiceover(text="Helper narration for step one.") as tr:
            self.wait(tr.duration)

    def construct(self):
        if self._want(0):
            with self.voiceover(text=(
                "Welcome to compound interest. "
                "Watch the growth curve carefully."
            )) as tr:
                self.wait(tr.duration)
        if self._want(1):
            self.helper_step()
`;
    const extracted = await extractEmbeddedNarrationFromCode(sampleCode, [], 'CompoundInterestDemo');
    assert.equal(extracted.astValid, true);
    assert.deepEqual(extracted.byBlock?.['0'], [
      'Welcome to compound interest. Watch the growth curve carefully.',
    ]);
    assert.deepEqual(extracted.byBlock?.['1'], ['Helper narration for step one.']);
    assert.equal(
      normalizeVoiceoverLookupKey('  Welcome   to\n  compound   interest. '),
      'Welcome to compound interest.'
    );

    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mm-v11-ffprobe-'));
    try {
      const wavPath = path.join(tmpDir, 'base4s.wav');
      await execFileAsync('ffmpeg', [
        '-y',
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=520:sample_rate=24000:duration=4.0',
        '-ac',
        '1',
        '-c:a',
        'pcm_s16le',
        wavPath,
      ]);
      const baseWav = await fs.readFile(wavPath);
      const sped15 = await __testing.probeWavBufferDurationWithFfprobe(await applyTempoToWavBuffer(baseWav, 1.5));
      assert.ok(sped15 >= 2.5 && sped15 <= 2.85, `Expected post-1.5x WAV ffprobe ~2.67s, got ${sped15}`);
      const natural10 = await __testing.probeWavBufferDurationWithFfprobe(baseWav);
      assert.ok(natural10 >= 3.9 && natural10 <= 4.1, `Expected 1.0x WAV ffprobe ~4.0s, got ${natural10}`);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  await test('v11 Part C: post-render sync runs exact none / retime / pad safety net without cutting voice', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mm-v11-partc-'));
    try {
      const makeClip = async (name: string, sec: number) => {
        const out = path.join(tmpDir, name);
        await execFileAsync('ffmpeg', [
          '-y',
          '-f',
          'lavfi',
          '-i',
          `color=c=0x1E293B:s=320x180:r=24:d=${sec.toFixed(3)}`,
          '-c:v',
          'libx264',
          '-pix_fmt',
          'yuv420p',
          out,
        ]);
        return out;
      };
      const makeWav = async (name: string, sec: number) => {
        const out = path.join(tmpDir, name);
        await execFileAsync('ffmpeg', [
          '-y',
          '-f',
          'lavfi',
          '-i',
          `sine=frequency=440:sample_rate=24000:duration=${sec.toFixed(3)}`,
          '-ac',
          '1',
          '-c:a',
          'pcm_s16le',
          out,
        ]);
        return out;
      };

      // Case 1: |V - A| <= 0.25 -> action=none
      const logsNone: string[] = [];
      const vNone = await makeClip('v_none.mp4', 2.0);
      const aNone = await makeWav('a_none.wav', 2.12);
      const oNone = path.join(tmpDir, 'o_none.mp4');
      await __testing.syncSingleClipWithAudio({
        videoPath: vNone,
        audioPath: aNone,
        outPath: oNone,
        leadInSec: 0,
        tailSilenceSec: 0,
        maxVisualSlowFactor: 4.0,
        minVoiceTempo: 1.0,
        maxVoiceTempo: 1.0,
        exactPartCSync: true,
        outputFormat: 'mp4',
        label: 'PartC-None',
        onLog: (l) => logsNone.push(l),
      });
      assert.ok(logsNone.some((l) => /SYNC video=2\.0\d{1,2} audio=2\.1\d{1,2} action=none/.test(l)), logsNone.join('\n'));

      // Case 2: |V - A| > 0.25 and 0.6 <= A/V <= 1.6 -> action=retime
      const logsRetime: string[] = [];
      const vRetime = await makeClip('v_retime.mp4', 3.0);
      const aRetime = await makeWav('a_retime.wav', 2.2);
      const oRetime = path.join(tmpDir, 'o_retime.mp4');
      await __testing.syncSingleClipWithAudio({
        videoPath: vRetime,
        audioPath: aRetime,
        outPath: oRetime,
        leadInSec: 0,
        tailSilenceSec: 0,
        maxVisualSlowFactor: 4.0,
        minVoiceTempo: 1.0,
        maxVoiceTempo: 1.0,
        exactPartCSync: true,
        outputFormat: 'mp4',
        label: 'PartC-Retime',
        onLog: (l) => logsRetime.push(l),
      });
      assert.ok(logsRetime.some((l) => /SYNC video=3\.0\d{1,2} audio=2\.2\d{1,2} action=retime/.test(l)), logsRetime.join('\n'));
      const rVidDur = await __testing.probeStreamDurationSec(oRetime, 'v:0');
      const rAudDur = await __testing.probeStreamDurationSec(oRetime, 'a:0');
      assert.ok(Math.abs(rVidDur - 2.2) <= 0.15, `Retimed video should match 2.2s audio, got ${rVidDur}`);
      assert.ok(rAudDur >= 2.15, `Voiceover audio must never be cut, got ${rAudDur}`);

      // Case 3: A/V > 1.6 -> action=pad (tpad video, voice never cut)
      const logsPad: string[] = [];
      const vPad = await makeClip('v_pad.mp4', 1.2);
      const aPad = await makeWav('a_pad.wav', 3.0);
      const oPad = path.join(tmpDir, 'o_pad.mp4');
      await __testing.syncSingleClipWithAudio({
        videoPath: vPad,
        audioPath: aPad,
        outPath: oPad,
        leadInSec: 0,
        tailSilenceSec: 0,
        maxVisualSlowFactor: 4.0,
        minVoiceTempo: 1.0,
        maxVoiceTempo: 1.0,
        exactPartCSync: true,
        outputFormat: 'mp4',
        label: 'PartC-Pad',
        onLog: (l) => logsPad.push(l),
      });
      assert.ok(logsPad.some((l) => /SYNC video=1\.2\d{1,2} audio=3\.0\d{1,2} action=pad/.test(l)), logsPad.join('\n'));
      const pVidDur = await __testing.probeStreamDurationSec(oPad, 'v:0');
      const pAudDur = await __testing.probeStreamDurationSec(oPad, 'a:0');
      assert.ok(pVidDur >= 2.95, `Padded video should reach >= 2.95s, got ${pVidDur}`);
      assert.ok(pAudDur >= 2.95, `Full 3.0s audio must remain intact, got ${pAudDur}`);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  await test('v11 Part D: scripts with self.voiceover skip pacing hook and fastPreview halving', async () => {
    const voScript = `from manim import *
from cdc_math_lib import *
class VoLesson(LessonScene):
    def construct(self):
        with self.voiceover(text="One block test") as tr:
            self.play(FadeIn(Text("Hello")), run_time=1.0)
            self.wait(max(0.0, tr.duration - self._block_elapsed()))
`;
    const plainScript = `from manim import *
class PlainLesson(Scene):
    def construct(self):
        self.play(Create(Circle()))
`;
    assert.equal(__testing.scriptHasVoiceoverBlocks(voScript), true);
    assert.equal(__testing.scriptHasVoiceoverBlocks(plainScript), false);

    const cdcSrc = await fs.readFile(path.join(process.cwd(), 'manim_helpers', 'cdc_math_lib.py'), 'utf8');
    assert.ok(cdcSrc.includes('_mm_voiceover_wait_internal'), 'cdc_math_lib.py must guard VoiceoverScene waits against fast_preview halving');
    assert.ok(cdcSrc.includes('_mm_current_voiceover_tracker'), 'cdc_math_lib.py must protect self.voiceover blocks from double scaling');

    const runnerSrc = await fs.readFile(path.join(process.cwd(), 'server', 'manimRunner.ts'), 'utf8');
    assert.ok(runnerSrc.includes('!hasVoiceoverBlocks'), 'manimRunner.ts must skip _mm_install_pacing_hook and fastSpeedFactor when script uses self.voiceover');
  });

  await test('Arena LLM: provider/model normalization, SSRF guard, and JSON extractor', () => {
    assert.equal(normalizeAiCodeProvider('arena'), 'arena');
    assert.equal(normalizeAiCodeProvider('gemini'), 'gemini');
    assert.equal(normalizeAiCodeProvider('auto'), 'auto');
    assert.equal(normalizeAiCodeProvider('unknown-engine'), 'auto');

    assert.equal(normalizeArenaModel('claude-sonnet-4-5'), 'claude-sonnet-4-5');
    assert.equal(normalizeArenaModel('anthropic/claude-favol-5.2:latest'), 'anthropic/claude-favol-5.2:latest');
    assert.equal(normalizeArenaModel('bad model with spaces'), DEFAULT_ARENA_MODEL);
    assert.equal(normalizeArenaModel('bad<script>'), DEFAULT_ARENA_MODEL);
    assert.ok(AI_CODE_PROVIDER_OPTIONS.some((o) => o.id === 'arena'));
    assert.ok(ARENA_MODEL_PRESETS.some((m) => m.id === DEFAULT_ARENA_MODEL));

    const prevBase = process.env.ARENA_API_BASE_URL;
    try {
      process.env.ARENA_API_BASE_URL = 'http://169.254.169.254/latest/meta-data';
      assert.equal(resolveArenaBaseUrl(), 'https://api.arena.ai/v1');
      process.env.ARENA_API_BASE_URL = 'http://example.com/v1';
      assert.equal(resolveArenaBaseUrl(), 'https://api.arena.ai/v1');
      process.env.ARENA_API_BASE_URL = 'http://127.0.0.1:4555/v1/';
      assert.equal(resolveArenaBaseUrl(), 'http://127.0.0.1:4555/v1');
    } finally {
      if (prevBase === undefined) delete process.env.ARENA_API_BASE_URL;
      else process.env.ARENA_API_BASE_URL = prevBase;
    }

    assert.equal(
      extractArenaJsonPayload('Here is the JSON:\n```json\n{"ok":true,"n":2}\n```'),
      '{"ok":true,"n":2}'
    );
    assert.equal(
      extractArenaJsonPayload('Preface text {"summary":"done","patches":[]} trailing note'),
      '{"summary":"done","patches":[]}'
    );
  });

  await test('Arena LLM: models fetch, response_format fallback, Vibe Coding, and Gemini->Arena auto failover', async () => {
    const prevKey = process.env.ARENA_API_KEY;
    const prevBase = process.env.ARENA_API_BASE_URL;
    const prevGemini = process.env.GEMINI_API_KEY;
    const seenAuthHeaders: string[] = [];
    const seenModels: string[] = [];
    let chatCalls = 0;

    const server = http.createServer(async (req, res) => {
      const auth = String(req.headers.authorization || '');
      seenAuthHeaders.push(auth);
      if (req.url === '/v1/models' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            data: [
              { id: 'claude-favol-5.2', name: 'Claude Favol 5.2', owned_by: 'Anthropic' },
              { id: 'coding-router-preview', name: 'Arena Coding Router', owned_by: 'Router' },
            ],
          })
        );
        return;
      }
      if (req.url === '/v1/chat/completions' && req.method === 'POST') {
        const chunks: Buffer[] = [];
        for await (const ch of req) chunks.push(Buffer.from(ch));
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
          model?: string;
          messages?: Array<{ role?: string; content?: unknown }>;
          response_format?: { type?: string };
        };
        seenModels.push(String(body.model || ''));
        chatCalls++;

        // Simulate a model rejecting response_format=json_object on first try
        if (chatCalls === 1 && body.response_format?.type === 'json_object') {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: { message: 'response_format json_object unsupported for this model' } }));
          return;
        }

        const allMsgText = (body.messages || [])
          .map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content || '')))
          .join('\n');
        const isPatchRequest = /SURGICAL line-range edit|Return patch JSON|patches:/i.test(allMsgText);

        const replyObj = isPatchRequest
          ? {
              sceneClassName: 'VibeTestScene',
              summary: 'Updated circle color to GOLD via Arena.',
              patches: [{ startLine: 5, endLine: 5, replacement: '        c = Circle(color=GOLD)' }],
            }
          : {
              needsClarification: false,
              topicIdentified: 'Quadratic Equations',
              grade: 'Class 10',
              subject: 'Compulsory Mathematics',
              learningObjective: 'Solve x^2 = 9 visually.',
              mathematicalObjects: ['MathTex'],
              scenePlan: [{ sceneNumber: 1, title: 'Setup', objective: 'Show equation', durationHintSec: 12 }],
              sceneClassName: 'QuadraticAutoScene',
              suggestedFilename: 'quadratic_auto',
              voiceoverScript: 'Let us solve x squared equals nine.',
              pythonCode: [
                'from manim import *',
                'from cdc_math_lib import *',
                'class QuadraticAutoScene(LessonScene):',
                '    def construct(self):',
                '        t = MathTex("x^2 = 9")',
                '        self.play(Write(t))',
                '        self.wait(1.0)',
              ].join('\n'),
            };

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            model: body.model || 'claude-favol-5.2',
            choices: [{ message: { content: '```json\n' + JSON.stringify(replyObj) + '\n```' } }],
            usage: { total_tokens: 123 },
          })
        );
        return;
      }
      res.writeHead(404);
      res.end();
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const addr = server.address();
      assert.ok(addr && typeof addr === 'object');
      process.env.ARENA_API_KEY = 'test-arena-secret';
      process.env.ARENA_API_BASE_URL = `http://127.0.0.1:${addr.port}/v1`;
      delete process.env.GEMINI_API_KEY;
      __arenaTesting.clearModelsCache();

      const fetched = await fetchArenaModels({ force: true });
      assert.equal(fetched.configured, true);
      assert.ok(fetched.models.some((m) => m.id === 'claude-favol-5.2'));

      // Direct generateWithArena call with responseSchema should recover from 400 response_format rejection
      const direct = await generateWithArena({
        contents: 'Return patch JSON',
        model: 'claude-favol-5.2',
        responseSchema: { type: 'object' },
      });
      assert.equal(direct.providerUsed, 'arena');
      assert.equal(direct.modelUsed, 'claude-favol-5.2');
      assert.equal(chatCalls, 2);

      // Vibe coding directly routed to Arena
      const baseCode = [
        'from manim import *',
        'from cdc_math_lib import *',
        'class VibeTestScene(LessonScene):',
        '    def construct(self):',
        '        c = Circle(color=BLUE)',
        '        self.play(Create(c))',
      ].join('\n');

      const vibeRes = await vibeEditManimCode({
        code: baseCode,
        instruction: 'Change circle color to GOLD',
        aiProvider: 'arena',
        arenaModel: 'claude-favol-5.2',
      });
      assert.equal(vibeRes.providerUsed, 'arena');
      assert.equal(vibeRes.modelUsed, 'claude-favol-5.2');
      assert.ok(vibeRes.patchedCode.includes('Circle(color=GOLD)'));

      // Auto mode fails over to Arena when Gemini client is unavailable
      const autoRes = await runWithAiRouting({ aiProvider: 'auto', arenaModel: 'claude-favol-5.2' }, () =>
        generateManimFromPrompt({
          prompt: 'Solve x squared equals nine cleanly',
          classLevel: 'Class 10',
          subject: 'Compulsory Mathematics',
          durationSec: 12,
          language: 'English',
          complexity: 'Simple educational',
          orientation: '16:9',
          backgroundColor: 'white',
        })
      );
      assert.equal(autoRes.sceneClassName, 'QuadraticAutoScene');
      assert.ok(autoRes.pythonCode.includes('MathTex("x^2 = 9")'));
      assert.ok(seenAuthHeaders.every((h) => h === 'Bearer test-arena-secret'));
    } finally {
      __arenaTesting.clearModelsCache();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      if (prevKey === undefined) delete process.env.ARENA_API_KEY;
      else process.env.ARENA_API_KEY = prevKey;
      if (prevBase === undefined) delete process.env.ARENA_API_BASE_URL;
      else process.env.ARENA_API_BASE_URL = prevBase;
      if (prevGemini === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = prevGemini;
    }
  });

  // ---- v13 Camtasia-Style Video Editor Acceptance Tests (1-9) ----
  await test('v13 Editor Tests 1-6 & 8: 7-stage timing, drag+trim FFmpeg export (zero Manim), split, fit, ripple+undo, persistence, watermark/captions', async () => {
    await ensureStorageDirectories();
    const projId = `selftest_v13_${Date.now().toString(36)}`;
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mm_v13_test_'));
    const mediaMainFile = `${projId}.mp4`;
    const mediaMainPath = path.join(MEDIA_DIR, mediaMainFile);
    const createdFilesToClean: string[] = [mediaMainPath];

    try {
      // Synthesize a 14.0s 7-stage MP4 (7 x 2.0s) and 7 distinct WAV sentence buffers cleanly with FFmpeg
      await execFileAsync('ffmpeg', [
        '-y',
        '-f', 'lavfi',
        '-i', 'color=c=white:s=320x180:r=15:d=14.0',
        '-f', 'lavfi',
        '-i', 'anullsrc=r=24000:cl=mono:d=14.0',
        '-c:v', 'libx264',
        '-pix_fmt', 'yuv420p',
        '-c:a', 'aac',
        '-shortest',
        mediaMainPath,
      ]);

      const toneWavPath = path.join(tmpDir, 'sent_tone.wav');
      await execFileAsync('ffmpeg', [
        '-y',
        '-f', 'lavfi',
        '-i', 'sine=frequency=520:sample_rate=24000:duration=1.2',
        '-ac', '1',
        '-c:a', 'pcm_s16le',
        toneWavPath,
      ]);
      const toneWavBuf = await fs.readFile(toneWavPath);
      const exactToneDur = await probeMediaDurationSec(toneWavPath);

      const stageNames = ['Question', 'Given', 'Concept', 'Step1', 'Step2', 'Verify', 'Summary'];
      const sceneSegments = stageNames.map((label, idx) => ({
        index: idx,
        label,
        lineStart: idx * 5 + 1,
        lineEnd: idx * 5 + 5,
        estimatedDurationSec: 2.0,
        actualStartSec: idx * 2.0,
        actualEndSec: (idx + 1) * 2.0,
        codeExcerpt: `def stage_${idx}(self): pass`,
        narration: `Stage ${idx + 1} explains ${label}.`,
        speed: 1.0,
      }));
      const segmentTimeline = stageNames.map((_l, idx) => ({
        index: idx,
        startSec: idx * 2.0,
        endSec: (idx + 1) * 2.0,
        durationSec: 2.0,
      }));
      const sentenceWavsByBlock = stageNames.map((label, idx) => ({
        blockIndex: idx,
        sentences: [
          {
            sentenceIndex: 0,
            text: `Stage ${idx + 1} explains ${label}.`,
            spokenText: `Stage ${idx + 1} explains ${label}.`,
            wavBuffer: toneWavBuf,
            voiceName: 'rohan_male',
            voiceLanguage: 'English' as const,
            voiceSpeed: 1.0,
          },
        ],
      }));
      const sceneMarks = stageNames.map((label, idx) => ({
        k: idx + 1,
        timeSec: idx * 2.0,
        label: `Mark ${idx + 1} (${label})`,
        blockIndex: idx,
      }));

      // Test 1: buildEditorAssetsAndStateForProject creates timing.json, 7 T1 stages, waveforms, thumbs, locked markers, T5 off by default
      const built = await buildEditorAssetsAndStateForProject({
        projectId: projId,
        mainMp4Path: mediaMainPath,
        orientation: '16:9',
        fps: 15,
        segmentTimeline,
        sceneSegments,
        sceneMarks,
        sentenceWavsByBlock,
        voiceName: 'rohan_male',
        voiceLanguage: 'English',
        voiceSpeed: 1.0,
      });

      assert.equal(built.timing.stages.length, 7);
      assert.equal(built.timing.voiceBlocks.length, 7);
      assert.equal(built.editor.markers.length, 7);
      assert.ok(built.editor.markers.every((m) => m.kind === 'scene_mark' && m.locked));
      const t5Track = built.editor.tracks.find((t) => t.id === 'T5');
      assert.equal(t5Track?.visible, false);
      assert.equal(t5Track?.muted, true);
      assert.equal(built.editor.settings.captionsEnabled, false);

      for (const vb of built.timing.voiceBlocks) {
        const assetPath = resolveProjectAssetFile(projId, vb.file);
        const probed = await probeMediaDurationSec(assetPath);
        assert.ok(Math.abs(vb.durationSec - probed) < 0.05, `duration mismatch: ${vb.durationSec} vs ${probed}`);
        assert.ok(Math.abs(vb.durationSec - exactToneDur) < 0.05);
        assert.ok(vb.waveformPeaks.length >= 20);
      }
      for (const st of built.timing.stages) {
        assert.ok(st.thumbnailUrls.length >= 1, `missing thumbnails for stage ${st.index}`);
      }

      // Persist project in store (Test 6 setup)
      await saveProject({
        id: projId,
        title: 'Selftest V13 Lesson',
        mode: 'text',
        sceneClassName: 'SelftestScene',
        pythonCode: 'from manim import *\nclass SelftestScene(Scene):\n    def construct(self): pass\n',
        videoUrl: `/api/media/${mediaMainFile}`,
        filename: 'selftest.mp4',
        orientation: '16:9',
        resolution: '360p',
        hasVoiceover: true,
        sceneSegments,
        timingUrl: built.timingUrl,
        editor: built.editor,
        createdAt: new Date().toISOString(),
      });

      // Test 3: Split-stage on T1 scene-0 cleanly produces continuous [in..split] + [split..out]
      const splitState = splitEditorClipAtTime(built.editor, 'scene-0', 1.0);
      const splitParts = splitState.clips.filter((c) => c.kind === 'scene' && c.blockIndex === 0);
      assert.equal(splitParts.length, 2);
      assert.ok(Math.abs(splitParts[0].outSec - splitParts[1].inSec) < 0.02);

      // Test 4: Fit scene to voice (both hold & speed)
      const longerVoiceClip = built.editor.clips.find((c) => c.id === 'voice-1-0')!;
      const extendedVoiceState: EditorState = {
        ...built.editor,
        clips: built.editor.clips.map((c) =>
          c.id === longerVoiceClip.id ? { ...c, startSec: 2.0, speed: 0.4, outSec: c.mediaDurationSec } : c
        ),
      };
      const fittedHold = fitSceneClipToVoiceState(extendedVoiceState, 'scene-1', 'hold');
      const v1End = 2.0 + getClipTimelineDuration(fittedHold.editor.clips.find((c) => c.id === longerVoiceClip.id)!);
      const s1Held = fittedHold.editor.clips.find((c) => c.id === 'scene-1')!;
      assert.ok(Math.abs((s1Held.startSec + getClipTimelineDuration(s1Held)) - v1End) < 0.1);

      const fittedSpeed = fitSceneClipToVoiceState(extendedVoiceState, 'scene-1', 'speed');
      const s1Sped = fittedSpeed.editor.clips.find((c) => c.id === 'scene-1')!;
      assert.ok(Math.abs((s1Sped.startSec + getClipTimelineDuration(s1Sped)) - v1End) < 0.1);

      // Test 5: Ripple delete + Undo restore
      const beforeRipple = cloneEditorState(built.editor);
      const afterRipple = deleteClipsFromState(beforeRipple, new Set(['scene-0']), true);
      const scene1AfterRipple = afterRipple.clips.find((c) => c.id === 'scene-1')!;
      assert.ok(scene1AfterRipple.startSec < 0.2, `expected scene-1 shifted to ~0, got ${scene1AfterRipple.startSec}`);
      const restored = cloneEditorState(beforeRipple);
      assert.ok(Math.abs(restored.clips.find((c) => c.id === 'scene-1')!.startSec - 2.0) < 0.05);

      // Test 2 & Test 8: Keep only 1 scene trimmed to 3.5s (wait: trim scene-0 to 1.5s + scene-1 trimmed -0.5s)
      // Specifically: use scene-0 (2.0s -> trimmed outSec 1.5s) and shift voice-0-0 to startSec = 1.5s (drag +1.5s),
      // add a T2 annotation and verify 540p preview has NO watermark while Export applies watermark.
      const prevEditedClips: EditorClip[] = [
        { ...built.editor.clips.find((c) => c.id === 'scene-0')!, startSec: 0, inSec: 0, outSec: 1.5 },
        { ...built.editor.clips.find((c) => c.id === 'scene-1')!, startSec: 1.5, inSec: 0, outSec: 1.5 },
        { ...built.editor.clips.find((c) => c.id === 'voice-0-0')!, startSec: 1.5 },
        {
          id: 'ann-test-1',
          track: 'T2',
          kind: 'annotation',
          label: 'Pythagoras',
          mediaDurationSec: 2.0,
          inSec: 0,
          outSec: 2.0,
          startSec: 0.3,
          speed: 1.0,
          holdSec: 0,
          gain: 1.0,
          fadeIn: 0,
          fadeOut: 0,
          locked: false,
          muted: false,
          annotation: {
            kind: 'text',
            text: 'a^2 + b^2 = c^2',
            xPct: 50,
            yPct: 20,
            wPct: 35,
            hPct: 14,
            fontSize: 30,
            color: '#0F172A',
            fillColor: '#FEF3C7',
            fillOpacity: 0.9,
            fontFamily: 'serif',
          },
        },
      ];
      const editedState: EditorState = {
        ...built.editor,
        clips: prevEditedClips,
        markers: [
          ...built.editor.markers,
          { id: 'user-m-1', timeSec: 1.5, label: 'Cue Voice', kind: 'teacher', locked: false },
        ],
        settings: { ...DEFAULT_EDITOR_SETTINGS, snapGridSec: 0.25 },
      };

      // Test 6: Persistence round-trip via projectStore
      await updateProjectEditor(projId, editedState);
      const reloaded = await getProject(projId);
      assert.ok(reloaded?.editor);
      assert.equal(reloaded!.editor!.clips.length, 4);
      assert.equal(reloaded!.editor!.settings.snapGridSec, 0.25);
      assert.ok(reloaded!.editor!.markers.some((m) => m.id === 'user-m-1'));

      // Preview render (Test 8: NO watermark on preview)
      const prevRes = await renderEditorComposition({
        projectId: projId,
        resolution: '540p',
        isPreview: true,
      });
      createdFilesToClean.push(prevRes.outPath);
      assert.equal(prevRes.watermarkApplied, false);
      assert.ok(prevRes.durationSec >= 2.5 && prevRes.durationSec <= 3.6, `unexpected preview dur: ${prevRes.durationSec}`);

      // Export render (Test 2 + Test 8: watermark applied only on final export, zero Manim called)
      const expRes = await renderEditorComposition({
        projectId: projId,
        resolution: '720p',
        isPreview: false,
        watermark: { enabled: true, text: "@math's stuff by Prem sir", startCorner: 'bottom_right' },
      });
      createdFilesToClean.push(expRes.outPath);
      assert.equal(expRes.watermarkApplied, true);
      assert.ok(expRes.durationSec >= 2.8 && expRes.durationSec <= 3.5, `unexpected export dur: ${expRes.durationSec}`);

      // Extract raw PCM from exported MP4 and verify energy is quiet in [0..1.2s] and loud in [1.6..2.5s]
      const rawPcmPath = path.join(tmpDir, 'export_audio.s16le');
      await execFileAsync('ffmpeg', [
        '-y',
        '-i', expRes.outPath,
        '-f', 's16le',
        '-acodec', 'pcm_s16le',
        '-ac', '1',
        '-ar', '16000',
        rawPcmPath,
      ]);
      const pcm = await fs.readFile(rawPcmPath);
      const rmsWindow = (startSec: number, endSec: number) => {
        const sIdx = Math.max(0, Math.floor(startSec * 16000));
        const eIdx = Math.min(Math.floor(pcm.length / 2), Math.floor(endSec * 16000));
        let sum = 0;
        let cnt = 0;
        for (let i = sIdx; i < eIdx; i++) {
          const sample = pcm.readInt16LE(i * 2) / 32768;
          sum += sample * sample;
          cnt++;
        }
        return cnt > 0 ? Math.sqrt(sum / cnt) : 0;
      };
      const earlyRms = rmsWindow(0.1, 1.2);
      const shiftedVoiceRms = rmsWindow(1.65, 2.45);
      assert.ok(earlyRms < 0.005, `expected quiet start before +1.5s voice drag, got RMS=${earlyRms}`);
      assert.ok(
        shiftedVoiceRms > 0.04 && shiftedVoiceRms > earlyRms * 10,
        `expected voice sine wave at +1.65s after +1.5s drag, got RMS=${shiftedVoiceRms} (early=${earlyRms})`
      );

      // Verify autoAlignVoiceClipsState works on unordered voice clips
      const unaligned = autoAlignVoiceClipsState({
        ...built.editor,
        clips: built.editor.clips.map((c) => (c.id === 'voice-0-0' ? { ...c, startSec: 8.5 } : c)),
      });
      assert.ok(unaligned.clips.find((c) => c.id === 'voice-0-0')!.startSec < 0.2);
    } finally {
      for (const f of createdFilesToClean) {
        await fs.rm(f, { force: true }).catch(() => {});
      }
      await deleteProject(projId).catch(() => {});
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  await test('v13 Editor Test 7: 220-clip timeline operations stay fast (< 16ms frame budget)', () => {
    const manyClips: EditorClip[] = Array.from({ length: 220 }, (_, i) => ({
      id: `perf-c-${i}`,
      track: i % 2 === 0 ? 'T1' : 'T3',
      kind: i % 2 === 0 ? 'scene' : 'voice',
      label: `Clip ${i}`,
      mediaDurationSec: 2.0,
      inSec: 0,
      outSec: 2.0,
      startSec: i * 1.5,
      speed: 1.0,
      holdSec: 0,
      gain: 1.0,
      fadeIn: 0,
      fadeOut: 0,
      locked: false,
      muted: false,
      waveformPeaks: Array.from({ length: 40 }, () => 0.5),
    }));
    const bigState = {
      version: 13,
      projectId: 'perf-proj',
      tracks: createDefaultEditorTracks(),
      clips: manyClips,
      markers: [],
      settings: { ...DEFAULT_EDITOR_SETTINGS },
      updatedAt: new Date().toISOString(),
    };

    const t0 = performance.now();
    const sanitized = sanitizeEditorState(bigState, 'perf-proj');
    assert.equal(sanitized.version, EDITOR_VERSION);
    const warnings = computeSyncWarnings(sanitized.clips, sanitized.markers, sanitized.settings.syncWarnThresholdSec);
    const visWindow = sanitized.clips.filter((c) => {
      const s = c.startSec;
      const e = s + getClipTimelineDuration(c);
      return e >= 40 && s <= 65;
    });
    const snapped = snapTimelineTime({
      rawSec: 45.02,
      state: sanitized,
      playheadSec: 45.0,
      zoomPxPerSec: 36,
    });
    const elapsedMs = performance.now() - t0;

    assert.equal(sanitized.clips.length, 220);
    assert.ok(Array.isArray(warnings));
    assert.ok(visWindow.length > 0 && visWindow.length < 40);
    assert.equal(snapped.snappedSec, 45.0);
    assert.ok(elapsedMs < 15, `220-clip batch exceeded 15ms frame budget: ${elapsedMs.toFixed(2)}ms`);
  });

  await test('v13 Editor Test 9: strict path confinement and zero secret leakage', () => {
    assert.throws(() => resolveProjectAssetFile('..', 'x.mp4'));
    assert.throws(() => resolveProjectAssetFile('proj/escape', 'x.mp4'));
    assert.throws(() => resolveProjectAssetFile('valid_proj', '../secret.txt'));
    assert.throws(() => resolveProjectAssetFile('valid_proj', 'payload.sh'));
    assert.throws(() => resolveMusicFilePath('../../etc/passwd'));
    assert.throws(() => resolveMusicFilePath('bad.exe'));

    const cleanSample = sanitizeEditorState(
      {
        version: 13,
        projectId: 'safe_proj',
        tracks: createDefaultEditorTracks(),
        clips: [],
        markers: [],
        settings: { ...DEFAULT_EDITOR_SETTINGS },
        updatedAt: new Date().toISOString(),
      },
      'safe_proj'
    );
    const serialized = JSON.stringify(cleanSample);
    assert.ok(!/GEMINI_API_KEY|ARENA_API_KEY|Bearer\s+/i.test(serialized));
    assert.equal(cleanSample.version, 14);
  });

  // ---- v14 Acceptance Tests (1–12 + 3B + Python timing/catch-up) ----
  await test('v14 Test 1, 6, 7, 8, 9, 10 & 3B: edge split error, mark split, 6-sentence auto-align, overlap trunc, free drag, ripple+undo, v13 migration', () => {
    const baseState: EditorState = {
      version: 14,
      editorVersion: 14,
      projectId: 'v14-logic',
      tracks: createDefaultEditorTracks(),
      clips: [
        {
          id: 'sc-0',
          track: 'T1',
          kind: 'scene',
          label: 'Block 1 Scene',
          mediaDurationSec: 12.0,
          inSec: 0,
          outSec: 12.0,
          startSec: 0,
          speed: 1.0,
          holdSec: 0,
          gain: 1.0,
          fadeIn: 0,
          fadeOut: 0,
          locked: false,
          muted: false,
          blockIndex: 0,
        },
        {
          id: 'sc-1',
          track: 'T1',
          kind: 'scene',
          label: 'Block 2 Scene',
          mediaDurationSec: 6.0,
          inSec: 0,
          outSec: 6.0,
          startSec: 12.0,
          speed: 1.0,
          holdSec: 0,
          gain: 1.0,
          fadeIn: 0,
          fadeOut: 0,
          locked: false,
          muted: false,
          blockIndex: 1,
        },
        ...Array.from({ length: 6 }, (_, sIdx): EditorClip => ({
          id: `v-0-${sIdx}`,
          track: 'T3',
          kind: 'voice',
          label: `S${sIdx + 1}`,
          mediaDurationSec: 1.4,
          inSec: 0,
          outSec: 1.4,
          startSec: sIdx * 1.9 + 1.2, // intentionally drifted
          speed: 1.0,
          holdSec: 0,
          gain: 1.0,
          fadeIn: 0,
          fadeOut: 0,
          locked: false,
          muted: false,
          blockIndex: 0,
          sentenceIndex: sIdx,
          text: `Sentence ${sIdx + 1} explanation`,
        })),
        {
          id: 'mus-1',
          track: 'T4',
          kind: 'music',
          label: 'BG Loop',
          mediaDurationSec: 20,
          inSec: 0,
          outSec: 20,
          startSec: 0,
          speed: 1.0,
          holdSec: 0,
          gain: 0.4,
          fadeIn: 0,
          fadeOut: 0,
          locked: false,
          muted: false,
        },
      ],
      markers: Array.from({ length: 6 }, (_, sIdx) => ({
        id: `sm-0-${sIdx}`,
        timeSec: sIdx * 2.0,
        label: `Step ${sIdx + 1}`,
        kind: 'scene_mark' as const,
        locked: true,
        blockIndex: 0,
        markNumber: sIdx + 1,
        sentenceIndex: sIdx,
      })),
      settings: { ...DEFAULT_EDITOR_SETTINGS, captionsEnabled: false, linkVoiceToScene: false },
      updatedAt: new Date().toISOString(),
    };

    // Test 1: Split within 0.05s of edge returns friendly message cleanly
    const edgeClient = splitClipClient(baseState, 'sc-0', 0.05);
    assert.ok(edgeClient.error && /inside the clip/i.test(edgeClient.error));
    assert.throws(() => splitEditorClipAtTime(baseState, 'sc-0', 0.05), /inside the clip/i);

    // Split at nearest mark (Shift+S)
    const markSplitServer = splitEditorClipAtMark(baseState, 'sc-0', 4.1);
    assert.equal(markSplitServer.splitAtSec, 4.0);
    const markSplitClient = splitClipAtMarkClient(baseState, 'sc-0', 4.1);
    assert.ok('editor' in markSplitClient && markSplitClient.splitAtSec === 4.0);

    // Test 6 & 7: Auto-align 6-sentence block with real marks -> all <= 0.35s, and idempotent!
    const alignedOnce = autoAlignVoiceClipsState(baseState);
    const alignedTwice = autoAlignVoiceClipsState(alignedOnce);
    for (let i = 0; i < 6; i++) {
      const c1 = alignedOnce.clips.find((c) => c.id === `v-0-${i}`)!;
      const c2 = alignedTwice.clips.find((c) => c.id === `v-0-${i}`)!;
      assert.ok(Math.abs(c1.startSec - i * 2.0) <= 0.35, `S${i + 1} drift: ${c1.startSec} vs ${i * 2.0}`);
      assert.equal(c1.startSec, c2.startSec, `Auto-align not idempotent at S${i + 1}`);
    }
    const postAlignVoiceWarnings = computeSyncWarnings(alignedOnce.clips, alignedOnce.markers, 0.35).filter(
      (w) => w.kind === 'voice_drift'
    );
    assert.equal(postAlignVoiceWarnings.length, 0);

    // Fit to sentence (speedKeys pair)
    const fitSentRes = fitSceneSegmentToSentenceState(alignedOnce, 'sc-0', 2.2);
    const fittedScene = fitSentRes.editor.clips.find((c) => c.id === 'sc-0')!;
    assert.ok(fittedScene.speedKeys && fittedScene.speedKeys.length >= 2);

    // Test 8: Overlapping scenes -> scene_truncated warning + 1-click Fix
    const overlapped = {
      ...alignedOnce,
      clips: alignedOnce.clips.map((c) => (c.id === 'sc-1' ? { ...c, startSec: 9.5 } : c)),
    };
    const truncWarns = computeSyncWarnings(overlapped.clips, overlapped.markers, 0.35).filter(
      (w) => w.kind === 'scene_truncated'
    );
    assert.equal(truncWarns.length, 1);
    assert.ok(Math.abs(truncWarns[0].diffSec - 2.5) < 0.05);
    const fixedTrunc = fixSingleSyncWarningInState(overlapped, truncWarns[0]);
    assert.equal(
      computeSyncWarnings(fixedTrunc.clips, fixedTrunc.markers, 0.35).filter((w) => w.kind === 'scene_truncated').length,
      0
    );

    // 3B(a): Drag voice +2.3s with Link OFF -> scene unchanged
    const dragVoiceOnly = applyMovedClipsToState({
      baseState: alignedOnce,
      movedClipDeltas: new Map([['v-0-0', { startSec: 2.3, track: 'T3' }]]),
      anchorDeltaSec: 2.3,
      anchorOriginalEndSec: 1.4,
      anchorTrack: 'T3',
    });
    assert.equal(dragVoiceOnly.clips.find((c) => c.id === 'sc-0')!.startSec, 0);
    assert.equal(dragVoiceOnly.clips.find((c) => c.id === 'v-0-0')!.startSec, 2.3);

    // 3B(c): Alt+drag snap bypass lands at exact fractional 12.37s with no snap guide
    const freeSnap = snapTimelineTime({
      rawSec: 12.37,
      state: alignedOnce,
      playheadSec: 12.0,
      zoomPxPerSec: 44,
      altFree: true,
    });
    assert.equal(freeSnap.snappedSec, 12.37);
    assert.equal(freeSnap.guideSec, null);

    // 3B(f): Mixed group drag (1 scene + 3 voice clips) keeps relative offsets <= 0.01s
    const grpMoved = applyMovedClipsToState({
      baseState: alignedOnce,
      movedClipDeltas: new Map([
        ['sc-0', { startSec: 3.14, track: 'T1' }],
        ['v-0-0', { startSec: 3.14, track: 'T3' }],
        ['v-0-1', { startSec: 5.14, track: 'T3' }],
        ['v-0-2', { startSec: 7.14, track: 'T3' }],
      ]),
      anchorDeltaSec: 3.14,
      anchorOriginalEndSec: 12.0,
      anchorTrack: 'T1',
    });
    assert.ok(Math.abs(grpMoved.clips.find((c) => c.id === 'v-0-1')!.startSec - grpMoved.clips.find((c) => c.id === 'sc-0')!.startSec - 2.0) <= 0.01);

    // Test 9: Ripple-delete scene with linkVoiceToScene ON removes linked voices/markers & shifts downstream
    const linkedState: EditorState = {
      ...alignedOnce,
      settings: { ...alignedOnce.settings, linkVoiceToScene: true, captionsEnabled: false },
    };
    const beforeDel = cloneEditorState(linkedState);
    const afterDel = deleteClipsFromState(beforeDel, new Set(['sc-0']), true);
    assert.equal(afterDel.clips.filter((c) => c.blockIndex === 0).length, 0);
    assert.ok(afterDel.clips.find((c) => c.id === 'sc-1')!.startSec < 0.05);
    assert.equal(beforeDel.clips.find((c) => c.id === 'sc-1')!.startSec, 12.0); // undo snapshot untouched

    // Test 10: Old v13 project migrates to v14 without data loss + Shortcuts array has Shift+S and Z/Shift+Z
    const oldV13Raw = {
      version: 13,
      projectId: 'old-v13-id',
      tracks: createDefaultEditorTracks().filter((t) => t.id !== 'T3_B'),
      clips: baseState.clips.slice(0, 3),
      markers: baseState.markers.slice(0, 2),
      settings: { snapEnabled: true, captionsEnabled: false, zoomPxPerSec: 52 },
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    const migrated = sanitizeEditorState(oldV13Raw, 'old-v13-id');
    assert.equal(migrated.version, 14);
    assert.equal(migrated.clips.length, 3);
    assert.equal(migrated.markers.length, 2);
    assert.equal(migrated.settings.captionsEnabled, false);
    assert.equal(migrated.settings.linkVoiceToScene, false);
    assert.ok(EDITOR_SHORTCUTS.some((s) => s.keys.includes('Shift+S')));
    assert.ok(EDITOR_SHORTCUTS.some((s) => s.keys.includes('Shift+Z')));
  });

  await test('v14 Test 2, 3, 4, 5 & 11: FFmpeg 0.5x speed stretch (20s), speed ramp parity, 60 keyframed annotations, 60 audio + 70 duck windows, watermark only on export', async () => {
    await ensureStorageDirectories();
    const projId = `selftest_v14_${Date.now().toString(36)}`;
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mm_v14_ffmpeg_'));
    const mainMp4Path = path.join(MEDIA_DIR, `${projId}.mp4`);
    const createdToClean: string[] = [mainMp4Path];

    try {
      // Base 10.0s video + short 0.35s voice ping WAV
      await execFileAsync('ffmpeg', [
        '-y',
        '-f', 'lavfi',
        '-i', 'color=c=white:s=320x180:r=15:d=10.0',
        '-c:v', 'libx264',
        '-pix_fmt', 'yuv420p',
        mainMp4Path,
      ]);
      const pingWav = path.join(tmpDir, 'ping.wav');
      const padMusicWav = path.join(tmpDir, 'music_pad.wav');
      await execFileAsync('ffmpeg', [
        '-y',
        '-f', 'lavfi',
        '-i', 'sine=frequency=580:sample_rate=24000:duration=0.35',
        '-ac', '1',
        '-c:a', 'pcm_s16le',
        pingWav,
      ]);
      await execFileAsync('ffmpeg', [
        '-y',
        '-f', 'lavfi',
        '-i', 'sine=frequency=220:sample_rate=24000:duration=38.0',
        '-ac', '1',
        '-c:a', 'pcm_s16le',
        padMusicWav,
      ]);

      const assetDir = path.dirname(resolveProjectAssetFile(projId, 'dummy.mp4'));
      await fs.mkdir(assetDir, { recursive: true });
      await fs.copyFile(mainMp4Path, path.join(assetDir, 'scene_00.mp4'));
      await fs.copyFile(pingWav, path.join(assetDir, 'ping.wav'));
      await fs.copyFile(padMusicWav, path.join(assetDir, 'music_pad.wav'));

      const saveProjBase = async (editorState: EditorState) => {
        await saveProject({
          id: projId,
          title: 'V14 FFmpeg Selftest',
          mode: 'text',
          sceneClassName: 'V14Scene',
          pythonCode: 'from manim import *\nclass V14Scene(Scene):\n    def construct(self): pass\n',
          videoUrl: `/api/media/${projId}.mp4`,
          filename: 'v14_selftest.mp4',
          orientation: '16:9',
          resolution: '360p',
          hasVoiceover: true,
          editor: editorState,
          createdAt: new Date().toISOString(),
        });
      };

      // (A) Test 2: 10s scene stretched to 0.5x => ~20.0s export, preview & export parity
      const stretchState = sanitizeEditorState(
        {
          version: 14,
          projectId: projId,
          tracks: createDefaultEditorTracks(),
          clips: [
            {
              id: 's-stretch',
              track: 'T1',
              kind: 'scene',
              label: 'Stretch Scene',
              src: `/api/editor/asset/${projId}/scene_00.mp4`,
              mediaDurationSec: 10.0,
              inSec: 0,
              outSec: 10.0,
              startSec: 0,
              speed: 0.5,
              holdSec: 0,
              gain: 1,
              fadeIn: 0,
              fadeOut: 0,
              locked: false,
              muted: false,
            },
          ],
          markers: [],
          settings: { ...DEFAULT_EDITOR_SETTINGS },
          updatedAt: new Date().toISOString(),
        },
        projId
      );
      assert.ok(Math.abs(getClipTimelineDuration(stretchState.clips[0]) - 20.0) < 0.05);
      await saveProjBase(stretchState);
      const stretchExport = await renderEditorComposition({
        projectId: projId,
        resolution: '540p',
        isPreview: false,
        watermark: { enabled: true, text: "@math's stuff by Prem sir", startCorner: 'bottom_right' },
      });
      createdToClean.push(stretchExport.outPath);
      assert.equal(stretchExport.watermarkApplied, true);
      assert.ok(
        Math.abs(stretchExport.durationSec - 20.0) <= 0.25,
        `expected 20.0s export from 0.5x stretch, got ${stretchExport.durationSec}`
      );

      // (B) Test 3: Speed ramp 1.0x -> 0.5x with ease='inOut' -> export matches preview integral +-0.1s
      const rampedClip: EditorClip = {
        id: 's-ramp',
        track: 'T1',
        kind: 'scene',
        label: 'Ramp Scene',
        src: `/api/editor/asset/${projId}/scene_00.mp4`,
        mediaDurationSec: 4.0,
        inSec: 0,
        outSec: 4.0,
        startSec: 0,
        speed: 1.0,
        speedKeys: [
          { t: 0, speed: 1.0, ease: 'linear' },
          { t: 4.0, speed: 0.5, ease: 'inOut' },
        ],
        holdSec: 0,
        gain: 1,
        fadeIn: 0,
        fadeOut: 0,
        locked: false,
        muted: false,
      };
      const expectedRampDur = computeSpeedRampSegments(rampedClip).totalPlayDurSec;
      assert.ok(expectedRampDur > 5.0 && expectedRampDur < 7.0);
      assert.ok(mapClipTimelineOffsetToSourceSec(rampedClip, expectedRampDur * 0.5) > 0);
      const rampState = sanitizeEditorState(
        {
          version: 14,
          projectId: projId,
          tracks: createDefaultEditorTracks(),
          clips: [rampedClip],
          markers: [],
          settings: { ...DEFAULT_EDITOR_SETTINGS },
          updatedAt: new Date().toISOString(),
        },
        projId
      );
      await saveProjBase(rampState);
      const rampPreview = await renderEditorComposition({ projectId: projId, resolution: '540p', isPreview: true });
      createdToClean.push(rampPreview.outPath);
      assert.equal(rampPreview.watermarkApplied, false);
      assert.ok(
        Math.abs(rampPreview.durationSec - expectedRampDur) <= 0.15,
        `ramp preview (${rampPreview.durationSec}) vs integral (${expectedRampDur})`
      );

      // (C) Test 4: 60 keyframed annotations across timeline (spot-check 3 frames to verify non-white pixels)
      const annClips: EditorClip[] = Array.from({ length: 60 }, (_, idx) => {
        const start = Number((idx * 0.1).toFixed(2));
        return {
          id: `ann-60-${idx}`,
          track: 'T2',
          kind: 'annotation',
          label: `Box ${idx + 1}`,
          mediaDurationSec: 0.4,
          inSec: 0,
          outSec: 0.4,
          startSec: start,
          speed: 1.0,
          holdSec: 0,
          gain: 1.0,
          fadeIn: 0,
          fadeOut: 0,
          locked: false,
          muted: false,
          annotation: {
            kind: 'rect',
            xPct: 12 + (idx % 5) * 14,
            yPct: 18 + (idx % 3) * 20,
            wPct: 18,
            hPct: 16,
            color: '#DC2626',
            fillColor: '#EF4444',
            fillOpacity: 0.8,
            strokeWidth: 6,
            keyframes: [
              { t: 0, xPct: 12 + (idx % 5) * 14, yPct: 18 + (idx % 3) * 20, scale: 1.0, opacity: 1.0, ease: 'linear' },
              { t: 0.4, xPct: 20 + (idx % 5) * 14, yPct: 25 + (idx % 3) * 20, scale: 1.15, opacity: 0.9, ease: 'easeInOut' },
            ],
          },
        };
      });
      const evalSample = evaluateAnnotationAtTime(annClips[0], 0.2);
      assert.ok(evalSample.scale > 1.0 && evalSample.xPct > 12);

      const voice70: EditorClip[] = Array.from({ length: 70 }, (_, idx) => ({
        id: `v70-${idx}`,
        track: (idx % 2 === 0 ? 'T3' : 'T3_B') as EditorTrackId,
        kind: 'voice' as const,
        label: `W${idx + 1}`,
        src: `/api/editor/asset/${projId}/ping.wav`,
        mediaDurationSec: 0.35,
        inSec: 0,
        outSec: 0.18,
        startSec: Number((0.4 + idx * 0.5).toFixed(2)),
        speed: 1.0,
        holdSec: 0,
        gain: 0.01,
        fadeIn: 0,
        fadeOut: 0,
        locked: false,
        muted: false,
      }));

      const musicBg: EditorClip = {
        id: 'mus-duck-test',
        track: 'T4',
        kind: 'music',
        label: 'BG Duck Test',
        src: `/api/editor/asset/${projId}/music_pad.wav`,
        mediaDurationSec: 38.0,
        inSec: 0,
        outSec: 37.5,
        startSec: 0,
        speed: 1.0,
        holdSec: 0,
        gain: 1.0,
        fadeIn: 0,
        fadeOut: 0,
        locked: false,
        muted: false,
      };
      const heavyScene: EditorClip = {
        id: 'sc-heavy',
        track: 'T1',
        kind: 'scene',
        label: 'Heavy Scene',
        src: `/api/editor/asset/${projId}/scene_00.mp4`,
        mediaDurationSec: 10.0,
        inSec: 0,
        outSec: 7.0,
        startSec: 0,
        speed: 1.0,
        holdSec: 30.0,
        gain: 1,
        fadeIn: 0,
        fadeOut: 0,
        locked: false,
        muted: false,
      };
      const heavyState = sanitizeEditorState(
        {
          version: 14,
          projectId: projId,
          tracks: createDefaultEditorTracks(),
          clips: [heavyScene, ...annClips, ...voice70, musicBg],
          markers: [],
          settings: { ...DEFAULT_EDITOR_SETTINGS, autoDuckMusic: true, duckLevel: 0.15 },
          updatedAt: new Date().toISOString(),
        },
        projId
      );
      await saveProjBase(heavyState);
      const heavyExport = await renderEditorComposition({
        projectId: projId,
        resolution: '540p',
        isPreview: false,
        watermark: { enabled: true, text: "@math's stuff by Prem sir", startCorner: 'bottom_right' },
      });
      createdToClean.push(heavyExport.outPath);
      assert.equal(heavyExport.annotationsRenderedCount, 60, `Expected all 60 annotations rendered, got ${heavyExport.annotationsRenderedCount}`);
      assert.ok((heavyExport.audioInputsCount || 0) >= 71, `Expected >= 71 audio clips mixed, got ${heavyExport.audioInputsCount}`);
      assert.ok((heavyExport.duckWindowsCount || 0) >= 70, `Expected 70 duck windows applied, got ${heavyExport.duckWindowsCount}`);

      // Spot-check 3 frames from heavyExport to confirm red annotations visibly rendered
      for (const sampleT of ['0.25', '2.50', '5.50']) {
        const frameRgb = path.join(tmpDir, `frame_${sampleT}.rgb`);
        await execFileAsync('ffmpeg', ['-y', '-ss', sampleT, '-i', heavyExport.outPath, '-vframes', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', frameRgb]);
        const rgb = await fs.readFile(frameRgb);
        let redHits = 0;
        for (let p = 0; p + 2 < rgb.length; p += 3) {
          if (rgb[p] > 180 && rgb[p + 1] < 110 && rgb[p + 2] < 110) redHits++;
        }
        assert.ok(redHits > 20, `Annotation box missing in exported frame at t=${sampleT}s`);
      }

      // Extract PCM audio and verify un-ducked tail (>36.0s) is louder than the 70th ducked window (~34.9..35.08s)
      const pcmOut = path.join(tmpDir, 'heavy_audio.s16le');
      await execFileAsync('ffmpeg', ['-y', '-i', heavyExport.outPath, '-f', 's16le', '-acodec', 'pcm_s16le', '-ac', '1', '-ar', '16000', pcmOut]);
      const pcmBuf = await fs.readFile(pcmOut);
      const calcRms = (s: number, e: number) => {
        const i0 = Math.max(0, Math.floor(s * 16000));
        const i1 = Math.min(Math.floor(pcmBuf.length / 2), Math.floor(e * 16000));
        let sum = 0;
        let cnt = 0;
        for (let i = i0; i < i1; i++) {
          const val = pcmBuf.readInt16LE(i * 2) / 32768;
          sum += val * val;
          cnt++;
        }
        return cnt > 0 ? Math.sqrt(sum / cnt) : 0;
      };
      // Window 70 starts at 0.4 + 69 * 0.5 = 34.90s, duration 0.18s -> check 34.94..35.06s vs 36.2..36.8s unducked
      const ducked70Rms = calcRms(34.94, 35.05);
      const unduckedTailRms = calcRms(36.2, 36.8);
      assert.ok(unduckedTailRms > 0.04, `Expected audible unducked music tail, got ${unduckedTailRms}`);
      assert.ok(
        ducked70Rms < unduckedTailRms * 0.45,
        `Expected 70th voice window at 34.95s to duck music (${ducked70Rms.toFixed(4)} vs tail ${unduckedTailRms.toFixed(4)})`
      );
    } finally {
      for (const f of createdToClean) {
        await fs.rm(f, { force: true }).catch(() => {});
      }
      await deleteProject(projId).catch(() => {});
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  await test('v14 Python cdc_math_lib: reads timing.json, logs SYNC WARN on clamp, wait_until_mark, and 0.45x catch-up mode', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mm_v14_py_'));
    try {
      const timingPath = path.join(tmpDir, 'timing.json');
      await fs.writeFile(
        timingPath,
        JSON.stringify({
          blocks: {
            '0': {
              sentences: [
                { k: 1, dur: 2.0 },
                { k: 2, dur: 4.0 },
              ],
            },
          },
        }),
        'utf8'
      );

      const pyScript = `
import io, json, sys, types, contextlib
try:
    import manim
except ImportError:
    m = types.ModuleType("manim")
    class _DM:
        def __init__(self, *a, **kw): pass
        def scale(self, *a, **kw): return self
        def scale_to_fit_width(self, *a, **kw): return self
        def interpolate(self, *a, **kw): return self
    class _DT(_DM): pass
    class _DS:
        def __init__(self): self.time = 0.0
        def play(self, *a, **kw): pass
        def wait(self, d=1.0, *a, **kw): self.time += float(d)
        def add(self, *a, **kw): pass
        def clear(self, *a, **kw): pass
    class _DC:
        frame_width = 14.222
        frame_height = 8.0
    for nm in ("Scene", "ThreeDScene", "MovingCameraScene"): setattr(m, nm, _DS)
    for nm in ("Mobject", "VMobject", "VGroup", "MathTex", "Tex", "Polyhedron", "Cube", "Cone", "Cylinder", "Sphere", "Torus", "Prism", "ThreeDAxes", "Surface", "ParametricFunction", "Angle", "SurroundingRectangle", "Create", "FadeIn", "FadeOut", "GrowFromCenter"):
        setattr(m, nm, _DM)
    for nm in ("Text", "MarkupText"): setattr(m, nm, _DT)
    m.straight_path = lambda: (lambda a, b, alpha: a)
    m.WHITE = "#FFFFFF"; m.BLACK = "#000000"; m.PINK = "#D147BD"
    m.LIGHT_GRAY = m.LIGHT_GREY = "#BBBBBB"
    m.DARK_GREY = m.DARKER_GRAY = m.DARKER_GREY = "#333333"
    for _base in ("BLUE", "RED", "GREEN", "YELLOW", "ORANGE", "PURPLE", "TEAL", "GOLD", "GREY", "GRAY", "MAROON"):
        setattr(m, _base, "#888888")
        for _sfx in ("A", "B", "C", "D", "E"): setattr(m, f"{_base}_{_sfx}", "#888888")
    m.RIGHT = [1,0,0]; m.LEFT = [-1,0,0]; m.UP = [0,1,0]; m.DOWN = [0,-1,0]
    m.OUT = [0,0,1]; m.IN = [0,0,-1]; m.ORIGIN = [0,0,0]
    m.UL = [-1,1,0]; m.UR = [1,1,0]; m.DL = [-1,-1,0]; m.DR = [1,-1,0]
    m.PI = 3.141592653589793; m.TAU = 6.283185307179586; m.DEGREES = m.PI / 180.0
    m.NORMAL = "NORMAL"; m.BOLD = "BOLD"
    m.config = _DC()
    sys.modules["manim"] = m
try:
    import numpy
except ImportError:
    np_m = types.ModuleType("numpy")
    np_m.ndarray = object; np_m.array = lambda x, *a, **kw: x
    np_m.linalg = types.SimpleNamespace(norm=lambda v: 1.0)
    sys.modules["numpy"] = np_m

sys.path.insert(0, ${JSON.stringify(path.resolve(process.cwd(), 'manim_helpers'))})
import cdc_math_lib as lib
lib.PLAN = [(10.0, "step 1", "First sentence. Second sentence.")]

buf = io.StringIO()
with contextlib.redirect_stdout(buf):
    class V14CheckScene(lib.LessonScene):
        def construct(self):
            with self.voiceover("First sentence. Second sentence.") as tr:
                self.tr_dur = tr.duration
                self.mark(1)
                self.wait_until_mark(2)
                self.after_wait2 = self.time
                self.mark(2)
                # Force scene lag behind sentence mark by advancing time manually, verify catch_up scales play/pause by 0.45
                self.time = self._mm_block_start + 3.0
                self.catchup_factor = self.wait_until_mark(2) # now expected is 2.0, scene is 3.0 -> behind!
            self.scale_clamped = self.fit_block(0, 1.0) # planned 10s vs actual 1s -> hits 0.45 clamp & prints SYNC WARN
    sc = V14CheckScene()
    sc.construct()

print(json.dumps({
    "tr_dur": sc.tr_dur,
    "after_wait2": round(sc.after_wait2, 3),
    "catchup_factor": sc.catchup_factor,
    "marks": sc.marks,
    "scale_clamped": sc.scale_clamped,
    "stdout": buf.getvalue(),
}))
`;
      const { stdout } = await execFileAsync('python3', ['-c', pyScript], { cwd: tmpDir });
      const res = JSON.parse(stdout.trim()) as {
        tr_dur: number;
        after_wait2: number;
        catchup_factor: number;
        marks: Array<{ k: number; timeSec: number; sentenceIndex?: number; sentenceDur?: number }>;
        scale_clamped: number;
        stdout: string;
      };
      assert.equal(res.tr_dur, 6.0);
      assert.ok(Math.abs(res.after_wait2 - 2.0) < 0.05, `wait_until_mark(2) expected ~2.0s, got ${res.after_wait2}`);
      assert.equal(res.catchup_factor, 0.45);
      assert.equal(res.marks[0].sentenceIndex, 0);
      assert.equal(res.marks[0].sentenceDur, 2.0);
      assert.equal(res.marks[1].sentenceIndex, 1);
      assert.equal(res.marks[1].sentenceDur, 4.0);
      assert.equal(res.scale_clamped, 0.45);
      assert.ok(res.stdout.includes('SYNC WARN'), `Missing SYNC WARN in stdout: ${res.stdout}`);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  await test('v14 Test 12: Repo client code & fixtures contain zero API key literals or secrets', async () => {
    const scanDirs = ['src', 'shared', 'tests'];
    const suspicious: string[] = [];
    const secretRe = /\b(AIza[0-9A-Za-z_-]{25,}|sk-[0-9A-Za-z]{20,}|ghp_[0-9A-Za-z]{20,})\b/;
    for (const dir of scanDirs) {
      const walk = async (cur: string) => {
        const entries = await fs.readdir(cur, { withFileTypes: true });
        for (const ent of entries) {
          const full = path.join(cur, ent.name);
          if (ent.isDirectory()) await walk(full);
          else if (/\.(ts|tsx|js|jsx|json)$/.test(ent.name)) {
            const raw = await fs.readFile(full, 'utf8');
            if (secretRe.test(raw)) suspicious.push(full);
          }
        }
      };
      const dirExists = await fs.stat(dir).then((s) => s.isDirectory(), () => false);
      if (dirExists) await walk(dir);
    }
    assert.deepEqual(suspicious, []);
  });

  // ---- Update v15: Code Library & History Acceptance Tests ----
  const makeTempLibraryStorage = async (prefix = 'mm_v15_lib_'): Promise<{
    root: string;
    dirs: LibraryStorageDirs;
  }> => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
    const libDir = path.join(root, 'code-library');
    const backupDir = path.join(root, 'code-library-backup');
    const projectsFile = path.join(root, 'projects.json');
    await fs.mkdir(libDir, { recursive: true });
    await fs.mkdir(backupDir, { recursive: true });
    return {
      root,
      dirs: {
        libraryDir: libDir,
        backupDir,
        projectsFile,
      },
    };
  };

  await test('v15 Test 1: Create named library item, attach render result, and build clean MP4 download name', async () => {
    const { root, dirs } = await makeTempLibraryStorage();
    try {
      const py = 'from manim import *\nclass LPPart5(Scene):\n    def construct(self):\n        self.wait(1)\n';
      const created = await createCodeItem(
        {
          name: 'LP Part 5',
          series: 'Linear Programming',
          partNo: 5,
          partOf: 9,
          classLevel: 'Class 10',
          subject: 'Compulsory Mathematics',
          code: py,
          source: 'pasted',
        },
        dirs
      );
      assert.equal(created.item.name, 'LP Part 5');
      assert.equal(created.item.series, 'Linear Programming');
      assert.equal(created.item.partNo, 5);
      assert.equal(created.item.partOf, 9);

      const renderVer = await addCodeVersion(
        created.item.id,
        { code: py, label: 'render', sceneClassName: 'LPPart5' },
        dirs
      );
      const updated = await attachRenderResultToVersion(
        created.item.id,
        renderVer.version.versionId,
        {
          status: 'success',
          videoUrl: '/api/videos/lp5.mp4',
          filename: 'lp5.mp4',
          durationSec: 42,
        },
        dirs
      );
      assert.ok(updated);
      assert.equal(updated.renderCount, 1);
      assert.equal(updated.lastRenderStatus, 'success');
      assert.equal(updated.lastVideoUrl, '/api/videos/lp5.mp4');

      const dlName = buildLibraryVideoDownloadName({
        name: updated.name,
        series: updated.series,
        partNo: updated.partNo,
        resolution: '720p',
      });
      assert.equal(dlName, 'Linear_Programming_LP_Part_5_720p.mp4');
      const dlWithZeroPaddedPart = buildLibraryVideoDownloadName({
        name: 'Feasible Region',
        series: 'Linear Programming',
        partNo: 5,
        resolution: '720p',
      });
      assert.equal(dlWithZeroPaddedPart, 'Linear_Programming_Part_05_Feasible_Region_720p.mp4');
    } finally {
      await fs.rm(root, { recursive: true, force: true }).catch(() => {});
    }
  });

  await test('v15 Test 2: Auto-save deduplicates identical checksums and caps auto versions at 50 while preserving manual/render/ai-edit', async () => {
    const { root, dirs } = await makeTempLibraryStorage();
    try {
      const baseCode = 'from manim import *\nclass A(Scene):\n    def construct(self):\n        self.wait(1)\n';
      const created = await createCodeItem({ name: 'Cap Test', code: baseCode, label: 'manual' }, dirs);
      const id = created.item.id;

      // First auto save with same code is NOT deduplicated or IS deduplicated against current?
      // Wait: current is manual with baseCode -> identical checksum!
      const dupAuto = await addCodeVersion(id, { code: baseCode, label: 'auto' }, dirs);
      assert.equal(dupAuto.deduplicated, true);

      // Add explicit render and ai-edit protected versions
      await addCodeVersion(id, { code: baseCode + '# render mark\n', label: 'render' }, dirs);
      await addCodeVersion(id, { code: baseCode + '# ai-edit mark\n', label: 'ai-edit' }, dirs);

      // Add 55 distinct auto versions
      for (let i = 1; i <= 55; i++) {
        await addCodeVersion(
          id,
          { code: baseCode + `# auto_tick_${i}\n`, label: 'auto' },
          dirs
        );
      }

      const loaded = await getCodeItem(id, dirs);
      assert.ok(loaded);
      const autoCount = loaded.item.versions.filter((v) => v.label === 'auto').length;
      assert.equal(autoCount, CODE_LIBRARY_MAX_AUTO_VERSIONS);
      assert.ok(loaded.item.versions.some((v) => v.label === 'manual'));
      assert.ok(loaded.item.versions.some((v) => v.label === 'render'));
      assert.ok(loaded.item.versions.some((v) => v.label === 'ai-edit'));
      // Verify oldest auto ticks were dropped and newest (#55) kept
      assert.ok(loaded.currentVersion?.code.includes('# auto_tick_55'));
    } finally {
      await fs.rm(root, { recursive: true, force: true }).catch(() => {});
    }
  });

  await test('v15 Test 3: AI edit creates ai-edit version, computeLineDiff compares accurately, and restore creates non-destructive restore version', async () => {
    const { root, dirs } = await makeTempLibraryStorage();
    try {
      const v1Code = 'from manim import *\nclass Demo(Scene):\n    def construct(self):\n        t = Text("Old Title")\n        self.play(Write(t))\n';
      const created = await createCodeItem({ name: 'Diff Restore Demo', code: v1Code, label: 'manual' }, dirs);
      const v1Id = created.version.versionId;

      const v2Code = 'from manim import *\nclass Demo(Scene):\n    def construct(self):\n        t = Text("New Upgraded Title", color=BLUE)\n        self.play(FadeIn(t))\n';
      const v2 = await addCodeVersion(
        created.item.id,
        { code: v2Code, label: 'ai-edit', note: 'Upgraded colors' },
        dirs
      );

      const diff = computeLineDiff(v1Code, v2Code);
      assert.ok(diff.some((d) => d.type === 'del' && d.text.includes('Old Title')));
      assert.ok(diff.some((d) => d.type === 'add' && d.text.includes('New Upgraded Title')));

      const restored = await restoreCodeVersion(created.item.id, v1Id, 'Before AI color experiment', dirs);
      assert.equal(restored.version.label, 'restore');
      assert.equal(restored.version.code, v1Code);
      assert.equal(restored.item.currentVersionId, restored.version.versionId);
      assert.equal(restored.item.versions.length, 3);
      assert.ok(restored.item.versions.some((v) => v.versionId === v2.version.versionId && v.label === 'ai-edit'));
    } finally {
      await fs.rm(root, { recursive: true, force: true }).catch(() => {});
    }
  });

  await test('v15 Test 4: Failed render truncates (>4 KB) & masks keys in error text and allows restoring last working version', async () => {
    const { root, dirs } = await makeTempLibraryStorage();
    try {
      const goodCode = 'from manim import *\nclass Good(Scene):\n    def construct(self):\n        self.wait(1)\n';
      const created = await createCodeItem({ name: 'Recoverable', code: goodCode, label: 'render' }, dirs);
      await attachRenderResultToVersion(
        created.item.id,
        created.version.versionId,
        { status: 'success', videoUrl: '/api/videos/good.mp4' },
        dirs
      );

      const badCode = goodCode + '        undefined_crash()\n';
      const badRender = await addCodeVersion(created.item.id, { code: badCode, label: 'render' }, dirs);
      const fakeKey = ['AIza', 'SyTESTFAILUREKEY987654321098765432'].join('');
      const hugeTrace = `Traceback error with key ${fakeKey}\n` + 'x'.repeat(6000);
      const afterFail = await attachRenderResultToVersion(
        created.item.id,
        badRender.version.versionId,
        { status: 'failed', error: hugeTrace },
        dirs
      );
      assert.ok(afterFail);
      assert.equal(afterFail.lastRenderStatus, 'failed');
      assert.ok(afterFail.lastRenderError && afterFail.lastRenderError.length <= 4096);
      assert.ok(!afterFail.lastRenderError!.includes(fakeKey), 'Secret key leaked in stored render error');
      assert.ok(afterFail.lastRenderError!.includes('[REDACTED_KEY]'));

      const workingMeta = [...afterFail.versions].reverse().find((v) => v.renderResult?.status === 'success');
      assert.ok(workingMeta);
      const restored = await restoreCodeVersion(afterFail.id, workingMeta.versionId, 'Quick recovery', dirs);
      assert.equal(restored.version.code, goodCode);
    } finally {
      await fs.rm(root, { recursive: true, force: true }).catch(() => {});
    }
  });

  await test('v15 Test 5: Secret key scanner blocks unmasked saves, masks when requested, and leaks zero keys to ZIP or disk', async () => {
    const { root, dirs } = await makeTempLibraryStorage();
    try {
      const fakeSecret = ['AIza', 'SyFAKEKEY123456789012345678'].join('');
      const dirtyCode = `from manim import *\nKEY = "${fakeSecret}"\nclass SecretTest(Scene):\n    def construct(self):\n        self.wait(1)\n`;

      await assert.rejects(
        () => createCodeItem({ name: 'Dirty Script', code: dirtyCode }, dirs),
        (err: unknown) => err instanceof CodeSecretDetectedError && err.matches.length >= 1
      );

      const savedMasked = await createCodeItem(
        { name: 'Masked Script', code: dirtyCode, maskSecrets: true },
        dirs
      );
      assert.ok(!savedMasked.version.code.includes(fakeSecret));
      assert.ok(savedMasked.version.code.includes('[REDACTED_KEY]'));

      const exported = await exportLibraryAsZipBuffer({}, dirs);
      assert.equal(exported.itemCount, 1);
      assert.ok(!exported.buffer.includes(Buffer.from(fakeSecret, 'utf8')));

      // Walk libraryDir on disk verifying zero raw key bytes anywhere
      const walkCheck = async (dirPath: string): Promise<void> => {
        const entries = await fs.readdir(dirPath, { withFileTypes: true });
        for (const ent of entries) {
          const full = path.join(dirPath, ent.name);
          if (ent.isDirectory()) await walkCheck(full);
          else {
            const raw = await fs.readFile(full, 'utf8');
            assert.ok(!raw.includes(fakeSecret), `Secret leaked in ${full}`);
          }
        }
      };
      await walkCheck(dirs.libraryDir);
    } finally {
      await fs.rm(root, { recursive: true, force: true }).catch(() => {});
    }
  });

  await test('v15 Test 6: migrateProjectsIntoLibraryOnce imports existing projects idempotently without modifying projects.json', async () => {
    const { root, dirs } = await makeTempLibraryStorage();
    try {
      const sampleProjects = [
        {
          id: 'proj_1',
          createdAt: '2026-01-01T10:00:00.000Z',
          title: 'Pythagoras Proof',
          mode: 'text',
          classLevel: 'Class 9',
          subject: 'Compulsory Mathematics',
          sceneClassName: 'PythagorasScene',
          pythonCode: 'from manim import *\nclass PythagorasScene(Scene):\n    def construct(self):\n        self.wait(1)\n',
          videoUrl: '/api/videos/p1.mp4',
          filename: 'p1.mp4',
          orientation: '16:9',
          resolution: '720p',
          hasVoiceover: true,
          voiceoverLanguage: 'Nepali',
          voiceoverScript: 'Namaste students',
        },
        {
          id: 'proj_2',
          createdAt: '2026-01-02T10:00:00.000Z',
          title: 'Circle Chord Theorem',
          mode: 'python',
          classLevel: 'Class 10',
          subject: 'Compulsory Mathematics',
          sceneClassName: 'ChordScene',
          pythonCode: 'from manim import *\nclass ChordScene(Scene):\n    def construct(self):\n        self.wait(2)\n',
          videoUrl: '/api/videos/p2.mp4',
          filename: 'p2.mp4',
          orientation: '9:16',
          resolution: '480p',
        },
      ];
      const origRaw = JSON.stringify(sampleProjects, null, 2);
      await fs.writeFile(dirs.projectsFile, origRaw, 'utf8');

      const firstRun = await migrateProjectsIntoLibraryOnce(dirs);
      assert.equal(firstRun.importedCount, 2);
      assert.equal(firstRun.totalItems, 2);

      const secondRun = await migrateProjectsIntoLibraryOnce(dirs);
      assert.equal(secondRun.importedCount, 0);
      assert.equal(secondRun.totalItems, 2);

      const projectsAfter = await fs.readFile(dirs.projectsFile, 'utf8');
      assert.equal(projectsAfter, origRaw);

      const listed = await listCodeItems({}, dirs);
      assert.equal(listed.items.length, 2);
      assert.ok(listed.items.every((i) => i.versions[0]?.label === 'render'));
    } finally {
      await fs.rm(root, { recursive: true, force: true }).catch(() => {});
    }
  });

  await test('v15 Test 7: Case-insensitive search finds items across name, tags, notes, and Python code text', async () => {
    const { root, dirs } = await makeTempLibraryStorage();
    try {
      await createCodeItem(
        {
          name: 'Set Theory Basics',
          code: 'from manim import *\nclass A(Scene):\n    def construct(self):\n        self.wait(1)\n',
        },
        dirs
      );
      await createCodeItem(
        {
          name: 'Venn Diagram Lesson',
          tags: ['algebra', 'SET-Operations'],
          code: 'from manim import *\nclass B(Scene):\n    def construct(self):\n        self.wait(1)\n',
        },
        dirs
      );
      await createCodeItem(
        {
          name: 'Algebraic Regions',
          code: 'from manim import *\nclass C(Scene):\n    def construct(self):\n        t = Text("Disjoint Set Proof")\n        self.play(Write(t))\n',
        },
        dirs
      );
      await createCodeItem(
        {
          name: 'Unrelated Geometry',
          code: 'from manim import *\nclass D(Scene):\n    def construct(self):\n        self.play(Create(Circle()))\n',
        },
        dirs
      );

      const hits = await listCodeItems({ query: 'sEt' }, dirs);
      assert.equal(hits.items.length, 3);
    } finally {
      await fs.rm(root, { recursive: true, force: true }).catch(() => {});
    }
  });

  await test('v15 Test 8: Series ordering by partNo and duplicateCodeItem creates next part inheriting settings', async () => {
    const { root, dirs } = await makeTempLibraryStorage();
    try {
      const code = 'from manim import *\nclass LPPart(Scene):\n    def construct(self):\n        self.wait(1)\n';
      const p3 = await createCodeItem({ name: 'LP Three', series: 'Linear Programming', partNo: 3, partOf: 10, code }, dirs);
      const p1 = await createCodeItem(
        {
          name: 'LP One',
          series: 'Linear Programming',
          partNo: 1,
          partOf: 10,
          tags: ['cdc', 'simplex'],
          orientation: '9:16',
          code,
        },
        dirs
      );
      await createCodeItem({ name: 'LP Two', series: 'Linear Programming', partNo: 2, partOf: 10, code }, dirs);

      const listed = await listCodeItems({ series: 'Linear Programming' }, dirs);
      const sortedParts = [...listed.items].sort((a, b) => (a.partNo || 0) - (b.partNo || 0));
      assert.deepEqual(sortedParts.map((x) => x.partNo), [1, 2, 3]);

      const nextPart = await duplicateCodeItem(
        p3.item.id,
        { newName: 'LP Four', newPartNo: 4, clearTemplate: true },
        dirs
      );
      assert.equal(nextPart.item.series, 'Linear Programming');
      assert.equal(nextPart.item.partNo, 4);
      assert.equal(nextPart.item.partOf, 10);
      assert.equal(nextPart.item.parentItemId, p3.item.id);
      assert.equal(p1.item.orientation, '9:16');
    } finally {
      await fs.rm(root, { recursive: true, force: true }).catch(() => {});
    }
  });

  await test('v15 Test 9: Trash soft-delete, untrash recovery, and 30-day automatic purge', async () => {
    const { root, dirs } = await makeTempLibraryStorage();
    try {
      const code = 'from manim import *\nclass TrashDemo(Scene):\n    def construct(self):\n        self.wait(1)\n';
      const created = await createCodeItem({ name: 'Temp Lesson', code }, dirs);

      await softDeleteCodeItem(created.item.id, false, dirs);
      assert.equal((await listCodeItems({}, dirs)).items.length, 0);
      assert.equal((await listCodeItems({ trashed: 'only' }, dirs)).items.length, 1);

      await untrashCodeItem(created.item.id, dirs);
      assert.equal((await listCodeItems({}, dirs)).items.length, 1);

      await softDeleteCodeItem(created.item.id, false, dirs);
      const futureMs = Date.now() + 31 * 24 * 60 * 60 * 1000;
      const purged = await purgeExpiredLibraryTrash(futureMs, dirs);
      assert.equal(purged.purgedCount, 1);
      assert.equal((await listCodeItems({ trashed: 'include' }, dirs)).items.length, 0);
      assert.equal(await getCodeItem(created.item.id, dirs), null);
    } finally {
      await fs.rm(root, { recursive: true, force: true }).catch(() => {});
    }
  });

  await test('v15 Test 10: ZIP export and import dry-run preview + conflict handling into fresh library', async () => {
    const { root: rootA, dirs: dirsA } = await makeTempLibraryStorage('mm_v15_expA_');
    const { root: rootB, dirs: dirsB } = await makeTempLibraryStorage('mm_v15_expB_');
    try {
      const code1 = 'from manim import *\nclass S1(Scene):\n    def construct(self):\n        self.wait(1)\n';
      const code2 = 'from manim import *\nclass S2(Scene):\n    def construct(self):\n        self.wait(2)\n';
      const item1 = await createCodeItem({ name: 'Circle Intro', series: 'Circles', partNo: 1, code: code1 }, dirsA);
      await addCodeVersion(item1.item.id, { code: code1 + '        self.wait(0.5)\n', label: 'manual' }, dirsA);
      await createCodeItem({ name: 'Tangent Proof', series: 'Circles', partNo: 2, code: code2 }, dirsA);

      const exported = await exportLibraryAsZipBuffer({}, dirsA);
      const zipBase64 = exported.buffer.toString('base64');

      // Dry-run against empty dirsB -> 2 new
      const dryEmpty = await importLibraryFromPayload({ zipBase64, dryRun: true }, dirsB);
      assert.equal(dryEmpty.summary.newCount, 2);
      assert.equal(dryEmpty.summary.conflictCount, 0);
      assert.equal((await listCodeItems({}, dirsB)).items.length, 0);

      // Real import into dirsB
      const realImport = await importLibraryFromPayload({ zipBase64, dryRun: false }, dirsB);
      assert.equal(realImport.summary.importedCount, 2);
      const itemsB = await listCodeItems({}, dirsB);
      assert.equal(itemsB.items.length, 2);
      const circleInB = itemsB.items.find((i) => i.name === 'Circle Intro');
      assert.ok(circleInB && circleInB.versions.length === 2);

      // Re-preview exact same ZIP -> 2 existing
      const drySame = await importLibraryFromPayload({ zipBase64, dryRun: true }, dirsB);
      assert.equal(drySame.summary.existingCount, 2);

      // Modify Circle Intro locally in dirsB so checksum differs -> preview detects 1 conflict
      await addCodeVersion(circleInB.id, { code: code1 + '        # local diff\n', label: 'manual' }, dirsB);
      const dryConflict = await importLibraryFromPayload({ zipBase64, dryRun: true }, dirsB);
      assert.equal(dryConflict.summary.conflictCount, 1);
      const conflictKey = dryConflict.entries.find((e) => e.status === 'conflict')!.importKey;

      // Test keep-both resolution -> adds copy alongside existing
      const keepBothRes = await importLibraryFromPayload(
        { zipBase64, dryRun: false, conflictResolutions: { [conflictKey]: 'keep-both' } },
        dirsB
      );
      assert.equal(keepBothRes.summary.importedCount, 1);
      assert.equal((await listCodeItems({}, dirsB)).items.length, 3);
    } finally {
      await fs.rm(rootA, { recursive: true, force: true }).catch(() => {});
      await fs.rm(rootB, { recursive: true, force: true }).catch(() => {});
    }
  });

  await test('v15 Test 11: Concurrent locked writes and orphan .tmp file resilience leave valid index.json', async () => {
    const { root, dirs } = await makeTempLibraryStorage();
    try {
      await fs.writeFile(path.join(dirs.libraryDir, 'index.json.tmp-stale'), '{corrupt', 'utf8');
      await fs.mkdir(path.join(dirs.libraryDir, 'items'), { recursive: true });
      await fs.writeFile(path.join(dirs.libraryDir, 'items', 'orphan.json.tmp-99'), '{bad', 'utf8');

      await Promise.all(
        Array.from({ length: 8 }, (_, idx) =>
          createCodeItem(
            {
              name: `Concurrent Item ${idx + 1}`,
              code: `from manim import *\nclass C${idx}(Scene):\n    def construct(self):\n        self.wait(${idx + 1})\n`,
            },
            dirs
          )
        )
      );

      const indexRaw = await fs.readFile(path.join(dirs.libraryDir, 'index.json'), 'utf8');
      const parsed = JSON.parse(indexRaw) as { items: unknown[] };
      assert.equal(parsed.items.length, 8);
    } finally {
      await fs.rm(root, { recursive: true, force: true }).catch(() => {});
    }
  });

  await test('v15 Test 12: Input validation rejects path traversal, oversized code/names/tags, and sanitizes filenames', async () => {
    const { root, dirs } = await makeTempLibraryStorage();
    try {
      const okCode = 'from manim import *\nclass V(Scene):\n    def construct(self):\n        self.wait(1)\n';

      await assert.rejects(
        () => createCodeItem({ name: '../bad/name', code: okCode }, dirs),
        (e: unknown) => e instanceof LibraryValidationError && e.statusCode === 400
      );
      await assert.rejects(
        () => createCodeItem({ name: 'A'.repeat(121), code: okCode }, dirs),
        (e: unknown) => e instanceof LibraryValidationError && e.statusCode === 400
      );
      await assert.rejects(
        () =>
          createCodeItem(
            {
              name: 'Too Many Tags',
              code: okCode,
              tags: Array.from({ length: CODE_LIBRARY_MAX_TAGS + 1 }, (_, i) => `tag${i}`),
            },
            dirs
          ),
        (e: unknown) => e instanceof LibraryValidationError && e.statusCode === 400
      );
      await assert.rejects(
        () => createCodeItem({ name: 'Too Huge', code: 'x'.repeat(CODE_LIBRARY_MAX_BYTES + 10) }, dirs),
        (e: unknown) => e instanceof LibraryValidationError && e.statusCode === 400
      );

      const pyFilename = buildLibraryPythonFilename({
        name: 'Linear/Prog: *Part? #5',
        series: 'Algebra\\Unit 1',
        partNo: 5,
      });
      const mp4Filename = buildLibraryVideoDownloadName({
        name: 'Linear/Prog: *Part? #5',
        series: 'Algebra\\Unit 1',
        partNo: 5,
        resolution: '1080p',
      });
      assert.match(pyFilename, /^[a-zA-Z0-9 ._-]+\.py$/);
      assert.match(mp4Filename, /^[a-zA-Z0-9 ._-]+\.mp4$/);
    } finally {
      await fs.rm(root, { recursive: true, force: true }).catch(() => {});
    }
  });

  await test('Editor Cut Left / Cut Right trimClipEdgeToPlayheadClient trims cleanly and respects rippleMove', () => {
    const baseState: EditorState = {
      version: EDITOR_VERSION,
      editorVersion: EDITOR_VERSION,
      projectId: 'cut-test',
      tracks: createDefaultEditorTracks(),
      clips: [
        {
          id: 'scene-1',
          track: 'T1',
          kind: 'scene',
          label: 'Intro Scene',
          src: '/api/media/demo.mp4',
          mediaDurationSec: 10,
          inSec: 0,
          outSec: 10,
          startSec: 1.0,
          speed: 1.0,
          holdSec: 0,
          gain: 1.0,
          fadeIn: 0,
          fadeOut: 0,
          locked: false,
          muted: false,
          color: '#3b82f6',
        },
        {
          id: 'scene-2',
          track: 'T1',
          kind: 'scene',
          label: 'Next Scene',
          src: '/api/media/demo2.mp4',
          mediaDurationSec: 5,
          inSec: 0,
          outSec: 5,
          startSec: 11.0,
          speed: 1.0,
          holdSec: 0,
          gain: 1.0,
          fadeIn: 0,
          fadeOut: 0,
          locked: false,
          muted: false,
          color: '#3b82f6',
        },
      ],
      markers: [],
      settings: { ...DEFAULT_EDITOR_SETTINGS, rippleMove: true },
      updatedAt: new Date().toISOString(),
    };

    // Out-of-bounds playhead must return an error
    const outErr = trimClipEdgeToPlayheadClient(baseState, 'scene-1', 'left', 0.5);
    assert.ok(outErr.error);

    // Cut Left at t=4.0s removes 3.0s from start; with rippleMove ON, scene-1 & scene-2 shift left by 3.0s
    const cutLeft = trimClipEdgeToPlayheadClient(baseState, 'scene-1', 'left', 4.0);
    assert.ok(cutLeft.editor);
    const leftClipAfter = cutLeft.editor.clips.find((c) => c.id === 'scene-1')!;
    const secondAfterLeft = cutLeft.editor.clips.find((c) => c.id === 'scene-2')!;
    assert.equal(leftClipAfter.label, 'Intro Scene');
    assert.equal(leftClipAfter.inSec, 3.0);
    assert.equal(leftClipAfter.outSec, 10.0);
    assert.equal(leftClipAfter.startSec, 1.0);
    assert.equal(secondAfterLeft.startSec, 8.0);

    // Cut Right at t=6.0s on original state keeps 5.0s and ripples scene-2 left by 5.0s
    const cutRight = trimClipEdgeToPlayheadClient(baseState, 'scene-1', 'right', 6.0);
    assert.ok(cutRight.editor);
    const rightClipAfter = cutRight.editor.clips.find((c) => c.id === 'scene-1')!;
    const secondAfterRight = cutRight.editor.clips.find((c) => c.id === 'scene-2')!;
    assert.equal(rightClipAfter.inSec, 0);
    assert.equal(rightClipAfter.outSec, 5.0);
    assert.equal(rightClipAfter.startSec, 1.0);
    assert.equal(secondAfterRight.startSec, 6.0);
  });

  await test('Standalone Editor: createBlankEditorProject, createEditorProjectFromVideoFile, and voice/video clip uploads', async () => {
    await ensureStorageDirectories();
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mm_selftest_standalone_ed_'));
    const createdProjectIds: string[] = [];
    try {
      // 1) Blank portrait timeline
      const blank = await createBlankEditorProject({ title: 'Blank Portrait Test', orientation: '9:16' });
      createdProjectIds.push(blank.project.id);
      assert.equal(blank.project.orientation, '9:16');
      assert.equal(blank.editor.clips.length, 0);

      // 2) Create a real 2.2s MP4 with an audio tone via ffmpeg
      const sampleMp4 = path.join(tmpDir, 'lesson_src.mp4');
      await execFileAsync('ffmpeg', [
        '-y',
        '-f', 'lavfi', '-i', 'color=c=navy:s=640x360:r=30:d=2.2',
        '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=24000:duration=2.2',
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'ultrafast',
        '-c:a', 'aac', '-b:a', '96k', '-shortest',
        sampleMp4,
      ]);

      // Import keeping original audio -> T1 scene + T3 audio
      const impWithAudio = await createEditorProjectFromVideoFile({
        tempFilePath: sampleMp4,
        originalFilename: 'Imported Demo.mp4',
        title: 'Imported Demo Lesson',
        extractAudio: true,
      });
      createdProjectIds.push(impWithAudio.project.id);
      assert.equal(impWithAudio.project.orientation, '16:9');
      assert.ok(impWithAudio.editor.clips.some((c) => c.track === 'T1' && c.kind === 'scene'));
      assert.ok(impWithAudio.editor.clips.some((c) => c.track === 'T3' && c.kind === 'voice'));

      // Import dropping original audio -> T1 scene only (teacher replaces narration)
      const impSilent = await createEditorProjectFromVideoFile({
        tempFilePath: sampleMp4,
        originalFilename: 'Silent Revoice.mp4',
        extractAudio: false,
      });
      createdProjectIds.push(impSilent.project.id);
      assert.ok(impSilent.editor.clips.some((c) => c.track === 'T1' && c.kind === 'scene'));
      assert.equal(impSilent.editor.clips.some((c) => c.kind === 'voice'), false);

      // Upload a supplementary video clip into blank project
      const clipUp = await saveUploadedVideoClipForProject({
        projectId: blank.project.id,
        tempFilePath: sampleMp4,
        originalFilename: 'Extra Clip.mp4',
      });
      assert.ok(clipUp.asset.durationSec >= 2.0);
      assert.ok(clipUp.asset.thumbnailUrls.length >= 1);
      assert.equal(clipUp.asset.hasAudio, true);
      assert.ok(clipUp.audioAsset && clipUp.audioAsset.waveformPeaks.length > 10);

      // Upload a voice WAV narration clip into blank project
      const sampleWav = path.join(tmpDir, 'narration.wav');
      await execFileAsync('ffmpeg', [
        '-y',
        '-f', 'lavfi', '-i', 'sine=frequency=520:sample_rate=24000:duration=1.8',
        '-ac', '1', '-c:a', 'pcm_s16le',
        sampleWav,
      ]);
      const wavBuf = await fs.readFile(sampleWav);
      const voiceUp = await saveUploadedVoiceAssetForProject({
        projectId: blank.project.id,
        filename: 'Nepali Intro.wav',
        dataBase64: wavBuf.toString('base64'),
      });
      assert.equal(voiceUp.label, 'Nepali Intro');
      assert.ok(voiceUp.durationSec >= 1.6 && voiceUp.durationSec <= 2.1);
      assert.ok(voiceUp.waveformPeaks.length > 10);
    } finally {
      for (const pid of createdProjectIds) {
        const proj = await getProject(pid).catch(() => null);
        if (proj?.videoUrl?.startsWith('/api/media/')) {
          const fname = proj.videoUrl.replace('/api/media/', '');
          await fs.rm(path.join(MEDIA_DIR, fname), { force: true }).catch(() => {});
        }
        await fs.rm(resolveProjectAssetDir(pid), { recursive: true, force: true }).catch(() => {});
        await deleteProject(pid).catch(() => {});
      }
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  await test('60fps options, estimation, filenames, and FFmpeg 60fps pipeline preservation', async () => {
    assert.deepEqual([...EXPORT_FPS_OPTIONS], [30, 60]);
    assert.equal(normalizeRenderFps('auto'), undefined);
    assert.equal(normalizeRenderFps(undefined), undefined);
    assert.equal(normalizeRenderFps('60'), 60);
    assert.equal(normalizeRenderFps(60), 60);
    assert.equal(normalizeRenderFps(45), undefined);
    assert.equal(normalizeExportFps(60), 60);
    assert.equal(normalizeExportFps('60'), 60);
    assert.equal(normalizeExportFps(undefined), 30);

    // Default resolution specs unchanged; explicit 60fps overrides cleanly
    const def720 = getResolutionSpec('720p', '16:9');
    assert.equal(def720.fps, 30);
    const fps60_1080 = getResolutionSpec('1080p', '16:9', 60);
    assert.equal(fps60_1080.fps, 60);
    assert.equal(fps60_1080.width, 1920);
    assert.equal(fps60_1080.height, 1080);
    assert.ok(fps60_1080.timeoutMultiplier > getResolutionSpec('1080p', '16:9').timeoutMultiplier);

    // Estimation scales upward for 60fps and displays @ 60fps while omitted fps keeps default
    const est30 = estimateRenderTime({
      mode: 'text',
      prompt: 'Simple triangle angle sum',
      complexity: 'Simple educational',
      durationSec: 30,
      resolution: '1080p',
    });
    const est60 = estimateRenderTime({
      mode: 'text',
      prompt: 'Simple triangle angle sum',
      complexity: 'Simple educational',
      durationSec: 30,
      resolution: '1080p',
      fps: 60,
    });
    assert.ok(est30.factors.some((f) => f.includes('1080p @ 30fps')));
    assert.ok(est60.factors.some((f) => f.includes('1080p @ 60fps')));
    assert.ok(est60.midpointSec > est30.midpointSec);

    // Library download filename appends _60fps only when fps >= 48
    assert.equal(
      buildLibraryVideoDownloadName({ name: 'Circle Proof', resolution: '1080p' }),
      'Circle_Proof_1080p.mp4'
    );
    assert.equal(
      buildLibraryVideoDownloadName({ name: 'Circle Proof', resolution: '1080p', fps: 30 }),
      'Circle_Proof_1080p.mp4'
    );
    assert.equal(
      buildLibraryVideoDownloadName({ name: 'Circle Proof', resolution: '1080p', fps: 60 }),
      'Circle_Proof_1080p_60fps.mp4'
    );

    // Real FFmpeg verification: 60fps main + outro join, voice sync mux, and Editor 60fps export
    await ensureStorageDirectories();
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mm_selftest_60fps_'));
    const createdProjectIds: string[] = [];
    const probeRFrameRate = async (mp4: string): Promise<number> => {
      const { stdout } = await execFileAsync('ffprobe', [
        '-v', 'error',
        '-select_streams', 'v:0',
        '-show_entries', 'stream=r_frame_rate',
        '-of', 'default=nw=1:nk=1',
        mp4,
      ]);
      const [n, d] = stdout.trim().split('/').map(Number);
      return d > 0 ? Math.round((n / d) * 100) / 100 : n;
    };

    try {
      const main60 = path.join(tmpDir, 'main60.mp4');
      const outro60 = path.join(tmpDir, 'outro60.mp4');
      const muxTarget60 = path.join(tmpDir, 'mux60.mp4');
      const wav1s = path.join(tmpDir, 'voice1s.wav');

      await execFileAsync('ffmpeg', [
        '-y', '-f', 'lavfi', '-i', 'color=c=navy:s=320x180:r=60:d=1.2',
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'ultrafast', main60,
      ]);
      await execFileAsync('ffmpeg', [
        '-y', '-f', 'lavfi', '-i', 'color=c=darkgreen:s=320x180:r=60:d=1.0',
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'ultrafast', outro60,
      ]);
      await execFileAsync('ffmpeg', [
        '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=24000:duration=1.1',
        '-ac', '1', '-c:a', 'pcm_s16le', wav1s,
      ]);

      // Copy main60 before concatMainAndOutroWithoutAudio (which mutates in place & deletes outro)
      const outroCopy = path.join(tmpDir, 'outro_copy.mp4');
      await fs.copyFile(main60, muxTarget60);
      await fs.copyFile(outro60, outroCopy);

      await __testing.concatMainAndOutroWithoutAudio(main60, outro60);
      assert.equal(await probeRFrameRate(main60), 60, 'concatMainAndOutroWithoutAudio must preserve 60fps');

      const lessonBuf = await fs.readFile(wav1s);
      const muxRes = await __testing.muxSyncedLessonAndOutro({
        mp4Path: muxTarget60,
        outroMp4Path: outroCopy,
        lessonWav: lessonBuf,
      });
      assert.equal(muxRes.success, true, muxRes.error);
      assert.equal(await probeRFrameRate(muxTarget60), 60, 'muxSyncedLessonAndOutro must preserve 60fps');

      // Editor export at 60fps from imported 60fps video
      const imported60 = await createEditorProjectFromVideoFile({
        tempFilePath: main60,
        originalFilename: 'Lesson60.mp4',
        title: 'Editor 60fps Test',
        extractAudio: false,
      });
      createdProjectIds.push(imported60.project.id);
      assert.equal(imported60.project.fps, 60);

      const exported60 = await renderEditorComposition({
        projectId: imported60.project.id,
        resolution: '720p',
        fps: 60,
        isPreview: false,
      });
      assert.ok(exported60.filename.includes('_60fps.mp4'), `expected _60fps in ${exported60.filename}`);
      assert.equal(await probeRFrameRate(exported60.outPath), 60, 'renderEditorComposition must output 60fps');
      await fs.rm(exported60.outPath, { force: true }).catch(() => {});
    } finally {
      for (const pid of createdProjectIds) {
        const proj = await getProject(pid).catch(() => null);
        if (proj?.videoUrl?.startsWith('/api/media/')) {
          const fname = proj.videoUrl.replace('/api/media/', '');
          await fs.rm(path.join(MEDIA_DIR, fname), { force: true }).catch(() => {});
        }
        await fs.rm(resolveProjectAssetDir(pid), { recursive: true, force: true }).catch(() => {});
        await deleteProject(pid).catch(() => {});
      }
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  await test('60fps options, estimation, filenames, and FFmpeg 60fps pipeline preservation', async () => {
    assert.deepEqual([...EXPORT_FPS_OPTIONS], [30, 60]);
    assert.equal(normalizeRenderFps('auto'), undefined);
    assert.equal(normalizeRenderFps(undefined), undefined);
    assert.equal(normalizeRenderFps('60'), 60);
    assert.equal(normalizeRenderFps(60), 60);
    assert.equal(normalizeRenderFps(45), undefined);
    assert.equal(normalizeExportFps(60), 60);
    assert.equal(normalizeExportFps('60'), 60);
    assert.equal(normalizeExportFps(undefined), 30);

    // Default resolution specs unchanged; explicit 60fps overrides cleanly
    const def720 = getResolutionSpec('720p', '16:9');
    assert.equal(def720.fps, 30);
    const fps60_1080 = getResolutionSpec('1080p', '16:9', 60);
    assert.equal(fps60_1080.fps, 60);
    assert.equal(fps60_1080.width, 1920);
    assert.equal(fps60_1080.height, 1080);
    assert.ok(fps60_1080.timeoutMultiplier > getResolutionSpec('1080p', '16:9').timeoutMultiplier);

    // Estimation scales upward for 60fps and displays @ 60fps while omitted fps keeps default
    const est30 = estimateRenderTime({
      mode: 'text',
      prompt: 'Simple triangle angle sum',
      complexity: 'Simple educational',
      durationSec: 30,
      resolution: '1080p',
    });
    const est60 = estimateRenderTime({
      mode: 'text',
      prompt: 'Simple triangle angle sum',
      complexity: 'Simple educational',
      durationSec: 30,
      resolution: '1080p',
      fps: 60,
    });
    assert.ok(est30.factors.some((f) => f.includes('1080p @ 30fps')));
    assert.ok(est60.factors.some((f) => f.includes('1080p @ 60fps')));
    assert.ok(est60.midpointSec > est30.midpointSec);

    // Library download filename appends _60fps only when fps >= 48
    assert.equal(
      buildLibraryVideoDownloadName({ name: 'Circle Proof', resolution: '1080p' }),
      'Circle_Proof_1080p.mp4'
    );
    assert.equal(
      buildLibraryVideoDownloadName({ name: 'Circle Proof', resolution: '1080p', fps: 30 }),
      'Circle_Proof_1080p.mp4'
    );
    assert.equal(
      buildLibraryVideoDownloadName({ name: 'Circle Proof', resolution: '1080p', fps: 60 }),
      'Circle_Proof_1080p_60fps.mp4'
    );

    // Real FFmpeg verification: 60fps main + outro join, voice sync mux, and Editor 60fps export
    await ensureStorageDirectories();
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mm_selftest_60fps_'));
    const createdProjectIds: string[] = [];
    const probeRFrameRate = async (mp4: string): Promise<number> => {
      const { stdout } = await execFileAsync('ffprobe', [
        '-v', 'error',
        '-select_streams', 'v:0',
        '-show_entries', 'stream=r_frame_rate',
        '-of', 'default=nw=1:nk=1',
        mp4,
      ]);
      const [n, d] = stdout.trim().split('/').map(Number);
      return d > 0 ? Math.round((n / d) * 100) / 100 : n;
    };

    try {
      const main60 = path.join(tmpDir, 'main60.mp4');
      const outro60 = path.join(tmpDir, 'outro60.mp4');
      const muxTarget60 = path.join(tmpDir, 'mux60.mp4');
      const wav1s = path.join(tmpDir, 'voice1s.wav');

      await execFileAsync('ffmpeg', [
        '-y', '-f', 'lavfi', '-i', 'color=c=navy:s=320x180:r=60:d=1.2',
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'ultrafast', main60,
      ]);
      await execFileAsync('ffmpeg', [
        '-y', '-f', 'lavfi', '-i', 'color=c=darkgreen:s=320x180:r=60:d=1.0',
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'ultrafast', outro60,
      ]);
      await execFileAsync('ffmpeg', [
        '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=24000:duration=1.1',
        '-ac', '1', '-c:a', 'pcm_s16le', wav1s,
      ]);

      // Copy main60 before concatMainAndOutroWithoutAudio (which mutates in place & deletes outro)
      const outroCopy = path.join(tmpDir, 'outro_copy.mp4');
      await fs.copyFile(main60, muxTarget60);
      await fs.copyFile(outro60, outroCopy);

      await __testing.concatMainAndOutroWithoutAudio(main60, outro60);
      assert.equal(await probeRFrameRate(main60), 60, 'concatMainAndOutroWithoutAudio must preserve 60fps');

      const lessonBuf = await fs.readFile(wav1s);
      const muxRes = await __testing.muxSyncedLessonAndOutro({
        mp4Path: muxTarget60,
        outroMp4Path: outroCopy,
        lessonWav: lessonBuf,
      });
      assert.equal(muxRes.success, true, muxRes.error);
      assert.equal(await probeRFrameRate(muxTarget60), 60, 'muxSyncedLessonAndOutro must preserve 60fps');

      // Editor export at 60fps from imported 60fps video
      const imported60 = await createEditorProjectFromVideoFile({
        tempFilePath: main60,
        originalFilename: 'Lesson60.mp4',
        title: 'Editor 60fps Test',
        extractAudio: false,
      });
      createdProjectIds.push(imported60.project.id);
      assert.equal(imported60.project.fps, 60);

      const exported60 = await renderEditorComposition({
        projectId: imported60.project.id,
        resolution: '720p',
        fps: 60,
        isPreview: false,
      });
      assert.ok(exported60.filename.includes('_60fps.mp4'), `expected _60fps in ${exported60.filename}`);
      assert.equal(await probeRFrameRate(exported60.outPath), 60, 'renderEditorComposition must output 60fps');
      await fs.rm(exported60.outPath, { force: true }).catch(() => {});
    } finally {
      for (const pid of createdProjectIds) {
        const proj = await getProject(pid).catch(() => null);
        if (proj?.videoUrl?.startsWith('/api/media/')) {
          const fname = proj.videoUrl.replace('/api/media/', '');
          await fs.rm(path.join(MEDIA_DIR, fname), { force: true }).catch(() => {});
        }
        await fs.rm(resolveProjectAssetDir(pid), { recursive: true, force: true }).catch(() => {});
        await deleteProject(pid).catch(() => {});
      }
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  await test('Manim Slides detection, import rewrite, Python event logger, 60fps slicing, safe HTML export & path confinement', async () => {
    // 1. Detection across all starter templates and plain Scene
    for (const tpl of MANIM_SLIDE_TEMPLATES) {
      const det = detectManimSlideDeck(tpl.code);
      assert.equal(det.isSlideDeck, true, `expected ${tpl.id} to be detected as slide deck`);
      assert.equal(det.slideCount, tpl.slideCount, `slide count mismatch for ${tpl.id}`);
      assert.ok(det.slideClassNames.includes(tpl.sceneClassName));
    }
    const plainDet = detectManimSlideDeck('from manim import *\nclass Plain(Scene):\n    def construct(self):\n        self.wait(1)\n');
    assert.equal(plainDet.isSlideDeck, false);

    // 2. 1:1 line-preserving import rewrite
    const origSrc = 'from manim import *\nfrom manim_slides import Slide, ThreeDSlide\nclass Demo(Slide):\n    pass\n';
    const rewritten = rewriteManimSlidesImports(origSrc);
    assert.equal(rewritten.split('\n').length, origSrc.split('\n').length);
    assert.ok(rewritten.includes('from cdc_math_lib import Slide, ThreeDSlide'));
    assert.ok(!rewritten.includes('manim_slides'));

    // 3. Python _SlideMixin writes valid slide_events.json
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mm_selftest_slides_'));
    const createdDeckId = `selftest_deck_${Date.now().toString(36)}`;
    try {
      const eventsPath = path.join(tmpDir, 'slide_events.json');
      const pyScript = `
import ast, json, os, pathlib
src = pathlib.Path('manim_helpers/cdc_math_lib.py').read_text(encoding='utf-8')
tree = ast.parse(src)
nodes = [n for n in tree.body if isinstance(n, ast.ClassDef) and n.name in ('_SlideMixin',)]
mod = ast.Module(body=nodes, type_ignores=[])
class _Base:
    def __init__(self): self.time = 0.0
    def wait(self, d=1.0): self.time += d
    def tear_down(self): pass
    def next_section(self, name='', skip_animations=False): pass
    def play(self, *a, **kw): self.time += 0.5
ns = {'os': os, 'FadeOut': lambda *a, **kw: None, 'FadeIn': lambda *a, **kw: None, '_MM_SLIDE_EVENTS_PATH': ${JSON.stringify(eventsPath)}}
exec(compile(mod, 'cdc_math_lib.py', 'exec'), ns)
class Slide(ns['_SlideMixin'], _Base):
    pass
class DemoLesson(Slide):
    def construct(self):
        self.wait(1.0)
        self.next_slide(title='Step 1', notes='Intro note')
        self.wait(1.0)
        self.next_slide(title='Step 2', loop=True, notes='<script>alert(1)</script>')
        self.wait(1.0)
        self.next_slide(title='Step 3')
s = DemoLesson()
s.construct()
s.tear_down()
`;
      await execFileAsync('python3', ['-c', pyScript], { timeout: 15000 });
      const rawEvents = await fs.readFile(eventsPath, 'utf8');
      const parsedEvents = JSON.parse(rawEvents) as Array<{
        index: number;
        startSec: number;
        endSec: number;
        title?: string;
        notes?: string;
        loop?: boolean;
      }>;
      assert.equal(parsedEvents.length, 3);
      assert.equal(parsedEvents[0].startSec, 0);
      assert.equal(parsedEvents[0].endSec, 1);
      assert.equal(parsedEvents[0].title, 'Step 1');
      assert.equal(parsedEvents[1].loop, true);
      assert.equal(parsedEvents[2].endSec, 3);

      // 4. Real FFmpeg 60fps slicing + thumbnail + meta update + safe HTML export
      const srcMp4 = path.join(tmpDir, 'source_60.mp4');
      await execFileAsync('ffmpeg', [
        '-y', '-f', 'lavfi', '-i', 'color=c=steelblue:s=320x180:r=60:d=3.0',
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'ultrafast', srcMp4,
      ]);

      const manifest = await buildSlideDeckFromVideo({
        deckId: createdDeckId,
        sourceMp4Path: srcMp4,
        slideEvents: parsedEvents,
        code: MANIM_SLIDE_TEMPLATES[0].code,
        sceneClassName: 'DemoLesson',
        title: 'Safe <script>Deck</script>',
        orientation: '16:9',
        resolution: '720p',
        fps: 60,
      });
      assert.equal(manifest.slideCount, 3);
      assert.equal(manifest.fps, 60);

      const probeRFrameRateLocal = async (mp4: string): Promise<number> => {
        const { stdout } = await execFileAsync('ffprobe', [
          '-v', 'error', '-select_streams', 'v:0',
          '-show_entries', 'stream=r_frame_rate',
          '-of', 'default=noprint_wrappers=1:nokey=1', mp4,
        ]);
        const [num, den] = stdout.trim().split('/').map(Number);
        return den ? Math.round(num / den) : Math.round(num);
      };

      for (const slide of manifest.slides) {
        assert.ok(slide.clipFile);
        assert.ok(slide.thumbnailFile);
        const clipPath = resolveSlideMediaFile(createdDeckId, slide.clipFile!);
        assert.ok(clipPath);
        const clipFps = await probeRFrameRateLocal(clipPath!);
        assert.equal(clipFps, 60, `slide ${slide.slideNumber} must preserve 60fps`);
      }

      const updated = await updateSlideDeckMeta(createdDeckId, {
        title: 'Updated <b>Title</b>',
        slides: [{ index: 0, title: 'Hook Slide', notes: 'Ask class first' }],
      });
      assert.equal(updated?.title, 'Updated <b>Title</b>');
      assert.equal(updated?.slides[0].title, 'Hook Slide');
      assert.equal(updated?.slides[0].notes, 'Ask class first');

      const exported = await exportSlideDeckHtmlBuffer(createdDeckId);
      assert.ok(exported);
      assert.equal(exported!.embeddedMedia, true);
      assert.ok(exported!.filename.includes('_60fps_slides.html'));
      assert.ok(!exported!.html.includes('<script>alert(1)</script>'), 'script tag must be escaped');
      assert.ok(!exported!.html.includes('<b>Title</b>'), 'deck title HTML must be escaped');
      assert.ok(exported!.html.includes('data:video/mp4;base64,'));

      // 5. Strict path confinement
      assert.equal(resolveSlideMediaFile('../etc', 'passwd'), null);
      assert.equal(resolveSlideMediaFile(createdDeckId, '../manifest.json'), null);
      assert.equal(resolveSlideMediaFile(createdDeckId, 'slide_01.mp4/../../x.mp4'), null);
      assert.equal(resolveSlideMediaFile(createdDeckId, 'script.html'), null);
    } finally {
      await deleteSlideDeck(createdDeckId).catch(() => {});
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  // --- v16 TESTS (T1–T8): Narrated Slides & Voice Pause/Resume ---

  await test('v16 T1: Narrated 3-slide deck slices audio + video aligned to post-mux 4s/9s/6s timeline', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mm-v16-t1-'));
    const deckId = `selftest_v16_t1_${Date.now().toString(36)}`;
    try {
      const srcMp4 = path.join(tmpDir, 'narrated_19s.mp4');
      await execFileAsync('ffmpeg', [
        '-y',
        '-f', 'lavfi', '-i', 'color=c=navy:s=320x180:r=30:d=19.0',
        '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=44100:duration=19.0',
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'ultrafast',
        '-c:a', 'aac', '-b:a', '96k', '-shortest',
        srcMp4,
      ]);

      // Raw Manim events: 3s, 3s, 3s — post-mux stretched to 4s, 9s, 6s.
      const remapped = remapSlideEventsToPostMuxTimeline({
        slideEvents: [
          { index: 0, startSec: 0, endSec: 3, segmentIndex: 0, title: 'Intro' },
          { index: 1, startSec: 3, endSec: 6, segmentIndex: 1, title: 'Proof' },
          { index: 2, startSec: 6, endSec: 9, segmentIndex: 2, title: 'Summary' },
        ],
        rawTimeline: [
          { index: 0, startSec: 0, endSec: 3, durationSec: 3 },
          { index: 1, startSec: 3, endSec: 6, durationSec: 3 },
          { index: 2, startSec: 6, endSec: 9, durationSec: 3 },
        ],
        postMuxTimeline: [
          { index: 0, startSec: 0, endSec: 4, durationSec: 4 },
          { index: 1, startSec: 4, endSec: 13, durationSec: 9 },
          { index: 2, startSec: 13, endSec: 19, durationSec: 6 },
        ],
        totalFinalDurationSec: 19,
        narrationsBySegment: { 0: 'Intro audio', 1: 'Proof audio', 2: 'Summary audio' },
      });

      assert.equal(remapped.length, 3);
      assert.equal(remapped[0].endSec, 4);
      assert.equal(remapped[1].startSec, 4);
      assert.equal(remapped[1].endSec, 13);
      assert.equal(remapped[2].startSec, 13);
      assert.equal(remapped[2].endSec, 19);

      const deck = await buildSlideDeckFromVideo({
        deckId,
        sourceMp4Path: srcMp4,
        slideEvents: remapped,
        code: MANIM_SLIDE_TEMPLATES[0].code,
        sceneClassName: 'NarratedTest',
        title: 'Narrated 3-Slide Test',
        orientation: '16:9',
        resolution: '480p',
        fps: 30,
        hasVoiceover: true,
        voiceoverVoice: 'Kore',
        voiceoverLanguage: 'Nepali',
        voiceoverSpeed: 1.0,
        voiceoverScript: 'Intro audio Proof audio Summary audio',
      });

      assert.equal(deck.slideCount, 3);
      assert.equal(deck.hasVoiceover, true);
      assert.equal(deck.voiceoverVoice, 'Kore');
      assert.equal(deck.slides[0].notes, 'Intro audio');

      const expectedDurs = [4, 9, 6];
      for (let i = 0; i < 3; i++) {
        const clipPath = resolveSlideMediaFile(deckId, deck.slides[i].clipFile!);
        assert.ok(clipPath);
        const { stdout } = await execFileAsync('ffprobe', [
          '-v', 'error', '-show_entries', 'stream=codec_type,duration', '-of', 'json', clipPath!,
        ]);
        const info = JSON.parse(stdout) as { streams: Array<{ codec_type: string; duration?: string }> };
        const vStream = info.streams.find((s) => s.codec_type === 'video');
        const aStream = info.streams.find((s) => s.codec_type === 'audio');
        assert.ok(vStream, `slide ${i + 1} missing video stream`);
        assert.ok(aStream, `slide ${i + 1} missing audio stream`);
        const vDur = Number(vStream!.duration || 0);
        assert.ok(Math.abs(vDur - expectedDurs[i]) <= 0.15, `slide ${i + 1} duration ${vDur} vs expected ${expectedDurs[i]}`);
      }
      assert.ok(MAX_EMBEDDED_HTML_BYTES === 50 * 1024 * 1024);
      const zip = await exportSlideDeckZipBuffer(deckId);
      assert.ok(zip && zip.zipBuffer.length > 1000, 'ZIP export must succeed');
    } finally {
      await deleteSlideDeck(deckId).catch(() => {});
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  await test('v16 T2: Stretch case (3s raw animation, 8s narration) produces 8s slide and next starts at 8s', () => {
    const remapped = remapSlideEventsToPostMuxTimeline({
      slideEvents: [
        { index: 0, startSec: 0, endSec: 3, segmentIndex: 0, title: 'Stretched' },
        { index: 1, startSec: 3, endSec: 6, segmentIndex: 1, title: 'After' },
      ],
      rawTimeline: [
        { index: 0, startSec: 0, endSec: 3, durationSec: 3 },
        { index: 1, startSec: 3, endSec: 6, durationSec: 3 },
      ],
      postMuxTimeline: [
        { index: 0, startSec: 0, endSec: 8, durationSec: 8 },
        { index: 1, startSec: 8, endSec: 12, durationSec: 4 },
      ],
      totalFinalDurationSec: 12,
    });
    assert.ok(Math.abs(remapped[0].endSec - 8) < 0.01);
    assert.ok(Math.abs(remapped[1].startSec - 8) < 0.01);
    assert.ok(Math.abs(remapped[1].endSec - 12) < 0.01);
  });

  await test('v16 T3: Skipped short event (<0.2s) merges duration into previous slide and preserves original titles/notes (S4)', () => {
    const sampleCode = [
      'class Sample(Slide):',
      '    def construct(self):',
      '        self.wait(4)',
      '        self.next_slide(title="Hint 0", notes="HNote 0")',
      '        self.wait(0.1)',
      '        self.next_slide(title="Hint 1", notes="HNote 1")',
      '        self.wait(5.9)',
      '        self.next_slide(title="Hint 2", notes="HNote 2")',
    ].join('\n');
    const intervals = normalizeSlideIntervals(
      [
        { index: 0, startSec: 0, endSec: 4, title: 'First', notes: 'Note 0' },
        { index: 1, startSec: 4, endSec: 4.1, title: 'Tiny Glitch', notes: 'Note 1' },
        { index: 2, startSec: 4.1, endSec: 10, title: 'Third', notes: 'Note 2' },
      ],
      sampleCode,
      10
    );
    assert.equal(intervals.length, 2);
    assert.equal(intervals[0].title, 'First');
    assert.equal(intervals[0].notes, 'Note 0');
    assert.ok(Math.abs(intervals[0].endSec - 4.1) < 0.01, 'skipped event time must merge into previous slide');
    assert.equal(intervals[1].title, 'Third', 'following slide must keep its own title');
    assert.equal(intervals[1].notes, 'Note 2', 'following slide must keep its own notes');
  });

  await test('v16 T4: Presenter loop=True plays once with audio then switches to muted loop (S6)', () => {
    const loopRes = computeSlideEndedAction({
      slideLoop: true,
      manualLoop: false,
      autoNext: false,
      playAllActive: false,
      isLastSlide: false,
    });
    assert.equal(loopRes.type, 'loop_muted');

    const playAllRes = computeSlideEndedAction({
      slideLoop: true,
      manualLoop: false,
      autoNext: false,
      playAllActive: true,
      isLastSlide: false,
    });
    assert.equal(playAllRes.type, 'advance');

    const autoNextRes = computeSlideEndedAction({
      slideLoop: false,
      manualLoop: false,
      autoNext: true,
      playAllActive: false,
      isLastSlide: false,
    });
    assert.equal(autoNextRes.type, 'advance');
  });

  await test('v16 T5 & T6 & T8: Policy helper, chunk-level cache resume (3 chunks, fail on 3), and pause-never-falls-back', async () => {
    assert.equal(getVoiceFallbackPolicy('pause').policy, 'pause');
    assert.equal(getVoiceFallbackPolicy('pause').allowFallback, false);
    assert.equal(getVoiceFallbackPolicy('pause').renderSilent, false);
    assert.equal(getVoiceFallbackPolicy('backup').allowFallback, true);
    assert.equal(getVoiceFallbackPolicy('silent').allowFallback, false);

    // Helper: build a tiny valid 24kHz mono 16-bit PCM RIFF WAV buffer
    const makeWav = (samples = 4800) => {
      const dataSize = samples * 2;
      const buf = Buffer.alloc(44 + dataSize);
      buf.write('RIFF', 0);
      buf.writeUInt32LE(36 + dataSize, 4);
      buf.write('WAVE', 8);
      buf.write('fmt ', 12);
      buf.writeUInt32LE(16, 16);
      buf.writeUInt16LE(1, 20);
      buf.writeUInt16LE(1, 22);
      buf.writeUInt32LE(24000, 24);
      buf.writeUInt32LE(48000, 28);
      buf.writeUInt16LE(2, 32);
      buf.writeUInt16LE(16, 34);
      buf.write('data', 36);
      buf.writeUInt32LE(dataSize, 40);
      for (let i = 0; i < samples; i++) {
        buf.writeInt16LE(Math.round(Math.sin(i * 0.1) * 4000), 44 + i * 2);
      }
      return buf;
    };
    const uniqueTag = `s16_${Date.now()}`;
    const longScript = [
      `${uniqueTag} one explains the first algebraic identity clearly with steady pacing for every learner. `.repeat(10),
      `${uniqueTag} two explains the second geometric theorem clearly with steady pacing for every learner. `.repeat(10),
      `${uniqueTag} three explains the final numerical example clearly with steady pacing for every learner. `.repeat(10),
    ].join(' ');
    assert.ok(longScript.length > 2400 && longScript.length < 3400, `script length ${longScript.length} must span 3 chunks`);

    const calls: string[] = [];
    const seenModels = new Set<string>();
    let shouldFailChunk3 = true;
    clearVoiceQuotaCache();
    setGeminiTtsTestHook(async ({ chunkText, model }) => {
      calls.push(chunkText);
      seenModels.add(model);
      if (shouldFailChunk3 && calls.length >= 3) {
        const err = new Error('429 RESOURCE_EXHAUSTED daily quota limit exceeded');
        throw err;
      }
      return { wavBuffer: makeWav(4800) };
    });

    try {
      // T8 + T6 first attempt: policy='pause' must throw VoiceQuotaPausedError on chunk 3 (no fallback!)
      let caughtPause: unknown = null;
      try {
        await synthesizeVoiceoverWav({
          script: longScript,
          voiceName: 'Kore',
          voiceoverLanguage: 'English',
          voiceSpeed: 1.0,
          voiceEngine: 'gemini',
          voiceLimitPolicy: 'pause',
        });
      } catch (err) {
        caughtPause = err;
      }
      assert.ok(isVoiceQuotaPausedError(caughtPause), 'policy=pause must throw VoiceQuotaPausedError');
      const uniqueChunkCallsFirst = new Set(calls).size;
      assert.equal(uniqueChunkCallsFirst, 3, `first run must attempt exactly 3 unique chunks (got ${uniqueChunkCallsFirst})`);

      // Now simulate quota reset & resume: chunks 1 and 2 MUST hit per-chunk disk cache!
      clearVoiceQuotaCache();
      shouldFailChunk3 = false;
      const resumeCallsBefore = calls.length;
      const resumed = await synthesizeVoiceoverWav({
        script: longScript,
        voiceName: 'Kore',
        voiceoverLanguage: 'English',
        voiceSpeed: 1.0,
        voiceEngine: 'gemini',
        voiceLimitPolicy: 'pause',
      });
      const newCalls = calls.length - resumeCallsBefore;
      assert.equal(newCalls, 1, `resume must call API ONLY for chunk 3 (got ${newCalls})`);
      assert.equal(resumed.usedFallback, false);
      assert.ok(resumed.wavBuffer.length > 44);
    } finally {
      setGeminiTtsTestHook(null);
      clearVoiceQuotaCache();
    }
  });

  await test('v16 T7: Persisted voice_paused job survives reload and never stores API keys', async () => {
    const jobId = `selftest_v16_persist_${Date.now().toString(36)}`;
    const retryAtMs = computeNextPacificMidnightMs();
    try {
      assert.ok(retryAtMs > Date.now(), 'next Pacific midnight must be in the future');
      assert.ok(formatNepalTime(retryAtMs).length > 0, 'Nepal resume time label must be non-empty');
      const fakeSecret = ['AI', 'za', 'SyTESTFAKEKEYVALUE1234567890ABCD'].join('');
      await savePersistedVoiceJob({
        jobId,
        mode: 'python',
        status: 'voice_paused',
        title: 'Part 5 Test',
        sceneName: 'Part5Scene',
        codeHash: 'abc123',
        pythonCode: `KEY = "${fakeSecret}"\nclass Part5Scene(Scene): pass`,
        resolution: '720p',
        orientation: '16:9',
        includeBrandingOutro: false,
        voiceoverEnabled: true,
        voiceoverVoice: 'Kore',
        voiceoverLanguage: 'Nepali',
        voiceoverSpeed: 1.0,
        voiceLimitPolicy: 'pause',
        apiKeyEnvName: 'GEMINI_API_KEY',
        currentStage: 'voice',
        doneSentences: 4,
        totalSentences: 10,
        sentenceStatuses: [{ blockIndex: 0, sentenceIndex: 0, status: 'ok', engineUsed: 'gemini' }],
        pauseReason: `Quota failed with ${fakeSecret}`,
        isDailyQuota: true,
        retryAtMs,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });

      const loaded = await loadPersistedVoiceJob(jobId);
      assert.ok(loaded);
      assert.equal(loaded!.status, 'voice_paused');
      assert.equal(loaded!.doneSentences, 4);
      assert.equal(loaded!.retryAtMs, retryAtMs);
      assert.ok(!JSON.stringify(loaded).includes(fakeSecret), 'persisted job JSON must never contain API key values');
      const all = await loadAllPersistedVoiceJobs();
      assert.ok(all.some((r) => r.jobId === jobId));

      const est = estimateTtsCost(['One. Two. Three. Four.'], 1.0);
      assert.ok(est.sentenceCount >= 4 && est.estimatedOutputAudioTokens >= 1);
    } finally {
      await deletePersistedVoiceJob(jobId).catch(() => {});
    }
  });

  // ---------------------------------------------------------------------------
  // Update v17 Tests (F.1 – F.7)
  // ---------------------------------------------------------------------------
  await test('v17 F1: 12 scenes with ~3,000 characters pack into at most 3 voice requests in default blocks mode', () => {
    assert.equal(DEFAULT_VOICE_REQUEST_MODE, 'blocks');
    const scenes = Array.from({ length: 12 }, (_, idx) => ({
      sceneIndex: idx,
      text: `Scene ${idx + 1} explains how the slope of the tangent line approaches the derivative at a point carefully. We observe the graph and verify each step algebraically before moving on to the next example.`,
    }));
    const totalChars = scenes.reduce((a, s) => a + s.text.length, 0);
    assert.ok(totalChars >= 2200 && totalChars <= 3100, `expected ~2400-3000 chars, got ${totalChars}`);

    // Test exact 3,000-char input (12 scenes × 250 chars each = 3,000 chars)
    const exact3000Scenes = Array.from({ length: 12 }, (_, idx) => {
      const sentenceA = `Scene ${idx + 1} walks carefully through the equation and graph transformation.`;
      const sentenceB = 'Observe how both sides remain balanced as we simplify step by step.';
      const sentenceC = 'Compare this value with our earlier table entry carefully and verify the geometric meaning shown here now in full detail.';
      const combined = `${sentenceA} ${sentenceB} ${sentenceC}`;
      return { sceneIndex: idx, text: combined.slice(0, 249).trimEnd() + '.' };
    });
    const exactChars = exact3000Scenes.reduce((a, s) => a + s.text.length, 0);
    assert.ok(exactChars >= 2950 && exactChars <= 3050, `expected ~3000 chars, got ${exactChars}`);

    const blocks = packScenesIntoVoiceBlocks(exact3000Scenes, { mode: 'blocks', maxChars: VOICE_BLOCK_MAX_CHARS });
    assert.ok(blocks.length <= 3, `12 scenes / 3000 chars must use <= 3 requests, got ${blocks.length}`);
    for (const b of blocks) {
      assert.ok(b.charCount <= VOICE_BLOCK_HARD_MAX_CHARS, `block ${b.blockIndex} exceeded 1200 chars: ${b.charCount}`);
    }
    // Verify per-sentence mode produces many more requests
    const sentBlocks = packScenesIntoVoiceBlocks(exact3000Scenes, { mode: 'sentence', maxChars: VOICE_BLOCK_MAX_CHARS });
    assert.ok(sentBlocks.length >= 20, `expected sentence mode to produce >=20 requests, got ${sentBlocks.length}`);
  });

  await test('v17 F2: Sentences are never cut mid-sentence and no block exceeds 1,200 characters', () => {
    const scenes = [
      { sceneIndex: 0, text: 'First sentence ends cleanly here. Second sentence explains the Pythagorean theorem clearly.' },
      { sceneIndex: 1, text: 'नेपाली वाक्य यहाँ समाप्त हुन्छ। दोस्रो वाक्यले त्रिकोणमितिको नियम बुझाउँछ।' },
      {
        sceneIndex: 2,
        text: Array.from({ length: 45 }, (_, i) => `term ${i + 1} combines cleanly with the previous coefficient`).join(', ') + '.',
      },
    ];
    const blocks = packScenesIntoVoiceBlocks(scenes, { mode: 'blocks', maxChars: VOICE_BLOCK_MAX_CHARS });
    assert.ok(blocks.length >= 2);
    for (const b of blocks) {
      assert.ok(b.charCount <= VOICE_BLOCK_HARD_MAX_CHARS, `block exceeded 1200 chars: ${b.charCount}`);
      assert.ok(b.charCount <= VOICE_BLOCK_MAX_CHARS, `block exceeded safety limit 1100 chars: ${b.charCount}`);
    }
    // First two scenes must preserve exact complete sentences without mid-sentence cut
    const allTexts = blocks.map((b) => b.text).join('\n\n');
    assert.ok(allTexts.includes('First sentence ends cleanly here.'));
    assert.ok(allTexts.includes('Second sentence explains the Pythagorean theorem clearly.'));
    assert.ok(allTexts.includes('नेपाली वाक्य यहाँ समाप्त हुन्छ।'));
    // Oversized single sentence must split at comma/space, never mid-word
    for (const b of blocks) {
      assert.ok(!b.text.startsWith('ombines'), 'oversized sentence must not cut mid-word');
      assert.ok(!/\bco$/.test(b.text), 'oversized sentence must not cut mid-word');
    }
  });

  await test('v17 F3: FFmpeg silencedetect cuts block audio within 0.3s of real scene boundaries', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mm_selftest_v17_cut_'));
    try {
      // Build a real WAV with 3 distinct tones separated by 0.4s silence:
      // Scene 0: 0.00–2.00s (tone 2.0s) | silence 2.00–2.40s | Scene 1: 2.40–4.40s | silence 4.40–4.80s | Scene 2: 4.80–6.80s
      const makeTone = async (name: string, freq: number, dur: number) => {
        const p = path.join(tmpDir, name);
        await execFileAsync('ffmpeg', [
          '-y', '-hide_banner', '-loglevel', 'error',
          '-f', 'lavfi', '-i', `sine=frequency=${freq}:sample_rate=24000:duration=${dur}`,
          '-ac', '1', '-c:a', 'pcm_s16le', p,
        ]);
        return p;
      };
      const t1 = await makeTone('t1.wav', 440, 2.0);
      const t2 = await makeTone('t2.wav', 554, 2.0);
      const t3 = await makeTone('t3.wav', 659, 2.0);
      const sil = path.join(tmpDir, 'sil.wav');
      await fs.writeFile(sil, buildSilenceWavBuffer(0.4, 24000));
      const listPath = path.join(tmpDir, 'list.txt');
      await fs.writeFile(
        listPath,
        [`file '${t1}'`, `file '${sil}'`, `file '${t2}'`, `file '${sil}'`, `file '${t3}'`].join('\n'),
        'utf8'
      );
      const combinedPath = path.join(tmpDir, 'combined.wav');
      await execFileAsync('ffmpeg', [
        '-y', '-hide_banner', '-loglevel', 'error',
        '-f', 'concat', '-safe', '0', '-i', listPath,
        '-c:a', 'pcm_s16le', combinedPath,
      ]);
      const combinedWav = await fs.readFile(combinedPath);

      const scenes = [
        { sceneIndex: 0, text: 'A'.repeat(100) + '.' },
        { sceneIndex: 1, text: 'B'.repeat(100) + '.' },
        { sceneIndex: 2, text: 'C'.repeat(100) + '.' },
      ];
      const [block] = packScenesIntoVoiceBlocks(scenes, { mode: 'blocks', maxChars: VOICE_BLOCK_MAX_CHARS });
      const warningLogs: string[] = [];
      const cut = await cutBlockWavIntoScenes({
        blockWavBuffer: combinedWav,
        block,
        onLog: (m) => warningLogs.push(m),
      });
      assert.equal(cut.length, 3);
      // Real silence midpoints are at 2.20s and 4.60s
      assert.ok(Math.abs(cut[0].endSecInBlock - 2.2) <= 0.3, `cut 0 end ${cut[0].endSecInBlock}s not within 0.3s of 2.2s`);
      assert.ok(Math.abs(cut[1].endSecInBlock - 4.6) <= 0.3, `cut 1 end ${cut[1].endSecInBlock}s not within 0.3s of 4.6s`);
      assert.ok(cut[0].usedSilenceSnap && cut[1].usedSilenceSnap, 'expected silence snap on both boundaries');

      // Fallback test: continuous tone with NO silence must warn WITHOUT logging narration text
      const continuous = await makeTone('cont.wav', 440, 6.0);
      const contWav = await fs.readFile(continuous);
      const secretNarration = 'UNIQUE_NARRATION_MARKER_DO_NOT_LOG_98765';
      const [contBlock] = packScenesIntoVoiceBlocks([
        { sceneIndex: 0, text: secretNarration + ' first scene.' },
        { sceneIndex: 1, text: secretNarration + ' second scene.' },
      ]);
      const fbLogs: string[] = [];
      await cutBlockWavIntoScenes({ blockWavBuffer: contWav, block: contBlock, onLog: (m) => fbLogs.push(m) });
      assert.ok(fbLogs.length >= 1, 'expected fallback warning when no silence exists');
      assert.ok(fbLogs.every((l) => !l.includes(secretNarration)), 'warning log must NEVER contain narration text');
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  await test('v17 F4 & F5: 429 on block 2 of 3 pauses keeping block 1; restart reload & Resume requests only blocks 2 and 3', async () => {
    const jobId = `selftest_v17_resume_${Date.now().toString(36)}`;
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mm_selftest_v17_f4_'));
    try {
      const tonePath = path.join(tmpDir, 'block.wav');
      await execFileAsync('ffmpeg', [
        '-y', '-hide_banner', '-loglevel', 'error',
        '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=24000:duration=0.6',
        '-ac', '1', '-c:a', 'pcm_s16le', tonePath,
      ]);
      const validWav = await fs.readFile(tonePath);

      const runNonce = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const scenes = [
        { sceneIndex: 0, text: `Alpha ${runNonce} content. ` + 'Alpha block content. '.repeat(44).trim() + '.' },
        { sceneIndex: 1, text: `Beta ${runNonce} content. ` + 'Beta block content. '.repeat(44).trim() + '.' },
        { sceneIndex: 2, text: `Gamma ${runNonce} content. ` + 'Gamma block content. '.repeat(44).trim() + '.' },
      ];
      const blocks = packScenesIntoVoiceBlocks(scenes, { mode: 'blocks', maxChars: VOICE_BLOCK_MAX_CHARS });
      assert.equal(blocks.length, 3, `expected 3 blocks, got ${blocks.length}`);

      const calls: number[] = [];
      let failBlock2 = true;
      const runPass = async () => {
        for (const blk of blocks) {
          const saved = await loadJobBlockWav(jobId, blk.blockIndex);
          if (saved && !isWavBufferSilent(saved)) continue;
          const bKey = computeBlockCacheKey({ voice: 'test-v17', language: 'English', style: 'calm', text: blk.text });
          const cached = await readCachedBlockWav(bKey);
          if (cached && !isWavBufferSilent(cached)) {
            await saveJobBlockWav(jobId, blk.blockIndex, cached);
            continue;
          }
          calls.push(blk.blockIndex);
          if (blk.blockIndex === 1 && failBlock2) {
            throw new Error('429 RESOURCE_EXHAUSTED quota exceeded');
          }
          await saveJobBlockWav(jobId, blk.blockIndex, validWav);
          await writeCachedBlockWav(bKey, validWav);
        }
      };

      // Pass 1: hits 429 on block 2 (index 1); block 1 (index 0) must be saved on disk
      await assert.rejects(() => runPass(), /429/);
      assert.deepEqual(calls, [0, 1]);
      assert.deepEqual(await listJobBlockIndices(jobId), [0]);

      // Persist paused job state (simulating F5 server restart)
      await savePersistedVoiceJob({
        jobId,
        mode: 'python',
        status: 'voice_paused',
        title: 'v17 Resume Test',
        sceneName: 'TestScene',
        codeHash: 'hashv17',
        pythonCode: 'class TestScene(Scene): pass',
        resolution: '480p',
        orientation: '16:9',
        includeBrandingOutro: false,
        voiceoverEnabled: true,
        voiceoverVoice: 'rohan_male',
        voiceoverLanguage: 'English',
        voiceoverSpeed: 1.0,
        voiceLimitPolicy: 'pause',
        voiceRequestMode: 'blocks',
        dailyVoiceLimit: 10,
        currentStage: 'voice',
        doneSentences: 1,
        totalSentences: 3,
        blocksTotal: 3,
        blocksDone: 1,
        completedBlockIndices: [0],
        sentenceStatuses: [],
        voiceStatusLabel: 'Voice paused – quota',
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });

      // Reload from disk (fresh state simulating server restart)
      const reloaded = await loadPersistedVoiceJob(jobId);
      assert.ok(reloaded);
      assert.equal(reloaded!.status, 'voice_paused');
      assert.equal(reloaded!.voiceStatusLabel, 'Voice paused – quota');
      assert.deepEqual(reloaded!.completedBlockIndices, [0]);

      // Pass 2 (Resume after restart): MUST request ONLY blocks 2 & 3 (indices 1, 2)
      calls.length = 0;
      failBlock2 = false;
      await runPass();
      assert.deepEqual(calls, [1, 2], `resume must request ONLY missing blocks [1, 2], got ${JSON.stringify(calls)}`);
      assert.deepEqual(await listJobBlockIndices(jobId), [0, 1, 2]);

      // Preview with all 3 cached must report 0 uncached requests
      const prev = await previewVoiceRequestPlan(scenes, {
        mode: 'blocks',
        maxChars: VOICE_BLOCK_MAX_CHARS,
        voice: 'test-v17',
        language: 'English',
        style: 'calm',
      });
      assert.equal(prev.requestCount, 3);
      assert.equal(prev.uncachedRequestCount, 0);
    } finally {
      await deletePersistedVoiceJob(jobId).catch(() => {});
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  await test('v17 F6: Daily voice counter resets cleanly after midnight Asia/Kathmandu', async () => {
    const original = await getDailyVoiceUsage(10);
    try {
      // 2026-12-20 23:55 NPT = 2026-12-20T18:10:00Z
      const beforeMidnightMs = Date.parse('2026-12-20T18:10:00Z');
      // 2026-12-21 00:05 NPT = 2026-12-20T18:20:00Z
      const afterMidnightMs = Date.parse('2026-12-20T18:20:00Z');

      assert.equal(getKathmanduDateKey(beforeMidnightMs), '2026-12-20');
      assert.equal(getKathmanduDateKey(afterMidnightMs), '2026-12-21');
      const nextMid = computeNextKathmanduMidnightMs(beforeMidnightMs);
      assert.ok(nextMid > beforeMidnightMs && nextMid <= afterMidnightMs);

      await setDailyVoiceUsageRecord({
        dateKey: getKathmanduDateKey(beforeMidnightMs),
        usedRequests: 7,
        updatedAt: beforeMidnightMs,
      });
      const sameDay = await getDailyVoiceUsage(10, beforeMidnightMs);
      assert.equal(sameDay.usedRequests, 7);
      assert.equal(sameDay.remainingToday, 3);

      await incrementDailyVoiceUsage(2, beforeMidnightMs);
      const afterInc = await getDailyVoiceUsage(10, beforeMidnightMs);
      assert.equal(afterInc.usedRequests, 9);

      // Crossing midnight Asia/Kathmandu MUST auto-reset to 0
      const nextDay = await getDailyVoiceUsage(10, afterMidnightMs);
      assert.equal(nextDay.dateKey, '2026-12-21');
      assert.equal(nextDay.usedRequests, 0);
      assert.equal(nextDay.remainingToday, 10);
    } finally {
      await setDailyVoiceUsageRecord({
        dateKey: original.dateKey,
        usedRequests: original.usedRequests,
        updatedAt: original.updatedAt,
      }).catch(() => {});
    }
  });

  await test('v17 F7: Voice queue and persisted records never leak API keys', async () => {
    const fakeSecret = ['AI', 'za', 'SyV17SECRETQUEUEKEY9876543210XYZ'].join('');
    let addedId = '';
    try {
      const added = await addVoiceQueueItem({
        name: 'Queue Secret Scrub Test',
        requestsNeeded: 2,
        charCount: 1500,
        payload: {
          code: `KEY = "${fakeSecret}"\nclass Demo(Scene): pass`,
          apiKeyEnvName: 'GEMINI_API_KEY',
          voiceRequestMode: 'blocks',
          dailyVoiceLimit: 10,
        },
      });
      assert.equal(added.ok, true);
      addedId = added.item!.id;
      const items = await listVoiceQueue();
      const serialized = JSON.stringify(items);
      assert.ok(!serialized.includes(fakeSecret), 'voice queue must never store raw API key values');
      assert.ok(serialized.includes('[REDACTED_KEY]'), 'expected secret scrubbing placeholder');
    } finally {
      if (addedId) await removeVoiceQueueItem(addedId).catch(() => {});
    }
  });

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
})();

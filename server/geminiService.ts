import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { TTS_AUDIO_CACHE_DIR } from './storagePaths.ts';
import { normalizeTextForTts } from './nepaliTtsPronunciation.ts';
export { normalizeTextForTts };
import {
  DEFAULT_AI_CODE_PROVIDER,
  DEFAULT_ARENA_MODEL,
  DEFAULT_VOICE_ENGINE,
  DEFAULT_VOICE_SPEED,
  DEFAULT_VOICE_STUDIO_MODEL,
  STUDIO_COLOR_PALETTES,
  VOICE_PERSONAS,
  computeNextPacificMidnightMs,
  getVoiceFallbackPolicy,
  normalizeAiCodeProvider,
  normalizeArenaModel,
  normalizePaletteId,
  normalizeVoiceEngine,
  normalizeVoiceLimitPolicy,
  normalizeVoicePersona,
  normalizeVoiceSpeed,
  normalizeVoiceStudioModel,
  normalizeVoiceStudioVoice,
  type AiCodeProvider,
  type PdfPaletteId,
  type StoryboardPlan,
  type VoiceEngineId,
  type VoiceLimitPolicy,
  type VoicePersonaId,
} from '../shared/studioOptions.ts';
import {
  generateWithArena,
  getActiveAiRouting,
  isArenaConfigured,
  recordActiveAiUsage,
  runWithAiRouting,
} from './arenaService.ts';
import {
  checkVoiceStudioStatus,
  resolveVoiceStudioBaseUrl,
  synthesizeWithVoiceStudio,
} from './voiceStudioService.ts';
import {
  buildGoldenIndicesPlan,
  buildGoldenDemoPlanByTopic,
  detectTopicPlaybook,
  getAnnotationPatternId,
  lintNepaliEnglishNarration,
  synthesizeNotebookLessonPython,
  NOTEBOOK_PATTERN_META,
  TOPIC_PLAYBOOKS,
  type Annotation,
  type DetailReport,
  type ImportedNotebookResult,
  type NotebookDetailLevel,
  type NotebookPatternId,
  type NotebookSolutionPlan,
  type TeacherNote,
} from '../shared/notebookDetail.ts';
import { verifyAndFilterNotebookPlan, verifySingleAnnotation } from './notebookVerifier.ts';
import {
  analyzeManimSegments,
  evaluateScriptStudioReady,
  validatePythonSecurity,
} from './manimRunner.ts';
import {
  fixCodeWithGenerator,
  runExtendedStaticCheck,
} from '../shared/manimStaticCheck.ts';
import {
  ENGLISH_WORD_NUMBERS_RULE,
  HOOK_ACT0_SPEC,
  NO_SUBTITLES_RULE,
  TTS_NUMBER_MODE_TEST_PHRASE,
  WATERMARK_AUTOMATIC_RULE,
  convertNumbersAndMathSpeechToEnglish,
  normalizeTtsNumberMode,
  type TtsNumberMode,
} from '../shared/teachingRules.ts';
import { HOOK_LIBRARY } from '../shared/defaultPrompts.ts';

const execFileAsync = promisify(execFile);

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in AI Studio Settings > Secrets and restart the preview server from the AI Studio toolbar.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function tryGetAiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function isQuotaOrRateLimitError(msg: string): boolean {
  return /429|RESOURCE_EXHAUSTED|quota/i.test(msg);
}

export function isDailyQuotaExhausted(msg: string): boolean {
  // Per-minute RPM / TPM errors include "free_tier_requests" in quotaMetric and must NEVER be treated as 24h daily exhaustion.
  if (/PerMinute|\bRPM\b|\bTPM\b|GenerateRequestsPerMinute/i.test(msg)) {
    return false;
  }
  return /\bper\s*day\b|GenerateRequestsPerDay|RequestsPerDay|PerDayPerProject/i.test(msg);
}

function isTransientServerError(msg: string): boolean {
  return /503|UNAVAILABLE|high demand|temporarily|overloaded|500|502|504/i.test(msg);
}

function extractRetryDelayHint(msg: string): string | null {
  const match = msg.match(/Please retry in ([0-9a-zA-Z.]+)|"retryDelay"\s*:\s*"([^"]+)"/i);
  return match ? match[1] || match[2] : null;
}

export function extractRetryDelayMs(msg: string): number | null {
  const hint = extractRetryDelayHint(msg);
  if (!hint) return null;
  let totalMs = 0;
  const minMatch = hint.match(/(\d+(?:\.\d+)?)m(?![s])/i);
  if (minMatch) totalMs += Number.parseFloat(minMatch[1]) * 60_000;
  const secMatch = hint.match(/(\d+(?:\.\d+)?)s/i);
  if (secMatch) totalMs += Number.parseFloat(secMatch[1]) * 1_000;
  const msMatch = hint.match(/(\d+(?:\.\d+)?)ms/i);
  if (msMatch) totalMs += Number.parseFloat(msMatch[1]);
  if (totalMs <= 0 && /^\d+(?:\.\d+)?$/.test(hint.trim())) {
    totalMs = Number.parseFloat(hint.trim()) * 1000;
  }
  return Number.isFinite(totalMs) && totalMs > 0 ? Math.round(totalMs) : null;
}

export function formatGeminiError(err: unknown): string {
  const raw =
    err instanceof Error
      ? err.message
      : err === undefined || err === null
        ? ''
        : String(err);
  if (!raw || raw.trim() === '' || raw.trim() === 'undefined') {
    return 'Gemini AI service could not complete the request. Please try again in a moment.';
  }

  if (isQuotaOrRateLimitError(raw)) {
    if (isDailyQuotaExhausted(raw)) {
      const hint = extractRetryDelayHint(raw);
      return (
        'Gemini API daily free-tier request quota has been reached for this API key (daily quotas reset at midnight Pacific Time' +
        (hint ? `, ~${hint} remaining` : '') +
        '). Select a billing-enabled API key in Settings > Secrets, or switch to Python Code Mode to render Manim animations directly without AI calls.'
      );
    }
    const hint = extractRetryDelayHint(raw);
    return (
      'Gemini API rate limit reached' +
      (hint ? ` (retry after ~${hint})` : '') +
      '. Please wait a moment and try again, or use Python Code Mode.'
    );
  }

  if (/PERMISSION_DENIED|403|API_KEY_INVALID|API key not valid/i.test(raw)) {
    return 'Gemini API key is missing or invalid. Please check your key in the Settings > Secrets panel.';
  }

  if (isTransientServerError(raw)) {
    return 'Gemini AI service is temporarily busy. Please try again in a few seconds.';
  }

  // Try to extract inner JSON error.message if raw is a serialized API error JSON
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string } };
    if (parsed?.error?.message) {
      return parsed.error.message.split('\n')[0].slice(0, 260);
    }
  } catch {
    // Not raw JSON
  }

  return raw.slice(0, 320);
}

let verifiedModelsSet: Set<string> | null = null;
let modelVerificationPromise: Promise<Set<string>> | null = null;

export async function verifyGeminiModelsOnStartup(): Promise<{
  verified: string[];
  textModels: string[];
  ttsModels: string[];
}> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return { verified: [], textModels: [], ttsModels: [] };
  }
  if (!modelVerificationPromise) {
    modelVerificationPromise = (async () => {
      const found = new Set<string>();
      try {
        const ai = tryGetAiClient();
        if (!ai) return found;
        const pager = await withTimeout(ai.models.list({ config: { pageSize: 100 } }), 12000, 'models.list');
        for await (const m of pager) {
          const rawName = String(m?.name || '').replace(/^models\//, '').trim();
          if (rawName) found.add(rawName);
          if (found.size >= 150) break;
        }
        if (found.size > 0) {
          verifiedModelsSet = found;
          const configuredText = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'].filter((m) => found.has(m));
          const configuredTts = ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'].filter((m) => found.has(m));
          console.log(
            `[Gemini] Startup model check: ${found.size} models listed | text=[${configuredText.join(', ') || 'using fallback order'}] | tts=[${configuredTts.join(', ') || 'using fallback order'}]`
          );
        }
      } catch (err) {
        console.warn('[Gemini] Model list verification skipped:', err instanceof Error ? err.message : String(err));
      }
      return found;
    })();
  }
  const set = await modelVerificationPromise;
  const all = Array.from(set);
  return {
    verified: all,
    textModels: ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'].filter((m) => set.has(m)),
    ttsModels: ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'].filter((m) => set.has(m)),
  };
}

// Models that answered "not found / not supported" are skipped for 10 minutes so every request does not
// waste time (or fail outright) on a model ID that is not available for this API key.
const unavailableGeminiModels = new Map<string, number>();
const MODEL_UNAVAILABLE_TTL_MS = 10 * 60 * 1000;

function isModelUnavailableError(msg: string): boolean {
  return /NOT_FOUND|\b404\b|is not found|not supported for generateContent|no longer available/i.test(msg);
}

async function generateContentWithFallback(
  ai: GoogleGenAI | null,
  params: {
    contents: string | Array<Record<string, unknown>>;
    systemInstruction?: string;
    thinkingLevel?: ThinkingLevel;
    responseSchema?: Record<string, unknown>;
    perAttemptTimeoutMs?: number;
    preferCareful?: boolean;
    aiProvider?: AiCodeProvider;
    arenaModel?: string;
  }
) {
  const activeRouting = getActiveAiRouting();
  const provider: AiCodeProvider = normalizeAiCodeProvider(
    params.aiProvider ?? activeRouting?.aiProvider ?? DEFAULT_AI_CODE_PROVIDER
  );
  const arenaModel = normalizeArenaModel(
    params.arenaModel ?? activeRouting?.arenaModel ?? DEFAULT_ARENA_MODEL
  );

  if (provider === 'arena') {
    return await generateWithArena({
      contents: params.contents,
      systemInstruction: params.systemInstruction,
      responseSchema: params.responseSchema,
      model: arenaModel,
      perAttemptTimeoutMs: Math.max(60000, params.perAttemptTimeoutMs ?? 90000),
    });
  }

  if (!ai) {
    if (provider === 'auto' && isArenaConfigured()) {
      console.warn(`[AI Routing] GEMINI_API_KEY not configured; routing request to Arena LLM (${arenaModel}).`);
      return await generateWithArena({
        contents: params.contents,
        systemInstruction: params.systemInstruction,
        responseSchema: params.responseSchema,
        model: arenaModel,
        perAttemptTimeoutMs: Math.max(60000, params.perAttemptTimeoutMs ?? 90000),
      });
    }
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY (or ARENA_API_KEY for Arena LLM) in AI Studio Settings > Secrets and restart the preview server.'
    );
  }

  await verifyGeminiModelsOnStartup().catch(() => {});
  // Override the model list without editing code: GEMINI_TEXT_MODELS="model-a:thinking,model-b"
  // (append ":thinking" to models that support thinkingLevel).
  const envModels = (process.env.GEMINI_TEXT_MODELS || '')
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean)
    .map((m) => {
      const useThinking = /:thinking$/i.test(m);
      return { model: m.replace(/:thinking$/i, ''), useThinking };
    });
  const defaultCandidates: Array<{ model: string; useThinking: boolean }> = params.preferCareful
    ? [
        { model: 'gemini-4-neon', useThinking: true },
        { model: 'gemini-4-hydrogen', useThinking: true },
        { model: 'gemini-3.1-flash-lite', useThinking: false },
      ]
    : [
        { model: 'gemini-4-hydrogen', useThinking: true },
        { model: 'gemini-3.1-flash-lite', useThinking: false },
      ];
  const baseCandidates: Array<{ model: string; useThinking: boolean }> =
    envModels.length > 0 ? envModels : defaultCandidates;
  const verifiedMatching =
    envModels.length === 0 && verifiedModelsSet && verifiedModelsSet.size > 0
      ? baseCandidates.filter((c) => verifiedModelsSet!.has(c.model))
      : [];
  const modelsToTry = verifiedMatching.length > 0 ? verifiedMatching : baseCandidates;

  let lastError: unknown;
  let fatalGeminiError = false;
  const perAttemptMs = params.perAttemptTimeoutMs ?? 55000;

  const nowMs = Date.now();
  for (const [name, until] of unavailableGeminiModels) {
    if (until <= nowMs) unavailableGeminiModels.delete(name);
  }
  const availableModels = modelsToTry.filter((m) => !unavailableGeminiModels.has(m.model));
  const candidatesToTry = availableModels.length > 0 ? availableModels : modelsToTry;

  for (const candidate of candidatesToTry) {
    if (fatalGeminiError) break;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const config: Record<string, unknown> = {};
        if (params.responseSchema) {
          config.responseMimeType = 'application/json';
          config.responseSchema = params.responseSchema;
        }
        if (params.systemInstruction) {
          config.systemInstruction = params.systemInstruction;
        }
        if (candidate.useThinking && params.thinkingLevel) {
          config.thinkingConfig = { thinkingLevel: params.thinkingLevel };
        }

        const resp = await withTimeout(
          ai.models.generateContent({
            model: candidate.model,
            contents: params.contents,
            config,
          }),
          perAttemptMs,
          `Model ${candidate.model}`
        );
        recordActiveAiUsage('gemini', candidate.model);
        return resp;
      } catch (err: unknown) {
        lastError = err;
        const msg = err instanceof Error ? err.message : String(err);

        // If quota exhausted or timed out on this model, immediately break to try the fallback model
        if (isQuotaOrRateLimitError(msg) || /timed out after/i.test(msg)) {
          break;
        }

        // Retry transient 503/network errors up to 3 attempts
        if (isTransientServerError(msg) && attempt < 2) {
          const delayMs = 1500 * Math.pow(2, attempt);
          await new Promise((r) => setTimeout(r, delayMs));
          continue;
        }

        // Model ID unavailable for this key: remember it and move on to the next model instead of failing.
        if (isModelUnavailableError(msg) && candidatesToTry.length > 1) {
          unavailableGeminiModels.set(candidate.model, Date.now() + MODEL_UNAVAILABLE_TTL_MS);
          break;
        }

        fatalGeminiError = true;
        break;
      }
    }
  }

  if (provider === 'auto' && isArenaConfigured()) {
    console.warn(
      `[AI Routing] Gemini failed (${formatGeminiError(lastError)}); failing over to Arena LLM (${arenaModel}).`
    );
    return await generateWithArena({
      contents: params.contents,
      systemInstruction: params.systemInstruction,
      responseSchema: params.responseSchema,
      model: arenaModel,
      perAttemptTimeoutMs: Math.max(60000, params.perAttemptTimeoutMs ?? 90000),
    });
  }

  throw new Error(formatGeminiError(lastError));
}

export type VoiceoverVoice = VoicePersonaId | 'Charon' | 'Kore';
export type VoiceoverLanguage = 'English' | 'Nepali';
export type AppClassLevel = 'Class 8' | 'Class 9' | 'Class 10' | 'Higher Mathematics';
export type AppSubjectType =
  | 'Compulsory Mathematics'
  | 'Optional Mathematics'
  | 'Calculus & Real Analysis'
  | 'Linear Algebra & Complex';

function formatPalettePromptBlock(colorPalette?: PdfPaletteId, fallbackBg?: 'dark' | 'white'): string {
  const palId = normalizePaletteId(colorPalette, fallbackBg === 'dark' ? 'dark' : 'light');
  const pal = STUDIO_COLOR_PALETTES[palId];
  return `${pal.name} (${pal.id}, ${pal.mode} mode):
- background_color = "${pal.bg}"
- Primary Ink / Main Outlines (stroke_width=4): "${pal.primary}"
- Secondary Accent / Vectors / Curves (stroke_width=4): "${pal.secondary}"
- Construction Lines / Grids / Auxiliary Guides (stroke_width=2, muted): "${pal.construction}"
- Highlight / Angle Arcs / Focal Points: "${pal.highlight}"
- Verified Result / Area / Success Box: "${pal.result}"
- Alert / Contrast / Error Emphasis: "${pal.alert}"
- Animo Container Card Fill (fill_opacity=0.88, corner_radius=0.14): "${pal.cardFill}"
- Translucent polygon/shape shading: keep fill_opacity=0.25–0.35 so overlapping constructions remain crystal clear.`;
}

export interface GenerateAnimationParams {
  prompt: string;
  classLevel: AppClassLevel;
  subject: AppSubjectType;
  topic?: string;
  durationSec: number;
  language: string;
  complexity: 'Simple educational' | 'Detailed step-by-step';
  orientation: '16:9' | '9:16';
  backgroundColor: 'dark' | 'white';
  colorPalette?: PdfPaletteId;
  storyboard?: StoryboardPlan;
  includeHookIntro?: boolean;
  voiceoverEnabled?: boolean;
  voiceoverLanguage?: VoiceoverLanguage;
  includeBrandingOutro?: boolean;
  detailLevel?: NotebookDetailLevel;
  enabledPatterns?: NotebookPatternId[];
  teacherNotes?: TeacherNote[];
}

export interface ScenePlanStep {
  sceneNumber: number;
  title: string;
  objective: string;
  durationHintSec: number;
}

export interface OngoingPlanContext {
  prompt?: string;
  topic?: string;
  classLevel?: string;
  subject?: string;
  scenePlan?: ScenePlanStep[];
}

function formatOngoingPlanBlock(plan?: OngoingPlanContext): string {
  if (!plan) return '';
  const parts: string[] = [];
  if (plan.classLevel || plan.subject) {
    parts.push(`Level / Subject: ${[plan.classLevel, plan.subject].filter(Boolean).join(' · ')}`);
  }
  if (plan.topic) {
    parts.push(`Topic: ${plan.topic}`);
  }
  if (plan.prompt) {
    parts.push(`Ongoing Lesson Request: "${plan.prompt}"`);
  }
  if (plan.scenePlan && plan.scenePlan.length > 0) {
    const steps = plan.scenePlan
      .map((s) => `  ${s.sceneNumber}. ${s.title} (~${s.durationHintSec}s): ${s.objective}`)
      .join('\n');
    parts.push(`Ongoing Scene Plan:\n${steps}`);
  }
  return parts.length > 0 ? `\nONGOING LESSON PLAN CONTEXT:\n${parts.join('\n')}\n` : '';
}

export interface AnimationGenerationResult {
  needsClarification: boolean;
  clarificationQuestion?: string;
  topicIdentified: string;
  grade: string;
  subject: string;
  learningObjective: string;
  mathematicalObjects: string[];
  scenePlan: ScenePlanStep[];
  sceneClassName: string;
  pythonCode: string;
  suggestedFilename: string;
  voiceoverScript?: string;
  notebookPlan?: NotebookSolutionPlan;
  detailReport?: DetailReport;
}

const GENERATION_SYSTEM_INSTRUCTION = `You are a master Mathematics educator and Manim Community Edition (v0.18+/v0.22+) animator, skilled in both Nepal CDC Class 8–10 Mathematics AND university-level Higher Mathematics in the signature visual style of 3Blue1Brown (Grant Sanderson).

Your task is to interpret the educator's natural-language request and produce:
1. A concise structured lesson plan matching the requested depth:
   - For Class 8–10: align strictly with Nepal CDC Compulsory or Optional Mathematics (keep Class 8 at Basic Level Examination depth).
   - For Higher Mathematics (or advanced Calculus, Real Analysis, Linear Algebra, Complex Analysis, Differential Equations, Multivariable 3D topics): embrace rigorous, visual 3Blue1Brown-style intuition—continuous geometric morphing, ValueTracker-driven limits, Riemann rectangle refinement, matrix grid transformations, complex plane rotations, and 3D surfaces!
2. Clean, mathematically accurate, executable Manim Community Edition Python code.

CRITICAL RULES FOR MANIM CODE QUALITY & GEOMETRY ACCURACY:
1. Always import:
   from manim import *
   import numpy as np
   from cdc_math_lib import *
2. Define exactly ONE primary Scene class (subclass of Scene, LessonScene for structured Class 10 lessons with question/given_find/concept/steps/verify/summary, or ThreeDScene when 3D geometry such as Cube/Cylinder/Cone/Sphere/Prism/3D vectors/surfaces is requested). Use a clean PascalCase class name (e.g. DerivativeSecantToTangentScene).
3. Set background color at the very start of construct(self) using the requested PDF/Studio Palette (Default is Pure Classroom White "#FFFFFF" / Warm Editorial Paper "#F8F4E8" if light/unspecified, NEVER garish raw neon on light paper):
   - Always apply the exact hex colors from the supplied Palette Block (or Classic White / Warm Editorial Paper). You can also call pal = get_pdf_palette("<palette_id>") from cdc_math_lib!
   - Visual Hierarchy Rule: primary shapes/curves use stroke_width=4, muted construction/grid lines use stroke_width=2, shaded regions use translucent fill_opacity=0.25–0.35, and equation cards use animo_card(...) or SurroundingRectangle(..., fill_color=pal["card_fill"], corner_radius=0.14).
   - If a dark palette is selected ("#1C2536", "#121212", "#0D1F22"), use luminous high-contrast colors (#F4F6F8, #00E5FF, #FFD54F, #00E676, #FF5252).
4. ${HOOK_ACT0_SPEC}
   - Voice-over block 0 is the hook and must be 1–3 sentences.
   - Follow the Act 0–6 lesson order as the default structure for EVERY topic:
     Act 0 (Focus Catcher hook, 8–12s) -> Act 1 (Intuition with shapes before formulas) -> Act 2 (Continuous motion via ValueTracker) -> Act 3 (Recall formula + small worked example) -> Act 4 (Full step-by-step numerical following Rule 14 notebook order) -> Act 5 (Clean Given / To find / Solution / Therefore + Exam Tip) -> Act 6 (3-line Recap + pause-and-try practice question).
   - Group many small objects (dots, ticks, labels) into one VGroup and animate the group in a single call instead of calling Transform/FadeIn/Create inside loops.
   - Use LaggedStart(..., lag_ratio=0.12), ValueTracker + always_redraw, animo_card(...), DashedLine guides, and subtle Indicate / Circumscribe accents so every transition feels fluid with zero skipped intermediate steps.
   - ${WATERMARK_AUTOMATIC_RULE}
   - ${NO_SUBTITLES_RULE}
5. GEOMETRY, CLAMPING & LABEL ACCURACY:
   - Never overlap text labels with lines, curves, axes numbers, or other text.
   - NEVER create a Line, Angle, or Arc with zero length or zero radius! Always clamp distances and angles using cdc_math_lib helpers: safe_distance(d) (min 0.3), safe_angle(theta) (1 to 89 degrees), or safe_clamp(val, min_v, max_v). For limit-case demos (d -> 0, theta -> 90 deg), animate ValueTracker toward the clamped value and show the mathematical limit as text.
   - For triangles, use triangle_with_vertices(A, B, C, labels=("A","B","C"), stroke_color=..., text_color=...) which places vertex labels cleanly outward from the centroid.
   - Show right-angle squares ONLY when the angle is genuinely 90 degrees (dot product == 0).
   - Use angle_arc_with_label(...) for angle arcs and degree labels.
   - Keep everything comfortably inside the visible frame while FILLING the canvas generously!
      * For 9:16 PORTRAIT (frame_width = 8.0, frame_height = 14.22; visible x in [-4.0, 4.0], y in [-7.11, 7.11]):
        - Safe margins: x in [-3.5, 3.5] (7.0 units usable width), y in [-6.3, 6.3] (12.6 units usable height). Keep top-left (y > 6.9) and bottom-right (y < -6.6) clear for the corner watermark.
        - Make the primary geometric figure, axes, grid, or complex plane WIDE and bold across the portrait canvas (~5.4 to 6.6 units wide, ~75%-85% of frame width). NEVER shrink the diagram into a tiny cluster in the middle!
        - Use vertical zone stacking cleanly: Title near top (.to_edge(UP, buff=0.45)), primary diagram/axes in upper-middle (around y = +0.8 to +2.0), dynamic equation / ValueTracker readout in lower-middle (around y = -2.8 to -4.2), and theorem conclusion near bottom (.to_edge(DOWN, buff=0.45)).
        - Keep each Text under 40 chars or wrap lines cleanly, call .scale_to_fit_width(...) or fit_to_frame(grp, width_ratio=0.88, height_ratio=0.72) on anything wider.
      * For 16:9 LANDSCAPE (frame_width = 14.22, frame_height = 8.0; visible x in [-7.11, 7.11], y in [-4.0, 4.0]):
        - Safe margins: x in [-6.3, 6.3] (12.6 units usable width), y in [-3.4, 3.4] (6.8 units usable height).
        - Fill the wide horizontal canvas cleanly using a bold side-by-side split (diagram/axes on the left around x = -2.6, equations/steps on the right around x = +3.2) OR a large wide centered figure/grid (~7.5-10 units wide).
6. RUNTIME FONT PROBE & LATEX SAFETY (NEVER HARD-CODE A FONT NAME):
   - Emit MM_PART = "" on line 1, plus MM_MATH_FONT = "", def _pick_math_font(): ... probing manimpango.list_fonts(), and MATH_FONT = _pick_math_font().
   - NEVER hard-code literal font names like font="Latin Modern Roman", font="DejaVu Sans", or font="Noto Sans Devanagari". Always pass font=MATH_FONT on maths Text(...) calls and omit font= (empty default) on Devanagari/sans UI text.
   - Always emit SPEED = 1.0, PLAN = {...}, PART_BLOCKS = {...} (whenever > 6 scenes, grouping ~90-120s per chapter), _want(self, i), two-sided fit_block(self, tracker, idx), and sync_end(self) ending every with self.voiceover(...) as tr: block.
   - For algebraic equations, derivatives, integrals, limits, matrices, and complex formulas, prefer book-style Text/cdc_math_lib helpers; if MathTex is needed, use valid raw ASCII LaTeX strings ONLY with double-checked braces {} and NEVER put raw Unicode like ∪, ∩, °, ², ³, θ, π, ∠, ×, ÷, →, ε, δ, ∫, Δ inside MathTex.
   - Keep text concise and clear previous step formulas (via FadeOut or ReplacementTransform) before showing the next step so text never piles up.
7. 3D SCENES & CHARTS:
   - Use ThreeDScene ONLY when 3D geometry is required, and ONLY call self.set_camera_orientation(phi=65 * DEGREES, theta=-45 * DEGREES), self.begin_ambient_camera_rotation(rate=0.18), and self.add_fixed_in_frame_mobjects(...) inside a ThreeDScene (never inside a regular 2D Scene!).
   - In 3D scenes: use Prism(dimensions=[l, b, h]) or Cuboid(length=l, width=b, height=h), Cube(side_length=a), Cylinder(radius=r, height=h), Cone(base_radius=r, height=h), Sphere(radius=r), Torus(major_radius=R, minor_radius=r), Surface(lambda u, v: ...), Arrow3D(...).
   - CRITICAL for Polyhedron & Platonic solids (Tetrahedron, Octahedron, Dodecahedron, Icosahedron): in Manim CE v0.22 they ONLY accept edge_length=..., faces_config={"fill_color": BLUE, "fill_opacity": 0.6}, and graph_config={"vertex_config": {"resolution": (4, 3)}}. NEVER pass radius=, side_length=, color=, fill_color=, fill_opacity=, or opacity= directly to Tetrahedron(...) / Polyhedron(...) — pass styling inside faces_config={...} or call .set_color(...) after creation.
   - CRITICAL 3D morph performance rule: when morphing between Platonic solids / Polyhedra and a Sphere (or any structurally different 3D meshes), prefer FadeTransform(polyhedron, sphere) and keep Sphere(resolution=(16, 10)) and Surface(resolution=(18, 18)) so CPU Cairo 3D scenes render quickly without timing out.
   - Always use fill_opacity= (NEVER opacity=) on Manim Mobjects/VMobjects.
   - For pie charts, use cdc_pie_chart(values, labels, bg_color=...) or Sector(radius=..., start_angle=..., angle=...) (never pass outer_radius to Sector) — for histograms, use cdc_histogram(intervals, frequencies, bg_color=...) or BarChart(...).
8. HIGHER MATHEMATICS & 3BLUE1BROWN ANIMATION TECHNIQUES (cdc_math_lib + Manim CE v0.22):
   - Derivatives & Limits: Use ValueTracker + always_redraw for continuous motion! You can call higher_math_axes(...) and secant_to_tangent_rig(axes, func, x0, dx_tracker) to animate a secant line smoothly converging into the tangent line as dx_tracker animates from 2.0 to safe_distance(0.01), alongside DecimalNumber readouts.
   - Integration & Riemann Sums: Use riemann_sum_rects(axes, graph, x_range=(a, b), dx=...) and Transform(...) from coarse rectangles (dx=0.6) -> medium (dx=0.25) -> fine (dx=0.06) to show convergence to the integral! For Fundamental Theorem of Calculus, animate a sliding vertical strip using ValueTracker + always_redraw(lambda: axes.get_area(graph, x_range=[a, x_tracker.get_value()], color=TEAL, opacity=0.45)).
   - Real Analysis (ε-δ limits, Taylor series, Mean Value Theorem): Use epsilon_delta_window(axes, a, L, eps=..., delta=...) or Transform between successive Taylor polynomial plots on axes.plot(...)!
   - Linear Algebra (Matrices, Basis Vectors, Determinants, Eigenvectors): Use rig = linear_transform_basis() and animate grid warping smoothly with self.play(ApplyMatrix(matrix, rig["transform_group"], about_point=rig["origin"]), run_time=2.0)! Note: pass ONLY a 2x2 matrix like [[2, 1], [1, 2]] and ALWAYS include about_point=rig["origin"] so portrait/offset layouts warp around the grid center properly.
   - Complex Numbers & Euler's Formula: Use plane, circle = complex_plane_with_unit_circle() and ValueTracker(0) for theta with always_redraw vectors Arrow(plane.n2p(0), plane.n2p(np.exp(1j * t.get_value())), buff=0).
9. NEPAL CDC CLASS 10 CURRICULUM HELPER LIBRARY (PREFER THESE OVER HAND-BUILDING SHAPES):
   - For Class 10 Compulsory Mathematics worked problems & lessons, prefer LessonScene (with stages def question(self):, def given_find(self):, def concept(self):, def steps(self):, def verify(self):, def summary(self): calling self.setup_lesson() automatically) and cdc_math_lib zone/component helpers so layouts stay crisp and overlap-free in both 9:16 portrait and 16:9 landscape:
   - Core building blocks: portrait_zones() (header, status_strip, stage, working, caption), wrap_text(s, max_chars=40), question_card(lines, keywords, palette_id=...) with card.highlight(word), given_find_card(given, find, palette_id=...), stacked_fraction(n, d), equation_steps(lines, palette_id=...) with .reveal_step(i)/.mark(line, part)/.strikethrough(line, part), state_chips(before, after) with .animate_change(), result_box(mob, label="Answer", palette_id=...), reveal_sequence(parts), cdc_role_colors(palette_id).
   - Unit helpers (all return a VGroup with named parts positioned safely inside the zone):
     * Sets: venn_2set(nA, nB, n_both, n_universal=..., shade_region=...) & venn_3set(...) with .shade(region), set_inclusion_exclusion_steps(...), set_notation_builder(roster_items, condition_text).
     * Arithmetic: compound_interest_table(P, r, years, compounding="annual"|"semi_annual"|"tri_annual") with .reveal_row(i), growth_depreciation_chart(P, rate, years, kind="growth"|"depreciation", tracker=...), currency_flow(amount, rate, from_code, to_code), ci_vs_si_comparison(P, r, years).
     * Mensuration: solid(kind="cone"|"cylinder"|"sphere"|"hemisphere"|"pyramid"|"prism", dims=...), combined_solid(parts=[("cone", ...), ("hemisphere", ...)]), solid_net(kind, dims), cost_estimation_table(area_val, rate_val).
     * Algebra: sequence_strip(kind="AP"|"GP", a, d_or_r, n), series_sum_visual(kind, a, d_or_r, n), means_between(a, b, n, kind="AM"|"GM"), quadratic_solver(a, b, c, method="factorization"|"completing_square"|"formula"), fraction_simplifier(terms, lcm_expr, final_expr), exponential_equation(base, lhs_exp, rhs_value, rhs_exp, var, solution).
     * Geometry: same_base_between_parallels(apex_tracker=..., mode=...), construct_equal_area(kind="quad_to_triangle"|"para_to_triangle") with .reveal_steps(), circle_theorem(kind="central_inscribed"|"same_arc"|"cyclic_quad"|"tangent_radius", point_tracker=...).
     * Statistics & Probability: frequency_table(classes, freq, include_cf=..., include_midpoint=...) with .reveal_row(i), statistics_chart(classes, freq, kind="histogram"|"ogive", markers=["mean","median"]), class_interval_steps(classes, freq, stat="median"|"mean"|"mode"|"q1"|"q3"), probability_tree(stages, branches, replacement=False), bag_state(counts, removed=...) with .animate_remove(i), sample_space_grid(row_outs, col_outs, highlight_cells=...), independence_comparison(), multiplication_rule_strip(factors).
10. PACING BUDGET, DURATION & CHAPTERS:
   - Scale to durationSec. Natural pacing over brevity. Group simultaneous reveals into one play call, but never skip a step to save time. Use chapters (PART_BLOCKS) of about 2 minutes (~90–120s per chapter) whenever > 6 scenes.
   - Use run_time >= 0.5 for every animation (typically 0.8–2.2s for major Create, Write, ValueTracker.animate, and Transform calls) and concise self.wait(0.8)–self.wait(1.8) pauses so scenes stay crisp without bloat.
   - Keep object counts & loop safety healthy: prefer cached_text/VGroup reuse and avoid recreating text inside tight loops. Do NOT include a closing "Follow / Comment / Like / Share" screen inside construct(self).
11. AMBIGUITY:
   - Only set needsClarification=true if the request is truly impossible to interpret mathematically (e.g., "draw something" with zero topic).
12. VALID MANIM CE v0.22 API ONLY (NO HALLUCINATED CLASSES):
   - Use ONLY real Manim CE animations: Create, Uncreate, Write, FadeIn, FadeOut, GrowFromCenter, DrawBorderThenFill, Transform, ReplacementTransform, Indicate, Circumscribe, Rotate, MoveAlongPath, ApplyMatrix.
   - To slide an object in/out, ALWAYS use FadeIn(mob, shift=LEFT) or FadeOut(mob, shift=RIGHT) — NEVER use SlideIn, SlideOut, ZoomIn, PopIn, BounceIn, or direction= on FadeIn.
   - NEVER use legacy ManimGL names: ShowCreation (use Create), TexMobject/TextMobject (use MathTex/Text), axes.get_graph (use axes.plot).
   - Never import os, sys, subprocess, socket, requests, urllib, shutil, or read/write external files. Only manim, numpy, math, and cdc_math_lib.
13. COMPLEX ANIMATIONS & BEZIER / UPDATER SAFETY (PREVENT SHAPE MISMATCH CRASHES):
   - Structure multi-act topics into modular helper methods (def act_1_intro(self): ...) and remove/FadeOut finished mobjects (never FadeOut an object not currently on screen).
   - NEVER run Transform / ReplacementTransform / FadeTransform / Indicate / FadeOut on an always_redraw(...) or updater-attached mobject while its ValueTracker is animating in the same self.play(...) call (causes bezier.py shape mismatch or zip() crashes). Always finish animating ValueTrackers first or call .clear_updaters() before removing/replacing an updated mobject.
   - NEVER put a ValueTracker inside VGroup/Group or mix non-VMobjects into VGroup; NEVER pass an empty VGroup() or empty Text("") into Transform.
   - Use ReplacementTransform only between mobjects of the same kind (Text to Text, Line to Line). When swapping one complex multi-part diagram/panel for a structurally different one, prefer FadeOut(old_grp) followed by FadeIn(new_grp) (or TransformMatchingTex for step-by-step equations with {{...}} tokens).
   - Keep Text object creation lean using cached_text/VGroup reuse, avoid animations inside tight loops, and prefer book-style Text/cdc_math_lib helpers over heavy LaTeX compiles.
   - NUMBERS MUST BE COMPUTED, NOT TYPED: calculate every numeric answer (areas, angles, roots, quartiles, rates, etc.) in Python variables first, then insert them into Text or MathTex with Python f-strings, so the diagram, the equations and the narration always show the same correct value. Double-check each result against the problem statement before animating it.
   - For limit-case or tends-to-zero demos, clamp values with the cdc_math_lib helpers: safe_distance(d) keeps a distance >= 0.3 and safe_angle(theta_deg) keeps an angle between 1 and 89 degrees; NEVER build a Line, Angle or Arc of zero length or zero radius.
   - Keep 3D Surface grids fast and crisp (resolution=(20, 20) to (26, 26)) so multi-act 3D scenes render reliably within server time limits.
14. TEACHER-NOTEBOOK DETAIL ENGINE (D1-D16 PATTERNS) — STEP ORDER INSIDE ACT 4 NUMERICALS:
   - Follow the teacher-notebook teaching order inside worked numericals (Act 4): Question (+ alt_form D1 if applicable) -> Recall card with example -> Given/To find -> Substitution (D3) -> Bridge for hidden 1/brackets/power 1 (D5) & Shortcut card (D4) -> Procedure arrows & named operation (D6/D7/D8) -> Standard Form check (D9) -> Factor Table + Sign Rule (D11) -> Either/Or branches (D13) -> Second Method + Casio keypad strip (D10/D12) -> Link arrows (D15) -> Why This Works (D2) -> Clean Written Solution (Given, To find, Solution with exact rule names, Therefore) & Exam Tip!
   - When generating LessonScene scripts using Detail Engine helpers (circle_part, callout, shortcut_box, bridge_line, procedure_arrows, standard_tag, method_split, factor_table, keypad_strip, branches, rule_banner, link_arrow, why_chain, alt_form_box from cdc_math_lib/mm_engine), keep EVERY on-screen English text <= 40 characters per line (max 6 words for labels), NEVER use hard-coded hex strings if using palette roles via palette_id, and include Python assert statements verifying computed numbers/roots.
   - For Nepali + English narration: Nepali sentences, ALL technical terms in English (numerator, denominator, bracket, term, sign, base, LCM, cross multiplication, mid-term split, zero product rule, same base rule, etc.), operations in English (plus, minus, multiplied by, divided by, over, equals, square, to the power). ${ENGLISH_WORD_NUMBERS_RULE} NEVER use "बटा", "भागिएको", or Sanskritized words like समकोणीय त्रिभुज, कर्ण, भुजा, साध्य, योगफल, वृत्त, समीकरण, अंश, हर, कोष्ठक, आधार.`;

export async function generateManimFromPrompt(
  params: GenerateAnimationParams
): Promise<AnimationGenerationResult> {
  const detailLevel: NotebookDetailLevel = params.detailLevel || 'notebook';
  const playbookId = detectTopicPlaybook(params.prompt, params.topic);
  const playbook = TOPIC_PLAYBOOKS[playbookId];

  // Offline / Demo fallback when neither Gemini nor Arena API key is available
  const activeRouting = getActiveAiRouting();
  const canUseArena =
    activeRouting?.aiProvider === 'arena' ||
    (activeRouting?.aiProvider !== 'gemini' && isArenaConfigured());
  if (!process.env.GEMINI_API_KEY && !canUseArena) {
    const demoPlan =
      /7\^x|7\^\s*x/i.test(params.prompt)
        ? buildGoldenIndicesPlan(detailLevel)
        : buildGoldenDemoPlanByTopic(playbookId, detailLevel);
    if (params.teacherNotes?.length) {
      demoPlan.teacher_notes = [...params.teacherNotes];
    }
    const { verifiedPlan } = verifyAndFilterNotebookPlan(demoPlan, {
      enabledPatterns: params.enabledPatterns,
      language: params.voiceoverLanguage === 'Nepali' ? 'Nepali' : 'English',
    });
    const synth = synthesizeNotebookLessonPython({
      plan: verifiedPlan,
      paletteId: params.colorPalette,
    });
    const staticCheck = await evaluateScriptStudioReady(synth.code, synth.sceneClassName);
    const { report } = verifyAndFilterNotebookPlan(verifiedPlan, {
      enabledPatterns: params.enabledPatterns,
      language: params.voiceoverLanguage === 'Nepali' ? 'Nepali' : 'English',
      ...staticCheck,
      assertCount: synth.assertCount,
    });
    return {
      needsClarification: false,
      topicIdentified: verifiedPlan.topicIdentified,
      grade: verifiedPlan.grade,
      subject: verifiedPlan.subject,
      learningObjective: `Teacher-notebook lesson for ${verifiedPlan.topicIdentified}`,
      mathematicalObjects: playbook.visualPrimitives,
      scenePlan: (verifiedPlan.steps || []).map((st) => ({
        sceneNumber: st.stepNumber,
        title: st.title,
        objective: st.expression_latex,
        durationHintSec: 25,
      })),
      sceneClassName: synth.sceneClassName,
      pythonCode: synth.code,
      suggestedFilename: `${playbookId}_notebook`,
      voiceoverScript: verifiedPlan.clean_solution.therefore,
      notebookPlan: verifiedPlan,
      detailReport: report,
    };
  }

  const ai = tryGetAiClient();

  const isNepali =
    params.voiceoverLanguage === 'Nepali' || /nepali|नेपाली/i.test(params.language || '');
  const voLang: VoiceoverLanguage = isNepali ? 'Nepali' : 'English';
  const wordsPerSec = voLang === 'Nepali' ? 1.95 : 2.1;
  const targetWordCount = Math.max(24, Math.round(params.durationSec * wordsPerSec));
  const voLangInstruction =
    voLang === 'Nepali'
      ? `Write voiceoverScript and notebookPlan narrations in natural, everyday conversational Nepali (Devanagari prose, warm Nepali classroom teacher style) while keeping ALL mathematical & technical terms in clear English!
        * Block 0 is the hook (1–3 sentences) — open with a curiosity question like "के तपाईंलाई थाहा छ? ..." about the first-second motion before any title.
        * Keep technical terms in English (e.g., "numerator", "denominator", "bracket", "term", "sign", "base", "LCM", "cross multiplication", "mid-term split", "zero product rule", "same base rule", "right-angled triangle", "hypotenuse", "angle", "parallel line", "circle", "equation", "theorem", "degrees", "plus", "minus", "multiplied by", "divided by", "over", "equals", "square", "to the power").
        * ${ENGLISH_WORD_NUMBERS_RULE}
        * ${NO_SUBTITLES_RULE}
        * NEVER use "बटा", "भागिएको", or stiff Sanskritized translations like "समकोणीय त्रिभुज", "कर्ण", "भुजा", "अंश", "हर", "कोष्ठक", "आधार", "साध्य", or "समीकरण".
        * Aim for ~${targetWordCount} words covering EVERY scene, annotation, intermediate step, and final conclusion from start to finish (measured after numbers are written as English words).`
      : `Write voiceoverScript as natural, warm, conversational spoken English classroom narration covering the ENTIRE lesson continuously from the opening Act 0 hook (1–3 sentences) through every annotation and middle diagram/equation step to the final Exam Tip conclusion in ~${targetWordCount} spoken words (plain spoken words ONLY, NO LaTeX backslashes). ${ENGLISH_WORD_NUMBERS_RULE} ${NO_SUBTITLES_RULE}`;

  const levelGuidance =
    params.classLevel === 'Higher Mathematics'
      ? 'Higher Mathematics (3Blue1Brown visual style: continuous ValueTracker/always_redraw animations, grid transformations, Riemann refinements, complex plane, or 3D vectors/surfaces as appropriate)'
      : `Nepal CDC ${params.classLevel} (${params.subject})`;

  const paletteBlock = formatPalettePromptBlock(params.colorPalette, params.backgroundColor);
  const storyboardBlock = params.storyboard
    ? `\nAPPROVED STORYBOARD PLAN (Follow every scene step cleanly from hook to proof summary):
Hook Phrase: "${params.storyboard.hookPhrase}"
Learning Goal: ${params.storyboard.learningGoal}
Scenes:
${params.storyboard.scenes
  .map(
    (s) =>
      `  Scene ${s.sceneNumber} (${s.sceneType}, ${s.durationSec}s): ${s.title}
    Visual diagram: ${s.diagramType} — ${s.visualElements.join(', ')} | Formula: ${s.keyFormula} | Camera: ${s.cameraNote}
    Narration cue: "${s.narration}"`
  )
  .join('\n')}\n`
    : '';
  const hookRule =
    params.includeHookIntro !== false
      ? `- Hook Intro (Act 0, 8–12s): Start immediately with motion in the first second (never a title card first), 1–3 spoken curiosity sentences in voiceover block 0, and a visible "?" or curiosity paradox/countdown card; fade in lesson title (<=30 chars) only AFTER the question is planted.`
      : '';

  const enabledList = params.enabledPatterns?.length
    ? params.enabledPatterns.join(', ')
    : playbook.requiredPatterns.join(', ');
  const teacherNotesBlock =
    params.teacherNotes && params.teacherNotes.length > 0
      ? `\nTEACHER NOTES TO INCLUDE & NARRATE:\n${params.teacherNotes
          .map((n) => `  - Step ${n.step} (${n.kind}): "${n.text}"`)
          .join('\n')}\n`
      : '';

  const userMessage = `Teacher Request: "${params.prompt}"
Curriculum / Track Context:
- Level: ${levelGuidance}
- Subject: ${params.subject}
- Selected Topic: ${params.topic || playbook.label}
- Detail Level: ${detailLevel} (Playbook: ${playbook.label}; Target patterns: ${enabledList})
- Topic Playbook Guidance: ${playbook.topicDetailsPrompt}
- Detail Budget Rule: In notebook detail level, every step carries at least one rule_reminder (D14) and one margin_note (D16, <=40 chars per line); every mixed fraction/hidden-1 gets D4/D5; every quadratic/mid-term split includes a complete factor_table (D11); alt_forms (D1) always pair with reasons_last (D2); second_methods (D10/D12) include device name (e.g. Casio fx-991ES style) and verified values.
${teacherNotesBlock}- Target Duration: ~${params.durationSec} seconds
- Visual On-Screen Labels & Formulas: English text <= 40 chars per line, zero hard-coded hex if using palette_id roles, book-style math via cdc_math_lib/mm_engine.
- Complexity: ${params.complexity}
- Video Orientation: ${params.orientation}
- Color Palette (Apply strictly):
${paletteBlock}
${hookRule}
${storyboardBlock}- Voiceover Narration Script (${voLang}): ${voLangInstruction}

Return both the executable Manim Python code and the structured notebookSolutionJson (as a valid JSON string matching NotebookSolutionPlan with steps, annotations D1-D16, recall with worked example, alt_forms, second_methods, reasons_last, and clean_solution with exam_tip).`;

  const response = await generateContentWithFallback(ai, {
    contents: userMessage,
    systemInstruction: GENERATION_SYSTEM_INSTRUCTION,
    thinkingLevel: ThinkingLevel.MEDIUM,
    perAttemptTimeoutMs: 110000,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        needsClarification: {
          type: Type.BOOLEAN,
          description: 'True only if the request is genuinely ambiguous and cannot be animated accurately without one short clarification.',
        },
        clarificationQuestion: {
          type: Type.STRING,
          description: 'One short clarification question for the teacher if needsClarification is true.',
        },
        topicIdentified: { type: Type.STRING },
        grade: { type: Type.STRING },
        subject: { type: Type.STRING },
        learningObjective: { type: Type.STRING },
        mathematicalObjects: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
        scenePlan: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              sceneNumber: { type: Type.INTEGER },
              title: { type: Type.STRING },
              objective: { type: Type.STRING },
              durationHintSec: { type: Type.INTEGER },
            },
            required: ['sceneNumber', 'title', 'objective', 'durationHintSec'],
          },
        },
        sceneClassName: {
          type: Type.STRING,
          description: 'Exact name of the Manim Scene subclass in pythonCode.',
        },
        pythonCode: {
          type: Type.STRING,
          description: 'Complete, valid, executable Manim Community Edition Python script.',
        },
        suggestedFilename: {
          type: Type.STRING,
          description: 'Clean lowercase slug filename without extension, e.g. derivative_secant_tangent',
        },
        voiceoverScript: {
          type: Type.STRING,
          description: 'Natural start-to-end spoken teacher narration matching the scene flow, in plain spoken words without LaTeX or markdown.',
        },
        notebookSolutionJson: {
          type: Type.STRING,
          description: 'Optional JSON string matching NotebookSolutionPlan schema (recall, alt_forms, steps with annotations D1-D16, second_methods, reasons_last, clean_solution with given, to_find, solution_lines, therefore, exam_tip).',
        },
      },
      required: [
        'needsClarification',
        'topicIdentified',
        'grade',
        'subject',
        'learningObjective',
        'mathematicalObjects',
        'scenePlan',
        'sceneClassName',
        'pythonCode',
        'suggestedFilename',
        'voiceoverScript',
      ],
    },
  });

  const raw = (response.text ?? '{}').trim();
  const parsed = JSON.parse(raw) as AnimationGenerationResult & { notebookSolutionJson?: string };

  if (parsed.voiceoverScript) {
    parsed.voiceoverScript = convertNumbersAndMathSpeechToEnglish(parsed.voiceoverScript);
  }
  if (parsed.voiceoverScript) {
    const lintCheck = lintNepaliEnglishNarration(parsed.voiceoverScript, voLang);
    if (!lintCheck.passed) {
      try {
        const retry = await generateContentWithFallback(ai, {
          contents: `Rewrite this classroom voiceover script cleanly fixing these issues:\n${lintCheck.issues.join('\n')}\n\nScript:\n${parsed.voiceoverScript}\n\nKeep the exact mathematical meaning and timing, use English technical terms (numerator, denominator, bracket, term, sign, base, plus, minus, multiplied by, divided by, over, equals), and follow this rule: ${ENGLISH_WORD_NUMBERS_RULE}`,
          thinkingLevel: ThinkingLevel.LOW,
          perAttemptTimeoutMs: 35000,
        });
        const fixedVo = convertNumbersAndMathSpeechToEnglish((retry.text || '').trim());
        if (fixedVo && lintNepaliEnglishNarration(fixedVo, voLang).issues.length < lintCheck.issues.length) {
          parsed.voiceoverScript = fixedVo;
        }
      } catch {
        // Keep converted original if quick lint rewrite fails
      }
    }
  }

  let rawPlan: NotebookSolutionPlan | undefined;
  if (parsed.notebookSolutionJson) {
    try {
      const candidate = JSON.parse(parsed.notebookSolutionJson) as NotebookSolutionPlan;
      if (candidate && Array.isArray(candidate.steps)) {
        rawPlan = {
          ...candidate,
          playbookId: candidate.playbookId || playbookId,
          detail_level: detailLevel,
          enabledPatterns: params.enabledPatterns,
          teacher_notes: params.teacherNotes || candidate.teacher_notes || [],
        };
      }
    } catch {
      // Ignore malformed optional JSON
    }
  }

  if (parsed.pythonCode) {
    parsed.pythonCode = fixCodeWithGenerator(parsed.pythonCode).code;
  }

  if (rawPlan) {
    const staticCheck = await evaluateScriptStudioReady(parsed.pythonCode, parsed.sceneClassName).catch(() => undefined);
    const { verifiedPlan, report } = verifyAndFilterNotebookPlan(rawPlan, {
      enabledPatterns: params.enabledPatterns,
      language: voLang,
      ...(staticCheck || {}),
    });
    parsed.notebookPlan = verifiedPlan;
    parsed.detailReport = report;
  }

  return parsed;
}

export async function fixGeneratedManimCode(params: {
  originalPrompt: string;
  pythonCode: string;
  manimError: string;
  orientation: '16:9' | '9:16';
  backgroundColor: 'dark' | 'white';
  previousCode?: string;
  ongoingPlan?: OngoingPlanContext;
}): Promise<{ sceneClassName: string; pythonCode: string; fixSummary: string }> {
  const ai = tryGetAiClient();
  const planBlock = formatOngoingPlanBlock(params.ongoingPlan);
  const prevBlock =
    params.previousCode && params.previousCode.trim() && params.previousCode.trim() !== params.pythonCode.trim()
      ? `\nPrevious working Manim code snapshot (keep consistency with its Scene class, styling, variables, and lesson continuity where appropriate):\n\`\`\`python\n${params.previousCode.slice(0, 7000)}\n\`\`\`\n`
      : '';

  const response = await generateContentWithFallback(ai, {
    contents: `The following Manim Community Edition Python script failed during rendering.
Original request: "${params.originalPrompt}"
${planBlock}Orientation: ${params.orientation} (${params.orientation === '9:16' ? 'frame_width=8.0, frame_height=14.22 — keep wide ~5.6-6.6 units diagram inside [-3.5, 3.5]' : 'frame_width=14.22, frame_height=8.0 — safe [-6.3, 6.3] x [-3.4, 3.4]'})
Background: ${params.backgroundColor}
${prevBlock}
Failing Python code:
\`\`\`python
${params.pythonCode}
\`\`\`

Actual Manim error output:
\`\`\`
${params.manimError.slice(-3500)}
\`\`\`

Common Manim CE v0.22 fixes:
- SlideIn(m, direction=...) does not exist -> use FadeIn(m, shift=...)
- ZoomIn / PopIn -> use GrowFromCenter
- ShowCreation -> use Create
- axes.get_graph -> use axes.plot
- Tetrahedron / Octahedron / Dodecahedron / Icosahedron / Polyhedron -> ONLY accept edge_length=, faces_config={...}, graph_config={...}; NEVER pass radius=, color=, fill_color=, fill_opacity=, or opacity= directly (use faces_config={"fill_color": ..., "fill_opacity": ...} or .set_color(...) afterward).
- Cube uses side_length= (not radius=); Cone uses base_radius= (not radius=); Cylinder & Sphere use radius= (not base_radius=); all Mobjects use fill_opacity= (not opacity=).
- bezier.py interpolate / ValueError operands could not be broadcast / zip() argument shorter -> caused by Transform between mismatched VGroups/Mobjects or animating/Indicate/FadeOut on an always_redraw/updater mobject while a ValueTracker animates; replace problematic Transform with FadeOut(a) + FadeIn(b) or clear_updaters() before FadeOut, and separate ValueTracker.animate from Indicate/FadeOut into sequential self.play() calls.
- Timeout / slow 3D render (> 300s) -> NEVER pass high resolution=(30+, 30+) to Sphere/Surface/Dot3D and NEVER call raw Transform(Polyhedron, Sphere) across mismatched 3D meshes; replace with FadeTransform(poly, sphere), set Sphere(resolution=(16, 10)), Surface(resolution=(18, 18)), and graph_config={"vertex_config": {"resolution": (4, 3)}} on Polyhedra.

Diagnose the exact Manim/LaTeX/Python issue and scan the ENTIRE script top-to-bottom to fix ALL syntax, undefined-symbol, LaTeX, or Manim CE v0.22 API issues in ONE complete pass so the very next render succeeds cleanly without extra retries. Keep the ongoing lesson plan and previous code style intact.`,
    systemInstruction: GENERATION_SYSTEM_INSTRUCTION,
    thinkingLevel: ThinkingLevel.LOW,
    perAttemptTimeoutMs: 32000,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        sceneClassName: { type: Type.STRING },
        pythonCode: { type: Type.STRING },
        fixSummary: { type: Type.STRING },
      },
      required: ['sceneClassName', 'pythonCode', 'fixSummary'],
    },
  });

  const raw = (response.text ?? '{}').trim();
  return JSON.parse(raw) as { sceneClassName: string; pythonCode: string; fixSummary: string };
}

export async function suggestFixForUserCode(params: {
  pythonCode: string;
  manimError: string;
  sceneName?: string;
  previousCode?: string;
  ongoingPlan?: OngoingPlanContext;
}): Promise<{ explanation: string; suggestedCode: string; sceneClassName: string }> {
  const ai = tryGetAiClient();
  const planBlock = formatOngoingPlanBlock(params.ongoingPlan);
  const prevBlock =
    params.previousCode && params.previousCode.trim() && params.previousCode.trim() !== params.pythonCode.trim()
      ? `\nPrevious working Manim code:\n\`\`\`python\n${params.previousCode.slice(0, 7000)}\n\`\`\`\n`
      : '';

  const response = await generateContentWithFallback(ai, {
    contents: `An educator edited or pasted this Manim Community Edition script${params.sceneName ? ` (target scene: ${params.sceneName})` : ''}, and it failed to render.
STRICT PRESERVATION RULE: Fix ONLY the broken expression(s) needed for valid Manim Community Edition execution. Keep EVERY existing helper function, Scene method, construct(self) call, text, color, and animation intact — NEVER simplify construct() or replace the script with a short reproduction.
${planBlock}${prevBlock}
Current Python script:
\`\`\`python
${params.pythonCode}
\`\`\`

Manim error output:
\`\`\`
${params.manimError.slice(-3500)}
\`\`\`

Provide a clear 1-2 sentence explanation of the error and the full corrected Python code preserving every scene step.`,
    thinkingLevel: ThinkingLevel.MEDIUM,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        explanation: { type: Type.STRING },
        suggestedCode: { type: Type.STRING },
        sceneClassName: { type: Type.STRING },
      },
      required: ['explanation', 'suggestedCode', 'sceneClassName'],
    },
  });

  const raw = (response.text ?? '{}').trim();
  return JSON.parse(raw) as { explanation: string; suggestedCode: string; sceneClassName: string };
}

function extractTargetErrorLine(manimError: string, codeLines?: string[]): number | null {
  const patterns = [
    /Line\s+(\d+)\s*:/i,
    /File\s+["'][^"']*scene\.py["']\s*,\s*line\s+(\d+)/i,
    /scene\.py:(\d+)\b/i,
    /\bline\s+(\d+)\b/i,
    /(?:^|\n)\s*[│|]?\s*(\d{1,4})\s*[│|]/m,
  ];
  for (const re of patterns) {
    const m = manimError.match(re);
    if (m && Number(m[1]) > 0 && (!codeLines || Number(m[1]) <= codeLines.length)) {
      return Number(m[1]);
    }
  }
  // Fallback: locate failing function name (e.g. "in scene_q1") inside user's code
  if (codeLines && codeLines.length > 0) {
    const fnMatches = [...manimError.matchAll(/\bin\s+([A-Za-z_][A-Za-z0-9_]*)\b/g)];
    for (let k = fnMatches.length - 1; k >= 0; k--) {
      const fnName = fnMatches[k][1];
      if (!fnName || fnName === '<module>') continue;
      const defRe = new RegExp(`^\\s*def\\s+${fnName}\\s*\\(`);
      const idx = codeLines.findIndex((ln) => defRe.test(ln));
      if (idx >= 0) {
        return Math.min(codeLines.length, idx + 15);
      }
    }
  }
  return null;
}

function extractDefNames(code: string): string[] {
  const defs: string[] = [];
  const re = /^\s*def\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/gm;
  let m: RegExpExecArray | null;
  while ((m = re.exec(code)) !== null) {
    if (!defs.includes(m[1])) defs.push(m[1]);
  }
  return defs;
}

function isDestructivelySimplified(originalCode: string, candidateCode: string): string | null {
  const origDefs = extractDefNames(originalCode);
  const candDefs = new Set(extractDefNames(candidateCode));
  const droppedDefs = origDefs.filter((d) => !candDefs.has(d));
  if (droppedDefs.length >= 2) {
    return `dropped helper/scene methods (${droppedDefs.slice(0, 4).join(', ')})`;
  }
  const origNonEmpty = originalCode.split('\n').filter((l) => l.trim().length > 0).length;
  const candNonEmpty = candidateCode.split('\n').filter((l) => l.trim().length > 0).length;
  if (origNonEmpty > 35 && candNonEmpty < origNonEmpty * 0.6) {
    return `shortened script from ${origNonEmpty} to ${candNonEmpty} lines`;
  }
  return null;
}

function buildCompactScriptOutline(lines: string[]): string {
  const outline: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const trimmed = l.trim();
    if (
      /^(?:from\s+\S+\s+import|import\s+\S+|class\s+\w+|def\s+\w+)/.test(trimmed) ||
      (i < 45 && /^[A-Z_][A-Z0-9_]*\s*=/.test(trimmed))
    ) {
      outline.push(`${i + 1}: ${l}`);
    }
  }
  return outline.slice(0, 70).join('\n');
}

export async function autoCorrectUserPythonCode(params: {
  pythonCode: string;
  manimError: string;
  sceneName?: string;
  orientation: '16:9' | '9:16';
  previousCode?: string;
  ongoingPlan?: OngoingPlanContext;
}): Promise<{ sceneClassName: string; pythonCode: string; fixSummary: string }> {
  const ai = tryGetAiClient();
  const planBlock = formatOngoingPlanBlock(params.ongoingPlan);
  const codeLines = params.pythonCode.split('\n');
  const targetLine = extractTargetErrorLine(params.manimError, codeLines);

  // Fast surgical window patch for scripts (> 60 lines) with an identifiable error line or failing function:
  // finishes in a few seconds, avoids timeouts, and cannot alter unrelated planned animations or construct().
  if (codeLines.length > 60 && targetLine && targetLine <= codeLines.length) {
    const winStart = Math.max(1, targetLine - 45);
    const winEnd = Math.min(codeLines.length, targetLine + 45);
    const numberedWindow = codeLines
      .slice(winStart - 1, winEnd)
      .map((ln, idx) => `${winStart + idx} | ${ln}`)
      .join('\n');
    const outline = buildCompactScriptOutline(codeLines);
    const sceneMatch = params.pythonCode.match(/^\s*class\s+([A-Za-z_][A-Za-z0-9_]*)\s*\([^)]*Scene[^)]*\)/m);
    const detectedScene = params.sceneName || sceneMatch?.[1] || 'MainScene';

    try {
      const patchResp = await withTimeout(
        generateContentWithFallback(ai, {
          perAttemptTimeoutMs: 22000,
          contents: `Fix the error in this local slice of a ${codeLines.length}-line Manim Community Edition v0.22 script (Scene: ${detectedScene}), plus any identical/related bug inside this same window so the script passes immediately on the next check.
CRITICAL: Do NOT rewrite, simplify, or shorten the user's construct() method, helper functions, animation plan, colors, text strings, or surrounding scenes. Only fix the exact syntax/indentation/Manim issue around line ${targetLine}.
${planBlock}
Script outline (imports, constants, classes, defs — read-only context):
\`\`\`
${outline}
\`\`\`

Code window (lines ${winStart}..${winEnd}, line numbers shown before " | "):
\`\`\`python
${numberedWindow}
\`\`\`

Reported error:
\`\`\`
${params.manimError.slice(-2200)}
\`\`\`

Return a targeted replacement for lines startLine..endLine (where ${winStart} <= startLine <= endLine <= ${winEnd}). Put the exact Python lines WITHOUT the "1234 | " prefix and WITH exact leading spaces matching surrounding block indentation.`,
          systemInstruction:
            'You are a precision Python & Manim CE v0.22 patcher. Output valid JSON specifying startLine, endLine, replacementCode (preserving exact indentation, without line-number prefixes), and fixSummary.',
          thinkingLevel: ThinkingLevel.LOW,
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              startLine: { type: Type.INTEGER },
              endLine: { type: Type.INTEGER },
              replacementCode: { type: Type.STRING },
              fixSummary: { type: Type.STRING },
            },
            required: ['startLine', 'endLine', 'replacementCode', 'fixSummary'],
          },
        }),
        32000,
        'Targeted Python line patch'
      );

      const patchParsed = JSON.parse((patchResp.text ?? '{}').trim()) as {
        startLine?: number;
        endLine?: number;
        replacementCode?: string;
        fixSummary?: string;
      };
      if (
        typeof patchParsed.startLine === 'number' &&
        typeof patchParsed.endLine === 'number' &&
        typeof patchParsed.replacementCode === 'string' &&
        patchParsed.startLine >= winStart &&
        patchParsed.endLine <= winEnd &&
        patchParsed.startLine <= patchParsed.endLine
      ) {
        const repLines = patchParsed.replacementCode
          .replace(/^\d+\s*\|\s?/gm, '')
          .replace(/\r\n?/g, '\n')
          .split('\n');
        const patchedLines = [
          ...codeLines.slice(0, patchParsed.startLine - 1),
          ...repLines,
          ...codeLines.slice(patchParsed.endLine),
        ];
        const candidateCode = patchedLines.join('\n');
        if (!isDestructivelySimplified(params.pythonCode, candidateCode)) {
          return {
            sceneClassName: detectedScene,
            pythonCode: candidateCode,
            fixSummary: patchParsed.fixSummary || `Fixed issue around lines ${patchParsed.startLine}-${patchParsed.endLine}.`,
          };
        }
      }
    } catch {
      // Fall through to full-script minimal fix if windowed patch failed
    }
  }

  const prevBlock =
    params.previousCode && params.previousCode.trim() && params.previousCode.trim() !== params.pythonCode.trim()
      ? `\nPrevious working code (CRITICAL: preserve its Scene class name, camera background_color, variable definitions, and continuity if current code is an incomplete edit or missing variables/setup):\n\`\`\`python\n${params.previousCode.slice(0, 7000)}\n\`\`\`\n`
      : '';

  const runFullCorrection = async (extraStrictWarning = '') => {
    const response = await withTimeout(
      generateContentWithFallback(ai, {
        perAttemptTimeoutMs: 28000,
        contents: `Repair this Manim Community Edition v0.22 Python script${params.sceneName ? ` (target scene: ${params.sceneName})` : ''}.
STRICT PRESERVATION RULE: Make ONLY the minimal surgical changes needed to fix the reported error AND any other obvious Manim CE v0.22 / LaTeX / syntax issues across the script in ONE pass so it renders immediately without further retries. Strictly preserve EVERY existing def helper method, construct(self) step, animation, color, layout, timing, and text string — NEVER simplify construct(), NEVER drop functions, and NEVER output a short minimal reproduction.${extraStrictWarning}
Target orientation: ${params.orientation} (${params.orientation === '9:16' ? 'Portrait 8.0 x 14.22' : 'Landscape 14.22 x 8.0'}).
${planBlock}${prevBlock}
Current broken / incomplete Python code:
\`\`\`python
${params.pythonCode}
\`\`\`

Detected error / issue:
\`\`\`
${params.manimError.slice(-3000)}
\`\`\`

Rules:
- Keep EVERY helper function and EVERY call inside construct(self) intact unless fixing a buggy line.
- Keep ALL embedded narration intact 100% verbatim (\`# Narration:\`, \`# Voiceover:\`, \`# VO:\`, \`VoiceoverScene\`, \`with self.voiceover(...)\`, \`self.narrate(...)\`, \`narration = "..."\`).
- If previous working code is provided, recover any missing helper functions, variable definitions, camera background, or Scene class name from it when referenced or missing in current code, and ensure the repaired script completes the ongoing plan cleanly without inventing an unrelated topic.
- Add missing \`from manim import *\`, \`import numpy as np\`, \`from cdc_math_lib import *\`.
- Fix syntax/indentation errors, unclosed parentheses/quotes, missing colons.
- Wrap orphan animation code in the target/previous Scene class (or \`AutoCorrectedScene\`).
- Remove or fix invalid keyword arguments, replace ShowCreation->Create, TexMobject->MathTex, TextMobject->Tex, axes.get_graph->axes.plot, FadeIn/Out(direction=)->shift=, opacity=->fill_opacity=.
- If \`subprocess\` or \`shutil\` is used only for font detection, replace ONLY that font helper with \`manimpango.list_fonts()\` while keeping the rest of the script intact.
- Never import subprocess, socket, requests, urllib, or use os.system/eval/exec.

Return the complete executable Python script (with ALL original methods and construct() steps preserved), the exact Scene class name, and a brief 1-sentence fix summary.`,
        systemInstruction:
          'You are a Manim Community Edition v0.22 Python debugging specialist. Return valid JSON matching the schema with complete executable Python code that makes only minimal fixes while preserving 100% of existing methods and construct() scenes.',
        thinkingLevel: ThinkingLevel.LOW,
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            sceneClassName: { type: Type.STRING },
            pythonCode: { type: Type.STRING },
            fixSummary: { type: Type.STRING },
          },
          required: ['sceneClassName', 'pythonCode', 'fixSummary'],
        },
      }),
      45000,
      'Python code auto-correction'
    );
    const raw = (response.text ?? '{}').trim();
    return JSON.parse(raw) as { sceneClassName: string; pythonCode: string; fixSummary: string };
  };

  const firstResult = await runFullCorrection();
  const simplifiedReason = isDestructivelySimplified(params.pythonCode, firstResult.pythonCode || '');
  if (!simplifiedReason) {
    return firstResult;
  }

  // Retry once with explicit warning if the model gutted construct() or dropped helper methods
  const retryResult = await runFullCorrection(
    `\nCRITICAL RETRY WARNING: Your previous attempt ${simplifiedReason}. That is STRICTLY FORBIDDEN. Return the FULL ${codeLines.length}-line script with ALL existing def functions and ALL lines in construct(self) kept intact, changing ONLY the broken line(s)!`
  );
  if (!isDestructivelySimplified(params.pythonCode, retryResult.pythonCode || '')) {
    return retryResult;
  }

  throw new Error(
    `Auto-fix declined an unsafe rewrite that ${simplifiedReason}. Fix the reported line directly or click Clear Code and re-paste.`
  );
}

export async function refineManimAnimation(params: {
  originalPrompt: string;
  currentCode: string;
  refinementInstruction: string;
  orientation: '16:9' | '9:16';
  backgroundColor: 'dark' | 'white';
  colorPalette?: PdfPaletteId;
  classLevel?: AppClassLevel;
  subject?: AppSubjectType;
  ongoingPlan?: OngoingPlanContext;
}): Promise<{
  sceneClassName: string;
  pythonCode: string;
  changeSummary: string;
  scenePlan: ScenePlanStep[];
}> {
  const ai = tryGetAiClient();
  const planBlock = formatOngoingPlanBlock(params.ongoingPlan);
  const paletteBlock = formatPalettePromptBlock(params.colorPalette, params.backgroundColor);

  const response = await generateContentWithFallback(ai, {
    contents: `Original mathematical request: "${params.originalPrompt}"
Teacher's refinement instruction: "${params.refinementInstruction}"
${planBlock}Target orientation: ${params.orientation} (${params.orientation === '9:16' ? 'Portrait frame 8.0 x 14.22: fill ~80% width (5.6-6.6 units) with vertical stacking' : 'Landscape frame 14.22 x 8.0: bold wide or side-by-side layout'})
Active Color Palette:
${paletteBlock}

Current Manim Python code:
\`\`\`python
${params.currentCode}
\`\`\`

Modify the Manim Community Edition code to apply the educator's refinement instruction while strictly preserving the original mathematical objective and accuracy. ${NO_SUBTITLES_RULE} ${ENGLISH_WORD_NUMBERS_RULE}`,
    systemInstruction: GENERATION_SYSTEM_INSTRUCTION,
    thinkingLevel: ThinkingLevel.MEDIUM,
    perAttemptTimeoutMs: 100000,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        sceneClassName: { type: Type.STRING },
        pythonCode: { type: Type.STRING },
        changeSummary: { type: Type.STRING },
        scenePlan: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              sceneNumber: { type: Type.INTEGER },
              title: { type: Type.STRING },
              objective: { type: Type.STRING },
              durationHintSec: { type: Type.INTEGER },
            },
            required: ['sceneNumber', 'title', 'objective', 'durationHintSec'],
          },
        },
      },
      required: ['sceneClassName', 'pythonCode', 'changeSummary', 'scenePlan'],
    },
  });

  const raw = (response.text ?? '{}').trim();
  return JSON.parse(raw) as {
    sceneClassName: string;
    pythonCode: string;
    changeSummary: string;
    scenePlan: ScenePlanStep[];
  };
}

export function getOutroVoiceoverScript(language: VoiceoverLanguage): string {
  if (language === 'Nepali') {
    return "Math's Stuff लाई follow गर्नुहोस्! भिडियो मन परे comment, like अनि share गर्न नबिर्सनुहोला!";
  }
  return "Follow Math's Stuff! Leave a comment, hit like, and share this lesson!";
}

function extractCodeSpokenHints(code: string, maxLabels = 8): {
  labels: string[];
  visualHint: string;
  hasTransform: boolean;
  hasHighlight: boolean;
} {
  const labels: string[] = [];
  const textRegex = /\bText\s*\(\s*r?(["'])([^"'\n]{2,70})\1/g;
  let m: RegExpExecArray | null;
  while ((m = textRegex.exec(code)) !== null && labels.length < maxLabels) {
    const snippet = m[2].replace(/\s+/g, ' ').trim();
    if (snippet && !labels.includes(snippet)) {
      labels.push(snippet);
    }
  }
  const hasTriangle = /\b(Polygon|Triangle)\b/.test(code);
  const hasCircle = /\bCircle\b/.test(code);
  const hasAxes = /\b(Axes|ThreeDAxes|NumberPlane|BarChart|Surface)\b/.test(code);
  const hasEquation = /\b(MathTex|Tex)\b/.test(code);
  const hasTransform = /\b(Transform|ReplacementTransform|TransformMatchingTex|ApplyMatrix|Rotate|MoveAlongPath)\b/.test(code);
  const hasHighlight = /\b(Indicate|Circumscribe|Flash|animo_card|SurroundingRectangle)\b/.test(code);

  const visualHint = hasTriangle
    ? 'triangle geometry'
    : hasCircle
    ? 'circle geometry'
    : hasAxes
    ? 'coordinate graph'
    : hasEquation
    ? 'mathematical equations'
    : 'step-by-step diagram';

  return { labels, visualHint, hasTransform, hasHighlight };
}

function buildDeterministicScriptFromCode(
  code: string,
  topic: string | undefined,
  voLang: VoiceoverLanguage
): string {
  const cleanTitle = (topic || 'Mathematics Animation').replace(/[_-]+/g, ' ').trim();
  const { labels, visualHint, hasTransform, hasHighlight } = extractCodeSpokenHints(code, 8);
  const heading = labels[0] || cleanTitle;
  const middleLabels = labels.slice(1, -1);
  const finalLabel = labels.length > 1 ? labels[labels.length - 1] : '';

  if (voLang === 'Nepali') {
    const parts = [
      `आज हामी ${heading} को concept र यसको visual proof लाई सुरु देखि अन्त्यसम्म step by step बुझ्नेछौं।`,
      middleLabels.length > 0
        ? `यो ${visualHint} मा पहिले ${middleLabels.slice(0, 3).join(', ')} कसरी जोडिन्छन् र प्रत्येक step कसरी अगाडि बढ्छ ध्यान दिएर हेर्नुहोस्।`
        : `यो ${visualHint} ले बीचका मुख्य steps र relationship लाई स्पष्टसँग देखाउँछ।`,
      hasTransform
        ? `यहाँ figure र equation एक रूपबाट अर्को रूपमा transform हुँदै जाँदा मुख्य mathematical relation प्रष्ट हुन्छ।`
        : `प्रत्येक construction ले अर्को formula तर्फ सीधा बाटो देखाउँछ।`,
      finalLabel
        ? `अन्त्यमा हामी ${finalLabel} को मुख्य निष्कर्षमा पुग्छौं, जसले यो पूरा theorem लाई प्रमाणित गर्छ।`
        : `यसरी सुरु देखि अन्तिम निष्कर्षसम्म यो पूरा mathematical concept सजिलै स्पष्ट हुन्छ।`,
    ];
    return parts.join(' ');
  }

  const parts = [
    `Let us explore ${heading} step by step from the opening setup all the way to the final result.`,
    middleLabels.length > 0
      ? `Follow along through the middle of the ${visualHint} as we examine ${middleLabels.slice(0, 3).join(', ')} and see how each piece connects.`
      : `Watch carefully through the middle steps as the ${visualHint} builds each geometric and algebraic relationship.`,
    hasTransform
      ? `Notice how each transformation smoothly reshapes the diagram and equation to reveal why the rule holds.`
      : hasHighlight
      ? `Pay close attention to the highlighted terms that link every intermediate step together.`
      : `Every labeled construction leads naturally to the next step in the derivation.`,
    finalLabel
      ? `Finally, everything comes together in ${finalLabel}, giving us the complete mathematical conclusion.`
      : `Putting all of these steps together completes the full mathematical proof clearly.`,
  ];
  return parts.join(' ');
}

function buildSegmentFallbackNarration(
  seg: VoiceoverSceneSegmentInput,
  totalSegs: number,
  voLang: VoiceoverLanguage
): string {
  const { labels, visualHint, hasTransform, hasHighlight } = extractCodeSpokenHints(seg.codeExcerpt, 4);
  const isFirst = seg.index === 0;
  const isLast = seg.index === totalSegs - 1;
  const focus = labels[0] || seg.label.replace(/[_-]+/g, ' ').trim();

  if (voLang === 'Nepali') {
    if (isFirst) {
      return `यहाँ ${focus} बाट सुरु गरौं। यो ${visualHint} ले आजको मुख्य mathematical idea को आधार तयार पार्छ।`;
    }
    if (isLast) {
      return `अन्तिम step मा ${focus} हेर्नुहोस्। अघिल्ला सबै steps मिलेर यही अन्तिम mathematical निष्कर्ष पूरा हुन्छ।`;
    }
    if (hasTransform) {
      return `अब बीचको यो महत्वपूर्ण step मा ${focus} कसरी transform भएर अर्को रूप लिन्छ ध्यान दिएर हेर्नुहोस्।`;
    }
    if (hasHighlight) {
      return `यहाँ highlight गरिएको ${focus} ले formula र figure बीचको मुख्य सम्बन्ध स्पष्ट देखाउँछ।`;
    }
    return `अर्को step मा ${focus} थपिँदा ${visualHint} कसरी अगाडि बढ्छ हेर्नुहोस्।`;
  }

  if (isFirst) {
    return `Let us begin with ${focus}, setting up the core visual foundation for this lesson.`;
  }
  if (isLast) {
    return `Finally, look at ${focus}, which brings all earlier steps together into the concluding result.`;
  }
  if (hasTransform) {
    return `Now in this middle step, watch how ${focus} transforms smoothly to reveal the next mathematical relationship.`;
  }
  if (hasHighlight) {
    return `Notice the highlighted step around ${focus}, connecting our setup directly to the main formula.`;
  }
  return `Moving through the next part of the ${visualHint}, observe how ${focus} advances the derivation step by step.`;
}

function countSpokenWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export async function generateVoiceoverScriptForCode(params: {
  code: string;
  topic?: string;
  targetDurationSec: number;
  voiceoverLanguage?: VoiceoverLanguage;
}): Promise<string> {
  const voLang: VoiceoverLanguage = params.voiceoverLanguage === 'Nepali' ? 'Nepali' : 'English';
  try {
    const ai = tryGetAiClient();
    const totalSec = Math.max(8, Math.round(params.targetDurationSec));
    // Crisp study-explanation pace (~2.15-2.35 words/sec)
    const wordsPerSec = voLang === 'Nepali' ? 2.15 : 2.35;
    const targetWords = Math.max(24, Math.round(totalSec * wordsPerSec));

    const langPrompt =
      voLang === 'Nepali'
        ? `Write the narration in natural, everyday conversational Nepali (Devanagari prose, like an engaging Nepali math teacher explaining clearly for study) while keeping ALL mathematical & technical terms in English!
- Keep technical math terms in clear English words (e.g., "triangle", "right-angled triangle", "hypotenuse", "angle", "parallel", "circle", "square", "equation", "formula", "theorem", "degrees", "plus", "equals", "area", "volume", "sum", "factor").
- ${ENGLISH_WORD_NUMBERS_RULE}
- NEVER translate technical math terms into stiff Sanskritized Nepali words like "त्रिभुज", "कर्ण", "भुजा", "साध्य", "योगफल", "वृत्त", or "समीकरण".
- Example style: "यहाँ right-angled triangle हेर्नुहोस्। Pythagoras theorem अनुसार, hypotenuse c को square भनेको a square plus b square सँग equal हुन्छ।"`
        : `Write the narration in a crisp, warm, engaging conversational spoken English style like a confident mathematics teacher guiding students step by step. ${ENGLISH_WORD_NUMBERS_RULE}`;

    const response = await withTimeout(
      generateContentWithFallback(ai, {
        contents: `Write a continuous, complete start-to-end classroom study-explanation voiceover script for this Manim mathematics animation.
Topic: ${params.topic || 'Mathematics Animation'}
Target Study Pace Duration: ~${totalSec} seconds (MUST write ~${targetWords} spoken words covering beginning, every middle step, AND final mathematical conclusion — NEVER stop after the intro!).
${langPrompt}

CRITICAL RULES:
- Narrate EVERY visual step across the entire construct(self) in exact chronological order from start to end — there must be NO silent middle sections!
- Cover ONLY the mathematical steps shown in the Manim script below — do NOT add any "Follow / Comment / Like / Share" outro sentence because the outro has its own separate audio clip.
- ${ENGLISH_WORD_NUMBERS_RULE}
- Pure spoken plain text ONLY (no timestamps, no stage directions, no markdown, no LaTeX backslashes, no raw symbols like ^2 or ∠).

Manim script:
\`\`\`python
${params.code.slice(0, 9000)}
\`\`\``,
        thinkingLevel: ThinkingLevel.LOW,
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            voiceoverScript: { type: Type.STRING },
          },
          required: ['voiceoverScript'],
        },
      }),
      28000,
      'Voiceover script generation'
    );

    const raw = (response.text ?? '{}').trim();
    const parsed = JSON.parse(raw) as { voiceoverScript?: string };
    const text = (parsed.voiceoverScript || '').trim();
    if (text) {
      // If Gemini only wrote a short intro on a longer video, enrich it with deterministic full-script body/conclusion
      if (totalSec >= 18 && countSpokenWords(text) < Math.round(targetWords * 0.42)) {
        const extra = buildDeterministicScriptFromCode(params.code, params.topic, voLang);
        return `${text} ${extra}`.trim();
      }
      return text;
    }
  } catch {
    // Graceful zero-quota / timeout fallback when Gemini script generation hits limit
  }
  return buildDeterministicScriptFromCode(params.code, params.topic, voLang);
}

export interface VoiceoverSceneSegmentInput {
  index: number;
  label: string;
  estimatedDurationSec: number;
  codeExcerpt: string;
}

export interface VoiceoverSceneSegmentNarration {
  index: number;
  narration: string;
}

export async function generateSegmentedVoiceoverForCode(params: {
  code: string;
  segments: VoiceoverSceneSegmentInput[];
  topic?: string;
  voiceoverLanguage?: VoiceoverLanguage;
}): Promise<VoiceoverSceneSegmentNarration[]> {
  const voLang: VoiceoverLanguage = params.voiceoverLanguage === 'Nepali' ? 'Nepali' : 'English';
  const ai = tryGetAiClient();
  const wordsPerSec = voLang === 'Nepali' ? 2.15 : 2.35;

  const langPrompt =
    voLang === 'Nepali'
      ? `Write each segment in natural, everyday conversational Nepali (Devanagari prose, like a clear, engaging Nepali math teacher explaining concisely so students grasp every step) while keeping ALL mathematical & technical terms in English!
- Keep technical math terms in clear English words (e.g., "quartile", "median", "percentage", "data", "triangle", "right-angled triangle", "hypotenuse", "angle", "circle", "equation", "formula", "theorem", "degrees", "plus", "equals", "area", "sum").
- ${ENGLISH_WORD_NUMBERS_RULE}
- NEVER translate technical math terms into stiff Sanskritized Nepali words like "चतुर्थांश", "त्रिभुज", "कर्ण", "भुजा", "साध्य", "योगफल", "वृत्त", or "समीकरण".`
      : `Write each segment in warm, crisp, engaging spoken English like a confident mathematics teacher explaining clearly for deep student understanding. ${ENGLISH_WORD_NUMBERS_RULE}`;

  const segmentTargetWords = params.segments.map((s) =>
    Math.max(12, Math.round(Math.max(4, s.estimatedDurationSec || 5) * wordsPerSec))
  );

  const segmentBlocks = params.segments
    .map(
      (s, i) =>
        `=== SEGMENT ${s.index} (${s.label}, visual ~${Math.max(3, Math.round(s.estimatedDurationSec))}s, TARGET ~${segmentTargetWords[i]} spoken words) ===\n\`\`\`python\n${s.codeExcerpt}\n\`\`\``
    )
    .join('\n\n');

  const response = await withTimeout(
    generateContentWithFallback(ai, {
      contents: `Write a continuous, scene-aligned classroom voiceover broken into exact segments from START to END matching every single visual segment below.
Topic: ${params.topic || 'Mathematics Animation'}
${langPrompt}

CRITICAL ALIGNMENT & FULL-COVERAGE RULES:
- Return exactly ${params.segments.length} segments (indices 0 to ${params.segments.length - 1}), ONE for EVERY segment below in exact order — NEVER leave any middle or later segment short, empty, or skipped!
- Hit each segment's TARGET spoken word count (listed in each header) so spoken explanation runs smoothly from the beginning intro, through ALL middle animations/equations, right up to the final conclusion with ZERO silent middle gaps!
- Each segment's narration must explain what is visibly drawn/animated/highlighted in THAT specific segment's code excerpt so audio and visuals stay locked together.
- ${ENGLISH_WORD_NUMBERS_RULE}
- For the final segment (index ${params.segments.length - 1}), end with a clear summary/conclusion of the mathematical result. Do NOT add any "Follow / Comment / Like / Share" outro sentence (the outro has its own separate audio clip).
- Pure spoken plain text ONLY (no timestamps, no bullet points, no markdown, no LaTeX backslashes, no raw symbols like ^2 or ∠ — say "square", "percent", "degrees").

Visual segments in exact execution order:
${segmentBlocks}`,
      thinkingLevel: ThinkingLevel.LOW,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          segments: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                index: { type: Type.INTEGER },
                narration: { type: Type.STRING },
              },
              required: ['index', 'narration'],
            },
          },
        },
        required: ['segments'],
      },
    }),
    35000,
    'Scene-aligned voiceover script generation'
  );

  const raw = (response.text ?? '{}').trim();
  const parsed = JSON.parse(raw) as { segments?: VoiceoverSceneSegmentNarration[] };
  const list = Array.isArray(parsed.segments) ? parsed.segments : [];
  if (list.length === 0) {
    throw new Error('Empty segmented voiceover script returned.');
  }

  const initialResults = params.segments.map((seg, i) => {
    const matched = list.find((item) => item.index === seg.index) ?? list[i];
    const cleanText = (matched?.narration || '').replace(/\s+/g, ' ').trim();
    return {
      index: seg.index,
      narration: cleanText,
    };
  });

  // Auto-expand any under-narrated middle/end segments so long middle sections never fall silent
  const underNarratedIndices = initialResults
    .map((item, i) => ({
      i,
      seg: params.segments[i],
      target: segmentTargetWords[i],
      words: countSpokenWords(item.narration),
    }))
    .filter((x) => x.words < Math.max(8, Math.round(x.target * 0.45)));

  if (underNarratedIndices.length > 0) {
    try {
      const expandBlocks = underNarratedIndices
        .map(
          (x) =>
            `=== SEGMENT ${x.seg.index} (${x.seg.label}, visual ~${Math.max(4, Math.round(x.seg.estimatedDurationSec))}s, NEED ~${x.target} spoken words) ===\nCurrent draft: "${x.seg.index < initialResults.length ? initialResults[x.i].narration : ''}"\n\`\`\`python\n${x.seg.codeExcerpt}\n\`\`\``
        )
        .join('\n\n');

      const expandResp = await withTimeout(
        generateContentWithFallback(ai, {
          contents: `Expand these under-narrated animation segments for "${params.topic || 'Mathematics Animation'}" so there are NO silent gaps in the middle or end of the video.
${langPrompt}
Return full, rich spoken narration (~target words shown) explaining every equation, label, and visual movement in each segment's code. Pure spoken prose only, no markdown or LaTeX backslashes, no Follow/Like/Share outro words.

${expandBlocks}`,
          thinkingLevel: ThinkingLevel.LOW,
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              segments: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    index: { type: Type.INTEGER },
                    narration: { type: Type.STRING },
                  },
                  required: ['index', 'narration'],
                },
              },
            },
            required: ['segments'],
          },
        }),
        22000,
        'Voiceover segment expansion'
      );
      const expParsed = JSON.parse((expandResp.text ?? '{}').trim()) as {
        segments?: VoiceoverSceneSegmentNarration[];
      };
      for (const exp of expParsed.segments || []) {
        const cleanExp = (exp?.narration || '').replace(/\s+/g, ' ').trim();
        const pos = initialResults.findIndex((r) => r.index === exp.index);
        if (pos >= 0 && countSpokenWords(cleanExp) > countSpokenWords(initialResults[pos].narration)) {
          initialResults[pos].narration = cleanExp;
        }
      }
    } catch {
      // Keep initial + deterministic enrichment below if expansion call fails
    }
  }

  return initialResults.map((item, i) => {
    const seg = params.segments[i];
    const minRequiredWords = Math.max(7, Math.round(segmentTargetWords[i] * 0.35));
    let finalNarration = item.narration;
    if (!finalNarration || countSpokenWords(finalNarration) < minRequiredWords) {
      const contextual = buildSegmentFallbackNarration(seg, params.segments.length, voLang);
      finalNarration = finalNarration ? `${finalNarration} ${contextual}` : contextual;
    }
    return {
      index: seg.index,
      narration: finalNarration,
    };
  });
}

export function getWavDurationSec(wavBuf: Buffer): number {
  if (!wavBuf || wavBuf.length < 44) return 0;
  try {
    if (wavBuf.subarray(0, 4).toString('ascii') === 'RIFF') {
      const byteRate = wavBuf.readUInt32LE(28);
      if (byteRate > 0) {
        // Locate 'data' chunk if extended header exists
        let offset = 12;
        while (offset + 8 <= wavBuf.length) {
          const chunkId = wavBuf.subarray(offset, offset + 4).toString('ascii');
          const chunkSize = wavBuf.readUInt32LE(offset + 4);
          if (chunkId === 'data') {
            return chunkSize / byteRate;
          }
          offset += 8 + chunkSize + (chunkSize % 2);
        }
        return (wavBuf.length - 44) / byteRate;
      }
    }
  } catch {
    // Fallback below
  }
  return 0;
}

function ensureRiffWavBuffer(rawBuf: Buffer, mimeType?: string): Buffer {
  if (rawBuf.length >= 12 && rawBuf.subarray(0, 4).toString('ascii') === 'RIFF') {
    return rawBuf;
  }
  const mt = (mimeType || '').toLowerCase();
  if (!mt || mt.includes('pcm') || mt.includes('l16')) {
    const rateMatch = mt.match(/rate=(\d+)/);
    const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000;
    const numChannels = 1;
    const bitsPerSample = 16;
    const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
    const blockAlign = (numChannels * bitsPerSample) / 8;
    const header = Buffer.alloc(44);
    header.write('RIFF', 0, 'ascii');
    header.writeUInt32LE(36 + rawBuf.length, 4);
    header.write('WAVE', 8, 'ascii');
    header.write('fmt ', 12, 'ascii');
    header.writeUInt32LE(16, 16);
    header.writeUInt16LE(1, 20);
    header.writeUInt16LE(numChannels, 22);
    header.writeUInt32LE(sampleRate, 24);
    header.writeUInt32LE(byteRate, 28);
    header.writeUInt16LE(blockAlign, 32);
    header.writeUInt16LE(bitsPerSample, 34);
    header.write('data', 36, 'ascii');
    header.writeUInt32LE(rawBuf.length, 40);
    return Buffer.concat([header, rawBuf]);
  }
  return rawBuf;
}

function pickNeuralEdgeVoice(
  voiceName: VoiceoverVoice,
  lang?: VoiceoverLanguage
): { voice: string; pitch: string; rate: string } {
  const spec = VOICE_PERSONAS[normalizeVoicePersona(voiceName)];
  return {
    voice: lang === 'Nepali' ? spec.edgeNepaliVoice : spec.edgeEnglishVoice,
    pitch: spec.edgePitch,
    rate: spec.edgeRate,
  };
}

export function splitScriptIntoTtsChunks(cleanScript: string, maxChars = 420): string[] {
  const trimmed = cleanScript.trim();
  if (!trimmed) return [];
  if (trimmed.length <= maxChars) return [trimmed];
  const normalized = trimmed.replace(/\s+/g, ' ').trim();
  if (!normalized) return [];
  if (normalized.length <= maxChars) return [normalized];

  const sentences = normalized
    .split(/(?<=[.!?।])\s+/u)
    .map((s) => s.trim())
    .filter(Boolean);

  const rawUnits: string[] = [];
  for (const sentence of sentences) {
    if (sentence.length <= maxChars) {
      rawUnits.push(sentence);
      continue;
    }
    const clauses = sentence
      .split(/(?<=[,;:])\s+/)
      .map((c) => c.trim())
      .filter(Boolean);
    for (const clause of clauses) {
      if (clause.length <= maxChars) {
        rawUnits.push(clause);
        continue;
      }
      const words = clause.split(/\s+/).filter(Boolean);
      let current = '';
      for (const word of words) {
        if (!current) {
          current = word;
        } else if (current.length + 1 + word.length <= maxChars) {
          current += ` ${word}`;
        } else {
          rawUnits.push(current);
          current = word;
        }
      }
      if (current) rawUnits.push(current);
    }
  }

  const chunks: string[] = [];
  let acc = '';
  for (const unit of rawUnits) {
    if (!acc) {
      acc = unit;
    } else if (acc.length + 1 + unit.length <= maxChars) {
      acc += ` ${unit}`;
    } else {
      chunks.push(acc);
      acc = unit;
    }
  }
  if (acc) chunks.push(acc);
  return chunks.length > 0 ? chunks : [normalized];
}

function extractWavPcmData(
  wavBuf: Buffer
): { sampleRate: number; channels: number; bitsPerSample: number; pcm: Buffer } | null {
  if (!wavBuf || wavBuf.length < 44) return null;
  if (wavBuf.subarray(0, 4).toString('ascii') !== 'RIFF') return null;
  const audioFormat = wavBuf.readUInt16LE(20);
  const channels = wavBuf.readUInt16LE(22);
  const sampleRate = wavBuf.readUInt32LE(24);
  const bitsPerSample = wavBuf.readUInt16LE(34);
  if (audioFormat !== 1 || channels <= 0 || sampleRate <= 0 || bitsPerSample <= 0) {
    return null;
  }
  let offset = 12;
  while (offset + 8 <= wavBuf.length) {
    const chunkId = wavBuf.subarray(offset, offset + 4).toString('ascii');
    const chunkSize = wavBuf.readUInt32LE(offset + 4);
    const dataStart = offset + 8;
    const dataEnd = Math.min(wavBuf.length, dataStart + chunkSize);
    if (chunkId === 'data') {
      return {
        sampleRate,
        channels,
        bitsPerSample,
        pcm: wavBuf.subarray(dataStart, dataEnd),
      };
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }
  return null;
}

function wrapPcmAsWav(
  pcm: Buffer,
  sampleRate = 24000,
  numChannels = 1,
  bitsPerSample = 16
): Buffer {
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

function buildAtempoFilterChain(speed: number): string {
  const filters: string[] = [];
  let rem = Math.min(4.0, Math.max(0.5, Number(speed) || 1.0));
  while (rem > 2.0 + 1e-4) {
    filters.push('atempo=2.0');
    rem /= 2.0;
  }
  while (rem < 0.5 - 1e-4) {
    filters.push('atempo=0.5');
    rem /= 0.5;
  }
  filters.push(`atempo=${rem.toFixed(4)}`);
  return filters.join(',');
}

export async function concatWavBuffers(
  wavBuffers: Buffer[],
  gapSilenceMs = 70
): Promise<Buffer> {
  const nonEmpty = wavBuffers.filter((b) => b && b.length > 44);
  if (nonEmpty.length === 0) {
    return buildSilentTimedWavBuffer('', 0.5);
  }
  if (nonEmpty.length === 1) {
    return nonEmpty[0];
  }

  const parsed = nonEmpty.map((b) => extractWavPcmData(b));
  const first = parsed[0];
  const allMatchPcm =
    first !== null &&
    parsed.every(
      (p) =>
        p !== null &&
        p.sampleRate === first.sampleRate &&
        p.channels === first.channels &&
        p.bitsPerSample === first.bitsPerSample
    );

  if (allMatchPcm && first) {
    const blockAlign = first.channels * (first.bitsPerSample / 8);
    const gapFrames = Math.max(0, Math.round((first.sampleRate * Math.max(0, gapSilenceMs)) / 1000));
    const gapBuf = gapFrames > 0 ? Buffer.alloc(gapFrames * blockAlign) : null;
    const pieces: Buffer[] = [];
    for (let i = 0; i < parsed.length; i++) {
      pieces.push(parsed[i]!.pcm);
      if (gapBuf && i < parsed.length - 1) {
        pieces.push(gapBuf);
      }
    }
    return wrapPcmAsWav(Buffer.concat(pieces), first.sampleRate, first.channels, first.bitsPerSample);
  }

  // Heterogeneous WAV format fallback: normalize and concatenate via FFmpeg
  const tmpId = crypto.randomUUID().slice(0, 10);
  const tempFiles: string[] = [];
  const outPath = path.join(os.tmpdir(), `mm_concat_${tmpId}.wav`);
  tempFiles.push(outPath);
  const ttsEnv = {
    PATH: '/opt/tts-env/bin:/tmp/mathmotion-opt/tts-env/bin:/opt/manim-env/bin:/tmp/mathmotion-opt/manim-env/bin:/usr/local/bin:/usr/bin:/bin',
  };

  try {
    const inputArgs: string[] = [];
    const filterInputs: string[] = [];
    const filterParts: string[] = [];
    for (let i = 0; i < nonEmpty.length; i++) {
      const p = path.join(os.tmpdir(), `mm_concat_${tmpId}_${i}.wav`);
      tempFiles.push(p);
      await fs.writeFile(p, nonEmpty[i]);
      inputArgs.push('-i', p);
      filterParts.push(`[${i}:a]aresample=24000,aformat=sample_fmts=s16:channel_layouts=mono[s${i}]`);
      filterInputs.push(`[s${i}]`);
    }
    filterParts.push(`${filterInputs.join('')}concat=n=${nonEmpty.length}:v=0:a=1[aout]`);
    await execFileAsync(
      'ffmpeg',
      ['-y', ...inputArgs, '-filter_complex', filterParts.join(';'), '-map', '[aout]', '-ar', '24000', '-ac', '1', '-c:a', 'pcm_s16le', outPath],
      { timeout: 60000, env: ttsEnv }
    );
    return await fs.readFile(outPath);
  } finally {
    await Promise.all(tempFiles.map((f) => fs.rm(f, { force: true }).catch(() => {})));
  }
}

export async function applyTempoToWavBuffer(wavBuf: Buffer, speed: number): Promise<Buffer> {
  const effectiveSpeed = normalizeVoiceSpeed(speed);
  if (Math.abs(effectiveSpeed - 1.0) <= 0.01) {
    return wavBuf;
  }

  const tmpId = crypto.randomUUID().slice(0, 10);
  const inPath = path.join(os.tmpdir(), `mm_tempo_in_${tmpId}.wav`);
  const outPath = path.join(os.tmpdir(), `mm_tempo_out_${tmpId}.wav`);
  const ffEnv = {
    PATH: '/opt/tts-env/bin:/tmp/mathmotion-opt/tts-env/bin:/opt/manim-env/bin:/tmp/mathmotion-opt/manim-env/bin:/usr/local/bin:/usr/bin:/bin',
  };
  const rubberbandFilter = `rubberband=tempo=${effectiveSpeed.toFixed(4)}:pitch=1.0000:formant=preserved:transients=crisp:detector=compound:phase=laminar`;
  try {
    await fs.writeFile(inPath, wavBuf);
    try {
      await execFileAsync(
        'ffmpeg',
        ['-y', '-i', inPath, '-af', rubberbandFilter, '-ar', '24000', '-ac', '1', '-c:a', 'pcm_s16le', outPath],
        { timeout: 60000, env: ffEnv }
      );
      return await fs.readFile(outPath);
    } catch {
      await execFileAsync(
        'ffmpeg',
        [
          '-y',
          '-i',
          inPath,
          '-af',
          buildAtempoFilterChain(effectiveSpeed),
          '-ar',
          '24000',
          '-ac',
          '1',
          '-c:a',
          'pcm_s16le',
          outPath,
        ],
        { timeout: 60000, env: ffEnv }
      );
      return await fs.readFile(outPath);
    }
  } finally {
    await fs.rm(inPath, { force: true }).catch(() => {});
    await fs.rm(outPath, { force: true }).catch(() => {});
  }
}

function buildSilentTimedWavBuffer(
  cleanScript: string,
  explicitDurationSec?: number,
  voiceSpeed = DEFAULT_VOICE_SPEED
): Buffer {
  const trimmed = cleanScript.trim();
  const words = trimmed ? trimmed.split(/\s+/).length : 0;
  const devaUnits = (trimmed.match(/[\u0904-\u0939\u0958-\u0961]/g) || []).length;
  const effSpeed = normalizeVoiceSpeed(voiceSpeed);
  const rawSec = Math.max(words / (2.1 * effSpeed), devaUnits / (8.5 * effSpeed));
  const durSec = explicitDurationSec ?? Math.max(1.5, Math.min(180, rawSec));
  const sampleRate = 24000;
  const numChannels = 1;
  const bitsPerSample = 16;
  const numSamples = Math.max(2400, Math.round(sampleRate * durSec));
  const dataSize = numSamples * numChannels * (bitsPerSample / 8);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + dataSize, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE((sampleRate * numChannels * bitsPerSample) / 8, 28);
  header.writeUInt16LE(numChannels * (bitsPerSample / 8), 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(dataSize, 40);
  return Buffer.concat([header, Buffer.alloc(dataSize)]);
}

export function isWavBufferSilent(buf: Buffer | undefined | null): boolean {
  if (!buf || buf.length <= 44) return true;
  if (buf.subarray(0, 4).toString('ascii') !== 'RIFF') return true;
  let dataOffset = 44;
  let dataSize = buf.length - 44;
  let offset = 12;
  while (offset + 8 <= buf.length) {
    const chunkId = buf.subarray(offset, offset + 4).toString('ascii');
    const chunkSize = buf.readUInt32LE(offset + 4);
    if (chunkId === 'data') {
      dataOffset = offset + 8;
      dataSize = Math.min(chunkSize, buf.length - dataOffset);
      break;
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }
  if (dataSize < 2) return true;
  const end = Math.min(buf.length - 1, dataOffset + dataSize - 1);
  // Sample every stride bytes (stride=2 checks all samples up to ~120KB, larger files stride cleanly)
  const step = dataSize > 240000 ? Math.max(2, Math.floor(dataSize / 120000) * 2) : 2;
  for (let i = dataOffset; i < end; i += step) {
    const sample = buf.readInt16LE(i);
    if (Math.abs(sample) > 4) {
      return false;
    }
  }
  return true;
}

async function synthesizeWithFallbackNeuralTts(
  cleanScript: string,
  voiceName: VoiceoverVoice,
  voiceoverLanguage?: VoiceoverLanguage,
  voiceSpeed: number = 1.0
): Promise<{ wavBuffer: Buffer; engineLabel: string; appliedSpeed: number }> {
  const tmpId = crypto.randomUUID().slice(0, 10);
  const mp3Path = path.join(os.tmpdir(), `mm_tts_${tmpId}.mp3`);
  const wavPath = path.join(os.tmpdir(), `mm_tts_${tmpId}.wav`);
  const rawCandidates = [
    process.env.TTS_PYTHON_BIN,
    process.env.MANIM_PYTHON_BIN,
    '/opt/tts-env/bin/python',
    '/tmp/mathmotion-opt/tts-env/bin/python',
    '/opt/manim-env/bin/python',
    '/tmp/mathmotion-opt/manim-env/bin/python',
    'python3',
  ].filter((p): p is string => Boolean(p && p.trim()));
  const pyCandidates = Array.from(new Set(rawCandidates)).filter((p) => {
    if (!p.includes('/')) return true;
    try {
      return fsSync.existsSync(p);
    } catch {
      return false;
    }
  });
  if (pyCandidates.length === 0) pyCandidates.push('python3');
  const env = {
    PATH: `${process.env.PATH || ''}:/opt/tts-env/bin:/tmp/mathmotion-opt/tts-env/bin:/opt/manim-env/bin:/tmp/mathmotion-opt/manim-env/bin:/usr/local/bin:/usr/bin:/bin`,
    LANG: 'C.UTF-8',
    PYTHONIOENCODING: 'utf-8',
  };
  const edgeSpec = pickNeuralEdgeVoice(voiceName, voiceoverLanguage);
  const effSpeed = normalizeVoiceSpeed(voiceSpeed);
  // Keep Edge-TTS SSML rate near natural cadence so its neural vocoder avoids robotic clipping;
  // FFmpeg rubberband (formant-preserved) applies larger speedups cleanly afterward.
  const nativeEdgeSpeed = effSpeed >= 0.85 && effSpeed <= 1.15 ? Number(effSpeed.toFixed(2)) : 1.0;
  const ratePct = Math.round((nativeEdgeSpeed - 1.0) * 100);
  const edgeRateStr = `${ratePct >= 0 ? '+' : ''}${ratePct}%`;
  const spokenScript =
    voiceoverLanguage === 'Nepali'
      ? cleanScript
          .replace(/Math['’]?s\s+Stuff/gi, 'म्याथ्स स्टफ')
          .replace(/\bfollow\b/gi, 'फलो')
          .replace(/\bcomment\b/gi, 'कमेन्ट')
          .replace(/\blike\b/gi, 'लाइक')
          .replace(/\bshare\b/gi, 'सेयर')
      : cleanScript;

  const edgePyScript = `
import asyncio, os, sys
text = sys.argv[1]
out_mp3 = sys.argv[2]
edge_voice = sys.argv[3]
edge_pitch = sys.argv[4]
edge_rate = sys.argv[5]

async def run_edge():
    import edge_tts
    comm = edge_tts.Communicate(text, edge_voice, pitch=edge_pitch, rate=edge_rate)
    await comm.save(out_mp3)

asyncio.run(run_edge())
if not (os.path.exists(out_mp3) and os.path.getsize(out_mp3) > 400):
    raise RuntimeError("Neural Edge TTS produced empty audio.")
`;

  const gttsPyScript = `
import os, sys
from gtts import gTTS
text = sys.argv[1]
out_mp3 = sys.argv[2]
lang = sys.argv[3]
gTTS(text=text, lang=lang, slow=False).save(out_mp3)
if not (os.path.exists(out_mp3) and os.path.getsize(out_mp3) > 400):
    raise RuntimeError("gTTS produced empty audio.")
`;

  let lastErr: unknown;
  try {
    for (const pyBin of pyCandidates) {
      try {
        await execFileAsync(
          pyBin,
          ['-c', edgePyScript, spokenScript, mp3Path, edgeSpec.voice, edgeSpec.pitch, edgeRateStr],
          { timeout: 45000, env }
        );
        await execFileAsync(
          'ffmpeg',
          ['-y', '-i', mp3Path, '-ar', '24000', '-ac', '1', '-c:a', 'pcm_s16le', wavPath],
          { timeout: 30000, env }
        );
        const wavBuffer = await fs.readFile(wavPath);
        if (!isWavBufferSilent(wavBuffer)) {
          return { wavBuffer, engineLabel: 'edge-tts', appliedSpeed: nativeEdgeSpeed };
        }
      } catch (err) {
        lastErr = err;
      }
    }

    const gttsLang = voiceoverLanguage === 'Nepali' ? 'ne' : 'en';
    for (const pyBin of pyCandidates) {
      try {
        await execFileAsync(
          pyBin,
          ['-c', gttsPyScript, spokenScript, mp3Path, gttsLang],
          { timeout: 45000, env }
        );
        await execFileAsync(
          'ffmpeg',
          ['-y', '-i', mp3Path, '-ar', '24000', '-ac', '1', '-c:a', 'pcm_s16le', wavPath],
          { timeout: 30000, env }
        );
        const wavBuffer = await fs.readFile(wavPath);
        if (!isWavBufferSilent(wavBuffer)) {
          return { wavBuffer, engineLabel: 'gtts', appliedSpeed: 1.0 };
        }
      } catch (err) {
        lastErr = err;
      }
    }
    throw new Error(
      `Fallback neural TTS unavailable across Python interpreters (${pyCandidates.join(', ')}): ${
        lastErr instanceof Error ? lastErr.message.slice(0, 180) : 'edge_tts/gtts missing'
      }`
    );
  } finally {
    await fs.rm(mp3Path, { force: true }).catch(() => {});
    await fs.rm(wavPath, { force: true }).catch(() => {});
  }
}

const GEMINI_TTS_MODELS = ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'] as const;
const ttsUnsupportedIndices = new Set<number>();
let ttsLastUnsupportedMessage = '';
let ttsPreferredIndex: number | null = null;
let geminiTtsQuotaExhaustedUntilMs = 0;
let geminiTtsQuotaExhaustedKeyTag = '';
let ttsRateLimitCooldownUntilMs = 0;
let ttsLastNetworkCallMs = 0;
let ttsGateQueue: Promise<unknown> = Promise.resolve();
const ttsModelDailyQuotaCache = new Map<string, { untilMs: number; message: string; keyTag: string }>();

function areAllTtsModelsDailyExhausted(keyTag: string, now = Date.now()): boolean {
  return GEMINI_TTS_MODELS.every((m) => {
    const entry = ttsModelDailyQuotaCache.get(m);
    return Boolean(entry && entry.keyTag === keyTag && entry.untilMs > now);
  });
}

async function runWithGeminiTtsRateGate<T>(fn: () => Promise<T>): Promise<T> {
  const prev = ttsGateQueue.catch(() => {});
  const task = prev.then(async () => {
    const now = Date.now();
    const minSpacingWait = Math.max(0, ttsLastNetworkCallMs + 280 - now);
    const cooldownWait = Math.max(0, ttsRateLimitCooldownUntilMs - now);
    const waitMs = Math.max(minSpacingWait, cooldownWait);
    if (waitMs > 0) {
      await new Promise((r) => setTimeout(r, waitMs));
    }
    ttsLastNetworkCallMs = Date.now();
    return fn();
  });
  ttsGateQueue = task.catch(() => {});
  return task;
}

export interface VoiceoverSynthesisResult {
  wavBuffer: Buffer;
  usedFallback: boolean;
  isSilentFallback?: boolean;
  engineUsed?: string;
  warning?: string;
  fallbackReason?: string;
}

export class VoiceQuotaPausedError extends Error {
  readonly code = 'VOICE_QUOTA_PAUSED' as const;
  readonly reason: string;
  readonly retryAtMs?: number;
  readonly isDailyQuota: boolean;
  readonly doneSentences: number;
  readonly totalSentences: number;
  readonly blockIndex: number;
  readonly sentenceIndex: number;
  readonly chunkIndex?: number;
  readonly totalChunks?: number;
  readonly modelName?: string;

  constructor(params: {
    reason: string;
    retryAtMs?: number;
    isDailyQuota?: boolean;
    doneSentences?: number;
    totalSentences?: number;
    blockIndex?: number;
    sentenceIndex?: number;
    chunkIndex?: number;
    totalChunks?: number;
    modelName?: string;
  }) {
    super(params.reason);
    this.name = 'VoiceQuotaPausedError';
    this.reason = params.reason;
    this.retryAtMs = params.retryAtMs;
    this.isDailyQuota = Boolean(params.isDailyQuota);
    this.doneSentences = params.doneSentences ?? 0;
    this.totalSentences = params.totalSentences ?? 0;
    this.blockIndex = params.blockIndex ?? 0;
    this.sentenceIndex = params.sentenceIndex ?? 0;
    this.chunkIndex = params.chunkIndex;
    this.totalChunks = params.totalChunks;
    this.modelName = params.modelName;
  }
}

export function isVoiceQuotaPausedError(err: unknown): err is VoiceQuotaPausedError {
  return (
    err instanceof VoiceQuotaPausedError ||
    Boolean(
      err &&
        typeof err === 'object' &&
        'code' in err &&
        (err as { code?: unknown }).code === 'VOICE_QUOTA_PAUSED'
    )
  );
}

/**
 * Lists server environment variable names containing Gemini API keys (never returns key values).
 */
export function listConfiguredGeminiKeyEnvNames(): string[] {
  const names: string[] = [];
  if (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim()) {
    names.push('GEMINI_API_KEY');
  }
  for (let i = 2; i <= 10; i++) {
    const k = `GEMINI_API_KEY_${i}`;
    if (process.env[k] && process.env[k]!.trim()) {
      names.push(k);
    }
  }
  for (const extra of Object.keys(process.env).sort()) {
    if (
      /^GEMINI_API_KEY_[A-Z0-9_]+$/.test(extra) &&
      !names.includes(extra) &&
      Boolean(process.env[extra]?.trim())
    ) {
      names.push(extra);
    }
  }
  return names;
}

export function resolveGeminiApiKeyByEnvName(envName?: string): string | undefined {
  if (envName && /^GEMINI_API_KEY(?:_[A-Z0-9_]+)?$/.test(envName)) {
    const v = process.env[envName];
    if (v && v.trim()) return v.trim();
  }
  const def = process.env.GEMINI_API_KEY;
  return def && def.trim() ? def.trim() : undefined;
}

export function clearVoiceQuotaCache(model?: string): void {
  if (model) {
    ttsModelDailyQuotaCache.delete(model);
  } else {
    ttsModelDailyQuotaCache.clear();
  }
  geminiTtsQuotaExhaustedUntilMs = 0;
  geminiTtsQuotaExhaustedKeyTag = '';
  ttsRateLimitCooldownUntilMs = 0;
}

export function getVoiceQuotaStatus(apiKeyEnvName?: string): {
  dailyExhausted: boolean;
  retryAtMs?: number;
  reason?: string;
  models: Array<{ model: string; untilMs: number; message: string }>;
} {
  const now = Date.now();
  const apiKey = resolveGeminiApiKeyByEnvName(apiKeyEnvName);
  if (!apiKey) {
    return { dailyExhausted: false, models: [] };
  }
  const keyTag = crypto.createHash('sha256').update(apiKey).digest('hex').slice(0, 12);
  const models: Array<{ model: string; untilMs: number; message: string }> = [];
  for (const [model, entry] of ttsModelDailyQuotaCache.entries()) {
    if (entry.keyTag === keyTag && entry.untilMs > now) {
      models.push({ model, untilMs: entry.untilMs, message: formatGeminiError(entry.message) });
    }
  }
  const dailyExhausted = areAllTtsModelsDailyExhausted(keyTag, now);
  const retryAtMs = dailyExhausted
    ? Math.max(
        geminiTtsQuotaExhaustedUntilMs > now ? geminiTtsQuotaExhaustedUntilMs : 0,
        ...models.map((m) => m.untilMs)
      ) || computeNextPacificMidnightMs(now)
    : undefined;
  return {
    dailyExhausted,
    retryAtMs,
    reason: models[0]?.message,
    models,
  };
}

export function isGeminiTtsCooldownActive(apiKeyEnvName?: string): boolean {
  const apiKey = resolveGeminiApiKeyByEnvName(apiKeyEnvName);
  if (!apiKey) return false;
  const keyTag = crypto.createHash('sha256').update(apiKey).digest('hex').slice(0, 12);
  return (
    Date.now() < geminiTtsQuotaExhaustedUntilMs &&
    geminiTtsQuotaExhaustedKeyTag === keyTag &&
    areAllTtsModelsDailyExhausted(keyTag)
  );
}

// Optional test hook so selftests can deterministically simulate Gemini TTS responses / 429 daily limits
export type GeminiTtsTestHook = (ctx: {
  chunkText: string;
  model: string;
  voiceName: string;
  keyEnvName?: string;
}) => Promise<{ wavBuffer: Buffer; modelUsed?: string } | never>;

let geminiTtsTestHook: GeminiTtsTestHook | null = null;
export function setGeminiTtsTestHook(hook: GeminiTtsTestHook | null): void {
  geminiTtsTestHook = hook;
}

export function buildVoiceStyleHint(
  voiceName: VoiceoverVoice,
  lang?: VoiceoverLanguage,
  explicitHint?: string
): string {
  if (explicitHint) return explicitHint;
  const spec = VOICE_PERSONAS[normalizeVoicePersona(voiceName)];
  return lang === 'Nepali' ? spec.styleNepali : spec.styleEnglish;
}

export async function synthesizeVoiceoverWav(params: {
  script: string;
  voiceName: VoiceoverVoice;
  voiceoverLanguage?: VoiceoverLanguage;
  voiceSpeed?: number;
  styleHint?: string;
  allowFallback?: boolean;
  voiceLimitPolicy?: VoiceLimitPolicy;
  apiKeyEnvName?: string;
  voiceEngine?: VoiceEngineId;
  voiceStudioUrl?: string;
  voiceStudioModel?: string;
  voiceStudioVoice?: string;
  ttsNumberMode?: TtsNumberMode;
  preserveParagraphs?: boolean;
  progressContext?: {
    doneSentences?: number;
    totalSentences?: number;
    blockIndex?: number;
    sentenceIndex?: number;
  };
}): Promise<VoiceoverSynthesisResult & { cacheHit?: boolean }> {
  const rawCleanScript = params.preserveParagraphs
    ? params.script
        .replace(/\r\n/g, '\n')
        .split(/\n{2,}/)
        .map((p) => p.replace(/\s+/g, ' ').trim())
        .filter(Boolean)
        .join('\n\n')
    : params.script.replace(/\s+/g, ' ').trim();
  if (!rawCleanScript) {
    throw new Error('Voiceover script is empty.');
  }
  const numberMode = normalizeTtsNumberMode(params.ttsNumberMode);
  const cleanScript = params.preserveParagraphs
    ? rawCleanScript
        .split(/\n{2,}/)
        .map((p) => normalizeTextForTts(p, params.voiceoverLanguage, numberMode))
        .filter(Boolean)
        .join('\n\n')
    : normalizeTextForTts(rawCleanScript, params.voiceoverLanguage, numberMode);

  const personaId = normalizeVoicePersona(params.voiceName);
  const spec = VOICE_PERSONAS[personaId];
  const geminiVoice = spec.geminiPrebuiltVoice;
  const effectiveSpeed = normalizeVoiceSpeed(params.voiceSpeed ?? DEFAULT_VOICE_SPEED);
  const stylePrompt = buildVoiceStyleHint(personaId, params.voiceoverLanguage, params.styleHint);
  const needsAgeStylization =
    personaId === 'arav_boy' ||
    personaId === 'diya_girl' ||
    personaId === 'hari_elder_male' ||
    personaId === 'shanti_elder_female';

  // Resolve effective voice-limit policy from a single helper (B1).
  // Explicit voiceLimitPolicy always wins; otherwise infer safely from allowFallback.
  const effectivePolicyState =
    params.voiceLimitPolicy !== undefined
      ? getVoiceFallbackPolicy(params.voiceLimitPolicy)
      : params.allowFallback === true
        ? getVoiceFallbackPolicy('backup')
        : getVoiceFallbackPolicy('pause');
  const allowFallback = effectivePolicyState.allowFallback;
  const renderSilentOnLimit = effectivePolicyState.renderSilent;

  const requestedEngine = normalizeVoiceEngine(params.voiceEngine || DEFAULT_VOICE_ENGINE);
  const vsModel = normalizeVoiceStudioModel(
    params.voiceStudioModel || process.env.VOICE_STUDIO_MODEL || DEFAULT_VOICE_STUDIO_MODEL
  );
  const vsVoice = normalizeVoiceStudioVoice(params.voiceStudioVoice) || spec.voiceStudioVoice;
  const vsUrlResolved = resolveVoiceStudioBaseUrl(params.voiceStudioUrl);

  // Determine whether VoiceStudio is the primary engine for this request
  let tryVoiceStudioFirst = requestedEngine === 'voice_studio';
  if (requestedEngine === 'auto' && !vsUrlResolved.invalidReason) {
    const vsProbe = await checkVoiceStudioStatus(params.voiceStudioUrl, { timeoutMs: 1800 });
    if (vsProbe.available) {
      tryVoiceStudioFirst = true;
    }
  }
  const cacheEngineTag =
    requestedEngine === 'neural_backup'
      ? 'neural_backup'
      : tryVoiceStudioFirst
        ? `vs:${vsUrlResolved.baseUrl}:${vsModel}:${vsVoice}`
        : `gemini:${geminiVoice}:${stylePrompt}`;

  // Check local WAV cache first (scoped by engine, model/voice, speed, number mode, and language)
  const tempoCacheTag = Math.abs(effectiveSpeed - 1.0) > 0.01 ? ':rb1' : '';
  const cacheKey = crypto
    .createHash('sha256')
    .update(`${personaId}:${cacheEngineTag}:${params.voiceoverLanguage || 'English'}:nm=${numberMode}:spd=${effectiveSpeed.toFixed(2)}${tempoCacheTag}:${cleanScript}`)
    .digest('hex')
    .slice(0, 24);
  const cachePath = path.join(TTS_AUDIO_CACHE_DIR, `${cacheKey}.wav`);
  try {
    const cachedWav = await fs.readFile(cachePath);
    if (
      cachedWav.length > 100 &&
      cachedWav.subarray(0, 4).toString('ascii') === 'RIFF' &&
      !isWavBufferSilent(cachedWav)
    ) {
      return {
        wavBuffer: cachedWav,
        usedFallback: false,
        isSilentFallback: false,
        cacheHit: true,
        engineUsed: tryVoiceStudioFirst
          ? `VoiceStudio (${vsModel})`
          : requestedEngine === 'neural_backup'
            ? 'edge-tts'
            : 'gemini-tts',
      };
    }
  } catch {
    // Cache miss
  }

  const synthesizeFallbackChunk = async (
    chunkText: string,
    speedToApply: number
  ): Promise<{ wavBuffer: Buffer; usedFallback: boolean; engineLabel?: string; silent?: boolean }> => {
    try {
      const fb = await synthesizeWithFallbackNeuralTts(chunkText, personaId, params.voiceoverLanguage, speedToApply);
      const remainingTempo = speedToApply / (fb.appliedSpeed || 1.0);
      const finalChunkWav =
        Math.abs(remainingTempo - 1.0) > 0.02
          ? await applyTempoToWavBuffer(fb.wavBuffer, remainingTempo)
          : fb.wavBuffer;
      return { wavBuffer: finalChunkWav, usedFallback: true, engineLabel: fb.engineLabel };
    } catch {
      return {
        wavBuffer: buildSilentTimedWavBuffer(chunkText, undefined, speedToApply),
        usedFallback: true,
        silent: true,
      };
    }
  };

  let voiceStudioFailureNote: string | undefined;

  if (tryVoiceStudioFirst) {
    try {
      const vsRes = await synthesizeWithVoiceStudio({
        script: cleanScript,
        voicePersonaId: personaId,
        voiceoverLanguage: params.voiceoverLanguage,
        voiceSpeed: effectiveSpeed,
        baseUrlOverride: params.voiceStudioUrl,
        model: vsModel,
        voice: vsVoice,
      });
      const rem = effectiveSpeed / (vsRes.appliedSpeed || 1.0);
      const finalVsWav =
        Math.abs(rem - 1.0) > 0.02
          ? await applyTempoToWavBuffer(vsRes.wavBuffer, rem)
          : vsRes.wavBuffer;
      await fs
        .mkdir(TTS_AUDIO_CACHE_DIR, { recursive: true })
        .then(() => fs.writeFile(cachePath, finalVsWav))
        .catch(() => {});
      return {
        wavBuffer: finalVsWav,
        usedFallback: false,
        engineUsed: `VoiceStudio (${vsRes.modelUsed} · ${vsRes.voiceUsed})`,
      };
    } catch (vsErr: unknown) {
      const vsMsg = vsErr instanceof Error ? vsErr.message : String(vsErr);
      if (requestedEngine === 'voice_studio' && !allowFallback) {
        throw new Error(vsMsg);
      }
      voiceStudioFailureNote = vsMsg;
      console.warn(`[VoiceStudio] Falling back from ${vsUrlResolved.baseUrl}: ${vsMsg}`);
    }
  }

  if (requestedEngine === 'neural_backup') {
    const chunks = splitScriptIntoTtsChunks(cleanScript, 600);
    const outBufs: Buffer[] = [];
    let label: string | undefined;
    let anySilent = false;
    for (const ch of chunks) {
      const res = await synthesizeFallbackChunk(ch, effectiveSpeed);
      outBufs.push(res.wavBuffer);
      if (res.engineLabel) label = res.engineLabel;
      if (res.silent) anySilent = true;
    }
    const merged = await concatWavBuffers(outBufs, 60);
    if (!anySilent) {
      await fs
        .mkdir(TTS_AUDIO_CACHE_DIR, { recursive: true })
        .then(() => fs.writeFile(cachePath, merged))
        .catch(() => {});
    }
    return {
      wavBuffer: merged,
      usedFallback: anySilent,
      isSilentFallback: anySilent,
      engineUsed: anySilent ? 'silent-fallback' : label || 'edge-tts',
      ...(anySilent ? { warning: 'Neural TTS unavailable; attached silent timed audio track.' } : {}),
    };
  }

  const apiKey = resolveGeminiApiKeyByEnvName(params.apiKeyEnvName);
  if (!apiKey && !geminiTtsTestHook) {
    if (allowFallback) {
      const chunks = splitScriptIntoTtsChunks(cleanScript, 600);
      const outBufs: Buffer[] = [];
      let label: string | undefined;
      let anySilent = false;
      for (const ch of chunks) {
        const res = await synthesizeFallbackChunk(ch, effectiveSpeed);
        outBufs.push(res.wavBuffer);
        if (res.engineLabel) label = res.engineLabel;
        if (res.silent) anySilent = true;
      }
      const merged = await concatWavBuffers(outBufs, 60);
      return {
        wavBuffer: merged,
        usedFallback: true,
        isSilentFallback: anySilent,
        engineUsed: anySilent ? 'silent-fallback' : label || 'edge-tts',
        ...(voiceStudioFailureNote ? { fallbackReason: voiceStudioFailureNote } : {}),
        warning: anySilent
          ? 'TTS services unavailable; used silent timed audio track so video render succeeded.'
          : voiceStudioFailureNote
            ? `VoiceStudio offline (${voiceStudioFailureNote}) — used ${label || 'neural'} voice for ${spec.displayName}.`
            : `Used ${label || 'neural'} voice for ${spec.displayName} (${spec.ageGroup}).`,
      };
    }
    if (renderSilentOnLimit) {
      return {
        wavBuffer: buildSilentTimedWavBuffer(cleanScript, undefined, effectiveSpeed),
        usedFallback: true,
        isSilentFallback: true,
        engineUsed: 'silent-fallback',
        fallbackReason: 'GEMINI_API_KEY not configured',
        warning: 'Silent (voice limit): GEMINI_API_KEY is not configured.',
      };
    }
    throw new VoiceQuotaPausedError({
      reason:
        'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in AI Studio Settings > Secrets and click Resume now.',
      isDailyQuota: false,
      doneSentences: params.progressContext?.doneSentences ?? 0,
      totalSentences: params.progressContext?.totalSentences ?? 0,
      blockIndex: params.progressContext?.blockIndex ?? 0,
      sentenceIndex: params.progressContext?.sentenceIndex ?? 0,
    });
  }

  const keyTag = crypto
    .createHash('sha256')
    .update(apiKey || `test-hook:${params.apiKeyEnvName || 'default'}`)
    .digest('hex')
    .slice(0, 12);

  // Only bypass Gemini TTS when EVERY Gemini TTS model hit daily quota for this exact key
  const allDailyAlreadyExhausted =
    Date.now() < geminiTtsQuotaExhaustedUntilMs &&
    geminiTtsQuotaExhaustedKeyTag === keyTag &&
    areAllTtsModelsDailyExhausted(keyTag);
  if (allDailyAlreadyExhausted) {
    const cachedDailyMsg = Array.from(ttsModelDailyQuotaCache.values()).find((e) => e.keyTag === keyTag)?.message;
    const reason = cachedDailyMsg ? formatGeminiError(cachedDailyMsg) : 'Gemini TTS daily quota reached.';
    if (allowFallback) {
      const chunks = splitScriptIntoTtsChunks(cleanScript, 600);
      const outBufs: Buffer[] = [];
      let label: string | undefined;
      let anySilent = false;
      for (const ch of chunks) {
        const res = await synthesizeFallbackChunk(ch, effectiveSpeed);
        outBufs.push(res.wavBuffer);
        if (res.engineLabel) label = res.engineLabel;
        if (res.silent) anySilent = true;
      }
      const merged = await concatWavBuffers(outBufs, 60);
      return {
        wavBuffer: merged,
        usedFallback: true,
        isSilentFallback: anySilent,
        engineUsed: anySilent ? 'silent-fallback' : label || 'edge-tts',
        fallbackReason: reason,
        warning: anySilent
          ? 'TTS quota reached and backup voices offline; attached silent timed audio track.'
          : `Gemini TTS daily free-tier limit reached — using ${label || 'neural'} backup voice for ${spec.displayName}. Add a billing-enabled key in Settings > Secrets for natural Gemini voices.`,
      };
    }
    if (renderSilentOnLimit) {
      return {
        wavBuffer: buildSilentTimedWavBuffer(cleanScript, undefined, effectiveSpeed),
        usedFallback: true,
        isSilentFallback: true,
        engineUsed: 'silent-fallback',
        fallbackReason: reason,
        warning: 'Silent (voice limit): Gemini daily quota reached.',
      };
    }
    throw new VoiceQuotaPausedError({
      reason: `Daily quota reached: ${reason}`,
      retryAtMs: geminiTtsQuotaExhaustedUntilMs || computeNextPacificMidnightMs(),
      isDailyQuota: true,
      doneSentences: params.progressContext?.doneSentences ?? 0,
      totalSentences: params.progressContext?.totalSentences ?? 0,
      blockIndex: params.progressContext?.blockIndex ?? 0,
      sentenceIndex: params.progressContext?.sentenceIndex ?? 0,
    });
  }

  const aiBeta = new GoogleGenAI({
    apiKey,
    httpOptions: {
      apiVersion: 'v1beta',
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });
  const aiAlpha = new GoogleGenAI({
    apiKey,
    httpOptions: {
      apiVersion: 'v1alpha',
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });

  const attempts: Array<{
    client: GoogleGenAI;
    apiVer: 'v1beta' | 'v1alpha';
    model: string;
    includeSpeechMetadata: boolean;
  }> = [
    { client: aiBeta, apiVer: 'v1beta', model: 'gemini-3.8-flash-lite-tts', includeSpeechMetadata: true },
    { client: aiBeta, apiVer: 'v1beta', model: 'gemini-3.8-flash-lite-tts', includeSpeechMetadata: false },
    { client: aiAlpha, apiVer: 'v1alpha', model: 'gemini-3.8-flash-lite-tts', includeSpeechMetadata: true },
    { client: aiAlpha, apiVer: 'v1alpha', model: 'gemini-3.8-flash-lite-tts', includeSpeechMetadata: false },
    { client: aiBeta, apiVer: 'v1beta', model: 'gemini-3.8-flash-tts', includeSpeechMetadata: true },
    { client: aiBeta, apiVer: 'v1beta', model: 'gemini-3.8-flash-tts', includeSpeechMetadata: false },
    { client: aiAlpha, apiVer: 'v1alpha', model: 'gemini-3.8-flash-tts', includeSpeechMetadata: true },
    { client: aiAlpha, apiVer: 'v1alpha', model: 'gemini-3.8-flash-tts', includeSpeechMetadata: false },
  ];

  const synthesizeGeminiRawChunk = async (
    chunkText: string
  ): Promise<{ wavBuffer: Buffer; usedFallback: boolean; isSilentFallback?: boolean; appliedSpeed: number; warning?: string; fallbackReason?: string }> => {
    const orderedIndices: number[] = [];
    if (needsAgeStylization) {
      for (const i of [4, 6, 0, 2, 5, 7, 1, 3]) {
        if (!ttsUnsupportedIndices.has(i)) orderedIndices.push(i);
      }
    } else {
      if (ttsPreferredIndex !== null && !ttsUnsupportedIndices.has(ttsPreferredIndex)) {
        orderedIndices.push(ttsPreferredIndex);
      }
      for (let i = 0; i < attempts.length; i++) {
        if (i !== ttsPreferredIndex && !ttsUnsupportedIndices.has(i)) {
          orderedIndices.push(i);
        }
      }
    }

    let lastError: unknown;
    let quotaError: unknown;
    let cachedQuotaMsg: string | undefined;

    for (const idx of orderedIndices) {
      const cand = attempts[idx];
      const cachedDaily = ttsModelDailyQuotaCache.get(cand.model);
      if (cachedDaily && cachedDaily.keyTag === keyTag && cachedDaily.untilMs > Date.now()) {
        cachedQuotaMsg = cachedDaily.message;
        continue;
      }

      const maxRpmTransientRetries = 3;
      for (let retry = 0; retry < maxRpmTransientRetries; retry++) {
        try {
          const config: Record<string, unknown> = {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: geminiVoice,
                },
              },
            },
          };

          const partPayload: Record<string, unknown> = {
            text: chunkText,
          };
          if (cand.includeSpeechMetadata) {
            partPayload.speechMetadata = { style: stylePrompt };
          }

          let wavBuffer: Buffer;
          if (geminiTtsTestHook) {
            const hooked = await geminiTtsTestHook({
              chunkText,
              model: cand.model,
              voiceName: geminiVoice,
              keyEnvName: params.apiKeyEnvName,
            });
            wavBuffer = ensureRiffWavBuffer(hooked.wavBuffer, 'audio/wav');
            if (!needsAgeStylization) ttsPreferredIndex = idx;
            return { wavBuffer, usedFallback: false, appliedSpeed: 1.0 };
          }

          const response = await runWithGeminiTtsRateGate(() =>
            withTimeout(
              cand.client.models.generateContent({
                model: cand.model,
                contents: [
                  {
                    role: 'user',
                    parts: [partPayload as { text: string }],
                  },
                ],
                config,
              }),
              60000,
              `Gemini TTS (${cand.model} · ${cand.apiVer} · ${spec.displayName})`
            )
          );

          const parts = response.candidates?.[0]?.content?.parts || [];
          const part = parts.find((p) => Boolean(p?.inlineData?.data)) ?? parts[0];
          const base64Audio = part?.inlineData?.data;
          if (!base64Audio) {
            throw new Error(`TTS model ${cand.model} returned no audio data.`);
          }
          if (!needsAgeStylization) {
            ttsPreferredIndex = idx;
          }
          const rawBuf = Buffer.from(base64Audio, 'base64');
          wavBuffer = ensureRiffWavBuffer(rawBuf, part?.inlineData?.mimeType);
          return { wavBuffer, usedFallback: false, appliedSpeed: 1.0 };
        } catch (err: unknown) {
          lastError = err;
          const msg = err instanceof Error ? err.message : String(err);
          console.warn(
            `[Gemini TTS] Attempt failed (${cand.model} ${cand.apiVer} meta=${cand.includeSpeechMetadata}): ${msg.slice(0, 260)}`
          );

          if (/Unknown name|Cannot find field|INVALID_ARGUMENT/i.test(msg)) {
            ttsUnsupportedIndices.add(idx);
            ttsLastUnsupportedMessage = msg;
            break;
          }
          if (/404|NOT_FOUND/i.test(msg)) {
            ttsUnsupportedIndices.add(idx);
            ttsLastUnsupportedMessage = msg;
            break;
          }
          if (isQuotaOrRateLimitError(msg)) {
            quotaError = err;
            if (isDailyQuotaExhausted(msg)) {
              const resetMs = computeNextPacificMidnightMs();
              ttsModelDailyQuotaCache.set(cand.model, {
                untilMs: resetMs,
                message: msg,
                keyTag,
              });
              break;
            }
            // Per-minute RPM limit: wait for retryDelay and retry the EXACT SAME Gemini model/voice instead of switching voices mid-video!
            const hintedMs = extractRetryDelayMs(msg);
            const fallbackWaitMs = retry === 0 ? 15_000 : 32_000;
            const waitMs = Math.min(65_000, Math.max(5_000, (hintedMs ? hintedMs + 1_500 : fallbackWaitMs)));
            ttsRateLimitCooldownUntilMs = Math.max(ttsRateLimitCooldownUntilMs, Date.now() + waitMs);
            if (retry < maxRpmTransientRetries - 1 && !geminiTtsTestHook) {
              await new Promise((r) => setTimeout(r, waitMs));
              continue;
            }
            break;
          }
          if ((/503|UNAVAILABLE|timed out/i.test(msg)) && retry < maxRpmTransientRetries - 1 && !geminiTtsTestHook) {
            await new Promise((r) => setTimeout(r, 1500 * (retry + 1)));
            continue;
          }
          break;
        }
      }
    }

    const effectiveError =
      quotaError ??
      lastError ??
      (cachedQuotaMsg || ttsLastUnsupportedMessage || 'Gemini TTS voiceover service is currently unavailable.');

    const qMsg = effectiveError instanceof Error ? effectiveError.message : String(effectiveError || '');
    const formattedReason = formatGeminiError(effectiveError);
    const allDailyExhausted = areAllTtsModelsDailyExhausted(keyTag);
    const isQuotaErr = isQuotaOrRateLimitError(qMsg) || allDailyExhausted;
    const isDaily = isDailyQuotaExhausted(qMsg) || allDailyExhausted;
    const nextRetryMs = isDaily
      ? computeNextPacificMidnightMs()
      : Math.max(Date.now() + 60_000, ttsRateLimitCooldownUntilMs || Date.now() + 60_000);

    if (allDailyExhausted) {
      geminiTtsQuotaExhaustedUntilMs = computeNextPacificMidnightMs();
      geminiTtsQuotaExhaustedKeyTag = keyTag;
    }

    if (allowFallback) {
      console.warn(`[Gemini TTS] Falling back to backup voice (${spec.displayName}, allDailyExhausted=${allDailyExhausted}): ${qMsg.slice(0, 320)}`);
      try {
        const fb = await synthesizeWithFallbackNeuralTts(chunkText, personaId, params.voiceoverLanguage, effectiveSpeed);
        const quotaNote = allDailyExhausted
          ? `Gemini TTS daily free-tier limit reached — using ${fb.engineLabel} backup voice for ${spec.displayName}. Add a billing-enabled key in Settings > Secrets for natural Gemini voices.`
          : `Gemini TTS temporarily unavailable — used ${fb.engineLabel} backup voice for ${spec.displayName}.`;
        return {
          wavBuffer: fb.wavBuffer,
          usedFallback: true,
          appliedSpeed: fb.appliedSpeed,
          fallbackReason: `${formattedReason} [${qMsg.slice(0, 700)}]`,
          warning: quotaNote,
        };
      } catch {
        return {
          wavBuffer: buildSilentTimedWavBuffer(chunkText, undefined, effectiveSpeed),
          usedFallback: true,
          isSilentFallback: true,
          appliedSpeed: effectiveSpeed,
          fallbackReason: `${formattedReason} [${qMsg.slice(0, 700)}]`,
          warning: 'Voiceover synthesis unavailable; attached silent timed audio track so video render succeeded.',
        };
      }
    }

    if (renderSilentOnLimit) {
      console.warn(`[Gemini TTS] Policy=silent; attaching silent track (${spec.displayName}): ${qMsg.slice(0, 240)}`);
      return {
        wavBuffer: buildSilentTimedWavBuffer(chunkText, undefined, effectiveSpeed),
        usedFallback: true,
        isSilentFallback: true,
        appliedSpeed: effectiveSpeed,
        fallbackReason: `${formattedReason} [${qMsg.slice(0, 700)}]`,
        warning: 'Silent (voice limit): Gemini quota reached.',
      };
    }

    if (isQuotaErr) {
      throw new VoiceQuotaPausedError({
        reason: isDaily
          ? `Daily quota reached: ${formattedReason}`
          : `Rate limit reached: ${formattedReason}`,
        retryAtMs: nextRetryMs,
        isDailyQuota: isDaily,
        doneSentences: params.progressContext?.doneSentences ?? 0,
        totalSentences: params.progressContext?.totalSentences ?? 0,
        blockIndex: params.progressContext?.blockIndex ?? 0,
        sentenceIndex: params.progressContext?.sentenceIndex ?? 0,
      });
    }
    throw new Error(formattedReason);
  };

  // Chunk long scripts only above ~1200 chars so full segments stay cohesive in one natural TTS pass.
  // B2: Cache EVERY non-fallback Gemini chunk immediately on disk under its own key so a failure on chunk 3
  // resumes at chunk 3 without regenerating chunks 1-2.
  const chunks = splitScriptIntoTtsChunks(cleanScript, 1200);
  const chunkOutputs: Array<{ wavBuffer: Buffer; appliedSpeed: number }> = [];
  let anyFallbackUsed = false;
  let anySilentFallback = false;
  let fallbackWarning: string | undefined;
  let fallbackReason: string | undefined;

  const computeChunkCachePath = (chunkText: string) => {
    const chKey = crypto
      .createHash('sha256')
      .update(`chunk:v1:${personaId}:${cacheEngineTag}:${params.voiceoverLanguage || 'English'}:nm=${numberMode}:spd=${effectiveSpeed.toFixed(2)}${tempoCacheTag}:${chunkText}`)
      .digest('hex')
      .slice(0, 24);
    return path.join(TTS_AUDIO_CACHE_DIR, `${chKey}.wav`);
  };

  for (let chIdx = 0; chIdx < chunks.length; chIdx++) {
    const ch = chunks[chIdx];
    const chCachePath = computeChunkCachePath(ch);
    let cachedChunkWav: Buffer | null = null;
    try {
      const buf = await fs.readFile(chCachePath);
      if (buf.length > 100 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && !isWavBufferSilent(buf)) {
        cachedChunkWav = buf;
      }
    } catch {
      // Chunk cache miss
    }

    if (cachedChunkWav) {
      chunkOutputs.push({ wavBuffer: cachedChunkWav, appliedSpeed: 1.0 });
      continue;
    }

    let chRes: Awaited<ReturnType<typeof synthesizeGeminiRawChunk>>;
    try {
      chRes = await synthesizeGeminiRawChunk(ch);
    } catch (err: unknown) {
      if (isVoiceQuotaPausedError(err)) {
        throw new VoiceQuotaPausedError({
          reason: err.reason,
          retryAtMs: err.retryAtMs,
          isDailyQuota: err.isDailyQuota,
          doneSentences: err.doneSentences,
          totalSentences: err.totalSentences,
          blockIndex: err.blockIndex,
          sentenceIndex: err.sentenceIndex,
          chunkIndex: chIdx,
          totalChunks: chunks.length,
        });
      }
      throw err;
    }

    chunkOutputs.push({ wavBuffer: chRes.wavBuffer, appliedSpeed: chRes.appliedSpeed || 1.0 });
    if (!chRes.usedFallback && !chRes.isSilentFallback && !isWavBufferSilent(chRes.wavBuffer)) {
      await fs
        .mkdir(TTS_AUDIO_CACHE_DIR, { recursive: true })
        .then(() => fs.writeFile(chCachePath, chRes.wavBuffer))
        .catch(() => {});
    }
    if (chRes.usedFallback) {
      anyFallbackUsed = true;
      fallbackWarning = chRes.warning || fallbackWarning;
      fallbackReason = chRes.fallbackReason || fallbackReason;
    }
    if (chRes.isSilentFallback || isWavBufferSilent(chRes.wavBuffer)) {
      anySilentFallback = true;
    }
  }

  const allAtUnity = chunkOutputs.every((c) => Math.abs(c.appliedSpeed - 1.0) <= 0.02);
  const allAtTarget = chunkOutputs.every((c) => Math.abs(c.appliedSpeed - effectiveSpeed) <= 0.02);

  let finalWav: Buffer;
  if (allAtTarget) {
    finalWav = await concatWavBuffers(chunkOutputs.map((c) => c.wavBuffer), 70);
  } else if (allAtUnity) {
    const mergedWav = await concatWavBuffers(chunkOutputs.map((c) => c.wavBuffer), 70);
    finalWav = await applyTempoToWavBuffer(mergedWav, effectiveSpeed);
  } else {
    const normalizedBufs: Buffer[] = [];
    for (const c of chunkOutputs) {
      const rem = effectiveSpeed / c.appliedSpeed;
      normalizedBufs.push(Math.abs(rem - 1.0) > 0.02 ? await applyTempoToWavBuffer(c.wavBuffer, rem) : c.wavBuffer);
    }
    finalWav = await concatWavBuffers(normalizedBufs, 70);
  }

  if (!anyFallbackUsed && !anySilentFallback) {
    await fs
      .mkdir(TTS_AUDIO_CACHE_DIR, { recursive: true })
      .then(() => fs.writeFile(cachePath, finalWav))
      .catch(() => {});
  }

  return {
    wavBuffer: finalWav,
    usedFallback: anyFallbackUsed || Boolean(voiceStudioFailureNote),
    isSilentFallback: anySilentFallback || isWavBufferSilent(finalWav),
    engineUsed: anySilentFallback ? 'silent-fallback' : anyFallbackUsed ? 'edge-tts' : 'gemini-tts',
    ...(voiceStudioFailureNote && !anyFallbackUsed
      ? {
          warning: `VoiceStudio unavailable (${voiceStudioFailureNote}) — used Gemini TTS instead.`,
          fallbackReason: voiceStudioFailureNote,
        }
      : fallbackWarning
        ? { warning: fallbackWarning }
        : {}),
    ...(fallbackReason ? { fallbackReason } : {}),
  };
}

export async function generateVoicePreviewSample(
  voiceName: VoiceoverVoice,
  voiceoverLanguage: VoiceoverLanguage = 'English',
  voiceSpeed: number = DEFAULT_VOICE_SPEED,
  options?: {
    voiceEngine?: VoiceEngineId;
    voiceStudioUrl?: string;
    voiceStudioModel?: string;
    voiceStudioVoice?: string;
    ttsNumberMode?: TtsNumberMode;
    voiceLimitPolicy?: VoiceLimitPolicy;
    sampleTextOverride?: string;
    testNumbers?: boolean;
  }
): Promise<{
  wavBuffer: Buffer;
  usedFallback: boolean;
  engineUsed?: string;
  personaDisplayName: string;
  spokenText?: string;
  warning?: string;
  fallbackReason?: string;
}> {
  const personaId = normalizeVoicePersona(voiceName);
  const spec = VOICE_PERSONAS[personaId];
  const effectiveSpeed = normalizeVoiceSpeed(voiceSpeed);
  const numberMode = normalizeTtsNumberMode(options?.ttsNumberMode);
  const sampleText = options?.sampleTextOverride?.trim()
    ? options.sampleTextOverride.trim()
    : options?.testNumbers
      ? TTS_NUMBER_MODE_TEST_PHRASE
      : voiceoverLanguage === 'Nepali'
        ? `नमस्ते! म ${spec.displayName} बोल्दै छु। के तपाईंलाई थाहा छ? आज हामी सँगै mathematics को यो concept रमाइलो तरिकाले बुझ्नेछौं!`
        : `Hello! I am ${spec.displayName}. Did you know how beautifully a geometric picture can reveal why this theorem works? Let us explore together!`;
  const res = await synthesizeVoiceoverWav({
    script: sampleText,
    voiceName: personaId,
    voiceoverLanguage,
    voiceSpeed: effectiveSpeed,
    voiceLimitPolicy: normalizeVoiceLimitPolicy(options?.voiceLimitPolicy),
    voiceEngine: options?.voiceEngine,
    voiceStudioUrl: options?.voiceStudioUrl,
    voiceStudioModel: options?.voiceStudioModel,
    voiceStudioVoice: options?.voiceStudioVoice,
    ttsNumberMode: numberMode,
  });
  return {
    wavBuffer: res.wavBuffer,
    usedFallback: res.usedFallback,
    engineUsed: res.engineUsed,
    personaDisplayName: `${spec.displayName} (${spec.ageGroup})`,
    spokenText: normalizeTextForTts(sampleText, voiceoverLanguage, numberMode),
    ...(res.warning ? { warning: res.warning } : {}),
    ...(res.fallbackReason ? { fallbackReason: res.fallbackReason } : {}),
  };
}

export async function generateAnimationStoryboard(params: {
  prompt: string;
  classLevel: AppClassLevel;
  subject: AppSubjectType;
  durationSec: number;
  voiceoverLanguage?: VoiceoverLanguage;
  colorPalette?: PdfPaletteId;
}): Promise<StoryboardPlan> {
  const ai = tryGetAiClient();
  const voLang: VoiceoverLanguage = params.voiceoverLanguage === 'Nepali' ? 'Nepali' : 'English';
  const palId = normalizePaletteId(params.colorPalette, 'light');
  const pal = STUDIO_COLOR_PALETTES[palId];

  const hookInstruction =
    voLang === 'Nepali'
      ? 'Start Scene 1 (sceneType="hook") with a warm, curiosity-sparking Nepali opening such as "के तपाईंलाई थाहा छ? ..." keeping mathematical/technical terms in English!'
      : 'Start Scene 1 (sceneType="hook") with a crisp curiosity-sparking question such as "Did you know? ..." before diving into the visual proof!';

  const narrationInstruction =
    voLang === 'Nepali'
      ? 'Write each scene narration in natural everyday conversational Nepali (Devanagari prose) while keeping ALL math & technical terms in English (e.g., triangle, tangent, slope, derivative, matrix, angle).'
      : 'Write each scene narration in warm, natural spoken English teacher prose without LaTeX backslashes.';

  const response = await generateContentWithFallback(ai, {
    perAttemptTimeoutMs: 45000,
    thinkingLevel: ThinkingLevel.LOW,
    contents: `Create a visual pre-animation Storyboard Plan (4 to 6 frames) for this math video (~${params.durationSec}s total):
Topic Request: "${params.prompt}"
Level / Subject: ${params.classLevel} · ${params.subject}
Active Palette: ${pal.name} (${pal.bg})

Rules:
- ${hookInstruction}
- ${narrationInstruction}
- Pick the best fitting "diagramType" for each frame from ONLY: "triangle" | "circle" | "axes_curve" | "matrix_grid" | "surface_3d" | "venn_blocks" | "formula_card"
- Pick "sceneType" from ONLY: "hook" | "setup" | "construction" | "derivation" | "proof_summary" | "3d_view"
- Keep "keyFormula" concise ASCII/Unicode math text (e.g. "a² + b² = c²" or "df/dx = lim (f(x+h)-f(x))/h")
- Keep "visualElements" to 3–5 concise visual components shown on frame.`,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        topicTitle: { type: Type.STRING },
        hookPhrase: { type: Type.STRING },
        learningGoal: { type: Type.STRING },
        scenes: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              sceneNumber: { type: Type.INTEGER },
              title: { type: Type.STRING },
              sceneType: { type: Type.STRING },
              diagramType: { type: Type.STRING },
              keyFormula: { type: Type.STRING },
              visualElements: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              cameraNote: { type: Type.STRING },
              durationSec: { type: Type.INTEGER },
              narration: { type: Type.STRING },
            },
            required: [
              'sceneNumber',
              'title',
              'sceneType',
              'diagramType',
              'keyFormula',
              'visualElements',
              'cameraNote',
              'durationSec',
              'narration',
            ],
          },
        },
      },
      required: ['topicTitle', 'hookPhrase', 'learningGoal', 'scenes'],
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim()) as StoryboardPlan;
  const validSceneTypes = new Set(['hook', 'setup', 'construction', 'derivation', 'proof_summary', '3d_view']);
  const validDiagrams = new Set([
    'triangle',
    'circle',
    'axes_curve',
    'matrix_grid',
    'surface_3d',
    'venn_blocks',
    'formula_card',
  ]);
  return {
    topicTitle: parsed.topicTitle || 'Mathematics Lesson',
    hookPhrase: parsed.hookPhrase || (voLang === 'Nepali' ? 'के तपाईंलाई थाहा छ?' : 'Did you know?'),
    learningGoal: parsed.learningGoal || '',
    scenes: Array.isArray(parsed.scenes)
      ? parsed.scenes.map((s, idx) => ({
          ...s,
          sceneNumber: s.sceneNumber || idx + 1,
          sceneType: (validSceneTypes.has(s.sceneType) ? s.sceneType : idx === 0 ? 'hook' : 'derivation') as StoryboardPlan['scenes'][number]['sceneType'],
          diagramType: (validDiagrams.has(s.diagramType) ? s.diagramType : 'formula_card') as StoryboardPlan['scenes'][number]['diagramType'],
          visualElements: Array.isArray(s.visualElements) ? s.visualElements.slice(0, 5) : [],
          durationSec: Math.max(4, Math.min(90, Number(s.durationSec || 10))),
        }))
      : [],
  };
}

export async function editSceneWithAi(params: {
  pythonCode: string;
  sceneClassName?: string;
  targetSceneIndex: number;
  targetSceneLabel: string;
  lineStart: number;
  lineEnd: number;
  codeExcerpt: string;
  instruction: string;
  currentNarration?: string;
  speedMultiplier?: number;
  orientation: '16:9' | '9:16';
  backgroundColor: 'dark' | 'white';
  voiceoverLanguage?: VoiceoverLanguage;
}): Promise<{
  sceneClassName: string;
  pythonCode: string;
  updatedSceneNarration: string;
  changeSummary: string;
}> {
  const ai = tryGetAiClient();
  const voLang: VoiceoverLanguage = params.voiceoverLanguage === 'Nepali' ? 'Nepali' : 'English';
  const speedNote =
    params.speedMultiplier && Math.abs(params.speedMultiplier - 1.0) > 0.04
      ? `The teacher also wants Scene ${params.targetSceneIndex + 1} paced at ${params.speedMultiplier.toFixed(2)}x speed (adjust run_time / self.wait inside this scene's block proportionally if natural, or keep animations clean so runtime pacing scales smoothly).`
      : '';

  const narrationRule =
    voLang === 'Nepali'
      ? `Write updatedSceneNarration in natural everyday conversational Nepali (Devanagari prose) while keeping ALL mathematical & technical terms in English (no Sanskritized math terms). ${ENGLISH_WORD_NUMBERS_RULE} ${NO_SUBTITLES_RULE} Pure plain spoken text without LaTeX backslashes.`
      : `Write updatedSceneNarration in calm, warm spoken English classroom prose matching the updated visual step. ${ENGLISH_WORD_NUMBERS_RULE} ${NO_SUBTITLES_RULE} Pure plain spoken text without LaTeX backslashes.`;

  const response = await generateContentWithFallback(ai, {
    perAttemptTimeoutMs: 75000,
    thinkingLevel: ThinkingLevel.MEDIUM,
    systemInstruction: GENERATION_SYSTEM_INSTRUCTION,
    contents: `You are editing ONE specific scene section inside an existing Manim Community Edition v0.22 script.
STRICT PRESERVATION RULE: Keep EVERY other scene section, helper method, imports, camera background_color, and Scene class structure intact! Edit ONLY Scene #${params.targetSceneIndex + 1} ("${params.targetSceneLabel}", lines ${params.lineStart}–${params.lineEnd} and any helper method it calls) according to the teacher's instruction.
${speedNote}

Teacher's edit instruction for Scene #${params.targetSceneIndex + 1}: "${params.instruction}"
Target orientation: ${params.orientation}
Target background: ${params.backgroundColor === 'white' ? 'Clean White (#FFFFFF)' : 'Dark Slate (#0F172A)'}

Current scene narration: "${params.currentNarration || '(none yet)'}"
${narrationRule}

Target scene code excerpt (lines ${params.lineStart}–${params.lineEnd}):
\`\`\`python
${params.codeExcerpt}
\`\`\`

Full Manim script:
\`\`\`python
${params.pythonCode}
\`\`\`

Return the complete updated Manim script, exact sceneClassName, updatedSceneNarration for Scene #${params.targetSceneIndex + 1}, and a crisp 1-sentence changeSummary.`,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        sceneClassName: { type: Type.STRING },
        pythonCode: { type: Type.STRING },
        updatedSceneNarration: { type: Type.STRING },
        changeSummary: { type: Type.STRING },
      },
      required: ['sceneClassName', 'pythonCode', 'updatedSceneNarration', 'changeSummary'],
    },
  });

  const raw = (response.text ?? '{}').trim();
  const parsed = JSON.parse(raw) as {
    sceneClassName: string;
    pythonCode: string;
    updatedSceneNarration: string;
    changeSummary: string;
  };
  const simplified = isDestructivelySimplified(params.pythonCode, parsed.pythonCode || '');
  if (simplified) {
    throw new Error(
      `Scene edit aborted because the AI response ${simplified}. Please rephrase your instruction specifically for Scene ${params.targetSceneIndex + 1}.`
    );
  }
  return parsed;
}

export interface CodeRelevanceAndEditResult {
  relevanceStatus: 'aligned' | 'partial_drift' | 'unrelated_or_broken';
  relevanceSummary: string;
  issuesDetected: string[];
  mathAudit: {
    status: 'sound' | 'minor_ambiguity' | 'math_error';
    summary: string;
    findings: string[];
  };
  visualAlternatives: Array<{
    title: string;
    styleTag: string;
    description: string;
    aiEditInstruction: string;
  }>;
  editedCode: string;
  sceneClassName: string;
  editSummary: string;
  shouldSuggestAnimoPrompt: boolean;
  animoPromptSuggestion: string;
  promptRationale: string;
}

export async function analyzeAndAiEditCode(params: {
  pythonCode: string;
  previousCode?: string;
  editInstruction?: string;
  sceneName?: string;
  orientation: '16:9' | '9:16';
  backgroundColor: 'dark' | 'white';
  colorPalette?: PdfPaletteId;
  ongoingPlan?: OngoingPlanContext;
}): Promise<CodeRelevanceAndEditResult> {
  const ai = tryGetAiClient();
  const planBlock = formatOngoingPlanBlock(params.ongoingPlan);
  const paletteBlock = formatPalettePromptBlock(params.colorPalette, params.backgroundColor);
  const prevBlock =
    params.previousCode && params.previousCode.trim()
      ? `\nPREVIOUS WORKING CODE:\n\`\`\`python\n${params.previousCode.slice(0, 7500)}\n\`\`\`\n`
      : '\n(No prior code snapshot was stored yet — compare current code directly against the ongoing lesson plan and Manim CE v0.22 best practices.)\n';

  const hasInstruction = Boolean(params.editInstruction && params.editInstruction.trim());
  const editDirective = hasInstruction
    ? `TEACHER AI EDIT INSTRUCTION: "${params.editInstruction!.trim()}"
Apply this edit cleanly in exclusive 3Blue1Brown / Animo visual quality (plus automatically fix any detected math/proof errors or ambiguities!) while keeping compatible structure with previous code.`
    : `NO EXPLICIT EDIT INSTRUCTION GIVEN — perform a smart Mathematical Audit + Animo Visual Upgrade:
1. Fix ALL Manim CE v0.22 errors, bezier/always_redraw bugs, 2D/3D camera/surface issues, and any mathematical errors/gaps found in TASK B.
2. Elevate flat or choppy visuals into exclusive Animo / 3Blue1Brown studio choreography (smooth LaggedStart, ValueTracker + always_redraw, animo_card rounded formula cards, TransformMatchingTex, clean PDF paper palette colors).`;

  const response = await generateContentWithFallback(ai, {
    perAttemptTimeoutMs: 95000,
    thinkingLevel: ThinkingLevel.MEDIUM,
    systemInstruction: GENERATION_SYSTEM_INSTRUCTION,
    contents: `Perform four comprehensive tasks on this Manim Community Edition v0.22 script (works for both 2D and complex 3D ThreeDScene scripts${params.sceneName ? `; target scene: ${params.sceneName}` : ''}):

TASK A — CODE RELEVANCE CHECK:
Compare CURRENT CODE against PREVIOUS WORKING CODE and ONGOING LESSON PLAN for variable/helper/topic continuity ("aligned", "partial_drift", or "unrelated_or_broken").

TASK B — MATHEMATICAL RELEVANCE, SOLUTION & PROOF AMBIGUITY AUDIT:
Carefully verify the mathematics inside the animation!
- Check algebraic signs, formulas, derivatives/integrals, limits, matrix dimensions, trigonometric identities, geometric constraints (e.g. non-right triangles falsely marked 90°, domain gaps like divide-by-zero, misleading visual scale, or skipped proof steps causing student ambiguity).
- Report findings in mathAudit (status: "sound" | "minor_ambiguity" | "math_error", summary, findings[]), AND automatically fix any math/proof bug in editedCode!

TASK C — 3 EXCLUSIVE INTERNET & CREATOR VISUAL ALTERNATIVES:
Suggest 3 noticeably better visual metaphors inspired by top math animators (Animo, 3Blue1Brown, Think Twice, Reducible) — e.g., geometric dissection/shearing instead of static equation text, continuous ValueTracker morphing, phase-portrait / 3D Surface contour view, or complex-plane phasor — each with a ready-to-apply aiEditInstruction.

TASK D — POWERFUL AI CODE EDIT + ANIMO PROMPT SUGGESTION:
${editDirective}
${planBlock}${prevBlock}
Target orientation: ${params.orientation}
Active Studio Palette:
${paletteBlock}

CURRENT CODE:
\`\`\`python
${params.pythonCode.slice(0, 9500)}
\`\`\`

Also populate animoPromptSuggestion (an exclusive, studio-grade multi-act 3B1B/Animo prompt using the active palette) and promptRationale.`,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        relevanceStatus: { type: Type.STRING },
        relevanceSummary: { type: Type.STRING },
        issuesDetected: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
        mathAudit: {
          type: Type.OBJECT,
          properties: {
            status: { type: Type.STRING },
            summary: { type: Type.STRING },
            findings: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: ['status', 'summary', 'findings'],
        },
        visualAlternatives: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              styleTag: { type: Type.STRING },
              description: { type: Type.STRING },
              aiEditInstruction: { type: Type.STRING },
            },
            required: ['title', 'styleTag', 'description', 'aiEditInstruction'],
          },
        },
        editedCode: { type: Type.STRING },
        sceneClassName: { type: Type.STRING },
        editSummary: { type: Type.STRING },
        shouldSuggestAnimoPrompt: { type: Type.BOOLEAN },
        animoPromptSuggestion: { type: Type.STRING },
        promptRationale: { type: Type.STRING },
      },
      required: [
        'relevanceStatus',
        'relevanceSummary',
        'issuesDetected',
        'mathAudit',
        'visualAlternatives',
        'editedCode',
        'sceneClassName',
        'editSummary',
        'shouldSuggestAnimoPrompt',
        'animoPromptSuggestion',
        'promptRationale',
      ],
    },
  });

  const raw = (response.text ?? '{}').trim();
  const parsed = JSON.parse(raw) as CodeRelevanceAndEditResult;
  const normStatus =
    parsed.relevanceStatus === 'partial_drift' || parsed.relevanceStatus === 'unrelated_or_broken'
      ? parsed.relevanceStatus
      : 'aligned';
  const normMathStatus =
    parsed.mathAudit?.status === 'minor_ambiguity' || parsed.mathAudit?.status === 'math_error'
      ? parsed.mathAudit.status
      : 'sound';
  return {
    ...parsed,
    relevanceStatus: normStatus,
    issuesDetected: Array.isArray(parsed.issuesDetected) ? parsed.issuesDetected : [],
    mathAudit: {
      status: normMathStatus,
      summary: parsed.mathAudit?.summary || 'Mathematical steps and equations verified.',
      findings: Array.isArray(parsed.mathAudit?.findings) ? parsed.mathAudit.findings : [],
    },
    visualAlternatives: Array.isArray(parsed.visualAlternatives) ? parsed.visualAlternatives.slice(0, 3) : [],
  };
}

export interface AnimoPromptSuggestionResult {
  assessment: string;
  enhancedPrompt: string;
  alternativeLabel: string;
  alternativePrompt: string;
}

export async function suggestAnimoPrompt(params: {
  prompt: string;
  classLevel: AppClassLevel;
  subject: AppSubjectType;
  backgroundColor: 'dark' | 'white';
  colorPalette?: PdfPaletteId;
  orientation: '16:9' | '9:16';
  durationSec: number;
}): Promise<AnimoPromptSuggestionResult> {
  const ai = tryGetAiClient();
  const paletteBlock = formatPalettePromptBlock(params.colorPalette, params.backgroundColor);
  const hookListSummary = HOOK_LIBRARY.map((h, i) => `${i + 1}. ${h.label}: ${h.description}`).join('\n');

  const response = await generateContentWithFallback(ai, {
    perAttemptTimeoutMs: 45000,
    thinkingLevel: ThinkingLevel.LOW,
    contents: `An educator drafted this math animation request for ${params.classLevel} (${params.subject}, ${params.orientation}, ~${params.durationSec}s):
"${params.prompt}"

Active Color Palette:
${paletteBlock}

HOOK LIBRARY (pick a topic-matched concrete hook for enhancedPrompt, and a DIFFERENT hook type for alternativePrompt):
${hookListSummary}

Rewrite and elevate this into:
1. assessment: 1–2 concise sentences explaining how starting with a concrete 8–12s focus-catcher hook and visual-first Act 0–6 choreography makes the lesson memorable.
2. enhancedPrompt: A complete, crystal-clear Act 0–6 lesson prompt explicitly following this structure:
   - ACT 0 — FOCUS CATCHER (first 8–12 seconds, NO title card yet): write the EXACT first 10 seconds — concrete picture moving in second 1, the exact spoken question creating a curiosity gap, and short on-screen visual cue (big "?" or 3-2-1 countdown). Fade in lesson title (max 30 chars) only after the question is planted.
   - ACT 1 — INTUITION (shapes before formulas, natural Nepal daily-life example if helpful)
   - ACT 2 — CONTINUOUS MOTION (one ValueTracker morphing the picture)
   - ACT 3 — RECALL FORMULA + WORKED EXAMPLE (rule name exact as textbook)
   - ACT 4 — THE NUMERICAL, EVERY STEP (substitution, bridge steps, operation, check)
   - ACT 5 — CLEAN EXAM SOLUTION (Given / To find / Solution / Therefore + Exam Tip)
   - ACT 6 — RECAP in three lines + pause-and-try practice question.
   Include these voice/visual rules verbatim inside enhancedPrompt: natural Nepali narration with English technical terms and operations (numerator, denominator, bracket, term, sign, base, plus, minus, multiplied by, over, equals); ${ENGLISH_WORD_NUMBERS_RULE} Never use Hindi words. ${NO_SUBTITLES_RULE} ${WATERMARK_AUTOMATIC_RULE} Styled with the active palette above.
3. alternativeLabel & alternativePrompt: A complete alternative Act 0–6 prompt using a DIFFERENT hook type from the library above and a different visual metaphor, keeping the exact same English terms, English-word numbers, no Hindi, and no subtitles rules.`,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        assessment: { type: Type.STRING },
        enhancedPrompt: { type: Type.STRING },
        alternativeLabel: { type: Type.STRING },
        alternativePrompt: { type: Type.STRING },
      },
      required: ['assessment', 'enhancedPrompt', 'alternativeLabel', 'alternativePrompt'],
    },
  });

  const raw = (response.text ?? '{}').trim();
  return JSON.parse(raw) as AnimoPromptSuggestionResult;
}

// ==============================================================================
// Notebook Detail Engine: Targeted "Add This Detail" & Multimodal Notebook Import
// ==============================================================================

export async function generateMissingDetailAnnotation(params: {
  plan: NotebookSolutionPlan;
  patternId: NotebookPatternId;
  language?: VoiceoverLanguage;
  paletteId?: PdfPaletteId;
}): Promise<{
  added: boolean;
  reason?: string;
  annotation?: Annotation;
  updatedPlan: NotebookSolutionPlan;
  report: DetailReport;
  pythonCode?: string;
}> {
  const { plan, patternId } = params;
  const lang = params.language || 'Nepali';
  const cloned: NotebookSolutionPlan = JSON.parse(JSON.stringify(plan));

  const activeDetailRouting = getActiveAiRouting();
  const canUseArenaForDetail =
    activeDetailRouting?.aiProvider === 'arena' ||
    (activeDetailRouting?.aiProvider !== 'gemini' && isArenaConfigured());

  // If neither Gemini nor Arena key is available, enrich from deterministic topic demo matching the pattern
  if (!process.env.GEMINI_API_KEY && !canUseArenaForDetail) {
    const demo =
      plan.playbookId === 'indices_surds'
        ? buildGoldenIndicesPlan(plan.detail_level)
        : buildGoldenDemoPlanByTopic(plan.playbookId, plan.detail_level);
    const candidates: Annotation[] = [
      ...(demo.alt_forms || []),
      ...(demo.steps || []).flatMap((s) => s.annotations || []),
      ...(demo.second_methods || []),
      ...(demo.reasons_last || []),
    ];
    const match = candidates.find((a) => getAnnotationPatternId(a) === patternId) || {
      kind: 'margin_note',
      text_en: `${NOTEBOOK_PATTERN_META[patternId].shortName} check`,
      narration: `यहाँ ${NOTEBOOK_PATTERN_META[patternId].name} ध्यान दिएर हेरौँ।`,
    };
    const check = verifySingleAnnotation(match);
    if (!check.ok || !check.normalized) {
      const { verifiedPlan, report } = verifyAndFilterNotebookPlan(cloned, { language: lang });
      return { added: false, reason: check.reason, updatedPlan: verifiedPlan, report };
    }
    const norm = check.normalized;
    if (norm.kind === 'alt_form') cloned.alt_forms = [...(cloned.alt_forms || []), norm];
    else if (norm.kind === 'reason_last') cloned.reasons_last = [...(cloned.reasons_last || []), norm];
    else if (norm.kind === 'second_method' || norm.kind === 'key_sequence')
      cloned.second_methods = [...(cloned.second_methods || []), norm];
    else if (cloned.steps?.[0]) cloned.steps[0].annotations = [...(cloned.steps[0].annotations || []), norm];

    const synth = synthesizeNotebookLessonPython({ plan: cloned, paletteId: params.paletteId });
    const staticCheck = await evaluateScriptStudioReady(synth.code, synth.sceneClassName);
    const { verifiedPlan, report } = verifyAndFilterNotebookPlan(cloned, {
      language: lang,
      ...staticCheck,
      assertCount: synth.assertCount,
    });
    return { added: true, annotation: norm, updatedPlan: verifiedPlan, report, pythonCode: synth.code };
  }

  const ai = tryGetAiClient();
  const meta = NOTEBOOK_PATTERN_META[patternId];
  const promptText = `You are enriching an existing MathMotion Notebook lesson with one specific missing annotation pattern.
Pattern requested: ${patternId} — ${meta.name} (${meta.description}).
Question: ${plan.question}
Existing steps:
${(plan.steps || []).map((s) => `  Step ${s.stepNumber}: ${s.expression_latex} => ${s.result_latex || ''}`).join('\n')}
Target narration language: ${lang} (Nepali + English technical terms & English math operations; ${ENGLISH_WORD_NUMBERS_RULE} never use बटा, भागिएको, अंश, हर, कोष्ठक, आधार, कर्ण).

Return JSON with:
- targetStep: integer (0 for alt_forms, 1..N for step annotations, 99 for second_methods, 100 for reasons_last)
- annotationJson: valid JSON object string matching the exact Annotation union for ${patternId}.`;

  const response = await generateContentWithFallback(ai, {
    contents: promptText,
    thinkingLevel: ThinkingLevel.LOW,
    perAttemptTimeoutMs: 40000,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        targetStep: { type: Type.INTEGER },
        annotationJson: { type: Type.STRING },
      },
      required: ['targetStep', 'annotationJson'],
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim()) as {
    targetStep: number;
    annotationJson: string;
  };
  const ann = JSON.parse(parsed.annotationJson) as Annotation;
  if (ann.kind === 'procedure' && (patternId === 'D6' || patternId === 'D7' || patternId === 'D8')) {
    ann.pattern_id = patternId;
  }

  const check = verifySingleAnnotation(ann);
  if (!check.ok || !check.normalized) {
    const { verifiedPlan, report } = verifyAndFilterNotebookPlan(cloned, { language: lang });
    return {
      added: false,
      reason: check.reason || `Generated ${patternId} failed deterministic verification.`,
      updatedPlan: verifiedPlan,
      report,
    };
  }

  const verifiedAnn = check.normalized;
  if (verifiedAnn.kind === 'alt_form') {
    cloned.alt_forms = [...(cloned.alt_forms || []), verifiedAnn];
  } else if (verifiedAnn.kind === 'reason_last') {
    cloned.reasons_last = [...(cloned.reasons_last || []), verifiedAnn];
  } else if (verifiedAnn.kind === 'second_method' || verifiedAnn.kind === 'key_sequence') {
    cloned.second_methods = [...(cloned.second_methods || []), verifiedAnn];
  } else if (cloned.steps && cloned.steps.length > 0) {
    const stepObj =
      cloned.steps.find((s) => s.stepNumber === parsed.targetStep) ||
      cloned.steps[cloned.steps.length - 1];
    stepObj.annotations = [...(stepObj.annotations || []), verifiedAnn];
  }

  const synth = synthesizeNotebookLessonPython({ plan: cloned, paletteId: params.paletteId });
  const staticCheck = await evaluateScriptStudioReady(synth.code, synth.sceneClassName);
  const { verifiedPlan, report } = verifyAndFilterNotebookPlan(cloned, {
    language: lang,
    ...staticCheck,
    assertCount: synth.assertCount,
  });
  return {
    added: true,
    annotation: verifiedAnn,
    updatedPlan: verifiedPlan,
    report,
    pythonCode: synth.code,
  };
}

export async function importNotebookPages(params: {
  files: { mimeType: string; dataBase64: string; name?: string }[];
  classLevel?: string;
  subject?: string;
  language?: VoiceoverLanguage;
}): Promise<{
  imported: ImportedNotebookResult;
  mergedPlan: NotebookSolutionPlan;
  report: DetailReport;
  pythonCode: string;
  sceneClassName: string;
}> {
  if (!params.files || params.files.length === 0 || params.files.length > 6) {
    throw new Error('Please upload between 1 and 6 notebook images or PDF pages.');
  }
  const allowedMimes = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'application/pdf']);
  for (const f of params.files) {
    if (!allowedMimes.has(f.mimeType.toLowerCase())) {
      throw new Error(`Unsupported file type "${f.mimeType}". Use PNG, JPEG, WEBP, or PDF.`);
    }
  }

  const activeImportRouting = getActiveAiRouting();
  const canUseArenaForImport =
    activeImportRouting?.aiProvider === 'arena' ||
    (activeImportRouting?.aiProvider !== 'gemini' && isArenaConfigured());

  // Offline / Demo preview response if neither Gemini nor Arena key is set
  if (!process.env.GEMINI_API_KEY && !canUseArenaForImport) {
    const demo = buildGoldenIndicesPlan('notebook');
    const teacherNotes: TeacherNote[] = [
      { step: 1, kind: 'substitution', text: 'Let 7^x = a (from notebook margin)', source: 'imported' },
      { step: 2, kind: 'shortcut', text: 'Shortcut: a b/c = (a x c + b)/c', source: 'imported' },
      { step: 4, kind: 'factor_table', text: 'Pick factors of 49 with sum -50', source: 'imported' },
    ];
    demo.teacher_notes = teacherNotes;
    const imported: ImportedNotebookResult = {
      question: demo.question,
      workingLines: [
        'Alt form: 7^x + 7^(-x) = 7 1/7 (reason at last)',
        'Let 7^x = a',
        'Here, a/1 + 1/a = (7 x 7 + 1)/7 = 50/7',
        '7(a^2 + 1) = 50a => 7a^2 - 50a + 7 = 0',
        'Factors of 49: (1,49), (7,7) -> pick -1, -49',
        'Either a - 7 = 0 OR 7a - 1 = 0 => x = 1, -1',
        'Reason at last: 1/7 = 1/7^1 = 7^(-1)',
      ],
      teacher_notes: teacherNotes,
      annotations: [
        ...(demo.alt_forms || []),
        ...(demo.steps || []).flatMap((s) => s.annotations || []),
        ...(demo.second_methods || []),
        ...(demo.reasons_last || []),
      ],
      unreadableFlags: [
        {
          id: 'u1',
          snippet: 'Casio MODE 5 3',
          context: 'Right column margin note',
          suggested: 'Casio fx-991ES MODE 5 3',
        },
      ],
      mergeDiffSummary: [
        'Kept your substitution note (7^x = a) and mixed-fraction shortcut',
        'Verified & kept D11 factor table for 49 and D13 Either/Or branches',
        'Verified D10/D12 Casio Mode 5-3 calculator check (x = 7, 1/7)',
      ],
      detectedTopicPlaybook: 'indices_surds',
    };
    const synth = synthesizeNotebookLessonPython({ plan: demo });
    const staticCheck = await evaluateScriptStudioReady(synth.code, synth.sceneClassName);
    const { verifiedPlan, report } = verifyAndFilterNotebookPlan(demo, {
      language: params.language || 'Nepali',
      ...staticCheck,
      assertCount: synth.assertCount,
    });
    return {
      imported,
      mergedPlan: verifiedPlan,
      report,
      pythonCode: synth.code,
      sceneClassName: synth.sceneClassName,
    };
  }

  const ai = getAiClient();
  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
    {
      text: `You are reading a mathematics teacher's handwritten notebook pages (${params.files.length} page(s) in order, ${params.classLevel || 'Class 10'} ${params.subject || 'Mathematics'}).
Read carefully:
1. Main question and any alternate question phrasing ("can also be written as...") -> map to D1 alt_form and D2 reason_last.
2. Every working equation line in order.
3. EVERY annotation on the page: circled parts/letters (D3 substitution, D7 circled operation), side shortcut boxes (D4), "Here," bridge rewrites (D5), procedure words/arrows (D6/D7/D8), standard form labels (D9), two-column second methods / Casio calculator notes (D10/D12), factor-pair tables + sign rules (D11), Either/Or columns (D13), named rule reminders (D14), arrows connecting results to notes (D15), and margin teacher comments (D16).
4. Keep the teacher's exact mathematical expressions and good English phrasing (keep margin/screen lines <= 40 chars). If any handwritten word/symbol is unclear, list it in unreadableFlags with your suggested reading.

Return JSON containing question, workingLines, unreadableFlags, mergeDiffSummary, and solutionJson (string matching NotebookSolutionPlan schema).`,
    },
  ];
  for (const f of params.files) {
    parts.push({
      inlineData: {
        mimeType: f.mimeType === 'image/jpg' ? 'image/jpeg' : f.mimeType,
        data: f.dataBase64,
      },
    });
  }

  const response = await generateContentWithFallback(ai, {
    contents: [{ role: 'user', parts }],
    thinkingLevel: ThinkingLevel.MEDIUM,
    perAttemptTimeoutMs: 110000,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        question: { type: Type.STRING },
        workingLines: { type: Type.ARRAY, items: { type: Type.STRING } },
        teacherNotesJson: { type: Type.STRING },
        unreadableFlags: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.STRING },
              snippet: { type: Type.STRING },
              context: { type: Type.STRING },
              suggested: { type: Type.STRING },
            },
            required: ['id', 'snippet', 'context', 'suggested'],
          },
        },
        mergeDiffSummary: { type: Type.ARRAY, items: { type: Type.STRING } },
        solutionJson: { type: Type.STRING },
      },
      required: ['question', 'workingLines', 'unreadableFlags', 'mergeDiffSummary', 'solutionJson'],
    },
  });

  const raw = JSON.parse((response.text ?? '{}').trim()) as {
    question: string;
    workingLines: string[];
    teacherNotesJson?: string;
    unreadableFlags: { id: string; snippet: string; context: string; suggested: string }[];
    mergeDiffSummary: string[];
    solutionJson: string;
  };

  let teacherNotes: TeacherNote[] = [];
  if (raw.teacherNotesJson) {
    try {
      const tn = JSON.parse(raw.teacherNotesJson);
      if (Array.isArray(tn)) teacherNotes = tn;
    } catch {
      teacherNotes = [];
    }
  }

  const playbookId = detectTopicPlaybook(raw.question, '');
  let basePlan: NotebookSolutionPlan;
  try {
    const parsedSol = JSON.parse(raw.solutionJson) as NotebookSolutionPlan;
    basePlan = {
      ...parsedSol,
      question: parsedSol.question || raw.question,
      playbookId: parsedSol.playbookId || playbookId,
      detail_level: 'notebook',
      teacher_notes: teacherNotes.length > 0 ? teacherNotes : parsedSol.teacher_notes || [],
    };
  } catch {
    basePlan = buildGoldenDemoPlanByTopic(playbookId, 'notebook');
    basePlan.question = raw.question;
    basePlan.teacher_notes = teacherNotes;
  }

  const { verifiedPlan: checkedPlan, removedUnverified } = verifyAndFilterNotebookPlan(basePlan, {
    language: params.language || 'Nepali',
  });
  const synth = synthesizeNotebookLessonPython({ plan: checkedPlan });
  const staticCheck = await evaluateScriptStudioReady(synth.code, synth.sceneClassName);
  const { report } = verifyAndFilterNotebookPlan(checkedPlan, {
    language: params.language || 'Nepali',
    ...staticCheck,
    assertCount: synth.assertCount,
  });

  const diffList = [...(raw.mergeDiffSummary || [])];
  if (teacherNotes.length > 0) {
    diffList.unshift(`Kept ${teacherNotes.length} note(s) from your notebook pages`);
  }
  if (removedUnverified.length > 0) {
    diffList.push(`Dropped ${removedUnverified.length} unverified annotation(s) during math check`);
  }

  const allAnns = [
    ...(checkedPlan.alt_forms || []),
    ...(checkedPlan.steps || []).flatMap((s) => s.annotations || []),
    ...(checkedPlan.second_methods || []),
    ...(checkedPlan.reasons_last || []),
  ];

  return {
    imported: {
      question: checkedPlan.question,
      workingLines: raw.workingLines || [],
      teacher_notes: checkedPlan.teacher_notes || [],
      annotations: allAnns,
      unreadableFlags: raw.unreadableFlags || [],
      mergeDiffSummary: diffList,
      detectedTopicPlaybook: checkedPlan.playbookId,
    },
    mergedPlan: checkedPlan,
    report,
    pythonCode: synth.code,
    sceneClassName: synth.sceneClassName,
  };
}

// ==============================================================================
// Gemini "Vibe Coding" Surgical Code Editor (/api/vibe/edit)
// ==============================================================================

export interface VibeEditHistoryEntry {
  role: 'user' | 'assistant';
  text: string;
}
export type VibeEditHistoryItem = VibeEditHistoryEntry;
export type VibeEditTarget = 'picture' | 'voice';
export type VibeModelTier = 'fast' | 'careful';

export interface VibeEditPatchHunk {
  startLine: number;
  endLine: number;
  replacement: string;
}

export interface VibeEditResult {
  patchedCode: string;
  sceneClassName: string;
  summary: string;
  changedBlocks: number[];
  risks: string[];
  tokensUsed: number;
  narrationLintIssues?: string[];
  providerUsed?: 'gemini' | 'arena';
  modelUsed?: string;
}

function applySurgicalLinePatches(
  originalCode: string,
  hunks: VibeEditPatchHunk[]
): { patchedCode: string; appliedLineRanges: Array<{ start: number; end: number }> } {
  const lines = originalCode.split(/\r?\n/);
  const sorted = [...hunks]
    .filter(
      (h) =>
        Number.isFinite(h.startLine) &&
        Number.isFinite(h.endLine) &&
        h.startLine >= 1 &&
        h.endLine >= h.startLine &&
        h.startLine <= lines.length
    )
    .sort((a, b) => b.startLine - a.startLine);

  const ranges: Array<{ start: number; end: number }> = [];
  let prevStart = Number.POSITIVE_INFINITY;
  for (const h of sorted) {
    const startIdx = Math.max(0, Math.round(h.startLine) - 1);
    const endIdx = Math.min(lines.length - 1, Math.round(h.endLine) - 1);
    if (endIdx >= prevStart) {
      // Skip overlapping duplicate hunk to avoid corrupting indices
      continue;
    }
    prevStart = startIdx;
    const replacementLines = String(h.replacement ?? '').split(/\r?\n/);
    lines.splice(startIdx, endIdx - startIdx + 1, ...replacementLines);
    ranges.push({ start: startIdx + 1, end: startIdx + Math.max(1, replacementLines.length) });
  }

  return {
    patchedCode: lines.join('\n'),
    appliedLineRanges: ranges,
  };
}

function detectChangedBlocksFromRanges(
  patchedCode: string,
  ranges: Array<{ start: number; end: number }>
): number[] {
  if (ranges.length === 0) return [];
  const lines = patchedCode.split(/\r?\n/);
  const changed = new Set<number>();

  // Map each line to its block index via if self._want(N): or sequential self.voiceover( calls
  const lineBlock = new Array<number>(lines.length + 1).fill(-1);
  let curBlock = -1;
  let seqVoIdx = 0;
  let inWantBlock = false;
  let wantIndent = 0;
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    const trimmed = ln.trim();
    const indent = ln.length - ln.trimStart().length;
    const wantMatch = ln.match(/^\s*if\s+self\._want\s*\(\s*['"]?(\d+)['"]?\s*\)\s*:/);
    if (wantMatch) {
      curBlock = Number.parseInt(wantMatch[1], 10);
      inWantBlock = true;
      wantIndent = indent;
    } else if (inWantBlock && trimmed && indent <= wantIndent) {
      inWantBlock = false;
      curBlock = -1;
    }
    if (!inWantBlock && /\bwith\s+self\.voiceover\s*\(/.test(ln)) {
      curBlock = seqVoIdx++;
    }
    lineBlock[i + 1] = curBlock;
  }

  for (const r of ranges) {
    for (let ln = Math.max(1, r.start); ln <= Math.min(lines.length, r.end); ln++) {
      if (lineBlock[ln] >= 0) {
        changed.add(lineBlock[ln]);
      }
    }
  }
  return Array.from(changed).sort((a, b) => a - b);
}

function cleanVoiceoverNumbersInCode(code: string): { code: string; lintIssues: string[] } {
  const issues: string[] = [];
  const updated = code.replace(
    /(\bself\.voiceover\s*\(\s*(?:text\s*=\s*)?)(['"])((?:\\.|(?!\2).)*)\2/g,
    (_full, prefix, quote, inner) => {
      const converted = convertNumbersAndMathSpeechToEnglish(inner);
      const lintRes = lintNepaliEnglishNarration(converted, 'Nepali');
      if (!lintRes.passed) {
        issues.push(...lintRes.issues);
      }
      const escaped = converted.replace(new RegExp(quote, 'g'), quote === '"' ? "'" : '"');
      return `${prefix}${quote}${escaped}${quote}`;
    }
  );
  return { code: updated, lintIssues: Array.from(new Set(issues)) };
}

export async function vibeEditManimCode(params: {
  code: string;
  instruction: string;
  history?: VibeEditHistoryEntry[];
  palette?: PdfPaletteId;
  backgroundColor?: 'dark' | 'white';
  orientation?: '16:9' | '9:16';
  chapterContext?:
    | { activeChapterId?: string; chapters?: Array<{ id: string; title: string; blocks: string[] }> }
    | Array<{ id: string; title: string; blocks: string[] }>;
  editTarget?: 'picture' | 'voice';
  modelTier?: 'fast' | 'careful';
  aiProvider?: AiCodeProvider;
  arenaModel?: string;
  voiceoverLanguage?: VoiceoverLanguage;
  sceneClassName?: string;
  sceneName?: string;
  classLevel?: string;
  subject?: string;
  topic?: string;
}): Promise<VibeEditResult> {
  const activeRouting = getActiveAiRouting();
  const effectiveRouting = {
    aiProvider: params.aiProvider ?? activeRouting?.aiProvider ?? DEFAULT_AI_CODE_PROVIDER,
    arenaModel: params.arenaModel ?? activeRouting?.arenaModel ?? DEFAULT_ARENA_MODEL,
  };
  return await runWithAiRouting(effectiveRouting, async () => {
  const originalCode = String(params.code || '');
  if (!originalCode.trim()) {
    throw new Error('Generate or paste Manim Python code before vibe coding edits.');
  }
  const instruction = String(params.instruction || '').trim();
  if (!instruction) {
    throw new Error('Describe what you want to change first.');
  }

  const ai = tryGetAiClient();
  const editTarget = params.editTarget === 'voice' ? 'voice' : 'picture';
  const preferCareful = params.modelTier === 'careful';
  const orientation = params.orientation === '9:16' ? '9:16' : '16:9';
  const paletteId = normalizePaletteId(params.palette, params.backgroundColor === 'dark' ? 'dark' : 'light');
  const paletteBlock = formatPalettePromptBlock(paletteId, params.backgroundColor);
  const voLang: VoiceoverLanguage = params.voiceoverLanguage === 'English' ? 'English' : 'Nepali';

  const numberedLines = originalCode
    .split(/\r?\n/)
    .map((ln, idx) => `${idx + 1}: ${ln}`)
    .join('\n');

  const historyBlock =
    params.history && params.history.length > 0
      ? `\nRECENT CONVERSATION (last 6 messages):\n${params.history
          .slice(-6)
          .map((h) => `- ${h.role.toUpperCase()}: ${h.text}`)
          .join('\n')}\n`
      : '';

  const chapterList = Array.isArray(params.chapterContext)
    ? params.chapterContext
    : params.chapterContext?.chapters;
  const chapterHint =
    chapterList && chapterList.length > 0
      ? `\nCHAPTERS IN THIS LESSON:\n${chapterList
          .map((c) => `  Ch ${c.id} (${c.title}): blocks [${c.blocks.join(', ')}]`)
          .join('\n')}\n`
      : '';

  const targetRule =
    editTarget === 'voice'
      ? `VOICE-OVER ONLY EDIT MODE:
- Change ONLY self.voiceover(...) text strings (and keep exact line indentation). NEVER add, delete, or alter Manim visual shapes, coordinates, colors, timings, or play calls.
- Language: ${voLang === 'Nepali' ? 'Natural everyday Nepali sentences with English math terms and operations' : 'Natural clear classroom English'}.
- ${ENGLISH_WORD_NUMBERS_RULE}`
      : `PICTURE & CHOREOGRAPHY EDIT MODE:
- Apply the teacher's visual/timing/layout edit cleanly while preserving every unrelated helper, construct step, animation, color, timing, and text string.
- ${NO_SUBTITLES_RULE}
- ${WATERMARK_AUTOMATIC_RULE}
- ${ENGLISH_WORD_NUMBERS_RULE}
- NEVER hard-code font="..." names (use font=MATH_FONT); NEVER import os/sys/subprocess/open.`;

  const promptContents = `You are performing a SURGICAL line-range edit on a Manim Community Edition v0.22 script.
TEACHER REQUEST: "${instruction}"
Orientation: ${orientation}
${paletteBlock}${chapterHint}${historyBlock}
${targetRule}

NUMBERED PYTHON SOURCE:
\`\`\`python
${numberedLines.slice(0, 26000)}
\`\`\`

Return JSON with:
1. patches: list of { startLine, endLine, replacement } (1-indexed inclusive line numbers from the numbered source above). Make minimal surgical patches only on the lines that need changing — do NOT rewrite untouched parts of the file.
2. summary: crisp 1-sentence summary naming which block(s)/section changed and how (e.g. "Changed block 4: slowed mid-term split and highlighted bracket distribution").
3. sceneClassName: exact Scene subclass name.`;

  let totalTokens = 0;

  const callGeminiForPatch = async (extraRepairContext?: string) => {
    const resp = await generateContentWithFallback(ai, {
      contents: extraRepairContext ? `${promptContents}\n\n${extraRepairContext}` : promptContents,
      systemInstruction: GENERATION_SYSTEM_INSTRUCTION,
      thinkingLevel: preferCareful ? ThinkingLevel.HIGH : ThinkingLevel.MEDIUM,
      preferCareful,
      perAttemptTimeoutMs: 90000,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          sceneClassName: { type: Type.STRING },
          summary: { type: Type.STRING },
          patches: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                startLine: { type: Type.INTEGER },
                endLine: { type: Type.INTEGER },
                replacement: { type: Type.STRING },
              },
              required: ['startLine', 'endLine', 'replacement'],
            },
          },
        },
        required: ['sceneClassName', 'summary', 'patches'],
      },
    });
    totalTokens += Number(resp?.usageMetadata?.totalTokenCount || 0);
    const parsed = JSON.parse((resp.text ?? '{}').trim()) as {
      sceneClassName?: string;
      summary?: string;
      patches?: VibeEditPatchHunk[];
    };
    return parsed;
  };

  const evaluateCandidate = async (parsed: {
    sceneClassName?: string;
    summary?: string;
    patches?: VibeEditPatchHunk[];
  }) => {
    const hunks = Array.isArray(parsed.patches) ? parsed.patches : [];
    if (hunks.length === 0) {
      return { ok: false as const, reason: 'No line patches were produced for your instruction.' };
    }
    const { patchedCode: rawPatched, appliedLineRanges } = applySurgicalLinePatches(originalCode, hunks);
    if (rawPatched.length < Math.round(originalCode.length * 0.8)) {
      return {
        ok: false as const,
        reason: `Rejected destructive shrink (${rawPatched.length} chars vs original ${originalCode.length} chars). Keep unrelated blocks intact.`,
      };
    }
    const simplified = isDestructivelySimplified(originalCode, rawPatched);
    if (simplified) {
      return { ok: false as const, reason: `Edit ${simplified}` };
    }

    const cleanedVoice = cleanVoiceoverNumbersInCode(rawPatched);
    const candidateCode = cleanedVoice.code;
    const sec = validatePythonSecurity(candidateCode);
    if (!sec.safe) {
      return { ok: false as const, reason: sec.reason || 'Patched code failed security check.' };
    }
    const staticCheck = runExtendedStaticCheck(candidateCode, { requireStudioContract: false });
    if (staticCheck.errors.length > 0) {
      return {
        ok: false as const,
        reason: staticCheck.errors.map((e) => e.message).slice(0, 3).join(' | '),
      };
    }

    const sceneName = parsed.sceneClassName || params.sceneClassName || 'MainScene';
    await analyzeManimSegments(candidateCode, sceneName, 1).catch(() => []);
    const changedBlocks = detectChangedBlocksFromRanges(candidateCode, appliedLineRanges);
    const risks = staticCheck.warnings.map((w) => w.message).slice(0, 5);

    const usage = getActiveAiRouting();
    return {
      ok: true as const,
      result: {
        patchedCode: candidateCode,
        sceneClassName: sceneName,
        summary: (parsed.summary || 'Applied surgical edit cleanly.').trim(),
        changedBlocks,
        risks,
        tokensUsed: totalTokens,
        narrationLintIssues: cleanedVoice.lintIssues,
        ...(usage?.lastProviderUsed ? { providerUsed: usage.lastProviderUsed } : {}),
        ...(usage?.lastModelUsed ? { modelUsed: usage.lastModelUsed } : {}),
      } satisfies VibeEditResult,
    };
  };

  const firstAttempt = await callGeminiForPatch();
  const firstEval = await evaluateCandidate(firstAttempt);
  if (firstEval.ok) {
    return firstEval.result;
  }

  // Silent single repair attempt
  const repairAttempt = await callGeminiForPatch(
    `PREVIOUS PATCH ATTEMPT FAILED VALIDATION:\n${firstEval.reason}\n\nFix that exact issue and return valid surgical {startLine, endLine, replacement} hunks that preserve >=80% of the script.`
  );
  const repairEval = await evaluateCandidate(repairAttempt);
  if (repairEval.ok) {
    return { ...repairEval.result, tokensUsed: totalTokens };
  }

  throw new Error(
    `Could not safely apply that edit (${repairEval.reason}). Try targeting one specific block or rephrasing your change.`
  );
  });
}

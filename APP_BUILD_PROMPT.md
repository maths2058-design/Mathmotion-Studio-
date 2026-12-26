# MathMotion Studio — Complete AI Build Prompt (Zero-Gemini Architecture)

> **Purpose:** Paste this entire Markdown specification into any AI coding assistant (Claude, GPT, Cursor, Windsurf, Cline, or a local coding agent) to build **MathMotion Studio** from scratch — including all core features, curriculum helpers, two-pass audio-video sync, **zero Gemini dependencies**, and production-grade extensions.

---

## 1. Role & Project Overview

Build **MathMotion Studio**, a full-stack web application and rendering studio for creating **3Blue1Brown-style mathematical animations** and **Nepal CDC Class 8–10 & Higher Mathematics** educational videos in **Portrait (`9:16`)** and **Landscape (`16:9`)** formats using **Manim Community Edition (`v0.22.1`)**, **FFmpeg**, and **100% Gemini-free AI + TTS backends**.

### Hard Architectural Constraint: NO Gemini Intervention
- **Do NOT** import `@google/genai`, call `generativelanguage.googleapis.com`, or depend on Gemini API keys or Gemini TTS quotas anywhere in the codebase.
- **LLM Layer (Optional & Pluggable):** Use a provider-agnostic `llmAdapter.ts` supporting:
  1. **Local / Offline LLMs** via Ollama / LM Studio / vLLM (`OPENAI_BASE_URL=http://127.0.0.1:11434/v1`),
  2. **Any OpenAI-compatible API** (OpenAI, OpenRouter, Groq, Together, DeepSeek),
  3. **Anthropic Messages API** (`ANTHROPIC_API_KEY`),
  4. **Offline Python Code Mode** — 100% functional without any LLM API key at all.
- **Voiceover / TTS Layer (Zero Quota Wall, Zero API Key Required):**
  1. **Local Neural TTS (Primary Offline Studio Engine):** **Kokoro-82M** (English multi-persona natural speech) and **Piper TTS** (`piper-tts` ONNX local models for offline English & Nepali).
  2. **Free Cloud Neural Fallback:** **`edge-tts`** (Microsoft Edge Neural voices such as `ne-NP-HemkalaNeural`, `ne-NP-SagarNeural`, `en-US-AndrewNeural`, `en-US-AvaNeural`, `en-US-AnaNeural`, `en-US-GuyNeural`, `en-GB-LibbyNeural`) with **`+0Hz` clean pitch** (no pitch warping!) and **native neural `rate` control** (no FFmpeg `atempo` robotic buzz).
  3. **Secondary Fallback:** `gTTS` (`ne` / `en`) and timed silent WAV fallback so renders never crash.

---

## 2. Tech Stack

- **Frontend:** React 19 + TypeScript + Vite + Tailwind CSS v4 + `lucide-react` + PWA (`vite-plugin-pwa` manifest & service worker).
- **Backend:** Node.js + Express (`server.ts` mounting Vite middlewares in dev, serving static `dist/` in production on port `3000`) + TypeScript (`tsx`).
- **Rendering Engine:** Python 3.11 + **Manim Community Edition `v0.22.1`** + Cairo/Pango + FFmpeg + optional TinyTeX (`latex` with automatic Unicode fallback).
- **Optional Distributed Renderer:** Standalone Docker FastAPI/Flask service (`./renderer-service`) selectable via `MANIM_RENDERER_URL`.
- **Persistence:** Configurable local persistent data directory (`MATHMOTION_DATA_DIR=./data`) with atomic temp-file-and-rename JSON store (`projects.json`), media MP4 archive (`data/media/`), and content-addressed caches (`data/cache/`), plus optional SQLite/PostgreSQL + S3 adapter for multi-user cloud deployments.

---

## 3. Core Features (Complete Specification)

### 3.1 Dual Creation Modes
1. **Prompt-to-Animation Mode:**
   - Natural language prompt input + Class Level (`Class 8`, `Class 9`, `Class 10`, `Higher Mathematics`) + Subject (`Compulsory Mathematics`, `Optional Mathematics`, `Calculus & Real Analysis`, `Linear Algebra & Complex`).
   - **Prompt Enhancer & Alternative Proof Suggester (`/api/prompts/suggest-animo`):** Critiques weak single-line prompts and proposes a visual-first 3B1B/Animo choreography + an alternative proof angle.
   - **Interactive Storyboard Planner (`/api/storyboard/plan` + `StoryboardModal`):** Generates a scene-by-scene JSON plan (hook, setup, construction, derivation, summary, key formulas, camera notes, durations, narrations) that users can inspect/edit before code generation.
2. **Python Code Mode (`PythonCodeEditor`):**
   - Full code editor for writing or pasting Manim Python scripts directly (zero LLM calls needed).
   - **Scene Inspector (`/api/python/inspect`):** AST-parses Python to list all `Scene` / `ThreeDScene` / `MovingCameraScene` / `LessonScene` / `VoiceoverScene` classes.
   - **Deterministic Auto-Repair (`/api/python/auto-correct`):** Fixes legacy ManimGL/v0.17 idioms (`ShowCreation` -> `Create`, `TextMobject` -> `Tex`), wraps bare `construct()` functions, converts raw Unicode symbols inside `MathTex` to LaTeX commands, strips unsafe imports, auto-imports `cdc_math_lib`, caps 3D mesh resolutions on timeouts, and guarantees at least one `wait()`/`play()`.
   - **Iterative AI Auto-Fix & Code Refinement (`/api/python/ai-edit`, `/api/jobs/refine-animation`):** Repairs failed scripts from Manim stderr tracebacks or refines existing animations based on natural language instructions.
   - **Security Validator:** AST-blocks dangerous Python modules/calls (`os.system`, `subprocess`, `socket`, `eval`, `exec`, `open` outside allowed paths) before execution.

### 3.2 Rendering Pipeline, Aspect Ratios & Visual Controls
- **Aspect Ratios:** `9:16` Portrait (Reels/Shorts/Mobile) and `16:9` Landscape.
- **Resolutions & Fast Preview:** `360p` Fast Preview (`15fps`, `0.55x` scaled animation timings, skips outro), `480p` (`24fps`), `720p`, `1080p`, `1440p`, `4K` (`30fps`).
- **7 Curated Studio Color Palettes:**
  - *Light (Zero-Glare Classroom):* `classic_white` (Pure Classroom White `#FFFFFF`, default), `warm_editorial` (`#F8F4E8`), `crisp_studio` (`#F4F7FA`), `soft_botanical` (`#FAF6F0`).
  - *Dark (3B1B Studio):* `deep_slate` (`#1C2536`), `charcoal_obsidian` (`#121212`), `midnight_teal` (`#0D1F22`).
- **Whole-Frame Scaling (`textScale` & `objectScale`, `0.7x–1.5x`):** Scales Manim's camera frame (`config.frame_width` / `config.frame_height`) **once** in `cdc_math_lib` so individual text sizes and relative object proportions never break or overlap.
- **Curiosity Hook Intro & Branded Outro (`MathStuffOutroScene`):** Optional opening hook card and closing call-to-action clip (localized in English & Nepali) with matched resolution/FPS muxing.
- **Render Queue, Estimator & Log Inspector:**
  - Real-time **Render Time Estimator** (`estimateRenderTime`) factoring resolution, complexity tier (`Light`, `Moderate`, `Complex`, `Heavy 3D`), object count, LaTeX count, dynamic updaters, and voiceover speed.
  - Bounded concurrent job queue, cancelable background processes (`POST /api/jobs/:jobId/cancel`), and collapsible **View Render Logs** filtering progress-bar spam while highlighting tracebacks (`scene.py:`, `bezier.py`).

### 3.3 Two-Pass Scene-Aligned Voiceover & Per-Segment Cache
1. **Pass 1 — Segment Analysis & Real-Duration TTS Synthesis:**
   - Parses Python AST/line ranges into logical visual segments (`LessonScene` methods or `construct()` blocks).
   - Resolves narration in priority order: **User Scene Editor edits** -> **Embedded Python narration** (`with self.voiceover(...)`, `self.narrate(...)`, `# Narration:`) -> **Auto-generated narration**.
   - Synthesizes each segment's WAV first (`TTS_AUDIO_CACHE_DIR`) and measures exact `getWavDurationSec()`.
2. **Pass 2 — Exact Duration Injection & Isolated Segment Caching:**
   - Injects `voiceover_durations` and `voiceover_segment_durations` JSON maps into `cdc_math_lib.VoiceoverTracker` so Manim animations wait/play for the **exact spoken duration** (no cut-off sentences, no dead air).
   - **Per-Segment Cache (`segmentCache.ts`):** Analyzes variable dependencies across stages (`analyzeStageIsolation`). Unchanged isolated stages reuse cached `mseg-*.mp4` clips and `sync-*.mkv` muxed clips via SHA-256 keys—editing one scene's narration or visual does **not** re-render the whole video.
3. **FFmpeg Frame-Accurate Sync & Concat:**
   - Dual-seek slicing (`-ss coarse -i ... -ss fine`), `setpts` visual stretching (up to `4.0x`) + `tpad=stop_mode=clone` tail padding, single-pass `loudnorm` / `alimiter`, and fast MKV -> MP4 stream concatenation.

### 3.4 Voice Personas, Speed & Bilingual Nepali/English Support
- **6 Distinct Personas:**
  - `rohan_male` (Adult Male · Default Teacher)
  - `ananya_female` (Adult Female · Warm Teacher)
  - `arav_boy` (Boy · Curious Student)
  - `diya_girl` (Girl · Bright Explorer)
  - `hari_elder_male` (Elder Male · Wise Mentor)
  - `shanti_elder_female` (Elder Female · Wise Mentor)
- **Voice Speed (`0.5x – 3.0x`, default `1.5x`):** Presets (`0.8x` to `3.0x`) + live preview (`/api/voiceover/preview`) + post-render fast speed change (`/api/jobs/apply-speed`).
- **Nepali + Mixed-English Math Normalization (`nepaliTtsPronunciation.ts`):**
  - Keeps spoken Nepali natural & conversational (Devanagari prose) while retaining clear English mathematical terminology (`quartile`, `median`, `hypotenuse`, `equation`, `theorem`, etc.).
  - Substitutes single Latin variables (`B -> बी`, `W -> डब्ल्यू`, `N -> एन`) and curriculum math terms/symbols before TTS so Nepali engines pronounce formulas cleanly.
- **Scene Editor (`SceneEditorPanel`):** Edit individual scene scripts, adjust per-scene narration speed (`0.5x–2.0x`), mute/unmute specific scenes, and re-render only edited scenes.

### 3.5 Nepal CDC Curriculum Helper Library (`manim_helpers/cdc_math_lib.py`)
- **Topic-Independent Building Blocks:**
  - `portrait_zones()` (`header`, `stage`, `status`, `caption` safe regions for 9:16 & 16:9)
  - `question_card(lines, keywords)` with `.highlight(word)`
  - `given_find_card(given, find)`
  - `stacked_fraction(n, d)` (LaTeX-free, works cleanly with or without TeX)
  - `equation_steps(lines)` (`=` aligned, step-by-step reveal, `.mark()`, strike-through cancellation)
  - `state_chips(before, after)`, `result_box(mob)`, `wrap_text(s, max_chars=40)`, `reveal_sequence(parts)`
  - `LessonScene(VoiceoverScene)` 6-stage skeleton: `question()`, `given_find()`, `concept()`, `steps()`, `verify()`, `summary()`.
- **Unit Helpers (CDC Class 10 + Higher Math):**
  - *Sets:* `venn_2set`, `venn_3set`, region shading, `set_inclusion_exclusion_steps`, `set_notation_builder`.
  - *Arithmetic:* `compound_interest_table` (annual/semi-annual/tri-annual), `growth_depreciation_chart`, `currency_flow`, CI vs SI comparison.
  - *Mensuration:* `solid` (pyramid, cone, cylinder, sphere, hemisphere), `combined_solid` (hidden shared face), unfolding nets, slant-height right triangle, cost estimation table.
  - *Algebra:* `sequence_strip` (AP/GP), series sum visuals, AM/GM, `quadratic_solver` (factorization, completing square, formula + parabola), `fraction_simplifier`, `exponential_equation`.
  - *Geometry:* `same_base_between_parallels`, `construct_equal_area` (compass arcs + straight lines), `circle_theorem` (central/inscribed, same arc, cyclic quad with `ValueTracker`).
  - *Statistics & Probability:* `frequency_table` (cumulative freq), histogram/ogive markers, `probability_tree` (auto non-overlapping layout), `bag_state`, `sample_space_grid`, independence comparison.
  - *Trigonometry:* `height_distance_scene` (elevation/depression `ValueTracker`, ratio tabs, two-observation triangles).
  - *Higher Math:* `higher_math_axes`, `secant_to_tangent_rig`, `riemann_sum_rects`, `complex_plane_with_unit_circle`, `linear_transform_basis`, `epsilon_delta_window`.
- **Safety & 3D Stability Guards:**
  - `safe_distance`, `safe_angle`, `_resolve_label_overlaps`, `fit_to_frame`.
  - `_mm_clamp_3d_res` capping excessive `Surface`, `Dot3D`, `Sphere`, `Cone`, `Cylinder`, `Torus` resolutions.
  - `_safe_polyhedron_init` + fast smooth 3D morph wrapper preventing Manim's `align_data()` memory/CPU explosion when morphing mismatched `Polyhedron` and `Sphere` meshes.

### 3.6 Project Management, Gallery & UX
- **Creator Gallery (`CreatorGallerySection`):** Ready-to-run templates across Class 8–10 and Higher Math.
- **Recent Projects (`RecentProjectsSection`):** Saved renders with instant video replay, reload code/settings, quality re-export (`480p`/`720p`/`1080p`/`4K`), and delete.
- **PWA Support:** Installable web app (`PWAInstallButton`, manifest, offline shell).

---

## 4. Additional Features to Build (Next-Gen Upgrades)

Implement these additional capabilities cleanly on top of the core studio:

1. **Interactive Multi-Track Timeline Editor:**
   - Visual timeline strip below the video preview showing scene blocks (`S1..Sn` + Outro), audio waveform peaks, drag-to-reorder scenes, trim/hold padding handles, and click-to-seek synced with `<video>`.
2. **Synced Subtitles (`.srt` / `.vtt` + Optional Burned-In Captions):**
   - Automatically generate `.srt` / `.vtt` files from `actualTimeline` segment boundaries + narration text.
   - Toggle **Burn Captions into Video** (TikTok/Shorts-style high-contrast bottom captions inside `caption` zone via FFmpeg `subtitles` filter) or download `.srt`.
3. **Multi-Track Audio Mixer (Narration + Background Music + SFX):**
   - Add an optional ambient study music track (looped low-volume background bed) and subtle transition chime SFX.
   - Use FFmpeg `sidechaincompress` to automatically duck background music by `-10 dB` whenever voiceover is speaking, with fade-in/fade-out.
4. **Custom Brand Kit & Watermark Overlay:**
   - Upload custom channel/school logo PNG, channel handle text, and primary accent color; customize the animated outro title, tagline, and social CTA without editing Python.
5. **Version History & AST Diff Preview:**
   - Store automatic snapshots before every AI edit or auto-correct; display a side-by-side code diff and allow one-click **Restore Version**.
6. **Printable PDF / Markdown Study Sheet Export:**
   - Extract `question_card`, `given_find_card`, `equation_steps`, `result_box`, and scene narration into a clean printable HTML/PDF handout + lesson summary alongside the MP4.
7. **Batch Unit / Chapter Queue:**
   - Upload or paste a list of 5–15 math problems from a curriculum chapter and queue them sequentially with shared voice/palette/resolution presets.
8. **Optional Auth & Cloud Storage Adapter:**
   - Pluggable storage interface (`LocalStore` default, optional `S3/R2 + Postgres/SQLite`) and JWT/session auth for multi-teacher deployments.

---

## 5. Essential Implementation Code (Reference Modules)

Use these tested production patterns when building the core subsystems.

### 5.1 Provider-Agnostic LLM Adapter (Zero Gemini — `server/llmAdapter.ts`)

```ts
// server/llmAdapter.ts
export interface LlmJsonRequest {
  systemInstruction?: string;
  prompt: string;
  jsonSchemaHint?: string;
  timeoutMs?: number;
}

export interface LlmConfig {
  provider: 'openai_compatible' | 'anthropic' | 'none';
  baseUrl: string;
  apiKey?: string;
  model: string;
}

export function resolveLlmConfig(): LlmConfig {
  if (process.env.ANTHROPIC_API_KEY) {
    return {
      provider: 'anthropic',
      baseUrl: process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com/v1',
      apiKey: process.env.ANTHROPIC_API_KEY,
      model: process.env.LLM_MODEL || 'claude-sonnet-4-20250514',
    };
  }
  const baseUrl = process.env.OPENAI_BASE_URL || process.env.OLLAMA_BASE_URL || '';
  const apiKey = process.env.OPENAI_API_KEY || process.env.LLM_API_KEY || (baseUrl ? 'ollama' : '');
  if (baseUrl || apiKey) {
    return {
      provider: 'openai_compatible',
      baseUrl: (baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, ''),
      apiKey,
      model: process.env.LLM_MODEL || (baseUrl.includes('11434') ? 'qwen2.5-coder:14b' : 'gpt-4o-mini'),
    };
  }
  return { provider: 'none', baseUrl: '', model: '' };
}

export async function generateStructuredJson<T>(req: LlmJsonRequest): Promise<T> {
  const cfg = resolveLlmConfig();
  if (cfg.provider === 'none') {
    throw new Error(
      'No LLM endpoint configured. Set OPENAI_BASE_URL (e.g., local Ollama http://127.0.0.1:11434/v1) or OPENAI_API_KEY, or use Python Code Mode.'
    );
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), req.timeoutMs ?? 60_000);

  try {
    const sys = [
      req.systemInstruction || '',
      'Respond strictly with valid JSON matching the requested schema. Do not wrap in markdown fences.',
      req.jsonSchemaHint ? `Schema:\n${req.jsonSchemaHint}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    if (cfg.provider === 'anthropic') {
      const resp = await fetch(`${cfg.baseUrl}/messages`, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': cfg.apiKey || '',
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: cfg.model,
          max_tokens: 4096,
          system: sys,
          messages: [{ role: 'user', content: req.prompt }],
        }),
      });
      if (!resp.ok) throw new Error(`Anthropic API error ${resp.status}: ${await resp.text()}`);
      const data = (await resp.json()) as { content?: Array<{ text?: string }> };
      return extractJsonPayload<T>(data.content?.[0]?.text || '{}');
    }

    const resp = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {}),
      },
      body: JSON.stringify({
        model: cfg.model,
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: sys },
          { role: 'user', content: req.prompt },
        ],
      }),
    });
    if (!resp.ok) throw new Error(`LLM API error ${resp.status}: ${await resp.text()}`);
    const data = (await resp.json()) as { choices?: Array<{ message?: { content?: string } }> };
    return extractJsonPayload<T>(data.choices?.[0]?.message?.content || '{}');
  } finally {
    clearTimeout(timer);
  }
}

function extractJsonPayload<T>(raw: string): T {
  const cleaned = raw.trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  return JSON.parse(start >= 0 && end > start ? cleaned.slice(start, end + 1) : cleaned) as T;
}
```

### 5.2 Local-First Multi-Engine TTS Router (Zero Quota Limits — `server/ttsRouter.ts`)

```ts
// server/ttsRouter.ts
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { normalizeTextForTts } from './nepaliTtsPronunciation.ts';

const execFileAsync = promisify(execFile);

export type VoiceoverLanguage = 'English' | 'Nepali';
export type VoicePersonaId =
  | 'rohan_male'
  | 'ananya_female'
  | 'arav_boy'
  | 'diya_girl'
  | 'hari_elder_male'
  | 'shanti_elder_female';

interface VoiceMapping {
  edgeEnglish: string;
  edgeNepali: string;
  kokoroVoice: string; // Used if local Kokoro ONNX is installed
  piperVoiceEn: string;
}

const VOICE_MAP: Record<VoicePersonaId, VoiceMapping> = {
  rohan_male: { edgeEnglish: 'en-US-AndrewNeural', edgeNepali: 'ne-NP-SagarNeural', kokoroVoice: 'am_adam', piperVoiceEn: 'en_US-ryan-medium' },
  ananya_female: { edgeEnglish: 'en-US-AvaNeural', edgeNepali: 'ne-NP-HemkalaNeural', kokoroVoice: 'af_bella', piperVoiceEn: 'en_US-amy-medium' },
  arav_boy: { edgeEnglish: 'en-US-AnaNeural', edgeNepali: 'ne-NP-SagarNeural', kokoroVoice: 'af_sky', piperVoiceEn: 'en_US-lessac-medium' },
  diya_girl: { edgeEnglish: 'en-US-AnaNeural', edgeNepali: 'ne-NP-HemkalaNeural', kokoroVoice: 'af_nicole', piperVoiceEn: 'en_US-amy-medium' },
  hari_elder_male: { edgeEnglish: 'en-US-GuyNeural', edgeNepali: 'ne-NP-SagarNeural', kokoroVoice: 'bm_george', piperVoiceEn: 'en_US-ryan-medium' },
  shanti_elder_female: { edgeEnglish: 'en-GB-LibbyNeural', edgeNepali: 'ne-NP-HemkalaNeural', kokoroVoice: 'bf_emma', piperVoiceEn: 'en_GB-alba-medium' },
};

export async function synthesizeVoiceoverWav(params: {
  script: string;
  voiceName: VoicePersonaId;
  voiceoverLanguage: VoiceoverLanguage;
  voiceSpeed?: number;
  cacheDir: string;
}): Promise<{ wavBuffer: Buffer; engine: 'piper' | 'kokoro' | 'edge-tts' | 'gtts' | 'silent' }> {
  const cleanScript = normalizeTextForTts(
    params.script.replace(/\s+/g, ' ').trim(),
    params.voiceoverLanguage
  );
  const speed = Math.min(3.0, Math.max(0.5, Number(params.voiceSpeed) || 1.5));
  const spec = VOICE_MAP[params.voiceName] || VOICE_MAP.rohan_male;

  const key = crypto
    .createHash('sha256')
    .update(`v2:${params.voiceName}:${params.voiceoverLanguage}:${speed.toFixed(2)}:${cleanScript}`)
    .digest('hex')
    .slice(0, 24);
  const cachePath = path.join(params.cacheDir, `${key}.wav`);

  try {
    const cached = await fs.readFile(cachePath);
    if (cached.length > 100 && cached.subarray(0, 4).toString('ascii') === 'RIFF') {
      return { wavBuffer: cached, engine: 'edge-tts' };
    }
  } catch {
    // Cache miss
  }

  const tmpId = crypto.randomUUID().slice(0, 10);
  const mp3Path = path.join(os.tmpdir(), `mm_tts_${tmpId}.mp3`);
  const wavPath = path.join(os.tmpdir(), `mm_tts_${tmpId}.wav`);
  const pyBin = ['/opt/tts-env/bin/python', 'python3'].find((p) => p === 'python3' || fsSync.existsSync(p)) || 'python3';

  // Native Edge-TTS rate (+0% to +100% / -50%) avoids robotic FFmpeg atempo distortion
  const nativeRateSpeed = Math.min(2.0, Math.max(0.5, speed));
  const ratePct = Math.round((nativeRateSpeed - 1.0) * 100);
  const edgeRate = `${ratePct >= 0 ? '+' : ''}${ratePct}%`;
  const edgeVoice = params.voiceoverLanguage === 'Nepali' ? spec.edgeNepali : spec.edgeEnglish;

  try {
    // 1) Optional local offline Kokoro / Piper for English if configured via env
    if (params.voiceoverLanguage === 'English' && process.env.PIPER_MODEL_DIR) {
      const modelPath = path.join(process.env.PIPER_MODEL_DIR, `${spec.piperVoiceEn}.onnx`);
      if (fsSync.existsSync(modelPath)) {
        const piperBin = process.env.PIPER_BIN || 'piper';
        await execFileAsync(piperBin, ['--model', modelPath, '--output_file', wavPath, '--length_scale', (1 / speed).toFixed(3)], {
          input: cleanScript,
          timeout: 45_000,
        } as never);
        const buf = await fs.readFile(wavPath);
        await fs.mkdir(params.cacheDir, { recursive: true }).then(() => fs.writeFile(cachePath, buf)).catch(() => {});
        return { wavBuffer: buf, engine: 'piper' };
      }
    }

    // 2) Clean +0Hz Edge-TTS (zero quota wall, natural Nepali + English neural voices)
    const edgePy = `
import asyncio, sys, edge_tts
async def main():
    comm = edge_tts.Communicate(sys.argv[1], sys.argv[3], pitch="+0Hz", rate=sys.argv[4])
    await comm.save(sys.argv[2])
asyncio.run(main())`;
    await execFileAsync(pyBin, ['-c', edgePy, cleanScript, mp3Path, edgeVoice, edgeRate], { timeout: 45_000 });

    const remainingTempo = speed / nativeRateSpeed;
    const audioFilter = Math.abs(remainingTempo - 1.0) > 0.02 ? ['-af', `atempo=${remainingTempo.toFixed(4)}`] : [];
    await execFileAsync('ffmpeg', ['-y', '-i', mp3Path, ...audioFilter, '-ar', '24000', '-ac', '1', '-c:a', 'pcm_s16le', wavPath], { timeout: 30_000 });
    const buf = await fs.readFile(wavPath);
    await fs.mkdir(params.cacheDir, { recursive: true }).then(() => fs.writeFile(cachePath, buf)).catch(() => {});
    return { wavBuffer: buf, engine: 'edge-tts' };
  } catch {
    // 3) gTTS fallback
    try {
      const lang = params.voiceoverLanguage === 'Nepali' ? 'ne' : 'en';
      await execFileAsync(pyBin, ['-c', `import sys; from gtts import gTTS; gTTS(text=sys.argv[1], lang=sys.argv[3]).save(sys.argv[2])`, cleanScript, mp3Path, lang], { timeout: 45_000 });
      await execFileAsync('ffmpeg', ['-y', '-i', mp3Path, '-af', `atempo=${Math.min(2.0, speed).toFixed(4)}`, '-ar', '24000', '-ac', '1', '-c:a', 'pcm_s16le', wavPath], { timeout: 30_000 });
      const buf = await fs.readFile(wavPath);
      return { wavBuffer: buf, engine: 'gtts' };
    } catch {
      return { wavBuffer: buildSilentWav(Math.max(2.0, cleanScript.split(/\s+/).length / (2.1 * speed))), engine: 'silent' };
    }
  } finally {
    await fs.rm(mp3Path, { force: true }).catch(() => {});
    await fs.rm(wavPath, { force: true }).catch(() => {});
  }
}

function buildSilentWav(durSec: number): Buffer {
  const sampleRate = 24000;
  const numSamples = Math.max(2400, Math.round(sampleRate * durSec));
  const dataSize = numSamples * 2;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + dataSize, 4);
  header.write('WAVEfmt ', 8, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(dataSize, 40);
  return Buffer.concat([header, Buffer.alloc(dataSize)]);
}
```

### 5.3 Nepali + Mixed-English Math Pronunciation Normalizer (`server/nepaliTtsPronunciation.ts`)

```ts
// server/nepaliTtsPronunciation.ts
const LETTER_PHONETICS: Record<string, string> = {
  A: 'ए', B: 'बी', C: 'सी', D: 'डी', E: 'ई', F: 'एफ', G: 'जी',
  H: 'एच', I: 'आई', J: 'जे', K: 'के', L: 'एल', M: 'एम', N: 'एन',
  O: 'ओ', P: 'पी', Q: 'क्यू', R: 'आर', S: 'एस', T: 'टी', U: 'यू',
  V: 'भी', W: 'डब्ल्यू', X: 'एक्स', Y: 'वाई', Z: 'जेड',
};

const PHRASE_RULES: Array<[RegExp, string]> = [
  [/\bwithout\s+replacement\b/gi, 'विदआउट रिप्लेसमेन्ट'],
  [/\bwith\s+replacement\b/gi, 'विथ रिप्लेसमेन्ट'],
  [/\bcompound\s+interest\b/gi, 'कम्पाउन्ड इन्ट्रेस्ट'],
  [/\bsimple\s+interest\b/gi, 'सिम्पल इन्ट्रेस्ट'],
  [/\bcyclic\s+quadrilateral\b/gi, 'चक्रीय चतुर्भुज'],
  [/\barithmetic\s+sequence\b/gi, 'समानान्तर श्रेणी'],
  [/\bgeometric\s+sequence\b/gi, 'गुणोत्तर श्रेणी'],
  [/\bprobability\b/gi, 'प्रोब्याबिलिटी'],
  [/\bhypotenuse\b/gi, 'हाइपोटेन्युज'],
  [/\bperpendicular\b/gi, 'पर्पेन्डिकुलर'],
  [/\bangle\s+of\s+elevation\b/gi, 'एङ्गल अफ एलिभेसन'],
  [/\bangle\s+of\s+depression\b/gi, 'एङ्गल अफ डिप्रेसन'],
];

export function normalizeTextForTts(text: string, lang?: 'English' | 'Nepali'): string {
  const hasDeva = /[\u0900-\u097F]/.test(text);
  if (lang !== 'Nepali' && !hasDeva) return text.replace(/\s+/g, ' ').trim();

  let out = text
    .replace(/∠/g, ' angle ')
    .replace(/°/g, ' degrees ')
    .replace(/π/g, ' पाई ')
    .replace(/∩/g, ' intersection ')
    .replace(/∪/g, ' union ')
    .replace(/²/g, ' squared ')
    .replace(/³/g, ' cubed ');

  for (const [pattern, replacement] of PHRASE_RULES) {
    out = out.replace(pattern, replacement);
  }

  // Convert standalone uppercase variable letters in Nepali sentences (e.g., "B = 3", "P, R, T")
  out = out.replace(/(^|[\s,(])([A-Z])(?=$|[\s,.)=+-])/g, (_, prefix: string, ch: string) => {
    return `${prefix}${LETTER_PHONETICS[ch] || ch}`;
  });

  return out.replace(/\s+/g, ' ').trim();
}
```

### 5.4 Two-Pass Duration Injection, Safe 3D Morphs & Curriculum Base (`manim_helpers/cdc_math_lib.py`)

```python
# Excerpt of critical Manim runtime guards in manim_helpers/cdc_math_lib.py
import os, json, re
import numpy as np
from manim import *

# 1) Whole-frame scaling once (preserves mobject & font ratios across 9:16 and 16:9)
def _apply_frame_scale_once():
    try:
        fs = float(os.environ.get("MATHMOTION_FRAME_SCALE", "1.0"))
        fs = max(0.7, min(1.5, fs))
        if abs(fs - 1.0) > 1e-3:
            config.frame_width = config.frame_width / fs
            config.frame_height = config.frame_height / fs
    except Exception:
        pass

_apply_frame_scale_once()

# 2) Two-pass VoiceoverTracker using real Pass-1 TTS durations
_VO_DURATIONS = {}
try:
    _VO_DURATIONS = json.loads(os.environ.get("MATHMOTION_VO_DURATIONS_JSON", "{}") or "{}")
except Exception:
    _VO_DURATIONS = {}

def _norm_key(s: str) -> str:
    return re.sub(r"\s+", " ", str(s or "")).strip()

class VoiceoverTracker:
    def __init__(self, scene, text: str):
        key = _norm_key(text)
        if key in _VO_DURATIONS and float(_VO_DURATIONS[key]) > 0.2:
            self.duration = float(_VO_DURATIONS[key])
        else:
            words = max(1, len(key.split()))
            self.duration = max(2.0, words / 2.2)
        self._start_time = float(getattr(scene, "time", 0.0))

    def get_remaining_duration(self, buff: float = 0.0) -> float:
        return max(0.0, self.duration + buff)

class VoiceoverScene(Scene):
    def voiceover(self, text: str = "", **kwargs):
        scene = self
        class _Ctx:
            def __enter__(self_ctx):
                tr = VoiceoverTracker(scene, text)
                self_ctx.tracker = tr
                self_ctx.t0 = float(getattr(scene, "time", 0.0))
                return tr
            def __exit__(self_ctx, *args):
                elapsed = float(getattr(scene, "time", 0.0)) - self_ctx.t0
                rem = max(0.0, self_ctx.tracker.duration - elapsed)
                if rem > 0.08:
                    scene.wait(rem)
        return _Ctx()

# 3) Portrait 9:16 Safe Zones
def portrait_zones(padding: float = 0.35) -> dict:
    fw, fh = float(config.frame_width), float(config.frame_height)
    w = fw - 2 * padding
    return {
        "header": {"center": np.array([0.0, fh * 0.40, 0.0]), "w": w, "h": fh * 0.14},
        "stage":  {"center": np.array([0.0, fh * 0.04, 0.0]), "w": w, "h": fh * 0.48},
        "status": {"center": np.array([0.0, -fh * 0.25, 0.0]), "w": w, "h": fh * 0.11},
        "caption":{"center": np.array([0.0, -fh * 0.39, 0.0]), "w": w, "h": fh * 0.14},
    }

# 4) 6-Stage Curriculum Lesson Skeleton (clean segment boundaries for Pass-1 & caching)
class LessonScene(VoiceoverScene):
    def construct(self):
        for stage in ("question", "given_find", "concept", "steps", "verify", "summary"):
            fn = getattr(self, stage, None)
            if callable(fn):
                fn()

# 5) 3D Resolution Cap + Fast Morph Guard (prevents Transform(Polyhedron, Sphere) align_data hangs)
def _mm_clamp_3d_res(res, default_res=(16, 10), max_u=22, max_v=14):
    if res is None:
        return default_res
    if isinstance(res, int):
        return (min(max_u, max(4, res)), min(max_v, max(4, res)))
    if isinstance(res, (tuple, list)) and len(res) >= 2:
        return (min(max_u, max(4, int(res[0]))), min(max_v, max(4, int(res[1]))))
    return default_res
```

### 5.5 FFmpeg Segment Sync, Subtitles (`.srt`) & Sidechain Audio Ducking (`server/ffmpegSync.ts`)

```ts
// server/ffmpegSync.ts
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';

const execFileAsync = promisify(execFile);

export interface TimelineCaption {
  index: number;
  startSec: number;
  endSec: number;
  text: string;
}

export function buildSrtFromTimeline(captions: TimelineCaption[]): string {
  const fmt = (sec: number) => {
    const ms = Math.max(0, Math.round(sec * 1000));
    const h = Math.floor(ms / 3_600_000);
    const m = Math.floor((ms % 3_600_000) / 60_000);
    const s = Math.floor((ms % 60_000) / 1000);
    const rem = ms % 1000;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(rem).padStart(3, '0')}`;
  };
  return captions
    .filter((c) => c.text.trim())
    .map((c, i) => `${i + 1}\n${fmt(c.startSec)} --> ${fmt(c.endSec)}\n${c.text.trim()}\n`)
    .join('\n');
}

// Mix voiceover + optional background music bed (auto-ducked via sidechaincompress) + optional burned captions
export async function finalizeVideoWithAudioAndCaptions(opts: {
  videoMp4: string;
  voiceWav: string;
  musicMp3?: string;
  srtPath?: string;
  outMp4: string;
}): Promise<void> {
  const inputs = ['-i', opts.videoMp4, '-i', opts.voiceWav];
  const filters: string[] = [];

  if (opts.srtPath) {
    const esc = opts.srtPath.replace(/\\/g, '/').replace(/:/g, '\\:');
    filters.push(`[0:v]subtitles='${esc}':force_style='FontSize=18,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,BorderStyle=3,Outline=1,MarginV=36'[vout]`);
  }

  if (opts.musicMp3) {
    inputs.push('-stream_loop', '-1', '-i', opts.musicMp3);
    filters.push(
      `[1:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,asplit=2[vo_sc][vo_mix]`,
      `[2:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,volume=0.18[bgm]`,
      `[bgm][vo_sc]sidechaincompress=threshold=0.03:ratio=8:attack=20:release=350[bgm_ducked]`,
      `[vo_mix][bgm_ducked]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95[aout]`
    );
  } else {
    filters.push(`[1:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,alimiter=limit=0.95[aout]`);
  }

  const mapV = opts.srtPath ? '[vout]' : '0:v:0';
  const vCodec = opts.srtPath ? ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p'] : ['-c:v', 'copy'];

  await fs.mkdir(opts.outMp4.split('/').slice(0, -1).join('/') || '.', { recursive: true });
  await execFileAsync(
    'ffmpeg',
    [
      '-y', '-nostats', '-loglevel', 'warning',
      ...inputs,
      '-filter_complex', filters.join(';'),
      '-map', mapV,
      '-map', '[aout]',
      ...vCodec,
      '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', '-shortest',
      opts.outMp4,
    ],
    { timeout: 300_000, maxBuffer: 16 * 1024 * 1024 }
  );
}
```

### 5.6 Automated Environment Bootstrap (`scripts/bootstrap.sh`) & `.env.example`

```bash
#!/usr/bin/env bash
set -euo pipefail

# Installs Python 3.11 + Manim CE v0.22.1 + FFmpeg + offline/neural TTS tools (edge-tts, gTTS, optional piper-tts)
if command -v micromamba >/dev/null 2>&1; then
  micromamba create -y -p /opt/manim-env -c conda-forge python=3.11 manim=0.22.1 ffmpeg
fi

/opt/manim-env/bin/python -m venv /opt/tts-env --system-site-packages
/opt/tts-env/bin/pip install --no-cache-dir edge-tts gTTS
```

```env
PORT=3000
MATHMOTION_DATA_DIR=./data
# Optional pluggable LLM (OpenAI, OpenRouter, Ollama, LM Studio, or Anthropic) — NOT required for Python Code Mode
OPENAI_BASE_URL=http://127.0.0.1:11434/v1
OPENAI_API_KEY=ollama
LLM_MODEL=qwen2.5-coder:14b
# Optional offline Piper ONNX voices folder
PIPER_MODEL_DIR=./data/piper-models
# Optional standalone Docker Manim renderer
MANIM_RENDERER_URL=
```

---

## 6. Automated Verification Criteria (Definition of Done)

Before finishing, the AI builder must verify:
1. **`npm run selftest`:** Tests deterministic Python repair, security AST validator, segment splitting, `VoiceoverTracker` duration injection, camera frame scaling, Nepali pronunciation rules, 3D resolution clamping, `.srt` generation, and per-segment SHA-256 caching—passing with **zero network calls and zero API keys**.
2. **`npm run smoke`:** Renders a real portrait `9:16` Manim test scene end-to-end with audio muxing and verifies `ffprobe` video/audio streams.
3. **`npm run lint` & `npm run build`:** TypeScript check (`tsc --noEmit`) and production Vite build succeed cleanly with zero `@google/genai` or Gemini references anywhere in the project.

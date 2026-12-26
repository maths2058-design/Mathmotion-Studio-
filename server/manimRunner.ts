import fsSync from 'node:fs';
import { spawn, execFile, type ChildProcess } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const execFileAsync = promisify(execFile);

import {
  MEDIA_DIR,
  JOBS_ROOT,
  TEX_CACHE_DIR,
  TEXT_CACHE_DIR,
  RENDER_CACHE_DIR,
  SEGMENT_CACHE_DIR,
  ensureStorageDirectories,
} from './storagePaths.ts';
import {
  analyzeStageIsolation,
  computeIsolatedStageKey,
  concatNormalizedStageClips,
  hydratePartialMovieCache,
  persistPartialMovieCache,
  readCachedStage,
  readNarrationManifestCache,
  readSyncedSegmentCache,
  sha256Buffer,
  sha256File,
  sliceRawStageClip,
  writeCachedStage,
  writeNarrationManifestCache,
  writeSyncedSegmentCache,
  type NarrationManifestSegment,
  type StageIsolationPlan,
} from './segmentCache.ts';
import {
  DEFAULT_MATH_FONT_PREFERENCE,
  DEFAULT_QUALITY,
  computeScaledFrameSize,
  getPaletteMode,
  normalizePaletteId,
  normalizeRenderFps,
  normalizeRenderReliabilityConfig,
  normalizeWatermarkSettings,
  STUDIO_COLOR_PALETTES,
  WATERMARK_DEFAULT_TEXT,
  type ChapterSpec,
  type PdfPaletteId,
  type RenderDoctorCheckItem,
  type RenderDoctorReport,
  type RenderQualityPreset,
  type RenderReliabilityConfig,
  type WatermarkCorner,
  type WatermarkSettings,
} from '../shared/studioOptions.ts';
import {
  runExtendedStaticCheck,
  type ExtendedStaticCheckResult,
  type SceneObjectCountEntry,
} from '../shared/manimStaticCheck.ts';
import {
  collapseFontListsInLine,
  parseRenderLog,
} from '../src/utils/renderLog.ts';
import {
  rewriteManimSlidesImports,
  type SlideEventRecord,
} from '../shared/manimSlides.ts';

export { MEDIA_DIR, rewriteManimSlidesImports };

const RUNTIME_PATH =
  '/opt/manim-env/bin:/tmp/mathmotion-opt/manim-env/bin:/opt/tts-env/bin:/tmp/mathmotion-opt/tts-env/bin:/usr/local/bin:/usr/bin:/bin';

function pickExisting(candidates: string[], fallback: string): string {
  for (const p of candidates) {
    try {
      if (fsSync.existsSync(p)) return p;
    } catch {
      // Ignore permission errors
    }
  }
  return fallback;
}

function getPythonBin(): string {
  if (process.env.MANIM_PYTHON_BIN) return process.env.MANIM_PYTHON_BIN;
  return pickExisting(
    ['/opt/manim-env/bin/python', '/tmp/mathmotion-opt/manim-env/bin/python'],
    '/opt/manim-env/bin/python'
  );
}

function getManimBin(): string {
  if (process.env.MANIM_BIN) return process.env.MANIM_BIN;
  return pickExisting(
    ['/opt/manim-env/bin/manim', '/tmp/mathmotion-opt/manim-env/bin/manim'],
    '/opt/manim-env/bin/manim'
  );
}

function getTtsPythonBin(): string {
  if (process.env.TTS_PYTHON_BIN) return process.env.TTS_PYTHON_BIN;
  return pickExisting(
    ['/opt/tts-env/bin/python', '/tmp/mathmotion-opt/tts-env/bin/python'],
    '/opt/tts-env/bin/python'
  );
}

let installPromise: Promise<boolean> | null = null;
let installInProgress = false;
let installStageMessage: string | null = null;
let lastInstallError: string | null = null;
let nextInstallRetryAtMs = 0;

async function hasManimReady(): Promise<boolean> {
  if (process.env.MANIM_RENDERER_URL) return true;
  try {
    await fs.access(getManimBin());
    await fs.access(getTtsPythonBin());
    return true;
  } catch {
    return false;
  }
}

export async function waitForManimSetupStep(maxWaitMs = 12000): Promise<void> {
  if (process.env.MANIM_RENDERER_URL) return;
  if (await hasManimReady()) return;
  void ensureManimInstalled();
  const deadline = Date.now() + Math.max(500, Math.min(25000, maxWaitMs));
  while (Date.now() < deadline) {
    if (!installInProgress || (await hasManimReady())) {
      return;
    }
    await new Promise((r) => setTimeout(r, 400));
  }
}

let latexInstallStarted = false;
let latexWarmPromise: Promise<void> | null = null;

function getSharedTexmfVarDir(): string {
  const dir = path.join(JOBS_ROOT, 'texmf-var');
  try {
    fsSync.mkdirSync(dir, { recursive: true });
  } catch {
    // Ignore
  }
  return dir;
}

function getSharedTexCacheDir(): string {
  try {
    fsSync.mkdirSync(TEX_CACHE_DIR, { recursive: true });
  } catch {
    // Ignore
  }
  return TEX_CACHE_DIR;
}

function triggerOptionalLatexInstall(): void {
  if (latexInstallStarted || process.env.MANIM_RENDERER_URL) return;
  if (typeof process.getuid === 'function' && process.getuid() !== 0) return;
  latexInstallStarted = true;
  const standaloneSrc = path.resolve(process.cwd(), 'manim_helpers', 'tex', 'standalone.cls');
  const sharedTexmfVar = getSharedTexmfVarDir();
  // Install minimal LaTeX + fonts silently in background AFTER Manim is ready and pre-build latex.fmt
  const cmd =
    'if ! command -v pdflatex >/dev/null 2>&1 || ! command -v dvisvgm >/dev/null 2>&1 || ! kpsewhich preview.sty >/dev/null 2>&1; then ' +
    'DEBIAN_FRONTEND=noninteractive dpkg --configure -a >/dev/null 2>&1 || true; ' +
    'apt-get update -qq >/dev/null 2>&1 && ' +
    'DEBIAN_FRONTEND=noninteractive apt-get install -y -o Dpkg::Options::="--force-confdef" -o Dpkg::Options::="--force-confold" --no-install-recommends texlive-latex-base texlive-latex-recommended texlive-fonts-recommended preview-latex-style dvisvgm >/dev/null 2>&1 || true; ' +
    'fi; ' +
    `if command -v kpsewhich >/dev/null 2>&1 && [ -f ${JSON.stringify(standaloneSrc)} ] && ! kpsewhich standalone.cls >/dev/null 2>&1; then ` +
    'TEXMFLOCAL_DIR="$(kpsewhich -var-value TEXMFLOCAL 2>/dev/null || true)"; ' +
    'if [ -n "$TEXMFLOCAL_DIR" ]; then ' +
    `mkdir -p "$TEXMFLOCAL_DIR/tex/latex/standalone" && cp ${JSON.stringify(standaloneSrc)} "$TEXMFLOCAL_DIR/tex/latex/standalone/standalone.cls" && (texhash "$TEXMFLOCAL_DIR" >/dev/null 2>&1 || mktexlsr "$TEXMFLOCAL_DIR" >/dev/null 2>&1 || true); ` +
    'fi; fi; ' +
    `if command -v fmtutil-sys >/dev/null 2>&1 && ! kpsewhich --engine=pdftex --progname=latex latex.fmt >/dev/null 2>&1 && ! kpsewhich latex.fmt >/dev/null 2>&1; then ` +
    `TEXMFVAR=${JSON.stringify(sharedTexmfVar)} fmtutil-sys --byfmt latex >/dev/null 2>&1 || TEXMFVAR=${JSON.stringify(sharedTexmfVar)} mktexfmt latex.fmt >/dev/null 2>&1 || true; ` +
    'fi';
  try {
    const bg = spawn('bash', ['-c', cmd], {
      detached: true,
      stdio: 'ignore',
    });
    bg.unref();
  } catch {
    // Optional; cdc_math_lib.py provides Unicode MathTex fallback when LaTeX is absent
  }
}

async function ensureLatexFormatWarmed(): Promise<void> {
  if (process.env.MANIM_RENDERER_URL) return;
  if (latexWarmPromise) return latexWarmPromise;
  latexWarmPromise = (async () => {
    try {
      const sharedTexmfVar = getSharedTexmfVarDir();
      const env = {
        PATH: RUNTIME_PATH,
        TEXMFVAR: sharedTexmfVar,
        TEXMFCACHE: sharedTexmfVar,
      };
      const engineRes = await execFileAsync(
        'kpsewhich',
        ['--engine=pdftex', '--progname=latex', 'latex.fmt'],
        { timeout: 4000, env }
      ).catch(() => ({ stdout: '' }));
      if (engineRes.stdout && engineRes.stdout.trim()) return;
      const { stdout } = await execFileAsync('kpsewhich', ['latex.fmt'], {
        timeout: 4000,
        env,
      }).catch(() => ({ stdout: '' }));
      if (stdout && stdout.trim()) return;
      // Pre-build latex.fmt outside the render timeout so renders never stall on mktexfmt
      await execFileAsync('mktexfmt', ['latex.fmt'], {
        timeout: 45000,
        env,
      }).catch(() => {});
    } catch {
      // Optional; ignore if TeX is not installed
    }
  })();
  return latexWarmPromise;
}

export async function ensureManimInstalled(): Promise<boolean> {
  if (process.env.MANIM_RENDERER_URL) return true;
  if (await hasManimReady()) {
    triggerOptionalLatexInstall();
    return true;
  }
  if (installPromise) return installPromise;
  if (lastInstallError && Date.now() < nextInstallRetryAtMs) return false;

  installInProgress = true;
  installStageMessage = 'Preparing Manim animation engine (starting installer)...';
  lastInstallError = null;
  const scriptPath = path.resolve(process.cwd(), 'scripts', 'ensure-manim.sh');

  installPromise = new Promise<boolean>((resolve) => {
    const proc = spawn('bash', [scriptPath], {
      cwd: process.cwd(),
      env: { ...process.env, NODE_BIN: process.execPath },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let errTail = '';
    let settled = false;
    const watchdog = setTimeout(() => {
      if (!settled) {
        try {
          proc.kill('SIGKILL');
        } catch {
          // Ignore kill failure
        }
        errTail = errTail || 'Manim installer timed out after 6 minutes.';
      }
    }, 360000);

    proc.stdout.on('data', (d) => {
      const text = d.toString();
      for (const line of text.split(/\r\n|\r|\n/)) {
        const m = line.match(/^\[STAGE\]\s*(.+)$/);
        if (m && m[1].trim()) {
          installStageMessage = m[1].trim();
        }
      }
    });
    proc.stderr.on('data', (d) => {
      errTail = (errTail + d.toString()).slice(-1200);
    });
    proc.on('close', async (code) => {
      settled = true;
      clearTimeout(watchdog);
      installInProgress = false;
      installStageMessage = null;
      const ok = code === 0 && (await hasManimReady());
      if (ok) {
        triggerOptionalLatexInstall();
      } else {
        lastInstallError =
          errTail.trim() ||
          `Manim installer exited with status ${code ?? 'signal'} (container memory or network limit).`;
        nextInstallRetryAtMs = Date.now() + 15000;
        installPromise = null;
      }
      resolve(ok);
    });
    proc.on('error', (err) => {
      settled = true;
      clearTimeout(watchdog);
      installInProgress = false;
      installStageMessage = null;
      lastInstallError = err.message;
      nextInstallRetryAtMs = Date.now() + 15000;
      installPromise = null;
      resolve(false);
    });
  });

  return installPromise;
}

const UNICODE_TO_LATEX: Record<string, string> = {
  '∪': '\\\\cup ',
  '∩': '\\\\cap ',
  '∈': '\\\\in ',
  '∉': '\\\\notin ',
  '⊂': '\\\\subset ',
  '⊆': '\\\\subseteq ',
  '∅': '\\\\emptyset ',
  '°': '^\\\\circ ',
  '²': '^2',
  '³': '^3',
  '⁴': '^4',
  '−': '-',
  '–': '-',
  '×': '\\\\times ',
  '÷': '\\\\div ',
  '±': '\\\\pm ',
  'θ': '\\\\theta ',
  'α': '\\\\alpha ',
  'β': '\\\\beta ',
  'γ': '\\\\gamma ',
  'π': '\\\\pi ',
  '∠': '\\\\angle ',
  '△': '\\\\triangle ',
  '⊥': '\\\\perp ',
  '∥': '\\\\parallel ',
  '≅': '\\\\cong ',
  '∼': '\\\\sim ',
  '≤': '\\\\le ',
  '≥': '\\\\ge ',
  '≠': '\\\\ne ',
  '≈': '\\\\approx ',
  '→': '\\\\to ',
  '⇒': '\\\\Rightarrow ',
  '∞': '\\\\infty ',
  '√': '\\\\sqrt',
};

export function sanitizeGeneratedManimCode(code: string): string {
  let out = code;

  // Replace deprecated ManimGL methods/classes that commonly break Manim CE v0.22
  out = out.replace(/\.get_graph\s*\(/g, '.plot(');
  out = out.replace(/\bShowCreation\s*\(/g, 'Create(');
  out = out.replace(/\bTexMobject\s*\(/g, 'MathTex(');
  out = out.replace(/\bTextMobject\s*\(/g, 'Tex(');
  out = out.replace(/\brun_time\s*=\s*0(?:\.0*)?(?=\s*[,)])/g, 'run_time=0.05');
  out = out.replace(/\b(Arc|Circle)\s*\(([^()]*?)\bradius\s*=\s*0(?:\.0+)?(?![.\d])/g, '$1($2radius=0.3');

  // Convert raw Unicode symbols inside MathTex(...) / Tex(...) string literals into valid ASCII LaTeX
  out = out.replace(/\b(MathTex|Tex)\s*\(([\s\S]*?)\)/g, (full, fn, inner) => {
    const replaced = inner.replace(/(r?)(["'])((?:\\.|(?!\2)[\s\S])*)\2/g, (_m: string, rawPrefix: string, quote: string, body: string) => {
      let cleanBody = body;
      const isRaw = rawPrefix.toLowerCase() === 'r';
      for (const [uni, latex] of Object.entries(UNICODE_TO_LATEX)) {
        if (cleanBody.includes(uni)) {
          const replacement = isRaw ? latex.replace(/\\\\/g, '\\') : latex;
          cleanBody = cleanBody.split(uni).join(replacement);
        }
      }
      return `${rawPrefix}${quote}${cleanBody}${quote}`;
    });
    return `${fn}(${replaced})`;
  });

  return out;
}

/**
 * Rewrites `manim_voiceover` imports to our built-in `cdc_math_lib` shims while strictly
 * preserving 1:1 line numbers so AST segment line ranges match runtime traceback frames.
 */
export function rewriteManimVoiceoverImports(code: string): string {
  return (code || '')
    .replace(
      /^([ \t]*from[ \t]+)manim_voiceover(?:\.[A-Za-z0-9_]+)*([ \t]+import\b)/gm,
      '$1cdc_math_lib$2'
    )
    .replace(
      /^([ \t]*import[ \t]+)manim_voiceover(?:\.[A-Za-z0-9_]+)*([ \t]+as[ \t]+[A-Za-z_][A-Za-z0-9_]*)/gm,
      '$1cdc_math_lib$2'
    )
    .replace(
      /^([ \t]*import[ \t]+)manim_voiceover\b(?![ \t]+as\b)/gm,
      '$1cdc_math_lib as manim_voiceover'
    );
}

// Ensure no Node/App secrets ever reach the Manim subprocess
function buildSanitizedEnv(jobDir: string): Record<string, string> {
  const texHelperDir = path.resolve(process.cwd(), 'manim_helpers', 'tex');
  const sharedTexmfVar = getSharedTexmfVarDir();
  return {
    PATH: RUNTIME_PATH,
    HOME: jobDir,
    TMPDIR: jobDir,
    MPLCONFIGDIR: path.join(jobDir, '.mpl'),
    TEXMFVAR: sharedTexmfVar,
    TEXMFCACHE: sharedTexmfVar,
    TEXMFOUTPUT: jobDir,
    TEXINPUTS: `:${texHelperDir}`,
    LANG: 'C.UTF-8',
    LC_ALL: 'C.UTF-8',
    PYTHONNOUSERSITE: '1',
  };
}

// ---------------------------------------------------------------------------
// Render speed, log-noise and concurrency helpers
// ---------------------------------------------------------------------------

// Silence Manim's tqdm progress bars (they flood logs with thousands of \r-updated lines).
const MANIM_QUIET_FLAGS = ['--progress_bar', 'none', '-v', 'WARNING'];

// Split on \r as well as \n so any leftover progress-bar updates become separate, filterable lines.
const TERMINAL_LINE_SPLIT_RE = /\r\n|\r|\n/;
const PROGRESS_NOISE_RE = /(\d{1,3}%\|[^|]*\||\bit\/s\b|\bs\/it\b|\[\d{2}:\d{2}<)/;
const MAX_STORED_LOG_LINES = 400;

function isProgressNoise(line: string): boolean {
  return /^Animation \d+:/.test(line) || PROGRESS_NOISE_RE.test(line);
}

function capLogLines(lines: string[]): string[] {
  if (lines.length <= MAX_STORED_LOG_LINES) return lines;
  const dropped = lines.length - MAX_STORED_LOG_LINES;
  return [`...(${dropped} earlier log lines omitted)...`, ...lines.slice(-MAX_STORED_LOG_LINES)];
}

// Reuse compiled LaTeX / Text SVGs across renders: every job has its own media dir, so without this
// each render (and the dry-run before it) recompiled every MathTex/Text from scratch.
let cachePruneStarted = false;
async function pruneOldFiles(dir: string, maxAgeMs: number, maxFiles: number): Promise<void> {
  try {
    const names = await fs.readdir(dir);
    const items: Array<{ full: string; mtime: number }> = [];
    for (const name of names) {
      const full = path.join(dir, name);
      try {
        const st = await fs.stat(full);
        if (st.isFile()) items.push({ full, mtime: st.mtimeMs });
      } catch {
        // ignore races
      }
    }
    items.sort((a, b) => b.mtime - a.mtime);
    const cutoff = Date.now() - maxAgeMs;
    for (let i = 0; i < items.length; i++) {
      if (i >= maxFiles || items[i].mtime < cutoff) {
        await fs.rm(items[i].full, { force: true }).catch(() => {});
      }
    }
  } catch {
    // best effort only
  }
}

async function linkSharedManimCaches(mediaDir: string): Promise<void> {
  // Set MATHMOTION_SHARED_TEX_CACHE=0 to disable sharing (e.g. when debugging odd LaTeX/SVG errors).
  if (process.env.MATHMOTION_SHARED_TEX_CACHE === '0') return;
  try {
    await fs.mkdir(mediaDir, { recursive: true });
    await fs.mkdir(TEX_CACHE_DIR, { recursive: true });
    await fs.mkdir(TEXT_CACHE_DIR, { recursive: true });
    await fs.symlink(TEX_CACHE_DIR, path.join(mediaDir, 'Tex'), 'dir').catch(() => {});
    await fs.symlink(TEXT_CACHE_DIR, path.join(mediaDir, 'texts'), 'dir').catch(() => {});
    if (!cachePruneStarted) {
      cachePruneStarted = true;
      const fourteenDays = 14 * 24 * 60 * 60 * 1000;
      void pruneOldFiles(TEX_CACHE_DIR, fourteenDays, 4000);
      void pruneOldFiles(TEXT_CACHE_DIR, fourteenDays, 4000);
    }
  } catch {
    // Caching is an optimisation only; Manim simply falls back to its own folders.
  }
}

function computeRenderCacheKey(parts: unknown[]): string {
  return crypto.createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 32);
}

// Part of every cache key: changing manim_helpers/cdc_math_lib.py automatically invalidates cached videos.
let helperLibFingerprintCache: { mtimeMs: number; hash: string } | null = null;
function getHelperLibFingerprint(): string {
  try {
    const libPath = path.resolve(process.cwd(), 'manim_helpers', 'cdc_math_lib.py');
    const st = fsSync.statSync(libPath);
    if (helperLibFingerprintCache && helperLibFingerprintCache.mtimeMs === st.mtimeMs) {
      return helperLibFingerprintCache.hash;
    }
    const hash = crypto.createHash('sha1').update(fsSync.readFileSync(libPath)).digest('hex').slice(0, 12);
    helperLibFingerprintCache = { mtimeMs: st.mtimeMs, hash };
    return hash;
  } catch {
    return 'nolib';
  }
}

const RESTRICTED_MODULES = [
  'subprocess',
  'socket',
  'urllib',
  'requests',
  'httpx',
  'ctypes',
  'pty',
  'fcntl',
  'multiprocessing',
] as const;

const RESTRICTED_MODULE_SET = new Set<string>(RESTRICTED_MODULES);
const RESTRICTED_MODULE_RE_PART = RESTRICTED_MODULES.join('|');

export type PythonSecurityCategory =
  | 'empty_or_large'
  | 'restricted_import'
  | 'os_access'
  | 'dynamic_eval'
  | 'secret_access';

export interface PythonSecurityResult {
  safe: boolean;
  reason?: string;
  category?: PythonSecurityCategory;
  matchedSymbol?: string;
  fixableByAutoCorrect?: boolean;
}

/**
 * Replaces Python comments (# ...) and string literal contents ("...", '...', """...""", '''...''')
 * with spaces while preserving line breaks so line structure stays intact and text/comments
 * never trigger false-positive import/builtin security matches.
 */
export function stripPythonStringsAndComments(code: string): string {
  const len = code.length;
  const out: string[] = [];
  let i = 0;

  while (i < len) {
    const ch = code[i];

    // Line comment outside string
    if (ch === '#') {
      while (i < len && code[i] !== '\n') {
        out.push(' ');
        i++;
      }
      continue;
    }

    // Check optional string prefix before quote (r, u, b, f, fr, rf, br, rb)
    let quoteStart = i;
    if (
      (ch === 'r' || ch === 'R' || ch === 'f' || ch === 'F' || ch === 'u' || ch === 'U' || ch === 'b' || ch === 'B') &&
      i + 1 < len
    ) {
      if (code[i + 1] === '"' || code[i + 1] === "'") {
        quoteStart = i + 1;
      } else if (
        i + 2 < len &&
        'rRfFbB'.includes(code[i + 1]) &&
        (code[i + 2] === '"' || code[i + 2] === "'") &&
        (i === 0 || !/[A-Za-z0-9_]/.test(code[i - 1]))
      ) {
        quoteStart = i + 2;
      }
    }

    if ((code[quoteStart] === '"' || code[quoteStart] === "'") && (quoteStart === i || i === 0 || !/[A-Za-z0-9_]/.test(code[i - 1]))) {
      const q = code[quoteStart];
      const isTriple = code[quoteStart + 1] === q && code[quoteStart + 2] === q;
      const isRaw = code.slice(i, quoteStart).toLowerCase().includes('r');

      // Preserve prefix & opening quote(s) so token boundaries stay valid
      for (let k = i; k < quoteStart; k++) out.push(code[k]);
      out.push(q);
      i = quoteStart + (isTriple ? 3 : 1);

      while (i < len) {
        const cur = code[i];
        if (!isRaw && cur === '\\' && i + 1 < len) {
          out.push(' ');
          out.push(code[i + 1] === '\n' ? '\n' : ' ');
          i += 2;
          continue;
        }
        if (isTriple) {
          if (cur === q && code[i + 1] === q && code[i + 2] === q) {
            i += 3;
            break;
          }
          out.push(cur === '\n' ? '\n' : ' ');
          i++;
        } else {
          if (cur === q) {
            i++;
            break;
          }
          if (cur === '\n') {
            out.push('\n');
            i++;
            break;
          }
          out.push(' ');
          i++;
        }
      }
      out.push(q);
      continue;
    }

    out.push(ch);
    i++;
  }

  return out.join('');
}

export function normalizeUserPythonCode(raw: string): string {
  let clean = (raw || '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u2028\u2029]/g, '\n')
    .replace(/\u00A0/g, ' ')
    .replace(/[\u200B-\u200D\uFEFF\u2060]/g, '')
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/^\t+/gm, (tabs) => '    '.repeat(tabs.length));

  // Extract fenced ```python ... ``` block even if prose precedes/follows it
  const fencedBlockMatch = clean.match(/```(?:python3?|py)?[ \t]*\n([\s\S]*?)\n?```/i);
  if (
    fencedBlockMatch &&
    /\b(?:from\s+\w+|import\s+\w+|class\s+\w+|def\s+\w+|self\.play)\b/.test(fencedBlockMatch[1])
  ) {
    clean = fencedBlockMatch[1];
  } else {
    // Handle unclosed leading ```python or trailing ``` lines
    clean = clean
      .replace(/^[ \t]*```(?:python3?|py)?[ \t]*\n/i, '')
      .replace(/\n[ \t]*```[ \t]*$/i, '');
  }

  // Strip stray UI copy headers like "python", "python3", "copy code", etc. at top
  clean = clean.replace(
    /^(?:[ \t]*(?:python3?|py|copy\s+code|copy|code|manim)[ \t]*\n)+(?=[ \t]*(?:#|from\s|import\s|class\s|def\s|@|\w+\s*=|\d{1,4}(?:[ \t]*[:|│][ \t]?|[ \t]{2})))/i,
    ''
  );

  // Strip copied line-number gutters (e.g. "1  from manim...", "2: class ...", "3 | def ...")
  const rawLines = clean.split('\n');
  let numberedCount = 0;
  let expectedNum = 1;
  for (const ln of rawLines) {
    if (!ln.trim()) continue;
    const numMatch = ln.match(/^[ \t]*(\d{1,4})(?:[ \t]*[:|│][ \t]?|[ \t]{2})/);
    if (numMatch && Number(numMatch[1]) === expectedNum) {
      numberedCount++;
      expectedNum++;
      if (numberedCount >= 3) break;
    } else if (numberedCount === 0) {
      continue;
    } else {
      break;
    }
  }
  if (numberedCount >= 3) {
    clean = rawLines
      .map((ln) => ln.replace(/^[ \t]*\d{1,4}(?:[ \t]*[:|│][ \t]?|[ \t]{2})/, ''))
      .join('\n');
  }

  // Dedent common leading whitespace if all non-empty lines are indented
  const linesForDedent = clean.split('\n');
  const nonEmptyLines = linesForDedent.filter((l) => l.trim().length > 0);
  if (nonEmptyLines.length > 0) {
    const minIndent = nonEmptyLines.reduce(
      (min, l) => Math.min(min, l.length - l.trimStart().length),
      Infinity
    );
    if (Number.isFinite(minIndent) && minIndent > 0) {
      clean = linesForDedent
        .map((l) => (l.trim().length > 0 ? l.slice(minIndent) : ''))
        .join('\n');
    }
  }

  return clean;
}

export function rewriteSafeFontSubprocess(raw: string): {
  code: string;
  rewritten: boolean;
} {
  let out = raw;
  let rewritten = false;

  // Replace `def detect_font(...): ...` blocks that shell out to `fc-match` via subprocess
  const lines = out.split('\n');
  const nextLines: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const defMatch = line.match(/^([ \t]*)def\s+detect_font\s*\(([^)]*)\)\s*:/);
    if (defMatch) {
      const baseIndent = defMatch[1].length;
      let j = i + 1;
      const bodyChunk: string[] = [line];
      while (j < lines.length) {
        const cur = lines[j];
        if (!cur.trim()) {
          bodyChunk.push(cur);
          j++;
          continue;
        }
        const curIndent = cur.length - cur.trimStart().length;
        if (curIndent <= baseIndent) break;
        bodyChunk.push(cur);
        j++;
      }
      const blockText = bodyChunk.join('\n');
      if (/\bsubprocess\b|\bfc-match\b|\bshutil\.which\b/.test(blockText)) {
        const pad = defMatch[1];
        const inner = `${pad}    `;
        // Preserve custom font list if defined in the user's detect_font
        const fontsMatch = blockText.match(/fonts\s*=\s*(\[[\s\S]*?\])/);
        const fontsExpr = fontsMatch
          ? fontsMatch[1]
          : '["Noto Sans Devanagari", "Noto Sans", "Mangal", "Lohit Devanagari"]';
        nextLines.push(
          `${pad}def detect_font(${defMatch[2]}):`,
          `${inner}fonts = ${fontsExpr}`,
          `${inner}try:`,
          `${inner}    import manimpango`,
          `${inner}    installed = set(manimpango.list_fonts())`,
          `${inner}    for font in fonts:`,
          `${inner}        if font in installed:`,
          `${inner}            return font`,
          `${inner}except Exception:`,
          `${inner}    pass`,
          `${inner}return fonts[0] if fonts else "Noto Sans Devanagari"`
        );
        rewritten = true;
        i = j;
        continue;
      }
    }
    nextLines.push(line);
    i++;
  }
  out = nextLines.join('\n');

  // If `subprocess` is no longer referenced after replacing `detect_font`, strip any `import subprocess` line
  if (rewritten && !/\bsubprocess\./.test(stripPythonStringsAndComments(out))) {
    out = out
      .replace(/^[ \t]*import\s+subprocess[ \t]*\n?/gm, '')
      .replace(/^[ \t]*from\s+subprocess\s+import[^\n]*\n?/gm, '');
  }

  return { code: out, rewritten };
}

export function deduplicateRepeatedScriptCopy(raw: string): {
  code: string;
  deduplicated: boolean;
} {
  const lines = raw.split('\n');
  if (lines.length < 40) return { code: raw, deduplicated: false };

  const manimImportIndices: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (/^[ \t]*from\s+manim\s+import\s+\*/.test(lines[i])) {
      manimImportIndices.push(i);
    }
  }
  if (manimImportIndices.length < 2) {
    return { code: raw, deduplicated: false };
  }

  const firstIdx = manimImportIndices[0];
  for (let k = 1; k < manimImportIndices.length; k++) {
    const secondIdx = manimImportIndices[k];
    if (secondIdx - firstIdx < 20) continue;
    const headSig = lines
      .slice(firstIdx, firstIdx + 30)
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !l.startsWith('#'))
      .slice(0, 6);
    const dupSig = lines
      .slice(secondIdx, secondIdx + 30)
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !l.startsWith('#'))
      .slice(0, 6);

    if (headSig.length >= 4 && dupSig.length >= 4) {
      let matches = 0;
      for (let m = 0; m < Math.min(headSig.length, dupSig.length); m++) {
        if (headSig[m] === dupSig[m]) matches++;
      }
      const prefix = lines.slice(0, secondIdx).join('\n');
      const prefixHasScene =
        /^\s*class\s+[A-Za-z_][A-Za-z0-9_]*\s*\([^)]*Scene[^)]*\)\s*:/m.test(prefix) &&
        /def\s+construct\s*\(/m.test(prefix);
      if (matches >= 4 && prefixHasScene) {
        return {
          code: prefix.trimEnd() + '\n',
          deduplicated: true,
        };
      }
    }
  }

  return { code: raw, deduplicated: false };
}

export function stripRestrictedBoilerplateImports(raw: string): {
  code: string;
  removedModules: string[];
} {
  const fontSafe = rewriteSafeFontSubprocess(normalizeUserPythonCode(raw));
  const normalized = fontSafe.code;
  const strippedMask = stripPythonStringsAndComments(normalized);
  const origLines = normalized.split('\n');
  const maskLines = strippedMask.split('\n');
  const removed = new Set<string>();
  const keptLines: string[] = [];

  let skipFromParenBlock = false;

  for (let idx = 0; idx < origLines.length; idx++) {
    const orig = origLines[idx];
    const mask = maskLines[idx] ?? '';

    if (skipFromParenBlock) {
      if (mask.includes(')')) {
        skipFromParenBlock = false;
      }
      continue;
    }

    const fromMatch = mask.match(
      new RegExp(`^([ \\t]*)from\\s+(${RESTRICTED_MODULE_RE_PART})(?:\\.[A-Za-z0-9_]+)*\\s+import\\b(.*)$`)
    );
    if (fromMatch) {
      removed.add(fromMatch[2]);
      if (fromMatch[3].includes('(') && !fromMatch[3].includes(')')) {
        skipFromParenBlock = true;
      }
      continue;
    }

    const importMatch = mask.match(/^([ \t]*)import\s+(.+)$/);
    if (importMatch) {
      const indent = orig.match(/^[ \t]*/)?.[0] || '';
      const rawTail = orig.slice(indent.length + 'import'.length).trim();
      const commentIdx = mask.indexOf('#');
      const items = rawTail.split(',').map((s) => s.trim()).filter(Boolean);
      const safeItems: string[] = [];
      let strippedAny = false;
      for (const item of items) {
        const root = item.split(/\s+/)[0]?.split('.')[0] || '';
        if (RESTRICTED_MODULE_SET.has(root)) {
          removed.add(root);
          strippedAny = true;
        } else {
          safeItems.push(item);
        }
      }
      if (strippedAny) {
        if (safeItems.length > 0 && commentIdx === -1) {
          keptLines.push(`${indent}import ${safeItems.join(', ')}`);
        } else if (safeItems.length > 0) {
          keptLines.push(`${indent}import ${safeItems.join(', ')}`);
        }
        continue;
      }
    }

    keptLines.push(orig);
  }

  return {
    code: keptLines.join('\n'),
    removedModules: Array.from(removed),
  };
}

export interface PythonRepairContext {
  previousCode?: string;
  sceneName?: string;
}

function isBalancedLine(s: string): boolean {
  let p = 0;
  let b = 0;
  let c = 0;
  for (const ch of s) {
    if (ch === '(') p++;
    else if (ch === ')') p--;
    else if (ch === '[') b++;
    else if (ch === ']') b--;
    else if (ch === '{') c++;
    else if (ch === '}') c--;
    if (p < 0 || b < 0 || c < 0) return false;
  }
  return p === 0 && b === 0 && c === 0;
}

function stripInlinePythonComment(line: string): string {
  let inSingle = false;
  let inDouble = false;
  let escaped = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\') {
      escaped = true;
      continue;
    }
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle) inDouble = !inDouble;
    else if (ch === '#' && !inSingle && !inDouble) {
      return line.slice(0, i).trimEnd();
    }
  }
  return line.trimEnd();
}

function extractPreviousCodeMeta(previousCode?: string): {
  sceneName?: string;
  baseClass?: string;
  backgroundColorLine?: string;
  assignments: Map<string, string>;
} {
  const assignments = new Map<string, string>();
  if (!previousCode || !previousCode.trim()) {
    return { assignments };
  }
  const normalized = normalizeUserPythonCode(previousCode);
  const clsMatch = normalized.match(/^\s*class\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(\s*([^)]*Scene[^)]*)\s*\)\s*:/m);
  const sceneName = clsMatch?.[1];
  const baseClass = clsMatch?.[2]?.trim();
  const bgMatch = normalized.match(/^[ \t]*(self\.camera\.background_color\s*=\s*[^\n]+)/m);
  const backgroundColorLine = bgMatch?.[1] ? stripInlinePythonComment(bgMatch[1]).trim() : undefined;

  for (const rawLine of normalized.split('\n')) {
    const line = stripInlinePythonComment(rawLine);
    const m = line.match(/^[ \t]*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+)$/);
    if (!m) continue;
    const varName = m[1];
    const rhs = m[2].trim();
    if (!rhs || rhs.startsWith('self.') || /\bself\b/.test(rhs)) continue;
    if (!isBalancedLine(rhs)) continue;
    if (!assignments.has(varName)) {
      assignments.set(varName, `${varName} = ${rhs}`);
    }
  }

  return { sceneName, baseClass, backgroundColorLine, assignments };
}

function injectLinesIntoConstruct(code: string, linesToInsert: string[]): string {
  if (linesToInsert.length === 0) return code;
  const block = linesToInsert.map((l) => `        ${l}`).join('\n');
  const constructRegex = /^([ \t]*def\s+construct\s*\([^)]*\)\s*:[^\n]*\n)/m;
  if (constructRegex.test(code)) {
    return code.replace(constructRegex, `$1${block}\n`);
  }
  return code;
}

export function repairPythonCodeDeterministically(
  raw: string,
  context?: PythonRepairContext
): {
  code: string;
  fixesApplied: string[];
} {
  let out = normalizeUserPythonCode(raw);
  const fixesApplied: string[] = [];
  const prevMeta = extractPreviousCodeMeta(context?.previousCode);

  const fontRewritten = rewriteSafeFontSubprocess(out);
  if (fontRewritten.rewritten) {
    out = fontRewritten.code;
    fixesApplied.push('Replaced font subprocess lookup with safe in-process manimpango font check');
  }

  const deduped = deduplicateRepeatedScriptCopy(out);
  if (deduped.deduplicated) {
    out = deduped.code;
    fixesApplied.push('Removed duplicate pasted copy of script');
  }

  // Strip stray "python" / "Copy code" / prose intro lines before Python code
  const strayHeaderMatch = out.match(/^(?:[ \t]*(?:python3?|py|copy\s+code|copy|code)[ \t]*\n)+(?=[ \t]*(?:#|from\s|import\s|class\s|def\s))/i);
  if (strayHeaderMatch) {
    out = out.slice(strayHeaderMatch[0].length);
    fixesApplied.push('Removed stray header text');
  }

  // If leading line(s) look like unquoted prose before `from manim` / `import` / `class ... Scene`, comment or strip them
  const outLinesForProse = out.split('\n');
  const firstCodeIdx = outLinesForProse.findIndex((ln) =>
    /^[ \t]*(?:from\s+\S+\s+import\b|import\s+\S+|class\s+[A-Za-z_]\w*\s*\()/.test(ln)
  );
  if (firstCodeIdx > 0 && firstCodeIdx <= 6) {
    let strippedProse = false;
    for (let idx = 0; idx < firstCodeIdx; idx++) {
      const t = outLinesForProse[idx].trim();
      if (!t || t.startsWith('#')) continue;
      const looksLikeValidTopPython =
        /^[A-Za-z_][A-Za-z0-9_]*\s*=/.test(t) ||
        /^(?:from|import|class|def|@|"""|''')/.test(t);
      if (!looksLikeValidTopPython) {
        outLinesForProse[idx] = `# ${t}`;
        strippedProse = true;
      }
    }
    if (strippedProse) {
      out = outLinesForProse.join('\n');
      fixesApplied.push('Commented out leading non-Python text');
    }
  }

  // Fix missing trailing colon on unambiguous single-line class/def/control statements
  let fixedColons = false;
  out = out
    .split('\n')
    .map((line) => {
      const m = line.match(
        /^([ \t]*(?:(?:class|def)\s+[A-Za-z_][A-Za-z0-9_]*(?:\([^()\n]*\))?|(?:else|try|finally)|(?:if|elif|while|with)\s+.+|for\s+.+\s+in\s+.+|except(?:\s+.+)?))\s*(#.*)?$/
      );
      if (m && !m[1].trimEnd().endsWith(':') && !m[1].trimEnd().endsWith('\\')) {
        // Only auto-add colon for class/def or single-line block headers with balanced parens
        if (isBalancedLine(m[1]) && (/^[ \t]*(?:class|def)\b/.test(m[1]) || /^[ \t]*(?:else|try|finally)\s*$/.test(m[1]))) {
          fixedColons = true;
          return `${m[1]}:${m[2] ? ' ' + m[2] : ''}`;
        }
      }
      return line;
    })
    .join('\n');
  if (fixedColons) {
    fixesApplied.push('Added missing colon on class/def header');
  }

  // Wrap bare `def construct(self):` or bare Manim statements into a Scene class if missing
  const hasSceneClass = /^\s*class\s+[A-Za-z_][A-Za-z0-9_]*\s*\([^)]*(?:Scene|Slide)[^)]*\)/m.test(out);
  const hasAnyClass = /^\s*class\s+[A-Za-z_][A-Za-z0-9_]*/m.test(out);
  if (!hasSceneClass) {
    const rawTargetName = prevMeta.sceneName || context?.sceneName || 'AutoCorrectedScene';
    const targetSceneName = /^[A-Za-z_][A-Za-z0-9_]*$/.test(rawTargetName)
      ? rawTargetName
      : 'AutoCorrectedScene';
    const targetBaseClass =
      prevMeta.baseClass ||
      (/\bself\.(voiceover|set_speech_service|narrate|add_voiceover_text)\b/.test(out)
        ? 'VoiceoverScene'
        : /\b(ThreeDScene|set_camera_orientation|add_fixed_in_frame_mobjects|Surface|Prism|Cuboid|Cylinder|Cone|Sphere|Cube)\b/.test(out)
        ? 'ThreeDScene'
        : 'Scene');

    const lines = out.split('\n');
    const importLines: string[] = [];
    const bodyLines: string[] = [];
    let pastHeaderImports = false;
    for (const ln of lines) {
      const stripped = ln.trim();
      if (!pastHeaderImports && (stripped === '' || stripped.startsWith('#') || /^(?:from\s+\S+\s+import\s+|import\s+\S+)/.test(stripped))) {
        importLines.push(ln);
      } else {
        pastHeaderImports = true;
        bodyLines.push(ln);
      }
    }

    const bodyText = bodyLines.join('\n').trim();
    if (/^def\s+construct\s*\(/m.test(bodyText)) {
      const indentedBody = bodyLines
        .map((l) => (l.trim().length > 0 ? `    ${l}` : ''))
        .join('\n');
      out = `${importLines.join('\n')}${importLines.length ? '\n\n' : ''}class ${targetSceneName}(${targetBaseClass}):\n${indentedBody}\n`;
      if (prevMeta.backgroundColorLine && !/background_color\s*=/.test(out)) {
        out = injectLinesIntoConstruct(out, [prevMeta.backgroundColorLine]);
      }
      fixesApplied.push(
        prevMeta.sceneName
          ? `Wrapped construct() inside previous Scene class ${targetSceneName}`
          : 'Wrapped construct() inside Scene class'
      );
    } else if (!hasAnyClass && bodyText.length > 0) {
      const minIndent = bodyLines
        .filter((l) => l.trim().length > 0)
        .reduce((min, l) => Math.min(min, l.length - l.trimStart().length), Infinity);
      const baseStrip = Number.isFinite(minIndent) ? minIndent : 0;
      const indentedBody = bodyLines
        .map((l) => (l.trim().length > 0 ? `        ${l.slice(baseStrip)}` : ''))
        .join('\n');
      const bgLine =
        prevMeta.backgroundColorLine && !/background_color\s*=/.test(bodyText)
          ? `        ${prevMeta.backgroundColorLine}\n`
          : '';
      out = `${importLines.join('\n')}${importLines.length ? '\n\n' : ''}class ${targetSceneName}(${targetBaseClass}):\n    def construct(self):\n${bgLine}${indentedBody}\n`;
      fixesApplied.push(
        prevMeta.sceneName
          ? `Wrapped animation lines inside previous Scene ${targetSceneName}.construct()`
          : 'Wrapped animation lines inside Scene.construct()'
      );
    }
  }

  // Ensure required stdlib / Manim imports exist when referenced
  const codeMaskForImports = stripPythonStringsAndComments(out);
  const missingImports: string[] = [];
  if (!/\b(?:from\s+manim\s+import|import\s+manim\b)/.test(codeMaskForImports)) {
    missingImports.push('from manim import *');
    fixesApplied.push('Added missing `from manim import *`');
  }
  if (/\bnp\./.test(codeMaskForImports) && !/\b(?:import\s+numpy|from\s+numpy\b)/.test(codeMaskForImports)) {
    missingImports.push('import numpy as np');
    fixesApplied.push('Added missing `import numpy as np`');
  }
  const optionalSafeStdlib: Array<[RegExp, RegExp, string]> = [
    [/\bmath\./, /\b(?:import\s+math\b|from\s+math\b)/, 'import math'],
    [/\bshutil\.which\b/, /\b(?:import\s+shutil\b|from\s+shutil\b)/, 'import shutil'],
    [/\brandom\./, /\b(?:import\s+random\b|from\s+random\b)/, 'import random'],
    [/\bre\./, /\b(?:import\s+re\b|from\s+re\b)/, 'import re'],
    [/\bitertools\./, /\b(?:import\s+itertools\b|from\s+itertools\b)/, 'import itertools'],
    [/\bcollections\./, /\b(?:import\s+collections\b|from\s+collections\b)/, 'import collections'],
    [/\bmanimpango\./, /\b(?:import\s+manimpango\b|from\s+manimpango\b)/, 'import manimpango'],
  ];
  for (const [useRe, hasRe, impStmt] of optionalSafeStdlib) {
    if (useRe.test(codeMaskForImports) && !hasRe.test(codeMaskForImports)) {
      missingImports.push(impStmt);
      fixesApplied.push(`Added missing \`${impStmt}\``);
    }
  }
  if (missingImports.length > 0) {
    out = `${missingImports.join('\n')}\n${out}`;
  }

  // Legacy / ManimGL API & compatibility auto-fixes (applied proactively before render)
  const beforeLegacy = out;
  out = out
    .replace(/\bShowCreation\s*\(/g, 'Create(')
    .replace(/\bTexMobject\s*\(/g, 'MathTex(')
    .replace(/\bTextMobject\s*\(/g, 'Tex(')
    .replace(/\.get_graph\s*\(/g, '.plot(')
    .replace(/(\bFade(?:In|Out)\s*\([^()\n]*?)\bdirection\s*=/g, '$1shift=')
    .replace(
      /(\b(?:Dot|Circle|Arc|Sector|Annulus|Square|Rectangle|RoundedRectangle|Polygon|Triangle|Line|Arrow|Cube|Sphere|Cylinder|Cone|Prism|Torus|Surface|SurroundingRectangle|BackgroundRectangle)\s*\([^()]*?)(?<![A-Za-z_])\bopacity\s*=/g,
      '$1fill_opacity='
    )
    .replace(/(\bSector\s*\([^()]*?)\bouter_radius\s*=/g, '$1radius=')
    .replace(/(\bCube\s*\([^()]*?)\bradius\s*=/g, '$1side_length=')
    .replace(/(\bCone\s*\([^()]*?)\bradius\s*=/g, '$1base_radius=')
    .replace(/(\bCylinder\s*\([^()]*?)\bbase_radius\s*=/g, '$1radius=')
    .replace(/(\bSphere\s*\([^()]*?)\bbase_radius\s*=/g, '$1radius=')
    .replace(/(\bTorus\s*\([^()]*?)\bradius\s*=/g, '$1major_radius=')
    .replace(/(\bParametricFunction\s*\([^()]*?)\bt_min\s*=\s*([^,)]+)\s*,\s*t_max\s*=\s*([^,)]+)/g, '$1t_range=[$2, $3]')
    .replace(/(\b(?:Tetrahedron|Octahedron|Dodecahedron|Icosahedron)\s*\([^()]*?)\b(?:radius|side_length)\s*=/g, '$1edge_length=');
  if (out !== beforeLegacy) {
    fixesApplied.push('Updated legacy/3D Manim parameters to Manim CE v0.22');
  }

  // Add cdc_math_lib import if helper/compatibility symbols are used
  const needsCdcHelper =
    /\b(SlideIn|SlideOut|ZoomIn|PopIn|Cuboid|SmallDot|fit_to_frame|triangle_with_vertices|angle_arc_with_label|right_angle_marker|equal_side_ticks|parallel_arrows|perpendicular_bisector_geometry|cdc_\w+|MathStuffOutroScene|higher_math_axes|secant_to_tangent_rig|riemann_sum_rects|complex_plane_with_unit_circle|linear_transform_basis|epsilon_delta_window|animo_card|get_pdf_palette|get_theme_palette|draw_3d_axes_clean|build_3d_surface_with_contours|VoiceoverScene|LessonScene|portrait_zones|question_card|given_find_card|stacked_fraction|equation_steps|state_chips|result_box|wrap_text|reveal_sequence|probability_tree|bag_state|sample_space_grid|independence_comparison|multiplication_rule_strip|venn_2set|venn_3set|set_inclusion_exclusion_steps|set_notation_builder|quadratic_solver|sequence_strip|series_sum_visual|means_between|fraction_simplifier|exponential_equation|solid|solid_3d|combined_solid|solid_net|cost_estimation_table|height_distance_scene|trig_ratio_tabs|two_observation_scene|same_base_between_parallels|construct_equal_area|circle_theorem|frequency_table|statistics_chart|class_interval_steps|compound_interest_table|growth_depreciation_chart|currency_flow|ci_vs_si_comparison)\b/.test(
      out
    );
  if (needsCdcHelper && !/cdc_math_lib/.test(out)) {
    if (/from\s+manim\s+import\s+\*/.test(out)) {
      out = out.replace(/(from\s+manim\s+import\s+\*[^\n]*\n)/, '$1from cdc_math_lib import *\n');
    } else {
      out = `from cdc_math_lib import *\n${out}`;
    }
    fixesApplied.push('Added `from cdc_math_lib import *` compatibility helpers');
  }

  // Convert raw Unicode symbols inside MathTex/Tex into valid LaTeX
  const hadUnicodeInTex = /\b(MathTex|Tex)\s*\([^)]*[∪∩∈∉⊂⊆∅°²³⁴−–×÷±θαβγπ∠△⊥∥≅∼≤≥≠≈→⇒∞√]/.test(out);
  out = sanitizeGeneratedManimCode(out);
  if (hadUnicodeInTex) {
    fixesApplied.push('Converted Unicode math symbols inside LaTeX strings');
  }

  // If a Scene has construct(self) with no play() or wait() call, add self.wait(2) so Manim outputs an MP4
  if (/def\s+construct\s*\(\s*self\s*\)\s*:/.test(out) && !/\bself\.(play|wait)\s*\(/.test(out)) {
    out = `${out.trimEnd()}\n        self.wait(2)\n`;
    fixesApplied.push('Added self.wait(2) so Manim renders a video clip');
  }

  return { code: out, fixesApplied };
}

export function repairPythonCodeFromError(
  raw: string,
  errorText: string,
  context?: PythonRepairContext
): { code: string; fixesApplied: string[] } {
  const pre = repairPythonCodeDeterministically(raw, context);
  let out = pre.code;
  const fixesApplied = [...pre.fixesApplied];
  const err = errorText || '';
  const prevMeta = extractPreviousCodeMeta(context?.previousCode);

  // 1. Remove unexpected keyword argument reported by TypeError: ... got an unexpected keyword argument 'foo'
  const kwMatch = err.match(/unexpected keyword argument\s+['"]([A-Za-z_][A-Za-z0-9_]*)['"]/);
  if (kwMatch) {
    const badKw = kwMatch[1];
    if (badKw === 'direction' && /\bFade(?:In|Out)\s*\([^)]*\bdirection\s*=/.test(out)) {
      const updated = out.replace(/(\bFade(?:In|Out)\s*\([^)]*?)\bdirection\s*=/g, '$1shift=');
      if (updated !== out) {
        out = updated;
        fixesApplied.push('Replaced deprecated FadeIn/FadeOut direction= with shift=');
      }
    } else if (badKw === 'opacity' && /\bopacity\s*=/.test(out)) {
      const updated = out.replace(/\bopacity\s*=/g, 'fill_opacity=');
      if (updated !== out) {
        out = updated;
        fixesApplied.push('Replaced opacity= with fill_opacity=');
      }
    } else if (
      badKw === 'color' &&
      /\b(?:Tetrahedron|Octahedron|Dodecahedron|Icosahedron|Polyhedron)\s*\([^)]*\bcolor\s*=/.test(out)
    ) {
      const updated = out.replace(
        /(\b(?:Tetrahedron|Octahedron|Dodecahedron|Icosahedron|Polyhedron)\s*\([^)]*?)\bcolor\s*=\s*([^,)]+)/g,
        '$1faces_config={"fill_color": $2, "stroke_color": $2}'
      );
      if (updated !== out) {
        out = updated;
        fixesApplied.push('Moved Polyhedron color= into faces_config');
      }
    } else {
      const escapedKw = badKw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const stripMid = new RegExp(`,\\s*${escapedKw}\\s*=\\s*(?:[^,()\\[\\]{}]+|\\([^()]*\\)|\\[[^\\]]*\\])`, 'g');
      const stripFirst = new RegExp(`(\\(\\s*)${escapedKw}\\s*=\\s*(?:[^,()\\[\\]{}]+|\\([^()]*\\)|\\[[^\\]]*\\])\\s*,?\\s*`, 'g');
      const updated = out.replace(stripMid, '').replace(stripFirst, '$1');
      if (updated !== out) {
        out = updated;
        fixesApplied.push(`Removed unsupported keyword argument \`${badKw}\``);
      }
    }
  }

  // 1b. If a 3D render timed out, clamp heavy 3D mesh resolutions and ensure cdc_math_lib 3D guards are imported
  if (
    /exceeded\s+\d+\s+seconds|timed\s*out|timeout/i.test(err) &&
    /\b(ThreeDScene|Polyhedron|Tetrahedron|Octahedron|Dodecahedron|Icosahedron|Sphere|Surface|Cone|Cylinder|Torus)\b/.test(out)
  ) {
    const before3d = out;
    out = out
      .replace(/resolution\s*=\s*\(\s*(\d+)\s*,\s*(\d+)\s*\)/g, (_m, u, v) => {
        const nu = Math.min(Number(u) || 16, 18);
        const nv = Math.min(Number(v) || 12, 14);
        return `resolution=(${nu}, ${nv})`;
      })
      .replace(/resolution\s*=\s*(\d+)/g, (_m, n) => `resolution=${Math.min(Number(n) || 16, 18)}`);
    if (!/cdc_math_lib/.test(out)) {
      if (/from\s+manim\s+import\s+\*/.test(out)) {
        out = out.replace(/(from\s+manim\s+import\s+\*[^\n]*\n)/, '$1from cdc_math_lib import *\n');
      } else {
        out = `from cdc_math_lib import *\n${out}`;
      }
    }
    if (out !== before3d) {
      fixesApplied.push('Optimized 3D mesh resolutions and enabled fast 3D morph guards after timeout');
    }
  }

  // 2. Fix common NameError / pre-flight undefined symbols & recover definitions from previousCode
  const missingSymbols = new Set<string>();
  const nameMatch = err.match(/NameError:\s+name\s+['"]([A-Za-z_][A-Za-z0-9_]*)['"]\s+is not defined/);
  if (nameMatch) missingSymbols.add(nameMatch[1]);
  const preflightMatch = err.match(/Undefined symbols?(?:\s*\/\s*missing imports|\s*or missing imports)?:\s*([^\n]+)/i);
  if (preflightMatch) {
    for (const tok of preflightMatch[1].split(',')) {
      const cleanTok = tok.trim();
      if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(cleanTok)) {
        missingSymbols.add(cleanTok);
      }
    }
  }

  const recoveredLines: string[] = [];
  const recoveredNames = new Set<string>();
  const tryRecoverFromPrev = (sym: string, depth: number) => {
    if (depth > 3 || recoveredNames.has(sym)) return;
    const assignLine = prevMeta.assignments.get(sym);
    if (!assignLine) return;
    if (new RegExp(`^\\s*${sym}\\s*=`, 'm').test(out)) return;
    const rhs = assignLine.slice(assignLine.indexOf('=') + 1);
    const deps = rhs.match(/\b[A-Za-z_][A-Za-z0-9_]*\b/g) || [];
    for (const dep of deps) {
      if (dep !== sym && prevMeta.assignments.has(dep)) {
        tryRecoverFromPrev(dep, depth + 1);
      }
    }
    recoveredNames.add(sym);
    recoveredLines.push(assignLine);
  };

  for (const sym of missingSymbols) {
    if (sym === 'np' && !/\bimport\s+numpy\b/.test(out)) {
      out = `import numpy as np\n${out}`;
      fixesApplied.push('Added missing `import numpy as np`');
    } else if (sym === 'math' && !/\bimport\s+math\b/.test(out)) {
      out = `import math\n${out}`;
      fixesApplied.push('Added missing `import math`');
    } else if (sym === 'ShowCreation') {
      out = out.replace(/\bShowCreation\b/g, 'Create');
      fixesApplied.push('Replaced ShowCreation with Create');
    } else if (sym === 'TexMobject') {
      out = out.replace(/\bTexMobject\b/g, 'MathTex');
      fixesApplied.push('Replaced TexMobject with MathTex');
    } else if (sym === 'TextMobject') {
      out = out.replace(/\bTextMobject\b/g, 'Tex');
      fixesApplied.push('Replaced TextMobject with Tex');
    } else if (sym === 'SmallDot') {
      out = out.replace(/\bSmallDot\b/g, 'Dot');
      fixesApplied.push('Replaced SmallDot with Dot');
    } else {
      tryRecoverFromPrev(sym, 0);
    }
  }

  if (recoveredLines.length > 0) {
    const withRecovered = injectLinesIntoConstruct(out, recoveredLines);
    if (withRecovered !== out) {
      out = withRecovered;
      fixesApplied.push(
        `Recovered ${Array.from(recoveredNames).join(', ')} definition(s) from previous working code`
      );
    }
  }

  // 3. Fix unclosed parentheses/brackets on SyntaxError ('(' was never closed / unexpected EOF)
  if (/SyntaxError/.test(err) && (/never closed|EOF|closing parenthesis|invalid syntax/i.test(err))) {
    const lines = out.split('\n');
    const stack: Array<{ closeChar: string; lineIdx: number; lineIndent: number }> = [];
    for (let idx = 0; idx < lines.length; idx++) {
      const ln = lines[idx];
      const trimmed = ln.trim();
      const indent = ln.length - ln.trimStart().length;

      // If previous statement had an unclosed delimiter and didn't end with a comma/continuation,
      // and this line starts a new statement at the same or shallower indentation, close it on the previous non-empty line.
      if (
        stack.length > 0 &&
        trimmed.length > 0 &&
        !trimmed.startsWith('#') &&
        !trimmed.startsWith(')') &&
        !trimmed.startsWith(']') &&
        indent <= stack[stack.length - 1].lineIndent
      ) {
        const prevIdx = stack[stack.length - 1].lineIdx;
        const prevTrimmed = lines[prevIdx].trimEnd();
        if (!prevTrimmed.endsWith(',') && !prevTrimmed.endsWith('\\')) {
          const closers = stack.splice(0).reverse().map((s) => s.closeChar).join('');
          lines[prevIdx] = prevTrimmed + closers;
        }
      }

      let inSingle = false;
      let inDouble = false;
      let escaped = false;
      for (let c = 0; c < ln.length; c++) {
        const ch = ln[c];
        if (escaped) {
          escaped = false;
          continue;
        }
        if (ch === '\\') {
          escaped = true;
          continue;
        }
        if (ch === "'" && !inDouble) inSingle = !inSingle;
        else if (ch === '"' && !inSingle) inDouble = !inDouble;
        else if (!inSingle && !inDouble) {
          if (ch === '#') break;
          if (ch === '(') stack.push({ closeChar: ')', lineIdx: idx, lineIndent: indent });
          else if (ch === '[') stack.push({ closeChar: ']', lineIdx: idx, lineIndent: indent });
          else if (ch === ')' && stack.length > 0 && stack[stack.length - 1].closeChar === ')') stack.pop();
          else if (ch === ']' && stack.length > 0 && stack[stack.length - 1].closeChar === ']') stack.pop();
        }
      }
    }

    if (stack.length > 0) {
      const targetIdx = stack[stack.length - 1].lineIdx;
      const closers = stack.reverse().map((s) => s.closeChar).join('');
      lines[targetIdx] = lines[targetIdx].trimEnd() + closers;
    }

    const updated = lines.join('\n');
    if (updated !== out) {
      out = updated;
      fixesApplied.push('Closed unmatched parenthesis/bracket');
    }
  }

  // 4. Fix Line N unexpected indent, unindent mismatch, expected indented block, unmatched closer, missing colon, unterminated string, or truncated EOF
  const lineErrMatch = err.match(/Line\s+(\d+)\s*:/i);
  if (lineErrMatch) {
    const errLineNum = Number(lineErrMatch[1]);
    const errLines = out.split('\n');
    const idx = errLineNum - 1;
    if (idx >= 0 && idx < errLines.length) {
      const badLine = errLines[idx];
      const trimmedBad = badLine.trim();
      const curIndent = badLine.length - badLine.trimStart().length;

      // Helper: find start-of-statement indentation of the previous non-empty, non-comment line
      const findPrevStmtIndent = (fromIdx: number): { prevIdx: number; stmtIndent: number } => {
        let p = fromIdx - 1;
        while (p >= 0 && (!errLines[p].trim() || errLines[p].trim().startsWith('#'))) {
          p--;
        }
        if (p < 0) return { prevIdx: -1, stmtIndent: 0 };
        // Walk backwards across multiline expressions (lines closing a paren block) to find the opening line indent
        let parenBal = 0;
        let walk = p;
        while (walk >= 0) {
          const masked = stripInlinePythonComment(errLines[walk]);
          for (let c = masked.length - 1; c >= 0; c--) {
            const ch = masked[c];
            if (ch === ')' || ch === ']' || ch === '}') parenBal++;
            else if (ch === '(' || ch === '[' || ch === '{') parenBal--;
          }
          if (parenBal <= 0) {
            break;
          }
          walk--;
        }
        const anchor = walk >= 0 ? walk : p;
        const indent = errLines[anchor].length - errLines[anchor].trimStart().length;
        return { prevIdx: p, stmtIndent: indent };
      };

      if (/unexpected indent/i.test(err)) {
        if (/^[ \t]+(?:from\s|import\s|class\s|def\s)/.test(badLine)) {
          errLines[idx] = trimmedBad;
          out = errLines.join('\n');
          fixesApplied.push(`Removed unexpected indentation on line ${errLineNum}`);
        } else {
          const { prevIdx, stmtIndent } = findPrevStmtIndent(idx);
          const pad = ' '.repeat(Math.max(0, stmtIndent));
          const isOrphanPlayArg =
            prevIdx >= 0 &&
            trimmedBad.endsWith(',') &&
            /^(?:Create|Uncreate|Write|FadeIn|FadeOut|GrowFromCenter|DrawBorderThenFill|Transform|ReplacementTransform|Indicate|Circumscribe|Rotate|MoveAlongPath|ApplyMatrix|LaggedStart|AnimationGroup|Succession|Wait|ShowPassingFlash)\s*\(/.test(
              trimmedBad
            );

          // Check if the previous line closed a `self.play(` prematurely before this animation argument
          let fixedPrematurePlayClose = false;
          if (isOrphanPlayArg && errLines[prevIdx].trimEnd().endsWith(')')) {
            // Check if a standalone `)` or `run_time=...` closing line follows within the next 15 lines
            let lookAheadCloseIdx = -1;
            for (let k = idx + 1; k < Math.min(errLines.length, idx + 16); k++) {
              const tk = errLines[k].trim();
              if (!tk || tk.startsWith('#')) continue;
              if (tk === ')' || /^run_time\s*=.*\)$/.test(tk) || /^rate_func\s*=.*\)$/.test(tk)) {
                lookAheadCloseIdx = k;
                break;
              }
              if (!tk.endsWith(',') && !/^(?:Create|Write|FadeIn|FadeOut|Indicate|Transform|ReplacementTransform|Circumscribe|GrowFromCenter|Wait|Rotate)\s*\(/.test(tk)) {
                break;
              }
            }
            if (lookAheadCloseIdx !== -1 && /\bself\.play\s*\(/.test(errLines.slice(Math.max(0, prevIdx - 12), prevIdx + 1).join('\n'))) {
              errLines[prevIdx] = errLines[prevIdx].replace(/\)\s*(#.*)?$/, ',$1');
              fixedPrematurePlayClose = true;
              out = errLines.join('\n');
              fixesApplied.push(`Re-opened self.play(...) block before line ${errLineNum}`);
            }
          }

          if (!fixedPrematurePlayClose) {
            if (isOrphanPlayArg) {
              // Group consecutive orphan animation arguments ending with `,` into a single `self.play(...)`
              const argLines: string[] = [trimmedBad];
              let endIdx = idx;
              for (let k = idx + 1; k < Math.min(errLines.length, idx + 20); k++) {
                const tk = errLines[k].trim();
                if (!tk || tk.startsWith('#')) continue;
                const kIndent = errLines[k].length - errLines[k].trimStart().length;
                if (
                  kIndent >= curIndent &&
                  (tk.endsWith(',') || /^(?:run_time|rate_func|lag_ratio)\s*=/.test(tk) || /^(?:Create|Write|FadeIn|FadeOut|Indicate|Transform|ReplacementTransform|Circumscribe|GrowFromCenter|Wait|Rotate)\s*\(/.test(tk))
                ) {
                  argLines.push(tk);
                  endIdx = k;
                  if (!tk.endsWith(',')) break;
                } else {
                  break;
                }
              }
              const cleanedArgs = argLines.map((a, i) =>
                i === argLines.length - 1 ? a.replace(/,\s*$/, '') : a.endsWith(',') ? a : `${a},`
              );
              const replacement =
                cleanedArgs.length === 1
                  ? `${pad}self.play(${cleanedArgs[0]})`
                  : `${pad}self.play(\n${cleanedArgs.map((a) => `${pad}    ${a}`).join('\n')}\n${pad})`;
              errLines.splice(idx, endIdx - idx + 1, replacement);
              out = errLines.join('\n');
              fixesApplied.push(`Wrapped orphan animation call on line ${errLineNum} inside self.play(...)`);
            } else {
              // Standard unexpected indent: align to enclosing statement indentation
              errLines[idx] = `${pad}${trimmedBad}`;
              out = errLines.join('\n');
              fixesApplied.push(`Aligned unexpected indentation on line ${errLineNum}`);
            }
          }
        }
      } else if (/unindent does not match/i.test(err)) {
        const validIndents = new Set<number>([0]);
        for (let p = idx - 1; p >= 0; p--) {
          const t = errLines[p].trim();
          if (!t || t.startsWith('#')) continue;
          const ind = errLines[p].length - errLines[p].trimStart().length;
          if (ind < curIndent) {
            validIndents.add(ind);
          }
          if (ind === 0 && /^(?:class|def)\b/.test(t)) break;
        }
        const candidates = Array.from(validIndents).sort((a, b) => b - a);
        const targetIndent = candidates[0] ?? 0;
        errLines[idx] = `${' '.repeat(targetIndent)}${trimmedBad}`;
        out = errLines.join('\n');
        fixesApplied.push(`Aligned mismatched unindent on line ${errLineNum}`);
      } else if (/expected an indented block/i.test(err)) {
        const { prevIdx, stmtIndent } = findPrevStmtIndent(idx);
        const headerIndent = prevIdx >= 0 ? errLines[prevIdx].length - errLines[prevIdx].trimStart().length : 0;
        if (trimmedBad && !/^(?:def|class|elif|else|except|finally)\b/.test(trimmedBad) && curIndent <= headerIndent) {
          errLines[idx] = `${' '.repeat(headerIndent + 4)}${trimmedBad}`;
          fixesApplied.push(`Indented block body on line ${errLineNum}`);
        } else {
          errLines.splice(idx, 0, `${' '.repeat(Math.max(stmtIndent, headerIndent) + 4)}pass`);
          fixesApplied.push(`Inserted missing indented block pass before line ${errLineNum}`);
        }
        out = errLines.join('\n');
      } else if (/unmatched\s+['"]?([)\]}])['"]?/i.test(err)) {
        const closer = err.match(/unmatched\s+['"]?([)\]}])['"]?/i)?.[1] || ')';
        if (trimmedBad === closer || trimmedBad === `${closer},`) {
          errLines.splice(idx, 1);
        } else {
          const lastPos = badLine.lastIndexOf(closer);
          if (lastPos !== -1) {
            errLines[idx] = badLine.slice(0, lastPos) + badLine.slice(lastPos + 1);
          }
        }
        out = errLines.join('\n');
        fixesApplied.push(`Removed unmatched '${closer}' on line ${errLineNum}`);
      } else if (/unterminated string literal/i.test(err)) {
        const dqCount = (badLine.match(/(?<!\\)"/g) || []).length;
        const sqCount = (badLine.match(/(?<!\\)'/g) || []).length;
        if (dqCount % 2 === 1) {
          errLines[idx] = `${badLine}"`;
          out = errLines.join('\n');
          fixesApplied.push(`Closed unterminated string quote on line ${errLineNum}`);
        } else if (sqCount % 2 === 1) {
          errLines[idx] = `${badLine}'`;
          out = errLines.join('\n');
          fixesApplied.push(`Closed unterminated string quote on line ${errLineNum}`);
        }
      } else if (
        errLineNum === 1 &&
        trimmedBad &&
        !trimmedBad.startsWith('#') &&
        !/^(?:from\s|import\s|class\s|def\s|@|[A-Za-z_]\w*\s*=|"""|''')/.test(trimmedBad)
      ) {
        errLines[idx] = `# ${trimmedBad}`;
        out = errLines.join('\n');
        fixesApplied.push('Commented out invalid header on line 1');
      } else if (
        idx >= errLines.length - 2 &&
        /[+\-*/=.,(\[{]\s*$/.test(trimmedBad)
      ) {
        // Truncated expression right at EOF
        errLines.splice(idx, errLines.length - idx);
        out = errLines.join('\n').trimEnd() + '\n';
        fixesApplied.push(`Trimmed truncated trailing expression at line ${errLineNum}`);
      }
    }
  }

  // 5. Fix unescaped % in Tex(...) / MathTex(...) if LaTeX fails
  if (/latex error|tex error|ValueError/i.test(err)) {
    const updated = out.replace(/\b(MathTex|Tex)\s*\(([\s\S]*?)\)/g, (full, fn, inner) => {
      const fixedInner = inner.replace(/([^\\])%/g, '$1\\\\%');
      return `${fn}(${fixedInner})`;
    });
    if (updated !== out) {
      out = updated;
      fixesApplied.push('Escaped `%` symbol inside LaTeX string');
    }
  }

  return { code: out, fixesApplied };
}

export function validatePythonSecurity(code: string): PythonSecurityResult {
  const normalized = normalizeUserPythonCode(code);
  if (!normalized || normalized.trim().length === 0) {
    return {
      safe: false,
      category: 'empty_or_large',
      reason: 'Python script is empty.',
      fixableByAutoCorrect: false,
    };
  }
  if (normalized.length > 150000) {
    return {
      safe: false,
      category: 'empty_or_large',
      reason: 'Python script exceeds the 150 KB limit.',
      fixableByAutoCorrect: false,
    };
  }

  // Check secret/system path access across raw script (including strings)
  const secretMatch = normalized.match(/GEMINI_API_KEY|\/etc\/passwd|\/proc\/self/);
  if (secretMatch) {
    return {
      safe: false,
      category: 'secret_access',
      matchedSymbol: secretMatch[0],
      reason: 'Access to server secrets or system files is not allowed.',
      fixableByAutoCorrect: false,
    };
  }

  // Scan code-only tokens (ignoring comments and string literals like Text("..."))
  const codeOnly = stripPythonStringsAndComments(normalized);

  const importLineRe = new RegExp(`^\\s*import\\s+[^\\n]*\\b(${RESTRICTED_MODULE_RE_PART})\\b`, 'm');
  const fromLineRe = new RegExp(`^\\s*from\\s+(${RESTRICTED_MODULE_RE_PART})(?:\\.[A-Za-z0-9_]+)*\\s+import\\b`, 'm');
  const impMatch = codeOnly.match(importLineRe) || codeOnly.match(fromLineRe);
  if (impMatch) {
    const modName = impMatch[1];
    return {
      safe: false,
      category: 'restricted_import',
      matchedSymbol: modName,
      reason: `Restricted system or network module import (\`${modName}\`) is not allowed. Click Fix Now or enable Auto-Correct to clean it up.`,
      fixableByAutoCorrect: true,
    };
  }

  const shutilDangerMatch = codeOnly.match(
    /\bshutil\.(rmtree|move|copy|copy2|copyfile|copyfileobj|copytree|chown|make_archive|unpack_archive)\b/
  );
  if (shutilDangerMatch) {
    return {
      safe: false,
      category: 'os_access',
      matchedSymbol: `shutil.${shutilDangerMatch[1]}`,
      reason: `File system mutation (\`shutil.${shutilDangerMatch[1]}\`) is not allowed.`,
      fixableByAutoCorrect: true,
    };
  }

  const osMatch = codeOnly.match(/\bos\.(system|popen|exec\w*|spawn\w*|fork\w*|remove|unlink|rmdir|environ)\b/);
  if (osMatch) {
    return {
      safe: false,
      category: 'os_access',
      matchedSymbol: `os.${osMatch[1]}`,
      reason: `Direct OS command or environment access (\`os.${osMatch[1]}\`) is not allowed.`,
      fixableByAutoCorrect: true,
    };
  }

  const openOrEnvMatch = codeOnly.match(/(?<![.\w])(open)\s*\(|\b(environ)\b/);
  if (openOrEnvMatch) {
    const sym = openOrEnvMatch[1] || openOrEnvMatch[2];
    return {
      safe: false,
      category: 'os_access',
      matchedSymbol: sym,
      reason: `Direct OS command or environment access (\`${sym}\`) is not allowed.`,
      fixableByAutoCorrect: true,
    };
  }

  const dynMatch = codeOnly.match(/(?<![.\w])(__import__|eval|exec|compile)\s*\(/);
  if (dynMatch) {
    return {
      safe: false,
      category: 'dynamic_eval',
      matchedSymbol: dynMatch[1],
      reason: `Dynamic code execution builtin (\`${dynMatch[1]}()\`) is not allowed.`,
      fixableByAutoCorrect: true,
    };
  }

  return { safe: true };
}

export async function repairPythonCodeIteratively(
  raw: string,
  initialError?: string,
  context?: PythonRepairContext,
  maxPasses = 8
): Promise<{
  code: string;
  fixesApplied: string[];
  inspection: Awaited<ReturnType<typeof inspectPythonScenes>>;
}> {
  const pre = repairPythonCodeDeterministically(raw, context);
  let code = pre.code;
  const fixesApplied = [...pre.fixesApplied];

  if (initialError && initialError.trim()) {
    const firstErrFix = repairPythonCodeFromError(code, initialError, context);
    if (firstErrFix.code !== code) {
      code = firstErrFix.code;
      fixesApplied.push(...firstErrFix.fixesApplied);
    }
  }

  let inspection = await inspectPythonScenes(code);
  for (let pass = 0; pass < maxPasses; pass++) {
    const hasSyntaxErr = !inspection.validSyntax;
    const hasMissingScene = inspection.scenes.length === 0;
    const hasUndefined = Boolean(inspection.undefinedNames && inspection.undefinedNames.length > 0);
    if (!hasSyntaxErr && !hasMissingScene && !hasUndefined) {
      break;
    }

    const passErr = hasSyntaxErr
      ? `SyntaxError: ${inspection.syntaxError || 'Invalid Python syntax'}`
      : hasMissingScene
        ? 'No Manim Scene class detected'
        : `Undefined symbols: ${inspection.undefinedNames?.join(', ')}`;

    const stepFix = repairPythonCodeFromError(code, passErr, context);
    if (stepFix.code === code) {
      break;
    }
    code = stepFix.code;
    fixesApplied.push(...stepFix.fixesApplied);
    inspection = await inspectPythonScenes(code);
  }

  return {
    code,
    fixesApplied: Array.from(new Set(fixesApplied)),
    inspection,
  };
}

export interface AstCrashWarning {
  kind: string;
  line: number;
  message: string;
  severity?: 'warning' | 'info';
}

export async function inspectPythonScenes(code: string): Promise<{
  validSyntax: boolean;
  syntaxError?: string;
  scenes: string[];
  undefinedNames?: string[];
  astWarnings?: AstCrashWarning[];
  playCount?: number;
}> {
  const pythonBin = getPythonBin();
  const helperDir = path.resolve(process.cwd(), 'manim_helpers');
  const astInspector = `
import ast, builtins, json, os, re, sys
sys.path.insert(0, ${JSON.stringify(helperDir)})
src = sys.stdin.read()
try:
    tree = ast.parse(src)
except SyntaxError as e:
    snippet = (e.text or "").strip()
    if len(snippet) > 64:
        snippet = snippet[:61] + "..."
    detail = f"Line {e.lineno}: {e.msg}" + (f" — {snippet}" if snippet else "")
    print(json.dumps({"validSyntax": False, "syntaxError": detail, "scenes": [], "undefinedNames": [], "astWarnings": [], "playCount": 0}))
    sys.exit(0)

scene_bases = {"Scene", "ThreeDScene", "MovingCameraScene", "ZoomedScene", "LinearTransformationScene", "VectorScene", "GraphScene", "VoiceoverScene", "LessonScene", "Slide", "ThreeDSlide", "MovingCameraSlide", "ZoomedSlide", "VectorSlide", "LinearTransformationSlide", "VoiceoverSlide", "LessonSlide"}
scenes = []
defined = set(dir(builtins))
has_manim_star = False
has_cdc_star = False
ast_warnings = []
tracker_vars = set()
always_redraw_vars = set()
play_count = 0

def collect_target_names(t, rhs=None):
    if isinstance(t, ast.Name):
        defined.add(t.id)
        if isinstance(rhs, ast.Call) and isinstance(rhs.func, ast.Name):
            if rhs.func.id == "ValueTracker":
                tracker_vars.add(t.id)
            elif rhs.func.id == "always_redraw":
                always_redraw_vars.add(t.id)
    elif isinstance(t, (ast.Tuple, ast.List)):
        for elt in t.elts:
            collect_target_names(elt)
    elif isinstance(t, ast.Starred):
        collect_target_names(t.value)

def expr_dump(n):
    try:
        return ast.dump(n)
    except Exception:
        return ""

for node in ast.walk(tree):
    if isinstance(node, ast.ClassDef):
        defined.add(node.name)
        base_names = set()
        for b in node.bases:
            if isinstance(b, ast.Name):
                base_names.add(b.id)
            elif isinstance(b, ast.Attribute):
                base_names.add(b.attr)
        if base_names & scene_bases or any(("Scene" in n or n.endswith("Slide")) for n in base_names):
            scenes.append(node.name)
    elif isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
        defined.add(node.name)
        for arg in node.args.posonlyargs + node.args.args + node.args.kwonlyargs:
            defined.add(arg.arg)
        if node.args.vararg:
            defined.add(node.args.vararg.arg)
        if node.args.kwarg:
            defined.add(node.args.kwarg.arg)
    elif isinstance(node, ast.Lambda):
        for arg in node.args.posonlyargs + node.args.args + node.args.kwonlyargs:
            defined.add(arg.arg)
        if node.args.vararg:
            defined.add(node.args.vararg.arg)
        if node.args.kwarg:
            defined.add(node.args.kwarg.arg)
    elif isinstance(node, ast.Import):
        for alias in node.names:
            defined.add(alias.asname or alias.name.split(".")[0])
    elif isinstance(node, ast.ImportFrom):
        if node.module == "manim" and any(a.name == "*" for a in node.names):
            has_manim_star = True
        if node.module in ("cdc_math_lib", "mm_engine") and any(a.name == "*" for a in node.names):
            has_cdc_star = True
        for alias in node.names:
            if alias.name != "*":
                defined.add(alias.asname or alias.name)
    elif isinstance(node, ast.Assign):
        for tgt in node.targets:
            collect_target_names(tgt, node.value)
    elif isinstance(node, ast.AnnAssign):
        collect_target_names(node.target, node.value)
    elif isinstance(node, ast.AugAssign):
        collect_target_names(node.target)
    elif isinstance(node, (ast.For, ast.AsyncFor)):
        collect_target_names(node.target)
    elif isinstance(node, ast.withitem):
        if node.optional_vars:
            collect_target_names(node.optional_vars)
    elif isinstance(node, ast.comprehension):
        collect_target_names(node.target)
    elif isinstance(node, ast.ExceptHandler) and node.name:
        defined.add(node.name)
    elif isinstance(node, ast.NamedExpr):
        collect_target_names(node.target, node.value)

# Second pass: pre-render crash pattern AST checks
deprecated_names = {"ShowCreation", "TexMobject", "TextMobject", "ApplyMethod"}
unicode_math_re = re.compile(r"[θ→°∠²³π∪∩∈∉⊂⊆∅×÷±≠≈≤≥∆Δ∞√]")

def walk_loops_and_calls(node, in_loop=False):
    global play_count
    next_in_loop = in_loop or isinstance(node, (ast.For, ast.AsyncFor, ast.While))
    if isinstance(node, ast.Call):
        ln = getattr(node, "lineno", 1)
        fn = node.func
        if isinstance(fn, ast.Name):
            fname = fn.id
            if fname in deprecated_names:
                ast_warnings.append({"kind": "deprecated_manimgl", "line": ln, "message": f"Deprecated ManimGL symbol '{fname}' on line {ln}."})
            elif fname == "Line" and len(node.args) >= 2 and expr_dump(node.args[0]) == expr_dump(node.args[1]):
                ast_warnings.append({"kind": "zero_length_geom", "line": ln, "message": f"Zero-length Line(p, p) detected on line {ln}."})
            elif fname in ("Arc", "Circle", "Angle"):
                for kw in node.keywords:
                    if kw.arg == "radius" and isinstance(kw.value, ast.Constant) and kw.value.value == 0:
                        ast_warnings.append({"kind": "zero_length_geom", "line": ln, "message": f"Zero-radius {fname}(radius=0) on line {ln}."})
            elif fname == "VGroup":
                for arg in node.args:
                    if isinstance(arg, ast.Name) and arg.id in tracker_vars:
                        ast_warnings.append({"kind": "valuetracker_in_vgroup", "line": ln, "message": f"ValueTracker '{arg.id}' placed inside VGroup on line {ln}."})
            elif fname in ("Transform", "ReplacementTransform"):
                for arg in node.args[:2]:
                    if isinstance(arg, ast.Call) and isinstance(arg.func, ast.Name):
                        if arg.func.id == "VGroup" and len(arg.args) == 0:
                            ast_warnings.append({"kind": "empty_transform", "line": ln, "message": f"Empty VGroup() passed into {fname} on line {ln}."})
                        elif arg.func.id == "Text" and len(arg.args) >= 1 and isinstance(arg.args[0], ast.Constant) and arg.args[0].value == "":
                            ast_warnings.append({"kind": "empty_transform", "line": ln, "message": f"Empty Text('') passed into {fname} on line {ln}."})
            elif fname in ("MathTex", "Tex"):
                for arg in node.args:
                    if isinstance(arg, ast.Constant) and isinstance(arg.value, str) and unicode_math_re.search(arg.value):
                        ast_warnings.append({"kind": "unicode_in_mathtex", "line": ln, "message": f"Unicode math symbol inside {fname} on line {ln}; use ASCII LaTeX."})
            elif fname == "Text" and len(node.args) >= 1 and isinstance(node.args[0], ast.Constant) and isinstance(node.args[0].value, str):
                if len(node.args[0].value) > 40:
                    ast_warnings.append({"kind": "wide_text", "line": ln, "message": f"Text literal exceeds 40 chars on line {ln}; auto-clamping at render."})
        elif isinstance(fn, ast.Attribute):
            if fn.attr == "get_graph":
                ast_warnings.append({"kind": "deprecated_manimgl", "line": ln, "message": f"Deprecated .get_graph() on line {ln}; use .plot()."})
            elif isinstance(fn.value, ast.Name) and fn.value.id == "self" and fn.attr == "play":
                play_count += 1
                if in_loop:
                    ast_warnings.append({"kind": "loop_play", "line": ln, "message": f"self.play() called inside a loop on line {ln}; prefer VGroup or ValueTracker."})
                has_tracker_anim = False
                has_bad_redraw_op = False
                for a in node.args:
                    dump_str = expr_dump(a)
                    if ".animate" in dump_str or "animate" in dump_str:
                        for tv in tracker_vars:
                            if f"id='{tv}'" in dump_str:
                                has_tracker_anim = True
                    if isinstance(a, ast.Call) and isinstance(a.func, ast.Name) and a.func.id in ("Transform", "ReplacementTransform", "FadeOut", "Indicate"):
                        for sub_a in a.args[:2]:
                            if isinstance(sub_a, ast.Name) and sub_a.id in always_redraw_vars:
                                has_bad_redraw_op = True
                if has_tracker_anim and has_bad_redraw_op:
                    ast_warnings.append({"kind": "always_redraw_conflict", "line": ln, "message": f"Animating ValueTracker alongside Transform/FadeOut/Indicate on always_redraw mobject on line {ln}."})
    for child in ast.iter_child_nodes(node):
        walk_loops_and_calls(child, next_in_loop)

walk_loops_and_calls(tree, False)
if play_count > 40:
    ast_warnings.append({
        "kind": "high_play_count",
        "line": 1,
        "severity": "info",
        "message": f"Detailed animation ({play_count} animation steps): renders normally, though full HD/4K export takes slightly longer. Fast Preview speeds this up.",
    })

if has_manim_star:
    try:
        import manim
        defined.update(dir(manim))
    except Exception:
        pass
if has_cdc_star:
    try:
        import cdc_math_lib
        defined.update(dir(cdc_math_lib))
    except Exception:
        pass

undefined = []
if has_manim_star:
    seen = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Name) and isinstance(node.ctx, ast.Load):
            if node.id not in defined and node.id not in seen:
                seen.add(node.id)
                undefined.append(node.id)

print(json.dumps({"validSyntax": True, "scenes": scenes, "undefinedNames": undefined, "astWarnings": ast_warnings[:25], "playCount": play_count}))
`;

  const normalizedCode = normalizeUserPythonCode(code);
  const inspectableCode = rewriteManimVoiceoverImports(normalizedCode);
  const pythonExists = await fs.access(pythonBin).then(() => true).catch(() => false);
  if (!pythonExists) {
    // Fallback to system python3 for pure AST syntax inspection while Manim installs
    const fallbackPy = 'python3';
    return new Promise((resolve) => {
      const child = spawn(fallbackPy, ['-c', `
import ast, json, sys
src = sys.stdin.read()
try:
    tree = ast.parse(src)
except SyntaxError as e:
    snippet = (e.text or "").strip()
    if len(snippet) > 64:
        snippet = snippet[:61] + "..."
    detail = f"Line {e.lineno}: {e.msg}" + (f" — {snippet}" if snippet else "")
    print(json.dumps({"validSyntax": False, "syntaxError": detail, "scenes": [], "undefinedNames": []}))
    sys.exit(0)
scene_bases = {"Scene", "ThreeDScene", "MovingCameraScene", "ZoomedScene", "LinearTransformationScene", "VectorScene", "GraphScene", "VoiceoverScene", "LessonScene"}
scenes = []
for node in ast.walk(tree):
    if isinstance(node, ast.ClassDef):
        base_names = {b.id if isinstance(b, ast.Name) else b.attr for b in node.bases if isinstance(b, (ast.Name, ast.Attribute))}
        if base_names & scene_bases or any("Scene" in n for n in base_names):
            scenes.append(node.name)
print(json.dumps({"validSyntax": True, "scenes": scenes, "undefinedNames": []}))
`], {
        env: { PATH: '/usr/local/bin:/usr/bin:/bin', LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8', PYTHONIOENCODING: 'utf-8' },
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      let out = '';
      child.stdout.on('data', (d) => { out += d.toString(); });
      child.on('close', () => {
        try { resolve(JSON.parse(out.trim())); } catch { resolve({ validSyntax: true, scenes: [], undefinedNames: [] }); }
      });
      child.on('error', () => {
        // If minimal container has no system python3 yet, extract Scene classes via regex while Manim installs
        const scenes: string[] = [];
        const clsRegex = /^\s*class\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(\s*([^)]*Scene[^)]*)\s*\)/gm;
        let match: RegExpExecArray | null;
        while ((match = clsRegex.exec(normalizedCode)) !== null) {
          scenes.push(match[1]);
        }
        resolve({ validSyntax: true, scenes, undefinedNames: [] });
      });
      child.stdin.write(inspectableCode);
      child.stdin.end();
    });
  }

  return new Promise((resolve) => {
    const child = spawn(pythonBin, ['-c', astInspector], {
      env: { PATH: RUNTIME_PATH, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8', PYTHONIOENCODING: 'utf-8' },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d.toString(); });
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    child.on('close', () => {
      try {
        const parsed = JSON.parse(stdout.trim());
        resolve(parsed);
      } catch {
        resolve({
          validSyntax: false,
          syntaxError: stderr.trim() || 'Could not parse Python script.',
          scenes: [],
          undefinedNames: [],
        });
      }
    });
    child.on('error', () => {
      resolve({
        validSyntax: true,
        scenes: [],
        undefinedNames: [],
      });
    });
    child.stdin.write(inspectableCode);
    child.stdin.end();
  });
}

const parsePositiveIntEnv = (val: string | undefined): number | undefined => {
  if (!val) return undefined;
  const n = Number.parseInt(val, 10);
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

let runtimeReliabilityConfig: RenderReliabilityConfig = normalizeRenderReliabilityConfig({
  RENDER_TIMEOUT_SEC: parsePositiveIntEnv(process.env.RENDER_TIMEOUT_SEC),
  MAX_PARALLEL_RENDERS: parsePositiveIntEnv(
    process.env.MAX_PARALLEL_RENDERS || process.env.MATHMOTION_MAX_CONCURRENT_RENDERS
  ),
  STALL_SECONDS: parsePositiveIntEnv(process.env.STALL_SECONDS),
  CHAPTER_TARGET_SECONDS: parsePositiveIntEnv(process.env.CHAPTER_TARGET_SECONDS),
  DEFAULT_QUALITY: (process.env.DEFAULT_QUALITY as RenderQualityPreset | undefined) || DEFAULT_QUALITY,
  MATH_FONT_PREFERENCE: process.env.MATH_FONT_PREFERENCE ?? DEFAULT_MATH_FONT_PREFERENCE,
});

export function getRenderReliabilityConfig(): RenderReliabilityConfig {
  return { ...runtimeReliabilityConfig };
}

export function updateRenderReliabilityConfig(
  patch: Partial<RenderReliabilityConfig>
): RenderReliabilityConfig {
  runtimeReliabilityConfig = normalizeRenderReliabilityConfig({
    ...runtimeReliabilityConfig,
    ...patch,
  });
  cachedDoctorReport = null;
  notifyQueuePositions();
  return getRenderReliabilityConfig();
}

let cachedEnvResult: {
  expiresAt: number;
  value: {
    available: boolean;
    installing?: boolean;
    manimVersion?: string;
    latexAvailable?: boolean;
    details?: string;
    mode: 'local' | 'remote';
  };
} | null = null;

export async function checkManimEnvironment(): Promise<{
  available: boolean;
  installing?: boolean;
  manimVersion?: string;
  latexAvailable?: boolean;
  details?: string;
  mode: 'local' | 'remote';
}> {
  if (process.env.MANIM_RENDERER_URL) {
    return { available: true, mode: 'remote' };
  }
  if (!installInProgress && cachedEnvResult && Date.now() < cachedEnvResult.expiresAt) {
    return cachedEnvResult.value;
  }
  try {
    const { stdout } = await execFileAsync(getManimBin(), ['--version'], {
      timeout: 8000,
      env: { PATH: RUNTIME_PATH },
    });
    let latexAvailable = false;
    try {
      await execFileAsync('pdflatex', ['--version'], { timeout: 5000, env: { PATH: RUNTIME_PATH } });
      latexAvailable = true;
    } catch {
      latexAvailable = false;
    }
    const result = {
      available: true,
      installing: false,
      manimVersion: stdout.trim(),
      latexAvailable,
      mode: 'local' as const,
    };
    cachedEnvResult = { expiresAt: Date.now() + 25_000, value: result };
    return result;
  } catch {
    cachedEnvResult = null;
    if (installInProgress) {
      return {
        available: false,
        installing: true,
        details:
          installStageMessage ||
          'Preparing the Manim animation engine on the server (~30–60 seconds on a fresh start). No action needed—this disappears automatically once ready.',
        mode: 'local',
      };
    }
    // Trigger background self-heal installation automatically if missing
    void ensureManimInstalled();
    return {
      available: false,
      installing: !lastInstallError,
      details: lastInstallError
        ? `Manim setup failed: ${lastInstallError}`
        : installStageMessage ||
          'Preparing the Manim animation engine on the server (~30–60 seconds on a fresh start). No action needed—this disappears automatically once ready.',
      mode: 'local',
    };
  }
}

let cachedDoctorReport: RenderDoctorReport | null = null;

function buildDoctorCheckItems(report: Omit<RenderDoctorReport, 'checks'>): RenderDoctorCheckItem[] {
  const cfg = getRenderReliabilityConfig();
  const prefFont = (cfg.MATH_FONT_PREFERENCE || 'Latin Modern Roman').trim();
  const items: RenderDoctorCheckItem[] = [];

  items.push({
    id: 'manim',
    label: 'Manim Community Engine',
    status: report.manimVersion ? 'green' : 'red',
    value: report.manimVersion
      ? `v${report.manimVersion} (Python ${report.pythonVersion || 'unknown'})`
      : 'Manim binary not detected',
    fixHint: report.manimVersion ? undefined : 'Ensure /opt/manim-env/bin/manim or MANIM_RENDERER_URL is configured.',
  });

  items.push({
    id: 'ffmpeg',
    label: 'FFmpeg Video & Audio Joiner',
    status: report.ffmpegPresent ? 'green' : 'red',
    value: report.ffmpegPresent ? 'Installed and ready' : 'ffmpeg not found in PATH',
    fixHint: report.ffmpegPresent ? undefined : 'Install ffmpeg so voiceover sync and chapter concatenation can run.',
  });

  items.push({
    id: 'latex',
    label: 'LaTeX Math Compiler (pdflatex)',
    status: report.latexPresent ? 'green' : 'amber',
    value: report.latexPresent ? 'Installed (MathTex supported)' : 'Not installed (Studio Text mode recommended)',
    fixHint: report.latexPresent
      ? undefined
      : 'Use Studio-style Text/cached_text lessons or install texlive-latex-base for raw MathTex.',
  });

  if (report.installedFonts.length === 0) {
    items.push({
      id: 'fonts',
      label: 'Maths Font Probe (manimpango)',
      status: 'amber',
      value: 'Could not query Pango fonts (falling back to default font)',
      fixHint: 'Install fontconfig / fonts-dejavu-core for crisp serif equations.',
    });
  } else if (report.preferredFontMissing) {
    items.push({
      id: 'fonts',
      label: 'Maths Font Selection',
      status: 'amber',
      value: `${prefFont} missing — using ${report.chosenMathFont || 'Manim default'} (${report.installedFonts.length} fonts installed)`,
      fixHint: `Runtime probe automatically picks "${report.chosenMathFont || 'default'}" so zero Pango warnings occur.`,
    });
  } else {
    items.push({
      id: 'fonts',
      label: 'Maths Font Selection',
      status: 'green',
      value: `${report.chosenMathFont || 'Default'} (${report.installedFonts.length} fonts installed)`,
    });
  }

  const quickSps = report.benchmark.secondsPerVideoSecond.quick;
  items.push({
    id: 'benchmark',
    label: 'Speed Benchmark (100 Text + 1s @ 12fps)',
    status: quickSps <= 1.2 ? 'green' : 'amber',
    value: `100 Text in ${report.benchmark.text100Sec.toFixed(2)}s · 1s@12fps in ${report.benchmark.anim12Fps1Sec.toFixed(2)}s · Quick ~${quickSps.toFixed(2)}s/s`,
    fixHint:
      quickSps > 1.2
        ? 'CPU is modest — keep default Quick check quality and allow automatic chapter splitting for long lessons.'
        : undefined,
  });

  items.push({
    id: 'limits',
    label: 'Job Time Limit & Parallel Slots',
    status: 'green',
    value: `${report.renderTimeoutSec}s max per job · ${report.maxParallelRenders} parallel render${report.maxParallelRenders === 1 ? '' : 's'}`,
  });

  items.push({
    id: 'voice',
    label: 'Voiceover Service',
    status: report.voiceServiceStatus.available ? 'green' : 'amber',
    value: report.voiceServiceStatus.detail,
    fixHint: report.voiceServiceStatus.available
      ? undefined
      : 'Switch Voice Engine in Settings or render in Quick check mode without audio.',
  });

  return items;
}

export async function runRenderDoctor(options?: {
  force?: boolean;
  voiceStatus?: { configuredEngine: string; available: boolean; detail: string };
}): Promise<RenderDoctorReport> {
  const cfg = getRenderReliabilityConfig();
  if (!options?.force && cachedDoctorReport) {
    if (options?.voiceStatus) {
      const updatedBase = {
        ...cachedDoctorReport,
        renderTimeoutSec: cfg.RENDER_TIMEOUT_SEC,
        maxParallelRenders: cfg.MAX_PARALLEL_RENDERS,
        voiceServiceStatus: options.voiceStatus,
      };
      return {
        ...updatedBase,
        checks: buildDoctorCheckItems(updatedBase),
      };
    }
    return cachedDoctorReport;
  }

  const defaultVoiceStatus = options?.voiceStatus || {
    configuredEngine: 'auto',
    available: true,
    detail: 'Edge Neural & Gemini TTS fallback configured',
  };

  if (process.env.MANIM_RENDERER_URL) {
    const baseUrl = process.env.MANIM_RENDERER_URL.replace(/\/$/, '');
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 32000);
    try {
      const qs = new URLSearchParams();
      if (options?.force) qs.set('refresh', '1');
      if (cfg.MATH_FONT_PREFERENCE) qs.set('preferred_font', cfg.MATH_FONT_PREFERENCE);
      const resp = await fetch(`${baseUrl}/doctor?${qs.toString()}`, { signal: ctrl.signal });
      if (resp.ok) {
        const data = (await resp.json()) as Partial<RenderDoctorReport>;
        const base: Omit<RenderDoctorReport, 'checks'> = {
          checkedAt: Date.now(),
          mode: 'remote',
          manimVersion: data.manimVersion ?? null,
          pythonVersion: data.pythonVersion ?? null,
          ffmpegPresent: Boolean(data.ffmpegPresent),
          latexPresent: Boolean(data.latexPresent),
          installedFonts: Array.isArray(data.installedFonts) ? data.installedFonts : [],
          chosenMathFont: String(data.chosenMathFont || ''),
          preferredFontMissing: Boolean(data.preferredFontMissing),
          benchmark: data.benchmark || {
            text100Sec: 0.25,
            anim12Fps1Sec: 2.0,
            secondsPerVideoSecond: { quick: 0.25, preview: 0.55, final: 1.4 },
          },
          renderTimeoutSec: Number(data.renderTimeoutSec || cfg.RENDER_TIMEOUT_SEC),
          maxParallelRenders: cfg.MAX_PARALLEL_RENDERS,
          voiceServiceStatus: defaultVoiceStatus,
        };
        const full: RenderDoctorReport = { ...base, checks: buildDoctorCheckItems(base) };
        cachedDoctorReport = full;
        return full;
      }
    } catch {
      // Fall through to local/safe report
    } finally {
      clearTimeout(timer);
    }
  }

  // Local diagnostic + 1-second 12fps test scene benchmark
  const doctorDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mm-doctor-'));
  try {
    await fs.mkdir(path.join(doctorDir, '.mpl'), { recursive: true });
    const helperSrc = path.resolve(process.cwd(), 'manim_helpers', 'cdc_math_lib.py');
    try {
      await fs.copyFile(helperSrc, path.join(doctorDir, 'cdc_math_lib.py'));
    } catch {
      // Optional
    }

    const prefFont = (cfg.MATH_FONT_PREFERENCE || 'Latin Modern Roman').trim();
    const probePy = `
import json, platform, shutil, subprocess, sys, tempfile, time
from pathlib import Path

manim_ver = None
try:
    import manim as _m
    manim_ver = getattr(_m, "__version__", None)
except Exception:
    pass

fonts = []
chosen_font = ""
text_100_sec = 0.25
pref = ${JSON.stringify(prefFont)}
try:
    import manimpango
    fonts = sorted(set(manimpango.list_fonts()))
    have = set(fonts)
    for cand in [${JSON.stringify(cfg.MATH_FONT_PREFERENCE.trim())}, "Latin Modern Roman", "STIX Two Text", "Liberation Serif", "Noto Serif", "DejaVu Serif", "Serif"]:
        if cand and cand in have:
            chosen_font = cand
            break
    t0 = time.perf_counter()
    from manim import Text
    _kw = {"font_size": 28}
    if chosen_font:
        _kw["font"] = chosen_font
    for _ in range(100):
        Text("x^2 + 3x + 2 = 0", **_kw)
    text_100_sec = round(max(0.01, time.perf_counter() - t0), 3)
except Exception:
    pass

anim_1s_sec = 2.0
scene_file = Path(${JSON.stringify(doctorDir)}) / "doctor_scene.py"
font_arg = f", font={chosen_font!r}" if chosen_font else ""
scene_file.write_text(
    f"""from manim import *
class _MMDoctorScene(Scene):
    def construct(self):
        t = Text("x^2"{font_arg}, font_size=32)
        c = Circle(radius=0.8)
        self.play(Create(c), Write(t), run_time=0.6)
        self.wait(0.4)
""",
    encoding="utf-8",
)
try:
    t_anim0 = time.perf_counter()
    proc = subprocess.run(
        [
            ${JSON.stringify(getManimBin())},
            "render",
            "--format=mp4",
            "--progress_bar",
            "none",
            "-v",
            "WARNING",
            "--fps",
            "12",
            "-r",
            "426,240",
            "--disable_caching",
            "--media_dir",
            str(Path(${JSON.stringify(doctorDir)}) / "media"),
            str(scene_file),
            "_MMDoctorScene",
        ],
        cwd=${JSON.stringify(doctorDir)},
        capture_output=True,
        text=True,
        timeout=30,
    )
    if proc.returncode == 0:
        anim_1s_sec = round(max(0.1, time.perf_counter() - t_anim0), 3)
except Exception:
    pass

quick_sps = round(max(0.18, min(2.0, text_100_sec * 0.25 + max(0.2, anim_1s_sec - 0.8) * 0.14)), 2)
preview_sps = round(max(0.35, min(3.5, quick_sps * 1.8)), 2)
final_sps = round(max(0.85, min(7.5, quick_sps * 4.0)), 2)

print(json.dumps({
    "manimVersion": manim_ver,
    "pythonVersion": platform.python_version(),
    "ffmpegPresent": bool(shutil.which("ffmpeg")),
    "latexPresent": bool(shutil.which("pdflatex")),
    "installedFonts": fonts,
    "chosenMathFont": chosen_font,
    "preferredFontMissing": bool(pref and pref not in set(fonts)),
    "benchmark": {
        "text100Sec": text_100_sec,
        "anim12Fps1Sec": anim_1s_sec,
        "secondsPerVideoSecond": {
            "quick": quick_sps,
            "preview": preview_sps,
            "final": final_sps,
        },
    },
}))
`.trim();

    let parsed: Record<string, any> | null = null;
    try {
      const { stdout } = await execFileAsync(getPythonBin(), ['-c', probePy], {
        timeout: 40000,
        env: buildSanitizedEnv(doctorDir),
        maxBuffer: 4 * 1024 * 1024,
      });
      const lastLine = stdout.trim().split(/\r?\n/).pop() || '';
      parsed = JSON.parse(lastLine) as Record<string, any>;
    } catch {
      parsed = null;
    }

    const base: Omit<RenderDoctorReport, 'checks'> = {
      checkedAt: Date.now(),
      mode: 'local',
      manimVersion: parsed?.manimVersion ?? null,
      pythonVersion: parsed?.pythonVersion ?? null,
      ffmpegPresent: Boolean(parsed?.ffmpegPresent),
      latexPresent: Boolean(parsed?.latexPresent),
      installedFonts: Array.isArray(parsed?.installedFonts) ? parsed.installedFonts : [],
      chosenMathFont: String(parsed?.chosenMathFont || ''),
      preferredFontMissing:
        typeof parsed?.preferredFontMissing === 'boolean' ? parsed.preferredFontMissing : true,
      benchmark: parsed?.benchmark || {
        text100Sec: 0.25,
        anim12Fps1Sec: 2.0,
        secondsPerVideoSecond: { quick: 0.25, preview: 0.55, final: 1.4 },
      },
      renderTimeoutSec: cfg.RENDER_TIMEOUT_SEC,
      maxParallelRenders: cfg.MAX_PARALLEL_RENDERS,
      voiceServiceStatus: defaultVoiceStatus,
    };
    const full: RenderDoctorReport = { ...base, checks: buildDoctorCheckItems(base) };
    cachedDoctorReport = full;
    return full;
  } finally {
    await fs.rm(doctorDir, { recursive: true, force: true }).catch(() => {});
  }
}

export interface ManimSegmentSpec {
  index: number;
  label: string;
  lineStart: number;
  lineEnd: number;
  estimatedDurationSec: number;
  visualDurationSec?: number;
  usesTrackerDuration?: boolean;
  codeExcerpt: string;
}

export interface ManimSegmentPacingTarget {
  index: number;
  lineStart: number;
  lineEnd: number;
  slowFactor: number;
  targetAudioDurSec: number;
}

export interface ManimRenderedSegment {
  index: number;
  startSec: number;
  endSec: number;
}

export type VideoResolution = '360p' | '480p' | '720p' | '1080p' | '1440p' | '4k';

export function normalizeVideoResolution(
  raw: unknown,
  fallback: VideoResolution = '480p'
): VideoResolution {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (s === '360p' || s === '480p' || s === '720p' || s === '1080p' || s === '1440p' || s === '4k') {
    return s;
  }
  return fallback;
}

export function getResolutionSpec(
  resolution: VideoResolution,
  orientation: '16:9' | '9:16',
  targetFps?: number
): { width: number; height: number; fps: number; resArg: string; timeoutMultiplier: number } {
  const table: Record<VideoResolution, { w: number; h: number; fps: number; timeoutMultiplier: number }> = {
    '360p': { w: 640, h: 360, fps: 15, timeoutMultiplier: 0.85 },
    '480p': { w: 854, h: 480, fps: 24, timeoutMultiplier: 1.0 },
    '720p': { w: 1280, h: 720, fps: 30, timeoutMultiplier: 1.2 },
    '1080p': { w: 1920, h: 1080, fps: 30, timeoutMultiplier: 1.8 },
    '1440p': { w: 2560, h: 1440, fps: 30, timeoutMultiplier: 2.6 },
    '4k': { w: 3840, h: 2160, fps: 30, timeoutMultiplier: 3.6 },
  };
  const base = table[resolution] || table['480p'];
  const requestedFps = normalizeRenderFps(targetFps);
  const fps = requestedFps ?? base.fps;
  const timeoutScale = fps > base.fps ? Math.min(2.2, 0.4 + 0.6 * (fps / base.fps)) : 1.0;
  const width = orientation === '9:16' ? base.h : base.w;
  const height = orientation === '9:16' ? base.w : base.h;
  return {
    width,
    height,
    fps,
    resArg: `${width},${height}`,
    timeoutMultiplier: Number((base.timeoutMultiplier * timeoutScale).toFixed(2)),
  };
}

export interface RenderOptions {
  externalJobId?: string;
  code: string;
  sceneName: string;
  resolution: VideoResolution;
  fps?: number;
  orientation: '16:9' | '9:16';
  fastPreview?: boolean;
  includeBrandingOutro?: boolean;
  separateOutro?: boolean;
  backgroundColor?: 'dark' | 'white';
  colorPalette?: PdfPaletteId;
  textScale?: number;
  objectScale?: number;
  targetDurationSec?: number;
  totalBlocks?: number;
  timeoutSec?: number;
  stallSeconds?: number;
  segmentTimingTargets?: ManimSegmentPacingTarget[];
  voiceoverDurationsByText?: Record<string, number>;
  voiceoverSegmentDurations?: number[];
  voiceoverTimingBlocks?: Record<string, { sentences: Array<{ k: number; dur: number; startSec?: number; text?: string }> }>;
  watermark?: Partial<WatermarkSettings>;
  watermarkPhaseSec?: number;
  onLog?: (line: string) => void;
  onQueueState?: (state: 'queued' | 'running', position?: number) => void;
  onProgress?: (current: number, total: number) => void;
  onSyncBlock?: (event: { block: number; rawLine: string }) => void;
  onStall?: (elapsedSec: number) => void;
}

export interface ManimSceneMark {
  k: number;
  timeSec: number;
  label: string;
  blockIndex?: number;
  sentenceIndex?: number;
  sentenceStart?: number;
  sentenceDur?: number;
}

export interface RenderResult {
  success: boolean;
  cancelled?: boolean;
  jobId: string;
  videoUrl?: string;
  mp4Path?: string;
  outroMp4Path?: string;
  durationSec?: number;
  mainDurationSec?: number;
  outroDurationSec?: number;
  segmentTimeline?: ManimRenderedSegment[];
  sceneMarks?: ManimSceneMark[];
  slideEvents?: SlideEventRecord[];
  logs: string;
  detailedLogs?: string;
  error?: string;
}

function detectBackgroundColorFromCode(
  code: string,
  explicit?: 'dark' | 'white',
  colorPalette?: PdfPaletteId
): 'dark' | 'white' {
  if (colorPalette) return getPaletteMode(normalizePaletteId(colorPalette));
  if (explicit) return explicit;
  if (/background_color\s*=\s*(BLACK|DARK_BLUE|DARK_GREY|"#0F172A"|'#0F172A'|"#1C2536"|'#1C2536'|"#121212"|'#121212'|"#0D1F22"|'#0D1F22'|"#000000"|'#000000'|"#000"|'#000')/i.test(code)) {
    return 'dark';
  }
  if (/background_color\s*=\s*(WHITE|"#FFFFFF"|'#FFFFFF'|"#F8F4E8"|'#F8F4E8'|"#F4F7FA"|'#F4F7FA'|"#FAF6F0"|'#FAF6F0'|"#fff"|'#fff')/i.test(code)) {
    return 'white';
  }
  return 'white';
}

export async function analyzeManimSegments(
  code: string,
  sceneName: string,
  maxSegments = 8
): Promise<ManimSegmentSpec[]> {
  const normalizedCode = normalizeUserPythonCode(code);
  const lines = normalizedCode.split('\n');
  const pythonBin = fsSync.existsSync(getPythonBin()) ? getPythonBin() : 'python3';
  const clampedMaxSegs = Math.max(1, Math.min(16, Math.round(maxSegments)));

  const pyAnalyzer = `
import ast, json, re, sys

src = sys.stdin.read()
target_scene = sys.argv[1] if len(sys.argv) > 1 else ""
max_segs = int(sys.argv[2]) if len(sys.argv) > 2 else 8
lines = src.splitlines()

try:
    tree = ast.parse(src)
except Exception:
    print("[]")
    sys.exit(0)

scene_bases = {"Scene", "ThreeDScene", "MovingCameraScene", "ZoomedScene", "LinearTransformationScene", "VectorScene", "GraphScene", "VoiceoverScene", "LessonScene"}
cls_node = None
for node in ast.walk(tree):
    if isinstance(node, ast.ClassDef):
        if target_scene and node.name == target_scene:
            cls_node = node
            break
        base_names = {b.id if isinstance(b, ast.Name) else b.attr for b in node.bases if isinstance(b, (ast.Name, ast.Attribute))}
        if cls_node is None and (base_names & scene_bases or any("Scene" in n for n in base_names)):
            cls_node = node

if cls_node is None:
    print("[]")
    sys.exit(0)

methods = {}
for item in cls_node.body:
    if isinstance(item, ast.FunctionDef):
        methods[item.name] = item

LESSON_STAGES = ["question", "given_find", "concept", "steps", "verify", "summary"]
construct = methods.get("construct")
stage_methods = [(st, methods[st]) for st in LESSON_STAGES if st in methods and methods[st].body]
if (construct is None or not construct.body) and not stage_methods:
    print("[]")
    sys.exit(0)

NARR_COMMENT_RE = re.compile(r"^\\s*#\\s*(?:Narration|Voice\\s*-?\\s*over|VO|Spoken|Audio|Script|Say)\\b(?:\\s*\\([^)]*\\))?(?:\\s*\\d+)?\\s*:\\s*(.+)$", re.I)

def num_val(node):
    if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)):
        return float(node.value)
    return None

def str_val(node):
    if isinstance(node, ast.Constant) and isinstance(node.value, str):
        return node.value
    if isinstance(node, ast.JoinedStr):
        parts = [v.value for v in node.values if isinstance(v, ast.Constant) and isinstance(v.value, str)]
        return " ".join(parts)
    return ""

def call_name(call_node):
    fn = call_node.func
    if isinstance(fn, ast.Attribute) and isinstance(fn.value, ast.Name) and fn.value.id == "self":
        return fn.attr
    return None

def is_voiceover_with(stmt):
    if isinstance(stmt, ast.If):
        for inner in stmt.body:
            ok, txt = is_voiceover_with(inner)
            if ok:
                return (True, txt)
        return (False, "")
    if not isinstance(stmt, ast.With):
        return (False, "")
    for item in stmt.items:
        ctx = item.context_expr
        if isinstance(ctx, ast.Call):
            cn = call_name(ctx)
            fn_id = ctx.func.id if isinstance(ctx.func, ast.Name) else ""
            if cn in ("voiceover", "narrate", "speak") or fn_id == "voiceover":
                txt = ""
                if ctx.args:
                    txt = str_val(ctx.args[0])
                if not txt:
                    for kw in ctx.keywords:
                        if kw.arg in ("text", "subcaption"):
                            txt = str_val(kw.value)
                            if txt:
                                break
                return (True, txt)
    return (False, "")

def is_narrate_call(stmt):
    if isinstance(stmt, ast.Expr) and isinstance(stmt.value, ast.Call):
        cn = call_name(stmt.value)
        fn_id = stmt.value.func.id if isinstance(stmt.value.func, ast.Name) else ""
        if cn in ("narrate", "speak", "add_voiceover_text", "add_voiceover") or fn_id in ("narrate", "speak"):
            txt = str_val(stmt.value.args[0]) if stmt.value.args else ""
            if not txt:
                for kw in stmt.value.keywords:
                    if kw.arg == "text":
                        txt = str_val(kw.value)
            return bool(txt.strip())
    return False

def has_narration_comment_above(ls, prev_end):
    cur = ls - 2  # 0-based index of line above ls
    limit = max(0, prev_end)
    while cur >= limit:
        raw = lines[cur]
        st = raw.strip()
        if not st:
            cur -= 1
            continue
        if st.startswith("#"):
            if NARR_COMMENT_RE.match(raw):
                return True
            cur -= 1
            continue
        break
    return False

def est_vo_fallback(vo_txt):
    clean = re.sub(r"\\s+", " ", str(vo_txt or "")).strip()
    if not clean:
        return 0.0
    words = len(clean.split())
    deva_units = len(re.findall(r"[\\u0904-\\u0939\\u0958-\\u0961]", clean))
    latin_words = len(re.findall(r"[A-Za-z0-9]+", clean))
    return max(2.2, round(max(words / 2.05, deva_units / 8.5, latin_words / 2.2), 2))

def est_node(node, depth=0):
    if depth > 4:
        return (0.0, 0.0, False, [], False)
    if isinstance(node, ast.Attribute) and node.attr in ("duration", "get_remaining_duration"):
        return (0.0, 0.0, False, [], True)
    dur = 0.0
    vis_dur = 0.0
    has_anim = False
    called = []
    uses_tr = False
    is_vo, vo_txt = is_voiceover_with(node)
    if is_vo:
        sub_dur = 0.0
        sub_vis = 0.0
        sub_anim = False
        sub_called = []
        sub_tr = False
        for s in node.body:
            sd, sv, sa, sc, st = est_node(s, depth + 1)
            sub_dur += sd
            sub_vis += sv
            sub_anim = sub_anim or sa
            sub_tr = sub_tr or st
            for x in sc:
                if x not in sub_called:
                    sub_called.append(x)
        vo_est = est_vo_fallback(vo_txt)
        return (max(sub_dur, vo_est), sub_vis, sub_anim or bool(vo_est > 0), sub_called, sub_tr)

    if isinstance(node, ast.Expr) and isinstance(node.value, ast.Call):
        cname = call_name(node.value)
        if cname == "play":
            has_anim = True
            rt = None
            for kw in node.value.keywords:
                if kw.arg == "run_time":
                    rt = num_val(kw.value)
            d_val = rt if (rt is not None and rt > 0) else 1.0
            for ch in ast.walk(node.value):
                if isinstance(ch, ast.Attribute) and ch.attr in ("duration", "get_remaining_duration"):
                    uses_tr = True
                    break
            return (d_val, d_val, True, [], uses_tr)
        elif cname == "wait":
            has_anim = True
            wd = num_val(node.value.args[0]) if node.value.args else 1.0
            d_val = wd if (wd is not None and wd > 0) else 1.0
            for ch in ast.walk(node.value):
                if isinstance(ch, ast.Attribute) and ch.attr in ("duration", "get_remaining_duration"):
                    uses_tr = True
                    break
            return (d_val, d_val, True, [], uses_tr)
        elif cname and cname in methods and cname != "construct":
            m_node = methods[cname]
            sub_dur = 0.0
            sub_vis = 0.0
            sub_anim = False
            sub_tr = False
            for s in m_node.body:
                sd, sv, sa, sc, st = est_node(s, depth + 1)
                sub_dur += sd
                sub_vis += sv
                sub_anim = sub_anim or sa
                sub_tr = sub_tr or st
                for x in sc:
                    if x not in called:
                        called.append(x)
            if sub_anim and cname not in called:
                called.append(cname)
            return (sub_dur, sub_vis, sub_anim, called, sub_tr)

    if isinstance(node, ast.For):
        repeat = 3.0
        if isinstance(node.iter, ast.Call) and isinstance(node.iter.func, ast.Name) and node.iter.func.id == "range":
            r_args = [num_val(a) for a in node.iter.args]
            if len(r_args) == 1 and r_args[0] is not None:
                repeat = max(1.0, min(12.0, r_args[0]))
            elif len(r_args) >= 2 and r_args[0] is not None and r_args[1] is not None:
                repeat = max(1.0, min(12.0, r_args[1] - r_args[0]))
        body_dur = 0.0
        body_vis = 0.0
        for s in node.body:
            sd, sv, sa, sc, st = est_node(s, depth + 1)
            body_dur += sd
            body_vis += sv
            has_anim = has_anim or sa
            uses_tr = uses_tr or st
            for x in sc:
                if x not in called:
                    called.append(x)
        return (body_dur * repeat, body_vis * repeat, has_anim, called, uses_tr)

    for child in ast.iter_child_nodes(node):
        if isinstance(child, (ast.stmt, ast.expr)):
            sd, sv, sa, sc, st = est_node(child, depth + 1)
            dur += sd
            vis_dur += sv
            has_anim = has_anim or sa
            uses_tr = uses_tr or st
            for x in sc:
                if x not in called:
                    called.append(x)
    return (dur, vis_dur, has_anim, called, uses_tr)

stmt_infos = []
if construct is not None and construct.body:
    prev_stmt_end = getattr(construct, "lineno", 1)
    for stmt in construct.body:
        dur, vis_dur, has_anim, called, uses_tr = est_node(stmt, 0)
        ls = getattr(stmt, "lineno", 1)
        le = getattr(stmt, "end_lineno", ls) or ls
        is_vo_w, _ = is_voiceover_with(stmt)
        is_vo_c = is_narrate_call(stmt)
        has_narr_hdr = has_narration_comment_above(ls, prev_stmt_end)
        prev_stmt_end = le
        is_wait_only = (
            isinstance(stmt, ast.Expr)
            and isinstance(stmt.value, ast.Call)
            and call_name(stmt.value) == "wait"
        )
        txt_chunk = "\\n".join(lines[max(0, ls - 1):min(len(lines), le)])
        is_transition = is_wait_only or ("FadeOut" in txt_chunk) or ("Clear" in txt_chunk)
        stmt_infos.append({
            "lineStart": ls,
            "lineEnd": le,
            "dur": dur,
            "visDur": vis_dur,
            "usesTracker": uses_tr,
            "hasAnim": has_anim,
            "called": called,
            "isHelperScene": len(called) > 0 and has_anim,
            "isNarrationBoundary": is_vo_w or is_vo_c or has_narr_hdr,
            "isTransition": is_transition,
        })
else:
    prev_stmt_end = getattr(cls_node, "lineno", 1)
    for st_name, m_node in stage_methods:
        m_lineno = getattr(m_node, "lineno", 1)
        m_end = getattr(m_node, "end_lineno", m_lineno) or m_lineno
        has_stage_narr = has_narration_comment_above(m_lineno, prev_stmt_end)
        prev_stmt_end = m_lineno
        for st_idx, stmt in enumerate(m_node.body):
            dur, vis_dur, has_anim, called, uses_tr = est_node(stmt, 0)
            ls = getattr(stmt, "lineno", 1)
            le = getattr(stmt, "end_lineno", ls) or ls
            is_vo_w, _ = is_voiceover_with(stmt)
            is_vo_c = is_narrate_call(stmt)
            has_narr_hdr = has_narration_comment_above(ls, prev_stmt_end) or (st_idx == 0 and has_stage_narr)
            prev_stmt_end = le
            is_wait_only = (
                isinstance(stmt, ast.Expr)
                and isinstance(stmt.value, ast.Call)
                and call_name(stmt.value) == "wait"
            )
            txt_chunk = "\\n".join(lines[max(0, ls - 1):min(len(lines), le)])
            is_transition = is_wait_only or ("FadeOut" in txt_chunk) or ("Clear" in txt_chunk)
            eff_ls = m_lineno if st_idx == 0 else ls
            eff_called = [st_name] + [c for c in called if c != st_name] if st_idx == 0 else called
            stmt_infos.append({
                "lineStart": eff_ls,
                "lineEnd": le,
                "dur": dur,
                "visDur": vis_dur,
                "usesTracker": uses_tr,
                "hasAnim": has_anim,
                "called": eff_called,
                "isHelperScene": st_idx == 0 and (has_anim or any(est_node(x, 0)[2] for x in m_node.body)),
                "isNarrationBoundary": (st_idx == 0) or is_vo_w or is_vo_c or has_narr_hdr,
                "isTransition": is_transition,
            })
        prev_stmt_end = max(prev_stmt_end, m_end)

anim_stmts = [s for s in stmt_infos if s["hasAnim"]]
if not anim_stmts:
    print("[]")
    sys.exit(0)

helper_count = sum(1 for s in anim_stmts if s["isHelperScene"])
vo_boundary_count = sum(1 for s in stmt_infos if s["isNarrationBoundary"])
groups = []

if vo_boundary_count >= 2:
    # Split cleanly at each explicit with self.voiceover(...) / # Narration: section
    effective_cap = min(16, max(max_segs, vo_boundary_count))
    pending_start = stmt_infos[0]["lineStart"]
    prev_le = stmt_infos[0]["lineEnd"]
    cur_dur = 0.0
    cur_vis = 0.0
    cur_tr = False
    cur_has_anim = False
    cur_called = []
    cur_label = None
    for s in stmt_infos:
        if s["isNarrationBoundary"] and cur_has_anim and len(groups) < effective_cap - 1:
            groups.append({
                "lineStart": pending_start,
                "lineEnd": max(pending_start, prev_le),
                "dur": max(0.5, cur_dur),
                "visDur": max(0.5, cur_vis),
                "usesTracker": cur_tr,
                "called": cur_called[:],
                "label": cur_label or f"Scene {len(groups) + 1}",
            })
            pending_start = s["lineStart"]
            cur_dur = s["dur"]
            cur_vis = s["visDur"]
            cur_tr = bool(s["usesTracker"])
            cur_has_anim = bool(s["hasAnim"])
            cur_called = list(s["called"])
            cur_label = s["called"][0] if s["called"] else None
        else:
            cur_dur += s["dur"]
            cur_vis += s["visDur"]
            cur_tr = cur_tr or bool(s["usesTracker"])
            if s["hasAnim"]:
                cur_has_anim = True
            for c in s["called"]:
                if c not in cur_called:
                    cur_called.append(c)
            if cur_label is None and s["called"]:
                cur_label = s["called"][0]
        prev_le = s["lineEnd"]
    if (cur_dur > 0.0 and cur_has_anim) or not groups:
        groups.append({
            "lineStart": pending_start,
            "lineEnd": stmt_infos[-1]["lineEnd"],
            "dur": max(0.5, cur_dur),
            "visDur": max(0.5, cur_vis),
            "usesTracker": cur_tr,
            "called": cur_called[:],
            "label": cur_label or f"Scene {len(groups) + 1}",
        })
    elif groups:
        groups[-1]["lineEnd"] = stmt_infos[-1]["lineEnd"]
    max_segs = effective_cap
elif helper_count >= 2:
    # Split cleanly at helper-method scene boundaries while keeping non-anim setup attached to the following scene
    pending_start = stmt_infos[0]["lineStart"]
    cur_dur = 0.0
    cur_vis = 0.0
    cur_tr = False
    cur_has_anim = False
    cur_called = []
    cur_label = None
    for idx, s in enumerate(stmt_infos):
        if s["isHelperScene"] and cur_dur > 0.1 and cur_has_anim:
            prev_end = s["lineStart"] - 1
            groups.append({
                "lineStart": pending_start,
                "lineEnd": prev_end,
                "dur": cur_dur,
                "visDur": max(0.5, cur_vis),
                "usesTracker": cur_tr,
                "called": cur_called[:],
                "label": cur_label or f"Scene {len(groups) + 1}",
            })
            pending_start = s["lineStart"]
            cur_dur = s["dur"]
            cur_vis = s["visDur"]
            cur_tr = bool(s["usesTracker"])
            cur_has_anim = bool(s["hasAnim"])
            cur_called = list(s["called"])
            cur_label = s["called"][0] if s["called"] else None
        else:
            cur_dur += s["dur"]
            cur_vis += s["visDur"]
            cur_tr = cur_tr or bool(s["usesTracker"])
            if s["hasAnim"]:
                cur_has_anim = True
            for c in s["called"]:
                if c not in cur_called:
                    cur_called.append(c)
            if cur_label is None and s["called"]:
                cur_label = s["called"][0]
    if (cur_dur > 0.0 and cur_has_anim) or not groups:
        groups.append({
            "lineStart": pending_start,
            "lineEnd": stmt_infos[-1]["lineEnd"],
            "dur": max(0.5, cur_dur),
            "visDur": max(0.5, cur_vis),
            "usesTracker": cur_tr,
            "called": cur_called[:],
            "label": cur_label or f"Scene {len(groups) + 1}",
        })
    elif groups:
        groups[-1]["lineEnd"] = stmt_infos[-1]["lineEnd"]
else:
    total_dur = sum(s["dur"] for s in stmt_infos)
    ideal_segs = int(round(total_dur / 5.5)) if total_dur > 10.0 else 2
    target_segs = 1 if len(anim_stmts) <= 1 else min(max_segs, max(2, min(len(anim_stmts), ideal_segs)))
    target_per_seg = max(1.5, total_dur / max(1, target_segs))
    pending_start = stmt_infos[0]["lineStart"]
    cur_dur = 0.0
    cur_vis = 0.0
    cur_tr = False
    cur_anims = 0
    cur_called = []
    for idx, s in enumerate(stmt_infos):
        cur_dur += s["dur"]
        cur_vis += s["visDur"]
        cur_tr = cur_tr or bool(s["usesTracker"])
        if s["hasAnim"]:
            cur_anims += 1
        for c in s["called"]:
            if c not in cur_called:
                cur_called.append(c)
        remaining_anims = sum(1 for r in stmt_infos[idx + 1:] if r["hasAnim"])
        should_split = (
            len(groups) < target_segs - 1
            and cur_anims >= 1
            and remaining_anims >= 1
            and (cur_dur >= target_per_seg * 0.85 or (s["isTransition"] and cur_dur >= target_per_seg * 0.55))
        )
        if should_split:
            groups.append({
                "lineStart": pending_start,
                "lineEnd": s["lineEnd"],
                "dur": max(0.5, cur_dur),
                "visDur": max(0.5, cur_vis),
                "usesTracker": cur_tr,
                "called": cur_called[:],
                "label": cur_called[0] if cur_called else f"Part {len(groups) + 1}",
            })
            pending_start = s["lineEnd"] + 1
            cur_dur = 0.0
            cur_vis = 0.0
            cur_tr = False
            cur_anims = 0
            cur_called = []
    if pending_start <= stmt_infos[-1]["lineEnd"]:
        if groups and cur_anims == 0:
            groups[-1]["lineEnd"] = stmt_infos[-1]["lineEnd"]
            groups[-1]["visDur"] = groups[-1]["visDur"] + cur_vis
            groups[-1]["usesTracker"] = groups[-1]["usesTracker"] or cur_tr
        else:
            groups.append({
                "lineStart": pending_start,
                "lineEnd": stmt_infos[-1]["lineEnd"],
                "dur": max(0.5, cur_dur),
                "visDur": max(0.5, cur_vis),
                "usesTracker": cur_tr,
                "called": cur_called[:],
                "label": cur_called[0] if cur_called else f"Part {len(groups) + 1}",
            })

# Merge shortest adjacent groups down to max_segs balanced sections
while len(groups) > max_segs:
    best_i = min(range(len(groups) - 1), key=lambda i: groups[i]["dur"] + groups[i + 1]["dur"])
    merged = {
        "lineStart": groups[best_i]["lineStart"],
        "lineEnd": groups[best_i + 1]["lineEnd"],
        "dur": groups[best_i]["dur"] + groups[best_i + 1]["dur"],
        "visDur": groups[best_i]["visDur"] + groups[best_i + 1]["visDur"],
        "usesTracker": bool(groups[best_i]["usesTracker"] or groups[best_i + 1]["usesTracker"]),
        "called": list(dict.fromkeys(groups[best_i]["called"] + groups[best_i + 1]["called"])),
        "label": groups[best_i]["label"],
    }
    groups[best_i:best_i + 2] = [merged]

out = []
for i, g in enumerate(groups):
    chunk_parts = ["\\n".join(lines[max(0, g["lineStart"] - 1):min(len(lines), g["lineEnd"])])]
    for mname in g["called"][:3]:
        mnode = methods.get(mname)
        if mnode is not None:
            mls = getattr(mnode, "lineno", 1)
            mle = getattr(mnode, "end_lineno", mls) or mls
            chunk_parts.append("\\n".join(lines[max(0, mls - 1):min(len(lines), mle)]))
    excerpt = "\\n\\n".join(chunk_parts)[:1600]
    out.append({
        "index": i,
        "label": g["label"],
        "lineStart": int(g["lineStart"]),
        "lineEnd": int(g["lineEnd"]),
        "estimatedDurationSec": round(float(g["dur"]), 2),
        "visualDurationSec": round(float(g["visDur"]), 2),
        "usesTrackerDuration": bool(g["usesTracker"]),
        "codeExcerpt": excerpt,
    })

print(json.dumps(out))
`;

  try {
    const out = await new Promise<string>((resolve) => {
      const proc = spawn(pythonBin, ['-c', pyAnalyzer, sceneName, String(clampedMaxSegs)], {
        env: { PATH: RUNTIME_PATH, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8', PYTHONIOENCODING: 'utf-8' },
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      let stdout = '';
      const timer = setTimeout(() => {
        try { proc.kill('SIGKILL'); } catch { /* ignore */ }
        resolve('[]');
      }, 6000);
      proc.stdout.on('data', (d) => { stdout += d.toString(); });
      proc.on('close', () => {
        clearTimeout(timer);
        resolve(stdout.trim() || '[]');
      });
      proc.on('error', () => {
        clearTimeout(timer);
        resolve('[]');
      });
      proc.stdin.write(normalizedCode);
      proc.stdin.end();
    });
    const parsed = JSON.parse(out) as ManimSegmentSpec[];
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
  } catch {
    // Fallback to single segment covering entire script
  }

  return [
    {
      index: 0,
      label: sceneName || 'MainLesson',
      lineStart: 1,
      lineEnd: lines.length,
      estimatedDurationSec: 12,
      codeExcerpt: normalizedCode.slice(0, 2200),
    },
  ];
}

export interface EmbeddedNarrationResult {
  hasEmbeddedNarration: boolean;
  perSegment: Record<number, string>;
  narratedCount: number;
  fullScript?: string;
  sourceKind?: 'manim_voiceover' | 'comments' | 'calls' | 'variables' | 'mixed';
  inlineCalls?: Array<{ line: number; endLine: number; text: string; kind: string }>;
  astValid?: boolean;
  byBlock?: Record<string, string[]>;
  perSegmentCalls?: Record<number, Array<{ line: number; endLine: number; text: string; kind: string }>>;
}

export function scriptHasVoiceoverBlocks(code: string): boolean {
  const normalized = normalizeUserPythonCode(String(code || ''));
  return /\bself\s*\.\s*voiceover\s*\(|\.\s*voiceover\s*\(/.test(normalized);
}

export async function extractEmbeddedNarrationFromCode(
  code: string,
  segments: ManimSegmentSpec[] = [],
  sceneName = ''
): Promise<EmbeddedNarrationResult> {
  const normalizedCode = normalizeUserPythonCode(code);
  if (!normalizedCode.trim()) {
    return { hasEmbeddedNarration: false, perSegment: {}, narratedCount: 0, astValid: true };
  }

  const pythonBin = fsSync.existsSync(getPythonBin()) ? getPythonBin() : 'python3';
  const pyExtractor = `
import ast, json, re, sys

payload = json.loads(sys.stdin.read())
src = payload.get("code", "")
segments = payload.get("segments", [])
target_scene = payload.get("sceneName", "")
lines = src.splitlines()

def clean_txt(t):
    return re.sub(r"\\s+", " ", str(t or "")).strip()

NARR_COMMENT_RE = re.compile(
    r"^\\s*#\\s*(?:Narration|Voice\\s*-?\\s*over|VO|Spoken|Audio|Script|Say)\\b(?:\\s*\\([^)]*\\))?(?:\\s*\\d+)?\\s*:\\s*(.+)$",
    re.I,
)
DIVIDER_COMMENT_RE = re.compile(r"^\\s*#\\s*[-=*_]{3,}")
PLAIN_COMMENT_RE = re.compile(r"^\\s*#\\s?(.*)$")

comment_items = []
idx = 0
while idx < len(lines):
    m = NARR_COMMENT_RE.match(lines[idx])
    if m:
        start_ln = idx + 1
        parts = [m.group(1).strip()]
        j = idx + 1
        while j < len(lines):
            nxt = lines[j]
            if not nxt.strip():
                break
            if NARR_COMMENT_RE.match(nxt) or DIVIDER_COMMENT_RE.match(nxt):
                break
            cm = PLAIN_COMMENT_RE.match(nxt)
            if not cm:
                break
            body = cm.group(1).strip()
            if not body:
                break
            parts.append(body)
            j += 1
        txt = clean_txt(" ".join(parts))
        if txt:
            comment_items.append({"line": start_ln, "endLine": j, "text": txt, "kind": "comments"})
        idx = j
        continue
    idx += 1

call_items = []
var_strings = []
var_lists = []
var_dicts = {}
methods_by_name = {}
construct_line = 1

try:
    tree = ast.parse(src)
except Exception:
    tree = None

ast_valid = tree is not None

def _raw_str(node):
    if isinstance(node, ast.Constant) and isinstance(node.value, str):
        return node.value
    if isinstance(node, ast.JoinedStr):
        parts = [v.value for v in node.values if isinstance(v, ast.Constant) and isinstance(v.value, str)]
        return "".join(parts)
    if isinstance(node, ast.BinOp) and isinstance(node.op, ast.Add):
        l = _raw_str(node.left)
        r = _raw_str(node.right)
        if l is not None and r is not None:
            return l + r
    return None

def eval_str(node):
    raw = _raw_str(node)
    if raw is not None:
        return clean_txt(raw)
    if isinstance(node, ast.JoinedStr):
        parts = [v.value for v in node.values if isinstance(v, ast.Constant) and isinstance(v.value, str)]
        return clean_txt(" ".join(parts))
    return ""

if tree is not None:
    scene_bases = {"Scene", "ThreeDScene", "MovingCameraScene", "ZoomedScene", "LinearTransformationScene", "VectorScene", "GraphScene", "VoiceoverScene", "LessonScene"}
    cls_node = None
    for node in ast.walk(tree):
        if isinstance(node, ast.ClassDef):
            if target_scene and node.name == target_scene:
                cls_node = node
                break
            base_names = {b.id if isinstance(b, ast.Name) else b.attr for b in node.bases if isinstance(b, (ast.Name, ast.Attribute))}
            if cls_node is None and (base_names & scene_bases or any("Scene" in n for n in base_names)):
                cls_node = node
    if cls_node is not None:
        for item in cls_node.body:
            if isinstance(item, ast.FunctionDef):
                methods_by_name[item.name] = (getattr(item, "lineno", 1), getattr(item, "end_lineno", 1) or getattr(item, "lineno", 1))
                if item.name == "construct":
                    construct_line = getattr(item, "lineno", 1)
        # Check class docstring starting with Narration:/Voiceover:
        doc = ast.get_docstring(cls_node)
        if doc:
            dm = re.match(r"^(?:Narration|Voice\\s*-?\\s*over|Script|VO)\\s*:\\s*([\\s\\S]+)$", doc.strip(), re.I)
            if dm and clean_txt(dm.group(1)):
                var_strings.append(clean_txt(dm.group(1)))

    VAR_NAME_RE = re.compile(r"^(?:narration|narrations|voiceover|voiceovers|voice_over|vo_text|vo_script|voiceover_script|narration_script|script_text|spoken_text)$", re.I)
    NARR_CALL_NAMES = {"voiceover", "narrate", "speak", "add_voiceover_text", "add_voiceover", "tts"}

    for node in ast.walk(tree):
        ln = getattr(node, "lineno", 0)
        if isinstance(node, ast.Call):
            fn_name = ""
            if isinstance(node.func, ast.Attribute):
                fn_name = node.func.attr
            elif isinstance(node.func, ast.Name):
                fn_name = node.func.id
            if fn_name in NARR_CALL_NAMES:
                txt = ""
                if node.args:
                    txt = eval_str(node.args[0])
                if not txt:
                    for kw in node.keywords:
                        if kw.arg in ("text", "subcaption", "narration", "script"):
                            txt = eval_str(kw.value)
                            if txt:
                                break
                if txt:
                    kind = "manim_voiceover" if fn_name in ("voiceover", "add_voiceover_text", "add_voiceover") else "calls"
                    call_items.append({"line": ln, "endLine": getattr(node, "end_lineno", ln) or ln, "text": txt, "kind": kind})
        elif isinstance(node, ast.Assign) and len(node.targets) == 1 and isinstance(node.targets[0], ast.Name):
            vname = node.targets[0].id
            if VAR_NAME_RE.match(vname):
                if isinstance(node.value, (ast.List, ast.Tuple)):
                    lst = [eval_str(el) for el in node.value.elts]
                    lst = [x for x in lst if x]
                    if lst:
                        var_lists.append(lst)
                elif isinstance(node.value, ast.Dict):
                    for k, v in zip(node.value.keys, node.value.values):
                        if isinstance(k, ast.Constant) and isinstance(k.value, int):
                            sv = eval_str(v)
                            if sv:
                                var_dicts[int(k.value)] = sv
                else:
                    sv = eval_str(node.value)
                    if sv:
                        var_strings.append(sv)
        elif isinstance(node, ast.FunctionDef) and node.name == "construct":
            cdoc = ast.get_docstring(node)
            if cdoc:
                dm = re.match(r"^(?:Narration|Voice\\s*-?\\s*over|Script|VO)\\s*:\\s*([\\s\\S]+)$", cdoc.strip(), re.I)
                if dm and clean_txt(dm.group(1)):
                    var_strings.append(clean_txt(dm.group(1)))

all_inline_items = sorted(call_items + comment_items, key=lambda x: (x["line"], 0 if x["kind"] != "comments" else 1))

# Deduplicate identical text on nearly identical lines
dedup_inline = []
for item in all_inline_items:
    if dedup_inline and dedup_inline[-1]["text"] == item["text"] and abs(dedup_inline[-1]["line"] - item["line"]) <= 1:
        continue
    dedup_inline.append(item)

per_segment = {}
per_segment_calls = {}
by_block = {}
kinds_used = set()

if tree is not None:
    def _want_block_id(if_test):
        if isinstance(if_test, ast.Call):
            fn = if_test.func
            fn_name = fn.attr if isinstance(fn, ast.Attribute) else (fn.id if isinstance(fn, ast.Name) else "")
            if fn_name == "_want" and if_test.args:
                arg0 = if_test.args[0]
                if isinstance(arg0, ast.Constant) and isinstance(arg0.value, (int, str)):
                    return str(arg0.value).strip()
        return None

    sorted_calls = sorted(call_items, key=lambda c: c["line"])
    walk_root = cls_node if cls_node is not None else tree
    for node in ast.walk(walk_root):
        if isinstance(node, ast.If):
            blk_id = _want_block_id(node.test)
            if blk_id and node.body:
                b_start = getattr(node.body[0], "lineno", getattr(node, "lineno", 0))
                b_end = max(getattr(s, "end_lineno", getattr(s, "lineno", b_start)) or b_start for s in node.body)
                matched = [c["text"] for c in sorted_calls if b_start <= c["line"] <= b_end]
                if not matched:
                    helper_names = []
                    for stmt in node.body:
                        for sub in ast.walk(stmt):
                            if isinstance(sub, ast.Call) and isinstance(sub.func, ast.Attribute):
                                if isinstance(sub.func.value, ast.Name) and sub.func.value.id == "self":
                                    if sub.func.attr in methods_by_name and sub.func.attr not in helper_names:
                                        helper_names.append(sub.func.attr)
                    for hname in helper_names:
                        mls, mle = methods_by_name[hname]
                        matched.extend([c["text"] for c in sorted_calls if mls <= c["line"] <= mle])
                if matched:
                    by_block[blk_id] = matched

if segments:
    ordered_segs = sorted(segments, key=lambda s: int(s.get("index", 0)))
    # Compute attached start for each segment (claiming # Narration comments immediately above lineStart)
    seg_ranges = []
    prev_end = construct_line
    for seg in ordered_segs:
        ls = int(seg.get("lineStart", 1))
        le = int(seg.get("lineEnd", ls))
        att_start = ls
        cur = ls - 1
        while cur > prev_end:
            raw = lines[cur - 1] if 0 <= cur - 1 < len(lines) else ""
            st = raw.strip()
            if not st or st.startswith("#"):
                att_start = cur
                cur -= 1
                continue
            break
        seg_ranges.append((int(seg.get("index", 0)), att_start, le, seg.get("codeExcerpt", "")))
        prev_end = max(prev_end, le)

    # First pass: inline items directly within each construct segment range
    claimed_helper_methods = set()
    for seg_idx, att_start, le, excerpt in seg_ranges:
        seg_texts = []
        seg_calls = []
        for item in dedup_inline:
            if att_start <= item["line"] <= le:
                seg_texts.append(item["text"])
                kinds_used.add(item["kind"])
                if item["kind"] in ("manim_voiceover", "calls"):
                    seg_calls.append(item)
        # If none in construct range, inspect helper methods referenced in this segment
        if not seg_texts and excerpt:
            called_helpers = re.findall(r"self\\.([A-Za-z_][A-Za-z0-9_]*)\\s*\\(", excerpt)
            for hname in called_helpers:
                if hname in methods_by_name and hname not in claimed_helper_methods:
                    mls, mle = methods_by_name[hname]
                    h_att_start = mls
                    cur = mls - 1
                    while cur >= 1:
                        raw = lines[cur - 1]
                        st = raw.strip()
                        if not st or st.startswith("#"):
                            h_att_start = cur
                            cur -= 1
                            continue
                        break
                    h_texts = []
                    h_calls = []
                    for item in dedup_inline:
                        if h_att_start <= item["line"] <= mle:
                            h_texts.append(item["text"])
                            kinds_used.add(item["kind"])
                            if item["kind"] in ("manim_voiceover", "calls"):
                                h_calls.append(item)
                    if h_texts:
                        claimed_helper_methods.add(hname)
                        seg_texts.extend(h_texts)
                        seg_calls.extend(h_calls)
        if seg_texts:
            per_segment[str(seg_idx)] = clean_txt(" ".join(seg_texts))
        if seg_calls:
            per_segment_calls[str(seg_idx)] = seg_calls

    # Apply explicit dict or list variables for any unpopulated segments
    if var_dicts:
        for seg_idx, _, _, _ in seg_ranges:
            if str(seg_idx) not in per_segment and seg_idx in var_dicts:
                per_segment[str(seg_idx)] = var_dicts[seg_idx]
                kinds_used.add("variables")

    if not per_segment and var_lists:
        best_list = max(var_lists, key=len)
        if len(best_list) == len(seg_ranges):
            for i, (seg_idx, _, _, _) in enumerate(seg_ranges):
                per_segment[str(seg_idx)] = best_list[i]
                kinds_used.add("variables")
        elif len(best_list) > 0:
            per_segment[str(seg_ranges[0][0])] = clean_txt(" ".join(best_list))
            kinds_used.add("variables")

    # If still empty and a single global narration string exists, assign proportionally across segments
    if not per_segment and var_strings:
        full_var = clean_txt(" ".join(var_strings))
        kinds_used.add("variables")
        if len(seg_ranges) == 1:
            per_segment[str(seg_ranges[0][0])] = full_var
        else:
            sents = [s.strip() for s in re.split(r"(?<=[.!?।])\\s+", full_var) if s.strip()]
            if len(sents) >= len(seg_ranges):
                n = len(seg_ranges)
                for i, (seg_idx, _, _, _) in enumerate(seg_ranges):
                    a = (i * len(sents)) // n
                    b = ((i + 1) * len(sents)) // n
                    chunk = clean_txt(" ".join(sents[a:b]))
                    if chunk:
                        per_segment[str(seg_idx)] = chunk
            else:
                words = full_var.split()
                n = len(seg_ranges)
                for i, (seg_idx, _, _, _) in enumerate(seg_ranges):
                    a = (i * len(words)) // n
                    b = ((i + 1) * len(words)) // n
                    chunk = clean_txt(" ".join(words[a:b]))
                    if chunk:
                        per_segment[str(seg_idx)] = chunk

all_texts = []
if per_segment:
    for seg in sorted(segments, key=lambda s: int(s.get("index", 0))):
        t = per_segment.get(str(int(seg.get("index", 0))))
        if t:
            all_texts.append(t)
else:
    if dedup_inline:
        all_texts.extend([it["text"] for it in dedup_inline])
        for it in dedup_inline:
            kinds_used.add(it["kind"])
    elif var_lists:
        all_texts.extend(max(var_lists, key=len))
        kinds_used.add("variables")
    elif var_dicts:
        for k in sorted(var_dicts.keys()):
            all_texts.append(var_dicts[k])
        kinds_used.add("variables")
    elif var_strings:
        all_texts.extend(var_strings)
        kinds_used.add("variables")

full_script = clean_txt(" ".join(all_texts))
narrated_count = len(per_segment) if per_segment else (len(dedup_inline) if dedup_inline else (1 if full_script else 0))
has_embedded = bool(full_script)
source_kind = None
if len(kinds_used) == 1:
    source_kind = next(iter(kinds_used))
elif len(kinds_used) > 1:
    source_kind = "mixed"

print(json.dumps({
    "hasEmbeddedNarration": has_embedded,
    "perSegment": per_segment,
    "narratedCount": narrated_count,
    "fullScript": full_script or None,
    "sourceKind": source_kind,
    "inlineCalls": dedup_inline,
    "astValid": ast_valid,
    "byBlock": by_block,
    "perSegmentCalls": per_segment_calls,
}))
`;

  try {
    const out = await new Promise<string>((resolve) => {
      const proc = spawn(pythonBin, ['-c', pyExtractor], {
        env: { PATH: RUNTIME_PATH, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8', PYTHONIOENCODING: 'utf-8' },
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      let stdout = '';
      const timer = setTimeout(() => {
        try { proc.kill('SIGKILL'); } catch { /* ignore */ }
        resolve('{}');
      }, 5000);
      proc.stdout.on('data', (d) => { stdout += d.toString(); });
      proc.on('close', () => {
        clearTimeout(timer);
        resolve(stdout.trim() || '{}');
      });
      proc.on('error', () => {
        clearTimeout(timer);
        resolve('{}');
      });
      proc.stdin.write(JSON.stringify({ code: normalizedCode, segments, sceneName }));
      proc.stdin.end();
    });
    const parsed = JSON.parse(out) as {
      hasEmbeddedNarration?: boolean;
      perSegment?: Record<string, string>;
      narratedCount?: number;
      fullScript?: string | null;
      sourceKind?: EmbeddedNarrationResult['sourceKind'] | null;
      inlineCalls?: Array<{ line: number; endLine: number; text: string; kind: string }>;
      astValid?: boolean;
      byBlock?: Record<string, string[]>;
      perSegmentCalls?: Record<string, Array<{ line: number; endLine: number; text: string; kind: string }>>;
    };
    const perSegment: Record<number, string> = {};
    for (const [k, v] of Object.entries(parsed.perSegment || {})) {
      const idxNum = Number(k);
      if (Number.isInteger(idxNum) && typeof v === 'string' && v.trim()) {
        perSegment[idxNum] = v.trim();
      }
    }
    const perSegmentCalls: Record<number, Array<{ line: number; endLine: number; text: string; kind: string }>> = {};
    for (const [k, v] of Object.entries(parsed.perSegmentCalls || {})) {
      const idxNum = Number(k);
      if (Number.isInteger(idxNum) && Array.isArray(v)) {
        perSegmentCalls[idxNum] = v;
      }
    }
    return {
      hasEmbeddedNarration: Boolean(parsed.hasEmbeddedNarration),
      perSegment,
      narratedCount: Number(parsed.narratedCount || Object.keys(perSegment).length || 0),
      fullScript: parsed.fullScript ? String(parsed.fullScript) : undefined,
      sourceKind: parsed.sourceKind || undefined,
      inlineCalls: Array.isArray(parsed.inlineCalls) ? parsed.inlineCalls : [],
      astValid: typeof parsed.astValid === 'boolean' ? parsed.astValid : false,
      byBlock: parsed.byBlock && typeof parsed.byBlock === 'object' ? parsed.byBlock : {},
      perSegmentCalls,
    };
  } catch {
    return { hasEmbeddedNarration: false, perSegment: {}, narratedCount: 0, astValid: false };
  }
}

export async function probeMediaDurationSec(filePath: string): Promise<number> {
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', filePath],
      {
        timeout: 10000,
        env: { PATH: RUNTIME_PATH },
      }
    );
    const val = Number.parseFloat(stdout.trim());
    if (Number.isFinite(val) && val > 0) return val;
  } catch {
    // Fall back to `ffmpeg -i` when ffprobe is not installed (e.g. imageio-ffmpeg minimal builds)
  }

  return new Promise<number>((resolve) => {
    const proc = spawn('ffmpeg', ['-i', filePath], {
      env: { PATH: RUNTIME_PATH },
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let stderr = '';
    const timer = setTimeout(() => {
      try {
        proc.kill('SIGKILL');
      } catch {
        // Ignore
      }
      resolve(0);
    }, 8000);
    proc.stderr.on('data', (d) => {
      stderr += d.toString();
    });
    proc.on('close', () => {
      clearTimeout(timer);
      const m = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
      if (m) {
        const secs = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
        resolve(Number.isFinite(secs) && secs > 0 ? secs : 0);
      } else {
        resolve(0);
      }
    });
    proc.on('error', () => {
      clearTimeout(timer);
      resolve(0);
    });
  });
}

export async function probeWavBufferDurationWithFfprobe(wavBuffer: Buffer): Promise<number> {
  if (!wavBuffer || wavBuffer.length <= 44) return 0;
  const tmpWav = path.join(os.tmpdir(), `mm_probe_${crypto.randomUUID().slice(0, 10)}.wav`);
  try {
    await fs.writeFile(tmpWav, wavBuffer);
    const dur = await probeMediaDurationSec(tmpWav);
    return Number.isFinite(dur) && dur > 0 ? dur : 0;
  } catch {
    return 0;
  } finally {
    await fs.rm(tmpWav, { force: true }).catch(() => {});
  }
}

async function probeStreamDurationSec(
  mediaPath: string,
  streamSpecifier: 'v:0' | 'a:0'
): Promise<number> {
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      [
        '-v',
        'error',
        '-select_streams',
        streamSpecifier,
        '-show_entries',
        'stream=duration',
        '-of',
        'default=noprint_wrappers=1:nokey=1',
        mediaPath,
      ],
      { timeout: 10000, env: { PATH: RUNTIME_PATH } }
    );
    const raw = stdout.trim();
    if (!raw) return 0;
    const val = Number.parseFloat(raw);
    if (Number.isFinite(val) && val > 0) return val;
    if (raw === 'N/A') return await probeMediaDurationSec(mediaPath);
    return 0;
  } catch {
    return 0;
  }
}

export async function probeVideoDimensions(
  filePath: string
): Promise<{ width: number; height: number } | null> {
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      [
        '-v', 'error',
        '-select_streams', 'v:0',
        '-show_entries', 'stream=width,height',
        '-of', 'csv=s=x:p=0',
        filePath,
      ],
      {
        timeout: 10000,
        env: { PATH: RUNTIME_PATH },
      }
    );
    const m = stdout.trim().match(/^(\d{2,5})x(\d{2,5})$/);
    if (m) {
      const width = Number(m[1]);
      const height = Number(m[2]);
      if (Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0) {
        return { width, height };
      }
    }
  } catch {
    // Fall back to `ffmpeg -i` when ffprobe is unavailable
  }

  return new Promise<{ width: number; height: number } | null>((resolve) => {
    const proc = spawn('ffmpeg', ['-i', filePath], {
      env: { PATH: RUNTIME_PATH },
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let stderr = '';
    const timer = setTimeout(() => {
      try {
        proc.kill('SIGKILL');
      } catch {
        // Ignore
      }
      resolve(null);
    }, 8000);
    proc.stderr.on('data', (d) => {
      stderr += d.toString();
    });
    proc.on('close', () => {
      clearTimeout(timer);
      const m = stderr.match(/Video:\s*[^\n]*?\b(\d{2,5})x(\d{2,5})\b/);
      if (m) {
        const width = Number(m[1]);
        const height = Number(m[2]);
        if (Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0) {
          resolve({ width, height });
          return;
        }
      }
      resolve(null);
    });
    proc.on('error', () => {
      clearTimeout(timer);
      resolve(null);
    });
  });
}

async function probeVideoFps(filePath: string): Promise<number> {
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      [
        '-v', 'error',
        '-select_streams', 'v:0',
        '-show_entries', 'stream=r_frame_rate',
        '-of', 'default=nw=1:nk=1',
        filePath,
      ],
      { timeout: 8000, env: { PATH: RUNTIME_PATH } }
    );
    const raw = stdout.trim();
    if (!raw) return 30;
    if (raw.includes('/')) {
      const [num, den] = raw.split('/').map(Number);
      if (Number.isFinite(num) && Number.isFinite(den) && den > 0 && num > 0) {
        return Math.max(10, Math.min(60, Math.round((num / den) * 100) / 100));
      }
    } else {
      const val = Number(raw);
      if (Number.isFinite(val) && val > 0) {
        return Math.max(10, Math.min(60, Math.round(val * 100) / 100));
      }
    }
  } catch {
    // Fallback below
  }
  return 30;
}

async function verifyVideoNotBlank(
  filePath: string
): Promise<{ ok: boolean; reason?: string; maxContrast?: number }> {
  try {
    const dur = await probeMediaDurationSec(filePath);
    const sampleTimes =
      dur > 0.25
        ? Array.from(
            new Set(
              [0.15, 0.4, 0.65, 0.85].map((f) =>
                Number(Math.min(Math.max(0.1, dur * f), Math.max(0.1, dur - 0.08)).toFixed(2))
              )
            )
          )
        : [0.1, 0.5, 1.2];

    let maxContrast = 0;
    let parsedAny = false;
    for (const ts of sampleTimes) {
      try {
        const { stdout, stderr } = await execFileAsync(
          'ffmpeg',
          [
            '-v',
            'error',
            '-ss',
            String(ts),
            '-i',
            filePath,
            '-frames:v',
            '1',
            '-vf',
            'signalstats,metadata=mode=print:file=-',
            '-f',
            'null',
            '-',
          ],
          { timeout: 10000, maxBuffer: 4 * 1024 * 1024, env: { PATH: RUNTIME_PATH } }
        );
        const combined = `${stdout || ''}\n${stderr || ''}`;
        for (const ch of ['Y', 'U', 'V']) {
          const minM = combined.match(new RegExp(`lavfi\\.signalstats\\.${ch}MIN=([0-9.]+)`));
          const maxM = combined.match(new RegExp(`lavfi\\.signalstats\\.${ch}MAX=([0-9.]+)`));
          if (minM && maxM) {
            parsedAny = true;
            const rng = Math.abs(Number(maxM[1]) - Number(minM[1]));
            if (Number.isFinite(rng) && rng > maxContrast) {
              maxContrast = rng;
            }
          }
        }
        if (maxContrast >= 3.0) {
          return { ok: true, maxContrast };
        }
      } catch {
        // Ignore single timestamp seek past EOF
      }
    }
    if (parsedAny && maxContrast < 2.0) {
      return {
        ok: false,
        maxContrast,
        reason:
          'Rendered video appears completely blank (uniform single-color frames across the clip). Check that the theme ink contrasts with the background and objects are animated inside construct().',
      };
    }
    return { ok: true, maxContrast };
  } catch {
    return { ok: true };
  }
}

async function verifyRenderedVideoIntegrity(
  filePath: string,
  orientation: '16:9' | '9:16'
): Promise<{ ok: boolean; reason?: string; dims: { width: number; height: number } | null }> {
  const dims = await probeVideoDimensions(filePath);
  if (dims) {
    if (orientation === '9:16' && dims.width >= dims.height) {
      return {
        ok: false,
        dims,
        reason: `Rendered video orientation mismatch: requested portrait (9:16) but got ${dims.width}x${dims.height} landscape.`,
      };
    }
    if (orientation === '16:9' && dims.height >= dims.width) {
      return {
        ok: false,
        dims,
        reason: `Rendered video orientation mismatch: requested landscape (16:9) but got ${dims.width}x${dims.height} portrait.`,
      };
    }
  }
  const blankCheck = await verifyVideoNotBlank(filePath);
  if (!blankCheck.ok) {
    return { ok: false, dims, reason: blankCheck.reason };
  }
  return { ok: true, dims };
}


function buildOutroScaleFilter(
  mainDims: { width: number; height: number } | null,
  outroDims: { width: number; height: number } | null,
  targetFps = 30
): string {
  const fpsVal = Math.max(10, Math.min(60, Math.round(targetFps || 30)));
  if (!mainDims) {
    return `[1:v]fps=${fpsVal},format=yuv420p,setsar=1[v1]`;
  }
  const targetW = mainDims.width % 2 === 0 ? mainDims.width : mainDims.width + 1;
  const targetH = mainDims.height % 2 === 0 ? mainDims.height : mainDims.height + 1;
  const sameSize =
    outroDims !== null &&
    outroDims.width === targetW &&
    outroDims.height === targetH;
  if (sameSize) {
    return `[1:v]fps=${fpsVal},format=yuv420p,setsar=1[v1]`;
  }
  return `[1:v]fps=${fpsVal},scale=${targetW}:${targetH}:force_original_aspect_ratio=decrease,pad=${targetW}:${targetH}:(ow-iw)/2:(oh-ih)/2,format=yuv420p,setsar=1[v1]`;
}

async function concatMkvClipsFast(opts: {
  clipPaths: string[];
  outMp4Path: string;
  tempFiles: string[];
  ffEnv: { PATH: string };
  workPrefix: string;
}): Promise<void> {
  if (opts.clipPaths.length === 1) {
    const src = opts.clipPaths[0];
    if (src.endsWith('.mp4')) {
      await fs.rename(src, opts.outMp4Path);
    } else {
      await execFileAsync(
        'ffmpeg',
        [
          '-y', '-nostats', '-loglevel', 'warning',
          '-i', src,
          '-map', '0:v:0', '-map', '0:a:0',
          '-c:v', 'copy',
          '-af', 'aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo,alimiter=limit=0.95',
          '-c:a', 'aac', '-b:a', '160k', '-ar', '44100', '-ac', '2',
          '-movflags', '+faststart',
          opts.outMp4Path,
        ],
        { timeout: 180000, maxBuffer: 16 * 1024 * 1024, env: opts.ffEnv }
      );
    }
    return;
  }

  const listPath = `${opts.workPrefix}.concat.txt`;
  const concatVideoPath = `${opts.workPrefix}.vconcat.mp4`;
  const concatAudioPath = `${opts.workPrefix}.aconcat.m4a`;
  opts.tempFiles.push(listPath, concatVideoPath, concatAudioPath);

  const listBody = opts.clipPaths
    .map((p) => `file '${p.replace(/'/g, "'\\''")}'`)
    .join('\n');
  await fs.writeFile(listPath, listBody, 'utf8');

  // Sequential concat demuxer opens 1 clip at a time (~30 MB RAM total) and stream-copies video without re-encoding 1440p/4K
  await execFileAsync(
    'ffmpeg',
    [
      '-y', '-nostats', '-loglevel', 'warning',
      '-f', 'concat', '-safe', '0', '-i', listPath,
      '-map', '0:v:0',
      '-c:v', 'copy',
      '-an',
      concatVideoPath,
    ],
    { timeout: 180000, maxBuffer: 16 * 1024 * 1024, env: opts.ffEnv }
  );

  await execFileAsync(
    'ffmpeg',
    [
      '-y', '-nostats', '-loglevel', 'warning',
      '-f', 'concat', '-safe', '0', '-i', listPath,
      '-map', '0:a:0',
      '-af', 'aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo,alimiter=limit=0.95',
      '-c:a', 'aac', '-b:a', '160k', '-ar', '44100', '-ac', '2',
      concatAudioPath,
    ],
    { timeout: 180000, maxBuffer: 16 * 1024 * 1024, env: opts.ffEnv }
  );

  await execFileAsync(
    'ffmpeg',
    [
      '-y', '-nostats', '-loglevel', 'warning',
      '-i', concatVideoPath,
      '-i', concatAudioPath,
      '-c:v', 'copy',
      '-c:a', 'copy',
      '-movflags', '+faststart',
      opts.outMp4Path,
    ],
    { timeout: 180000, maxBuffer: 16 * 1024 * 1024, env: opts.ffEnv }
  );
}

async function joinMp4PairWithoutAudio(
  mainMp4: string,
  outroMp4: string,
  outMp4: string
): Promise<void> {
  const ffEnv = { PATH: RUNTIME_PATH };
  const [mainDur, mainDims, outroDims, mainFps] = await Promise.all([
    probeMediaDurationSec(mainMp4),
    probeVideoDimensions(mainMp4),
    probeVideoDimensions(outroMp4),
    probeVideoFps(mainMp4),
  ]);
  const targetW = mainDims ? (mainDims.width % 2 === 0 ? mainDims.width : mainDims.width + 1) : 0;
  const targetH = mainDims ? (mainDims.height % 2 === 0 ? mainDims.height : mainDims.height + 1) : 0;

  const concatWithoutReencodingMain = async () => {
    const tmpId = crypto.randomUUID().slice(0, 8);
    const normMain = `${outMp4}.${tmpId}.main_norm.mp4`;
    const normOutro = `${outMp4}.${tmpId}.outro_norm.mp4`;
    const listPath = `${outMp4}.${tmpId}.list.txt`;
    try {
      const mainNeedsNorm =
        mainDims !== null && (mainDims.width % 2 !== 0 || mainDims.height % 2 !== 0);
      let mainForConcat = mainMp4;
      if (mainNeedsNorm) {
        await execFileAsync(
          'ffmpeg',
          [
            '-y', '-nostats', '-loglevel', 'warning',
            '-i', mainMp4,
            '-vf', `fps=${mainFps},scale=${targetW}:${targetH},format=yuv420p,setsar=1`,
            '-c:v', 'libx264', '-profile:v', 'main', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '21',
            '-an',
            normMain,
          ],
          { timeout: 300000, maxBuffer: 16 * 1024 * 1024, env: ffEnv }
        );
        mainForConcat = normMain;
      }

      const outroVf = targetW > 0 && targetH > 0
        ? `fps=${mainFps},scale=${targetW}:${targetH}:force_original_aspect_ratio=decrease,pad=${targetW}:${targetH}:(ow-iw)/2:(oh-ih)/2,format=yuv420p,setsar=1`
        : `fps=${mainFps},format=yuv420p,setsar=1`;
      await execFileAsync(
        'ffmpeg',
        [
          '-y', '-nostats', '-loglevel', 'warning',
          '-i', outroMp4,
          '-vf', outroVf,
          '-c:v', 'libx264', '-profile:v', 'main', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '21',
          '-an',
          normOutro,
        ],
        { timeout: 120000, maxBuffer: 16 * 1024 * 1024, env: ffEnv }
      );

      await fs.writeFile(
        listPath,
        `file '${mainForConcat.replace(/'/g, "'\\''")}'\nfile '${normOutro.replace(/'/g, "'\\''")}'\n`,
        'utf8'
      );
      await execFileAsync(
        'ffmpeg',
        [
          '-y', '-nostats', '-loglevel', 'warning',
          '-f', 'concat', '-safe', '0', '-i', listPath,
          '-c:v', 'copy', '-an', '-movflags', '+faststart',
          outMp4,
        ],
        { timeout: 120000, maxBuffer: 16 * 1024 * 1024, env: ffEnv }
      );
    } finally {
      await fs.rm(normMain, { force: true }).catch(() => {});
      await fs.rm(normOutro, { force: true }).catch(() => {});
      await fs.rm(listPath, { force: true }).catch(() => {});
    }
  };

  // For HD/2K/4K or long videos (>45s), stream-copy concat finishes in <1s without 180s xfade re-encode timeouts
  const useFastConcat = mainDur > 45 || (mainDims !== null && mainDims.height >= 1080);
  if (useFastConcat) {
    await concatWithoutReencodingMain();
    return;
  }

  const v0Prefix =
    mainDims && (mainDims.width % 2 !== 0 || mainDims.height % 2 !== 0)
      ? `[0:v]fps=${mainFps},scale=${mainDims.width + (mainDims.width % 2)}:${mainDims.height + (mainDims.height % 2)},format=yuv420p,setsar=1[v0]`
      : `[0:v]fps=${mainFps},format=yuv420p,setsar=1[v0]`;
  const v1Filter = buildOutroScaleFilter(mainDims, outroDims, mainFps);
  const fadeDur = mainDur > 1.2 ? 0.35 : 0;
  try {
    if (fadeDur > 0) {
      const fadeOffset = Math.max(0.2, mainDur - fadeDur);
      await execFileAsync(
        'ffmpeg',
        [
          '-y', '-nostats', '-loglevel', 'warning',
          '-i', mainMp4,
          '-i', outroMp4,
          '-filter_complex',
          `${v0Prefix};${v1Filter};[v0][v1]xfade=transition=fade:duration=${fadeDur}:offset=${fadeOffset.toFixed(3)}[vout]`,
          '-map', '[vout]',
          '-c:v', 'libx264',
          '-profile:v', 'main',
          '-pix_fmt', 'yuv420p',
          '-preset', 'veryfast',
          '-crf', '21',
          '-movflags', '+faststart',
          '-an',
          outMp4,
        ],
        { timeout: 180000, maxBuffer: 16 * 1024 * 1024, env: ffEnv }
      );
    } else {
      await concatWithoutReencodingMain();
    }
  } catch {
    await concatWithoutReencodingMain();
  }
}

export async function concatMainAndOutroWithoutAudio(
  mp4Path: string,
  outroMp4Path?: string
): Promise<{ mainDurationSec?: number }> {
  if (!outroMp4Path) return {};
  const tmpJoined = `${mp4Path}.${crypto.randomUUID().slice(0, 8)}.joined.mp4`;
  const mainDurBefore = await probeMediaDurationSec(mp4Path).catch(() => 0);
  try {
    await joinMp4PairWithoutAudio(mp4Path, outroMp4Path, tmpJoined);
    await fs.rename(tmpJoined, mp4Path);
    return {
      mainDurationSec: mainDurBefore > 0 ? Number(mainDurBefore.toFixed(3)) : undefined,
    };
  } finally {
    await fs.rm(tmpJoined, { force: true }).catch(() => {});
    await fs.rm(outroMp4Path, { force: true }).catch(() => {});
  }
}

async function syncSingleClipWithAudio(opts: {
  videoPath: string;
  audioPath?: string;
  outPath: string;
  leadInSec: number;
  tailSilenceSec: number;
  maxVisualSlowFactor: number;
  minVoiceTempo: number;
  maxVoiceTempo: number;
  exactPartCSync?: boolean;
  outputFormat?: 'mp4' | 'mkv';
  targetDims?: { width: number; height: number } | null;
  targetFps?: number;
  onLog?: (msg: string) => void;
  label: string;
}): Promise<number> {
  const ffEnv = { PATH: RUNTIME_PATH };
  const outputFormat = opts.outputFormat || 'mp4';
  const isMkv = outputFormat === 'mkv';
  const [videoDur, clipDims, probedFps] = await Promise.all([
    probeMediaDurationSec(opts.videoPath),
    opts.targetDims ? probeVideoDimensions(opts.videoPath) : Promise.resolve(null),
    opts.targetFps ? Promise.resolve(opts.targetFps) : probeVideoFps(opts.videoPath),
  ]);
  const targetFps = Math.max(10, Math.min(60, Math.round(opts.targetFps ?? probedFps ?? 30)));
  if (videoDur <= 0) {
    throw new Error(`Could not read ${opts.label} video duration.`);
  }

  const targetW = opts.targetDims
    ? (opts.targetDims.width % 2 === 0 ? opts.targetDims.width : opts.targetDims.width + 1)
    : 0;
  const targetH = opts.targetDims
    ? (opts.targetDims.height % 2 === 0 ? opts.targetDims.height : opts.targetDims.height + 1)
    : 0;
  const needsResize = Boolean(
    opts.targetDims &&
      targetW > 0 &&
      targetH > 0 &&
      (!clipDims || clipDims.width !== targetW || clipDims.height !== targetH)
  );
  const scalePrefix = needsResize
    ? `scale=${targetW}:${targetH}:force_original_aspect_ratio=decrease,pad=${targetW}:${targetH}:(ow-iw)/2:(oh-ih)/2,`
    : '';

  if (!opts.audioPath) {
    // Generate silent stereo track so concat demuxer has matching video+audio streams
    const audioCodecArgs = isMkv
      ? ['-c:a', 'pcm_s16le', '-ar', '44100', '-ac', '2']
      : ['-c:a', 'aac', '-b:a', '160k', '-ar', '44100', '-ac', '2', '-movflags', '+faststart'];
    await execFileAsync(
      'ffmpeg',
      [
        '-y', '-nostats', '-loglevel', 'warning',
        '-i', opts.videoPath,
        '-f', 'lavfi',
        '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100',
        '-filter_complex',
        `[0:v]${scalePrefix}fps=${targetFps},format=yuv420p,setsar=1[v];[1:a]atrim=0:${videoDur.toFixed(3)},asetpts=PTS-STARTPTS[a]`,
        '-map', '[v]',
        '-map', '[a]',
        '-c:v', 'libx264',
        '-profile:v', 'main',
        '-pix_fmt', 'yuv420p',
        '-preset', 'veryfast',
        '-crf', isMkv ? '17' : '21',
        ...audioCodecArgs,
        opts.outPath,
      ],
      {
        timeout: Math.max(180000, Math.round(videoDur * 4000)),
        maxBuffer: 16 * 1024 * 1024,
        env: ffEnv,
      }
    );
    return videoDur;
  }

  const audioPath = opts.audioPath;
  const audioDur = await probeMediaDurationSec(audioPath);
  if (audioDur <= 0) {
    throw new Error(`Could not read ${opts.label} voiceover audio duration.`);
  }

  const encodeArgs = isMkv
    ? ['-c:v', 'libx264', '-profile:v', 'main', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '17', '-c:a', 'pcm_s16le', '-ar', '44100', '-ac', '2']
    : ['-c:v', 'libx264', '-profile:v', 'main', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '21', '-c:a', 'aac', '-b:a', '160k', '-ar', '44100', '-ac', '2', '-movflags', '+faststart'];

  const audioOnlyArgs = isMkv
    ? ['-c:a', 'pcm_s16le', '-ar', '44100', '-ac', '2']
    : ['-c:a', 'aac', '-b:a', '160k', '-ar', '44100', '-ac', '2', '-movflags', '+faststart'];

  // Part C exact chapter/scene sync safety net (never cuts the voice)
  if (opts.exactPartCSync || (opts.leadInSec <= 0 && opts.tailSilenceSec <= 0)) {
    const V = videoDur;
    const A = audioDur;
    const diff = Math.abs(V - A);
    const ratio = V > 0 ? A / V : 1.0;
    let action: 'none' | 'retime' | 'pad' = 'none';
    if (diff > 0.25) {
      action = ratio >= 0.6 && ratio <= 1.6 ? 'retime' : 'pad';
    }
    opts.onLog?.(`SYNC video=${V.toFixed(3)} audio=${A.toFixed(3)} action=${action}`);

    const ffmpegTimeoutMs = Math.max(240000, Math.round(Math.max(V, A) * 5000));
    const retimedTempPath = `${opts.outPath}.${crypto.randomUUID().slice(0, 8)}.retimed.mp4`;
    let activeVideoPath = opts.videoPath;
    let activeVideoDur = V;

    try {
      if (action === 'retime') {
        await execFileAsync(
          'ffmpeg',
          [
            '-y', '-nostats', '-loglevel', 'warning',
            '-i', opts.videoPath,
            '-filter:v', `${scalePrefix}setpts=PTS*(${ratio.toFixed(6)}),fps=${targetFps},format=yuv420p,setsar=1`,
            '-c:v', 'libx264',
            '-profile:v', 'main',
            '-pix_fmt', 'yuv420p',
            '-preset', 'veryfast',
            '-crf', isMkv ? '17' : '21',
            '-an',
            retimedTempPath,
          ],
          { timeout: ffmpegTimeoutMs, maxBuffer: 16 * 1024 * 1024, env: ffEnv }
        );
        activeVideoPath = retimedTempPath;
        activeVideoDur = (await probeMediaDurationSec(retimedTempPath)) || A;
      }

      const postDiff = A - activeVideoDur;
      const needVideoPad = action === 'pad' ? postDiff > 0.01 : postDiff > 0.02;
      const needAudioPad = activeVideoDur - A > 0.02;
      const finalTargetDur = Math.max(activeVideoDur, A);

      const buildSimpleAChain = (): string => {
        const parts: string[] = ['aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo'];
        if (needAudioPad) {
          parts.push(`apad=whole_dur=${activeVideoDur.toFixed(3)}`);
          parts.push(`atrim=0:${activeVideoDur.toFixed(3)}`);
        }
        parts.push('asetpts=PTS-STARTPTS');
        if (!isMkv) parts.push('alimiter=limit=0.95');
        parts.push('aresample=44100');
        return parts.join(',');
      };

      const canCopy =
        action !== 'retime' &&
        !needsResize &&
        !needVideoPad;

      if (canCopy) {
        try {
          await execFileAsync(
            'ffmpeg',
            [
              '-y', '-nostats', '-loglevel', 'warning',
              '-i', activeVideoPath,
              '-i', audioPath,
              '-filter_complex', `[1:a]${buildSimpleAChain()}[a]`,
              '-map', '0:v:0',
              '-map', '[a]',
              '-c:v', 'copy',
              ...audioOnlyArgs,
              opts.outPath,
            ],
            { timeout: ffmpegTimeoutMs, maxBuffer: 16 * 1024 * 1024, env: ffEnv }
          );
          return (await probeMediaDurationSec(opts.outPath)) || finalTargetDur;
        } catch {
          // Fall through to re-encoded video pass
        }
      }

      const vFilters = [
        ...(action !== 'retime' && needsResize
          ? [`scale=${targetW}:${targetH}:force_original_aspect_ratio=decrease,pad=${targetW}:${targetH}:(ow-iw)/2:(oh-ih)/2`]
          : []),
        ...(needVideoPad
          ? [`tpad=stop_mode=clone:stop_duration=${(postDiff + 0.03).toFixed(3)}`]
          : []),
        `fps=${targetFps}`,
        'format=yuv420p',
        'setsar=1',
      ];
      await execFileAsync(
        'ffmpeg',
        [
          '-y', '-nostats', '-loglevel', 'warning',
          '-i', activeVideoPath,
          '-i', audioPath,
          '-filter_complex', `[0:v]${vFilters.join(',')}[v];[1:a]${buildSimpleAChain()}[a]`,
          '-map', '[v]',
          '-map', '[a]',
          ...encodeArgs,
          opts.outPath,
        ],
        { timeout: ffmpegTimeoutMs, maxBuffer: 16 * 1024 * 1024, env: ffEnv }
      );
      return (await probeMediaDurationSec(opts.outPath)) || finalTargetDur;
    } finally {
      await fs.rm(retimedTempPath, { force: true }).catch(() => {});
    }
  }

  // Never slow the selected voiceover speed down below 1.0x
  const minTempo = Math.max(1.0, opts.minVoiceTempo);
  const maxTempo = Math.max(minTempo, opts.maxVoiceTempo);
  const requiredDur = opts.leadInSec + audioDur + opts.tailSilenceSec;
  let slowFactor = 1.0;
  let tempo = 1.0;

  if (requiredDur > videoDur + 0.12) {
    // Slow down animations gracefully first so every step tracks narration cleanly instead of cutting
    slowFactor = Math.min(opts.maxVisualSlowFactor, requiredDur / videoDur);
    const stretchedVideoDur = videoDur * slowFactor;
    if (requiredDur > stretchedVideoDur + 0.12) {
      const targetVoiceWindow = Math.max(0.8, stretchedVideoDur - opts.leadInSec - opts.tailSilenceSec);
      tempo = Math.min(maxTempo, Math.max(minTempo, audioDur / targetVoiceWindow));
    }
  } else if (videoDur > requiredDur + 0.25) {
    const ratio = requiredDur / videoDur;
    if (ratio >= 0.6 && ratio <= 1.6) {
      slowFactor = ratio;
    }
  }

  const adjustedAudioDur = audioDur / tempo;
  const stretchedVideoDur = videoDur * slowFactor;
  const totalNeededForVoice = opts.leadInSec + adjustedAudioDur + opts.tailSilenceSec;
  const finalClipDur = Math.max(stretchedVideoDur, totalNeededForVoice);
  const extraFreezePad = Math.max(0, finalClipDur - stretchedVideoDur);
  const syncAction: 'none' | 'retime' | 'pad' =
    Math.abs(slowFactor - 1.0) > 0.005 ? 'retime' : extraFreezePad > 0.03 ? 'pad' : 'none';
  opts.onLog?.(`SYNC video=${videoDur.toFixed(3)} audio=${audioDur.toFixed(3)} action=${syncAction}`);

  // Skip per-segment loudnorm (which adds lookahead latency & clips trailing syllables); limit cleanly on final MP4
  const needsTempo = Math.abs(tempo - 1.0) > 0.015;
  const buildAChain = (useRubberband: boolean): string[] => {
    const chain: string[] = ['aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo'];
    if (needsTempo) {
      chain.push(
        useRubberband
          ? `rubberband=tempo=${tempo.toFixed(4)}:pitch=1.0000:formant=preserved:transients=crisp:detector=compound:phase=laminar`
          : buildAtempoFilterChain(tempo)
      );
    }
    const delayMs = Math.round(opts.leadInSec * 1000);
    if (delayMs > 0) {
      chain.push(`adelay=${delayMs}|${delayMs}`);
    }
    chain.push(`apad=whole_dur=${finalClipDur.toFixed(3)}`);
    chain.push(`atrim=0:${finalClipDur.toFixed(3)}`, 'asetpts=PTS-STARTPTS');
    if (!isMkv) {
      chain.push('alimiter=limit=0.95');
    }
    chain.push('aresample=44100');
    return chain;
  };

  const canStreamCopyVideo =
    !needsResize &&
    Math.abs(slowFactor - 1.0) <= 0.002 &&
    extraFreezePad <= 0.03;

  const vChain = [
    ...(needsResize
      ? [`scale=${targetW}:${targetH}:force_original_aspect_ratio=decrease,pad=${targetW}:${targetH}:(ow-iw)/2:(oh-ih)/2`]
      : []),
    `setpts=${slowFactor.toFixed(6)}*PTS`,
    `fps=${targetFps}`,
    ...(extraFreezePad > 0.03
      ? [`tpad=stop_mode=clone:stop_duration=${(extraFreezePad + 0.04).toFixed(3)}`]
      : []),
    'format=yuv420p',
    'setsar=1',
  ];

  const ffmpegTimeoutMs = Math.max(240000, Math.round(finalClipDur * 5000));

  const runMux = (useRubberband: boolean, copyVideo: boolean) =>
    execFileAsync(
      'ffmpeg',
      copyVideo
        ? [
            '-y', '-nostats', '-loglevel', 'warning',
            '-i', opts.videoPath,
            '-i', audioPath,
            '-filter_complex', `[1:a]${buildAChain(useRubberband).join(',')}[a]`,
            '-map', '0:v:0',
            '-map', '[a]',
            '-c:v', 'copy',
            ...audioOnlyArgs,
            opts.outPath,
          ]
        : [
            '-y', '-nostats', '-loglevel', 'warning',
            '-i', opts.videoPath,
            '-i', audioPath,
            '-filter_complex', `[0:v]${vChain.join(',')}[v];[1:a]${buildAChain(useRubberband).join(',')}[a]`,
            '-map', '[v]',
            '-map', '[a]',
            ...encodeArgs,
            opts.outPath,
          ],
      { timeout: ffmpegTimeoutMs, maxBuffer: 16 * 1024 * 1024, env: ffEnv }
    );

  try {
    await runMux(true, canStreamCopyVideo);
  } catch (err) {
    if (canStreamCopyVideo) {
      try {
        await runMux(true, false);
      } catch (innerErr) {
        if (needsTempo) {
          await runMux(false, false);
        } else {
          throw innerErr;
        }
      }
    } else if (needsTempo) {
      await runMux(false, false);
    } else {
      throw err;
    }
  }

  return (await probeMediaDurationSec(opts.outPath)) || finalClipDur;
}

export async function muxSyncedLessonAndOutro(opts: {
  mp4Path: string;
  outroMp4Path?: string;
  lessonWav: Buffer;
  outroWav?: Buffer;
  onLog?: (line: string) => void;
}): Promise<{ success: boolean; durationSec?: number; mainDurationSec?: number; error?: string }> {
  const tmpId = crypto.randomUUID().slice(0, 8);
  const lessonWavPath = `${opts.mp4Path}.${tmpId}.lesson.wav`;
  const outroWavPath = `${opts.mp4Path}.${tmpId}.outro.wav`;
  const hasOutro = Boolean(opts.outroMp4Path);
  const syncedMainPath = `${opts.mp4Path}.${tmpId}.main.${hasOutro ? 'mkv' : 'mp4'}`;
  const syncedOutroPath = `${opts.mp4Path}.${tmpId}.outro_sync.mkv`;
  const combinedPath = `${opts.mp4Path}.${tmpId}.final.mp4`;
  const ffEnv = { PATH: RUNTIME_PATH };
  const tempFiles: string[] = [lessonWavPath, outroWavPath, syncedMainPath, syncedOutroPath, combinedPath];
  let succeeded = false;

  try {
    await fs.writeFile(lessonWavPath, opts.lessonWav);
    const [mainDims, mainFps] = await Promise.all([
      probeVideoDimensions(opts.mp4Path),
      probeVideoFps(opts.mp4Path),
    ]);

    const syncedMainDur = await syncSingleClipWithAudio({
      videoPath: opts.mp4Path,
      audioPath: lessonWavPath,
      outPath: syncedMainPath,
      leadInSec: 0,
      tailSilenceSec: 0,
      maxVisualSlowFactor: 4.0,
      minVoiceTempo: 1.0,
      maxVoiceTempo: 1.0,
      exactPartCSync: true,
      outputFormat: hasOutro ? 'mkv' : 'mp4',
      targetDims: mainDims,
      targetFps: mainFps,
      onLog: opts.onLog,
      label: 'Lesson',
    });

    if (opts.outroMp4Path) {
      let hasOutroAudio = false;
      if (opts.outroWav && opts.outroWav.length > 44) {
        await fs.writeFile(outroWavPath, opts.outroWav);
        hasOutroAudio = true;
      }

      await syncSingleClipWithAudio({
        videoPath: opts.outroMp4Path,
        audioPath: hasOutroAudio ? outroWavPath : undefined,
        outPath: syncedOutroPath,
        leadInSec: 0.16,
        tailSilenceSec: 0.40,
        maxVisualSlowFactor: 2.5,
        minVoiceTempo: 1.0,
        maxVoiceTempo: 1.0,
        outputFormat: 'mkv',
        targetDims: mainDims,
        targetFps: mainFps,
        onLog: opts.onLog,
        label: 'Outro',
      });

      await concatMkvClipsFast({
        clipPaths: [syncedMainPath, syncedOutroPath],
        outMp4Path: combinedPath,
        tempFiles,
        ffEnv,
        workPrefix: `${opts.mp4Path}.${tmpId}`,
      });

      await fs.rename(combinedPath, opts.mp4Path);
    } else {
      await fs.rename(syncedMainPath, opts.mp4Path);
    }

    succeeded = true;
    const finalDur = await probeMediaDurationSec(opts.mp4Path);
    return {
      success: true,
      durationSec: finalDur || undefined,
      mainDurationSec: syncedMainDur > 0 ? Number(syncedMainDur.toFixed(3)) : undefined,
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to mix synced voiceover audio into MP4.',
    };
  } finally {
    for (const f of tempFiles) {
      await fs.rm(f, { force: true }).catch(() => {});
    }
    if (succeeded && opts.outroMp4Path) {
      await fs.rm(opts.outroMp4Path, { force: true }).catch(() => {});
    }
  }
}

export async function muxVoiceoverOntoMp4(
  mp4Path: string,
  wavBuffer: Buffer,
  onLog?: (line: string) => void
): Promise<{ success: boolean; durationSec?: number; error?: string }> {
  return muxSyncedLessonAndOutro({
    mp4Path,
    lessonWav: wavBuffer,
    onLog,
  });
}

export async function muxSyncedSegmentedLessonAndOutro(opts: {
  mp4Path: string;
  outroMp4Path?: string;
  segmentTimeline: ManimRenderedSegment[];
  segmentWavs: Array<{ index: number; wavBuffer: Buffer }>;
  outroWav?: Buffer;
  onLog?: (line: string) => void;
}): Promise<{
  success: boolean;
  durationSec?: number;
  mainDurationSec?: number;
  segmentTimeline?: ManimRenderedSegment[];
  error?: string;
}> {
  const tmpId = crypto.randomUUID().slice(0, 8);
  const tempFiles: string[] = [];
  const ffEnv = { PATH: RUNTIME_PATH };
  let succeeded = false;

  try {
    const wavByIdx = new Map<number, Buffer>();
    for (const sw of opts.segmentWavs) {
      wavByIdx.set(sw.index, sw.wavBuffer);
    }

    const syncedSegmentPaths: string[] = [];
    const actualTimeline: ManimRenderedSegment[] = [];
    let runningCursorSec = 0;
    const [totalVideoDur, probedMainDims, mainFps] = await Promise.all([
      probeMediaDurationSec(opts.mp4Path),
      probeVideoDimensions(opts.mp4Path),
      probeVideoFps(opts.mp4Path),
    ]);
    const mainFpsInt = Math.max(10, Math.min(60, Math.round(mainFps || 30)));
    if (totalVideoDur <= 0) {
      throw new Error('Could not read rendered video duration for segmented sync.');
    }
    const mainDims = probedMainDims
      ? {
          width: probedMainDims.width % 2 === 0 ? probedMainDims.width : probedMainDims.width + 1,
          height: probedMainDims.height % 2 === 0 ? probedMainDims.height : probedMainDims.height + 1,
        }
      : null;

    const estimateWavDurFromBuffer = (buf?: Buffer): number => {
      if (!buf || buf.length <= 44) return 3.0;
      try {
        if (buf.subarray(0, 4).toString('ascii') === 'RIFF') {
          const byteRate = buf.readUInt32LE(28);
          if (byteRate > 0) {
            return Math.max(0.8, (buf.length - 44) / byteRate);
          }
        }
      } catch {
        // Fallback below
      }
      return 4.0;
    };

    const rawTimeline = [...opts.segmentTimeline].sort((a, b) => a.index - b.index);
    const orderedWavs = [...opts.segmentWavs].sort((a, b) => a.index - b.index);
    const timelineMap = new Map<number, ManimRenderedSegment>();
    for (const seg of rawTimeline) {
      timelineMap.set(seg.index, seg);
    }

    const hasMissingOrCollapsedSegments =
      orderedWavs.length > 0 &&
      (rawTimeline.length === 0 ||
        (rawTimeline[0]?.startSec ?? 0) > 0.35 ||
        orderedWavs.some((sw) => {
          const entry = timelineMap.get(sw.index);
          if (!entry) return true;
          return entry.endSec - entry.startSec < 0.15;
        }));

    let orderedTimeline: ManimRenderedSegment[] = rawTimeline;
    if (hasMissingOrCollapsedSegments && orderedWavs.length > 0) {
      opts.onLog?.(
        `[Sync] Reconciling ${orderedWavs.length} voiceover segments across full ${totalVideoDur.toFixed(1)}s lesson so middle steps remain narrated...`
      );
      const weights = orderedWavs.map((sw) => estimateWavDurFromBuffer(sw.wavBuffer));
      const weightSum = weights.reduce((acc, w) => acc + w, 0) || orderedWavs.length;
      let cursor = 0;
      orderedTimeline = orderedWavs.map((sw, idx) => {
        const isLast = idx === orderedWavs.length - 1;
        const share = isLast
          ? Math.max(0.25, totalVideoDur - cursor)
          : Math.max(0.25, (weights[idx] / weightSum) * totalVideoDur);
        const start = cursor;
        const end = isLast ? totalVideoDur : Math.min(totalVideoDur - 0.25 * (orderedWavs.length - 1 - idx), start + share);
        cursor = end;
        return {
          index: sw.index,
          startSec: Number(start.toFixed(3)),
          endSec: Number(end.toFixed(3)),
        };
      });
    }

    const willConcatMultipleClips = orderedTimeline.length + (opts.outroMp4Path ? 1 : 0) > 1;
    const intermediateFmt: 'mkv' | 'mp4' = willConcatMultipleClips ? 'mkv' : 'mp4';
    const segSyncCacheable = process.env.MATHMOTION_RENDER_CACHE !== '0';
    let syncCacheHits = 0;
    let syncCacheMisses = 0;
    const dimsCacheTag = mainDims ? `${mainDims.width}x${mainDims.height}` : 'auto';

    for (let i = 0; i < orderedTimeline.length; i++) {
      const seg = orderedTimeline[i];
      const nextSeg = orderedTimeline[i + 1];
      const startSec = Math.max(0, seg.startSec);
      const endSec = nextSeg
        ? Math.min(totalVideoDur, Math.max(startSec + 0.15, nextSeg.startSec))
        : totalVideoDur;
      const sliceDur = Math.max(0.2, endSec - startSec);

      const rawSlicePath = `${opts.mp4Path}.${tmpId}.seg${seg.index}.raw.mp4`;
      const syncedSlicePath = `${opts.mp4Path}.${tmpId}.seg${seg.index}.sync.${intermediateFmt}`;
      tempFiles.push(rawSlicePath, syncedSlicePath);

      // Dual-seek (coarse before -i, frame-accurate after -i) avoids keyframe-snapped cuts at segment bounds
      const coarseSeekSec = Math.max(0, startSec - 2.0);
      const fineSeekSec = startSec - coarseSeekSec;
      const seekArgs =
        coarseSeekSec > 0.05
          ? ['-ss', coarseSeekSec.toFixed(4), '-i', opts.mp4Path, '-ss', fineSeekSec.toFixed(4)]
          : ['-i', opts.mp4Path, '-ss', startSec.toFixed(4)];

      await execFileAsync(
        'ffmpeg',
        [
          '-y', '-nostats', '-loglevel', 'warning',
          ...seekArgs,
          '-t', sliceDur.toFixed(4),
          '-vf', mainDims
            ? `fps=${mainFpsInt},scale=${mainDims.width}:${mainDims.height},format=yuv420p,setsar=1`
            : `fps=${mainFpsInt},format=yuv420p,setsar=1`,
          '-c:v', 'libx264',
          '-profile:v', 'main',
          '-pix_fmt', 'yuv420p',
          '-preset', 'veryfast',
          '-crf', '18',
          '-an',
          rawSlicePath,
        ],
        { timeout: 180000, maxBuffer: 16 * 1024 * 1024, env: ffEnv }
      );

      const segWavBuf = wavByIdx.get(seg.index);
      const leadInSec = i === 0 ? 0.22 : 0.14;
      const tailSilenceSec = i === orderedTimeline.length - 1 ? 0.45 : 0.25;

      let syncedSliceDur = 0;
      let syncCacheKey = '';
      if (segSyncCacheable) {
        const rawSliceHash = await sha256File(rawSlicePath);
        const wavHash = segWavBuf && segWavBuf.length > 44 ? sha256Buffer(segWavBuf) : 'silent';
        syncCacheKey = computeRenderCacheKey([
          'seg-sync-v4',
          dimsCacheTag,
          String(mainFpsInt),
          rawSliceHash,
          wavHash,
          leadInSec.toFixed(2),
          tailSilenceSec.toFixed(2),
          intermediateFmt,
        ]);
        const cachedSynced = await readSyncedSegmentCache(syncCacheKey, intermediateFmt);
        if (cachedSynced) {
          await fs.copyFile(cachedSynced.filePath, syncedSlicePath);
          syncedSliceDur = cachedSynced.durationSec;
          syncCacheHits++;
        }
      }

      if (syncedSliceDur <= 0) {
        let segWavPath: string | undefined;
        if (segWavBuf && segWavBuf.length > 44) {
          segWavPath = `${opts.mp4Path}.${tmpId}.seg${seg.index}.wav`;
          tempFiles.push(segWavPath);
          await fs.writeFile(segWavPath, segWavBuf);
        }

        syncedSliceDur = await syncSingleClipWithAudio({
          videoPath: rawSlicePath,
          audioPath: segWavPath,
          outPath: syncedSlicePath,
          leadInSec,
          tailSilenceSec,
          maxVisualSlowFactor: 4.0,
          minVoiceTempo: 1.0,
          maxVoiceTempo: 1.0,
          outputFormat: intermediateFmt,
          targetDims: mainDims,
          targetFps: mainFpsInt,
          onLog: opts.onLog,
          label: `Scene ${seg.index + 1}`,
        });
        syncCacheMisses++;
        if (segSyncCacheable && syncCacheKey) {
          await writeSyncedSegmentCache({
            syncKey: syncCacheKey,
            ext: intermediateFmt,
            sourcePath: syncedSlicePath,
            durationSec: syncedSliceDur,
            jobId: tmpId,
          });
        }
      }

      actualTimeline.push({
        index: seg.index,
        startSec: Number(runningCursorSec.toFixed(3)),
        endSec: Number((runningCursorSec + syncedSliceDur).toFixed(3)),
      });
      runningCursorSec += syncedSliceDur;
      syncedSegmentPaths.push(syncedSlicePath);
    }

    if (syncCacheHits > 0) {
      opts.onLog?.(
        `[Cache] Audio-sync cache: reused ${syncCacheHits}/${orderedTimeline.length} unchanged synced segment(s), processed ${syncCacheMisses}.`
      );
    }

    if (syncedSegmentPaths.length === 0) {
      throw new Error('No timeline segments were available for audio sync.');
    }

    let syncedOutroPath: string | undefined;
    if (opts.outroMp4Path) {
      syncedOutroPath = `${opts.mp4Path}.${tmpId}.outro_sync.${intermediateFmt}`;
      tempFiles.push(syncedOutroPath);
      let outroWavPath: string | undefined;
      if (opts.outroWav && opts.outroWav.length > 44) {
        outroWavPath = `${opts.mp4Path}.${tmpId}.outro.wav`;
        tempFiles.push(outroWavPath);
        await fs.writeFile(outroWavPath, opts.outroWav);
      }
      await syncSingleClipWithAudio({
        videoPath: opts.outroMp4Path,
        audioPath: outroWavPath,
        outPath: syncedOutroPath,
        leadInSec: 0.16,
        tailSilenceSec: 0.40,
        maxVisualSlowFactor: 2.5,
        minVoiceTempo: 1.0,
        maxVoiceTempo: 1.0,
        outputFormat: intermediateFmt,
        targetDims: mainDims,
        targetFps: mainFpsInt,
        onLog: opts.onLog,
        label: 'Outro',
      });
    }

    const allClips = syncedOutroPath ? [...syncedSegmentPaths, syncedOutroPath] : syncedSegmentPaths;
    if (allClips.length === 1) {
      await fs.rename(allClips[0], opts.mp4Path);
    } else {
      const combinedPath = `${opts.mp4Path}.${tmpId}.final.mp4`;
      tempFiles.push(combinedPath);
      await concatMkvClipsFast({
        clipPaths: allClips,
        outMp4Path: combinedPath,
        tempFiles,
        ffEnv,
        workPrefix: `${opts.mp4Path}.${tmpId}`,
      });
      await fs.rename(combinedPath, opts.mp4Path);
    }

    succeeded = true;
    const finalDur = await probeMediaDurationSec(opts.mp4Path);
    return {
      success: true,
      durationSec: finalDur || undefined,
      mainDurationSec: runningCursorSec > 0 ? Number(runningCursorSec.toFixed(3)) : undefined,
      segmentTimeline: actualTimeline,
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to sync segmented voiceover with scenes.',
    };
  } finally {
    for (const f of tempFiles) {
      await fs.rm(f, { force: true }).catch(() => {});
    }
    if (succeeded && opts.outroMp4Path) {
      await fs.rm(opts.outroMp4Path, { force: true }).catch(() => {});
    }
  }
}

export async function muxPreciseMarkVoiceover(opts: {
  mp4Path: string;
  outroMp4Path?: string;
  sceneMarks: ManimSceneMark[];
  sentenceWavsByBlock: Array<{
    blockIndex: number;
    sentences: Array<{
      sentenceIndex: number;
      text: string;
      wavBuffer: Buffer;
    }>;
  }>;
  outroWav?: Buffer;
  onLog?: (line: string) => void;
}): Promise<{
  success: boolean;
  durationSec?: number;
  mainDurationSec?: number;
  placedSentences?: Array<{ blockIndex: number; sentenceIndex: number; startSec: number; durationSec: number }>;
  error?: string;
}> {
  const ffEnv = { PATH: RUNTIME_PATH };
  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mm-precise-sync-'));
  let succeeded = false;

  try {
    const [mainVideoDur, mainDims] = await Promise.all([
      probeMediaDurationSec(opts.mp4Path),
      probeVideoDimensions(opts.mp4Path),
    ]);
    if (mainVideoDur <= 0) {
      throw new Error('Could not read rendered video duration for two-pass mark sync.');
    }

    const sortedBlocks = [...opts.sentenceWavsByBlock].sort((a, b) => a.blockIndex - b.blockIndex);
    const marksSorted = [...opts.sceneMarks].sort((a, b) => a.timeSec - b.timeSec);

    const items: Array<{
      blockIndex: number;
      sentenceIndex: number;
      wavPath: string;
      durationSec: number;
      startSec: number;
    }> = [];

    let prevEnd = 0;
    for (const blk of sortedBlocks) {
      const blkMarks = marksSorted.filter((m) => m.blockIndex === blk.blockIndex);
      const sents = [...blk.sentences].sort((a, b) => a.sentenceIndex - b.sentenceIndex);
      for (let i = 0; i < sents.length; i++) {
        const s = sents[i];
        if (!s.wavBuffer || s.wavBuffer.length <= 44) continue;
        const wavPath = path.join(workDir, `b${blk.blockIndex}_s${s.sentenceIndex}.wav`);
        await fs.writeFile(wavPath, s.wavBuffer);
        const dur = (await probeWavBufferDurationWithFfprobe(s.wavBuffer).catch(() => 0)) || 2.0;

        const matchedMark =
          blkMarks.find((m) => m.sentenceIndex === s.sentenceIndex) ??
          blkMarks.find((m) => m.k === s.sentenceIndex + 1) ??
          blkMarks[i] ??
          (s.sentenceIndex === 0 ? marksSorted.find((m) => m.k === blk.blockIndex + 1 && m.blockIndex === undefined) : undefined);

        const targetStart = matchedMark ? Math.max(0, matchedMark.timeSec) : prevEnd + 0.04;
        const startSec = Number(Math.max(prevEnd > 0 ? prevEnd + 0.04 : 0, targetStart).toFixed(3));
        items.push({
          blockIndex: blk.blockIndex,
          sentenceIndex: s.sentenceIndex,
          wavPath,
          durationSec: Number(dur.toFixed(3)),
          startSec,
        });
        prevEnd = startSec + dur;
      }
    }

    if (items.length === 0) {
      return { success: false, error: 'No voiced sentences available for two-pass placement.' };
    }

    const totalAudioDur = Math.max(mainVideoDur, prevEnd + 0.35);
    // Mix in stems of 30 inputs cleanly
    const stemFiles: string[] = [];
    const CHUNK = 30;
    for (let startIdx = 0; startIdx < items.length; startIdx += CHUNK) {
      const batch = items.slice(startIdx, startIdx + CHUNK);
      const stemPath = path.join(workDir, `stem_${stemFiles.length}.wav`);
      const args: string[] = ['-y', '-nostats', '-loglevel', 'warning'];
      const filters: string[] = [];
      const labels: string[] = [];
      filters.push(`anullsrc=r=44100:cl=stereo:d=${totalAudioDur.toFixed(3)}[sbase]`);
      labels.push('[sbase]');
      batch.forEach((it, bi) => {
        args.push('-i', it.wavPath);
        const delayMs = Math.max(0, Math.round(it.startSec * 1000));
        filters.push(
          `[${bi}:a]aformat=sample_rates=44100:channel_layouts=stereo,adelay=${delayMs}|${delayMs}[b${bi}]`
        );
        labels.push(`[b${bi}]`);
      });
      filters.push(`${labels.join('')}amix=inputs=${labels.length}:duration=first:normalize=0[sout]`);
      args.push('-filter_complex', filters.join(';'), '-map', '[sout]', '-c:a', 'pcm_s16le', stemPath);
      await execFileAsync('ffmpeg', args, { timeout: 180000, maxBuffer: 16 * 1024 * 1024, env: ffEnv });
      stemFiles.push(stemPath);
    }

    const finalLessonWavPath = path.join(workDir, 'lesson_precise.wav');
    if (stemFiles.length === 1) {
      await fs.copyFile(stemFiles[0], finalLessonWavPath);
    } else {
      const mArgs: string[] = ['-y', '-nostats', '-loglevel', 'warning'];
      const mLabels: string[] = [];
      stemFiles.forEach((sp, idx) => {
        mArgs.push('-i', sp);
        mLabels.push(`[${idx}:a]`);
      });
      mArgs.push(
        '-filter_complex',
        `${mLabels.join('')}amix=inputs=${stemFiles.length}:duration=longest:normalize=0[aout]`,
        '-map',
        '[aout]',
        '-c:a',
        'pcm_s16le',
        finalLessonWavPath
      );
      await execFileAsync('ffmpeg', mArgs, { timeout: 180000, maxBuffer: 16 * 1024 * 1024, env: ffEnv });
    }

    const muxedMainPath = path.join(workDir, 'main_precise.mp4');
    const padSec = Math.max(0, totalAudioDur - mainVideoDur);
    if (padSec > 0.15) {
      const scaleW = mainDims ? (mainDims.width % 2 === 0 ? mainDims.width : mainDims.width + 1) : 0;
      const scaleH = mainDims ? (mainDims.height % 2 === 0 ? mainDims.height : mainDims.height + 1) : 0;
      const vf = [
        scaleW > 0 && scaleH > 0 ? `scale=${scaleW}:${scaleH}` : '',
        `tpad=stop_mode=clone:stop_duration=${padSec.toFixed(3)}`,
        'format=yuv420p',
      ]
        .filter(Boolean)
        .join(',');
      await execFileAsync(
        'ffmpeg',
        [
          '-y', '-nostats', '-loglevel', 'warning',
          '-i', opts.mp4Path,
          '-i', finalLessonWavPath,
          '-vf', vf,
          '-map', '0:v', '-map', '1:a',
          '-c:v', 'libx264', '-profile:v', 'main', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '19',
          '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart',
          muxedMainPath,
        ],
        { timeout: 240000, maxBuffer: 16 * 1024 * 1024, env: ffEnv }
      );
    } else {
      await execFileAsync(
        'ffmpeg',
        [
          '-y', '-nostats', '-loglevel', 'warning',
          '-i', opts.mp4Path,
          '-i', finalLessonWavPath,
          '-map', '0:v', '-map', '1:a',
          '-c:v', 'copy',
          '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart',
          muxedMainPath,
        ],
        { timeout: 180000, maxBuffer: 16 * 1024 * 1024, env: ffEnv }
      );
    }

    const actualMainDur = (await probeMediaDurationSec(muxedMainPath).catch(() => totalAudioDur)) || totalAudioDur;

    if (opts.outroMp4Path && fsSync.existsSync(opts.outroMp4Path)) {
      const syncedOutroPath = path.join(workDir, 'outro_sync.mp4');
      let outroWavPath: string | undefined;
      if (opts.outroWav && opts.outroWav.length > 44) {
        outroWavPath = path.join(workDir, 'outro.wav');
        await fs.writeFile(outroWavPath, opts.outroWav);
      }
      const mainFps = await probeVideoFps(muxedMainPath);
      await syncSingleClipWithAudio({
        videoPath: opts.outroMp4Path,
        audioPath: outroWavPath,
        outPath: syncedOutroPath,
        leadInSec: 0.16,
        tailSilenceSec: 0.4,
        maxVisualSlowFactor: 2.5,
        minVoiceTempo: 1.0,
        maxVoiceTempo: 1.0,
        outputFormat: 'mp4',
        targetDims: mainDims,
        targetFps: mainFps,
        onLog: opts.onLog,
        label: 'Outro',
      });
      const joinedPath = path.join(workDir, 'final_joined.mp4');
      const concatTxt = path.join(workDir, 'concat.txt');
      await fs.writeFile(
        concatTxt,
        `file '${muxedMainPath.replace(/'/g, "'\\''")}'\nfile '${syncedOutroPath.replace(/'/g, "'\\''")}'\n`,
        'utf8'
      );
      await execFileAsync(
        'ffmpeg',
        ['-y', '-nostats', '-loglevel', 'warning', '-f', 'concat', '-safe', '0', '-i', concatTxt, '-c', 'copy', '-movflags', '+faststart', joinedPath],
        { timeout: 180000, maxBuffer: 16 * 1024 * 1024, env: ffEnv }
      );
      await fs.rename(joinedPath, opts.mp4Path);
    } else {
      await fs.rename(muxedMainPath, opts.mp4Path);
    }

    succeeded = true;
    opts.onLog?.(`[Precise Sync] Two-pass FFmpeg mux placed ${items.length} sentence clip(s) directly at scene marks.`);
    const finalDur = await probeMediaDurationSec(opts.mp4Path);
    return {
      success: true,
      durationSec: finalDur || undefined,
      mainDurationSec: Number(actualMainDur.toFixed(3)),
      placedSentences: items.map((it) => ({
        blockIndex: it.blockIndex,
        sentenceIndex: it.sentenceIndex,
        startSec: it.startSec,
        durationSec: it.durationSec,
      })),
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Two-pass precise mark sync failed.',
    };
  } finally {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
    if (succeeded && opts.outroMp4Path) {
      await fs.rm(opts.outroMp4Path, { force: true }).catch(() => {});
    }
  }
}

function buildAtempoFilterChain(speed: number): string {
  const filters: string[] = [];
  let rem = Math.min(4.0, Math.max(0.25, Number(speed) || 1.0));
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

export async function applyVideoSpeedFilter(opts: {
  sourceVideoUrlOrFilename: string;
  speedMultiplier: number;
}): Promise<{ jobId: string; videoUrl: string; mp4Path: string; durationSec?: number }> {
  const safeName = path.basename(opts.sourceVideoUrlOrFilename);
  const srcPath = path.join(MEDIA_DIR, safeName);
  await fs.access(srcPath);

  const clampedSpeed = Math.min(2.0, Math.max(0.5, Number(opts.speedMultiplier) || 1.0));
  const outJobId = crypto.randomUUID().slice(0, 12);
  const outPath = path.join(MEDIA_DIR, `${outJobId}.mp4`);
  const ffEnv = { PATH: RUNTIME_PATH };

  // Probe whether audio stream exists
  let hasAudio = false;
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=codec_type', '-of', 'default=noprint_wrappers=1:nokey=1', srcPath],
      { timeout: 10000, env: ffEnv }
    );
    hasAudio = stdout.trim().length > 0;
  } catch {
    hasAudio = false;
  }

  const srcFps = Math.max(10, Math.min(60, Math.round(await probeVideoFps(srcPath))));
  const ptsFactor = (1 / clampedSpeed).toFixed(5);
  const rubberbandChain = `rubberband=tempo=${clampedSpeed.toFixed(4)}:pitch=1.0000:formant=preserved:transients=crisp:detector=compound:phase=laminar`;
  const atempoChain = buildAtempoFilterChain(clampedSpeed);

  const buildSpeedArgs = (audioFilter: string) =>
    hasAudio
      ? [
          '-y',
          '-i', srcPath,
          '-vf', `setpts=${ptsFactor}*PTS,fps=${srcFps},format=yuv420p`,
          '-af', audioFilter,
          '-c:v', 'libx264',
          '-profile:v', 'main',
          '-pix_fmt', 'yuv420p',
          '-preset', 'veryfast',
          '-crf', '21',
          '-c:a', 'aac',
          '-b:a', '128k',
          '-ar', '44100',
          '-ac', '2',
          '-movflags', '+faststart',
          outPath,
        ]
      : [
          '-y',
          '-i', srcPath,
          '-vf', `setpts=${ptsFactor}*PTS,fps=${srcFps},format=yuv420p`,
          '-c:v', 'libx264',
          '-profile:v', 'main',
          '-pix_fmt', 'yuv420p',
          '-preset', 'veryfast',
          '-crf', '21',
          '-movflags', '+faststart',
          '-an',
          outPath,
        ];

  try {
    await execFileAsync('ffmpeg', buildSpeedArgs(rubberbandChain), { timeout: 180000, env: ffEnv });
  } catch {
    await execFileAsync('ffmpeg', buildSpeedArgs(atempoChain), { timeout: 180000, env: ffEnv });
  }
  const durationSec = (await probeMediaDurationSec(outPath)) || undefined;
  return {
    jobId: outJobId,
    videoUrl: `/api/media/${outJobId}.mp4`,
    mp4Path: outPath,
    durationSec,
  };
}

async function findGeneratedMp4(dir: string, expectedFilename?: string): Promise<string | null> {
  const candidates: Array<{ file: string; mtimeMs: number }> = [];
  async function walk(cur: string): Promise<string | null> {
    const entries = await fs.readdir(cur, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      const full = path.join(cur, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'partial_movie_files') continue;
        const exact = await walk(full);
        if (exact) return exact;
      } else if (entry.isFile() && entry.name.endsWith('.mp4')) {
        if (expectedFilename && entry.name === expectedFilename) {
          return full;
        }
        const st = await fs.stat(full).catch(() => null);
        if (st) candidates.push({ file: full, mtimeMs: st.mtimeMs });
      }
    }
    return null;
  }
  const exactMatch = await walk(dir);
  if (exactMatch) return exactMatch;
  if (expectedFilename) return null;
  candidates.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return candidates[0]?.file ?? null;
}

function getMaxConcurrentRenders(): number {
  return Math.max(1, Math.min(6, getRenderReliabilityConfig().MAX_PARALLEL_RENDERS || 2));
}

const TQDM_LINE_RE = /(?:Animation\s+\d+.*?\d+%\||\d+%\|[█▏▎▍▌▋▊▉\s]+\|)/;
const activeChildProcs = new Map<string, Set<ChildProcess>>();
const cancelledJobs = new Set<string>();
const activeRemoteAborts = new Map<string, AbortController>();

interface QueuedRenderEntry {
  externalJobId?: string;
  resolve: () => void;
  onQueueState?: (state: 'queued' | 'running', position?: number) => void;
}

let activeRenderCount = 0;
const renderWaitQueue: QueuedRenderEntry[] = [];

function notifyQueuePositions(): void {
  renderWaitQueue.forEach((entry, idx) => {
    entry.onQueueState?.('queued', idx + 1);
  });
}

async function acquireRenderSlot(
  externalJobId?: string,
  onQueueState?: (state: 'queued' | 'running', position?: number) => void
): Promise<boolean> {
  if (externalJobId && cancelledJobs.has(externalJobId)) return false;
  if (activeRenderCount < getMaxConcurrentRenders()) {
    activeRenderCount++;
    onQueueState?.('running');
    return true;
  }
  await new Promise<void>((resolve) => {
    renderWaitQueue.push({ externalJobId, resolve, onQueueState });
    notifyQueuePositions();
  });
  if (externalJobId && cancelledJobs.has(externalJobId)) {
    releaseRenderSlot();
    return false;
  }
  onQueueState?.('running');
  return true;
}

function releaseRenderSlot(): void {
  activeRenderCount = Math.max(0, activeRenderCount - 1);
  const maxConcurrent = getMaxConcurrentRenders();
  while (renderWaitQueue.length > 0 && activeRenderCount < maxConcurrent) {
    const next = renderWaitQueue.shift()!;
    if (next.externalJobId && cancelledJobs.has(next.externalJobId)) {
      next.resolve();
      continue;
    }
    activeRenderCount++;
    next.resolve();
    notifyQueuePositions();
    break;
  }
}

function trackJobProc(externalJobId: string | undefined, proc: ChildProcess): void {
  if (!externalJobId) return;
  let set = activeChildProcs.get(externalJobId);
  if (!set) {
    set = new Set();
    activeChildProcs.set(externalJobId, set);
  }
  set.add(proc);
  proc.on('close', () => {
    set?.delete(proc);
    if (set && set.size === 0) activeChildProcs.delete(externalJobId);
  });
}

function killProcessTree(proc: ChildProcess): void {
  try {
    if (proc.pid && process.platform !== 'win32') {
      process.kill(-proc.pid, 'SIGKILL');
    } else {
      proc.kill('SIGKILL');
    }
  } catch {
    try {
      proc.kill('SIGKILL');
    } catch {
      // Already exited
    }
  }
}

export function cancelManimJob(externalJobId: string): boolean {
  if (!externalJobId) return false;
  cancelledJobs.add(externalJobId);
  const procs = activeChildProcs.get(externalJobId);
  if (procs) {
    for (const p of procs) killProcessTree(p);
    activeChildProcs.delete(externalJobId);
  }
  const abortCtrl = activeRemoteAborts.get(externalJobId);
  if (abortCtrl) {
    abortCtrl.abort();
    activeRemoteAborts.delete(externalJobId);
  }
  for (let i = renderWaitQueue.length - 1; i >= 0; i--) {
    if (renderWaitQueue[i].externalJobId === externalJobId) {
      const removed = renderWaitQueue.splice(i, 1)[0];
      removed.resolve();
    }
  }
  notifyQueuePositions();
  return true;
}

const MKTEXFMT_NOISE_RE =
  /^(?:kpathsea:\s*Running mktexfmt|mktexfmt\s|This is pdfTeX|restricted \\write18|entering extended mode|\(?\/usr\/share\/texlive\/|\.?\/texsys\.aux|\\@currdir|Assuming \\openin|Defining UNIX\/DOS|catcodes,|LaTeX2e <|Local config file|=== Don't modify|={10,}|Beginning to dump|\(preloaded format=|\d+ strings of total|\d+ memory locations|\d+ multiletter|\\font\\|\d+ words of font|\d+ hyphenation|Hyphenation trie|\s+\d+ (?:for language|words of|indirect objects)|No pages of output|Transcript written on latex\.log|l-files\.ltx\)|[a-z0-9._-]+\.(?:cfg|ltx|def|fd|dfu|tex)\b|\s*\)\s*\)*$)/i;

export function collapseAndCapLogs(lines: string[], maxLines = 300): string[] {
  const entries: Array<{ text: string; key: string; count: number }> = [];
  const warningKeyIdx = new Map<string, number>();
  let sawTexFormatNotice = false;

  for (const raw of lines) {
    const rawTrimmed = raw.trimEnd();
    if (!rawTrimmed.trim()) continue;

    // Preserve any existing repeat multiplier from incremental merges
    const existingMult = rawTrimmed.match(/^(.*?)\s+\(x\s+([\d,]+)\)$/);
    const baseLine = existingMult ? existingMult[1] : rawTrimmed;
    const baseCount = existingMult ? Math.max(1, Number(existingMult[2].replace(/,/g, '')) || 1) : 1;

    const untagged = baseLine.trim().replace(/^\[(?:stdout|stderr)\]\s*/i, '');
    if (MKTEXFMT_NOISE_RE.test(untagged)) {
      if (!sawTexFormatNotice) {
        sawTexFormatNotice = true;
        entries.push({ text: '[TeX] Prepared LaTeX format cache.', key: '__tex__', count: 1 });
      }
      continue;
    }

    const collapsedText = collapseFontListsInLine(baseLine).text;
    const normKey = collapsedText.replace(/^(?:\[[^\]]+\]\s*)?(?:\d{2}\/\d{2}\/\d{2,4}\s+\d{2}:\d{2}:\d{2}\s+)?/, '').trim();

    if (TQDM_LINE_RE.test(collapsedText) && entries.length > 0 && TQDM_LINE_RE.test(entries[entries.length - 1].text)) {
      entries[entries.length - 1] = { text: collapsedText, key: normKey, count: 1 };
      continue;
    }

    const prev = entries[entries.length - 1];
    if (prev && prev.key === normKey) {
      prev.count += baseCount;
      continue;
    }

    const isWarningRepeat = /(?:WARNING\b|Font\s+.+?\s+not\s+in)/i.test(collapsedText);
    if (isWarningRepeat && warningKeyIdx.has(normKey)) {
      const idx = warningKeyIdx.get(normKey)!;
      entries[idx].count += baseCount;
      continue;
    }

    const nextIdx = entries.length;
    entries.push({ text: collapsedText, key: normKey, count: baseCount });
    if (isWarningRepeat) {
      warningKeyIdx.set(normKey, nextIdx);
    }
  }

  return entries
    .map((e) => (e.count > 1 ? `${e.text} (x ${e.count.toLocaleString('en-US')})` : e.text))
    .slice(-maxLines);
}

export async function dryRunManimScene(opts: {
  code: string;
  sceneName: string;
  orientation: '16:9' | '9:16';
  colorPalette?: PdfPaletteId;
  textScale?: number;
  objectScale?: number;
}): Promise<{
  success: boolean;
  error?: string;
  logs: string;
  durationMs: number;
  skipped?: boolean;
}> {
  const startedAt = Date.now();
  if (process.env.MANIM_RENDERER_URL) {
    const baseUrl = process.env.MANIM_RENDERER_URL.replace(/\/$/, '');
    for (let attempt = 0; attempt < 2; attempt++) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 30000);
      try {
        const resp = await fetch(`${baseUrl}/dry-run`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: ctrl.signal,
          body: JSON.stringify({
            code: opts.code,
            sceneName: opts.sceneName,
            orientation: opts.orientation,
            colorPalette: opts.colorPalette,
            textScale: opts.textScale ?? 1.0,
            objectScale: opts.objectScale ?? 1.0,
          }),
        });
        clearTimeout(timer);
        if ((resp.status === 502 || resp.status === 503) && attempt === 0) {
          await new Promise((r) => setTimeout(r, 1000));
          continue;
        }
        if (!resp.ok) {
          return { success: true, logs: '', durationMs: Date.now() - startedAt, skipped: true };
        }
        const data = (await resp.json()) as { success: boolean; error?: string; logs?: string };
        return {
          success: Boolean(data.success),
          error: data.error ? extractConciseManimError(data.error) : undefined,
          logs: data.logs || '',
          durationMs: Date.now() - startedAt,
        };
      } catch {
        clearTimeout(timer);
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 800));
          continue;
        }
        return { success: true, logs: '', durationMs: Date.now() - startedAt, skipped: true };
      }
    }
  }

  const envReady = await ensureManimInstalled();
  if (!envReady) {
    return { success: true, logs: '', durationMs: Date.now() - startedAt, skipped: true };
  }

  const sec = validatePythonSecurity(opts.code);
  if (!sec.safe) {
    return {
      success: false,
      error: sec.reason || 'Security check rejected script.',
      logs: '',
      durationMs: Date.now() - startedAt,
    };
  }

  const dryDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mm-dry-'));
  const mediaOutDir = path.join(dryDir, 'media');
  try {
    await fs.mkdir(path.join(dryDir, '.mpl'), { recursive: true });
    await linkSharedManimCaches(mediaOutDir);
    const helperSrc = path.resolve(process.cwd(), 'manim_helpers', 'cdc_math_lib.py');
    try {
      await fs.copyFile(helperSrc, path.join(dryDir, 'cdc_math_lib.py'));
    } catch {
      // Optional
    }

    let runnableSource = rewriteManimSlidesImports(rewriteManimVoiceoverImports(normalizeUserPythonCode(opts.code)));
    if (!/\bcdc_math_lib\b/.test(runnableSource)) {
      if (/^[ \t]*from\s+manim\s+import\s+\*[^\n]*$/m.test(runnableSource)) {
        runnableSource = runnableSource.replace(
          /^([ \t]*from\s+manim\s+import\s+\*[ \t]*)(#.*)?$/m,
          '$1; import cdc_math_lib as _mm_cdc_lib $2'
        );
      } else if (/^[ \t]*import\s+manim\b[^\n]*$/m.test(runnableSource)) {
        runnableSource = runnableSource.replace(
          /^([ \t]*import\s+manim\b[^\n#]*)(#.*)?$/m,
          '$1; import cdc_math_lib as _mm_cdc_lib $2'
        );
      } else {
        runnableSource = `${runnableSource.trimEnd()}\nimport cdc_math_lib as _mm_cdc_lib\n`;
      }
    }

    const { frameScale: dryFrameScale, frameWidth: dryFrameWidth, frameHeight: dryFrameHeight } =
      computeScaledFrameSize(opts.orientation, opts.textScale, opts.objectScale);
    const dryResSpec = getResolutionSpec('480p', opts.orientation);
    const resolvedPalette = opts.colorPalette ? normalizePaletteId(opts.colorPalette) : undefined;
    runnableSource =
      runnableSource.trimEnd() +
      `

# --- MathMotion Studio Palette & Size Regulators ---
try:
    import cdc_math_lib as _mm_reg_lib
    _mm_reg_lib._mm_install_visual_regulators(
        globals().get(${JSON.stringify(opts.sceneName)}),
        palette_id=${JSON.stringify(resolvedPalette || '')},
        frame_scale=${dryFrameScale.toFixed(3)},
        frame_scale_applied_in_cfg=True,
        watermark_enabled=False,
        target_orientation=${JSON.stringify(opts.orientation)},
        target_pixel_width=${dryResSpec.width},
        target_pixel_height=${dryResSpec.height},
        target_frame_width=${dryFrameWidth},
        target_frame_height=${dryFrameHeight},
    )
except Exception:
    import traceback as _mm_tb
    _mm_tb.print_exc()
`;

    const scriptPath = path.join(dryDir, 'scene.py');
    await fs.writeFile(scriptPath, runnableSource, 'utf8');

    const manimCfg = `[CLI]\npixel_width = ${dryResSpec.width}\npixel_height = ${dryResSpec.height}\nframe_width = ${dryFrameWidth}\nframe_height = ${dryFrameHeight}\n`;
    await fs.writeFile(path.join(dryDir, 'manim.cfg'), manimCfg, 'utf8');

    const args = [
      'render',
      ...MANIM_QUIET_FLAGS,
      '--dry_run',
      '--fps',
      '1',
      '--disable_caching',
      '--media_dir',
      mediaOutDir,
      scriptPath,
      opts.sceneName,
    ];

    const esc = String.fromCharCode(27);
    const bell = String.fromCharCode(7);
    const ansiCsiRe = new RegExp(`${esc}\\[[0-9;?]*[A-Za-z]`, 'g');
    const ansiOscRe = new RegExp(`${esc}\\][^${bell}]*${bell}`, 'g');
    const cleanTerminalLine = (raw: string): string =>
      raw.replace(ansiOscRe, '').replace(ansiCsiRe, '').trimEnd();

    const logs: string[] = [];
    const exitCode = await new Promise<number>((resolve) => {
      const proc = spawn(getManimBin(), args, {
        cwd: dryDir,
        env: buildSanitizedEnv(dryDir),
        detached: process.platform !== 'win32',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      const timer = setTimeout(() => {
        logs.push('[Dry-Run] Pre-flight check timed out after 22s; proceeding to render.');
        killProcessTree(proc);
        resolve(0);
      }, 22000);

      let buf = '';
      const pushText = (chunk: Buffer) => {
        buf += chunk.toString('utf8');
        const parts = buf.split(TERMINAL_LINE_SPLIT_RE);
        buf = parts.pop() ?? '';
        for (const p of parts) {
          const cleaned = cleanTerminalLine(p).trim();
          if (cleaned && !isProgressNoise(cleaned)) logs.push(cleaned);
        }
      };
      proc.stdout.on('data', pushText);
      proc.stderr.on('data', pushText);
      proc.on('close', (code) => {
        clearTimeout(timer);
        const rem = cleanTerminalLine(buf).trim();
        if (rem && !isProgressNoise(rem)) logs.push(rem);
        resolve(code ?? 1);
      });
      proc.on('error', () => {
        clearTimeout(timer);
        resolve(1);
      });
    });

    const combined = collapseAndCapLogs(logs, 300).join('\n');
    if (exitCode === 0) {
      return { success: true, logs: combined, durationMs: Date.now() - startedAt };
    }
    return {
      success: false,
      error: extractConciseManimError(combined),
      logs: combined,
      durationMs: Date.now() - startedAt,
    };
  } finally {
    await fs.rm(dryDir, { recursive: true, force: true }).catch(() => {});
  }
}

export async function executeManimRender(opts: RenderOptions): Promise<RenderResult> {
  const jobId = crypto.randomUUID().slice(0, 12);
  const acquired = await acquireRenderSlot(opts.externalJobId, opts.onQueueState);
  if (!acquired) {
    return {
      success: false,
      cancelled: true,
      jobId,
      logs: '',
      error: 'Render cancelled while queued.',
    };
  }

  try {
    return await executeManimRenderUnqueued(jobId, opts);
  } finally {
    releaseRenderSlot();
    if (opts.externalJobId) {
      cancelledJobs.delete(opts.externalJobId);
      activeRemoteAborts.delete(opts.externalJobId);
    }
  }
}

function shouldSkipOutroForPreview(
  resolution: VideoResolution,
  separateOutro?: boolean
): boolean {
  return (
    resolution === '360p' &&
    !separateOutro &&
    process.env.MATHMOTION_PREVIEW_SKIP_OUTRO !== '0'
  );
}

async function executeManimRenderUnqueued(jobId: string, opts: RenderOptions): Promise<RenderResult> {
  const isFastPreview = Boolean(opts.fastPreview);
  const hasVoiceoverBlocks = scriptHasVoiceoverBlocks(opts.code);
  const hasPrecomputedVoDurations = Boolean(
    opts.voiceoverDurationsByText && Object.keys(opts.voiceoverDurationsByText).length > 0
  );
  // Part D: never speed-stretch or compress scripts that drive timing from VoiceoverTracker durations
  const fastSpeedFactor = isFastPreview && !hasVoiceoverBlocks && !hasPrecomputedVoDurations ? 0.5 : 1.0;
  // Never replace LaTeX MathTex/Tex with plain Unicode text in Fast Preview;
  // latex.fmt is pre-warmed and SVGs are cached cleanly in TEX_CACHE_DIR.
  const fastSkipLatex = false;
  const skipOutroForPreview = shouldSkipOutroForPreview(opts.resolution, opts.separateOutro);
  const effectiveIncludeOutro = !skipOutroForPreview && opts.includeBrandingOutro !== false;

  const resSpec = getResolutionSpec(opts.resolution, opts.orientation, opts.fps);
  const segAudioSumSec = opts.segmentTimingTargets
    ? opts.segmentTimingTargets.reduce((acc, s) => acc + Math.max(2, s.targetAudioDurSec), 0)
    : 0;
  const effectiveTargetSec = Math.max(opts.targetDurationSec || (isFastPreview ? 60 : 90), segAudioSumSec);
  const is3dScene = /\b(ThreeDScene|Polyhedron|Tetrahedron|Octahedron|Dodecahedron|Icosahedron|Sphere|Surface|Cone|Cylinder|Torus|ThreeDAxes)\b/.test(
    opts.code
  );
  const threeDMultiplier = is3dScene ? 1.6 : 1.0;
  const configuredTimeoutMs = (opts.timeoutSec ?? getRenderReliabilityConfig().RENDER_TIMEOUT_SEC) * 1000;
  const computedBudgetMs = Math.round(effectiveTargetSec * 4000 * resSpec.timeoutMultiplier * threeDMultiplier);
  const manimTimeoutMs = opts.timeoutSec
    ? Math.max(30000, Math.min(3600000, configuredTimeoutMs))
    : Math.max(60000, Math.min(3600000, Math.min(configuredTimeoutMs, Math.max(configuredTimeoutMs, computedBudgetMs))));

  // Remote Cloud Run renderer option with binary streaming + timeout + 502/503 retry
  if (process.env.MANIM_RENDERER_URL) {
    const baseUrl = process.env.MANIM_RENDERER_URL.replace(/\/$/, '');
    const remoteTimeoutMs = Math.max(
      manimTimeoutMs,
      Number.parseInt(process.env.MANIM_RENDERER_TIMEOUT_MS || '720000', 10) || 720000
    );
    const resolvedPalette = opts.colorPalette ? normalizePaletteId(opts.colorPalette) : undefined;
    // Watermark is applied once at the FFmpeg finalization stage (never inside Manim / remote chapters)
    const payload = {
      code: opts.code,
      sceneName: opts.sceneName,
      resolution: opts.resolution,
      fps: resSpec.fps,
      orientation: opts.orientation,
      colorPalette: resolvedPalette,
      textScale: opts.textScale ?? 1.0,
      objectScale: opts.objectScale ?? 1.0,
      fastPreviewSpeedFactor: fastSpeedFactor,
      fastPreviewSkipLatex: fastSkipLatex,
      includeBrandingOutro: effectiveIncludeOutro,
      segmentTimingTargets: opts.segmentTimingTargets,
      voiceoverDurationsByText: opts.voiceoverDurationsByText,
      voiceoverSegmentDurations: opts.voiceoverSegmentDurations,
      watermarkEnabled: false,
      watermarkText: '',
      watermarkOpacity: 0.55,
      watermarkSize: 'small',
      watermarkFloating: false,
      watermarkStartCorner: 'bottom_right',
      watermarkPhaseSec: 0,
      streamBinary: true,
    };

    for (let attempt = 0; attempt < 3; attempt++) {
      if (opts.externalJobId && cancelledJobs.has(opts.externalJobId)) {
        return { success: false, cancelled: true, jobId, logs: '', error: 'Render cancelled by user.' };
      }
      const ctrl = new AbortController();
      if (opts.externalJobId) activeRemoteAborts.set(opts.externalJobId, ctrl);
      const timeoutTimer = setTimeout(() => ctrl.abort(), remoteTimeoutMs);
      try {
        const resp = await fetch(`${baseUrl}/render`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: ctrl.signal,
          body: JSON.stringify(payload),
        });
        clearTimeout(timeoutTimer);

        if ((resp.status === 502 || resp.status === 503) && attempt < 2) {
          opts.onLog?.(`[Remote] Renderer returned HTTP ${resp.status}; retrying (${attempt + 1}/2)...`);
          await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
          continue;
        }

        const ctype = resp.headers.get('content-type') || '';
        if (ctype.includes('video/mp4') && resp.ok && resp.body) {
          await ensureStorageDirectories();
          await fs.mkdir(MEDIA_DIR, { recursive: true });
          const targetMp4 = path.join(MEDIA_DIR, `${jobId}.mp4`);
          const nodeReadable = Readable.fromWeb(resp.body as unknown as import('stream/web').ReadableStream);
          await pipeline(nodeReadable, fsSync.createWriteStream(targetMp4));
          const logsB64 = resp.headers.get('x-render-logs-b64') || '';
          const tlB64 = resp.headers.get('x-render-timeline-b64') || '';
          const slidesB64 = resp.headers.get('x-render-slides-b64') || '';
          const logs = logsB64 ? Buffer.from(logsB64, 'base64').toString('utf8') : '';
          let segmentTimeline: ManimRenderedSegment[] | undefined;
          if (tlB64) {
            try {
              const parsed = JSON.parse(Buffer.from(tlB64, 'base64').toString('utf8')) as ManimRenderedSegment[];
              if (Array.isArray(parsed) && parsed.length > 0) segmentTimeline = parsed;
            } catch {
              // Ignore
            }
          }
          let slideEvents: SlideEventRecord[] | undefined;
          if (slidesB64) {
            try {
              const parsedSlides = JSON.parse(Buffer.from(slidesB64, 'base64').toString('utf8')) as SlideEventRecord[];
              if (Array.isArray(parsedSlides) && parsedSlides.length > 0) slideEvents = parsedSlides;
            } catch {
              // Ignore
            }
          }
          const integrity = await verifyRenderedVideoIntegrity(targetMp4, opts.orientation);
          if (!integrity.ok) {
            await fs.rm(targetMp4, { force: true }).catch(() => {});
            return {
              success: false,
              jobId,
              logs,
              detailedLogs: logs,
              error: integrity.reason || 'Remote render output failed verification.',
            };
          }
          const durationSec = await probeMediaDurationSec(targetMp4);
          return {
            success: true,
            jobId,
            mp4Path: targetMp4,
            videoUrl: `/api/media/${jobId}.mp4`,
            durationSec: durationSec || undefined,
            segmentTimeline,
            slideEvents,
            logs,
            detailedLogs: logs,
          };
        }

        const data = (await resp.json()) as {
          success: boolean;
          videoBase64?: string;
          logs?: string;
          error?: string;
          segmentTimeline?: ManimRenderedSegment[];
          slideEvents?: SlideEventRecord[];
        };
        if (!data.success || !data.videoBase64) {
          return {
            success: false,
            jobId,
            logs: data.logs || '',
            detailedLogs: data.logs || '',
            error: extractConciseManimError(data.error || data.logs || 'Remote Manim renderer failed.'),
          };
        }
        await ensureStorageDirectories();
        await fs.mkdir(MEDIA_DIR, { recursive: true });
        const targetMp4 = path.join(MEDIA_DIR, `${jobId}.mp4`);
        await fs.writeFile(targetMp4, Buffer.from(data.videoBase64, 'base64'));
        const integrity = await verifyRenderedVideoIntegrity(targetMp4, opts.orientation);
        if (!integrity.ok) {
          await fs.rm(targetMp4, { force: true }).catch(() => {});
          return {
            success: false,
            jobId,
            logs: data.logs || '',
            detailedLogs: data.logs || '',
            error: integrity.reason || 'Remote render output failed verification.',
          };
        }
        const durationSec = await probeMediaDurationSec(targetMp4);
        return {
          success: true,
          jobId,
          mp4Path: targetMp4,
          videoUrl: `/api/media/${jobId}.mp4`,
          durationSec: durationSec || undefined,
          segmentTimeline: data.segmentTimeline,
          slideEvents: data.slideEvents,
          logs: data.logs || '',
          detailedLogs: data.logs || '',
        };
      } catch (err: unknown) {
        clearTimeout(timeoutTimer);
        if (opts.externalJobId && cancelledJobs.has(opts.externalJobId)) {
          return { success: false, cancelled: true, jobId, logs: '', error: 'Render cancelled by user.' };
        }
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
          continue;
        }
        return {
          success: false,
          jobId,
          logs: '',
          error: err instanceof Error ? err.message : 'Remote renderer request failed.',
        };
      }
    }
  }

  // Local isolated execution: ensure Manim CE + TeX exist (auto-installs if container restarted)
  const envReady = await ensureManimInstalled();
  if (!envReady) {
    return {
      success: false,
      jobId,
      logs: lastInstallError || '',
      error: lastInstallError || 'Manim rendering engine could not be initialized on the server.',
    };
  }

  // Pre-warm TeX latex.fmt outside the render timeout so LaTeX renders never stall on mktexfmt
  await ensureLatexFormatWarmed();

  const sec = validatePythonSecurity(opts.code);
  if (!sec.safe) {
    return {
      success: false,
      jobId,
      logs: '',
      error: `Security check rejected script: ${sec.reason}`,
    };
  }

  await ensureStorageDirectories();
  const jobDir = path.join(JOBS_ROOT, jobId);
  const resArg = resSpec.resArg;
  const {
    frameScale: frameScaleVal,
    frameWidth: scaledFrameWidth,
    frameHeight: scaledFrameHeight,
  } = computeScaledFrameSize(opts.orientation, opts.textScale, opts.objectScale);
  const resolvedPalette = opts.colorPalette ? normalizePaletteId(opts.colorPalette) : undefined;

  // Persistent partial-movie & exact-output cache produces clean watermark-free MP4s;
  // watermark settings are applied separately in the final FFmpeg pass cache.
  const configKey = crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        sceneName: opts.sceneName,
        resArg,
        fps: resSpec.fps,
        orientation: opts.orientation,
        palette: resolvedPalette || '',
        frameScale: frameScaleVal.toFixed(3),
        fastSpeedFactor: fastSpeedFactor.toFixed(2),
        fastSkipLatex,
      })
    )
    .digest('hex')
    .slice(0, 16);
  const fullKey = crypto
    .createHash('sha256')
    .update(
      `${configKey}:${opts.code}:${JSON.stringify(opts.segmentTimingTargets || [])}:${JSON.stringify(opts.voiceoverDurationsByText || {})}:${JSON.stringify(opts.voiceoverSegmentDurations || [])}:${JSON.stringify(opts.voiceoverTimingBlocks || {})}`
    )
    .digest('hex')
    .slice(0, 20);
  // Job-local media dir avoids parallel partial_movie_file_list races; durable cache lives in PARTIAL_MOVIE_CACHE_DIR
  const mediaOutDir = path.join(jobDir, 'media');
  const exactCacheMp4 = path.join(JOBS_ROOT, 'manim_cache', 'exact', `${fullKey}.mp4`);

  await fs.mkdir(MEDIA_DIR, { recursive: true });
  await fs.mkdir(jobDir, { recursive: true });
  await fs.mkdir(mediaOutDir, { recursive: true });
  await fs.mkdir(path.dirname(exactCacheMp4), { recursive: true });
  await fs.mkdir(path.join(jobDir, '.mpl'), { recursive: true });
  await linkSharedManimCaches(mediaOutDir);

  try {
    // Copy reusable Nepal CDC mathematical component library into job dir
    const helperSrc = path.resolve(process.cwd(), 'manim_helpers', 'cdc_math_lib.py');
    try {
      await fs.copyFile(helperSrc, path.join(jobDir, 'cdc_math_lib.py'));
    } catch {
      // Optional if helper doesn't exist
    }

    // Write per-sentence real TTS timing.json adjacent to scene.py for LessonScene.voiceover / fit_block / mark / wait_until_mark
    if (opts.voiceoverTimingBlocks && Object.keys(opts.voiceoverTimingBlocks).length > 0) {
      try {
        await fs.writeFile(
          path.join(jobDir, 'timing.json'),
          JSON.stringify({ version: 14, blocks: opts.voiceoverTimingBlocks }, null, 2),
          'utf8'
        );
      } catch {
        // Non-fatal; cdc_math_lib.py falls back to text-length estimates
      }
    }

    const scriptPath = path.join(jobDir, 'scene.py');
    const timelineJsonPath = path.join(jobDir, 'scene_timeline.json');
    const slideEventsJsonPath = path.join(jobDir, 'slide_events.json');
    const stageMetaJsonPath = path.join(jobDir, 'stage_meta.json');
    let runnableSource = rewriteManimSlidesImports(rewriteManimVoiceoverImports(normalizeUserPythonCode(opts.code)));
    if (!/\bcdc_math_lib\b/.test(runnableSource)) {
      if (/^[ \t]*from\s+manim\s+import\s+\*[^\n]*$/m.test(runnableSource)) {
        runnableSource = runnableSource.replace(
          /^([ \t]*from\s+manim\s+import\s+\*[ \t]*)(#.*)?$/m,
          '$1; import cdc_math_lib as _mm_cdc_lib $2'
        );
      } else if (/^[ \t]*import\s+manim\b[^\n]*$/m.test(runnableSource)) {
        runnableSource = runnableSource.replace(
          /^([ \t]*import\s+manim\b[^\n#]*)(#.*)?$/m,
          '$1; import cdc_math_lib as _mm_cdc_lib $2'
        );
      } else {
        runnableSource = `${runnableSource.trimEnd()}\nimport cdc_math_lib as _mm_cdc_lib\n`;
      }
    }

    const playCallCount = (runnableSource.match(/\bself\s*\.\s*play\s*\(/g) || []).length;
    const voDurJson = JSON.stringify(opts.voiceoverDurationsByText || {});
    const voSegDurJson = JSON.stringify(opts.voiceoverSegmentDurations || []);
    const regFooter = `


# --- MathMotion Studio Palette, Speed & Progress Regulators ---
try:
    import cdc_math_lib as _mm_reg_lib
    _mm_reg_lib._mm_install_visual_regulators(
        globals().get(${JSON.stringify(opts.sceneName)}),
        palette_id=${JSON.stringify(resolvedPalette || '')},
        frame_scale=${frameScaleVal.toFixed(3)},
        frame_scale_applied_in_cfg=True,
        fast_preview_speed_factor=${fastSpeedFactor.toFixed(3)},
        fast_preview_skip_latex=${fastSkipLatex ? 'True' : 'False'},
        total_plays_hint=${playCallCount},
        voiceover_durations=${voDurJson},
        voiceover_segment_durations=${voSegDurJson},
        watermark_enabled=False,
        watermark_text="",
        watermark_opacity=0.55,
        watermark_size="small",
        watermark_floating=False,
        watermark_start_corner="bottom_right",
        watermark_phase_sec=0.000,
        target_orientation=${JSON.stringify(opts.orientation)},
        target_pixel_width=${resSpec.width},
        target_pixel_height=${resSpec.height},
        target_frame_width=${scaledFrameWidth},
        target_frame_height=${scaledFrameHeight},
    )
except Exception:
    import traceback as _mm_tb
    _mm_tb.print_exc()
`;
    const markEventsJsonPath = path.join(jobDir, 'mark_events.json');
    const markHookFooter = `
# --- MathMotion Scene Mark Cue Recorder ---
def _mm_install_mark_hook():
    try:
        import json as _mm_mjson
        import manim as _mm_mmanim
        _mm_mark_path = ${JSON.stringify(markEventsJsonPath)}
        _mm_scene_cls = globals().get(${JSON.stringify(opts.sceneName)})
        if not hasattr(_mm_mmanim.Scene, "mark"):
            def _mm_scene_mark(scene_self, k=None, label=None):
                try:
                    t_sec = float(getattr(scene_self.renderer, "time", getattr(scene_self, "time", 0.0)) or 0.0)
                except Exception:
                    t_sec = 0.0
                ev_list = getattr(scene_self, "_mm_mark_events", None)
                if not isinstance(ev_list, list):
                    ev_list = []
                    scene_self._mm_mark_events = ev_list
                if k is None:
                    k_num = len(ev_list) + 1
                else:
                    try:
                        k_num = int(k)
                    except Exception:
                        k_num = len(ev_list) + 1
                ev_label = str(label).strip() if label is not None else f"Mark {k_num}"
                st = getattr(scene_self, "_mm_pace_state", None)
                blk = st.get("current") if isinstance(st, dict) else None
                ev_list.append({
                    "k": k_num,
                    "timeSec": round(max(0.0, t_sec), 4),
                    "label": ev_label[:64] if ev_label else f"Mark {k_num}",
                    "blockIndex": blk,
                })
                return ev_list[-1]
            _mm_mmanim.Scene.mark = _mm_scene_mark
        if _mm_scene_cls is not None:
            _mm_orig_tear = getattr(_mm_scene_cls, "tear_down", _mm_mmanim.Scene.tear_down)
            def _mm_mark_tear_down(scene_self, *args, **kwargs):
                try:
                    evs = getattr(scene_self, "_mm_mark_events", None)
                    if isinstance(evs, list) and len(evs) > 0:
                        with open(_mm_mark_path, "w", encoding="utf-8") as _mf:
                            _mm_mjson.dump(evs, _mf)
                except Exception:
                    pass
                return _mm_orig_tear(scene_self, *args, **kwargs)
            _mm_scene_cls.tear_down = _mm_mark_tear_down
    except Exception:
        pass
_mm_install_mark_hook()
`;
    const slideEventsHookFooter = `
# --- MathMotion Slides Event Output Path ---
try:
    import cdc_math_lib as _mm_slide_lib
    _mm_slide_lib._MM_SLIDE_EVENTS_PATH = ${JSON.stringify(slideEventsJsonPath)}
except Exception:
    pass
`;
    const baseRunnableSource = runnableSource.trimEnd() + regFooter + markHookFooter + slideEventsHookFooter;

    const buildPacingFooter = (optsHook?: {
      allStageNames?: string[];
      onlyStages?: Array<{ index: number; methodName: string }>;
    }): string => {
      if (hasVoiceoverBlocks || !opts.segmentTimingTargets || opts.segmentTimingTargets.length === 0 || isFastPreview) {
        return '';
      }
      const targetsJson = JSON.stringify(opts.segmentTimingTargets);
      const allStageNamesJson = JSON.stringify(optsHook?.allStageNames || []);
      const onlyStagesJson = JSON.stringify(optsHook?.onlyStages || []);
      return `


# --- MathMotion Non-Invasive Per-Scene Study Pacing Hook ---
def _mm_install_pacing_hook():
    try:
        import inspect as _mm_inspect
        import json as _mm_json
        import os as _mm_os
        import manim as _mm_manim
        _mm_targets = ${targetsJson}
        _mm_all_stages = ${allStageNamesJson}
        _mm_only_stages = ${onlyStagesJson}
        _mm_target_scene = globals().get(${JSON.stringify(opts.sceneName)})
        if _mm_target_scene is None or not _mm_targets:
            return
        _mm_orig_construct = _mm_target_scene.construct
        _mm_orig_play = _mm_manim.Scene.play
        _mm_orig_wait = _mm_manim.Scene.wait
        _mm_orig_clear = _mm_manim.Scene.clear
        _mm_timeline_path = ${JSON.stringify(timelineJsonPath)}
        _mm_stage_meta_path = ${JSON.stringify(stageMetaJsonPath)}

        def _mm_find_seg_idx(current_idx):
            try:
                frame = _mm_inspect.currentframe()
                construct_lineno = None
                fallback_lineno = None
                while frame is not None:
                    code_obj = frame.f_code
                    if str(code_obj.co_filename).endswith("scene.py"):
                        if code_obj.co_name == "construct":
                            construct_lineno = frame.f_lineno
                            break
                        if not code_obj.co_name.startswith("_mm_"):
                            fallback_lineno = frame.f_lineno
                    frame = frame.f_back
                target_lineno = construct_lineno if construct_lineno is not None else fallback_lineno
                if target_lineno is not None:
                    for t in _mm_targets:
                        if t["lineStart"] <= target_lineno <= t["lineEnd"]:
                            return max(current_idx, int(t["index"]))
                    for t in reversed(_mm_targets):
                        if target_lineno >= t["lineStart"]:
                            return max(current_idx, int(t["index"]))
            except Exception:
                pass
            return current_idx

        def _mm_advance_to(scene_self, next_idx):
            st = getattr(scene_self, "_mm_pace_state", None)
            if st is None:
                return
            cur_idx = st["current"]
            if next_idx <= cur_idx:
                return
            for idx_step in range(cur_idx, next_idx):
                step_t = _mm_targets[idx_step] if idx_step < len(_mm_targets) else None
                seg_start = float(st["seg_start"]) if idx_step == cur_idx else float(scene_self.time)
                elapsed = max(0.0, float(scene_self.time) - seg_start)
                if step_t is not None:
                    want = float(step_t.get("targetAudioDurSec", 0.0)) + 0.30
                    if elapsed + 0.05 < want:
                        scene_self._mm_pacing_internal = True
                        try:
                            _mm_orig_wait(scene_self, want - elapsed)
                        finally:
                            scene_self._mm_pacing_internal = False
                    st["timeline"].append({
                        "index": int(step_t["index"]),
                        "startSec": round(seg_start, 4),
                        "endSec": round(float(scene_self.time), 4),
                    })
            st["current"] = next_idx
            st["seg_start"] = float(scene_self.time)

        def _mm_sync_segment(scene_self):
            st = getattr(scene_self, "_mm_pace_state", None)
            if st is None or not getattr(scene_self, "_mm_pacing_active", False):
                return
            next_idx = _mm_find_seg_idx(st["current"])
            if next_idx > st["current"]:
                _mm_advance_to(scene_self, next_idx)

        def _mm_wrapped_play(scene_self, *args, **kwargs):
            if not getattr(scene_self, "_mm_pacing_active", False) or getattr(scene_self, "_mm_pacing_internal", False):
                return _mm_orig_play(scene_self, *args, **kwargs)
            st = getattr(scene_self, "_mm_pace_state", None)
            if st is not None:
                next_idx = _mm_find_seg_idx(st["current"])
                if next_idx > st["current"]:
                    _mm_advance_to(scene_self, next_idx)
                factor = float(_mm_targets[st["current"]].get("slowFactor", 1.0)) if st["current"] < len(_mm_targets) else 1.0
                _tr = getattr(scene_self, "_mm_current_voiceover_tracker", None)
                if _tr is not None and getattr(_tr, "_mm_has_real_duration", False):
                    rem_vo = max(0.0, float(getattr(_tr, "end_time", 0.0)) - float(getattr(scene_self, "time", 0.0) or 0.0))
                    orig_rt = kwargs.get("run_time")
                    if orig_rt is None:
                        try:
                            rts = [float(getattr(a, "run_time", 1.0) or 1.0) for a in args]
                            orig_rt = max(rts) if rts else 1.0
                        except Exception:
                            orig_rt = 1.0
                    else:
                        try:
                            orig_rt = float(orig_rt)
                        except Exception:
                            orig_rt = 1.0
                    if rem_vo > 0.05 and orig_rt >= rem_vo * 0.85:
                        kwargs["run_time"] = max(0.25, orig_rt)
                    elif factor > 1.03:
                        scaled_rt = max(0.25, orig_rt * factor)
                        if rem_vo > 0.25:
                            scaled_rt = max(orig_rt, min(scaled_rt, rem_vo))
                        kwargs["run_time"] = scaled_rt
                elif factor > 1.03:
                    if "run_time" in kwargs and kwargs["run_time"] is not None:
                        try:
                            kwargs["run_time"] = max(0.25, float(kwargs["run_time"]) * factor)
                        except Exception:
                            pass
                    else:
                        base_rt = 1.0
                        try:
                            rts = [float(getattr(a, "run_time", 1.0) or 1.0) for a in args]
                            if rts:
                                base_rt = max(rts)
                        except Exception:
                            base_rt = 1.0
                        kwargs["run_time"] = max(0.3, base_rt * factor)
            scene_self._mm_pacing_internal = True
            try:
                return _mm_orig_play(scene_self, *args, **kwargs)
            finally:
                scene_self._mm_pacing_internal = False

        def _mm_wrapped_wait(scene_self, duration=1.0, *args, **kwargs):
            if not getattr(scene_self, "_mm_pacing_active", False) or getattr(scene_self, "_mm_pacing_internal", False):
                return _mm_orig_wait(scene_self, duration, *args, **kwargs)
            st = getattr(scene_self, "_mm_pace_state", None)
            if st is not None:
                next_idx = _mm_find_seg_idx(st["current"])
                if next_idx > st["current"]:
                    _mm_advance_to(scene_self, next_idx)
                factor = float(_mm_targets[st["current"]].get("slowFactor", 1.0)) if st["current"] < len(_mm_targets) else 1.0
                _tr = getattr(scene_self, "_mm_current_voiceover_tracker", None)
                if _tr is not None and getattr(_tr, "_mm_has_real_duration", False):
                    try:
                        orig_w = float(duration)
                        rem_vo = max(0.0, float(getattr(_tr, "end_time", 0.0)) - float(getattr(scene_self, "time", 0.0) or 0.0))
                        if orig_w >= rem_vo - 0.15:
                            duration = max(0.05, orig_w)
                        elif factor > 1.03:
                            scaled_w = max(0.15, orig_w * factor)
                            if rem_vo > 0.15:
                                scaled_w = max(orig_w, min(scaled_w, rem_vo))
                            duration = scaled_w
                    except Exception:
                        pass
                elif factor > 1.03:
                    try:
                        duration = max(0.15, float(duration) * factor)
                    except Exception:
                        pass
            scene_self._mm_pacing_internal = True
            try:
                return _mm_orig_wait(scene_self, duration, *args, **kwargs)
            finally:
                scene_self._mm_pacing_internal = False

        def _mm_wrapped_clear(scene_self, *args, **kwargs):
            if getattr(scene_self, "_mm_pacing_active", False) and not getattr(scene_self, "_mm_pacing_internal", False):
                st = getattr(scene_self, "_mm_pace_state", None)
                if st is not None:
                    next_idx = _mm_find_seg_idx(st["current"])
                    if next_idx > st["current"]:
                        _mm_advance_to(scene_self, next_idx)
            scene_self._mm_pacing_internal = True
            try:
                return _mm_orig_clear(scene_self, *args, **kwargs)
            finally:
                scene_self._mm_pacing_internal = False

        def _mm_wrapped_construct(scene_self):
            scene_self._mm_pacing_active = True
            scene_self._mm_pacing_internal = False
            scene_self._mm_pace_state = {
                "current": 0,
                "seg_start": float(getattr(scene_self, "time", 0.0) or 0.0),
                "timeline": [],
            }
            scene_self._mm_pace_sync_segment = lambda: _mm_sync_segment(scene_self)
            _mm_manim.Scene.play = _mm_wrapped_play
            _mm_manim.Scene.wait = _mm_wrapped_wait
            _mm_manim.Scene.clear = _mm_wrapped_clear
            _mm_stage_mob_counts = {}
            try:
                if _mm_only_stages:
                    if hasattr(scene_self, "setup_lesson"):
                        scene_self.setup_lesson()
                    _stage_meta = []
                    for _os_item in _mm_only_stages:
                        _seg_idx = int(_os_item["index"])
                        _mname = str(_os_item["methodName"])
                        _seg_start = float(getattr(scene_self, "time", 0.0) or 0.0)
                        scene_self._mm_pace_state["current"] = _seg_idx
                        scene_self._mm_pace_state["seg_start"] = _seg_start
                        _mobs_before = len(getattr(scene_self, "mobjects", []))
                        getattr(scene_self, _mname)()
                        _target_info = next((_t for _t in _mm_targets if int(_t.get("index", -1)) == _seg_idx), _mm_targets[_seg_idx] if _seg_idx < len(_mm_targets) else {})
                        _is_last = _seg_idx == int(_mm_targets[-1].get("index", len(_mm_targets) - 1))
                        _elapsed = max(0.0, float(getattr(scene_self, "time", 0.0) or 0.0) - _seg_start)
                        _want = float(_target_info.get("targetAudioDurSec", 0.0)) + (0.40 if _is_last else 0.30)
                        if _elapsed + 0.05 < _want:
                            scene_self._mm_pacing_internal = True
                            try:
                                _mm_orig_wait(scene_self, _want - _elapsed)
                            finally:
                                scene_self._mm_pacing_internal = False
                        _seg_end = float(getattr(scene_self, "time", 0.0) or 0.0)
                        _mobs_after = len(getattr(scene_self, "mobjects", []))
                        _entry = {
                            "index": _seg_idx,
                            "methodName": _mname,
                            "startSec": round(_seg_start, 4),
                            "endSec": round(_seg_end, 4),
                            "mobjectsAtStart": _mobs_before,
                            "mobjectsAtEnd": _mobs_after,
                        }
                        _stage_meta.append(_entry)
                        scene_self._mm_pace_state["timeline"].append({
                            "index": _seg_idx,
                            "startSec": round(_seg_start, 4),
                            "endSec": round(_seg_end, 4),
                        })
                        if _mobs_after > 0:
                            scene_self.clear()
                    with open(_mm_stage_meta_path, "w", encoding="utf-8") as _mm_sf:
                        _mm_json.dump(_stage_meta, _mm_sf)
                    with open(_mm_timeline_path, "w", encoding="utf-8") as _mm_f:
                        _mm_json.dump(scene_self._mm_pace_state["timeline"], _mm_f)
                else:
                    _orig_stage_fns = {}
                    for _s_idx, _s_name in enumerate(_mm_all_stages):
                        _orig_fn = getattr(_mm_target_scene, _s_name, None)
                        if callable(_orig_fn):
                            _orig_stage_fns[_s_name] = _orig_fn
                            def _make_stage_wrapper(_fn, _idx_cap, _name_cap):
                                def _sw(self_inner, *args, **kwargs):
                                    _mb = len(getattr(self_inner, "mobjects", []))
                                    _res = _fn(self_inner, *args, **kwargs)
                                    _ma = len(getattr(self_inner, "mobjects", []))
                                    _mm_stage_mob_counts[_idx_cap] = {
                                        "methodName": _name_cap,
                                        "mobjectsAtStart": _mb,
                                        "mobjectsAtEnd": _ma,
                                    }
                                    return _res
                                return _sw
                            setattr(_mm_target_scene, _s_name, _make_stage_wrapper(_orig_fn, _s_idx, _s_name))
                    try:
                        _mm_orig_construct(scene_self)
                    finally:
                        for _s_name, _orig_fn in _orig_stage_fns.items():
                            setattr(_mm_target_scene, _s_name, _orig_fn)
                    st = scene_self._mm_pace_state
                    cur_idx = st["current"]
                    while cur_idx < len(_mm_targets):
                        prev_t = _mm_targets[cur_idx]
                        seg_start = float(st["seg_start"])
                        elapsed = max(0.0, float(scene_self.time) - seg_start)
                        is_last_seg = cur_idx == len(_mm_targets) - 1
                        want = float(prev_t.get("targetAudioDurSec", 0.0)) + (0.40 if is_last_seg else 0.30)
                        if elapsed + 0.05 < want:
                            scene_self._mm_pacing_internal = True
                            try:
                                _mm_orig_wait(scene_self, want - elapsed)
                            finally:
                                scene_self._mm_pacing_internal = False
                        st["timeline"].append({
                            "index": int(prev_t["index"]),
                            "startSec": round(seg_start, 4),
                            "endSec": round(float(scene_self.time), 4),
                        })
                        cur_idx += 1
                        st["seg_start"] = float(scene_self.time)
                    with open(_mm_timeline_path, "w", encoding="utf-8") as _mm_f:
                        _mm_json.dump(st["timeline"], _mm_f)
                    if _mm_all_stages:
                        _stage_meta = []
                        for _tl in st["timeline"]:
                            _si = int(_tl["index"])
                            _mc = _mm_stage_mob_counts.get(_si, {})
                            _stage_meta.append({
                                "index": _si,
                                "methodName": _mc.get("methodName", _mm_all_stages[_si] if _si < len(_mm_all_stages) else f"stage_{_si}"),
                                "startSec": _tl["startSec"],
                                "endSec": _tl["endSec"],
                                "mobjectsAtStart": _mc.get("mobjectsAtStart", 0),
                                "mobjectsAtEnd": _mc.get("mobjectsAtEnd", 0),
                            })
                        with open(_mm_stage_meta_path, "w", encoding="utf-8") as _mm_sf:
                            _mm_json.dump(_stage_meta, _mm_sf)
            finally:
                scene_self._mm_pacing_active = False
                scene_self._mm_pace_sync_segment = None
                _mm_manim.Scene.play = _mm_orig_play
                _mm_manim.Scene.wait = _mm_orig_wait
                _mm_manim.Scene.clear = _mm_orig_clear

        _mm_target_scene.construct = _mm_wrapped_construct
    except Exception:
        import traceback as _mm_tb
        _mm_tb.print_exc()

_mm_install_pacing_hook()
`;
    };

    const sharedTexDir = getSharedTexCacheDir();
    const manimCfg = `[CLI]\npixel_width = ${resSpec.width}\npixel_height = ${resSpec.height}\nframe_width = ${scaledFrameWidth}\nframe_height = ${scaledFrameHeight}\ntex_dir = ${sharedTexDir}\n`;
    await fs.writeFile(path.join(jobDir, 'manim.cfg'), manimCfg, 'utf8');

    const logs: string[] = [];
    const taggedLogs: string[] = [];
    let generatedMp4: string | null = null;

    const renderIsPaced = !!(
      !hasVoiceoverBlocks &&
      opts.segmentTimingTargets &&
      opts.segmentTimingTargets.length > 0 &&
      !isFastPreview
    );
    const renderCacheable = process.env.MATHMOTION_RENDER_CACHE !== '0';
    let stageIsolation: StageIsolationPlan | null = null;
    if (renderIsPaced && renderCacheable && opts.segmentTimingTargets && opts.segmentTimingTargets.length >= 2) {
      stageIsolation = await analyzeStageIsolation(
        normalizeUserPythonCode(opts.code),
        opts.sceneName,
        opts.segmentTimingTargets,
        getPythonBin()
      );
    }

    runnableSource =
      baseRunnableSource +
      buildPacingFooter(
        stageIsolation?.isolated ? { allStageNames: stageIsolation.stages.map((s) => s.methodName) } : undefined
      );
    await fs.writeFile(scriptPath, runnableSource, 'utf8');

    // Identical code + settings + helper library => reuse the previously rendered video.
    // Voice-paced renders also reuse the saved per-scene timeline file. Set MATHMOTION_RENDER_CACHE=0 to disable.
    const cacheSource = runnableSource.split(jobDir).join('__JOBDIR__');
    const renderCacheKey = computeRenderCacheKey([
      'v4',
      cacheSource,
      manimCfg,
      resSpec.fps,
      resSpec.resArg,
      getHelperLibFingerprint(),
      JSON.stringify(opts.voiceoverTimingBlocks || {}),
      process.env.MATHMOTION_CACHE_SALT || '',
    ]);
    const renderCachePath = path.join(RENDER_CACHE_DIR, `${renderCacheKey}.mp4`);
    const renderCacheTimelinePath = path.join(RENDER_CACHE_DIR, `${renderCacheKey}.timeline.json`);
    const helperFp = getHelperLibFingerprint();
    const manifestKey = computeRenderCacheKey([
      'seg-manifest-v1',
      normalizeUserPythonCode(opts.code),
      manimCfg,
      resSpec.fps,
      resSpec.resArg,
      helperFp,
      process.env.MATHMOTION_CACHE_SALT || '',
    ]);

    let renderCacheHit = false;
    if (renderCacheable) {
      try {
        const cachedStat = await fs.stat(renderCachePath);
        if (cachedStat.size > 1024) {
          if (renderIsPaced) {
            await fs.copyFile(renderCacheTimelinePath, timelineJsonPath);
          }
          renderCacheHit = true;
          generatedMp4 = renderCachePath;
          opts.onLog?.('[Cache] Identical animation found - reusing the previous render.');
          logs.push('[Cache] Identical animation found - reusing the previous render.');
        }
      } catch {
        // Check legacy exactCacheMp4 for unpaced renders
        if (!renderIsPaced) {
          const exactStat = await fs.stat(exactCacheMp4).catch(() => null);
          if (exactStat && exactStat.size > 2048) {
            const cachedLocal = path.join(jobDir, 'cached_output.mp4');
            await fs.copyFile(exactCacheMp4, cachedLocal);
            generatedMp4 = cachedLocal;
            opts.onLog?.('[Cache] Instant hit — reusing cached render output.');
            logs.push('[Cache] Instant hit — reusing cached render output.');
          }
        }
      }
    }

    // Layer 2A: Per-segment video cache for smooth narration edits (identical Python visual code)
    if (!generatedMp4 && renderIsPaced && renderCacheable && opts.segmentTimingTargets && opts.segmentTimingTargets.length >= 2) {
      const manifest = await readNarrationManifestCache(manifestKey);
      if (manifest && manifest.segments.length === opts.segmentTimingTargets.length) {
        let allWithinSyncWindow = true;
        let unchangedCount = 0;
        let changedCount = 0;
        for (let i = 0; i < opts.segmentTimingTargets.length; i++) {
          const t = opts.segmentTimingTargets[i];
          const mSeg = manifest.segments[i];
          const isLast = i === opts.segmentTimingTargets.length - 1;
          const reqDur = t.targetAudioDurSec + (isLast ? 0.40 : 0.30);
          const sameTiming =
            Math.abs(t.targetAudioDurSec - mSeg.targetAudioDurSec) <= 0.15 &&
            Math.abs(t.slowFactor - mSeg.slowFactor) <= 0.04;
          if (sameTiming) {
            unchangedCount++;
          } else {
            changedCount++;
            if (reqDur < mSeg.rawDurationSec * 0.78 || reqDur > mSeg.rawDurationSec * 1.65) {
              allWithinSyncWindow = false;
              break;
            }
            if (
              mSeg.usesTrackerDuration &&
              Math.abs(t.targetAudioDurSec - mSeg.targetAudioDurSec) > Math.max(2.0, mSeg.targetAudioDurSec * 0.45)
            ) {
              allWithinSyncWindow = false;
              break;
            }
          }
        }
        if (allWithinSyncWindow && unchangedCount >= 1) {
          const clipPaths = manifest.segments.map((s) => path.join(SEGMENT_CACHE_DIR, s.clipFile));
          const stitchedPath = path.join(jobDir, 'manifest_stitched.mp4');
          await concatNormalizedStageClips({
            clipPaths,
            outMp4Path: stitchedPath,
            fps: resSpec.fps,
            workDir: jobDir,
          });
          let cursor = 0;
          const tlEntries: ManimRenderedSegment[] = manifest.segments.map((s) => {
            const st = Number(cursor.toFixed(4));
            cursor += s.rawDurationSec;
            return { index: s.index, startSec: st, endSec: Number(cursor.toFixed(4)) };
          });
          await fs.writeFile(timelineJsonPath, JSON.stringify(tlEntries), 'utf8');
          generatedMp4 = stitchedPath;
          const msg = `[Cache] Per-segment video cache: reused ${unchangedCount}/${manifest.segments.length} unchanged segment(s), adapted ${changedCount} narration edit(s) without re-rendering.`;
          opts.onLog?.(msg);
          logs.push(msg);
        }
      }
    }

    // Helper to execute Manim with hydrated partial-movie cache for the current scene.py
    const spawnManimOnCurrentScript = async (outFileBase: string): Promise<{ exitCode: number; mp4Path: string | null }> => {
      if (/\bdef\s+act_\d+/m.test(runnableSource)) {
        opts.onLog?.('[Cache] Partial-movie caching active for act_N segments.');
      }
      if (renderCacheable) {
        const hydrated = await hydratePartialMovieCache({
          configKey,
          mediaOutDir,
          pixelHeight: resSpec.height,
          fps: resSpec.fps,
          sceneName: opts.sceneName,
        });
        if (hydrated > 0) {
          const hMsg = `[Cache] Hydrated ${hydrated} cached animation partial(s).`;
          opts.onLog?.(hMsg);
          logs.push(hMsg);
        }
      }

      const args = [
        'render',
        ...MANIM_QUIET_FLAGS,
        '--format=mp4',
        '--fps', String(resSpec.fps),
        '-r', resArg,
        '--media_dir', mediaOutDir,
        '--output_file', outFileBase,
        scriptPath,
        opts.sceneName,
      ];

      const esc = String.fromCharCode(27);
      const bell = String.fromCharCode(7);
      const ansiCsiRe = new RegExp(`${esc}\\[[0-9;?]*[A-Za-z]`, 'g');
      const ansiOscRe = new RegExp(`${esc}\\][^${bell}]*${bell}`, 'g');
      const cleanTerminalLine = (raw: string): string =>
        raw.replace(ansiOscRe, '').replace(ansiCsiRe, '').trimEnd();

      const stallLimitSec = Math.max(
        30,
        opts.stallSeconds ?? getRenderReliabilityConfig().STALL_SECONDS
      );
      let lastSyncBlock: number | null = null;
      let totalBlocksHint: number | null =
        typeof opts.totalBlocks === 'number' && opts.totalBlocks > 0 ? opts.totalBlocks : null;
      let lastOutputAtMs = Date.now();
      let stallNotifiedForSilence = false;

      const exitCode = await new Promise<number>((resolve) => {
        const proc = spawn(getManimBin(), args, {
          cwd: jobDir,
          env: buildSanitizedEnv(jobDir),
          detached: process.platform !== 'win32',
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        trackJobProc(opts.externalJobId, proc);

        const stallInterval = setInterval(() => {
          const idleSec = Math.round((Date.now() - lastOutputAtMs) / 1000);
          if (idleSec >= stallLimitSec && !stallNotifiedForSilence) {
            stallNotifiedForSilence = true;
            const stallMsg = `[Stall] No output for ${idleSec}s${lastSyncBlock !== null ? ` (last block ${lastSyncBlock + 1})` : ''}. Process may be stuck.`;
            logs.push(stallMsg);
            taggedLogs.push(`[stderr] ${stallMsg}`);
            opts.onLog?.(stallMsg);
            opts.onStall?.(idleSec);
          }
        }, 5000);

        const timer = setTimeout(() => {
          const stoppedAt =
            lastSyncBlock !== null
              ? totalBlocksHint
                ? `Stopped at block ${lastSyncBlock + 1} of ${totalBlocksHint}. `
                : `Stopped at block ${lastSyncBlock + 1}. `
              : '';
          const timeoutMsg = `[Timeout] ${stoppedAt}Manim render exceeded ${Math.round(manimTimeoutMs / 1000)} seconds and was terminated.`;
          logs.push(timeoutMsg);
          taggedLogs.push(`[stderr] ${timeoutMsg}`);
          opts.onLog?.(timeoutMsg);
          killProcessTree(proc);
        }, manimTimeoutMs);

        let stdoutBuf = '';
        let stderrBuf = '';

        let sawTexNoiseLine = false;
        let lastEmitted = '';
        const emitLine = (streamTag: 'stdout' | 'stderr', rawLine: string) => {
          lastOutputAtMs = Date.now();
          stallNotifiedForSilence = false;
          const cleaned = cleanTerminalLine(rawLine);
          const trimmed = cleaned.trim();
          if (!trimmed) return;
          const progMatch = trimmed.match(/^\[MM_PROGRESS\]\s*(\d+)\s*\/\s*(\d+)/);
          if (progMatch) {
            const cur = Number(progMatch[1]);
            const tot = Number(progMatch[2]);
            if (Number.isFinite(tot) && tot > 0) totalBlocksHint = tot;
            opts.onProgress?.(cur, tot);
            return;
          }
          const syncMatch = trimmed.match(/\bSYNC\s+block\s+(\d+)\b/i);
          if (syncMatch) {
            const blk = Number(syncMatch[1]);
            if (Number.isFinite(blk)) {
              lastSyncBlock = blk;
              opts.onSyncBlock?.({ block: blk, rawLine: trimmed });
              if (totalBlocksHint && totalBlocksHint > 0) {
                opts.onProgress?.(Math.min(totalBlocksHint, blk + 1), totalBlocksHint);
              }
            }
          }
          if (MKTEXFMT_NOISE_RE.test(trimmed)) {
            if (!sawTexNoiseLine) {
              sawTexNoiseLine = true;
              const notice = '[TeX] Initializing LaTeX format cache...';
              logs.push(notice);
              taggedLogs.push(`[stderr] ${notice}`);
              opts.onLog?.(notice);
            }
            return;
          }
          if (isProgressNoise(trimmed) || TQDM_LINE_RE.test(trimmed) || trimmed === lastEmitted) {
            return;
          }
          lastEmitted = trimmed;
          logs.push(trimmed);
          taggedLogs.push(`[${streamTag}] ${cleaned}`);
          opts.onLog?.(trimmed);
        };

        const handleChunk = (streamTag: 'stdout' | 'stderr', chunk: Buffer) => {
          lastOutputAtMs = Date.now();
          const text = chunk.toString('utf8');
          const combined = (streamTag === 'stdout' ? stdoutBuf : stderrBuf) + text;
          const parts = combined.split(TERMINAL_LINE_SPLIT_RE);
          const remainder = parts.pop() ?? '';
          if (streamTag === 'stdout') {
            stdoutBuf = remainder;
          } else {
            stderrBuf = remainder;
          }
          for (const line of parts) {
            emitLine(streamTag, line);
          }
        };

        proc.stdout.on('data', (chunk: Buffer) => handleChunk('stdout', chunk));
        proc.stderr.on('data', (chunk: Buffer) => handleChunk('stderr', chunk));
        proc.on('close', (code) => {
          clearTimeout(timer);
          clearInterval(stallInterval);
          if (stdoutBuf.trim()) emitLine('stdout', stdoutBuf);
          if (stderrBuf.trim()) emitLine('stderr', stderrBuf);
          stdoutBuf = '';
          stderrBuf = '';
          resolve(code ?? 1);
        });
        proc.on('error', (err) => {
          clearTimeout(timer);
          clearInterval(stallInterval);
          logs.push(err.message);
          taggedLogs.push(`[stderr] ${err.message}`);
          resolve(1);
        });
      });

      if (exitCode === 0 && renderCacheable) {
        await persistPartialMovieCache({
          configKey,
          mediaOutDir,
          pixelHeight: resSpec.height,
          fps: resSpec.fps,
          sceneName: opts.sceneName,
          jobId,
        });
      }

      const foundMp4 =
        exitCode === 0
          ? (await findGeneratedMp4(mediaOutDir, outFileBase)) || (await findGeneratedMp4(mediaOutDir))
          : null;
      return { exitCode, mp4Path: foundMp4 };
    };

    // Layer 2B: Isolated Per-Stage Video Cache (LessonScene / act_N stages)
    let stageKeys: string[] = [];
    if (
      !generatedMp4 &&
      renderIsPaced &&
      renderCacheable &&
      stageIsolation?.isolated &&
      opts.segmentTimingTargets &&
      stageIsolation.stages.length === opts.segmentTimingTargets.length
    ) {
      stageKeys = stageIsolation.stages.map((st, idx) => {
        const tgt = opts.segmentTimingTargets![idx];
        return computeIsolatedStageKey({
          sharedPreludeHash: stageIsolation!.sharedPreludeHash,
          stage: st,
          slowFactor: tgt.slowFactor,
          targetAudioDurSec: tgt.targetAudioDurSec,
          resArg: resSpec.resArg,
          fps: resSpec.fps,
          frameScale: frameScaleVal,
          colorPalette: resolvedPalette,
          fastSpeedFactor,
          helperFingerprint: helperFp,
        });
      });

      const cachedHits = await Promise.all(stageKeys.map((k) => readCachedStage(k)));
      const usableHits: Array<{ mp4Path: string; durationSec: number; mobjectsAtEnd: number } | null> = new Array(
        stageKeys.length
      ).fill(null);
      let prevEndedClean = true;
      for (let i = 0; i < cachedHits.length; i++) {
        const hit = cachedHits[i];
        if (hit && prevEndedClean && hit.meta.mobjectsAtStart === 0) {
          usableHits[i] = {
            mp4Path: hit.mp4Path,
            durationSec: hit.meta.durationSec,
            mobjectsAtEnd: hit.meta.mobjectsAtEnd,
          };
          prevEndedClean = hit.meta.mobjectsAtEnd === 0;
        } else {
          usableHits[i] = null;
          // If this missed stage is a self-contained LessonScene/act_N stage and subsequent cached stage started clean, allow evaluating remaining cached stages after missed stage renders
          prevEndedClean = true;
        }
      }

      const hitCount = usableHits.filter(Boolean).length;
      const missedStages = stageIsolation.stages.filter((_, idx) => !usableHits[idx]);

      if (hitCount === stageKeys.length && missedStages.length === 0) {
        const stitchedPath = path.join(jobDir, 'stages_all_cached.mp4');
        await concatNormalizedStageClips({
          clipPaths: usableHits.map((u) => u!.mp4Path),
          outMp4Path: stitchedPath,
          fps: resSpec.fps,
          workDir: jobDir,
        });
        let cursor = 0;
        const tlEntries: ManimRenderedSegment[] = usableHits.map((u, idx) => {
          const st = Number(cursor.toFixed(4));
          cursor += u!.durationSec;
          return { index: idx, startSec: st, endSec: Number(cursor.toFixed(4)) };
        });
        await fs.writeFile(timelineJsonPath, JSON.stringify(tlEntries), 'utf8');
        generatedMp4 = stitchedPath;
        const msg = `[Cache] Per-segment video cache: reused all ${hitCount}/${stageKeys.length} cached segment renders.`;
        opts.onLog?.(msg);
        logs.push(msg);
      } else if (hitCount >= 1 && missedStages.length < stageKeys.length) {
        // Render ONLY changed stages via partial Manim invocation, then verify boundary safety
        const partialFooter = buildPacingFooter({
          onlyStages: missedStages.map((s) => ({ index: s.index, methodName: s.methodName })),
        });
        await fs.writeFile(scriptPath, baseRunnableSource + partialFooter, 'utf8');
        const msg = `[Cache] Per-segment video cache: reusing ${hitCount}/${stageKeys.length} cached segment(s); rendering only ${missedStages.map((s) => s.methodName).join(', ')}.`;
        opts.onLog?.(msg);
        logs.push(msg);

        const partialOut = `${fullKey}_partial.mp4`;
        const partialRes = await spawnManimOnCurrentScript(partialOut);
        if (partialRes.exitCode === 0 && partialRes.mp4Path) {
          try {
            const rawStageMeta = JSON.parse(await fs.readFile(stageMetaJsonPath, 'utf8')) as Array<{
              index: number;
              methodName: string;
              startSec: number;
              endSec: number;
              mobjectsAtStart: number;
              mobjectsAtEnd: number;
            }>;
            const metaByIdx = new Map(rawStageMeta.map((m) => [m.index, m]));
            let boundarySafe = true;
            for (const ms of missedStages) {
              const info = metaByIdx.get(ms.index);
              if (!info || (ms.index < stageKeys.length - 1 && usableHits[ms.index + 1] && info.mobjectsAtEnd > 0)) {
                boundarySafe = false;
                break;
              }
            }
            if (boundarySafe) {
              const finalStageClips: string[] = [];
              const finalStageDurs: number[] = [];
              for (let i = 0; i < stageKeys.length; i++) {
                const hit = usableHits[i];
                if (hit) {
                  finalStageClips.push(hit.mp4Path);
                  finalStageDurs.push(hit.durationSec);
                } else {
                  const info = metaByIdx.get(i)!;
                  const slicePath = path.join(jobDir, `rendered_stage_${i}.mp4`);
                  const actualDur = await sliceRawStageClip({
                    sourceMp4: partialRes.mp4Path,
                    startSec: info.startSec,
                    endSec: info.endSec,
                    outPath: slicePath,
                    fps: resSpec.fps,
                  });
                  await writeCachedStage({
                    stageKey: stageKeys[i],
                    sourceSlicePath: slicePath,
                    meta: {
                      index: i,
                      methodName: info.methodName,
                      startSec: info.startSec,
                      endSec: info.endSec,
                      durationSec: actualDur,
                      mobjectsAtStart: info.mobjectsAtStart,
                      mobjectsAtEnd: info.mobjectsAtEnd,
                      cacheKey: stageKeys[i],
                    },
                    jobId,
                  });
                  finalStageClips.push(slicePath);
                  finalStageDurs.push(actualDur);
                }
              }
              const stitchedPath = path.join(jobDir, 'stages_partial_stitched.mp4');
              await concatNormalizedStageClips({
                clipPaths: finalStageClips,
                outMp4Path: stitchedPath,
                fps: resSpec.fps,
                workDir: jobDir,
              });
              let cursor = 0;
              const tlEntries: ManimRenderedSegment[] = finalStageDurs.map((d, idx) => {
                const st = Number(cursor.toFixed(4));
                cursor += d;
                return { index: idx, startSec: st, endSec: Number(cursor.toFixed(4)) };
              });
              await fs.writeFile(timelineJsonPath, JSON.stringify(tlEntries), 'utf8');
              generatedMp4 = stitchedPath;
            }
          } catch {
            // Fall through cleanly to full render
          }
        }
        if (!generatedMp4) {
          // Restore full construct script if partial render fell back
          await fs.writeFile(scriptPath, runnableSource, 'utf8');
        }
      }
    }

    if (!generatedMp4) {
      const renderRes = await spawnManimOnCurrentScript(`${fullKey}.mp4`);

      if (opts.externalJobId && cancelledJobs.has(opts.externalJobId)) {
        return {
          success: false,
          cancelled: true,
          jobId,
          logs: collapseAndCapLogs(logs, 300).join('\n'),
          detailedLogs: collapseAndCapLogs(taggedLogs, 300).join('\n'),
          error: 'Render cancelled by user.',
        };
      }

      const cappedLogs = collapseAndCapLogs(logs, 300);
      const cappedTagged = collapseAndCapLogs(taggedLogs, 300);

      if (renderRes.exitCode !== 0) {
        return {
          success: false,
          jobId,
          logs: cappedLogs.join('\n'),
          detailedLogs: cappedTagged.join('\n'),
          error: extractConciseManimError(cappedLogs.join('\n'), opts.totalBlocks),
        };
      }

      generatedMp4 = renderRes.mp4Path;
      if (!generatedMp4) {
        return {
          success: false,
          jobId,
          logs: cappedLogs.join('\n'),
          detailedLogs: cappedTagged.join('\n'),
          error: 'Manim exited cleanly but no MP4 video file was produced.',
        };
      }

      const stat = await fs.stat(generatedMp4);
      if (stat.size < 1024) {
        return {
          success: false,
          jobId,
          logs: cappedLogs.join('\n'),
          detailedLogs: cappedTagged.join('\n'),
          error: 'Generated MP4 video file appears empty or corrupted.',
        };
      }

      await fs.copyFile(generatedMp4, exactCacheMp4).catch(() => {});

      // Save per-segment raw video clips into SEGMENT_CACHE_DIR so future narration or single-stage edits reuse them
      if (renderCacheable && renderIsPaced && opts.segmentTimingTargets && opts.segmentTimingTargets.length >= 2) {
        try {
          const rawTimeline = JSON.parse(await fs.readFile(timelineJsonPath, 'utf8')) as ManimRenderedSegment[];
          const rawStageMeta = await fs
            .readFile(stageMetaJsonPath, 'utf8')
            .then((r) => JSON.parse(r) as Array<{ index: number; methodName: string; startSec: number; endSec: number; mobjectsAtStart: number; mobjectsAtEnd: number }>)
            .catch(() => []);
          const stageMetaByIdx = new Map(rawStageMeta.map((m) => [m.index, m]));
          if (Array.isArray(rawTimeline) && rawTimeline.length === opts.segmentTimingTargets.length) {
            const manifestSegs: NarrationManifestSegment[] = [];
            for (let i = 0; i < rawTimeline.length; i++) {
              const segTl = rawTimeline[i];
              const tgt = opts.segmentTimingTargets[i];
              const tmpSegPath = path.join(jobDir, `cache_slice_${i}.mp4`);
              const actualDur = await sliceRawStageClip({
                sourceMp4: generatedMp4,
                startSec: segTl.startSec,
                endSec: segTl.endSec,
                outPath: tmpSegPath,
                fps: resSpec.fps,
              });
              const clipFile = `mseg-${manifestKey}-${i}.mp4`;
              const dstSegPath = path.join(SEGMENT_CACHE_DIR, clipFile);
              await fs.mkdir(SEGMENT_CACHE_DIR, { recursive: true });
              const tmpAtomic = `${dstSegPath}.${process.pid}.${jobId}.tmp`;
              await fs.copyFile(tmpSegPath, tmpAtomic);
              await fs.rename(tmpAtomic, dstSegPath);
              manifestSegs.push({
                index: i,
                clipFile,
                rawDurationSec: actualDur,
                targetAudioDurSec: tgt.targetAudioDurSec,
                slowFactor: tgt.slowFactor,
                usesTrackerDuration: /\btracker\s*\.\s*(?:duration|get_remaining_duration)\b/.test(
                  runnableSource
                ),
              });
              const sm = stageMetaByIdx.get(i);
              if (stageKeys[i] && sm) {
                await writeCachedStage({
                  stageKey: stageKeys[i],
                  sourceSlicePath: tmpSegPath,
                  meta: {
                    index: i,
                    methodName: sm.methodName,
                    startSec: segTl.startSec,
                    endSec: segTl.endSec,
                    durationSec: actualDur,
                    mobjectsAtStart: sm.mobjectsAtStart,
                    mobjectsAtEnd: sm.mobjectsAtEnd,
                    cacheKey: stageKeys[i],
                  },
                  jobId,
                });
              }
            }
            await writeNarrationManifestCache(manifestKey, { segments: manifestSegs }, jobId);
          }
        } catch {
          // Best-effort segment cache population
        }
      }

      if (renderCacheable && !renderCacheHit) {
        try {
          await fs.mkdir(RENDER_CACHE_DIR, { recursive: true });
          let timelineStored = !renderIsPaced;
          if (renderIsPaced) {
            try {
              const tmpTimeline = `${renderCacheTimelinePath}.${process.pid}.${jobId}.tmp`;
              await fs.copyFile(timelineJsonPath, tmpTimeline);
              await fs.rename(tmpTimeline, renderCacheTimelinePath);
              timelineStored = true;
            } catch {
              // no timeline written by this render: do not cache an incomplete result
            }
          }
          if (timelineStored) {
            const tmpCache = `${renderCachePath}.${process.pid}.${jobId}.tmp`;
            await fs.copyFile(generatedMp4, tmpCache);
            await fs.rename(tmpCache, renderCachePath);
            void pruneOldFiles(RENDER_CACHE_DIR, 7 * 24 * 60 * 60 * 1000, 60);
          }
        } catch {
          // Cache write is best effort
        }
      }
    }

    const combinedLogs = capLogLines(collapseAndCapLogs(logs, 300)).join('\n');
    const detailedLogs = capLogLines(collapseAndCapLogs(taggedLogs, 300)).join('\n');

    const finalMp4Path = path.join(MEDIA_DIR, `${jobId}.mp4`);
    const ffEnv = { PATH: RUNTIME_PATH };
    let sourceForFinalEncode = generatedMp4;
    const joinedMp4 = path.join(jobDir, 'joined_with_outro.mp4');
    let savedOutroPath: string | undefined;
    let outroDurationSec: number | undefined;
    let outroAppendedInline = false;
    const mainLessonDurationSec = await probeMediaDurationSec(generatedMp4).catch(() => 0);

    // Append default animated "Follow Math's Stuff / Comment / Like / Share" outro (skipped only on 360p draft preview)
    if (skipOutroForPreview && opts.includeBrandingOutro !== false) {
      opts.onLog?.('[Preview] Skipping branded outro on the 360p ultra-fast preview (it is included at 480p and higher).');
    }
    if (effectiveIncludeOutro) {
      try {
        opts.onLog?.('[Outro] Rendering branded Math\'s Stuff closing animation...');
        const mainDims = await probeVideoDimensions(generatedMp4);
        const outroResArg = mainDims ? `${mainDims.width},${mainDims.height}` : resArg;
        const outroW = mainDims ? mainDims.width : resSpec.width;
        const outroH = mainDims ? mainDims.height : resSpec.height;
        const outroIsPortrait = outroH >= outroW;
        const outroFrameLines = outroIsPortrait
          ? `config.pixel_width = ${outroW}\nconfig.pixel_height = ${outroH}\nconfig.frame_width = 8.0\nconfig.frame_height = ${(8.0 * outroH / outroW).toFixed(6)}\n`
          : `config.pixel_width = ${outroW}\nconfig.pixel_height = ${outroH}\nconfig.frame_height = 8.0\nconfig.frame_width = ${(8.0 * outroW / outroH).toFixed(6)}\n`;
        const outroBgHex = opts.colorPalette
          ? STUDIO_COLOR_PALETTES[normalizePaletteId(opts.colorPalette)].bg
          : detectBackgroundColorFromCode(opts.code, opts.backgroundColor, opts.colorPalette) === 'white'
            ? '#FFFFFF'
            : '#1C2536';
        const outroScriptPath = path.join(jobDir, 'outro_scene.py');
        const outroMediaDir = path.join(jobDir, 'outro_media');
        const outroScriptText = `from manim import *\nfrom cdc_math_lib import MathStuffOutroScene\n\n${outroFrameLines}class MathMotionOutro(MathStuffOutroScene):\n    outro_bg = ${JSON.stringify(outroBgHex)}\n`;
        await fs.writeFile(outroScriptPath, outroScriptText, 'utf8');

        // The branded outro is identical for the same size/colour, so render it once and reuse it.
        const outroCacheKey = computeRenderCacheKey([
          'outro-v2',
          outroScriptText,
          outroResArg,
          resSpec.fps,
          getHelperLibFingerprint(),
        ]);
        const outroCachePath = path.join(RENDER_CACHE_DIR, `outro-${outroCacheKey}.mp4`);
        let outroCacheHit = false;
        if (process.env.MATHMOTION_RENDER_CACHE !== '0') {
          try {
            outroCacheHit = (await fs.stat(outroCachePath)).size > 1024;
          } catch {
            // not cached yet
          }
        }

        const outroArgs = [
          'render',
          ...MANIM_QUIET_FLAGS,
          '--format=mp4',
          '--fps', String(resSpec.fps),
          '-r', outroResArg,
          '--disable_caching',
          '--media_dir', outroMediaDir,
          '--output_file', 'outro.mp4',
          outroScriptPath,
          'MathMotionOutro',
        ];
        let outroStderr = '';
        const outroExit = outroCacheHit ? 0 : await new Promise<number>((resolve) => {
          const proc = spawn(getManimBin(), outroArgs, {
            cwd: jobDir,
            env: buildSanitizedEnv(jobDir),
            detached: process.platform !== 'win32',
            stdio: ['ignore', 'ignore', 'pipe'],
          });
          trackJobProc(opts.externalJobId, proc);
          proc.stderr.on('data', (chunk: Buffer) => {
            if (outroStderr.length < 4096) {
              outroStderr += chunk.toString('utf8');
            }
          });
          const t = setTimeout(() => {
            killProcessTree(proc);
            resolve(1);
          }, 90000);
          proc.on('close', (c) => {
            clearTimeout(t);
            resolve(c ?? 1);
          });
          proc.on('error', (err) => {
            clearTimeout(t);
            outroStderr = err.message;
            resolve(1);
          });
        });

        const outroMp4 = outroCacheHit
          ? outroCachePath
          : outroExit === 0
            ? await findGeneratedMp4(outroMediaDir, 'outro.mp4')
            : null;
        if (!outroMp4 && !outroCacheHit) {
          opts.onLog?.(
            `[Outro] Warning: Manim outro render failed (exit ${outroExit}${outroStderr.trim() ? `: ${outroStderr.trim().split('\n').slice(-2).join(' ')}` : ''}).`
          );
        }
        if (outroMp4 && !outroCacheHit && process.env.MATHMOTION_RENDER_CACHE !== '0') {
          try {
            await fs.mkdir(RENDER_CACHE_DIR, { recursive: true });
            const tmpOutro = `${outroCachePath}.${process.pid}.${jobId}.tmp`;
            await fs.copyFile(outroMp4, tmpOutro);
            await fs.rename(tmpOutro, outroCachePath);
          } catch {
            // best effort
          }
        }
        if (outroMp4) {
          if (opts.separateOutro) {
            const outroTargetPath = path.join(MEDIA_DIR, `${jobId}.outro.mp4`);
            await execFileAsync(
              'ffmpeg',
              [
                '-y', '-nostats', '-loglevel', 'warning',
                '-i', outroMp4,
                '-c:v', 'libx264',
                '-profile:v', 'main',
                '-pix_fmt', 'yuv420p',
                '-preset', 'veryfast',
                '-crf', '21',
                '-an',
                outroTargetPath,
              ],
              { timeout: 90000, maxBuffer: 16 * 1024 * 1024, env: ffEnv }
            );
            savedOutroPath = outroTargetPath;
            outroDurationSec = (await probeMediaDurationSec(outroTargetPath)) || undefined;
          } else {
            await joinMp4PairWithoutAudio(generatedMp4, outroMp4, joinedMp4);
            sourceForFinalEncode = joinedMp4;
            outroAppendedInline = true;
          }
        }
      } catch (outroErr) {
        opts.onLog?.(
          `[Outro] Warning: could not append branding outro (${outroErr instanceof Error ? outroErr.message : 'unknown error'}).`
        );
      }
    }

    // Universal MP4 compatibility without restrictive H.264 level 3.1 caps (supports 1080p/2K/4K cleanly)
    if (sourceForFinalEncode === joinedMp4) {
      await fs.copyFile(joinedMp4, finalMp4Path);
    } else {
      try {
        await execFileAsync(
          'ffmpeg',
          [
            '-y', '-nostats', '-loglevel', 'warning',
            '-i', sourceForFinalEncode,
            '-vf', `fps=${isFastPreview ? resSpec.fps : Math.max(resSpec.fps, 30)},format=yuv420p`,
            '-c:v', 'libx264',
            '-profile:v', 'main',
            '-pix_fmt', 'yuv420p',
            '-preset', 'veryfast',
            '-crf', '21',
            '-movflags', '+faststart',
            '-an',
            finalMp4Path,
          ],
          {
            timeout: Math.max(360000, Math.round(effectiveTargetSec * 5000)),
            maxBuffer: 16 * 1024 * 1024,
            env: ffEnv,
          }
        );
      } catch (normErr) {
        opts.onLog?.(
          `[Encode] Normalization pass skipped (${normErr instanceof Error ? normErr.message : 'fallback'}); copying rendered MP4 directly.`
        );
        await fs.copyFile(sourceForFinalEncode, finalMp4Path);
      }
    }

    const integrity = await verifyRenderedVideoIntegrity(finalMp4Path, opts.orientation);
    if (!integrity.ok) {
      await fs.rm(finalMp4Path, { force: true }).catch(() => {});
      await fs.rm(renderCachePath, { force: true }).catch(() => {});
      await fs.rm(exactCacheMp4, { force: true }).catch(() => {});
      return {
        success: false,
        jobId,
        logs: combinedLogs,
        detailedLogs,
        error: integrity.reason || 'Rendered video failed orientation or visual-content verification.',
      };
    }


    const durationSec = await probeMediaDurationSec(finalMp4Path);
    let segmentTimeline: ManimRenderedSegment[] | undefined;
    if (renderIsPaced) {
      try {
        const rawTimeline = await fs.readFile(timelineJsonPath, 'utf8');
        const parsed = JSON.parse(rawTimeline) as ManimRenderedSegment[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          segmentTimeline = parsed;
        }
      } catch {
        // Optional if script didn't trigger timeline flush
      }
    }

    let sceneMarks: ManimSceneMark[] | undefined;
    try {
      const rawMarks = await fs.readFile(markEventsJsonPath, 'utf8');
      const parsedMarks = JSON.parse(rawMarks) as ManimSceneMark[];
      if (Array.isArray(parsedMarks) && parsedMarks.length > 0) {
        sceneMarks = parsedMarks;
      }
    } catch {
      // Optional if script has no self.mark(k) calls
    }

    let slideEvents: SlideEventRecord[] | undefined;
    try {
      const rawSlides = await fs.readFile(slideEventsJsonPath, 'utf8');
      const parsedSlides = JSON.parse(rawSlides) as SlideEventRecord[];
      if (Array.isArray(parsedSlides) && parsedSlides.length > 0) {
        slideEvents = parsedSlides;
      }
    } catch {
      // Optional if script is not a Slide subclass
    }

    return {
      success: true,
      jobId,
      mp4Path: finalMp4Path,
      outroMp4Path: savedOutroPath,
      videoUrl: `/api/media/${jobId}.mp4`,
      durationSec: durationSec || undefined,
      mainDurationSec:
        (outroAppendedInline || Boolean(savedOutroPath)) && mainLessonDurationSec > 0
          ? Number(mainLessonDurationSec.toFixed(3))
          : undefined,
      outroDurationSec,
      segmentTimeline,
      sceneMarks,
      slideEvents,
      logs: combinedLogs,
      detailedLogs,
    };
  } finally {
    await fs.rm(jobDir, { recursive: true, force: true }).catch(() => {});
  }
}

function extractConciseManimError(logs: string, totalBlocks?: number): string {
  const parsed = parseRenderLog(logs, { totalBlocks });
  const lines = parsed.collapsedLines;
  let sceneFrameSnippet = '';
  for (let i = 0; i < lines.length; i++) {
    if (/scene\.py:\d+/.test(lines[i])) {
      const s = Math.max(0, i);
      const e = Math.min(lines.length, i + 4);
      sceneFrameSnippet = lines.slice(s, e).join('\n');
    }
  }
  if (parsed.primaryDiagnostic && parsed.primaryDiagnostic.severity === 'error') {
    const headline = parsed.conciseErrorText;
    if (sceneFrameSnippet && !headline.includes(sceneFrameSnippet)) {
      return `${headline}\n${sceneFrameSnippet}`;
    }
    return headline;
  }
  if (sceneFrameSnippet || parsed.conciseErrorText) {
    return [parsed.conciseErrorText, sceneFrameSnippet].filter(Boolean).join('\n');
  }
  return lines.slice(-16).join('\n') || 'Manim rendering failed.';
}

async function acquireQueueReleaser(onQueued?: (position: number) => void): Promise<() => void> {
  await acquireRenderSlot(
    undefined,
    onQueued ? (state, pos) => { if (state === 'queued' && pos) onQueued(pos); } : undefined
  );
  let released = false;
  return () => {
    if (released) return;
    released = true;
    releaseRenderSlot();
  };
}

export async function concatenateChapterVideos(opts: {
  chapters: Array<{ id: string; title: string; mp4Path: string }>;
  outMp4Path: string;
  workDir?: string;
}): Promise<{
  durationSec: number;
  markers: Array<{ id: string; title: string; startSec: number; endSec: number }>;
}> {
  if (!opts.chapters || opts.chapters.length === 0) {
    throw new Error('No rendered chapter videos provided for concatenation.');
  }
  const ffEnv = { PATH: RUNTIME_PATH };
  const ownedWorkDir = !opts.workDir;
  const workDir = opts.workDir || (await fs.mkdtemp(path.join(os.tmpdir(), 'mm-chap-join-')));

  try {
    const markers: Array<{ id: string; title: string; startSec: number; endSec: number }> = [];
    let cursor = 0;
    const audioPresence: boolean[] = [];
    const dimList: Array<{ width: number; height: number } | null> = [];
    const fpsList: number[] = [];

    for (const ch of opts.chapters) {
      const dur = await probeMediaDurationSec(ch.mp4Path);
      const safeDur = dur > 0 ? dur : 0;
      markers.push({
        id: ch.id,
        title: ch.title,
        startSec: Number(cursor.toFixed(3)),
        endSec: Number((cursor + safeDur).toFixed(3)),
      });
      cursor += safeDur;
      const aDur = await probeStreamDurationSec(ch.mp4Path, 'a:0');
      audioPresence.push(aDur > 0);
      dimList.push(await probeVideoDimensions(ch.mp4Path));
      fpsList.push(await probeVideoFps(ch.mp4Path));
    }

    if (opts.chapters.length === 1) {
      await fs.mkdir(path.dirname(opts.outMp4Path), { recursive: true });
      await fs.copyFile(opts.chapters[0].mp4Path, opts.outMp4Path);
      const totalDur = await probeMediaDurationSec(opts.outMp4Path);
      return { durationSec: totalDur, markers };
    }

    const concatListPath = path.join(workDir, 'chapters_concat.txt');
    const listBody = opts.chapters
      .map((ch) => `file '${ch.mp4Path.replace(/'/g, "'\\''")}'`)
      .join('\n');
    await fs.writeFile(concatListPath, `${listBody}\n`, 'utf8');
    await fs.mkdir(path.dirname(opts.outMp4Path), { recursive: true });

    let streamCopyWorked = false;
    const allSameAudioFlag = audioPresence.every((hasA) => hasA === audioPresence[0]);
    const baseDims = dimList[0];
    const allSameDims =
      baseDims !== null &&
      dimList.every((d) => d !== null && d.width === baseDims.width && d.height === baseDims.height);
    const baseFps = Math.max(10, Math.min(60, Math.round(fpsList[0] || 30)));
    const allSameFps = fpsList.every((f) => Math.abs(f - baseFps) < 0.5);
    if (allSameAudioFlag && allSameDims && allSameFps) {
      try {
        await execFileAsync(
          'ffmpeg',
          [
            '-y',
            '-nostats',
            '-loglevel',
            'warning',
            '-f',
            'concat',
            '-safe',
            '0',
            '-i',
            concatListPath,
            '-c',
            'copy',
            '-movflags',
            '+faststart',
            opts.outMp4Path,
          ],
          { timeout: 180000, maxBuffer: 16 * 1024 * 1024, env: ffEnv }
        );
        const st = await fs.stat(opts.outMp4Path).catch(() => null);
        if (st && st.size > 1024) {
          streamCopyWorked = true;
        }
      } catch {
        streamCopyWorked = false;
      }
    }

    if (!streamCopyWorked) {
      // Fallback re-encode normalizing dimensions, fps, and audio tracks across chapters
      const anyAudio = audioPresence.some(Boolean);
      const args: string[] = ['-y', '-nostats', '-loglevel', 'warning'];
      const filterInputs: string[] = [];
      const normW = baseDims ? (baseDims.width % 2 === 0 ? baseDims.width : baseDims.width + 1) : 0;
      const normH = baseDims ? (baseDims.height % 2 === 0 ? baseDims.height : baseDims.height + 1) : 0;
      for (let i = 0; i < opts.chapters.length; i++) {
        args.push('-i', opts.chapters[i].mp4Path);
        if (normW > 0 && normH > 0) {
          filterInputs.push(
            `[${i}:v]fps=${baseFps},scale=${normW}:${normH}:force_original_aspect_ratio=decrease,pad=${normW}:${normH}:(ow-iw)/2:(oh-ih)/2,format=yuv420p,setsar=1[v${i}]`
          );
        } else {
          filterInputs.push(`[${i}:v]fps=${baseFps},format=yuv420p,setsar=1[v${i}]`);
        }
        if (anyAudio && !audioPresence[i]) {
          // Synthesize matching silent stereo stream for chapters missing audio track
          const d = Math.max(0.5, markers[i].endSec - markers[i].startSec);
          filterInputs.push(`anullsrc=channel_layout=stereo:sample_rate=44100:d=${d.toFixed(3)}[a${i}]`);
        } else if (anyAudio) {
          filterInputs.push(`[${i}:a]aformat=sample_rates=44100:channel_layouts=stereo[a${i}]`);
        }
      }
      const concatPairs = opts.chapters
        .map((_, i) => (anyAudio ? `[v${i}][a${i}]` : `[v${i}]`))
        .join('');
      const filterComplex = `${filterInputs.join(';')};${concatPairs}concat=n=${opts.chapters.length}:v=1:a=${anyAudio ? 1 : 0}[vout]${anyAudio ? '[aout]' : ''}`;
      args.push('-filter_complex', filterComplex, '-map', '[vout]');
      if (anyAudio) {
        args.push('-map', '[aout]', '-c:a', 'aac', '-b:a', '192k');
      } else {
        args.push('-an');
      }
      args.push(
        '-c:v',
        'libx264',
        '-profile:v',
        'main',
        '-pix_fmt',
        'yuv420p',
        '-preset',
        'veryfast',
        '-crf',
        '21',
        '-movflags',
        '+faststart',
        opts.outMp4Path
      );
      await execFileAsync('ffmpeg', args, {
        timeout: 300000,
        maxBuffer: 16 * 1024 * 1024,
        env: ffEnv,
      });
    }

    const totalDur = await probeMediaDurationSec(opts.outMp4Path);
    return { durationSec: totalDur, markers };
  } finally {
    if (ownedWorkDir) {
      await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
    }
  }
}

// ==============================================================================
// Fixed Two-Corner FFmpeg Drawtext Watermark (Update v8)
// ==============================================================================

const WATERMARK_FONT_CANDIDATES = [
  '/usr/share/texmf/fonts/opentype/public/lm/lmroman10-regular.otf',
  '/usr/share/texmf/fonts/opentype/public/lm/lmroman12-regular.otf',
  '/usr/share/fonts/opentype/lm/lmroman10-regular.otf',
  '/usr/share/fonts/opentype/cm-unicode/cmunrm.ttf',
  '/usr/share/texmf/fonts/truetype/public/cm-unicode/cmunrm.ttf',
  '/usr/share/fonts/opentype/stix/STIXTwoText-Regular.otf',
  '/usr/share/fonts/truetype/stix/STIXTwoText-Regular.ttf',
  '/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf',
  '/usr/share/fonts/truetype/noto/NotoSerif-Regular.ttf',
  '/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf',
] as const;

let resolvedWatermarkFontCache: string | null | undefined = undefined;
const watermarkMeasureCache = new Map<
  string,
  { fontSize: number; textWidth: number; textHeight: number }
>();

export async function resolveWatermarkFontFile(): Promise<string | null> {
  if (resolvedWatermarkFontCache !== undefined) {
    return resolvedWatermarkFontCache;
  }
  for (const cand of WATERMARK_FONT_CANDIDATES) {
    try {
      const st = await fs.stat(cand);
      if (st.isFile() && st.size > 0) {
        resolvedWatermarkFontCache = cand;
        return cand;
      }
    } catch {
      // try next candidate
    }
  }
  const ffEnv = { PATH: RUNTIME_PATH };
  for (const family of ['Latin Modern Roman', 'CMU Serif', 'STIX Two Text', 'Liberation Serif', 'Noto Serif', 'DejaVu Serif', 'serif']) {
    try {
      const { stdout } = await execFileAsync('fc-match', ['-f', '%{file}\n', family], {
        timeout: 3000,
        env: ffEnv,
      });
      const matched = stdout.trim().split(/\r?\n/)[0]?.trim() || '';
      if (matched && fsSync.existsSync(matched)) {
        resolvedWatermarkFontCache = matched;
        return matched;
      }
    } catch {
      // try next family
    }
  }
  resolvedWatermarkFontCache = null;
  return null;
}

export function escapeFfmpegDrawtextText(text: string): string {
  // With :expansion=none and unquoted text=, FFmpeg parses two levels (filtergraph + option value):
  // - '\' needs '\\\\', "'" needs "\\\'", ':' needs '\\\:', '%' needs '\%', delimiters [,;[\]] need '\'
  return String(text || '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\\/g, '\\\\\\\\')
    .replace(/'/g, "\\\\\\'")
    .replace(/:/g, '\\\\\\:')
    .replace(/%/g, '\\%')
    .replace(/([,;[\]])/g, '\\$1');
}

function escapeFfmpegOptionPath(filePath: string): string {
  return String(filePath || '')
    .replace(/\\/g, '\\\\')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'")
    .replace(/([,;[\]])/g, '\\$1');
}

async function measureDrawtextTextBox(opts: {
  text: string;
  fontSize: number;
  fontFile: string | null;
  canvasWidth: number;
  canvasHeight: number;
}): Promise<{ width: number; height: number } | null> {
  const ffEnv = { PATH: RUNTIME_PATH };
  const escText = escapeFfmpegDrawtextText(opts.text);
  const fontPart = opts.fontFile ? `fontfile=${escapeFfmpegOptionPath(opts.fontFile)}:` : '';
  const probeW = Math.max(240, Math.min(1920, opts.canvasWidth));
  const probeH = Math.max(80, Math.min(400, opts.canvasHeight));
  const vf = `${fontPart}text=${escText}:expansion=none:fontsize=${opts.fontSize}:fontcolor=white:box=1:boxcolor=white:x=(w-text_w)/2:y=(h-text_h)/2`;
  try {
    const { stdout } = await execFileAsync(
      'ffmpeg',
      [
        '-y',
        '-f',
        'lavfi',
        '-i',
        `color=c=black:s=${probeW}x${probeH}:d=0.05`,
        '-vf',
        `drawtext=${vf},format=gray`,
        '-frames:v',
        '1',
        '-f',
        'rawvideo',
        '-',
      ],
      {
        timeout: 8000,
        maxBuffer: 4 * 1024 * 1024,
        encoding: 'buffer',
        env: ffEnv,
      }
    );
    const buf = Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout || '');
    if (buf.length < probeW * probeH) return null;
    let minX = probeW;
    let maxX = -1;
    let minY = probeH;
    let maxY = -1;
    for (let y = 0; y < probeH; y++) {
      const rowOff = y * probeW;
      for (let x = 0; x < probeW; x++) {
        if (buf[rowOff + x] > 18) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < minX || maxY < minY) return null;
    return { width: maxX - minX + 1, height: maxY - minY + 1 };
  } catch {
    return null;
  }
}

export async function computeWatermarkFontSize(opts: {
  text: string;
  width: number;
  height: number;
  fontFile?: string | null;
}): Promise<{
  fontSize: number;
  textWidth: number;
  textHeight: number;
  maxFontSize: number;
  maxTextWidth: number;
}> {
  const W = Math.max(120, Math.round(opts.width));
  const H = Math.max(120, Math.round(opts.height));
  const isPortrait = H > W;
  // Rule 2: Font size <= 0.020 * H (portrait) and <= 0.032 * H (landscape); floor keeps strictly <= ratio
  const maxFontSize = Math.max(6, Math.floor(H * (isPortrait ? 0.020 : 0.032)));
  const maxTextWidth = Math.floor(0.30 * W);
  const text = (opts.text || WATERMARK_DEFAULT_TEXT).trim() || WATERMARK_DEFAULT_TEXT;
  const fontFile = opts.fontFile === undefined ? await resolveWatermarkFontFile() : opts.fontFile;

  const cacheKey = `${fontFile || 'default'}|${W}x${H}|${maxFontSize}|${text}`;
  const cached = watermarkMeasureCache.get(cacheKey);
  if (cached) {
    return { ...cached, maxFontSize, maxTextWidth };
  }

  let fontSize = maxFontSize;
  let lastWidth = Math.round(fontSize * text.length * 0.48);
  let lastHeight = fontSize;

  for (let attempt = 0; attempt < 5; attempt++) {
    const measured = await measureDrawtextTextBox({
      text,
      fontSize,
      fontFile,
      canvasWidth: W,
      canvasHeight: H,
    });
    if (!measured) {
      // Fallback analytical bound if ffmpeg probe unavailable
      const est = Math.floor((maxTextWidth * 0.94) / Math.max(1, text.length * 0.52));
      fontSize = Math.max(6, Math.min(maxFontSize, est));
      lastWidth = Math.round(fontSize * text.length * 0.48);
      lastHeight = fontSize;
      break;
    }
    lastWidth = measured.width;
    lastHeight = measured.height;
    if (measured.width <= maxTextWidth || fontSize <= 6) {
      break;
    }
    const shrunk = Math.floor((fontSize * (maxTextWidth * 0.96)) / Math.max(1, measured.width));
    fontSize = Math.max(6, Math.min(fontSize - 1, shrunk));
  }

  const out = {
    fontSize,
    textWidth: lastWidth,
    textHeight: lastHeight,
  };
  watermarkMeasureCache.set(cacheKey, out);
  return { ...out, maxFontSize, maxTextWidth };
}

function getFixedCornerPositionExpr(corner: WatermarkCorner): { x: string; y: string } {
  const margin = '0.035*min(w\\,h)';
  switch (corner) {
    case 'top_left':
      return { x: margin, y: margin };
    case 'top_right':
      return { x: `w-text_w-${margin}`, y: margin };
    case 'bottom_left':
      return { x: margin, y: `h-text_h-${margin}` };
    case 'bottom_right':
    default:
      return { x: `w-text_w-${margin}`, y: `h-text_h-${margin}` };
  }
}

export function buildCornerWatermarkFilter(opts: {
  text: string;
  fontSize: number;
  fontFile?: string | null;
  opacity?: number;
  floating?: boolean;
  startCorner?: WatermarkCorner;
  maxMainDurationSec?: number | null;
}): string {
  const text = (opts.text || WATERMARK_DEFAULT_TEXT).trim() || WATERMARK_DEFAULT_TEXT;
  const escText = escapeFfmpegDrawtextText(text);
  const fontPart = opts.fontFile ? `fontfile=${escapeFfmpegOptionPath(opts.fontFile)}:` : '';
  const fontSize = Math.max(6, Math.round(opts.fontSize));
  const opacity = Number.isFinite(opts.opacity)
    ? Math.max(0.3, Math.min(0.8, Number(opts.opacity)))
    : 0.55;

  const baseStyle =
    `${fontPart}text=${escText}:expansion=none:` +
    `fontsize=${fontSize}:fontcolor=white@${opacity.toFixed(2)}:` +
    `shadowcolor=black@0.5:shadowx=1:shadowy=1`;

  const outroGuard =
    opts.maxMainDurationSec && Number.isFinite(opts.maxMainDurationSec) && opts.maxMainDurationSec > 0
      ? `*lt(t\\,${opts.maxMainDurationSec.toFixed(3)})`
      : '';

  const primaryCorner: WatermarkCorner = opts.startCorner || 'bottom_right';
  const secondaryCorner: WatermarkCorner =
    primaryCorner === 'top_left' ? 'bottom_right' : 'top_left';

  if (opts.floating === false) {
    const pos = getFixedCornerPositionExpr(primaryCorner);
    const enableExpr =
      opts.maxMainDurationSec && Number.isFinite(opts.maxMainDurationSec) && opts.maxMainDurationSec > 0
        ? `lt(t\\,${opts.maxMainDurationSec.toFixed(3)})`
        : '1';
    return (
      `drawtext=${baseStyle}:` +
      `x=${pos.x}:y=${pos.y}:` +
      `enable='${enableExpr}':` +
      `alpha='if(lt(t\\,0.4)\\,t/0.4\\,1)'`
    );
  }

  const pos1 = getFixedCornerPositionExpr(primaryCorner);
  const pos2 = getFixedCornerPositionExpr(secondaryCorner);

  // Schedule (30 s cycle):
  //   0..24 s: bottom-right (or primaryCorner) with 0.4 s fade in & 0.4 s fade out
  //   24..30 s: top-left (or secondaryCorner) with 0.4 s fade in & 0.4 s fade out
  // No sliding, no t in any x= or y= expression.
  const dt1 =
    `drawtext=${baseStyle}:` +
    `x=${pos1.x}:y=${pos1.y}:` +
    `enable='lt(mod(t\\,30)\\,24)${outroGuard}':` +
    `alpha='if(lt(mod(t\\,30)\\,0.4)\\,mod(t\\,30)/0.4\\,if(gt(mod(t\\,30)\\,23.6)\\,(24-mod(t\\,30))/0.4\\,1))'`;

  const dt2 =
    `drawtext=${baseStyle}:` +
    `x=${pos2.x}:y=${pos2.y}:` +
    `enable='gte(mod(t\\,30)\\,24)${outroGuard}':` +
    `alpha='if(lt(mod(t\\,30)\\,24.4)\\,(mod(t\\,30)-24)/0.4\\,if(gt(mod(t\\,30)\\,29.6)\\,(30-mod(t\\,30))/0.4\\,1))'`;

  return `${dt1},${dt2}`;
}

export async function applyCornerWatermarkToFinalMp4(opts: {
  mp4Path: string;
  watermark?: Partial<WatermarkSettings> | null;
  maxMainDurationSec?: number | null;
  cleanSourcePath?: string;
  bypassCache?: boolean;
  onLog?: (line: string) => void;
}): Promise<{
  applied: boolean;
  cached: boolean;
  drawtextPasses: number;
  fontSize?: number;
  width?: number;
  height?: number;
  textWidth?: number;
  cacheKey?: string;
}> {
  const wm = normalizeWatermarkSettings(opts.watermark);
  if (!wm.enabled || !wm.text.trim()) {
    return { applied: false, cached: false, drawtextPasses: 0 };
  }

  const inputPath =
    opts.cleanSourcePath && fsSync.existsSync(opts.cleanSourcePath)
      ? opts.cleanSourcePath
      : opts.mp4Path;

  const ffEnv = { PATH: RUNTIME_PATH };
  const [dims, totalDur, fontFile, sourceHash] = await Promise.all([
    probeVideoDimensions(inputPath),
    probeMediaDurationSec(inputPath),
    resolveWatermarkFontFile(),
    sha256File(inputPath),
  ]);

  const W = dims?.width && dims.width > 0 ? dims.width : 1280;
  const H = dims?.height && dims.height > 0 ? dims.height : 720;
  const sizeInfo = await computeWatermarkFontSize({
    text: wm.text,
    width: W,
    height: H,
    fontFile,
  });

  const effectiveOutroCutoff =
    opts.maxMainDurationSec &&
    Number.isFinite(opts.maxMainDurationSec) &&
    opts.maxMainDurationSec > 0 &&
    (totalDur <= 0 || opts.maxMainDurationSec < totalDur - 0.15)
      ? Number(opts.maxMainDurationSec.toFixed(3))
      : null;

  const wmCacheKey = computeRenderCacheKey([
    'corner-wm-v8',
    sourceHash,
    wm.enabled,
    wm.text,
    wm.opacity,
    wm.floating,
    wm.startCorner,
    '30s_24_6_fade0.4',
    sizeInfo.fontSize,
    W,
    H,
    effectiveOutroCutoff !== null ? effectiveOutroCutoff.toFixed(3) : 'full',
    fontFile || 'default',
  ]);

  const wmCachePath = path.join(RENDER_CACHE_DIR, `wm-${wmCacheKey}.mp4`);
  if (!opts.bypassCache && process.env.MATHMOTION_RENDER_CACHE !== '0') {
    try {
      const st = await fs.stat(wmCachePath);
      if (st.size > 1024) {
        await fs.copyFile(wmCachePath, opts.mp4Path);
        opts.onLog?.(
          `[Watermark] Reused corner watermark cache (${wmCacheKey.slice(0, 8)} · ${sizeInfo.fontSize}px on ${W}x${H}).`
        );
        return {
          applied: true,
          cached: true,
          drawtextPasses: 0,
          fontSize: sizeInfo.fontSize,
          width: W,
          height: H,
          textWidth: sizeInfo.textWidth,
          cacheKey: wmCacheKey,
        };
      }
    } catch {
      // Cache miss; apply drawtext filter once below
    }
  }

  const filterStr = buildCornerWatermarkFilter({
    text: wm.text,
    fontSize: sizeInfo.fontSize,
    fontFile,
    opacity: wm.opacity,
    floating: wm.floating,
    startCorner: wm.startCorner,
    maxMainDurationSec: effectiveOutroCutoff,
  });

  const tmpOut = `${opts.mp4Path}.${crypto.randomUUID().slice(0, 8)}.wm.mp4`;
  try {
    await execFileAsync(
      'ffmpeg',
      [
        '-y',
        '-nostats',
        '-loglevel',
        'warning',
        '-i',
        inputPath,
        '-vf',
        filterStr,
        '-c:v',
        'libx264',
        '-profile:v',
        'main',
        '-pix_fmt',
        'yuv420p',
        '-preset',
        'veryfast',
        '-crf',
        '20',
        '-c:a',
        'copy',
        '-movflags',
        '+faststart',
        tmpOut,
      ],
      {
        timeout: Math.max(300000, Math.round(Math.max(10, totalDur) * 4000)),
        maxBuffer: 16 * 1024 * 1024,
        env: ffEnv,
      }
    );

    if (process.env.MATHMOTION_RENDER_CACHE !== '0') {
      try {
        await fs.mkdir(RENDER_CACHE_DIR, { recursive: true });
        const tmpCache = `${wmCachePath}.${process.pid}.tmp`;
        await fs.copyFile(tmpOut, tmpCache);
        await fs.rename(tmpCache, wmCachePath);
      } catch {
        // Best-effort cache write
      }
    }

    await fs.rename(tmpOut, opts.mp4Path);
    opts.onLog?.(
      `[Watermark] Applied fixed two-corner watermark (${sizeInfo.fontSize}px, width ${sizeInfo.textWidth}/${W}px${effectiveOutroCutoff !== null ? `, ends at ${effectiveOutroCutoff.toFixed(1)}s before outro` : ''}).`
    );

    return {
      applied: true,
      cached: false,
      drawtextPasses: 1,
      fontSize: sizeInfo.fontSize,
      width: W,
      height: H,
      textWidth: sizeInfo.textWidth,
      cacheKey: wmCacheKey,
    };
  } finally {
    await fs.rm(tmpOut, { force: true }).catch(() => {});
  }
}

// Exposed only so tests/selftest.ts can exercise the render helpers without running Manim.
export const __testing = {
  isProgressNoise,
  capLogLines,
  acquireRenderSlot: acquireQueueReleaser,
  computeRenderCacheKey,
  getHelperLibFingerprint,
  TERMINAL_LINE_SPLIT_RE,
  getActiveRenders: () => activeRenderCount,
  syncSingleClipWithAudio,
  probeMediaDurationSec,
  probeWavBufferDurationWithFfprobe,
  probeStreamDurationSec,
  scriptHasVoiceoverBlocks,
  probeVideoDimensions,
  verifyVideoNotBlank,
  verifyRenderedVideoIntegrity,
  shouldSkipOutroForPreview,
  muxSyncedLessonAndOutro,
  muxSyncedSegmentedLessonAndOutro,
  muxPreciseMarkVoiceover,
  concatMainAndOutroWithoutAudio,
  concatenateChapterVideos,
  resolveWatermarkFontFile,
  escapeFfmpegDrawtextText,
  computeWatermarkFontSize,
  buildCornerWatermarkFilter,
  applyCornerWatermarkToFinalMp4,
};

export interface StudioReadyStaticCheck {
  forbiddenConstructs: string[];
  longLines: { line: number; length: number; text: string }[];
  voiceoverBlockCount: number;
  sceneCount: number;
  voiceoverCountMatch: boolean;
  assertCount: number;
  layoutOverlaps: string[];
  chapters?: ChapterSpec[];
  sceneObjectCounts?: SceneObjectCountEntry[];
  extendedCheck?: ExtendedStaticCheckResult;
}

export async function evaluateScriptStudioReady(
  code: string,
  sceneName?: string
): Promise<StudioReadyStaticCheck> {
  const cleanCode = String(code || '');
  const codeLines = cleanCode.split(/\r?\n/);

  const forbiddenConstructs: string[] = [];
  const longLines: { line: number; length: number; text: string }[] = [];
  let assertCount = 0;

  for (let idx = 0; idx < codeLines.length; idx++) {
    const ln = codeLines[idx];
    const lineNum = idx + 1;
    const trimmed = ln.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    if (/\b(?:MathTex|Tex)\s*\(/.test(ln) && !trimmed.startsWith('def ')) {
      forbiddenConstructs.push(`Line ${lineNum}: MathTex/Tex forbidden (use book-style DSL / Text)`);
    }
    if (/['"]#[0-9a-fA-F]{6}['"]/.test(ln)) {
      forbiddenConstructs.push(`Line ${lineNum}: hard-coded hex color literal (use cdc_role_colors/palette_id)`);
    }
    if (/^\s*assert\b/.test(ln)) {
      assertCount++;
    }

    // Check Text("...") and equation/note helper literals > 40 chars (excluding with self.voiceover(...) lines)
    if (!/self\.voiceover\s*\(/.test(ln) && !/narration\s*=/.test(ln)) {
      const textCallMatches = ln.matchAll(/\bText\s*\(\s*(['"])((?:\\.|(?!\1).)*)\1/g);
      for (const m of textCallMatches) {
        const val = m[2] || '';
        for (const sub of val.split(/\\n|\n/)) {
          if (sub.length > 40) {
            longLines.push({ line: lineNum, length: sub.length, text: sub.slice(0, 60) });
          }
        }
      }
    }
  }

  const extended = runExtendedStaticCheck(cleanCode, { requireStudioContract: true });
  for (const err of extended.errors) {
    forbiddenConstructs.push(err.message);
  }

  const segs = await analyzeManimSegments(cleanCode, sceneName || '', 16).catch(() => []);
  const emb = await extractEmbeddedNarrationFromCode(cleanCode, segs, sceneName).catch(() => ({
    hasEmbeddedNarration: false,
    narratedCount: 0,
    totalSegments: segs.length,
  }));

  const sceneCount = segs.length;
  const voiceoverBlockCount = emb.narratedCount || extended.voiceoverBlockCount || 0;
  const voiceoverCountMatch =
    sceneCount === 0 || voiceoverBlockCount === 0 || voiceoverBlockCount === sceneCount;

  // Heuristic check for multiple helpers placed into the exact same zone inside one method without FadeOut/arrangement
  const layoutOverlaps: string[] = [];
  const methodBlocks = cleanCode.split(/\n(?=\s{4}def\s+)/);
  for (const blk of methodBlocks) {
    const mMatch = blk.match(/def\s+([a-zA-Z0-9_]+)\s*\(/);
    const mName = mMatch?.[1] || 'method';
    const zoneMatches = [...blk.matchAll(/zone\s*=\s*['"]([a-zA-Z0-9_]+)['"]/g)].map((m) => m[1]);
    const counts = new Map<string, number>();
    for (const z of zoneMatches) {
      counts.set(z, (counts.get(z) || 0) + 1);
    }
    for (const [z, c] of counts.entries()) {
      const fadeOuts = (blk.match(/FadeOut\(/g) || []).length;
      if (c > 1 && fadeOuts === 0) {
        layoutOverlaps.push(`${mName}: ${c} mobjects placed into zone "${z}" without FadeOut separation`);
      }
    }
  }

  return {
    forbiddenConstructs: Array.from(new Set(forbiddenConstructs)).slice(0, 16),
    longLines: longLines.slice(0, 12),
    voiceoverBlockCount,
    sceneCount,
    voiceoverCountMatch,
    assertCount,
    layoutOverlaps,
    chapters: extended.chapters,
    sceneObjectCounts: extended.sceneObjectCounts,
    extendedCheck: extended,
  };
}


# MathMotion Studio update - 4 prompts for Google AI Studio

Paste ONE part at a time.

(Paste PART 1, wait until it replies with the VERIFY output, check the numbers match, then paste PART 2, and so on.
 If a part comes back without VERIFY output, reply: "You did not edit the files. Apply the EDIT blocks to the real files and paste the VERIFY output.")



---

## PART 1 OF 4 - Shared caches, quiet logs, render queue and video cache (server/storagePaths.ts + first half of server/manimRunner.ts)

**IMPORTANT RULES FOR THIS UPDATE (read first)**
- You must EDIT THE REAL FILES ON DISK. Do not just describe or summarize the change.
- Each EDIT below has a FIND block (exact current text) and a REPLACE block. Replace the FIND text with the REPLACE text, character for character, including blank lines and indentation. Do not rewrite, reformat or "improve" anything else.
- If a FIND block is not found exactly (the file was edited since), locate the equivalent code and apply the same intent. SEARCH FIRST: if the new code already exists, do not duplicate it.
- Do not remove any existing feature. Do not rename anything. Do not add new dependencies.
- When finished with this part, run `npm run lint` and fix any errors your edit caused, then reply with: (1) the output of the VERIFY commands, (2) the line number where each EDIT now sits. If any EDIT could not be applied, say exactly which one and why. Never say "done" without the VERIFY output.

### FILE: `server/storagePaths.ts`
#### EDIT 1 in `server/storagePaths.ts`

**FIND** (exact text, appears once):

```

export const TTS_AUDIO_CACHE_DIR = path.join(DATA_DIR, 'cache', 'tts');
export const OUTRO_AUDIO_CACHE_DIR = path.join(DATA_DIR, 'cache', 'outro-audio');

export const JOBS_ROOT = process.env.MATHMOTION_JOBS_DIR
  ? path.resolve(process.env.MATHMOTION_JOBS_DIR)
```

**REPLACE WITH:**

```

export const TTS_AUDIO_CACHE_DIR = path.join(DATA_DIR, 'cache', 'tts');
export const OUTRO_AUDIO_CACHE_DIR = path.join(DATA_DIR, 'cache', 'outro-audio');
// Shared Manim caches: LaTeX/Text SVGs are reused across renders; finished MP4s are reused for identical code.
export const TEX_CACHE_DIR = path.join(DATA_DIR, 'cache', 'manim-tex');
export const TEXT_CACHE_DIR = path.join(DATA_DIR, 'cache', 'manim-texts');
export const RENDER_CACHE_DIR = path.join(DATA_DIR, 'cache', 'manim-renders');

export const JOBS_ROOT = process.env.MATHMOTION_JOBS_DIR
  ? path.resolve(process.env.MATHMOTION_JOBS_DIR)
```

#### EDIT 2 in `server/storagePaths.ts`

**FIND** (exact text, appears once):

```
      await fs.mkdir(path.dirname(PROJECTS_FILE), { recursive: true });
      await fs.mkdir(TTS_AUDIO_CACHE_DIR, { recursive: true });
      await fs.mkdir(OUTRO_AUDIO_CACHE_DIR, { recursive: true });
      await fs.mkdir(JOBS_ROOT, { recursive: true });
      await migrateLegacyTmpStorage();
    })();
```

**REPLACE WITH:**

```
      await fs.mkdir(path.dirname(PROJECTS_FILE), { recursive: true });
      await fs.mkdir(TTS_AUDIO_CACHE_DIR, { recursive: true });
      await fs.mkdir(OUTRO_AUDIO_CACHE_DIR, { recursive: true });
      await fs.mkdir(TEX_CACHE_DIR, { recursive: true });
      await fs.mkdir(TEXT_CACHE_DIR, { recursive: true });
      await fs.mkdir(RENDER_CACHE_DIR, { recursive: true });
      await fs.mkdir(JOBS_ROOT, { recursive: true });
      await migrateLegacyTmpStorage();
    })();
```

### FILE: `server/manimRunner.ts` (edits 1 to 17)
#### EDIT 1 in `server/manimRunner.ts`

**FIND** (exact text, appears once):

```
import {
  MEDIA_DIR,
  JOBS_ROOT,
  ensureStorageDirectories,
} from './storagePaths.ts';
import {
```

**REPLACE WITH:**

```
import {
  MEDIA_DIR,
  JOBS_ROOT,
  TEX_CACHE_DIR,
  TEXT_CACHE_DIR,
  RENDER_CACHE_DIR,
  ensureStorageDirectories,
} from './storagePaths.ts';
import {
```

#### EDIT 2 in `server/manimRunner.ts`

**FIND** (exact text, appears once):

```
    LC_ALL: 'C.UTF-8',
    PYTHONNOUSERSITE: '1',
  };
}

const RESTRICTED_MODULES = [
```

**REPLACE WITH:**

```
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

// Limit simultaneous Manim processes so several renders cannot starve the server or each other.
const MAX_CONCURRENT_RENDERS = Math.max(
  1,
  Math.min(8, Number.parseInt(process.env.MATHMOTION_MAX_CONCURRENT_RENDERS || '2', 10) || 2)
);
let activeRenders = 0;
const renderWaiters: Array<() => void> = [];

async function acquireRenderSlot(onQueued?: (position: number) => void): Promise<() => void> {
  if (activeRenders < MAX_CONCURRENT_RENDERS) {
    activeRenders++;
  } else {
    onQueued?.(renderWaiters.length + 1);
    // The releasing render hands its slot directly to the next waiter (activeRenders stays unchanged).
    await new Promise<void>((resolve) => renderWaiters.push(resolve));
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const next = renderWaiters.shift();
    if (next) {
      next();
    } else {
      activeRenders = Math.max(0, activeRenders - 1);
    }
  };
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
```

#### EDIT 3 in `server/manimRunner.ts`

**FIND** (exact text, appears once):

```
    .replace(/\bTexMobject\s*\(/g, 'MathTex(')
    .replace(/\bTextMobject\s*\(/g, 'Tex(')
    .replace(/\.get_graph\s*\(/g, '.plot(')
    .replace(/(\bFade(?:In|Out)\s*\([^)\n]*?)\bdirection\s*=/g, '$1shift=')
    .replace(/(?<![A-Za-z_])\bopacity\s*=/g, 'fill_opacity=')
    .replace(/(\bSector\s*\([^)]*?)\bouter_radius\s*=/g, '$1radius=')
```

**REPLACE WITH:**

```
    .replace(/\bTexMobject\s*\(/g, 'MathTex(')
    .replace(/\bTextMobject\s*\(/g, 'Tex(')
    .replace(/\.get_graph\s*\(/g, '.plot(')
    .replace(/\brun_time\s*=\s*0(?:\.0*)?(?=\s*[,)])/g, 'run_time=0.05')
    .replace(/(\bFade(?:In|Out)\s*\([^)\n]*?)\bdirection\s*=/g, '$1shift=')
    .replace(/(?<![A-Za-z_])\bopacity\s*=/g, 'fill_opacity=')
    .replace(/(\bSector\s*\([^)]*?)\bouter_radius\s*=/g, '$1radius=')
```

#### EDIT 4 in `server/manimRunner.ts`

**FIND** (exact text, appears once):

```
  orientation: '16:9' | '9:16'
): { width: number; height: number; fps: number; resArg: string; timeoutMultiplier: number } {
  const table: Record<VideoResolution, { w: number; h: number; fps: number; timeoutMultiplier: number }> = {
    '360p': { w: 640, h: 360, fps: 20, timeoutMultiplier: 0.9 },
    '480p': { w: 854, h: 480, fps: 24, timeoutMultiplier: 1.0 },
    '720p': { w: 1280, h: 720, fps: 30, timeoutMultiplier: 1.2 },
    '1080p': { w: 1920, h: 1080, fps: 30, timeoutMultiplier: 1.8 },
```

**REPLACE WITH:**

```
  orientation: '16:9' | '9:16'
): { width: number; height: number; fps: number; resArg: string; timeoutMultiplier: number } {
  const table: Record<VideoResolution, { w: number; h: number; fps: number; timeoutMultiplier: number }> = {
    '360p': { w: 640, h: 360, fps: 15, timeoutMultiplier: 0.9 },
    '480p': { w: 854, h: 480, fps: 24, timeoutMultiplier: 1.0 },
    '720p': { w: 1280, h: 720, fps: 30, timeoutMultiplier: 1.2 },
    '1080p': { w: 1920, h: 1080, fps: 30, timeoutMultiplier: 1.8 },
```

#### EDIT 5 in `server/manimRunner.ts`

**FIND** (exact text, appears once):

```
  const mediaOutDir = path.join(dryDir, 'media');
  try {
    await fs.mkdir(path.join(dryDir, '.mpl'), { recursive: true });
    const helperSrc = path.resolve(process.cwd(), 'manim_helpers', 'cdc_math_lib.py');
    try {
      await fs.copyFile(helperSrc, path.join(dryDir, 'cdc_math_lib.py'));
```

**REPLACE WITH:**

```
  const mediaOutDir = path.join(dryDir, 'media');
  try {
    await fs.mkdir(path.join(dryDir, '.mpl'), { recursive: true });
    await linkSharedManimCaches(mediaOutDir);
    const helperSrc = path.resolve(process.cwd(), 'manim_helpers', 'cdc_math_lib.py');
    try {
      await fs.copyFile(helperSrc, path.join(dryDir, 'cdc_math_lib.py'));
```

#### EDIT 6 in `server/manimRunner.ts`

**FIND** (exact text, appears once):

```

    const args = [
      'render',
      '--dry_run',
      '--fps',
      '1',
```

**REPLACE WITH:**

```

    const args = [
      'render',
      ...MANIM_QUIET_FLAGS,
      '--dry_run',
      '--fps',
      '1',
```

#### EDIT 7 in `server/manimRunner.ts`

**FIND** (exact text, appears once):

```
      let buf = '';
      const pushText = (chunk: Buffer) => {
        buf += chunk.toString('utf8');
        const parts = buf.split(/\r?\n/);
        buf = parts.pop() ?? '';
        for (const p of parts) {
          const cleaned = cleanTerminalLine(p).trim();
          if (cleaned) logs.push(cleaned);
        }
      };
      proc.stdout.on('data', pushText);
```

**REPLACE WITH:**

```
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
```

#### EDIT 8 in `server/manimRunner.ts`

**FIND** (exact text, appears once):

```
      proc.on('close', (code) => {
        clearTimeout(timer);
        const rem = cleanTerminalLine(buf).trim();
        if (rem) logs.push(rem);
        resolve(code ?? 1);
      });
      proc.on('error', () => {
```

**REPLACE WITH:**

```
      proc.on('close', (code) => {
        clearTimeout(timer);
        const rem = cleanTerminalLine(buf).trim();
        if (rem && !isProgressNoise(rem)) logs.push(rem);
        resolve(code ?? 1);
      });
      proc.on('error', () => {
```

#### EDIT 9 in `server/manimRunner.ts`

**FIND** (exact text, appears once):

```
}

export async function executeManimRender(opts: RenderOptions): Promise<RenderResult> {
  const jobId = crypto.randomUUID().slice(0, 12);

  // Remote Cloud Run renderer option
  if (process.env.MANIM_RENDERER_URL) {
    const resp = await fetch(`${process.env.MANIM_RENDERER_URL.replace(/\/$/, '')}/render`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: opts.code,
        sceneName: opts.sceneName,
        resolution: opts.resolution,
        orientation: opts.orientation,
      }),
    });
    const data = await resp.json() as {
      success: boolean;
      videoBase64?: string;
      logs?: string;
      error?: string;
    };
    if (!data.success || !data.videoBase64) {
      return {
        success: false,
```

**REPLACE WITH:**

```
}

export async function executeManimRender(opts: RenderOptions): Promise<RenderResult> {
  const release = await acquireRenderSlot((position) =>
    opts.onLog?.(`[Queue] Waiting for a free render slot (position ${position})...`)
  );
  try {
    return await executeManimRenderUnqueued(opts);
  } finally {
    release();
  }
}

async function executeManimRenderUnqueued(opts: RenderOptions): Promise<RenderResult> {
  const jobId = crypto.randomUUID().slice(0, 12);

  // Remote Cloud Run renderer option
  if (process.env.MANIM_RENDERER_URL) {
    const remoteUrl = `${process.env.MANIM_RENDERER_URL.replace(/\/$/, '')}/render`;
    const remoteTimeoutMs = Math.max(
      60000,
      Number.parseInt(process.env.MANIM_RENDERER_TIMEOUT_MS || '720000', 10) || 720000
    );
    const remoteBody = JSON.stringify({
      code: opts.code,
      sceneName: opts.sceneName,
      resolution: opts.resolution,
      orientation: opts.orientation,
      colorPalette: opts.colorPalette,
      textScale: opts.textScale,
      objectScale: opts.objectScale,
      typingEffect: opts.typingEffect,
    });
    let data:
      | {
          success: boolean;
          videoBase64?: string;
          logs?: string;
          error?: string;
        }
      | null = null;
    let remoteError = '';
    for (let remoteTry = 1; remoteTry <= 2 && !data; remoteTry++) {
      try {
        const resp = await fetch(remoteUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: remoteBody,
          signal: AbortSignal.timeout(remoteTimeoutMs),
        });
        if (resp.status === 502 || resp.status === 503 || resp.status === 504) {
          remoteError = `Remote renderer temporarily unavailable (HTTP ${resp.status}).`;
          await new Promise((r) => setTimeout(r, 1500));
          continue;
        }
        data = (await resp.json()) as {
          success: boolean;
          videoBase64?: string;
          logs?: string;
          error?: string;
        };
      } catch (err) {
        remoteError = err instanceof Error ? err.message : String(err);
      }
    }
    if (!data) {
      return {
        success: false,
        jobId,
        logs: '',
        detailedLogs: '',
        error: `Remote Manim renderer could not be reached: ${remoteError || 'unknown error'}`,
      };
    }
    if (!data.success || !data.videoBase64) {
      return {
        success: false,
```

#### EDIT 10 in `server/manimRunner.ts`

**FIND** (exact text, appears once):

```
  await fs.mkdir(MEDIA_DIR, { recursive: true });
  await fs.mkdir(jobDir, { recursive: true });
  await fs.mkdir(path.join(jobDir, '.mpl'), { recursive: true });

  try {
    // Copy reusable Nepal CDC mathematical component library into job dir
```

**REPLACE WITH:**

```
  await fs.mkdir(MEDIA_DIR, { recursive: true });
  await fs.mkdir(jobDir, { recursive: true });
  await fs.mkdir(path.join(jobDir, '.mpl'), { recursive: true });
  await linkSharedManimCaches(mediaOutDir);

  try {
    // Copy reusable Nepal CDC mathematical component library into job dir
```

#### EDIT 11 in `server/manimRunner.ts`

**FIND** (exact text, appears once):

```
    const resSpec = getResolutionSpec(opts.resolution, opts.orientation);
    const resArg = resSpec.resArg;

    const args = [
      'render',
      '--format=mp4',
      '--fps', String(resSpec.fps),
      '-r', resArg,
```

**REPLACE WITH:**

```
    const resSpec = getResolutionSpec(opts.resolution, opts.orientation);
    const resArg = resSpec.resArg;

    // Identical code + settings + helper library => reuse the previously rendered video.
    // Voice-paced renders also reuse the saved per-scene timeline file. Set MATHMOTION_RENDER_CACHE=0 to disable.
    const renderIsPaced = !!(opts.segmentTimingTargets && opts.segmentTimingTargets.length > 0);
    const renderCacheable = process.env.MATHMOTION_RENDER_CACHE !== '0';
    const cacheSource = runnableSource.split(jobDir).join('__JOBDIR__');
    const renderCacheKey = computeRenderCacheKey([
      'v2',
      cacheSource,
      manimCfg,
      resSpec.fps,
      resSpec.resArg,
      getHelperLibFingerprint(),
      process.env.MATHMOTION_CACHE_SALT || '',
    ]);
    const renderCachePath = path.join(RENDER_CACHE_DIR, `${renderCacheKey}.mp4`);
    const renderCacheTimelinePath = path.join(RENDER_CACHE_DIR, `${renderCacheKey}.timeline.json`);
    let renderCacheHit = false;
    if (renderCacheable) {
      try {
        const cachedStat = await fs.stat(renderCachePath);
        if (cachedStat.size > 1024) {
          if (renderIsPaced) {
            await fs.copyFile(renderCacheTimelinePath, timelineJsonPath);
          }
          renderCacheHit = true;
          opts.onLog?.('[Cache] Identical animation found - reusing the previous render.');
        }
      } catch {
        // no complete cached render yet
      }
    }

    const args = [
      'render',
      ...MANIM_QUIET_FLAGS,
      '--format=mp4',
      '--fps', String(resSpec.fps),
      '-r', resArg,
```

#### EDIT 12 in `server/manimRunner.ts`

**FIND** (exact text, appears once):

```
    const cleanTerminalLine = (raw: string): string =>
      raw.replace(ansiOscRe, '').replace(ansiCsiRe, '').trimEnd();

    const exitCode = await new Promise<number>((resolve) => {
      const proc = spawn(getManimBin(), args, {
        cwd: jobDir,
        env: buildSanitizedEnv(jobDir),
```

**REPLACE WITH:**

```
    const cleanTerminalLine = (raw: string): string =>
      raw.replace(ansiOscRe, '').replace(ansiCsiRe, '').trimEnd();

    const exitCode = renderCacheHit ? 0 : await new Promise<number>((resolve) => {
      const proc = spawn(getManimBin(), args, {
        cwd: jobDir,
        env: buildSanitizedEnv(jobDir),
```

#### EDIT 13 in `server/manimRunner.ts`

**FIND** (exact text, appears once):

```
      let stdoutBuf = '';
      let stderrBuf = '';

      const emitLine = (streamTag: 'stdout' | 'stderr', rawLine: string) => {
        const cleaned = cleanTerminalLine(rawLine);
        const trimmed = cleaned.trim();
        if (!trimmed) return;
        logs.push(trimmed);
        taggedLogs.push(`[${streamTag}] ${cleaned}`);
        opts.onLog?.(trimmed);
```

**REPLACE WITH:**

```
      let stdoutBuf = '';
      let stderrBuf = '';

      let lastEmitted = '';
      const emitLine = (streamTag: 'stdout' | 'stderr', rawLine: string) => {
        const cleaned = cleanTerminalLine(rawLine);
        const trimmed = cleaned.trim();
        if (!trimmed) return;
        if (isProgressNoise(trimmed) || trimmed === lastEmitted) return;
        lastEmitted = trimmed;
        logs.push(trimmed);
        taggedLogs.push(`[${streamTag}] ${cleaned}`);
        opts.onLog?.(trimmed);
```

#### EDIT 14 in `server/manimRunner.ts`

**FIND** (exact text, appears once):

```
      const handleChunk = (streamTag: 'stdout' | 'stderr', chunk: Buffer) => {
        const text = chunk.toString('utf8');
        const combined = (streamTag === 'stdout' ? stdoutBuf : stderrBuf) + text;
        const parts = combined.split(/\r?\n/);
        const remainder = parts.pop() ?? '';
        if (streamTag === 'stdout') {
          stdoutBuf = remainder;
```

**REPLACE WITH:**

```
      const handleChunk = (streamTag: 'stdout' | 'stderr', chunk: Buffer) => {
        const text = chunk.toString('utf8');
        const combined = (streamTag === 'stdout' ? stdoutBuf : stderrBuf) + text;
        const parts = combined.split(TERMINAL_LINE_SPLIT_RE);
        const remainder = parts.pop() ?? '';
        if (streamTag === 'stdout') {
          stdoutBuf = remainder;
```

#### EDIT 15 in `server/manimRunner.ts`

**FIND** (exact text, appears once):

```
      });
    });

    const combinedLogs = logs.join('\n');
    const detailedLogs = taggedLogs.join('\n');

    if (exitCode !== 0) {
      return {
```

**REPLACE WITH:**

```
      });
    });

    const combinedLogs = capLogLines(logs).join('\n');
    const detailedLogs = capLogLines(taggedLogs).join('\n');

    if (exitCode !== 0) {
      return {
```

#### EDIT 16 in `server/manimRunner.ts`

**FIND** (exact text, appears once):

```
      };
    }

    const generatedMp4 = await findGeneratedMp4(mediaOutDir);
    if (!generatedMp4) {
      return {
        success: false,
```

**REPLACE WITH:**

```
      };
    }

    const generatedMp4 = renderCacheHit ? renderCachePath : await findGeneratedMp4(mediaOutDir);
    if (!generatedMp4) {
      return {
        success: false,
```

#### EDIT 17 in `server/manimRunner.ts`

**FIND** (exact text, appears once):

```
      };
    }

    const finalMp4Path = path.join(MEDIA_DIR, `${jobId}.mp4`);
    const ffEnv = { PATH: RUNTIME_PATH };
    let sourceForFinalEncode = generatedMp4;
```

**REPLACE WITH:**

```
      };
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

    const finalMp4Path = path.join(MEDIA_DIR, `${jobId}.mp4`);
    const ffEnv = { PATH: RUNTIME_PATH };
    let sourceForFinalEncode = generatedMp4;
```

(What these do: pass --progress_bar none -v WARNING to Manim, split logs on \r too and drop progress-bar lines, cap logs, share the LaTeX/Text cache between renders, add a render queue (MATHMOTION_MAX_CONCURRENT_RENDERS, default 2), 15 fps for 360p previews, and reuse the finished video when the same code is rendered again.)

Do NOT do the remaining manimRunner.ts edits yet - they come in PART 2.
**VERIFY** (run these and paste the output):
  grep -c "TEX_CACHE_DIR" server/storagePaths.ts   -> expect 2
  grep -c "TEXT_CACHE_DIR" server/storagePaths.ts   -> expect 2
  grep -c "RENDER_CACHE_DIR" server/storagePaths.ts   -> expect 2
  npm run lint   -> expect no new errors

**VERIFY** `server/manimRunner.ts` after PART 1 only:
  grep -c "MANIM_QUIET_FLAGS" server/manimRunner.ts   -> expect 3
  grep -c "TERMINAL_LINE_SPLIT_RE" server/manimRunner.ts   -> expect 3
  grep -c "isProgressNoise" server/manimRunner.ts   -> expect 4
  grep -c "acquireRenderSlot" server/manimRunner.ts   -> expect 2
  grep -c "linkSharedManimCaches" server/manimRunner.ts   -> expect 3
  grep -c "computeRenderCacheKey" server/manimRunner.ts   -> expect 2
  grep -c "getHelperLibFingerprint" server/manimRunner.ts   -> expect 2
  grep -c "RENDER_CACHE_DIR" server/manimRunner.ts   -> expect 5
  grep -c "renderCacheHit" server/manimRunner.ts   -> expect 5


---

## PART 2 OF 4 - Outro cache, queue wrapper, remote renderer fix (second half of server/manimRunner.ts)

**IMPORTANT RULES FOR THIS UPDATE (read first)**
- You must EDIT THE REAL FILES ON DISK. Do not just describe or summarize the change.
- Each EDIT below has a FIND block (exact current text) and a REPLACE block. Replace the FIND text with the REPLACE text, character for character, including blank lines and indentation. Do not rewrite, reformat or "improve" anything else.
- If a FIND block is not found exactly (the file was edited since), locate the equivalent code and apply the same intent. SEARCH FIRST: if the new code already exists, do not duplicate it.
- Do not remove any existing feature. Do not rename anything. Do not add new dependencies.
- When finished with this part, run `npm run lint` and fix any errors your edit caused, then reply with: (1) the output of the VERIFY commands, (2) the line number where each EDIT now sits. If any EDIT could not be applied, say exactly which one and why. Never say "done" without the VERIFY output.

Part 1 must already be applied (check that MANIM_QUIET_FLAGS and acquireRenderSlot exist in server/manimRunner.ts; if not, tell me and stop).

### FILE: `server/manimRunner.ts` (edits 18 to 22)
#### EDIT 18 in `server/manimRunner.ts`

**FIND** (exact text, appears once):

```
    let outroDurationSec: number | undefined;

    // Append default animated "Follow Math's Stuff / Comment / Like / Share" outro
    if (opts.includeBrandingOutro !== false) {
      try {
        opts.onLog?.('[Outro] Rendering branded Math\'s Stuff closing animation...');
        const mainDims = await probeVideoDimensions(generatedMp4);
```

**REPLACE WITH:**

```
    let outroDurationSec: number | undefined;

    // Append default animated "Follow Math's Stuff / Comment / Like / Share" outro
    // 360p is the "Fast Preview" size: skip the extra branded outro render (up to ~45 s) to keep previews quick.
    // Set MATHMOTION_PREVIEW_SKIP_OUTRO=0 to keep the outro on 360p renders too.
    const skipOutroForPreview =
      opts.resolution === '360p' && !opts.separateOutro && process.env.MATHMOTION_PREVIEW_SKIP_OUTRO !== '0';
    if (skipOutroForPreview && opts.includeBrandingOutro !== false) {
      opts.onLog?.('[Preview] Skipping branded outro on the 360p fast preview (it is added at 480p and higher).');
    }
    if (opts.includeBrandingOutro !== false && !skipOutroForPreview) {
      try {
        opts.onLog?.('[Outro] Rendering branded Math\'s Stuff closing animation...');
        const mainDims = await probeVideoDimensions(generatedMp4);
```

#### EDIT 19 in `server/manimRunner.ts`

**FIND** (exact text, appears once):

```
            : '#1C2536';
        const outroScriptPath = path.join(jobDir, 'outro_scene.py');
        const outroMediaDir = path.join(jobDir, 'outro_media');
        await fs.writeFile(
          outroScriptPath,
          `from manim import *\nfrom cdc_math_lib import MathStuffOutroScene\n\n${outroFrameLines}class MathMotionOutro(MathStuffOutroScene):\n    outro_bg = ${JSON.stringify(outroBgHex)}\n`,
          'utf8'
        );

        const outroArgs = [
          'render',
          '--format=mp4',
          '--fps', String(resSpec.fps),
          '-r', outroResArg,
```

**REPLACE WITH:**

```
            : '#1C2536';
        const outroScriptPath = path.join(jobDir, 'outro_scene.py');
        const outroMediaDir = path.join(jobDir, 'outro_media');
        const outroScriptText = `from manim import *\nfrom cdc_math_lib import MathStuffOutroScene\n\n${outroFrameLines}class MathMotionOutro(MathStuffOutroScene):\n    outro_bg = ${JSON.stringify(outroBgHex)}\n`;
        await fs.writeFile(outroScriptPath, outroScriptText, 'utf8');

        // The branded outro is identical for the same size/colour, so render it once and reuse it.
        const outroCacheKey = computeRenderCacheKey([
          'outro-v1',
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
```

#### EDIT 20 in `server/manimRunner.ts`

**FIND** (exact text, appears once):

```
          outroScriptPath,
          'MathMotionOutro',
        ];
        const outroExit = await new Promise<number>((resolve) => {
          const proc = spawn(getManimBin(), outroArgs, {
            cwd: jobDir,
            env: buildSanitizedEnv(jobDir),
```

**REPLACE WITH:**

```
          outroScriptPath,
          'MathMotionOutro',
        ];
        const outroExit = outroCacheHit ? 0 : await new Promise<number>((resolve) => {
          const proc = spawn(getManimBin(), outroArgs, {
            cwd: jobDir,
            env: buildSanitizedEnv(jobDir),
```

#### EDIT 21 in `server/manimRunner.ts`

**FIND** (exact text, appears once):

```
          });
        });

        const outroMp4 = outroExit === 0 ? await findGeneratedMp4(outroMediaDir) : null;
        if (outroMp4) {
          if (opts.separateOutro) {
            // Keep main lesson & outro separate until voiceover audio tracks are synced individually
```

**REPLACE WITH:**

```
          });
        });

        const outroMp4 = outroCacheHit
          ? outroCachePath
          : outroExit === 0
            ? await findGeneratedMp4(outroMediaDir)
            : null;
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
            // Keep main lesson & outro separate until voiceover audio tracks are synced individually
```

#### EDIT 22 in `server/manimRunner.ts`

**FIND** (exact text, appears once):

```
  return tail;
}

```

**REPLACE WITH:**

```
  return tail;
}

// Exposed only so tests/selftest.ts can exercise the render helpers without running Manim.
export const __testing = {
  isProgressNoise,
  capLogLines,
  acquireRenderSlot,
  computeRenderCacheKey,
  getHelperLibFingerprint,
  TERMINAL_LINE_SPLIT_RE,
  getActiveRenders: () => activeRenders,
};

```

(What these do: skip the branded outro on 360p fast previews (set MATHMOTION_PREVIEW_SKIP_OUTRO=0 to keep it), render the outro once and reuse it, wrap rendering in the queue, make the remote Cloud Run renderer receive palette/scale/typing settings with a timeout and one retry, and expose test helpers.)

**VERIFY** (run these and paste the output):
  grep -c "MANIM_QUIET_FLAGS" server/manimRunner.ts   -> expect 4
  grep -c "TERMINAL_LINE_SPLIT_RE" server/manimRunner.ts   -> expect 4
  grep -c "isProgressNoise" server/manimRunner.ts   -> expect 5
  grep -c "acquireRenderSlot" server/manimRunner.ts   -> expect 3
  grep -c "linkSharedManimCaches" server/manimRunner.ts   -> expect 3
  grep -c "computeRenderCacheKey" server/manimRunner.ts   -> expect 4
  grep -c "getHelperLibFingerprint" server/manimRunner.ts   -> expect 4
  grep -c "RENDER_CACHE_DIR" server/manimRunner.ts   -> expect 7
  grep -c "renderCacheHit" server/manimRunner.ts   -> expect 5
  grep -c "outroCacheHit" server/manimRunner.ts   -> expect 5
  grep -c "executeManimRenderUnqueued" server/manimRunner.ts   -> expect 2
  grep -c "__testing" server/manimRunner.ts   -> expect 1
  grep -c "AbortSignal.timeout" server/manimRunner.ts   -> expect 1
  npm run lint   -> expect no new errors


---

## PART 3 OF 4 - Gemini prompt/model settings, Python crash guards, package.json

**IMPORTANT RULES FOR THIS UPDATE (read first)**
- You must EDIT THE REAL FILES ON DISK. Do not just describe or summarize the change.
- Each EDIT below has a FIND block (exact current text) and a REPLACE block. Replace the FIND text with the REPLACE text, character for character, including blank lines and indentation. Do not rewrite, reformat or "improve" anything else.
- If a FIND block is not found exactly (the file was edited since), locate the equivalent code and apply the same intent. SEARCH FIRST: if the new code already exists, do not duplicate it.
- Do not remove any existing feature. Do not rename anything. Do not add new dependencies.
- When finished with this part, run `npm run lint` and fix any errors your edit caused, then reply with: (1) the output of the VERIFY commands, (2) the line number where each EDIT now sits. If any EDIT could not be applied, say exactly which one and why. Never say "done" without the VERIFY output.

### FILE: `server/geminiService.ts`
#### EDIT 1 in `server/geminiService.ts`

**FIND** (exact text, appears once):

```
  return raw.slice(0, 320);
}

async function generateContentWithFallback(
  ai: GoogleGenAI,
  params: {
```

**REPLACE WITH:**

```
  return raw.slice(0, 320);
}

// Models that answered "not found / not supported" are skipped for 10 minutes so every request does not
// waste time (or fail outright) on a model ID that is not available for this API key.
const unavailableGeminiModels = new Map<string, number>();
const MODEL_UNAVAILABLE_TTL_MS = 10 * 60 * 1000;

function isModelUnavailableError(msg: string): boolean {
  return /NOT_FOUND|\b404\b|is not found|not supported for generateContent|no longer available/i.test(msg);
}

async function generateContentWithFallback(
  ai: GoogleGenAI,
  params: {
```

#### EDIT 2 in `server/geminiService.ts`

**FIND** (exact text, appears once):

```
    perAttemptTimeoutMs?: number;
  }
) {
  const modelsToTry: Array<{ model: string; useThinking: boolean }> = [
    { model: 'gemini-4-hydrogen', useThinking: true },
    { model: 'gemini-3.1-flash-lite', useThinking: false },
  ];

  let lastError: unknown;
  const perAttemptMs = params.perAttemptTimeoutMs ?? 55000;

  for (const candidate of modelsToTry) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const config: Record<string, unknown> = {
```

**REPLACE WITH:**

```
    perAttemptTimeoutMs?: number;
  }
) {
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
  const modelsToTry: Array<{ model: string; useThinking: boolean }> =
    envModels.length > 0
      ? envModels
      : [
          { model: 'gemini-4-hydrogen', useThinking: true },
          { model: 'gemini-3.1-flash-lite', useThinking: false },
        ];

  let lastError: unknown;
  const perAttemptMs = params.perAttemptTimeoutMs ?? 55000;

  const nowMs = Date.now();
  for (const [name, until] of unavailableGeminiModels) {
    if (until <= nowMs) unavailableGeminiModels.delete(name);
  }
  const availableModels = modelsToTry.filter((m) => !unavailableGeminiModels.has(m.model));
  const candidatesToTry = availableModels.length > 0 ? availableModels : modelsToTry;

  for (const candidate of candidatesToTry) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const config: Record<string, unknown> = {
```

#### EDIT 3 in `server/geminiService.ts`

**FIND** (exact text, appears once):

```
          const delayMs = 1500 * Math.pow(2, attempt);
          await new Promise((r) => setTimeout(r, delayMs));
          continue;
        }

        throw new Error(formatGeminiError(err));
```

**REPLACE WITH:**

```
          const delayMs = 1500 * Math.pow(2, attempt);
          await new Promise((r) => setTimeout(r, delayMs));
          continue;
        }

        // Model ID unavailable for this key: remember it and move on to the next model instead of failing.
        if (isModelUnavailableError(msg) && candidatesToTry.length > 1) {
          unavailableGeminiModels.set(candidate.model, Date.now() + MODEL_UNAVAILABLE_TTL_MS);
          break;
        }

        throw new Error(formatGeminiError(err));
```

#### EDIT 4 in `server/geminiService.ts`

**FIND** (exact text, appears once):

```
   - For complex multi-step topics (3Blue1Brown visual proofs, multivariable 3D surfaces, Fourier/Taylor series, differential equations, physics/wave/vector simulations, multi-act derivations), structure construct(self) into clean modular helper methods (def act_1_intro(self): ..., def act_2_derivation(self): ...) and clean up each act cleanly before starting the next.
   - NEVER run Transform / ReplacementTransform / FadeTransform / Indicate / FadeOut on an always_redraw(...) or updater-attached mobject while its ValueTracker is animating in the same self.play(...) call (causes bezier.py shape mismatch or zip() crashes). Always finish animating ValueTrackers first or call .clear_updaters() before removing/replacing an updated mobject.
   - NEVER put a ValueTracker inside VGroup/Group or mix non-VMobjects into VGroup; NEVER pass an empty VGroup() or empty Text("") into Transform.
   - When swapping one complex multi-part diagram/panel for a structurally different one, prefer FadeOut(old_grp) followed by FadeIn(new_grp) (or TransformMatchingTex for step-by-step equations with {{...}} tokens) rather than blind Transform between mismatched deep VGroups.
   - Keep 3D Surface grids fast and crisp (resolution=(20, 20) to (28, 28)) so multi-act 3D scenes render reliably within server time limits.`;

```

**REPLACE WITH:**

```
   - For complex multi-step topics (3Blue1Brown visual proofs, multivariable 3D surfaces, Fourier/Taylor series, differential equations, physics/wave/vector simulations, multi-act derivations), structure construct(self) into clean modular helper methods (def act_1_intro(self): ..., def act_2_derivation(self): ...) and clean up each act cleanly before starting the next.
   - NEVER run Transform / ReplacementTransform / FadeTransform / Indicate / FadeOut on an always_redraw(...) or updater-attached mobject while its ValueTracker is animating in the same self.play(...) call (causes bezier.py shape mismatch or zip() crashes). Always finish animating ValueTrackers first or call .clear_updaters() before removing/replacing an updated mobject.
   - NEVER put a ValueTracker inside VGroup/Group or mix non-VMobjects into VGroup; NEVER pass an empty VGroup() or empty Text("") into Transform.
   - SPEED & RELIABILITY BUDGET: keep the whole video under about 45 self.play calls; NEVER create animations inside Python for-loops (animate one ValueTracker with always_redraw instead, or put objects in one VGroup and animate the group once); every MathTex/Tex compiles LaTeX and is slow, so use at most ~25 of them and use Text for plain words and labels.
   - NUMBERS MUST BE COMPUTED, NOT TYPED: calculate every numeric answer (areas, angles, roots, quartiles, rates, etc.) in Python variables first, then insert them into Text or MathTex with Python f-strings, so the diagram, the equations and the narration always show the same correct value. Double-check each result against the problem statement before animating it.
   - For limit-case or tends-to-zero demos, clamp values with the cdc_math_lib helpers: safe_distance(d) keeps a distance >= 0.3 and safe_angle(theta_deg) keeps an angle between 1 and 89 degrees; NEVER build a Line, Angle or Arc of zero length or zero radius.
   - When swapping one complex multi-part diagram/panel for a structurally different one, prefer FadeOut(old_grp) followed by FadeIn(new_grp) (or TransformMatchingTex for step-by-step equations with {{...}} tokens) rather than blind Transform between mismatched deep VGroups.
   - Keep 3D Surface grids fast and crisp (resolution=(20, 20) to (28, 28)) so multi-act 3D scenes render reliably within server time limits.`;

```

### FILE: `manim_helpers/cdc_math_lib.py`
#### EDIT 1 in `manim_helpers/cdc_math_lib.py`

**FIND** (exact text, appears once):

```
_mm_pkg.ParametricFunction.__init__ = _safe_parametric_init  # type: ignore[method-assign]


def _mm_install_visual_regulators(
    scene_cls,
    palette_id: str = "",
```

**REPLACE WITH:**

```
_mm_pkg.ParametricFunction.__init__ = _safe_parametric_init  # type: ignore[method-assign]


# Guard Angle / RightAngle against degenerate (zero-length or parallel) lines, e.g. limit-case demos
# such as "distance -> 0, angle -> 90 degrees". Only the failure path changes: if the original
# constructor raises, a tiny invisible arc is used so the scene keeps rendering instead of crashing.
try:
    _ORIG_ANGLE_INIT = _mm_pkg.Angle.__init__

    def _safe_angle_init(self, line1, line2, *args, **kwargs):
        try:
            _ORIG_ANGLE_INIT(self, line1, line2, *args, **kwargs)
            return
        except Exception as _angle_exc:  # noqa: BLE001
            _first_error = _angle_exc
        try:
            _mm_pkg.VMobject.__init__(self)
            self.lines = (line1, line2)
            self.quadrant = (1, 1)
            self.dot_distance = 0.55
            _stub = _mm_pkg.Arc(radius=0.05, start_angle=0, angle=0.05, stroke_width=0, stroke_opacity=0)
            self.add(_stub)
        except Exception:  # noqa: BLE001
            raise _first_error

    _mm_pkg.Angle.__init__ = _safe_angle_init  # type: ignore[method-assign]
except Exception:  # noqa: BLE001
    pass


# Old-API names that AI-written code still uses. They are added to Python's builtins ONLY when Manim CE
# does not define them, so a NameError turns into a working call instead of a failed render + retry.
try:
    import builtins as _mm_builtins

    def _mm_define_alias(_name, _obj):
        if not hasattr(_mm_pkg, _name) and not hasattr(_mm_builtins, _name):
            setattr(_mm_builtins, _name, _obj)

    _mm_define_alias("ShowCreation", _mm_pkg.Create)
    _mm_define_alias("TextMobject", _mm_pkg.Tex)
    _mm_define_alias("TexMobject", _mm_pkg.MathTex)
    _mm_define_alias("FadeInFromDown", lambda mobject, **kw: _mm_pkg.FadeIn(mobject, shift=_mm_pkg.DOWN, **kw))
    _mm_define_alias("FadeInFrom", lambda mobject, direction=None, **kw: _mm_pkg.FadeIn(
        mobject, shift=(_mm_pkg.DOWN if direction is None else direction), **kw))
    _mm_define_alias("FadeOutAndShift", lambda mobject, direction=None, **kw: _mm_pkg.FadeOut(
        mobject, shift=(_mm_pkg.DOWN if direction is None else direction), **kw))
except Exception:  # noqa: BLE001
    pass


def _mm_install_visual_regulators(
    scene_cls,
    palette_id: str = "",
```

### FILE: `package.json`
#### EDIT 1 in `package.json`

**FIND** (exact text, appears once):

```
    "build": "vite build",
    "preview": "vite preview",
    "clean": "rm -rf dist server.js",
    "lint": "tsc --noEmit"
  },
  "dependencies": {
    "@google/genai": "^3.3.0",
```

**REPLACE WITH:**

```
    "build": "vite build",
    "preview": "vite preview",
    "clean": "rm -rf dist server.js",
    "lint": "tsc --noEmit",
    "smoke": "bash scripts/smoke-test.sh",
    "selftest": "tsx tests/selftest.ts"
  },
  "dependencies": {
    "@google/genai": "^3.3.0",
```

(What these do: skip Gemini models that answer 'not found'; GEMINI_TEXT_MODELS env var to change models without editing code; prompt asks for a play/LaTeX budget, safe_distance/safe_angle helpers and computed numbers; Angle/RightAngle no longer crash on zero-length lines; old Manim names like ShowCreation still work; adds npm scripts selftest and smoke.)

**VERIFY** (run these and paste the output):
  grep -c "GEMINI_TEXT_MODELS" server/geminiService.ts   -> expect 2
  grep -c "unavailableGeminiModels" server/geminiService.ts   -> expect 5
  grep -c "SPEED & RELIABILITY BUDGET" server/geminiService.ts   -> expect 1
  grep -c "_safe_angle_init" manim_helpers/cdc_math_lib.py   -> expect 2
  python3 -m py_compile manim_helpers/cdc_math_lib.py   -> expect no output
  grep -n "selftest\|smoke" package.json   -> expect both scripts listed
  npm run lint   -> expect no new errors


---

## PART 4 OF 4 - Tests, smoke script and the missing Docker files (all NEW files)

**IMPORTANT RULES FOR THIS UPDATE (read first)**
- You must EDIT THE REAL FILES ON DISK. Do not just describe or summarize the change.
- Each EDIT below has a FIND block (exact current text) and a REPLACE block. Replace the FIND text with the REPLACE text, character for character, including blank lines and indentation. Do not rewrite, reformat or "improve" anything else.
- If a FIND block is not found exactly (the file was edited since), locate the equivalent code and apply the same intent. SEARCH FIRST: if the new code already exists, do not duplicate it.
- Do not remove any existing feature. Do not rename anything. Do not add new dependencies.
- When finished with this part, run `npm run lint` and fix any errors your edit caused, then reply with: (1) the output of the VERIFY commands, (2) the line number where each EDIT now sits. If any EDIT could not be applied, say exactly which one and why. Never say "done" without the VERIFY output.

#### CREATE FILE: `tests/selftest.ts` (fast self-test, needs no Manim)

Create this file with EXACTLY this content:

```
// MathMotion Studio self-test: fast checks that need NO Manim, NO network and NO API key.
// Run from the project root:   npm run selftest
// (For a real end-to-end render check use:  npm run smoke)
import assert from 'node:assert/strict';
import {
  __testing,
  getResolutionSpec,
  repairPythonCodeDeterministically,
} from '../server/manimRunner.ts';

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

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
})();

```

#### CREATE FILE: `tests/smoke_scene.py` (tiny scene for the real-render smoke test)

Create this file with EXACTLY this content:

```
# Tiny scene used by scripts/smoke-test.sh to check that Manim, the MathMotion helper library
# and the render pipeline work together. Renders in a few seconds at 360p.
from manim import *
import cdc_math_lib  # noqa: F401  (installs the runtime safety guards)


class SmokeScene(Scene):
    def construct(self):
        self.camera.background_color = "#FFFFFF"
        title = Text("Smoke test", color=BLACK, font_size=36)
        eq = MathTex(r"a^2 + b^2 = c^2", color=BLACK)
        eq.next_to(title, DOWN)
        self.play(FadeIn(title), run_time=0.5)
        self.play(Write(eq), run_time=0.8)

        # A normal angle between two valid lines
        l1 = Line(ORIGIN, RIGHT * 2, color=BLACK)
        l2 = Line(ORIGIN, UP * 2, color=BLACK)
        good = VGroup(l1, l2, Angle(l1, l2, radius=0.5, color=BLUE)).shift(DOWN * 2)
        self.play(Create(good), run_time=0.6)

        # A degenerate angle must never take the whole render down (guarded in cdc_math_lib)
        try:
            z1 = Line(ORIGIN, ORIGIN)
            z2 = Line(ORIGIN, RIGHT)
            self.add(Angle(z1, z2, radius=0.3))
        except Exception:
            pass
        self.wait(0.3)

```

#### CREATE FILE: `scripts/smoke-test.sh` (then run: chmod +x scripts/smoke-test.sh)

Create this file with EXACTLY this content:

```
#!/usr/bin/env bash
# MathMotion Studio smoke test: renders a tiny scene at 360p and checks that an MP4 is produced.
# Run it after every change:   npm run smoke
set -euo pipefail
cd "$(dirname "$0")/.."

MANIM_BIN="${MANIM_BIN:-}"
if [ -z "$MANIM_BIN" ]; then
  for candidate in /opt/manim-env/bin/manim /tmp/mathmotion-opt/manim-env/bin/manim "$(command -v manim || true)"; do
    if [ -n "$candidate" ] && [ -x "$candidate" ]; then MANIM_BIN="$candidate"; break; fi
  done
fi
if [ -z "$MANIM_BIN" ]; then
  echo "SMOKE TEST SKIPPED: Manim not found (set MANIM_BIN=/path/to/manim)"; exit 1
fi

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
cp manim_helpers/cdc_math_lib.py "$WORK/"
[ -d manim_helpers/tex ] && cp -r manim_helpers/tex "$WORK/tex"
cp tests/smoke_scene.py "$WORK/scene.py"
cd "$WORK"

START=$(date +%s)
"$MANIM_BIN" render --progress_bar none -v WARNING --format=mp4 --fps 15 -r 640,360 \
  --media_dir "$WORK/media" scene.py SmokeScene
END=$(date +%s)

MP4="$(find "$WORK/media" -name '*.mp4' -not -path '*partial_movie_files*' | head -1)"
if [ -n "$MP4" ] && [ "$(stat -c%s "$MP4")" -gt 1024 ]; then
  echo "SMOKE TEST PASSED in $((END-START))s"
else
  echo "SMOKE TEST FAILED: no valid MP4 produced"; exit 1
fi

```

#### CREATE FILE: `renderer-service/Dockerfile` (build context is the project root)

Create this file with EXACTLY this content:

```
# MathMotion Studio standalone Manim renderer.
# Build context is the PROJECT ROOT (see docker-compose.yml: context: ..), so the shared
# manim_helpers/cdc_math_lib.py is the single source of truth (no duplicate copy to keep in sync).
# NOTE: written without being able to run a Docker build - test with `docker compose up --build`.
FROM python:3.11-slim

ENV PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PORT=8080

RUN apt-get update && apt-get install -y --no-install-recommends \
      ffmpeg build-essential pkg-config libcairo2-dev libpango1.0-dev \
      texlive-latex-base texlive-latex-recommended texlive-fonts-recommended \
      preview-latex-style dvisvgm fonts-dejavu-core fonts-noto-core \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY renderer-service/requirements.txt /app/requirements.txt
RUN pip install -r /app/requirements.txt && pip install manim

COPY manim_helpers/cdc_math_lib.py /app/cdc_math_lib.py
COPY manim_helpers/tex /app/tex
COPY renderer-service/app.py /app/app.py

RUN useradd --create-home --uid 10001 renderer
USER renderer

EXPOSE 8080
CMD ["sh", "-c", "uvicorn app:app --host 0.0.0.0 --port ${PORT:-8080}"]

```

#### CREATE FILE: `renderer-service/Dockerfile.dockerignore` (keeps the Docker build small)

Create this file with EXACTLY this content:

```
node_modules
data
dist
.git
.aistudio
public
src
media
**/__pycache__
.env

```


Also: in renderer-service/ delete the duplicate cdc_math_lib.py ONLY if it exists and renderer-service/Dockerfile now copies manim_helpers/cdc_math_lib.py (it does). Check renderer-service/docker-compose.yml has `context: ..` and `dockerfile: renderer-service/Dockerfile`; fix it if not.

**VERIFY** (run these and paste the output):
  ls tests scripts renderer-service
  npm run selftest   -> expect "12 passed, 0 failed"
  bash -n scripts/smoke-test.sh   -> expect no output
  npm run lint   -> expect no new errors
Finally, run `npm run smoke` if Manim is installed on the server, and tell me whether it printed SMOKE TEST PASSED.

import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { PARTIAL_MOVIE_CACHE_DIR, SEGMENT_CACHE_DIR } from './storagePaths.ts';

const execFileAsync = promisify(execFile);

const RUNTIME_PATH =
  '/opt/manim-env/bin:/tmp/mathmotion-opt/manim-env/bin:/opt/tts-env/bin:/tmp/mathmotion-opt/tts-env/bin:/usr/local/bin:/usr/bin:/bin';

export interface IsolatedStageInfo {
  index: number;
  methodName: string;
  lineStart: number;
  lineEnd: number;
  methodHash: string;
}

export interface StageIsolationPlan {
  isolated: boolean;
  reason?: string;
  sharedPreludeHash: string;
  stages: IsolatedStageInfo[];
}

export interface CachedStageMetadata {
  index: number;
  methodName: string;
  startSec: number;
  endSec: number;
  durationSec: number;
  mobjectsAtStart: number;
  mobjectsAtEnd: number;
  cacheKey: string;
}

export interface NarrationManifestSegment {
  index: number;
  clipFile: string;
  rawDurationSec: number;
  targetAudioDurSec: number;
  slowFactor: number;
  usesTrackerDuration?: boolean;
}

export interface NarrationManifestCache {
  segments: NarrationManifestSegment[];
}

const HASHED_PARTIAL_RE = /^[0-9a-f]{16,}\.mp4$/i;

export function getManimPartialSubdir(
  mediaOutDir: string,
  pixelHeight: number,
  fps: number,
  sceneName: string
): string {
  return path.join(mediaOutDir, 'videos', 'scene', `${pixelHeight}p${fps}`, 'partial_movie_files', sceneName);
}

/**
 * Hydrates Manim's job-local partial_movie_files directory from the persistent
 * PARTIAL_MOVIE_CACHE_DIR so unchanged animations skip frame rendering across jobs and restarts.
 */
export async function hydratePartialMovieCache(opts: {
  configKey: string;
  mediaOutDir: string;
  pixelHeight: number;
  fps: number;
  sceneName: string;
}): Promise<number> {
  if (process.env.MATHMOTION_RENDER_CACHE === '0') return 0;
  const srcDir = path.join(PARTIAL_MOVIE_CACHE_DIR, opts.configKey);
  const dstDir = getManimPartialSubdir(opts.mediaOutDir, opts.pixelHeight, opts.fps, opts.sceneName);
  try {
    const entries = await fs.readdir(srcDir, { withFileTypes: true });
    const mp4Files = entries.filter((e) => e.isFile() && HASHED_PARTIAL_RE.test(e.name));
    if (mp4Files.length === 0) return 0;
    await fs.mkdir(dstDir, { recursive: true });
    let count = 0;
    for (const entry of mp4Files) {
      const src = path.join(srcDir, entry.name);
      const dst = path.join(dstDir, entry.name);
      try {
        await fs.link(src, dst);
        count++;
      } catch {
        try {
          await fs.copyFile(src, dst);
          count++;
        } catch {
          // ignore individual copy race
        }
      }
    }
    return count;
  } catch {
    return 0;
  }
}

/**
 * Persists newly generated hashed partial animation MP4s back to PARTIAL_MOVIE_CACHE_DIR.
 */
export async function persistPartialMovieCache(opts: {
  configKey: string;
  mediaOutDir: string;
  pixelHeight: number;
  fps: number;
  sceneName: string;
  jobId: string;
}): Promise<number> {
  if (process.env.MATHMOTION_RENDER_CACHE === '0') return 0;
  const srcDir = getManimPartialSubdir(opts.mediaOutDir, opts.pixelHeight, opts.fps, opts.sceneName);
  const dstDir = path.join(PARTIAL_MOVIE_CACHE_DIR, opts.configKey);
  try {
    const entries = await fs.readdir(srcDir, { withFileTypes: true });
    const mp4Files = entries.filter((e) => e.isFile() && HASHED_PARTIAL_RE.test(e.name));
    if (mp4Files.length === 0) return 0;
    await fs.mkdir(dstDir, { recursive: true });
    let saved = 0;
    for (const entry of mp4Files) {
      const src = path.join(srcDir, entry.name);
      const dst = path.join(dstDir, entry.name);
      try {
        const st = await fs.stat(src);
        if (st.size < 512) continue;
        const already = await fs.stat(dst).catch(() => null);
        if (already && already.size >= 512) continue;
        const tmp = `${dst}.${process.pid}.${opts.jobId}.tmp`;
        await fs.copyFile(src, tmp);
        await fs.rename(tmp, dst);
        saved++;
      } catch {
        // best effort
      }
    }
    void pruneDirectoryFiles(dstDir, 14 * 24 * 60 * 60 * 1000, 400);
    return saved;
  } catch {
    return 0;
  }
}

export async function pruneDirectoryFiles(dir: string, maxAgeMs: number, maxFiles: number): Promise<void> {
  try {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    const items: Array<{ full: string; mtime: number }> = [];
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const full = path.join(dir, entry.name);
      const st = await fs.stat(full).catch(() => null);
      if (st) items.push({ full, mtime: st.mtimeMs });
    }
    items.sort((a, b) => b.mtime - a.mtime);
    const cutoff = Date.now() - maxAgeMs;
    for (let i = 0; i < items.length; i++) {
      if (i >= maxFiles || items[i].mtime < cutoff) {
        await fs.rm(items[i].full, { force: true }).catch(() => {});
      }
    }
  } catch {
    // ignore cleanup failure
  }
}

export async function sha256File(filePath: string): Promise<string> {
  const buf = await fs.readFile(filePath);
  return crypto.createHash('sha256').update(buf).digest('hex').slice(0, 32);
}

export function sha256Buffer(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex').slice(0, 32);
}

/**
 * Checks via Python AST whether a scene consists of clean stage methods (LessonScene stages or
 * sequential self.stage() calls in construct()) with no cross-stage custom self.<attr> state.
 */
export async function analyzeStageIsolation(
  code: string,
  sceneName: string,
  targetSegments: Array<{ index: number; lineStart: number; lineEnd: number }>,
  pythonBin?: string
): Promise<StageIsolationPlan> {
  const emptyPlan: StageIsolationPlan = { isolated: false, reason: 'not_eligible', sharedPreludeHash: '', stages: [] };
  if (!targetSegments || targetSegments.length < 2) {
    return emptyPlan;
  }
  const pyExec = pythonBin && fsSync.existsSync(pythonBin) ? pythonBin : 'python3';

  const pyAst = `
import ast, hashlib, json, sys

src = sys.stdin.read()
scene_name = sys.argv[1] if len(sys.argv) > 1 else ""
target_count = int(sys.argv[2]) if len(sys.argv) > 2 else 0

try:
    tree = ast.parse(src)
except Exception as e:
    print(json.dumps({"isolated": False, "reason": f"parse:{e}"}))
    sys.exit(0)

scene_bases = {"Scene", "ThreeDScene", "MovingCameraScene", "ZoomedScene", "LinearTransformationScene", "VectorScene", "GraphScene", "VoiceoverScene", "LessonScene"}
cls_node = None
for node in tree.body:
    if isinstance(node, ast.ClassDef):
        if scene_name and node.name == scene_name:
            cls_node = node
            break
        bases = {b.id if isinstance(b, ast.Name) else b.attr for b in node.bases if isinstance(b, (ast.Name, ast.Attribute))}
        if cls_node is None and (bases & scene_bases or any("Scene" in b for b in bases)):
            cls_node = node

if cls_node is None:
    print(json.dumps({"isolated": False, "reason": "no_scene_class"}))
    sys.exit(0)

bases = {b.id if isinstance(b, ast.Name) else b.attr for b in cls_node.bases if isinstance(b, (ast.Name, ast.Attribute))}
is_lesson_scene = "LessonScene" in bases
methods = {item.name: item for item in cls_node.body if isinstance(item, ast.FunctionDef)}
LESSON_STAGES = ["question", "given_find", "concept", "steps", "verify", "summary"]

ordered_stage_names = []
construct = methods.get("construct")
if is_lesson_scene and construct is None:
    ordered_stage_names = [st for st in LESSON_STAGES if st in methods and methods[st].body]
elif construct is not None and construct.body:
    # Accept construct() whose body is purely setup/clear/self.<stage>() calls
    ok_construct = True
    for stmt in construct.body:
        if isinstance(stmt, ast.Expr) and isinstance(stmt.value, ast.Call):
            fn = stmt.value.func
            if isinstance(fn, ast.Attribute) and isinstance(fn.value, ast.Name) and fn.value.id == "self":
                mname = fn.attr
                if mname in ("setup_lesson", "setup", "clear"):
                    continue
                if mname in methods and not stmt.value.args and not stmt.value.keywords:
                    ordered_stage_names.append(mname)
                    continue
        ok_construct = False
        break
    if not ok_construct:
        ordered_stage_names = []

if len(ordered_stage_names) < 2 or len(ordered_stage_names) != target_count:
    print(json.dumps({"isolated": False, "reason": f"stage_count_mismatch:{len(ordered_stage_names)}!={target_count}"}))
    sys.exit(0)

if len(set(ordered_stage_names)) != len(ordered_stage_names):
    print(json.dumps({"isolated": False, "reason": "duplicate_stage_calls"}))
    sys.exit(0)

BUILTIN_ATTRS = {
    "camera", "mobjects", "foreground_mobjects", "moving_mobjects", "time",
    "pal", "roles", "zones", "pal_id", "lesson_palette_id", "renderer",
    "play", "wait", "add", "remove", "clear", "bring_to_front", "bring_to_back",
    "voiceover", "narrate", "speak", "set_speech_service", "setup_lesson",
    "_mm_speech_service", "_mm_current_voiceover_tracker", "_mm_play_count",
    "_mm_pace_state", "_mm_pacing_active", "_mm_pacing_internal", "_mm_pace_sync_segment",
}

def collect_self_rw(fn_node):
    reads, writes = set(), set()
    for n in ast.walk(fn_node):
        if isinstance(n, ast.Attribute) and isinstance(n.value, ast.Name) and n.value.id == "self":
            if n.attr in BUILTIN_ATTRS:
                continue
            if isinstance(n.ctx, (ast.Store, ast.Del)):
                writes.add(n.attr)
            else:
                reads.add(n.attr)
    return reads, writes

stage_set = set(ordered_stage_names)
setup_writes = set()
for helper_name, helper_fn in methods.items():
    if helper_name not in stage_set and helper_name != "construct":
        _, w = collect_self_rw(helper_fn)
        setup_writes |= w

written_earlier = set(setup_writes)
for st_name in ordered_stage_names:
    r, w = collect_self_rw(methods[st_name])
    # Reading a self.<attr> written by an earlier stage means this stage depends on it
    cross = (r - setup_writes - w) & written_earlier
    if cross:
        print(json.dumps({"isolated": False, "reason": f"cross_stage_attrs:{sorted(cross)}"}))
        sys.exit(0)
    written_earlier |= w

lines = src.splitlines()
# Shared prelude hash = everything in script EXCEPT the stage method bodies (imports, helpers, class fields, setup_lesson, etc.)
exclude_ranges = []
for st_name in ordered_stage_names:
    m = methods[st_name]
    exclude_ranges.append((getattr(m, "lineno", 1), getattr(m, "end_lineno", getattr(m, "lineno", 1))))

prelude_lines = []
for idx, line in enumerate(lines, start=1):
    if any(ls <= idx <= le for ls, le in exclude_ranges):
        continue
    prelude_lines.append(line)
shared_prelude_hash = hashlib.sha256("\\n".join(prelude_lines).encode("utf-8")).hexdigest()[:24]

stages_out = []
for idx, st_name in enumerate(ordered_stage_names):
    m = methods[st_name]
    ls = getattr(m, "lineno", 1)
    le = getattr(m, "end_lineno", ls) or ls
    m_src = "\\n".join(lines[ls - 1:le])
    stages_out.append({
        "index": idx,
        "methodName": st_name,
        "lineStart": ls,
        "lineEnd": le,
        "methodHash": hashlib.sha256(m_src.encode("utf-8")).hexdigest()[:24],
    })

print(json.dumps({
    "isolated": True,
    "sharedPreludeHash": shared_prelude_hash,
    "stages": stages_out,
}))
`;

  try {
    const { stdout } = await new Promise<{ stdout: string }>((resolve, reject) => {
      const proc = spawn(pyExec, ['-c', pyAst, sceneName, String(targetSegments.length)], {
        stdio: ['pipe', 'pipe', 'ignore'],
      });
      let out = '';
      const timer = setTimeout(() => {
        proc.kill('SIGKILL');
        reject(new Error('stage isolation timeout'));
      }, 6000);
      proc.stdout.on('data', (d) => {
        out += d.toString('utf8');
      });
      proc.on('close', () => {
        clearTimeout(timer);
        resolve({ stdout: out });
      });
      proc.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
      proc.stdin.write(code);
      proc.stdin.end();
    });
    const jsonLine = stdout.trim().split(/\r?\n/).pop() || '{}';
    const parsed = JSON.parse(jsonLine) as StageIsolationPlan;
    if (parsed && parsed.isolated && Array.isArray(parsed.stages) && parsed.stages.length === targetSegments.length) {
      return parsed;
    }
    return emptyPlan;
  } catch {
    return emptyPlan;
  }
}

export function computeIsolatedStageKey(opts: {
  sharedPreludeHash: string;
  stage: IsolatedStageInfo;
  slowFactor: number;
  targetAudioDurSec: number;
  resArg: string;
  fps: number;
  frameScale: number;
  colorPalette?: string;
  fastSpeedFactor: number;
  helperFingerprint: string;
}): string {
  return crypto
    .createHash('sha256')
    .update(
      JSON.stringify([
        'seg-stage-v1',
        opts.sharedPreludeHash,
        opts.stage.methodName,
        opts.stage.methodHash,
        opts.slowFactor.toFixed(4),
        opts.targetAudioDurSec.toFixed(3),
        opts.resArg,
        opts.fps,
        opts.frameScale.toFixed(3),
        opts.colorPalette || '',
        opts.fastSpeedFactor.toFixed(2),
        opts.helperFingerprint,
        process.env.MATHMOTION_CACHE_SALT || '',
      ])
    )
    .digest('hex')
    .slice(0, 32);
}

export function getStageCachePaths(stageKey: string): { mp4Path: string; metaPath: string } {
  return {
    mp4Path: path.join(SEGMENT_CACHE_DIR, `seg-${stageKey}.mp4`),
    metaPath: path.join(SEGMENT_CACHE_DIR, `seg-${stageKey}.json`),
  };
}

export async function readCachedStage(stageKey: string): Promise<{ mp4Path: string; meta: CachedStageMetadata } | null> {
  if (process.env.MATHMOTION_RENDER_CACHE === '0') return null;
  const { mp4Path, metaPath } = getStageCachePaths(stageKey);
  try {
    const [st, rawMeta] = await Promise.all([fs.stat(mp4Path), fs.readFile(metaPath, 'utf8')]);
    if (st.size < 512) return null;
    const meta = JSON.parse(rawMeta) as CachedStageMetadata;
    if (!meta || !(meta.durationSec > 0.1)) return null;
    return { mp4Path, meta };
  } catch {
    return null;
  }
}

export async function writeCachedStage(opts: {
  stageKey: string;
  sourceSlicePath: string;
  meta: CachedStageMetadata;
  jobId: string;
}): Promise<void> {
  if (process.env.MATHMOTION_RENDER_CACHE === '0') return;
  const { mp4Path, metaPath } = getStageCachePaths(opts.stageKey);
  try {
    await fs.mkdir(SEGMENT_CACHE_DIR, { recursive: true });
    const tmpMp4 = `${mp4Path}.${process.pid}.${opts.jobId}.tmp`;
    const tmpMeta = `${metaPath}.${process.pid}.${opts.jobId}.tmp`;
    await fs.copyFile(opts.sourceSlicePath, tmpMp4);
    await fs.writeFile(tmpMeta, JSON.stringify(opts.meta), 'utf8');
    await fs.rename(tmpMp4, mp4Path);
    await fs.rename(tmpMeta, metaPath);
    void pruneDirectoryFiles(SEGMENT_CACHE_DIR, 14 * 24 * 60 * 60 * 1000, 500);
  } catch {
    // best effort
  }
}

export async function sliceRawStageClip(opts: {
  sourceMp4: string;
  startSec: number;
  endSec: number;
  outPath: string;
  fps: number;
  preset?: 'ultrafast' | 'superfast' | 'veryfast';
  crf?: number;
  threads?: number;
}): Promise<number> {
  const ffEnv = { PATH: RUNTIME_PATH };
  const start = Math.max(0, opts.startSec);
  const dur = Math.max(0.2, opts.endSec - start);
  const coarse = Math.max(0, start - 2.0);
  const fine = start - coarse;
  const seekArgs =
    coarse > 0.05
      ? ['-ss', coarse.toFixed(4), '-i', opts.sourceMp4, '-ss', fine.toFixed(4)]
      : ['-i', opts.sourceMp4, '-ss', start.toFixed(4)];
  const preset = opts.preset || 'ultrafast';
  const crf = String(opts.crf ?? 18);
  const threads = String(Math.max(1, opts.threads ?? 2));

  await execFileAsync(
    'ffmpeg',
    [
      '-y',
      ...seekArgs,
      '-t',
      dur.toFixed(4),
      '-vf',
      `fps=${opts.fps},format=yuv420p,setsar=1`,
      '-c:v',
      'libx264',
      '-preset',
      preset,
      '-crf',
      crf,
      '-threads',
      threads,
      '-movflags',
      '+faststart',
      '-an',
      opts.outPath,
    ],
    { timeout: 120000, env: ffEnv }
  );
  const { stdout } = await execFileAsync(
    'ffprobe',
    ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', opts.outPath],
    { timeout: 15000, env: ffEnv }
  ).catch(() => ({ stdout: '' }));
  const parsed = Number.parseFloat((stdout || '').trim());
  return Number.isFinite(parsed) && parsed > 0.1 ? parsed : dur;
}

export async function concatNormalizedStageClips(opts: {
  clipPaths: string[];
  outMp4Path: string;
  fps: number;
  workDir: string;
}): Promise<void> {
  const ffEnv = { PATH: RUNTIME_PATH };
  if (opts.clipPaths.length === 1) {
    await fs.copyFile(opts.clipPaths[0], opts.outMp4Path);
    return;
  }
  const listPath = path.join(opts.workDir, 'stage_concat.txt');
  const lines = opts.clipPaths.map((p) => `file '${p.replace(/'/g, "'\\''")}'`);
  await fs.writeFile(listPath, lines.join('\n'), 'utf8');
  try {
    await execFileAsync(
      'ffmpeg',
      ['-y', '-f', 'concat', '-safe', '0', '-i', listPath, '-c', 'copy', '-movflags', '+faststart', opts.outMp4Path],
      { timeout: 120000, env: ffEnv }
    );
  } catch {
    const inputArgs: string[] = [];
    const filterInputs: string[] = [];
    const filterParts: string[] = [];
    for (let i = 0; i < opts.clipPaths.length; i++) {
      inputArgs.push('-i', opts.clipPaths[i]);
      filterParts.push(`[${i}:v]fps=${opts.fps},format=yuv420p,setsar=1[v${i}]`);
      filterInputs.push(`[v${i}]`);
    }
    filterParts.push(`${filterInputs.join('')}concat=n=${opts.clipPaths.length}:v=1:a=0[v]`);
    await execFileAsync(
      'ffmpeg',
      [
        '-y',
        ...inputArgs,
        '-filter_complex',
        filterParts.join(';'),
        '-map',
        '[v]',
        '-c:v',
        'libx264',
        '-profile:v',
        'main',
        '-pix_fmt',
        'yuv420p',
        '-preset',
        'veryfast',
        '-crf',
        '18',
        '-movflags',
        '+faststart',
        opts.outMp4Path,
      ],
      { timeout: 180000, env: ffEnv }
    );
  }
}

export async function readNarrationManifestCache(manifestKey: string): Promise<NarrationManifestCache | null> {
  if (process.env.MATHMOTION_RENDER_CACHE === '0') return null;
  const mfPath = path.join(SEGMENT_CACHE_DIR, `manifest-${manifestKey}.json`);
  try {
    const parsed = JSON.parse(await fs.readFile(mfPath, 'utf8')) as NarrationManifestCache;
    if (!parsed || !Array.isArray(parsed.segments) || parsed.segments.length === 0) return null;
    for (const seg of parsed.segments) {
      const clipPath = path.join(SEGMENT_CACHE_DIR, seg.clipFile);
      const st = await fs.stat(clipPath).catch(() => null);
      if (!st || st.size < 512) return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function writeNarrationManifestCache(
  manifestKey: string,
  manifest: NarrationManifestCache,
  jobId: string
): Promise<void> {
  if (process.env.MATHMOTION_RENDER_CACHE === '0') return;
  const mfPath = path.join(SEGMENT_CACHE_DIR, `manifest-${manifestKey}.json`);
  try {
    await fs.mkdir(SEGMENT_CACHE_DIR, { recursive: true });
    const tmp = `${mfPath}.${process.pid}.${jobId}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(manifest), 'utf8');
    await fs.rename(tmp, mfPath);
  } catch {
    // best effort
  }
}

export async function readSyncedSegmentCache(syncKey: string, ext: 'mkv' | 'mp4'): Promise<{ filePath: string; durationSec: number } | null> {
  if (process.env.MATHMOTION_RENDER_CACHE === '0') return null;
  const filePath = path.join(SEGMENT_CACHE_DIR, `sync-${syncKey}.${ext}`);
  const metaPath = path.join(SEGMENT_CACHE_DIR, `sync-${syncKey}.${ext}.json`);
  try {
    const [st, rawMeta] = await Promise.all([fs.stat(filePath), fs.readFile(metaPath, 'utf8')]);
    if (st.size < 512) return null;
    const parsed = JSON.parse(rawMeta) as { durationSec?: number };
    if (!parsed.durationSec || parsed.durationSec <= 0.1) return null;
    return { filePath, durationSec: parsed.durationSec };
  } catch {
    return null;
  }
}

export async function writeSyncedSegmentCache(opts: {
  syncKey: string;
  ext: 'mkv' | 'mp4';
  sourcePath: string;
  durationSec: number;
  jobId: string;
}): Promise<void> {
  if (process.env.MATHMOTION_RENDER_CACHE === '0') return;
  const filePath = path.join(SEGMENT_CACHE_DIR, `sync-${opts.syncKey}.${opts.ext}`);
  const metaPath = path.join(SEGMENT_CACHE_DIR, `sync-${opts.syncKey}.${opts.ext}.json`);
  try {
    await fs.mkdir(SEGMENT_CACHE_DIR, { recursive: true });
    const tmpFile = `${filePath}.${process.pid}.${opts.jobId}.tmp`;
    const tmpMeta = `${metaPath}.${process.pid}.${opts.jobId}.tmp`;
    await fs.copyFile(opts.sourcePath, tmpFile);
    await fs.writeFile(tmpMeta, JSON.stringify({ durationSec: opts.durationSec }), 'utf8');
    await fs.rename(tmpFile, filePath);
    await fs.rename(tmpMeta, metaPath);
  } catch {
    // best effort
  }
}

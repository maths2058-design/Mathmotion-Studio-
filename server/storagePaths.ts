import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export const DATA_DIR = process.env.MATHMOTION_DATA_DIR
  ? path.resolve(process.env.MATHMOTION_DATA_DIR)
  : path.resolve(process.cwd(), 'data');

export const MEDIA_DIR = process.env.MATHMOTION_MEDIA_DIR
  ? path.resolve(process.env.MATHMOTION_MEDIA_DIR)
  : path.join(DATA_DIR, 'media');

export const PROJECTS_FILE = process.env.MATHMOTION_PROJECTS_FILE
  ? path.resolve(process.env.MATHMOTION_PROJECTS_FILE)
  : path.join(DATA_DIR, 'projects.json');

export const TTS_AUDIO_CACHE_DIR = path.join(DATA_DIR, 'cache', 'tts');
export const OUTRO_AUDIO_CACHE_DIR = path.join(DATA_DIR, 'cache', 'outro-audio');
// Shared Manim caches: LaTeX/Text SVGs are reused across renders; finished MP4s are reused for identical code.
export const TEX_CACHE_DIR = path.join(DATA_DIR, 'cache', 'manim-tex');
export const TEXT_CACHE_DIR = path.join(DATA_DIR, 'cache', 'manim-texts');
export const RENDER_CACHE_DIR = path.join(DATA_DIR, 'cache', 'manim-renders');
export const PARTIAL_MOVIE_CACHE_DIR = path.join(DATA_DIR, 'cache', 'manim-partials');
export const SEGMENT_CACHE_DIR = path.join(DATA_DIR, 'cache', 'manim-segments');
export const EDITOR_ASSETS_DIR = path.join(DATA_DIR, 'editor-assets');
export const MUSIC_UPLOADS_DIR = path.join(DATA_DIR, 'editor-music');
export const CODE_LIBRARY_DIR = process.env.MATHMOTION_CODE_LIBRARY_DIR
  ? path.resolve(process.env.MATHMOTION_CODE_LIBRARY_DIR)
  : path.join(DATA_DIR, 'code-library');
export const CODE_LIBRARY_BACKUP_DIR = process.env.MATHMOTION_CODE_LIBRARY_BACKUP_DIR
  ? path.resolve(process.env.MATHMOTION_CODE_LIBRARY_BACKUP_DIR)
  : path.join(DATA_DIR, 'code-library-backup');
export const SLIDE_DECKS_DIR = process.env.MATHMOTION_SLIDES_DIR
  ? path.resolve(process.env.MATHMOTION_SLIDES_DIR)
  : path.join(DATA_DIR, 'slides');

export function getDataDirPersistenceInfo(): {
  dataDir: string;
  isPersistentConfigured: boolean;
  warning: string | null;
} {
  const hasExplicitPersistentEnv = Boolean(
    process.env.MATHMOTION_DATA_DIR || process.env.MATHMOTION_CODE_LIBRARY_DIR
  );
  const runningInContainerHost = Boolean(
    process.env.K_SERVICE || process.env.CLOUD_RUN_JOB || process.env.RENDER || process.env.FLY_APP_NAME
  );
  const insideTmpOrApp =
    DATA_DIR.startsWith('/tmp') || DATA_DIR.startsWith('/app') || !hasExplicitPersistentEnv;
  const isPersistentConfigured = hasExplicitPersistentEnv && !DATA_DIR.startsWith('/tmp');
  const warning =
    !isPersistentConfigured && (runningInContainerHost || insideTmpOrApp)
      ? 'Your library may be lost when the server restarts because persistent volume storage (MATHMOTION_DATA_DIR) is not configured. Download a backup regularly.'
      : null;
  return {
    dataDir: DATA_DIR,
    isPersistentConfigured,
    warning,
  };
}

export const JOBS_ROOT = process.env.MATHMOTION_JOBS_DIR
  ? path.resolve(process.env.MATHMOTION_JOBS_DIR)
  : path.join(os.tmpdir(), 'mathmotion-jobs');

const LEGACY_TMP_MEDIA_DIR = '/tmp/mathmotion-media';
const LEGACY_TMP_PROJECTS_FILE = '/tmp/mathmotion-projects.json';

let initializedPromise: Promise<void> | null = null;

async function migrateLegacyTmpStorage(): Promise<void> {
  try {
    await fs.access(PROJECTS_FILE);
    return;
  } catch {
    // New persistent file does not exist yet; attempt one-time migration from /tmp if present
  }

  try {
    const raw = await fs.readFile(LEGACY_TMP_PROJECTS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return;

    const migrated: unknown[] = [];
    for (const item of parsed) {
      if (item && typeof item === 'object' && 'videoUrl' in item && typeof item.videoUrl === 'string') {
        const mediaName = path.basename(item.videoUrl);
        const srcPath = path.join(LEGACY_TMP_MEDIA_DIR, mediaName);
        const dstPath = path.join(MEDIA_DIR, mediaName);
        try {
          await fs.access(srcPath);
          await fs.copyFile(srcPath, dstPath);
          migrated.push(item);
        } catch {
          // Skip evicted temp media
        }
      }
    }

    if (migrated.length > 0) {
      await fs.writeFile(PROJECTS_FILE, JSON.stringify(migrated, null, 2), 'utf8');
    }
  } catch {
    // No legacy /tmp storage present
  }
}

export async function ensureStorageDirectories(): Promise<void> {
  if (!initializedPromise) {
    initializedPromise = (async () => {
      await fs.mkdir(DATA_DIR, { recursive: true });
      await fs.mkdir(MEDIA_DIR, { recursive: true });
      await fs.mkdir(path.dirname(PROJECTS_FILE), { recursive: true });
      await fs.mkdir(TTS_AUDIO_CACHE_DIR, { recursive: true });
      await fs.mkdir(OUTRO_AUDIO_CACHE_DIR, { recursive: true });
      await fs.mkdir(TEX_CACHE_DIR, { recursive: true });
      await fs.mkdir(TEXT_CACHE_DIR, { recursive: true });
      await fs.mkdir(RENDER_CACHE_DIR, { recursive: true });
      await fs.mkdir(PARTIAL_MOVIE_CACHE_DIR, { recursive: true });
      await fs.mkdir(SEGMENT_CACHE_DIR, { recursive: true });
      await fs.mkdir(EDITOR_ASSETS_DIR, { recursive: true });
      await fs.mkdir(MUSIC_UPLOADS_DIR, { recursive: true });
      await fs.mkdir(CODE_LIBRARY_DIR, { recursive: true });
      await fs.mkdir(CODE_LIBRARY_BACKUP_DIR, { recursive: true });
      await fs.mkdir(SLIDE_DECKS_DIR, { recursive: true });
      await fs.mkdir(JOBS_ROOT, { recursive: true });
      await migrateLegacyTmpStorage();
    })();
  }
  return initializedPromise;
}

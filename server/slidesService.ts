import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import {
  buildStandaloneSlideDeckHtml,
  detectManimSlideDeck,
  sanitizeDeckId,
  sanitizeSlideFilename,
  type SlideDeckManifest,
  type SlideEventRecord,
  type SlideStepMeta,
} from '../shared/manimSlides.ts';
import { probeMediaDurationSec, type VideoResolution } from './manimRunner.ts';
import { SLIDE_DECKS_DIR, ensureStorageDirectories } from './storagePaths.ts';

const execFileAsync = promisify(execFile);

export const MAX_EMBEDDED_HTML_BYTES = 50 * 1024 * 1024;
const MIN_SLIDE_DURATION_SEC = 0.2;

function getSafeDeckBaseDir(): string {
  return path.resolve(SLIDE_DECKS_DIR);
}

export function resolveSlideDeckDir(rawDeckId: string): string | null {
  const deckId = sanitizeDeckId(rawDeckId);
  if (!deckId) return null;
  const baseDir = getSafeDeckBaseDir();
  const resolved = path.resolve(baseDir, deckId);
  if (!resolved.startsWith(baseDir + path.sep)) return null;
  return resolved;
}

export function resolveSlideMediaFile(rawDeckId: string, rawFilename: string): string | null {
  const deckDir = resolveSlideDeckDir(rawDeckId);
  if (!deckDir) return null;
  const safeName = sanitizeSlideFilename(rawFilename);
  if (!safeName) return null;
  const resolved = path.resolve(deckDir, safeName);
  if (!resolved.startsWith(deckDir + path.sep)) return null;
  return resolved;
}

function getManifestPath(deckDir: string): string {
  return path.join(deckDir, 'manifest.json');
}

async function writeJsonAtomic(targetPath: string, data: unknown): Promise<void> {
  const tmpPath = `${targetPath}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  await fs.rename(tmpPath, targetPath);
}

function buildSlideMediaUrl(deckId: string, filename: string): string {
  return `/api/slides/${encodeURIComponent(deckId)}/media/${encodeURIComponent(filename)}`;
}

function hydrateManifestUrls(manifest: SlideDeckManifest): SlideDeckManifest {
  return {
    ...manifest,
    slides: (manifest.slides || []).map((s) => ({
      ...s,
      clipUrl: s.clipFile ? buildSlideMediaUrl(manifest.id, s.clipFile) : s.clipUrl,
      thumbnailUrl: s.thumbnailFile ? buildSlideMediaUrl(manifest.id, s.thumbnailFile) : s.thumbnailUrl,
    })),
  };
}

export interface NormalizedInterval {
  index: number;
  originalIndex: number;
  segmentIndex?: number;
  startSec: number;
  endSec: number;
  durationSec: number;
  title: string;
  notes: string;
  narration?: string;
  loop: boolean;
  autoNext: boolean;
  playbackRate?: number;
}

/**
 * Normalizes slide event intervals cleanly (A5 / fix S4):
 * - Always reads title/notes/hints using each event's OWN original index (never a shifted loop counter).
 * - If a very short event (< 0.2s) is skipped, merges its duration into the previous slide instead of losing time.
 * - If `notes` is empty and `narration` is available, fills notes with that slide's narration text (A1).
 */
export function normalizeSlideIntervals(
  slideEvents: SlideEventRecord[] | undefined,
  code: string,
  totalDurationSec: number
): NormalizedInterval[] {
  const safeTotal = Number.isFinite(totalDurationSec) && totalDurationSec > 0.1 ? totalDurationSec : 1.0;
  const detected = detectManimSlideDeck(code);
  const hints = detected.slides || [];

  const validEvents = Array.isArray(slideEvents)
    ? slideEvents
        .map((e, pos) => ({
          ...e,
          originalIndex: Number.isFinite(e?.index) ? Number(e.index) : pos,
          startSec: Number(e?.startSec),
          endSec: Number(e?.endSec),
        }))
        .filter((e) => Number.isFinite(e.startSec) && Number.isFinite(e.endSec))
        .map((e) => ({
          ...e,
          startSec: Math.max(0, Math.min(safeTotal, e.startSec)),
          endSec: Math.max(0, Math.min(safeTotal, e.endSec)),
        }))
        .sort((a, b) => a.startSec - b.startSec || a.originalIndex - b.originalIndex)
    : [];

  const intervals: NormalizedInterval[] = [];

  if (validEvents.length > 0) {
    for (let i = 0; i < validEvents.length; i++) {
      const ev = validEvents[i];
      const origIdx = ev.originalIndex;
      const hint = hints[origIdx] || hints[i];
      let startSec = intervals.length === 0 ? 0 : Math.max(0, ev.startSec);
      let endSec = i === validEvents.length - 1 ? safeTotal : Math.min(safeTotal, ev.endSec);

      if (intervals.length > 0) {
        const prev = intervals[intervals.length - 1];
        if (startSec < prev.endSec) {
          startSec = prev.endSec;
        }
      }

      if (endSec - startSec < MIN_SLIDE_DURATION_SEC) {
        if (validEvents.length > 1) {
          // S4 fix: merge the skipped tiny duration into the previous slide instead of losing it
          if (intervals.length > 0 && endSec > intervals[intervals.length - 1].endSec) {
            const prev = intervals[intervals.length - 1];
            prev.endSec = Number(endSec.toFixed(3));
            prev.durationSec = Number((prev.endSec - prev.startSec).toFixed(3));
          }
          continue;
        }
        startSec = 0;
        endSec = safeTotal;
      }

      const rawNarration = (ev.narration || '').trim();
      const rawTitle = (ev.title || hint?.title || '').trim();
      const rawNotes = (ev.notes || hint?.notes || rawNarration || '').trim();

      intervals.push({
        index: intervals.length,
        originalIndex: origIdx,
        segmentIndex: typeof ev.segmentIndex === 'number' ? ev.segmentIndex : undefined,
        startSec: Number(startSec.toFixed(3)),
        endSec: Number(endSec.toFixed(3)),
        durationSec: Number((endSec - startSec).toFixed(3)),
        title: rawTitle || `Slide ${origIdx + 1}`,
        notes: rawNotes,
        ...(rawNarration ? { narration: rawNarration } : {}),
        loop: Boolean(ev.loop ?? hint?.loop),
        autoNext: Boolean(ev.autoNext ?? hint?.autoNext),
        playbackRate:
          typeof ev.playbackRate === 'number' && ev.playbackRate > 0 && ev.playbackRate <= 4
            ? ev.playbackRate
            : undefined,
      });
    }
  }

  // Ensure last slide cleanly reaches safeTotal when trailing tiny event was skipped
  if (intervals.length > 0 && safeTotal - intervals[intervals.length - 1].endSec > 0.01) {
    const last = intervals[intervals.length - 1];
    last.endSec = Number(safeTotal.toFixed(3));
    last.durationSec = Number((last.endSec - last.startSec).toFixed(3));
  }

  // Fallback when slide_events.json was empty (e.g. Slide class with no explicit boundaries or legacy render)
  if (intervals.length === 0) {
    const count = Math.max(1, hints.length);
    const step = safeTotal / count;
    for (let i = 0; i < count; i++) {
      const startSec = i * step;
      const endSec = i === count - 1 ? safeTotal : (i + 1) * step;
      const hint = hints[i];
      intervals.push({
        index: i,
        originalIndex: i,
        startSec: Number(startSec.toFixed(3)),
        endSec: Number(endSec.toFixed(3)),
        durationSec: Number(Math.max(0.1, endSec - startSec).toFixed(3)),
        title: (hint?.title || '').trim() || `Slide ${i + 1}`,
        notes: (hint?.notes || '').trim(),
        loop: Boolean(hint?.loop),
        autoNext: Boolean(hint?.autoNext),
      });
    }
  }

  return intervals;
}

async function probeStreamInfo(filePath: string): Promise<{
  hasAudio: boolean;
  videoDurationSec: number;
  audioDurationSec: number;
}> {
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      [
        '-v',
        'error',
        '-show_entries',
        'stream=codec_type,duration',
        '-show_entries',
        'format=duration',
        '-of',
        'json',
        filePath,
      ],
      { timeout: 15000, maxBuffer: 2 * 1024 * 1024 }
    );
    const parsed = JSON.parse(stdout) as {
      streams?: Array<{ codec_type?: string; duration?: string }>;
      format?: { duration?: string };
    };
    const streams = parsed.streams || [];
    const formatDur = Number(parsed.format?.duration || 0) || 0;
    const vStream = streams.find((s) => s.codec_type === 'video');
    const aStream = streams.find((s) => s.codec_type === 'audio');
    const videoDurationSec = Number(vStream?.duration || formatDur || 0) || 0;
    const audioDurationSec = aStream ? Number(aStream.duration || formatDur || 0) || 0 : 0;
    return {
      hasAudio: Boolean(aStream),
      videoDurationSec,
      audioDurationSec,
    };
  } catch {
    return { hasAudio: false, videoDurationSec: 0, audioDurationSec: 0 };
  }
}

/**
 * Slices a single slide clip from the source MP4 (A6 / fix S2).
 * - Probes the source for an audio stream.
 * - If audio is present, keeps it (`-map 0:v -map 0:a? -c:a aac -b:a 128k -ar 44100`)
 *   with a gentle 60ms fade-out at the slide end to avoid clicks.
 * - Uses `-ss` before `-i` AND re-encodes video+audio for frame-accurate sync.
 * - Verifies output durations with ffprobe (logs warnings if audio < 90% of video or drift > 0.15s).
 */
async function runFfmpegSlice(opts: {
  sourceMp4Path: string;
  outMp4Path: string;
  startSec: number;
  endSec: number;
  fps: number;
  hasSourceAudio: boolean;
  onLog?: (line: string) => void;
}): Promise<{ hasAudio: boolean; durationSec: number; audioDurationSec: number }> {
  const duration = Math.max(0.1, opts.endSec - opts.startSec);
  const fpsVal = opts.fps >= 50 ? 60 : Math.max(15, Math.min(60, Math.round(opts.fps || 30)));
  const fadeOutStart = Math.max(0, duration - 0.06);

  const args = [
    '-y',
    '-hide_banner',
    '-loglevel',
    'error',
    '-ss',
    opts.startSec.toFixed(3),
    '-i',
    opts.sourceMp4Path,
    '-t',
    duration.toFixed(3),
    '-map',
    '0:v:0',
  ];

  if (opts.hasSourceAudio) {
    args.push('-map', '0:a:0?');
  }

  args.push(
    '-r',
    String(fpsVal),
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-preset',
    'veryfast',
    '-crf',
    '20'
  );

  if (opts.hasSourceAudio) {
    args.push(
      '-c:a',
      'aac',
      '-b:a',
      '128k',
      '-ar',
      '44100',
      '-af',
      `afade=t=out:st=${fadeOutStart.toFixed(3)}:d=0.06`
    );
  } else {
    args.push('-an');
  }

  args.push('-movflags', '+faststart', opts.outMp4Path);

  await execFileAsync('ffmpeg', args, { timeout: 120000, maxBuffer: 4 * 1024 * 1024 });

  const probed = await probeStreamInfo(opts.outMp4Path);
  if (Math.abs(probed.videoDurationSec - duration) > 0.15) {
    opts.onLog?.(
      `[Slides] Warning: clip duration ${probed.videoDurationSec.toFixed(2)}s differs from target ${duration.toFixed(2)}s`
    );
  }
  if (opts.hasSourceAudio && probed.hasAudio && probed.videoDurationSec > 0.3) {
    if (probed.audioDurationSec < probed.videoDurationSec * 0.9) {
      opts.onLog?.(
        `[Slides] Warning: clip audio (${probed.audioDurationSec.toFixed(2)}s) is shorter than video (${probed.videoDurationSec.toFixed(2)}s)`
      );
    }
  }
  return {
    hasAudio: probed.hasAudio,
    durationSec: probed.videoDurationSec || duration,
    audioDurationSec: probed.audioDurationSec,
  };
}

async function extractSlideThumbnail(opts: {
  clipMp4Path: string;
  outJpgPath: string;
  durationSec: number;
}): Promise<boolean> {
  const seekSec = Math.max(0, Math.min(Math.max(0, opts.durationSec - 0.08), opts.durationSec * 0.75));
  const runOnce = async (ts: number) => {
    await execFileAsync(
      'ffmpeg',
      [
        '-y',
        '-hide_banner',
        '-loglevel',
        'error',
        '-ss',
        ts.toFixed(3),
        '-i',
        opts.clipMp4Path,
        '-frames:v',
        '1',
        '-q:v',
        '4',
        '-vf',
        'scale=640:-2',
        opts.outJpgPath,
      ],
      { timeout: 30000, maxBuffer: 2 * 1024 * 1024 }
    );
  };

  try {
    await runOnce(seekSec);
    const st = await fs.stat(opts.outJpgPath);
    if (st.size > 0) return true;
  } catch {
    // Fallback to first frame below
  }
  try {
    await runOnce(0);
    const st = await fs.stat(opts.outJpgPath);
    return st.size > 0;
  } catch {
    return false;
  }
}

export interface BuildSlideDeckInput {
  deckId?: string;
  sourceMp4Path: string;
  slideEvents?: SlideEventRecord[];
  code: string;
  sceneClassName: string;
  title?: string;
  orientation: '16:9' | '9:16';
  resolution: VideoResolution;
  fps: number;
  colorPalette?: string;
  fullVideoUrl?: string;
  libraryItemId?: string;
  hasVoiceover?: boolean;
  voiceoverVoice?: string;
  voiceoverLanguage?: 'English' | 'Nepali';
  voiceoverSpeed?: number;
  voiceoverScript?: string;
  voiceEngineUsed?: string;
  silentVoiceLimit?: boolean;
  onLog?: (line: string) => void;
}

export async function buildSlideDeckFromVideo(input: BuildSlideDeckInput): Promise<SlideDeckManifest> {
  await ensureStorageDirectories();
  const safeId =
    (input.deckId && sanitizeDeckId(input.deckId)) ||
    `deck_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
  const deckDir = resolveSlideDeckDir(safeId);
  if (!deckDir) {
    throw new Error('Failed to resolve slide deck storage directory.');
  }

  await fs.mkdir(deckDir, { recursive: true });

  const totalDurationSec = await probeMediaDurationSec(input.sourceMp4Path).catch(() => 0);
  const sourceStreamInfo = await probeStreamInfo(input.sourceMp4Path);
  const intervals = normalizeSlideIntervals(input.slideEvents, input.code, totalDurationSec);
  const effectiveFps = input.fps >= 50 ? 60 : Math.max(15, Math.min(60, Math.round(input.fps || 30)));

  input.onLog?.(
    `[Slides] Slicing ${intervals.length} interactive slide(s) at ${effectiveFps}fps${sourceStreamInfo.hasAudio ? ' (with audio)' : ' (silent)'}...`
  );

  const slides: SlideStepMeta[] = [];
  for (let i = 0; i < intervals.length; i++) {
    const iv = intervals[i];
    const pad = String(i + 1).padStart(2, '0');
    const clipFile = `slide_${pad}.mp4`;
    const thumbFile = `slide_${pad}.jpg`;
    const clipPath = path.join(deckDir, clipFile);
    const thumbPath = path.join(deckDir, thumbFile);

    const sliceRes = await runFfmpegSlice({
      sourceMp4Path: input.sourceMp4Path,
      outMp4Path: clipPath,
      startSec: iv.startSec,
      endSec: iv.endSec,
      fps: effectiveFps,
      hasSourceAudio: sourceStreamInfo.hasAudio,
      onLog: input.onLog,
    });

    const probedClipDur = sliceRes.durationSec || (await probeMediaDurationSec(clipPath).catch(() => iv.durationSec));
    const hasThumb = await extractSlideThumbnail({
      clipMp4Path: clipPath,
      outJpgPath: thumbPath,
      durationSec: probedClipDur || iv.durationSec,
    });

    slides.push({
      index: i,
      slideNumber: i + 1,
      title: iv.title,
      startSec: iv.startSec,
      endSec: iv.endSec,
      durationSec: Number((probedClipDur || iv.durationSec).toFixed(3)),
      ...(iv.segmentIndex !== undefined ? { segmentIndex: iv.segmentIndex } : {}),
      loop: iv.loop,
      autoNext: iv.autoNext,
      playbackRate: iv.playbackRate,
      notes: iv.notes,
      ...(iv.narration ? { narration: iv.narration } : {}),
      clipFile,
      clipUrl: buildSlideMediaUrl(safeId, clipFile),
      hasAudio: sliceRes.hasAudio,
      thumbnailFile: hasThumb ? thumbFile : undefined,
      thumbnailUrl: hasThumb ? buildSlideMediaUrl(safeId, thumbFile) : undefined,
    });
  }

  const nowIso = new Date().toISOString();
  const manifest: SlideDeckManifest = {
    id: safeId,
    title: (input.title || input.sceneClassName || 'Manim Slide Deck').trim().slice(0, 140),
    sceneClassName: input.sceneClassName || 'SlideScene',
    orientation: input.orientation === '9:16' ? '9:16' : '16:9',
    resolution: input.resolution,
    fps: effectiveFps,
    colorPalette: input.colorPalette,
    totalDurationSec: Number((totalDurationSec || slides.reduce((sum, s) => sum + s.durationSec, 0)).toFixed(3)),
    slideCount: slides.length,
    slides,
    fullVideoUrl: input.fullVideoUrl,
    pythonCode: input.code,
    libraryItemId: input.libraryItemId,
    hasVoiceover: Boolean(input.hasVoiceover ?? sourceStreamInfo.hasAudio),
    voiceoverVoice: input.voiceoverVoice,
    voiceoverLanguage: input.voiceoverLanguage,
    voiceoverSpeed: input.voiceoverSpeed,
    voiceoverScript: input.voiceoverScript,
    voiceEngineUsed: input.voiceEngineUsed,
    silentVoiceLimit: Boolean(input.silentVoiceLimit),
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  await writeJsonAtomic(getManifestPath(deckDir), manifest);
  input.onLog?.(`[Slides] Ready: ${slides.length} click-to-advance slide(s) saved.`);
  return manifest;
}

export async function listSlideDecks(): Promise<SlideDeckManifest[]> {
  await ensureStorageDirectories();
  const baseDir = getSafeDeckBaseDir();
  let entries: string[] = [];
  try {
    entries = await fs.readdir(baseDir);
  } catch {
    return [];
  }

  const decks: SlideDeckManifest[] = [];
  for (const entry of entries) {
    const deckId = sanitizeDeckId(entry);
    if (!deckId) continue;
    const deckDir = resolveSlideDeckDir(deckId);
    if (!deckDir) continue;
    try {
      const raw = await fs.readFile(getManifestPath(deckDir), 'utf8');
      const parsed = JSON.parse(raw) as SlideDeckManifest;
      if (parsed && parsed.id && Array.isArray(parsed.slides)) {
        decks.push(hydrateManifestUrls(parsed));
      }
    } catch {
      // Skip malformed or partial deck directories
    }
  }

  decks.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
  return decks;
}

export async function getSlideDeck(rawDeckId: string): Promise<SlideDeckManifest | null> {
  await ensureStorageDirectories();
  const deckDir = resolveSlideDeckDir(rawDeckId);
  if (!deckDir) return null;
  try {
    const raw = await fs.readFile(getManifestPath(deckDir), 'utf8');
    const parsed = JSON.parse(raw) as SlideDeckManifest;
    if (!parsed || !parsed.id || !Array.isArray(parsed.slides)) return null;
    return hydrateManifestUrls(parsed);
  } catch {
    return null;
  }
}

export async function updateSlideDeckMeta(
  rawDeckId: string,
  patch: {
    title?: string;
    slides?: Array<{ index: number; title?: string; notes?: string; loop?: boolean; autoNext?: boolean }>;
  }
): Promise<SlideDeckManifest | null> {
  const deckDir = resolveSlideDeckDir(rawDeckId);
  if (!deckDir) return null;
  const manifest = await getSlideDeck(rawDeckId);
  if (!manifest) return null;

  const nextTitle =
    typeof patch.title === 'string' && patch.title.trim()
      ? patch.title.trim().slice(0, 140)
      : manifest.title;

  const slidePatchMap = new Map(
    (patch.slides || []).map((p) => [p.index, p])
  );

  const nextSlides = manifest.slides.map((slide) => {
    const p = slidePatchMap.get(slide.index);
    if (!p) return slide;
    return {
      ...slide,
      title:
        typeof p.title === 'string' && p.title.trim()
          ? p.title.trim().slice(0, 160)
          : slide.title,
      notes: typeof p.notes === 'string' ? p.notes.slice(0, 4000) : slide.notes,
      loop: typeof p.loop === 'boolean' ? p.loop : slide.loop,
      autoNext: typeof p.autoNext === 'boolean' ? p.autoNext : slide.autoNext,
    };
  });

  const updated: SlideDeckManifest = {
    ...manifest,
    title: nextTitle,
    slides: nextSlides,
    updatedAt: new Date().toISOString(),
  };

  await writeJsonAtomic(getManifestPath(deckDir), updated);
  return hydrateManifestUrls(updated);
}

export async function deleteSlideDeck(rawDeckId: string): Promise<boolean> {
  const deckDir = resolveSlideDeckDir(rawDeckId);
  if (!deckDir) return false;
  try {
    await fs.access(deckDir);
  } catch {
    return false;
  }
  await fs.rm(deckDir, { recursive: true, force: true });
  return true;
}

export async function exportSlideDeckHtmlBuffer(
  rawDeckId: string
): Promise<{
  filename: string;
  html: string;
  embeddedMedia: boolean;
  totalBytes: number;
  exceededLimit?: boolean;
  error?: string;
} | null> {
  const deckDir = resolveSlideDeckDir(rawDeckId);
  if (!deckDir) return null;
  const manifest = await getSlideDeck(rawDeckId);
  if (!manifest) return null;

  let totalBytes = 0;
  for (const s of manifest.slides) {
    if (s.clipFile) {
      const p = resolveSlideMediaFile(manifest.id, s.clipFile);
      if (p) {
        const st = await fs.stat(p).catch(() => null);
        if (st) totalBytes += st.size;
      }
    }
    if (s.thumbnailFile) {
      const p = resolveSlideMediaFile(manifest.id, s.thumbnailFile);
      if (p) {
        const st = await fs.stat(p).catch(() => null);
        if (st) totalBytes += st.size;
      }
    }
  }

  // A8 / S7 fix: NEVER silently drop audio/media when total exceeds cap.
  if (totalBytes > MAX_EMBEDDED_HTML_BYTES) {
    const sizeMb = (totalBytes / (1024 * 1024)).toFixed(1);
    const capMb = (MAX_EMBEDDED_HTML_BYTES / (1024 * 1024)).toFixed(0);
    return {
      filename: '',
      html: '',
      embeddedMedia: false,
      totalBytes,
      exceededLimit: true,
      error: `This narrated slide deck is ${sizeMb} MB (exceeds the ${capMb} MB standalone HTML limit). Export the clips as a ZIP archive instead so no audio or video is dropped.`,
    };
  }

  const embeddedClips = new Map<string, string>();
  const embeddedThumbs = new Map<string, string>();
  for (const s of manifest.slides) {
    if (s.clipFile) {
      const p = resolveSlideMediaFile(manifest.id, s.clipFile);
      if (p) {
        const buf = await fs.readFile(p).catch(() => null);
        if (buf) embeddedClips.set(s.clipFile, `data:video/mp4;base64,${buf.toString('base64')}`);
      }
    }
    if (s.thumbnailFile) {
      const p = resolveSlideMediaFile(manifest.id, s.thumbnailFile);
      if (p) {
        const buf = await fs.readFile(p).catch(() => null);
        if (buf) embeddedThumbs.set(s.thumbnailFile, `data:image/jpeg;base64,${buf.toString('base64')}`);
      }
    }
  }

  const html = buildStandaloneSlideDeckHtml(manifest, embeddedClips, embeddedThumbs);
  const safeTitle =
    (manifest.title || manifest.sceneClassName || 'manim-slides')
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 60) || 'manim-slides';

  return {
    filename: `${safeTitle}_${manifest.fps}fps_slides.html`,
    html,
    embeddedMedia: true,
    totalBytes,
  };
}

/**
 * Exports all slide clips, thumbnails, manifest.json, and a relative-URL index.html as a ZIP archive
 * (used when a narrated deck exceeds the 50 MB standalone HTML embed cap — A8 / S7).
 */
export async function exportSlideDeckZipBuffer(
  rawDeckId: string
): Promise<{ filename: string; zipBuffer: Buffer } | null> {
  const deckDir = resolveSlideDeckDir(rawDeckId);
  if (!deckDir) return null;
  const manifest = await getSlideDeck(rawDeckId);
  if (!manifest) return null;

  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();

  const relManifest: SlideDeckManifest = {
    ...manifest,
    slides: manifest.slides.map((s) => ({
      ...s,
      clipUrl: s.clipFile ? `./${s.clipFile}` : undefined,
      thumbnailUrl: s.thumbnailFile ? `./${s.thumbnailFile}` : undefined,
    })),
  };

  zip.file('manifest.json', JSON.stringify(relManifest, null, 2));
  zip.file('index.html', buildStandaloneSlideDeckHtml(relManifest));

  for (const s of manifest.slides) {
    if (s.clipFile) {
      const p = resolveSlideMediaFile(manifest.id, s.clipFile);
      if (p) {
        const buf = await fs.readFile(p).catch(() => null);
        if (buf) zip.file(s.clipFile, buf);
      }
    }
    if (s.thumbnailFile) {
      const p = resolveSlideMediaFile(manifest.id, s.thumbnailFile);
      if (p) {
        const buf = await fs.readFile(p).catch(() => null);
        if (buf) zip.file(s.thumbnailFile, buf);
      }
    }
  }

  const zipBuffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'STORE' });
  const safeTitle =
    (manifest.title || manifest.sceneClassName || 'manim-slides')
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 60) || 'manim-slides';

  return {
    filename: `${safeTitle}_${manifest.fps}fps_slides.zip`,
    zipBuffer,
  };
}

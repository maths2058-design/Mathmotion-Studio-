import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { promisify } from 'node:util';
import {
  EDITOR_ASSETS_DIR,
  MEDIA_DIR,
  MUSIC_UPLOADS_DIR,
  ensureStorageDirectories,
} from './storagePaths.ts';
import {
  getProject,
  saveProject,
  updateProjectEditor,
  type RenderProjectRecord,
  type StoredSceneSegment,
} from './projectStore.ts';
import { sliceRawStageClip } from './segmentCache.ts';
import {
  applyCornerWatermarkToFinalMp4,
  getResolutionSpec,
  probeMediaDurationSec,
  probeVideoDimensions,
  probeWavBufferDurationWithFfprobe,
  type ManimRenderedSegment,
  type ManimSceneMark,
} from './manimRunner.ts';
import {
  normalizeTextForTts,
  synthesizeVoiceoverWav,
  type VoiceoverLanguage,
  type VoiceoverVoice,
} from './geminiService.ts';
import {
  DEFAULT_EDITOR_SETTINGS,
  EDITOR_VERSION,
  MAX_SCENE_REVERSE_SEC,
  VOICE_BLOCK_COLORS,
  clampEditorNumber,
  computeExpectedVoiceStartSec,
  computeSpeedRampSegments,
  createDefaultEditorTracks,
  evaluateAnnotationAtTime,
  evaluateClipSpeedAtSourceSec,
  getClipTimelineDuration,
  mapClipTimelineOffsetToSourceSec,
  sanitizeEditorState,
  sanitizeSpeedKeys,
  type EditorClip,
  type EditorExtendMode,
  type EditorMarker,
  type EditorState,
  type SpeedKey,
  type StageAssetMeta,
  type TimelineTimingJson,
  type TimingSentenceEntry,
  type VoiceBlockMeta,
} from '../shared/editorTypes.ts';
import {
  DEFAULT_TTS_NUMBER_MODE,
  DEFAULT_WATERMARK_SETTINGS,
  STUDIO_COLOR_PALETTES,
  normalizeExportFps,
  normalizePaletteId,
  normalizeVoiceLimitPolicy,
  normalizeWatermarkSettings,
  type PdfPaletteId,
  type TtsNumberMode,
  type VoiceEngineId,
  type VoiceLimitPolicy,
  type WatermarkSettings,
} from '../shared/studioOptions.ts';

const execFileAsync = promisify(execFile);

const RUNTIME_PATH =
  '/opt/manim-env/bin:/tmp/mathmotion-opt/manim-env/bin:/opt/tts-env/bin:/tmp/mathmotion-opt/tts-env/bin:/usr/local/bin:/usr/bin:/bin';

const VALID_ID_RE = /^[a-zA-Z0-9_-]{2,80}$/;
const VALID_ASSET_FILE_RE = /^[a-zA-Z0-9._-]{1,120}$/;
const ALLOWED_ASSET_EXTS = new Set(['.mp4', '.wav', '.mp3', '.m4a', '.aac', '.ogg', '.jpg', '.jpeg', '.png', '.json']);
const ALLOWED_MUSIC_EXTS = new Set(['.wav', '.mp3', '.m4a', '.aac', '.ogg']);

function getPythonBinForPillow(): string {
  if (process.env.MANIM_PYTHON_BIN && fsSync.existsSync(process.env.MANIM_PYTHON_BIN)) {
    return process.env.MANIM_PYTHON_BIN;
  }
  for (const cand of ['/opt/manim-env/bin/python', '/tmp/mathmotion-opt/manim-env/bin/python', '/usr/bin/python3']) {
    if (fsSync.existsSync(cand)) return cand;
  }
  return 'python3';
}

export function assertValidProjectId(projectId: string): string {
  const clean = String(projectId || '').trim();
  if (!VALID_ID_RE.test(clean)) {
    throw new Error('Invalid project identifier.');
  }
  return clean;
}

export function resolveProjectAssetDir(projectId: string): string {
  const safeId = assertValidProjectId(projectId);
  const base = path.resolve(EDITOR_ASSETS_DIR);
  const dir = path.resolve(base, safeId);
  if (!dir.startsWith(base + path.sep)) {
    throw new Error('Invalid project asset directory path.');
  }
  return dir;
}

export function resolveProjectAssetFile(projectId: string, filename: string): string {
  const baseDir = resolveProjectAssetDir(projectId);
  const cleanFile = path.basename(String(filename || '').trim());
  if (!VALID_ASSET_FILE_RE.test(cleanFile) || cleanFile.includes('..')) {
    throw new Error('Invalid asset filename.');
  }
  const ext = path.extname(cleanFile).toLowerCase();
  if (!ALLOWED_ASSET_EXTS.has(ext)) {
    throw new Error('Unsupported asset file extension.');
  }
  const resolved = path.resolve(baseDir, cleanFile);
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new Error('Asset path escapes project workspace.');
  }
  return resolved;
}

export function resolveMusicFilePath(filename: string): string {
  const base = path.resolve(MUSIC_UPLOADS_DIR);
  const cleanFile = path.basename(String(filename || '').trim());
  if (!VALID_ASSET_FILE_RE.test(cleanFile) || cleanFile.includes('..')) {
    throw new Error('Invalid music filename.');
  }
  const ext = path.extname(cleanFile).toLowerCase();
  if (!ALLOWED_MUSIC_EXTS.has(ext)) {
    throw new Error('Unsupported music file extension.');
  }
  const resolved = path.resolve(base, cleanFile);
  if (!resolved.startsWith(base + path.sep)) {
    throw new Error('Music path escapes music storage.');
  }
  return resolved;
}

export function resolveAssetUrlToLocalPath(assetUrl: string, expectedProjectId?: string): string | null {
  const cleanUrl = String(assetUrl || '').trim();
  if (cleanUrl.startsWith('/api/editor/asset/')) {
    const rest = cleanUrl.slice('/api/editor/asset/'.length);
    const parts = rest.split('/').filter(Boolean);
    if (parts.length !== 2) return null;
    const [projId, file] = parts;
    if (expectedProjectId && projId !== expectedProjectId) {
      // Allow cross-project asset only if ID is valid
      assertValidProjectId(projId);
    }
    return resolveProjectAssetFile(projId, file);
  }
  if (cleanUrl.startsWith('/api/editor/music/')) {
    const file = cleanUrl.slice('/api/editor/music/'.length);
    return resolveMusicFilePath(file);
  }
  if (cleanUrl.startsWith('/api/media/')) {
    const file = path.basename(cleanUrl.slice('/api/media/'.length));
    if (!VALID_ASSET_FILE_RE.test(file) || !file.endsWith('.mp4')) return null;
    const base = path.resolve(MEDIA_DIR);
    const resolved = path.resolve(base, file);
    if (!resolved.startsWith(base + path.sep)) return null;
    return resolved;
  }
  return null;
}

export function splitIntoSentences(text: string): string[] {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const raw = clean
    .split(/(?<=[.!?।])\s+/u)
    .map((s) => s.trim())
    .filter(Boolean);
  if (raw.length <= 1) return raw;
  const merged: string[] = [];
  for (const item of raw) {
    if (merged.length > 0 && item.length < 14) {
      merged[merged.length - 1] = `${merged[merged.length - 1]} ${item}`;
    } else {
      merged.push(item);
    }
  }
  return merged;
}

const peaksWriteQueue = new Map<string, Promise<void>>();

export async function computeAudioWaveformPeaks(
  filePath: string,
  sampleCount = 500,
  cacheDir?: string
): Promise<number[]> {
  const count = Math.max(16, Math.min(500, Math.round(sampleCount)));
  const ffEnv = { PATH: RUNTIME_PATH };
  const targetCacheDir = cacheDir || path.dirname(filePath);
  const peaksCachePath = path.join(targetCacheDir, 'peaks.json');
  const fileKey = path.basename(filePath);
  const st = await fs.stat(filePath).catch(() => null);

  if (st) {
    try {
      const rawCache = await fs.readFile(peaksCachePath, 'utf8');
      const parsed = JSON.parse(rawCache) as Record<
        string,
        { size: number; mtimeMs: number; count: number; peaks: number[] }
      >;
      const cached = parsed?.[fileKey];
      if (
        cached &&
        cached.size === st.size &&
        Math.abs(cached.mtimeMs - st.mtimeMs) < 5 &&
        cached.count === count &&
        Array.isArray(cached.peaks) &&
        cached.peaks.length === count
      ) {
        return cached.peaks;
      }
    } catch {
      // Cache miss
    }
  }

  let peaks: number[] = new Array(count).fill(0.2);
  try {
    const { stdout } = await execFileAsync(
      'ffmpeg',
      ['-v', 'error', '-i', filePath, '-ac', '1', '-ar', '4000', '-f', 's16le', 'pipe:1'],
      { encoding: 'buffer', timeout: 20000, maxBuffer: 24 * 1024 * 1024, env: ffEnv }
    );
    const buf = stdout as unknown as Buffer;
    if (!buf || buf.length < 4) {
      peaks = new Array(count).fill(0.15);
    } else {
      const totalSamples = Math.floor(buf.length / 2);
      if (totalSamples < 1) {
        peaks = new Array(count).fill(0.15);
      } else {
        const step = Math.max(1, Math.floor(totalSamples / count));
        const rawPeaks: number[] = [];
        let maxVal = 0.001;
        for (let i = 0; i < count; i++) {
          const start = i * step;
          const end = Math.min(totalSamples, start + step);
          let peak = 0;
          for (let j = start; j < end; j++) {
            const amp = Math.abs(buf.readInt16LE(j * 2)) / 32768;
            if (amp > peak) peak = amp;
          }
          rawPeaks.push(peak);
          if (peak > maxVal) maxVal = peak;
        }
        const normFactor = maxVal > 0.05 ? 1 / maxVal : 1;
        peaks = rawPeaks.map((p) => Number(Math.min(1, Math.max(0.04, p * normFactor)).toFixed(3)));
      }
    }
  } catch {
    peaks = new Array(count).fill(0.2);
  }

  if (st) {
    const prevLock = peaksWriteQueue.get(peaksCachePath) || Promise.resolve();
    const nextWrite = prevLock
      .catch(() => {})
      .then(async () => {
        await fs.mkdir(targetCacheDir, { recursive: true });
        let mapData: Record<string, { size: number; mtimeMs: number; count: number; peaks: number[] }> = {};
        try {
          mapData = JSON.parse(await fs.readFile(peaksCachePath, 'utf8'));
        } catch {
          mapData = {};
        }
        mapData[fileKey] = {
          size: st.size,
          mtimeMs: Math.round(st.mtimeMs),
          count,
          peaks,
        };
        const tmp = `${peaksCachePath}.${process.pid}.tmp`;
        await fs.writeFile(tmp, JSON.stringify(mapData), 'utf8');
        await fs.rename(tmp, peaksCachePath);
      })
      .catch(() => {});
    peaksWriteQueue.set(peaksCachePath, nextWrite);
    await nextWrite;
  }

  return peaks;
}

export async function generateClipThumbnails(
  mp4Path: string,
  outDir: string,
  prefix: string,
  projectId: string,
  count = 5
): Promise<string[]> {
  const ffEnv = { PATH: RUNTIME_PATH };
  const safeCount = Math.max(1, Math.min(10, count));
  await fs.mkdir(outDir, { recursive: true });
  const dur = await probeMediaDurationSec(mp4Path).catch(() => 0);
  const urls: string[] = [];

  const tasks = Array.from({ length: safeCount }, (_, i) => i);
  const batchSize = 3;
  for (let b = 0; b < tasks.length; b += batchSize) {
    const batch = tasks.slice(b, b + batchSize);
    await Promise.all(
      batch.map(async (i) => {
        const thumbFile = `${prefix}_t${i}.jpg`;
        const thumbPath = path.join(outDir, thumbFile);
        const already = await fs.stat(thumbPath).catch(() => null);
        if (!already || already.size < 120) {
          const seekSec = dur > 0.2 ? Math.max(0, ((i + 0.5) / safeCount) * dur) : 0;
          await execFileAsync(
            'ffmpeg',
            [
              '-y', '-nostats', '-loglevel', 'error',
              '-threads', '1',
              '-ss', seekSec.toFixed(3),
              '-i', mp4Path,
              '-vframes', '1',
              '-vf', 'scale=160:-2',
              '-q:v', '7',
              thumbPath,
            ],
            { timeout: 15000, env: ffEnv }
          ).catch(() => {});
        }
      })
    );
  }
  for (let i = 0; i < safeCount; i++) {
    const thumbFile = `${prefix}_t${i}.jpg`;
    const thumbPath = path.join(outDir, thumbFile);
    const check = await fs.stat(thumbPath).catch(() => null);
    if (check && check.size > 100) {
      urls.push(`/api/editor/asset/${projectId}/${thumbFile}`);
    }
  }
  return urls;
}

export async function buildEditorAssetsAndStateForProject(opts: {
  projectId: string;
  mainMp4Path: string;
  orientation: '16:9' | '9:16';
  fps?: number;
  segmentTimeline?: ManimRenderedSegment[];
  sceneSegments?: StoredSceneSegment[];
  sceneMarks?: ManimSceneMark[];
  stageMethodNames?: string[];
  stageCacheKeys?: string[];
  stageWavs?: Array<{ index: number; wavBuffer: Buffer; narration?: string }>;
  sentenceWavsByBlock?: Array<{
    blockIndex: number;
    sentences: Array<{
      sentenceIndex: number;
      text: string;
      spokenText: string;
      wavBuffer: Buffer;
      voiceName?: string;
      voiceLanguage?: 'English' | 'Nepali';
      voiceSpeed?: number;
    }>;
  }>;
  voiceName?: string;
  voiceLanguage?: 'English' | 'Nepali';
  voiceSpeed?: number;
  ttsNumberMode?: TtsNumberMode;
  maxMainDurationSec?: number;
  skipAudioExtraction?: boolean;
  onProgress?: (current: number, total: number, stageLabel: string) => void;
}): Promise<{ timing: TimelineTimingJson; timingUrl: string; editor: EditorState }> {
  await ensureStorageDirectories();
  const projectId = assertValidProjectId(opts.projectId);
  const assetDir = resolveProjectAssetDir(projectId);
  await fs.mkdir(assetDir, { recursive: true });

  const probedDur = await probeMediaDurationSec(opts.mainMp4Path).catch(() => 0);
  const totalMainDur =
    opts.maxMainDurationSec && opts.maxMainDurationSec > 0.2
      ? Math.min(probedDur > 0 ? probedDur : opts.maxMainDurationSec, opts.maxMainDurationSec)
      : Math.max(0.5, probedDur || 8);
  const targetFps = Math.max(12, Math.min(60, opts.fps || 30));

  // Build normalized stage intervals
  let rawStages: Array<{ index: number; startSec: number; endSec: number; label: string; methodName: string; cacheKey?: string; narration?: string }> = [];
  if (opts.segmentTimeline && opts.segmentTimeline.length > 0) {
    const sorted = [...opts.segmentTimeline].sort((a, b) => a.index - b.index);
    rawStages = sorted.map((st, idx) => {
      const segMeta = opts.sceneSegments?.find((s) => s.index === st.index) ?? opts.sceneSegments?.[idx];
      const clampedStart = Math.max(0, Math.min(totalMainDur - 0.1, st.startSec));
      const nextStart = sorted[idx + 1]?.startSec;
      const clampedEnd = Math.min(
        totalMainDur,
        Math.max(clampedStart + 0.15, nextStart !== undefined ? Math.min(st.endSec, nextStart) : st.endSec)
      );
      return {
        index: st.index,
        startSec: Number(clampedStart.toFixed(3)),
        endSec: Number(clampedEnd.toFixed(3)),
        label: segMeta?.label || `Scene ${idx + 1}`,
        methodName: opts.stageMethodNames?.[idx] || `stage_${st.index}`,
        cacheKey: opts.stageCacheKeys?.[idx],
        narration: segMeta?.narration,
      };
    });
  } else if (opts.sceneSegments && opts.sceneSegments.length > 0) {
    const totalEst = opts.sceneSegments.reduce((acc, s) => acc + Math.max(1, s.estimatedDurationSec || 4), 0) || 1;
    let cursor = 0;
    rawStages = opts.sceneSegments.map((seg, idx) => {
      const share =
        idx === opts.sceneSegments!.length - 1
          ? Math.max(0.25, totalMainDur - cursor)
          : Math.max(0.25, ((seg.estimatedDurationSec || 4) / totalEst) * totalMainDur);
      const startSec = Number(cursor.toFixed(3));
      const endSec = Number(Math.min(totalMainDur, cursor + share).toFixed(3));
      cursor = endSec;
      return {
        index: seg.index,
        startSec,
        endSec,
        label: seg.label || `Scene ${idx + 1}`,
        methodName: opts.stageMethodNames?.[idx] || `stage_${seg.index}`,
        cacheKey: opts.stageCacheKeys?.[idx],
        narration: seg.narration,
      };
    });
  } else {
    rawStages = [
      {
        index: 0,
        startSec: 0,
        endSec: Number(totalMainDur.toFixed(3)),
        label: 'Scene 1',
        methodName: 'construct',
      },
    ];
  }

  const stages: StageAssetMeta[] = [];
  const sceneClips: EditorClip[] = [];
  let stageTimelineCursor = 0;

  for (let i = 0; i < rawStages.length; i++) {
    const st = rawStages[i];
    opts.onProgress?.(i + 1, rawStages.length, st.label);
    const stageFile = `stage_${st.index}.mp4`;
    const stageOutPath = path.join(assetDir, stageFile);
    const slicedDur = await sliceRawStageClip({
      sourceMp4: opts.mainMp4Path,
      startSec: st.startSec,
      endSec: st.endSec,
      outPath: stageOutPath,
      fps: targetFps,
      preset: 'ultrafast',
      crf: 20,
      threads: 2,
    }).catch(() => Math.max(0.25, st.endSec - st.startSec));

    const thumbUrls = await generateClipThumbnails(
      stageOutPath,
      assetDir,
      `stage_${st.index}`,
      projectId,
      Math.min(6, Math.max(2, Math.round(slicedDur / 2)))
    );

    const actualStart = Number(stageTimelineCursor.toFixed(3));
    const actualEnd = Number((actualStart + slicedDur).toFixed(3));
    stageTimelineCursor = actualEnd;

    const srcUrl = `/api/editor/asset/${projectId}/${stageFile}`;
    stages.push({
      index: st.index,
      methodName: st.methodName,
      label: st.label,
      cacheKey: st.cacheKey,
      file: stageFile,
      src: srcUrl,
      startSec: actualStart,
      endSec: actualEnd,
      durationSec: Number(slicedDur.toFixed(3)),
      thumbnailUrls: thumbUrls,
    });

    sceneClips.push({
      id: `scene-${st.index}`,
      track: 'T1',
      kind: 'scene',
      label: st.label,
      src: srcUrl,
      methodName: st.methodName,
      cacheKey: st.cacheKey,
      blockIndex: st.index,
      mediaDurationSec: Number(slicedDur.toFixed(3)),
      inSec: 0,
      outSec: Number(slicedDur.toFixed(3)),
      startSec: actualStart,
      speed: 1.0,
      holdSec: 0,
      extendMode: 'hold',
      gain: 1.0,
      fadeIn: 0,
      fadeOut: 0,
      locked: false,
      muted: false,
      thumbnailUrls: thumbUrls,
      color: '#1E293B',
    });
  }

  // Build per-sentence VoiceBlocks on T3 (+ optional caption clips on T5)
  const voiceBlocks: VoiceBlockMeta[] = [];
  const voiceClips: EditorClip[] = [];
  const captionClips: EditorClip[] = [];

  const sentenceGroupMap = new Map<number, NonNullable<typeof opts.sentenceWavsByBlock>[number]['sentences']>();
  for (const blk of opts.sentenceWavsByBlock || []) {
    sentenceGroupMap.set(blk.blockIndex, blk.sentences);
  }
  const wholeWavMap = new Map<number, { wavBuffer: Buffer; narration?: string }>();
  for (const w of opts.stageWavs || []) {
    wholeWavMap.set(w.index, { wavBuffer: w.wavBuffer, narration: w.narration });
  }

  const ffEnv = { PATH: RUNTIME_PATH };

  for (let i = 0; i < stages.length; i++) {
    const stage = stages[i];
    const rawSeg = rawStages[i];
    const color = VOICE_BLOCK_COLORS[stage.index % VOICE_BLOCK_COLORS.length];
    const explicitSentences = sentenceGroupMap.get(stage.index);

    if (explicitSentences && explicitSentences.length > 0) {
      let vCursor = stage.startSec;
      for (const sItem of explicitSentences) {
        if (!sItem.wavBuffer || sItem.wavBuffer.length <= 44) continue;
        const vFile = `voice_${stage.index}_${sItem.sentenceIndex}.wav`;
        const vPath = path.join(assetDir, vFile);
        await fs.writeFile(vPath, sItem.wavBuffer);
        const dur = (await probeWavBufferDurationWithFfprobe(sItem.wavBuffer).catch(() => 0)) || 2.0;
        const peaks = await computeAudioWaveformPeaks(vPath, 500, assetDir);
        const vSrc = `/api/editor/asset/${projectId}/${vFile}`;
        const vId = `voice-${stage.index}-${sItem.sentenceIndex}`;
        const vStart = Number(vCursor.toFixed(3));
        const vEnd = Number((vStart + dur).toFixed(3));
        vCursor = vEnd + 0.08;

        voiceBlocks.push({
          id: vId,
          blockIndex: stage.index,
          sentenceIndex: sItem.sentenceIndex,
          text: sItem.text,
          spokenText: sItem.spokenText,
          file: vFile,
          src: vSrc,
          durationSec: Number(dur.toFixed(3)),
          startSec: vStart,
          endSec: vEnd,
          voiceName: sItem.voiceName || opts.voiceName,
          voiceLanguage: sItem.voiceLanguage || opts.voiceLanguage,
          voiceSpeed: sItem.voiceSpeed || opts.voiceSpeed || 1.0,
          waveformPeaks: peaks,
          color,
        });

        voiceClips.push({
          id: vId,
          track: 'T3',
          kind: 'voice',
          label: `${stage.label} · S${sItem.sentenceIndex + 1}`,
          src: vSrc,
          blockIndex: stage.index,
          sentenceIndex: sItem.sentenceIndex,
          mediaDurationSec: Number(dur.toFixed(3)),
          inSec: 0,
          outSec: Number(dur.toFixed(3)),
          startSec: vStart,
          speed: 1.0,
          holdSec: 0,
          gain: 1.0,
          fadeIn: 0.02,
          fadeOut: 0.04,
          locked: false,
          muted: false,
          color,
          text: sItem.text,
          voiceName: sItem.voiceName || opts.voiceName,
          voiceLanguage: sItem.voiceLanguage || opts.voiceLanguage,
          voiceSpeed: sItem.voiceSpeed || opts.voiceSpeed || 1.0,
          waveformPeaks: peaks,
        });

        captionClips.push({
          id: `cap-${stage.index}-${sItem.sentenceIndex}`,
          track: 'T5',
          kind: 'caption',
          label: sItem.text.slice(0, 48),
          blockIndex: stage.index,
          sentenceIndex: sItem.sentenceIndex,
          mediaDurationSec: Number(dur.toFixed(3)),
          inSec: 0,
          outSec: Number(dur.toFixed(3)),
          startSec: vStart,
          speed: 1.0,
          holdSec: 0,
          gain: 1.0,
          fadeIn: 0,
          fadeOut: 0,
          locked: false,
          muted: true,
          text: sItem.text,
          color: '#0F172A',
        });
      }
      continue;
    }

    // Fallback: extract stage audio track from mainMp4 or whole block wav and slice per sentence proportionally by word count
    const wholeWavInfo = wholeWavMap.get(stage.index);
    const wholeFile = path.join(assetDir, `_tmp_whole_${stage.index}.wav`);
    let hasWholeAudio = false;

    if (wholeWavInfo?.wavBuffer && wholeWavInfo.wavBuffer.length > 44) {
      await fs.writeFile(wholeFile, wholeWavInfo.wavBuffer);
      hasWholeAudio = true;
    } else if (!opts.skipAudioExtraction) {
      // Try extracting stage window audio from mainMp4Path if it has an audio stream
      const extRes = await execFileAsync(
        'ffmpeg',
        [
          '-y', '-nostats', '-loglevel', 'error',
          '-ss', rawSeg.startSec.toFixed(3),
          '-t', Math.max(0.2, rawSeg.endSec - rawSeg.startSec).toFixed(3),
          '-i', opts.mainMp4Path,
          '-vn', '-ac', '1', '-ar', '24000', '-c:a', 'pcm_s16le',
          wholeFile,
        ],
        { timeout: 30000, env: ffEnv }
      ).then(() => true).catch(() => false);
      if (extRes) {
        const stStat = await fs.stat(wholeFile).catch(() => null);
        if (stStat && stStat.size > 256) {
          hasWholeAudio = true;
        }
      }
    }

    if (hasWholeAudio) {
      const wholeDur = (await probeMediaDurationSec(wholeFile).catch(() => 0)) || stage.durationSec;
      const narrationText = (wholeWavInfo?.narration || rawSeg.narration || '').trim();
      const sentences = splitIntoSentences(narrationText);
      const effectiveSentences = sentences.length > 0 ? sentences : [narrationText || `${stage.label} voice`];
      const totalChars = effectiveSentences.reduce((acc, s) => acc + Math.max(8, s.length), 0) || 1;
      let sOffset = 0;
      let vCursor = stage.startSec;

      for (let sIdx = 0; sIdx < effectiveSentences.length; sIdx++) {
        const sentText = effectiveSentences[sIdx];
        const share =
          sIdx === effectiveSentences.length - 1
            ? Math.max(0.2, wholeDur - sOffset)
            : Math.max(0.2, (Math.max(8, sentText.length) / totalChars) * wholeDur);
        const vFile = `voice_${stage.index}_${sIdx}.wav`;
        const vPath = path.join(assetDir, vFile);

        if (effectiveSentences.length === 1) {
          await fs.copyFile(wholeFile, vPath);
        } else {
          await execFileAsync(
            'ffmpeg',
            [
              '-y', '-nostats', '-loglevel', 'error',
              '-ss', sOffset.toFixed(3),
              '-t', share.toFixed(3),
              '-i', wholeFile,
              '-c:a', 'pcm_s16le',
              vPath,
            ],
            { timeout: 20000, env: ffEnv }
          ).catch(async () => {
            await fs.copyFile(wholeFile, vPath);
          });
        }
        sOffset += share;

        const dur = (await probeMediaDurationSec(vPath).catch(() => 0)) || share;
        const peaks = await computeAudioWaveformPeaks(vPath, 500, assetDir);
        const vSrc = `/api/editor/asset/${projectId}/${vFile}`;
        const vId = `voice-${stage.index}-${sIdx}`;
        const vStart = Number(vCursor.toFixed(3));
        const vEnd = Number((vStart + dur).toFixed(3));
        vCursor = vEnd + 0.04;

        const spoken = normalizeTextForTts(
          sentText,
          opts.voiceLanguage || 'Nepali',
          opts.ttsNumberMode || DEFAULT_TTS_NUMBER_MODE
        );

        voiceBlocks.push({
          id: vId,
          blockIndex: stage.index,
          sentenceIndex: sIdx,
          text: sentText,
          spokenText: spoken,
          file: vFile,
          src: vSrc,
          durationSec: Number(dur.toFixed(3)),
          startSec: vStart,
          endSec: vEnd,
          voiceName: opts.voiceName,
          voiceLanguage: opts.voiceLanguage,
          voiceSpeed: opts.voiceSpeed || 1.0,
          waveformPeaks: peaks,
          color,
        });

        voiceClips.push({
          id: vId,
          track: 'T3',
          kind: 'voice',
          label:
            stage.methodName === 'imported_video' && !narrationText
              ? 'Original Video Audio'
              : `${stage.label} · S${sIdx + 1}`,
          src: vSrc,
          blockIndex: stage.index,
          sentenceIndex: sIdx,
          mediaDurationSec: Number(dur.toFixed(3)),
          inSec: 0,
          outSec: Number(dur.toFixed(3)),
          startSec: vStart,
          speed: 1.0,
          holdSec: 0,
          gain: 1.0,
          fadeIn: 0.02,
          fadeOut: 0.04,
          locked: false,
          muted: false,
          color,
          text: sentText,
          voiceName: opts.voiceName,
          voiceLanguage: opts.voiceLanguage,
          voiceSpeed: opts.voiceSpeed || 1.0,
          waveformPeaks: peaks,
        });

        captionClips.push({
          id: `cap-${stage.index}-${sIdx}`,
          track: 'T5',
          kind: 'caption',
          label: sentText.slice(0, 48),
          blockIndex: stage.index,
          sentenceIndex: sIdx,
          mediaDurationSec: Number(dur.toFixed(3)),
          inSec: 0,
          outSec: Number(dur.toFixed(3)),
          startSec: vStart,
          speed: 1.0,
          holdSec: 0,
          gain: 1.0,
          fadeIn: 0,
          fadeOut: 0,
          locked: false,
          muted: true,
          text: sentText,
          color: '#0F172A',
        });
      }
      await fs.rm(wholeFile, { force: true }).catch(() => {});
    }
  }

  // Scene markers from self.mark(k) or fallback stage-start markers
  const normalizedMarks = (opts.sceneMarks || [])
    .filter((m) => Number.isFinite(m.timeSec))
    .map((m, idx) => ({
      k: Number.isFinite(m.k) ? Number(m.k) : idx + 1,
      timeSec: Number(Math.max(0, Math.min(stageTimelineCursor, m.timeSec)).toFixed(3)),
      label: m.label || `Mark ${m.k ?? idx + 1}`,
      blockIndex: typeof m.blockIndex === 'number' ? m.blockIndex : undefined,
      ...(typeof m.sentenceIndex === 'number' ? { sentenceIndex: m.sentenceIndex } : {}),
      ...(typeof m.sentenceDur === 'number' ? { sentenceDur: m.sentenceDur } : {}),
    }));

  const editorMarkers: EditorMarker[] = normalizedMarks.map((m, idx) => ({
    id: `scene-mark-${m.k}-${idx}`,
    timeSec: m.timeSec,
    label: m.label,
    kind: 'scene_mark',
    locked: true,
    blockIndex: m.blockIndex,
    markNumber: m.k,
    ...(typeof m.sentenceIndex === 'number' ? { sentenceIndex: m.sentenceIndex } : {}),
    ...(typeof m.sentenceDur === 'number' ? { sentenceDur: m.sentenceDur } : {}),
  }));

  const blocksTimingMap: Record<string, { sentences: TimingSentenceEntry[] }> = {};
  for (const vb of voiceBlocks) {
    const key = String(vb.blockIndex);
    if (!blocksTimingMap[key]) blocksTimingMap[key] = { sentences: [] };
    blocksTimingMap[key].sentences.push({
      k: vb.sentenceIndex + 1,
      dur: Number(vb.durationSec.toFixed(3)),
      startSec: Number(vb.startSec.toFixed(3)),
      text: vb.text,
    });
  }

  let initialState: EditorState = {
    version: EDITOR_VERSION,
    editorVersion: EDITOR_VERSION,
    projectId,
    tracks: createDefaultEditorTracks(),
    clips: [...sceneClips, ...voiceClips, ...captionClips],
    markers: editorMarkers,
    settings: { ...DEFAULT_EDITOR_SETTINGS },
    updatedAt: new Date().toISOString(),
  };

  if (editorMarkers.length > 0 && voiceClips.length > 0) {
    initialState = autoAlignVoiceClipsState(initialState);
    const alignedById = new Map(initialState.clips.filter((c) => c.kind === 'voice').map((c) => [c.id, c]));
    for (const vb of voiceBlocks) {
      const aligned = alignedById.get(vb.id);
      if (aligned) {
        vb.startSec = aligned.startSec;
        vb.endSec = Number((aligned.startSec + vb.durationSec).toFixed(3));
      }
    }
  }

  const totalDur = Math.max(
    stageTimelineCursor,
    initialState.clips.reduce((m, c) => Math.max(m, c.startSec + getClipTimelineDuration(c)), 0)
  );

  const timing: TimelineTimingJson = {
    version: EDITOR_VERSION,
    projectId,
    orientation: opts.orientation,
    fps: targetFps,
    totalDurationSec: Number(totalDur.toFixed(3)),
    stages,
    voiceBlocks,
    sceneMarks: normalizedMarks,
    blocks: blocksTimingMap,
  };

  const timingPath = path.join(assetDir, 'timing.json');
  await fs.writeFile(timingPath, JSON.stringify(timing, null, 2), 'utf8');
  const timingUrl = `/api/editor/asset/${projectId}/timing.json`;

  return { timing, timingUrl, editor: initialState };
}

export async function ensureProjectEditorHydrated(projectId: string): Promise<{
  project: RenderProjectRecord;
  editor: EditorState;
  timing: TimelineTimingJson | null;
}> {
  const project = await getProject(assertValidProjectId(projectId));
  if (!project) {
    throw new Error('Project not found.');
  }
  const assetDir = resolveProjectAssetDir(project.id);
  const timingPath = path.join(assetDir, 'timing.json');

  let timing: TimelineTimingJson | null = null;
  try {
    const rawTiming = await fs.readFile(timingPath, 'utf8');
    timing = JSON.parse(rawTiming) as TimelineTimingJson;
  } catch {
    timing = null;
  }

  if (project.editor && project.editor.clips && project.editor.clips.length > 0 && timing) {
    return {
      project,
      editor: sanitizeEditorState(project.editor, project.id),
      timing,
    };
  }

  const mainMp4Path = path.join(MEDIA_DIR, path.basename(project.videoUrl));
  const built = await buildEditorAssetsAndStateForProject({
    projectId: project.id,
    mainMp4Path,
    orientation: project.orientation,
    fps: project.fps || getResolutionSpec(project.resolution, project.orientation).fps,
    sceneSegments: project.sceneSegments,
    voiceName: project.voiceoverVoice,
    voiceLanguage: project.voiceoverLanguage,
    voiceSpeed: project.voiceoverSpeed,
    ttsNumberMode: project.ttsNumberMode,
  });

  const finalEditor = project.editor ? sanitizeEditorState(project.editor, project.id) : built.editor;
  const saved = await updateProjectEditor(project.id, finalEditor, { timingUrl: built.timingUrl });

  return {
    project: saved || { ...project, editor: finalEditor, timingUrl: built.timingUrl },
    editor: finalEditor,
    timing: built.timing,
  };
}

export function splitEditorClipAtTime(state: EditorState, clipId: string, atSec: number): EditorState {
  const target = state.clips.find((c) => c.id === clipId);
  if (!target) {
    throw new Error('Clip not found.');
  }
  const dur = getClipTimelineDuration(target);
  const clipStart = target.startSec;
  const clipEnd = clipStart + dur;
  if (atSec <= clipStart + 0.08 || atSec >= clipEnd - 0.08) {
    throw new Error('Move the playhead inside the clip to split it.');
  }

  const speed = clampEditorNumber(target.speed, 0.25, 4.0, 1.0);
  const leftTimelineDur = atSec - clipStart;
  const rampPlayDur =
    target.kind === 'scene' && target.speedKeys?.length
      ? computeSpeedRampSegments(target).totalPlayDurSec
      : Math.max(0.05, (target.outSec - target.inSec) / speed);

  let leftClip: EditorClip;
  let rightClip: EditorClip;
  const uid = crypto.randomUUID().slice(0, 6);

  if (target.kind === 'scene' && leftTimelineDur >= rampPlayDur - 0.02) {
    const leftHold = Math.max(0, leftTimelineDur - rampPlayDur);
    const rightHold = Math.max(0, clipEnd - atSec - 0.05 / speed);
    const tailIn = Math.max(target.inSec, target.outSec - 0.06);
    leftClip = {
      ...target,
      holdSec: Number(leftHold.toFixed(3)),
    };
    rightClip = {
      ...target,
      id: `${target.id}-p2-${uid}`,
      label: `${target.label} (pt 2)`,
      inSec: Number(tailIn.toFixed(3)),
      outSec: target.outSec,
      startSec: Number(atSec.toFixed(3)),
      holdSec: Number(rightHold.toFixed(3)),
      speedKeys: undefined,
      groupId: undefined,
    };
  } else {
    const rawSplitPoint =
      target.kind === 'scene' && target.speedKeys?.length
        ? mapClipTimelineOffsetToSourceSec(target, leftTimelineDur)
        : target.inSec + leftTimelineDur * speed;
    const splitMediaPoint = Math.min(
      target.outSec - 0.04,
      Math.max(target.inSec + 0.04, rawSplitPoint)
    );
    let leftSpeedKeys: SpeedKey[] | undefined;
    let rightSpeedKeys: SpeedKey[] | undefined;
    if (target.kind === 'scene' && target.speedKeys?.length) {
      const splitSpeed = Number(evaluateClipSpeedAtSourceSec(target, splitMediaPoint).toFixed(3));
      const lRaw = [
        ...target.speedKeys.filter((k) => k.t < splitMediaPoint - 0.01),
        { t: Number(splitMediaPoint.toFixed(3)), speed: splitSpeed, ease: 'linear' as const },
      ];
      const rRaw = [
        { t: Number(splitMediaPoint.toFixed(3)), speed: splitSpeed, ease: 'linear' as const },
        ...target.speedKeys.filter((k) => k.t > splitMediaPoint + 0.01),
      ];
      leftSpeedKeys = sanitizeSpeedKeys(lRaw, target.mediaDurationSec);
      rightSpeedKeys = sanitizeSpeedKeys(rRaw, target.mediaDurationSec);
    }
    leftClip = {
      ...target,
      outSec: Number(splitMediaPoint.toFixed(3)),
      holdSec: 0,
      ...(leftSpeedKeys ? { speedKeys: leftSpeedKeys } : {}),
    };
    rightClip = {
      ...target,
      id: `${target.id}-p2-${uid}`,
      label: `${target.label} (pt 2)`,
      inSec: Number(splitMediaPoint.toFixed(3)),
      outSec: target.outSec,
      startSec: Number(atSec.toFixed(3)),
      holdSec: target.holdSec,
      ...(rightSpeedKeys ? { speedKeys: rightSpeedKeys } : {}),
      groupId: undefined,
    };
  }

  const nextClips = state.clips.flatMap((c) => (c.id === clipId ? [leftClip, rightClip] : [c]));
  return sanitizeEditorState(
    {
      ...state,
      clips: nextClips,
      updatedAt: new Date().toISOString(),
    },
    state.projectId
  );
}

export function findNearestMarkForSplit(state: EditorState, clipId: string, nearSec: number): EditorMarker {
  const target = state.clips.find((c) => c.id === clipId);
  if (!target) {
    throw new Error('Clip not found.');
  }
  const clipStart = target.startSec;
  const clipEnd = clipStart + getClipTimelineDuration(target);
  const candidates = state.markers.filter(
    (m) => m.timeSec > clipStart + 0.08 && m.timeSec < clipEnd - 0.08
  );
  if (candidates.length === 0) {
    throw new Error('No scene mark lies inside this clip to split at.');
  }
  candidates.sort((a, b) => Math.abs(a.timeSec - nearSec) - Math.abs(b.timeSec - nearSec));
  return candidates[0];
}

export function splitEditorClipAtMark(state: EditorState, clipId: string, nearSec: number): { editor: EditorState; splitAtSec: number; marker: EditorMarker } {
  const marker = findNearestMarkForSplit(state, clipId, nearSec);
  const editor = splitEditorClipAtTime(state, clipId, marker.timeSec);
  return { editor, splitAtSec: marker.timeSec, marker };
}

export function fitSceneClipToVoiceState(
  state: EditorState,
  sceneClipId: string,
  mode: EditorExtendMode = 'hold'
): { editor: EditorState; matchedDurationSec: number; modeUsed: EditorExtendMode } {
  const sceneClip = state.clips.find((c) => c.id === sceneClipId && c.kind === 'scene');
  if (!sceneClip) {
    throw new Error('Selected T1 scene clip not found.');
  }

  const scenesOrdered = state.clips
    .filter((c) => c.kind === 'scene')
    .sort((a, b) => a.startSec - b.startSec);
  const sIdx = scenesOrdered.findIndex((c) => c.id === sceneClip.id);
  const nextScene = sIdx >= 0 ? scenesOrdered[sIdx + 1] : undefined;

  const activeVoices = state.clips
    .filter((c) => c.kind === 'voice' && !c.muted)
    .sort((a, b) => a.startSec - b.startSec);

  let matchedVoices =
    typeof sceneClip.blockIndex === 'number'
      ? activeVoices.filter((v) => v.blockIndex === sceneClip.blockIndex)
      : [];

  if (matchedVoices.length === 0) {
    const winStart = Math.max(0, sceneClip.startSec - 0.5);
    const winEnd = nextScene ? nextScene.startSec : Number.POSITIVE_INFINITY;
    matchedVoices = activeVoices.filter((v) => v.startSec >= winStart && v.startSec < winEnd);
  }

  if (matchedVoices.length === 0) {
    throw new Error('No active voice clips found for this scene.');
  }

  const firstVoiceStart = matchedVoices[0].startSec;
  const lastVoiceEnd = matchedVoices.reduce(
    (maxEnd, v) => Math.max(maxEnd, v.startSec + getClipTimelineDuration(v)),
    0
  );
  const desiredEnd = Math.max(lastVoiceEnd, firstVoiceStart + 0.3);
  const targetDur = Math.max(0.3, desiredEnd - sceneClip.startSec);
  const srcSpan = Math.max(0.1, sceneClip.outSec - sceneClip.inSec);

  let nextSpeed = 1.0;
  let nextHold = 0;

  if (mode === 'speed') {
    const rawSpeed = srcSpan / targetDur;
    nextSpeed = clampEditorNumber(rawSpeed, 0.25, 4.0, 1.0);
    const playedDur = srcSpan / nextSpeed;
    if (targetDur - playedDur > 0.05) {
      nextHold = Math.max(0, targetDur - playedDur);
    }
  } else {
    nextSpeed = 1.0;
    nextHold = Math.max(0, targetDur - srcSpan);
  }

  const updatedClips = state.clips.map((c) =>
    c.id === sceneClip.id
      ? {
          ...c,
          speed: Number(nextSpeed.toFixed(3)),
          speedKeys: undefined,
          holdSec: Number(nextHold.toFixed(3)),
          extendMode: mode,
        }
      : c
  );

  const sanitized = sanitizeEditorState(
    {
      ...state,
      clips: updatedClips,
      updatedAt: new Date().toISOString(),
    },
    state.projectId
  );

  const updatedTarget = sanitized.clips.find((c) => c.id === sceneClip.id)!;
  return {
    editor: sanitized,
    matchedDurationSec: getClipTimelineDuration(updatedTarget),
    modeUsed: mode,
  };
}

/** Stretch only the portion between two marks (using a speedKeys pair) so one step matches a single sentence clip. */
export function fitSceneSegmentToSentenceState(
  state: EditorState,
  sceneClipId: string,
  nearTimelineSec: number
): { editor: EditorState; matchedSentenceId: string; segmentSpeed: number } {
  const sceneClip = state.clips.find((c) => c.id === sceneClipId && c.kind === 'scene');
  if (!sceneClip) {
    throw new Error('Selected T1 scene clip not found.');
  }

  const blkVoices = state.clips
    .filter(
      (c) =>
        c.kind === 'voice' &&
        !c.muted &&
        (typeof sceneClip.blockIndex === 'number'
          ? c.blockIndex === sceneClip.blockIndex
          : c.startSec >= sceneClip.startSec - 0.5 && c.startSec < sceneClip.startSec + getClipTimelineDuration(sceneClip) + 2)
    )
    .sort((a, b) => (a.sentenceIndex ?? 0) - (b.sentenceIndex ?? 0) || a.startSec - b.startSec);

  if (blkVoices.length === 0) {
    throw new Error('No active voice clips found for this scene.');
  }

  const targetVoice =
    blkVoices.find((v) => nearTimelineSec >= v.startSec - 0.05 && nearTimelineSec <= v.startSec + getClipTimelineDuration(v) + 0.05) ||
    [...blkVoices].sort((a, b) => Math.abs(a.startSec - nearTimelineSec) - Math.abs(b.startSec - nearTimelineSec))[0];

  const vDur = Math.max(0.25, getClipTimelineDuration(targetVoice));
  const vIdx = blkVoices.findIndex((v) => v.id === targetVoice.id);

  // Locate source segment interval via adjacent scene_marks inside the scene, or proportional share fallback
  const blkMarks = state.markers
    .filter(
      (m) =>
        m.kind === 'scene_mark' &&
        (m.blockIndex === sceneClip.blockIndex ||
          (m.timeSec >= sceneClip.startSec - 0.05 && m.timeSec <= sceneClip.startSec + getClipTimelineDuration(sceneClip) + 0.05))
    )
    .sort((a, b) => a.timeSec - b.timeSec);

  const srcLen = Math.max(0.2, sceneClip.outSec - sceneClip.inSec);
  let segSrcStart: number;
  let segSrcEnd: number;

  if (blkMarks.length >= 2) {
    const startMark = blkMarks[Math.min(vIdx, blkMarks.length - 1)];
    const endMark = blkMarks[Math.min(vIdx + 1, blkMarks.length - 1)];
    if (endMark && endMark.timeSec > startMark.timeSec + 0.12) {
      segSrcStart = mapClipTimelineOffsetToSourceSec(sceneClip, Math.max(0, startMark.timeSec - sceneClip.startSec));
      segSrcEnd = mapClipTimelineOffsetToSourceSec(sceneClip, Math.max(0.15, endMark.timeSec - sceneClip.startSec));
    } else {
      const share = srcLen / blkVoices.length;
      segSrcStart = sceneClip.inSec + vIdx * share;
      segSrcEnd = sceneClip.inSec + (vIdx + 1) * share;
    }
  } else {
    const share = srcLen / blkVoices.length;
    segSrcStart = sceneClip.inSec + vIdx * share;
    segSrcEnd = sceneClip.inSec + (vIdx + 1) * share;
  }

  segSrcStart = clampEditorNumber(segSrcStart, sceneClip.inSec, sceneClip.outSec - 0.15, sceneClip.inSec);
  segSrcEnd = clampEditorNumber(segSrcEnd, segSrcStart + 0.12, sceneClip.outSec, sceneClip.outSec);
  const segSrcDur = segSrcEnd - segSrcStart;
  const segSpeed = Number(clampEditorNumber(segSrcDur / vDur, 0.25, 4.0, 1.0).toFixed(3));
  const baseSpeed = clampEditorNumber(sceneClip.speed, 0.25, 4.0, 1.0);

  const existingKeys = (sceneClip.speedKeys || []).filter(
    (k) => k.t < segSrcStart - 0.05 || k.t > segSrcEnd + 0.05
  );
  const mergedKeys: SpeedKey[] = [...existingKeys];
  if (segSrcStart > sceneClip.inSec + 0.03) {
    mergedKeys.push({
      t: Number(Math.max(sceneClip.inSec, segSrcStart - 0.02).toFixed(3)),
      speed: Number(evaluateClipSpeedAtSourceSec({ ...sceneClip, speedKeys: existingKeys.length ? existingKeys : undefined }, segSrcStart - 0.02).toFixed(3)),
      ease: 'linear',
    });
  } else if (mergedKeys.length === 0) {
    mergedKeys.push({ t: sceneClip.inSec, speed: segSpeed, ease: 'linear' });
  }
  mergedKeys.push({ t: Number(segSrcStart.toFixed(3)), speed: segSpeed, ease: 'inOut' });
  mergedKeys.push({ t: Number(segSrcEnd.toFixed(3)), speed: segSpeed, ease: 'inOut' });
  if (segSrcEnd < sceneClip.outSec - 0.03) {
    mergedKeys.push({
      t: Number(Math.min(sceneClip.outSec, segSrcEnd + 0.02).toFixed(3)),
      speed: baseSpeed,
      ease: 'linear',
    });
  }

  const nextKeys = sanitizeSpeedKeys(mergedKeys, sceneClip.mediaDurationSec);
  const nextEditor = sanitizeEditorState(
    {
      ...state,
      clips: state.clips.map((c) =>
        c.id === sceneClip.id ? { ...c, speedKeys: nextKeys } : c
      ),
      updatedAt: new Date().toISOString(),
    },
    state.projectId
  );

  return {
    editor: nextEditor,
    matchedSentenceId: targetVoice.id,
    segmentSpeed: segSpeed,
  };
}

export function autoAlignVoiceClipsState(state: EditorState): EditorState {
  const scenes = state.clips
    .filter((c) => c.kind === 'scene' && !c.muted)
    .sort((a, b) => a.startSec - b.startSec);
  const sceneMarks = state.markers
    .filter((m) => m.kind === 'scene_mark')
    .sort((a, b) => a.timeSec - b.timeSec);

  const voiceClips = state.clips
    .filter((c) => c.kind === 'voice')
    .sort((a, b) => (a.blockIndex ?? 0) - (b.blockIndex ?? 0) || (a.sentenceIndex ?? 0) - (b.sentenceIndex ?? 0) || a.id.localeCompare(b.id));

  const blockGroups = new Map<number, EditorClip[]>();
  for (const vc of voiceClips) {
    const blk = typeof vc.blockIndex === 'number' ? vc.blockIndex : 0;
    const arr = blockGroups.get(blk) || [];
    arr.push(vc);
    blockGroups.set(blk, arr);
  }

  const newStarts = new Map<string, number>();

  // Each block anchors strictly to its OWN scene + per-sentence marks (idempotent; zero cross-block global cursor!)
  const sortedBlockKeys = Array.from(blockGroups.keys()).sort((a, b) => a - b);
  for (const blk of sortedBlockKeys) {
    const group = blockGroups.get(blk)!;
    let prevEndInBlock = -1;
    for (const v of group) {
      const expected = computeExpectedVoiceStartSec(v, scenes, sceneMarks, group);
      const baseStart = expected !== null ? expected : Math.max(0, prevEndInBlock);
      const alignedStart =
        prevEndInBlock >= 0 ? Math.max(prevEndInBlock + 0.04, baseStart) : Math.max(0, baseStart);
      const rounded = Number(alignedStart.toFixed(3));
      newStarts.set(v.id, rounded);
      prevEndInBlock = rounded + getClipTimelineDuration(v);
    }
  }

  const nextClips = state.clips.map((c) =>
    newStarts.has(c.id) ? { ...c, startSec: newStarts.get(c.id)! } : c
  );

  return sanitizeEditorState(
    {
      ...state,
      clips: nextClips,
      updatedAt: new Date().toISOString(),
    },
    state.projectId
  );
}

export async function regenerateVoiceBlockClip(opts: {
  project: RenderProjectRecord;
  state: EditorState;
  clipId: string;
  text: string;
  voiceName?: string;
  voiceLanguage?: VoiceoverLanguage;
  voiceSpeed?: number;
  ttsNumberMode?: TtsNumberMode;
  voiceEngine?: VoiceEngineId;
  voiceStudioUrl?: string;
  voiceStudioModel?: string;
  voiceStudioVoice?: string;
  voiceLimitPolicy?: VoiceLimitPolicy;
}): Promise<{ editor: EditorState; clip: EditorClip; spokenText: string }> {
  const projectId = assertValidProjectId(opts.project.id);
  const existing = opts.state.clips.find((c) => c.id === opts.clipId && c.kind === 'voice');
  if (!existing) {
    throw new Error('Voice clip not found.');
  }

  const rawText = String(opts.text || existing.text || '').replace(/\s+/g, ' ').trim();
  if (!rawText) {
    throw new Error('Voice sentence text cannot be empty.');
  }

  const lang: VoiceoverLanguage =
    opts.voiceLanguage || existing.voiceLanguage || opts.project.voiceoverLanguage || 'Nepali';
  const voice: VoiceoverVoice = (opts.voiceName || existing.voiceName || opts.project.voiceoverVoice || 'rohan_male') as VoiceoverVoice;
  const vSpeed = clampEditorNumber(opts.voiceSpeed ?? existing.voiceSpeed ?? opts.project.voiceoverSpeed ?? 1.0, 0.5, 2.0, 1.0);
  const numMode: TtsNumberMode = opts.ttsNumberMode || opts.project.ttsNumberMode || DEFAULT_TTS_NUMBER_MODE;
  const spokenText = normalizeTextForTts(rawText, lang, numMode);

  const synth = await synthesizeVoiceoverWav({
    script: rawText,
    voiceName: voice,
    voiceoverLanguage: lang,
    voiceSpeed: vSpeed,
    voiceLimitPolicy: normalizeVoiceLimitPolicy(opts.voiceLimitPolicy),
    voiceEngine: opts.voiceEngine || opts.project.voiceEngine || 'auto',
    voiceStudioUrl: opts.voiceStudioUrl,
    voiceStudioModel: opts.voiceStudioModel || opts.project.voiceStudioModel,
    voiceStudioVoice: opts.voiceStudioVoice || opts.project.voiceStudioVoice,
    ttsNumberMode: numMode,
  });

  const assetDir = resolveProjectAssetDir(projectId);
  await fs.mkdir(assetDir, { recursive: true });
  const stamp = Date.now().toString(36);
  const safeBase = existing.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'voice';
  const vFile = `regen_${safeBase}_${stamp}.wav`;
  const vPath = path.join(assetDir, vFile);
  await fs.writeFile(vPath, synth.wavBuffer);

  const dur = (await probeWavBufferDurationWithFfprobe(synth.wavBuffer).catch(() => 0)) || 2.0;
  const peaks = await computeAudioWaveformPeaks(vPath, 500, assetDir);
  const vSrc = `/api/editor/asset/${projectId}/${vFile}`;

  const updatedClip: EditorClip = {
    ...existing,
    src: vSrc,
    text: rawText,
    label: rawText.slice(0, 42),
    mediaDurationSec: Number(dur.toFixed(3)),
    inSec: 0,
    outSec: Number(dur.toFixed(3)),
    speed: 1.0,
    voiceName: voice,
    voiceLanguage: lang,
    voiceSpeed: vSpeed,
    waveformPeaks: peaks,
  };

  const nextState = sanitizeEditorState(
    {
      ...opts.state,
      clips: opts.state.clips.map((c) => (c.id === existing.id ? updatedClip : c)),
      updatedAt: new Date().toISOString(),
    },
    projectId
  );

  await updateProjectEditor(projectId, nextState);
  return {
    editor: nextState,
    clip: nextState.clips.find((c) => c.id === existing.id) || updatedClip,
    spokenText,
  };
}

// ==============================================================================
// Non-Destructive FFmpeg Preview & Export Engine (NEVER runs Manim)
// ==============================================================================

export interface EditorRenderJobState {
  renderJobId: string;
  projectId: string;
  isPreview: boolean;
  resolution: '540p' | '720p' | '1080p' | '1440p' | '4k';
  fps: number;
  status: 'queued' | 'rendering' | 'finalising' | 'completed' | 'failed' | 'cancelled';
  percent: number;
  statusLabel: string;
  videoUrl?: string;
  filename?: string;
  durationSec?: number;
  error?: string;
  cancelled?: boolean;
  createdAt: number;
}

const editorRenderJobs = new Map<string, EditorRenderJobState>();
const editorActiveProcs = new Map<string, ChildProcess>();

export function getEditorRenderJob(renderJobId: string): EditorRenderJobState | undefined {
  return editorRenderJobs.get(renderJobId);
}

export function cancelEditorRenderJob(renderJobId: string): boolean {
  const job = editorRenderJobs.get(renderJobId);
  if (!job) return false;
  job.cancelled = true;
  job.status = 'cancelled';
  job.statusLabel = 'Cancelled';
  const proc = editorActiveProcs.get(renderJobId);
  if (proc) {
    try {
      proc.kill('SIGKILL');
    } catch {
      // ignore
    }
    editorActiveProcs.delete(renderJobId);
  }
  return true;
}

function buildAtempoChain(speed: number): string {
  const parts: string[] = [];
  let rem = Math.min(4.0, Math.max(0.25, speed || 1.0));
  while (rem > 2.0 + 1e-4) {
    parts.push('atempo=2.0');
    rem /= 2.0;
  }
  while (rem < 0.5 - 1e-4) {
    parts.push('atempo=0.5');
    rem *= 2.0;
  }
  if (Math.abs(rem - 1.0) > 1e-4 || parts.length === 0) {
    parts.push(`atempo=${rem.toFixed(4)}`);
  }
  return parts.join(',');
}

function runTrackedFfmpeg(
  args: string[],
  renderJobId?: string,
  timeoutMs = 300000,
  stageLabel = 'video composition'
): Promise<void> {
  const ffEnv = { PATH: RUNTIME_PATH };
  return new Promise((resolve, reject) => {
    const proc = spawn('ffmpeg', args, { env: ffEnv, stdio: ['ignore', 'ignore', 'pipe'] });
    if (renderJobId) editorActiveProcs.set(renderJobId, proc);
    let errTail = '';
    proc.stderr.on('data', (chunk: Buffer) => {
      errTail = (errTail + chunk.toString('utf8')).slice(-4000);
    });
    const timer = setTimeout(() => {
      try {
        proc.kill('SIGKILL');
      } catch {
        // ignore
      }
      reject(new Error(`FFmpeg stage "${stageLabel}" timed out after ${Math.round(timeoutMs / 1000)}s.`));
    }, timeoutMs);
    proc.on('close', (code) => {
      clearTimeout(timer);
      if (renderJobId && editorActiveProcs.get(renderJobId) === proc) editorActiveProcs.delete(renderJobId);
      if (code === 0) resolve();
      else reject(new Error(errTail.trim().split('\n').slice(-4).join(' | ') || `FFmpeg ${stageLabel} exited with code ${code}`));
    });
    proc.on('error', (err) => {
      clearTimeout(timer);
      if (renderJobId && editorActiveProcs.get(renderJobId) === proc) editorActiveProcs.delete(renderJobId);
      reject(err);
    });
  });
}

async function renderOverlayPngWithPillow(opts: {
  outPngPath: string;
  width: number;
  height: number;
  items: Array<
    | {
        kind: 'annotation';
        ann: NonNullable<EditorClip['annotation']>;
      }
    | {
        kind: 'caption';
        text: string;
      }
  >;
}): Promise<boolean> {
  const pyBin = getPythonBinForPillow();
  const payload = JSON.stringify({
    outPath: opts.outPngPath,
    width: opts.width,
    height: opts.height,
    items: opts.items,
  });

  const pyScript = `
import json, math, os, sys
from PIL import Image, ImageDraw, ImageFont

cfg = json.loads(sys.stdin.read())
W = int(cfg["width"])
H = int(cfg["height"])
img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
draw = ImageDraw.Draw(img, "RGBA")

SERIF_FONTS = [
    "/usr/share/texmf/fonts/opentype/public/lm/lmroman12-regular.otf",
    "/usr/share/texmf/fonts/opentype/public/lm/lmroman10-regular.otf",
    "/usr/share/fonts/truetype/noto/NotoSerif-Regular.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf",
]
SANS_FONTS = [
    "/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
]
DEVA_FONT = "/usr/share/fonts/truetype/noto/NotoSansDevanagari-Regular.ttf"

def pick_font(size_px, family="serif", text=""):
    has_deva = any(0x0900 <= ord(ch) <= 0x097F for ch in (text or ""))
    cands = ([DEVA_FONT] if has_deva else []) + (SANS_FONTS if family == "sans" else SERIF_FONTS + SANS_FONTS)
    for p in cands:
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, max(10, int(size_px)))
            except Exception:
                pass
    return ImageFont.load_default()

def hex_to_rgba(hx, opacity=1.0):
    s = str(hx or "#0F172A").lstrip("#")
    if len(s) == 3:
        s = "".join(c * 2 for c in s)
    if len(s) != 6:
        s = "0F172A"
    r, g, b = int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16)
    a = max(0, min(255, int(round(opacity * 255))))
    return (r, g, b, a)

def wrap_lines(text, font, max_w):
    words = (text or "").split()
    if not words:
        return []
    lines, cur = [], words[0]
    for w in words[1:]:
        test = cur + " " + w
        bb = draw.textbbox((0, 0), test, font=font)
        if bb[2] - bb[0] <= max_w:
            cur = test
        else:
            lines.append(cur)
            cur = w
    lines.append(cur)
    return lines

scale = max(0.5, min(W, H) / 1080.0)

for item in cfg["items"]:
    if item["kind"] == "annotation":
        a = item["ann"]
        akind = a.get("kind", "text")
        k_scale = max(0.2, min(3.0, float(a.get("scale", 1.0) or 1.0)))
        k_alpha = max(0.0, min(1.0, float(a.get("opacity", 1.0) if a.get("opacity") is not None else 1.0)))
        if k_alpha <= 0.01:
            continue
        x = (float(a.get("xPct", 10)) / 100.0) * W
        y = (float(a.get("yPct", 15)) / 100.0) * H
        w = max(24.0, (float(a.get("wPct", 50)) / 100.0) * W * k_scale)
        h = max(20.0, (float(a.get("hPct", 12)) / 100.0) * H * k_scale)
        stroke_col = hex_to_rgba(a.get("color", "#0F172A"), k_alpha)
        fill_col = hex_to_rgba(a.get("fillColor", "#FEF08A"), float(a.get("fillOpacity", 0.25)) * k_alpha)
        sw = max(2, int(round(float(a.get("strokeWidth", 4)) * scale * k_scale)))
        if akind == "highlight":
            draw.rounded_rectangle([x, y, x + w, y + h], radius=max(6, int(10 * scale)), fill=fill_col)
        elif akind == "rect":
            draw.rounded_rectangle([x, y, x + w, y + h], radius=max(6, int(10 * scale)), fill=fill_col, outline=stroke_col, width=sw)
        elif akind == "arrow":
            ang = math.radians(float(a.get("rotationDeg", 0)))
            cx, cy = x + w * 0.5, y + h * 0.5
            dx = math.cos(ang) * (w * 0.45)
            dy = math.sin(ang) * (w * 0.45)
            x1, y1, x2, y2 = cx - dx, cy - dy, cx + dx, cy + dy
            draw.line([(x1, y1), (x2, y2)], fill=stroke_col, width=sw)
            head_len = max(12.0, sw * 3.8)
            a1 = ang + math.pi - 0.48
            a2 = ang + math.pi + 0.48
            draw.polygon([
                (x2, y2),
                (x2 + head_len * math.cos(a1), y2 + head_len * math.sin(a1)),
                (x2 + head_len * math.cos(a2), y2 + head_len * math.sin(a2)),
            ], fill=stroke_col)
        else:
            txt = str(a.get("text", "") or "").strip()
            if txt:
                fs = max(16, int(round(float(a.get("fontSize", 32)) * k_scale * (W / 540.0 if W < H else H / 540.0))))
                font = pick_font(fs, a.get("fontFamily", "serif"), txt)
                pad_x = max(10, int(12 * scale * k_scale))
                pad_y = max(6, int(8 * scale * k_scale))
                lines = wrap_lines(txt, font, max(60, w - pad_x * 2))
                line_h = int(fs * 1.28)
                box_h = max(h, pad_y * 2 + line_h * max(1, len(lines)))
                if float(a.get("fillOpacity", 0.25)) > 0.02:
                    draw.rounded_rectangle([x, y, x + w, y + box_h], radius=max(6, int(10 * scale)), fill=fill_col)
                ty = y + pad_y
                for ln in lines:
                    draw.text((x + pad_x, ty), ln, font=font, fill=stroke_col)
                    ty += line_h
    elif item["kind"] == "caption":
        txt = str(item.get("text", "") or "").strip()
        if txt:
            fs = max(18, int(round(20 * (W / 540.0 if W < H else H / 540.0))))
            font = pick_font(fs, "sans", txt)
            max_w = int(W * 0.84)
            lines = wrap_lines(txt, font, max_w)
            line_h = int(fs * 1.32)
            box_h = line_h * len(lines) + int(18 * scale)
            bx = int(W * 0.08)
            by = int(H * 0.84) - box_h
            draw.rounded_rectangle([bx, by, W - bx, by + box_h], radius=int(10 * scale), fill=(15, 23, 42, 205))
            ty = by + int(9 * scale)
            for ln in lines:
                bb = draw.textbbox((0, 0), ln, font=font)
                tw = bb[2] - bb[0]
                draw.text(((W - tw) / 2, ty), ln, font=font, fill=(255, 255, 255, 255))
                ty += line_h

os.makedirs(os.path.dirname(cfg["outPath"]), exist_ok=True)
img.save(cfg["outPath"], "PNG")
`;

  return await new Promise<boolean>((resolve) => {
    const proc = spawn(pyBin, ['-c', pyScript], { stdio: ['pipe', 'ignore', 'ignore'] });
    proc.stdin.write(payload);
    proc.stdin.end();
    const timer = setTimeout(() => {
      try {
        proc.kill('SIGKILL');
      } catch {
        // ignore
      }
      resolve(false);
    }, 15000);
    proc.on('close', (code) => {
      clearTimeout(timer);
      resolve(code === 0);
    });
    proc.on('error', () => {
      clearTimeout(timer);
      resolve(false);
    });
  });
}

function resolveEffectiveTrackAudioClips(state: EditorState, kinds: Array<'voice' | 'music'>): EditorClip[] {
  const tracksById = new Map(state.tracks.map((t) => [t.id, t]));
  const audioTracks = state.tracks.filter((t) => t.kind === 'voice' || t.kind === 'music');
  const anyTrackSolo = audioTracks.some((t) => t.solo);
  const anyClipSolo = state.clips.some((c) => kinds.includes(c.kind as 'voice' | 'music') && c.solo);

  return state.clips.filter((c) => {
    if (!kinds.includes(c.kind as 'voice' | 'music')) return false;
    if (!c.src || c.muted) return false;
    const track = tracksById.get(c.track);
    if (!track || track.muted) return false;
    if (anyTrackSolo && !track.solo) return false;
    if (anyClipSolo && !c.solo) return false;
    return true;
  });
}

export async function renderEditorComposition(opts: {
  projectId: string;
  resolution: '540p' | '720p' | '1080p' | '1440p' | '4k';
  fps?: number;
  isPreview?: boolean;
  watermark?: Partial<WatermarkSettings>;
  renderJobId?: string;
}): Promise<{
  videoUrl: string;
  outPath: string;
  filename: string;
  durationSec: number;
  watermarkApplied: boolean;
  renderedOverlayCount?: number;
  annotationsRenderedCount?: number;
  audioInputsCount?: number;
  duckWindowsCount?: number;
}> {
  const { project, editor } = await ensureProjectEditorHydrated(opts.projectId);
  const assetDir = resolveProjectAssetDir(project.id);
  await fs.mkdir(assetDir, { recursive: true });

  const isPreview = Boolean(opts.isPreview);
  const exportFps = normalizeExportFps(opts.fps, 30);
  const fps = isPreview ? 12 : exportFps;
  let targetW: number;
  let targetH: number;
  if (opts.resolution === '540p' || isPreview) {
    targetW = project.orientation === '9:16' ? 540 : 960;
    targetH = project.orientation === '9:16' ? 960 : 540;
  } else {
    const spec = getResolutionSpec(opts.resolution, project.orientation);
    targetW = spec.width;
    targetH = spec.height;
  }

  const paletteId: PdfPaletteId = normalizePaletteId(project.colorPalette || 'classic_white');
  const bgHex = STUDIO_COLOR_PALETTES[paletteId]?.bg || '#FFFFFF';

  const tracksById = new Map(editor.tracks.map((t) => [t.id, t]));
  const t1Track = tracksById.get('T1');
  const t2Track = tracksById.get('T2');
  const t4Track = tracksById.get('T4');
  const t5Track = tracksById.get('T5');

  const sceneClips =
    t1Track && (!t1Track.visible || t1Track.muted)
      ? []
      : editor.clips
          .filter((c) => c.kind === 'scene' && !c.muted && c.src)
          .sort((a, b) => a.startSec - b.startSec);

  const audioVoiceClips = resolveEffectiveTrackAudioClips(editor, ['voice']);
  const audioMusicClips = resolveEffectiveTrackAudioClips(editor, ['music']);

  const annotationsEnabled = t2Track ? t2Track.visible && !t2Track.muted : true;
  const activeAnnotations = annotationsEnabled
    ? editor.clips.filter((c) => c.kind === 'annotation' && !c.muted && c.annotation)
    : [];

  // Hard invariant: NEVER burn captions into export unless explicitly enabled!
  const captionsActive =
    Boolean(editor.settings.captionsEnabled) &&
    Boolean(t5Track && t5Track.visible && !t5Track.muted);
  const activeCaptions = captionsActive
    ? editor.clips.filter((c) => c.kind === 'caption' && !c.muted && c.text?.trim())
    : [];

  const allEndTimes = [
    ...sceneClips.map((c) => c.startSec + getClipTimelineDuration(c)),
    ...audioVoiceClips.map((c) => c.startSec + getClipTimelineDuration(c)),
    ...activeAnnotations.map((c) => c.startSec + getClipTimelineDuration(c)),
  ];
  const rawMaxEnd = allEndTimes.length > 0 ? Math.max(...allEndTimes) : 4;
  const totalDur = Number(Math.max(0.5, Math.min(3600, rawMaxEnd)).toFixed(3));

  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mm-edit-'));
  const job = opts.renderJobId ? editorRenderJobs.get(opts.renderJobId) : undefined;

  try {
    if (job?.cancelled) throw new Error('Render cancelled by user.');
    if (job) {
      job.status = 'rendering';
      job.percent = 12;
      job.statusLabel = isPreview ? 'Building 12 fps preview segments' : 'Composing video segments';
    }

    // 1) Normalize each visual T1 segment + fill gaps + cross-dissolve overlaps + speed ramps + reverse
    const segmentFiles: string[] = [];
    let cursorSec = 0;
    let lastRenderedScenePath: string | null = null;
    const crfVal = isPreview ? '24' : '19';
    const presetVal = isPreview ? 'ultrafast' : 'veryfast';

    const pushGapSegment = async (gapDur: number, idx: number) => {
      if (gapDur < 0.04) return;
      const gapPath = path.join(workDir, `v_gap_${idx}.mp4`);
      if (editor.settings.fillGapsWithHold && lastRenderedScenePath && fsSync.existsSync(lastRenderedScenePath)) {
        const lastPng = path.join(workDir, `v_hold_${idx}.png`);
        await runTrackedFfmpeg(
          ['-y', '-nostats', '-loglevel', 'error', '-sseof', '-0.08', '-i', lastRenderedScenePath, '-vframes', '1', lastPng],
          opts.renderJobId,
          30000,
          'scene segments'
        ).catch(() => {});
        if (fsSync.existsSync(lastPng)) {
          await runTrackedFfmpeg(
            [
              '-y', '-nostats', '-loglevel', 'warning',
              '-loop', '1', '-i', lastPng,
              '-t', gapDur.toFixed(3),
              '-vf', `fps=${fps},scale=${targetW}:${targetH},format=yuv420p,setsar=1`,
              '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', presetVal, '-crf', crfVal, '-an',
              gapPath,
            ],
            opts.renderJobId,
            120000,
            'scene segments'
          );
          segmentFiles.push(gapPath);
          return;
        }
      }
      await runTrackedFfmpeg(
        [
          '-y', '-nostats', '-loglevel', 'warning',
          '-f', 'lavfi', '-i', `color=c=${bgHex}:s=${targetW}x${targetH}:r=${fps}:d=${gapDur.toFixed(3)}`,
          '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', presetVal,
          '-crf', crfVal, '-an',
          gapPath,
        ],
        opts.renderJobId,
        120000,
        'scene segments'
      );
      segmentFiles.push(gapPath);
    };

    const renderNormalizedSceneClip = async (
      clip: EditorClip,
      maxAllowedEnd: number | undefined,
      idxTag: string
    ): Promise<{ segPath: string; startSec: number; durationSec: number } | null> => {
      const localSrc = clip.src ? resolveAssetUrlToLocalPath(clip.src, project.id) : null;
      if (!localSrc || !fsSync.existsSync(localSrc)) return null;

      const probedSrcDur = (await probeMediaDurationSec(localSrc).catch(() => 0)) || clip.mediaDurationSec || 4;
      const safeIn = clampEditorNumber(clip.inSec, 0, Math.max(0, probedSrcDur - 0.05), 0);
      const safeOut = clampEditorNumber(clip.outSec, safeIn + 0.05, probedSrcDur, probedSrcDur);
      const safeSpeed = clampEditorNumber(clip.speed, 0.25, 4.0, 1.0);
      const shouldReverse = Boolean(clip.reversed) && (safeOut - safeIn) < MAX_SCENE_REVERSE_SEC;

      const { segments: rampSegs, totalPlayDurSec } = computeSpeedRampSegments({
        inSec: safeIn,
        outSec: safeOut,
        speed: safeSpeed,
        speedKeys: clip.speedKeys,
      });
      const holdDur = Math.max(0, Number(clip.holdSec) || 0);
      const rawClipDur = totalPlayDurSec + holdDur;
      const startSec = Math.max(cursorSec, clip.startSec);
      const maxAllowedDur =
        maxAllowedEnd !== undefined ? Math.max(0.08, maxAllowedEnd - startSec) : rawClipDur;
      const effectiveDur = Number(Math.min(rawClipDur, maxAllowedDur).toFixed(3));
      const effectiveHold = Math.max(0, effectiveDur - totalPlayDurSec);

      let workingInput = localSrc;
      let inputBaseOffset = 0;
      if (shouldReverse) {
        const revTmp = path.join(workDir, `v_rev_${idxTag}.mp4`);
        await runTrackedFfmpeg(
          [
            '-y', '-nostats', '-loglevel', 'warning',
            '-i', localSrc,
            '-vf', `trim=start=${safeIn.toFixed(4)}:end=${safeOut.toFixed(4)},setpts=PTS-STARTPTS,reverse,setpts=PTS-STARTPTS,fps=${fps},format=yuv420p`,
            '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '18', '-an',
            revTmp,
          ],
          opts.renderJobId,
          120000,
          'scene segments'
        );
        workingInput = revTmp;
        inputBaseOffset = -safeIn;
      }

      const segPath = path.join(workDir, `v_seg_${idxTag}.mp4`);
      if (rampSegs.length > 1) {
        const fcParts: string[] = [];
        const splitLabels = rampSegs.map((_, k) => `[rs${k}]`).join('');
        fcParts.push(`[0:v]split=${rampSegs.length}${splitLabels}`);
        const catLabels: string[] = [];
        for (let k = 0; k < rampSegs.length; k++) {
          const rs = rampSegs[k];
          const s0 = Math.max(0, rs.srcStart + inputBaseOffset);
          const s1 = Math.max(s0 + 0.02, rs.srcEnd + inputBaseOffset);
          const outLbl = `rc${k}`;
          fcParts.push(
            `[rs${k}]trim=start=${s0.toFixed(4)}:end=${s1.toFixed(4)},setpts=(PTS-STARTPTS)/${rs.avgSpeed.toFixed(4)}[${outLbl}]`
          );
          catLabels.push(`[${outLbl}]`);
        }
        const postFilters = [
          `fps=${fps}`,
          `scale=${targetW}:${targetH}:force_original_aspect_ratio=decrease`,
          `pad=${targetW}:${targetH}:(ow-iw)/2:(oh-ih)/2:color=${bgHex}`,
        ];
        if (effectiveHold > 0.03) {
          postFilters.push(`tpad=stop_mode=clone:stop_duration=${effectiveHold.toFixed(3)}`);
        }
        postFilters.push(`trim=duration=${effectiveDur.toFixed(3)}`, 'setpts=PTS-STARTPTS', 'format=yuv420p', 'setsar=1');
        fcParts.push(`${catLabels.join('')}concat=n=${rampSegs.length}:v=1:a=0,${postFilters.join(',')}[vout]`);
        const fcStr = fcParts.join(';');
        await runTrackedFfmpeg(
          [
            '-y', '-nostats', '-loglevel', 'warning',
            '-i', workingInput,
            '-filter_complex', fcStr,
            '-map', '[vout]',
            '-c:v', 'libx264', '-profile:v', 'main', '-pix_fmt', 'yuv420p',
            '-preset', presetVal, '-crf', crfVal, '-an',
            segPath,
          ],
          opts.renderJobId,
          180000,
          'scene segments'
        );
      } else {
        const trimStart = Math.max(0, safeIn + inputBaseOffset);
        const trimEnd = Math.max(trimStart + 0.05, safeOut + inputBaseOffset);
        const vfParts = [
          `trim=start=${trimStart.toFixed(4)}:end=${trimEnd.toFixed(4)}`,
          `setpts=(PTS-STARTPTS)/${safeSpeed.toFixed(4)}`,
          `fps=${fps}`,
          `scale=${targetW}:${targetH}:force_original_aspect_ratio=decrease`,
          `pad=${targetW}:${targetH}:(ow-iw)/2:(oh-ih)/2:color=${bgHex}`,
        ];
        if (effectiveHold > 0.03) {
          vfParts.push(`tpad=stop_mode=clone:stop_duration=${effectiveHold.toFixed(3)}`);
        }
        vfParts.push(`trim=duration=${effectiveDur.toFixed(3)}`, 'setpts=PTS-STARTPTS', 'format=yuv420p', 'setsar=1');
        await runTrackedFfmpeg(
          [
            '-y', '-nostats', '-loglevel', 'warning',
            '-i', workingInput,
            '-vf', vfParts.join(','),
            '-c:v', 'libx264', '-profile:v', 'main', '-pix_fmt', 'yuv420p',
            '-preset', presetVal, '-crf', crfVal, '-an',
            segPath,
          ],
          opts.renderJobId,
          180000,
          'scene segments'
        );
      }

      const actualDur = (await probeMediaDurationSec(segPath).catch(() => effectiveDur)) || effectiveDur;
      return { segPath, startSec, durationSec: actualDur };
    };

    for (let i = 0; i < sceneClips.length; i++) {
      if (job?.cancelled) throw new Error('Render cancelled by user.');
      const clip = sceneClips[i];
      const nextClip = sceneClips[i + 1];
      const startSec = Math.max(cursorSec, clip.startSec);
      if (startSec > cursorSec + 0.04) {
        await pushGapSegment(startSec - cursorSec, i);
        cursorSec = startSec;
      }

      const rawDur = getClipTimelineDuration(clip);
      const overlapNext = nextClip ? startSec + rawDur - nextClip.startSec : 0;
      const canXfade =
        Boolean(nextClip) &&
        Boolean(clip.crossDissolveSec && clip.crossDissolveSec >= 0.3) &&
        overlapNext >= 0.2;

      if (canXfade && nextClip) {
        const xfadeDur = Number(
          Math.min(
            clip.crossDissolveSec!,
            overlapNext,
            Math.max(0.2, rawDur - 0.12),
            Math.max(0.2, getClipTimelineDuration(nextClip) - 0.12)
          ).toFixed(3)
        );
        const curRendered = await renderNormalizedSceneClip(clip, undefined, `${i}_a`);
        const nextMaxEnd = sceneClips[i + 2] ? sceneClips[i + 2].startSec : undefined;
        const nxtRendered = await renderNormalizedSceneClip(nextClip, nextMaxEnd, `${i + 1}_b`);
        if (curRendered && nxtRendered) {
          const offset = Math.max(0.05, Number((curRendered.durationSec - xfadeDur).toFixed(3)));
          const xfadePath = path.join(workDir, `v_xfade_${i}.mp4`);
          await runTrackedFfmpeg(
            [
              '-y', '-nostats', '-loglevel', 'warning',
              '-i', curRendered.segPath,
              '-i', nxtRendered.segPath,
              '-filter_complex', `[0:v][1:v]xfade=transition=fade:duration=${xfadeDur.toFixed(3)}:offset=${offset.toFixed(3)},format=yuv420p,setsar=1[vx]`,
              '-map', '[vx]',
              '-c:v', 'libx264', '-profile:v', 'main', '-pix_fmt', 'yuv420p',
              '-preset', presetVal, '-crf', crfVal, '-an',
              xfadePath,
            ],
            opts.renderJobId,
            180000,
            'scene segments'
          );
          const xDur = (await probeMediaDurationSec(xfadePath).catch(() => offset + nxtRendered.durationSec)) || (offset + nxtRendered.durationSec);
          segmentFiles.push(xfadePath);
          lastRenderedScenePath = xfadePath;
          cursorSec = startSec + xDur;
          i++; // consumed nextClip inside xfade pair
          continue;
        }
      }

      const maxAllowedEnd = nextClip ? Math.max(startSec + 0.08, nextClip.startSec) : undefined;
      const rendered = await renderNormalizedSceneClip(clip, maxAllowedEnd, String(i));
      if (rendered) {
        segmentFiles.push(rendered.segPath);
        lastRenderedScenePath = rendered.segPath;
        cursorSec = startSec + rendered.durationSec;
      }
      if (job) {
        job.percent = Math.min(48, 12 + Math.round(((i + 1) / Math.max(1, sceneClips.length)) * 34));
      }
    }

    if (totalDur > cursorSec + 0.05) {
      await pushGapSegment(totalDur - cursorSec, 9999);
    }

    if (segmentFiles.length === 0) {
      await pushGapSegment(totalDur, 0);
    }

    const baseVideoPath = path.join(workDir, 'base_video.mp4');
    if (segmentFiles.length === 1) {
      await fs.copyFile(segmentFiles[0], baseVideoPath);
    } else {
      const concatListPath = path.join(workDir, 'concat_v.txt');
      await fs.writeFile(
        concatListPath,
        segmentFiles.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n'),
        'utf8'
      );
      await runTrackedFfmpeg(
        ['-y', '-nostats', '-loglevel', 'warning', '-f', 'concat', '-safe', '0', '-i', concatListPath, '-c', 'copy', baseVideoPath],
        opts.renderJobId,
        180000,
        'scene segments'
      );
    }

    // 2) T2 Annotations (with keyframes) & Optional T5 Captions -> Batched Transparent PNG overlays (NO 24 cap, 20 per pass)
    let videoWithOverlaysPath = baseVideoPath;
    let renderedOverlayCount = 0;
    const renderedAnnotationIds = new Set<string>();
    const overlayEvents: Array<{
      start: number;
      end: number;
      clipId?: string;
      item:
        | { kind: 'annotation'; ann: NonNullable<EditorClip['annotation']> }
        | { kind: 'caption'; text: string };
    }> = [];

    for (const a of activeAnnotations) {
      if (!a.annotation) continue;
      const clipStart = Math.max(0, a.startSec);
      const clipEnd = Math.min(totalDur, a.startSec + getClipTimelineDuration(a));
      if (clipEnd <= clipStart + 0.02) continue;

      const kfs = a.annotation.keyframes;
      if (!kfs || kfs.length === 0) {
        overlayEvents.push({
          start: Number(clipStart.toFixed(3)),
          end: Number(clipEnd.toFixed(3)),
          clipId: a.id,
          item: { kind: 'annotation', ann: a.annotation },
        });
      } else {
        const sortedKfs = [...kfs].sort((k1, k2) => k1.t - k2.t);
        const firstAbs = Math.min(clipEnd, clipStart + sortedKfs[0].t);
        const lastAbs = Math.min(clipEnd, clipStart + sortedKfs[sortedKfs.length - 1].t);
        if (firstAbs > clipStart + 0.03) {
          overlayEvents.push({
            start: Number(clipStart.toFixed(3)),
            end: Number(firstAbs.toFixed(3)),
            clipId: a.id,
            item: { kind: 'annotation', ann: evaluateAnnotationAtTime(a, clipStart) },
          });
        }
        const sampleStep = 0.12;
        for (let t = firstAbs; t < lastAbs - 0.01; t += sampleStep) {
          const tEnd = Math.min(lastAbs, t + sampleStep);
          const evalMid = evaluateAnnotationAtTime(a, (t + tEnd) * 0.5);
          overlayEvents.push({
            start: Number(t.toFixed(3)),
            end: Number(tEnd.toFixed(3)),
            clipId: a.id,
            item: { kind: 'annotation', ann: evalMid },
          });
        }
        if (clipEnd > lastAbs + 0.03) {
          overlayEvents.push({
            start: Number(lastAbs.toFixed(3)),
            end: Number(clipEnd.toFixed(3)),
            clipId: a.id,
            item: { kind: 'annotation', ann: evaluateAnnotationAtTime(a, lastAbs) },
          });
        } else if (lastAbs <= firstAbs + 0.01) {
          overlayEvents.push({
            start: Number(clipStart.toFixed(3)),
            end: Number(clipEnd.toFixed(3)),
            clipId: a.id,
            item: { kind: 'annotation', ann: evaluateAnnotationAtTime(a, clipStart) },
          });
        }
      }
    }
    for (const cap of activeCaptions) {
      overlayEvents.push({
        start: Number(Math.max(0, cap.startSec).toFixed(3)),
        end: Number(Math.min(totalDur, cap.startSec + getClipTimelineDuration(cap)).toFixed(3)),
        item: { kind: 'caption', text: cap.text || '' },
      });
    }

    if (overlayEvents.length > 0) {
      if (job) {
        job.percent = 56;
        job.statusLabel = 'Compositing annotations and overlays';
      }
      const spanMap = new Map<string, { start: number; end: number; items: typeof overlayEvents[number]['item'][]; clipIds: string[] }>();
      for (const ev of overlayEvents) {
        if (ev.end <= ev.start + 0.02) continue;
        const key = `${ev.start.toFixed(2)}_${ev.end.toFixed(2)}`;
        const entry = spanMap.get(key) || { start: ev.start, end: ev.end, items: [], clipIds: [] };
        entry.items.push(ev.item);
        if (ev.clipId) entry.clipIds.push(ev.clipId);
        spanMap.set(key, entry);
      }

      // Render ALL spans cleanly (zero slice/drop!)
      const spans = Array.from(spanMap.values());
      const validOverlays: Array<{ pngPath: string; start: number; end: number; itemCount: number }> = [];
      for (let i = 0; i < spans.length; i++) {
        if (job?.cancelled) throw new Error('Render cancelled by user.');
        const pngPath = path.join(workDir, `ov_${i}.png`);
        const ok = await renderOverlayPngWithPillow({
          outPngPath: pngPath,
          width: targetW,
          height: targetH,
          items: spans[i].items,
        });
        if (ok && fsSync.existsSync(pngPath)) {
          validOverlays.push({ pngPath, start: spans[i].start, end: spans[i].end, itemCount: spans[i].items.length });
          renderedOverlayCount += spans[i].items.length;
          for (const cid of spans[i].clipIds) renderedAnnotationIds.add(cid);
        }
      }

      if (validOverlays.length > 0) {
        const OVERLAY_BATCH = 20;
        let currentVid = baseVideoPath;
        const batchCount = Math.ceil(validOverlays.length / OVERLAY_BATCH);
        for (let b = 0; b < batchCount; b++) {
          if (job?.cancelled) throw new Error('Render cancelled by user.');
          const batch = validOverlays.slice(b * OVERLAY_BATCH, (b + 1) * OVERLAY_BATCH);
          const passOut = path.join(workDir, `video_overlays_p${b}.mp4`);
          const inputArgs = ['-i', currentVid];
          const filterChains: string[] = [];
          let lastLabel = '0:v';
          for (let i = 0; i < batch.length; i++) {
            inputArgs.push('-i', batch[i].pngPath);
            const outLabel = `ovb${b}_${i}`;
            filterChains.push(
              `[${lastLabel}][${i + 1}:v]overlay=0:0:enable='between(t,${batch[i].start.toFixed(3)},${batch[i].end.toFixed(3)})'[${outLabel}]`
            );
            lastLabel = outLabel;
          }
          await runTrackedFfmpeg(
            [
              '-y', '-nostats', '-loglevel', 'warning',
              ...inputArgs,
              '-filter_complex', filterChains.join(';'),
              '-map', `[${lastLabel}]`,
              '-c:v', 'libx264', '-profile:v', 'main', '-pix_fmt', 'yuv420p',
              '-preset', presetVal, '-crf', crfVal, '-an',
              passOut,
            ],
            opts.renderJobId,
            240000,
            'overlays'
          );
          currentVid = passOut;
        }
        videoWithOverlaysPath = currentVid;
      }
    }

    // 3) Audio mix: T3 + T3_B + T4 in batched groups of 30 into WAV stems + unlimited asendcmd ducking
    if (job) {
      job.percent = 72;
      job.statusLabel = 'Mixing multi-track audio';
    }
    const allAudioClips = [...audioVoiceClips, ...audioMusicClips].filter((c) => c.src);
    const validVoiceInputs: Array<{ clip: EditorClip; filePath: string; playDur: number; inSec: number; outSec: number }> = [];
    const validMusicInputs: Array<{ clip: EditorClip; filePath: string; playDur: number; inSec: number; outSec: number }> = [];

    for (const ac of allAudioClips) {
      const localAudio = ac.src ? resolveAssetUrlToLocalPath(ac.src, project.id) : null;
      if (!localAudio || !fsSync.existsSync(localAudio)) continue;
      const realDur = (await probeMediaDurationSec(localAudio).catch(() => 0)) || ac.mediaDurationSec || 1;
      const inSec = clampEditorNumber(ac.inSec, 0, Math.max(0, realDur - 0.05), 0);
      const outSec = clampEditorNumber(ac.outSec, inSec + 0.05, realDur, realDur);
      const speed = clampEditorNumber(ac.speed, 0.25, 4.0, 1.0);
      const playDur = Math.max(0.05, (outSec - inSec) / speed);
      const entry = { clip: ac, filePath: localAudio, playDur, inSec, outSec };
      if (ac.kind === 'music') validMusicInputs.push(entry);
      else validVoiceInputs.push(entry);
    }

    const totalValidAudioCount = validVoiceInputs.length + validMusicInputs.length;

    const rawDuckWindows = audioVoiceClips
      .map((v) => ({
        start: Math.max(0, v.startSec),
        end: Math.min(totalDur + 5, v.startSec + getClipTimelineDuration(v)),
      }))
      .sort((a, b) => a.start - b.start);

    // Coalesce adjacent voice windows (gap < 0.3s)
    const mergedDuckWindows: Array<{ start: number; end: number }> = [];
    for (const w of rawDuckWindows) {
      if (w.end <= w.start + 0.02) continue;
      const prev = mergedDuckWindows[mergedDuckWindows.length - 1];
      if (prev && w.start - prev.end < 0.3) {
        prev.end = Math.max(prev.end, w.end);
      } else {
        mergedDuckWindows.push({ start: w.start, end: w.end });
      }
    }

    const shouldDuck = Boolean(editor.settings.autoDuckMusic && (t4Track?.autoDuck ?? true));
    const duckVol = clampEditorNumber(editor.settings.duckLevel, 0.05, 0.9, 0.25);

    const outFilename = isPreview
      ? `preview_${opts.renderJobId || crypto.randomUUID().slice(0, 8)}.mp4`
      : `${project.id}.edit-${Date.now().toString(36)}.mp4`;
    const finalOutPath = isPreview
      ? path.join(assetDir, outFilename)
      : path.join(MEDIA_DIR, outFilename);

    const tmpPreWatermarkPath = path.join(workDir, 'composed_pre_wm.mp4');

    const mixBatchToStemWav = async (
      inputs: typeof validVoiceInputs,
      stemOutPath: string,
      applyDuckOnOutput: boolean,
      tag: string
    ) => {
      const BATCH_SIZE = 30;
      const subStems: string[] = [];
      for (let start = 0; start < inputs.length; start += BATCH_SIZE) {
        if (job?.cancelled) throw new Error('Render cancelled by user.');
        const batch = inputs.slice(start, start + BATCH_SIZE);
        const subPath = path.join(workDir, `stem_${tag}_${subStems.length}.wav`);
        const ffArgs: string[] = ['-y', '-nostats', '-loglevel', 'warning'];
        const filters: string[] = [];
        const labels: string[] = [];
        filters.push(`anullsrc=r=44100:cl=stereo:d=${totalDur.toFixed(3)}[abase]`);
        labels.push('[abase]');

        for (let i = 0; i < batch.length; i++) {
          const item = batch[i];
          const c = item.clip;
          ffArgs.push('-i', item.filePath);
          const speed = clampEditorNumber(c.speed, 0.25, 4.0, 1.0);
          const gain = clampEditorNumber(c.gain, 0, 3.0, 1.0);
          const fadeIn = Math.min(item.playDur * 0.45, Math.max(0, c.fadeIn || 0));
          const fadeOut = Math.min(item.playDur * 0.45, Math.max(0, c.fadeOut || 0));
          const delayMs = Math.max(0, Math.round(c.startSec * 1000));

          const chain: string[] = [
            `atrim=start=${item.inSec.toFixed(4)}:end=${item.outSec.toFixed(4)}`,
            'asetpts=PTS-STARTPTS',
            'aformat=sample_rates=44100:channel_layouts=stereo',
            buildAtempoChain(speed),
          ];
          if (fadeIn > 0.01) chain.push(`afade=t=in:st=0:d=${fadeIn.toFixed(3)}`);
          if (fadeOut > 0.01) chain.push(`afade=t=out:st=${Math.max(0, item.playDur - fadeOut).toFixed(3)}:d=${fadeOut.toFixed(3)}`);
          if (Math.abs(gain - 1.0) > 0.01) chain.push(`volume=${gain.toFixed(3)}`);
          if (delayMs > 0) chain.push(`adelay=${delayMs}|${delayMs}`);

          const lbl = `a${i}`;
          filters.push(`[${i}:a]${chain.join(',')}[${lbl}]`);
          labels.push(`[${lbl}]`);
        }

        filters.push(`${labels.join('')}amix=inputs=${labels.length}:duration=first:normalize=0[aout]`);
        await runTrackedFfmpeg(
          [...ffArgs, '-filter_complex', filters.join(';'), '-map', '[aout]', '-c:a', 'pcm_s16le', subPath],
          opts.renderJobId,
          240000,
          'audio mix'
        );
        subStems.push(subPath);
      }

      let combinedStem = subStems[0];
      if (subStems.length > 1) {
        const mergedPath = path.join(workDir, `stem_${tag}_merged.wav`);
        const mArgs: string[] = ['-y', '-nostats', '-loglevel', 'warning'];
        const mLabels: string[] = [];
        subStems.forEach((p, idx) => {
          mArgs.push('-i', p);
          mLabels.push(`[${idx}:a]`);
        });
        await runTrackedFfmpeg(
          [
            ...mArgs,
            '-filter_complex', `${mLabels.join('')}amix=inputs=${subStems.length}:duration=first:normalize=0[aout]`,
            '-map', '[aout]', '-c:a', 'pcm_s16le', mergedPath,
          ],
          opts.renderJobId,
          180000,
          'audio mix'
        );
        combinedStem = mergedPath;
      }

      if (applyDuckOnOutput && shouldDuck && mergedDuckWindows.length > 0) {
        const duckCmdPath = path.join(workDir, 'duck_envelope.cmd');
        const cmdLines: string[] = [];
        for (const w of mergedDuckWindows) {
          const t0 = Math.max(0, w.start);
          const t1 = Math.max(t0 + 0.02, w.end);
          cmdLines.push(`${t0.toFixed(3)} volume@dk volume ${duckVol.toFixed(3)};`);
          cmdLines.push(`${t1.toFixed(3)} volume@dk volume 1.000;`);
        }
        await fs.writeFile(duckCmdPath, `${cmdLines.join('\n')}\n`, 'utf8');
        const escapedCmdPath = duckCmdPath.replace(/\\/g, '/').replace(/'/g, "\\'");
        const duckFc = `asendcmd=filename='${escapedCmdPath}',volume@dk=volume=1.0`;
        await runTrackedFfmpeg(
          ['-y', '-nostats', '-loglevel', 'warning', '-i', combinedStem, '-af', duckFc, '-c:a', 'pcm_s16le', stemOutPath],
          opts.renderJobId,
          180000,
          'audio mix'
        );
      } else {
        await fs.copyFile(combinedStem, stemOutPath);
      }
    };

    if (totalValidAudioCount > 0) {
      const stemPathsToMix: string[] = [];
      if (validVoiceInputs.length > 0) {
        const voiceStem = path.join(workDir, 'stem_voice_all.wav');
        await mixBatchToStemWav(validVoiceInputs, voiceStem, false, 'voice');
        stemPathsToMix.push(voiceStem);
      }
      if (validMusicInputs.length > 0) {
        const musicStem = path.join(workDir, 'stem_music_all.wav');
        await mixBatchToStemWav(validMusicInputs, musicStem, true, 'music');
        stemPathsToMix.push(musicStem);
      }

      const finalAudioWav = path.join(workDir, 'final_mix.wav');
      if (stemPathsToMix.length === 1) {
        await fs.copyFile(stemPathsToMix[0], finalAudioWav);
      } else {
        await runTrackedFfmpeg(
          [
            '-y', '-nostats', '-loglevel', 'warning',
            '-i', stemPathsToMix[0],
            '-i', stemPathsToMix[1],
            '-filter_complex', '[0:a][1:a]amix=inputs=2:duration=first:normalize=0[aout]',
            '-map', '[aout]',
            '-c:a', 'pcm_s16le',
            finalAudioWav,
          ],
          opts.renderJobId,
          180000,
          'audio mix'
        );
      }

      await runTrackedFfmpeg(
        [
          '-y', '-nostats', '-loglevel', 'warning',
          '-i', videoWithOverlaysPath,
          '-i', finalAudioWav,
          '-map', '0:v', '-map', '1:a',
          '-c:v', 'copy',
          '-c:a', 'aac', '-b:a', isPreview ? '96k' : '192k',
          '-shortest',
          '-movflags', '+faststart',
          tmpPreWatermarkPath,
        ],
        opts.renderJobId,
        180000,
        'audio mix'
      );
    } else {
      // Only attach silent audio stream when there are genuinely zero audio clips in the timeline
      await runTrackedFfmpeg(
        [
          '-y', '-nostats', '-loglevel', 'warning',
          '-i', videoWithOverlaysPath,
          '-f', 'lavfi', '-i', `anullsrc=r=44100:cl=stereo:d=${totalDur.toFixed(3)}`,
          '-c:v', 'copy', '-c:a', 'aac', '-b:a', '96k', '-shortest',
          '-movflags', '+faststart',
          tmpPreWatermarkPath,
        ],
        opts.renderJobId,
        120000,
        'audio mix'
      );
    }

    if (job) {
      job.status = 'finalising';
      job.percent = 88;
      job.statusLabel = isPreview ? 'Finalising preview MP4' : 'Applying corner watermark & finalising MP4';
    }

    await fs.copyFile(tmpPreWatermarkPath, finalOutPath);

    let watermarkApplied = false;
    if (!isPreview) {
      const wm = normalizeWatermarkSettings(opts.watermark || project.watermark || DEFAULT_WATERMARK_SETTINGS);
      if (wm.enabled) {
        const wmRes = await applyCornerWatermarkToFinalMp4({
          mp4Path: finalOutPath,
          watermark: wm,
        });
        watermarkApplied = Boolean(wmRes.applied);
      }
    }

    const finalDurationSec = (await probeMediaDurationSec(finalOutPath).catch(() => totalDur)) || totalDur;
    const videoUrl = isPreview
      ? `/api/editor/asset/${project.id}/${outFilename}`
      : `/api/media/${outFilename}`;

    let resolvedFilename = outFilename;
    if (!isPreview) {
      const fpsTag = exportFps === 60 ? '_60fps' : '';
      const downloadName = `${(project.title || 'lesson').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 50)}_edited_${opts.resolution}${fpsTag}.mp4`;
      resolvedFilename = downloadName;
      await updateProjectEditor(project.id, editor, {
        videoUrl,
        filename: downloadName,
      });
    }

    return {
      videoUrl,
      outPath: finalOutPath,
      filename: resolvedFilename,
      durationSec: Number(finalDurationSec.toFixed(3)),
      watermarkApplied,
      renderedOverlayCount,
      annotationsRenderedCount: renderedAnnotationIds.size,
      audioInputsCount: totalValidAudioCount,
      duckWindowsCount: mergedDuckWindows.length,
    };
  } finally {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}

export function startAsyncEditorRenderJob(opts: {
  projectId: string;
  resolution: '540p' | '720p' | '1080p' | '1440p' | '4k';
  fps?: number;
  isPreview: boolean;
  watermark?: Partial<WatermarkSettings>;
}): EditorRenderJobState {
  const renderJobId = `ed_${crypto.randomUUID().slice(0, 10)}`;
  const effectiveFps = opts.isPreview ? 12 : normalizeExportFps(opts.fps, 30);
  const state: EditorRenderJobState = {
    renderJobId,
    projectId: opts.projectId,
    isPreview: opts.isPreview,
    resolution: opts.resolution,
    fps: effectiveFps,
    status: 'queued',
    percent: 4,
    statusLabel: opts.isPreview
      ? 'Starting 540p preview render…'
      : `Starting ${opts.resolution} ${effectiveFps}fps FFmpeg export…`,
    createdAt: Date.now(),
  };
  editorRenderJobs.set(renderJobId, state);

  void renderEditorComposition({
    ...opts,
    fps: effectiveFps,
    renderJobId,
  })
    .then((res) => {
      if (state.cancelled) return;
      state.status = 'completed';
      state.percent = 100;
      state.statusLabel = opts.isPreview ? 'Preview ready' : 'Export ready';
      state.videoUrl = res.videoUrl;
      state.filename = res.filename;
      state.durationSec = res.durationSec;
    })
    .catch((err: unknown) => {
      if (state.cancelled) return;
      state.status = 'failed';
      state.statusLabel = 'Failed';
      state.error = err instanceof Error ? err.message : 'Editor FFmpeg render failed.';
    });

  return state;
}

function hasValidAudioMagicBytes(buf: Buffer): boolean {
  if (buf.length < 12) return false;
  const head4 = buf.subarray(0, 4).toString('ascii');
  if (head4 === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WAVE') return true;
  if (head4 === 'OggS' || head4 === 'fLaC') return true;
  if (buf.subarray(0, 3).toString('ascii') === 'ID3') return true;
  if (buf.subarray(4, 8).toString('ascii') === 'ftyp') return true;
  // MPEG MP3 / ADTS AAC frame sync
  if (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0) return true;
  // Matroska / WebM EBML header
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return true;
  return false;
}

export async function saveUploadedMusicAsset(opts: {
  filename: string;
  dataBase64: string;
}): Promise<{ id: string; label: string; src: string; durationSec: number; waveformPeaks: number[] }> {
  await ensureStorageDirectories();
  let b64 = String(opts.dataBase64 || '').trim();
  if (b64.startsWith('data:')) {
    const mimeMatch = b64.match(/^data:([^;]+);base64,/i);
    if (mimeMatch && !mimeMatch[1].toLowerCase().startsWith('audio/')) {
      throw new Error('Only audio files (WAV, MP3, M4A, AAC, OGG) are accepted.');
    }
    const idx = b64.indexOf(',');
    if (idx !== -1) b64 = b64.slice(idx + 1);
  }
  const buf = Buffer.from(b64, 'base64');
  if (buf.length < 128 || buf.length > 30 * 1024 * 1024) {
    throw new Error('Music file must be between 128 bytes and 30 MB.');
  }
  if (!hasValidAudioMagicBytes(buf)) {
    throw new Error('Uploaded file failed audio format inspection (valid WAV, MP3, AAC/M4A, or OGG required).');
  }
  const baseName = path.basename(String(opts.filename || '').trim());
  const rawExt = path.extname(baseName).toLowerCase();
  const ext = ALLOWED_MUSIC_EXTS.has(rawExt) ? rawExt : '.mp3';
  const id = `mus_${crypto.randomUUID().slice(0, 8)}`;
  const storedName = `${id}${ext}`;
  const outPath = resolveMusicFilePath(storedName);
  await fs.writeFile(outPath, buf);

  // Probe actual decoded audio stream via ffprobe; reject spoofed files immediately
  const ffEnv = { PATH: RUNTIME_PATH };
  let probedDur = 0;
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=codec_type:format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', outPath],
      { timeout: 10000, env: ffEnv }
    );
    const lines = stdout.trim().split(/\r?\n/).filter(Boolean);
    if (!lines.includes('audio')) {
      await fs.rm(outPath, { force: true }).catch(() => {});
      throw new Error('No readable audio stream found in uploaded file.');
    }
    const lastNum = Number(lines[lines.length - 1]);
    if (Number.isFinite(lastNum) && lastNum > 0) probedDur = lastNum;
  } catch (err) {
    await fs.rm(outPath, { force: true }).catch(() => {});
    throw new Error(err instanceof Error && err.message.includes('audio stream') ? err.message : 'Uploaded file could not be decoded as valid audio.');
  }

  const dur = probedDur || (await probeMediaDurationSec(outPath).catch(() => 0)) || 10;
  const peaks = await computeAudioWaveformPeaks(outPath, 500, MUSIC_UPLOADS_DIR);
  const label = path.basename(baseName || storedName, rawExt).replace(/[^a-zA-Z0-9 ._-]/g, '').slice(0, 60) || 'Music Track';

  return {
    id,
    label,
    src: `/api/editor/music/${storedName}`,
    durationSec: Number(dur.toFixed(3)),
    waveformPeaks: peaks,
  };
}

function hasValidVideoMagicBytes(buf: Buffer): boolean {
  if (buf.length < 12) return false;
  const box4 = buf.subarray(4, 8).toString('ascii');
  if (box4 === 'ftyp' || box4 === 'moov' || box4 === 'mdat' || box4 === 'wide' || box4 === 'free') {
    return true;
  }
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return true;
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'AVI ') {
    return true;
  }
  return false;
}

async function probeVideoFileInfo(filePath: string): Promise<{
  durationSec: number;
  width: number;
  height: number;
  fps: number;
  videoCodec: string;
  hasAudio: boolean;
}> {
  const ffEnv = { PATH: RUNTIME_PATH };
  const { stdout } = await execFileAsync(
    'ffprobe',
    [
      '-v', 'error',
      '-show_entries', 'stream=codec_type,codec_name,width,height,r_frame_rate',
      '-show_entries', 'format=duration',
      '-of', 'json',
      filePath,
    ],
    { timeout: 15000, env: ffEnv }
  );
  const parsed = JSON.parse(stdout || '{}') as {
    streams?: Array<{ codec_type?: string; codec_name?: string; width?: number; height?: number; r_frame_rate?: string }>;
    format?: { duration?: string | number };
  };
  const streams = Array.isArray(parsed.streams) ? parsed.streams : [];
  const vStream = streams.find((s) => s.codec_type === 'video');
  if (!vStream) {
    throw new Error('Uploaded file does not contain a readable video stream.');
  }
  const hasAudio = streams.some((s) => s.codec_type === 'audio');
  const rawDur = Number(parsed.format?.duration);
  const durationSec = Number.isFinite(rawDur) && rawDur > 0.05 ? rawDur : await probeMediaDurationSec(filePath).catch(() => 0);
  if (!durationSec || durationSec < 0.05) {
    throw new Error('Could not determine a valid video duration.');
  }
  if (durationSec > 3600) {
    throw new Error('Imported videos are limited to 60 minutes (3600s) maximum.');
  }
  const dims =
    vStream.width && vStream.height
      ? { width: vStream.width, height: vStream.height }
      : (await probeVideoDimensions(filePath).catch(() => null)) ?? { width: 1280, height: 720 };
  let fps = 30;
  if (typeof vStream.r_frame_rate === 'string' && vStream.r_frame_rate.includes('/')) {
    const [num, den] = vStream.r_frame_rate.split('/').map(Number);
    if (Number.isFinite(num) && Number.isFinite(den) && den > 0 && num > 0) {
      fps = Math.max(10, Math.min(60, Math.round(num / den)));
    }
  } else if (vStream.r_frame_rate) {
    const f = Number(vStream.r_frame_rate);
    if (Number.isFinite(f) && f >= 10) {
      fps = Math.max(10, Math.min(60, Math.round(f)));
    }
  }
  return {
    durationSec: Number(durationSec.toFixed(3)),
    width: Math.max(120, Number(dims?.width) || 1280),
    height: Math.max(120, Number(dims?.height) || 720),
    fps,
    videoCodec: String(vStream.codec_name || '').toLowerCase(),
    hasAudio,
  };
}

async function normalizeImportedVideoToMp4(srcPath: string, outMp4Path: string, videoCodec: string, srcExt: string): Promise<void> {
  const ffEnv = { PATH: RUNTIME_PATH };
  if (srcExt === '.mp4' && videoCodec === 'h264') {
    const fastOk = await execFileAsync(
      'ffmpeg',
      ['-y', '-nostats', '-loglevel', 'error', '-i', srcPath, '-c', 'copy', '-movflags', '+faststart', outMp4Path],
      { timeout: 120000, env: ffEnv }
    )
      .then(() => true)
      .catch(() => false);
    if (fastOk) {
      const st = await fs.stat(outMp4Path).catch(() => null);
      if (st && st.size > 512) return;
    }
  }
  await execFileAsync(
    'ffmpeg',
    [
      '-y', '-nostats', '-loglevel', 'warning',
      '-i', srcPath,
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '19',
      '-c:a', 'aac', '-b:a', '160k',
      '-movflags', '+faststart',
      outMp4Path,
    ],
    { timeout: 240000, env: ffEnv }
  );
}

export async function createEditorProjectFromVideoFile(opts: {
  tempFilePath: string;
  originalFilename: string;
  title?: string;
  extractAudio?: boolean;
}): Promise<{ project: RenderProjectRecord; editor: EditorState; timing: TimelineTimingJson }> {
  await ensureStorageDirectories();
  const fd = await fs.open(opts.tempFilePath, 'r');
  try {
    const head = Buffer.alloc(64);
    await fd.read(head, 0, 64, 0);
    if (!hasValidVideoMagicBytes(head)) {
      throw new Error('Unsupported video format. Please upload an MP4, MOV, or WebM video file.');
    }
  } finally {
    await fd.close();
  }

  const info = await probeVideoFileInfo(opts.tempFilePath);
  const projectId = `imp_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
  const rawBase = path.basename(String(opts.originalFilename || 'imported_video.mp4').trim());
  const rawExt = path.extname(rawBase).toLowerCase();
  const safeBaseNoExt = path.basename(rawBase, rawExt).replace(/[^a-zA-Z0-9 ._-]/g, ' ').replace(/\s+/g, ' ').trim();
  const cleanTitle =
    String(opts.title || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80) ||
    safeBaseNoExt.slice(0, 80) ||
    'Imported Video Lesson';

  const mp4Filename = `${projectId}.mp4`;
  const mainMp4Path = path.join(MEDIA_DIR, mp4Filename);
  await normalizeImportedVideoToMp4(opts.tempFilePath, mainMp4Path, info.videoCodec, rawExt);

  const orientation: '16:9' | '9:16' = info.width < info.height ? '9:16' : '16:9';
  const maxSide = orientation === '9:16' ? info.width : info.height;
  const resolution: RenderProjectRecord['resolution'] =
    maxSide >= 2000 ? '4k' : maxSide >= 1350 ? '1440p' : maxSide >= 1000 ? '1080p' : maxSide >= 680 ? '720p' : '480p';

  const shouldExtractAudio = opts.extractAudio !== false && info.hasAudio;
  const built = await buildEditorAssetsAndStateForProject({
    projectId,
    mainMp4Path,
    orientation,
    fps: info.fps,
    sceneSegments: [
      {
        index: 0,
        label: cleanTitle,
        lineStart: 1,
        lineEnd: 1,
        estimatedDurationSec: info.durationSec,
        codeExcerpt: '',
        narration: '',
        speed: 1.0,
      },
    ],
    stageMethodNames: ['imported_video'],
    voiceLanguage: 'Nepali',
    voiceName: 'rohan_male',
    voiceSpeed: 1.0,
    skipAudioExtraction: !shouldExtractAudio,
  });

  const record: RenderProjectRecord = {
    id: projectId,
    title: cleanTitle,
    mode: 'python',
    sceneClassName: 'ImportedVideo',
    pythonCode: '# Imported video project opened directly in Video Editor\n',
    videoUrl: `/api/media/${mp4Filename}`,
    filename: `${cleanTitle.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 50) || projectId}.mp4`,
    orientation,
    resolution,
    fps: info.fps,
    hasVoiceover: shouldExtractAudio,
    voiceoverLanguage: 'Nepali',
    voiceoverVoice: 'rohan_male',
    voiceoverSpeed: 1.0,
    sceneSegments: [
      {
        index: 0,
        label: cleanTitle,
        lineStart: 1,
        lineEnd: 1,
        estimatedDurationSec: info.durationSec,
        actualStartSec: 0,
        actualEndSec: info.durationSec,
        codeExcerpt: '',
        narration: '',
        speed: 1.0,
      },
    ],
    timingUrl: built.timingUrl,
    editor: built.editor,
    createdAt: new Date().toISOString(),
  };

  await saveProject(record);
  return { project: record, editor: built.editor, timing: built.timing };
}

export async function createBlankEditorProject(opts: {
  title?: string;
  orientation?: '16:9' | '9:16';
}): Promise<{ project: RenderProjectRecord; editor: EditorState; timing: TimelineTimingJson }> {
  await ensureStorageDirectories();
  const ffEnv = { PATH: RUNTIME_PATH };
  const projectId = `blank_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
  const orientation: '16:9' | '9:16' = opts.orientation === '9:16' ? '9:16' : '16:9';
  const cleanTitle =
    String(opts.title || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80) || 'Blank Timeline Project';

  const mp4Filename = `${projectId}.mp4`;
  const mainMp4Path = path.join(MEDIA_DIR, mp4Filename);
  const w = orientation === '9:16' ? 720 : 1280;
  const h = orientation === '9:16' ? 1280 : 720;
  await execFileAsync(
    'ffmpeg',
    [
      '-y', '-nostats', '-loglevel', 'error',
      '-f', 'lavfi', '-i', `color=c=#FFFFFF:s=${w}x${h}:r=30:d=2`,
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'ultrafast', '-an',
      mainMp4Path,
    ],
    { timeout: 20000, env: ffEnv }
  );

  const assetDir = resolveProjectAssetDir(projectId);
  await fs.mkdir(assetDir, { recursive: true });
  const emptyEditor: EditorState = {
    version: EDITOR_VERSION,
    editorVersion: EDITOR_VERSION,
    projectId,
    tracks: createDefaultEditorTracks(),
    clips: [],
    markers: [],
    settings: { ...DEFAULT_EDITOR_SETTINGS },
    updatedAt: new Date().toISOString(),
  };
  const timing: TimelineTimingJson = {
    version: EDITOR_VERSION,
    projectId,
    orientation,
    fps: 30,
    totalDurationSec: 0,
    stages: [],
    voiceBlocks: [],
    sceneMarks: [],
  };
  await fs.writeFile(path.join(assetDir, 'timing.json'), JSON.stringify(timing, null, 2), 'utf8');
  const timingUrl = `/api/editor/asset/${projectId}/timing.json`;

  const record: RenderProjectRecord = {
    id: projectId,
    title: cleanTitle,
    mode: 'python',
    sceneClassName: 'BlankTimeline',
    pythonCode: '# Blank Video Editor timeline\n',
    videoUrl: `/api/media/${mp4Filename}`,
    filename: `${cleanTitle.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 50) || projectId}.mp4`,
    orientation,
    resolution: '720p',
    hasVoiceover: false,
    voiceoverLanguage: 'Nepali',
    voiceoverVoice: 'rohan_male',
    voiceoverSpeed: 1.0,
    timingUrl,
    editor: emptyEditor,
    createdAt: new Date().toISOString(),
  };
  await saveProject(record);
  return { project: record, editor: emptyEditor, timing };
}

export async function saveUploadedVideoClipForProject(opts: {
  projectId: string;
  tempFilePath: string;
  originalFilename: string;
}): Promise<{
  asset: {
    id: string;
    label: string;
    src: string;
    durationSec: number;
    thumbnailUrls: string[];
    hasAudio: boolean;
  };
  audioAsset?: {
    id: string;
    label: string;
    src: string;
    durationSec: number;
    waveformPeaks: number[];
  };
}> {
  await ensureStorageDirectories();
  const projectId = assertValidProjectId(opts.projectId);
  const fd = await fs.open(opts.tempFilePath, 'r');
  try {
    const head = Buffer.alloc(64);
    await fd.read(head, 0, 64, 0);
    if (!hasValidVideoMagicBytes(head)) {
      throw new Error('Unsupported video format. Please upload an MP4, MOV, or WebM video.');
    }
  } finally {
    await fd.close();
  }

  const info = await probeVideoFileInfo(opts.tempFilePath);
  const assetDir = resolveProjectAssetDir(projectId);
  await fs.mkdir(assetDir, { recursive: true });

  const id = `vclip_${crypto.randomUUID().slice(0, 8)}`;
  const clipFile = `${id}.mp4`;
  const clipPath = resolveProjectAssetFile(projectId, clipFile);
  const rawBase = path.basename(String(opts.originalFilename || 'video_clip.mp4').trim());
  const rawExt = path.extname(rawBase).toLowerCase();

  await normalizeImportedVideoToMp4(opts.tempFilePath, clipPath, info.videoCodec, rawExt);
  const realDur = (await probeMediaDurationSec(clipPath).catch(() => info.durationSec)) || info.durationSec;
  const thumbUrls = await generateClipThumbnails(
    clipPath,
    assetDir,
    id,
    projectId,
    Math.min(6, Math.max(2, Math.round(realDur / 2)))
  );
  const label =
    path.basename(rawBase, rawExt).replace(/[^a-zA-Z0-9 ._-]/g, '').trim().slice(0, 60) || 'Imported Clip';

  let audioAsset:
    | { id: string; label: string; src: string; durationSec: number; waveformPeaks: number[] }
    | undefined;
  if (info.hasAudio) {
    const ffEnv = { PATH: RUNTIME_PATH };
    const wavFile = `${id}_audio.wav`;
    const wavPath = resolveProjectAssetFile(projectId, wavFile);
    const extracted = await execFileAsync(
      'ffmpeg',
      ['-y', '-nostats', '-loglevel', 'error', '-i', clipPath, '-vn', '-ac', '1', '-ar', '24000', '-c:a', 'pcm_s16le', wavPath],
      { timeout: 60000, env: ffEnv }
    )
      .then(() => true)
      .catch(() => false);
    if (extracted) {
      const aDur = (await probeMediaDurationSec(wavPath).catch(() => realDur)) || realDur;
      const peaks = await computeAudioWaveformPeaks(wavPath, 500, assetDir);
      audioAsset = {
        id: `${id}_aud`,
        label: `${label} (Audio)`,
        src: `/api/editor/asset/${projectId}/${wavFile}`,
        durationSec: Number(aDur.toFixed(3)),
        waveformPeaks: peaks,
      };
    }
  }

  return {
    asset: {
      id,
      label,
      src: `/api/editor/asset/${projectId}/${clipFile}`,
      durationSec: Number(realDur.toFixed(3)),
      thumbnailUrls: thumbUrls,
      hasAudio: Boolean(audioAsset),
    },
    ...(audioAsset ? { audioAsset } : {}),
  };
}

export async function saveUploadedVoiceAssetForProject(opts: {
  projectId: string;
  filename: string;
  dataBase64?: string;
  tempFilePath?: string;
}): Promise<{ id: string; label: string; src: string; durationSec: number; waveformPeaks: number[] }> {
  await ensureStorageDirectories();
  const projectId = assertValidProjectId(opts.projectId);
  const assetDir = resolveProjectAssetDir(projectId);
  await fs.mkdir(assetDir, { recursive: true });

  let tmpSrcPath = opts.tempFilePath || '';
  let cleanupTmp = false;
  if (!tmpSrcPath) {
    let b64 = String(opts.dataBase64 || '').trim();
    if (b64.startsWith('data:')) {
      const mimeMatch = b64.match(/^data:([^;]+);base64,/i);
      if (mimeMatch && !mimeMatch[1].toLowerCase().startsWith('audio/') && !mimeMatch[1].toLowerCase().startsWith('video/webm')) {
        throw new Error('Only audio files (WAV, MP3, M4A, AAC, OGG, WebM) are accepted.');
      }
      const idx = b64.indexOf(',');
      if (idx !== -1) b64 = b64.slice(idx + 1);
    }
    const buf = Buffer.from(b64, 'base64');
    if (buf.length < 128 || buf.length > 50 * 1024 * 1024) {
      throw new Error('Voice audio file must be between 128 bytes and 50 MB.');
    }
    if (!hasValidAudioMagicBytes(buf)) {
      throw new Error('Uploaded file failed audio format inspection (valid WAV, MP3, AAC/M4A, OGG, or WebM required).');
    }
    tmpSrcPath = path.join(os.tmpdir(), `mm-voice-up-${crypto.randomUUID()}.bin`);
    await fs.writeFile(tmpSrcPath, buf);
    cleanupTmp = true;
  } else {
    const fd = await fs.open(tmpSrcPath, 'r');
    try {
      const head = Buffer.alloc(64);
      await fd.read(head, 0, 64, 0);
      if (!hasValidAudioMagicBytes(head)) {
        throw new Error('Uploaded file failed audio format inspection (valid WAV, MP3, AAC/M4A, OGG, or WebM required).');
      }
    } finally {
      await fd.close();
    }
  }

  const ffEnv = { PATH: RUNTIME_PATH };
  const id = `vimp_${crypto.randomUUID().slice(0, 8)}`;
  const wavName = `${id}.wav`;
  const outPath = resolveProjectAssetFile(projectId, wavName);

  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=codec_type:format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', tmpSrcPath],
      { timeout: 12000, env: ffEnv }
    );
    const lines = stdout.trim().split(/\r?\n/).filter(Boolean);
    if (!lines.includes('audio')) {
      throw new Error('No readable audio stream found in uploaded voice file.');
    }
    // Convert to clean 24kHz mono PCM WAV so Web Audio decode + FFmpeg atrim always work reliably
    await execFileAsync(
      'ffmpeg',
      ['-y', '-nostats', '-loglevel', 'error', '-i', tmpSrcPath, '-vn', '-ac', '1', '-ar', '24000', '-c:a', 'pcm_s16le', outPath],
      { timeout: 60000, env: ffEnv }
    );
  } catch (err) {
    await fs.rm(outPath, { force: true }).catch(() => {});
    throw new Error(err instanceof Error && err.message ? err.message : 'Uploaded voice file could not be decoded as valid audio.');
  } finally {
    if (cleanupTmp && tmpSrcPath) {
      await fs.rm(tmpSrcPath, { force: true }).catch(() => {});
    }
  }

  const dur = (await probeMediaDurationSec(outPath).catch(() => 0)) || 2.0;
  const peaks = await computeAudioWaveformPeaks(outPath, 500, assetDir);
  const rawBase = path.basename(String(opts.filename || wavName).trim());
  const rawExt = path.extname(rawBase);
  const label = path.basename(rawBase, rawExt).replace(/[^a-zA-Z0-9 ._-]/g, '').trim().slice(0, 60) || 'Imported Voice';

  return {
    id,
    label,
    src: `/api/editor/asset/${projectId}/${wavName}`,
    durationSec: Number(dur.toFixed(3)),
    waveformPeaks: peaks,
  };
}

export async function addNewVoiceTtsClip(opts: {
  project: RenderProjectRecord;
  state: EditorState;
  text: string;
  startSec: number;
  track?: 'T3' | 'T3_B';
  voiceName?: string;
  voiceLanguage?: VoiceoverLanguage;
  voiceSpeed?: number;
  ttsNumberMode?: TtsNumberMode;
  voiceEngine?: VoiceEngineId;
  voiceStudioUrl?: string;
  voiceStudioModel?: string;
  voiceStudioVoice?: string;
  voiceLimitPolicy?: VoiceLimitPolicy;
}): Promise<{ editor: EditorState; clip: EditorClip; spokenText: string }> {
  const projectId = assertValidProjectId(opts.project.id);
  const rawText = String(opts.text || '').replace(/\s+/g, ' ').trim();
  if (!rawText) {
    throw new Error('Voice script text cannot be empty.');
  }

  const lang: VoiceoverLanguage = opts.voiceLanguage || opts.project.voiceoverLanguage || 'Nepali';
  const voice: VoiceoverVoice = (opts.voiceName || opts.project.voiceoverVoice || 'rohan_male') as VoiceoverVoice;
  const vSpeed = clampEditorNumber(opts.voiceSpeed ?? opts.project.voiceoverSpeed ?? 1.0, 0.5, 2.0, 1.0);
  const numMode: TtsNumberMode = opts.ttsNumberMode || opts.project.ttsNumberMode || DEFAULT_TTS_NUMBER_MODE;
  const spokenText = normalizeTextForTts(rawText, lang, numMode);

  const synth = await synthesizeVoiceoverWav({
    script: rawText,
    voiceName: voice,
    voiceoverLanguage: lang,
    voiceSpeed: vSpeed,
    voiceLimitPolicy: normalizeVoiceLimitPolicy(opts.voiceLimitPolicy),
    voiceEngine: opts.voiceEngine || opts.project.voiceEngine || 'auto',
    voiceStudioUrl: opts.voiceStudioUrl,
    voiceStudioModel: opts.voiceStudioModel || opts.project.voiceStudioModel,
    voiceStudioVoice: opts.voiceStudioVoice || opts.project.voiceStudioVoice,
    ttsNumberMode: numMode,
  });

  const assetDir = resolveProjectAssetDir(projectId);
  await fs.mkdir(assetDir, { recursive: true });
  const stamp = Date.now().toString(36);
  const uid = crypto.randomUUID().slice(0, 6);
  const vFile = `voice_add_${stamp}_${uid}.wav`;
  const vPath = path.join(assetDir, vFile);
  await fs.writeFile(vPath, synth.wavBuffer);

  const dur = (await probeWavBufferDurationWithFfprobe(synth.wavBuffer).catch(() => 0)) || 2.0;
  const peaks = await computeAudioWaveformPeaks(vPath, 500, assetDir);
  const vSrc = `/api/editor/asset/${projectId}/${vFile}`;
  const clipId = `voice-add-${stamp}-${uid}`;
  const targetTrack = opts.track === 'T3_B' ? 'T3_B' : 'T3';

  const newClip: EditorClip = {
    id: clipId,
    track: targetTrack,
    kind: 'voice',
    label: rawText.slice(0, 42),
    src: vSrc,
    mediaDurationSec: Number(dur.toFixed(3)),
    inSec: 0,
    outSec: Number(dur.toFixed(3)),
    startSec: Number(Math.max(0, opts.startSec || 0).toFixed(3)),
    speed: 1.0,
    holdSec: 0,
    gain: 1.0,
    fadeIn: 0.02,
    fadeOut: 0.04,
    locked: false,
    muted: false,
    color: VOICE_BLOCK_COLORS[Math.floor(Math.random() * VOICE_BLOCK_COLORS.length)],
    text: rawText,
    voiceName: voice,
    voiceLanguage: lang,
    voiceSpeed: vSpeed,
    waveformPeaks: peaks,
  };

  const nextState = sanitizeEditorState(
    {
      ...opts.state,
      clips: [...opts.state.clips, newClip],
      updatedAt: new Date().toISOString(),
    },
    projectId
  );

  await updateProjectEditor(projectId, nextState);
  return {
    editor: nextState,
    clip: nextState.clips.find((c) => c.id === clipId) || newClip,
    spokenText,
  };
}


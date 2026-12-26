import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import {
  DEFAULT_VOICE_REQUEST_MODE,
  VOICE_BLOCK_MAX_CHARS,
  normalizeVoiceRequestMode,
  type VoiceRequestMode,
} from '../shared/studioOptions.ts';

export type VoiceoverLanguage = 'English' | 'Nepali';
import { TTS_AUDIO_CACHE_DIR, ensureStorageDirectories } from './storagePaths.ts';

const execFileAsync = promisify(execFile);

export const BLOCK_CACHE_DIR = path.join(TTS_AUDIO_CACHE_DIR, 'blocks');
export const SCENE_MARKER_PAUSE_SEC = 0.4;
export const SILENCE_SEARCH_WINDOW_SEC = 1.2;

export interface SceneNarrationInput {
  sceneIndex: number;
  text: string;
}

export interface PackedSentenceUnit {
  sceneIndex: number;
  sentenceIndex: number; // 0-based within scene
  text: string;
  charStart: number; // start offset in block.text
  charEnd: number;   // end offset in block.text
  charLen: number;
}

export interface PackedSceneSpan {
  sceneIndex: number;
  text: string;
  charStart: number;
  charEnd: number;
  charLen: number;
  sentences: PackedSentenceUnit[];
}

export interface PackedVoiceBlock {
  blockIndex: number;
  text: string; // scenes separated by "\n\n"
  charCount: number;
  scenes: PackedSceneSpan[];
  sentences: PackedSentenceUnit[];
}

export interface CutSceneAudioSegment {
  sceneIndex: number;
  text: string;
  wavBuffer: Buffer;
  durationSec: number;
  startSecInBlock: number;
  endSecInBlock: number;
  usedSilenceSnap: boolean;
}

/**
 * Splits text into sentences (preserving English and Nepali Devanagari danda `।`).
 * Never cuts inside a sentence.
 */
export function splitSentencesPreserveOrder(text: string): string[] {
  const normalized = String(text || '').replace(/\s+/g, ' ').trim();
  if (!normalized) return [];
  const parts = normalized
    .split(/(?<=[.!?।])\s+/u)
    .map((s) => s.trim())
    .filter(Boolean);
  return parts.length > 0 ? parts : [normalized];
}

/**
 * Splits a single oversized sentence (> maxChars) at the last comma/semicolon/colon or space
 * before maxChars. Only hard-slices if a single token has no whitespace or punctuation.
 */
export function splitOversizedSentence(sentence: string, maxChars: number = VOICE_BLOCK_MAX_CHARS): string[] {
  const clean = String(sentence || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const limit = Math.max(100, Math.floor(maxChars));
  if (clean.length <= limit) return [clean];

  const out: string[] = [];
  let remaining = clean;
  while (remaining.length > limit) {
    const windowStr = remaining.slice(0, limit);
    // Prefer last comma/semicolon/colon near the end of the window
    const commaIdx = Math.max(
      windowStr.lastIndexOf(','),
      windowStr.lastIndexOf(';'),
      windowStr.lastIndexOf(':'),
      windowStr.lastIndexOf('،')
    );
    const spaceIdx = windowStr.lastIndexOf(' ');
    let cutIdx = -1;
    if (commaIdx >= Math.floor(limit * 0.35)) {
      cutIdx = commaIdx + 1;
    } else if (spaceIdx > 0) {
      cutIdx = spaceIdx;
    } else {
      cutIdx = limit;
    }
    const piece = remaining.slice(0, cutIdx).trim();
    if (piece) out.push(piece);
    remaining = remaining.slice(cutIdx).trim();
  }
  if (remaining) out.push(remaining);
  return out;
}

/**
 * Packs consecutive scene narrations into TTS request blocks.
 * - 'blocks' (default): packs consecutive sentences across scenes into blocks <= maxChars (1100),
 *   joining distinct scenes inside a block with "\n\n" so the TTS produces a natural paragraph break.
 * - 'scene': one block per scene (split only if a scene exceeds maxChars).
 * - 'sentence': one block per sentence (old behaviour).
 */
export function packScenesIntoVoiceBlocks(
  scenes: SceneNarrationInput[],
  opts?: {
    mode?: VoiceRequestMode;
    maxChars?: number;
  }
): PackedVoiceBlock[] {
  const mode = normalizeVoiceRequestMode(opts?.mode ?? DEFAULT_VOICE_REQUEST_MODE);
  const maxChars = Math.max(100, Math.min(1190, Math.floor(opts?.maxChars ?? VOICE_BLOCK_MAX_CHARS)));

  const nonEmptyScenes = (scenes || [])
    .map((s) => ({
      sceneIndex: s.sceneIndex,
      text: String(s.text || '').replace(/\s+/g, ' ').trim(),
    }))
    .filter((s) => s.text.length > 0);

  if (nonEmptyScenes.length === 0) return [];

  interface RawUnit {
    sceneIndex: number;
    sentenceIndex: number;
    text: string;
  }

  const finalizeBlock = (blockIndex: number, units: RawUnit[]): PackedVoiceBlock => {
    const scenesMap = new Map<number, RawUnit[]>();
    const sceneOrder: number[] = [];
    for (const u of units) {
      if (!scenesMap.has(u.sceneIndex)) {
        scenesMap.set(u.sceneIndex, []);
        sceneOrder.push(u.sceneIndex);
      }
      scenesMap.get(u.sceneIndex)!.push(u);
    }

    let cursor = 0;
    const textParts: string[] = [];
    const packedScenes: PackedSceneSpan[] = [];
    const packedSentences: PackedSentenceUnit[] = [];

    for (let si = 0; si < sceneOrder.length; si++) {
      if (si > 0) {
        textParts.push('\n\n');
        cursor += 2;
      }
      const scIdx = sceneOrder[si];
      const scUnits = scenesMap.get(scIdx)!;
      const scStart = cursor;
      const scSentences: PackedSentenceUnit[] = [];
      const scTextParts: string[] = [];

      for (let ui = 0; ui < scUnits.length; ui++) {
        if (ui > 0) {
          scTextParts.push(' ');
          textParts.push(' ');
          cursor += 1;
        }
        const u = scUnits[ui];
        const uStart = cursor;
        const uEnd = cursor + u.text.length;
        const packedUnit: PackedSentenceUnit = {
          sceneIndex: scIdx,
          sentenceIndex: u.sentenceIndex,
          text: u.text,
          charStart: uStart,
          charEnd: uEnd,
          charLen: u.text.length,
        };
        scSentences.push(packedUnit);
        packedSentences.push(packedUnit);
        scTextParts.push(u.text);
        textParts.push(u.text);
        cursor = uEnd;
      }

      const scText = scTextParts.join('');
      packedScenes.push({
        sceneIndex: scIdx,
        text: scText,
        charStart: scStart,
        charEnd: cursor,
        charLen: scText.length,
        sentences: scSentences,
      });
    }

    const fullText = textParts.join('');
    return {
      blockIndex,
      text: fullText,
      charCount: fullText.length,
      scenes: packedScenes,
      sentences: packedSentences,
    };
  };

  const expandSceneUnits = (scene: { sceneIndex: number; text: string }): RawUnit[] => {
    const sents = splitSentencesPreserveOrder(scene.text);
    const out: RawUnit[] = [];
    let sIdx = 0;
    for (const s of sents) {
      const pieces = splitOversizedSentence(s, maxChars);
      for (const p of pieces) {
        out.push({ sceneIndex: scene.sceneIndex, sentenceIndex: sIdx++, text: p });
      }
    }
    return out;
  };

  if (mode === 'sentence') {
    const blocks: PackedVoiceBlock[] = [];
    for (const sc of nonEmptyScenes) {
      const units = expandSceneUnits(sc);
      for (const u of units) {
        blocks.push(finalizeBlock(blocks.length, [u]));
      }
    }
    return blocks;
  }

  if (mode === 'scene') {
    const blocks: PackedVoiceBlock[] = [];
    for (const sc of nonEmptyScenes) {
      const units = expandSceneUnits(sc);
      let acc: RawUnit[] = [];
      let accLen = 0;
      for (const u of units) {
        const sep = acc.length > 0 ? 1 : 0;
        if (acc.length > 0 && accLen + sep + u.text.length > maxChars) {
          blocks.push(finalizeBlock(blocks.length, acc));
          acc = [u];
          accLen = u.text.length;
        } else {
          acc.push(u);
          accLen += sep + u.text.length;
        }
      }
      if (acc.length > 0) blocks.push(finalizeBlock(blocks.length, acc));
    }
    return blocks;
  }

  // Default: 'blocks' mode — pack consecutive sentences across scenes up to maxChars
  const blocks: PackedVoiceBlock[] = [];
  let acc: RawUnit[] = [];
  let accLen = 0;
  let lastSceneIdx: number | null = null;

  for (const sc of nonEmptyScenes) {
    const units = expandSceneUnits(sc);
    for (const u of units) {
      const sepLen = acc.length === 0 ? 0 : lastSceneIdx === u.sceneIndex ? 1 : 2; // "\n\n" between scenes
      if (acc.length > 0 && accLen + sepLen + u.text.length > maxChars) {
        blocks.push(finalizeBlock(blocks.length, acc));
        acc = [u];
        accLen = u.text.length;
        lastSceneIdx = u.sceneIndex;
      } else {
        acc.push(u);
        accLen += sepLen + u.text.length;
        lastSceneIdx = u.sceneIndex;
      }
    }
  }
  if (acc.length > 0) {
    blocks.push(finalizeBlock(blocks.length, acc));
  }
  return blocks;
}

/**
 * Deterministic cache key for a single block:
 * SHA-256 hash of (voice, language, style, exact block text).
 */
export function computeBlockCacheKey(params: {
  voice: string;
  language: VoiceoverLanguage | string;
  style: string;
  text: string;
}): string {
  const payload = JSON.stringify({
    v: 1,
    voice: String(params.voice || ''),
    language: String(params.language || 'English'),
    style: String(params.style || ''),
    text: String(params.text || ''),
  });
  return crypto.createHash('sha256').update(payload).digest('hex').slice(0, 32);
}

export function resolveBlockCachePath(cacheKey: string): string | null {
  const safeKey = String(cacheKey || '').replace(/[^a-f0-9]/gi, '');
  if (!safeKey || safeKey.length < 16 || safeKey.length > 64) return null;
  const baseDir = path.resolve(BLOCK_CACHE_DIR);
  const resolved = path.resolve(baseDir, `${safeKey}.wav`);
  if (!resolved.startsWith(baseDir + path.sep)) return null;
  return resolved;
}

export function isValidRiffWavBuffer(buf: Buffer | null | undefined): boolean {
  if (!buf || buf.length < 100) return false;
  return buf.subarray(0, 4).toString('ascii') === 'RIFF';
}

export async function readCachedBlockWav(cacheKey: string): Promise<Buffer | null> {
  const filePath = resolveBlockCachePath(cacheKey);
  if (!filePath) return null;
  try {
    const buf = await fs.readFile(filePath);
    if (!isValidRiffWavBuffer(buf)) return null;
    return buf;
  } catch {
    return null;
  }
}

export async function writeCachedBlockWav(cacheKey: string, wavBuffer: Buffer): Promise<void> {
  if (!isValidRiffWavBuffer(wavBuffer)) return;
  await ensureStorageDirectories();
  const baseDir = path.resolve(BLOCK_CACHE_DIR);
  await fs.mkdir(baseDir, { recursive: true });
  const filePath = resolveBlockCachePath(cacheKey);
  if (!filePath) return;
  const tmpPath = `${filePath}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(tmpPath, wavBuffer);
  await fs.rename(tmpPath, filePath);
}

export interface VoiceRequestPreviewResult {
  mode: VoiceRequestMode;
  maxChars: number;
  requestCount: number;
  cachedRequestCount: number;
  uncachedRequestCount: number;
  charCount: number;
  sceneCount: number;
  blocks: Array<{
    blockIndex: number;
    charCount: number;
    sceneIndices: number[];
    cached: boolean;
    cacheKey: string;
  }>;
}

/**
 * Counts how many voice requests and characters a script will need WITHOUT calling Gemini.
 */
export async function previewVoiceRequestPlan(
  scenes: SceneNarrationInput[],
  opts: {
    mode?: VoiceRequestMode;
    maxChars?: number;
    voice: string;
    language: VoiceoverLanguage | string;
    style: string;
  }
): Promise<VoiceRequestPreviewResult> {
  const mode = normalizeVoiceRequestMode(opts.mode ?? DEFAULT_VOICE_REQUEST_MODE);
  const maxChars = Math.max(100, Math.min(1190, Math.floor(opts.maxChars ?? VOICE_BLOCK_MAX_CHARS)));
  const blocks = packScenesIntoVoiceBlocks(scenes, { mode, maxChars });

  let cachedCount = 0;
  let totalChars = 0;
  const blockSummaries: VoiceRequestPreviewResult['blocks'] = [];

  for (const blk of blocks) {
    totalChars += blk.charCount;
    const cacheKey = computeBlockCacheKey({
      voice: opts.voice,
      language: opts.language,
      style: opts.style,
      text: blk.text,
    });
    const hit = (await readCachedBlockWav(cacheKey)) !== null;
    if (hit) cachedCount++;
    blockSummaries.push({
      blockIndex: blk.blockIndex,
      charCount: blk.charCount,
      sceneIndices: blk.scenes.map((s) => s.sceneIndex),
      cached: hit,
      cacheKey,
    });
  }

  return {
    mode,
    maxChars,
    requestCount: blocks.length,
    cachedRequestCount: cachedCount,
    uncachedRequestCount: Math.max(0, blocks.length - cachedCount),
    charCount: totalChars,
    sceneCount: scenes.filter((s) => String(s.text || '').trim().length > 0).length,
    blocks: blockSummaries,
  };
}

export interface SilenceInterval {
  startSec: number;
  endSec: number;
  midSec: number;
  durationSec: number;
}

function parseSilencedetectStderr(stderr: string, totalDurSec: number): SilenceInterval[] {
  const intervals: SilenceInterval[] = [];
  let openStart: number | null = null;
  const lines = String(stderr || '').split(/\r?\n/);
  for (const line of lines) {
    const startMatch = line.match(/silence_start:\s*([0-9.]+)/);
    if (startMatch) {
      const s = Number.parseFloat(startMatch[1]);
      if (Number.isFinite(s)) openStart = s;
      continue;
    }
    const endMatch = line.match(/silence_end:\s*([0-9.]+)(?:\s*\|\s*silence_duration:\s*([0-9.]+))?/);
    if (endMatch) {
      const e = Number.parseFloat(endMatch[1]);
      const d = endMatch[2] ? Number.parseFloat(endMatch[2]) : openStart !== null ? e - openStart : 0;
      const s = openStart !== null ? openStart : Math.max(0, e - d);
      if (Number.isFinite(s) && Number.isFinite(e) && e > s) {
        intervals.push({
          startSec: s,
          endSec: e,
          midSec: (s + e) / 2,
          durationSec: e - s,
        });
      }
      openStart = null;
    }
  }
  if (openStart !== null && totalDurSec > openStart) {
    intervals.push({
      startSec: openStart,
      endSec: totalDurSec,
      midSec: (openStart + totalDurSec) / 2,
      durationSec: totalDurSec - openStart,
    });
  }
  return intervals;
}

export async function probeWavDurationSec(wavPath: string): Promise<number> {
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', wavPath],
      { timeout: 15000 }
    );
    const val = Number.parseFloat(String(stdout || '').trim());
    return Number.isFinite(val) && val > 0 ? val : 0;
  } catch {
    return 0;
  }
}

export async function detectSilencesInWavFile(
  wavPath: string,
  totalDurSec: number,
  noiseDb = '-35dB',
  minSilenceSec = 0.12
): Promise<SilenceInterval[]> {
  try {
    const { stderr } = await execFileAsync(
      'ffmpeg',
      [
        '-hide_banner',
        '-nostats',
        '-i',
        wavPath,
        '-af',
        `silencedetect=noise=${noiseDb}:d=${minSilenceSec}`,
        '-f',
        'null',
        '-',
      ],
      { timeout: 30000, maxBuffer: 4 * 1024 * 1024 }
    );
    return parseSilencedetectStderr(stderr, totalDurSec);
  } catch (err: unknown) {
    const stderr = (err as { stderr?: string })?.stderr || '';
    if (stderr) return parseSilencedetectStderr(stderr, totalDurSec);
    return [];
  }
}

async function sliceWavSegment(
  inPath: string,
  outPath: string,
  startSec: number,
  endSec: number
): Promise<Buffer> {
  const dur = Math.max(0.05, endSec - startSec);
  await execFileAsync(
    'ffmpeg',
    [
      '-y',
      '-hide_banner',
      '-loglevel',
      'error',
      '-ss',
      Math.max(0, startSec).toFixed(3),
      '-i',
      inPath,
      '-t',
      dur.toFixed(3),
      '-c:a',
      'pcm_s16le',
      outPath,
    ],
    { timeout: 30000 }
  );
  return fs.readFile(outPath);
}

/**
 * Generates a silent mono PCM WAV buffer with matching sample rate/channels.
 */
export function buildSilenceWavBuffer(durationSec: number = SCENE_MARKER_PAUSE_SEC, sampleRate = 24000): Buffer {
  const safeDur = Math.max(0.02, Math.min(10, durationSec));
  const numSamples = Math.round(safeDur * sampleRate);
  const dataBytes = numSamples * 2;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + dataBytes, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(dataBytes, 40);
  return Buffer.concat([header, Buffer.alloc(dataBytes)]);
}

/**
 * Cuts a synthesized block WAV buffer back into its constituent scene WAV segments.
 * Uses ffmpeg silencedetect within ±1.2s around each proportional character boundary.
 * If no silence is found near a boundary, falls back to the proportional offset and
 * logs a warning WITHOUT including any narration text.
 */
export async function cutBlockWavIntoScenes(params: {
  blockWavBuffer: Buffer;
  block: PackedVoiceBlock;
  searchWindowSec?: number;
  onLog?: (msg: string) => void;
}): Promise<CutSceneAudioSegment[]> {
  const { blockWavBuffer, block, onLog } = params;
  const windowSec = params.searchWindowSec ?? SILENCE_SEARCH_WINDOW_SEC;
  if (!block.scenes || block.scenes.length === 0) return [];

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mm-blockcut-'));
  try {
    const inPath = path.join(tmpDir, 'block.wav');
    await fs.writeFile(inPath, blockWavBuffer);
    const totalDurSec = await probeWavDurationSec(inPath);

    if (block.scenes.length === 1) {
      const sc = block.scenes[0];
      return [
        {
          sceneIndex: sc.sceneIndex,
          text: sc.text,
          wavBuffer: blockWavBuffer,
          durationSec: Number(totalDurSec.toFixed(3)),
          startSecInBlock: 0,
          endSecInBlock: Number(totalDurSec.toFixed(3)),
          usedSilenceSnap: true,
        },
      ];
    }

    if (totalDurSec <= 0.1) {
      const step = totalDurSec / block.scenes.length;
      return block.scenes.map((sc, i) => ({
        sceneIndex: sc.sceneIndex,
        text: sc.text,
        wavBuffer: i === 0 ? blockWavBuffer : buildSilenceWavBuffer(0.05),
        durationSec: Number(step.toFixed(3)),
        startSecInBlock: Number((i * step).toFixed(3)),
        endSecInBlock: Number(((i + 1) * step).toFixed(3)),
        usedSilenceSnap: false,
      }));
    }

    const silences = await detectSilencesInWavFile(inPath, totalDurSec, '-35dB', 0.12);
    // Exclude leading/trailing silence at very edges
    const innerSilences = silences.filter((s) => s.midSec > 0.08 && s.midSec < totalDurSec - 0.08);

    const totalTextLen = Math.max(
      1,
      block.scenes.reduce((acc, s) => acc + Math.max(1, s.charLen), 0)
    );

    const boundaries: Array<{ cutSec: number; snapped: boolean }> = [];
    let cumChars = 0;
    let prevCut = 0;

    for (let i = 0; i < block.scenes.length - 1; i++) {
      cumChars += Math.max(1, block.scenes[i].charLen);
      const expectedSec = (cumChars / totalTextLen) * totalDurSec;

      // Pick the silence midpoint closest to expectedSec within ±windowSec
      let bestSilence: SilenceInterval | null = null;
      let bestDist = Infinity;
      for (const sil of innerSilences) {
        if (sil.midSec <= prevCut + 0.05) continue;
        if (sil.midSec >= totalDurSec - 0.05) continue;
        const dist = Math.abs(sil.midSec - expectedSec);
        if (dist <= windowSec && dist < bestDist) {
          bestDist = dist;
          bestSilence = sil;
        }
      }

      if (bestSilence) {
        boundaries.push({ cutSec: bestSilence.midSec, snapped: true });
        prevCut = bestSilence.midSec;
      } else {
        const fallbackSec = Math.max(prevCut + 0.05, Math.min(totalDurSec - 0.05, expectedSec));
        boundaries.push({ cutSec: fallbackSec, snapped: false });
        prevCut = fallbackSec;
        // Security & privacy: never log narration text here.
        onLog?.(
          `[VoiceBlocks] Warning: no silence found near boundary ${i + 1} in block ${block.blockIndex + 1}; using proportional position (${fallbackSec.toFixed(2)}s).`
        );
      }
    }

    const segments: CutSceneAudioSegment[] = [];
    let startCursor = 0;
    for (let i = 0; i < block.scenes.length; i++) {
      const sc = block.scenes[i];
      const isLast = i === block.scenes.length - 1;
      const endCursor = isLast ? totalDurSec : boundaries[i].cutSec;
      const snapped = isLast ? true : boundaries[i].snapped;
      const outPath = path.join(tmpDir, `scene_${i}.wav`);
      const wavBuffer = await sliceWavSegment(inPath, outPath, startCursor, endCursor);
      const dur = Math.max(0.05, endCursor - startCursor);
      segments.push({
        sceneIndex: sc.sceneIndex,
        text: sc.text,
        wavBuffer,
        durationSec: Number(dur.toFixed(3)),
        startSecInBlock: Number(startCursor.toFixed(3)),
        endSecInBlock: Number(endCursor.toFixed(3)),
        usedSilenceSnap: snapped,
      });
      startCursor = endCursor;
    }

    return segments;
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

/**
 * Helper to pad a scene audio segment with a clean 0.4s marker silence pause if requested.
 */
export async function appendSilencePauseToWav(
  wavBuffer: Buffer,
  pauseSec: number = SCENE_MARKER_PAUSE_SEC
): Promise<Buffer> {
  if (pauseSec <= 0.01) return wavBuffer;
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mm-pad-'));
  try {
    const inPath = path.join(tmpDir, 'in.wav');
    const outPath = path.join(tmpDir, 'out.wav');
    await fs.writeFile(inPath, wavBuffer);
    await execFileAsync(
      'ffmpeg',
      [
        '-y',
        '-hide_banner',
        '-loglevel',
        'error',
        '-i',
        inPath,
        '-af',
        `apad=pad_dur=${pauseSec.toFixed(3)}`,
        '-c:a',
        'pcm_s16le',
        outPath,
      ],
      { timeout: 20000 }
    );
    return await fs.readFile(outPath);
  } catch {
    return wavBuffer;
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

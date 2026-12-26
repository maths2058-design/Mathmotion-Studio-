import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  PdfPaletteId,
  TtsNumberMode,
  VoiceEngineId,
  VoiceLimitPolicy,
  VoiceRequestMode,
  WatermarkSettings,
} from '../shared/studioOptions.ts';
import type { SlideEventRecord } from '../shared/manimSlides.ts';
import type { ManimRenderedSegment, VideoResolution } from './manimRunner.ts';
import { JOBS_ROOT, ensureStorageDirectories } from './storagePaths.ts';

export interface PersistedSentenceStatus {
  blockIndex: number;
  sentenceIndex: number;
  status: 'ok' | 'pending';
  engineUsed?: string;
}

export interface PersistedVoiceJobRecord {
  jobId: string;
  mode: 'text' | 'python';
  status: 'voice_paused' | 'running-voice' | 'completed' | 'failed' | 'cancelled';
  title?: string;
  sceneName: string;
  codeHash: string;
  pythonCode: string;
  resolution: VideoResolution;
  fps?: number;
  fastPreview?: boolean;
  orientation: '16:9' | '9:16';
  colorPalette?: PdfPaletteId;
  textScale?: number;
  objectScale?: number;
  watermark?: WatermarkSettings;
  includeBrandingOutro: boolean;
  narrateBrandingOutro?: boolean;
  voiceoverEnabled: boolean;
  voiceoverVoice: string;
  voiceoverLanguage: 'English' | 'Nepali';
  voiceoverSpeed: number;
  voiceEngine?: VoiceEngineId;
  voiceStudioUrl?: string;
  voiceStudioModel?: string;
  voiceStudioVoice?: string;
  ttsNumberMode?: TtsNumberMode;
  voiceLimitPolicy: VoiceLimitPolicy;
  voiceRequestMode?: VoiceRequestMode;
  dailyVoiceLimit?: number;
  apiKeyEnvName?: string; // Env var NAME only — NEVER the API key value!
  renderAsSlides?: boolean;
  preciseSync?: boolean;
  seriesKey?: string;
  libraryItemId?: string;
  libraryName?: string;
  librarySeries?: string;
  libraryPartNo?: number | null;
  libraryPartOf?: number | null;
  currentStage: 'voice' | 'mux' | 'slides' | 'done';
  doneSentences: number;
  totalSentences: number;
  blocksTotal?: number;
  blocksDone?: number;
  completedBlockIndices?: number[];
  blockCacheKeys?: string[];
  blockIndex?: number;
  sentenceIndex?: number;
  sentenceStatuses: PersistedSentenceStatus[];
  voiceUsed?: string;
  voiceStatusLabel?: string;
  pauseReason?: string;
  isDailyQuota?: boolean;
  retryAtMs?: number;
  renderedMp4Path?: string;
  renderedOutroMp4Path?: string;
  renderedVideoUrl?: string;
  renderedFilename?: string;
  renderedDurationSec?: number;
  segmentTimeline?: ManimRenderedSegment[];
  slideEvents?: SlideEventRecord[];
  createdAt: number;
  updatedAt: number;
}

function getSafeJobsDir(): string {
  return path.resolve(JOBS_ROOT);
}

export function sanitizeJobId(raw: string): string {
  const cleaned = String(raw || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  if (!cleaned || cleaned.length > 80) return '';
  return cleaned;
}

export function resolvePersistedJobPath(rawJobId: string): string | null {
  const jobId = sanitizeJobId(rawJobId);
  if (!jobId) return null;
  const baseDir = getSafeJobsDir();
  const resolved = path.resolve(baseDir, `${jobId}.json`);
  if (!resolved.startsWith(baseDir + path.sep)) return null;
  return resolved;
}

function scrubPotentialSecrets(text: string): string {
  let out = String(text || '');
  out = out.replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_KEY]');
  out = out.replace(/\bsk-[0-9A-Za-z_-]{20,}/g, '[REDACTED_KEY]');
  // Also scrub any literal active GEMINI_API_KEY value if present
  for (const keyName of Object.keys(process.env)) {
    if (/^GEMINI_API_KEY(?:_[A-Z0-9_]+)?$/.test(keyName)) {
      const val = process.env[keyName];
      if (val && val.length >= 12) {
        out = out.split(val).join('[REDACTED_KEY]');
      }
    }
  }
  return out;
}

export async function savePersistedVoiceJob(record: PersistedVoiceJobRecord): Promise<void> {
  await ensureStorageDirectories();
  const filePath = resolvePersistedJobPath(record.jobId);
  if (!filePath) return;

  const safeRecord: PersistedVoiceJobRecord = {
    ...record,
    pythonCode: scrubPotentialSecrets(record.pythonCode),
    pauseReason: record.pauseReason ? scrubPotentialSecrets(record.pauseReason) : undefined,
    codeHash:
      record.codeHash ||
      crypto.createHash('sha256').update(record.pythonCode || '').digest('hex').slice(0, 16),
    updatedAt: Date.now(),
  };

  // Never store anything named apiKey/secret/token
  const json = JSON.stringify(safeRecord, (key, value) => {
    if (/^(apiKey|geminiApiKey|secret|token|authorization)$/i.test(key)) return undefined;
    return value;
  }, 2);

  const tmpPath = `${filePath}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(tmpPath, json, 'utf8');
  await fs.rename(tmpPath, filePath);
}

export async function loadPersistedVoiceJob(rawJobId: string): Promise<PersistedVoiceJobRecord | null> {
  await ensureStorageDirectories();
  const filePath = resolvePersistedJobPath(rawJobId);
  if (!filePath) return null;
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw) as PersistedVoiceJobRecord;
    if (!parsed || !parsed.jobId) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function loadAllPersistedVoiceJobs(): Promise<PersistedVoiceJobRecord[]> {
  await ensureStorageDirectories();
  const baseDir = getSafeJobsDir();
  let entries: string[] = [];
  try {
    entries = await fs.readdir(baseDir);
  } catch {
    return [];
  }
  const out: PersistedVoiceJobRecord[] = [];
  for (const name of entries) {
    if (!name.endsWith('.json')) continue;
    const jobId = sanitizeJobId(name.slice(0, -5));
    if (!jobId) continue;
    const rec = await loadPersistedVoiceJob(jobId);
    if (rec) out.push(rec);
  }
  out.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  return out;
}

export function resolveJobBlocksDir(rawJobId: string): string | null {
  const jobId = sanitizeJobId(rawJobId);
  if (!jobId) return null;
  const baseDir = getSafeJobsDir();
  const resolved = path.resolve(baseDir, `${jobId}-blocks`);
  if (!resolved.startsWith(baseDir + path.sep)) return null;
  return resolved;
}

function resolveJobBlockFile(rawJobId: string, blockIndex: number): string | null {
  const dir = resolveJobBlocksDir(rawJobId);
  if (!dir) return null;
  if (!Number.isInteger(blockIndex) || blockIndex < 0 || blockIndex > 10000) return null;
  const resolved = path.resolve(dir, `block_${blockIndex}.wav`);
  if (!resolved.startsWith(dir + path.sep)) return null;
  return resolved;
}

export async function saveJobBlockWav(rawJobId: string, blockIndex: number, wavBuffer: Buffer): Promise<void> {
  if (!wavBuffer || wavBuffer.length < 44) return;
  await ensureStorageDirectories();
  const dir = resolveJobBlocksDir(rawJobId);
  const filePath = resolveJobBlockFile(rawJobId, blockIndex);
  if (!dir || !filePath) return;
  await fs.mkdir(dir, { recursive: true });
  const tmpPath = `${filePath}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(tmpPath, wavBuffer);
  await fs.rename(tmpPath, filePath);
}

export async function loadJobBlockWav(rawJobId: string, blockIndex: number): Promise<Buffer | null> {
  const filePath = resolveJobBlockFile(rawJobId, blockIndex);
  if (!filePath) return null;
  try {
    const buf = await fs.readFile(filePath);
    if (buf.length < 44 || buf.subarray(0, 4).toString('ascii') !== 'RIFF') return null;
    return buf;
  } catch {
    return null;
  }
}

export async function listJobBlockIndices(rawJobId: string): Promise<number[]> {
  const dir = resolveJobBlocksDir(rawJobId);
  if (!dir) return [];
  try {
    const entries = await fs.readdir(dir);
    const out: number[] = [];
    for (const name of entries) {
      const m = name.match(/^block_(\d+)\.wav$/);
      if (m) out.push(Number.parseInt(m[1], 10));
    }
    return out.sort((a, b) => a - b);
  } catch {
    return [];
  }
}

export async function deleteJobBlocksDir(rawJobId: string): Promise<void> {
  const dir = resolveJobBlocksDir(rawJobId);
  if (!dir) return;
  await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
}

export async function deletePersistedVoiceJob(rawJobId: string): Promise<boolean> {
  const filePath = resolvePersistedJobPath(rawJobId);
  if (!filePath) return false;
  try {
    await fs.rm(filePath, { force: true });
    await deleteJobBlocksDir(rawJobId);
    return true;
  } catch {
    return false;
  }
}

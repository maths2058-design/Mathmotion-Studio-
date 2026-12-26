import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  MAX_VOICE_QUEUE_ITEMS,
  type VoiceEngineId,
  type VoiceRequestMode,
} from '../shared/studioOptions.ts';

export type VoiceoverLanguage = 'English' | 'Nepali';
import { DATA_DIR, ensureStorageDirectories } from './storagePaths.ts';

export type VoiceQueueItemStatus =
  | 'pending'
  | 'rendering_silent'
  | 'voicing'
  | 'waiting_tomorrow'
  | 'completed'
  | 'failed';

export interface VoiceQueueItemPayload {
  code: string;
  sceneName?: string;
  resolution?: string;
  fps?: number;
  orientation?: '16:9' | '9:16';
  voiceoverVoice?: string;
  voiceoverLanguage?: VoiceoverLanguage;
  voiceoverSpeed?: number;
  voiceEngine?: VoiceEngineId;
  voiceStudioUrl?: string;
  voiceStudioModel?: string;
  voiceStudioVoice?: string;
  ttsNumberMode?: string;
  voiceRequestMode?: VoiceRequestMode;
  dailyVoiceLimit?: number;
  includeBrandingOutro?: boolean;
  narrateBrandingOutro?: boolean;
  renderAsSlides?: boolean;
  apiKeyEnvName?: string; // Env var NAME only — never secret value
}

export interface VoiceQueueItem {
  id: string;
  name: string;
  payload: VoiceQueueItemPayload;
  requestsNeeded: number;
  requestsDone: number;
  charCount: number;
  status: VoiceQueueItemStatus;
  statusLabel: string;
  jobId?: string;
  renderedMp4Path?: string;
  renderedVideoUrl?: string;
  error?: string;
  retryAtMs?: number;
  createdAt: number;
  updatedAt: number;
}

function getQueueFilePath(): string {
  const baseDir = path.resolve(DATA_DIR, 'voice');
  const resolved = path.resolve(baseDir, 'queue.json');
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new Error('Invalid voice queue file path.');
  }
  return resolved;
}

function scrubSecrets(text: string): string {
  let out = String(text || '');
  out = out.replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_KEY]');
  out = out.replace(/\bsk-[0-9A-Za-z_-]{20,}/g, '[REDACTED_KEY]');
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

async function writeJsonAtomic(targetPath: string, data: unknown): Promise<void> {
  await fs.mkdir(path.dirname(targetPath), { recursive: true });
  const json = JSON.stringify(
    data,
    (key, value) => {
      if (/^(apiKey|geminiApiKey|secret|token|authorization)$/i.test(key)) return undefined;
      return value;
    },
    2
  );
  const tmpPath = `${targetPath}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(tmpPath, json, 'utf8');
  await fs.rename(tmpPath, targetPath);
}

let queueLock: Promise<unknown> = Promise.resolve();

function withQueueLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = queueLock.then(fn, fn);
  queueLock = run.catch(() => {});
  return run;
}

async function readQueueUnsafe(): Promise<VoiceQueueItem[]> {
  await ensureStorageDirectories();
  try {
    const raw = await fs.readFile(getQueueFilePath(), 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x) => x && typeof x.id === 'string');
  } catch {
    return [];
  }
}

export async function listVoiceQueue(): Promise<VoiceQueueItem[]> {
  return withQueueLock(async () => readQueueUnsafe());
}

export async function addVoiceQueueItem(input: {
  name: string;
  payload: VoiceQueueItemPayload;
  requestsNeeded: number;
  charCount: number;
}): Promise<{ ok: boolean; item?: VoiceQueueItem; error?: string }> {
  return withQueueLock(async () => {
    const items = await readQueueUnsafe();
    const activeCount = items.filter((i) => i.status !== 'completed' && i.status !== 'failed').length;
    if (activeCount >= MAX_VOICE_QUEUE_ITEMS) {
      return { ok: false, error: `Voice queue is full (maximum ${MAX_VOICE_QUEUE_ITEMS} videos).` };
    }
    const now = Date.now();
    const item: VoiceQueueItem = {
      id: `vq_${now.toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
      name: String(input.name || 'Untitled video').slice(0, 120),
      payload: {
        ...input.payload,
        code: scrubSecrets(input.payload.code),
      },
      requestsNeeded: Math.max(0, Math.floor(input.requestsNeeded || 0)),
      requestsDone: 0,
      charCount: Math.max(0, Math.floor(input.charCount || 0)),
      status: 'pending',
      statusLabel: 'Queued',
      createdAt: now,
      updatedAt: now,
    };
    items.push(item);
    await writeJsonAtomic(getQueueFilePath(), items);
    return { ok: true, item };
  });
}

export async function updateVoiceQueueItem(
  id: string,
  patch: Partial<Omit<VoiceQueueItem, 'id' | 'createdAt'>>
): Promise<VoiceQueueItem | null> {
  return withQueueLock(async () => {
    const items = await readQueueUnsafe();
    const idx = items.findIndex((i) => i.id === id);
    if (idx === -1) return null;
    const updated: VoiceQueueItem = {
      ...items[idx],
      ...patch,
      error: patch.error !== undefined ? (patch.error ? scrubSecrets(patch.error) : undefined) : items[idx].error,
      updatedAt: Date.now(),
    };
    items[idx] = updated;
    await writeJsonAtomic(getQueueFilePath(), items);
    return updated;
  });
}

export async function removeVoiceQueueItem(id: string): Promise<boolean> {
  return withQueueLock(async () => {
    const items = await readQueueUnsafe();
    const next = items.filter((i) => i.id !== id);
    if (next.length === items.length) return false;
    await writeJsonAtomic(getQueueFilePath(), next);
    return true;
  });
}

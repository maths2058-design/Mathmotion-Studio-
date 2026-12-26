import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  DEFAULT_DAILY_VOICE_REQUEST_LIMIT,
  computeNextKathmanduMidnightMs,
  formatNepalTime,
  getKathmanduDateKey,
  normalizeDailyVoiceRequestLimit,
} from '../shared/studioOptions.ts';
import { DATA_DIR, ensureStorageDirectories } from './storagePaths.ts';

export interface DailyVoiceUsageRecord {
  dateKey: string; // YYYY-MM-DD in Asia/Kathmandu
  usedRequests: number;
  updatedAt: number;
}

export interface DailyVoiceUsageSnapshot {
  dateKey: string;
  usedRequests: number;
  dailyLimit: number;
  remainingToday: number;
  nextResetMs: number;
  nextResetNepalTime: string;
  updatedAt: number;
}

function getUsageFilePath(): string {
  const baseDir = path.resolve(DATA_DIR, 'voice');
  const resolved = path.resolve(baseDir, 'daily-usage.json');
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new Error('Invalid voice usage file path.');
  }
  return resolved;
}

async function writeJsonAtomic(targetPath: string, data: unknown): Promise<void> {
  await fs.mkdir(path.dirname(targetPath), { recursive: true });
  const tmpPath = `${targetPath}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  await fs.rename(tmpPath, targetPath);
}

async function readRawUsage(): Promise<DailyVoiceUsageRecord | null> {
  try {
    const raw = await fs.readFile(getUsageFilePath(), 'utf8');
    const parsed = JSON.parse(raw) as Partial<DailyVoiceUsageRecord>;
    if (!parsed || typeof parsed.dateKey !== 'string') return null;
    return {
      dateKey: parsed.dateKey,
      usedRequests: Math.max(0, Math.floor(Number(parsed.usedRequests) || 0)),
      updatedAt: Number(parsed.updatedAt) || Date.now(),
    };
  } catch {
    return null;
  }
}

export async function getDailyVoiceUsage(
  dailyLimitRaw?: number,
  nowMs: number = Date.now()
): Promise<DailyVoiceUsageSnapshot> {
  await ensureStorageDirectories();
  const dailyLimit = normalizeDailyVoiceRequestLimit(dailyLimitRaw ?? DEFAULT_DAILY_VOICE_REQUEST_LIMIT);
  const todayKey = getKathmanduDateKey(nowMs);
  const existing = await readRawUsage();

  let usedRequests = 0;
  let updatedAt = nowMs;
  if (existing && existing.dateKey === todayKey) {
    usedRequests = existing.usedRequests;
    updatedAt = existing.updatedAt;
  } else {
    // Auto-reset counter when crossing midnight Asia/Kathmandu
    const fresh: DailyVoiceUsageRecord = { dateKey: todayKey, usedRequests: 0, updatedAt: nowMs };
    await writeJsonAtomic(getUsageFilePath(), fresh).catch(() => {});
  }

  const nextResetMs = computeNextKathmanduMidnightMs(nowMs);
  return {
    dateKey: todayKey,
    usedRequests,
    dailyLimit,
    remainingToday: Math.max(0, dailyLimit - usedRequests),
    nextResetMs,
    nextResetNepalTime: formatNepalTime(nextResetMs),
    updatedAt,
  };
}

let usageWriteLock: Promise<unknown> = Promise.resolve();

export async function incrementDailyVoiceUsage(
  delta: number,
  nowMs: number = Date.now()
): Promise<DailyVoiceUsageRecord> {
  const safeDelta = Math.max(0, Math.floor(Number(delta) || 0));
  const op = async (): Promise<DailyVoiceUsageRecord> => {
    await ensureStorageDirectories();
    const todayKey = getKathmanduDateKey(nowMs);
    const existing = await readRawUsage();
    const current = existing && existing.dateKey === todayKey ? existing.usedRequests : 0;
    const next: DailyVoiceUsageRecord = {
      dateKey: todayKey,
      usedRequests: current + safeDelta,
      updatedAt: nowMs,
    };
    await writeJsonAtomic(getUsageFilePath(), next);
    return next;
  };
  const nextLock = usageWriteLock.then(op, op);
  usageWriteLock = nextLock;
  return nextLock;
}

/**
 * Writes an explicit usage record (used by automated selftests).
 */
export async function setDailyVoiceUsageRecord(record: DailyVoiceUsageRecord): Promise<void> {
  await ensureStorageDirectories();
  const safe: DailyVoiceUsageRecord = {
    dateKey: String(record.dateKey || getKathmanduDateKey()),
    usedRequests: Math.max(0, Math.floor(Number(record.usedRequests) || 0)),
    updatedAt: Number(record.updatedAt) || Date.now(),
  };
  await writeJsonAtomic(getUsageFilePath(), safe);
}

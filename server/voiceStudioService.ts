import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import {
  DEFAULT_VOICE_STUDIO_MODEL,
  DEFAULT_VOICE_STUDIO_URL,
  VOICE_PERSONAS,
  VOICE_STUDIO_MODELS,
  normalizeVoicePersona,
  normalizeVoiceSpeed,
  normalizeVoiceStudioModel,
  normalizeVoiceStudioUrl,
  normalizeVoiceStudioVoice,
  type VoicePersonaId,
} from '../shared/studioOptions.ts';

const execFileAsync = promisify(execFile);

export interface VoiceStudioVoiceEntry {
  id: string;
  name: string;
  engine?: string;
  language?: string;
  gender?: string;
}

export interface VoiceStudioStatus {
  available: boolean;
  configured: boolean;
  baseUrl: string;
  statusLabel: string;
  voices: VoiceStudioVoiceEntry[];
  models: string[];
  defaultModel: string;
  error?: string;
}

export interface VoiceStudioSynthResult {
  wavBuffer: Buffer;
  appliedSpeed: number;
  modelUsed: string;
  voiceUsed: string;
  baseUrl: string;
}

const probeCache = new Map<string, { status: VoiceStudioStatus; expiresAt: number }>();
const PROBE_CACHE_TTL_MS = 30_000;

export function clearVoiceStudioProbeCache(): void {
  probeCache.clear();
}

export function isVoiceStudioExplicitlyConfigured(overrideUrl?: string): boolean {
  if (typeof overrideUrl === 'string' && overrideUrl.trim().length > 0) {
    return true;
  }
  const envUrl = process.env.VOICE_STUDIO_URL;
  return typeof envUrl === 'string' && envUrl.trim().length > 0;
}

export function resolveVoiceStudioBaseUrl(overrideUrl?: string): {
  baseUrl: string;
  explicit: boolean;
  invalidReason?: string;
} {
  if (typeof overrideUrl === 'string' && overrideUrl.trim().length > 0) {
    const normalized = normalizeVoiceStudioUrl(overrideUrl);
    if (!normalized) {
      return {
        baseUrl: DEFAULT_VOICE_STUDIO_URL,
        explicit: true,
        invalidReason: 'Invalid VoiceStudio URL. Use a valid http:// or https:// endpoint without embedded credentials.',
      };
    }
    return { baseUrl: normalized, explicit: true };
  }

  const envRaw = process.env.VOICE_STUDIO_URL;
  if (typeof envRaw === 'string' && envRaw.trim().length > 0) {
    const normalizedEnv = normalizeVoiceStudioUrl(envRaw);
    if (!normalizedEnv) {
      return {
        baseUrl: DEFAULT_VOICE_STUDIO_URL,
        explicit: true,
        invalidReason: 'VOICE_STUDIO_URL environment variable is not a valid http:// or https:// URL.',
      };
    }
    return { baseUrl: normalizedEnv, explicit: true };
  }

  return { baseUrl: DEFAULT_VOICE_STUDIO_URL, explicit: false };
}

function parseVoiceStudioVoiceList(payload: unknown): VoiceStudioVoiceEntry[] {
  const rawList: unknown[] = Array.isArray(payload)
    ? payload
    : payload && typeof payload === 'object'
      ? Array.isArray((payload as { voices?: unknown }).voices)
        ? ((payload as { voices: unknown[] }).voices)
        : Array.isArray((payload as { data?: unknown }).data)
          ? ((payload as { data: unknown[] }).data)
          : []
      : [];

  const seen = new Set<string>();
  const out: VoiceStudioVoiceEntry[] = [];
  for (const item of rawList) {
    if (typeof item === 'string') {
      const id = item.trim();
      if (id && !seen.has(id)) {
        seen.add(id);
        out.push({ id, name: id });
      }
      continue;
    }
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const rawId = obj.id ?? obj.voice_id ?? obj.voice ?? obj.name;
    const id = typeof rawId === 'string' ? rawId.trim() : '';
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : id;
    const engine =
      typeof obj.engine === 'string'
        ? obj.engine
        : typeof obj.model === 'string'
          ? obj.model
          : undefined;
    const language = typeof obj.language === 'string' ? obj.language : undefined;
    const gender = typeof obj.gender === 'string' ? obj.gender : undefined;
    out.push({ id, name, engine, language, gender });
  }
  return out;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function checkVoiceStudioStatus(
  overrideUrl?: string,
  options?: { force?: boolean; timeoutMs?: number }
): Promise<VoiceStudioStatus> {
  const resolved = resolveVoiceStudioBaseUrl(overrideUrl);
  const defaultModel = normalizeVoiceStudioModel(process.env.VOICE_STUDIO_MODEL || DEFAULT_VOICE_STUDIO_MODEL);
  const defaultModels = VOICE_STUDIO_MODELS.map((m) => m.id);

  if (resolved.invalidReason) {
    return {
      available: false,
      configured: resolved.explicit,
      baseUrl: resolved.baseUrl,
      statusLabel: resolved.invalidReason,
      voices: [],
      models: defaultModels,
      defaultModel,
      error: resolved.invalidReason,
    };
  }

  const cached = !options?.force ? probeCache.get(resolved.baseUrl) : undefined;
  if (cached && cached.expiresAt > Date.now()) {
    return cached.status;
  }

  const timeoutMs = options?.timeoutMs ?? 2500;
  try {
    let healthResp = await fetchWithTimeout(`${resolved.baseUrl}/health`, { method: 'GET' }, timeoutMs);
    if (healthResp.status === 404) {
      healthResp = await fetchWithTimeout(`${resolved.baseUrl}/v1/models`, { method: 'GET' }, timeoutMs);
    }
    if (!healthResp.ok) {
      const status: VoiceStudioStatus = {
        available: false,
        configured: resolved.explicit,
        baseUrl: resolved.baseUrl,
        statusLabel: `VoiceStudio returned HTTP ${healthResp.status}`,
        voices: [],
        models: defaultModels,
        defaultModel,
        error: `VoiceStudio endpoint ${resolved.baseUrl} returned HTTP ${healthResp.status}.`,
      };
      probeCache.set(resolved.baseUrl, { status, expiresAt: Date.now() + PROBE_CACHE_TTL_MS });
      return status;
    }

    let voices: VoiceStudioVoiceEntry[] = [];
    let discoveredModels: string[] = [...defaultModels];
    try {
      const voicesResp = await fetchWithTimeout(
        `${resolved.baseUrl}/v1/audio/voices`,
        { method: 'GET' },
        timeoutMs
      );
      if (voicesResp.ok) {
        const voicesJson = await voicesResp.json().catch(() => null);
        voices = parseVoiceStudioVoiceList(voicesJson);
      }
    } catch {
      // /v1/audio/voices optional on strict OpenAI servers
    }

    try {
      const modelsResp = await fetchWithTimeout(`${resolved.baseUrl}/v1/models`, { method: 'GET' }, timeoutMs);
      if (modelsResp.ok) {
        const modelsJson = (await modelsResp.json().catch(() => null)) as
          | { data?: Array<{ id?: string }> }
          | null;
        const apiModels = Array.isArray(modelsJson?.data)
          ? modelsJson!.data
              .map((m) => (typeof m?.id === 'string' ? m.id.trim() : ''))
              .filter(Boolean)
          : [];
        if (apiModels.length > 0) {
          discoveredModels = Array.from(new Set([...apiModels, ...defaultModels]));
        }
      }
    } catch {
      // Keep built-in model catalog
    }

    const status: VoiceStudioStatus = {
      available: true,
      configured: resolved.explicit,
      baseUrl: resolved.baseUrl,
      statusLabel:
        voices.length > 0
          ? `Connected · ${voices.length} voice${voices.length === 1 ? '' : 's'}`
          : 'Connected (VoiceStudio ready)',
      voices,
      models: discoveredModels,
      defaultModel,
    };
    probeCache.set(resolved.baseUrl, { status, expiresAt: Date.now() + PROBE_CACHE_TTL_MS });
    return status;
  } catch (err: unknown) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    const friendly = /abort|timeout/i.test(rawMsg)
      ? `Connection to ${resolved.baseUrl} timed out.`
      : `VoiceStudio not reachable at ${resolved.baseUrl}.`;
    const status: VoiceStudioStatus = {
      available: false,
      configured: resolved.explicit,
      baseUrl: resolved.baseUrl,
      statusLabel: friendly,
      voices: [],
      models: defaultModels,
      defaultModel,
      error: friendly,
    };
    probeCache.set(resolved.baseUrl, { status, expiresAt: Date.now() + PROBE_CACHE_TTL_MS });
    return status;
  }
}

function splitLongText(text: string, maxChars = 3600): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];

  const sentences = clean.split(/(?<=[.!?।])\s+/u).filter(Boolean);
  const chunks: string[] = [];
  let acc = '';
  for (const s of sentences) {
    if (s.length > maxChars) {
      if (acc) {
        chunks.push(acc);
        acc = '';
      }
      const words = s.split(/\s+/).filter(Boolean);
      let cur = '';
      for (const w of words) {
        if (!cur) cur = w;
        else if (cur.length + 1 + w.length <= maxChars) cur += ` ${w}`;
        else {
          chunks.push(cur);
          cur = w;
        }
      }
      if (cur) chunks.push(cur);
      continue;
    }
    if (!acc) acc = s;
    else if (acc.length + 1 + s.length <= maxChars) acc += ` ${s}`;
    else {
      chunks.push(acc);
      acc = s;
    }
  }
  if (acc) chunks.push(acc);
  return chunks;
}

function wrapRawPcmAsWav(pcm: Buffer, sampleRate = 24000, channels = 1, bitsPerSample = 16): Buffer {
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

function sniffAudioExt(buf: Buffer, contentType: string): string {
  const ct = contentType.toLowerCase();
  if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF') return 'wav';
  if (buf.length >= 4 && buf.subarray(0, 4).toString('ascii') === 'OggS') return 'ogg';
  if (buf.length >= 4 && buf.subarray(0, 4).toString('ascii') === 'fLaC') return 'flac';
  if (
    (buf.length >= 3 && buf.subarray(0, 3).toString('ascii') === 'ID3') ||
    (buf.length >= 2 && buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)
  ) {
    return 'mp3';
  }
  if (ct.includes('mpeg') || ct.includes('mp3')) return 'mp3';
  if (ct.includes('ogg') || ct.includes('opus')) return 'ogg';
  if (ct.includes('flac')) return 'flac';
  if (ct.includes('aac') || ct.includes('mp4')) return 'm4a';
  return 'mp3';
}

async function normalizeAudioPayloadTo24kWav(rawBuf: Buffer, contentType: string): Promise<Buffer> {
  if (!rawBuf || rawBuf.length < 32) {
    throw new Error('VoiceStudio returned empty audio payload.');
  }

  const ct = contentType.toLowerCase();
  if (ct.includes('pcm') || ct.includes('l16')) {
    const rateMatch = ct.match(/rate=(\d+)/);
    const sr = rateMatch ? Number(rateMatch[1]) : 24000;
    rawBuf = wrapRawPcmAsWav(rawBuf, sr, 1, 16);
  }

  // Fast path: already 24kHz mono 16-bit PCM WAV
  if (
    rawBuf.length >= 44 &&
    rawBuf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    rawBuf.readUInt16LE(20) === 1 &&
    rawBuf.readUInt16LE(22) === 1 &&
    rawBuf.readUInt32LE(24) === 24000 &&
    rawBuf.readUInt16LE(34) === 16
  ) {
    return rawBuf;
  }

  const tmpId = crypto.randomUUID().slice(0, 10);
  const ext = sniffAudioExt(rawBuf, ct);
  const inPath = path.join(os.tmpdir(), `mm_vs_in_${tmpId}.${ext}`);
  const outPath = path.join(os.tmpdir(), `mm_vs_out_${tmpId}.wav`);
  const env = {
    PATH: '/opt/tts-env/bin:/opt/manim-env/bin:/usr/local/bin:/usr/bin:/bin',
  };

  try {
    await fs.writeFile(inPath, rawBuf);
    await execFileAsync(
      'ffmpeg',
      ['-y', '-i', inPath, '-ar', '24000', '-ac', '1', '-c:a', 'pcm_s16le', outPath],
      { timeout: 45000, env }
    );
    const normalized = await fs.readFile(outPath);
    if (normalized.length <= 44) {
      throw new Error('Normalized VoiceStudio WAV was empty.');
    }
    return normalized;
  } finally {
    await fs.rm(inPath, { force: true }).catch(() => {});
    await fs.rm(outPath, { force: true }).catch(() => {});
  }
}

function concat24kMonoWavs(wavs: Buffer[], gapSilenceMs = 70): Buffer {
  if (wavs.length === 0) throw new Error('No WAV chunks to concatenate.');
  if (wavs.length === 1) return wavs[0];

  const gapFrames = Math.max(0, Math.round((24000 * gapSilenceMs) / 1000));
  const gapBuf = gapFrames > 0 ? Buffer.alloc(gapFrames * 2) : null;
  const pcmParts: Buffer[] = [];
  for (let i = 0; i < wavs.length; i++) {
    const w = wavs[i];
    let offset = 12;
    let chunkPcm = w.subarray(44);
    while (offset + 8 <= w.length) {
      const id = w.subarray(offset, offset + 4).toString('ascii');
      const sz = w.readUInt32LE(offset + 4);
      if (id === 'data') {
        chunkPcm = w.subarray(offset + 8, Math.min(w.length, offset + 8 + sz));
        break;
      }
      offset += 8 + sz + (sz % 2);
    }
    pcmParts.push(chunkPcm);
    if (gapBuf && i < wavs.length - 1) {
      pcmParts.push(gapBuf);
    }
  }
  return wrapRawPcmAsWav(Buffer.concat(pcmParts), 24000, 1, 16);
}

export async function synthesizeWithVoiceStudio(params: {
  script: string;
  voicePersonaId: VoicePersonaId | string;
  voiceoverLanguage?: 'English' | 'Nepali';
  voiceSpeed?: number;
  baseUrlOverride?: string;
  model?: string;
  voice?: string;
}): Promise<VoiceStudioSynthResult> {
  const resolved = resolveVoiceStudioBaseUrl(params.baseUrlOverride);
  if (resolved.invalidReason) {
    throw new Error(resolved.invalidReason);
  }

  const personaId = normalizeVoicePersona(params.voicePersonaId);
  const personaSpec = VOICE_PERSONAS[personaId];
  const modelUsed = normalizeVoiceStudioModel(
    params.model || process.env.VOICE_STUDIO_MODEL || DEFAULT_VOICE_STUDIO_MODEL
  );
  const explicitVoice = normalizeVoiceStudioVoice(params.voice || process.env.VOICE_STUDIO_VOICE);
  const voiceUsed = explicitVoice || personaSpec.voiceStudioVoice;
  const effSpeed = normalizeVoiceSpeed(params.voiceSpeed);
  const nativeSpeed = Math.min(2.0, Math.max(0.5, Number(effSpeed.toFixed(2))));

  const chunks = splitLongText(params.script, 3600);
  if (chunks.length === 0) {
    throw new Error('Voiceover script is empty.');
  }

  const chunkWavs: Buffer[] = [];
  for (const chunkText of chunks) {
    const basePayload: Record<string, unknown> = {
      model: modelUsed,
      input: chunkText,
      voice: voiceUsed,
      speed: nativeSpeed,
      response_format: 'wav',
    };
    if (params.voiceoverLanguage === 'Nepali') {
      basePayload.language = 'ne';
    }

    const requestBodies: Array<Record<string, unknown>> = [
      basePayload,
      // Retry without extra language / wav format in case a strict OpenAI adapter rejects them
      {
        model: modelUsed,
        input: chunkText,
        voice: voiceUsed,
        speed: nativeSpeed,
        response_format: 'mp3',
      },
      {
        model: modelUsed,
        input: chunkText,
        voice: voiceUsed,
        speed: nativeSpeed,
      },
    ];

    let chunkBuf: Buffer | null = null;
    let lastErr: Error | null = null;
    for (let attemptIdx = 0; attemptIdx < requestBodies.length; attemptIdx++) {
      try {
        const resp = await fetchWithTimeout(
          `${resolved.baseUrl}/v1/audio/speech`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(requestBodies[attemptIdx]),
          },
          120_000
        );
        if (!resp.ok) {
          const errText = await resp.text().catch(() => '');
          lastErr = new Error(
            `VoiceStudio HTTP ${resp.status}${errText ? `: ${errText.slice(0, 220)}` : ''}`
          );
          if ((resp.status === 400 || resp.status === 422) && attemptIdx < requestBodies.length - 1) {
            continue;
          }
          throw lastErr;
        }
        const rawArr = Buffer.from(await resp.arrayBuffer());
        const contentType = resp.headers.get('content-type') || '';
        chunkBuf = await normalizeAudioPayloadTo24kWav(rawArr, contentType);
        break;
      } catch (err: unknown) {
        lastErr = err instanceof Error ? err : new Error(String(err));
        if (attemptIdx === requestBodies.length - 1) {
          throw new Error(`VoiceStudio (${resolved.baseUrl}) failed: ${lastErr.message}`);
        }
      }
    }
    if (!chunkBuf) {
      throw lastErr || new Error('VoiceStudio did not return audio.');
    }
    chunkWavs.push(chunkBuf);
  }

  return {
    wavBuffer: concat24kMonoWavs(chunkWavs, 70),
    appliedSpeed: nativeSpeed,
    modelUsed,
    voiceUsed,
    baseUrl: resolved.baseUrl,
  };
}

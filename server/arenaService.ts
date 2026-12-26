import { AsyncLocalStorage } from 'node:async_hooks';
import crypto from 'node:crypto';
import {
  ARENA_MODEL_PRESETS,
  DEFAULT_AI_CODE_PROVIDER,
  DEFAULT_ARENA_MODEL,
  normalizeAiCodeProvider,
  normalizeArenaModel,
  type AiCodeProvider,
  type ArenaModelSpec,
} from '../shared/studioOptions.ts';

export const DEFAULT_ARENA_BASE_URL = 'https://api.arena.ai/v1';

export interface AiRoutingContext {
  aiProvider: AiCodeProvider;
  arenaModel: string;
  lastProviderUsed?: 'gemini' | 'arena';
  lastModelUsed?: string;
}

const aiRoutingStorage = new AsyncLocalStorage<AiRoutingContext>();

export function runWithAiRouting<T>(
  opts: { aiProvider?: unknown; arenaModel?: unknown } | undefined,
  fn: () => Promise<T>
): Promise<T> {
  const ctx: AiRoutingContext = {
    aiProvider: normalizeAiCodeProvider(opts?.aiProvider ?? DEFAULT_AI_CODE_PROVIDER),
    arenaModel: normalizeArenaModel(opts?.arenaModel ?? DEFAULT_ARENA_MODEL),
  };
  return aiRoutingStorage.run(ctx, fn);
}

export function getActiveAiRouting(): AiRoutingContext | undefined {
  return aiRoutingStorage.getStore();
}

export function recordActiveAiUsage(provider: 'gemini' | 'arena', model: string): void {
  const store = aiRoutingStorage.getStore();
  if (store) {
    store.lastProviderUsed = provider;
    store.lastModelUsed = model;
  }
}

export function isArenaConfigured(): boolean {
  return Boolean((process.env.ARENA_API_KEY || '').trim());
}

export function resolveArenaBaseUrl(): string {
  const raw = (process.env.ARENA_API_BASE_URL || DEFAULT_ARENA_BASE_URL).trim();
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (
      host === '169.254.169.254' ||
      host === 'metadata.google.internal' ||
      host === 'metadata.goog' ||
      host.startsWith('169.254.')
    ) {
      return DEFAULT_ARENA_BASE_URL;
    }
    const isLocal = host === '127.0.0.1' || host === 'localhost' || host === '::1';
    if (parsed.protocol === 'https:' || (parsed.protocol === 'http:' && isLocal)) {
      return `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`;
    }
  } catch {
    // Fallback to official endpoint
  }
  return DEFAULT_ARENA_BASE_URL;
}

interface ArenaModelsCacheEntry {
  cacheKey: string;
  fetchedAtMs: number;
  models: ArenaModelSpec[];
  error?: string;
}

let arenaModelsCache: ArenaModelsCacheEntry | null = null;
const ARENA_MODELS_CACHE_TTL_MS = 5 * 60 * 1000;

function mergeArenaModels(liveItems: Array<{ id: string; label?: string; ownedBy?: string }>): ArenaModelSpec[] {
  const byId = new Map<string, ArenaModelSpec>();
  for (const live of liveItems) {
    const id = normalizeArenaModel(live.id);
    if (!id || live.id.trim() !== id) continue;
    const preset = ARENA_MODEL_PRESETS.find((p) => p.id === id);
    byId.set(id, {
      id,
      label: preset?.label || live.label || id,
      group: preset?.group || live.ownedBy || 'Arena Live',
    });
  }
  for (const preset of ARENA_MODEL_PRESETS) {
    if (!byId.has(preset.id)) {
      byId.set(preset.id, preset);
    }
  }
  return Array.from(byId.values());
}

export async function fetchArenaModels(opts?: {
  force?: boolean;
}): Promise<{
  configured: boolean;
  models: ArenaModelSpec[];
  error?: string;
}> {
  const apiKey = (process.env.ARENA_API_KEY || '').trim();
  const baseUrl = resolveArenaBaseUrl();
  if (!apiKey) {
    return {
      configured: false,
      models: [...ARENA_MODEL_PRESETS],
    };
  }

  const keyTag = crypto.createHash('sha256').update(`${baseUrl}:${apiKey}`).digest('hex').slice(0, 12);
  if (
    !opts?.force &&
    arenaModelsCache &&
    arenaModelsCache.cacheKey === keyTag &&
    Date.now() - arenaModelsCache.fetchedAtMs < ARENA_MODELS_CACHE_TTL_MS
  ) {
    return {
      configured: true,
      models: arenaModelsCache.models,
      ...(arenaModelsCache.error ? { error: arenaModelsCache.error } : {}),
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const resp = await fetch(`${baseUrl}/models`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!resp.ok) {
      const errTxt = (await resp.text().catch(() => '')).slice(0, 200);
      const errMsg = `Arena models check returned HTTP ${resp.status}${errTxt ? `: ${errTxt}` : ''}`;
      const fallbackModels = [...ARENA_MODEL_PRESETS];
      arenaModelsCache = { cacheKey: keyTag, fetchedAtMs: Date.now(), models: fallbackModels, error: errMsg };
      return { configured: true, models: fallbackModels, error: errMsg };
    }
    const data = (await resp.json().catch(() => ({}))) as {
      data?: Array<{ id?: string; name?: string; owned_by?: string }>;
      models?: Array<{ id?: string; name?: string; owned_by?: string }>;
    };
    const rawList = Array.isArray(data?.data) ? data.data : Array.isArray(data?.models) ? data.models : [];
    const live = rawList
      .filter((m) => typeof m?.id === 'string' && m.id.trim().length > 0)
      .map((m) => ({
        id: m.id!.trim(),
        label: typeof m.name === 'string' && m.name.trim() ? m.name.trim() : m.id!.trim(),
        ownedBy: typeof m.owned_by === 'string' && m.owned_by.trim() ? m.owned_by.trim() : undefined,
      }));
    const merged = mergeArenaModels(live);
    arenaModelsCache = { cacheKey: keyTag, fetchedAtMs: Date.now(), models: merged };
    return { configured: true, models: merged };
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : 'Could not reach Arena models endpoint.';
    const fallbackModels = [...ARENA_MODEL_PRESETS];
    arenaModelsCache = { cacheKey: keyTag, fetchedAtMs: Date.now(), models: fallbackModels, error: errMsg };
    return { configured: true, models: fallbackModels, error: errMsg };
  } finally {
    clearTimeout(timer);
  }
}

type ArenaContentBlock =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } };

interface ArenaChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string | ArenaContentBlock[];
}

function convertGeminiContentsToOpenAiMessages(
  contents: string | Array<Record<string, unknown>>,
  systemInstruction?: string,
  responseSchema?: Record<string, unknown>
): ArenaChatMessage[] {
  const messages: ArenaChatMessage[] = [];
  const schemaInstruction = responseSchema
    ? `\n\nCRITICAL JSON OUTPUT REQUIREMENT:\nReturn ONLY a valid raw JSON object matching this schema (no markdown \`\`\`json fences, no commentary outside JSON):\n${JSON.stringify(responseSchema)}`
    : '';

  if (systemInstruction || schemaInstruction) {
    messages.push({
      role: 'system',
      content: `${systemInstruction || ''}${schemaInstruction}`.trim(),
    });
  }

  if (typeof contents === 'string') {
    messages.push({ role: 'user', content: contents });
    return messages;
  }

  if (Array.isArray(contents)) {
    const userBlocks: ArenaContentBlock[] = [];
    for (const item of contents) {
      if (!item || typeof item !== 'object') continue;
      // Handle { role, parts: [...] } OR flat part { text } / { inlineData }
      if (Array.isArray((item as { parts?: unknown }).parts)) {
        const roleRaw = String((item as { role?: unknown }).role || 'user');
        const role: 'user' | 'assistant' = roleRaw === 'model' || roleRaw === 'assistant' ? 'assistant' : 'user';
        const parts = (item as { parts: Array<Record<string, unknown>> }).parts;
        const blocks: ArenaContentBlock[] = [];
        for (const p of parts) {
          if (typeof p?.text === 'string' && p.text) {
            blocks.push({ type: 'text', text: p.text });
          } else if (p?.inlineData && typeof p.inlineData === 'object') {
            const inline = p.inlineData as { mimeType?: string; data?: string };
            if (inline.data) {
              const mime = inline.mimeType || 'image/png';
              blocks.push({
                type: 'image_url',
                image_url: { url: `data:${mime};base64,${inline.data}` },
              });
            }
          }
        }
        if (blocks.length === 1 && blocks[0].type === 'text') {
          messages.push({ role, content: blocks[0].text });
        } else if (blocks.length > 0) {
          messages.push({ role, content: blocks });
        }
      } else if (typeof (item as { text?: unknown }).text === 'string') {
        userBlocks.push({ type: 'text', text: String((item as { text: string }).text) });
      } else if ((item as { inlineData?: unknown }).inlineData && typeof (item as { inlineData?: unknown }).inlineData === 'object') {
        const inline = (item as { inlineData: { mimeType?: string; data?: string } }).inlineData;
        if (inline.data) {
          const mime = inline.mimeType || 'image/png';
          userBlocks.push({
            type: 'image_url',
            image_url: { url: `data:${mime};base64,${inline.data}` },
          });
        }
      }
    }
    if (userBlocks.length === 1 && userBlocks[0].type === 'text') {
      messages.push({ role: 'user', content: userBlocks[0].text });
    } else if (userBlocks.length > 0) {
      messages.push({ role: 'user', content: userBlocks });
    }
  }

  if (!messages.some((m) => m.role !== 'system')) {
    messages.push({ role: 'user', content: JSON.stringify(contents) });
  }
  return messages;
}

export function extractArenaJsonPayload(rawText: string): string {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) return '{}';

  const fencedMatch = trimmed.match(/```(?:json)?\s*\n?([\s\S]*?)\n?```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;
  try {
    JSON.parse(candidate);
    return candidate;
  } catch {
    // Locate outermost { ... } or [ ... ]
    const objStart = candidate.indexOf('{');
    const objEnd = candidate.lastIndexOf('}');
    if (objStart >= 0 && objEnd > objStart) {
      const sliced = candidate.slice(objStart, objEnd + 1);
      try {
        JSON.parse(sliced);
        return sliced;
      } catch {
        // Fall through
      }
    }
    const arrStart = candidate.indexOf('[');
    const arrEnd = candidate.lastIndexOf(']');
    if (arrStart >= 0 && arrEnd > arrStart) {
      const sliced = candidate.slice(arrStart, arrEnd + 1);
      try {
        JSON.parse(sliced);
        return sliced;
      } catch {
        // Fall through
      }
    }
  }
  return candidate;
}

export async function generateWithArena(params: {
  contents: string | Array<Record<string, unknown>>;
  systemInstruction?: string;
  responseSchema?: Record<string, unknown>;
  model?: string;
  perAttemptTimeoutMs?: number;
}): Promise<{
  text: string;
  usageMetadata: { totalTokenCount: number };
  modelUsed: string;
  providerUsed: 'arena';
}> {
  const apiKey = (process.env.ARENA_API_KEY || '').trim();
  if (!apiKey) {
    throw new Error(
      'ARENA_API_KEY is not configured on the server. Add ARENA_API_KEY in AI Studio Settings > Secrets and restart the preview server to use Arena LLM.'
    );
  }

  const baseUrl = resolveArenaBaseUrl();
  const model = normalizeArenaModel(params.model || getActiveAiRouting()?.arenaModel || DEFAULT_ARENA_MODEL);
  const messages = convertGeminiContentsToOpenAiMessages(
    params.contents,
    params.systemInstruction,
    params.responseSchema
  );
  const timeoutMs = Math.max(15000, params.perAttemptTimeoutMs ?? 90000);

  const sendRequest = async (useJsonFormat: boolean) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const bodyPayload: Record<string, unknown> = {
        model,
        messages,
      };
      if (useJsonFormat) {
        bodyPayload.response_format = { type: 'json_object' };
      }

      const resp = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(bodyPayload),
        signal: controller.signal,
      });

      const rawBody = await resp.text();
      if (!resp.ok) {
        throw new Error(`Arena API (${model}) HTTP ${resp.status}: ${rawBody.slice(0, 320)}`);
      }
      return JSON.parse(rawBody) as {
        model?: string;
        choices?: Array<{
          message?: { content?: string | Array<{ type?: string; text?: string }> };
        }>;
        usage?: { total_tokens?: number; prompt_tokens?: number; completion_tokens?: number };
      };
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error(`Arena LLM (${model}) timed out after ${timeoutMs}ms`);
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  };

  let parsedResp: Awaited<ReturnType<typeof sendRequest>>;
  try {
    parsedResp = await sendRequest(Boolean(params.responseSchema));
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    if (params.responseSchema && /response_format|json_object|unsupported|HTTP 400/i.test(msg)) {
      parsedResp = await sendRequest(false);
    } else {
      throw err;
    }
  }

  const msgContent = parsedResp.choices?.[0]?.message?.content;
  const rawText = Array.isArray(msgContent)
    ? msgContent
        .map((part) => (part && typeof part.text === 'string' ? part.text : ''))
        .join('')
    : String(msgContent || '');

  if (!rawText.trim()) {
    throw new Error(`Arena LLM (${model}) returned an empty response.`);
  }

  const finalText = params.responseSchema ? extractArenaJsonPayload(rawText) : rawText.trim();
  const totalTokenCount = Number(
    parsedResp.usage?.total_tokens ??
      ((parsedResp.usage?.prompt_tokens || 0) + (parsedResp.usage?.completion_tokens || 0))
  );
  const modelUsed = normalizeArenaModel(parsedResp.model || model);
  recordActiveAiUsage('arena', modelUsed);

  return {
    text: finalText,
    usageMetadata: { totalTokenCount: Number.isFinite(totalTokenCount) ? totalTokenCount : 0 },
    modelUsed,
    providerUsed: 'arena',
  };
}

export const __arenaTesting = {
  clearModelsCache: () => {
    arenaModelsCache = null;
  },
};

export type PdfPaletteId =
  | 'warm_editorial'
  | 'crisp_studio'
  | 'soft_botanical'
  | 'classic_white'
  | 'deep_slate'
  | 'charcoal_obsidian'
  | 'midnight_teal';

export interface StudioColorPalette {
  id: PdfPaletteId;
  name: string;
  mode: 'light' | 'dark';
  tag: string;
  description: string;
  bg: string;
  primary: string;
  secondary: string;
  construction: string;
  highlight: string;
  result: string;
  alert: string;
  cardFill: string;
  muted: string;
}

export const STUDIO_COLOR_PALETTES: Record<PdfPaletteId, StudioColorPalette> = {
  warm_editorial: {
    id: 'warm_editorial',
    name: 'Warm Editorial Paper',
    mode: 'light',
    tag: 'Default Light · Zero Glare',
    description: '3B1B / Grant Sanderson light print palette on warm cream paper (#F8F4E8).',
    bg: '#F8F4E8',
    primary: '#1E242B',
    secondary: '#2A6F97',
    construction: '#9C9588',
    highlight: '#E07A5F',
    result: '#2D6A4F',
    alert: '#C1121F',
    cardFill: '#EFEAD8',
    muted: '#5C574F',
  },
  crisp_studio: {
    id: 'crisp_studio',
    name: 'Crisp Studio Ice',
    mode: 'light',
    tag: 'Modern SaaS / Animo Light',
    description: 'High-clarity off-white canvas (#F4F7FA) with vivid cobalt, amber & royal purple.',
    bg: '#F4F7FA',
    primary: '#0F172A',
    secondary: '#2563EB',
    construction: '#94A3B8',
    highlight: '#F59E0B',
    result: '#7C3AED',
    alert: '#E11D48',
    cardFill: '#E2E8F0',
    muted: '#475569',
  },
  soft_botanical: {
    id: 'soft_botanical',
    name: 'Soft Botanical Cream',
    mode: 'light',
    tag: 'Organic / Natural Study',
    description: 'Soothing cream canvas (#FAF6F0) with deep teal, crimson focal highlights & leaf green.',
    bg: '#FAF6F0',
    primary: '#2B2D42',
    secondary: '#008080',
    construction: '#8D99AE',
    highlight: '#D90429',
    result: '#388E3C',
    alert: '#D90429',
    cardFill: '#EFE9DD',
    muted: '#52596E',
  },
  classic_white: {
    id: 'classic_white',
    name: 'Pure Classroom White',
    mode: 'light',
    tag: 'Classic White Screen',
    description: 'Pure white (#FFFFFF) canvas with deep sapphire, emerald teal & warm amber.',
    bg: '#FFFFFF',
    primary: '#0F172A',
    secondary: '#1D4ED8',
    construction: '#64748B',
    highlight: '#D97706',
    result: '#059669',
    alert: '#E11D48',
    cardFill: '#EFF6FF',
    muted: '#475569',
  },
  deep_slate: {
    id: 'deep_slate',
    name: 'Deep Slate Navy',
    mode: 'dark',
    tag: 'Signature 3B1B Dark',
    description: 'Rich navy canvas (#1C2536) with luminous cyan, goldenrod & mint highlights.',
    bg: '#1C2536',
    primary: '#F4F6F8',
    secondary: '#00E5FF',
    construction: '#78909C',
    highlight: '#FFD54F',
    result: '#00E676',
    alert: '#FF5252',
    cardFill: '#243045',
    muted: '#B0BEC5',
  },
  charcoal_obsidian: {
    id: 'charcoal_obsidian',
    name: 'Charcoal Obsidian',
    mode: 'dark',
    tag: 'OLED High Contrast',
    description: 'Deep studio charcoal (#121212) eliminating pure-black halation while keeping neon clarity.',
    bg: '#121212',
    primary: '#F4F6F8',
    secondary: '#00E5FF',
    construction: '#78909C',
    highlight: '#FFD54F',
    result: '#00E676',
    alert: '#FF5252',
    cardFill: '#1E1E1E',
    muted: '#B0BEC5',
  },
  midnight_teal: {
    id: 'midnight_teal',
    name: 'Midnight Teal',
    mode: 'dark',
    tag: 'Sci-Fi / Animo Dark',
    description: 'Moody oceanic teal canvas (#0D1F22) ideal for calculus, vectors & 3D manifolds.',
    bg: '#0D1F22',
    primary: '#F4F6F8',
    secondary: '#00E5FF',
    construction: '#78909C',
    highlight: '#FFD54F',
    result: '#00E676',
    alert: '#FF5252',
    cardFill: '#132D31',
    muted: '#B0BEC5',
  },
};

export const PDF_PALETTE_LIST: StudioColorPalette[] = Object.values(STUDIO_COLOR_PALETTES);

export function normalizePaletteId(raw: unknown, fallbackBg?: 'light' | 'dark' | 'white'): PdfPaletteId {
  if (typeof raw === 'string' && raw in STUDIO_COLOR_PALETTES) {
    return raw as PdfPaletteId;
  }
  if (fallbackBg === 'dark') return 'deep_slate';
  return 'classic_white';
}

export function getPaletteMode(paletteId: PdfPaletteId): 'white' | 'dark' {
  return STUDIO_COLOR_PALETTES[paletteId]?.mode === 'dark' ? 'dark' : 'white';
}

export type VoicePersonaId =
  | 'rohan_male'
  | 'ananya_female'
  | 'arav_boy'
  | 'diya_girl'
  | 'hari_elder_male'
  | 'shanti_elder_female';

export type VoiceEngineId = 'auto' | 'voice_studio' | 'gemini' | 'neural_backup';

export interface VoiceEngineOption {
  id: VoiceEngineId;
  label: string;
  shortLabel: string;
  description: string;
}

export const VOICE_ENGINE_OPTIONS: VoiceEngineOption[] = [
  {
    id: 'auto',
    label: 'Auto (VoiceStudio -> Gemini -> Neural)',
    shortLabel: 'Auto (Smart Route)',
    description: 'Uses VoiceStudio continuously when reachable, otherwise Gemini TTS or Edge Neural backup.',
  },
  {
    id: 'voice_studio',
    label: 'VoiceStudio (msrbuilds/voice-studio)',
    shortLabel: 'VoiceStudio (Continuous)',
    description: 'OpenAI-compatible local/tunneled VoiceStudio server for unlimited scene-by-scene narration.',
  },
  {
    id: 'gemini',
    label: 'Gemini TTS',
    shortLabel: 'Gemini TTS',
    description: 'Google Gemini multi-speaker neural TTS with automatic neural backup on quota.',
  },
  {
    id: 'neural_backup',
    label: 'Edge Neural (Unlimited)',
    shortLabel: 'Edge Neural (Fast)',
    description: 'Unlimited Microsoft Edge / gTTS neural voices without Gemini daily limits.',
  },
];

export const DEFAULT_VOICE_ENGINE: VoiceEngineId = 'auto';

export function normalizeVoiceEngine(raw: unknown): VoiceEngineId {
  if (raw === 'voice_studio' || raw === 'gemini' || raw === 'neural_backup' || raw === 'auto') {
    return raw;
  }
  return DEFAULT_VOICE_ENGINE;
}

export type VoiceLimitPolicy = 'pause' | 'backup' | 'silent';

export interface VoiceLimitPolicyOption {
  id: VoiceLimitPolicy;
  label: string;
  shortLabel: string;
  description: string;
}

export const VOICE_LIMIT_POLICY_OPTIONS: VoiceLimitPolicyOption[] = [
  {
    id: 'pause',
    label: 'Pause and resume later',
    shortLabel: 'Pause & Resume',
    description: 'Keeps the exact same voice across every scene and part. Pauses when quota hits and resumes automatically.',
  },
  {
    id: 'backup',
    label: 'Use backup voice',
    shortLabel: 'Backup Voice',
    description: 'Switches to Edge Neural backup voice immediately when Gemini quota is reached.',
  },
  {
    id: 'silent',
    label: 'Render silent',
    shortLabel: 'Render Silent',
    description: 'Finishes rendering with silent timed tracks and marks the lesson so you can add voice later.',
  },
];

export const DEFAULT_VOICE_LIMIT_POLICY: VoiceLimitPolicy = 'pause';

export function normalizeVoiceLimitPolicy(raw?: unknown): VoiceLimitPolicy {
  if (raw === 'backup' || raw === 'silent' || raw === 'pause') return raw;
  return DEFAULT_VOICE_LIMIT_POLICY;
}

export function getVoiceFallbackPolicy(raw?: unknown): {
  policy: VoiceLimitPolicy;
  allowFallback: boolean;
  renderSilent: boolean;
} {
  const policy = normalizeVoiceLimitPolicy(raw);
  return {
    policy,
    allowFallback: policy === 'backup',
    renderSilent: policy === 'silent',
  };
}

/**
 * Returns the epoch ms for the next midnight in America/Los_Angeles (Pacific time,
 * handling both PST and PDT accurately) when Gemini free-tier daily quotas reset.
 */
export function computeNextPacificMidnightMs(nowMs: number = Date.now()): number {
  const nowDate = new Date(nowMs);
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const getParts = (ms: number) => {
    const map: Record<string, number> = {};
    for (const p of dtf.formatToParts(new Date(ms))) {
      if (p.type !== 'literal') map[p.type] = Number.parseInt(p.value, 10);
    }
    return map;
  };
  const ptNow = getParts(nowDate.getTime());
  const nextYear = ptNow.year;
  const nextMonth = ptNow.month;
  const nextDay = ptNow.day + 1;
  // Approximate UTC midnight of next Pacific calendar day, then refine offset
  const approxUtc = Date.UTC(nextYear, nextMonth - 1, nextDay, 8, 0, 0);
  const ptApprox = getParts(approxUtc);
  const hourAtApprox = ptApprox.hour === 24 ? 0 : ptApprox.hour;
  const dayDiff =
    Date.UTC(ptApprox.year, ptApprox.month - 1, ptApprox.day) -
    Date.UTC(nextYear, nextMonth - 1, nextDay);
  const offsetDeltaMs = dayDiff + (hourAtApprox * 60 + ptApprox.minute) * 60 * 1000 + ptApprox.second * 1000;
  let candidate = approxUtc - offsetDeltaMs;
  if (candidate <= nowMs) {
    candidate += 24 * 60 * 60 * 1000;
  }
  return candidate;
}

/**
 * Formats an epoch timestamp as readable Nepal time (Asia/Kathmandu, UTC+05:45).
 */
export function formatNepalTime(epochMs: number): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Kathmandu',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(epochMs));
  } catch {
    return new Date(epochMs).toISOString().slice(11, 16);
  }
}

// ==============================================================================
// Update v17: Voice Request Mode (Blocks default), Daily Quota (Asia/Kathmandu)
// ==============================================================================

export type VoiceRequestMode = 'blocks' | 'scene' | 'sentence';

export interface VoiceRequestModeOption {
  id: VoiceRequestMode;
  label: string;
  description: string;
}

export const VOICE_REQUEST_MODE_OPTIONS: VoiceRequestModeOption[] = [
  {
    id: 'blocks',
    label: 'Blocks (fewest requests)',
    description: 'Packs consecutive scenes into blocks of up to 1,100 characters — 1 Gemini request per block, then splits back per scene for sync.',
  },
  {
    id: 'scene',
    label: 'Per scene',
    description: 'Sends 1 voice request for each scene in the video.',
  },
  {
    id: 'sentence',
    label: 'Per sentence (old behaviour)',
    description: 'Sends 1 voice request for every individual sentence (uses the most daily requests).',
  },
];

export const DEFAULT_VOICE_REQUEST_MODE: VoiceRequestMode = 'blocks';
export const VOICE_BLOCK_MAX_CHARS = 1100;
export const VOICE_BLOCK_HARD_MAX_CHARS = 1200;
export const DEFAULT_DAILY_VOICE_REQUEST_LIMIT = 10;
export const MAX_VOICE_QUEUE_ITEMS = 10;
export const NOT_ENOUGH_VOICE_REQUESTS_MSG =
  'Not enough voice requests left today. Render the video silent now and add the voice later, or continue tomorrow.';

export function normalizeVoiceRequestMode(raw?: unknown): VoiceRequestMode {
  if (raw === 'scene' || raw === 'sentence' || raw === 'blocks') return raw;
  return DEFAULT_VOICE_REQUEST_MODE;
}

export function normalizeDailyVoiceRequestLimit(raw?: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return DEFAULT_DAILY_VOICE_REQUEST_LIMIT;
  return Math.max(1, Math.min(10000, Math.floor(num)));
}

/**
 * Returns YYYY-MM-DD in Asia/Kathmandu timezone (UTC+05:45, no DST).
 */
export function getKathmanduDateKey(nowMs: number = Date.now()): string {
  try {
    const dtf = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kathmandu',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    const parts: Record<string, string> = {};
    for (const p of dtf.formatToParts(new Date(nowMs))) {
      if (p.type !== 'literal') parts[p.type] = p.value;
    }
    if (parts.year && parts.month && parts.day) {
      return `${parts.year}-${parts.month}-${parts.day}`;
    }
  } catch {
    // Fallback using fixed UTC+05:45 offset (Nepal has no DST)
  }
  const nepalMs = nowMs + (5 * 60 + 45) * 60 * 1000;
  return new Date(nepalMs).toISOString().slice(0, 10);
}

/**
 * Returns the epoch ms for the next midnight in Asia/Kathmandu (UTC+05:45).
 */
export function computeNextKathmanduMidnightMs(nowMs: number = Date.now()): number {
  const offsetMs = (5 * 60 + 45) * 60 * 1000;
  const dateKey = getKathmanduDateKey(nowMs);
  const [y, m, d] = dateKey.split('-').map((n) => Number.parseInt(n, 10));
  const nextMidnightUtcApprox = Date.UTC(y, m - 1, d + 1, 0, 0, 0) - offsetMs;
  if (nextMidnightUtcApprox <= nowMs) {
    return nextMidnightUtcApprox + 24 * 60 * 60 * 1000;
  }
  return nextMidnightUtcApprox;
}

export interface TtsCostEstimate {
  sentenceCount: number;
  charCount: number;
  estimatedMinutes: number;
  estimatedInputTokens: number;
  estimatedOutputAudioTokens: number;
  estimatedCostUsd: number;
  priceNote: string;
}

/**
 * Estimates Gemini Flash TTS narration volume & cost before running a large batch.
 * Uses published Flash-TTS rates as an estimate ($0.50 / 1M text input tokens, $10.00 / 1M audio output tokens,
 * ~32 audio tokens per second of generated speech).
 */
export function estimateTtsCost(scripts: string[], speed: number = 1.0): TtsCostEstimate {
  const clean = scripts.map((s) => String(s || '').trim()).filter(Boolean);
  const charCount = clean.reduce((sum, s) => sum + s.length, 0);
  const sentenceCount = Math.max(
    clean.length,
    clean.reduce((sum, s) => sum + Math.max(1, s.split(/(?<=[.!?।])\s+/).filter(Boolean).length), 0)
  );
  const effectiveSpeed = Math.max(0.5, Math.min(2.0, Number(speed) || 1.0));
  // ~13 chars/sec average natural Nepali+English speech before speed scaling
  const estimatedSeconds = charCount > 0 ? charCount / (13 * effectiveSpeed) : 0;
  const estimatedMinutes = Number((estimatedSeconds / 60).toFixed(2));
  const estimatedInputTokens = Math.ceil(charCount / 4);
  const estimatedOutputAudioTokens = Math.ceil(estimatedSeconds * 32);
  const estimatedCostUsd = Number(
    ((estimatedInputTokens / 1_000_000) * 0.5 + (estimatedOutputAudioTokens / 1_000_000) * 10.0).toFixed(4)
  );
  return {
    sentenceCount,
    charCount,
    estimatedMinutes,
    estimatedInputTokens,
    estimatedOutputAudioTokens,
    estimatedCostUsd,
    priceNote: 'Estimate based on Gemini Flash TTS published token pricing ($0.50/1M text, $10/1M audio tokens). Free-tier keys pay $0 until daily quota pauses.',
  };
}

export interface VoiceStudioModelSpec {
  id: string;
  label: string;
  note: string;
}

export const DEFAULT_VOICE_STUDIO_URL = 'http://127.0.0.1:3900';
export const DEFAULT_VOICE_STUDIO_MODEL = 'omnivoice';

export const VOICE_STUDIO_MODELS: VoiceStudioModelSpec[] = [
  { id: 'omnivoice', label: 'OmniVoice (0.6B · 600+ Languages)', note: 'Default multilingual zero-shot + Nepali support' },
  { id: 'kokoro', label: 'Kokoro-82M (Fast English)', note: 'Ultra-fast clean English narration' },
  { id: 'voxcpm2', label: 'VoxCPM 2 (Expressive)', note: 'Natural conversational prosody & cloning' },
  { id: 'cosyvoice', label: 'CosyVoice 3 (Multilingual)', note: 'Instruction-steered multi-scene speech' },
  { id: 'chatterbox', label: 'Chatterbox (Expressive)', note: 'Rich expressive classroom tone' },
  { id: 'kittentts', label: 'KittenTTS (CPU Lightweight)', note: 'Ultra-light CPU synthesis' },
  { id: 'moss-tts-nano', label: 'MOSS TTS Nano', note: 'Compact low-latency multilingual model' },
  { id: 'tts-1', label: 'OpenAI-Compat (tts-1)', note: 'VoiceStudio default active engine alias' },
];

export function normalizeVoiceStudioModel(raw: unknown): string {
  if (typeof raw === 'string') {
    const cleaned = raw.trim().slice(0, 64);
    if (cleaned && /^[a-zA-Z0-9._:/-]+$/.test(cleaned)) {
      return cleaned;
    }
  }
  return DEFAULT_VOICE_STUDIO_MODEL;
}

export function normalizeVoiceStudioVoice(raw: unknown): string {
  if (typeof raw === 'string') {
    const cleaned = raw.trim().slice(0, 120);
    if (cleaned && !/[\r\n<>]/.test(cleaned)) {
      return cleaned;
    }
  }
  return '';
}

export type AiCodeProvider = 'auto' | 'gemini' | 'arena';

export interface AiCodeProviderOption {
  id: AiCodeProvider;
  label: string;
  shortLabel: string;
  description: string;
}

export const AI_CODE_PROVIDER_OPTIONS: AiCodeProviderOption[] = [
  {
    id: 'auto',
    label: 'Auto (Gemini -> Arena on timeout/quota)',
    shortLabel: 'Auto (Gemini -> Arena)',
    description: 'Uses Gemini first and automatically switches to Arena LLM if Gemini times out or hits quota.',
  },
  {
    id: 'gemini',
    label: 'Gemini Only',
    shortLabel: 'Gemini',
    description: 'Uses Google Gemini models directly.',
  },
  {
    id: 'arena',
    label: 'Arena LLM (Secondary AI)',
    shortLabel: 'Arena LLM',
    description: 'Uses Arena API models (Claude, GPT, routers, or custom Arena model IDs) for Vibe Coding & Manim code.',
  },
];

export const DEFAULT_AI_CODE_PROVIDER: AiCodeProvider = 'auto';
export const DEFAULT_ARENA_MODEL = 'coding-router-preview';

export interface ArenaModelSpec {
  id: string;
  label: string;
  group: string;
}

export const ARENA_MODEL_PRESETS: ArenaModelSpec[] = [
  { id: 'coding-router-preview', label: 'Arena Coding Router (Auto Best)', group: 'Router' },
  { id: 'claude-sonnet-4-5', label: 'Claude Sonnet 4.5', group: 'Anthropic' },
  { id: 'claude-opus-4-5', label: 'Claude Opus 4.5', group: 'Anthropic' },
  { id: 'claude-3-7-sonnet-20250219', label: 'Claude 3.7 Sonnet', group: 'Anthropic' },
  { id: 'gpt-5.2', label: 'GPT-5.2', group: 'OpenAI' },
  { id: 'gpt-4.1', label: 'GPT-4.1', group: 'OpenAI' },
  { id: 'deepseek-r1', label: 'DeepSeek R1', group: 'DeepSeek' },
];

export function normalizeAiCodeProvider(raw: unknown): AiCodeProvider {
  if (raw === 'auto' || raw === 'gemini' || raw === 'arena') {
    return raw;
  }
  return DEFAULT_AI_CODE_PROVIDER;
}

export function normalizeArenaModel(raw: unknown): string {
  if (typeof raw === 'string') {
    const cleaned = raw.trim().slice(0, 120);
    if (cleaned && /^[a-zA-Z0-9._:/@-]+$/.test(cleaned)) {
      return cleaned;
    }
  }
  return DEFAULT_ARENA_MODEL;
}

function isBlockedMetadataHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === '169.254.169.254' ||
    host === 'metadata.google.internal' ||
    host === 'metadata.goog' ||
    host === 'fd00:ec2::254' ||
    host.startsWith('169.254.')
  ) {
    return true;
  }
  return false;
}

export function normalizeVoiceStudioUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return undefined;
    }
    if (parsed.username || parsed.password) {
      return undefined;
    }
    if (isBlockedMetadataHost(parsed.hostname)) {
      return undefined;
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    return `${parsed.origin}${cleanPath === '/' ? '' : cleanPath}`;
  } catch {
    return undefined;
  }
}

export interface VoicePersonaSpec {
  id: VoicePersonaId;
  displayName: string;
  ageGroup: 'Boy' | 'Girl' | 'Adult Male' | 'Adult Female' | 'Elder Male' | 'Elder Female';
  shortLabel: string;
  geminiPrebuiltVoice: 'Puck' | 'Charon' | 'Kore' | 'Fenrir' | 'Zephyr';
  voiceStudioVoice: string;
  edgeEnglishVoice: string;
  edgeNepaliVoice: string;
  edgePitch: string;
  edgeRate: string;
  styleEnglish: string;
  styleNepali: string;
}

export const DEFAULT_VOICE_SPEED = 1.0;
export const VOICE_SPEED_MIN = 0.5;
export const VOICE_SPEED_MAX = 3.0;
export const VOICE_SPEED_STEP = 0.1;
export const VOICE_SPEED_PRESETS = [0.8, 0.9, 1.0, 1.2, 1.5, 2.0, 2.5, 3.0] as const;

export interface VoiceSpeedOption {
  value: number;
  label: string;
}

export const VOICE_SPEED_OPTIONS: VoiceSpeedOption[] = [
  { value: 0.8, label: '0.8x (Slow)' },
  { value: 0.9, label: '0.9x (Relaxed)' },
  { value: 1.0, label: '1.0x (Standard · Default)' },
  { value: 1.2, label: '1.2x (Brisk)' },
  { value: 1.5, label: '1.5x (Fast)' },
  { value: 2.0, label: '2.0x (Double)' },
  { value: 2.5, label: '2.5x (Rapid)' },
  { value: 3.0, label: '3.0x (Max)' },
];

export function formatVoiceSpeed(speed: number): string {
  const rounded = Math.round(speed * 100) / 100;
  return `${Number.isInteger(rounded) ? `${rounded}.0` : rounded.toString()}x`;
}

export function normalizeVoiceoverLookupKey(text: string): string {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

export function normalizeVoiceSpeed(raw?: unknown): number {
  const num =
    typeof raw === 'number'
      ? raw
      : typeof raw === 'string' && raw.trim() !== ''
        ? Number.parseFloat(raw)
        : Number.NaN;
  if (!Number.isFinite(num) || num <= 0) {
    return DEFAULT_VOICE_SPEED;
  }
  const clamped = Math.min(VOICE_SPEED_MAX, Math.max(VOICE_SPEED_MIN, num));
  return Math.round(clamped * 100) / 100;
}

export function resolveVoiceoverSpeedWithMigration(opts: {
  savedSpeed?: unknown;
  customSelected?: boolean;
  migratedVersion?: number;
}): number {
  if (
    opts.savedSpeed === undefined ||
    opts.savedSpeed === null ||
    (typeof opts.savedSpeed === 'string' && opts.savedSpeed.trim() === '')
  ) {
    return DEFAULT_VOICE_SPEED;
  }
  const norm = normalizeVoiceSpeed(opts.savedSpeed);
  if (Math.abs(norm - 1.5) < 0.001 && !opts.customSelected && opts.migratedVersion !== 2) {
    return DEFAULT_VOICE_SPEED;
  }
  return norm;
}

export const VOICE_PERSONAS: Record<VoicePersonaId, VoicePersonaSpec> = {
  arav_boy: {
    id: 'arav_boy',
    displayName: 'Aarav',
    ageGroup: 'Boy',
    shortLabel: 'Aarav · Boy (Curious Student)',
    geminiPrebuiltVoice: 'Puck',
    voiceStudioVoice: 'am_puck',
    edgeEnglishVoice: 'en-US-AnaNeural',
    edgeNepaliVoice: 'ne-NP-SagarNeural',
    edgePitch: '+0Hz',
    edgeRate: '+0%',
    styleEnglish:
      'Bright, curious young schoolboy aged 11 speaking naturally with genuine enthusiasm, crisp articulation, and clear classroom energy',
    styleNepali:
      'Bright, curious young Nepali schoolboy aged 11 speaking natural everyday Nepali warmly with crisp pacing and clear English mathematical terms',
  },
  diya_girl: {
    id: 'diya_girl',
    displayName: 'Diya',
    ageGroup: 'Girl',
    shortLabel: 'Diya · Girl (Bright Explorer)',
    geminiPrebuiltVoice: 'Zephyr',
    voiceStudioVoice: 'af_bella',
    edgeEnglishVoice: 'en-US-AnaNeural',
    edgeNepaliVoice: 'ne-NP-HemkalaNeural',
    edgePitch: '+0Hz',
    edgeRate: '+0%',
    styleEnglish:
      'Expressive, bright young schoolgirl aged 11 speaking clearly and warmly with natural curiosity and lively educational cadence',
    styleNepali:
      'Expressive, friendly young Nepali schoolgirl aged 11 speaking everyday Nepali naturally with warm curiosity and clear English math terms',
  },
  rohan_male: {
    id: 'rohan_male',
    displayName: 'Rohan',
    ageGroup: 'Adult Male',
    shortLabel: 'Rohan · Adult Male (Default Teacher)',
    geminiPrebuiltVoice: 'Charon',
    voiceStudioVoice: 'am_adam',
    edgeEnglishVoice: 'en-US-AndrewNeural',
    edgeNepaliVoice: 'ne-NP-SagarNeural',
    edgePitch: '+0Hz',
    edgeRate: '+0%',
    styleEnglish:
      'Warm, steady adult male mathematics teacher (like Grant Sanderson / 3Blue1Brown) speaking cleanly with crisp articulation and engaging flow',
    styleNepali:
      'Warm, steady adult male Nepali mathematics teacher speaking everyday conversational Nepali clearly with crisp pacing and English mathematical terms',
  },
  ananya_female: {
    id: 'ananya_female',
    displayName: 'Ananya',
    ageGroup: 'Adult Female',
    shortLabel: 'Ananya · Adult Female (Warm Teacher)',
    geminiPrebuiltVoice: 'Kore',
    voiceStudioVoice: 'af_nova',
    edgeEnglishVoice: 'en-US-AvaNeural',
    edgeNepaliVoice: 'ne-NP-HemkalaNeural',
    edgePitch: '+0Hz',
    edgeRate: '+0%',
    styleEnglish:
      'Warm, articulate adult female mathematics educator speaking smoothly and clearly with confident, engaging classroom cadence',
    styleNepali:
      'Warm, natural adult female Nepali mathematics educator speaking everyday conversational Nepali smoothly with clear English mathematical terms',
  },
  hari_elder_male: {
    id: 'hari_elder_male',
    displayName: 'Hari Prasad',
    ageGroup: 'Elder Male',
    shortLabel: 'Hari Prasad · Elder Male (Wise Mentor)',
    geminiPrebuiltVoice: 'Fenrir',
    voiceStudioVoice: 'bm_george',
    edgeEnglishVoice: 'en-US-GuyNeural',
    edgeNepaliVoice: 'ne-NP-SagarNeural',
    edgePitch: '+0Hz',
    edgeRate: '+0%',
    styleEnglish:
      'Wise, reassuring older grandfatherly professor in his 60s with a rich textured voice, speaking clearly and steadily without dragging',
    styleNepali:
      'Wise, affectionate elder Nepali grandfatherly mathematics mentor in his 60s speaking clearly and steadily in everyday Nepali with clear English math terms',
  },
  shanti_elder_female: {
    id: 'shanti_elder_female',
    displayName: 'Shanti Devi',
    ageGroup: 'Elder Female',
    shortLabel: 'Shanti Devi · Elder Female (Wise Mentor)',
    geminiPrebuiltVoice: 'Kore',
    voiceStudioVoice: 'bf_emma',
    edgeEnglishVoice: 'en-GB-LibbyNeural',
    edgeNepaliVoice: 'ne-NP-HemkalaNeural',
    edgePitch: '+0Hz',
    edgeRate: '+0%',
    styleEnglish:
      'Warm, grandmotherly veteran mathematics mentor in her 60s with a clear, steady storytelling tone and crisp articulation',
    styleNepali:
      'Warm, grandmotherly elder Nepali mathematics mentor in her 60s speaking clearly and kindly in everyday Nepali with clear English mathematical terms',
  },
};

export const VOICE_PERSONA_LIST: VoicePersonaSpec[] = [
  VOICE_PERSONAS.rohan_male,
  VOICE_PERSONAS.ananya_female,
  VOICE_PERSONAS.arav_boy,
  VOICE_PERSONAS.diya_girl,
  VOICE_PERSONAS.hari_elder_male,
  VOICE_PERSONAS.shanti_elder_female,
];

export function normalizeVoicePersona(raw: unknown): VoicePersonaId {
  if (typeof raw === 'string') {
    if (raw in VOICE_PERSONAS) return raw as VoicePersonaId;
    if (raw === 'Kore') return 'ananya_female';
    if (raw === 'Charon') return 'rohan_male';
  }
  return 'rohan_male';
}

export interface StoryboardSceneFrame {
  sceneNumber: number;
  title: string;
  sceneType: 'hook' | 'setup' | 'construction' | 'derivation' | 'proof_summary' | '3d_view';
  diagramType: 'triangle' | 'circle' | 'axes_curve' | 'matrix_grid' | 'surface_3d' | 'venn_blocks' | 'formula_card';
  keyFormula: string;
  visualElements: string[];
  cameraNote: string;
  durationSec: number;
  narration: string;
}

export interface StoryboardPlan {
  topicTitle: string;
  hookPhrase: string;
  learningGoal: string;
  scenes: StoryboardSceneFrame[];
}

export type EstimateResolution = '360p' | '480p' | '720p' | '1080p' | '1440p' | '4k';
export type RenderFpsOption = 30 | 60;
export type RenderFpsPreference = 'auto' | RenderFpsOption;
export const EXPORT_FPS_OPTIONS: readonly RenderFpsOption[] = [30, 60];

export function normalizeRenderFps(raw: unknown): number | undefined {
  if (raw === undefined || raw === null || raw === '' || raw === 'auto') {
    return undefined;
  }
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number.parseInt(raw.trim(), 10) : Number.NaN;
  if (!Number.isFinite(n)) return undefined;
  if (n === 12 || n === 15 || n === 24 || n === 30 || n === 60) {
    return n;
  }
  return undefined;
}

export function normalizeExportFps(raw: unknown, fallback: RenderFpsOption = 30): RenderFpsOption {
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number.parseInt(raw.trim(), 10) : Number.NaN;
  if (n === 60) return 60;
  if (n === 30) return 30;
  return fallback;
}

export type DetectedComplexityTier = 'Light' | 'Moderate' | 'Complex' | 'Heavy 3D';

export interface SceneMetricsSummary {
  complexityTier: DetectedComplexityTier;
  estimatedObjects: number;
  estimatedLatexCount: number;
  playCount: number;
  waitCount: number;
  detectedDurationSec: number;
  is3d: boolean;
  hasUpdaters: boolean;
}

export interface RenderTimeEstimateInput {
  mode: 'text' | 'python';
  prompt?: string;
  pythonCode?: string;
  complexity?: 'Simple educational' | 'Detailed step-by-step';
  durationSec?: number;
  resolution: EstimateResolution;
  fps?: number;
  fastPreview?: boolean;
  includeBrandingOutro?: boolean;
  includeHookIntro?: boolean;
  voiceoverEnabled?: boolean;
  voiceoverSpeed?: number;
}

export interface RenderTimeEstimateResult {
  minSec: number;
  maxSec: number;
  midpointSec: number;
  formattedRange: string;
  midpointLabel: string;
  metrics: SceneMetricsSummary;
  effectiveVideoDurationSec: number;
  factors: string[];
}

const MOBJECT_CTOR_RE =
  /\b(?:Circle|Square|Rectangle|RoundedRectangle|Triangle|Polygon|RegularPolygon|Line|DashedLine|Arrow|DoubleArrow|Vector|Dot|SmallDot|Arc|Sector|Annulus|Angle|RightAngle|Elbow|Brace|BraceBetweenPoints|Text|MarkupText|Paragraph|MathTex|Tex|DecimalNumber|Integer|Axes|NumberPlane|ComplexPlane|NumberLine|ThreeDAxes|Surface|ParametricSurface|Sphere|Cube|Cylinder|Cone|Prism|Torus|Table|BarChart|Matrix|VGroup|Group|SurroundingRectangle|BackgroundRectangle)\s*\(/g;
const LATEX_CTOR_RE = /\b(?:MathTex|Tex|DecimalNumber|Integer|Matrix)\s*\(/g;
const SCENE_3D_RE =
  /\b(?:ThreeDScene|ThreeDAxes|Surface|ParametricSurface|Sphere|Cube|Cylinder|Cone|Prism|Torus|set_camera_orientation|begin_ambient_camera_rotation)\b/;
const UPDATER_RE = /\b(?:ValueTracker|always_redraw|add_updater|UpdateFromAlphaFunc|UpdateFromFunc)\b/;

export function formatEstimateDuration(totalSec: number): string {
  const s = Math.max(1, Math.round(totalSec));
  if (s < 60) return `${s}s`;
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  if (rem === 0) return `${mins}m`;
  return `${mins}m ${rem}s`;
}

export function detectSceneMetrics(input: {
  mode: 'text' | 'python';
  prompt?: string;
  pythonCode?: string;
  complexity?: 'Simple educational' | 'Detailed step-by-step';
  durationSec?: number;
  includeHookIntro?: boolean;
}): SceneMetricsSummary {
  if (input.mode === 'python' && typeof input.pythonCode === 'string' && input.pythonCode.trim()) {
    const code = input.pythonCode;
    const playMatches = code.match(/\bself\s*\.\s*play\s*\(/g) || [];
    const waitMatches = code.match(/\bself\s*\.\s*wait\s*\(([^)]*)\)/g) || [];
    const runTimeMatches = [...code.matchAll(/\brun_time\s*=\s*([0-9]+(?:\.[0-9]+)?)/g)];

    let explicitWaitSec = 0;
    for (const w of waitMatches) {
      const m = w.match(/\(([^,)]+)/);
      const val = m ? Number.parseFloat(m[1]) : Number.NaN;
      explicitWaitSec += Number.isFinite(val) && val > 0 ? Math.min(20, val) : 1.0;
    }

    let explicitRunTimeSec = 0;
    for (const rt of runTimeMatches) {
      const val = Number.parseFloat(rt[1]);
      if (Number.isFinite(val) && val > 0) explicitRunTimeSec += Math.min(20, val);
    }
    const implicitPlays = Math.max(0, playMatches.length - runTimeMatches.length);
    const estimatedPlaySec = explicitRunTimeSec + implicitPlays * 1.4;
    const detectedDurationSec = Math.max(
      6,
      Math.round(estimatedPlaySec + explicitWaitSec || Math.max(10, (playMatches.length || 4) * 1.6))
    );

    const rawMobjects = (code.match(MOBJECT_CTOR_RE) || []).length;
    const latexCount = (code.match(LATEX_CTOR_RE) || []).length;
    const loopMatches = [...code.matchAll(/\bfor\s+\w+\s+in\s+range\s*\(\s*([0-9]+)\s*\)/g)];
    let loopBonus = 0;
    for (const lm of loopMatches) {
      const n = Number.parseInt(lm[1], 10);
      if (Number.isFinite(n) && n > 1) loopBonus += Math.min(24, n);
    }
    const estimatedObjects = Math.max(rawMobjects + loopBonus, Math.max(3, playMatches.length * 2));
    const is3d = SCENE_3D_RE.test(code);
    const hasUpdaters = UPDATER_RE.test(code);

    let complexityTier: DetectedComplexityTier = 'Light';
    if (is3d) {
      complexityTier = 'Heavy 3D';
    } else if (estimatedObjects >= 26 || playMatches.length >= 16 || hasUpdaters || latexCount >= 8) {
      complexityTier = 'Complex';
    } else if (estimatedObjects >= 12 || playMatches.length >= 7 || latexCount >= 3) {
      complexityTier = 'Moderate';
    }

    return {
      complexityTier,
      estimatedObjects,
      estimatedLatexCount: latexCount,
      playCount: playMatches.length,
      waitCount: waitMatches.length,
      detectedDurationSec,
      is3d,
      hasUpdaters,
    };
  }

  const promptText = (input.prompt || '').trim();
  const baseDur = Math.max(15, Math.min(600, Math.round(input.durationSec ?? 30)));
  const isDetailed = input.complexity === 'Detailed step-by-step';
  const is3d =
    /\b(?:3d|three[- ]?d|sphere|cone|cylinder|cube|prism|torus|surface|pyramid|polyhedr|revolve|solid of revolution)\b/i.test(
      promptText
    );
  const hasUpdaters =
    /\b(?:slider|dynamic|tangent|secant|moving|locus|trace|oscillat|wave|pendulum|derivative|limit|riemann)\b/i.test(
      promptText
    );
  const mathDensity = (
    promptText.match(
      /\b(?:prove|theorem|derive|formula|equation|fraction|integral|matrix|probability|trigonometr|quadratic|circle|triangle|angle|graph|plot|ratio|root|exponent)\b/gi
    ) || []
  ).length;
  const promptWordBoost = Math.min(10, Math.floor(promptText.split(/\s+/).filter(Boolean).length / 8));
  const playCount = Math.max(4, Math.round((baseDur / (isDetailed ? 3.2 : 4.2)) + (input.includeHookIntro ? 2 : 0)));
  const estimatedLatexCount = Math.max(
    isDetailed ? 4 : 2,
    Math.round((baseDur / 14) + mathDensity * 1.3 + (isDetailed ? 2 : 0))
  );
  const estimatedObjects = Math.max(
    isDetailed ? 14 : 8,
    Math.round((baseDur / 2.6) + (isDetailed ? 8 : 2) + mathDensity * 2 + promptWordBoost + (is3d ? 6 : 0))
  );

  let complexityTier: DetectedComplexityTier = 'Light';
  if (is3d) {
    complexityTier = 'Heavy 3D';
  } else if (isDetailed || estimatedObjects >= 24 || hasUpdaters || baseDur >= 90) {
    complexityTier = 'Complex';
  } else if (estimatedObjects >= 13 || baseDur >= 40 || mathDensity >= 2) {
    complexityTier = 'Moderate';
  }

  return {
    complexityTier,
    estimatedObjects,
    estimatedLatexCount,
    playCount,
    waitCount: Math.max(2, Math.round(playCount * 0.45)),
    detectedDurationSec: baseDur,
    is3d,
    hasUpdaters,
  };
}

export function estimateRenderTime(input: RenderTimeEstimateInput): RenderTimeEstimateResult {
  const metrics = detectSceneMetrics({
    mode: input.mode,
    prompt: input.prompt,
    pythonCode: input.pythonCode,
    complexity: input.complexity,
    durationSec: input.durationSec,
    includeHookIntro: input.includeHookIntro,
  });

  const fastActive =
    Boolean(input.fastPreview) && (input.resolution === '360p' || input.resolution === '480p');

  const resMultipliers: Record<EstimateResolution, { factor: number; baseFps: number; resLabel: string }> = {
    '360p': { factor: 0.55, baseFps: 15, resLabel: '360p' },
    '480p': { factor: 1.0, baseFps: 24, resLabel: '480p' },
    '720p': { factor: 1.85, baseFps: 30, resLabel: '720p' },
    '1080p': { factor: 3.35, baseFps: 30, resLabel: '1080p' },
    '1440p': { factor: 5.75, baseFps: 30, resLabel: '1440p' },
    '4k': { factor: 9.5, baseFps: 30, resLabel: '4K' },
  };
  const baseSpec = resMultipliers[input.resolution] || resMultipliers['480p'];
  const requestedFps = normalizeRenderFps(input.fps);
  const effectiveFps = requestedFps ?? baseSpec.baseFps;
  const fpsRatio = effectiveFps / baseSpec.baseFps;
  const resSpec = {
    factor: baseSpec.factor * (fpsRatio === 1 ? 1 : 0.35 + 0.65 * fpsRatio),
    label: `${baseSpec.resLabel} @ ${effectiveFps}fps`,
  };

  const complexityCostFactor: Record<DetectedComplexityTier, number> = {
    Light: 0.62,
    Moderate: 0.88,
    Complex: 1.25,
    'Heavy 3D': 2.1,
  };

  // Visual duration can expand slightly if slow voiceover (<1.0x) stretches narration pacing
  const normVoSpeed = normalizeVoiceSpeed(input.voiceoverSpeed);
  const voiceStretchFactor =
    input.voiceoverEnabled && normVoSpeed < 1.0
      ? Math.min(1.35, 1.0 / Math.max(0.65, normVoSpeed))
      : 1.0;

  const baseVideoDur =
    input.mode === 'text'
      ? Math.max(15, Math.min(600, Math.round(input.durationSec ?? 30)))
      : metrics.detectedDurationSec;

  const effectiveVideoDurationSec = Math.max(
    4,
    Math.round(baseVideoDur * voiceStretchFactor * (fastActive ? 0.55 : 1.0))
  );

  const startupOverheadSec = input.mode === 'text' ? 10 : 4;
  const latexOverheadSec = metrics.estimatedLatexCount * 0.45;
  const objectOverheadSec = metrics.estimatedObjects * 0.18 * (resSpec.factor * 0.6 + 0.4);
  const frameRenderSec =
    effectiveVideoDurationSec *
    resSpec.factor *
    complexityCostFactor[metrics.complexityTier] *
    (metrics.hasUpdaters ? 1.25 : 1.0);

  const outroSec = !fastActive && input.includeBrandingOutro !== false ? 3.5 * Math.min(2.8, Math.sqrt(resSpec.factor)) : 0;
  const voiceoverSec = input.voiceoverEnabled
    ? Math.min(18, 3.5 + effectiveVideoDurationSec * 0.08)
    : 0;
  const muxingOverheadSec = 2.5 + effectiveVideoDurationSec * 0.03 * Math.sqrt(resSpec.factor);

  const rawMid =
    startupOverheadSec +
    latexOverheadSec +
    objectOverheadSec +
    frameRenderSec +
    outroSec +
    voiceoverSec +
    muxingOverheadSec;

  const midpointSec = Math.max(8, Math.round(rawMid));
  const minSec = Math.max(6, Math.round(midpointSec * 0.8));
  const maxSec = Math.max(minSec + 4, Math.round(midpointSec * 1.25));

  const factors: string[] = [
    resSpec.label,
    `${metrics.complexityTier} scene (~${metrics.estimatedObjects} objects)`,
  ];
  if (metrics.estimatedLatexCount > 0) {
    factors.push(`${metrics.estimatedLatexCount} LaTeX expr`);
  }
  if (fastActive) {
    factors.push('Fast Preview (0.5x timings)');
  }
  if (input.voiceoverEnabled) {
    factors.push(`Voiceover (${formatVoiceSpeed(normVoSpeed)})`);
  }
  if (metrics.is3d) {
    factors.push('3D geometry');
  } else if (metrics.hasUpdaters) {
    factors.push('Dynamic updaters');
  }

  return {
    minSec,
    maxSec,
    midpointSec,
    formattedRange: `~${formatEstimateDuration(minSec)} – ${formatEstimateDuration(maxSec)}`,
    midpointLabel: `~${formatEstimateDuration(midpointSec)}`,
    metrics,
    effectiveVideoDurationSec,
    factors,
  };
}

export function clampScaleFactor(raw: unknown, fallback = 1.0): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.max(0.7, Math.min(1.5, Number(n.toFixed(3))));
}

export function resolveFrameScale(textScale?: number, objectScale?: number): number {
  const ts = clampScaleFactor(textScale, 1.0);
  const os = clampScaleFactor(objectScale, 1.0);
  if (Math.abs(ts - os) <= 0.01) return os;
  if (Math.abs(os - 1.0) > 0.01 && Math.abs(ts - 1.0) <= 0.01) return os;
  if (Math.abs(ts - 1.0) > 0.01 && Math.abs(os - 1.0) <= 0.01) return ts;
  return Math.max(0.7, Math.min(1.5, Number(Math.sqrt(ts * os).toFixed(3))));
}

export function computeScaledFrameSize(
  orientation: '16:9' | '9:16',
  textScale?: number,
  objectScale?: number
): { frameScale: number; frameWidth: number; frameHeight: number } {
  const frameScale = resolveFrameScale(textScale, objectScale);
  const baseWidth = orientation === '9:16' ? 8.0 : 14.222222222222221;
  const baseHeight = orientation === '9:16' ? 14.222222222222221 : 8.0;
  return {
    frameScale,
    frameWidth: Number((baseWidth / frameScale).toFixed(6)),
    frameHeight: Number((baseHeight / frameScale).toFixed(6)),
  };
}

// ==============================================================================
// Render Reliability Configuration, Quality Presets, Chapters & Render Doctor
// ==============================================================================

export type RenderQualityPreset = 'quick' | 'preview' | 'final';

export interface RenderQualityPresetSpec {
  id: RenderQualityPreset;
  label: string;
  shortLabel: string;
  description: string;
  resolution: EstimateResolution;
  fps: number;
  fastPreview: boolean;
  voiceoverDefault: boolean;
  defaultSecPerVideoSec: number;
}

export const DEFAULT_RENDER_TIMEOUT_SEC = 648;
export const DEFAULT_MAX_PARALLEL_RENDERS = 2;
export const DEFAULT_STALL_SECONDS = 120;
export const DEFAULT_CHAPTER_TARGET_SECONDS = 110;
export const DEFAULT_QUALITY: RenderQualityPreset = 'quick';
export const DEFAULT_MATH_FONT_PREFERENCE = '';

export const RENDER_QUALITY_PRESETS: Record<RenderQualityPreset, RenderQualityPresetSpec> = {
  quick: {
    id: 'quick',
    label: 'Quick check',
    shortLabel: 'Quick check (6–12 fps)',
    description: 'Fast low-resolution check without waiting for voice synthesis. Ideal before final export.',
    resolution: '360p',
    fps: 12,
    fastPreview: true,
    voiceoverDefault: false,
    defaultSecPerVideoSec: 0.25,
  },
  preview: {
    id: 'preview',
    label: 'Preview',
    shortLabel: 'Preview (480p · 12 fps)',
    description: 'Balanced 480p @ 12 fps draft with voice narration enabled for pacing verification.',
    resolution: '480p',
    fps: 12,
    fastPreview: false,
    voiceoverDefault: true,
    defaultSecPerVideoSec: 0.55,
  },
  final: {
    id: 'final',
    label: 'Final',
    shortLabel: 'Final (1080p · 24 fps)',
    description: 'Full crisp 1080p @ 24 fps lesson export with synchronized voice narration.',
    resolution: '1080p',
    fps: 24,
    fastPreview: false,
    voiceoverDefault: true,
    defaultSecPerVideoSec: 1.4,
  },
};

export function normalizeRenderQuality(raw: unknown): RenderQualityPreset {
  if (raw === 'quick' || raw === 'preview' || raw === 'final') return raw;
  return DEFAULT_QUALITY;
}

export interface ChapterSpec {
  id: string;
  title: string;
  blocks: string[];
  est_video_seconds: number;
  est_render_seconds: number;
}
export type ChapterMetadata = ChapterSpec;

export interface RenderReliabilityConfig {
  RENDER_TIMEOUT_SEC: number;
  MAX_PARALLEL_RENDERS: number;
  STALL_SECONDS: number;
  CHAPTER_TARGET_SECONDS: number;
  DEFAULT_QUALITY: RenderQualityPreset;
  MATH_FONT_PREFERENCE: string;
}

export function normalizeRenderReliabilityConfig(
  raw?: Partial<RenderReliabilityConfig> | null
): RenderReliabilityConfig {
  const num = (v: unknown, def: number, min: number, max: number) => {
    const parsed = typeof v === 'number' ? v : typeof v === 'string' ? Number.parseFloat(v) : Number.NaN;
    if (!Number.isFinite(parsed)) return def;
    return Math.round(Math.min(max, Math.max(min, parsed)));
  };
  const fontPref =
    typeof raw?.MATH_FONT_PREFERENCE === 'string'
      ? raw.MATH_FONT_PREFERENCE.trim().slice(0, 80)
      : DEFAULT_MATH_FONT_PREFERENCE;
  return {
    RENDER_TIMEOUT_SEC: num(raw?.RENDER_TIMEOUT_SEC, DEFAULT_RENDER_TIMEOUT_SEC, 60, 3600),
    MAX_PARALLEL_RENDERS: num(raw?.MAX_PARALLEL_RENDERS, DEFAULT_MAX_PARALLEL_RENDERS, 1, 6),
    STALL_SECONDS: num(raw?.STALL_SECONDS, DEFAULT_STALL_SECONDS, 30, 600),
    CHAPTER_TARGET_SECONDS: num(raw?.CHAPTER_TARGET_SECONDS, DEFAULT_CHAPTER_TARGET_SECONDS, 30, 300),
    DEFAULT_QUALITY: normalizeRenderQuality(raw?.DEFAULT_QUALITY),
    MATH_FONT_PREFERENCE: fontPref,
  };
}

export interface RenderDoctorCheckItem {
  id: string;
  label: string;
  status: 'green' | 'amber' | 'red';
  value: string;
  fixHint?: string;
}

export interface RenderDoctorReport {
  checkedAt: number;
  mode: 'local' | 'remote';
  manimVersion: string | null;
  pythonVersion: string | null;
  ffmpegPresent: boolean;
  latexPresent: boolean;
  installedFonts: string[];
  chosenMathFont: string;
  preferredFontMissing: boolean;
  benchmark: {
    text100Sec: number;
    anim12Fps1Sec: number;
    secondsPerVideoSecond: {
      quick: number;
      preview: number;
      final: number;
    };
  };
  renderTimeoutSec: number;
  maxParallelRenders: number;
  voiceServiceStatus: {
    configuredEngine: string;
    available: boolean;
    detail: string;
  };
  checks: RenderDoctorCheckItem[];
}

export interface RenderEstimateAssessment {
  estVideoSeconds: number;
  estRenderSeconds: number;
  secondsPerVideoSecond: number;
  timeoutLimitSec: number;
  ratioOfLimit: number;
  autoChapterMode: boolean;
  reason: string;
}

export function estimateLessonRenderDuration(input: {
  estVideoSeconds: number;
  quality: RenderQualityPreset;
  secondsPerVideoSecondOverride?: number | null;
  renderTimeoutSec?: number;
  hasChapters?: boolean;
}): RenderEstimateAssessment {
  const preset = RENDER_QUALITY_PRESETS[normalizeRenderQuality(input.quality)];
  const estVideoSeconds = Math.max(1, Math.round(input.estVideoSeconds || 0));
  const secPerSec =
    typeof input.secondsPerVideoSecondOverride === 'number' &&
    Number.isFinite(input.secondsPerVideoSecondOverride) &&
    input.secondsPerVideoSecondOverride > 0
      ? input.secondsPerVideoSecondOverride
      : preset.defaultSecPerVideoSec;
  const estRenderSeconds = Math.max(2, Math.round(estVideoSeconds * secPerSec));
  const timeoutLimitSec = Math.max(60, Math.round(input.renderTimeoutSec ?? DEFAULT_RENDER_TIMEOUT_SEC));
  const ratioOfLimit = Number((estRenderSeconds / timeoutLimitSec).toFixed(3));
  const autoChapterMode = ratioOfLimit >= 0.7;
  const reason = autoChapterMode
    ? 'This lesson is long. Rendering in chapters.'
    : `Estimated render (${formatEstimateDuration(estRenderSeconds)}) fits comfortably within the ${formatEstimateDuration(timeoutLimitSec)} job limit.`;
  return {
    estVideoSeconds,
    estRenderSeconds,
    secondsPerVideoSecond: Number(secPerSec.toFixed(3)),
    timeoutLimitSec,
    ratioOfLimit,
    autoChapterMode,
    reason,
  };
}

// ==============================================================================
// Watermark & TTS Number Mode Settings (Update v6)
// ==============================================================================

export {
  type TtsNumberMode,
  DEFAULT_TTS_NUMBER_MODE,
  normalizeTtsNumberMode,
} from './teachingRules.ts';

export const WATERMARK_DEFAULT_TEXT = "@math's stuff by Prem sir";

export type WatermarkSize = 'small' | 'medium';
export type WatermarkCorner = 'bottom_right' | 'top_left' | 'top_right' | 'bottom_left';

export interface WatermarkSettings {
  enabled: boolean;
  text: string;
  size: WatermarkSize;
  opacity: number;
  floating: boolean;
  startCorner: WatermarkCorner;
  phaseSec?: number;
}

export const DEFAULT_WATERMARK_SETTINGS: WatermarkSettings = {
  enabled: true,
  text: WATERMARK_DEFAULT_TEXT,
  size: 'small',
  opacity: 0.55,
  floating: true,
  startCorner: 'bottom_right',
  phaseSec: 0,
};

export function normalizeWatermarkSettings(
  raw?: Partial<WatermarkSettings> | null
): WatermarkSettings {
  const enabled = raw?.enabled !== false;
  const text =
    typeof raw?.text === 'string'
      ? raw.text.trim().slice(0, 80)
      : WATERMARK_DEFAULT_TEXT;
  const size: WatermarkSize = raw?.size === 'medium' ? 'medium' : 'small';
  const parsedOpacity = Number(raw?.opacity);
  const opacity = Number.isFinite(parsedOpacity)
    ? Math.max(0.3, Math.min(0.8, Number(parsedOpacity.toFixed(2))))
    : DEFAULT_WATERMARK_SETTINGS.opacity;
  const floating = raw?.floating !== false;
  const validCorners = new Set<WatermarkCorner>([
    'bottom_right',
    'top_left',
    'top_right',
    'bottom_left',
  ]);
  const startCorner: WatermarkCorner =
    raw?.startCorner && validCorners.has(raw.startCorner)
      ? raw.startCorner
      : 'bottom_right';
  const parsedPhase = Number(raw?.phaseSec);
  const phaseSec =
    Number.isFinite(parsedPhase) && parsedPhase >= 0
      ? Number(parsedPhase.toFixed(3))
      : 0;

  return {
    enabled,
    text,
    size,
    opacity,
    floating,
    startCorner,
    phaseSec,
  };
}

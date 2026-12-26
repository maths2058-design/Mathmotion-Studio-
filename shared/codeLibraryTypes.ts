import type {
  PdfPaletteId,
  TtsNumberMode,
  VoiceEngineId,
  WatermarkSettings,
} from './studioOptions.ts';
import type { TimelineTimingJson } from './editorTypes.ts';

export type CodeVersionLabel = 'auto' | 'render' | 'manual' | 'ai-edit' | 'restore';
export type CodeSourceType = 'pasted' | 'ai-generated' | 'uploaded-file' | 'from-render';
export type CodeLanguageType = 'Nepali' | 'English' | 'Both';
export type CodeRenderStatus = 'never' | 'success' | 'failed';
export type LibrarySortOption = 'recent' | 'name' | 'mostRendered';
export type ImportConflictAction = 'keep-both' | 'replace' | 'skip';

export const CODE_LIBRARY_MAX_BYTES = 500 * 1024; // 500 KB
export const CODE_LIBRARY_MAX_TAGS = 20;
export const CODE_LIBRARY_MAX_AUTO_VERSIONS = 50;
export const CODE_LIBRARY_TRASH_RETENTION_DAYS = 30;
export const CODE_LIBRARY_MAX_BACKUPS = 7;

export interface CodeLibraryVoiceSettings {
  voiceoverEnabled?: boolean;
  voiceoverLanguage?: 'English' | 'Nepali';
  voiceoverVoice?: string;
  voiceoverSpeed?: number;
  ttsNumberMode?: TtsNumberMode;
  voiceEngine?: VoiceEngineId;
  voiceStudioUrl?: string;
  voiceStudioModel?: string;
  voiceStudioVoice?: string;
  preciseSync?: boolean;
  includeBrandingOutro?: boolean;
  colorPalette?: PdfPaletteId;
  watermark?: WatermarkSettings;
  prompt?: string;
}

export interface VersionRenderResult {
  status: 'success' | 'failed';
  videoUrl?: string;
  filename?: string;
  error?: string;
  timingUrl?: string;
  timingData?: TimelineTimingJson;
}

export interface VersionMeta {
  versionId: string;
  itemId: string;
  versionNumber: number;
  createdAt: string;
  label: CodeVersionLabel;
  note?: string;
  checksum: string;
  codeLength: number;
  hasNarration?: boolean;
  renderResult?: VersionRenderResult;
}

export interface CodeVersion extends VersionMeta {
  code: string;
  narrationScript?: string;
  voiceSettings?: CodeLibraryVoiceSettings;
}

export interface CodeItem {
  id: string;
  name: string;
  slug: string;
  series: string;
  partNo: number | null;
  partOf: number | null;
  classLevel: string;
  subject: string;
  topic: string;
  chapter: string;
  tags: string[];
  notes: string;
  sceneClassName: string;
  orientation: '16:9' | '9:16';
  language: CodeLanguageType;
  isTemplate: boolean;
  parentItemId?: string | null;
  migratedFromProjectId?: string | null;
  createdAt: string;
  updatedAt: string;
  lastRenderedAt: string | null;
  renderCount: number;
  currentVersionId: string;
  versions: VersionMeta[];
  starred: boolean;
  archived: boolean;
  deletedAt: string | null;
  source: CodeSourceType;
  thumbnailUrl: string | null;
  lastVideoUrl: string | null;
  durationSec: number | null;
  checksum: string;
  lastRenderStatus: CodeRenderStatus;
  lastRenderError: string | null;
  voiceSettings?: CodeLibraryVoiceSettings;
}

export interface CodeLibraryCacheEntry {
  id: string;
  name: string;
  series: string;
  partNo: number | null;
  partOf: number | null;
  classLevel: string;
  topic: string;
  updatedAt: string;
  starred: boolean;
  archived: boolean;
  isTemplate: boolean;
  lastRenderStatus: CodeRenderStatus;
  currentVersionNumber: number;
}

export interface SecretScanMatch {
  kind: string;
  preview: string;
  line: number;
}

export interface SecretScanResult {
  hasSecrets: boolean;
  matches: SecretScanMatch[];
  maskedText: string;
}

const SECRET_PATTERNS: Array<{ kind: string; regex: RegExp; keepPrefixLen: number }> = [
  { kind: 'Google/Gemini API key', regex: /\bAIza[0-9A-Za-z_-]{16,}\b/g, keepPrefixLen: 6 },
  { kind: 'OpenAI/Secret sk- key', regex: /\bsk-[0-9A-Za-z_-]{12,}\b/g, keepPrefixLen: 5 },
  { kind: 'GitHub token', regex: /\b(?:ghp|gho|ghu|ghs)_[0-9A-Za-z]{16,}\b/g, keepPrefixLen: 6 },
  { kind: 'Bearer token', regex: /\bBearer\s+[A-Za-z0-9._\-=/+]{12,}/gi, keepPrefixLen: 7 },
  {
    kind: 'Hardcoded API key/secret assignment',
    regex: /\b(?:api_?key|gemini_?api_?key|openai_?api_?key|arena_?api_?key|auth_?token|secret_?key|access_?token)\s*[:=]\s*(['"])[^'"\n]{8,}\1/gi,
    keepPrefixLen: 0,
  },
];

function previewMasked(token: string, prefixLen: number): string {
  if (prefixLen > 0 && token.length > prefixLen + 3) {
    return `${token.slice(0, prefixLen)}…`;
  }
  const eqIdx = token.search(/[:=]/);
  if (eqIdx > 0) {
    return `${token.slice(0, eqIdx + 1)} [REDACTED]`;
  }
  return '[REDACTED]';
}

export function scanCodeForSecrets(input: string): SecretScanResult {
  const raw = String(input || '');
  if (!raw) {
    return { hasSecrets: false, matches: [], maskedText: raw };
  }
  const matches: SecretScanMatch[] = [];
  let maskedText = raw;

  for (const pat of SECRET_PATTERNS) {
    const re = new RegExp(pat.regex.source, pat.regex.flags);
    let m: RegExpExecArray | null;
    while ((m = re.exec(raw)) !== null) {
      const before = raw.slice(0, m.index);
      const line = before.split('\n').length;
      matches.push({
        kind: pat.kind,
        preview: previewMasked(m[0], pat.keepPrefixLen),
        line,
      });
    }
    const replaceRe = new RegExp(pat.regex.source, pat.regex.flags);
    if (pat.kind === 'Hardcoded API key/secret assignment') {
      maskedText = maskedText.replace(replaceRe, (full) => {
        const keyPart = full.split(/[:=]/)[0]?.trim() || 'api_key';
        return `${keyPart} = "[REDACTED_KEY]"`;
      });
    } else if (pat.kind === 'Bearer token') {
      maskedText = maskedText.replace(replaceRe, 'Bearer [REDACTED_KEY]');
    } else {
      maskedText = maskedText.replace(replaceRe, '[REDACTED_KEY]');
    }
  }

  return {
    hasSecrets: matches.length > 0,
    matches,
    maskedText,
  };
}

export function maskSecretsInText(input: string): string {
  return scanCodeForSecrets(input).maskedText;
}

/** Strict allowlist for slugs: letters, digits, hyphens, underscores. */
export function sanitizeLibrarySlug(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[._-]+|[._-]+$/g, '')
    .slice(0, 72);
  return cleaned || 'untitled-lesson';
}

/**
 * Validate/clean user-facing filename using only letters, digits, spaces, '.', '_', '-'.
 * Strips any path characters (/ \ : ? * " < > | control chars) cleanly.
 */
export function sanitizeLibraryFilenamePart(raw: string, maxLen = 80): string {
  const cleaned = String(raw || '')
    .replace(/[/\\:*?"<>|\x00-\x1f]/g, ' ')
    .replace(/[^a-zA-Z0-9 ._-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '')
    .slice(0, maxLen)
    .trim();
  return cleaned || 'MathMotion_Lesson';
}

export function formatPartPrefix(partNo?: number | null): string {
  if (typeof partNo !== 'number' || !Number.isFinite(partNo) || partNo <= 0) return '';
  const n = Math.floor(partNo);
  return `Part_${n < 10 ? `0${n}` : String(n)}`;
}

export function buildLibraryPythonFilename(opts: {
  name: string;
  series?: string;
  partNo?: number | null;
}): string {
  const seriesPart = opts.series ? sanitizeLibraryFilenamePart(opts.series, 40).replace(/\s+/g, '_') : '';
  const partStr = formatPartPrefix(opts.partNo);
  const namePart = sanitizeLibraryFilenamePart(opts.name, 55).replace(/\s+/g, '_');
  const segments = [seriesPart, partStr, namePart].filter(Boolean);
  const joined = segments.join('_').replace(/_+/g, '_').slice(0, 100);
  return `${joined || 'MathMotion_Lesson'}.py`;
}

export function buildLibraryVideoDownloadName(opts: {
  name: string;
  series?: string;
  partNo?: number | null;
  resolution?: string;
  fps?: number;
}): string {
  const seriesPart = opts.series ? sanitizeLibraryFilenamePart(opts.series, 40).replace(/\s+/g, '_') : '';
  const partStr = formatPartPrefix(opts.partNo);
  const namePart = sanitizeLibraryFilenamePart(opts.name, 55).replace(/\s+/g, '_');
  const resPart = opts.resolution ? sanitizeLibraryFilenamePart(opts.resolution, 12).replace(/\s+/g, '') : '';
  const fpsPart = typeof opts.fps === 'number' && opts.fps >= 48 ? `${Math.round(opts.fps)}fps` : '';
  // Avoid repeating "Part_05" if the name already starts with "Part 5"
  const dedupedSegments: string[] = [];
  if (seriesPart) dedupedSegments.push(seriesPart);
  if (partStr && !new RegExp(`part[_\\s-]*0?${opts.partNo}\\b`, 'i').test(namePart)) {
    dedupedSegments.push(partStr);
  }
  if (namePart) dedupedSegments.push(namePart);
  if (resPart) dedupedSegments.push(resPart);
  if (fpsPart) dedupedSegments.push(fpsPart);
  const joined = dedupedSegments.join('_').replace(/_+/g, '_').slice(0, 110);
  return `${joined || 'MathMotion_Lesson'}.mp4`;
}

export function guessCodeTitleFromPython(code: string, fallback = 'Untitled Lesson'): string {
  const src = String(code || '');
  const titleComment = src.match(/^\s*#\s*(?:Title|Lesson|Topic|Name)\s*:\s*(.+)$/im);
  if (titleComment?.[1]) {
    const clean = titleComment[1].trim().slice(0, 80);
    if (clean.length >= 2) return clean;
  }
  const texTitle = src.match(/\b(?:Text|Title)\(\s*["']([^"'\n]{3,64})["']/);
  if (texTitle?.[1]) {
    const clean = texTitle[1].trim();
    if (clean.length >= 3 && !clean.startsWith('\\')) return clean;
  }
  const classMatch = src.match(/class\s+([A-Za-z_][A-Za-z0-9_]*)\s*\([^)]*Scene[^)]*\)\s*:/);
  if (classMatch?.[1]) {
    const spaced = classMatch[1].replace(/([a-z0-9])([A-Z])/g, '$1 $2').trim();
    return spaced || classMatch[1];
  }
  return fallback;
}

export function formatCodeItemSeriesBadge(item: Pick<CodeItem, 'series' | 'partNo' | 'partOf'>): string | null {
  const s = (item.series || '').trim();
  if (!s && item.partNo == null) return null;
  const partLabel =
    item.partNo != null
      ? item.partOf != null && item.partOf >= item.partNo
        ? `Part ${item.partNo} of ${item.partOf}`
        : `Part ${item.partNo}`
      : '';
  if (s && partLabel) return `${s} · ${partLabel}`;
  return s || partLabel || null;
}

export interface DiffLine {
  type: 'same' | 'add' | 'del';
  text: string;
  oldLine?: number;
  newLine?: number;
}

/** Clean LCS line diff for Python scripts (capped gracefully for huge files). */
export function computeLineDiff(oldCode: string, newCode: string): DiffLine[] {
  const a = String(oldCode || '').split(/\r?\n/);
  const b = String(newCode || '').split(/\r?\n/);
  const maxMatrixCells = 120_000;
  if (a.length * b.length > maxMatrixCells) {
    // Prefix/suffix trim fallback for very large files
    let pre = 0;
    while (pre < a.length && pre < b.length && a[pre] === b[pre]) pre++;
    let suf = 0;
    while (
      suf < a.length - pre &&
      suf < b.length - pre &&
      a[a.length - 1 - suf] === b[b.length - 1 - suf]
    ) {
      suf++;
    }
    const out: DiffLine[] = [];
    for (let i = 0; i < pre; i++) out.push({ type: 'same', text: a[i], oldLine: i + 1, newLine: i + 1 });
    for (let i = pre; i < a.length - suf; i++) out.push({ type: 'del', text: a[i], oldLine: i + 1 });
    for (let j = pre; j < b.length - suf; j++) out.push({ type: 'add', text: b[j], newLine: j + 1 });
    for (let k = 0; k < suf; k++) {
      const ai = a.length - suf + k;
      const bj = b.length - suf + k;
      out.push({ type: 'same', text: a[ai], oldLine: ai + 1, newLine: bj + 1 });
    }
    return out;
  }

  const m = a.length;
  const n = b.length;
  const dp: Uint32Array[] = Array.from({ length: m + 1 }, () => new Uint32Array(n + 1));
  for (let i = m - 1; i >= 0; i--) {
    const row = dp[i];
    const nextRow = dp[i + 1];
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) row[j] = nextRow[j + 1] + 1;
      else row[j] = nextRow[j] >= row[j + 1] ? nextRow[j] : row[j + 1];
    }
  }

  const res: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      res.push({ type: 'same', text: a[i], oldLine: i + 1, newLine: j + 1 });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      res.push({ type: 'del', text: a[i], oldLine: i + 1 });
      i++;
    } else {
      res.push({ type: 'add', text: b[j], newLine: j + 1 });
      j++;
    }
  }
  while (i < m) {
    res.push({ type: 'del', text: a[i], oldLine: i + 1 });
    i++;
  }
  while (j < n) {
    res.push({ type: 'add', text: b[j], newLine: j + 1 });
    j++;
  }
  return res;
}

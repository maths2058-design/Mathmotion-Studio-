import type {
  CodeItem,
  CodeLanguageType,
  CodeLibraryCacheEntry,
  CodeLibraryVoiceSettings,
  CodeSourceType,
  CodeVersion,
  CodeVersionLabel,
  ImportConflictAction,
  LibrarySortOption,
  SecretScanMatch,
} from '../../../shared/codeLibraryTypes';

const CACHE_STORAGE_KEY = 'mathmotion_code_library_cache_v1';
const CACHE_META_KEY = 'mathmotion_code_library_cache_meta_v1';

export class LibraryApiError extends Error {
  public readonly status: number;
  public readonly code?: string;
  public readonly matches?: SecretScanMatch[];

  constructor(message: string, status = 400, code?: string, matches?: SecretScanMatch[]) {
    super(message);
    this.name = 'LibraryApiError';
    this.status = status;
    this.code = code;
    this.matches = matches;
  }
}

export interface LibraryListResponse {
  items: CodeItem[];
  lastBackupAt?: string;
  persistence: {
    dataDir: string;
    isPersistentConfigured: boolean;
    warning: string | null;
  };
  facets: {
    series: string[];
    tags: string[];
    classes: string[];
    subjects: string[];
    activeCount: number;
    trashedCount: number;
    templatesCount: number;
    starredCount: number;
    archivedCount: number;
  };
}

export interface LibraryListFilters {
  query?: string;
  series?: string;
  classLevel?: string;
  subject?: string;
  tag?: string;
  starred?: boolean;
  archived?: boolean | 'all';
  failed?: boolean;
  templates?: boolean;
  trashed?: 'exclude' | 'only' | 'include';
  sort?: LibrarySortOption;
}

export interface ImportPreviewEntry {
  importKey: string;
  name: string;
  series: string;
  partNo: number | null;
  checksum: string;
  versionCount: number;
  status: 'new' | 'existing' | 'conflict';
  existingItemId?: string;
  existingItemName?: string;
  defaultAction: ImportConflictAction | 'add' | 'skip-same';
}

export interface ImportLibraryResponse {
  dryRun: boolean;
  summary: {
    newCount: number;
    existingCount: number;
    conflictCount: number;
    importedCount: number;
    replacedCount: number;
    skippedCount: number;
  };
  entries: ImportPreviewEntry[];
}

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new LibraryApiError(
      typeof data.error === 'string' ? data.error : `Request failed (${res.status})`,
      res.status,
      typeof data.code === 'string' ? data.code : undefined,
      Array.isArray(data.matches) ? (data.matches as SecretScanMatch[]) : undefined
    );
  }
  return data as T;
}

export function saveLightweightLibraryCache(items: CodeItem[]): void {
  try {
    const entries: CodeLibraryCacheEntry[] = items
      .filter((i) => !i.deletedAt)
      .slice(0, 300)
      .map((i) => {
        const curMeta = i.versions.find((v) => v.versionId === i.currentVersionId);
        return {
          id: i.id,
          name: i.name,
          series: i.series,
          partNo: i.partNo,
          partOf: i.partOf,
          classLevel: i.classLevel,
          topic: i.topic,
          updatedAt: i.updatedAt,
          starred: i.starred,
          archived: i.archived,
          isTemplate: i.isTemplate,
          lastRenderStatus: i.lastRenderStatus,
          currentVersionNumber: curMeta?.versionNumber || i.versions.length || 1,
        };
      });
    localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(entries));
    localStorage.setItem(CACHE_META_KEY, JSON.stringify({ savedAt: new Date().toISOString() }));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLightweightLibraryCache(): {
  entries: CodeLibraryCacheEntry[];
  savedAt: string | null;
} {
  try {
    const raw = localStorage.getItem(CACHE_STORAGE_KEY);
    const metaRaw = localStorage.getItem(CACHE_META_KEY);
    const parsed = raw ? (JSON.parse(raw) as CodeLibraryCacheEntry[]) : [];
    const meta = metaRaw ? (JSON.parse(metaRaw) as { savedAt?: string }) : {};
    return {
      entries: Array.isArray(parsed) ? parsed : [],
      savedAt: typeof meta?.savedAt === 'string' ? meta.savedAt : null,
    };
  } catch {
    return { entries: [], savedAt: null };
  }
}

export async function fetchLibraryList(
  filters: LibraryListFilters = {}
): Promise<LibraryListResponse> {
  const params = new URLSearchParams();
  if (filters.query?.trim()) params.set('query', filters.query.trim());
  if (filters.series) params.set('series', filters.series);
  if (filters.classLevel) params.set('class', filters.classLevel);
  if (filters.subject) params.set('subject', filters.subject);
  if (filters.tag) params.set('tag', filters.tag);
  if (filters.starred) params.set('starred', '1');
  if (filters.archived === 'all') params.set('archived', 'all');
  else if (filters.archived === true) params.set('archived', '1');
  if (filters.failed) params.set('failed', '1');
  if (filters.templates) params.set('templates', '1');
  if (filters.trashed) params.set('trashed', filters.trashed);
  if (filters.sort) params.set('sort', filters.sort);

  const qs = params.toString();
  const res = await fetch(`/api/library${qs ? `?${qs}` : ''}`);
  const data = await parseJsonOrThrow<LibraryListResponse>(res);
  if (
    !filters.query &&
    !filters.series &&
    !filters.classLevel &&
    !filters.subject &&
    !filters.tag &&
    !filters.starred &&
    !filters.failed &&
    !filters.templates &&
    filters.trashed !== 'only' &&
    !filters.archived
  ) {
    saveLightweightLibraryCache(data.items);
  }
  return data;
}

export async function createLibraryItem(body: {
  name: string;
  code: string;
  series?: string;
  partNo?: number | null;
  partOf?: number | null;
  classLevel?: string;
  subject?: string;
  topic?: string;
  chapter?: string;
  tags?: string[];
  notes?: string;
  sceneClassName?: string;
  orientation?: '16:9' | '9:16';
  language?: CodeLanguageType;
  isTemplate?: boolean;
  parentItemId?: string | null;
  source?: CodeSourceType;
  label?: CodeVersionLabel;
  note?: string;
  narrationScript?: string;
  voiceSettings?: CodeLibraryVoiceSettings;
  maskSecrets?: boolean;
}): Promise<{ item: CodeItem; version: CodeVersion }> {
  const res = await fetch('/api/library', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return parseJsonOrThrow<{ item: CodeItem; version: CodeVersion }>(res);
}

export async function fetchLibraryItem(
  itemId: string
): Promise<{ item: CodeItem; currentVersion: CodeVersion | null }> {
  const res = await fetch(`/api/library/${encodeURIComponent(itemId)}`);
  return parseJsonOrThrow<{ item: CodeItem; currentVersion: CodeVersion | null }>(res);
}

export async function updateLibraryItem(
  itemId: string,
  patch: {
    name?: string;
    series?: string;
    partNo?: number | null;
    partOf?: number | null;
    classLevel?: string;
    subject?: string;
    topic?: string;
    chapter?: string;
    tags?: string[];
    notes?: string;
    sceneClassName?: string;
    orientation?: '16:9' | '9:16';
    language?: CodeLanguageType;
    starred?: boolean;
    archived?: boolean;
    isTemplate?: boolean;
    voiceSettings?: CodeLibraryVoiceSettings;
    versionIdForNote?: string;
    versionNote?: string;
  }
): Promise<{ item: CodeItem }> {
  const res = await fetch(`/api/library/${encodeURIComponent(itemId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  return parseJsonOrThrow<{ item: CodeItem }>(res);
}

export async function addLibraryVersion(
  itemId: string,
  body: {
    code: string;
    label?: CodeVersionLabel;
    note?: string;
    narrationScript?: string;
    sceneClassName?: string;
    voiceSettings?: CodeLibraryVoiceSettings;
    maskSecrets?: boolean;
  }
): Promise<{ item: CodeItem; version: CodeVersion; deduplicated: boolean }> {
  const res = await fetch(`/api/library/${encodeURIComponent(itemId)}/versions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return parseJsonOrThrow<{ item: CodeItem; version: CodeVersion; deduplicated: boolean }>(res);
}

export async function fetchLibraryVersion(
  itemId: string,
  versionId: string
): Promise<{ version: CodeVersion }> {
  const res = await fetch(
    `/api/library/${encodeURIComponent(itemId)}/versions/${encodeURIComponent(versionId)}`
  );
  return parseJsonOrThrow<{ version: CodeVersion }>(res);
}

export async function restoreLibraryVersion(
  itemId: string,
  versionId: string,
  note?: string
): Promise<{ item: CodeItem; version: CodeVersion }> {
  const res = await fetch(
    `/api/library/${encodeURIComponent(itemId)}/restore/${encodeURIComponent(versionId)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(note ? { note } : {}),
    }
  );
  return parseJsonOrThrow<{ item: CodeItem; version: CodeVersion }>(res);
}

export async function duplicateLibraryItem(
  itemId: string,
  body: { newName?: string; newPartNo?: number | null; clearTemplate?: boolean } = {}
): Promise<{ item: CodeItem; version: CodeVersion }> {
  const res = await fetch(`/api/library/${encodeURIComponent(itemId)}/duplicate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return parseJsonOrThrow<{ item: CodeItem; version: CodeVersion }>(res);
}

export async function deleteLibraryItem(
  itemId: string,
  permanent = false
): Promise<{ deleted: boolean; permanent: boolean; item?: CodeItem }> {
  const res = await fetch(
    `/api/library/${encodeURIComponent(itemId)}${permanent ? '?permanent=1' : ''}`,
    { method: 'DELETE' }
  );
  return parseJsonOrThrow<{ deleted: boolean; permanent: boolean; item?: CodeItem }>(res);
}

export async function untrashLibraryItem(itemId: string): Promise<{ item: CodeItem }> {
  const res = await fetch(`/api/library/${encodeURIComponent(itemId)}/untrash`, {
    method: 'POST',
  });
  return parseJsonOrThrow<{ item: CodeItem }>(res);
}

export async function triggerLibraryBackup(): Promise<{
  ok: boolean;
  backedUpAt: string;
  totalBackups: number;
}> {
  const res = await fetch('/api/library/backup', { method: 'POST' });
  return parseJsonOrThrow<{ ok: boolean; backedUpAt: string; totalBackups: number }>(res);
}

export async function bulkUpdateLibraryItems(
  itemIds: string[],
  action: 'add-tag' | 'set-series' | 'archive' | 'unarchive',
  value?: string
): Promise<{ updatedCount: number }> {
  const res = await fetch('/api/library/bulk', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ itemIds, action, value }),
  });
  return parseJsonOrThrow<{ updatedCount: number }>(res);
}

export async function previewLibraryImport(payload: {
  zipBase64?: string;
  jsonData?: unknown;
  filename?: string;
}): Promise<ImportLibraryResponse> {
  const res = await fetch('/api/library/import?dryRun=1', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, dryRun: true }),
  });
  return parseJsonOrThrow<ImportLibraryResponse>(res);
}

export async function executeLibraryImport(payload: {
  zipBase64?: string;
  jsonData?: unknown;
  filename?: string;
  conflictResolutions?: Record<string, ImportConflictAction>;
}): Promise<ImportLibraryResponse> {
  const res = await fetch('/api/library/import', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, dryRun: false }),
  });
  return parseJsonOrThrow<ImportLibraryResponse>(res);
}

export function buildLibraryExportUrl(itemIds?: string[]): string {
  if (itemIds && itemIds.length > 0) {
    return `/api/library/export?ids=${encodeURIComponent(itemIds.join(','))}`;
  }
  return '/api/library/export';
}

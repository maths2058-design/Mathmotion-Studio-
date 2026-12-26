import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import {
  CODE_LIBRARY_BACKUP_DIR,
  CODE_LIBRARY_DIR,
  PROJECTS_FILE,
  ensureStorageDirectories,
  getDataDirPersistenceInfo,
} from './storagePaths.ts';
import type { RenderProjectRecord } from './projectStore.ts';
import {
  CODE_LIBRARY_MAX_AUTO_VERSIONS,
  CODE_LIBRARY_MAX_BACKUPS,
  CODE_LIBRARY_MAX_BYTES,
  CODE_LIBRARY_MAX_TAGS,
  CODE_LIBRARY_TRASH_RETENTION_DAYS,
  buildLibraryPythonFilename,
  guessCodeTitleFromPython,
  maskSecretsInText,
  sanitizeLibraryFilenamePart,
  sanitizeLibrarySlug,
  scanCodeForSecrets,
  type CodeItem,
  type CodeLanguageType,
  type CodeLibraryVoiceSettings,
  type CodeRenderStatus,
  type CodeSourceType,
  type CodeVersion,
  type CodeVersionLabel,
  type ImportConflictAction,
  type LibrarySortOption,
  type SecretScanMatch,
  type VersionMeta,
  type VersionRenderResult,
} from '../shared/codeLibraryTypes.ts';

export interface LibraryStorageDirs {
  libraryDir: string;
  backupDir: string;
  projectsFile: string;
}

export interface LibraryIndexFile {
  version: number;
  migratedProjectsAt?: string;
  lastBackupAt?: string;
  items: CodeItem[];
}

export class CodeSecretDetectedError extends Error {
  public readonly matches: SecretScanMatch[];
  public readonly maskedCode: string;

  constructor(matches: SecretScanMatch[], maskedCode: string) {
    const first = matches[0];
    super(
      `Blocked save: detected ${matches.length} secret/API key${matches.length === 1 ? '' : 's'} (${first ? `${first.kind} on line ${first.line}` : 'key'}). Keys must stay in Server Secrets only.`
    );
    this.name = 'CodeSecretDetectedError';
    this.matches = matches;
    this.maskedCode = maskedCode;
  }
}

export class LibraryValidationError extends Error {
  public readonly statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'LibraryValidationError';
    this.statusCode = statusCode;
  }
}

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{3,80}$/;
const DEFAULT_DIRS: LibraryStorageDirs = {
  libraryDir: CODE_LIBRARY_DIR,
  backupDir: CODE_LIBRARY_BACKUP_DIR,
  projectsFile: PROJECTS_FILE,
};

let atomicTmpSeq = 0;
const dirLocks = new Map<string, Promise<void>>();

function resolveDirs(override?: Partial<LibraryStorageDirs>): LibraryStorageDirs {
  return {
    libraryDir: path.resolve(override?.libraryDir || DEFAULT_DIRS.libraryDir),
    backupDir: path.resolve(override?.backupDir || DEFAULT_DIRS.backupDir),
    projectsFile: path.resolve(override?.projectsFile || DEFAULT_DIRS.projectsFile),
  };
}

async function withLibraryLock<T>(dirs: LibraryStorageDirs, fn: () => Promise<T>): Promise<T> {
  const key = dirs.libraryDir;
  const prev = dirLocks.get(key) || Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((res) => {
    release = res;
  });
  const chained = prev.catch(() => {}).then(() => gate);
  dirLocks.set(key, chained);
  await prev.catch(() => {});
  try {
    return await fn();
  } finally {
    release();
    if (dirLocks.get(key) === chained) {
      dirLocks.delete(key);
    }
  }
}

function assertSafeId(raw: string, label = 'id'): string {
  const clean = String(raw || '').trim();
  if (!SAFE_ID_RE.test(clean)) {
    throw new LibraryValidationError(`Invalid ${label}.`);
  }
  return clean;
}

function resolveInsideDir(baseDir: string, ...parts: string[]): string {
  const resolvedBase = path.resolve(baseDir);
  const target = path.resolve(resolvedBase, ...parts);
  if (target !== resolvedBase && !target.startsWith(resolvedBase + path.sep)) {
    throw new LibraryValidationError('Invalid storage path.');
  }
  return target;
}

function sha256Hex(text: string): string {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function getIndexPath(dirs: LibraryStorageDirs): string {
  return resolveInsideDir(dirs.libraryDir, 'index.json');
}

function getItemMetaPath(dirs: LibraryStorageDirs, itemId: string): string {
  const id = assertSafeId(itemId, 'item id');
  return resolveInsideDir(dirs.libraryDir, 'items', `${id}.json`);
}

function getVersionPath(dirs: LibraryStorageDirs, itemId: string, versionId: string): string {
  const id = assertSafeId(itemId, 'item id');
  const vid = assertSafeId(versionId, 'version id');
  return resolveInsideDir(dirs.libraryDir, 'versions', id, `${vid}.json`);
}

async function ensureLibraryDirs(dirs: LibraryStorageDirs): Promise<void> {
  if (dirs.libraryDir === DEFAULT_DIRS.libraryDir) {
    await ensureStorageDirectories();
  }
  await fs.mkdir(dirs.libraryDir, { recursive: true });
  await fs.mkdir(resolveInsideDir(dirs.libraryDir, 'items'), { recursive: true });
  await fs.mkdir(resolveInsideDir(dirs.libraryDir, 'versions'), { recursive: true });
  await fs.mkdir(dirs.backupDir, { recursive: true });
}

async function writeAtomicFile(targetPath: string, content: string): Promise<void> {
  await fs.mkdir(path.dirname(targetPath), { recursive: true });
  const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.${++atomicTmpSeq}.tmp`;
  try {
    await fs.writeFile(tmpPath, content, 'utf8');
    await fs.rename(tmpPath, targetPath);
  } catch (err) {
    await fs.rm(tmpPath, { force: true }).catch(() => {});
    throw err;
  }
}

async function cleanupOrphanTmpFiles(dir: string): Promise<void> {
  try {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const ent of entries) {
      if (ent.isFile() && ent.name.endsWith('.tmp')) {
        await fs.rm(path.join(dir, ent.name), { force: true }).catch(() => {});
      }
    }
  } catch {
    // ignore
  }
}

async function readIndexUnlocked(dirs: LibraryStorageDirs): Promise<LibraryIndexFile> {
  await ensureLibraryDirs(dirs);
  const idxPath = getIndexPath(dirs);
  try {
    const raw = await fs.readFile(idxPath, 'utf8');
    const parsed = JSON.parse(raw) as LibraryIndexFile;
    if (parsed && Array.isArray(parsed.items)) {
      return {
        version: Number(parsed.version) || 1,
        migratedProjectsAt: parsed.migratedProjectsAt,
        lastBackupAt: parsed.lastBackupAt,
        items: parsed.items,
      };
    }
  } catch {
    // Attempt recovery from individual item JSONs if index.json was missing or damaged
    const itemsDir = resolveInsideDir(dirs.libraryDir, 'items');
    try {
      const files = await fs.readdir(itemsDir);
      const recovered: CodeItem[] = [];
      for (const f of files) {
        if (!f.endsWith('.json')) continue;
        try {
          const itemRaw = await fs.readFile(path.join(itemsDir, f), 'utf8');
          const parsedItem = JSON.parse(itemRaw) as CodeItem;
          if (parsedItem?.id && parsedItem?.name) recovered.push(parsedItem);
        } catch {
          // skip corrupt individual file
        }
      }
      if (recovered.length > 0) {
        const rebuilt: LibraryIndexFile = { version: 1, items: recovered };
        await writeAtomicFile(idxPath, JSON.stringify(rebuilt, null, 2));
        return rebuilt;
      }
    } catch {
      // ignore
    }
  }
  await cleanupOrphanTmpFiles(dirs.libraryDir);
  return { version: 1, items: [] };
}

async function writeIndexUnlocked(dirs: LibraryStorageDirs, index: LibraryIndexFile): Promise<void> {
  await cleanupOrphanTmpFiles(dirs.libraryDir);
  await writeAtomicFile(getIndexPath(dirs), JSON.stringify(index, null, 2));
}

async function writeItemMetaUnlocked(dirs: LibraryStorageDirs, item: CodeItem): Promise<void> {
  await writeAtomicFile(getItemMetaPath(dirs, item.id), JSON.stringify(item, null, 2));
}

export function extractNarrationScriptStatically(code: string): string {
  const src = String(code || '');
  if (!src.trim()) return '';
  const chunks: string[] = [];
  const seen = new Set<string>();
  const pushChunk = (text: string) => {
    const clean = text.replace(/\s+/g, ' ').trim();
    if (clean.length > 1 && !seen.has(clean)) {
      seen.add(clean);
      chunks.push(clean);
    }
  };

  // 1) Extract `with self.voiceover("...")` or `with self.voiceover(text="...")`
  const voCallRe = /self\.(?:voiceover|narrate|add_voiceover)\s*\(\s*(?:text\s*=\s*)?(['"])((?:\\.|(?!\1)[\s\S])*?)\1/g;
  let m: RegExpExecArray | null;
  while ((m = voCallRe.exec(src)) !== null) {
    pushChunk(m[2].replace(/\\n/g, ' ').replace(/\\(['"])/g, '$1'));
  }

  // 2) Extract triple-quoted docstring/narration calls if present
  const tripleVoRe = /self\.(?:voiceover|narrate)\s*\(\s*(?:text\s*=\s*)?(?:"""([\s\S]*?)"""|'''([\s\S]*?)''')/g;
  while ((m = tripleVoRe.exec(src)) !== null) {
    pushChunk((m[1] || m[2] || '').trim());
  }

  // 3) Extract `# Narration:` or `# VO:` comments
  const commentRe = /^\s*#\s*(?:Narration|Voice\s*-?\s*over|VO|Spoken)\s*(?:\d+)?\s*:\s*(.+)$/gim;
  while ((m = commentRe.exec(src)) !== null) {
    pushChunk(m[1]);
  }

  return maskSecretsInText(chunks.join('\n'));
}

export function detectSceneClassNameStatically(code: string, fallback = 'MainScene'): string {
  const match = String(code || '').match(/class\s+([A-Za-z_][A-Za-z0-9_]*)\s*\([^)]*Scene[^)]*\)\s*:/);
  return match?.[1] || fallback;
}

export function detectCodeLanguageStatically(code: string, explicit?: CodeLanguageType): CodeLanguageType {
  if (explicit === 'Nepali' || explicit === 'English' || explicit === 'Both') return explicit;
  const hasDevanagari = /[\u0900-\u097F]/.test(code);
  const hasLatinWords = /[A-Za-z]{4,}/.test(code);
  if (hasDevanagari && hasLatinWords) return 'Nepali';
  if (hasDevanagari) return 'Nepali';
  return 'English';
}

function validateAndSanitizeCodeName(rawName: unknown): string {
  const s = String(rawName ?? '').trim();
  if (s.length < 1 || s.length > 120) {
    throw new LibraryValidationError('Name must be between 1 and 120 characters.');
  }
  if (/[/\\:\x00-\x1f]/.test(s) || s.includes('..')) {
    throw new LibraryValidationError('Name cannot contain path characters (/, \\, :, or ..).');
  }
  return s;
}

function sanitizeTagsList(tags: unknown): string[] {
  if (!Array.isArray(tags)) return [];
  if (tags.length > CODE_LIBRARY_MAX_TAGS) {
    throw new LibraryValidationError(`At most ${CODE_LIBRARY_MAX_TAGS} tags are allowed.`);
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of tags) {
    const clean = String(t || '')
      .trim()
      .replace(/[/\\:*?"<>|\x00-\x1f]/g, '')
      .slice(0, 40);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
  }
  return out;
}

function validateCodeSizeAndSecrets(
  code: string,
  extraFields: Array<string | undefined>,
  maskSecrets = false
): { cleanCode: string; cleanExtras: string[] } {
  const bytes = Buffer.byteLength(code, 'utf8');
  if (bytes > CODE_LIBRARY_MAX_BYTES) {
    throw new LibraryValidationError(
      `Code size (${Math.round(bytes / 1024)} KB) exceeds the 500 KB library limit.`
    );
  }
  const scanMain = scanCodeForSecrets(code);
  const scanExtras = extraFields.map((v) => scanCodeForSecrets(v || ''));
  const allMatches = [...scanMain.matches, ...scanExtras.flatMap((s) => s.matches)];
  if (allMatches.length > 0 && !maskSecrets) {
    throw new CodeSecretDetectedError(allMatches, scanMain.maskedText);
  }
  return {
    cleanCode: scanMain.maskedText,
    cleanExtras: scanExtras.map((s) => s.maskedText),
  };
}

function purgeExpiredTrashInIndex(
  index: LibraryIndexFile,
  nowMs = Date.now(),
  onRemovedIds?: (removedIds: string[]) => void
): boolean {
  const maxAgeMs = CODE_LIBRARY_TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000;
  const kept: CodeItem[] = [];
  const removed: string[] = [];
  for (const item of index.items) {
    if (item.deletedAt) {
      const delMs = Date.parse(item.deletedAt);
      if (Number.isFinite(delMs) && nowMs - delMs >= maxAgeMs) {
        removed.push(item.id);
        continue;
      }
    }
    kept.push(item);
  }
  if (removed.length > 0) {
    index.items = kept;
    onRemovedIds?.(removed);
    return true;
  }
  return false;
}

async function deleteItemFilesFromDisk(dirs: LibraryStorageDirs, itemId: string): Promise<void> {
  await fs.rm(getItemMetaPath(dirs, itemId), { force: true }).catch(() => {});
  const verDir = resolveInsideDir(dirs.libraryDir, 'versions', assertSafeId(itemId));
  await fs.rm(verDir, { recursive: true, force: true }).catch(() => {});
}

async function enforceAutoVersionCap(
  dirs: LibraryStorageDirs,
  item: CodeItem
): Promise<void> {
  const allAutoVersions = item.versions.filter((v) => v.label === 'auto');
  if (allAutoVersions.length <= CODE_LIBRARY_MAX_AUTO_VERSIONS) return;
  const excess = allAutoVersions.length - CODE_LIBRARY_MAX_AUTO_VERSIONS;
  const droppable = allAutoVersions
    .filter((v) => v.versionId !== item.currentVersionId)
    .sort(
      (a, b) =>
        (a.versionNumber || 0) - (b.versionNumber || 0) ||
        Date.parse(a.createdAt) - Date.parse(b.createdAt)
    );
  const toDrop = droppable.slice(0, excess);
  const dropSet = new Set(toDrop.map((v) => v.versionId));
  item.versions = item.versions.filter((v) => !dropSet.has(v.versionId));
  for (const vid of dropSet) {
    await fs.rm(getVersionPath(dirs, item.id, vid), { force: true }).catch(() => {});
  }
}

export async function purgeExpiredLibraryTrash(
  nowMs = Date.now(),
  storageOverride?: Partial<LibraryStorageDirs>
): Promise<{ purgedCount: number; purgedIds: string[] }> {
  const dirs = resolveDirs(storageOverride);
  return withLibraryLock(dirs, async () => {
    const index = await readIndexUnlocked(dirs);
    const removedIds: string[] = [];
    const changed = purgeExpiredTrashInIndex(index, nowMs, (ids) => removedIds.push(...ids));
    if (changed) {
      await writeIndexUnlocked(dirs, index);
      for (const id of removedIds) {
        await deleteItemFilesFromDisk(dirs, id);
      }
    }
    return { purgedCount: removedIds.length, purgedIds: removedIds };
  });
}

export async function migrateProjectsIntoLibraryOnce(
  storageOverride?: Partial<LibraryStorageDirs>
): Promise<{ importedCount: number; totalItems: number }> {
  const dirs = resolveDirs(storageOverride);
  return withLibraryLock(dirs, async () => {
    const index = await readIndexUnlocked(dirs);
    let projects: RenderProjectRecord[] = [];
    try {
      const raw = await fs.readFile(dirs.projectsFile, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) projects = parsed;
    } catch {
      projects = [];
    }

    const existingProjectIds = new Set(
      index.items
        .map((i) => i.migratedFromProjectId)
        .filter((x): x is string => Boolean(x))
    );

    let importedCount = 0;
    for (const proj of projects) {
      if (!proj || !proj.id || existingProjectIds.has(proj.id)) continue;
      const code = maskSecretsInText(String(proj.pythonCode || '').trim());
      if (!code) continue;

      const now = proj.createdAt || new Date().toISOString();
      const itemId = `lib_${proj.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48)}`;
      // Ensure unique id if collision
      const finalItemId = index.items.some((x) => x.id === itemId)
        ? `lib_${crypto.randomUUID().slice(0, 12)}`
        : itemId;

      const rawName = String(proj.title || proj.sceneClassName || guessCodeTitleFromPython(code)).trim();
      const name = rawName.replace(/[/\\:\x00-\x1f]/g, ' ').trim().slice(0, 120) || 'Imported Lesson';
      const checksum = sha256Hex(code);
      const versionId = `v_${crypto.randomUUID().slice(0, 10)}`;
      const narrationScript = maskSecretsInText(
        String(proj.voiceoverScript || extractNarrationScriptStatically(code) || '')
      );
      const voiceSettings: CodeLibraryVoiceSettings = {
        voiceoverEnabled: proj.hasVoiceover,
        voiceoverLanguage: proj.voiceoverLanguage,
        voiceoverVoice: proj.voiceoverVoice,
        voiceoverSpeed: proj.voiceoverSpeed,
        ttsNumberMode: proj.ttsNumberMode,
        voiceEngine: proj.voiceEngine,
        voiceStudioModel: proj.voiceStudioModel,
        voiceStudioVoice: proj.voiceStudioVoice,
        includeBrandingOutro: proj.includeBrandingOutro,
        colorPalette: proj.colorPalette,
        watermark: proj.watermark,
        prompt: proj.prompt ? maskSecretsInText(proj.prompt) : undefined,
      };

      const renderResult: VersionRenderResult | undefined = proj.videoUrl
        ? {
            status: 'success',
            videoUrl: proj.videoUrl,
            filename: proj.filename,
            timingUrl: proj.timingUrl,
          }
        : undefined;

      const vMeta: VersionMeta = {
        versionId,
        itemId: finalItemId,
        versionNumber: 1,
        createdAt: now,
        label: 'render',
        note: 'Migrated from project',
        checksum,
        codeLength: Buffer.byteLength(code, 'utf8'),
        hasNarration: Boolean(narrationScript.trim()),
        ...(renderResult ? { renderResult } : {}),
      };

      const fullVersion: CodeVersion = {
        ...vMeta,
        code,
        ...(narrationScript ? { narrationScript } : {}),
        voiceSettings,
      };

      const item: CodeItem = {
        id: finalItemId,
        name,
        slug: sanitizeLibrarySlug(name),
        series: '',
        partNo: null,
        partOf: null,
        classLevel: String(proj.classLevel || 'Class 10'),
        subject: String(proj.subject || 'Compulsory Mathematics'),
        topic: String(proj.topic || ''),
        chapter: '',
        tags: [],
        notes: '',
        sceneClassName: proj.sceneClassName || detectSceneClassNameStatically(code),
        orientation: proj.orientation === '9:16' ? '9:16' : '16:9',
        language: proj.voiceoverLanguage === 'Nepali' ? 'Nepali' : detectCodeLanguageStatically(code),
        isTemplate: false,
        parentItemId: null,
        migratedFromProjectId: proj.id,
        createdAt: now,
        updatedAt: now,
        lastRenderedAt: proj.videoUrl ? now : null,
        renderCount: proj.videoUrl ? 1 : 0,
        currentVersionId: versionId,
        versions: [vMeta],
        starred: false,
        archived: false,
        deletedAt: null,
        source: 'from-render',
        thumbnailUrl: null,
        lastVideoUrl: proj.videoUrl || null,
        durationSec: null,
        checksum,
        lastRenderStatus: proj.videoUrl ? 'success' : 'never',
        lastRenderError: null,
        voiceSettings,
      };

      await writeAtomicFile(getVersionPath(dirs, finalItemId, versionId), JSON.stringify(fullVersion, null, 2));
      await writeItemMetaUnlocked(dirs, item);
      index.items.unshift(item);
      existingProjectIds.add(proj.id);
      importedCount++;
    }

    if (!index.migratedProjectsAt || importedCount > 0) {
      index.migratedProjectsAt = new Date().toISOString();
      await writeIndexUnlocked(dirs, index);
    }

    return { importedCount, totalItems: index.items.length };
  });
}

export interface CreateCodeItemInput {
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
}

export async function createCodeItem(
  input: CreateCodeItemInput,
  storageOverride?: Partial<LibraryStorageDirs>
): Promise<{ item: CodeItem; version: CodeVersion }> {
  const dirs = resolveDirs(storageOverride);
  const name = validateAndSanitizeCodeName(input.name);
  const rawCode = String(input.code || '');
  if (!rawCode.trim()) {
    throw new LibraryValidationError('Python code cannot be empty.');
  }
  const tags = sanitizeTagsList(input.tags);
  const { cleanCode, cleanExtras } = validateCodeSizeAndSecrets(
    rawCode,
    [input.notes, input.narrationScript, input.voiceSettings?.prompt],
    Boolean(input.maskSecrets)
  );
  const cleanNotes = cleanExtras[0] || '';
  const narrationScript = cleanExtras[1] || extractNarrationScriptStatically(cleanCode);
  const cleanVoiceSettings: CodeLibraryVoiceSettings | undefined = input.voiceSettings
    ? {
        ...input.voiceSettings,
        ...(cleanExtras[2] ? { prompt: cleanExtras[2] } : {}),
      }
    : undefined;

  return withLibraryLock(dirs, async () => {
    const index = await readIndexUnlocked(dirs);
    const now = new Date().toISOString();
    const itemId = `lib_${crypto.randomUUID().slice(0, 12)}`;
    const versionId = `v_${crypto.randomUUID().slice(0, 10)}`;
    const checksum = sha256Hex(cleanCode);

    const vMeta: VersionMeta = {
      versionId,
      itemId,
      versionNumber: 1,
      createdAt: now,
      label: input.label || 'manual',
      ...(input.note ? { note: input.note.slice(0, 160) } : {}),
      checksum,
      codeLength: Buffer.byteLength(cleanCode, 'utf8'),
      hasNarration: Boolean(narrationScript.trim()),
    };

    const fullVersion: CodeVersion = {
      ...vMeta,
      code: cleanCode,
      ...(narrationScript ? { narrationScript } : {}),
      ...(cleanVoiceSettings ? { voiceSettings: cleanVoiceSettings } : {}),
    };

    const partNo =
      typeof input.partNo === 'number' && Number.isFinite(input.partNo) && input.partNo > 0
        ? Math.floor(input.partNo)
        : null;
    const partOf =
      typeof input.partOf === 'number' && Number.isFinite(input.partOf) && input.partOf > 0
        ? Math.floor(input.partOf)
        : null;

    const item: CodeItem = {
      id: itemId,
      name,
      slug: sanitizeLibrarySlug(name),
      series: String(input.series || '').replace(/[/\\:\x00-\x1f]/g, ' ').trim().slice(0, 80),
      partNo,
      partOf,
      classLevel: String(input.classLevel || 'Class 10').slice(0, 40),
      subject: String(input.subject || 'Compulsory Mathematics').slice(0, 60),
      topic: String(input.topic || '').slice(0, 100),
      chapter: String(input.chapter || '').slice(0, 60),
      tags,
      notes: cleanNotes.slice(0, 4000),
      sceneClassName: String(input.sceneClassName || detectSceneClassNameStatically(cleanCode)).slice(0, 80),
      orientation: input.orientation === '9:16' ? '9:16' : '16:9',
      language: detectCodeLanguageStatically(cleanCode, input.language),
      isTemplate: Boolean(input.isTemplate),
      parentItemId: input.parentItemId || null,
      createdAt: now,
      updatedAt: now,
      lastRenderedAt: null,
      renderCount: 0,
      currentVersionId: versionId,
      versions: [vMeta],
      starred: false,
      archived: false,
      deletedAt: null,
      source: input.source || 'pasted',
      thumbnailUrl: null,
      lastVideoUrl: null,
      durationSec: null,
      checksum,
      lastRenderStatus: 'never',
      lastRenderError: null,
      ...(cleanVoiceSettings ? { voiceSettings: cleanVoiceSettings } : {}),
    };

    await writeAtomicFile(getVersionPath(dirs, itemId, versionId), JSON.stringify(fullVersion, null, 2));
    await writeItemMetaUnlocked(dirs, item);
    index.items.unshift(item);
    await writeIndexUnlocked(dirs, index);

    return { item, version: fullVersion };
  });
}

export interface AddVersionInput {
  code: string;
  label?: CodeVersionLabel;
  note?: string;
  narrationScript?: string;
  sceneClassName?: string;
  voiceSettings?: CodeLibraryVoiceSettings;
  renderResult?: VersionRenderResult;
  maskSecrets?: boolean;
}

export async function addCodeVersion(
  itemId: string,
  input: AddVersionInput,
  storageOverride?: Partial<LibraryStorageDirs>
): Promise<{ item: CodeItem; version: CodeVersion; deduplicated: boolean }> {
  const dirs = resolveDirs(storageOverride);
  const safeId = assertSafeId(itemId, 'item id');
  const rawCode = String(input.code || '');
  if (!rawCode.trim()) {
    throw new LibraryValidationError('Python code cannot be empty.');
  }

  const { cleanCode, cleanExtras } = validateCodeSizeAndSecrets(
    rawCode,
    [input.note, input.narrationScript, input.voiceSettings?.prompt],
    Boolean(input.maskSecrets)
  );
  const cleanNote = cleanExtras[0] ? cleanExtras[0].slice(0, 160) : undefined;
  const narrationScript = cleanExtras[1] || extractNarrationScriptStatically(cleanCode);
  const label: CodeVersionLabel = input.label || 'manual';
  const checksum = sha256Hex(cleanCode);

  const sanitizedRenderResult: VersionRenderResult | undefined = input.renderResult
    ? {
        ...input.renderResult,
        ...(input.renderResult.error
          ? { error: maskSecretsInText(input.renderResult.error).slice(0, 4096) }
          : {}),
      }
    : undefined;

  return withLibraryLock(dirs, async () => {
    const index = await readIndexUnlocked(dirs);
    const idx = index.items.findIndex((x) => x.id === safeId);
    if (idx === -1) {
      throw new LibraryValidationError('Library item not found.', 404);
    }
    const item = index.items[idx];
    const currentVerMeta = item.versions.find((v) => v.versionId === item.currentVersionId);

    // Deduplicate identical auto-saves cleanly
    if (label === 'auto' && currentVerMeta && currentVerMeta.checksum === checksum) {
      const verRaw = await fs.readFile(getVersionPath(dirs, safeId, currentVerMeta.versionId), 'utf8');
      return { item, version: JSON.parse(verRaw) as CodeVersion, deduplicated: true };
    }

    const now = new Date().toISOString();
    const nextNum =
      item.versions.reduce((max, v) => Math.max(max, v.versionNumber || 0), 0) + 1;
    const versionId = `v_${crypto.randomUUID().slice(0, 10)}`;

    const vMeta: VersionMeta = {
      versionId,
      itemId: safeId,
      versionNumber: nextNum,
      createdAt: now,
      label,
      ...(cleanNote ? { note: cleanNote } : {}),
      checksum,
      codeLength: Buffer.byteLength(cleanCode, 'utf8'),
      hasNarration: Boolean(narrationScript.trim()),
      ...(sanitizedRenderResult ? { renderResult: sanitizedRenderResult } : {}),
    };

    const voiceSettingsToSave = input.voiceSettings
      ? {
          ...input.voiceSettings,
          ...(cleanExtras[2] ? { prompt: cleanExtras[2] } : {}),
        }
      : item.voiceSettings;

    const fullVersion: CodeVersion = {
      ...vMeta,
      code: cleanCode,
      ...(narrationScript ? { narrationScript } : {}),
      ...(voiceSettingsToSave ? { voiceSettings: voiceSettingsToSave } : {}),
    };

    await writeAtomicFile(getVersionPath(dirs, safeId, versionId), JSON.stringify(fullVersion, null, 2));

    item.versions.push(vMeta);
    item.currentVersionId = versionId;
    item.checksum = checksum;
    item.updatedAt = now;
    if (input.sceneClassName) item.sceneClassName = input.sceneClassName.slice(0, 80);
    if (voiceSettingsToSave) item.voiceSettings = voiceSettingsToSave;

    if (sanitizedRenderResult) {
      item.lastRenderedAt = now;
      if (sanitizedRenderResult.status === 'success') {
        item.renderCount = (item.renderCount || 0) + 1;
        item.lastRenderStatus = 'success';
        item.lastRenderError = null;
        if (sanitizedRenderResult.videoUrl) item.lastVideoUrl = sanitizedRenderResult.videoUrl;
      } else {
        item.lastRenderStatus = 'failed';
        item.lastRenderError = sanitizedRenderResult.error || 'Render failed';
      }
    }

    await enforceAutoVersionCap(dirs, item);
    await writeItemMetaUnlocked(dirs, item);
    index.items[idx] = item;
    await writeIndexUnlocked(dirs, index);

    return { item, version: fullVersion, deduplicated: false };
  });
}

export async function attachRenderResultToVersion(
  itemId: string,
  versionId: string,
  result: VersionRenderResult & { durationSec?: number | null; sceneClassName?: string },
  storageOverride?: Partial<LibraryStorageDirs>
): Promise<CodeItem | null> {
  const dirs = resolveDirs(storageOverride);
  const safeId = assertSafeId(itemId, 'item id');
  const safeVid = assertSafeId(versionId, 'version id');
  const cleanResult: VersionRenderResult = {
    status: result.status,
    ...(result.videoUrl ? { videoUrl: result.videoUrl } : {}),
    ...(result.filename ? { filename: result.filename } : {}),
    ...(result.timingUrl ? { timingUrl: result.timingUrl } : {}),
    ...(result.timingData ? { timingData: result.timingData } : {}),
    ...(result.error ? { error: maskSecretsInText(result.error).slice(0, 4096) } : {}),
  };

  return withLibraryLock(dirs, async () => {
    const index = await readIndexUnlocked(dirs);
    const idx = index.items.findIndex((i) => i.id === safeId);
    if (idx === -1) return null;
    const item = index.items[idx];
    const now = new Date().toISOString();

    const vIdx = item.versions.findIndex((v) => v.versionId === safeVid);
    if (vIdx !== -1) {
      item.versions[vIdx] = { ...item.versions[vIdx], renderResult: cleanResult };
    }

    const verPath = getVersionPath(dirs, safeId, safeVid);
    try {
      const verRaw = await fs.readFile(verPath, 'utf8');
      const fullVer = JSON.parse(verRaw) as CodeVersion;
      fullVer.renderResult = cleanResult;
      await writeAtomicFile(verPath, JSON.stringify(fullVer, null, 2));
    } catch {
      // ignore if missing
    }

    item.lastRenderedAt = now;
    item.updatedAt = now;
    if (result.sceneClassName) item.sceneClassName = result.sceneClassName.slice(0, 80);
    if (cleanResult.status === 'success') {
      item.renderCount = (item.renderCount || 0) + 1;
      item.lastRenderStatus = 'success';
      item.lastRenderError = null;
      if (cleanResult.videoUrl) item.lastVideoUrl = cleanResult.videoUrl;
      if (typeof result.durationSec === 'number' && Number.isFinite(result.durationSec)) {
        item.durationSec = result.durationSec;
      }
    } else {
      item.lastRenderStatus = 'failed';
      item.lastRenderError = cleanResult.error || 'Render failed';
    }

    await writeItemMetaUnlocked(dirs, item);
    index.items[idx] = item;
    await writeIndexUnlocked(dirs, index);
    return item;
  });
}

export async function getCodeItem(
  itemId: string,
  storageOverride?: Partial<LibraryStorageDirs>
): Promise<{ item: CodeItem; currentVersion: CodeVersion | null } | null> {
  const dirs = resolveDirs(storageOverride);
  const safeId = assertSafeId(itemId, 'item id');
  const index = await readIndexUnlocked(dirs);
  const item = index.items.find((i) => i.id === safeId);
  if (!item) return null;
  let currentVersion: CodeVersion | null = null;
  try {
    const raw = await fs.readFile(getVersionPath(dirs, safeId, item.currentVersionId), 'utf8');
    currentVersion = JSON.parse(raw) as CodeVersion;
  } catch {
    currentVersion = null;
  }
  return { item, currentVersion };
}

export async function getCodeVersion(
  itemId: string,
  versionId: string,
  storageOverride?: Partial<LibraryStorageDirs>
): Promise<CodeVersion | null> {
  const dirs = resolveDirs(storageOverride);
  const safeId = assertSafeId(itemId, 'item id');
  const safeVid = assertSafeId(versionId, 'version id');
  try {
    const raw = await fs.readFile(getVersionPath(dirs, safeId, safeVid), 'utf8');
    return JSON.parse(raw) as CodeVersion;
  } catch {
    return null;
  }
}

export interface UpdateCodeItemInput {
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

export async function updateCodeItem(
  itemId: string,
  patch: UpdateCodeItemInput,
  storageOverride?: Partial<LibraryStorageDirs>
): Promise<CodeItem> {
  const dirs = resolveDirs(storageOverride);
  const safeId = assertSafeId(itemId, 'item id');

  if (patch.name !== undefined) validateAndSanitizeCodeName(patch.name);
  if (patch.tags !== undefined) sanitizeTagsList(patch.tags);
  if (patch.notes !== undefined && scanCodeForSecrets(patch.notes).hasSecrets) {
    throw new CodeSecretDetectedError(scanCodeForSecrets(patch.notes).matches, '');
  }
  if (patch.versionNote !== undefined && scanCodeForSecrets(patch.versionNote).hasSecrets) {
    throw new CodeSecretDetectedError(scanCodeForSecrets(patch.versionNote).matches, '');
  }

  return withLibraryLock(dirs, async () => {
    const index = await readIndexUnlocked(dirs);
    const idx = index.items.findIndex((i) => i.id === safeId);
    if (idx === -1) throw new LibraryValidationError('Library item not found.', 404);
    const item = { ...index.items[idx], versions: [...index.items[idx].versions] };

    if (patch.name !== undefined) {
      item.name = validateAndSanitizeCodeName(patch.name);
      item.slug = sanitizeLibrarySlug(item.name);
    }
    if (patch.series !== undefined) {
      item.series = String(patch.series || '').replace(/[/\\:\x00-\x1f]/g, ' ').trim().slice(0, 80);
    }
    if (patch.partNo !== undefined) {
      item.partNo =
        typeof patch.partNo === 'number' && Number.isFinite(patch.partNo) && patch.partNo > 0
          ? Math.floor(patch.partNo)
          : null;
    }
    if (patch.partOf !== undefined) {
      item.partOf =
        typeof patch.partOf === 'number' && Number.isFinite(patch.partOf) && patch.partOf > 0
          ? Math.floor(patch.partOf)
          : null;
    }
    if (patch.classLevel !== undefined) item.classLevel = String(patch.classLevel).slice(0, 40);
    if (patch.subject !== undefined) item.subject = String(patch.subject).slice(0, 60);
    if (patch.topic !== undefined) item.topic = String(patch.topic).slice(0, 100);
    if (patch.chapter !== undefined) item.chapter = String(patch.chapter).slice(0, 60);
    if (patch.tags !== undefined) item.tags = sanitizeTagsList(patch.tags);
    if (patch.notes !== undefined) item.notes = String(patch.notes).slice(0, 4000);
    if (patch.sceneClassName !== undefined) item.sceneClassName = String(patch.sceneClassName).slice(0, 80);
    if (patch.orientation !== undefined) item.orientation = patch.orientation === '9:16' ? '9:16' : '16:9';
    if (patch.language !== undefined) item.language = patch.language;
    if (patch.starred !== undefined) item.starred = Boolean(patch.starred);
    if (patch.archived !== undefined) item.archived = Boolean(patch.archived);
    if (patch.isTemplate !== undefined) item.isTemplate = Boolean(patch.isTemplate);
    if (patch.voiceSettings !== undefined) item.voiceSettings = patch.voiceSettings;

    if (patch.versionIdForNote && patch.versionNote !== undefined) {
      const safeVid = assertSafeId(patch.versionIdForNote, 'version id');
      const vIdx = item.versions.findIndex((v) => v.versionId === safeVid);
      if (vIdx !== -1) {
        const cleanVNote = String(patch.versionNote).trim().slice(0, 160);
        item.versions[vIdx] = { ...item.versions[vIdx], note: cleanVNote || undefined };
        const verPath = getVersionPath(dirs, safeId, safeVid);
        try {
          const vObj = JSON.parse(await fs.readFile(verPath, 'utf8')) as CodeVersion;
          vObj.note = cleanVNote || undefined;
          await writeAtomicFile(verPath, JSON.stringify(vObj, null, 2));
        } catch {
          // ignore
        }
      }
    }

    item.updatedAt = new Date().toISOString();
    await writeItemMetaUnlocked(dirs, item);
    index.items[idx] = item;
    await writeIndexUnlocked(dirs, index);
    return item;
  });
}

export async function restoreCodeVersion(
  itemId: string,
  targetVersionId: string,
  note?: string,
  storageOverride?: Partial<LibraryStorageDirs>
): Promise<{ item: CodeItem; version: CodeVersion }> {
  const dirs = resolveDirs(storageOverride);
  const safeId = assertSafeId(itemId, 'item id');
  const safeVid = assertSafeId(targetVersionId, 'version id');
  const targetVer = await getCodeVersion(safeId, safeVid, dirs);
  if (!targetVer) {
    throw new LibraryValidationError('Target version not found.', 404);
  }
  const res = await addCodeVersion(
    safeId,
    {
      code: targetVer.code,
      label: 'restore',
      note: note || `Restored from v${targetVer.versionNumber}`,
      narrationScript: targetVer.narrationScript,
      voiceSettings: targetVer.voiceSettings,
      maskSecrets: true,
    },
    dirs
  );
  return { item: res.item, version: res.version };
}

export async function duplicateCodeItem(
  itemId: string,
  opts?: { newName?: string; newPartNo?: number | null; clearTemplate?: boolean },
  storageOverride?: Partial<LibraryStorageDirs>
): Promise<{ item: CodeItem; version: CodeVersion }> {
  const dirs = resolveDirs(storageOverride);
  const loaded = await getCodeItem(itemId, dirs);
  if (!loaded || !loaded.currentVersion) {
    throw new LibraryValidationError('Library item not found.', 404);
  }
  const src = loaded.item;
  const copyName = opts?.newName
    ? validateAndSanitizeCodeName(opts.newName)
    : `${src.name.slice(0, 110)} (copy)`;

  return createCodeItem(
    {
      name: copyName,
      code: loaded.currentVersion.code,
      series: src.series,
      partNo: opts?.newPartNo !== undefined ? opts.newPartNo : src.partNo,
      partOf: src.partOf,
      classLevel: src.classLevel,
      subject: src.subject,
      topic: src.topic,
      chapter: src.chapter,
      tags: src.tags,
      notes: src.notes,
      sceneClassName: src.sceneClassName,
      orientation: src.orientation,
      language: src.language,
      isTemplate: opts?.clearTemplate ? false : src.isTemplate,
      parentItemId: src.id,
      source: src.source,
      label: 'manual',
      note: `Duplicated from ${src.name}`,
      narrationScript: loaded.currentVersion.narrationScript,
      voiceSettings: loaded.currentVersion.voiceSettings || src.voiceSettings,
      maskSecrets: true,
    },
    dirs
  );
}

export async function softDeleteCodeItem(
  itemId: string,
  permanent = false,
  storageOverride?: Partial<LibraryStorageDirs>
): Promise<{ deleted: boolean; permanent: boolean; item?: CodeItem }> {
  const dirs = resolveDirs(storageOverride);
  const safeId = assertSafeId(itemId, 'item id');
  return withLibraryLock(dirs, async () => {
    const index = await readIndexUnlocked(dirs);
    const idx = index.items.findIndex((i) => i.id === safeId);
    if (idx === -1) throw new LibraryValidationError('Library item not found.', 404);
    if (permanent) {
      index.items.splice(idx, 1);
      await writeIndexUnlocked(dirs, index);
      await deleteItemFilesFromDisk(dirs, safeId);
      return { deleted: true, permanent: true };
    }
    const now = new Date().toISOString();
    const item: CodeItem = { ...index.items[idx], deletedAt: now, updatedAt: now };
    index.items[idx] = item;
    await writeItemMetaUnlocked(dirs, item);
    await writeIndexUnlocked(dirs, index);
    return { deleted: true, permanent: false, item };
  });
}

export async function untrashCodeItem(
  itemId: string,
  storageOverride?: Partial<LibraryStorageDirs>
): Promise<CodeItem> {
  const dirs = resolveDirs(storageOverride);
  const safeId = assertSafeId(itemId, 'item id');
  return withLibraryLock(dirs, async () => {
    const index = await readIndexUnlocked(dirs);
    const idx = index.items.findIndex((i) => i.id === safeId);
    if (idx === -1) throw new LibraryValidationError('Library item not found.', 404);
    const now = new Date().toISOString();
    const item: CodeItem = { ...index.items[idx], deletedAt: null, updatedAt: now };
    index.items[idx] = item;
    await writeItemMetaUnlocked(dirs, item);
    await writeIndexUnlocked(dirs, index);
    return item;
  });
}

export interface ListLibraryQuery {
  query?: string;
  series?: string;
  classLevel?: string;
  subject?: string;
  tag?: string;
  starred?: boolean;
  archived?: boolean | 'all';
  failedOnly?: boolean;
  trashed?: 'exclude' | 'only' | 'include';
  templatesOnly?: boolean;
  sort?: LibrarySortOption;
}

export async function listCodeItems(
  filters: ListLibraryQuery = {},
  storageOverride?: Partial<LibraryStorageDirs>
): Promise<{
  items: CodeItem[];
  lastBackupAt?: string;
  persistence: { dataDir: string; isPersistentConfigured: boolean; warning: string | null };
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
}> {
  const dirs = resolveDirs(storageOverride);
  await migrateProjectsIntoLibraryOnce(dirs);

  const index = await withLibraryLock(dirs, async () => {
    const cur = await readIndexUnlocked(dirs);
    const removed: string[] = [];
    if (purgeExpiredTrashInIndex(cur, Date.now(), (ids) => removed.push(...ids))) {
      await writeIndexUnlocked(dirs, cur);
      for (const id of removed) await deleteItemFilesFromDisk(dirs, id);
    }
    return cur;
  });

  const nonTrashed = index.items.filter((i) => !i.deletedAt);
  const facets = {
    series: Array.from(new Set(nonTrashed.map((i) => i.series).filter(Boolean))).sort(),
    tags: Array.from(new Set(nonTrashed.flatMap((i) => i.tags || []))).sort(),
    classes: Array.from(new Set(nonTrashed.map((i) => i.classLevel).filter(Boolean))).sort(),
    subjects: Array.from(new Set(nonTrashed.map((i) => i.subject).filter(Boolean))).sort(),
    activeCount: nonTrashed.filter((i) => !i.archived).length,
    trashedCount: index.items.filter((i) => Boolean(i.deletedAt)).length,
    templatesCount: nonTrashed.filter((i) => i.isTemplate && !i.archived).length,
    starredCount: nonTrashed.filter((i) => i.starred && !i.archived).length,
    archivedCount: nonTrashed.filter((i) => i.archived).length,
  };

  const q = String(filters.query || '').trim().toLowerCase();
  const trashedMode = filters.trashed || 'exclude';

  let list = index.items.filter((item) => {
    const isTrashed = Boolean(item.deletedAt);
    if (trashedMode === 'exclude' && isTrashed) return false;
    if (trashedMode === 'only' && !isTrashed) return false;

    if (trashedMode !== 'only') {
      if (filters.archived === true && !item.archived) return false;
      if ((filters.archived === false || filters.archived === undefined) && item.archived) return false;
    }

    if (filters.templatesOnly && !item.isTemplate) return false;
    if (filters.starred && !item.starred) return false;
    if (filters.failedOnly && item.lastRenderStatus !== 'failed') return false;
    if (filters.series && item.series.toLowerCase() !== filters.series.toLowerCase()) return false;
    if (filters.classLevel && item.classLevel.toLowerCase() !== filters.classLevel.toLowerCase()) return false;
    if (filters.subject && item.subject.toLowerCase() !== filters.subject.toLowerCase()) return false;
    if (filters.tag && !item.tags.some((t) => t.toLowerCase() === filters.tag!.toLowerCase())) return false;
    return true;
  });

  if (q) {
    const matched: CodeItem[] = [];
    for (const item of list) {
      const metaHit =
        item.name.toLowerCase().includes(q) ||
        item.series.toLowerCase().includes(q) ||
        item.topic.toLowerCase().includes(q) ||
        item.notes.toLowerCase().includes(q) ||
        item.sceneClassName.toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q));
      if (metaHit) {
        matched.push(item);
        continue;
      }
      // Search inside current version code & narration text
      try {
        const verRaw = await fs.readFile(getVersionPath(dirs, item.id, item.currentVersionId), 'utf8');
        const ver = JSON.parse(verRaw) as CodeVersion;
        if (
          ver.code?.toLowerCase().includes(q) ||
          ver.narrationScript?.toLowerCase().includes(q)
        ) {
          matched.push(item);
        }
      } catch {
        // ignore
      }
    }
    list = matched;
  }

  const sortBy = filters.sort || 'recent';
  list.sort((a, b) => {
    if (sortBy === 'name') {
      const nc = a.name.localeCompare(b.name);
      if (nc !== 0) return nc;
      return (a.partNo ?? 9999) - (b.partNo ?? 9999);
    }
    if (sortBy === 'mostRendered') {
      const rc = (b.renderCount || 0) - (a.renderCount || 0);
      if (rc !== 0) return rc;
      return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
    }
    return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
  });

  return {
    items: list,
    lastBackupAt: index.lastBackupAt,
    persistence: getDataDirPersistenceInfo(),
    facets,
  };
}

export async function createLibraryBackup(
  storageOverride?: Partial<LibraryStorageDirs>
): Promise<{ backupPath: string; backedUpAt: string; totalBackups: number }> {
  const dirs = resolveDirs(storageOverride);
  return withLibraryLock(dirs, async () => {
    const index = await readIndexUnlocked(dirs);
    await ensureLibraryDirs(dirs);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const targetDir = resolveInsideDir(dirs.backupDir, `backup_${stamp}`);
    await fs.mkdir(targetDir, { recursive: true });

    const copyDirRecursive = async (src: string, dest: string) => {
      if (!fsSync.existsSync(src)) return;
      await fs.mkdir(dest, { recursive: true });
      const entries = await fs.readdir(src, { withFileTypes: true });
      for (const ent of entries) {
        if (ent.name.endsWith('.tmp')) continue;
        const sPath = path.join(src, ent.name);
        const dPath = path.join(dest, ent.name);
        if (ent.isDirectory()) await copyDirRecursive(sPath, dPath);
        else await fs.copyFile(sPath, dPath);
      }
    };

    await copyDirRecursive(dirs.libraryDir, targetDir);

    const backedUpAt = new Date().toISOString();
    index.lastBackupAt = backedUpAt;
    await writeIndexUnlocked(dirs, index);

    // Keep last 7 backup folders
    const bEntries = await fs.readdir(dirs.backupDir, { withFileTypes: true });
    const backupFolders = bEntries
      .filter((e) => e.isDirectory() && e.name.startsWith('backup_'))
      .map((e) => e.name)
      .sort()
      .reverse();
    for (const oldName of backupFolders.slice(CODE_LIBRARY_MAX_BACKUPS)) {
      await fs.rm(path.join(dirs.backupDir, oldName), { recursive: true, force: true }).catch(() => {});
    }

    return {
      backupPath: targetDir,
      backedUpAt,
      totalBackups: Math.min(backupFolders.length, CODE_LIBRARY_MAX_BACKUPS),
    };
  });
}

export async function runNightlyBackupIfDue(
  minAgeHours = 20,
  storageOverride?: Partial<LibraryStorageDirs>
): Promise<{ ran: boolean; backedUpAt?: string }> {
  const dirs = resolveDirs(storageOverride);
  const index = await readIndexUnlocked(dirs);
  if (index.items.length === 0) {
    return { ran: false };
  }
  if (index.lastBackupAt) {
    const ageMs = Date.now() - Date.parse(index.lastBackupAt);
    if (Number.isFinite(ageMs) && ageMs < minAgeHours * 60 * 60 * 1000) {
      return { ran: false, backedUpAt: index.lastBackupAt };
    }
  }
  const res = await createLibraryBackup(dirs);
  return { ran: true, backedUpAt: res.backedUpAt };
}

export interface LibraryExportManifestItem {
  item: CodeItem;
  versions: CodeVersion[];
  exportedFilename: string;
}

export interface LibraryExportManifest {
  format: 'mathmotion-code-library';
  version: number;
  exportedAt: string;
  items: LibraryExportManifestItem[];
}

export async function exportLibraryAsZipBuffer(
  opts: { itemIds?: string[]; includeTrashed?: boolean } = {},
  storageOverride?: Partial<LibraryStorageDirs>
): Promise<{ buffer: Buffer; filename: string; itemCount: number }> {
  const dirs = resolveDirs(storageOverride);
  const index = await readIndexUnlocked(dirs);
  const idFilter = opts.itemIds && opts.itemIds.length > 0 ? new Set(opts.itemIds) : null;

  const selected = index.items.filter((i) => {
    if (!opts.includeTrashed && i.deletedAt) return false;
    if (idFilter && !idFilter.has(i.id)) return false;
    return true;
  });

  const zip = new JSZip();
  const usedNames = new Set<string>();
  const manifestItems: LibraryExportManifestItem[] = [];

  for (const item of selected) {
    let baseFilename = buildLibraryPythonFilename({
      name: item.name,
      series: item.series,
      partNo: item.partNo,
    });
    if (usedNames.has(baseFilename.toLowerCase())) {
      const stem = baseFilename.replace(/\.py$/i, '');
      let suffix = 2;
      while (usedNames.has(`${stem}_${suffix}.py`.toLowerCase())) suffix++;
      baseFilename = `${stem}_${suffix}.py`;
    }
    usedNames.add(baseFilename.toLowerCase());

    const loadedVersions: CodeVersion[] = [];
    for (const vMeta of item.versions) {
      try {
        const raw = await fs.readFile(getVersionPath(dirs, item.id, vMeta.versionId), 'utf8');
        const vObj = JSON.parse(raw) as CodeVersion;
        loadedVersions.push({
          ...vObj,
          code: maskSecretsInText(vObj.code || ''),
          ...(vObj.narrationScript ? { narrationScript: maskSecretsInText(vObj.narrationScript) } : {}),
          ...(vObj.note ? { note: maskSecretsInText(vObj.note) } : {}),
        });
      } catch {
        // skip unreadable version
      }
    }

    const currentVer =
      loadedVersions.find((v) => v.versionId === item.currentVersionId) ||
      loadedVersions[loadedVersions.length - 1];
    const pyCode = maskSecretsInText(currentVer?.code || '');
    zip.file(baseFilename, pyCode);

    const scrubbedItem: CodeItem = {
      ...item,
      notes: maskSecretsInText(item.notes || ''),
      lastRenderError: item.lastRenderError ? maskSecretsInText(item.lastRenderError) : null,
      voiceSettings: item.voiceSettings
        ? {
            ...item.voiceSettings,
            ...(item.voiceSettings.prompt ? { prompt: maskSecretsInText(item.voiceSettings.prompt) } : {}),
          }
        : undefined,
    };

    manifestItems.push({
      item: scrubbedItem,
      versions: loadedVersions,
      exportedFilename: baseFilename,
    });
  }

  const manifest: LibraryExportManifest = {
    format: 'mathmotion-code-library',
    version: 1,
    exportedAt: new Date().toISOString(),
    items: manifestItems,
  };
  zip.file('library.json', JSON.stringify(manifest, null, 2));

  const buffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  const dateTag = new Date().toISOString().slice(0, 10);
  const zipFilename = sanitizeLibraryFilenamePart(`MathMotion_Code_Library_${dateTag}`, 80) + '.zip';
  return { buffer, filename: zipFilename, itemCount: manifestItems.length };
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

export interface ImportLibraryResult {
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

interface NormalizedImportCandidate {
  importKey: string;
  item: Partial<CodeItem>;
  versions: CodeVersion[];
  latestCode: string;
  checksum: string;
}

async function parseImportPayload(payload: {
  zipBase64?: string;
  jsonData?: unknown;
  filename?: string;
}): Promise<NormalizedImportCandidate[]> {
  const candidates: NormalizedImportCandidate[] = [];

  if (payload.zipBase64) {
    const rawBase64 = payload.zipBase64.includes(',') ? payload.zipBase64.split(',').pop()! : payload.zipBase64;
    const buf = Buffer.from(rawBase64, 'base64');
    if (buf.length > 25 * 1024 * 1024) {
      throw new LibraryValidationError('Import ZIP exceeds 25 MB limit.');
    }
    const zip = await JSZip.loadAsync(buf);
    let totalBytes = 0;

    const libJsonEntry = zip.file('library.json');
    if (libJsonEntry) {
      const jsonText = await libJsonEntry.async('string');
      totalBytes += Buffer.byteLength(jsonText, 'utf8');
      if (totalBytes > 25 * 1024 * 1024) throw new LibraryValidationError('Expanded ZIP exceeds 25 MB safety limit.');
      const parsed = JSON.parse(jsonText) as LibraryExportManifest;
      if (parsed && Array.isArray(parsed.items)) {
        for (let idx = 0; idx < parsed.items.length; idx++) {
          const entry = parsed.items[idx];
          if (!entry?.item?.name) continue;
          const versions = (Array.isArray(entry.versions) ? entry.versions : []).map((v) => ({
            ...v,
            code: maskSecretsInText(String(v.code || '')),
            ...(v.narrationScript ? { narrationScript: maskSecretsInText(v.narrationScript) } : {}),
            ...(v.note ? { note: maskSecretsInText(v.note) } : {}),
          }));
          const curVer =
            versions.find((v) => v.versionId === entry.item.currentVersionId) ||
            versions[versions.length - 1];
          const code = curVer?.code || '';
          if (!code.trim()) continue;
          const checksum = entry.item.checksum || sha256Hex(code);
          candidates.push({
            importKey: entry.item.id || `zip_${idx}_${sanitizeLibrarySlug(entry.item.name)}`,
            item: entry.item,
            versions,
            latestCode: code,
            checksum,
          });
        }
        return candidates;
      }
    }

    // Plain ZIP of .py files
    const pyFiles = Object.values(zip.files).filter(
      (f) => !f.dir && f.name.toLowerCase().endsWith('.py') && !f.name.includes('..')
    );
    for (let idx = 0; idx < pyFiles.length; idx++) {
      const file = pyFiles[idx];
      const text = await file.async('string');
      totalBytes += Buffer.byteLength(text, 'utf8');
      if (totalBytes > 25 * 1024 * 1024 || Buffer.byteLength(text, 'utf8') > CODE_LIBRARY_MAX_BYTES) {
        throw new LibraryValidationError(`File "${path.basename(file.name)}" exceeds size limit.`);
      }
      const cleanCode = maskSecretsInText(text);
      const baseName = path.basename(file.name, '.py').replace(/_/g, ' ').trim() || `Imported_${idx + 1}`;
      const checksum = sha256Hex(cleanCode);
      candidates.push({
        importKey: `py_${idx}_${sanitizeLibrarySlug(baseName)}`,
        item: { name: baseName, source: 'uploaded-file' },
        versions: [],
        latestCode: cleanCode,
        checksum,
      });
    }
    return candidates;
  }

  if (payload.jsonData && typeof payload.jsonData === 'object') {
    const obj = payload.jsonData as Partial<LibraryExportManifest>;
    if (Array.isArray(obj.items)) {
      for (let idx = 0; idx < obj.items.length; idx++) {
        const entry = obj.items[idx] as LibraryExportManifestItem;
        if (!entry?.item?.name) continue;
        const versions = (Array.isArray(entry.versions) ? entry.versions : []).map((v) => ({
          ...v,
          code: maskSecretsInText(String(v.code || '')),
        }));
        const curVer =
          versions.find((v) => v.versionId === entry.item.currentVersionId) ||
          versions[versions.length - 1];
        const code = curVer?.code || '';
        if (!code.trim()) continue;
        candidates.push({
          importKey: entry.item.id || `json_${idx}_${sanitizeLibrarySlug(entry.item.name)}`,
          item: entry.item,
          versions,
          latestCode: code,
          checksum: entry.item.checksum || sha256Hex(code),
        });
      }
    }
  }

  return candidates;
}

export async function importLibraryFromPayload(
  opts: {
    zipBase64?: string;
    jsonData?: unknown;
    filename?: string;
    dryRun?: boolean;
    conflictResolutions?: Record<string, ImportConflictAction>;
  },
  storageOverride?: Partial<LibraryStorageDirs>
): Promise<ImportLibraryResult> {
  const dirs = resolveDirs(storageOverride);
  const candidates = await parseImportPayload(opts);
  if (candidates.length === 0) {
    throw new LibraryValidationError('No valid Python lessons or library.json entries found in import file.');
  }

  return withLibraryLock(dirs, async () => {
    const index = await readIndexUnlocked(dirs);
    const activeItems = index.items.filter((i) => !i.deletedAt);

    let newCount = 0;
    let existingCount = 0;
    let conflictCount = 0;
    let importedCount = 0;
    let replacedCount = 0;
    let skippedCount = 0;
    const entries: ImportPreviewEntry[] = [];

    for (const cand of candidates) {
      const cleanName = validateAndSanitizeCodeName(cand.item.name || 'Imported Lesson');
      const slug = sanitizeLibrarySlug(cleanName);

      const exactSame = activeItems.find((ex) => ex.checksum === cand.checksum);
      const nameConflict = !exactSame
        ? activeItems.find(
            (ex) =>
              ex.name.toLowerCase() === cleanName.toLowerCase() ||
              ex.slug === slug
          )
        : undefined;

      const status: 'new' | 'existing' | 'conflict' = exactSame
        ? 'existing'
        : nameConflict
        ? 'conflict'
        : 'new';

      if (status === 'existing') existingCount++;
      else if (status === 'conflict') conflictCount++;
      else newCount++;

      const resolution: ImportConflictAction | undefined =
        opts.conflictResolutions?.[cand.importKey] || (status === 'conflict' ? 'keep-both' : undefined);

      entries.push({
        importKey: cand.importKey,
        name: cleanName,
        series: String(cand.item.series || ''),
        partNo: cand.item.partNo ?? null,
        checksum: cand.checksum,
        versionCount: Math.max(1, cand.versions.length),
        status,
        existingItemId: exactSame?.id || nameConflict?.id,
        existingItemName: exactSame?.name || nameConflict?.name,
        defaultAction:
          status === 'existing'
            ? 'skip-same'
            : status === 'conflict'
            ? resolution || 'keep-both'
            : 'add',
      });

      if (opts.dryRun) continue;

      if (status === 'existing') {
        skippedCount++;
        continue;
      }
      if (status === 'conflict' && resolution === 'skip') {
        skippedCount++;
        continue;
      }

      const targetReplace = status === 'conflict' && resolution === 'replace' ? nameConflict : undefined;
      const now = new Date().toISOString();

      let finalName = cleanName;
      if (status === 'conflict' && resolution === 'keep-both') {
        let suffix = 2;
        while (activeItems.some((x) => x.name.toLowerCase() === `${cleanName} (${suffix})`.toLowerCase())) {
          suffix++;
        }
        finalName = `${cleanName.slice(0, 108)} (${suffix})`;
      }

      const itemId = targetReplace ? targetReplace.id : `lib_${crypto.randomUUID().slice(0, 12)}`;
      if (targetReplace) {
        // Clear old version files before replacing
        const oldVerDir = resolveInsideDir(dirs.libraryDir, 'versions', itemId);
        await fs.rm(oldVerDir, { recursive: true, force: true }).catch(() => {});
      }

      const builtVersions: CodeVersion[] =
        cand.versions.length > 0
          ? cand.versions.map((v, idx) => ({
              ...v,
              itemId,
              versionId: v.versionId && SAFE_ID_RE.test(v.versionId) ? v.versionId : `v_${crypto.randomUUID().slice(0, 10)}`,
              versionNumber: v.versionNumber || idx + 1,
              code: maskSecretsInText(v.code || cand.latestCode),
              checksum: v.checksum || sha256Hex(maskSecretsInText(v.code || cand.latestCode)),
              codeLength: Buffer.byteLength(maskSecretsInText(v.code || cand.latestCode), 'utf8'),
            }))
          : [
              {
                versionId: `v_${crypto.randomUUID().slice(0, 10)}`,
                itemId,
                versionNumber: 1,
                createdAt: now,
                label: 'manual',
                note: 'Imported',
                checksum: cand.checksum,
                codeLength: Buffer.byteLength(cand.latestCode, 'utf8'),
                hasNarration: Boolean(extractNarrationScriptStatically(cand.latestCode)),
                code: cand.latestCode,
                narrationScript: extractNarrationScriptStatically(cand.latestCode) || undefined,
              },
            ];

      for (const v of builtVersions) {
        await writeAtomicFile(getVersionPath(dirs, itemId, v.versionId), JSON.stringify(v, null, 2));
      }

      const currentVer =
        builtVersions.find((v) => v.versionId === cand.item.currentVersionId) ||
        builtVersions[builtVersions.length - 1];

      const versionsMeta: VersionMeta[] = builtVersions.map(({ code: _c, narrationScript: _n, voiceSettings: _vs, ...meta }) => meta);

      const newItem: CodeItem = {
        id: itemId,
        name: finalName,
        slug: sanitizeLibrarySlug(finalName),
        series: String(cand.item.series || '').slice(0, 80),
        partNo: cand.item.partNo ?? null,
        partOf: cand.item.partOf ?? null,
        classLevel: String(cand.item.classLevel || 'Class 10'),
        subject: String(cand.item.subject || 'Compulsory Mathematics'),
        topic: String(cand.item.topic || ''),
        chapter: String(cand.item.chapter || ''),
        tags: sanitizeTagsList(cand.item.tags),
        notes: maskSecretsInText(String(cand.item.notes || '')),
        sceneClassName: cand.item.sceneClassName || detectSceneClassNameStatically(currentVer.code),
        orientation: cand.item.orientation === '9:16' ? '9:16' : '16:9',
        language: detectCodeLanguageStatically(currentVer.code, cand.item.language),
        isTemplate: Boolean(cand.item.isTemplate),
        parentItemId: cand.item.parentItemId || null,
        createdAt: cand.item.createdAt || now,
        updatedAt: now,
        lastRenderedAt: cand.item.lastRenderedAt || null,
        renderCount: cand.item.renderCount || 0,
        currentVersionId: currentVer.versionId,
        versions: versionsMeta,
        starred: Boolean(cand.item.starred),
        archived: Boolean(cand.item.archived),
        deletedAt: null,
        source: cand.item.source || 'uploaded-file',
        thumbnailUrl: cand.item.thumbnailUrl || null,
        lastVideoUrl: cand.item.lastVideoUrl || null,
        durationSec: cand.item.durationSec || null,
        checksum: currentVer.checksum,
        lastRenderStatus: cand.item.lastRenderStatus || 'never',
        lastRenderError: cand.item.lastRenderError ? maskSecretsInText(cand.item.lastRenderError) : null,
        ...(cand.item.voiceSettings ? { voiceSettings: cand.item.voiceSettings } : {}),
      };

      await writeItemMetaUnlocked(dirs, newItem);
      if (targetReplace) {
        const repIdx = index.items.findIndex((i) => i.id === targetReplace.id);
        if (repIdx !== -1) index.items[repIdx] = newItem;
        replacedCount++;
      } else {
        index.items.unshift(newItem);
        activeItems.push(newItem);
        importedCount++;
      }
    }

    if (!opts.dryRun) {
      await writeIndexUnlocked(dirs, index);
    }

    return {
      dryRun: Boolean(opts.dryRun),
      summary: {
        newCount,
        existingCount,
        conflictCount,
        importedCount,
        replacedCount,
        skippedCount,
      },
      entries,
    };
  });
}

export async function bulkUpdateCodeItems(
  itemIds: string[],
  action: 'add-tag' | 'set-series' | 'archive' | 'unarchive',
  value?: string,
  storageOverride?: Partial<LibraryStorageDirs>
): Promise<{ updatedCount: number }> {
  const dirs = resolveDirs(storageOverride);
  const idSet = new Set(itemIds.map((id) => assertSafeId(id, 'item id')));
  return withLibraryLock(dirs, async () => {
    const index = await readIndexUnlocked(dirs);
    let updatedCount = 0;
    const now = new Date().toISOString();
    for (let idx = 0; idx < index.items.length; idx++) {
      const item = index.items[idx];
      if (!idSet.has(item.id) || item.deletedAt) continue;
      if (action === 'add-tag' && value?.trim()) {
        const cleanTag = sanitizeTagsList([value.trim()])[0];
        if (cleanTag && !item.tags.some((t) => t.toLowerCase() === cleanTag.toLowerCase())) {
          if (item.tags.length < CODE_LIBRARY_MAX_TAGS) {
            item.tags = [...item.tags, cleanTag];
          }
        }
      } else if (action === 'set-series') {
        item.series = String(value || '').replace(/[/\\:\x00-\x1f]/g, ' ').trim().slice(0, 80);
      } else if (action === 'archive') {
        item.archived = true;
      } else if (action === 'unarchive') {
        item.archived = false;
      }
      item.updatedAt = now;
      await writeItemMetaUnlocked(dirs, item);
      updatedCount++;
    }
    if (updatedCount > 0) {
      await writeIndexUnlocked(dirs, index);
    }
    return { updatedCount };
  });
}

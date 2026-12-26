import fs from 'node:fs/promises';
import path from 'node:path';
import {
  EDITOR_ASSETS_DIR,
  MEDIA_DIR,
  PROJECTS_FILE,
  ensureStorageDirectories,
} from './storagePaths.ts';
import type {
  ChapterSpec,
  PdfPaletteId,
  TtsNumberMode,
  VoiceEngineId,
  WatermarkSettings,
} from '../shared/studioOptions.ts';
import type {
  DetailReport,
  NotebookDetailLevel,
  NotebookSolutionPlan,
  TeacherNote,
} from '../shared/notebookDetail.ts';
import type { EditorState } from '../shared/editorTypes.ts';

export type VideoResolution = '360p' | '480p' | '720p' | '1080p' | '1440p' | '4k';

export interface StoredSceneSegment {
  index: number;
  label: string;
  lineStart: number;
  lineEnd: number;
  estimatedDurationSec: number;
  actualStartSec?: number;
  actualEndSec?: number;
  codeExcerpt: string;
  narration: string;
  speed: number;
  muted?: boolean;
}

export interface RenderProjectRecord {
  id: string;
  title: string;
  mode: 'text' | 'python';
  prompt?: string;
  classLevel?: string;
  subject?: string;
  topic?: string;
  sceneClassName: string;
  pythonCode: string;
  videoUrl: string;
  filename: string;
  orientation: '16:9' | '9:16';
  resolution: VideoResolution;
  fps?: number;
  hasVoiceover?: boolean;
  voiceoverVoice?: string;
  voiceoverLanguage?: 'English' | 'Nepali';
  voiceoverSpeed?: number;
  voiceoverSpeedCustom?: boolean;
  voiceoverSpeedVersion?: number;
  voiceoverScript?: string;
  voiceEngine?: VoiceEngineId;
  voiceEngineUsed?: string;
  silentVoiceLimit?: boolean;
  voiceLimitPolicy?: 'pause' | 'backup' | 'silent';
  voiceStudioModel?: string;
  voiceStudioVoice?: string;
  ttsNumberMode?: TtsNumberMode;
  sceneSegments?: StoredSceneSegment[];
  includeBrandingOutro?: boolean;
  colorPalette?: PdfPaletteId;
  textScale?: number;
  objectScale?: number;
  watermark?: WatermarkSettings;
  detailLevel?: NotebookDetailLevel;
  notebookPlan?: NotebookSolutionPlan;
  detailReport?: DetailReport;
  teacherNotes?: TeacherNote[];
  chapters?: ChapterSpec[];
  chapterMarkers?: Array<{
    id: string;
    title: string;
    startSec: number;
    endSec: number;
    videoUrl?: string;
    filename?: string;
  }>;
  timingUrl?: string;
  editor?: EditorState;
  libraryItemId?: string;
  libraryVersionId?: string;
  libraryItemName?: string;
  createdAt: string;
}

const parsedMax = Number(process.env.MATHMOTION_MAX_PROJECTS);
const MAX_HISTORY = Number.isFinite(parsedMax) && parsedMax > 0 ? Math.min(200, Math.floor(parsedMax)) : 50;

async function readAll(): Promise<RenderProjectRecord[]> {
  await ensureStorageDirectories();
  try {
    const raw = await fs.readFile(PROJECTS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeAll(records: RenderProjectRecord[]): Promise<void> {
  await ensureStorageDirectories();
  const dir = path.dirname(PROJECTS_FILE);
  await fs.mkdir(dir, { recursive: true });
  const tmpPath = `${PROJECTS_FILE}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(records, null, 2), 'utf8');
  await fs.rename(tmpPath, PROJECTS_FILE);
}

export async function listProjects(): Promise<RenderProjectRecord[]> {
  const all = await readAll();
  // Filter out projects whose MP4 file is missing on disk
  const valid: RenderProjectRecord[] = [];
  for (const item of all) {
    const mediaName = path.basename(item.videoUrl);
    try {
      await fs.access(path.join(MEDIA_DIR, mediaName));
      valid.push(item);
    } catch {
      // File missing, skip
    }
  }
  if (valid.length !== all.length) {
    await writeAll(valid);
  }
  return valid;
}

async function removeProjectEditorAssets(projectId: string): Promise<void> {
  const safeId = path.basename(projectId).replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeId || safeId !== projectId) return;
  const base = path.resolve(EDITOR_ASSETS_DIR);
  const target = path.resolve(base, safeId);
  if (target.startsWith(base + path.sep)) {
    await fs.rm(target, { recursive: true, force: true }).catch(() => {});
  }
}

export async function getProject(id: string): Promise<RenderProjectRecord | null> {
  const all = await readAll();
  return all.find((p) => p.id === id) || null;
}

export async function saveProject(record: RenderProjectRecord): Promise<RenderProjectRecord[]> {
  const existing = await readAll();
  const prev = existing.find((p) => p.id === record.id);
  const merged: RenderProjectRecord = {
    ...record,
    timingUrl: record.timingUrl ?? prev?.timingUrl,
    editor: record.editor ?? prev?.editor,
  };
  const updated = [merged, ...existing.filter((p) => p.id !== record.id)];
  const kept = updated.slice(0, MAX_HISTORY);
  const evicted = updated.slice(MAX_HISTORY);

  for (const old of evicted) {
    const mediaName = path.basename(old.videoUrl);
    await fs.rm(path.join(MEDIA_DIR, mediaName), { force: true }).catch(() => {});
    await removeProjectEditorAssets(old.id);
  }

  await writeAll(kept);
  return kept;
}

export async function updateProjectEditor(
  id: string,
  editor: EditorState,
  opts?: { timingUrl?: string; videoUrl?: string; filename?: string }
): Promise<RenderProjectRecord | null> {
  const existing = await readAll();
  const idx = existing.findIndex((p) => p.id === id);
  if (idx === -1) return null;
  const updatedRecord: RenderProjectRecord = {
    ...existing[idx],
    editor,
    ...(opts?.timingUrl ? { timingUrl: opts.timingUrl } : {}),
    ...(opts?.videoUrl ? { videoUrl: opts.videoUrl } : {}),
    ...(opts?.filename ? { filename: opts.filename } : {}),
  };
  existing[idx] = updatedRecord;
  await writeAll(existing);
  return updatedRecord;
}

export async function deleteProject(id: string): Promise<RenderProjectRecord[]> {
  const existing = await readAll();
  const target = existing.find((p) => p.id === id);
  if (target) {
    const mediaName = path.basename(target.videoUrl);
    await fs.rm(path.join(MEDIA_DIR, mediaName), { force: true }).catch(() => {});
    await removeProjectEditorAssets(target.id);
  }
  const kept = existing.filter((p) => p.id !== id);
  await writeAll(kept);
  return kept;
}

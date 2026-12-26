import React, { useState } from 'react';
import { Code2, Download, Film, Loader2, Play, RotateCcw, Trash2 } from 'lucide-react';
import { downloadMp4 } from '../utils/downloadVideo';

import { type SceneSegmentItem } from './SceneEditorPanel';
import { type VideoResolution } from './VideoPreviewStage';
import type {
  PdfPaletteId,
  TtsNumberMode,
  VoiceEngineId,
  WatermarkSettings,
} from '../../shared/studioOptions';
import type {
  DetailReport,
  NotebookDetailLevel,
  NotebookSolutionPlan,
  TeacherNote,
} from '../../shared/notebookDetail';
import type { EditorState } from '../../shared/editorTypes';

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
  sceneSegments?: SceneSegmentItem[];
  includeBrandingOutro?: boolean;
  colorPalette?: PdfPaletteId;
  textScale?: number;
  objectScale?: number;
  watermark?: WatermarkSettings;
  detailLevel?: NotebookDetailLevel;
  notebookPlan?: NotebookSolutionPlan;
  detailReport?: DetailReport;
  teacherNotes?: TeacherNote[];
  chapters?: Array<{
    id: string;
    title: string;
    blocks: string[];
    est_video_seconds: number;
    est_render_seconds: number;
  }>;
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

interface RecentProjectsSectionProps {
  projects: RenderProjectRecord[];
  onViewVideo: (project: RenderProjectRecord) => void;
  onOpenInEditor?: (project: RenderProjectRecord) => void;
  onReopenPrompt: (project: RenderProjectRecord) => void;
  onReuseCode: (project: RenderProjectRecord) => void;
  onDeleteProject: (id: string) => void;
}

export const RecentProjectsSection: React.FC<RecentProjectsSectionProps> = ({
  projects,
  onViewVideo,
  onOpenInEditor,
  onReopenPrompt,
  onReuseCode,
  onDeleteProject,
}) => {
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const handleDownload = async (project: RenderProjectRecord) => {
    setDownloadingId(project.id);
    try {
      await downloadMp4(project.videoUrl, project.filename);
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <section id="history" className="border-t border-slate-200 pt-10">
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-5">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Recent Animations</h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Preview, reopen prompts, reuse Manim code, or download previously rendered MP4 lessons.
          </p>
        </div>
        <span className="text-xs font-mono text-slate-500 tabular-nums">
          {projects.length} {projects.length === 1 ? 'project' : 'projects'}
        </span>
      </div>

      {projects.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white px-6 py-10 text-center">
          <p className="text-sm font-medium text-slate-700">No rendered animations saved yet</p>
          <p className="mt-1 text-xs text-slate-500">
            Completed MP4 renders from Text-to-Animation or Python Code Mode appear here automatically.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {projects.map((project) => {
            const dateStr = new Date(project.createdAt).toLocaleDateString(undefined, {
              month: 'short',
              day: 'numeric',
            });
            return (
              <article
                key={project.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="truncate">
                      {project.mode === 'text' ? 'Text-to-Animation' : 'Python Code Mode'}
                      {project.classLevel ? ` · ${project.classLevel}` : ''}
                      {` · ${project.resolution}${project.fps === 60 ? ' · 60fps' : ''}`}
                      {project.silentVoiceLimit
                        ? ' · Silent (voice limit)'
                        : project.hasVoiceover
                          ? project.voiceEngineUsed
                            ? ` · ${project.voiceEngineUsed}`
                            : project.voiceoverLanguage === 'Nepali'
                              ? ' · नेपाली Voice'
                              : ' · AI Voice'
                          : ''}
                    </span>
                    <span className="shrink-0 tabular-nums">{dateStr}</span>
                  </div>

                  <h3 className="mt-2 text-sm font-semibold text-slate-900 line-clamp-2">
                    {project.title}
                  </h3>

                  {project.prompt && (
                    <p className="mt-1.5 text-xs text-slate-600 line-clamp-2 leading-relaxed">
                      {project.prompt}
                    </p>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    onClick={() => onViewVideo(project)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Preview</span>
                  </button>

                  {onOpenInEditor && (
                    <button
                      type="button"
                      onClick={() => onOpenInEditor(project)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-medium text-blue-800 hover:bg-blue-100 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Film className="w-3.5 h-3.5" />
                      <span>Open in Editor</span>
                    </button>
                  )}

                  {project.prompt && (
                    <button
                      type="button"
                      onClick={() => onReopenPrompt(project)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Prompt</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onReuseCode(project)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <Code2 className="w-3.5 h-3.5" />
                    <span>Code</span>
                  </button>

                  <button
                    type="button"
                    disabled={downloadingId === project.id}
                    onClick={() => handleDownload(project)}
                    aria-label={`Download ${project.title}`}
                    className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    {downloadingId === project.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => onDeleteProject(project.id)}
                    aria-label={`Delete ${project.title}`}
                    className="ml-auto inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-700 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};

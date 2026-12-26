import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  ChevronDown,
  Download,
  Film,
  History,
  Keyboard,
  Loader2,
  PanelLeft,
  PanelRight,
  Plus,
  Redo2,
  RefreshCw,
  Sparkles,
  Square,
  Undo2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import {
  clampEditorNumber,
  getClipTimelineDuration,
  sanitizeEditorState,
  type EditorAnnotationData,
  type EditorClip,
  type EditorExtendMode,
  type EditorMarker,
  type EditorState,
  type EditorSyncWarning,
  type EditorTrack,
  type TimelineTimingJson,
} from '../../../shared/editorTypes';
import type { VoiceEngineId } from '../../../shared/studioOptions';
import type { RenderProjectRecord } from '../RecentProjectsSection';
import { downloadMp4 } from '../../utils/downloadVideo';
import {
  MAX_UNDO_STEPS,
  cloneEditorState,
  createFreezeFrameSplit,
  createMarkerAtTime,
  deleteClipsFromState,
  duplicateOrPasteClips,
  fixSingleSyncWarningInState,
  getTimelineEndSec,
  importSceneMarksAsTeacherMarkers,
  nudgeClipsInState,
  resolveSceneOverlapCrossDissolve,
  resolveSceneOverlapTrim,
  splitClipAtMarkClient,
  splitClipClient,
  toggleGroupSelection,
  trimClipEdgeToPlayheadClient,
  type HistoryEntry,
} from './editorHistory';
import { EditorCanvasPreview } from './EditorCanvasPreview';
import { EditorMediaBin, type UploadedVideoClipAsset } from './EditorMediaBin';
import { EditorPropertiesPanel } from './EditorPropertiesPanel';
import { EditorShortcutsModal } from './EditorShortcutsModal';
import { EditorTimeline } from './EditorTimeline';

interface VideoEditorWorkspaceProps {
  projects: RenderProjectRecord[];
  activeProjectId: string | null;
  onSelectProjectId: (id: string) => void;
  onProjectCreated?: (project: RenderProjectRecord) => void;
  onProjectExported?: (opts: { projectId: string; videoUrl: string; filename: string }) => void;
  onOpenLibraryItem?: (libraryItemId: string, versionId?: string) => void;
}

type ExportRes = '720p' | '1080p' | '1440p' | '4k';
type ExportFps = 30 | 60;

interface RenderJobStatus {
  renderJobId: string;
  isPreview: boolean;
  status: 'queued' | 'rendering' | 'finalising' | 'completed' | 'failed' | 'cancelled';
  percent: number;
  statusLabel: string;
  fps?: number;
  videoUrl?: string;
  filename?: string;
  error?: string;
}

export const VideoEditorWorkspace: React.FC<VideoEditorWorkspaceProps> = ({
  projects,
  activeProjectId,
  onSelectProjectId,
  onProjectCreated,
  onProjectExported,
  onOpenLibraryItem,
}) => {
  const effectiveProjectId = activeProjectId || projects[0]?.id || null;
  const activeProjectRecord = useMemo(
    () => projects.find((p) => p.id === effectiveProjectId) || null,
    [projects, effectiveProjectId]
  );

  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<{ kind: 'info' | 'warn'; text: string } | null>(null);
  const [conflictState, setConflictState] = useState<{ serverUpdatedAt?: string } | null>(null);

  const [editor, setEditor] = useState<EditorState | null>(null);
  const [timing, setTiming] = useState<TimelineTimingJson | null>(null);

  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const historyIdxRef = useRef(-1);
  historyIdxRef.current = historyIndex;
  const [showHistoryMenu, setShowHistoryMenu] = useState(false);

  const [selectedClipIds, setSelectedClipIds] = useState<Set<string>>(new Set());
  const [clipboardClips, setClipboardClips] = useState<EditorClip[]>([]);

  const [playheadSec, setPlayheadSec] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [stopAtSec, setStopAtSec] = useState<number | null>(null);

  const [saveStatus, setSaveStatus] = useState<'saved' | 'dirty' | 'saving' | 'error' | 'conflict'>('saved');
  const dirtyRef = useRef(false);
  const latestEditorRef = useRef<EditorState | null>(null);
  const serverUpdatedAtRef = useRef<string | undefined>(undefined);

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [exportRes, setExportRes] = useState<ExportRes>('1080p');
  const [exportFps, setExportFps] = useState<ExportFps>(30);
  const [renderJob, setRenderJob] = useState<RenderJobStatus | null>(null);
  const [previewRenderUrl, setPreviewRenderUrl] = useState<string | null>(null);

  const [showShortcuts, setShowShortcuts] = useState(false);
  const [mobileBinOpen, setMobileBinOpen] = useState(false);
  const [mobilePropsOpen, setMobilePropsOpen] = useState(false);

  const [showImportVideoModal, setShowImportVideoModal] = useState(false);
  const [importVideoFile, setImportVideoFile] = useState<File | null>(null);
  const [importVideoTitle, setImportVideoTitle] = useState('');
  const [importExtractAudio, setImportExtractAudio] = useState(true);
  const [importingProject, setImportingProject] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const importWholeVideoRef = useRef<HTMLInputElement>(null);

  const handleImportWholeVideoProject = async (fileOverride?: File) => {
    const targetFile = fileOverride || importVideoFile;
    if (!targetFile) return;
    setImportError(null);
    setImportingProject(true);
    try {
      const qs = new URLSearchParams({
        filename: targetFile.name || 'imported_video.mp4',
        extractAudio: importExtractAudio ? '1' : '0',
      });
      if (importVideoTitle.trim()) qs.set('title', importVideoTitle.trim());
      const resp = await fetch(`/api/editor/create-from-video?${qs.toString()}`, {
        method: 'POST',
        headers: { 'Content-Type': targetFile.type || 'application/octet-stream' },
        body: targetFile,
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.project) {
        throw new Error(data?.error || 'Could not import video into Video Editor.');
      }
      setShowImportVideoModal(false);
      setImportVideoFile(null);
      setImportVideoTitle('');
      onProjectCreated?.(data.project as RenderProjectRecord);
      onSelectProjectId(data.project.id);
      showToast(`Imported "${data.project.title}" into Editor.`, 'info');
    } catch (err: unknown) {
      setImportError(err instanceof Error ? err.message : 'Failed to import video.');
    } finally {
      setImportingProject(false);
    }
  };

  const handleCreateBlankProject = async (orient: '16:9' | '9:16') => {
    setImportError(null);
    setImportingProject(true);
    try {
      const resp = await fetch('/api/editor/create-blank', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: `Blank Lesson (${orient})`,
          orientation: orient,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.project) {
        throw new Error(data?.error || 'Could not create blank timeline.');
      }
      setShowImportVideoModal(false);
      onProjectCreated?.(data.project as RenderProjectRecord);
      onSelectProjectId(data.project.id);
      showToast('Created blank timeline. Import video, voice audio, or TTS clips from the left bin.', 'info');
    } catch (err: unknown) {
      setImportError(err instanceof Error ? err.message : 'Failed to create blank timeline.');
    } finally {
      setImportingProject(false);
    }
  };

  const showToast = useCallback((text: string, kind: 'info' | 'warn' = 'warn') => {
    setToastMsg({ kind, text });
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const t = window.setTimeout(() => setToastMsg(null), 4200);
    return () => window.clearTimeout(t);
  }, [toastMsg]);

  const hydrateFromServer = useCallback(async (projId: string) => {
    setLoading(true);
    setLoadError(null);
    setConflictState(null);
    setIsPlaying(false);
    setPlayheadSec(0);
    setSelectedClipIds(new Set());
    setPreviewRenderUrl(null);
    setRenderJob(null);

    try {
      const res = await fetch(`/api/editor/project/${encodeURIComponent(projId)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not load project editor.');
      const clean = sanitizeEditorState(data.editor, projId);
      setEditor(clean);
      latestEditorRef.current = clean;
      serverUpdatedAtRef.current = clean.updatedAt;
      setTiming(data.timing || null);
      setHistory([
        {
          id: 'init',
          label: 'Initial Timeline',
          state: cloneEditorState(clean),
          timestamp: Date.now(),
        },
      ]);
      setHistoryIndex(0);
      historyIdxRef.current = 0;
      setSaveStatus('saved');
      dirtyRef.current = false;
    } catch (err: unknown) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load editor workspace.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!effectiveProjectId) {
      setEditor(null);
      setTiming(null);
      return;
    }
    void hydrateFromServer(effectiveProjectId);
  }, [effectiveProjectId, hydrateFromServer]);

  // Persist editor state with optimistic concurrency header (`expectedUpdatedAt`)
  const saveEditorToServer = useCallback(async (stateToSave: EditorState) => {
    setSaveStatus('saving');
    try {
      const resp = await fetch(`/api/editor/project/${encodeURIComponent(stateToSave.projectId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          editor: stateToSave,
          ...(serverUpdatedAtRef.current ? { expectedUpdatedAt: serverUpdatedAtRef.current } : {}),
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (resp.status === 409) {
        setSaveStatus('conflict');
        setConflictState({ serverUpdatedAt: data?.serverUpdatedAt });
        dirtyRef.current = false;
        return;
      }
      if (!resp.ok) {
        throw new Error(data?.error || 'Save failed');
      }
      if (data?.editor?.updatedAt) {
        serverUpdatedAtRef.current = data.editor.updatedAt;
      } else {
        serverUpdatedAtRef.current = stateToSave.updatedAt;
      }
      setConflictState(null);
      dirtyRef.current = false;
      setSaveStatus('saved');
    } catch (err: unknown) {
      setSaveStatus('error');
      showToast(err instanceof Error ? err.message : 'Autosave failed.', 'warn');
    }
  }, [showToast]);

  // Periodic 5-second autosave when dirty
  useEffect(() => {
    const id = window.setInterval(() => {
      if (dirtyRef.current && latestEditorRef.current) {
        void saveEditorToServer(latestEditorRef.current);
      }
    }, 5000);
    return () => window.clearInterval(id);
  }, [saveEditorToServer]);

  const applyLiveEditor = useCallback((next: EditorState) => {
    setEditor(next);
    latestEditorRef.current = next;
    dirtyRef.current = true;
    setSaveStatus('dirty');
  }, []);

  const commitEditor = useCallback(
    (next: EditorState, label: string, alreadySavedUpdatedAt?: string) => {
      const stamp = alreadySavedUpdatedAt || new Date().toISOString();
      const clean = sanitizeEditorState({ ...next, updatedAt: stamp }, next.projectId);
      setEditor(clean);
      latestEditorRef.current = clean;
      setHistory((prev) => {
        const sliced = prev.slice(0, historyIdxRef.current + 1);
        const appended = [
          ...sliced,
          {
            id: Math.random().toString(36).slice(2, 8),
            label,
            state: cloneEditorState(clean),
            timestamp: Date.now(),
          },
        ].slice(-MAX_UNDO_STEPS);
        const nextIdx = appended.length - 1;
        historyIdxRef.current = nextIdx;
        setHistoryIndex(nextIdx);
        return appended;
      });
      if (alreadySavedUpdatedAt) {
        serverUpdatedAtRef.current = alreadySavedUpdatedAt;
        setSaveStatus('saved');
        dirtyRef.current = false;
      } else {
        dirtyRef.current = true;
        void saveEditorToServer(clean);
      }
    },
    [saveEditorToServer]
  );

  const handleUndo = useCallback(() => {
    if (historyIndex <= 0) return;
    const targetIdx = historyIndex - 1;
    const entry = history[targetIdx];
    if (!entry) return;
    const restored = cloneEditorState(entry.state);
    setHistoryIndex(targetIdx);
    historyIdxRef.current = targetIdx;
    setEditor(restored);
    latestEditorRef.current = restored;
    void saveEditorToServer(restored);
  }, [history, historyIndex, saveEditorToServer]);

  const handleRedo = useCallback(() => {
    if (historyIndex >= history.length - 1) return;
    const targetIdx = historyIndex + 1;
    const entry = history[targetIdx];
    if (!entry) return;
    const restored = cloneEditorState(entry.state);
    setHistoryIndex(targetIdx);
    historyIdxRef.current = targetIdx;
    setEditor(restored);
    latestEditorRef.current = restored;
    void saveEditorToServer(restored);
  }, [history, historyIndex, saveEditorToServer]);

  const jumpToHistoryIndex = (idx: number) => {
    const entry = history[idx];
    if (!entry) return;
    const restored = cloneEditorState(entry.state);
    setHistoryIndex(idx);
    historyIdxRef.current = idx;
    setEditor(restored);
    latestEditorRef.current = restored;
    setShowHistoryMenu(false);
    void saveEditorToServer(restored);
  };

  // Playback RAF Clock Loop (supports 1x playback & J/K/L shuttle)
  useEffect(() => {
    if (!isPlaying || !editor) return;
    let rafId = 0;
    let lastTs = performance.now();
    const maxDur = getTimelineEndSec(editor) - 2;

    const tick = (now: number) => {
      const dt = (now - lastTs) / 1000;
      lastTs = now;
      setPlayheadSec((prev) => {
        const next = prev + dt * playbackRate;
        if (stopAtSec !== null && next >= stopAtSec) {
          setIsPlaying(false);
          setStopAtSec(null);
          return stopAtSec;
        }
        if (next <= 0 && playbackRate < 0) {
          setIsPlaying(false);
          return 0;
        }
        if (next >= maxDur && playbackRate > 0) {
          setIsPlaying(false);
          return maxDur;
        }
        return Math.max(0, next);
      });
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, playbackRate, editor, stopAtSec]);

  const handleTogglePlay = useCallback(() => {
    setStopAtSec(null);
    setPlaybackRate(1);
    setIsPlaying((p) => !p);
  }, []);

  const handleStepFrame = useCallback((dir: -1 | 1) => {
    setIsPlaying(false);
    setPlayheadSec((prev) => Number(Math.max(0, prev + dir * (1 / 30)).toFixed(3)));
  }, []);

  const handleSplitAtPlayhead = useCallback(() => {
    if (!editor) return;
    const candidates =
      selectedClipIds.size > 0
        ? editor.clips.filter((c) => selectedClipIds.has(c.id))
        : editor.clips.filter(
            (c) => playheadSec >= c.startSec && playheadSec <= c.startSec + getClipTimelineDuration(c)
          );

    if (candidates.length === 0) {
      showToast('Place the playhead over a clip (or select a clip) to split.', 'warn');
      return;
    }

    let nextState = editor;
    let didSplit = false;
    let lastError = '';
    for (const target of candidates) {
      const res = splitClipClient(nextState, target.id, playheadSec);
      if (res.editor) {
        nextState = res.editor;
        didSplit = true;
      } else if (res.error) {
        lastError = res.error;
      }
    }
    if (didSplit) {
      commitEditor(nextState, 'Split Clip at Playhead');
    } else if (lastError) {
      showToast(lastError, 'warn');
    }
  }, [editor, selectedClipIds, playheadSec, commitEditor, showToast]);

  const handleSplitAtMark = useCallback(() => {
    if (!editor) return;
    const candidates =
      selectedClipIds.size > 0
        ? editor.clips.filter((c) => selectedClipIds.has(c.id))
        : editor.clips.filter(
            (c) => playheadSec >= c.startSec && playheadSec <= c.startSec + getClipTimelineDuration(c)
          );
    const target = candidates[0];
    if (!target) {
      showToast('Select a clip or move the playhead inside a clip to split at a mark.', 'warn');
      return;
    }
    const res = splitClipAtMarkClient(editor, target.id, playheadSec);
    if ('error' in res) {
      showToast(res.error, 'warn');
      return;
    }
    setPlayheadSec(res.splitAtSec);
    commitEditor(res.editor, `Split at ${res.marker.label}`);
    showToast(`Split "${target.label}" at ${res.marker.label} (${res.splitAtSec.toFixed(2)}s)`, 'info');
  }, [editor, selectedClipIds, playheadSec, commitEditor, showToast]);

  const handleAddMarker = useCallback(() => {
    if (!editor) return;
    const { state: next, marker } = createMarkerAtTime(editor, playheadSec);
    commitEditor(next, `Add ${marker.label}`);
  }, [editor, playheadSec, commitEditor]);

  const handleDeleteSelection = useCallback(
    (ripple: boolean) => {
      if (!editor || selectedClipIds.size === 0) return;
      const next = deleteClipsFromState(editor, selectedClipIds, ripple);
      if (next !== editor) {
        setSelectedClipIds(new Set());
        commitEditor(next, ripple ? 'Ripple Cut' : 'Delete Clips');
      }
    },
    [editor, selectedClipIds, commitEditor]
  );

  const handleCutEdgeAtPlayhead = useCallback(
    (edge: 'left' | 'right') => {
      if (!editor) return;
      const candidates =
        selectedClipIds.size > 0
          ? editor.clips.filter((c) => selectedClipIds.has(c.id))
          : editor.clips.filter(
              (c) => playheadSec >= c.startSec && playheadSec <= c.startSec + getClipTimelineDuration(c)
            );
      if (candidates.length === 0) {
        showToast('Place the playhead inside a clip (or select a clip) to cut it.', 'warn');
        return;
      }
      let nextState = editor;
      let didCut = false;
      let lastError = '';
      for (const target of candidates) {
        const res = trimClipEdgeToPlayheadClient(nextState, target.id, edge, playheadSec);
        if (res.editor) {
          nextState = res.editor;
          didCut = true;
        } else if (res.error) {
          lastError = res.error;
        }
      }
      if (didCut) {
        commitEditor(nextState, edge === 'left' ? 'Cut Left to Playhead' : 'Cut Right from Playhead');
      } else if (lastError) {
        showToast(lastError, 'warn');
      }
    },
    [editor, selectedClipIds, playheadSec, commitEditor, showToast]
  );

  const handleZoomToFit = useCallback(() => {
    if (!editor) return;
    const totalDur = Math.max(8, getTimelineEndSec(editor) - 3);
    commitEditor(
      {
        ...editor,
        settings: {
          ...editor.settings,
          zoomPxPerSec: clampEditorNumber(780 / totalDur, 10, 220, 44),
        },
      },
      'Zoom Timeline to Fit'
    );
  }, [editor, commitEditor]);

  const handleZoomToSelection = useCallback(() => {
    if (!editor) return;
    const sel = editor.clips.filter((c) => selectedClipIds.has(c.id));
    if (sel.length === 0) {
      handleZoomToFit();
      return;
    }
    const minStart = Math.min(...sel.map((c) => c.startSec));
    const maxEnd = Math.max(...sel.map((c) => c.startSec + getClipTimelineDuration(c)));
    const span = Math.max(1.5, maxEnd - minStart + 1.0);
    setPlayheadSec(minStart);
    commitEditor(
      {
        ...editor,
        settings: {
          ...editor.settings,
          zoomPxPerSec: clampEditorNumber(680 / span, 12, 240, 60),
        },
      },
      'Zoom to Selection'
    );
  }, [editor, selectedClipIds, handleZoomToFit, commitEditor]);

  // Backend Action Wrappers
  const handleAutoAlign = async () => {
    if (!editor) return;
    setBusyAction('align');
    try {
      const resp = await fetch('/api/editor/auto-align', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId: editor.projectId, editor }),
      });
      const data = await resp.json();
      if (!resp.ok || !data?.editor) throw new Error(data?.error || 'Auto-align failed.');
      commitEditor(data.editor, 'Auto-Align Voice & Marks', data.editor.updatedAt);
      showToast('Voice clips aligned to per-sentence script marks.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Auto-align failed.', 'warn');
    } finally {
      setBusyAction(null);
    }
  };

  const handleFitSceneToVoice = async (clipId: string, mode: EditorExtendMode) => {
    if (!editor) return;
    setBusyAction('fit');
    try {
      const resp = await fetch('/api/editor/fit-scene-to-voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId: editor.projectId, clipId, mode, editor }),
      });
      const data = await resp.json();
      if (!resp.ok || !data?.editor) throw new Error(data?.error || 'Failed to fit scene.');
      commitEditor(data.editor, `Fit Scene (${mode})`, data.editor.updatedAt);
    } finally {
      setBusyAction(null);
    }
  };

  const handleFitSceneToSentence = async (clipId: string) => {
    if (!editor) return;
    setBusyAction('fit');
    try {
      const resp = await fetch('/api/editor/fit-to-sentence', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId: editor.projectId, clipId, nearTimelineSec: playheadSec, editor }),
      });
      const data = await resp.json();
      if (!resp.ok || !data?.editor) throw new Error(data?.error || 'Failed to fit segment to sentence.');
      commitEditor(data.editor, 'Fit Segment to Sentence', data.editor.updatedAt);
      showToast(`Adjusted segment speed ramp to ${Number(data.segmentSpeed).toFixed(2)}x.`, 'info');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRegenerateVoiceClip = async (opts: {
    clipId: string;
    text: string;
    voiceName?: string;
    voiceLanguage?: 'English' | 'Nepali';
    voiceSpeed?: number;
    voiceEngine?: VoiceEngineId;
  }) => {
    if (!editor) return;
    setBusyAction('regen');
    try {
      const resp = await fetch('/api/voiceblocks/regenerate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: editor.projectId,
          editor,
          ...opts,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data?.editor) throw new Error(data?.error || 'Failed to regenerate voice.');
      commitEditor(data.editor, 'Regenerate Voice Sentence', data.editor.updatedAt);
      showToast('Voice sentence regenerated.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Voice regeneration failed.', 'warn');
    } finally {
      setBusyAction(null);
    }
  };

  const startRenderComposition = async (isPreview: boolean) => {
    if (!editor) return;
    try {
      const endpoint = isPreview ? '/api/editor/render-preview' : '/api/editor/export';
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: editor.projectId,
          resolution: isPreview ? '540p' : exportRes,
          ...(isPreview ? {} : { fps: exportFps }),
          watermark: activeProjectRecord?.watermark,
          editor,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data?.job) throw new Error(data?.error || 'Failed to start render.');
      setRenderJob(data.job);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not start FFmpeg job.', 'warn');
    }
  };

  // Poll preview/export FFmpeg job
  useEffect(() => {
    if (!renderJob || renderJob.status === 'completed' || renderJob.status === 'failed' || renderJob.status === 'cancelled') {
      return;
    }
    const timer = window.setInterval(async () => {
      try {
        const res = await fetch(`/api/editor/render-job/${encodeURIComponent(renderJob.renderJobId)}`);
        if (!res.ok) return;
        const data = (await res.json()) as { job: RenderJobStatus };
        if (data?.job) {
          setRenderJob(data.job);
          if (data.job.status === 'completed' && data.job.videoUrl) {
            if (data.job.isPreview) {
              setPreviewRenderUrl(data.job.videoUrl);
            } else if (editor && data.job.filename) {
              onProjectExported?.({
                projectId: editor.projectId,
                videoUrl: data.job.videoUrl,
                filename: data.job.filename,
              });
            }
          }
        }
      } catch {
        // transient poll hiccup
      }
    }, 900);
    return () => window.clearInterval(timer);
  }, [renderJob, editor, onProjectExported]);

  const handleCancelRenderJob = async () => {
    if (!renderJob) return;
    await fetch(`/api/editor/render-job/${encodeURIComponent(renderJob.renderJobId)}/cancel`, {
      method: 'POST',
    }).catch(() => {});
  };

  // Camtasia + v14 Keyboard Shortcuts
  useEffect(() => {
    if (!editor) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === '?' && !isInput) {
        e.preventDefault();
        setShowShortcuts((s) => !s);
        return;
      }
      if (isInput) return;

      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (mod && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if (mod && key === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (mod && key === 'c') {
        e.preventDefault();
        const copied = editor.clips.filter((c) => selectedClipIds.has(c.id));
        if (copied.length > 0) setClipboardClips(copied);
        return;
      }
      if (mod && key === 'x') {
        e.preventDefault();
        const copied = editor.clips.filter((c) => selectedClipIds.has(c.id) && !c.locked);
        if (copied.length > 0) {
          setClipboardClips(copied);
          handleDeleteSelection(false);
        }
        return;
      }
      if (mod && key === 'v') {
        e.preventDefault();
        if (clipboardClips.length > 0) {
          const { state: next, newIds } = duplicateOrPasteClips(editor, clipboardClips, playheadSec);
          setSelectedClipIds(new Set(newIds));
          commitEditor(next, 'Paste Clips');
        }
        return;
      }
      if (mod && key === 'd') {
        e.preventDefault();
        const sel = editor.clips.filter((c) => selectedClipIds.has(c.id));
        if (sel.length > 0) {
          const maxEnd = Math.max(...sel.map((c) => c.startSec + getClipTimelineDuration(c)));
          const { state: next, newIds } = duplicateOrPasteClips(editor, sel, maxEnd + 0.1);
          setSelectedClipIds(new Set(newIds));
          commitEditor(next, 'Duplicate Clips');
        }
        return;
      }
      if (mod && key === 'g') {
        e.preventDefault();
        const next = toggleGroupSelection(editor, selectedClipIds, !e.shiftKey);
        if (next !== editor) commitEditor(next, e.shiftKey ? 'Ungroup Clips' : 'Group Clips');
        return;
      }
      if (e.shiftKey && !mod && key === 's') {
        e.preventDefault();
        handleSplitAtMark();
        return;
      }
      if (key === 'b') {
        e.preventDefault();
        handleSplitAtPlayhead();
        return;
      }
      if (e.key === '[') {
        e.preventDefault();
        handleCutEdgeAtPlayhead('left');
        return;
      }
      if (e.key === ']') {
        e.preventDefault();
        handleCutEdgeAtPlayhead('right');
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
        return;
      }
      if (key === 'j') {
        e.preventDefault();
        setStopAtSec(null);
        setPlaybackRate((r) => (r < 0 ? Math.max(-4, r * 2) : -1));
        setIsPlaying(true);
        return;
      }
      if (key === 'k') {
        e.preventDefault();
        setIsPlaying(false);
        setPlaybackRate(1);
        return;
      }
      if (key === 'l') {
        e.preventDefault();
        setStopAtSec(null);
        setPlaybackRate((r) => (isPlaying && r > 0 ? Math.min(4, r * 2) : 1));
        setIsPlaying(true);
        return;
      }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        const dir = e.key === 'ArrowLeft' ? -1 : 1;
        if (e.altKey && selectedClipIds.size > 0) {
          const step = e.shiftKey ? 1.0 : 0.1;
          const next = nudgeClipsInState(editor, selectedClipIds, dir * step);
          commitEditor(next, 'Nudge Clips');
        } else {
          handleStepFrame(dir);
        }
        return;
      }
      if (e.key === 'Home') {
        e.preventDefault();
        setIsPlaying(false);
        setPlayheadSec(0);
        return;
      }
      if (e.key === 'End') {
        e.preventDefault();
        setIsPlaying(false);
        setPlayheadSec(Math.max(0, getTimelineEndSec(editor) - 4));
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        handleDeleteSelection(e.shiftKey);
        return;
      }
      if (key === 'm') {
        e.preventDefault();
        handleAddMarker();
        return;
      }
      if (key === 's' && !mod && !e.shiftKey) {
        e.preventDefault();
        commitEditor(
          { ...editor, settings: { ...editor.settings, snapEnabled: !editor.settings.snapEnabled } },
          'Toggle Snap'
        );
        return;
      }
      if (key === 'z' && !mod) {
        e.preventDefault();
        if (e.shiftKey) handleZoomToFit();
        else handleZoomToSelection();
        return;
      }
      if (e.key === '=' || e.key === '+') {
        e.preventDefault();
        commitEditor(
          {
            ...editor,
            settings: {
              ...editor.settings,
              zoomPxPerSec: Math.min(240, Number((editor.settings.zoomPxPerSec * 1.25).toFixed(1))),
            },
          },
          'Zoom Timeline In'
        );
        return;
      }
      if (e.key === '-') {
        e.preventDefault();
        commitEditor(
          {
            ...editor,
            settings: {
              ...editor.settings,
              zoomPxPerSec: Math.max(10, Number((editor.settings.zoomPxPerSec * 0.8).toFixed(1))),
            },
          },
          'Zoom Timeline Out'
        );
        return;
      }
      if (e.key === '\\') {
        e.preventDefault();
        handleZoomToFit();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    editor,
    selectedClipIds,
    clipboardClips,
    playheadSec,
    isPlaying,
    handleUndo,
    handleRedo,
    handleDeleteSelection,
    handleSplitAtPlayhead,
    handleCutEdgeAtPlayhead,
    handleSplitAtMark,
    handleZoomToFit,
    handleZoomToSelection,
    handleTogglePlay,
    handleStepFrame,
    handleAddMarker,
    commitEditor,
  ]);

  if (projects.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 sm:p-10">
        <div className="mx-auto max-w-xl text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-700">
            <Film className="h-6 w-6" />
          </div>
          <h3 className="mt-3 text-lg font-bold text-slate-900">
            Video Editor Ready — Import a Video or Start Blank
          </h3>
          <p className="mt-1.5 text-sm text-slate-600">
            You do not need to render anything first. Import an MP4 you already rendered (or any lesson video), cut sections out, add voice narration (audio file or TTS), overlays, and export with your watermark.
          </p>
        </div>

        <input
          ref={importWholeVideoRef}
          type="file"
          accept=".mp4,.mov,.webm,.mkv,.avi,video/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) {
              setImportVideoFile(f);
              if (!importVideoTitle.trim()) {
                setImportVideoTitle(f.name.replace(/\.[^.]+$/, ''));
              }
            }
            e.target.value = '';
          }}
        />

        <div className="mx-auto mt-6 max-w-lg space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-5">
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700">
              1. Pick Video File (.mp4, .mov, .webm)
            </label>
            <button
              type="button"
              disabled={importingProject}
              onClick={() => importWholeVideoRef.current?.click()}
              className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 bg-white px-4 py-4 text-sm font-medium text-slate-700 hover:border-blue-400 hover:bg-blue-50/40 disabled:opacity-50 cursor-pointer"
            >
              <Upload className="h-4 w-4 text-blue-700" />
              <span>{importVideoFile ? importVideoFile.name : 'Choose Rendered Video File from Computer'}</span>
            </button>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700">
              Lesson Title (optional)
            </label>
            <input
              type="text"
              placeholder="e.g. Linear Programming Part 3"
              value={importVideoTitle}
              onChange={(e) => setImportVideoTitle(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={importExtractAudio}
              onChange={(e) => setImportExtractAudio(e.target.checked)}
            />
            <span>Keep existing audio from video on Voice track (uncheck to add fresh narration)</span>
          </label>

          {importError && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {importError}
            </p>
          )}

          <div className="flex flex-col sm:flex-row gap-2 pt-1">
            <button
              type="button"
              disabled={!importVideoFile || importingProject}
              onClick={() => void handleImportWholeVideoProject()}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              {importingProject ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              <span>{importingProject ? 'Importing Video…' : 'Open Video in Editor'}</span>
            </button>
          </div>

          <div className="border-t border-slate-200 pt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span>Or start without a video yet:</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={importingProject}
                onClick={() => void handleCreateBlankProject('16:9')}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
              >
                Blank 16:9
              </button>
              <button
                type="button"
                disabled={importingProject}
                onClick={() => void handleCreateBlankProject('9:16')}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
              >
                Blank 9:16
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const renderPropertiesPanel = (closeMobile?: boolean) =>
    editor ? (
      <EditorPropertiesPanel
        editor={editor}
        playheadSec={playheadSec}
        selectedClipIds={selectedClipIds}
        busyAction={busyAction}
        onSplitAtPlayhead={handleSplitAtPlayhead}
        onCutLeftAtPlayhead={() => handleCutEdgeAtPlayhead('left')}
        onCutRightAtPlayhead={() => handleCutEdgeAtPlayhead('right')}
        onDeleteSelection={handleDeleteSelection}
        onUpdateClip={(clipId, patch, commit = true) => {
          const next: EditorState = {
            ...editor,
            clips: editor.clips.map((c) => (c.id === clipId ? { ...c, ...patch } : c)),
          };
          if (commit) commitEditor(next, 'Edit Clip Properties');
          else applyLiveEditor(next);
        }}
        onUpdateTrack={(trackId, patch: Partial<EditorTrack>) =>
          commitEditor(
            {
              ...editor,
              tracks: editor.tracks.map((t) => (t.id === trackId ? { ...t, ...patch } : t)),
            },
            `Update Track ${trackId}`
          )
        }
        onUpdateSettings={(patch) =>
          commitEditor(
            {
              ...editor,
              settings: { ...editor.settings, ...patch },
            },
            'Update Editor Settings'
          )
        }
        onFitSceneToVoice={handleFitSceneToVoice}
        onFitSceneToSentence={handleFitSceneToSentence}
        onFreezeFrameHere={(clipId, holdSec) => {
          const res = createFreezeFrameSplit(editor, clipId, playheadSec, holdSec);
          if ('error' in res) {
            showToast(res.error, 'warn');
            return;
          }
          commitEditor(res.editor, `Freeze Frame (${holdSec.toFixed(1)}s)`);
        }}
        onTrimSceneOverlap={(clipId, trimEndSec) => {
          const next = resolveSceneOverlapTrim(editor, clipId, trimEndSec);
          commitEditor(next, 'Trim Scene Overlap');
        }}
        onSetSceneCrossDissolve={(clipId, durationSec) => {
          const next = resolveSceneOverlapCrossDissolve(editor, clipId, durationSec);
          commitEditor(next, `Set Cross-Dissolve (${durationSec.toFixed(1)}s)`);
        }}
        onRegenerateVoiceClip={handleRegenerateVoiceClip}
        onImportScriptMarks={() => {
          const { state: next, addedCount } = importSceneMarksAsTeacherMarkers(editor);
          if (addedCount === 0) {
            showToast('All script marks are already imported or none exist.', 'info');
            return;
          }
          commitEditor(next, `Import ${addedCount} Script Marks`);
          showToast(`Imported ${addedCount} marker${addedCount === 1 ? '' : 's'} from script.`, 'info');
        }}
        onJumpToMarker={(m: EditorMarker) => {
          setIsPlaying(false);
          setPlayheadSec(m.timeSec);
          if (closeMobile) setMobilePropsOpen(false);
        }}
        onUpdateMarker={(markerId, patch) => {
          commitEditor(
            {
              ...editor,
              markers: editor.markers.map((m) => (m.id === markerId ? { ...m, ...patch } : m)),
            },
            'Update Marker'
          );
        }}
        onDeleteMarker={(markerId) => {
          commitEditor(
            {
              ...editor,
              markers: editor.markers.filter((m) => m.id !== markerId),
            },
            'Delete Marker'
          );
        }}
        onPlayClip={(clip) => {
          setPreviewRenderUrl(null);
          setPlayheadSec(clip.startSec);
          setPlaybackRate(1);
          setStopAtSec(clip.startSec + getClipTimelineDuration(clip));
          setIsPlaying(true);
          if (closeMobile) setMobilePropsOpen(false);
        }}
        onPlayFrom={(sec) => {
          setPreviewRenderUrl(null);
          setPlayheadSec(sec);
          setPlaybackRate(1);
          setStopAtSec(null);
          setIsPlaying(true);
          if (closeMobile) setMobilePropsOpen(false);
        }}
      />
    ) : null;

  return (
    <section className="flex flex-col rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
      {/* Top Studio Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <button
            type="button"
            aria-label="Open Media Bin"
            onClick={() => setMobileBinOpen(true)}
            className="lg:hidden rounded-lg border border-slate-300 bg-white p-1.5 text-slate-700 cursor-pointer"
            title="Open Media Bin"
          >
            <PanelLeft className="h-4 w-4" />
          </button>

          <select
            aria-label="Active editor project"
            value={effectiveProjectId || ''}
            onChange={(e) => onSelectProjectId(e.target.value)}
            className="max-w-[230px] truncate rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title} ({p.orientation})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => {
              setImportError(null);
              setShowImportVideoModal(true);
            }}
            title="Import a whole rendered video (MP4/MOV/WebM) or create a blank timeline"
            className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100 cursor-pointer whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Import Video</span>
          </button>

          {activeProjectRecord?.libraryItemId && (
            <button
              type="button"
              onClick={() =>
                onOpenLibraryItem?.(
                  activeProjectRecord.libraryItemId!,
                  activeProjectRecord.libraryVersionId
                )
              }
              title="Open source item & version history in Code Library"
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-800 hover:bg-indigo-100 cursor-pointer max-w-[240px]"
            >
              <BookOpen className="h-3 w-3 shrink-0" />
              <span className="truncate">
                From Library: {activeProjectRecord.libraryItemName || activeProjectRecord.title}
                {activeProjectRecord.libraryVersionId ? ' · History' : ''}
              </span>
            </button>
          )}

          <div className="flex items-center gap-1 border-l border-slate-200 pl-2 relative">
            <button
              type="button"
              aria-label="Undo"
              disabled={historyIndex <= 0}
              onClick={handleUndo}
              title="Undo (Ctrl+Z)"
              className="rounded p-1.5 text-slate-700 hover:bg-slate-200 disabled:opacity-35 cursor-pointer"
            >
              <Undo2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label="Redo"
              disabled={historyIndex >= history.length - 1}
              onClick={handleRedo}
              title="Redo (Ctrl+Shift+Z)"
              className="rounded p-1.5 text-slate-700 hover:bg-slate-200 disabled:opacity-35 cursor-pointer"
            >
              <Redo2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label="Toggle edit history"
              onClick={() => setShowHistoryMenu((s) => !s)}
              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap"
            >
              <History className="h-3 w-3" />
              <span>History ({history.length})</span>
              <ChevronDown className="h-3 w-3" />
            </button>

            {showHistoryMenu && (
              <div className="absolute top-full left-0 z-40 mt-1 max-h-60 w-56 overflow-y-auto rounded-lg border border-slate-200 bg-white p-1 shadow-lg">
                {history
                  .slice()
                  .reverse()
                  .map((h, revIdx) => {
                    const realIdx = history.length - 1 - revIdx;
                    return (
                      <button
                        key={h.id}
                        type="button"
                        onClick={() => jumpToHistoryIndex(realIdx)}
                        className={`flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-xs cursor-pointer ${
                          realIdx === historyIndex
                            ? 'bg-blue-50 font-semibold text-blue-800'
                            : 'text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <span className="truncate">{h.label}</span>
                        <span className="ml-2 font-mono text-[10px] text-slate-400">#{realIdx + 1}</span>
                      </button>
                    );
                  })}
              </div>
            )}
          </div>

          <span
            className={`text-[11px] font-mono whitespace-nowrap ${
              saveStatus === 'conflict' || saveStatus === 'error'
                ? 'text-red-700 font-semibold'
                : 'text-slate-500'
            }`}
          >
            {saveStatus === 'saving'
              ? 'Saving…'
              : saveStatus === 'dirty'
                ? 'Unsaved edits'
                : saveStatus === 'conflict'
                  ? 'Version conflict'
                  : saveStatus === 'error'
                    ? 'Save failed'
                    : 'Saved'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            aria-label="Auto-align voice clips to marks"
            disabled={!editor || busyAction === 'align'}
            onClick={() => void handleAutoAlign()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Wand2 className="h-3.5 w-3.5 text-blue-700" />
            <span>Auto-Align</span>
          </button>

          {previewRenderUrl ? (
            <button
              type="button"
              onClick={() => setPreviewRenderUrl(null)}
              className="rounded-lg border border-blue-300 bg-blue-50 px-2.5 py-1.5 text-xs font-medium text-blue-800 hover:bg-blue-100 cursor-pointer whitespace-nowrap"
            >
              Back to Live Canvas
            </button>
          ) : (
            <button
              type="button"
              disabled={!editor || (renderJob !== null && renderJob.status !== 'completed' && renderJob.status !== 'failed' && renderJob.status !== 'cancelled')}
              onClick={() => void startRenderComposition(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
              <span>FFmpeg Preview (540p)</span>
            </button>
          )}

          <select
            aria-label="Export resolution"
            value={exportRes}
            onChange={(e) => setExportRes(e.target.value as ExportRes)}
            className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-medium text-slate-800"
          >
            <option value="720p">720p HD</option>
            <option value="1080p">1080p Full HD</option>
            <option value="1440p">1440p 2K</option>
            <option value="4k">4K UHD</option>
          </select>

          <select
            aria-label="Export frame rate"
            value={exportFps}
            onChange={(e) => setExportFps(Number(e.target.value) === 60 ? 60 : 30)}
            className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-medium text-slate-800"
          >
            <option value={30}>30 fps</option>
            <option value={60}>60 fps (Smooth)</option>
          </select>

          <button
            type="button"
            disabled={!editor || (renderJob !== null && renderJob.status !== 'completed' && renderJob.status !== 'failed' && renderJob.status !== 'cancelled')}
            onClick={() => void startRenderComposition(false)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export MP4</span>
          </button>

          <button
            type="button"
            aria-label="Keyboard shortcuts"
            onClick={() => setShowShortcuts(true)}
            title="Keyboard shortcuts (?)"
            className="rounded-lg border border-slate-300 bg-white p-1.5 text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <Keyboard className="h-4 w-4" />
          </button>

          <button
            type="button"
            aria-label="Open Properties"
            onClick={() => setMobilePropsOpen(true)}
            className="lg:hidden rounded-lg border border-slate-300 bg-white p-1.5 text-slate-700 cursor-pointer"
            title="Open Properties"
          >
            <PanelRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Optimistic Concurrency Conflict Banner (409) */}
      {conflictState && effectiveProjectId && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-red-300 bg-red-50 px-4 py-2 text-xs text-red-900">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
            <span>
              A newer version of this timeline exists on the server ({conflictState.serverUpdatedAt || 'updated'}). Reload before saving further changes.
            </span>
          </div>
          <button
            type="button"
            onClick={() => void hydrateFromServer(effectiveProjectId)}
            className="inline-flex items-center gap-1 rounded border border-red-300 bg-white px-2.5 py-1 font-semibold text-red-800 hover:bg-red-100 cursor-pointer"
          >
            <RefreshCw className="h-3 w-3" />
            <span>Reload from Server</span>
          </button>
        </div>
      )}

      {/* Dismissible Friendly Toast for Failed / Info Actions */}
      {toastMsg && (
        <div
          role="status"
          className={`flex items-center justify-between gap-2 border-b px-4 py-2 text-xs ${
            toastMsg.kind === 'warn'
              ? 'border-amber-300 bg-amber-50 text-amber-950'
              : 'border-blue-200 bg-blue-50 text-blue-950'
          }`}
        >
          <span>{toastMsg.text}</span>
          <button type="button" onClick={() => setToastMsg(null)} className="underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* Active FFmpeg Preview / Export Banner */}
      {renderJob && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-blue-50/70 px-4 py-2 text-xs">
          <div className="flex items-center gap-2">
            {(renderJob.status === 'queued' || renderJob.status === 'rendering' || renderJob.status === 'finalising') && (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-700" />
            )}
            <span className="font-semibold text-slate-900">{renderJob.statusLabel}</span>
            <span className="font-mono text-slate-600 tabular-nums">{renderJob.percent}%</span>
            {renderJob.error && <span className="text-red-700">— {renderJob.error}</span>}
          </div>
          <div className="flex items-center gap-2">
            {(renderJob.status === 'queued' || renderJob.status === 'rendering' || renderJob.status === 'finalising') && (
              <button
                type="button"
                onClick={() => void handleCancelRenderJob()}
                className="inline-flex items-center gap-1 rounded border border-red-300 bg-white px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50 cursor-pointer"
              >
                <Square className="h-3 w-3" />
                <span>Cancel</span>
              </button>
            )}
            {renderJob.status === 'completed' && !renderJob.isPreview && renderJob.videoUrl && (
              <button
                type="button"
                onClick={() => void downloadMp4(renderJob.videoUrl!, renderJob.filename || 'edited_lesson.mp4')}
                className="inline-flex items-center gap-1 rounded bg-emerald-700 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download Exported MP4</span>
              </button>
            )}
          </div>
        </div>
      )}

      {loadError && (
        <div className="border-b border-red-200 bg-red-50 px-4 py-2 text-xs text-red-700 flex items-center justify-between">
          <span>{loadError}</span>
          <button type="button" onClick={() => setLoadError(null)} className="underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {loading || !editor ? (
        <div className="flex h-[520px] items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>Loading timeline clips & waveforms…</span>
        </div>
      ) : (() => {
        const renderMediaBin = (closeMobile?: boolean) => (
          <EditorMediaBin
            projectId={editor.projectId}
            editor={editor}
            timing={timing}
            clips={editor.clips}
            playheadSec={playheadSec}
            onJumpTo={(sec, selId) => {
              setIsPlaying(false);
              setPlayheadSec(sec);
              if (selId) setSelectedClipIds(new Set([selId]));
              if (closeMobile) setMobileBinOpen(false);
            }}
            onInsertVideoClip={(asset: UploadedVideoClipAsset, atSec: number, audioAsset) => {
              const uid = Math.random().toString(36).slice(2, 8);
              const startVal = Number(Math.max(0, atSec).toFixed(2));
              const newSceneClip: EditorClip = {
                id: `scene-imp-${uid}`,
                track: 'T1',
                kind: 'scene',
                label: asset.label,
                src: asset.src,
                mediaDurationSec: asset.durationSec,
                inSec: 0,
                outSec: asset.durationSec,
                startSec: startVal,
                speed: 1.0,
                holdSec: 0,
                extendMode: 'hold',
                gain: 1.0,
                fadeIn: 0,
                fadeOut: 0,
                locked: false,
                muted: false,
                thumbnailUrls: asset.thumbnailUrls,
                color: '#1E293B',
              };
              const addedClips: EditorClip[] = [newSceneClip];
              if (audioAsset) {
                addedClips.push({
                  id: `voice-vid-${uid}`,
                  track: 'T3',
                  kind: 'voice',
                  label: audioAsset.label,
                  src: audioAsset.src,
                  mediaDurationSec: audioAsset.durationSec,
                  inSec: 0,
                  outSec: audioAsset.durationSec,
                  startSec: startVal,
                  speed: 1.0,
                  holdSec: 0,
                  gain: 1.0,
                  fadeIn: 0.02,
                  fadeOut: 0.04,
                  locked: false,
                  muted: false,
                  waveformPeaks: audioAsset.waveformPeaks,
                  color: '#0284C7',
                });
              }
              setSelectedClipIds(new Set([newSceneClip.id]));
              commitEditor({ ...editor, clips: [...editor.clips, ...addedClips] }, `Import Video (${asset.label})`);
              showToast(`Added video clip "${asset.label}" to T1 at ${startVal.toFixed(1)}s.`, 'info');
              if (closeMobile) setMobileBinOpen(false);
            }}
            onInsertVoiceAudioClip={(asset, atSec, track) => {
              const newClip: EditorClip = {
                id: `voice-imp-${Math.random().toString(36).slice(2, 8)}`,
                track,
                kind: 'voice',
                label: asset.label,
                src: asset.src,
                mediaDurationSec: asset.durationSec,
                inSec: 0,
                outSec: asset.durationSec,
                startSec: Number(Math.max(0, atSec).toFixed(2)),
                speed: 1.0,
                holdSec: 0,
                gain: 1.0,
                fadeIn: 0.02,
                fadeOut: 0.04,
                locked: false,
                muted: false,
                waveformPeaks: asset.waveformPeaks,
                color: '#0D9488',
              };
              setSelectedClipIds(new Set([newClip.id]));
              commitEditor({ ...editor, clips: [...editor.clips, newClip] }, `Import Voice (${asset.label})`);
              showToast(`Imported voice "${asset.label}" onto ${track === 'T3_B' ? 'T3b' : 'T3'}.`, 'info');
              if (closeMobile) setMobileBinOpen(false);
            }}
            onVoiceTtsAdded={(nextEditor, createdClip) => {
              setSelectedClipIds(new Set([createdClip.id]));
              commitEditor(nextEditor, 'Add TTS Narration Clip', nextEditor.updatedAt);
              showToast(`Generated & added voice clip at ${createdClip.startSec.toFixed(1)}s.`, 'info');
              if (closeMobile) setMobileBinOpen(false);
            }}
            onInsertMusicClip={(asset, atSec) => {
              const newClip: EditorClip = {
                id: `music-${Math.random().toString(36).slice(2, 8)}`,
                track: 'T4',
                kind: 'music',
                label: asset.label,
                src: asset.src,
                mediaDurationSec: asset.durationSec,
                inSec: 0,
                outSec: asset.durationSec,
                startSec: Number(Math.max(0, atSec).toFixed(2)),
                speed: 1.0,
                holdSec: 0,
                gain: 0.45,
                fadeIn: 0.8,
                fadeOut: 1.2,
                locked: false,
                muted: false,
                waveformPeaks: asset.waveformPeaks,
              };
              setSelectedClipIds(new Set([newClip.id]));
              commitEditor({ ...editor, clips: [...editor.clips, newClip] }, `Add Music (${asset.label})`);
              if (closeMobile) setMobileBinOpen(false);
            }}
            onInsertAnnotationClip={(ann: EditorAnnotationData, label: string, atSec: number) => {
              const newClip: EditorClip = {
                id: `ann-${Math.random().toString(36).slice(2, 8)}`,
                track: 'T2',
                kind: 'annotation',
                label,
                mediaDurationSec: 4.0,
                inSec: 0,
                outSec: 4.0,
                startSec: Number(Math.max(0, atSec).toFixed(2)),
                speed: 1.0,
                holdSec: 0,
                gain: 1.0,
                fadeIn: 0,
                fadeOut: 0,
                locked: false,
                muted: false,
                annotation: ann,
              };
              setSelectedClipIds(new Set([newClip.id]));
              commitEditor({ ...editor, clips: [...editor.clips, newClip] }, `Add ${label}`);
              if (closeMobile) setMobileBinOpen(false);
            }}
          />
        );
        return (
        <>
          {/* 3-Column Upper Deck */}
          <div className="relative grid h-[470px] grid-cols-1 lg:grid-cols-[260px_1fr_300px]">
            <div className="hidden lg:block h-full overflow-hidden">
              {renderMediaBin(false)}
            </div>

            {mobileBinOpen && (
              <div className="fixed inset-0 z-50 flex lg:hidden bg-slate-900/40" onClick={() => setMobileBinOpen(false)}>
                <div className="h-full w-72 bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
                  {renderMediaBin(true)}
                </div>
              </div>
            )}

            {/* Center Canvas Preview */}
            <div className="h-full overflow-hidden">
              <EditorCanvasPreview
                editor={editor}
                orientation={activeProjectRecord?.orientation || timing?.orientation || '9:16'}
                colorPalette={activeProjectRecord?.colorPalette}
                watermark={activeProjectRecord?.watermark}
                playheadSec={playheadSec}
                isPlaying={isPlaying}
                playbackRate={playbackRate}
                selectedClipIds={selectedClipIds}
                previewVideoUrl={previewRenderUrl}
                onSelectClip={(id) => setSelectedClipIds(new Set([id]))}
                onUpdateAnnotation={(clipId, nextAnn, commit) => {
                  const next: EditorState = {
                    ...editor,
                    clips: editor.clips.map((c) => (c.id === clipId ? { ...c, annotation: nextAnn } : c)),
                  };
                  if (commit) commitEditor(next, 'Move/Resize Annotation');
                  else applyLiveEditor(next);
                }}
                onToggleZoom={() =>
                  commitEditor(
                    {
                      ...editor,
                      settings: {
                        ...editor.settings,
                        previewZoom: editor.settings.previewZoom === 'fit' ? '100' : 'fit',
                      },
                    },
                    'Toggle Canvas Zoom'
                  )
                }
                onToggleSafeArea={() =>
                  commitEditor(
                    {
                      ...editor,
                      settings: {
                        ...editor.settings,
                        safeAreaGuides: !editor.settings.safeAreaGuides,
                      },
                    },
                    'Toggle Safe Guides'
                  )
                }
              />
            </div>

            {/* Right Properties Panel (desktop + mobile drawer) */}
            <div className="hidden lg:block h-full overflow-hidden">{renderPropertiesPanel(false)}</div>

            {mobilePropsOpen && (
              <div className="fixed inset-0 z-50 flex justify-end lg:hidden bg-slate-900/40" onClick={() => setMobilePropsOpen(false)}>
                <div className="h-full w-80 bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
                  {renderPropertiesPanel(true)}
                </div>
              </div>
            )}
          </div>

          {/* Bottom Timeline */}
          <EditorTimeline
            editor={editor}
            playheadSec={playheadSec}
            isPlaying={isPlaying}
            selectedClipIds={selectedClipIds}
            onChangePlayhead={(sec) => {
              setIsPlaying(false);
              setStopAtSec(null);
              setPlayheadSec(sec);
            }}
            onTogglePlay={handleTogglePlay}
            onStepFrame={handleStepFrame}
            onSelectClips={setSelectedClipIds}
            onLivePreviewEditor={applyLiveEditor}
            onCommitEditor={(next, label) => commitEditor(next, label)}
            onSplitAtPlayhead={handleSplitAtPlayhead}
            onCutLeftAtPlayhead={() => handleCutEdgeAtPlayhead('left')}
            onCutRightAtPlayhead={() => handleCutEdgeAtPlayhead('right')}
            onDeleteSelection={handleDeleteSelection}
            onSplitAtMark={handleSplitAtMark}
            onAddMarker={handleAddMarker}
            onFixSyncWarning={(w: EditorSyncWarning) => {
              const fixed = fixSingleSyncWarningInState(editor, w);
              commitEditor(fixed, `Fix Sync (${w.kind})`);
            }}
            onZoomToSelection={handleZoomToSelection}
            onZoomToFit={handleZoomToFit}
            onUpdateTrack={(trackId, patch) =>
              commitEditor(
                {
                  ...editor,
                  tracks: editor.tracks.map((t) => (t.id === trackId ? { ...t, ...patch } : t)),
                },
                `Update Track ${trackId}`
              )
            }
            onUpdateSettings={(patch) =>
              commitEditor(
                {
                  ...editor,
                  settings: { ...editor.settings, ...patch },
                },
                'Update Timeline Settings'
              )
            }
          />
        </>
        );
      })()}

      {showImportVideoModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          onClick={() => !importingProject && setShowImportVideoModal(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Import Whole Video or Blank Timeline</h3>
              <button
                type="button"
                disabled={importingProject}
                onClick={() => setShowImportVideoModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <input
              ref={importWholeVideoRef}
              type="file"
              accept=".mp4,.mov,.webm,.mkv,.avi,video/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  setImportVideoFile(f);
                  if (!importVideoTitle.trim()) {
                    setImportVideoTitle(f.name.replace(/\.[^.]+$/, ''));
                  }
                }
                e.target.value = '';
              }}
            />

            <button
              type="button"
              disabled={importingProject}
              onClick={() => importWholeVideoRef.current?.click()}
              className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-4 text-xs font-medium text-slate-700 hover:border-blue-400 hover:bg-blue-50/40 disabled:opacity-50 cursor-pointer"
            >
              <Upload className="h-4 w-4 text-blue-700" />
              <span>{importVideoFile ? importVideoFile.name : 'Choose Video File (.mp4, .mov, .webm)'}</span>
            </button>

            <label className="block">
              <span className="text-xs font-medium text-slate-700">Project Title (optional)</span>
              <input
                type="text"
                placeholder="e.g. Quadratic Equations Full Lesson"
                value={importVideoTitle}
                onChange={(e) => setImportVideoTitle(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
              />
            </label>

            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={importExtractAudio}
                onChange={(e) => setImportExtractAudio(e.target.checked)}
              />
              <span>Keep existing audio from video on Voice track (uncheck to add fresh narration)</span>
            </label>

            {importError && <p className="text-xs text-red-600">{importError}</p>}

            <button
              type="button"
              disabled={!importVideoFile || importingProject}
              onClick={() => void handleImportWholeVideoProject()}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              {importingProject ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              <span>{importingProject ? 'Importing Video…' : 'Create Timeline from Video'}</span>
            </button>

            <div className="border-t border-slate-200 pt-3 flex items-center justify-between text-xs text-slate-600">
              <span>Or start empty:</span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={importingProject}
                  onClick={() => void handleCreateBlankProject('16:9')}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Blank 16:9
                </button>
                <button
                  type="button"
                  disabled={importingProject}
                  onClick={() => void handleCreateBlankProject('9:16')}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Blank 9:16
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <EditorShortcutsModal open={showShortcuts} onClose={() => setShowShortcuts(false)} />
    </section>
  );
};

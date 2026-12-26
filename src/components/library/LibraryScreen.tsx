import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  BookOpen,
  Check,
  Copy,
  Download,
  Film,
  FolderPlus,
  HardDriveDownload,
  History,
  Layers,
  LayoutTemplate,
  Loader2,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Star,
  Tag,
  Trash2,
  Upload,
  WifiOff,
} from 'lucide-react';
import {
  buildLibraryPythonFilename,
  CODE_LIBRARY_TRASH_RETENTION_DAYS,
  formatCodeItemSeriesBadge,
  scanCodeForSecrets,
  type CodeItem,
  type CodeLibraryCacheEntry,
  type CodeVersion,
  type LibrarySortOption,
  type SecretScanMatch,
} from '../../../shared/codeLibraryTypes';
import {
  buildLibraryExportUrl,
  bulkUpdateLibraryItems,
  createLibraryItem,
  deleteLibraryItem,
  duplicateLibraryItem,
  fetchLibraryItem,
  fetchLibraryList,
  LibraryApiError,
  loadLightweightLibraryCache,
  triggerLibraryBackup,
  untrashLibraryItem,
  updateLibraryItem,
  type LibraryListResponse,
} from './libraryApi';
import {
  LibraryImportModal,
  SaveOrEditLibraryModal,
  SecretKeyWarningModal,
  type SaveMetadataFormValues,
} from './LibraryModals';
import { VersionHistoryDrawer } from './VersionHistoryDrawer';

type LibrarySubView = 'all' | 'series' | 'templates' | 'trash';

interface LibraryScreenProps {
  currentEditorCode?: string;
  currentEditorScene?: string;
  currentEditorOrientation?: '16:9' | '9:16';
  activeLibraryItemId?: string | null;
  onOpenInCodeMode: (item: CodeItem, version: CodeVersion) => void;
  onOpenInEditor?: (item: CodeItem) => void;
  onRenderAgain: (item: CodeItem, version: CodeVersion) => void;
  onActiveItemChanged?: (item: CodeItem, version?: CodeVersion) => void;
  onActiveItemDeleted?: (itemId: string) => void;
}

export const LibraryScreen: React.FC<LibraryScreenProps> = ({
  currentEditorCode,
  currentEditorScene,
  currentEditorOrientation = '16:9',
  activeLibraryItemId,
  onOpenInCodeMode,
  onOpenInEditor,
  onRenderAgain,
  onActiveItemChanged,
  onActiveItemDeleted,
}) => {
  const [subView, setSubView] = useState<LibrarySubView>('all');
  const [query, setQuery] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('');
  const [seriesFilter, setSeriesFilter] = useState('');
  const [tagFilter, setTagFilter] = useState('');
  const [starredOnly, setStarredOnly] = useState(false);
  const [failedOnly, setFailedOnly] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [sortBy, setSortBy] = useState<LibrarySortOption>('recent');

  const [data, setData] = useState<LibraryListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [offlineCache, setOfflineCache] = useState<{
    entries: CodeLibraryCacheEntry[];
    savedAt: string | null;
  } | null>(null);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkValue, setBulkValue] = useState('');
  const [bulkMode, setBulkMode] = useState<'none' | 'tag' | 'series'>('none');
  const [bulkBusy, setBulkBusy] = useState(false);

  const [backingUp, setBackingUp] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);

  // Modals & Drawers
  const [historyItemId, setHistoryItemId] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [editModalState, setEditModalState] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    item?: CodeItem;
  }>({ open: false, mode: 'create' });
  const [savingMeta, setSavingMeta] = useState(false);
  const [metaError, setMetaError] = useState<string | null>(null);
  const [secretModal, setSecretModal] = useState<{
    open: boolean;
    matches: SecretScanMatch[];
    pendingValues?: SaveMetadataFormValues;
  }>({ open: false, matches: [] });

  const loadLibrary = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchLibraryList({
        query: subView === 'trash' ? query : query,
        classLevel: subView === 'trash' ? undefined : classFilter || undefined,
        subject: subView === 'trash' ? undefined : subjectFilter || undefined,
        series: subView === 'trash' ? undefined : seriesFilter || undefined,
        tag: subView === 'trash' ? undefined : tagFilter || undefined,
        starred: subView === 'all' && starredOnly ? true : undefined,
        failed: subView === 'all' && failedOnly ? true : undefined,
        archived: subView === 'trash' ? 'all' : showArchived ? true : false,
        templates: subView === 'templates' ? true : undefined,
        trashed: subView === 'trash' ? 'only' : 'exclude',
        sort: subView === 'series' ? 'name' : sortBy,
      });
      setData(res);
      setOfflineCache(null);
    } catch (err) {
      const cached = loadLightweightLibraryCache();
      setOfflineCache(cached);
      setErrorMsg(
        err instanceof Error
          ? `Server unreachable (${err.message}). Showing read-only cached list.`
          : 'Server unreachable. Showing read-only cached list.'
      );
    } finally {
      setLoading(false);
    }
  }, [
    subView,
    query,
    classFilter,
    subjectFilter,
    seriesFilter,
    tagFilter,
    starredOnly,
    failedOnly,
    showArchived,
    sortBy,
  ]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadLibrary();
    }, 120);
    return () => clearTimeout(timer);
  }, [loadLibrary]);

  const items = data?.items || [];

  const seriesGroups = useMemo(() => {
    const map = new Map<string, CodeItem[]>();
    for (const item of items) {
      const key = item.series.trim() || 'Standalone Lessons';
      const arr = map.get(key) || [];
      arr.push(item);
      map.set(key, arr);
    }
    const groups = Array.from(map.entries()).map(([seriesName, groupItems]) => {
      const sorted = [...groupItems].sort((a, b) => {
        const pa = a.partNo ?? 9999;
        const pb = b.partNo ?? 9999;
        if (pa !== pb) return pa - pb;
        return a.name.localeCompare(b.name);
      });
      return { seriesName, items: sorted };
    });
    groups.sort((a, b) => {
      if (a.seriesName === 'Standalone Lessons') return 1;
      if (b.seriesName === 'Standalone Lessons') return -1;
      return a.seriesName.localeCompare(b.seriesName);
    });
    return groups;
  }, [items]);

  const notifyTemp = (msg: string) => {
    setBannerMsg(msg);
    setTimeout(() => {
      setBannerMsg((cur) => (cur === msg ? null : cur));
    }, 4000);
  };

  const handleToggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleOpenCode = async (item: CodeItem, action: 'code' | 'render') => {
    setBusyItemId(item.id);
    setErrorMsg(null);
    try {
      const loaded = await fetchLibraryItem(item.id);
      if (!loaded.currentVersion) throw new Error('No code version found for this item.');
      if (action === 'code') onOpenInCodeMode(loaded.item, loaded.currentVersion);
      else onRenderAgain(loaded.item, loaded.currentVersion);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not open library item.');
    } finally {
      setBusyItemId(null);
    }
  };

  const handleCopyCode = async (item: CodeItem) => {
    setBusyItemId(item.id);
    try {
      const loaded = await fetchLibraryItem(item.id);
      const codeText = loaded.currentVersion?.code || '';
      if (!codeText) return;
      await navigator.clipboard.writeText(codeText);
      setCopiedId(item.id);
      setTimeout(() => setCopiedId((cur) => (cur === item.id ? null : cur)), 1600);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to copy code.');
    } finally {
      setBusyItemId(null);
    }
  };

  const handleDownloadPy = async (item: CodeItem) => {
    setBusyItemId(item.id);
    try {
      const loaded = await fetchLibraryItem(item.id);
      const codeText = loaded.currentVersion?.code || '';
      const filename = buildLibraryPythonFilename({
        name: item.name,
        series: item.series,
        partNo: item.partNo,
      });
      const blob = new Blob([codeText], { type: 'text/x-python;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Download failed.');
    } finally {
      setBusyItemId(null);
    }
  };

  const handleToggleStar = async (item: CodeItem) => {
    try {
      const res = await updateLibraryItem(item.id, { starred: !item.starred });
      setData((prev) =>
        prev
          ? {
              ...prev,
              items: prev.items.map((x) => (x.id === item.id ? res.item : x)),
            }
          : prev
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update star.');
    }
  };

  const handleToggleTemplate = async (item: CodeItem) => {
    try {
      const res = await updateLibraryItem(item.id, { isTemplate: !item.isTemplate });
      notifyTemp(res.item.isTemplate ? `Saved "${res.item.name}" as a template.` : `Removed template flag from "${res.item.name}".`);
      void loadLibrary();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to toggle template.');
    }
  };

  const handleArchive = async (item: CodeItem) => {
    try {
      await updateLibraryItem(item.id, { archived: !item.archived });
      notifyTemp(item.archived ? `Restored "${item.name}" from archive.` : `Archived "${item.name}".`);
      void loadLibrary();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update archive status.');
    }
  };

  const handleDuplicate = async (item: CodeItem, asNextPart = false) => {
    setBusyItemId(item.id);
    try {
      const nextPart =
        asNextPart && item.partNo != null
          ? item.partNo + 1
          : asNextPart
          ? 2
          : undefined;
      const newName = asNextPart
        ? item.series
          ? `${item.series} Part ${nextPart}`
          : `${item.name} (Part ${nextPart})`
        : undefined;
      const created = await duplicateLibraryItem(item.id, {
        newName,
        newPartNo: nextPart,
        clearTemplate: asNextPart,
      });
      notifyTemp(`Created "${created.item.name}".`);
      void loadLibrary();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Duplicate failed.');
    } finally {
      setBusyItemId(null);
    }
  };

  const handleMoveToTrash = async (item: CodeItem) => {
    setBusyItemId(item.id);
    try {
      await deleteLibraryItem(item.id, false);
      if (activeLibraryItemId === item.id) {
        onActiveItemDeleted?.(item.id);
      }
      notifyTemp(`Moved "${item.name}" to Trash (auto-purged after ${CODE_LIBRARY_TRASH_RETENTION_DAYS} days).`);
      void loadLibrary();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to move item to Trash.');
    } finally {
      setBusyItemId(null);
    }
  };

  const handleUntrash = async (item: CodeItem) => {
    setBusyItemId(item.id);
    try {
      await untrashLibraryItem(item.id);
      notifyTemp(`Restored "${item.name}" from Trash.`);
      void loadLibrary();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Restore from Trash failed.');
    } finally {
      setBusyItemId(null);
    }
  };

  const handleDeleteForever = async (item: CodeItem) => {
    setBusyItemId(item.id);
    try {
      await deleteLibraryItem(item.id, true);
      if (activeLibraryItemId === item.id) {
        onActiveItemDeleted?.(item.id);
      }
      notifyTemp(`Permanently deleted "${item.name}".`);
      void loadLibrary();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Permanent delete failed.');
    } finally {
      setBusyItemId(null);
    }
  };

  const handleBackupNow = async () => {
    setBackingUp(true);
    try {
      const res = await triggerLibraryBackup();
      notifyTemp(`Backup snapshot saved (${res.totalBackups} backup${res.totalBackups === 1 ? '' : 's'} kept).`);
      void loadLibrary();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Backup failed.');
    } finally {
      setBackingUp(false);
    }
  };

  const handleBulkRun = async (
    action: 'add-tag' | 'set-series' | 'archive' | 'unarchive',
    val?: string
  ) => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    setBulkBusy(true);
    try {
      const res = await bulkUpdateLibraryItems(ids, action, val);
      notifyTemp(`Updated ${res.updatedCount} item${res.updatedCount === 1 ? '' : 's'}.`);
      setBulkMode('none');
      setBulkValue('');
      setSelectedIds(new Set());
      void loadLibrary();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Bulk action failed.');
    } finally {
      setBulkBusy(false);
    }
  };

  const submitSaveModal = async (values: SaveMetadataFormValues, maskSecrets = false) => {
    setSavingMeta(true);
    setMetaError(null);
    try {
      if (editModalState.mode === 'create') {
        const codeToSave = currentEditorCode?.trim() || 'from manim import *\n\nclass MainScene(Scene):\n    def construct(self):\n        pass\n';
        if (!maskSecrets) {
          const scan = scanCodeForSecrets(codeToSave);
          if (scan.hasSecrets) {
            setSavingMeta(false);
            setSecretModal({ open: true, matches: scan.matches, pendingValues: values });
            return;
          }
        }
        const created = await createLibraryItem({
          ...values,
          code: codeToSave,
          sceneClassName: currentEditorScene || undefined,
          orientation: currentEditorOrientation,
          source: 'pasted',
          label: 'manual',
          maskSecrets,
        });
        setEditModalState({ open: false, mode: 'create' });
        setSecretModal({ open: false, matches: [] });
        onActiveItemChanged?.(created.item, created.version);
        notifyTemp(`Saved "${created.item.name}" to Library.`);
        void loadLibrary();
      } else if (editModalState.item) {
        const res = await updateLibraryItem(editModalState.item.id, values);
        setEditModalState({ open: false, mode: 'edit' });
        if (activeLibraryItemId === res.item.id) {
          onActiveItemChanged?.(res.item);
        }
        notifyTemp(`Updated details for "${res.item.name}".`);
        void loadLibrary();
      }
    } catch (err) {
      if (err instanceof LibraryApiError && err.code === 'SECRET_DETECTED' && err.matches) {
        setSecretModal({ open: true, matches: err.matches, pendingValues: values });
      } else {
        setMetaError(err instanceof Error ? err.message : 'Could not save library item.');
      }
    } finally {
      setSavingMeta(false);
    }
  };

  const renderItemCard = (item: CodeItem) => {
    const seriesBadge = formatCodeItemSeriesBadge(item);
    const isTrashed = Boolean(item.deletedAt);
    const isBusy = busyItemId === item.id;
    const isSelected = selectedIds.has(item.id);
    const latestVerNum = item.versions[item.versions.length - 1]?.versionNumber || 1;
    const isActiveInEditor = activeLibraryItemId === item.id;

    return (
      <div
        key={item.id}
        className={`flex flex-col justify-between rounded-xl border bg-white p-4 transition-shadow hover:shadow-sm ${
          isActiveInEditor
            ? 'border-indigo-400 ring-1 ring-indigo-200'
            : isSelected
            ? 'border-indigo-300 bg-indigo-50/20'
            : 'border-slate-200'
        }`}
      >
        <div>
          {/* Top row: checkbox + status dot + name + star */}
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2 min-w-0">
              {!isTrashed && (
                <input
                  type="checkbox"
                  aria-label={`Select ${item.name}`}
                  checked={isSelected}
                  onChange={() => handleToggleSelect(item.id)}
                  className="mt-1 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                />
              )}
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span
                    title={
                      item.lastRenderStatus === 'success'
                        ? 'Last render succeeded'
                        : item.lastRenderStatus === 'failed'
                        ? 'Last render failed'
                        : 'Never rendered'
                    }
                    className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                      item.lastRenderStatus === 'success'
                        ? 'bg-emerald-500'
                        : item.lastRenderStatus === 'failed'
                        ? 'bg-red-500'
                        : 'bg-slate-300'
                    }`}
                  />
                  <h4 className="text-sm font-semibold text-slate-900 break-words">
                    {item.name}
                  </h4>
                  {isActiveInEditor && (
                    <span className="rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                      Open
                    </span>
                  )}
                  {item.isTemplate && (
                    <span className="rounded border border-violet-200 bg-violet-50 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700">
                      Template
                    </span>
                  )}
                  {item.archived && (
                    <span className="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                      Archived
                    </span>
                  )}
                </div>

                {seriesBadge && (
                  <div className="mt-0.5 text-xs font-medium text-indigo-700">
                    {seriesBadge}
                  </div>
                )}
              </div>
            </div>

            {!isTrashed && (
              <button
                type="button"
                onClick={() => handleToggleStar(item)}
                title={item.starred ? 'Unstar' : 'Star'}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 cursor-pointer shrink-0"
              >
                <Star
                  className={`h-4 w-4 ${
                    item.starred ? 'text-amber-500 fill-amber-400' : 'text-slate-400'
                  }`}
                />
              </button>
            )}
          </div>

          {/* Class, topic & tags */}
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-medium text-slate-700">
              {item.classLevel}
            </span>
            {item.topic && (
              <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-slate-700 truncate max-w-[180px]">
                {item.topic}
              </span>
            )}
            <span className="rounded border border-slate-200 bg-white px-2 py-0.5 text-slate-600">
              {item.orientation} · v{latestVerNum}
            </span>
            {item.tags.slice(0, 3).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTagFilter((cur) => (cur === t ? '' : t))}
                className="rounded border border-indigo-100 bg-indigo-50/60 px-2 py-0.5 text-indigo-700 hover:bg-indigo-100 cursor-pointer"
              >
                #{t}
              </button>
            ))}
            {item.tags.length > 3 && (
              <span className="text-[11px] text-slate-500">+{item.tags.length - 3} more</span>
            )}
          </div>

          {/* Notes or failed error summary */}
          {item.notes && (
            <p className="mt-2 text-xs text-slate-600 line-clamp-2">{item.notes}</p>
          )}
          {item.lastRenderStatus === 'failed' && item.lastRenderError && (
            <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] text-red-700">
              <span className="truncate">Last render failed: {item.lastRenderError}</span>
              <button
                type="button"
                onClick={() => setHistoryItemId(item.id)}
                className="shrink-0 font-semibold underline hover:text-red-900 cursor-pointer"
              >
                Recover
              </button>
            </div>
          )}

          {/* Meta stats + mini video badge */}
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
            <span>
              Rendered {item.renderCount || 0}×
              {item.lastRenderedAt
                ? ` · Last ${new Date(item.lastRenderedAt).toLocaleDateString()}`
                : ' · Not rendered yet'}
            </span>
            {item.lastVideoUrl && (
              <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                <Film className="h-3 w-3" />
                {item.durationSec ? `${Math.round(item.durationSec)}s video` : 'Video ready'}
              </span>
            )}
          </div>
        </div>

        {/* Actions */}
        {isTrashed ? (
          <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              Deleted {item.deletedAt ? new Date(item.deletedAt).toLocaleDateString() : ''}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleUntrash(item)}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Restore</span>
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleDeleteForever(item)}
                className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-100 cursor-pointer"
              >
                <Trash2 className="h-3 w-3" />
                <span>Delete forever</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-3 pt-3 border-t border-slate-100 space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleOpenCode(item, 'code')}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
              >
                {isBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <BookOpen className="h-3 w-3" />}
                <span>Open Code</span>
              </button>

              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleOpenCode(item, 'render')}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
              >
                <Play className="h-3 w-3" />
                <span>Render again</span>
              </button>

              {onOpenInEditor && item.lastVideoUrl && (
                <button
                  type="button"
                  onClick={() => onOpenInEditor(item)}
                  className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 cursor-pointer"
                >
                  <Film className="h-3 w-3" />
                  <span>Editor</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setHistoryItemId(item.id)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <History className="h-3 w-3" />
                <span>History ({item.versions.length})</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1 text-[11px] text-slate-600">
              <button
                type="button"
                onClick={() => setEditModalState({ open: true, mode: 'edit', item })}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-slate-100 cursor-pointer"
                title="Rename / edit details"
              >
                <Pencil className="h-3 w-3" />
                <span>Edit</span>
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleDuplicate(item, false)}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-slate-100 cursor-pointer"
              >
                <Copy className="h-3 w-3" />
                <span>Duplicate</span>
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleDuplicate(item, true)}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-slate-100 cursor-pointer"
                title="Duplicate settings & increment part number"
              >
                <FolderPlus className="h-3 w-3" />
                <span>New part</span>
              </button>
              <button
                type="button"
                onClick={() => handleToggleTemplate(item)}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-slate-100 cursor-pointer"
              >
                <LayoutTemplate className="h-3 w-3" />
                <span>{item.isTemplate ? 'Untemplate' : 'Template'}</span>
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleCopyCode(item)}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-slate-100 cursor-pointer"
              >
                {copiedId === item.id ? (
                  <Check className="h-3 w-3 text-emerald-600" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                <span>{copiedId === item.id ? 'Copied' : 'Copy'}</span>
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleDownloadPy(item)}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-slate-100 cursor-pointer"
              >
                <Download className="h-3 w-3" />
                <span>.py</span>
              </button>
              <button
                type="button"
                onClick={() => handleArchive(item)}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-slate-100 cursor-pointer"
              >
                {item.archived ? <ArchiveRestore className="h-3 w-3" /> : <Archive className="h-3 w-3" />}
                <span>{item.archived ? 'Unarchive' : 'Archive'}</span>
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleMoveToTrash(item)}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-red-600 hover:bg-red-50 cursor-pointer"
              >
                <Trash2 className="h-3 w-3" />
                <span>Trash</span>
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <section className="space-y-4">
      {/* Persistence disk warning */}
      {data?.persistence?.warning && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold">Temporary server disk:</span>{' '}
              {data.persistence.warning}
            </div>
          </div>
          <a
            href={buildLibraryExportUrl()}
            download
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download a backup (.zip)</span>
          </a>
        </div>
      )}

      {/* Main Header */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-indigo-600" />
              <span>Code Library &amp; Version History</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Every pasted script, AI edit, render result, and narration script is saved with version history.
              {data?.lastBackupAt
                ? ` · Last backup: ${new Date(data.lastBackupAt).toLocaleString()}`
                : ' · No backup snapshot yet'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setMetaError(null);
                setEditModalState({ open: true, mode: 'create' });
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{currentEditorCode?.trim() ? 'Save Current Script' : 'New Library Item'}</span>
            </button>

            <button
              type="button"
              disabled={backingUp}
              onClick={handleBackupNow}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              {backingUp ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <HardDriveDownload className="h-3.5 w-3.5" />
              )}
              <span>Backup now</span>
            </button>

            <a
              href={buildLibraryExportUrl()}
              download
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download all .zip</span>
            </a>

            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Import .zip/.json</span>
            </button>
          </div>
        </div>

        {/* Sub-view tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSubView('all')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                subView === 'all'
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              All ({data?.facets.activeCount ?? 0})
            </button>
            <button
              type="button"
              onClick={() => setSubView('series')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                subView === 'series'
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>Series ({data?.facets.series.length ?? 0})</span>
            </button>
            <button
              type="button"
              onClick={() => setSubView('templates')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                subView === 'templates'
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <LayoutTemplate className="h-3.5 w-3.5" />
              <span>Templates ({data?.facets.templatesCount ?? 0})</span>
            </button>
            <button
              type="button"
              onClick={() => setSubView('trash')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                subView === 'trash'
                  ? 'bg-red-700 text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Trash ({data?.facets.trashedCount ?? 0})</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => void loadLibrary()}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {/* Search & Filters */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
          <div className="relative md:col-span-4">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, series, topic, tags, notes, or code..."
              className="w-full rounded-lg border border-slate-300 pl-8 pr-3 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          {subView !== 'trash' && (
            <>
              <select
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="md:col-span-2 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700"
              >
                <option value="">All Classes</option>
                {(data?.facets.classes || []).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                value={seriesFilter}
                onChange={(e) => setSeriesFilter(e.target.value)}
                className="md:col-span-2 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700"
              >
                <option value="">All Series</option>
                {(data?.facets.series || []).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>

              <select
                value={tagFilter}
                onChange={(e) => setTagFilter(e.target.value)}
                className="md:col-span-2 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700"
              >
                <option value="">All Tags</option>
                {(data?.facets.tags || []).map((t) => (
                  <option key={t} value={t}>
                    #{t}
                  </option>
                ))}
              </select>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as LibrarySortOption)}
                className="md:col-span-2 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700"
              >
                <option value="recent">Sort: Recent</option>
                <option value="name">Sort: Name</option>
                <option value="mostRendered">Sort: Most rendered</option>
              </select>
            </>
          )}
        </div>

        {subView === 'all' && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setStarredOnly((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-medium cursor-pointer ${
                starredOnly
                  ? 'border-amber-300 bg-amber-50 text-amber-900'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Star className="h-3 w-3" />
              <span>Starred ({data?.facets.starredCount ?? 0})</span>
            </button>

            <button
              type="button"
              onClick={() => setFailedOnly((v) => !v)}
              className={`rounded-lg border px-2.5 py-1 font-medium cursor-pointer ${
                failedOnly
                  ? 'border-red-300 bg-red-50 text-red-800'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              Failed renders
            </button>

            <button
              type="button"
              onClick={() => setShowArchived((v) => !v)}
              className={`rounded-lg border px-2.5 py-1 font-medium cursor-pointer ${
                showArchived
                  ? 'border-slate-700 bg-slate-800 text-white'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              Archived ({data?.facets.archivedCount ?? 0})
            </button>

            {(query || classFilter || subjectFilter || seriesFilter || tagFilter || starredOnly || failedOnly || showArchived) && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setClassFilter('');
                  setSubjectFilter('');
                  setSeriesFilter('');
                  setTagFilter('');
                  setStarredOnly(false);
                  setFailedOnly(false);
                  setShowArchived(false);
                }}
                className="text-xs font-medium text-indigo-600 hover:underline cursor-pointer ml-1"
              >
                Clear filters
              </button>
            )}
          </div>
        )}
      </div>

      {/* Bulk action bar */}
      {selectedIds.size > 0 && subView !== 'trash' && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-xs">
          <div className="font-semibold text-indigo-950">
            {selectedIds.size} selected
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {bulkMode === 'tag' || bulkMode === 'series' ? (
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={bulkValue}
                  onChange={(e) => setBulkValue(e.target.value)}
                  placeholder={bulkMode === 'tag' ? 'Tag name...' : 'Series name...'}
                  autoFocus
                  className="rounded border border-indigo-300 bg-white px-2.5 py-1 text-xs text-slate-900"
                />
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() =>
                    handleBulkRun(bulkMode === 'tag' ? 'add-tag' : 'set-series', bulkValue)
                  }
                  className="rounded bg-indigo-600 px-2.5 py-1 font-semibold text-white cursor-pointer"
                >
                  Apply
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBulkMode('none');
                    setBulkValue('');
                  }}
                  className="rounded border border-slate-300 bg-white px-2 py-1 text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setBulkMode('tag');
                    setBulkValue('');
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2.5 py-1 font-semibold text-indigo-800 cursor-pointer"
                >
                  <Tag className="h-3 w-3" />
                  <span>Add tag</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBulkMode('series');
                    setBulkValue('');
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2.5 py-1 font-semibold text-indigo-800 cursor-pointer"
                >
                  <Layers className="h-3 w-3" />
                  <span>Set series</span>
                </button>
                <a
                  href={buildLibraryExportUrl(Array.from(selectedIds))}
                  download
                  className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2.5 py-1 font-semibold text-indigo-800"
                >
                  <Download className="h-3 w-3" />
                  <span>Export .zip</span>
                </a>
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => handleBulkRun(showArchived ? 'unarchive' : 'archive')}
                  className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2.5 py-1 font-semibold text-indigo-800 cursor-pointer"
                >
                  <Archive className="h-3 w-3" />
                  <span>{showArchived ? 'Unarchive' : 'Archive'}</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="text-slate-600 hover:underline cursor-pointer ml-1"
            >
              Deselect
            </button>
          </div>
        </div>
      )}

      {bannerMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          {bannerMsg}
        </div>
      )}

      {errorMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
          <WifiOff className="h-4 w-4 text-amber-600 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Read-only Offline Cache Fallback */}
      {offlineCache && !data ? (
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
          <div className="text-xs font-semibold text-slate-700">
            Cached Library Index (Read-Only
            {offlineCache.savedAt ? ` · synced ${new Date(offlineCache.savedAt).toLocaleString()}` : ''})
          </div>
          {offlineCache.entries.length === 0 ? (
            <div className="text-xs text-slate-500">No cached library entries available offline.</div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {offlineCache.entries.map((entry) => (
                <div
                  key={entry.id}
                  className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs"
                >
                  <div className="font-semibold text-slate-900">{entry.name}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {entry.series ? `${entry.series}${entry.partNo ? ` · Part ${entry.partNo}` : ''} · ` : ''}
                    {entry.classLevel} · v{entry.currentVersionNumber}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : loading && items.length === 0 ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white p-12 text-xs text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin mr-2 text-indigo-600" />
          Loading Code Library...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <BookOpen className="mx-auto h-7 w-7 text-slate-400 mb-2" />
          <p className="text-sm font-semibold text-slate-700">
            {subView === 'trash'
              ? 'Trash is empty'
              : subView === 'templates'
              ? 'No templates saved yet'
              : 'No matching scripts in your Library'}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {subView === 'trash'
              ? `Deleted scripts stay here for ${CODE_LIBRARY_TRASH_RETENTION_DAYS} days before automatic removal.`
              : 'Paste Manim code, generate an animation, or import a .zip backup to start building your library.'}
          </p>
        </div>
      ) : subView === 'series' ? (
        <div className="space-y-5">
          {seriesGroups.map((group) => {
            const lastInSeries = group.items[group.items.length - 1];
            return (
              <div
                key={group.seriesName}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">{group.seriesName}</h3>
                    <p className="text-[11px] text-slate-500">
                      {group.items.length} lesson{group.items.length === 1 ? '' : 's'}
                    </p>
                  </div>
                  {group.seriesName !== 'Standalone Lessons' && lastInSeries && (
                    <button
                      type="button"
                      onClick={() => handleDuplicate(lastInSeries, true)}
                      className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 cursor-pointer"
                    >
                      <FolderPlus className="h-3.5 w-3.5" />
                      <span>New part (Part {(lastInSeries.partNo ?? group.items.length) + 1})</span>
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {group.items.map(renderItemCard)}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {items.map(renderItemCard)}
        </div>
      )}

      {/* Drawers & Modals */}
      <VersionHistoryDrawer
        open={Boolean(historyItemId)}
        itemId={historyItemId}
        liveEditorCode={
          historyItemId && historyItemId === activeLibraryItemId ? currentEditorCode : undefined
        }
        onClose={() => setHistoryItemId(null)}
        onVersionRestored={(restoredItem, restoredVer) => {
          notifyTemp(`Restored "${restoredItem.name}" to v${restoredVer.versionNumber} (saved as new version).`);
          onActiveItemChanged?.(restoredItem, restoredVer);
          void loadLibrary();
        }}
        onItemUpdated={() => void loadLibrary()}
      />

      <SaveOrEditLibraryModal
        open={editModalState.open}
        mode={editModalState.mode}
        initialItem={editModalState.item}
        code={editModalState.mode === 'create' ? currentEditorCode : undefined}
        busy={savingMeta}
        error={metaError}
        onClose={() => setEditModalState({ open: false, mode: 'create' })}
        onSubmit={(vals) => submitSaveModal(vals, false)}
      />

      <SecretKeyWarningModal
        open={secretModal.open}
        matches={secretModal.matches}
        onMaskAndSave={() => {
          if (secretModal.pendingValues) {
            void submitSaveModal(secretModal.pendingValues, true);
          } else {
            setSecretModal({ open: false, matches: [] });
          }
        }}
        onCancel={() => setSecretModal({ open: false, matches: [] })}
      />

      <LibraryImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={() => {
          notifyTemp('Library import finished.');
          void loadLibrary();
        }}
      />
    </section>
  );
};

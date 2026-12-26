import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  GitCompare,
  History,
  Loader2,
  Pencil,
  RotateCcw,
  X,
} from 'lucide-react';
import {
  buildLibraryPythonFilename,
  computeLineDiff,
  formatCodeItemSeriesBadge,
  type CodeItem,
  type CodeVersion,
  type VersionMeta,
} from '../../../shared/codeLibraryTypes';
import {
  fetchLibraryItem,
  fetchLibraryVersion,
  restoreLibraryVersion,
  updateLibraryItem,
} from './libraryApi';

interface VersionHistoryDrawerProps {
  open: boolean;
  itemId: string | null;
  liveEditorCode?: string;
  onClose: () => void;
  onVersionRestored: (item: CodeItem, version: CodeVersion) => void;
  onItemUpdated?: (item: CodeItem) => void;
}

const LABEL_BADGE: Record<VersionMeta['label'], string> = {
  render: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  'ai-edit': 'bg-violet-50 text-violet-700 border-violet-200',
  restore: 'bg-amber-50 text-amber-800 border-amber-200',
  manual: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  auto: 'bg-slate-100 text-slate-600 border-slate-200',
};

export const VersionHistoryDrawer: React.FC<VersionHistoryDrawerProps> = ({
  open,
  itemId,
  liveEditorCode,
  onClose,
  onVersionRestored,
  onItemUpdated,
}) => {
  const [item, setItem] = useState<CodeItem | null>(null);
  const [currentVer, setCurrentVer] = useState<CodeVersion | null>(null);
  const [selectedVerId, setSelectedVerId] = useState<string | null>(null);
  const [selectedVer, setSelectedVer] = useState<CodeVersion | null>(null);
  const [viewMode, setViewMode] = useState<'diff' | 'code'>('diff');
  const [loadingItem, setLoadingItem] = useState(false);
  const [loadingVer, setLoadingVer] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [editingNoteVid, setEditingNoteVid] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !itemId) return;
    let cancelled = false;
    setLoadingItem(true);
    setError(null);
    fetchLibraryItem(itemId)
      .then((data) => {
        if (cancelled) return;
        setItem(data.item);
        setCurrentVer(data.currentVersion);
        const versionsDesc = [...data.item.versions].reverse();
        const initialTarget =
          versionsDesc.find((v) => v.versionId !== data.item.currentVersionId)?.versionId ||
          data.item.currentVersionId;
        setSelectedVerId(initialTarget);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load history.');
      })
      .finally(() => {
        if (!cancelled) setLoadingItem(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, itemId]);

  useEffect(() => {
    if (!open || !itemId || !selectedVerId) return;
    if (currentVer && selectedVerId === currentVer.versionId) {
      setSelectedVer(currentVer);
      return;
    }
    let cancelled = false;
    setLoadingVer(true);
    fetchLibraryVersion(itemId, selectedVerId)
      .then((res) => {
        if (!cancelled) setSelectedVer(res.version);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load version code.');
      })
      .finally(() => {
        if (!cancelled) setLoadingVer(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, itemId, selectedVerId, currentVer]);

  const compareTargetCode = liveEditorCode !== undefined ? liveEditorCode : currentVer?.code || '';

  const diffLines = useMemo(() => {
    if (!selectedVer) return [];
    return computeLineDiff(selectedVer.code, compareTargetCode);
  }, [selectedVer, compareTargetCode]);

  const diffStats = useMemo(() => {
    let added = 0;
    let removed = 0;
    for (const d of diffLines) {
      if (d.type === 'add') added++;
      else if (d.type === 'del') removed++;
    }
    return { added, removed };
  }, [diffLines]);

  const lastWorkingVersion = useMemo(() => {
    if (!item || item.lastRenderStatus !== 'failed') return null;
    const desc = [...item.versions].reverse();
    return desc.find((v) => v.renderResult?.status === 'success') || null;
  }, [item]);

  if (!open || !itemId) return null;

  const versionsDesc = item ? [...item.versions].reverse() : [];

  const handleRestore = async (verId: string, noteText?: string) => {
    if (!item) return;
    setRestoringId(verId);
    setError(null);
    try {
      const res = await restoreLibraryVersion(item.id, verId, noteText);
      setItem(res.item);
      setCurrentVer(res.version);
      setSelectedVerId(res.version.versionId);
      setSelectedVer(res.version);
      onVersionRestored(res.item, res.version);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Restore failed.');
    } finally {
      setRestoringId(null);
    }
  };

  const handleSaveNote = async (verId: string) => {
    if (!item) return;
    setSavingNote(true);
    try {
      const res = await updateLibraryItem(item.id, {
        versionIdForNote: verId,
        versionNote: noteDraft.trim(),
      });
      setItem(res.item);
      if (selectedVer && selectedVer.versionId === verId) {
        setSelectedVer({ ...selectedVer, note: noteDraft.trim() || undefined });
      }
      setEditingNoteVid(null);
      onItemUpdated?.(res.item);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save version note.');
    } finally {
      setSavingNote(false);
    }
  };

  const handleDownloadVersion = () => {
    if (!item || !selectedVer) return;
    const base = buildLibraryPythonFilename({
      name: `${item.name}_v${selectedVer.versionNumber}`,
      series: item.series,
      partNo: item.partNo,
    });
    const blob = new Blob([selectedVer.code], { type: 'text/x-python;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = base;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleCopyVersion = async () => {
    if (!selectedVer) return;
    try {
      await navigator.clipboard.writeText(selectedVer.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore
    }
  };

  const seriesBadge = item ? formatCodeItemSeriesBadge(item) : null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/50">
      <div className="flex h-full w-full max-w-5xl flex-col bg-white shadow-2xl">
        {/* Drawer Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-indigo-600 shrink-0" />
              <h3 className="text-sm font-semibold text-slate-900 truncate">
                {item ? item.name : 'Version History'}
              </h3>
              {seriesBadge && (
                <span className="rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 border border-indigo-200 shrink-0">
                  {seriesBadge}
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {item
                ? `${item.versions.length} saved version${item.versions.length === 1 ? '' : 's'} · Restoring creates a new version and never overwrites history.`
                : 'Loading version history...'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Last working quick-recovery banner when current render failed */}
        {lastWorkingVersion && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-5 py-2.5 text-xs">
            <div className="flex items-center gap-2 text-amber-950">
              <AlertCircle className="h-4 w-4 text-amber-600 shrink-0" />
              <span>
                Latest render failed. Last working version: <strong>v{lastWorkingVersion.versionNumber}</strong>{' '}
                ({new Date(lastWorkingVersion.createdAt).toLocaleString()}).
              </span>
            </div>
            <button
              type="button"
              disabled={restoringId === lastWorkingVersion.versionId}
              onClick={() =>
                handleRestore(
                  lastWorkingVersion.versionId,
                  `Restored last working v${lastWorkingVersion.versionNumber}`
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-amber-700 cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Restore Last Working Version</span>
            </button>
          </div>
        )}

        {error && (
          <div className="border-b border-red-200 bg-red-50 px-5 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        {/* Body Split */}
        <div className="flex flex-1 min-h-0 flex-col md:flex-row">
          {/* Left: Version Timeline */}
          <div className="w-full md:w-80 shrink-0 border-b md:border-b-0 md:border-r border-slate-200 overflow-y-auto divide-y divide-slate-100 bg-slate-50/40 max-h-60 md:max-h-none">
            {loadingItem ? (
              <div className="flex items-center justify-center p-8 text-xs text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
                Loading versions...
              </div>
            ) : (
              versionsDesc.map((v) => {
                const isCurrent = item?.currentVersionId === v.versionId;
                const isSelected = selectedVerId === v.versionId;
                return (
                  <div
                    key={v.versionId}
                    onClick={() => setSelectedVerId(v.versionId)}
                    className={`p-3 cursor-pointer transition-colors ${
                      isSelected ? 'bg-indigo-50/80 border-l-2 border-indigo-600' : 'hover:bg-slate-100/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-xs font-bold text-slate-900">v{v.versionNumber}</span>
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                            LABEL_BADGE[v.label]
                          }`}
                        >
                          {v.label}
                        </span>
                        {isCurrent && (
                          <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                            Current
                          </span>
                        )}
                      </div>

                      {v.renderResult?.status === 'success' && (
                        <span title="Rendered OK" className="shrink-0">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        </span>
                      )}
                      {v.renderResult?.status === 'failed' && (
                        <span title="Render failed" className="shrink-0">
                          <AlertCircle className="h-3.5 w-3.5 text-red-500" />
                        </span>
                      )}
                    </div>

                    <div className="mt-1 text-[11px] text-slate-500">
                      {new Date(v.createdAt).toLocaleString()}
                    </div>

                    {editingNoteVid === v.versionId ? (
                      <div
                        className="mt-1.5 flex items-center gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="text"
                          value={noteDraft}
                          onChange={(e) => setNoteDraft(e.target.value)}
                          placeholder="e.g. after speed fix"
                          maxLength={160}
                          autoFocus
                          className="flex-1 rounded border border-indigo-300 bg-white px-2 py-0.5 text-[11px] text-slate-900"
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void handleSaveNote(v.versionId);
                            if (e.key === 'Escape') setEditingNoteVid(null);
                          }}
                        />
                        <button
                          type="button"
                          disabled={savingNote}
                          onClick={() => handleSaveNote(v.versionId)}
                          className="rounded bg-indigo-600 px-2 py-0.5 text-[10px] font-semibold text-white cursor-pointer"
                        >
                          Save
                        </button>
                      </div>
                    ) : (
                      <div className="mt-1 flex items-center justify-between gap-1">
                        <span className="text-[11px] text-slate-700 truncate">
                          {v.note || <span className="italic text-slate-400">No note</span>}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingNoteVid(v.versionId);
                            setNoteDraft(v.note || '');
                          }}
                          title="Name this version"
                          className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700 cursor-pointer shrink-0"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                      </div>
                    )}

                    {v.renderResult?.status === 'failed' && v.renderResult.error && (
                      <div className="mt-1 rounded bg-red-50 px-2 py-1 text-[10px] text-red-700 line-clamp-2 border border-red-100">
                        {v.renderResult.error}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Right: Inspector (Diff or Code) */}
          <div className="flex flex-1 min-w-0 flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5 bg-white">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setViewMode('diff')}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                    viewMode === 'diff'
                      ? 'bg-indigo-600 text-white'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <GitCompare className="h-3.5 w-3.5" />
                  <span>Diff against current</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('code')}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                    viewMode === 'code'
                      ? 'bg-indigo-600 text-white'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  View Code
                </button>
                {viewMode === 'diff' && selectedVer && (
                  <span className="ml-2 text-[11px] font-medium text-slate-500">
                    <span className="text-emerald-700">+{diffStats.added}</span>{' '}
                    <span className="text-red-600">-{diffStats.removed}</span>
                  </span>
                )}
              </div>

              {selectedVer && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleCopyVersion}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadVersion}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>.py</span>
                  </button>
                  {selectedVer.versionId !== item?.currentVersionId && (
                    <button
                      type="button"
                      disabled={restoringId === selectedVer.versionId}
                      onClick={() => handleRestore(selectedVer.versionId)}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                    >
                      {restoringId === selectedVer.versionId ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <RotateCcw className="h-3.5 w-3.5" />
                      )}
                      <span>Restore v{selectedVer.versionNumber}</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {selectedVer?.narrationScript && (
              <div className="border-b border-slate-100 bg-slate-50 px-4 py-2 text-[11px] text-slate-600">
                <span className="font-semibold text-slate-800">Saved narration snippet: </span>
                <span className="line-clamp-2">{selectedVer.narrationScript}</span>
              </div>
            )}

            <div className="flex-1 overflow-auto bg-slate-950 text-slate-100 font-mono text-xs leading-5">
              {loadingVer || !selectedVer ? (
                <div className="flex items-center justify-center p-10 text-slate-400">
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  Loading version code...
                </div>
              ) : viewMode === 'diff' ? (
                <div className="min-w-max py-2">
                  {diffLines.map((ln, idx) => (
                    <div
                      key={idx}
                      className={`flex px-3 ${
                        ln.type === 'add'
                          ? 'bg-emerald-950/60 text-emerald-200'
                          : ln.type === 'del'
                          ? 'bg-red-950/60 text-red-200'
                          : 'text-slate-300'
                      }`}
                    >
                      <span className="w-10 shrink-0 select-none text-right pr-2 text-slate-500">
                        {ln.oldLine ?? ''}
                      </span>
                      <span className="w-10 shrink-0 select-none text-right pr-2 text-slate-500">
                        {ln.newLine ?? ''}
                      </span>
                      <span className="w-5 shrink-0 select-none font-bold">
                        {ln.type === 'add' ? '+' : ln.type === 'del' ? '-' : ' '}
                      </span>
                      <pre className="whitespace-pre font-mono">{ln.text}</pre>
                    </div>
                  ))}
                </div>
              ) : (
                <pre className="p-4 whitespace-pre overflow-x-auto">{selectedVer.code}</pre>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

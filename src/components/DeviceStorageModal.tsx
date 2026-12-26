import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Code2,
  Download,
  Film,
  HardDrive,
  Play,
  Presentation,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  deleteDeviceFile,
  formatBytes,
  getDeviceFile,
  getDeviceStorageQuota,
  importLocalFileToDevice,
  listDeviceFiles,
  requestPersistentDeviceStorage,
  triggerBlobDownload,
  type DeviceFileKind,
  type DeviceStorageQuota,
  type DeviceVaultMeta,
} from '../lib/deviceStorage';

interface DeviceStorageModalProps {
  open: boolean;
  onClose: () => void;
  autoSaveEnabled: boolean;
  onToggleAutoSave: (enabled: boolean) => void;
  onLoadScript?: (code: string, title: string) => void;
  onFilesChanged?: (count: number) => void;
  refreshKey?: number;
}

type FilterTab = 'all' | 'video' | 'slides' | 'script';

export const DeviceStorageModal: React.FC<DeviceStorageModalProps> = ({
  open,
  onClose,
  autoSaveEnabled,
  onToggleAutoSave,
  onLoadScript,
  onFilesChanged,
  refreshKey = 0,
}) => {
  const [files, setFiles] = useState<DeviceVaultMeta[]>([]);
  const [quota, setQuota] = useState<DeviceStorageQuota>({
    usedBytes: 0,
    quotaBytes: 0,
    persisted: false,
    supported: false,
  });
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState<FilterTab>('all');
  const [message, setMessage] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewTitle, setPreviewTitle] = useState('');
  const [previewKind, setPreviewKind] = useState<DeviceFileKind | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [list, q] = await Promise.all([listDeviceFiles(), getDeviceStorageQuota()]);
      setFiles(list);
      setQuota(q);
      onFilesChanged?.(list.length);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Could not read on-device storage.');
    } finally {
      setLoading(false);
    }
  }, [onFilesChanged]);

  useEffect(() => {
    if (open) {
      void loadAll();
      setMessage(null);
    } else if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
      setPreviewKind(null);
    }
  }, [open, refreshKey, loadAll]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const filtered = useMemo(() => {
    if (filter === 'all') return files;
    if (filter === 'slides') return files.filter((f) => f.kind === 'slide-html' || f.kind === 'slide-zip');
    return files.filter((f) => f.kind === filter);
  }, [files, filter]);

  const totalSavedBytes = useMemo(
    () => files.reduce((acc, f) => acc + (f.sizeBytes || 0), 0),
    [files]
  );

  const handleRequestPersist = async () => {
    const ok = await requestPersistentDeviceStorage();
    const q = await getDeviceStorageQuota();
    setQuota(q);
    setMessage(
      ok || q.persisted
        ? 'Your browser marked this app storage as protected from auto-clear.'
        : 'Storage protection request was declined by the browser. You can still export files to Downloads anytime.'
    );
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files || []);
    e.target.value = '';
    if (selected.length === 0) return;
    try {
      for (const f of selected) {
        await importLocalFileToDevice(f);
      }
      setMessage(`Saved ${selected.length} file${selected.length === 1 ? '' : 's'} to this device.`);
      await loadAll();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Import failed.');
    }
  };

  const handlePreview = async (meta: DeviceVaultMeta) => {
    const item = await getDeviceFile(meta.id);
    if (!item) {
      setMessage('Saved file could not be loaded.');
      return;
    }
    if (meta.kind === 'script') {
      const code = item.pythonCode || (await item.blob.text().catch(() => ''));
      if (onLoadScript && code) {
        onLoadScript(code, meta.title);
        onClose();
      } else {
        triggerBlobDownload(item.blob, item.filename);
      }
      return;
    }
    if (meta.kind === 'slide-zip') {
      triggerBlobDownload(item.blob, item.filename);
      setMessage(`Downloaded ${item.filename} to your device.`);
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const url = URL.createObjectURL(item.blob);
    setPreviewUrl(url);
    setPreviewTitle(meta.title);
    setPreviewKind(meta.kind);
  };

  const handleDownload = async (meta: DeviceVaultMeta) => {
    const item = await getDeviceFile(meta.id);
    if (!item) return;
    triggerBlobDownload(item.blob, item.filename);
    setMessage(`Saved "${item.filename}" to Downloads.`);
  };

  const handleDelete = async (meta: DeviceVaultMeta) => {
    await deleteDeviceFile(meta.id);
    if (previewTitle === meta.title && previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
      setPreviewKind(null);
    }
    await loadAll();
  };

  if (!open) return null;

  const pct =
    quota.quotaBytes > 0 ? Math.min(100, Math.round((quota.usedBytes / quota.quotaBytes) * 100)) : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 p-0 sm:p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="On-Device Android Storage"
    >
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col rounded-t-2xl sm:rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white">
              <HardDrive className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 truncate">On-Device Storage</h2>
              <p className="text-xs text-slate-500">
                Files saved directly on this phone/browser for offline use
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close storage"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Storage meter + persistence */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-slate-700">
                <span className="font-semibold text-slate-900">{formatBytes(totalSavedBytes)}</span>{' '}
                saved across {files.length} file{files.length === 1 ? '' : 's'}
                {quota.quotaBytes > 0 && (
                  <span className="text-slate-500">
                    {' '}
                    · {formatBytes(quota.quotaBytes)} available
                  </span>
                )}
              </div>
              {quota.persisted ? (
                <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Protected
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleRequestPersist()}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Protect Storage
                </button>
              )}
            </div>
            {quota.quotaBytes > 0 && (
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full rounded-full bg-slate-900 transition-all"
                  style={{ width: `${Math.max(pct, totalSavedBytes > 0 ? 2 : 0)}%` }}
                />
              </div>
            )}

            <label className="flex items-center justify-between gap-3 pt-1 cursor-pointer">
              <div>
                <p className="text-xs font-semibold text-slate-800">
                  Auto-save finished renders to this device
                </p>
                <p className="text-[11px] text-slate-500">
                  Keeps a local MP4 &amp; script copy on your Android automatically after each render.
                </p>
              </div>
              <input
                type="checkbox"
                checked={autoSaveEnabled}
                onChange={(e) => onToggleAutoSave(e.target.checked)}
                className="h-5 w-5 accent-slate-900 rounded cursor-pointer"
              />
            </label>
          </div>

          {/* Offline Preview Player */}
          {previewUrl && (
            <div className="rounded-xl border border-slate-200 bg-slate-950 overflow-hidden">
              <div className="flex items-center justify-between px-3 py-2 text-xs text-slate-200 bg-slate-900">
                <span className="truncate font-medium">Offline Preview · {previewTitle}</span>
                <button
                  type="button"
                  onClick={() => {
                    URL.revokeObjectURL(previewUrl);
                    setPreviewUrl(null);
                    setPreviewKind(null);
                  }}
                  className="text-slate-300 hover:text-white cursor-pointer"
                >
                  Close
                </button>
              </div>
              {previewKind === 'video' ? (
                <video src={previewUrl} controls playsInline className="w-full max-h-[320px] bg-black" />
              ) : (
                <iframe
                  src={previewUrl}
                  title={previewTitle}
                  sandbox="allow-scripts allow-same-origin"
                  className="w-full h-[320px] bg-white"
                />
              )}
            </div>
          )}

          {/* Filter & Import */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 text-xs font-medium">
              {(['all', 'video', 'slides', 'script'] as FilterTab[]).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilter(tab)}
                  className={`rounded-md px-2.5 py-1 capitalize transition cursor-pointer ${
                    filter === tab ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab === 'all' ? 'All' : tab === 'video' ? 'Videos' : tab === 'slides' ? 'Slides' : 'Scripts'}
                </button>
              ))}
            </div>
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".mp4,.html,.htm,.zip,.py"
                multiple
                className="hidden"
                onChange={(e) => void handleImport(e)}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5" />
                Import File
              </button>
            </div>
          </div>

          {message && (
            <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900">
              {message}
            </div>
          )}

          {/* File List */}
          {loading ? (
            <p className="py-8 text-center text-xs text-slate-500">Loading on-device files…</p>
          ) : filtered.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 py-10 px-4 text-center">
              <HardDrive className="mx-auto h-7 w-7 text-slate-400" />
              <p className="mt-2 text-sm font-medium text-slate-700">No files saved on this device yet</p>
              <p className="mt-1 text-xs text-slate-500">
                Render an animation (auto-save is on by default on Android) or tap <strong>Save to Device</strong> after rendering.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
              {filtered.map((item) => {
                const Icon =
                  item.kind === 'video'
                    ? Film
                    : item.kind === 'slide-html'
                      ? Presentation
                      : item.kind === 'slide-zip'
                        ? Archive
                        : Code2;
                return (
                  <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-3">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-slate-900">{item.title}</p>
                        <p className="truncate text-[11px] text-slate-500">
                          {formatBytes(item.sizeBytes)}
                          {item.resolution ? ` · ${item.resolution.toUpperCase()}` : ''}
                          {item.fps === 60 ? ' · 60fps' : ''}
                          {` · ${new Date(item.createdAt).toLocaleDateString()}`}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handlePreview(item)}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-slate-800 cursor-pointer"
                      >
                        {item.kind === 'video' ? (
                          <>
                            <Play className="h-3 w-3" /> Play
                          </>
                        ) : item.kind === 'script' ? (
                          'Load'
                        ) : item.kind === 'slide-html' ? (
                          'Open'
                        ) : (
                          'Download'
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDownload(item)}
                        title="Save copy to Downloads"
                        className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(item)}
                        title="Remove from device"
                        className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-slate-200 text-red-600 hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          <p className="text-[11px] leading-relaxed text-slate-500">
            Note: Manim rendering and voice generation still run on your server temporarily, then finished files are stored locally on this Android device so you can view, present, and download them offline anytime.
          </p>
        </div>
      </div>
    </div>
  );
};

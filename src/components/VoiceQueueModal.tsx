import React, { useCallback, useEffect, useState } from 'react';
import { ListOrdered, Play, Plus, RefreshCw, Trash2, X } from 'lucide-react';

export interface VoiceQueueItemView {
  id: string;
  name: string;
  requestsNeeded: number;
  requestsDone: number;
  charCount: number;
  status: 'pending' | 'rendering_silent' | 'voicing' | 'waiting_tomorrow' | 'completed' | 'failed';
  statusLabel: string;
  jobId?: string;
  renderedVideoUrl?: string;
  error?: string;
  retryAtMs?: number;
}

interface VoiceQueueModalProps {
  open: boolean;
  onClose: () => void;
  dailyLimit: number;
  canAddCurrent: boolean;
  currentLabel: string;
  onAddCurrent: () => Promise<string | null>;
}

export const VoiceQueueModal: React.FC<VoiceQueueModalProps> = ({
  open,
  onClose,
  dailyLimit,
  canAddCurrent,
  currentLabel,
  onAddCurrent,
}) => {
  const [items, setItems] = useState<VoiceQueueItemView[]>([]);
  const [usedToday, setUsedToday] = useState(0);
  const [maxItems, setMaxItems] = useState(10);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const loadQueue = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/voice/queue?dailyLimit=${encodeURIComponent(String(dailyLimit))}`);
      if (!res.ok) return;
      const data = await res.json();
      setItems(Array.isArray(data.items) ? data.items : []);
      setMaxItems(Number(data.maxItems) || 10);
      if (data.usage && typeof data.usage.usedRequests === 'number') {
        setUsedToday(data.usage.usedRequests);
      }
    } catch {
      // ignore transient network error
    } finally {
      setLoading(false);
    }
  }, [dailyLimit]);

  useEffect(() => {
    if (!open) return;
    void loadQueue();
    const timer = window.setInterval(() => {
      void loadQueue();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [open, loadQueue]);

  if (!open) return null;

  const handleAdd = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const err = await onAddCurrent();
      if (err) {
        setMessage(err);
      } else {
        setMessage('Added to voice queue.');
        await loadQueue();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleResume = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch('/api/voice/queue/resume', { method: 'POST' });
      if (!res.ok) {
        setMessage('Could not resume queue.');
      } else {
        await loadQueue();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async (id: string) => {
    setBusy(true);
    try {
      await fetch(`/api/voice/queue/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await loadQueue();
    } finally {
      setBusy(false);
    }
  };

  const statusText = (item: VoiceQueueItemView) => {
    if (item.status === 'waiting_tomorrow') return 'Waiting for tomorrow';
    if (item.status === 'rendering_silent') return 'Rendering silent';
    if (item.status === 'voicing') return 'Adding voice';
    if (item.status === 'completed') return 'Done';
    if (item.status === 'failed') return item.statusLabel || 'Voice not generated';
    return 'Pending';
  };

  const statusClass = (status: VoiceQueueItemView['status']) => {
    if (status === 'completed') return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    if (status === 'waiting_tomorrow') return 'bg-amber-50 text-amber-800 border-amber-200';
    if (status === 'failed') return 'bg-red-50 text-red-700 border-red-200';
    if (status === 'voicing' || status === 'rendering_silent') return 'bg-blue-50 text-blue-800 border-blue-200';
    return 'bg-slate-50 text-slate-700 border-slate-200';
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <ListOrdered className="h-4 w-4 text-blue-700" />
            <h2 className="text-sm font-semibold text-slate-900">
              Voice Queue ({items.length}/{maxItems})
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500 tabular-nums">
              Used today: {usedToday} / {dailyLimit}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close voice queue"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="space-y-3 p-5">
          <p className="text-xs text-slate-600">
            Renders silent videos first, then adds voice in order until today&apos;s limit is reached. Remaining videos wait until midnight (Asia/Kathmandu) or until you press Resume.
          </p>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy || !canAddCurrent}
              onClick={handleAdd}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add current video{currentLabel ? `: ${currentLabel.slice(0, 28)}` : ''}</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleResume}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
            >
              <Play className="h-3.5 w-3.5" />
              <span>Resume queue</span>
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadQueue()}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>

          {message && (
            <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
              {message}
            </p>
          )}

          <div className="max-h-72 overflow-y-auto rounded-xl border border-slate-200">
            {items.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-slate-500">
                No videos in the voice queue yet.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-slate-50 text-[11px] font-semibold text-slate-600">
                  <tr className="border-b border-slate-200">
                    <th className="px-3 py-2">Video</th>
                    <th className="px-3 py-2 text-right tabular-nums">Needed</th>
                    <th className="px-3 py-2 text-right tabular-nums">Done</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-2 py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="max-w-[200px] truncate px-3 py-2 font-medium text-slate-800" title={item.name}>
                        {item.name}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-slate-700">
                        {item.requestsNeeded}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-slate-700">
                        {item.requestsDone}
                      </td>
                      <td className="px-3 py-2">
                        <span className={`inline-block rounded-md border px-2 py-0.5 text-[11px] font-medium ${statusClass(item.status)}`}>
                          {statusText(item)}
                        </span>
                      </td>
                      <td className="px-2 py-2 text-right">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleRemove(item.id)}
                          aria-label={`Remove ${item.name}`}
                          className="rounded-md p-1 text-slate-400 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

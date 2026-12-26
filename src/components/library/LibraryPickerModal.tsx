import React, { useEffect, useState } from 'react';
import { BookOpen, Check, LayoutTemplate, Loader2, Search, Sparkles, Star, X } from 'lucide-react';
import {
  formatCodeItemSeriesBadge,
  type CodeItem,
  type CodeVersion,
} from '../../../shared/codeLibraryTypes';
import { fetchLibraryItem, fetchLibraryList } from './libraryApi';

interface LibraryPickerModalProps {
  open: boolean;
  initialTab?: 'all' | 'templates';
  onClose: () => void;
  onSelect: (result: {
    item: CodeItem;
    version: CodeVersion;
    asNewLessonFromTemplate?: { newName: string; parentItemId: string };
  }) => void;
}

export const LibraryPickerModal: React.FC<LibraryPickerModalProps> = ({
  open,
  initialTab = 'all',
  onClose,
  onSelect,
}) => {
  const [tab, setTab] = useState<'all' | 'templates'>(initialTab);
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<CodeItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [pickingId, setPickingId] = useState<string | null>(null);
  const [templatePromptItem, setTemplatePromptItem] = useState<CodeItem | null>(null);
  const [templateNewName, setTemplateNewName] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setTemplatePromptItem(null);
    setError(null);
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(() => {
      fetchLibraryList({
        query,
        templates: tab === 'templates',
        sort: 'recent',
      })
        .then((res) => {
          if (!cancelled) setItems(res.items);
        })
        .catch((err) => {
          if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load library.');
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, query, tab]);

  if (!open) return null;

  const handleChooseItem = async (item: CodeItem) => {
    if (item.isTemplate) {
      setTemplatePromptItem(item);
      setTemplateNewName(`${item.name} — New Lesson`);
      return;
    }
    setPickingId(item.id);
    setError(null);
    try {
      const loaded = await fetchLibraryItem(item.id);
      if (!loaded.currentVersion) {
        throw new Error('Selected item has no code version.');
      }
      onSelect({ item: loaded.item, version: loaded.currentVersion });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load item code.');
    } finally {
      setPickingId(null);
    }
  };

  const handleConfirmTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!templatePromptItem) return;
    const clean = templateNewName.trim();
    if (!clean) return;
    setPickingId(templatePromptItem.id);
    setError(null);
    try {
      const loaded = await fetchLibraryItem(templatePromptItem.id);
      if (!loaded.currentVersion) throw new Error('Template has no saved code.');
      onSelect({
        item: loaded.item,
        version: loaded.currentVersion,
        asNewLessonFromTemplate: {
          newName: clean,
          parentItemId: loaded.item.id,
        },
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load template.');
    } finally {
      setPickingId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-indigo-600" />
            <h3 className="text-sm font-semibold text-slate-900">Use Saved Code from Library</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-200 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {templatePromptItem ? (
          <form onSubmit={handleConfirmTemplate} className="p-5 space-y-4">
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3.5 text-xs text-indigo-950">
              <div className="font-semibold flex items-center gap-1.5">
                <LayoutTemplate className="h-4 w-4 text-indigo-600" />
                <span>Using template: {templatePromptItem.name}</span>
              </div>
              <p className="mt-1 text-indigo-800">
                Give your new lesson a name. Its code, class/topic, orientation, and voice settings will load automatically.
              </p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                New Lesson Name *
              </label>
              <input
                type="text"
                value={templateNewName}
                onChange={(e) => setTemplateNewName(e.target.value)}
                required
                autoFocus
                maxLength={120}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setTemplatePromptItem(null)}
                className="rounded-lg border border-slate-300 px-3.5 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Back
              </button>
              <button
                type="submit"
                disabled={Boolean(pickingId)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
              >
                {pickingId ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                <span>Load Template</span>
              </button>
            </div>
          </form>
        ) : (
          <>
            <div className="border-b border-slate-200 px-5 py-3 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTab('all')}
                  className={`rounded-lg px-3 py-1 text-xs font-semibold cursor-pointer ${
                    tab === 'all'
                      ? 'bg-indigo-600 text-white'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  All Saved Lessons
                </button>
                <button
                  type="button"
                  onClick={() => setTab('templates')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold cursor-pointer ${
                    tab === 'templates'
                      ? 'bg-indigo-600 text-white'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <LayoutTemplate className="h-3.5 w-3.5" />
                  <span>Templates</span>
                </button>
              </div>

              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search by name, series, topic, tag, or code..."
                  autoFocus
                  className="w-full rounded-lg border border-slate-300 pl-8 pr-3 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            {error && (
              <div className="border-b border-red-200 bg-red-50 px-5 py-2 text-xs text-red-700">
                {error}
              </div>
            )}

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {loading ? (
                <div className="flex items-center justify-center p-8 text-xs text-slate-500">
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  Searching Library...
                </div>
              ) : items.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  {tab === 'templates'
                    ? 'No templates yet. Mark any Library item as a template to reuse its skeleton.'
                    : 'No matching saved scripts found.'}
                </div>
              ) : (
                items.map((item) => {
                  const seriesLabel = formatCodeItemSeriesBadge(item);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={pickingId === item.id}
                      onClick={() => handleChooseItem(item)}
                      className="w-full flex items-center justify-between gap-3 px-5 py-3 text-left hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className={`h-2 w-2 rounded-full shrink-0 ${
                              item.lastRenderStatus === 'success'
                                ? 'bg-emerald-500'
                                : item.lastRenderStatus === 'failed'
                                ? 'bg-red-500'
                                : 'bg-slate-300'
                            }`}
                          />
                          <span className="text-xs font-semibold text-slate-900 truncate">
                            {item.name}
                          </span>
                          {item.starred && <Star className="h-3 w-3 text-amber-500 fill-amber-400 shrink-0" />}
                          {item.isTemplate && (
                            <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 border border-indigo-200">
                              Template
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                          {seriesLabel && <span className="font-medium text-indigo-700">{seriesLabel}</span>}
                          <span>{item.classLevel}</span>
                          {item.topic && <span>· {item.topic}</span>}
                          <span>· {item.orientation}</span>
                          <span>· v{item.versions[item.versions.length - 1]?.versionNumber || 1}</span>
                        </div>
                      </div>

                      <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 shrink-0">
                        {pickingId === item.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Sparkles className="h-3 w-3 text-indigo-600" />
                        )}
                        <span>{item.isTemplate ? 'Use Template' : 'Load'}</span>
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};

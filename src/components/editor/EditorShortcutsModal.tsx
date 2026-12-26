import React, { useMemo } from 'react';
import { Keyboard, X } from 'lucide-react';
import { EDITOR_SHORTCUTS, type EditorShortcutSpec } from '../../../shared/editorTypes';

interface EditorShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const CATEGORY_ORDER: Array<EditorShortcutSpec['category']> = ['Transport', 'Edit', 'Tools & View'];

export const EditorShortcutsModal: React.FC<EditorShortcutsModalProps> = ({ open, onClose }) => {
  const groups = useMemo(() => {
    return CATEGORY_ORDER.map((category) => ({
      title: category,
      items: EDITOR_SHORTCUTS.filter((s) => s.category === category),
    })).filter((g) => g.items.length > 0);
  }, []);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-xl border border-slate-200 bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Editor keyboard shortcuts"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-2 text-slate-900">
            <Keyboard className="h-4 w-4 text-blue-700" />
            <h3 className="text-sm font-semibold">Editor Keyboard Shortcuts</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortcuts"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid max-h-[75vh] grid-cols-1 gap-5 overflow-y-auto p-5 sm:grid-cols-2">
          {groups.map((grp) => (
            <div key={grp.title} className="space-y-2.5">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                {grp.title}
              </h4>
              <div className="space-y-1.5">
                {grp.items.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/70 px-2.5 py-1.5 text-xs"
                  >
                    <span className="text-slate-700">{item.description}</span>
                    <kbd className="shrink-0 rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[11px] font-medium text-slate-800 whitespace-nowrap">
                      {item.keys}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

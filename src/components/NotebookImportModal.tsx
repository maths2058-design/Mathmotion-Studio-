import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  FileImage,
  Loader2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  DetailReport,
  ImportedNotebookResult,
  NotebookSolutionPlan,
  TeacherNote,
} from '../../shared/notebookDetail';

interface SelectedNotebookFile {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  dataBase64: string;
}

interface NotebookImportModalProps {
  open: boolean;
  onClose: () => void;
  classLevel: string;
  subject: string;
  voiceoverLanguage: 'English' | 'Nepali';
  onApplyImportedLesson: (payload: {
    question: string;
    teacherNotes: TeacherNote[];
    plan: NotebookSolutionPlan;
    report: DetailReport;
    pythonCode: string;
    sceneClassName: string;
  }) => void;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const comma = res.indexOf(',');
      resolve(comma !== -1 ? res.slice(comma + 1) : res);
    };
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

export const NotebookImportModal: React.FC<NotebookImportModalProps> = ({
  open,
  onClose,
  classLevel,
  subject,
  voiceoverLanguage,
  onApplyImportedLesson,
}) => {
  const [files, setFiles] = useState<SelectedNotebookFile[]>([]);
  const [scanning, setScanning] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    imported: ImportedNotebookResult;
    mergedPlan: NotebookSolutionPlan;
    report: DetailReport;
    pythonCode: string;
    sceneClassName: string;
  } | null>(null);
  const [confirmedFlags, setConfirmedFlags] = useState<Record<string, string>>({});

  if (!open) return null;

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = Array.from(e.target.files || []);
    e.target.value = '';
    if (list.length === 0) return;

    setError(null);
    const remainingSlots = Math.max(0, 6 - files.length);
    const toRead = list.slice(0, remainingSlots);
    if (list.length > remainingSlots) {
      setError('Maximum 6 notebook pages can be scanned at once.');
    }

    const nextItems: SelectedNotebookFile[] = [];
    for (const file of toRead) {
      if (file.size > 6 * 1024 * 1024) {
        setError(`"${file.name}" exceeds the 6 MB limit per page.`);
        continue;
      }
      const mimeType = file.type || 'image/jpeg';
      const dataBase64 = await readFileAsBase64(file);
      nextItems.push({
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        name: file.name,
        mimeType,
        sizeBytes: file.size,
        dataBase64,
      });
    }
    setFiles((prev) => [...prev, ...nextItems]);
    setResult(null);
  };

  const moveFile = (index: number, delta: -1 | 1) => {
    setFiles((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const tmp = copy[index];
      copy[index] = copy[target];
      copy[target] = tmp;
      return copy;
    });
  };

  const handleScanPages = async () => {
    if (files.length === 0 || scanning) return;
    setScanning(true);
    setError(null);
    try {
      const resp = await fetch('/api/notebook/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          files: files.map((f) => ({
            name: f.name,
            mimeType: f.mimeType,
            dataBase64: f.dataBase64,
          })),
          classLevel,
          subject,
          language: voiceoverLanguage,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setError(data?.error || 'Could not analyze notebook pages.');
        return;
      }
      setResult(data);
      const initialFlags: Record<string, string> = {};
      for (const fl of data.imported?.unreadableFlags || []) {
        initialFlags[fl.id] = fl.suggested || fl.snippet;
      }
      setConfirmedFlags(initialFlags);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Network error importing notebook pages.');
    } finally {
      setScanning(false);
    }
  };

  const handleApply = () => {
    if (!result) return;
    const confirmedNotes: TeacherNote[] = [...(result.mergedPlan.teacher_notes || [])];
    for (const fl of result.imported.unreadableFlags || []) {
      const val = (confirmedFlags[fl.id] || '').trim();
      if (val && !confirmedNotes.some((n) => n.text.includes(val))) {
        confirmedNotes.push({
          step: 1,
          kind: 'margin_note',
          text: val.slice(0, 40),
          chapter: result.mergedPlan.playbookId,
          source: 'imported',
        });
      }
    }
    onApplyImportedLesson({
      question: result.imported.question || result.mergedPlan.question,
      teacherNotes: confirmedNotes,
      plan: {
        ...result.mergedPlan,
        teacher_notes: confirmedNotes,
      },
      report: result.report,
      pythonCode: result.pythonCode,
      sceneClassName: result.sceneClassName,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="notebook-import-title"
    >
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="notebook-import-title" className="text-base font-semibold text-slate-900">
              Import Handwritten Notebook Pages
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Upload 1–6 photos or PDF pages in order. Reads worked lines, circled parts, side shortcuts, factor tables, and Casio checks.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Upload Dropzone */}
        <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 px-4 py-6 text-center hover:border-blue-500 hover:bg-blue-50/30 transition-colors">
          <Upload className="w-6 h-6 text-blue-700 mb-2" />
          <span className="text-xs font-semibold text-slate-800">
            Select notebook photos or PDF ({files.length}/6 pages)
          </span>
          <span className="mt-1 text-[11px] text-slate-500">
            PNG, JPEG, WEBP, or PDF up to 6 MB each
          </span>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp,application/pdf"
            multiple
            className="hidden"
            onChange={(e) => void handleFilePick(e)}
          />
        </label>

        {/* Page Order List */}
        {files.length > 0 && (
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
            {files.map((f, idx) => (
              <div key={f.id} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <FileImage className="w-4 h-4 text-blue-700 shrink-0" />
                  <span className="font-mono text-[11px] text-slate-500 shrink-0 tabular-nums">
                    Page {idx + 1}
                  </span>
                  <span className="truncate font-medium text-slate-800">{f.name}</span>
                  <span className="text-[11px] text-slate-400 shrink-0 tabular-nums">
                    {Math.round(f.sizeBytes / 1024)} KB
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    aria-label="Move page earlier"
                    disabled={idx === 0}
                    onClick={() => moveFile(idx, -1)}
                    className="inline-flex h-7 w-7 items-center justify-center rounded border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Move page later"
                    disabled={idx === files.length - 1}
                    onClick={() => moveFile(idx, 1)}
                    className="inline-flex h-7 w-7 items-center justify-center rounded border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Remove page"
                    onClick={() => {
                      setFiles((prev) => prev.filter((x) => x.id !== f.id));
                      setResult(null);
                    }}
                    className="inline-flex h-7 w-7 items-center justify-center rounded border border-slate-200 text-red-600 hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-900">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Parsed Result & Confirmation Diff */}
        {result && (
          <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-900">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>Notebook Parsed &amp; Verified</span>
              </div>
              <span className="font-mono text-xs font-bold text-slate-800 tabular-nums">
                Detail Score: {result.report.score}/100
              </span>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-1.5 text-xs">
              <p className="font-semibold text-slate-900">Detected Question</p>
              <p className="text-slate-700">{result.imported.question}</p>
            </div>

            {result.imported.mergeDiffSummary.length > 0 && (
              <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-1 text-xs">
                <p className="font-semibold text-slate-900">Merge Diff (Your Notes + Math Verifier)</p>
                <ul className="list-disc pl-4 text-slate-600 space-y-0.5">
                  {result.imported.mergeDiffSummary.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              </div>
            )}

            {result.imported.unreadableFlags.length > 0 && (
              <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 space-y-2 text-xs">
                <p className="font-semibold text-amber-950">
                  Confirm unclear handwritten text ({result.imported.unreadableFlags.length})
                </p>
                {result.imported.unreadableFlags.map((fl) => (
                  <div key={fl.id} className="space-y-1">
                    <span className="block text-[11px] text-amber-900">
                      {fl.context}: read as &ldquo;{fl.snippet}&rdquo;
                    </span>
                    <input
                      type="text"
                      value={confirmedFlags[fl.id] ?? fl.suggested}
                      onChange={(e) =>
                        setConfirmedFlags((prev) => ({ ...prev, [fl.id]: e.target.value }))
                      }
                      className="min-h-[34px] w-full rounded-lg border border-amber-300 bg-white px-2.5 text-xs text-slate-900"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={files.length === 0 || scanning}
            onClick={() => void handleScanPages()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-100 disabled:opacity-50 cursor-pointer"
          >
            {scanning && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{scanning ? 'Reading Pages...' : result ? 'Re-scan Pages' : 'Scan Notebook Pages'}</span>
          </button>
          {result && (
            <button
              type="button"
              onClick={handleApply}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer"
            >
              Use Imported Notebook Lesson
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

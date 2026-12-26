import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Check,
  FileUp,
  Loader2,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import {
  CODE_LIBRARY_MAX_TAGS,
  guessCodeTitleFromPython,
  type CodeItem,
  type ImportConflictAction,
  type SecretScanMatch,
} from '../../../shared/codeLibraryTypes';
import {
  executeLibraryImport,
  previewLibraryImport,
  type ImportLibraryResponse,
} from './libraryApi';

export interface SaveMetadataFormValues {
  name: string;
  series: string;
  partNo: number | null;
  partOf: number | null;
  classLevel: string;
  subject: string;
  topic: string;
  chapter: string;
  tags: string[];
  notes: string;
  isTemplate: boolean;
}

export const SaveOrEditLibraryModal: React.FC<{
  open: boolean;
  mode: 'create' | 'edit';
  initialItem?: Partial<CodeItem>;
  code?: string;
  busy?: boolean;
  error?: string | null;
  onClose: () => void;
  onSubmit: (values: SaveMetadataFormValues) => void | Promise<void>;
}> = ({ open, mode, initialItem, code, busy, error, onClose, onSubmit }) => {
  const [name, setName] = useState('');
  const [series, setSeries] = useState('');
  const [partNo, setPartNo] = useState('');
  const [partOf, setPartOf] = useState('');
  const [classLevel, setClassLevel] = useState('Class 10');
  const [subject, setSubject] = useState('Compulsory Mathematics');
  const [topic, setTopic] = useState('');
  const [chapter, setChapter] = useState('');
  const [tagsRaw, setTagsRaw] = useState('');
  const [notes, setNotes] = useState('');
  const [isTemplate, setIsTemplate] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(
      initialItem?.name ||
        (code ? guessCodeTitleFromPython(code, 'Untitled Lesson') : 'Untitled Lesson')
    );
    setSeries(initialItem?.series || '');
    setPartNo(initialItem?.partNo != null ? String(initialItem.partNo) : '');
    setPartOf(initialItem?.partOf != null ? String(initialItem.partOf) : '');
    setClassLevel(initialItem?.classLevel || 'Class 10');
    setSubject(initialItem?.subject || 'Compulsory Mathematics');
    setTopic(initialItem?.topic || '');
    setChapter(initialItem?.chapter || '');
    setTagsRaw((initialItem?.tags || []).join(', '));
    setNotes(initialItem?.notes || '');
    setIsTemplate(Boolean(initialItem?.isTemplate));
    setLocalError(null);
  }, [open, initialItem, code]);

  if (!open) return null;

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName || cleanName.length > 120) {
      setLocalError('Name must be between 1 and 120 characters.');
      return;
    }
    if (/[\\/:*?"<>|\x00-\x1f]/.test(cleanName) || cleanName.includes('..')) {
      setLocalError('Name cannot contain path characters (/ \\ : * ? " < > |).');
      return;
    }
    const tags = tagsRaw
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, CODE_LIBRARY_MAX_TAGS);

    const parsedPartNo = partNo.trim() ? Number(partNo) : null;
    const parsedPartOf = partOf.trim() ? Number(partOf) : null;

    setLocalError(null);
    void onSubmit({
      name: cleanName,
      series: series.trim(),
      partNo: parsedPartNo && Number.isFinite(parsedPartNo) && parsedPartNo > 0 ? Math.floor(parsedPartNo) : null,
      partOf: parsedPartOf && Number.isFinite(parsedPartOf) && parsedPartOf > 0 ? Math.floor(parsedPartOf) : null,
      classLevel: classLevel.trim() || 'Class 10',
      subject: subject.trim() || 'Compulsory Mathematics',
      topic: topic.trim(),
      chapter: chapter.trim(),
      tags,
      notes: notes.trim(),
      isTemplate,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 bg-slate-50">
          <h3 className="text-sm font-semibold text-slate-900">
            {mode === 'create' ? 'Save Code to Library' : 'Edit Library Details'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-200 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="p-5 space-y-3.5 max-h-[80vh] overflow-y-auto">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Lesson / Code Name *
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Linear Programming Part 5"
              maxLength={120}
              required
              autoFocus
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="sm:col-span-1">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Series</label>
              <input
                type="text"
                value={series}
                onChange={(e) => setSeries(e.target.value)}
                placeholder="e.g. Linear Programming"
                maxLength={80}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Part No</label>
              <input
                type="number"
                min={1}
                value={partNo}
                onChange={(e) => setPartNo(e.target.value)}
                placeholder="5"
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Of Total</label>
              <input
                type="number"
                min={1}
                value={partOf}
                onChange={(e) => setPartOf(e.target.value)}
                placeholder="9"
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Class</label>
              <select
                value={classLevel}
                onChange={(e) => setClassLevel(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 bg-white focus:border-indigo-500 focus:outline-none"
              >
                <option value="Class 8">Class 8</option>
                <option value="Class 9">Class 9</option>
                <option value="Class 10">Class 10 (SEE)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Subject</label>
              <select
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 bg-white focus:border-indigo-500 focus:outline-none"
              >
                <option value="Compulsory Mathematics">Compulsory Mathematics</option>
                <option value="Optional Mathematics">Optional Mathematics</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Topic</label>
              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g. Feasible Region & Vertices"
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Chapter</label>
              <input
                type="text"
                value={chapter}
                onChange={(e) => setChapter(e.target.value)}
                placeholder="e.g. Algebra"
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Tags (comma separated, up to {CODE_LIBRARY_MAX_TAGS})
            </label>
            <input
              type="text"
              value={tagsRaw}
              onChange={(e) => setTagsRaw(e.target.value)}
              placeholder="e.g. inequality, exam, nepali-voice"
              className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Teacher&apos;s Note
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Reminder on pacing, exam question reference, or common mistake..."
              className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={isTemplate}
              onChange={(e) => setIsTemplate(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span>Save as reusable Template (appears in Templates list)</span>
          </label>

          {(localError || error) && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {localError || error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
            >
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
              <span>{mode === 'create' ? 'Save to Library' : 'Save Changes'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const PreRenderNameModal: React.FC<{
  open: boolean;
  suggestedName: string;
  actionLabel: string;
  onCancel: () => void;
  onConfirm: (opts: {
    name: string;
    series?: string;
    partNo?: number | null;
    partOf?: number | null;
  }) => void;
}> = ({ open, suggestedName, actionLabel, onCancel, onConfirm }) => {
  const [name, setName] = useState(suggestedName);
  const [series, setSeries] = useState('');
  const [partNo, setPartNo] = useState('');
  const [partOf, setPartOf] = useState('');
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(suggestedName || 'Untitled Lesson');
    setSeries('');
    setPartNo('');
    setPartOf('');
    setErr(null);
  }, [open, suggestedName]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = name.trim();
    if (!clean || clean.length > 120) {
      setErr('Please enter a name (1–120 characters).');
      return;
    }
    if (/[\\/:*?"<>|\x00-\x1f]/.test(clean) || clean.includes('..')) {
      setErr('Name cannot contain path characters (/ \\ : * ? " < > |).');
      return;
    }
    const pNo = partNo.trim() ? Number(partNo) : null;
    const pOf = partOf.trim() ? Number(partOf) : null;
    onConfirm({
      name: clean,
      series: series.trim() || undefined,
      partNo: pNo && Number.isFinite(pNo) && pNo > 0 ? Math.floor(pNo) : null,
      partOf: pOf && Number.isFinite(pOf) && pOf > 0 ? Math.floor(pOf) : null,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 bg-slate-50">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-indigo-600" />
            <h3 className="text-sm font-semibold text-slate-900">Name this script in your Library</h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-200 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
          <p className="text-xs text-slate-600">
            Save this script before continuing so every edit, voiceover, and render result is remembered.
          </p>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Name *</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={120}
              required
              autoFocus
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-1">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Series (opt.)</label>
              <input
                type="text"
                value={series}
                onChange={(e) => setSeries(e.target.value)}
                placeholder="Trigonometry"
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Part</label>
              <input
                type="number"
                min={1}
                value={partNo}
                onChange={(e) => setPartNo(e.target.value)}
                placeholder="1"
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Of</label>
              <input
                type="number"
                min={1}
                value={partOf}
                onChange={(e) => setPartOf(e.target.value)}
                placeholder="5"
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
              />
            </div>
          </div>

          {err && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {err}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onCancel}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
            >
              Save &amp; {actionLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const SecretKeyWarningModal: React.FC<{
  open: boolean;
  matches: SecretScanMatch[];
  onMaskAndSave: () => void;
  onCancel: () => void;
}> = ({ open, matches, onMaskAndSave, onCancel }) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4">
      <div className="w-full max-w-md rounded-2xl border border-amber-200 bg-white shadow-xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-amber-100 bg-amber-50 px-5 py-3.5">
          <div className="flex items-center gap-2 text-amber-900">
            <ShieldAlert className="h-4 w-4 text-amber-600" />
            <h3 className="text-sm font-semibold">API Key Detected in Code</h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg p-1 text-amber-700 hover:bg-amber-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-3">
          <p className="text-xs text-slate-700 leading-relaxed">
            API keys must stay on the server in Secrets only and cannot be saved unmasked into the Code Library or backups:
          </p>

          <ul className="space-y-1.5 rounded-lg border border-amber-200 bg-amber-50/50 p-3 text-xs text-amber-950">
            {matches.slice(0, 6).map((m, idx) => (
              <li key={idx} className="flex items-center justify-between gap-2">
                <span className="font-medium">{m.kind} (line {m.line})</span>
                <code className="rounded bg-white px-1.5 py-0.5 text-[11px] border border-amber-200">
                  {m.preview}
                </code>
              </li>
            ))}
          </ul>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onCancel}
              className="rounded-lg border border-slate-300 px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Go back &amp; remove key
            </button>
            <button
              type="button"
              onClick={onMaskAndSave}
              className="rounded-lg bg-amber-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 cursor-pointer"
            >
              Mask key &amp; save
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const LibraryImportModal: React.FC<{
  open: boolean;
  onClose: () => void;
  onImported: () => void;
}> = ({ open, onClose, onImported }) => {
  const [filename, setFilename] = useState('');
  const [zipBase64, setZipBase64] = useState<string | undefined>();
  const [jsonData, setJsonData] = useState<unknown>(undefined);
  const [preview, setPreview] = useState<ImportLibraryResponse | null>(null);
  const [resolutions, setResolutions] = useState<Record<string, ImportConflictAction>>({});
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneMsg, setDoneMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFilename('');
    setZipBase64(undefined);
    setJsonData(undefined);
    setPreview(null);
    setResolutions({});
    setError(null);
    setDoneMsg(null);
  }, [open]);

  if (!open) return null;

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setDoneMsg(null);
    setPreview(null);
    setFilename(file.name);
    setLoadingPreview(true);

    try {
      if (file.name.toLowerCase().endsWith('.json')) {
        const text = await file.text();
        const parsed = JSON.parse(text);
        setJsonData(parsed);
        setZipBase64(undefined);
        const prev = await previewLibraryImport({ jsonData: parsed, filename: file.name });
        setPreview(prev);
        const initRes: Record<string, ImportConflictAction> = {};
        for (const entry of prev.entries) {
          if (entry.status === 'conflict') initRes[entry.importKey] = 'keep-both';
        }
        setResolutions(initRes);
      } else {
        const buf = await file.arrayBuffer();
        const bytes = new Uint8Array(buf);
        let binary = '';
        const chunkSize = 0x8000;
        for (let i = 0; i < bytes.length; i += chunkSize) {
          binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
        }
        const b64 = btoa(binary);
        setZipBase64(b64);
        setJsonData(undefined);
        const prev = await previewLibraryImport({ zipBase64: b64, filename: file.name });
        setPreview(prev);
        const initRes: Record<string, ImportConflictAction> = {};
        for (const entry of prev.entries) {
          if (entry.status === 'conflict') initRes[entry.importKey] = 'keep-both';
        }
        setResolutions(initRes);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to read import file.');
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!preview) return;
    setImporting(true);
    setError(null);
    try {
      const res = await executeLibraryImport({
        zipBase64,
        jsonData,
        filename,
        conflictResolutions: resolutions,
      });
      setDoneMsg(
        `Imported ${res.summary.importedCount} new, replaced ${res.summary.replacedCount}, skipped ${res.summary.skippedCount}.`
      );
      onImported();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Archive className="h-4 w-4 text-indigo-600" />
            <h3 className="text-sm font-semibold text-slate-900">Import Code Library (.zip or .json)</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-200 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
          <label className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-5 text-center hover:border-indigo-400 hover:bg-indigo-50/40 cursor-pointer transition-colors">
            <FileUp className="h-6 w-6 text-indigo-600 mb-1.5" />
            <span className="text-xs font-semibold text-slate-800">
              {filename || 'Choose a MathMotion Library .zip or library.json file'}
            </span>
            <span className="text-[11px] text-slate-500 mt-0.5">
              Or upload any .zip folder of Manim .py scripts
            </span>
            <input
              type="file"
              accept=".zip,.json"
              onChange={handleFilePick}
              className="sr-only"
            />
          </label>

          {loadingPreview && (
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
              <span>Scanning import package...</span>
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {doneMsg && (
            <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
              <span>{doneMsg}</span>
              <button
                type="button"
                onClick={onClose}
                className="rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
              >
                Done
              </button>
            </div>
          )}

          {preview && !doneMsg && (
            <>
              <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-800">
                <span className="text-emerald-700">{preview.summary.newCount} new</span>
                <span className="text-slate-400">·</span>
                <span className="text-slate-600">
                  {preview.summary.existingCount} already exist (same checksum)
                </span>
                <span className="text-slate-400">·</span>
                <span className="text-amber-700">{preview.summary.conflictCount} conflicts</span>
              </div>

              <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-200">
                {preview.entries.map((ent) => (
                  <div
                    key={ent.importKey}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate">{ent.name}</div>
                      <div className="text-[11px] text-slate-500">
                        {ent.series ? `${ent.series}${ent.partNo ? ` · Part ${ent.partNo}` : ''} · ` : ''}
                        {ent.versionCount} version{ent.versionCount === 1 ? '' : 's'}
                      </div>
                    </div>

                    {ent.status === 'new' && (
                      <span className="rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 border border-emerald-200">
                        New
                      </span>
                    )}
                    {ent.status === 'existing' && (
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                        Skip (unchanged)
                      </span>
                    )}
                    {ent.status === 'conflict' && (
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-medium text-amber-700">Name exists:</span>
                        <select
                          value={resolutions[ent.importKey] || 'keep-both'}
                          onChange={(e) =>
                            setResolutions((prev) => ({
                              ...prev,
                              [ent.importKey]: e.target.value as ImportConflictAction,
                            }))
                          }
                          className="rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-950"
                        >
                          <option value="keep-both">Keep both</option>
                          <option value="replace">Replace existing</option>
                          <option value="skip">Skip</option>
                        </select>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Close
            </button>
            {preview && !doneMsg && (
              <button
                type="button"
                disabled={importing}
                onClick={handleConfirmImport}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
              >
                {importing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Confirm Import</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

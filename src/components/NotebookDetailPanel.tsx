import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  Loader2,
  PenLine,
  Plus,
  Sparkles,
  Trash2,
  Volume2,
} from 'lucide-react';
import {
  NOTEBOOK_PATTERN_META,
  collectAllAnnotations,
  fixNarrationNumbers,
  getAnnotationPatternId,
  wrapLineTo40,
  type Annotation,
  type DetailReport,
  type NotebookDetailLevel,
  type NotebookPatternId,
  type NotebookSolutionPlan,
  type TeacherNote,
} from '../../shared/notebookDetail';
import type { PdfPaletteId, VoiceEngineId } from '../../shared/studioOptions';

export const TEACHER_NOTES_STORAGE_KEY = 'mathmotion_chapter_teacher_notes_v1';

export function loadChapterTeacherNotes(chapterKey: string): TeacherNote[] {
  try {
    const raw = window.localStorage.getItem(TEACHER_NOTES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Record<string, TeacherNote[]>;
    const list = parsed?.[chapterKey];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function saveChapterTeacherNotes(chapterKey: string, notes: TeacherNote[]): void {
  try {
    const raw = window.localStorage.getItem(TEACHER_NOTES_STORAGE_KEY);
    const parsed: Record<string, TeacherNote[]> = raw ? JSON.parse(raw) : {};
    parsed[chapterKey] = notes.slice(0, 12);
    window.localStorage.setItem(TEACHER_NOTES_STORAGE_KEY, JSON.stringify(parsed));
  } catch {
    // Ignore localStorage quota issues
  }
}

interface TimelineRow {
  uid: string;
  bucket: 'alt_forms' | 'step' | 'second_methods' | 'reasons_last';
  stepNumber: number;
  indexInBucket: number;
  patternId: NotebookPatternId;
  summary: string;
  narrationText: string;
  annotation: Annotation;
}

function summarizeAnnotation(ann: Annotation): string {
  switch (ann.kind) {
    case 'alt_form':
      return `Alt form: ${ann.latex}`;
    case 'reason_last':
      return `${ann.title}: ${ann.rule_name}`;
    case 'substitution':
      return `Let ${ann.replace_latex} = ${ann.letter}`;
    case 'shortcut':
      return `Shortcut (Class ${ann.from_class}): ${ann.name}`;
    case 'bridge':
      return `Bridge: ${ann.before_latex} = ${ann.after_latex}`;
    case 'procedure':
      return `${ann.name}: ${ann.steps[0] || ''}`;
    case 'standard_form':
      return `Standard form: ${ann.form}`;
    case 'second_method':
      return `2nd Method: ${ann.name}`;
    case 'factor_table': {
      const picked = ann.pairs.find((p) => p.ok);
      return picked
        ? `Factor table for ${ann.target_product} (${picked.a}, ${picked.b})`
        : `Factor table for ${ann.target_product}`;
    }
    case 'key_sequence':
      return `${ann.device}: ${ann.display.join(', ')}`;
    case 'branches':
      return `Branches: ${ann.names.join(' / ') || 'Either / Or'}`;
    case 'rule_reminder':
      return `Rule: ${ann.rule_name}`;
    case 'link':
      return `${ann.from_ref} -> ${ann.to_ref} (${ann.note})`;
    case 'margin_note':
      return ann.text_en;
  }
}

function getAnnotationNarration(ann: Annotation): string {
  switch (ann.kind) {
    case 'reason_last':
      return ann.narration;
    case 'procedure':
      return ann.narration || `${ann.name}. ${ann.steps.join(' ')}`;
    case 'factor_table':
      return ann.narration || ann.sign_rule;
    case 'margin_note':
      return ann.narration || ann.text_en;
    default:
      return ann.narration || summarizeAnnotation(ann);
  }
}

interface NotebookDetailPanelProps {
  plan?: NotebookSolutionPlan;
  report?: DetailReport;
  pythonCode?: string;
  sceneClassName?: string;
  detailLevel?: NotebookDetailLevel;
  colorPalette: PdfPaletteId;
  voiceoverLanguage: 'English' | 'Nepali';
  voiceoverVoice: string;
  voiceoverSpeed: number;
  voiceEngine?: VoiceEngineId;
  voiceStudioModel?: string;
  voiceStudioVoice?: string;
  teacherNotes: TeacherNote[];
  onTeacherNotesChange: (notes: TeacherNote[]) => void;
  onPlanAndReportChange: (next: {
    plan: NotebookSolutionPlan;
    report: DetailReport;
    pythonCode?: string;
  }) => void;
  onRerenderUpdatedCode?: (pythonCode: string, sceneClassName: string) => void;
  isRendering?: boolean;
}

export const NotebookDetailPanel: React.FC<NotebookDetailPanelProps> = ({
  plan,
  report,
  pythonCode,
  sceneClassName,
  colorPalette,
  voiceoverLanguage,
  voiceoverVoice,
  voiceoverSpeed,
  voiceEngine,
  voiceStudioModel,
  voiceStudioVoice,
  teacherNotes,
  onTeacherNotesChange,
  onPlanAndReportChange,
  onRerenderUpdatedCode,
  isRendering,
}) => {
  const [addingPattern, setAddingPattern] = useState<NotebookPatternId | null>(null);
  const [addError, setAddError] = useState<string | null>(null);
  const [showPenForm, setShowPenForm] = useState<boolean>(false);
  const [penStep, setPenStep] = useState<number>(1);
  const [penKind, setPenKind] = useState<TeacherNote['kind']>('margin_note');
  const [penText, setPenText] = useState<string>('');
  const [penNarration, setPenNarration] = useState<string>('');
  const [evaluating, setEvaluating] = useState<boolean>(false);
  const [previewingUid, setPreviewingUid] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const chapterKey = plan?.playbookId || 'general_math';

  const timelineRows = useMemo<TimelineRow[]>(() => {
    if (!plan) return [];
    const rows: TimelineRow[] = [];
    (plan.alt_forms || []).forEach((ann, idx) => {
      rows.push({
        uid: `alt_${idx}`,
        bucket: 'alt_forms',
        stepNumber: 0,
        indexInBucket: idx,
        patternId: getAnnotationPatternId(ann),
        summary: summarizeAnnotation(ann),
        narrationText: getAnnotationNarration(ann),
        annotation: ann,
      });
    });
    (plan.steps || []).forEach((st) => {
      (st.annotations || []).forEach((ann, idx) => {
        rows.push({
          uid: `step_${st.stepNumber}_${idx}`,
          bucket: 'step',
          stepNumber: st.stepNumber,
          indexInBucket: idx,
          patternId: getAnnotationPatternId(ann),
          summary: summarizeAnnotation(ann),
          narrationText: getAnnotationNarration(ann),
          annotation: ann,
        });
      });
    });
    (plan.second_methods || []).forEach((ann, idx) => {
      rows.push({
        uid: `sec_${idx}`,
        bucket: 'second_methods',
        stepNumber: (plan.steps?.length || 0) + 1,
        indexInBucket: idx,
        patternId: getAnnotationPatternId(ann),
        summary: summarizeAnnotation(ann),
        narrationText: getAnnotationNarration(ann),
        annotation: ann,
      });
    });
    (plan.reasons_last || []).forEach((ann, idx) => {
      rows.push({
        uid: `rsn_${idx}`,
        bucket: 'reasons_last',
        stepNumber: (plan.steps?.length || 0) + 2,
        indexInBucket: idx,
        patternId: getAnnotationPatternId(ann),
        summary: summarizeAnnotation(ann),
        narrationText: getAnnotationNarration(ann),
        annotation: ann,
      });
    });
    return rows;
  }, [plan]);

  if (!plan && !report) {
    return null;
  }

  const score = report?.score ?? 0;
  const scoreTone =
    score >= 85
      ? 'bg-emerald-600'
      : score >= 65
        ? 'bg-blue-600'
        : 'bg-amber-500';

  const handleAddMissingDetail = async (patternId: NotebookPatternId) => {
    if (!plan || addingPattern) return;
    setAddingPattern(patternId);
    setAddError(null);
    try {
      const resp = await fetch('/api/notebook/add-detail', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          plan,
          patternId,
          language: voiceoverLanguage,
          colorPalette,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setAddError(data?.error || 'Could not add this detail.');
        return;
      }
      if (!data.added) {
        setAddError(data.reason || `${patternId} did not pass mathematical verification.`);
      }
      if (data.updatedPlan && data.report) {
        onPlanAndReportChange({
          plan: data.updatedPlan,
          report: data.report,
          pythonCode: data.pythonCode || pythonCode,
        });
      }
    } catch (err: unknown) {
      setAddError(err instanceof Error ? err.message : 'Network error adding detail.');
    } finally {
      setAddingPattern(null);
    }
  };

  const reEvaluatePlan = async (updatedPlan: NotebookSolutionPlan) => {
    setEvaluating(true);
    try {
      const resp = await fetch('/api/notebook/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          plan: updatedPlan,
          language: voiceoverLanguage,
          colorPalette,
        }),
      });
      const data = await resp.json();
      if (resp.ok && data.plan && data.report) {
        onPlanAndReportChange({
          plan: data.plan,
          report: data.report,
          pythonCode: data.pythonCode || pythonCode,
        });
      }
    } catch {
      // Ignore transient evaluation errors
    } finally {
      setEvaluating(false);
    }
  };

  const handleMoveRow = async (row: TimelineRow, direction: -1 | 1) => {
    if (!plan) return;
    const cloned: NotebookSolutionPlan = JSON.parse(JSON.stringify(plan));
    if (row.bucket === 'step') {
      const st = cloned.steps.find((s) => s.stepNumber === row.stepNumber);
      if (!st) return;
      const targetIdx = row.indexInBucket + direction;
      if (targetIdx < 0 || targetIdx >= st.annotations.length) return;
      const tmp = st.annotations[row.indexInBucket];
      st.annotations[row.indexInBucket] = st.annotations[targetIdx];
      st.annotations[targetIdx] = tmp;
    } else {
      const arr = cloned[row.bucket] as Annotation[];
      const targetIdx = row.indexInBucket + direction;
      if (!arr || targetIdx < 0 || targetIdx >= arr.length) return;
      const tmp = arr[row.indexInBucket];
      arr[row.indexInBucket] = arr[targetIdx];
      arr[targetIdx] = tmp;
    }
    await reEvaluatePlan(cloned);
  };

  const handleFixNarrationNumbers = async () => {
    if (!plan || evaluating) return;
    const cloned: NotebookSolutionPlan = JSON.parse(JSON.stringify(plan));
    const fixAnn = (ann: Annotation) => {
      if ('narration' in ann && typeof ann.narration === 'string' && ann.narration.trim()) {
        ann.narration = fixNarrationNumbers(ann.narration);
      }
    };
    (cloned.alt_forms || []).forEach(fixAnn);
    (cloned.steps || []).forEach((st) => (st.annotations || []).forEach(fixAnn));
    (cloned.second_methods || []).forEach(fixAnn);
    (cloned.reasons_last || []).forEach(fixAnn);
    if (cloned.summary_narration) {
      cloned.summary_narration = fixNarrationNumbers(cloned.summary_narration);
    }
    await reEvaluatePlan(cloned);
  };

  const handlePreviewRowNarration = async (row: TimelineRow) => {
    if (!row.narrationText.trim()) return;
    setPreviewingUid(row.uid);
    try {
      const resp = await fetch('/api/voiceover/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          script: row.narrationText,
          voiceoverVoice,
          voiceoverLanguage,
          voiceoverSpeed,
          voiceEngine,
          voiceStudioModel,
          voiceStudioVoice,
        }),
      });
      const data = await resp.json();
      if (resp.ok && data?.audioDataUrl) {
        if (audioRef.current) {
          audioRef.current.pause();
        }
        const audio = new Audio(data.audioDataUrl);
        audioRef.current = audio;
        await audio.play().catch(() => {});
      }
    } finally {
      setPreviewingUid(null);
    }
  };

  const handleSaveTeacherPenNote = async () => {
    const cleanText = wrapLineTo40(penText.trim(), 40).join('\n').trim();
    if (!cleanText || !plan) return;
    const note: TeacherNote = {
      step: penStep,
      kind: penKind,
      text: cleanText,
      narration: penNarration.trim() || undefined,
      chapter: chapterKey,
      source: 'manual',
    };
    const nextNotes = [...teacherNotes, note];
    onTeacherNotesChange(nextNotes);
    saveChapterTeacherNotes(chapterKey, nextNotes);

    const cloned: NotebookSolutionPlan = JSON.parse(JSON.stringify(plan));
    cloned.teacher_notes = nextNotes;
    if (penKind === 'margin_note' && cloned.steps.length > 0) {
      const targetStep = cloned.steps.find((s) => s.stepNumber === penStep) || cloned.steps[0];
      targetStep.annotations.push({
        kind: 'margin_note',
        text_en: cleanText,
        narration: note.narration || cleanText,
      });
    } else if (penKind === 'rule_reminder' && cloned.steps.length > 0) {
      const targetStep = cloned.steps.find((s) => s.stepNumber === penStep) || cloned.steps[0];
      targetStep.annotations.push({
        kind: 'rule_reminder',
        rule_name: cleanText.slice(0, 40),
        words: cleanText.slice(0, 40),
        formula_latex: cleanText.slice(0, 40),
        narration: note.narration || cleanText,
      });
    }
    setPenText('');
    setPenNarration('');
    setShowPenForm(false);
    await reEvaluatePlan(cloned);
  };

  const totalFlatCount = plan ? collectAllAnnotations(plan).length : report?.presentPatterns.length || 0;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
      {/* Header + Detail Score Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-blue-700 shrink-0">
            <BookOpen className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                Notebook Detail Report
              </h3>
              {plan && (
                <span className="text-[11px] font-mono text-slate-500">
                  {plan.playbookId}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500">
              {totalFlatCount} verified annotations · {report?.studioReady ? 'Studio-ready passes' : 'Needs attention'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="text-right">
            <span className="block text-[11px] font-medium text-slate-500">Detail Score</span>
            <span className="text-lg font-bold text-slate-900 tabular-nums">{score} / 100</span>
          </div>
          {onRerenderUpdatedCode && pythonCode && sceneClassName && (
            <button
              type="button"
              disabled={isRendering || evaluating}
              onClick={() => onRerenderUpdatedCode(pythonCode, sceneClassName)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Re-render With Edits</span>
            </button>
          )}
        </div>
      </div>

      {/* Score progress bar + Studio-ready checks */}
      <div className="space-y-2">
        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            className={`h-full transition-all duration-300 ${scoreTone}`}
            style={{ width: `${Math.max(4, Math.min(100, score))}%` }}
          />
        </div>
        {report && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 tabular-nums">
            <span className="inline-flex items-center gap-1">
              {report.layoutOverlaps.length === 0 ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5 text-amber-600" />
              )}
              Overlaps: {report.layoutOverlaps.length}
            </span>
            <span className="inline-flex items-center gap-1">
              {report.longLines.length === 0 ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5 text-amber-600" />
              )}
              Lines &gt;40 chars: {report.longLines.length}
            </span>
            <span className="inline-flex items-center gap-1.5">
              {report.narrationLintIssues.length === 0 ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5 text-amber-600" />
              )}
              <span>
                Narration lint: {report.narrationLintIssues.length === 0 ? 'Clean' : `${report.narrationLintIssues.length} note(s)`}
              </span>
              {report.narrationLintIssues.length > 0 && plan && (
                <button
                  type="button"
                  disabled={evaluating}
                  onClick={() => void handleFixNarrationNumbers()}
                  className="ml-1 inline-flex min-h-[24px] items-center rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-800 hover:bg-blue-100 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                  title="Convert digits and Nepali number words into English words"
                >
                  Fix
                </button>
              )}
            </span>
            <span>
              Asserts: {report.assertCount}
            </span>
          </div>
        )}
      </div>

      {/* Missing Details with One-Tap "Add this detail" */}
      {report && report.missingPatterns.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-slate-800">
              Suggested missing notebook details
            </p>
            <span className="text-[11px] text-slate-500">
              Tap to compute, verify math &amp; attach
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {report.missingPatterns.map((pid) => {
              const meta = NOTEBOOK_PATTERN_META[pid];
              const busy = addingPattern === pid;
              return (
                <button
                  key={pid}
                  type="button"
                  disabled={Boolean(addingPattern)}
                  onClick={() => void handleAddMissingDetail(pid)}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 hover:border-blue-400 hover:text-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  title={meta.description}
                >
                  {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-700" /> : <Plus className="w-3.5 h-3.5 text-blue-700" />}
                  <span>
                    + {pid} {meta.shortName}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {addError && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <span>{addError}</span>
        </div>
      )}

      {/* Dropped unverified items transparency note */}
      {report && report.removedUnverified.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-950 space-y-1">
          <p className="font-semibold">
            Deterministic verifier dropped {report.removedUnverified.length} unverified item(s):
          </p>
          <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
            {report.removedUnverified.map((r, i) => (
              <li key={i}>
                {r.patternId} ({r.kind}): {r.reason}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Annotation Timeline + Reorder + Audition */}
      {timelineRows.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-slate-800">
              Annotation Timeline ({timelineRows.length})
            </p>
            <button
              type="button"
              onClick={() => setShowPenForm((v) => !v)}
              className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <PenLine className="w-3.5 h-3.5 text-blue-700" />
              <span>{showPenForm ? 'Close Teacher’s Pen' : 'Add my note'}</span>
            </button>
          </div>

          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white max-h-64 overflow-y-auto">
            {timelineRows.map((row) => (
              <div
                key={row.uid}
                className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-slate-50/60"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] font-semibold text-blue-700 shrink-0 tabular-nums">
                      {row.patternId} · S{row.stepNumber}
                    </span>
                    <span className="truncate font-medium text-slate-800">
                      {row.summary}
                    </span>
                  </div>
                  {row.narrationText && (
                    <p className="mt-0.5 truncate text-[11px] text-slate-500">
                      {row.narrationText}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    aria-label="Move annotation earlier"
                    disabled={evaluating}
                    onClick={() => void handleMoveRow(row, -1)}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Move annotation later"
                    disabled={evaluating}
                    onClick={() => void handleMoveRow(row, 1)}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Hear annotation narration"
                    disabled={previewingUid === row.uid}
                    onClick={() => void handlePreviewRowNarration(row)}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 text-blue-700 hover:bg-blue-50 disabled:opacity-50 cursor-pointer"
                    title="Hear narration for this detail"
                  >
                    {previewingUid === row.uid ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Teacher's Pen Editor */}
      {showPenForm && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-slate-900">
              Teacher’s Pen — Add custom notebook note
            </p>
            <span className="text-[11px] text-slate-500">Saved per chapter for future lessons</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-medium text-slate-700 mb-1">
                Anchor Step
              </label>
              <select
                value={penStep}
                onChange={(e) => setPenStep(Number(e.target.value))}
                className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900"
              >
                <option value={0}>Step 0 (Given / Alt form)</option>
                {(plan?.steps || []).map((st) => (
                  <option key={st.stepNumber} value={st.stepNumber}>
                    Step {st.stepNumber}: {st.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-700 mb-1">
                Note Kind
              </label>
              <select
                value={penKind}
                onChange={(e) => setPenKind(e.target.value as TeacherNote['kind'])}
                className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-900"
              >
                <option value="margin_note">Margin Voice Note (D16)</option>
                <option value="rule_reminder">Rule Reminder / Formula (D14)</option>
                <option value="alt_form">Alt Question Form (D1)</option>
                <option value="reason_last">Reason At Last (D2)</option>
              </select>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] font-medium text-slate-700">
                On-screen note (auto-wrapped at 40 chars/line)
              </label>
              <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                {penText.length} chars
              </span>
            </div>
            <input
              type="text"
              value={penText}
              onChange={(e) => setPenText(e.target.value)}
              placeholder="e.g. Divide both sides by 7 first"
              className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-700 mb-1">
              Optional spoken narration (Nepali + English terms)
            </label>
            <input
              type="text"
              value={penNarration}
              onChange={(e) => setPenNarration(e.target.value)}
              placeholder="e.g. यहाँ दुवै side मा seven ले divide गरौँ।"
              className="min-h-[38px] w-full rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowPenForm(false)}
              className="min-h-[36px] rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!penText.trim() || evaluating}
              onClick={() => void handleSaveTeacherPenNote()}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
            >
              {evaluating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Save Note to Lesson</span>
            </button>
          </div>
        </div>
      )}

      {/* Active Teacher Notes list */}
      {teacherNotes.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold text-slate-600">
            Teacher Notes Attached ({teacherNotes.length})
          </p>
          <div className="space-y-1">
            {teacherNotes.map((tn, idx) => (
              <div
                key={`${tn.step}_${idx}`}
                className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs"
              >
                <span className="truncate text-slate-700">
                  <strong className="font-mono text-[11px] text-blue-700">S{tn.step}</strong> · {tn.text}
                </span>
                <button
                  type="button"
                  aria-label="Remove teacher note"
                  onClick={() => {
                    const next = teacherNotes.filter((_, i) => i !== idx);
                    onTeacherNotesChange(next);
                    saveChapterTeacherNotes(chapterKey, next);
                  }}
                  className="text-slate-400 hover:text-red-600 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

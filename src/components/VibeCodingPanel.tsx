import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  GitCompare,
  Loader2,
  Mic,
  MicOff,
  Play,
  Redo2,
  RefreshCw,
  Send,
  Sparkles,
  Undo2,
  Wand2,
} from 'lucide-react';
import {
  AI_CODE_PROVIDER_OPTIONS,
  ARENA_MODEL_PRESETS,
  DEFAULT_AI_CODE_PROVIDER,
  DEFAULT_ARENA_MODEL,
  normalizeAiCodeProvider,
  normalizeArenaModel,
  type AiCodeProvider,
  type ArenaModelSpec,
  type ChapterMetadata,
  type PdfPaletteId,
} from '../../shared/studioOptions';
import { fixNarrationNumbers } from '../../shared/notebookDetail';
import {
  computeSimpleLineDiff,
  loadVibeHistory,
  pushVibeSnapshot,
  type VibeHistorySnapshot,
} from '../utils/vibeHistoryIdb';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionInstanceLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const PRE_CODE_QUICK_CHIPS: Array<{ label: string; instruction: string }> = [
  {
    label: 'Add a focus-catching hook',
    instruction: 'Add a 10-second visual focus-catching hook opening with motion in the first second and a clear curiosity question before any title card.',
  },
  {
    label: 'Make it slower and fuller',
    instruction: 'Make the lesson calmer, slower, and fuller step-by-step with explicit pauses and bridge steps so students can write every line.',
  },
  {
    label: 'Add exam-style solution',
    instruction: 'Add a clean Nepal CDC SEE exam-style Given / To find / Solution / Therefore section plus one Exam Tip card highlighting a common mistake.',
  },
  {
    label: 'Add a worked recall example',
    instruction: 'Add a small worked recall example card right next to the main rule before solving the full numerical problem.',
  },
];

export interface VibeCodingPanelProps {
  scopeKey: string;
  code: string;
  sceneName: string;
  prompt: string;
  classLevel: string;
  subject: string;
  topic?: string;
  palette: PdfPaletteId;
  backgroundColor: 'dark' | 'white';
  orientation: '16:9' | '9:16';
  durationSec: number;
  voiceoverLanguage: 'English' | 'Nepali';
  chapters: ChapterMetadata[];
  isRendering: boolean;
  onApplyPrompt: (nextPrompt: string) => void;
  onApplyPatchedCode: (
    nextCode: string,
    nextSceneName?: string,
    summary?: string,
    libraryMeta?: { libraryItemId?: string; libraryVersionId?: string; libraryVersionNumber?: number }
  ) => void;
  libraryItemId?: string;
  onPreviewChapters?: (chapterIds: string[], updatedCode: string) => void;
  onRunAuditPolish?: (instruction: string) => void;
  runningAuditPolish?: boolean;
  aiProvider?: AiCodeProvider;
  arenaModel?: string;
  arenaModels?: ArenaModelSpec[];
  arenaConfigured?: boolean;
  onChangeAiProvider?: (provider: AiCodeProvider) => void;
  onChangeArenaModel?: (modelId: string) => void;
  onRefreshArenaModels?: () => void;
  compact?: boolean;
}

export const VibeCodingPanel: React.FC<VibeCodingPanelProps> = ({
  scopeKey,
  code,
  sceneName,
  prompt,
  classLevel,
  subject,
  topic,
  palette,
  backgroundColor,
  orientation,
  durationSec,
  voiceoverLanguage,
  chapters,
  isRendering,
  onApplyPrompt,
  onApplyPatchedCode,
  libraryItemId,
  onPreviewChapters,
  onRunAuditPolish,
  runningAuditPolish = false,
  aiProvider,
  arenaModel,
  arenaModels,
  arenaConfigured = false,
  onChangeAiProvider,
  onChangeArenaModel,
  onRefreshArenaModels,
  compact = false,
}) => {
  const hasCode = code.trim().length > 0;
  const [instruction, setInstruction] = useState<string>('');
  const [editTarget, setEditTarget] = useState<'picture' | 'voice'>('picture');
  const [modelTier, setModelTier] = useState<'fast' | 'careful'>('fast');
  const [localAiProvider, setLocalAiProvider] = useState<AiCodeProvider>(DEFAULT_AI_CODE_PROVIDER);
  const [localArenaModel, setLocalArenaModel] = useState<string>(DEFAULT_ARENA_MODEL);
  const effectiveProvider = normalizeAiCodeProvider(aiProvider ?? localAiProvider);
  const effectiveArenaModel = normalizeArenaModel(arenaModel ?? localArenaModel);
  const availableArenaModels = arenaModels && arenaModels.length > 0 ? arenaModels : ARENA_MODEL_PRESETS;
  const isListedArenaModel = availableArenaModels.some((m) => m.id === effectiveArenaModel);
  const [showCustomModelInput, setShowCustomModelInput] = useState<boolean>(!isListedArenaModel);
  const [customModelDraft, setCustomModelDraft] = useState<string>(
    !isListedArenaModel ? effectiveArenaModel : ''
  );
  const handleSelectProvider = (next: AiCodeProvider) => {
    setLocalAiProvider(next);
    onChangeAiProvider?.(next);
  };
  const handleSelectArenaModel = (rawId: string) => {
    const clean = normalizeArenaModel(rawId);
    setLocalArenaModel(clean);
    onChangeArenaModel?.(clean);
  };

  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [sessionTokens, setSessionTokens] = useState<number>(0);

  // Pre-code prompt suggestion response
  const [ideaResult, setIdeaResult] = useState<{
    assessment: string;
    enhancedPrompt: string;
    alternativeLabel: string;
    alternativePrompt: string;
    providerUsed?: 'gemini' | 'arena';
    modelUsed?: string;
  } | null>(null);

  // Post-code vibe edit result
  const [lastEdit, setLastEdit] = useState<{
    summary: string;
    changedBlocks: string[];
    risks: string[];
    lintIssues: Array<{ blockId: string; issues: string[] }>;
    beforeCode: string;
    afterCode: string;
    sceneClassName: string;
    providerUsed?: 'gemini' | 'arena';
    modelUsed?: string;
  } | null>(null);
  const [showDiff, setShowDiff] = useState<boolean>(false);

  // IndexedDB version stack (last 20 versions)
  const [historySnapshots, setHistorySnapshots] = useState<VibeHistorySnapshot[]>([]);
  const [historyCursor, setHistoryCursor] = useState<number>(-1);
  const [chatHistory, setChatHistory] = useState<Array<{ role: 'user' | 'assistant'; text: string }>>([]);

  // Web Speech API mic
  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const [listening, setListening] = useState<boolean>(false);
  const speechSupported = useMemo(() => {
    if (typeof window === 'undefined') return false;
    const w = window as unknown as Record<string, unknown>;
    return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
  }, []);

  useEffect(() => {
    let active = true;
    void loadVibeHistory(scopeKey).then((items) => {
      if (!active) return;
      setHistorySnapshots(items);
      setHistoryCursor(items.length - 1);
    });
    return () => {
      active = false;
    };
  }, [scopeKey]);

  const toggleMic = useCallback(() => {
    if (listening && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      setListening(false);
      return;
    }
    const w = window as unknown as Record<string, unknown>;
    const Ctor = (w.SpeechRecognition || w.webkitSpeechRecognition) as
      | (new () => SpeechRecognitionInstanceLike)
      | undefined;
    if (!Ctor) return;
    try {
      const rec = new Ctor();
      rec.lang = voiceoverLanguage === 'Nepali' ? 'ne-NP' : 'en-US';
      rec.interimResults = false;
      rec.continuous = false;
      rec.onresult = (ev) => {
        const parts: string[] = [];
        for (let i = 0; i < ev.results.length; i++) {
          const item = ev.results[i];
          if (item?.[0]?.transcript) {
            parts.push(item[0].transcript);
          }
        }
        const spoken = parts.join(' ').trim();
        if (spoken) {
          setInstruction((prev) => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken));
        }
      };
      rec.onerror = () => {
        setListening(false);
      };
      rec.onend = () => {
        setListening(false);
      };
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
    }
  }, [listening, voiceoverLanguage]);

  const handleAskIdea = async (customText?: string) => {
    const query = (customText ?? instruction).trim();
    const basePrompt = prompt.trim();
    if ((!query && !basePrompt) || loading || isRendering) return;

    const combined = basePrompt && query
      ? `${basePrompt}\n\nTeacher refinement request: ${query}`
      : query || basePrompt;

    setLoading(true);
    setError(null);
    try {
      const resp = await fetch('/api/prompts/suggest-animo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: combined,
          classLevel,
          subject,
          colorPalette: palette,
          backgroundColor,
          orientation,
          durationSec,
          aiProvider: effectiveProvider,
          arenaModel: effectiveArenaModel,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        assessment?: string;
        enhancedPrompt?: string;
        alternativeLabel?: string;
        alternativePrompt?: string;
        providerUsed?: 'gemini' | 'arena';
        modelUsed?: string;
        error?: string;
      };
      if (!resp.ok || !data.enhancedPrompt) {
        setError(data.error || `Could not get AI prompt suggestion (HTTP ${resp.status}).`);
        return;
      }
      setIdeaResult({
        assessment: data.assessment || '',
        enhancedPrompt: data.enhancedPrompt,
        alternativeLabel: data.alternativeLabel || 'Alternative Hook',
        alternativePrompt: data.alternativePrompt || '',
        providerUsed: data.providerUsed,
        modelUsed: data.modelUsed,
      });
      if (query) setInstruction('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Network error talking to AI engine.');
    } finally {
      setLoading(false);
    }
  };

  const handleVibeEdit = async (customText?: string) => {
    const query = (customText ?? instruction).trim();
    if (!query || !hasCode || loading || isRendering) return;

    setLoading(true);
    setError(null);
    try {
      const beforeSnapshot = code;
      const resp = await fetch('/api/vibe/edit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: beforeSnapshot,
          instruction: query,
          history: chatHistory.slice(-6),
          palette,
          orientation,
          chapterContext: chapters.map((ch) => ({
            id: ch.id,
            title: ch.title,
            blocks: ch.blocks,
          })),
          editTarget,
          modelTier,
          aiProvider: effectiveProvider,
          arenaModel: effectiveArenaModel,
          sceneName,
          classLevel,
          subject,
          topic,
          voiceoverLanguage,
          libraryItemId,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        patchedCode?: string;
        sceneClassName?: string;
        summary?: string;
        changedBlocks?: string[];
        risks?: string[];
        tokensUsed?: number;
        lintIssues?: Array<{ blockId: string; issues: string[] }>;
        libraryItemId?: string;
        libraryVersionId?: string;
        libraryVersionNumber?: number;
        providerUsed?: 'gemini' | 'arena';
        modelUsed?: string;
        error?: string;
      };
      if (!resp.ok || !data.patchedCode) {
        setError(data.error || `Vibe edit failed (HTTP ${resp.status}).`);
        return;
      }

      const nextCode = data.patchedCode;
      const nextScene = data.sceneClassName || sceneName;
      const summary = data.summary || 'Updated animation script.';
      const changedBlocks = Array.isArray(data.changedBlocks) ? data.changedBlocks : [];
      const risks = Array.isArray(data.risks) ? data.risks : [];
      const lintIssues = Array.isArray(data.lintIssues) ? data.lintIssues : [];

      if (typeof data.tokensUsed === 'number' && data.tokensUsed > 0) {
        setSessionTokens((prev) => prev + data.tokensUsed!);
      }

      const nextStack = await pushVibeSnapshot({
        scopeKey,
        prevCode: beforeSnapshot,
        code: nextCode,
        summary,
        changedBlocks,
        instruction: query,
      });
      setHistorySnapshots(nextStack);
      setHistoryCursor(nextStack.length - 1);

      setChatHistory((prev) => [
        ...prev.slice(-4),
        { role: 'user', text: query },
        { role: 'assistant', text: summary },
      ]);

      setLastEdit({
        summary,
        changedBlocks,
        risks,
        lintIssues,
        beforeCode: beforeSnapshot,
        afterCode: nextCode,
        sceneClassName: nextScene,
        providerUsed: data.providerUsed,
        modelUsed: data.modelUsed,
      });

      onApplyPatchedCode(
        nextCode,
        nextScene,
        summary,
        data.libraryItemId
          ? {
              libraryItemId: data.libraryItemId,
              libraryVersionId: data.libraryVersionId,
              libraryVersionNumber: data.libraryVersionNumber,
            }
          : undefined
      );
      setInstruction('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Network error applying vibe edit.');
    } finally {
      setLoading(false);
    }
  };

  const canUndo = hasCode && historySnapshots.length > 0 && historyCursor >= 0;
  const canRedo = hasCode && historyCursor < historySnapshots.length - 1;

  const handleUndo = () => {
    if (!canUndo || isRendering) return;
    const currentSnap = historySnapshots[historyCursor];
    const targetCode =
      historyCursor > 0
        ? historySnapshots[historyCursor - 1].code
        : currentSnap?.prevCode || '';
    if (!targetCode) return;
    setHistoryCursor((c) => c - 1);
    setLastEdit((prev) =>
      prev
        ? {
            ...prev,
            beforeCode: code,
            afterCode: targetCode,
            summary: `Reverted: ${currentSnap?.summary || 'previous edit'}`,
          }
        : null
    );
    onApplyPatchedCode(targetCode, sceneName, 'Reverted to previous version');
  };

  const handleRedo = () => {
    if (!canRedo || isRendering) return;
    const nextIdx = historyCursor + 1;
    const nextSnap = historySnapshots[nextIdx];
    if (!nextSnap?.code) return;
    setHistoryCursor(nextIdx);
    setLastEdit((prev) =>
      prev
        ? {
            ...prev,
            beforeCode: nextSnap.prevCode || code,
            afterCode: nextSnap.code,
            summary: `Restored: ${nextSnap.summary}`,
            changedBlocks: nextSnap.changedBlocks,
          }
        : null
    );
    onApplyPatchedCode(nextSnap.code, sceneName, `Restored: ${nextSnap.summary}`);
  };

  const handleFixNarrationNumbersInCode = () => {
    if (!hasCode || isRendering) return;
    const patched = code.replace(
      /(voiceover\s*\(\s*text\s*=\s*)((?:"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'))/g,
      (_m, prefix: string, quoted: string) => {
        const quote = quoted.startsWith('"""')
          ? '"""'
          : quoted.startsWith("'''")
            ? "'''"
            : quoted[0];
        const inner = quoted.slice(quote.length, quoted.length - quote.length);
        const fixedInner = fixNarrationNumbers(inner).replace(/\\/g, '\\\\');
        if (quote.length === 3) {
          return `${prefix}${quote}${fixedInner}${quote}`;
        }
        const safe = fixedInner.replace(new RegExp(quote, 'g'), `\\${quote}`);
        return `${prefix}${quote}${safe}${quote}`;
      }
    );
    if (patched !== code) {
      onApplyPatchedCode(patched, sceneName, 'Converted narration digits/Nepali words to English words.');
      if (lastEdit) {
        setLastEdit({
          ...lastEdit,
          afterCode: patched,
          lintIssues: [],
        });
      }
    }
  };

  const matchedChapterIds = useMemo(() => {
    if (!lastEdit || chapters.length === 0) return [];
    if (lastEdit.changedBlocks.length === 0) {
      return [chapters[0].id];
    }
    const ids = new Set<string>();
    for (const blk of lastEdit.changedBlocks) {
      const clean = String(blk).trim();
      for (const ch of chapters) {
        if (ch.blocks.includes(clean) || ch.id === clean) {
          ids.add(ch.id);
        }
      }
    }
    if (ids.size === 0) {
      return [chapters[0].id];
    }
    return Array.from(ids);
  }, [lastEdit, chapters]);

  const diffLines = useMemo(() => {
    if (!showDiff || !lastEdit) return [];
    return computeSimpleLineDiff(lastEdit.beforeCode, lastEdit.afterCode);
  }, [showDiff, lastEdit]);

  return (
    <div
      className={`rounded-xl border border-slate-200 bg-slate-50/80 ${
        compact ? 'p-3' : 'p-3.5'
      } space-y-2.5`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Sparkles className="w-4 h-4 text-blue-700 shrink-0" />
          <span className="text-xs font-semibold text-slate-900">
            {hasCode
              ? 'Vibe code this animation'
              : effectiveProvider === 'arena'
                ? 'Talk to Arena LLM about this idea'
                : effectiveProvider === 'gemini'
                  ? 'Talk to Gemini about this idea'
                  : 'Talk to AI about this idea (Gemini · Arena fallback)'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {hasCode && (
            <>
              <button
                type="button"
                disabled={!canUndo || isRendering}
                onClick={handleUndo}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Undo2 className="w-3.5 h-3.5" />
                <span>Undo</span>
              </button>
              <button
                type="button"
                disabled={!canRedo || isRendering}
                onClick={handleRedo}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Redo2 className="w-3.5 h-3.5" />
                <span>Redo</span>
              </button>
              {lastEdit && (
                <button
                  type="button"
                  onClick={() => setShowDiff((v) => !v)}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <GitCompare className="w-3.5 h-3.5 text-blue-700" />
                  <span>Compare</span>
                  {showDiff ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </button>
              )}
              {sessionTokens > 0 && (
                <span className="text-[11px] font-medium text-slate-500 tabular-nums whitespace-nowrap shrink-0">
                  {sessionTokens.toLocaleString()} tok
                </span>
              )}
            </>
          )}
          {hasCode && onRunAuditPolish && (
            <button
              type="button"
              disabled={runningAuditPolish || isRendering || !hasCode}
              onClick={() => onRunAuditPolish(instruction)}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {runningAuditPolish ? <Loader2 className="w-3 h-3 animate-spin" /> : null}
              <span>Audit &amp; Polish</span>
            </button>
          )}
        </div>
      </div>

      {/* AI Engine & Secondary Arena LLM Model Selector */}
      <div className="flex flex-col gap-1.5 rounded-lg border border-slate-200/80 bg-white px-2.5 py-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5">
            {AI_CODE_PROVIDER_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                title={opt.description}
                onClick={() => handleSelectProvider(opt.id)}
                className={`min-h-[30px] rounded px-2 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  effectiveProvider === opt.id
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                {opt.shortLabel}
              </button>
            ))}
          </div>

          {effectiveProvider !== 'gemini' && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-slate-500">
                {effectiveProvider === 'arena' ? 'Model:' : 'Fallback model:'}
              </span>
              <select
                aria-label="Arena LLM model"
                value={showCustomModelInput || !isListedArenaModel ? '__custom__' : effectiveArenaModel}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === '__custom__') {
                    setShowCustomModelInput(true);
                    setCustomModelDraft(effectiveArenaModel);
                  } else {
                    setShowCustomModelInput(false);
                    handleSelectArenaModel(val);
                  }
                }}
                className="min-h-[30px] max-w-[210px] rounded-md border border-slate-200 bg-slate-50 px-2 text-[11px] font-medium text-slate-800 focus:border-blue-600 focus:bg-white focus:outline-none"
              >
                {availableArenaModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label} ({m.group})
                  </option>
                ))}
                <option value="__custom__">Custom model ID...</option>
              </select>
              {onRefreshArenaModels && (
                <button
                  type="button"
                  onClick={onRefreshArenaModels}
                  title="Refresh live Arena model list"
                  aria-label="Refresh Arena models"
                  className="inline-flex min-h-[30px] min-w-[30px] items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                </button>
              )}
            </div>
          )}
        </div>

        {effectiveProvider !== 'gemini' && (showCustomModelInput || !isListedArenaModel) && (
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={customModelDraft}
              onChange={(e) => {
                const raw = e.target.value;
                setCustomModelDraft(raw);
                if (raw.trim()) {
                  handleSelectArenaModel(raw);
                }
              }}
              placeholder="Enter Arena model ID (e.g. claude-sonnet-4-5, gpt-5.2, custom slug)"
              className="min-h-[32px] flex-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 text-[11px] font-mono text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
            />
          </div>
        )}

        {effectiveProvider === 'arena' && !arenaConfigured && (
          <p className="text-[11px] text-amber-800">
            Add <span className="font-mono">ARENA_API_KEY</span> in AI Studio Settings &rarr; Secrets and restart the server to activate Arena LLM.
          </p>
        )}
      </div>

      {/* Mode toggles: Picture vs Voice-only + Fast vs Careful (post-code) */}
      {hasCode ? (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
            <button
              type="button"
              onClick={() => setEditTarget('picture')}
              className={`min-h-[34px] rounded-md px-2.5 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                editTarget === 'picture'
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              Edit picture
            </button>
            <button
              type="button"
              onClick={() => setEditTarget('voice')}
              className={`min-h-[34px] rounded-md px-2.5 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                editTarget === 'voice'
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              Edit voice-over only
            </button>
          </div>

          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
            <button
              type="button"
              onClick={() => setModelTier('fast')}
              className={`min-h-[34px] rounded-md px-2.5 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                modelTier === 'fast'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              Fast (Flash)
            </button>
            <button
              type="button"
              onClick={() => setModelTier('careful')}
              className={`min-h-[34px] rounded-md px-2.5 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                modelTier === 'careful'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              Careful (Pro)
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {PRE_CODE_QUICK_CHIPS.map((chip) => (
            <button
              key={chip.label}
              type="button"
              disabled={loading || isRendering}
              onClick={() => void handleAskIdea(chip.instruction)}
              className="min-h-[36px] rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-blue-300 hover:bg-blue-50/70 hover:text-blue-900 disabled:opacity-45 transition-colors cursor-pointer"
            >
              {chip.label}
            </button>
          ))}
        </div>
      )}

      {/* Single-column mobile-friendly input + buttons (>= 44px touch targets) */}
      <div className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          value={instruction}
          onChange={(e) => setInstruction(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              if (hasCode) {
                void handleVibeEdit();
              } else {
                void handleAskIdea();
              }
            }
          }}
          placeholder={
            hasCode
              ? editTarget === 'voice'
                ? 'e.g. Slow down Nepali voice-over on block 3 and keep terms in English'
                : 'e.g. Make the hook bigger, slow step 3, or highlight the LCM'
              : effectiveProvider === 'arena'
                ? 'Ask Arena LLM how to strengthen the hook, pacing, or visual metaphor...'
                : 'Ask AI how to strengthen the hook, pacing, or visual metaphor...'
          }
          className="min-h-[44px] w-full flex-1 rounded-lg border border-slate-200 bg-white px-3 text-sm sm:text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
        />

        <div className="flex items-center gap-2 shrink-0">
          {speechSupported && (
            <button
              type="button"
              disabled={isRendering}
              onClick={toggleMic}
              title={listening ? 'Stop voice input' : `Speak instruction (${voiceoverLanguage})`}
              aria-label={listening ? 'Stop voice input' : 'Speak instruction'}
              className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border px-3 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 ${
                listening
                  ? 'border-red-300 bg-red-50 text-red-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
          )}

          <button
            type="button"
            disabled={
              loading ||
              isRendering ||
              (hasCode ? !instruction.trim() : !instruction.trim() && !prompt.trim())
            }
            onClick={() => (hasCode ? void handleVibeEdit() : void handleAskIdea())}
            className="inline-flex min-h-[44px] flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            <span>
              {loading
                ? 'Working...'
                : hasCode
                  ? 'Apply Vibe Edit'
                  : effectiveProvider === 'arena'
                    ? 'Ask Arena'
                    : effectiveProvider === 'gemini'
                      ? 'Ask Gemini'
                      : 'Ask AI'}
            </span>
          </button>
        </div>
      </div>

      {isRendering && instruction.trim().length > 0 && (
        <p className="text-xs font-medium text-amber-800">
          Edits will apply after the render finishes.
        </p>
      )}
      {isRendering && !instruction.trim() && (
        <p className="text-[11px] text-slate-500">
          Render in progress — Vibe Coding pauses until this render completes.
        </p>
      )}

      {error && <p className="text-xs text-red-700">{error}</p>}

      {/* Pre-code prompt suggestion response */}
      {!hasCode && ideaResult && (
        <div className="rounded-lg border border-blue-200 bg-white p-3 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-semibold text-slate-900">
                {ideaResult.providerUsed === 'arena' ? 'Arena Prompt Upgrade' : 'AI Prompt Upgrade'}
              </p>
              {ideaResult.providerUsed === 'arena' && (
                <span className="text-[11px] font-medium text-indigo-700">
                  Arena · {ideaResult.modelUsed || effectiveArenaModel}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setIdeaResult(null)}
              className="text-[11px] text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
          {ideaResult.assessment && (
            <p className="text-xs text-slate-600 leading-relaxed">{ideaResult.assessment}</p>
          )}
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-800 leading-relaxed max-h-48 overflow-y-auto whitespace-pre-wrap">
            {ideaResult.enhancedPrompt}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={isRendering}
              onClick={() => {
                onApplyPrompt(ideaResult.enhancedPrompt);
                setIdeaResult(null);
              }}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>Use this prompt</span>
            </button>
            {ideaResult.alternativePrompt && (
              <button
                type="button"
                disabled={isRendering}
                onClick={() => {
                  onApplyPrompt(ideaResult.alternativePrompt);
                  setIdeaResult(null);
                }}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Use {ideaResult.alternativeLabel}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Post-code summary, risks, diff & Preview changed chapter */}
      {hasCode && lastEdit && (
        <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-semibold text-slate-900">{lastEdit.summary}</p>
                {lastEdit.providerUsed === 'arena' && (
                  <span className="text-[11px] font-medium text-indigo-700">
                    via Arena ({lastEdit.modelUsed || effectiveArenaModel})
                  </span>
                )}
              </div>
              {lastEdit.changedBlocks.length > 0 && (
                <p className="text-[11px] text-slate-500">
                  Changed blocks: <span className="font-mono">{lastEdit.changedBlocks.join(', ')}</span>
                </p>
              )}
            </div>
            {onPreviewChapters && chapters.length > 0 && (
              <button
                type="button"
                disabled={isRendering}
                onClick={() => onPreviewChapters(matchedChapterIds, lastEdit.afterCode)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                <span>
                  Preview changed chapter{matchedChapterIds.length > 1 ? `s (${matchedChapterIds.join(', ')})` : ` (${matchedChapterIds[0]})`}
                </span>
              </button>
            )}
          </div>

          {lastEdit.risks.length > 0 && (
            <div className="rounded-md border border-amber-200 bg-amber-50/70 px-2.5 py-2 text-[11px] text-amber-900 space-y-0.5">
              {lastEdit.risks.map((r, idx) => (
                <p key={idx}>• {r}</p>
              ))}
            </div>
          )}

          {lastEdit.lintIssues.length > 0 && (
            <div className="rounded-md border border-amber-200 bg-amber-50/70 px-2.5 py-2 text-[11px] text-amber-900 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">
                  Narration lint ({lastEdit.lintIssues.length} block{lastEdit.lintIssues.length === 1 ? '' : 's'})
                </span>
                <button
                  type="button"
                  disabled={isRendering}
                  onClick={handleFixNarrationNumbersInCode}
                  className="inline-flex min-h-[30px] items-center rounded-md border border-amber-300 bg-white px-2.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer"
                >
                  Fix voice numbers
                </button>
              </div>
              {lastEdit.lintIssues.slice(0, 3).map((item) => (
                <p key={item.blockId}>
                  Block {item.blockId}: {item.issues.join('; ')}
                </p>
              ))}
            </div>
          )}

          {showDiff && (
            <div className="rounded-lg border border-slate-200 bg-slate-950 text-slate-100 p-2.5 font-mono text-[11px] overflow-x-auto max-h-64 overflow-y-auto space-y-0.5">
              {diffLines.length === 0 ? (
                <p className="text-slate-400">No textual differences detected.</p>
              ) : (
                diffLines.map((d, idx) => (
                  <div
                    key={idx}
                    className={`whitespace-pre px-1.5 py-0.5 rounded-sm ${
                      d.type === 'added'
                        ? 'bg-emerald-950/80 text-emerald-200'
                        : d.type === 'removed'
                          ? 'bg-rose-950/80 text-rose-200'
                          : 'text-slate-400'
                    }`}
                  >
                    {d.type === 'added' ? '+' : d.type === 'removed' ? '-' : ' '} {d.text}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

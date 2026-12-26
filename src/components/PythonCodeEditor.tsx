import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ClipboardPaste, Copy, FileUp, Loader2, Trash2, Undo2, Wand2 } from 'lucide-react';

interface PythonCodeEditorProps {
  code: string;
  onChange: (nextCode: string) => void;
  detectedScenes: string[];
  selectedScene: string;
  onSelectScene: (scene: string) => void;
  syntaxError?: string;
  onClear?: () => void;
  onUndo?: () => void;
  canUndo?: boolean;
  onAutoFix?: () => void;
  autoFixing?: boolean;
  autoFixMessage?: string | null;
  autoFixIsError?: boolean;
  onCodeImported?: (code: string, source: 'pasted' | 'uploaded-file', filename?: string) => void;
  compact?: boolean;
}

export function normalizePastedPythonCode(raw: string): string {
  let clean = raw
    .replace(/\r\n?/g, '\n')
    .replace(/[\u2028\u2029]/g, '\n')
    .replace(/\u00A0/g, ' ')
    .replace(/[\u200B-\u200D\uFEFF\u2060]/g, '')
    .replace(/^\t+/gm, (tabs) => '    '.repeat(tabs.length));

  // Strip surrounding ```python ... ``` or ``` ... ``` markdown fences if pasted from chat/docs
  const trimmed = clean.trim();
  const fenceMatch = trimmed.match(/^```(?:python3?|py)?\s*\n([\s\S]*?)\n?```$/i);
  if (fenceMatch) {
    clean = fenceMatch[1];
  }
  return clean;
}

function cleanFullPastedScript(raw: string): string {
  let clean = normalizePastedPythonCode(raw)
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2018\u2019]/g, "'");

  const fencedBlockMatch = clean.match(/```(?:python3?|py)?[ \t]*\n([\s\S]*?)\n?```/i);
  if (
    fencedBlockMatch &&
    /\b(?:from\s+\w+|import\s+\w+|class\s+\w+|def\s+\w+|self\.play)\b/.test(fencedBlockMatch[1])
  ) {
    clean = fencedBlockMatch[1];
  } else {
    clean = clean
      .replace(/^[ \t]*```(?:python3?|py)?[ \t]*\n/i, '')
      .replace(/\n[ \t]*```[ \t]*$/i, '');
  }

  clean = clean.replace(
    /^(?:[ \t]*(?:python3?|py|copy\s+code|copy|code|manim)[ \t]*\n)+(?=[ \t]*(?:#|from\s|import\s|class\s|def\s|@|\w+\s*=|\d{1,4}(?:[ \t]*[:|│][ \t]?|[ \t]{2})))/i,
    ''
  );

  const lines = clean.split('\n');
  let numberedCount = 0;
  let expectedNum = 1;
  for (const ln of lines) {
    if (!ln.trim()) continue;
    const m = ln.match(/^[ \t]*(\d{1,4})(?:[ \t]*[:|│][ \t]?|[ \t]{2})/);
    if (m && Number(m[1]) === expectedNum) {
      numberedCount++;
      expectedNum++;
      if (numberedCount >= 3) break;
    } else if (numberedCount === 0) {
      continue;
    } else {
      break;
    }
  }
  if (numberedCount >= 3) {
    clean = lines
      .map((ln) => ln.replace(/^[ \t]*\d{1,4}(?:[ \t]*[:|│][ \t]?|[ \t]{2})/, ''))
      .join('\n');
  }

  const dedentLines = clean.split('\n');
  const nonEmpty = dedentLines.filter((l) => l.trim().length > 0);
  if (nonEmpty.length > 0) {
    const minIndent = nonEmpty.reduce(
      (min, l) => Math.min(min, l.length - l.trimStart().length),
      Infinity
    );
    if (Number.isFinite(minIndent) && minIndent > 0) {
      clean = dedentLines.map((l) => (l.trim().length > 0 ? l.slice(minIndent) : '')).join('\n');
    }
  }

  // Remove accidental duplicate copy of the exact same Manim script pasted twice back-to-back
  const postLines = clean.split('\n');
  const importIdxs: number[] = [];
  for (let i = 0; i < postLines.length; i++) {
    if (/^[ \t]*from\s+manim\s+import\s+\*/.test(postLines[i])) {
      importIdxs.push(i);
    }
  }
  if (importIdxs.length >= 2) {
    const first = importIdxs[0];
    for (let k = 1; k < importIdxs.length; k++) {
      const second = importIdxs[k];
      if (second - first < 20) continue;
      const headSig = postLines
        .slice(first, first + 30)
        .map((l) => l.trim())
        .filter((l) => l.length > 0 && !l.startsWith('#'))
        .slice(0, 6);
      const dupSig = postLines
        .slice(second, second + 30)
        .map((l) => l.trim())
        .filter((l) => l.length > 0 && !l.startsWith('#'))
        .slice(0, 6);
      if (headSig.length >= 4 && dupSig.length >= 4) {
        let matches = 0;
        for (let m = 0; m < Math.min(headSig.length, dupSig.length); m++) {
          if (headSig[m] === dupSig[m]) matches++;
        }
        const prefix = postLines.slice(0, second).join('\n');
        if (
          matches >= 4 &&
          /^\s*class\s+[A-Za-z_][A-Za-z0-9_]*\s*\([^)]*(?:Scene|Slide)[^)]*\)\s*:/m.test(prefix) &&
          /def\s+construct\s*\(/m.test(prefix)
        ) {
          clean = prefix.trimEnd() + '\n';
          break;
        }
      }
    }
  }

  return clean;
}

const PYTHON_KEYWORDS = new Set([
  'from', 'import', 'as', 'class', 'def', 'return', 'if', 'elif', 'else',
  'for', 'in', 'while', 'try', 'except', 'finally', 'with', 'pass', 'break',
  'continue', 'True', 'False', 'None', 'and', 'or', 'not', 'is', 'lambda', 'self',
]);

const MANIM_SYMBOLS = new Set([
  'Scene', 'ThreeDScene', 'MovingCameraScene', 'ZoomedScene', 'LinearTransformationScene', 'VectorScene', 'GraphScene',
  'Slide', 'ThreeDSlide', 'MovingCameraSlide', 'ZoomedSlide', 'VectorSlide', 'LinearTransformationSlide', 'VoiceoverSlide', 'LessonSlide',
  'next_slide', 'start_loop', 'end_loop', 'next_section', 'wipe',
  'VGroup', 'Dot', 'Line', 'Arrow',
  'Polygon', 'Square', 'Rectangle', 'Circle', 'Arc', 'Angle', 'RightAngle',
  'Text', 'MathTex', 'Tex', 'Axes', 'NumberPlane', 'Cube', 'Cylinder', 'Cone',
  'Sphere', 'Prism', 'Create', 'Write', 'FadeIn', 'FadeOut', 'Transform',
  'ReplacementTransform', 'MoveAlongPath', 'Rotate', 'BLUE', 'YELLOW', 'GREEN',
  'RED', 'WHITE', 'BLACK', 'UP', 'DOWN', 'LEFT', 'RIGHT', 'ORIGIN', 'PI', 'TAU',
]);

function highlightPythonLine(line: string): React.ReactNode[] {
  const tokens: React.ReactNode[] = [];
  let i = 0;
  let keyIdx = 0;

  while (i < line.length) {
    // Comments
    if (line[i] === '#') {
      tokens.push(
        <span key={keyIdx++} className="text-slate-400 italic">
          {line.slice(i)}
        </span>
      );
      break;
    }

    // Strings
    if (line[i] === '"' || line[i] === "'") {
      const quote = line[i];
      let j = i + 1;
      while (j < line.length) {
        if (line[j] === '\\') {
          j += 2;
          continue;
        }
        if (line[j] === quote) {
          j++;
          break;
        }
        j++;
      }
      tokens.push(
        <span key={keyIdx++} className="text-emerald-300">
          {line.slice(i, j)}
        </span>
      );
      i = j;
      continue;
    }

    // Identifiers / keywords
    if (/[A-Za-z_]/.test(line[i])) {
      let j = i + 1;
      while (j < line.length && /[A-Za-z0-9_]/.test(line[j])) j++;
      const word = line.slice(i, j);
      if (PYTHON_KEYWORDS.has(word)) {
        tokens.push(
          <span key={keyIdx++} className="text-sky-300 font-medium">
            {word}
          </span>
        );
      } else if (MANIM_SYMBOLS.has(word)) {
        tokens.push(
          <span key={keyIdx++} className="text-amber-300">
            {word}
          </span>
        );
      } else {
        tokens.push(<span key={keyIdx++}>{word}</span>);
      }
      i = j;
      continue;
    }

    // Numbers
    if (/[0-9]/.test(line[i])) {
      let j = i + 1;
      while (j < line.length && /[0-9.]/.test(line[j])) j++;
      tokens.push(
        <span key={keyIdx++} className="text-violet-300">
          {line.slice(i, j)}
        </span>
      );
      i = j;
      continue;
    }

    // Plain characters
    let j = i + 1;
    while (
      j < line.length &&
      line[j] !== '#' &&
      line[j] !== '"' &&
      line[j] !== "'" &&
      !/[A-Za-z0-9_]/.test(line[j])
    ) {
      j++;
    }
    tokens.push(<span key={keyIdx++}>{line.slice(i, j)}</span>);
    i = j;
  }

  return tokens.length > 0 ? tokens : [<span key={0}>&nbsp;</span>];
}

export const PythonCodeEditor: React.FC<PythonCodeEditorProps> = ({
  code,
  onChange,
  detectedScenes,
  selectedScene,
  onSelectScene,
  syntaxError,
  onClear,
  onUndo,
  canUndo = false,
  onAutoFix,
  autoFixing = false,
  autoFixMessage = null,
  autoFixIsError = false,
  onCodeImported,
  compact = false,
}) => {
  const [copied, setCopied] = useState(false);
  const [pasteNotice, setPasteNotice] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const preRef = useRef<HTMLPreElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const lines = useMemo(() => code.replace(/\r\n?/g, '\n').split('\n'), [code]);

  useEffect(() => {
    if (!textareaRef.current) return;
    const { scrollTop, scrollLeft } = textareaRef.current;
    if (preRef.current) {
      preRef.current.scrollTop = scrollTop;
      preRef.current.scrollLeft = scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = scrollTop;
    }
  }, [code]);

  const handleScroll = () => {
    if (!textareaRef.current) return;
    const { scrollTop, scrollLeft } = textareaRef.current;
    if (preRef.current) {
      preRef.current.scrollTop = scrollTop;
      preRef.current.scrollLeft = scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = scrollTop;
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      try {
        const temp = document.createElement('textarea');
        temp.value = code;
        temp.setAttribute('readonly', '');
        temp.style.position = 'fixed';
        temp.style.opacity = '0';
        document.body.appendChild(temp);
        temp.select();
        document.execCommand('copy');
        document.body.removeChild(temp);
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      } catch {
        // Clipboard unavailable
      }
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const cleaned = cleanFullPastedScript(reader.result);
        onChange(cleaned);
        onCodeImported?.(cleaned, 'uploaded-file', file.name);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const applyPastedText = (rawText: string, replaceSelection: boolean) => {
    const target = textareaRef.current;
    const fullCandidate = cleanFullPastedScript(rawText);
    const pastedIsStandalone =
      /^\s*(?:from\s+manim\s+import|import\s+manim)\b/m.test(fullCandidate) &&
      /^\s*class\s+[A-Za-z_][A-Za-z0-9_]*\s*\([^)]*Scene[^)]*\)\s*:/m.test(fullCandidate);
    const isFullReplace =
      !replaceSelection ||
      !target ||
      code.trim().length === 0 ||
      pastedIsStandalone ||
      ((target.selectionStart ?? 0) === 0 && (target.selectionEnd ?? 0) === code.length);
    const cleaned = isFullReplace ? fullCandidate : normalizePastedPythonCode(rawText);
    if (!target || isFullReplace) {
      onChange(cleaned);
      if (isFullReplace && cleaned.trim().length > 0) {
        onCodeImported?.(cleaned, 'pasted');
      }
      if (replaceSelection && pastedIsStandalone && code.trim().length > 0) {
        setPasteNotice('Replaced editor with pasted script.');
        setTimeout(() => setPasteNotice(null), 2000);
      }
      requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.focus();
          textareaRef.current.scrollTop = 0;
          textareaRef.current.scrollLeft = 0;
        }
      });
      return;
    }

    const start = target.selectionStart ?? 0;
    const end = target.selectionEnd ?? code.length;
    const next = code.slice(0, start) + cleaned + code.slice(end);
    onChange(next);
    const nextPos = start + cleaned.length;
    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.selectionStart = textareaRef.current.selectionEnd = nextPos;
      }
    });
  };

  const handlePasteButton = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text || !text.trim()) {
        setPasteNotice('Clipboard is empty. Copy Python code first, then paste.');
        setTimeout(() => setPasteNotice(null), 2600);
        return;
      }
      // Replace entire buffer when user taps toolbar Paste button for quick full-script pasting
      applyPastedText(text, false);
      setPasteNotice('Code pasted!');
      setTimeout(() => setPasteNotice(null), 1800);
    } catch {
      textareaRef.current?.focus();
      setPasteNotice('Tap inside the editor below and press Paste (or Ctrl+V / Cmd+V).');
      setTimeout(() => setPasteNotice(null), 3200);
    }
  };

  const handleTextareaPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = e.clipboardData?.getData('text/plain');
    if (!pasted) return;
    e.preventDefault();
    applyPastedText(pasted, true);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const next = code.slice(0, start) + '    ' + code.slice(end);
      onChange(next);
      requestAnimationFrame(() => {
        target.selectionStart = target.selectionEnd = start + 4;
      });
    }
  };

  const insertSnippet = (snippet: string, cursorBackOffset = 0) => {
    const target = textareaRef.current;
    if (!target) {
      onChange(code + snippet);
      return;
    }
    const start = target.selectionStart ?? code.length;
    const end = target.selectionEnd ?? code.length;
    const next = code.slice(0, start) + snippet + code.slice(end);
    onChange(next);
    requestAnimationFrame(() => {
      target.focus();
      const pos = start + snippet.length - cursorBackOffset;
      target.selectionStart = target.selectionEnd = pos;
    });
  };

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-950 text-slate-100">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900 px-3 py-2.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <label htmlFor="scene-select" className="text-xs font-medium text-slate-300 whitespace-nowrap">
            Scene:
          </label>
          {detectedScenes.length > 0 ? (
            <select
              id="scene-select"
              value={selectedScene}
              onChange={(e) => onSelectScene(e.target.value)}
              className="min-h-[38px] rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-mono text-slate-100 focus:border-blue-500"
            >
              {detectedScenes.map((sc) => (
                <option key={sc} value={sc}>
                  {sc}
                </option>
              ))}
            </select>
          ) : (
            <span className="text-xs text-amber-300">No Scene class detected</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <input
            ref={fileInputRef}
            type="file"
            accept=".py,.txt,text/plain,text/x-python,application/x-python-code,*/*"
            onChange={handleFileUpload}
            className="hidden"
          />
          {onAutoFix && (
            <button
              type="button"
              disabled={autoFixing || !code.trim()}
              onClick={onAutoFix}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-600/20 px-2.5 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-600/30 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
              title="Auto-correct errors, missing imports, or missing Scene class"
            >
              {autoFixing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Wand2 className="w-3.5 h-3.5" />
              )}
              <span>{autoFixing ? 'Fixing...' : 'Auto-Fix'}</span>
            </button>
          )}
          {onUndo && (
            <button
              type="button"
              disabled={!canUndo}
              onClick={onUndo}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-40 transition-colors whitespace-nowrap cursor-pointer"
              title="Undo last AI/Auto-Fix change"
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span>Undo</span>
            </button>
          )}
          <button
            type="button"
            onClick={handlePasteButton}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-blue-500/40 bg-blue-600/20 px-2.5 py-1.5 text-xs font-medium text-blue-200 hover:bg-blue-600/30 transition-colors whitespace-nowrap cursor-pointer"
            title="Paste Manim script from clipboard"
          >
            <ClipboardPaste className="w-3.5 h-3.5" />
            <span>Paste</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 transition-colors whitespace-nowrap cursor-pointer"
            title="Load .py file from device"
          >
            <FileUp className="w-3.5 h-3.5" />
            <span>Load .py</span>
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 transition-colors whitespace-nowrap cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
          {onClear && (
            <button
              type="button"
              onClick={onClear}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear Code</span>
            </button>
          )}
        </div>
      </div>

      {pasteNotice && (
        <div className="border-b border-blue-900/60 bg-blue-950/60 px-3 py-1.5 text-xs text-blue-200">
          {pasteNotice}
        </div>
      )}

      {autoFixMessage && (
        <div
          className={`border-b px-3 py-1.5 text-xs ${
            autoFixIsError
              ? 'border-amber-800/70 bg-amber-950/70 text-amber-200'
              : 'border-emerald-900/60 bg-emerald-950/60 text-emerald-200'
          }`}
        >
          {autoFixMessage}
        </div>
      )}

      {/* Syntax check message */}
      {(syntaxError || (code.trim().length > 0 && detectedScenes.length === 0)) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-red-900/60 bg-red-950/60 px-3 py-2 text-xs font-mono text-red-200">
          <span className="min-w-0 flex-1">
            {syntaxError
              ? `Syntax check: ${syntaxError}`
              : 'Missing Scene class — Render Code or click Auto-Fix to wrap and complete it.'}
          </span>
          {onAutoFix && (
            <button
              type="button"
              disabled={autoFixing}
              onClick={onAutoFix}
              className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-emerald-400/50 bg-emerald-600/30 px-2.5 py-1 font-sans text-xs font-medium text-emerald-100 hover:bg-emerald-600/45 disabled:opacity-50 cursor-pointer"
            >
              <Wand2 className="w-3 h-3" />
              <span>{autoFixing ? 'Fixing...' : 'Fix Now'}</span>
            </button>
          )}
        </div>
      )}

      {/* Editor body with line numbers + syntax overlay */}
      <div className={`relative flex ${compact ? 'h-64' : 'h-[320px] sm:h-[400px]'} overflow-hidden font-mono text-[13px] leading-[20px]`}>
        {/* Line numbers */}
        <div
          ref={gutterRef}
          aria-hidden="true"
          className="w-11 shrink-0 select-none overflow-hidden border-r border-slate-800 bg-slate-900/70 py-3 pb-8 pr-2.5 text-right text-slate-500 tabular-nums"
        >
          {lines.map((_, idx) => (
            <div key={idx} className="h-[20px] leading-[20px]">{idx + 1}</div>
          ))}
        </div>

        {/* Overlay container */}
        <div className="relative flex-1 overflow-hidden">
          <pre
            ref={preRef}
            aria-hidden="true"
            style={{ fontVariantLigatures: 'none', tabSize: 4 }}
            className="pointer-events-none absolute inset-0 m-0 overflow-hidden whitespace-pre p-3 pb-8 pr-8 font-mono text-[13px] leading-[20px] text-slate-100"
          >
            <div className="min-w-full w-max">
              {lines.map((ln, idx) => (
                <div key={idx} className="h-[20px] leading-[20px]">{highlightPythonLine(ln)}</div>
              ))}
            </div>
          </pre>

          <textarea
            ref={textareaRef}
            value={code}
            onChange={(e) => onChange(normalizePastedPythonCode(e.target.value))}
            onPaste={handleTextareaPaste}
            onScroll={handleScroll}
            onKeyDown={handleKeyDown}
            spellCheck={false}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            style={{ fontVariantLigatures: 'none', tabSize: 4 }}
            aria-label="Manim Python code editor"
            placeholder="Paste your Manim Community Edition Python script here..."
            className="relative z-10 h-full w-full resize-none overflow-auto whitespace-pre bg-transparent p-3 pb-8 pr-8 font-mono text-[13px] leading-[20px] text-transparent caret-white selection:bg-blue-500/30 focus:outline-none"
          />
        </div>
      </div>

      {/* Touch Quick-Insert Bar for Android Phone Keyboards */}
      <div className="flex items-center gap-1.5 overflow-x-auto border-t border-slate-800 bg-slate-900 px-3 py-2 sm:hidden">
        {[
          { label: 'Tab', val: '    ', back: 0 },
          { label: '()', val: '()', back: 1 },
          { label: '[]', val: '[]', back: 1 },
          { label: ':', val: ':', back: 0 },
          { label: '=', val: ' = ', back: 0 },
          { label: '""', val: '""', back: 1 },
          { label: '#', val: '# ', back: 0 },
        ].map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={() => insertSnippet(item.val, item.back)}
            className="min-h-[36px] min-w-[40px] shrink-0 rounded-md border border-slate-700 bg-slate-800 px-2.5 font-mono text-xs text-slate-200 active:bg-slate-700"
          >
            {item.label}
          </button>
        ))}
      </div>
    </div>
  );
};

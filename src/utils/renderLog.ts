export type RenderLogFixActionId =
  | 'fix_with_generator'
  | 'render_chapters'
  | 'use_quick_quality'
  | 'switch_studio_style'
  | 'retry_without_voice'
  | 'open_render_doctor'
  | 'retry_render';

export type RenderErrorCategory =
  | 'font_missing'
  | 'timeout'
  | 'latex_error'
  | 'module_missing'
  | 'oom_killed'
  | 'ffmpeg_error'
  | 'voiceover_error'
  | 'sync_overrun'
  | 'python_exception'
  | 'unknown';

export interface RenderLogDiagnostic {
  category: RenderErrorCategory;
  severity: 'error' | 'warning';
  title: string;
  englishSummary: string;
  nepaliHint: string;
  suggestion: string;
  actionIds: RenderLogFixActionId[];
  targetBlock?: number | null;
  targetLine?: number | null;
  matchedText?: string;
}

export interface SyncOverrunEntry {
  block: number | null;
  overrunSec: number;
  rawLine: string;
}

export interface SyncBlockEvent {
  block: number;
  voiceSec: number | null;
  planSec: number | null;
  scale: number | null;
  rawLine: string;
}

export interface ParsedRenderLog {
  totalRawLines: number;
  collapsedLineCount: number;
  collapsedLines: string[];
  summaryLines: string[];
  omittedMiddleLines: number;
  collapsedFontListCount: number;
  deduplicatedRepeatCount: number;
  missingFonts: string[];
  syncBlocks: SyncBlockEvent[];
  lastSyncBlock: number | null;
  totalBlocks: number | null;
  stoppedAtLabel: string | null;
  syncOverruns: SyncOverrunEntry[];
  diagnostics: RenderLogDiagnostic[];
  primaryDiagnostic: RenderLogDiagnostic | null;
  conciseErrorText: string;
}

const FONT_LIST_BRACKET_RE = /\[\s*'[^'\n]+'(?:\s*,\s*'[^'\n]+'){2,}\s*\]/g;
const FONT_WARNING_RE =
  /(?:WARNING\s+)?Font\s+['"]?([^'"\n]+?)['"]?\s+not\s+in\s+(\[[^\]]*\]|font list collapsed[^\n]*)/i;
const RICH_LOG_PREFIX_RE = /^(?:\[[^\]]+\]\s*)?(?:\d{2}\/\d{2}\/\d{2,4}\s+\d{2}:\d{2}:\d{2}\s+)?/;
const SYNC_BLOCK_RE =
  /\bSYNC\s+block\s+(\d+)(?:\s+voice\s+([0-9.]+)s\s+plan\s+([0-9.]+)s\s+scale\s+([0-9.]+))?/i;
const SYNC_OVERRUN_RE = /\bSYNC\s+overrun\s+([0-9.]+)s/i;
const TIMEOUT_RE =
  /(?:\[Timeout\]|exceeded\s+\d+\s+seconds\s+and\s+was\s+terminated|render\s+timed?\s*out)/i;
const SCENE_LINE_RE = /(?:scene\.py|script\.py|main\.py):(\d+)/i;

function formatMultiplier(count: number): string {
  return count.toLocaleString('en-US');
}

export function collapseFontListsInLine(line: string): {
  text: string;
  collapsedCount: number;
} {
  let collapsedCount = 0;
  let text = line.replace(FONT_LIST_BRACKET_RE, (match) => {
    const itemCount = (match.match(/'[^'\n]+'/g) || []).length;
    collapsedCount += 1;
    return `[font list collapsed (${itemCount} fonts)]`;
  });

  // Also catch partially wrapped Pango font arrays on one line like "WARNING Font ... not in [ 'DejaVu', 'Noto', ..."
  if (
    /WARNING\s+Font\s+.+?\s+not\s+in\s+\[/i.test(text) &&
    !/\[font list collapsed/i.test(text)
  ) {
    const idx = text.search(/not\s+in\s+\[/i);
    if (idx >= 0) {
      const prefix = text.slice(0, idx + 'not in '.length);
      collapsedCount += 1;
      text = `${prefix}[font list collapsed]`;
    }
  }

  return { text, collapsedCount };
}

function normalizeForDedupe(line: string): string {
  // Collapse Manim logger timestamps so identical repeated warnings fold together
  const withoutPrefix = line.replace(RICH_LOG_PREFIX_RE, '').trim();
  return withoutPrefix || line.trim();
}

function looksLikeFontListContinuation(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;
  // Multi-line continuation of Manim's wrapped Pango font list: "'Noto Sans', 'Noto Serif', ..." or ending with "]"
  if (/^(?:'[^'\n]+'\s*,\s*){2,}/.test(trimmed)) return true;
  if (/^(?:'[^'\n]+'\s*,?\s*)+(\])?$/.test(trimmed) && (trimmed.match(/'/g) || []).length >= 2) {
    return true;
  }
  return false;
}

export function parseRenderLog(
  rawLog: string,
  options?: { totalBlocks?: number | null; rawError?: string | null }
): ParsedRenderLog {
  const combinedSource = [rawLog || '', options?.rawError && !rawLog?.includes(options.rawError) ? options.rawError : '']
    .filter(Boolean)
    .join('\n')
    .trim();

  const rawLines = combinedSource ? combinedSource.split(/\r\n|\r|\n/) : [];
  const totalRawLines = rawLines.length;

  let collapsedFontListCount = 0;
  const preprocessed: string[] = [];
  let inWrappedFontList = false;

  for (const raw of rawLines) {
    const trimmedEnd = raw.trimEnd();
    if (!trimmedEnd.trim()) continue;

    if (inWrappedFontList) {
      if (looksLikeFontListContinuation(trimmedEnd)) {
        if (trimmedEnd.trim().endsWith(']')) {
          inWrappedFontList = false;
        }
        continue;
      }
      inWrappedFontList = false;
    }

    const { text, collapsedCount } = collapseFontListsInLine(trimmedEnd);
    collapsedFontListCount += collapsedCount;

    if (/not\s+in\s+\[font list collapsed\]\s*$/i.test(text) && !trimmedEnd.trim().endsWith(']')) {
      inWrappedFontList = true;
    }

    preprocessed.push(text);
  }

  // Deduplicate repeated lines across the log (e.g. thousands of font warnings),
  // preserving first-seen position and appending `(x N)` when count > 1.
  const lineEntries: Array<{ text: string; key: string; count: number }> = [];
  const repeatKeyToIndex = new Map<string, number>();
  let deduplicatedRepeatCount = 0;

  const isGlobalCollapseCandidate = (line: string): boolean => {
    const t = line.trim();
    if (FONT_WARNING_RE.test(t)) return true;
    if (/^WARNING\b/i.test(t) || /\[stderr\]\s*WARNING\b/i.test(t)) return true;
    if (/^INFO\b/i.test(t) && /Animation\s+\d+/i.test(t) === false) return true;
    return false;
  };

  for (const line of preprocessed) {
    const normKey = normalizeForDedupe(line);
    const prev = lineEntries[lineEntries.length - 1];
    if (prev && prev.key === normKey) {
      prev.count += 1;
      deduplicatedRepeatCount += 1;
      continue;
    }
    if (isGlobalCollapseCandidate(line) && repeatKeyToIndex.has(normKey)) {
      const idx = repeatKeyToIndex.get(normKey)!;
      lineEntries[idx].count += 1;
      deduplicatedRepeatCount += 1;
      continue;
    }
    const nextIdx = lineEntries.length;
    lineEntries.push({ text: line, key: normKey, count: 1 });
    if (isGlobalCollapseCandidate(line)) {
      repeatKeyToIndex.set(normKey, nextIdx);
    }
  }

  const collapsedLines = lineEntries.map((entry) =>
    entry.count > 1 ? `${entry.text} (x ${formatMultiplier(entry.count)})` : entry.text
  );

  // Build readable first 40 + last 80 summary
  let summaryLines: string[];
  let omittedMiddleLines = 0;
  if (collapsedLines.length <= 120) {
    summaryLines = collapsedLines;
  } else {
    const head = collapsedLines.slice(0, 40);
    const tail = collapsedLines.slice(-80);
    omittedMiddleLines = collapsedLines.length - 120;
    summaryLines = [
      ...head,
      `... (${formatMultiplier(omittedMiddleLines)} middle lines omitted — download full log to view all) ...`,
      ...tail,
    ];
  }

  // Extract structured events
  const missingFontSet = new Set<string>();
  const syncBlocks: SyncBlockEvent[] = [];
  const syncOverruns: SyncOverrunEntry[] = [];
  let inferredTotalBlocks: number | null =
    typeof options?.totalBlocks === 'number' && options.totalBlocks > 0 ? options.totalBlocks : null;
  let lastBlockSeen: number | null = null;

  for (const line of collapsedLines) {
    const fontMatch = line.match(FONT_WARNING_RE);
    if (fontMatch?.[1]) {
      const f = fontMatch[1].trim();
      if (f) missingFontSet.add(f);
    }

    const mmProg = line.match(/\[MM_PROGRESS\]\s*(\d+)\s*\/\s*(\d+)/);
    if (mmProg) {
      const cur = Number(mmProg[1]);
      const tot = Number(mmProg[2]);
      if (Number.isFinite(cur)) lastBlockSeen = cur;
      if (Number.isFinite(tot) && tot > 0) inferredTotalBlocks = tot;
    }

    const syncMatch = line.match(SYNC_BLOCK_RE);
    if (syncMatch) {
      const blk = Number(syncMatch[1]);
      if (Number.isFinite(blk)) {
        lastBlockSeen = blk;
        syncBlocks.push({
          block: blk,
          voiceSec: syncMatch[2] ? Number(syncMatch[2]) : null,
          planSec: syncMatch[3] ? Number(syncMatch[3]) : null,
          scale: syncMatch[4] ? Number(syncMatch[4]) : null,
          rawLine: line,
        });
      }
    }

    const overrunMatch = line.match(SYNC_OVERRUN_RE);
    if (overrunMatch) {
      syncOverruns.push({
        block: lastBlockSeen,
        overrunSec: Number(overrunMatch[1]),
        rawLine: line,
      });
    }
  }

  const lastSyncBlock = syncBlocks.length > 0 ? syncBlocks[syncBlocks.length - 1].block : lastBlockSeen;
  const totalBlocks = inferredTotalBlocks;

  // Build diagnostics (ordered by priority)
  const diagnostics: RenderLogDiagnostic[] = [];
  const missingFonts = Array.from(missingFontSet);
  const fullCollapsedText = collapsedLines.join('\n');

  let targetLine: number | null = null;
  for (let i = collapsedLines.length - 1; i >= 0; i--) {
    const m = collapsedLines[i].match(SCENE_LINE_RE);
    if (m?.[1]) {
      targetLine = Number(m[1]);
      break;
    }
  }

  // 1. Timeout
  const timeoutLine = collapsedLines.find((l) => TIMEOUT_RE.test(l));
  const stoppedAtLabel =
    timeoutLine && lastSyncBlock !== null
      ? totalBlocks
        ? `Stopped at block ${lastSyncBlock + 1} of ${totalBlocks}`
        : `Stopped at block ${lastSyncBlock + 1}`
      : timeoutLine && totalBlocks
        ? `Stopped before block 1 of ${totalBlocks}`
        : null;

  if (timeoutLine) {
    const limitMatch = timeoutLine.match(/exceeded\s+(\d+)\s+seconds/i);
    const limitSec = limitMatch?.[1] ? `${limitMatch[1]}s` : 'the render limit';
    const progressPart = stoppedAtLabel ? `${stoppedAtLabel}. ` : '';
    const fontHint =
      missingFonts.length > 0
        ? ` Missing font "${missingFonts[0]}" warnings also slowed down rendering.`
        : '';
    diagnostics.push({
      category: 'timeout',
      severity: 'error',
      title: stoppedAtLabel ? `Render timed out (${stoppedAtLabel})` : 'Render timed out',
      englishSummary: `${progressPart}The job exceeded ${limitSec} and was stopped.${fontHint} Render in chapters or switch to Quick check quality.`,
      nepaliHint: stoppedAtLabel
        ? `${stoppedAtLabel} मा समय सीमा (${limitSec}) नाघ्यो। च्याप्टर मोडमा रेंडर गर्नुहोस्।`
        : `भिडियो रेंडर गर्न समय सीमा (${limitSec}) नाघ्यो। च्याप्टर मोड प्रयोग गर्नुहोस्।`,
      suggestion: 'Render in chapters or switch quality to Quick check (480p).',
      actionIds:
        missingFonts.length > 0
          ? ['render_chapters', 'fix_with_generator', 'use_quick_quality']
          : ['render_chapters', 'use_quick_quality'],
      targetBlock: lastSyncBlock,
      targetLine,
      matchedText: timeoutLine,
    });
  }

  // 2. Font missing
  if (missingFonts.length > 0) {
    const primaryFont = missingFonts[0];
    const fontWarningLine = collapsedLines.find((l) => FONT_WARNING_RE.test(l));
    diagnostics.push({
      category: 'font_missing',
      severity: timeoutLine ? 'warning' : 'error',
      title: `Font "${primaryFont}" not installed on renderer`,
      englishSummary: `Pango could not find "${primaryFont}". Hard-coded missing fonts flood the log and slow down every Text object.`,
      nepaliHint: `रेन्डर मेसिनमा "${primaryFont}" फन्ट छैन, जसले रेंडर धेरै ढिलो बनाउँछ।`,
      suggestion: 'Run "Fix with generator" to probe installed fonts automatically at runtime.',
      actionIds: ['fix_with_generator', 'open_render_doctor'],
      targetBlock: lastSyncBlock,
      targetLine,
      matchedText: fontWarningLine,
    });
  }

  // 3. OOM / Killed
  const oomLine = collapsedLines.find((l) =>
    /\b(MemoryError|SIGKILL|Killed|Out of memory|std::bad_alloc|exit code 137)\b/i.test(l)
  );
  if (oomLine) {
    diagnostics.push({
      category: 'oom_killed',
      severity: 'error',
      title: 'Render ran out of memory',
      englishSummary:
        'The render process ran out of memory and was killed. Split the lesson into chapters or use Quick check resolution.',
      nepaliHint: 'सर्भरमा मेमोरी कम भयो। च्याप्टर मोड वा कम गुणस्तर प्रयोग गर्नुहोस्।',
      suggestion: 'Render in chapters or lower resolution.',
      actionIds: ['render_chapters', 'use_quick_quality'],
      targetBlock: lastSyncBlock,
      targetLine,
      matchedText: oomLine,
    });
  }

  // 4. ModuleNotFoundError / ImportError
  const modLine = collapsedLines.find((l) =>
    /(ModuleNotFoundError|ImportError)\s*:\s*No module named\s+['"]?([^'"\n]+)['"]?/i.test(l)
  );
  if (modLine) {
    const m = modLine.match(/No module named\s+['"]?([^'"\n]+)['"]?/i);
    const modName = m?.[1] || 'unknown';
    diagnostics.push({
      category: 'module_missing',
      severity: 'error',
      title: `Missing Python module "${modName}"`,
      englishSummary: `The script imported "${modName}", which is not available in the render environment.`,
      nepaliHint: `आवश्यक पाइथन लाइब्रेरी "${modName}" उपलब्ध छैन।`,
      suggestion: 'Check Render Doctor or regenerate without third-party imports.',
      actionIds: ['open_render_doctor', 'fix_with_generator'],
      targetBlock: lastSyncBlock,
      targetLine,
      matchedText: modLine,
    });
  }

  // 5. LaTeX / Tex error
  const latexLine = collapsedLines.find((l) =>
    /(latex error|LaTeX Error|Undefined control sequence|Missing \$ inserted|tex_file_writing|dvisvgm|pdflatex failed)/i.test(
      l
    )
  );
  if (latexLine) {
    diagnostics.push({
      category: 'latex_error',
      severity: 'error',
      title: 'LaTeX math formatting error',
      englishSummary:
        'LaTeX failed to compile a MathTex/Tex formula. Switch to Studio-style Text or fix the expression.',
      nepaliHint: 'गणितीय सूत्र (LaTeX) कम्पाइल गर्दा त्रुटि आयो। Studio-style Text प्रयोग गर्नुहोस्।',
      suggestion: 'Switch to Studio-style text or fix the LaTeX expression.',
      actionIds: ['switch_studio_style', 'fix_with_generator'],
      targetBlock: lastSyncBlock,
      targetLine,
      matchedText: latexLine,
    });
  }

  // 6. Voiceover / TTS error
  const voiceLine = collapsedLines.find((l) =>
    /(Voiceover\s+(?:failed|error)|TTS\s+(?:error|failed|rate limit|quota)|Edge-TTS|Voice Studio.*(?:error|4\d\d|5\d\d)|HTTP\s*(?:429|502|503|504))/i.test(
      l
    )
  );
  if (voiceLine) {
    diagnostics.push({
      category: 'voiceover_error',
      severity: 'error',
      title: 'Voiceover service failed or hit rate limit',
      englishSummary:
        'Audio generation returned an error or rate limit. You can retry without voice or switch voice engine in Settings.',
      nepaliHint: 'भ्वाइसओभर बनाउन सकिएन (सीमा नाघ्यो वा सर्भर व्यस्त छ)। आवाज बिना रेंडर गर्न सकिन्छ।',
      suggestion: 'Retry without voiceover or check Voice status in Render Doctor.',
      actionIds: ['retry_without_voice', 'open_render_doctor'],
      targetBlock: lastSyncBlock,
      targetLine,
      matchedText: voiceLine,
    });
  }

  // 7. ffmpeg error
  const ffmpegLine = collapsedLines.find((l) =>
    /(ffmpeg\s+(?:error|failed|exited)|moov atom not found|Invalid data found when processing input|Concat.*failed)/i.test(
      l
    )
  );
  if (ffmpegLine) {
    diagnostics.push({
      category: 'ffmpeg_error',
      severity: 'error',
      title: 'Video muxing / ffmpeg error',
      englishSummary:
        'ffmpeg could not join or encode the rendered clips. Check ffmpeg status in Render Doctor and retry.',
      nepaliHint: 'भिडियो र अडियो जोड्ने (ffmpeg) चरण असफल भयो।',
      suggestion: 'Inspect Render Doctor and retry rendering.',
      actionIds: ['open_render_doctor', 'retry_render'],
      targetBlock: lastSyncBlock,
      targetLine,
      matchedText: ffmpegLine,
    });
  }

  // 8. Python exception headline
  const excRe =
    /^\s*(?:\[(?:stderr|stdout)\]\s*)?(ValueError|TypeError|NameError|AttributeError|SyntaxError|IndentationError|TabError|RuntimeError|ZeroDivisionError|KeyError|IndexError|FileNotFoundError|AssertionError|NotImplementedError|OverflowError|FloatingPointError|RecursionError|LookupError|ArithmeticError|UFuncTypeError|numpy\.[^\s:]+):\s*(.+)/;
  let exceptionLine: string | undefined;
  for (let i = collapsedLines.length - 1; i >= 0; i--) {
    if (excRe.test(collapsedLines[i]) || (collapsedLines[i].includes('Scene') && collapsedLines[i].includes('not found'))) {
      exceptionLine = collapsedLines[i];
      break;
    }
  }
  if (exceptionLine && !timeoutLine) {
    diagnostics.push({
      category: 'python_exception',
      severity: 'error',
      title: targetLine ? `Python error at line ${targetLine}` : 'Python script error',
      englishSummary: exceptionLine.replace(/^\[(?:stderr|stdout)\]\s*/i, ''),
      nepaliHint: targetLine
        ? `कोडको लाइन ${targetLine} मा पाइथन त्रुटि देखियो।`
        : 'एनिमेसन पाइथन कोडमा त्रुटि देखियो।',
      suggestion: 'Use Auto-fix & Re-render or Fix with generator to repair the Python scene.',
      actionIds: ['fix_with_generator', 'retry_render'],
      targetBlock: lastSyncBlock,
      targetLine,
      matchedText: exceptionLine,
    });
  }

  // 9. SYNC overruns (warning unless nothing else failed)
  if (syncOverruns.length > 0) {
    const maxOver = Math.max(...syncOverruns.map((o) => o.overrunSec));
    const affectedBlocks = Array.from(
      new Set(syncOverruns.map((o) => o.block).filter((b): b is number => b !== null))
    );
    diagnostics.push({
      category: 'sync_overrun',
      severity: 'warning',
      title: `Animation outran voiceover (${syncOverruns.length} block${syncOverruns.length === 1 ? '' : 's'})`,
      englishSummary: `Up to ${maxOver.toFixed(1)}s longer than voice${affectedBlocks.length > 0 ? ` (block ${affectedBlocks.map((b) => b + 1).join(', ')})` : ''}. Two-sided fit_block() will compress slow scenes automatically.`,
      nepaliHint: 'केही भागमा एनिमेसन आवाजभन्दा ढिलो भयो।',
      suggestion: 'Update script with generator voice-sync helpers.',
      actionIds: ['fix_with_generator'],
      targetBlock: affectedBlocks[0] ?? lastSyncBlock,
      targetLine: null,
      matchedText: syncOverruns[0]?.rawLine,
    });
  }

  const primaryDiagnostic =
    diagnostics.find((d) => d.severity === 'error') || diagnostics[0] || null;

  // Build concise human-readable error string for API `error` fields
  let conciseErrorText = '';
  if (primaryDiagnostic && primaryDiagnostic.severity === 'error') {
    conciseErrorText = `${primaryDiagnostic.title}: ${primaryDiagnostic.englishSummary}`;
    if (primaryDiagnostic.category !== 'python_exception' && exceptionLine) {
      conciseErrorText += `\n${exceptionLine}`;
    }
  } else if (exceptionLine) {
    conciseErrorText = exceptionLine;
  } else if (fullCollapsedText) {
    const tail = collapsedLines.slice(-8).join('\n');
    conciseErrorText = tail || 'Manim rendering failed.';
  } else {
    conciseErrorText = options?.rawError?.trim() || 'Manim rendering failed.';
  }

  return {
    totalRawLines,
    collapsedLineCount: collapsedLines.length,
    collapsedLines,
    summaryLines,
    omittedMiddleLines,
    collapsedFontListCount,
    deduplicatedRepeatCount,
    missingFonts,
    syncBlocks,
    lastSyncBlock,
    totalBlocks,
    stoppedAtLabel,
    syncOverruns,
    diagnostics,
    primaryDiagnostic,
    conciseErrorText,
  };
}

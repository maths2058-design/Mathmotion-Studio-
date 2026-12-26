import {
  DEFAULT_CHAPTER_TARGET_SECONDS,
  DEFAULT_RENDER_TIMEOUT_SEC,
  estimateLessonRenderDuration,
  normalizeRenderQuality,
  type ChapterSpec,
  type RenderQualityPreset,
} from './studioOptions.ts';

export type StaticIssueSeverity = 'error' | 'warning';

export type StaticIssueCode =
  | 'forbidden_os_access'
  | 'literal_font'
  | 'missing_font_probe'
  | 'missing_voice_sync'
  | 'voiceover_missing_sync_end'
  | 'missing_chapters'
  | 'chapter_missing_clean_start'
  | 'render_exceeds_limit_no_chapters'
  | 'high_object_count'
  | 'subtitle_like_text'
  | 'duplicate_watermark';

export interface StaticCheckIssue {
  code: StaticIssueCode;
  severity: StaticIssueSeverity;
  line?: number;
  message: string;
  fixableWithGenerator: boolean;
}

export interface SceneObjectCountEntry {
  name: string;
  count: number;
  exceedsLimit: boolean;
}

export interface ExtendedStaticCheckResult {
  passed: boolean;
  errors: StaticCheckIssue[];
  warnings: StaticCheckIssue[];
  sceneObjectCounts: SceneObjectCountEntry[];
  totalEstimatedObjects: number;
  voiceoverBlockCount: number;
  hasFontProbe: boolean;
  hasFitBlockAndSyncEnd: boolean;
  hasChapters: boolean;
  chapters: ChapterSpec[];
  estVideoSeconds: number;
  estRenderSeconds: number;
}

const FORBIDDEN_MODULES = [
  'os',
  'sys',
  'subprocess',
  'shutil',
  'socket',
  'requests',
  'urllib',
  'http',
  'pathlib',
  'pty',
  'ctypes',
  'importlib',
  'multiprocessing',
  'threading',
  'pickle',
  'tempfile',
];

const RESTRICTED_MODULE_RE_PART = FORBIDDEN_MODULES.join('|');

function stripPythonStringsAndComments(code: string): string {
  // Replace comments and triple/single/double strings with whitespace/placeholder keeping line count intact
  return code.replace(
    /("""[\s\S]*?"""|'''[\s\S]*?'''|r?f?(?:"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|#[^\n]*)/gi,
    (match) => {
      if (match.startsWith('#')) return '';
      return match.replace(/[^\n]/g, ' ');
    }
  );
}

function tokenizeWordsLower(text: string): string[] {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\u0900-\u097f]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

function extractVoiceoverStringList(code: string): Array<Set<string>> {
  const results: Array<Set<string>> = [];
  const re = /\bself\.voiceover\s*\(\s*(?:text\s*=\s*)?((?:\(\s*(?:r?['"][^'"]*['"]\s*)+(?:\)|,))|r?['"][^'"\n]{4,}['"])/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(code)) !== null) {
    const inner = m[1];
    const parts = [...inner.matchAll(/(['"])((?:\\.|(?!\1).)*)\1/g)].map((p) => p[2]);
    const joined = parts.join(' ').trim();
    const tokens = tokenizeWordsLower(joined);
    if (tokens.length > 0) {
      results.push(new Set(tokens));
    }
  }
  return results;
}

function isSubtitleLikeTextLiteral(
  literal: string,
  lineContext: string,
  voiceoverSets: Array<Set<string>>
): boolean {
  const words = literal.trim().split(/\s+/).filter(Boolean);
  if (words.length <= 6) return false;
  const tokens = tokenizeWordsLower(literal);
  if (tokens.length > 6) {
    for (const voSet of voiceoverSets) {
      let overlap = 0;
      for (const tok of tokens) {
        if (voSet.has(tok)) overlap++;
      }
      if (overlap / tokens.length >= 0.6) {
        return true;
      }
    }
  }
  const inCaptionZone = /\bzone\s*=\s*['"]caption['"]|caption_zone/.test(lineContext);
  const looksLikeSentence = /[.!?।]$/.test(literal.trim()) || words.length >= 8;
  return Boolean(inCaptionZone && looksLikeSentence);
}

function shortenTextToLabel(literal: string): string {
  const words = literal
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .slice(0, 6);
  let joined = words.join(' ').replace(/[.!?।,:;]+$/g, '').trim();
  if (joined.length > 40) {
    joined = joined.slice(0, 40).replace(/\s+\S*$/, '').trim() || joined.slice(0, 40);
  }
  return joined || 'Key Step';
}

export function extractChaptersFromCode(
  code: string,
  quality: RenderQualityPreset = 'preview',
  secondsPerVideoSecOverride?: number | null
): ChapterSpec[] {
  const partMatch = code.match(/\bPART_BLOCKS\s*=\s*(\{[\s\S]*?\})/);
  if (!partMatch) return [];
  const planMatch = code.match(/\bPLAN\s*=\s*(\{[\s\S]*?\})/);
  const titlesMatch = code.match(/\bCHAPTER_TITLES\s*=\s*(\{[\s\S]*?\})/);

  const planMap = new Map<string, number>();
  if (planMatch) {
    for (const m of planMatch[1].matchAll(/['"]?(\d+)['"]?\s*:\s*([0-9]+(?:\.[0-9]+)?)/g)) {
      planMap.set(m[1], Number.parseFloat(m[2]) || 10);
    }
  }

  const titleMap = new Map<string, string>();
  if (titlesMatch) {
    for (const m of titlesMatch[1].matchAll(/['"]([^'"]+)['"]\s*:\s*(['"])((?:\\.|(?!\2).)*)\2/g)) {
      titleMap.set(m[1], m[3]);
    }
  }

  const chapters: ChapterSpec[] = [];
  for (const m of partMatch[1].matchAll(/['"]([^'"]+)['"]\s*:\s*\[([^\]]*)\]/g)) {
    const id = m[1];
    const blocks = [...m[2].matchAll(/['"]?(\d+)['"]?/g)].map((b) => b[1]);
    if (blocks.length === 0) continue;
    const estVideoSec = Math.max(
      12,
      Math.round(
        blocks.reduce((sum, blk) => sum + (planMap.get(blk) ?? 15), 0)
      )
    );
    const est = estimateLessonRenderDuration({
      estVideoSeconds: estVideoSec,
      quality,
      secondsPerVideoSecondOverride: secondsPerVideoSecOverride,
    });
    chapters.push({
      id,
      title: titleMap.get(id) || `Chapter ${id}`,
      blocks,
      est_video_seconds: estVideoSec,
      est_render_seconds: est.estRenderSeconds,
    });
  }
  return chapters;
}

export function estimateSceneObjectCounts(code: string): {
  scenes: SceneObjectCountEntry[];
  total: number;
} {
  const mobjectRe =
    /\b(?:Text|MarkupText|Paragraph|cached_text|_safe_text|MathTex|Tex|Circle|Square|Rectangle|RoundedRectangle|Triangle|Polygon|Line|DashedLine|Arrow|Dot|Arc|Angle|Brace|Axes|NumberLine|NumberPlane|VGroup|Group|SurroundingRectangle|question_card|given_find_card|equation_steps|factor_table|branches|rule_banner|shortcut_box|bridge_line|standard_tag|method_split|keypad_strip|why_chain|alt_form_box|result_box|callout)\s*\(/g;

  const lines = code.split(/\r?\n/);
  const scenes: SceneObjectCountEntry[] = [];
  let curName = 'module';
  let curCount = 0;
  let sawMethod = false;

  const flush = () => {
    if (sawMethod && curCount > 0) {
      scenes.push({
        name: curName,
        count: curCount,
        exceedsLimit: curCount > 45,
      });
    }
  };

  for (const ln of lines) {
    const defMatch = ln.match(/^\s{4}def\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/);
    if (defMatch) {
      flush();
      curName = defMatch[1];
      curCount = 0;
      sawMethod = true;
      continue;
    }
    const matches = ln.match(mobjectRe);
    if (matches) {
      curCount += matches.length;
    }
  }
  flush();

  const totalMatches = (code.match(mobjectRe) || []).length;
  if (scenes.length === 0 && totalMatches > 0) {
    scenes.push({
      name: 'construct',
      count: totalMatches,
      exceedsLimit: totalMatches > 45,
    });
  }
  return { scenes, total: Math.max(totalMatches, scenes.reduce((s, x) => s + x.count, 0)) };
}

export function applyChapterSelectionToCode(code: string, chapterId: string): string {
  const cleanId = String(chapterId || '').replace(/[^a-zA-Z0-9_-]/g, '');
  const replacementLine = `MM_PART = "${cleanId}"`;
  if (/^[ \t]*MM_PART\s*=\s*['"][^'"]*['"].*$/m.test(code)) {
    return code.replace(/^[ \t]*MM_PART\s*=\s*['"][^'"]*['"].*$/m, replacementLine);
  }
  return `${replacementLine}\n${code}`;
}

export function runExtendedStaticCheck(
  rawCode: string,
  options?: {
    quality?: RenderQualityPreset;
    renderTimeoutSec?: number;
    secondsPerVideoSecondOverride?: number | null;
    requireStudioContract?: boolean;
    objectLimitPerScene?: number;
  }
): ExtendedStaticCheckResult {
  const code = String(rawCode || '');
  const lines = code.split(/\r?\n/);
  const errors: StaticCheckIssue[] = [];
  const warnings: StaticCheckIssue[] = [];
  const requireContract = options?.requireStudioContract !== false;
  const quality = normalizeRenderQuality(options?.quality);
  const timeoutLimitSec = Math.max(60, Math.round(options?.renderTimeoutSec ?? DEFAULT_RENDER_TIMEOUT_SEC));
  const objectLimit = options?.objectLimitPerScene ?? 45;

  // 1. Forbidden OS / environment / file / eval access (outside string literals/comments)
  const codeOnly = stripPythonStringsAndComments(code);
  const codeOnlyLines = codeOnly.split(/\r?\n/);
  const impLineRe = new RegExp(`^\\s*import\\s+[^\\n]*\\b(${RESTRICTED_MODULE_RE_PART})\\b`);
  const fromLineRe = new RegExp(`^\\s*from\\s+(${RESTRICTED_MODULE_RE_PART})(?:\\.[A-Za-z0-9_]+)*\\s+import\\b`);

  for (let i = 0; i < codeOnlyLines.length; i++) {
    const ln = codeOnlyLines[i];
    if (!ln.trim()) continue;
    const lineNum = i + 1;

    if (impLineRe.test(ln) || fromLineRe.test(ln)) {
      errors.push({
        code: 'forbidden_os_access',
        severity: 'error',
        line: lineNum,
        message: 'Direct OS command or environment access is not allowed.',
        fixableWithGenerator: false,
      });
      break;
    }
    if (
      /\bos\.(?:system|popen|exec\w*|spawn\w*|fork\w*|remove|unlink|rmdir|environ)\b/.test(ln) ||
      /\benviron\b/.test(ln) ||
      /(?<![.\w])open\s*\(/.test(ln) ||
      /(?<![.\w])(__import__|eval|exec|compile)\s*\(/.test(ln)
    ) {
      errors.push({
        code: 'forbidden_os_access',
        severity: 'error',
        line: lineNum,
        message: 'Direct OS command or environment access is not allowed.',
        fixableWithGenerator: false,
      });
      break;
    }
  }

  // 2. Literal font="..." check (never allow hard-coded font string like font="Latin Modern Roman")
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    const trimmed = ln.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    // Allow MM_MATH_FONT = "" or inside _pick_math_font() tuple probe
    if (/^\s*MM_MATH_FONT\s*=/.test(ln)) continue;
    const fontLitMatch = ln.match(/\bfont\s*=\s*(['"])([^'"]+)\1/);
    if (fontLitMatch) {
      const literalFont = fontLitMatch[2];
      errors.push({
        code: 'literal_font',
        severity: 'error',
        line: i + 1,
        message: `Line ${i + 1}: Hard-coded font="${literalFont}" is not allowed. Use font=MATH_FONT from _pick_math_font().`,
        fixableWithGenerator: true,
      });
    }
  }

  // 3. Runtime font probe presence when Text(...) is used
  const usesText = /\bText\s*\(/.test(codeOnly);
  const hasPickFont = /\bdef\s+_pick_math_font\b/.test(code) && /\bMATH_FONT\s*=/.test(code);
  if (requireContract && usesText && !hasPickFont) {
    errors.push({
      code: 'missing_font_probe',
      severity: 'error',
      message: 'Missing runtime font probe (_pick_math_font / MATH_FONT). Text objects must probe installed fonts at runtime.',
      fixableWithGenerator: true,
    });
  }

  // 4. Voice sync contract: two-sided fit_block + sync_end on voiceover blocks
  const voBlockMatches = [...code.matchAll(/\bwith\s+self\.voiceover\s*\(/g)];
  const voiceoverBlockCount = voBlockMatches.length;
  const hasFitBlockDef = /\bdef\s+fit_block\s*\(/.test(code) || /\bfrom\s+cdc_math_lib\s+import\b/.test(code);
  const hasTwoSidedFit =
    hasFitBlockDef &&
    (/\bfit_block\s*\(/.test(code)
      ? /\b0\.45\b[\s\S]*\b2\.6\b|\bLessonScene\b/.test(code)
      : false);
  const hasSyncEndCall = /\bself\.sync_end\s*\(/.test(code);

  if (requireContract && voiceoverBlockCount > 0) {
    if (!hasTwoSidedFit || !hasSyncEndCall) {
      errors.push({
        code: 'missing_voice_sync',
        severity: 'error',
        message: 'Voiceover blocks require two-sided fit_block(self, tracker, idx) and self.sync_end() at block end.',
        fixableWithGenerator: true,
      });
    } else {
      // Check every `with self.voiceover(` block for a matching `self.sync_end()`
      for (let i = 0; i < lines.length; i++) {
        const m = lines[i].match(/^(\s*)with\s+self\.voiceover\s*\(/);
        if (!m) continue;
        const baseIndent = m[1].length;
        let foundSyncEnd = false;
        for (let j = i + 1; j < lines.length; j++) {
          const t = lines[j].trim();
          if (!t || t.startsWith('#')) continue;
          const ind = lines[j].length - lines[j].trimStart().length;
          if (ind <= baseIndent) break;
          if (/\bself\.sync_end\s*\(/.test(t)) {
            foundSyncEnd = true;
            break;
          }
        }
        if (!foundSyncEnd) {
          errors.push({
            code: 'voiceover_missing_sync_end',
            severity: 'error',
            line: i + 1,
            message: `Line ${i + 1}: voiceover block is missing self.sync_end() before finishing.`,
            fixableWithGenerator: true,
          });
        }
      }
    }
  }

  // 5. Chapters requirement when > 6 voiceover/scene blocks
  const chapters = extractChaptersFromCode(code, quality, options?.secondsPerVideoSecondOverride);
  const hasPartBlocks = /\bPART_BLOCKS\s*=\s*\{/.test(code);
  const hasMmPart = /\bMM_PART\s*=/.test(code);
  const hasWantFn = /\bdef\s+_want\s*\(/.test(code) || /\bLessonScene\b/.test(code);
  const hasChapters = hasPartBlocks && hasMmPart && hasWantFn && chapters.length >= 2;

  if (requireContract && voiceoverBlockCount > 6 && !hasChapters) {
    errors.push({
      code: 'missing_chapters',
      severity: 'error',
      message: `Long lesson (${voiceoverBlockCount} blocks) must define PART_BLOCKS, MM_PART = "", and _want(self, i) chapters.`,
      fixableWithGenerator: true,
    });
  }

  // 6. Clean frame start check when multiple chapters exist
  if (chapters.length >= 2) {
    const hasClearInCode = /\bself\.clear\s*\(/.test(code) || /\bFadeOut\s*\(/.test(code);
    if (!hasClearInCode) {
      errors.push({
        code: 'chapter_missing_clean_start',
        severity: 'error',
        message: 'Chaptered scripts must clear the frame (self.clear()) when starting a chapter cleanly.',
        fixableWithGenerator: true,
      });
    }
  }

  // 7. Object-count estimate & high-count warning
  const objStats = estimateSceneObjectCounts(code);
  const highScenes = objStats.scenes.filter((s) => s.count > objectLimit);
  if (highScenes.length > 0 || objStats.total > 180) {
    const worst = highScenes[0] || { name: 'lesson', count: objStats.total };
    warnings.push({
      code: 'high_object_count',
      severity: 'warning',
      message: `High Pango/Mobject count (${worst.name}: ~${worst.count} objects). Prefer cached_text and VGroup reuse.`,
      fixableWithGenerator: false,
    });
  }

  // 8. Duration & render timeout warning
  const planTotal = [...code.matchAll(/\bPLAN\s*=\s*\{([\s\S]*?)\}/g)]
    .flatMap((m) => [...m[1].matchAll(/:\s*([0-9]+(?:\.[0-9]+)?)/g)])
    .reduce((acc, m) => acc + (Number.parseFloat(m[1]) || 0), 0);
  const estVideoSeconds = Math.max(
    10,
    Math.round(planTotal || Math.max(12, voiceoverBlockCount * 16))
  );
  const assess = estimateLessonRenderDuration({
    estVideoSeconds,
    quality,
    secondsPerVideoSecondOverride: options?.secondsPerVideoSecondOverride,
    renderTimeoutSec: timeoutLimitSec,
    hasChapters,
  });

  if (assess.autoChapterMode && !hasChapters) {
    warnings.push({
      code: 'render_exceeds_limit_no_chapters',
      severity: 'warning',
      message: `Estimated render (~${assess.estRenderSeconds}s) exceeds 70% of the ${timeoutLimitSec}s limit without chapters.`,
      fixableWithGenerator: true,
    });
  }

  // 9. Subtitle-like Text check (sentence-length Text copying voiceover or inside caption zone)
  const voiceoverSets = extractVoiceoverStringList(code);
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    const trimmed = ln.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const context = lines.slice(i, Math.min(lines.length, i + 4)).join(' ');
    const textMatches = [...ln.matchAll(/\b(?:Text|cached_text)\s*\(\s*r?(['"])((?:\\.|(?!\1).)+)\1/g)];
    for (const tm of textMatches) {
      const lit = tm[2];
      if (/(@math|prem\s+sir|math['’]?s\s+stuff)/i.test(lit)) {
        warnings.push({
          code: 'duplicate_watermark',
          severity: 'warning',
          line: i + 1,
          message: `Line ${i + 1}: Watermark is added by the app — remove manual "@math" / "Prem sir" text from Text(...).`,
          fixableWithGenerator: false,
        });
      }
      if (isSubtitleLikeTextLiteral(lit, context, voiceoverSets)) {
        warnings.push({
          code: 'subtitle_like_text',
          severity: 'warning',
          line: i + 1,
          message: `Line ${i + 1}: Text("${lit.slice(0, 38)}...") looks like a spoken subtitle (>6 words matching narration or caption sentence). Shorten to a label (<=6 words, <=40 chars).`,
          fixableWithGenerator: true,
        });
      }
    }
  }

  return {
    passed: errors.length === 0,
    errors,
    warnings,
    sceneObjectCounts: objStats.scenes,
    totalEstimatedObjects: objStats.total,
    voiceoverBlockCount,
    hasFontProbe: hasPickFont,
    hasFitBlockAndSyncEnd: hasTwoSidedFit && hasSyncEndCall,
    hasChapters,
    chapters,
    estVideoSeconds,
    estRenderSeconds: assess.estRenderSeconds,
  };
}

export const GENERATOR_ENGINE_HEADER = `MM_PART = ""         # "" = whole video; "1", "2", ... = render only that chapter
MM_MATH_FONT = ""    # optional: set to an installed font name

def _pick_math_font():
    """Pick a book-style (serif) font that is really installed. Asking Pango for a missing font makes
    Manim print a huge warning for every Text object and slows the render a lot."""
    try:
        import manimpango
        have = set(manimpango.list_fonts())
    except Exception:
        return ""
    for f in (MM_MATH_FONT, "Latin Modern Roman", "STIX Two Text",
              "Liberation Serif", "Noto Serif", "DejaVu Serif", "Serif"):
        if f and f in have:
            return f
    return ""            # empty string = Manim's default font, never a warning

MATH_FONT = _pick_math_font()
_MM_TEXT_CACHE = {}

def cached_text(s, font_size=24, color=None, font=None, slant=NORMAL, **kwargs):
    eff_font = MATH_FONT if font is None else font
    _mm_col = globals().get("_mm_remap_invisible_color")
    eff_color = _mm_col(color) if callable(_mm_col) else (BLACK if color is None else color)
    key = (str(s), int(round(font_size)), str(eff_color), str(eff_font), str(slant))
    if key not in _MM_TEXT_CACHE:
        if len(_MM_TEXT_CACHE) > 512:
            _MM_TEXT_CACHE.clear()
        _kw = {"font_size": font_size, "color": eff_color, "slant": slant, **kwargs}
        if eff_font:
            _kw["font"] = eff_font
        _MM_TEXT_CACHE[key] = Text(str(s), **_kw)
    return _MM_TEXT_CACHE[key].copy()`;

export function fixCodeWithGenerator(
  rawCode: string,
  options?: { chapterTargetSeconds?: number }
): { code: string; fixesApplied: string[] } {
  let code = String(rawCode || '');
  const fixesApplied: string[] = [];

  // 1. Replace any literal font="..." on Text(...) calls with font=MATH_FONT
  const replacedFonts = code.replace(
    /(\bText\s*\([^()\n]*?\bfont\s*=\s*)(['"])([^'"]+)\2/g,
    (full, prefix, _q, fontName) => {
      fixesApplied.push(`Replaced literal font="${fontName}" with font=MATH_FONT`);
      return `${prefix}MATH_FONT`;
    }
  );
  code = replacedFonts;

  // 2. Replace standalone non-Text font="..." kwargs if outside tuple probe & shorten subtitle-like Text literals
  const voiceoverSetsForFix = extractVoiceoverStringList(code);
  const lines = code.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    if (/^\s*MM_MATH_FONT\s*=/.test(ln)) continue;
    if (/Latin Modern Roman|STIX Two Text|Liberation Serif/.test(ln) && /for\s+f\s+in\s*\(/.test(lines.slice(Math.max(0, i - 2), i + 1).join(' '))) {
      continue;
    }
    let updatedLine = ln;
    const m = updatedLine.match(/\bfont\s*=\s*(['"])([^'"]+)\1/);
    if (m) {
      updatedLine = updatedLine.replace(/\bfont\s*=\s*(['"])([^'"]+)\1/, 'font=MATH_FONT');
      fixesApplied.push(`Replaced literal font="${m[2]}" on line ${i + 1}`);
    }
    const ctx = lines.slice(i, Math.min(lines.length, i + 4)).join(' ');
    updatedLine = updatedLine.replace(
      /(\b(?:Text|cached_text)\s*\(\s*r?)(['"])((?:\\.|(?!\2).)+)\2/g,
      (full, prefix, quote, lit) => {
        if (!isSubtitleLikeTextLiteral(lit, ctx, voiceoverSetsForFix)) {
          return full;
        }
        const shortened = shortenTextToLabel(lit).replace(new RegExp(quote, 'g'), quote === '"' ? "'" : '"');
        fixesApplied.push(`Shortened subtitle-like Text on line ${i + 1} to "${shortened}"`);
        return `${prefix}${quote}${shortened}${quote}`;
      }
    );
    lines[i] = updatedLine;
  }
  code = lines.join('\n');

  // 3. Inject runtime font probe header if missing
  if (!/\bdef\s+_pick_math_font\b/.test(code) || !/\bMATH_FONT\s*=/.test(code)) {
    const importMatch = code.match(/^(?:from\s+\S+\s+import[^\n]*|import\s+\S+[^\n]*)(?:\n(?:from\s+\S+\s+import[^\n]*|import\s+\S+[^\n]*))*/m);
    if (importMatch) {
      const insertAt = (importMatch.index ?? 0) + importMatch[0].length;
      code = `${code.slice(0, insertAt)}\n\n${GENERATOR_ENGINE_HEADER}\n${code.slice(insertAt)}`;
    } else {
      code = `${GENERATOR_ENGINE_HEADER}\n\n${code}`;
    }
    fixesApplied.push('Added _pick_math_font() runtime font probe and MATH_FONT constant');
  } else if (!/\bMM_PART\s*=/.test(code)) {
    code = `MM_PART = ""\n${code}`;
    fixesApplied.push('Added top-of-file MM_PART chapter switch');
  }

  // 4. Add PART_BLOCKS / _want / fit_block / sync_end when voiceover blocks exist and are missing sync or chapters
  const voCount = (code.match(/\bwith\s+self\.voiceover\s*\(/g) || []).length;
  if (voCount > 0) {
    const needsSync = !/\bdef\s+fit_block\b/.test(code) || !/\bself\.sync_end\s*\(/.test(code);
    const needsChapters = voCount > 6 && !/\bPART_BLOCKS\s*=\s*\{/.test(code);

    if (needsSync || needsChapters) {
      // Instrument voiceover blocks sequentially if needed
      let blockIdx = 0;
      const instrumentedLines = code.split(/\r?\n/);
      const outLines: string[] = [];
      for (let i = 0; i < instrumentedLines.length; i++) {
        const ln = instrumentedLines[i];
        const voMatch = ln.match(/^(\s*)with\s+self\.voiceover\s*\((.*)\)\s*(?:as\s+([A-Za-z_]\w*))?\s*:\s*$/);
        if (voMatch) {
          const indent = voMatch[1];
          const args = voMatch[2];
          const trVar = voMatch[3] || 'tr';
          const curIdx = blockIdx++;
          outLines.push(`${indent}with self.voiceover(${args}) as ${trVar}:`);
          // Peek next non-empty line for fit_block
          let j = i + 1;
          while (j < instrumentedLines.length && !instrumentedLines[j].trim()) j++;
          const bodyIndent = `${indent}    `;
          if (j < instrumentedLines.length && !/\bfit_block\s*\(/.test(instrumentedLines[j])) {
            outLines.push(`${bodyIndent}self.fit_block(${trVar}, ${curIdx})`);
          }
          // Walk block body until indentation drops
          let k = i + 1;
          let hasSyncEndInBlock = false;
          while (k < instrumentedLines.length) {
            const bLn = instrumentedLines[k];
            const bt = bLn.trim();
            if (bt && !bt.startsWith('#')) {
              const bInd = bLn.length - bLn.trimStart().length;
              if (bInd <= indent.length) break;
              if (/\bself\.sync_end\s*\(/.test(bt)) hasSyncEndInBlock = true;
            }
            outLines.push(bLn);
            k++;
          }
          if (!hasSyncEndInBlock) {
            outLines.push(`${bodyIndent}self.sync_end()`);
          }
          i = k - 1;
          continue;
        }
        outLines.push(ln);
      }
      code = outLines.join('\n');

      if (!/\bPLAN\s*=/.test(code)) {
        const planEntries = Array.from({ length: blockIdx }, (_, idx) => `${idx}: 15.0`).join(', ');
        code = code.replace(
          /\nclass\s+/,
          `\nSPEED = 1.0\nPLAN = {${planEntries}}\n\nclass `
        );
      }

      if (needsChapters && blockIdx > 6) {
        const targetSec = options?.chapterTargetSeconds ?? DEFAULT_CHAPTER_TARGET_SECONDS;
        const blocksPerChap = Math.max(3, Math.min(6, Math.round(targetSec / 18)));
        const partEntries: string[] = [];
        const titleEntries: string[] = [];
        for (let start = 0, chNum = 1; start < blockIdx; start += blocksPerChap, chNum++) {
          const slice = Array.from(
            { length: Math.min(blocksPerChap, blockIdx - start) },
            (_, k) => `'${start + k}'`
          );
          partEntries.push(`'${chNum}': [${slice.join(', ')}]`);
          titleEntries.push(`'${chNum}': 'Part ${chNum}'`);
        }
        code = code.replace(
          /\nclass\s+/,
          `\nPART_BLOCKS = {${partEntries.join(', ')}}\nCHAPTER_TITLES = {${titleEntries.join(', ')}}\n\nclass `
        );
        fixesApplied.push('Generated PART_BLOCKS chapter groups');
      }

      if (!/\bdef\s+fit_block\b/.test(code) || !/\bdef\s+_want\b/.test(code)) {
        const helperMethods = `    def _want(self, i):
        return (not MM_PART) or (str(i) in globals().get("PART_BLOCKS", {}).get(MM_PART, []))

    def fit_block(self, tracker, idx):
        plan = globals().get("PLAN", {}).get(idx, 0.0)
        try:
            dur = float(tracker.duration)
        except Exception:
            dur = 0.0
        spd = float(globals().get("SPEED", 1.0) or 1.0)
        if plan > 0.5 and dur > 1.0:
            self._bs = max(0.45, min(2.6, (dur * 0.97) / (plan * spd)))
        else:
            self._bs = 1.0
        self._blk_dur = dur
        self._blk_t0 = float(getattr(self.renderer, "time", getattr(self, "time", 0.0)) or 0.0)
        print("SYNC block %d voice %.1fs plan %.1fs scale %.2f" % (idx, dur, plan, self._bs), flush=True)

    def sync_end(self):
        now_t = float(getattr(self.renderer, "time", getattr(self, "time", 0.0)) or 0.0)
        left = getattr(self, "_blk_dur", 0.0) - (now_t - getattr(self, "_blk_t0", 0.0))
        if left > 0.05:
            self.wait(left)
        elif left < -0.4:
            print("SYNC overrun %.1fs (animation longer than voice)" % (-left), flush=True)

`;
        code = code.replace(
          /(class\s+[A-Za-z_]\w*\s*\([^)]*\)\s*:\s*\n)/,
          `$1${helperMethods}`
        );
        fixesApplied.push('Added fit_block, sync_end, and _want voice-sync helpers');
      }
    }
  }

  return {
    code,
    fixesApplied: Array.from(new Set(fixesApplied)),
  };
}

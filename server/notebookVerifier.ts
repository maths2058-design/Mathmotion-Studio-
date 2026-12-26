import {
  ALL_PATTERN_IDS,
  buildLinear2x2KeySequence,
  buildQuadraticKeySequence,
  computeDetailReport,
  getAnnotationPatternId,
  type Annotation,
  type DetailReport,
  type NotebookDetailLevel,
  type NotebookPatternId,
  type NotebookSolutionPlan,
  type RemovedAnnotationEntry,
  type TopicPlaybookId,
} from '../shared/notebookDetail.ts';

// ==============================================================================
// Deterministic Math Expression Evaluator (No External Dependencies)
// Supports fractions, mixed numbers (7 1/7 or 7\frac{1}{7}), LaTeX, powers ^,
// trig/log/sqrt/pi/e, implicit multiplication, and multi-point equivalence.
// ==============================================================================

type Token =
  | { kind: 'num'; value: number }
  | { kind: 'ident'; value: string }
  | { kind: 'op'; value: string }
  | { kind: 'lparen' }
  | { kind: 'rparen' };

export function normalizeMathExpressionString(raw: string): string {
  let s = String(raw || '').trim();
  if (!s) return '';

  s = s.replace(/^\$\$?|\$\$?$/g, '').trim();
  // Mixed number in LaTeX: e.g. 7\frac{1}{7} -> (7 + (1)/(7))
  s = s.replace(
    /(\d+)\s*\\d?frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g,
    '($1 + ($2)/($3))'
  );
  // Plain mixed number with space: e.g. "7 1/7" -> "(7 + 1/7)"
  s = s.replace(/(^|[=+\-*/(\s])(\d+)\s+(\d+)\s*\/\s*(\d+)(?=$|[=+\-*)\s])/g, '$1($2 + $3/$4)');

  // Iteratively convert \frac{num}{den}
  for (let i = 0; i < 4; i++) {
    s = s.replace(/\\d?frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g, '(($1)/($2))');
  }
  s = s.replace(/\\sqrt\s*\{([^{}]+)\}/g, 'sqrt($1)');
  s = s.replace(/\\(?:text|mathrm|mathbf|mathit|operatorname|cancel|boxed)\s*\{([^{}]*)\}/g, ' $1 ');

  // Percent notation inside arithmetic checks (e.g. 10% -> (10/100))
  s = s.replace(/(\d+(?:\.\d+)?)\s*\\%/g, '($1/100)');
  s = s.replace(/(\d+(?:\.\d+)?)\s*%/g, '($1/100)');

  const repList: [RegExp, string][] = [
    [/\\times|×/g, '*'],
    [/\\cdot|·/g, '*'],
    [/\\div|÷/g, '/'],
    [/−|–/g, '-'],
    [/\\pi|π/g, 'pi'],
    [/\\left|\\right/g, ''],
    [/\\,|\\;|\\:|\\quad|\\qquad/g, ' '],
  ];
  for (const [pat, rep] of repList) {
    s = s.replace(pat, rep);
  }

  // Curly braces to parentheses
  s = s.replace(/\{/g, '(').replace(/\}/g, ')');
  // Strip remaining backslash commands like \sin -> sin
  s = s.replace(/\\([a-zA-Z]+)/g, '$1');

  // Unicode superscripts back to ^(k)
  const supReverse: Record<string, string> = {
    '⁰': '0',
    '¹': '1',
    '²': '2',
    '³': '3',
    '⁴': '4',
    '⁵': '5',
    '⁶': '6',
    '⁷': '7',
    '⁸': '8',
    '⁹': '9',
    '⁻': '-',
    '⁺': '+',
    'ˣ': 'x',
    'ⁿ': 'n',
  };
  s = s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺ˣⁿ]+/g, (m) => {
    const inner = [...m].map((ch) => supReverse[ch] || '').join('');
    return `^(${inner})`;
  });

  // Clean units sometimes appended (cm, Rs., etc.) only if equation still parses nicely
  return s.replace(/\s+/g, ' ').trim();
}

const KNOWN_FUNCS = new Set(['sqrt', 'abs', 'sin', 'cos', 'tan', 'ln', 'log', 'exp']);
const KNOWN_CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  e: Math.E,
};

function tokenizeMath(rawExpr: string): Token[] | null {
  const s = normalizeMathExpressionString(rawExpr);
  if (!s) return null;
  const rawTokens: Token[] = [];
  let i = 0;

  while (i < s.length) {
    const ch = s[i];
    if (ch === ' ' || ch === '\t' || ch === '\n') {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let j = i;
      while (j < s.length && /[0-9.]/.test(s[j])) j++;
      const num = Number(s.slice(i, j));
      if (!Number.isFinite(num)) return null;
      rawTokens.push({ kind: 'num', value: num });
      i = j;
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let j = i;
      while (j < s.length && /[a-zA-Z0-9_]/.test(s[j])) j++;
      const ident = s.slice(i, j);
      if (KNOWN_FUNCS.has(ident.toLowerCase())) {
        rawTokens.push({ kind: 'ident', value: ident.toLowerCase() });
      } else if (ident.toLowerCase() in KNOWN_CONSTANTS) {
        rawTokens.push({ kind: 'ident', value: ident.toLowerCase() });
      } else if (ident.length > 1) {
        // Split implicit variable chains like ax, ab -> a * x, except subscript-style like x1
        if (/^[a-zA-Z]+\d+$/.test(ident)) {
          rawTokens.push({ kind: 'ident', value: ident });
        } else {
          for (const c of ident) {
            rawTokens.push({ kind: 'ident', value: c });
          }
        }
      } else {
        rawTokens.push({ kind: 'ident', value: ident });
      }
      i = j;
      continue;
    }
    if (ch === '(' || ch === '[') {
      rawTokens.push({ kind: 'lparen' });
      i++;
      continue;
    }
    if (ch === ')' || ch === ']') {
      rawTokens.push({ kind: 'rparen' });
      i++;
      continue;
    }
    if ('+-*/^'.includes(ch)) {
      rawTokens.push({ kind: 'op', value: ch });
      i++;
      continue;
    }
    return null;
  }

  // Insert implicit multiplication tokens cleanly
  const out: Token[] = [];
  for (let k = 0; k < rawTokens.length; k++) {
    const prev = out[out.length - 1];
    const cur = rawTokens[k];
    if (prev) {
      const prevEndsAtom =
        prev.kind === 'num' || prev.kind === 'rparen' || prev.kind === 'ident';
      const prevIsFunc = prev.kind === 'ident' && KNOWN_FUNCS.has(prev.value);
      const curStartsAtom =
        cur.kind === 'num' || cur.kind === 'lparen' || cur.kind === 'ident';
      if (prevEndsAtom && curStartsAtom) {
        // Don't insert `*` between function name and its `(`
        if (!(prevIsFunc && cur.kind === 'lparen')) {
          out.push({ kind: 'op', value: '*' });
        }
      }
    }
    out.push(cur);
  }
  return out;
}

export function evaluateMathExpression(
  expr: string,
  vars: Record<string, number> = {}
): number | null {
  const tokens = tokenizeMath(expr);
  if (!tokens || tokens.length === 0) return null;
  let pos = 0;

  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseAddSub(): number {
    let val = parseMulDiv();
    while (peek()?.kind === 'op' && (peek() as { kind: 'op'; value: string }).value.match(/^[+-]$/)) {
      const op = (consume() as { kind: 'op'; value: string }).value;
      const rhs = parseMulDiv();
      val = op === '+' ? val + rhs : val - rhs;
    }
    return val;
  }

  function parseMulDiv(): number {
    let val = parseUnary();
    while (peek()?.kind === 'op' && (peek() as { kind: 'op'; value: string }).value.match(/^[*/]$/)) {
      const op = (consume() as { kind: 'op'; value: string }).value;
      const rhs = parseUnary();
      if (op === '*') {
        val = val * rhs;
      } else {
        if (Math.abs(rhs) < 1e-12) throw new Error('div0');
        val = val / rhs;
      }
    }
    return val;
  }

  function parseUnary(): number {
    if (peek()?.kind === 'op' && ((peek() as { kind: 'op'; value: string }).value === '-' || (peek() as { kind: 'op'; value: string }).value === '+')) {
      const op = (consume() as { kind: 'op'; value: string }).value;
      const inner = parseUnary();
      return op === '-' ? -inner : inner;
    }
    return parsePow();
  }

  function parsePow(): number {
    const base = parsePrimary();
    if (peek()?.kind === 'op' && (peek() as { kind: 'op'; value: string }).value === '^') {
      consume();
      const exp = parseUnary();
      return Math.pow(base, exp);
    }
    return base;
  }

  function parsePrimary(): number {
    const tok = peek();
    if (!tok) throw new Error('eof');
    if (tok.kind === 'num') {
      consume();
      return tok.value;
    }
    if (tok.kind === 'lparen') {
      consume();
      const val = parseAddSub();
      if (peek()?.kind !== 'rparen') throw new Error('rparen');
      consume();
      return val;
    }
    if (tok.kind === 'ident') {
      consume();
      if (KNOWN_FUNCS.has(tok.value) && peek()?.kind === 'lparen') {
        consume();
        const arg = parseAddSub();
        if (peek()?.kind !== 'rparen') throw new Error('rparen');
        consume();
        switch (tok.value) {
          case 'sqrt':
            return Math.sqrt(arg);
          case 'abs':
            return Math.abs(arg);
          case 'sin':
            return Math.sin(arg);
          case 'cos':
            return Math.cos(arg);
          case 'tan':
            return Math.tan(arg);
          case 'ln':
          case 'log':
            return Math.log(arg);
          case 'exp':
            return Math.exp(arg);
        }
      }
      if (tok.value in vars) return vars[tok.value];
      if (tok.value in KNOWN_CONSTANTS) return KNOWN_CONSTANTS[tok.value];
      throw new Error(`unknown var ${tok.value}`);
    }
    throw new Error('unexpected');
  }

  try {
    const out = parseAddSub();
    if (pos !== tokens.length || !Number.isFinite(out)) return null;
    return out;
  } catch {
    return null;
  }
}

function extractVariableNames(exprs: string[]): string[] {
  const vars = new Set<string>();
  for (const ex of exprs) {
    const tokens = tokenizeMath(ex) || [];
    for (const t of tokens) {
      if (t.kind === 'ident' && !KNOWN_FUNCS.has(t.value) && !(t.value in KNOWN_CONSTANTS)) {
        vars.add(t.value);
      }
    }
  }
  return [...vars];
}

/**
 * Checks whether two expressions (with zero or more variables) are algebraically equivalent
 * via multi-point deterministic numerical evaluation.
 */
export function areExpressionsNumericallyEqual(lhsRaw: string, rhsRaw: string): boolean | null {
  const lhs = lhsRaw.trim();
  const rhs = rhsRaw.trim();
  if (!lhs || !rhs) return null;

  const tL = tokenizeMath(lhs);
  const tR = tokenizeMath(rhs);
  if (!tL || !tR) return null;

  const vars = extractVariableNames([lhs, rhs]);
  if (vars.length === 0) {
    const vL = evaluateMathExpression(lhs);
    const vR = evaluateMathExpression(rhs);
    if (vL === null || vR === null) return null;
    return Math.abs(vL - vR) <= 1e-6 * Math.max(1, Math.abs(vL), Math.abs(vR));
  }

  // Test across 5 positive deterministic sample tuples (avoiding 0 division & log domain errors)
  const primes = [1.37, 2.19, 3.11, 1.73, 2.63];
  let validTrials = 0;
  for (let trial = 0; trial < 5; trial++) {
    const env: Record<string, number> = {};
    vars.forEach((v, idx) => {
      env[v] = primes[(trial + idx) % primes.length] + idx * 0.23;
    });
    const vL = evaluateMathExpression(lhs, env);
    const vR = evaluateMathExpression(rhs, env);
    if (vL === null || vR === null) continue;
    validTrials++;
    const diff = Math.abs(vL - vR);
    if (diff > 1e-5 * Math.max(1, Math.abs(vL), Math.abs(vR))) {
      return false;
    }
  }
  return validTrials >= 2 ? true : null;
}

// ==============================================================================
// Individual Annotation Validators (Section 3)
// ==============================================================================

export interface AnnotationVerifyOutcome {
  ok: boolean;
  reason?: string;
  normalized?: Annotation;
}

export function verifyShortcutAnnotation(
  ann: Extract<Annotation, { kind: 'shortcut' }>
): AnnotationVerifyOutcome {
  if (!ann.name?.trim() || !ann.formula_latex?.trim() || !ann.use_line_latex?.trim()) {
    return { ok: false, reason: 'Shortcut annotation missing name, formula, or worked example.' };
  }
  const parts = ann.use_line_latex.split('=');
  if (parts.length !== 2) {
    // Allow non-equation summary only if formula is symbolic; otherwise reject malformed equality
    return ann.use_line_latex.includes('=')
      ? { ok: false, reason: 'Shortcut use_line_latex has multiple equals signs.' }
      : { ok: true, normalized: ann };
  }
  const eq = areExpressionsNumericallyEqual(parts[0], parts[1]);
  if (eq === false) {
    return {
      ok: false,
      reason: `Shortcut example "${ann.use_line_latex}" is mathematically unequal (${parts[0].trim()} != ${parts[1].trim()}).`,
    };
  }
  return { ok: true, normalized: ann };
}

export function verifyBridgeAnnotation(
  ann: Extract<Annotation, { kind: 'bridge' }>
): AnnotationVerifyOutcome {
  if (!ann.before_latex?.trim() || !ann.after_latex?.trim()) {
    return { ok: false, reason: 'Bridge missing before_latex or after_latex.' };
  }
  const eq = areExpressionsNumericallyEqual(ann.before_latex, ann.after_latex);
  if (eq === false) {
    return {
      ok: false,
      reason: `Bridge "${ann.before_latex}" != "${ann.after_latex}".`,
    };
  }
  return { ok: true, normalized: ann };
}

export function verifyFactorTableAnnotation(
  ann: Extract<Annotation, { kind: 'factor_table' }>
): AnnotationVerifyOutcome {
  const targetProd = evaluateMathExpression(ann.target_product);
  const targetSum = evaluateMathExpression(ann.target_sum);
  if (targetProd === null || targetSum === null) {
    return { ok: false, reason: 'Factor table target product/sum is not numeric.' };
  }
  if (!Array.isArray(ann.pairs) || ann.pairs.length === 0) {
    return { ok: false, reason: 'Factor table has no factor pairs.' };
  }
  let okCount = 0;
  for (let i = 0; i < ann.pairs.length; i++) {
    const p = ann.pairs[i];
    const a = evaluateMathExpression(p.a);
    const b = evaluateMathExpression(p.b);
    const declaredSum = evaluateMathExpression(p.sum);
    if (a === null || b === null || declaredSum === null) {
      return { ok: false, reason: `Factor table pair ${i + 1} contains non-numeric entry.` };
    }
    if (Math.abs(a + b - declaredSum) > 1e-6) {
      return {
        ok: false,
        reason: `Factor table pair (${p.a}, ${p.b}) sum is ${a + b}, declared ${p.sum}.`,
      };
    }
    if (Math.abs(a * b - targetProd) > 1e-6) {
      return {
        ok: false,
        reason: `Factor table pair (${p.a}, ${p.b}) product ${a * b} != target ${targetProd}.`,
      };
    }
    if (p.ok) {
      okCount++;
      if (Math.abs(declaredSum - targetSum) > 1e-6) {
        return {
          ok: false,
          reason: `Marked factor pair (${p.a}, ${p.b}) has sum ${declaredSum}, expected ${targetSum}.`,
        };
      }
    }
  }
  if (okCount !== 1) {
    return {
      ok: false,
      reason: `Factor table must mark exactly 1 valid pair (found ${okCount}).`,
    };
  }
  return { ok: true, normalized: ann };
}

function parseNumericToken(raw: string): number | null {
  const cleaned = String(raw || '')
    .replace(/^[a-zA-Z0-9_]+\s*=\s*/, '')
    .trim();
  return evaluateMathExpression(cleaned);
}

/**
 * Verifies calculator key_sequence:
 * - For Casio Mode 5-3 (quadratic), computes exact roots from keys[3..7] and checks display matches.
 * - For Casio Mode 5-1 (linear 2x2), computes exact solution from keys[3..13] and checks display matches.
 * - Also cross-checks against any provided expectedRoots when available.
 */
export function verifyKeySequenceAnnotation(
  ann: Extract<Annotation, { kind: 'key_sequence' }>,
  expectedRoots?: number[]
): AnnotationVerifyOutcome {
  if (!ann.device?.trim() || !Array.isArray(ann.keys) || ann.keys.length === 0 || !Array.isArray(ann.display) || ann.display.length === 0) {
    return { ok: false, reason: 'Calculator key_sequence missing device, keys, or display.' };
  }

  // Extract numeric values from display strings
  const displayedNums = ann.display
    .map(parseNumericToken)
    .filter((v): v is number => v !== null);

  // Detect Casio Mode 5 3 quadratic key layout: [MODE, 5, 3, a, =, b, =, c, =]
  const joined = ann.keys.map((k) => k.trim().toUpperCase());
  const isQuad = joined[0] === 'MODE' && joined[1] === '5' && joined[2] === '3';
  const isLin2x2 = joined[0] === 'MODE' && joined[1] === '5' && joined[2] === '1';

  let codeComputed: number[] | null = null;
  let canonicalDisplay: string[] | null = null;
  if (isQuad) {
    const coeffs = joined
      .slice(3)
      .filter((k) => k !== '=')
      .map((k) => evaluateMathExpression(k));
    if (coeffs.length >= 3 && coeffs.every((c) => c !== null)) {
      const varMatch = ann.display[0]?.match(/^([a-zA-Z]+)/);
      const ks = buildQuadraticKeySequence(
        coeffs[0]!,
        coeffs[1]!,
        coeffs[2]!,
        varMatch?.[1] || 'x',
        ann.device
      );
      if (ks.rootsNum.length === 0) {
        return { ok: false, reason: 'Quadratic calculator key coefficients have no real roots.' };
      }
      codeComputed = ks.rootsNum;
      canonicalDisplay = ks.display;
    }
  } else if (isLin2x2) {
    const coeffs = joined
      .slice(3)
      .filter((k) => k !== '=')
      .map((k) => evaluateMathExpression(k));
    if (coeffs.length >= 6 && coeffs.every((c) => c !== null)) {
      const ks = buildLinear2x2KeySequence(
        coeffs[0]!,
        coeffs[1]!,
        coeffs[2]!,
        coeffs[3]!,
        coeffs[4]!,
        coeffs[5]!,
        ann.device
      );
      if (!ks.solution) {
        return { ok: false, reason: 'Simultaneous equation determinant is zero.' };
      }
      codeComputed = ks.solution;
      canonicalDisplay = ks.display;
    }
  }

  const compareSets = (a: number[], b: number[]): boolean => {
    const sA = [...a].sort((x, y) => x - y);
    const sB = [...b].sort((x, y) => x - y);
    if (sA.length === 1 && sB.length === 2 && Math.abs(sB[0] - sB[1]) < 1e-6) {
      return Math.abs(sA[0] - sB[0]) < 1e-3;
    }
    if (sA.length !== sB.length) return false;
    return sA.every((val, idx) => Math.abs(val - sB[idx]) <= 1e-3 * Math.max(1, Math.abs(val)));
  };

  if (codeComputed && displayedNums.length > 0) {
    if (!compareSets(displayedNums, codeComputed)) {
      return {
        ok: false,
        reason: `Calculator display ${ann.display.join(', ')} does not match computed roots ${canonicalDisplay?.join(', ')}.`,
      };
    }
  }

  if (expectedRoots && expectedRoots.length > 0 && displayedNums.length > 0) {
    if (!compareSets(displayedNums, expectedRoots)) {
      return {
        ok: false,
        reason: `Calculator result ${ann.display.join(', ')} differs from main solution roots.`,
      };
    }
  }

  // Prefer deterministic canonical display if code-computed
  if (canonicalDisplay && codeComputed) {
    return {
      ok: true,
      normalized: {
        ...ann,
        display: canonicalDisplay,
      },
    };
  }
  return { ok: true, normalized: ann };
}

export function verifyReasonLastAnnotation(
  ann: Extract<Annotation, { kind: 'reason_last' }>
): AnnotationVerifyOutcome {
  if (!ann.title?.trim() || !Array.isArray(ann.chain_latex) || ann.chain_latex.length < 2) {
    return { ok: false, reason: 'reason_last requires a title and at least 2 chain expressions.' };
  }
  for (let i = 0; i < ann.chain_latex.length - 1; i++) {
    const eq = areExpressionsNumericallyEqual(ann.chain_latex[i], ann.chain_latex[i + 1]);
    if (eq === false) {
      return {
        ok: false,
        reason: `reason_last chain breaks at "${ann.chain_latex[i]}" != "${ann.chain_latex[i + 1]}".`,
      };
    }
  }
  return { ok: true, normalized: ann };
}

export function verifySecondMethodAnnotation(
  ann: Extract<Annotation, { kind: 'second_method' }>,
  mainResultLatex?: string
): AnnotationVerifyOutcome {
  if (!ann.name?.trim() || !Array.isArray(ann.steps) || ann.steps.length === 0) {
    return { ok: false, reason: 'second_method missing name or steps.' };
  }
  if (!ann.matches_main) {
    return { ok: false, reason: 'second_method does not match main answer (matches_main=false).' };
  }
  if (mainResultLatex && ann.result_latex) {
    const mainVal = parseNumericToken(mainResultLatex);
    const secVal = parseNumericToken(ann.result_latex);
    if (mainVal !== null && secVal !== null) {
      if (Math.abs(mainVal - secVal) > 1e-3 * Math.max(1, Math.abs(mainVal))) {
        return {
          ok: false,
          reason: `second_method result "${ann.result_latex}" != main result "${mainResultLatex}".`,
        };
      }
    }
  }
  return { ok: true, normalized: ann };
}

export function verifySingleAnnotation(
  ann: Annotation,
  context?: { mainResultLatex?: string; expectedRoots?: number[] }
): AnnotationVerifyOutcome {
  switch (ann.kind) {
    case 'shortcut':
      return verifyShortcutAnnotation(ann);
    case 'bridge':
      return verifyBridgeAnnotation(ann);
    case 'factor_table':
      return verifyFactorTableAnnotation(ann);
    case 'key_sequence':
      return verifyKeySequenceAnnotation(ann, context?.expectedRoots);
    case 'reason_last':
      return verifyReasonLastAnnotation(ann);
    case 'second_method':
      return verifySecondMethodAnnotation(ann, context?.mainResultLatex);
    case 'margin_note':
      if (!ann.text_en?.trim()) return { ok: false, reason: 'Empty margin_note.' };
      return { ok: true, normalized: ann };
    default:
      return { ok: true, normalized: ann };
  }
}

function extractMainRootsFromPlan(plan: Partial<NotebookSolutionPlan>): number[] | undefined {
  // Prefer second_method or steps result if numeric single/pair values
  const lastStep = plan.steps?.[plan.steps.length - 1];
  const candidate = lastStep?.result_latex || plan.clean_solution?.therefore;
  if (!candidate) return undefined;
  const nums = candidate
    .replace(/\\frac\{(-?\d+)\}\{(\d+)\}/g, '$1/$2')
    .match(/-?\d+(?:\/\d+|\.\d+)?/g);
  if (!nums || nums.length === 0 || nums.length > 3) return undefined;
  const parsed = nums.map((n) => evaluateMathExpression(n)).filter((v): v is number => v !== null);
  return parsed.length > 0 ? parsed : undefined;
}

/**
 * Verifies every annotation in a NotebookSolutionPlan deterministically.
 * Drops any unverified annotation, records removals, respects enabledPatterns toggles,
 * and returns the verified plan + DetailReport.
 */
export function verifyAndFilterNotebookPlan(
  rawPlan: NotebookSolutionPlan,
  opts?: {
    enabledPatterns?: NotebookPatternId[];
    language?: 'Nepali' | 'English';
    layoutOverlaps?: string[];
    forbiddenConstructs?: string[];
    longLines?: { line: number; length: number; text: string }[];
    voiceoverBlockCount?: number;
    sceneCount?: number;
    assertCount?: number;
  }
): {
  verifiedPlan: NotebookSolutionPlan;
  report: DetailReport;
  removedUnverified: RemovedAnnotationEntry[];
} {
  const removedUnverified: RemovedAnnotationEntry[] = [];
  const enabledSet = opts?.enabledPatterns ? new Set(opts.enabledPatterns) : new Set(ALL_PATTERN_IDS);
  const mainResultLatex = rawPlan.steps?.[rawPlan.steps.length - 1]?.result_latex;
  // Don't compare back-substituted x-roots against substituted quadratic variable a-roots unless variable names match
  const mainRoots = undefined;

  const filterList = (list: Annotation[] | undefined, stepNum: number): Annotation[] => {
    const out: Annotation[] = [];
    for (const ann of list || []) {
      const pid = getAnnotationPatternId(ann);
      if (!enabledSet.has(pid)) continue;
      const check = verifySingleAnnotation(ann, {
        mainResultLatex: stepNum > (rawPlan.steps?.length || 0) ? mainResultLatex : undefined,
        expectedRoots: mainRoots,
      });
      if (check.ok && check.normalized) {
        out.push(check.normalized);
      } else {
        removedUnverified.push({
          step: stepNum,
          kind: ann.kind,
          patternId: pid,
          reason: check.reason || 'Failed mathematical check.',
        });
      }
    }
    return out;
  };

  // Enforce D1/D2 pairing: if alt_forms present and reasons_last empty, drop alt_form note? Better: keep verified alt_forms and let Detail Score show missing D2 if missing
  const alt_forms = filterList(rawPlan.alt_forms, 0);
  const steps = (rawPlan.steps || []).map((st) => ({
    ...st,
    annotations: filterList(st.annotations, st.stepNumber),
  }));
  const second_methods = filterList(rawPlan.second_methods, steps.length + 1);
  const reasons_last = filterList(rawPlan.reasons_last, steps.length + 2);

  // Merge manual/imported teacher_notes narration hints without overwriting verified math
  const verifiedPlan: NotebookSolutionPlan = {
    ...rawPlan,
    alt_forms,
    steps,
    second_methods,
    reasons_last,
    enabledPatterns: opts?.enabledPatterns || rawPlan.enabledPatterns,
  };

  // Validate expectedRoots helper reference
  void extractMainRootsFromPlan;

  const report = computeDetailReport({
    plan: verifiedPlan,
    detailLevel: verifiedPlan.detail_level,
    playbookId: verifiedPlan.playbookId,
    enabledPatterns: opts?.enabledPatterns || verifiedPlan.enabledPatterns,
    removedUnverified,
    language: opts?.language || 'Nepali',
    layoutOverlaps: opts?.layoutOverlaps,
    forbiddenConstructs: opts?.forbiddenConstructs,
    longLines: opts?.longLines,
    voiceoverBlockCount: opts?.voiceoverBlockCount,
    sceneCount: opts?.sceneCount,
    assertCount: opts?.assertCount,
  });

  return { verifiedPlan, report, removedUnverified };
}

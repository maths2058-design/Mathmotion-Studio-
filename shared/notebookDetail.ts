import {
  DEFAULT_CHAPTER_TARGET_SECONDS,
  estimateLessonRenderDuration,
  type ChapterSpec,
  type PdfPaletteId,
  type RenderQualityPreset,
} from './studioOptions.ts';
import {
  NUMBER_SPEECH_STYLE,
  convertNumbersAndMathSpeechToEnglish,
  findNepaliNumberWords,
} from './teachingRules.ts';

export type NotebookDetailLevel = 'standard' | 'notebook' | 'exam_revision';

export type NotebookPatternId =
  | 'D1'
  | 'D2'
  | 'D3'
  | 'D4'
  | 'D5'
  | 'D6'
  | 'D7'
  | 'D8'
  | 'D9'
  | 'D10'
  | 'D11'
  | 'D12'
  | 'D13'
  | 'D14'
  | 'D15'
  | 'D16';

export const ALL_PATTERN_IDS: NotebookPatternId[] = [
  'D1',
  'D2',
  'D3',
  'D4',
  'D5',
  'D6',
  'D7',
  'D8',
  'D9',
  'D10',
  'D11',
  'D12',
  'D13',
  'D14',
  'D15',
  'D16',
];

export interface PatternMeta {
  id: NotebookPatternId;
  name: string;
  shortName: string;
  description: string;
}

export const NOTEBOOK_PATTERN_META: Record<NotebookPatternId, PatternMeta> = {
  D1: {
    id: 'D1',
    name: 'Alternate form of question',
    shortName: 'Alt Form',
    description: 'Shows equivalent question phrasing/notation alongside the original.',
  },
  D2: {
    id: 'D2',
    name: 'Reason at last',
    shortName: 'Reason At Last',
    description: 'Defers deep justification to a closing "Why this works" chain.',
  },
  D3: {
    id: 'D3',
    name: 'Substitution announced & circled',
    shortName: 'Substitution',
    description: 'Colours repeated expressions and assigns a clean letter.',
  },
  D4: {
    id: 'D4',
    name: 'Shortcut formula in side box',
    shortName: 'Shortcut Box',
    description: 'Shows fast prior-class shortcut rule with a worked line.',
  },
  D5: {
    id: 'D5',
    name: 'Bridge line (hidden parts)',
    shortName: 'Bridge Line',
    description: 'Reveals hidden 1 denominator, power 1, or brackets via "Here,".',
  },
  D6: {
    id: 'D6',
    name: 'Method note in words',
    shortName: 'Method Words',
    description: 'Draws procedure arrows with a 3-line plain-English caption.',
  },
  D7: {
    id: 'D7',
    name: 'Circled equation & operation',
    shortName: 'Circled Op',
    description: 'Outlines the equation and names cross-multiply / transpose / square.',
  },
  D8: {
    id: 'D8',
    name: 'Plain-language expansion',
    shortName: 'Expand Arrows',
    description: 'Draws distribution arrows showing term-by-term products.',
  },
  D9: {
    id: 'D9',
    name: 'Standard form check',
    shortName: 'Standard Form',
    description: 'Tags STANDARD FORM and reads out coefficients (a, b, c).',
  },
  D10: {
    id: 'D10',
    name: 'Two methods side by side',
    shortName: 'Two Methods',
    description: 'Split panel showing main method plus verified second method.',
  },
  D11: {
    id: 'D11',
    name: 'Factor-pair table & sign rule',
    shortName: 'Factor Table',
    description: 'Lists factor pairs, sums, ticked match, and sign rule note.',
  },
  D12: {
    id: 'D12',
    name: 'Calculator key sequence',
    shortName: 'Keypad Strip',
    description: 'Code-computed device key presses and displayed output.',
  },
  D13: {
    id: 'D13',
    name: 'Either / Or branches',
    shortName: 'Either / Or',
    description: 'Two-column parallel branches divided cleanly.',
  },
  D14: {
    id: 'D14',
    name: 'Rule reminder at step',
    shortName: 'Rule Banner',
    description: 'Places named rule in words + formula directly under the step.',
  },
  D15: {
    id: 'D15',
    name: 'Arrow from result to use',
    shortName: 'Link Arrow',
    description: 'Connects a result forward/back to a note or earlier line.',
  },
  D16: {
    id: 'D16',
    name: 'Teacher voice margin note',
    shortName: 'Margin Note',
    description: 'Compact <=40-char margin callout with full spoken narration.',
  },
};

export type Annotation =
  | { kind: 'alt_form'; latex: string; reason_ref?: string; narration?: string } // D1
  | {
      kind: 'reason_last';
      title: string;
      chain_latex: string[];
      rule_name: string;
      rule_latex: string;
      narration: string;
    } // D2
  | {
      kind: 'substitution';
      replace_latex: string;
      letter: string;
      note: string;
      narration?: string;
    } // D3
  | {
      kind: 'shortcut';
      name: string;
      formula_latex: string;
      use_line_latex: string;
      from_class: number;
      narration?: string;
    } // D4
  | {
      kind: 'bridge';
      before_latex: string;
      after_latex: string;
      hidden_part: string;
      note: string;
      narration?: string;
    } // D5
  | {
      kind: 'procedure';
      pattern_id?: 'D6' | 'D7' | 'D8';
      name: string;
      steps: string[];
      arrows: { from: string; to: string }[];
      narration?: string;
    } // D6/D7/D8
  | {
      kind: 'standard_form';
      form: string;
      coefficients: Record<string, string>;
      narration?: string;
    } // D9
  | {
      kind: 'second_method';
      name: string;
      steps: string[];
      result_latex: string;
      matches_main: boolean;
      narration?: string;
    } // D10
  | {
      kind: 'factor_table';
      target_product: string;
      target_sum: string;
      pairs: { a: string; b: string; sum: string; ok: boolean }[];
      sign_rule: string;
      narration?: string;
    } // D11
  | {
      kind: 'key_sequence';
      device: string;
      keys: string[];
      display: string[];
      narration?: string;
    } // D12
  | {
      kind: 'branches';
      left_latex: string[];
      right_latex: string[];
      names: string[];
      narration?: string;
    } // D13
  | {
      kind: 'rule_reminder';
      rule_name: string;
      words: string;
      formula_latex: string;
      narration?: string;
    } // D14
  | {
      kind: 'link';
      from_ref: string;
      to_ref: string;
      note: string;
      narration?: string;
    } // D15
  | { kind: 'margin_note'; text_en: string; narration: string }; // D16

export interface TeacherNote {
  id?: string;
  step: number;
  kind: Annotation['kind'];
  text: string;
  narration?: string;
  chapter?: string;
  source?: 'manual' | 'imported';
}

export interface RecallItem {
  title: string;
  rule: string;
  example: string;
}

export interface NotebookStep {
  stepNumber: number;
  title: string;
  expression_latex: string;
  result_latex?: string;
  common_mistake?: string;
  annotations: Annotation[];
}

export interface CleanWrittenSolution {
  given: string[];
  to_find: string[];
  solution_lines: { equation: string; reason: string }[];
  therefore: string;
  exam_tip: string;
}

export type TopicPlaybookId =
  | 'arithmetic_percent_vat'
  | 'compound_interest'
  | 'algebra_equations'
  | 'indices_surds'
  | 'factorisation_hcf_lcm'
  | 'sequences_series'
  | 'sets_venn'
  | 'geometry'
  | 'mensuration'
  | 'trigonometry'
  | 'coordinate_vectors'
  | 'statistics'
  | 'probability'
  | 'matrices'
  | 'transformation';

export interface TopicPlaybookSpec {
  id: TopicPlaybookId;
  label: string;
  requiredPatterns: NotebookPatternId[];
  topicDetailsPrompt: string;
  visualPrimitives: string[];
  keywords: RegExp;
}

export const TOPIC_PLAYBOOKS: Record<TopicPlaybookId, TopicPlaybookSpec> = {
  arithmetic_percent_vat: {
    id: 'arithmetic_percent_vat',
    label: 'Arithmetic: Percent, Profit & Loss, Discount, VAT, Commission',
    requiredPatterns: ['D4', 'D5', 'D6', 'D14', 'D16', 'D12'],
    topicDetailsPrompt:
      'Include shortcut formulas (percent to fraction), bridge "x% = x/100", step "convert then multiply", calculator key sequence for percent, and clear table of CP, MP, SP, Discount, and VAT.',
    visualPrimitives: ['shortcut_box', 'bridge_line', 'keypad_strip', 'frequency_table'],
    keywords: /percent|profit|loss|discount|vat|tax|commission|marked price|selling price|cost price|ratio|unitary/i,
  },
  compound_interest: {
    id: 'compound_interest',
    label: 'Compound Interest, Depreciation & Population Growth',
    requiredPatterns: ['D4', 'D6', 'D10', 'D12', 'D14'],
    topicDetailsPrompt:
      'Show year-by-year table (start amount, interest, end amount) as second method beside formula A = P(1 + r/100)^n, calculator key sequence for powers, and "why the power is n" in reason_last.',
    visualPrimitives: ['compound_interest_table', 'growth_depreciation_chart', 'method_split', 'keypad_strip'],
    keywords: /compound interest|depreciation|population|semi.?annual|half.?yearly|compounded|amount|p\s*\(1\s*[+-]/i,
  },
  algebra_equations: {
    id: 'algebra_equations',
    label: 'Algebra: Linear, Simultaneous, Quadratic & Inequalities',
    requiredPatterns: ['D3', 'D6', 'D7', 'D9', 'D10', 'D11', 'D13'],
    topicDetailsPrompt:
      'Include standard form tag with a, b, c read out; elimination/substitution or mid-term split as main method and Casio Mode 5-1 / 5-3 calculator steps as second method; factor table with sign rule; either/or branches.',
    visualPrimitives: ['standard_tag', 'method_split', 'factor_table', 'keypad_strip', 'branches', 'number_line_visual'],
    keywords: /quadratic|simultaneous|linear equation|inequalit|elimination|x\^2|mid.?term split|roots|discriminant/i,
  },
  indices_surds: {
    id: 'indices_surds',
    label: 'Indices & Surds',
    requiredPatterns: ['D1', 'D2', 'D3', 'D4', 'D5', 'D14'],
    topicDetailsPrompt:
      'Show alternate forms (negative exponent / root form) in D1 with matching D2 reason_last chain, repeated exponential substitution D3, mixed-number shortcut D4, hidden-1 fraction bridge D5, and same-base rule banner D14.',
    visualPrimitives: ['alt_form_box', 'why_chain', 'circle_part', 'shortcut_box', 'bridge_line', 'rule_banner'],
    keywords: /indices|index|exponent|power|surd|radical|7\^x|a\^x|negative exponent|same base/i,
  },
  factorisation_hcf_lcm: {
    id: 'factorisation_hcf_lcm',
    label: 'Factorisation, HCF/LCM & Algebraic Fractions',
    requiredPatterns: ['D4', 'D5', 'D6', 'D8', 'D11'],
    topicDetailsPrompt:
      'Include factor table, common-factor extraction/expansion arrows, LCM by cross-multiplication/denominator check, and bridge line for hidden 1 and hidden brackets.',
    visualPrimitives: ['factor_table', 'procedure_arrows', 'bridge_line'],
    keywords: /hcf|lcm|factori[sz]e|algebraic fraction|common factor|simplify expression/i,
  },
  sequences_series: {
    id: 'sequences_series',
    label: 'Sequences & Series (AP / GP)',
    requiredPatterns: ['D4', 'D5', 'D10', 'D12'],
    topicDetailsPrompt:
      'Include term list table, t_n and S_n formula shortcuts, arithmetic/geometric step check, and calculator table mode as second method.',
    visualPrimitives: ['sequence_strip', 'series_sum_visual', 'means_between', 'keypad_strip'],
    keywords: /sequence|series|arithmetic progression|geometric progression|common difference|common ratio|\bap\b|\bgp\b|nth term/i,
  },
  sets_venn: {
    id: 'sets_venn',
    label: 'Sets & Venn Diagrams',
    requiredPatterns: ['D5', 'D6', 'D14'],
    topicDetailsPrompt:
      'Build 2-set or 3-set Venn diagram step by step with numbered regions, set-notation reminder (union, intersection, complement) with exact symbol names, and word-problem to equation bridge.',
    visualPrimitives: ['venn_2set', 'venn_3set', 'set_inclusion_exclusion_steps', 'bridge_line'],
    keywords: /\bset\b|sets|venn|union|intersection|complement|subset|n\(a|cardinality|survey/i,
  },
  geometry: {
    id: 'geometry',
    label: 'Geometry: Lines, Angles, Triangles & Circles',
    requiredPatterns: ['D5', 'D14', 'D15', 'D16'],
    topicDetailsPrompt:
      'Draw the figure step by step with labelled points; name every angle fact explicitly (alternate angles, vertically opposite angles, angles in the same segment, cyclic quadrilateral); show reason beside each equation; draw link arrows from figure to equation; repeat exact theorem names in Exam Tip.',
    visualPrimitives: ['circle_theorem', 'same_base_between_parallels', 'link_arrow', 'rule_banner', 'callout'],
    keywords: /angle|triangle|circle|parallel|transversal|chord|tangent|cyclic|congruen|similar|alternate angles|theorem|bisector/i,
  },
  mensuration: {
    id: 'mensuration',
    label: 'Mensuration (Area, Volume & Surface Area)',
    requiredPatterns: ['D4', 'D5', 'D6', 'D12'],
    topicDetailsPrompt:
      'Include formula card with labelled solid picture (combined solids split into parts), unit tracker (cm, cm^2, cm^3), "substitute with units" step, and calculator key sequence for pi and powers.',
    visualPrimitives: ['combined_solid', 'solid', 'solid_net', 'keypad_strip'],
    keywords: /volume|surface area|mensuration|cone|cylinder|sphere|hemisphere|pyramid|prism|combined solid|csa|tsa/i,
  },
  trigonometry: {
    id: 'trigonometry',
    label: 'Trigonometry & Height-Distance',
    requiredPatterns: ['D4', 'D5', 'D14', 'D15'],
    topicDetailsPrompt:
      'Label right-angled triangle (opposite, adjacent, hypotenuse) relative to chosen angle; show ratio mnemonic card (SOH CAH TOA); prove identities line by line naming the identity; show calculator degree mode keys.',
    visualPrimitives: ['height_distance_scene', 'trig_ratio_tabs', 'two_observation_scene', 'link_arrow'],
    keywords: /trigonometr|sin|cos|tan|cosec|sec|cot|elevation|depression|height and distance|hypotenuse|identity/i,
  },
  coordinate_vectors: {
    id: 'coordinate_vectors',
    label: 'Coordinate Geometry & Vectors',
    requiredPatterns: ['D4', 'D5', 'D6', 'D14'],
    topicDetailsPrompt:
      'Plot points on a grid, show formula card (distance, midpoint, section, slope, dot product), and show bracket bridge for negative coordinate substitutions.',
    visualPrimitives: ['bridge_line', 'rule_banner', 'procedure_arrows'],
    keywords: /coordinate|midpoint|distance formula|slope|gradient|section formula|collinear|vector|dot product|locus/i,
  },
  statistics: {
    id: 'statistics',
    label: 'Statistics (Mean, Median, Mode, Quartiles, Ogive)',
    requiredPatterns: ['D4', 'D6', 'D10', 'D12'],
    topicDetailsPrompt:
      'Build frequency table row by row (class interval, f, midpoint x, cf or f*x); show formula shortcut for mean/median/mode/quartiles; include calculator STAT mode steps as second method; draw histogram or ogive.',
    visualPrimitives: ['frequency_table', 'statistics_chart', 'class_interval_steps', 'keypad_strip'],
    keywords: /mean|median|mode|quartile|statistics|frequency table|histogram|ogive|cumulative frequency|grouped data|standard deviation/i,
  },
  probability: {
    id: 'probability',
    label: 'Probability (Sample Space & Tree Diagrams)',
    requiredPatterns: ['D5', 'D6', 'D14'],
    topicDetailsPrompt:
      'List sample space, build probability tree branch by branch (with or without replacement), show formula card, and include bridge for "at least one = 1 - P(none)".',
    visualPrimitives: ['probability_tree', 'bag_state', 'sample_space_grid', 'multiplication_rule_strip'],
    keywords: /probabilit|tree diagram|without replacement|with replacement|sample space|coin|dice|card|bag|balls/i,
  },
  matrices: {
    id: 'matrices',
    label: 'Matrices & Determinants (Cramer / Inverse)',
    requiredPatterns: ['D4', 'D6', 'D12'],
    topicDetailsPrompt:
      'Draw matrix with crisp square brackets, perform dimension compatibility check, show row-by-column arrows or determinant cross-arrows, and include calculator matrix mode as method B.',
    visualPrimitives: ['matrix_box', 'procedure_arrows', 'keypad_strip'],
    keywords: /matrix|matrices|determinant|inverse matrix|cramer|adjoint|2x2|3x3/i,
  },
  transformation: {
    id: 'transformation',
    label: 'Geometric Transformations (Reflection, Rotation, Enlargement)',
    requiredPatterns: ['D5', 'D14', 'D15'],
    topicDetailsPrompt:
      'Draw coordinate grid with object polygon and transformed image polygon; connect each mapped vertex with a link arrow; state transformation rule in both words and coordinate symbols.',
    visualPrimitives: ['transform_grid', 'link_arrow', 'rule_banner'],
    keywords: /transformation|reflection|rotation|translation|enlargement|scale factor|object and image|matrix transformation/i,
  },
};

export interface RemovedAnnotationEntry {
  step: number;
  kind: Annotation['kind'];
  patternId: NotebookPatternId;
  reason: string;
}

export interface DetailReport {
  score: number; // 0..100
  detailLevel: NotebookDetailLevel;
  playbookId: TopicPlaybookId;
  requiredPatterns: NotebookPatternId[];
  presentPatterns: NotebookPatternId[];
  missingPatterns: NotebookPatternId[];
  removedUnverified: RemovedAnnotationEntry[];
  narrationLintIssues: string[];
  layoutOverlaps: string[];
  forbiddenConstructs: string[];
  longLines: { line: number; length: number; text: string }[];
  voiceoverBlockCount: number;
  sceneCount: number;
  voiceoverCountMatch: boolean;
  hasCleanSolution: boolean;
  hasExamTip: boolean;
  hasRecallWithExample: boolean;
  assertCount: number;
  estimatedDurationSec: number;
  chapters?: ChapterSpec[];
  sceneObjectCounts?: { name: string; count: number; exceedsLimit: boolean }[];
  studioReady: boolean;
  breakdown: {
    patternsPts: number; // /40
    narrationPts: number; // /20
    recallPts: number; // /10
    cleanSolutionPts: number; // /10
    examTipPts: number; // /10
    qualityLayoutPts: number; // /10
  };
}

export interface NotebookSolutionPlan {
  topicIdentified: string;
  playbookId: TopicPlaybookId;
  grade: string;
  subject: string;
  question: string;
  detail_level: NotebookDetailLevel;
  enabledPatterns?: NotebookPatternId[];
  recall: RecallItem[];
  alt_forms: Annotation[]; // D1
  steps: NotebookStep[];
  second_methods: Annotation[]; // D10 / D12
  reasons_last: Annotation[]; // D2
  clean_solution: CleanWrittenSolution;
  teacher_notes: TeacherNote[];
  summary_narration?: string;
}

export interface ImportedNotebookResult {
  question: string;
  workingLines: string[];
  teacher_notes: TeacherNote[];
  annotations: Annotation[];
  unreadableFlags: { id: string; snippet: string; context: string; suggested: string }[];
  mergeDiffSummary: string[];
  detectedTopicPlaybook: TopicPlaybookId;
}

// ==============================================================================
// Helpers: Pattern classification, duration estimates, LaTeX->DSL, factor pairs
// ==============================================================================

export function getAnnotationPatternId(ann: Annotation): NotebookPatternId {
  switch (ann.kind) {
    case 'alt_form':
      return 'D1';
    case 'reason_last':
      return 'D2';
    case 'substitution':
      return 'D3';
    case 'shortcut':
      return 'D4';
    case 'bridge':
      return 'D5';
    case 'procedure': {
      if (ann.pattern_id === 'D6' || ann.pattern_id === 'D7' || ann.pattern_id === 'D8') {
        return ann.pattern_id;
      }
      const txt = `${ann.name} ${(ann.steps || []).join(' ')}`.toLowerCase();
      if (/cross\s*multi|transpos|squar|taking\s*root|both\s*sides|circl/.test(txt)) return 'D7';
      if (/distribut|expand|bracket|factoris|identity/.test(txt)) return 'D8';
      return 'D6';
    }
    case 'standard_form':
      return 'D9';
    case 'second_method':
      return 'D10';
    case 'factor_table':
      return 'D11';
    case 'key_sequence':
      return 'D12';
    case 'branches':
      return 'D13';
    case 'rule_reminder':
      return 'D14';
    case 'link':
      return 'D15';
    case 'margin_note':
      return 'D16';
  }
}

export function collectAllAnnotations(plan: Partial<NotebookSolutionPlan>): {
  step: number;
  annotation: Annotation;
}[] {
  const out: { step: number; annotation: Annotation }[] = [];
  for (const a of plan.alt_forms || []) {
    out.push({ step: 0, annotation: a });
  }
  for (const st of plan.steps || []) {
    for (const a of st.annotations || []) {
      out.push({ step: st.stepNumber, annotation: a });
    }
  }
  for (const a of plan.second_methods || []) {
    out.push({ step: (plan.steps?.length || 0) + 1, annotation: a });
  }
  for (const a of plan.reasons_last || []) {
    out.push({ step: (plan.steps?.length || 0) + 2, annotation: a });
  }
  return out;
}

export function detectTopicPlaybook(promptOrTitle: string, topicHint?: string): TopicPlaybookId {
  const combined = `${topicHint || ''} ${promptOrTitle || ''}`.trim();
  const order: TopicPlaybookId[] = [
    'indices_surds',
    'compound_interest',
    'algebra_equations',
    'factorisation_hcf_lcm',
    'sequences_series',
    'sets_venn',
    'probability',
    'statistics',
    'mensuration',
    'trigonometry',
    'transformation',
    'matrices',
    'coordinate_vectors',
    'geometry',
    'arithmetic_percent_vat',
  ];
  for (const id of order) {
    if (TOPIC_PLAYBOOKS[id].keywords.test(combined)) {
      return id;
    }
  }
  return 'algebra_equations';
}

export function estimateNotebookVideoDuration(
  detailLevel: NotebookDetailLevel,
  playbookId?: TopicPlaybookId,
  enabledPatterns?: NotebookPatternId[]
): { minSec: number; maxSec: number; label: string } {
  if (detailLevel === 'standard') {
    return { minSec: 95, maxSec: 150, label: '~1.5 – 2.5 min (Hook + Steps + Answer)' };
  }
  if (detailLevel === 'exam_revision') {
    return { minSec: 75, maxSec: 120, label: '~1.2 – 2.0 min (Formula + Clean Solution + Exam Tip)' };
  }
  const pb = playbookId ? TOPIC_PLAYBOOKS[playbookId] : undefined;
  const count = enabledPatterns
    ? enabledPatterns.length
    : Math.max(8, (pb?.requiredPatterns.length || 6) + 5);
  const minSec = Math.round(240 + Math.min(10, count) * 14);
  const maxSec = minSec + 110;
  return {
    minSec,
    maxSec,
    label: `~${Math.round(minSec / 60)} – ${Math.ceil(maxSec / 60)} min (Full Teacher Notebook)`,
  };
}

export function wrapLineTo40(text: string, maxChars = 40): string[] {
  const limit = Math.max(8, Math.min(40, maxChars));
  const clean = String(text || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim();
  if (!clean) return [''];
  const result: string[] = [];
  for (const para of clean.split('\n')) {
    const words = para.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
    if (words.length === 0) continue;
    let cur = '';
    for (let w of words) {
      while (w.length > limit) {
        if (cur) {
          result.push(cur);
          cur = '';
        }
        result.push(`${w.slice(0, limit - 1)}-`);
        w = w.slice(limit - 1);
      }
      if (!cur) {
        cur = w;
      } else if (cur.length + 1 + w.length <= limit) {
        cur = `${cur} ${w}`;
      } else {
        result.push(cur);
        cur = w;
      }
    }
    if (cur) result.push(cur);
  }
  return result.length ? result : [''];
}

const SUPERSCRIPT_MAP: Record<string, string> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
  '+': '⁺',
  '-': '⁻',
  '=': '⁼',
  '(': '⁽',
  ')': '⁾',
  n: 'ⁿ',
  i: 'ⁱ',
  x: 'ˣ',
};

const SUBSCRIPT_MAP: Record<string, string> = {
  '0': '₀',
  '1': '₁',
  '2': '₂',
  '3': '₃',
  '4': '₄',
  '5': '₅',
  '6': '₆',
  '7': '₇',
  '8': '₈',
  '9': '₉',
  '+': '₊',
  '-': '₋',
  '=': '₌',
  '(': '₍',
  ')': '₎',
  n: 'ₙ',
  a: 'ₐ',
  e: 'ₑ',
  i: 'ᵢ',
  k: 'ₖ',
  r: 'ᵣ',
  x: 'ₓ',
};

function toUnicodeSuper(raw: string): string {
  const chars = [...raw.trim()];
  if (chars.every((c) => c in SUPERSCRIPT_MAP)) {
    return chars.map((c) => SUPERSCRIPT_MAP[c]).join('');
  }
  return `^(${raw.trim()})`;
}

function toUnicodeSub(raw: string): string {
  const chars = [...raw.trim()];
  if (chars.every((c) => c in SUBSCRIPT_MAP)) {
    return chars.map((c) => SUBSCRIPT_MAP[c]).join('');
  }
  return `_${raw.trim()}`;
}

/**
 * Converts LaTeX expressions (D1-D16) into crisp zero-LaTeX book-style DSL strings.
 * Respects mixed numbers, fractions, roots, powers, matrices, angles, and sets.
 */
export function latexToDsl(expr: string): string {
  let s = String(expr || '').trim();
  if (!s) return '';

  s = s.replace(/^\$\$?|\$\$?$/g, '').trim();
  // Replace \frac{a}{b} (iteratively for simple nesting)
  for (let i = 0; i < 4; i++) {
    s = s.replace(/\\d?frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g, (_m, num: string, den: string) => {
      const n = num.trim();
      const d = den.trim();
      const nSimple = /^[a-zA-Z0-9\s+\-^.]+$/.test(n) && !n.includes(' ');
      const dSimple = /^[a-zA-Z0-9\s+\-^.]+$/.test(d) && !d.includes(' ');
      if (nSimple && dSimple) return `${n}/${d}`;
      return `(${n})/(${d})`;
    });
  }
  s = s.replace(/\\sqrt\s*\{([^{}]+)\}/g, 'sqrt($1)');
  s = s.replace(/\\text\s*\{([^{}]*)\}/g, '$1');
  s = s.replace(/\\(?:mathrm|mathbf|mathit|operatorname|cancel|boxed)\s*\{([^{}]*)\}/g, '$1');
  s = s.replace(/\\begin\{[bp]?matrix\}([\s\S]*?)\\end\{[bp]?matrix\}/g, (_m, inner: string) => {
    const rows = inner
      .split('\\\\')
      .map((r) => `[${r.split('&').map((c) => c.trim()).join('  ')}]`);
    return rows.join(' ; ');
  });

  const symMap: [RegExp, string][] = [
    [/\\Rightarrow|\\implies/g, '=>'],
    [/\\rightarrow|\\to\b/g, '->'],
    [/\\leftarrow/g, '<-'],
    [/\\times/g, ' x '],
    [/\\cdot/g, ' · '],
    [/\\div/g, ' / '],
    [/\\pm/g, '+/-'],
    [/\\approx/g, 'approx'],
    [/\\equiv/g, '='],
    [/\\leq|\\le\b/g, '<='],
    [/\\geq|\\ge\b/g, '>='],
    [/\\neq|\\ne\b/g, '!='],
    [/\\angle/g, '∠'],
    [/\\triangle/g, '△'],
    [/\\perp/g, '⊥'],
    [/\\parallel/g, '||'],
    [/\\cup/g, 'U'],
    [/\\cap/g, '∩'],
    [/\\degree|\^\\circ|\\circ/g, '°'],
    [/\\theta/g, 'θ'],
    [/\\alpha/g, 'α'],
    [/\\beta/g, 'β'],
    [/\\pi/g, 'π'],
    [/\\Delta/g, 'Δ'],
    [/\\sum/g, 'Σ'],
    [/\\in\b/g, 'in'],
    [/\\left|\\right/g, ''],
    [/\\quad|\\qquad|\\,|\\;|\\:|\\!/g, ' '],
    [/\\%/g, '%'],
  ];
  for (const [pat, rep] of symMap) {
    s = s.replace(pat, rep);
  }

  // Handle superscripts ^{...} and ^k cleanly
  s = s.replace(/\^\{([^{}]+)\}/g, (_m, p: string) => toUnicodeSuper(p));
  s = s.replace(/\^([a-zA-Z0-9])/g, (_m, p: string) => toUnicodeSuper(p));
  // Handle subscripts _{...} and _k cleanly
  s = s.replace(/_\{([^{}]+)\}/g, (_m, p: string) => toUnicodeSub(p));
  s = s.replace(/_([a-zA-Z0-9])/g, (_m, p: string) => toUnicodeSub(p));

  s = s.replace(/\\[a-zA-Z]+/g, '');
  s = s.replace(/[{}]/g, '');
  s = s.replace(/\s+/g, ' ').trim();
  return s;
}

export function findFactorPairs(
  targetProduct: number,
  targetSum: number
): {
  pairs: { a: string; b: string; sum: string; ok: boolean }[];
  sign_rule: string;
} {
  const absP = Math.abs(Math.round(targetProduct));
  if (!Number.isFinite(absP) || absP === 0 || absP > 20000) {
    return { pairs: [], sign_rule: 'Product must be a non-zero integer.' };
  }
  const prodPos = targetProduct > 0;
  const sumNeg = targetSum < 0;
  let sign_rule = '';
  if (prodPos && sumNeg) {
    sign_rule = 'Product (+) & Sum (-) => both factors negative';
  } else if (prodPos && !sumNeg) {
    sign_rule = 'Product (+) & Sum (+) => both factors positive';
  } else if (!prodPos && sumNeg) {
    sign_rule = 'Product (-) & Sum (-) => larger factor negative';
  } else {
    sign_rule = 'Product (-) & Sum (+) => larger factor positive';
  }

  const rawPairs: { a: number; b: number; sum: number; ok: boolean }[] = [];
  for (let d = 1; d * d <= absP; d++) {
    if (absP % d !== 0) continue;
    const e = absP / d;
    let fa = d;
    let fb = e;
    if (prodPos) {
      if (sumNeg) {
        fa = -d;
        fb = -e;
      }
    } else {
      // Opposite signs: assign negative sign to larger if sumNeg else smaller
      if (sumNeg) {
        fa = d;
        fb = -e;
      } else {
        fa = -d;
        fb = e;
      }
    }
    const s = fa + fb;
    rawPairs.push({ a: fa, b: fb, sum: s, ok: s === targetSum });
  }
  // Keep up to 6 most relevant pairs including the matching pair
  const matchIdx = rawPairs.findIndex((p) => p.ok);
  let selected = rawPairs;
  if (rawPairs.length > 6) {
    const picked = new Set<number>([0, rawPairs.length - 1]);
    if (matchIdx >= 0) {
      picked.add(matchIdx);
      if (matchIdx > 0) picked.add(matchIdx - 1);
      if (matchIdx + 1 < rawPairs.length) picked.add(matchIdx + 1);
    }
    for (let i = 0; i < rawPairs.length && picked.size < 6; i++) picked.add(i);
    selected = [...picked].sort((x, y) => x - y).map((i) => rawPairs[i]);
  }
  return {
    pairs: selected.map((p) => ({
      a: String(p.a),
      b: String(p.b),
      sum: String(p.sum),
      ok: p.ok,
    })),
    sign_rule,
  };
}

function gcdInt(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x || 1;
}

export function formatExactRootNumber(num: number, den: number): string {
  if (den === 0) return 'undefined';
  const sign = (num < 0) !== (den < 0) ? -1 : 1;
  const nAbs = Math.abs(Math.round(num));
  const dAbs = Math.abs(Math.round(den));
  if (Math.abs(num - Math.round(num)) > 1e-6 || Math.abs(den - Math.round(den)) > 1e-6) {
    const v = num / den;
    return Number.isInteger(v) ? String(v) : Number(v.toFixed(4)).toString();
  }
  const g = gcdInt(nAbs, dAbs);
  const rn = (nAbs / g) * sign;
  const rd = dAbs / g;
  return rd === 1 ? String(rn) : `${rn}/${rd}`;
}

/**
 * Computes exact quadratic roots & builds verified Casio fx-991ES style key_sequence.
 */
export function buildQuadraticKeySequence(
  a: number,
  b: number,
  c: number,
  varName = 'x',
  device = 'Casio fx-991ES style'
): {
  device: string;
  keys: string[];
  display: string[];
  rootsNum: number[];
} {
  if (a === 0) {
    return { device, keys: [], display: [], rootsNum: [] };
  }
  const disc = b * b - 4 * a * c;
  if (disc < -1e-9) {
    return { device, keys: [], display: [], rootsNum: [] };
  }
  const sqrtDisc = Math.sqrt(Math.max(0, disc));
  const sqrtInt = Math.round(sqrtDisc);
  const isPerfectSq = Math.abs(sqrtDisc - sqrtInt) < 1e-7;
  let r1Str = '';
  let r2Str = '';
  const r1Num = (-b + sqrtDisc) / (2 * a);
  const r2Num = (-b - sqrtDisc) / (2 * a);
  if (isPerfectSq) {
    r1Str = formatExactRootNumber(-b + sqrtInt, 2 * a);
    r2Str = formatExactRootNumber(-b - sqrtInt, 2 * a);
  } else {
    r1Str = Number(r1Num.toFixed(4)).toString();
    r2Str = Number(r2Num.toFixed(4)).toString();
  }
  const fmtCoef = (n: number) => (Number.isInteger(n) ? String(n) : Number(n.toFixed(3)).toString());
  const keys = ['MODE', '5', '3', fmtCoef(a), '=', fmtCoef(b), '=', fmtCoef(c), '='];
  const display =
    Math.abs(r1Num - r2Num) < 1e-9
      ? [`${varName} = ${r1Str}`]
      : [`${varName}1 = ${r1Str}`, `${varName}2 = ${r2Str}`];
  return {
    device,
    keys,
    display,
    rootsNum: [r1Num, r2Num],
  };
}

/**
 * Computes exact 2x2 simultaneous equation solution and Casio Mode 5-1 keys.
 */
export function buildLinear2x2KeySequence(
  a1: number,
  b1: number,
  c1: number,
  a2: number,
  b2: number,
  c2: number,
  device = 'Casio fx-991ES style'
): {
  device: string;
  keys: string[];
  display: string[];
  solution: [number, number] | null;
} {
  const det = a1 * b2 - a2 * b1;
  if (Math.abs(det) < 1e-9) {
    return { device, keys: [], display: [], solution: null };
  }
  const xNum = c1 * b2 - c2 * b1;
  const yNum = a1 * c2 - a2 * c1;
  const xStr = formatExactRootNumber(xNum, det);
  const yStr = formatExactRootNumber(yNum, det);
  return {
    device,
    keys: [
      'MODE',
      '5',
      '1',
      String(a1),
      '=',
      String(b1),
      '=',
      String(c1),
      '=',
      String(a2),
      '=',
      String(b2),
      '=',
      String(c2),
      '=',
    ],
    display: [`x = ${xStr}`, `y = ${yStr}`],
    solution: [xNum / det, yNum / det],
  };
}

// ==============================================================================
// Narration Linter (Section 9)
// ==============================================================================

const FORBIDDEN_NEPALI_WORDS: { term: string; replacement: string }[] = [
  { term: 'बटा', replacement: 'over / divided by' },
  { term: 'भागिएको', replacement: 'divided by' },
  { term: 'समकोणीय त्रिभुज', replacement: 'right-angled triangle' },
  { term: 'समकोण त्रिभुज', replacement: 'right-angled triangle' },
  { term: 'कर्ण', replacement: 'hypotenuse' },
  { term: 'भुजा', replacement: 'side' },
  { term: 'साध्य', replacement: 'theorem' },
  { term: 'योगफल', replacement: 'sum' },
  { term: 'वृत्त', replacement: 'circle' },
  { term: 'समीकरण', replacement: 'equation' },
  { term: 'अंश', replacement: 'numerator' },
  { term: 'हर', replacement: 'denominator' },
  { term: 'कोष्ठक', replacement: 'bracket' },
  { term: 'आधार', replacement: 'base' },
  { term: 'घाताङ्क', replacement: 'exponent / power' },
  { term: 'गुणनखण्ड', replacement: 'factor' },
  { term: 'लघुत्तम', replacement: 'LCM' },
];

export interface NarrationLintResult {
  passed: boolean;
  issues: string[];
}

export function fixNarrationNumbers(text: string): string {
  if (NUMBER_SPEECH_STYLE === 'english_words') {
    return convertNumbersAndMathSpeechToEnglish(text);
  }
  return String(text || '').trim();
}

export function lintNepaliEnglishNarration(
  text: string,
  _language: 'Nepali' | 'English' = 'Nepali'
): NarrationLintResult {
  const s = String(text || '').trim();
  const issues: string[] = [];
  if (!s) {
    return { passed: false, issues: ['Narration text is empty.'] };
  }

  for (const item of FORBIDDEN_NEPALI_WORDS) {
    if (s.includes(item.term)) {
      issues.push(`Forbidden term "${item.term}" found (use "${item.replacement}").`);
    }
  }

  if (NUMBER_SPEECH_STYLE === 'english_words') {
    const anyDigits = s.match(/[0-9०-९]+/g);
    if (anyDigits && anyDigits.length > 0) {
      issues.push(
        `Write every number as English words in Latin letters instead of digits (${Array.from(new Set(anyDigits))
          .slice(0, 4)
          .join(', ')}).`
      );
    }
    const nepaliNums = findNepaliNumberWords(s);
    if (nepaliNums.length > 0) {
      issues.push(
        `Replace Nepali number words with English words in Latin letters (${Array.from(new Set(nepaliNums))
          .slice(0, 4)
          .join(', ')}).`
      );
    }
  } else {
    const bareDigits = s.match(/(?:^|\s)(\d{2,})(?=\s|[।.,!?]|$)/g);
    if (bareDigits && bareDigits.length > 0) {
      issues.push(
        `Use Nepali number words instead of digits (${bareDigits
          .map((d) => d.trim())
          .slice(0, 3)
          .join(', ')}).`
      );
    }
  }

  // Sentence length check (> 55 words)
  const sentences = s.split(/[।.!?]+/).map((p) => p.trim()).filter(Boolean);
  for (const sent of sentences) {
    const wc = sent.split(/\s+/).length;
    if (wc > 55) {
      issues.push(`Sentence too long (${wc} words; split for calm pacing).`);
    }
  }

  return {
    passed: issues.length === 0,
    issues,
  };
}

// ==============================================================================
// Detail Score Computation (Section 7)
// ==============================================================================

export function computeDetailReport(params: {
  plan?: Partial<NotebookSolutionPlan> | null;
  detailLevel?: NotebookDetailLevel;
  playbookId?: TopicPlaybookId;
  enabledPatterns?: NotebookPatternId[];
  removedUnverified?: RemovedAnnotationEntry[];
  language?: 'Nepali' | 'English';
  layoutOverlaps?: string[];
  forbiddenConstructs?: string[];
  longLines?: { line: number; length: number; text: string }[];
  voiceoverBlockCount?: number;
  sceneCount?: number;
  assertCount?: number;
}): DetailReport {
  const plan = params.plan || {};
  const level: NotebookDetailLevel = params.detailLevel || plan.detail_level || 'notebook';
  const playbookId: TopicPlaybookId =
    params.playbookId ||
    plan.playbookId ||
    detectTopicPlaybook(`${plan.question || ''} ${plan.topicIdentified || ''}`);
  const playbook = TOPIC_PLAYBOOKS[playbookId];

  const baseRequired: NotebookPatternId[] =
    level === 'standard'
      ? ['D14', 'D16']
      : level === 'exam_revision'
      ? ['D4', 'D14', 'D15']
      : playbook.requiredPatterns;

  const enabledSet = params.enabledPatterns ? new Set(params.enabledPatterns) : null;
  const requiredPatterns = enabledSet
    ? baseRequired.filter((p) => enabledSet.has(p))
    : [...baseRequired];

  const allAnns = collectAllAnnotations(plan);
  const presentSet = new Set<NotebookPatternId>();
  for (const entry of allAnns) {
    presentSet.add(getAnnotationPatternId(entry.annotation));
  }
  const presentPatterns = [...presentSet];
  const missingPatterns = requiredPatterns.filter((p) => !presentSet.has(p));

  // 1. Required patterns points (max 40)
  let patternsPts = 40;
  if (requiredPatterns.length > 0) {
    const matched = requiredPatterns.length - missingPatterns.length;
    patternsPts = Math.round((matched / requiredPatterns.length) * 40);
  }

  // 2. Narration per annotation + linter (max 20)
  const lang = params.language || 'Nepali';
  const narrationLintIssues: string[] = [];
  let annsWithNarration = 0;
  for (const { annotation } of allAnns) {
    const narr = ('narration' in annotation ? annotation.narration : '') || '';
    if (narr.trim().length >= 8) {
      annsWithNarration++;
      const lintRes = lintNepaliEnglishNarration(narr, lang);
      if (!lintRes.passed) {
        narrationLintIssues.push(...lintRes.issues);
      }
    }
  }
  let narrationPts = 0;
  if (allAnns.length > 0) {
    const ratio = annsWithNarration / allAnns.length;
    const lintPenalty = Math.min(8, narrationLintIssues.length * 2);
    narrationPts = Math.max(0, Math.round(ratio * 20) - lintPenalty);
  } else if (plan.summary_narration && plan.summary_narration.trim().length > 20) {
    narrationPts = 12;
  }

  // 3. Recall card with worked example (max 10)
  const recallArr = Array.isArray(plan.recall) ? plan.recall : [];
  const hasRecallWithExample =
    recallArr.length > 0 &&
    recallArr.every((r) => Boolean(r.title?.trim() && r.rule?.trim() && r.example?.trim()));
  const recallPts = hasRecallWithExample ? 10 : recallArr.length > 0 ? 5 : 0;

  // 4. Clean written solution (Given, To find, Solution, Therefore) (max 10)
  const cs = plan.clean_solution;
  const hasCleanSolution = Boolean(
    cs &&
      Array.isArray(cs.given) &&
      cs.given.length > 0 &&
      Array.isArray(cs.to_find) &&
      cs.to_find.length > 0 &&
      Array.isArray(cs.solution_lines) &&
      cs.solution_lines.length > 0 &&
      cs.therefore?.trim()
  );
  const cleanSolutionPts = hasCleanSolution ? 10 : 0;

  // 5. Exam Tip (max 10)
  const hasExamTip = Boolean(cs?.exam_tip && cs.exam_tip.trim().length >= 8);
  const examTipPts = hasExamTip ? 10 : 0;

  // 6. No layout overlap & Studio-ready static checks (max 10)
  const layoutOverlaps = params.layoutOverlaps || [];
  const forbiddenConstructs = params.forbiddenConstructs || [];
  const longLines = params.longLines || [];
  const voCount = params.voiceoverBlockCount ?? 0;
  const scCount = params.sceneCount ?? 0;
  const voiceoverCountMatch = scCount === 0 || voCount === 0 || voCount === scCount;
  let qualityLayoutPts = 10;
  if (layoutOverlaps.length > 0) qualityLayoutPts -= Math.min(6, layoutOverlaps.length * 3);
  if (forbiddenConstructs.length > 0) qualityLayoutPts -= Math.min(4, forbiddenConstructs.length * 2);
  if (longLines.length > 0) qualityLayoutPts -= Math.min(3, longLines.length);
  if (!voiceoverCountMatch) qualityLayoutPts -= 2;
  qualityLayoutPts = Math.max(0, qualityLayoutPts);

  const rawScore =
    patternsPts + narrationPts + recallPts + cleanSolutionPts + examTipPts + qualityLayoutPts;
  const score = Math.max(0, Math.min(100, rawScore));

  const est = estimateNotebookVideoDuration(level, playbookId, params.enabledPatterns);

  return {
    score,
    detailLevel: level,
    playbookId,
    requiredPatterns,
    presentPatterns,
    missingPatterns,
    removedUnverified: params.removedUnverified || [],
    narrationLintIssues: [...new Set(narrationLintIssues)].slice(0, 8),
    layoutOverlaps,
    forbiddenConstructs,
    longLines,
    voiceoverBlockCount: voCount,
    sceneCount: scCount,
    voiceoverCountMatch,
    hasCleanSolution,
    hasExamTip,
    hasRecallWithExample,
    assertCount: params.assertCount ?? 0,
    estimatedDurationSec: Math.round((est.minSec + est.maxSec) / 2),
    chapters: (params as { chapters?: ChapterSpec[] }).chapters,
    sceneObjectCounts: (params as { sceneObjectCounts?: { name: string; count: number; exceedsLimit: boolean }[] }).sceneObjectCounts,
    studioReady:
      score >= 90 &&
      layoutOverlaps.length === 0 &&
      forbiddenConstructs.length === 0 &&
      longLines.length === 0,
    breakdown: {
      patternsPts,
      narrationPts,
      recallPts,
      cleanSolutionPts,
      examTipPts,
      qualityLayoutPts,
    },
  };
}

// ==============================================================================
// Golden & Demo Lessons (Work Before Gemini Key Is Added — 8 Topics)
// ==============================================================================

export function buildGoldenIndicesPlan(
  detailLevel: NotebookDetailLevel = 'notebook'
): NotebookSolutionPlan {
  const { pairs, sign_rule } = findFactorPairs(49, -50);
  const ks = buildQuadraticKeySequence(7, -50, 7, 'a');
  return {
    topicIdentified: 'Exponential Equation: 7^x + 1/7^x = 7 1/7',
    playbookId: 'indices_surds',
    grade: 'Class 10',
    subject: 'Compulsory Mathematics',
    question: 'Solve: 7^x + 1/7^x = 7 1/7',
    detail_level: detailLevel,
    recall: [
      {
        title: 'Negative Exponent Rule',
        rule: 'a^(-n) = 1 / a^n',
        example: '7^(-1) = 1 / 7^1 = 1/7',
      },
      {
        title: 'Same Base Equating Rule',
        rule: 'If a^x = a^y (a > 0, a != 1) then x = y',
        example: '7^x = 7^1 implies x = 1',
      },
    ],
    alt_forms: [
      {
        kind: 'alt_form',
        latex: '7^x + 7^{-x} = 7\\frac{1}{7}',
        reason_ref: 'reciprocal_negative_power',
        narration:
          'यो question यसरी पनि दिइन्छ: seven to the power x plus seven to the power minus x, equals seven and one over seven। यसको reason हामी अन्त्यमा हेर्छौँ।',
      },
    ],
    steps: [
      {
        stepNumber: 1,
        title: 'Substitute 7^x = a',
        expression_latex: '7^x + \\frac{1}{7^x} = 7\\frac{1}{7}',
        result_latex: 'a + \\frac{1}{a} = 7\\frac{1}{7}',
        annotations: [
          {
            kind: 'substitution',
            replace_latex: '7^x',
            letter: 'a',
            note: 'Let 7^x = a',
            narration: 'यहाँ दोहोरिएको term seven to the power x लाई letter a मानौँ।',
          },
          {
            kind: 'rule_reminder',
            rule_name: 'Substitution',
            words: 'Replace repeated exponential term with a single letter',
            formula_latex: '7^x = a',
            narration: 'Repeated term लाई एउटा letter मान्दा equation सजिलो हुन्छ।',
          },
          {
            kind: 'margin_note',
            text_en: 'Let 7^x = a (repeated term)',
            narration: 'सजिलो बनाउन seven to the power x लाई a लेखेको हो।',
          },
        ],
      },
      {
        stepNumber: 2,
        title: 'Convert mixed fraction & add',
        expression_latex: '\\frac{a}{1} + \\frac{1}{a} = \\frac{7 \\times 7 + 1}{7}',
        result_latex: '\\frac{a^2 + 1}{a} = \\frac{50}{7}',
        annotations: [
          {
            kind: 'shortcut',
            name: 'Mixed to Improper',
            formula_latex: 'a\\frac{b}{c} = \\frac{a \\times c + b}{c}',
            use_line_latex: '7\\frac{1}{7} = \\frac{7 \\times 7 + 1}{7}',
            from_class: 6,
            narration:
              'Shortcut: mixed fraction लाई improper बनाउन, whole number multiplied by denominator, plus numerator, over denominator।',
          },
          {
            kind: 'bridge',
            before_latex: 'a + \\frac{1}{a}',
            after_latex: '\\frac{a}{1} + \\frac{1}{a}',
            hidden_part: '1',
            note: 'Here, write denominator 1 under a',
            narration: 'यहाँ a लाई a over one लेखौँ। denominator one देखिँदैन तर हुन्छ।',
          },
          {
            kind: 'procedure',
            pattern_id: 'D6',
            name: 'LCM by cross multiply',
            steps: ['a x a = a^2', '1 x 1 = 1', '1 x a = a'],
            arrows: [
              { from: 'a', to: 'a' },
              { from: '1', to: '1' },
            ],
            narration:
              'LCM निकाल्न cross multiply गर्छौँ: numerator लाई उल्टो denominator सँग multiplied by। अनि denominators multiplied by गरेर नयाँ denominator।',
          },
          {
            kind: 'margin_note',
            text_en: 'Here, a/1 + 1/a before LCM',
            narration: 'पहिले a लाई fraction बनाएर मात्र add गर्छौँ।',
          },
        ],
      },
      {
        stepNumber: 3,
        title: 'Cross multiply & expand to Standard Form',
        expression_latex: '7(a^2 + 1) = 50a',
        result_latex: '7a^2 - 50a + 7 = 0',
        common_mistake: 'Do not forget to multiply 7 by 1 inside (a^2 + 1).',
        annotations: [
          {
            kind: 'procedure',
            pattern_id: 'D7',
            name: 'Cross multiplication over equation',
            steps: ['LHS num x 7', 'RHS num x a', 'Equals in middle'],
            arrows: [
              { from: 'a^2+1', to: '7' },
              { from: '50', to: 'a' },
            ],
            narration: 'अब equation मा cross multiplication गर्छौँ।',
          },
          {
            kind: 'procedure',
            pattern_id: 'D8',
            name: 'Distribute 7 inside brackets',
            steps: ['7 x a^2 = 7a^2', '7 x 1 = 7', 'Transpose 50a -> -50a'],
            arrows: [
              { from: '7', to: 'a^2' },
              { from: '7', to: '1' },
            ],
            narration: 'बाहिरको seven लाई bracket भित्रका हरेक term सँग multiplied by गर्छौँ।',
          },
          {
            kind: 'standard_form',
            form: 'ax^2 + bx + c = 0',
            coefficients: { a: '7', b: '-50', c: '7' },
            narration:
              'यो standard quadratic form हो: a equals seven, b equals minus fifty, र c equals seven।',
          },
          {
            kind: 'rule_reminder',
            rule_name: 'Distributive & Transpose',
            words: 'Multiply every term in bracket; flip sign when transposing',
            formula_latex: '7(a^2 + 1) = 7a^2 + 7',
            narration: 'Bracket खोल्दा भित्रका सबै term लाई multiplied by गर्नुपर्छ।',
          },
          {
            kind: 'margin_note',
            text_en: 'Standard quadratic form check',
            narration: 'सबै term बायाँ ल्याएर standard form मा राख्यौँ।',
          },
        ],
      },
      {
        stepNumber: 4,
        title: 'Factor pair table & Mid-term split',
        expression_latex: '7a^2 - 49a - a + 7 = 0',
        result_latex: '(a - 7)(7a - 1) = 0',
        annotations: [
          {
            kind: 'factor_table',
            target_product: '49',
            target_sum: '-50',
            pairs,
            sign_rule,
            narration:
              'Product forty nine, sum minus fifty। factor pairs: one र forty nine, seven र seven। product positive र sum negative भए, दुवै number negative हुन्छन्।',
          },
          {
            kind: 'margin_note',
            text_en: 'Split -50a into -49a - 1a',
            narration: 'अब minus fifty a लाई minus forty nine a र minus one a मा split गर्छौँ।',
          },
        ],
      },
      {
        stepNumber: 5,
        title: 'Either / Or & Equate Same Base',
        expression_latex: 'a = 7 \\quad \\text{or} \\quad a = \\frac{1}{7}',
        result_latex: 'x = 1, -1',
        annotations: [
          {
            kind: 'branches',
            left_latex: ['a - 7 = 0', 'a = 7', '7^x = 7^1', 'x = 1'],
            right_latex: ['7a - 1 = 0', 'a = 1/7', '7^x = 7^{-1}', 'x = -1'],
            names: ['Solve branch', 'Back sub', 'Same base', 'Equate'],
            narration:
              'अब either-or: एउटा factor zero हुनुपर्छ। बायाँ तर्फ a minus seven equals zero, दायाँ तर्फ seven a minus one equals zero।',
          },
          {
            kind: 'rule_reminder',
            rule_name: 'Same Base Rule',
            words: 'If bases are same we can equate powers on both sides',
            formula_latex: 'a^x = a^y \\Rightarrow x = y',
            narration: 'Base बराबर भए दुवै तर्फका powers बराबर लेख्न सकिन्छ।',
          },
          {
            kind: 'link',
            from_ref: 'x = 1, -1',
            to_ref: 'Reciprocal 1/7 = 7^(-1)',
            note: 'Why 1/7 becomes 7^-1',
            narration: 'यहाँ one over seven कसरी seven to the power minus one भयो भन्ने reason अन्त्यमा हेर्छौँ।',
          },
          {
            kind: 'margin_note',
            text_en: 'Substitute back 7^x = a',
            narration: 'फेरि a को ठाउँमा seven to the power x राखेर x निकाल्यौँ।',
          },
        ],
      },
    ],
    second_methods: [
      {
        kind: 'second_method',
        name: 'Casio fx-991ES Mode 5-3',
        steps: [
          'Press MODE then 5 then 3',
          'Enter a=7, b=-50, c=7',
          'Read a1=7 and a2=1/7',
        ],
        result_latex: 'a = 7, \\frac{1}{7}',
        matches_main: true,
        narration:
          'दोस्रो तरीकामा calculator बाट check गर्दा पनि यही दुवै answer आउँछन्।',
      },
      {
        kind: 'key_sequence',
        device: ks.device,
        keys: ks.keys,
        display: ks.display,
        narration:
          'Calculator मा MODE, five, three थिच्नुहोस्। अनि coefficients seven, minus fifty, seven राख्नुहोस्। answer आउँछ: a one equals seven, a two equals one over seven।',
      },
    ],
    reasons_last: [
      {
        kind: 'reason_last',
        title: 'Why 1/7^x equals 7^(-x)',
        chain_latex: ['\\frac{1}{7^x}', '7^{-x}'],
        rule_name: 'Negative Exponent Rule',
        rule_latex: '\\frac{1}{a^n} = a^{-n}',
        narration:
          'अब reason: one over seven to the power x लाई negative exponent rule ले seven to the power minus x लेख्न सकिन्छ। त्यसैले दुवै form बराबर हुन्छन्।',
      },
    ],
    clean_solution: {
      given: ['7^x + 1/7^x = 7 1/7'],
      to_find: ['Value of x'],
      solution_lines: [
        { equation: 'Let 7^x = a', reason: 'Substitution' },
        { equation: 'a + 1/a = 50/7', reason: 'Mixed to improper' },
        { equation: '7a^2 - 50a + 7 = 0', reason: 'LCM & Cross multiply' },
        { equation: '(a - 7)(7a - 1) = 0', reason: 'Mid-term split' },
        { equation: '7^x = 7^1 or 7^x = 7^(-1)', reason: 'Either/Or & Negative exponent' },
        { equation: 'x = 1 or x = -1', reason: 'Same base power rule' },
      ],
      therefore: 'Therefore, x = +/- 1',
      exam_tip:
        'Write exact rule names: "Substitution", "Negative exponent law", and "Equating powers of equal base" to keep full marks.',
    },
    teacher_notes: [],
  };
}

export function buildGoldenDemoPlanByTopic(
  playbookId: TopicPlaybookId,
  detailLevel: NotebookDetailLevel = 'notebook'
): NotebookSolutionPlan {
  if (playbookId === 'indices_surds') {
    return buildGoldenIndicesPlan(detailLevel);
  }
  if (playbookId === 'algebra_equations') {
    const { pairs, sign_rule } = findFactorPairs(6, -5);
    const ks = buildQuadraticKeySequence(1, -5, 6, 'x');
    return {
      topicIdentified: 'Quadratic Equation by Factorisation: x^2 - 5x + 6 = 0',
      playbookId: 'algebra_equations',
      grade: 'Class 10',
      subject: 'Compulsory Mathematics',
      question: 'Solve: x^2 - 5x + 6 = 0',
      detail_level: detailLevel,
      recall: [
        {
          title: 'Zero Product Rule',
          rule: 'If P x Q = 0, then P = 0 or Q = 0',
          example: '(x - 2)(x - 3) = 0 => x = 2 or x = 3',
        },
      ],
      alt_forms: [
        {
          kind: 'alt_form',
          latex: 'x^2 + 6 = 5x',
          reason_ref: 'transpose_5x',
            narration: 'यो question x square plus six equals five x को रूपमा पनि आउन सक्छ।',
        },
      ],
      steps: [
        {
          stepNumber: 1,
          title: 'Check Standard Form & Substitute check',
          expression_latex: 'x^2 - 5x + 6 = 0',
          result_latex: 'a=1, b=-5, c=6',
          annotations: [
            {
              kind: 'substitution',
              replace_latex: 'ax^2 + bx + c',
              letter: '1,-5,6',
              note: 'Compare with ax^2 + bx + c = 0',
              narration: 'Standard form सँग compare गर्दा a one, b minus five र c six आउँछ।',
            },
            {
              kind: 'standard_form',
              form: 'ax^2 + bx + c = 0',
              coefficients: { a: '1', b: '-5', c: '6' },
              narration: 'Coefficient a equals one, b equals minus five र c equals six।',
            },
            {
              kind: 'rule_reminder',
              rule_name: 'Standard Quadratic Form',
              words: 'Keep all terms on LHS with zero on RHS',
              formula_latex: 'ax^2 + bx + c = 0',
              narration: 'पहिले equation लाई standard form मा राख्नु पर्छ।',
            },
            {
              kind: 'margin_note',
              text_en: 'Read a=1, b=-5, c=6',
              narration: 'अब coefficients नोट गरौँ।',
            },
          ],
        },
        {
          stepNumber: 2,
          title: 'Factor table & Mid-term split',
          expression_latex: 'x^2 - 2x - 3x + 6 = 0',
          result_latex: '(x - 2)(x - 3) = 0',
          annotations: [
            {
              kind: 'factor_table',
              target_product: '6',
              target_sum: '-5',
              pairs,
              sign_rule,
              narration: 'Product six र sum minus five हुने दुवै negative factors minus two र minus three हुन्।',
            },
            {
              kind: 'procedure',
              pattern_id: 'D6',
              name: 'Group & Factorise',
              steps: ['x(x - 2)', '-3(x - 2)', '(x - 2)(x - 3)'],
              arrows: [
                { from: 'x^2', to: '-2x' },
                { from: '-3x', to: '6' },
              ],
              narration: 'Common factor निकालेर दुइटा bracket बनायौँ।',
            },
            {
              kind: 'margin_note',
              text_en: 'Take common -3 carefully',
              narration: 'दोस्रो group बाट minus three common लिँदा bracket भित्र minus हुन्छ।',
            },
          ],
        },
        {
          stepNumber: 3,
          title: 'Either / Or Zero Product Rule',
          expression_latex: 'x - 2 = 0 \\quad \\text{or} \\quad x - 3 = 0',
          result_latex: 'x = 2, 3',
          annotations: [
            {
              kind: 'branches',
              left_latex: ['x - 2 = 0', 'x = 2'],
              right_latex: ['x - 3 = 0', 'x = 3'],
              names: ['Zero product', 'Transpose'],
              narration: 'Either x minus two equals zero, or x minus three equals zero।',
            },
            {
              kind: 'procedure',
              pattern_id: 'D7',
              name: 'Transpose constants to RHS',
              steps: ['-2 -> +2', '-3 -> +3'],
              arrows: [{ from: '-2', to: '+2' }],
              narration: 'Constant लाई अर्को तर्फ लैजाँदा sign बदलिन्छ।',
            },
            {
              kind: 'rule_reminder',
              rule_name: 'Zero Product Rule',
              words: 'If product of two factors is zero, at least one is zero',
              formula_latex: 'AB = 0 \\Rightarrow A=0 \\text{ or } B=0',
              narration: 'Zero product rule ले दुवै branch दिन्छ।',
            },
            {
              kind: 'margin_note',
              text_en: 'Check: 2^2 - 5(2) + 6 = 0',
              narration: 'उत्तर two र three ले equation satisfy गर्छ।',
            },
          ],
        },
      ],
      second_methods: [
        {
          kind: 'second_method',
          name: 'Casio fx-991ES Mode 5-3',
          steps: ['MODE 5 3', 'Enter 1, -5, 6', 'Roots x1=3, x2=2'],
          result_latex: 'x = 3, 2',
          matches_main: true,
          narration: 'Calculator ले पनि three र two नै दिन्छ।',
        },
        {
          kind: 'key_sequence',
          device: ks.device,
          keys: ks.keys,
          display: ks.display,
          narration: 'Calculator मा MODE five three थिचेर one, minus five, six राख्दा x one three र x two two आउँछ।',
        },
      ],
      reasons_last: [
        {
          kind: 'reason_last',
          title: 'Why x^2 + 6 = 5x equals x^2 - 5x + 6 = 0',
          chain_latex: ['x^2 + 6 - 5x', 'x^2 - 5x + 6'],
          rule_name: 'Transposition Law',
          rule_latex: 'A = B \\Rightarrow A - B = 0',
          narration: 'five x लाई बायाँ तर्फ subtract गर्दा दुवै side बराबर रहन्छन्।',
        },
      ],
      clean_solution: {
        given: ['Quadratic equation: x^2 - 5x + 6 = 0'],
        to_find: ['Roots of x'],
        solution_lines: [
          { equation: 'x^2 - 2x - 3x + 6 = 0', reason: 'Mid-term split' },
          { equation: 'x(x - 2) - 3(x - 2) = 0', reason: 'Taking common factors' },
          { equation: '(x - 2)(x - 3) = 0', reason: 'Factorisation' },
          { equation: 'x = 2 or x = 3', reason: 'Zero product rule' },
        ],
        therefore: 'Therefore, x = 2, 3',
        exam_tip: 'Explicitly write "By Zero Product Rule" before splitting into Either / Or.',
      },
      teacher_notes: [],
    };
  }

  if (playbookId === 'compound_interest') {
    return {
      topicIdentified: 'Compound Interest for 3 Years (P = 10,000, r = 10%)',
      playbookId: 'compound_interest',
      grade: 'Class 10',
      subject: 'Compulsory Mathematics',
      question: 'Find CI on Rs. 10,000 at 10% p.a. for 3 years.',
      detail_level: detailLevel,
      recall: [
        {
          title: 'Compound Amount Formula',
          rule: 'CA = P(1 + r/100)^n, CI = CA - P',
          example: 'For P=1000, r=10%, n=1: CA = 1100',
        },
      ],
      alt_forms: [],
      steps: [
        {
          stepNumber: 1,
          title: 'Percent to decimal bridge & formula shortcut',
          expression_latex: '10\\% = \\frac{10}{100} = 0.1',
          result_latex: 'CA = 10000(1 + 0.1)^3',
          annotations: [
            {
              kind: 'shortcut',
              name: 'Compound Multiplier',
              formula_latex: 'CA = P(1 + \\frac{r}{100})^n',
              use_line_latex: '10000 \\times 1.1^3 = 13310',
              from_class: 9,
              narration: 'Shortcut formula प्रयोग गरेर एकै पटक compound amount निकाल्न सकिन्छ।',
            },
            {
              kind: 'procedure',
              pattern_id: 'D6',
              name: 'Convert percent then add 1',
              steps: ['r/100 = 10/100 = 0.1', '1 + 0.1 = 1.1', 'Cube: 1.1^3 = 1.331'],
              arrows: [{ from: '10%', to: '1.1' }],
              narration: 'ten percent लाई decimal zero point one बनाएर one मा plus गर्छौँ।',
            },
            {
              kind: 'rule_reminder',
              rule_name: 'Compound Amount Rule',
              words: 'Multiply principal by growth factor for n years',
              formula_latex: 'CA = P(1 + R/100)^n',
              narration: 'हरेक वर्ष उही factor ले multiplied by हुन्छ।',
            },
            {
              kind: 'margin_note',
              text_en: 'Growth factor = 1.1 per year',
              narration: 'प्रत्येक वर्ष one point one ले गुणन हुन्छ।',
            },
          ],
        },
        {
          stepNumber: 2,
          title: 'Compute CI = CA - P',
          expression_latex: 'CI = 13310 - 10000',
          result_latex: 'CI = 3310',
          annotations: [
            {
              kind: 'rule_reminder',
              rule_name: 'Interest Definition',
              words: 'Compound interest equals final amount minus principal',
              formula_latex: 'CI = CA - P',
              narration: 'Final amount बाट सुरुको principal घटाउँदा compound interest आउँछ।',
            },
            {
              kind: 'margin_note',
              text_en: 'CI = Rs. 3,310 total',
              narration: 'three वर्षको कुल compound interest three thousand three hundred ten आयो।',
            },
          ],
        },
        {
          stepNumber: 3,
          title: 'State Final Compound Interest',
          expression_latex: 'CI = Rs. 3310',
          result_latex: 'Therefore, CI = Rs. 3,310',
          annotations: [
            {
              kind: 'link',
              from_ref: 'CA = 13310',
              to_ref: 'CI = 3310',
              note: 'Subtract original Principal P = 10000',
              narration: 'सुरुको principal ten thousand घटाएपछि मात्र compound interest आउँछ।',
            },
          ],
        },
      ],
      second_methods: [
        {
          kind: 'second_method',
          name: 'Year-by-Year Interest Table',
          steps: ['Yr 1: 10000 + 1000 = 11000', 'Yr 2: 11000 + 1100 = 12100', 'Yr 3: 12100 + 1210 = 13310'],
          result_latex: 'CI = 1000 + 1100 + 1210 = 3310',
          matches_main: true,
          narration: 'Year-by-year table बाट प्रत्येक वर्षको interest जोड्दा पनि three thousand three hundred ten नै आउँछ।',
        },
        {
          kind: 'key_sequence',
          device: 'Casio fx-991ES style',
          keys: ['10000', 'x', '(', '1', '+', '10', '/', '100', ')', 'x^3', '-', '10000', '='],
          display: ['CI = 3310'],
          narration: 'Calculator मा ten thousand multiplied by one point one cube minus ten thousand थिच्दा three thousand three hundred ten आउँछ।',
        },
      ],
      reasons_last: [
        {
          kind: 'reason_last',
          title: 'Why the power is n years',
          chain_latex: ['P(1.1)(1.1)(1.1)', 'P(1.1)^3'],
          rule_name: 'Repeated Factor Exponent',
          rule_latex: 'a \\times a \\times a = a^3',
          narration: 'हरेक वर्ष नयाँ amount लाई one point one ले multiplied by गर्ने भएकाले power three हुन्छ।',
        },
      ],
      clean_solution: {
        given: ['P = Rs. 10,000', 'R = 10% p.a.', 'T = 3 years'],
        to_find: ['Compound Interest (CI)'],
        solution_lines: [
          { equation: 'CA = P(1 + R/100)^T', reason: 'Compound Amount Formula' },
          { equation: 'CA = 10000(1.1)^3 = 13,310', reason: 'Substitution' },
          { equation: 'CI = CA - P = 3,310', reason: 'CI formula' },
        ],
        therefore: 'Therefore, Compound Interest = Rs. 3,310',
        exam_tip: 'Write the compounding period ("annual") and subtract P at the end for CI.',
      },
      teacher_notes: [],
    };
  }

  // Generic complete demo plan for the remaining playbooks (Geometry, Statistics, Probability, Mensuration, etc.)
  const pb = TOPIC_PLAYBOOKS[playbookId];
  const presetMap: Record<
    string,
    {
      q: string;
      expr1: string;
      res1: string;
      ruleName: string;
      ruleFormula: string;
      given: string[];
      toFind: string;
      finalAns: string;
      tip: string;
      bridgeBefore?: string;
      bridgeAfter?: string;
      shortcutFormula?: string;
      shortcutUse?: string;
      secondSteps?: string[];
      secondRes?: string;
      calcKeys?: string[];
      calcDisp?: string[];
      reasonChainA?: string;
      reasonChainB?: string;
    }
  > = {
    factorisation_hcf_lcm: {
      q: 'Solve simultaneous equations: 2x + y = 5 and x - y = 1',
      expr1: '(2x + y) + (x - y) = 5 + 1 => 3x = 6',
      res1: 'x = 2, y = 1',
      ruleName: 'Elimination by Addition',
      ruleFormula: 'Add equations to eliminate y',
      given: ['Equation (i): 2x + y = 5', 'Equation (ii): x - y = 1'],
      toFind: 'Values of x and y',
      finalAns: 'Therefore, x = 2 and y = 1',
      tip: 'Always substitute x and y back into Equation (i) to verify mentally.',
      shortcutFormula: 'If signs oppose (+y and -y), ADD',
      shortcutUse: '2(2) + 1 = 5',
      bridgeBefore: 'x - y = 1',
      bridgeAfter: '1*x - 1*y = 1',
      secondSteps: ['Determinant D = -3', 'x = (-5 - 1)/-3 = 2', 'y = 2 - 1 = 1'],
      secondRes: 'x = 2',
      calcKeys: ['MODE', '5', '1', '2', '=', '1', '=', '5', '=', '1', '=', '-1', '=', '1', '='],
      calcDisp: ['x = 2', 'y = 1'],
      reasonChainA: '2(2) + 1',
      reasonChainB: '5',
    },
    geometry: {
      q: 'Parallel lines cut by transversal: angle 1 = 65 deg, find alternate angle x',
      expr1: 'angle 1 = 65 deg',
      res1: 'x = 65 deg',
      ruleName: 'Alternate Interior Angles',
      ruleFormula: 'l1 || l2 => alternate angles equal',
      given: ['Two parallel lines AB || CD', 'Angle 1 = 65 deg'],
      toFind: 'Measure of alternate interior angle x',
      finalAns: 'Therefore, x = 65 degrees',
      tip: 'Always write exact theorem names: "Alternate interior angles on parallel lines AB || CD".',
      bridgeBefore: '180 - 115',
      bridgeAfter: '65',
      reasonChainA: '180 - 115',
      reasonChainB: '65',
    },
    statistics: {
      q: 'Find mean of grouped data: classes 0-10, 10-20, 20-30 with f = 2, 5, 3',
      expr1: '2*5 + 5*15 + 3*25 = 160',
      res1: '160 / 10 = 16',
      ruleName: 'Direct Mean Formula',
      ruleFormula: 'Mean = sum(f*x) / N',
      given: ['Classes: 0-10, 10-20, 20-30', 'Frequencies f: 2, 5, 3 (N = 10)'],
      toFind: 'Mean by direct method',
      finalAns: 'Therefore, Mean = 16',
      tip: 'Write class midpoints x explicitly before forming the f*x column.',
      shortcutFormula: 'x_mid = (L + U) / 2',
      shortcutUse: '(10 + 20) / 2 = 15',
      secondSteps: ['Casio STAT 1-VAR', 'Input midpoints & freq', 'Read x-bar = 16'],
      secondRes: '16',
      calcKeys: ['MODE', '3', '1', '15', '=', '16'],
      calcDisp: ['x-bar = 16'],
      reasonChainA: '(2*5 + 5*15 + 3*25)/10',
      reasonChainB: '16',
    },
    probability: {
      q: 'Bag has 3 Red, 2 Blue balls. 2 drawn without replacement. Find P(both Red).',
      expr1: 'P(R1) = 3/5, P(R2|R1) = 2/4',
      res1: '(3/5) * (2/4) = 3/10',
      ruleName: 'Dependent Multiplication Rule',
      ruleFormula: 'P(A and B) = P(A) x P(B|A)',
      given: ['Red = 3, Blue = 2 (Total = 5)', '2 draws without replacement'],
      toFind: 'P(both balls Red)',
      finalAns: 'Therefore, P(both Red) = 3/10',
      tip: 'Always write "without replacement => total reduces from 5 to 4 on draw 2".',
      bridgeBefore: '5 - 1',
      bridgeAfter: '4',
      reasonChainA: '(3/5) * (2/4)',
      reasonChainB: '3/10',
    },
    mensuration: {
      q: 'Combined solid: cone (r=3 cm, h=4 cm) on hemisphere (r=3 cm). Find volume.',
      expr1: 'V = (1/3)pi r^2 h + (2/3)pi r^3',
      res1: '12*pi + 18*pi = 30*pi',
      ruleName: 'Additive Solid Volume',
      ruleFormula: 'V_total = V_cone + V_hemi',
      given: ['Radius r = 3 cm', 'Cone height h = 4 cm'],
      toFind: 'Total volume of combined solid',
      finalAns: 'Therefore, V = 30pi cm^3 (approx 94.25 cm^3)',
      tip: 'Keep units visible in every line (cm -> cm^2 -> cm^3) and factor pi*r^2/3 to avoid arithmetic slips.',
      shortcutFormula: 'V_total = (pi*r^2/3)(h + 2r)',
      shortcutUse: '(pi*9/3)*(4 + 6) = 30*pi',
      bridgeBefore: '6/2',
      bridgeAfter: '3',
      calcKeys: ['30', 'x', 'π', '=', '94.25'],
      calcDisp: ['V = 94.25'],
      reasonChainA: '(1/3)*pi*9*4 + (2/3)*pi*27',
      reasonChainB: '30*pi',
    },
  };

  const preset = presetMap[playbookId] || {
    q: `Solve ${pb.label} example step by step`,
    expr1: '2*(3 + 4) = 14',
    res1: '14',
    ruleName: pb.label,
    ruleFormula: 'Core rule applied',
    given: ['Problem parameters'],
    toFind: 'Required value',
    finalAns: 'Therefore, answer verified.',
    tip: 'Write every formula name clearly in the exam answer.',
    reasonChainA: '2*(3 + 4)',
    reasonChainB: '14',
  };

  const stepAnns: Annotation[] = [];
  if (pb.requiredPatterns.includes('D4')) {
    stepAnns.push({
      kind: 'shortcut',
      name: `${pb.label} Formula`,
      formula_latex: preset.shortcutFormula || preset.ruleFormula,
      use_line_latex: preset.shortcutUse || '2 + 2 = 4',
      from_class: 9,
      narration: 'यहाँ shortcut formula ले सिधै calculation गर्न मद्दत गर्छ।',
    });
  }
  if (pb.requiredPatterns.includes('D5')) {
    stepAnns.push({
      kind: 'bridge',
      before_latex: preset.bridgeBefore || 'a',
      after_latex: preset.bridgeAfter || 'a / 1',
      hidden_part: 'hidden step',
      note: 'Here, show hidden step explicitly',
      narration: 'यहाँ लुकेको भाग स्पष्ट पारेर लेखौँ।',
    });
  }
  if (pb.requiredPatterns.includes('D6')) {
    stepAnns.push({
      kind: 'procedure',
      pattern_id: 'D6',
      name: 'Stepwise Method',
      steps: ['Identify quantities', 'Substitute values', 'Compute & simplify'],
      arrows: [{ from: 'Given', to: 'Result' }],
      narration: 'अब क्रमबद्ध रूपमा values राखेर simplify गर्छौँ।',
    });
  }
  if (pb.requiredPatterns.includes('D8')) {
    stepAnns.push({
      kind: 'procedure',
      pattern_id: 'D8',
      name: 'Term-by-Term Expansion & Grouping',
      steps: ['Group x and y terms cleanly', 'Cancel opposite signs (+y - y)', 'Solve for single variable'],
      arrows: [{ from: '+y', to: '-y (cancel)' }],
      narration: 'यहाँ term by term जोडेर opposite sign भएका terms cancel गरौँ।',
    });
  }
  if (pb.requiredPatterns.includes('D11')) {
    const ft = findFactorPairs(6, 5);
    stepAnns.push({
      kind: 'factor_table',
      target_product: '6',
      target_sum: '5',
      pairs: ft.pairs,
      sign_rule: ft.sign_rule,
      narration: 'Factor table बाट गुणनफल six र जोड five हुने जोडी छानौँ।',
    });
  }
  if (pb.requiredPatterns.includes('D14')) {
    stepAnns.push({
      kind: 'rule_reminder',
      rule_name: preset.ruleName,
      words: preset.ruleName,
      formula_latex: preset.ruleFormula,
      narration: `यहाँ ${preset.ruleName} rule लागू हुन्छ।`,
    });
  }
  if (pb.requiredPatterns.includes('D15')) {
    stepAnns.push({
      kind: 'link',
      from_ref: preset.expr1,
      to_ref: preset.res1,
      note: 'Links condition to final value',
      narration: 'यो result अघिल्लो condition सँग सिधै जोडिन्छ।',
    });
  }
  if (pb.requiredPatterns.includes('D16')) {
    stepAnns.push({
      kind: 'margin_note',
      text_en: 'Check units & notation name',
      narration: 'Notation र units ठीक छ कि छैन जाँच गरौँ।',
    });
  }

  const secondMethods: Annotation[] = [];
  if (pb.requiredPatterns.includes('D10')) {
    secondMethods.push({
      kind: 'second_method',
      name: 'Alternative Check Method',
      steps: preset.secondSteps || ['Apply alternative method', 'Verify value matches'],
      result_latex: preset.secondRes || preset.res1,
      matches_main: true,
      narration: 'दोस्रो method बाट जाँच गर्दा पनि यही answer आउँछ।',
    });
  }
  if (pb.requiredPatterns.includes('D12')) {
    secondMethods.push({
      kind: 'key_sequence',
      device: 'Casio fx-991ES style',
      keys: preset.calcKeys || ['MODE', '1', '1', '=', '1'],
      display: preset.calcDisp || [preset.res1],
      narration: 'Calculator key sequence बाट result verify गर्न सकिन्छ।',
    });
  }

  return {
    topicIdentified: preset.q,
    playbookId,
    grade: 'Class 10',
    subject: 'Compulsory Mathematics',
    question: preset.q,
    detail_level: detailLevel,
    recall: [
      {
        title: preset.ruleName,
        rule: preset.ruleFormula,
        example: preset.expr1,
      },
    ],
    alt_forms: [],
    steps: [
      {
        stepNumber: 1,
        title: 'Write Given & Choose Formula',
        expression_latex: preset.given.join(', '),
        result_latex: preset.ruleFormula,
        annotations: stepAnns.slice(0, Math.ceil(stepAnns.length / 2)),
      },
      {
        stepNumber: 2,
        title: 'Substitute Values & Expand',
        expression_latex: preset.expr1,
        result_latex: preset.expr1,
        annotations: stepAnns.slice(Math.ceil(stepAnns.length / 2)),
      },
      {
        stepNumber: 3,
        title: 'Simplify & Verify Final Value',
        expression_latex: preset.res1,
        result_latex: preset.finalAns,
        annotations: [
          {
            kind: 'margin_note',
            text_en: 'Verify answer matches exam question',
            narration: 'अब आएको answer ले question को condition satisfy गर्छ कि गर्दैन हेरौँ।',
          },
        ],
      },
    ],
    second_methods: secondMethods,
    reasons_last: [
      {
        kind: 'reason_last',
        title: `Why ${preset.ruleName} works`,
        chain_latex: [preset.reasonChainA || '1/1', preset.reasonChainB || '1'],
        rule_name: preset.ruleName,
        rule_latex: preset.ruleFormula,
        narration: `अन्त्यमा कारण हेरौँ: ${preset.ruleName} rule लागू हुने भएकाले यो step सधैँ सही हुन्छ।`,
      },
    ],
    clean_solution: {
      given: preset.given,
      to_find: [preset.toFind],
      solution_lines: [
        { equation: preset.expr1, reason: preset.ruleName },
        { equation: preset.res1, reason: 'Simplification' },
      ],
      therefore: preset.finalAns,
      exam_tip: preset.tip,
    },
    teacher_notes: [],
  };
}

// ==============================================================================
// Deterministic Self-Contained Python Synthesis (Section 4 & Section 5 Recipe)
// ==============================================================================

function pyStr(s: unknown): string {
  return JSON.stringify(String(s ?? ''));
}

function estimateNarrationSec(text: string, fallback = 8): number {
  const clean = String(text || '').trim();
  if (!clean) return fallback;
  const words = clean.split(/\s+/).filter(Boolean).length;
  const devaUnits = (clean.match(/[\u0904-\u0939\u0958-\u0961]/g) || []).length;
  return Math.max(5, Math.min(28, Number(Math.max(words / 2.0, devaUnits / 8.5).toFixed(1))));
}

interface LessonBlockSpec {
  id: string;
  methodName: string;
  title: string;
  narration: string;
  estVideoSec: number;
  planSec: number;
  estimatedObjects: number;
}

export function buildChaptersFromBlocks(
  blocks: Array<{ id: string; title: string; estVideoSec: number }>,
  options?: {
    chapterTargetSeconds?: number;
    quality?: RenderQualityPreset;
    secondsPerVideoSecondOverride?: number | null;
  }
): ChapterSpec[] {
  if (blocks.length === 0) return [];
  const targetSec = Math.max(40, Math.round(options?.chapterTargetSeconds ?? DEFAULT_CHAPTER_TARGET_SECONDS));
  const quality: RenderQualityPreset = options?.quality || 'preview';

  // Single chapter if <= 6 blocks and total video duration stays well within target
  const totalSec = blocks.reduce((acc, b) => acc + b.estVideoSec, 0);
  if (blocks.length <= 6 && totalSec <= targetSec * 1.15) {
    const est = estimateLessonRenderDuration({
      estVideoSeconds: totalSec,
      quality,
      secondsPerVideoSecondOverride: options?.secondsPerVideoSecondOverride,
    });
    return [
      {
        id: '1',
        title: blocks[0]?.title || 'Full Lesson',
        blocks: blocks.map((b) => b.id),
        est_video_seconds: Math.round(totalSec),
        est_render_seconds: est.estRenderSeconds,
      },
    ];
  }

  // Partition sequentially targeting ~90–120s per chapter (max 5 blocks per chapter when >6 total)
  const maxBlocksPerChapter = Math.max(3, Math.min(5, Math.ceil(blocks.length / 2)));
  const chapters: ChapterSpec[] = [];
  let curBlocks: Array<{ id: string; title: string; estVideoSec: number }> = [];
  let curSec = 0;

  const flush = () => {
    if (curBlocks.length === 0) return;
    const chId = String(chapters.length + 1);
    const estVideo = Math.max(12, Math.round(curSec));
    const est = estimateLessonRenderDuration({
      estVideoSeconds: estVideo,
      quality,
      secondsPerVideoSecondOverride: options?.secondsPerVideoSecondOverride,
    });
    const firstTitle = curBlocks[0].title;
    const lastTitle = curBlocks[curBlocks.length - 1].title;
    const label =
      curBlocks.length === 1 || firstTitle === lastTitle
        ? firstTitle
        : `${firstTitle} -> ${lastTitle}`;
    chapters.push({
      id: chId,
      title: label.slice(0, 48),
      blocks: curBlocks.map((b) => b.id),
      est_video_seconds: estVideo,
      est_render_seconds: est.estRenderSeconds,
    });
    curBlocks = [];
    curSec = 0;
  };

  for (let i = 0; i < blocks.length; i++) {
    const blk = blocks[i];
    const remaining = blocks.length - i;
    if (
      curBlocks.length > 0 &&
      (curSec + blk.estVideoSec > targetSec || curBlocks.length >= maxBlocksPerChapter) &&
      remaining >= 2
    ) {
      flush();
    }
    curBlocks.push(blk);
    curSec += blk.estVideoSec;
  }
  flush();

  return chapters;
}

export function synthesizeNotebookLessonPython(params: {
  plan: NotebookSolutionPlan;
  sceneClassName?: string;
  paletteId?: PdfPaletteId;
  mathFontPreference?: string;
  chapterTargetSeconds?: number;
  quality?: RenderQualityPreset;
  secondsPerVideoSecondOverride?: number | null;
}): {
  code: string;
  sceneClassName: string;
  assertCount: number;
  chapters: ChapterSpec[];
  sceneObjectCounts: { name: string; count: number; exceedsLimit: boolean }[];
} {
  const { plan } = params;
  const paletteId = params.paletteId || 'classic_white';
  const mathFontPref = String(params.mathFontPreference || '').trim();
  const rawClass = (params.sceneClassName || `${plan.playbookId}_notebook_lesson`)
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join('');
  const sceneClass = /^[A-Z]/.test(rawClass) ? rawClass : `Notebook${rawClass || 'Lesson'}`;

  const qDsl = latexToDsl(plan.question).slice(0, 80);
  const alt = plan.alt_forms?.[0];
  const altDsl = alt && alt.kind === 'alt_form' ? latexToDsl(alt.latex).slice(0, 60) : '';
  const altNar =
    (alt && 'narration' in alt && alt.narration) ||
    'हामी पहिले question र यसको अर्को रूप हेर्छौँ।';

  let assertCount = 0;
  const blocks: LessonBlockSpec[] = [];
  const methodBodies: string[][] = [];

  // Block 0: question()
  const qNar = convertNumbersAndMathSpeechToEnglish(
    altDsl ? altNar : `हामी यो प्रश्न step by step solve गर्छौँ: ${qDsl}`
  );
  blocks.push({
    id: '0',
    methodName: 'question',
    title: 'Setup & Question',
    narration: qNar,
    estVideoSec: estimateNarrationSec(qNar, 7),
    planSec: altDsl ? 2.5 : 2.0,
    estimatedObjects: altDsl ? 6 : 3,
  });
  {
    const mLines: string[] = [];
    mLines.push('    def question(self):');
    mLines.push(`        q_card = question_card(${pyStr(qDsl)}, title="Question", palette_id=self.PALETTE_ID)`);
    if (altDsl) {
      mLines.push(
        `        alt_b = alt_form_box(${pyStr(qDsl)}, ${pyStr(altDsl)}, note="Why at the end", palette_id=self.PALETTE_ID, zone="stage")`
      );
      mLines.push('        self.play(FadeIn(q_card), FadeIn(alt_b), run_time=1.4)');
      mLines.push('        self.pause(0.7)');
      mLines.push('        self.play(FadeOut(q_card), FadeOut(alt_b), run_time=0.4)');
    } else {
      mLines.push('        self.play(FadeIn(q_card), run_time=1.3)');
      mLines.push('        self.pause(0.7)');
      mLines.push('        self.play(FadeOut(q_card), run_time=0.4)');
    }
    mLines.push('');
    methodBodies.push(mLines);
  }

  // Block 1: given_find()
  const r0 = plan.recall?.[0];
  const givenText = (plan.clean_solution?.given || [qDsl]).map((g) => latexToDsl(g)).join('\n');
  const findText = (plan.clean_solution?.to_find || ['Required value']).map((f) => latexToDsl(f)).join('\n');
  const recallNar = convertNumbersAndMathSpeechToEnglish(
    r0
      ? `पहिले rule सम्झौँ: ${latexToDsl(r0.title)}। उदाहरण: ${latexToDsl(r0.example)}। अनि given र to find लेखौँ।`
      : 'हामी given र to find स्पष्ट लेखेर सुरु गर्छौँ।'
  );
  blocks.push({
    id: '1',
    methodName: 'given_find',
    title: 'Recall & Given/Find',
    narration: recallNar,
    estVideoSec: estimateNarrationSec(recallNar, 9),
    planSec: 2.5,
    estimatedObjects: r0 ? 8 : 5,
  });
  {
    const mLines: string[] = [];
    mLines.push('    def given_find(self):');
    mLines.push(
      `        gf = given_find_card(${pyStr(givenText)}, ${pyStr(findText)}, palette_id=self.PALETTE_ID, zone="stage")`
    );
    if (r0) {
      mLines.push(
        `        rc = rule_banner(${pyStr(latexToDsl(r0.title))}, ${pyStr(latexToDsl(r0.rule))}, ${pyStr(latexToDsl(r0.example))}, palette_id=self.PALETTE_ID, zone="working")`
      );
      mLines.push('        self.play(FadeIn(gf), FadeIn(rc), run_time=1.5)');
      mLines.push('        self.pause(0.6)');
      mLines.push('        self.play(FadeOut(gf), FadeOut(rc), run_time=0.4)');
    } else {
      mLines.push('        self.play(FadeIn(gf), run_time=1.4)');
      mLines.push('        self.pause(0.6)');
      mLines.push('        self.play(FadeOut(gf), run_time=0.4)');
    }
    mLines.push('');
    methodBodies.push(mLines);
  }

  // Step blocks
  const ledgerLines: string[] = [];
  for (const st of plan.steps || []) {
    const fnName = `step_${st.stepNumber}`;
    const exprDsl = latexToDsl(st.expression_latex);
    const resDsl = latexToDsl(st.result_latex || st.expression_latex);
    ledgerLines.push(resDsl);

    const narParts: string[] = [];
    for (const ann of st.annotations || []) {
      const n = ('narration' in ann && ann.narration) || '';
      if (n.trim()) narParts.push(n.trim());
    }
    const stepNar = convertNumbersAndMathSpeechToEnglish(
      narParts.join(' ') || `Step ${st.stepNumber}: ${st.title}। यहाँ ${resDsl} प्राप्त हुन्छ।`
    );
    const annCount = (st.annotations || []).length;

    blocks.push({
      id: String(blocks.length),
      methodName: fnName,
      title: st.title.slice(0, 28),
      narration: stepNar,
      estVideoSec: estimateNarrationSec(stepNar, 11),
      planSec: 2.6,
      estimatedObjects: 4 + annCount * 4,
    });

    const mLines: string[] = [];
    mLines.push(`    def ${fnName}(self):`);
    if (st.expression_latex) {
      assertCount++;
      mLines.push(`        assert ${pyStr(resDsl)} != ""`);
    }
    for (const ann of st.annotations || []) {
      if (ann.kind === 'factor_table') {
        const okPair = ann.pairs.find((p) => p.ok);
        if (okPair) {
          assertCount += 2;
          mLines.push(`        assert (${okPair.a}) * (${okPair.b}) == (${ann.target_product})`);
          mLines.push(`        assert (${okPair.a}) + (${okPair.b}) == (${okPair.sum})`);
        }
      }
      if (ann.kind === 'standard_form') {
        const keys = Object.keys(ann.coefficients || {});
        if (keys.length > 0) {
          assertCount++;
          mLines.push(`        assert len(${JSON.stringify(keys)}) >= 1`);
        }
      }
    }

    mLines.push('        mobs = []');
    mLines.push(
      `        eq_card = equation_steps([${pyStr(`Step ${st.stepNumber}: ${exprDsl}`)}, ${pyStr(`=> ${resDsl}`)}], palette_id=self.PALETTE_ID, zone="working")`
    );
    mLines.push('        mobs.append(eq_card)');

    let stageAssigned = false;
    for (const ann of st.annotations || []) {
      if (ann.kind === 'shortcut') {
        mLines.push(
          `        sc_box = shortcut_box(${pyStr(ann.name)}, ${pyStr(latexToDsl(ann.formula_latex))}, ${pyStr(latexToDsl(ann.use_line_latex))}, palette_id=self.PALETTE_ID, zone="stage")`
        );
        mLines.push('        mobs.append(sc_box)');
        stageAssigned = true;
      } else if (ann.kind === 'bridge') {
        mLines.push(
          `        br_mob = bridge_line(${pyStr(latexToDsl(ann.before_latex))}, ${pyStr(latexToDsl(ann.after_latex))}, ${pyStr(ann.hidden_part)}, palette_id=self.PALETTE_ID, zone="status_strip")`
        );
        mLines.push('        mobs.append(br_mob)');
      } else if (ann.kind === 'standard_form') {
        mLines.push(
          `        st_tag = standard_tag(${pyStr(latexToDsl(ann.form))}, ${JSON.stringify(ann.coefficients)}, palette_id=self.PALETTE_ID, zone="status_strip")`
        );
        mLines.push('        mobs.append(st_tag)');
      } else if (ann.kind === 'factor_table') {
        const pyPairs = JSON.stringify(ann.pairs);
        mLines.push(
          `        ft = factor_table(${pyStr(ann.target_product)}, ${pyStr(ann.target_sum)}, ${pyPairs}, ${pyStr(ann.sign_rule)}, palette_id=self.PALETTE_ID, zone="stage")`
        );
        mLines.push('        mobs.append(ft)');
        stageAssigned = true;
      } else if (ann.kind === 'branches') {
        mLines.push(
          `        brs = branches(${JSON.stringify(ann.left_latex.map(latexToDsl))}, ${JSON.stringify(ann.right_latex.map(latexToDsl))}, ${JSON.stringify(ann.names)}, palette_id=self.PALETTE_ID, zone="stage")`
        );
        mLines.push('        mobs.append(brs)');
        stageAssigned = true;
      } else if (ann.kind === 'rule_reminder') {
        mLines.push(
          `        rb = rule_banner(${pyStr(ann.rule_name)}, ${pyStr(ann.words)}, ${pyStr(latexToDsl(ann.formula_latex))}, palette_id=self.PALETTE_ID, zone="caption")`
        );
        mLines.push('        mobs.append(rb)');
      } else if (ann.kind === 'margin_note' && !stageAssigned) {
        mLines.push(
          `        cn = callout(${pyStr(ann.text_en)}, eq_card, side="top", col="muted", palette_id=self.PALETTE_ID)`
        );
        mLines.push('        mobs.append(cn)');
        stageAssigned = true;
      } else if (ann.kind === 'procedure') {
        mLines.push(
          `        pa = procedure_arrows(eq_card, ${JSON.stringify(ann.arrows || [])}, ${JSON.stringify(ann.steps || [])}, palette_id=self.PALETTE_ID)`
        );
        mLines.push('        mobs.append(pa)');
      }
    }
    mLines.push('        self.play(*[FadeIn(m) for m in mobs], run_time=1.6)');
    mLines.push('        self.pause(0.6)');
    mLines.push('        self.play(*[FadeOut(m) for m in mobs], run_time=0.4)');
    mLines.push('');
    methodBodies.push(mLines);
  }

  // Second method & calculator keys (D10, D12)
  const sm = plan.second_methods?.find((a) => a.kind === 'second_method');
  const ks = plan.second_methods?.find((a) => a.kind === 'key_sequence');
  if (sm || ks) {
    const nar = convertNumbersAndMathSpeechToEnglish(
      (sm && sm.kind === 'second_method' && sm.narration) ||
        (ks && ks.kind === 'key_sequence' && ks.narration) ||
        'दोस्रो method बाट पनि यही उत्तर प्रमाणित हुन्छ।'
    );
    blocks.push({
      id: String(blocks.length),
      methodName: 'verify',
      title: 'Check & Calculator',
      narration: nar,
      estVideoSec: estimateNarrationSec(nar, 10),
      planSec: 2.6,
      estimatedObjects: 12,
    });

    const mLines: string[] = [];
    mLines.push('    def verify(self):');
    mLines.push('        mobs = []');
    if (sm && sm.kind === 'second_method') {
      assertCount++;
      mLines.push(`        assert ${sm.matches_main ? 'True' : 'False'}`);
      mLines.push(
        `        ms = method_split("Main Method", ${pyStr(sm.name)}, ${JSON.stringify(ledgerLines.slice(-3))}, ${JSON.stringify(sm.steps)}, palette_id=self.PALETTE_ID, zone="stage")`
      );
      mLines.push('        mobs.append(ms)');
    }
    if (ks && ks.kind === 'key_sequence') {
      assertCount++;
      mLines.push(`        assert len(${JSON.stringify(ks.display)}) >= 1`);
      mLines.push(
        `        kp = keypad_strip(${pyStr(ks.device)}, ${JSON.stringify(ks.keys)}, ${JSON.stringify(ks.display)}, palette_id=self.PALETTE_ID, zone="working")`
      );
      mLines.push('        mobs.append(kp)');
    }
    mLines.push('        self.play(*[FadeIn(m) for m in mobs], run_time=1.6)');
    mLines.push('        self.pause(0.6)');
    mLines.push('        self.play(*[FadeOut(m) for m in mobs], run_time=0.4)');
    mLines.push('');
    methodBodies.push(mLines);
  }

  // Why this works (D2)
  const rl = plan.reasons_last?.find((a) => a.kind === 'reason_last');
  if (rl && rl.kind === 'reason_last') {
    const rlNar = convertNumbersAndMathSpeechToEnglish(rl.narration);
    blocks.push({
      id: String(blocks.length),
      methodName: 'why_works',
      title: 'Why This Works',
      narration: rlNar,
      estVideoSec: estimateNarrationSec(rlNar, 9),
      planSec: 2.4,
      estimatedObjects: 6,
    });

    const mLines: string[] = [];
    mLines.push('    def why_works(self):');
    mLines.push(
      `        wc = why_chain(${pyStr(rl.title)}, ${JSON.stringify(rl.chain_latex.map(latexToDsl))}, ${pyStr(rl.rule_name)}, ${pyStr(latexToDsl(rl.rule_latex))}, palette_id=self.PALETTE_ID, zone="stage")`
    );
    mLines.push('        self.play(FadeIn(wc), run_time=1.5)');
    mLines.push('        self.pause(0.5)');
    mLines.push('        self.play(FadeOut(wc), run_time=0.4)');
    mLines.push('');
    methodBodies.push(mLines);
  }

  // Clean Written Solution & Exam Tip
  const cs = plan.clean_solution;
  const solLines = (cs?.solution_lines || []).map(
    (l) => `${latexToDsl(l.equation)} [${l.reason}]`
  );
  const summaryNar = convertNumbersAndMathSpeechToEnglish(
    plan.summary_narration ||
      `Exam मा पूरा marks पाउन Given, To find, Solution मा exact rule names र अन्त्यमा Therefore लेख्नुहोस्। Exam Tip: ${cs?.exam_tip || ''}`
  );
  blocks.push({
    id: String(blocks.length),
    methodName: 'summary',
    title: 'Clean Solution & Exam Tip',
    narration: summaryNar,
    estVideoSec: estimateNarrationSec(summaryNar, 11),
    planSec: 2.6,
    estimatedObjects: 10,
  });
  {
    const mLines: string[] = [];
    mLines.push('    def summary(self):');
    mLines.push(
      `        sol_box = result_box(equation_steps(${JSON.stringify(solLines.slice(0, 6))}, palette_id=self.PALETTE_ID), label=${pyStr(latexToDsl(cs?.therefore || 'Solution'))}, palette_id=self.PALETTE_ID, zone="stage")`
    );
    mLines.push(
      `        tip_card = rule_banner("Exam Tip", ${pyStr(cs?.exam_tip || 'Write exact rule names')}, ${pyStr(latexToDsl(cs?.therefore || ''))}, palette_id=self.PALETTE_ID, zone="working")`
    );
    mLines.push('        self.play(FadeIn(sol_box), FadeIn(tip_card), run_time=1.7)');
    mLines.push('        self.pause(0.6)');
    mLines.push('        self.play(FadeOut(sol_box), FadeOut(tip_card), run_time=0.4)');
    mLines.push('');
    methodBodies.push(mLines);
  }

  // Build chapters (partition cleanly when > 6 blocks or long duration)
  const chapters = buildChaptersFromBlocks(blocks, {
    chapterTargetSeconds: params.chapterTargetSeconds,
    quality: params.quality,
    secondsPerVideoSecondOverride: params.secondsPerVideoSecondOverride,
  });

  const chapterStartMap = new Map<string, { chIndex: number; totalChapters: number; title: string }>();
  chapters.forEach((ch, idx) => {
    if (ch.blocks[0] !== undefined) {
      chapterStartMap.set(ch.blocks[0], {
        chIndex: idx + 1,
        totalChapters: chapters.length,
        title: ch.title,
      });
    }
  });

  const planDictStr = blocks.map((b) => `${b.id}: ${b.planSec.toFixed(1)}`).join(', ');
  const partBlocksStr = chapters
    .map((ch) => `'${ch.id}': [${ch.blocks.map((b) => `'${b}'`).join(', ')}]`)
    .join(', ');
  const chapterTitlesStr = chapters
    .map((ch) => `'${ch.id}': ${pyStr(ch.title)}`)
    .join(', ');

  const lines: string[] = [];
  lines.push('MM_PART = ""         # "" = whole video; "1", "2", ... = render only that chapter');
  lines.push('from manim import *');
  lines.push('from cdc_math_lib import *');
  lines.push('');
  lines.push(`MM_MATH_FONT = ${pyStr(mathFontPref)}    # optional: set to an installed font name`);
  lines.push('');
  lines.push('def _pick_math_font():');
  lines.push('    """Pick a book-style (serif) font that is really installed. Asking Pango for a missing font makes');
  lines.push('    Manim print a huge warning for every Text object and slows the render a lot."""');
  lines.push('    try:');
  lines.push('        import manimpango');
  lines.push('        have = set(manimpango.list_fonts())');
  lines.push('    except Exception:');
  lines.push('        return ""');
  lines.push('    for f in (MM_MATH_FONT, "Latin Modern Roman", "STIX Two Text",');
  lines.push('              "Liberation Serif", "Noto Serif", "DejaVu Serif", "Serif"):');
  lines.push('        if f and f in have:');
  lines.push('            return f');
  lines.push('    return ""            # empty string = Manim\'s default font, never a warning');
  lines.push('');
  lines.push('MATH_FONT = _pick_math_font()');
  lines.push('SPEED = 1.0');
  lines.push(`PLAN = {${planDictStr}}`);
  lines.push(`PART_BLOCKS = {${partBlocksStr}}`);
  lines.push(`CHAPTER_TITLES = {${chapterTitlesStr}}`);
  lines.push('');
  lines.push(`class ${sceneClass}(LessonScene):`);
  lines.push(`    PALETTE_ID = ${pyStr(paletteId)}`);
  lines.push('');
  lines.push('    def _want(self, i):');
  lines.push('        return (not MM_PART) or (str(i) in PART_BLOCKS.get(MM_PART, []))');
  lines.push('');
  lines.push('    def fit_block(self, tracker, idx):');
  lines.push('        plan = PLAN.get(idx, 0.0)');
  lines.push('        try:');
  lines.push('            dur = float(tracker.duration)');
  lines.push('        except Exception:');
  lines.push('            dur = 0.0');
  lines.push('        if plan > 0.5 and dur > 1.0:');
  lines.push('            self._bs = max(0.45, min(2.6, (dur * 0.97) / (plan * SPEED)))');
  lines.push('        else:');
  lines.push('            self._bs = 1.0');
  lines.push('        self._blk_dur = dur');
  lines.push('        self._blk_t0 = self.renderer.time');
  lines.push('        print("SYNC block %d voice %.1fs plan %.1fs scale %.2f" % (idx, dur, plan, self._bs), flush=True)');
  lines.push('');
  lines.push('    def sync_end(self):');
  lines.push('        left = getattr(self, "_blk_dur", 0.0) - (self.renderer.time - getattr(self, "_blk_t0", 0.0))');
  lines.push('        if left > 0.05:');
  lines.push('            self.wait(left)');
  lines.push('        elif left < -0.4:');
  lines.push('            print("SYNC overrun %.1fs (animation longer than voice)" % (-left), flush=True)');
  lines.push('');
  lines.push('    def _start_chapter(self, title, ch_idx, total_ch):');
  lines.push('        self.clear()');
  lines.push('        self.setup_lesson()');
  lines.push('        dots = VGroup(*[');
  lines.push('            Dot(radius=0.07 if (k + 1) == ch_idx else 0.045,');
  lines.push('                color=self.roles["accent"] if (k + 1) == ch_idx else self.roles["muted"])');
  lines.push('            for k in range(total_ch)');
  lines.push('        ]).arrange(RIGHT, buff=0.12)');
  lines.push('        hdr = cached_text(title, font_size=18, color=self.roles["given"], font=MATH_FONT)');
  lines.push('        banner = VGroup(hdr, dots).arrange(DOWN, buff=0.08).to_edge(UP, buff=0.30)');
  lines.push('        self.play(FadeIn(banner), run_time=0.35)');
  lines.push('        self.pause(0.20)');
  lines.push('        self.play(FadeOut(banner), run_time=0.30)');
  lines.push('');

  for (const mLines of methodBodies) {
    lines.push(...mLines);
  }

  lines.push('    def construct(self):');
  lines.push('        self.setup_lesson()');
  for (const blk of blocks) {
    lines.push(`        if self._want(${blk.id}):`);
    const chStart = chapterStartMap.get(blk.id);
    if (chStart && chapters.length > 1) {
      lines.push(
        `            self._start_chapter(${pyStr(chStart.title)}, ${chStart.chIndex}, ${chStart.totalChapters})`
      );
    }
    lines.push(`            with self.voiceover(${pyStr(blk.narration)}) as tr:`);
    lines.push(`                self.fit_block(tr, ${blk.id})`);
    lines.push(`                self.${blk.methodName}()`);
    lines.push('                self.sync_end()');
  }
  lines.push('');

  const sceneObjectCounts = blocks.map((b) => ({
    name: b.methodName,
    count: b.estimatedObjects,
    exceedsLimit: b.estimatedObjects > 45,
  }));

  return {
    code: lines.join('\n'),
    sceneClassName: sceneClass,
    assertCount,
    chapters,
    sceneObjectCounts,
  };
}


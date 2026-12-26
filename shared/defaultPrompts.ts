export type CurriculumClassLevel =
  | 'Class 8'
  | 'Class 9'
  | 'Class 10'
  | 'Higher Mathematics';

export type CurriculumSubjectType =
  | 'Compulsory Mathematics'
  | 'Optional Mathematics'
  | 'Calculus & Real Analysis'
  | 'Linear Algebra & Complex';

export type PromptTier = 'basic' | 'advanced';

export interface HookTemplateItem {
  id: string;
  label: string;
  description: string;
}

export const HOOK_LIBRARY: HookTemplateItem[] = [
  {
    id: 'wrong_looking_answer',
    label: 'Wrong-looking answer',
    description:
      'Open with "Two oranges plus a half is… watch what happens" and an unexpected total that does not match; ask on voice-over: "Which one is right?" alongside a glowing "?" card.',
  },
  {
    id: 'the_race',
    label: 'The race',
    description:
      'Split the screen into two problem-solvers racing the exact same question—one takes six messy lines while the other finishes in two smooth visual steps; the shortcut becomes the lesson.',
  },
  {
    id: 'hidden_number',
    label: 'Hidden number',
    description:
      'Open with a closed mystery box labelled "?" connected to a glowing clue chain (3Blue1Brown style). Revealing the inside at the end resolves the whole derivation.',
  },
  {
    id: 'predict_then_reveal',
    label: 'Predict, then reveal',
    description:
      'Freeze the diagram right before the twist and ask: "Before I show you, guess: with replacement or without, which has the larger chance?" Hold the answer until the payoff.',
  },
  {
    id: 'common_mistake',
    label: 'Common mistake',
    description:
      'Show a real SEE answer-sheet step with a gentle red cross beside the most tempting error and ask: "Why did this student lose two marks?"',
  },
  {
    id: 'what_if',
    label: 'What if slider',
    description:
      'Show a live ValueTracker readout asking "What if the radius doubled?" while the geometric figure morphs continuously across the canvas.',
  },
  {
    id: 'real_nepal_scene',
    label: 'Real Nepal scene',
    description:
      'Open with an everyday Nepal visual—a Kathmandu bus fare card, Mount Everest silhouette, a school field, or a momo plate—that transforms directly into the mathematical model in four seconds.',
  },
  {
    id: 'impossible_shape',
    label: 'Impossible-looking shape',
    description:
      'Open with an orange peel unwrapping onto four flat circles, a sliced solid, or a seemingly impossible angle flip, inviting students to see why it must be true.',
  },
  {
    id: 'countdown_challenge',
    label: 'Countdown challenge',
    description:
      'Animate a sweeping 3-2-1 ring timer on a bold card ("You have ten seconds. Can you solve this?"), pause half a beat, then switch calmly: "Let us discover the slow way."',
  },
  {
    id: 'zoom_out_surprise',
    label: 'Zoom-out surprise',
    description:
      'Start zoomed tightly onto one single glowing dot, exponent, or number, then smoothly zoom out to reveal the entire pattern surrounding it.',
  },
];

export interface CurriculumTopic {
  id: string;
  classLevel: CurriculumClassLevel;
  subject: CurriculumSubjectType;
  unit: string;
  title: string;
  visualMetaphor: string;
  numerical: string;
  defaultHookId: string;
  durationHintSecQuick: number;
  durationHintSecLong: number;
  samplePrompt: string;
  advancedPrompt: string;
}

export interface ExamplePromptItem {
  id: string;
  topicId: string;
  label: string;
  tier: PromptTier;
  classLevel: CurriculumClassLevel;
  subject: CurriculumSubjectType;
  topicTitle: string;
  durationHintSec: number;
  prompt: string;
}

export function resolveHookItem(hookIndexOrId?: number | string): HookTemplateItem {
  if (typeof hookIndexOrId === 'number' && Number.isFinite(hookIndexOrId)) {
    const idx = ((Math.floor(hookIndexOrId) % HOOK_LIBRARY.length) + HOOK_LIBRARY.length) % HOOK_LIBRARY.length;
    return HOOK_LIBRARY[idx];
  }
  if (typeof hookIndexOrId === 'string' && hookIndexOrId.trim()) {
    const found = HOOK_LIBRARY.find((h) => h.id === hookIndexOrId.trim());
    if (found) return found;
  }
  return HOOK_LIBRARY[0];
}

export interface LongPromptOptions {
  minutes?: number;
  orientation?: '16:9' | '9:16';
  palette?: string;
}

export function buildLongPrompt(
  topic: Pick<
    CurriculumTopic,
    'classLevel' | 'subject' | 'title' | 'visualMetaphor' | 'numerical' | 'defaultHookId' | 'durationHintSecLong'
  >,
  hookIndexOrId?: number | string,
  opts: LongPromptOptions = {}
): string {
  const minutes = opts.minutes ?? Math.max(2, Math.round((topic.durationHintSecLong || 300) / 60));
  const orientation = opts.orientation || '16:9';
  const palette = opts.palette || 'Pure Classroom White';
  const clsNum = String(topic.classLevel).replace(/^Class\s+/i, '');
  const hook = resolveHookItem(hookIndexOrId ?? topic.defaultHookId);

  return `Make a ${minutes}-minute ${orientation} Manim animation for Nepal CDC Class ${clsNum} ${topic.subject}: "${topic.title}" (SEE style).
Style: 3Blue1Brown + Animo Studio. Visual first, calm, slow, full. Palette: ${palette}. Works on dark and white.

ACT 0 — FOCUS CATCHER (first 8–12 seconds, no title card yet):
${hook.label}: ${hook.description}
Rules for the hook: it starts with a picture that moves in the first second, never a title. One short spoken question that creates a curiosity gap. A big "?" or a countdown 3-2-1 in a card. One surprise (a wrong-looking answer, a paradox, a hidden number, a race). Only after the question is planted, fade in the lesson title (max 30 characters) and a small chapter strip.

ACT 1 — INTUITION: show the idea with shapes before any formula (${topic.visualMetaphor}). Use real Nepali life examples (rupees, momo, bus, Everest, cricket, field) when they fit.
ACT 2 — CONTINUOUS MOTION: one ValueTracker that morphs the picture so the rule can be seen, not told.
ACT 3 — RECALL FORMULA + WORKED EXAMPLE: show the formula in a card, solve one small example beside it, then use it. Name the rule exactly as the textbook does.
ACT 4 — THE NUMERICAL, EVERY STEP: ${topic.numerical}. Show each step slowly: substitution, bridge steps (hidden 1, bracket, power 1), cross multiplication / distributive law / mid-term split / zero product rule whenever used, with arrows and highlights. Check the answer at the end.
ACT 5 — CLEAN EXAM SOLUTION: Given / To find / Solution / Therefore, written the way a student writes it in the exam, then one Exam Tip about the most common mark-losing mistake.
ACT 6 — RECAP in three lines, then a question the student can pause and try.

Voice-over: natural Nepali sentences; every technical term and operation in English (numerator, denominator, bracket, term, sign, base, plus, minus, multiplied by, over, equals, square, to the power); every number as English words (seven, forty nine, three over five). Never use Hindi words. Never show subtitles on screen. On-screen text is English, maths only, max 40 characters per line. Maths is typeset by Text in a book-style font, never LaTeX. Do not cap the length: let it run naturally to about ${minutes} minutes. Separate the video into chapters of about 2 minutes. Keep every object inside the frame, no overlaps, fills the canvas.`;
}

export function buildQuickPrompt(
  topic: Pick<
    CurriculumTopic,
    'classLevel' | 'subject' | 'title' | 'visualMetaphor' | 'numerical' | 'defaultHookId'
  >,
  hookIndexOrId?: number | string
): string {
  const hook = resolveHookItem(hookIndexOrId ?? topic.defaultHookId);
  return `Quick 90-second Manim animation for Nepal CDC ${topic.classLevel} ${topic.subject}: "${topic.title}".
Structure: (1) 6-second visual focus hook (${hook.label}: motion in the first second + one curiosity question, no title card first); (2) one clean visual intuition (${topic.visualMetaphor}); (3) formula card; (4) one worked numerical step (${topic.numerical}) with colour highlights; (5) one crisp Exam Tip.
Voice-over: natural Nepali sentences with English technical terms and numbers as English words only (seven, forty nine, three over five). Never copy narration onto screen; labels <= 40 characters.`;
}

interface TopicSeed {
  id: string;
  classLevel: CurriculumClassLevel;
  subject: CurriculumSubjectType;
  unit: string;
  title: string;
  visualMetaphor: string;
  numerical: string;
  defaultHookId: string;
  durationHintSecLong?: number;
}

const TOPIC_SEEDS: TopicSeed[] = [
  // ---- Class 8 (6 topics) ----
  {
    id: 'c8-transversal-angles',
    classLevel: 'Class 8',
    subject: 'Compulsory Mathematics',
    unit: 'Geometry',
    title: 'Transversal angle pairs (F, Z, U shapes)',
    visualMetaphor: 'Two parallel wooden railway tracks crossed by a bamboo bridge where glowing F, Z, and U brackets snap onto matching angles',
    numerical: 'Given parallel lines AB || CD cut by a transversal with interior angle 2x + 15° and co-interior angle x + 45°, find x and verify every angle',
    defaultHookId: 'impossible_shape',
  },
  {
    id: 'c8-bearings',
    classLevel: 'Class 8',
    subject: 'Compulsory Mathematics',
    unit: 'Geometry',
    title: 'Bearings (concept to reverse bearing)',
    visualMetaphor: 'North arrow needle rotating clockwise over a glowing compass rose connecting Kathmandu Pokhara trekking checkpoints',
    numerical: 'If the bearing of Pokhara from Kathmandu is 295° (or 065° forward trip example), find the reverse bearing of Kathmandu from Pokhara step-by-step',
    defaultHookId: 'real_nepal_scene',
  },
  {
    id: 'c8-profit-loss-percent',
    classLevel: 'Class 8',
    subject: 'Compulsory Mathematics',
    unit: 'Arithmetic',
    title: 'Percentage, profit and loss',
    visualMetaphor: 'Bar models comparing Cost Price Rs 800, Marked Price, discount slice, and Selling Price coins stacking dynamically',
    numerical: 'A shopkeeper buys a jacket for Rs 1200, sells it at 15% profit; find selling price and compare against a 10% discount trap',
    defaultHookId: 'wrong_looking_answer',
  },
  {
    id: 'c8-central-tendency',
    classLevel: 'Class 8',
    subject: 'Compulsory Mathematics',
    unit: 'Statistics',
    title: 'Mean, median and mode',
    visualMetaphor: 'Balance scale tipping under weighted student score blocks showing mean balance point, middle median card, and tallest mode stack',
    numerical: 'For observations 12, 15, 18, 15, 20, 22, 17 find mean, ascending-order median, and mode cleanly',
    defaultHookId: 'the_race',
  },
  {
    id: 'c8-algebraic-identities',
    classLevel: 'Class 8',
    subject: 'Compulsory Mathematics',
    unit: 'Algebra',
    title: 'Algebraic identities',
    visualMetaphor: 'Square of side (a + b) slicing smoothly into four coloured tiles: one a^2 square, two ab rectangles, and one b^2 corner square',
    numerical: 'Evaluate 103^2 visually using (a + b)^2 and factorise 4x^2 + 12x + 9 step-by-step',
    defaultHookId: 'wrong_looking_answer',
  },
  {
    id: 'c8-area-quadrilaterals',
    classLevel: 'Class 8',
    subject: 'Compulsory Mathematics',
    unit: 'Mensuration',
    title: 'Area of quadrilaterals',
    visualMetaphor: 'Parallelogram and trapezium slicing along height lines and sliding triangular corners into neat rectangles',
    numerical: 'Find the area of a trapezium of parallel sides 12 cm and 18 cm with perpendicular height 8 cm, plus a rhombus with diagonals 10 cm and 14 cm',
    defaultHookId: 'impossible_shape',
  },

  // ---- Class 9 (7 topics) ----
  {
    id: 'c9-indices-surds',
    classLevel: 'Class 9',
    subject: 'Compulsory Mathematics',
    unit: 'Algebra',
    title: 'Indices and surds',
    visualMetaphor: 'Folding paper layers doubling with powers 2^n while radical root trees peel prime factors out in pairs',
    numerical: 'Simplify sqrt(72) + sqrt(50) - sqrt(18) and evaluate (27^(2/3)) * (16^(-1/2)) showing every exponent bridge step',
    defaultHookId: 'zoom_out_surprise',
  },
  {
    id: 'c9-factorisation-split',
    classLevel: 'Class 9',
    subject: 'Compulsory Mathematics',
    unit: 'Algebra',
    title: 'Factorisation (mid-term split)',
    visualMetaphor: 'Balance pair tiles splitting the middle b-term into p and q whose product matches a*c inside an area grid box',
    numerical: 'Factorise 6x^2 + 11x - 10 step-by-step showing a*c product pairs, bracket grouping, and common binomial extraction',
    defaultHookId: 'hidden_number',
  },
  {
    id: 'c9-sets-venn',
    classLevel: 'Class 9',
    subject: 'Compulsory Mathematics',
    unit: 'Sets',
    title: 'Sets: Venn diagrams',
    visualMetaphor: 'Two overlapping translucent rings sliding together so the shared cricket-and-football intersection glows without double counting',
    numerical: 'In a class of 60 students, 35 like Maths, 28 like Science, and 12 like both; draw the Venn diagram and find n(M U S) and n_bar(M U S)',
    defaultHookId: 'wrong_looking_answer',
  },
  {
    id: 'c9-linear-cross-mult',
    classLevel: 'Class 9',
    subject: 'Compulsory Mathematics',
    unit: 'Algebra',
    title: 'Linear equations by cross multiplication',
    visualMetaphor: 'A two-pan balance beam with diagonal crossed arrows lifting denominators across the equals sign safely inside brackets',
    numerical: 'Solve (2x + 3)/5 = (x + 7)/3 with explicit bracket insertion, distributive expansion, side collection, and verification check',
    defaultHookId: 'common_mistake',
  },
  {
    id: 'c9-grouped-mean',
    classLevel: 'Class 9',
    subject: 'Compulsory Mathematics',
    unit: 'Statistics',
    title: 'Mean from grouped data (direct method)',
    visualMetaphor: 'Histogram bars collapsing onto their mid-value spikes m while vertical frequency weights f pull on a horizontal balance rod',
    numerical: 'Compute the arithmetic mean of class intervals 0-10, 10-20, 20-30, 30-40, 40-50 with frequencies 4, 6, 10, 6, 4 showing columns CI, f, m, and f*m',
    defaultHookId: 'the_race',
  },
  {
    id: 'c9-pythagoras',
    classLevel: 'Class 9',
    subject: 'Compulsory Mathematics',
    unit: 'Geometry',
    title: 'Pythagoras theorem',
    visualMetaphor: 'Squares built on legs a and b pouring glowing liquid area cleanly to fill the rotated square c^2 on the hypotenuse',
    numerical: 'In a right triangle with ladder 13 m reaching wall height 12 m, find base distance and verify 5-12-13 right-angle check',
    defaultHookId: 'impossible_shape',
  },
  {
    id: 'c9-simultaneous-linear',
    classLevel: 'Class 9',
    subject: 'Compulsory Mathematics',
    unit: 'Algebra',
    title: 'Simultaneous linear equations (elimination & substitution)',
    visualMetaphor: 'Two crossing coordinate lines meeting at one glowing intersection point while parallel balance trays eliminate y cleanly',
    numerical: 'Solve 2x + 3y = 13 and 5x - 2y = 4 by elimination step-by-step, find x and y, and verify both equations',
    defaultHookId: 'real_nepal_scene',
  },

  // ---- Class 10 (11 topics, total 6 + 7 + 11 = 24 topics) ----
  {
    id: 'c10-indices-same-base',
    classLevel: 'Class 10',
    subject: 'Compulsory Mathematics',
    unit: 'Algebra',
    title: 'Indices equations (same base rule)',
    visualMetaphor: 'Exponential equation substituting t = 7^x into a sleek quadratic balance curve before matching bases back to x',
    numerical: 'Solve 7^x + 1/7^x = 50/7 completely (mixed fraction conversion, substitution t = 7^x, cross multiplication, mid-term split, zero product rule, same-base rule)',
    defaultHookId: 'hidden_number',
    durationHintSecLong: 360,
  },
  {
    id: 'c10-quadratic-factorisation',
    classLevel: 'Class 10',
    subject: 'Compulsory Mathematics',
    unit: 'Algebra',
    title: 'Quadratic equations (factorisation)',
    visualMetaphor: 'An upward parabola slicing the x-axis at its two zero-height roots synchronized with a splitting area rectangle',
    numerical: 'Solve 2x^2 - 7x + 3 = 0 by mid-term split and zero product rule, and solve a rectangular field word problem step-by-step',
    defaultHookId: 'countdown_challenge',
  },
  {
    id: 'c10-prob-replacement',
    classLevel: 'Class 10',
    subject: 'Compulsory Mathematics',
    unit: 'Probability',
    title: 'Probability: with and without replacement',
    visualMetaphor: 'Two side-by-side cloth bags with red and blue balls—left bag drops the drawn ball back in, right bag keeps it out so the denominator shrinks',
    numerical: 'From 5 red and 3 blue balls, draw 2 balls successively; compute P(same colour) both with replacement and without replacement',
    defaultHookId: 'predict_then_reveal',
  },
  {
    id: 'c10-prob-tree',
    classLevel: 'Class 10',
    subject: 'Compulsory Mathematics',
    unit: 'Probability',
    title: 'Probability tree diagrams',
    visualMetaphor: 'Branching glowing probability paths splitting from a single trunk where fraction weights multiply forward along paths and add vertically',
    numerical: 'Draw the complete 2-stage probability tree diagram for 4 white and 6 black balls drawn without replacement, find P(at least one white)',
    defaultHookId: 'predict_then_reveal',
  },
  {
    id: 'c10-sphere-orange',
    classLevel: 'Class 10',
    subject: 'Compulsory Mathematics',
    unit: 'Mensuration',
    title: 'Sphere surface area (orange peel)',
    visualMetaphor: 'A 3D bright orange sphere unpeeling curved strips onto four flat circle targets of exact radius r until all four circles fill up',
    numerical: 'Derive TSA = 4*pi*r^2 visually, then find TSA and hemisphere curved & total surface area for radius 7 cm (take pi = 22/7)',
    defaultHookId: 'impossible_shape',
  },
  {
    id: 'c10-quartiles',
    classLevel: 'Class 10',
    subject: 'Compulsory Mathematics',
    unit: 'Statistics',
    title: 'Quartiles and shortcut formula',
    visualMetaphor: 'Data ribbon folding cleanly at 25%, 50%, 75% into Q1, Q2, Q3 alongside a cumulative frequency ogive rising across class bars',
    numerical: 'From grouped marks 0-10, 10-20, 20-30, 30-40, 40-50 with f = 3, 5, 8, 6, 2 compute cf and apply Q1 = L + ((N/4 - cf)/f)*i step-by-step',
    defaultHookId: 'the_race',
  },
  {
    id: 'c10-ci-vs-si',
    classLevel: 'Class 10',
    subject: 'Compulsory Mathematics',
    unit: 'Arithmetic',
    title: 'Compound interest vs simple interest',
    visualMetaphor: 'Side-by-side staircase vs exponential bar stacks over Years 1, 2, 3 showing year-one interest earning bonus green interest on top',
    numerical: 'Compare SI and CI on Principal Rs 10000 at 10% per annum for 3 years, plus half-yearly compounding difference',
    defaultHookId: 'what_if',
  },
  {
    id: 'c10-locus',
    classLevel: 'Class 10',
    subject: 'Compulsory Mathematics',
    unit: 'Geometry',
    title: 'Locus',
    visualMetaphor: 'Glowing tracer dot sweeping out curves while a distance sensor proves equidistant path rules for perpendicular bisector and angle bisector',
    numerical: 'Construct and prove the locus of a point equidistant from two fixed points A and B and equidistant from intersecting lines AB and BC',
    defaultHookId: 'what_if',
  },
  {
    id: 'c10-circle-theorems',
    classLevel: 'Class 10',
    subject: 'Compulsory Mathematics',
    unit: 'Geometry',
    title: 'Circle theorems',
    visualMetaphor: 'Vertex point P gliding smoothly along the major arc while inscribed angle remains fixed at half the central angle at O',
    numerical: 'Demonstrate central angle = 2 * inscribed angle and opposite angles of a cyclic quadrilateral sum to 180°, then solve cyclic ABCD numerical',
    defaultHookId: 'what_if',
  },
  {
    id: 'c10-trig-heights',
    classLevel: 'Class 10',
    subject: 'Compulsory Mathematics',
    unit: 'Trigonometry',
    title: 'Trigonometric ratios and heights',
    visualMetaphor: 'A surveyor standing on level ground aiming a laser beam up at a tower or temple top, shifting elevation angle between 30° and 60°',
    numerical: 'From two points 20 m apart aligned on ground, angles of elevation to tower top are 30° and 60°; find tower height using tan ratios',
    defaultHookId: 'real_nepal_scene',
  },
  {
    id: 'c10-combined-solids',
    classLevel: 'Class 10',
    subject: 'Mensuration' === ('Mensuration' as string) ? 'Compulsory Mathematics' : 'Compulsory Mathematics',
    unit: 'Mensuration',
    title: 'Combined solids (cylinder, cone & hemisphere)',
    visualMetaphor: 'A colorful conical tent and temple spire separating smoothly to highlight only the exposed outer faces vs hidden join circle',
    numerical: 'Find the total outer surface area and volume of a cylinder of radius 7 cm and height 10 cm surmounted by a cone of slant height 25 cm',
    defaultHookId: 'common_mistake',
  },
];

export const NEPAL_CDC_TOPICS: CurriculumTopic[] = TOPIC_SEEDS.map((seed) => ({
  ...seed,
  durationHintSecQuick: 90,
  durationHintSecLong: seed.durationHintSecLong ?? 300,
  samplePrompt: buildQuickPrompt(seed),
  advancedPrompt: buildLongPrompt({
    ...seed,
    durationHintSecLong: seed.durationHintSecLong ?? 300,
  }),
}));

export const EXAMPLE_PROMPTS: ExamplePromptItem[] = [
  ...NEPAL_CDC_TOPICS.map((topic) => ({
    id: `quick-${topic.id}`,
    topicId: topic.id,
    label: `Quick · ${topic.classLevel.replace('Class ', 'C')}: ${topic.title}`,
    tier: 'basic' as const,
    classLevel: topic.classLevel,
    subject: topic.subject,
    topicTitle: topic.title,
    durationHintSec: topic.durationHintSecQuick,
    prompt: topic.samplePrompt,
  })),
  ...NEPAL_CDC_TOPICS.map((topic) => ({
    id: `long-${topic.id}`,
    topicId: topic.id,
    label: `Animo · ${topic.classLevel.replace('Class ', 'C')}: ${topic.title}`,
    tier: 'advanced' as const,
    classLevel: topic.classLevel,
    subject: topic.subject,
    topicTitle: topic.title,
    durationHintSec: topic.durationHintSecLong,
    prompt: topic.advancedPrompt,
  })),
];

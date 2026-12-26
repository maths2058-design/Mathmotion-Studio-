# Google AI Studio prompt: "Notebook Detail Engine" for MathMotion Studio (teacher-notebook level detail in every generated animation)

Paste everything below the line into Google AI Studio **inside the existing MathMotion Studio project**. It extends the earlier upgrade prompt (Studio Contract v2: `LessonScene`, no LaTeX, narrated `voiceover` blocks, Nepali + English). Attach `indices_numerical_full_lesson.py` as the structural reference, and attach the three photographs of the teacher's indices notebook pages as the **detail reference** (they define the target level of detail, see section 1).

---

## 0. How to work

Keep the current architecture (React + Vite + Express + IndexedDB + Gemini structured output). Do not rewrite. Add the features below in the order of section 11, keep every existing screen working, run `npm run lint` and `npm run build` after each section, and add tests (section 10). This applies to **every kind of numerical** (arithmetic, algebra, geometry, mensuration, trigonometry, statistics, probability, sets, coordinate geometry, matrices, vectors, transformation, sequences), not only indices. The indices numerical `7^x + 1/7^x = 7 1/7` is only the first golden test.

Standing taste (apply to all text the app produces):

- Nepali sentences with **technical terms in English** (numerator, denominator, whole number, bracket, term, sign, base, LCM, cross multiplication, mid-term split, zero product rule, same base rule ...).
- **Operations spoken in English:** plus, minus, multiplied by, divided by, over, equals, square, to the power. Never "बटा" or "भागिएको". Numbers in narration as **Nepali words**.
- **On-screen text in English, each line at most 40 characters**, written left to right, maths in a book-style font (built-in typesetter, no LaTeX/MathTex), palette roles only (works on dark and white), portrait and landscape.
- Slow, full, clear teaching. No hard length limit; a natural 5 to 8 minutes is fine. One single self-contained `.py` file per lesson.
- Always end with a clean exam-style written solution (Given, To find, Solution, Therefore) and an Exam Tip (exact notation names must be written, because incomplete names lose marks).

## 1. What the teacher's notebook shows (the target level of detail)

The three notebook pages solve `7^x + 1/7^x = 7 1/7` (class 10, indices). They are not just a list of lines. Around every line the teacher adds **thinking made visible**. Treat the following 16 "Detail Patterns" (D1 to D16) as the standard that every generated animation must reach. Each pattern has a name, a trigger, a visual and a narration.

| ID | Pattern (what the notebook does) | Trigger (when to use) | Visual in the animation |
|---|---|---|---|
| D1 | **Alternate form of the question** ("This question can also be given as 7^x + 7^-x = 7 1/7") | The question has an equivalent common form, or the same idea appears in the textbook in another shape | Boxed second form beside the original, a small note "I will explain why at the end" |
| D2 | **Reason at last** ("I will provide its reason at last", then the reason: reciprocal gets a negative power) | Whenever D1 is used, and for any step whose justification would interrupt the flow | Closing scene "Why this works": chain of equivalent forms with the rule named (for example `1 over 7^x = 7^(-x)`) |
| D3 | **Substitution announced and circled** ("Let 7^x = a") | Any repeated expression replaced by a letter | Pieces coloured in the question, the letter appears, the replaced pieces turn the same colour in the new line |
| D4 | **Shortcut formula in a side box** ("Shortcut to change a b/c to p/q form: a b/c = (a x c + b)/c") | Any mixed number, percent to fraction, unit conversion, and similar fast rules | Side card labelled SHORTCUT with the formula and one line of "use it like this" |
| D5 | **Bridge line** ("Here, a/1 + 1/a": the whole term is written as a fraction before adding) | A whole number or letter must be treated as a fraction, a bracket is hidden, or an invisible multiplication or power 1 exists | A small "Here," line that rewrites the term, with the invisible part highlighted (the `1` under `a`) |
| D6 | **Method note in words** ("LCM by cross multiply and multiply the denominators for the resultant denominator") | Every operation that has a procedure behind it | Arrows on the actual numbers (numerator times opposite denominator, denominators multiplied), plus a three-line caption of the procedure |
| D7 | **Circled equation with the operation named** ("Doing cross multiplication over equation") | Cross multiplication, transposing, squaring both sides, taking roots, applying a formula | The equation gets a rounded outline and cross arrows; the operation name is written beside it |
| D8 | **Plain-language explanation of an expansion** ("Distribute 7 by multiplying each binomial inside the brackets") | Distributive law, expansion, factorisation, removing brackets, identities | Arrows from the outside factor to each term inside the bracket; products appear under each arrow |
| D9 | **Standard form check** (`7a^2 - 50a + 7 = 0`, then which method follows) | Any time an equation is rearranged to a known standard form | A tag STANDARD FORM with a, b, c read out (a equals 7, b equals minus 50, c equals 7) |
| D10 | **Two methods side by side** (mid-term split on the left, Casio calculator steps on the right) | Whenever a second method exists (calculator, formula, graph, table, shortcut) | Split screen; the main method is solved fully; the second method is shown as steps and its result is checked against the main answer |
| D11 | **Factor-pair table with the sign rule** (49 gives 1 times 49, 7 times 7; "pick the pair whose sum is -50 and product is 49") | Mid-term split, trial of factors, HCF/LCM by listing, any "find two numbers such that" | A table of pairs with product ticked, sum computed per pair, wrong pairs greyed, the right pair highlighted, and a SIGN RULE note (product positive and sum negative means both negative) |
| D12 | **Calculator key sequence** ("Mode, 5, 3, then input coefficients") | Quadratic or simultaneous equations, statistics, tables, matrices, percentages | A key strip: each key appears in order (MODE, 5, 3, 7, =, -50, =, 7, =) and the displayed results (x1 equals 7, x2 equals 1 over 7) are shown. Computed by code, never typed |
| D13 | **Either / Or branches in two columns** (a minus 7 equals 0 on the left, 7a minus 1 equals 0 on the right, divider line) | Zero product rule, absolute values, plus-minus roots, cases | Vertical divider, both branches solved in parallel, same step names on both sides |
| D14 | **Rule reminder placed at the step** ("If bases are same we can equate powers on both sides") | Every named rule used | Rule banner under the line, with the rule written once in words and once as a formula |
| D15 | **Arrow from a result to its use** (arrow from the two answers to the explanation note) | Any result that needs a justification, a link between branches, or a back-reference to an earlier line | Curved arrow from the result to the note or to the earlier line it came from |
| D16 | **Teacher voice in the margin** (short comments in plain English) | Every step | One short margin note per step (at most three lines of 40 characters), narrated in full in Nepali + English |

Teaching order the notebook follows (the animation must follow it too): state the question (and its alternate form) -> substitute -> convert and combine -> operate with named procedure -> standard form -> choose the method (and show the second method) -> solve the factors -> branches -> go back to the original variable -> check -> reasons at last.

## 2. Data: extend the solver schema with annotations

Add these optional fields to `solverSchema`, the TypeScript types and `apiClient.ts` (old saved history must still open). Every field is produced by Gemini in the same call as the solution, so the animation never invents explanations.

```ts
type Annotation =
  | { kind: 'alt_form';     latex: string; reason_ref?: string }                 // D1
  | { kind: 'reason_last';  title: string; chain_latex: string[]; rule_name: string; rule_latex: string; narration: string } // D2
  | { kind: 'substitution'; replace_latex: string; letter: string; note: string }            // D3
  | { kind: 'shortcut';     name: string; formula_latex: string; use_line_latex: string; from_class: number } // D4
  | { kind: 'bridge';       before_latex: string; after_latex: string; hidden_part: string; note: string }      // D5
  | { kind: 'procedure';    name: string; steps: string[]; arrows: { from: string; to: string }[] }             // D6/D7/D8
  | { kind: 'standard_form';form: string; coefficients: Record<string, string> }                                // D9
  | { kind: 'second_method';name: string; steps: string[]; result_latex: string; matches_main: boolean }       // D10
  | { kind: 'factor_table'; target_product: string; target_sum: string; pairs: { a: string; b: string; sum: string; ok: boolean }[]; sign_rule: string } // D11
  | { kind: 'key_sequence'; device: string; keys: string[]; display: string[] }                                  // D12
  | { kind: 'branches';     left_latex: string[]; right_latex: string[]; names: string[] }                        // D13
  | { kind: 'rule_reminder';rule_name: string; words: string; formula_latex: string }                             // D14
  | { kind: 'link';         from_ref: string; to_ref: string; note: string }                                      // D15
  | { kind: 'margin_note';  text_en: string; narration: string };                                                 // D16

// per step
annotations?: Annotation[];            // in the order they should appear
// per document
detail_level?: 'standard' | 'notebook' | 'exam_revision';
alt_forms?: Annotation[];              // D1 items, shown at the start
reasons_last?: Annotation[];           // D2 items, shown at the end
second_methods?: Annotation[];         // D10 / D12 items, shown after the main method
teacher_notes?: { step: number; kind: Annotation['kind']; text: string }[];  // notes typed or imported by the teacher (section 8)
```

Rules for the solver prompt (add to `systemInstruction`):

1. **Detail budget.** In `notebook` level (default) every step must carry at least one `rule_reminder` (D14) and one `margin_note` (D16). Every substitution gets D3. Every mixed number, whole number treated as a fraction, hidden power 1 or hidden bracket gets D4/D5. Every operation that uses a procedure gets D6 or D7 or D8.
2. **Honest second method.** `second_methods` is only filled when a real second method exists. A calculator sequence (D12) must name the device (for example "Casio fx-991ES style") and is **checked by the verifier** (section 3); if the sequence cannot be checked, omit it rather than guess. Key names differ between models, so show the device name.
3. **Alternate form and reason (D1 and D2) always come as a pair:** if `alt_forms` is non-empty, `reasons_last` must contain the matching reason with the rule named and a chain of equal expressions, each step justified.
4. **Factor table (D11)** is mandatory for every mid-term split and every "find two numbers" step; list all factor pairs of the product, compute each sum, mark which pair works and say why the signs are what they are.
5. **Every annotation text is short and plain.** `margin_note.text_en` at most 3 lines of 40 characters; the `narration` carries the full explanation in Nepali + English following the taste rules. Run the narration linter (forbidden words, long sentences, Nepali terms for technical words) and re-ask once when it fails.
6. **Do not add decoration.** An annotation must explain something. If a step is trivial, give it only D14 and D16.

## 3. Verification must cover the annotations

Extend the deterministic verifier (mathjs/nerdamer plus Gemini code execution, from the upgrade prompt) to check:

- every `shortcut.use_line_latex` evaluates equal on both sides,
- every `bridge` pair is mathematically equal (for example `a` equals `a over 1`),
- every `factor_table.pairs[i].sum` equals `a + b`, exactly one pair has `ok: true` and its product and sum match the targets,
- every `key_sequence.display` result equals the solutions found by the main method (the solver computes the roots by code, then the keys and display are generated from the verified roots),
- every `reason_last.chain_latex` is a chain of equalities (evaluate numerically at random test values),
- `second_method.matches_main` is true.

If a check fails the annotation is dropped (not shown) and the "Detail Score" (section 7) shows what was removed. Never show an unverified annotation in the animation.

## 4. Manim components for the detail patterns

Extend the bundled engine `mm_engine.py` (the golden file already has `rule_card`, `line`, `mark`, `scratch`, `under`, `columns` and the cross-multiplication arrows; reuse and generalise them). Add these helpers, all using palette roles, no LaTeX, no hard-coded colours, and all sized from the frame (portrait or landscape):

```python
def circle_part(self, g, key=None, col="highlight")      # rounded outline around a tagged piece or a whole line (D3, D7)
def callout(self, text, anchor, side="right", col="muted") # margin note with a small connector (D16), text fitted to 40 chars per line
def shortcut_box(self, name, dsl_formula, use_dsl)        # side card SHORTCUT (D4)
def bridge_line(self, dsl_before, dsl_after, hidden_key)  # "Here," line with the hidden part highlighted (D5)
def procedure_arrows(self, g, pairs, labels)              # arrows over real numbers: cross, distribute, transpose (D6, D7, D8)
def standard_tag(self, form, coeffs)                      # STANDARD FORM tag with a, b, c read out (D9)
def method_split(self, left_title, right_title)           # returns the two panels for side-by-side methods (D10)
def factor_table(self, product, target_sum, pairs, sign_rule)  # table with ticks and greyed rows (D11)
def keypad_strip(self, device, keys, display)             # key sequence with the pressed key highlighted and a result display (D12)
def branches(self, left, right, names)                    # two columns with a divider and shared step labels (D13)
def rule_banner(self, name, words, dsl_formula)           # rule reminder under a line (D14)
def link_arrow(self, a, b, note)                          # curved arrow from a result to its note or earlier line (D15)
def why_chain(self, title, chain_dsl, rule_name, rule_dsl)# closing "Why this works" scene with justified equalities (D2)
def alt_form_box(self, dsl_original, dsl_alt)             # boxed alternate form beside the question (D1)
```

Animation rules for the detail layer:

- **Left to right, pen-like feel.** Text and maths are written with `Write` or `LaggedStart`; circles and arrows are drawn (`Create`) after the thing they point at is visible; margin notes fade in at the side with a short delay, never covering the working line.
- **Colour continuity.** The piece that changes carries one colour from the old line to the new line. Hidden parts (the invisible `1`, a bracket, a power 1) appear in the `alert` or `highlight` role first, then settle.
- **No overlap.** Every helper reserves space through the existing layout grid (fixed rows, `fitw`, 40-character lines). If a note would collide, the engine moves it to the free side or stacks it below; a build-time layout check (bounding boxes of all mobjects per scene, compared pairwise) must report overlaps in the Studio-ready report. Fix them before download.
- **Time follows narration.** Each annotation has its own narration inside the same `with self.voiceover(...)` block, in the order it appears. The `PLAN` entry for a block is at least the sum of its pieces so the animation never rushes.
- **Everything asserts.** Every number or equality shown has a Python `assert` generated from the verified data.

## 5. Scene recipe for a step (use for every step, in every topic)

1. **Announce** (caption plus narration): the operation in words, English operations ("अब cross multiplication गर्छौँ").
2. **Recall** (only the first time a rule appears): rule card with a worked example from the solution's `recall[].example`.
3. **Bridge** (D5) if something is hidden.
4. **Apply with arrows** (D6, D7, D8) on the real numbers of this question.
5. **Result line** with the changed part highlighted, appended to the step ledger (with step-number badge).
6. **Rule banner** (D14) and **margin note** (D16).
7. **Common mistake** alert card when `common_mistake` exists and the step is a known trap.
8. **Link arrow** (D15) when the result is used later.

At the end of the main method:

9. **Second method panel** (D10, D12) and the comparison "both give the same answer".
10. **Back to the original variable**, branches (D13), substitution check.
11. **Why this works** (D2) for every alternate form (D1).
12. **Clean written solution** (Given, To find, Solution with rule names, Therefore), then **Exam Tip**.

## 6. Topic playbooks (so it works for all numericals, not only indices)

For each topic, `notebook` level requires the patterns in the table; the solver must also fill the topic-specific content named in the last column.

| Topic | Required patterns | Topic-specific detail the app must produce |
|---|---|---|
| Arithmetic: percent, profit and loss, discount, VAT, commission | D4 D5 D6 D14 D16 D12 | Shortcut formulas (percent to fraction), bridge "x percent equals x over 100", unit table, step "convert, then multiply"; calculator keys for percent; clear table of cost, marked price, selling price |
| Compound interest, depreciation, population growth | D4 D6 D10 D12 D14 | Year-by-year table (amount at start, interest, amount at end) as the second method beside the formula `A = P(1 + r/100)^n`; calculator key sequence; reason "why the power is n" at last |
| Algebra: linear, simultaneous, quadratic, inequalities | D3 D6 D7 D9 D10 D11 D13 | Standard-form tag; elimination or substitution as method A and calculator (Mode 5 1 / 5 3) as method B; factor table; either/or branches; sign rule |
| Indices and surds | D1 D2 D3 D4 D5 D14 | Alternate forms (negative exponent, root form), base-equating rule banner, reason at last (as in the notebook) |
| Factorisation, HCF/LCM, algebraic fractions | D4 D5 D6 D8 D11 | Factor tree or table; common-factor arrows; bridge for hidden 1 and hidden brackets |
| Sequence and series | D4 D5 D10 D12 | Term list table; formula for `t_n` and `S_n` as shortcuts; calculator table mode as method B |
| Sets | D5 D6 D14 | Venn diagram built step by step (regions numbered), set-notation reminder (union, intersection, complement) with the exact symbol names; word-problem to equation bridge |
| Geometry: lines, angles, triangles, circles, congruence, similarity | D5 D14 D15 D16 | Figure drawn step by step with labelled points; every angle fact named exactly ("alternate angles", "vertically opposite angles", "angles in the same segment"); reason column shown beside each line (the theorem name next to the equation); link arrows from the figure to the equation; the Exam Tip repeats the exact theorem names |
| Mensuration (area, volume, surface area) | D4 D5 D6 D12 | Formula card with a labelled picture of the solid; unit tracker (cm, cm squared, cm cubed); step "substitute with units"; calculator key sequence for pi and powers; combined solids split into parts |
| Trigonometry | D4 D5 D14 D15 | Right triangle labelled (opposite, adjacent, hypotenuse) from the chosen angle; ratio mnemonic card; identity proofs line by line with the identity named; calculator keys with degree mode |
| Coordinate geometry and vectors | D4 D5 D6 D14 | Points plotted on a grid; formula card (distance, midpoint, section, slope); substitution with brackets shown (bridge for negative numbers) |
| Statistics | D4 D6 D10 D12 | Frequency table built row by row (class, frequency, midpoint, cumulative or f times x); formula shortcut for mean, median, mode, quartiles; calculator STAT mode steps as method B; ogive or histogram drawn |
| Probability | D5 D6 D14 | Sample space listing, tree diagram built branch by branch, formula card, bridge "at least one equals one minus none" |
| Matrices | D4 D6 D12 | Matrix drawn with brackets; dimension check; calculator matrix mode as method B |
| Transformation | D5 D14 D15 | Grid with object and image; each point mapped with an arrow; rule written in words and symbols |

If a topic needs a visual primitive the engine lacks (Venn, tree, number line, figure), build it in the engine with the same rules (palette roles, 40-character labels, no LaTeX), and add it to the Studio-ready checks.

## 7. Detail Score and UI

- Compute a **Detail Score** (0 to 100) per lesson: points for each required pattern present and verified, for narration per annotation, for recall with example, for the clean solution, for the Exam Tip, for no overlap in the layout check. Show it as a bar on the Manim Studio screen with a list "Missing: D10 second method, D2 reason at last" and one-tap **"Add this detail"** buttons that ask Gemini to fill only that annotation (verified as in section 3).
- **Detail level selector:** Standard (hook, steps, answer), **Notebook (default, all required patterns)**, Exam revision (formula, key steps, clean solution, Exam Tip, short). Show estimated video length for each level before generating.
- **Pattern toggles** (advanced): the teacher can switch each pattern D1 to D16 on or off per lesson.
- **Annotation timeline:** a strip under the scene list showing where each annotation appears, with drag to reorder and a speaker icon to hear the narration for that annotation.
- **Studio-ready gate:** downloading the `.py` is allowed at any score, but the report states the score and any removed (unverified) annotation.

## 8. Notebook import (learn from the teacher's own pages)

Teachers already write lessons like the three attached pages. Add **"Import from my notebook photo"**:

1. Upload one to six photos or PDF pages in order. Use the existing recognise endpoint with a new prompt: read the main question, every working line, **and every annotation** (circled parts, arrows, side boxes, margin words, two-column methods, calculator notes), with approximate positions.
2. Return `teacher_notes` and `annotations` mapped to the 16 patterns. Keep the teacher's own wording where it is good English (shorten to 40-character on-screen lines, never change the maths), flag unreadable words and ask the user to confirm (editable rendered preview).
3. Merge: the verified solver solution is the base; the teacher's annotations are added or replace the AI ones for the same step; the app shows a diff "kept your note, added D11 factor table".
4. **Teacher's Pen:** an "Add my note" button on every step to type a margin note, a shortcut, an alternate form or a "reason at last". It is stored in `teacher_notes`, narrated in the lesson, and reused for the next lesson of the same chapter as a suggestion.

Expected result for the attached pages (use as an acceptance test): the import must produce at least these items: D1 alternate form `7^x + 7^(-x) = 7 1/7` with `reason_last`; D3 `7^x = a`; D4 `a b/c = (a x c + b)/c`; D5 `a/1 + 1/a`; D6 "LCM by cross multiply, multiply the denominators"; D7 cross multiplication over the equation; D8 "distribute 7 to each term inside the brackets"; D9 `7a^2 - 50a + 7 = 0`; D10 with mid-term split (left) and Casio steps `MODE, 5, 3, coefficients` (right); D11 factor table for 49 with pairs (1, 49) and (7, 7) and the sign rule; D13 either/or branches (`a - 7 = 0` and `7a - 1 = 0`); D14 "if bases are same, equate the powers"; D15 arrows between the two answers and the reason; D2 the reciprocal reason `1/7 = 1/7^1 = 7^(-1)`.

## 9. Narration for the detail layer

Each pattern has a narration template in the taste (examples, not fixed text; the model must adapt them to the numbers):

- D1: "यो question यसरी पनि दिइन्छ: सात to the power x plus सात to the power minus x, equals सात and एक over सात। यसको reason हामी अन्त्यमा हेर्छौँ।"
- D4: "Shortcut: mixed fraction लाई improper बनाउन, whole number multiplied by denominator, plus numerator, over denominator।"
- D5: "यहाँ a लाई a over एक लेखौँ। denominator एक देखिँदैन तर हुन्छ।"
- D6: "LCM निकाल्न cross multiply गर्छौँ: numerator लाई उल्टो denominator सँग multiplied by। अनि denominators multiplied by गरेर नयाँ denominator।"
- D8: "बाहिरको सात लाई bracket भित्रका हरेक term सँग multiplied by गर्छौँ।"
- D11: "Product उनन्चास, sum minus पचास। factor pairs: एक र उनन्चास, सात र सात। product positive र sum negative भए, दुवै number negative हुन्छन्।"
- D12: "Calculator मा MODE, पाँच, तीन थिच्नुहोस्। अनि coefficients सात, minus पचास, सात राख्नुहोस्। answer आउँछ: x एक equals सात, x दुई equals एक over सात।"
- D13: "अब either-or: एउटा factor शून्य हुनुपर्छ। बायाँ तर्फ a minus सात equals शून्य, दायाँ तर्फ सात a minus एक equals शून्य।" (Use "left" and "right" in English if preferred by the taste profile.)
- D2: "अब reason: एक over सात to the power x लाई negative exponent rule ले सात to the power minus x लेख्न सकिन्छ। त्यसैले दुवै form बराबर हुन्छन्।"

All narration goes through the linter (no "बटा", "भागिएको", no Nepali words for numerator, denominator, bracket, term, sign, base) and uses Nepali number words.

## 10. Tests and quality gates

- Unit tests for: each Annotation validator (section 3), `latexToDsl` for the shapes used by D4 to D12, factor-pair generation, key-sequence generation from verified roots, the Detail Score calculation, and the narration linter.
- Golden tests (the generated lesson must reach Detail Score 90 or more, pass the static checks and the layout-overlap check in dark and white themes, portrait and landscape): (1) `7^x + 1/7^x = 7 1/7`; (2) a quadratic by factorisation, `x^2 - 5x + 6 = 0`; (3) simultaneous equations by elimination; (4) compound interest for 3 years; (5) an angle problem with parallel lines and a transversal; (6) a mean by direct method with a frequency table; (7) a probability tree for two draws without replacement; (8) a volume of a combined solid.
- The Studio-ready report lists: forbidden constructs (`MathTex`, hex colours), on-screen lines over 40 characters, overlaps, missing patterns, unverified annotations removed, narration lint, voiceover block count equals scene count.

## 11. Order of work and acceptance checks

1. Section 2 schema and types, solver prompt, annotation validators and verification (section 3). Check: the indices numerical returns D1 to D16 content that passes the verifier.
2. Section 4 engine helpers and the scene recipe (section 5) in the generator. Check: the generated `.py` for the indices numerical contains every pattern in order and passes the layout check.
3. Narration (section 9) and the linter. Check: every annotation has narration; no forbidden words.
4. Topic playbooks (section 6), starting with algebra, then arithmetic, geometry, statistics, probability, mensuration. Check: golden tests 2 to 8.
5. Detail Score, UI and "Add this detail" (section 7).
6. Notebook import and Teacher's Pen (section 8). Check: the three attached pages import to the expected items.
7. Tests (section 10) and final report.

Keep demo data working so the app can be tried before a Gemini key is added.

## 12. Output now

Apply the changes to the existing project section by section and finish with a short summary: files changed, new files, new annotation types, how the Detail Score is calculated, what is verified by code and what is only AI-checked, how to run the golden tests, and anything you could not complete.

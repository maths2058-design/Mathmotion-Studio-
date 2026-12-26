# Prompt: Compound Interest — Storytelling Concept + Formula + Shortcut Series (Manim, 7 short parts)

> This is my request, written out in full. Read it completely before writing any code.
> **Do not write code yet. First confirm this prompt (list anything you disagree with or want to change), then wait for me to say "go part 1".**

---

## 1. Who I am and what I want
I am a maths teacher in Nepal. I make Manim animations for my students (CDC Nepal, SEE, **Class 10 Compulsory Mathematics, Unit: Arithmetic, Compound Interest**, with the same ideas useful for Class 9 and 10). There are not enough videos online that teach the *concept* and the *formulas with logic and shortcuts / short tricks*. I want my students to learn something new from these animations, not just copy formulas.

My taste (you already know it): 3Blue1Brown + Animo Studio style, visual first, slow, full and clear, a strong opening that catches attention, every step shown, no overlaps, nothing cramped.

## 2. The series: 7 parts, each 2 to 2.5 minutes (never more than 2.5 minutes)
One story runs through all parts, so the parts feel like one lesson. Each part is a **single, self-contained `.py` file** that can be rendered alone. Each part ends with a one-line teaser of the next part and begins with a one-line recall of the previous one.

**The story.** Two cousins in Pokhara, **Asha** and **Bikash**, each receive Rs ten thousand from their grandmother at the same time. Asha puts it in a bank that pays *simple* interest, and Bikash puts it in a cooperative that pays *compound* interest, both at ten percent a year. Three years later Bikash has more money, and nobody told him why. The parts uncover why, using their two savings books as the visual (two bar stacks that grow side by side).

| Part | Title (on screen, max 30 chars) | What it must teach |
|---|---|---|
| 1 | Why Bikash Got More | Story hook; where compound interest is used in real life (bank/cooperative savings, loans, fixed deposit, EMI/loan growth, population growth, depreciation); simple vs compound, year by year, with growing bars; the idea "interest on interest" |
| 2 | Year One Is the Same | Why in the **first year** simple interest = compound interest (show both are one thousand); the formula for **compound amount** and **compound interest**, built logically year by year (not just stated): A = P(1 + R/100)^T and CI = A − P; difference between SI and CI after 3 years |
| 3 | Half-Yearly Compounding | Concept: interest added every six months; why the rate is **halved** and the time is **doubled**; logical proof from two half-year steps; formula A = P(1 + R/200)^(2T); worked example |
| 4 | Quarterly Compounding | Concept: interest added every three months; why the rate is divided by **four** and the time multiplied by **four**; logical proof from four quarter steps; formula A = P(1 + R/400)^(4T); then the pattern for any "n times a year" |
| 5 | When to Use Which Formula | A decision map: "compounded yearly / half-yearly / quarterly / not stated"; how to read the question (key words), the logic of each formula in one picture, common traps (using R instead of R/2, forgetting to double T) |
| 6 | Different Rates Each Year | Concept: when the rate changes year by year, you cannot use one power; multiply the growth factors: A = P(1 + R1/100)(1 + R2/100)(1 + R3/100); logic from year-by-year steps; worked example; also when the rate differs between half-years |
| 7 | Years and Months Together + Shortcuts | When time is, for example, 2 years 6 months: compound for the whole years, then simple interest for the extra months on the new amount; formula and logic; then the **short tricks**: difference CI − SI for two years = PR²/10000 and for three years = PR²(300 + R)/1000000, with proof and a quick check; final recap card and exam tips |

If it would help, you may suggest moving content between parts, but keep every part at most 2.5 minutes and keep all my topics.

## 3. Numbers to use (I have checked them; reuse them so all parts agree)
- **Story numbers:** P = Rs 10,000, R = 10% per year.
  - Year by year (compound): 11,000 → 12,100 → 13,310. Simple interest after 3 years = Rs 3,000, compound interest = Rs 3,310, difference = Rs 310.
  - First year: SI = CI = Rs 1,000.
- **Half-yearly:** P = 10,000, R = 10%, 1 year → A = 10,000 × (1.05)² = 11,025, CI = 1,025 (yearly gives 1,000). Show that the extra Rs 25 is interest on interest in the second half-year.
- **Quarterly:** P = 10,000, R = 12%, 1 year → A = 10,000 × (1.03)⁴ = 11,255.09 (rounded to the nearest paisa), CI = 1,255.09 (yearly gives 1,200).
- **Different rates:** P = 10,000, rates 10% then 20% → A = 10,000 × 1.1 × 1.2 = 13,200, CI = 3,200.
- **Years and months:** P = 10,000, R = 10%, 2 years 6 months → after 2 years A = 12,100, then SI for six months on 12,100 = 12,100 × 10 × (1/2) / 100 = 605, so A = 12,705, CI = 2,705.
- **Shortcut check:** P = 10,000, R = 10%: two-year difference = 10,000 × 100/10,000 = Rs 100; three-year difference = 10,000 × 100 × 310 / 1,000,000 = Rs 310 (matches the story).
- **Every number on screen and in the narration must be computed in Python from variables** (P, R, T …), never typed by hand, and checked with an `assert` against the values above.

## 4. Voice-over rules (strict)
- Natural, warm, everyday Nepali sentences, like a teacher explaining slowly to Class 10.
- **All technical terms and operations in English**: principal, rate, time, amount, interest, simple interest, compound interest, compound amount, half-yearly, quarterly, per annum, formula, plus, minus, multiplied by, divided by, over, equals, square, cube, to the power, bracket, term, whole number, per cent. No Hindi words. Never use "बटा" or "भागिएको". No Sanskritised words for these terms.
- **Every number is written and spoken as English words in Latin letters** (ten thousand, eleven thousand, one point zero five, three over four, twelve percent). No digits and no Nepali number words in the voice-over text.
- The animation must slow down or speed up to **match each voice-over block** (two-sided `fit_block` and `sync_end`, as in my delivered `indices_numerical_full_lesson.py`).
- Sample style (for tone only):
  - "अब Bikash को saving book हेरौँ। पहिलो year मा interest ten thousand को ten percent, त्यसैले one thousand।"
  - "दोस्रो year मा principal फेरिन्छ: अब eleven thousand मा interest लाग्छ। यसैलाई interest on interest भनिन्छ।"

## 5. On-screen rules
- **No subtitles. Never show the narration as text.** Only maths, short labels and step titles, English, maximum 40 characters per line and 6 words.
- **Font = the same style as 3Blue1Brown, for numbers AND for all text.** 3Blue1Brown uses the Computer Modern serif family (the classic LaTeX look). So every `Text` on screen (numbers, formulas, labels, titles, step titles, card headings, "Part N of seven") uses the Computer Modern look, never a sans-serif font anywhere.
  - Use the font picked at run time by `_pick_math_font()` and pass `font=MATH_FONT` on **every** `Text`, including titles and labels (not only on formulas). Never write a literal font name in the code.
  - Preference order for the probe: **Latin Modern Roman** (the Computer Modern look, installed on the Studio server), then CMU Serif, STIX Two Text, Liberation Serif, Noto Serif, DejaVu Serif. Only fonts really installed are chosen (so no font-warning flood).
  - Print one line at start, `FONT: <name chosen>`, so I can see in the render log which font was used. If it is not a Computer Modern family font, say so in your reply.
  - Like 3Blue1Brown, write variables and letters (P, R, T, A, x) in **italic** and numbers and units upright; keep one weight (regular) for formulas and use bold only for titles and the answer.
  - Maths is written left to right. **No LaTeX / MathTex / Tex.** Use my small maths typesetter ("engine": stacked fractions, powers, coloured parts, boxes) as in the indices lesson, drawing everything with that same font.
- Colours only from palette roles (`text, given, asked, answer, highlight, muted, card_fill, alert, light`), so it works on both **white and dark** palettes. Keep one consistent colour code across the series: Principal = one colour, Rate = another, Time = another, Interest = highlight, Amount/Answer = answer colour.
- **Both orientations:** portrait 9:16 and landscape 16:9, with the portrait frame guarded by `config.frame_width/height`. Nothing overlaps; everything stays inside safe margins; the figure fills the canvas generously (no tiny cluster in the middle).
- The **watermark "@math's stuff by Prem sir"** is added automatically by the app (small, bottom-right, floating to top-left). Do **not** draw it yourself. Leave its corners clear.
- Keep the **first second moving** and never start with a title card.

## 6. How every part must begin: the focus-catcher (first 8–12 seconds)
Start with a moving picture, plant one short spoken question, then show the title. Use a different hook in each part, for example:
1. Two bar stacks race and one overtakes the other: "दुवैले same रकम राखे, same rate। तर किन Bikash अगाडि?"
2. A Rs 1,000 coin splits in two: "पहिलो year मा किन दुवै same हुन्छ?"
3. A clock face cuts the year in two halves: "Interest ६ महिनामा थपियो भने के हुन्छ?" (say the number as English words in the script)
4. A year cut into four: "Interest हरेक quarter मा थपियो भने?"
5. A wrong answer with a red cross, the common mistake of using R instead of R by two: "यो student ले कहाँ अङ्क गुमायो?"
6. A rate that changes like a thermometer: "Rate हरेक year फरक भए one power चल्छ?"
7. A countdown ring: "दश सेकेन्ड: two years six months को interest कसरी निकाल्ने?"
Then: title card (max 30 characters), a thin progress strip "Part N of seven".

## 7. Teaching order inside each part (my notebook method)
Recall the idea or formula with a **small worked example first**, then use it → every step shown slowly with arrows, highlights and the named operation → a short **why this works** picture → for numericals, a clean exam-style written solution (**Given / To find / Solution / Therefore**) → one **Exam Tip** (a common mark-losing mistake) → a one-line teaser of the next part. Formulas appear as cards that stay visible while they are used. Logical proofs are built from pictures (year by year, half by half, quarter by quarter), never just stated.

## 8. Technical contract for the code (for my app, Manim CE 0.22.1)
- Font: all `Text` objects (numbers and words alike) use `font=MATH_FONT`; the code prints `FONT: <name>` once. Header: `from manim import *`, `import numpy as np`, `from cdc_math_lib import *`. One scene class per file, named `CompoundInterestPart1` … `CompoundInterestPart7` (subclass the Studio's `LessonScene` or `VoiceoverScene` as in my delivered files).
- Top of file constants, no `os`, `sys`, `subprocess`, `open`, `eval`, `exec` or `environ` anywhere: `MM_PART = ""`, `MM_MATH_FONT = ""`, `SPEED = 1.0`, `PLAN = {...}`, `PART_BLOCKS = {...}`, runtime `_pick_math_font()` and `MATH_FONT`, `_want(self, i)`.
- Every `with self.voiceover(text=...) as tr:` block calls `self.fit_block(tr, i)` first and `self.sync_end()` last. Narration text goes in a plain string or a parenthesised group of string literals (no function calls inside `text=`), so the Studio can read it per block.
- Between 5 and 8 voice-over blocks per part, each about 15–25 seconds of speech. Use `self.clear()` / FadeOut between blocks so nothing piles up.
- Performance: group objects in a `VGroup`; no animations created in Python loops; text under 40 characters per line; keep the object count of each block under about 45; cache repeated `Text`.
- Passes my Studio syntax check and static check; palette roles only; both orientations.
- **Test before sending:** render each part at low resolution (540×960 and 960×540, 12 fps), look at contact-sheet frames for overlaps, run the static check, and print estimated narration durations to show the part is under 2.5 minutes. State clearly what you could not test (real TTS durations, full-resolution renders).

## 9. How to work, and what to do if you run out of room
- Work **one part at a time**, in order, and deliver each part as soon as it is finished (file + a 3-line summary: runtime, what it teaches, the numbers used).
- **If you hit your limit, stop immediately** after the last complete part and tell me which part is next. Never send a half-written file. I will restart you and say "continue from part N". When I restart, reuse the same story, numbers, colour codes, helper functions (copy the shared engine into each part so each stays single-file) and style.
- Work hard on the animation quality: smooth, purposeful motion, ValueTracker-driven growth bars, arrows that show *interest on interest*, formulas that visibly "build" from pictures. This is the part my students will remember.
- Keep a short running log at the end of each reply: *Done / Next / Open questions*.

## 10. What I want you to reply with now
1. Confirm you understood, in five lines.
2. Show the final 7-part plan with a time budget per voice-over block (seconds) and the hook for each part.
3. List anything in this prompt that is mathematically unclear, plus any improvement you suggest (for example the "n times a year" generalisation in part 4).
4. Then wait for my "go part 1".

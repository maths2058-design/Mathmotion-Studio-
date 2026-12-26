# MathMotion Studio — Update v6: English-word numbers, no English subtitles, Vibe Coding box, watermark, amazing default prompts

> Paste this whole file into Google AI Studio (Build mode).
> Based on reading the latest source (`mathmotion-studio_2.zip`). File names and line numbers below are from that version.
> **Keep everything that already works.** Make only the changes listed. When done, report PASS/FAIL for each item in the acceptance checklist at the end.

What I found in the source that shapes this update:
- All the "default prompt" lists are **empty arrays**: `EXAMPLE_PROMPTS`, `NEPAL_CDC_TOPICS` (`src/App.tsx` ~line 128) and `CREATOR_TEMPLATES` (`src/components/CreatorGallerySection.tsx`). The placeholder text says "tap a 3Blue1Brown / Animo preset below", but there is nothing to tap.
- Gemini is already used on the server (`server/geminiService.ts`), but the only place a teacher can chat-edit the code is the **Python Code tab** ("AI Edit" box, `App.tsx` ~4051). There is nothing next to the description box where the idea is typed.
- The number rule "numbers as Nepali words" is written in 4 places in `geminiService.ts` (lines ~514, 581, 3076 and the lint `lintNepaliEnglishNarration`).
- There is a "Follow Math's Stuff" outro (`MathStuffOutroScene`, `cdc_math_lib.py` ~994) but **no watermark** in the lesson scenes.
- `GENERATION_SYSTEM_INSTRUCTION` rule 10 limits a video to "<= 38 play calls and <= 90 seconds unless durationSec > 90". This fights the teacher's wish for natural 5–8 minute lessons. Rule 4 only says "open with an intriguing hook" with no structure.

---

## 1. Numbers are narrated as English words (Latin letters)

**My reading of the request:** every number in the *voice-over script* is written in English letters as English words ("seven", "forty nine", "three over five"), not in Nepali words (सात) and not as digits. Technical terms and operations stay English as before. If you meant something else, change one constant: `NUMBER_SPEECH_STYLE` in `shared/teachingRules.ts` (`'english_words'` | `'nepali_words'`, default `'english_words'`).

Changes:
1. **Prompts.** In `server/geminiService.ts` replace the four places that say "numbers as Nepali words" / "Use Nepali words for numbers (एक, दुई, सात, उनन्चास, पचास...)" with: *"Write every number as English words in Latin letters (one, two, seven, forty nine, fifty, three over five, point five, minus seven). Never use digits and never use Nepali number words in the narration."* Do this through one shared constant (create `shared/teachingRules.ts` and import it, so the rule lives in one place).
2. **Safety net at speech time.** In `server/nepaliTtsPronunciation.ts`, `normalizeTextForTts()` must convert any digits that still reach the voice into English words **before** the other rules run:
   - `49` → `forty nine`, `2083` → `two thousand eighty three`, `0.5` → `zero point five`, `-7` → `minus seven`, `3/5` → `three over five`, `25%` → `twenty five percent`, `Rs 500` → `rupees five hundred`, `7^2` → `seven square`, `7^x` → `seven to the power x`, `45°` → `forty five degrees`.
   - Do the same for **Nepali number words** left over from older scripts (एक, दुई, तीन … सय, हजार, उनन्चास, पचास): map them to English words (0–100 plus सय/हजार). This repairs old projects automatically.
   - Apply this to both the English and the Nepali language path (today the English path returns early at the top of the function).
3. **Pronunciation mode.** Edge `ne-NP` and gTTS may read Latin words like "seven" with a strange accent. Add a setting `ttsNumberMode`: `'latin'` (default: send "seven" as is) or `'devanagari_phonetic'` (send सेभेन, फोर्टी नाइन … only to the TTS engine; the script and the on-screen text stay in Latin). Add a **"Test number voice"** button in the Voice settings that speaks "seven plus forty nine equals fifty six, three over five" in both modes so the teacher can pick by ear.
4. **Lint.** In `lintNepaliEnglishNarration`, flag (a) any digit and (b) any Nepali number word in narration, with a one-click **Fix** that applies step 2. The on-screen maths text keeps digits: only the *speech* changes.
5. **Timing.** English number words are longer to speak than digits. The duration estimate (`wordsPerSec` ~line 574) must be measured on the converted text, and `extractBlockVoiceoversFromCode` must produce the same normalised text that the Python side looks up in `voiceover_durations`.

---

## 2. No English subtitles burned into the video

The video must never show the narration as subtitle lines. Only maths and short labels appear on screen.

1. **Prompts.** Add to the generation rules (`GENERATION_SYSTEM_INSTRUCTION`, `suggestAnimoPrompt`, `refineManimAnimation`, `editSceneWithAi`): *"Never show the narration or subtitles on the video. On-screen text is limited to maths, labels, step titles (max 40 characters, max 6 words) and formula/rule cards. Never copy a spoken sentence onto the screen."*
2. **Static check.** In `shared/manimStaticCheck.ts` add a warning `subtitle_like_text`: a `Text(...)` string of more than 6 words that has ≥ 60% word overlap with any `with self.voiceover(text=...)` string, or any `Text` created inside a `caption` zone that is a full sentence. Offer **Fix with Generator**: shorten it to a label.
3. **Never burn captions in.** Rendering and the final ffmpeg mux must not use `subtitles=`, `drawtext` or `-vf subtitles`. If the earlier "captions" idea is implemented, captions are a **separate `.vtt` download only** and are off by default.
4. **Preview page.** The narration transcript under the player (`VideoPreviewStage.tsx` ~line 1410) becomes a collapsed "Voice-over script (for the teacher)" section, closed by default. It is never drawn over the video.

---

## 3. Gemini "Vibe Coding" box right next to the animation description

Goal: the teacher types an idea, sees code and a preview, then keeps talking to Gemini ("make the hook bigger", "slow the factor step", "add a number line") **without leaving that page**.

**Where:** directly under the description `<textarea id="animation-prompt">` in `src/App.tsx` (~line 2820), inside the same card. Move the logic of the existing "AI Edit" box (`handleRunAiCodeEditAndCheck`, `aiCodeInstruction`, `runningAiCodeEdit`) into a reusable component `src/components/VibeCodingPanel.tsx` and use it in **both** places (here and in the Python Code tab).

**Behaviour:**
1. **Before any code exists** (only a description): the box is labelled **"Talk to Gemini about this idea"**. Gemini answers with improvements to the *description* (calls the existing `/api/prompts/suggest-animo` logic) and each answer has **Use this prompt**. Quick chips: *Add a focus-catching hook*, *Make it slower and fuller*, *Add exam-style solution*, *Add a worked recall example*.
2. **After code exists**: the label becomes **"Vibe code this animation"**. Each message goes to a new route `POST /api/vibe/edit` with `{ code, instruction, history[last 6], palette, orientation, chapterContext }` and returns `{ patchedCode, summary, changedBlocks[], risks[] }`.
   - Use the **surgical edit** rule already in `fixGeneratedManimCode` (~line 1070: "preserve every helper, construct step, animation, colour, layout, timing, text string"). Ask Gemini for a **unified diff or a list of `{startLine, endLine, replacement}`** and apply it on the server; never accept a whole-file rewrite shorter than 80% of the original.
   - Run the result through `validatePythonSecurity`, `runExtendedStaticCheck` and `analyzeManimSegments`. If it fails, silently ask Gemini once to repair, then show the problem in plain words.
3. **Show what changed:** a short summary ("Changed block 6 and 7: slower cross-multiplication, added highlight on LCM") and a small before/after diff the teacher can expand.
4. **Undo / redo and history:** keep the last 20 versions in IndexedDB (not only memory). Buttons **Undo**, **Redo**, **Compare**.
5. **Fast preview of only the touched part:** after an edit, offer **"Preview changed chapter"**, which renders only the chapters containing `changedBlocks` using the existing chapter route at 360p/480p, not the whole lesson.
6. **Voice-only vs picture edits:** two toggles, *Edit picture* and *Edit voice-over only* (keeps code, rewrites only `voiceover(text=...)` strings, then re-runs the narration lint of section 1).
7. **Speaking the instruction:** a microphone button using the browser Web Speech API (`ne-NP` or `en-US`, fall back gracefully if unsupported). Typing is always available.
8. **Model choice and cost:** a small selector *Fast (Flash)* / *Careful (Pro)*, default Fast. Show tokens used for the session. Never send the API key to the browser; keep all Gemini calls on the server.
9. Disable the box while a render is running, and show "Edits will apply after the render" if the teacher types anyway.
10. **Mobile:** the box must be usable on a phone: single column, ≥ 44px buttons, no hidden horizontal scroll.

---

## 4. Watermark: "@math's stuff by Prem sir"

Small, like a YouTuber watermark: bottom-right corner, and every so often it glides to the top-left corner, stays a few seconds, then returns.

**Implementation (Python, in `manim_helpers/cdc_math_lib.py`):**
1. Add `WATERMARK_DEFAULT_TEXT = "@math's stuff by Prem sir"`.
2. Add `class MathStuffWatermark(VGroup)` plus `_mm_install_watermark(scene, text, ...)`, called from `_mm_install_visual_regulators` (new keyword args below, ignored when absent so older calls still work).
3. Look and size:
   - One `Text` (use `MATH_FONT`/default font, no LaTeX), height ≈ **2.4% of frame height** (about `font_size` 15–18 at 1080p), colour = palette `muted`, opacity **0.55** (so it is visible but never distracting; on dark palettes use `#F4F6F8` at 0.5).
   - Add a very faint rounded dark/white backing (opacity 0.12) only if the text sits over a busy area. Keep it simple: no backing by default.
4. Position (never over the lesson content):
   - **Landscape 16:9:** resting corner = bottom-right, 0.28 units from the edges.
   - **Portrait 9:16:** bottom-right but **raised 8% of the frame height** (phone apps cover the very bottom) and 0.25 from the right; top-left spot is 6% below the top.
5. Motion (uses an updater with accumulated `dt`, so it works during `play` and `wait`, and is independent of voice sync):
   - Rest at bottom-right for **28 s**, glide to top-left in **1.6 s** (`smooth`), stay **7 s**, glide back in 1.6 s, repeat.
   - Add `watermark_phase_sec`: in Chapter mode the server passes the sum of the estimated durations of all earlier chapters so the cycle continues instead of restarting for each chapter.
6. Must-have details:
   - Always on top: `scene.add_foreground_mobject(wm)` (for `ThreeDScene` use `add_fixed_in_frame_mobjects`).
   - It must survive `self.clear()`, `FadeOut(*self.mobjects)` and `Scene.remove(...)`: wrap `Scene.clear` to re-add it, and exclude it from `self.mobjects` loops used by the helpers (give it the attribute `_mm_is_watermark = True` and skip it in `find_mobject_overlaps`, `fit_to_frame`, and the safe-margin clamp).
   - Not shown in the branded outro (`MathStuffOutroScene`) or in the first 1.0 s of the video (so the hook starts clean).
   - Hidden if the text is empty or the setting is off.
7. **Settings (Video Settings panel in `App.tsx`)**, saved with the project and sent to the server:
   - Toggle **Watermark** (default ON), text field (default `@math's stuff by Prem sir`), size *Small / Medium*, opacity slider 30–80%, option *Floating* (default ON) / *Fixed*, option *Start corner*.
   - Server: pass these to `_mm_install_visual_regulators` in the footer built in `server/manimRunner.ts` (~line 5323) as `watermark_text`, `watermark_enabled`, `watermark_opacity`, `watermark_size`, `watermark_floating`, `watermark_phase_sec`.
   - **Add the watermark settings to the render cache key** (`configKey`, ~line 5278 of `manimRunner.ts`). Today the key contains only the code, segment targets and durations, so changing the watermark would return an old cached video.
   - The same installation must run on the Docker renderer path (`renderer-service/app.py`): forward the fields in the JSON payload.
8. **Static check:** the generated code must not draw its own watermark (avoid doubles). Add a warning if it contains the string "Prem sir" or "math's stuff" in a `Text(...)`.
9. **Test:** render a 20 s test at 360p in both orientations and both palettes (white, dark). Take frames at 0 s, 5 s, 30 s, 34 s and 40 s; the watermark must be at the bottom-right, bottom-right, top-left, top-left, bottom-right, with no overlap with the main figure and fully inside the frame. Add a self-test that checks the position function without rendering.

---

## 5. Default prompts that start like a real 3Blue1Brown + Animo video

### 5a. Fill the empty preset lists
Create `shared/defaultPrompts.ts`, export `NEPAL_CDC_TOPICS` and `EXAMPLE_PROMPTS` from it, and import them in `App.tsx` (remove the two empty arrays). Add a *Quick* and a *3B1B Animo (Long)* prompt for **each** topic. Start with these 24 topics (class · unit · title):

| Class | Topics |
|---|---|
| 8 | Transversal angle pairs (F, Z, U shapes) · Bearings (concept to reverse bearing) · Percentage, profit and loss · Mean, median and mode · Algebraic identities · Area of quadrilaterals |
| 9 | Indices and surds · Factorisation (mid-term split) · Sets: Venn diagrams · Linear equations by cross multiplication · Mean from grouped data (direct method) · Pythagoras theorem |
| 10 | Indices equations (same base rule) · Quadratic equations (factorisation) · Probability: with and without replacement · Probability tree diagrams · Sphere surface area (orange peel) · Quartiles and shortcut formula · Compound interest vs simple interest · Locus · Circle theorems · Trigonometric ratios and heights |

Each topic also stores the matching `classLevel`, `subject`, `topicTitle`, `durationHintSec` (default 300 for Long, 90 for Quick), so the existing click handler (`App.tsx` ~3700) fills class, subject and complexity. Show the buttons in the existing "Pre-built prompts" area, and also as a searchable list (type "sphere") because 24 chips is a lot.

### 5b. The master template (Long, 3B1B Animo)
Write each Long prompt by filling this template with `buildLongPrompt(topic)`; the text below is the template itself (replace `{…}`):

```
Make a {minutes}-minute {orientation} Manim animation for Nepal CDC Class {class} {subject}: "{topic}" (SEE style).
Style: 3Blue1Brown + Animo Studio. Visual first, calm, slow, full. Palette: {palette}. Works on dark and white.

ACT 0 — FOCUS CATCHER (first 8–12 seconds, no title card yet):
{hook}
Rules for the hook: it starts with a picture that moves in the first second, never a title. One short spoken question that creates a curiosity gap. A big "?" or a countdown 3-2-1 in a card. One surprise (a wrong-looking answer, a paradox, a hidden number, a race). Only after the question is planted, fade in the lesson title (max 30 characters) and a small chapter strip.

ACT 1 — INTUITION: show the idea with shapes before any formula ({visual_metaphor}). Use real Nepali life examples (rupees, momo, bus, Everest, cricket, field) when they fit.
ACT 2 — CONTINUOUS MOTION: one ValueTracker that morphs the picture so the rule can be seen, not told.
ACT 3 — RECALL FORMULA + WORKED EXAMPLE: show the formula in a card, solve one small example beside it, then use it. Name the rule exactly as the textbook does.
ACT 4 — THE NUMERICAL, EVERY STEP: {numerical}. Show each step slowly: substitution, bridge steps (hidden 1, bracket, power 1), cross multiplication / distributive law / mid-term split / zero product rule whenever used, with arrows and highlights. Check the answer at the end.
ACT 5 — CLEAN EXAM SOLUTION: Given / To find / Solution / Therefore, written the way a student writes it in the exam, then one Exam Tip about the most common mark-losing mistake.
ACT 6 — RECAP in three lines, then a question the student can pause and try.

Voice-over: natural Nepali sentences; every technical term and operation in English (numerator, denominator, bracket, term, sign, base, plus, minus, multiplied by, over, equals, square, to the power); every number as English words (seven, forty nine, three over five). Never use Hindi words. Never show subtitles on screen. On-screen text is English, maths only, max 40 characters per line. Maths is typeset by Text in a book-style font, never LaTeX. Do not cap the length: let it run naturally to about {minutes} minutes. Separate the video into chapters of about 2 minutes. Keep every object inside the frame, no overlaps, fills the canvas.
```

### 5c. Hook library (the default `{hook}` is chosen by topic type; the teacher can click *Another hook* to rotate)
1. **Wrong-looking answer:** "Two oranges plus a half is… watch what happens" and a total that does not match; the question "Which one is right?"
2. **The race:** two people solve the same problem, one takes 6 steps, one takes 2; the shortcut is the lesson.
3. **Hidden number:** a closed box "?" with a clue chain (3B1B style). Opening it is the end of the video.
4. **Predict, then reveal:** "Before I show you, guess: with replacement or without, which has the larger chance?" The answer is held for the end.
5. **Common mistake:** a real SEE answer-sheet with a red cross; "Why did this student lose two marks?"
6. **What if:** "What if the radius doubled?" and the shape grows continuously with a value readout.
7. **Real Nepal scene:** Kathmandu bus fare, Everest height, a school ground, a momo plate, as a 4-second picture that turns into the problem.
8. **Impossible-looking shape:** orange peel flattening into four circles, a triangle with two right angles, a sphere sliced.
9. **Countdown challenge:** "You have ten seconds. Can you solve this?" with a ring timer, and then "Let's do it the slow way."
10. **Zoom-out surprise:** start from one tiny detail (a dot, a number), zoom out to reveal the full idea.

### 5d. Rewrite the generator rules so the hook really happens
In `GENERATION_SYSTEM_INSTRUCTION` (`geminiService.ts`):
- **Rule 4:** replace "open with an intriguing hook scene" with the Act 0 spec above: motion in the first second, one spoken question, a visible curiosity gap, the title appears only after the hook. Also require: *"Voice-over block 0 is the hook and must be 1–3 sentences."*
- **Rule 10:** remove the hard "<= 38 play calls / <= 90 seconds" cap for lessons. New rule: *"Scale to durationSec. Natural pacing over brevity. Group simultaneous reveals into one play call, but never skip a step to save time. Use chapters (PART_BLOCKS) of about 2 minutes."* Keep the object-count and loop-safety rules; they protect rendering.
- Add the "no subtitles", "English-word numbers" and "watermark is automatic, don't draw it" rules from sections 1, 2 and 4.
- Add the Act 0–6 order as the default structure for **every** topic, and keep Rule 14 (notebook order) for numericals inside Act 4.

In `suggestAnimoPrompt` (`geminiService.ts` ~2968): change the requested output to this same Act 0–6 structure and require the `enhancedPrompt` to contain a specific, topic-matched hook from the library, written as the actual first 10 seconds (picture, spoken line, text on screen), not a generic "intriguing hook". The `alternativePrompt` must use a *different* hook type. Keep the teacher's rules (English terms, English-word numbers, no Hindi, no subtitles) inside both.

### 5e. Make the *Quick* tier good too
Quick (≈90 s): hook (6 s) → one picture → one formula → one worked step → exam tip. Same voice and number rules.

### 5f. The creator gallery
Fill `CREATOR_TEMPLATES` with the lessons already produced in this project, as ready-to-load code (indices full lesson, balls in bag, deck of 52, sphere TSA orange, bearings, transversal, quartile, mean direct method). I will attach the `.py` files; load them as the `code` field, with `sceneClassName`, `techniques` and `durationHintSec`. The gallery section currently returns `null` when empty, so it appears automatically once filled.

---

## Acceptance checklist (report PASS/FAIL for each)
- [ ] Narration for "7^x + 1/7^x = 50/7" is spoken/written as English words only: "seven to the power x plus one over seven to the power x equals fifty over seven". No digits and no Nepali number words reach the TTS engine.
- [ ] An old script with सात, उनन्चास is repaired to "seven", "forty nine" by Fix / at speech time.
- [ ] "Test number voice" plays both modes.
- [ ] No rendered video contains narration text on screen; the static check warns on a sentence-length `Text` that copies the voice-over.
- [ ] The Vibe Coding box is under the description, works before and after generation, shows a diff and a summary, supports undo, and the API key never reaches the browser.
- [ ] After a vibe edit, "Preview changed chapter" renders only that chapter.
- [ ] Watermark: visible small at the bottom-right, moves to the top-left at ~28 s and back, in portrait and landscape, white and dark; absent from the outro and from the first second; included in the cache key; works in chapter mode with continuing phase.
- [ ] The preset area shows 24 topics with *Quick* and *Long* prompts; each Long prompt begins with a topic-specific focus-catcher hook; *Another hook* rotates it.
- [ ] A generated lesson from a default Long prompt opens with motion + a spoken question in its first 10 seconds and shows the title only after that.
- [ ] No change in behaviour for lessons that already render today (run `npm run lint` and `npm run selftest`).

When done, list every file changed, and anything you could not finish and why.

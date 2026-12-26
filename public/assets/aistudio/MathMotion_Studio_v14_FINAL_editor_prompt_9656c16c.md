# MathMotion Studio — Update v14: Editor upgrade + fixes (built on the CURRENT source)

You are editing the existing **MathMotion Studio** app (`mathmotion-studio_5`). **Do not rebuild anything.** The editor already exists. Change only the files named below, keep every existing feature working, and keep all existing routes and the `editorTypes.ts` schema backward compatible (bump `editorVersion` and migrate old projects on load).

## 0. Hard rules (do not break)

1. **API keys stay on the server and in Secrets only.** Never in the browser bundle, project JSON, logs, exports or error messages.
2. Default voice speed **1.0x**.
3. The watermark "@math's stuff by Prem sir" is added **only by the app at export** (`applyCornerWatermarkToFinalMp4`). Scene scripts never draw it. Never double-apply it.
4. No subtitles burned in by default (captions track stays off by default).
5. Narration: Nepali with technical terms in English, numbers as English words, no Hindi words. Do not touch this logic.
6. Export stays **ffmpeg-only** (Manim is never re-run by the editor).
7. Every change needs a test or a manual check listed in section 9. If something cannot be tested, say so in the final report. Do not claim it works.

## 1. What the current code does (verified by reading it)

- `shared/editorTypes.ts`: clips have `kind` (scene, voice, music, annotation, caption), `speed` (0.25–4, clamped in `editorService.ts` line ~270), `holdSec`, `extendMode` ('hold' | 'speed'), `voiceSpeed` (0.5–2). Timeline duration = `(out − in) / speed + hold`.
- `server/editorService.ts`: `splitEditorClipAtTime`, `fitSceneClipToVoiceState`, `autoAlignVoiceClipsState`, `computeSyncWarnings`, `renderEditorComposition`.
- `EditorTimeline.tsx`: drag handlers for playhead, marker, move, trim, marquee. Edge-drag **only trims** (and past media end sets `holdSec`).
- `VideoEditorWorkspace.tsx`: keyboard shortcuts (Ctrl+Z/Y/C/X/V/D/G, B, J/K/L, arrows, Home/End, Delete, M, S, +/-, `\`).
- `manim_helpers/cdc_math_lib.py`: `fit_block`, `mark(k)` (only **records** the time), `sync_end`. It has **no** real-timing input.
- README "Remaining Work" lists keyframes and a professional timeline as not done.

## 2. Problems found in the current code — fix each one

### P1. Voice and animation drift inside long narration blocks (the user's biggest complaint)
- `fit_block` scales a whole block once from `PLAN[idx]` vs the total voice duration. Sentence-level timing inside the block is only estimated from text length, so errors build up.
- `autoAlignVoiceClipsState` (editorService ~line 950–997) places a block's sentences **back to back (+0.05 s)** from the block's scene mark. It ignores the per-sentence `self.mark(k)` times the script records, so voice sentence k and the scene step for sentence k still drift apart. A global cursor can also push a later block after its scene.
- **Fix (A, server):** auto-align must use the per-sentence marks. For voice clip of block b, sentence k: `startSec = sceneClipStart + (mark(b,k).timeSec − blockStartMark.timeSec) / sceneSpeed`. If a mark is missing, fall back to back-to-back. Never use one global cursor across blocks. Each block anchors to its own scene start.
- **Fix (B, render):** generate TTS **per sentence** and store the measured duration of each (`ffprobe`). Write `timing.json` next to the script: `{ "blocks": { "<idx>": { "sentences": [ {"k":1,"dur":3.42}, ... ] } } }`. In `cdc_math_lib.py` `LessonScene.voiceover`, if `timing.json` exists, use the real durations for the block duration and for sentence start fractions. Then `mark(k)` and `fit_block` work with real timing. If the file is missing, keep the current text-length estimate. (No `os`/`open(` in user scripts; the library itself may read the file. The static check applies to user scripts only.)
- **Fix (C, two-pass, optional switch "Precise sync"):** pass 1 renders the scene silent to get the real `mark` times. Then the server computes the sentence offsets and builds the voice clips from them. No second Manim render is needed when only the audio is re-placed. Re-mix with ffmpeg only.

### P2. Scene clips silently truncated
- In `renderEditorComposition`, `effectiveDur = min(rawClipDur, nextSceneStart − startSec)` cuts a scene when the next one starts earlier. The user never sees this.
- **Fix:** keep it, but add a warning `scene_truncated` (clip id, seconds cut) to the sync-warnings list and show a red hatch at the cut end on the timeline.

### P3. Overlays silently dropped
- Overlay spans (annotations and captions) are merged by identical start/end and `slice(0, 24)` (line ~1599). More than 24 spans are dropped without notice.
- **Fix:** remove the cap. Process overlays in batches of 20 ffmpeg overlay filters per pass (chain the passes). Log how many were rendered. Add a unit test with 60 annotations.

### P4. Audio mix hard limit of 45 clips and 24 duck windows
- Line 1680: if there are more than 45 audio inputs the mix is skipped (the video gets a silent track). Line 1714: music ducking uses only the first 24 voice windows.
- **Fix:** mix in groups of 30 into intermediate WAV stems (`amix normalize=0`), then mix the stems. Merge adjacent voice windows (gap < 0.3 s) first and build the duck with `sidechaincompress` or a **volume envelope file** (not a long `between()` expression) so it works for any number of windows.
- Never silently produce a silent export. If the mix fails, fail the job with a clear message.

### P5. Sync warning check is too weak
- `computeSyncWarnings` compares only the first voice of each block to its scene start (threshold 1.0 s).
- **Fix:** compare **every sentence** voice clip to its scene mark. Warn above 0.35 s (configurable). Warnings list: block, sentence, drift in seconds, and a **"Fix"** button that moves just that clip.

### P6. Split fails near an edge
- `splitEditorClipAtTime` throws when the playhead is within 0.08 s of an edge.
- **Fix:** return a friendly toast "Move the playhead inside the clip" and never throw a 500 from `/api/editor/split-stage`. Also allow splitting at the nearest sentence mark ("Split at mark", key `Shift+S`).

### P7. Ripple, snap and undo gaps
- Make sure ripple delete, ripple trim and ripple move **also move the markers and the linked voice clips** of the same block when "Link voice to scene" is on (new toggle, default on).
- Snap targets must include: playhead, clip edges, markers, sentence marks, and 0.5 s grid. Hold `Alt` to disable snap temporarily.
- Undo history must cover speed changes, keyframes (new), markers and property edits, with a cap of 200 steps. Coalesce a continuous drag into one step.

## 3. New editor feature: speed and slow-motion, Camtasia style

The user asked for slow effects, speed and timeline dragging. Build these in `editorTypes.ts`, `EditorTimeline.tsx`, `EditorPropertiesPanel.tsx`, `editorService.ts`:

1. **Alt-drag edge-stretch.** Dragging a clip's right edge with `Alt` held changes `speed` instead of trimming: `speed = (out − in) / newTimelineDuration`, clamped 0.25–4. Show a live label next to the cursor ("0.50x", "1.00x", "2.00x"). Snap to 0.25, 0.5, 1, 2, 4 within 3 %. Without Alt, the old trim behaviour stays.
2. **Speed badge** on every clip whose speed ≠ 1: a small "0.5x" chip in the top-left of the clip. Hold-frames show a "⏸ 2.0s" chip.
3. **Speed ramp (keyframes).** New field on scene clips: `speedKeys: { t: number; speed: number; ease: 'linear' | 'in' | 'out' | 'inOut' }[]` (t is seconds inside the source clip). UI: a speed curve lane under the clip (toggle "Speed curve"), click to add a point, drag to move it, right-click to delete. Range 0.25–4.
   - **Render:** split the clip into small segments (about 0.1 s), each with a constant `setpts` factor sampled from the curve. Concatenate them. Keep the total duration equal to the integral of 1/speed. The editor's `getClipTimelineDuration` must use the same integral so preview and export agree.
   - Audio of a ramped clip is not stretched. Voice clips stay at their own speed.
4. **Properties panel:** "Speed" slider and number box (0.25–4), buttons **Reset speed**, **Freeze frame here** (insert a 1–5 s hold at the playhead by splitting and setting `holdSec`), **Reverse** (optional, ffmpeg `reverse`, limit to clips under 20 s and tell the user the limit).
5. **Fit scene to voice** (exists): keep it, and add **Fit to sentence** which stretches only the segment between two marks so one step matches its sentence. Implement it with a speed key pair, not a whole-clip change.
6. Voice speed range stays 0.5–2 and is shown as a badge too.

## 3B. Free drag of sounds and scenes anywhere on the timeline (NEW, requested)

Current code (`EditorTimeline.tsx`, `dragOp.type === 'move'`, lines ~206–262): a move drag exists, but it is limited. Start is clamped at 0, `snap` always pulls the clip, cross-track drops only work if `isTrackCompatible(kind, track)`, and with `rippleMove` on, other clips get pushed (`applyMovedClipsToState`). Scene clips that overlap are silently cut at render. Upgrade it to **free drag**:

1. **Free positioning.** Any scene, voice, music/SFX, annotation or caption clip can be dragged to any time, leaving gaps (black or silent) and overlapping other clips. The drag must never push, trim or delete neighbours unless **Ripple** is on. Default for Ripple = OFF.
2. **Smooth pixel-level drag.** Use `pointer events` with `setPointerCapture`, update through `requestAnimationFrame`, and keep fractional-second precision (0.01 s). No jump to a grid unless snap catches an edge.
3. **Snap is a helper, not a trap.** Snap within 8 px to playhead, clip edges, markers, sentence marks. Hold `Alt` to drag fully free (no snap). Toggle in the toolbar. Show the snap guide line (exists as `snapGuideSec`).
4. **Drag in any direction.** Dragging a clip left of 0 s is blocked at 0 s, but dragging the clip right beyond the current end automatically extends the timeline and scrolls it (edge auto-scroll while the pointer is near the left/right edge of the timeline).
5. **Multi-select drag.** Shift/Ctrl-click or marquee a group of scenes and sounds, then drag them together, keeping their relative offsets (partly exists; keep it and make it work across mixed kinds).
6. **Move voice only, scene only, or both.** Toggle **"Link voice to scene"** (default OFF for free drag, ON only if the user switches it on). With the link OFF, a voice clip moves alone, so the teacher can slide narration against the animation. With it ON, moving a scene carries its block's voice clips along.
7. **Cross-track drag for audio.** A voice clip can be dropped on T3 or T3_B, and a music or SFX clip on T4. Keep type safety: a scene cannot go on an audio track. Show a red "not allowed" cursor only for truly incompatible drops, and say why in a tooltip.
8. **Ghost preview while dragging.** Show a translucent ghost of the clip at the new position with its start time and end time in a small tooltip (e.g. `12.40s → 18.90s`). The original stays visible until drop.
9. **Overlap handling for scenes.** When two scene clips overlap, the later one on the timeline wins and the earlier is shown cut with a red hatch (not silently). Offer a **"Make overlap a cross-dissolve"** option (0.3–1 s) or "Trim previous clip". This replaces the silent truncation (see P2).
10. **Nudge keys.** `Alt+←/→` nudge the selected clip by 0.1 s, `Alt+Shift+←/→` by 1 s, with the selection kept.
11. **Numeric entry.** Properties panel has a "Start (s)" box so the user can type an exact start time, and a "Place at playhead" button.
12. **Undo.** One drag = one undo step. A cancelled drag (Esc) restores the original position.
13. **Preview and export parity.** The preview and export must honour gaps and overlaps exactly the same way: gaps in scenes render black (or hold last frame if the user turns on "fill gaps with hold"), gaps in audio render silence, overlapping audio mixes together.
14. Locked tracks cannot be dragged to or from. A locked clip shows a lock icon and does not move.

Acceptance for 3B (add to section 9): (a) drag a voice clip 2.3 s right while Link is OFF: scene unchanged, only the voice moves; (b) drag a scene over another: no neighbour changes, overlap hatch is shown, export respects it; (c) drag a music clip from T4 start to the middle of the timeline with Alt held: lands at the exact fractional time with no snap; (d) Esc during drag restores the clip; (e) dragging near the right edge scrolls and extends the timeline; (f) group drag of 1 scene + 3 voice clips keeps offsets within 0.01 s.

## 4. Other editor improvements

- **Voice block lane view:** every voice clip is drawn with its sentence text (first 25 characters) and its block colour. Dragging a voice clip shows a vertical line at the matching scene mark and snaps to it.
- **Waveforms** for voice and music clips (compute peaks on the server once, cache as `peaks.json`, 500 points per clip).
- **Zoom to fit** (`Shift+Z`) and **zoom to selection** (`Z`).
- **Marker list panel** with names, jump and delete. Markers can be created from the `mark(k)` times with one button "Import marks from script".
- **Keyboard shortcuts modal** must list every shortcut above, including the new ones, and must be generated from one shortcuts array shared with the key handler (so the list cannot go out of date).
- **Preview/export parity:** the canvas preview must use the same speed, hold and ramp maths as export. Add a "Check export against preview" test that compares the duration of both (tolerance 0.1 s).
- **Autosave** every 5 s with a "Saved" or "Saving…" indicator, and a clear conflict message if the server version is newer. The server must reject invalid project JSON with 400 (schema check), not crash.

## 5. Keyframes (README item 2) — minimal useful version only

Annotation clips only (text/shape boxes made in the editor, not Manim objects): keyframes for x, y, scale, opacity with `linear`/`easeInOut`. UI: diamonds on the clip, Properties shows the values at the playhead, "Add keyframe" button. Export draws them through the existing Pillow PNG overlay path using ffmpeg `overlay` with expressions, or sampled frames for complex cases. Do NOT attempt Manim-object keyframes in this version. Say so in the UI ("keyframes apply to annotations only").

## 6. Server and safety fixes

- Validate all editor API bodies (`/api/editor/*`) with a schema (zod). Return 400 with a readable message.
- Limit upload-music to audio MIME types and 30 MB. Do not trust file extensions. Strip paths from filenames.
- `renderEditorComposition`: delete the temp work directory in `finally` (it already does). Also delete temp stems and cancel ffmpeg children when the job is cancelled.
- Log only job ids, durations and warnings. **Never log keys, prompts with keys, or absolute secrets.** Export JSON must not contain keys.
- Put a hard timeout on every ffmpeg call and report which stage timed out ("overlays", "audio mix", "watermark").

## 7. Manim helper fixes (`manim_helpers/cdc_math_lib.py`)

- `fit_block`: the clamp `max(0.45, min(2.6, …))` hides real mismatches. Keep it, but print a `SYNC WARN` line when the clamp hits so the app can show "block 3 is 40 % too short/long".
- `mark(k)`: record **sentence k's real start** when `timing.json` exists; also store `sentenceDur`. Add `wait_until_mark(k)` that waits until sentence k should start (real timing when available, estimate otherwise).
- Add a catch-up mode: when the scene is behind the voice by more than 0.3 s, shrink the next `play` and `pause` by 0.45 (this is what the LP scripts already do on their own; move it into the library so all scripts get it).
- Keep static-check bans (`os`, `environ`, `subprocess`, `open(`, `eval`, `exec`, `__import__`) for user scripts. The library may read `timing.json` itself.

## 8. UI polish

- Clear toasts for every failed action, with the reason.
- Empty states for no scenes, no voice, no music.
- Mobile/laptop: the timeline must scroll horizontally, and the toolbar must wrap on narrow widths.
- All new buttons have `aria-label` and a tooltip with the shortcut.

## 9. Acceptance tests (run them and report pass/fail; do not claim a pass you did not run)

1. Split at 0.05 s from an edge → friendly toast, no 500.
2. Alt-drag the right edge of a 10 s scene to 20 s → speed shows 0.50x, badge appears, export length 20 s ±0.1 s.
3. Speed ramp 1x → 0.5x with ease → export duration equals the integral, preview and export match within 0.1 s.
4. 60 annotations → all 60 appear in the export (spot-check 3 frames).
5. 60 audio clips → export has audio; with 70 voice windows the music is ducked in the last window too.
6. Auto-align on a 6-sentence block with real marks → every sentence starts within 0.35 s of its mark (use a fixture `timing.json`).
7. Auto-align twice in a row gives the same result (idempotent).
8. Two scenes that overlap → `scene_truncated` warning appears and shows in the UI.
9. Ripple-delete a scene → linked voice clips and markers move with it; Undo restores everything in one step.
10. Old project JSON (editor version 13) opens and migrates without data loss.
11. The watermark appears once, small, bottom-right and top-left, in the export only (not in preview).
12. Search the repo, the exported JSON and the logs for the API key string → 0 hits.

## 10. Final report you must write

List: files changed, tests run with results, tests NOT run (and why), and anything left unfinished. Do not mark real-voice sync as verified unless you tested it with a real Nepali TTS output.

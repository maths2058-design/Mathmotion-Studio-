# MathMotion Studio — Update v13: Camtasia-style Video Editor

This **replaces section 5 (front end) of v12** and **extends** its backend (sections 4, 6, 7, 8 stay valid: per-sentence voice clips, real durations, `timing.json`, `voiceBlocks[]`, remix without re-rendering Manim). If v12 is not applied yet, apply v12's backend first, then build this editor on top of it.

You are updating an existing app, **MathMotion Studio** (React + Vite, Express `server.ts`, Manim CE 0.22.1, `server/segmentCache.ts` stage isolation, `src/components/VideoPreviewStage.tsx`, `SceneEditorPanel.tsx`). **Do not rewrite the app. Add a new "Editor" workspace and keep every current feature.**

## 1. Goal

A teacher who has used **Camtasia** must feel at home. After a Manim render the project opens in an **editor** where the animation scenes and the voice-over sentences are separate, movable clips on a multi-track timeline. The teacher can **drag, trim, split, stretch, delete** clips and fix voice/scene sync by hand, then export. Editing must be **fast and non-destructive**: moving or trimming clips never re-runs Manim.

## 2. Must keep

- Default voice speed **1.0x**. Portrait **9:16** canvas.
- Watermark "@math's stuff by Prem sir": added **only by the app** at export, small, bottom-right and top-left. Never part of an editable clip, but show it as a locked overlay in the preview.
- No subtitles burned in. (A separate, optional "captions" track may exist but is **off by default and off at export** unless the teacher turns it on.)
- Nepali pronunciation step before TTS; English maths terms and English number words in narration.
- Script static check unchanged. **API keys stay on the server / Secrets only**, never in the browser, project files, logs or exports.

## 3. Screen layout (like Camtasia)

```
+-----------------------------------------------------------------------+
| Top bar: Project name | Undo Redo | Save state | Export  (quality) |   |
+----------+---------------------------------------------+--------------+
| Media    |                                             | Properties   |
| bin      |            Canvas preview 9:16              | (selected    |
| (tabs:   |      (play / pause / frame step,            |  clip or     |
| Scenes,  |       safe-area guides, watermark           |  track)      |
| Voice,   |       overlay, zoom fit/100%)               |              |
| Music,   |                                             |              |
| Text)    |                                             |              |
+----------+---------------------------------------------+--------------+
| Transport: |< < Play > >| time 00:12.40 / 03:05 | Split | Zoom - + | Fit |
| Timeline (multi-track, ruler, playhead, markers)                      |
|  T5  Captions (optional, off)                                         |
|  T4  Music / sound effects                                            |
|  T3  Voice-over (one clip per sentence, waveform)                     |
|  T2  Annotations (text, arrows, highlight boxes) added in editor      |
|  T1  Animation scenes (one clip per Manim stage)                      |
+-----------------------------------------------------------------------+
```
Responsive: on narrow screens the bin and properties become slide-over drawers; the timeline stays at the bottom.

## 4. Tracks and clips

1. **T1 Animation scenes**: one clip per cached Manim stage (use stage-isolation data: `methodName`, `startSec`, `endSec`, `cacheKey`). Thumbnail strip on each clip. Labelled with the scene name (for example "sc_rays").
2. **T3 Voice-over**: one clip per sentence (`voiceBlocks[]` from v12) with waveform and the first words of the sentence. Colour by narration block.
3. **T2 Annotations**: teacher-added text boxes, arrows, rectangles, highlights, drawn in the preview and rendered at export with ffmpeg/overlay or a small server-side compositor. Fonts: book-style serif (Computer Modern look) for maths.
4. **T4 Music / effects**: upload mp3/wav, volume envelope, auto-duck under voice (toggle).
5. **T5 Captions** (optional, default off).

## 5. Editing operations (all must work with mouse **and** keyboard)

**Selection and moving**
- Click to select, Shift/Ctrl-click for multi-select, drag a rubber band to select several.
- **Drag** clips along the track; **snap** (toggle, key `S`) to playhead, clip edges, markers, scene starts, 0.1 s grid. Show a snap guide line.
- Dragging a voice clip may cross to another voice track only; scene clips stay on T1; show a not-allowed cursor otherwise.
- Arrow keys nudge 0.1 s (Shift = 1 s, Alt = 1 frame).

**Trim, split, stretch**
- Drag a clip's **left/right edge** to trim. Voice clips trim silence; scene clips trim their start/end (only inside the rendered range).
- **Split at playhead** (`Ctrl+B` or key `B`, button "Split"). For voice clips this cuts the audio; for scene clips it creates two clips from the cached stage video.
- **Extend a scene** to match a longer voice, two ways (choose per clip in Properties):
  - **Hold last frame** (freeze frame) for N seconds, and
  - **Slow down / speed up** the clip (0.25x to 4x) with ffmpeg `setpts`; show the resulting duration live.
  A button **"Fit scene to voice"** sets the speed or hold so the scene clip ends when its voice clips end.
- **Delete** (`Del`): leaves a gap. **Ripple delete** (`Shift+Del`): closes the gap on that track (and on linked tracks if "ripple all tracks" is on).
- **Ripple move/insert** toggle: moving a clip pushes later clips on the same track.
- **Group / link**: link a scene clip with its voice clips so they move together (`Ctrl+G` group, `Ctrl+Shift+G` ungroup).
- **Lock** and **Mute / Solo** per track and per clip.

**Voice clip tools** (Properties panel for a voice clip)
- Text (editable) with **Regenerate** (re-synthesizes only this clip), voice, speed, volume (gain) and **fade in / fade out**, start time (numeric), duration (read-only).
- **Play clip** and **Play from here**.

**Markers**
- Add a marker at the playhead (`M`), name it, drag it. The scene `self.mark(k)` times from the render appear as read-only blue markers; **Auto-align** places each voice clip at its scene marker. Teacher markers can be used as snap targets.

**History**
- Undo/Redo, at least 100 steps (`Ctrl+Z`, `Ctrl+Shift+Z`), with a History list in the top bar.

**Shortcuts** (show a cheat-sheet with `?`): Space play/pause, `J K L` shuttle, `← →` frame step, `Home End`, `B` split, `Del`, `Shift+Del`, `S` snap, `M` marker, `Ctrl+C/V/X/D` copy, paste, cut, duplicate, `+ -` zoom, `\` zoom to fit.

## 6. Preview and playback

- The preview plays the **rendered scene clips** and the **voice/music clips live in the browser** (Web Audio), using the editor's clip positions, trims, speeds, gains and fades, so the teacher hears changes **immediately without exporting**.
- Waveforms and thumbnails are generated once on the server and cached; the timeline must stay smooth with 200+ clips (virtualize rendering).
- A small **sync indicator** under the ruler shows warnings where a scene starts more than 1 s before or after its voice sentence. Clicking a warning jumps there.

## 7. Backend additions (on top of v12)

- `projectStore`: store the whole editor state in the project JSON:
  `editor { tracks[], clips[] (id, track, kind, src, inSec, outSec, startSec, speed, hold, gain, fadeIn, fadeOut, locked, muted, groupId), markers[], settings }`.
  Autosave every 5 s and on every committed edit; show "Saved" / "Saving…".
- `POST /api/editor/render-preview`: optional low-res (540x960, 12 fps) quick render of the composition for the teacher to check before export. Cancel-able.
- `POST /api/editor/export`: builds the final video from the editor state with ffmpeg only (concat, trim, `setpts`/`atempo`, freeze frames via `tpad`/`loop`, `adelay` + `amix` for audio, overlays for annotations, then the watermark, then the existing export-quality settings). **No Manim re-run.** Progress via the existing job system, cancel supported.
- `POST /api/editor/split-stage`, `/api/editor/fit-scene-to-voice`, `/api/editor/auto-align` (as v12 section 5.4), `/api/voiceblocks/regenerate` (v12).
- All paths and ids validated on the server; times clamped to the real media duration.

## 8. Acceptance tests (run and report)

1. Open a rendered 7-block part: T1 shows one clip per Manim stage, T3 one clip per sentence, with correct durations (within 50 ms of ffprobe).
2. Drag a voice clip +1.5 s, trim a scene clip's end by 2 s, press **Export**: output audio/video match the edits (verify with ffprobe and a short waveform comparison) and **Manim is not run**.
3. **Split at playhead** on a scene clip gives two clips that play back-to-back without a visible jump.
4. **Fit scene to voice** makes the scene end within 100 ms of its last voice sentence; test both "hold last frame" and "speed" modes.
5. Ripple delete closes the gap and moves later clips; Undo restores everything.
6. Reload the page: the editor restores exactly (clips, markers, zoom, selection not required).
7. 200 clips: timeline scroll and zoom stay smooth (report the measured frame rate).
8. The watermark appears only in the exported video, bottom-right and top-left, small, and never inside an editable clip; no subtitles unless Captions is on.
9. No API key appears in any request, project file, log or export.

## 9. Deliver

- Only the changed or new files, with a one-line note for each.
- A one-page **teacher guide**: render, open **Editor**, **Auto-align**, drag/trim/split, **Fit scene to voice**, preview, **Export**.
- A plain list of anything **not tested** (for example real Nepali voices, long projects, mobile touch gestures).

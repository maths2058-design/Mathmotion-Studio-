# MathMotion Studio

AI-powered text-to-Manim and Python Code Mode studio for Nepal CDC Classes 8–10 and 3Blue1Brown-style Higher Mathematics, powered by Manim Community Edition (`v0.22.1`) with scene-aligned English and Nepali voiceovers.

---

## Implemented Changes

### 1. Default White Animation Background
- Set **Clean White (`#FFFFFF`)** as the default background in the Studio UI, backend job routes (`/api/jobs/text-to-animation`, `/api/jobs/refine-animation`), Gemini generation guidelines, and `cdc_math_lib.py` helpers (`get_theme_palette`, `cdc_coordinate_axes`, `cdc_venn_2set`, `algebraic_square_identity_model`, `cdc_histogram`, `cdc_pie_chart`, `higher_math_axes`, `complex_plane_with_unit_circle`, and `MathStuffOutroScene`).
- **Dark Slate (`#0F172A`)** remains selectable in Video Settings.

### 2. Configurable Persistent Local Storage (No Hard-Coded `/tmp` Persistence)
- Added `server/storagePaths.ts` to replace hard-coded `/tmp/mathmotion-media`, `/tmp/mathmotion-projects.json`, `/tmp/mathmotion-outro-audio`, and `/tmp/mathmotion-tts-cache` paths.
- Persistent videos, project metadata (`projects.json`), and audio caches now default to `./data/` (ignored by Git) and can be customized via environment variables:
  - `MATHMOTION_DATA_DIR` (default: `./data`)
  - `MATHMOTION_MEDIA_DIR` (default: `<DATA_DIR>/media`)
  - `MATHMOTION_PROJECTS_FILE` (default: `<DATA_DIR>/projects.json`)
  - `MATHMOTION_MAX_PROJECTS` (default: `50`)
  - `MATHMOTION_JOBS_DIR` (scratch render directory; defaults to `<os.tmpdir()>/mathmotion-jobs`)
- Added atomic temp-file-and-rename writes in `server/projectStore.ts` and automatic one-time migration from legacy `/tmp/mathmotion-*` files if present on first boot.

### 3. Docker & Dependency Files for the Standalone Rendering Service (`./renderer-service`)
- Added `renderer-service/requirements.txt`, `renderer-service/.dockerignore`, and `renderer-service/docker-compose.yml`.
- Synced `renderer-service/cdc_math_lib.py` inside the build context and fixed `renderer-service/Dockerfile` (`COPY cdc_math_lib.py`, `pip install -r requirements.txt`, `HEALTHCHECK`, dynamic `$PORT`).
- Updated `renderer-service/app.py` to inject runtime safety guards (`cdc_math_lib`), strip ANSI codes from tagged `[stdout]`/`[stderr]` logs, and honor `RENDER_TIMEOUT_SEC`.

### 4. Render Reliability & Debugging Improvements
- **3D Polyhedron & Bezier Guards**: Runtime compatibility wrappers in `manim_helpers/cdc_math_lib.py` (automatically loaded on render) plus deterministic repair rules in `server/manimRunner.ts` prevent `bezier.py:1064` interpolation shape mismatches and `Polyhedron.__init__` / 3D solid keyword errors (`Tetrahedron`, `Octahedron`, `Dodecahedron`, `Icosahedron`, `Cube`, `Cone`, `Cylinder`, `Sphere`, `Torus`, `Prism`).
- **View Render Logs**: Failure cards in `ActiveJobView` include a **View Render Logs** inspector with line numbers, **All Output** / **Trace & Errors** filtering, highlighted `scene.py:` / `bezier.py` / exception lines, and one-click copy.
- **Voiceover Sync & Quota Handling**: Segmented slow study-explain alignment with Gemini TTS (`Charon` English, `Kore` Nepali + English), per-chunk disk WAV caching, and persistent `voice_paused` jobs that auto-resume at the next Pacific midnight reset (shown in Nepal time) without regenerating finished sentences or re-rendering finished scenes.

### 5. Narrated Manim Slides Authoring Contract
In Python Code Mode, create clickable slides with per-slide narration by inheriting from `LessonSlide` (or `VoiceoverSlide`):

```python
class MyLesson(LessonSlide):
    def construct(self):
        self.setup_lesson()
        with self.voiceover(text="पहिलो scene को narration…") as tr:
            # animations for slide 1
            ...
        self.next_slide(title="Scene 1")          # ALWAYS after the with-block closes

        with self.voiceover(text="दोस्रो scene को narration…") as tr:
            # animations for slide 2
            ...
        self.next_slide(title="Scene 2", loop=False)
```

Rules:
- Put **one** `with self.voiceover(text=...)` block per slide, and call `self.next_slide(...)` **after** the `with`-block closes.
- If `notes=` is omitted, the presenter automatically fills the slide notes with that slide's narration text.
- Slide boundaries are remapped onto the final post-voice-mux timeline so stretched audio stays aligned with each slide clip.
- On `loop=True` slides, narration plays once and subsequent loops run silently until you advance or replay.
- If a narrated standalone HTML deck exceeds 50 MB, the presenter reports the size and offers **Export clips as ZIP** instead of dropping audio.

---

## Local Development

```bash
npm install
npm run dev
```

To run with the standalone Docker rendering container instead of local Manim:

```bash
cd renderer-service
docker compose up --build
```

Then set `MANIM_RENDERER_URL="http://127.0.0.1:8080"` in the Node.js environment.

---

## Remaining Work (Next Development Stages)

The following capabilities are **not implemented yet** and make up the next development stages:

1. **Professional Timeline Editor**
   - Interactive multi-clip scrubbing, split/trim handles, drag-and-drop scene reordering, and frame-accurate playback markers.
2. **Keyframes**
   - Visual keyframe tracks and easing curves for mobject position, scale, rotation, opacity, and 3D camera trajectories.
3. **Multi-Track Audio Tracks**
   - Dedicated tracks for lesson narration, background music, and sound effects with per-clip offsets, volume envelopes, and fade-in/fade-out controls.
4. **Advanced 3D Optimization**
   - Optional OpenGL/GPU-accelerated rendering path, adaptive `Surface` mesh resolution, partial-frame caching across edits, and lower-latency 3D previews.
5. **Safer AI Code Editing**
   - AST-level structural diffing before applying AI edits, sandboxed dry-run verification prior to overwriting user code, and multi-step undo/snapshot history.
6. **Expanded Curriculum Prompts**
   - Broader prompt libraries and templates covering additional Nepal CDC Grade 6–12 units, worked SEE/NEB past-paper visualizers, and Higher Mathematics modules.
7. **Cloud Authentication**
   - User sign-in, per-user project/library isolation, and role-based access controls for teachers, students, and admins.
8. **Persistent Cloud Rendering**
   - Durable distributed render job queues, cloud object storage (e.g., GCS/S3) for MP4 artifacts instead of local container disk, and cloud database persistence for project records and render history.

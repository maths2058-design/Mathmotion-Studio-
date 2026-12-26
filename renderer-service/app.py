import base64
import hashlib
import json
import os
import platform
import re
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from fastapi import FastAPI, Response
from fastapi.responses import FileResponse
from pydantic import BaseModel
from starlette.background import BackgroundTask

app = FastAPI(title="MathMotion Manim Rendering Service")

BLOCKED_PATTERNS = [
    r"\bimport\s+(subprocess|socket|urllib|requests|httpx|ctypes|pty)\b",
    r"\bfrom\s+(subprocess|socket|urllib|requests|httpx|ctypes|pty)\b",
    r"\bos\.(system|popen|exec\w*|spawn\w*|fork\w*|remove|unlink|rmdir|environ)\b",
    r"\b(__import__|eval|exec|compile)\s*\(",
]

ANSI_CSI_RE = re.compile(r"\x1b\[[0-9;?]*[A-Za-z]")
ANSI_OSC_RE = re.compile(r"\x1b\][^\x07]*\x07")
TQDM_LINE_RE = re.compile(r"(?:Animation\s+\d+.*?\d+%\||\d+%\|[█▏▎▍▌▋▊▉\s]+\|)")
MKTEXFMT_NOISE_RE = re.compile(
    r"^(?:kpathsea:\s*Running mktexfmt|mktexfmt\s|This is pdfTeX|restricted \\write18|entering extended mode|\(?/usr/share/texlive/|\.?/texsys\.aux|\\@currdir|Assuming \\openin|Defining UNIX/DOS|catcodes,|LaTeX2e <|Local config file|=== Don't modify|={10,}|Beginning to dump|\(preloaded format=|\d+ strings of total|\d+ memory locations|\d+ multiletter|\\font\\|\d+ words of font|\d+ hyphenation|Hyphenation trie|\s+\d+ (?:for language|words of|indirect objects)|No pages of output|Transcript written on latex\.log|l-files\.ltx\)|[a-z0-9._-]+\.(?:cfg|ltx|def|fd|dfu|tex)\b|\s*\)\s*\)*$)",
    re.IGNORECASE,
)
RENDER_TIMEOUT_SEC = max(60, min(3600, int(os.environ.get("RENDER_TIMEOUT_SEC", "648"))))
CACHE_ROOT = Path(os.environ.get("MANIM_CACHE_ROOT", "/tmp/mm_manim_cache"))
TEXMF_VAR_ROOT = Path(os.environ.get("TEXMFVAR", "/tmp/mm_texmf_var"))
TEX_SVG_CACHE_ROOT = CACHE_ROOT / "tex_svg_cache"
_DOCTOR_CACHE: dict | None = None

PALETTE_BG_HEX: dict[str, str] = {
    "warm_editorial": "#F8F4E8",
    "crisp_studio": "#F4F7FA",
    "soft_botanical": "#FAF6F0",
    "classic_white": "#FFFFFF",
    "deep_slate": "#1C2536",
    "charcoal_obsidian": "#121212",
    "midnight_teal": "#0D1F22",
}


def probe_video_dimensions(mp4_path: Path) -> tuple[int, int] | None:
    try:
        proc = subprocess.run(
            [
                "ffprobe",
                "-v",
                "error",
                "-select_streams",
                "v:0",
                "-show_entries",
                "stream=width,height",
                "-of",
                "csv=s=x:p=0",
                str(mp4_path),
            ],
            capture_output=True,
            text=True,
            timeout=10,
        )
        m = re.match(r"^(\d{2,5})x(\d{2,5})$", (proc.stdout or "").strip())
        if m:
            w, h = int(m.group(1)), int(m.group(2))
            if w > 0 and h > 0:
                return (w, h)
    except Exception:
        pass
    return None


def verify_video_not_blank(mp4_path: Path) -> tuple[bool, str | None]:
    """Sample frames via ffprobe/ffmpeg signalstats and reject 100% uniform single-color MP4s."""
    try:
        dur_proc = subprocess.run(
            [
                "ffprobe",
                "-v",
                "error",
                "-show_entries",
                "format=duration",
                "-of",
                "default=nw=1:nk=1",
                str(mp4_path),
            ],
            capture_output=True,
            text=True,
            timeout=8,
        )
        dur = 0.0
        try:
            dur = float((dur_proc.stdout or "").strip() or "0")
        except Exception:
            dur = 0.0
        sample_times = [0.5, 1.5, 3.0] if dur <= 0 else sorted({
            round(min(max(0.1, dur * frac), max(0.1, dur - 0.1)), 2)
            for frac in (0.15, 0.4, 0.65, 0.85)
        })
        max_range = 0.0
        parsed_any = False
        for ts in sample_times:
            proc = subprocess.run(
                [
                    "ffprobe",
                    "-v",
                    "error",
                    "-f",
                    "lavfi",
                    "-i",
                    f"movie={str(mp4_path)}:seek_point={ts},signalstats",
                    "-show_entries",
                    "frame_tags=lavfi.signalstats.YMIN,lavfi.signalstats.YMAX",
                    "-read_intervals",
                    "%+#1",
                    "-of",
                    "default=nw=1",
                ],
                capture_output=True,
                text=True,
                timeout=12,
            )
            out = (proc.stdout or "") + "\n" + (proc.stderr or "")
            ymin_m = re.search(r"lavfi\.signalstats\.YMIN=([0-9.]+)", out)
            ymax_m = re.search(r"lavfi\.signalstats\.YMAX=([0-9.]+)", out)
            if ymin_m and ymax_m:
                parsed_any = True
                rng = abs(float(ymax_m.group(1)) - float(ymin_m.group(1)))
                if rng > max_range:
                    max_range = rng
                if max_range >= 3.0:
                    return (True, None)
        if parsed_any and max_range < 2.0:
            return (
                False,
                "Rendered video frames have zero visual contrast (blank single-color screen). Check theme ink/background contrast and ensure mobjects are added/animated.",
            )
    except Exception:
        pass
    return (True, None)


def strip_ansi(text: str) -> str:
    return ANSI_CSI_RE.sub("", ANSI_OSC_RE.sub("", text or ""))


def collapse_and_cap_logs(raw_output: str, max_lines: int = 300) -> str:
    lines = re.split(r"\r\n|\r|\n", raw_output or "")
    out: list[str] = []
    saw_tex_notice = False
    for ln in lines:
        cleaned = strip_ansi(ln).strip()
        if not cleaned:
            continue
        untagged = re.sub(r"^\[(?:stdout|stderr)\]\s*", "", cleaned, flags=re.IGNORECASE)
        if MKTEXFMT_NOISE_RE.search(untagged):
            if not saw_tex_notice:
                saw_tex_notice = True
                out.append("[TeX] Prepared LaTeX format cache.")
            continue
        if TQDM_LINE_RE.search(cleaned) and out and TQDM_LINE_RE.search(out[-1]):
            out[-1] = cleaned
            continue
        if out and out[-1] == cleaned:
            continue
        out.append(cleaned)
    return "\n".join(out[-max_lines:])


def inject_runtime_guards(code: str) -> str:
    code = re.sub(
        r"^([ \t]*from[ \t]+)manim_slides(?:\.[A-Za-z0-9_]+)*([ \t]+import\b)",
        r"\1cdc_math_lib\2",
        code,
        flags=re.MULTILINE,
    )
    code = re.sub(
        r"^([ \t]*import[ \t]+)manim_slides(?:\.[A-Za-z0-9_]+)*([ \t]+as[ \t]+[A-Za-z_][A-Za-z0-9_]*)",
        r"\1cdc_math_lib\2",
        code,
        flags=re.MULTILINE,
    )
    code = re.sub(
        r"^([ \t]*import[ \t]+)manim_slides\b(?![ \t]+as\b)",
        r"\1cdc_math_lib as manim_slides",
        code,
        flags=re.MULTILINE,
    )
    if re.search(r"\bcdc_math_lib\b", code):
        return code
    if re.search(r"^[ \t]*from\s+manim\s+import\s+\*[^\n]*$", code, flags=re.MULTILINE):
        return re.sub(
            r"^([ \t]*from\s+manim\s+import\s+\*[ \t]*)(#.*)?$",
            r"\1; import cdc_math_lib as _mm_cdc_lib \2",
            code,
            count=1,
            flags=re.MULTILINE,
        )
    if re.search(r"^[ \t]*import\s+manim\b[^\n]*$", code, flags=re.MULTILINE):
        return re.sub(
            r"^([ \t]*import\s+manim\b[^\n#]*)(#.*)?$",
            r"\1; import cdc_math_lib as _mm_cdc_lib \2",
            code,
            count=1,
            flags=re.MULTILINE,
        )
    return code.rstrip() + "\nimport cdc_math_lib as _mm_cdc_lib\n"


def resolve_frame_scale(text_scale: float = 1.0, object_scale: float = 1.0) -> float:
    ts = max(0.7, min(1.5, float(text_scale or 1.0)))
    os_val = max(0.7, min(1.5, float(object_scale or 1.0)))
    if abs(ts - os_val) <= 0.01:
        return round(os_val, 3)
    if abs(os_val - 1.0) > 0.01 and abs(ts - 1.0) <= 0.01:
        return round(os_val, 3)
    if abs(ts - 1.0) > 0.01 and abs(os_val - 1.0) <= 0.01:
        return round(ts, 3)
    return max(0.7, min(1.5, round((ts * os_val) ** 0.5, 3)))


def compute_scaled_frame_size(
    orientation: str, text_scale: float = 1.0, object_scale: float = 1.0
) -> tuple[float, float, float]:
    frame_scale = resolve_frame_scale(text_scale, object_scale)
    base_w = 8.0 if orientation == "9:16" else 14.222222222222221
    base_h = 14.222222222222221 if orientation == "9:16" else 8.0
    return (frame_scale, round(base_w / frame_scale, 6), round(base_h / frame_scale, 6))


def build_regulators_footer(
    scene_name: str,
    color_palette: str | None,
    frame_scale: float,
    fast_speed: float,
    fast_skip_latex: bool,
    total_plays: int,
    voiceover_durations: dict[str, float] | None = None,
    voiceover_segment_durations: list[float] | None = None,
    watermark_enabled: bool = True,
    watermark_text: str = "@math's stuff by Prem sir",
    watermark_opacity: float = 0.55,
    watermark_size: str = "small",
    watermark_floating: bool = True,
    watermark_start_corner: str = "bottom_right",
    watermark_phase_sec: float = 0.0,
    orientation: str = "16:9",
    pixel_width: int = 0,
    pixel_height: int = 0,
    frame_width: float = 0.0,
    frame_height: float = 0.0,
) -> str:
    return f"""

# --- MathMotion Studio Regulators ---
try:
    import cdc_math_lib as _mm_reg_lib
    _mm_reg_lib._mm_install_visual_regulators(
        globals().get({scene_name!r}),
        palette_id={color_palette or ''!r},
        frame_scale={float(frame_scale):.3f},
        frame_scale_applied_in_cfg=True,
        fast_preview_speed_factor={float(fast_speed):.3f},
        fast_preview_skip_latex={bool(fast_skip_latex)!r},
        total_plays_hint={int(total_plays)},
        voiceover_durations={voiceover_durations or {}!r},
        voiceover_segment_durations={voiceover_segment_durations or []!r},
        watermark_enabled={bool(watermark_enabled)!r},
        watermark_text={str(watermark_text or '')!r},
        watermark_opacity={float(watermark_opacity):.2f},
        watermark_size={str(watermark_size or 'small')!r},
        watermark_floating={bool(watermark_floating)!r},
        watermark_start_corner={str(watermark_start_corner or 'bottom_right')!r},
        watermark_phase_sec={float(watermark_phase_sec or 0.0):.3f},
        target_orientation={str(orientation or '16:9')!r},
        target_pixel_width={int(pixel_width or 0)},
        target_pixel_height={int(pixel_height or 0)},
        target_frame_width={float(frame_width or 0.0):.6f},
        target_frame_height={float(frame_height or 0.0):.6f},
    )
except Exception:
    import traceback as _mm_tb
    _mm_tb.print_exc()
"""


def build_pacing_footer(scene_name: str, targets: list[dict], timeline_path: str) -> str:
    targets_json = json.dumps(targets)
    return f"""

# --- MathMotion Non-Invasive Per-Scene Study Pacing Hook ---
def _mm_install_pacing_hook():
    try:
        import inspect as _mm_inspect
        import json as _mm_json
        import manim as _mm_manim
        _mm_targets = {targets_json}
        _mm_target_scene = globals().get({scene_name!r})
        if _mm_target_scene is None or not _mm_targets:
            return
        _mm_orig_construct = _mm_target_scene.construct
        _mm_orig_play = _mm_manim.Scene.play
        _mm_orig_wait = _mm_manim.Scene.wait
        _mm_orig_clear = _mm_manim.Scene.clear
        _mm_timeline_path = {timeline_path!r}

        def _mm_find_seg_idx(current_idx):
            try:
                frame = _mm_inspect.currentframe()
                construct_lineno = None
                fallback_lineno = None
                while frame is not None:
                    code_obj = frame.f_code
                    if str(code_obj.co_filename).endswith("scene.py"):
                        if code_obj.co_name == "construct":
                            construct_lineno = frame.f_lineno
                            break
                        if not code_obj.co_name.startswith("_mm_"):
                            fallback_lineno = frame.f_lineno
                    frame = frame.f_back
                target_lineno = construct_lineno if construct_lineno is not None else fallback_lineno
                if target_lineno is not None:
                    for t in _mm_targets:
                        if t["lineStart"] <= target_lineno <= t["lineEnd"]:
                            return max(current_idx, int(t["index"]))
                    for t in reversed(_mm_targets):
                        if target_lineno >= t["lineStart"]:
                            return max(current_idx, int(t["index"]))
            except Exception:
                pass
            return current_idx

        def _mm_advance_to(scene_self, next_idx):
            st = getattr(scene_self, "_mm_pace_state", None)
            if st is None:
                return
            cur_idx = st["current"]
            if next_idx <= cur_idx:
                return
            for idx_step in range(cur_idx, next_idx):
                step_t = _mm_targets[idx_step] if idx_step < len(_mm_targets) else None
                seg_start = float(st["seg_start"]) if idx_step == cur_idx else float(scene_self.time)
                elapsed = max(0.0, float(scene_self.time) - seg_start)
                if step_t is not None:
                    want = float(step_t.get("targetAudioDurSec", 0.0)) + 0.30
                    if elapsed + 0.05 < want:
                        scene_self._mm_pacing_internal = True
                        try:
                            _mm_orig_wait(scene_self, want - elapsed)
                        finally:
                            scene_self._mm_pacing_internal = False
                    st["timeline"].append({{
                        "index": int(step_t["index"]),
                        "startSec": round(seg_start, 4),
                        "endSec": round(float(scene_self.time), 4),
                    }})
            st["current"] = next_idx
            st["seg_start"] = float(scene_self.time)

        def _mm_sync_segment(scene_self):
            st = getattr(scene_self, "_mm_pace_state", None)
            if st is None or not getattr(scene_self, "_mm_pacing_active", False):
                return
            next_idx = _mm_find_seg_idx(st["current"])
            if next_idx > st["current"]:
                _mm_advance_to(scene_self, next_idx)

        def _mm_wrapped_play(scene_self, *args, **kwargs):
            if not getattr(scene_self, "_mm_pacing_active", False) or getattr(scene_self, "_mm_pacing_internal", False):
                return _mm_orig_play(scene_self, *args, **kwargs)
            st = getattr(scene_self, "_mm_pace_state", None)
            if st is not None:
                next_idx = _mm_find_seg_idx(st["current"])
                if next_idx > st["current"]:
                    _mm_advance_to(scene_self, next_idx)
                factor = float(_mm_targets[st["current"]].get("slowFactor", 1.0)) if st["current"] < len(_mm_targets) else 1.0
                _tr = getattr(scene_self, "_mm_current_voiceover_tracker", None)
                if _tr is not None and getattr(_tr, "_mm_has_real_duration", False):
                    rem_vo = max(0.0, float(getattr(_tr, "end_time", 0.0)) - float(getattr(scene_self, "time", 0.0) or 0.0))
                    orig_rt = kwargs.get("run_time")
                    if orig_rt is None:
                        try:
                            rts = [float(getattr(a, "run_time", 1.0) or 1.0) for a in args]
                            orig_rt = max(rts) if rts else 1.0
                        except Exception:
                            orig_rt = 1.0
                    else:
                        try:
                            orig_rt = float(orig_rt)
                        except Exception:
                            orig_rt = 1.0
                    if rem_vo > 0.05 and orig_rt >= rem_vo * 0.85:
                        kwargs["run_time"] = max(0.25, orig_rt)
                    elif factor > 1.03:
                        scaled_rt = max(0.25, orig_rt * factor)
                        if rem_vo > 0.25:
                            scaled_rt = max(orig_rt, min(scaled_rt, rem_vo))
                        kwargs["run_time"] = scaled_rt
                elif factor > 1.03:
                    if "run_time" in kwargs and kwargs["run_time"] is not None:
                        try:
                            kwargs["run_time"] = max(0.25, float(kwargs["run_time"]) * factor)
                        except Exception:
                            pass
                    else:
                        base_rt = 1.0
                        try:
                            rts = [float(getattr(a, "run_time", 1.0) or 1.0) for a in args]
                            if rts:
                                base_rt = max(rts)
                        except Exception:
                            base_rt = 1.0
                        kwargs["run_time"] = max(0.3, base_rt * factor)
            scene_self._mm_pacing_internal = True
            try:
                return _mm_orig_play(scene_self, *args, **kwargs)
            finally:
                scene_self._mm_pacing_internal = False

        def _mm_wrapped_wait(scene_self, duration=1.0, *args, **kwargs):
            if not getattr(scene_self, "_mm_pacing_active", False) or getattr(scene_self, "_mm_pacing_internal", False):
                return _mm_orig_wait(scene_self, duration, *args, **kwargs)
            st = getattr(scene_self, "_mm_pace_state", None)
            if st is not None:
                next_idx = _mm_find_seg_idx(st["current"])
                if next_idx > st["current"]:
                    _mm_advance_to(scene_self, next_idx)
                factor = float(_mm_targets[st["current"]].get("slowFactor", 1.0)) if st["current"] < len(_mm_targets) else 1.0
                _tr = getattr(scene_self, "_mm_current_voiceover_tracker", None)
                if _tr is not None and getattr(_tr, "_mm_has_real_duration", False):
                    try:
                        orig_w = float(duration)
                        rem_vo = max(0.0, float(getattr(_tr, "end_time", 0.0)) - float(getattr(scene_self, "time", 0.0) or 0.0))
                        if orig_w >= rem_vo - 0.15:
                            duration = max(0.05, orig_w)
                        elif factor > 1.03:
                            scaled_w = max(0.15, orig_w * factor)
                            if rem_vo > 0.15:
                                scaled_w = max(orig_w, min(scaled_w, rem_vo))
                            duration = scaled_w
                    except Exception:
                        pass
                elif factor > 1.03:
                    try:
                        duration = max(0.15, float(duration) * factor)
                    except Exception:
                        pass
            scene_self._mm_pacing_internal = True
            try:
                return _mm_orig_wait(scene_self, duration, *args, **kwargs)
            finally:
                scene_self._mm_pacing_internal = False

        def _mm_wrapped_clear(scene_self, *args, **kwargs):
            if getattr(scene_self, "_mm_pacing_active", False) and not getattr(scene_self, "_mm_pacing_internal", False):
                st = getattr(scene_self, "_mm_pace_state", None)
                if st is not None:
                    next_idx = _mm_find_seg_idx(st["current"])
                    if next_idx > st["current"]:
                        _mm_advance_to(scene_self, next_idx)
            scene_self._mm_pacing_internal = True
            try:
                return _mm_orig_clear(scene_self, *args, **kwargs)
            finally:
                scene_self._mm_pacing_internal = False

        def _mm_wrapped_construct(scene_self):
            scene_self._mm_pacing_active = True
            scene_self._mm_pacing_internal = False
            scene_self._mm_pace_state = {{
                "current": 0,
                "seg_start": float(getattr(scene_self, "time", 0.0) or 0.0),
                "timeline": [],
            }}
            scene_self._mm_pace_sync_segment = lambda: _mm_sync_segment(scene_self)
            _mm_manim.Scene.play = _mm_wrapped_play
            _mm_manim.Scene.wait = _mm_wrapped_wait
            _mm_manim.Scene.clear = _mm_wrapped_clear
            try:
                _mm_orig_construct(scene_self)
                st = scene_self._mm_pace_state
                cur_idx = st["current"]
                while cur_idx < len(_mm_targets):
                    prev_t = _mm_targets[cur_idx]
                    seg_start = float(st["seg_start"])
                    elapsed = max(0.0, float(scene_self.time) - seg_start)
                    is_last_seg = cur_idx == len(_mm_targets) - 1
                    want = float(prev_t.get("targetAudioDurSec", 0.0)) + (0.40 if is_last_seg else 0.30)
                    if elapsed + 0.05 < want:
                        scene_self._mm_pacing_internal = True
                        try:
                            _mm_orig_wait(scene_self, want - elapsed)
                        finally:
                            scene_self._mm_pacing_internal = False
                    st["timeline"].append({{
                        "index": int(prev_t["index"]),
                        "startSec": round(seg_start, 4),
                        "endSec": round(float(scene_self.time), 4),
                    }})
                    cur_idx += 1
                    st["seg_start"] = float(scene_self.time)
                with open(_mm_timeline_path, "w", encoding="utf-8") as _mm_f:
                    _mm_json.dump(st["timeline"], _mm_f)
            finally:
                scene_self._mm_pacing_active = False
                scene_self._mm_pace_sync_segment = None
                _mm_manim.Scene.play = _mm_orig_play
                _mm_manim.Scene.wait = _mm_orig_wait
                _mm_manim.Scene.clear = _mm_orig_clear

        _mm_target_scene.construct = _mm_wrapped_construct
    except Exception:
        import traceback as _mm_tb
        _mm_tb.print_exc()

_mm_install_pacing_hook()
"""


class DryRunRequest(BaseModel):
    code: str
    sceneName: str
    orientation: str = "16:9"
    colorPalette: str | None = None
    textScale: float = 1.0
    objectScale: float = 1.0


class RenderRequest(BaseModel):
    code: str
    sceneName: str
    resolution: str = "720p"
    fps: int | None = None
    orientation: str = "16:9"
    colorPalette: str | None = None
    textScale: float = 1.0
    objectScale: float = 1.0
    fastPreviewSpeedFactor: float = 1.0
    fastPreviewSkipLatex: bool = False
    includeBrandingOutro: bool = False
    segmentTimingTargets: list[dict] | None = None
    voiceoverDurationsByText: dict[str, float] | None = None
    voiceoverSegmentDurations: list[float] | None = None
    watermarkEnabled: bool = True
    watermarkText: str = "@math's stuff by Prem sir"
    watermarkOpacity: float = 0.55
    watermarkSize: str = "small"
    watermarkFloating: bool = True
    watermarkStartCorner: str = "bottom_right"
    watermarkPhaseSec: float = 0.0
    streamBinary: bool = False


@app.get("/health")
def health():
    return {"ok": True, "engine": "manim-ce"}


@app.get("/doctor")
def doctor(refresh: int = 0, preferred_font: str = ""):
    global _DOCTOR_CACHE
    if _DOCTOR_CACHE is not None and not refresh and not preferred_font:
        return _DOCTOR_CACHE

    manim_ver = None
    fonts: list[str] = []
    text_100_sec = 0.25
    chosen_font = ""
    pref = (preferred_font or os.environ.get("MATH_FONT_PREFERENCE", "") or "Latin Modern Roman").strip()

    try:
        import manim as _manim
        manim_ver = getattr(_manim, "__version__", None)
    except Exception:
        manim_ver = None

    try:
        import manimpango
        fonts = sorted(set(manimpango.list_fonts()))
        candidates = [
            preferred_font.strip(),
            "Latin Modern Roman",
            "STIX Two Text",
            "Liberation Serif",
            "Noto Serif",
            "DejaVu Serif",
            "Serif",
        ]
        have = set(fonts)
        for cand in candidates:
            if cand and cand in have:
                chosen_font = cand
                break
        t0 = time.perf_counter()
        from manim import Text
        _kw = {"font_size": 28}
        if chosen_font:
            _kw["font"] = chosen_font
        for _i in range(100):
            Text("x^2 + 3x + 2 = 0", **_kw)
        text_100_sec = round(max(0.01, time.perf_counter() - t0), 3)
    except Exception:
        pass

    anim_1s_sec = 2.0
    bench_dir = Path(tempfile.mkdtemp(prefix="mm_doctor_"))
    try:
        scene_file = bench_dir / "doctor_scene.py"
        font_arg = f", font={chosen_font!r}" if chosen_font else ""
        scene_file.write_text(
            f"""from manim import *
class _MMDoctorScene(Scene):
    def construct(self):
        t = Text("x^2"{font_arg}, font_size=32)
        c = Circle(radius=0.8)
        self.play(Create(c), Write(t), run_time=0.6)
        self.wait(0.4)
""",
            encoding="utf-8",
        )
        t_anim0 = time.perf_counter()
        proc = subprocess.run(
            [
                "manim",
                "render",
                "--format=mp4",
                "--progress_bar",
                "none",
                "-v",
                "WARNING",
                "--fps",
                "12",
                "-r",
                "426,240",
                "--disable_caching",
                "--media_dir",
                str(bench_dir / "media"),
                str(scene_file),
                "_MMDoctorScene",
            ],
            cwd=bench_dir,
            capture_output=True,
            text=True,
            timeout=30,
        )
        if proc.returncode == 0:
            anim_1s_sec = round(max(0.1, time.perf_counter() - t_anim0), 3)
    except Exception:
        pass
    finally:
        shutil.rmtree(bench_dir, ignore_errors=True)

    quick_sps = round(max(0.18, min(2.0, text_100_sec * 0.25 + max(0.2, anim_1s_sec - 0.8) * 0.14)), 2)
    preview_sps = round(max(0.35, min(3.5, quick_sps * 1.8)), 2)
    final_sps = round(max(0.85, min(7.5, quick_sps * 4.0)), 2)

    report = {
        "checkedAt": int(time.time() * 1000),
        "mode": "remote",
        "manimVersion": manim_ver,
        "pythonVersion": platform.python_version(),
        "ffmpegPresent": bool(shutil.which("ffmpeg")),
        "latexPresent": bool(shutil.which("pdflatex")),
        "installedFonts": fonts,
        "chosenMathFont": chosen_font,
        "preferredFontMissing": bool(pref and pref not in set(fonts)),
        "benchmark": {
            "text100Sec": text_100_sec,
            "anim12Fps1Sec": anim_1s_sec,
            "secondsPerVideoSecond": {
                "quick": quick_sps,
                "preview": preview_sps,
                "final": final_sps,
            },
        },
        "renderTimeoutSec": RENDER_TIMEOUT_SEC,
    }
    if not preferred_font:
        _DOCTOR_CACHE = report
    return report


@app.post("/dry-run")
def dry_run(req: DryRunRequest):
    for pat in BLOCKED_PATTERNS:
        if re.search(pat, req.code):
            return {"success": False, "error": "Security policy rejected restricted import/call.", "logs": ""}

    dry_dir = Path(tempfile.mkdtemp(prefix="manim_dry_"))
    try:
        lib_src = Path("/app/cdc_math_lib.py")
        if lib_src.exists():
            shutil.copy(lib_src, dry_dir / "cdc_math_lib.py")

        frame_scale, frame_w, frame_h = compute_scaled_frame_size(
            req.orientation, req.textScale, req.objectScale
        )
        dry_pw = 480 if req.orientation == "9:16" else 854
        dry_ph = 854 if req.orientation == "9:16" else 480
        script_path = dry_dir / "scene.py"
        total_plays = len(re.findall(r"\bself\s*\.\s*play\s*\(", req.code))
        runnable_source = inject_runtime_guards(req.code).rstrip() + build_regulators_footer(
            req.sceneName,
            req.colorPalette,
            frame_scale,
            1.0,
            False,
            total_plays,
            watermark_enabled=False,
            orientation=req.orientation,
            pixel_width=dry_pw,
            pixel_height=dry_ph,
            frame_width=frame_w,
            frame_height=frame_h,
        )
        script_path.write_text(runnable_source, encoding="utf-8")

        cfg_text = (
            f"[CLI]\n"
            f"pixel_width = {dry_pw}\n"
            f"pixel_height = {dry_ph}\n"
            f"frame_width = {frame_w}\n"
            f"frame_height = {frame_h}\n"
        )
        (dry_dir / "manim.cfg").write_text(cfg_text, encoding="utf-8")

        cmd = [
            "manim",
            "render",
            "--dry_run",
            "--progress_bar",
            "none",
            "-v",
            "WARNING",
            "--fps",
            "1",
            "--disable_caching",
            "--media_dir",
            str(dry_dir / "media"),
            str(script_path),
            req.sceneName,
        ]
        env = {
            "PATH": os.environ.get("PATH", "/usr/local/bin:/usr/bin:/bin"),
            "HOME": str(dry_dir),
            "TMPDIR": str(dry_dir),
            "LANG": "C.UTF-8",
        }
        proc = subprocess.run(cmd, cwd=dry_dir, env=env, capture_output=True, text=True, timeout=25)
        logs = collapse_and_cap_logs((proc.stdout or "") + "\n" + (proc.stderr or ""), 300)
        if proc.returncode != 0:
            return {"success": False, "logs": logs, "error": logs[-2500:] or "Dry-run failed."}
        return {"success": True, "logs": logs}
    except subprocess.TimeoutExpired:
        return {"success": True, "logs": "[Dry-Run] Timed out after 25s; proceeding to render."}
    finally:
        shutil.rmtree(dry_dir, ignore_errors=True)


@app.post("/render")
def render(req: RenderRequest):
    for pat in BLOCKED_PATTERNS:
        if re.search(pat, req.code):
            err_payload = json.dumps({"success": False, "error": "Security policy rejected restricted import/call."})
            if req.streamBinary:
                return Response(content=err_payload, status_code=400, media_type="application/json")
            return {"success": False, "error": "Security policy rejected restricted import/call."}

    job_dir = Path(tempfile.mkdtemp(prefix="manim_job_"))
    cleanup_in_finally = True
    try:
        lib_src = Path("/app/cdc_math_lib.py")
        if lib_src.exists():
            shutil.copy(lib_src, job_dir / "cdc_math_lib.py")

        res_map = {
            "360p": (640, 360, 15),
            "480p": (854, 480, 24),
            "720p": (1280, 720, 30),
            "1080p": (1920, 1080, 30),
            "1440p": (2560, 1440, 30),
            "4k": (3840, 2160, 30),
        }
        w, h, default_fps = res_map.get(req.resolution.lower(), (1280, 720, 30))
        fps = int(req.fps) if req.fps in (12, 15, 24, 30, 60) else default_fps
        out_w, out_h = (h, w) if req.orientation == "9:16" else (w, h)

        frame_scale, frame_w, frame_h = compute_scaled_frame_size(
            req.orientation, req.textScale, req.objectScale
        )
        script_path = job_dir / "scene.py"
        timeline_path = job_dir / "scene_timeline.json"
        slide_events_path = job_dir / "slide_events.json"
        total_plays = len(re.findall(r"\bself\s*\.\s*play\s*\(", req.code))
        runnable_source = inject_runtime_guards(req.code).rstrip() + build_regulators_footer(
            req.sceneName,
            req.colorPalette,
            frame_scale,
            req.fastPreviewSpeedFactor,
            req.fastPreviewSkipLatex,
            total_plays,
            req.voiceoverDurationsByText,
            req.voiceoverSegmentDurations,
            watermark_enabled=False,
            watermark_text="",
            watermark_opacity=req.watermarkOpacity,
            watermark_size=req.watermarkSize,
            watermark_floating=req.watermarkFloating,
            watermark_start_corner=req.watermarkStartCorner,
            watermark_phase_sec=0.0,
            orientation=req.orientation,
            pixel_width=out_w,
            pixel_height=out_h,
            frame_width=frame_w,
            frame_height=frame_h,
        )
        runnable_source = runnable_source.rstrip() + (
            f"\ntry:\n    import cdc_math_lib as _mm_slide_lib\n"
            f"    _mm_slide_lib._MM_SLIDE_EVENTS_PATH = {str(slide_events_path)!r}\n"
            f"except Exception:\n    pass\n"
        )
        if req.segmentTimingTargets:
            runnable_source = runnable_source.rstrip() + build_pacing_footer(
                req.sceneName, req.segmentTimingTargets, str(timeline_path)
            )
        script_path.write_text(runnable_source, encoding="utf-8")

        TEX_SVG_CACHE_ROOT.mkdir(parents=True, exist_ok=True)
        TEXMF_VAR_ROOT.mkdir(parents=True, exist_ok=True)
        res = f"{out_w},{out_h}"
        cfg_text = (
            f"[CLI]\n"
            f"pixel_width = {out_w}\n"
            f"pixel_height = {out_h}\n"
            f"frame_width = {frame_w}\n"
            f"frame_height = {frame_h}\n"
            f"tex_dir = {TEX_SVG_CACHE_ROOT}\n"
        )
        (job_dir / "manim.cfg").write_text(cfg_text, encoding="utf-8")

        cache_key = hashlib.sha256(
            json.dumps(
                {
                    "v": 3,
                    "code": req.code,
                    "scene": req.sceneName,
                    "res": res,
                    "fps": fps,
                    "ori": req.orientation,
                    "pal": req.colorPalette or "",
                    "fs": round(frame_scale, 3),
                    "spd": round(req.fastPreviewSpeedFactor, 3),
                    "sl": bool(req.fastPreviewSkipLatex),
                    "vod": req.voiceoverDurationsByText or {},
                    "vos": req.voiceoverSegmentDurations or [],
                    "stt": req.segmentTimingTargets or [],
                },
                sort_keys=True,
            ).encode("utf-8")
        ).hexdigest()[:20]
        media_dir = CACHE_ROOT / cache_key
        media_dir.mkdir(parents=True, exist_ok=True)

        cmd = [
            "manim",
            "render",
            "--format=mp4",
            "--progress_bar",
            "none",
            "-v",
            "WARNING",
            "--fps",
            str(fps),
            "-r",
            res,
            "--media_dir",
            str(media_dir),
            "--output_file",
            "output.mp4",
            str(script_path),
            req.sceneName,
        ]
        env = {
            "PATH": os.environ.get("PATH", "/usr/local/bin:/usr/bin:/bin"),
            "HOME": str(job_dir),
            "TMPDIR": str(job_dir),
            "TEXMFVAR": str(TEXMF_VAR_ROOT),
            "TEXMFCACHE": str(TEXMF_VAR_ROOT),
            "TEXMFOUTPUT": str(job_dir),
            "LANG": "C.UTF-8",
        }
        proc = subprocess.run(
            cmd,
            cwd=job_dir,
            env=env,
            capture_output=True,
            text=True,
            timeout=RENDER_TIMEOUT_SEC,
        )

        logs = collapse_and_cap_logs((proc.stdout or "") + "\n" + (proc.stderr or ""), 300)
        if proc.returncode != 0:
            err_body = {"success": False, "logs": logs, "error": logs[-2500:]}
            if req.streamBinary:
                return Response(content=json.dumps(err_body), status_code=422, media_type="application/json")
            return err_body

        mp4s = [p for p in media_dir.rglob("*.mp4") if "partial_movie_files" not in p.parts]
        if not mp4s:
            err_body = {"success": False, "logs": logs, "error": "No MP4 file generated."}
            if req.streamBinary:
                return Response(content=json.dumps(err_body), status_code=500, media_type="application/json")
            return err_body

        final_mp4 = job_dir / "final_render.mp4"
        shutil.copy(mp4s[0], final_mp4)

        if req.includeBrandingOutro and req.fastPreviewSpeedFactor >= 0.98:
            try:
                outro_script = job_dir / "outro_scene.py"
                outro_media = job_dir / "outro_media"
                outro_is_portrait = out_h > out_w
                outro_fw = 8.0 if outro_is_portrait else round(8.0 * out_w / out_h, 6)
                outro_fh = round(8.0 * out_h / out_w, 6) if outro_is_portrait else 8.0
                outro_bg = PALETTE_BG_HEX.get(str(req.colorPalette or "").strip(), "#FFFFFF")
                outro_script.write_text(
                    (
                        "from manim import *\n"
                        "from cdc_math_lib import MathStuffOutroScene\n\n"
                        f"config.pixel_width = {out_w}\n"
                        f"config.pixel_height = {out_h}\n"
                        f"config.frame_width = {outro_fw}\n"
                        f"config.frame_height = {outro_fh}\n"
                        f"config.background_color = {outro_bg!r}\n\n"
                        "class MathMotionOutro(MathStuffOutroScene):\n"
                        f"    outro_bg = {outro_bg!r}\n"
                    ),
                    encoding="utf-8",
                )
                outro_cmd = [
                    "manim",
                    "render",
                    "--format=mp4",
                    "--progress_bar",
                    "none",
                    "-v",
                    "WARNING",
                    "--fps",
                    str(fps),
                    "-r",
                    res,
                    "--disable_caching",
                    "--media_dir",
                    str(outro_media),
                    "--output_file",
                    "outro.mp4",
                    str(outro_script),
                    "MathMotionOutro",
                ]
                outro_proc = subprocess.run(outro_cmd, cwd=job_dir, env=env, capture_output=True, text=True, timeout=60)
                outro_mp4s = [p for p in outro_media.rglob("*.mp4") if "partial_movie_files" not in p.parts] if outro_proc.returncode == 0 else []
                if outro_mp4s:
                    joined = job_dir / "joined_outro.mp4"
                    ff_cmd = [
                        "ffmpeg",
                        "-y",
                        "-i",
                        str(final_mp4),
                        "-i",
                        str(outro_mp4s[0]),
                        "-filter_complex",
                        f"[0:v]fps={fps},scale={out_w}:{out_h}:force_original_aspect_ratio=decrease,pad={out_w}:{out_h}:(ow-iw)/2:(oh-ih)/2,format=yuv420p,setsar=1[v0];"
                        f"[1:v]fps={fps},scale={out_w}:{out_h}:force_original_aspect_ratio=decrease,pad={out_w}:{out_h}:(ow-iw)/2:(oh-ih)/2,format=yuv420p,setsar=1[v1];"
                        "[v0][v1]concat=n=2:v=1:a=0[vout]",
                        "-map",
                        "[vout]",
                        "-c:v",
                        "libx264",
                        "-profile:v",
                        "main",
                        "-pix_fmt",
                        "yuv420p",
                        "-preset",
                        "veryfast",
                        "-crf",
                        "21",
                        "-movflags",
                        "+faststart",
                        "-an",
                        str(joined),
                    ]
                    if subprocess.run(ff_cmd, capture_output=True, timeout=180).returncode == 0 and joined.exists():
                        shutil.move(joined, final_mp4)
            except Exception as _outro_exc:
                logs = (logs + f"\n[Outro] Warning: {_outro_exc}").strip()

        dims = probe_video_dimensions(final_mp4)
        if dims is not None:
            got_w, got_h = dims
            if req.orientation == "9:16" and got_w >= got_h:
                err_body = {
                    "success": False,
                    "logs": logs,
                    "error": f"Rendered video orientation mismatch: requested portrait 9:16 ({out_w}x{out_h}), got {got_w}x{got_h}.",
                }
                if req.streamBinary:
                    return Response(content=json.dumps(err_body), status_code=500, media_type="application/json")
                return err_body
            if req.orientation == "16:9" and got_h >= got_w:
                err_body = {
                    "success": False,
                    "logs": logs,
                    "error": f"Rendered video orientation mismatch: requested landscape 16:9 ({out_w}x{out_h}), got {got_w}x{got_h}.",
                }
                if req.streamBinary:
                    return Response(content=json.dumps(err_body), status_code=500, media_type="application/json")
                return err_body

        ok_visual, blank_err = verify_video_not_blank(final_mp4)
        if not ok_visual:
            err_body = {"success": False, "logs": logs, "error": blank_err or "Rendered video is blank."}
            if req.streamBinary:
                return Response(content=json.dumps(err_body), status_code=422, media_type="application/json")
            return err_body

        timeline_data: list[dict] = []
        if timeline_path.exists():
            try:
                timeline_data = json.loads(timeline_path.read_text(encoding="utf-8"))
            except Exception:
                timeline_data = []

        slide_events_data: list[dict] = []
        if slide_events_path.exists():
            try:
                slide_events_data = json.loads(slide_events_path.read_text(encoding="utf-8"))
            except Exception:
                slide_events_data = []

        if req.streamBinary:
            cleanup_in_finally = False
            logs_b64 = base64.b64encode(logs[-12000:].encode("utf-8")).decode("ascii")
            tl_b64 = base64.b64encode(json.dumps(timeline_data).encode("utf-8")).decode("ascii")
            slides_b64 = base64.b64encode(json.dumps(slide_events_data).encode("utf-8")).decode("ascii")
            return FileResponse(
                path=str(final_mp4),
                media_type="video/mp4",
                filename="output.mp4",
                headers={
                    "X-Render-Logs-B64": logs_b64,
                    "X-Render-Timeline-B64": tl_b64,
                    "X-Render-Slides-B64": slides_b64,
                },
                background=BackgroundTask(lambda: shutil.rmtree(job_dir, ignore_errors=True)),
            )

        video_bytes = final_mp4.read_bytes()
        return {
            "success": True,
            "logs": logs,
            "segmentTimeline": timeline_data,
            "slideEvents": slide_events_data,
            "videoBase64": base64.b64encode(video_bytes).decode("ascii"),
        }
    except subprocess.TimeoutExpired:
        err_body = {"success": False, "error": f"Manim render exceeded {RENDER_TIMEOUT_SEC} second timeout."}
        if req.streamBinary:
            return Response(content=json.dumps(err_body), status_code=504, media_type="application/json")
        return err_body
    finally:
        if cleanup_in_finally:
            shutil.rmtree(job_dir, ignore_errors=True)

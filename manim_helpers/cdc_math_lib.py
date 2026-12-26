"""
MathMotion Studio — Nepal CDC Class 9-10 Mathematical Animation Component Library
Reusable, mathematically accurate Manim Community Edition helpers.
"""
from __future__ import annotations
import re
import shutil
import numpy as np
from manim import *

import json
import os
import subprocess

_TEX_HELPER_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "tex")
if os.path.isdir(_TEX_HELPER_DIR):
    _cur_texinputs = os.environ.get("TEXINPUTS", "")
    if _TEX_HELPER_DIR not in _cur_texinputs:
        os.environ["TEXINPUTS"] = f"{_cur_texinputs}:{_TEX_HELPER_DIR}" if _cur_texinputs else f":{_TEX_HELPER_DIR}"


def _check_latex_ready() -> bool:
    if not ((shutil.which("latex") or shutil.which("pdflatex")) and shutil.which("dvisvgm")):
        return False
    kpse = shutil.which("kpsewhich")
    if kpse:
        try:
            r1 = subprocess.run([kpse, "preview.sty"], capture_output=True, text=True, timeout=3)
            r2 = subprocess.run([kpse, "standalone.cls"], capture_output=True, text=True, timeout=3)
            r3 = subprocess.run([kpse, "amsmath.sty"], capture_output=True, text=True, timeout=3)
            r4 = subprocess.run(
                [kpse, "--engine=pdftex", "--progname=latex", "latex.fmt"],
                capture_output=True,
                text=True,
                timeout=3,
            )
            if r4.returncode != 0 or not r4.stdout.strip():
                r4 = subprocess.run([kpse, "latex.fmt"], capture_output=True, text=True, timeout=3)
            return (
                r1.returncode == 0
                and bool(r1.stdout.strip())
                and r2.returncode == 0
                and bool(r2.stdout.strip())
                and r3.returncode == 0
                and bool(r3.stdout.strip())
                and r4.returncode == 0
                and bool(r4.stdout.strip())
            )
        except Exception:
            return False
    return True


_HAS_LATEX = _check_latex_ready()
_ORIG_MATHTEX = MathTex
_ORIG_TEX = Tex


def _latex_to_unicode_text(expr: str) -> str:
    s = str(expr or "")
    # Replace simple \frac{a}{b} iteratively
    for _ in range(4):
        s = re.sub(r"\\d?frac\{([^{}]+)\}\{([^{}]+)\}", r"(\1)/(\2)", s)
    s = re.sub(r"\\sqrt\{([^{}]+)\}", r"√(\1)", s)
    s = re.sub(r"\\(?:text|mathrm|mathbf|mathit|operatorname|cancel)\{([^{}]*)\}", r"\1", s)
    replacements = [
        (r"\\Rightarrow", "⇒"),
        (r"\\rightarrow|\\to", "→"),
        (r"\\leftarrow", "←"),
        (r"\\leftrightarrow", "↔"),
        (r"\\approx", "≈"),
        (r"\\equiv", "≡"),
        (r"\\leq?", "≤"),
        (r"\\geq?", "≥"),
        (r"\\neq?", "≠"),
        (r"\\times", "×"),
        (r"\\cdot", "·"),
        (r"\\div", "÷"),
        (r"\\pm", "±"),
        (r"\\infty", "∞"),
        (r"\\partial", "∂"),
        (r"\\nabla", "∇"),
        (r"\\int", "∫"),
        (r"\\sum", "∑"),
        (r"\\prod", "∏"),
        (r"\\theta", "θ"),
        (r"\\alpha", "α"),
        (r"\\beta", "β"),
        (r"\\gamma", "γ"),
        (r"\\delta", "δ"),
        (r"\\Delta", "Δ"),
        (r"\\varepsilon|\\epsilon", "ε"),
        (r"\\lambda", "λ"),
        (r"\\mu", "μ"),
        (r"\\sigma", "σ"),
        (r"\\phi|\\varphi", "φ"),
        (r"\\omega", "ω"),
        (r"\\pi", "π"),
        (r"\\angle", "∠"),
        (r"\\triangle", "△"),
        (r"\\perp", "⊥"),
        (r"\\parallel", "∥"),
        (r"\\cup", "∪"),
        (r"\\cap", "∩"),
        (r"\\notin", "∉"),
        (r"\\in", "∈"),
        (r"\\subseteq", "⊆"),
        (r"\\subset", "⊂"),
        (r"\\emptyset", "∅"),
        (r"\^\\circ|\\circ", "°"),
        (r"\\quad|\\qquad|\\,|\\;|\\:|\\!", " "),
        (r"\\left|\\right", ""),
        (r"\^2\b", "²"),
        (r"\^3\b", "³"),
        (r"\^\{2\}", "²"),
        (r"\^\{3\}", "³"),
    ]
    for pat, rep in replacements:
        s = re.sub(pat, rep, s)
    s = s.replace("{", "").replace("}", "").replace("$", "")
    s = re.sub(r"\\[a-zA-Z]+", "", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s or " "


def _sanitize_latex_input(expr: str) -> str:
    s = str(expr or "")
    s = re.sub(r"(?<!\\)%", r"\\%", s)
    s = re.sub(r"\\cancel\{([^{}]*)\}", r"\1", s)
    uni_map = {
        "°": r"^\circ ",
        "²": "^2",
        "³": "^3",
        "−": "-",
        "–": "-",
        "×": r"\times ",
        "÷": r"\div ",
        "±": r"\pm ",
        "≤": r"\le ",
        "≥": r"\ge ",
        "≠": r"\ne ",
        "≈": r"\approx ",
        "→": r"\to ",
        "⇒": r"\Rightarrow ",
        "θ": r"\theta ",
        "π": r"\pi ",
    }
    for k, v in uni_map.items():
        if k in s:
            s = s.replace(k, v)
    return s


class _FallbackMathSingle(Text):
    def set_color_by_tex(self, *args, **kwargs):
        if len(args) >= 2:
            self.set_color(args[1])
        return self

    def set_color_by_tex_to_color_map(self, *args, **kwargs):
        return self


class _FallbackMathGroup(VGroup):
    def set_color_by_tex(self, *args, **kwargs):
        return self

    def set_color_by_tex_to_color_map(self, *args, **kwargs):
        return self


def _build_unicode_math(*tex_strings, font_size: float = 36, color=None):
    eff_fs = max(16, int(round(float(font_size) * 0.72)))
    eff_col = _mm_remap_invisible_color(color)
    parts = [_latex_to_unicode_text(t) for t in tex_strings if str(t).strip()]
    if len(parts) <= 1:
        return _FallbackMathSingle(parts[0] if parts else " ", font_size=eff_fs, color=eff_col)
    mobs = [_FallbackMathSingle(p, font_size=eff_fs, color=eff_col) for p in parts]
    return _FallbackMathGroup(*mobs).arrange(RIGHT, buff=0.1)


_MM_TEXT_SCALE = 1.0
_MM_OBJECT_SCALE = 1.0
_MM_FRAME_SCALE = 1.0
_MM_ACTIVE_PALETTE_ID = "classic_white"
_MM_PALETTE_EXPLICITLY_SET = False
_MM_FAST_PREVIEW_SKIP_LATEX = False


def MathTex(*tex_strings, font_size: float = 36, color=None, **kwargs):  # type: ignore[override]
    eff_fs = max(12.0, float(font_size))
    eff_col = _mm_remap_invisible_color(color)
    if _HAS_LATEX and not _MM_FAST_PREVIEW_SKIP_LATEX:
        try:
            return _ORIG_MATHTEX(*tex_strings, font_size=eff_fs, color=eff_col, **kwargs)
        except Exception:
            cleaned = tuple(_sanitize_latex_input(t) for t in tex_strings)
            try:
                return _ORIG_MATHTEX(*cleaned, font_size=eff_fs, color=eff_col, **kwargs)
            except Exception as err:
                print(f"[cdc_math_lib] MathTex LaTeX fallback for {tex_strings!r}: {err}")
    return _build_unicode_math(*tex_strings, font_size=eff_fs, color=eff_col)


def Tex(*tex_strings, font_size: float = 34, color=None, **kwargs):  # type: ignore[override]
    eff_fs = max(12.0, float(font_size))
    eff_col = _mm_remap_invisible_color(color)
    if _HAS_LATEX and not _MM_FAST_PREVIEW_SKIP_LATEX:
        try:
            return _ORIG_TEX(*tex_strings, font_size=eff_fs, color=eff_col, **kwargs)
        except Exception:
            cleaned = tuple(_sanitize_latex_input(t) for t in tex_strings)
            try:
                return _ORIG_TEX(*cleaned, font_size=eff_fs, color=eff_col, **kwargs)
            except Exception as err:
                print(f"[cdc_math_lib] Tex LaTeX fallback for {tex_strings!r}: {err}")
    return _build_unicode_math(*tex_strings, font_size=eff_fs, color=eff_col)


PDF_PALETTES = {
    "warm_editorial": {
        "light": True,
        "bg": "#F8F4E8",
        "primary": "#1E242B",
        "secondary": "#2A6F97",
        "construction": "#9C9588",
        "highlight": "#E07A5F",
        "result": "#2D6A4F",
        "emphasis": "#C1121F",
        "alert": "#C1121F",
        "text": "#1E242B",
        "muted": "#5C574F",
        "grid": "#D6CFC0",
        "card_fill": "#EFEAD8",
    },
    "crisp_studio": {
        "light": True,
        "bg": "#F4F7FA",
        "primary": "#0F172A",
        "secondary": "#2563EB",
        "construction": "#94A3B8",
        "highlight": "#F59E0B",
        "result": "#7C3AED",
        "emphasis": "#E11D48",
        "alert": "#E11D48",
        "text": "#0F172A",
        "muted": "#475569",
        "grid": "#CBD5E1",
        "card_fill": "#E2E8F0",
    },
    "soft_botanical": {
        "light": True,
        "bg": "#FAF6F0",
        "primary": "#2B2D42",
        "secondary": "#008080",
        "construction": "#8D99AE",
        "highlight": "#D90429",
        "result": "#388E3C",
        "emphasis": "#D90429",
        "alert": "#D90429",
        "text": "#2B2D42",
        "muted": "#52596E",
        "grid": "#D8D0C5",
        "card_fill": "#EFE9DD",
    },
    "classic_white": {
        "light": True,
        "bg": "#FFFFFF",
        "primary": "#0F172A",
        "secondary": "#1D4ED8",
        "construction": "#64748B",
        "highlight": "#D97706",
        "result": "#059669",
        "emphasis": "#E11D48",
        "alert": "#E11D48",
        "text": "#0F172A",
        "muted": "#475569",
        "grid": "#CBD5E1",
        "card_fill": "#EFF6FF",
    },
    "deep_slate": {
        "light": False,
        "bg": "#1C2536",
        "primary": "#F4F6F8",
        "secondary": "#00E5FF",
        "construction": "#78909C",
        "highlight": "#FFD54F",
        "result": "#00E676",
        "emphasis": "#FF5252",
        "alert": "#FF5252",
        "text": "#F4F6F8",
        "muted": "#B0BEC5",
        "grid": "#2D3B55",
        "card_fill": "#243045",
    },
    "charcoal_obsidian": {
        "light": False,
        "bg": "#121212",
        "primary": "#F4F6F8",
        "secondary": "#00E5FF",
        "construction": "#78909C",
        "highlight": "#FFD54F",
        "result": "#00E676",
        "emphasis": "#FF5252",
        "alert": "#FF5252",
        "text": "#F4F6F8",
        "muted": "#B0BEC5",
        "grid": "#262626",
        "card_fill": "#1E1E1E",
    },
    "midnight_teal": {
        "light": False,
        "bg": "#0D1F22",
        "primary": "#F4F6F8",
        "secondary": "#00E5FF",
        "construction": "#78909C",
        "highlight": "#FFD54F",
        "result": "#00E676",
        "emphasis": "#FF5252",
        "alert": "#FF5252",
        "text": "#F4F6F8",
        "muted": "#B0BEC5",
        "grid": "#18363B",
        "card_fill": "#132D31",
    },
}


def is_light_color(hex_or_color) -> bool:
    s = str(hex_or_color).strip().lower()
    if s in ("#ffffff", "#f8fafc", "#fafafa", "#f8f4e8", "#f4f7fa", "#faf6f0", "white"):
        return True
    if s.startswith("#") and len(s) == 7:
        try:
            r = int(s[1:3], 16)
            g = int(s[3:5], 16)
            b = int(s[5:7], 16)
            lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
            return lum >= 145.0
        except Exception:
            pass
    return False


def get_pdf_palette(palette_id: str | None = None) -> dict:
    key = str(palette_id or _MM_ACTIVE_PALETTE_ID or "classic_white").strip().lower()
    if key in PDF_PALETTES:
        return dict(PDF_PALETTES[key])
    return dict(PDF_PALETTES["classic_white"] if is_light_color(key) else PDF_PALETTES["deep_slate"])


get_theme_palette = get_pdf_palette


def _mm_color_to_rgb(col) -> tuple[float, float, float] | None:
    if col is None:
        return None
    try:
        if hasattr(col, "to_rgb"):
            rgb = col.to_rgb()
            return (float(rgb[0]), float(rgb[1]), float(rgb[2]))
    except Exception:
        pass
    s = str(col).strip().lower()
    named = {
        "white": (1.0, 1.0, 1.0),
        "black": (0.0, 0.0, 0.0),
    }
    if s in named:
        return named[s]
    if s.startswith("#") and len(s) == 7:
        try:
            return (
                int(s[1:3], 16) / 255.0,
                int(s[3:5], 16) / 255.0,
                int(s[5:7], 16) / 255.0,
            )
        except Exception:
            return None
    if s.startswith("#") and len(s) == 4:
        try:
            return (
                int(s[1] * 2, 16) / 255.0,
                int(s[2] * 2, 16) / 255.0,
                int(s[3] * 2, 16) / 255.0,
            )
        except Exception:
            return None
    return None


def _mm_colors_too_close(col_a, col_b, threshold: float = 0.14) -> bool:
    ra = _mm_color_to_rgb(col_a)
    rb = _mm_color_to_rgb(col_b)
    if ra is None or rb is None:
        return False
    dist = ((ra[0] - rb[0]) ** 2 + (ra[1] - rb[1]) ** 2 + (ra[2] - rb[2]) ** 2) ** 0.5
    return dist <= threshold


def _mm_active_bg_color() -> str:
    if _MM_PALETTE_EXPLICITLY_SET and _MM_ACTIVE_PALETTE_ID:
        return str(get_pdf_palette(_MM_ACTIVE_PALETTE_ID)["bg"])
    try:
        import manim as _m_cfg_pkg
        bg = getattr(getattr(_m_cfg_pkg, "config", None), "background_color", None)
        if bg is not None and _mm_color_to_rgb(bg) is not None:
            return str(bg)
    except Exception:
        pass
    return str(get_pdf_palette(_MM_ACTIVE_PALETTE_ID or "classic_white")["bg"])


def _mm_active_is_light() -> bool:
    if _MM_PALETTE_EXPLICITLY_SET and _MM_ACTIVE_PALETTE_ID:
        return bool(get_pdf_palette(_MM_ACTIVE_PALETTE_ID).get("light", True))
    try:
        import manim as _m_cfg_pkg
        bg = getattr(getattr(_m_cfg_pkg, "config", None), "background_color", None)
        if bg is not None:
            rgb = _mm_color_to_rgb(bg)
            if rgb is not None:
                lum = 255.0 * (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2])
                return lum >= 145.0
    except Exception:
        pass
    return bool(get_pdf_palette(_MM_ACTIVE_PALETTE_ID or "classic_white").get("light", True))


def _mm_default_ink() -> str:
    if _MM_ACTIVE_PALETTE_ID and _MM_ACTIVE_PALETTE_ID in PDF_PALETTES:
        return str(PDF_PALETTES[_MM_ACTIVE_PALETTE_ID]["text"])
    return "#0F172A" if _mm_active_is_light() else "#F4F6F8"


def _mm_default_muted() -> str:
    if _MM_ACTIVE_PALETTE_ID and _MM_ACTIVE_PALETTE_ID in PDF_PALETTES:
        return str(PDF_PALETTES[_MM_ACTIVE_PALETTE_ID]["muted"])
    return "#475569" if _mm_active_is_light() else "#B0BEC5"


def _mm_is_invisible_on_active_bg(color) -> bool:
    if color is None:
        return True
    bg = _mm_active_bg_color()
    if _mm_colors_too_close(color, bg, threshold=0.14):
        return True
    if _mm_active_is_light() and _mm_colors_too_close(color, "#FFFFFF", threshold=0.08):
        return True
    if (not _mm_active_is_light()) and _mm_colors_too_close(color, "#000000", threshold=0.08):
        return True
    return False


def _mm_remap_invisible_color(color, fallback_role: str = "text"):
    if color is None or _mm_is_invisible_on_active_bg(color):
        return _mm_default_muted() if fallback_role == "muted" else _mm_default_ink()
    return color



def is_portrait() -> bool:
    return float(config.frame_width) < float(config.frame_height)


def fit_to_frame(mobject: Mobject, width_ratio: float = 0.88, height_ratio: float = 0.82) -> Mobject:
    """Safely scales mobject only if it exceeds the comfortable visible frame bounds."""
    if getattr(mobject, "_mm_is_watermark", False):
        return mobject
    max_w = float(config.frame_width) * width_ratio
    max_h = float(config.frame_height) * height_ratio
    if mobject.width > max_w and mobject.width > 1e-6:
        mobject.scale_to_fit_width(max_w)
    if mobject.height > max_h and mobject.height > 1e-6:
        mobject.scale_to_fit_height(max_h)
    return mobject


MM_MATH_FONT = ""


def _pick_math_font() -> str:
    """Pick a book-style (serif) font that is really installed. Asking Pango for a missing font makes
    Manim print a huge warning for every Text object and slows the render a lot."""
    try:
        import manimpango
        have = set(manimpango.list_fonts())
    except Exception:
        return ""
    for f in (
        MM_MATH_FONT,
        "Latin Modern Roman",
        "STIX Two Text",
        "Liberation Serif",
        "Noto Serif",
        "DejaVu Serif",
        "Serif",
    ):
        if f and f in have:
            return f
    return ""


MATH_FONT = _pick_math_font()


def detect_font(preferred_fonts: list[str] | None = None) -> str:
    """Safe in-process font lookup via manimpango (returns '' if none installed so Pango never warns)."""
    fonts = preferred_fonts or [
        "Noto Sans Devanagari",
        "Noto Sans",
        "Mangal",
        "Lohit Devanagari",
    ]
    try:
        import manimpango

        installed = set(manimpango.list_fonts())
        for font in fonts:
            if font and font in installed:
                return font
    except Exception:
        pass
    return ""


# Compatibility wrappers for common ManimGL / LLM-referenced animation names
def SlideIn(mobject, direction=DOWN, shift=None, **kwargs):
    vec = shift if shift is not None else direction
    return FadeIn(mobject, shift=vec, **kwargs)


def SlideOut(mobject, direction=UP, shift=None, **kwargs):
    vec = shift if shift is not None else direction
    return FadeOut(mobject, shift=vec, **kwargs)


def ZoomIn(mobject, **kwargs):
    return GrowFromCenter(mobject, **kwargs)


PopIn = ZoomIn
ShowCreation = Create
TexMobject = MathTex
TextMobject = Tex


def Cuboid(length: float = 3.0, width: float = 2.0, height: float = 1.5, **kwargs):
    return Prism(dimensions=[length, width, height], **kwargs)


def SmallDot(point=ORIGIN, radius: float = 0.04, **kwargs):
    return Dot(point=point, radius=radius, **kwargs)


def get_theme_palette(bg_color: str = "#F8F4E8") -> dict:
    s = str(bg_color or "#F8F4E8").strip().lower()
    for p in PDF_PALETTES.values():
        if p["bg"].lower() == s:
            return dict(p)
    if s in PDF_PALETTES:
        return dict(PDF_PALETTES[s])
    light = is_light_color(bg_color)
    return {
        "light": light,
        "bg": bg_color,
        "primary": "#2A6F97" if light else "#00E5FF",
        "secondary": "#2A6F97" if light else "#00E5FF",
        "construction": "#9C9588" if light else "#78909C",
        "highlight": "#E07A5F" if light else "#FFD54F",
        "result": "#2D6A4F" if light else "#00E676",
        "emphasis": "#C1121F" if light else "#FF5252",
        "alert": "#C1121F" if light else "#FF5252",
        "text": "#1E242B" if light else "#F4F6F8",
        "muted": "#5C574F" if light else "#B0BEC5",
        "grid": "#D6CFC0" if light else "#2D3B55",
        "card_fill": "#EFEAD8" if light else "#243045",
    }


def _unit(v: np.ndarray) -> np.ndarray:
    norm = np.linalg.norm(v)
    if norm < 1e-8:
        return np.array([1.0, 0.0, 0.0])
    return v / norm


def labeled_point(
    pos: np.ndarray | list[float],
    label: str,
    direction: np.ndarray = UP,
    buff: float = 0.22,
    dot_color=BLUE,
    text_color=None,
    font_size: int = 24,
) -> VGroup:
    pt = np.array(pos, dtype=float)
    dot = Dot(pt, color=dot_color, radius=0.06)
    txt = Text(label, font_size=font_size, color=_mm_remap_invisible_color(text_color)).next_to(dot, direction, buff=buff)
    return VGroup(dot, txt)


def triangle_with_vertices(
    A: np.ndarray | list[float],
    B: np.ndarray | list[float],
    C: np.ndarray | list[float],
    labels: tuple[str, str, str] = ("A", "B", "C"),
    stroke_color=BLUE,
    text_color=None,
    font_size: int = 26,
    stroke_width: float = 4.0,
) -> VGroup:
    pA = np.array(A, dtype=float)
    pB = np.array(B, dtype=float)
    pC = np.array(C, dtype=float)
    centroid = (pA + pB + pC) / 3.0
    poly = Polygon(pA, pB, pC, color=stroke_color, stroke_width=stroke_width)
    t_col = _mm_remap_invisible_color(text_color)

    lbl_group = VGroup()
    for pt, name in zip((pA, pB, pC), labels):
        out_dir = _unit(pt - centroid)
        dot = Dot(pt, color=stroke_color, radius=0.06)
        lbl = Text(name, font_size=font_size, color=t_col).move_to(pt + out_dir * 0.36)
        lbl_group.add(dot, lbl)
    return VGroup(poly, lbl_group)


def angle_arc_with_label(
    vertex: np.ndarray | list[float],
    p1: np.ndarray | list[float],
    p2: np.ndarray | list[float],
    radius: float = 0.45,
    label_text: str = "",
    color=YELLOW,
    text_color=None,
    font_size: int = 22,
    label_offset: float = 0.34,
    label: str | None = None,
) -> VGroup:
    V = np.array(vertex, dtype=float)
    u1 = _unit(np.array(p1, dtype=float) - V)
    u2 = _unit(np.array(p2, dtype=float) - V)

    a1 = float(np.arctan2(u1[1], u1[0]))
    a2 = float(np.arctan2(u2[1], u2[0]))

    # Choose shortest interior sweep
    diff = (a2 - a1) % TAU
    if diff > PI:
        start_angle = a2
        sweep = TAU - diff
    else:
        start_angle = a1
        sweep = diff

    arc = Arc(
        radius=radius,
        start_angle=start_angle,
        angle=sweep,
        arc_center=V,
        color=color,
        stroke_width=3.2,
    )
    group = VGroup(arc)
    eff_label = label if (label is not None and str(label).strip() != "") else label_text
    if eff_label:
        mid_angle = start_angle + sweep / 2.0
        bisector = np.array([np.cos(mid_angle), np.sin(mid_angle), 0.0])
        lbl = Text(str(eff_label), font_size=font_size, color=_mm_remap_invisible_color(text_color))
        lbl.move_to(V + bisector * (radius + label_offset))
        group.add(lbl)
    return group


def safe_clamp(val: float, min_val: float, max_val: float) -> float:
    return max(float(min_val), min(float(max_val), float(val)))


def safe_distance(d: float) -> float:
    return max(0.3, float(d))


def safe_angle(theta_deg: float) -> float:
    return min(max(float(theta_deg), 1.0), 89.0)



def right_angle_marker(
    vertex: np.ndarray | list[float],
    p1: np.ndarray | list[float],
    p2: np.ndarray | list[float],
    size: float = 0.28,
    color=YELLOW,
) -> VMobject:
    V = np.array(vertex, dtype=float)
    u1 = _unit(np.array(p1, dtype=float) - V)
    u2 = _unit(np.array(p2, dtype=float) - V)
    dot_prod = float(np.dot(u1, u2))
    if abs(dot_prod) > 0.02:
        raise ValueError(
            f"right_angle_marker called on non-perpendicular rays (cos(theta)={dot_prod:.3f})"
        )
    c1 = V + u1 * size
    c2 = V + u1 * size + u2 * size
    c3 = V + u2 * size
    return VMobject(color=color, stroke_width=2.5).set_points_as_corners([c1, c2, c3])


def equal_side_ticks(
    p1: np.ndarray | list[float],
    p2: np.ndarray | list[float],
    num_ticks: int = 1,
    tick_len: float = 0.16,
    spacing: float = 0.09,
    color=YELLOW,
) -> VGroup:
    A = np.array(p1, dtype=float)
    B = np.array(p2, dtype=float)
    mid = (A + B) / 2.0
    d = _unit(B - A)
    perp = np.array([-d[1], d[0], 0.0])
    ticks = VGroup()
    offsets = [(i - (num_ticks - 1) / 2.0) * spacing for i in range(num_ticks)]
    for off in offsets:
        c = mid + d * off
        ticks.add(Line(c - perp * (tick_len / 2.0), c + perp * (tick_len / 2.0), color=color, stroke_width=2.5))
    return ticks


def parallel_arrows(
    p1: np.ndarray | list[float],
    p2: np.ndarray | list[float],
    num_arrows: int = 1,
    arrow_size: float = 0.14,
    spacing: float = 0.14,
    color=YELLOW,
) -> VGroup:
    A = np.array(p1, dtype=float)
    B = np.array(p2, dtype=float)
    mid = (A + B) / 2.0
    d = _unit(B - A)
    perp = np.array([-d[1], d[0], 0.0])
    arrows = VGroup()
    offsets = [(i - (num_arrows - 1) / 2.0) * spacing for i in range(num_arrows)]
    for off in offsets:
        tip = mid + d * off
        wing1 = tip - d * arrow_size + perp * (arrow_size * 0.65)
        wing2 = tip - d * arrow_size - perp * (arrow_size * 0.65)
        chevron = VMobject(color=color, stroke_width=2.8).set_points_as_corners([wing1, tip, wing2])
        arrows.add(chevron)
    return arrows


def perpendicular_bisector_geometry(
    p1: np.ndarray | list[float],
    p2: np.ndarray | list[float],
    radius_factor: float = 0.68,
) -> dict:
    A = np.array(p1, dtype=float)
    B = np.array(p2, dtype=float)
    dist = float(np.linalg.norm(B - A))
    r = dist * max(radius_factor, 0.58)
    M = (A + B) / 2.0
    d = _unit(B - A)
    perp = np.array([-d[1], d[0], 0.0])
    h = float(np.sqrt(max(r * r - (dist / 2.0) ** 2, 0.01)))
    P_top = M + perp * h
    P_bot = M - perp * h
    return {
        "A": A,
        "B": B,
        "M": M,
        "P_top": P_top,
        "P_bot": P_bot,
        "radius": r,
        "perp": perp,
    }


def cdc_coordinate_axes(
    x_range: tuple[float, float, float] = (-5, 5, 1),
    y_range: tuple[float, float, float] = (-4, 6, 1),
    x_length: float | None = None,
    y_length: float | None = None,
    bg_color: str = "#FFFFFF",
) -> tuple[NumberPlane, Axes]:
    pal = get_theme_palette(bg_color)
    portrait = is_portrait()
    eff_x_len = x_length if x_length is not None else (6.4 if portrait else 8.8)
    eff_y_len = y_length if y_length is not None else (5.8 if portrait else 5.6)
    plane = NumberPlane(
        x_range=x_range,
        y_range=y_range,
        x_length=eff_x_len,
        y_length=eff_y_len,
        background_line_style={
            "stroke_color": pal["grid"],
            "stroke_width": 1,
            "stroke_opacity": 0.35,
        },
        axis_config={"stroke_opacity": 0},
    )
    axes = Axes(
        x_range=x_range,
        y_range=y_range,
        x_length=eff_x_len,
        y_length=eff_y_len,
        axis_config={
            "color": pal["text"],
            "include_numbers": True,
            "font_size": 20,
            "exclude_origin_tick": True,
        },
        tips=True,
    )
    return plane, axes


def quadratic_features(a: float, b: float, c: float) -> dict:
    if abs(a) < 1e-9:
        raise ValueError("Coefficient 'a' must be non-zero for a quadratic function.")
    vx = -b / (2.0 * a)
    vy = a * vx * vx + b * vx + c
    disc = b * b - 4.0 * a * c
    roots: list[float] = []
    if disc > 1e-9:
        sq = float(np.sqrt(disc))
        roots = sorted([(-b - sq) / (2.0 * a), (-b + sq) / (2.0 * a)])
    elif abs(disc) <= 1e-9:
        roots = [vx]
    return {
        "vertex": (vx, vy),
        "y_intercept": (0.0, c),
        "discriminant": disc,
        "roots": roots,
    }


def cdc_venn_2set(
    label_a: str = "A",
    label_b: str = "B",
    mode: str = "union",
    bg_color: str = "#FFFFFF",
) -> VGroup:
    pal = get_theme_palette(bg_color)
    portrait = is_portrait()
    rad = 1.65 if portrait else 1.85
    offset = 0.9 if portrait else 1.05
    cA = Circle(radius=rad, color=pal["primary"], stroke_width=3).shift(LEFT * offset)
    cB = Circle(radius=rad, color=pal["highlight"], stroke_width=3).shift(RIGHT * offset)

    if mode == "intersection":
        region = Intersection(cA, cB, color=pal["result"], fill_opacity=0.45, stroke_width=0)
    elif mode == "difference_ab":
        region = Difference(cA, cB, color=pal["result"], fill_opacity=0.45, stroke_width=0)
    else:
        region = Union(cA, cB, color=pal["result"], fill_opacity=0.35, stroke_width=0)

    tA = Text(label_a, font_size=28, color=pal["text"]).next_to(cA, UP + LEFT, buff=0.1)
    tB = Text(label_b, font_size=28, color=pal["text"]).next_to(cB, UP + RIGHT, buff=0.1)
    return VGroup(region, cA, cB, tA, tB)


def algebraic_square_identity_model(
    a_len: float = 2.2,
    b_len: float = 1.0,
    bg_color: str = "#FFFFFF",
) -> dict:
    """Builds exact geometric regions for (a + b)^2 = a^2 + 2ab + b^2."""
    pal = get_theme_palette(bg_color)
    total = a_len + b_len
    origin = np.array([-total / 2.0, -total / 2.0, 0.0])

    sq_a2 = Rectangle(width=a_len, height=a_len, color=pal["primary"], fill_opacity=0.35, stroke_width=2.5)
    sq_a2.move_to(origin + np.array([a_len / 2.0, b_len + a_len / 2.0, 0.0]))
    lbl_a2 = MathTex("a^2", font_size=32, color=pal["text"]).move_to(sq_a2)

    rect_ab_top = Rectangle(width=b_len, height=a_len, color=pal["highlight"], fill_opacity=0.35, stroke_width=2.5)
    rect_ab_top.move_to(origin + np.array([a_len + b_len / 2.0, b_len + a_len / 2.0, 0.0]))
    lbl_ab1 = MathTex("ab", font_size=28, color=pal["text"]).move_to(rect_ab_top)

    rect_ab_bot = Rectangle(width=a_len, height=b_len, color=pal["highlight"], fill_opacity=0.35, stroke_width=2.5)
    rect_ab_bot.move_to(origin + np.array([a_len / 2.0, b_len / 2.0, 0.0]))
    lbl_ab2 = MathTex("ab", font_size=28, color=pal["text"]).move_to(rect_ab_bot)

    sq_b2 = Rectangle(width=b_len, height=b_len, color=pal["result"], fill_opacity=0.4, stroke_width=2.5)
    sq_b2.move_to(origin + np.array([a_len + b_len / 2.0, b_len / 2.0, 0.0]))
    lbl_b2 = MathTex("b^2", font_size=28, color=pal["text"]).move_to(sq_b2)

    return {
        "a2": VGroup(sq_a2, lbl_a2),
        "ab1": VGroup(rect_ab_top, lbl_ab1),
        "ab2": VGroup(rect_ab_bot, lbl_ab2),
        "b2": VGroup(sq_b2, lbl_b2),
        "all": VGroup(sq_a2, lbl_a2, rect_ab_top, lbl_ab1, rect_ab_bot, lbl_ab2, sq_b2, lbl_b2),
    }


def cdc_histogram(
    intervals: list[str],
    frequencies: list[float],
    bg_color: str = "#FFFFFF",
) -> VGroup:
    """Creates a mathematically accurate histogram with zero gap between adjacent class bars."""
    pal = get_theme_palette(bg_color)
    portrait = is_portrait()
    max_freq = max(frequencies) if frequencies else 5
    y_max = max(5.0, float(max_freq) * 1.25)
    step = max(1, int(round(y_max / 5.0)))
    chart = BarChart(
        values=frequencies,
        bar_names=intervals,
        y_range=[0, y_max, step],
        x_length=6.2 if portrait else 8.2,
        y_length=4.6 if portrait else 4.8,
        bar_width=1.0,
        bar_colors=[pal["primary"]],
        axis_config={"color": pal["text"], "font_size": 20},
    )
    labels = chart.get_bar_labels(font_size=20, color=pal["highlight"])
    return VGroup(chart, labels)


def cdc_pie_chart(
    values: list[float],
    labels: list[str] | None = None,
    colors: list | None = None,
    radius: float | None = None,
    bg_color: str = "#FFFFFF",
) -> VGroup:
    """Creates a clean labelled pie chart from numeric frequencies or percentages."""
    pal = get_theme_palette(bg_color)
    portrait = is_portrait()
    eff_radius = radius if radius is not None else (1.95 if portrait else 2.25)
    total = float(sum(values)) if values else 1.0
    if total <= 0:
        total = 1.0
    palette = colors or [pal["primary"], pal["highlight"], pal["result"], pal["emphasis"], PURPLE, TEAL]
    group = VGroup()
    angle_cursor = PI / 2.0
    for idx, val in enumerate(values):
        frac = float(val) / total
        sweep = -frac * TAU
        color = palette[idx % len(palette)]
        sector = Sector(
            radius=eff_radius,
            start_angle=angle_cursor,
            angle=sweep,
            fill_color=color,
            fill_opacity=0.82,
            stroke_color=pal["bg"],
            stroke_width=2.5,
        )
        mid = angle_cursor + sweep / 2.0
        pct = round(frac * 100)
        lbl_str = f"{labels[idx]} ({pct}%)" if labels and idx < len(labels) else f"{pct}%"
        lbl = Text(lbl_str, font_size=19, color=pal["text"])
        lbl.move_to(np.array([np.cos(mid), np.sin(mid), 0.0]) * (eff_radius + 0.56))
        group.add(sector, lbl)
        angle_cursor += sweep
    fit_to_frame(group, width_ratio=0.9, height_ratio=0.65)
    return group


def PieChart(values, labels=None, colors=None, radius=None, **kwargs):
    return cdc_pie_chart(values=values, labels=labels, colors=colors, radius=radius)


def _build_follow_icon(accent, bg_col, scale_f: float = 1.0) -> VGroup:
    circle = Circle(radius=0.28 * scale_f, color=accent, fill_color=accent, fill_opacity=0.18, stroke_width=2.5)
    head = Circle(radius=0.075 * scale_f, color=accent, fill_color=accent, fill_opacity=1.0, stroke_width=0).shift(
        UP * 0.065 * scale_f + LEFT * 0.04 * scale_f
    )
    shoulders = Arc(
        radius=0.13 * scale_f,
        start_angle=0.15 * PI,
        angle=0.7 * PI,
        color=accent,
        stroke_width=3.0 * scale_f,
    ).move_to(DOWN * 0.10 * scale_f + LEFT * 0.04 * scale_f)
    plus_v = Line(UP * 0.06 * scale_f, DOWN * 0.06 * scale_f, color=accent, stroke_width=3.0 * scale_f).shift(
        RIGHT * 0.13 * scale_f + UP * 0.05 * scale_f
    )
    plus_h = Line(LEFT * 0.06 * scale_f, RIGHT * 0.06 * scale_f, color=accent, stroke_width=3.0 * scale_f).shift(
        RIGHT * 0.13 * scale_f + UP * 0.05 * scale_f
    )
    return VGroup(circle, head, shoulders, plus_v, plus_h)


def _build_comment_icon(accent, scale_f: float = 1.0) -> VGroup:
    bubble = RoundedRectangle(
        width=0.46 * scale_f,
        height=0.34 * scale_f,
        corner_radius=0.08 * scale_f,
        color=accent,
        fill_color=accent,
        fill_opacity=0.16,
        stroke_width=2.5,
    )
    tail = Polygon(
        np.array([-0.12, -0.16, 0.0]) * scale_f,
        np.array([-0.01, -0.16, 0.0]) * scale_f,
        np.array([-0.15, -0.27, 0.0]) * scale_f,
        color=accent,
        fill_color=accent,
        fill_opacity=0.9,
        stroke_width=1.5,
    )
    dots = VGroup(
        Dot(LEFT * 0.10 * scale_f, radius=0.028 * scale_f, color=accent),
        Dot(ORIGIN, radius=0.028 * scale_f, color=accent),
        Dot(RIGHT * 0.10 * scale_f, radius=0.028 * scale_f, color=accent),
    )
    return VGroup(bubble, tail, dots)


def _build_thumb_icon(accent, scale_f: float = 1.0) -> VGroup:
    cuff = RoundedRectangle(
        width=0.13 * scale_f,
        height=0.25 * scale_f,
        corner_radius=0.03 * scale_f,
        color=accent,
        fill_color=accent,
        fill_opacity=0.9,
        stroke_width=1.5,
    ).shift(LEFT * 0.14 * scale_f + DOWN * 0.04 * scale_f)
    palm = Polygon(
        np.array([-0.06, -0.16, 0.0]) * scale_f,
        np.array([0.16, -0.16, 0.0]) * scale_f,
        np.array([0.21, 0.04, 0.0]) * scale_f,
        np.array([0.05, 0.05, 0.0]) * scale_f,
        np.array([0.06, 0.22, 0.0]) * scale_f,
        np.array([-0.03, 0.22, 0.0]) * scale_f,
        np.array([-0.07, 0.05, 0.0]) * scale_f,
        color=accent,
        fill_color=accent,
        fill_opacity=0.88,
        stroke_width=1.5,
    )
    return VGroup(cuff, palm)


def _build_share_icon(accent, scale_f: float = 1.0) -> VGroup:
    p_left = np.array([-0.13, 0.0, 0.0]) * scale_f
    p_top = np.array([0.13, 0.14, 0.0]) * scale_f
    p_bot = np.array([0.13, -0.14, 0.0]) * scale_f
    l1 = Line(p_left, p_top, color=accent, stroke_width=2.8 * scale_f)
    l2 = Line(p_left, p_bot, color=accent, stroke_width=2.8 * scale_f)
    d1 = Dot(p_left, radius=0.055 * scale_f, color=accent)
    d2 = Dot(p_top, radius=0.055 * scale_f, color=accent)
    d3 = Dot(p_bot, radius=0.055 * scale_f, color=accent)
    return VGroup(l1, l2, d1, d2, d3)


def _make_action_button(
    icon: Mobject,
    text_str: str,
    accent,
    bg_fill,
    text_color,
    width: float,
    height: float,
    font_size: int,
    pill_label: str | None = None,
) -> dict:
    card = RoundedRectangle(
        width=width,
        height=height,
        corner_radius=height * 0.28,
        color=accent,
        fill_color=bg_fill,
        fill_opacity=0.95,
        stroke_width=3.0,
    )
    lbl = Text(text_str, font_size=font_size, color=text_color, weight=BOLD)
    inner_items = [icon, lbl]
    pill = None
    if pill_label:
        pill_box = RoundedRectangle(
            width=1.45,
            height=height * 0.52,
            corner_radius=height * 0.26,
            color=accent,
            fill_color=accent,
            fill_opacity=0.92,
            stroke_width=0,
        )
        pill_txt = Text(pill_label, font_size=max(16, font_size - 8), color=bg_fill, weight=BOLD).move_to(pill_box)
        pill = VGroup(pill_box, pill_txt)
        inner_items.append(pill)

    content = VGroup(*inner_items).arrange(RIGHT, buff=0.26).move_to(card)
    if content.width > width * 0.88:
        content.scale_to_fit_width(width * 0.88)
        content.move_to(card)

    return {
        "group": VGroup(card, content),
        "card": card,
        "icon": icon,
        "label": lbl,
        "pill": pill,
        "pill_box": pill[0] if pill else None,
        "pill_txt": pill[1] if pill else None,
    }


class MathStuffOutroScene(Scene):
    """Animated branded closing scene: Follow Math's Stuff / Comment / Like / Share."""

    outro_bg = "#F8F4E8"

    def construct(self):
        bg = getattr(self, "outro_bg", "#F8F4E8")
        self.camera.background_color = bg
        pal = get_theme_palette(bg)
        light = pal["light"]
        portrait = is_portrait()

        card_fill = pal["card_fill"]
        txt_col = pal["text"]
        sub_col = pal["muted"]

        c_follow = pal["secondary"]
        c_comment = pal["result"]
        c_like = pal["highlight"]
        c_share = "#7C3AED" if light else "#C084FC"
        c_followed = pal["result"]

        kicker = Text("Thanks for learning with us!", font_size=24 if portrait else 26, color=sub_col)

        if portrait:
            follow_btn = _make_action_button(
                _build_follow_icon(c_follow, card_fill, 1.15),
                "Follow Math's Stuff",
                c_follow,
                card_fill,
                txt_col,
                width=6.5,
                height=1.35,
                font_size=28,
                pill_label="+ Follow",
            )
            comment_btn = _make_action_button(
                _build_comment_icon(c_comment, 1.15),
                "Comment",
                c_comment,
                card_fill,
                txt_col,
                width=5.4,
                height=1.18,
                font_size=28,
            )
            like_btn = _make_action_button(
                _build_thumb_icon(c_like, 1.25),
                "Like",
                c_like,
                card_fill,
                txt_col,
                width=5.4,
                height=1.18,
                font_size=28,
            )
            share_btn = _make_action_button(
                _build_share_icon(c_share, 1.15),
                "Share",
                c_share,
                card_fill,
                txt_col,
                width=5.4,
                height=1.18,
                font_size=28,
            )
            layout = VGroup(
                kicker,
                follow_btn["group"],
                comment_btn["group"],
                like_btn["group"],
                share_btn["group"],
            ).arrange(DOWN, buff=0.52)
            layout.move_to(ORIGIN)
            fit_to_frame(layout, width_ratio=0.90, height_ratio=0.84)
        else:
            follow_btn = _make_action_button(
                _build_follow_icon(c_follow, card_fill, 1.25),
                "Follow Math's Stuff",
                c_follow,
                card_fill,
                txt_col,
                width=8.2,
                height=1.48,
                font_size=34,
                pill_label="+ Follow",
            )
            comment_btn = _make_action_button(
                _build_comment_icon(c_comment, 1.15),
                "Comment",
                c_comment,
                card_fill,
                txt_col,
                width=3.55,
                height=1.32,
                font_size=28,
            )
            like_btn = _make_action_button(
                _build_thumb_icon(c_like, 1.25),
                "Like",
                c_like,
                card_fill,
                txt_col,
                width=3.55,
                height=1.32,
                font_size=28,
            )
            share_btn = _make_action_button(
                _build_share_icon(c_share, 1.15),
                "Share",
                c_share,
                card_fill,
                txt_col,
                width=3.55,
                height=1.32,
                font_size=28,
            )
            row = VGroup(comment_btn["group"], like_btn["group"], share_btn["group"]).arrange(RIGHT, buff=0.45)
            layout = VGroup(kicker, follow_btn["group"], row).arrange(DOWN, buff=0.62)
            layout.move_to(ORIGIN)
            fit_to_frame(layout, width_ratio=0.90, height_ratio=0.82)

        # Staggered cool entrance animations for Follow Math's Stuff + Comment + Like + Share
        self.play(FadeIn(kicker, shift=DOWN * 0.25), run_time=0.45)
        self.play(GrowFromCenter(follow_btn["group"]), run_time=0.60)

        self.play(
            LaggedStart(
                FadeIn(comment_btn["group"], shift=UP * 0.45, scale=0.9),
                FadeIn(like_btn["group"], shift=UP * 0.45, scale=0.9),
                FadeIn(share_btn["group"], shift=UP * 0.45, scale=0.9),
                lag_ratio=0.28,
                run_time=1.10,
            )
        )

        # Cool animated interactive button highlights & click ripples
        follow_ring = follow_btn["card"].copy().set_fill(opacity=0).set_stroke(c_followed, width=4)
        followed_txt = Text("Following", font_size=max(16, (28 if portrait else 34) - 9), color=card_fill, weight=BOLD)
        if follow_btn["pill_box"] is not None:
            followed_txt.move_to(follow_btn["pill_box"])
            if followed_txt.width > follow_btn["pill_box"].width * 0.84:
                followed_txt.scale_to_fit_width(follow_btn["pill_box"].width * 0.84)
        self.play(
            follow_btn["card"].animate.set_stroke(c_followed, width=4.5),
            follow_btn["pill_box"].animate.set_fill(c_followed, opacity=0.98).set_stroke(c_followed, width=0),
            FadeOut(follow_btn["pill_txt"], scale=0.85, run_time=0.22),
            follow_ring.animate.scale(1.12).set_stroke(opacity=0),
            run_time=0.45,
        )
        self.play(FadeIn(followed_txt, scale=1.08), run_time=0.30)

        # Like thumbs-up wobble + pulse, alongside Comment & Share shimmer
        self.play(
            Rotate(like_btn["icon"], angle=0.28, rate_func=there_and_back),
            Indicate(like_btn["group"], scale_factor=1.08, color=c_like),
            run_time=0.65,
        )
        self.play(
            LaggedStart(
                Indicate(comment_btn["group"], scale_factor=1.06, color=c_comment),
                Indicate(share_btn["group"], scale_factor=1.06, color=c_share),
                lag_ratio=0.35,
                run_time=0.85,
            )
        )
        self.wait(0.8)


# ==============================================================================
# Higher Mathematics & 3Blue1Brown-Style Visual Helpers
# Calculus, Real Analysis, Linear Algebra, and Complex Analysis
# ==============================================================================

def higher_math_axes(
    x_range: tuple[float, float, float] = (-4, 4, 1),
    y_range: tuple[float, float, float] = (-3, 3, 1),
    bg_color: str = "#FFFFFF",
    include_plane: bool = True,
    portrait_y_offset: float = 0.8,
) -> tuple[VGroup, Axes]:
    """
    Returns (bg_group, axes) sized generously for 16:9 Landscape or 9:16 Portrait.
    Matches the classic 3Blue1Brown subtle grid + crisp numbered axes aesthetic.
    """
    pal = get_theme_palette(bg_color)
    portrait = is_portrait()
    x_len = 6.4 if portrait else 8.8
    y_len = 5.4 if portrait else 5.2
    center_shift = UP * portrait_y_offset if portrait else ORIGIN

    axes = Axes(
        x_range=list(x_range),
        y_range=list(y_range),
        x_length=x_len,
        y_length=y_len,
        tips=True,
        axis_config={
            "color": pal["muted"],
            "stroke_width": 2.2,
            "include_numbers": True,
            "font_size": 20,
        },
    ).move_to(center_shift)

    bg_group = VGroup()
    if include_plane:
        plane = NumberPlane(
            x_range=list(x_range),
            y_range=list(y_range),
            x_length=x_len,
            y_length=y_len,
            background_line_style={
                "stroke_color": BLUE_D if not pal["light"] else BLUE_B,
                "stroke_width": 1.1,
                "stroke_opacity": 0.28,
            },
            axis_config={
                "stroke_opacity": 0.0,
            },
        ).move_to(axes.get_center())
        bg_group.add(plane)
    bg_group.add(axes)
    return bg_group, axes


def secant_to_tangent_rig(
    axes: Axes,
    func,
    x0: float,
    dx_tracker: ValueTracker,
    line_color=YELLOW,
    dot_color=RED,
    dx_color=TEAL,
    dy_color=GREEN,
    line_length: float = 4.6,
) -> VGroup:
    """
    Dynamic 3B1B derivative rig driven by a ValueTracker dx_tracker.
    Smoothly morphs the secant line + rise/run triangle into the exact tangent line as dx -> 0.
    """
    def _build():
        dx = float(dx_tracker.get_value())
        y0 = float(func(x0))
        p1 = axes.c2p(x0, y0)
        dot1 = Dot(p1, color=dot_color, radius=0.07)

        if abs(dx) < 0.02:
            # Numerical tangent derivative at x0
            h = 1e-4
            slope_math = (float(func(x0 + h)) - float(func(x0 - h))) / (2.0 * h)
            p_right = axes.c2p(x0 + 1.0, y0 + slope_math)
            v = p_right - p1
        else:
            y1 = float(func(x0 + dx))
            p2 = axes.c2p(x0 + dx, y1)
            v = p2 - p1

        norm = float(np.linalg.norm(v))
        dir_vec = v / norm if norm > 1e-6 else np.array([1.0, 0.0, 0.0])
        half_len = line_length * 0.5
        secant_line = Line(p1 - dir_vec * half_len, p1 + dir_vec * half_len, color=line_color, stroke_width=3.2)

        grp = VGroup(secant_line, dot1)
        if abs(dx) >= 0.06:
            y1 = float(func(x0 + dx))
            p2 = axes.c2p(x0 + dx, y1)
            corner = axes.c2p(x0 + dx, y0)
            run_line = DashedLine(p1, corner, color=dx_color, stroke_width=2.4)
            rise_line = DashedLine(corner, p2, color=dy_color, stroke_width=2.4)
            dot2 = Dot(p2, color=line_color, radius=0.065)
            grp.add(run_line, rise_line, dot2)
        return grp

    return always_redraw(_build)


def riemann_sum_rects(
    axes: Axes,
    graph,
    x_range: tuple[float, float] = (0.5, 3.0),
    dx: float = 0.4,
    fill_opacity: float = 0.58,
    stroke_width: float = 1.0,
):
    """Creates 3Blue1Brown-style gradient Riemann rectangles under a plotted graph."""
    return axes.get_riemann_rectangles(
        graph,
        x_range=list(x_range),
        dx=dx,
        stroke_width=stroke_width,
        stroke_color=_mm_default_ink(),
        fill_opacity=fill_opacity,
        color=(BLUE_C, TEAL_C),
    )


def complex_plane_with_unit_circle(
    x_range: tuple[float, float, float] = (-2.5, 2.5, 1),
    y_range: tuple[float, float, float] = (-2.5, 2.5, 1),
    bg_color: str = "#FFFFFF",
    circle_color=TEAL,
) -> tuple[ComplexPlane, Circle]:
    """Creates a responsive ComplexPlane with coordinate labels and a unit circle |z|=1."""
    pal = get_theme_palette(bg_color)
    portrait = is_portrait()
    side = 6.2 if portrait else 5.4
    center_shift = UP * 0.8 if portrait else ORIGIN

    plane = ComplexPlane(
        x_range=list(x_range),
        y_range=list(y_range),
        x_length=side,
        y_length=side,
        background_line_style={
            "stroke_color": BLUE_D if not pal["light"] else BLUE_B,
            "stroke_width": 1.2,
            "stroke_opacity": 0.42,
        },
        axis_config={
            "color": pal["text"],
            "stroke_width": 2.2,
        },
    ).move_to(center_shift)
    plane.add_coordinates(font_size=20)

    unit_radius = float(np.linalg.norm(plane.n2p(1) - plane.n2p(0)))
    unit_circle = Circle(radius=unit_radius, color=circle_color, stroke_width=2.8).move_to(plane.n2p(0))
    return plane, unit_circle


def linear_transform_basis(
    x_range: tuple[float, float, float] = (-4, 4, 1),
    y_range: tuple[float, float, float] = (-4, 4, 1),
    i_color=GREEN_C,
    j_color=RED_C,
    grid_color=BLUE_D,
) -> dict:
    """
    Prepares a 3Blue1Brown-style linear transformation rig with a static faded reference grid,
    an active morphable NumberPlane, unit square determinant area, and i-hat / j-hat vectors.
    Apply transformations with: ApplyMatrix(matrix, rig["transform_group"], about_point=rig["origin"])
    """
    portrait = is_portrait()
    side = 6.2 if portrait else 5.6
    center_shift = UP * 0.7 if portrait else ORIGIN

    ref_grid = NumberPlane(
        x_range=list(x_range),
        y_range=list(y_range),
        x_length=side,
        y_length=side,
        background_line_style={
            "stroke_color": GREY_C,
            "stroke_width": 1.0,
            "stroke_opacity": 0.22,
        },
        axis_config={"stroke_opacity": 0.25},
    ).move_to(center_shift)

    grid = NumberPlane(
        x_range=list(x_range),
        y_range=list(y_range),
        x_length=side,
        y_length=side,
        background_line_style={
            "stroke_color": grid_color,
            "stroke_width": 1.7,
            "stroke_opacity": 0.75,
        },
        axis_config={"stroke_color": _mm_default_ink(), "stroke_width": 2.0},
    ).move_to(center_shift)

    unit_square = Polygon(
        grid.c2p(0, 0),
        grid.c2p(1, 0),
        grid.c2p(1, 1),
        grid.c2p(0, 1),
        color=YELLOW,
        fill_color=YELLOW,
        fill_opacity=0.22,
        stroke_width=2.2,
    )
    i_hat = Arrow(grid.c2p(0, 0), grid.c2p(1, 0), buff=0, color=i_color, stroke_width=5, max_tip_length_to_length_ratio=0.22)
    j_hat = Arrow(grid.c2p(0, 0), grid.c2p(0, 1), buff=0, color=j_color, stroke_width=5, max_tip_length_to_length_ratio=0.22)
    transform_group = VGroup(grid, unit_square, i_hat, j_hat)

    return {
        "origin": grid.c2p(0, 0),
        "ref_grid": ref_grid,
        "grid": grid,
        "unit_square": unit_square,
        "i_hat": i_hat,
        "j_hat": j_hat,
        "transform_group": transform_group,
    }


def epsilon_delta_window(
    axes: Axes,
    a: float,
    L: float,
    eps: float = 0.5,
    delta: float = 0.25,
    eps_color=YELLOW,
    delta_color=TEAL,
) -> VGroup:
    """
    Visualizes a Real Analysis (epsilon, delta) neighborhood window around (a, L) on Axes.
    """
    x_min, x_max = float(axes.x_range[0]), float(axes.x_range[1])
    y_min, y_max = float(axes.y_range[0]), float(axes.y_range[1])

    eps_top = axes.c2p(x_max, L + eps)
    eps_bot = axes.c2p(x_min, L - eps)
    eps_band = Polygon(
        axes.c2p(x_min, L - eps),
        axes.c2p(x_max, L - eps),
        axes.c2p(x_max, L + eps),
        axes.c2p(x_min, L + eps),
        color=eps_color,
        fill_color=eps_color,
        fill_opacity=0.14,
        stroke_width=0,
    )
    eps_lines = VGroup(
        DashedLine(axes.c2p(x_min, L + eps), eps_top, color=eps_color, stroke_width=2.0),
        DashedLine(eps_bot, axes.c2p(x_max, L - eps), color=eps_color, stroke_width=2.0),
    )

    delta_strip = Polygon(
        axes.c2p(a - delta, y_min),
        axes.c2p(a + delta, y_min),
        axes.c2p(a + delta, y_max),
        axes.c2p(a - delta, y_max),
        color=delta_color,
        fill_color=delta_color,
        fill_opacity=0.14,
        stroke_width=0,
    )
    delta_lines = VGroup(
        DashedLine(axes.c2p(a - delta, y_min), axes.c2p(a - delta, y_max), color=delta_color, stroke_width=2.0),
        DashedLine(axes.c2p(a + delta, y_min), axes.c2p(a + delta, y_max), color=delta_color, stroke_width=2.0),
    )

    target_dot = Dot(axes.c2p(a, L), color=RED, radius=0.075)
    return VGroup(eps_band, delta_strip, eps_lines, delta_lines, target_dot)


# Guard Mobject.interpolate against point-count shape mismatches that otherwise crash in bezier.py:1064
_ORIG_MOBJECT_INTERPOLATE = Mobject.interpolate


def _safe_mobject_interpolate(self, mobject1, mobject2, alpha, path_func=straight_path()):
    p1 = getattr(mobject1, "points", None)
    p2 = getattr(mobject2, "points", None)
    if (
        isinstance(p1, np.ndarray)
        and isinstance(p2, np.ndarray)
        and p1.ndim == 2
        and p2.ndim == 2
        and p1.shape != p2.shape
        and (len(p1) == 0 or len(p2) == 0 or p1.shape[1] == p2.shape[1])
    ):
        n1, n2 = len(p1), len(p2)
        if n1 == 0 and n2 == 0:
            self.points = p1
        elif n1 == 0:
            center = np.mean(p2, axis=0, keepdims=True)
            self.points = path_func(np.repeat(center, n2, axis=0), p2, alpha)
        elif n2 == 0:
            center = np.mean(p1, axis=0, keepdims=True)
            self.points = path_func(p1, np.repeat(center, n1, axis=0), alpha)
        else:
            target_n = max(n1, n2)
            a1 = p1[np.linspace(0, n1 - 1, target_n).astype(int)] if n1 != target_n else p1
            a2 = p2[np.linspace(0, n2 - 1, target_n).astype(int)] if n2 != target_n else p2
            self.points = path_func(a1, a2, alpha)
        try:
            self.interpolate_color(mobject1, mobject2, alpha)
        except NotImplementedError:
            pass
        return self
    return _ORIG_MOBJECT_INTERPOLATE(self, mobject1, mobject2, alpha, path_func)


Mobject.interpolate = _safe_mobject_interpolate  # type: ignore[method-assign]


# Guard 3D Polyhedra & Solids against common Manim CE v0.22 unexpected keyword argument TypeErrors
# (e.g. Tetrahedron(radius=2, color=BLUE_C), Cube(radius=2), Cone(radius=2), opacity=0.5)
import manim as _mm_pkg

_ORIG_VMOBJECT_INIT = _mm_pkg.VMobject.__init__


def _safe_vmobject_init(self, *args, **kwargs):
    if "opacity" in kwargs:
        op = kwargs.pop("opacity")
        kwargs.setdefault("fill_opacity", op)
    return _ORIG_VMOBJECT_INIT(self, *args, **kwargs)


_mm_pkg.VMobject.__init__ = _safe_vmobject_init  # type: ignore[method-assign]


def _extract_polyhedron_configs(kwargs: dict):
    faces_cfg = dict(kwargs.pop("faces_config", {}) or {})
    graph_cfg = dict(kwargs.pop("graph_config", {}) or {})

    color_val = kwargs.pop("color", None)
    fill_color_val = kwargs.pop("fill_color", None)
    fill_opacity_val = kwargs.pop("fill_opacity", None)
    opacity_val = kwargs.pop("opacity", None)
    stroke_color_val = kwargs.pop("stroke_color", None)
    stroke_width_val = kwargs.pop("stroke_width", None)
    stroke_opacity_val = kwargs.pop("stroke_opacity", None)
    shade_val = kwargs.pop("shade_in_3d", None)

    if fill_color_val is not None:
        faces_cfg.setdefault("fill_color", fill_color_val)
    elif color_val is not None:
        faces_cfg.setdefault("fill_color", color_val)

    if fill_opacity_val is not None:
        faces_cfg.setdefault("fill_opacity", fill_opacity_val)
    elif opacity_val is not None:
        faces_cfg.setdefault("fill_opacity", opacity_val)

    if stroke_color_val is not None:
        faces_cfg.setdefault("stroke_color", stroke_color_val)
    elif color_val is not None:
        faces_cfg.setdefault("stroke_color", color_val)

    if stroke_width_val is not None:
        faces_cfg.setdefault("stroke_width", stroke_width_val)
    if stroke_opacity_val is not None:
        faces_cfg.setdefault("stroke_opacity", stroke_opacity_val)
    if shade_val is not None:
        faces_cfg.setdefault("shade_in_3d", shade_val)

    return faces_cfg, graph_cfg, color_val, fill_color_val


def _mm_clamp_3d_res(res, default_res: tuple[int, int], max_u: int, max_v: int) -> tuple[int, int]:
    if res is None:
        return default_res
    try:
        if isinstance(res, (int, float)):
            v = max(4, int(res))
            return (min(v, max_u), min(v, max_v))
        seq = list(res)
        if len(seq) >= 2:
            return (max(4, min(int(seq[0]), max_u)), max(4, min(int(seq[1]), max_v)))
        if len(seq) == 1:
            v = max(4, int(seq[0]))
            return (min(v, max_u), min(v, max_v))
    except Exception:
        pass
    return default_res


_SURFACE_CLS = getattr(_mm_pkg, "Surface", None)
_ORIG_SURFACE_INIT = getattr(_SURFACE_CLS, "__init__", None) if isinstance(_SURFACE_CLS, type) else None
if _ORIG_SURFACE_INIT is not None and _SURFACE_CLS is not None:
    def _safe_surface_init(self, *args, **kwargs):
        if "opacity" in kwargs:
            kwargs.setdefault("fill_opacity", kwargs.pop("opacity"))
        if "resolution" in kwargs:
            kwargs["resolution"] = _mm_clamp_3d_res(kwargs["resolution"], (18, 18), 24, 24)
        else:
            kwargs["resolution"] = (18, 18)
        return _ORIG_SURFACE_INIT(self, *args, **kwargs)

    _SURFACE_CLS.__init__ = _safe_surface_init  # type: ignore[method-assign]

_DOT3D_CLS = getattr(_mm_pkg, "Dot3D", None)
_ORIG_DOT3D_INIT = getattr(_DOT3D_CLS, "__init__", None) if isinstance(_DOT3D_CLS, type) else None
if _ORIG_DOT3D_INIT is not None and _DOT3D_CLS is not None:
    def _safe_dot3d_init(self, *args, **kwargs):
        kwargs["resolution"] = _mm_clamp_3d_res(kwargs.get("resolution"), (4, 3), 6, 5)
        return _ORIG_DOT3D_INIT(self, *args, **kwargs)

    _DOT3D_CLS.__init__ = _safe_dot3d_init  # type: ignore[method-assign]


_ORIG_POLYHEDRON_INIT = _mm_pkg.Polyhedron.__init__


def _safe_polyhedron_init(self, vertex_coords, faces_list, faces_config=None, graph_config=None, **kwargs):
    fc_extra, gc_extra, color_val, fill_color_val = _extract_polyhedron_configs(kwargs)
    merged_faces = dict(faces_config or {})
    for k, v in fc_extra.items():
        merged_faces.setdefault(k, v)
    merged_graph = dict(graph_config or {})
    for k, v in gc_extra.items():
        merged_graph.setdefault(k, v)

    _ORIG_POLYHEDRON_INIT(
        self,
        vertex_coords,
        faces_list,
        faces_config=merged_faces,
        graph_config=merged_graph,
    )
    tint = fill_color_val if fill_color_val is not None else color_val
    if tint is not None and hasattr(self, "faces"):
        try:
            self.faces.set_fill(color=tint)
            if color_val is not None:
                self.faces.set_stroke(color=color_val)
        except Exception:
            pass


_mm_pkg.Polyhedron.__init__ = _safe_polyhedron_init  # type: ignore[method-assign]

for _solid_name in ("Tetrahedron", "Octahedron", "Dodecahedron", "Icosahedron"):
    _solid_cls = getattr(_mm_pkg, _solid_name, None)
    if _solid_cls is not None:
        _orig_solid_init = _solid_cls.__init__

        def _make_safe_platonic_init(orig_fn):
            def _safe_platonic_init(self, edge_length: float = 1, *args, **kwargs):
                if edge_length == 1:
                    if "radius" in kwargs:
                        edge_length = kwargs.pop("radius")
                    elif "side_length" in kwargs:
                        edge_length = kwargs.pop("side_length")
                    elif "size" in kwargs:
                        edge_length = kwargs.pop("size")
                else:
                    kwargs.pop("radius", None)
                    kwargs.pop("side_length", None)
                    kwargs.pop("size", None)

                faces_cfg, graph_cfg, color_val, fill_color_val = _extract_polyhedron_configs(kwargs)
                # Drop any remaining unknown kwargs so Polyhedron.__init__ never raises TypeError
                clean_kwargs = {}
                if faces_cfg:
                    clean_kwargs["faces_config"] = faces_cfg
                if graph_cfg:
                    clean_kwargs["graph_config"] = graph_cfg
                orig_fn(self, edge_length, *args, **clean_kwargs)
                tint = fill_color_val if fill_color_val is not None else color_val
                if tint is not None and hasattr(self, "faces"):
                    try:
                        self.faces.set_fill(color=tint)
                        if color_val is not None:
                            self.faces.set_stroke(color=color_val)
                    except Exception:
                        pass

            return _safe_platonic_init

        _solid_cls.__init__ = _make_safe_platonic_init(_orig_solid_init)

_ORIG_CUBE_INIT = _mm_pkg.Cube.__init__


def _safe_cube_init(self, side_length: float = 2, *args, **kwargs):
    if side_length == 2:
        if "radius" in kwargs:
            side_length = kwargs.pop("radius")
        elif "size" in kwargs:
            side_length = kwargs.pop("size")
    else:
        kwargs.pop("radius", None)
        kwargs.pop("size", None)
    if "opacity" in kwargs:
        kwargs.setdefault("fill_opacity", kwargs.pop("opacity"))
    return _ORIG_CUBE_INIT(self, side_length, *args, **kwargs)


_mm_pkg.Cube.__init__ = _safe_cube_init  # type: ignore[method-assign]

_ORIG_CONE_INIT = _mm_pkg.Cone.__init__


def _safe_cone_init(self, base_radius: float = 1, *args, **kwargs):
    if base_radius == 1 and "radius" in kwargs:
        base_radius = kwargs.pop("radius")
    else:
        kwargs.pop("radius", None)
    if "opacity" in kwargs:
        kwargs.setdefault("fill_opacity", kwargs.pop("opacity"))
    kwargs["resolution"] = _mm_clamp_3d_res(kwargs.get("resolution"), (16, 8), 22, 12)
    return _ORIG_CONE_INIT(self, base_radius, *args, **kwargs)


_mm_pkg.Cone.__init__ = _safe_cone_init  # type: ignore[method-assign]

_ORIG_CYLINDER_INIT = _mm_pkg.Cylinder.__init__


def _safe_cylinder_init(self, radius: float = 1, *args, **kwargs):
    if radius == 1 and "base_radius" in kwargs:
        radius = kwargs.pop("base_radius")
    else:
        kwargs.pop("base_radius", None)
    if "opacity" in kwargs:
        kwargs.setdefault("fill_opacity", kwargs.pop("opacity"))
    kwargs["resolution"] = _mm_clamp_3d_res(kwargs.get("resolution"), (16, 8), 22, 12)
    return _ORIG_CYLINDER_INIT(self, radius, *args, **kwargs)


_mm_pkg.Cylinder.__init__ = _safe_cylinder_init  # type: ignore[method-assign]

_ORIG_SPHERE_INIT = _mm_pkg.Sphere.__init__


def _safe_sphere_init(self, *args, **kwargs):
    if "base_radius" in kwargs:
        kwargs.setdefault("radius", kwargs.pop("base_radius"))
    if "opacity" in kwargs:
        kwargs.setdefault("fill_opacity", kwargs.pop("opacity"))
    kwargs["resolution"] = _mm_clamp_3d_res(kwargs.get("resolution"), (16, 10), 22, 14)
    return _ORIG_SPHERE_INIT(self, *args, **kwargs)


_mm_pkg.Sphere.__init__ = _safe_sphere_init  # type: ignore[method-assign]

_ORIG_TORUS_INIT = _mm_pkg.Torus.__init__


def _safe_torus_init(self, major_radius: float = 3, *args, **kwargs):
    if major_radius == 3 and "radius" in kwargs:
        major_radius = kwargs.pop("radius")
    else:
        kwargs.pop("radius", None)
    if "opacity" in kwargs:
        kwargs.setdefault("fill_opacity", kwargs.pop("opacity"))
    kwargs["resolution"] = _mm_clamp_3d_res(kwargs.get("resolution"), (18, 10), 22, 14)
    return _ORIG_TORUS_INIT(self, major_radius, *args, **kwargs)


_mm_pkg.Torus.__init__ = _safe_torus_init  # type: ignore[method-assign]

_ORIG_PRISM_INIT = _mm_pkg.Prism.__init__


def _safe_prism_init(self, dimensions=None, *args, **kwargs):
    has_lwh = any(k in kwargs for k in ("length", "width", "height"))
    l_val = kwargs.pop("length", None)
    w_val = kwargs.pop("width", None)
    h_val = kwargs.pop("height", None)
    if dimensions is None:
        if has_lwh:
            dimensions = [
                3 if l_val is None else l_val,
                2 if w_val is None else w_val,
                1 if h_val is None else h_val,
            ]
        else:
            dimensions = [3, 2, 1]
    if "opacity" in kwargs:
        kwargs.setdefault("fill_opacity", kwargs.pop("opacity"))
    return _ORIG_PRISM_INIT(self, dimensions, *args, **kwargs)


_mm_pkg.Prism.__init__ = _safe_prism_init  # type: ignore[method-assign]


# Guard Transform / ReplacementTransform against align_data explosion when morphing
# mismatched 3D polyhedra / surfaces (e.g. Dodecahedron -> Sphere or Tetrahedron -> Sphere).
_3D_MESH_TYPES = tuple(
    t for t in (
        getattr(_mm_pkg, "Polyhedron", None),
        getattr(_mm_pkg, "Surface", None),
        getattr(_mm_pkg, "Sphere", None),
        getattr(_mm_pkg, "Cube", None),
        getattr(_mm_pkg, "Prism", None),
        getattr(_mm_pkg, "Cone", None),
        getattr(_mm_pkg, "Cylinder", None),
        getattr(_mm_pkg, "Torus", None),
    )
    if isinstance(t, type)
)
_TRANSFORM_CLS = getattr(_mm_pkg, "Transform", None)
_REPLACEMENT_TRANSFORM_CLS = getattr(_mm_pkg, "ReplacementTransform", None)
_ANIMATION_CLS = getattr(_mm_pkg, "Animation", None)


def _mm_contains_3d_mesh(mob) -> bool:
    if mob is None or not _3D_MESH_TYPES:
        return False
    if isinstance(mob, _3D_MESH_TYPES):
        return True
    try:
        return any(isinstance(sub, _3D_MESH_TYPES) for sub in mob.get_family())
    except Exception:
        return False


def _mm_should_use_fast_3d_morph(src, dst) -> bool:
    if src is None or dst is None:
        return False
    if not (_mm_contains_3d_mesh(src) or _mm_contains_3d_mesh(dst)):
        return False
    src_subs = getattr(src, "submobjects", [])
    dst_subs = getattr(dst, "submobjects", [])
    if len(src_subs) == len(dst_subs) and type(src) is type(dst):
        # Even two Polyhedra with different face counts or Surface resolutions can differ
        try:
            src_fam = len(src.family_members_with_points())
            dst_fam = len(dst.family_members_with_points())
            if abs(src_fam - dst_fam) <= 4 and max(src_fam, dst_fam) < 60:
                return False
        except Exception:
            return False
    try:
        src_fam = len(src.family_members_with_points())
        dst_fam = len(dst.family_members_with_points())
    except Exception:
        return False
    if max(src_fam, dst_fam) >= 16 and (len(src_subs) != len(dst_subs) or src_fam != dst_fam):
        return True
    poly_cls = getattr(_mm_pkg, "Polyhedron", None)
    surf_cls = getattr(_mm_pkg, "Surface", None)
    if poly_cls and surf_cls:
        src_is_poly = isinstance(src, poly_cls) or any(isinstance(x, poly_cls) for x in getattr(src, "get_family", lambda: [])())
        dst_is_surf = isinstance(dst, surf_cls) or any(isinstance(x, surf_cls) for x in getattr(dst, "get_family", lambda: [])())
        dst_is_poly = isinstance(dst, poly_cls) or any(isinstance(x, poly_cls) for x in getattr(dst, "get_family", lambda: [])())
        src_is_surf = isinstance(src, surf_cls) or any(isinstance(x, surf_cls) for x in getattr(src, "get_family", lambda: [])())
        if (src_is_poly and dst_is_surf) or (dst_is_poly and src_is_surf):
            return True
    return False


def _mm_snapshot_leaf_opacities(root_mob) -> list[tuple]:
    entries = []
    try:
        members = root_mob.family_members_with_points()
    except Exception:
        members = []
    for m in members:
        try:
            f_op = float(m.get_fill_opacity()) if hasattr(m, "get_fill_opacity") else 0.0
        except Exception:
            f_op = 0.0
        try:
            s_op = float(m.get_stroke_opacity()) if hasattr(m, "get_stroke_opacity") else 1.0
        except Exception:
            s_op = 1.0
        entries.append((m, f_op, s_op))
    return entries


def _mm_apply_fade_to_entries(entries: list[tuple], factor: float) -> None:
    f = max(0.0, min(1.0, float(factor)))
    for m, f_op, s_op in entries:
        try:
            if hasattr(m, "set_fill"):
                m.set_fill(opacity=f_op * f, family=False)
            if hasattr(m, "set_stroke"):
                m.set_stroke(opacity=s_op * f, family=False)
        except Exception:
            pass


if _TRANSFORM_CLS is not None and _ANIMATION_CLS is not None:
    _ORIG_TRANSFORM_BEGIN = _TRANSFORM_CLS.begin
    _ORIG_TRANSFORM_INTERP = _TRANSFORM_CLS.interpolate_mobject
    _ORIG_TRANSFORM_FINISH = _TRANSFORM_CLS.finish

    def _safe_transform_begin(self):
        if self.target_mobject is None and hasattr(self, "create_target"):
            self.target_mobject = self.create_target()
        allowed_types = tuple(t for t in (_TRANSFORM_CLS, _REPLACEMENT_TRANSFORM_CLS) if t is not None)
        if type(self) in allowed_types and _mm_should_use_fast_3d_morph(self.mobject, self.target_mobject):
            self._mm_start_ghost = self.mobject.copy()
            self._mm_end_ghost = self.target_mobject.copy()
            self.target_copy = self._mm_end_ghost
            self._mm_start_entries = _mm_snapshot_leaf_opacities(self._mm_start_ghost)
            self._mm_end_entries = _mm_snapshot_leaf_opacities(self._mm_end_ghost)
            self._mm_c0 = self._mm_start_ghost.get_center().copy()
            self._mm_c1 = self._mm_end_ghost.get_center().copy()
            self.mobject.points = self.mobject.points[:0].copy()
            self.mobject.submobjects = [self._mm_start_ghost, self._mm_end_ghost]
            self._mm_fast_3d_morph = True
            _ANIMATION_CLS.begin(self)
            return
        self._mm_fast_3d_morph = False
        return _ORIG_TRANSFORM_BEGIN(self)

    def _safe_transform_interpolate_mobject(self, alpha: float):
        if getattr(self, "_mm_fast_3d_morph", False):
            a = max(0.0, min(1.0, float(alpha)))
            pos = self._mm_c0 * (1.0 - a) + self._mm_c1 * a
            self._mm_start_ghost.move_to(pos)
            self._mm_end_ghost.move_to(pos)
            _mm_apply_fade_to_entries(self._mm_start_entries, 1.0 - a)
            _mm_apply_fade_to_entries(self._mm_end_entries, a)
            return
        return _ORIG_TRANSFORM_INTERP(self, alpha)

    def _safe_transform_finish(self):
        if getattr(self, "_mm_fast_3d_morph", False):
            _ANIMATION_CLS.finish(self)
            final_clone = self.target_mobject.copy()
            self.mobject.points = final_clone.points.copy()
            self.mobject.submobjects = list(final_clone.submobjects)
            for attr in ("fill_rgbas", "stroke_rgbas", "shade_in_3d", "sheen_factor"):
                if hasattr(final_clone, attr):
                    try:
                        val = getattr(final_clone, attr)
                        setattr(self.mobject, attr, val.copy() if hasattr(val, "copy") else val)
                    except Exception:
                        pass
            return
        return _ORIG_TRANSFORM_FINISH(self)

    _TRANSFORM_CLS.begin = _safe_transform_begin  # type: ignore[method-assign]
    _TRANSFORM_CLS.interpolate_mobject = _safe_transform_interpolate_mobject  # type: ignore[method-assign]
    _TRANSFORM_CLS.finish = _safe_transform_finish  # type: ignore[method-assign]


# ==============================================================================
# Animo Cards, Complex 3D Graph Helpers & Global Size Regulators
# ==============================================================================

def animo_card(
    content: Mobject,
    palette_id: str = "warm_editorial",
    border_color: str | None = None,
    fill_opacity: float = 0.88,
    corner_radius: float = 0.14,
    buff: float = 0.24,
    bg_color: str | None = None,
) -> VGroup:
    """Builds a sleek Animo-style rounded container card around text or math equations."""
    pal = get_pdf_palette(palette_id)
    box = SurroundingRectangle(
        content,
        color=border_color or pal["secondary"],
        fill_color=bg_color or pal["card_fill"],
        fill_opacity=fill_opacity,
        stroke_width=2.5,
        corner_radius=corner_radius,
        buff=buff,
    )
    return VGroup(box, content)


def draw_3d_axes_clean(
    x_range: tuple[float, float, float] = (-4, 4, 1),
    y_range: tuple[float, float, float] = (-4, 4, 1),
    z_range: tuple[float, float, float] = (-3, 3, 1),
    palette_id: str = "warm_editorial",
) -> ThreeDAxes:
    """Clean, high-contrast 3D coordinate system styled for the chosen PDF palette."""
    pal = get_pdf_palette(palette_id)
    return ThreeDAxes(
        x_range=list(x_range),
        y_range=list(y_range),
        z_range=list(z_range),
        x_length=6.5,
        y_length=6.5,
        z_length=4.5,
        axis_config={"color": pal["muted"], "stroke_width": 2.2},
    )


def build_3d_surface_with_contours(
    axes: ThreeDAxes,
    func,
    u_range: tuple[float, float] = (-3.0, 3.0),
    v_range: tuple[float, float] = (-3.0, 3.0),
    palette_id: str = "warm_editorial",
    resolution: tuple[int, int] = (24, 24),
    fill_opacity: float = 0.72,
) -> Surface:
    """Creates a smooth, crisp 3D parametric surface mapped onto ThreeDAxes."""
    pal = get_pdf_palette(palette_id)
    surf = Surface(
        lambda u, v: axes.c2p(u, v, float(func(u, v))),
        u_range=list(u_range),
        v_range=list(v_range),
        resolution=resolution,
        checkerboard_colors=[pal["secondary"], pal["result"]],
        stroke_color=pal["primary"],
        stroke_width=0.6,
        fill_opacity=fill_opacity,
    )
    return surf


_ORIG_PARAMETRIC_INIT = _mm_pkg.ParametricFunction.__init__


def _safe_parametric_init(self, function, t_range=None, *args, **kwargs):
    t_min = kwargs.pop("t_min", None)
    t_max = kwargs.pop("t_max", None)
    if t_range is None:
        if t_min is not None or t_max is not None:
            t_range = [0 if t_min is None else t_min, 1 if t_max is None else t_max]
        else:
            t_range = [0, 1]
    if "opacity" in kwargs:
        kwargs.setdefault("stroke_opacity", kwargs.pop("opacity"))
    return _ORIG_PARAMETRIC_INIT(self, function, t_range=t_range, *args, **kwargs)


_mm_pkg.ParametricFunction.__init__ = _safe_parametric_init  # type: ignore[method-assign]


# Guard Angle / RightAngle against degenerate (zero-length or parallel) lines, e.g. limit-case demos
# such as "distance -> 0, angle -> 90 degrees". Only the failure path changes: if the original
# constructor raises, a tiny invisible arc is used so the scene keeps rendering instead of crashing.
try:
    _ORIG_ANGLE_INIT = _mm_pkg.Angle.__init__

    def _safe_angle_init(self, line1, line2, *args, **kwargs):
        try:
            _ORIG_ANGLE_INIT(self, line1, line2, *args, **kwargs)
            return
        except Exception as _angle_exc:  # noqa: BLE001
            _first_error = _angle_exc
        try:
            _mm_pkg.VMobject.__init__(self)
            self.lines = (line1, line2)
            self.quadrant = (1, 1)
            self.dot_distance = 0.55
            _stub = _mm_pkg.Arc(radius=0.05, start_angle=0, angle=0.05, stroke_width=0, stroke_opacity=0)
            self.add(_stub)
        except Exception:  # noqa: BLE001
            raise _first_error

    _mm_pkg.Angle.__init__ = _safe_angle_init  # type: ignore[method-assign]
except Exception:  # noqa: BLE001
    pass


# Old-API names that AI-written code still uses. They are added to Python's builtins ONLY when Manim CE
# does not define them, so a NameError turns into a working call instead of a failed render + retry.
try:
    import builtins as _mm_builtins

    def _mm_define_alias(_name, _obj):
        if not hasattr(_mm_pkg, _name) and not hasattr(_mm_builtins, _name):
            setattr(_mm_builtins, _name, _obj)

    _mm_define_alias("ShowCreation", _mm_pkg.Create)
    _mm_define_alias("TextMobject", _mm_pkg.Tex)
    _mm_define_alias("TexMobject", _mm_pkg.MathTex)
    _mm_define_alias("FadeInFromDown", lambda mobject, **kw: _mm_pkg.FadeIn(mobject, shift=_mm_pkg.DOWN, **kw))
    _mm_define_alias("FadeInFrom", lambda mobject, direction=None, **kw: _mm_pkg.FadeIn(
        mobject, shift=(_mm_pkg.DOWN if direction is None else direction), **kw))
    _mm_define_alias("FadeOutAndShift", lambda mobject, direction=None, **kw: _mm_pkg.FadeOut(
        mobject, shift=(_mm_pkg.DOWN if direction is None else direction), **kw))
except Exception:  # noqa: BLE001
    pass


_ORIG_TEXT_INIT = _mm_pkg.Text.__init__
_ORIG_VMOBJECT_INIT_REG = getattr(getattr(_mm_pkg, "VMobject", None), "__init__", None)
_DEVANAGARI_RE = re.compile(r"[\u0900-\u097F]")
_CACHED_LATIN_FONT: str | None = None
_CACHED_DEVANAGARI_FONT: str | None = None


def _resolve_auto_font(text_val: str) -> str:
    global _CACHED_LATIN_FONT, _CACHED_DEVANAGARI_FONT
    if _DEVANAGARI_RE.search(text_val):
        if _CACHED_DEVANAGARI_FONT is None:
            _CACHED_DEVANAGARI_FONT = detect_font(["Noto Sans Devanagari", "Mangal", "Lohit Devanagari", "Noto Sans"])
        return _CACHED_DEVANAGARI_FONT
    if _CACHED_LATIN_FONT is None:
        _CACHED_LATIN_FONT = MATH_FONT or detect_font(["Liberation Serif", "Noto Serif", "DejaVu Serif", "DejaVu Sans"])
    return _CACHED_LATIN_FONT


_MM_TEXT_SCALE: float = 1.0
_MM_OBJECT_SCALE: float = 1.0
_MM_FRAME_SCALE: float = 1.0
_MM_APPLIED_CFG_FRAME_SCALE: float = 1.0
_MM_ACTIVE_PALETTE_ID: str = "classic_white"
_MM_PALETTE_EXPLICITLY_SET: bool = False
_MM_FAST_PREVIEW_SKIP_LATEX: bool = False
_MM_VO_DURATIONS_BY_TEXT: dict[str, float] = {}
_MM_VO_SEGMENT_DURATIONS: list[float] = []


def _mm_resolve_frame_scale(text_scale: float = 1.0, object_scale: float = 1.0) -> float:
    try:
        ts = max(0.7, min(1.5, float(text_scale or 1.0)))
        os_val = max(0.7, min(1.5, float(object_scale or 1.0)))
    except Exception:
        return 1.0
    if abs(ts - os_val) <= 0.01:
        return round(os_val, 3)
    if abs(os_val - 1.0) > 0.01 and abs(ts - 1.0) <= 0.01:
        return round(os_val, 3)
    if abs(ts - 1.0) > 0.01 and abs(os_val - 1.0) <= 0.01:
        return round(ts, 3)
    return max(0.7, min(1.5, round((ts * os_val) ** 0.5, 3)))


def _mm_norm_vo_key(text: str) -> str:
    return re.sub(r"\s+", " ", str(text or "")).strip()


def _mm_estimate_vo_duration_sec(text: str) -> float:
    clean = _mm_norm_vo_key(text)
    if not clean:
        return 2.0
    words = len(clean.split())
    # Devanagari base akshara units (excluding virama & combining marks) capture Nepali compound words accurately
    deva_units = len(re.findall(r"[\u0904-\u0939\u0958-\u0961]", clean))
    latin_words = len(re.findall(r"[A-Za-z0-9]+", clean))
    est = max(words / 2.05, deva_units / 8.5, latin_words / 2.2)
    return max(2.2, round(est, 2))


_MM_TIMING_CACHE: dict[str, dict] = {}


def _mm_load_timing_json() -> dict:
    """Load timing.json placed next to scene.py or in cwd when available."""
    cands = [
        os.path.join(os.path.dirname(os.path.abspath(__file__)), "timing.json"),
        os.path.join(os.getcwd(), "timing.json"),
    ]
    for path in cands:
        try:
            if os.path.isfile(path):
                mtime = os.path.getmtime(path)
                cached = _MM_TIMING_CACHE.get(path)
                if cached and cached.get("mtime") == mtime:
                    return cached.get("data") or {}
                with open(path, "r", encoding="utf-8") as fh:
                    data = json.load(fh)
                if isinstance(data, dict):
                    _MM_TIMING_CACHE[path] = {"mtime": mtime, "data": data}
                    return data
        except Exception:
            pass
    return {}


def _mm_get_timing_block_sentences(blk_idx: int | None, fallback_text: str = "") -> list[dict]:
    """Return [{k, dur, sentenceStart}] from timing.json block or proportional sentence estimate."""
    data = _mm_load_timing_json()
    blocks = data.get("blocks") if isinstance(data, dict) else None
    if isinstance(blocks, dict) and blk_idx is not None:
        blk = blocks.get(str(blk_idx))
        if isinstance(blk, dict) and isinstance(blk.get("sentences"), list) and len(blk["sentences"]) > 0:
            out: list[dict] = []
            cursor = 0.0
            for idx_s, item in enumerate(blk["sentences"]):
                if not isinstance(item, dict):
                    continue
                k_val = int(item.get("k", idx_s + 1))
                dur_val = max(0.2, float(item.get("dur", 2.0) or 2.0))
                out.append({
                    "k": k_val,
                    "sentenceIndex": idx_s,
                    "sentenceStart": round(cursor, 4),
                    "sentenceDur": round(dur_val, 4),
                })
                cursor += dur_val
            if out:
                return out

    # Fallback: estimate proportional sentence splits from text length
    clean = re.sub(r"\s+", " ", str(fallback_text or "")).strip()
    if not clean:
        return []
    parts = [p.strip() for p in re.split(r"(?<=[.!?।])\s+", clean) if p.strip()]
    if not parts:
        parts = [clean]
    total_dur = _mm_estimate_vo_duration_sec(clean)
    weights = [max(8, len(p)) for p in parts]
    wsum = float(sum(weights) or 1)
    out = []
    cursor = 0.0
    for idx_s, w in enumerate(weights):
        sdur = total_dur * (float(w) / wsum)
        out.append({
            "k": idx_s + 1,
            "sentenceIndex": idx_s,
            "sentenceStart": round(cursor, 4),
            "sentenceDur": round(sdur, 4),
        })
        cursor += sdur
    return out


def _mm_resolve_vo_duration(
    text: str,
    explicit_duration: float | None = None,
    scene=None,
    block_idx: int | None = None,
) -> tuple[float, bool]:
    if explicit_duration is not None:
        try:
            d = float(explicit_duration)
            if d > 0:
                return (round(d, 3), True)
        except Exception:
            pass

    if block_idx is not None or scene is not None:
        blk_idx = block_idx
        if blk_idx is None and scene is not None:
            st = getattr(scene, "_mm_pace_state", None)
            blk_idx = st.get("current") if isinstance(st, dict) else getattr(scene, "_mm_next_vo_block_idx", None)
        if blk_idx is not None:
            t_data = _mm_load_timing_json()
            blocks = t_data.get("blocks") if isinstance(t_data, dict) else None
            if isinstance(blocks, dict):
                blk_entry = blocks.get(str(blk_idx))
                if isinstance(blk_entry, dict) and isinstance(blk_entry.get("sentences"), list) and blk_entry["sentences"]:
                    total_real = sum(max(0.1, float(s.get("dur", 0.0) or 0.0)) for s in blk_entry["sentences"] if isinstance(s, dict))
                    if total_real > 0.2:
                        return (round(total_real, 3), True)

    key = _mm_norm_vo_key(text)
    if key:
        if key in _MM_VO_DURATIONS_BY_TEXT:
            return (float(_MM_VO_DURATIONS_BY_TEXT[key]), True)
        stripped = key.rstrip("।.!? ")
        if stripped and stripped in _MM_VO_DURATIONS_BY_TEXT:
            return (float(_MM_VO_DURATIONS_BY_TEXT[stripped]), True)
        for cand_k, cand_v in _MM_VO_DURATIONS_BY_TEXT.items():
            if cand_k.rstrip("।.!? ") == stripped and stripped:
                return (float(cand_v), True)

    if scene is not None and _MM_VO_SEGMENT_DURATIONS:
        st = getattr(scene, "_mm_pace_state", None)
        if isinstance(st, dict):
            seg_idx = int(st.get("current", -1))
            consumed = getattr(scene, "_mm_vo_seg_consumed", None)
            if consumed is None:
                consumed = set()
                scene._mm_vo_seg_consumed = consumed
            if 0 <= seg_idx < len(_MM_VO_SEGMENT_DURATIONS) and seg_idx not in consumed:
                seg_dur = float(_MM_VO_SEGMENT_DURATIONS[seg_idx])
                if seg_dur > 0.2:
                    consumed.add(seg_idx)
                    return (round(seg_dur, 3), True)

    return (_mm_estimate_vo_duration_sec(text), False)


WATERMARK_DEFAULT_TEXT = "@math's stuff by Prem sir"

_WM_OPPOSITE_CORNER = {
    "bottom_right": "top_left",
    "top_left": "bottom_right",
    "bottom_left": "top_right",
    "top_right": "bottom_left",
}


def _mm_corner_center(
    corner: str,
    frame_w: float,
    frame_h: float,
    wm_w: float,
    wm_h: float,
    portrait: bool = False,
) -> tuple[float, float]:
    c = str(corner or "bottom_right").strip().lower()
    if c not in _WM_OPPOSITE_CORNER:
        c = "bottom_right"
    half_w = float(frame_w) / 2.0
    half_h = float(frame_h) / 2.0
    ww = max(0.05, float(wm_w or 0.05))
    wh = max(0.02, float(wm_h or 0.02))

    margin = 0.035 * min(float(frame_w), float(frame_h))
    if c in ("bottom_right", "top_right"):
        x = half_w - margin - ww / 2.0
    else:
        x = -half_w + margin + ww / 2.0

    if c in ("bottom_right", "bottom_left"):
        y = -half_h + margin + wh / 2.0
    else:
        y = half_h - margin - wh / 2.0

    min_x = -half_w + ww / 2.0 + 0.02
    max_x = half_w - ww / 2.0 - 0.02
    min_y = -half_h + wh / 2.0 + 0.02
    max_y = half_h - wh / 2.0 - 0.02
    if min_x <= max_x:
        x = max(min_x, min(max_x, x))
    if min_y <= max_y:
        y = max(min_y, min(max_y, y))
    return (round(x, 4), round(y, 4))


def _mm_compute_watermark_state(
    t_sec: float,
    frame_w: float,
    frame_h: float,
    wm_w: float,
    wm_h: float,
    portrait: bool = False,
    floating: bool = True,
    start_corner: str = "bottom_right",
    phase_sec: float = 0.0,
) -> dict:
    """Computes pure two-corner watermark position & fade alpha (no sliding between corners)."""
    t_val = max(0.0, float(t_sec or 0.0))
    phase_val = max(0.0, float(phase_sec or 0.0))
    abs_t = t_val + phase_val

    sc = str(start_corner or "bottom_right").strip().lower()
    if sc not in _WM_OPPOSITE_CORNER:
        sc = "bottom_right"
    alt = _WM_OPPOSITE_CORNER[sc]

    p_start = _mm_corner_center(sc, frame_w, frame_h, wm_w, wm_h, portrait=portrait)
    if not floating:
        alpha_mul = min(1.0, abs_t / 0.4) if abs_t < 0.4 else 1.0
        return {
            "x": p_start[0],
            "y": p_start[1],
            "visible": alpha_mul > 0.0,
            "corner": sc,
            "alpha_mul": round(float(alpha_mul), 4),
        }

    p_alt = _mm_corner_center(alt, frame_w, frame_h, wm_w, wm_h, portrait=portrait)
    cycle = 30.0
    cyc = abs_t % cycle
    fade = 0.4

    if cyc < 24.0:
        x, y, corner_name = p_start[0], p_start[1], sc
        if cyc < fade:
            alpha_mul = cyc / fade
        elif cyc > 24.0 - fade:
            alpha_mul = max(0.0, (24.0 - cyc) / fade)
        else:
            alpha_mul = 1.0
    else:
        x, y, corner_name = p_alt[0], p_alt[1], alt
        if cyc < 24.0 + fade:
            alpha_mul = (cyc - 24.0) / fade
        elif cyc > cycle - fade:
            alpha_mul = max(0.0, (cycle - cyc) / fade)
        else:
            alpha_mul = 1.0

    return {
        "x": round(float(x), 4),
        "y": round(float(y), 4),
        "visible": alpha_mul > 0.0,
        "corner": corner_name,
        "alpha_mul": round(float(alpha_mul), 4),
    }


def _mm_mark_watermark_tree(mob: Mobject) -> None:
    try:
        mob._mm_is_watermark = True
        mob._mm_tag = "MathStuffWatermark"
        for sub in mob.family_members_with_points():
            sub._mm_is_watermark = True
        for sub in getattr(mob, "submobjects", []):
            _mm_mark_watermark_tree(sub)
    except Exception:
        pass


class MathStuffWatermark(VGroup):
    """Non-intrusive floating channel watermark kept in foreground above scene mobjects."""

    def __init__(
        self,
        text: str = WATERMARK_DEFAULT_TEXT,
        palette_id: str | None = None,
        size: str = "small",
        opacity: float = 0.55,
        floating: bool = True,
        start_corner: str = "bottom_right",
        phase_sec: float = 0.0,
        **kwargs,
    ):
        super().__init__(**kwargs)
        clean_text = str(text if text is not None else WATERMARK_DEFAULT_TEXT).strip()
        if not clean_text:
            clean_text = WATERMARK_DEFAULT_TEXT
        pal = get_pdf_palette(palette_id)
        is_light = bool(pal.get("light", True))
        txt_color = pal.get("muted", "#475569") if is_light else "#F4F6F8"

        try:
            op_val = float(opacity)
        except Exception:
            op_val = 0.55
        op_val = max(0.30, min(0.80, op_val))
        # Dark backgrounds need slightly softer default opacity (0.50 when user leaves default 0.55)
        if not is_light and abs(op_val - 0.55) < 0.02:
            op_val = 0.50

        self._wm_target_opacity = op_val
        self._wm_floating = bool(floating)
        self._wm_start_corner = str(start_corner or "bottom_right").strip().lower()
        self._wm_phase_sec = max(0.0, float(phase_sec or 0.0))

        lbl = _mm_pkg.Text.__new__(_mm_pkg.Text)
        _wm_text_kw = {
            "font_size": 28,
            "color": txt_color,
        }
        if MATH_FONT:
            _wm_text_kw["font"] = MATH_FONT
        _ORIG_TEXT_INIT(
            lbl,
            clean_text,
            **_wm_text_kw,
        )
        frame_w = float(_mm_pkg.config.frame_width)
        frame_h = float(_mm_pkg.config.frame_height)
        ratio_h = 0.032 if str(size or "small").strip().lower() == "medium" else 0.024
        target_h = max(0.14, frame_h * ratio_h)
        if getattr(lbl, "height", 0) > 1e-6:
            lbl.scale_to_fit_height(target_h)
        max_w = frame_w * 0.44
        if getattr(lbl, "width", 0) > max_w and getattr(lbl, "width", 0) > 1e-6:
            lbl.scale_to_fit_width(max_w)

        self.label = lbl
        self.add(lbl)
        self.set_z_index(1000)
        _mm_mark_watermark_tree(self)

        portrait = frame_w < frame_h
        st = _mm_compute_watermark_state(
            0.0,
            frame_w,
            frame_h,
            float(self.width),
            float(self.height),
            portrait=portrait,
            floating=self._wm_floating,
            start_corner=self._wm_start_corner,
            phase_sec=self._wm_phase_sec,
        )
        self.move_to([st["x"], st["y"], 0.0])
        self.set_opacity(self._wm_target_opacity if st["visible"] else 0.0)

    def update_for_time(self, t_sec: float) -> None:
        frame_w = float(_mm_pkg.config.frame_width)
        frame_h = float(_mm_pkg.config.frame_height)
        portrait = frame_w < frame_h
        st = _mm_compute_watermark_state(
            t_sec,
            frame_w,
            frame_h,
            float(self.width),
            float(self.height),
            portrait=portrait,
            floating=self._wm_floating,
            start_corner=self._wm_start_corner,
            phase_sec=self._wm_phase_sec,
        )
        self.move_to([st["x"], st["y"], 0.0])
        self.set_opacity(self._wm_target_opacity if st["visible"] else 0.0)


def _mm_install_watermark(
    scene_cls,
    palette_id: str = "",
    watermark_enabled: bool = False,
    watermark_text: str = WATERMARK_DEFAULT_TEXT,
    watermark_opacity: float = 0.55,
    watermark_size: str = "small",
    watermark_floating: bool = True,
    watermark_start_corner: str = "bottom_right",
    watermark_phase_sec: float = 0.0,
) -> None:
    """Watermark is applied once via FFmpeg drawtext on the final joined MP4, never inside Manim scenes."""
    return


def _mm_install_visual_regulators(
    scene_cls,
    palette_id: str = "",
    text_scale: float = 1.0,
    object_scale: float = 1.0,
    fast_preview_speed_factor: float = 1.0,
    fast_preview_skip_latex: bool = False,
    total_plays_hint: int = 0,
    voiceover_durations: dict[str, float] | None = None,
    voiceover_segment_durations: list[float] | None = None,
    frame_scale: float | None = None,
    frame_scale_applied_in_cfg: bool = False,
    target_orientation: str = "",
    target_pixel_width: int = 0,
    target_pixel_height: int = 0,
    target_frame_width: float = 0.0,
    target_frame_height: float = 0.0,
    watermark_enabled: bool = True,
    watermark_text: str = WATERMARK_DEFAULT_TEXT,
    watermark_opacity: float = 0.55,
    watermark_size: str = "small",
    watermark_floating: bool = True,
    watermark_start_corner: str = "bottom_right",
    watermark_phase_sec: float = 0.0,
    **_ignored_kwargs,
):
    """
    Non-invasively applies:
    1) Optional PDF Color Palette background & invisible-ink protection when scene starts
    2) Explicit portrait/landscape pixel & frame dimensions + whole-frame camera scaling
    3) Automatic Latin/Devanagari font fallback (never passes empty font="") + safe-margin clamping
    4) Fast Preview render-only speed factor & optional LaTeX skip
    5) Structured [MM_PROGRESS] counters for clean progress tracking
    6) Real Pass-1 TTS durations for VoiceoverTracker
    7) Floating channel watermark (MathStuffWatermark) kept on foreground layer
    """
    global _MM_TEXT_SCALE, _MM_OBJECT_SCALE, _MM_FRAME_SCALE, _MM_APPLIED_CFG_FRAME_SCALE
    global _MM_ACTIVE_PALETTE_ID, _MM_PALETTE_EXPLICITLY_SET, _MM_FAST_PREVIEW_SKIP_LATEX
    global _MM_VO_DURATIONS_BY_TEXT, _MM_VO_SEGMENT_DURATIONS
    if voiceover_durations is not None and isinstance(voiceover_durations, dict):
        _MM_VO_DURATIONS_BY_TEXT = {
            _mm_norm_vo_key(k): float(v)
            for k, v in voiceover_durations.items()
            if _mm_norm_vo_key(k) and float(v) > 0
        }
    if voiceover_segment_durations is not None and isinstance(voiceover_segment_durations, list):
        _MM_VO_SEGMENT_DURATIONS = [
            float(v) for v in voiceover_segment_durations if float(v) > 0
        ]
    try:
        if frame_scale is not None:
            fs = max(0.7, min(1.5, float(frame_scale)))
        else:
            fs = _mm_resolve_frame_scale(text_scale, object_scale)
        spd = max(0.25, min(1.0, float(fast_preview_speed_factor or 1.0)))
    except Exception:
        import traceback
        traceback.print_exc()
        return

    _MM_TEXT_SCALE = 1.0
    _MM_OBJECT_SCALE = 1.0
    _MM_FRAME_SCALE = fs
    _MM_FAST_PREVIEW_SKIP_LATEX = bool(fast_preview_skip_latex)
    if palette_id:
        _MM_ACTIVE_PALETTE_ID = str(palette_id).strip().lower()
        _MM_PALETTE_EXPLICITLY_SET = True
        try:
            _mm_pkg.config.background_color = get_pdf_palette(_MM_ACTIVE_PALETTE_ID)["bg"]
        except Exception:
            pass

    eff_ori = str(target_orientation or "").strip()
    eff_pw = int(target_pixel_width or 0)
    eff_ph = int(target_pixel_height or 0)
    eff_fw = float(target_frame_width or 0.0)
    eff_fh = float(target_frame_height or 0.0)
    try:
        if eff_pw > 0 and eff_ph > 0:
            if eff_ori == "9:16" and eff_pw > eff_ph:
                eff_pw, eff_ph = eff_ph, eff_pw
            elif eff_ori == "16:9" and eff_ph > eff_pw:
                eff_pw, eff_ph = eff_ph, eff_pw
            _mm_pkg.config.pixel_width = eff_pw
            _mm_pkg.config.pixel_height = eff_ph
        elif eff_ori == "9:16":
            pw_cur = int(getattr(_mm_pkg.config, "pixel_width", 854) or 854)
            ph_cur = int(getattr(_mm_pkg.config, "pixel_height", 480) or 480)
            if pw_cur > ph_cur:
                _mm_pkg.config.pixel_width = ph_cur
                _mm_pkg.config.pixel_height = pw_cur
        elif eff_ori == "16:9":
            pw_cur = int(getattr(_mm_pkg.config, "pixel_width", 854) or 854)
            ph_cur = int(getattr(_mm_pkg.config, "pixel_height", 480) or 480)
            if ph_cur > pw_cur:
                _mm_pkg.config.pixel_width = ph_cur
                _mm_pkg.config.pixel_height = pw_cur

        if eff_fw > 0.0 and eff_fh > 0.0:
            if eff_ori == "9:16" and eff_fw > eff_fh:
                eff_fw, eff_fh = eff_fh, eff_fw
            elif eff_ori == "16:9" and eff_fh > eff_fw:
                eff_fw, eff_fh = eff_fh, eff_fw
            _mm_pkg.config.frame_width = eff_fw
            _mm_pkg.config.frame_height = eff_fh
            _MM_APPLIED_CFG_FRAME_SCALE = fs
        elif frame_scale_applied_in_cfg:
            _MM_APPLIED_CFG_FRAME_SCALE = fs
        else:
            ratio = float(_MM_APPLIED_CFG_FRAME_SCALE) / float(fs)
            if abs(ratio - 1.0) > 1e-4:
                _mm_pkg.config.frame_width = float(_mm_pkg.config.frame_width) * ratio
                _mm_pkg.config.frame_height = float(_mm_pkg.config.frame_height) * ratio
                _MM_APPLIED_CFG_FRAME_SCALE = fs
    except Exception:
        import traceback
        traceback.print_exc()

    if not getattr(_mm_pkg.Text.__init__, "_mm_reg_text_patched", False):
        _mm_orig_t_fn = _ORIG_TEXT_INIT

        def _safe_text_init(self, text="", *args, **kwargs):
            txt_str = str(text or "")
            if not kwargs.get("font"):
                kwargs.pop("font", None)
                auto_f = _resolve_auto_font(txt_str)
                if auto_f:
                    kwargs["font"] = auto_f
            if not getattr(self, "_mm_is_watermark", False):
                if "color" not in kwargs or kwargs.get("color") is None or _mm_is_invisible_on_active_bg(kwargs.get("color")):
                    kwargs["color"] = _mm_default_ink()
            _mm_orig_t_fn(self, text, *args, **kwargs)
            if getattr(self, "_mm_is_watermark", False):
                return
            try:
                # Clamp relative to base design width so zoom-in does not shrink text disproportionately
                max_w = float(_mm_pkg.config.frame_width) * float(_MM_FRAME_SCALE) * 0.90
                if getattr(self, "width", 0) > max_w and getattr(self, "width", 0) > 1e-6:
                    self.scale_to_fit_width(max_w)
            except Exception:
                pass

        _safe_text_init._mm_reg_text_patched = True  # type: ignore[attr-defined]
        _mm_pkg.Text.__init__ = _safe_text_init  # type: ignore[method-assign]

    if callable(_ORIG_VMOBJECT_INIT_REG) and not getattr(getattr(_mm_pkg, "VMobject", None).__init__, "_mm_reg_vmob_patched", False):
        bg_rect_cls = getattr(_mm_pkg, "BackgroundRectangle", None)
        _mm_orig_vm_fn = _ORIG_VMOBJECT_INIT_REG

        def _safe_vmobject_init_reg(self, *args, **kwargs):
            is_bg_rect = bg_rect_cls is not None and isinstance(self, bg_rect_cls)
            if not is_bg_rect and not getattr(self, "_mm_is_watermark", False):
                bg_col = _mm_active_bg_color()
                fill_op = float(kwargs.get("fill_opacity") or 0.0)
                fill_col = kwargs.get("fill_color")
                has_visible_fill = fill_op > 0.05 and fill_col is not None and not _mm_colors_too_close(fill_col, bg_col, threshold=0.14)
                if not has_visible_fill:
                    if "color" in kwargs and _mm_is_invisible_on_active_bg(kwargs.get("color")):
                        kwargs["color"] = _mm_default_ink()
                    if "stroke_color" in kwargs and kwargs.get("stroke_color") is not None and _mm_is_invisible_on_active_bg(kwargs.get("stroke_color")):
                        kwargs["stroke_color"] = _mm_default_ink()
                    if fill_op > 0.05 and fill_col is not None and _mm_is_invisible_on_active_bg(fill_col):
                        kwargs["fill_color"] = _mm_default_ink()
            return _mm_orig_vm_fn(self, *args, **kwargs)

        _safe_vmobject_init_reg._mm_reg_vmob_patched = True  # type: ignore[attr-defined]
        _mm_pkg.VMobject.__init__ = _safe_vmobject_init_reg  # type: ignore[method-assign]

    if scene_cls is None:
        return

    _orig_play = _mm_pkg.Scene.play
    _orig_wait = _mm_pkg.Scene.wait

    def _is_text_like(mob) -> bool:
        if getattr(mob, "_mm_is_watermark", False):
            return False
        return isinstance(mob, (_mm_pkg.Text, _mm_pkg.MarkupText, _ORIG_MATHTEX, _ORIG_TEX, _FallbackMathSingle, _FallbackMathGroup))

    def _clamp_text_bounds(mob):
        if mob is None or getattr(mob, "_mm_is_watermark", False) or not _is_text_like(mob):
            return
        try:
            max_w = float(_mm_pkg.config.frame_width) * float(_MM_FRAME_SCALE) * 0.90
            if getattr(mob, "width", 0) > max_w and getattr(mob, "width", 0) > 1e-6:
                mob.scale_to_fit_width(max_w)
        except Exception:
            pass

    _est_total = max(0, int(total_plays_hint or 0))

    def _strip_wm_from_anim(anim):
        if isinstance(anim, _mm_pkg.FadeOut) and getattr(getattr(anim, "mobject", None), "_mm_is_watermark", False):
            return None
        sub = getattr(anim, "animations", None)
        if isinstance(sub, list) and sub:
            kept = [s for s in sub if not (isinstance(s, _mm_pkg.FadeOut) and getattr(getattr(s, "mobject", None), "_mm_is_watermark", False))]
            if not kept:
                return None
            if len(kept) != len(sub):
                anim.animations = kept
        return anim

    def _unified_play(self, *args, **kwargs):
        try:
            cnt = int(getattr(self, "_mm_play_count", 0)) + 1
            self._mm_play_count = cnt
            print(f"[MM_PROGRESS] {cnt}/{max(cnt, _est_total)}", flush=True)
        except Exception:
            pass
        filtered_args = []
        for a in args:
            mob = getattr(a, "mobject", None)
            if mob is not None:
                _clamp_text_bounds(mob)
            cleaned_a = _strip_wm_from_anim(a)
            if cleaned_a is not None:
                filtered_args.append(cleaned_a)
        if not filtered_args:
            return _orig_wait(self, float(kwargs.get("run_time", 0.2) or 0.2))
        if (
            spd < 0.98
            and not getattr(self, "_mm_pacing_active", False)
            and getattr(self, "_mm_current_voiceover_tracker", None) is None
            and not getattr(self, "_mm_voiceover_wait_internal", False)
        ):
            if "run_time" in kwargs and kwargs["run_time"] is not None:
                try:
                    kwargs["run_time"] = max(0.15, float(kwargs["run_time"]) * spd)
                except Exception:
                    pass
            else:
                try:
                    rts = [float(getattr(a, "run_time", 1.0) or 1.0) for a in filtered_args]
                    base_rt = max(rts) if rts else 1.0
                    kwargs["run_time"] = max(0.15, base_rt * spd)
                except Exception:
                    pass
        try:
            return _orig_play(self, *filtered_args, **kwargs)
        finally:
            wm = getattr(self, "_mm_watermark_mob", None)
            if wm is not None:
                try:
                    r_time = float(getattr(getattr(self, "renderer", None), "time", 0.0) or 0.0)
                    wm.update_for_time(r_time)
                except Exception:
                    pass

    _mm_pkg.Scene.play = _unified_play  # type: ignore[method-assign]

    if spd < 0.98:
        def _fast_wait(self, duration=1.0, *args, **kwargs):
            if (
                not getattr(self, "_mm_pacing_active", False)
                and getattr(self, "_mm_current_voiceover_tracker", None) is None
                and not getattr(self, "_mm_voiceover_wait_internal", False)
            ):
                try:
                    duration = max(0.15, float(duration) * spd)
                except Exception:
                    pass
            return _orig_wait(self, duration, *args, **kwargs)

        _mm_pkg.Scene.wait = _fast_wait  # type: ignore[method-assign]

    pal = get_pdf_palette(palette_id) if palette_id else None
    need_setup_hook = bool(
        pal is not None
        or eff_ori
        or (eff_pw > 0 and eff_ph > 0)
        or (eff_fw > 0.0 and eff_fh > 0.0)
        or (not frame_scale_applied_in_cfg and abs(fs - 1.0) > 1e-4)
    )
    if need_setup_hook:
        _orig_setup = scene_cls.setup if hasattr(scene_cls, "setup") else None

        def _scene_setup(self):
            if _orig_setup is not None:
                _orig_setup(self)
            try:
                cam = getattr(self, "camera", None)
                if cam is not None:
                    fw_val = float(_mm_pkg.config.frame_width)
                    fh_val = float(_mm_pkg.config.frame_height)
                    if hasattr(cam, "frame") and getattr(cam, "frame", None) is not None:
                        cam.frame.set(width=fw_val, height=fh_val)
                    else:
                        cam.frame_width = fw_val
                        cam.frame_height = fh_val
                    if eff_pw > 0 and eff_ph > 0:
                        cam.pixel_width = eff_pw
                        cam.pixel_height = eff_ph
            except Exception:
                import traceback
                traceback.print_exc()
            if pal is not None:
                try:
                    self.camera.background_color = pal["bg"]
                    _mm_pkg.config.background_color = pal["bg"]
                except Exception:
                    import traceback
                    traceback.print_exc()

        scene_cls.setup = _scene_setup


# ==============================================================================
# manim_voiceover Compatibility Shims (VoiceoverScene, Trackers & Services)
# ==============================================================================

from contextlib import contextmanager as _mm_contextmanager


class VoiceoverTracker:
    """Drop-in tracker compatible with manim_voiceover's `with self.voiceover(...) as tracker:`."""

    def __init__(self, text: str = "", duration: float | None = None, scene=None, block_idx: int | None = None):
        self.text = str(text or "")
        self.scene = scene
        if block_idx is None and scene is not None:
            st = getattr(scene, "_mm_pace_state", None)
            if isinstance(st, dict) and st.get("current") is not None:
                block_idx = int(st["current"])
            else:
                block_idx = getattr(scene, "_mm_next_vo_block_idx", None)
        self.block_index = block_idx
        self._mm_sentences = _mm_get_timing_block_sentences(block_idx, self.text)
        resolved_dur, has_real = _mm_resolve_vo_duration(
            self.text,
            explicit_duration=duration,
            scene=scene,
            block_idx=block_idx,
        )
        self.duration = resolved_dur
        self._mm_has_real_duration = has_real
        self.start_time = (
            float(getattr(scene, "time", 0.0) or 0.0) if scene is not None else 0.0
        )
        self.end_time = self.start_time + self.duration
        self.word_timings = self._mm_sentences

    def get_remaining_duration(self, buff: float = 0.0) -> float:
        cur = (
            float(getattr(self.scene, "time", self.start_time) or self.start_time)
            if self.scene is not None
            else self.start_time
        )
        return max(0.0, self.end_time - cur + float(buff))


class _BaseSpeechServiceShim:
    def __init__(self, *args, **kwargs):
        self.args = args
        self.kwargs = kwargs


class SpeechService(_BaseSpeechServiceShim):
    pass


class GTTSService(_BaseSpeechServiceShim):
    pass


class RecorderService(_BaseSpeechServiceShim):
    pass


class AzureService(_BaseSpeechServiceShim):
    pass


class OpenAIService(_BaseSpeechServiceShim):
    pass


class ElevenLabsService(_BaseSpeechServiceShim):
    pass


class CoquiService(_BaseSpeechServiceShim):
    pass


class PyTTSX3Service(_BaseSpeechServiceShim):
    pass


class VoiceoverScene(Scene):
    """Drop-in VoiceoverScene shim so scripts using manim_voiceover render cleanly."""

    def set_speech_service(self, speech_service=None, *args, **kwargs):
        self._mm_speech_service = speech_service

    @_mm_contextmanager
    def voiceover(self, text: str = "", *args, **kwargs):
        sync_fn = getattr(self, "_mm_pace_sync_segment", None)
        if callable(sync_fn):
            try:
                sync_fn()
            except Exception:
                pass
        cur_blk = getattr(self, "_mm_next_vo_block_idx", 0)
        st = getattr(self, "_mm_pace_state", None)
        if isinstance(st, dict) and st.get("current") is not None:
            cur_blk = int(st["current"])
        else:
            self._mm_next_vo_block_idx = int(cur_blk) + 1
        subcaption = kwargs.get("subcaption", text)
        spoken = text if str(text or "").strip() else str(subcaption or "")
        tracker = VoiceoverTracker(
            text=spoken,
            duration=kwargs.get("duration"),
            scene=self,
            block_idx=cur_blk,
        )
        self._blk_idx = int(cur_blk)
        self._blk_t0 = float(getattr(tracker, "start_time", 0.0) or 0.0)
        self._mm_block_start = self._blk_t0
        self._blk_sentences = list(getattr(tracker, "_mm_sentences", []) or [])
        self._blk_expected_elapsed = 0.0
        self._mm_current_voiceover_tracker = tracker
        try:
            yield tracker
        finally:
            # When MathMotion segmented audio pacing is active, _mm_advance_to pads to exact WAV duration
            if not getattr(self, "_mm_pacing_active", False):
                rem = tracker.get_remaining_duration()
                if rem > 0.05:
                    self._mm_voiceover_wait_internal = True
                    try:
                        self.wait(rem)
                    except Exception:
                        pass
                    finally:
                        self._mm_voiceover_wait_internal = False
            self._mm_current_voiceover_tracker = None
            try:
                seg_idx = int(getattr(self, "_blk_idx", getattr(self, "_mm_last_vo_segment_index", -1) + 1))
                self._mm_last_vo_segment_index = seg_idx
                self._mm_just_closed_voiceover = True
                self._mm_vo_block_has_slide_event = False
            except Exception:
                pass

    def wait_for_voiceover(self):
        if getattr(self, "_mm_pacing_active", False):
            return
        tr = getattr(self, "_mm_current_voiceover_tracker", None)
        if tr is not None:
            rem = tr.get_remaining_duration()
            if rem > 0.05:
                self._mm_voiceover_wait_internal = True
                try:
                    self.wait(rem)
                finally:
                    self._mm_voiceover_wait_internal = False

    def add_voiceover_text(self, text: str = "", *args, **kwargs):
        return VoiceoverTracker(text=text, scene=self)

    def narrate(self, text: str = "", *args, **kwargs):
        return VoiceoverTracker(text=text, scene=self)

    def speak(self, text: str = "", *args, **kwargs):
        return VoiceoverTracker(text=text, scene=self)


try:
    if not hasattr(_mm_pkg.ThreeDScene, "voiceover"):
        _mm_pkg.ThreeDScene.set_speech_service = VoiceoverScene.set_speech_service  # type: ignore[attr-defined]
        _mm_pkg.ThreeDScene.voiceover = VoiceoverScene.voiceover  # type: ignore[attr-defined]
        _mm_pkg.ThreeDScene.wait_for_voiceover = VoiceoverScene.wait_for_voiceover  # type: ignore[attr-defined]
        _mm_pkg.ThreeDScene.add_voiceover_text = VoiceoverScene.add_voiceover_text  # type: ignore[attr-defined]
        _mm_pkg.ThreeDScene.narrate = VoiceoverScene.narrate  # type: ignore[attr-defined]
        _mm_pkg.ThreeDScene.speak = VoiceoverScene.speak  # type: ignore[attr-defined]
except Exception:
    pass


def narrate(text: str = "", *args, **kwargs):
    return VoiceoverTracker(text=text)


def speak(text: str = "", *args, **kwargs):
    return VoiceoverTracker(text=text)


# ==============================================================================
# 3A. Curriculum-Wide Building Blocks (Nepal CDC Class 10 C. Math — All Units)
# ==============================================================================

from fractions import Fraction as _Fraction


def _cap_str(s: object, max_chars: int = 40) -> str:
    """Guarantees any single on-screen string stays <= max_chars (clamped <= 40)."""
    limit = max(4, min(40, int(max_chars)))
    txt = re.sub(r"\s+", " ", str(s if s is not None else "")).strip()
    if not txt:
        return " "
    if len(txt) <= limit:
        return txt
    return txt[: max(1, limit - 3)].rstrip() + "..."


def wrap_text(s: object, max_chars: int = 40) -> list[str]:
    """Splits long sentences into separate lines of at most 40 characters each."""
    limit = max(6, min(40, int(max_chars)))
    raw = str(s if s is not None else "").replace("\r\n", "\n").replace("\r", "\n")
    out: list[str] = []
    for para in raw.split("\n"):
        para = re.sub(r"\s+", " ", para).strip()
        if not para:
            continue
        words = para.split(" ")
        cur = ""
        for w in words:
            while len(w) > limit:
                if cur:
                    out.append(cur)
                    cur = ""
                out.append(w[: limit - 1] + "-")
                w = w[limit - 1 :]
            if not cur:
                cur = w
            elif len(cur) + 1 + len(w) <= limit:
                cur = f"{cur} {w}"
            else:
                out.append(cur)
                cur = w
        if cur:
            out.append(cur)
    return out or [" "]


_MM_TEXT_OBJECT_CACHE: dict[tuple, Text] = {}


def cached_text(
    s: object,
    font_size: int = 24,
    color=None,
    font: str | None = None,
    weight=None,
    slant=None,
) -> Text:
    """Builds each unique Text glyph/line once per (string, size, colour, font, slant) and returns .copy()."""
    w = globals().get("NORMAL", "NORMAL") if weight is None else weight
    sl = globals().get("NORMAL", "NORMAL") if slant is None else slant
    col = _mm_remap_invisible_color(color)
    txt = str(s if s is not None else " ") or " "
    if font is None:
        eff_font = "" if _DEVANAGARI_RE.search(txt) else MATH_FONT
    else:
        eff_font = str(font or "")
    key = (txt, int(round(float(font_size))), str(col), eff_font, str(w), str(sl))
    cached = _MM_TEXT_OBJECT_CACHE.get(key)
    if cached is not None:
        try:
            return cached.copy()
        except Exception:
            pass
    _kw = {"font_size": font_size, "color": col, "weight": w, "slant": sl}
    if eff_font:
        _kw["font"] = eff_font
    mob = Text(txt, **_kw)
    if len(_MM_TEXT_OBJECT_CACHE) >= 512:
        try:
            _MM_TEXT_OBJECT_CACHE.pop(next(iter(_MM_TEXT_OBJECT_CACHE)))
        except Exception:
            _MM_TEXT_OBJECT_CACHE.clear()
    _MM_TEXT_OBJECT_CACHE[key] = mob
    try:
        return mob.copy()
    except Exception:
        return mob


def _safe_text(
    s: object,
    font_size: int = 24,
    color=None,
    max_chars: int = 40,
    weight=None,
    font: str | None = None,
    slant=None,
) -> Text:
    return cached_text(
        _cap_str(s, max_chars=max_chars),
        font_size=font_size,
        color=color,
        font=font,
        weight=weight,
        slant=slant,
    )


def _wrapped_text_group(
    lines: str | list[str] | tuple[str, ...],
    font_size: int = 22,
    color=None,
    max_chars: int = 40,
    buff: float = 0.10,
    aligned_edge=LEFT,
    weight=None,
) -> VGroup:
    w = globals().get("NORMAL", "NORMAL") if weight is None else weight
    items = [lines] if isinstance(lines, str) else list(lines or [])
    wrapped: list[str] = []
    for item in items:
        wrapped.extend(wrap_text(item, max_chars=max_chars))
    if not wrapped:
        wrapped = [" "]
    mobs = [
        _safe_text(line, font_size=font_size, color=color, max_chars=max_chars, weight=w)
        for line in wrapped
    ]
    grp = VGroup(*mobs)
    if len(mobs) > 1:
        grp.arrange(DOWN, buff=buff, aligned_edge=aligned_edge)
    return grp


def cdc_role_colors(palette_id: str | None = None) -> dict:
    """Consistent semantic color code across all Class 10 units."""
    pal = get_pdf_palette(palette_id)
    light = bool(pal.get("light", True))
    return {
        "light": light,
        "bg": pal["bg"],
        "card_fill": pal["card_fill"],
        "text": pal["text"],
        "muted": pal["muted"],
        "grid": pal["grid"],
        "given": "#1D4ED8" if light else "#38BDF8",
        "asked": "#DB2777" if light else "#F472B6",
        "answer": "#059669" if light else "#00E676",
        "highlight": "#D97706" if light else "#FFD54F",
        "accent": "#0D9488" if light else "#2DD4BF",
        "alert": "#DC2626" if light else "#FF5252",
        "construction": pal.get("construction", "#64748B"),
    }


class _ZoneSpec(dict):
    """Zone rectangle supporting both dict['key'] and zone.attr access."""

    def __getattr__(self, name: str):
        try:
            return self[name]
        except KeyError as exc:
            raise AttributeError(name) from exc

    @property
    def center(self) -> np.ndarray:
        return np.array([float(self["cx"]), float(self["cy"]), 0.0])

    @property
    def left(self) -> float:
        return float(self["cx"]) - float(self["width"]) * 0.5

    @property
    def right(self) -> float:
        return float(self["cx"]) + float(self["width"]) * 0.5

    @property
    def top(self) -> float:
        return float(self["cy"]) + float(self["height"]) * 0.5

    @property
    def bottom(self) -> float:
        return float(self["cy"]) - float(self["height"]) * 0.5

    def rect(self, **kwargs) -> Rectangle:
        r = Rectangle(width=float(self["width"]), height=float(self["height"]), **kwargs)
        r.move_to(self.center)
        return r


class _ZoneMap(dict):
    def __getattr__(self, name: str):
        try:
            return self[name]
        except KeyError as exc:
            raise AttributeError(name) from exc


def portrait_zones(padding: float = 0.35) -> _ZoneMap:
    """
    Returns named layout zones adapted to the active canvas (portrait 9:16 or landscape 16:9).
    Keys: header, status_strip, stage, working, caption.
    """
    fw = float(config.frame_width)
    fh = float(config.frame_height)
    pad = max(0.18, min(0.7, float(padding)))
    usable_w = max(2.0, fw - 2.0 * pad)
    usable_h = max(2.0, fh - 2.0 * pad)

    if fw < fh:
        # 9:16 Portrait stack (default 8.0 x 14.222) keeping top-left (>6.9) and bottom-right (<-6.6) clear
        top_pad = max(pad, fh * 0.044)
        bot_pad = max(pad, fh * 0.048)
        usable_h_port = max(2.0, fh - top_pad - bot_pad)
        h_header = usable_h_port * 0.12
        h_status = usable_h_port * 0.08
        h_stage = usable_h_port * 0.41
        h_working = usable_h_port * 0.25
        h_caption = usable_h_port * 0.10
        gap = (usable_h_port - (h_header + h_status + h_stage + h_working + h_caption)) / 4.0

        y_top = fh * 0.5 - top_pad
        cy_header = y_top - h_header * 0.5
        cy_status = y_top - h_header - gap - h_status * 0.5
        cy_stage = y_top - h_header - gap - h_status - gap - h_stage * 0.5
        cy_working = y_top - h_header - gap - h_status - gap - h_stage - gap - h_working * 0.5
        cy_caption = y_top - h_header - gap - h_status - gap - h_stage - gap - h_working - gap - h_caption * 0.5

        return _ZoneMap({
            "header": _ZoneSpec(name="header", cx=0.0, cy=cy_header, width=usable_w, height=h_header),
            "status_strip": _ZoneSpec(name="status_strip", cx=0.0, cy=cy_status, width=usable_w, height=h_status),
            "stage": _ZoneSpec(name="stage", cx=0.0, cy=cy_stage, width=usable_w, height=h_stage),
            "working": _ZoneSpec(name="working", cx=0.0, cy=cy_working, width=usable_w, height=h_working),
            "caption": _ZoneSpec(name="caption", cx=0.0, cy=cy_caption, width=usable_w, height=h_caption),
        })

    # 16:9 Landscape split (default 14.222 x 8.0)
    h_header = usable_h * 0.14
    h_caption = usable_h * 0.14
    mid_h = max(2.0, usable_h - h_header - h_caption - 0.36)
    cy_header = fh * 0.5 - pad - h_header * 0.5
    cy_caption = -fh * 0.5 + pad + h_caption * 0.5
    cy_mid = (cy_header - h_header * 0.5 + cy_caption + h_caption * 0.5) * 0.5
    col_gap = 0.40
    left_w = (usable_w - col_gap) * 0.50
    right_w = (usable_w - col_gap) * 0.50
    cx_left = -(col_gap * 0.5 + left_w * 0.5)
    cx_right = col_gap * 0.5 + right_w * 0.5
    h_status = min(0.95, mid_h * 0.20)
    h_working = mid_h - h_status - 0.16

    return _ZoneMap({
        "header": _ZoneSpec(name="header", cx=0.0, cy=cy_header, width=usable_w, height=h_header),
        "status_strip": _ZoneSpec(name="status_strip", cx=cx_right, cy=cy_mid + mid_h * 0.5 - h_status * 0.5, width=right_w, height=h_status),
        "stage": _ZoneSpec(name="stage", cx=cx_left, cy=cy_mid, width=left_w, height=mid_h),
        "working": _ZoneSpec(name="working", cx=cx_right, cy=cy_mid - h_status * 0.5 - 0.08, width=right_w, height=h_working),
        "caption": _ZoneSpec(name="caption", cx=0.0, cy=cy_caption, width=usable_w, height=h_caption),
    })


def _resolve_zone(zone: str | _ZoneSpec | None, default_name: str = "stage") -> _ZoneSpec:
    zones = portrait_zones()
    if isinstance(zone, _ZoneSpec):
        return zone
    if isinstance(zone, dict) and {"cx", "cy", "width", "height"} <= set(zone.keys()):
        return _ZoneSpec(zone)
    key = str(zone or default_name)
    return zones.get(key, zones[default_name])


def _place_in_zone(mob: Mobject, zone: str | _ZoneSpec | None = "stage", fill_w: float = 0.96, fill_h: float = 0.94) -> Mobject:
    z = _resolve_zone(zone)
    max_w = min(float(z.width) * fill_w, float(config.frame_width) * 0.94)
    max_h = min(float(z.height) * fill_h, float(config.frame_height) * 0.94)
    if getattr(mob, "width", 0.0) > max_w and mob.width > 1e-6:
        mob.scale_to_fit_width(max_w)
    if getattr(mob, "height", 0.0) > max_h and mob.height > 1e-6:
        mob.scale_to_fit_height(max_h)
    mob.move_to(z.center)
    # Final clamp inside frame margins
    half_fw = float(config.frame_width) * 0.47
    half_fh = float(config.frame_height) * 0.47
    try:
        left_x = mob.get_left()[0]
        right_x = mob.get_right()[0]
        bot_y = mob.get_bottom()[1]
        top_y = mob.get_top()[1]
        dx = 0.0
        dy = 0.0
        if left_x < -half_fw:
            dx = -half_fw - left_x
        elif right_x > half_fw:
            dx = half_fw - right_x
        if bot_y < -half_fh:
            dy = -half_fh - bot_y
        elif top_y > half_fh:
            dy = half_fh - top_y
        if abs(dx) > 1e-4 or abs(dy) > 1e-4:
            mob.shift(RIGHT * dx + UP * dy)
    except Exception:
        pass
    return mob


def _safe_vec(p1, p2, min_len: float = 0.08) -> tuple[np.ndarray, np.ndarray]:
    a = np.array(p1, dtype=float)
    b = np.array(p2, dtype=float)
    diff = b - a
    if float(np.linalg.norm(diff)) < min_len:
        b = a + np.array([min_len, 0.0, 0.0])
    return a, b


def _safe_line(p1, p2, min_len: float = 0.08, **kwargs) -> Line:
    a, b = _safe_vec(p1, p2, min_len=min_len)
    return Line(a, b, **kwargs)


def _safe_dashed_line(p1, p2, min_len: float = 0.10, **kwargs) -> DashedLine:
    a, b = _safe_vec(p1, p2, min_len=min_len)
    return DashedLine(a, b, **kwargs)


def _safe_arrow(p1, p2, min_len: float = 0.18, **kwargs) -> Arrow:
    a, b = _safe_vec(p1, p2, min_len=min_len)
    return Arrow(a, b, **kwargs)


def _resolve_label_overlaps(
    labels: list[Mobject],
    min_gap: float = 0.08,
    zone: _ZoneSpec | None = None,
    passes: int = 8,
) -> None:
    """Nudges adjacent label boxes apart cleanly to prevent overlap."""
    if len(labels) < 2:
        return
    for _ in range(passes):
        moved = False
        for i in range(len(labels)):
            for j in range(i + 1, len(labels)):
                a, b = labels[i], labels[j]
                try:
                    ac = a.get_center()
                    bc = b.get_center()
                    aw = max(0.1, float(a.width)) * 0.5 + min_gap * 0.5
                    ah = max(0.1, float(a.height)) * 0.5 + min_gap * 0.5
                    bw = max(0.1, float(b.width)) * 0.5 + min_gap * 0.5
                    bh = max(0.1, float(b.height)) * 0.5 + min_gap * 0.5
                    ox = (aw + bw) - abs(bc[0] - ac[0])
                    oy = (ah + bh) - abs(bc[1] - ac[1])
                    if ox > 0 and oy > 0:
                        moved = True
                        if oy <= ox:
                            sgn = 1.0 if bc[1] >= ac[1] else -1.0
                            shift_v = UP * (sgn * oy * 0.52)
                        else:
                            sgn = 1.0 if bc[0] >= ac[0] else -1.0
                            shift_v = RIGHT * (sgn * ox * 0.52)
                        a.shift(-shift_v)
                        b.shift(shift_v)
                except Exception:
                    continue
        if not moved:
            break
    if zone is not None:
        for mob in labels:
            try:
                dx = 0.0
                dy = 0.0
                if mob.get_left()[0] < zone.left:
                    dx = zone.left - mob.get_left()[0]
                elif mob.get_right()[0] > zone.right:
                    dx = zone.right - mob.get_right()[0]
                if mob.get_bottom()[1] < zone.bottom:
                    dy = zone.bottom - mob.get_bottom()[1]
                elif mob.get_top()[1] > zone.top:
                    dy = zone.top - mob.get_top()[1]
                if abs(dx) > 1e-4 or abs(dy) > 1e-4:
                    mob.shift(RIGHT * dx + UP * dy)
            except Exception:
                pass


def stacked_fraction(
    n,
    d,
    font_size: int = 24,
    color=None,
    bar_color=None,
    bar_width: float | None = None,
    palette_id: str | None = None,
) -> VGroup:
    """Draws a crisp stacked fraction without LaTeX."""
    roles = cdc_role_colors(palette_id)
    ink = color or roles["text"]
    bcol = bar_color or ink
    num_mob = _safe_text(str(n), font_size=font_size, color=ink, max_chars=20)
    den_mob = _safe_text(str(d), font_size=font_size, color=ink, max_chars=20)
    w = float(bar_width) if bar_width is not None else max(0.42, max(num_mob.width, den_mob.width) + 0.16)
    bar = _safe_line(LEFT * (w * 0.5), RIGHT * (w * 0.5), color=bcol, stroke_width=2.4)
    num_mob.next_to(bar, UP, buff=0.07)
    den_mob.next_to(bar, DOWN, buff=0.07)
    grp = VGroup(num_mob, bar, den_mob)
    grp.numerator = num_mob
    grp.bar = bar
    grp.denominator = den_mob
    grp.labels = VGroup(num_mob, den_mob)
    return grp


class QuestionCardGroup(VGroup):
    """Question card with keyword tinting and .highlight(word) animation."""

    def highlight(self, word: str, color=None, run_time: float = 0.65):
        target = str(word or "").strip().lower()
        roles = cdc_role_colors(getattr(self, "_palette_id", None))
        hcol = color or roles["highlight"]
        matches = [
            m for k, m in getattr(self, "keyword_map", {}).items()
            if target and (target in k.lower() or k.lower() in target)
        ]
        if len(matches) == 1:
            return Indicate(matches[0], scale_factor=1.18, color=hcol, run_time=run_time)
        if len(matches) > 1:
            return AnimationGroup(*[Indicate(m, scale_factor=1.15, color=hcol) for m in matches], run_time=run_time)
        return Circumscribe(self.box, color=hcol, run_time=run_time)


def question_card(
    lines: str | list[str],
    keywords: list[str] | tuple[str, ...] | None = None,
    title: str = "Question",
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "header",
) -> QuestionCardGroup:
    """Card displaying the wrapped question text with coloured keywords and .highlight(word)."""
    roles = cdc_role_colors(palette_id)
    kw_list = [str(k).strip() for k in (keywords or []) if str(k).strip()]
    wrapped = wrap_text("\n".join([lines] if isinstance(lines, str) else list(lines)), max_chars=40)

    title_mob = _safe_text(title, font_size=18, color=roles["given"], max_chars=40, weight=BOLD)
    line_rows: list[VGroup] = []
    keyword_mobs = VGroup()
    kw_map: dict[str, Mobject] = {}

    for line_str in wrapped:
        if not kw_list:
            t_m = _safe_text(line_str, font_size=21, color=roles["text"], max_chars=40)
            line_rows.append(VGroup(t_m))
            continue

        # Split line by longest matching keyword tokens
        sorted_kws = sorted(kw_list, key=len, reverse=True)
        pat = re.compile("(" + "|".join(re.escape(k) for k in sorted_kws) + ")", re.IGNORECASE)
        tokens = [tok for tok in pat.split(line_str) if tok != ""]
        row_mobs: list[Mobject] = []
        for tok in tokens:
            is_kw = any(tok.lower() == k.lower() for k in sorted_kws)
            t_col = roles["highlight"] if is_kw else roles["text"]
            w_style = BOLD if is_kw else NORMAL
            tok_mob = _safe_text(tok, font_size=21, color=t_col, max_chars=40, weight=w_style)
            if is_kw:
                keyword_mobs.add(tok_mob)
                kw_map[tok] = tok_mob
            row_mobs.append(tok_mob)
        row_grp = VGroup(*row_mobs).arrange(RIGHT, buff=0.06, aligned_edge=DOWN)
        line_rows.append(row_grp)

    lines_group = VGroup(*line_rows).arrange(DOWN, buff=0.10, aligned_edge=LEFT)
    content = VGroup(title_mob, lines_group).arrange(DOWN, buff=0.12, aligned_edge=LEFT)
    z = _resolve_zone(zone, "header")
    box_w = max(content.width + 0.42, min(z.width * 0.94, 6.4))
    box = RoundedRectangle(
        width=box_w,
        height=content.height + 0.34,
        corner_radius=0.14,
        color=roles["given"],
        fill_color=roles["card_fill"],
        fill_opacity=0.94,
        stroke_width=2.4,
    )
    content.move_to(box.get_center())
    card = QuestionCardGroup(box, title_mob, lines_group)
    card.box = box
    card.title_mob = title_mob
    card.lines_group = lines_group
    card.keywords = keyword_mobs
    card.keyword_map = kw_map
    card.labels = VGroup(title_mob, lines_group)
    card._palette_id = palette_id
    _place_in_zone(card, z, fill_w=0.98, fill_h=0.96)
    return card


def given_find_card(
    given: str | list[str] | dict,
    find: str | list[str],
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "status_strip",
) -> VGroup:
    """Consistent 'Given (blue) / To Find (pink)' summary strip/card."""
    roles = cdc_role_colors(palette_id)

    def _fmt(val) -> list[str]:
        if isinstance(val, dict):
            return [f"{k} = {v}" for k, v in val.items()]
        if isinstance(val, (list, tuple)):
            return [str(x) for x in val]
        return [str(val)]

    g_lines = _fmt(given)
    f_lines = _fmt(find)
    g_hdr = _safe_text("Given:", font_size=18, color=roles["given"], max_chars=20, weight=BOLD)
    g_txt = _wrapped_text_group(g_lines, font_size=18, color=roles["given"], max_chars=36, buff=0.06)
    g_col = VGroup(g_hdr, g_txt).arrange(DOWN, buff=0.07, aligned_edge=LEFT)

    f_hdr = _safe_text("To Find:", font_size=18, color=roles["asked"], max_chars=20, weight=BOLD)
    f_txt = _wrapped_text_group(f_lines, font_size=18, color=roles["asked"], max_chars=36, buff=0.06)
    f_col = VGroup(f_hdr, f_txt).arrange(DOWN, buff=0.07, aligned_edge=LEFT)

    z = _resolve_zone(zone, "status_strip")
    inner = VGroup(g_col, f_col).arrange(RIGHT, buff=0.45, aligned_edge=UP)
    if inner.width > z.width * 0.90:
        inner = VGroup(g_col, f_col).arrange(DOWN, buff=0.14, aligned_edge=LEFT)
    box = RoundedRectangle(
        width=max(inner.width + 0.36, min(z.width * 0.94, 6.4)),
        height=inner.height + 0.26,
        corner_radius=0.12,
        color=roles["muted"],
        fill_color=roles["card_fill"],
        fill_opacity=0.88,
        stroke_width=1.8,
    )
    inner.move_to(box.get_center())
    grp = VGroup(box, inner)
    grp.box = box
    grp.given_group = g_col
    grp.find_group = f_col
    grp.labels = VGroup(g_col, f_col)
    _place_in_zone(grp, z, fill_w=0.98, fill_h=0.96)
    return grp


class EquationStepsGroup(VGroup):
    """Step-by-step equation lines aligned at '=', with .mark() and .strikethrough()."""

    def reveal_step(self, idx: int, run_time: float = 0.65):
        i = max(0, min(len(self.rows) - 1, int(idx)))
        return FadeIn(self.rows[i], shift=RIGHT * 0.16, run_time=run_time)

    def reveal_all(self, run_time: float = 0.6) -> list:
        return [FadeIn(r, shift=RIGHT * 0.14, run_time=run_time) for r in self.rows]

    def _find_part(self, line: int, part: str | None = None) -> Mobject:
        i = max(0, min(len(self.rows) - 1, int(line)))
        row = self.rows[i]
        if part is not None:
            key = str(part).strip().lower()
            for tok, mob in self._row_tokens[i]:
                if key in tok.lower():
                    return mob
        return row

    def mark(self, line: int, part: str | None = None, color=None, run_time: float = 0.6):
        roles = cdc_role_colors(getattr(self, "_palette_id", None))
        target = self._find_part(line, part)
        return Circumscribe(target, color=color or roles["highlight"], run_time=run_time)

    def strikethrough(self, line: int, part: str | None = None, color=None, run_time: float = 0.45):
        roles = cdc_role_colors(getattr(self, "_palette_id", None))
        target = self._find_part(line, part)
        p1 = target.get_corner(DL) + LEFT * 0.04 + DOWN * 0.03
        p2 = target.get_corner(UR) + RIGHT * 0.04 + UP * 0.03
        slash = _safe_line(p1, p2, color=color or roles["alert"], stroke_width=3.2)
        self.cancels.add(slash)
        return Create(slash, run_time=run_time)

    strike = strikethrough


def equation_steps(
    lines: list[str] | tuple[str, ...],
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "working",
    font_size: int = 23,
    line_buff: float = 0.18,
) -> EquationStepsGroup:
    """Line-by-line working aligned at '=', one line per row, LaTeX-free and fast."""
    roles = cdc_role_colors(palette_id)
    raw_lines = [str(l).strip() for l in (lines or []) if str(l).strip()]
    if not raw_lines:
        raw_lines = [" "]

    rows_list: list[VGroup] = []
    lhs_list: list[Mobject] = []
    eq_list: list[Mobject] = []
    rhs_list: list[Mobject] = []
    row_tokens: list[list[tuple[str, Mobject]]] = []

    has_any_eq = any("=" in l for l in raw_lines)
    max_lhs_w = 0.0

    parsed_rows: list[tuple[str, str, str]] = []
    for l in raw_lines:
        if "=" in l and has_any_eq:
            idx = l.index("=")
            lhs_s = _cap_str(l[:idx], 22)
            rhs_s = _cap_str(l[idx + 1 :], 34)
            parsed_rows.append((lhs_s, "=", rhs_s))
        else:
            parsed_rows.append(("", "", _cap_str(l, 40)))

    # First pass to measure widest LHS for crisp '=' alignment
    for lhs_s, eq_s, rhs_s in parsed_rows:
        t_m = _safe_text(lhs_s, font_size=font_size, color=roles["given"], max_chars=24) if lhs_s else Dot(radius=0.01, fill_opacity=0, stroke_opacity=0)
        if lhs_s:
            max_lhs_w = max(max_lhs_w, float(t_m.width))

    for lhs_s, eq_s, rhs_s in parsed_rows:
        toks_for_row: list[tuple[str, Mobject]] = []
        if eq_s:
            lhs_mob = _safe_text(lhs_s, font_size=font_size, color=roles["given"], max_chars=24) if lhs_s.strip() else _safe_text(" ", font_size=font_size, color=roles["bg"], max_chars=4)
            eq_mob = _safe_text("=", font_size=font_size, color=roles["text"], max_chars=4)
            # Tokenize rhs around spaces so .mark(line, part) and .strikethrough(line, part) can target terms
            rhs_parts = [p for p in rhs_s.split(" ") if p]
            if len(rhs_parts) > 1:
                r_mobs = [_safe_text(p, font_size=font_size, color=roles["text"], max_chars=40) for p in rhs_parts]
                rhs_mob = VGroup(*r_mobs).arrange(RIGHT, buff=0.08, aligned_edge=DOWN)
                for p, rm in zip(rhs_parts, r_mobs):
                    toks_for_row.append((p, rm))
            else:
                rhs_mob = _safe_text(rhs_s, font_size=font_size, color=roles["text"], max_chars=40)
                toks_for_row.append((rhs_s, rhs_mob))
            if lhs_s.strip():
                toks_for_row.append((lhs_s, lhs_mob))
            eq_mob.move_to(ORIGIN)
            lhs_mob.next_to(eq_mob, LEFT, buff=0.14)
            rhs_mob.next_to(eq_mob, RIGHT, buff=0.14)
            row = VGroup(lhs_mob, eq_mob, rhs_mob)
            lhs_list.append(lhs_mob)
            eq_list.append(eq_mob)
            rhs_list.append(rhs_mob)
        else:
            parts = [p for p in rhs_s.split(" ") if p]
            if len(parts) > 1:
                p_mobs = [_safe_text(p, font_size=font_size, color=roles["text"], max_chars=40) for p in parts]
                row = VGroup(*p_mobs).arrange(RIGHT, buff=0.08, aligned_edge=DOWN)
                for p, pm in zip(parts, p_mobs):
                    toks_for_row.append((p, pm))
            else:
                single = _safe_text(rhs_s, font_size=font_size, color=roles["text"], max_chars=40)
                row = VGroup(single)
                toks_for_row.append((rhs_s, single))
            rhs_list.append(row)
        rows_list.append(row)
        row_tokens.append(toks_for_row)

    # Vertical stack aligned along eq_x=0 for rows with '=' and left-aligned nicely otherwise
    for i, row in enumerate(rows_list):
        if i > 0:
            prev = rows_list[i - 1]
            cur_y = prev.get_bottom()[1] - line_buff - row.height * 0.5
            shift_y = cur_y - row.get_center()[1]
            row.shift(UP * shift_y)
            if not parsed_rows[i][1]:
                # Align left near lhs edge or -max_lhs_w
                target_left = min(-max_lhs_w * 0.5, -1.2)
                row.shift(RIGHT * (target_left - row.get_left()[0]))

    cancels = VGroup()
    grp = EquationStepsGroup(*rows_list, cancels)
    grp.rows = VGroup(*rows_list)
    grp.lhs_parts = VGroup(*lhs_list)
    grp.eq_parts = VGroup(*eq_list)
    grp.rhs_parts = VGroup(*rhs_list)
    grp.labels = grp.rows
    grp.cancels = cancels
    grp._row_tokens = row_tokens
    grp._palette_id = palette_id
    _place_in_zone(grp, zone, fill_w=0.95, fill_h=0.94)
    return grp


def _coerce_chip_pairs(data) -> list[tuple[str, str]]:
    if isinstance(data, dict):
        return [(str(k), str(v)) for k, v in data.items()]
    if isinstance(data, (list, tuple)):
        out: list[tuple[str, str]] = []
        for item in data:
            if isinstance(item, (list, tuple)) and len(item) >= 2:
                out.append((str(item[0]), str(item[1])))
            else:
                out.append((str(item), ""))
        return out
    return [("Value", str(data))]


class StateChipsGroup(VGroup):
    """Before/after state strip with glow animations on changed entries."""

    def animate_change(self, run_time: float = 0.7):
        roles = cdc_role_colors(getattr(self, "_palette_id", None))
        anims = [Indicate(ch, scale_factor=1.14, color=roles["highlight"]) for ch in self.changed_chips]
        return AnimationGroup(*anims, run_time=run_time) if anims else Wait(0.2)


def state_chips(
    before: dict | list,
    after: dict | list,
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "status_strip",
) -> StateChipsGroup:
    """Shows values that changed (e.g. B=3->2, N=5->4) with yellow glow on changed chips."""
    roles = cdc_role_colors(palette_id)
    b_pairs = _coerce_chip_pairs(before)
    a_pairs = _coerce_chip_pairs(after)
    b_map = dict(b_pairs)

    def _make_chip(k: str, v: str, col: str, glow: bool = False) -> VGroup:
        txt_str = f"{k}={v}" if v != "" else k
        lbl = _safe_text(txt_str, font_size=18, color=col, max_chars=18, weight=BOLD if glow else NORMAL)
        box = RoundedRectangle(
            width=max(0.75, lbl.width + 0.24),
            height=max(0.42, lbl.height + 0.16),
            corner_radius=0.10,
            color=col,
            fill_color=roles["card_fill"],
            fill_opacity=0.95 if glow else 0.78,
            stroke_width=3.0 if glow else 1.8,
        )
        lbl.move_to(box.get_center())
        chip = VGroup(box, lbl)
        chip.label = lbl
        return chip

    before_grp = VGroup(*[_make_chip(k, v, roles["given"], False) for k, v in b_pairs]).arrange(RIGHT, buff=0.14)
    changed_list: list[VGroup] = []
    after_list: list[VGroup] = []
    for k, v in a_pairs:
        changed = (k in b_map and str(b_map[k]) != str(v))
        chip = _make_chip(k, v, roles["highlight"] if changed else roles["muted"], glow=changed)
        after_list.append(chip)
        if changed:
            changed_list.append(chip)
    after_grp = VGroup(*after_list).arrange(RIGHT, buff=0.14)
    arr = _safe_arrow(ORIGIN, RIGHT * 0.65, buff=0.05, color=roles["highlight"], stroke_width=3.2, max_tip_length_to_length_ratio=0.28)
    row = VGroup(before_grp, arr, after_grp).arrange(RIGHT, buff=0.20)

    grp = StateChipsGroup(before_grp, arr, after_grp)
    grp.before_chips = before_grp
    grp.after_chips = after_grp
    grp.changed_chips = VGroup(*changed_list)
    grp.arrow = arr
    grp.labels = VGroup(before_grp, after_grp)
    grp._palette_id = palette_id
    _place_in_zone(grp, zone, fill_w=0.96, fill_h=0.92)
    return grp


def result_box(
    mob: Mobject | str,
    label: str = "Answer",
    palette_id: str | None = None,
    color=None,
    buff: float = 0.18,
    zone: str | _ZoneSpec | None = None,
) -> VGroup:
    """Green-outlined highlight box for final numerical/algebraic answers."""
    roles = cdc_role_colors(palette_id)
    ans_col = color or roles["answer"]
    content = _safe_text(mob, font_size=24, color=ans_col, max_chars=40, weight=BOLD) if isinstance(mob, str) else mob
    badge = _safe_text(_cap_str(label, 24), font_size=16, color=ans_col, max_chars=24, weight=BOLD)
    badge.next_to(content, UP, buff=0.10)
    inner = VGroup(badge, content)
    outline = SurroundingRectangle(
        inner,
        color=ans_col,
        fill_color=roles["card_fill"],
        fill_opacity=0.88,
        stroke_width=3.2,
        corner_radius=0.14,
        buff=buff,
    )
    grp = VGroup(outline, badge, content)
    grp.outline = outline
    grp.badge = badge
    grp.content = content
    grp.labels = VGroup(badge)
    if zone is not None:
        _place_in_zone(grp, zone, fill_w=0.94, fill_h=0.92)
    else:
        fit_to_frame(grp, width_ratio=0.90, height_ratio=0.86)
    return grp


def reveal_sequence(
    parts: list | tuple | VGroup,
    kind: str = "fade",
    lag_ratio: float = 0.15,
    run_time: float = 0.65,
) -> list:
    """Returns a list of Manim animations for sequential reveal (one per part)."""
    items = list(parts) if isinstance(parts, (list, tuple, VGroup)) else [parts]
    anims: list = []
    mode = str(kind or "fade").strip().lower()
    for p in items:
        if isinstance(p, Animation):
            anims.append(p)
        elif mode == "create":
            anims.append(Create(p, run_time=run_time))
        elif mode == "write":
            anims.append(Write(p, run_time=run_time))
        elif mode == "grow":
            anims.append(GrowFromCenter(p, run_time=run_time))
        elif mode == "lagged" and isinstance(p, VGroup) and len(p) > 1:
            anims.append(LaggedStart(*[FadeIn(sub) for sub in p], lag_ratio=lag_ratio, run_time=run_time))
        else:
            anims.append(FadeIn(p, shift=UP * 0.12, run_time=run_time))
    return anims


# ==============================================================================
# 3C. Fixed Lesson Skeleton Base Class (LessonScene)
# ==============================================================================

class LessonScene(VoiceoverScene):
    """
    Structured 6-stage Class 10 lesson skeleton:
      1. question()    -> question_card
      2. given_find()  -> given_find_card
      3. concept()     -> rule / diagram intuition
      4. steps()       -> step-by-step solution
      5. verify()      -> answer verification / sanity check
      6. summary()     -> key takeaway box
    Each stage is a separate method so AST segment detection and TTS pacing attach cleanly.
    """

    lesson_palette_id: str | None = None
    SPEED: float = 1.0
    PLAN: dict[int, float] = {}
    PART_BLOCKS: dict[str, list[str]] = {}
    MM_PART: str = ""
    _bs: float = 1.0
    _blk_dur: float = 0.0
    _blk_t0: float = 0.0
    _blk_idx: int = 0
    _blk_expected_elapsed: float = 0.0
    _blk_sentences: list[dict] = []

    def _want(self, i: int) -> bool:
        part = str(getattr(self, "MM_PART", None) or globals().get("MM_PART", "") or "").strip()
        pblocks = getattr(self, "PART_BLOCKS", None) or globals().get("PART_BLOCKS", {}) or {}
        return (not part) or (str(i) in [str(x) for x in pblocks.get(part, [])])

    @property
    def marks(self) -> list[dict]:
        return list(getattr(self, "_mm_mark_events", []) or [])

    def _scene_now(self) -> float:
        rend = getattr(self, "renderer", None)
        if rend is not None and hasattr(rend, "time"):
            try:
                return float(getattr(rend, "time") or 0.0)
            except Exception:
                pass
        try:
            return float(getattr(self, "time", 0.0) or 0.0)
        except Exception:
            return 0.0

    def _is_behind_voice(self) -> float:
        now_t = self._scene_now()
        elapsed = max(0.0, now_t - float(getattr(self, "_blk_t0", 0.0) or 0.0))
        expected = float(getattr(self, "_blk_expected_elapsed", 0.0) or 0.0)
        return elapsed - expected

    def fit_block(self, tracker, idx: int | float = 0):
        plan_map = getattr(self, "PLAN", None) or globals().get("PLAN", {}) or {}
        spd_attr = getattr(self, "SPEED", 1.0)
        spd = float(spd_attr if spd_attr not in (None, 1.0) else globals().get("SPEED", 1.0) or 1.0)
        if isinstance(tracker, (int, float)) and not hasattr(tracker, "duration"):
            block_idx = int(tracker)
            dur = float(idx or 0.0)
            tr_text = ""
        else:
            block_idx = int(idx)
            tr_text = getattr(tracker, "text", "")
            try:
                dur = float(tracker.duration)
            except Exception:
                dur = 0.0
        if isinstance(plan_map, dict):
            raw_plan = plan_map.get(block_idx, 0.0)
        elif isinstance(plan_map, (list, tuple)) and 0 <= block_idx < len(plan_map):
            raw_plan = plan_map[block_idx]
        else:
            raw_plan = 0.0
        if isinstance(raw_plan, (list, tuple)):
            plan = float(raw_plan[0] or 0.0) if raw_plan else 0.0
        else:
            plan = float(raw_plan or 0.0)
        sentences = _mm_get_timing_block_sentences(block_idx, tr_text)
        self._blk_idx = block_idx
        self._blk_sentences = sentences
        self._blk_expected_elapsed = 0.0
        # Prefer exact real sum from timing.json when available & duration wasn't explicitly overridden
        if isinstance(tracker, (int, float)):
            pass
        elif sentences and isinstance(_mm_load_timing_json().get("blocks"), dict):
            blk_key = str(block_idx)
            if blk_key in _mm_load_timing_json().get("blocks", {}):
                real_dur = sum(float(s.get("sentenceDur", 0.0) or 0.0) for s in sentences)
                if real_dur > 0.2:
                    dur = real_dur
                    try:
                        tracker.duration = real_dur
                        tracker.end_time = float(getattr(tracker, "start_time", 0.0)) + real_dur
                    except Exception:
                        pass
        if plan > 0.5 and dur > 0.2:
            raw_bs = (dur * 0.97) / (plan * spd)
            self._bs = max(0.45, min(2.6, raw_bs))
            if raw_bs < 0.45:
                pct = abs(round((1.0 - (dur / max(0.1, plan * spd))) * 100.0))
                print(
                    "SYNC WARN block %d clamped: block %d is %d%% too long (voice %.1fs vs plan %.1fs, raw=%.2f)"
                    % (block_idx, block_idx, pct, dur, plan * spd, raw_bs),
                    flush=True,
                )
            elif raw_bs > 2.6:
                pct = abs(round(((dur / max(0.1, plan * spd)) - 1.0) * 100.0))
                print(
                    "SYNC WARN block %d clamped: block %d is %d%% too short (voice %.1fs vs plan %.1fs, raw=%.2f)"
                    % (block_idx, block_idx, pct, dur, plan * spd, raw_bs),
                    flush=True,
                )
        else:
            self._bs = 1.0
        self._blk_dur = dur
        self._blk_t0 = self._scene_now()
        print("SYNC block %d voice %.1fs plan %.1fs scale %.2f" % (block_idx, dur, plan, self._bs), flush=True)
        return round(float(self._bs), 4)

    def sync_end(self):
        now_t = self._scene_now()
        left = getattr(self, "_blk_dur", 0.0) - (now_t - getattr(self, "_blk_t0", 0.0))
        if left > 0.05:
            self.wait(left)
        elif left < -0.4:
            print("SYNC overrun %.1fs (animation longer than voice)" % (-left), flush=True)

    def play(self, *args, **kwargs):
        spd = float(getattr(self, "SPEED", globals().get("SPEED", 1.0)) or 1.0)
        bs = float(getattr(self, "_bs", 1.0) or 1.0)
        catchup = 0.45 if self._is_behind_voice() > 0.3 else 1.0
        scale = spd * bs * catchup
        if "run_time" in kwargs and kwargs["run_time"] is not None:
            try:
                base_rt = float(kwargs["run_time"])
            except Exception:
                base_rt = 1.0
        else:
            try:
                rts = [float(getattr(a, "run_time", 1.0) or 1.0) for a in args]
                base_rt = max(rts) if rts else 1.0
            except Exception:
                base_rt = 1.0
        if abs(scale - 1.0) > 1e-3:
            kwargs["run_time"] = max(0.08 if catchup < 1.0 else 0.12, base_rt * scale)
        self._blk_expected_elapsed = float(getattr(self, "_blk_expected_elapsed", 0.0) or 0.0) + max(0.08, base_rt * spd * bs)
        return super().play(*args, **kwargs)

    def pause(self, dt: float = 0.5):
        spd = float(getattr(self, "SPEED", globals().get("SPEED", 1.0)) or 1.0)
        bs = float(getattr(self, "_bs", 1.0) or 1.0)
        catchup = 0.45 if self._is_behind_voice() > 0.3 else 1.0
        base_dt = float(dt)
        self._blk_expected_elapsed = float(getattr(self, "_blk_expected_elapsed", 0.0) or 0.0) + max(0.05, base_dt * spd * bs)
        self.wait(max(0.05, base_dt * spd * bs * catchup))

    def mark(self, k=None, label=None):
        """Record an exact timeline cue timestamp + sentence timing during scene playback."""
        t_sec = self._scene_now()
        ev_list = getattr(self, "_mm_mark_events", None)
        if not isinstance(ev_list, list):
            ev_list = []
            self._mm_mark_events = ev_list
        if k is None:
            k_num = len(ev_list) + 1
        else:
            try:
                k_num = int(k)
            except Exception:
                k_num = len(ev_list) + 1
        ev_label = str(label).strip() if label is not None else f"Mark {k_num}"
        st = getattr(self, "_mm_pace_state", None)
        blk = st.get("current") if isinstance(st, dict) and st.get("current") is not None else getattr(self, "_blk_idx", None)

        sentences = getattr(self, "_blk_sentences", None) or _mm_get_timing_block_sentences(blk)
        sent_match = None
        if isinstance(sentences, list) and sentences:
            sent_match = next((s for s in sentences if int(s.get("k", -1)) == k_num), None)
            if sent_match is None and 1 <= k_num <= len(sentences):
                sent_match = sentences[k_num - 1]

        sent_start = float(sent_match["sentenceStart"]) if sent_match else None
        sent_dur = float(sent_match["sentenceDur"]) if sent_match else None
        sent_idx = int(sent_match["sentenceIndex"]) if sent_match else max(0, k_num - 1)
        if sent_start is not None:
            # Anchor expected elapsed to sentence start so next play/pause auto catches up if behind by > 0.3s
            self._blk_expected_elapsed = sent_start

        ev = {
            "k": k_num,
            "timeSec": round(max(0.0, t_sec), 4),
            "label": ev_label[:64] if ev_label else f"Mark {k_num}",
            "blockIndex": blk,
            "sentenceIndex": sent_idx,
            **({"sentenceStart": round(sent_start, 4)} if sent_start is not None else {}),
            **({"sentenceDur": round(sent_dur, 4)} if sent_dur is not None else {}),
        }
        ev_list.append(ev)
        return ev

    def wait_until_mark(self, k: int, label: str | None = None):
        """Wait until sentence k should start (using real timing.json when available); returns catch-up speed factor."""
        blk = getattr(self, "_blk_idx", 0)
        tr = getattr(self, "_mm_current_voiceover_tracker", None)
        sentences = getattr(self, "_blk_sentences", None) or _mm_get_timing_block_sentences(
            blk, getattr(tr, "text", "") if tr is not None else ""
        )
        target_offset = 0.0
        if isinstance(sentences, list) and sentences:
            m = next((s for s in sentences if int(s.get("k", -1)) == int(k)), None)
            if m is None and 1 <= int(k) <= len(sentences):
                m = sentences[int(k) - 1]
            if m is not None:
                target_offset = float(m.get("sentenceStart", 0.0) or 0.0)
        target_abs = float(getattr(self, "_blk_t0", 0.0) or 0.0) + target_offset
        now_t = self._scene_now()
        if target_abs - now_t > 0.05:
            self.wait(target_abs - now_t)
        self._blk_expected_elapsed = target_offset
        if label is not None:
            self.mark(k, label=label)
        return 0.45 if self._is_behind_voice() > 0.3 else 1.0

    def setup_lesson(self):
        global _MM_ACTIVE_PALETTE_ID, _MM_PALETTE_EXPLICITLY_SET
        if self.lesson_palette_id:
            _MM_ACTIVE_PALETTE_ID = str(self.lesson_palette_id).strip().lower()
            _MM_PALETTE_EXPLICITLY_SET = True
        self.pal = get_pdf_palette(self.lesson_palette_id)
        self.roles = cdc_role_colors(self.lesson_palette_id)
        self.zones = portrait_zones()
        try:
            self.camera.background_color = self.roles["bg"]
            _mm_pkg.config.background_color = self.roles["bg"]
        except Exception:
            pass

    def question(self):
        pass

    def given_find(self):
        pass

    def concept(self):
        pass

    def steps(self):
        pass

    def verify(self):
        pass

    def summary(self):
        pass

    def construct(self):
        self.setup_lesson()
        self.question()
        self.given_find()
        self.concept()
        self.steps()
        self.verify()
        self.summary()


# ==============================================================================
# 3B. Unit-by-Unit Class 10 Compulsory Mathematics Helpers
# ==============================================================================

# --- Unit 6 (Part A): Probability ---

def _fmt_frac_str(num: int, den: int) -> str:
    den_safe = max(1, int(den))
    return f"{int(num)}/{den_safe}"


def probability_tree(
    stages: int = 2,
    branches=None,
    replacement: bool = False,
    stage_labels: list[str] | tuple[str, ...] | None = None,
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "stage",
) -> VGroup:
    """
    Generic probability tree supporting:
      - 2 stages x up to 3 events, OR 3 stages x 2 events
      - With or without replacement (auto-adjusting numerators & denominators)
      - Automatic non-overlapping node, branch label, and leaf path-product placement.
    `branches` accepts:
      - [("R", 3), ("B", 2)]  (counts)
      - [("R", 3, 5), ("B", 2, 5)]  (label, num, den)
      - [("H", 0.5), ("T", 0.5)]  (probabilities)
      - ["R", "B"]  (uniform counts=1 each)
    """
    roles = cdc_role_colors(palette_id)
    n_stages = max(1, min(3, int(stages)))
    raw_br = list(branches or [("R", 3, 5), ("B", 2, 5)])
    if n_stages == 3 and len(raw_br) > 2:
        raw_br = raw_br[:2]
    elif len(raw_br) > 3:
        raw_br = raw_br[:3]
    if len(raw_br) < 2:
        raw_br = [("A", 1, 2), ("B", 1, 2)]

    # Parse event specs as counts when integer numerators are given
    events: list[dict] = []
    inferred_den = None
    has_counts = True
    for item in raw_br:
        if isinstance(item, str):
            events.append({"label": _cap_str(item, 10), "num": 1, "den": None})
        elif isinstance(item, (list, tuple)):
            lbl = _cap_str(item[0], 10)
            if len(item) >= 3:
                events.append({"label": lbl, "num": int(item[1]), "den": int(item[2])})
                inferred_den = int(item[2])
            elif len(item) == 2:
                v = float(item[1])
                if 0.0 < v < 1.0 and not v.is_integer():
                    has_counts = False
                    f = _Fraction(v).limit_denominator(20)
                    events.append({"label": lbl, "num": f.numerator, "den": f.denominator})
                else:
                    events.append({"label": lbl, "num": max(1, int(round(v))), "den": None})
        elif isinstance(item, dict):
            events.append({
                "label": _cap_str(item.get("label", "E"), 10),
                "num": int(item.get("num", item.get("count", 1))),
                "den": item.get("den"),
            })

    total_count = inferred_den if (inferred_den and inferred_den > 0) else sum(max(1, e["num"]) for e in events)
    if not has_counts:
        total_count = 1
    ev_colors = [roles["given"], roles["asked"], roles["accent"]]

    z = _resolve_zone(zone, "stage")
    usable_w = max(4.2, z.width * 0.90)
    usable_h = max(3.0, z.height * 0.84)
    k = len(events)
    n_leaves = k ** n_stages

    x_cols = np.linspace(-usable_w * 0.44, usable_w * 0.24, n_stages + 1)
    leaf_x_label = usable_w * 0.38
    y_spread = min(usable_h * 0.90, max(2.2, n_leaves * 0.62))
    leaf_ys = np.linspace(y_spread * 0.5, -y_spread * 0.5, n_leaves)

    nodes_grp = VGroup()
    edges_grp = VGroup()
    branch_labels_grp = VGroup()
    leaf_labels_grp = VGroup()
    all_labels: list[Mobject] = []
    paths_meta: list[dict] = []

    # Build recursive tree bottom-up so parent y is exact midpoint of children y
    def _build_node(depth: int, leaf_start: int, leaf_end: int, rem_counts: list[int], path_lbls: list[str], path_fracs: list[_Fraction]):
        if depth == n_stages:
            cy = float(leaf_ys[leaf_start])
            pos = np.array([float(x_cols[depth]), cy, 0.0])
            dot = Dot(pos, radius=0.065, color=roles["text"])
            nodes_grp.add(dot)
            prod = _Fraction(1, 1)
            for pf in path_fracs:
                prod *= pf
            outcome = "".join(path_lbls)
            l_txt = _safe_text(f"{outcome}: {prod.numerator}/{prod.denominator}", font_size=15 if n_leaves >= 6 else 18, color=roles["answer"], max_chars=24)
            l_txt.move_to(np.array([float(leaf_x_label), cy, 0.0]))
            leaf_labels_grp.add(l_txt)
            all_labels.append(l_txt)
            paths_meta.append({"outcome": outcome, "prob": f"{prod.numerator}/{prod.denominator}", "pos": pos})
            return pos, dot

        span = (leaf_end - leaf_start) // k
        child_positions: list[np.ndarray] = []
        child_info = []
        rem_total = max(1, sum(max(0, c) for c in rem_counts))
        for idx in range(k):
            c_num = max(0, rem_counts[idx]) if has_counts else events[idx]["num"]
            c_den = rem_total if has_counts else max(1, int(events[idx]["den"] or 1))
            if c_num <= 0 and c_den > 0:
                c_frac = _Fraction(0, 1)
            else:
                c_frac = _Fraction(c_num, c_den)
            next_counts = list(rem_counts)
            if not replacement and has_counts and next_counts[idx] > 0:
                next_counts[idx] -= 1
            c_pos, _c_dot = _build_node(
                depth + 1,
                leaf_start + idx * span,
                leaf_start + (idx + 1) * span,
                next_counts,
                path_lbls + [events[idx]["label"]],
                path_fracs + [c_frac],
            )
            child_positions.append(c_pos)
            child_info.append((idx, c_pos, c_num, c_den))

        cy = float(np.mean([cp[1] for cp in child_positions]))
        pos = np.array([float(x_cols[depth]), cy, 0.0])
        dot = Dot(pos, radius=0.075, color=roles["text"])
        nodes_grp.add(dot)

        for idx, c_pos, c_num, c_den in child_info:
            edge = _safe_line(pos, c_pos, color=ev_colors[idx % len(ev_colors)], stroke_width=2.5)
            edges_grp.add(edge)
            # Midpoint offset perpendicular to edge so labels stay clear of the line
            mid = (pos + c_pos) * 0.5
            vec = c_pos - pos
            perp = _unit(np.array([-vec[1], vec[0], 0.0]))
            if perp[1] < 0 and len(child_info) == 2 and idx == 0:
                perp = -perp
            if len(child_info) == 2 and idx == 1 and perp[1] > 0:
                perp = -perp
            off_dist = 0.22 if n_leaves <= 4 else 0.16
            lbl_str = f"{events[idx]['label']} {_fmt_frac_str(c_num, c_den)}"
            b_lbl = _safe_text(lbl_str, font_size=14 if n_leaves >= 6 else 17, color=ev_colors[idx % len(ev_colors)], max_chars=16)
            b_lbl.move_to(mid + perp * off_dist)
            branch_labels_grp.add(b_lbl)
            all_labels.append(b_lbl)
        return pos, dot

    init_counts = [max(1, e["num"]) for e in events]
    _build_node(0, 0, n_leaves, init_counts, [], [])

    hdr_grp = VGroup()
    default_hdrs = [f"Draw {i + 1}" for i in range(n_stages)]
    hdr_names = list(stage_labels) if stage_labels else default_hdrs
    for i in range(n_stages):
        h_lbl = _safe_text(hdr_names[i] if i < len(hdr_names) else f"Stage {i + 1}", font_size=16, color=roles["muted"], max_chars=16, weight=BOLD)
        hx = float((x_cols[i] + x_cols[i + 1]) * 0.5)
        h_lbl.move_to(np.array([hx, float(leaf_ys[0]) + 0.52, 0.0]))
        hdr_grp.add(h_lbl)
        all_labels.append(h_lbl)

    tree = VGroup(edges_grp, nodes_grp, branch_labels_grp, leaf_labels_grp, hdr_grp)
    tree.nodes = nodes_grp
    tree.edges = edges_grp
    tree.branch_labels = branch_labels_grp
    tree.leaf_labels = leaf_labels_grp
    tree.stage_headers = hdr_grp
    tree.labels = VGroup(branch_labels_grp, leaf_labels_grp, hdr_grp)
    tree.paths = paths_meta
    _place_in_zone(tree, z, fill_w=0.96, fill_h=0.94)
    _resolve_label_overlaps(list(branch_labels_grp) + list(leaf_labels_grp), min_gap=0.05, zone=z)
    return tree


class BagStateGroup(VGroup):
    """Colored bag visualization with animated ball removal."""

    def animate_remove(self, ball_index: int = 0, run_time: float = 0.7):
        if len(self.balls) == 0:
            return Wait(0.2)
        idx = max(0, min(len(self.balls) - 1, int(ball_index)))
        return FadeOut(self.balls[idx], shift=UP * 0.45, scale=0.7, run_time=run_time)


def bag_state(
    counts: dict[str, int],
    removed: dict[str, int] | None = None,
    title: str = "Bag State",
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "status_strip",
) -> BagStateGroup:
    """Draws a bag with coloured balls plus optional after-removal counts."""
    roles = cdc_role_colors(palette_id)
    color_cycle = {
        "r": roles["alert"], "red": roles["alert"],
        "b": roles["given"], "blue": roles["given"],
        "g": roles["answer"], "green": roles["answer"],
        "y": roles["highlight"], "yellow": roles["highlight"],
        "w": roles["muted"], "white": roles["muted"],
    }

    items = [(str(k), max(0, int(v))) for k, v in (counts or {}).items()]
    if not items:
        items = [("R", 3), ("B", 2)]

    bag_outline = RoundedRectangle(
        width=2.1,
        height=1.25,
        corner_radius=0.22,
        color=roles["text"],
        fill_color=roles["card_fill"],
        fill_opacity=0.88,
        stroke_width=2.4,
    )
    balls_grp = VGroup()
    chips_list: list[Mobject] = []
    col_list = [roles["alert"], roles["given"], roles["answer"], roles["highlight"], roles["accent"]]
    ball_idx = 0
    for idx, (k, c) in enumerate(items):
        b_col = color_cycle.get(k.strip().lower(), col_list[idx % len(col_list)])
        draw_n = min(c, 5)
        for _ in range(draw_n):
            dot = Dot(radius=0.11, color=b_col, fill_opacity=0.95)
            balls_grp.add(dot)
            ball_idx += 1
        chip = _safe_text(f"{k}:{c}", font_size=18, color=b_col, max_chars=14, weight=BOLD)
        chips_list.append(chip)

    if len(balls_grp) > 0:
        balls_grp.arrange_in_grid(rows=2, buff=0.10)
        balls_grp.move_to(bag_outline.get_center())
        if balls_grp.width > bag_outline.width * 0.85:
            balls_grp.scale_to_fit_width(bag_outline.width * 0.85)
    bag_grp = VGroup(bag_outline, balls_grp)

    count_strip = VGroup(*chips_list).arrange(RIGHT, buff=0.18)
    title_mob = _safe_text(title, font_size=18, color=roles["text"], max_chars=24, weight=BOLD)
    right_col = VGroup(title_mob, count_strip).arrange(DOWN, buff=0.10, aligned_edge=LEFT)

    removed_marker = VGroup()
    if removed:
        after_map = {k: max(0, int(v) - int(removed.get(k, 0))) for k, v in items}
        rem_txt = ", ".join(f"{k}:{v}" for k, v in after_map.items())
        rem_lbl = _safe_text(f"After: {rem_txt}", font_size=17, color=roles["highlight"], max_chars=36, weight=BOLD)
        removed_marker.add(rem_lbl)
        right_col.add(rem_lbl)
        right_col.arrange(DOWN, buff=0.08, aligned_edge=LEFT)

    container = VGroup(bag_grp, right_col).arrange(RIGHT, buff=0.30)
    out = BagStateGroup(bag_grp, right_col)
    out.bag = bag_outline
    out.balls = balls_grp
    out.count_chips = count_strip
    out.removed_marker = removed_marker
    out.labels = VGroup(title_mob, count_strip, removed_marker)
    _place_in_zone(out, zone, fill_w=0.95, fill_h=0.92)
    return out


def sample_space_grid(
    row_outcomes: list[str] | tuple[str, ...],
    col_outcomes: list[str] | tuple[str, ...] | None = None,
    highlight_cells: list[tuple[int, int]] | None = None,
    title: str = "Sample Space Grid",
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "stage",
) -> VGroup:
    """Grid for dice/coins/cards addition-law problems with highlighted favorable outcomes."""
    roles = cdc_role_colors(palette_id)
    r_outs = [_cap_str(x, 8) for x in (row_outcomes or ["1", "2", "3", "4", "5", "6"])][:6]
    c_outs = [_cap_str(x, 8) for x in (col_outcomes or r_outs)][:6]
    hl_set = {(int(r), int(c)) for r, c in (highlight_cells or [])}

    nrows, ncols = len(r_outs), len(c_outs)
    cell_w = min(0.78, 4.6 / max(1, ncols))
    cell_h = min(0.62, 3.6 / max(1, nrows))

    cells_grp = VGroup()
    hl_grp = VGroup()
    lbls_grp = VGroup()
    row_hdrs = VGroup()
    col_hdrs = VGroup()

    for c_idx, c_name in enumerate(c_outs):
        ch = _safe_text(c_name, font_size=16, color=roles["given"], max_chars=8, weight=BOLD)
        ch.move_to(np.array([(c_idx + 0.5) * cell_w, 0.35, 0.0]))
        col_hdrs.add(ch)

    for r_idx, r_name in enumerate(r_outs):
        rh = _safe_text(r_name, font_size=16, color=roles["asked"], max_chars=8, weight=BOLD)
        rh.move_to(np.array([-0.42, -(r_idx + 0.5) * cell_h, 0.0]))
        row_hdrs.add(rh)
        for c_idx, c_name in enumerate(c_outs):
            is_hl = (r_idx, c_idx) in hl_set
            rect = Rectangle(
                width=cell_w,
                height=cell_h,
                color=roles["answer"] if is_hl else roles["muted"],
                fill_color=roles["answer"] if is_hl else roles["card_fill"],
                fill_opacity=0.38 if is_hl else 0.35,
                stroke_width=2.2 if is_hl else 1.2,
            )
            rect.move_to(np.array([(c_idx + 0.5) * cell_w, -(r_idx + 0.5) * cell_h, 0.0]))
            txt = _safe_text(f"({r_name},{c_name})", font_size=12 if ncols >= 5 else 15, color=roles["text"], max_chars=12)
            txt.move_to(rect.get_center())
            cells_grp.add(rect)
            lbls_grp.add(txt)
            if is_hl:
                hl_grp.add(rect)

    title_mob = _safe_text(title, font_size=20, color=roles["text"], max_chars=36, weight=BOLD)
    grid_core = VGroup(col_hdrs, row_hdrs, cells_grp, lbls_grp)
    title_mob.next_to(grid_core, UP, buff=0.22)
    out = VGroup(title_mob, grid_core)
    out.cells = cells_grp
    out.highlighted = hl_grp
    out.row_headers = row_hdrs
    out.col_headers = col_hdrs
    out.labels = VGroup(title_mob, row_hdrs, col_hdrs, lbls_grp)
    _place_in_zone(out, zone, fill_w=0.95, fill_h=0.92)
    return out


def independence_comparison(
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "stage",
) -> VGroup:
    """Side-by-side Independent vs Dependent events summary cards."""
    roles = cdc_role_colors(palette_id)
    left_txt = _wrapped_text_group(
        ["Independent", "With replacement", "Pool unchanged", "P(A&B) = P(A) x P(B)"],
        font_size=18,
        color=roles["given"],
        max_chars=26,
        buff=0.10,
    )
    right_txt = _wrapped_text_group(
        ["Dependent", "Without replacement", "Total N drops by 1", "P(A&B) = P(A)xP(B|A)"],
        font_size=18,
        color=roles["asked"],
        max_chars=26,
        buff=0.10,
    )
    c_left = SurroundingRectangle(left_txt, color=roles["given"], fill_color=roles["card_fill"], fill_opacity=0.9, corner_radius=0.12, buff=0.20)
    c_right = SurroundingRectangle(right_txt, color=roles["asked"], fill_color=roles["card_fill"], fill_opacity=0.9, corner_radius=0.12, buff=0.20)
    left_card = VGroup(c_left, left_txt)
    right_card = VGroup(c_right, right_txt)
    both = VGroup(left_card, right_card).arrange(RIGHT, buff=0.28)
    both.left_card = left_card
    both.right_card = right_card
    both.labels = VGroup(left_txt, right_txt)
    _place_in_zone(both, zone, fill_w=0.96, fill_h=0.90)
    return both


def multiplication_rule_strip(
    factors: list[tuple[int, int]] | tuple[tuple[int, int], ...],
    path_label: str = "P(path)",
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "working",
) -> VGroup:
    """Path-product working using stacked_fraction: P(path) = (n1/d1) x (n2/d2) = num/den."""
    roles = cdc_role_colors(palette_id)
    pairs = [(int(n), max(1, int(d))) for n, d in (factors or [(3, 5), (2, 4)])]
    prod = _Fraction(1, 1)
    for n, d in pairs:
        prod *= _Fraction(n, d)
    lhs = _safe_text(f"{_cap_str(path_label, 14)} =", font_size=20, color=roles["given"], max_chars=18, weight=BOLD)
    items: list[Mobject] = [lhs]
    fracs_grp = VGroup()
    for idx, (n, d) in enumerate(pairs):
        if idx > 0:
            items.append(_safe_text("x", font_size=20, color=roles["text"], max_chars=4))
        sf = stacked_fraction(n, d, font_size=20, color=roles["text"], palette_id=palette_id)
        items.append(sf)
        fracs_grp.add(sf)
    items.append(_safe_text("=", font_size=20, color=roles["text"], max_chars=4))
    res_sf = stacked_fraction(prod.numerator, prod.denominator, font_size=22, color=roles["answer"], palette_id=palette_id)
    items.append(res_sf)
    row = VGroup(*items).arrange(RIGHT, buff=0.16)
    row.factors = fracs_grp
    row.result = res_sf
    row.labels = VGroup(lhs, fracs_grp, res_sf)
    _place_in_zone(row, zone, fill_w=0.95, fill_h=0.88)
    return row


# --- Unit 1: Sets ---

class VennDiagramGroup(VGroup):
    """2-set or 3-set Venn diagram with .shade(region) helper."""

    def shade(self, region: str = "intersection", color=None, opacity: float = 0.38):
        roles = cdc_role_colors(getattr(self, "_palette_id", None))
        col = color or roles["highlight"]
        key = str(region or "").strip().lower().replace(" ", "")
        cA = getattr(self, "circle_a", None)
        cB = getattr(self, "circle_b", None)
        cC = getattr(self, "circle_c", None)
        uBox = getattr(self, "universal_box", None)
        if cA is None or cB is None:
            return VGroup()
        try:
            if cC is not None and key in ("a&b&c", "anbnc", "all3", "abc", "a∩b∩c"):
                shp = Intersection(Intersection(cA, cB), cC, color=col, fill_opacity=opacity, stroke_width=0)
            elif cC is not None and key in ("union", "aubuc", "a∪b∪c"):
                shp = Union(Union(cA, cB), cC, color=col, fill_opacity=opacity, stroke_width=0)
            elif cC is not None and key in ("complement", "(aubuc)'", "outside", "neither") and uBox is not None:
                shp = Difference(uBox, Union(Union(cA, cB), cC), color=col, fill_opacity=opacity, stroke_width=0)
            elif key in ("a_only", "only_a", "a-b", "a\\b"):
                base_other = Union(cB, cC) if cC is not None else cB
                shp = Difference(cA, base_other, color=col, fill_opacity=opacity, stroke_width=0)
            elif key in ("b_only", "only_b", "b-a", "b\\a"):
                base_other = Union(cA, cC) if cC is not None else cA
                shp = Difference(cB, base_other, color=col, fill_opacity=opacity, stroke_width=0)
            elif cC is not None and key in ("c_only", "only_c"):
                shp = Difference(cC, Union(cA, cB), color=col, fill_opacity=opacity, stroke_width=0)
            elif key in ("intersection", "both", "a&b", "anb", "a∩b"):
                shp = Intersection(cA, cB, color=col, fill_opacity=opacity, stroke_width=0)
            elif key in ("union", "aub", "a∪b"):
                shp = Union(cA, cB, color=col, fill_opacity=opacity, stroke_width=0)
            elif key in ("complement", "(aub)'", "outside", "neither") and uBox is not None:
                shp = Difference(uBox, Union(cA, cB), color=col, fill_opacity=opacity, stroke_width=0)
            elif key == "a":
                shp = cA.copy().set_fill(col, opacity=opacity).set_stroke(width=0)
            elif key == "b":
                shp = cB.copy().set_fill(col, opacity=opacity).set_stroke(width=0)
            elif cC is not None and key == "c":
                shp = cC.copy().set_fill(col, opacity=opacity).set_stroke(width=0)
            else:
                shp = Union(cA, cB, color=col, fill_opacity=opacity, stroke_width=0)
        except Exception:
            shp = cA.copy().set_fill(col, opacity=opacity).set_stroke(width=0)
        self.shaded.add(shp)
        return shp


def venn_2set(
    nA: int = 20,
    nB: int = 15,
    n_both: int = 5,
    n_universal: int | None = None,
    labels: tuple[str, str] = ("A", "B"),
    shade_region: str | None = None,
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "stage",
) -> VennDiagramGroup:
    """2-set Venn diagram with computed region counts and .shade(region)."""
    roles = cdc_role_colors(palette_id)
    only_a = max(0, int(nA) - int(n_both))
    only_b = max(0, int(nB) - int(n_both))
    both_val = max(0, int(n_both))
    union_val = only_a + only_b + both_val
    u_val = int(n_universal) if n_universal is not None else union_val
    outside_val = max(0, u_val - union_val)

    rad = 1.48
    offset = 0.88
    cA = Circle(radius=rad, color=roles["given"], stroke_width=3.2).shift(LEFT * offset)
    cB = Circle(radius=rad, color=roles["asked"], stroke_width=3.2).shift(RIGHT * offset)
    uBox = RoundedRectangle(width=5.7, height=3.85, corner_radius=0.14, color=roles["text"], fill_color=roles["card_fill"], fill_opacity=0.35, stroke_width=2.2)

    lbl_u = _safe_text(f"U = {u_val}", font_size=18, color=roles["text"], max_chars=18, weight=BOLD).move_to(uBox.get_corner(UL) + RIGHT * 0.65 + DOWN * 0.30)
    lbl_a = _safe_text(str(labels[0]), font_size=22, color=roles["given"], max_chars=12, weight=BOLD).next_to(cA, UP, buff=0.08).shift(LEFT * 0.25)
    lbl_b = _safe_text(str(labels[1]), font_size=22, color=roles["asked"], max_chars=12, weight=BOLD).next_to(cB, UP, buff=0.08).shift(RIGHT * 0.25)

    t_only_a = _safe_text(str(only_a), font_size=24, color=roles["given"], max_chars=10, weight=BOLD).move_to(LEFT * (offset + 0.55))
    t_both = _safe_text(str(both_val), font_size=24, color=roles["highlight"], max_chars=10, weight=BOLD).move_to(ORIGIN)
    t_only_b = _safe_text(str(only_b), font_size=24, color=roles["asked"], max_chars=10, weight=BOLD).move_to(RIGHT * (offset + 0.55))
    t_out = _safe_text(str(outside_val), font_size=20, color=roles["muted"], max_chars=10, weight=BOLD).move_to(uBox.get_corner(DR) + LEFT * 0.45 + UP * 0.35)

    reg_grp = VGroup(t_only_a, t_both, t_only_b, t_out)
    shaded_grp = VGroup()
    vg = VennDiagramGroup(uBox, shaded_grp, cA, cB, lbl_u, lbl_a, lbl_b, reg_grp)
    vg.universal_box = uBox
    vg.circle_a = cA
    vg.circle_b = cB
    vg.region_labels = reg_grp
    vg.only_a = t_only_a
    vg.only_b = t_only_b
    vg.both = t_both
    vg.outside = t_out
    vg.shaded = shaded_grp
    vg.labels = VGroup(lbl_u, lbl_a, lbl_b, reg_grp)
    vg._palette_id = palette_id
    if shade_region:
        vg.shade(shade_region)
    _place_in_zone(vg, zone, fill_w=0.94, fill_h=0.90)
    return vg


def venn_3set(
    nA: int = 30,
    nB: int = 25,
    nC: int = 22,
    nAB: int = 10,
    nBC: int = 8,
    nAC: int = 7,
    nABC: int = 4,
    n_universal: int | None = None,
    labels: tuple[str, str, str] = ("A", "B", "C"),
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "stage",
) -> VennDiagramGroup:
    """3-set Venn diagram with all 8 disjoint region cardinalities placed inside U."""
    roles = cdc_role_colors(palette_id)
    abc = max(0, int(nABC))
    ab_only = max(0, int(nAB) - abc)
    bc_only = max(0, int(nBC) - abc)
    ac_only = max(0, int(nAC) - abc)
    a_only = max(0, int(nA) - (ab_only + ac_only + abc))
    b_only = max(0, int(nB) - (ab_only + bc_only + abc))
    c_only = max(0, int(nC) - (ac_only + bc_only + abc))
    union_val = a_only + b_only + c_only + ab_only + bc_only + ac_only + abc
    u_val = int(n_universal) if n_universal is not None else union_val
    outside_val = max(0, u_val - union_val)

    rad = 1.32
    center_a = np.array([-0.74, 0.56, 0.0])
    center_b = np.array([0.74, 0.56, 0.0])
    center_c = np.array([0.0, -0.68, 0.0])

    cA = Circle(radius=rad, color=roles["given"], stroke_width=3.0).move_to(center_a)
    cB = Circle(radius=rad, color=roles["asked"], stroke_width=3.0).move_to(center_b)
    cC = Circle(radius=rad, color=roles["accent"], stroke_width=3.0).move_to(center_c)
    uBox = RoundedRectangle(width=5.8, height=4.7, corner_radius=0.14, color=roles["text"], fill_color=roles["card_fill"], fill_opacity=0.35, stroke_width=2.2)

    lbl_u = _safe_text(f"U = {u_val}", font_size=18, color=roles["text"], max_chars=18, weight=BOLD).move_to(uBox.get_corner(UL) + RIGHT * 0.65 + DOWN * 0.30)
    lbl_a = _safe_text(str(labels[0]), font_size=20, color=roles["given"], max_chars=10, weight=BOLD).move_to(center_a + UP * 1.15 + LEFT * 0.95)
    lbl_b = _safe_text(str(labels[1]), font_size=20, color=roles["asked"], max_chars=10, weight=BOLD).move_to(center_b + UP * 1.15 + RIGHT * 0.95)
    lbl_c = _safe_text(str(labels[2]), font_size=20, color=roles["accent"], max_chars=10, weight=BOLD).move_to(center_c + DOWN * 1.52)

    pts_vals = [
        (center_a + np.array([-0.50, 0.35, 0.0]), str(a_only), roles["given"]),
        (center_b + np.array([0.50, 0.35, 0.0]), str(b_only), roles["asked"]),
        (center_c + np.array([0.0, -0.58, 0.0]), str(c_only), roles["accent"]),
        (np.array([0.0, 0.80, 0.0]), str(ab_only), roles["text"]),
        (np.array([-0.55, -0.18, 0.0]), str(ac_only), roles["text"]),
        (np.array([0.55, -0.18, 0.0]), str(bc_only), roles["text"]),
        (np.array([0.0, 0.16, 0.0]), str(abc), roles["highlight"]),
        (uBox.get_corner(DR) + np.array([-0.50, 0.35, 0.0]), str(outside_val), roles["muted"]),
    ]
    reg_grp = VGroup(*[_safe_text(val, font_size=19, color=col, max_chars=10, weight=BOLD).move_to(pt) for pt, val, col in pts_vals])
    shaded_grp = VGroup()
    vg = VennDiagramGroup(uBox, shaded_grp, cA, cB, cC, lbl_u, lbl_a, lbl_b, lbl_c, reg_grp)
    vg.universal_box = uBox
    vg.circle_a = cA
    vg.circle_b = cB
    vg.circle_c = cC
    vg.circles = VGroup(cA, cB, cC)
    vg.region_labels = reg_grp
    vg.shaded = shaded_grp
    vg.labels = VGroup(lbl_u, lbl_a, lbl_b, lbl_c, reg_grp)
    vg._palette_id = palette_id
    _place_in_zone(vg, zone, fill_w=0.94, fill_h=0.92)
    return vg


def set_inclusion_exclusion_steps(
    nA: int,
    nB: int,
    n_both: int,
    nC: int | None = None,
    nBC: int | None = None,
    nAC: int | None = None,
    nABC: int | None = None,
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "working",
) -> EquationStepsGroup:
    """Inclusion-exclusion working as equation_steps for 2-set or 3-set problems."""
    if nC is None:
        res = int(nA) + int(nB) - int(n_both)
        lines = [
            "n(AuB) = n(A) + n(B) - n(AnB)",
            f"n(AuB) = {int(nA)} + {int(nB)} - {int(n_both)}",
            f"n(AuB) = {res}",
        ]
    else:
        nbc = int(nBC or 0)
        nac = int(nAC or 0)
        nabc = int(nABC or 0)
        res = int(nA) + int(nB) + int(nC) - int(n_both) - nbc - nac + nabc
        lines = [
            "n(AuBuC) = n(A)+n(B)+n(C)-pairs+n(ABC)",
            f"n(AuBuC) = {int(nA)}+{int(nB)}+{int(nC)}-{int(n_both)}-{nbc}-{nac}+{nabc}",
            f"n(AuBuC) = {res}",
        ]
    return equation_steps(lines, palette_id=palette_id, zone=zone, font_size=20)


def set_notation_builder(
    roster_items: list | tuple,
    condition_text: str,
    set_name: str = "A",
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "working",
) -> VGroup:
    """Shows conversion from roster form to set-builder form."""
    roles = cdc_role_colors(palette_id)
    roster_str = _cap_str(f"{set_name} = {{{', '.join(str(x) for x in roster_items)}}}", 38)
    builder_str = _cap_str(f"{set_name} = {{x : {condition_text}}}", 38)
    r_mob = _safe_text(roster_str, font_size=21, color=roles["given"], max_chars=40, weight=BOLD)
    b_mob = _safe_text(builder_str, font_size=21, color=roles["answer"], max_chars=40, weight=BOLD)
    arr = _safe_arrow(ORIGIN, DOWN * 0.55, color=roles["highlight"], buff=0.05)
    grp = VGroup(r_mob, arr, b_mob).arrange(DOWN, buff=0.16)
    grp.roster = r_mob
    grp.arrow = arr
    grp.builder = b_mob
    grp.labels = VGroup(r_mob, b_mob)
    _place_in_zone(grp, zone, fill_w=0.94, fill_h=0.90)
    return grp


# --- Unit 4: Algebra ---

def _fmt_num(x: float) -> str:
    if abs(x - round(x)) < 1e-6:
        return str(int(round(x)))
    return f"{x:.2f}".rstrip("0").rstrip(".")


def quadratic_solver(
    a: float = 1,
    b: float = -5,
    c: float = 6,
    method: str = "formula",
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "working",
    show_parabola: bool = True,
) -> VGroup:
    """
    Solves a*x^2 + b*x + c = 0 by 'factorization', 'completing_square', or 'formula',
    plus optional parabola graph with real roots marked.
    """
    roles = cdc_role_colors(palette_id)
    a_v = float(a) if abs(float(a)) > 1e-6 else 1.0
    b_v = float(b)
    c_v = float(c)
    disc = b_v * b_v - 4.0 * a_v * c_v
    m_key = str(method or "formula").strip().lower()

    if disc >= 0:
        sq = float(np.sqrt(disc))
        r1 = (-b_v - sq) / (2.0 * a_v)
        r2 = (-b_v + sq) / (2.0 * a_v)
        roots_sorted = sorted([r1, r2])
    else:
        roots_sorted = []

    eq_hdr = _cap_str(f"{_fmt_num(a_v)}x^2 + ({_fmt_num(b_v)})x + ({_fmt_num(c_v)}) = 0", 38)
    if m_key.startswith("factor") and len(roots_sorted) == 2:
        r_lo, r_hi = roots_sorted
        lines = [
            eq_hdr,
            f"(x - ({_fmt_num(r_lo)}))(x - ({_fmt_num(r_hi)})) = 0",
            f"x = {_fmt_num(r_lo)}, {_fmt_num(r_hi)}",
        ]
    elif "complet" in m_key:
        h = b_v / (2.0 * a_v)
        rhs = (h * h) - (c_v / a_v)
        lines = [
            eq_hdr,
            f"(x + {_fmt_num(h)})^2 = {_fmt_num(rhs)}",
            (f"x = {_fmt_num(roots_sorted[0])}, {_fmt_num(roots_sorted[1])}" if roots_sorted else "No real roots (D < 0)"),
        ]
    else:
        lines = [
            "x = (-b +/- sqrt(b^2 - 4ac)) / 2a",
            f"D = ({_fmt_num(b_v)})^2 - 4({_fmt_num(a_v)})({_fmt_num(c_v)}) = {_fmt_num(disc)}",
            (f"x = {_fmt_num(roots_sorted[0])}, {_fmt_num(roots_sorted[1])}" if roots_sorted else "No real roots (D < 0)"),
        ]

    steps_grp = equation_steps(lines, palette_id=palette_id, zone=zone, font_size=19, line_buff=0.14)

    area_model = VGroup()
    if "complet" in m_key:
        h_abs = abs(b_v / (2.0 * a_v))
        sq_x2 = Square(side_length=1.1, color=roles["given"], fill_color=roles["given"], fill_opacity=0.28)
        t_x2 = _safe_text("x^2", font_size=16, color=roles["text"], max_chars=8).move_to(sq_x2)
        rect_r = Rectangle(width=0.55, height=1.1, color=roles["accent"], fill_color=roles["accent"], fill_opacity=0.28).next_to(sq_x2, RIGHT, buff=0.04)
        t_r = _safe_text(f"{_fmt_num(h_abs)}x", font_size=13, color=roles["text"], max_chars=8).move_to(rect_r)
        rect_b = Rectangle(width=1.1, height=0.55, color=roles["accent"], fill_color=roles["accent"], fill_opacity=0.28).next_to(sq_x2, DOWN, buff=0.04)
        t_b = _safe_text(f"{_fmt_num(h_abs)}x", font_size=13, color=roles["text"], max_chars=8).move_to(rect_b)
        corner_sq = Square(side_length=0.55, color=roles["highlight"], fill_color=roles["highlight"], fill_opacity=0.40).next_to(rect_b, RIGHT, buff=0.04)
        t_c = _safe_text(f"{_fmt_num(h_abs * h_abs)}", font_size=12, color=roles["text"], max_chars=8).move_to(corner_sq)
        area_model = VGroup(sq_x2, t_x2, rect_r, t_r, rect_b, t_b, corner_sq, t_c)

    parabola_grp = VGroup()
    roots_grp = VGroup()
    if show_parabola:
        vx = -b_v / (2.0 * a_v)
        x_lo = min([-3.0, vx - 3.0] + roots_sorted) - 0.5
        x_hi = max([3.0, vx + 3.0] + roots_sorted) + 0.5
        y_vals = [a_v * x * x + b_v * x + c_v for x in np.linspace(x_lo, x_hi, 12)]
        y_lo = min(-2.0, min(y_vals) - 0.5)
        y_hi = max(4.0, max(y_vals) + 0.5)
        y_step = max(1.0, round((y_hi - y_lo) / 4.0))
        x_step = max(1.0, round((x_hi - x_lo) / 5.0))
        ax = Axes(
            x_range=[x_lo, x_hi, x_step],
            y_range=[y_lo, y_hi, y_step],
            x_length=3.4,
            y_length=2.2,
            axis_config={"color": roles["muted"], "font_size": 14, "include_numbers": False},
            tips=False,
        )
        curve = ax.plot(lambda x: a_v * x * x + b_v * x + c_v, x_range=[x_lo, x_hi], color=roles["given"], stroke_width=2.8)
        parabola_grp.add(ax, curve)
        for idx, rx in enumerate(roots_sorted):
            if abs(roots_sorted[0] - roots_sorted[-1]) < 1e-4 and idx > 0:
                continue
            pt = ax.c2p(rx, 0.0)
            dot = Dot(pt, color=roles["answer"], radius=0.065)
            r_lbl = _safe_text(_fmt_num(rx), font_size=15, color=roles["answer"], max_chars=10, weight=BOLD).next_to(dot, DOWN, buff=0.08)
            roots_grp.add(dot, r_lbl)
        parabola_grp.add(roots_grp)

    parts = [steps_grp]
    if len(area_model) > 0:
        parts.append(area_model)
    if len(parabola_grp) > 0:
        parts.append(parabola_grp)
    bundle = VGroup(*parts)
    if len(parts) >= 2:
        bundle.arrange(RIGHT if not is_portrait() else UP, buff=0.25)

    out = VGroup(bundle)
    out.steps = steps_grp
    out.parabola = parabola_grp
    out.roots = roots_grp
    out.area_model = area_model
    out.labels = VGroup(steps_grp.labels, roots_grp)
    _place_in_zone(out, zone, fill_w=0.96, fill_h=0.94)
    return out


def sequence_strip(
    kind: str = "AP",
    a: float = 2,
    d_or_r: float = 3,
    n: int = 5,
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "stage",
) -> VGroup:
    """Draws arithmetic (AP) or geometric (GP) sequence terms with +d / x r step arrows."""
    roles = cdc_role_colors(palette_id)
    is_gp = str(kind or "AP").strip().upper().startswith("G")
    count = max(2, min(7, int(n)))
    terms_vals: list[float] = []
    cur = float(a)
    for _ in range(count):
        terms_vals.append(cur)
        cur = cur * float(d_or_r) if is_gp else cur + float(d_or_r)

    boxes = VGroup()
    term_lbls = VGroup()
    for idx, tv in enumerate(terms_vals):
        box = RoundedRectangle(width=0.92, height=0.66, corner_radius=0.10, color=roles["given"], fill_color=roles["card_fill"], fill_opacity=0.92, stroke_width=2.2)
        t_m = _safe_text(_fmt_num(tv), font_size=21, color=roles["text"], max_chars=10, weight=BOLD)
        idx_m = _safe_text(f"t{idx + 1}", font_size=13, color=roles["muted"], max_chars=6)
        boxes.add(VGroup(box, t_m, idx_m))
        term_lbls.add(t_m, idx_m)

    boxes.arrange(RIGHT, buff=0.45)
    for grp in boxes:
        box, t_m, idx_m = grp[0], grp[1], grp[2]
        t_m.move_to(box.get_center())
        idx_m.next_to(box, UP, buff=0.06)

    arrows_grp = VGroup()
    diff_lbls = VGroup()
    op_str = f"x {_fmt_num(float(d_or_r))}" if is_gp else f"{'+' if float(d_or_r) >= 0 else ''}{_fmt_num(float(d_or_r))}"
    for i in range(count - 1):
        b1 = boxes[i][0]
        b2 = boxes[i + 1][0]
        p_start = b1.get_bottom() + RIGHT * 0.08 + DOWN * 0.05
        p_end = b2.get_bottom() + LEFT * 0.08 + DOWN * 0.05
        arc = CurvedArrow(p_start, p_end, angle=0.55, color=roles["highlight"], stroke_width=2.2, tip_length=0.14)
        d_lbl = _safe_text(op_str, font_size=15, color=roles["highlight"], max_chars=10, weight=BOLD).next_to(arc, DOWN, buff=0.06)
        arrows_grp.add(arc)
        diff_lbls.add(d_lbl)

    strip = VGroup(boxes, arrows_grp, diff_lbls)
    strip.boxes = boxes
    strip.terms = term_lbls
    strip.arrows = arrows_grp
    strip.diff_labels = diff_lbls
    strip.labels = VGroup(term_lbls, diff_lbls)
    _place_in_zone(strip, zone, fill_w=0.95, fill_h=0.88)
    return strip


def series_sum_visual(
    kind: str = "AP",
    a: float = 2,
    d_or_r: float = 3,
    n: int = 5,
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "stage",
) -> VGroup:
    """Visualizes AP pairing trick (forward + reverse = constant) or GP term-by-term build."""
    roles = cdc_role_colors(palette_id)
    is_gp = str(kind or "AP").strip().upper().startswith("G")
    count = max(2, min(6, int(n)))
    vals = [float(a) * (float(d_or_r) ** i) if is_gp else float(a) + i * float(d_or_r) for i in range(count)]
    total = sum(vals)

    if not is_gp:
        fwd = VGroup(*[_safe_text(_fmt_num(v), font_size=20, color=roles["given"], max_chars=8, weight=BOLD) for v in vals]).arrange(RIGHT, buff=0.35)
        rev = VGroup(*[_safe_text(_fmt_num(v), font_size=20, color=roles["asked"], max_chars=8, weight=BOLD) for v in reversed(vals)]).arrange(RIGHT, buff=0.35)
        rev.next_to(fwd, DOWN, buff=0.22)
        pair_sum = _fmt_num(vals[0] + vals[-1])
        pairs = VGroup(*[
            _safe_text(pair_sum, font_size=18, color=roles["answer"], max_chars=8, weight=BOLD).next_to(rev[i], DOWN, buff=0.22)
            for i in range(count)
        ])
        formula = _safe_text(f"2Sn = {count}x{pair_sum} => Sn = {_fmt_num(total)}", font_size=20, color=roles["answer"], max_chars=38, weight=BOLD).next_to(pairs, DOWN, buff=0.24)
        grp = VGroup(fwd, rev, pairs, formula)
        grp.forward_row = fwd
        grp.reverse_row = rev
        grp.pair_sums = pairs
        grp.labels = VGroup(fwd, rev, pairs, formula)
    else:
        max_v = max(1e-3, max(abs(v) for v in vals))
        bars = VGroup()
        lbls = VGroup()
        for idx, v in enumerate(vals):
            h = max(0.28, 2.1 * (abs(v) / max_v))
            bar = Rectangle(width=0.58, height=h, color=roles["given"], fill_color=roles["given"], fill_opacity=0.45, stroke_width=2.2)
            lbl = _safe_text(_fmt_num(v), font_size=16, color=roles["text"], max_chars=10, weight=BOLD)
            bars.add(bar)
            lbls.add(lbl)
        bars.arrange(RIGHT, buff=0.24, aligned_edge=DOWN)
        for bar, lbl in zip(bars, lbls):
            lbl.next_to(bar, UP, buff=0.06)
        formula = _safe_text(f"Sn = a(r^n - 1)/(r - 1) = {_fmt_num(total)}", font_size=19, color=roles["answer"], max_chars=38, weight=BOLD).next_to(bars, DOWN, buff=0.24)
        grp = VGroup(bars, lbls, formula)
        grp.bars = bars
        grp.labels = VGroup(lbls, formula)

    _place_in_zone(grp, zone, fill_w=0.95, fill_h=0.90)
    return grp


def means_between(
    a: float = 4,
    b: float = 20,
    n: int = 3,
    kind: str = "AM",
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "stage",
) -> VGroup:
    """Inserts n arithmetic or geometric means between a and b cleanly."""
    roles = cdc_role_colors(palette_id)
    k = max(1, min(5, int(n)))
    is_gm = str(kind or "AM").strip().upper().startswith("G")
    if is_gm:
        a_pos = float(a) if float(a) != 0 else 1.0
        ratio = (float(b) / a_pos)
        r = abs(ratio) ** (1.0 / (k + 1)) * (1.0 if ratio >= 0 else -1.0)
        seq = [a_pos * (r ** i) for i in range(k + 2)]
        subtitle = f"r = (b/a)^(1/{k + 1}) = {_fmt_num(r)}"
    else:
        d = (float(b) - float(a)) / (k + 1)
        seq = [float(a) + i * d for i in range(k + 2)]
        subtitle = f"d = (b-a)/({k + 1}) = {_fmt_num(d)}"

    chips = VGroup()
    lbls = VGroup()
    for i, val in enumerate(seq):
        is_end = (i == 0 or i == len(seq) - 1)
        col = roles["given"] if is_end else roles["answer"]
        txt = _safe_text(_fmt_num(val), font_size=20, color=col, max_chars=10, weight=BOLD)
        box = RoundedRectangle(width=max(0.75, txt.width + 0.24), height=0.58, corner_radius=0.10, color=col, fill_color=roles["card_fill"], fill_opacity=0.9, stroke_width=2.2)
        txt.move_to(box.get_center())
        chips.add(VGroup(box, txt))
        lbls.add(txt)
    chips.arrange(RIGHT, buff=0.18)
    sub_mob = _safe_text(subtitle, font_size=18, color=roles["highlight"], max_chars=38, weight=BOLD).next_to(chips, DOWN, buff=0.22)
    grp = VGroup(chips, sub_mob)
    grp.chips = chips
    grp.labels = VGroup(lbls, sub_mob)
    _place_in_zone(grp, zone, fill_w=0.95, fill_h=0.88)
    return grp


def fraction_simplifier(
    terms: list[tuple[str, str]] | list[str],
    lcm_expr: str = "LCM",
    final_expr: str = "Simplified",
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "working",
) -> EquationStepsGroup:
    """Shows up to 3 algebraic fractions combined by LCM and simplified cleanly."""
    clean_terms = list(terms or [("1", "x-1"), ("1", "x+1")])[:3]
    joined_parts = [f"({n})/({d})" if isinstance(t, (list, tuple)) and len(t) >= 2 else str(t) for t in clean_terms for n, d in ([t[:2]] if isinstance(t, (list, tuple)) and len(t) >= 2 else [("", "")])]
    expr_line = " + ".join(joined_parts) if joined_parts else str(clean_terms[0])
    lines = [
        _cap_str(expr_line, 40),
        _cap_str(f"LCM = {lcm_expr}", 40),
        _cap_str(f"Result = {final_expr}", 40),
    ]
    return equation_steps(lines, palette_id=palette_id, zone=zone, font_size=20)


def exponential_equation(
    base: int | float | str = 2,
    lhs_exp: str = "x + 1",
    rhs_value: str | int = 16,
    rhs_exp: str = "4",
    var: str = "x",
    solution: str | None = None,
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "working",
) -> EquationStepsGroup:
    """Shows rewriting both sides to the same base and equating exponents."""
    b_str = str(base)
    sol = solution if solution is not None else f"{var} solved"
    lines = [
        f"{b_str}^({lhs_exp}) = {rhs_value}",
        f"{b_str}^({lhs_exp}) = {b_str}^({rhs_exp})",
        f"{lhs_exp} = {rhs_exp}",
        f"{sol}",
    ]
    return equation_steps(lines, palette_id=palette_id, zone=zone, font_size=21)


# --- Unit 3: Mensuration ---

def solid(
    kind: str = "cone",
    dims: dict | None = None,
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "stage",
    highlight_slant_triangle: bool = True,
) -> VGroup:
    """
    Portrait-safe geometric solid schematic for:
    'cone', 'cylinder', 'sphere', 'hemisphere', 'pyramid' (square base), 'circular_pyramid', 'prism'.
    Includes labelled height (h), radius (r), slant height (l), and optional internal right triangle.
    """
    roles = cdc_role_colors(palette_id)
    k = str(kind or "cone").strip().lower()
    d = dict(dims or {})
    r_val = float(d.get("r", d.get("radius", 3)))
    h_val = float(d.get("h", d.get("height", 4)))
    a_val = float(d.get("a", d.get("side", 6)))
    l_val = float(d.get("l", np.sqrt(r_val * r_val + h_val * h_val)))

    body = VGroup()
    base_grp = VGroup()
    dims_grp = VGroup()
    tri_grp = VGroup()
    lbls_grp = VGroup()

    if "cyl" in k:
        w, h = 2.5, 2.8
        top_el = Ellipse(width=w, height=0.68, color=roles["given"], stroke_width=2.8).shift(UP * (h * 0.5))
        bot_front = Arc(radius=w * 0.5, start_angle=PI, angle=PI, color=roles["given"], stroke_width=2.8).stretch(0.68 / w, 1).shift(DOWN * (h * 0.5))
        bot_back = DashedVMobject(Arc(radius=w * 0.5, start_angle=0, angle=PI, color=roles["muted"], stroke_width=2.0).stretch(0.68 / w, 1).shift(DOWN * (h * 0.5)), num_dashes=10)
        left_e = _safe_line(LEFT * (w * 0.5) + UP * (h * 0.5), LEFT * (w * 0.5) + DOWN * (h * 0.5), color=roles["given"], stroke_width=2.8)
        right_e = _safe_line(RIGHT * (w * 0.5) + UP * (h * 0.5), RIGHT * (w * 0.5) + DOWN * (h * 0.5), color=roles["given"], stroke_width=2.8)
        body.add(top_el, left_e, right_e)
        base_grp.add(bot_front, bot_back)
        r_line = _safe_dashed_line(UP * (h * 0.5), UP * (h * 0.5) + RIGHT * (w * 0.5), color=roles["asked"], stroke_width=2.4)
        h_line = _safe_dashed_line(RIGHT * (w * 0.5 + 0.35) + DOWN * (h * 0.5), RIGHT * (w * 0.5 + 0.35) + UP * (h * 0.5), color=roles["highlight"], stroke_width=2.4)
        lr = _safe_text(f"r={_fmt_num(r_val)}", font_size=18, color=roles["asked"], max_chars=14, weight=BOLD).next_to(r_line, UP, buff=0.06)
        lh = _safe_text(f"h={_fmt_num(h_val)}", font_size=18, color=roles["highlight"], max_chars=14, weight=BOLD).next_to(h_line, RIGHT, buff=0.08)
        dims_grp.add(r_line, h_line)
        lbls_grp.add(lr, lh)

    elif "hemi" in k:
        rad = 1.55
        dome = Arc(radius=rad, start_angle=0, angle=PI, color=roles["given"], fill_color=roles["given"], fill_opacity=0.14, stroke_width=3.0)
        rim_front = Arc(radius=rad, start_angle=PI, angle=PI, color=roles["given"], stroke_width=2.8).stretch(0.32, 1)
        rim_back = DashedVMobject(Arc(radius=rad, start_angle=0, angle=PI, color=roles["muted"], stroke_width=2.0).stretch(0.32, 1), num_dashes=10)
        body.add(dome)
        base_grp.add(rim_front, rim_back)
        r_line = _safe_dashed_line(ORIGIN, RIGHT * rad, color=roles["asked"], stroke_width=2.5)
        lr = _safe_text(f"r={_fmt_num(r_val)}", font_size=19, color=roles["asked"], max_chars=14, weight=BOLD).next_to(r_line, UP, buff=0.08)
        dims_grp.add(r_line)
        lbls_grp.add(lr)

    elif "sphere" in k:
        rad = 1.55
        circ = Circle(radius=rad, color=roles["given"], fill_color=roles["given"], fill_opacity=0.16, stroke_width=3.0)
        eq_front = Arc(radius=rad, start_angle=PI, angle=PI, color=roles["muted"], stroke_width=2.0).stretch(0.32, 1)
        eq_back = DashedVMobject(Arc(radius=rad, start_angle=0, angle=PI, color=roles["muted"], stroke_width=1.8).stretch(0.32, 1), num_dashes=10)
        body.add(circ)
        base_grp.add(eq_front, eq_back)
        r_line = _safe_dashed_line(ORIGIN, RIGHT * rad, color=roles["asked"], stroke_width=2.5)
        lr = _safe_text(f"r={_fmt_num(r_val)}", font_size=19, color=roles["asked"], max_chars=14, weight=BOLD).next_to(r_line, UP, buff=0.08)
        dims_grp.add(r_line)
        lbls_grp.add(lr)

    elif "pyr" in k:
        apex = np.array([0.0, 1.55, 0.0])
        bl = np.array([-1.45, -1.05, 0.0])
        br = np.array([1.05, -1.05, 0.0])
        tr_b = np.array([1.65, -0.45, 0.0])
        tl_b = np.array([-0.85, -0.45, 0.0])
        base_center = (bl + br + tr_b + tl_b) * 0.25
        mid_right = (br + tr_b) * 0.5
        base_front = VGroup(_safe_line(bl, br, color=roles["given"], stroke_width=2.8), _safe_line(br, tr_b, color=roles["given"], stroke_width=2.8))
        base_back = VGroup(_safe_dashed_line(bl, tl_b, color=roles["muted"], stroke_width=2.0), _safe_dashed_line(tl_b, tr_b, color=roles["muted"], stroke_width=2.0))
        edges_front = VGroup(_safe_line(apex, bl, color=roles["given"], stroke_width=2.8), _safe_line(apex, br, color=roles["given"], stroke_width=2.8), _safe_line(apex, tr_b, color=roles["given"], stroke_width=2.8))
        edge_back = _safe_dashed_line(apex, tl_b, color=roles["muted"], stroke_width=2.0)
        body.add(edges_front, edge_back)
        base_grp.add(base_front, base_back)

        h_line = _safe_dashed_line(apex, base_center, color=roles["highlight"], stroke_width=2.5)
        half_line = _safe_dashed_line(base_center, mid_right, color=roles["asked"], stroke_width=2.5)
        slant_line = _safe_line(apex, mid_right, color=roles["answer"], stroke_width=2.8)
        if highlight_slant_triangle:
            tri_poly = Polygon(apex, base_center, mid_right, color=roles["highlight"], fill_color=roles["highlight"], fill_opacity=0.18, stroke_width=0)
            tri_grp.add(tri_poly, h_line, half_line, slant_line)
        else:
            dims_grp.add(h_line, half_line, slant_line)

        l_h = _safe_text(f"h={_fmt_num(h_val)}", font_size=17, color=roles["highlight"], max_chars=12, weight=BOLD).next_to(h_line, LEFT, buff=0.06)
        l_a = _safe_text(f"a={_fmt_num(a_val)}", font_size=17, color=roles["given"], max_chars=12, weight=BOLD).next_to(base_front[0], DOWN, buff=0.10)
        l_l = _safe_text(f"l={_fmt_num(l_val)}", font_size=17, color=roles["answer"], max_chars=12, weight=BOLD).next_to(slant_line, RIGHT, buff=0.06)
        lbls_grp.add(l_h, l_a, l_l)

    elif "prism" in k:
        w, h = 2.2, 2.4
        dx, dy = 0.65, 0.55
        f_rect = Rectangle(width=w, height=h, color=roles["given"], stroke_width=2.8)
        b_rect = DashedVMobject(Rectangle(width=w, height=h, color=roles["muted"], stroke_width=2.0).shift(RIGHT * dx + UP * dy), num_dashes=24)
        links = VGroup(
            _safe_line(f_rect.get_corner(UL), f_rect.get_corner(UL) + RIGHT * dx + UP * dy, color=roles["given"], stroke_width=2.5),
            _safe_line(f_rect.get_corner(UR), f_rect.get_corner(UR) + RIGHT * dx + UP * dy, color=roles["given"], stroke_width=2.5),
            _safe_line(f_rect.get_corner(DR), f_rect.get_corner(DR) + RIGHT * dx + UP * dy, color=roles["given"], stroke_width=2.5),
            _safe_dashed_line(f_rect.get_corner(DL), f_rect.get_corner(DL) + RIGHT * dx + UP * dy, color=roles["muted"], stroke_width=2.0),
        )
        body.add(f_rect, b_rect, links)
        lh = _safe_text(f"h={_fmt_num(h_val)}", font_size=18, color=roles["highlight"], max_chars=12, weight=BOLD).next_to(f_rect, LEFT, buff=0.10)
        la = _safe_text(f"a={_fmt_num(a_val)}", font_size=18, color=roles["asked"], max_chars=12, weight=BOLD).next_to(f_rect, DOWN, buff=0.10)
        lbls_grp.add(lh, la)

    else:
        # Cone (default)
        rad = 1.45
        h_vis = 2.75
        apex = np.array([0.0, h_vis * 0.55, 0.0])
        base_c = np.array([0.0, -h_vis * 0.45, 0.0])
        base_r = base_c + RIGHT * rad
        base_l = base_c + LEFT * rad
        rim_front = Arc(radius=rad, start_angle=PI, angle=PI, color=roles["given"], stroke_width=2.8).stretch(0.32, 1).move_to(base_c + DOWN * 0.14)
        rim_back = DashedVMobject(Arc(radius=rad, start_angle=0, angle=PI, color=roles["muted"], stroke_width=2.0).stretch(0.32, 1).move_to(base_c + UP * 0.14), num_dashes=10)
        e_left = _safe_line(apex, base_l, color=roles["given"], stroke_width=2.8)
        e_right = _safe_line(apex, base_r, color=roles["answer"], stroke_width=3.0)
        body.add(e_left, e_right)
        base_grp.add(rim_front, rim_back)

        h_line = _safe_dashed_line(apex, base_c, color=roles["highlight"], stroke_width=2.5)
        r_line = _safe_dashed_line(base_c, base_r, color=roles["asked"], stroke_width=2.5)
        if highlight_slant_triangle:
            tri_poly = Polygon(apex, base_c, base_r, color=roles["highlight"], fill_color=roles["highlight"], fill_opacity=0.16, stroke_width=0)
            ra_mark = right_angle_marker(base_c, apex, base_r, size=0.22, color=roles["highlight"])
            tri_grp.add(tri_poly, h_line, r_line, ra_mark)
        else:
            dims_grp.add(h_line, r_line)

        l_h = _safe_text(f"h={_fmt_num(h_val)}", font_size=17, color=roles["highlight"], max_chars=12, weight=BOLD).next_to(h_line, LEFT, buff=0.08)
        l_r = _safe_text(f"r={_fmt_num(r_val)}", font_size=17, color=roles["asked"], max_chars=12, weight=BOLD).next_to(r_line, DOWN, buff=0.14)
        l_l = _safe_text(f"l={_fmt_num(l_val)}", font_size=17, color=roles["answer"], max_chars=12, weight=BOLD).next_to(e_right, RIGHT, buff=0.06)
        lbls_grp.add(l_h, l_r, l_l)

    out = VGroup(body, base_grp, tri_grp, dims_grp, lbls_grp)
    out.body = body
    out.base = base_grp
    out.slant_triangle = tri_grp
    out.dimensions = dims_grp
    out.labels = lbls_grp
    _place_in_zone(out, zone, fill_w=0.90, fill_h=0.90)
    return out


def solid_3d(kind: str = "cone", dims: dict | None = None, palette_id: str | None = None) -> Mobject:
    """3D solid factory delegating safely to Manim CE v0.22 guarded 3D primitives."""
    roles = cdc_role_colors(palette_id)
    k = str(kind or "cone").strip().lower()
    d = dict(dims or {})
    r = safe_distance(float(d.get("r", d.get("radius", 1.2))))
    h = safe_distance(float(d.get("h", d.get("height", 2.2))))
    a = safe_distance(float(d.get("a", d.get("side", 1.8))))
    if "cyl" in k:
        return Cylinder(radius=r, height=h, color=roles["given"], fill_opacity=0.65)
    if "sphere" in k or "hemi" in k:
        return Sphere(radius=r, color=roles["given"], fill_opacity=0.65)
    if "prism" in k or "cube" in k:
        return Prism(dimensions=[a, a, h], color=roles["given"], fill_opacity=0.65)
    return Cone(base_radius=r, height=h, color=roles["given"], fill_opacity=0.65)


def combined_solid(
    parts: list[tuple[str, dict]] | tuple[tuple[str, dict], ...],
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "stage",
) -> VGroup:
    """
    Combines up to two solids (e.g. cone on cylinder, cone on hemisphere)
    and marks the shared touching circular/square face as excluded from TSA.
    """
    roles = cdc_role_colors(palette_id)
    spec = list(parts or [("cone", {"r": 3, "h": 4}), ("hemisphere", {"r": 3})])[:2]
    if len(spec) == 1:
        spec.append(("cylinder", {"r": 3, "h": 5}))

    top_kind, top_dims = spec[0]
    bot_kind, bot_dims = spec[1]
    p_top = solid(top_kind, top_dims, palette_id=palette_id, zone=None, highlight_slant_triangle=False)
    p_bot = solid(bot_kind, bot_dims, palette_id=palette_id, zone=None, highlight_slant_triangle=False)

    # Align horizontally and stack p_top cleanly onto p_bot's upper rim
    if "hemi" in bot_kind.lower():
        VGroup(p_bot.body, p_bot.base, p_bot.dimensions).rotate(PI)
        p_bot.labels.next_to(p_bot.body, DOWN, buff=0.14)
    p_top.next_to(p_bot.body, UP, buff=-0.28)
    shared_w = max(1.4, min(p_top.body.width, p_bot.body.width) * 0.92)
    shared_face = DashedVMobject(Ellipse(width=shared_w, height=0.44, color=roles["alert"], stroke_width=2.8), num_dashes=14)
    shared_face.move_to(p_bot.body.get_top() + DOWN * 0.14)
    face_note = _safe_text("Hidden face (not counted)", font_size=16, color=roles["alert"], max_chars=32, weight=BOLD).next_to(shared_face, RIGHT, buff=0.22)

    grp = VGroup(p_bot, p_top, shared_face, face_note)
    grp.part1 = p_top
    grp.part2 = p_bot
    grp.shared_face = shared_face
    grp.dimensions = VGroup(p_top.dimensions, p_bot.dimensions)
    grp.labels = VGroup(p_top.labels, p_bot.labels, face_note)
    _place_in_zone(grp, zone, fill_w=0.94, fill_h=0.92)
    return grp


def solid_net(
    kind: str = "cylinder",
    dims: dict | None = None,
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "stage",
) -> VGroup:
    """2D unfolded net diagram showing where CSA and flat base areas come from."""
    roles = cdc_role_colors(palette_id)
    k = str(kind or "cylinder").strip().lower()
    d = dict(dims or {})
    r = float(d.get("r", 3))
    h = float(d.get("h", 5))
    l = float(d.get("l", np.sqrt(r * r + h * h)))

    parts = VGroup()
    lbls = VGroup()
    if "cyl" in k:
        rect = Rectangle(width=3.6, height=1.7, color=roles["given"], fill_color=roles["given"], fill_opacity=0.24, stroke_width=2.6)
        c_top = Circle(radius=0.58, color=roles["accent"], fill_color=roles["accent"], fill_opacity=0.26, stroke_width=2.4).next_to(rect, UP, buff=0.12)
        c_bot = Circle(radius=0.58, color=roles["accent"], fill_color=roles["accent"], fill_opacity=0.26, stroke_width=2.4).next_to(rect, DOWN, buff=0.12)
        l_rect = _safe_text(f"2pi*r*h (r={_fmt_num(r)},h={_fmt_num(h)})", font_size=16, color=roles["text"], max_chars=28).move_to(rect)
        l_top = _safe_text("pi*r^2", font_size=15, color=roles["text"], max_chars=10).move_to(c_top)
        l_bot = _safe_text("pi*r^2", font_size=15, color=roles["text"], max_chars=10).move_to(c_bot)
        parts.add(rect, c_top, c_bot)
        lbls.add(l_rect, l_top, l_bot)
    elif "pyr" in k:
        sq = Square(side_length=1.25, color=roles["accent"], fill_color=roles["accent"], fill_opacity=0.26, stroke_width=2.4)
        l_sq = _safe_text("Base a^2", font_size=14, color=roles["text"], max_chars=12).move_to(sq)
        parts.add(sq)
        lbls.add(l_sq)
        for dv in (UP, DOWN, LEFT, RIGHT):
            c = sq.get_center()
            if np.allclose(dv, UP):
                tri = Polygon(sq.get_corner(UL), sq.get_corner(UR), c + UP * 1.65, color=roles["given"], fill_color=roles["given"], fill_opacity=0.24)
            elif np.allclose(dv, DOWN):
                tri = Polygon(sq.get_corner(DL), sq.get_corner(DR), c + DOWN * 1.65, color=roles["given"], fill_color=roles["given"], fill_opacity=0.24)
            elif np.allclose(dv, LEFT):
                tri = Polygon(sq.get_corner(UL), sq.get_corner(DL), c + LEFT * 1.65, color=roles["given"], fill_color=roles["given"], fill_opacity=0.24)
            else:
                tri = Polygon(sq.get_corner(UR), sq.get_corner(DR), c + RIGHT * 1.65, color=roles["given"], fill_color=roles["given"], fill_opacity=0.24)
            parts.add(tri)
        l_tri = _safe_text(f"4 x (1/2 a l), l={_fmt_num(l)}", font_size=16, color=roles["highlight"], max_chars=28).next_to(parts, DOWN, buff=0.16)
        lbls.add(l_tri)
    else:
        sector = Sector(radius=2.1, start_angle=-0.45 * PI, angle=0.9 * PI, color=roles["given"], fill_color=roles["given"], fill_opacity=0.26, stroke_width=2.6)
        base_c = Circle(radius=0.68, color=roles["accent"], fill_color=roles["accent"], fill_opacity=0.26, stroke_width=2.4).next_to(sector, DOWN, buff=0.14)
        l_sec = _safe_text(f"CSA = pi*r*l (l={_fmt_num(l)})", font_size=17, color=roles["text"], max_chars=26).move_to(sector.get_center() + DOWN * 0.2)
        l_base = _safe_text("pi*r^2", font_size=16, color=roles["text"], max_chars=12).move_to(base_c)
        parts.add(sector, base_c)
        lbls.add(l_sec, l_base)

    net = VGroup(parts, lbls)
    net.faces = parts
    net.labels = lbls
    _place_in_zone(net, zone, fill_w=0.92, fill_h=0.90)
    return net


def cost_estimation_table(
    area_val: float,
    rate_val: float,
    unit_label: str = "cm^2",
    currency: str = "Rs.",
    item: str = "Cost Estimate",
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "working",
) -> EquationStepsGroup:
    """Cost calculation helper (Area x Rate = Total Cost)."""
    total = float(area_val) * float(rate_val)
    lines = [
        _cap_str(f"{item}: Area = {_fmt_num(float(area_val))} {unit_label}", 40),
        _cap_str(f"Rate = {currency} {_fmt_num(float(rate_val))} / {unit_label}", 40),
        _cap_str(f"Cost = {_fmt_num(float(area_val))} x {_fmt_num(float(rate_val))}", 40),
        _cap_str(f"Cost = {currency} {_fmt_num(total)}", 40),
    ]
    return equation_steps(lines, palette_id=palette_id, zone=zone, font_size=20)


# --- Unit 7: Trigonometry (Height & Distance) ---

def height_distance_scene(
    angle_deg: float = 45.0,
    distance: float = 20.0,
    kind: str = "elevation",
    observer_h: float = 0.0,
    target_label: str = "Tower",
    angle_tracker: ValueTracker | None = None,
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "stage",
) -> VGroup:
    """
    Height & distance diagram supporting elevation/depression and optional ValueTracker animation.
    Automatically clamps distance via safe_distance() and angles via safe_angle().
    """
    roles = cdc_role_colors(palette_id)
    is_dep = "dep" in str(kind or "elevation").strip().lower()
    d_safe = safe_distance(float(distance))
    z = _resolve_zone(zone, "stage")

    base_len = min(4.2, z.width * 0.68)
    max_h = min(3.2, z.height * 0.62)
    origin_pt = z.center + LEFT * (base_len * 0.45) + DOWN * (max_h * 0.36)
    obs_y_off = min(0.75, float(observer_h) * 0.15) if float(observer_h) > 0 else 0.0

    def _build_diagram():
        deg = safe_angle(float(angle_tracker.get_value()) if angle_tracker is not None else float(angle_deg))
        rad = deg * DEGREES
        vis_h = min(max_h, max(0.45, base_len * float(np.tan(rad))))
        if is_dep:
            obs_pt = origin_pt + UP * vis_h
            top_pt = obs_pt
            foot_pt = origin_pt
            target_pt = origin_pt + RIGHT * base_len
            horiz_pt = obs_pt + RIGHT * base_len
            ground = _safe_line(foot_pt + LEFT * 0.3, target_pt + RIGHT * 0.3, color=roles["muted"], stroke_width=2.6)
            cliff = _safe_line(foot_pt, top_pt, color=roles["given"], stroke_width=3.8)
            sight = _safe_dashed_line(obs_pt, target_pt, color=roles["highlight"], stroke_width=2.8)
            horiz = _safe_dashed_line(obs_pt, horiz_pt, color=roles["construction"], stroke_width=2.2)
            ang = angle_arc_with_label(obs_pt, horiz_pt, target_pt, radius=0.55, label_text=f"{_fmt_num(deg)} deg", color=roles["highlight"], text_color=roles["highlight"], font_size=16, label_offset=0.45)
            ra = right_angle_marker(foot_pt, top_pt, target_pt, size=0.22, color=roles["muted"])
            calc_h = d_safe * float(np.tan(rad))
            l_d = _safe_text(f"d={_fmt_num(d_safe)}m", font_size=17, color=roles["given"], max_chars=14, weight=BOLD).next_to(ground, DOWN, buff=0.10)
            l_h = _safe_text(f"h={_fmt_num(calc_h)}m", font_size=17, color=roles["asked"], max_chars=14, weight=BOLD).next_to(cliff, LEFT, buff=0.10)
            l_obj = _safe_text(_cap_str(target_label, 16), font_size=16, color=roles["text"], max_chars=16).next_to(top_pt, UP, buff=0.10)
            return VGroup(ground, cliff, horiz, sight, ang, ra, l_d, l_h, l_obj)

        foot_pt = origin_pt + RIGHT * base_len
        eye_pt = origin_pt + UP * obs_y_off
        top_pt = foot_pt + UP * (vis_h + obs_y_off)
        ground = _safe_line(origin_pt + LEFT * 0.3, foot_pt + RIGHT * 0.3, color=roles["muted"], stroke_width=2.6)
        tower = _safe_line(foot_pt, top_pt, color=roles["asked"], stroke_width=4.0)
        sight = _safe_dashed_line(eye_pt, top_pt, color=roles["highlight"], stroke_width=2.8)
        horiz = _safe_dashed_line(eye_pt, foot_pt + UP * obs_y_off, color=roles["construction"], stroke_width=2.2)
        obs_dot = Dot(eye_pt, radius=0.07, color=roles["given"])
        ang = angle_arc_with_label(eye_pt, foot_pt + UP * obs_y_off, top_pt, radius=0.55, label_text=f"{_fmt_num(deg)} deg", color=roles["highlight"], text_color=roles["highlight"], font_size=16, label_offset=0.48)
        ra = right_angle_marker(foot_pt + UP * obs_y_off, eye_pt, top_pt, size=0.22, color=roles["muted"])
        calc_h = d_safe * float(np.tan(rad)) + float(observer_h)
        l_d = _safe_text(f"d={_fmt_num(d_safe)}m", font_size=17, color=roles["given"], max_chars=14, weight=BOLD).next_to(ground, DOWN, buff=0.10)
        l_h = _safe_text(f"h={_fmt_num(calc_h)}m", font_size=17, color=roles["asked"], max_chars=14, weight=BOLD).next_to(tower, RIGHT, buff=0.10)
        l_obj = _safe_text(_cap_str(target_label, 16), font_size=16, color=roles["text"], max_chars=16).next_to(top_pt, UP, buff=0.10)
        return VGroup(ground, tower, horiz, sight, obs_dot, ang, ra, l_d, l_h, l_obj)

    if angle_tracker is not None:
        dyn = always_redraw(_build_diagram)
        wrap = VGroup(dyn)
        wrap.triangle = dyn
        wrap.labels = VGroup()
        return wrap

    static_grp = _build_diagram()
    out = VGroup(static_grp)
    out.ground = static_grp[0]
    out.target = static_grp[1]
    out.sightline = static_grp[3]
    out.angle_arc = static_grp[4]
    out.triangle = static_grp
    out.labels = VGroup(static_grp[-3], static_grp[-2], static_grp[-1])
    _place_in_zone(out, z, fill_w=0.95, fill_h=0.92)
    return out


def trig_ratio_tabs(
    active: str = "tan",
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "status_strip",
) -> VGroup:
    """Standard ratio tabs (sin=P/H, cos=B/H, tan=P/B) highlighting the active ratio."""
    roles = cdc_role_colors(palette_id)
    act = str(active or "tan").strip().lower()
    specs = [("sin = P/H", "sin"), ("cos = B/H", "cos"), ("tan = P/B", "tan")]
    tabs = VGroup()
    lbls = VGroup()
    for text_s, key in specs:
        is_act = (key == act)
        col = roles["highlight"] if is_act else roles["muted"]
        t = _safe_text(text_s, font_size=18, color=col, max_chars=16, weight=BOLD if is_act else NORMAL)
        box = RoundedRectangle(width=max(1.5, t.width + 0.28), height=0.52, corner_radius=0.10, color=col, fill_color=roles["card_fill"], fill_opacity=0.95 if is_act else 0.70, stroke_width=2.8 if is_act else 1.5)
        t.move_to(box.get_center())
        tabs.add(VGroup(box, t))
        lbls.add(t)
    tabs.arrange(RIGHT, buff=0.22)
    tabs.labels = lbls
    _place_in_zone(tabs, zone, fill_w=0.94, fill_h=0.90)
    return tabs


def two_observation_scene(
    angle1_deg: float = 30.0,
    angle2_deg: float = 45.0,
    separation: float = 20.0,
    kind: str = "elevation",
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "stage",
) -> VGroup:
    """Two linked right triangles from two observation points to one peak."""
    roles = cdc_role_colors(palette_id)
    a1 = safe_angle(min(float(angle1_deg), float(angle2_deg) - 2.0))
    a2 = safe_angle(max(float(angle2_deg), a1 + 4.0))
    d_sep = safe_distance(float(separation))

    P_foot = np.array([2.2, -1.2, 0.0])
    P_top = np.array([2.2, 1.35, 0.0])
    B_pt = np.array([0.4, -1.2, 0.0])
    A_pt = np.array([-2.2, -1.2, 0.0])

    ground = _safe_line(A_pt + LEFT * 0.3, P_foot + RIGHT * 0.3, color=roles["muted"], stroke_width=2.6)
    tower = _safe_line(P_foot, P_top, color=roles["asked"], stroke_width=3.8)
    s1 = _safe_dashed_line(A_pt, P_top, color=roles["given"], stroke_width=2.5)
    s2 = _safe_dashed_line(B_pt, P_top, color=roles["highlight"], stroke_width=2.5)
    arc1 = angle_arc_with_label(A_pt, P_foot, P_top, radius=0.60, label_text=f"{_fmt_num(a1)} deg", color=roles["given"], text_color=roles["given"], font_size=15, label_offset=0.45)
    arc2 = angle_arc_with_label(B_pt, P_foot, P_top, radius=0.52, label_text=f"{_fmt_num(a2)} deg", color=roles["highlight"], text_color=roles["highlight"], font_size=15, label_offset=0.45)
    ra = right_angle_marker(P_foot, A_pt, P_top, size=0.22, color=roles["muted"])
    l_sep = _safe_text(f"AB = {_fmt_num(d_sep)}m", font_size=17, color=roles["given"], max_chars=16, weight=BOLD).move_to((A_pt + B_pt) * 0.5 + DOWN * 0.30)
    l_h = _safe_text("h = ?", font_size=18, color=roles["asked"], max_chars=12, weight=BOLD).next_to(tower, RIGHT, buff=0.10)

    grp = VGroup(ground, tower, s1, s2, arc1, arc2, ra, l_sep, l_h)
    grp.ground = ground
    grp.tower = tower
    grp.sightlines = VGroup(s1, s2)
    grp.angles = VGroup(arc1, arc2)
    grp.labels = VGroup(l_sep, l_h)
    _place_in_zone(grp, zone, fill_w=0.95, fill_h=0.90)
    return grp


# --- Unit 5: Geometry ---

def same_base_between_parallels(
    apex_tracker: ValueTracker | None = None,
    mode: str = "triangle_triangle",
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "stage",
) -> VGroup:
    """
    Demonstrates equal area on same base AB between parallel lines PQ || AB,
    with optional ValueTracker sliding the top vertex along PQ.
    """
    roles = cdc_role_colors(palette_id)
    z = _resolve_zone(zone, "stage")
    y_bot = z.cy - 0.95
    y_top = z.cy + 1.05
    p_l = np.array([-2.6, y_bot, 0.0])
    p_r = np.array([2.6, y_bot, 0.0])
    q_l = np.array([-2.6, y_top, 0.0])
    q_r = np.array([2.6, y_top, 0.0])

    A = np.array([-1.4, y_bot, 0.0])
    B = np.array([1.2, y_bot, 0.0])
    C = np.array([-0.4, y_top, 0.0])

    line_bot = _safe_line(p_l, p_r, color=roles["muted"], stroke_width=2.6)
    line_top = _safe_line(q_l, q_r, color=roles["muted"], stroke_width=2.6)
    arr_bot = parallel_arrows(p_l, p_r, num_arrows=2, color=roles["highlight"])
    arr_top = parallel_arrows(q_l, q_r, num_arrows=2, color=roles["highlight"])

    if "para" in str(mode or "").lower():
        D_pg = C + (B - A)
        pg = Polygon(A, B, D_pg, C, color=roles["given"], fill_color=roles["given"], fill_opacity=0.20, stroke_width=3.0)
        static_part = VGroup(line_bot, line_top, arr_bot, arr_top, pg)
    else:
        tri_ref = Polygon(A, B, C, color=roles["given"], fill_color=roles["given"], fill_opacity=0.20, stroke_width=3.0)
        static_part = VGroup(line_bot, line_top, arr_bot, arr_top, tri_ref)

    def _build_moving():
        x_val = float(apex_tracker.get_value()) if apex_tracker is not None else 1.4
        x_clamped = safe_clamp(x_val, -2.2, 2.2)
        D = np.array([x_clamped, y_top, 0.0])
        tri_dyn = Polygon(A, B, D, color=roles["highlight"], fill_color=roles["highlight"], fill_opacity=0.24, stroke_width=3.2)
        d_dot = Dot(D, color=roles["highlight"], radius=0.075)
        lbl = _safe_text("Area = 1/2 b x h (same!)", font_size=18, color=roles["answer"], max_chars=30, weight=BOLD).move_to(np.array([0.0, y_bot - 0.45, 0.0]))
        return VGroup(tri_dyn, d_dot, lbl)

    if apex_tracker is not None:
        dyn = always_redraw(_build_moving)
        out = VGroup(static_part, dyn)
        out.parallels = VGroup(line_bot, line_top)
        out.dynamic_shape = dyn
        out.labels = VGroup()
        return out

    mov = _build_moving()
    out = VGroup(static_part, mov)
    out.parallels = VGroup(line_bot, line_top)
    out.dynamic_shape = mov
    out.labels = VGroup(mov[2])
    _place_in_zone(out, z, fill_w=0.94, fill_h=0.90)
    return out


class ConstructionGroup(VGroup):
    """Compass & straightedge construction sequence with .reveal_steps()."""

    def reveal_steps(self, run_time: float = 0.7) -> list:
        return [Create(s, run_time=run_time) for s in self.steps_order]


def construct_equal_area(
    kind: str = "quad_to_triangle",
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "stage",
) -> ConstructionGroup:
    """Compass arcs & construction lines ordered cleanly for equal-area constructions."""
    roles = cdc_role_colors(palette_id)
    k = str(kind or "quad_to_triangle").strip().lower()

    if "para" in k:
        A = np.array([-1.6, -1.0, 0.0])
        B = np.array([1.2, -1.0, 0.0])
        D = np.array([-0.8, 1.0, 0.0])
        C = np.array([2.0, 1.0, 0.0])
        base_fig = Polygon(A, B, C, D, color=roles["given"], stroke_width=2.8)
        target_fig = Polygon(A, B, C, color=roles["answer"], fill_color=roles["answer"], fill_opacity=0.28, stroke_width=3.2)
        diag = _safe_dashed_line(A, C, color=roles["highlight"], stroke_width=2.6)
        arc1 = Arc(radius=0.9, start_angle=0.2, angle=0.8, arc_center=A, color=roles["accent"], stroke_width=2.2)
        steps_list = [base_fig, diag, arc1, target_fig]
        cap = _safe_text("Area(ABC) = 1/2 Area(ABCD)", font_size=18, color=roles["answer"], max_chars=36, weight=BOLD).move_to(DOWN * 1.65)
    else:
        # Quadrilateral ABCD -> equal-area triangle ADE
        A = np.array([-1.8, -1.0, 0.0])
        B = np.array([0.8, -1.0, 0.0])
        C = np.array([1.1, 0.85, 0.0])
        D = np.array([-1.0, 1.25, 0.0])
        E = np.array([2.05, -1.0, 0.0])
        base_fig = Polygon(A, B, C, D, color=roles["given"], stroke_width=2.8)
        ext_ab = _safe_dashed_line(B, E + RIGHT * 0.25, color=roles["muted"], stroke_width=2.2)
        diag_bd = _safe_dashed_line(B, D, color=roles["highlight"], stroke_width=2.4)
        ce_par = _safe_dashed_line(C, E, color=roles["highlight"], stroke_width=2.4)
        arc1 = Arc(radius=0.65, start_angle=1.8, angle=1.1, arc_center=C, color=roles["accent"], stroke_width=2.2)
        target_fig = Polygon(A, E, D, color=roles["answer"], fill_color=roles["answer"], fill_opacity=0.26, stroke_width=3.2)
        steps_list = [base_fig, diag_bd, ext_ab, arc1, ce_par, target_fig]
        cap = _safe_text("Area(Tri ADE) = Area(Quad ABCD)", font_size=18, color=roles["answer"], max_chars=38, weight=BOLD).move_to(DOWN * 1.65)

    arcs_grp = VGroup(arc1)
    grp = ConstructionGroup(*steps_list, cap)
    grp.base_figure = base_fig
    grp.construction_arcs = arcs_grp
    grp.target_figure = target_fig
    grp.steps_order = steps_list
    grp.labels = VGroup(cap)
    _place_in_zone(grp, zone, fill_w=0.94, fill_h=0.90)
    return grp


def circle_theorem(
    kind: str = "central_inscribed",
    point_tracker: ValueTracker | None = None,
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "stage",
) -> VGroup:
    """
    Circle theorems:
      - 'central_inscribed': central angle AOB = 2 * inscribed ACB
      - 'same_arc': inscribed angles ACB = ADB on same arc AB
      - 'cyclic_quad': opposite angles of cyclic quad ABCD sum to 180 deg
      - 'tangent_radius': radius perpendicular to tangent at point of contact.
    """
    roles = cdc_role_colors(palette_id)
    k = str(kind or "central_inscribed").strip().lower()
    z = _resolve_zone(zone, "stage")
    rad = min(1.85, z.width * 0.28, z.height * 0.36)
    center = z.center + UP * 0.15

    circle = Circle(radius=rad, color=roles["given"], stroke_width=3.0).move_to(center)
    o_dot = Dot(center, radius=0.06, color=roles["text"])
    lbl_o = _safe_text("O", font_size=16, color=roles["text"], max_chars=4).next_to(o_dot, DOWN, buff=0.08)

    def _pt(deg: float) -> np.ndarray:
        a = deg * DEGREES
        return center + np.array([rad * np.cos(a), rad * np.sin(a), 0.0])

    A = _pt(215.0)
    B = _pt(325.0)

    def _build_dynamic():
        t_deg = safe_clamp(float(point_tracker.get_value()) if point_tracker is not None else 95.0, 45.0, 150.0)
        C = _pt(t_deg)
        if "same" in k:
            D = _pt(60.0 if abs(t_deg - 60.0) > 15.0 else 120.0)
            c1 = VGroup(_safe_line(A, C, color=roles["highlight"], stroke_width=2.6), _safe_line(B, C, color=roles["highlight"], stroke_width=2.6))
            c2 = VGroup(_safe_line(A, D, color=roles["accent"], stroke_width=2.6), _safe_line(B, D, color=roles["accent"], stroke_width=2.6))
            ang_c = angle_arc_with_label(C, A, B, radius=0.38, label_text="theta", color=roles["highlight"], text_color=roles["highlight"], font_size=15)
            ang_d = angle_arc_with_label(D, A, B, radius=0.38, label_text="theta", color=roles["accent"], text_color=roles["accent"], font_size=15)
            read = _safe_text("Angles on same arc are equal", font_size=18, color=roles["answer"], max_chars=36, weight=BOLD).next_to(circle, DOWN, buff=0.22)
            return VGroup(c1, c2, Dot(A, color=roles["text"]), Dot(B, color=roles["text"]), Dot(C, color=roles["highlight"]), Dot(D, color=roles["accent"]), ang_c, ang_d, read)

        if "cyc" in k:
            D = _pt(15.0)
            quad = Polygon(A, B, D, C, color=roles["highlight"], stroke_width=2.8)
            ang_c = angle_arc_with_label(C, A, D, radius=0.36, label_text="a", color=roles["highlight"], text_color=roles["highlight"], font_size=16)
            ang_b = angle_arc_with_label(B, A, D, radius=0.36, label_text="b", color=roles["asked"], text_color=roles["asked"], font_size=16)
            read = _safe_text("Opposite angles: a + b = 180 deg", font_size=18, color=roles["answer"], max_chars=36, weight=BOLD).next_to(circle, DOWN, buff=0.22)
            return VGroup(quad, ang_c, ang_b, read)

        if "tan" in k:
            T = _pt(-90.0)
            r_line = _safe_line(center, T, color=roles["given"], stroke_width=2.8)
            tan_l = _safe_line(T + LEFT * 1.8, T + RIGHT * 1.8, color=roles["highlight"], stroke_width=2.8)
            ra = right_angle_marker(T, center, T + RIGHT * 1.8, size=0.24, color=roles["answer"])
            read = _safe_text("Radius perp to tangent (90 deg)", font_size=18, color=roles["answer"], max_chars=36, weight=BOLD).next_to(tan_l, DOWN, buff=0.20)
            return VGroup(r_line, tan_l, ra, read)

        # Central vs Inscribed (default)
        l_oa = _safe_line(center, A, color=roles["asked"], stroke_width=2.8)
        l_ob = _safe_line(center, B, color=roles["asked"], stroke_width=2.8)
        l_ca = _safe_line(C, A, color=roles["highlight"], stroke_width=2.6)
        l_cb = _safe_line(C, B, color=roles["highlight"], stroke_width=2.6)
        ang_o = angle_arc_with_label(center, A, B, radius=0.40, label_text="2x", color=roles["asked"], text_color=roles["asked"], font_size=16, label_offset=0.32)
        ang_c = angle_arc_with_label(C, A, B, radius=0.38, label_text="x", color=roles["highlight"], text_color=roles["highlight"], font_size=16, label_offset=0.32)
        read = _safe_text("Central angle = 2 x Inscribed", font_size=18, color=roles["answer"], max_chars=36, weight=BOLD).next_to(circle, DOWN, buff=0.22)
        return VGroup(l_oa, l_ob, l_ca, l_cb, Dot(A), Dot(B), Dot(C, color=roles["highlight"]), ang_o, ang_c, read)

    if point_tracker is not None:
        dyn = always_redraw(_build_dynamic)
        out = VGroup(circle, o_dot, lbl_o, dyn)
        out.circle = circle
        out.chords = dyn
        out.angles = dyn
        out.readout = dyn
        out.labels = VGroup(lbl_o)
        return out

    static_dyn = _build_dynamic()
    out = VGroup(circle, o_dot, lbl_o, static_dyn)
    out.circle = circle
    out.chords = static_dyn
    out.angles = static_dyn
    out.readout = static_dyn[-1]
    out.labels = VGroup(lbl_o, static_dyn[-1])
    _place_in_zone(out, z, fill_w=0.94, fill_h=0.90)
    return out


# --- Unit 6 (Part B): Statistics ---

def _parse_class_interval(label: str) -> tuple[float, float]:
    nums = [float(x) for x in re.findall(r"-?\d+(?:\.\d+)?", str(label))]
    if len(nums) >= 2:
        return (nums[0], nums[1])
    if len(nums) == 1:
        return (nums[0], nums[0] + 10.0)
    return (0.0, 10.0)


class FrequencyTableGroup(VGroup):
    """Grouped frequency table that reveals row-by-row."""

    def reveal_row(self, idx: int, run_time: float = 0.55):
        i = max(0, min(len(self.rows) - 1, int(idx)))
        return FadeIn(self.rows[i], shift=RIGHT * 0.12, run_time=run_time)

    def reveal_rows(self, run_time: float = 0.55) -> list:
        return [FadeIn(r, shift=RIGHT * 0.12, run_time=run_time) for r in self.rows]


def frequency_table(
    classes: list[str] | tuple[str, ...],
    freq: list[int | float] | tuple[int | float, ...],
    include_cf: bool = False,
    include_midpoint: bool = False,
    title: str = "Frequency Table",
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "stage",
) -> FrequencyTableGroup:
    """Grouped frequency table growing row by row with optional cf & midpoint columns."""
    roles = cdc_role_colors(palette_id)
    cls_list = [_cap_str(c, 14) for c in (classes or ["0-10", "10-20", "20-30"])][:7]
    f_list = [int(round(float(x))) for x in (freq or [4, 8, 5])][: len(cls_list)]

    cols = ["Class", "f"]
    if include_midpoint:
        cols.extend(["m", "fm"])
    if include_cf:
        cols.append("cf")

    col_w = min(1.25, 5.4 / len(cols))
    row_h = 0.44
    cf_acc = 0
    cf_vals: list[int] = []

    hdr_cells = VGroup()
    for c_i, col_name in enumerate(cols):
        cell = Rectangle(width=col_w, height=row_h, color=roles["given"], fill_color=roles["card_fill"], fill_opacity=0.95, stroke_width=1.8)
        cell.move_to(np.array([(c_i + 0.5) * col_w, 0.0, 0.0]))
        txt = _safe_text(col_name, font_size=16, color=roles["given"], max_chars=12, weight=BOLD).move_to(cell)
        hdr_cells.add(VGroup(cell, txt))

    rows_grp = VGroup()
    lbls_grp = VGroup()
    for r_i, (c_lbl, f_val) in enumerate(zip(cls_list, f_list)):
        cf_acc += f_val
        cf_vals.append(cf_acc)
        lo, hi = _parse_class_interval(c_lbl)
        mid = (lo + hi) * 0.5
        row_vals = [c_lbl, str(f_val)]
        if include_midpoint:
            row_vals.extend([_fmt_num(mid), _fmt_num(mid * f_val)])
        if include_cf:
            row_vals.append(str(cf_acc))

        r_grp = VGroup()
        for c_i, rv in enumerate(row_vals):
            cell = Rectangle(width=col_w, height=row_h, color=roles["muted"], fill_color=roles["bg"], fill_opacity=0.5, stroke_width=1.4)
            cell.move_to(np.array([(c_i + 0.5) * col_w, -(r_i + 1) * row_h, 0.0]))
            txt = _safe_text(rv, font_size=15, color=roles["text"], max_chars=14).move_to(cell)
            r_grp.add(VGroup(cell, txt))
            lbls_grp.add(txt)
        rows_grp.add(r_grp)

    t_mob = _safe_text(title, font_size=19, color=roles["text"], max_chars=36, weight=BOLD).next_to(hdr_cells, UP, buff=0.18)
    tbl = FrequencyTableGroup(t_mob, hdr_cells, rows_grp)
    tbl.header = hdr_cells
    tbl.rows = rows_grp
    tbl.grid = VGroup(hdr_cells, rows_grp)
    tbl.labels = VGroup(t_mob, lbls_grp)
    tbl.cf_values = cf_vals
    tbl.total_n = cf_acc
    _place_in_zone(tbl, zone, fill_w=0.94, fill_h=0.90)
    return tbl


def _compute_grouped_stats(classes: list[str], freq: list[float]) -> dict:
    bounds = [_parse_class_interval(c) for c in classes]
    n_tot = max(1.0, sum(freq))
    cf = []
    acc = 0.0
    for f in freq:
        acc += f
        cf.append(acc)
    mean_v = sum(((b[0] + b[1]) * 0.5) * f for b, f in zip(bounds, freq)) / n_tot

    def _quantile(frac: float) -> tuple[float, int]:
        target = frac * n_tot
        idx = next((i for i, v in enumerate(cf) if v >= target), len(freq) - 1)
        lo, hi = bounds[idx]
        prev_cf = cf[idx - 1] if idx > 0 else 0.0
        f_i = max(1e-6, freq[idx])
        return (lo + ((target - prev_cf) / f_i) * (hi - lo), idx)

    med_v, med_idx = _quantile(0.5)
    q1_v, _ = _quantile(0.25)
    q3_v, _ = _quantile(0.75)

    m_idx = max(range(len(freq)), key=lambda i: freq[i])
    lo_m, hi_m = bounds[m_idx]
    f1 = freq[m_idx]
    f0 = freq[m_idx - 1] if m_idx > 0 else 0.0
    f2 = freq[m_idx + 1] if m_idx + 1 < len(freq) else 0.0
    denom = max(1e-6, (2.0 * f1 - f0 - f2))
    mode_v = lo_m + ((f1 - f0) / denom) * (hi_m - lo_m)

    return {
        "bounds": bounds,
        "cf": cf,
        "N": n_tot,
        "mean": mean_v,
        "median": med_v,
        "median_idx": med_idx,
        "Q1": q1_v,
        "Q3": q3_v,
        "mode": mode_v,
        "mode_idx": m_idx,
    }


def statistics_chart(
    classes: list[str] | tuple[str, ...],
    freq: list[int | float] | tuple[int | float, ...],
    kind: str = "histogram",
    markers: list[str] | tuple[str, ...] | None = None,
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "stage",
) -> VGroup:
    """Histogram or cumulative frequency ogive with optional Mean/Median/Mode/Q1/Q3 markers."""
    roles = cdc_role_colors(palette_id)
    cls_list = list(classes or ["0-10", "10-20", "20-30", "30-40"])
    f_list = [float(x) for x in (freq or [4, 10, 8, 3])][: len(cls_list)]
    st = _compute_grouped_stats(cls_list, f_list)
    bounds = st["bounds"]
    x_min = bounds[0][0]
    x_max = bounds[-1][1]
    is_ogive = "ogive" in str(kind or "").strip().lower()
    y_max = (st["N"] * 1.15) if is_ogive else (max(f_list) * 1.25)
    x_step = max(1.0, (bounds[0][1] - bounds[0][0]))
    y_step = max(1.0, round(y_max / 4.0))

    ax = Axes(
        x_range=[x_min, x_max, x_step],
        y_range=[0, max(4.0, y_max), y_step],
        x_length=5.2,
        y_length=3.1,
        axis_config={"color": roles["text"], "font_size": 15, "include_numbers": True},
        tips=False,
    )

    body_grp = VGroup()
    lbls_grp = VGroup()
    if is_ogive:
        pts = [ax.c2p(x_min, 0.0)] + [ax.c2p(b[1], cf_v) for b, cf_v in zip(bounds, st["cf"])]
        poly = VMobject(color=roles["given"], stroke_width=3.0).set_points_as_corners(pts)
        dots = VGroup(*[Dot(p, color=roles["highlight"], radius=0.055) for p in pts])
        body_grp.add(poly, dots)
    else:
        for b, fv in zip(bounds, f_list):
            p_bl = ax.c2p(b[0], 0)
            p_tr = ax.c2p(b[1], fv)
            w = max(0.2, float(p_tr[0] - p_bl[0]))
            h = max(0.08, float(p_tr[1] - p_bl[1]))
            rect = Rectangle(width=w, height=h, color=roles["given"], fill_color=roles["given"], fill_opacity=0.40, stroke_width=2.0)
            rect.move_to(np.array([(p_bl[0] + p_tr[0]) * 0.5, (p_bl[1] + p_tr[1]) * 0.5, 0.0]))
            body_grp.add(rect)

    markers_grp = VGroup()
    stat_lookup = {
        "mean": st["mean"],
        "median": st["median"],
        "mode": st["mode"],
        "q1": st["Q1"],
        "q3": st["Q3"],
    }
    marker_cols = [roles["answer"], roles["highlight"], roles["asked"], roles["accent"]]
    for idx, m_name in enumerate(markers or []):
        key = str(m_name).strip().lower()
        if key in stat_lookup:
            xv = stat_lookup[key]
            col = marker_cols[idx % len(marker_cols)]
            p_b = ax.c2p(xv, 0.0)
            p_t = ax.c2p(xv, y_max * 0.88)
            vline = _safe_dashed_line(p_b, p_t, color=col, stroke_width=2.4)
            m_lbl = _safe_text(f"{m_name}={_fmt_num(xv)}", font_size=14, color=col, max_chars=14, weight=BOLD).next_to(p_t, UP, buff=0.08)
            markers_grp.add(vline, m_lbl)
            lbls_grp.add(m_lbl)

    _resolve_label_overlaps(list(lbls_grp), min_gap=0.06)
    chart = VGroup(ax, body_grp, markers_grp)
    chart.axes = ax
    chart.bars_or_curve = body_grp
    chart.markers = markers_grp
    chart.labels = lbls_grp
    _place_in_zone(chart, zone, fill_w=0.95, fill_h=0.92)
    return chart


def class_interval_steps(
    classes: list[str] | tuple[str, ...],
    freq: list[int | float] | tuple[int | float, ...],
    stat: str = "median",
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "working",
) -> EquationStepsGroup:
    """Shows class-interval working (Mean, Median, Q1, Q3, or Mode) as equation_steps."""
    cls_list = list(classes or ["0-10", "10-20", "20-30"])
    f_list = [float(x) for x in (freq or [4, 8, 5])][: len(cls_list)]
    st = _compute_grouped_stats(cls_list, f_list)
    key = str(stat or "median").strip().lower()

    if key == "mean":
        sfm = sum(((b[0] + b[1]) * 0.5) * f for b, f in zip(st["bounds"], f_list))
        lines = [
            "Mean = sum(fm) / N",
            f"Mean = {_fmt_num(sfm)} / {_fmt_num(st['N'])}",
            f"Mean = {_fmt_num(st['mean'])}",
        ]
    elif key == "mode":
        idx = st["mode_idx"]
        lo, hi = st["bounds"][idx]
        d1 = f_list[idx] - (f_list[idx - 1] if idx > 0 else 0.0)
        d2 = f_list[idx] - (f_list[idx + 1] if idx + 1 < len(f_list) else 0.0)
        lines = [
            "Mo = L + d1/(d1+d2) x i",
            f"Mo = {_fmt_num(lo)} + {_fmt_num(d1)}/({_fmt_num(d1)}+{_fmt_num(d2)})x{_fmt_num(hi - lo)}",
            f"Mo = {_fmt_num(st['mode'])}",
        ]
    else:
        frac, label = (0.25, "Q1") if key == "q1" else ((0.75, "Q3") if key == "q3" else (0.5, "Md"))
        target = frac * st["N"]
        idx = next((i for i, v in enumerate(st["cf"]) if v >= target), len(f_list) - 1)
        lo, hi = st["bounds"][idx]
        prev_cf = st["cf"][idx - 1] if idx > 0 else 0.0
        lines = [
            f"{label} = L + ({_fmt_num(target)} - cf)/f x i",
            f"{label} = {_fmt_num(lo)} + ({_fmt_num(target)} - {_fmt_num(prev_cf)})/{_fmt_num(f_list[idx])}x{_fmt_num(hi - lo)}",
            f"{label} = {_fmt_num(st['Q1'] if key == 'q1' else (st['Q3'] if key == 'q3' else st['median']))}",
        ]
    return equation_steps(lines, palette_id=palette_id, zone=zone, font_size=19)


# --- Unit 2: Arithmetic ---

class CompoundTableGroup(VGroup):
    """Compound interest schedule revealing period by period."""

    def reveal_row(self, idx: int, run_time: float = 0.55):
        i = max(0, min(len(self.rows) - 1, int(idx)))
        return FadeIn(self.rows[i], shift=RIGHT * 0.12, run_time=run_time)

    def reveal_rows(self, run_time: float = 0.55) -> list:
        return [FadeIn(r, shift=RIGHT * 0.12, run_time=run_time) for r in self.rows]


def compound_interest_table(
    P: float = 10000,
    r: float = 10,
    years: float = 2,
    compounding: str = "annual",
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "stage",
) -> CompoundTableGroup:
    """
    Period-by-period Compound Interest table supporting:
      - annual (up to 3 years)
      - semi-annual (up to 2 years -> 4 half-year periods)
      - tri-annual (up to 1 year -> 3 four-month periods)
      - quarterly (up to 1 year -> 4 quarter periods)
    """
    roles = cdc_role_colors(palette_id)
    comp = str(compounding or "annual").strip().lower()
    if "semi" in comp or "half" in comp:
        freq_per_yr, prefix, max_p = 2, "H", 4
    elif "tri" in comp or "third" in comp:
        freq_per_yr, prefix, max_p = 3, "T", 3
    elif "quart" in comp:
        freq_per_yr, prefix, max_p = 4, "Q", 4
    else:
        freq_per_yr, prefix, max_p = 1, "Yr", 3

    n_periods = max(1, min(max_p, int(round(float(years) * freq_per_yr))))
    period_rate = float(r) / float(freq_per_yr)

    cols = ["Period", "Principal", f"CI ({_fmt_num(period_rate)}%)", "Amount"]
    col_w = 1.45
    row_h = 0.46

    hdr = VGroup()
    for c_i, cname in enumerate(cols):
        cell = Rectangle(width=col_w, height=row_h, color=roles["given"], fill_color=roles["card_fill"], fill_opacity=0.95, stroke_width=1.8)
        cell.move_to(np.array([(c_i + 0.5) * col_w, 0.0, 0.0]))
        txt = _safe_text(cname, font_size=15, color=roles["given"], max_chars=14, weight=BOLD).move_to(cell)
        hdr.add(VGroup(cell, txt))

    cur_p = float(P)
    rows = VGroup()
    lbls = VGroup()
    for p_idx in range(1, n_periods + 1):
        ci_p = cur_p * (period_rate / 100.0)
        amt = cur_p + ci_p
        vals = [f"{prefix} {p_idx}", _fmt_num(cur_p), _fmt_num(ci_p), _fmt_num(amt)]
        r_grp = VGroup()
        for c_i, rv in enumerate(vals):
            cell = Rectangle(width=col_w, height=row_h, color=roles["muted"], fill_color=roles["bg"], fill_opacity=0.5, stroke_width=1.4)
            cell.move_to(np.array([(c_i + 0.5) * col_w, -p_idx * row_h, 0.0]))
            tcol = roles["answer"] if c_i == 3 else (roles["highlight"] if c_i == 2 else roles["text"])
            txt = _safe_text(rv, font_size=15, color=tcol, max_chars=14).move_to(cell)
            r_grp.add(VGroup(cell, txt))
            lbls.add(txt)
        rows.add(r_grp)
        cur_p = amt

    out = CompoundTableGroup(hdr, rows)
    out.header = hdr
    out.rows = rows
    out.labels = lbls
    out.final_amount = cur_p
    out.total_interest = cur_p - float(P)
    _place_in_zone(out, zone, fill_w=0.96, fill_h=0.90)
    return out


def growth_depreciation_chart(
    P: float = 10000,
    rate: float = 10,
    years: int = 4,
    kind: str = "growth",
    tracker: ValueTracker | None = None,
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "stage",
) -> VGroup:
    """Compound population growth / machine depreciation curve & bars driven by ValueTracker."""
    roles = cdc_role_colors(palette_id)
    is_dep = "dep" in str(kind or "growth").strip().lower()
    yrs = max(1, min(6, int(years)))
    factor = (1.0 - float(rate) / 100.0) if is_dep else (1.0 + float(rate) / 100.0)
    vals = [float(P) * (factor ** t) for t in range(yrs + 1)]
    y_max = max(10.0, max(vals) * 1.2)
    z = _resolve_zone(zone, "stage")

    ax = Axes(
        x_range=[0, yrs, 1],
        y_range=[0, y_max, max(1.0, round(y_max / 4.0))],
        x_length=min(5.2, z.width * 0.78),
        y_length=min(3.1, z.height * 0.65),
        axis_config={"color": roles["text"], "font_size": 15, "include_numbers": False},
        tips=False,
    ).move_to(z.center + DOWN * 0.1)

    curve_col = roles["alert"] if is_dep else roles["answer"]
    curve = ax.plot(lambda t: float(P) * (factor ** t), x_range=[0, yrs], color=curve_col, stroke_width=3.0)
    pts = VGroup(*[Dot(ax.c2p(t, vals[t]), color=curve_col, radius=0.06) for t in range(yrs + 1)])

    def _readout():
        t_val = safe_clamp(float(tracker.get_value()) if tracker is not None else float(yrs), 0.0, float(yrs))
        v_now = float(P) * (factor ** t_val)
        pt = ax.c2p(t_val, v_now)
        d = Dot(pt, color=roles["highlight"], radius=0.085)
        lbl = _safe_text(f"t={_fmt_num(t_val)} -> {_fmt_num(v_now)}", font_size=18, color=roles["highlight"], max_chars=26, weight=BOLD).next_to(ax, UP, buff=0.14)
        return VGroup(d, lbl)

    if tracker is not None:
        dyn = always_redraw(_readout)
        out = VGroup(ax, curve, pts, dyn)
        out.axes = ax
        out.curve = curve
        out.readout = dyn
        out.labels = VGroup()
        return out

    ro = _readout()
    out = VGroup(ax, curve, pts, ro)
    out.axes = ax
    out.curve = curve
    out.readout = ro
    out.labels = VGroup(ro[1])
    _place_in_zone(out, z, fill_w=0.95, fill_h=0.90)
    return out


def currency_flow(
    amount: float = 100,
    rate: float = 134.5,
    from_code: str = "USD",
    to_code: str = "NPR",
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "stage",
) -> VGroup:
    """Two currency cards connected by an arrow carrying the exchange rate."""
    roles = cdc_role_colors(palette_id)
    converted = float(amount) * float(rate)

    t_from = _safe_text(f"{_fmt_num(float(amount))} {_cap_str(from_code, 6)}", font_size=21, color=roles["given"], max_chars=18, weight=BOLD)
    c_from = SurroundingRectangle(t_from, color=roles["given"], fill_color=roles["card_fill"], fill_opacity=0.92, corner_radius=0.12, buff=0.22)
    from_card = VGroup(c_from, t_from)

    t_to = _safe_text(f"{_fmt_num(converted)} {_cap_str(to_code, 6)}", font_size=21, color=roles["answer"], max_chars=20, weight=BOLD)
    c_to = SurroundingRectangle(t_to, color=roles["answer"], fill_color=roles["card_fill"], fill_opacity=0.92, corner_radius=0.12, buff=0.22)
    to_card = VGroup(c_to, t_to)

    arr = _safe_arrow(ORIGIN, RIGHT * 1.45, color=roles["highlight"], stroke_width=3.2, buff=0.06)
    r_lbl = _safe_text(f"1 {_cap_str(from_code, 6)} = {_fmt_num(float(rate))}", font_size=16, color=roles["highlight"], max_chars=22, weight=BOLD).next_to(arr, UP, buff=0.10)
    mid = VGroup(arr, r_lbl)

    flow = VGroup(from_card, mid, to_card).arrange(RIGHT, buff=0.24)
    flow.from_card = from_card
    flow.to_card = to_card
    flow.arrow = arr
    flow.rate_label = r_lbl
    flow.labels = VGroup(t_from, r_lbl, t_to)
    _place_in_zone(flow, zone, fill_w=0.95, fill_h=0.88)
    return flow


def ci_vs_si_comparison(
    P: float = 10000,
    r: float = 10,
    years: int = 2,
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "stage",
) -> VGroup:
    """Side-by-side comparison of Simple Interest vs Compound Interest."""
    roles = cdc_role_colors(palette_id)
    yrs = max(1, min(5, int(years)))
    si = float(P) * float(r) * yrs / 100.0
    ci = float(P) * ((1.0 + float(r) / 100.0) ** yrs - 1.0)
    diff = ci - si

    si_txt = _wrapped_text_group(["Simple Interest", f"SI = {_fmt_num(si)}", "Fixed on initial P"], font_size=18, color=roles["given"], max_chars=24, buff=0.10)
    ci_txt = _wrapped_text_group(["Compound Interest", f"CI = {_fmt_num(ci)}", f"Extra = +{_fmt_num(diff)}"], font_size=18, color=roles["answer"], max_chars=24, buff=0.10)
    b1 = SurroundingRectangle(si_txt, color=roles["given"], fill_color=roles["card_fill"], fill_opacity=0.92, corner_radius=0.12, buff=0.20)
    b2 = SurroundingRectangle(ci_txt, color=roles["answer"], fill_color=roles["card_fill"], fill_opacity=0.92, corner_radius=0.12, buff=0.20)
    left_c = VGroup(b1, si_txt)
    right_c = VGroup(b2, ci_txt)
    both = VGroup(left_c, right_c).arrange(RIGHT, buff=0.30)
    both.si_card = left_c
    both.ci_card = right_c
    both.labels = VGroup(si_txt, ci_txt)
    _place_in_zone(both, zone, fill_w=0.96, fill_h=0.90)
    return both


# ==============================================================================
# 4. Notebook Detail Engine Helpers (D1-D16, No LaTeX, Palette Roles Only)
# ==============================================================================


def _resolve_role_color(col: str | None, roles: dict, default_key: str = "highlight") -> str:
    if col and str(col).strip().lower() in roles:
        return roles[str(col).strip().lower()]
    if col and str(col).startswith("#"):
        return str(col)
    return roles.get(default_key, roles["highlight"])


def _extract_attr_or_submobject(g: Mobject, key=None) -> Mobject:
    if key is None:
        return g
    if isinstance(key, int):
        subs = getattr(g, "submobjects", [])
        if 0 <= key < len(subs):
            return subs[key]
        return g
    if isinstance(key, str):
        if hasattr(g, key) and isinstance(getattr(g, key), Mobject):
            return getattr(g, key)
        if hasattr(g, "keyword_map") and key in g.keyword_map:
            return g.keyword_map[key]
    return g


def _mob_bbox(m: Mobject) -> tuple[float, float, float, float] | None:
    try:
        lx = float(m.get_left()[0])
        rx = float(m.get_right()[0])
        by = float(m.get_bottom()[1])
        ty = float(m.get_top()[1])
        if rx - lx < 1e-4 or ty - by < 1e-4:
            return None
        return (lx, by, rx, ty)
    except Exception:
        return None


def find_mobject_overlaps(mobs: list[Mobject] | tuple[Mobject, ...], tol: float = 0.04) -> list[str]:
    """Checks pairwise bounding boxes of top-level mobjects in a scene and reports collisions."""
    items = [m for m in (mobs or []) if m is not None and not getattr(m, "_mm_is_watermark", False)]
    overlaps: list[str] = []
    for i in range(len(items)):
        b1 = _mob_bbox(items[i])
        if not b1:
            continue
        for j in range(i + 1, len(items)):
            b2 = _mob_bbox(items[j])
            if not b2:
                continue
            ix = min(b1[2], b2[2]) - max(b1[0], b2[0])
            iy = min(b1[3], b2[3]) - max(b1[1], b2[1])
            if ix > tol and iy > tol:
                n1 = getattr(items[i], "_mm_tag", type(items[i]).__name__)
                n2 = getattr(items[j], "_mm_tag", type(items[j]).__name__)
                overlaps.append(f"{n1} overlaps {n2} ({ix:.2f}x{iy:.2f})")
    return overlaps


def assert_no_scene_overlaps(mobs: list[Mobject] | tuple[Mobject, ...], label: str = "scene") -> None:
    hits = find_mobject_overlaps(mobs)
    assert not hits, f"Layout overlap detected in {label}: {'; '.join(hits)}"


def line(
    dsl: object,
    font_size: int = 22,
    color=None,
    palette_id: str | None = None,
    max_chars: int = 40,
) -> VGroup:
    """Book-style crisp math expression without LaTeX."""
    roles = cdc_role_colors(palette_id)
    ink = color or roles["text"]
    txt = str(dsl if dsl is not None else "").strip()
    if "/" in txt and "=" not in txt and len(txt.split("/")) == 2 and all(len(p.strip()) <= 16 for p in txt.split("/")):
        a, b = [p.strip() for p in txt.split("/", 1)]
        if a and b and " " not in a and " " not in b:
            sf = stacked_fraction(a, b, font_size=max(16, font_size - 2), color=ink, palette_id=palette_id)
            sf._mm_tag = f"line({a}/{b})"
            return sf
    wrapped = _wrapped_text_group(txt, font_size=font_size, color=ink, max_chars=min(40, max_chars), buff=0.08)
    wrapped._mm_tag = f"line({_cap_str(txt, 24)})"
    return wrapped


def rule_card(
    title: str,
    rule: str,
    example: str = "",
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "working",
) -> VGroup:
    roles = cdc_role_colors(palette_id)
    hdr = _safe_text(_cap_str(f"RULE: {title}", 40), font_size=18, color=roles["given"], max_chars=40, weight=BOLD)
    body = _wrapped_text_group(rule, font_size=18, color=roles["text"], max_chars=40, buff=0.08)
    parts = [hdr, body]
    if str(example or "").strip():
        ex_m = _wrapped_text_group(f"e.g. {example}", font_size=17, color=roles["answer"], max_chars=40, buff=0.06)
        parts.append(ex_m)
    content = VGroup(*parts).arrange(DOWN, buff=0.10, aligned_edge=LEFT)
    box = SurroundingRectangle(
        content,
        color=roles["given"],
        fill_color=roles["card_fill"],
        fill_opacity=0.92,
        stroke_width=2.2,
        corner_radius=0.12,
        buff=0.18,
    )
    out = VGroup(box, content)
    out._mm_tag = f"rule_card({_cap_str(title, 18)})"
    out.box = box
    out.labels = content
    if zone is not None:
        _place_in_zone(out, zone, fill_w=0.95, fill_h=0.92)
    return out


def mark(g: Mobject, part_key=None, col: str = "highlight", palette_id: str | None = None) -> Mobject:
    roles = cdc_role_colors(palette_id)
    target = _extract_attr_or_submobject(g, part_key)
    hcol = _resolve_role_color(col, roles, "highlight")
    try:
        target.set_color(hcol)
    except Exception:
        pass
    return target


def scratch(
    note_lines: str | list[str],
    title: str = "Scratch",
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "working",
) -> VGroup:
    roles = cdc_role_colors(palette_id)
    t = _safe_text(_cap_str(title, 36), font_size=16, color=roles["muted"], max_chars=36, weight=BOLD)
    body = _wrapped_text_group(note_lines, font_size=17, color=roles["text"], max_chars=40, buff=0.08)
    content = VGroup(t, body).arrange(DOWN, buff=0.08, aligned_edge=LEFT)
    box = DashedVMobject(
        SurroundingRectangle(content, color=roles["muted"], stroke_width=1.8, corner_radius=0.10, buff=0.16)
    )
    out = VGroup(box, content)
    out._mm_tag = "scratch"
    if zone is not None:
        _place_in_zone(out, zone, fill_w=0.94, fill_h=0.90)
    return out


def under(mob: Mobject, label: str = "", col: str = "highlight", palette_id: str | None = None) -> VGroup:
    roles = cdc_role_colors(palette_id)
    ucol = _resolve_role_color(col, roles, "highlight")
    try:
        p1 = mob.get_corner(DL) + DOWN * 0.06
        p2 = mob.get_corner(DR) + DOWN * 0.06
    except Exception:
        p1, p2 = LEFT * 0.8 + DOWN * 0.3, RIGHT * 0.8 + DOWN * 0.3
    brace_line = _safe_line(p1, p2, color=ucol, stroke_width=2.6)
    grp = VGroup(brace_line)
    if str(label or "").strip():
        lbl = _safe_text(_cap_str(label, 40), font_size=16, color=ucol, max_chars=40, weight=BOLD)
        lbl.next_to(brace_line, DOWN, buff=0.08)
        grp.add(lbl)
    grp._mm_tag = "under"
    return grp


def columns(
    left_mob: Mobject,
    right_mob: Mobject,
    divider: bool = True,
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "stage",
) -> VGroup:
    roles = cdc_role_colors(palette_id)
    items: list[Mobject] = [left_mob]
    if divider:
        h = max(1.4, max(float(getattr(left_mob, "height", 1.4)), float(getattr(right_mob, "height", 1.4))))
        div = _safe_line(UP * (h * 0.5), DOWN * (h * 0.5), color=roles["construction"], stroke_width=2.0)
        items.append(div)
    items.append(right_mob)
    grp = VGroup(*items).arrange(RIGHT, buff=0.30, aligned_edge=UP)
    grp._mm_tag = "columns"
    if zone is not None:
        _place_in_zone(grp, zone, fill_w=0.96, fill_h=0.92)
    return grp


def circle_part(
    g: Mobject,
    key=None,
    col: str = "highlight",
    palette_id: str | None = None,
) -> RoundedRectangle:
    """Rounded outline around a tagged piece or a whole equation line (D3, D7)."""
    roles = cdc_role_colors(palette_id)
    target = _extract_attr_or_submobject(g, key)
    c = _resolve_role_color(col, roles, "highlight")
    ring = SurroundingRectangle(
        target,
        color=c,
        stroke_width=2.8,
        corner_radius=0.14,
        buff=0.12,
    )
    ring._mm_tag = "circle_part"
    return ring


def callout(
    text: str | list[str],
    anchor: Mobject | None = None,
    side: str = "right",
    col: str = "muted",
    palette_id: str | None = None,
    avoid: list[Mobject] | None = None,
) -> VGroup:
    """Margin note with a small connector (D16), text wrapped <= 40 chars per line, auto collision avoidance."""
    roles = cdc_role_colors(palette_id)
    ink = _resolve_role_color(col, roles, "muted")
    txt_grp = _wrapped_text_group(text, font_size=17, color=ink, max_chars=40, buff=0.07)
    box = SurroundingRectangle(
        txt_grp,
        color=ink,
        fill_color=roles["card_fill"],
        fill_opacity=0.88,
        stroke_width=1.8,
        corner_radius=0.10,
        buff=0.14,
    )
    card = VGroup(box, txt_grp)

    preferred_sides = [str(side or "right").lower(), "left", "top", "bottom", "right"]
    dir_map = {"right": RIGHT, "left": LEFT, "top": UP, "up": UP, "bottom": DOWN, "down": DOWN}
    anchor_pt = ORIGIN
    if anchor is not None:
        try:
            anchor_pt = anchor.get_center()
            chosen_dir = dir_map.get(preferred_sides[0], RIGHT)
            hw = float(config.frame_width) * 0.46
            hh = float(config.frame_height) * 0.46
            for cand in preferred_sides:
                d_vec = dir_map.get(cand, RIGHT)
                card.next_to(anchor, d_vec, buff=0.28)
                b = _mob_bbox(card)
                in_bounds = bool(b and b[0] >= -hw and b[2] <= hw and b[1] >= -hh and b[3] <= hh)
                collides = bool(avoid and find_mobject_overlaps([card, *avoid]))
                if in_bounds and not collides:
                    chosen_dir = d_vec
                    break
            card.next_to(anchor, chosen_dir, buff=0.28)
            start_pt = anchor.get_edge_center(chosen_dir)
            end_pt = card.get_edge_center(-chosen_dir)
            conn = _safe_line(start_pt, end_pt, color=ink, stroke_width=2.0)
        except Exception:
            card.move_to(anchor_pt + UP * 1.1)
            conn = _safe_line(anchor_pt, card.get_bottom(), color=ink, stroke_width=1.8)
    else:
        conn = Dot(card.get_left(), radius=0.04, color=ink)

    out = VGroup(conn, card)
    out._mm_tag = "callout"
    out.card = card
    out.connector = conn
    fit_to_frame(out, width_ratio=0.92, height_ratio=0.90)
    return out


def shortcut_box(
    name: str,
    dsl_formula: str,
    use_dsl: str,
    from_class: int | None = None,
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "stage",
) -> VGroup:
    """Side/stage card labelled SHORTCUT with formula and one worked line (D4)."""
    roles = cdc_role_colors(palette_id)
    cls_tag = f" (Class {int(from_class)})" if from_class else ""
    hdr = _safe_text(_cap_str(f"SHORTCUT: {name}{cls_tag}", 40), font_size=17, color=roles["highlight"], max_chars=40, weight=BOLD)
    f_mob = line(dsl_formula, font_size=20, color=roles["given"], palette_id=palette_id)
    u_lbl = _safe_text("Use it like this:", font_size=15, color=roles["muted"], max_chars=40)
    u_mob = line(use_dsl, font_size=19, color=roles["answer"], palette_id=palette_id)
    content = VGroup(hdr, f_mob, u_lbl, u_mob).arrange(DOWN, buff=0.10, aligned_edge=LEFT)
    box = SurroundingRectangle(
        content,
        color=roles["highlight"],
        fill_color=roles["card_fill"],
        fill_opacity=0.94,
        stroke_width=2.5,
        corner_radius=0.12,
        buff=0.18,
    )
    out = VGroup(box, content)
    out._mm_tag = "shortcut_box"
    out.box = box
    if zone is not None:
        _place_in_zone(out, zone, fill_w=0.94, fill_h=0.90)
    return out


def bridge_line(
    dsl_before: str,
    dsl_after: str,
    hidden_key: str = "",
    note: str = "",
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "status_strip",
) -> VGroup:
    """'Here,' bridge rewrite highlighting the invisible part (D5)."""
    roles = cdc_role_colors(palette_id)
    tag = _safe_text("Here,", font_size=18, color=roles["highlight"], max_chars=12, weight=BOLD)
    before_m = _safe_text(_cap_str(dsl_before, 34), font_size=19, color=roles["muted"], max_chars=34)
    arr = _safe_arrow(ORIGIN, RIGHT * 0.55, color=roles["highlight"], stroke_width=2.4, buff=0.04)
    after_m = _safe_text(_cap_str(dsl_after, 36), font_size=20, color=roles["alert"], max_chars=36, weight=BOLD)
    row = VGroup(tag, before_m, arr, after_m).arrange(RIGHT, buff=0.12)
    items: list[Mobject] = [row]
    info = note or (f"Invisible '{hidden_key}' shown" if hidden_key else "")
    if info.strip():
        items.append(_safe_text(_cap_str(info, 40), font_size=15, color=roles["muted"], max_chars=40))
    content = VGroup(*items).arrange(DOWN, buff=0.07, aligned_edge=LEFT)
    box = SurroundingRectangle(
        content,
        color=roles["alert"],
        fill_color=roles["card_fill"],
        fill_opacity=0.90,
        stroke_width=2.0,
        corner_radius=0.10,
        buff=0.12,
    )
    out = VGroup(box, content)
    out._mm_tag = "bridge_line"
    if zone is not None:
        _place_in_zone(out, zone, fill_w=0.95, fill_h=0.90)
    return out


def procedure_arrows(
    g: Mobject,
    pairs: list[dict] | None = None,
    labels: list[str] | None = None,
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = None,
) -> VGroup:
    """Arrows showing cross-multiply / distribute / transpose + 3-line caption (D6, D7, D8)."""
    roles = cdc_role_colors(palette_id)
    arrow_mobs: list[Mobject] = []
    anchor_ref = g if g is not None else Dot(ORIGIN)
    base_y = float(anchor_ref.get_top()[1]) + 0.16 if hasattr(anchor_ref, "get_top") else 0.5
    cx = float(anchor_ref.get_center()[0]) if hasattr(anchor_ref, "get_center") else 0.0
    pair_list = list(pairs or [])[:3]
    for idx, p in enumerate(pair_list):
        frm = str(p.get("from", "")) if isinstance(p, dict) else str(p)
        to = str(p.get("to", "")) if isinstance(p, dict) else ""
        x_off = (idx - (len(pair_list) - 1) * 0.5) * 1.4
        p_txt = _safe_text(_cap_str(f"{frm} -> {to}" if to else frm, 28), font_size=15, color=roles["highlight"], max_chars=28, weight=BOLD)
        p_txt.move_to(np.array([cx + x_off, base_y + 0.22, 0.0]))
        a = CurvedArrow(
            np.array([cx + x_off - 0.35, base_y, 0.0]),
            np.array([cx + x_off + 0.35, base_y, 0.0]),
            angle=-0.55,
            color=roles["highlight"],
            stroke_width=2.4,
        )
        arrow_mobs.extend([a, p_txt])

    cap_lines = [str(s) for s in (labels or [])[:3] if str(s).strip()]
    if cap_lines:
        cap = _wrapped_text_group(cap_lines, font_size=16, color=roles["given"], max_chars=40, buff=0.06)
        cbox = SurroundingRectangle(cap, color=roles["given"], fill_color=roles["card_fill"], fill_opacity=0.88, corner_radius=0.10, buff=0.10)
        cap_grp = VGroup(cbox, cap)
        if hasattr(anchor_ref, "get_bottom"):
            cap_grp.next_to(anchor_ref, DOWN, buff=0.16)
        arrow_mobs.append(cap_grp)

    out = VGroup(*arrow_mobs) if arrow_mobs else VGroup(Dot(ORIGIN, radius=0.01))
    out._mm_tag = "procedure_arrows"
    if zone is not None:
        _place_in_zone(out, zone, fill_w=0.94, fill_h=0.90)
    else:
        fit_to_frame(out, width_ratio=0.92, height_ratio=0.90)
    return out


def standard_tag(
    form: str,
    coeffs: dict | None = None,
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "status_strip",
) -> VGroup:
    """STANDARD FORM tag with coefficient chips read out (D9)."""
    roles = cdc_role_colors(palette_id)
    badge = _safe_text("STANDARD FORM", font_size=15, color=roles["answer"], max_chars=20, weight=BOLD)
    form_m = _safe_text(_cap_str(form, 34), font_size=17, color=roles["text"], max_chars=34, weight=BOLD)
    coef_str = "  ".join(f"{k}={v}" for k, v in (coeffs or {}).items())
    coef_m = _safe_text(_cap_str(coef_str or "verified", 38), font_size=16, color=roles["highlight"], max_chars=38, weight=BOLD)
    row = VGroup(badge, form_m, coef_m).arrange(RIGHT, buff=0.20)
    box = SurroundingRectangle(
        row,
        color=roles["answer"],
        fill_color=roles["card_fill"],
        fill_opacity=0.92,
        stroke_width=2.2,
        corner_radius=0.10,
        buff=0.12,
    )
    out = VGroup(box, row)
    out._mm_tag = "standard_tag"
    if zone is not None:
        _place_in_zone(out, zone, fill_w=0.95, fill_h=0.90)
    return out


def method_split(
    left_title: str,
    right_title: str,
    left_lines: list[str] | None = None,
    right_lines: list[str] | None = None,
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "stage",
) -> VGroup:
    """Two balanced side-by-side method panels (D10)."""
    roles = cdc_role_colors(palette_id)
    lt = _safe_text(_cap_str(f"Method 1: {left_title}", 36), font_size=17, color=roles["given"], max_chars=36, weight=BOLD)
    lb = _wrapped_text_group(left_lines or ["Main steps verified"], font_size=16, color=roles["text"], max_chars=36, buff=0.07)
    l_in = VGroup(lt, lb).arrange(DOWN, buff=0.10, aligned_edge=LEFT)
    l_box = SurroundingRectangle(l_in, color=roles["given"], fill_color=roles["card_fill"], fill_opacity=0.90, corner_radius=0.12, buff=0.16)
    left_panel = VGroup(l_box, l_in)

    rt = _safe_text(_cap_str(f"Method 2: {right_title}", 36), font_size=17, color=roles["accent"], max_chars=36, weight=BOLD)
    rb = _wrapped_text_group(right_lines or ["Check method matches"], font_size=16, color=roles["text"], max_chars=36, buff=0.07)
    r_in = VGroup(rt, rb).arrange(DOWN, buff=0.10, aligned_edge=LEFT)
    r_box = SurroundingRectangle(r_in, color=roles["accent"], fill_color=roles["card_fill"], fill_opacity=0.90, corner_radius=0.12, buff=0.16)
    right_panel = VGroup(r_box, r_in)

    out = columns(left_panel, right_panel, divider=True, palette_id=palette_id, zone=zone)
    out._mm_tag = "method_split"
    out.left_panel = left_panel
    out.right_panel = right_panel
    return out


def factor_table(
    product,
    target_sum,
    pairs: list[dict],
    sign_rule: str = "",
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "stage",
) -> VGroup:
    """Factor-pair table with ticked product, computed sums, greyed wrong rows & SIGN RULE (D11)."""
    roles = cdc_role_colors(palette_id)
    hdr = _safe_text(
        _cap_str(f"Factors of {product}  |  Target Sum = {target_sum}", 40),
        font_size=18,
        color=roles["given"],
        max_chars=40,
        weight=BOLD,
    )
    rows: list[Mobject] = [hdr]
    for p in list(pairs or [])[:6]:
        a_v = p.get("a", "")
        b_v = p.get("b", "")
        s_v = p.get("sum", "")
        ok = bool(p.get("ok", False))
        mark_sym = "[OK]" if ok else "[x]"
        col = roles["answer"] if ok else roles["muted"]
        w = BOLD if ok else NORMAL
        r_txt = _safe_text(_cap_str(f"{a_v} x {b_v} = {product}   sum = {s_v}  {mark_sym}", 40), font_size=17, color=col, max_chars=40, weight=w)
        if ok:
            rb = SurroundingRectangle(r_txt, color=roles["answer"], stroke_width=2.0, corner_radius=0.08, buff=0.06)
            rows.append(VGroup(rb, r_txt))
        else:
            rows.append(r_txt)
    if str(sign_rule or "").strip():
        sr = _wrapped_text_group(f"SIGN RULE: {sign_rule}", font_size=16, color=roles["highlight"], max_chars=40, buff=0.05)
        rows.append(sr)
    content = VGroup(*rows).arrange(DOWN, buff=0.10, aligned_edge=LEFT)
    box = SurroundingRectangle(
        content,
        color=roles["given"],
        fill_color=roles["card_fill"],
        fill_opacity=0.94,
        stroke_width=2.4,
        corner_radius=0.14,
        buff=0.18,
    )
    out = VGroup(box, content)
    out._mm_tag = "factor_table"
    out.rows = content
    if zone is not None:
        _place_in_zone(out, zone, fill_w=0.95, fill_h=0.92)
    return out


def keypad_strip(
    device: str,
    keys: list[str],
    display: list[str],
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "working",
) -> VGroup:
    """Calculator key-press strip with device label & LCD output display (D12)."""
    roles = cdc_role_colors(palette_id)
    dev_lbl = _safe_text(_cap_str(device or "Calculator Keys", 40), font_size=15, color=roles["muted"], max_chars=40, weight=BOLD)
    key_caps: list[Mobject] = []
    for idx, k in enumerate(list(keys or [])[:12]):
        k_col = roles["highlight"] if idx < 3 or k == "=" else roles["text"]
        kt = _safe_text(_cap_str(str(k), 6), font_size=14, color=k_col, max_chars=6, weight=BOLD)
        kb = RoundedRectangle(width=max(0.38, kt.width + 0.16), height=0.34, corner_radius=0.06, color=k_col, fill_color=roles["bg"], fill_opacity=0.85, stroke_width=1.6)
        kt.move_to(kb)
        key_caps.append(VGroup(kb, kt))
    keys_row = VGroup(*key_caps).arrange(RIGHT, buff=0.07) if key_caps else _safe_text("...", font_size=16, color=roles["muted"])
    disp_str = "   ".join(str(d) for d in (display or []))
    disp_m = _safe_text(_cap_str(f"Display: {disp_str}", 40), font_size=18, color=roles["answer"], max_chars=40, weight=BOLD)
    content = VGroup(dev_lbl, keys_row, disp_m).arrange(DOWN, buff=0.10, aligned_edge=LEFT)
    box = SurroundingRectangle(
        content,
        color=roles["accent"],
        fill_color=roles["card_fill"],
        fill_opacity=0.92,
        stroke_width=2.2,
        corner_radius=0.12,
        buff=0.15,
    )
    out = VGroup(box, content)
    out._mm_tag = "keypad_strip"
    if zone is not None:
        _place_in_zone(out, zone, fill_w=0.95, fill_h=0.90)
    return out


def branches(
    left: list[str],
    right: list[str],
    names: list[str] | None = None,
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "stage",
) -> VGroup:
    """Two-column Either / Or branches with center divider and step labels (D13)."""
    roles = cdc_role_colors(palette_id)
    l_hdr = _safe_text("EITHER", font_size=17, color=roles["given"], max_chars=20, weight=BOLD)
    r_hdr = _safe_text("OR", font_size=17, color=roles["accent"], max_chars=20, weight=BOLD)
    l_lines = _wrapped_text_group(list(left or []), font_size=18, color=roles["text"], max_chars=28, buff=0.08)
    r_lines = _wrapped_text_group(list(right or []), font_size=18, color=roles["text"], max_chars=28, buff=0.08)
    l_col = VGroup(l_hdr, l_lines).arrange(DOWN, buff=0.10, aligned_edge=LEFT)
    r_col = VGroup(r_hdr, r_lines).arrange(DOWN, buff=0.10, aligned_edge=LEFT)

    items: list[Mobject] = [l_col]
    h = max(1.3, float(getattr(l_col, "height", 1.3)), float(getattr(r_col, "height", 1.3)))
    div = _safe_line(UP * (h * 0.5), DOWN * (h * 0.5), color=roles["construction"], stroke_width=2.0)
    items.append(div)
    if names:
        mid_lbl = _wrapped_text_group(list(names)[:4], font_size=14, color=roles["muted"], max_chars=16, buff=0.08)
        items.append(mid_lbl)
    items.append(r_col)
    inner = VGroup(*items).arrange(RIGHT, buff=0.24, aligned_edge=UP)
    box = SurroundingRectangle(
        inner,
        color=roles["given"],
        fill_color=roles["card_fill"],
        fill_opacity=0.88,
        stroke_width=2.0,
        corner_radius=0.12,
        buff=0.16,
    )
    out = VGroup(box, inner)
    out._mm_tag = "branches"
    if zone is not None:
        _place_in_zone(out, zone, fill_w=0.96, fill_h=0.92)
    return out


def rule_banner(
    name: str,
    words: str,
    dsl_formula: str = "",
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "caption",
) -> VGroup:
    """Rule reminder banner showing rule name in words + formula (D14)."""
    roles = cdc_role_colors(palette_id)
    badge = _safe_text(_cap_str(f"[{name}]", 36), font_size=16, color=roles["highlight"], max_chars=36, weight=BOLD)
    w_grp = _wrapped_text_group(words, font_size=16, color=roles["text"], max_chars=40, buff=0.06)
    parts: list[Mobject] = [badge, w_grp]
    if str(dsl_formula or "").strip():
        f_m = _safe_text(_cap_str(dsl_formula, 40), font_size=17, color=roles["given"], max_chars=40, weight=BOLD)
        parts.append(f_m)
    content = VGroup(*parts).arrange(DOWN, buff=0.07, aligned_edge=LEFT)
    box = SurroundingRectangle(
        content,
        color=roles["highlight"],
        fill_color=roles["card_fill"],
        fill_opacity=0.92,
        stroke_width=2.0,
        corner_radius=0.10,
        buff=0.12,
    )
    out = VGroup(box, content)
    out._mm_tag = f"rule_banner({_cap_str(name, 16)})"
    if zone is not None:
        _place_in_zone(out, zone, fill_w=0.95, fill_h=0.90)
    return out


def link_arrow(
    a: Mobject,
    b: Mobject,
    note: str = "",
    palette_id: str | None = None,
) -> VGroup:
    """Curved arrow from mobject a to mobject b with a short note (D15)."""
    roles = cdc_role_colors(palette_id)
    p1 = a.get_right() if hasattr(a, "get_right") else ORIGIN
    p2 = b.get_left() if hasattr(b, "get_left") else RIGHT * 2.0
    if float(np.linalg.norm(np.array(p2) - np.array(p1))) < 0.25:
        p1 = ORIGIN
        p2 = RIGHT * 1.4
    arr = CurvedArrow(p1, p2, angle=0.45, color=roles["accent"], stroke_width=2.4)
    parts: list[Mobject] = [arr]
    if str(note or "").strip():
        lbl = _safe_text(_cap_str(note, 40), font_size=15, color=roles["accent"], max_chars=40, weight=BOLD)
        lbl.next_to(arr, UP, buff=0.08)
        parts.append(lbl)
    out = VGroup(*parts)
    out._mm_tag = "link_arrow"
    return out


def why_chain(
    title: str,
    chain_dsl: list[str],
    rule_name: str,
    rule_dsl: str,
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "stage",
) -> VGroup:
    """Closing 'Why this works' chain of equal expressions with named rule (D2)."""
    roles = cdc_role_colors(palette_id)
    hdr = _safe_text(_cap_str(f"WHY THIS WORKS: {title}", 40), font_size=18, color=roles["accent"], max_chars=40, weight=BOLD)
    chain_str = "  =  ".join(_cap_str(c, 18) for c in (chain_dsl or []))
    chain_m = _wrapped_text_group(chain_str, font_size=21, color=roles["answer"], max_chars=40, buff=0.08)
    rule_m = _safe_text(_cap_str(f"Rule: {rule_name} ({rule_dsl})", 40), font_size=16, color=roles["given"], max_chars=40, weight=BOLD)
    content = VGroup(hdr, chain_m, rule_m).arrange(DOWN, buff=0.14, aligned_edge=LEFT)
    box = SurroundingRectangle(
        content,
        color=roles["accent"],
        fill_color=roles["card_fill"],
        fill_opacity=0.94,
        stroke_width=2.6,
        corner_radius=0.14,
        buff=0.20,
    )
    out = VGroup(box, content)
    out._mm_tag = "why_chain"
    if zone is not None:
        _place_in_zone(out, zone, fill_w=0.95, fill_h=0.90)
    return out


def alt_form_box(
    dsl_original: str,
    dsl_alt: str,
    note: str = "I will explain why at the end",
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "stage",
) -> VGroup:
    """Boxed alternate question form beside original (D1)."""
    roles = cdc_role_colors(palette_id)
    hdr = _safe_text("ALSO GIVEN AS:", font_size=16, color=roles["highlight"], max_chars=24, weight=BOLD)
    alt_m = _wrapped_text_group(dsl_alt, font_size=20, color=roles["text"], max_chars=38, buff=0.08)
    note_m = _safe_text(_cap_str(note, 40), font_size=15, color=roles["muted"], max_chars=40)
    content = VGroup(hdr, alt_m, note_m).arrange(DOWN, buff=0.10, aligned_edge=LEFT)
    box = DashedVMobject(
        SurroundingRectangle(content, color=roles["highlight"], stroke_width=2.2, corner_radius=0.12, buff=0.16)
    )
    out = VGroup(box, content)
    out._mm_tag = "alt_form_box"
    if zone is not None:
        _place_in_zone(out, zone, fill_w=0.94, fill_h=0.88)
    return out


def number_line_visual(
    min_val: float = -5,
    max_val: float = 5,
    highlight_pts: list[float] | None = None,
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "stage",
) -> VGroup:
    """Clean palette-role number line without LaTeX tick dependency."""
    roles = cdc_role_colors(palette_id)
    nl = NumberLine(x_range=[min_val, max_val, 1], length=5.0, color=roles["text"], include_numbers=False)
    items: list[Mobject] = [nl]
    step = 1 if (max_val - min_val) <= 10 else 2
    for v in range(int(min_val), int(max_val) + 1, step):
        lbl = _safe_text(str(v), font_size=14, color=roles["muted"], max_chars=6)
        lbl.next_to(nl.n2p(v), DOWN, buff=0.12)
        items.append(lbl)
    for pt in list(highlight_pts or []):
        d = Dot(nl.n2p(float(pt)), color=roles["answer"], radius=0.09)
        pl = _safe_text(_fmt_num(float(pt)), font_size=15, color=roles["answer"], max_chars=8, weight=BOLD)
        pl.next_to(d, UP, buff=0.10)
        items.extend([d, pl])
    out = VGroup(*items)
    out._mm_tag = "number_line_visual"
    if zone is not None:
        _place_in_zone(out, zone, fill_w=0.95, fill_h=0.88)
    return out


def matrix_box(
    rows: list[list],
    label: str = "A",
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "stage",
) -> VGroup:
    """Draws a crisp bracketed matrix using Text + Lines (no MathTex)."""
    roles = cdc_role_colors(palette_id)
    row_mobs: list[Mobject] = []
    for r in rows:
        cell_mobs = [_safe_text(_cap_str(c, 8), font_size=20, color=roles["text"], max_chars=8, weight=BOLD) for c in r]
        row_mobs.append(VGroup(*cell_mobs).arrange(RIGHT, buff=0.35))
    body = VGroup(*row_mobs).arrange(DOWN, buff=0.20)
    h = max(0.8, body.height + 0.16)
    lb = _safe_line(body.get_left() + LEFT * 0.18 + UP * (h * 0.5), body.get_left() + LEFT * 0.18 + DOWN * (h * 0.5), color=roles["given"], stroke_width=2.6)
    rb = _safe_line(body.get_right() + RIGHT * 0.18 + UP * (h * 0.5), body.get_right() + RIGHT * 0.18 + DOWN * (h * 0.5), color=roles["given"], stroke_width=2.6)
    lbl_m = _safe_text(_cap_str(f"{label} =", 12), font_size=20, color=roles["given"], max_chars=12, weight=BOLD)
    lbl_m.next_to(lb, LEFT, buff=0.16)
    out = VGroup(lbl_m, lb, body, rb)
    out._mm_tag = "matrix_box"
    if zone is not None:
        _place_in_zone(out, zone, fill_w=0.92, fill_h=0.88)
    return out


def transform_grid(
    object_pts: list[tuple[float, float]],
    image_pts: list[tuple[float, float]],
    rule_text: str = "",
    palette_id: str | None = None,
    zone: str | _ZoneSpec | None = "stage",
) -> VGroup:
    """Coordinate grid plotting object polygon, mapped image polygon, and link arrows."""
    roles = cdc_role_colors(palette_id)
    ax = Axes(
        x_range=[-5, 5, 1],
        y_range=[-5, 5, 1],
        x_length=4.2,
        y_length=4.2,
        axis_config={"color": roles["muted"], "include_numbers": False},
        tips=False,
    )
    items: list[Mobject] = [ax]
    if len(object_pts) >= 2:
        o3 = [ax.c2p(float(x), float(y)) for x, y in object_pts]
        items.append(Polygon(*o3, color=roles["given"], stroke_width=2.8, fill_color=roles["given"], fill_opacity=0.22))
    if len(image_pts) >= 2:
        i3 = [ax.c2p(float(x), float(y)) for x, y in image_pts]
        items.append(Polygon(*i3, color=roles["answer"], stroke_width=2.8, fill_color=roles["answer"], fill_opacity=0.22))
    for k in range(min(len(object_pts), len(image_pts))):
        p_o = ax.c2p(float(object_pts[k][0]), float(object_pts[k][1]))
        p_i = ax.c2p(float(image_pts[k][0]), float(image_pts[k][1]))
        if float(np.linalg.norm(p_i - p_o)) > 0.15:
            items.append(DashedLine(p_o, p_i, color=roles["highlight"], stroke_width=1.8))
    if str(rule_text or "").strip():
        rt = _safe_text(_cap_str(rule_text, 40), font_size=15, color=roles["highlight"], max_chars=40, weight=BOLD)
        rt.next_to(ax, DOWN, buff=0.10)
        items.append(rt)
    out = VGroup(*items)
    out._mm_tag = "transform_grid"
    if zone is not None:
        _place_in_zone(out, zone, fill_w=0.95, fill_h=0.90)
    return out


# Attach Notebook Detail Engine helpers onto LessonScene as methods too
LessonScene.circle_part = lambda self, g, key=None, col="highlight": circle_part(g, key=key, col=col, palette_id=self.lesson_palette_id)
LessonScene.callout = lambda self, text, anchor=None, side="right", col="muted": callout(text, anchor=anchor, side=side, col=col, palette_id=self.lesson_palette_id)
LessonScene.shortcut_box = lambda self, name, dsl_formula, use_dsl, from_class=None: shortcut_box(name, dsl_formula, use_dsl, from_class=from_class, palette_id=self.lesson_palette_id)
LessonScene.bridge_line = lambda self, dsl_before, dsl_after, hidden_key="", note="": bridge_line(dsl_before, dsl_after, hidden_key=hidden_key, note=note, palette_id=self.lesson_palette_id)
LessonScene.procedure_arrows = lambda self, g, pairs=None, labels=None: procedure_arrows(g, pairs=pairs, labels=labels, palette_id=self.lesson_palette_id)
LessonScene.standard_tag = lambda self, form, coeffs=None: standard_tag(form, coeffs=coeffs, palette_id=self.lesson_palette_id)
LessonScene.method_split = lambda self, left_title, right_title, left_lines=None, right_lines=None: method_split(left_title, right_title, left_lines=left_lines, right_lines=right_lines, palette_id=self.lesson_palette_id)
LessonScene.factor_table = lambda self, product, target_sum, pairs, sign_rule="": factor_table(product, target_sum, pairs, sign_rule=sign_rule, palette_id=self.lesson_palette_id)
LessonScene.keypad_strip = lambda self, device, keys, display: keypad_strip(device, keys, display, palette_id=self.lesson_palette_id)
LessonScene.branches = lambda self, left, right, names=None: branches(left, right, names=names, palette_id=self.lesson_palette_id)
LessonScene.rule_banner = lambda self, name, words, dsl_formula="": rule_banner(name, words, dsl_formula=dsl_formula, palette_id=self.lesson_palette_id)
LessonScene.link_arrow = lambda self, a, b, note="": link_arrow(a, b, note=note, palette_id=self.lesson_palette_id)
LessonScene.why_chain = lambda self, title, chain_dsl, rule_name, rule_dsl: why_chain(title, chain_dsl, rule_name, rule_dsl, palette_id=self.lesson_palette_id)
LessonScene.alt_form_box = lambda self, dsl_original, dsl_alt, note="I will explain why at the end": alt_form_box(dsl_original, dsl_alt, note=note, palette_id=self.lesson_palette_id)


class _DynamicServiceModule:
    def __getattr__(self, name: str):
        if name.endswith("Service"):
            return _BaseSpeechServiceShim
        return _DynamicServiceModule()


services = _DynamicServiceModule()


def __getattr__(name: str):
    if name.endswith("Service"):
        return _BaseSpeechServiceShim
    raise AttributeError(f"module 'cdc_math_lib' has no attribute {name!r}")


# ============================================================================
# Manim Slides compatibility layer (one-click PowerPoint-style slide decks)
# ============================================================================
class _SlideMixin:
    """Drop-in compatibility mixin for `manim_slides` (`Slide`, `ThreeDSlide`, etc.).

    Records exact `self.time` boundaries whenever `self.next_slide(...)` is called
    and writes `slide_events.json` during `tear_down()` so MathMotion Studio can
    slice the rendered Manim MP4 into zero-lag click-to-advance slide clips.
    """

    def _mm_get_slide_time(self) -> float:
        try:
            return max(0.0, float(getattr(getattr(self, "renderer", None), "time", getattr(self, "time", 0.0)) or 0.0))
        except Exception:
            return 0.0

    def _mm_ensure_slide_state(self):
        if not hasattr(self, "_mm_slide_events"):
            self._mm_slide_events = []
        if not hasattr(self, "_mm_slide_start_sec"):
            self._mm_slide_start_sec = 0.0
        if not hasattr(self, "_mm_slide_loop_active"):
            self._mm_slide_loop_active = False

    def start_loop(self, *args, **kwargs):
        self._mm_ensure_slide_state()
        self._mm_slide_loop_active = True

    def end_loop(self, *args, **kwargs):
        self._mm_ensure_slide_state()
        self._mm_slide_loop_active = False

    def next_section(self, name: str = "", *args, **kwargs):
        # Allow Manim/Slides scripts that call next_section as a slide divider
        super_ns = getattr(super(), "next_section", None)
        if callable(super_ns):
            try:
                return super_ns(name, *args, **kwargs)
            except Exception:
                pass
        return None

    def next_slide(
        self,
        name: str | None = None,
        loop: bool = False,
        auto_next: bool = False,
        playback_rate: float = 1.0,
        notes: str = "",
        title: str | None = None,
        **kwargs,
    ):
        self._mm_ensure_slide_state()
        start_sec = float(self._mm_slide_start_sec)
        end_sec = self._mm_get_slide_time()
        just_closed_vo = bool(getattr(self, "_mm_just_closed_voiceover", False))
        # A2 / S5: Never add a 0.25s silent wait right after a voiceover block closes.
        if end_sec - start_sec < 0.08 and not just_closed_vo:
            try:
                self.wait(0.25)
                end_sec = self._mm_get_slide_time()
            except Exception:
                end_sec = start_sec + 0.25

        idx = len(self._mm_slide_events)
        resolved_title = str(title if title is not None else (name if name is not None else "")).strip()
        if not resolved_title:
            resolved_title = f"Slide {idx + 1}"
        resolved_notes = str(notes if notes is not None else kwargs.get("note", "")).strip()
        try:
            rate = float(playback_rate or 1.0)
            rate = max(0.25, min(3.0, rate))
        except Exception:
            rate = 1.0

        seg_index = None
        if just_closed_vo and not getattr(self, "_mm_vo_block_has_slide_event", False):
            raw_seg_idx = getattr(self, "_mm_last_vo_segment_index", None)
            if isinstance(raw_seg_idx, int) and raw_seg_idx >= 0:
                seg_index = raw_seg_idx
                self._mm_vo_block_has_slide_event = True
        self._mm_just_closed_voiceover = False

        ev = {
            "index": idx,
            "startSec": round(start_sec, 4),
            "endSec": round(max(start_sec + 0.05, end_sec), 4),
            "title": resolved_title[:120],
            "notes": resolved_notes[:1200],
            "loop": bool(loop or self._mm_slide_loop_active),
            "autoNext": bool(auto_next),
            "playbackRate": rate,
        }
        if seg_index is not None:
            ev["segmentIndex"] = seg_index
        self._mm_slide_events.append(ev)
        self._mm_slide_start_sec = end_sec
        return ev

    def pause(self, duration: float = 0.5, *args, **kwargs):
        try:
            return self.wait(max(0.05, float(duration)))
        except Exception:
            return None

    def wipe(self, current=None, future=None, *args, **kwargs):
        anims = []
        if current is not None:
            try:
                anims.append(FadeOut(current))
            except Exception:
                pass
        if future is not None:
            try:
                anims.append(FadeIn(future))
            except Exception:
                pass
        if anims:
            try:
                self.play(*anims)
            except Exception:
                pass

    def tear_down(self, *args, **kwargs):
        self._mm_ensure_slide_state()
        cur_t = self._mm_get_slide_time()
        # Capture trailing animation after the last self.next_slide() call
        trailing_seg_index = None
        if getattr(self, "_mm_just_closed_voiceover", False) and not getattr(self, "_mm_vo_block_has_slide_event", False):
            raw_seg_idx = getattr(self, "_mm_last_vo_segment_index", None)
            if isinstance(raw_seg_idx, int) and raw_seg_idx >= 0:
                trailing_seg_index = raw_seg_idx
                self._mm_vo_block_has_slide_event = True
            self._mm_just_closed_voiceover = False

        if len(self._mm_slide_events) == 0:
            trailing_ev = {
                "index": 0,
                "startSec": 0.0,
                "endSec": round(max(0.25, cur_t), 4),
                "title": "Slide 1",
                "notes": "",
                "loop": bool(self._mm_slide_loop_active),
                "autoNext": False,
                "playbackRate": 1.0,
            }
            if trailing_seg_index is not None:
                trailing_ev["segmentIndex"] = trailing_seg_index
            self._mm_slide_events.append(trailing_ev)
        elif cur_t - float(self._mm_slide_start_sec) >= 0.4 or trailing_seg_index is not None:
            idx = len(self._mm_slide_events)
            trailing_ev = {
                "index": idx,
                "startSec": round(float(self._mm_slide_start_sec), 4),
                "endSec": round(max(float(self._mm_slide_start_sec) + 0.05, cur_t), 4),
                "title": f"Slide {idx + 1}",
                "notes": "",
                "loop": bool(self._mm_slide_loop_active),
                "autoNext": False,
                "playbackRate": 1.0,
            }
            if trailing_seg_index is not None:
                trailing_ev["segmentIndex"] = trailing_seg_index
            self._mm_slide_events.append(trailing_ev)

        try:
            import json as _slide_json
            out_path = globals().get("_MM_SLIDE_EVENTS_PATH") or os.path.join(os.getcwd(), "slide_events.json")
            with open(out_path, "w", encoding="utf-8") as _sf:
                _slide_json.dump(self._mm_slide_events, _sf)
        except Exception:
            pass

        super_td = getattr(super(), "tear_down", None)
        if callable(super_td):
            return super_td(*args, **kwargs)
        return None


_BaseThreeDScene = globals().get("ThreeDScene") or Scene
_BaseMovingCameraScene = globals().get("MovingCameraScene") or Scene
_BaseZoomedScene = globals().get("ZoomedScene") or Scene
_BaseVectorScene = globals().get("VectorScene") or Scene
_BaseLinearTransformScene = globals().get("LinearTransformationScene") or Scene


class Slide(_SlideMixin, Scene):
    pass


class ThreeDSlide(_SlideMixin, _BaseThreeDScene):
    pass


class MovingCameraSlide(_SlideMixin, _BaseMovingCameraScene):
    pass


class ZoomedSlide(_SlideMixin, _BaseZoomedScene):
    pass


class VectorSlide(_SlideMixin, _BaseVectorScene):
    pass


class LinearTransformationSlide(_SlideMixin, _BaseLinearTransformScene):
    pass


class VoiceoverSlide(_SlideMixin, VoiceoverScene):
    pass


class LessonSlide(_SlideMixin, LessonScene):
    pass



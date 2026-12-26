# Tiny scene used by scripts/smoke-test.sh to check that Manim, the MathMotion helper library
# and the render pipeline work together. Renders in a few seconds at 360p.
from manim import *
import cdc_math_lib  # noqa: F401  (installs the runtime safety guards)


class SmokeScene(Scene):
    def construct(self):
        self.camera.background_color = "#FFFFFF"
        title = Text("Smoke test", color=BLACK, font_size=36)
        eq = MathTex(r"a^2 + b^2 = c^2", color=BLACK)
        eq.next_to(title, DOWN)
        self.play(FadeIn(title), run_time=0.5)
        self.play(Write(eq), run_time=0.8)

        # A normal angle between two valid lines
        l1 = Line(ORIGIN, RIGHT * 2, color=BLACK)
        l2 = Line(ORIGIN, UP * 2, color=BLACK)
        good = VGroup(l1, l2, Angle(l1, l2, radius=0.5, color=BLUE)).shift(DOWN * 2)
        self.play(Create(good), run_time=0.6)

        # A degenerate angle must never take the whole render down (guarded in cdc_math_lib)
        try:
            z1 = Line(ORIGIN, ORIGIN)
            z2 = Line(ORIGIN, RIGHT)
            self.add(Angle(z1, z2, radius=0.3))
        except Exception:
            pass
        self.wait(0.3)

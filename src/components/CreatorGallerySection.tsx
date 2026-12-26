import React, { useState } from 'react';
import { Check, Copy, Download, Sparkles } from 'lucide-react';
export type CreatorCategory =
  | 'Animo Cards'
  | '3Blue1Brown'
  | '3D Surfaces & Geometry'
  | 'Complex Graphs';

export interface CreatorTemplate {
  id: string;
  title: string;
  category: CreatorCategory;
  creatorInspiration: string;
  is3D: boolean;
  durationHintSec: number;
  description: string;
  techniques: string[];
  sceneClassName: string;
  code: string;
}

const STUDIO_PREAMBLE = `from manim import *
from cdc_math_lib import *

MM_PART = ""
MM_MATH_FONT = ""

def _pick_math_font():
    try:
        import manimpango
        have = set(manimpango.list_fonts())
    except Exception:
        return ""
    for f in (MM_MATH_FONT, "Latin Modern Roman", "STIX Two Text", "Liberation Serif", "Noto Serif", "DejaVu Serif", "Serif"):
        if f and f in have:
            return f
    return ""

MATH_FONT = _pick_math_font()
_TEXT_CACHE = {}

def cached_text(s, font_size=30, color=TEXT_DARK, slant=NORMAL, weight=NORMAL):
    key = (str(s), round(float(font_size), 1), str(color), MATH_FONT, str(slant), str(weight))
    if key not in _TEXT_CACHE:
        _TEXT_CACHE[key] = Text(str(s), font_size=font_size, color=color, font=MATH_FONT, slant=slant, weight=weight)
    return _TEXT_CACHE[key].copy()
`;

const SYNC_METHODS = `    def setup(self):
        self._bs = 1.0
        self._blk_dur = 0.0
        self._blk_t0 = 0.0

    def _want(self, i):
        return (not MM_PART) or (str(i) in PART_BLOCKS.get(MM_PART, []))

    def fit_block(self, tracker, idx):
        plan = PLAN.get(idx, 0.0)
        try:
            dur = float(tracker.duration)
        except Exception:
            dur = 0.0
        if plan > 0.5 and dur > 1.0:
            self._bs = max(0.45, min(2.6, (dur * 0.97) / (plan * SPEED)))
        else:
            self._bs = 1.0
        self._blk_dur = dur
        self._blk_t0 = self.renderer.time
        print("SYNC block %d voice %.1fs plan %.1fs scale %.2f" % (idx, dur, plan, self._bs), flush=True)

    def sync_end(self):
        left = getattr(self, "_blk_dur", 0.0) - (self.renderer.time - getattr(self, "_blk_t0", 0.0))
        if left > 0.05:
            self.wait(left)
        elif left < -0.4:
            print("SYNC overrun %.1fs (animation longer than voice)" % (-left), flush=True)

    def p(self, *anims, run_time=0.9):
        rt = max(0.12, float(run_time) * SPEED * getattr(self, "_bs", 1.0))
        self.play(*anims, run_time=rt)

    def pause(self, t=0.4):
        self.wait(max(0.05, float(t) * SPEED * getattr(self, "_bs", 1.0)))
`;

const CODE_INDICES_FULL = `${STUDIO_PREAMBLE}
SPEED = 1.0
PLAN = {0: 10.0, 1: 12.0, 2: 14.0, 3: 16.0, 4: 18.0, 5: 18.0, 6: 16.0, 7: 14.0}
CHAPTER_TITLES = {
    "1": "Hook & Substitution",
    "2": "Factorise, Solve & Exam Tip",
}
PART_BLOCKS = {
    "1": ["0", "1", "2", "3"],
    "2": ["4", "5", "6", "7"],
}

class IndicesFull(LessonScene):
${SYNC_METHODS}
    def step_hook(self):
        self.clear()
        box = RoundedRectangle(width=2.2, height=1.5, corner_radius=0.22, color=ACCENT, stroke_width=3.5)
        qmark = cached_text("?", font_size=56, color=ACCENT, weight=BOLD).move_to(box)
        eq = cached_text("7^x + 1/7^x = 50/7", font_size=34, color=TEXT_DARK).next_to(box, DOWN, buff=0.45)
        clue = cached_text("Find hidden x", font_size=24, color=HIGHLIGHT).next_to(box, UP, buff=0.35)
        self.p(FadeIn(box, scale=0.8), GrowFromCenter(qmark), run_time=0.8)
        self.p(Write(eq), FadeIn(clue, shift=UP * 0.2), run_time=1.0)
        self.p(Indicate(box, color=HIGHLIGHT), run_time=0.7)
        title = cached_text("Indices Equations", font_size=34, color=PRIMARY).to_edge(UP, buff=0.35)
        self.p(FadeIn(title), run_time=0.7)

    def step_intuition(self):
        self.clear()
        hdr = cached_text("Fraction Bridge", font_size=30, color=PRIMARY).to_edge(UP, buff=0.35)
        left = cached_text("7^(1) = 7", font_size=32, color=SECONDARY).shift(LEFT * 2.5 + UP * 0.5)
        right = cached_text("7^(-1) = 1/7", font_size=32, color=RESULT).shift(RIGHT * 2.5 + UP * 0.5)
        sum_lbl = cached_text("7 + 1/7 = 50/7", font_size=34, color=HIGHLIGHT).shift(DOWN * 0.8)
        arrow = Arrow(left.get_right(), right.get_left(), buff=0.25, color=CONSTRUCTION)
        self.p(Write(hdr), FadeIn(left), FadeIn(right), GrowArrow(arrow), run_time=1.0)
        self.p(Write(sum_lbl), run_time=0.9)

    def step_substitution(self):
        self.clear()
        hdr = cached_text("Let 7^x = a", font_size=30, color=PRIMARY).to_edge(UP, buff=0.35)
        l1 = cached_text("7^x + 1/7^x = 50/7", font_size=30, color=TEXT_DARK).shift(UP * 1.1)
        l2 = cached_text("a + 1/a = 50/7", font_size=32, color=SECONDARY).shift(UP * 0.2)
        l3 = cached_text("(a^2 + 1)/a = 50/7", font_size=32, color=HIGHLIGHT).shift(DOWN * 0.7)
        self.p(FadeIn(hdr), Write(l1), run_time=0.9)
        self.p(TransformFromCopy(l1, l2), run_time=1.0)
        self.p(Write(l3), run_time=1.0)

    def step_cross_mult(self):
        self.clear()
        hdr = cached_text("Cross Multiplication", font_size=30, color=PRIMARY).to_edge(UP, buff=0.35)
        l1 = cached_text("7(a^2 + 1) = 50a", font_size=32, color=SECONDARY).shift(UP * 0.9)
        l2 = cached_text("7a^2 + 7 = 50a", font_size=32, color=TEXT_DARK).shift(UP * 0.05)
        l3 = cached_text("7a^2 - 50a + 7 = 0", font_size=34, color=HIGHLIGHT).shift(DOWN * 0.9)
        self.p(FadeIn(hdr), Write(l1), run_time=1.0)
        self.p(Write(l2), run_time=0.9)
        self.p(Write(l3), run_time=0.9)

    def step_factorise(self):
        self.clear()
        hdr = cached_text("Mid-Term Split", font_size=30, color=PRIMARY).to_edge(UP, buff=0.35)
        l1 = cached_text("7 * 7 = 49, 49 + 1 = 50", font_size=28, color=CONSTRUCTION).shift(UP * 1.1)
        l2 = cached_text("7a^2 - 49a - 1a + 7 = 0", font_size=30, color=TEXT_DARK).shift(UP * 0.25)
        l3 = cached_text("7a(a - 7) - 1(a - 7) = 0", font_size=30, color=SECONDARY).shift(DOWN * 0.55)
        l4 = cached_text("(a - 7)(7a - 1) = 0", font_size=32, color=RESULT).shift(DOWN * 1.4)
        self.p(FadeIn(hdr), Write(l1), run_time=0.9)
        self.p(Write(l2), run_time=0.9)
        self.p(Write(l3), run_time=0.9)
        self.p(Write(l4), run_time=0.9)

    def step_solve_x(self):
        self.clear()
        hdr = cached_text("Same Base Rule", font_size=30, color=PRIMARY).to_edge(UP, buff=0.35)
        c1 = cached_text("Case One: a = 7 -> 7^x = 7^1 -> x = 1", font_size=28, color=SECONDARY).shift(UP * 0.7)
        c2 = cached_text("Case Two: 7a = 1 -> 7^x = 7^(-1) -> x = -1", font_size=28, color=RESULT).shift(DOWN * 0.25)
        res = cached_text("Solution: x = 1, -1", font_size=34, color=HIGHLIGHT).shift(DOWN * 1.35)
        self.p(FadeIn(hdr), Write(c1), run_time=1.0)
        self.p(Write(c2), run_time=1.0)
        self.p(Write(res), Indicate(res, color=HIGHLIGHT), run_time=0.9)

    def step_exam_tip(self):
        self.clear()
        hdr = cached_text("Exam Tip", font_size=32, color=ALERT).to_edge(UP, buff=0.35)
        card = RoundedRectangle(width=9.6, height=3.2, corner_radius=0.2, color=ALERT, stroke_width=2.5)
        t1 = cached_text("Show bracket step: 7(a^2 + 1)", font_size=28, color=TEXT_DARK).shift(UP * 0.45)
        t2 = cached_text("Write power one: 7 = 7^1", font_size=28, color=RESULT).shift(DOWN * 0.45)
        self.p(Create(card), Write(hdr), FadeIn(t1), FadeIn(t2), run_time=1.1)

    def step_recap(self):
        self.clear()
        hdr = cached_text("Your Turn", font_size=32, color=PRIMARY).to_edge(UP, buff=0.35)
        q = cached_text("Try: 5^x + 1/5^x = 26/5", font_size=34, color=SECONDARY)
        self.p(FadeIn(hdr), Write(q), run_time=1.0)

    def construct(self):
        if self._want(0):
            with self.voiceover(text=("Look at seven to the power x plus one over seven to the power x equals fifty over seven. What hidden exponent solves both sides at once?")) as tr:
                self.fit_block(tr, 0)
                self.step_hook()
                self.sync_end()
        if self._want(1):
            with self.voiceover(text=("Think about seven plus one over seven. Seven to the power minus one is one over seven, and their sum gives fifty over seven.")) as tr:
                self.fit_block(tr, 1)
                self.step_intuition()
                self.sync_end()
        if self._want(2):
            with self.voiceover(text=("Let us substitute seven to the power x equals a. Now the equation becomes a plus one over a equals fifty over seven.")) as tr:
                self.fit_block(tr, 2)
                self.step_substitution()
                self.sync_end()
        if self._want(3):
            with self.voiceover(text=("Multiply diagonally by cross multiplication to get seven bracket a square plus one equals fifty a, which forms seven a square minus fifty a plus seven equals zero.")) as tr:
                self.fit_block(tr, 3)
                self.step_cross_mult()
                self.sync_end()
        if self._want(4):
            with self.voiceover(text=("Apply mid term split using forty nine times one equals forty nine. Factor out seven a and minus one to get a minus seven multiplied by seven a minus one equals zero.")) as tr:
                self.fit_block(tr, 4)
                self.step_factorise()
                self.sync_end()
        if self._want(5):
            with self.voiceover(text=("By the zero product rule, a equals seven gives x equals one, and seven a equals one gives seven to the power minus one, so x equals minus one.")) as tr:
                self.fit_block(tr, 5)
                self.step_solve_x()
                self.sync_end()
        if self._want(6):
            with self.voiceover(text=("Exam tip: always write the bracket step before distributive law, and clearly show seven equals seven to the power one.")) as tr:
                self.fit_block(tr, 6)
                self.step_exam_tip()
                self.sync_end()
        if self._want(7):
            with self.voiceover(text=("Pause the video and test yourself on five to the power x plus one over five to the power x equals twenty six over five.")) as tr:
                self.fit_block(tr, 7)
                self.step_recap()
                self.sync_end()
`;

const CODE_BALLS_IN_BAG = `${STUDIO_PREAMBLE}
SPEED = 1.0
PLAN = {0: 10.0, 1: 12.0, 2: 15.0, 3: 15.0, 4: 12.0}
CHAPTER_TITLES = {"1": "Bag Hook & Comparison", "2": "With vs Without Replacement"}
PART_BLOCKS = {"1": ["0", "1"], "2": ["2", "3", "4"]}

class BallsInBag(LessonScene):
${SYNC_METHODS}
    def _make_bag(self, x_shift, tag, red_n, blue_n):
        box = RoundedRectangle(width=3.8, height=2.6, corner_radius=0.22, color=SECONDARY, stroke_width=2.5).shift(RIGHT * x_shift)
        balls = VGroup()
        for idx in range(red_n):
            balls.add(Dot(radius=0.22, color=ALERT).move_to(box.get_center() + LEFT * (1.2 - idx * 0.55) + UP * 0.35))
        for idx in range(blue_n):
            balls.add(Dot(radius=0.22, color=SECONDARY).move_to(box.get_center() + LEFT * (0.7 - idx * 0.65) + DOWN * 0.4))
        lbl = cached_text(tag, font_size=24, color=TEXT_DARK).next_to(box, UP, buff=0.25)
        return VGroup(box, balls, lbl)

    def step_hook(self):
        self.clear()
        b_with = self._make_bag(-2.8, "Bag A: Put Back", 5, 3)
        b_no = self._make_bag(2.8, "Bag B: Keep Out", 5, 3)
        q = cached_text("Same Color Chance?", font_size=34, color=HIGHLIGHT).to_edge(DOWN, buff=0.7)
        self.p(FadeIn(b_with), FadeIn(b_no), Write(q), run_time=1.0)
        self.p(Indicate(b_with, color=HIGHLIGHT), Indicate(b_no, color=RESULT), run_time=0.8)
        title = cached_text("Bag Probability", font_size=34, color=PRIMARY).to_edge(UP, buff=0.35)
        self.p(FadeIn(title), run_time=0.7)

    def step_first_draw(self):
        self.clear()
        hdr = cached_text("First Draw: 8 Total Balls", font_size=30, color=PRIMARY).to_edge(UP, buff=0.35)
        r_lbl = cached_text("P(Red 1) = 5/8", font_size=32, color=ALERT).shift(UP * 0.5)
        b_lbl = cached_text("P(Blue 1) = 3/8", font_size=32, color=SECONDARY).shift(DOWN * 0.5)
        self.p(FadeIn(hdr), Write(r_lbl), Write(b_lbl), run_time=1.1)

    def step_with_replacement(self):
        self.clear()
        hdr = cached_text("With Replacement (Total stays 8)", font_size=28, color=PRIMARY).to_edge(UP, buff=0.35)
        l1 = cached_text("P(RR) = (5/8) * (5/8) = 25/64", font_size=28, color=ALERT).shift(UP * 0.6)
        l2 = cached_text("P(BB) = (3/8) * (3/8) = 9/64", font_size=28, color=SECONDARY).shift(DOWN * 0.15)
        l3 = cached_text("P(Same) = 34/64 = 17/32", font_size=32, color=RESULT).shift(DOWN * 1.1)
        self.p(FadeIn(hdr), Write(l1), Write(l2), run_time=1.1)
        self.p(Write(l3), run_time=0.9)

    def step_without_replacement(self):
        self.clear()
        hdr = cached_text("Without Replacement (Total becomes 7)", font_size=28, color=PRIMARY).to_edge(UP, buff=0.35)
        l1 = cached_text("P(RR) = (5/8) * (4/7) = 20/56", font_size=28, color=ALERT).shift(UP * 0.6)
        l2 = cached_text("P(BB) = (3/8) * (2/7) = 6/56", font_size=28, color=SECONDARY).shift(DOWN * 0.15)
        l3 = cached_text("P(Same) = 26/56 = 13/28", font_size=32, color=HIGHLIGHT).shift(DOWN * 1.1)
        self.p(FadeIn(hdr), Write(l1), Write(l2), run_time=1.1)
        self.p(Write(l3), run_time=0.9)

    def step_compare(self):
        self.clear()
        hdr = cached_text("Comparison Verdict", font_size=32, color=PRIMARY).to_edge(UP, buff=0.35)
        c1 = cached_text("With replacement: 17/32 = 0.531", font_size=30, color=RESULT).shift(UP * 0.45)
        c2 = cached_text("Without replacement: 13/28 = 0.464", font_size=30, color=HIGHLIGHT).shift(DOWN * 0.45)
        self.p(FadeIn(hdr), Write(c1), Write(c2), run_time=1.1)

    def construct(self):
        if self._want(0):
            with self.voiceover(text=("Two bags each hold five red balls and three blue balls. Before we calculate, guess: is drawing the same color more likely with replacement or without replacement?")) as tr:
                self.fit_block(tr, 0)
                self.step_hook()
                self.sync_end()
        if self._want(1):
            with self.voiceover(text=("On the first draw, total outcomes equal eight, so probability of red is five over eight and blue is three over eight.")) as tr:
                self.fit_block(tr, 1)
                self.step_first_draw()
                self.sync_end()
        if self._want(2):
            with self.voiceover(text=("With replacement, we put the ball back so denominator stays eight. Same color equals twenty five over sixty four plus nine over sixty four, giving seventeen over thirty two.")) as tr:
                self.fit_block(tr, 2)
                self.step_with_replacement()
                self.sync_end()
        if self._want(3):
            with self.voiceover(text=("Without replacement, total drops to seven on the second draw. Adding red red and blue blue gives twenty six over fifty six, or thirteen over twenty eight.")) as tr:
                self.fit_block(tr, 3)
                self.step_without_replacement()
                self.sync_end()
        if self._want(4):
            with self.voiceover(text=("Therefore, with replacement gives a higher probability because the favorite ball goes back into the bag.")) as tr:
                self.fit_block(tr, 4)
                self.step_compare()
                self.sync_end()
`;

const CODE_DECK_52 = `${STUDIO_PREAMBLE}
SPEED = 1.0
PLAN = {0: 10.0, 1: 12.0, 2: 14.0, 3: 14.0, 4: 12.0}
CHAPTER_TITLES = {"1": "Deck Structure", "2": "Card Events & Addition Rule"}
PART_BLOCKS = {"1": ["0", "1"], "2": ["2", "3", "4"]}

class DeckOf52Scene(LessonScene):
${SYNC_METHODS}
    def step_hook(self):
        self.clear()
        cards = VGroup(*[
            RoundedRectangle(width=1.4, height=2.0, corner_radius=0.14, color=SECONDARY if i % 2 == 0 else ALERT, stroke_width=3).shift(RIGHT * (i - 1.5) * 1.1)
            for i in range(4)
        ])
        q = cached_text("King or Diamond?", font_size=34, color=HIGHLIGHT).next_to(cards, DOWN, buff=0.55)
        self.p(LaggedStart(*[FadeIn(c, shift=UP * 0.25) for c in cards], lag_ratio=0.12), Write(q), run_time=1.0)
        title = cached_text("Deck of 52 Cards", font_size=34, color=PRIMARY).to_edge(UP, buff=0.35)
        self.p(FadeIn(title), run_time=0.7)

    def step_suits(self):
        self.clear()
        hdr = cached_text("Four Suits x 13 Cards = 52", font_size=30, color=PRIMARY).to_edge(UP, buff=0.35)
        s1 = cached_text("Spades (Black): 13", font_size=28, color=TEXT_DARK).shift(LEFT * 2.7 + UP * 0.5)
        s2 = cached_text("Clubs (Black): 13", font_size=28, color=TEXT_DARK).shift(LEFT * 2.7 + DOWN * 0.35)
        s3 = cached_text("Hearts (Red): 13", font_size=28, color=ALERT).shift(RIGHT * 2.7 + UP * 0.5)
        s4 = cached_text("Diamonds (Red): 13", font_size=28, color=ALERT).shift(RIGHT * 2.7 + DOWN * 0.35)
        self.p(FadeIn(hdr), Write(s1), Write(s2), Write(s3), Write(s4), run_time=1.2)

    def step_overlap(self):
        self.clear()
        hdr = cached_text("Watch the King of Diamonds", font_size=30, color=PRIMARY).to_edge(UP, buff=0.35)
        l1 = cached_text("P(King) = 4/52", font_size=30, color=SECONDARY).shift(UP * 0.85)
        l2 = cached_text("P(Diamond) = 13/52", font_size=30, color=ALERT).shift(UP * 0.1)
        l3 = cached_text("Overlap: P(King and Diamond) = 1/52", font_size=28, color=HIGHLIGHT).shift(DOWN * 0.75)
        self.p(FadeIn(hdr), Write(l1), Write(l2), Write(l3), run_time=1.2)

    def step_result(self):
        self.clear()
        hdr = cached_text("Addition Rule Result", font_size=30, color=PRIMARY).to_edge(UP, buff=0.35)
        eq1 = cached_text("4/52 + 13/52 - 1/52 = 16/52", font_size=32, color=SECONDARY).shift(UP * 0.35)
        eq2 = cached_text("Simplified = 4/13", font_size=36, color=RESULT).shift(DOWN * 0.65)
        self.p(FadeIn(hdr), Write(eq1), run_time=1.0)
        self.p(Write(eq2), Indicate(eq2, color=HIGHLIGHT), run_time=0.9)

    def step_tip(self):
        self.clear()
        hdr = cached_text("Exam Tip", font_size=32, color=ALERT).to_edge(UP, buff=0.35)
        tip = cached_text("Subtract overlap once: 16/52 = 4/13", font_size=30, color=TEXT_DARK)
        self.p(FadeIn(hdr), Write(tip), run_time=1.0)

    def construct(self):
        if self._want(0):
            with self.voiceover(text=("Out of fifty two playing cards, why is the chance of a king or a diamond not simply four plus thirteen over fifty two?")) as tr:
                self.fit_block(tr, 0)
                self.step_hook()
                self.sync_end()
        if self._want(1):
            with self.voiceover(text=("A standard pack has fifty two cards split into four suits of thirteen cards each: twenty six black and twenty six red.")) as tr:
                self.fit_block(tr, 1)
                self.step_suits()
                self.sync_end()
        if self._want(2):
            with self.voiceover(text=("The king of diamonds belongs to both sets, so counting four kings and thirteen diamonds counts that one card twice.")) as tr:
                self.fit_block(tr, 2)
                self.step_overlap()
                self.sync_end()
        if self._want(3):
            with self.voiceover(text=("Subtract one over fifty two to get sixteen over fifty two, which simplifies cleanly to four over thirteen.")) as tr:
                self.fit_block(tr, 3)
                self.step_result()
                self.sync_end()
        if self._want(4):
            with self.voiceover(text=("Exam tip: always check for non mutually exclusive overlap cards before adding fractions.")) as tr:
                self.fit_block(tr, 4)
                self.step_tip()
                self.sync_end()
`;

const CODE_SPHERE_ORANGE = `${STUDIO_PREAMBLE}
SPEED = 1.0
PLAN = {0: 10.0, 1: 12.0, 2: 14.0, 3: 14.0}
CHAPTER_TITLES = {"1": "3D Orange Peel Discovery", "2": "Radius Seven Numerical"}
PART_BLOCKS = {"1": ["0", "1"], "2": ["2", "3"]}

class SphereTsaOrange(ThreeDScene):
${SYNC_METHODS}
    def construct(self):
        self.set_camera_orientation(phi=70 * DEGREES, theta=-45 * DEGREES)
        if self._want(0):
            with self.voiceover(text=("If we peel one round orange completely flat, how many circles of the exact same radius will that peel fill?")) as tr:
                self.fit_block(tr, 0)
                sphere = Sphere(radius=1.3, resolution=(20, 20), color=HIGHLIGHT)
                self.p(Create(sphere), run_time=1.2)
                self.move_camera(theta=20 * DEGREES, run_time=1.1)
                q_lbl = cached_text("How many circles?", font_size=30, color=HIGHLIGHT).to_edge(UP, buff=0.35)
                self.add_fixed_in_frame_mobjects(q_lbl)
                self.p(FadeIn(q_lbl), run_time=0.8)
                self.sync_end()
        if self._want(1):
            with self.voiceover(text=("Orange peel pieces fill exactly four identical flat circles of radius r, proving Total Surface Area equals four pi r square.")) as tr:
                self.fit_block(tr, 1)
                self.clear()
                self.set_camera_orientation(phi=0 * DEGREES, theta=-90 * DEGREES)
                hdr = cached_text("4 Circles Fill the Peel", font_size=30, color=PRIMARY).to_edge(UP, buff=0.35)
                circles = VGroup(*[
                    Circle(radius=0.85, color=HIGHLIGHT, fill_opacity=0.28, stroke_width=3).shift(RIGHT * (i - 1.5) * 2.15)
                    for i in range(4)
                ])
                formula = cached_text("TSA = 4 * pi * r^2", font_size=36, color=RESULT).to_edge(DOWN, buff=0.7)
                self.add_fixed_in_frame_mobjects(hdr, circles, formula)
                self.p(FadeIn(hdr), LaggedStart(*[Create(c) for c in circles], lag_ratio=0.15), Write(formula), run_time=1.3)
                self.sync_end()
        if self._want(2):
            with self.voiceover(text=("Take radius r equals seven centimetres and pi equals twenty two over seven. Four times twenty two over seven times forty nine equals six hundred sixteen square centimetres.")) as tr:
                self.fit_block(tr, 2)
                self.clear()
                hdr = cached_text("Numerical: r = 7 cm", font_size=30, color=PRIMARY).to_edge(UP, buff=0.35)
                s1 = cached_text("TSA = 4 * (22/7) * 7 * 7", font_size=32, color=SECONDARY).shift(UP * 0.45)
                s2 = cached_text("TSA = 4 * 22 * 7 = 616 cm^2", font_size=34, color=RESULT).shift(DOWN * 0.55)
                self.add_fixed_in_frame_mobjects(hdr, s1, s2)
                self.p(FadeIn(hdr), Write(s1), Write(s2), run_time=1.2)
                self.sync_end()
        if self._want(3):
            with self.voiceover(text=("For a solid hemisphere, add the flat circular base, giving three pi r square. Keep practice clear and geometric.")) as tr:
                self.fit_block(tr, 3)
                self.clear()
                hdr = cached_text("Hemisphere Reminder", font_size=30, color=PRIMARY).to_edge(UP, buff=0.35)
                h1 = cached_text("Curved Surface = 2 * pi * r^2", font_size=30, color=SECONDARY).shift(UP * 0.4)
                h2 = cached_text("Solid Total Area = 3 * pi * r^2", font_size=32, color=HIGHLIGHT).shift(DOWN * 0.5)
                self.add_fixed_in_frame_mobjects(hdr, h1, h2)
                self.p(FadeIn(hdr), Write(h1), Write(h2), run_time=1.1)
                self.sync_end()
`;

const CODE_BEARINGS = `${STUDIO_PREAMBLE}
SPEED = 1.0
PLAN = {0: 10.0, 1: 12.0, 2: 14.0, 3: 14.0}
CHAPTER_TITLES = {"1": "North Clockwise Rule", "2": "Reverse Bearing"}
PART_BLOCKS = {"1": ["0", "1"], "2": ["2", "3"]}

class BearingsLesson(LessonScene):
${SYNC_METHODS}
    def step_hook(self):
        self.clear()
        circle = Circle(radius=1.7, color=CONSTRUCTION, stroke_width=2.5)
        north = Arrow(ORIGIN, UP * 1.65, buff=0, color=ALERT, stroke_width=4)
        ray = Arrow(ORIGIN, RIGHT * 1.4 + UP * 0.65, buff=0, color=SECONDARY, stroke_width=4)
        n_lbl = cached_text("N", font_size=26, color=ALERT, weight=BOLD).next_to(north, UP, buff=0.15)
        q = cached_text("Return Bearing?", font_size=32, color=HIGHLIGHT).to_edge(DOWN, buff=0.55)
        self.p(Create(circle), GrowArrow(north), Write(n_lbl), run_time=0.9)
        self.p(GrowArrow(ray), Write(q), run_time=0.9)

    def step_rules(self):
        self.clear()
        hdr = cached_text("Three Bearing Rules", font_size=30, color=PRIMARY).to_edge(UP, buff=0.35)
        r1 = cached_text("1. Measure from North", font_size=28, color=SECONDARY).shift(UP * 0.7)
        r2 = cached_text("2. Turn Clockwise", font_size=28, color=HIGHLIGHT).shift(ORIGIN)
        r3 = cached_text("3. Use 3 Digits (065 deg)", font_size=28, color=RESULT).shift(DOWN * 0.7)
        self.p(FadeIn(hdr), Write(r1), Write(r2), Write(r3), run_time=1.2)

    def step_forward_back(self):
        self.clear()
        hdr = cached_text("Pokhara from Kathmandu", font_size=30, color=PRIMARY).to_edge(UP, buff=0.35)
        a_dot = Dot(LEFT * 2.2 + DOWN * 0.6, color=SECONDARY)
        b_dot = Dot(RIGHT * 2.2 + UP * 0.8, color=RESULT)
        seg = Line(a_dot.get_center(), b_dot.get_center(), color=PRIMARY, stroke_width=3)
        f_lbl = cached_text("Forward = 065 deg", font_size=28, color=SECONDARY).shift(LEFT * 2.4 + UP * 1.1)
        b_lbl = cached_text("Reverse = 065 + 180 = 245 deg", font_size=28, color=HIGHLIGHT).shift(RIGHT * 1.8 + DOWN * 1.2)
        self.p(FadeIn(hdr), FadeIn(a_dot), FadeIn(b_dot), Create(seg), Write(f_lbl), Write(b_lbl), run_time=1.2)

    def step_shortcut(self):
        self.clear()
        hdr = cached_text("Reverse Bearing Rule", font_size=30, color=PRIMARY).to_edge(UP, buff=0.35)
        l1 = cached_text("If < 180 deg: add 180 deg", font_size=30, color=RESULT).shift(UP * 0.45)
        l2 = cached_text("If >= 180 deg: subtract 180 deg", font_size=30, color=HIGHLIGHT).shift(DOWN * 0.45)
        self.p(FadeIn(hdr), Write(l1), Write(l2), run_time=1.1)

    def construct(self):
        if self._want(0):
            with self.voiceover(text=("A plane flies from Kathmandu to Pokhara on a bearing of sixty five degrees. What angle brings the pilot straight back to Kathmandu?")) as tr:
                self.fit_block(tr, 0)
                self.step_hook()
                self.sync_end()
        if self._want(1):
            with self.voiceover(text=("Every bearing follows three golden rules: start at due north, turn clockwise, and always write three digits like zero six five degrees.")) as tr:
                self.fit_block(tr, 1)
                self.step_rules()
                self.sync_end()
        if self._want(2):
            with self.voiceover(text=("Because north lines are parallel, alternate interior angles match, giving reverse bearing equal to sixty five plus one hundred eighty equals two hundred forty five degrees.")) as tr:
                self.fit_block(tr, 2)
                self.step_forward_back()
                self.sync_end()
        if self._want(3):
            with self.voiceover(text=("Quick rule: if forward bearing is under one hundred eighty degrees, add one hundred eighty; otherwise subtract one hundred eighty.")) as tr:
                self.fit_block(tr, 3)
                self.step_shortcut()
                self.sync_end()
`;

const CODE_TRANSVERSAL = `${STUDIO_PREAMBLE}
SPEED = 1.0
PLAN = {0: 10.0, 1: 12.0, 2: 14.0, 3: 14.0}
CHAPTER_TITLES = {"1": "F, Z & U Angle Shapes", "2": "Parallel Line Solve"}
PART_BLOCKS = {"1": ["0", "1"], "2": ["2", "3"]}

class TransversalAnglesLesson(LessonScene):
${SYNC_METHODS}
    def step_hook(self):
        self.clear()
        l1 = Line(LEFT * 3.8 + UP * 0.8, RIGHT * 3.8 + UP * 0.8, color=SECONDARY, stroke_width=4)
        l2 = Line(LEFT * 3.8 + DOWN * 0.8, RIGHT * 3.8 + DOWN * 0.8, color=SECONDARY, stroke_width=4)
        tr_line = Line(LEFT * 2.0 + DOWN * 1.9, RIGHT * 2.0 + UP * 1.9, color=HIGHLIGHT, stroke_width=4)
        q = cached_text("Equal or Sum 180?", font_size=32, color=HIGHLIGHT).to_edge(DOWN, buff=0.55)
        self.p(Create(l1), Create(l2), Create(tr_line), Write(q), run_time=1.1)

    def step_fzu(self):
        self.clear()
        hdr = cached_text("Spot F, Z and U Shapes", font_size=30, color=PRIMARY).to_edge(UP, buff=0.35)
        f_txt = cached_text("F -> Corresponding (Equal)", font_size=28, color=SECONDARY).shift(UP * 0.65)
        z_txt = cached_text("Z -> Alternate (Equal)", font_size=28, color=RESULT).shift(ORIGIN)
        u_txt = cached_text("U -> Co-interior (Sum 180)", font_size=28, color=HIGHLIGHT).shift(DOWN * 0.65)
        self.p(FadeIn(hdr), Write(f_txt), Write(z_txt), Write(u_txt), run_time=1.2)

    def step_solve(self):
        self.clear()
        hdr = cached_text("Co-interior Numerical", font_size=30, color=PRIMARY).to_edge(UP, buff=0.35)
        s1 = cached_text("(2x + 15) + (x + 45) = 180", font_size=30, color=TEXT_DARK).shift(UP * 0.75)
        s2 = cached_text("3x + 60 = 180 -> 3x = 120", font_size=30, color=SECONDARY).shift(ORIGIN)
        s3 = cached_text("x = 40 degrees", font_size=34, color=RESULT).shift(DOWN * 0.85)
        self.p(FadeIn(hdr), Write(s1), Write(s2), Write(s3), run_time=1.2)

    def step_check(self):
        self.clear()
        hdr = cached_text("Verify Both Angles", font_size=30, color=PRIMARY).to_edge(UP, buff=0.35)
        c1 = cached_text("2(40) + 15 = 95 deg", font_size=30, color=SECONDARY).shift(UP * 0.45)
        c2 = cached_text("40 + 45 = 85 deg (Sum = 180)", font_size=30, color=RESULT).shift(DOWN * 0.45)
        self.p(FadeIn(hdr), Write(c1), Write(c2), run_time=1.1)

    def construct(self):
        if self._want(0):
            with self.voiceover(text=("When one straight line cuts two parallel tracks, why do half the angles turn out identical while the other pair sums to one hundred eighty degrees?")) as tr:
                self.fit_block(tr, 0)
                self.step_hook()
                self.sync_end()
        if self._want(1):
            with self.voiceover(text=("Remember three letter shapes: F gives equal corresponding angles, Z gives equal alternate angles, and U gives co interior angles summing to one hundred eighty.")) as tr:
                self.fit_block(tr, 1)
                self.step_fzu()
                self.sync_end()
        if self._want(2):
            with self.voiceover(text=("For co interior angles two x plus fifteen and x plus forty five, add them to one hundred eighty, giving three x equals one hundred twenty and x equals forty.")) as tr:
                self.fit_block(tr, 2)
                self.step_solve()
                self.sync_end()
        if self._want(3):
            with self.voiceover(text=("Checking back gives ninety five degrees and eighty five degrees, which add cleanly to one hundred eighty degrees.")) as tr:
                self.fit_block(tr, 3)
                self.step_check()
                self.sync_end()
`;

const CODE_QUARTILES = `${STUDIO_PREAMBLE}
SPEED = 1.0
PLAN = {0: 10.0, 1: 12.0, 2: 14.0, 3: 14.0}
CHAPTER_TITLES = {"1": "Quarter Slices & CF Table", "2": "Lower Quartile Q1"}
PART_BLOCKS = {"1": ["0", "1"], "2": ["2", "3"]}

class QuartilesLesson(LessonScene):
${SYNC_METHODS}
    def step_hook(self):
        self.clear()
        bar = Rectangle(width=8.0, height=0.8, color=SECONDARY, stroke_width=3)
        cuts = VGroup(*[Line(UP * 0.55, DOWN * 0.55, color=HIGHLIGHT, stroke_width=3).shift(RIGHT * x) for x in (-2.0, 0.0, 2.0)])
        labels = VGroup(
            cached_text("Q1 (25%)", font_size=24, color=HIGHLIGHT).move_to(LEFT * 2.0 + UP * 0.9),
            cached_text("Q2 (50%)", font_size=24, color=RESULT).move_to(UP * 0.9),
            cached_text("Q3 (75%)", font_size=24, color=SECONDARY).move_to(RIGHT * 2.0 + UP * 0.9),
        )
        self.p(Create(bar), Create(cuts), FadeIn(labels), run_time=1.1)

    def step_table(self):
        self.clear()
        hdr = cached_text("Cumulative Frequency (N = 24)", font_size=30, color=PRIMARY).to_edge(UP, buff=0.35)
        r1 = cached_text("0-10: f = 3, cf = 3", font_size=28, color=TEXT_DARK).shift(UP * 0.75)
        r2 = cached_text("10-20: f = 5, cf = 8", font_size=28, color=HIGHLIGHT).shift(UP * 0.1)
        r3 = cached_text("20-30: f = 8, cf = 16", font_size=28, color=SECONDARY).shift(DOWN * 0.55)
        r4 = cached_text("N/4 = 24/4 = 6 -> Class 10-20", font_size=28, color=RESULT).shift(DOWN * 1.25)
        self.p(FadeIn(hdr), Write(r1), Write(r2), Write(r3), Write(r4), run_time=1.3)

    def step_formula(self):
        self.clear()
        hdr = cached_text("Lower Quartile Formula", font_size=30, color=PRIMARY).to_edge(UP, buff=0.35)
        f1 = cached_text("Q1 = L + ((N/4 - cf) / f) * i", font_size=30, color=SECONDARY).shift(UP * 0.7)
        f2 = cached_text("Q1 = 10 + ((6 - 3) / 5) * 10", font_size=30, color=TEXT_DARK).shift(ORIGIN)
        f3 = cached_text("Q1 = 10 + 6 = 16", font_size=34, color=RESULT).shift(DOWN * 0.85)
        self.p(FadeIn(hdr), Write(f1), Write(f2), Write(f3), run_time=1.2)

    def step_tip(self):
        self.clear()
        hdr = cached_text("Exam Tip", font_size=32, color=ALERT).to_edge(UP, buff=0.35)
        t1 = cached_text("Pick cf ABOVE the Q1 class row", font_size=30, color=TEXT_DARK)
        self.p(FadeIn(hdr), Write(t1), run_time=1.0)

    def construct(self):
        if self._want(0):
            with self.voiceover(text=("Why does splitting ordered data into four equal quarters tell a better story than the average alone?")) as tr:
                self.fit_block(tr, 0)
                self.step_hook()
                self.sync_end()
        if self._want(1):
            with self.voiceover(text=("First build cumulative frequency c f. With total N equals twenty four, N over four equals six, which falls inside the ten to twenty class.")) as tr:
                self.fit_block(tr, 1)
                self.step_table()
                self.sync_end()
        if self._want(2):
            with self.voiceover(text=("Substitute L equals ten, previous c f equals three, frequency five, and width ten. Three over five times ten gives six, so lower quartile Q one equals sixteen.")) as tr:
                self.fit_block(tr, 2)
                self.step_formula()
                self.sync_end()
        if self._want(3):
            with self.voiceover(text=("Exam tip: always pick cumulative frequency c f from the row just above the quartile class.")) as tr:
                self.fit_block(tr, 3)
                self.step_tip()
                self.sync_end()
`;

const CODE_MEAN_DIRECT = `${STUDIO_PREAMBLE}
SPEED = 1.0
PLAN = {0: 10.0, 1: 12.0, 2: 14.0, 3: 12.0}
CHAPTER_TITLES = {"1": "Mid-Value Intuition", "2": "Direct Method Sum"}
PART_BLOCKS = {"1": ["0", "1"], "2": ["2", "3"]}

class GroupedMeanDirect(LessonScene):
${SYNC_METHODS}
    def step_hook(self):
        self.clear()
        bars = VGroup(*[
            Rectangle(width=1.1, height=h, color=SECONDARY, fill_opacity=0.35, stroke_width=2.5).shift(RIGHT * (i - 2) * 1.45 + DOWN * (1.2 - h / 2))
            for i, h in enumerate((0.9, 1.4, 2.2, 1.4, 0.9))
        ])
        fulcrum = Triangle(color=HIGHLIGHT, fill_opacity=0.9).scale(0.3).shift(DOWN * 1.5)
        q = cached_text("Balance Point = ?", font_size=32, color=HIGHLIGHT).to_edge(UP, buff=0.35)
        self.p(Create(bars), FadeIn(fulcrum), Write(q), run_time=1.1)

    def step_table(self):
        self.clear()
        hdr = cached_text("4 Columns: CI, f, m, f*m", font_size=30, color=PRIMARY).to_edge(UP, buff=0.35)
        l1 = cached_text("0-10: f=4, m=5 -> fm=20", font_size=26, color=TEXT_DARK).shift(UP * 0.8)
        l2 = cached_text("10-20: f=6, m=15 -> fm=90", font_size=26, color=TEXT_DARK).shift(UP * 0.25)
        l3 = cached_text("20-30: f=10, m=25 -> fm=250", font_size=26, color=SECONDARY).shift(DOWN * 0.3)
        l4 = cached_text("30-40: f=6, m=35 -> fm=210 | 40-50: f=4, m=45 -> fm=180", font_size=22, color=TEXT_DARK).shift(DOWN * 0.9)
        self.p(FadeIn(hdr), Write(l1), Write(l2), Write(l3), Write(l4), run_time=1.3)

    def step_mean(self):
        self.clear()
        hdr = cached_text("Direct Method Formula", font_size=30, color=PRIMARY).to_edge(UP, buff=0.35)
        f1 = cached_text("N = 30, Sum(f*m) = 750", font_size=30, color=SECONDARY).shift(UP * 0.55)
        f2 = cached_text("Mean = Sum(f*m) / N = 750 / 30 = 25", font_size=32, color=RESULT).shift(DOWN * 0.45)
        self.p(FadeIn(hdr), Write(f1), Write(f2), Indicate(f2, color=HIGHLIGHT), run_time=1.2)

    def step_tip(self):
        self.clear()
        hdr = cached_text("Exam Tip", font_size=32, color=ALERT).to_edge(UP, buff=0.35)
        t = cached_text("Mid-value m = (Lower + Upper) / 2", font_size=30, color=TEXT_DARK)
        self.p(FadeIn(hdr), Write(t), run_time=1.0)

    def construct(self):
        if self._want(0):
            with self.voiceover(text=("When scores are packed inside intervals like ten to twenty, where does the entire class data balance?")) as tr:
                self.fit_block(tr, 0)
                self.step_hook()
                self.sync_end()
        if self._want(1):
            with self.voiceover(text=("Let each interval stand at its midpoint m, then multiply f times m to get twenty, ninety, two hundred fifty, two hundred ten, and one hundred eighty.")) as tr:
                self.fit_block(tr, 1)
                self.step_table()
                self.sync_end()
        if self._want(2):
            with self.voiceover(text=("Add all products to get seven hundred fifty and divide by total frequency thirty. Arithmetic mean equals twenty five.")) as tr:
                self.fit_block(tr, 2)
                self.step_mean()
                self.sync_end()
        if self._want(3):
            with self.voiceover(text=("Exam tip: always find mid values first by averaging lower and upper class limits.")) as tr:
                self.fit_block(tr, 3)
                self.step_tip()
                self.sync_end()
`;

export const CREATOR_TEMPLATES: CreatorTemplate[] = [
  {
    id: 'indices_full',
    title: 'Indices Full Lesson (7^x + 1/7^x = 50/7)',
    category: 'Animo Cards',
    creatorInspiration: '3Blue1Brown + Animo SEE Full Lesson',
    is3D: false,
    durationHintSec: 120,
    description:
      'Complete two-chapter indices equation walkthrough: focus-catcher box, fraction bridge intuition, t=7^x substitution, cross multiplication, mid-term split, zero-product rule, and SEE Exam Tip.',
    techniques: ['PART_BLOCKS chapters', 'MATH_FONT probe', 'fit_block sync', 'Same-base rule'],
    sceneClassName: 'IndicesFull',
    code: CODE_INDICES_FULL,
  },
  {
    id: 'balls_in_bag',
    title: 'Probability: Balls in a Bag (With vs Without Replacement)',
    category: '3Blue1Brown',
    creatorInspiration: '3Blue1Brown Side-by-Side Comparison',
    is3D: false,
    durationHintSec: 65,
    description:
      'Visualizes 5 red and 3 blue balls side-by-side so students immediately see why the denominator shrinks from 8 to 7 without replacement.',
    techniques: ['Bag diagrams', 'Denominator change', 'English-word voice sync'],
    sceneClassName: 'BallsInBag',
    code: CODE_BALLS_IN_BAG,
  },
  {
    id: 'deck_of_52',
    title: 'Deck of 52 Cards: Non-Mutually Exclusive Addition Rule',
    category: 'Animo Cards',
    creatorInspiration: 'Animo Studio Card Visuals',
    is3D: false,
    durationHintSec: 62,
    description:
      'Explains why P(King or Diamond) must subtract the 1/52 King of Diamonds overlap so fractions never double count.',
    techniques: ['LaggedStart card reveal', 'Overlap spotlight', 'Addition rule'],
    sceneClassName: 'DeckOf52Scene',
    code: CODE_DECK_52,
  },
  {
    id: 'sphere_tsa_orange',
    title: 'Sphere Surface Area = 4πr² (3D Orange Peel Discovery)',
    category: '3D Surfaces & Geometry',
    creatorInspiration: '3Blue1Brown Classic Surface Unwrap',
    is3D: true,
    durationHintSec: 50,
    description:
      'Starts with a rotating 3D sphere, unwraps the orange-peel intuition onto four circles of radius r, and computes TSA for r = 7 cm.',
    techniques: ['ThreeDScene', 'add_fixed_in_frame_mobjects', '4*pi*r^2 visual'],
    sceneClassName: 'SphereTsaOrange',
    code: CODE_SPHERE_ORANGE,
  },
  {
    id: 'bearings',
    title: 'Bearings & Reverse Bearing (North Clockwise Compass)',
    category: '3Blue1Brown',
    creatorInspiration: 'Animo Vector Navigation',
    is3D: false,
    durationHintSec: 50,
    description:
      'Demonstrates the 3 golden rules of bearings (North, Clockwise, 3-digit) and proves the 180-degree Kathmandu-Pokhara reverse bearing rule.',
    techniques: ['Compass rose', 'Parallel North alternate angles', '3-digit bearings'],
    sceneClassName: 'BearingsLesson',
    code: CODE_BEARINGS,
  },
  {
    id: 'transversal_angles',
    title: 'Transversal Angle Pairs (F, Z, U Shapes)',
    category: 'Animo Cards',
    creatorInspiration: 'SEE Geometry Clarity',
    is3D: false,
    durationHintSec: 50,
    description:
      'Links corresponding (F), alternate (Z), and co-interior (U) angles on parallel lines with a clean algebraic check.',
    techniques: ['Parallel lines', 'F-Z-U memory visual', 'Algebraic verification'],
    sceneClassName: 'TransversalAnglesLesson',
    code: CODE_TRANSVERSAL,
  },
  {
    id: 'quartiles',
    title: 'Quartiles & Shortcut Formula (Grouped Data Q1)',
    category: 'Complex Graphs',
    creatorInspiration: 'Animo Data Ribbon & CF Table',
    is3D: false,
    durationHintSec: 50,
    description:
      'Connects the 25%-50%-75% quartile ribbon to cumulative frequency lookup and walks through Q1 = L + ((N/4 - cf)/f)*i.',
    techniques: ['Quartile ribbon', 'CF row lookup', 'Formula bridge'],
    sceneClassName: 'QuartilesLesson',
    code: CODE_QUARTILES,
  },
  {
    id: 'mean_direct_method',
    title: 'Grouped Arithmetic Mean (Direct Method)',
    category: 'Complex Graphs',
    creatorInspiration: '3Blue1Brown Histogram Fulcrum',
    is3D: false,
    durationHintSec: 48,
    description:
      'Treats grouped frequency bars as physical weights on a balance rod and walks cleanly through CI, f, m, f*m columns.',
    techniques: ['Fulcrum analogy', 'Mid-value columns', 'Sum(f*m)/N'],
    sceneClassName: 'GroupedMeanDirect',
    code: CODE_MEAN_DIRECT,
  },
];

interface CreatorGallerySectionProps {
  isRendering: boolean;
  onLoadAndAiUpgrade: (template: CreatorTemplate) => void;
  onRenderAndDownloadHd: (template: CreatorTemplate) => void;
}

const CATEGORIES: Array<'All' | CreatorCategory> = [
  'All',
  'Animo Cards',
  '3Blue1Brown',
  '3D Surfaces & Geometry',
  'Complex Graphs',
];

export const CreatorGallerySection: React.FC<CreatorGallerySectionProps> = ({
  isRendering,
  onLoadAndAiUpgrade,
  onRenderAndDownloadHd,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<'All' | CreatorCategory>('All');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (CREATOR_TEMPLATES.length === 0) {
    return null;
  }

  const visibleTemplates = CREATOR_TEMPLATES.filter(
    (tpl) => selectedCategory === 'All' || tpl.category === selectedCategory
  );

  const handleCopyCode = async (tpl: CreatorTemplate) => {
    try {
      await navigator.clipboard.writeText(tpl.code);
      setCopiedId(tpl.id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === tpl.id ? null : prev));
      }, 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <section id="creators" className="border-t border-slate-200 pt-10 space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">
            Creator &amp; Animator Code Showcase (Animo · 3Blue1Brown · 3D)
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Copy verified Manim CE 2D/3D scripts, open them in Python Studio for AI upgrades, or render directly at HD/4K.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                selectedCategory === cat
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {visibleTemplates.map((tpl) => {
          const isCopied = copiedId === tpl.id;
          return (
            <article
              key={tpl.id}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3"
            >
              <div className="space-y-2">
                <p className="text-xs font-medium text-blue-700">
                  {tpl.creatorInspiration} · {tpl.is3D ? '3D Scene' : '2D Scene'} · ~{tpl.durationHintSec}s
                </p>
                <h3 className="text-sm font-semibold text-slate-900">{tpl.title}</h3>
                <p className="text-xs text-slate-600 leading-relaxed">{tpl.description}</p>
                <p className="text-[11px] font-mono text-slate-500">
                  {tpl.techniques.join(' · ')}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => void handleCopyCode(tpl)}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 transition-colors whitespace-nowrap cursor-pointer"
                >
                  {isCopied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Code</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => onLoadAndAiUpgrade(tpl)}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50/80 px-3 py-1.5 text-xs font-medium text-blue-800 hover:bg-blue-100 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Load &amp; AI Edit</span>
                </button>

                <button
                  type="button"
                  disabled={isRendering}
                  onClick={() => onRenderAndDownloadHd(tpl)}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Render HD</span>
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
};

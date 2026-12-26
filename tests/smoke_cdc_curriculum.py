"""Portrait 9:16 smoke test for every Class 10 curriculum helper & LessonScene in cdc_math_lib."""
from manim import *
import numpy as np
import cdc_math_lib as lib
from cdc_math_lib import (
    LessonScene,
    bag_state,
    cdc_role_colors,
    ci_vs_si_comparison,
    circle_theorem,
    class_interval_steps,
    combined_solid,
    compound_interest_table,
    construct_equal_area,
    cost_estimation_table,
    currency_flow,
    equation_steps,
    exponential_equation,
    fraction_simplifier,
    frequency_table,
    given_find_card,
    growth_depreciation_chart,
    height_distance_scene,
    independence_comparison,
    means_between,
    multiplication_rule_strip,
    portrait_zones,
    probability_tree,
    quadratic_solver,
    question_card,
    result_box,
    reveal_sequence,
    same_base_between_parallels,
    sample_space_grid,
    sequence_strip,
    series_sum_visual,
    set_inclusion_exclusion_steps,
    set_notation_builder,
    solid,
    solid_net,
    stacked_fraction,
    state_chips,
    statistics_chart,
    trig_ratio_tabs,
    two_observation_scene,
    venn_2set,
    venn_3set,
    wrap_text,
)


def _assert_inside_frame(mob, label: str):
    fw = float(config.frame_width) * 0.5 + 0.05
    fh = float(config.frame_height) * 0.5 + 0.05
    left = float(mob.get_left()[0])
    right = float(mob.get_right()[0])
    bot = float(mob.get_bottom()[1])
    top = float(mob.get_top()[1])
    assert left >= -fw and right <= fw, f"{label} exceeded horizontal frame: [{left:.2f}, {right:.2f}] vs +/-{fw:.2f}"
    assert bot >= -fh and top <= fh, f"{label} exceeded vertical frame: [{bot:.2f}, {top:.2f}] vs +/-{fh:.2f}"


def _assert_texts_under_40(mob, label: str):
    for sub in mob.get_family():
        if isinstance(sub, Text):
            raw = getattr(sub, "original_text", "") or getattr(sub, "text", "")
            for line in str(raw).splitlines():
                assert len(line) <= 40, f"{label} text exceeds 40 chars ({len(line)}): {line!r}"


def _assert_no_zero_lines(mob, label: str):
    for sub in mob.get_family():
        if type(sub) is Line:
            d = float(np.linalg.norm(sub.get_end() - sub.get_start()))
            assert d > 1e-3, f"{label} contains zero-length Line"


def verify_helper(mob, name: str, required_attrs: tuple[str, ...] = ()):
    assert isinstance(mob, VGroup), f"{name} must return VGroup, got {type(mob)}"
    for attr in required_attrs:
        assert hasattr(mob, attr), f"{name} missing named part .{attr}"
    _assert_inside_frame(mob, name)
    _assert_texts_under_40(mob, name)
    _assert_no_zero_lines(mob, name)


class PortraitCurriculumLessonSmoke(LessonScene):
    """Subclasses LessonScene WITHOUT defining construct() to test stage execution + every helper."""

    lesson_palette_id = "classic_white"

    def question(self):
        zones = portrait_zones()
        assert set(zones.keys()) >= {"header", "status_strip", "stage", "working", "caption"}
        q = question_card(
            "A bag has 3 red and 2 blue balls. Two balls are drawn without replacement. Find P(both red).",
            keywords=["3 red", "2 blue", "without replacement"],
            zone="header",
        )
        verify_helper(q, "question_card", ("box", "keywords", "labels"))
        wrapped = wrap_text("This is a long sentence that must wrap cleanly under forty characters per line.", 40)
        assert all(len(w) <= 40 for w in wrapped)
        self.play(FadeIn(q), q.highlight("without replacement"), run_time=0.4)
        self.remove(q)

    def given_find(self):
        gf = given_find_card({"Red": 3, "Blue": 2}, "P(R then R)", zone="status_strip")
        verify_helper(gf, "given_find_card", ("box", "given_group", "find_group", "labels"))
        sc = state_chips({"R": 3, "N": 5}, {"R": 2, "N": 4}, zone="working")
        verify_helper(sc, "state_chips", ("before_chips", "after_chips", "changed_chips"))
        sf = stacked_fraction(3, 10)
        verify_helper(sf, "stacked_fraction", ("numerator", "bar", "denominator"))
        self.play(FadeIn(gf), FadeIn(sc), sc.animate_change(run_time=0.4), FadeIn(sf.to_edge(DOWN, buff=0.5)), run_time=0.4)
        self.remove(gf, sc, sf)

    def concept(self):
        bag = bag_state({"R": 3, "B": 2}, removed={"R": 1}, zone="status_strip")
        verify_helper(bag, "bag_state", ("bag", "balls", "count_chips"))
        tree2 = probability_tree(2, [("R", 3, 5), ("B", 2, 5)], replacement=False, zone="stage")
        verify_helper(tree2, "probability_tree_2x2", ("nodes", "edges", "branch_labels", "leaf_labels", "labels"))
        tree2x3 = probability_tree(2, [("R", 2), ("B", 2), ("G", 1)], replacement=False, zone="stage")
        verify_helper(tree2x3, "probability_tree_2x3", ("nodes", "edges", "branch_labels", "leaf_labels"))
        tree3x2 = probability_tree(3, [("H", 1), ("T", 1)], replacement=True, zone="stage")
        verify_helper(tree3x2, "probability_tree_3x2", ("nodes", "edges", "branch_labels", "leaf_labels"))
        self.play(FadeIn(bag), Create(tree2), bag.animate_remove(0, run_time=0.3), run_time=0.4)
        self.remove(bag, tree2)

        grid = sample_space_grid(["1", "2", "3"], ["1", "2", "3"], highlight_cells=[(0, 2), (2, 0)], zone="stage")
        verify_helper(grid, "sample_space_grid", ("cells", "highlighted", "labels"))
        ind = independence_comparison(zone="working")
        verify_helper(ind, "independence_comparison", ("left_card", "right_card", "labels"))
        mul = multiplication_rule_strip([(3, 5), (2, 4)], zone="caption")
        verify_helper(mul, "multiplication_rule_strip", ("factors", "result", "labels"))
        self.play(FadeIn(grid), FadeIn(ind), FadeIn(mul), run_time=0.4)
        self.remove(grid, ind, mul)

    def steps(self):
        # Sets
        v2 = venn_2set(20, 15, 5, 35, labels=("Math", "Sci"), shade_region="a_only", zone="stage")
        verify_helper(v2, "venn_2set", ("circle_a", "circle_b", "region_labels", "shaded"))
        v3 = venn_3set(30, 25, 22, 10, 8, 7, 4, 60, zone="stage")
        sh = v3.shade("a&b&c")
        verify_helper(v3, "venn_3set", ("circle_a", "circle_b", "circle_c", "region_labels"))
        ie = set_inclusion_exclusion_steps(20, 15, 5, zone="working")
        verify_helper(ie, "set_inclusion_exclusion_steps", ("rows", "labels"))
        snb = set_notation_builder([2, 4, 6, 8], "even <= 8", zone="caption")
        verify_helper(snb, "set_notation_builder", ("roster", "builder"))
        self.play(FadeIn(v3), FadeIn(sh), *reveal_sequence(ie.rows, run_time=0.25), FadeIn(snb))
        self.remove(v3, sh, ie, snb)

        # Arithmetic
        ci = compound_interest_table(10000, 10, 2, compounding="semi_annual", zone="stage")
        verify_helper(ci, "compound_interest_table_semi", ("header", "rows", "labels"))
        ci_tri = compound_interest_table(12000, 12, 1, compounding="tri_annual", zone="stage")
        verify_helper(ci_tri, "compound_interest_table_tri", ("header", "rows"))
        gd_tr = ValueTracker(1.0)
        gd = growth_depreciation_chart(10000, 10, 4, kind="depreciation", tracker=gd_tr, zone="stage")
        verify_helper(gd, "growth_depreciation_chart", ("axes", "curve", "readout"))
        cf = currency_flow(100, 134.5, "USD", "NPR", zone="working")
        verify_helper(cf, "currency_flow", ("from_card", "to_card", "arrow"))
        cv = ci_vs_si_comparison(10000, 10, 2, zone="caption")
        verify_helper(cv, "ci_vs_si_comparison", ("si_card", "ci_card"))
        self.play(FadeIn(ci.header), ci.reveal_row(0, run_time=0.25), FadeIn(gd), run_time=0.35)
        self.play(gd_tr.animate.set_value(3.0), run_time=0.4)
        gd.readout.clear_updaters()
        self.remove(ci, gd)

        # Mensuration
        for sk in ("cone", "cylinder", "sphere", "hemisphere", "pyramid", "prism"):
            s_mob = solid(sk, {"r": 3, "h": 4, "a": 6}, zone="stage")
            verify_helper(s_mob, f"solid_{sk}", ("body", "base", "labels"))
        cs = combined_solid([("cone", {"r": 3, "h": 4}), ("hemisphere", {"r": 3})], zone="stage")
        verify_helper(cs, "combined_solid", ("part1", "part2", "shared_face", "labels"))
        sn = solid_net("cone", {"r": 3, "h": 4}, zone="working")
        verify_helper(sn, "solid_net", ("faces", "labels"))
        ct = cost_estimation_table(154, 25, zone="caption")
        verify_helper(ct, "cost_estimation_table", ("rows",))
        self.play(FadeIn(cs), FadeIn(sn), FadeIn(ct), run_time=0.4)
        self.remove(cs, sn, ct)

        # Algebra
        qs_f = quadratic_solver(1, -5, 6, method="factorization", zone="stage")
        verify_helper(qs_f, "quadratic_factorization", ("steps", "parabola", "roots"))
        qs_c = quadratic_solver(1, 6, 5, method="completing_square", zone="stage")
        verify_helper(qs_c, "quadratic_completing", ("steps", "area_model", "parabola"))
        seq_ap = sequence_strip("AP", 2, 3, 5, zone="stage")
        verify_helper(seq_ap, "sequence_strip_ap", ("boxes", "terms", "arrows", "diff_labels"))
        sum_gp = series_sum_visual("GP", 2, 2, 4, zone="working")
        verify_helper(sum_gp, "series_sum_gp", ("bars", "labels"))
        mb = means_between(4, 20, 3, kind="AM", zone="caption")
        verify_helper(mb, "means_between", ("chips", "labels"))
        fs = fraction_simplifier([("1", "x-1"), ("1", "x+1")], "(x-1)(x+1)", "2x/(x^2-1)", zone="working")
        verify_helper(fs, "fraction_simplifier", ("rows",))
        ee = exponential_equation(2, "x+1", 16, "4", solution="x = 3", zone="working")
        verify_helper(ee, "exponential_equation", ("rows",))
        self.play(FadeIn(qs_c), ee.mark(0), ee.strikethrough(1, "2"), run_time=0.4)
        self.remove(qs_c, ee)

        # Geometry
        sb_tr = ValueTracker(-1.2)
        sb = same_base_between_parallels(apex_tracker=sb_tr, mode="para", zone="stage")
        verify_helper(sb, "same_base_between_parallels", ("parallels", "dynamic_shape"))
        cea = construct_equal_area("quad_to_triangle", zone="working")
        verify_helper(cea, "construct_equal_area", ("base_figure", "target_figure", "steps_order"))
        cth_tr = ValueTracker(70.0)
        cth = circle_theorem("central_inscribed", point_tracker=cth_tr, zone="stage")
        verify_helper(cth, "circle_theorem", ("circle", "chords", "angles"))
        self.play(FadeIn(sb), FadeIn(cth), run_time=0.35)
        self.play(sb_tr.animate.set_value(1.0), cth_tr.animate.set_value(120.0), run_time=0.4)
        sb.dynamic_shape.clear_updaters()
        cth.chords.clear_updaters()
        self.remove(sb, cth)

        # Statistics & Trigonometry
        ft = frequency_table(["0-10", "10-20", "20-30"], [4, 10, 6], include_cf=True, include_midpoint=True, zone="stage")
        verify_helper(ft, "frequency_table", ("header", "rows", "labels"))
        sc_og = statistics_chart(["0-10", "10-20", "20-30"], [4, 10, 6], kind="ogive", markers=["median", "q1", "q3"], zone="stage")
        verify_helper(sc_og, "statistics_chart_ogive", ("axes", "bars_or_curve", "markers"))
        cis = class_interval_steps(["0-10", "10-20", "20-30"], [4, 10, 6], stat="median", zone="working")
        verify_helper(cis, "class_interval_steps", ("rows",))
        hd_tr = ValueTracker(35.0)
        hd = height_distance_scene(35.0, 20.0, kind="elevation", angle_tracker=hd_tr, zone="stage")
        verify_helper(hd, "height_distance_scene", ("triangle", "labels"))
        trt = trig_ratio_tabs("tan", zone="status_strip")
        verify_helper(trt, "trig_ratio_tabs", ("labels",))
        two = two_observation_scene(30, 45, 20, zone="working")
        verify_helper(two, "two_observation_scene", ("ground", "tower", "sightlines", "angles"))
        self.play(FadeIn(hd), FadeIn(trt), FadeIn(two), run_time=0.35)
        self.play(hd_tr.animate.set_value(55.0), run_time=0.4)
        hd.triangle.clear_updaters()
        self.remove(hd, trt, two)

    def verify(self):
        eq = equation_steps(["P(RR) = (3/5) x (2/4)", "P(RR) = 6/20", "P(RR) = 3/10"], zone="working")
        verify_helper(eq, "equation_steps", ("rows", "lhs_parts", "eq_parts", "rhs_parts", "cancels"))
        self.play(*eq.reveal_all(run_time=0.2), eq.mark(2, "3/10"), eq.strikethrough(1, "6/20"), run_time=0.4)
        self.remove(eq)

    def summary(self):
        rb = result_box("P(both red) = 3/10", label="Final Answer", zone="working")
        verify_helper(rb, "result_box", ("outline", "badge", "content"))
        self.play(FadeIn(rb), run_time=0.4)
        self.wait(0.2)

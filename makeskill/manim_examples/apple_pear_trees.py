from manim import *


class ApplePearTrees(Scene):
    def make_label(self, text, size=28, color=WHITE, weight=NORMAL):
        return Text(text, font="PingFang SC", font_size=size, color=color, weight=weight)

    def make_unit_bar(self, color=BLUE):
        return Rectangle(
            width=1.75,
            height=0.42,
            stroke_color=color,
            stroke_width=3,
            fill_color=color,
            fill_opacity=0.32,
        )

    def construct(self):
        self.camera.background_color = "#101820"

        title = self.make_label("画图法：苹果树和梨树一共有多少棵？", 34, YELLOW, BOLD)
        title.to_edge(UP, buff=0.35)

        problem = self.make_label(
            "苹果树 125 棵；梨树比苹果树的 4 倍少 20 棵",
            24,
            WHITE,
        )
        problem.next_to(title, DOWN, buff=0.25)

        self.play(Write(title), run_time=1)
        self.play(FadeIn(problem, shift=DOWN * 0.2), run_time=0.8)
        self.wait(0.5)

        apple_label = self.make_label("苹果树", 26, BLUE, BOLD)
        apple_bar = self.make_unit_bar(BLUE)
        apple_value = self.make_label("125 棵", 24, BLUE)
        apple_row = VGroup(apple_label, apple_bar, apple_value).arrange(RIGHT, buff=0.35)
        apple_row.move_to(UP * 1.35)

        self.play(FadeIn(apple_label), Create(apple_bar), Write(apple_value), run_time=1)
        self.wait(0.4)

        hint_one = self.make_label("把苹果树看作 1 份", 24, BLUE)
        hint_one.next_to(apple_row, DOWN, buff=0.35)
        self.play(Write(hint_one), run_time=0.8)
        self.wait(0.5)
        self.play(FadeOut(hint_one), run_time=0.4)

        pear_label = self.make_label("梨树如果正好是 4 倍", 24, GREEN, BOLD)
        pear_label.move_to(LEFT * 3.25 + DOWN * 0.05)

        pear_bars = VGroup(*[self.make_unit_bar(GREEN) for _ in range(4)])
        pear_bars.arrange(RIGHT, buff=0.08)
        pear_bars.next_to(pear_label, RIGHT, buff=0.35)

        pear_brace = Brace(pear_bars, DOWN, color=GREEN)
        pear_brace_text = self.make_label("4 个 125", 23, GREEN)
        pear_brace_text.next_to(pear_brace, DOWN, buff=0.1)

        self.play(FadeIn(pear_label, shift=RIGHT * 0.2), run_time=0.7)
        for bar in pear_bars:
            self.play(TransformFromCopy(apple_bar, bar), run_time=0.35)
        self.play(Create(pear_brace), Write(pear_brace_text), run_time=0.8)
        self.wait(0.5)

        less_piece = Rectangle(
            width=0.55,
            height=0.42,
            stroke_color=RED,
            stroke_width=3,
            fill_color=RED,
            fill_opacity=0.55,
        )
        less_piece.move_to(pear_bars[-1].get_right() + LEFT * 0.28)

        less_label = self.make_label("少 20 棵", 24, RED, BOLD)
        less_label.next_to(less_piece, UP, buff=0.22)

        self.play(FadeIn(less_piece, scale=0.8), Write(less_label), run_time=0.8)
        self.play(
            less_piece.animate.shift(RIGHT * 0.9).set_opacity(0.15),
            less_label.animate.shift(RIGHT * 0.9).set_opacity(0.15),
            run_time=1,
        )
        self.wait(0.4)

        pear_formula = self.make_label("梨树：125 × 4 - 20 = 480 棵", 26, GREEN)
        pear_formula.move_to(DOWN * 1.65)
        self.play(Write(pear_formula), run_time=1)
        self.wait(0.5)

        self.play(
            FadeOut(pear_brace),
            FadeOut(pear_brace_text),
            FadeOut(pear_formula),
            run_time=0.5,
        )

        total_label = self.make_label("合起来看：苹果 1 份 + 梨树 4 份少 20", 26, YELLOW, BOLD)
        total_label.move_to(DOWN * 1.35)

        all_bars = VGroup(*[self.make_unit_bar(YELLOW) for _ in range(5)])
        all_bars.arrange(RIGHT, buff=0.08)
        all_bars.move_to(DOWN * 2.05)

        self.play(Write(total_label), run_time=0.8)
        self.play(
            TransformFromCopy(apple_bar, all_bars[0]),
            *[TransformFromCopy(bar, all_bars[index + 1]) for index, bar in enumerate(pear_bars)],
            run_time=1,
        )

        total_brace = Brace(all_bars, DOWN, color=YELLOW)
        total_brace_text = self.make_label("5 个 125，再少 20", 24, YELLOW)
        total_brace_text.next_to(total_brace, DOWN, buff=0.1)
        self.play(Create(total_brace), Write(total_brace_text), run_time=0.8)
        self.wait(0.4)

        final_formula = self.make_label("总数：125 × 5 - 20 = 625 - 20 = 605 棵", 30, WHITE, BOLD)
        final_formula.to_edge(DOWN, buff=0.45)
        self.play(Write(final_formula), run_time=1.2)
        self.wait(0.5)

        answer_box = SurroundingRectangle(final_formula, color=YELLOW, buff=0.15)
        answer = self.make_label("答：这个果园一共栽了 605 棵树", 32, YELLOW, BOLD)
        answer.move_to(ORIGIN + DOWN * 0.15)

        self.play(Create(answer_box), run_time=0.5)
        self.play(
            FadeOut(problem),
            FadeOut(apple_row),
            FadeOut(pear_label),
            FadeOut(pear_bars),
            FadeOut(less_piece),
            FadeOut(less_label),
            FadeOut(total_label),
            FadeOut(all_bars),
            FadeOut(total_brace),
            FadeOut(total_brace_text),
            FadeOut(answer_box),
            FadeOut(final_formula),
            run_time=0.8,
        )
        self.play(Write(answer), run_time=1)
        self.wait(2)

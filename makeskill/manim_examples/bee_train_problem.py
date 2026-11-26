from manim import *


class BeeTrainProblem(Scene):
    TITLE_Y = 3.35
    SUBTITLE_Y = 2.83
    VISUAL_Y = 0.45
    STATUS_X = -5.65
    STATUS_Y = 2.25
    CAPTION_Y = -2.25
    FORMULA_Y = -3.25

    def label(self, text, size=28, color=WHITE, weight=NORMAL):
        return Text(text, font="PingFang SC", font_size=size, color=color, weight=weight)

    def train(self, color, name):
        body = RoundedRectangle(
            width=1.25,
            height=0.55,
            corner_radius=0.08,
            stroke_color=color,
            stroke_width=3,
            fill_color=color,
            fill_opacity=0.35,
        )
        cabin = Rectangle(
            width=0.42,
            height=0.32,
            stroke_color=color,
            fill_color=color,
            fill_opacity=0.55,
        )
        cabin.move_to(body.get_center() + LEFT * 0.28 + UP * 0.05)
        wheels = VGroup(
            Circle(radius=0.08, color=WHITE, fill_opacity=0.8),
            Circle(radius=0.08, color=WHITE, fill_opacity=0.8),
        )
        wheels.arrange(RIGHT, buff=0.45)
        wheels.next_to(body, DOWN, buff=0.02)
        name_text = self.label(name, 20, color, BOLD).next_to(body, UP, buff=0.12)
        return VGroup(body, cabin, wheels, name_text)

    def bee(self):
        body = Circle(radius=0.14, color=YELLOW, fill_opacity=1)
        stripe1 = Line(UP * 0.1, DOWN * 0.1, color=BLACK, stroke_width=3).shift(LEFT * 0.04)
        stripe2 = Line(UP * 0.1, DOWN * 0.1, color=BLACK, stroke_width=3).shift(RIGHT * 0.04)
        wing_l = Circle(radius=0.08, color=WHITE, fill_opacity=0.45).shift(LEFT * 0.08 + UP * 0.13)
        wing_r = Circle(radius=0.08, color=WHITE, fill_opacity=0.45).shift(RIGHT * 0.08 + UP * 0.13)
        return VGroup(wing_l, wing_r, body, stripe1, stripe2)

    def caption_block(self, text, color=WHITE):
        panel = RoundedRectangle(
            width=12.2,
            height=0.78,
            corner_radius=0.12,
            fill_color=BLACK,
            fill_opacity=0.62,
            stroke_opacity=0,
        )
        panel.move_to(UP * self.CAPTION_Y)
        caption = self.label(text, 28, color, BOLD).move_to(panel)
        return VGroup(panel, caption)

    def formula_block(self, text, color=GREEN):
        panel = RoundedRectangle(
            width=12.2,
            height=0.56,
            corner_radius=0.1,
            fill_color="#13251f",
            fill_opacity=0.86,
            stroke_color=color,
            stroke_width=1.5,
            stroke_opacity=0.65,
        )
        panel.move_to(UP * self.FORMULA_Y)
        formula = self.label(text, 26, color, BOLD).move_to(panel)
        return VGroup(panel, formula)

    def replace_block(self, old_block, new_block):
        if old_block is None:
            self.play(FadeIn(new_block[0]), Write(new_block[1]), run_time=0.65)
        else:
            self.play(FadeOut(old_block), run_time=0.22)
            self.play(FadeIn(new_block[0]), Write(new_block[1]), run_time=0.65)
        return new_block

    def construct(self):
        self.camera.background_color = "#101820"

        title = self.label("蜜蜂、两列火车：到底飞了多少英里？", 34, YELLOW, BOLD)
        title.move_to(UP * self.TITLE_Y)
        subtitle = self.label("先看现象，再抓住真正关键的时间", 23, WHITE)
        subtitle.move_to(UP * self.SUBTITLE_Y)

        self.play(Write(title), FadeIn(subtitle, shift=DOWN * 0.15), run_time=1.1)

        rail = Line(LEFT * 5.25, RIGHT * 5.25, color=GRAY_B, stroke_width=4)
        rail.move_to(UP * self.VISUAL_Y)
        left_marker = self.label("0", 18, GRAY_B).next_to(rail.get_start(), DOWN, buff=0.16)
        right_marker = self.label("100 英里", 18, GRAY_B).next_to(rail.get_end(), DOWN, buff=0.16)
        distance_brace = Brace(rail, UP, color=GRAY_B)
        distance_text = self.label("相距 100 英里", 24, GRAY_B).next_to(distance_brace, UP, buff=0.08)

        train_y = self.VISUAL_Y
        train_a = self.train(BLUE, "火车 A").move_to([ -5, train_y, 0])
        train_b = self.train(GREEN, "火车 B").move_to([5, train_y, 0])

        caption = None
        formula = None
        caption = self.replace_block(caption, self.caption_block("两列火车相距 100 英里，在同一轨道上相向行驶。"))
        self.play(Create(rail), FadeIn(left_marker), FadeIn(right_marker), run_time=0.7)
        self.play(FadeIn(train_a, shift=RIGHT * 0.3), FadeIn(train_b, shift=LEFT * 0.3), run_time=0.8)
        self.play(Create(distance_brace), Write(distance_text), run_time=0.7)
        self.wait(0.35)

        bee = self.bee().move_to(train_a.get_center() + UP * 0.75)
        caption = self.replace_block(caption, self.caption_block("蜜蜂速度更快，会在两列火车之间来回飞。", YELLOW))
        self.play(FadeIn(bee, scale=0.7), run_time=0.55)
        self.play(FadeOut(distance_brace), FadeOut(distance_text), run_time=0.35)

        # Coordinates: 100 miles maps to 10 scene units. One hour maps to t=1.
        time = ValueTracker(0)

        def x_a(t):
            return -5 + 5 * t

        def x_b(t):
            return 5 - 5 * t

        # Precompute several turn-around moments. The later infinite tail is
        # visually compressed by stopping near t=1.
        events = [(0.0, -5.0, 1)]
        t = 0.0
        x = -5.0
        direction = 1
        while t < 0.995 and len(events) < 12:
            if direction == 1:
                dt = (x_b(t) - x) / 15
                t = t + dt
                x = x_b(t)
            else:
                dt = (x - x_a(t)) / 15
                t = t + dt
                x = x_a(t)
            direction *= -1
            events.append((t, x, direction))

        def bee_x(current_t):
            for index in range(len(events) - 1):
                start_t, start_x, direction_at_start = events[index]
                end_t = events[index + 1][0]
                if start_t <= current_t <= end_t:
                    return start_x + direction_at_start * 10 * (current_t - start_t)
            return 0

        train_a.add_updater(lambda m: m.move_to([x_a(time.get_value()), train_y, 0]))
        train_b.add_updater(lambda m: m.move_to([x_b(time.get_value()), train_y, 0]))
        bee.add_updater(lambda m: m.move_to([bee_x(time.get_value()), train_y + 1.0, 0]))

        trail = TracedPath(bee.get_center, stroke_color=YELLOW, stroke_width=4, dissipating_time=8)

        status_panel = RoundedRectangle(
            width=2.9,
            height=0.9,
            corner_radius=0.12,
            fill_color=BLACK,
            fill_opacity=0.55,
            stroke_color=GRAY_B,
            stroke_opacity=0.35,
        )
        status_panel.move_to([self.STATUS_X + 1.2, self.STATUS_Y - 0.22, 0])

        time_label = self.label("时间：", 19, WHITE)
        time_number = DecimalNumber(0, num_decimal_places=2, font_size=19, color=WHITE)
        time_unit = self.label("小时", 19, WHITE)
        time_text = VGroup(time_label, time_number, time_unit).arrange(RIGHT, buff=0.06)
        time_text.move_to([self.STATUS_X + 1.2, self.STATUS_Y, 0])
        time_number.add_updater(lambda m: m.set_value(time.get_value()))

        gap_label = self.label("两车距离：", 19, WHITE)
        gap_number = DecimalNumber(100, num_decimal_places=1, font_size=19, color=WHITE)
        gap_unit = self.label("英里", 19, WHITE)
        gap_text = VGroup(gap_label, gap_number, gap_unit).arrange(RIGHT, buff=0.06)
        gap_text.move_to([self.STATUS_X + 1.2, self.STATUS_Y - 0.38, 0])
        gap_number.add_updater(lambda m: m.set_value(max(0, 100 - 100 * time.get_value())))

        caption = self.replace_block(caption, self.caption_block("注意：蜜蜂的路径很复杂，但我们先观察两车距离怎么变。"))
        self.add(trail, status_panel, time_text, gap_text)
        self.play(time.animate.set_value(0.985), run_time=7, rate_func=linear)
        self.wait(0.35)

        train_a.clear_updaters()
        train_b.clear_updaters()
        bee.clear_updaters()
        time_number.clear_updaters()
        gap_number.clear_updaters()

        caption = self.replace_block(caption, self.caption_block("蜜蜂飞来飞去很复杂，但真正关键是：火车多久相遇？", YELLOW))
        self.wait(0.55)

        self.play(
            FadeOut(bee),
            FadeOut(trail),
            FadeOut(status_panel),
            FadeOut(time_text),
            FadeOut(gap_text),
            run_time=0.55,
        )

        caption = self.replace_block(caption, self.caption_block("两列火车相向而行，距离缩短的速度要相加。"))
        formula = self.replace_block(formula, self.formula_block("合速度：50 + 50 = 100 英里/小时", BLUE))
        self.wait(0.65)

        caption = self.replace_block(caption, self.caption_block("原来相距 100 英里，每小时缩短 100 英里。"))
        formula = self.replace_block(formula, self.formula_block("相遇时间：100 ÷ 100 = 1 小时", BLUE))
        self.wait(0.65)

        caption = self.replace_block(caption, self.caption_block("蜜蜂一直飞到火车相遇，所以它也飞了 1 小时。", YELLOW))
        formula = self.replace_block(formula, self.formula_block("蜜蜂路程：100 × 1 = 100 英里", GREEN))
        self.wait(0.8)

        answer = self.label("答：这只蜜蜂一共飞了 100 英里。", 38, YELLOW, BOLD)
        answer.move_to(ORIGIN)
        answer_box = SurroundingRectangle(answer, color=YELLOW, buff=0.22)

        self.play(
            FadeOut(subtitle),
            FadeOut(rail),
            FadeOut(left_marker),
            FadeOut(right_marker),
            FadeOut(train_a),
            FadeOut(train_b),
            FadeOut(caption),
            FadeOut(formula),
            run_time=0.8,
        )
        self.play(Write(answer), Create(answer_box), run_time=1)
        self.wait(2)

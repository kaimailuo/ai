# 文字、公式与样式

## 文字对象

- `Text`：普通文本，依赖系统字体。
- `MarkupText`：需要局部样式的文本。
- `Paragraph`：多行段落。
- `Tex`：LaTeX 文本。
- `MathTex`：数学公式。

中文优先使用明确存在的系统字体，并在目标机器上检查字体回退。长文本应主动换行，不要只靠整体缩小。

```python
title = Text("傅里叶变换", font_size=42, weight=BOLD)
formula = MathTex(r"F(\omega)=\int f(t)e^{-i\omega t}\,dt")
VGroup(title, formula).arrange(DOWN, buff=0.5)
```

## 公式结构

为了稳定着色和变换，把关键部分拆成独立参数：

```python
formula = MathTex("a^2", "+", "b^2", "=", "c^2")
formula[0].set_color(BLUE)
formula[2].set_color(GREEN)
formula[4].set_color(YELLOW)
```

复杂公式变换前，确认源和目标的 token 切分一致。需要精确匹配时使用 `TransformMatchingTex`，并考虑 `substrings_to_isolate`。

## 样式层级

- 先建立背景、主色、辅助色和警示色。
- 同一语义始终使用同一颜色。
- 正文与背景保持足够对比度。
- 次要对象降低不透明度，不要只靠缩小。

常用接口：

```python
mob.set_fill(BLUE, opacity=0.8)
mob.set_stroke(WHITE, width=2)
mob.set_opacity(0.6)
mob.set_color_by_gradient(BLUE, PURPLE)
```

## 文字动画

- 标题可使用 `Write` 或 `FadeIn`。
- 大段文字优先按行或按块出现，不要逐字播放过久。
- 公式推导优先使用匹配变换，保持视觉连续性。
- 需要光标效果时，确保 updater 或辅助对象在结束后被清理。

## 检查项

- 字体在渲染环境中是否可用。
- LaTeX 环境是否安装完整。
- 公式是否越界或因缩放而难以阅读。
- 颜色是否承担稳定语义。
- 文本出现速度是否允许观众读完。

# 布局、坐标轴与绘图

## 定位原则

优先使用相对布局接口：

- `next_to()`：放在对象旁边。
- `align_to()`：对齐边缘或中心。
- `arrange()`：排列组内对象。
- `to_edge()`、`to_corner()`：贴近画面边缘或角落。
- `move_to()`：移动到目标点或对象中心。
- `shift()`：在当前位置基础上偏移。

```python
title.to_edge(UP)
diagram.next_to(title, DOWN, buff=0.5)
legend.to_corner(UR)
```

避免大量散落的绝对坐标。相对布局更容易适应文案长度和画面比例变化。

## 坐标轴

```python
axes = Axes(
    x_range=[-3, 3, 1],
    y_range=[-2, 4, 1],
    x_length=8,
    y_length=5,
    tips=False,
)
labels = axes.get_axis_labels(MathTex("x"), MathTex("y"))
```

坐标与画面位置之间使用：

- `axes.c2p(x, y)`：坐标转画面点。
- `axes.p2c(point)`：画面点转坐标。

不要把数学坐标直接当作 Manim 场景坐标。

## 函数与区域

```python
graph = axes.plot(lambda x: x**2, x_range=[-2, 2], color=BLUE)
area = axes.get_area(graph, x_range=[0, 1.5], color=BLUE, opacity=0.3)
```

- 普通函数使用 `Axes.plot()`。
- 参数曲线使用 `ParametricFunction`。
- 极坐标或复杂路径先确认采样范围与步长。
- 动态曲线优先结合 `ValueTracker` 和 `always_redraw()`。

## 图表可读性

- 轴范围应覆盖重点数据，不要留出过多无用空间。
- 标签、曲线和辅助线使用不同视觉层级。
- 网格线降低透明度。
- 多条曲线同时出现时配合图例和稳定配色。
- 动画缩放坐标系时，把相关图形和标签放入同一组。

## 常见错误

- 修改轴后忘记重建依赖该轴的曲线。
- 标签跟随错误的对象或在缩放后脱离位置。
- 使用过密采样导致渲染缓慢。
- 面积填充范围超过函数实际定义域。

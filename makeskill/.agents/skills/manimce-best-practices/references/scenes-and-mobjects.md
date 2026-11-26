# 场景、对象与几何

## 场景结构

所有可渲染内容都放在 `Scene.construct()` 中。把复杂场景拆成返回 `Mobject` 的小函数，避免把所有创建和动画逻辑堆在一个方法里。

```python
from manim import *


class GeometryDemo(Scene):
    def build_diagram(self):
        circle = Circle(radius=1.2, color=BLUE)
        label = Text("圆").next_to(circle, DOWN)
        return VGroup(circle, label)

    def construct(self):
        diagram = self.build_diagram()
        self.play(Create(diagram[0]), FadeIn(diagram[1]))
        self.wait()
```

常用场景类型：

- `Scene`：普通二维动画。
- `MovingCameraScene`：需要平移或缩放相机。
- `ThreeDScene`：三维对象和三维相机。
- `ZoomedScene`：局部放大视图。

## 对象生命周期

- `add()`：立即加入，不产生动画。
- `remove()`：从场景移除。
- `play()`：执行动画并更新场景状态。
- `clear()`：确实要清空整个场景时才使用。

若对象稍后还要继续变换，保留同一个 Python 变量；不要在每一步重新创建外观相同但身份不同的对象。

## 分组

- 同类矢量对象优先使用 `VGroup`。
- 需要包含非 `VMobject` 时使用 `Group`。
- 需要整体定位或缩放时，先分组再操作。

```python
row = VGroup(Circle(), Square(), Triangle())
row.arrange(RIGHT, buff=0.6)
row.move_to(ORIGIN)
```

## 常用几何

- 基础形状：`Circle`、`Square`、`Rectangle`、`RoundedRectangle`、`Polygon`。
- 点和线：`Dot`、`Line`、`DashedLine`。
- 方向元素：`Arrow`、`DoubleArrow`、`Vector`、`CurvedArrow`。
- 包围与强调：`SurroundingRectangle`、`Brace`、`Cross`。

连接两个对象时，优先用对象边界而非写死坐标：

```python
arrow = Arrow(left.get_right(), right.get_left(), buff=0.1)
```

## 检查项

- 对象是否超出画面安全区域。
- 线条在缩放后是否过细。
- 分组后索引是否仍与后续变换逻辑一致。
- 是否误用 `add()` 导致预期动画没有出现。

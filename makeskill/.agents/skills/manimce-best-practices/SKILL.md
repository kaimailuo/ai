---
name: manimce-best-practices
description: 为 Manim Community Edition（ManimCE）动画代码提供设计、实现、调试和渲染最佳实践。用户提到 Manim、Manim Community、ManimCE，代码包含 `from manim import *`，运行 `manim` 命令，或处理 Scene、MathTex、Create、ThreeDScene、相机、坐标轴、图像绘制和 updater 时使用。不适用于使用 `manimlib` 与 `manimgl` 命令的 3b1b/ManimGL。
---

# ManimCE 最佳实践

先确认项目使用 `from manim import *` 和 `manim` CLI；若代码使用 `manimlib` 或 `manimgl`，不要套用本 Skill。

## 工作流

1. 确认目标是新建场景、修改动画、排查渲染问题还是优化视觉表现。
2. 只读取与任务相关的参考文件，避免一次载入全部资料。
3. 优先复用 `assets/templates/` 和 `assets/examples/` 中的实现。
4. 编写或修改后先做 Python 语法检查，再用低质量参数快速试渲染。
5. 检查布局、节奏、公式、相机和对象生命周期后，再输出高质量版本。

## 参考导航

- [场景、对象与几何](references/scenes-and-mobjects.md)：`Scene`、`Mobject`、常用形状、线和箭头。
- [动画、变换与时间](references/animation-and-timing.md)：创建、变换、组合动画、缓动和时长。
- [文字、公式与样式](references/text-and-style.md)：`Text`、`Tex`、`MathTex`、颜色和描边。
- [布局、坐标轴与绘图](references/layout-and-graphs.md)：定位、分组、`Axes`、函数和参数曲线。
- [三维、相机与更新器](references/three-d-camera-updaters.md)：`ThreeDScene`、移动相机、`ValueTracker` 和 updater。
- [命令行与配置](references/cli-and-config.md)：渲染参数、`manim.cfg`、环境检查和常见故障。

## 可复用资产

场景模板：

- [基础二维场景](assets/templates/basic_scene.py)
- [移动相机场景](assets/templates/camera_scene.py)
- [三维场景](assets/templates/threed_scene.py)

完整示例：

- [基础动画](assets/examples/basic_animations.py)
- [数学可视化](assets/examples/math_visualization.py)
- [更新器模式](assets/examples/updater_patterns.py)
- [函数绘图](assets/examples/graph_plotting.py)
- [三维可视化](assets/examples/3d_visualization.py)
- [Lorenz 吸引子](assets/examples/lorenz_attractor.py)
- [注意力机制可视化场景](assets/examples/attention/scenes.py)
- [注意力机制辅助函数](assets/examples/attention/helpers.py)

## 最小场景

```python
from manim import *


class Demo(Scene):
    def construct(self):
        circle = Circle(color=BLUE)
        self.play(Create(circle))
        self.wait()
```

开发阶段优先运行：

```bash
manim -pql scene.py Demo
```

交付前根据需要改用 `-qm`、`-qh` 或 `-qk`。

## 核心约束

- 不要混用 ManimCE 与 ManimGL API。
- 对后续仍需使用的对象优先用 `Transform`；需要替换对象身份时使用 `ReplacementTransform`。
- 公式变换优先使用结构稳定的 `MathTex` 子对象。
- updater 使用结束后及时移除，避免后续动画继续改变对象。
- 三维对象与二维 UI 混用时，明确哪些对象固定在画面坐标系。
- 不确定版本行为时检查当前安装版本和官方 API，不要依赖过时教程。

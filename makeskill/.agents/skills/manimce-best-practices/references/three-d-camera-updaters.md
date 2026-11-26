# 三维、相机与更新器

## 三维场景

```python
class SurfaceDemo(ThreeDScene):
    def construct(self):
        axes = ThreeDAxes()
        self.set_camera_orientation(phi=70 * DEGREES, theta=-45 * DEGREES)
        self.play(Create(axes))
        self.begin_ambient_camera_rotation(rate=0.15)
        self.wait(3)
        self.stop_ambient_camera_rotation()
```

- 使用 `ThreeDAxes` 建立空间参照。
- `set_camera_orientation()` 设置初始视角。
- 环绕旋转适合展示结构，不要持续过久。
- 半透明曲面注意渲染顺序和遮挡关系。

二维标题或说明需要固定在屏幕上时，使用 `add_fixed_in_frame_mobjects()`，不要让它随三维相机旋转。

## 移动相机

在 `MovingCameraScene` 中操作 `self.camera.frame`：

```python
self.play(
    self.camera.frame.animate
    .set(width=4)
    .move_to(target)
)
```

相机移动前保存状态，需要回到全景时恢复。避免同时大幅移动相机和多个主体对象，观众难以判断运动来源。

## 更新器

```python
tracker = ValueTracker(0)
dot = always_redraw(
    lambda: Dot(axes.c2p(tracker.get_value(), tracker.get_value() ** 2))
)
self.add(dot)
self.play(tracker.animate.set_value(2), run_time=3)
```

使用场景：

- 数值驱动位置、角度或颜色。
- 标签持续跟随对象。
- 曲线、切线或面积随参数更新。

原则：

- updater 回调保持轻量。
- 能用 `ValueTracker` 表达的状态不要散落在全局变量中。
- 动态阶段结束后调用 `clear_updaters()` 或移除对应 updater。
- `always_redraw()` 会重复创建对象，复杂对象可能影响性能。

## 三维性能

- 开发阶段降低曲面分辨率。
- 减少同时存在的高面数对象。
- 先低质量试渲染相机路径，再提高输出质量。
- 透明对象过多时检查排序和闪烁问题。

# 动画、变换与时间

## 创建与消失

- `Create`：绘制矢量路径。
- `Write`：书写文字或公式。
- `FadeIn`、`FadeOut`：淡入淡出。
- `GrowFromCenter`：从中心生长。
- `DrawBorderThenFill`：先画边框再填充。
- `Uncreate`：反向擦除路径。

## 变换选择

- `Transform(a, b)`：保留 `a` 的对象身份，并把它变成 `b` 的外观。
- `ReplacementTransform(a, b)`：从场景中移除 `a`，由 `b` 接替。
- `TransformMatchingShapes`：按形状匹配文本或图形。
- `TransformMatchingTex`：按 LaTeX 子串匹配公式。
- `.animate`：对位置、比例、颜色等属性做简洁插值。

```python
self.play(square.animate.shift(RIGHT).set_color(BLUE))
```

后续仍引用原变量时优先使用 `Transform`；需要让目标对象成为后续主体时使用 `ReplacementTransform`。

## 组合动画

```python
self.play(
    LaggedStart(
        *[FadeIn(item, shift=UP) for item in items],
        lag_ratio=0.15,
    )
)
```

- `AnimationGroup`：并行动画，可设置延迟比例。
- `LaggedStart`：按固定间隔依次启动。
- `Succession`：前一个结束后再开始下一个。
- 单次 `play()` 中传入多个动画：最直接的并行方式。

## 节奏

- 普通操作通常使用 0.5–2 秒。
- 复杂公式或三维旋转应给观众足够阅读时间。
- 连续同类动作适当加速，关键结论前后留停顿。
- 不要让每个动作都使用相同时长。

```python
self.play(Create(axis), run_time=1.2, rate_func=smooth)
self.wait(0.5)
```

常用缓动：

- `linear`：匀速，适合持续旋转和数据流。
- `smooth`：默认自然过渡。
- `rush_into`、`rush_from`：强调进入或离开。
- `there_and_back`：突出后恢复。

## 常见错误

- 在同一个 `play()` 中同时对同一对象执行互相冲突的动画。
- `ReplacementTransform` 后继续操作已经移除的源对象。
- 动画组的 `lag_ratio` 和总 `run_time` 不匹配，导致节奏过快。
- 依赖自动匹配公式，但源与目标的 LaTeX 拆分方式不同。

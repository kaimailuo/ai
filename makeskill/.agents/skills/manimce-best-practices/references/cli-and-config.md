# 命令行与配置

## 常用命令

```bash
manim -pql scene.py Demo
manim -pqm scene.py Demo
manim -pqh scene.py Demo
manim -qk scene.py Demo
manim --format gif scene.py Demo
manim checkhealth
```

质量参数：

- `-ql`：快速开发预览。
- `-qm`：中等质量检查。
- `-qh`：高质量输出。
- `-qk`：4K 输出，确认必要后再使用。
- `-p`：完成后预览。

命令不可用时尝试 `python -m manim`，并确认执行命令的 Python 与安装 Manim 的环境一致。

## 配置文件

可在项目根目录使用 `manim.cfg` 保存重复设置：

```ini
[CLI]
quality = medium_quality
background_color = BLACK
frame_rate = 30
```

优先把项目级固定参数写入配置文件，把单次实验参数留在命令行。不要在场景代码中散落与输出环境强绑定的路径。

## 推荐验证顺序

1. 使用 Python 编译检查语法。
2. 渲染单个场景的低质量版本。
3. 检查终端警告、缺失字体和 LaTeX 错误。
4. 检查最终分辨率、帧率和输出格式。
5. 最后执行高质量渲染。

## 常见故障

- 找不到 `manim`：检查虚拟环境和 `PATH`。
- `MathTex` 失败：检查 LaTeX 工具链及缺失包。
- `Text` 字体异常：确认字体名称和系统安装状态。
- 预览不打开：去掉 `-p`，直接检查输出文件。
- 渲染很慢：降低质量、分辨率、曲面采样或动态对象数量。
- API 不存在：确认安装的是 ManimCE，而不是 ManimGL，并检查版本。

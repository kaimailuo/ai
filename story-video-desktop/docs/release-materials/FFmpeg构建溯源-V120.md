# Intel macOS FFmpeg 构建溯源 · V120

2026-12-06 核对本机 `ffmpeg-static@5.3.0` 的 `darwin-x64` 资产。发布脚本指向 Evermeet 的 `6.1.1`，官方 FFmpeg `n6.1.1` 可作为源码基线。当前证据覆盖发布资产指纹、版本、编译器、配置和库版本。构建使用的确切源码树及补丁仍待确认。

## 锁文件与发布资产

| 环节 | 核对结果 | 证据 |
| --- | --- | --- |
| npm 包 | 锁文件与 npm 公共注册表均为 `5.3.0`，`integrity` 相同。注册表的 `gitHead` 为 `24504b7d549c0400e099720b3d5854577693a63a`，默认二进制标签为 `b6.1.1`。 | [锁文件](../../package-lock.json) · [npm 元数据](https://registry.npmjs.org/ffmpeg-static/5.3.0) |
| 分发提交 | `b6.1.1` 的附注标签指向同一提交。对应的发布工作流下载、解压并上传 Intel Mac FFmpeg 资产。 | [标签对象](https://api.github.com/repos/eugeneware/ffmpeg-static/git/tags/3086ea9656fc0c504e536c01ceb4202c9aa2ee0f) · [下载脚本](https://github.com/eugeneware/ffmpeg-static/blob/24504b7d549c0400e099720b3d5854577693a63a/download-binaries/index.sh#L102-L112) · [发布工作流](https://github.com/eugeneware/ffmpeg-static/blob/24504b7d549c0400e099720b3d5854577693a63a/.github/workflows/release-binaries.yml) |
| 本机文件 | 复核二进制、README、LICENSE 的大小和 SHA-256，三份均与 V103 保存的 GitHub 发布资产摘要一致。二进制为 78,862,176 字节，SHA-256 为 `ebdddc936f61e14049a2d4b549a412b8a40deeff6540e58a9f2a2da9e6b18894`。 | [V103 三项摘要](../../artifacts/ffmpeg-origin-v103-20261203/公开资产与本机字节核对.json) · [发布页](https://github.com/eugeneware/ffmpeg-static/releases/tag/b6.1.1) |

下载脚本从 `/info/ffmpeg/6.1.1` 取 ZIP 地址，从 `/info/ffmpeg/release` 另取 README，并从 FFmpeg 仓库的 `HEAD:/LICENSE.md` 取许可证说明。实测本机 README 解析后的 JSON 与 Evermeet 的 `/info/ffmpeg/8.0` 完全一致。复核时 `/info/ffmpeg/release` 已返回 `9.1`。脚本的固定版本二进制与动态 README 来源解释了 `6.1.1-tessus` 和 `8.0` 为何可以出现在同一发布中。历史工作流公开查询未返回该提交的运行记录。 [固定版本元数据](https://evermeet.cx/ffmpeg/info/ffmpeg/6.1.1) · [8.0 元数据](https://evermeet.cx/ffmpeg/info/ffmpeg/8.0) · [最新发行版接口](https://evermeet.cx/ffmpeg/info/ffmpeg/release) · [工作流运行查询](https://api.github.com/repos/eugeneware/ffmpeg-static/actions/workflows/release-binaries.yml/runs?head_sha=24504b7d549c0400e099720b3d5854577693a63a)

## 上游版本和配置

- 官方源码标签 `n6.1.1` 对应提交 `e38092ef9395d7049f871ef4d5411eb410e283e0`。读取官方 `ffmpeg-6.1.1.tar.xz` 的 `RELEASE` 及版本头文件，与本机 `-version`、Evermeet 6.1.1 元数据逐项比较，下面 8 个库版本均一致。源码压缩包实测 SHA-256 为 `8684f4b00f94b85461884c3719382f1261f0d9eb3d59640a1f4ac0873616f968`，本轮未验该压缩包的独立签名。 [官方标签对象](https://api.github.com/repos/FFmpeg/FFmpeg/git/tags/6f4048827982a8f48f71f551a6e1ed2362816eec) · [官方源码包](https://ffmpeg.org/releases/ffmpeg-6.1.1.tar.xz)
- 本机报告 `6.1.1-tessus`、Apple clang `11.0.0 (clang-1100.0.33.17)`。44 个配置参数与 2024-06-21 FFmpeg 用户邮件中转引的 Evermeet 发行版输出顺序完全一致。其中包括 `--prefix=/opt/ffmpeg`、`--extra-version=tessus`、`--enable-gpl`、`--enable-version3`、`--enable-libx264`、`--pkg-config-flags=--static`。本机 `-L` 报告 GPL 第 3 版或更新版本。Evermeet 当前首页配置多了 `--enable-libharfbuzz`，历史构建以本机输出及历史记录为准。 [本机完整参数](../../artifacts/ffmpeg-origin-v103-20261203/本机版本与构建参数.txt) · [2024 年邮件](https://ffmpeg.org/pipermail/ffmpeg-user/2024-June/058273.html) · [Evermeet 首页](https://evermeet.cx/ffmpeg/)
- Evermeet 历史接口报告解压后二进制为 78,862,176 字节，与本机大小一致。该接口还列出 48 条外部库版本记录，例如 `x264 20231123-c1c9931d 0.164.3172`、`x265 20231213-ce8642f22 3.5+112-ce8642f22`、`libass 0.17.0` 和 `freetype 2.12.1`。这些记录可用于追查依赖源码，实际链接的完整清单及传递依赖仍待确认。 [Evermeet 历史元数据](https://evermeet.cx/ffmpeg/info/ffmpeg/6.1.1)

| 内部库 | 三方一致的版本 |
| --- | --- |
| `libavutil` | `58.29.100` |
| `libavcodec` | `60.31.102` |
| `libavformat` | `60.16.100` |
| `libavdevice` | `60.3.100` |
| `libavfilter` | `9.12.100` |
| `libswscale` | `7.5.100` |
| `libswresample` | `4.12.100` |
| `libpostproc` | `57.3.100` |

## 缺失材料

- Evermeet 6.1.1 的 ZIP 下载地址重定向到 `e.deolaha.ca:4242`，本会话在重定向后遇到 TLS 错误及 HTTP 403。历史 ZIP 未取得，因此还无法验其分离签名或提取 `ffmpeg` 与发布资产做逐字节比较。 [历史 ZIP 与签名地址](https://evermeet.cx/ffmpeg/info/ffmpeg/6.1.1)
- 对应源码仍需 Tessus 当时采用的确切 FFmpeg 源码树、补丁或无补丁说明，以及实际链接的外部库与传递依赖的源码版本和补丁。还缺联编脚本、工具链及 SDK、编译与链接环境等记录。版本号、库版本和 `configure` 参数可用于核对这些材料，逐字节复现待验。
- PF-09 维持部分实现。项目分发许可、对应源码的交付方式、实际安装包通知和最终 DMG 审查仍待完成。 [分发材料](README.md)

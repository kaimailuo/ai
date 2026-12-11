# 分发材料

使用 `./node_modules/.bin/tsx scripts/collect-licenses.ts docs/release-materials/新的目录名` 收集本机生产依赖、Electron 运行时通知和原生二进制指纹。脚本只读本机依赖及锁文件，不联网、不构建；输出目录必须尚不存在，避免覆盖历史材料。

各次目录中的 `README.md` 和 `inventory.json` 记录实际覆盖范围及缺项。许可证保留原文语言。本材料准备工作不代表最终安装包已经满足所有许可证义务；正式分发须完成精确源码与构建对应、许可选择、通知入包和安装包验收。

V95 已配置 electron-builder 将 `20261203` 材料映射到应用 `Contents/Resources/third-party`。`npm run check:release-notices` 只读核对本机平台、锁文件、通知、依赖版本及二进制指纹，拒绝旧材料、额外文件／符号链接或路径越界。`package:mac` 会先执行此检查，变更依赖后须另建新材料目录、审查并更新映射，不覆盖旧证据。当前 55 项依赖、35 份通知／4 个二进制匹配；FFmpeg 版本冲突仍保留。尚未执行打包或核验实际 DMG，详见 [V95](../../artifacts/release-notices-v95-20261203/通知入包配置与核验-V95.md)。

V103 核对了公开 GitHub `b6.1.1` 发布资产摘要。本机 FFmpeg 二进制、相邻 README 和 LICENSE 的大小和 SHA-256 均匹配，二进制报告 `6.1.1-tessus`，README 记录 `8.0`。可运行 `./node_modules/.bin/tsx scripts/check-ffmpeg-origin.ts artifacts/新的目录名` 读取公开元数据并保存新证据。 [V103 资产核对](../../artifacts/ffmpeg-origin-v103-20261203/公开资产来源核对-V103.md)

V120 追查到 Intel Mac 发布脚本固定从 Evermeet 下载 6.1.1 二进制，同时从最新发行版接口获取 README。本机 README 与 Evermeet 8.0 元数据一致。官方 `n6.1.1` 源码基线、Evermeet 历史元数据及本机内部库版本吻合，历史报告的编译器和 44 个配置参数也与本机一致。历史 ZIP 的字节与签名、确切构建源码和依赖构建记录仍待确认。 [V120 构建溯源](FFmpeg构建溯源-V120.md)

# ModelDock · AI 接入管家

中文桌面工作台，统一管理 Codex CLI、Claude Code、Claude Desktop 的接入配置，以及 Codex 官方账号快照与本地技能。采用 Electron + React + 严格模式 TypeScript，独立实现，不依赖卡扣服务端。当前版本为 0.4.0，仍属于 MVP，不是完整同类产品替代版。

## 当前功能

- 服务商与 API Key 新增、编辑、删除；支持自定义 HTTPS 地址和本机 HTTP 服务。
- Key 使用 Electron `safeStorage` 加密，界面仅显示末四位；系统加密不可用时拒绝保存。
- Codex 接入验收：单独确认额度消耗后检查 Responses 普通响应、SSE、虚构工具调用和结果回传；支持停止、失败即停及本地历史报告。
- Codex Responses 服务商切换；Claude Code Anthropic 配置切换。
- Claude Desktop 第三方网关 profile 接入，更新配置库及部署模式，保留其他 profile 和 MCP 配置。
- Codex 官方账号快照加密保存、重命名、删除、切换与恢复；仅支持 `auth.json` 的 file 存储模式。
- 写入前预览、配置指纹检查、操作锁、加密快照与最新优先恢复。
- CLI 检测、版本读取、独立目录安装/升级、打开系统终端启动。
- 运行诊断：当前及其他 CLI 路径、重复安装提示、进程与常见 Shell 文件里的环境冲突线索，不显示变量值、不自动修改环境。
- Codex 配置局部编辑保留注释与排版；官方切换前同步同一已保存身份的磁盘凭据，避免恢复 CLI 已轮换的旧令牌。
- 多文件操作恢复日志；异常中断后提示撤销未完成操作，不强制覆盖外部修改。
- 本地 Skill ZIP 导入到 Codex 或 Claude Code，安装记录、内容修改检测与卸载。
- 中文工作台、服务商搜索、状态反馈与响应式布局。

## 启动

需要 Node.js 22.12+ 和 npm。CLI 安装功能也要求本机存在 Node.js / npm。

```bash
npm install
npm run dev
```

### 浏览器界面预览

```bash
npm run preview
```

访问 `http://127.0.0.1:5178`。页面明确显示演示模式；仅可演示服务商编辑和切换交互，不保存真实 Key、不访问本地配置、不安装程序、不发起 API 请求。请勿在演示模式填写真实 Key。

### 局部验证

日常优先指定相关文件，例如：

```bash
npx vitest run tests/accounts.test.ts tests/desktop.test.ts tests/tools.test.ts
npx eslint src/main/tools.ts src/main/core/accounts.ts src/main/core/desktop.ts
```

自动化桌面烟雾测试见 `scripts/desktop-smoke.mts`，它通过本机 CDP 调用真实 preload/IPC，必须显式指向名称含 `model-dock-smoke` 的隔离数据目录和配置目录，不用于真实用户配置。

本项目完整校验脚本为 `npm run typecheck`、`npm run lint`、`npm test`；需要完整验证时先确认范围。烟雾脚本默认不下载安装 CLI；仅在显式设置 `MODELDOCK_SMOKE_INSTALL=1` 时测试真实 Codex 安装。

## 使用步骤

1. 打开「偏好设置」，确认 CLI 配置目录及 Desktop 的官方目录、第三方目录和应用位置。
2. 添加服务商，填写 Base URL、Key、适用工具和服务商实际支持的模型名称。
3. 在「AI 工具」选择服务商，点击「接入」，核对预览后确认。
4. 重新启动已有工具会话，或通过本应用「启动」打开新的终端会话。
5. 如需回退，在「配置备份」从最新快照开始恢复。

### 配置约定

- Codex 服务商接入默认读取 `~/.codex/config.toml`，通过独立 `modeldock_<id>` provider 写入 Responses 地址与 `experimental_bearer_token`，不修改官方 `auth.json`；官方账号切换是单独功能，会同时修改认证与配置。
- Claude Code 默认读取 `~/.claude/settings.json`，更新 `ANTHROPIC_BASE_URL` 和模型；按服务商选择写入 `ANTHROPIC_AUTH_TOKEN`（Bearer）或 `ANTHROPIC_API_KEY`（x-api-key），移除另一种冲突凭据。
- Codex TOML 仅局部编辑受管理的字段，保留无关字段、注释、CRLF 换行和排版；修改后重新解析，并核对完整语义。受管理服务商的紧凑内联表等无法安全编辑的写法会拒绝写入，请先改为独立表格。备份恢复仍会原样写回。
- 全部 Key 在本应用状态文件中为密文；应用到工具的配置里会包含工具运行需要的 Key，配置文件权限设为当前用户读写。
- 如果使用自定义目录，外部启动 CLI 时也需要设置 `CODEX_HOME` 或 `CLAUDE_CONFIG_DIR`；本应用启动会自动设置。
- 不覆盖预览后被外部程序修改的配置，也不自动跟随符号链接目录。
- 连接测试只请求模型列表，不生成内容。部分兼容服务不提供模型列表，404 不代表推理接口一定不可用。
- 模型列表成功不代表模型权限或推理成功；模型、订阅与分组权限应分别确认。
- 如果发现未完成操作，界面会禁止新切换和修改目录；点击「恢复一致状态」撤销中断操作。配置被外部修改时会停止恢复，应保留状态与备份后人工核对。

### 接入验收（可能产生费用）

在「服务商」点击 Codex 服务商的「接入验收」，核对目标与模型、勾选额度授权后开始。只使用已保存的用户级 Key，不使用管理员凭据。

- 最多四次网关请求，每次申请最多 512 个输出 Token，失败即停，不自动重试或降级模型。网关内部可能重试，参数和平台限额不保证上游绝不超额。
- 分别验证 Responses JSON、真实 SSE 文本增量与完成事件、固定函数参数、虚构结果回传后的续答。不读取项目、不执行系统工具，不修改 CLI 配置。
- 单次确认两分钟有效且只能使用一次；配置变化须重新确认，同一应用实例只运行一个验收。停止后，已发送请求仍可能计费。
- 「验收记录」保留最近 30 份报告，位于应用数据目录 `acceptance-reports.json`，记录模型、配置指纹、步骤状态、HTTP 状态及可获得的 Token 数，不保存 Key、原始回复或工具参数。元数据未加密，仍需妥善保管。
- 这是历史协议结果，不等同于真实 Codex CLI、计费准确性或后续持续可用性验证。当前仅支持 Codex Responses，不支持 Anthropic 验收。

本轮腾讯云真实验收共发送两次网关请求：`gpt-5.4-mini` 和 `gpt-5.4` 均因上游订阅／模型权限被拒绝（HTTP 400）。流式与工具阶段均未执行；临时用户和 Key 已禁用。不要将“模型列表成功”误判为已接通推理。

### Claude Desktop

- macOS 默认目录为 `~/Library/Application Support/Claude` 与 `Claude-3p`；Windows 为 `~/AppData/Roaming/Claude` 与 `~/AppData/Local/Claude-3p`。目录可在设置中修改，Windows 分支尚未实机验证。
- 在 `Claude-3p/configLibrary` 写入独立 UUID profile、ModelDock 管理标记及 `_meta.json`，并将两种模式的 `claude_desktop_config.json` 设置为 `deploymentMode: "3p"`。五个文件统一备份和恢复，不直接修改设备管理策略。
- 网关需要支持 Anthropic Messages API、流式响应与工具调用；默认模型支持独立填写，留空复用 Claude Code 模型。Key 会写入工具需要的本地配置，备份和应用状态中则加密保存。
- 接入前完全退出 Claude Desktop，接入后重新打开；已运行的客户端可能覆盖配置。MDM 或云端管理策略可能优先于本地 profile。本次只验证配置生成和恢复，尚未完成真实 Claude Desktop 推理验证。
- 「官网安装 / 更新」打开官方页面，不是自动下载安装器。

### Codex 官方账号

1. 在选定 Codex 数据目录中完成 ChatGPT 官方登录，确保 `cli_auth_credentials_store = "file"`。
2. 打开「官方账号」，填写备注并保存当前登录；保存同一身份会刷新原快照。
3. 切换前关闭使用该目录的 Codex 会话，核对预览。切换同时恢复 `auth.json`、设置原生 `openai` provider、移除官方地址覆盖，并保留其他配置字段。
4. 启动新的会话，由官方 CLI 验证和刷新凭据。过期、撤销的 refresh token 可能需要重新登录，保存快照不保证登录永久有效。

官方账号预览前、Codex 服务商实际切换前，会按 workspace 账号标识与 JWT 中的稳定用户身份同时匹配已保存账号，采纳 `auth.json` 中当前的认证内容，并加密更新快照。不会按邮箱或 workspace 单独匹配，不会自动新增陌生账号；缺少稳定用户身份时不能保存新快照。界面也提供「同步当前凭据」和最后磁盘同步时间。

此操作只是采纳 CLI 已刷新到磁盘的凭据，不向 OAuth 服务请求续期。预览后认证变化会要求重新预览；本应用的锁不被外部 CLI 共享，因此切换前仍应关闭正在使用该配置目录的会话。普通状态刷新只读，不会自动同步或切换。

账号邮箱、套餐和过期提示来自本地 JWT 内容，仅作展示，不执行签名认证或向官方验证。当前不读取或切换系统 Keychain/keyring 中的认证。删除快照不退出当前登录，也不删除真实 `auth.json`。备份中可能包含旧认证，需妥善保管整个应用数据目录。

### Skill 包

ZIP 最大 20 MB，解压总内容不超过 40 MB，最多 500 个条目。必须有一份 `SKILL.md`，其 `name` 为英文、数字、下划线或连字符。允许整个技能位于一个根目录内。禁止路径穿越、链接、重复文件和不安全的文件名。

安装到所选工具的 `skills/<name>`。同名目录不覆盖；本地内容修改后禁用自动卸载，避免删除用户修改。

### 运行诊断

在「AI 工具」点击「运行诊断」。程序存在和程序检查通过分别展示；工作台的通过数量不代表推理接入已经成功。

- 列出 ModelDock 管理目录和 PATH 中实际可访问的 CLI，标记当前选择与实际文件路径。只对选定 CLI 运行 `--version`，不执行其他候选程序。
- 检查当前继承的 OpenAI / Anthropic 相关变量；macOS/Linux 还静态扫描选定主目录的 `.zshenv`、`.zprofile`、`.zshrc`、`.bash_profile`、`.bashrc`、`.profile`，每个文件最大 256 KB，不跟随符号链接。
- 只展示变量名、来源与行号，不回传变量值。不执行 Shell、不解析动态 `source` 或条件，也不自动删除变量；静态赋值只是冲突线索，未发现线索不代表终端环境一定无冲突。
- Windows 当前只检查进程继承环境，未扫描注册表；Claude Desktop 的设备策略仍须在客户端核对。

## 数据位置

应用状态位于 Electron 的用户数据目录中的 `state.json`，包括服务商元数据、账号备注与邮箱、加密 Key、加密认证快照及配置备份。系统加密保护的是凭据，账号邮箱等展示信息不加密；不要把整个状态文件当作可公开数据。旧版状态读取时补齐新字段，不移除旧服务商或 Key。

CLI 分别安装在 `tools/codex`、`tools/claude`，共用应用私有的 `npm-cache`。npm 下载退出成功后仍须通过 CLI 版本检查才显示安装完成；网络导致平台原生依赖缺失时显示失败。旧版 `tools/node_modules/.bin` 仍可检测，不自动删除或搬迁。

自动化验证可通过 `MODELDOCK_DATA_DIR` 与 `MODELDOCK_TEST_HOME` 指向隔离的测试目录。首次启动只读取状态和工具版本，不自动切换配置。

## 架构与取舍

```text
src/shared/           跨进程类型与输入校验
src/main/core/        文件原子操作、加密状态、配置切换、技能管理
src/main/             Electron 窗口、白名单 IPC、工具进程、连接测试
src/preload/          固定能力的 contextBridge
src/renderer/         React 中文界面与浏览器预览适配
tests/                隔离目录中的配置保护与技能操作测试
```

Electron 的 Node.js 层便于以 TypeScript 实现文件、进程、下载安装与后续 CDP 功能。代价是包体积较大；备选 Tauri 体积较小，但需要 Rust 原生层。第一版使用 JSON 状态文件配合原子写入与文件锁，避免额外原生数据库依赖；大量历史记录和复杂查询场景可以再迁移 SQLite。

接入验收选择主进程固定协议请求，便于约束请求数和避免执行任意工具；代价是不能证明真实 CLI 行为。备选直接启动 CLI 更贴近用户路径，但会增加进程、文件访问和额度控制风险，留待另行授权验收。

Desktop 选择本地 profile 而非直接写 MDM 策略，避免管理员权限和影响受管设备；代价是依赖客户端配置库格式。备选是在官方配置窗口手动应用，维护成本低但不能集中切换。官方账号先限定 file 模式，避免与系统凭据混用；直接集成 keyring 覆盖更广，但需要分平台实现、权限与安全验证。

### 借鉴 CC Switch

0.3.0 参考 [CC Switch](https://github.com/farion1231/cc-switch) 的关键字段局部修改、环境冲突诊断，以及切换前采纳 CLI 已轮换凭据的设计。本轮独立编写 TypeScript 实现，未复制其 Rust/React 代码、预设或品牌资源，也未引入其本地路由或 OAuth 管理器。

沿用现有 `smol-toml` 校验并局部编辑，避免额外原生依赖；代价是对无法可靠定位的受管理紧凑表采用拒绝写入策略。备选采用成熟的保留格式 TOML 编辑器，覆盖更多写法，但须验证平台依赖和打包成本。环境检测选择只读提示，而非自动清理，以免影响用户的其他工作流。

CC Switch 使用 MIT 许可；未来若直接复用其代码，需保留版权与许可，并单独核查依赖和资源授权。

## 后续模块

会话历史适配、CDP 汉化/皮肤、自动桌面工具安装器、Claude 官方账号切换、托盘和签名自动更新尚未纳入本版。真实服务商推理、官方认证续期及 CLI 安装/终端启动仍需目标环境端到端验收。

## 打包

```bash
npm run build
CSC_IDENTITY_AUTO_DISCOVERY=false npm run package:mac
```

`package:mac` 生成未签名 `.app` 目录，用于本机验证；正式分发前应配置开发者签名与公证。Windows 构建请在 Windows 环境验证后使用 `package:win`。

品牌图标保存在 `resources/`；可在项目根目录执行 `node --experimental-strip-types scripts/generate-icons.mts` 重新生成。

本次验证详情见 [0.4.0 验证记录](docs/验证记录-0.4.0.md)，历史记录见 [0.3.0](docs/验证记录-0.3.0.md) 与 [0.2.0](docs/验证记录.md)。本机产物为 `release/mac/ModelDock.app`（macOS Intel/x64，未签名）。

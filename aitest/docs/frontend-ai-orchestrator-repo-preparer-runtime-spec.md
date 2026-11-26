# repo-preparer 多仓执行规范与健康检查清单

这份文档把 `repo-preparer` 从“一个抽象 skill”继续细化成可落地的运行时规范，重点解决：

- 多仓前端项目如何稳定准备工作区
- Node / 包管理器 / codegen 如何判定
- 哪些健康检查必须在开发前通过
- 失败和重试时 workspace 如何处理

它和 `profiles/repo-runtime-profile.json` 的关系是：

- `profiles/repo-runtime-profile.json` 负责静态配置模板
- 这份文档负责解释执行顺序、检查规则和失败处理策略

## 1. repo-preparer 的职责边界

`repo-preparer` 只负责“把仓库准备到可开发状态”，不负责：

- 理解需求
- 写业务代码
- 跑完整发布流程
- 决定是否合并或发布

它应完成的事情只有这些：

- 选择并准备 workspace
- 拉取代码并切到目标 branch
- 安装依赖
- 识别运行时版本
- 识别是否需要 codegen
- 做开发前健康检查

## 2. 输入与输出目标

### 2.1 关键输入

- `repo`
- `cloneUrl`
- `branch`
- `baseBranch`
- `appKey`
- `runId`
- `workingRoot`
- `packageManagerHint`

### 2.2 关键输出

- `workspace`
- `packageManager`
- `nodeVersion`
- `needsCodegen`
- `prepareChecks`

输出目标不是“做了哪些命令”，而是“这个仓库现在能不能安全进入开发阶段”。

## 3. 多仓执行的标准阶段

建议把 repo-preparer 固定成 6 个阶段：

1. `resolve_profile`
2. `prepare_workspace`
3. `prepare_git_state`
4. `resolve_runtime`
5. `install_dependencies`
6. `run_preflight_checks`

只有全部完成，才返回 `workspace ready`。

## 4. 阶段 1：resolve_profile

目标：先从 `profiles/repo-runtime-profile.json` 里找到该仓库的运行配置。

优先级建议：

1. `appKey` 精确匹配
2. `repo` 精确匹配
3. 走 `defaults`

这一阶段要冻结出的信息：

- 目标 workspace 策略
- 基线分支
- Node 版本来源
- 包管理器
- 安装命令
- codegen 策略
- 需要的环境变量

其中建议明确区分：

- `repo`
  - 给人看、给平台回填的仓库访问地址

- `cloneUrl`
  - 真正用于 `git clone/fetch` 的仓库地址

不要把这两个概念混成一个字段，否则很容易出现“页面能访问、git 不能 clone”的问题。

如果 profile 缺失，不建议继续靠 skill 猜测全部运行时，而应：

- 至少降级到只读探测
- 或进入人工确认

## 5. 阶段 2：prepare_workspace

目标：为当前 `runId + appKey` 准备一个独立工作目录。

推荐策略：

- 首选 `git worktree`
- 次选独立 clone
- 不建议直接复用用户当前开发目录

推荐目录模板：

```text
/Users/kaimailuo/projects/workspace/runs/{runId}/{appKey}
```

### 5.1 workspace 健康规则

至少检查：

- 目录存在且可写
- 不是用户正在手改的目录
- 没有脏工作区残留
- 与其他运行中的 `runId` 不冲突

### 5.2 重试策略

- 同一 `runId + appKey` 重试时优先复用同一 workspace
- 复用前先做目录健康度检查
- 如果目录损坏或 git 状态异常，再重建 workspace

## 6. 阶段 3：prepare_git_state

目标：让仓库进入“可开发的正确分支状态”。

建议顺序：

1. 校验远端 repo 是否可访问
2. fetch 目标远端
3. 校验目标 branch 是否存在
4. checkout 到目标 branch
5. 校验当前 HEAD 与目标 branch 一致

### 6.1 关键检查

- `repo reachable`
- `branch exists`
- `branch checkout success`
- `working tree clean`

### 6.2 不建议做的事

- 不要在 repo-preparer 里自动 rebase
- 不要自动 merge `master`
- 不要覆盖已有本地未提交改动

这些都属于更高风险动作，应交给更上层人工确认或专门策略处理。

## 7. 阶段 4：resolve_runtime

目标：确定本次运行真正使用的 Node 和包管理器。

### 7.1 Node 版本判定顺序

建议固定顺序：

1. `.nvmrc`
2. `package.json.engines.node`
3. `package.json.packageManager`
4. `profiles/repo-runtime-profile.json`
5. 全局默认值

### 7.2 包管理器判定顺序

建议固定顺序：

1. `pnpm-lock.yaml` -> `pnpm`
2. `yarn.lock` -> `yarn`
3. `package-lock.json` -> `npm`
4. profile 中的显式声明

如果探测结果和 profile 声明冲突，建议：

- 优先用仓库事实
- 同时记录告警到 `audit`

## 8. 阶段 5：install_dependencies

目标：依赖安装完成，并且安装方式可重复。

建议使用 profile 中的固定命令，例如：

- `yarn install --frozen-lockfile`
- `pnpm install --frozen-lockfile`
- `npm install`

### 8.1 依赖安装成功标准

- 命令退出码为 0
- 锁文件未被非预期修改
- 核心依赖目录已可用

### 8.2 依赖安装失败时的处理

- 第 1 次失败：记录错误并重试一次
- 若仍失败：停止 repo-preparer，返回失败给 orchestrator
- 不建议在这一层做激进修复，比如自动改锁文件

如果失败原因明确属于 Node / pnpm engine 不兼容，当前已冻结的自动兜底顺序是：

1. `nvm use`
2. `nvm use 20`
3. `nvm use 16.14`

只有这 3 次都失败，才返回 `DEPENDENCY_INSTALL_FAILED`。

## 9. 阶段 6：run_preflight_checks

目标：在真正开发前做最小健康检查。

建议固定检查项：

- `cleanWorktree`
- `branchReady`
- `depsReady`
- `runtimeReady`
- `envReady`
- `codegenReady`

### 9.1 各检查项建议定义

- `cleanWorktree`
  - 当前 workspace 没有意外脏改动

- `branchReady`
  - 已处于平台指定 branch

- `depsReady`
  - 依赖安装完成

- `runtimeReady`
  - Node 与包管理器已按预期准备好

- `envReady`
  - 所需环境变量和凭证可用

- `codegenReady`
  - 若需要 codegen，则 codegen 已完成或确认可执行

## 10. codegen 执行规范

`repo-preparer` 不一定必须执行 codegen，但至少必须判定：

- 这个仓库要不要 codegen
- 什么时候执行
- 若不执行，会不会影响后续开发/校验

对于依赖 `paul` 的仓库，还应额外冻结一条规则：

- 在开始前端方案规划前，先执行接口生成脚本
- 默认先尝试 `npm run api`
- 如果仓库实际脚本名不是 `api`，则按仓库已有 script 名调整
- 如果仓库没有依赖 `paul`，则直接跳过，不作为阻塞项

建议策略：

- `before_implement`
  - 适合 API client 或类型依赖较强的仓库

- `before_frontend_planning`
  - 适合依赖 `paul` 生成接口、且规划前就需要最新接口代码的仓库

- `before_quality_gate`
  - 适合生成成本较高、且不是开发前必需的仓库

如果 codegen 是前置必要条件，应直接算进 `prepareChecks.codegenReady`。

## 11. 环境变量与凭证检查

建议 repo-preparer 在返回成功前，至少检查 profile 中声明的：

- `env.required`
- `credentials.gitProfile`
- `credentials.platformProfile`

这里不要校验“值是否正确”，但至少要校验：

- 是否存在
- 是否可读取
- 是否满足最小使用前提

否则自动化流程会在更靠后的位置才失败，定位体验很差。

## 12. 健康检查输出建议

建议把 `prepareChecks` 扩成下面这种结构，而不只保留 3 个布尔值：

```json
{
  "cleanWorktree": true,
  "branchReady": true,
  "depsReady": true,
  "runtimeReady": true,
  "envReady": true,
  "codegenReady": true
}
```

如果你想更细，还可以加：

```json
{
  "warnings": [
    "profile 声明 packageManager=pnpm，但仓库检测到 yarn.lock"
  ]
}
```

## 13. 失败分类建议

repo-preparer 的失败不要都混成一个错误，建议至少区分：

- `REPO_PROFILE_NOT_FOUND`
- `WORKSPACE_NOT_AVAILABLE`
- `GIT_REMOTE_UNREACHABLE`
- `BRANCH_NOT_FOUND`
- `CHECKOUT_FAILED`
- `RUNTIME_RESOLVE_FAILED`
- `DEPENDENCY_INSTALL_FAILED`
- `ENV_NOT_READY`
- `CODEGEN_FAILED`

这样后面 orchestrator 才能决定：

- 自动重试
- 进入人工确认
- 直接失败终止

## 14. repo-preparer 与 orchestrator 的责任分界

`repo-preparer` 负责：

- 准备仓库
- 检查运行时
- 检查环境是否就绪

`orchestrator` 负责：

- 决定失败后要不要重试
- 决定是否允许降级继续
- 决定是否进入人工确认

不要把“流程决策”塞进 repo-preparer。

## 15. 推荐的最小执行顺序

如果后面开始写实现，我建议 repo-preparer 先按这个最小顺序落地：

1. 从 `repo-runtime-profile` 找配置
2. 准备 workspace
3. fetch + checkout branch
4. 判定 Node / 包管理器
5. 安装依赖
6. 检查 required env
7. 判定并执行必要 codegen
8. 返回 `prepareChecks`

## 16. 与现有文件的关系

这份文档建议配合这些文件一起看：

- `profiles/repo-runtime-profile.json`
- `docs/frontend-ai-orchestrator-platform-runtime-profile.md`
- `docs/frontend-ai-orchestrator-architecture.md`
- `contracts/skills/repo-preparer.schema.json`

## 17. 一句话结论

`repo-preparer` 真正的价值，不是“拉个仓库”，而是把多仓前端自动化里最脆的底座先做稳：

- workspace
- git 状态
- runtime
- 依赖
- codegen
- 环境变量

只有这层稳定了，后面的 frontend-implementer 和 quality-gate 才不会反复踩环境坑。

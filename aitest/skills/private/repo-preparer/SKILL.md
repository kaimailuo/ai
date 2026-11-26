---
name: repo-preparer
description: 用于将本项目的前端仓库准备到安全且可开发的状态。适用于某个平台迭代已经具备 repo 和 branch 信息，且在实现前需要完成工作区准备、运行时解析、依赖安装与预检检查的场景。 Keywords: repo prepare workspace runtime install preflight
---

# 仓库准备器

将 repo 和 branch 元数据转换为干净、可供下游实现安全使用的本地工作区。

## 先读取

- `../../../contracts/skills/repo-preparer.schema.json`
- `../../../contracts/examples/skills/repo-preparer/input.json`
- `../../../contracts/examples/skills/repo-preparer/output-success.json`
- `../../../profiles/repo-runtime-profile.json`
- `../../../docs/frontend-ai-orchestrator-repo-preparer-runtime-spec.md`

## 必须流程

1. 解析仓库 profile。
2. 准备隔离工作区或 worktree。
3. 拉取并检出目标分支。
4. 优先根据仓库事实、其次根据 profile 解析 Node 和 package manager。
5. 使用固定命令安装依赖。
6. 判断实现前是否需要执行 codegen。
7. 如果仓库依赖 `paul`，则在开始前端方案规划前先执行接口生成脚本；默认尝试 `npm run api`，若仓库另有脚本名则按仓库事实调整；若未依赖 `paul` 则跳过。
7. 仅在预检通过后返回就绪状态。

## 安全规则

- 不要复用用户已有脏状态的工作目录。
- 不要覆盖无关的本地改动。
- 不要自动 rebase 或自动 merge。
- 如果缺少凭据或必需 env，就明确失败。

## scripts

- 优先复用 `./scripts/` 下已固化的仓库准备脚本，不要在 skill 内重复手写临时 git/install 逻辑。
- 分阶段脚本顺序：`resolve_profile.py` -> `prepare_workspace.py` -> `prepare_git_state.py` -> `resolve_runtime.py` -> `install_dependencies.py` -> `run_preflight_checks.py`
- 若流程是标准的完整仓库准备，优先直接调用 `./scripts/prepare_repo.py`
- 脚本输入输出约定见 `./scripts/README.md`
- 如果后续进入方案设计或前端实现前置准备，先检查是否需要执行 `paul` 接口生成脚本。

## 输出约束

- 严格遵循 schema 输出。
- 默认成功交接使用 `nextAction=api_contract_checker`。
- 如果 env、codegen 等额外检查会影响结果，在 schema 扩展前把它们写入 `audit.summary` 或 `errors`。

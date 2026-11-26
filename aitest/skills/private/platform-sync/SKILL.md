---
name: platform-sync
description: 用于将本项目已确认的前端需求与迭代计划同步到面向 Picasso 的平台数据。适用于流程需要创建或准备 Requirement 与 Iteration 记录、通过 Picasso adapter profile 做字段映射，并在不虚构平台状态的前提下返回平台 ID 与分支信息的场景。 Keywords: platform sync Picasso requirement iteration
---

# 平台同步

将已确认的计划映射为面向 Picasso 的对象。优先使用真实平台状态；在非 mock 运行中绝不伪造 ID。

## 先读取

- `../../../contracts/skills/platform-sync.schema.json`
- `../../../contracts/examples/skills/platform-sync/input.json`
- `../../../contracts/examples/skills/platform-sync/output-success.json`
- `../../../profiles/picasso-adapter-profile.json`
- `../../../profiles/repo-runtime-profile.json`
- `../../../docs/frontend-ai-orchestrator-picasso-adapter-mapping.md`

## 必须遵守

- 以 adapter profile 作为字段映射的唯一事实来源。
- 端名称到 `appKey/repo/baseBranch` 的默认绑定，优先读取 `repo-runtime-profile.json` 中的 `applicationBindings` 和 `repositories`。
- 创建 Iteration 时，默认使用 `requirementName-applicationName` 作为名称，其中 `applicationName` 优先读取 `repo-runtime-profile.json` 中仓库注册表的 `appName`。
- 遵守 profile 中定义的幂等规则。
- 如果 `enabled=false` 或缺少必需凭据，就停止并报告阻塞项；除非用户明确要求 mock 输出。
- 如果平台调用是异步的，就报告待完成的外部操作，不要假装它已经完成。
- 仅在真实已知时返回 `requirementId`、`iterationId`、`repo` 和 `branch`。
- 创建 Requirement 时，`planer` 必须先从需求文档大标题下方读取策划人姓名；如果存在多个姓名，取第一个，再按 `picasso-adapter-profile.json` 中的 `plannerLookup` 规则查询真实 `userId`。
- 创建 Iteration 时，优先使用 `picasso-adapter-profile.json` 中 `iteration.create` 定义的最小化参数，不要额外猜测 `baseBranch`、`appKey` 等平台未要求字段。

## scripts

- 优先复用 `./scripts/` 下已固化的 Picasso 操作脚本，不要在 skill 内重复手写临时 curl 或 ad-hoc Python。
- 需求侧优先调用：`resolve_planner_user.py` -> `build_requirement_payload.py` -> `create_requirement.py`
- 迭代侧优先调用：`resolve_app_binding.py` -> `build_iteration_payload.py` -> `create_iteration.py`
- 若流程是标准的“建需求 + 建迭代”整链路，优先直接调用 `./scripts/sync_platform.py`
- 脚本输入输出约定见 `./scripts/README.md`

## 输出约束

- 成功时严格遵循 schema 输出。
- 默认成功交接使用 `nextAction=repo_preparer`。
- 如果 request ID、task ID 或 operation ID 会影响下游，就写入 `audit.artifacts`。

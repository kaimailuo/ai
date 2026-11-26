# 前端自动化编排器 API 契约草案

本文定义前端自动化编排器第一版最核心的 3 个 API：

- `POST /runs/start`
- `POST /runs/{runId}/resume`
- `GET /runs/{runId}`

目标：

- 让编排器能启动一次完整的前端研发 Run
- 在人工确认点恢复执行
- 随时查询父 Run 和子 Iteration 的状态

说明：

- 只覆盖前端研发链路
- 后端只作为接口依赖方存在
- 发布平台仍然是需求、迭代、分支、发布的事实源
- 该文档是第一版契约草案，字段名可按你的实现语言和框架微调

## 1. 设计原则

- 一个 `Run` 对应一次需求处理流程
- 一个 `Iteration` 对应一个前端应用或端的执行单元
- `Run` 保存全局上下文，`Iteration` 保存本地执行上下文
- 所有 API 都返回结构化状态，避免靠自然语言判断流程
- 所有人工确认动作都通过 `resume` 统一恢复

## 2. 通用约定

### 2.1 Content-Type

```http
Content-Type: application/json
```

### 2.2 通用响应壳

所有接口建议统一返回：

```json
{
  "success": true,
  "requestId": "req_20260321_0001",
  "data": {},
  "error": null
}
```

失败示例：

```json
{
  "success": false,
  "requestId": "req_20260321_0002",
  "data": null,
  "error": {
    "code": "INVALID_ACTION",
    "message": "action is not allowed in current status",
    "details": {
      "currentStatus": "quality_checking",
      "action": "push_and_create_pr"
    }
  }
}
```

### 2.3 RunStatus 枚举

```json
[
  "drafted",
  "parsed",
  "planned",
  "waiting_plan_confirmation",
  "platform_created",
  "repo_preparing",
  "repo_ready",
  "contract_checking",
  "waiting_api_confirmation",
  "implementing",
  "implementation_done",
  "quality_checking",
  "quality_failed",
  "quality_passed",
  "pr_preparing",
  "waiting_push_confirmation",
  "pr_created",
  "waiting_release_confirmation",
  "dev_released",
  "qa_released",
  "completed",
  "failed"
]
```

### 2.4 RiskLevel 枚举

```json
["low", "medium", "high"]
```

### 2.5 SourceType 枚举

```json
["yuque", "feishu", "raw"]
```

### 2.6 ResumeAction 枚举

第一版建议只支持这些：

```json
[
  "confirm_plan",
  "revise_plan",
  "use_mock",
  "use_fallback",
  "wait_backend",
  "push_and_create_pr",
  "back_to_implement",
  "release_dev",
  "release_qa",
  "skip_release"
]
```

### 2.7 父 Run 与子 Iteration 的状态补充

当前文档示例里为了便于阅读，很多地方复用了同一套状态词；但如果要真正实现，建议在接口层明确拆开：

- `runStatus`
  - 更适合聚合态，例如：`drafted`、`waiting_plan_confirmation`、`running`、`waiting_confirmation`、`partially_failed`、`completed`、`failed`

- `iterationStatus`
  - 更适合执行态，例如：`repo_preparing`、`contract_checking`、`quality_checking`、`waiting_push_confirmation`、`waiting_release_confirmation`

这样做的原因：

- 一个 Run 下可能有多个 Iteration 并行，父级很难直接复用某个子级执行状态
- 前端页面或 CLI 展示时，父级更关心聚合结果，子级更关心执行细节

### 2.8 异步操作模型

真实平台接入时，下面这些动作不要默认视为同步完成：

- 创建 Requirement
- 创建 Iteration
- 创建 MR
- 触发 dev/qa 发布
- 等待发布结果回填

因此接口层建议统一补一个可选的 `operation` 对象：

```json
{
  "operation": {
    "operationId": "op_20260321_001",
    "targetSystem": "picasso",
    "type": "create_iteration",
    "asyncState": "pending",
    "idempotencyKey": "run_20260321_001:confirm_plan:web-h5"
  }
}
```

推荐的 `asyncState`：

```json
["pending", "running", "succeeded", "failed", "timeout"]
```

## 3. 数据模型

### 3.1 Run

```json
{
  "runId": "run_20260321_001",
  "status": "waiting_plan_confirmation",
  "riskLevel": "medium",
  "sourceType": "yuque",
  "docUrl": "https://yuque.example.com/rd/active-campaign-redesign",
  "triggeredBy": "kai.mailuo",
  "requirementId": null,
  "requirementDraft": {
    "title": "活动会场改版",
    "summary": "活动会场视觉重构，增加状态展示区与活动进度信息",
    "owner": "product.a"
  },
  "iterationPlans": [
    {
      "appKey": "web-h5",
      "tasks": [
        "活动会场页面改版",
        "接口字段兼容处理"
      ],
      "suggestedBaseBranch": "master"
    }
  ],
  "iterations": [],
  "humanConfirmationRequired": true,
  "pendingAction": "confirm_plan",
  "audit": {
    "lastSkill": "iteration-planner",
    "lastSummary": "已生成 2 个前端迭代方案"
  },
  "errors": [],
  "createdAt": "2026-03-21T10:00:00+08:00",
  "updatedAt": "2026-03-21T10:03:00+08:00"
}
```

### 3.2 Iteration

```json
{
  "iterationId": 88001,
  "appKey": "web-h5",
  "repo": "git@gitlab.example.com:fe/web-h5.git",
  "branch": "p-web-h5-2026-03-21",
  "workspace": "/Users/kaimailuo/projects/workspace/runs/run_20260321_001/web-h5",
  "status": "waiting_push_confirmation",
  "riskLevel": "medium",
  "contractStatus": "partial",
  "changedFiles": [
    "src/pages/activity/index.tsx",
    "src/api/activity.ts"
  ],
  "checks": {
    "lint": "passed",
    "typecheck": "passed",
    "test": "passed",
    "build": "passed"
  },
  "retryCount": 1,
  "prUrl": null,
  "pipelineId": null,
  "humanConfirmationRequired": true,
  "pendingAction": "push_and_create_pr",
  "errors": [],
  "updatedAt": "2026-03-21T10:30:00+08:00"
}
```

### 3.3 Picasso 真实平台适配待冻结项

如果后续把 `platform-sync` 接到真实 Picasso，这几个点建议在实现前先冻结：

- Requirement 创建的最小必填字段
- Iteration 创建后，branch 是同步返回还是异步生成
- 是否存在平台侧任务号或 requestId
- 触发发布时的唯一 pipeline 标识从哪里拿
- 发布结果回填的来源：回调、轮询，还是两者并存

建议在适配层统一处理这几个幂等键：

- Requirement：`sourceTicket` 或 `docUrl + title hash`
- Iteration：`runId + appKey`
- 发布：`iterationId + environment`

不要把这些规则散在 orchestrator 或单个 skill 里。

### 3.4 运行环境字段建议

仅靠 `repo` 和 `branch` 不够，真实实现时还建议为 Iteration 或运行上下文补这些字段：

- `nodeVersion`
- `packageManager`
- `needsCodegen`
- `credentialProfile`
- `envProfile`
- `workspaceStrategy`

原因是多仓自动化里最容易脆的，往往不是流程设计，而是运行环境不一致。

## 4. POST /runs/start

### 4.1 作用

启动一条新的前端自动化 Run。

它负责：

- 接收需求文档入口
- 初始化 Run
- 触发第一段编排流程

### 4.2 请求体

```json
{
  "sourceType": "yuque",
  "docUrl": "https://yuque.example.com/rd/active-campaign-redesign",
  "rawText": null,
  "triggeredBy": "kai.mailuo",
  "options": {
    "autoCreatePlatformObjects": false,
    "autoPush": false,
    "autoReleaseDev": false,
    "autoReleaseQa": false,
    "strictMode": true
  },
  "metadata": {
    "bizLine": "marketing",
    "sourceTicket": "RD-1024"
  }
}
```

### 4.3 字段说明

- `sourceType`: 文档来源类型
- `docUrl`: 文档地址，`sourceType != raw` 时必填
- `rawText`: 当没有文档链接时，可直接传原文
- `triggeredBy`: 触发人标识
- `options.autoCreatePlatformObjects`: 是否自动创建需求和迭代，第一版建议 `false`
- `options.autoPush`: 是否自动推送远端，第一版建议 `false`
- `options.autoReleaseDev`: 是否自动触发 dev，第一版建议 `false`
- `options.autoReleaseQa`: 是否自动触发 qa，第一版建议 `false`
- `options.strictMode`: 严格模式下，任一迭代失败可直接让父 Run 失败
- `metadata`: 扩展字段，方便接外部系统

### 4.4 参数校验建议

- `sourceType=yuque|feishu` 时，`docUrl` 必填
- `sourceType=raw` 时，`rawText` 必填
- `triggeredBy` 必填
- `docUrl` 和 `rawText` 至少有一个

### 4.5 成功响应示例

```json
{
  "success": true,
  "requestId": "req_20260321_1001",
  "data": {
    "runId": "run_20260321_001",
    "status": "waiting_plan_confirmation",
    "humanConfirmationRequired": true,
    "pendingAction": "confirm_plan",
    "summary": "已完成需求解析与前端迭代拆分，等待确认",
    "requirementDraft": {
      "title": "活动会场改版",
      "summary": "活动会场视觉重构，增加状态展示区与活动进度信息",
      "owner": "product.a"
    },
    "iterationPlans": [
      {
        "appKey": "web-h5",
        "tasks": [
          "活动会场页面改版",
          "活动状态卡片接入",
          "接口字段兼容处理"
        ]
      },
      {
        "appKey": "admin-console",
        "tasks": [
          "活动配置表单调整",
          "状态字段展示补充"
        ]
      }
    ]
  },
  "error": null
}
```

### 4.6 常见失败码

- `INVALID_INPUT`
- `DOC_FETCH_FAILED`
- `DOC_PARSE_FAILED`
- `ITERATION_PLAN_FAILED`

### 4.7 异步受理补充

如果 `startRun` 内部触发了真实平台动作，而该动作不是同步完成，可以返回：

```json
{
  "success": true,
  "requestId": "req_20260321_1001",
  "data": {
    "runId": "run_20260321_001",
    "status": "running",
    "summary": "流程已启动，外部平台动作正在执行",
    "operation": {
      "operationId": "op_20260321_001",
      "targetSystem": "picasso",
      "type": "create_requirement",
      "asyncState": "pending",
      "idempotencyKey": "run_20260321_001:start"
    }
  },
  "error": null
}
```

## 5. POST /runs/{runId}/resume

### 5.1 作用

在人工确认点恢复 Run 或某个 Iteration 的执行。

适用场景：

- 确认迭代拆分
- 接口不完整时选择继续策略
- 确认推送并创建 PR
- 确认触发 dev/qa 发布

### 5.2 路径参数

- `runId`: 目标 Run ID

### 5.3 请求体

```json
{
  "iterationId": 88001,
  "action": "push_and_create_pr",
  "payload": {},
  "operator": "kai.mailuo"
}
```

### 5.4 字段说明

- `iterationId`: 可选。为空时表示恢复父 Run；有值时表示恢复子 Iteration
- `action`: 当前人工确认动作
- `payload`: 动作附加数据，例如修订后的迭代计划
- `operator`: 本次恢复动作执行人

### 5.5 动作与状态约束

#### 父 Run 级动作

- `confirm_plan`
  - 允许状态：`waiting_plan_confirmation`
- `revise_plan`
  - 允许状态：`waiting_plan_confirmation`
  - 需要 `payload.iterationPlans`

#### Iteration 级动作

- `use_mock`
  - 允许状态：`waiting_api_confirmation`
- `use_fallback`
  - 允许状态：`waiting_api_confirmation`
- `wait_backend`
  - 允许状态：`waiting_api_confirmation`
- `push_and_create_pr`
  - 允许状态：`waiting_push_confirmation`
- `back_to_implement`
  - 允许状态：`waiting_push_confirmation`
- `release_dev`
  - 允许状态：`waiting_release_confirmation`
- `release_qa`
  - 允许状态：`waiting_release_confirmation`
- `skip_release`
  - 允许状态：`waiting_release_confirmation`

### 5.6 请求示例 1：确认迭代拆分

```json
{
  "action": "confirm_plan",
  "payload": {},
  "operator": "kai.mailuo"
}
```

响应示例：

```json
{
  "success": true,
  "requestId": "req_20260321_1002",
  "data": {
    "runId": "run_20260321_001",
    "status": "repo_preparing",
    "summary": "已创建平台需求和迭代，开始准备仓库",
    "requirementId": 50123,
    "iterations": [
      {
        "iterationId": 88001,
        "appKey": "web-h5",
        "branch": "p-web-h5-2026-03-21",
        "status": "repo_preparing"
      },
      {
        "iterationId": 88002,
        "appKey": "admin-console",
        "branch": "p-admin-console-2026-03-21",
        "status": "repo_preparing"
      }
    ]
  },
  "error": null
}
```

### 5.7 请求示例 2：接口不完整时使用 mock

```json
{
  "iterationId": 88001,
  "action": "use_mock",
  "payload": {},
  "operator": "kai.mailuo"
}
```

响应示例：

```json
{
  "success": true,
  "requestId": "req_20260321_1003",
  "data": {
    "runId": "run_20260321_001",
    "iterationId": 88001,
    "status": "implementing",
    "summary": "已确认使用 mock 继续开发"
  },
  "error": null
}
```

### 5.8 请求示例 3：推送并创建 PR

```json
{
  "iterationId": 88001,
  "action": "push_and_create_pr",
  "payload": {},
  "operator": "kai.mailuo"
}
```

响应示例：

```json
{
  "success": true,
  "requestId": "req_20260321_1004",
  "data": {
    "runId": "run_20260321_001",
    "iterationId": 88001,
    "status": "pr_created",
    "prUrl": "https://gitlab.example.com/fe/web-h5/-/merge_requests/9527",
    "summary": "已推送远端并创建 PR"
  },
  "error": null
}
```

### 5.9 请求示例 4：触发 dev 发布

```json
{
  "iterationId": 88001,
  "action": "release_dev",
  "payload": {},
  "operator": "kai.mailuo"
}
```

响应示例：

```json
{
  "success": true,
  "requestId": "req_20260321_1005",
  "data": {
    "runId": "run_20260321_001",
    "iterationId": 88001,
    "status": "dev_released",
    "pipelineId": 300901,
    "environment": "dev",
    "summary": "已触发 dev 发布"
  },
  "error": null
}
```

### 5.10 常见失败码

- `RUN_NOT_FOUND`
- `ITERATION_NOT_FOUND`
- `INVALID_ACTION`
- `INVALID_STATUS_TRANSITION`
- `PLATFORM_SYNC_FAILED`
- `PUSH_FAILED`
- `RELEASE_FAILED`

### 5.11 幂等与重复点击补充

`resume` 是最容易被重复点击的接口之一，因此实现时建议：

- 对每个 `resume` 动作生成或传入 `idempotencyKey`
- 同一个 `iterationId + action` 的重复请求，优先返回已知结果，不重复触发外部动作
- 对 `push_and_create_pr`、`release_dev`、`release_qa` 尤其要做幂等保护

## 6. GET /runs/{runId}

### 6.1 作用

获取当前 Run 的完整状态，包括：

- 父 Run 当前状态
- 需求草案与平台对象
- 所有 Iteration 的进度
- 当前是否等待人工确认
- 最近错误和审计摘要

### 6.2 路径参数

- `runId`: 目标 Run ID

### 6.3 查询参数建议

- `includeIterations=true|false`，默认 `true`
- `includeAudit=true|false`，默认 `true`

### 6.4 成功响应示例

```json
{
  "success": true,
  "requestId": "req_20260321_1006",
  "data": {
    "runId": "run_20260321_001",
    "status": "waiting_release_confirmation",
    "riskLevel": "medium",
    "sourceType": "yuque",
    "docUrl": "https://yuque.example.com/rd/active-campaign-redesign",
    "triggeredBy": "kai.mailuo",
    "requirementId": 50123,
    "humanConfirmationRequired": true,
    "pendingAction": "release_dev",
    "requirementDraft": {
      "title": "活动会场改版",
      "summary": "活动会场视觉重构，增加状态展示区与活动进度信息",
      "owner": "product.a"
    },
    "iterationPlans": [
      {
        "appKey": "web-h5",
        "tasks": [
          "活动会场页面改版",
          "活动状态卡片接入",
          "接口字段兼容处理"
        ]
      },
      {
        "appKey": "admin-console",
        "tasks": [
          "活动配置表单调整",
          "状态字段展示补充"
        ]
      }
    ],
    "iterations": [
      {
        "iterationId": 88001,
        "appKey": "web-h5",
        "repo": "git@gitlab.example.com:fe/web-h5.git",
        "branch": "p-web-h5-2026-03-21",
        "workspace": "/Users/kaimailuo/projects/workspace/runs/run_20260321_001/web-h5",
        "status": "waiting_release_confirmation",
        "riskLevel": "medium",
        "contractStatus": "partial",
        "changedFiles": [
          "src/pages/activity/index.tsx",
          "src/components/StatusCard/index.tsx",
          "src/api/activity.ts"
        ],
        "checks": {
          "lint": "passed",
          "typecheck": "passed",
          "test": "passed",
          "build": "passed"
        },
        "retryCount": 1,
        "prUrl": "https://gitlab.example.com/fe/web-h5/-/merge_requests/9527",
        "pipelineId": null,
        "humanConfirmationRequired": true,
        "pendingAction": "release_dev",
        "errors": [],
        "updatedAt": "2026-03-21T10:50:00+08:00"
      },
      {
        "iterationId": 88002,
        "appKey": "admin-console",
        "repo": "git@gitlab.example.com:fe/admin-console.git",
        "branch": "p-admin-console-2026-03-21",
        "workspace": "/Users/kaimailuo/projects/workspace/runs/run_20260321_001/admin-console",
        "status": "completed",
        "riskLevel": "low",
        "contractStatus": "ready",
        "changedFiles": [
          "src/pages/activity-config/index.tsx"
        ],
        "checks": {
          "lint": "passed",
          "typecheck": "passed",
          "test": "passed",
          "build": "passed"
        },
        "retryCount": 0,
        "prUrl": "https://gitlab.example.com/fe/admin-console/-/merge_requests/9528",
        "pipelineId": 300902,
        "humanConfirmationRequired": false,
        "pendingAction": null,
        "errors": [],
        "updatedAt": "2026-03-21T10:48:00+08:00"
      }
    ],
    "audit": {
      "lastSkill": "pr-release-assistant",
      "lastSummary": "web-h5 已创建 PR，等待发布确认"
    },
    "errors": [],
    "createdAt": "2026-03-21T10:00:00+08:00",
    "updatedAt": "2026-03-21T10:50:00+08:00"
  },
  "error": null
}
```

### 6.5 失败示例

```json
{
  "success": false,
  "requestId": "req_20260321_1007",
  "data": null,
  "error": {
    "code": "RUN_NOT_FOUND",
    "message": "run does not exist",
    "details": {
      "runId": "run_20260321_999"
    }
  }
}
```

## 7. 状态与动作的关系

建议在服务端用一张静态映射表校验：

```json
{
  "waiting_plan_confirmation": ["confirm_plan", "revise_plan"],
  "waiting_api_confirmation": ["use_mock", "use_fallback", "wait_backend"],
  "waiting_push_confirmation": ["push_and_create_pr", "back_to_implement"],
  "waiting_release_confirmation": ["release_dev", "release_qa", "skip_release"]
}
```

这样可以避免非法恢复动作。

## 8. 第一版实现建议

- `POST /runs/start` 可以同步返回当前阶段结果，不必强制异步
- `POST /runs/{runId}/resume` 建议串行处理单次恢复动作，避免并发恢复同一状态
- `GET /runs/{runId}` 建议直接返回完整 Run 快照，不要让前端自己拼装
- 第一版先不拆 `GET /runs/{runId}/iterations/{iterationId}`，等查询需求变复杂再细分

## 9. 推荐的错误码清单

- `INVALID_INPUT`
- `RUN_NOT_FOUND`
- `ITERATION_NOT_FOUND`
- `INVALID_ACTION`
- `INVALID_STATUS_TRANSITION`
- `DOC_FETCH_FAILED`
- `DOC_PARSE_FAILED`
- `ITERATION_PLAN_FAILED`
- `PLATFORM_SYNC_FAILED`
- `REPO_PREPARE_FAILED`
- `CONTRACT_CHECK_FAILED`
- `IMPLEMENTATION_FAILED`
- `QUALITY_GATE_FAILED`
- `PUSH_FAILED`
- `PR_CREATE_FAILED`
- `RELEASE_FAILED`
- `INTERNAL_ERROR`

## 10. 下一步最值得补的内容

有了这 3 个 API 后，下一步建议优先补两件事：

- 每个 skill 的独立输入输出 JSON Schema
- Run 和 Iteration 的持久化表结构

这样就能从“文档级设计”进入“可编码实现”。

# 前端自动化编排器：一次完整 Run 示例

本文给出一条完整的前端研发自动化示例链路，目标是把你的真实流程抽象成可执行的 Run：

- 读取需求文档
- 解析前端范围
- 拆分迭代
- 在平台创建需求/迭代/分支
- 准备本地仓库
- AI 开发
- 自检
- 推送 PR
- 触发 dev/qa 发布

说明：

- 只覆盖前端研发链路
- 后端只作为接口依赖方存在
- 平台仍然是 `Requirement / Iteration / Branch / Pipeline` 的事实源
- 所有示例字段都可按你们平台实际字段名调整

## 1. 场景设定

假设收到一条语雀需求：

- 标题：活动会场改版
- 文档地址：`https://yuque.example.com/rd/active-campaign-redesign`
- 涉及端：`H5`、`管理后台`
- 前端仓库：`web-h5`、`admin-console`
- 后端提供接口，不参与本次代码修改

## 2. startRun 输入示例

```json
{
  "sourceType": "yuque",
  "docUrl": "https://yuque.example.com/rd/active-campaign-redesign",
  "triggeredBy": "kai.mailuo",
  "options": {
    "autoCreatePlatformObjects": false,
    "autoPush": false,
    "autoReleaseDev": false,
    "autoReleaseQa": false
  }
}
```

建议：

- 第一版默认都设成 `false`
- 先把“解析、拆分、准备、开发、自检”跑通
- 推送和发布继续保留人工确认

## 3. Run 初始化结果

编排器创建父级 Run：

```json
{
  "runId": "run_20260321_001",
  "status": "drafted",
  "docUrl": "https://yuque.example.com/rd/active-campaign-redesign",
  "triggeredBy": "kai.mailuo",
  "createdAt": "2026-03-21T10:00:00+08:00"
}
```

## 4. requirement-intake 执行结果

状态流转：`drafted -> parsed`

Skill 输入：

```json
{
  "docUrl": "https://yuque.example.com/rd/active-campaign-redesign",
  "sourceType": "yuque"
}
```

Skill 输出：

```json
{
  "status": "success",
  "riskLevel": "medium",
  "humanConfirmationRequired": false,
  "nextAction": "iteration_planner",
  "data": {
    "requirementDraft": {
      "title": "活动会场改版",
      "docUrl": "https://yuque.example.com/rd/active-campaign-redesign",
      "summary": "活动会场视觉重构，增加状态展示区与活动进度信息",
      "owner": "product.a"
    },
    "frontendApps": [
      "web-h5",
      "admin-console"
    ],
    "apiDependencies": [
      "GET /activity/detail",
      "GET /activity/user-status"
    ],
    "risks": [
      "用户状态接口字段是否已补齐需要确认"
    ]
  },
  "audit": {
    "summary": "已从语雀文档提取 2 个前端应用和 2 个接口依赖",
    "artifacts": []
  },
  "errors": []
}
```

## 5. iteration-planner 执行结果

状态流转：`parsed -> planned -> waiting_plan_confirmation`

Skill 输出：

```json
{
  "status": "success",
  "riskLevel": "medium",
  "humanConfirmationRequired": true,
  "nextAction": "platform_sync",
  "data": {
    "iterationPlans": [
      {
        "appKey": "web-h5",
        "tasks": [
          "活动会场页面改版",
          "活动状态卡片接入",
          "接口字段兼容处理"
        ],
        "suggestedBaseBranch": "master"
      },
      {
        "appKey": "admin-console",
        "tasks": [
          "活动配置表单调整",
          "状态字段展示补充"
        ],
        "suggestedBaseBranch": "master"
      }
    ]
  },
  "audit": {
    "summary": "已将需求拆分为 2 个前端迭代",
    "artifacts": []
  },
  "errors": []
}
```

此时总控暂停，向用户展示：

```text
已拆分出 2 个前端迭代：
1. web-h5
2. admin-console

是否确认按此创建需求与迭代？
```

## 6. 人工确认后 resumeRun

输入：

```json
{
  "runId": "run_20260321_001",
  "action": "confirm_plan"
}
```

状态流转：`waiting_plan_confirmation -> platform_created`

## 7. platform-sync 执行结果

平台完成：

- 创建 Requirement
- 为每个前端应用创建 Iteration
- 由平台生成 branch

上面这段是理想 happy path。真实实现里更建议补一层外部异步操作建模：

- 先记录平台动作已受理
- 保存 `operationId` 和 `idempotencyKey`
- 等待平台轮询或回调确认 branch 真正可用
- 确认完成后再进入 `repo_preparing`

Skill 输出：

```json
{
  "status": "success",
  "riskLevel": "low",
  "humanConfirmationRequired": false,
  "nextAction": "repo_preparer",
  "data": {
    "requirementId": 50123,
    "iterations": [
      {
        "iterationId": 88001,
        "appKey": "web-h5",
        "repo": "git@gitlab.example.com:fe/web-h5.git",
        "branch": "p-web-h5-2026-03-21"
      },
      {
        "iterationId": 88002,
        "appKey": "admin-console",
        "repo": "git@gitlab.example.com:fe/admin-console.git",
        "branch": "p-admin-console-2026-03-21"
      }
    ]
  },
  "audit": {
    "summary": "平台已创建 1 个需求和 2 个前端迭代",
    "artifacts": [
      "requirement:50123",
      "iteration:88001",
      "iteration:88002"
    ]
  },
  "errors": []
}
```

从这里开始，每个 Iteration 单独执行，可并行。

## 8. Iteration A：web-h5 子流程示例

### 8.1 repo-preparer

状态流转：`repo_preparing -> repo_ready`

输入：

```json
{
  "repo": "git@gitlab.example.com:fe/web-h5.git",
  "branch": "p-web-h5-2026-03-21",
  "baseBranch": "master"
}
```

输出：

```json
{
  "status": "success",
  "riskLevel": "low",
  "humanConfirmationRequired": false,
  "nextAction": "api_contract_checker",
  "data": {
    "workspace": "/Users/kaimailuo/projects/workspace/runs/run_20260321_001/web-h5",
    "packageManager": "yarn",
    "nodeVersion": "16",
    "needsCodegen": true,
    "prepareChecks": {
      "cleanWorktree": true,
      "branchReady": true,
      "depsReady": true
    }
  },
  "errors": []
}
```

### 8.2 api-contract-checker

状态流转：`contract_checking -> waiting_api_confirmation`

输出：

```json
{
  "status": "needs_confirmation",
  "riskLevel": "medium",
  "humanConfirmationRequired": true,
  "nextAction": "frontend_implementer",
  "data": {
    "contractStatus": "partial",
    "confirmedApis": [
      "GET /activity/detail"
    ],
    "missingApis": [
      "GET /activity/user-status"
    ],
    "fallbackPlan": "先用 mock 和空态兼容逻辑继续开发"
  },
  "audit": {
    "summary": "发现 1 个接口依赖未完全确认",
    "artifacts": []
  },
  "errors": []
}
```

此时编排器暂停并提示：

```text
web-h5 存在 1 个接口未确认。
建议先使用 mock + 空态兼容继续开发。
是否继续？
```

### 8.3 人工恢复：使用 mock 继续

输入：

```json
{
  "runId": "run_20260321_001",
  "iterationId": 88001,
  "action": "use_mock"
}
```

状态流转：`waiting_api_confirmation -> implementing`

### 8.4 frontend-implementer

输出：

```json
{
  "status": "success",
  "riskLevel": "medium",
  "humanConfirmationRequired": false,
  "nextAction": "quality_gate",
  "data": {
    "changedFiles": [
      "src/pages/activity/index.tsx",
      "src/components/StatusCard/index.tsx",
      "src/api/activity.ts"
    ],
    "implementationNotes": [
      "用户状态字段缺失时展示默认空态",
      "保留 mock 开关用于联调前验证"
    ]
  },
  "errors": []
}
```

状态流转：`implementing -> implementation_done`

### 8.5 quality-gate

状态流转：`quality_checking -> quality_passed`

这里故意放在 push 之前，因为你的真实闭环是“开发并测试通过后再 push”。

所以对前端自动化来说，`quality-gate` 应视为第一阶段 MVP 必备，而不是后补增强。

输出：

```json
{
  "status": "success",
  "riskLevel": "low",
  "humanConfirmationRequired": false,
  "nextAction": "pr_release_assistant",
  "data": {
    "checks": {
      "lint": "passed",
      "typecheck": "passed",
      "test": "passed",
      "build": "passed"
    }
  },
  "audit": {
    "summary": "web-h5 已通过全部质量门禁",
    "artifacts": []
  },
  "errors": []
}
```

### 8.6 pr-release-assistant

状态流转：`pr_preparing -> waiting_push_confirmation`

输出：

```json
{
  "status": "success",
  "riskLevel": "medium",
  "humanConfirmationRequired": true,
  "nextAction": "push_and_create_pr",
  "data": {
    "commitMessage": "feat(p-web-h5-2026-03-21): support activity campaign redesign",
    "prDraft": {
      "title": "feat: 活动会场改版",
      "summary": [
        "完成活动会场页面重构",
        "接入活动详情接口",
        "对用户状态缺失字段增加兼容逻辑"
      ]
    },
    "releaseSuggestion": "建议先发 dev"
  },
  "errors": []
}
```

此时编排器暂停：

```text
web-h5 已完成开发并通过校验，是否推送远端并创建 PR？
```

### 8.7 人工恢复：推送并建 PR

输入：

```json
{
  "runId": "run_20260321_001",
  "iterationId": 88001,
  "action": "push_and_create_pr"
}
```

执行后得到：

```json
{
  "iterationId": 88001,
  "status": "pr_created",
  "prUrl": "https://gitlab.example.com/fe/web-h5/-/merge_requests/9527"
}
```

### 8.8 人工恢复：触发 dev 发布

输入：

```json
{
  "runId": "run_20260321_001",
  "iterationId": 88001,
  "action": "release_dev"
}
```

执行后得到：

```json
{
  "iterationId": 88001,
  "status": "dev_released",
  "pipelineId": 300901,
  "environment": "dev"
}
```

真实实现里，这一步不应默认视为同步完成，更稳的做法是：

- 先记录 `release_dev` 已受理
- 保存 `operationId/pipelineId`
- 等待平台回调或轮询 CI 状态
- 状态确认后再把 Iteration 标记为 `dev_released`

若继续发 qa，再调用：

```json
{
  "runId": "run_20260321_001",
  "iterationId": 88001,
  "action": "release_qa"
}
```

成功后该迭代进入：`completed`

## 9. Iteration B：admin-console 子流程

与 `web-h5` 相同，只是：

- 使用不同 repo
- 使用不同 branch
- 有自己独立的 `iterationId`
- 可以并行执行

例如：

```json
{
  "iterationId": 88002,
  "appKey": "admin-console",
  "repo": "git@gitlab.example.com:fe/admin-console.git",
  "branch": "p-admin-console-2026-03-21",
  "status": "completed",
  "prUrl": "https://gitlab.example.com/fe/admin-console/-/merge_requests/9528",
  "pipelineId": 300902
}
```

## 10. getRunStatus 输出示例

当两个前端迭代都完成后，父 Run 返回：

```json
{
  "runId": "run_20260321_001",
  "status": "completed",
  "requirementId": 50123,
  "docUrl": "https://yuque.example.com/rd/active-campaign-redesign",
  "iterations": [
    {
      "iterationId": 88001,
      "appKey": "web-h5",
      "status": "completed",
      "branch": "p-web-h5-2026-03-21",
      "prUrl": "https://gitlab.example.com/fe/web-h5/-/merge_requests/9527",
      "pipelineId": 300901
    },
    {
      "iterationId": 88002,
      "appKey": "admin-console",
      "status": "completed",
      "branch": "p-admin-console-2026-03-21",
      "prUrl": "https://gitlab.example.com/fe/admin-console/-/merge_requests/9528",
      "pipelineId": 300902
    }
  ],
  "errors": []
}
```

## 11. 失败分支示例

如果 `quality-gate` 连续 3 次失败仍无法自动修复：

```json
{
  "iterationId": 88001,
  "status": "failed",
  "retryCount": 3,
  "errors": [
    "typecheck failed: src/pages/activity/index.tsx:42 property 'statusText' does not exist",
    "build failed: missing export from src/api/activity.ts"
  ]
}
```

父 Run 可以有两种策略：

- 严格模式：任一迭代失败，整个 Run 标记 `failed`
- 宽松模式：失败迭代单独标记，其他迭代继续推进

第一版建议使用严格模式，方便控制风险。

## 12. 这份示例想表达的核心原则

- `Requirement` 是父级业务目标
- `Iteration` 是真正的执行单元
- 一个前端应用对应一个迭代实例
- Skill 只产出结构化结果，不直接跨边界接管整个流程
- 编排器只根据状态机推进，不自由发挥
- 推送、发布、接口不确定三类节点保留人工确认

## 13. 第一版落地建议

如果你准备先做 MVP，建议先实现下面 4 个接口：

- `POST /runs/start`
- `POST /runs/{runId}/resume`
- `GET /runs/{runId}`
- `GET /runs/{runId}/iterations`

再配套 6 个最小 Skill：

- `requirement-intake`
- `iteration-planner`
- `platform-sync`
- `repo-preparer`
- `frontend-implementer`
- `quality-gate`

然后把：

- `api-contract-checker`
- `pr-release-assistant`

作为第二阶段补齐。

如果按更贴近真实流程的优先级来排：

- `quality-gate` 必须进入第一阶段
- `api-contract-checker` 可以先用规则或 mock 兜底
- `pr-release-assistant` 第一阶段只做到 draft 也可以

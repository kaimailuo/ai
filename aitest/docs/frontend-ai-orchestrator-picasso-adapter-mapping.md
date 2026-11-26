# Picasso Adapter 接口映射草案

这份文档把 `platform-sync` 背后的 Picasso 适配细节单独拆开，目标是把“抽象能力”落成“真实接口映射”。

适用范围：

- Requirement 创建
- Iteration 创建
- branch 就绪判断
- dev/qa 发布触发
- 发布状态查询与回填

它和 `profiles/picasso-adapter-profile.json` 的关系是：

- 这份文档解释设计意图和接入规则
- `profiles/picasso-adapter-profile.json` 提供可执行的静态模板

## 1. Adapter 目标

`Picasso Adapter` 不应只是一个 HTTP client，而应承担 5 个职责：

- 字段映射
- 幂等控制
- 异步任务跟踪
- 错误归一化
- 平台对象到编排器对象的转换

也就是说，orchestrator 不应该直接知道 Picasso 原始字段名。

## 2. 推荐的 Adapter 接口

建议在代码层统一暴露这些方法：

```ts
interface PicassoAdapter {
  createRequirement(input: CreateRequirementInput): Promise<CreateRequirementResult>
  createIteration(input: CreateIterationInput): Promise<CreateIterationResult>
  waitIterationBranchReady(input: WaitBranchReadyInput): Promise<BranchReadyResult>
  triggerRelease(input: TriggerReleaseInput): Promise<TriggerReleaseResult>
  getReleaseStatus(input: GetReleaseStatusInput): Promise<GetReleaseStatusResult>
}
```

## 3. Requirement 创建映射

### 3.1 编排器输入模型

```json
{
  "title": "活动会场改版",
  "docUrl": "https://yuque.example.com/rd/active-campaign-redesign",
  "owner": "product.a",
  "apps": ["web-h5", "admin-console"],
  "priority": "P1",
  "qaTime": "2026-03-25 18:00:00",
  "onlineTime": "2026-03-28 20:00:00",
  "sourceTicket": "RD-1024"
}
```

### 3.2 Picasso 请求映射

建议映射到：

```http
POST /api/requirement/create
```

请求体草案：

```json
{
  "title": "活动会场改版",
  "doc": "https://yuque.example.com/rd/active-campaign-redesign",
  "planer": "product.a",
  "apps": ["web-h5", "admin-console"],
  "priority": "P1",
  "qaTime": "2026-03-25 18:00:00",
  "onlineTime": "2026-03-28 20:00:00"
}
```

### 3.3 Picasso 响应映射

理想同步响应：

```json
{
  "requirementId": 50123,
  "requestId": "req_picasso_001",
  "asyncOperationId": null,
  "asyncState": "succeeded"
}
```

异步受理响应：

```json
{
  "requirementId": null,
  "requestId": "req_picasso_001",
  "asyncOperationId": "task_req_50123",
  "asyncState": "pending"
}
```

### 3.4 幂等策略

优先级建议：

1. `sourceTicket`
2. `docUrl + title hash`
3. 手动生成 `idempotencyKey`

适配器行为建议：

- 幂等命中时返回现有 Requirement
- 不允许重复创建同一需求

## 4. Iteration 创建映射

### 4.1 编排器输入模型

```json
{
  "requirementId": 50123,
  "requirementName": "活动会场改版",
  "appKey": "web-h5",
  "appId": 9001,
  "applicationName": "H5",
  "title": "活动会场改版-H5",
  "runId": "run_20260321_001"
}
```

### 4.2 Picasso 请求映射

建议映射到：

```http
POST /api/home/iteration/add
```

请求体最小化草案：

```json
{
  "name": "活动会场改版-H5",
  "requirementIds": [50123],
  "appId": 9001,
  "status": 0
}
```

当前已冻结规则：

- Iteration 名称组成：`需求名-应用名`
- `应用名` 优先取应用注册表中的展示名，而不是 `appKey`
- 创建时优先使用最小化参数，不额外附带平台未要求字段

### 4.3 Picasso 响应映射

同步响应：

```json
{
  "iterationId": 88001,
  "branch": "p-web-h5-2026-03-21",
  "requestId": "req_picasso_002",
  "asyncOperationId": null,
  "asyncState": "succeeded"
}
```

异步响应：

```json
{
  "iterationId": 88001,
  "branch": null,
  "requestId": "req_picasso_002",
  "asyncOperationId": "task_iteration_88001",
  "asyncState": "pending"
}
```

### 4.4 branch 就绪判断

如果创建 Iteration 后 `branch` 不立即可用，适配器要补一个等待动作：

```ts
waitIterationBranchReady({ iterationId, asyncOperationId, timeoutMs })
```

推荐完成条件：

- 平台直接返回 `branch`
- 或通过轮询查询到 `branch`
- 或通过回调确认 branch 已创建完成

### 4.5 幂等策略

建议幂等键：

```text
runId + appKey
```

同一 Run 下，同一 app 不应重复创建多个 Iteration。

## 5. 发布触发映射

### 5.1 编排器输入模型

```json
{
  "iterationId": 88001,
  "environment": "dev",
  "templateId": 3001,
  "runId": "run_20260321_001"
}
```

### 5.2 Picasso 请求映射

建议映射到：

```http
POST /api/pipeline/create
```

请求体草案：

```json
{
  "iterationId": 88001,
  "env": "dev",
  "templateId": 3001
}
```

### 5.3 Picasso 响应映射

```json
{
  "pipelineId": 300901,
  "requestId": "req_picasso_003",
  "asyncOperationId": "task_release_300901",
  "asyncState": "pending"
}
```

### 5.4 幂等策略

建议幂等键：

```text
iterationId + environment
```

对 `dev` 和 `qa` 分开计算，不允许短时间内重复触发同一环境发布。

## 6. 发布状态查询与回填

### 6.1 轮询接口

建议轮询：

```http
GET /api/pipeline/active?iterationId=88001
```

映射结果示例：

```json
{
  "pipelineId": 300901,
  "status": "running",
  "externalRef": "gitlab-pipeline-778899"
}
```

### 6.2 回调来源

建议统一接收这几类：

- Git pipeline callback
- Mozart callback
- K8s callback

适配器职责不是直接改数据库，而是：

- 解析平台/回调原始 payload
- 转成统一领域事件
- 交给 orchestrator 更新 `Run / Iteration / Event`

### 6.3 统一回填状态

建议最终归一化为：

```json
{
  "pipelineId": 300901,
  "status": "succeeded",
  "environment": "dev",
  "finishedAt": "2026-03-21T18:30:00+08:00"
}
```

## 7. 错误码归一化

建议适配器把 Picasso 原始错误统一映射成这些：

- `PLATFORM_AUTH_FAILED`
- `PLATFORM_INVALID_INPUT`
- `PLATFORM_DUPLICATE_REQUIREMENT`
- `PLATFORM_DUPLICATE_ITERATION`
- `PLATFORM_BRANCH_NOT_READY`
- `PLATFORM_RELEASE_FAILED`
- `PLATFORM_TIMEOUT`
- `PLATFORM_UNKNOWN_ERROR`

这样 orchestrator 和 skill 不用关心原始平台报错细节。

## 8. Adapter 输出统一模型

不管创建 Requirement、创建 Iteration 还是触发发布，建议都尽量返回统一壳：

```json
{
  "success": true,
  "requestId": "req_picasso_001",
  "operation": {
    "operationId": "task_release_300901",
    "targetSystem": "picasso",
    "type": "release_dev",
    "asyncState": "pending",
    "idempotencyKey": "88001:dev"
  },
  "data": {}
}
```

这样 orchestrator 可以统一处理：

- 是否继续下一步
- 是否等待回调/轮询
- 是否进入超时或人工确认

## 9. 实现顺序建议

如果后面真的开始写 Picasso Adapter，我建议顺序是：

1. `createRequirement`
2. `createIteration`
3. `waitIterationBranchReady`
4. `triggerRelease`
5. `getReleaseStatus`
6. `callback payload normalize`

因为前 3 步决定“能不能稳定拿到可开发分支”，这是前端自动化最关键的起点。

## 10. 与现有文件的关系

这份文档应和下面这些文件一起看：

- `profiles/picasso-adapter-profile.json`
- `docs/frontend-ai-orchestrator-platform-runtime-profile.md`
- `docs/frontend-ai-orchestrator-api-contracts.md`
- `docs/frontend-ai-orchestrator-minimal-schema.md`

## 11. 一句话结论

`platform-sync` 能不能真正落地，关键不在 skill 名字，而在是否有一层明确的 Picasso Adapter，把：

- 字段映射
- 幂等
- 异步
- 回填
- 错误归一化

这 5 件事统一收住。

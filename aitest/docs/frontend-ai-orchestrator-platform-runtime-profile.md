# 前端自动化编排器平台适配与运行环境补充

这份文档专门补前面设计里最容易被低估、但一落地就最容易脆的两块：

- Picasso 真实平台适配
- 多仓前端自动化运行环境

目标不是重新设计架构，而是把“理想流程”往“现实可执行”收一层。

## 1. Picasso 平台适配的真实边界

`platform-sync` 不是一个抽象动作，而是至少要覆盖下面 5 类真实能力：

- 创建 Requirement
- 创建 Iteration
- 获取或等待 branch 可用
- 触发发布
- 回填发布状态

如果这些能力直接散落在 orchestrator 或多个 skill 里，后面会很难维护。

所以建议实现时补一个明确的 `Picasso Adapter`，统一承担：

- 接口字段适配
- 幂等键生成
- 异步受理与轮询/回调
- 错误码归一化
- 平台 requestId / taskId / pipelineId 的映射

## 2. Picasso 适配必须先冻结的字段

### 2.1 Requirement 创建

至少要确认：

- 标题字段名
- 文档地址字段名
- 负责人字段名
- 应用列表字段格式
- 优先级/提测/上线时间是否必填

建议本地统一结构：

```json
{
  "title": "活动会场改版",
  "docUrl": "https://yuque.example.com/rd/active-campaign-redesign",
  "owner": "product.a",
  "apps": ["web-h5", "admin-console"]
}
```

### 2.2 Iteration 创建

至少要确认：

- 一个请求是否只能创建一个 iteration
- 创建时是否需要 appId 而不是 appKey
- branch 是同步返回还是异步生成
- 平台是否允许重复创建同一 app 的 iteration

### 2.3 发布触发

至少要确认：

- 发布 API 需要 `iterationId` 还是 `pipelineTemplateId`
- 环境值是 `dev/qa` 还是平台内部枚举
- 触发后返回的是 `pipelineId` 还是 `taskId`
- 后续状态要靠轮询还是 webhook

## 3. Picasso 幂等策略建议

如果不提前定义幂等，自动化最容易产生脏数据。

推荐这样定：

- Requirement 创建幂等键
  - `sourceTicket`
  - 没有工单号时可用 `docUrl + title hash`

- Iteration 创建幂等键
  - `runId + appKey`

- 发布触发幂等键
  - `iterationId + environment`

- resume 动作幂等键
  - `runId + iterationId + action`

幂等命中时，优先返回已有对象，不要重复创建。

## 4. Picasso 异步模型建议

很多平台动作在现实里更接近：

- 请求已受理
- 后台处理中
- 最终完成或失败

因此建议统一抽象为：

```json
{
  "operationId": "op_picasso_20260321_001",
  "targetSystem": "picasso",
  "type": "create_iteration",
  "asyncState": "pending",
  "idempotencyKey": "run_20260321_001:web-h5:create_iteration"
}
```

推荐 `asyncState`：

- `pending`
- `running`
- `succeeded`
- `failed`
- `timeout`

编排器在这类状态下不应直接推进下一步，而应：

- 等待回调
- 或轮询
- 或超时后进入人工处理

## 5. 平台错误归一化建议

Picasso 原始错误码或报错文案很可能不统一，建议适配层统一收敛成：

- `PLATFORM_AUTH_FAILED`
- `PLATFORM_INVALID_INPUT`
- `PLATFORM_DUPLICATE_REQUIREMENT`
- `PLATFORM_DUPLICATE_ITERATION`
- `PLATFORM_BRANCH_NOT_READY`
- `PLATFORM_RELEASE_FAILED`
- `PLATFORM_TIMEOUT`

这样 orchestrator 和上层 skill 不用感知平台细节。

## 6. 运行环境的最小冻结项

如果这套流程要真的在多仓前端项目里跑起来，下面这些必须尽早冻结：

- Node 版本来源
- 包管理器识别规则
- codegen 触发规则
- workspace 策略
- 凭证来源
- 环境变量注入方式
- 成功/失败后的清理策略

## 6.1 端名称到应用的固定绑定

这类规则属于高频复用静态资产，不应只存在对话上下文里，应该固化到运行 profile。

当前已冻结的默认绑定如下：

- 平台端 / 运营端 / 校内平台 -> `hd-school-manage`
- 学校端 -> `hd-school`
- 机构端 / 社会力量端 -> `hd-mechanism`
- 区县教育局端 / 教育局端 -> `hd-educationbureau`
- 市教育局端 / 市局端 -> `city-bureau-manage`

落地位置：

- `profiles/repo-runtime-profile.json`
  - `applicationBindings`
  - `repositories`

约束：

- 地域信息如“保定”由代码内业务逻辑处理，不作为仓库选择条件。
- 仓库优先由端类型匹配，不允许在 skill 中临时猜测。
- `baseBranch` 默认取 `master`，除非仓库注册表另有覆盖。

## 6.2 Requirement 策划人解析规则

Requirement 创建时，`planer` 不应由调用方手填名字，而应先做一次稳定解析：

1. 从需求文档大标题下方读取策划人姓名。
2. 如果出现多个姓名，取第一个。
3. 依次调用 Picasso 用户查询接口查真实 `userId`。
4. 将查到的 `userId` 作为 Requirement 创建入参中的 `planer`。

当前已冻结的用户查询入口：

- `GET /api/user/list?current=1&managerUserId=102&pageSize=100&userId=`
- `GET /api/user/list?current=1&managerUserId=4&pageSize=100&userId=`

落地位置：

- `profiles/picasso-adapter-profile.json`
  - `requirement.plannerLookup`

这样后续每次走流程时，planner 解析都走同一套规则，不再靠会话记忆或人工补充。

## 7. Node 与包管理器策略

建议顺序：

1. 优先读取仓库自带声明
   - `.nvmrc`
   - `packageManager`
   - `engines.node`

2. 如果没有，再走项目注册表或运行配置

3. 最后才使用全局默认值

包管理器建议识别顺序：

- `pnpm-lock.yaml` -> `pnpm`
- `yarn.lock` -> `yarn`
- `package-lock.json` -> `npm`

不要靠 skill 自己猜。

## 8. codegen 策略

对于前端仓库，最容易漏的是这类动作：

- `genApi`
- `npm run api` / `paul` 接口生成
- OpenAPI client 生成
- GraphQL codegen
- 多端共享类型生成

建议为每个仓库显式记录：

```json
{
  "needsCodegen": true,
  "codegenCommand": "yarn genApi",
  "runWhen": ["before_implement", "before_quality_gate"]
}
```

否则自动化极容易出现：

- 本地 schema 旧了
- 代码能改，类型过不了
- CI 才第一次爆掉

对于依赖 `paul` 的项目，建议再补一条固定规则：

- 进入前端方案设计前，先运行接口生成脚本
- 默认脚本是 `npm run api`
- 如果项目实际 script 名不同，应在仓库 profile 或仓库事实中覆盖
- 如果项目没有 `paul` 依赖，则跳过

## 9. workspace 策略

最推荐的是：

- 一个 Iteration 一个独立 worktree 或独立目录

至少满足：

- 不在脏目录上直接跑
- 失败后能保留现场
- 成功后能按策略清理

建议目录模式：

```text
/Users/kaimailuo/projects/workspace/runs/{runId}/{appKey}
```

## 10. 凭证与环境变量策略

自动化最怕隐式依赖开发机本地状态。

建议把这些东西显式化：

- Git 凭证来源
- Picasso token 来源
- GitLab token 来源
- 发布环境变量来源
- mock 服务地址来源

至少要做到：

- 来源可配置
- 来源可审计
- 缺失时快速失败

不要让 skill 自己假设“本机一定已经登录好了”。

## 11. 清理与复用策略

建议在设计阶段就定清楚：

- 成功后 workspace 是否立刻清理
- 失败后 workspace 是否保留
- 一条 run 重试时是否复用同一 workspace
- codegen 产物是否复用缓存

建议默认：

- 失败保留现场
- 成功可延迟清理
- 重试复用同一 workspace，但要先校验目录健康度

## 12. 最值得先补的两个配置文件

如果后面要进入实现阶段，我建议优先补两类静态配置：

- `profiles/picasso-adapter-profile.json`
  - 记录 Requirement/Iteration/Release 的字段映射、幂等键策略、回填策略

- `profiles/repo-runtime-profile.json`
  - 记录每个仓库的 Node、包管理器、codegen、环境变量、workspace 策略

当前仓库里已经补了一版模板，可直接作为后续实现起点：

- `profiles/picasso-adapter-profile.json`
- `profiles/repo-runtime-profile.json`

这样很多“运行时猜测”就能前移成显式配置。

## 13. 一句话结论

如果说架构图和状态机解决的是“流程怎么走”，那这份文档解决的是：

- 真实平台怎么接
- 真实仓库怎么跑

这两块如果不提前冻结，自动化最容易在实现阶段变脆。

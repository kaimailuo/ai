# 前端自动化编排器最小表结构

这份文档给出第一版最小可用的数据表设计，只保留 3 张核心表：

- `runs`
- `iterations`
- `run_events`

目标不是一步到位做成大而全平台，而是先满足这几个关键能力：

- Run 可以启动、暂停、恢复
- 一个需求可以拆成多个前端迭代并行执行
- 每次状态变化、人工确认、失败重试都能追溯

## 1. 设计边界

这版表结构只解决编排器自身的运行态，不重复存储平台已有事实：

- 平台仍然是 `Requirement / Iteration / Branch / Pipeline` 的事实源
- 编排器数据库只保存“本次 AI Run 的上下文和过程”
- 能引用平台 ID 的地方，尽量只存关联 ID，不重复建复杂业务模型

## 2. 三张表各自负责什么

- `runs`
  - 存父级流程
  - 对应“一次需求处理流程”

- `iterations`
  - 存子级执行单元
  - 对应“一个前端应用/端的一条执行链”

- `run_events`
  - 存事件流水
  - 对应“状态跳转、skill 执行结果、人工确认、失败记录”

## 3. 表关系图

```mermaid
erDiagram
    runs ||--o{ iterations : contains
    runs ||--o{ run_events : produces
    iterations ||--o{ run_events : produces
```

## 4. runs 表

### 4.1 用途

保存父级 Run 的总体状态和全局上下文。

一个 `run` 通常对应：

- 一份需求文档入口
- 一次前端自动化执行
- 多个并行 `iteration`

### 4.2 字段建议

| 字段 | 类型 | 必填 | 说明 |
|---|---|---:|---|
| `id` | bigint | 是 | 自增主键 |
| `run_id` | varchar(64) | 是 | 对外暴露的业务 ID，如 `run_20260321_001` |
| `status` | varchar(64) | 是 | 当前父级聚合状态 |
| `phase` | varchar(64) | 否 | 父流程阶段，如 `planning/running/releasing` |
| `async_state` | varchar(32) | 否 | 当前外部异步动作状态，如 `pending/running/succeeded/failed/timeout` |
| `current_operation` | varchar(128) | 否 | 当前外部动作名，如 `create_iteration/create_mr/release_dev` |
| `idempotency_key` | varchar(255) | 否 | 最近一次外部动作的幂等键 |
| `risk_level` | varchar(16) | 是 | `low/medium/high` |
| `source_type` | varchar(16) | 是 | `yuque/feishu/raw` |
| `doc_url` | text | 否 | 需求文档链接 |
| `raw_text` | longtext | 否 | 原始需求文本 |
| `triggered_by` | varchar(128) | 是 | 触发人 |
| `requirement_id` | bigint | 否 | 平台 Requirement ID |
| `requirement_title` | varchar(255) | 否 | 需求标题快照 |
| `requirement_summary` | text | 否 | 需求摘要快照 |
| `requirement_owner` | varchar(128) | 否 | 需求负责人快照 |
| `iteration_plan_json` | json | 否 | 拆分出来的前端迭代计划 |
| `human_confirmation_required` | tinyint(1) | 是 | 是否等待人工确认 |
| `pending_action` | varchar(64) | 否 | 当前等待的动作，如 `confirm_plan` |
| `last_skill` | varchar(64) | 否 | 最近执行的 skill |
| `last_summary` | text | 否 | 最近一步摘要 |
| `strict_mode` | tinyint(1) | 是 | 是否严格模式 |
| `options_json` | json | 否 | 启动参数快照 |
| `metadata_json` | json | 否 | 扩展元数据 |
| `error_count` | int | 是 | 错误次数 |
| `created_at` | datetime | 是 | 创建时间 |
| `updated_at` | datetime | 是 | 更新时间 |
| `finished_at` | datetime | 否 | 完成或失败时间 |

### 4.3 状态建议

原始草案为了省事，让父子共用一套状态；继续实现前，建议改成下面这套更稳的模型：

- `runs.status`
  - 表达父级聚合态
- `iterations.status`
  - 表达子级执行态

推荐的 `runs.status`：

```text
drafted
waiting_plan_confirmation
running
waiting_confirmation
partially_failed
completed
failed
```

推荐的 `runs.phase`：

```text
planning
platform_syncing
dispatching
executing
releasing
finalizing
```

这样做的原因：

- 一个 Run 下有多个 Iteration 并行时，父级很难直接套用某个子级执行状态
- 父级更像聚合视图，需要表达“部分完成”“部分失败”“等待确认”
- 接异步平台动作后，父级常常会处于 `running + async_state=pending` 的组合态

### 4.4 推荐索引

```sql
unique key uk_runs_run_id (run_id)
key idx_runs_status (status)
key idx_runs_triggered_by (triggered_by)
key idx_runs_requirement_id (requirement_id)
key idx_runs_created_at (created_at)
```

## 5. iterations 表

### 5.1 用途

保存每个前端执行单元的运行态。

一个 `iteration` 对应：

- 一个前端应用/端
- 一个 repo
- 一个 branch
- 一条独立的 AI 开发链路

### 5.2 字段建议

| 字段 | 类型 | 必填 | 说明 |
|---|---|---:|---|
| `id` | bigint | 是 | 自增主键 |
| `run_id` | bigint | 是 | 关联 `runs.id` |
| `platform_iteration_id` | bigint | 否 | 平台 Iteration ID |
| `app_key` | varchar(128) | 是 | 前端应用标识 |
| `repo` | varchar(512) | 否 | 仓库地址 |
| `branch` | varchar(255) | 否 | 平台生成的分支 |
| `base_branch` | varchar(255) | 否 | 基线分支，一般是 `master` |
| `workspace` | varchar(512) | 否 | 本地工作区目录 |
| `status` | varchar(64) | 是 | 当前子流程状态 |
| `async_state` | varchar(32) | 否 | 子级异步外部动作状态 |
| `current_operation` | varchar(128) | 否 | 当前外部动作名 |
| `idempotency_key` | varchar(255) | 否 | 当前操作幂等键 |
| `external_ref` | varchar(255) | 否 | 外部系统引用，如平台任务号、MR IID |
| `risk_level` | varchar(16) | 是 | `low/medium/high` |
| `contract_status` | varchar(32) | 否 | `ready/partial/missing` |
| `api_dependencies_json` | json | 否 | 依赖接口快照 |
| `missing_apis_json` | json | 否 | 缺失或待确认接口 |
| `fallback_plan` | text | 否 | mock/兼容兜底方案 |
| `changed_files_json` | json | 否 | 改动文件列表 |
| `checks_json` | json | 否 | lint/typecheck/test/build 结果 |
| `retry_count` | int | 是 | 当前重试次数 |
| `human_confirmation_required` | tinyint(1) | 是 | 是否等待人工确认 |
| `pending_action` | varchar(64) | 否 | 当前等待动作 |
| `commit_message` | varchar(512) | 否 | 生成的提交信息 |
| `pr_url` | varchar(1024) | 否 | PR/MR 地址 |
| `pipeline_id` | varchar(128) | 否 | 发布流水线 ID |
| `latest_error` | text | 否 | 最近一次错误摘要 |
| `error_count` | int | 是 | 错误次数 |
| `created_at` | datetime | 是 | 创建时间 |
| `updated_at` | datetime | 是 | 更新时间 |
| `finished_at` | datetime | 否 | 完成或失败时间 |

### 5.3 推荐索引

```sql
key idx_iterations_run_id (run_id)
key idx_iterations_platform_iteration_id (platform_iteration_id)
key idx_iterations_app_key (app_key)
key idx_iterations_status (status)
key idx_iterations_pending_action (pending_action)
key idx_iterations_created_at (created_at)
unique key uk_iterations_run_app (run_id, app_key)
```

`uk_iterations_run_app` 的意义是：

- 一次 run 下，同一个前端应用只保留一条 iteration 记录
- 避免同一应用被重复创建两个并行执行单元

## 6. run_events 表

### 6.1 用途

保存事件流水，用于审计、追踪、回放。

建议所有这些动作都写事件：

- 状态变化
- skill 执行开始/结束
- 人工确认
- 自动修复重试
- 外部系统调用结果
- 失败原因
- 异步回调接收
- 幂等命中

### 6.2 字段建议

| 字段 | 类型 | 必填 | 说明 |
|---|---|---:|---|
| `id` | bigint | 是 | 自增主键 |
| `run_id` | bigint | 是 | 关联 `runs.id` |
| `iteration_id` | bigint | 否 | 关联 `iterations.id`，父级事件可为空 |
| `event_type` | varchar(128) | 是 | 事件类型，如 `quality.failed` |
| `event_source` | varchar(64) | 是 | 来源，如 `orchestrator/skill/human/platform` |
| `from_status` | varchar(64) | 否 | 变更前状态 |
| `to_status` | varchar(64) | 否 | 变更后状态 |
| `skill_name` | varchar(64) | 否 | 相关 skill 名称 |
| `operator` | varchar(128) | 否 | 操作人或触发方 |
| `summary` | text | 否 | 简短摘要 |
| `payload_json` | json | 否 | 输入快照或关键上下文 |
| `result_json` | json | 否 | 输出快照或关键结果 |
| `error_json` | json | 否 | 错误详情 |
| `idempotency_key` | varchar(255) | 否 | 对外动作的幂等键 |
| `operation_id` | varchar(128) | 否 | 异步操作 ID |
| `created_at` | datetime | 是 | 事件时间 |

### 6.3 推荐索引

```sql
key idx_run_events_run_id (run_id)
key idx_run_events_iteration_id (iteration_id)
key idx_run_events_event_type (event_type)
key idx_run_events_created_at (created_at)
```

## 7. 三张表如何配合使用

### 7.1 启动 Run

- 往 `runs` 插入一条 `drafted`
- 写一条 `run.started` 到 `run_events`

### 7.2 解析需求与拆分迭代

- 更新 `runs.requirement_*`
- 更新 `runs.iteration_plan_json`
- 更新 `runs.status=waiting_plan_confirmation`
- 写 `requirement.parsed` 和 `iteration.planned` 事件

### 7.3 用户确认后创建平台对象

- 更新 `runs.requirement_id`
- 为每个前端应用插入一条 `iterations`
- 每条 `iteration` 初始状态设为 `repo_preparing`
- 如果平台接口是异步，先记录 `async_state=pending` 和 `current_operation=create_iteration`
- 写 `platform.requirement_created`、`platform.iteration_created` 事件

### 7.4 Iteration 开发链路推进

每个 iteration 独立更新：

- `workspace`
- `contract_status`
- `changed_files_json`
- `checks_json`
- `pr_url`
- `pipeline_id`
- `status`

同时持续写 `run_events`。

### 7.5 人工确认点

需要停下来时：

- `runs.human_confirmation_required=1`
- 或 `iterations.human_confirmation_required=1`
- 设置 `pending_action`
- 写一条 `human.confirmation_requested` 事件

人工恢复时：

- 写一条 `human.confirmed` 事件
- 再继续状态流转

## 8. 推荐事件类型

第一版建议用这批固定事件：

```text
run.started
requirement.parsed
iteration.planned
human.confirmation_requested
human.confirmed
platform.requirement_created
platform.iteration_created
repo.preparing
repo.prepared
contract.checked
contract.partial_detected
implementation.started
implementation.completed
quality.started
quality.passed
quality.failed
quality.retrying
pr.prepared
pr.created
platform.request_accepted
platform.callback_received
external.operation_timeout
external.idempotency_hit
release.dev.triggered
release.qa.triggered
run.completed
run.failed
iteration.completed
iteration.failed
```

## 9. 异步现实补充

即使第一版只做最小表结构，也建议把下面这些字段先预留出来：

- `async_state`
- `current_operation`
- `idempotency_key`
- `external_ref`

原因不是为了复杂化，而是为了给真实世界里的异步动作留落点：

- Picasso 建需求/建迭代可能先返回“已受理”
- MR 创建请求返回后，不一定立刻拿到稳定可访问链接
- 发布触发后需要等待 CI 或平台回调
- 同一个恢复动作被重复点击后需要识别幂等

## 10. 最小 DDL 示例（MySQL 8）

下面这版偏务实，适合先跑 MVP。

```sql
create table runs (
  id bigint primary key auto_increment,
  run_id varchar(64) not null,
  status varchar(64) not null,
  phase varchar(64) null,
  async_state varchar(32) null,
  current_operation varchar(128) null,
  idempotency_key varchar(255) null,
  risk_level varchar(16) not null default 'medium',
  source_type varchar(16) not null,
  doc_url text null,
  raw_text longtext null,
  triggered_by varchar(128) not null,
  requirement_id bigint null,
  requirement_title varchar(255) null,
  requirement_summary text null,
  requirement_owner varchar(128) null,
  iteration_plan_json json null,
  human_confirmation_required tinyint(1) not null default 0,
  pending_action varchar(64) null,
  last_skill varchar(64) null,
  last_summary text null,
  strict_mode tinyint(1) not null default 1,
  options_json json null,
  metadata_json json null,
  error_count int not null default 0,
  created_at datetime not null,
  updated_at datetime not null,
  finished_at datetime null,
  unique key uk_runs_run_id (run_id),
  key idx_runs_status (status),
  key idx_runs_triggered_by (triggered_by),
  key idx_runs_requirement_id (requirement_id),
  key idx_runs_created_at (created_at)
);

create table iterations (
  id bigint primary key auto_increment,
  run_id bigint not null,
  platform_iteration_id bigint null,
  app_key varchar(128) not null,
  repo varchar(512) null,
  branch varchar(255) null,
  base_branch varchar(255) null,
  workspace varchar(512) null,
  status varchar(64) not null,
  async_state varchar(32) null,
  current_operation varchar(128) null,
  idempotency_key varchar(255) null,
  external_ref varchar(255) null,
  risk_level varchar(16) not null default 'medium',
  contract_status varchar(32) null,
  api_dependencies_json json null,
  missing_apis_json json null,
  fallback_plan text null,
  changed_files_json json null,
  checks_json json null,
  retry_count int not null default 0,
  human_confirmation_required tinyint(1) not null default 0,
  pending_action varchar(64) null,
  commit_message varchar(512) null,
  pr_url varchar(1024) null,
  pipeline_id varchar(128) null,
  latest_error text null,
  error_count int not null default 0,
  created_at datetime not null,
  updated_at datetime not null,
  finished_at datetime null,
  constraint fk_iterations_run_id foreign key (run_id) references runs(id),
  unique key uk_iterations_run_app (run_id, app_key),
  key idx_iterations_platform_iteration_id (platform_iteration_id),
  key idx_iterations_app_key (app_key),
  key idx_iterations_status (status),
  key idx_iterations_pending_action (pending_action),
  key idx_iterations_created_at (created_at)
);

create table run_events (
  id bigint primary key auto_increment,
  run_id bigint not null,
  iteration_id bigint null,
  event_type varchar(128) not null,
  event_source varchar(64) not null,
  from_status varchar(64) null,
  to_status varchar(64) null,
  skill_name varchar(64) null,
  operator varchar(128) null,
  summary text null,
  payload_json json null,
  result_json json null,
  error_json json null,
  idempotency_key varchar(255) null,
  operation_id varchar(128) null,
  created_at datetime not null,
  constraint fk_run_events_run_id foreign key (run_id) references runs(id),
  constraint fk_run_events_iteration_id foreign key (iteration_id) references iterations(id),
  key idx_run_events_run_id (run_id),
  key idx_run_events_iteration_id (iteration_id),
  key idx_run_events_event_type (event_type),
  key idx_run_events_created_at (created_at)
);
```

## 11. 第一版不要做太重的东西

下面这些先不要进最小表结构：

- skill 注册表
- 平台应用镜像表
- 仓库配置大表
- 发布审批流大表
- 每个命令的完整 stdout/stderr 超大日志表

原因很简单：

- 这些不是 Run 最小闭环的必要条件
- 先把流程跑通，比先补全平台化元数据更重要

## 12. 最务实的落地顺序

- 先建这 3 张表
- 同时把 `async_state/current_operation/idempotency_key` 一并预留
- 先打通 `start / resume / getRunStatus`
- 先让一个需求拆 1 到 2 个前端 iteration 可以稳定跑完
- 再补 skill schema、日志落盘、指标监控

## 13. 最终结论

这套最小表结构的目的不是取代发布平台，而是给 AI 编排器一个可靠的运行底座：

- `runs` 管父流程
- `iterations` 管前端执行单元
- `run_events` 管可追溯事件

对你当前阶段来说，3 张表已经够用，而且是最不容易过度设计的起点。

# 前端自动化编排器架构图

这份架构图基于目前已经确定的设计前提：

- 只做前端开发自动化
- 后端只提供接口，不进入后端代码仓库
- 发布平台是 `Requirement / Iteration / Branch / Pipeline` 的事实源
- AI 通过 `skill + orchestrator` 方式推进流程
- 高风险节点保留人工确认

## 1. 总体架构图

```mermaid
flowchart LR
    U[用户/前端开发] -->|提交需求文档或链接| O[总控编排器 Orchestrator]

    O --> RI[requirement-intake]
    O --> IP[iteration-planner]
    O --> PS[platform-sync]
    O --> RP[repo-preparer]
    O --> AC[api-contract-checker]
    O --> FI[frontend-implementer]
    O --> QG[quality-gate]
    O --> PR[pr-release-assistant]

    O <--> SS[(Run/Iteration 状态存储)]
    O <--> PG[策略与人工闸门]

    PS <--> PF[发布平台 Picasso]
    RP <--> REPO[前端仓库]
    FI <--> WS[本地工作区/Worktree]
    QG <--> WS
    PR <--> GIT[GitLab/Git 仓库]
    PR <--> PF

    PF <--> CI[CI/CD 与发布流水线]
    CI --> PF
    AC <--> API[接口文档/Swagger/Mock]

    PG -->|确认拆分| O
    PG -->|确认接口兜底| O
    PG -->|确认推送 PR| O
    PG -->|确认触发 dev/qa| O
```

## 2. 分层说明

- `用户层`
  - 提供需求文档
  - 在关键节点做人审确认

- `编排层`
  - 总控编排器只负责状态推进、技能路由、失败重试、暂停恢复
  - 不直接承担需求理解和代码实现细节

- `技能层`
  - `requirement-intake`：解析需求文档
  - `iteration-planner`：拆分前端迭代
  - `platform-sync`：对接发布平台
  - `repo-preparer`：准备本地仓库
  - `api-contract-checker`：检查接口依赖
  - `frontend-implementer`：实现前端代码
  - `quality-gate`：执行校验
  - `pr-release-assistant`：生成提交、PR、发布动作

### 2.1 开发前规划策略

在 `api-contract-checker` 与 `frontend-implementer` 之间，建议显式保留一个可配置策略，而不是默认总是立即改代码。

- `implementationStrategy=auto`
  - 适合新项目、资料充分、低耦合模块。
  - 完成接口确认后可直接进入 `frontend-implementer`。

- `implementationStrategy=plan-first`
  - 适合历史代码、复杂迭代、多页面联动、金额/文件/确认类高风险逻辑。
  - 先进入“实现方案设计与评审”，方案冻结后再改代码。

- `implementationStrategy=hybrid`
  - 建议默认值。
  - 常规需求自动推进；命中高风险信号时自动切到 `plan-first`。

推荐切换到 `plan-first` 的信号：

- 历史代码改造
- 菜单、路由、权限联动
- 多页面或共享组件联动
- 金额口径复杂
- 文件查看/上传/下载链路复杂
- 接口缺口明显
- 文档与现状偏差大

- `状态层`
  - 保存 `Run`、`Iteration`、人工确认点、错误、审计记录
  - 支撑断点恢复和并行迭代执行

- `异步执行层`
  - 保存外部操作任务，如“平台建单”“创建 MR”“触发发布”
  - 支撑轮询、回调、超时、重试、幂等

- `外部系统层`
  - 发布平台：需求、迭代、分支、发布事实源
  - GitLab/Git：代码托管与 PR/MR
  - CI/CD：构建、发布与结果回填
  - Swagger/Mock：接口消费侧校验依据

## 3. 一次 Run 的执行链路图

```mermaid
sequenceDiagram
    autonumber
    participant User as 用户
    participant Orch as 总控编排器
    participant Intake as requirement-intake
    participant Planner as iteration-planner
    participant Platform as platform-sync/发布平台
    participant Repo as repo-preparer
    participant Contract as api-contract-checker
    participant Impl as frontend-implementer
    participant Quality as quality-gate
    participant Release as pr-release-assistant

    User->>Orch: startRun(docUrl)
    Orch->>Intake: 解析需求文档
    Intake-->>Orch: requirementDraft + frontendApps + apiDependencies
    Orch->>Planner: 拆分前端迭代
    Planner-->>Orch: iterationPlans
    Orch-->>User: 等待确认拆分结果

    User->>Orch: resume(confirm_plan)
    Orch->>Platform: 创建 Requirement/Iteration/Branch
    Platform-->>Orch: accepted/requirementId/operationId
    Orch->>Platform: 轮询或等待回调
    Platform-->>Orch: requirementId + iterations[]

    par web-h5
        Orch->>Repo: 准备仓库
        Repo-->>Orch: workspace ready
        Orch->>Contract: 检查接口依赖
        Contract-->>Orch: ready/partial
        Orch->>Impl: 实现前端代码
        Impl-->>Orch: changedFiles
        Orch->>Quality: lint/typecheck/test/build
        Quality-->>Orch: passed/failed
        Orch->>Release: 生成 commit/PR 草稿
        Release-->>Orch: prDraft
        Orch-->>User: 等待确认 push/pr
    and admin-console
        Orch->>Repo: 准备仓库
        Repo-->>Orch: workspace ready
        Orch->>Contract: 检查接口依赖
        Contract-->>Orch: ready/partial
        Orch->>Impl: 实现前端代码
        Impl-->>Orch: changedFiles
        Orch->>Quality: lint/typecheck/test/build
        Quality-->>Orch: passed/failed
        Orch->>Release: 生成 commit/PR 草稿
        Release-->>Orch: prDraft
        Orch-->>User: 等待确认 push/pr
    end

    User->>Orch: resume(push_and_create_pr)
    Orch->>Release: 执行 push + create PR
    Release-->>Orch: accepted/prUrl/operationId
    Orch->>Release: 轮询或等待回调
    Release-->>Orch: prUrl
    Orch-->>User: 等待确认 release_dev/release_qa

    User->>Orch: resume(release_dev)
    Orch->>Release: 触发 dev 发布
    Release-->>Orch: accepted/pipelineId/operationId
    Orch->>Platform: 轮询或等待回调
    Platform-->>Orch: dev 状态回填完成
    Orch->>Platform: 回填状态
```

## 4. 异步现实补充

真实世界里下面这些动作都不该假设为同步成功：

- Picasso 创建 Requirement
- Picasso 创建 Iteration 并生成 branch
- GitLab 创建 MR
- CI 开始构建和完成构建
- dev/qa 发布结果回填

因此编排器实现时要补 4 个能力：

- `operationId`
  - 对每个外部动作生成唯一操作号，便于查询和重试

- `idempotencyKey`
  - 同一动作重复提交时，确保平台和 Git 侧不会重复创建对象

- `asyncState`
  - 至少区分 `pending/running/succeeded/failed/timeout`

- `callback-or-polling`
  - 平台支持回调就优先回调
  - 不支持时用轮询兜底

## 5. 状态机与人工闸门图

```mermaid
flowchart TD
    A[drafted] --> B[parsed]
    B --> C[planned]
    C --> D[waiting_plan_confirmation]
    D -->|confirm_plan| E[platform_created]
    D -->|revise_plan| E

    E --> F[repo_preparing]
    F --> G[repo_ready]
    G --> H[contract_checking]

    H -->|接口完整| I[implementing]
    H -->|接口不完整| J[waiting_api_confirmation]
    J -->|use_mock/use_fallback| I
    J -->|wait_backend| J

    I --> K[implementation_done]
    K --> L[quality_checking]
    L -->|通过| M[quality_passed]
    L -->|失败| N[quality_failed]
    N -->|自动修复后重试| L
    N -->|超过上限| X[failed]

    M --> O[pr_preparing]
    O --> P[waiting_push_confirmation]
    P -->|push_and_create_pr| Q[pr_created]
    P -->|back_to_implement| I

    Q --> R[waiting_release_confirmation]
    R -->|release_dev| S[dev_released]
    R -->|release_qa| T[qa_released]
    R -->|skip_release| U[completed]
    S --> U
    T --> U
```

## 6. 父 Run 与子 Iteration 的状态边界

当前设计里，`Iteration` 负责细粒度执行状态；`Run` 更适合表达聚合态。

因此实现时建议不要再让父子完全共用一套状态：

- `Run`
  - 更适合：`drafted/planning/waiting_confirmation/running/partially_failed/completed/failed`

- `Iteration`
  - 保留细粒度执行态：`repo_preparing`、`contract_checking`、`quality_checking`、`waiting_push_confirmation` 等

这样做的原因：

- 一个 Run 下有多个 Iteration 并行时，父级很难直接套用某个子级状态
- 父级更像“聚合进度”和“人工闸门”的视图，不是执行视图
- 后面接回调和异步操作时，父级需要表达 `running but partially blocked` 这类现实状态

## 7. 运行环境与仓库执行底座

如果后续要把这套流程真正自动化，运行环境必须尽早冻结，至少包括：

- `workspace 策略`
  - 每个 Iteration 使用独立 worktree 或独立目录
  - 禁止在脏工作区直接执行自动化

- `Node 与包管理器策略`
  - 每个仓库要记录 Node 版本来源
  - 包管理器要显式识别 `npm/yarn/pnpm`

- `codegen 策略`
  - 哪些仓库需要 `genApi`、何时执行、失败如何回退

- `凭证与环境变量策略`
  - Git、平台 API、CI 触发、发布环境变量都不能隐式依赖本机状态

- `清理与复用策略`
  - Run 失败后如何保留现场
  - Run 成功后 workspace 是否复用或清理

这部分若不提前定义，自动化在多仓、多端、多环境下会非常脆。

## 8. Picasso 真实平台适配重点

平台适配不只是“能调接口”，还要冻结这些问题：

- 建 Requirement 时的最小必填字段
- 建 Iteration 时如何拿到唯一 branch
- 如果平台返回的是异步任务，如何等待完成
- 重试时如何避免重复建单/重复建迭代
- 触发发布时如何拿到唯一的 pipeline 标识
- 发布结果如何回填到编排器状态

建议后续补一层 `Picasso Adapter`，把这些细节统一收敛，而不是散在各个 skill 里。

## 9. 核心对象关系图

```mermaid
flowchart LR
    Run[Run\n一次需求处理流程] --> Iter1[Iteration A\nweb-h5]
    Run --> Iter2[Iteration B\nadmin-console]

    Run --> RD[RequirementDraft]
    Run --> ReqId[RequirementId]

    Iter1 --> Repo1[repo]
    Iter1 --> Branch1[branch]
    Iter1 --> Ws1[workspace]
    Iter1 --> Pr1[prUrl]
    Iter1 --> Pipe1[pipelineId]

    Iter2 --> Repo2[repo]
    Iter2 --> Branch2[branch]
    Iter2 --> Ws2[workspace]
    Iter2 --> Pr2[prUrl]
    Iter2 --> Pipe2[pipelineId]
```

## 10. 模块边界

- `总控编排器负责`
  - 状态推进
  - 技能调用
  - 并行调度多个 Iteration
  - 人工确认暂停与恢复
  - 错误重试与归档

- `skill 负责`
  - 只完成单一领域能力
  - 输入输出必须结构化
  - 不跨边界管理整个流程

- `发布平台负责`
  - Requirement/Iteration 的持久事实
  - branch、pipeline、发布结果记录
  - 与组织现有发布流程对齐

## 11. 当前最值得先实现的部分

- `orchestrator + 状态存储`
  - 先让流程能启动、暂停、恢复

- `3 个基础 API`
  - `POST /runs/start`
  - `POST /runs/{runId}/resume`
  - `GET /runs/{runId}`

- `6 个 MVP skill`
  - `requirement-intake`
  - `iteration-planner`
  - `platform-sync`
  - `repo-preparer`
  - `frontend-implementer`
  - `quality-gate`

- `后续补齐`
  - `api-contract-checker`
  - `pr-release-assistant`
  - `Picasso Adapter`
  - `运行环境配置冻结`

## 12. 这份架构图想传达的结论

- 这不是“一个大模型自动完成所有事”
- 而是“编排器 + skill + 状态存储 + 平台事实源 + 人工闸门”的组合
- 对你当前流程来说，最小执行单元不是需求，而是前端 `Iteration`
- 只要 `Iteration` 设计清楚，后续扩展更多前端端、仓库、发布环境都会比较顺

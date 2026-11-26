# 前端自动化编排器迁移路线图

这份路线图回答一个核心问题：

- 现在先跑 `skill-only` 流程
- 未来再补最小后端骨架
- 中间如何平滑迁移，而不是推翻重做

## 1. 迁移原则

迁移不是“从一种方案切换到另一种方案”，而是分层演进：

- 第一层先验证 `skill` 的职责拆分是否合理
- 第二层再把状态机和 API 固化到运行时里
- 第三层再接真实平台、Git、发布系统

也就是说：

- `skill-only` 是原型层
- `后端骨架` 是运行时层
- 两者应该复用同一套契约，而不是各做一套

## 2. 当前起点

目前已经完成的资产：

- 架构图：`docs/frontend-ai-orchestrator-architecture.md`
- 执行链路示例：`docs/frontend-ai-orchestrator-run-example.md`
- API 契约：`docs/frontend-ai-orchestrator-api-contracts.md`
- 最小表结构：`docs/frontend-ai-orchestrator-minimal-schema.md`
- skill schema：`docs/frontend-ai-orchestrator-skill-schemas.md`
- 续接说明：`docs/frontend-ai-orchestrator-handoff.md`
- 机器可读状态：`docs/frontend-ai-orchestrator-status.json`
- 共享 schema：`contracts/shared/common.schema.json`
- skill schema：`contracts/skills/*.schema.json`
- 示例 payload：`contracts/examples/skills/**`

这意味着：

- 设计层已经基本成型
- 现在不缺文档，缺的是按文档落地的顺序

## 3. 总体迁移图

```mermaid
flowchart LR
    A[阶段 0\n设计完成] --> B[阶段 1\nskill-only 跑通]
    B --> C[阶段 2\nskill adapter 标准化]
    C --> D[阶段 3\n最小后端骨架]
    D --> E[阶段 4\n接真实平台与仓库能力]
    E --> F[阶段 5\n接发布与回调闭环]
```

## 4. 阶段 1：先跑通 skill-only

### 4.1 目标

让这条链路在没有后端骨架的前提下，先可实际使用：

- requirement-intake
- iteration-planner
- platform-sync
- repo-preparer
- api-contract-checker
- frontend-implementer
- quality-gate
- pr-release-assistant

### 4.2 产出物

- 一个总控 skill prompt
- 一套明确的 skill 调用顺序
- 一套固定交接格式
- 至少一条真实需求从文档到 PR 草稿的演练记录

### 4.3 成功标准

- 能在一个 AI 会话中稳定跑完
- 不依赖临场改协议
- skill 输入输出都能对上现有 schema
- 能暴露出哪些字段/动作仍不够稳定

### 4.4 不做什么

- 不急着接持久化
- 不急着做外部 API 服务
- 不急着接 GitLab webhook

## 5. 阶段 2：把 skill adapter 标准化

### 5.1 目标

在还没做后端骨架前，先把 skill 的调用方式收口，避免以后迁移困难。

### 5.2 重点动作

- 统一 skill 输入输出都走 `JSON Schema`
- skill 返回统一壳：
  - `status`
  - `riskLevel`
  - `humanConfirmationRequired`
  - `nextAction`
  - `data`
  - `audit`
  - `errors`
- 在总控 skill 中禁止“随意改变出参结构”

### 5.3 为什么这一步重要

因为后续补后端骨架时，真正要迁移的其实不是 prompt，而是：

- 调用协议
- 状态推进逻辑
- 人工确认动作

如果这一步没标准化，后面会很痛。

## 6. 阶段 3：补最小后端骨架

### 6.1 目标

把当前 `skill-only` 流程包上一层最小运行时，让它具备：

- 启动
- 暂停
- 恢复
- 查询
- 持久化

### 6.2 最小范围

只做这些：

- `POST /runs/start`
- `POST /runs/{runId}/resume`
- `GET /runs/{runId}`
- `runs / iterations / run_events`
- orchestrator 主循环
- skill mock adapter

### 6.3 直接复用什么

- `docs/frontend-ai-orchestrator-api-contracts.md`
- `docs/frontend-ai-orchestrator-minimal-schema.md`
- `contracts/skills/*.schema.json`
- `contracts/examples/skills/**`

### 6.4 成功标准

- 能把一条 run 写进存储
- 能在 `waiting_*` 节点暂停
- 能通过 `resume` 正常继续
- 能查询某个 run 当前走到哪

## 7. 阶段 4：接真实平台与仓库能力

### 7.1 目标

把原来 mock 的 skill/adapter，逐步换成真实执行。

### 7.2 迁移顺序建议

先接最稳定、最确定的：

1. `platform-sync`
2. `repo-preparer`
3. `quality-gate`
4. `pr-release-assistant`

最后再接更容易不稳定的：

5. `api-contract-checker`
6. `frontend-implementer`

### 7.3 原因

- 平台建单、仓库准备、校验、PR 动作更接近确定性流程
- 接口检查和代码实现更依赖上下文和模型能力

## 8. 阶段 5：接发布与回调闭环

### 8.1 目标

把当前“人工盯流程”的工作模式，逐步升级成“平台/回调驱动的半自动系统”。

### 8.2 建议最后做的部分

- GitLab webhook 回填
- 发布平台状态联动
- dev/qa 自动推进
- 审计与指标监控

### 8.3 为什么最后做

因为这些动作一旦接进来，就开始影响外部系统。

在 skill 流程和最小骨架都没跑稳之前，过早接它们会放大复杂度。

## 9. 迁移过程中哪些东西必须保持不变

这是整个迁移能否平滑的关键。

### 9.1 不能变的对象模型

- `Run`
- `Iteration`
- `Event`

### 9.2 不能变的流程边界

- 只做前端开发自动化
- 后端只提供接口
- 最小执行单元是 `Iteration`
- 人工确认点保留

### 9.3 不能变的契约中心

- `contracts/shared/common.schema.json`
- `contracts/skills/*.schema.json`

### 9.4 不能变的状态推进方式

- 仍然走 `status -> nextAction -> 下一个 skill/动作`
- 不要在骨架阶段偷偷重造另一套流程模型

## 10. 迁移时最容易犯的错

### 错误 1：过早平台化

表现：

- 一上来就做权限系统、页面、复杂配置中心、Webhook

问题：

- 骨架还没稳，复杂度先炸了

### 错误 2：skill-only 阶段不守契约

表现：

- 每个 skill 都临场改字段
- 出参全靠自然语言

问题：

- 后面没法平滑迁移

### 错误 3：补骨架时推翻设计

表现：

- 不再用 `Run / Iteration / Event`
- 不再复用既有 schema

问题：

- 前期沉淀全部作废

## 11. 最推荐的迁移顺序

按最务实的路线，我建议：

1. 先拿真实需求跑 1-2 次 `skill-only`
2. 记录哪里最痛：
   - 会话容易断
   - 状态不好查
   - 人工确认不好恢复
3. 再补最小后端骨架
4. 先用 mock adapter 接到骨架上
5. 骨架稳定后，再逐个替换成真实 skill/真实系统集成

## 12. 一句话结论

这条路线最重要的不是“什么时候补后端骨架”，而是：

- 现在先把 `skill-only` 做成未来可迁移的原型
- 将来补骨架时只补运行时，不重做协议和模型

这样你后续扩展会最顺，也最不容易返工。

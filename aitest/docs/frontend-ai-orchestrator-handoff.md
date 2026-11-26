# 前端自动化编排器续接说明

这份文档的目标是解决一个现实问题：

- 当前设计工作在一个 AI 会话里完成
- 后续补“后端骨架”时，大概率会在新的会话里继续
- 新会话不能依赖旧会话记忆

所以需要一份可以跨会话复用的“续接包”。

## 1. 核心原则

不要依赖模型记忆，改为依赖项目内的持久上下文。

也就是说，后续新会话里的大模型不应该被要求“记得之前聊过什么”，而应该：

- 先读取当前目录下的设计文档
- 先读取 machine-readable 状态文件
- 再按照既定边界继续实现

## 2. 新会话必须先读的文件

按顺序建议读取：

1. `docs/frontend-ai-orchestrator-architecture.md`
2. `docs/frontend-ai-orchestrator-run-example.md`
3. `docs/frontend-ai-orchestrator-api-contracts.md`
4. `docs/frontend-ai-orchestrator-minimal-schema.md`
5. `docs/frontend-ai-orchestrator-skill-schemas.md`
6. `docs/frontend-ai-orchestrator-platform-runtime-profile.md`
7. `docs/frontend-ai-orchestrator-picasso-adapter-mapping.md`
8. `docs/frontend-ai-orchestrator-repo-preparer-runtime-spec.md`
9. `docs/frontend-ai-orchestrator-migration-roadmap.md`
10. `docs/frontend-ai-orchestrator-handoff.md`
11. `docs/frontend-ai-orchestrator-status.json`

然后再看：

- `contracts/shared/common.schema.json`
- `contracts/skills/*.schema.json`
- `contracts/examples/skills/**`
- `profiles/picasso-adapter-profile.json`
- `profiles/repo-runtime-profile.json`
- `skills/private/*/SKILL.md`

## 3. 当前已经确定的边界

新会话必须遵守这些约束，不要重新发散：

- 只做前端开发自动化
- 后端只提供接口，不进入后端业务仓库开发
- 发布平台仍然是 `Requirement / Iteration / Branch / Pipeline` 的事实源
- 当前优先级是先跑通 `skill-only` 工作流
- 后端骨架不是现在必须做，但未来可以平滑补充
- 最小执行单元是前端 `Iteration`，不是 `Requirement`

## 4. 当前已经产出的设计资产

### 4.1 架构与流程

- `docs/frontend-ai-orchestrator-architecture.md`
- `docs/frontend-ai-orchestrator-run-example.md`

### 4.2 API 与状态

- `docs/frontend-ai-orchestrator-api-contracts.md`
- `docs/frontend-ai-orchestrator-minimal-schema.md`
- `docs/frontend-ai-orchestrator-platform-runtime-profile.md`
- `docs/frontend-ai-orchestrator-picasso-adapter-mapping.md`
- `docs/frontend-ai-orchestrator-repo-preparer-runtime-spec.md`
- `docs/frontend-ai-orchestrator-migration-roadmap.md`

### 4.3 Skill 契约

- `docs/frontend-ai-orchestrator-skill-schemas.md`
- `contracts/shared/common.schema.json`
- `contracts/skills/*.schema.json`
- `contracts/examples/skills/**`

### 4.4 运行时静态配置模板

- `profiles/picasso-adapter-profile.json`
- `profiles/repo-runtime-profile.json`

### 4.5 Picasso 适配映射草案

- `docs/frontend-ai-orchestrator-picasso-adapter-mapping.md`

### 4.6 repo-preparer 运行规范

- `docs/frontend-ai-orchestrator-repo-preparer-runtime-spec.md`

### 4.7 已实现的第一批 skill

- `skills/private/frontend-orchestrator/SKILL.md`
- `skills/private/requirement-intake/SKILL.md`
- `skills/private/iteration-planner/SKILL.md`
- `skills/private/platform-sync/SKILL.md`
- `skills/private/repo-preparer/SKILL.md`
- `skills/private/quality-gate/SKILL.md`

### 4.8 已实现的第二批 skill

- `skills/private/api-contract-checker/SKILL.md`
- `skills/private/frontend-implementer/SKILL.md`
- `skills/private/pr-release-assistant/SKILL.md`

## 5. 什么叫“延续当前流程继续补后端骨架”

它不是重新设计一套系统，而是基于当前这些既有设计，补一个最小运行时：

- 把 `startRun / resumeRun / getRunStatus` 变成真实接口
- 把 `Run / Iteration / Event` 持久化
- 先用 mock skill 或本地 adapter 跑通状态机
- 后续再逐步接平台 API、Git、发布动作

换句话说，后端骨架应该复用，而不是推翻：

- 复用已有状态机
- 复用已有 API 契约
- 复用已有表结构
- 复用已有 skill schema

## 6. 新会话里最推荐的启动方式

直接把下面这段 prompt 发给新的大模型：

```text
请基于当前项目目录 `.` 继续实现“前端自动化编排器”的下一阶段工作。

在开始编码前，先阅读以下文件并总结当前已冻结的设计边界与未完成事项：
- docs/frontend-ai-orchestrator-architecture.md
- docs/frontend-ai-orchestrator-run-example.md
- docs/frontend-ai-orchestrator-api-contracts.md
- docs/frontend-ai-orchestrator-minimal-schema.md
- docs/frontend-ai-orchestrator-skill-schemas.md
- docs/frontend-ai-orchestrator-platform-runtime-profile.md
- docs/frontend-ai-orchestrator-picasso-adapter-mapping.md
- docs/frontend-ai-orchestrator-repo-preparer-runtime-spec.md
- docs/frontend-ai-orchestrator-migration-roadmap.md
- docs/frontend-ai-orchestrator-handoff.md
- docs/frontend-ai-orchestrator-status.json

然后查看：
- contracts/shared/common.schema.json
- contracts/skills/*.schema.json
- contracts/examples/skills/**
- profiles/picasso-adapter-profile.json
- profiles/repo-runtime-profile.json
- skills/private/*/SKILL.md

实现要求：
- 不要重做架构设计
- 保持“只做前端开发自动化”的边界
- 优先复用现有 schema 和 examples
- 如果开始补后端骨架，先做最小可用版本：startRun / resumeRun / getRunStatus + runs/iterations/run_events
- 先输出你理解到的现状、实现计划和最小改动范围，再开始编码
```

## 7. 新会话的标准工作顺序

建议新会话严格按这个顺序推进：

1. 读取 handoff 与 status 文件
2. 总结“已完成 / 未完成 / 当前边界”
3. 明确本次目标是不是开始补后端骨架
4. 如果开始实现，只做 MVP：
   - `startRun`
   - `resumeRun`
   - `getRunStatus`
   - `runs / iterations / run_events`
   - skill mock adapter
5. 跑通一条最小 happy path

## 8. 后续补后端骨架时的最小范围

如果新会话决定开始补后端骨架，建议只做这些模块：

- `orchestrator`
  - 状态推进
  - skill 路由
  - 等待人工确认时暂停

- `run repository`
  - 读写 `runs`
  - 读写 `iterations`
  - 记录 `run_events`

- `api layer`
  - `POST /runs/start`
  - `POST /runs/{runId}/resume`
  - `GET /runs/{runId}`

- `skill adapter`
  - 第一版可以用 mock
  - 输入输出按 `contracts/skills/*.schema.json` 对齐

不要一开始就做这些：

- 真正的 GitLab webhook 接入
- 真正的发布平台深度联调
- 完整权限系统
- UI 页面
- 大而全配置中心

## 9. 如何判断新会话有没有“延续对”

如果新会话的方案符合下面这些特征，说明它接上了当前流程：

- 没有重新发明另一套状态机
- 没有把后端开发纳入主链路
- 没有绕过现有 schema 和 examples 自造协议
- 仍然把 `Iteration` 当成执行单元
- 仍然保留人工确认点

如果出现下面这些倾向，说明跑偏了：

- 把系统改造成“全链路后端开发平台”
- 不再使用 `Run / Iteration / Event` 模型
- 只靠 prompt 和记忆，不看项目内文档
- 直接开做复杂平台化模块，跳过 MVP

## 10. 最实用的续接方法

总结成一句话：

- 不是让未来的大模型“记住现在的会话”
- 而是让未来的大模型“读懂现在沉淀下来的项目内上下文”

所以真正有用的不是会话连续，而是：

- 文档连续
- 契约连续
- 状态模型连续
- 文件结构连续

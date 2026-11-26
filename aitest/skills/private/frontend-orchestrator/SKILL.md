---
name: frontend-orchestrator
description: 用于编排本项目仅由 skill 组成的前端自动化流程。适用于用户希望在不搭建后端 runtime 的前提下，运行或继续从文档接入、迭代规划、平台同步、仓库准备、质量校验到推送或发布确认的前端需求流程。 Keywords: frontend orchestrator workflow platform sync quality gate
---

# 前端编排器

编排本仓库的纯 skill 前端流程。严格保持在既定边界内：只做前端自动化，不搭建后端 runtime，不新增状态机，不引入 webhook 系统。

## 加载顺序

在路由工作前先读取这些文件：

1. `../../../docs/frontend-ai-orchestrator-status.json`
2. `../../../docs/frontend-ai-orchestrator-architecture.md`
3. `../../../docs/frontend-ai-orchestrator-run-example.md`
4. `../../../docs/frontend-ai-orchestrator-api-contracts.md`
5. `../../../docs/frontend-ai-orchestrator-skill-schemas.md`
6. `../../../docs/frontend-ai-orchestrator-platform-runtime-profile.md`
7. `../../../docs/frontend-ai-orchestrator-picasso-adapter-mapping.md`
8. `../../../docs/frontend-ai-orchestrator-repo-preparer-runtime-spec.md`

## 路由规则

- 以 `Iteration` 作为执行单元。
- 把 `quality-gate` 放在任何推送动作之前。
- 在计划确认、API 缺口、推送和发布节点保留人工确认。
- 除非用户明确要求 mock 输出，否则不要虚构 platform ID、MR URL 或 pipeline ID。
- 如果真实外部依赖不可用，就停在被阻塞的步骤并报告缺失前提。

## 实现策略

- 在进入 `frontend-implementer` 前，支持 3 种 `implementationStrategy`：`auto`、`hybrid`、`plan-first`。
- `auto`
  - 适用于新项目、低耦合模块、资料充分的场景。
  - 在完成接口确认后，可直接进入代码实现。
- `plan-first`
  - 适用于迭代历史代码、影响面广、需要多轮讨论的场景。
  - 在正式改代码前，必须先产出完整修改方案，并等待用户明确确认。
- `hybrid`
  - 作为推荐默认值。
  - 正常需求按自动模式推进；若识别到高风险历史改造，则自动升级到 `plan-first`。
- 建议自动升级到 `plan-first` 的信号包括：历史代码改造、多页面联动、菜单/路由/权限改动、金额/文件/确认类高风险逻辑、接口缺口明显、文档与代码现状偏差大。
- 在开始前端方案设计前，如果当前仓库依赖 `paul`，先执行接口生成脚本；默认脚本为 `npm run api`，若仓库实际脚本名不同则按仓库事实修正；若未依赖 `paul` 则忽略。

## 标准顺序

1. `requirement-intake`
2. `iteration-planner`
3. 人工确认
4. `platform-sync`
5. 每个 iteration：`repo-preparer` -> 可选 `api-contract-checker` -> `frontend-implementer` -> `quality-gate`
6. 可选 `pr-release-assistant`

## 输出格式

在编排时，使用以下纯文本标题进行归纳：

- `Current Step`
- `Why This Step`
- `Expected Input`
- `Expected Output`
- `Next Step`

如果被确认节点阻塞，先给出推荐默认选项。

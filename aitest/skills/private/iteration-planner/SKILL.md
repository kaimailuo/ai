---
name: iteration-planner
description: 用于将结构化的前端需求草稿拆分为本项目的迭代计划。适用于 requirementDraft 和 frontendApps 已存在，且流程需要为每个 app 生成一个前端迭代计划，并在 platform sync 前等待用户确认的场景。 Keywords: iteration planner requirement draft app plan
---

# 迭代规划器

创建易于确认且可安全交给 platform sync 的迭代计划。

## 先读取

- `../../../contracts/skills/iteration-planner.schema.json`
- `../../../contracts/examples/skills/iteration-planner/input.json`
- `../../../contracts/examples/skills/iteration-planner/output-success.json`
- `../../../docs/frontend-ai-orchestrator-run-example.md`

## 规划规则

- 一个 frontend app 对应一个 iteration plan。
- 不要虚构真实分支名；只设置 `suggestedBaseBranch`。
- 让任务项保持为简短的动作短语。
- 除非仓库 profile 或用户另有说明，否则优先使用 `master`。
- 将跨团队不确定性放入 `audit.summary` 或下游确认节点，不要伪装成确定事实。

## 输出约束

- 严格遵循 schema 输出。
- 默认成功交接使用 `nextAction=platform_sync`。
- 通常设置 `humanConfirmationRequired=true`，因为计划确认是此流程中的必经节点。

---
name: pr-release-assistant
description: 用于处理本项目代码通过质量门禁后的最终交付步骤。适用于需要按指定 schema 执行 PR 草稿生成、推送执行或 dev/qa 发布触发的场景。 Keywords: PR release draft push dev qa
---

# PR 发布助手

在代码已经完成校验后，处理最终交付步骤。

## 先读取

- `../../../contracts/skills/pr-release-assistant.schema.json`
- `../../../contracts/examples/skills/pr-release-assistant/draft-input.json`
- `../../../contracts/examples/skills/pr-release-assistant/draft-output.json`
- `../../../contracts/examples/skills/pr-release-assistant/execute-push-input.json`
- `../../../contracts/examples/skills/pr-release-assistant/release-dev-input.json`
- `../../../contracts/examples/skills/pr-release-assistant/release-qa-input.json`
- `../../../docs/frontend-ai-orchestrator-run-example.md`

## 支持模式

- `draft`
  - 生成 commit message、PR 标题、PR 摘要和发布建议
- `execute_push`
  - 推送已准备好的分支并创建 PR 或 MR
- `release_dev`
  - 触发 dev 发布
- `release_qa`
  - 触发 qa 发布

## 必须遵守

- 严格遵守各模式对应的 schema 规则。
- 在 `quality-gate` 通过之前，不要执行本技能。
- 在 `draft` 模式下，不要伪造 PR URL 或 pipeline ID。
- 在 `execute_push` 模式下，如果可获得真实 PR URL 就返回；否则明确失败。
- 在发布模式下，把平台动作视为真实外部操作，不要假定已成功。

## 输出约束

- 严格遵循 schema 输出。
- 让 `nextAction` 与当前模式保持一致。
- 将重要外部引用放入 `audit.artifacts`。

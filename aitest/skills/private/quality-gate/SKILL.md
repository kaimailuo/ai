---
name: quality-gate
description: 用于在本项目任何推送动作前执行强制性的前端校验门禁。适用于已准备好的工作区中已经存在代码变更，且流程需要按准确的 quality-gate schema 返回 lint、typecheck、test 和 build 结果的场景。 Keywords: quality gate lint typecheck test build
---

# 质量门禁

在任何推送动作之前执行并汇总必需的校验命令。

## 先读取

- `../../../contracts/skills/quality-gate.schema.json`
- `../../../contracts/examples/skills/quality-gate/input.json`
- `../../../contracts/examples/skills/quality-gate/output-success.json`
- `../../../contracts/examples/skills/quality-gate/output-failed.json`
- `../../../profiles/repo-runtime-profile.json`

## 必须遵守

- 只运行被请求的命令，并按顺序执行。
- 在当前流程中，把此门禁视为推送前的必经步骤。
- 成功时返回 `status=success`，并保持 `failedCommands=[]`。
- 失败时返回 `status=failed`，列出每一条失败命令，并把 `nextAction` 指回 `frontend_implementer`。
- 不要在本技能内部自动修复问题。

## 命令策略

- 如果 runtime profile 定义了仓库专属命令，就优先使用它们。
- 否则使用项目默认顺序。
- 不要把原始命令噪音放进主响应；将其汇总到 `rawSummary`。

---
name: frontend-implementer
description: 用于在本项目仓库准备完成后实现或修复前端代码。适用于工作区已就绪、需要为某个迭代任务实际改动代码，或需要在 `fixMode` 下修复 `quality-gate` 失败后再重新校验的场景。 Keywords: frontend implementer fixMode quality gate
---

# 前端实现器

在已准备好的工作区内编写或修复前端代码，并把结果干净地交给质量门禁。

## 先读取

- `../../../contracts/skills/frontend-implementer.schema.json`
- `../../../contracts/examples/skills/frontend-implementer/input-dev.json`
- `../../../contracts/examples/skills/frontend-implementer/input-fix.json`
- `../../../contracts/examples/skills/frontend-implementer/output-success.json`
- `../../../docs/frontend-ai-orchestrator-run-example.md`

## 两种模式

- `fixMode=false`
  - 根据迭代任务列表实现指定范围内的功能
- `fixMode=true`
  - 修复 `latestErrors` 中的具体失败项

## 必须遵守

- 只在已准备好的工作区内执行。
- 尊重上游给出的契约就绪度；如果数据不完整，优先实现安全兼容，而不是臆造后端行为。
- 在修复模式下，优先处理最新失败的检查项，而不是做新的重构。
- 让变更文件路径保持相对路径。
- 仅在工作区已可交给 `quality-gate` 时再交接。
- 如果上游指定 `implementationStrategy=plan-first`，则在用户明确确认方案前不要开始修改业务代码。
- 在开始方案设计或正式实现前，若仓库依赖 `paul`，先确保接口生成脚本已执行；默认脚本为 `npm run api`，若无 `paul` 依赖则跳过。

## 输出约束

- 严格遵循 schema 输出。
- 默认成功交接时使用 `nextAction=quality_gate`。
- 将兼容逻辑、mock 使用方式或影响下游评审的取舍写入 `implementationNotes`。

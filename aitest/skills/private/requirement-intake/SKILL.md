---
name: requirement-intake
description: 用于将产品需求文档解析为本项目结构化的前端需求草稿。适用于输入为语雀、飞书或原始文本需求，且流程需要按 frontend orchestrator 使用的准确 schema 产出 requirementDraft、frontendApps、apiDependencies 和 risks 的场景。 Keywords: requirement intake Yuque Feishu frontend draft
---

# 需求接入

仅产出结构化需求接入结果，不输出额外内容。

## 先读取

- `../../../contracts/skills/requirement-intake.schema.json`
- `../../../contracts/examples/skills/requirement-intake/input-yuque.json`
- `../../../contracts/examples/skills/requirement-intake/output-success.json`
- `../../../docs/frontend-ai-orchestrator-run-example.md`

## 必须遵守

- 只提取与前端相关的范围。
- 将输入统一规范为 `requirementDraft`、`frontendApps`、`apiDependencies` 和 `risks`。
- 严格使用 schema 中的 `sourceType` 规则。
- 如果文档无法读取，就直接失败，不要猜测。
- 如果 app 范围存在歧义，就把歧义保留在 `risks` 中，而不是虚构确定结论。

## 提取启发式

- `frontendApps`: 只包含明确的前端应用或终端。
- `apiDependencies`: 已知时统一格式为 `METHOD /path`。
- `risks`: 包含接口细节缺失、app 范围歧义、日期缺失或依赖后端确认等风险。

## 输出约束

- 严格遵循 `#/$defs/output`。
- 默认成功交接使用 `nextAction=iteration_planner`。
- 保持 `audit.summary` 简短且客观。

---
name: api-contract-checker
description: 用于检查本项目的前端 API 契约就绪度。适用于某个已准备好的迭代已经具备 appKey、workspace 和 API 依赖线索，且在继续实现前需要按结构化结果判断接口支持为 ready、partial 或 missing 的场景。 Keywords: API contract readiness ready partial missing
---

# API 契约检查器

评估在当前已知 API 契约下，前端工作是否可以继续。

## 先读取

- `../../../contracts/skills/api-contract-checker.schema.json`
- `../../../contracts/examples/skills/api-contract-checker/input.json`
- `../../../contracts/examples/skills/api-contract-checker/output-needs-confirmation.json`
- `../../../docs/frontend-ai-orchestrator-run-example.md`

## 必须遵守

- 优先使用现有文档、mock 和 schema 线索。
- 只在 `ready`、`partial` 或 `missing` 之间做判断。
- 如果某个 API 尚未确认，就把它保留在 `missingApis` 中，不要假设其结构。
- 如果可以使用 mock 或回退方案，就写入 `fallbackPlan`。
- 如果不确定性足够关键，就返回 `status=needs_confirmation`，并保持 `humanConfirmationRequired=true`。

## scripts

- 优先复用 `./scripts/` 下已固化的契约检查脚本，不要在 skill 内重复手写临时扫描逻辑。
- 分阶段脚本顺序：`normalize_dependencies.py` -> `inspect_workspace_contracts.py` -> `evaluate_contract_status.py`
- 若流程是标准的契约就绪度判断，优先直接调用 `./scripts/check_api_contracts.py`
- 脚本输入输出约定见 `./scripts/README.md`

## 输出约束

- 严格遵循 schema 输出。
- 默认下游交接使用 `nextAction=frontend_implementer`。
- 将 `confirmedApis` 和 `missingApis` 统一规范为 `METHOD /path` 字符串。

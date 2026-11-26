# 前端自动化编排器 Skill JSON Schema

我把第一版 skill 契约拆成了实际可落地的 JSON Schema 文件，目录如下：

- `contracts/shared/common.schema.json`
- `contracts/skills/requirement-intake.schema.json`
- `contracts/skills/iteration-planner.schema.json`
- `contracts/skills/platform-sync.schema.json`
- `contracts/skills/repo-preparer.schema.json`
- `contracts/skills/api-contract-checker.schema.json`
- `contracts/skills/frontend-implementer.schema.json`
- `contracts/skills/quality-gate.schema.json`
- `contracts/skills/pr-release-assistant.schema.json`

## 1. 设计方式

每个 skill 文件都采用同一种组织方式：

- `#/$defs/input` 表示该 skill 的输入 schema
- `#/$defs/output` 表示该 skill 的输出 schema

共享枚举和通用响应壳放在：

- `contracts/shared/common.schema.json`

## 2. 共享定义里有什么

`contracts/shared/common.schema.json` 目前包含这些公共定义：

- `nonEmptyString`
- `nullableNonEmptyString`
- `httpUrl`
- `nullableHttpUrl`
- `repoUrl`
- `branchName`
- `appKey`
- `absolutePath`
- `relativeFilePath`
- `packageManager`
- `nodeVersion`
- `apiDependency`
- `mergeRequestUrl`
- `pipelineId`
- `releaseEnvironment`
- `skillStatus`
- `riskLevel`
- `sourceType`
- `contractStatus`
- `checkState`
- `commandName`
- `audit`
- `errorItem`
- `requirementDraft`
- `iterationPlan`
- `skillOutputEnvelope`
- `checkResults`

这样做的目的：

- 避免每个 skill 重复定义状态和响应壳
- 让不同 skill 的输出结构保持一致
- 后面新增 skill 时可以继续复用
- 把 URL、路径、repo、branch、PR 链接这些字段的校验集中收口

## 3. 每个 skill 的职责与 schema 对应

- `requirement-intake`
  - 输入：文档链接或原始文本
  - 输出：`requirementDraft`、`frontendApps`、`apiDependencies`、`risks`

- `iteration-planner`
  - 输入：结构化需求草案和前端应用列表
  - 输出：`iterationPlans`

- `platform-sync`
  - 输入：需求草案和迭代计划
  - 输出：`requirementId`、平台创建后的 `iterations`

- `repo-preparer`
  - 输入：repo、branch、baseBranch
  - 输出：`workspace`、依赖准备结果、是否需要 codegen

- `api-contract-checker`
  - 输入：appKey、workspace、接口依赖
  - 输出：`contractStatus`、`confirmedApis`、`missingApis`、`fallbackPlan`

- `frontend-implementer`
  - 输入：workspace、任务范围、是否 fix 模式
  - 输出：`changedFiles`、`implementationNotes`

- `quality-gate`
  - 输入：workspace、校验命令列表
  - 输出：`checks`、`failedCommands`、`rawSummary`

- `pr-release-assistant`
  - 输入：`mode`、需求/迭代上下文、改动文件、自检结果
  - 输出：`commitMessage`、`prDraft`、`prUrl`、`pipelineId`、`environment`

## 4. 严格化后的关键变化

这次我把 schema 从“可用草案”进一步收紧成了“更适合真实实现”的版本，主要有 4 类变化：

- URL、路径、repo、branch、appKey 都改成了共享强约束
  - 文档链接要求 `https://`
  - repo 要满足 `git@...` 或 `https://...git`
  - branch 不能出现明显非法格式
  - workspace 要求绝对路径

- `requirement-intake` 和 `frontend-implementer` 增加了条件约束
  - `sourceType=raw` 时强制 `rawText`
  - `sourceType=yuque/feishu` 时强制 `docUrl`
  - `fixMode=true` 时强制 `latestErrors`
  - `fixMode=false` 时强制 `taskScope`

- `quality-gate` 输出按结果拆分
  - 成功时只允许 `failedCommands=[]`
  - 失败时必须至少有一个失败命令

- `pr-release-assistant` 改成按 `mode` 拆分输入输出
  - `draft`
  - `execute_push`
  - `release_dev`
  - `release_qa`

这样做的好处是：

- 编排器在恢复动作时更容易校验上下文是否合法
- 后面接真实实现时，更不容易出现“字段存在但语义错误”的情况
- 不同 mode 下的 `pr-release-assistant` 不会再共用一套过于宽松的结构

## 5. 推荐用法

如果你后面要接真正的校验器，可以按这种方式引用：

```text
contracts/skills/requirement-intake.schema.json#/$defs/input
contracts/skills/requirement-intake.schema.json#/$defs/output
```

对其他 skill 也是一样。

## 6. `pr-release-assistant` 的 mode 拆分

当前它已经不是“一个宽松输入 + 一个宽松输出”，而是：

- `draftInput` / `draftOutput`
- `executePushInput` / `executePushOutput`
- `releaseDevInput` / `releaseDevOutput`
- `releaseQaInput` / `releaseQaOutput`

统一入口仍然是：

- `contracts/skills/pr-release-assistant.schema.json#/$defs/input`
- `contracts/skills/pr-release-assistant.schema.json#/$defs/output`

但内部已经通过 `oneOf` 做了 mode 级拆分。

如果你后面想继续做更强校验，还可以把这 4 组 mode 再单独拆成 4 个独立文件。

## 7. 示例 payload 目录

为了方便联调和测试，我另外补了一套示例 JSON，放在：

- `contracts/examples/skills/requirement-intake/`
- `contracts/examples/skills/iteration-planner/`
- `contracts/examples/skills/platform-sync/`
- `contracts/examples/skills/repo-preparer/`
- `contracts/examples/skills/api-contract-checker/`
- `contracts/examples/skills/frontend-implementer/`
- `contracts/examples/skills/quality-gate/`
- `contracts/examples/skills/pr-release-assistant/`

这些示例覆盖了目前最常见的几类场景：

- 正常输入与正常输出
- `api-contract-checker` 的 `needs_confirmation` 输出
- `frontend-implementer` 的普通开发模式和 fix 模式输入
- `quality-gate` 的成功输出和失败输出
- `pr-release-assistant` 四种 mode 的输入输出

如果你后面要做：

- 单元测试
- contract test
- e2e 模拟请求
- skill mock server

这批示例文件可以直接拿来做 fixture。

## 8. 这版 schema 的定位

这是一版“更适合进入实现阶段”的严格草案，还不是终版协议。

它已经满足：

- skill 间输入输出结构化
- 编排器可以基于 `status`、`nextAction`、`humanConfirmationRequired` 做路由
- 公共字段可以复用，不会散乱
- mode 敏感的 skill 已经能区分不同上下文
- 常见字段已经有比较明确的格式约束

后续最可能继续补的两类内容是：

- 根据真实平台字段，把 `platform-sync` 的输入输出再贴近真实接口
- 为不同 skill 增加失败态和边界态 fixture，方便联调和测试

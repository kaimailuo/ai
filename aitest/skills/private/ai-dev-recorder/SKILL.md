---
name: ai-dev-recorder
description: "用于在本仓库按 V2 规则记录 AI 开发过程。适用于一次任务结束且存在非 docs/ai-dev/** 文件改动时，需要把来源输入、文档待办、实现动作、结果与下一步写入模块月度日志并更新索引的场景。 Keywords: ai dev log module monthly index recorder"
---

# AI 开发记录器

## 概述

在一次开发任务结束后，按 V2 规则把“来源输入 + 文档待办 + 实现动作 + 结果 + 下一步”记录到模块月度日志，并同步 `INDEX`。

## 先读取

- `../../../docs/ai-dev-recording.md`
- `./assets/templates/index.md.tmpl`
- `./assets/templates/module-month.md.tmpl`
- `../../../docs/ai-dev/INDEX.md`（不存在则按模板创建）

## 触发判定

先检查本次任务改动文件列表：

- 若没有任何文件改动：不记录。
- 若仅改动 `docs/ai-dev/**`：不记录。
- 若存在任意非 `docs/ai-dev/**` 改动：执行记录。

## 记录流程

1. 确认 `module` 名称（小写短横线）。若用户未给出，按任务主题推断；无法推断时使用 `general`。
2. 计算月度文件路径：`docs/ai-dev/modules/<module>.<YYYY-MM>.md`。
3. 若 `docs/ai-dev/INDEX.md` 不存在，按 `assets/templates/index.md.tmpl` 创建。
4. 若月度文件不存在，按 `assets/templates/module-month.md.tmpl` 生成首个骨架（替换占位符后写入）。
5. 若月度文件已存在，仅追加新会话段落，不覆盖历史。
6. 追加一条会话记录，字段必须完整：
   - `来源输入`（支持 `url` / `md` / `text`）
   - `从来源得到的待办`
   - `实现动作`（含时间和文件路径）
   - `结果`（状态、改动文件、验证）
   - `下一步`
7. 若来源类型为 `text`，只写提炼要点，不写原始长文本。
8. 更新 `docs/ai-dev/INDEX.md` 对应模块行：
   - 模块名
   - 本月文件路径
   - 最近更新时间
   - 本月累计记录条数

## 输出要求

- 完成记录后，返回实际更新的文件路径列表。
- 若未触发记录，返回“未记录”的原因（无改动或仅改动 `docs/ai-dev/**`）。
- 不修改本技能以外的流程配置，不引入额外 schema、状态机或 CI 规则。

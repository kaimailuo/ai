# 项目级 OpenCode 指引

本项目已把 UZI-Skill 安装在项目目录内，禁止把它安装或复制到 opencode 全局目录。

## UZI-Skill 本地路径

- 仓库路径：`.opencode/UZI-Skill`
- Python 虚拟环境：`.opencode/UZI-Skill/.venv`
- Playwright 浏览器：`.opencode/UZI-Skill/.playwright-browsers`
- Skills 路径：`.opencode/UZI-Skill/skills`

## 运行规则

运行 UZI-Skill 时，优先使用项目内虚拟环境：

```bash
PLAYWRIGHT_BROWSERS_PATH=".opencode/UZI-Skill/.playwright-browsers" \
  .opencode/UZI-Skill/.venv/bin/python .opencode/UZI-Skill/run.py <股票名称或代码> --no-browser
```

如需进入 UZI-Skill 仓库目录运行：

```bash
cd .opencode/UZI-Skill
PLAYWRIGHT_BROWSERS_PATH=".playwright-browsers" .venv/bin/python run.py <股票名称或代码> --no-browser
```

不要使用 `/plugin marketplace add`、`/plugin install` 或写入 `~/.config/opencode` 的方式安装 UZI-Skill。

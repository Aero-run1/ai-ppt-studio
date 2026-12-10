# 参与贡献

欢迎 fork、提 issue、发 pull request。

## 本地开发

```powershell
# Python 版（命令行 / 本地网页）
python -m pip install python-pptx
python -m unittest discover -s tests -v
python -m ai_ppt.cli --topic "测试主题" --out output/check.pptx --provider offline
python -m ai_ppt.web --port 8000

# 纯前端版（公网站点）
python -m http.server 8080 --directory static-site
```

## 分支与提交

- 分支命名：`feat/短描述`、`fix/短描述`、`docs/短描述`
- 提交信息：`feat: 新增图片版式`、`fix: 修复目录页码错位`
- 一次 PR 只做一件事，避免顺带重构

## PR 要求

1. 说明改了什么、为什么改；
2. 附上验证命令和真实输出（测试通过、生成样例）；
3. 涉及页面的改动附截图；
4. 不得引入 AGPL / GPL 代码；第三方资源必须保留许可证文件；
5. 不提交 `output/`、`.env`、`node_modules` 等本地产物。

## 目录约定

| 目录 | 作用 |
|------|------|
| `ai_ppt/` | Python 生成链路（契约、Provider、渲染） |
| `static-site/` | 纯前端版本，合并到 `main` 后自动部署 |
| `tests/` | 回归测试 |
| `docs/` | 架构逆向报告、技术选型、评审记录 |
| `team/` | 角色说明与 Agent 技能 |

## 合并后的发布

`main` 分支更新后，GitHub Actions 会自动把 `static-site/` 发布到 GitHub Pages，无需手动操作。

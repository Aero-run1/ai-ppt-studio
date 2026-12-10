# AI PPT Studio 总导航

## 30 秒上手

```powershell
cd e:\ppt\ai-ppt-studio
python -m ai_ppt.cli --topic "AI 自动化制作 PPT" --out output/demo.pptx --slides 8 --provider offline
```

产物 `output/demo.pptx` 可直接用 PowerPoint / WPS 打开并继续编辑。

## 目录导航

| 位置 | 内容 |
|------|------|
| `ai_ppt/models.py` | 领域契约，所有层的唯一交换格式 |
| `ai_ppt/theme.py` | 主题 Token（颜色、字体） |
| `ai_ppt/llm/` | 在线 Provider（OpenAI 兼容）与离线降级 |
| `ai_ppt/outline.py` | 大纲编排与降级策略 |
| `ai_ppt/render/` | 唯一依赖 python-pptx 的渲染层 |
| `ai_ppt/pipeline.py` | topic → DeckSpec → pptx 的编排入口 |
| `docs/reverse-engineering/` | 6 个开源项目的架构逆向报告 |
| `docs/tech-selection.md` | 技术选型结论与放弃理由 |
| `docs/reviews/` | 圆桌评审记录与完整整改方案 |
| `team/` | 团队章程、角色说明书、Agent 技能包 |
| `team/skills/` | 5 个技能真实文件（`.trae/skills/` 为目录联接） |
| `tests/` | 链路回归测试 |
| `output/` | 生成的 pptx |

## 架构决策日志

| 编号 | 决策 | 理由 | 代价 |
|------|------|------|------|
| D1 | 层间只传 `DeckSpec` / `SlideSpec` | 契约唯一，替换生成方式或渲染后端时互不影响 | 新增能力要先改契约 |
| D2 | 只有 `render/` 允许 import `pptx` | 渲染细节不外泄，后续可加 HTML 渲染器 | 渲染层需要自己封装绘图工具 |
| D3 | 在线生成失败显式降级到 offline | 无 Key、断网、模型抽风时链路仍可用 | 离线文案质量有限 |
| D4 | 颜色字体全部来自 `Theme` | 换肤只改一处，视觉一致可验收 | 自由度受 Token 约束 |
| D5 | 排除 PPTist（AGPL-3） | 许可策略不允许代码级复用 | 少了最完整的 Web 编辑器参考 |
| D6 | HTTP 只用标准库 `urllib` | 减少依赖，部署简单 | 没有自动重试与连接池 |

## 二次开发索引

| 我要做的事 | 改哪里 | 需要同步 |
|------------|--------|----------|
| 新增版式 | `models.Layout` → `render/pptx_renderer.py` 的 `_layout_*` → `_LAYOUTS` | LLM 提示词、`SlideSpec` 字段 |
| 新增主题 | `theme.THEMES` | `cli.THEMES` |
| 改文案风格 | `llm/openai_compat.py` 的 `_SYSTEM_PROMPT` | 无 |
| 换模型供应商 | 实现 `llm/base.OutlineProvider` | `llm/__init__.get_provider` |
| 改离线结构 | `llm/offline.py` 的模板池 | 无 |
| 接 Web 服务 | 调用 `pipeline.run()` | 无状态，可并发 |
| 加 HTML 预览 | 新增 `render/html_renderer.py`，消费同一个 `DeckSpec` | 不改上游 |
| 加图片/图表 | `SlideSpec` 加字段 → 新 `_layout_*` | 提示词与测试 |

## 逆向报告索引

| 报告 | 最值得借鉴的一点 | 许可证 |
|------|------------------|--------|
| [pptxgenjs.md](reverse-engineering/pptxgenjs.md) | IR 与 XML 序列化分离，`ISlideObject` 收敛所有元素后再单点分派 | MIT |
| [python-pptx.md](reverse-engineering/python-pptx.md) | 声明式 oxml schema 保证 OOXML 元素顺序；未知 part 原样搬运 | MIT |
| [power-pptx.md](reverse-engineering/power-pptx.md) | spec 作为编译单元：白名单校验 + 带路径的错误 + `layout → recipe` 注册表 | MIT |
| [slidev.md](reverse-engineering/slidev.md) | 源模型与渲染模型分离；layout 是「名字 + 目录约定」，未知自动回退 | MIT |
| [reveal-js.md](reverse-engineering/reveal-js.md) | DOM 即唯一状态源，控制器按统一协议投影状态；插件生命周期明确 | MIT |
| [marp.md](reverse-engineering/marp.md) | 指令单点解析、双通道应用；导出按能力分层，图片版只做兜底 | MIT |

## 设计规则（外部技能借鉴）

| 规则 | 来源 | 落点 |
|------|------|------|
| 先定页型：封面 / 目录 / 章节 / 内容 / 表格 / 收尾，内容页再分叙述、对比、数据、引用 | pptx-plugin 系列（部分为专有许可，仅提炼原则） | `team/skills/ppt-architect`、`offline.py` |
| 不连续三页同版式；项目符号两页后插入对比页 | 同上 | `_COLUMN_FILLERS`、`generator.js`、`test_design_rules` |
| 关键数字用大数字页，不写成项目符号 | 同上 | `Layout.KPI`、`_layout_kpi`、`static-site/generator.js` |
| 标题下不加装饰横线，用留白与字号对比建立层级 | 同上 | 两套渲染器 |
| 正文、图注不加粗，粗体只给标题 | 同上 | 两套渲染器 |
| 右下角圆形页码徽章，只显示当前页，封面不显示 | 同上 | `_page_badge` |
| 长标题自动降字号，避免压住正文 | 同上 | `_fit_size` |
| QA 以找 bug 为目标，扫描占位文案，至少完成一轮修复验证 | 同上 + ppt-master（MIT） | `team/skills/ppt-qa`、`test_design_rules` |
| 路由式流程、单一权威文档、阻塞门禁 | ppt-master（MIT） | `team/README.md` 的两种协作模式 |

> 标注专有许可的技能包只借鉴设计原则，不复制其文字、模板或代码。

## 质量门禁

```powershell
python -m unittest discover -s tests -v
python -m ai_ppt.cli --topic "验证主题" --out output/check.pptx --slides 6 --provider offline
```

两项都通过才算改完。验收细则见 `team/skills/ppt-qa/SKILL.md`。

## 圆桌评审机制

出片后、对外前，用 `ppt-panel` 组织六个角色互怼：

1. 使用者先逐页吐槽真实体验；
2. 挑刺者放大缺陷并定级 P0/P1/P2；
3. 架构师、视觉设计师、工程师逐条回应根因与代价；
4. 主持人裁决并输出带负责人与验收标准的完整方案。

示例记录见 [reviews/2026-12-10-demo-panel.md](reviews/2026-12-10-demo-panel.md)。

## 下一步（按优先级）

1. 模板导入：读取已有 pptx 的母版与配色，套用到 `DeckSpec`。
2. 图片与图表版式：先做单图页与柱状图页。
3. HTML 预览渲染器：同一份 `DeckSpec` 输出网页版。
4. 批量生成：一次输入多份主题，输出多份 pptx。

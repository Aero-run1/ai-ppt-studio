---
name: ppt-deck-engineer
description: 在 ai-ppt-studio 中实现或修改 PPT 生成链路，包括契约、Provider、渲染版式与 CLI。当用户要改生成逻辑、新增版式实现、接入模型或修复渲染问题时使用。不用于视觉方案设计与出片验收。
---

# PPT 生成链路实现

## 分层铁律

- 只有 `ai_ppt/render/` 允许 import `pptx`。其他层出现 `from pptx` 视为违规。
- 层间只传 `DeckSpec` / `SlideSpec`，不传裸 dict 或第三方对象。
- 颜色只能来自 `Theme`，字体只能来自 `Theme` 字段。
- 外部输入（LLM JSON）只在 `models.py` 收敛一次，渲染层不做兜底校验。

## 改动地图

| 需求 | 改哪里 |
|------|--------|
| 新增版式 | `models.Layout` → `render/pptx_renderer.py` 新增 `_layout_*` → 注册 `_LAYOUTS` → 同步 LLM 提示词 |
| 新增主题 | `theme.THEMES` → `cli.THEMES` |
| 换模型供应商 | 实现 `llm/base.OutlineProvider` → `llm/__init__.get_provider` 注册 |
| 调整大纲策略 | `llm/offline.py`（降级路径）或 `llm/openai_compat.py` 的 system prompt |
| 改流程编排 | `outline.build_deck` / `pipeline.run` |

## 实现约束

- 新增版式必须有降级：字段缺失时渲染占位文案，不抛异常。
- 任何在线依赖必须可降级到 `OfflineProvider`，并在返回值里体现实际 provider。
- 文本一律走 `_textbox` / `_bullets` / `_style_cell`，不要各处重复设置字体。
- 中文字体必须同时设置 `a:latin` 与 `a:ea`（见 `_apply_font`）。
- 内容页标题用 `_fit_size` 按长度降字号，不允许换行压住正文。
- 不在标题下方加装饰横线，用留白与字号对比建立层级。
- 页码用 `_page_badge` 圆形徽章，只显示当前页；封面不显示。
- 新增 `kpi` 版式时同步 `models.SlideSpec.stats`、提示词和两套渲染器。

## 验证命令

```powershell
cd e:\ppt\ai-ppt-studio
python -m unittest discover -s tests -v
python -m ai_ppt.cli --topic "验证主题" --out output/check.pptx --slides 6 --provider offline
```

## 常见坑

- `Inches()` 相乘结果是 int（EMU），传给 `add_table` 可直接用，但除法后要 `int()`。
- 表格列宽用 `int(table_w / column_count)`，否则可能触发 float 报错。
- 页脚坐标固定在 `SLIDE_H - 0.55in`，新增版式不要占用该区域。
- 修改 `SlideSpec` 字段后，同步更新 `to_dict` 与 `from_dict`，否则序列化丢字段。

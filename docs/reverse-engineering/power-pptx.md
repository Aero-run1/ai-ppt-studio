# power-pptx 架构逆向报告

> 分析对象：`e:\ppt\power-pptx` v2.16.1（源码在 `src/power_pptx`，MIT License，版权 Steve Canny 2013 + Daniel Halwell 2026，见 `LICENSE`）；分析目的：摸清这个 python-pptx fork 为"AI/JSON 规格驱动生成"补了哪些层，哪些设计值得搬进 ai-ppt-studio。

## 1. 一句话定位

python-pptx 1.0.2 的活跃 fork（2.0 起顶层包名从 `pptx` 改成 `power_pptx`，可与上游并存），在原有 OPC/oxml 代理层之上加了一整层"设计令牌 + 整页配方 + JSON spec 编译器 + 可度量的版面体检"，卖点是"生成出来的版面物理上正确"。

## 2. 模块边界（相对 python-pptx 的增量）

| 目录/文件 | 职责 | 关键符号 |
|---|---|---|
| `src/power_pptx/compose/from_spec.py` | JSON/YAML → deck 的编译器（96KB）：键白名单、逐键类型校验、定位错误、safe 模式 | `from_spec`、`from_yaml`、`SpecError`、`_Context`、`_RECIPE_LAYOUTS`、`_KEY_VALIDATORS` |
| `src/power_pptx/design/recipes.py` | 12 个整页配方（title/bullet/kpi/chart/table/code/timeline/comparison/figure…，123KB） | `title_slide`、`kpi_slide`、`chart_slide`、`_fit_pt`、`_legible` |
| `src/power_pptx/design/tokens.py` | 设计令牌（palette/typography/radii/shadows/spacings）+ 预设 + 四层合并 | `DesignTokens`、`TypographyToken`、`_PRESETS` |
| `src/power_pptx/design/` 其余 | 版式原语、组件、样式门面 | `Grid`、`Stack`（`layout.py`）、`add_kpi_card`（`components.py`）、`ShapeStyle`（`style.py`） |
| `src/power_pptx/compose/from_html.py`·`_hybrid.py` | HTML 区段浏览器截图入页 / 混合原生对象 | `from_html`、`capture_html` |
| `src/power_pptx/compose/_slide_importer.py`·`_template_applier.py` | 跨 deck 复制单页、按模板整体换皮 | `import_slide`、`apply_template` |
| `src/power_pptx/lint.py` | 版面体检（溢出/出界/碰撞/低对比/最小字号…） | `SlideLintReport`、`TextOverflow`、`OffSlide`、`ShapeCollision`、`lint_slide` |
| `src/power_pptx/validation.py`·`_schema.py`·`schemas/*.xsd` | ISO 29500 XSD 校验与两次保存的一致性比对 | `iter_schema_violations`、`roundtrip_changes` |
| `src/power_pptx/skill/` | 随包分发的"给 Agent 看"的使用手册 | `SKILL.md`、`references/*.md`、`__main__.py` |

## 3. 核心数据模型

底层四层与 python-pptx 完全同构（`oxml/` 目录、`xmlchemy.py`、`opc/`、`parts/` 逐文件对应，`oxml/__init__.py` 只是把解析器收紧为不加载 DTD/不联网），所以不重复描述。真正新增的是模型之上的三套并行表达：

1. 低层 shape API（`add_shape/add_textbox`，与上游一致）；
2. `DesignTokens` + recipes（语义版式：给内容，版式自己算几何）；
3. JSON spec（recipes 的序列化形式）。

三者单向：spec → recipe → shapes → oxml，**未发现**把 pptx 反解析回 spec 的能力。spec 的路由核心是 `_RECIPE_LAYOUTS: {layout 名: (recipe 函数名, 必填键)}`（`compose/from_spec.py:454-470`），执行时 `getattr(_recipes, recipe_name)`（`:1211`）动态取函数。

## 4. 生成流水线（调用链）

`from_spec(spec)`（`:229`）→ `_validate_spec_keys`（白名单 + did-you-mean）→ `_interpolate_spec`（`{{var}}`，仅当声明了 vars 才启用，`:2383`）→ `_open_template` → `_resolve_tokens`（preset/yaml/inline/overrides 四层）→ `_apply_slide_size`（可选，含 `_rescale_template_geometry`）→ 逐页 `_add_slide`（`:596`）→ `_build_slide`（`:670`）：命中 `_RECIPE_LAYOUTS` 走 `_add_recipe_slide`（校验必填键与值形状后 `**kwargs` 转发给 recipe），否则 `_add_legacy_slide`（填占位符）→ `_add_spec_shapes`（`:1510`，叠加图形与 `lint_group`/`allow_overlap_with`）→ 可选 `_run_lint`。

质量闭环：`slide.lint()`（`slide.py:579`）→ `lint_slide`；`prs.lint_on_save="raise"` 在 `save()` 前拦截（`presentation.py:68-134`）；`render_slide_thumbnails`（`render.py:442`）调 soffice 出图；`iter_schema_violations`（`_schema.py:565`）用随包 XSD 兜底。

## 5. 值得抄走的优秀设计

1. spec 是编译单元，错误带位置：`SpecError` 带 `path` 字段（`from_spec.py:90-108`），消息形如 `slides[2].kpis[0]: ...`。LLM 拿到就能定点重试。新项目：所有 AI 输出的校验错误统一成 `{path, code, message}`。
2. 白名单 + did-you-mean：`_VALID_TOP_KEYS`、`_validate_slide_keys`、`_did_you_mean`（`:473`）明确"拼错的键不许静默丢弃"。新项目：schema 校验拒绝未知字段并给候选。
3. 不可信输入的安全模式：`_Context.resolve_file`（`:118`）要求路径（含符号链接解析后）落在 `base_dir` 内，HTML/Plotly 捕获断网，且 spec 永远不能指定 `browser_path`。新项目：渲染入口默认按不可信输入设计。
4. 样式与内容分离：`DesignTokens`（`design/tokens.py:163`）+ 12 个 recipe，一页只声明内容；换肤只换 token。附带 `_legible`/`_contrast` 自动挑可读色。新项目先定 token，再写版式函数，spec 里不出现像素/字号。
5. 可度量版式原语：`BBox`（`geometry.py:40`）、`Grid`/`Stack`（`design/layout.py:90`、`:251`）消除手算 EMU；recipe 内部用 Pillow 度量后再缩字号（`_fit_pt`）。几何恰是 AI 最容易算错的部分。
6. 质量可回归：`lint`（`lint.py:646` 的报告类）+ XSD 校验 + `roundtrip_changes`（`validation.py:162`）组成 CI 门禁。新项目照搬"生成即校验"。

## 6. 扩展点与二次开发入口

- 新版式：在 `design/recipes.py` 写 `prs → slide` 的函数，再到 `from_spec.py:454` 的 `_RECIPE_LAYOUTS` 注册 `(函数名, 必填键)`，spec 层零改动。
- 新 spec 字段：在 `_KEY_VALIDATORS`（`:1134`）加校验器；同名不同义用 `_LAYOUT_VALIDATORS`（`:1168`）；涉及文件的放 `_FILE_VALIDATORS`（`:1175`）。
- 新主题预设：`design/tokens.py:992` 的 `_PRESETS`。
- 模板机制：`Presentation.apply_template`（`presentation.py:374`）按 `cSld name` → layout `type` → 首个版式的优先级匹配并替换母版，内置模板 `templates/default.pptx`。
- Agent 适配：`skill/SKILL.md` + `references/*.md` 随包安装（`skill/__main__.py`）。
- 底层仍无插件钩子，扩展= 改源码。

## 7. 已知局限与坑

- 仍是一次性内存模型：`from_spec` 整本构建，未发现流式/增量生成或 async 接口。
- 版式靠启发式：大量 `_fit_*`、`_line_count`（recipes.py 123KB），字体缺失时退化估算；跨平台一致性依赖字体。
- HTML 捕获即图片：不可编辑，lint 也看不到图内文字（`skill/SKILL.md` 自述）。
- 外部依赖重：`render` 需 LibreOffice/soffice，HTML 需 playwright chromium（`pyproject.toml` optional-dependencies）。
- 门槛高于上游：Python>=3.10、Pillow>=10.3、lxml>=4.9（python-pptx 为 py3.8、Pillow 3.3.2）。
- 模板匹配是"名字/类型/兜底"，未发现几何兼容性检查；换皮后仍需 lint。

## 8. 对本项目的移植清单

1. 直接以 power-pptx 作渲染层（而非 python-pptx），`fit_text`/`lint`/`BBox`/tokens 不必自研。
2. LLM 输出对齐 `from_spec` 的 spec 结构（`layout/title/kpis/series/columns…`），复用其"白名单 + 定位错误"语义。
3. 自建 compose 时保留 `layout → recipe 函数` 注册表分派，新增版式不动核心。
4. 品牌皮走 `apply_template`，AI 只产出内容与 layout 名，模板固定放在 templates/。
5. 门禁：`lint_on_save="raise"` + `iter_schema_violations` + `roundtrip_changes` 三条一起上。

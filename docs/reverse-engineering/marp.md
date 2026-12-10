# Marp 架构逆向报告

> 分析对象：`e:\ppt\marp` 为官网入口仓库，只有 `website/`；实现分属独立仓库，已分别克隆到 `e:\ppt\marpit`（3.2.3）、`e:\ppt\marp-core`（5.0.2）、`e:\ppt\marp-cli`（4.5.1），均 MIT。下文路径均相对这三个仓库根目录。分析目的：为 ai-ppt-studio 提取 Markdown→多格式导出管线。

## 1. 一句话定位

Marpit 把 Markdown 编译成带 `data-*` 与 CSS 变量的 section token，Marp Core 叠加主题、数学与自动缩放，Marp CLI 用模板生成 HTML，再借浏览器或 LibreOffice 导出 PDF/PNG/PPTX（`marpit/src/marpit.js:44-312`、`marp-core/src/marp.ts:32-101`、`marp-cli/src/converter.ts:121-267`）。

## 2. 模块边界

| 目录/文件 | 职责 | 关键符号 |
|---|---|---|
| `marpit/src/marpit.js` | 编译器核心 | `render`、`use`、`themeSet` |
| `marpit/src/markdown/slide.js` | 按 `hr` token 切页 | `split`、`wrapTokens` |
| `marpit/src/markdown/directives/` | YAML/注释指令 | `globals`、`locals`、`parse` |
| `marp-core/src/marp.ts` | 主题与插件装配 | `Marp extends Marpit`、`applyMarkdownItPlugins` |
| `marp-core/src/size/size.ts` | `size` 指令覆盖页面尺寸 | `markdown`、`definedSizes` |
| `marp-cli/src/converter.ts` | 导出调度 | `Converter`、`ConvertType`、`convertFileToPPTX` |
| `marp-cli/src/templates/index.ts` | 输出模板 | `bare`、`bespoke` |
| `marp-cli/src/browser/browser.ts` | 无头浏览器 | `Browser` |

## 3. 核心数据模型

- 输入只有 Markdown 字符串，输出 `RenderResult{html, css, comments}`（`marpit/src/marpit.js:222-228`）。
- 页 = token 流里的 `marpit_slide_open/close`，由顶层 `hr` token 分割，不是行正则（`marpit/src/markdown/slide.js:33-73`、`marpit/src/helpers/split.js:11-29`）。
- 页级语义先写入 `token.meta.marpitDirectives`，再统一变成 `data-*` 与 `--*` CSS 变量；`_` 前缀是只作用于当前页的 spot directive（`marpit/src/markdown/directives/parse.js:119-160`、`marpit/src/markdown/directives/apply.js:55-76`）。
- 全局指令为 `theme/style/headingDivider/lang`，局部为 `class/color/background*/header/footer/paginate`（`marpit/src/markdown/directives/directives.js:25-93`）。
- 备注 = 未被指令消费的 HTML 注释，按页收集到 `comments`（`marpit/src/markdown/comment.js:5-48`、`marpit/src/markdown/collect.js:18-60`）。
- Marp Core 用 `themeSet.metaType` 给主题增加 `auto-scaling/size` 元数据（`marp-core/src/marp.ts:69-77`）。

## 4. 渲染/导出流水线

1. `Marp` 构造时把 markdown-it 设为 commonmark，启用 table/linkify/strikethrough，注册 html/emoji/math/auto-scaling/size/script/slug 插件（`marp-core/src/marp.ts:37-101`）。
2. `Marpit.render` → `markdown.parse` → 装配好的 core ruler 依次处理 comment、style、slide、directives、header/footer、headingDivider、container、inlineSVG、image/background、fragment、collect 等阶段（`marpit/src/marpit.js:187-203`、`243-252`）。
3. `slide` 用顶层 `hr` 分 token；`fragment` 给列表项写 `data-marpit-fragment`，页写 `data-marpit-fragments`（`marpit/src/markdown/slide.js:36-72`、`marpit/src/markdown/fragment.js:28-48`）。
4. `renderStyle` 调 `themeSet.pack(theme)` 输出 CSS；`inlineSVG` 用主题宽高包 `<svg data-marpit-svg viewBox=...>`（`marpit/src/marpit.js:264-279`、`marpit/src/markdown/inline_svg.js:25-58`）。
5. CLI 用模板渲染 HTML：`bare` 供打印，`bespoke` 供演示，模板返回 `rendered.size/length/comments`（`marp-cli/src/templates/index.ts:57-123`）。
6. PDF/PNG 用 Puppeteer 打开 HTML，`page.pdf({preferCSSPageSize})` 或按视口截图；PPTX 默认把每页 PNG 作为整页背景写入 pptxgenjs（`marp-cli/src/converter.ts:333-365`、`563-604`）。
7. `--pptx-editable` 先把 PDF 交 LibreOffice `impress_pdf_import` 转 PPTX，并明确标记 experimental（`marp-cli/src/converter.ts:606-649`）。

## 5. 值得抄走的优秀设计

1. **解析与渲染同在 token 层**：Markdown 层扩展全部是 markdown-it core ruler 插件，页边界、指令、备注共享同一 AST（`marpit/src/marpit.js:187-203`）。好处是避免“切页后再二次解析”的语义漂移；Python 应使用 markdown-it-py token 流 + core rule，不要正则切页。
2. **指令单点解析、双通道应用**：`parse` 只写 meta，`apply` 同时写 `data-*` 和 CSS 变量（`marpit/src/markdown/directives/parse.js:119-160`、`marpit/src/markdown/directives/apply.js:55-76`）。HTML、CSS、导出器看到同一份语义；移植为 `SlideDirectives.to_attrs()` / `to_css_vars()`。
3. **主题是带元数据的 CSS 对象**：`ThemeSet` 的 `metaType` 支持 `size` 与 `auto-scaling`，`size` 指令只覆盖 section 宽高（`marp-core/src/marp.ts:69-77`、`marp-core/src/size/size.ts:74-96`）。好处是尺寸/能力跟着主题走、不散落在模板里；Python 的 `Theme` 应增加 `width/height/metadata` 并集中注册。
4. **模板返回渲染元数据**：模板不只给 HTML，还给 `length/size/comments/outline`，导出器不重新解析（`marp-cli/src/templates/index.ts:11-18`）。移植为 `RenderResult(html, css, slides_meta, notes)`，一次编译多处消费。
5. **导出按能力分层**：HTML 是源，PDF/PNG 是浏览器渲染，PPTX 是图片合成或 Office 转换（`marp-cli/src/converter.ts:233-267`）。好处是同一份 HTML 可派生多种格式；移植时主路径应用形状映射，图片版只做视觉兜底，别宣称可编辑。
6. **自动缩放放浏览器端**：fitting header 与 code block 通过自定义元素和 `ResizeObserver` 缩字号（`marp-core/src/auto-scaling/fitting-header.ts:42-66`、`marp-core/src/custom-elements/browser/marp-auto-scaling.ts:31-39`）。好处是溢出由浏览器实测、不靠猜字号；Python 侧可改为估算字宽后调 `font.size`。

## 6. 扩展点与二次开发入口

- `marp.use()` 同时接受 markdown-it 插件与 PostCSS 插件（`marpit/src/marpit.js:302-311`）；`marpPlugin` 会校验 `md.marpit`，拒绝不兼容实例（`marp-core/src/plugin.ts:10-23`）。
- 自定义指令：`customDirectives.global/local`（`marpit/src/marpit.js:125-130`），Marp Core 的 `size` 就是范例（`marp-core/src/size/size.ts:43-46`）。
- CLI `--engine` 可替换整个 Marp/Marpit 引擎（`marp-cli/src/engine.ts:31-57`），`--template` 切换 bare/bespoke。
- `ThemeSet.registerTo(engine)` 把外部主题注入 CLI 渲染（`marp-cli/src/theme.ts:93`、`marp-cli/src/converter.ts:696-698`）。

## 7. 已知局限与坑

- **仓库边界坑**：`e:\ppt\marp` 没有 `packages/`，只读该目录看不到 marp-core/marp-cli 实现，需同时看 `e:\ppt\marpit`、`e:\ppt\marp-core`、`e:\ppt\marp-cli` 三个仓库。
- 默认 PPTX 是整页位图，不可编辑、无文本选择；`--pptx-editable` 依赖 LibreOffice，官方也承认复现性不保证（`marp-cli/src/converter.ts:563-649`）。
- PDF/PNG/PPTX 都依赖无头 Chrome/Firefox，纯 Python 无法直接复用；HTML 默认还受 allowlist 清洗（`marp-core/src/html/html.ts:40-92`）。
- `theme` 与 `size` 都是全局指令，不能逐页换；`size` 会临时替换主题，逻辑较重（`marp-core/src/size/size.ts:44-96`）。
- 自动缩放依赖浏览器自定义元素，CLI 在截屏前统一 `waitForNetworkIdle` 并等待一帧（`marp-cli/src/converter.ts:734-753`）。

## 8. 对本项目的移植清单

1. 建 `parse_markdown(text) -> DeckIR`：用 markdown-it-py 的 token 流按顶层 `hr` 切页，保留每页 token 范围与备注。
2. 建 `DirectiveSet`：区分 global/local/spot（`_` 前缀），解析为 `SlideIR` 字段，同时提供 `to_pptx_props()` 与可选 `to_data_attrs()`。
3. 主题中心化：`Theme` 增加 `width/height/pt` 与元数据，`DeckSpec.theme` 只允许全局切换，未知主题回退。
4. 导出器只消费一次 `RenderResult`：`to_pptx(ir)` 做形状映射，`to_html(ir)`/`to_pdf(ir)` 可选，`to_pptx_image(ir)` 作为兜底。
5. fragment 与备注在导出期处理：若需要步进语义，可把 fragment 展开为多页；HTML 注释写进 PPTX notes，与 Marp 收集 `comments` 的做法对齐。

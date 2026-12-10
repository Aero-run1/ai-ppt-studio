# Slidev 架构逆向报告

> 分析对象：`e:\ppt\slidev`，Slidev v53.2.1（`package.json`，MIT，`LICENSE`）；分析目的：为 ai-ppt-studio 提取「内容与样式分离、Markdown 驱动」的可移植设计。

## 1. 一句话定位

一份 `slides.md` 按 `---` 切成页，frontmatter 只声明 `layout` 等语义字段；构建期把每页编译成 Vue 组件、在外面套一层布局组件，渲染交给 Vite/Vue，导出交给 Playwright。

## 2. 模块边界

| 包/目录 | 职责 | 关键符号 |
|---|---|---|
| `packages/parser` | 纯文本层：切页、frontmatter、配置合并、读盘 | `parse`、`parseSlide`、`load`、`save`、`resolveConfig`（`packages/parser/src/core.ts:293`、`packages/parser/src/fs.ts:58`、`packages/parser/src/config.ts:67`） |
| `packages/slidev` | CLI 与构建编排：扫描布局/主题、虚拟模块、Vite 插件、导出、MCP | `resolveOptions`、`getLayouts`、`exportSlides`、`createSlidevMcpServer` |
| `packages/client` | 浏览器运行时：内置布局、组件、导航与渲染上下文 | `SlideWrapper.vue`、`handleBackground`（`packages/client/internals/SlideWrapper.vue:26`、`packages/client/layoutHelper.ts:12`） |
| `packages/types` | 契约与配置类型 | `SlidevMarkdown`、`SlideInfo`、`Headmatter`、`Frontmatter`（`packages/types/src/types.ts:23`、`packages/types/src/frontmatter.ts:4`） |
| `packages/create-theme` | 主题脚手架，示范主题目录结构 | `template/layouts/cover.vue`、`template/styles/index.ts` |
| `skills/slidev` | 面向 agent 的用法知识 | `SKILL.md`、`references/core-layouts.md` |

## 3. 核心数据模型

- 解析产物 `SlidevMarkdown{filepath, raw, slides}`；单页 `SourceSlideInfo{raw, content, note, frontmatter, frontmatterDoc, start/end, images}`（`packages/types/src/types.ts:23-49`、`packages/parser/src/core.ts:245-291`）。
- 运行期 `SlideInfo` 增加 `index/importChain/source/noteHTML`；`hide`/`disabled` 页在 `loadSlide` 中跳过（`packages/parser/src/fs.ts:131-133`、`packages/types/src/types.ts:51-64`）。
- Headmatter 就是第一页的 frontmatter，其 `defaults` 是全局逐页默认值；运行时用 `headmatter.defaults + slide.frontmatter` 合并（`packages/parser/src/fs.ts:199-201`、`packages/types/src/frontmatter.ts:4-9`、`packages/slidev/node/vite/loaders.ts:62-67`）。
- `layout` 只是普通字符串：首屏缺省 `cover`，其余 `default`（`packages/types/src/frontmatter.ts:365-371`、`packages/slidev/node/vite/layoutWrapper.ts:29-32`）。
- 配置合并链固定为「内置默认 < 主题 defaults < headmatter.config < headmatter」（`packages/parser/src/config.ts:77-107`）；`src: other.md#2-4` 可组合其它文件页并覆盖 frontmatter（`packages/parser/src/fs.ts:134-176`、`packages/parser/src/utils.ts:10-33`）。

## 4. 渲染流水线

1. CLI 解析入口：缺省补 `.md`，文件不存在则复制 `template.md`（`packages/slidev/node/resolver.ts:282-303`）。
2. `parser.load` 逐行切页：`---` 分隔，跳过代码块与 HTML 注释块；每页用 `RE_FRONTMATTER` 抽 YAML 并 `YAML.parseDocument` 解析（`packages/parser/src/fs.ts:58-211`、`packages/parser/src/core.ts:80-111`、`packages/parser/src/core.ts:353-393`）。
3. Vite 虚拟模块把每页暴露成 `__slidev_<n>.md` 与 `.frontmatter` 两个 id（`packages/slidev/node/vite/loaders.ts:339-413`、`packages/slidev/node/vite/common.ts:3`）。
4. Markdown 由 unplugin-vue-markdown 编译成 SFC，插件集在 `useMarkdownItPlugins` 装配（shiki、katex、代码块、snippet、v-click）；备注另用 markdown-exit 渲染（`packages/slidev/node/vite/markdown.ts:24-43`、`packages/slidev/node/syntax/index.ts:19-43`、`packages/slidev/node/vite/loaders.ts:422-439`）。
5. layout-wrapper 把模板体包成 `<InjectedLayout v-bind="_frontmatterToProps($frontmatter, idx)">` 并 import 对应 `.vue`（`packages/slidev/node/vite/layoutWrapper.ts:42-66`）。
6. `/@slidev/slides` 生成带 `meta + 异步 component` 的页表，客户端 `SlideWrapper` 注入 frontmatter/页码上下文（`packages/slidev/node/virtual/slides.ts:7-45`、`packages/client/internals/SlideWrapper.vue:26-52`）。

## 5. 值得抄走的优秀设计

1. **源模型与渲染模型分离**：`SourceSlideInfo` 保留 raw、行号范围、`frontmatterDoc`，`SlideInfo` 才是合并后的渲染视图（`packages/types/src/types.ts:23-65`、`packages/parser/src/fs.ts:179-193`）。好处是导入/HMR 能精确回写原文；移植为 `SourceSlide`/`ResolvedSlide` 两个 dataclass，AI 只产前者。
2. **布局=名字+目录约定，不是 DSL**：扫描 `[clientRoot, ...roots]/layouts/**/*.{vue,...}`，以 basename 为键，后扫描的 root 覆盖前者（`packages/slidev/node/options.ts:140-152`）；未知 layout 打错误并回退 `default`（`packages/slidev/node/vite/layoutWrapper.ts:33-40`）。Python 可用 `layouts/*.py` 或 JSON 版式表，规则照搬。
3. **主题=包元数据+样式入口**：主题 `package.json` 的 `slidev` 字段提供 `defaults/colorSchema/highlighter` 并校验 `engines.slidev`（`packages/slidev/node/integrations/themes.ts:20-30`）；样式按各 root 的 `styles/index.*` 动态 import（`packages/slidev/node/virtual/conditional-styles.ts:12-19`）。移植时把 defaults 收进 theme 配置，样式降为令牌表。
4. **备注即最后一处 HTML 注释**：无需额外字段，AI 只写 Markdown（`packages/parser/src/core.ts:252-259`）；这一约定让内容生成与样式完全解耦。
5. **导出按 IR 分层**：DOM 快照 → normalize → `SlideIr` → pptxgenjs 三层纯函数，图片版/可编辑版共用入口（`packages/slidev/node/commands/pptx/ir.ts:1-20`、`packages/slidev/node/commands/pptx/build.ts:1-19`、`packages/slidev/node/commands/export.ts:242-260`）。Python 应保留 `SlideIr -> python-pptx` 单层映射，别把版式逻辑写进导出器。

## 6. 扩展点与二次开发入口

- addons：包 `package.json` 的 `slidev.addons` 递归解析并加入 roots（`packages/slidev/node/integrations/addons.ts:13-25`）。
- preparser：`transformRawLines/transformSlide/transformNote` 可切页后、编译前改内容（`packages/types/src/types.ts:131-138`、`packages/parser/src/core.ts:346-351`）。
- 组件：`clientRoot/builtin` 与各 root 的 `components/` 按文件名自动注册（`packages/slidev/node/vite/components.ts:19-22`）。
- MCP：`slidev-get/update/insert/remove/move-slide` 直接改 source 再 `parser.save`（`packages/slidev/node/mcp/server.ts:87-231`、`packages/slidev/node/mcp/operations.ts:46-75`）。
- `/@slidev/layouts` 虚拟模块仍注册（`packages/slidev/node/virtual/layouts.ts:5-20`），但未发现客户端引用，真正注入在 layoutWrapper。

## 7. 已知局限与坑

- 页面与布局都是 Vue SFC，内容可执行任意 JS（`packages/slidev/node/vite/layoutWrapper.ts:57`），Python 只能复刻语义、无法复用运行时。
- layout 仅取 basename，跨 root 同名静默覆盖；未知名只 `console.error` 后回退（`packages/slidev/node/options.ts:149-152`、`packages/slidev/node/vite/layoutWrapper.ts:33-39`）。
- `getLayouts` 有 2 秒缓存，新布局文件不会立即生效（`packages/slidev/node/options.ts:132-137`）。
- 切页靠行扫描与正则，`---` 后漏空行会被误判为 frontmatter，只能事后报错（`packages/parser/src/core.ts:5`、`packages/parser/src/core.ts:226-243`）。
- 导出依赖 Playwright/Chromium；`pptx` 是每页整张 base64 图片，不可编辑（`packages/slidev/node/commands/export.ts:551-588`）；`pptx-editable` 不支持 `--per-slide`，print 模式下跨页链接/TOC 受限（`packages/slidev/node/commands/export.ts:592-597`）。

## 8. 对本项目的移植清单

1. 先做纯函数解析层：`split_slides(text)` + `parse_frontmatter()`，产出 `SourceSlide{raw, content, frontmatter, note}`；渲染层不得二次解析 Markdown。
2. 建 `LayoutRegistry`：扫 `theme/layouts` → `layouts/`（用户覆盖），`resolve_layout(slide, index)` 首屏 `cover`、其余 `default`、未知回退并告警；布局只声明占位插槽（title/body/image）。
3. 主题配置只保留 `defaults/tokens/styles` 三项，合并顺序对齐 `packages/parser/src/config.ts:77-107`，用 dataclass 校验。
4. 导出按 IR 分层：`render(slide) -> SlideIR`，`build_pptx(ir)` 用 python-pptx 映射占位符到 textbox/picture，暂不以截图兜底。
5. 给 LLM 的写接口照抄 MCP 语义：按 1-based 页码 patch `content/frontmatter/note`，只回写 Markdown 并保留 YAML 注释（`packages/slidev/node/utils.ts:98-128`），再重新解析出片。

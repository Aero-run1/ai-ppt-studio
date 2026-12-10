# reveal.js 架构逆向报告

> 分析对象：`e:\ppt\reveal.js` v6.0.2（`package.json`，MIT）；分析目的：为 ai-ppt-studio 提取幻灯片运行时、语义化 DOM 与插件机制。

## 1. 一句话定位

把 `.reveal > .slides > section` 这棵 DOM 当作唯一状态源，运行时按 `(h,v,f)` 索引把页面投影成 class 与 attribute，导航、背景、fragment、打印视图都围绕这份投影工作（`js/reveal.js:40-125`）。

## 2. 模块边界

| 目录/文件 | 职责 | 关键符号 |
|---|---|---|
| `js/reveal.js` | 实例门面，组合控制器并暴露 API | `initialize`、`slide`、`sync`、`API` |
| `js/controllers/*.js` | 每类横切能力一个控制器 | `Fragments`、`Backgrounds`、`Controls`、`Plugins` |
| `js/config.ts` | 配置类型与默认值 | `RevealConfig`、`defaultConfig` |
| `js/utils/constants.ts` | 语义选择器 | `SLIDES_SELECTOR`、`FRAGMENT_STYLE_REGEX` |
| `plugin/markdown/plugin.js` | Markdown 转 section DOM | `slidify`、`processSlides` |
| `js/controllers/printview.js` | 打印/PDF 视图 | `PrintView.activate` |
| `plugin/notes/plugin.js` | 演讲者视图 | `init`、`openSpeakerWindow` |

## 3. 核心数据模型

- 横向页是 `.slides` 的直接 `section`，纵向页是 `section > section`（`js/utils/constants.ts:1-3`）；初始化只校验 `.reveal` 与 `.slides` 两层容器（`js/reveal.js:139-142`）。
- 页状态不是对象，而是 class 集合：`past/present/future/stack` 加 `hidden/aria-hidden/inert`，由 `updateSlides` 与 `updateSlidesVisibility` 计算（`js/reveal.js:1693-1808`、`1838-1938`）。
- 页级语义全部走 `data-*`：`data-background-*`（`js/controllers/backgrounds.js:118-130`）、`data-state`、`data-visibility`（`js/reveal.js:290-303`）、`data-auto-animate*`（`js/controllers/autoanimate.js:36-41`）、`data-fragment-index`。`data-state` 会变成 viewport 的 class 并派发同名事件（`js/reveal.js:1795-1798`、`1401-1404`）；备注可写 `data-notes` 或 `aside.notes`（`js/controllers/notes.js:103-117`）。
- fragment 是页内 `.fragment`；`sort` 按 `data-fragment-index` 分组，同组共享一个步进（`js/controllers/fragments.js:99-142`）。

## 4. 渲染/导出流水线

1. `initialize` 按“默认值 < configure < 构造参数 < initialize < query”合并配置（`js/reveal.js:151`）。
2. `plugins.load` 注册插件、加载同步依赖，再串行执行 `init`，完成后进入 `start`（`js/controllers/plugins.js:35-150`；`js/reveal.js:164`）。
3. `start` 构建 controls/progress/backgrounds 等 DOM，读 URL，调用 `slide` 完成首屏，最后派发 `ready`（`js/reveal.js:194-247`）。
4. `view=print` 时 `PrintView.activate` 把每页包进 `.pdf-page`，用 `@page` 固定页面尺寸后交给浏览器打印（`js/controllers/printview.js:19-110`）；`view=scroll` 交给 `ScrollView`。
5. Markdown 只是 DOM 的生成方式：`slidify` 用分隔符产出 `<section data-markdown>`，`processSlides` 再替换（`plugin/markdown/plugin.js:137-201`、`210-260`）。

## 5. 值得抄走的优秀设计

1. **单一状态源 + 纯投影**：DOM 即模型，控制器只按索引改 class，没有第二份“幻灯片数组”（`js/reveal.js:1693-1808`）。好处是导航/打印/总览天然一致；Python 端应让 `DeckSpec` 当唯一模型，导出器只读不回写。
2. **控制器协议统一**：控制器构造时注入 Reveal，共用一组按需实现的 `render/configure/bind/update/destroy`，Reveal 在 `configure` 里逐个下发（`js/controllers/controls.js:33-104`、`js/reveal.js:572-579`）。好处是新增能力只需加控制器，Reveal 不必感知细节；移植成 Python `Controller` Protocol 与注册表即可。
3. **fragment 分组语义**：同 `data-fragment-index` 的元素合成一组、同时出现，还回写 `data-fragment` 到页上供 CSS 使用（`js/controllers/fragments.js:99-282`）。好处是动画步进与打印分页共享同一分组；移植为 `FragmentGroup(index, items)`，导出时再决定展开多页还是省略动画。
4. **插件生命周期明确**：插件对象至少含 `id`，可选 `init/destroy`；id 去重，支持函数工厂，异步 `init` 串行等待，后注册且已加载则立即初始化（`js/controllers/plugins.js:96-209`）。好处是加载顺序确定、冲突可告警；Python 可用相同契约 + entry points。
5. **多视图复用同一份页内容**：print/scroll/overview 共用同一份内容模型，只切换布局与事件绑定；PrintView 会重排或按 fragment 克隆分页（`js/controllers/printview.js:45-110`、`js/controllers/scrollview.js`）。好处是内容只维护一份；Python 可先做 PPTX，再让 HTML/PDF 共用同一 IR。

## 6. 扩展点与二次开发入口

- 公共注册：`Reveal.registerPlugin`、`hasPlugin`、`getPlugins`（`js/reveal.js:2948-2952`）。
- Markdown 插件额外暴露 `slidify`、`processSlides`、`convertSlides`，可单独复用切页逻辑（`plugin/markdown/plugin.js:481-486`）。
- 键盘扩展：`addKeyBinding`、`registerKeyboardShortcut`（`js/controllers/keyboard.js:73-121`）；属性热更新：`syncSlide` 重读背景与 fragment（`js/reveal.js:1592-1629`）。
- 外部控制：`postMessage` API 带方法黑名单，避免远程注册插件或改键位（`js/utils/constants.ts:7-8`）。

## 7. 已知局限与坑

- 没有构建期 AST/IR，语义完全落在 DOM 上，Python 无法复用其运行时，只能移植模型。
- `data-*` 无 schema，拼错不报错，只表现为“没生效”；配置项与页属性分散在两处。
- `PrintView` 依赖浏览器分页与 `@page`，`pdfMaxPagesPerSlide` 只能粗控溢出，得不到 PPT 形状级布局（`js/controllers/printview.js:29-110`）。
- `slidify` 对整段文本做正则分隔，代码块里的 `---` 有被切开的风险（`plugin/markdown/plugin.js:137-180`）；插件 `init` 串行，慢插件会阻塞 `ready`（`js/controllers/plugins.js:96-150`）。

## 8. 对本项目的移植清单

1. 把 `DeckSpec/SlideSpec` 定为唯一 IR，补齐页级语义字段：`background`、`notes`、`state`、`visibility`、`transition`，禁止渲染器读“魔法属性”。
2. 实现 `FragmentGroup`：按 index 合并，`to_pptx` 时展开为多页或标注为演讲者步骤，保持“同组同显”。
3. 建轻量 `Controller` 协议与 registry（`render/configure/bind/update/destroy`），把 `render_pptx` 拆成可插拔控制器。
4. 导出分层：`render_html(deck)`、`render_pdf(deck)`、`render_pptx(deck)` 共用 IR；PPTX 走形状映射，HTML/PDF 走模板，截图只做兜底。
5. 插件用 `entry_points` 或显式 registry，强制 `id` 去重与固定初始化顺序。

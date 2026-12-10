# PptxGenJS 架构逆向报告

> 分析对象：PptxGenJS 4.0.1（`e:\ppt\PptxGenJS`，MIT License，见 `package.json`、`LICENSE`）；分析目的：为 ai-ppt-studio（Python + python-pptx）提取可移植的架构设计。

## 1. 一句话定位

一个“链式对象模型 → 内部 IR → 手写 OOXML 字符串 → JSZip 打包”的纯 JavaScript PPTX 生成器，不依赖模板或 Office。

## 2. 模块边界

| 目录/文件 | 职责 | 关键符号 |
|---|---|---|
| `src/pptxgen.ts` | 演示文稿门面、导出与打包 | `PptxGenJS`、`addSlide`、`defineSlideMaster`、`exportPresentation`、`writeFile` |
| `src/slide.ts` | 单页门面，收集元素 | `Slide`、`addText`、`addShape`、`addTable`、`addChart`、`addImage` |
| `src/core-enums.ts` | 枚举、默认值、单位常量 | `SLIDE_OBJECT_TYPES`、`EMU`、`SHAPE_TYPE`、`CHART_TYPE`、`DEF_*` |
| `src/core-interfaces.ts` | 类型契约与 IR 定义 | `ISlideObject`、`PresSlide`、`SlideLayout`、`ThemeProps`、`SlideMasterProps` |
| `src/gen-objects.ts` | 定义层：参数清洗、rels 分配、对象入栈 | `addTextDefinition`、`addShapeDefinition`、`addTableDefinition`、`addChartDefinition`、`addImageDefinition`、`createSlideMaster`、`addPlaceholdersToSlideLayouts` |
| `src/gen-xml.ts` | XML 序列化层 | `slideObjectToXml`、`genXmlTextBody`、`makeXmlSlide/Layout/Master/Theme/Presentation`、`makeXmlContTypes`、`slideObjectRelationsToXml` |
| `src/gen-charts.ts` | 图表 XML 与内嵌工作簿 | `makeXmlCharts`、`makeChartType`、`makeCatAxis`、`makeValAxis`、`createExcelWorksheet` |
| `src/gen-tables.ts` | 表格分页与 HTML 表格导入 | `parseTextToLines`、`getSlidesForTableRows`、`genTableToSlides` |
| `src/gen-media.ts` | 媒体读取与 base64 编码 | `encodeSlideMediaRels` |
| `src/gen-utils.ts` | 单位、颜色、rels 工具 | `getSmartParseNumber`、`inch2Emu`、`valToPts`、`genXmlColorSelection`、`getNewRelId`、`encodeXmlEntities` |

## 3. 核心数据模型

Slide 是容器：`_slideObjects: ISlideObject[]` 保存元素，`_rels`、`_relsChart`、`_relsMedia` 保存关系（`src/slide.ts:37-48`、`src/core-interfaces.ts:1665`）。所有元素收敛为 `ISlideObject`，用 `_type` 判别（`src/core-enums.ts:732`）。文本与形状都记为 `text` 类型对象：`addShapeDefinition` 把形状名写入 `shape`，`addTextDefinition` 默认 `shape=RECTANGLE`（`src/gen-objects.ts:669-677`、`1000-1006`）；两者序列化走同一分支，`options.isTextBox` 仅由调用方控制是否输出 `txBox="1"`（`src/gen-xml.ts:422`，库内部并未自动设置）。表格对象用 `arrTabRows` 存二维 `TableCell`；图表对象只存 `chartRid`，真实数据在 `_relsChart` 的 `ISlideRelChart` 中（`src/gen-objects.ts:362-373`）；图片同理存 `imageRid`，文件在 `_relsMedia`。坐标在序列化前统一转 EMU：`getSmartParseNumber` 按“<100 视为英寸、≥100 视为 EMU、含 `%` 按版式比例”处理（`src/gen-utils.ts:19-42`）。

## 4. 生成流水线（从 addSlide 到 .pptx 的调用链）

1. `pptx.addSlide()` 创建 `Slide`，分配 `_slideId`、`_rId` 与版式引用（`src/pptxgen.ts:659-713`）。
2. `slide.addText/addShape/...` 调用 `gen-objects.add*Definition`，只做默认值、校验与 rel 分配，把对象推入 `_slideObjects`（如 `addTextDefinition`，`src/gen-objects.ts:1000-1114`）。
3. `writeFile/write/stream` 进入 `exportPresentation`（`src/pptxgen.ts:479-564`）：`genMedia.encodeSlideMediaRels` 预编码媒体 → `addPlaceholdersToSlideLayouts` 补齐版式占位符 → 建 JSZip 目录并调用 `genXml.makeXml*` 写 presentation、theme、master、layout、slide、notes、rels 与 `[Content_Types].xml` → `createChartMediaRels` 触发 `genCharts.createExcelWorksheet` → `zip.generateAsync` 输出。
4. `makeXmlSlide` 调用 `slideObjectToXml`，按 `_type` 的 `switch` 拼 `<p:sp>`、`<p:pic>`、`<p:graphicFrame>`（`src/gen-xml.ts:85-695`）。

分层清晰：公开 API 仅在 `PptxGenJS` 与 `Slide`；定义层 `gen-objects` 承接；序列化层 `gen-xml` 的导出符号未出现在 `types/index.d.ts`，`rollup.config.mjs` 也只以 `src/pptxgen.ts` 为入口，因此底层 XML 函数不属于稳定公开 API。

## 5. 值得抄走的优秀设计

1. **IR 与序列化分离**：`ISlideObject` + `_slideObjects`（`src/core-interfaces.ts:1665`）先存语义对象，`slideObjectToXml`（`src/gen-xml.ts:85`）最后才转 XML。好处是参数清洗、布局、输出互不耦合。移植：Python 用 dataclass 定义 `TextObject/ShapeObject/TableObject/ChartObject`，再映射到 python-pptx 的 shape/table/chart。
2. **统一分派器处理几何**：`slideObjectToXml` 先统一计算 x/y/cx/cy 与 flip/rot，再按类型分派；表格与图表都落 `p:graphicFrame`。好处是几何语义一致，新增对象不必重复坐标逻辑。移植：抽一个 `Placement` 值对象与分派表。
3. **rels 集中登记与去重**：`getNewRelId`（`src/gen-utils.ts:221`）保证 rId 唯一，`slideObjectRelationsToXml`（`src/gen-xml.ts:767`）统一结算超链接、图片、图表、备注关系；图片按 `path` 标记重复复用 Target（`src/gen-objects.ts:490-499`）。移植：Slide 内建 `RelRegistry`，按 `(type, target)` 去重后统一导出。
4. **占位符按名字延迟继承**：`createSlideMaster` 把占位符写入版式（`src/gen-objects.ts:61-104`），导出时 `addPlaceholdersToSlideLayouts` 按 `options.placeholder` 补齐，`slideObjectToXml` 再继承其几何（`src/gen-xml.ts:122-151`）。好处是页面只写内容，几何只维护一份。移植：版式保存 `{name: geometry}`，绘制时合并。
5. **表格先算后画**：`getSlidesForTableRows` 与 `parseTextToLines`（`src/gen-tables.ts:181`、`16`）先估算行高、每页行数，再递归 `addTable(autoPage:false)`（`src/gen-objects.ts:961-988`）。好处是分页可单测、与 XML 解耦。移植时保留纯计算函数，字符宽度改用 PIL/fontTools 实测以适配中英文。
6. **图表自带数据工作簿**：`createExcelWorksheet` 现造 xlsx 并挂到 `ppt/embeddings`（`src/gen-charts.ts:32`、`515-530`），图表可在 PowerPoint 中编辑数据。python-pptx 已内置该能力，直接复用即可。

## 6. 扩展点与二次开发入口

- 新增元素类型：加 `SLIDE_OBJECT_TYPES` 枚举（`src/core-enums.ts:732`）→ 新增 `addXxxDefinition`（`src/gen-objects.ts`）→ 在 `slideObjectToXml` 加 `case`（`src/gen-xml.ts:158`）。
- 版式：`defineSlideMaster`（`src/pptxgen.ts:742`）支持 text、rect、line、image、chart、placeholder 六类对象（`src/core-interfaces.ts:1749-1763`），可覆盖大多母版需求。
- 主题：仅 `ThemeProps.headFontFace/bodyFontFace`（`src/core-interfaces.ts:462`）可配置，`makeXmlTheme` 是硬编码字符串（`src/gen-xml.ts:1767`）；扩展配色需替换该函数。
- 未发现插件机制或事件钩子；二次开发建议停在定义层，不要直接依赖 `gen-xml`。

## 7. 已知局限与坑

- 主题/母版能力弱：只有单个 `slideMaster1.xml`（`makeXmlMaster`，`src/gen-xml.ts:1622`），主题除字体外全硬编码。
- 组合（group）：未发现 `p:grpSp` 嵌套或 group API，`spTree` 仅有根节点（`src/gen-xml.ts:100-103`），无法对形状编组。
- 巨型函数：`slideObjectToXml` 约 600 行，`gen-xml.ts` 117KB、`gen-charts.ts` 102KB，字符串拼接难校验、难维护。
- 单位歧义：`getSmartParseNumber` 以 100 为界（`src/gen-utils.ts:25-29`），`addTable` 又以 `<20` 就地转 EMU（`src/gen-objects.ts:907-910`），边界值不可靠。
- 跨行/跨列在导出时修改 IR 行数组：`slideObjectToXml` 用 `splice` 插入 `_hmerge/_vmerge` 哑元（`src/gen-xml.ts:226-255`），重复导出会二次插入。
- 分页是字符数启发式：`parseTextToLines` 使用 FOCO=2.3 常量（`src/gen-tables.ts:21-22`），中文误差大。
- 浏览器耦合：`genTableToSlides` 直接访问 `document`（`src/gen-tables.ts:536`），Node 下不可用；SVG 预览在 Node 下退化为 `IMG_BROKEN`（`src/gen-media.ts:144-147`）。
- 全局可变 `_chartCounter`（`src/gen-objects.ts:54`）使输出文件名依赖调用顺序，不利于并行与增量生成。

## 8. 对本项目的移植清单

1. 先定 IR：`Presentation → Slide → [Text|Shape|Table|Chart|Image]`，字段对齐 `ISlideObject`；所有尺寸入口统一 `to_emu()`，禁止在序列化阶段猜单位。
2. 用 python-pptx 做后端，不手写 XML：IR 映射到 `add_textbox/add_shape/add_table/add_chart/add_picture`；仅对占位符继承、主题色等缺口写适配层。
3. 复刻 rel 注册表：Slide 持有 `rels` 字典，图片按内容 hash 去重，导出前一次性结算。
4. 复刻“先算后画”的表格分页：用字体度量实现 `measure_rows()`/`paginate()`，作为纯函数单测，再逐页 `add_table`。
5. 保留“名字继承”版式语义：layout 定义 `{placeholder_name: geometry}`，页面内容只写名字；不要照搬硬编码主题与巨型 switch。

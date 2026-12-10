# python-pptx 架构逆向报告

> 分析对象：`e:\ppt\python-pptx` v1.0.2（源码在 `src/pptx`，MIT License，见 `LICENSE`）；分析目的：在把 python-pptx 当作 ai-ppt-studio 渲染底座之前，确认它的分层、OOXML 代理方式，以及"读入已有 pptx 并保留原样"到底保到什么程度。

## 1. 一句话定位

用 lxml 把 OOXML 的每个元素映射成一个 Python 代理对象的"对象模型式"pptx 读写库：没有 DSL、没有设计系统，能力全部落在 `Presentation → Slide → Shape → TextFrame` 这条细粒度 API 上。

## 2. 模块边界

| 目录/文件 | 职责 | 关键符号 |
|---|---|---|
| `src/pptx/opc/` | OPC 打包：zip/目录读取、part 图、关系、`[Content_Types].xml` | `OpcPackage`、`Part`、`XmlPart`、`PartFactory`、`PackageReader/PackageWriter`（`opc/serialized.py`） |
| `src/pptx/oxml/` | OOXML 元素类（`CT_*`）与声明式 schema 机制 | `BaseOxmlElement`、`MetaOxmlElement`、`ZeroOrOne`、`register_element_cls`、`parse_xml` |
| `src/pptx/parts/` | part 语义层，把 XML part 暴露为领域对象 | `PresentationPart`、`SlidePart`、`SlideLayoutPart`、`ImagePart` |
| `src/pptx/shapes/` | 形状代理、shape tree 增删、占位符 | `BaseShape`、`SlideShapes`、`SlideShapeFactory`、`_InheritsDimensions` |
| `src/pptx/slide.py`·`presentation.py`·`package.py` | 集合与门面 | `Slides`、`SlideLayouts`、`Presentation`、`Package` |
| `src/pptx/text/`·`table.py`·`chart/`·`dml/` | 文本、表格、图表、填充/线条 | `TextFrame`、`_Paragraph`、`_Run`、`Table`、`Chart` |
| `src/pptx/api.py` | 唯一工厂函数 | `Presentation()` |

## 3. 核心数据模型

四层单向包含：`Package`（OPC）→ `Part/XmlPart`（1:1 持有一个 lxml 根元素或二进制 blob）→ `CT_*` 元素 → 无状态代理（`ElementProxy`，`shared.py:13`）。代理只存 `(element, parent)`，相等性按元素身份判断（`shared.py:24-33`），所以"改对象"就是"改 XML"，不存在对象与文件两份真值。

关系独立于文件路径：part 图由 `_rels` 决定，`Presentation.slides` 取 `sldId.rId` 反查 part（`presentation.py:109-113`）。`@lazyproperty`（`util.py`）缓存集合代理，避免重复构造。

## 4. 生成/读写流水线

- 读：`Presentation(path)`（`api.py:21`）→ `Package.open` → `OpcPackage._load`（`opc/package.py:158`）→ `_PackageLoader._load` 用 `PackageReader` 读 zip → 逐 partname 调 `PartFactory`（`:433`，按 content-type 选类）→ `XmlPart.load` 即 `parse_xml(blob)`（`:396`）→ `_Relationships.load_from_xml` 绑定 rId → `main_document_part` → `PresentationPart.presentation` 返回 `Presentation` 代理。
- 写：`prs.save` → `PresentationPart.save`（`parts/presentation.py:106`）→ `Package.save` → `PackageWriter.write`（`opc/serialized.py:71`）：重算 `[Content_Types].xml` 与 `_rels/.rels`，再逐 part 写 `part.blob`；`XmlPart.blob` 是 `serialize_part_xml(self._element)`（`opc/package.py:403`），即每次保存现序列化。
- 新增页：`Slides.add_slide`（`slide.py:268`）→ `PresentationPart.add_slide`（建 `SlidePart` 并 `relate_to`）→ `shapes.clone_layout_placeholders`（`shapetree.py:602`）把 layout 中非 latent 占位符复制进新页。

"导入已有 pptx"就落在这条链上：认识的内容类型交给专用 Part 解析、改完重序列化；不认识的内容类型落到 `Part` 基类，原 blob 原封不动（`opc/package.py:307-314`、`:447`）。

## 5. 值得抄走的优秀设计

1. 声明式 oxml schema：`ZeroOrOne("p:spPr", successors=(...))` 在元类里生成 `get/add/get_or_add/remove`，靠 `successors` + `insert_element_before`（`xmlchemy.py:685`）保证子元素顺序（`:116`、`:558`）。OOXML 对顺序敏感，声明一次远比手写插入可靠。新项目：把元素顺序表做成注册表，禁止渲染层拼 XML 字符串。
2. content-type → Part 注册表（`__init__.py:35`、`opc/package.py:433`）：未知类型回退 generic Part 并保留 blob，天然向前兼容。新项目读模板时照此做"不认识就原样搬运"。
3. 无状态代理（`shared.py:13`）：没有 ORM 式同步层，代理即视图。新项目不要在 IR 与 pptx 对象间维护双向映射表，选一侧做真值。
4. 形状工厂分派：`SlideShapeFactory`（`shapetree.py:863`）/`_shape_factory` 按 tag 返回 `Shape/Picture/GraphicFrame/Connector`。新项目用同样的 tag→renderer 注册表。
5. 占位符几何继承：`_effective_value`（`placeholder.py:104`）在直接值缺失时向 layout 取值；`iter_cloneable_placeholders`（`slide.py:304`）跳过日期/页脚/页码。新项目：AI 只填内容，几何交给版式。
6. 媒体去重：`_ImageParts.get_or_add_image_part` 按 SHA1 复用图片 part（`package.py:146`）。

## 6. 扩展点与二次开发入口

- 自定义元素类：写 `CT_*` 子类后在 `oxml/__init__.py:39` 用 `register_element_cls("p:xxx", ...)` 注册——唯一的正式钩子。
- 自定义 Part：`PartFactory.part_type_for` / `content_type_to_part_class_map`。
- 自定义 shape：需改 `shapetree.py:803` 的 `BaseShapeFactory` 分支，属源码级扩展，未发现插件机制。
- 版式：`SlideLayout.iter_cloneable_placeholders` + `SlideShapes.clone_placeholder`（`shapetree.py:111`）；文本走 `TextFrame`/`_Paragraph`/`_Run`。

## 7. 已知局限与坑

- 无删除页/复制页/换模板/主题读写 API：`Slides` 仅有 `__getitem__/__iter__/__len__/add_slide/get/index`（`slide.py:238-293`），`remove` 只出现在 `SlideLayouts:390`。
- 非字节级保真：解析器 `remove_blank_text=True`（`oxml/__init__.py:21`），`XmlPart.blob` 重新序列化，空白、注释、属性顺序都可能变化；只有未注册 Part 的 blob 才原样写出。
- `fit_text` 依赖本机字体，"best efforts" 找字体文件（`text/text.py:78-102`），且不做溢出体检。
- 无 SVG：`_find_by_sha1` 跳过无 `sha1` 的 ImagePart，注释写明 "skip unknown/unsupported image types, like SVG"（`package.py:164`）。
- 未发现切换/动画/3D/SmartArt 公开 API（全库无 `MSO_TRANSITION` 符号）。
- 尺寸全是 EMU 整数，浮点需自己 `Inches()/Pt()`。

## 8. 对本项目的移植清单

1. 只把 python-pptx 当渲染后端，compose 层（JSON→对象模型）自己写，不要自研 OOXML 写入。
2. 复用 Part/代理分层：render 层只依赖 `Slide/Shape/TextFrame`，opc 细节封在 loader 内。
3. 模板导入按 `PartFactory` 思路实现"未知 part 原样搬运"，别试图解析全部内容。
4. 几何继承而非计算：AI 只给内容 + placeholder idx，位置尺寸走 layout clone。
5. 明确缺口并隔离：删页/复制页/换主题/动画需要自己补或改用 power-pptx，spec 层不要暴露这些字段。

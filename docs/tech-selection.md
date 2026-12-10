# 技术选型结论

**结论：Python 3.10+ + python-pptx 作为主渲染后端，OpenAI 兼容接口作为内容生成，CLI 先行，HTML 预览后置。**

## 候选对比

| 方案 | 产物 | 原生可编辑 | 运行时 | 许可证 | AI 生成适配度 | 结论 |
|------|------|-----------|--------|--------|---------------|------|
| python-pptx | .pptx | 高 | Python | MIT | 高 | **主选** |
| PptxGenJS | .pptx | 高 | Node / 浏览器 | MIT | 中 | 备选（前端或 Node 服务） |
| power-pptx | .pptx | 高 | Python | MIT | 高（JSON 规格驱动） | 只借鉴 API 设计 |
| Slidev | HTML | 低 | Node / Vue | MIT | 中 | 后置，做预览 |
| Marp | HTML / PDF / PPTX | 中 | Node | MIT | 中 | 后置，做批量导出 |
| reveal.js | HTML | 低 | 浏览器 | MIT | 低 | 后置，做演示页 |
| PPTist | Web 编辑器 | 高 | Vue | **AGPL-3** | — | **排除** |

## 决策理由

1. **原生可编辑是硬需求**。交付物必须能在 PowerPoint / WPS 里继续改文字、改表格，纯 HTML 方案只能做展示层。
2. **LLM 工具链在 Python 侧更顺**。结构化输出、后续的文档解析（PDF/Word 取材）、图片处理都在 Python 生态内，少一次跨语言调用。
3. **python-pptx 的对象模型足够清晰**。`Presentation → Slide → Shapes` 的封装完整，遇到缺口可以直接改 OOXML，扩展成本可控。
4. **power-pptx 证明「JSON 规格驱动」可行**，但引入它等于多一层依赖；我们用自己的 `DeckSpec` 契约实现同样的能力，依赖更少。
5. **HTML 方案不消失，只是降级为二级消费者**。同一份 `DeckSpec` 后续可以再渲染成 Slidev / reveal.js，不影响主链路。

## 被放弃的方案与原因

- **PptxGenJS**：能力与 python-pptx 重叠，团队主语言定为 Python 后，双运行时只会增加部署复杂度。保留为「将来做浏览器端编辑器」的技术储备。
- **PPTist**：功能最完整，但 AGPL-3 与项目许可策略冲突，且代码级复用风险高。仅通过公开文章了解其交互设计。
- **Slidev / Marp / reveal.js**：产物是 HTML，不可直接编辑，定位为预览与演示，不承担交付职责。

## 风险与缓解

| 风险 | 影响 | 缓解 |
|------|------|------|
| python-pptx 不支持动画、SmartArt、部分图表类型 | 高级版式做不了 | 先用 7 种基础版式覆盖 80% 场景；确有需要再写 OOXML 扩展 |
| 中文字体跨平台不一致 | 排版漂移 | 字体收敛到 `Theme`，缺字体时回退系统默认并记录警告 |
| LLM 输出幻觉、结构不稳定 | 出片失败 | `models.py` 边界收敛 + 非法布局降级 + 离线 Provider 兜底 |
| 网络不可用 | 在线生成失败 | 自动降级 `offline`，返回值标注 `offline(fallback)` |
| 页数/内容长度失控 | 文字溢出 | 提示词约束 + 渲染层预留安全区 + QA 清单兜底 |

## 后续演进路线

1. **现在**：7 种版式、3 套主题、CLI 单文件生成（已可用）。
2. **下一步**：模板导入（读取已有 pptx 的母版与配色）、图片与图表版式、多文件批量生成。
3. **再下一步**：`DeckSpec → HTML` 的预览渲染器，以及 Web API / 编辑器。

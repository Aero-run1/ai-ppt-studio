"""AI PPT Studio：AI 自动化生成 PPT 的最小可运行内核。

分层（由外到内）：
    cli / pipeline   —— 编排与参数
    outline / llm    —— 内容生成（LLM 优先，离线规则降级）
    models           —— 唯一领域契约（DeckSpec / SlideSpec）
    render           —— 唯一依赖 python-pptx 的渲染层
"""

__version__ = "0.1.0"

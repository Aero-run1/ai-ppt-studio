"""渲染层入口：上层只从这里导入，不直接依赖 pptx_renderer 内部实现。"""

from .pptx_renderer import render_pptx

__all__ = ["render_pptx"]

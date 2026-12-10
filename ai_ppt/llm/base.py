"""Provider 接口契约：任何内容生成实现都只需满足 generate()。"""

from __future__ import annotations

from typing import Protocol

from ..models import DeckSpec


class LLMError(RuntimeError):
    """在线生成失败。上层捕获后统一降级到离线大纲。"""


class OutlineProvider(Protocol):
    name: str

    def generate(self, topic: str, slide_count: int = 8, audience: str = "") -> DeckSpec:
        ...

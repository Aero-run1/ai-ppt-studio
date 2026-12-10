"""内容生成 Provider 工厂。

约定：
- auto    有 API Key 走 OpenAI 兼容接口，没有则返回 None（由上层降级到 offline）
- openai  强制使用在线接口，未配置 Key 直接报错
- offline 强制离线规则生成，用于无网络 / 测试 / 演示
"""

from __future__ import annotations

from .base import LLMError, OutlineProvider
from .offline import OfflineProvider
from .openai_compat import OpenAICompatProvider

__all__ = ["LLMError", "OutlineProvider", "OfflineProvider", "OpenAICompatProvider", "get_provider"]


def get_provider(kind: str = "auto") -> OutlineProvider | None:
    kind = (kind or "auto").strip().lower()

    if kind == "offline":
        return OfflineProvider()

    if kind == "openai":
        provider = OpenAICompatProvider.from_env()
        if provider is None:
            raise LLMError("未配置 AI_PPT_API_KEY（或 OPENAI_API_KEY），无法使用 openai provider")
        return provider

    if kind == "auto":
        return OpenAICompatProvider.from_env()

    raise ValueError(f"未知 provider: {kind}，可选 auto / offline / openai")

"""大纲编排：在线优先，任何失败都降级到离线规则生成。

降级是显式设计，不是兜底异常：
- 在线失败 → 记录 warning → offline 生成 → 返回实际使用的 provider 名称；
- 调用方（CLI / pipeline）能明确知道这一份稿子是谁生成的。
"""

from __future__ import annotations

import logging

from .llm import get_provider
from .llm.base import LLMError
from .llm.offline import OfflineProvider
from .models import DeckSpec
from .theme import get_theme

logger = logging.getLogger(__name__)


def build_deck(
    topic: str,
    slide_count: int = 8,
    audience: str = "",
    theme: str | None = None,
    provider_kind: str = "auto",
) -> tuple[DeckSpec, str]:
    """返回 (DeckSpec, 实际使用的 provider 名称)。"""
    if not (topic or "").strip():
        raise ValueError("主题不能为空")

    provider = get_provider(provider_kind)
    used = "offline"

    if provider is None or isinstance(provider, OfflineProvider):
        deck = (provider or OfflineProvider()).generate(topic, slide_count, audience)
    else:
        try:
            deck = provider.generate(topic, slide_count, audience)
            used = provider.name
        except LLMError as exc:
            logger.warning("在线生成失败，降级为离线大纲：%s", exc)
            deck = OfflineProvider().generate(topic, slide_count, audience)
            used = "offline(fallback)"

    # 主题收敛到 Theme 表里实际存在的名字，未知值回退 midnight
    deck.theme = get_theme(theme or deck.theme).name
    if not deck.slides:
        raise ValueError("生成结果没有任何页面")
    return deck, used

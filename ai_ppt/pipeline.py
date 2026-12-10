"""编排层：topic -> DeckSpec -> .pptx。CLI 与后续 Web API 共用这一条链路。"""

from __future__ import annotations

from pathlib import Path

from .models import DeckSpec, Layout
from .outline import build_deck
from .render import render_pptx


def _fill_missing_notes(deck: DeckSpec) -> None:
    """备注兜底：出片前保证每页都有可执行的演讲提示。"""
    for index, slide in enumerate(deck.slides, start=1):
        if slide.notes.strip():
            continue
        if slide.layout is Layout.CLOSING:
            slide.notes = "收尾：给出明确的下一步行动号召。"
        else:
            slide.notes = f"第 {index} 页「{slide.title or '本页'}」：先结论后展开，控制在 60 秒内。"


def run(
    topic: str,
    out_path: str | Path = "output/deck.pptx",
    slide_count: int = 8,
    audience: str = "",
    theme: str | None = None,
    provider: str = "auto",
) -> dict:
    deck, used_provider = build_deck(
        topic=topic,
        slide_count=slide_count,
        audience=audience,
        theme=theme,
        provider_kind=provider,
    )
    _fill_missing_notes(deck)
    path = render_pptx(deck, out_path)
    return {
        "output": str(path.resolve()),
        "title": deck.title,
        "slides": len(deck.slides),
        "theme": deck.theme,
        "provider": used_provider,
    }

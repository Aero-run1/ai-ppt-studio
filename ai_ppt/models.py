"""领域契约层。

三条约束（对应逆向报告里反复出现的共性设计）：
1. 上层（LLM / 模板 / CLI）只产出 DeckSpec，下层渲染器只消费 DeckSpec；
2. 新增能力先加契约字段，再加渲染实现，禁止渲染层反向依赖业务逻辑；
3. 外部输入（LLM 返回的 JSON）在本层一次性收敛：非法布局降级为 bullets，
   缺失字段补默认值，而不是让异常穿透到渲染层。
"""

from __future__ import annotations

from dataclasses import dataclass, field
from enum import Enum


class Layout(str, Enum):
    """版式枚举。新增版式时同步在 render/pptx_renderer.py 注册。"""

    TITLE = "title"
    SECTION = "section"
    BULLETS = "bullets"
    TWO_COLUMN = "two_column"
    QUOTE = "quote"
    TABLE = "table"
    KPI = "kpi"
    CLOSING = "closing"


def _as_list(value) -> list[str]:
    """把 LLM 可能给出的字符串 / 数组统一成字符串列表。"""
    if value is None:
        return []
    if isinstance(value, str):
        return [line.strip() for line in value.splitlines() if line.strip()]
    if isinstance(value, (list, tuple)):
        return [str(item).strip() for item in value if str(item).strip()]
    return []


@dataclass
class SlideSpec:
    """单页幻灯片契约。字段按版式取用，未使用的字段留空即可。"""

    layout: Layout = Layout.BULLETS
    title: str = ""
    subtitle: str = ""
    bullets: list[str] = field(default_factory=list)
    left_title: str = ""
    left: list[str] = field(default_factory=list)
    right_title: str = ""
    right: list[str] = field(default_factory=list)
    quote: str = ""
    quote_by: str = ""
    table_headers: list[str] = field(default_factory=list)
    table_rows: list[list[str]] = field(default_factory=list)
    stats: list[tuple[str, str]] = field(default_factory=list)
    notes: str = ""

    @classmethod
    def from_dict(cls, raw: dict) -> "SlideSpec":
        layout_raw = str(raw.get("layout", "bullets")).strip().lower()
        try:
            layout = Layout(layout_raw)
        except ValueError:
            layout = Layout.BULLETS

        rows: list[list[str]] = []
        for row in raw.get("table_rows") or []:
            if isinstance(row, (list, tuple)):
                rows.append([str(cell) for cell in row])

        stats: list[tuple[str, str]] = []
        for item in raw.get("stats") or []:
            if isinstance(item, dict):
                value = str(item.get("value", "")).strip()
                label = str(item.get("label", "")).strip()
                if value or label:
                    stats.append((value, label))
            elif isinstance(item, (list, tuple)) and len(item) == 2:
                stats.append((str(item[0]).strip(), str(item[1]).strip()))

        return cls(
            layout=layout,
            title=str(raw.get("title", "")).strip(),
            subtitle=str(raw.get("subtitle", "")).strip(),
            bullets=_as_list(raw.get("bullets")),
            left_title=str(raw.get("left_title", "")).strip(),
            left=_as_list(raw.get("left")),
            right_title=str(raw.get("right_title", "")).strip(),
            right=_as_list(raw.get("right")),
            quote=str(raw.get("quote", "")).strip(),
            quote_by=str(raw.get("quote_by", "")).strip(),
            table_headers=_as_list(raw.get("table_headers")),
            table_rows=rows,
            stats=stats,
            notes=str(raw.get("notes", "")).strip(),
        )

    def to_dict(self) -> dict:
        return {
            "layout": self.layout.value,
            "title": self.title,
            "subtitle": self.subtitle,
            "bullets": self.bullets,
            "left_title": self.left_title,
            "left": self.left,
            "right_title": self.right_title,
            "right": self.right,
            "quote": self.quote,
            "quote_by": self.quote_by,
            "table_headers": self.table_headers,
            "table_rows": self.table_rows,
            "stats": [{"value": value, "label": label} for value, label in self.stats],
            "notes": self.notes,
        }


@dataclass
class DeckSpec:
    """整份演示文稿契约。这是各层之间唯一的交换格式。"""

    title: str = "未命名演示文稿"
    subtitle: str = ""
    author: str = ""
    theme: str = "midnight"
    slides: list[SlideSpec] = field(default_factory=list)

    @classmethod
    def from_dict(cls, raw: dict) -> "DeckSpec":
        if not isinstance(raw, dict):
            raise ValueError("DeckSpec 需要 JSON 对象")
        slides = [
            SlideSpec.from_dict(item)
            for item in raw.get("slides") or []
            if isinstance(item, dict)
        ]
        if not slides:
            raise ValueError("DeckSpec.slides 不能为空")
        return cls(
            title=str(raw.get("title", "")).strip() or "未命名演示文稿",
            subtitle=str(raw.get("subtitle", "")).strip(),
            author=str(raw.get("author", "")).strip(),
            theme=str(raw.get("theme", "midnight")).strip() or "midnight",
            slides=slides,
        )

    def to_dict(self) -> dict:
        return {
            "title": self.title,
            "subtitle": self.subtitle,
            "author": self.author,
            "theme": self.theme,
            "slides": [slide.to_dict() for slide in self.slides],
        }

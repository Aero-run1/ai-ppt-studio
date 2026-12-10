"""主题层：颜色与字体集中管理，渲染器只读 Token，不写死颜色值。

新增主题 = 在 THEMES 里加一项，无需改渲染代码。
"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Theme:
    name: str
    bg: str  # 背景色，RRGGBB
    fg: str  # 主文字色
    muted: str  # 次要文字色
    accent: str  # 强调色
    accent_soft: str  # 强调色弱化版（用于色块）
    title_font: str = "Microsoft YaHei"
    body_font: str = "Microsoft YaHei"
    mono_font: str = "Cascadia Mono"


THEMES: dict[str, Theme] = {
    "midnight": Theme(
        name="midnight",
        bg="0B1020",
        fg="F5F7FF",
        muted="9AA4C0",
        accent="5B8CFF",
        accent_soft="1B2544",
    ),
    "paper": Theme(
        name="paper",
        bg="F7F5F0",
        fg="1F2328",
        muted="6B7280",
        accent="C2410C",
        accent_soft="EDE7DC",
    ),
    "ocean": Theme(
        name="ocean",
        bg="062B3A",
        fg="EAF6FA",
        muted="8FB8C4",
        accent="2DD4BF",
        accent_soft="0B3C4E",
    ),
}


def get_theme(name: str) -> Theme:
    """未知主题名回退到 midnight，保证渲染永不因主题缺失失败。"""
    return THEMES.get((name or "").strip().lower(), THEMES["midnight"])

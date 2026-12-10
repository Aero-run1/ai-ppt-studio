"""PPTX 渲染层：全项目唯一直接依赖 python-pptx 的地方。

分层原则（移植自 PptxGenJS 的「高层 API / 底层 XML」切分）：
- 上游只给 DeckSpec，本层负责把语义版式翻译成形状、文本框、表格；
- 新增版式 = 写一个 _layout_* 函数并注册到 _LAYOUTS，上游零改动；
- 颜色、字体全部来自 Theme，不在本层写死。
"""

from __future__ import annotations

from pathlib import Path

from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.oxml.ns import qn
from pptx.util import Inches, Pt

from ..models import DeckSpec, Layout, SlideSpec
from ..theme import Theme, get_theme

SLIDE_W = Inches(13.333)
SLIDE_H = Inches(7.5)
MARGIN_X = Inches(0.95)
CONTENT_W = SLIDE_W - 2 * MARGIN_X


# ---------- 基础绘制工具 ----------

def _rgb(hex_color: str) -> RGBColor:
    return RGBColor.from_string(hex_color)


def _paint_bg(slide, theme: Theme) -> None:
    fill = slide.background.fill
    fill.solid()
    fill.fore_color.rgb = _rgb(theme.bg)


def _rect(slide, x, y, w, h, color: str) -> None:
    shape = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, x, y, w, h)
    shape.fill.solid()
    shape.fill.fore_color.rgb = _rgb(color)
    shape.line.fill.background()
    shape.shadow.inherit = False


def _apply_font(run, font_name: str) -> None:
    """同时设置拉丁与东亚字体，避免中文回退到默认宋体。"""
    run.font.name = font_name
    try:
        rpr = run._r.get_or_add_rPr()
        latin = rpr.find(qn("a:latin"))
        if latin is None:
            return
        east_asian = rpr.find(qn("a:ea"))
        if east_asian is None:
            east_asian = rpr.makeelement(qn("a:ea"), {})
            latin.addnext(east_asian)
        east_asian.set("typeface", font_name)
    except Exception:  # 字体标记失败不应阻断出片
        pass


def _style_run(run, *, size: float, color: str, bold: bool = False, font: str | None = None,
               italic: bool = False) -> None:
    run.font.size = Pt(size)
    run.font.bold = bold
    run.font.italic = italic
    run.font.color.rgb = _rgb(color)
    if font:
        _apply_font(run, font)


def _textbox(slide, x, y, w, h, text: str, *, size: float, color: str, bold: bool = False,
             font: str | None = None, align=PP_ALIGN.LEFT, line_spacing: float = 1.15,
             italic: bool = False, anchor=MSO_ANCHOR.TOP):
    box = slide.shapes.add_textbox(x, y, w, h)
    frame = box.text_frame
    frame.word_wrap = True
    frame.margin_left = 0
    frame.margin_right = 0
    frame.margin_top = 0
    frame.margin_bottom = 0
    frame.vertical_anchor = anchor
    paragraph = frame.paragraphs[0]
    paragraph.alignment = align
    paragraph.line_spacing = line_spacing
    run = paragraph.add_run()
    run.text = text
    _style_run(run, size=size, color=color, bold=bold, font=font, italic=italic)
    return box


def _bullets(slide, items: list[str], x, y, w, h, theme: Theme, *, size: float = 20,
             spacing: float = 1.4) -> None:
    box = slide.shapes.add_textbox(x, y, w, h)
    frame = box.text_frame
    frame.word_wrap = True
    frame.margin_left = 0
    frame.margin_right = 0
    frame.margin_top = 0
    frame.margin_bottom = 0

    for index, item in enumerate(items or ["（本页暂无内容）"]):
        paragraph = frame.paragraphs[0] if index == 0 else frame.add_paragraph()
        paragraph.line_spacing = spacing
        paragraph.space_after = Pt(12)

        marker = paragraph.add_run()
        marker.text = "▸  "
        _style_run(marker, size=size, color=theme.accent, bold=True, font=theme.body_font)

        body = paragraph.add_run()
        body.text = item
        _style_run(body, size=size, color=theme.fg, font=theme.body_font)


def _fit_size(text: str, sizes: tuple[float, float, float], limits: tuple[int, int]) -> float:
    """标题越长字号越小，避免换行压住正文。sizes=(大, 中, 小)，limits=(大上限, 中上限)。"""
    length = len(text or "")
    if length <= limits[0]:
        return sizes[0]
    if length <= limits[1]:
        return sizes[1]
    return sizes[2]


def _page_badge(slide, theme: Theme, page: int) -> None:
    """右下角圆形页码徽章，只显示当前页码。封面不显示。"""
    if page <= 1:
        return
    size = Inches(0.42)
    shape = slide.shapes.add_shape(
        MSO_SHAPE.OVAL, SLIDE_W - MARGIN_X - size, SLIDE_H - Inches(0.66), size, size,
    )
    shape.fill.solid()
    shape.fill.fore_color.rgb = _rgb(theme.accent)
    shape.line.fill.background()
    shape.shadow.inherit = False

    frame = shape.text_frame
    frame.word_wrap = False
    frame.margin_left = 0
    frame.margin_right = 0
    frame.margin_top = 0
    frame.margin_bottom = 0
    frame.vertical_anchor = MSO_ANCHOR.MIDDLE
    paragraph = frame.paragraphs[0]
    paragraph.alignment = PP_ALIGN.CENTER
    run = paragraph.add_run()
    run.text = str(page)
    _style_run(run, size=11, color=theme.bg, bold=True, font=theme.title_font)


def _footer(slide, theme: Theme, page: int, deck_title: str, *,
            show_deck_title: bool = True) -> None:
    # 标题页的主标题已经占满视觉中心，再放一遍 deck title 就是纯噪音
    if show_deck_title:
        footer_title = deck_title if len(deck_title) <= 12 else deck_title[:12] + "…"
        _textbox(
            slide, MARGIN_X, SLIDE_H - Inches(0.55), CONTENT_W - Inches(1.5), Inches(0.3),
            footer_title, size=9, color=theme.muted, font=theme.body_font,
        )
    _page_badge(slide, theme, page)


def _style_cell(cell, text: str, size: float, color: str, bold: bool, font: str, fill: str) -> None:
    cell.text = ""
    cell.vertical_anchor = MSO_ANCHOR.MIDDLE
    cell.margin_left = Inches(0.12)
    cell.margin_right = Inches(0.12)
    cell.margin_top = Inches(0.04)
    cell.margin_bottom = Inches(0.04)

    frame = cell.text_frame
    frame.word_wrap = True
    paragraph = frame.paragraphs[0]
    run = paragraph.add_run()
    run.text = text
    _style_run(run, size=size, color=color, bold=bold, font=font)

    cell.fill.solid()
    cell.fill.fore_color.rgb = _rgb(fill)


# ---------- 版式实现（每个函数 = 一种 Layout） ----------

def _layout_title(slide, spec: SlideSpec, theme: Theme, page: int, total: int, deck: DeckSpec) -> None:
    _rect(slide, MARGIN_X, Inches(2.02), Inches(1.15), Inches(0.10), theme.accent)
    _textbox(
        slide, MARGIN_X, Inches(2.32), CONTENT_W - Inches(0.6), Inches(2.0), spec.title,
        size=_fit_size(spec.title, (46, 40, 34), (14, 22)),
        color=theme.fg, bold=True, font=theme.title_font, line_spacing=1.1,
    )
    subtitle = spec.subtitle or deck.subtitle
    if subtitle:
        _textbox(
            slide, MARGIN_X, Inches(4.55), CONTENT_W - Inches(2.0), Inches(0.9), subtitle,
            size=20, color=theme.muted, font=theme.body_font,
        )
    if deck.author:
        _textbox(
            slide, MARGIN_X, Inches(6.30), CONTENT_W, Inches(0.4), deck.author,
            size=13, color=theme.muted, font=theme.body_font,
        )


def _layout_section(slide, spec: SlideSpec, theme: Theme, page: int, total: int, deck: DeckSpec) -> None:
    _rect(slide, MARGIN_X, Inches(2.55), Inches(0.09), Inches(1.55), theme.accent)
    _textbox(
        slide, MARGIN_X + Inches(0.45), Inches(2.55), CONTENT_W - Inches(0.8), Inches(1.0),
        spec.title, size=_fit_size(spec.title, (40, 34, 30), (12, 20)),
        color=theme.fg, bold=True, font=theme.title_font,
    )
    if spec.subtitle:
        _textbox(
            slide, MARGIN_X + Inches(0.47), Inches(3.60), CONTENT_W - Inches(1.2), Inches(0.7),
            spec.subtitle, size=18, color=theme.muted, font=theme.body_font,
        )


def _layout_bullets(slide, spec: SlideSpec, theme: Theme, page: int, total: int, deck: DeckSpec) -> None:
    _textbox(
        slide, MARGIN_X, Inches(1.16), CONTENT_W, Inches(0.95), spec.title,
        size=_fit_size(spec.title, (34, 30, 26), (16, 24)),
        color=theme.fg, bold=True, font=theme.title_font,
    )
    _bullets(
        slide, spec.bullets, MARGIN_X + Inches(0.03), Inches(2.30), CONTENT_W - Inches(0.75),
        Inches(4.2), theme, size=20,
    )


def _layout_two_column(slide, spec: SlideSpec, theme: Theme, page: int, total: int, deck: DeckSpec) -> None:
    _textbox(
        slide, MARGIN_X, Inches(1.16), CONTENT_W, Inches(0.95), spec.title,
        size=_fit_size(spec.title, (34, 30, 26), (16, 24)),
        color=theme.fg, bold=True, font=theme.title_font,
    )
    gap = Inches(0.7)
    column_w = (CONTENT_W - gap) / 2
    columns = (
        (MARGIN_X, spec.left_title or "左栏", spec.left),
        (MARGIN_X + column_w + gap, spec.right_title or "右栏", spec.right),
    )
    for x, heading, items in columns:
        _textbox(
            slide, x, Inches(2.20), column_w, Inches(0.45), heading,
            size=18, color=theme.accent, bold=True, font=theme.title_font,
        )
        _rect(slide, x, Inches(2.72), int(column_w), Inches(0.02), theme.accent_soft)
        _bullets(
            slide, items, x, Inches(2.95), column_w, Inches(3.5), theme, size=17, spacing=1.35,
        )


def _layout_quote(slide, spec: SlideSpec, theme: Theme, page: int, total: int, deck: DeckSpec) -> None:
    # 标题必须渲染，否则目录里的条目在正文找不到对应页
    if spec.title:
        _textbox(
            slide, MARGIN_X, Inches(1.16), CONTENT_W, Inches(0.95), spec.title,
            size=_fit_size(spec.title, (34, 30, 26), (16, 24)),
            color=theme.fg, bold=True, font=theme.title_font,
        )

    bar_w = Inches(0.9)
    _rect(slide, int((SLIDE_W - bar_w) / 2), Inches(2.45), bar_w, Inches(0.08), theme.accent)
    _textbox(
        slide, MARGIN_X + Inches(0.6), Inches(2.85), CONTENT_W - Inches(1.2), Inches(1.9),
        f"“{spec.quote or spec.title}”", size=32, color=theme.fg, bold=True,
        font=theme.title_font, align=PP_ALIGN.CENTER, line_spacing=1.3,
    )
    if spec.quote_by:
        _textbox(
            slide, MARGIN_X, Inches(5.05), CONTENT_W, Inches(0.5), spec.quote_by,
            size=17, color=theme.muted, font=theme.body_font, align=PP_ALIGN.CENTER,
        )


def _layout_table(slide, spec: SlideSpec, theme: Theme, page: int, total: int, deck: DeckSpec) -> None:
    _textbox(
        slide, MARGIN_X, Inches(1.16), CONTENT_W, Inches(0.95), spec.title,
        size=_fit_size(spec.title, (34, 30, 26), (16, 24)),
        color=theme.fg, bold=True, font=theme.title_font,
    )

    headers = list(spec.table_headers) or ["列 1", "列 2"]
    column_count = len(headers)
    rows = [list(row) for row in spec.table_rows] or [["—"] * column_count]
    rows = [(row + ["—"] * column_count)[:column_count] for row in rows]
    row_count = len(rows) + 1

    table_w = CONTENT_W - Inches(0.1)
    row_h = Inches(0.52)
    shape = slide.shapes.add_table(
        row_count, column_count, MARGIN_X, Inches(2.20), table_w, row_h * row_count,
    )
    table = shape.table
    table.first_row = True
    table.horz_banding = False

    column_w = int(table_w / column_count)
    for index in range(column_count):
        table.columns[index].width = column_w
    for index in range(row_count):
        table.rows[index].height = row_h

    for column, text in enumerate(headers):
        _style_cell(table.cell(0, column), text, 15, theme.bg, True, theme.title_font, theme.accent)

    for row_index, row in enumerate(rows, start=1):
        fill = theme.accent_soft if row_index % 2 == 1 else theme.bg
        for column, text in enumerate(row):
            _style_cell(table.cell(row_index, column), text, 14, theme.fg, False, theme.body_font, fill)


def _layout_kpi(slide, spec: SlideSpec, theme: Theme, page: int, total: int, deck: DeckSpec) -> None:
    """关键数字页：2-4 个大数字 + 说明，替代又一条项目符号列表。"""
    _textbox(
        slide, MARGIN_X, Inches(1.16), CONTENT_W, Inches(0.95), spec.title,
        size=_fit_size(spec.title, (34, 30, 26), (16, 24)),
        color=theme.fg, bold=True, font=theme.title_font,
    )

    stats = list(spec.stats)[:4] or [("—", "暂无数据")]
    gap = Inches(0.45)
    width = int((CONTENT_W - gap * (len(stats) - 1)) / len(stats))

    for index, (value, label) in enumerate(stats):
        x = MARGIN_X + index * (width + gap)
        if index > 0:
            _rect(slide, x - int(gap / 2), Inches(2.80), Inches(0.015), Inches(2.0), theme.accent_soft)
        _textbox(
            slide, x, Inches(2.70), width, Inches(1.25), value,
            size=_fit_size(value, (64, 52, 40), (4, 7)),
            color=theme.accent, bold=True, font=theme.title_font,
        )
        _textbox(
            slide, x, Inches(4.05), width, Inches(0.9), label,
            size=15, color=theme.muted, font=theme.body_font, line_spacing=1.3,
        )

    if spec.subtitle:
        _textbox(
            slide, MARGIN_X, Inches(5.35), CONTENT_W, Inches(0.8), spec.subtitle,
            size=17, color=theme.muted, font=theme.body_font,
        )


def _layout_closing(slide, spec: SlideSpec, theme: Theme, page: int, total: int, deck: DeckSpec) -> None:
    _textbox(
        slide, MARGIN_X, Inches(2.85), CONTENT_W, Inches(1.3), spec.title or "谢谢",
        size=_fit_size(spec.title or "谢谢", (54, 46, 38), (6, 12)),
        color=theme.fg, bold=True, font=theme.title_font, align=PP_ALIGN.CENTER,
    )
    bar_w = Inches(1.1)
    _rect(slide, int((SLIDE_W - bar_w) / 2), Inches(4.25), bar_w, Inches(0.08), theme.accent)
    if spec.subtitle:
        _textbox(
            slide, MARGIN_X, Inches(4.55), CONTENT_W, Inches(0.6), spec.subtitle,
            size=18, color=theme.muted, font=theme.body_font, align=PP_ALIGN.CENTER,
        )


_LAYOUTS = {
    Layout.TITLE: _layout_title,
    Layout.SECTION: _layout_section,
    Layout.BULLETS: _layout_bullets,
    Layout.TWO_COLUMN: _layout_two_column,
    Layout.QUOTE: _layout_quote,
    Layout.TABLE: _layout_table,
    Layout.KPI: _layout_kpi,
    Layout.CLOSING: _layout_closing,
}


# ---------- 对外入口 ----------

def render_pptx(deck: DeckSpec, out_path: str | Path) -> Path:
    """把 DeckSpec 渲染为 .pptx，返回实际写入路径。"""
    theme = get_theme(deck.theme)
    presentation = Presentation()
    presentation.slide_width = SLIDE_W
    presentation.slide_height = SLIDE_H
    blank_layout = presentation.slide_layouts[6]

    total = len(deck.slides)
    for page, spec in enumerate(deck.slides, start=1):
        slide = presentation.slides.add_slide(blank_layout)
        _paint_bg(slide, theme)
        renderer = _LAYOUTS.get(spec.layout, _layout_bullets)
        renderer(slide, spec, theme, page, total, deck)
        _footer(slide, theme, page, deck.title, show_deck_title=page > 1)
        if spec.notes:
            slide.notes_slide.notes_text_frame.text = spec.notes

    path = Path(out_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    presentation.save(str(path))
    return path

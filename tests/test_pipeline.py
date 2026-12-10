import re
import tempfile
import unittest
from pathlib import Path

from pptx import Presentation

from ai_ppt.models import Layout
from ai_ppt.outline import build_deck
from ai_ppt.pipeline import run


class PipelineTest(unittest.TestCase):
    def test_offline_pipeline_produces_pptx(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "deck.pptx"
            result = run("AI 自动化制作 PPT", out_path=out, slide_count=7, provider="offline")

            self.assertTrue(out.exists())
            self.assertGreater(out.stat().st_size, 5_000)
            self.assertEqual(result["provider"], "offline")

            presentation = Presentation(str(out))
            self.assertEqual(len(presentation.slides), result["slides"])

    def test_unknown_theme_falls_back_to_midnight(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "deck.pptx"
            result = run("主题回退验证", out_path=out, slide_count=4, theme="not-exist", provider="offline")
            self.assertEqual(result["theme"], "midnight")

    def test_empty_topic_rejected(self):
        with self.assertRaises(ValueError):
            run("   ", out_path="output/should_not_exist.pptx", provider="offline")

    def test_no_duplicate_slides_and_single_title(self):
        page_number = re.compile(r"^\d{1,2}(\s*/\s*\d+)?$")
        for count in (8, 10, 12):
            with tempfile.TemporaryDirectory() as tmp:
                out = Path(tmp) / "deck.pptx"
                result = run("去重验证", out_path=out, slide_count=count, provider="offline")
                presentation = Presentation(str(out))

                pages = []
                for slide in presentation.slides:
                    texts = [
                        shape.text_frame.text.strip()
                        for shape in slide.shapes
                        if shape.has_text_frame and shape.text_frame.text.strip()
                    ]
                    pages.append(texts)

                titles = [texts[0] for texts in pages]
                self.assertEqual(len(titles), len(set(titles)), f"{count} 页出现重复标题: {titles}")

                keys = [tuple(t for t in texts if not page_number.match(t)) for texts in pages]
                self.assertEqual(len(keys), len(set(keys)), f"{count} 页出现整页重复")

                self.assertEqual(
                    sum(1 for text in pages[0] if text == result["title"]), 1,
                    "标题页的 deck 标题只应出现一次",
                )

    def test_p1_quality_checks(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "deck.pptx"
            topic = "面向企业客户的 AI 演示文稿自动化方案"
            run(topic, out_path=out, slide_count=10, provider="offline")
            presentation = Presentation(str(out))
            slides = list(presentation.slides)

            for index, slide in enumerate(slides, start=1):
                notes = slide.notes_slide.notes_text_frame.text.strip() if slide.has_notes_slide else ""
                self.assertTrue(notes, f"第 {index} 页缺备注")

            texts_per_slide = [
                [
                    shape.text_frame.text.strip()
                    for shape in slide.shapes
                    if shape.has_text_frame and shape.text_frame.text.strip()
                ]
                for slide in slides
            ]
            all_texts = [text for texts in texts_per_slide for text in texts]

            self.assertTrue(any("第 4 页" in text for text in texts_per_slide[1]), "目录缺少页码")
            self.assertTrue(any(text.startswith("01") for text in all_texts), "缺少章节过渡页")
            self.assertTrue(any(text == "设计原则" for text in all_texts), "引用页缺少标题")
            self.assertTrue(any(text.endswith("…") for text in texts_per_slide[1]), "页脚未截断长标题")

            headers = []
            for slide in slides:
                for shape in slide.shapes:
                    if getattr(shape, "has_table", False) and shape.has_table:
                        headers = [cell.text for cell in shape.table.rows[0].cells]
            self.assertIn("时间", headers)
            self.assertIn("负责人", headers)

    def test_design_rules(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "deck.pptx"
            run("设计规则验证：面向管理层的自动化方案", out_path=out, slide_count=12, provider="offline")
            presentation = Presentation(str(out))
            placeholder = re.compile(r"(?i)(xxxx|lorem|ipsum|TODO|占位|示例文本)")
            for index, slide in enumerate(presentation.slides, start=1):
                for shape in slide.shapes:
                    if shape.has_text_frame:
                        text = shape.text_frame.text
                        self.assertIsNone(
                            placeholder.search(text),
                            f"第 {index} 页出现占位文案: {text!r}",
                        )

        deck, _ = build_deck("版式节奏验证", slide_count=12, provider_kind="offline")
        layouts = [slide.layout for slide in deck.slides]
        self.assertIn(Layout.KPI, layouts)
        for start in range(len(layouts) - 2):
            triple = layouts[start:start + 3]
            self.assertGreater(len(set(triple)), 1, f"连续三页同版式: {triple}")


if __name__ == "__main__":
    unittest.main()

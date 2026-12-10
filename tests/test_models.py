import unittest

from ai_ppt.models import DeckSpec, Layout, SlideSpec


class ModelsTest(unittest.TestCase):
    def test_unknown_layout_falls_back_to_bullets(self):
        slide = SlideSpec.from_dict({"layout": "unknown", "title": "标题", "bullets": "a\nb"})
        self.assertEqual(slide.layout, Layout.BULLETS)
        self.assertEqual(slide.bullets, ["a", "b"])

    def test_deck_requires_slides(self):
        with self.assertRaises(ValueError):
            DeckSpec.from_dict({"title": "空稿", "slides": []})

    def test_roundtrip_keeps_fields(self):
        raw = {
            "title": "T",
            "theme": "ocean",
            "slides": [
                {
                    "layout": "table",
                    "title": "表",
                    "table_headers": ["A", "B"],
                    "table_rows": [["1", "2"]],
                },
                {"layout": "quote", "title": "引用", "quote": "Q", "quote_by": "B"},
            ],
        }
        deck = DeckSpec.from_dict(raw)
        again = DeckSpec.from_dict(deck.to_dict())

        self.assertEqual(len(again.slides), 2)
        self.assertEqual(again.slides[0].table_rows, [["1", "2"]])
        self.assertEqual(again.slides[1].quote, "Q")
        self.assertEqual(again.theme, "ocean")


if __name__ == "__main__":
    unittest.main()

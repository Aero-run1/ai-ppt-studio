"""命令行入口：python -m ai_ppt.cli --topic "..." --out output/demo.pptx"""

from __future__ import annotations

import argparse
import json
import logging

from .llm.base import LLMError
from .pipeline import run

THEMES = ["midnight", "paper", "ocean"]
PROVIDERS = ["auto", "offline", "openai"]


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="ai-ppt", description="AI 自动化生成 PPT（最小可运行版）")
    parser.add_argument("--topic", required=True, help="演示主题")
    parser.add_argument("--out", default="output/deck.pptx", help="输出 pptx 路径")
    parser.add_argument("--slides", type=int, default=8, help="目标页数（4-20）")
    parser.add_argument("--audience", default="", help="目标受众，可为空")
    parser.add_argument("--theme", default="midnight", choices=THEMES, help="主题")
    parser.add_argument("--provider", default="auto", choices=PROVIDERS, help="内容生成方式")
    return parser


def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    args = build_parser().parse_args(argv)
    try:
        result = run(
            topic=args.topic,
            out_path=args.out,
            slide_count=args.slides,
            audience=args.audience,
            theme=args.theme,
            provider=args.provider,
        )
    except (LLMError, ValueError) as exc:
        logging.getLogger("ai_ppt").error("%s", exc)
        return 2
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

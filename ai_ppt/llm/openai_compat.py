"""OpenAI 兼容接口的 Provider（DeepSeek / 通义 / 智谱 / OpenAI 均可用）。

只用标准库 urllib，避免为一个 HTTP 请求引入额外依赖。
配置优先级：
    AI_PPT_API_KEY  > OPENAI_API_KEY
    AI_PPT_BASE_URL > OPENAI_BASE_URL > https://api.openai.com/v1
    AI_PPT_MODEL    > gpt-4o-mini
"""

from __future__ import annotations

import json
import os
import urllib.error
import urllib.request

from ..models import DeckSpec
from .base import LLMError

_SYSTEM_PROMPT = """你是资深演示文稿策划。根据用户给的主题，输出一份中文演示文稿的 JSON 结构。
只输出 JSON 对象，不要 Markdown 代码块，不要任何解释文字。

JSON 结构：
{
  "title": "整份文稿标题",
  "subtitle": "副标题，可为空",
  "author": "作者，可为空",
  "theme": "midnight | paper | ocean",
  "slides": [
    {
      "layout": "title | section | bullets | two_column | quote | table | kpi | closing",
      "title": "本页标题",
      "subtitle": "",
      "bullets": ["要点1", "要点2"],
      "left_title": "", "left": [], "right_title": "", "right": [],
      "quote": "", "quote_by": "",
      "table_headers": [], "table_rows": [[]],
      "stats": [{"value": "3×", "label": "成稿提速"}],
      "notes": "演讲者备注"
    }
  ]
}

硬性约束：
1. 第一页 layout 必须是 title，最后一页必须是 closing；
2. 第二页建议为 bullets 目录，列出各部分标题；
3. bullets 每页 3-5 条，每条不超过 28 个汉字，不要用「首先/其次」这类口水词；
4. two_column 使用 left_title/left/right_title/right，左右各 2-3 条；
5. table 使用 table_headers + table_rows，3-5 行、2-4 列，单元格不超过 12 字；
6. quote 页使用 quote 与 quote_by；
7. kpi 页使用 stats，2-4 个数字，value 不超过 6 个字符，label 不超过 14 个字；
8. 不要连续两页使用同一种 layout；
9. 每页都要写 notes，给演讲者一句可执行的提示；
10. 不要编造具体数字与来源，宁可写定性判断。
"""


class OpenAICompatProvider:
    name = "openai"

    def __init__(self, api_key: str, base_url: str, model: str, timeout: int = 90):
        self.api_key = api_key
        self.base_url = base_url.rstrip("/")
        self.model = model
        self.timeout = timeout

    @classmethod
    def from_env(cls) -> "OpenAICompatProvider | None":
        api_key = os.getenv("AI_PPT_API_KEY") or os.getenv("OPENAI_API_KEY")
        if not api_key:
            return None
        base_url = (
            os.getenv("AI_PPT_BASE_URL")
            or os.getenv("OPENAI_BASE_URL")
            or "https://api.openai.com/v1"
        )
        model = os.getenv("AI_PPT_MODEL") or "gpt-4o-mini"
        return cls(api_key=api_key, base_url=base_url, model=model)

    def generate(self, topic: str, slide_count: int = 8, audience: str = "") -> DeckSpec:
        topic = (topic or "").strip()
        if not topic:
            raise LLMError("主题不能为空")

        user_prompt = (
            f"主题：{topic}\n"
            f"页数：约 {slide_count} 页\n"
            f"受众：{audience or '通用听众'}\n"
            "请按约定 JSON 结构输出。"
        )
        payload = {
            "model": self.model,
            "temperature": 0.7,
            "messages": [
                {"role": "system", "content": _SYSTEM_PROMPT},
                {"role": "user", "content": user_prompt},
            ],
        }
        request = urllib.request.Request(
            url=f"{self.base_url}/chat/completions",
            data=json.dumps(payload).encode("utf-8"),
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {self.api_key}",
                "User-Agent": "ai-ppt-studio/0.1",
            },
            method="POST",
        )

        try:
            with urllib.request.urlopen(request, timeout=self.timeout) as response:
                data = json.loads(response.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="replace")[:300]
            raise LLMError(f"LLM 接口返回 HTTP {exc.code}: {detail}") from exc
        except Exception as exc:  # 网络、超时、DNS 等统一收敛
            raise LLMError(f"LLM 请求失败: {exc}") from exc

        try:
            content = data["choices"][0]["message"]["content"]
        except (KeyError, IndexError, TypeError) as exc:
            raise LLMError(f"LLM 响应格式异常: {str(data)[:300]}") from exc

        return DeckSpec.from_dict(_extract_json(content))


def _extract_json(text: str) -> dict:
    """兼容 ```json 代码块、前后多余解释文字等情况。"""
    text = (text or "").strip()
    if text.startswith("```"):
        text = "\n".join(
            line for line in text.splitlines() if not line.strip().startswith("```")
        ).strip()

    start = text.find("{")
    end = text.rfind("}")
    if start == -1 or end <= start:
        raise LLMError("模型未返回 JSON 对象")

    try:
        return json.loads(text[start : end + 1])
    except json.JSONDecodeError as exc:
        raise LLMError(f"模型返回的 JSON 无法解析: {exc}") from exc

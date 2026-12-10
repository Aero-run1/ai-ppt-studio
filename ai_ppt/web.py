"""本地 Web 界面：输入主题 → 生成 → 下载 pptx。

只用标准库 http.server，不引入额外依赖。
启动：python -m ai_ppt.web --port 8000
页面文件：ai_ppt/webui/index.html（每次请求都重新读取，改完刷新即可生效）
"""

from __future__ import annotations

import argparse
import json
import logging
import re
import uuid
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlparse

from .llm.base import LLMError
from .pipeline import run

logger = logging.getLogger("ai_ppt.web")

OUTPUT_DIR = Path("output/web")
HTML_PATH = Path(__file__).resolve().parent / "webui" / "index.html"
SAFE_NAME = re.compile(r"^[a-f0-9]{10}\.pptx$")
PPTX_TYPE = "application/vnd.openxmlformats-officedocument.presentationml.presentation"
THEMES = ("midnight", "paper", "ocean")


class Handler(BaseHTTPRequestHandler):
    server_version = "AiPptStudio/0.1"

    def log_message(self, fmt, *args):  # 请求日志降级为 debug，避免刷屏
        logger.debug("%s - %s", self.address_string(), fmt % args)

    def do_GET(self):
        path = urlparse(self.path).path
        if path in ("/", "/index.html"):
            self._send_html()
        elif path == "/api/health":
            self._send_json({"ok": True})
        elif path.startswith("/download/"):
            self._send_download(unquote(path[len("/download/"):]))
        else:
            self._send_json({"error": "页面不存在"}, HTTPStatus.NOT_FOUND)

    def do_POST(self):
        if urlparse(self.path).path != "/api/generate":
            self._send_json({"error": "接口不存在"}, HTTPStatus.NOT_FOUND)
            return

        payload = self._read_json()
        if payload is None:
            return

        topic = str(payload.get("topic", "")).strip()
        if not topic:
            self._send_json({"error": "请填写演示主题"}, HTTPStatus.BAD_REQUEST)
            return
        if len(topic) > 120:
            self._send_json({"error": "主题不能超过 120 个字符"}, HTTPStatus.BAD_REQUEST)
            return

        try:
            slides = int(payload.get("slides", 8))
        except (TypeError, ValueError):
            slides = 8
        slides = max(4, min(slides, 20))

        theme = str(payload.get("theme", "midnight"))
        if theme not in THEMES:
            theme = "midnight"

        provider = str(payload.get("provider", "auto"))
        if provider not in ("auto", "offline"):
            provider = "auto"

        audience = str(payload.get("audience", "")).strip()[:60]
        name = f"{uuid.uuid4().hex[:10]}.pptx"

        try:
            result = run(
                topic=topic,
                out_path=OUTPUT_DIR / name,
                slide_count=slides,
                audience=audience,
                theme=theme,
                provider=provider,
            )
        except (LLMError, ValueError) as exc:
            self._send_json({"error": str(exc)}, HTTPStatus.BAD_REQUEST)
            return
        except Exception as exc:  # 渲染失败也要给页面一个可读错误
            logger.exception("生成失败")
            self._send_json({"error": f"生成失败: {exc}"}, HTTPStatus.INTERNAL_SERVER_ERROR)
            return

        self._send_json({**result, "download": f"/download/{name}"})

    # ---------- 内部工具 ----------

    def _read_json(self):
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            length = 0
        if length <= 0:
            self._send_json({"error": "请求体为空"}, HTTPStatus.BAD_REQUEST)
            return None
        if length > 100_000:
            self._send_json({"error": "请求体过大"}, HTTPStatus.REQUEST_ENTITY_TOO_LARGE)
            return None
        try:
            data = json.loads(self.rfile.read(length).decode("utf-8"))
        except (json.JSONDecodeError, UnicodeDecodeError):
            self._send_json({"error": "请求 JSON 解析失败"}, HTTPStatus.BAD_REQUEST)
            return None
        if not isinstance(data, dict):
            self._send_json({"error": "请求体必须是 JSON 对象"}, HTTPStatus.BAD_REQUEST)
            return None
        return data

    def _send_json(self, payload: dict, status: HTTPStatus = HTTPStatus.OK) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _send_html(self) -> None:
        body = HTML_PATH.read_text(encoding="utf-8").encode("utf-8")
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _send_download(self, name: str) -> None:
        if not SAFE_NAME.fullmatch(name):
            self._send_json({"error": "文件名不合法"}, HTTPStatus.BAD_REQUEST)
            return
        path = (OUTPUT_DIR / name).resolve()
        if not path.is_file():
            self._send_json({"error": "文件不存在"}, HTTPStatus.NOT_FOUND)
            return
        data = path.read_bytes()
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", PPTX_TYPE)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Content-Disposition", f'attachment; filename="{name}"')
        self.end_headers()
        self.wfile.write(data)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="ai-ppt-web", description="AI PPT Studio 本地网页版")
    parser.add_argument("--host", default="127.0.0.1", help="监听地址")
    parser.add_argument("--port", type=int, default=8000, help="端口")
    args = parser.parse_args(argv)

    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    server = ThreadingHTTPServer((args.host, args.port), Handler)
    logger.info("AI PPT Studio 已启动: http://%s:%s", args.host, args.port)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

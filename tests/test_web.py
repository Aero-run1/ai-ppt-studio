import json
import threading
import unittest
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer

from ai_ppt.web import Handler


class WebTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.base = f"http://127.0.0.1:{cls.server.server_port}"

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()

    def test_index_page(self):
        with urllib.request.urlopen(self.base + "/", timeout=10) as response:
            html = response.read().decode("utf-8")
        self.assertIn("AI PPT Studio", html)
        self.assertIn("/api/generate", html)

    def test_generate_and_download(self):
        payload = json.dumps({"topic": "网站端到端验证", "slides": 5, "provider": "offline"}).encode("utf-8")
        request = urllib.request.Request(
            self.base + "/api/generate",
            data=payload,
            headers={"Content-Type": "application/json"},
        )
        with urllib.request.urlopen(request, timeout=60) as response:
            result = json.loads(response.read().decode("utf-8"))

        self.assertEqual(result["slides"], 5)
        self.assertEqual(result["provider"], "offline")
        self.assertTrue(result["download"].startswith("/download/"))

        with urllib.request.urlopen(self.base + result["download"], timeout=30) as response:
            self.assertEqual(response.status, 200)
            self.assertTrue(response.headers["Content-Type"].startswith(
                "application/vnd.openxmlformats-officedocument.presentationml.presentation"
            ))
            self.assertGreater(len(response.read()), 5000)

    def test_empty_topic_rejected(self):
        payload = json.dumps({"topic": "  "}).encode("utf-8")
        request = urllib.request.Request(
            self.base + "/api/generate",
            data=payload,
            headers={"Content-Type": "application/json"},
        )
        with self.assertRaises(urllib.error.HTTPError) as ctx:
            urllib.request.urlopen(request, timeout=10)
        self.assertEqual(ctx.exception.code, 400)
        ctx.exception.close()


if __name__ == "__main__":
    unittest.main()

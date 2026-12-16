"""Local development server for MBCT API without Azure Functions Core Tools.

Run with: python run_local.py

Serves the frontend index.html for all non-API routes so that client-side
navigation (/.auth/login, /admin/media, /ai/assistant) works correctly.
"""
import json
import re
from http.server import HTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs
from pathlib import Path

import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))

from function_app import (
    get_health,
    get_media,
    post_media_bulk,
    put_media_thumbnail,
    patch_media,
    post_ai_chat,
    _request_id,
)

# Path to the frontend's index.html (served for SPA routes)
FRONTEND_DIR = Path(__file__).resolve().parents[1] / "mbct-web"
INDEX_HTML = FRONTEND_DIR / "index.html"


class MockRequest:
    def __init__(self, method, url, headers, body, params=None):
        self.method = method
        self.url = url
        self.headers = headers or {}
        self.params = params or {}
        self._body = body

    def get_json(self):
        if not self._body:
            raise ValueError("No body")
        return json.loads(self._body)

    @property
    def files(self):
        return MockFileDict()

    @property
    def form(self):
        return MockFormDict()


class MockFileDict:
    def getlist(self, key):
        return []

    def get(self, key):
        return None


class MockFormDict:
    def get(self, key):
        return None


ROUTES = [
    (re.compile(r"^/api/health$"), "GET", get_health),
    (re.compile(r"^/api/media$"), "GET", get_media),
    (re.compile(r"^/api/media$"), "PATCH", patch_media),
    (re.compile(r"^/api/media/bulk$"), "POST", post_media_bulk),
    (re.compile(r"^/api/media/thumbnail$"), "PUT", put_media_thumbnail),
    (re.compile(r"^/api/ai/chat$"), "POST", post_ai_chat),
]


def _serve_file(handler: BaseHTTPRequestHandler, file_path: Path, content_type: str):
    """Serve a file with the given content type."""
    if not file_path.exists():
        handler.send_response(404)
        handler.send_header("Content-Type", "application/json")
        handler.end_headers()
        handler.wfile.write(b'{"error":"file not found"}')
        return
    handler.send_response(200)
    handler.send_header("Content-Type", content_type)
    handler.end_headers()
    with open(file_path, "rb") as f:
        handler.wfile.write(f.read())


class Handler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        print(f"{self.address_string()} - {format % args}")

    def do_GET(self):
        self._handle()

    def do_POST(self):
        self._handle()

    def do_PATCH(self):
        self._handle()

    def do_PUT(self):
        self._handle()

    def _handle(self):
        parsed = urlparse(self.path)
        path = parsed.path
        params = parse_qs(parsed.query)
        params = {k: v[0] if len(v) == 1 else v for k, v in params.items()}

        content_length = int(self.headers.get("Content-Length", 0))
        body = self.rfile.read(content_length) if content_length else b""

        req = MockRequest(
            method=self.command,
            url=path,
            headers=dict(self.headers),
            body=body,
            params=params,
        )

        req_id = _request_id(req)

        # API routes
        for pattern, method, handler_func in ROUTES:
            if pattern.match(path) and self.command == method:
                try:
                    resp = handler_func(req)
                    self.send_response(resp.status_code)
                    for key, val in resp.headers.items():
                        self.send_header(key, val)
                    self.end_headers()
                    self.wfile.write(resp.get_body())
                except Exception as e:
                    print(f"Error: {e}")
                    self.send_response(500)
                    self.send_header("Content-Type", "application/json")
                    self.end_headers()
                    self.wfile.write(
                        json.dumps(
                            {
                                "error": {
                                    "code": "INTERNAL_ERROR",
                                    "message": str(e),
                                    "details": None,
                                    "requestId": req_id,
                                }
                            }
                        ).encode()
                    )
                return

        # Auth routes: serve index.html so SPA handles them (SignInPage, etc.)
        if path == "/.auth/me" or path.startswith("/.auth/logout"):
            # Let the Vite proxy handle these (they return JSON/redirects)
            self.send_response(404)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(
                json.dumps(
                    {
                        "error": {
                            "code": "NOT_FOUND",
                            "message": "Route handled by frontend proxy",
                            "details": None,
                            "requestId": req_id,
                        }
                    }
                ).encode()
            )
            return

        # All other routes (/.auth/login/*, /admin/media, /ai/assistant, /)
        # Serve the frontend index.html so React Router handles client-side navigation
        _serve_file(self, INDEX_HTML, "text/html")


if __name__ == "__main__":
    server = HTTPServer(("127.0.0.1", 7071), Handler)
    print("MBCT API running on http://127.0.0.1:7071")
    print("Serving frontend SPA for non-API routes")
    print("Press Ctrl+C to stop")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down...")
        server.shutdown()
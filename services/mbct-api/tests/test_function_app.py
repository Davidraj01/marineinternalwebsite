import base64
import json
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

import azure.functions as func

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import function_app


def _auth_headers(user_id: str = "user-1", roles: list[str] | None = None) -> dict[str, str]:
    principal = base64.b64encode(
        json.dumps({"userId": user_id, "userRoles": roles if roles is not None else ["authenticated", "Administrator"]}).encode("utf-8")
    ).decode("ascii")
    return {"x-ms-client-principal": principal}


class FunctionAppHttpTests(unittest.TestCase):
    @patch("function_app.check_health", return_value=(True, {"config": "ok", "database": "ok"}))
    def test_health_endpoint_returns_200_and_request_id(self, _check_health):
        req = func.HttpRequest(method="GET", url="/api/health", body=b"", headers={"x-request-id": "req-123"})
        resp = function_app.get_health(req)

        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.headers.get("X-Request-Id"), "req-123")
        payload = json.loads(resp.get_body().decode("utf-8"))
        self.assertEqual(payload["status"], "ok")

    def test_protected_routes_require_authentication(self):
        req = func.HttpRequest(method="PATCH", url="/api/media", params={"media_id": "1"}, body=b'{"caption":"x"}')
        resp = function_app.patch_media(req)
        self.assertEqual(resp.status_code, 401)

        thumb_req = func.HttpRequest(method="PUT", url="/api/media/thumbnail", params={"media_id": "1"}, body=b"")
        thumb_resp = function_app.put_media_thumbnail(thumb_req)
        self.assertEqual(thumb_resp.status_code, 401)

        media_req = func.HttpRequest(method="GET", url="/api/media", body=b"")
        media_resp = function_app.get_media(media_req)
        self.assertEqual(media_resp.status_code, 401)

    def test_routes_reject_signed_in_user_without_allowed_role(self):
        req = func.HttpRequest(
            method="GET",
            url="/api/media",
            headers=_auth_headers(roles=["authenticated"]),
            body=b"",
        )
        resp = function_app.get_media(req)
        self.assertEqual(resp.status_code, 401)

    def test_malformed_json_returns_400_instead_of_500(self):
        req = func.HttpRequest(
            method="PATCH",
            url="/api/media",
            params={"media_id": "1"},
            headers=_auth_headers(),
            body=b"{not-valid-json",
        )
        resp = function_app.patch_media(req)
        self.assertEqual(resp.status_code, 400)
        payload = json.loads(resp.get_body().decode("utf-8"))
        self.assertEqual(payload["error"]["code"], "VALIDATION_ERROR")

        ai_req = func.HttpRequest(method="POST", url="/api/ai/chat", headers=_auth_headers(), body=b"{bad-json")
        ai_resp = function_app.post_ai_chat(ai_req)
        self.assertEqual(ai_resp.status_code, 400)

    @patch("function_app.list_media", return_value={"items": [], "nextCursor": None})
    def test_get_media_returns_items_with_security_headers(self, _list_media):
        req = func.HttpRequest(method="GET", url="/api/media", headers=_auth_headers(), body=b"")
        resp = function_app.get_media(req)

        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.headers.get("X-Content-Type-Options"), "nosniff")
        self.assertEqual(resp.headers.get("Cache-Control"), "no-store")
        self.assertTrue(resp.headers.get("X-Request-Id"))


if __name__ == "__main__":
    unittest.main()

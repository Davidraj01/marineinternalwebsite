import sys
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import ai_service


class AIServiceTests(unittest.TestCase):
    def test_validate_chat_request_rejects_empty_oversized_and_invalid_language(self):
        with self.assertRaises(ai_service.AIError) as empty_ctx:
            ai_service.validate_chat_request("   ", "auto")
        self.assertEqual(empty_ctx.exception.status_code, 400)

        with self.assertRaises(ai_service.AIError) as long_ctx:
            ai_service.validate_chat_request("a" * (ai_service.MAX_MESSAGE_LENGTH + 1), "auto")
        self.assertEqual(long_ctx.exception.status_code, 400)

        with self.assertRaises(ai_service.AIError) as lang_ctx:
            ai_service.validate_chat_request("Hello", "klingon")
        self.assertEqual(lang_ctx.exception.status_code, 400)

    @patch("ai_service.get_ai_client")
    def test_chat_completion_detects_tamil_and_returns_response(self, get_client):
        client = MagicMock()
        choice = MagicMock()
        choice.message.content = "கடல் ஆமைகள் பாதுகாக்கப்பட வேண்டும்."
        client.chat.completions.create.return_value = MagicMock(choices=[choice])
        get_client.return_value = ("groq", client)

        result = ai_service.chat_completion("கடல் ஆமை பற்றி கூறுங்கள்", "auto")

        self.assertEqual(result["response"], "கடல் ஆமைகள் பாதுகாக்கப்பட வேண்டும்.")
        self.assertEqual(result["language"], "auto")
        call_kwargs = client.chat.completions.create.call_args.kwargs
        self.assertIn("Please respond in Tamil", call_kwargs["messages"][0]["content"])

    @patch("ai_service.get_ai_client")
    def test_chat_completion_maps_auth_and_timeout_errors(self, get_client):
        client = MagicMock()
        client.chat.completions.create.side_effect = RuntimeError("Invalid API key provided")
        get_client.return_value = ("groq", client)

        with self.assertRaises(ai_service.AIError) as auth_ctx:
            ai_service.chat_completion("Hello", "english")
        self.assertEqual(auth_ctx.exception.code, "CONFIGURATION_ERROR")
        self.assertEqual(auth_ctx.exception.status_code, 503)

        client.chat.completions.create.side_effect = TimeoutError("Request timed out")
        with self.assertRaises(ai_service.AIError) as timeout_ctx:
            ai_service.chat_completion("Hello", "english")
        self.assertEqual(timeout_ctx.exception.code, "GATEWAY_TIMEOUT")
        self.assertEqual(timeout_ctx.exception.status_code, 504)


if __name__ == "__main__":
    unittest.main()

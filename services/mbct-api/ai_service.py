import logging
import os
import sys
from pathlib import Path
from typing import Any

from dotenv import load_dotenv

logger = logging.getLogger("mbct.ai")

PROJECT_ROOT = Path(__file__).resolve().parents[2]
load_dotenv(PROJECT_ROOT / ".env")

try:
    from openai import OpenAI
except ImportError:
    OpenAI = None

Groq = None
GroqImportError: Exception | None = None
try:
    from groq import Groq
except ImportError as error:
    # Graceful fallback for local Windows dev if Functions host didn't inject the workspace venv.
    fallback_site_packages = PROJECT_ROOT / "venv" / "Lib" / "site-packages"
    if fallback_site_packages.is_dir() and str(fallback_site_packages) not in sys.path:
        sys.path.insert(0, str(fallback_site_packages))
        try:
            from groq import Groq
        except Exception as nested_error:
            GroqImportError = nested_error
            logger.exception("Failed to import Groq SDK from fallback venv")
    else:
        GroqImportError = error
except Exception as error:
    GroqImportError = error
    logger.exception("Failed to import Groq SDK")

MAX_MESSAGE_LENGTH = 4000
AI_TIMEOUT_SECONDS = 30.0
SUPPORTED_LANGUAGES = {"auto", "english", "tamil"}
TAMIL_CHAR_SET = set("அஆஇஈஉஊ஋஌எஏஐஒஓஔகஙசஜஞடணதநபமயரறலளழவஶஷஸஹ")

SYSTEM_PROMPT = """You are MBCT's Marine Biodiversity Knowledge Assistant. You help users learn about marine life, ocean conservation, and biodiversity.

Your expertise includes:
- Marine species identification and behavior
- Ocean ecosystems and habitats
- Conservation status of marine animals
- Threats to marine biodiversity
- Sustainable practices for ocean protection

Guidelines:
- Answer in English if the user asks in English
- Answer in Tamil if the user asks in Tamil (தமிழ்)
- Provide accurate, science-based information
- If uncertain, say so rather than guessing
- Keep responses concise but informative
- Focus on actionable conservation advice when relevant

When answering in Tamil, use natural, conversational Tamil that's easy to understand."""


class AIError(Exception):
    def __init__(self, code: str, message: str, status_code: int):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


def get_ai_client():
    groq_api_key = os.environ.get("GROQ_API_KEY")
    if groq_api_key:
        if Groq is None:
            detail = str(GroqImportError) if GroqImportError else "Groq library not installed"
            raise AIError("SERVICE_UNAVAILABLE", f"Groq library could not be loaded: {detail}", 503)
        return "groq", Groq(api_key=groq_api_key, timeout=AI_TIMEOUT_SECONDS)

    openai_api_key = os.environ.get("OPENAI_API_KEY")
    if openai_api_key:
        if OpenAI is None:
            raise AIError("SERVICE_UNAVAILABLE", "OpenAI library not installed.", 503)
        return "openai", OpenAI(api_key=openai_api_key, timeout=AI_TIMEOUT_SECONDS)

    raise AIError("CONFIGURATION_ERROR", "Set GROQ_API_KEY in the .env file.", 503)


def validate_chat_request(message: Any, language: Any) -> tuple[str, str]:
    if not isinstance(message, str) or not message.strip():
        raise AIError("VALIDATION_ERROR", "Message is required.", 400)
    cleaned_message = message.strip()
    if len(cleaned_message) > MAX_MESSAGE_LENGTH:
        raise AIError("VALIDATION_ERROR", f"Message must be {MAX_MESSAGE_LENGTH} characters or fewer.", 400)

    normalized_language = "auto" if language is None else language
    if not isinstance(normalized_language, str) or normalized_language not in SUPPORTED_LANGUAGES:
        raise AIError("VALIDATION_ERROR", "language must be one of: auto, english, tamil.", 400)

    return cleaned_message, normalized_language


def chat_completion(message: str, language: str = "auto") -> dict[str, Any]:
    cleaned_message, normalized_language = validate_chat_request(message, language)

    try:
        provider, client = get_ai_client()

        system_prompt = SYSTEM_PROMPT
        if normalized_language == "tamil" or any(char in TAMIL_CHAR_SET for char in cleaned_message):
            system_prompt += " Please respond in Tamil (தமிழ்)."

        if provider == "openai":
            response = client.responses.create(
                model="gpt-4o-mini",
                instructions=system_prompt,
                input=cleaned_message,
                max_output_tokens=500,
            )
            content = getattr(response, "output_text", None)
        else:
            response = client.chat.completions.create(
                model="openai/gpt-oss-20b",
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": cleaned_message},
                ],
                max_tokens=500,
                temperature=0.7,
            )
            choices = getattr(response, "choices", None) or []
            content = choices[0].message.content if choices else None

        if not content or not str(content).strip():
            raise AIError("SERVICE_ERROR", "The AI provider returned an empty response.", 502)

        return {
            "response": str(content).strip(),
            "language": normalized_language,
        }
    except AIError:
        raise
    except Exception as error:
        logger.exception("AI provider error")
        lowered = str(error).lower()
        if "api key" in lowered or "authentication" in lowered:
            raise AIError("CONFIGURATION_ERROR", "The AI API key is invalid or expired.", 503) from error
        if "model" in lowered and "not found" in lowered:
            raise AIError("SERVICE_UNAVAILABLE", "The selected Groq model is unavailable.", 503) from error
        if "timeout" in lowered or "timed out" in lowered:
            raise AIError("GATEWAY_TIMEOUT", "The AI provider timed out. Please try again.", 504) from error
        raise AIError("SERVICE_ERROR", "Failed to get AI response.", 500) from error

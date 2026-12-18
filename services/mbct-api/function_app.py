import base64
import binascii
import json
import logging
from pathlib import Path
import time
from typing import Any
import uuid

import azure.functions as func
from dotenv import load_dotenv

from ai_service import AIError, chat_completion
from media_service import (
    ApiError,
    ConfigurationError,
    DatabaseUnavailable,
    check_health,
    list_media,
    parse_pagination,
    update_media,
    update_thumbnail,
    upload_bulk,
)

PROJECT_ROOT = Path(__file__).resolve().parents[2]
load_dotenv(PROJECT_ROOT / ".env")

logger = logging.getLogger("mbct.api")
app = func.FunctionApp()


def _request_id(request: func.HttpRequest) -> str:
    header_id = request.headers.get("x-request-id")
    if header_id and len(header_id) <= 128:
        return header_id.strip()
    return str(uuid.uuid4())


def json_response(payload: dict[str, Any], status_code: int = 200, request_id: str | None = None) -> func.HttpResponse:
    headers = {
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
    }
    if request_id:
        headers["X-Request-Id"] = request_id
    return func.HttpResponse(
        json.dumps(payload, ensure_ascii=False),
        status_code=status_code,
        mimetype="application/json",
        headers=headers,
    )


def error_response(code: str, message: str, status_code: int, request_id: str | None = None) -> func.HttpResponse:
    return json_response(
        {"error": {"code": code, "message": message, "details": None, "requestId": request_id}},
        status_code,
        request_id=request_id,
    )


ALLOWED_API_ROLES = frozenset({"Management", "Administrator"})


def is_authenticated(request: func.HttpRequest) -> bool:
    """Allow only signed-in users with the Management or Administrator role."""
    principal_header = request.headers.get("x-ms-client-principal")
    if not principal_header:
        return False
    try:
        principal = json.loads(base64.b64decode(principal_header, validate=True))
    except (binascii.Error, ValueError, json.JSONDecodeError):
        return False
    if not isinstance(principal, dict) or not principal.get("userId"):
        return False
    roles = principal.get("userRoles")
    if not isinstance(roles, list):
        return False
    return bool(ALLOWED_API_ROLES.intersection(role for role in roles if isinstance(role, str)))


def handle_error(error: Exception, request_id: str | None = None) -> func.HttpResponse:
    if isinstance(error, ApiError):
        return error_response(error.code, error.message, error.status_code, request_id=request_id)
    if isinstance(error, ConfigurationError):
        logger.exception("[%s] Backend configuration is incomplete", request_id)
        return error_response("SERVICE_UNAVAILABLE", str(error), 503, request_id=request_id)
    if isinstance(error, DatabaseUnavailable):
        logger.exception("[%s] PostgreSQL operation failed", request_id)
        return error_response(
            "SERVICE_UNAVAILABLE",
            "The media database is temporarily unavailable.",
            503,
            request_id=request_id,
        )
    if isinstance(error, AIError):
        logger.warning("[%s] AI assistant error (%s): %s", request_id, error.code, error.message)
        return error_response(error.code, error.message, error.status_code, request_id=request_id)
    logger.exception("[%s] Unhandled API error", request_id)
    return error_response("INTERNAL_ERROR", "The request could not be completed.", 500, request_id=request_id)


def _parse_json_body(request: func.HttpRequest) -> dict[str, Any]:
    try:
        body = request.get_json()
    except (ValueError, TypeError) as error:
        raise ApiError("VALIDATION_ERROR", "Request body must be valid JSON.", 400) from error
    if not isinstance(body, dict) or not body:
        raise ApiError("VALIDATION_ERROR", "Request body is required.", 400)
    return body


def _parse_media_id(request: func.HttpRequest) -> int:
    media_id_str = request.params.get("media_id")
    if not media_id_str:
        raise ApiError("VALIDATION_ERROR", "media_id parameter is required.", 400)
    try:
        media_id = int(media_id_str)
    except ValueError as error:
        raise ApiError("VALIDATION_ERROR", "media_id must be a number.", 400) from error
    if media_id < 1:
        raise ApiError("VALIDATION_ERROR", "media_id must be a positive whole number.", 400)
    return media_id


def _log_request(request_id: str, method: str, path: str, status_code: int, started_at: float) -> None:
    duration_ms = round((time.perf_counter() - started_at) * 1000, 1)
    logger.info("request_id=%s method=%s path=%s status=%d duration_ms=%.1f", request_id, method, path, status_code, duration_ms)


@app.route(route="health", methods=["GET"], auth_level=func.AuthLevel.ANONYMOUS, trigger_arg_name="request")
def get_health(request: func.HttpRequest) -> func.HttpResponse:
    req_id = _request_id(request)
    started_at = time.perf_counter()
    healthy, checks = check_health()
    status_code = 200 if healthy else 503
    response = json_response(
        {"status": "ok" if healthy else "degraded", "service": "mbct-api", "checks": checks},
        status_code=status_code,
        request_id=req_id,
    )
    _log_request(req_id, "GET", "/api/health", status_code, started_at)
    return response


@app.route(route="media", methods=["GET"], auth_level=func.AuthLevel.ANONYMOUS, trigger_arg_name="request")
def get_media(request: func.HttpRequest) -> func.HttpResponse:
    req_id = _request_id(request)
    started_at = time.perf_counter()
    if not is_authenticated(request):
        response = error_response("UNAUTHORIZED", "Sign in with a Management or Administrator account.", 401, request_id=req_id)
        _log_request(req_id, "GET", "/api/media", response.status_code, started_at)
        return response
    try:
        limit, cursor = parse_pagination(request.params)
        payload = list_media(limit=limit, cursor=cursor)
        response = json_response(payload, request_id=req_id)
    except Exception as error:
        response = handle_error(error, request_id=req_id)
    _log_request(req_id, "GET", "/api/media", response.status_code, started_at)
    return response


@app.route(route="media/bulk", methods=["POST"], auth_level=func.AuthLevel.ANONYMOUS, trigger_arg_name="request")
def post_media_bulk(request: func.HttpRequest) -> func.HttpResponse:
    req_id = _request_id(request)
    started_at = time.perf_counter()
    if not is_authenticated(request):
        response = error_response("UNAUTHORIZED", "Sign in with a Management or Administrator account.", 401, request_id=req_id)
        _log_request(req_id, "POST", "/api/media/bulk", response.status_code, started_at)
        return response
    try:
        files = request.files.getlist("files")
        metadata = request.form.get("metadata")
        results = upload_bulk(files=files, metadata_json=metadata)
        success_count = sum(result["status"] == "uploaded" for result in results)
        failure_count = len(results) - success_count
        status_code = 200 if failure_count == 0 else 207
        response = json_response({"results": results}, status_code, request_id=req_id)
    except Exception as error:
        response = handle_error(error, request_id=req_id)
    _log_request(req_id, "POST", "/api/media/bulk", response.status_code, started_at)
    return response


@app.route(route="media/thumbnail", methods=["PUT"], auth_level=func.AuthLevel.ANONYMOUS, trigger_arg_name="request")
def put_media_thumbnail(request: func.HttpRequest) -> func.HttpResponse:
    req_id = _request_id(request)
    started_at = time.perf_counter()
    if not is_authenticated(request):
        response = error_response("UNAUTHORIZED", "Sign in with a Management or Administrator account.", 401, request_id=req_id)
        _log_request(req_id, "PUT", "/api/media/thumbnail", response.status_code, started_at)
        return response
    try:
        media_id = _parse_media_id(request)
        thumbnail_file = request.files.get("thumbnail")
        if not thumbnail_file:
            raise ApiError("VALIDATION_ERROR", "Thumbnail file is required.", 400)
        result = update_thumbnail(media_id=media_id, thumbnail_file=thumbnail_file)
        response = json_response(result, request_id=req_id)
    except Exception as error:
        response = handle_error(error, request_id=req_id)
    _log_request(req_id, "PUT", "/api/media/thumbnail", response.status_code, started_at)
    return response


@app.route(route="media", methods=["PATCH"], auth_level=func.AuthLevel.ANONYMOUS, trigger_arg_name="request")
def patch_media(request: func.HttpRequest) -> func.HttpResponse:
    req_id = _request_id(request)
    started_at = time.perf_counter()
    if not is_authenticated(request):
        response = error_response("UNAUTHORIZED", "Sign in with a Management or Administrator account.", 401, request_id=req_id)
        _log_request(req_id, "PATCH", "/api/media", response.status_code, started_at)
        return response
    try:
        media_id = _parse_media_id(request)
        body = _parse_json_body(request)
        result = update_media(media_id=media_id, updates=body)
        response = json_response(result, request_id=req_id)
    except Exception as error:
        response = handle_error(error, request_id=req_id)
    _log_request(req_id, "PATCH", "/api/media", response.status_code, started_at)
    return response


@app.route(route="ai/chat", methods=["POST"], auth_level=func.AuthLevel.ANONYMOUS, trigger_arg_name="request")
def post_ai_chat(request: func.HttpRequest) -> func.HttpResponse:
    req_id = _request_id(request)
    started_at = time.perf_counter()
    if not is_authenticated(request):
        response = error_response("UNAUTHORIZED", "Sign in with a Management or Administrator account.", 401, request_id=req_id)
        _log_request(req_id, "POST", "/api/ai/chat", response.status_code, started_at)
        return response
    try:
        body = _parse_json_body(request)
        message = body.get("message")
        language = body.get("language", "auto")
        result = chat_completion(message=message, language=language)
        response = json_response(result, request_id=req_id)
    except Exception as error:
        response = handle_error(error, request_id=req_id)
    _log_request(req_id, "POST", "/api/ai/chat", response.status_code, started_at)
    return response

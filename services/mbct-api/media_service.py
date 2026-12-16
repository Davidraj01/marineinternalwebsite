import io
import json
import logging
import os
from concurrent.futures import ThreadPoolExecutor, as_completed
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import cloudinary
import cloudinary.uploader
import psycopg2
from cloudinary.exceptions import Error as CloudinaryError
from psycopg2.extras import RealDictCursor
from urllib3.exceptions import HTTPError

from db import get_connection

logger = logging.getLogger("mbct.media")

MAX_FILES_PER_REQUEST = 20
MAX_FILE_BYTES = 200 * 1024 * 1024
MAX_TOTAL_BYTES = 500 * 1024 * 1024
MAX_PAGE_SIZE = 100
MAX_CAPTION_LENGTH = 1000
MAX_SHORT_TEXT_LENGTH = 255
MAX_URL_LENGTH = 2048
ALLOWED_EXTENSIONS = {
    ".jpg": "image",
    ".jpeg": "image",
    ".png": "image",
    ".webp": "image",
    ".gif": "image",
    ".mp4": "video",
    ".mov": "video",
    ".webm": "video",
}
IMAGE_EXTENSIONS = {ext for ext, media_type in ALLOWED_EXTENSIONS.items() if media_type == "image"}


class ApiError(Exception):
    def __init__(self, code: str, message: str, status_code: int):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


class ConfigurationError(Exception):
    pass


class DatabaseUnavailable(Exception):
    pass


@dataclass(frozen=True)
class Settings:
    database_url: str
    cloudinary_cloud_name: str
    cloudinary_api_key: str
    cloudinary_api_secret: str


@dataclass(frozen=True)
class UploadMetadata:
    client_id: str
    file_name: str
    species_id: int
    media_type: str
    caption: str
    photographer: str | None
    license: str | None
    source_url: str | None
    thumbnail_file_name: str | None = None


@dataclass(frozen=True)
class PreparedUpload:
    file_name: str
    media_type: str
    content: bytes
    thumbnail_content: bytes | None = None
    metadata: UploadMetadata | None = None


def load_settings() -> Settings:
    required = (
        "DATABASE_URL",
        "CLOUDINARY_CLOUD_NAME",
        "CLOUDINARY_API_KEY",
        "CLOUDINARY_API_SECRET",
    )
    missing = [key for key in required if not os.environ.get(key)]
    if missing:
        raise ConfigurationError("Missing server-side configuration: " + ", ".join(missing))
    return Settings(
        database_url=os.environ["DATABASE_URL"],
        cloudinary_cloud_name=os.environ["CLOUDINARY_CLOUD_NAME"],
        cloudinary_api_key=os.environ["CLOUDINARY_API_KEY"],
        cloudinary_api_secret=os.environ["CLOUDINARY_API_SECRET"],
    )


@contextmanager
def _database_connection(database_url: str):
    try:
        with get_connection(database_url) as connection:
            yield connection
    except psycopg2.Error as error:
        raise DatabaseUnavailable() from error


def check_health() -> tuple[bool, dict[str, str]]:
    """Verify server configuration and PostgreSQL connectivity without exposing secrets."""
    checks = {"config": "ok", "database": "unknown"}
    try:
        settings = load_settings()
    except ConfigurationError:
        checks["config"] = "missing"
        checks["database"] = "skipped"
        return False, checks

    try:
        with _database_connection(settings.database_url) as connection:
            with connection.cursor() as cursor:
                cursor.execute("SELECT 1")
                cursor.fetchone()
        checks["database"] = "ok"
        return True, checks
    except DatabaseUnavailable:
        checks["database"] = "unavailable"
        return False, checks


def parse_pagination(params: Any) -> tuple[int, int | None]:
    try:
        limit = int(params.get("limit", "25"))
    except (TypeError, ValueError) as error:
        raise ApiError("VALIDATION_ERROR", "limit must be a whole number.", 400) from error
    if limit < 1 or limit > MAX_PAGE_SIZE:
        raise ApiError("VALIDATION_ERROR", f"limit must be between 1 and {MAX_PAGE_SIZE}.", 400)

    raw_cursor = params.get("cursor")
    if raw_cursor in (None, ""):
        return limit, None
    try:
        cursor = int(raw_cursor)
    except (TypeError, ValueError) as error:
        raise ApiError("VALIDATION_ERROR", "cursor must be a positive whole number.", 400) from error
    if cursor < 1:
        raise ApiError("VALIDATION_ERROR", "cursor must be a positive whole number.", 400)
    return limit, cursor


def list_media(limit: int, cursor: int | None) -> dict[str, Any]:
    settings = load_settings()
    with _database_connection(settings.database_url) as connection:
        try:
            with connection.cursor(cursor_factory=RealDictCursor) as database_cursor:
                if cursor is None:
                    database_cursor.execute(
                        """
                        SELECT sm.id, sm.species_id, sm.media_type, sm.file_url, sm.caption,
                               sm.photographer, sm.license, sm.source_url, sm.thumbnail_url,
                               s.common_name_en, s.scientific_name
                        FROM species_media sm
                        LEFT JOIN species s ON s.id = sm.species_id
                        ORDER BY sm.id DESC
                        LIMIT %s
                        """,
                        (limit + 1,),
                    )
                else:
                    database_cursor.execute(
                        """
                        SELECT sm.id, sm.species_id, sm.media_type, sm.file_url, sm.caption,
                               sm.photographer, sm.license, sm.source_url, sm.thumbnail_url,
                               s.common_name_en, s.scientific_name
                        FROM species_media sm
                        LEFT JOIN species s ON s.id = sm.species_id
                        WHERE sm.id < %s
                        ORDER BY sm.id DESC
                        LIMIT %s
                        """,
                        (cursor, limit + 1),
                    )
                rows = [dict(row) for row in database_cursor.fetchall()]
        except psycopg2.Error as error:
            raise DatabaseUnavailable() from error

    has_more = len(rows) > limit
    items = rows[:limit]
    return {
        "items": items,
        "nextCursor": items[-1]["id"] if has_more and items else None,
    }


def _normalize_file_name(file_name: str | None) -> str:
    normalized = (file_name or "").replace("\\", "/").split("/")[-1].strip()
    if not normalized or normalized in {".", ".."}:
        raise ApiError("VALIDATION_ERROR", "Each selected file must have a valid file name.", 422)
    return normalized


def _optional_string(value: Any, field: str, max_length: int) -> str | None:
    if value in (None, ""):
        return None
    if not isinstance(value, str):
        raise ApiError("VALIDATION_ERROR", f"{field} must be text.", 422)
    cleaned = value.strip()
    if len(cleaned) > max_length:
        raise ApiError("VALIDATION_ERROR", f"{field} must be {max_length} characters or fewer.", 422)
    return cleaned or None


def _validate_http_url(value: Any, field: str = "Source URL", context: str = "") -> str | None:
    cleaned = _optional_string(value, field, MAX_URL_LENGTH)
    if not cleaned:
        return None
    parsed_url = urlparse(cleaned)
    if parsed_url.scheme not in {"http", "https"} or not parsed_url.netloc:
        suffix = f" for {context}" if context else ""
        raise ApiError("VALIDATION_ERROR", f"{field}{suffix} must be an HTTP or HTTPS URL.", 422)
    return cleaned


def _validate_species_id(value: Any, context: str = "") -> int:
    if isinstance(value, bool) or not isinstance(value, int) or value < 1:
        suffix = f" for {context}" if context else ""
        raise ApiError("VALIDATION_ERROR", f"Species ID{suffix} must be a positive whole number.", 422)
    return value


def _validate_caption(value: Any, context: str = "") -> str:
    suffix = f" for {context}" if context else ""
    if not isinstance(value, str) or not value.strip():
        raise ApiError("VALIDATION_ERROR", f"A caption is required{suffix}.", 422)
    cleaned = value.strip()
    if len(cleaned) > MAX_CAPTION_LENGTH:
        raise ApiError("VALIDATION_ERROR", f"The caption{suffix} must be {MAX_CAPTION_LENGTH} characters or fewer.", 422)
    return cleaned


def _parse_metadata(metadata_json: str | None, file_names: list[str]) -> list[UploadMetadata]:
    try:
        raw_items = json.loads(metadata_json or "")
    except json.JSONDecodeError as error:
        raise ApiError("VALIDATION_ERROR", "metadata must be a valid JSON array.", 422) from error
    if not isinstance(raw_items, list) or len(raw_items) != len(file_names):
        raise ApiError("VALIDATION_ERROR", "Provide one metadata entry for each selected file.", 422)

    parsed: list[UploadMetadata] = []
    client_ids: set[str] = set()
    for index, raw in enumerate(raw_items):
        file_name = file_names[index]
        if not isinstance(raw, dict):
            raise ApiError("VALIDATION_ERROR", f"Metadata for {file_name} must be an object.", 422)
        if raw.get("fileName") != file_name:
            raise ApiError("VALIDATION_ERROR", "File order and metadata do not match.", 422)
        client_id = raw.get("clientId")
        if not isinstance(client_id, str) or not client_id or len(client_id) > 100 or client_id in client_ids:
            raise ApiError("VALIDATION_ERROR", "Each file requires a unique upload identifier.", 422)
        client_ids.add(client_id)

        species_id = _validate_species_id(raw.get("speciesId"), context=file_name)
        caption = _validate_caption(raw.get("caption"), context=file_name)
        source_url = _validate_http_url(raw.get("sourceUrl"), field="Source URL", context=file_name)

        parsed.append(
            UploadMetadata(
                client_id=client_id,
                file_name=file_name,
                species_id=species_id,
                media_type="",
                caption=caption,
                photographer=_optional_string(raw.get("photographer"), "Photographer", MAX_SHORT_TEXT_LENGTH),
                license=_optional_string(raw.get("license"), "License", MAX_SHORT_TEXT_LENGTH),
                source_url=source_url,
            )
        )
    return parsed


def _read_upload_bytes(file: Any, max_bytes: int) -> bytes | None:
    stream = getattr(file, "stream", None)
    if stream is None or not callable(getattr(stream, "read", None)):
        return None
    try:
        stream.seek(0)
        return stream.read(max_bytes + 1)
    except (OSError, ValueError):
        return None


def _prepare_uploads(files: list[Any], metadata_json: str | None) -> tuple[list[PreparedUpload], list[dict[str, Any]]]:
    if not files:
        raise ApiError("VALIDATION_ERROR", "Select at least one file to upload.", 422)
    if len(files) > MAX_FILES_PER_REQUEST:
        raise ApiError("VALIDATION_ERROR", f"Upload no more than {MAX_FILES_PER_REQUEST} files at a time.", 413)

    file_names = [_normalize_file_name(getattr(file, "filename", None)) for file in files]
    metadata_items = _parse_metadata(metadata_json, file_names)
    prepared: list[PreparedUpload] = []
    failures: list[dict[str, Any]] = []
    total_bytes = 0

    for file, file_name, metadata in zip(files, file_names, metadata_items):
        media_type = ALLOWED_EXTENSIONS.get(Path(file_name).suffix.lower())
        content_type = (getattr(file, "content_type", None) or "").lower()
        if media_type is None or (
            content_type not in {"", "application/octet-stream"}
            and not content_type.startswith(f"{media_type}/")
        ):
            failures.append(_failure(file_name, "Unsupported file type. Use JPG, PNG, WEBP, GIF, MP4, MOV, or WEBM.", metadata.client_id))
            continue

        content = _read_upload_bytes(file, MAX_FILE_BYTES)
        if content is None:
            failures.append(_failure(file_name, "The selected file could not be read.", metadata.client_id))
            continue

        if len(content) > MAX_FILE_BYTES:
            failures.append(_failure(file_name, "Each file must be 200 MB or smaller.", metadata.client_id))
            continue
        total_bytes += len(content)
        if total_bytes > MAX_TOTAL_BYTES:
            raise ApiError("PAYLOAD_TOO_LARGE", "The combined upload size must be 500 MB or smaller.", 413)
        if not content:
            failures.append(_failure(file_name, "Empty files cannot be uploaded.", metadata.client_id))
            continue

        prepared.append(
            PreparedUpload(
                file_name=file_name,
                media_type=media_type,
                content=content,
                metadata=UploadMetadata(
                    client_id=metadata.client_id,
                    file_name=metadata.file_name,
                    species_id=metadata.species_id,
                    media_type=media_type,
                    caption=metadata.caption,
                    photographer=metadata.photographer,
                    license=metadata.license,
                    source_url=metadata.source_url,
                ),
            )
        )
    if not prepared and not failures:
        raise ApiError("VALIDATION_ERROR", "No valid files were provided.", 422)
    return prepared, failures


def _failure(file_name: str, message: str, client_id: str) -> dict[str, Any]:
    return {"clientId": client_id, "fileName": file_name, "status": "failed", "error": message}


def _configure_cloudinary(settings: Settings) -> None:
    cloudinary.config(
        cloud_name=settings.cloudinary_cloud_name,
        api_key=settings.cloudinary_api_key,
        api_secret=settings.cloudinary_api_secret,
        secure=True,
    )


def _upload_asset(upload: PreparedUpload) -> dict[str, Any]:
    stream = io.BytesIO(upload.content)
    options = {
        "folder": "mbct/species",
        "resource_type": upload.media_type,
        "type": "upload",
        "overwrite": True,
        "invalidate": True,
        "use_filename": True,
        "unique_filename": True,
    }
    if upload.media_type == "video":
        return cloudinary.uploader.upload_large(stream, **options)
    return cloudinary.uploader.upload(stream, **options)


def _delete_asset(public_id: str, media_type: str) -> None:
    resource_type = "video" if media_type == "video" else "image"
    cloudinary.uploader.destroy(public_id, resource_type=resource_type, invalidate=True)


def _ensure_species_exists(cursor: Any, species_id: int) -> None:
    cursor.execute(
        "SELECT id FROM species WHERE id = %s",
        (species_id,),
    )
    if cursor.fetchone() is None:
        cursor.execute(
            """
            INSERT INTO species (id, category_id, scientific_name, common_name_en)
            VALUES (%s, 2, %s, %s)
            """,
            (species_id, f"Unidentified Species {species_id}", f"Test Species {species_id}"),
        )


def _upload_to_cloudinary(upload: PreparedUpload) -> tuple[PreparedUpload, dict[str, Any] | None, Exception | None]:
    try:
        asset = _upload_asset(upload)
        return upload, asset, None
    except (CloudinaryError, HTTPError) as error:
        return upload, None, error


def _validate_thumbnail_file(thumbnail_file: Any) -> bytes:
    file_name = _normalize_file_name(getattr(thumbnail_file, "filename", None))
    ext = Path(file_name).suffix.lower()
    content_type = (getattr(thumbnail_file, "content_type", None) or "").lower()
    if ext not in IMAGE_EXTENSIONS or (
        content_type not in {"", "application/octet-stream"}
        and not content_type.startswith("image/")
    ):
        raise ApiError("VALIDATION_ERROR", "Thumbnail must be a JPG, PNG, WEBP, or GIF image.", 422)

    content = _read_upload_bytes(thumbnail_file, MAX_FILE_BYTES)
    if content is None:
        raise ApiError("VALIDATION_ERROR", "The thumbnail file could not be read.", 422)
    if len(content) > MAX_FILE_BYTES:
        raise ApiError("VALIDATION_ERROR", "Thumbnail must be 200 MB or smaller.", 422)
    if not content:
        raise ApiError("VALIDATION_ERROR", "Empty thumbnail file.", 422)
    return content


def update_thumbnail(media_id: int, thumbnail_file: Any) -> dict[str, Any]:
    if media_id < 1:
        raise ApiError("VALIDATION_ERROR", "media_id must be a positive whole number.", 400)

    content = _validate_thumbnail_file(thumbnail_file)
    settings = load_settings()
    _configure_cloudinary(settings)

    with _database_connection(settings.database_url) as connection:
        try:
            with connection.cursor() as cursor:
                cursor.execute(
                    "SELECT id, media_type FROM species_media WHERE id = %s",
                    (media_id,),
                )
                media = cursor.fetchone()
                if not media:
                    raise ApiError("NOT_FOUND", "Media record not found.", 404)

                image_stream = io.BytesIO(content)
                options = {
                    "folder": "mbct/thumbnails",
                    "resource_type": "image",
                    "type": "upload",
                    "overwrite": True,
                    "invalidate": True,
                    "use_filename": True,
                    "unique_filename": True,
                }
                asset = cloudinary.uploader.upload(image_stream, **options)
                thumbnail_url = asset.get("secure_url")
                if not thumbnail_url:
                    raise CloudinaryError("Cloudinary did not return the thumbnail URL.")

                cursor.execute(
                    "UPDATE species_media SET thumbnail_url = %s WHERE id = %s",
                    (thumbnail_url, media_id),
                )
                connection.commit()
                return {"mediaId": media_id, "thumbnailUrl": thumbnail_url}
        except ApiError:
            raise
        except psycopg2.Error as error:
            connection.rollback()
            logger.exception("Failed to update thumbnail for media %s", media_id)
            raise ApiError("DATABASE_ERROR", "Could not update thumbnail.", 500) from error
        except (CloudinaryError, HTTPError) as error:
            logger.exception("Cloudinary thumbnail upload failed for media %s", media_id)
            raise ApiError("CLOUDINARY_ERROR", "Could not upload thumbnail to Cloudinary.", 500) from error


def _validate_media_updates(updates: Any) -> dict[str, Any]:
    if not isinstance(updates, dict) or not updates:
        raise ApiError("VALIDATION_ERROR", "Request body must be a non-empty JSON object.", 400)

    allowed_fields = {"caption", "photographer", "license", "source_url", "species_id"}
    validated: dict[str, Any] = {}

    for field, value in updates.items():
        if field not in allowed_fields:
            continue
        if field == "species_id":
            validated["species_id"] = _validate_species_id(value)
        elif field == "caption":
            validated["caption"] = _validate_caption(value)
        elif field == "photographer":
            validated["photographer"] = _optional_string(value, "Photographer", MAX_SHORT_TEXT_LENGTH)
        elif field == "license":
            validated["license"] = _optional_string(value, "License", MAX_SHORT_TEXT_LENGTH)
        elif field == "source_url":
            validated["source_url"] = _validate_http_url(value, field="Source URL")

    if not validated:
        raise ApiError("VALIDATION_ERROR", "No valid fields to update.", 400)
    return validated


def update_media(media_id: int, updates: dict[str, Any]) -> dict[str, Any]:
    if media_id < 1:
        raise ApiError("VALIDATION_ERROR", "media_id must be a positive whole number.", 400)

    validated = _validate_media_updates(updates)
    settings = load_settings()

    with _database_connection(settings.database_url) as connection:
        try:
            with connection.cursor() as cursor:
                cursor.execute("SELECT id FROM species_media WHERE id = %s", (media_id,))
                if not cursor.fetchone():
                    raise ApiError("NOT_FOUND", "Media record not found.", 404)

                if "species_id" in validated:
                    _ensure_species_exists(cursor, validated["species_id"])

                set_clauses = []
                values = []
                for field, value in validated.items():
                    if value is None:
                        set_clauses.append(f"{field} = NULL")
                    else:
                        set_clauses.append(f"{field} = %s")
                        values.append(value)

                values.append(media_id)
                query = f"UPDATE species_media SET {', '.join(set_clauses)} WHERE id = %s"
                cursor.execute(query, values)
                connection.commit()
                return {"mediaId": media_id, "updated": True}
        except ApiError:
            raise
        except psycopg2.Error as error:
            connection.rollback()
            logger.exception("Failed to update media %s", media_id)
            raise ApiError("DATABASE_ERROR", "Could not update media record.", 500) from error


def upload_bulk(files: list[Any], metadata_json: str | None) -> list[dict[str, Any]]:
    prepared, validation_failures = _prepare_uploads(files, metadata_json)
    results: list[dict[str, Any]] = list(validation_failures)
    if not prepared:
        return results

    settings = load_settings()
    _configure_cloudinary(settings)

    upload_results: list[tuple[PreparedUpload, dict[str, Any] | None, Exception | None]] = []
    with ThreadPoolExecutor(max_workers=5) as executor:
        future_to_upload = {executor.submit(_upload_to_cloudinary, upload): upload for upload in prepared}
        for future in as_completed(future_to_upload):
            upload, asset, error = future.result()
            upload_results.append((upload, asset, error))

    with _database_connection(settings.database_url) as connection:
        with connection.cursor() as database_cursor:
            for upload, asset, cloudinary_error in upload_results:
                metadata = upload.metadata
                assert metadata is not None

                if cloudinary_error or not asset:
                    logger.warning("Cloudinary upload failed for %s: %s", upload.file_name, cloudinary_error)
                    results.append(_failure(upload.file_name, "Cloudinary could not store this file.", metadata.client_id))
                    continue

                secure_url = asset.get("secure_url")
                public_id = asset.get("public_id")
                if not secure_url or not public_id:
                    results.append(_failure(upload.file_name, "Cloudinary did not return the uploaded asset identifiers.", metadata.client_id))
                    continue

                try:
                    _ensure_species_exists(database_cursor, metadata.species_id)
                    database_cursor.execute(
                        """
                        INSERT INTO species_media
                            (species_id, media_type, file_url, caption, photographer, license, source_url)
                        VALUES (%s, %s, %s, %s, %s, %s, %s)
                        RETURNING id
                        """,
                        (
                            metadata.species_id,
                            metadata.media_type,
                            secure_url,
                            metadata.caption,
                            metadata.photographer,
                            metadata.license,
                            metadata.source_url,
                        ),
                    )
                    inserted_row = database_cursor.fetchone()
                    if not inserted_row:
                        raise psycopg2.DatabaseError("species_media insert returned no row")
                    media_id = inserted_row[0]
                    connection.commit()
                    results.append({
                        "clientId": metadata.client_id,
                        "fileName": upload.file_name,
                        "status": "uploaded",
                        "mediaId": media_id,
                        "fileUrl": secure_url,
                    })
                except psycopg2.Error:
                    connection.rollback()
                    cleanup_ok = True
                    if public_id:
                        try:
                            _delete_asset(public_id, upload.media_type)
                        except (CloudinaryError, HTTPError):
                            cleanup_ok = False
                            logger.exception("Failed to clean up Cloudinary asset for %s", upload.file_name)
                    logger.exception("PostgreSQL insert failed for %s", upload.file_name)
                    message = "The database could not save this file."
                    if not cleanup_ok:
                        message += " Cloudinary cleanup needs attention."
                    results.append(_failure(upload.file_name, message, metadata.client_id))

    return results

from contextlib import contextmanager
import io
import json
import sys
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

import psycopg2

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import media_service


class UploadedFile:
    def __init__(self, filename: str, content: bytes, content_type: str):
        self.filename = filename
        self.content_type = content_type
        self.stream = io.BytesIO(content)


def metadata_for(client_id: str, file_name: str) -> dict:
    return {
        "clientId": client_id,
        "fileName": file_name,
        "speciesId": 3,
        "caption": f"Marine media {client_id}",
        "photographer": None,
        "license": None,
        "sourceUrl": None,
    }


def _fake_pool_connection(connection: MagicMock):
    @contextmanager
    def _ctx(_database_url: str):
        yield connection

    return _ctx


class MediaServiceTests(unittest.TestCase):
    def test_pagination_rejects_out_of_range_values(self):
        with self.assertRaises(media_service.ApiError):
            media_service.parse_pagination({"limit": "101"})
        with self.assertRaises(media_service.ApiError):
            media_service.parse_pagination({"cursor": "-1"})

    def test_metadata_requires_unique_upload_ids_and_matching_file_order(self):
        files = ["dolphin.jpg", "dolphin.jpg"]
        duplicate_ids = json.dumps([
            metadata_for("same-id", files[0]),
            metadata_for("same-id", files[1]),
        ])
        with self.assertRaises(media_service.ApiError):
            media_service._parse_metadata(duplicate_ids, files)

        mismatched_order = json.dumps([
            metadata_for("one", "wrong.jpg"),
            metadata_for("two", files[1]),
        ])
        with self.assertRaises(media_service.ApiError):
            media_service._parse_metadata(mismatched_order, files)

    def test_prepare_uploads_preserves_duplicate_filenames_by_client_id(self):
        files = [
            UploadedFile("dolphin.jpg", b"first", "image/jpeg"),
            UploadedFile("dolphin.jpg", b"second", "image/jpeg"),
        ]
        metadata = json.dumps([
            metadata_for("upload-1", "dolphin.jpg"),
            metadata_for("upload-2", "dolphin.jpg"),
        ])

        prepared, failures = media_service._prepare_uploads(files, metadata)

        self.assertEqual(failures, [])
        self.assertEqual([item.metadata.client_id for item in prepared], ["upload-1", "upload-2"])

    @patch("media_service._configure_cloudinary")
    @patch("media_service._upload_asset", return_value={"secure_url": "https://cdn.example/dolphin.jpg", "public_id": "mbct/dolphin"})
    @patch("media_service.load_settings")
    @patch("media_service.get_connection")
    def test_bulk_upload_returns_per_file_results(self, get_conn, load_settings, upload_asset, _configure):
        connection = MagicMock()
        cursor = MagicMock()
        connection.cursor.return_value.__enter__.return_value = cursor
        cursor.fetchone.return_value = [24]
        get_conn.side_effect = _fake_pool_connection(connection)
        load_settings.return_value = media_service.Settings(
            database_url="postgresql://test",
            cloudinary_cloud_name="test",
            cloudinary_api_key="test",
            cloudinary_api_secret="test",
        )
        files = [UploadedFile("dolphin.jpg", b"photo", "image/jpeg")]
        metadata = json.dumps([metadata_for("upload-1", "dolphin.jpg")])

        results = media_service.upload_bulk(files, metadata)

        self.assertEqual(results, [{
            "clientId": "upload-1",
            "fileName": "dolphin.jpg",
            "status": "uploaded",
            "mediaId": 24,
            "fileUrl": "https://cdn.example/dolphin.jpg",
        }])
        connection.commit.assert_called_once()
        upload_asset.assert_called_once()

    @patch("media_service._delete_asset")
    @patch("media_service._configure_cloudinary")
    @patch("media_service._upload_asset", return_value={"secure_url": "https://cdn.example/dolphin.jpg", "public_id": "mbct/dolphin"})
    @patch("media_service.load_settings")
    @patch("media_service.get_connection")
    def test_database_failure_compensates_cloudinary_upload(self, get_conn, load_settings, _upload_asset, _configure, delete_asset):
        connection = MagicMock()
        cursor = MagicMock()
        cursor.execute.side_effect = psycopg2.IntegrityError("invalid species")
        connection.cursor.return_value.__enter__.return_value = cursor
        get_conn.side_effect = _fake_pool_connection(connection)
        load_settings.return_value = media_service.Settings(
            database_url="postgresql://test",
            cloudinary_cloud_name="test",
            cloudinary_api_key="test",
            cloudinary_api_secret="test",
        )
        files = [UploadedFile("dolphin.jpg", b"photo", "image/jpeg")]
        metadata = json.dumps([metadata_for("upload-1", "dolphin.jpg")])

        results = media_service.upload_bulk(files, metadata)

        self.assertEqual(results[0]["status"], "failed")
        self.assertEqual(results[0]["clientId"], "upload-1")
        delete_asset.assert_called_once_with("mbct/dolphin", "image")
        connection.rollback.assert_called_once()

    def test_update_media_rejects_unsafe_source_url_and_invalid_fields(self):
        with self.assertRaises(media_service.ApiError) as xss_ctx:
            media_service.update_media(1, {"source_url": "javascript:alert(1)"})
        self.assertEqual(xss_ctx.exception.status_code, 422)

        with self.assertRaises(media_service.ApiError) as empty_caption_ctx:
            media_service.update_media(1, {"caption": "   "})
        self.assertEqual(empty_caption_ctx.exception.status_code, 422)

        with self.assertRaises(media_service.ApiError) as bad_species_ctx:
            media_service.update_media(1, {"species_id": True})
        self.assertEqual(bad_species_ctx.exception.status_code, 422)

    @patch("media_service.load_settings")
    @patch("media_service.get_connection")
    def test_update_media_updates_valid_fields_and_returns_404_when_missing(self, get_conn, load_settings):
        load_settings.return_value = media_service.Settings("postgresql://test", "c", "k", "s")
        connection = MagicMock()
        cursor = MagicMock()
        connection.cursor.return_value.__enter__.return_value = cursor
        get_conn.side_effect = _fake_pool_connection(connection)

        cursor.fetchone.return_value = None
        with self.assertRaises(media_service.ApiError) as missing_ctx:
            media_service.update_media(99, {"caption": "Updated"})
        self.assertEqual(missing_ctx.exception.status_code, 404)

        cursor.fetchone.side_effect = [(1,), (5,)]
        result = media_service.update_media(1, {
            "species_id": 5,
            "caption": "  Bottlenose dolphin  ",
            "source_url": "https://example.org/dolphin",
        })
        self.assertEqual(result, {"mediaId": 1, "updated": True})
        connection.commit.assert_called_once()

    def test_update_thumbnail_rejects_non_image_files(self):
        bad_file = UploadedFile("malware.exe", b"MZ", "application/octet-stream")
        with self.assertRaises(media_service.ApiError) as ctx:
            media_service.update_thumbnail(1, bad_file)
        self.assertEqual(ctx.exception.status_code, 422)

    @patch("media_service.cloudinary.uploader.upload", return_value={"secure_url": "https://cdn.example/thumb.jpg"})
    @patch("media_service._configure_cloudinary")
    @patch("media_service.load_settings")
    @patch("media_service.get_connection")
    def test_update_thumbnail_uploads_valid_image(self, get_conn, load_settings, _configure, upload_mock):
        load_settings.return_value = media_service.Settings("postgresql://test", "c", "k", "s")
        connection = MagicMock()
        cursor = MagicMock()
        cursor.fetchone.return_value = (1, "video")
        connection.cursor.return_value.__enter__.return_value = cursor
        get_conn.side_effect = _fake_pool_connection(connection)

        thumb = UploadedFile("thumb.jpg", b"jpeg-bytes", "image/jpeg")
        result = media_service.update_thumbnail(1, thumb)

        self.assertEqual(result, {"mediaId": 1, "thumbnailUrl": "https://cdn.example/thumb.jpg"})
        upload_mock.assert_called_once()
        connection.commit.assert_called_once()

    @patch("media_service.load_settings")
    @patch("media_service.get_connection")
    def test_check_health_reports_database_state(self, get_conn, load_settings):
        load_settings.return_value = media_service.Settings("postgresql://test", "c", "k", "s")
        connection = MagicMock()
        cursor = MagicMock()
        cursor.fetchone.return_value = (1,)
        connection.cursor.return_value.__enter__.return_value = cursor
        get_conn.side_effect = _fake_pool_connection(connection)

        healthy, checks = media_service.check_health()
        self.assertTrue(healthy)
        self.assertEqual(checks, {"config": "ok", "database": "ok"})


if __name__ == "__main__":
    unittest.main()

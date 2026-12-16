import cloudinary
import cloudinary.uploader
import psycopg2
from dotenv import load_dotenv
from pathlib import Path
import os

PROJECT_DIR = Path(__file__).resolve().parent
load_dotenv(PROJECT_DIR / ".env")

cloudinary.config(
    cloud_name=os.environ["CLOUDINARY_CLOUD_NAME"],
    api_key=os.environ["CLOUDINARY_API_KEY"],
    api_secret=os.environ["CLOUDINARY_API_SECRET"],
    secure=True
)

# ---- Change these details for each video ----
VIDEO_PATH = PROJECT_DIR / "media" / "videos" / "dolphin_compressed.mp4"
SPECIES_ID = 3
CAPTION = "Bottlenose dolphin swimming near the sea surface"
PHOTOGRAPHER = "Unknown (Pixabay)"
LICENSE = "Pixabay Content License"
SOURCE_URL = "https://pixabay.com/videos/dolphin-ocean-coastal-water-74891/"
# ---------------------------------------------

# 1. Upload the video to Cloudinary (upload_large handles bigger files)
if not VIDEO_PATH.is_file():
    raise FileNotFoundError(
        f"Video not found: {VIDEO_PATH}. Add your video there or update VIDEO_PATH."
    )

print("Uploading video... please wait")
result = cloudinary.uploader.upload_large(
    str(VIDEO_PATH), resource_type="video", folder="mbct/species"
)
video_url = result["secure_url"]
print("Uploaded to Cloudinary:", video_url)

# 2. Save the link in PostgreSQL
conn = psycopg2.connect(
    os.environ["DATABASE_URL"]
)
cur = conn.cursor()
cur.execute(
    """INSERT INTO species_media
       (species_id, media_type, file_url, caption, photographer, license, source_url)
       VALUES (%s, 'video', %s, %s, %s, %s, %s) RETURNING id""",
    (SPECIES_ID, video_url, CAPTION, PHOTOGRAPHER, LICENSE, SOURCE_URL)
)
print("Saved in PostgreSQL with media id:", cur.fetchone()[0])
conn.commit()
cur.close()
conn.close()
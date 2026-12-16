import cloudinary
import cloudinary.uploader
import psycopg2
from dotenv import load_dotenv
import os

load_dotenv(".env")

cloudinary.config(
    cloud_name=os.environ["CLOUDINARY_CLOUD_NAME"],
    api_key=os.environ["CLOUDINARY_API_KEY"],
    api_secret=os.environ["CLOUDINARY_API_SECRET"],
    secure=True
)

# ---- Change these details for each photo ----
IMAGE_PATH = "media/images/dolphin.jpg"
SPECIES_ID = 3
CAPTION = "Indo-Pacific bottlenose dolphin swimming near the surface"
PHOTOGRAPHER = "username_from_pixabay"
LICENSE = "Pixabay Content License"
SOURCE_URL = "https://pixabay.com/images/search/dolphins/"
# ---------------------------------------------

# 1. Upload the photo to Cloudinary
result = cloudinary.uploader.upload(IMAGE_PATH, folder="mbct/species")
image_url = result["secure_url"]
print("Uploaded to Cloudinary:", image_url)

# 2. Save the link in PostgreSQL
conn = psycopg2.connect(
    os.environ["DATABASE_URL"]
)
cur = conn.cursor()
cur.execute(
    """INSERT INTO species_media
       (species_id, media_type, file_url, caption, photographer, license, source_url)
       VALUES (%s, 'image', %s, %s, %s, %s, %s) RETURNING id""",
    (SPECIES_ID, image_url, CAPTION, PHOTOGRAPHER, LICENSE, SOURCE_URL)
)
print("Saved in PostgreSQL with media id:", cur.fetchone()[0])
conn.commit()
cur.close()
conn.close()
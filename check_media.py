import psycopg2
import os
from dotenv import load_dotenv

load_dotenv('.env')
conn = psycopg2.connect(os.environ['DATABASE_URL'])
cur = conn.cursor()

print('\n=== SPECIES_MEDIA TABLE (with thumbnail) ===')
cur.execute('SELECT id, species_id, media_type, caption, thumbnail_url FROM species_media ORDER BY id DESC LIMIT 10')
for row in cur.fetchall():
    print(f'Media ID {row[0]}: Species {row[1]}, Type {row[2]}, Caption: {row[3][:50]}..., Thumbnail: {row[4]}')

conn.close()

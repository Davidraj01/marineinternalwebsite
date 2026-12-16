import psycopg2
import os
from dotenv import load_dotenv

load_dotenv('.env')
conn = psycopg2.connect(os.environ['DATABASE_URL'])
cur = conn.cursor()

# Add thumbnail_url column to species_media table
cur.execute("ALTER TABLE species_media ADD COLUMN IF NOT EXISTS thumbnail_url TEXT")
conn.commit()
print('Added thumbnail_url column to species_media table')

conn.close()

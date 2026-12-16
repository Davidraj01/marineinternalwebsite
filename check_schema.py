import psycopg2
import os
from dotenv import load_dotenv

load_dotenv('.env')
conn = psycopg2.connect(os.environ['DATABASE_URL'])
cur = conn.cursor()

print('\n=== SPECIES_MEDIA TABLE SCHEMA ===')
cur.execute("SELECT column_name, data_type, is_nullable FROM information_schema.columns WHERE table_name = 'species_media' ORDER BY ordinal_position")
for row in cur.fetchall():
    print(f'  {row[0]}: {row[1]} (nullable: {row[2]})')

conn.close()

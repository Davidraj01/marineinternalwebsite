import psycopg2
import os
from dotenv import load_dotenv

load_dotenv('.env')
conn = psycopg2.connect(os.environ['DATABASE_URL'])
cur = conn.cursor()

# Delete the duplicate "Unidentified Species" entry (id 4 which has no unique name)
cur.execute("DELETE FROM species WHERE id = 4 AND scientific_name = 'Unidentified Species'")
conn.commit()
print('Cleaned up duplicate species entry')

conn.close()

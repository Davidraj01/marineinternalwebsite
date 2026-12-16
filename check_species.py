import psycopg2
import os
from dotenv import load_dotenv

load_dotenv('.env')
conn = psycopg2.connect(os.environ['DATABASE_URL'])
cur = conn.cursor()
cur.execute('SELECT id, category_id, scientific_name, common_name_en FROM species ORDER BY id')
print('Existing species:')
for row in cur.fetchall():
    print(f'  ID {row[0]}: category={row[1]}, sci={row[2]}, common={row[3]}')
conn.close()

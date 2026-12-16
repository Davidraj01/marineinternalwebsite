import psycopg2
import os
from dotenv import load_dotenv

load_dotenv('.env')
conn = psycopg2.connect(os.environ['DATABASE_URL'])
cur = conn.cursor()
cur.execute('''
    INSERT INTO species (id, category_id, scientific_name, common_name_en)
    VALUES (4, 2, 'Unidentified Species', 'Test Species')
    ON CONFLICT (id) DO UPDATE SET
        category_id = EXCLUDED.category_id,
        scientific_name = EXCLUDED.scientific_name,
        common_name_en = EXCLUDED.common_name_en
''')
conn.commit()
print('Added species ID 4')
conn.close()

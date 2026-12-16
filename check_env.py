from dotenv import dotenv_values

values = dotenv_values(".env")
print("Names found in .env:")
for name in values:
    print(" -", repr(name), "| has value:", bool(values[name]))
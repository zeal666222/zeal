from pathlib import Path
import re

def get_tables(path):
    sql = Path(path).read_text()
    pattern = r'CREATE TABLE\s+(?:IF NOT EXISTS\s+)?public\."?(\w+)"?\s*\('
    return set(re.findall(pattern, sql, re.I))

production = get_tables(
    "supabase/reference/production_schema.sql"
)

baseline = get_tables(
    "supabase/bootstrap/dev_baseline.sql"
)

missing = production - baseline
extra = baseline - production
common = production & baseline

print("\n===== ZEAL DATABASE COMPARISON =====")
print("Production tables:", len(production))
print("Baseline tables:", len(baseline))
print("Common tables:", len(common))
print("Missing tables:", len(missing))
print("Extra tables:", len(extra))

print("\n===== MISSING TABLES =====")
for table in sorted(missing):
    print("-", table)

print("\n===== EXTRA TABLES =====")
for table in sorted(extra):
    print("-", table)

print("\n===== COMMON TABLES =====")
for table in sorted(common):
    print("-", table)

print("\n===== COMPARISON COMPLETE =====")

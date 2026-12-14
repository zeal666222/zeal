"""Compare protected ID-only exports locally and print only aggregate counts."""

import argparse
import hashlib
import hmac
import json
from pathlib import Path
import secrets
import uuid


def summarize(d1_ids, supabase_ids):
    key = secrets.token_bytes(32)

    def tags(ids):
        try:
            return {hmac.digest(key, uuid.UUID(value.strip()).bytes, hashlib.sha256) for value in ids}
        except (AttributeError, TypeError, ValueError):
            raise ValueError("An ID is not a UUID. Check the protected export locally.") from None

    d1 = tags(d1_ids)
    supabase = tags(supabase_ids)
    return {"d1_profiles": len(d1), "supabase_profiles": len(supabase),
            "overlap": len(d1 & supabase), "d1_only": len(d1 - supabase),
            "supabase_only": len(supabase - d1)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("d1_json", type=Path, help="Wrangler --json results of SELECT user_id FROM seeker_profile")
    parser.add_argument("supabase_ids", type=Path, help="One UUID per line, no header")
    args = parser.parse_args()
    try:
        statements = json.loads(args.d1_json.read_text())
        if len(statements) != 1 or statements[0]["success"] is not True:
            raise ValueError("Expected one successful D1 query")
        d1_ids = [row["user_id"] for row in statements[0]["results"]]
        counts = summarize(d1_ids, args.supabase_ids.read_text().splitlines())
    except (OSError, TypeError, KeyError, ValueError):
        parser.exit(1, "Could not compare the ID-only exports. Check their format locally.\n")
    print(json.dumps(counts, sort_keys=True))


if __name__ == "__main__":
    main()

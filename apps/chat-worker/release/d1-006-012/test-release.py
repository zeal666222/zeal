"""Reproduce the observed production D1 schema and ledger with synthetic SQLite data."""

import argparse
import json
from pathlib import Path
import sqlite3
import unittest
from uuid import UUID

from overlap import summarize


HERE = Path(__file__).resolve().parent
WORKER = HERE.parents[1]
MIGRATIONS = sorted((WORKER / "migrations").glob("*.sql"))
ROSTER = json.loads((WORKER / "evaluation/manifest.v1.json").read_text())["consultants"]
BASELINE = (HERE / "baseline.sql").read_text()


def fixture():
    db = sqlite3.connect(":memory:")
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys = ON")
    for migration in MIGRATIONS[:5]:
        db.executescript(migration.read_text())
    db.executescript("""
      CREATE TABLE d1_migrations (
        id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE,
        applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
      );
      INSERT INTO d1_migrations (name) VALUES ('001_schema.sql');
    """)
    for person in ROSTER:
        consultant = person["id"]
        portrait = "/consultants/consultant-27-priya-thai.png" if consultant == "ai-astro-kenji" else f"/{consultant}.png"
        db.execute("""INSERT INTO ai_consultant (id, name, category, avatar, bio, persona,
                     total_consultations, rating) VALUES (?,?,?,?,?,?,?,?)""",
                   (consultant, person["displayName"], person["category"], portrait, "Saved bio", "Saved persona", 7, 4.5))
    users = [str(UUID(int=i, version=4)) for i in range(1, 17)]
    for i, user in enumerate(users):
        db.execute("""INSERT INTO seeker_profile
                   (user_id, name, dob, tob, pob, chart_summary, chart_key)
                   VALUES (?, ?, '2000-01-01', ?, 'Synthetic city', 'Saved summary', 'Saved chart key')""",
                   (user, f"Synthetic {i}", "11:25" if i < 9 else None))
    for i in range(54):
        room, owner = f"room-{i}", users[i % len(users)]
        consultant = ROSTER[i // len(users)]["id"]
        db.execute("INSERT INTO conversation (id, user_id, ai_consultant_id) VALUES (?, ?, ?)", (room, owner, consultant))
        db.executemany("INSERT INTO conversation_participant (conversation_id, user_id, role) VALUES (?,?,?)",
                       [(room, owner, "member"), (room, consultant, "ai")])
    for i in range(347):
        db.execute("INSERT INTO message (id, conversation_id, sender_id, content) VALUES (?,?,?,?)",
                   (f"message-{i}", f"room-{i % 54}", users[i % len(users)], f"Synthetic message {i}"))
    db.commit()
    return db, users


def rows(db, table, key):
    return [dict(row) for row in db.execute(f"SELECT * FROM {table} ORDER BY {key}")]


class ReleaseTest(unittest.TestCase):
    def setUp(self):
        self.db, self.users = fixture()
        self.addCleanup(self.db.close)

    def ledger(self):
        return [r[0] for r in self.db.execute("SELECT name FROM d1_migrations ORDER BY id")]

    def apply(self, migration):
        # Wrangler appends this ledger insert to each migration's D1 query.
        self.db.executescript(f"""BEGIN;
            {migration.read_text()}
            INSERT INTO d1_migrations (name) VALUES ('{migration.name}');
            COMMIT;""")

    def test_release_preserves_existing_data_and_activates_all_graphs(self):
        read = lambda table, key: rows(self.db, table, key)
        preserved_keys = {"conversation": "id", "conversation_participant": "conversation_id,user_id", "message": "id"}
        preserved = {table: read(table, key) for table, key in preserved_keys.items()}
        profiles = read("seeker_profile", "user_id")
        consultants = read("ai_consultant", "id")
        self.assertEqual((len(consultants), len(preserved["conversation"]), len(preserved["message"]), len(profiles)),
                         (44, 54, 347, 16))
        self.assertEqual(sum(p["tob"] is not None for p in profiles), 9)
        self.assertTrue(all(p["dob"] and p["pob"] and p["timezone"] is None for p in profiles))
        self.assertEqual([row[0] for row in self.db.execute(BASELINE)], [m.name for m in MIGRATIONS[1:5]])
        self.db.commit()
        self.assertEqual(self.db.execute(BASELINE).fetchall(), [])
        for migration in MIGRATIONS[5:]:
            self.apply(migration)
        self.assertEqual(self.ledger(), [m.name for m in MIGRATIONS])
        for table, key in preserved_keys.items():
            self.assertEqual(preserved[table], read(table, key))
        current_profiles = read("seeker_profile", "user_id")
        self.assertEqual(profiles, [{k: p[k] for k in profiles[0]} for p in current_profiles])
        for p in current_profiles:
            self.assertEqual([p[k] for k in ("revision", "mirrored_revision", "mirror_retry_at",
                                            "consultant_consent", "mirror_reconciled")], [0, -1, 0, None, 0])
        self.assertEqual(self.db.execute("""SELECT user_id FROM seeker_profile
                          WHERE mirror_reconciled = 1 AND mirrored_revision < revision""").fetchall(), [])
        changes = {
            **{f"ai-astro-{name}": {"location", "country", "religion", "native_language", "lineage"}
               for name in ("priya", "fatima", "carlos")},
            "ai-astro-arjun": {"bio", "persona"},
            **{f"ai-psych-{name}": {"name", "bio"} for name in ("alexander", "kavya", "neha")},
        }
        current_consultants = read("ai_consultant", "id")
        self.assertEqual([p["id"] for p in consultants], [p["id"] for p in current_consultants])
        for old, new in zip(consultants, current_consultants, strict=True):
            self.assertLessEqual({k for k in old if old[k] != new[k]}, changes.get(old["id"], set()))
        self.assertEqual({tuple(r) for r in self.db.execute("SELECT consultant_id, version FROM consultant_graph_active")},
                         {(person["id"], "graph-v3") for person in ROSTER})
        self.assertEqual([tuple(r) for r in self.db.execute(
            "SELECT version,count(*) FROM consultant_graph_revision GROUP BY version ORDER BY version")],
            [("graph-v1", 3), ("graph-v2", 41), ("graph-v3", 44)])
        for table in ("ai_chat_turn", "chart_egress_approval", "chart_egress_consent"):
            self.assertEqual(self.db.execute(f"SELECT count(*) FROM {table}").fetchone()[0], 0)
        self.assertEqual(self.db.execute("PRAGMA foreign_key_check").fetchall(), [])

    def test_baseline_fails_closed_on_wrong_predicate_even_with_expected_index_name(self):
        self.db.executescript("""DROP INDEX conv_ai_unique;
          CREATE UNIQUE INDEX conv_ai_unique ON conversation(user_id, ai_consultant_id) WHERE user_id IS NOT NULL;""")
        self.assertEqual(self.db.execute(BASELINE).fetchall(), [])
        self.assertEqual(self.ledger(), ["001_schema.sql"])

    def test_baseline_fails_closed_on_missing_identity_field(self):
        self.db.execute("ALTER TABLE ai_consultant DROP COLUMN lineage")
        self.assertEqual(self.db.execute(BASELINE).fetchall(), [])
        self.assertEqual(self.ledger(), ["001_schema.sql"])

    def test_baseline_fails_closed_on_unrecorded_partial_release(self):
        self.db.execute("ALTER TABLE seeker_profile ADD COLUMN revision INTEGER NOT NULL DEFAULT 0")
        self.assertEqual(self.db.execute(BASELINE).fetchall(), [])
        self.assertEqual(self.ledger(), ["001_schema.sql"])

    def test_failed_migration_rolls_back_changes_and_leaves_verified_prefix_to_resume(self):
        self.db.execute(BASELINE).fetchall()
        self.db.commit()
        self.apply(MIGRATIONS[5])
        with self.assertRaises(sqlite3.OperationalError):
            self.db.executescript(f"""BEGIN;
                {MIGRATIONS[6].read_text()}
                INSERT INTO no_such_table VALUES (1);
                INSERT INTO d1_migrations (name) VALUES ('{MIGRATIONS[6].name}');
                COMMIT;""")
        self.db.rollback()
        self.assertEqual(self.ledger(), [m.name for m in MIGRATIONS[:6]])
        self.assertNotIn("revision", [r[1] for r in self.db.execute("PRAGMA table_info(seeker_profile)")])
        self.apply(MIGRATIONS[6])
        self.assertEqual(self.ledger(), [m.name for m in MIGRATIONS[:7]])

    def test_overlap_reports_only_totals_for_six_synthetic_supabase_users(self):
        supabase = [u.upper() for u in self.users[:3]] + [str(UUID(int=i, version=4)) for i in range(90, 93)]
        self.assertEqual(summarize(self.users, supabase),
                         {"d1_profiles": 16, "supabase_profiles": 6, "overlap": 3, "d1_only": 13, "supabase_only": 3})


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dump-fixture", action="store_true", help="Emit synthetic baseline SQL for Wrangler --local")
    args = parser.parse_args()
    if args.dump_fixture:
        connection, _ = fixture()
        # D1 batches manage their own transactions.
        print("\n".join(line for line in connection.iterdump() if line not in ("BEGIN TRANSACTION;", "COMMIT;")))
        connection.close()
    else:
        unittest.main(argv=[__file__], verbosity=2)

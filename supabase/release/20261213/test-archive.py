"""Rehearse the release with archived DDL and synthetic rows in standalone PostgreSQL."""

import argparse
import json
from pathlib import Path
import re
import subprocess
import tempfile


def extract(schema, pattern):
    match = re.search(pattern, schema, re.MULTILINE | re.DOTALL)
    if not match:
        raise ValueError(f"Expected definition absent from archive: {pattern}")
    return match[0]


def run_sql(pg_bin, cluster, sql):
    # One standalone input packet supports dollar-quoted functions and the batch's
    # explicit transaction. No socket, server credentials or remote connection.
    packet = re.sub(r"\n[ \t]*\n+", "\n", sql.strip()) + "\n\n"
    result = subprocess.run(
        [pg_bin / "postgres", "--single", "-j", "-D", cluster, "postgres"],
        input=packet, text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, check=True,
    ).stdout
    errors = [line for line in result.splitlines() if re.search(r"\b(?:ERROR|FATAL|PANIC):", line)]
    if errors:
        raise RuntimeError("\n".join(errors[:8]))
    return result


def synthetic_schema(schema, roster):
    ddl = [
        "CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;",
        "CREATE SCHEMA auth; CREATE SCHEMA extensions; CREATE SCHEMA zeal_training;",
        "CREATE FUNCTION extensions.gen_random_uuid() RETURNS uuid LANGUAGE sql "
        "AS 'SELECT pg_catalog.gen_random_uuid()';",
        'CREATE TABLE public."User" (id uuid PRIMARY KEY);',
    ]
    for table in (
        'public."BirthProfile"', 'public."AIConsultant"', "zeal_training.consultant",
        "zeal_training.revision", "zeal_training.pointer", "zeal_training.event",
    ):
        ddl.append(extract(schema, rf"^CREATE TABLE {re.escape(table)} \(.*?^\);"))
        ddl.extend(re.findall(rf"^ALTER TABLE ONLY {re.escape(table)}\n    ADD CONSTRAINT [^;]+;", schema, re.MULTILINE))
    for function in ("auth.uid", "public.get_birth_profile", "public.upsert_birth_profile"):
        ddl.append(extract(schema, rf"^CREATE FUNCTION {re.escape(function)}\(.*?^\$\$;"))
    ddl.append(extract(schema, r'^ALTER TABLE public\."BirthProfile" ENABLE ROW LEVEL SECURITY;'))
    ddl.append(extract(schema, r'^GRANT ALL ON TABLE public\."BirthProfile" TO service_role;'))
    ddl.extend(re.findall(r"^(?:REVOKE|GRANT) ALL ON FUNCTION public\.(?:get|upsert)_birth_profile\([^;]+;", schema, re.MULTILINE))
    portraits = {
        "ai-reiki-elena": "26-isabel", "ai-astro-kenji": "27-priya-thai", "ai-psych-kavya": "36-maya",
        "ai-tarot-pooja": "37-suki", "ai-astro-swati": "31-zara", "ai-numero-priyanka": "32-aisha",
    }
    for consultant in roster:
        identifier = consultant["id"]
        if not re.fullmatch(r"ai-[a-z-]+", identifier):
            raise ValueError("Invalid consultant ID in test roster")
        ddl.append(f"INSERT INTO zeal_training.consultant VALUES ('{identifier}', 'SYNTHETIC', false);")
        portrait = f"/consultants/consultant-{portraits[identifier]}.png" if identifier in portraits else "/synthetic.png"
        ddl.append('INSERT INTO public."AIConsultant"(id,name,username,avatar,category,bio) '
                   f"VALUES ('{identifier}', 'Synthetic', '{identifier}', '{portrait}', 'SYNTHETIC', 'Synthetic');")
    return "\n".join(ddl)


def run():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--pg-restore", default="/usr/lib/postgresql/17/bin/pg_restore")
    parser.add_argument("--pg-bin", type=Path, default=Path("/usr/lib/postgresql/14/bin"))
    args = parser.parse_args()
    here = Path(__file__).resolve().parent
    manifest = here.parents[2] / "apps/chat-worker/evaluation/manifest.v1.json"
    roster = json.loads(manifest.read_text())["consultants"]
    schema = subprocess.check_output([args.pg_restore, "--schema-only", "--file=-", args.archive], text=True)
    batch = subprocess.check_output(["bash", here / "build-batch.sh"], text=True)
    with tempfile.TemporaryDirectory(prefix="zeal-release-schema-test-") as cluster:
        subprocess.run([args.pg_bin / "initdb", "-D", cluster, "-U", "postgres", "-A", "trust"],
                       stdout=subprocess.DEVNULL, check=True)
        run_sql(args.pg_bin, cluster, synthetic_schema(schema, roster) + "\n" + (here / "test-seed.sql").read_text())
        committed = run_sql(args.pg_bin, cluster, batch)
        assert 'graph_revisions = "44"' in committed and 'complete_birth_profiles = "6"' in committed
        run_sql(args.pg_bin, cluster, (here / "verify.sql").read_text())
        run_sql(args.pg_bin, cluster, (here / "test-reconciliation.sql").read_text())
    print("PASS archived schema batch, 44 v3 revisions, six intact synthetic profiles, legacy edits and authorized clears")


if __name__ == "__main__":
    run()

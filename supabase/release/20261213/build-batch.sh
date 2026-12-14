#!/usr/bin/env bash
set -euo pipefail

release_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
migrations="$release_dir/../../migrations"

printf 'BEGIN;\n'
cat "$release_dir/preflight.sql"
for migration in \
  20261213000100_worker_birth_profile_mirror.sql \
  20261213000200_consultant_graph_training.sql \
  20261213000300_consultant_graph_roster.sql \
  20261213000400_birth_profile_legacy_cast_guard.sql \
  20261213000500_consultant_graph_release.sql
do
  printf '\n-- %s\n' "$migration"
  sed -e '/^BEGIN;$/d' -e '/^COMMIT;$/d' "$migrations/$migration"
done
cat "$release_dir/precommit.sql" "$release_dir/verify.sql"
printf '\nCOMMIT;\n'

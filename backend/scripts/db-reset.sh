#!/usr/bin/env sh
# Wipe (optional), sync schema from schema.prisma, baseline _prisma_migrations, seed (optional).
#
# Checked-in migrations are incremental (not a full bootstrap), so an empty database
# cannot be created with `migrate deploy` alone. After push + resolve, `migrate deploy`
# applies only pending migrations (e.g. a new folder on your feature branch).
#
# Env:
#   DROP_SCHEMA=1|0  default 1 — DROP SCHEMA public CASCADE before push
#   SKIP_SEED=1|0    default 0 — skip E2E_SEED_FORCE seed

set -eu

cd "$(dirname "$0")/.."
SCHEMA=./prisma/schema.prisma
DROP_SCHEMA="${DROP_SCHEMA:-1}"
SKIP_SEED="${SKIP_SEED:-0}"

if [ "$DROP_SCHEMA" = "1" ]; then
  echo "Dropping public schema..."
  npx prisma db execute --schema="$SCHEMA" --stdin <<'SQL'
DROP SCHEMA IF EXISTS public CASCADE;
CREATE SCHEMA public;
GRANT ALL ON SCHEMA public TO public;
SQL
fi

echo "Syncing schema from prisma..."
npx prisma db push --schema="$SCHEMA" --accept-data-loss

echo "Baselining migration history (resolve --applied)..."
for dir in prisma/migrations/*/; do
  [ -f "${dir}migration.sql" ] || continue
  name=$(basename "$dir")
  npx prisma migrate resolve --applied "$name" --schema="$SCHEMA"
done

if [ "$SKIP_SEED" != "1" ]; then
  echo "Seeding..."
  E2E_SEED_FORCE=1 npx tsx prisma/seed.ts
fi

echo "Database reset complete."

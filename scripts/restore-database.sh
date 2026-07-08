#!/usr/bin/env bash
# Full replace: wipes public schema, restores a custom-format pg_dump, then runs Prisma migrations
# so the schema matches the app (backups are often older than the current migration chain).
#
# Usage: ./scripts/restore-database.sh path/to/backup.dump
# Requires: kubectl context pointed at the cluster where roadmap-scenarios runs.
#
# Stop the backend during wipe/restore so nothing holds DB connections. Start it again before the
# migrate step, or set NO_MIGRATE=1 and run Tilt "db-migrate" (or prisma migrate deploy) yourself.

set -euo pipefail

if [[ $# -lt 1 ]]; then
  echo "Usage: $0 path/to/backup.dump" >&2
  exit 1
fi

DUMP="$1"

if [[ ! -f "$DUMP" ]]; then
  echo "Dump not found: $DUMP" >&2
  exit 1
fi

NS=roadmap-scenarios
CONTAINER=postgres
REMOTE=/tmp/roadmap_restore.dump
DB=roadmap_scenarios

POD="$(kubectl -n "$NS" get pod -l app.kubernetes.io/component=postgres -o jsonpath='{.items[0].metadata.name}')"
if [[ -z "$POD" ]]; then
  echo "No postgres pod found in namespace $NS (is Tilt up?)" >&2
  exit 1
fi

PSQL=(kubectl exec -n "$NS" "$POD" -c "$CONTAINER" -- env PGPASSWORD=postgres psql -h 127.0.0.1 -p 5432 -U postgres -d "$DB" -v ON_ERROR_STOP=1)

echo "Wiping public schema in $DB (other sessions will be disconnected) ..."
"${PSQL[@]}" -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = current_database() AND pid <> pg_backend_pid();"
"${PSQL[@]}" -c "DROP SCHEMA IF EXISTS public CASCADE;"
"${PSQL[@]}" -c "CREATE SCHEMA public;"
"${PSQL[@]}" -c "GRANT ALL ON SCHEMA public TO postgres;"
"${PSQL[@]}" -c "GRANT ALL ON SCHEMA public TO public;"

echo "Copying $(basename "$DUMP") to $NS/$POD:$REMOTE ..."
kubectl cp "$DUMP" "$NS/$POD:$REMOTE" -c "$CONTAINER"

echo "Running pg_restore in pod ..."
kubectl exec -n "$NS" "$POD" -c "$CONTAINER" -- \
  env PGPASSWORD=postgres pg_restore -h 127.0.0.1 -p 5432 -U postgres -d "$DB" \
  --no-owner --no-acl --exit-on-error --verbose "$REMOTE"

kubectl exec -n "$NS" "$POD" -c "$CONTAINER" -- rm -f "$REMOTE"

if [[ "${NO_MIGRATE:-}" == "1" ]]; then
  echo "Skipping migrations (NO_MIGRATE=1). Run prisma migrate deploy before using the app."
else
  echo "Applying Prisma migrations in backend pod (deploy/roadmap-scenarios-backend must be running) ..."
  kubectl exec -n "$NS" deploy/roadmap-scenarios-backend -- \
    sh -c 'cd /app/backend && npx prisma migrate deploy --schema=./prisma/schema.prisma'
fi

echo "Done."

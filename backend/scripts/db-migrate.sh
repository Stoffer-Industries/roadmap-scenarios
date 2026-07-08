#!/usr/bin/env sh
# Apply pending Prisma migrations and ensure the database matches schema.prisma.
#
# Handles:
# - P3005 after main db-reset (push + seed, no _prisma_migrations): baseline satisfied migrations
# - P3018 / "already exists" when db push created objects before migrate deploy ran
# - Pending migrations missing from the pod image
# - "Ghost" applies (recorded but SQL never ran) — rolls back latest and re-deploys
set -eu

cd "$(dirname "$0")/.."
SCHEMA=./prisma/schema.prisma

if [ -z "${DATABASE_URL:-}" ]; then
  echo "DATABASE_URL is not set" >&2
  exit 1
fi

db_scalar() {
  npx prisma db execute --schema="$SCHEMA" --stdin 2>/dev/null <<SQL | tr -d '[:space:]'
$1
SQL
}

table_exists() {
  [ "$(db_scalar "SELECT COUNT(*)::int FROM information_schema.tables WHERE table_schema = 'public' AND table_name = '$1';")" = "1" ]
}

column_exists() {
  [ "$(db_scalar "SELECT COUNT(*)::int FROM information_schema.columns WHERE table_schema = 'public' AND table_name = '$1' AND column_name = '$2';")" = "1" ]
}

# True when this migration.sql is already reflected in the live database.
migration_sql_satisfied() {
  sql_file=$1
  found_requirement=0

  while IFS= read -r line; do
    case "$line" in
      *CREATE\ TABLE\ \"* )
        found_requirement=1
        table=$(printf '%s\n' "$line" | sed -n 's/.*CREATE TABLE "\([^"]*\)".*/\1/p')
        [ -n "$table" ] || return 1
        table_exists "$table" || return 1
        ;;
      *ALTER\ TABLE\ \"*ADD\ COLUMN* )
        found_requirement=1
        table=$(printf '%s\n' "$line" | sed -n 's/.*ALTER TABLE "\([^"]*\)".*/\1/p')
        column=$(printf '%s\n' "$line" | sed -n 's/.*ADD COLUMN IF NOT EXISTS "\([^"]*\)".*/\1/p')
        [ -n "$column" ] || column=$(printf '%s\n' "$line" | sed -n 's/.*ADD COLUMN "\([^"]*\)".*/\1/p')
        [ -n "$table" ] && [ -n "$column" ] || return 1
        column_exists "$table" "$column" || return 1
        ;;
    esac
  done < "$sql_file"

  if [ "$found_requirement" = "0" ]; then
    table_exists "Scenario"
  fi
}

baseline_migrations_already_in_db() {
  echo "Baselining migration history for schema created via db push (P3005)..."
  for dir in prisma/migrations/*/; do
    [ -f "${dir}migration.sql" ] || continue
    name=$(basename "$dir")
    if migration_sql_satisfied "${dir}migration.sql"; then
      echo "  resolve --applied $name"
      npx prisma migrate resolve --applied "$name" --schema="$SCHEMA" 2>/dev/null || true
    else
      echo "  leave pending: $name"
    fi
  done
}

has_schema_drift() {
  diff_script=$(npx prisma migrate diff \
    --from-url "$DATABASE_URL" \
    --to-schema-datamodel "$SCHEMA" \
    --script 2>/dev/null || true)
  [ -n "$diff_script" ] && echo "$diff_script" | grep -v '^[[:space:]]*--' | grep -v '^[[:space:]]*$' | grep -q .
}

last_migration_folder() {
  ls -1 prisma/migrations 2>/dev/null | grep -v '^migration_lock' | sort | tail -1
}

migration_name_from_deploy_output() {
  printf '%s\n' "$1" | sed -n 's/.*Migration name: \([^[:space:]]*\).*/\1/p' | head -1
}

# Mark a failed/pending migration as applied when its SQL is already reflected (e.g. after db push).
repair_migration_already_applied() {
  name=$1
  dir="prisma/migrations/$name"
  if [ ! -f "${dir}/migration.sql" ]; then
    return 1
  fi
  if ! migration_sql_satisfied "${dir}/migration.sql"; then
    return 1
  fi
  echo "Migration $name: database already matches SQL; marking as applied..."
  npx prisma migrate resolve --rolled-back "$name" --schema="$SCHEMA" 2>/dev/null || true
  npx prisma migrate resolve --applied "$name" --schema="$SCHEMA"
  return 0
}

run_migrate_deploy() {
  npx prisma migrate deploy --schema="$SCHEMA"
}

migrate_deploy() {
  set +e
  out=$(run_migrate_deploy 2>&1)
  code=$?
  set -e
  printf '%s\n' "$out"

  if [ "$code" -eq 0 ]; then
    return 0
  fi

  if printf '%s\n' "$out" | grep -qi 'P3005'; then
    baseline_migrations_already_in_db
    set +e
    out=$(run_migrate_deploy 2>&1)
    code=$?
    set -e
    printf '%s\n' "$out"
    [ "$code" -eq 0 ] && return 0
  fi

  if printf '%s\n' "$out" | grep -qiE 'P3018|42P07|already exists'; then
    name=$(migration_name_from_deploy_output "$out")
    if [ -n "$name" ] && repair_migration_already_applied "$name"; then
      set +e
      out=$(run_migrate_deploy 2>&1)
      code=$?
      set -e
      printf '%s\n' "$out"
      return "$code"
    fi
  fi

  return "$code"
}

echo "Applying pending migrations..."
migrate_deploy

STATUS=$(npx prisma migrate status --schema="$SCHEMA" 2>&1) || true

if echo "$STATUS" | grep -q "not yet been applied"; then
  echo "$STATUS" >&2
  echo "ERROR: Migrations are still pending. Rebuild backend from this branch: tilt trigger roadmap-scenarios-backend" >&2
  exit 1
fi

attempt=0
max_attempts=10
while has_schema_drift; do
  attempt=$((attempt + 1))
  if [ "$attempt" -gt "$max_attempts" ]; then
    echo "ERROR: Database still does not match schema.prisma after $max_attempts repair attempts." >&2
    npx prisma migrate status --schema="$SCHEMA" || true
    exit 1
  fi

  LAST=$(last_migration_folder)
  if [ -z "$LAST" ]; then
    echo "ERROR: Schema drift but no migration folders found." >&2
    exit 1
  fi

  echo "Schema drift detected; re-applying migration: $LAST (attempt $attempt/$max_attempts)"
  npx prisma migrate resolve --rolled-back "$LAST" --schema="$SCHEMA" 2>/dev/null || true
  migrate_deploy
  STATUS=$(npx prisma migrate status --schema="$SCHEMA" 2>&1) || true
done

if echo "$STATUS" | grep -q "not yet been applied"; then
  echo "$STATUS" >&2
  echo "ERROR: Pending migrations after repair." >&2
  exit 1
fi

echo "Migrate complete."

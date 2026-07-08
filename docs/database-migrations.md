# Database schema and migrations

## How this repo applies schema changes

| Command | What it does |
|---------|----------------|
| **`make db-reset`** / **`npm run db:reset`** | Wipe `public` schema (optional), **`prisma db push`** to match `schema.prisma`, **`migrate resolve --applied`** for every checked-in migration on **this branch**, then **`E2E_SEED_FORCE` seed**. On **`main`** before this script lands, reset is still push+seed only — **`make migrate`** baselines history automatically (P3005). |
| **`make migrate`** / Tilt **`db-migrate`** | Rebuilds backend from the current branch, runs **`db-migrate.sh`** (`migrate deploy`, P3005 baseline, drift repair). Does not seed — use **`make db-reset`** or **`make seed`**. |
| **`make seed`** | Force reseed only (no schema wipe). |

Tilt database resources: **`db-reset`**, **`db-migrate`** (manual trigger only — they do not run on `tilt up` or when the backend rebuilds after a branch switch). Use **`make migrate`** / **`make db-reset`** for the full workflow including backend rebuild where needed.

### Why reset baselines migrations

Checked-in SQL under `backend/prisma/migrations/` is **incremental** (it assumes tables like `Scenario` already exist). You cannot bootstrap an empty database with **`migrate deploy`** alone.

**`db-reset`** therefore:

1. Syncs the live schema from **`schema.prisma`** (`db push`).
2. Records every migration folder on the current branch as already applied (`migrate resolve --applied`), so **`_prisma_migrations`** matches the database.
3. Seeds sample data.

After that, **`make migrate`** on another branch applies only **new** migration folders (the workflow for testing a migration on existing seeded data).

### Dev cycle: testing a new migration

1. **`make db-reset`** on **`main`** (or your base branch) — clean DB, baselined history, seed.
2. Create your migration: update `schema.prisma`, run `npx prisma migrate dev --name your_migration` in `backend/`.
3. **`make migrate`** on your feature branch — rebuilds the pod, runs the new migration SQL **without** wiping. Seed data comes from the earlier **`make db-reset`** (or run **`make seed`** if you need a refresh).
4. Verify the app and existing rows.

Do **not** run **`make db-reset`** on the feature branch before step 3 if you want to test migration SQL on data from step 1 (reset would mark your new migration as applied without running it).

### Testing on legacy-shaped data (restore / old volume)

Different from **`db-reset`**:

1. Database already has data under the **pre-migration** schema (dump restore, old volume, etc.).
2. **`prisma migrate deploy`** only — **no** force-seed.
3. Smoke-test the app.

See **`scripts/restore-database.sh path/to/backup.dump`** for dump restore + migrate deploy.

### E2E Docker

The **`migrate`** setup service runs **`db-reset.sh`** with **`SKIP_SEED=1`**; **`seed`** runs separately with **`E2E_SEED_FORCE`**.

## Seed / full reset (`E2E_SEED_FORCE` / `SEED_FORCE`)

Force-seed clears app data in an order that respects foreign keys. If you add a new model with foreign keys to `Scenario` or `Release`, update **`resetDatabaseForE2ESeed()`** in `backend/prisma/seed.ts`.

## Footguns

| Risk | Mitigation |
|------|------------|
| **`db-reset` then expecting new migration SQL to run on same branch** | Reset resolves **all** migrations on the branch as applied. Use **`make migrate`** on a branch that adds a **new** folder, after reset on the parent branch. |
| **Stale backend image in K8s** | Rebuild/redeploy so the pod includes new `prisma/migrations/*` and `scripts/db-reset.sh`. |
| **Changing applied migration SQL** | Checksum mismatch on deploy; **`make db-reset`** and start over. |
| **`NOT NULL` without `DEFAULT` on existing rows** | Use nullable, `DEFAULT`, or multi-step migration. |
| **P3005 after old `db push` + seed workflow** | Run **`make db-reset`** once to baseline history. |
| **P3018 / relation already exists on migrate** | Table was created by **`db push`** before deploy; **`make migrate`** marks the migration applied when the DB already matches. Or: `migrate resolve --applied "<name>"`. |

## Operational checklist for schema changes

1. Update `backend/prisma/schema.prisma`.
2. **`npx prisma migrate dev --name your_migration`** in `backend/` (or hand-write SQL for existing rows).
3. **`make db-reset`** on base branch, then **`make migrate`** on feature branch to test SQL on seed data — or **`make migrate`** on shared dev DB if you only need deploy.
4. Update seed wipe order in `seed.ts` if new relations block deletes.
5. Commit `backend/prisma/migrations/<folder>/`.

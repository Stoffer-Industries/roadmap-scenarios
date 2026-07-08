# E2E Tests (Playwright)

## Running Tests

Tests use a **fresh Docker Compose stack** each run (separate from Tilt), so your dev data stays untouched:

```bash
npm run test:e2e
```

This will:
1. Spin up a fresh postgres + backend + frontend (ports 5433, 3002, 8010)
2. Run `backend/scripts/db-reset.sh` (schema + baseline migrations) and seed (`E2E_SEED_FORCE` so data matches `backend/prisma/seed.ts`—e.g. **User Authentication** on **Frontend** at sprint **0**; **Aggressive** seeds `costSprintsOverride` on **User Authentication** (5) and **User Profile Management** (1))
3. Run Playwright tests

Tilt can keep running on 8080/3001/5432—no port conflicts.

To remove the test containers and volume after a run:
```bash
docker compose -p roadmap-test -f e2e/docker-compose.yml -f e2e/docker-compose.test.yml down -v
```

### Stale data without wiping the volume

If you start the stack **without** `scripts/start-test-env.sh` (or without `down -v`), Postgres can keep old data and the normal seed would **skip**. The test override sets **`E2E_SEED_FORCE=1`** on the `seed` service so each `docker compose ... run --rm seed` **truncates and reseeds** to the canonical baseline.

To re-seed manually against the test DB:

```bash
docker compose -p roadmap-test -f e2e/docker-compose.yml -f e2e/docker-compose.test.yml --profile setup run --rm seed
```

## UI Mode (debugging)

```bash
npm run test:e2e:ui
```

## Sharing Test Results

To share results (e.g. with AI or teammates):

1. **Terminal output**: Run `npx playwright test --reporter=list` and copy the output.
2. **Failure details**: For a specific failure, copy the error message from the terminal or from the report's error section.
3. **Report path**: The HTML report is at `playwright-report/index.html`. Open with `npx playwright show-report`.

## Test Structure

- `navigation.spec.ts` - Nav links, routing, layout
- `list-view.spec.ts` - Feature CRUD, filters, scenario-specific cost column (overrides vs global)
- `settings.spec.ts` - Projects, milestones, dates, squads tabs
- `scenarios.spec.ts` - Create/switch scenarios
- `calendar.spec.ts` - Calendar view, zoom, releases, drag-and-drop, milestone due date markers
- `overview.spec.ts` - Quarterly overview
- `import.spec.ts` - CSV import wizard

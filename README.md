# Roadmap Scenarios

A roadmapping tool with scenario management, featuring drag-and-drop scheduling across squad lanes and git-branch-style scenario comparison.

## Features

- **List View**: Create and manage features with title, description, project, milestone, and implementation cost (in sprints)
- **Calendar View**: Visual roadmap with 6 squad lanes, drag-and-drop scheduling, and automatic feature shifting
- **Quarterly Overview**: Compare scenarios and see which features land in each quarter
- **Scenario Management**: Create branched scenarios (like git) to explore different roadmap options

## Tech Stack

- **Frontend**: React, TypeScript, Vite, Tailwind CSS, dnd-kit, React Query, Zustand
- **Backend**: Node.js, Express, TypeScript
- **Database**: PostgreSQL with Prisma ORM

## Getting Started

Local development uses [Tilt](https://tilt.dev/) with a local Kubernetes cluster (e.g. Colima). Tilt uses the same Helm chart as production.

### Prerequisites

```bash
brew install colima kubectl tilt helm
```

### Make commands

```bash
make bootstrap   # install dependencies and ensure local k8s is running
make up          # start Tilt and deploy the app
make migrate     # rebuild backend, apply migrations, repair drift
make db-reset    # wipe, sync schema, baseline migrations, reseed (Tilt backend pod)
make seed        # force reseed only (no schema wipe)
make test        # run Playwright end-to-end tests
make down        # stop Tilt and Colima
make update      # refresh npm dependencies
```

### Run the app

Start Colima first (it provides both Docker and Kubernetes for Tilt):

```bash
make bootstrap
make up
```

After all pods are running in the Tilt UI, run **`make db-reset`** (or trigger Tilt **db-reset**) to create the schema, baseline migration history, and seed sample data.

**Schema changes:** Use **`make migrate`** after pulling a feature branch (rebuilds the backend image, applies SQL migrations). For a full wipe and reseed, use **`make db-reset`**; use **`make seed`** to reseed without wiping. Set **`SKIP_BACKEND_REBUILD=1 make migrate`** to skip the image rebuild. See **[docs/database-migrations.md](docs/database-migrations.md)**.

**Seed behavior:** **`make db-reset`** baselines `_prisma_migrations` and runs **`E2E_SEED_FORCE=1`** seed. Locally without Tilt: **`npm run db:reset`** in `backend/` (with `DATABASE_URL` set). **`make seed`** / **`npm run db:seed`** with **`E2E_SEED_FORCE=1`** reseeds without wiping schema.

**URLs:**
- Frontend: http://localhost:8080
- Backend API: http://localhost:3001
- Tilt UI: http://localhost:10350

### Stop

```bash
make down
```

### Troubleshooting

**"no configuration has been provided" / "Cannot connect to the Docker daemon"**

Colima is not running, so there is no Kubernetes config and no Docker socket. Start it, then restart Tilt:

```bash
colima start --kubernetes
# Wait until it’s up, then:
tilt up
```

If Colima was already running, run `colima list` and ensure the default context is active. Restart Tilt after fixing the cluster.

**Empty UI / no API data on http://localhost:8080**

1. **Use Tilt only** — dev app is **http://localhost:8080** (not **8010**; that is the optional E2E Docker stack).
2. **Stop E2E containers** if `npm run test:e2e` was run recently:
   ```bash
   docker compose -p roadmap-test -f e2e/docker-compose.yml -f e2e/docker-compose.test.yml down
   ```
3. **Check the API** — should return JSON quickly:
   ```bash
   curl -s http://localhost:8080/api/scenarios
   ```
   If that hangs but `curl -s http://localhost:3001/api/scenarios` works, restart the frontend (stale nginx upstream after a backend rebuild):
   ```bash
   kubectl rollout restart deployment/roadmap-scenarios-frontend -n roadmap-scenarios
   ```
   Or trigger a frontend rebuild in Tilt (picks up `nginx.dev.conf` DNS fix).
4. **Seed data** — `make migrate` only changes schema; use **`make db-reset`** or **`make seed`** if the DB has no scenarios/features.

### Nginx configuration by environment

The frontend image is built with different nginx configs depending on how traffic is routed:

| Environment | Config file | How `/api` is routed |
|-------------|-------------|----------------------|
| **Production (Helm)** | `nginx.conf` | Ingress routes `/api` to the backend. Frontend nginx only serves static assets (no extra hop). |
| **Tilt (local K8s)** | `nginx.dev.conf` | No Ingress in the path when using port-forwards. Frontend nginx proxies `/api` to `roadmap-scenarios-backend:3001`. |
| **Docker Compose** | `nginx.compose.conf` | No Ingress. Frontend nginx proxies `/api` to the `backend` service. |

- **Production**: Default `Dockerfile.frontend` uses `nginx.conf`. Ingress handles `/api` → backend and `/` → frontend.
- **Tilt**: Tiltfile builds the frontend with `NGINX_CONF=nginx.dev.conf` so the frontend pod can reach the backend service.
- **Compose**: Compose files pass `NGINX_CONF=nginx.compose.conf` so the frontend container uses the Compose service name `backend`.

## Commit Message Style

Commits are linted to enforce concise, tagged messages. Auto-generated draft messages are also normalized by a Git hook before linting.

Use the format:

```text
<type>: <short summary>

- <bullet 1>
- <bullet 2>
```

Allowed types: `feat`, `fix`, `refactor`, `perf`, `test`, `docs`, `chore`, `ci`, `build`, `revert`.

Optional one-time setup for a local commit template:

```bash
git config commit.template .gitmessage
```

## Project Structure

```
roadmap-scenarios/
├── frontend/               # React frontend
│   ├── src/
│   │   ├── api/           # API client functions
│   │   ├── components/    # React components
│   │   │   ├── ListView/      # Feature list management
│   │   │   ├── CalendarView/  # Roadmap calendar with drag-drop
│   │   │   ├── QuarterlyOverview/  # Scenario comparison
│   │   │   └── common/        # Shared components
│   │   ├── store/         # Zustand state management
│   │   └── types/         # TypeScript types
│   └── package.json
├── backend/                # Express backend
│   ├── src/
│   │   ├── routes/        # API routes
│   │   └── index.ts       # Server entry point
│   ├── prisma/
│   │   ├── schema.prisma  # Database schema
│   │   └── seed.ts        # Seed data
│   └── package.json
├── helm/roadmap-scenarios/ # Helm chart (used for both local & production)
│   ├── templates/         # Kubernetes manifest templates
│   ├── values.yaml        # Default chart values
│   └── values-local.yaml  # Local development overrides
├── Tiltfile               # Tilt configuration for local k8s dev
└── package.json           # Root package (workspaces)
```

## Data Model

- **Features**: Work items with title, description, project, milestone, and cost (sprints)
- **Projects**: Groupings for features with a color for visual identification
- **Milestones**: Time-based groupings with target dates
- **Squads**: The 6 teams that can work on features
- **Scenarios**: Different roadmap configurations (like git branches)
- **Placements**: Where a feature is placed (squad + start sprint) within a scenario

## Sprint Model

- 1 sprint = 2 weeks
- 4 sprints = 1 month
- 12 sprints = 1 quarter
- Feature sizes are determined by `costSprints`

## Deployment

The app ships with Docker images and a Helm chart for Kubernetes demos. Local development uses the same chart via Tilt (`values-local.yaml`).

### Build images

```bash
docker build -f Dockerfile.frontend -t roadmap-scenarios-frontend:latest .
docker build -f Dockerfile.backend -t roadmap-scenarios-backend:latest .
```

Push to your registry and set `frontend.image.repository` / `backend.image.repository` when installing, or load images into a local cluster (as Tilt does with `pullPolicy: Never`).

### Helm install

Bundled PostgreSQL is enabled by default. For an external database (e.g. Neon), set `postgres.enabled=false` and `backend.env.databaseUrl`.

```bash
helm install roadmap-scenarios ./helm/roadmap-scenarios \
  -n roadmap-scenarios \
  --create-namespace \
  --set postgres.auth.password=secure-password

# Custom image registry
helm upgrade --install roadmap-scenarios ./helm/roadmap-scenarios \
  -n roadmap-scenarios \
  --set frontend.image.repository=ghcr.io/you/roadmap-scenarios-frontend \
  --set backend.image.repository=ghcr.io/you/roadmap-scenarios-backend
```

## Usage

### Creating Features

1. Go to the List View
2. Click "Add Feature"
3. Fill in the details (title, description, project, milestone, cost)

### Scheduling Features

1. Go to the Calendar View
2. Drag features from the "Unplaced" sidebar
3. Drop them on a squad lane at the desired sprint
4. Features automatically shift when you insert between existing ones

### Comparing Scenarios

1. Create a new scenario using the "+" button in the header
2. Make changes to the schedule in the new scenario
3. Go to the Quarterly Overview
4. Select the baseline scenario to compare against
5. See which features moved earlier (green), later (red), or changed squads (yellow)

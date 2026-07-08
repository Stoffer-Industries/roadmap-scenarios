# -*- mode: Python -*-

# Roadmap Scenarios - Tilt Configuration
# Run with: tilt up
#
# Prerequisites:
#   colima start --kubernetes  # or another local k8s cluster
#   kubectl cluster-info       # verify cluster is accessible

# ============================================
# Build Configuration
# ============================================

# Backend image uses the production Dockerfile (compiled dist in the image).
# No live_update sync/run: the prod image is not set up for hot-reload; omitting
# live_update avoids Tilt requiring at least one sync or run alongside fall_back_on.
docker_build(
    'roadmap-backend',
    context='.',
    dockerfile='Dockerfile.backend',
)

# Build the frontend image
# Note: The production image is nginx-based without npm, so we can't do in-container
# builds. Source file changes trigger a full image rebuild via fall_back_on.
# For faster iteration during development, consider running `npm run dev` locally.
docker_build(
    'roadmap-frontend',
    context='.',
    dockerfile='Dockerfile.frontend',
    build_args={'NGINX_CONF': 'nginx.dev.conf'},
    live_update=[
        # Source changes require a full rebuild (npm not available in nginx image)
        # fall_back_on must be first in the list
        fall_back_on(['./frontend/src', './packages/shared/src']),
        # Static assets can be synced directly without rebuild
        sync('./frontend/public', '/usr/share/nginx/html'),
    ],
)

# ============================================
# Kubernetes Resources (via Helm)
# ============================================

# Deploy using Helm chart with local values (run helm template explicitly so PATH is respected)
k8s_yaml(local(
    'helm template roadmap-scenarios ./helm/roadmap-scenarios -f ./helm/roadmap-scenarios/values-local.yaml',
))

# ============================================
# Resource Configuration
# ============================================

# PostgreSQL database
k8s_resource(
    'roadmap-scenarios-postgres',
    port_forwards='5432:5432',
    labels=['database'],
)

# Backend API - depends on postgres
k8s_resource(
    'roadmap-scenarios-backend',
    port_forwards='3001:3001',
    resource_deps=['roadmap-scenarios-postgres'],
    labels=['app'],
)

# Frontend - depends on backend
k8s_resource(
    'roadmap-scenarios-frontend',
    port_forwards='8080:80',
    resource_deps=['roadmap-scenarios-backend'],
    labels=['app'],
)

# ============================================
# Local Resource: Database Setup
# ============================================

# Manual only: do not re-run when the backend image rebuilds (e.g. git checkout).
# Rebuild + migrate: `make migrate` (triggers backend, then db-migrate.sh).
local_resource(
    'db-migrate',
    cmd='kubectl exec -n roadmap-scenarios deploy/roadmap-scenarios-backend -- sh -c "cd /app/backend && sh scripts/db-migrate.sh"',
    resource_deps=['roadmap-scenarios-backend'],
    labels=['database'],
    auto_init=False,
    trigger_mode=TRIGGER_MODE_MANUAL,
)

# Manual only — same as `make db-reset`.
local_resource(
    'db-reset',
    cmd='kubectl exec -n roadmap-scenarios deploy/roadmap-scenarios-backend -- sh -c "cd /app/backend && sh scripts/db-reset.sh"',
    resource_deps=['roadmap-scenarios-backend'],
    labels=['database'],
    auto_init=False,
    trigger_mode=TRIGGER_MODE_MANUAL,
)

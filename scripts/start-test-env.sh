#!/usr/bin/env bash
# Start a fresh Docker Compose stack for E2E tests.
# Uses different ports (8010, 3002, 5433) so Tilt can keep running on 8080, 3001, 5432.

set -e

COMPOSE="docker compose -p roadmap-test -f e2e/docker-compose.yml -f e2e/docker-compose.test.yml"
FRONTEND_URL="http://localhost:8010"

echo "Stopping and removing any existing test containers and volumes..."
$COMPOSE down -v 2>/dev/null || true

echo "Starting postgres..."
$COMPOSE up -d postgres

echo "Waiting for postgres..."
until $COMPOSE exec -T postgres pg_isready -U postgres 2>/dev/null; do
  sleep 1
done

echo "Running migrations..."
$COMPOSE --profile setup run --build --rm migrate

echo "Verifying schema..."
$COMPOSE exec -T postgres psql -U postgres -d roadmap_scenarios -c '\dt "ScenarioRelease"' >/dev/null

echo "Seeding database..."
$COMPOSE --profile setup run --build --rm seed

echo "Building and starting backend and frontend..."
$COMPOSE up -d --build backend frontend

echo "Waiting for frontend at $FRONTEND_URL..."
until curl -sf "$FRONTEND_URL" > /dev/null 2>&1; do
  sleep 1
done

echo "Test environment ready at $FRONTEND_URL"

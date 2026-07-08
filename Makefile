SHELL := /bin/bash

.PHONY: bootstrap up down migrate db-migrate db-reset seed test update

KUBE_NS ?= roadmap-scenarios
KUBE_BACKEND_DEPLOY ?= roadmap-scenarios-backend
KUBE_DB = kubectl exec -n $(KUBE_NS) deploy/$(KUBE_BACKEND_DEPLOY) -- sh -c

bootstrap:
	npm install
	git config commit.template .gitmessage
	colima status >/dev/null 2>&1 || colima start --kubernetes
	kubectl get nodes

up:
	colima status >/dev/null 2>&1 || colima start --kubernetes
	kubectl get nodes
	tilt up

down:
	tilt down
	colima stop

# Rebuild backend from current branch, apply migrations, repair drift
migrate:
	@if [ "$${SKIP_BACKEND_REBUILD:-}" != "1" ]; then \
	  echo "Rebuilding backend so the pod includes current prisma/migrations..."; \
	  tilt trigger roadmap-scenarios-backend; \
	  KUBE_NAMESPACE=$(KUBE_NS) KUBE_BACKEND_DEPLOY=$(KUBE_BACKEND_DEPLOY) sh scripts/wait-backend-rollout.sh; \
	fi
	$(KUBE_DB) "cd /app/backend && sh scripts/db-migrate.sh"

# Alias for migrate
db-migrate: migrate

# Dev only: wipe, sync schema, baseline migrations, reseed (see backend/scripts/db-reset.sh)
db-reset:
	$(KUBE_DB) "cd /app/backend && sh scripts/db-reset.sh"

# Reseed without wiping schema (requires existing tables)
seed:
	$(KUBE_DB) "cd /app/backend && env E2E_SEED_FORCE=1 npx tsx prisma/seed.ts"

test:
	npm run test:e2e

update:
	npm install

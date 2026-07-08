#!/usr/bin/env bash
# Wait for the backend Deployment to exist and finish rolling out (after tilt trigger / rebuild).
set -euo pipefail

NS="${KUBE_NAMESPACE:-roadmap-scenarios}"
DEPLOY="${KUBE_BACKEND_DEPLOY:-roadmap-scenarios-backend}"
TIMEOUT="${KUBE_ROLLOUT_TIMEOUT:-300s}"

if ! kubectl get namespace "$NS" &>/dev/null; then
  echo "ERROR: namespace '$NS' not found. Run: make up" >&2
  exit 1
fi

echo "Waiting for deployment/$DEPLOY in namespace $NS..."
for i in $(seq 1 90); do
  if kubectl get deployment "$DEPLOY" -n "$NS" &>/dev/null; then
    kubectl rollout status "deployment/$DEPLOY" -n "$NS" --timeout="$TIMEOUT"
    exit 0
  fi
  sleep 2
done

echo "ERROR: deployment/$DEPLOY not found in namespace $NS after ~3 minutes." >&2
echo "Check: kubectl config current-context" >&2
echo "       kubectl get deploy -n $NS" >&2
echo "       tilt up  (app must be running)" >&2
exit 1

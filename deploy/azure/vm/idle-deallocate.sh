#!/usr/bin/env bash
set -euo pipefail

# Self-deallocates this Azure VM after IDLE_MINUTES with 0 active sandbox pods.
# Uses Azure Instance Metadata Service (IMDS) Managed Identity — ZERO secrets stored on disk!
#
# Config file: /etc/flowent/idle.env (optional overrides):
#   IDLE_MINUTES=15
#   SUBSCRIPTION_ID=...
#   RESOURCE_GROUP=...
#   VM_NAME=...

CONFIG_FILE="/etc/flowent/idle.env"
[ -f "$CONFIG_FILE" ] && source "$CONFIG_FILE"

IDLE_MINUTES="${IDLE_MINUTES:-15}"
STATE_FILE="/var/run/flowent-last-active"
NOW=$(date +%s)

# 1. Check active Flowent sandbox pods
SANDBOX_COUNT=$(sudo k3s kubectl get pods -l sandboxId --no-headers 2>/dev/null | grep -c . || true)

# 2. Check recent ingress-nginx access (skip if non-health API traffic occurred recently)
RECENT_ACTIVITY=0
if sudo k3s kubectl logs -n ingress-nginx deploy/ingress-nginx-controller --since=1m 2>/dev/null \
  | grep -vE '/_status/(healthz|readyz)|/api/sandbox/health' \
  | grep -qE 'HTTP/1\.[01]"|HTTP/2'; then
  RECENT_ACTIVITY=1
fi

if [ "$SANDBOX_COUNT" -gt 0 ] || [ "$RECENT_ACTIVITY" -eq 1 ]; then
  echo "$NOW" > "$STATE_FILE"
  exit 0
fi

# Initialize marker on first boot so VM never shuts down immediately while warming up
if [ ! -f "$STATE_FILE" ]; then
  echo "$NOW" > "$STATE_FILE"
  exit 0
fi

LAST_ACTIVE=$(cat "$STATE_FILE")
IDLE_SECS=$((NOW - LAST_ACTIVE))
THRESHOLD_SECS=$((IDLE_MINUTES * 60))

if [ "$IDLE_SECS" -lt "$THRESHOLD_SECS" ]; then
  exit 0
fi

echo "[flowent-idle] Idle for ${IDLE_SECS}s (threshold=${THRESHOLD_SECS}s, sandboxes=0) — deallocating VM!"

# Fetch VM metadata automatically from Azure IMDS if not provided in idle.env
META=$(curl -sS -H Metadata:true "http://169.254.169.254/metadata/instance/compute?api-version=2021-02-01")
SUBSCRIPTION_ID="${SUBSCRIPTION_ID:-$(echo "$META" | python3 -c "import sys,json; print(json.load(sys.stdin)['subscriptionId'])")}"
RESOURCE_GROUP="${RESOURCE_GROUP:-$(echo "$META" | python3 -c "import sys,json; print(json.load(sys.stdin)['resourceGroupName'])")}"
VM_NAME="${VM_NAME:-$(echo "$META" | python3 -c "import sys,json; print(json.load(sys.stdin)['name'])")}"

# Acquire short-lived ARM access token via System-Assigned Managed Identity
TOKEN=$(curl -sS -H Metadata:true \
  "http://169.254.169.254/metadata/identity/oauth2/token?api-version=2018-02-01&resource=https://management.azure.com/" \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['access_token'])")

# Call Azure ARM /deallocate (stops compute billing to $0.00/hr — unlike `sudo shutdown`!)
HTTP_CODE=$(curl -sS -o /dev/null -w "%{http_code}" -X POST \
  -H "Authorization: Bearer ${TOKEN}" \
  -H "Content-Length: 0" \
  "https://management.azure.com/subscriptions/${SUBSCRIPTION_ID}/resourceGroups/${RESOURCE_GROUP}/providers/Microsoft.Compute/virtualMachines/${VM_NAME}/deallocate?api-version=2024-03-01")

echo "[flowent-idle] Deallocate API returned HTTP ${HTTP_CODE}"
# Reset marker so next boot gets a fresh idle grace window
rm -f "$STATE_FILE"

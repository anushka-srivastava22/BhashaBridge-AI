#!/usr/bin/env bash
# Idempotent Cloud Monitoring & Logging setup script for BhashaBridge AI (Phase 6).
# Note: `gcloud beta monitoring channels` is in Beta/Preview.

set -euo pipefail

PROJECT_ID="${PROJECT_ID:-geminisprint26del-4675}"
ALERT_EMAIL="${ALERT_EMAIL:-}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

CHANNEL_FLAGS=()

if [[ -n "${ALERT_EMAIL}" ]]; then
  echo "# Check for existing email notification channel for ${ALERT_EMAIL} (Beta command)"
  CHANNEL_ID="$(gcloud beta monitoring channels list \
    --project="${PROJECT_ID}" \
    --filter="type=\"email\" AND labels.email_address=\"${ALERT_EMAIL}\"" \
    --format="value(name)" | head -n 1)"

  if [[ -z "${CHANNEL_ID}" ]]; then
    echo "# Create email notification channel for ${ALERT_EMAIL} (Beta command)"
    CHANNEL_ID="$(gcloud beta monitoring channels create \
      --project="${PROJECT_ID}" \
      --display-name="BhashaBridge Alerts" \
      --description="Operational alerts for BhashaBridge AI Cloud Run service" \
      --type=email \
      --channel-labels="email_address=${ALERT_EMAIL}" \
      --format="value(name)")"
  else
    echo "# Email notification channel already exists: ${CHANNEL_ID}"
  fi
  CHANNEL_FLAGS=(--notification-channels="${CHANNEL_ID}")
else
  echo "# NOTE: ALERT_EMAIL not set; creating policies without email channel (visible in Cloud Monitoring Console)."
fi

create_policy_if_missing() {
  local policy_file="$1"
  local display_name="$2"

  local existing
  existing="$(gcloud monitoring policies list \
    --project="${PROJECT_ID}" \
    --filter="displayName=\"${display_name}\"" \
    --format="value(name)" | head -n 1)"

  if [[ -z "${existing}" ]]; then
    echo "# Create Cloud Monitoring alert policy: ${display_name}"
    gcloud monitoring policies create \
      --project="${PROJECT_ID}" \
      --policy-from-file="${policy_file}" \
      "${CHANNEL_FLAGS[@]}"
  else
    echo "# Alert policy '${display_name}' already exists (${existing}); skipping create"
  fi
}

create_policy_if_missing "${SCRIPT_DIR}/alerts/high-error-rate.json" "BhashaBridge AI - High 5xx Error Rate"
create_policy_if_missing "${SCRIPT_DIR}/alerts/high-latency.json" "BhashaBridge AI - High P95 Latency (> 6s)"

echo ""
echo "Monitoring policies configured. Useful Cloud Logging command:"
echo "  gcloud logging read 'resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"bhashabridge-ai\" AND severity>=ERROR' --project=${PROJECT_ID} --limit=25"

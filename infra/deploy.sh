#!/usr/bin/env bash
# Deploy BhashaBridge AI to Google Cloud Run (asia-south1) and verify with live HTTP checks.

set -euo pipefail

PROJECT_ID="${PROJECT_ID:-geminisprint26del-4675}"
REGION="${REGION:-asia-south1}"
SERVICE_NAME="bhashabridge-ai"
ARTIFACT_REPO="bhashabridge"
IMAGE_TAG="${IMAGE_TAG:-$(date +%Y%m%d-%H%M%S)}"
IMAGE_URI="${REGION}-docker.pkg.dev/${PROJECT_ID}/${ARTIFACT_REPO}/${SERVICE_NAME}:${IMAGE_TAG}"

RUN_SA_EMAIL="bhashabridge-run-sa@${PROJECT_ID}.iam.gserviceaccount.com"
BUILD_SA_EMAIL="bhashabridge-build-sa@${PROJECT_ID}.iam.gserviceaccount.com"
BUILD_BUCKET="gs://${PROJECT_ID}-bhashabridge-build"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"

echo "# 1. Verify GEMINI_API_KEY secret has at least one enabled version"
LATEST_VER="$(gcloud secrets versions list gemini-api-key --project="${PROJECT_ID}" --filter="state=ENABLED" --limit=1 --format="value(name)")"
if [[ -z "${LATEST_VER}" ]]; then
  echo "ERROR: Secret 'gemini-api-key' has no enabled versions. Run:" >&2
  echo "  printf '%s' 'YOUR_GEMINI_API_KEY' | gcloud secrets versions add gemini-api-key --data-file=- --project=${PROJECT_ID}" >&2
  exit 1
fi

echo "# 2. Build and push container image via Cloud Build using dedicated build SA"
gcloud builds submit "${ROOT_DIR}" \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --tag="${IMAGE_URI}" \
  --service-account="projects/${PROJECT_ID}/serviceAccounts/${BUILD_SA_EMAIL}" \
  --gcs-source-staging-dir="${BUILD_BUCKET}/source" \
  --gcs-log-dir="${BUILD_BUCKET}/logs"

echo "# 3. Deploy Cloud Run service (${SERVICE_NAME}) in ${REGION} with scale-to-zero and Secret Manager injection"
gcloud run deploy "${SERVICE_NAME}" \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --image="${IMAGE_URI}" \
  --service-account="${RUN_SA_EMAIL}" \
  --set-secrets="GEMINI_API_KEY=gemini-api-key:latest" \
  --set-env-vars="NODE_ENV=production" \
  --port=3000 \
  --cpu=1 \
  --memory=512Mi \
  --min-instances=0 \
  --max-instances=3 \
  --concurrency=40 \
  --allow-unauthenticated

SERVICE_URL="$(gcloud run services describe "${SERVICE_NAME}" --project="${PROJECT_ID}" --region="${REGION}" --format="value(status.url)")"
echo ""
echo "Public Cloud Run URL: ${SERVICE_URL}"

echo "# 4. Verify live Cloud Run health and AI explanation endpoint"
curl -fsS "${SERVICE_URL}/api/health"
echo ""
curl -fsS -X POST "${SERVICE_URL}/api/learn/explain" \
  -H "Content-Type: application/json" \
  -d '{"text":"Explain why 1/2 + 1/4 = 3/4 using roti pieces.","language":"en","grade":6,"paceLevel":"simple"}' | head -c 400
echo ""
echo "Deployment and live smoke check succeeded."

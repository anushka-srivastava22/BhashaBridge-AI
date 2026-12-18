#!/usr/bin/env bash
# Idempotent Google Cloud bootstrap script for BhashaBridge AI (Phase 2).
# Target project: geminisprint26del-4675 | Region: asia-south1 (Mumbai) | Budget cap: $5/mo

set -euo pipefail

PROJECT_ID="${PROJECT_ID:-geminisprint26del-4675}"
REGION="${REGION:-asia-south1}"
ARTIFACT_REPO="bhashabridge"
UPLOAD_BUCKET="gs://${PROJECT_ID}-bhashabridge-uploads"
BUILD_BUCKET="gs://${PROJECT_ID}-bhashabridge-build"
SECRET_NAME="gemini-api-key"
BUDGET_DISPLAY_NAME="bhashabridge-5usd-cap"

RUN_SA_NAME="bhashabridge-run-sa"
RUN_SA_EMAIL="${RUN_SA_NAME}@${PROJECT_ID}.iam.gserviceaccount.com"

BUILD_SA_NAME="bhashabridge-build-sa"
BUILD_SA_EMAIL="${BUILD_SA_NAME}@${PROJECT_ID}.iam.gserviceaccount.com"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

run_cmd() {
  local comment="$1"
  shift
  echo ""
  echo "# ${comment}"
  echo "+ $*"
  "$@"
}

# 1. Configure default gcloud project and Cloud Run region
run_cmd "Set active GCP project to ${PROJECT_ID}" \
  gcloud config set project "${PROJECT_ID}"

run_cmd "Set default Cloud Run region to ${REGION}" \
  gcloud config set run/region "${REGION}"

# 2. Enable required Google Cloud APIs (idempotent)
run_cmd "Enable Cloud Run, Cloud Build, Artifact Registry, Secret Manager, Firestore, Storage, Billing, Monitoring, Logging, IAM, and Firebase APIs" \
  gcloud services enable \
    run.googleapis.com \
    cloudbuild.googleapis.com \
    artifactregistry.googleapis.com \
    secretmanager.googleapis.com \
    firestore.googleapis.com \
    storage.googleapis.com \
    cloudbilling.googleapis.com \
    billingbudgets.googleapis.com \
    monitoring.googleapis.com \
    logging.googleapis.com \
    iam.googleapis.com \
    firebase.googleapis.com \
    identitytoolkit.googleapis.com \
    --project="${PROJECT_ID}"

# 3. Create dedicated least-privilege service accounts (never use default compute SA or Owner)
if ! gcloud iam service-accounts describe "${RUN_SA_EMAIL}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  run_cmd "Create Cloud Run runtime service account (${RUN_SA_NAME})" \
    gcloud iam service-accounts create "${RUN_SA_NAME}" \
      --display-name="BhashaBridge Cloud Run Runtime SA" \
      --project="${PROJECT_ID}"
else
  echo "# Runtime service account ${RUN_SA_EMAIL} already exists; skipping create"
fi

if ! gcloud iam service-accounts describe "${BUILD_SA_EMAIL}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  run_cmd "Create Cloud Build deployment service account (${BUILD_SA_NAME})" \
    gcloud iam service-accounts create "${BUILD_SA_NAME}" \
      --display-name="BhashaBridge Cloud Build CI/CD SA" \
      --project="${PROJECT_ID}"
else
  echo "# Build service account ${BUILD_SA_EMAIL} already exists; skipping create"
fi

# 4. Bind least-privilege project IAM roles for runtime and build SAs
run_cmd "Grant runtime SA Firestore read/write access (roles/datastore.user)" \
  gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
    --member="serviceAccount:${RUN_SA_EMAIL}" \
    --role="roles/datastore.user" \
    --condition=None >/dev/null

run_cmd "Grant runtime SA Cloud Logging writer role (roles/logging.logWriter)" \
  gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
    --member="serviceAccount:${RUN_SA_EMAIL}" \
    --role="roles/logging.logWriter" \
    --condition=None >/dev/null

run_cmd "Grant runtime SA Cloud Monitoring metric writer role (roles/monitoring.metricWriter)" \
  gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
    --member="serviceAccount:${RUN_SA_EMAIL}" \
    --role="roles/monitoring.metricWriter" \
    --condition=None >/dev/null

run_cmd "Grant build SA Cloud Run developer role to deploy services (roles/run.developer)" \
  gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
    --member="serviceAccount:${BUILD_SA_EMAIL}" \
    --role="roles/run.developer" \
    --condition=None >/dev/null

run_cmd "Grant build SA Cloud Logging writer role (roles/logging.logWriter)" \
  gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
    --member="serviceAccount:${BUILD_SA_EMAIL}" \
    --role="roles/logging.logWriter" \
    --condition=None >/dev/null

run_cmd "Grant build SA Cloud Build worker role (roles/cloudbuild.builds.builder)" \
  gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
    --member="serviceAccount:${BUILD_SA_EMAIL}" \
    --role="roles/cloudbuild.builds.builder" \
    --condition=None >/dev/null

run_cmd "Allow build SA to act as runtime SA when deploying to Cloud Run (roles/iam.serviceAccountUser)" \
  gcloud iam service-accounts add-iam-policy-binding "${RUN_SA_EMAIL}" \
    --member="serviceAccount:${BUILD_SA_EMAIL}" \
    --role="roles/iam.serviceAccountUser" \
    --project="${PROJECT_ID}" >/dev/null

# 5. Create Artifact Registry Docker repository in asia-south1
if ! gcloud artifacts repositories describe "${ARTIFACT_REPO}" --location="${REGION}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  run_cmd "Create Artifact Registry Docker repository in ${REGION}" \
    gcloud artifacts repositories create "${ARTIFACT_REPO}" \
      --repository-format=docker \
      --location="${REGION}" \
      --description="BhashaBridge AI container images" \
      --project="${PROJECT_ID}"
else
  echo "# Artifact Registry repository ${ARTIFACT_REPO} already exists; skipping create"
fi

run_cmd "Grant build SA Artifact Registry writer role scoped to ${ARTIFACT_REPO}" \
  gcloud artifacts repositories add-iam-policy-binding "${ARTIFACT_REPO}" \
    --location="${REGION}" \
    --member="serviceAccount:${BUILD_SA_EMAIL}" \
    --role="roles/artifactregistry.writer" \
    --project="${PROJECT_ID}" >/dev/null

# 6. Create Cloud Storage bucket for compressed question images with 30-day TTL lifecycle
if ! gcloud storage buckets describe "${UPLOAD_BUCKET}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  run_cmd "Create GCS uploads bucket in ${REGION} with uniform bucket-level access and 30-day lifecycle deletion" \
    gcloud storage buckets create "${UPLOAD_BUCKET}" \
      --location="${REGION}" \
      --uniform-bucket-level-access \
      --lifecycle-file="${SCRIPT_DIR}/lifecycle.json" \
      --project="${PROJECT_ID}"
else
  echo "# Bucket ${UPLOAD_BUCKET} already exists; ensuring 30-day lifecycle policy is applied"
  run_cmd "Update GCS bucket lifecycle policy to 30-day auto-delete" \
    gcloud storage buckets update "${UPLOAD_BUCKET}" \
      --lifecycle-file="${SCRIPT_DIR}/lifecycle.json"
fi

run_cmd "Grant runtime SA object-level read/write access scoped to ${UPLOAD_BUCKET}" \
  gcloud storage buckets add-iam-policy-binding "${UPLOAD_BUCKET}" \
    --member="serviceAccount:${RUN_SA_EMAIL}" \
    --role="roles/storage.objectUser" >/dev/null

if ! gcloud storage buckets describe "${BUILD_BUCKET}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  run_cmd "Create regional Cloud Build source/logs bucket in ${REGION} with 30-day cleanup" \
    gcloud storage buckets create "${BUILD_BUCKET}" \
      --location="${REGION}" \
      --uniform-bucket-level-access \
      --lifecycle-file="${SCRIPT_DIR}/lifecycle.json" \
      --project="${PROJECT_ID}"
else
  echo "# Build bucket ${BUILD_BUCKET} already exists; skipping create"
fi

run_cmd "Grant build SA object access scoped to ${BUILD_BUCKET}" \
  gcloud storage buckets add-iam-policy-binding "${BUILD_BUCKET}" \
    --member="serviceAccount:${BUILD_SA_EMAIL}" \
    --role="roles/storage.objectUser" >/dev/null

# 7. Create Cloud Firestore database in Native mode in asia-south1
if ! gcloud firestore databases describe --database="(default)" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  run_cmd "Create Firestore Native database in ${REGION}" \
    gcloud firestore databases create \
      --location="${REGION}" \
      --type=firestore-native \
      --project="${PROJECT_ID}"
else
  echo "# Firestore (default) database already exists; skipping create"
fi

# 8. Create Secret Manager secret for GEMINI_API_KEY and bind least-privilege accessor
if ! gcloud secrets describe "${SECRET_NAME}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  run_cmd "Create Secret Manager secret ${SECRET_NAME} with automatic replication" \
    gcloud secrets create "${SECRET_NAME}" \
      --replication-policy="automatic" \
      --project="${PROJECT_ID}"
else
  echo "# Secret ${SECRET_NAME} already exists; skipping create"
fi

run_cmd "Grant runtime SA secretAccessor role scoped only to ${SECRET_NAME}" \
  gcloud secrets add-iam-policy-binding "${SECRET_NAME}" \
    --member="serviceAccount:${RUN_SA_EMAIL}" \
    --role="roles/secretmanager.secretAccessor" \
    --project="${PROJECT_ID}" >/dev/null

if [[ -n "${GEMINI_API_KEY:-}" ]]; then
  echo ""
  echo "# Add a new secret version to ${SECRET_NAME} from GEMINI_API_KEY environment variable"
  printf '%s' "${GEMINI_API_KEY}" | gcloud secrets versions add "${SECRET_NAME}" --data-file=- --project="${PROJECT_ID}"
else
  echo ""
  echo "# NOTE: GEMINI_API_KEY env var not set. Add your key before deploying with:"
  echo "#   printf '%s' 'YOUR_KEY' | gcloud secrets versions add ${SECRET_NAME} --data-file=- --project=${PROJECT_ID}"
fi

# 9. Create $5 USD monthly Billing Budget with alerts at 50%, 90%, and 100%
BILLING_ACCOUNT="$(gcloud billing projects describe "${PROJECT_ID}" --format='value(billingAccountName)' | sed 's|billingAccounts/||')"
if [[ -z "${BILLING_ACCOUNT}" ]]; then
  echo "ERROR: No billing account linked to ${PROJECT_ID}. Link a billing account before creating budget alerts." >&2
  exit 1
fi

EXISTING_BUDGET="$(gcloud billing budgets list \
  --billing-account="${BILLING_ACCOUNT}" \
  --filter="displayName=\"${BUDGET_DISPLAY_NAME}\"" \
  --format="value(name)")"

if [[ -z "${EXISTING_BUDGET}" ]]; then
  run_cmd "Create \$5 USD monthly budget alert (50%, 90%, 100% actual + 100% forecasted) scoped to ${PROJECT_ID}" \
    gcloud billing budgets create \
      --billing-account="${BILLING_ACCOUNT}" \
      --display-name="${BUDGET_DISPLAY_NAME}" \
      --budget-amount=5USD \
      --filter-projects="projects/${PROJECT_ID}" \
      --threshold-rule=percent=0.5,basis=current-spend \
      --threshold-rule=percent=0.9,basis=current-spend \
      --threshold-rule=percent=1.0,basis=current-spend \
      --threshold-rule=percent=1.0,basis=forecasted-spend
else
  echo "# Billing budget ${BUDGET_DISPLAY_NAME} already exists (${EXISTING_BUDGET}); skipping create"
fi

echo ""
echo "Bootstrap complete for project ${PROJECT_ID} in ${REGION}."

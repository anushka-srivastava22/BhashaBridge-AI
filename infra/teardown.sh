#!/usr/bin/env bash
# Safe teardown script for BhashaBridge AI resources in geminisprint26del-4675.
# Deletes Cloud Run service, Artifact Registry repo, GCS buckets, Secret Manager secret,
# Cloud Monitoring policies, and dedicated service accounts (leaves Firestore DB unless CONFIRM_DELETE_FIRESTORE=yes).

set -euo pipefail

PROJECT_ID="${PROJECT_ID:-geminisprint26del-4675}"
REGION="${REGION:-asia-south1}"
SERVICE_NAME="bhashabridge-ai"
ARTIFACT_REPO="bhashabridge"
UPLOAD_BUCKET="gs://${PROJECT_ID}-bhashabridge-uploads"
BUILD_BUCKET="gs://${PROJECT_ID}-bhashabridge-build"
SECRET_NAME="gemini-api-key"
RUN_SA_EMAIL="bhashabridge-run-sa@${PROJECT_ID}.iam.gserviceaccount.com"
BUILD_SA_EMAIL="bhashabridge-build-sa@${PROJECT_ID}.iam.gserviceaccount.com"

if [[ "${FORCE_TEARDOWN:-}" != "yes" ]]; then
  read -r -p "This will DELETE BhashaBridge AI Cloud Run, buckets, images, secret, and SAs in ${PROJECT_ID}. Type 'yes' to continue: " REPLY
  if [[ "${REPLY}" != "yes" ]]; then
    echo "Teardown cancelled."
    exit 0
  fi
fi

# 1. Delete Cloud Run service if present
if gcloud run services describe "${SERVICE_NAME}" --region="${REGION}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  echo "# Delete Cloud Run service ${SERVICE_NAME}"
  gcloud run services delete "${SERVICE_NAME}" --region="${REGION}" --project="${PROJECT_ID}" --quiet
fi

# 2. Delete Artifact Registry Docker repository
if gcloud artifacts repositories describe "${ARTIFACT_REPO}" --location="${REGION}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  echo "# Delete Artifact Registry repository ${ARTIFACT_REPO}"
  gcloud artifacts repositories delete "${ARTIFACT_REPO}" --location="${REGION}" --project="${PROJECT_ID}" --quiet
fi

# 3. Delete Cloud Storage buckets and objects
for BUCKET in "${UPLOAD_BUCKET}" "${BUILD_BUCKET}"; do
  if gcloud storage buckets describe "${BUCKET}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
    echo "# Delete GCS bucket ${BUCKET} and all objects"
    gcloud storage rm -r "${BUCKET}" --quiet
  fi
done

# 4. Delete Secret Manager secret
if gcloud secrets describe "${SECRET_NAME}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  echo "# Delete Secret Manager secret ${SECRET_NAME}"
  gcloud secrets delete "${SECRET_NAME}" --project="${PROJECT_ID}" --quiet
fi

# 5. Delete Cloud Monitoring alert policies created for BhashaBridge AI
for POLICY_NAME in $(gcloud monitoring policies list --project="${PROJECT_ID}" --filter='displayName:"BhashaBridge AI"' --format="value(name)"); do
  echo "# Delete Cloud Monitoring policy ${POLICY_NAME}"
  gcloud monitoring policies delete "${POLICY_NAME}" --project="${PROJECT_ID}" --quiet
done

# 6. Delete dedicated service accounts
for SA_EMAIL in "${RUN_SA_EMAIL}" "${BUILD_SA_EMAIL}"; do
  if gcloud iam service-accounts describe "${SA_EMAIL}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
    echo "# Delete service account ${SA_EMAIL}"
    gcloud iam service-accounts delete "${SA_EMAIL}" --project="${PROJECT_ID}" --quiet
  fi
done

echo ""
echo "Teardown complete for ${PROJECT_ID}."
echo "Note: Firestore database was preserved to avoid accidental student data loss; delete manually in Console if desired."

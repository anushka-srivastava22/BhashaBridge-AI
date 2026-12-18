# Architecture & Design Decisions — BhashaBridge AI

## Phase 1 Decisions

### 1. Build Type: Web App with Gemini Features (Not ADK Agent)
- **Choice**: Mobile-first React + Express full-stack web app with server-side Gemini API calls (`@google/genai` Interactions API).
- **Trade-off**: An ADK multi-agent setup adds orchestration complexity and extra LLM round-trips (higher latency and token cost). BhashaBridge AI's core loop (explain question -> generate adaptive quiz -> evaluate answer -> update mastery) is deterministic and screen-driven, so structured Gemini interactions keep latency low and costs well under the $5/month cap.

### 2. Tech Stack: TypeScript + React (Vite) + Express (`server.ts`)
- **Choice**: Node.js 22 + TypeScript + React 19 + Tailwind CSS + Express.
- **Trade-off**: Matches the existing workspace template, shares TypeScript schemas between frontend and backend, compiles to a single lightweight Cloud Run container, and avoids managing separate frontend/backend deployments unless static CDN hosting is later needed.

### 3. Default Gemini Model: `gemini-4-hydrogen`
- **Choice**: Use `gemini-4-hydrogen` as the primary model for text, image, and structured JSON quiz generation.
- **Trade-off**: Fast, Flash-class cost profile suitable for a $5/month budget cap and mobile-network latency, while still supporting multimodal image input (textbook photos/handwriting) and JSON schema outputs. Audio transcription (`gemini-3.5-transcribe`) and TTS (`gemini-3.8-flash-lite-tts`) are scoped as lightweight optional enhancements.

### 4. Storage & Database: Firestore + Cloud Storage (No Cloud SQL)
- **Choice**: Cloud Firestore (free tier) for user profiles, sessions, quizzes, and topic mastery; Cloud Storage (`asia-south1`) with a 30-day lifecycle policy for uploaded problem images.
- **Trade-off**: Cloud SQL has per-hour minimum costs that violate the $5/month cap. Firestore scales to zero, fits document-oriented session/quiz histories, and pairs directly with Firebase Auth.

### 5. Region: `asia-south1` (Mumbai)
- **Choice**: Deploy Cloud Run, Artifact Registry, Cloud Storage, Secret Manager, and Firestore in `asia-south1`.
- **Trade-off**: Lowest network latency for students in India. Gemini API calls go via the `@google/genai` SDK endpoint (global Google AI endpoint) from Cloud Run in `asia-south1`.

## Phase 2 Decisions (`geminisprint26del-4675` in `asia-south1`)

### 6. Dedicated Runtime & Build Service Accounts (Least Privilege)
- **Choice**: Split `bhashabridge-run-sa` (Cloud Run runtime) and `bhashabridge-build-sa` (Cloud Build CI/CD) instead of using the default Compute Engine SA or `roles/owner`.
- **Trade-off**: Slightly more IAM setup in `infra/setup.sh`, but strictly scopes `secretmanager.secretAccessor` to `gemini-api-key`, `storage.objectUser` to the single uploads bucket, and `artifactregistry.writer` to the single `bhashabridge` repo.

### 7. Billing Budget Scoped to Project with 4 Alert Rules
- **Choice**: `gcloud billing budgets create` with `--budget-amount=5USD`, `--filter-projects=projects/geminisprint26del-4675`, and thresholds at 50%, 90%, 100% (`current-spend`) + 100% (`forecasted-spend`).
- **Trade-off**: Billing budgets send alert notifications rather than hard-disabling billing automatically (which avoids accidental downtime during a live demo while still warning early at $2.50 and $4.50).

## Phase 3 Decisions (Local Build & Security)

### 8. Erasable TypeScript Syntax on Server (`node server.ts`)
- **Choice**: Avoid TypeScript `enum` and parameter properties in `server.ts` and `src/server/*` so Node.js 22 executes `node server.ts` natively in production (`Dockerfile`) without an extra server transpile step.
- **Trade-off**: Faster, smaller Docker image with zero `tsc` server build artifacts, while still keeping full type checking via `npm run lint` (`tsc --noEmit`).

### 9. In-Memory Image Analysis + Client-Side Compression
- **Choice**: Compress uploaded textbook/handwritten photos client-side to `<= 1280px` JPEG (~100–300 KB) and pass to Gemini in-memory with `store: false`, rather than writing raw student photos to Firestore or forcing GCS uploads in Guest Mode.
- **Trade-off**: Cuts mobile 3G/4G upload bandwidth by >80%, respects Firestore's 1 MB document cap, and minimizes minor PII exposure while keeping the GCS bucket provisioned for optional future media archival.

## Phase 6 Decisions (Operations, CI/CD & Teardown)

### 10. `CLOUD_LOGGING_ONLY` + Custom Build SA in `cloudbuild.yaml`
- **Choice**: Configure `cloudbuild.yaml` to run as `bhashabridge-build-sa` with `options.logging: CLOUD_LOGGING_ONLY` and run `npm run lint`, `npm test`, and `npm run build` before container push.
- **Trade-off**: Eliminates default Cloud Build staging bucket permissions drift and blocks broken code from reaching Cloud Run.

### 11. Human-Confirmed Teardown Preserving Firestore by Default
- **Choice**: `infra/teardown.sh` requires interactive `'yes'` confirmation (or explicit `FORCE_TEARDOWN=yes`) and preserves the Firestore database unless deleted intentionally in Console.
- **Trade-off**: Prevents accidental irreversible deletion of student learning history while cleanly removing all compute, registry, bucket, secret, and IAM resources.

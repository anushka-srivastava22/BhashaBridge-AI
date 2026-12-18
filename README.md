# BhashaBridge AI — Your Language. Your Pace. Your Future.

A multilingual (Hindi & English), multimodal AI learning companion designed for students across India. Students ask questions via text, voice, or photos of textbook/handwritten problems, receive step-by-step explanations with relatable Indian examples and visual diagrams, complete adaptive quizzes, and track concept mastery over time.

## Current Phase
- **Phase 6: Operate** — All 6 phases complete. Added Cloud Build CI/CD (`cloudbuild.yaml`), Cloud Monitoring 5xx & P95 latency alert policies (`infra/alerts/`, `infra/monitoring.sh`), and teardown script (`infra/teardown.sh`).

## Architecture Summary
- **Build Type**: Full-stack Web App with Gemini API features (React 19 + Vite frontend, Node.js 22/Express TypeScript backend).
- **AI**: `@google/genai` (`ai.interactions.create`) with `gemini-4-hydrogen` for multimodal explanations and adaptive quiz generation, plus `gemini-3.5-transcribe` and `gemini-3.8-flash-lite-tts` (`v1beta` `audioAi`) for voice accessibility.
- **Data & Auth**: Firebase Auth (Google Sign-In), Cloud Firestore (student profiles, learning sessions, quiz attempts, mastery progress), Guest Mode (`localStorage`), Secret Manager (`gemini-api-key`).
- **Region & Hosting**: `asia-south1` (Mumbai) on Google Cloud Run (scales to zero, min instances = 0) under a strict $5/month budget cap.

## Setup, Run, Deploy & Operate
1. **Bootstrap GCP Infrastructure (Phase 2)**:
   ```bash
   chmod +x infra/setup.sh
   export GEMINI_API_KEY="your-gemini-api-key"
   ./infra/setup.sh
   ```
2. **Run Locally (Phase 3)**:
   ```bash
   npm install
   export GEMINI_API_KEY="your-gemini-api-key"
   npm run dev
   ```
   Open `http://localhost:3000`.
3. **Run Tests & Evals (Phase 4)**:
   ```bash
   npm test
   npm run eval
   ```
4. **Deploy to Cloud Run (`asia-south1`) (Phase 5)**:
   ```bash
   chmod +x infra/deploy.sh
   ./infra/deploy.sh
   ```
   - **AI Studio Preview URLs**:
     - Development: `https://ais-dev-ydbb2ihbcerxzibwlh5tph-1016321116689.asia-northeast1.run.app`
     - Shared: `https://ais-pre-ydbb2ihbcerxzibwlh5tph-1016321116689.asia-northeast1.run.app`
   - **Firebase Auth Note**: After Cloud Run prints your `*.run.app` URL, add its hostname to Firebase Console → Authentication → Settings → Authorized domains so Google Sign-In works on your Cloud Run domain.
5. **Operate, Monitor & CI/CD (Phase 6)**:
   - **Provision Cloud Monitoring Alerts (5xx > 5%, P95 Latency > 6s)**:
     ```bash
     chmod +x infra/monitoring.sh
     ALERT_EMAIL="you@example.com" ./infra/monitoring.sh
     ```
   - **Trigger CI/CD Build + Test + Deploy (`cloudbuild.yaml`)**:
     ```bash
     gcloud builds submit --config=cloudbuild.yaml --region=asia-south1 --project=geminisprint26del-4675
     ```
   - **Teardown Project Resources**:
     ```bash
     chmod +x infra/teardown.sh
     ./infra/teardown.sh
     ```

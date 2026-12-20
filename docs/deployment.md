# AIU-PMS Deployment Guide

## Free deployment on Render and Firebase Spark

The [Render Blueprint](../render.yaml) serves the React frontend and Express API on one HTTPS URL. It uses the app's `cloud` mode so data lives in Firestore and survives Render restarts. Keep Render on the Free instance type and Firebase on Spark. The Firestore free quota includes 1 GiB of data, 50,000 reads per day, and 20,000 writes per day. [Render Free limits](https://render.com/docs/free) · [Firestore quotas](https://firebase.google.com/docs/firestore/quotas)

1. Create a Firebase project on Spark. Create the default Cloud Firestore database in Production mode and enable **Email/Password** in Firebase Authentication. Generate a Firebase Admin service account key in **Project settings → Service accounts** and store the JSON file outside the repository. [Firebase Admin setup](https://firebase.google.com/docs/admin/setup)
2. Deploy the repo's Firestore rules and indexes from the repository root. Replace `YOUR_PROJECT_ID` with the Firebase project ID. Wait for the composite indexes to finish building before testing the app.

   ```bash
   npx firebase-tools login
   npx firebase-tools deploy --only firestore:rules,firestore:indexes --project YOUR_PROJECT_ID
   ```

3. Push the branch containing `render.yaml` to GitHub. In Render, choose **New → Blueprint**, connect the repository, and select that branch. When prompted, supply `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, and `FIREBASE_PRIVATE_KEY` from the Firebase service account JSON fields `project_id`, `client_email`, and `private_key`. For the private key, paste the value without the enclosing JSON quotes. Either actual line breaks or the JSON `\n` sequences work. Render generates the app's session and sync secrets. [Render Blueprint setup](https://render.com/docs/infrastructure-as-code)
4. Provision the first administrator from your own machine with Node 22, since the Render Free service has no Shell access. These PowerShell commands use the service account file to write the account to the same Firestore project that Render uses.

   ```powershell
   npm ci
   $env:DEPLOYMENT_MODE = 'cloud'
   $env:FIREBASE_PROJECT_ID = 'YOUR_PROJECT_ID'
   $env:GOOGLE_APPLICATION_CREDENTIALS = 'C:\path\to\firebase-service-account.json'
   $env:INITIAL_ADMIN_PASSWORD = [System.Net.NetworkCredential]::new('', (Read-Host 'Initial admin password' -AsSecureString)).Password
   try { npm run provision:admin } finally { Remove-Item Env:INITIAL_ADMIN_PASSWORD }
   ```

5. Check that `/api/health` on the Render HTTPS URL reports the `firestore` adapter and `ok`, then sign in with the admin account. For a custom domain, set `ALLOWED_ORIGINS` to the HTTPS URL users will open.

Render Free spins down after 15 minutes of inactivity, and the next request can take about a minute. This setup starts with a fresh Firestore database. Existing SQLite records need a separate migration. [Render Free limits](https://render.com/docs/free)

## 1. Local Campus Deployment (Tezpur University Dedicated Server)
1. Copy `.env.example` to `.env` and set `DEPLOYMENT_MODE=local`, a strong 64-char `SESSION_SECRET`, and `SQLITE_DB_PATH=./data/aiu-pms.db`.
2. Install dependencies: `npm install`
3. Initialize database and provision initial admin:
   ```bash
   npm run migrate
   npm run provision:admin
   # Optional development fictional seed data:
   npm run seed
   ```
4. Build and run:
   ```bash
   npm run build
   node backend/dist/server.js
   ```
   Serve `frontend/dist` behind Nginx/Caddy over campus HTTPS (or use Vite preview/Nginx reverse proxy routing `/api/*` to port `4000`).
5. Automated SQLite backup:
   ```bash
   npm run backup:db
   ```

## 2. Cloud Deployment (Firebase Hosting + Google Cloud Run)
> Note: Creating Firebase Blaze / Cloud Run resources requires a Google Cloud billing account. Do not deploy without administrative approval.

1. Create a Firebase project, enable **Email/Password** in Firebase Authentication, and enable **Cloud Firestore**.
2. Deploy Firestore security rules and composite indexes:
   ```bash
   firebase deploy --only firestore:rules,firestore:indexes
   ```
3. Build and deploy backend to Cloud Run (`asia-south1` recommended for Tezpur):
   - Use `backend/Dockerfile`.
   - Configure `DEPLOYMENT_MODE=cloud`, `FIREBASE_PROJECT_ID`, and Secret Manager credentials (`SESSION_SECRET`, `SYNC_SHARED_SECRET`, `ALLOWED_ORIGINS`).
4. Build frontend (`VITE_API_BASE_URL=/api`, `VITE_DEPLOYMENT_MODE=cloud`, `VITE_FIREBASE_*`) and deploy to Firebase Hosting:
   ```bash
   npm run build
   firebase deploy --only hosting
   ```

## 3. Hybrid Campus + Cloud Synchronization
1. On the campus server, set `DEPLOYMENT_MODE=hybrid`, `ALLOCATION_AUTHORITY=LOCAL_CAMPUS`, and either `CLOUD_SERVER_URL=https://<cloud-run-url>` (with matching `SYNC_SHARED_SECRET`) or Firebase Admin SDK credentials.
2. When internet drops, the campus desk continues uninterrupted on SQLite and IndexedDB (`PENDING_OFFLINE` queue).
3. When connectivity returns, background sync (every `SYNC_INTERVAL_SECONDS`) or the Admin **Synchronize Now** button flushes the outbox idempotently and flags any version conflicts for Admin review.

## 4. Vercel Deployment (Public Frontend URL + Persistent Backend)
> Important: Vercel Serverless Functions have an ephemeral read-only filesystem, so local SQLite (`./data/aiu-pms.db`) cannot persist data on Vercel itself. Host the frontend on Vercel and run the backend on a persistent Node/Docker host (Google Cloud Run, Render, Railway, or a campus HTTPS reverse proxy) or in `DEPLOYMENT_MODE=cloud` with Firebase Cloud Firestore.

1. **Deploy the Backend** (Cloud Run using `backend/Dockerfile`, or Railway/Render/Campus HTTPS):
   - Set `ALLOWED_ORIGINS=https://your-app.vercel.app`
   - Set `COOKIE_SECURE=true` (for HTTPS cross-origin cookies) and a strong `SESSION_SECRET`.
   - If using `DEPLOYMENT_MODE=cloud`, configure Firebase Admin credentials (`FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`) and deploy `firestore.rules` + `firestore.indexes.json`.
   - If using `DEPLOYMENT_MODE=local`, run `npm run migrate && npm run provision:admin` on the persistent backend host.
2. **Deploy the Frontend on Vercel**:
   - The root [vercel.json](../vercel.json) is preconfigured (`npm run build:shared && npm run build --workspace=frontend` → `frontend/dist` with SPA fallback rewrites).
   - Import the repository in Vercel and set Environment Variables:
     - `VITE_API_BASE_URL=https://your-backend-domain.com/api`
     - `VITE_DEPLOYMENT_MODE=cloud` (or `local` if pointing to your persistent backend)
     - Optional Firebase Web config (`VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`) if using Firebase Auth.
   - Deploy and access the public `https://*.vercel.app` URL.


# AIU-PMS Deployment Guide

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


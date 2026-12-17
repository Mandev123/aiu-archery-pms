# AIU-PMS System & Security Architecture

## 1. Layered Request Flow
`Browser (React + Dexie/PWA)` → `Firebase Auth / Local Session Token` → `Express REST API (/api/*)` → `Authentication + RBAC + University Scope + Zod Validation` → `Transactional Service Layer` → `IDataStore / IRepositories` → `SQLite (Local/Hybrid) | Firebase Cloud Firestore (Cloud)`

## 2. Database Abstraction & Operational Modes
- **`DEPLOYMENT_MODE=local`**: Runs against local `better-sqlite3` with WAL mode and foreign key enforcement. Ideal for dedicated university campus computers.
- **`DEPLOYMENT_MODE=cloud`**: Runs against Firebase Cloud Firestore via `firebase-admin` on Google Cloud Run. Direct client-side Firestore reads/writes are completely denied in `firestore.rules`.
- **`DEPLOYMENT_MODE=hybrid`**: Campus server uses local SQLite with a transactional outbox (`sync_queue`). Changes commit atomically with an outbox record and an append-only `audit_logs` record, then synchronize to Cloud Firestore or a remote Cloud Run `/api/sync/ingest` endpoint.

## 3. Operational Authority & Conflict Resolution
- `app_settings.allocationAuthority` (`LOCAL_CAMPUS` | `CLOUD`) designates one authoritative allocation server at a time for shared hostel beds and limited inventory.
- When `LOCAL_CAMPUS` is authoritative and a cloud node cannot reach it, allocations are saved as `PENDING_CONFIRMATION` rather than confirmed.
- Cloud ingestion tracks `operationId` in `processed_operations` for idempotency and checks `baseVersion` against current cloud `version` to detect conflicts instead of overwriting blindly. Conflicts are surfaced in `sync_conflicts` for Admin resolution.

## 4. Offline Authentication & Revocation Limitations
- Online logins verify Firebase ID tokens (`verifyIdToken(token, true)` to check revocation) or local scrypt password hashes and always read `role` and `universityId` from the backend database.
- Previously authenticated users can hold a short-lived HMAC-SHA256 signed offline token (`/api/auth/offline-token`, default 240 min TTL) for brief internet outages on campus LAN.
- **Limitation**: During complete server-to-Firebase network isolation, Firebase central revocation cannot be queried in real time until connectivity resumes; keep `OFFLINE_SESSION_TTL_MINUTES` conservative and deactivate accounts on the campus server directly if needed.

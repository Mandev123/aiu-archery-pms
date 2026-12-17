# AIU-PMS — All India Inter-University Archery Championship Participant Management System

**Hosted by Tezpur University**

AIU-PMS is an internal administrative full-stack web application for managing participating universities, university supervisors, athletes and team officials, hostel/room/bed accommodation, check-in/check-out timestamps (stored in UTC, displayed in IST `Asia/Kolkata`), material inventory & distribution, correction requests, audit logs, and dual-database (SQLite + Firebase Cloud Firestore) synchronization.

## Tech Stack
- **Frontend**: React 18, TypeScript (strict), Vite, Tailwind CSS, TanStack Query & Table, React Router, Recharts, Lucide Icons, Sonner, Dexie.js (IndexedDB), `vite-plugin-pwa`.
- **Backend**: Node.js, Express, TypeScript (strict), `better-sqlite3` (WAL + FK), `firebase-admin` (Auth + Firestore), Zod, Helmet, Rate Limit, CORS, Pino, ExcelJS, jsPDF, Swagger UI (`/api/docs`).
- **Testing**: Vitest, Supertest, Playwright.

## Quick Start (Local Mode)
```bash
# 1. Install dependencies
npm install

# 2. Configure environment
cp .env.example .env

# 3. Run SQLite migrations & populate fictional development seed data
npm run migrate
npm run seed

# 4. Provision an initial admin account (interactive or via INITIAL_ADMIN_* env vars)
npm run provision:admin

# 5. Start backend (port 4000) & frontend (port 5173)
npm run dev
```

### Seeded Development Accounts (Non-Production)
- **Admin**: `admin.dev@aiu-pms.local` / `DevAdmin@2026!`
- **Supervisor (Tezpur Seed)**: `supervisor.tezu@aiu-pms.local` / `DevSupervisor@2026!`
- **Supervisor (HVU Seed)**: `supervisor.hvu@aiu-pms.local` / `DevSupervisor@2026!`

## Verification Commands
```bash
npm run typecheck   # Type-checks shared, backend, and frontend
npm test            # Runs Vitest unit & Supertest integration tests
npm run build       # Builds shared, backend, and frontend + PWA bundle
npm run test:e2e    # Runs Playwright E2E tests (requires Chromium browser)
```

## Documentation
- [Architecture & Security](docs/architecture.md)
- [Database Schema & Migrations](docs/database.md)
- [Deployment Guide (Local, Cloud Run, Firebase, Hybrid)](docs/deployment.md)
- [User Guide](docs/user-guide.md)
- Interactive OpenAPI/Swagger UI at `http://localhost:4000/api/docs` when backend is running.

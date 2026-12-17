# AIU-PMS Database Schema & Synchronization Reference

## Normalized Entities (17 Tables / Collections)
1. `universities`: UUID PK, unique `code` & `normalized_name`, manager contacts, expected count, active flag.
2. `users`: UUID PK, `firebase_uid`, unique `email`, `role` (`ADMIN`|`SUPERVISOR`), `university_id` FK, scrypt `password_hash` (local/offline fallback only), `is_active`.
3. `participants`: UUID PK, collision-safe `participant_code` (`AIU-TU-XXXXXX`), `university_id` FK, string phone numbers, `participant_type`, `is_locked`, `verification_status`, `sync_status`, `version`, soft-delete `deleted_at`.
4. `sports_categories` & `participant_categories`: Normalized many-to-many join (`INDIAN`, `RECURVE`, `COMPOUND`).
5. `hostels`, `rooms`, `beds`: Dynamic hostel master, room capacities, generated bed records (`AVAILABLE`, `OCCUPIED`, `RESERVED`, `UNAVAILABLE`).
6. `accommodation_allocations`: Unique partial indexes prevent duplicate active allocations per `participant_id` or `bed_id`.
7. `stay_records`: Separate UTC event timestamps (`check_in_at`, `check_out_at`) and server recording timestamps (`check_in_recorded_at`, `check_out_recorded_at`), plus admin exception reason.
8. `materials` & `material_transactions`: Immutable ledger (`STOCK_ADDITION`, `ISSUE`, `RETURN`, `DAMAGE`, `MISSING`, `ADJUSTMENT`).
9. `correction_requests`: Supervisor requests for locked participant fields with Admin approval/rejection workflow.
10. `audit_logs`: Append-only (enforced by SQLite `BEFORE UPDATE`/`BEFORE DELETE` triggers).
11. `sync_queue` & `sync_conflicts`: Transactional outbox and version-conflict tracking.
12. `app_settings`: Runtime policy and operational authority configuration.

## Migrations & Seeds
- `npm run migrate` — creates tables, indexes, triggers, and default reference categories/materials.
- `npm run seed` — populates clearly labeled fictional development seed data.
- `npm run provision:admin` — interactive/env-based initial Admin provisioning (never hardcoded).

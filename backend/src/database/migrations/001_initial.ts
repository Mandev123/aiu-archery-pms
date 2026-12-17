export interface Migration {
  id: string;
  name: string;
  sql: string;
}

export const initialSchemaMigration: Migration = {
  id: '001',
  name: '001_initial_schema',
  sql: `
    CREATE TABLE IF NOT EXISTS universities (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      normalized_name TEXT NOT NULL UNIQUE,
      short_name TEXT NOT NULL,
      state TEXT NOT NULL,
      city TEXT NOT NULL,
      official_email TEXT NOT NULL,
      contact_number TEXT NOT NULL,
      team_manager_name TEXT NOT NULL,
      team_manager_contact TEXT NOT NULL,
      expected_participants INTEGER NOT NULL DEFAULT 0,
      registration_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (registration_status IN ('PENDING', 'CONFIRMED', 'COMPLETED')),
      is_active INTEGER NOT NULL DEFAULT 1,
      remarks TEXT,
      version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_universities_state ON universities(state);
    CREATE INDEX IF NOT EXISTS idx_universities_active ON universities(is_active, deleted_at);

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      firebase_uid TEXT UNIQUE,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      contact_number TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('ADMIN', 'SUPERVISOR')),
      university_id TEXT REFERENCES universities(id) ON DELETE RESTRICT,
      password_hash TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      last_login_at TEXT,
      version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
    CREATE INDEX IF NOT EXISTS idx_users_university ON users(university_id);
    CREATE INDEX IF NOT EXISTS idx_users_active ON users(is_active, deleted_at);

    CREATE TABLE IF NOT EXISTS participants (
      id TEXT PRIMARY KEY,
      participant_code TEXT NOT NULL UNIQUE,
      university_id TEXT NOT NULL REFERENCES universities(id) ON DELETE RESTRICT,
      full_name TEXT NOT NULL,
      gender TEXT NOT NULL CHECK (gender IN ('MALE', 'FEMALE', 'OTHER')),
      contact_number TEXT NOT NULL,
      emergency_contact_number TEXT NOT NULL,
      email TEXT,
      participant_type TEXT NOT NULL CHECK (participant_type IN ('ATHLETE', 'COACH', 'TEAM_MANAGER', 'SUPPORTING_STAFF')),
      remarks TEXT,
      registered_by TEXT NOT NULL REFERENCES users(id),
      registered_by_role TEXT NOT NULL CHECK (registered_by_role IN ('ADMIN', 'SUPERVISOR')),
      last_modified_by TEXT NOT NULL REFERENCES users(id),
      verification_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (verification_status IN ('PENDING', 'VERIFIED', 'REJECTED')),
      is_locked INTEGER NOT NULL DEFAULT 1,
      sync_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (sync_status IN ('PENDING', 'SYNCING', 'SYNCED', 'FAILED', 'CONFLICT')),
      version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_participants_university ON participants(university_id, deleted_at);
    CREATE INDEX IF NOT EXISTS idx_participants_type ON participants(participant_type, deleted_at);
    CREATE INDEX IF NOT EXISTS idx_participants_gender ON participants(gender, deleted_at);
    CREATE INDEX IF NOT EXISTS idx_participants_verification ON participants(verification_status, deleted_at);
    CREATE INDEX IF NOT EXISTS idx_participants_name ON participants(full_name);
    CREATE INDEX IF NOT EXISTS idx_participants_contact ON participants(contact_number);

    CREATE TABLE IF NOT EXISTS sports_categories (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE CHECK (code IN ('INDIAN', 'RECURVE', 'COMPOUND')),
      name TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS participant_categories (
      id TEXT PRIMARY KEY,
      participant_id TEXT NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
      category_id TEXT NOT NULL REFERENCES sports_categories(id) ON DELETE RESTRICT,
      created_at TEXT NOT NULL,
      UNIQUE (participant_id, category_id)
    );
    CREATE INDEX IF NOT EXISTS idx_pc_participant ON participant_categories(participant_id);
    CREATE INDEX IF NOT EXISTS idx_pc_category ON participant_categories(category_id);

    CREATE TABLE IF NOT EXISTS hostels (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      hostel_type TEXT NOT NULL CHECK (hostel_type IN ('MALE', 'FEMALE', 'COED', 'OFFICIALS', 'INTERNATIONAL', 'OTHER')),
      total_rooms INTEGER NOT NULL DEFAULT 0,
      total_capacity INTEGER NOT NULL DEFAULT 0,
      supervisor_name TEXT NOT NULL,
      supervisor_contact TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      remarks TEXT,
      version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );

    CREATE TABLE IF NOT EXISTS rooms (
      id TEXT PRIMARY KEY,
      hostel_id TEXT NOT NULL REFERENCES hostels(id) ON DELETE RESTRICT,
      room_number TEXT NOT NULL,
      floor TEXT,
      max_capacity INTEGER NOT NULL CHECK (max_capacity >= 1),
      occupied_capacity INTEGER NOT NULL DEFAULT 0 CHECK (occupied_capacity >= 0),
      availability_status TEXT NOT NULL DEFAULT 'AVAILABLE' CHECK (availability_status IN ('AVAILABLE', 'FULL', 'MAINTENANCE', 'RESERVED')),
      remarks TEXT,
      version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT,
      UNIQUE (hostel_id, room_number)
    );
    CREATE INDEX IF NOT EXISTS idx_rooms_hostel ON rooms(hostel_id, deleted_at);

    CREATE TABLE IF NOT EXISTS beds (
      id TEXT PRIMARY KEY,
      room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      bed_number TEXT NOT NULL,
      occupancy_status TEXT NOT NULL DEFAULT 'AVAILABLE' CHECK (occupancy_status IN ('AVAILABLE', 'OCCUPIED', 'RESERVED', 'UNAVAILABLE')),
      version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (room_id, bed_number)
    );
    CREATE INDEX IF NOT EXISTS idx_beds_room ON beds(room_id, occupancy_status);

    CREATE TABLE IF NOT EXISTS accommodation_allocations (
      id TEXT PRIMARY KEY,
      participant_id TEXT NOT NULL REFERENCES participants(id) ON DELETE RESTRICT,
      hostel_id TEXT NOT NULL REFERENCES hostels(id) ON DELETE RESTRICT,
      room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE RESTRICT,
      bed_id TEXT REFERENCES beds(id) ON DELETE RESTRICT,
      allocation_status TEXT NOT NULL DEFAULT 'ALLOCATED' CHECK (allocation_status IN ('ALLOCATED', 'PENDING_CONFIRMATION', 'RELEASED', 'CANCELLED')),
      expected_arrival_date TEXT,
      expected_departure_date TEXT,
      remarks TEXT,
      allocated_by TEXT NOT NULL REFERENCES users(id),
      version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS uq_active_participant_allocation
      ON accommodation_allocations(participant_id)
      WHERE allocation_status IN ('ALLOCATED', 'PENDING_CONFIRMATION');
    CREATE UNIQUE INDEX IF NOT EXISTS uq_active_bed_allocation
      ON accommodation_allocations(bed_id)
      WHERE bed_id IS NOT NULL AND allocation_status IN ('ALLOCATED', 'PENDING_CONFIRMATION');
    CREATE INDEX IF NOT EXISTS idx_alloc_hostel_room ON accommodation_allocations(hostel_id, room_id, allocation_status);

    CREATE TABLE IF NOT EXISTS stay_records (
      id TEXT PRIMARY KEY,
      participant_id TEXT NOT NULL UNIQUE REFERENCES participants(id) ON DELETE RESTRICT,
      allocation_id TEXT REFERENCES accommodation_allocations(id) ON DELETE SET NULL,
      check_in_at TEXT,
      check_in_recorded_at TEXT,
      check_in_by TEXT REFERENCES users(id),
      check_in_remarks TEXT,
      check_out_at TEXT,
      check_out_recorded_at TEXT,
      check_out_by TEXT REFERENCES users(id),
      check_out_remarks TEXT,
      status TEXT NOT NULL DEFAULT 'NOT_CHECKED_IN' CHECK (status IN ('NOT_CHECKED_IN', 'CHECKED_IN', 'CHECKED_OUT')),
      exception_reason TEXT,
      exception_approved_by TEXT REFERENCES users(id),
      version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_stay_status ON stay_records(status);

    CREATE TABLE IF NOT EXISTS materials (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      total_stock INTEGER NOT NULL DEFAULT 0 CHECK (total_stock >= 0),
      available_stock INTEGER NOT NULL DEFAULT 0 CHECK (available_stock >= 0),
      issued_quantity INTEGER NOT NULL DEFAULT 0 CHECK (issued_quantity >= 0),
      returned_quantity INTEGER NOT NULL DEFAULT 0 CHECK (returned_quantity >= 0),
      damaged_quantity INTEGER NOT NULL DEFAULT 0 CHECK (damaged_quantity >= 0),
      missing_quantity INTEGER NOT NULL DEFAULT 0 CHECK (missing_quantity >= 0),
      is_active INTEGER NOT NULL DEFAULT 1,
      version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS material_transactions (
      id TEXT PRIMARY KEY,
      participant_id TEXT REFERENCES participants(id) ON DELETE RESTRICT,
      material_id TEXT NOT NULL REFERENCES materials(id) ON DELETE RESTRICT,
      transaction_type TEXT NOT NULL CHECK (transaction_type IN ('STOCK_ADDITION', 'ISSUE', 'RETURN', 'DAMAGE', 'MISSING', 'ADJUSTMENT')),
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      condition TEXT NOT NULL CHECK (condition IN ('NEW', 'GOOD', 'FAIR', 'DAMAGED', 'MISSING')),
      transaction_at TEXT NOT NULL,
      recorded_at TEXT NOT NULL,
      performed_by TEXT NOT NULL REFERENCES users(id),
      remarks TEXT,
      version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_mat_tx_participant ON material_transactions(participant_id, material_id);
    CREATE INDEX IF NOT EXISTS idx_mat_tx_material ON material_transactions(material_id, transaction_at);

    CREATE TABLE IF NOT EXISTS correction_requests (
      id TEXT PRIMARY KEY,
      participant_id TEXT NOT NULL REFERENCES participants(id) ON DELETE RESTRICT,
      university_id TEXT NOT NULL REFERENCES universities(id) ON DELETE RESTRICT,
      field_name TEXT NOT NULL,
      existing_value TEXT NOT NULL,
      requested_value TEXT NOT NULL,
      reason TEXT NOT NULL,
      requested_by TEXT NOT NULL REFERENCES users(id),
      requested_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
      reviewed_by TEXT REFERENCES users(id),
      reviewed_at TEXT,
      admin_remarks TEXT,
      version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_corr_status ON correction_requests(status, university_id);

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      user_role TEXT NOT NULL,
      university_id TEXT,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      previous_value TEXT,
      updated_value TEXT,
      reason TEXT,
      operation_id TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_logs(entity_type, entity_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_audit_user ON audit_logs(user_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);

    CREATE TRIGGER IF NOT EXISTS prevent_audit_log_update
      BEFORE UPDATE ON audit_logs
      BEGIN
        SELECT RAISE(ABORT, 'audit_logs is append-only');
      END;

    CREATE TRIGGER IF NOT EXISTS prevent_audit_log_delete
      BEFORE DELETE ON audit_logs
      BEGIN
        SELECT RAISE(ABORT, 'audit_logs is append-only');
      END;

    CREATE TABLE IF NOT EXISTS sync_queue (
      operation_id TEXT PRIMARY KEY,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      operation_type TEXT NOT NULL,
      record_version INTEGER NOT NULL,
      base_version INTEGER NOT NULL,
      payload TEXT NOT NULL,
      operator_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'SYNCING', 'SYNCED', 'FAILED', 'CONFLICT')),
      retry_count INTEGER NOT NULL DEFAULT 0,
      error_details TEXT,
      created_at TEXT NOT NULL,
      synced_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_sync_queue_status ON sync_queue(status, created_at);

    CREATE TABLE IF NOT EXISTS sync_conflicts (
      id TEXT PRIMARY KEY,
      operation_id TEXT NOT NULL REFERENCES sync_queue(operation_id),
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      local_version INTEGER NOT NULL,
      cloud_version INTEGER NOT NULL,
      local_payload TEXT NOT NULL,
      cloud_payload TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'RESOLVED_LOCAL', 'RESOLVED_CLOUD', 'RESOLVED_MERGED')),
      resolved_by TEXT REFERENCES users(id),
      resolved_at TEXT,
      resolution_notes TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sync_conflicts_status ON sync_conflicts(status, created_at);

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_by TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `,
};

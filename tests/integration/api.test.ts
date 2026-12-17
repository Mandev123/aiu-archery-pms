import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { v4 as uuidv4 } from 'uuid';
import { ROLES, UNIVERSITY_REGISTRATION_STATUSES, normalizeUniversityName } from '@aiu-pms/shared';
import { createApp } from '../../backend/src/app.js';
import { runMigrations } from '../../backend/src/database/migrations/runner.js';
import { openSqliteDatabase, setSqliteDb } from '../../backend/src/database/sqlite.js';
import { setPrimaryDataStoreForTests } from '../../backend/src/repositories/factory.js';
import { SqliteDataStore } from '../../backend/src/repositories/sqlite/sqliteDataStore.js';
import { hashPassword } from '../../backend/src/utils/crypto.js';
import { resolveSyncConflictTx, runSyncBatch } from '../../backend/src/sync/syncEngine.js';

describe('AIU-PMS Full Backend Integration Suite', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiu-pms-test-'));
  const dbPath = path.join(tmpDir, 'test.db');
  let db = openSqliteDatabase(dbPath);
  let store = new SqliteDataStore(db);
  const app = createApp();

  let adminToken = '';
  let sup1Token = '';
  let sup2Token = '';
  let univ1Id = '';
  let univ2Id = '';
  let hostelId = '';
  let room1Id = '';
  let bed1Id = '';
  let participant1Id = '';
  let participant2Id = '';
  let mattressId = '';

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    setSqliteDb(db);
    runMigrations(db);
    setPrimaryDataStoreForTests(store);

    const now = new Date().toISOString();
    const repos = store.getRepos();

    // Provision Admin
    await repos.users.create({
      id: uuidv4(),
      firebaseUid: null,
      fullName: 'Test Championship Admin',
      email: 'admin@test.edu',
      contactNumber: '+91-9000000001',
      role: ROLES.ADMIN,
      universityId: null,
      passwordHash: hashPassword('AdminPass@2026'),
      isActive: true,
      lastLoginAt: null,
      version: 1,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    });

    // Provision two universities
    const u1 = await repos.universities.create({
      id: uuidv4(),
      code: 'UNIV1',
      fullName: 'Test University One',
      normalizedName: normalizeUniversityName('Test University One'),
      shortName: 'Univ One',
      state: 'Assam',
      city: 'Tezpur',
      officialEmail: 'u1@test.edu',
      contactNumber: '+91-9000010001',
      teamManagerName: 'Manager One',
      teamManagerContact: '+91-9000010002',
      expectedParticipants: 10,
      registrationStatus: UNIVERSITY_REGISTRATION_STATUSES.CONFIRMED,
      isActive: true,
      remarks: null,
      version: 1,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    });
    univ1Id = u1.id;

    const u2 = await repos.universities.create({
      id: uuidv4(),
      code: 'UNIV2',
      fullName: 'Test University Two',
      normalizedName: normalizeUniversityName('Test University Two'),
      shortName: 'Univ Two',
      state: 'Assam',
      city: 'Guwahati',
      officialEmail: 'u2@test.edu',
      contactNumber: '+91-9000020001',
      teamManagerName: 'Manager Two',
      teamManagerContact: '+91-9000020002',
      expectedParticipants: 10,
      registrationStatus: UNIVERSITY_REGISTRATION_STATUSES.CONFIRMED,
      isActive: true,
      remarks: null,
      version: 1,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    });
    univ2Id = u2.id;

    // Provision two supervisors
    await repos.users.create({
      id: uuidv4(),
      firebaseUid: null,
      fullName: 'Supervisor One',
      email: 'sup1@test.edu',
      contactNumber: '+91-9000090001',
      role: ROLES.SUPERVISOR,
      universityId: univ1Id,
      passwordHash: hashPassword('SupPass@2026'),
      isActive: true,
      lastLoginAt: null,
      version: 1,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    });
    await repos.users.create({
      id: uuidv4(),
      firebaseUid: null,
      fullName: 'Supervisor Two',
      email: 'sup2@test.edu',
      contactNumber: '+91-9000090002',
      role: ROLES.SUPERVISOR,
      universityId: univ2Id,
      passwordHash: hashPassword('SupPass@2026'),
      isActive: true,
      lastLoginAt: null,
      version: 1,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    });
  });

  afterAll(() => {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('rejects unauthenticated requests and invalid login credentials', async () => {
    const unauth = await request(app).get('/api/participants');
    expect(unauth.status).toBe(401);

    const badLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@test.edu', password: 'wrong' });
    expect(badLogin.status).toBe(401);
  });

  it('authenticates Admin and Supervisors and enforces RBAC', async () => {
    const adminRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@test.edu', password: 'AdminPass@2026' });
    expect(adminRes.status).toBe(200);
    expect(adminRes.body.data.user.role).toBe('ADMIN');
    adminToken = adminRes.body.data.token;

    const sup1Res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'sup1@test.edu', password: 'SupPass@2026' });
    expect(sup1Res.status).toBe(200);
    expect(sup1Res.body.data.user.role).toBe('SUPERVISOR');
    expect(sup1Res.body.data.user.universityId).toBe(univ1Id);
    sup1Token = sup1Res.body.data.token;

    const sup2Res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'sup2@test.edu', password: 'SupPass@2026' });
    sup2Token = sup2Res.body.data.token;

    // Supervisor cannot access Admin-only endpoints
    const adminDashBySup = await request(app)
      .get('/api/dashboard/admin')
      .set('Authorization', `Bearer ${sup1Token}`);
    expect(adminDashBySup.status).toBe(403);

    const auditBySup = await request(app)
      .get('/api/audit-logs')
      .set('Authorization', `Bearer ${sup1Token}`);
    expect(auditBySup.status).toBe(403);

    const createUnivBySup = await request(app)
      .post('/api/universities')
      .set('Authorization', `Bearer ${sup1Token}`)
      .send({
        code: 'HACK',
        fullName: 'Hacker Univ',
        shortName: 'HACK',
        state: 'Assam',
        city: 'Tezpur',
        officialEmail: 'h@test.edu',
        contactNumber: '+91-9999999999',
        teamManagerName: 'H',
        teamManagerContact: '+91-9999999998',
      });
    expect(createUnivBySup.status).toBe(403);
  });

  it('registers participants, detects duplicates, and isolates supervisors across universities', async () => {
    // Supervisor 1 trying to register for Univ 2 is rejected
    const crossUnivReg = await request(app)
      .post('/api/participants')
      .set('Authorization', `Bearer ${sup1Token}`)
      .send({
        universityId: univ2Id,
        fullName: 'Cross Univ Archer',
        gender: 'MALE',
        contactNumber: '+91-9888800001',
        emergencyContactNumber: '+91-9888800002',
        participantType: 'ATHLETE',
        categories: ['RECURVE'],
      });
    expect(crossUnivReg.status).toBe(403);

    // Supervisor 1 registers participant for Univ 1
    const reg1 = await request(app)
      .post('/api/participants')
      .set('Authorization', `Bearer ${sup1Token}`)
      .send({
        fullName: 'Archer Alpha',
        gender: 'MALE',
        contactNumber: '+91-9888800001',
        emergencyContactNumber: '+91-9888800002',
        participantType: 'ATHLETE',
        categories: ['RECURVE', 'COMPOUND'],
      });
    expect(reg1.status).toBe(201);
    participant1Id = reg1.body.data.id;
    expect(reg1.body.data.universityId).toBe(univ1Id);
    expect(reg1.body.data.isLocked).toBe(true);

    // Duplicate participant detection
    const dupReg = await request(app)
      .post('/api/participants')
      .set('Authorization', `Bearer ${sup1Token}`)
      .send({
        fullName: 'Archer Alpha',
        gender: 'MALE',
        contactNumber: '+91-9888800001',
        emergencyContactNumber: '+91-9888800002',
        participantType: 'ATHLETE',
        categories: ['RECURVE'],
      });
    expect(dupReg.status).toBe(409);

    // Supervisor 2 cannot view or access Supervisor 1's participant
    const crossRead = await request(app)
      .get(`/api/participants/${participant1Id}`)
      .set('Authorization', `Bearer ${sup2Token}`);
    expect(crossRead.status).toBe(403);

    // Supervisor 1 cannot edit or delete submitted participant
    const supEdit = await request(app)
      .patch(`/api/participants/${participant1Id}`)
      .set('Authorization', `Bearer ${sup1Token}`)
      .send({ fullName: 'Modified Name' });
    expect(supEdit.status).toBe(403);

    const supDel = await request(app)
      .delete(`/api/participants/${participant1Id}`)
      .set('Authorization', `Bearer ${sup1Token}`);
    expect(supDel.status).toBe(403);

    // Admin CAN edit participant
    const adminEdit = await request(app)
      .patch(`/api/participants/${participant1Id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ remarks: 'Verified by admin' });
    expect(adminEdit.status).toBe(200);
    expect(adminEdit.body.data.remarks).toBe('Verified by admin');

    // Admin registers participant 2 for Univ 2
    const reg2 = await request(app)
      .post('/api/participants')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        universityId: univ2Id,
        fullName: 'Archer Beta',
        gender: 'FEMALE',
        contactNumber: '+91-9888800010',
        emergencyContactNumber: '+91-9888800011',
        participantType: 'ATHLETE',
        categories: ['INDIAN'],
      });
    expect(reg2.status).toBe(201);
    participant2Id = reg2.body.data.id;
  });

  it('manages dynamic hostels, rooms, beds, capacity validation, and concurrent allocation safety', async () => {
    const hRes = await request(app)
      .post('/api/hostels')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Test Hostel A',
        hostelType: 'COED',
        supervisorName: 'Warden X',
        supervisorContact: '+91-9777700001',
      });
    expect(hRes.status).toBe(201);
    hostelId = hRes.body.data.id;

    // Create a 1-bed room to test strict capacity & concurrent race prevention
    const rRes = await request(app)
      .post('/api/rooms')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        hostelId,
        roomNumber: '101',
        maxCapacity: 1,
        autoGenerateBeds: true,
      });
    expect(rRes.status).toBe(201);
    room1Id = rRes.body.data.id;

    const bedsRes = await request(app)
      .get(`/api/beds?roomId=${room1Id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(bedsRes.body.data.length).toBe(1);
    bed1Id = bedsRes.body.data[0].id;

    // Concurrent allocations to the single 1-capacity room/bed: exactly 1 succeeds, 1 fails with 409
    const [a1, a2] = await Promise.all([
      request(app)
        .post('/api/allocations')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ participantId: participant1Id, hostelId, roomId: room1Id, bedId: bed1Id }),
      request(app)
        .post('/api/allocations')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ participantId: participant2Id, hostelId, roomId: room1Id, bedId: bed1Id }),
    ]);

    const statuses = [a1.status, a2.status].sort();
    expect(statuses).toEqual([201, 409]);

    // Ensure participant1 has the room or reassign cleanly if participant2 won race
    if (a2.status === 201) {
      await request(app)
        .post(`/api/allocations/${participant2Id}/release`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ reason: 'Test cleanup' });
      await request(app)
        .post('/api/allocations')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ participantId: participant1Id, hostelId, roomId: room1Id, bedId: bed1Id });
    }

    // Supervisor cannot modify already allocated accommodation
    const supRealloc = await request(app)
      .post('/api/allocations')
      .set('Authorization', `Bearer ${sup1Token}`)
      .send({ participantId: participant1Id, hostelId, roomId: room1Id });
    expect(supRealloc.status).toBe(403);
  });

  it('enforces inventory stock validation, check-in, and checkout material rules', async () => {
    const matsRes = await request(app)
      .get('/api/materials')
      .set('Authorization', `Bearer ${adminToken}`);
    const mattress = matsRes.body.data.find((m: { name: string }) => m.name === 'Mattress');
    mattressId = mattress.id;

    // Add 5 mattresses
    const addStock = await request(app)
      .post('/api/material-transactions')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        materialId: mattressId,
        transactionType: 'STOCK_ADDITION',
        quantity: 5,
        condition: 'NEW',
      });
    expect(addStock.status).toBe(201);

    // Prevent issuing more than available stock
    const overIssue = await request(app)
      .post('/api/material-transactions')
      .set('Authorization', `Bearer ${sup1Token}`)
      .send({
        participantId: participant1Id,
        materialId: mattressId,
        transactionType: 'ISSUE',
        quantity: 10,
        condition: 'GOOD',
      });
    expect(overIssue.status).toBe(409);

    // Issue 1 mattress
    const issueOk = await request(app)
      .post('/api/material-transactions')
      .set('Authorization', `Bearer ${sup1Token}`)
      .send({
        participantId: participant1Id,
        materialId: mattressId,
        transactionType: 'ISSUE',
        quantity: 1,
        condition: 'GOOD',
      });
    expect(issueOk.status).toBe(201);

    // Prevent returning more than issued
    const overReturn = await request(app)
      .post('/api/material-transactions')
      .set('Authorization', `Bearer ${sup1Token}`)
      .send({
        participantId: participant1Id,
        materialId: mattressId,
        transactionType: 'RETURN',
        quantity: 2,
        condition: 'GOOD',
      });
    expect(overReturn.status).toBe(409);

    // Invalid checkout before check-in
    const invalidCheckout = await request(app)
      .post('/api/check-out')
      .set('Authorization', `Bearer ${sup1Token}`)
      .send({ participantId: participant1Id });
    expect(invalidCheckout.status).toBe(400);

    // Valid check-in
    const checkIn = await request(app)
      .post('/api/check-in')
      .set('Authorization', `Bearer ${sup1Token}`)
      .send({ participantId: participant1Id, remarks: 'Arrived on campus' });
    expect(checkIn.status).toBe(201);

    // Duplicate check-in prevented
    const dupCheckIn = await request(app)
      .post('/api/check-in')
      .set('Authorization', `Bearer ${sup1Token}`)
      .send({ participantId: participant1Id });
    expect(dupCheckIn.status).toBe(409);

    // Checkout blocked when mattress is not yet returned
    const blockedCheckout = await request(app)
      .post('/api/check-out')
      .set('Authorization', `Bearer ${sup1Token}`)
      .send({ participantId: participant1Id });
    expect(blockedCheckout.status).toBe(409);

    // Valid checkout with inline material return & automatic bed release
    const checkoutOk = await request(app)
      .post('/api/check-out')
      .set('Authorization', `Bearer ${sup1Token}`)
      .send({
        participantId: participant1Id,
        materialReturns: [{ materialId: mattressId, quantity: 1, condition: 'GOOD' }],
      });
    expect(checkoutOk.status).toBe(201);
    expect(checkoutOk.body.data.status).toBe('CHECKED_OUT');
  });

  it('handles correction request workflow and admin approval', async () => {
    const reqRes = await request(app)
      .post('/api/corrections')
      .set('Authorization', `Bearer ${sup1Token}`)
      .send({
        participantId: participant1Id,
        fieldName: 'fullName',
        requestedValue: 'Archer Alpha Corrected',
        reason: 'Spelling fix from team manager letter',
      });
    expect(reqRes.status).toBe(201);
    const corrId = reqRes.body.data.id;

    // Supervisor cannot approve correction
    const supReview = await request(app)
      .post(`/api/corrections/${corrId}/review`)
      .set('Authorization', `Bearer ${sup1Token}`)
      .send({ decision: 'APPROVED' });
    expect(supReview.status).toBe(403);

    // Admin approves correction & record updates + version increments
    const adminReview = await request(app)
      .post(`/api/corrections/${corrId}/review`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'APPROVED', adminRemarks: 'Verified ID card' });
    expect(adminReview.status).toBe(200);
    expect(adminReview.body.data.status).toBe('APPROVED');

    const updatedP = await request(app)
      .get(`/api/participants/${participant1Id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(updatedP.body.data.fullName).toBe('Archer Alpha Corrected');
  });

  it('supports bulk CSV import validation & supervisor university enforcement and reports', async () => {
    const csvUnauthorized = [
      'universityCode,fullName,gender,contactNumber,emergencyContactNumber,email,participantType,categories,remarks',
      'UNIV2,Unauthorized Row,MALE,+91-9123456789,+91-9123456788,,ATHLETE,INDIAN,Should fail',
    ].join('\n');

    const badPreview = await request(app)
      .post('/api/participants/import/preview')
      .set('Authorization', `Bearer ${sup1Token}`)
      .attach('file', Buffer.from(csvUnauthorized), 'import.csv');
    expect(badPreview.status).toBe(200);
    expect(badPreview.body.data.invalidCount).toBe(1);

    const csvValid = [
      'universityCode,fullName,gender,contactNumber,emergencyContactNumber,email,participantType,categories,remarks',
      'UNIV1,Imported Archer,FEMALE,+91-9123456700,+91-9123456701,,ATHLETE,INDIAN,Imported cleanly',
    ].join('\n');

    const goodPreview = await request(app)
      .post('/api/participants/import/preview')
      .set('Authorization', `Bearer ${sup1Token}`)
      .attach('file', Buffer.from(csvValid), 'import.csv');
    expect(goodPreview.status).toBe(200);
    expect(goodPreview.body.data.validCount).toBe(1);

    const commitRes = await request(app)
      .post('/api/participants/import/confirm')
      .set('Authorization', `Bearer ${sup1Token}`)
      .send({ rows: goodPreview.body.data.rows });
    expect(commitRes.status).toBe(201);
    expect(commitRes.body.data.importedCount).toBe(1);

    // Export CSV, XLSX, PDF
    for (const format of ['csv', 'xlsx', 'pdf']) {
      const rep = await request(app)
        .get(`/api/reports/download?reportType=complete_participants&format=${format}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(rep.status).toBe(200);
      expect(rep.body.length ?? rep.text.length).toBeGreaterThan(50);
    }
  });

  it('persists local SQLite data across database close/reopen and handles sync failure, conflict detection & resolution', async () => {
    // Reopen SQLite database to verify persistence
    db.close();
    db = openSqliteDatabase(dbPath);
    setSqliteDb(db);
    store = new SqliteDataStore(db);
    setPrimaryDataStoreForTests(store);

    const pAfterReopen = await request(app)
      .get(`/api/participants/${participant1Id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(pAfterReopen.status).toBe(200);
    expect(pAfterReopen.body.data.fullName).toBe('Archer Alpha Corrected');

    // Network interruption: running sync without cloud target marks outbox items FAILED cleanly without dropping data
    const syncRes = await runSyncBatch({ retryFailed: false });
    expect(syncRes.processed).toBeGreaterThan(0);
    expect(syncRes.failed).toBe(syncRes.processed);

    // Simulate sync conflict detection & admin resolution
    const repos = store.getRepos();
    const conflictOpId = uuidv4();
    await repos.sync.enqueue({
      operationId: conflictOpId,
      entityType: 'participants',
      entityId: participant1Id,
      operationType: 'UPDATE',
      recordVersion: 3,
      baseVersion: 1,
      payload: { fullName: 'Local Archer Name', contactNumber: '+91-9888800001' },
      operatorId: pAfterReopen.body.data.registeredBy,
    });
    const conflict = await repos.sync.createConflict({
      id: uuidv4(),
      operationId: conflictOpId,
      entityType: 'participants',
      entityId: participant1Id,
      localVersion: 3,
      cloudVersion: 2,
      localPayload: JSON.stringify({ fullName: 'Local Archer Name' }),
      cloudPayload: JSON.stringify({ fullName: 'Cloud Archer Name' }),
      status: 'OPEN',
      resolvedBy: null,
      resolvedAt: null,
      resolutionNotes: null,
      createdAt: new Date().toISOString(),
    });

    const resolved = await store.runTransaction((txRepos) =>
      resolveSyncConflictTx(
        txRepos,
        conflict.id,
        { resolution: 'RESOLVED_CLOUD', resolutionNotes: 'Cloud value authoritative' },
        {
          id: pAfterReopen.body.data.registeredBy,
          firebaseUid: null,
          email: 'admin@test.edu',
          fullName: 'Admin',
          contactNumber: '+91-9000000001',
          role: ROLES.ADMIN,
          universityId: null,
          isActive: true,
          authMode: 'local',
          sessionExpiresAt: new Date(Date.now() + 60000).toISOString(),
        }
      )
    );
    expect(resolved.status).toBe('RESOLVED_CLOUD');
    const updatedParticipant = await repos.participants.findById(participant1Id);
    expect(updatedParticipant?.fullName).toBe('Cloud Archer Name');
  });

  it('enforces CSRF protection on cookie auth, hides cross-university bed PII, and blocks deactivated accounts', async () => {
    // 1. Cookie-based authentication requires matching x-csrf-token header on mutating calls
    const agent = request.agent(app);
    const cookieLogin = await agent
      .post('/api/auth/login')
      .send({ email: 'admin@test.edu', password: 'AdminPass@2026' });
    expect(cookieLogin.status).toBe(200);
    const setCookies = (cookieLogin.headers['set-cookie'] ?? []) as unknown as string[];
    const csrfCookieLine = setCookies.find((c) => c.startsWith('aiu_pms_csrf='));
    expect(csrfCookieLine).toBeDefined();
    const csrfToken = csrfCookieLine!.split(';')[0]!.split('=')[1]!;

    const missingCsrf = await agent.post('/api/materials').send({ name: 'ShouldFail', initialStock: 1 });
    expect(missingCsrf.status).toBe(403);
    expect(missingCsrf.body.error.code).toBe('CSRF_TOKEN_INVALID');

    const withCsrf = await agent
      .post('/api/materials')
      .set('x-csrf-token', csrfToken)
      .send({ name: 'Extra Blanket', initialStock: 5 });
    expect(withCsrf.status).toBe(201);

    // 2. Cross-university supervisor dashboard probe rejected
    const crossDash = await request(app)
      .get(`/api/dashboard/supervisor?universityId=${univ2Id}`)
      .set('Authorization', `Bearer ${sup1Token}`);
    expect(crossDash.status).toBe(403);

    // 3. Allocate participant 2 (Univ 2) into room1 (now free) and verify Supervisor 1 cannot see their name in GET /api/beds
    const allocP2 = await request(app)
      .post('/api/allocations')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ participantId: participant2Id, hostelId, roomId: room1Id, bedId: bed1Id });
    expect(allocP2.status).toBe(201);

    const bedsAsSup1 = await request(app)
      .get(`/api/beds?roomId=${room1Id}`)
      .set('Authorization', `Bearer ${sup1Token}`);
    expect(bedsAsSup1.status).toBe(200);
    expect(bedsAsSup1.body.data[0].occupantName).toBeNull();
    expect(bedsAsSup1.body.data[0].occupantParticipantId).toBeNull();

    // 4. Deactivated supervisor account is immediately blocked even with existing valid token
    const supsRes = await request(app)
      .get('/api/supervisors')
      .set('Authorization', `Bearer ${adminToken}`);
    const sup2 = supsRes.body.data.find((u: { email: string }) => u.email === 'sup2@test.edu');
    await request(app)
      .patch(`/api/supervisors/${sup2.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: false });

    const deactivatedCall = await request(app)
      .get('/api/participants')
      .set('Authorization', `Bearer ${sup2Token}`);
    expect(deactivatedCall.status).toBe(401);

    // 5. Public account creation creates SUPERVISOR only (cannot escalate to ADMIN), with universityId initially null
    const regAccount = await request(app)
      .post('/api/auth/register')
      .send({
        fullName: 'Self Registered Supervisor',
        email: 'selfsup@test.edu',
        contactNumber: '+91-9123000001',
        password: 'SelfPass@2026',
        role: 'ADMIN', // Attempted escalation must be ignored
      });
    expect(regAccount.status).toBe(201);
    expect(regAccount.body.data.user.role).toBe('SUPERVISOR');
    expect(regAccount.body.data.user.universityId).toBeNull();

    // Unassigned supervisor cannot access participant data until admin assigns a university
    const unassignedRead = await request(app)
      .get('/api/participants')
      .set('Authorization', `Bearer ${regAccount.body.data.token}`);
    expect(unassignedRead.status).toBe(403);
  });
});

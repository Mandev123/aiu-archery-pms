import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { v4 as uuidv4 } from 'uuid';
import { ROLES } from '@aiu-pms/shared';
import { getFirebaseAuth, initFirebaseAdmin } from '../backend/src/config/firebase.js';
import { getPrimaryDataStore } from '../backend/src/repositories/factory.js';
import { hashPassword } from '../backend/src/utils/crypto.js';

async function main(): Promise<void> {
  initFirebaseAdmin();
  const store = getPrimaryDataStore();
  const repos = store.getRepos();

  const rl = readline.createInterface({ input, output });
  try {
    const email = (
      process.env.INITIAL_ADMIN_EMAIL ||
      (await rl.question('Admin Email (e.g. admin@tezu.ernet.in): '))
    )
      .trim()
      .toLowerCase();
    const fullName = (
      process.env.INITIAL_ADMIN_NAME ||
      (await rl.question('Admin Full Name: '))
    ).trim();
    const contactNumber = (
      process.env.INITIAL_ADMIN_CONTACT ||
      (await rl.question('Admin Contact Number (e.g. +91-9000000001): '))
    ).trim();
    const password =
      process.env.INITIAL_ADMIN_PASSWORD ||
      (await rl.question('Initial Password (min 8 chars): ')).trim();

    if (!email || !fullName || !contactNumber || password.length < 8) {
      throw new Error('All fields are required and password must be at least 8 characters');
    }

    let firebaseUid: string | null = null;
    const fbAuth = getFirebaseAuth();
    if (fbAuth) {
      try {
        const fbUser = await fbAuth.getUserByEmail(email).catch(() => null);
        if (fbUser) {
          firebaseUid = fbUser.uid;
          await fbAuth.updateUser(fbUser.uid, { displayName: fullName, password });
        } else {
          const createdFb = await fbAuth.createUser({
            email,
            displayName: fullName,
            password,
          });
          firebaseUid = createdFb.uid;
        }
        await fbAuth.setCustomUserClaims(firebaseUid, { role: ROLES.ADMIN, universityId: null });
        console.log(`Firebase Auth admin provisioned (uid: ${firebaseUid})`);
      } catch (err) {
        console.warn('Firebase Auth provisioning skipped/failed:', err);
      }
    }

    const existing = await repos.users.findByEmail(email);
    const now = new Date().toISOString();
    if (existing) {
      await repos.users.update(existing.id, {
        fullName,
        contactNumber,
        role: ROLES.ADMIN,
        universityId: null,
        firebaseUid: firebaseUid ?? existing.firebaseUid,
        passwordHash: hashPassword(password),
        isActive: true,
        updatedAt: now,
      });
      console.log(`Updated existing admin user: ${email}`);
    } else {
      await repos.users.create({
        id: uuidv4(),
        firebaseUid,
        fullName,
        email,
        contactNumber,
        role: ROLES.ADMIN,
        universityId: null,
        passwordHash: hashPassword(password),
        isActive: true,
        lastLoginAt: null,
        version: 1,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      });
      console.log(`Created new admin user: ${email}`);
    }
  } finally {
    rl.close();
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Admin provisioning failed:', err);
    process.exit(1);
  });

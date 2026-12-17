import { cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { config } from './env.js';
import { logger } from './logger.js';

let firebaseApp: App | null = null;
let firebaseAuth: Auth | null = null;
let firebaseDb: Firestore | null = null;

export function isFirebaseConfigured(): boolean {
  return Boolean(
    config.firebaseAuthEmulatorHost ||
      config.firestoreEmulatorHost ||
      config.googleApplicationCredentials ||
      (config.firebaseProjectId && config.firebaseClientEmail && config.firebasePrivateKey)
  );
}

export function initFirebaseAdmin(): {
  app: App | null;
  auth: Auth | null;
  firestore: Firestore | null;
} {
  if (firebaseApp) {
    return { app: firebaseApp, auth: firebaseAuth, firestore: firebaseDb };
  }

  if (!isFirebaseConfigured()) {
    logger.info('Firebase Admin credentials not configured; running without direct Firebase connection');
    return { app: null, auth: null, firestore: null };
  }

  try {
    const existing = getApps()[0];
    if (existing) {
      firebaseApp = existing;
    } else if (config.firebaseClientEmail && config.firebasePrivateKey && config.firebaseProjectId) {
      firebaseApp = initializeApp({
        credential: cert({
          projectId: config.firebaseProjectId,
          clientEmail: config.firebaseClientEmail,
          privateKey: config.firebasePrivateKey,
        }),
        projectId: config.firebaseProjectId,
      });
    } else {
      // Works with GOOGLE_APPLICATION_CREDENTIALS or Firebase Emulators
      firebaseApp = initializeApp({
        projectId: config.firebaseProjectId || 'demo-aiu-pms',
      });
    }

    firebaseAuth = getAuth(firebaseApp);
    firebaseDb = getFirestore(firebaseApp);
    firebaseDb.settings({ ignoreUndefinedProperties: true });

    logger.info(
      {
        projectId: config.firebaseProjectId || 'demo-aiu-pms',
        emulatorAuth: Boolean(config.firebaseAuthEmulatorHost),
        emulatorFirestore: Boolean(config.firestoreEmulatorHost),
      },
      'Firebase Admin SDK initialized'
    );
  } catch (err) {
    logger.error({ err }, 'Failed to initialize Firebase Admin SDK');
    firebaseApp = null;
    firebaseAuth = null;
    firebaseDb = null;
  }

  return { app: firebaseApp, auth: firebaseAuth, firestore: firebaseDb };
}

export function getFirebaseAuth(): Auth | null {
  if (!firebaseAuth) initFirebaseAdmin();
  return firebaseAuth;
}

export function getFirebaseFirestore(): Firestore | null {
  if (!firebaseDb) initFirebaseAdmin();
  return firebaseDb;
}

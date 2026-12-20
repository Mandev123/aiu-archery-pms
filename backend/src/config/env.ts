import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALLOCATION_AUTHORITIES, DEPLOYMENT_MODES, type AllocationAuthority, type DeploymentMode } from '@aiu-pms/shared';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config();

export interface AppConfig {
  nodeEnv: string;
  deploymentMode: DeploymentMode;
  allocationAuthority: AllocationAuthority;
  port: number;
  host: string;
  logLevel: string;
  timezone: string;
  allowedOrigins: string[];
  frontendDir?: string;
  localServerUrl: string;
  cloudServerUrl: string;
  sqliteDbPath: string;
  sessionSecret: string;
  sessionTtlMinutes: number;
  offlineSessionTtlMinutes: number;
  allowLocalAuth: boolean;
  cookieSecure: boolean;
  syncIntervalSeconds: number;
  syncBatchSize: number;
  syncSharedSecret: string;
  firebaseProjectId: string;
  firebaseClientEmail: string;
  firebasePrivateKey: string;
  googleApplicationCredentials: string;
  firebaseAuthEmulatorHost: string;
  firestoreEmulatorHost: string;
}

function parseDeploymentMode(val: string | undefined): DeploymentMode {
  if (val === DEPLOYMENT_MODES.CLOUD || val === DEPLOYMENT_MODES.HYBRID || val === DEPLOYMENT_MODES.LOCAL) {
    return val;
  }
  return DEPLOYMENT_MODES.LOCAL;
}

function parseAuthority(val: string | undefined): AllocationAuthority {
  if (val === ALLOCATION_AUTHORITIES.CLOUD || val === ALLOCATION_AUTHORITIES.LOCAL_CAMPUS) {
    return val;
  }
  return ALLOCATION_AUTHORITIES.LOCAL_CAMPUS;
}

export function loadConfig(): AppConfig {
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  const sessionSecret =
    process.env.SESSION_SECRET ??
    (nodeEnv === 'production'
      ? ''
      : 'dev-only-insecure-secret-change-in-production-64-chars-minimum!!');

  if (nodeEnv === 'production' && (!sessionSecret || sessionSecret.length < 32)) {
    throw new Error('SESSION_SECRET must be set to at least 32 characters in production');
  }

  const rawSqlitePath = process.env.SQLITE_DB_PATH ?? './data/aiu-pms.db';
  const sqliteDbPath =
    rawSqlitePath === ':memory:' || path.isAbsolute(rawSqlitePath)
      ? rawSqlitePath
      : path.resolve(__dirname, '../../..', rawSqlitePath);

  return {
    nodeEnv,
    deploymentMode: parseDeploymentMode(process.env.DEPLOYMENT_MODE),
    allocationAuthority: parseAuthority(process.env.ALLOCATION_AUTHORITY),
    port: Number(process.env.PORT ?? 4000),
    host: process.env.HOST ?? '0.0.0.0',
    logLevel: process.env.LOG_LEVEL ?? (nodeEnv === 'test' ? 'silent' : 'info'),
    timezone: process.env.APP_TIMEZONE ?? 'Asia/Kolkata',
    allowedOrigins: (process.env.ALLOWED_ORIGINS ?? process.env.RENDER_EXTERNAL_URL ?? 'http://localhost:5173,http://localhost:4173')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    frontendDir: process.env.FRONTEND_DIST_DIR ? path.resolve(process.env.FRONTEND_DIST_DIR) : undefined,
    localServerUrl: process.env.LOCAL_SERVER_URL ?? 'http://localhost:4000',
    cloudServerUrl: process.env.CLOUD_SERVER_URL ?? '',
    sqliteDbPath,
    sessionSecret,
    sessionTtlMinutes: Number(process.env.SESSION_TTL_MINUTES ?? 480),
    offlineSessionTtlMinutes: Number(process.env.OFFLINE_SESSION_TTL_MINUTES ?? 240),
    allowLocalAuth: process.env.ALLOW_LOCAL_AUTH !== 'false',
    cookieSecure: process.env.COOKIE_SECURE === 'true',
    syncIntervalSeconds: Number(process.env.SYNC_INTERVAL_SECONDS ?? 30),
    syncBatchSize: Number(process.env.SYNC_BATCH_SIZE ?? 50),
    syncSharedSecret: process.env.SYNC_SHARED_SECRET ?? 'dev-sync-shared-secret',
    firebaseProjectId: process.env.FIREBASE_PROJECT_ID ?? '',
    firebaseClientEmail: process.env.FIREBASE_CLIENT_EMAIL ?? '',
    firebasePrivateKey: (process.env.FIREBASE_PRIVATE_KEY ?? '').replace(/\\n/g, '\n'),
    googleApplicationCredentials: process.env.GOOGLE_APPLICATION_CREDENTIALS ?? '',
    firebaseAuthEmulatorHost: process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '',
    firestoreEmulatorHost: process.env.FIRESTORE_EMULATOR_HOST ?? '',
  };
}

export const config = loadConfig();

import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { ROLES, phoneStringSchema, type AuthUser } from '@aiu-pms/shared';
import { config } from '../config/env.js';
import { getFirebaseAuth } from '../config/firebase.js';
import { SESSION_COOKIE_NAME, authenticate } from '../middleware/auth.js';
import { CSRF_COOKIE_NAME, generateCsrfToken } from '../middleware/csrf.js';
import { validateBody } from '../middleware/validate.js';
import { getPrimaryDataStore } from '../repositories/factory.js';
import type { InternalUserRecord } from '../repositories/interfaces.js';
import { signSessionToken, hashPassword, verifyPassword } from '../utils/crypto.js';
import { BadRequestError, ConflictError, ForbiddenError, UnauthorizedError } from '../utils/errors.js';

const router = Router();

const loginSchema = z.object({
  email: z.string().trim().email().transform((v) => v.toLowerCase()),
  password: z.string().min(1),
  rememberMe: z.boolean().optional().default(false),
});

const firebaseExchangeSchema = z.object({
  idToken: z.string().min(10),
  rememberMe: z.boolean().optional().default(false),
});

const passwordResetSchema = z.object({
  email: z.string().trim().email().transform((v) => v.toLowerCase()),
});

const registerAccountSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(150).transform((v) => v.toLowerCase()),
  contactNumber: phoneStringSchema,
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
});

function setSessionCookie(res: import('express').Response, token: string, ttlMinutes: number): void {
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    maxAge: ttlMinutes * 60 * 1000,
    path: '/',
  });
  res.cookie(CSRF_COOKIE_NAME, generateCsrfToken(), {
    httpOnly: false,
    sameSite: 'lax',
    secure: config.cookieSecure,
    maxAge: ttlMinutes * 60 * 1000,
    path: '/',
  });
}

async function buildAuthUserResponse(
  dbUser: InternalUserRecord,
  authMode: AuthUser['authMode'],
  expSeconds: number
): Promise<AuthUser> {
  const repos = getPrimaryDataStore().getRepos();
  let universityName: string | null = dbUser.universityName ?? null;
  if (dbUser.universityId && !universityName) {
    const univ = await repos.universities.findById(dbUser.universityId);
    universityName = univ?.fullName ?? null;
  }
  return {
    id: dbUser.id,
    firebaseUid: dbUser.firebaseUid,
    email: dbUser.email,
    fullName: dbUser.fullName,
    contactNumber: dbUser.contactNumber,
    role: dbUser.role,
    universityId: dbUser.universityId,
    universityName,
    isActive: dbUser.isActive,
    authMode,
    sessionExpiresAt: new Date(expSeconds * 1000).toISOString(),
  };
}

// Create Supervisor Account (role is strictly forced to SUPERVISOR server-side; university assigned by Admin)
router.post('/register', validateBody(registerAccountSchema), async (req, res, next) => {
  try {
    if (!config.allowLocalAuth) {
      throw new ForbiddenError('Account registration is disabled on this server');
    }

    const body = req.body as z.infer<typeof registerAccountSchema>;
    const store = getPrimaryDataStore();

    const createdUser = await store.runTransaction(async (repos) => {
      const existing = await repos.users.findByEmail(body.email);
      if (existing) {
        throw new ConflictError('An account with this email already exists');
      }

      let firebaseUid: string | null = null;
      const fbAuth = getFirebaseAuth();
      if (fbAuth) {
        try {
          const fbUser = await fbAuth.createUser({
            email: body.email,
            displayName: body.fullName,
            password: body.password,
          });
          await fbAuth.setCustomUserClaims(fbUser.uid, {
            role: ROLES.SUPERVISOR,
            universityId: null,
          });
          firebaseUid = fbUser.uid;
        } catch (err) {
          throw new BadRequestError(
            `Failed to provision Firebase account: ${err instanceof Error ? err.message : 'error'}`
          );
        }
      }

      const now = new Date().toISOString();
      const user = await repos.users.create({
        id: uuidv4(),
        firebaseUid,
        fullName: body.fullName,
        email: body.email,
        contactNumber: body.contactNumber,
        role: ROLES.SUPERVISOR,
        universityId: null,
        passwordHash: hashPassword(body.password),
        isActive: true,
        lastLoginAt: now,
        version: 1,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      });

      const opId = uuidv4();
      await repos.auditLogs.append({
        userId: user.id,
        userRole: ROLES.SUPERVISOR,
        universityId: null,
        action: 'SUPERVISOR_SELF_REGISTERED',
        entityType: 'user',
        entityId: user.id,
        previousValue: null,
        updatedValue: { email: user.email },
        operationId: opId,
      });
      await repos.sync.enqueue({
        operationId: opId,
        entityType: 'users',
        entityId: user.id,
        operationType: 'CREATE',
        recordVersion: user.version,
        baseVersion: 0,
        payload: user as unknown as Record<string, unknown>,
        operatorId: user.id,
      });

      const loaded = await repos.users.findById(user.id);
      if (!loaded) throw new Error('Failed to load newly created account');
      return loaded;
    });

    const ttlMinutes = Math.min(240, config.sessionTtlMinutes);
    const nowSec = Math.floor(Date.now() / 1000);
    const expSec = nowSec + ttlMinutes * 60;
    const token = signSessionToken(
      {
        sub: createdUser.id,
        email: createdUser.email,
        role: createdUser.role,
        universityId: createdUser.universityId,
        authMode: 'local',
        iat: nowSec,
        exp: expSec,
        jti: uuidv4(),
      },
      config.sessionSecret
    );

    setSessionCookie(res, token, ttlMinutes);
    const user = await buildAuthUserResponse(createdUser, 'local', expSec);
    res.status(201).json({ success: true, data: { token, user } });
  } catch (err) {
    next(err);
  }
});

// Local / Offline credentials login (for local campus mode or offline fallback when ALLOW_LOCAL_AUTH=true)
router.post('/login', validateBody(loginSchema), async (req, res, next) => {
  try {
    if (!config.allowLocalAuth) {
      throw new ForbiddenError('Local password authentication is disabled; use Firebase sign-in');
    }

    const { email, password, rememberMe } = req.body as z.infer<typeof loginSchema>;
    const store = getPrimaryDataStore();
    const repos = store.getRepos();
    const dbUser = await repos.users.findByEmail(email);

    if (!dbUser || !dbUser.passwordHash || !verifyPassword(password, dbUser.passwordHash)) {
      throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
    }
    if (!dbUser.isActive || dbUser.deletedAt) {
      throw new ForbiddenError('Your account has been deactivated. Contact championship admin.');
    }

    const ttlMinutes = rememberMe ? config.sessionTtlMinutes : Math.min(240, config.sessionTtlMinutes);
    const nowSec = Math.floor(Date.now() / 1000);
    const expSec = nowSec + ttlMinutes * 60;
    const token = signSessionToken(
      {
        sub: dbUser.id,
        email: dbUser.email,
        role: dbUser.role,
        universityId: dbUser.universityId,
        authMode: 'local',
        iat: nowSec,
        exp: expSec,
        jti: uuidv4(),
      },
      config.sessionSecret
    );

    const nowIso = new Date().toISOString();
    await repos.users.touchLastLogin(dbUser.id, nowIso);
    await repos.auditLogs.append({
      userId: dbUser.id,
      userRole: dbUser.role,
      universityId: dbUser.universityId,
      action: 'USER_LOGIN',
      entityType: 'user',
      entityId: dbUser.id,
      previousValue: null,
      updatedValue: { authMode: 'local', at: nowIso },
      operationId: uuidv4(),
    });

    setSessionCookie(res, token, ttlMinutes);
    const user = await buildAuthUserResponse(dbUser, 'local', expSec);
    res.json({ success: true, data: { token, user } });
  } catch (err) {
    next(err);
  }
});

// Exchange a verified Firebase ID Token for a backend session + trusted DB role/universityId
router.post('/firebase-exchange', validateBody(firebaseExchangeSchema), async (req, res, next) => {
  try {
    const fbAuth = getFirebaseAuth();
    if (!fbAuth) {
      throw new BadRequestError('Firebase authentication is not configured on this server');
    }
    const { idToken, rememberMe } = req.body as z.infer<typeof firebaseExchangeSchema>;
    const decoded = await fbAuth.verifyIdToken(idToken, true);

    const repos = getPrimaryDataStore().getRepos();
    let dbUser = await repos.users.findByFirebaseUid(decoded.uid);
    if (!dbUser && decoded.email) {
      dbUser = await repos.users.findByEmail(decoded.email);
      if (dbUser && !dbUser.firebaseUid) {
        await repos.users.update(dbUser.id, { firebaseUid: decoded.uid });
      }
    }
    if (!dbUser || !dbUser.isActive || dbUser.deletedAt) {
      throw new ForbiddenError('Account is not provisioned or has been deactivated');
    }

    const ttlMinutes = rememberMe ? config.sessionTtlMinutes : Math.min(240, config.sessionTtlMinutes);
    const nowSec = Math.floor(Date.now() / 1000);
    const expSec = nowSec + ttlMinutes * 60;
    const sessionToken = signSessionToken(
      {
        sub: dbUser.id,
        email: dbUser.email,
        role: dbUser.role,
        universityId: dbUser.universityId,
        authMode: 'firebase',
        iat: nowSec,
        exp: expSec,
        jti: uuidv4(),
      },
      config.sessionSecret
    );

    const nowIso = new Date().toISOString();
    await repos.users.touchLastLogin(dbUser.id, nowIso);
    await repos.auditLogs.append({
      userId: dbUser.id,
      userRole: dbUser.role,
      universityId: dbUser.universityId,
      action: 'USER_LOGIN_FIREBASE',
      entityType: 'user',
      entityId: dbUser.id,
      previousValue: null,
      updatedValue: { authMode: 'firebase', at: nowIso },
      operationId: uuidv4(),
    });

    setSessionCookie(res, sessionToken, ttlMinutes);
    const user = await buildAuthUserResponse(dbUser, 'firebase', expSec);
    res.json({ success: true, data: { token: sessionToken, user } });
  } catch (err) {
    next(err);
  }
});

// Issue a time-limited offline campus token for already-authenticated users
router.post('/offline-token', authenticate, async (req, res, next) => {
  try {
    const actor = req.user!;
    const nowSec = Math.floor(Date.now() / 1000);
    const expSec = nowSec + config.offlineSessionTtlMinutes * 60;
    const offlineToken = signSessionToken(
      {
        sub: actor.id,
        email: actor.email,
        role: actor.role,
        universityId: actor.universityId,
        authMode: 'offline',
        iat: nowSec,
        exp: expSec,
        jti: crypto.randomUUID(),
      },
      config.sessionSecret
    );
    res.json({
      success: true,
      data: {
        offlineToken,
        expiresAt: new Date(expSec * 1000).toISOString(),
        ttlMinutes: config.offlineSessionTtlMinutes,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/me', authenticate, (req, res) => {
  res.json({ success: true, data: req.user });
});

router.post('/logout', authenticate, async (req, res) => {
  const actor = req.user!;
  const repos = getPrimaryDataStore().getRepos();
  await repos.auditLogs.append({
    userId: actor.id,
    userRole: actor.role,
    universityId: actor.universityId,
    action: 'USER_LOGOUT',
    entityType: 'user',
    entityId: actor.id,
    previousValue: null,
    updatedValue: null,
    operationId: uuidv4(),
  });
  res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
  res.clearCookie(CSRF_COOKIE_NAME, { path: '/' });
  res.json({ success: true, data: { loggedOut: true } });
});

router.post('/password-reset-request', validateBody(passwordResetSchema), async (req, res, next) => {
  try {
    const { email } = req.body as z.infer<typeof passwordResetSchema>;
    const fbAuth = getFirebaseAuth();
    let resetLinkGenerated = false;
    if (fbAuth) {
      try {
        await fbAuth.generatePasswordResetLink(email);
        resetLinkGenerated = true;
      } catch {
        // Do not leak user existence
      }
    }
    res.json({
      success: true,
      data: {
        message:
          'If an active account matches this email, password reset instructions have been initiated. For local campus mode, contact the Championship Administrator at Tezpur University.',
        firebaseResetInitiated: resetLinkGenerated,
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;

import type { NextFunction, Request, Response } from 'express';
import type { AuthUser, UserRole } from '@aiu-pms/shared';
import { config } from '../config/env.js';
import { getFirebaseAuth } from '../config/firebase.js';
import { getPrimaryDataStore } from '../repositories/factory.js';
import { verifySessionToken } from '../utils/crypto.js';
import { ForbiddenError, UnauthorizedError } from '../utils/errors.js';

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export const SESSION_COOKIE_NAME = 'aiu_pms_session';

function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  const cookieToken = (req.cookies as Record<string, string | undefined> | undefined)?.[
    SESSION_COOKIE_NAME
  ];
  return cookieToken || null;
}

export async function authenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      throw new UnauthorizedError('Missing authentication token');
    }

    const repos = getPrimaryDataStore().getRepos();

    // 1. Check signed backend / offline session token first
    const sessionPayload = verifySessionToken(token, config.sessionSecret);
    if (sessionPayload) {
      const dbUser = await repos.users.findById(sessionPayload.sub);
      if (!dbUser || !dbUser.isActive || dbUser.deletedAt) {
        throw new UnauthorizedError('User account is inactive or unavailable', 'ACCOUNT_INACTIVE');
      }

      let universityName: string | null = dbUser.universityName ?? null;
      if (dbUser.universityId && !universityName) {
        const univ = await repos.universities.findById(dbUser.universityId);
        universityName = univ?.fullName ?? null;
      }

      req.user = {
        id: dbUser.id,
        firebaseUid: dbUser.firebaseUid,
        email: dbUser.email,
        fullName: dbUser.fullName,
        contactNumber: dbUser.contactNumber,
        role: dbUser.role, // Always from trusted backend record
        universityId: dbUser.universityId, // Always from trusted backend record
        universityName,
        isActive: dbUser.isActive,
        authMode: sessionPayload.authMode,
        sessionExpiresAt: new Date(sessionPayload.exp * 1000).toISOString(),
      };
      next();
      return;
    }

    // 2. Verify Firebase ID token if Firebase Admin SDK is configured
    const fbAuth = getFirebaseAuth();
    if (!fbAuth) {
      throw new UnauthorizedError('Invalid or expired session token');
    }

    const decoded = await fbAuth.verifyIdToken(token, true);
    let dbUser = await repos.users.findByFirebaseUid(decoded.uid);
    if (!dbUser && decoded.email) {
      dbUser = await repos.users.findByEmail(decoded.email);
      if (dbUser && !dbUser.firebaseUid) {
        await repos.users.update(dbUser.id, { firebaseUid: decoded.uid });
      }
    }

    if (!dbUser || !dbUser.isActive || dbUser.deletedAt) {
      throw new UnauthorizedError(
        'Account is not provisioned or has been deactivated',
        'ACCOUNT_INACTIVE'
      );
    }

    let universityName: string | null = dbUser.universityName ?? null;
    if (dbUser.universityId && !universityName) {
      const univ = await repos.universities.findById(dbUser.universityId);
      universityName = univ?.fullName ?? null;
    }

    req.user = {
      id: dbUser.id,
      firebaseUid: decoded.uid,
      email: dbUser.email,
      fullName: dbUser.fullName,
      contactNumber: dbUser.contactNumber,
      role: dbUser.role,
      universityId: dbUser.universityId,
      universityName,
      isActive: dbUser.isActive,
      authMode: 'firebase',
      sessionExpiresAt: new Date(decoded.exp * 1000).toISOString(),
    };
    next();
  } catch (err) {
    if (err instanceof UnauthorizedError || err instanceof ForbiddenError) {
      next(err);
      return;
    }
    next(new UnauthorizedError('Invalid or expired authentication token'));
  }
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new UnauthorizedError('Authentication required'));
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      next(new ForbiddenError(`Access restricted to: ${allowedRoles.join(', ')}`));
      return;
    }
    next();
  };
}

export function getEffectiveUniversityScope(user: AuthUser, requestedUniversityId?: string): string | undefined {
  if (user.role === 'SUPERVISOR') {
    if (!user.universityId) {
      throw new ForbiddenError('Supervisor has no assigned university');
    }
    if (requestedUniversityId && requestedUniversityId !== user.universityId) {
      throw new ForbiddenError('Supervisors cannot access records from other universities');
    }
    return user.universityId;
  }
  return requestedUniversityId;
}

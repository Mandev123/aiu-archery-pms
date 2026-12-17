import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { SESSION_COOKIE_NAME } from './auth.js';
import { ForbiddenError } from '../utils/errors.js';

export const CSRF_COOKIE_NAME = 'aiu_pms_csrf';
export const CSRF_HEADER_NAME = 'x-csrf-token';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const EXEMPT_PATHS = new Set([
  '/api/auth/login',
  '/api/auth/register',
  '/api/auth/firebase-exchange',
  '/api/auth/password-reset-request',
  '/api/sync/ingest',
]);

export function generateCsrfToken(): string {
  return crypto.randomBytes(24).toString('hex');
}

export function csrfProtection(req: Request, _res: Response, next: NextFunction): void {
  if (SAFE_METHODS.has(req.method)) {
    next();
    return;
  }

  if (EXEMPT_PATHS.has(req.originalUrl.split('?')[0] ?? req.path)) {
    next();
    return;
  }

  // Requests authenticating via explicit Bearer header are immune to ambient cookie CSRF
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    next();
    return;
  }

  // If using cookie-based authentication, enforce double-submit CSRF token
  const cookies = req.cookies as Record<string, string | undefined> | undefined;
  const sessionCookie = cookies?.[SESSION_COOKIE_NAME];
  if (!sessionCookie) {
    next();
    return;
  }

  const csrfCookie = cookies?.[CSRF_COOKIE_NAME];
  const csrfHeader = req.headers[CSRF_HEADER_NAME];
  if (
    typeof csrfCookie !== 'string' ||
    typeof csrfHeader !== 'string' ||
    csrfCookie.length === 0 ||
    csrfCookie.length !== csrfHeader.length ||
    !crypto.timingSafeEqual(Buffer.from(csrfCookie), Buffer.from(csrfHeader))
  ) {
    next(new ForbiddenError('Invalid or missing CSRF token', 'CSRF_TOKEN_INVALID'));
    return;
  }

  next();
}

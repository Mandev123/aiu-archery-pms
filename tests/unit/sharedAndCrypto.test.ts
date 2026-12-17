import { describe, expect, it } from 'vitest';
import {
  generateParticipantCode,
  normalizeUniversityName,
  sanitizeCsvCell,
  createParticipantSchema,
} from '@aiu-pms/shared';
import { config } from '../../backend/src/config/env.js';
import {
  hashPassword,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from '../../backend/src/utils/crypto.js';

describe('Shared Utilities & Validation', () => {
  it('prevents CSV formula injection on dangerous leading characters', () => {
    expect(sanitizeCsvCell('=CMD|calc')).toBe("'=CMD|calc");
    expect(sanitizeCsvCell('+1+1')).toBe("'+1+1");
    expect(sanitizeCsvCell('-2+3')).toBe("'-2+3");
    expect(sanitizeCsvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(sanitizeCsvCell('Normal Text')).toBe('Normal Text');
  });

  it('generates collision-safe non-sequential participant codes', () => {
    const codes = new Set(Array.from({ length: 100 }, () => generateParticipantCode()));
    expect(codes.size).toBe(100);
    for (const c of codes) {
      expect(c).toMatch(/^AIU-TU-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/);
    }
  });

  it('normalizes university names consistently', () => {
    expect(normalizeUniversityName('Tezpur University, Assam!')).toBe('tezpur university assam');
  });

  it('requires categories for ATHLETE and forbids categories for non-athletes', () => {
    const badAthlete = createParticipantSchema.safeParse({
      fullName: 'Test Archer',
      gender: 'MALE',
      contactNumber: '+91-9876543210',
      emergencyContactNumber: '+91-9876543211',
      participantType: 'ATHLETE',
      categories: [],
    });
    expect(badAthlete.success).toBe(false);

    const badCoach = createParticipantSchema.safeParse({
      fullName: 'Test Coach',
      gender: 'FEMALE',
      contactNumber: '+91-9876543210',
      emergencyContactNumber: '+91-9876543211',
      participantType: 'COACH',
      categories: ['RECURVE'],
    });
    expect(badCoach.success).toBe(false);
  });
});

describe('Security & Offline Session Expiry', () => {
  it('hashes and verifies passwords with scrypt timingSafeEqual', () => {
    const h = hashPassword('StrongPass@2026');
    expect(verifyPassword('StrongPass@2026', h)).toBe(true);
    expect(verifyPassword('WrongPass', h)).toBe(false);
  });

  it('rejects expired offline session tokens', () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const expiredToken = signSessionToken(
      {
        sub: 'u1',
        email: 'sup@univ.edu',
        role: 'SUPERVISOR',
        universityId: 'univ-1',
        authMode: 'offline',
        iat: nowSec - 600,
        exp: nowSec - 10,
        jti: 'j1',
      },
      config.sessionSecret
    );
    expect(verifySessionToken(expiredToken, config.sessionSecret)).toBeNull();
  });

  it('rejects tampered session tokens', () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const token = signSessionToken(
      {
        sub: 'u1',
        email: 'sup@univ.edu',
        role: 'SUPERVISOR',
        universityId: 'univ-1',
        authMode: 'offline',
        iat: nowSec,
        exp: nowSec + 3600,
        jti: 'j2',
      },
      config.sessionSecret
    );
    const parts = token.split('.');
    const tampered = `${parts[0]}.${parts[1]}.invalid_signature`;
    expect(verifySessionToken(tampered, config.sessionSecret)).toBeNull();
  });
});

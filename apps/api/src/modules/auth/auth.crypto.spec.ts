import { describe, expect, it } from 'vitest';
import {
  generateLoginCode,
  generateSessionToken,
  getCookieValue,
  hashLoginCode,
  hashPassword,
  hashSessionToken,
  verifyLoginCode,
  verifyPassword,
} from './auth.crypto.js';

describe('auth.crypto', () => {
  it('hashes and verifies passwords using scrypt', () => {
    const hash = hashPassword('secret-123');
    expect(verifyPassword('secret-123', hash)).toBe(true);
    expect(verifyPassword('wrong-pass', hash)).toBe(false);
    expect(verifyPassword('secret-123', 'malformed')).toBe(false);
  });

  it('generates and hashes session tokens deterministically', () => {
    const t1 = generateSessionToken();
    const t2 = generateSessionToken();
    expect(t1).not.toBe(t2);
    expect(hashSessionToken(t1)).toBe(hashSessionToken(t1));
    expect(hashSessionToken(t1)).not.toBe(t1);
  });

  it('hashes email codes with the request id and verifies them safely', () => {
    const challengeId = 'challenge-1';
    const code = generateLoginCode();
    const hash = hashLoginCode(
      challengeId,
      code,
      'test-secret-with-adequate-entropy',
    );

    expect(code).toMatch(/^\d{6}$/);
    expect(
      verifyLoginCode(
        challengeId,
        code,
        hash,
        'test-secret-with-adequate-entropy',
      ),
    ).toBe(true);
    expect(
      verifyLoginCode(
        'other-challenge',
        code,
        hash,
        'test-secret-with-adequate-entropy',
      ),
    ).toBe(false);
  });

  it('extracts named cookie values', () => {
    expect(getCookieValue('foo=1; session=abc%3D123; bar=2', 'session')).toBe(
      'abc=123',
    );
    expect(getCookieValue('foo=1', 'session')).toBeNull();
    expect(getCookieValue(undefined, 'session')).toBeNull();
  });
});

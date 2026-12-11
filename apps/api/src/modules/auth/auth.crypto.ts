import {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto';

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hex] = stored.split(':');
  if (!salt || !hex) return false;
  const expected = Buffer.from(hex, 'hex');
  const actual = scryptSync(password, salt, 64);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export function generateSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function generateLoginCode(): string {
  return randomInt(100_000, 1_000_000).toString();
}

export function hashLoginCode(
  challengeId: string,
  code: string,
  secret: string,
): string {
  return createHmac('sha256', secret)
    .update(`${challengeId}:${code}`)
    .digest('hex');
}

export function verifyLoginCode(
  challengeId: string,
  code: string,
  expectedHash: string,
  secret: string,
): boolean {
  const expected = Buffer.from(expectedHash, 'hex');
  const actual = Buffer.from(hashLoginCode(challengeId, code, secret), 'hex');
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export function maskEmail(email: string): string {
  const [localPart, domain] = email.split('@');
  if (!localPart || !domain) return 'your email address';
  const visible = localPart.length > 2 ? localPart.slice(0, 2) : localPart[0];
  return `${visible}***@${domain}`;
}

export function getCookieValue(
  cookieHeader: string | undefined,
  name: string,
): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

import crypto from 'node:crypto';
import { and, eq, isNull } from 'drizzle-orm';
import { devices, getDb } from '@/db';

const SCRYPT_KEYLEN = 64;

/**
 * Hashes a user password with Node built-in scrypt + 16-byte random salt.
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

/**
 * Constant-time password verification.
 */
export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hashHex] = parts;
  if (!salt || !hashHex) return false;

  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN);
  const expected = Buffer.from(hashHex, 'hex');
  if (derived.length !== expected.length) return false;

  return crypto.timingSafeEqual(derived, expected);
}

/**
 * Generates a high-entropy device bearer token (`krs_dev_<base64url>`).
 */
export function generateDeviceToken(): string {
  return `krs_dev_${crypto.randomBytes(32).toString('base64url')}`;
}

/**
 * Hashes a device bearer token with SHA-256 before DB storage/lookup.
 */
export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

export function extractBearerToken(request: Request): string | null {
  const auth = request.headers.get('authorization');
  if (!auth) return null;
  const match = /^Bearer\s+(.+)$/i.exec(auth.trim());
  return match?.[1]?.trim() || null;
}

export interface AuthenticatedDevice {
  id: string;
  name: string;
  platform: string;
  appVersion: string | null;
}

/**
 * Authenticates an API request using the device's Bearer token.
 * Returns null if missing, unknown, or revoked.
 */
export async function authenticateDevice(request: Request): Promise<AuthenticatedDevice | null> {
  const token = extractBearerToken(request);
  if (!token) return null;

  const tokenHash = hashToken(token);
  const db = getDb();
  const rows = await db
    .select({
      id: devices.id,
      name: devices.name,
      platform: devices.platform,
      appVersion: devices.appVersion,
    })
    .from(devices)
    .where(and(eq(devices.tokenHash, tokenHash), isNull(devices.revokedAt)))
    .limit(1);

  return rows[0] ?? null;
}

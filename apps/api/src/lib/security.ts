import { getDb, securityEvents } from '@/db';

export type SecuritySeverity = 'info' | 'warning' | 'critical';

export type SecurityEventType =
  | 'LOGIN_SUCCESS'
  | 'LOGIN_FAILED'
  | 'INVALID_TOKEN'
  | 'SETUP_BLOCKED'
  | 'DEVICE_PAIRED'
  | 'DEVICE_REVOKED'
  | 'DEVICE_PURGED';

export async function recordSecurityEvent(
  request: Request,
  params: {
    eventType: SecurityEventType;
    severity: SecuritySeverity;
    deviceId?: string | null;
    details?: string;
  }
): Promise<void> {
  try {
    const ip =
      request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
      request.headers.get('x-real-ip') ??
      null;
    const ua = request.headers.get('user-agent')?.slice(0, 180) ?? null;

    const db = getDb();
    await db.insert(securityEvents).values({
      eventType: params.eventType,
      severity: params.severity,
      deviceId: params.deviceId ?? null,
      ipAddress: ip,
      userAgent: ua,
      details: params.details?.slice(0, 300) ?? null,
    });
  } catch (err) {
    console.error('[security] Failed to record security event:', err);
  }
}

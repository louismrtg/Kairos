import { desc } from 'drizzle-orm';
import { getDb, securityEvents } from '@/db';
import { authenticateDevice } from '@/lib/auth';
import { corsPreflight, errorResponse, jsonResponse } from '@/lib/http';

export function OPTIONS(request: Request) {
  return corsPreflight(request);
}

export async function GET(request: Request) {
  try {
    const authDevice = await authenticateDevice(request);
    if (!authDevice) {
      return errorResponse(request, 401, 'UNAUTHORIZED', 'Authentification requise.');
    }

    const db = getDb();
    const rows = await db
      .select({
        id: securityEvents.id,
        eventType: securityEvents.eventType,
        severity: securityEvents.severity,
        deviceId: securityEvents.deviceId,
        ipAddress: securityEvents.ipAddress,
        details: securityEvents.details,
        createdAt: securityEvents.createdAt,
      })
      .from(securityEvents)
      .orderBy(desc(securityEvents.createdAt))
      .limit(25);

    const sevenDaysAgo = Date.now() - 7 * 86_400_000;
    const recentAlerts = rows.filter(
      (r) =>
        (r.severity === 'warning' || r.severity === 'critical') &&
        r.createdAt.getTime() >= sevenDaysAgo
    ).length;

    return jsonResponse(request, {
      recentAlerts,
      events: rows.map((r) => ({
        ...r,
        createdAt: r.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    console.error('[GET /api/security/events] Failed:', err);
    return errorResponse(request, 500, 'INTERNAL_ERROR', 'Impossible de charger le journal de sécurité.');
  }
}

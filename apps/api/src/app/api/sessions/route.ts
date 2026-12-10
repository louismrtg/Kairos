import { and, asc, eq, gt, lt } from 'drizzle-orm';
import { devices, encryptedSessions, getDb } from '@/db';
import { authenticateDevice } from '@/lib/auth';
import { corsPreflight, errorResponse, jsonResponse } from '@/lib/http';

const MAX_RANGE_DAYS = 93;

export function OPTIONS(request: Request) {
  return corsPreflight(request);
}

export async function GET(request: Request) {
  try {
    const authDevice = await authenticateDevice(request);
    if (!authDevice) {
      return errorResponse(request, 401, 'UNAUTHORIZED', 'Authentification requise.');
    }

    const url = new URL(request.url);
    const fromParam = url.searchParams.get('from');
    const toParam = url.searchParams.get('to');
    const deviceIdFilter = url.searchParams.get('deviceId');

    const now = new Date();
    const defaultFrom = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const fromDate = fromParam ? new Date(fromParam) : defaultFrom;
    const toDate = toParam ? new Date(toParam) : now;

    if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime()) || toDate <= fromDate) {
      return errorResponse(request, 400, 'INVALID_RANGE', 'Les paramètres from et to doivent former une plage ISO valide.');
    }

    const rangeDays = (toDate.getTime() - fromDate.getTime()) / (1000 * 60 * 60 * 24);
    if (rangeDays > MAX_RANGE_DAYS) {
      return errorResponse(request, 400, 'RANGE_TOO_LARGE', `Plage maximale autorisée : ${MAX_RANGE_DAYS} jours.`);
    }

    const db = getDb();

    // Sessions overlapping [fromDate, toDate]: started_at < toDate AND ended_at > fromDate
    const conditions = [
      lt(encryptedSessions.startedAt, toDate),
      gt(encryptedSessions.endedAt, fromDate),
    ];

    if (deviceIdFilter) {
      conditions.push(eq(encryptedSessions.deviceId, deviceIdFilter));
    }

    const [sessionRows, deviceRows] = await Promise.all([
      db
        .select({
          id: encryptedSessions.id,
          deviceId: encryptedSessions.deviceId,
          clientEventId: encryptedSessions.clientEventId,
          startedAt: encryptedSessions.startedAt,
          endedAt: encryptedSessions.endedAt,
          durationSec: encryptedSessions.durationSec,
          encryptedPayload: encryptedSessions.encryptedPayload,
        })
        .from(encryptedSessions)
        .where(and(...conditions))
        .orderBy(asc(encryptedSessions.startedAt))
        .limit(20_000),
      db
        .select({
          id: devices.id,
          name: devices.name,
          platform: devices.platform,
          appVersion: devices.appVersion,
          lastSyncAt: devices.lastSyncAt,
          createdAt: devices.createdAt,
          revokedAt: devices.revokedAt,
        })
        .from(devices),
    ]);

    return jsonResponse(request, {
      from: fromDate.toISOString(),
      to: toDate.toISOString(),
      devices: deviceRows.map((d) => ({
        ...d,
        lastSyncAt: d.lastSyncAt?.toISOString() ?? null,
        createdAt: d.createdAt.toISOString(),
        revokedAt: d.revokedAt?.toISOString() ?? null,
      })),
      sessions: sessionRows.map((s) => ({
        ...s,
        startedAt: s.startedAt.toISOString(),
        endedAt: s.endedAt.toISOString(),
      })),
    });
  } catch (err) {
    console.error('[GET /api/sessions] Query failed:', err);
    return errorResponse(request, 500, 'INTERNAL_ERROR', 'Impossible de récupérer les sessions.');
  }
}

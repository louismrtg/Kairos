import { and, eq, inArray, sql } from 'drizzle-orm';
import { devices, encryptedSessions, getDb, syncLogs } from '@/db';
import { authenticateDevice } from '@/lib/auth';
import { corsPreflight, errorResponse, jsonResponse } from '@/lib/http';
import { recordSecurityEvent } from '@/lib/security';
import { syncBatchRequestSchema } from '@/lib/validation';

export function OPTIONS(request: Request) {
  return corsPreflight(request);
}

export async function POST(request: Request) {
  try {
    const device = await authenticateDevice(request);
    if (!device) {
      await recordSecurityEvent(request, {
        eventType: 'INVALID_TOKEN',
        severity: 'warning',
        details: 'Tentative de synchronisation avec un token invalide ou révoqué.',
      });
      return errorResponse(request, 401, 'UNAUTHORIZED', 'Token d’appareil manquant, invalide ou révoqué.');
    }

    const body = await request.json().catch(() => null);
    const parsed = syncBatchRequestSchema.safeParse(body);
    if (!parsed.success) {
      return errorResponse(request, 400, 'VALIDATION_ERROR', 'Lot de synchronisation invalide.', parsed.error.flatten());
    }

    const db = getDb();
    const now = new Date();
    const incoming = parsed.data.sessions;

    // Deduplicate within the incoming payload itself (keep the one with latest endedAt)
    const dedupMap = new Map<string, (typeof incoming)[number]>();
    let internalDuplicates = 0;
    for (const s of incoming) {
      const existing = dedupMap.get(s.clientEventId);
      if (!existing) {
        dedupMap.set(s.clientEventId, s);
      } else {
        internalDuplicates += 1;
        if (Date.parse(s.endedAt) > Date.parse(existing.endedAt)) {
          dedupMap.set(s.clientEventId, s);
        }
      }
    }

    const uniqueSessions = [...dedupMap.values()];
    let accepted = 0;
    let updated = 0;
    let duplicates = internalDuplicates;

    if (uniqueSessions.length > 0) {
      const eventIds = uniqueSessions.map((s) => s.clientEventId);
      const existingRows = await db
        .select({
          clientEventId: encryptedSessions.clientEventId,
          endedAt: encryptedSessions.endedAt,
          durationSec: encryptedSessions.durationSec,
        })
        .from(encryptedSessions)
        .where(
          and(
            eq(encryptedSessions.deviceId, device.id),
            inArray(encryptedSessions.clientEventId, eventIds)
          )
        );

      const existingMap = new Map(existingRows.map((r) => [r.clientEventId, r]));
      const toUpsert: Array<{
        deviceId: string;
        clientEventId: string;
        startedAt: Date;
        endedAt: Date;
        durationSec: number;
        encryptedPayload: string;
      }> = [];

      for (const s of uniqueSessions) {
        const prev = existingMap.get(s.clientEventId);
        const newEndMs = Date.parse(s.endedAt);
        if (!prev) {
          accepted += 1;
          toUpsert.push({
            deviceId: device.id,
            clientEventId: s.clientEventId,
            startedAt: new Date(s.startedAt),
            endedAt: new Date(s.endedAt),
            durationSec: s.durationSec,
            encryptedPayload: s.encryptedPayload,
          });
        } else if (newEndMs > prev.endedAt.getTime() || s.durationSec > prev.durationSec) {
          updated += 1;
          toUpsert.push({
            deviceId: device.id,
            clientEventId: s.clientEventId,
            startedAt: new Date(s.startedAt),
            endedAt: new Date(s.endedAt),
            durationSec: s.durationSec,
            encryptedPayload: s.encryptedPayload,
          });
        } else {
          duplicates += 1;
        }
      }

      if (toUpsert.length > 0) {
        await db
          .insert(encryptedSessions)
          .values(toUpsert)
          .onConflictDoUpdate({
            target: [encryptedSessions.deviceId, encryptedSessions.clientEventId],
            set: {
              endedAt: sql`GREATEST(${encryptedSessions.endedAt}, excluded.ended_at)`,
              durationSec: sql`GREATEST(${encryptedSessions.durationSec}, excluded.duration_sec)`,
              encryptedPayload: sql`excluded.encrypted_payload`,
              receivedAt: now,
            },
          });
      }
    }

    await db
      .update(devices)
      .set({
        lastSyncAt: now,
        ...(parsed.data.appVersion ? { appVersion: parsed.data.appVersion } : {}),
      })
      .where(eq(devices.id, device.id));

    await db.insert(syncLogs).values({
      deviceId: device.id,
      sessionsAccepted: accepted,
      sessionsUpdated: updated,
      sessionsDuplicate: duplicates,
      syncedAt: now,
    });

    return jsonResponse(request, {
      accepted,
      updated,
      duplicates,
      serverTime: now.toISOString(),
    });
  } catch (err) {
    console.error('[POST /api/sync] Sync failed:', err);
    return errorResponse(request, 500, 'INTERNAL_ERROR', 'Erreur lors de la synchronisation.');
  }
}

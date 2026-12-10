import { desc } from 'drizzle-orm';
import { devices, getDb } from '@/db';
import { authenticateDevice, generateDeviceToken, hashToken } from '@/lib/auth';
import { corsPreflight, errorResponse, jsonResponse } from '@/lib/http';
import { recordSecurityEvent } from '@/lib/security';
import { createDeviceSchema } from '@/lib/validation';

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
        id: devices.id,
        name: devices.name,
        platform: devices.platform,
        appVersion: devices.appVersion,
        lastSyncAt: devices.lastSyncAt,
        createdAt: devices.createdAt,
        revokedAt: devices.revokedAt,
      })
      .from(devices)
      .orderBy(desc(devices.createdAt));

    return jsonResponse(request, {
      currentDeviceId: authDevice.id,
      devices: rows.map((d) => ({
        ...d,
        lastSyncAt: d.lastSyncAt?.toISOString() ?? null,
        createdAt: d.createdAt.toISOString(),
        revokedAt: d.revokedAt?.toISOString() ?? null,
      })),
    });
  } catch (err) {
    console.error('[GET /api/devices] Failed to list devices:', err);
    return errorResponse(request, 500, 'INTERNAL_ERROR', 'Impossible de lister les appareils.');
  }
}

export async function POST(request: Request) {
  try {
    const authDevice = await authenticateDevice(request);
    if (!authDevice) {
      return errorResponse(request, 401, 'UNAUTHORIZED', 'Authentification requise.');
    }

    const body = await request.json().catch(() => null);
    const parsed = createDeviceSchema.safeParse(body);
    if (!parsed.success) {
      return errorResponse(request, 400, 'VALIDATION_ERROR', 'Paramètres invalides.', parsed.error.flatten());
    }

    const deviceToken = generateDeviceToken();
    const tokenHash = hashToken(deviceToken);
    const db = getDb();

    const [created] = await db
      .insert(devices)
      .values({
        name: parsed.data.name,
        platform: parsed.data.platform,
        tokenHash,
      })
      .returning({
        id: devices.id,
        name: devices.name,
        platform: devices.platform,
        appVersion: devices.appVersion,
        lastSyncAt: devices.lastSyncAt,
        createdAt: devices.createdAt,
        revokedAt: devices.revokedAt,
      });

    if (created) {
      await recordSecurityEvent(request, {
        eventType: 'DEVICE_PAIRED',
        severity: 'info',
        deviceId: created.id,
        details: `Nouvel appareil créé : ${created.name} (${created.platform})`,
      });
    }

    return jsonResponse(
      request,
      {
        device: created
          ? {
              ...created,
              lastSyncAt: created.lastSyncAt?.toISOString() ?? null,
              createdAt: created.createdAt.toISOString(),
              revokedAt: created.revokedAt?.toISOString() ?? null,
            }
          : null,
        // Returned ONCE so the calling app can build the pairing QR code for S21+ / Tab S7+
        deviceToken,
      },
      201
    );
  } catch (err) {
    console.error('[POST /api/devices] Failed to create device:', err);
    return errorResponse(request, 500, 'INTERNAL_ERROR', 'Impossible d’ajouter l’appareil.');
  }
}

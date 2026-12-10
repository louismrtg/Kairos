import { eq } from 'drizzle-orm';
import { devices, getDb } from '@/db';
import { authenticateDevice } from '@/lib/auth';
import { corsPreflight, errorResponse, jsonResponse } from '@/lib/http';
import { recordSecurityEvent } from '@/lib/security';

export function OPTIONS(request: Request) {
  return corsPreflight(request);
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const authDevice = await authenticateDevice(request);
    if (!authDevice) {
      return errorResponse(request, 401, 'UNAUTHORIZED', 'Authentification requise.');
    }

    const { id } = await context.params;
    if (!id || !/^[0-9a-f-]{36}$/i.test(id)) {
      return errorResponse(request, 400, 'INVALID_ID', 'Identifiant d’appareil invalide.');
    }

    const body = (await request.json().catch(() => null)) as { name?: unknown } | null;
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    if (name.length < 1 || name.length > 80) {
      return errorResponse(request, 400, 'VALIDATION_ERROR', 'Nom d’appareil invalide (1 à 80 car.).');
    }

    const db = getDb();
    const updated = await db
      .update(devices)
      .set({ name })
      .where(eq(devices.id, id))
      .returning({ id: devices.id, name: devices.name });

    if (updated.length === 0) {
      return errorResponse(request, 404, 'NOT_FOUND', 'Appareil introuvable.');
    }

    return jsonResponse(request, { updated: true, device: updated[0] });
  } catch (err) {
    console.error('[PATCH /api/devices/[id]] Failed to rename device:', err);
    return errorResponse(request, 500, 'INTERNAL_ERROR', 'Impossible de renommer cet appareil.');
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const authDevice = await authenticateDevice(request);
    if (!authDevice) {
      return errorResponse(request, 401, 'UNAUTHORIZED', 'Authentification requise.');
    }

    const { id } = await context.params;
    if (!id || !/^[0-9a-f-]{36}$/i.test(id)) {
      return errorResponse(request, 400, 'INVALID_ID', 'Identifiant d’appareil invalide.');
    }

    const url = new URL(request.url);
    const purge = url.searchParams.get('purge') === 'true';

    if (purge && id === authDevice.id) {
      return errorResponse(
        request,
        400,
        'CANNOT_PURGE_SELF',
        'Impossible de supprimer définitivement l’appareil actuellement utilisé.'
      );
    }

    const db = getDb();

    if (purge) {
      const deleted = await db
        .delete(devices)
        .where(eq(devices.id, id))
        .returning({ id: devices.id, name: devices.name });

      if (deleted.length === 0) {
        return errorResponse(request, 404, 'NOT_FOUND', 'Appareil introuvable.');
      }

      await recordSecurityEvent(request, {
        eventType: 'DEVICE_PURGED',
        severity: 'info',
        deviceId: authDevice.id,
        details: `Appareil supprimé définitivement (avec ses sessions) : ${deleted[0]!.name}`,
      });

      return jsonResponse(request, {
        deleted: true,
        device: deleted[0],
      });
    }

    const now = new Date();
    const updated = await db
      .update(devices)
      .set({ revokedAt: now })
      .where(eq(devices.id, id))
      .returning({ id: devices.id, name: devices.name, revokedAt: devices.revokedAt });

    if (updated.length === 0) {
      return errorResponse(request, 404, 'NOT_FOUND', 'Appareil introuvable.');
    }

    return jsonResponse(request, {
      revoked: true,
      device: {
        id: updated[0]!.id,
        name: updated[0]!.name,
        revokedAt: updated[0]!.revokedAt?.toISOString() ?? now.toISOString(),
      },
    });
  } catch (err) {
    console.error('[DELETE /api/devices/[id]] Failed to delete/revoke device:', err);
    return errorResponse(request, 500, 'INTERNAL_ERROR', 'Impossible de supprimer cet appareil.');
  }
}

import { eq } from 'drizzle-orm';
import { devices, getDb } from '@/db';
import { authenticateDevice } from '@/lib/auth';
import { corsPreflight, errorResponse, jsonResponse } from '@/lib/http';

export function OPTIONS(request: Request) {
  return corsPreflight(request);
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

    const db = getDb();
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
    console.error('[DELETE /api/devices/[id]] Failed to revoke device:', err);
    return errorResponse(request, 500, 'INTERNAL_ERROR', 'Impossible de révoquer cet appareil.');
  }
}

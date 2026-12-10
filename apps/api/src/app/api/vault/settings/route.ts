import { eq } from 'drizzle-orm';
import { getDb, vaultConfig } from '@/db';
import { authenticateDevice } from '@/lib/auth';
import { corsPreflight, errorResponse, jsonResponse } from '@/lib/http';
import { updateVaultSettingsSchema } from '@/lib/validation';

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
    const [vault] = await db
      .select({
        keyFingerprint: vaultConfig.keyFingerprint,
        encryptedSettings: vaultConfig.encryptedSettings,
        settingsVersion: vaultConfig.settingsVersion,
        updatedAt: vaultConfig.updatedAt,
      })
      .from(vaultConfig)
      .where(eq(vaultConfig.id, 1))
      .limit(1);

    if (!vault) {
      return errorResponse(request, 404, 'NOT_INITIALIZED', 'Coffre non initialisé.');
    }

    return jsonResponse(request, {
      keyFingerprint: vault.keyFingerprint,
      encryptedSettings: vault.encryptedSettings,
      version: vault.settingsVersion,
      updatedAt: vault.updatedAt.toISOString(),
    });
  } catch (err) {
    console.error('[GET /api/vault/settings] Failed to fetch settings:', err);
    return errorResponse(request, 500, 'INTERNAL_ERROR', 'Impossible de charger les paramètres.');
  }
}

export async function PUT(request: Request) {
  try {
    const authDevice = await authenticateDevice(request);
    if (!authDevice) {
      return errorResponse(request, 401, 'UNAUTHORIZED', 'Authentification requise.');
    }

    const body = await request.json().catch(() => null);
    const parsed = updateVaultSettingsSchema.safeParse(body);
    if (!parsed.success) {
      return errorResponse(request, 400, 'VALIDATION_ERROR', 'Paramètres invalides.', parsed.error.flatten());
    }

    const db = getDb();
    const [current] = await db
      .select({ settingsVersion: vaultConfig.settingsVersion })
      .from(vaultConfig)
      .where(eq(vaultConfig.id, 1))
      .limit(1);

    if (!current) {
      return errorResponse(request, 404, 'NOT_INITIALIZED', 'Coffre non initialisé.');
    }

    if (
      parsed.data.expectedVersion !== undefined &&
      parsed.data.expectedVersion !== current.settingsVersion
    ) {
      return errorResponse(
        request,
        409,
        'VERSION_CONFLICT',
        'Les paramètres ont été modifiés depuis un autre appareil. Recharge avant de sauvegarder.',
        { serverVersion: current.settingsVersion }
      );
    }

    const nextVersion = current.settingsVersion + 1;
    const now = new Date();

    await db
      .update(vaultConfig)
      .set({
        encryptedSettings: parsed.data.encryptedSettings,
        settingsVersion: nextVersion,
        updatedAt: now,
      })
      .where(eq(vaultConfig.id, 1));

    return jsonResponse(request, {
      version: nextVersion,
      updatedAt: now.toISOString(),
    });
  } catch (err) {
    console.error('[PUT /api/vault/settings] Failed to update settings:', err);
    return errorResponse(request, 500, 'INTERNAL_ERROR', 'Impossible de sauvegarder les paramètres.');
  }
}

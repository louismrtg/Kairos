import { eq } from 'drizzle-orm';
import { devices, getDb, vaultConfig } from '@/db';
import { generateDeviceToken, hashToken, verifyPassword } from '@/lib/auth';
import { corsPreflight, errorResponse, jsonResponse } from '@/lib/http';
import { recordSecurityEvent } from '@/lib/security';
import { loginRequestSchema } from '@/lib/validation';

export function OPTIONS(request: Request) {
  return corsPreflight(request);
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const parsed = loginRequestSchema.safeParse(body);
    if (!parsed.success) {
      return errorResponse(request, 400, 'VALIDATION_ERROR', 'Paramètres invalides.', parsed.error.flatten());
    }

    const db = getDb();
    const [vault] = await db
      .select()
      .from(vaultConfig)
      .where(eq(vaultConfig.id, 1))
      .limit(1);

    if (!vault) {
      return errorResponse(request, 404, 'NOT_INITIALIZED', 'Le coffre Kairos n’est pas encore initialisé.');
    }

    if (!verifyPassword(parsed.data.password, vault.passwordHash)) {
      await recordSecurityEvent(request, {
        eventType: 'LOGIN_FAILED',
        severity: 'warning',
        details: `Mot de passe incorrect pour "${parsed.data.deviceName}" (${parsed.data.platform})`,
      });
      return errorResponse(request, 401, 'INVALID_CREDENTIALS', 'Mot de passe incorrect.');
    }

    const deviceToken = generateDeviceToken();
    const tokenHash = hashToken(deviceToken);

    const [createdDevice] = await db
      .insert(devices)
      .values({
        name: parsed.data.deviceName,
        platform: parsed.data.platform,
        tokenHash,
        appVersion: parsed.data.appVersion ?? null,
      })
      .returning({
        id: devices.id,
        name: devices.name,
        platform: devices.platform,
        createdAt: devices.createdAt,
      });

    if (createdDevice) {
      await recordSecurityEvent(request, {
        eventType: 'LOGIN_SUCCESS',
        severity: 'info',
        deviceId: createdDevice.id,
        details: `Connexion réussie : ${createdDevice.name} (${createdDevice.platform})`,
      });
    }

    return jsonResponse(request, {
      device: createdDevice,
      deviceToken,
      keyFingerprint: vault.keyFingerprint,
      settingsVersion: vault.settingsVersion,
    });
  } catch (err) {
    console.error('[POST /api/auth/login] Login failed:', err);
    return errorResponse(request, 500, 'INTERNAL_ERROR', 'Erreur lors de la connexion.');
  }
}

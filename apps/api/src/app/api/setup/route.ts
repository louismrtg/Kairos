import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { devices, getDb, vaultConfig } from '@/db';
import { generateDeviceToken, hashPassword, hashToken } from '@/lib/auth';
import { corsPreflight, errorResponse, jsonResponse } from '@/lib/http';
import { setupRequestSchema } from '@/lib/validation';

export function OPTIONS(request: Request) {
  return corsPreflight(request);
}

export async function POST(request: Request) {
  try {
    const requiredSecret = process.env.KAIROS_SETUP_SECRET?.trim();
    if (requiredSecret) {
      const provided = request.headers.get('x-kairos-setup-secret')?.trim() ?? '';
      const a = Buffer.from(provided, 'utf8');
      const b = Buffer.from(requiredSecret, 'utf8');
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        return errorResponse(request, 403, 'INVALID_SETUP_SECRET', 'Secret d’initialisation invalide.');
      }
    }

    const body = await request.json().catch(() => null);
    const parsed = setupRequestSchema.safeParse(body);
    if (!parsed.success) {
      return errorResponse(request, 400, 'VALIDATION_ERROR', 'Paramètres invalides.', parsed.error.flatten());
    }

    const db = getDb();
    const existing = await db
      .select({ id: vaultConfig.id })
      .from(vaultConfig)
      .where(eq(vaultConfig.id, 1))
      .limit(1);

    if (existing.length > 0) {
      return errorResponse(
        request,
        409,
        'ALREADY_INITIALIZED',
        'Le coffre Kairos est déjà initialisé. Utilise /api/auth/login ou un QR code d’appairage.'
      );
    }

    const passwordHash = hashPassword(parsed.data.password);
    const deviceToken = generateDeviceToken();
    const tokenHash = hashToken(deviceToken);

    await db.insert(vaultConfig).values({
      id: 1,
      passwordHash,
      keyFingerprint: parsed.data.keyFingerprint.toLowerCase(),
      encryptedSettings: parsed.data.encryptedSettings ?? null,
      settingsVersion: 1,
    });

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

    return jsonResponse(
      request,
      {
        device: createdDevice,
        deviceToken,
        keyFingerprint: parsed.data.keyFingerprint.toLowerCase(),
      },
      201
    );
  } catch (err) {
    console.error('[POST /api/setup] Setup failed:', err);
    return errorResponse(request, 500, 'INTERNAL_ERROR', 'Échec lors de l’initialisation du coffre.');
  }
}

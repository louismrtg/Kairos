import { eq } from 'drizzle-orm';
import { getDb, vaultConfig } from '@/db';
import { corsPreflight, errorResponse, jsonResponse } from '@/lib/http';

export function OPTIONS(request: Request) {
  return corsPreflight(request);
}

export async function GET(request: Request) {
  try {
    const db = getDb();
    const existing = await db
      .select({ id: vaultConfig.id, keyFingerprint: vaultConfig.keyFingerprint })
      .from(vaultConfig)
      .where(eq(vaultConfig.id, 1))
      .limit(1);

    return jsonResponse(request, {
      status: 'ok',
      service: 'kairos-api',
      version: '0.4.1',
      initialized: existing.length > 0,
      serverTime: new Date().toISOString(),
    });
  } catch (err) {
    console.error('[GET /api/health] Database health check failed:', err);
    return errorResponse(request, 503, 'DB_UNAVAILABLE', 'Base de données inaccessible.');
  }
}

import { describe, expect, it } from 'vitest';
import { generateDeviceToken, hashPassword, hashToken, verifyPassword } from '../lib/auth';
import { buildCorsHeaders } from '../lib/http';
import { syncBatchRequestSchema } from '../lib/validation';

describe('Kairos API Auth, Validation & CORS', () => {
  it('hashes and verifies passwords with scrypt cleanly', () => {
    const hash = hashPassword('PrepaMP2026!Secret');
    expect(hash.startsWith('scrypt:')).toBe(true);
    expect(verifyPassword('PrepaMP2026!Secret', hash)).toBe(true);
    expect(verifyPassword('WrongPassword', hash)).toBe(false);
  });

  it('generates prefixed device tokens with deterministic SHA-256 hashes', () => {
    const t1 = generateDeviceToken();
    const t2 = generateDeviceToken();
    expect(t1.startsWith('krs_dev_')).toBe(true);
    expect(t1).not.toBe(t2);
    expect(hashToken(t1)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(t1)).toBe(hashToken(t1));
  });

  it('validates sync batch payloads and rejects inverted timestamps', () => {
    const ok = syncBatchRequestSchema.safeParse({
      appVersion: '0.1.0',
      sessions: [
        {
          clientEventId: 'evt-001',
          startedAt: '2026-12-10T14:00:00.000Z',
          endedAt: '2026-12-10T14:15:00.000Z',
          durationSec: 900,
          encryptedPayload: 'AQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAtestpayload==',
        },
      ],
    });
    expect(ok.success).toBe(true);

    const bad = syncBatchRequestSchema.safeParse({
      sessions: [
        {
          clientEventId: 'evt-002',
          startedAt: '2026-12-10T14:30:00.000Z',
          endedAt: '2026-12-10T14:15:00.000Z',
          durationSec: 900,
          encryptedPayload: 'AQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAtestpayload==',
        },
      ],
    });
    expect(bad.success).toBe(false);
  });

  it('allows Tauri and Android WebView origins via CORS and blocks unknown origins', () => {
    const tauriReq = new Request('https://kairos.vercel.app/api/sync', {
      headers: { origin: 'http://tauri.localhost' },
    });
    expect(buildCorsHeaders(tauriReq).get('Access-Control-Allow-Origin')).toBe('http://tauri.localhost');

    const androidReq = new Request('https://kairos.vercel.app/api/sync', {
      headers: { origin: 'https://appassets.androidplatform.net' },
    });
    expect(buildCorsHeaders(androidReq).get('Access-Control-Allow-Origin')).toBe(
      'https://appassets.androidplatform.net'
    );

    const evilReq = new Request('https://kairos.vercel.app/api/sync', {
      headers: { origin: 'https://evil-site.example' },
    });
    expect(buildCorsHeaders(evilReq).get('Access-Control-Allow-Origin')).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import {
  AES_IV_BYTES,
  AES_TAG_BYTES,
  CRYPTO_VERSION_BYTE,
  base64ToBytes,
  bytesToBase64,
  computeKeyFingerprint,
  decodePairingUri,
  decryptJson,
  decryptString,
  encodePairingUri,
  encryptJson,
  encryptString,
  generateMasterKeyBase64,
  importMasterKey,
} from '../crypto';
import type { DecryptedSessionPayload } from '../types';

describe('Kairos E2EE Crypto (AES-256-GCM)', () => {
  it('encrypts and decrypts French UTF-8 session payloads cleanly', async () => {
    const keyB64 = generateMasterKeyBase64();
    const key = await importMasterKey(keyB64);

    const payload: DecryptedSessionPayload = {
      appId: 'chrome.exe',
      appName: 'Google Chrome',
      windowTitle: 'Algèbre linéaire — Overleaf (Prépa MP*)',
      isAfk: false,
    };

    const encrypted = await encryptJson(payload, key);
    expect(encrypted).not.toContain('Overleaf');
    expect(encrypted).not.toContain('chrome.exe');

    const packet = base64ToBytes(encrypted);
    expect(packet[0]).toBe(CRYPTO_VERSION_BYTE);
    expect(packet.length).toBeGreaterThan(1 + AES_IV_BYTES + AES_TAG_BYTES);

    const decrypted = await decryptJson<DecryptedSessionPayload>(encrypted, key);
    expect(decrypted).toEqual(payload);
  });

  it('uses fresh random IVs so identical plaintexts yield different ciphertexts', async () => {
    const key = await importMasterKey(generateMasterKeyBase64());
    const c1 = await encryptString('Samsung Notes — Maths', key);
    const c2 = await encryptString('Samsung Notes — Maths', key);
    expect(c1).not.toBe(c2);
    expect(await decryptString(c1, key)).toBe('Samsung Notes — Maths');
    expect(await decryptString(c2, key)).toBe('Samsung Notes — Maths');
  });

  it('rejects decryption with a different key or tampered ciphertext', async () => {
    const keyA = await importMasterKey(generateMasterKeyBase64());
    const keyB = await importMasterKey(generateMasterKeyBase64());

    const encrypted = await encryptString('Secret TIPE', keyA);
    await expect(decryptString(encrypted, keyB)).rejects.toThrow();

    // Flip one bit in the ciphertext
    const raw = base64ToBytes(encrypted);
    raw[raw.length - 1] = raw[raw.length - 1]! ^ 0x01;
    const tampered = bytesToBase64(raw);
    await expect(decryptString(tampered, keyA)).rejects.toThrow();
  });

  it('produces a deterministic 64-hex-char SHA-256 key fingerprint', async () => {
    const keyB64 = generateMasterKeyBase64();
    const fp1 = await computeKeyFingerprint(keyB64);
    const fp2 = await computeKeyFingerprint(keyB64);
    expect(fp1).toBe(fp2);
    expect(fp1).toMatch(/^[0-9a-f]{64}$/);
  });

  it('encodes and decodes device pairing URIs for QR code onboarding', () => {
    const masterKeyBase64 = generateMasterKeyBase64();
    const uri = encodePairingUri({
      v: 1,
      apiUrl: 'https://kairos.vercel.app',
      deviceId: '11111111-1111-4111-8111-111111111111',
      deviceToken: 'krs_dev_secret_token',
      masterKeyBase64,
    });

    expect(uri.startsWith('kairos://pair?d=')).toBe(true);
    const decoded = decodePairingUri(uri);
    expect(decoded.apiUrl).toBe('https://kairos.vercel.app');
    expect(decoded.deviceToken).toBe('krs_dev_secret_token');
    expect(decoded.masterKeyBase64).toBe(masterKeyBase64);

    expect(() => decodePairingUri('https://example.com')).toThrow();
  });
});

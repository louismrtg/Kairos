/**
 * Kairos Cross-Platform E2EE Specification (v1)
 * ============================================
 * Algorithm : AES-256-GCM (256-bit key, 96-bit / 12-byte random IV, 128-bit / 16-byte auth tag)
 * Wire format: Base64( [0x01] || IV (12 bytes) || Ciphertext (N bytes) || GCM Tag (16 bytes) )
 *
 * Cross-platform parity:
 * - TypeScript / Node / WebView : Web Crypto API (`AES-GCM`, tagLength: 128) appends the 16-byte tag to ciphertext.
 * - Rust (Phase 3 - Tauri PC)   : `aes_gcm::Aes256Gcm` `encrypt()` outputs ciphertext || 16-byte tag.
 * - Kotlin (Phase 4 - Android)  : `Cipher.getInstance("AES/GCM/NoPadding")` with `GCMParameterSpec(128, iv)`
 *                                 outputs ciphertext || 16-byte tag.
 */

import type { DevicePairingPayload } from './types';

export const CRYPTO_VERSION_BYTE = 0x01;
export const AES_KEY_BYTES = 32;
export const AES_IV_BYTES = 12;
export const AES_TAG_BYTES = 16;

function getSubtle(): SubtleCrypto {
  if (!globalThis.crypto || !globalThis.crypto.subtle) {
    throw new Error('Web Crypto API (crypto.subtle) is not available in this runtime.');
  }
  return globalThis.crypto.subtle;
}

export function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary);
}

export function base64ToBytes(base64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(base64, 'base64'));
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Generates a fresh 256-bit E2EE master key as raw bytes + Base64 representation.
 */
export function generateMasterKeyBase64(): string {
  const raw = new Uint8Array(AES_KEY_BYTES);
  globalThis.crypto.getRandomValues(raw);
  return bytesToBase64(raw);
}

/**
 * Imports a Base64-encoded 32-byte master key into a Web Crypto CryptoKey.
 */
export async function importMasterKey(masterKeyBase64: string): Promise<CryptoKey> {
  const raw = base64ToBytes(masterKeyBase64.trim());
  if (raw.byteLength !== AES_KEY_BYTES) {
    throw new Error(`Invalid master key length: expected ${AES_KEY_BYTES} bytes, got ${raw.byteLength}`);
  }
  return getSubtle().importKey(
    'raw',
    raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer,
    { name: 'AES-GCM' },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Computes a deterministic, non-reversible SHA-256 fingerprint of the master key.
 * Safe to store on the server so devices can verify they share the exact same E2EE key
 * without ever transmitting the key itself.
 */
export async function computeKeyFingerprint(masterKeyBase64: string): Promise<string> {
  const raw = base64ToBytes(masterKeyBase64.trim());
  if (raw.byteLength !== AES_KEY_BYTES) {
    throw new Error(`Invalid master key length: expected ${AES_KEY_BYTES} bytes, got ${raw.byteLength}`);
  }
  // Domain separation prefix prevents raw hash reuse
  const prefix = new TextEncoder().encode('kairos-key-fingerprint-v1:');
  const combined = new Uint8Array(prefix.length + raw.length);
  combined.set(prefix, 0);
  combined.set(raw, prefix.length);
  const digest = await getSubtle().digest('SHA-256', combined);
  return bytesToHex(new Uint8Array(digest));
}

/**
 * Encrypts a UTF-8 string using AES-256-GCM into the Kairos v1 wire format.
 */
export async function encryptString(plaintext: string, key: CryptoKey): Promise<string> {
  const iv = new Uint8Array(AES_IV_BYTES);
  globalThis.crypto.getRandomValues(iv);
  const encoded = new TextEncoder().encode(plaintext);

  const cipherBuffer = await getSubtle().encrypt(
    { name: 'AES-GCM', iv, tagLength: AES_TAG_BYTES * 8 },
    key,
    encoded
  );

  const cipherBytes = new Uint8Array(cipherBuffer);
  const packet = new Uint8Array(1 + AES_IV_BYTES + cipherBytes.length);
  packet[0] = CRYPTO_VERSION_BYTE;
  packet.set(iv, 1);
  packet.set(cipherBytes, 1 + AES_IV_BYTES);

  return bytesToBase64(packet);
}

/**
 * Decrypts a Kairos v1 Base64 ciphertext back to a UTF-8 string.
 * Throws if version mismatches, data is truncated, key is wrong, or ciphertext was tampered with.
 */
export async function decryptString(ciphertextBase64: string, key: CryptoKey): Promise<string> {
  const packet = base64ToBytes(ciphertextBase64);
  const minLength = 1 + AES_IV_BYTES + AES_TAG_BYTES;
  if (packet.length < minLength) {
    throw new Error('Malformed encrypted payload: too short');
  }
  if (packet[0] !== CRYPTO_VERSION_BYTE) {
    throw new Error(`Unsupported crypto version byte: ${packet[0]}`);
  }

  const iv = packet.slice(1, 1 + AES_IV_BYTES);
  const cipherAndTag = packet.slice(1 + AES_IV_BYTES);

  const plainBuffer = await getSubtle().decrypt(
    { name: 'AES-GCM', iv, tagLength: AES_TAG_BYTES * 8 },
    key,
    cipherAndTag
  );

  return new TextDecoder().decode(plainBuffer);
}

export async function encryptJson<T>(data: T, key: CryptoKey): Promise<string> {
  return encryptString(JSON.stringify(data), key);
}

export async function decryptJson<T>(ciphertextBase64: string, key: CryptoKey): Promise<T> {
  const json = await decryptString(ciphertextBase64, key);
  return JSON.parse(json) as T;
}

/**
 * Encodes pairing data for QR code / manual transfer between PC and Android devices.
 */
export function encodePairingUri(payload: DevicePairingPayload): string {
  const json = JSON.stringify(payload);
  return `kairos://pair?d=${encodeURIComponent(bytesToBase64(new TextEncoder().encode(json)))}`;
}

/**
 * Parses a Kairos pairing URI scanned from a QR code.
 */
export function decodePairingUri(uri: string): DevicePairingPayload {
  const cleaned = uri.replace(/\s+/g, '');
  const idx = cleaned.indexOf('kairos://pair?d=');
  if (idx === -1) {
    throw new Error('Lien d’appairage invalide (doit commencer par kairos://pair?d=...)');
  }
  const encoded = decodeURIComponent(cleaned.slice(idx + 'kairos://pair?d='.length));
  const json = new TextDecoder().decode(base64ToBytes(encoded));
  const parsed = JSON.parse(json) as Partial<DevicePairingPayload>;
  if (
    parsed.v !== 1 ||
    typeof parsed.apiUrl !== 'string' ||
    typeof parsed.deviceId !== 'string' ||
    typeof parsed.deviceToken !== 'string' ||
    typeof parsed.masterKeyBase64 !== 'string'
  ) {
    throw new Error('Contenu du lien d’appairage incomplet.');
  }
  return parsed as DevicePairingPayload;
}

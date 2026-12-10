import { z } from 'zod';

export const platformSchema = z.enum(['windows', 'android', 'web']);

export const setupRequestSchema = z.object({
  password: z.string().min(8, 'Le mot de passe doit contenir au moins 8 caractères').max(128),
  keyFingerprint: z.string().regex(/^[0-9a-f]{64}$/i, 'Empreinte SHA-256 invalide'),
  deviceName: z.string().trim().min(1).max(64),
  platform: platformSchema,
  appVersion: z.string().max(32).optional(),
  encryptedSettings: z.string().min(16).max(500_000).optional(),
});

export const loginRequestSchema = z.object({
  password: z.string().min(1).max(128),
  deviceName: z.string().trim().min(1).max(64),
  platform: platformSchema,
  appVersion: z.string().max(32).optional(),
});

export const createDeviceSchema = z.object({
  name: z.string().trim().min(1).max(64),
  platform: platformSchema,
});

export const syncSessionItemSchema = z
  .object({
    clientEventId: z.string().trim().min(1).max(128),
    startedAt: z.string().datetime({ offset: true }),
    endedAt: z.string().datetime({ offset: true }),
    durationSec: z.number().int().min(0).max(86_400),
    encryptedPayload: z.string().min(20).max(32_768),
  })
  .refine((s) => Date.parse(s.endedAt) >= Date.parse(s.startedAt), {
    message: 'endedAt must be >= startedAt',
  });

export const syncBatchRequestSchema = z.object({
  appVersion: z.string().max(32).optional(),
  sessions: z.array(syncSessionItemSchema).max(500),
});

export const updateVaultSettingsSchema = z.object({
  encryptedSettings: z.string().min(20).max(500_000),
  expectedVersion: z.number().int().min(1).optional(),
});

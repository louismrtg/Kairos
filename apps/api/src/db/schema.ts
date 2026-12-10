import {
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

/**
 * Single-row personal vault configuration (id = 1).
 * Never stores the E2EE master key — only its non-reversible fingerprint and E2EE encrypted settings.
 */
export const vaultConfig = pgTable('vault_config', {
  id: integer('id').primaryKey().default(1),
  passwordHash: text('password_hash').notNull(),
  keyFingerprint: text('key_fingerprint').notNull(),
  encryptedSettings: text('encrypted_settings'),
  settingsVersion: integer('settings_version').notNull().default(1),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Registered user devices (Lenovo Legion, Samsung S21+, Tab S7+, etc.).
 */
export const devices = pgTable(
  'devices',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    platform: text('platform').notNull(), // 'windows' | 'android' | 'web'
    tokenHash: text('token_hash').notNull(),
    appVersion: text('app_version'),
    lastSyncAt: timestamp('last_sync_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
  },
  (table) => [uniqueIndex('uq_devices_token_hash').on(table.tokenHash)]
);

/**
 * End-to-end encrypted usage sessions.
 * Server sees ONLY timestamps, duration, deviceId, and opaque AES-256-GCM ciphertext.
 */
export const encryptedSessions = pgTable(
  'encrypted_sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    deviceId: uuid('device_id')
      .notNull()
      .references(() => devices.id, { onDelete: 'cascade' }),
    clientEventId: text('client_event_id').notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
    endedAt: timestamp('ended_at', { withTimezone: true }).notNull(),
    durationSec: integer('duration_sec').notNull(),
    encryptedPayload: text('encrypted_payload').notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('uq_sessions_device_event').on(table.deviceId, table.clientEventId),
    index('idx_sessions_started_at').on(table.startedAt),
    index('idx_sessions_ended_at').on(table.endedAt),
    index('idx_sessions_device_started').on(table.deviceId, table.startedAt),
  ]
);

/**
 * Lightweight sync audit log for device health diagnostics.
 */
export const syncLogs = pgTable(
  'sync_logs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    deviceId: uuid('device_id')
      .notNull()
      .references(() => devices.id, { onDelete: 'cascade' }),
    sessionsAccepted: integer('sessions_accepted').notNull().default(0),
    sessionsUpdated: integer('sessions_updated').notNull().default(0),
    sessionsDuplicate: integer('sessions_duplicate').notNull().default(0),
    syncedAt: timestamp('synced_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_sync_logs_device_time').on(table.deviceId, table.syncedAt)]
);

/**
 * Security audit log (failed logins, rejected tokens, device pairings, revocations).
 * Allows Kairos clients to alert the user immediately upon any suspicious activity.
 */
export const securityEvents = pgTable(
  'security_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    eventType: text('event_type').notNull(),
    severity: text('severity').notNull().default('info'), // 'info' | 'warning' | 'critical'
    deviceId: uuid('device_id').references(() => devices.id, { onDelete: 'set null' }),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    details: text('details'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_security_events_created').on(table.createdAt)]
);

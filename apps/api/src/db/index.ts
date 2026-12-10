import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import * as schema from './schema';

function createDb() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error('DATABASE_URL environment variable is not set.');
  }
  const sql = neon(url);
  return drizzle(sql, { schema });
}

let _db: ReturnType<typeof createDb> | null = null;

/**
 * Lazy DB initialization — safe during `next build` when env vars aren't injected yet.
 */
export function getDb() {
  if (!_db) {
    _db = createDb();
  }
  return _db;
}

export * from './schema';

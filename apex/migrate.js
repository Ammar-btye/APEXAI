import { loadEnv } from 'vite';
import { sql } from 'kysely';
import { getMigrations } from 'better-auth/db/migration';
import { authDatabase, authOptions, postgres } from './database.js';

const {DATABASE_URL_UNPOOLED:url} = loadEnv('production',process.cwd(),'DATABASE_URL');
if (!url || new URL(url).hostname.includes('-pooler.')) {
  throw new Error('Set DATABASE_URL_UNPOOLED to the direct Postgres connection from neon deploy.');
}
const db = postgres(url);
const dryRun = process.argv.includes('--dry-run');
const rollback = new Error('Dry run');
try {
  await db.transaction().execute(async tx=>{
    await sql`SELECT pg_advisory_xact_lock(hashtext('apexai.migrate'))`.execute(tx);
    const plan = await getMigrations({...authOptions,database:authDatabase(tx)});
    if (plan.unsafeChanges?.length) throw new Error('Review unsafe Better Auth schema changes before migrating');
    await plan.runMigrations();
    await sql`CREATE TABLE IF NOT EXISTS apexai.apex_driver (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES apexai."user"(id) ON DELETE CASCADE,
      name TEXT NOT NULL, device TEXT NOT NULL, pairing TEXT NOT NULL, history TEXT NOT NULL DEFAULT '[]'
    )`.execute(tx);
    await sql`CREATE UNIQUE INDEX IF NOT EXISTS apex_driver_identity
      ON apexai.apex_driver(owner,lower(name),device)`.execute(tx);
    await sql`CREATE TABLE IF NOT EXISTS apexai.apex_preferences (
      owner TEXT PRIMARY KEY REFERENCES apexai."user"(id) ON DELETE CASCADE,
      selected TEXT REFERENCES apexai.apex_driver(id) ON DELETE SET NULL, intensity INTEGER, voice INTEGER
    )`.execute(tx);
    if (dryRun) throw rollback;
  });
  console.log('Postgres migration complete. ApexAI account and driver tables are ready.');
} catch (error) {
  if (error !== rollback) throw error;
  console.log('Postgres migration validated and rolled back.');
} finally {
  await db.destroy();
}

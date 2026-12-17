import { loadEnv } from 'vite';
import { sql } from 'kysely';
import { getMigrations } from 'better-auth/db/migration';
import { authDatabase, postgresOptions, postgres } from './database.js';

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
    await sql`CREATE SCHEMA IF NOT EXISTS apexai`.execute(tx);
    await sql`DO $$ BEGIN
      IF to_regclass('apexai.accounts') IS NULL AND to_regclass('apexai.account') IS NOT NULL THEN
        ALTER TABLE apexai.account RENAME TO accounts;
      END IF;
    END $$`.execute(tx);
    const plan = await getMigrations({...postgresOptions,database:authDatabase(tx)});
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
    await sql`ALTER TABLE apexai.accounts
      ADD COLUMN IF NOT EXISTS driver_name text, ADD COLUMN IF NOT EXISTS email text`.execute(tx);
    await sql`UPDATE apexai.accounts a SET driver_name=u.name,email=u.email
      FROM apexai."user" u WHERE a."userId"=u.id AND
      (a.driver_name IS DISTINCT FROM u.name OR a.email IS DISTINCT FROM u.email)`.execute(tx);
    await sql`ALTER TABLE apexai.accounts ALTER COLUMN driver_name SET NOT NULL,
      ALTER COLUMN email SET NOT NULL, ALTER COLUMN email SET DEFAULT '',
      ALTER COLUMN driver_name SET DEFAULT ''`.execute(tx);
    await sql`CREATE OR REPLACE FUNCTION apexai.account_identity() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        SELECT name,email INTO NEW.driver_name,NEW.email FROM apexai."user" WHERE id=NEW."userId";
        RETURN NEW;
      END $$`.execute(tx);
    await sql`CREATE OR REPLACE TRIGGER account_identity BEFORE INSERT OR UPDATE ON apexai.accounts
      FOR EACH ROW EXECUTE FUNCTION apexai.account_identity()`.execute(tx);
    await sql`CREATE OR REPLACE FUNCTION apexai.sync_identity() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        UPDATE apexai.accounts SET driver_name=NEW.name,email=NEW.email WHERE "userId"=NEW.id;
        RETURN NEW;
      END $$`.execute(tx);
    await sql`CREATE OR REPLACE TRIGGER sync_identity AFTER UPDATE OF name,email ON apexai."user"
      FOR EACH ROW EXECUTE FUNCTION apexai.sync_identity()`.execute(tx);
    if (dryRun) throw rollback;
  });
  console.log('Postgres migration complete. ApexAI account and driver tables are ready.');
} catch (error) {
  if (error !== rollback) throw error;
  console.log('Postgres migration validated and rolled back.');
} finally {
  await db.destroy();
}

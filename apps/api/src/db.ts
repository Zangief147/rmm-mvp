import { readFile } from "node:fs/promises";
import { basename, resolve } from "node:path";
import type { Pool } from "pg";

async function tableExists(pool: Pool, tableName: string): Promise<boolean> {
  const result = await pool.query(
    "SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = $1",
    [tableName],
  );
  return Boolean(result.rows[0]);
}

async function runMigration(pool: Pool, path: string, baselineTable?: string): Promise<void> {
  const name = basename(path);
  await pool.query(
    "CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT, applied_at TIMESTAMPTZ)",
  );
  const applied = await pool.query("SELECT 1 FROM schema_migrations WHERE name = $1", [name]);
  if (applied.rows[0]) return;

  if (baselineTable && await tableExists(pool, baselineTable)) {
    await pool.query("INSERT INTO schema_migrations (name, applied_at) VALUES ($1, now())", [name]);
    return;
  }

  const sql = await readFile(path, "utf8");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(sql);
    await client.query("INSERT INTO schema_migrations (name, applied_at) VALUES ($1, now())", [name]);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function migrate(
  pool: Pool,
  schemaPath = process.env.SCHEMA_PATH ?? resolve(process.cwd(), "../../db/schema.sql"),
): Promise<void> {
  await runMigration(pool, schemaPath, "tenants");
}

export async function migrateAuditImmutable(
  pool: Pool,
  migrationPath = process.env.AUDIT_IMMUTABLE_PATH ?? resolve(process.cwd(), "../../db/audit_immutable.sql"),
): Promise<void> {
  await runMigration(pool, migrationPath);
}

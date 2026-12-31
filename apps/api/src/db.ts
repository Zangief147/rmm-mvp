import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { Pool } from "pg";

export async function migrate(
  pool: Pool,
  schemaPath = process.env.SCHEMA_PATH ?? resolve(process.cwd(), "../../db/schema.sql"),
): Promise<void> {
  const schema = await readFile(schemaPath, "utf8");
  await pool.query(schema);
}

import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { newDb } from "pg-mem";
import type { Pool } from "pg";
import { describe, expect, it } from "vitest";
import { migrate } from "../src/db.js";

describe("migrations", () => {
  it("marks an existing schema as applied", async () => {
    const memory = newDb();
    const { Pool: MemoryPool } = memory.adapters.createPg();
    const pool = new MemoryPool() as unknown as Pool;
    try {
      const schema = await readFile(resolve(process.cwd(), "../../db/schema.sql"), "utf8");
      await pool.query(schema);
      await migrate(pool);
      await migrate(pool);
      const result = await pool.query("SELECT name FROM schema_migrations");
      expect(result.rows).toEqual([{ name: "schema.sql" }]);
    } finally {
      await pool.end();
    }
  });
});

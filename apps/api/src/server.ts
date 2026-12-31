import { config } from "dotenv";
import { resolve } from "node:path";

config({ path: resolve(process.cwd(), "../../.env") });
config();
import pg from "pg";
import { buildApp } from "./app.js";
import { migrate, migrateAuditImmutable } from "./db.js";
import { bootstrap } from "./bootstrap.js";

const databaseUrl = process.env.DATABASE_URL;
const jwtSecret = process.env.JWT_SECRET;
if (!databaseUrl || !jwtSecret) {
  throw new Error("DATABASE_URL and JWT_SECRET are required");
}

const pool = new pg.Pool({ connectionString: databaseUrl });
await migrate(pool);
if (process.env.AUDIT_IMMUTABLE !== "false") await migrateAuditImmutable(pool);
await bootstrap(pool, {
  tenantName: process.env.BOOTSTRAP_TENANT_NAME,
  adminEmail: process.env.BOOTSTRAP_ADMIN_EMAIL?.toLowerCase(),
  adminPassword: process.env.BOOTSTRAP_ADMIN_PASSWORD,
  enrollmentToken: process.env.BOOTSTRAP_ENROLLMENT_TOKEN,
});

const app = await buildApp({ pool, jwtSecret, corsOrigin: process.env.CORS_ORIGIN });
const port = Number(process.env.PORT ?? 3001);
const host = process.env.HOST ?? "127.0.0.1";
await app.listen({ port, host });

async function shutdown(signal: string): Promise<void> {
  app.log.info({ signal }, "shutting down");
  await app.close();
  await pool.end();
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

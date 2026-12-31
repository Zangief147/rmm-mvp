import type { Pool } from "pg";
import { hashPassword, hashSecret, randomId } from "./security.js";

interface BootstrapConfig {
  tenantName?: string;
  adminEmail?: string;
  adminPassword?: string;
  enrollmentToken?: string;
}

export async function bootstrap(pool: Pool, config: BootstrapConfig): Promise<void> {
  if (!config.tenantName) return;
  let tenant = await pool.query<{ id: string }>(
    "SELECT id FROM tenants WHERE name = $1",
    [config.tenantName],
  );
  if (!tenant.rows[0]) {
    const id = randomId();
    await pool.query("INSERT INTO tenants (id, name) VALUES ($1, $2)", [id, config.tenantName]);
    tenant = { rows: [{ id }] } as typeof tenant;
  }
  const tenantId = tenant.rows[0].id;

  if (config.adminEmail && config.adminPassword) {
    const existing = await pool.query("SELECT id FROM users WHERE email = $1", [config.adminEmail]);
    if (!existing.rows[0]) {
      await pool.query(
        "INSERT INTO users (id, tenant_id, email, password_hash, role) VALUES ($1, $2, $3, $4, 'admin')",
        [randomId(), tenantId, config.adminEmail, await hashPassword(config.adminPassword)],
      );
    }
  }

  for (const rule of [
    { metric: "disk_percent", threshold: 90, offlineMinutes: null },
    { metric: "memory_percent", threshold: 95, offlineMinutes: null },
    { metric: "offline", threshold: null, offlineMinutes: 15 },
  ]) {
    await pool.query(
      `INSERT INTO alert_rules (id, tenant_id, metric, threshold, offline_minutes)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (tenant_id, metric) DO NOTHING`,
      [randomId(), tenantId, rule.metric, rule.threshold, rule.offlineMinutes],
    );
  }

  if (config.enrollmentToken) {
    const existing = await pool.query(
      "SELECT id FROM enrollment_tokens WHERE token_hash = $1",
      [hashSecret(config.enrollmentToken)],
    );
    if (!existing.rows[0]) {
      await pool.query(
        `INSERT INTO enrollment_tokens (id, tenant_id, token_hash, label, expires_at)
         VALUES ($1, $2, $3, 'bootstrap', now() + interval '7 days')`,
        [randomId(), tenantId, hashSecret(config.enrollmentToken)],
      );
    }
  }
}

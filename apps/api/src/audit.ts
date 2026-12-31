import type { Pool } from "pg";

interface AuditEntry {
  tenantId: string;
  actorType: string;
  actorId: string;
  action: string;
  deviceId?: string;
  jobId?: string;
  details?: Record<string, unknown>;
}

export async function audit(pool: Pool, entry: AuditEntry): Promise<void> {
  await pool.query(
    `INSERT INTO audit_log
      (tenant_id, actor_type, actor_id, action, device_id, job_id, details)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
    [
      entry.tenantId,
      entry.actorType,
      entry.actorId,
      entry.action,
      entry.deviceId ?? null,
      entry.jobId ?? null,
      JSON.stringify(entry.details ?? {}),
    ],
  );
}

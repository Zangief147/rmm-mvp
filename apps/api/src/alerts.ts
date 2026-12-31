import type { Pool } from "pg";
import { randomId } from "./security.js";

interface AlertRule {
  id: string;
  metric: "disk_percent" | "memory_percent" | "offline";
  threshold: string | number | null;
  offline_minutes: number | null;
  dedup_minutes: number;
}

interface DeviceRow {
  id: string;
  last_seen_at: Date;
}

interface TelemetryRow {
  device_id: string;
  disk_percent: string | number;
  memory_percent: string | number;
  recorded_at: Date;
}

export async function evaluateAlerts(pool: Pool, tenantId: string): Promise<void> {
  const [deviceResult, ruleResult, telemetryResult] = await Promise.all([
    pool.query<DeviceRow>(
      "SELECT id, last_seen_at FROM devices WHERE tenant_id = $1 AND status != 'revoked'",
      [tenantId],
    ),
    pool.query<AlertRule>(
      "SELECT id, metric, threshold, offline_minutes, dedup_minutes FROM alert_rules WHERE tenant_id = $1 AND enabled",
      [tenantId],
    ),
    pool.query<TelemetryRow>(
      `SELECT device_id, disk_percent, memory_percent, recorded_at
       FROM telemetry WHERE tenant_id = $1 ORDER BY recorded_at DESC`,
      [tenantId],
    ),
  ]);

  const latestTelemetry = new Map<string, TelemetryRow>();
  for (const row of telemetryResult.rows) {
    if (!latestTelemetry.has(row.device_id)) latestTelemetry.set(row.device_id, row);
  }

  for (const device of deviceResult.rows) {
    for (const rule of ruleResult.rows) {
      let triggered = false;
      let message = "device offline";
      if (rule.metric === "offline") {
        const offlineMinutes = rule.offline_minutes ?? 15;
        triggered = Date.now() - new Date(device.last_seen_at).getTime() > offlineMinutes * 60_000;
      } else {
        const telemetry = latestTelemetry.get(device.id);
        const value = telemetry ? Number(telemetry[rule.metric]) : Number.NaN;
        triggered = Number.isFinite(value) && value > Number(rule.threshold);
        message = `${rule.metric} above ${rule.threshold}: ${value}`;
      }
      if (!triggered) continue;
      const bucket = Math.floor(Date.now() / 1000 / (rule.dedup_minutes * 60));
      const dedupeKey = `${device.id}:${rule.id}:${bucket}`;
      await pool.query(
        `INSERT INTO alerts (id, tenant_id, device_id, rule_id, kind, message, dedupe_key)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (dedupe_key) DO NOTHING`,
        [randomId(), tenantId, device.id, rule.id, rule.metric, message, dedupeKey],
      );
    }
  }
}

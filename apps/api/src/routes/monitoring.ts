import type { FastifyPluginAsync } from "fastify";
import { requireUser } from "../auth.js";
import { audit } from "../audit.js";
import { evaluateAlerts } from "../alerts.js";
import { randomId } from "../security.js";
import type { RouteDeps } from "./deps.js";

export const monitoringRoutes: FastifyPluginAsync<RouteDeps> = async (app, { pool, jwtSecret }) => {
  app.get("/overview", { preHandler: requireUser(pool, jwtSecret) }, async (request) => {
    const tenantId = request.user!.tenant_id;
    await evaluateAlerts(pool, tenantId);
    const [devices, jobs, alerts] = await Promise.all([
      pool.query("SELECT count(*)::int AS count, count(*) FILTER (WHERE status = 'online')::int AS online FROM devices WHERE tenant_id = $1", [tenantId]),
      pool.query("SELECT count(*)::int AS count, count(*) FILTER (WHERE status IN ('queued', 'running'))::int AS active FROM jobs WHERE tenant_id = $1", [tenantId]),
      pool.query("SELECT count(*)::int AS count FROM alerts WHERE tenant_id = $1 AND resolved_at IS NULL", [tenantId]),
    ]);
    return {
      devices: devices.rows[0],
      jobs: jobs.rows[0],
      alerts: alerts.rows[0],
    };
  });

  app.get("/alerts", { preHandler: requireUser(pool, jwtSecret) }, async (request) => {
    await evaluateAlerts(pool, request.user!.tenant_id);
    const result = await pool.query(
      `SELECT a.*, d.hostname FROM alerts a JOIN devices d ON d.id = a.device_id
       WHERE a.tenant_id = $1 ORDER BY a.created_at DESC LIMIT 200`,
      [request.user!.tenant_id],
    );
    return result.rows;
  });

  app.post(
    "/alert-rules",
    {
      preHandler: requireUser(pool, jwtSecret, ["admin"]),
      schema: {
        body: {
          type: "object",
          required: ["metric"],
          additionalProperties: false,
          properties: {
            metric: { type: "string", enum: ["disk_percent", "memory_percent", "offline"] },
            threshold: { type: "number", minimum: 0, maximum: 100 },
            offline_minutes: { type: "integer", minimum: 1, maximum: 10080 },
            dedup_minutes: { type: "integer", minimum: 1, maximum: 10080, default: 60 },
            enabled: { type: "boolean", default: true },
          },
        },
      },
    },
    async (request, reply) => {
      const body = request.body as {
        metric: string;
        threshold?: number;
        offline_minutes?: number;
        dedup_minutes?: number;
        enabled?: boolean;
      };
      if (body.metric === "offline" && !body.offline_minutes) {
        return reply.code(400).send({ error: "offline_minutes_required" });
      }
      if (body.metric !== "offline" && body.threshold === undefined) {
        return reply.code(400).send({ error: "threshold_required" });
      }
      const result = await pool.query(
        `INSERT INTO alert_rules (id, tenant_id, metric, threshold, offline_minutes, dedup_minutes, enabled)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (tenant_id, metric) DO UPDATE SET
           threshold = EXCLUDED.threshold,
           offline_minutes = EXCLUDED.offline_minutes,
           dedup_minutes = EXCLUDED.dedup_minutes,
           enabled = EXCLUDED.enabled
         RETURNING *`,
        [
          randomId(),
          request.user!.tenant_id,
          body.metric,
          body.threshold ?? null,
          body.offline_minutes ?? null,
          body.dedup_minutes ?? 60,
          body.enabled ?? true,
        ],
      );
      await audit(pool, {
        tenantId: request.user!.tenant_id,
        actorType: "user",
        actorId: request.user!.id,
        action: "alert_rule.upserted",
        details: { rule_id: result.rows[0].id, metric: body.metric },
      });
      return result.rows[0];
    },
  );

  app.get("/audit", { preHandler: requireUser(pool, jwtSecret, ["admin"]) }, async (request) => {
    const result = await pool.query(
      `SELECT * FROM audit_log WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 200`,
      [request.user!.tenant_id],
    );
    return result.rows;
  });
};

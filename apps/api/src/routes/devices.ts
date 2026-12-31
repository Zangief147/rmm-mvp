import type { FastifyPluginAsync } from "fastify";
import { requireUser } from "../auth.js";
import { audit } from "../audit.js";
import { hashSecret, randomSecret } from "../security.js";
import type { RouteDeps } from "./deps.js";

const deviceParams = {
  type: "object",
  required: ["id"],
  additionalProperties: false,
  properties: { id: { type: "string", minLength: 1, maxLength: 128 } },
} as const;

export const deviceRoutes: FastifyPluginAsync<RouteDeps> = async (app, { pool, jwtSecret }) => {
  app.get("/devices", { preHandler: requireUser(pool, jwtSecret) }, async (request) => {
    const result = await pool.query(
      `SELECT d.id, d.hostname, d.os, d.os_version, d.arch, d.status, d.public_ip,
              d.last_seen_at, d.created_at, t.cpu_percent, t.memory_percent, t.disk_percent,
              t.uptime_seconds, t.recorded_at
       FROM devices d
       LEFT JOIN LATERAL (
         SELECT cpu_percent, memory_percent, disk_percent, uptime_seconds, recorded_at
         FROM telemetry WHERE device_id = d.id ORDER BY recorded_at DESC LIMIT 1
       ) t ON true
       WHERE d.tenant_id = $1
       ORDER BY d.created_at DESC`,
      [request.user!.tenant_id],
    );
    return result.rows;
  });

  app.post(
    "/devices/:id/revoke",
    {
      preHandler: requireUser(pool, jwtSecret, ["admin"]),
      schema: { params: deviceParams },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const result = await pool.query(
        `UPDATE devices SET status = 'revoked', revoked_at = now()
         WHERE id = $1 AND tenant_id = $2 AND status != 'revoked' RETURNING id`,
        [id, request.user!.tenant_id],
      );
      if (!result.rows[0]) return reply.code(404).send({ error: "device_not_found" });
      const cancelled = await pool.query(
        `UPDATE jobs SET status = 'rejected', finished_at = now(), updated_at = now()
         WHERE device_id = $1 AND tenant_id = $2 AND status IN ('queued', 'pending_approval')`,
        [id, request.user!.tenant_id],
      );
      await audit(pool, {
        tenantId: request.user!.tenant_id,
        actorType: "user",
        actorId: request.user!.id,
        action: "device.revoked",
        deviceId: id,
        details: { cancelled_jobs: cancelled.rowCount ?? 0 },
      });
      return { ok: true, cancelled_jobs: cancelled.rowCount ?? 0 };
    },
  );

  app.post(
    "/devices/:id/rotate-secret",
    {
      preHandler: requireUser(pool, jwtSecret, ["admin"]),
      schema: { params: deviceParams },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const secret = randomSecret();
      const result = await pool.query(
        `UPDATE devices SET device_secret_hash = $1, secret_rotated_at = now()
         WHERE id = $2 AND tenant_id = $3 AND status != 'revoked' RETURNING id`,
        [hashSecret(secret), id, request.user!.tenant_id],
      );
      if (!result.rows[0]) return reply.code(404).send({ error: "device_not_found" });
      await audit(pool, {
        tenantId: request.user!.tenant_id,
        actorType: "user",
        actorId: request.user!.id,
        action: "device.secret_rotated",
        deviceId: id,
      });
      return { device_secret: secret };
    },
  );
};

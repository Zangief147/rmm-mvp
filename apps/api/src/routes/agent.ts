import type { FastifyPluginAsync } from "fastify";
import { requireDevice } from "../auth.js";
import { audit } from "../audit.js";
import { evaluateAlerts } from "../alerts.js";
import type { JobResultInput, TelemetryInput } from "../types.js";
import type { RouteDeps } from "./deps.js";

const telemetryBody = {
  type: "object",
  required: [
    "hostname",
    "os",
    "os_version",
    "arch",
    "cpu_percent",
    "memory_percent",
    "disk_percent",
    "uptime_seconds",
    "services",
  ],
  additionalProperties: false,
  properties: {
    hostname: { type: "string", minLength: 1, maxLength: 255 },
    os: { type: "string", minLength: 1, maxLength: 100 },
    os_version: { type: "string", minLength: 1, maxLength: 100 },
    arch: { type: "string", minLength: 1, maxLength: 100 },
    cpu_percent: { type: "number", minimum: 0, maximum: 100 },
    memory_percent: { type: "number", minimum: 0, maximum: 100 },
    disk_percent: { type: "number", minimum: 0, maximum: 100 },
    uptime_seconds: { type: "integer", minimum: 0 },
    services: {
      type: "array",
      maxItems: 20,
      items: {
        type: "object",
        required: ["name", "status"],
        additionalProperties: false,
        properties: {
          name: { type: "string", minLength: 1, maxLength: 255 },
          status: { type: "string", minLength: 1, maxLength: 50 },
        },
      },
    },
  },
} as const;

export const agentRoutes: FastifyPluginAsync<RouteDeps> = async (app, { pool }) => {
  app.post(
    "/agent/heartbeat",
    {
      preHandler: requireDevice(pool),
      schema: { body: telemetryBody },
    },
    async (request, reply) => {
      const device = request.device!;
      const body = request.body as TelemetryInput;
      await pool.query(
        "UPDATE devices SET last_seen_at = now(), status = 'online' WHERE id = $1 AND tenant_id = $2",
        [device.id, device.tenant_id],
      );
      await pool.query(
        `INSERT INTO telemetry
          (tenant_id, device_id, cpu_percent, memory_percent, disk_percent, uptime_seconds, services)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
        [
          device.tenant_id,
          device.id,
          body.cpu_percent,
          body.memory_percent,
          body.disk_percent,
          body.uptime_seconds,
          JSON.stringify(body.services),
        ],
      );
      await evaluateAlerts(pool, device.tenant_id);
      return { ok: true };
    },
  );

  app.get("/agent/jobs", { preHandler: requireDevice(pool) }, async (request) => {
    const device = request.device!;
    const updated = await pool.query(
      `UPDATE jobs SET status = 'running', started_at = now(), updated_at = now()
       WHERE id = (
         SELECT id FROM jobs
         WHERE device_id = $1 AND tenant_id = $2 AND status = 'queued'
         ORDER BY created_at LIMIT 1
       ) AND status = 'queued'
       RETURNING *`,
      [device.id, device.tenant_id],
    );
    return { job: updated.rows[0] ?? null };
  });

  app.post(
    "/agent/jobs/:id/result",
    {
      preHandler: requireDevice(pool),
      schema: {
        params: {
          type: "object",
          required: ["id"],
          additionalProperties: false,
          properties: { id: { type: "string", minLength: 1, maxLength: 128 } },
        },
        body: {
          type: "object",
          required: ["status", "exit_code", "stdout", "stderr"],
          additionalProperties: false,
          properties: {
            status: { type: "string", enum: ["succeeded", "failed", "timed_out"] },
            exit_code: { type: "integer", nullable: true },
            stdout: { type: "string", maxLength: 65536 },
            stderr: { type: "string", maxLength: 65536 },
          },
        },
      },
    },
    async (request, reply) => {
      const device = request.device!;
      const { id } = request.params as { id: string };
      const body = request.body as JobResultInput;
      const result = await pool.query(
        `UPDATE jobs
         SET status = $1, exit_code = $2, stdout = $3, stderr = $4,
             finished_at = now(), updated_at = now()
         WHERE id = $5 AND device_id = $6 AND tenant_id = $7 AND status = 'running'
         RETURNING id`,
        [body.status, body.exit_code, body.stdout, body.stderr, id, device.id, device.tenant_id],
      );
      if (!result.rows[0]) return reply.code(409).send({ error: "job_not_running" });
      await audit(pool, {
        tenantId: device.tenant_id,
        actorType: "device",
        actorId: device.id,
        action: "job.finished",
        deviceId: device.id,
        jobId: id,
        details: { status: body.status, exit_code: body.exit_code },
      });
      return { ok: true };
    },
  );

};

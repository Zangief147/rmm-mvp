import type { FastifyPluginAsync } from "fastify";
import { requireUser } from "../auth.js";
import { audit } from "../audit.js";
import { randomId } from "../security.js";
import { OPERATIONS } from "../types.js";
import type { RouteDeps } from "./deps.js";

const highImpactOperations = new Set(["service.status", "script.run"]);

export const jobRoutes: FastifyPluginAsync<RouteDeps> = async (app, { pool, jwtSecret }) => {
  app.get(
    "/jobs",
    {
      preHandler: requireUser(pool, jwtSecret),
      schema: {
        querystring: {
          type: "object",
          additionalProperties: false,
          properties: {
            device_id: { type: "string", maxLength: 128 },
            status: { type: "string", maxLength: 32 },
            limit: { type: "integer", minimum: 1, maximum: 200, default: 100 },
          },
        },
      },
    },
    async (request) => {
      const query = request.query as { device_id?: string; status?: string; limit: number };
      const values: unknown[] = [request.user!.tenant_id];
      let filter = "";
      if (query.device_id) {
        values.push(query.device_id);
        filter += ` AND device_id = $${values.length}`;
      }
      if (query.status) {
        values.push(query.status);
        filter += ` AND status = $${values.length}`;
      }
      values.push(Math.min(query.limit ?? 100, 200));
      const result = await pool.query(
        `SELECT * FROM jobs WHERE tenant_id = $1${filter}
         ORDER BY created_at DESC LIMIT $${values.length}`,
        values,
      );
      return result.rows;
    },
  );

  app.post(
    "/devices/:id/jobs",
    {
      preHandler: requireUser(pool, jwtSecret, ["operator", "admin"]),
      schema: {
        params: {
          type: "object",
          required: ["id"],
          additionalProperties: false,
          properties: { id: { type: "string", minLength: 1, maxLength: 128 } },
        },
        body: {
          type: "object",
          required: ["operation"],
          additionalProperties: false,
          properties: {
            operation: { type: "string", enum: OPERATIONS },
            payload: { type: "object", maxProperties: 20, default: {} },
            timeout_ms: { type: "integer", minimum: 1000, maximum: 300000, default: 30000 },
            requires_approval: { type: "boolean", default: false },
          },
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = request.body as {
        operation: string;
        payload?: Record<string, unknown>;
        timeout_ms?: number;
        requires_approval?: boolean;
      };
      const device = await pool.query(
        "SELECT id FROM devices WHERE id = $1 AND tenant_id = $2 AND status != 'revoked'",
        [id, request.user!.tenant_id],
      );
      if (!device.rows[0]) return reply.code(404).send({ error: "device_not_found" });

      const requiresApproval = body.requires_approval === true || highImpactOperations.has(body.operation);
      const jobId = randomId();
      const status = requiresApproval ? "pending_approval" : "queued";
      await pool.query(
        `INSERT INTO jobs
          (id, tenant_id, device_id, created_by_user_id, operation, payload, status, requires_approval, timeout_ms)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9)`,
        [
          jobId,
          request.user!.tenant_id,
          id,
          request.user!.id,
          body.operation,
          JSON.stringify(body.payload ?? {}),
          status,
          requiresApproval,
          body.timeout_ms ?? 30000,
        ],
      );
      await audit(pool, {
        tenantId: request.user!.tenant_id,
        actorType: "user",
        actorId: request.user!.id,
        action: "job.created",
        deviceId: id,
        jobId,
        details: { operation: body.operation, requires_approval: requiresApproval },
      });
      return reply.code(201).send({ id: jobId, status });
    },
  );

  app.post(
    "/jobs/:id/approve",
    {
      preHandler: requireUser(pool, jwtSecret, ["admin"]),
      schema: {
        params: {
          type: "object",
          required: ["id"],
          additionalProperties: false,
          properties: { id: { type: "string", minLength: 1, maxLength: 128 } },
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const result = await pool.query(
        `UPDATE jobs SET status = 'queued', updated_at = now()
         WHERE id = $1 AND tenant_id = $2 AND status = 'pending_approval' RETURNING id, device_id`,
        [id, request.user!.tenant_id],
      );
      const job = result.rows[0];
      if (!job) return reply.code(409).send({ error: "job_not_pending_approval" });
      await audit(pool, {
        tenantId: request.user!.tenant_id,
        actorType: "user",
        actorId: request.user!.id,
        action: "job.approved",
        deviceId: job.device_id,
        jobId: id,
      });
      return { ok: true };
    },
  );
};

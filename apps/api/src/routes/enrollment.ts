import type { FastifyPluginAsync } from "fastify";
import { requireUser } from "../auth.js";
import { audit } from "../audit.js";
import { hashSecret, randomId, randomSecret } from "../security.js";
import type { RouteDeps } from "./deps.js";

export const enrollmentRoutes: FastifyPluginAsync<RouteDeps> = async (app, { pool, jwtSecret }) => {
  app.post(
    "/enrollment-tokens",
    {
      preHandler: requireUser(pool, jwtSecret, ["admin"]),
      schema: {
        body: {
          type: "object",
          required: ["label"],
          additionalProperties: false,
          properties: { label: { type: "string", minLength: 1, maxLength: 255 } },
        },
      },
    },
    async (request, reply) => {
      const user = request.user!;
      const { label } = request.body as { label: string };
      const rawToken = randomSecret();
      const id = randomId();
      await pool.query(
        `INSERT INTO enrollment_tokens (id, tenant_id, token_hash, label, expires_at)
         VALUES ($1, $2, $3, $4, now() + interval '7 days')`,
        [id, user.tenant_id, hashSecret(rawToken), label],
      );
      await audit(pool, {
        tenantId: user.tenant_id,
        actorType: "user",
        actorId: user.id,
        action: "enrollment_token.created",
        details: { token_id: id },
      });
      return reply.code(201).send({ id, token: rawToken, expires_in_seconds: 604800 });
    },
  );

  app.post(
    "/enrollment-tokens/:id/revoke",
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
        `UPDATE enrollment_tokens SET revoked_at = now()
         WHERE id = $1 AND tenant_id = $2 AND revoked_at IS NULL RETURNING id`,
        [id, request.user!.tenant_id],
      );
      if (!result.rows[0]) return reply.code(404).send({ error: "enrollment_token_not_found" });
      await audit(pool, {
        tenantId: request.user!.tenant_id,
        actorType: "user",
        actorId: request.user!.id,
        action: "enrollment_token.revoked",
        details: { token_id: id },
      });
      return { ok: true };
    },
  );

  app.post(
    "/enroll",
    {
      schema: {
        body: {
          type: "object",
          required: ["token", "hostname", "os", "os_version", "arch"],
          additionalProperties: false,
          properties: {
            token: { type: "string", minLength: 20, maxLength: 256 },
            hostname: { type: "string", minLength: 1, maxLength: 255 },
            os: { type: "string", minLength: 1, maxLength: 100 },
            os_version: { type: "string", minLength: 1, maxLength: 100 },
            arch: { type: "string", minLength: 1, maxLength: 100 },
          },
        },
      },
    },
    async (request, reply) => {
      const body = request.body as {
        token: string;
        hostname: string;
        os: string;
        os_version: string;
        arch: string;
      };
      const tokenResult = await pool.query<{ id: string; tenant_id: string }>(
        `SELECT id, tenant_id FROM enrollment_tokens
         WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > now()`,
        [hashSecret(body.token)],
      );
      const enrollmentToken = tokenResult.rows[0];
      if (!enrollmentToken) return reply.code(401).send({ error: "invalid_enrollment_token" });

      const deviceId = randomId();
      const deviceSecret = randomSecret();
      await pool.query(
        `INSERT INTO devices
          (id, tenant_id, enrollment_token_id, hostname, os, os_version, arch, public_ip, status, device_secret_hash)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'online', $9)`,
        [
          deviceId,
          enrollmentToken.tenant_id,
          enrollmentToken.id,
          body.hostname,
          body.os,
          body.os_version,
          body.arch,
          request.ip,
          hashSecret(deviceSecret),
        ],
      );
      await audit(pool, {
        tenantId: enrollmentToken.tenant_id,
        actorType: "enrollment_token",
        actorId: enrollmentToken.id,
        action: "device.enrolled",
        deviceId,
        details: { hostname: body.hostname, os: body.os },
      });
      return reply.code(201).send({ device_id: deviceId, device_secret: deviceSecret });
    },
  );
};

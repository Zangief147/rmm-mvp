import type { FastifyPluginAsync } from "fastify";
import { requireUser } from "../auth.js";
import { audit } from "../audit.js";
import { hashPassword, randomId } from "../security.js";
import type { RouteDeps } from "./deps.js";

export const userRoutes: FastifyPluginAsync<RouteDeps> = async (app, { pool, jwtSecret }) => {
  app.get("/users", { preHandler: requireUser(pool, jwtSecret, ["admin"]) }, async (request) => {
    const result = await pool.query(
      `SELECT id, tenant_id, email, role, created_at
       FROM users WHERE tenant_id = $1 ORDER BY created_at`,
      [request.user!.tenant_id],
    );
    return result.rows;
  });

  app.post(
    "/users",
    {
      preHandler: requireUser(pool, jwtSecret, ["admin"]),
      schema: {
        body: {
          type: "object",
          required: ["email", "password", "role"],
          additionalProperties: false,
          properties: {
            email: { type: "string", format: "email", maxLength: 254 },
            password: { type: "string", minLength: 8, maxLength: 256 },
            role: { type: "string", enum: ["admin", "operator", "viewer"] },
          },
        },
      },
    },
    async (request, reply) => {
      const actor = request.user!;
      const body = request.body as { email: string; password: string; role: "admin" | "operator" | "viewer" };
      const email = body.email.toLowerCase();
      const existing = await pool.query("SELECT id FROM users WHERE email = $1", [email]);
      if (existing.rows[0]) return reply.code(409).send({ error: "user_already_exists" });
      const result = await pool.query(
        `INSERT INTO users (id, tenant_id, email, password_hash, role)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (email) DO NOTHING
         RETURNING id, tenant_id, email, role, created_at`,
        [randomId(), actor.tenant_id, email, await hashPassword(body.password), body.role],
      );
      const user = result.rows[0];
      if (!user) return reply.code(409).send({ error: "user_already_exists" });
      await audit(pool, {
        tenantId: actor.tenant_id,
        actorType: "user",
        actorId: actor.id,
        action: "user.created",
        details: { user_id: user.id, role: user.role },
      });
      return reply.code(201).send(user);
    },
  );
};

import type { FastifyPluginAsync } from "fastify";
import { requireUser } from "../auth.js";
import { audit } from "../audit.js";
import { signUserToken, verifyPassword } from "../security.js";
import type { AuthUser } from "../types.js";
import type { RouteDeps } from "./deps.js";

export const authRoutes: FastifyPluginAsync<RouteDeps> = async (app, { pool, jwtSecret }) => {
  app.post(
    "/auth/login",
    {
      schema: {
        body: {
          type: "object",
          required: ["email", "password"],
          additionalProperties: false,
          properties: {
            email: { type: "string", format: "email", maxLength: 254 },
            password: { type: "string", minLength: 8, maxLength: 256 },
          },
        },
      },
    },
    async (request, reply) => {
      const { email, password } = request.body as { email: string; password: string };
      const result = await pool.query<AuthUser & { password_hash: string }>(
        "SELECT id, tenant_id, email, role, password_hash FROM users WHERE email = $1",
        [email.toLowerCase()],
      );
      const user = result.rows[0];
      if (!user || !(await verifyPassword(password, user.password_hash))) {
        return reply.code(401).send({ error: "invalid_credentials" });
      }
      await audit(pool, {
        tenantId: user.tenant_id,
        actorType: "user",
        actorId: user.id,
        action: "auth.login",
      });
      return {
        token: signUserToken(user, jwtSecret),
        user: { id: user.id, tenant_id: user.tenant_id, email: user.email, role: user.role },
      };
    },
  );

  app.get("/me", { preHandler: requireUser(pool, jwtSecret) }, async (request) => request.user);
};

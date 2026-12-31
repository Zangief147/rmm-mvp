import type { FastifyReply, FastifyRequest } from "fastify";
import type { Pool } from "pg";
import { hashSecret, verifyUserToken } from "./security.js";
import type { AuthUser, DeviceAuth, Role } from "./types.js";

declare module "fastify" {
  interface FastifyRequest {
    user?: AuthUser;
    device?: DeviceAuth;
  }
}

function bearerToken(request: FastifyRequest): string | null {
  const header = request.headers.authorization;
  if (!header?.startsWith("Bearer ")) return null;
  return header.slice("Bearer ".length);
}

function unauthorized(reply: FastifyReply) {
  return reply.code(401).send({ error: "unauthorized" });
}

export function requireUser(pool: Pool, jwtSecret: string, roles?: Role[]) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const token = bearerToken(request);
    if (!token) return unauthorized(reply);
    const payload = verifyUserToken(token, jwtSecret);
    if (!payload) return unauthorized(reply);
    const result = await pool.query<AuthUser>(
      "SELECT id, tenant_id, email, role FROM users WHERE id = $1 AND tenant_id = $2",
      [payload.sub, payload.tenant_id],
    );
    const user = result.rows[0];
    if (!user) return unauthorized(reply);
    if (roles && !roles.includes(user.role)) {
      return reply.code(403).send({ error: "forbidden" });
    }
    request.user = user;
  };
}

export function requireDevice(pool: Pool) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const token = bearerToken(request);
    if (!token) return unauthorized(reply);
    const result = await pool.query<DeviceAuth & { status: string }>(
      "SELECT id, tenant_id, status FROM devices WHERE device_secret_hash = $1",
      [hashSecret(token)],
    );
    const device = result.rows[0];
    if (!device || device.status === "revoked") return unauthorized(reply);
    request.device = { id: device.id, tenant_id: device.tenant_id };
  };
}

import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import Fastify, { type FastifyError, type FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { agentRoutes } from "./routes/agent.js";
import { authRoutes } from "./routes/auth.js";
import { deviceRoutes } from "./routes/devices.js";
import { enrollmentRoutes } from "./routes/enrollment.js";
import { jobRoutes } from "./routes/jobs.js";
import { monitoringRoutes } from "./routes/monitoring.js";

export interface AppOptions {
  pool: Pool;
  jwtSecret: string;
  corsOrigin?: string;
  logger?: boolean;
}

export async function buildApp(options: AppOptions): Promise<FastifyInstance> {
  const app = Fastify({
    logger: options.logger ?? process.env.NODE_ENV !== "test",
    bodyLimit: 131072,
  });
  await app.register(cors, {
    origin: options.corsOrigin?.split(",") ?? ["http://localhost:3000"],
  });
  await app.register(rateLimit, {
    global: true,
    max: 120,
    timeWindow: "1 minute",
  });

  const deps = { pool: options.pool, jwtSecret: options.jwtSecret };
  await app.register(authRoutes, { prefix: "/v1", ...deps });
  await app.register(enrollmentRoutes, { prefix: "/v1", ...deps });
  await app.register(deviceRoutes, { prefix: "/v1", ...deps });
  await app.register(jobRoutes, { prefix: "/v1", ...deps });
  await app.register(agentRoutes, { prefix: "/v1", ...deps });
  await app.register(monitoringRoutes, { prefix: "/v1", ...deps });

  app.get("/health", async () => ({ status: "ok" }));
  app.setErrorHandler((error: FastifyError, _request, reply) => {
    if (error.validation) {
      return reply.code(400).send({ error: "validation_failed", details: error.validation });
    }
    requestLog(error);
    return reply.code(500).send({ error: "internal_error" });
  });
  return app;
}

function requestLog(error: Error): void {
  if (process.env.NODE_ENV !== "test") console.error(error);
}

import { newDb } from "pg-mem";
import type { Pool } from "pg";
import { afterEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { bootstrap } from "../src/bootstrap.js";
import { migrate } from "../src/db.js";
import { hashPassword, randomId } from "../src/security.js";

const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

async function context(): Promise<{ app: Awaited<ReturnType<typeof buildApp>>; pool: Pool }> {
  const memory = newDb();
  const { Pool: MemoryPool } = memory.adapters.createPg();
  const pool = new MemoryPool() as unknown as Pool;
  await migrate(pool);
  await migrate(pool);
  await bootstrap(pool, {
    tenantName: "Test Tenant",
    adminEmail: "admin@example.com",
    adminPassword: "test-password-123",
    enrollmentToken: "test-enrollment-token-1234567890",
  });
  const app = await buildApp({ pool, jwtSecret: "test-jwt-secret", logger: false });
  cleanups.push(async () => {
    await app.close();
    await pool.end();
  });
  return { app, pool };
}

async function login(app: Awaited<ReturnType<typeof buildApp>>, email = "admin@example.com", password = "test-password-123") {
  const response = await app.inject({
    method: "POST",
    url: "/v1/auth/login",
    payload: { email, password },
  });
  expect(response.statusCode).toBe(200);
  return response.json().token as string;
}

async function enroll(app: Awaited<ReturnType<typeof buildApp>>) {
  const response = await app.inject({
    method: "POST",
    url: "/v1/enroll",
    payload: {
      token: "test-enrollment-token-1234567890",
      hostname: "test-host",
      os: "linux",
      os_version: "1",
      arch: "amd64",
    },
  });
  expect(response.statusCode).toBe(201);
  return response.json() as { device_id: string; device_secret: string };
}

async function heartbeat(app: Awaited<ReturnType<typeof buildApp>>, secret: string, diskPercent = 42) {
  const response = await app.inject({
    method: "POST",
    url: "/v1/agent/heartbeat",
    headers: { authorization: `Bearer ${secret}` },
    payload: {
      hostname: "test-host",
      os: "linux",
      os_version: "1",
      arch: "amd64",
      cpu_percent: 20,
      memory_percent: 40,
      disk_percent: diskPercent,
      uptime_seconds: 100,
      services: [{ name: "mock", status: "running" }],
    },
  });
  expect(response.statusCode).toBe(200);
}

describe("control plane", () => {
  it("runs enrollment, telemetry, job execution and audit", async () => {
    const { app } = await context();
    const token = await login(app);
    const device = await enroll(app);
    await heartbeat(app, device.device_secret);

    const created = await app.inject({
      method: "POST",
      url: `/v1/devices/${device.device_id}/jobs`,
      headers: { authorization: `Bearer ${token}` },
      payload: { operation: "disk.check", payload: { warning_percent: 90 } },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json().status).toBe("queued");
    const jobId = created.json().id as string;

    const polled = await app.inject({
      method: "GET",
      url: "/v1/agent/jobs",
      headers: { authorization: `Bearer ${device.device_secret}` },
    });
    expect(polled.statusCode).toBe(200);
    expect(polled.json().job.id).toBe(jobId);
    expect(polled.json().job.status).toBe("running");

    const finished = await app.inject({
      method: "POST",
      url: `/v1/agent/jobs/${jobId}/result`,
      headers: { authorization: `Bearer ${device.device_secret}` },
      payload: { status: "succeeded", exit_code: 0, stdout: "{\"disk_percent\":42}", stderr: "" },
    });
    expect(finished.statusCode).toBe(200);

    const jobs = await app.inject({ method: "GET", url: "/v1/jobs", headers: { authorization: `Bearer ${token}` } });
    expect(jobs.json()[0].status).toBe("succeeded");
    const audit = await app.inject({ method: "GET", url: "/v1/audit", headers: { authorization: `Bearer ${token}` } });
    const actions = audit.json().map((entry: { action: string }) => entry.action);
    expect(actions).toEqual(expect.arrayContaining(["device.enrolled", "job.created", "job.finished"]));
  });

  it("requires approval for high impact jobs and enforces RBAC", async () => {
    const { app } = await context();
    const adminToken = await login(app);
    const device = await enroll(app);
    const created = await app.inject({
      method: "POST",
      url: `/v1/devices/${device.device_id}/jobs`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { operation: "script.run", payload: { script: "disk-check" } },
    });
    expect(created.json().status).toBe("pending_approval");
    const jobId = created.json().id as string;

    const approved = await app.inject({
      method: "POST",
      url: `/v1/jobs/${jobId}/approve`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(approved.statusCode).toBe(200);

    const createdViewer = await app.inject({
      method: "POST",
      url: "/v1/users",
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { email: "viewer@example.com", password: "viewer-password-123", role: "viewer" },
    });
    expect(createdViewer.statusCode).toBe(201);
    const duplicateViewer = await app.inject({
      method: "POST",
      url: "/v1/users",
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { email: "viewer@example.com", password: "viewer-password-123", role: "viewer" },
    });
    expect(duplicateViewer.statusCode).toBe(409);
    const viewerToken = await login(app, "viewer@example.com", "viewer-password-123");
    const forbidden = await app.inject({
      method: "POST",
      url: `/v1/devices/${device.device_id}/jobs`,
      headers: { authorization: `Bearer ${viewerToken}` },
      payload: { operation: "disk.check" },
    });
    expect(forbidden.statusCode).toBe(403);
  });

  it("does not cross tenant boundaries", async () => {
    const { app, pool } = await context();
    const device = await enroll(app);
    const otherTenantId = randomId();
    await pool.query("INSERT INTO tenants (id, name) VALUES ($1, 'Other Tenant')", [otherTenantId]);
    await pool.query(
      "INSERT INTO users (id, tenant_id, email, password_hash, role) VALUES ($1, $2, $3, $4, 'admin')",
      [randomId(), otherTenantId, "other@example.com", await hashPassword("other-password-123")],
    );
    const otherToken = await login(app, "other@example.com", "other-password-123");
    const response = await app.inject({
      method: "POST",
      url: `/v1/devices/${device.device_id}/jobs`,
      headers: { authorization: `Bearer ${otherToken}` },
      payload: { operation: "disk.check" },
    });
    expect(response.statusCode).toBe(404);
  });

  it("revokes enrollment tokens", async () => {
    const { app } = await context();
    const token = await login(app);
    const created = await app.inject({
      method: "POST",
      url: "/v1/enrollment-tokens",
      headers: { authorization: `Bearer ${token}` },
      payload: { label: "temporary" },
    });
    expect(created.statusCode).toBe(201);
    const { id, token: enrollmentToken } = created.json();

    const revoked = await app.inject({
      method: "POST",
      url: `/v1/enrollment-tokens/${id}/revoke`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(revoked.statusCode).toBe(200);
    const enrollment = await app.inject({
      method: "POST",
      url: "/v1/enroll",
      payload: {
        token: enrollmentToken,
        hostname: "revoked-host",
        os: "linux",
        os_version: "1",
        arch: "amd64",
      },
    });
    expect(enrollment.statusCode).toBe(401);
  });

  it("rejects queued jobs when a device is revoked", async () => {
    const { app } = await context();
    const token = await login(app);
    const device = await enroll(app);
    const created = await app.inject({
      method: "POST",
      url: `/v1/devices/${device.device_id}/jobs`,
      headers: { authorization: `Bearer ${token}` },
      payload: { operation: "disk.check" },
    });
    expect(created.json().status).toBe("queued");

    const revoked = await app.inject({
      method: "POST",
      url: `/v1/devices/${device.device_id}/revoke`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(revoked.statusCode).toBe(200);
    expect(revoked.json().cancelled_jobs).toBe(1);
    const jobs = await app.inject({
      method: "GET",
      url: "/v1/jobs?status=rejected",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(jobs.json()[0].status).toBe("rejected");
    const poll = await app.inject({
      method: "GET",
      url: "/v1/agent/jobs",
      headers: { authorization: `Bearer ${device.device_secret}` },
    });
    expect(poll.statusCode).toBe(401);
  });
});

"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:3001/v1";

type Device = {
  id: string;
  hostname: string;
  os: string;
  status: string;
  cpu_percent?: number;
  memory_percent?: number;
  disk_percent?: number;
  last_seen_at: string;
};

type Job = {
  id: string;
  device_id: string;
  operation: string;
  status: string;
  requires_approval: boolean;
  stdout?: string;
  stderr?: string;
  created_at: string;
};

type Alert = { id: string; kind: string; message: string; hostname: string; created_at: string };
type Overview = { devices: { count: number; online: number }; jobs: { count: number; active: number }; alerts: { count: number } };

async function api(path: string, token: string, init?: RequestInit) {
  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...init?.headers,
    },
  });
  if (!response.ok) throw new Error(`${response.status}: ${await response.text()}`);
  return response.json();
}

export default function Home() {
  const [token, setToken] = useState("");
  const [email, setEmail] = useState("admin@example.com");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("");
  const [devices, setDevices] = useState<Device[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [deviceId, setDeviceId] = useState("");
  const [operation, setOperation] = useState("disk.check");
  const [payload, setPayload] = useState("{}");
  const [error, setError] = useState("");
  const [selectedJob, setSelectedJob] = useState<Job | null>(null);

  const loadData = useCallback(async () => {
    if (!token) return;
    try {
      const [deviceData, jobData, alertData, overviewData] = await Promise.all([
        api("/devices", token),
        api("/jobs?limit=100", token),
        api("/alerts", token),
        api("/overview", token),
      ]);
      setDevices(deviceData);
      setJobs(jobData);
      setAlerts(alertData);
      setOverview(overviewData);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "request failed");
    }
  }, [token]);

  useEffect(() => {
    if (!token) return;
    void loadData();
    const timer = setInterval(() => void loadData(), 10000);
    return () => clearInterval(timer);
  }, [token, loadData]);

  async function login(event: FormEvent) {
    event.preventDefault();
    try {
      const response = await fetch(`${API_URL}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "login failed");
      setToken(data.token);
      setRole(data.user.role);
      setPassword("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "login failed");
    }
  }

  async function createJob(event: FormEvent) {
    event.preventDefault();
    try {
      await api(`/devices/${deviceId}/jobs`, token, {
        method: "POST",
        body: JSON.stringify({ operation, payload: JSON.parse(payload) }),
      });
      await loadData();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "job failed");
    }
  }

  async function approve(job: Job) {
    try {
      await api(`/jobs/${job.id}/approve`, token, { method: "POST" });
      await loadData();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "approval failed");
    }
  }

  if (!token) {
    return (
      <main>
        <h1>RMM Console</h1>
        <form className="card grid" onSubmit={login}>
          <label>Email<input value={email} onChange={(event) => setEmail(event.target.value)} type="email" required /></label>
          <label>Password<input value={password} onChange={(event) => setPassword(event.target.value)} type="password" required /></label>
          <button type="submit">Sign in</button>
        </form>
        {error && <p className="error">{error}</p>}
      </main>
    );
  }

  return (
    <main>
      <div className="row">
        <h1>RMM Console</h1>
        <span className="badge">{role}</span>
        <button className="secondary" onClick={() => setToken("")}>Sign out</button>
        <button className="secondary" onClick={() => void loadData()}>Refresh</button>
      </div>
      {error && <p className="error">{error}</p>}
      {overview && (
        <div className="grid">
          <div className="card">Devices<br /><strong>{overview.devices.online}/{overview.devices.count} online</strong></div>
          <div className="card">Active jobs<br /><strong>{overview.jobs.active}/{overview.jobs.count}</strong></div>
          <div className="card">Open alerts<br /><strong>{overview.alerts.count}</strong></div>
        </div>
      )}

      <section className="card">
        <h2>Run operation</h2>
        <form className="grid" onSubmit={createJob}>
          <label>Device
            <select value={deviceId} onChange={(event) => setDeviceId(event.target.value)} required>
              <option value="">Select</option>
              {devices.map((device) => <option key={device.id} value={device.id}>{device.hostname}</option>)}
            </select>
          </label>
          <label>Operation
            <select value={operation} onChange={(event) => setOperation(event.target.value)}>
              <option value="system.info">system.info</option>
              <option value="disk.check">disk.check</option>
              <option value="mock.echo">mock.echo</option>
              <option value="service.status">service.status</option>
              <option value="script.run">script.run</option>
            </select>
          </label>
          <label>Payload JSON<textarea value={payload} onChange={(event) => setPayload(event.target.value)} rows={3} /></label>
          <button type="submit" disabled={!deviceId}>Create job</button>
        </form>
        <p className="muted">service.status and script.run require admin approval. The MVP agent executes them only in mock mode.</p>
      </section>

      <section className="card">
        <h2>Devices</h2>
        <table>
          <thead><tr><th>Hostname</th><th>OS</th><th>Status</th><th>CPU</th><th>RAM</th><th>Disk</th></tr></thead>
          <tbody>{devices.map((device) => <tr key={device.id}><td>{device.hostname}</td><td>{device.os}</td><td>{device.status}</td><td>{device.cpu_percent ?? "-"}</td><td>{device.memory_percent ?? "-"}</td><td>{device.disk_percent ?? "-"}</td></tr>)}</tbody>
        </table>
      </section>

      <section className="card">
        <h2>Jobs</h2>
        <table>
          <thead><tr><th>Operation</th><th>Device</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>{jobs.map((job) => <tr key={job.id}><td>{job.operation}</td><td>{job.device_id}</td><td>{job.status}</td><td className="row">
            {job.status === "pending_approval" && role === "admin" && <button onClick={() => void approve(job)}>Approve</button>}
            <button className="secondary" onClick={() => setSelectedJob(job)}>Output</button>
          </td></tr>)}</tbody>
        </table>
        {selectedJob && <pre>{selectedJob.stdout || selectedJob.stderr || "No output yet"}</pre>}
      </section>

      <section className="card">
        <h2>Alerts</h2>
        {alerts.map((alert) => <p key={alert.id}><span className="badge">{alert.kind}</span> {alert.hostname}: {alert.message}</p>)}
      </section>
    </main>
  );
}

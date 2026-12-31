export const OPERATIONS = [
  "system.info",
  "disk.check",
  "mock.echo",
  "service.status",
  "script.run",
] as const;

export type Operation = (typeof OPERATIONS)[number];
export type Role = "admin" | "operator" | "viewer";

export interface AuthUser {
  id: string;
  tenant_id: string;
  email: string;
  role: Role;
}

export interface DeviceAuth {
  id: string;
  tenant_id: string;
}

export interface TelemetryInput {
  hostname: string;
  os: string;
  os_version: string;
  arch: string;
  cpu_percent: number;
  memory_percent: number;
  disk_percent: number;
  uptime_seconds: number;
  services: Array<{ name: string; status: string }>;
}

export interface JobResultInput {
  status: "succeeded" | "failed" | "timed_out";
  exit_code: number | null;
  stdout: string;
  stderr: string;
}

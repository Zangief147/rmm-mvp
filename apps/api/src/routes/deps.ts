import type { Pool } from "pg";

export interface RouteDeps {
  pool: Pool;
  jwtSecret: string;
}

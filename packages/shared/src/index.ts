export interface HealthResponse {
  status: "ok" | "degraded";
  checks: { database: "up" | "down" };
}

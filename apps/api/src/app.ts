import Fastify from "fastify";
import cors from "@fastify/cors";
import type { HealthResponse } from "@devlens/shared";
import type { Db } from "./db.js";

// buildApp takes its dependencies as arguments so tests can inject fakes.
export async function buildApp(deps: { db: Db }) {
  const app = Fastify({ logger: process.env.NODE_ENV !== "test" });
  await app.register(cors, { origin: true });

  app.get("/health", async (_req, reply) => {
    const dbUp = await deps.db.ping();
    const body: HealthResponse = {
      status: dbUp ? "ok" : "degraded",
      checks: { database: dbUp ? "up" : "down" },
    };
    return reply.code(dbUp ? 200 : 503).send(body);
  });

  return app;
}

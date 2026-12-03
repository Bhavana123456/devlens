import { describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";

const fakeDb = (up: boolean) => ({ ping: async () => up, close: async () => {} });

describe("GET /health", () => {
  it("returns 200 when the database is reachable", async () => {
    const app = await buildApp({ db: fakeDb(true) });
    const res = await app.inject({ method: "GET", url: "/health" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: "ok", checks: { database: "up" } });
  });

  it("returns 503 (degraded) when the database is down", async () => {
    const app = await buildApp({ db: fakeDb(false) });
    const res = await app.inject({ method: "GET", url: "/health" });
    expect(res.statusCode).toBe(503);
    expect(res.json().status).toBe("degraded");
  });
});

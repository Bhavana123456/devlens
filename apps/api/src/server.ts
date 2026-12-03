import { buildApp } from "./app.js";
import { createDb } from "./db.js";

const db = createDb(process.env.DATABASE_URL ?? "");
const app = await buildApp({ db });

const shutdown = async () => {
  await app.close();
  await db.close();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

await app.listen({ port: Number(process.env.API_PORT ?? 3001), host: "0.0.0.0" });

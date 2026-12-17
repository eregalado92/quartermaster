import express from "express";
import helmet from "helmet";
import { prisma } from "./db.js";

export function createApp() {
  const app = express();

  app.disable("x-powered-by");
  app.use(helmet());
  app.use(express.json({ limit: "100kb" }));

  app.get("/health", async (_req, res) => {
    const started = Date.now();
    let database: "up" | "down" = "up";
    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch {
      database = "down";
    }
    res.status(database === "up" ? 200 : 503).json({
      status: database === "up" ? "ok" : "degraded",
      service: "quartermaster",
      time: new Date().toISOString(),
      uptime: Math.round(process.uptime()),
      checks: { database, latencyMs: Date.now() - started },
    });
  });

  app.use((_req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  return app;
}

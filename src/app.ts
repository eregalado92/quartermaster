import cors from "cors";
import express from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import { prisma } from "./db.js";
import { docsRouter } from "./docs/router.js";
import { errorHandler } from "./errors.js";
import { adminRouter } from "./routes/admin.js";
import { authRouter } from "./routes/auth.js";
import { catalogRouter } from "./routes/catalog.js";
import { ordersRouter } from "./routes/orders.js";
import { reviewsRouter } from "./routes/reviews.js";

type AppOptions = { rateLimits?: boolean };

const tooMany = { error: "Too many requests. Try again later." };

export function createApp({
  rateLimits = process.env.NODE_ENV !== "test",
}: AppOptions = {}) {
  const app = express();

  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use(helmet());
  app.use(
    cors({
      origin: (process.env.CORS_ORIGINS ?? "http://localhost:5173")
        .split(",")
        .map((o) => o.trim()),
    }),
  );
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

  app.use(docsRouter);

  if (rateLimits) {
    app.use(
      rateLimit({
        windowMs: 60_000,
        limit: 120,
        standardHeaders: "draft-8",
        legacyHeaders: false,
        message: tooMany,
      }),
    );
    app.use(
      ["/auth/login", "/auth/register"],
      rateLimit({
        windowMs: 15 * 60_000,
        limit: 10,
        standardHeaders: "draft-8",
        legacyHeaders: false,
        message: tooMany,
      }),
    );
  }

  app.use("/auth", authRouter);
  app.use(catalogRouter);
  app.use("/orders", ordersRouter);
  app.use(reviewsRouter);
  app.use("/admin", adminRouter);

  app.use((_req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  app.use(errorHandler);

  return app;
}

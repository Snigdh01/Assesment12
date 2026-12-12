import cors from "cors";
import express, { type Request, type Response, type NextFunction } from "express";
import helmet from "helmet";
import { config } from "./config.js";
import { getDb } from "./db/database.js";
import { adminRoutes, auditRoutes, authRoutes, claimRoutes, dashboardRoutes, docsRoutes, policyRoutes, productRoutes, quoteRoutes, reportRoutes, webhookRoutes } from "./routes/index.js";
import { errorHandler, metrics, notFoundHandler, requestContextMiddleware } from "./middleware/requestContext.js";
import { openApiSpec } from "./openapi.js";

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: "cross-origin" }
    })
  );
  app.use(
    cors({
      origin: process.env.CORS_ORIGIN?.split(",") ?? true,
      credentials: false,
      exposedHeaders: ["x-request-id"]
    })
  );
  app.use(
    express.json({
      limit: "8mb",
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: Buffer }).rawBody = Buffer.from(buf);
      }
    })
  );
  app.use(requestContextMiddleware);

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: "insurecore-api", version: "1.0.0", uptimeSeconds: Math.round(process.uptime()) });
  });

  app.get("/ready", (_req, res) => {
    try {
      getDb().prepare("SELECT 1").get();
      res.json({ status: "ready", service: "insurecore-api", database: "ok" });
    } catch {
      res.status(503).json({ status: "unavailable", service: "insurecore-api" });
    }
  });

  app.get("/metrics", (_req, res) => {
    res.json({
      ...metrics,
      uptimeSeconds: Math.round(process.uptime()),
      memoryMb: Math.round(process.memoryUsage().rss / 1024 / 1024)
    });
  });

  app.get("/api/openapi.json", (_req, res) => res.json(openApiSpec));

  app.get("/api/v1", (_req, res) => {
    res.json({
      data: {
        name: "InsureCore API",
        version: "1.0.0",
        documentation: "/api/docs",
        modules: ["auth", "products", "quotes", "policies", "endorsements", "renewals", "claims", "evidence", "assessment", "appeals", "settlements", "audit-logs", "reports", "webhooks", "admin"]
      }
    });
  });

  app.use("/api/v1/auth", authRoutes);
  app.use("/api/v1/products", productRoutes);
  app.use("/api/v1/quotes", quoteRoutes);
  app.use("/api/v1/policies", policyRoutes);
  app.use("/api/v1/claims", claimRoutes);
  app.use("/api/v1/reports", reportRoutes);
  app.use("/api/v1/audit-logs", auditRoutes);
  app.use("/api/v1/webhooks", webhookRoutes);
  app.use("/api/v1/admin", adminRoutes);
  app.use("/api/v1/dashboard", dashboardRoutes);
  app.use(docsRoutes);
  app.use("/api", docsRoutes);

  app.use(notFoundHandler);
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => errorHandler(err, req, res, next));

  return app;
}

export { config };

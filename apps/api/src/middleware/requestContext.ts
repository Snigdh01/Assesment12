import type { NextFunction, Request, Response } from "express";
import { AppError } from "../lib/errors.js";
import { config } from "../config.js";

export interface RequestWithContext extends Request {
  requestId?: string;
  actor?: { id: string; role: string; email: string; name: string };
}

export const metrics = {
  requests: 0,
  errors: 0,
  startedAt: new Date().toISOString(),
  byStatus: {} as Record<string, number>
};

export function requestContextMiddleware(req: RequestWithContext, res: Response, next: NextFunction) {
  const incoming = req.header("x-request-id");
  const id =
    incoming && /^[A-Za-z0-9._-]{1,100}$/.test(incoming)
      ? incoming
      : `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  req.requestId = id;
  res.setHeader("x-request-id", id);
  metrics.requests += 1;
  const start = Date.now();
  res.on("finish", () => {
    metrics.byStatus[String(res.statusCode)] = (metrics.byStatus[String(res.statusCode)] ?? 0) + 1;
    const line = {
      level: res.statusCode >= 500 ? "error" : "info",
      msg: "request.completed",
      requestId: id,
      method: req.method,
      path: req.originalUrl,
      status: res.statusCode,
      durationMs: Date.now() - start,
      userId: req.actor?.id ?? null
    };
    // Structured log; never log request bodies, tokens or document contents.
    if (config.nodeEnv !== "test") console.log(JSON.stringify(line));
  });
  next();
}

export function notFoundHandler(_req: Request, res: Response) {
  res.status(404).json({ error: { code: "ROUTE_NOT_FOUND", message: "Route not found" } });
}

export function errorHandler(err: unknown, req: RequestWithContext, res: Response, _next: NextFunction) {
  if (err instanceof AppError) {
    if (err.statusCode >= 500) metrics.errors += 1;
    const body = err.toJSON();
    res.status(err.statusCode).json({
      ...body,
      requestId: req.requestId
    });
    return;
  }

  // Zod is used by route handlers but normally wrapped; be defensive.
  if (typeof err === "object" && err !== null && "issues" in err) {
    res.status(400).json({
      error: { code: "VALIDATION_ERROR", message: "Request validation failed", details: (err as { issues: unknown }).issues },
      requestId: req.requestId
    });
    return;
  }

  metrics.errors += 1;
  console.error(
    JSON.stringify({
      level: "error",
      msg: "unhandled_error",
      requestId: req.requestId,
      error: err instanceof Error ? err.message : String(err),
      stack: err instanceof Error ? err.stack : undefined
    })
  );
  res.status(500).json({
    error: { code: "INTERNAL_ERROR", message: "An unexpected error occurred. Please contact support with the request ID." },
    requestId: req.requestId
  });
}

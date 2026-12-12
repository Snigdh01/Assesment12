import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { ZodTypeAny, z } from "zod";
import { badRequest } from "./errors.js";

export function asyncHandler(fn: (req: any, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function validate<S extends ZodTypeAny>(schema: S, value: unknown): z.infer<S> {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw badRequest("Request validation failed", parsed.error.issues.map((i) => ({
      path: i.path.join("."),
      message: i.message
    })));
  }
  return parsed.data;
}

export function ok(res: Response, data: unknown, status = 200) {
  res.status(status).json({ data });
}

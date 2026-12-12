import type { NextFunction, Response } from "express";
import { verifyAccessToken, type Role } from "../lib/auth.js";
import { forbidden, unauthorized } from "../lib/errors.js";
import type { RequestWithContext } from "./requestContext.js";

export function authenticate(req: RequestWithContext, _res: Response, next: NextFunction) {
  const header = req.header("authorization");
  if (!header?.startsWith("Bearer ")) return next(unauthorized("Bearer token required"));
  try {
    const payload = verifyAccessToken(header.slice(7));
    req.actor = { id: payload.sub, role: payload.role, email: payload.email, name: payload.name };
    next();
  } catch {
    next(unauthorized("Access token is invalid or expired"));
  }
}

export function authorize(...roles: Role[]) {
  return (req: RequestWithContext, _res: Response, next: NextFunction) => {
    if (!req.actor) return next(unauthorized());
    if (!roles.includes(req.actor.role as Role)) {
      return next(forbidden(`Requires one of roles: ${roles.join(", ")}`));
    }
    next();
  };
}

export function requireStaff(req: RequestWithContext, _res: Response, next: NextFunction) {
  if (!req.actor) return next(unauthorized());
  if (req.actor.role === "policyholder") return next(forbidden("Staff access only"));
  next();
}

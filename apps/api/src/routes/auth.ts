import { Router } from "express";
import { z } from "zod";
import { config } from "../config.js";
import { getDb, findUserByEmail, findUserById, publicUser, createUser, type DbUser } from "../db/database.js";
import {
  hashToken,
  newId,
  newRefreshToken,
  signAccessToken,
  verifyPassword,
  type Role
} from "../lib/auth.js";
import { auditAs } from "../lib/audit.js";
import { conflict, forbidden, notFound, unauthorized } from "../lib/errors.js";
import { asyncHandler, ok, validate } from "../lib/http.js";
import { authenticate, authorize } from "../middleware/auth.js";
import type { RequestWithContext } from "../middleware/requestContext.js";

const router = Router();

const registerSchema = z.object({
  email: z.string().email().max(200),
  password: z.string().min(10).max(128).regex(/[A-Z]/, "Must include an uppercase letter").regex(/[0-9]/, "Must include a number"),
  fullName: z.string().min(2).max(120),
  phone: z.string().min(6).max(30).optional()
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1).max(128)
});

const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function issueTokens(user: DbUser) {
  const accessToken = signAccessToken({
    sub: user.id,
    email: user.email,
    role: user.role as Role,
    name: user.full_name
  });
  const refreshToken = newRefreshToken();
  const expires = new Date(Date.now() + config.refreshTokenTtlDays * 86_400_000).toISOString();
  getDb()
    .prepare("INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)")
    .run(newId(), user.id, hashToken(refreshToken), expires);
  return { accessToken, refreshToken, expiresIn: config.accessTokenTtl, expiresAt: expires };
}

router.post(
  "/register",
  asyncHandler(async (req, res) => {
    const body = validate(registerSchema, req.body);
    if (findUserByEmail(body.email)) throw conflict("An account with this email already exists");
    const user = createUser({ ...body, role: "policyholder" });
    ok(res, { user: publicUser(user), tokens: issueTokens(user) }, 201);
  })
);

router.post(
  "/login",
  asyncHandler(async (req, res) => {
    const body = validate(loginSchema, req.body);
    const key = body.email.toLowerCase();
    const attempt = loginAttempts.get(key);
    if (attempt && attempt.count >= config.maxLoginAttempts && attempt.resetAt > Date.now()) {
      throw unauthorized("Too many failed attempts. Try again later.");
    }
    const user = findUserByEmail(body.email);
    if (!user || !verifyPassword(body.password, user.password_hash)) {
      const current = attempt && attempt.resetAt > Date.now() ? attempt : { count: 0, resetAt: Date.now() + 60_000 };
      loginAttempts.set(key, { count: current.count + 1, resetAt: current.resetAt });
      throw unauthorized("Invalid email or password");
    }
    if (user.status !== "active") throw forbidden("Account is suspended");
    loginAttempts.delete(key);
    ok(res, { user: publicUser(user), tokens: issueTokens(user) });
  })
);

router.post(
  "/refresh",
  asyncHandler(async (req, res) => {
    const body = validate(z.object({ refreshToken: z.string().min(20) }), req.body);
    const row = getDb()
      .prepare("SELECT * FROM refresh_tokens WHERE token_hash = ?")
      .get(hashToken(body.refreshToken)) as
      | { id: string; user_id: string; expires_at: string; revoked_at: string | null }
      | undefined;
    if (!row || row.revoked_at || row.expires_at < new Date().toISOString()) {
      throw unauthorized("Refresh token is invalid, expired or revoked");
    }
    const user = findUserById(row.user_id);
    if (!user || user.status !== "active") throw unauthorized("Account unavailable");
    getDb().prepare("UPDATE refresh_tokens SET revoked_at = ? WHERE id = ?").run(new Date().toISOString(), row.id);
    ok(res, { user: publicUser(user), tokens: issueTokens(user) });
  })
);

router.post(
  "/logout",
  authenticate,
  asyncHandler(async (req: RequestWithContext, res) => {
    const body = validate(z.object({ refreshToken: z.string().min(20) }), req.body);
    getDb()
      .prepare("UPDATE refresh_tokens SET revoked_at = ? WHERE token_hash = ? AND user_id = ?")
      .run(new Date().toISOString(), hashToken(body.refreshToken), req.actor!.id);
    auditAs(req, "auth.logout", "user", req.actor!.id);
    ok(res, { loggedOut: true });
  })
);

router.get(
  "/me",
  authenticate,
  asyncHandler(async (req: RequestWithContext, res) => {
    const user = findUserById(req.actor!.id);
    if (!user) throw notFound("User");
    ok(res, publicUser(user));
  })
);

const staffSchema = registerSchema.extend({
  role: z.enum(["agent", "underwriter", "claims_officer", "finance_officer", "admin"])
});

router.post(
  "/staff",
  authenticate,
  authorize("admin"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const body = validate(staffSchema, req.body);
    if (findUserByEmail(body.email)) throw conflict("An account with this email already exists");
    const user = createUser(body);
    auditAs(req, "user.staff_created", "user", user.id, undefined, { role: user.role, email: user.email });
    ok(res, publicUser(user), 201);
  })
);

export default router;

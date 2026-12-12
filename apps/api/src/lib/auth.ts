import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { config } from "../config.js";

export type Role =
  | "policyholder"
  | "agent"
  | "underwriter"
  | "claims_officer"
  | "finance_officer"
  | "admin";

export const ROLES: Role[] = [
  "policyholder",
  "agent",
  "underwriter",
  "claims_officer",
  "finance_officer",
  "admin"
];

export interface TokenPayload {
  sub: string;
  email: string;
  role: Role;
  name: string;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(":");
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, "hex");
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function signAccessToken(payload: TokenPayload): string {
  return jwt.sign(payload, config.jwtSecret, { expiresIn: config.accessTokenTtl } as jwt.SignOptions);
}

export function verifyAccessToken(token: string): TokenPayload {
  return jwt.verify(token, config.jwtSecret) as TokenPayload;
}

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function newRefreshToken(): string {
  return crypto.randomBytes(40).toString("hex");
}

export function generateNumber(prefix: string): string {
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const rand = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `${prefix}-${stamp}-${rand}`;
}

export function newId(): string {
  return crypto.randomUUID();
}

export function requestHash(value: unknown): string {
  return crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

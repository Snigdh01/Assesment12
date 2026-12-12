import { DatabaseSync } from "node:sqlite";
import { config } from "../config.js";
import { hashPassword, newId } from "../lib/auth.js";
import { SCHEMA_SQL } from "./schema.js";
import { seedDatabase } from "./seed.js";

let dbInstance: DatabaseSync | null = null;

export function getDb(dbPath?: string): DatabaseSync {
  if (dbInstance) return dbInstance;
  const resolved =
    dbPath ?? (config.nodeEnv === "test" ? ":memory:" : config.databasePath);
  dbInstance = new DatabaseSync(resolved);
  dbInstance.exec("PRAGMA journal_mode = WAL;");
  dbInstance.exec("PRAGMA busy_timeout = 5000;");
  dbInstance.exec("PRAGMA foreign_keys = ON;");
  dbInstance.exec(SCHEMA_SQL);
  seedDatabase(dbInstance);
  return dbInstance;
}

export function resetDbForTests(): DatabaseSync {
  if (dbInstance) {
    try {
      dbInstance.close();
    } catch {
      /* ignore */
    }
    dbInstance = null;
  }
  return getDb(":memory:");
}

export function closeDb(): void {
  if (dbInstance) {
    try {
      dbInstance.close();
    } catch {
      /* ignore */
    }
    dbInstance = null;
  }
}

/** Serialized write transaction. SQLite uses BEGIN IMMEDIATE to acquire the write lock up-front. */
export function withTransaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec("BEGIN IMMEDIATE;");
  try {
    const result = fn();
    db.exec("COMMIT;");
    return result;
  } catch (err) {
    try {
      db.exec("ROLLBACK;");
    } catch {
      /* ignore */
    }
    throw err;
  }
}

export interface DbUser {
  id: string;
  email: string;
  password_hash: string;
  full_name: string;
  role: string;
  phone: string | null;
  status: string;
  created_at: string;
}

export function findUserById(id: string): DbUser | undefined {
  return getDb().prepare("SELECT * FROM users WHERE id = ?").get(id) as DbUser | undefined;
}

export function findUserByEmail(email: string): DbUser | undefined {
  return getDb()
    .prepare("SELECT * FROM users WHERE lower(email) = lower(?)")
    .get(email) as DbUser | undefined;
}

export function createUser(input: {
  email: string;
  password: string;
  fullName: string;
  role: string;
  phone?: string | null;
}): DbUser {
  const db = getDb();
  const id = newId();
  db.prepare(
    `INSERT INTO users (id, email, password_hash, full_name, role, phone)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.email.toLowerCase(),
    hashPassword(input.password),
    input.fullName,
    input.role,
    input.phone ?? null
  );
  return findUserById(id)!;
}

export function publicUser(user: DbUser) {
  return {
    id: user.id,
    email: user.email,
    fullName: user.full_name,
    role: user.role,
    phone: user.phone,
    status: user.status,
    createdAt: user.created_at
  };
}

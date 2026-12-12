import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { config } from "../config.js";
import { badRequest } from "./errors.js";

const ALLOWED_MIME = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "text/plain"
]);

export interface StoredDocument {
  storageKey: string;
  sha256: string;
  sizeBytes: number;
}

function ensureDir(dir: string) {
  fs.mkdirSync(dir, { recursive: true });
}

/**
 * Local filesystem object storage adapter. In production this maps to S3/GCS with
 * server-side encryption; the API only ever serves documents through an authorised route.
 */
export function storeDocument(input: {
  claimId: string;
  fileName: string;
  mimeType: string;
  contentBase64: string;
}): StoredDocument {
  if (!ALLOWED_MIME.has(input.mimeType)) {
    throw badRequest(`Unsupported document type. Allowed: ${[...ALLOWED_MIME].join(", ")}`);
  }
  const buffer = Buffer.from(input.contentBase64, "base64");
  if (buffer.length === 0) throw badRequest("Document content is empty");
  if (buffer.length > 5 * 1024 * 1024) throw badRequest("Document exceeds the 5 MB limit");
  const sha256 = crypto.createHash("sha256").update(buffer).digest("hex");
  const safeName = input.fileName.replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 120) || "document";
  const storageKey = path.posix.join(input.claimId, `${sha256.slice(0, 16)}-${safeName}`);
  const absolute = path.join(config.storageDir, storageKey);
  ensureDir(path.dirname(absolute));
  fs.writeFileSync(absolute, buffer);
  return { storageKey, sha256, sizeBytes: buffer.length };
}

export function readDocument(storageKey: string): Buffer {
  const root = path.resolve(config.storageDir);
  const absolute = path.resolve(path.join(root, storageKey));
  if (!absolute.startsWith(root)) throw badRequest("Invalid storage key");
  if (!fs.existsSync(absolute)) throw badRequest("Document content unavailable");
  return fs.readFileSync(absolute);
}

import type { ClaimRow, DocumentRow } from "../db/models.js";
import { unprocessable } from "../lib/errors.js";

export type ClaimStatus = ClaimRow["status"];

export const CLAIM_TRANSITIONS: Record<ClaimStatus, ClaimStatus[]> = {
  submitted: ["incomplete", "under_review", "withdrawn"],
  incomplete: ["under_review", "withdrawn"],
  under_review: ["approved", "rejected", "incomplete"],
  approved: ["appealed", "settled", "closed"],
  rejected: ["appealed", "closed"],
  appealed: ["under_review", "approved", "rejected", "closed"],
  settled: ["closed"],
  closed: [],
  withdrawn: []
};

export function assertTransition(from: ClaimStatus, to: ClaimStatus): void {
  if (!CLAIM_TRANSITIONS[from]?.includes(to)) {
    throw unprocessable(`Invalid claim transition from '${from}' to '${to}'`);
  }
}

const REQUIRED_BASE = ["claim_form", "invoice"];

export function computeCompleteness(docs: DocumentRow[], amountClaimedCents: number) {
  const required = [...REQUIRED_BASE];
  if (amountClaimedCents > 5_000_000) required.push("medical_report");
  const present = new Set(docs.filter((d) => d.status !== "rejected").map((d) => d.category));
  const missing = required.filter((r) => !present.has(r));
  return {
    complete: missing.length === 0,
    required,
    missing,
    present: [...present]
  };
}

export function parseJson<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

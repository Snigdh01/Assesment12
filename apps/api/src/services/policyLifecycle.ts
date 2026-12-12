import { getDb } from "../db/database.js";
import { todayDate } from "../lib/dates.js";

/** Marks active policies whose expiry date has passed. Safe to run repeatedly. */
export function sweepExpiredPolicies(): number {
  const db = getDb();
  const today = todayDate();
  const result = db
    .prepare("UPDATE policies SET status = 'expired', updated_at = ? WHERE status = 'active' AND expiry_date < ?")
    .run(new Date().toISOString(), today);
  return Number(result.changes);
}

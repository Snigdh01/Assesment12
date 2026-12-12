import { newId } from "./auth.js";
import { getDb } from "../db/database.js";
import type { RequestWithContext } from "../middleware/requestContext.js";

export function writeAudit(input: {
  actorId?: string | null;
  actorRole?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  before?: unknown;
  after?: unknown;
  req?: RequestWithContext;
}): void {
  getDb()
    .prepare(
      `INSERT INTO audit_logs (id, actor_id, actor_role, action, entity_type, entity_id, before_json, after_json, ip_address, request_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      newId(),
      input.actorId ?? null,
      input.actorRole ?? null,
      input.action,
      input.entityType,
      input.entityId,
      input.before === undefined ? null : JSON.stringify(input.before),
      input.after === undefined ? null : JSON.stringify(input.after),
      input.req?.ip ?? null,
      input.req?.requestId ?? null
    );
}

/** Write an audit entry using the authenticated actor on the request. */
export function auditAs(
  req: RequestWithContext,
  action: string,
  entityType: string,
  entityId: string,
  before?: unknown,
  after?: unknown
): void {
  writeAudit({
    actorId: req.actor?.id,
    actorRole: req.actor?.role,
    action,
    entityType,
    entityId,
    before,
    after,
    req
  });
}

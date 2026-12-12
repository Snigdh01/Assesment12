import { Router } from "express";
import { getDb } from "../db/database.js";
import { asyncHandler, ok } from "../lib/http.js";
import { parsePagination, paginated, parseSort } from "../lib/pagination.js";
import { authenticate, authorize } from "../middleware/auth.js";
import type { RequestWithContext } from "../middleware/requestContext.js";

const router = Router();

router.get(
  "/",
  authenticate,
  authorize("admin", "underwriter", "finance_officer"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const db = getDb();
    const p = parsePagination(req.query as Record<string, unknown>);
    const entityType = typeof req.query.entityType === "string" ? req.query.entityType : undefined;
    const entityId = typeof req.query.entityId === "string" ? req.query.entityId : undefined;
    const action = typeof req.query.action === "string" ? req.query.action : undefined;
    let where = "1=1";
    const params: Array<string | number> = [];
    if (entityType) {
      where += " AND a.entity_type = ?";
      params.push(entityType);
    }
    if (entityId) {
      where += " AND a.entity_id = ?";
      params.push(entityId);
    }
    if (action) {
      where += " AND a.action = ?";
      params.push(action);
    }
    const countWhere = where.replace(/a\./g, "");
    const total = (db.prepare(`SELECT COUNT(*) AS c FROM audit_logs WHERE ${countWhere}`).get(...params) as { c: number }).c;
    const sort = parseSort(req.query.sort, ["created_at", "action", "entity_type"], "created_at:desc");
    const rows = db
      .prepare(
        `SELECT a.*, u.full_name AS actor_name FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id
         WHERE ${where}
         ORDER BY a.${sort.column} ${sort.direction} LIMIT ? OFFSET ?`
      )
      .all(...params, p.limit, p.offset) as Array<{
      id: string;
      actor_id: string | null;
      actor_role: string | null;
      actor_name: string | null;
      action: string;
      entity_type: string;
      entity_id: string;
      before_json: string | null;
      after_json: string | null;
      ip_address: string | null;
      request_id: string | null;
      created_at: string;
    }>;
    ok(
      res,
      paginated(
        rows.map((a) => ({
          id: a.id,
          actorId: a.actor_id,
          actorRole: a.actor_role,
          actorName: a.actor_name,
          action: a.action,
          entityType: a.entity_type,
          entityId: a.entity_id,
          before: a.before_json ? JSON.parse(a.before_json) : null,
          after: a.after_json ? JSON.parse(a.after_json) : null,
          ipAddress: a.ip_address,
          requestId: a.request_id,
          createdAt: a.created_at
        })),
        total,
        p
      )
    );
  })
);

router.get(
  "/entity/:entityType/:entityId",
  authenticate,
  authorize("admin", "underwriter", "claims_officer", "finance_officer"),
  asyncHandler(async (req, res) => {
    const rows = getDb()
      .prepare(
        `SELECT a.*, u.full_name AS actor_name FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id
         WHERE a.entity_type = ? AND a.entity_id = ? ORDER BY a.created_at ASC`
      )
      .all(req.params.entityType, req.params.entityId) as Array<{
      id: string;
      action: string;
      actor_name: string | null;
      actor_role: string | null;
      before_json: string | null;
      after_json: string | null;
      created_at: string;
      request_id: string | null;
    }>;
    ok(
      res,
      rows.map((a) => ({
        id: a.id,
        action: a.action,
        actorName: a.actor_name,
        actorRole: a.actor_role,
        before: a.before_json ? JSON.parse(a.before_json) : null,
        after: a.after_json ? JSON.parse(a.after_json) : null,
        requestId: a.request_id,
        createdAt: a.created_at
      }))
    );
  })
);

export default router;

import { badRequest } from "./errors.js";

export interface Page {
  page: number;
  pageSize: number;
  offset: number;
  limit: number;
}

export function parsePagination(query: Record<string, unknown>): Page {
  const rawPage = Number(query.page ?? 1);
  const rawSize = Number(query.pageSize ?? 20);
  const page = Number.isFinite(rawPage) && rawPage > 0 ? Math.floor(rawPage) : 1;
  const pageSize = Number.isFinite(rawSize) && rawSize > 0 ? Math.min(Math.floor(rawSize), 100) : 20;
  return { page, pageSize, offset: (page - 1) * pageSize, limit: pageSize };
}

export function paginated<T>(items: T[], total: number, p: Page) {
  return {
    data: items,
    pagination: {
      page: p.page,
      pageSize: p.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / p.pageSize))
    }
  };
}

/** Only allow simple, known sort columns to reach SQL. */
export function parseSort(value: unknown, allowed: string[], fallback: string): { column: string; direction: "ASC" | "DESC" } {
  if (typeof value !== "string" || !value) {
    const [column] = fallback.split(":");
    return { column, direction: "DESC" };
  }
  const [column, dir] = value.split(":");
  if (!allowed.includes(column)) throw badRequest(`Unsupported sort column. Allowed: ${allowed.join(", ")}`);
  return { column, direction: dir === "asc" ? "ASC" : "DESC" };
}

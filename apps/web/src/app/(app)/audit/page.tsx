"use client";

import { useMemo, useState } from "react";
import { ScrollText, Search } from "lucide-react";
import { EmptyState, ErrorBanner, PageHeader, Spinner, Tabs } from "@/components/ui";
import { auditApi } from "@/lib/api";
import { formatDateTime, humanize } from "@/lib/format";
import { useAsync } from "@/lib/use-async";
import type { AuditEntry, Paginated } from "@/lib/types";

const ENTITY_TABS = [
  { value: "", label: "All" },
  { value: "claim", label: "Claims" },
  { value: "policy", label: "Policies" },
  { value: "quote", label: "Quotes" },
  { value: "user", label: "Users" },
  { value: "settlement", label: "Settlements" }
];

function pretty(json: string | null): string {
  if (!json) return "—";
  try {
    return JSON.stringify(JSON.parse(json), null, 0);
  } catch {
    return json;
  }
}

export default function AuditPage() {
  const [entityType, setEntityType] = useState("");
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");

  const query = useMemo(() => {
    const params = new URLSearchParams({ page: String(page), pageSize: "25" });
    if (entityType) params.set("entityType", entityType);
    return params.toString();
  }, [entityType, page]);

  const { data, loading, error } = useAsync<Paginated<AuditEntry>>(() => auditApi.list(query), [query]);

  const filtered = (data?.data ?? []).filter((entry) => {
    if (!search) return true;
    const needle = search.toLowerCase();
    return (
      entry.action.toLowerCase().includes(needle) ||
      (entry.actor_name ?? "").toLowerCase().includes(needle) ||
      entry.entity_id.toLowerCase().includes(needle)
    );
  });

  return (
    <div>
      <PageHeader
        eyebrow="Compliance"
        title="Audit trail"
        description="Append-only record of every action, actor, entity and change. Updates and deletes are rejected at the database level."
        actions={<span className="badge-slate">{data?.pagination.total ?? 0} entries</span>}
      />

      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs
          options={ENTITY_TABS}
          value={entityType}
          onChange={(value) => {
            setEntityType(value);
            setPage(1);
          }}
        />
        <div className="relative w-full sm:w-72">
          <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className="input pl-10" placeholder="Search action or actor" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>

      <ErrorBanner message={error} />

      {loading ? (
        <Spinner label="Loading audit trail…" />
      ) : filtered.length === 0 ? (
        <EmptyState title="No audit entries" description="Actions performed in the platform will be recorded here." />
      ) : (
        <div className="space-y-2">
          {filtered.map((entry) => (
            <div key={entry.id} className="card p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-start gap-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-navy-900/5 text-navy-800">
                    <ScrollText size={16} />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-navy-900">{humanize(entry.action)}</p>
                    <p className="text-xs text-slate-500">
                      {entry.actor_name ?? "System"} · {humanize(entry.entity_type)} ·{" "}
                      <span className="font-mono text-[10px]">{entry.entity_id.slice(0, 18)}</span>
                    </p>
                  </div>
                </div>
                <span className="text-xs text-slate-400">{formatDateTime(entry.created_at)}</span>
              </div>
              {entry.after_json || entry.before_json ? (
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {entry.before_json ? (
                    <pre className="overflow-x-auto rounded-lg bg-red-50 p-2 text-[10px] leading-relaxed text-red-700">{pretty(entry.before_json)}</pre>
                  ) : null}
                  {entry.after_json ? (
                    <pre className="overflow-x-auto rounded-lg bg-emerald-50 p-2 text-[10px] leading-relaxed text-emerald-800">{pretty(entry.after_json)}</pre>
                  ) : null}
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}

      {data && data.pagination.totalPages > 1 ? (
        <div className="mt-5 flex items-center justify-between">
          <p className="text-xs text-slate-500">
            Page {data.pagination.page} of {data.pagination.totalPages}
          </p>
          <div className="flex gap-2">
            <button type="button" className="btn-outline btn-sm" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
              Previous
            </button>
            <button
              type="button"
              className="btn-outline btn-sm"
              disabled={page >= data.pagination.totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

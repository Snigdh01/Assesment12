"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { Plus, Search } from "lucide-react";
import { EmptyState, ErrorBanner, PageHeader, Spinner, StatusBadge, Tabs } from "@/components/ui";
import { policiesApi } from "@/lib/api";
import { formatDate, formatMoney } from "@/lib/format";
import { useAsync, useDebounced } from "@/lib/use-async";
import type { Paginated, Policy } from "@/lib/types";

const TABS = [
  { value: "", label: "All" },
  { value: "active", label: "Active" },
  { value: "expired", label: "Expired" },
  { value: "cancelled", label: "Cancelled" }
];

export default function PoliciesPage() {
  const params = useSearchParams();
  const [status, setStatus] = useState(params.get("status") ?? "");
  const [search, setSearch] = useState("");
  const debounced = useDebounced(search, 250);

  const query = useMemo(() => {
    const parts = ["pageSize=50"];
    if (status) parts.push(`status=${encodeURIComponent(status)}`);
    return parts.join("&");
  }, [status]);

  const { data, loading, error } = useAsync<Paginated<Policy>>(() => policiesApi.list(query), [query]);

  const filtered = (data?.data ?? []).filter((policy) => {
    if (!debounced) return true;
    const needle = debounced.toLowerCase();
    return policy.policyNumber.toLowerCase().includes(needle) || (policy.customerName ?? "").toLowerCase().includes(needle);
  });

  return (
    <div>
      <PageHeader
        eyebrow="In force"
        title="Policies"
        description="Policy schedules, coverage, insured parties, endorsements and renewals."
        actions={
          <Link href="/quotes/new" className="btn-primary">
            <Plus size={16} /> New quote
          </Link>
        }
      />

      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs options={TABS} value={status} onChange={setStatus} />
        <div className="relative w-full sm:w-72">
          <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className="input pl-10" placeholder="Search policy or customer" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>

      <ErrorBanner message={error} />

      {loading ? (
        <Spinner label="Loading policies…" />
      ) : filtered.length === 0 ? (
        <EmptyState title="No policies found" description="Accepted quotes become policies here." />
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Policy</th>
                <th>Customer</th>
                <th>Product</th>
                <th>Period</th>
                <th>Premium</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((policy) => (
                <tr key={policy.id}>
                  <td>
                    <Link href={`/policies/${policy.id}`} className="font-mono text-xs font-semibold text-emerald-700 hover:underline">
                      {policy.policyNumber}
                    </Link>
                  </td>
                  <td className="font-medium text-navy-900">{policy.customerName ?? "—"}</td>
                  <td>
                    <p className="font-medium text-navy-900">{policy.product?.name ?? "—"}</p>
                    <p className="text-[10px] uppercase tracking-wider text-slate-400">{policy.product?.category ?? ""}</p>
                  </td>
                  <td className="text-xs text-slate-500">
                    {formatDate(policy.effectiveDate)} → {formatDate(policy.expiryDate)}
                  </td>
                  <td className="font-semibold text-navy-900">{formatMoney(policy.annualPremiumCents)}</td>
                  <td>
                    <StatusBadge status={policy.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { Plus, Search } from "lucide-react";
import { EmptyState, ErrorBanner, PageHeader, Spinner, StatusBadge, Tabs } from "@/components/ui";
import { claimsApi } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDate, formatMoney, humanize } from "@/lib/format";
import { useAsync, useDebounced } from "@/lib/use-async";
import type { Claim, Paginated } from "@/lib/types";

const TABS = [
  { value: "", label: "All" },
  { value: "under_review", label: "Under review" },
  { value: "incomplete", label: "Incomplete" },
  { value: "approved", label: "Approved" },
  { value: "settled", label: "Settled" },
  { value: "rejected", label: "Rejected" }
];

export default function ClaimsPage() {
  const params = useSearchParams();
  const { hasRole } = useAuth();
  const [status, setStatus] = useState(params.get("status") ?? "");
  const [search, setSearch] = useState("");
  const debounced = useDebounced(search, 250);

  const query = useMemo(() => {
    const parts = ["pageSize=50"];
    if (status) parts.push(`status=${encodeURIComponent(status)}`);
    return parts.join("&");
  }, [status]);

  const { data, loading, error } = useAsync<Paginated<Claim>>(() => claimsApi.list(query), [query]);

  const filtered = (data?.data ?? []).filter((claim) => {
    if (!debounced) return true;
    const needle = debounced.toLowerCase();
    return (
      claim.claimNumber.toLowerCase().includes(needle) ||
      claim.claimantName.toLowerCase().includes(needle) ||
      (claim.policy?.policyNumber ?? "").toLowerCase().includes(needle)
    );
  });

  return (
    <div>
      <PageHeader
        eyebrow="Claims"
        title="Claims register"
        description="Submit, assess and decide claims. Eligibility is checked against policy dates, coverage and exclusions."
        actions={
          hasRole("policyholder", "agent", "admin") ? (
            <Link href="/claims/new" className="btn-primary">
              <Plus size={16} /> File a claim
            </Link>
          ) : null
        }
      />

      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs options={TABS} value={status} onChange={setStatus} />
        <div className="relative w-full sm:w-72">
          <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className="input pl-10" placeholder="Search claim, claimant or policy" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>

      <ErrorBanner message={error} />

      {loading ? (
        <Spinner label="Loading claims…" />
      ) : filtered.length === 0 ? (
        <EmptyState title="No claims found" description="Claims submitted by policyholders appear here." />
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Claim</th>
                <th>Claimant</th>
                <th>Policy</th>
                <th>Incident</th>
                <th>Claimed</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((claim) => (
                <tr key={claim.id}>
                  <td>
                    <Link href={`/claims/${claim.id}`} className="font-mono text-xs font-semibold text-emerald-700 hover:underline">
                      {claim.claimNumber}
                    </Link>
                    <p className="mt-0.5 text-[10px] uppercase tracking-wider text-slate-400">{humanize(claim.claimType)}</p>
                  </td>
                  <td className="font-medium text-navy-900">{claim.claimantName}</td>
                  <td className="font-mono text-xs text-slate-600">{claim.policy?.policyNumber}</td>
                  <td className="text-xs text-slate-500">{formatDate(claim.incidentDate)}</td>
                  <td className="font-semibold text-navy-900">{formatMoney(claim.amountClaimedCents)}</td>
                  <td>
                    <StatusBadge status={claim.status} />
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

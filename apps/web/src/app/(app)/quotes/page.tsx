"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { Plus, Search } from "lucide-react";
import { EmptyState, ErrorBanner, PageHeader, Spinner, StatusBadge, Tabs } from "@/components/ui";
import { quotesApi } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDate, formatMoney } from "@/lib/format";
import { useAsync, useDebounced } from "@/lib/use-async";
import type { Paginated, Quote } from "@/lib/types";

const TABS = [
  { value: "", label: "All" },
  { value: "quoted", label: "Open" },
  { value: "accepted", label: "Accepted" },
  { value: "declined", label: "Declined" }
];

export default function QuotesPage() {
  const params = useSearchParams();
  const { user } = useAuth();
  const [status, setStatus] = useState(params.get("status") ?? "");
  const [search, setSearch] = useState("");
  const debounced = useDebounced(search, 250);

  const query = useMemo(() => {
    const parts = ["pageSize=50"];
    if (status) parts.push(`status=${encodeURIComponent(status)}`);
    return parts.join("&");
  }, [status]);

  const { data, loading, error } = useAsync<Paginated<Quote>>(() => quotesApi.list(query), [query]);
  const canCreate = user?.role !== "finance_officer" && user?.role !== "claims_officer" && user?.role !== "underwriter";

  const filtered = (data?.data ?? []).filter((quote) => {
    if (!debounced) return true;
    const needle = debounced.toLowerCase();
    return (
      quote.quoteNumber.toLowerCase().includes(needle) ||
      quote.customerName.toLowerCase().includes(needle) ||
      quote.product.name.toLowerCase().includes(needle)
    );
  });

  return (
    <div>
      <PageHeader
        eyebrow="Sales"
        title="Quotes"
        description="Rate, review and convert quotes into policies. Higher-risk quotes are referred to an underwriter."
        actions={
          canCreate ? (
            <Link href="/quotes/new" className="btn-primary">
              <Plus size={16} /> New quote
            </Link>
          ) : null
        }
      />

      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs options={TABS} value={status} onChange={setStatus} />
        <div className="relative w-full sm:w-72">
          <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className="input pl-10" placeholder="Search quote, customer or product" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>

      <ErrorBanner message={error} />

      {loading ? (
        <Spinner label="Loading quotes…" />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No quotes found"
          description="Create a quote to start the policy lifecycle."
          action={
            canCreate ? (
              <Link href="/quotes/new" className="btn-primary btn-sm">
                New quote
              </Link>
            ) : undefined
          }
        />
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Quote</th>
                <th>Customer</th>
                <th>Product</th>
                <th>Premium</th>
                <th>Underwriting</th>
                <th>Status</th>
                <th>Valid until</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((quote) => (
                <tr key={quote.id}>
                  <td>
                    <Link href={`/quotes/${quote.id}`} className="font-mono text-xs font-semibold text-emerald-700 hover:underline">
                      {quote.quoteNumber}
                    </Link>
                    <p className="mt-0.5 text-[10px] text-slate-400">Risk {quote.riskScore}</p>
                  </td>
                  <td className="font-medium text-navy-900">{quote.customerName}</td>
                  <td>
                    <p className="font-medium text-navy-900">{quote.product.name}</p>
                    <p className="text-[10px] uppercase tracking-wider text-slate-400">{quote.product.category}</p>
                  </td>
                  <td className="font-semibold text-navy-900">{formatMoney(quote.totalPremiumCents)}</td>
                  <td>
                    <StatusBadge status={quote.underwritingStatus} />
                  </td>
                  <td>
                    <StatusBadge status={quote.status} />
                  </td>
                  <td className="text-xs text-slate-500">{formatDate(quote.validUntil)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

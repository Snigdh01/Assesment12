"use client";

import Link from "next/link";
import { useState } from "react";
import { Mail, Phone, Search, UserPlus } from "lucide-react";
import { EmptyState, ErrorBanner, PageHeader, Spinner } from "@/components/ui";
import { adminApi } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { useAsync, useDebounced } from "@/lib/use-async";
import type { Customer } from "@/lib/types";

export default function CustomersPage() {
  const { data, loading, error } = useAsync<Customer[]>(() => adminApi.customers(), []);
  const [search, setSearch] = useState("");
  const debounced = useDebounced(search, 250);

  const filtered = (data ?? []).filter((customer) => {
    if (!debounced) return true;
    const needle = debounced.toLowerCase();
    return customer.fullName.toLowerCase().includes(needle) || customer.email.toLowerCase().includes(needle);
  });

  return (
    <div>
      <PageHeader
        eyebrow="Relationships"
        title="Customers"
        description="Policyholder accounts available for quoting. Only active policyholders are listed."
        actions={
          <Link href="/quotes/new" className="btn-primary">
            <UserPlus size={16} /> Quote a customer
          </Link>
        }
      />

      <div className="mb-5 flex justify-end">
        <div className="relative w-full sm:w-80">
          <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className="input pl-10" placeholder="Search name or email" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>

      <ErrorBanner message={error} />

      {loading ? (
        <Spinner label="Loading customers…" />
      ) : filtered.length === 0 ? (
        <EmptyState title="No customers found" description="Policyholders will appear here once registered." />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((customer) => (
            <div key={customer.id} className="card p-5">
              <div className="flex items-center gap-3">
                <span className="grid h-11 w-11 place-items-center rounded-full bg-emerald-600/10 font-display text-lg font-semibold text-emerald-700">
                  {customer.fullName.charAt(0).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <p className="truncate font-semibold text-navy-950">{customer.fullName}</p>
                  <p className="text-[10px] uppercase tracking-wider text-slate-400">Since {formatDate(customer.createdAt)}</p>
                </div>
              </div>
              <div className="mt-4 space-y-1.5 text-sm text-slate-600">
                <p className="flex items-center gap-2 truncate">
                  <Mail size={14} className="shrink-0 text-slate-400" /> {customer.email}
                </p>
                <p className="flex items-center gap-2">
                  <Phone size={14} className="shrink-0 text-slate-400" /> {customer.phone ?? "—"}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

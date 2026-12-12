"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronDown, Plus, ShieldCheck } from "lucide-react";
import { ErrorBanner, PageHeader, Spinner, StatusBadge } from "@/components/ui";
import { productsApi } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatMoney } from "@/lib/format";
import { useAsync } from "@/lib/use-async";
import type { Product } from "@/lib/types";
import { cn } from "@/lib/cn";

export default function ProductsPage() {
  const { hasRole, user } = useAuth();
  const { data, loading, error } = useAsync<Product[]>(() => productsApi.list(), []);
  const [expanded, setExpanded] = useState<string | null>(null);
  const canQuote = hasRole("policyholder", "agent", "admin");

  return (
    <div>
      <PageHeader
        eyebrow="Product catalogue"
        title="Insurance products"
        description="Compare coverage schedules, limits and waiting periods. All premiums use the active rule version."
        actions={
          canQuote ? (
            <Link href="/quotes/new" className="btn-primary">
              <Plus size={16} /> New quote
            </Link>
          ) : null
        }
      />

      <ErrorBanner message={error} />

      {loading ? (
        <Spinner label="Loading products…" />
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          {data?.map((product) => {
            const isOpen = expanded === product.id;
            const base = product.coverages.filter((c) => c.coverageType === "base");
            const optional = product.coverages.filter((c) => c.coverageType === "optional");
            return (
              <div key={product.id} className="card overflow-hidden">
                <div className="p-6">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-gold-500">{product.code}</p>
                      <h2 className="mt-1 font-display text-2xl font-semibold text-navy-950">{product.name}</h2>
                      <p className="mt-1 text-xs uppercase tracking-wider text-slate-400">{product.category}</p>
                    </div>
                    <StatusBadge status={product.active ? "active" : "suspended"} />
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-slate-600">{product.description}</p>

                  <dl className="mt-5 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                    <div className="rounded-xl bg-cream/70 p-3">
                      <dt className="text-[10px] uppercase tracking-wider text-slate-400">Sum insured</dt>
                      <dd className="mt-1 text-xs font-semibold text-navy-900">
                        {formatMoney(product.minSumInsuredCents)} – {formatMoney(product.maxSumInsuredCents)}
                      </dd>
                    </div>
                    <div className="rounded-xl bg-cream/70 p-3">
                      <dt className="text-[10px] uppercase tracking-wider text-slate-400">Term</dt>
                      <dd className="mt-1 text-xs font-semibold text-navy-900">{product.termMonths} months</dd>
                    </div>
                    <div className="rounded-xl bg-cream/70 p-3">
                      <dt className="text-[10px] uppercase tracking-wider text-slate-400">Waiting</dt>
                      <dd className="mt-1 text-xs font-semibold text-navy-900">{product.waitingPeriodDays} days</dd>
                    </div>
                    <div className="rounded-xl bg-cream/70 p-3">
                      <dt className="text-[10px] uppercase tracking-wider text-slate-400">Rules</dt>
                      <dd className="mt-1 font-mono text-xs font-semibold text-navy-900">{product.ruleVersion}</dd>
                    </div>
                  </dl>

                  <div className="mt-5 flex flex-wrap items-center gap-2">
                    <Link href={`/quotes/new?product=${product.id}`} className="btn-primary btn-sm">
                      Quote this product
                    </Link>
                    <button type="button" onClick={() => setExpanded(isOpen ? null : product.id)} className="btn-outline btn-sm">
                      <ChevronDown size={14} className={cn("transition", isOpen && "rotate-180")} />
                      {isOpen ? "Hide coverage" : "View coverage"}
                    </button>
                  </div>
                </div>

                {isOpen ? (
                  <div className="border-t border-navy-900/10 bg-cream/40 px-6 py-5">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-navy-800/55">Base coverage</p>
                    <ul className="mt-2 space-y-2">
                      {base.map((coverage) => (
                        <li key={coverage.code} className="flex items-start justify-between gap-4 rounded-lg bg-white p-3 text-sm ring-1 ring-navy-900/5">
                          <div>
                            <p className="font-semibold text-navy-900">{coverage.name}</p>
                            <p className="mt-0.5 text-xs text-slate-500">{coverage.description}</p>
                          </div>
                          <span className="shrink-0 text-xs font-semibold text-navy-900">{formatMoney(coverage.limitCents)}</span>
                        </li>
                      ))}
                    </ul>
                    {optional.length > 0 ? (
                      <>
                        <p className="mt-4 text-[10px] font-semibold uppercase tracking-wider text-navy-800/55">Optional add-ons</p>
                        <ul className="mt-2 space-y-2">
                          {optional.map((coverage) => (
                            <li key={coverage.code} className="flex items-start justify-between gap-4 rounded-lg bg-white p-3 text-sm ring-1 ring-navy-900/5">
                              <div>
                                <p className="font-semibold text-navy-900">{coverage.name}</p>
                                <p className="mt-0.5 text-xs text-slate-500">{coverage.description}</p>
                              </div>
                              <div className="shrink-0 text-right">
                                <p className="text-xs font-semibold text-navy-900">{formatMoney(coverage.limitCents)}</p>
                                <p className="text-[10px] text-slate-400">+{((coverage.premiumBps ?? 0) / 100).toFixed(2)}% of SI</p>
                              </div>
                            </li>
                          ))}
                        </ul>
                      </>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      {data && data.length > 0 ? (
        <p className="mt-6 flex items-center gap-2 text-xs text-slate-400">
          <ShieldCheck size={14} /> Premiums are calculated from the product base rate plus selected add-ons and applicable
          taxes. {user?.role === "policyholder" ? "You can request a quote for your own account." : ""}
        </p>
      ) : null}
    </div>
  );
}

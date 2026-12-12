"use client";

import { BarChart3, TrendingUp } from "lucide-react";
import { Card, ErrorBanner, PageHeader, Spinner, Stat, StatusBadge } from "@/components/ui";
import { reportsApi } from "@/lib/api";
import { formatMoney, humanize } from "@/lib/format";
import { useAsync } from "@/lib/use-async";
import type { Analytics, ReportSummary } from "@/lib/types";

function Bar({ label, value, max, tone = "emerald" }: { label: string; value: number; max: number; tone?: string }) {
  const width = max > 0 ? Math.max(3, Math.round((value / max) * 100)) : 0;
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-xs">
        <span className="font-medium text-navy-900">{label}</span>
        <span className="text-slate-500">{value}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-navy-900/5">
        <div className={tone === "navy" ? "h-full rounded-full bg-navy-800" : "h-full rounded-full bg-emerald-600"} style={{ width: `${width}%` }} />
      </div>
    </div>
  );
}

export default function AnalyticsPage() {
  const summary = useAsync<ReportSummary>(() => reportsApi.summary(), []);
  const analytics = useAsync<Analytics>(() => reportsApi.analytics(), []);

  const s = summary.data;
  const a = analytics.data;
  const maxType = Math.max(1, ...(a?.byType.map((t) => t.count) ?? [1]));

  return (
    <div>
      <PageHeader
        eyebrow="Insight"
        title="Portfolio analytics"
        description="Underwriting, claims and settlement performance. Analytics are advisory and never make automated decisions."
      />

      <ErrorBanner message={summary.error || analytics.error} />

      {summary.loading ? (
        <Spinner label="Loading portfolio summary…" />
      ) : s ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Policies" value={s.policies.total} hint={`${s.policies.byStatus.active ?? 0} active`} />
            <Stat label="Written premium" value={formatMoney(s.policies.writtenPremiumCents)} accent="navy" hint="Active policies" />
            <Stat label="Claims" value={s.claims.total} accent="gold" hint={`${s.claims.settledCount} settled`} />
            <Stat label="Loss ratio" value={`${s.claims.lossRatio}%`} accent="red" hint="Settled / written premium" />
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <Card>
              <div className="flex items-center gap-2">
                <BarChart3 size={18} className="text-emerald-700" />
                <h2 className="font-display text-lg font-semibold text-navy-950">Claims by status</h2>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                {Object.entries(s.claims.byStatus).length === 0 ? (
                  <p className="text-sm text-slate-500">No claims recorded.</p>
                ) : (
                  Object.entries(s.claims.byStatus).map(([status, count]) => (
                    <span key={status} className="inline-flex items-center gap-2 rounded-full bg-cream px-3 py-1.5 text-xs ring-1 ring-navy-900/10">
                      <StatusBadge status={status} />
                      <span className="font-semibold text-navy-900">{count}</span>
                    </span>
                  ))
                )}
              </div>
              <dl className="mt-5 grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-cream/70 p-3">
                  <dt className="text-[10px] uppercase tracking-wider text-slate-400">Settled amount</dt>
                  <dd className="mt-1 font-semibold text-navy-900">{formatMoney(s.settlements.paidAmountCents)}</dd>
                </div>
                <div className="rounded-xl bg-cream/70 p-3">
                  <dt className="text-[10px] uppercase tracking-wider text-slate-400">Approved outstanding</dt>
                  <dd className="mt-1 font-semibold text-navy-900">{formatMoney(s.claims.approvedOutstandingCents)}</dd>
                </div>
                <div className="rounded-xl bg-cream/70 p-3">
                  <dt className="text-[10px] uppercase tracking-wider text-slate-400">Customers</dt>
                  <dd className="mt-1 font-semibold text-navy-900">{s.customers.total}</dd>
                </div>
                <div className="rounded-xl bg-cream/70 p-3">
                  <dt className="text-[10px] uppercase tracking-wider text-slate-400">Quotes</dt>
                  <dd className="mt-1 font-semibold text-navy-900">{s.quotes.total}</dd>
                </div>
              </dl>
            </Card>

            <Card>
              <div className="flex items-center gap-2">
                <TrendingUp size={18} className="text-emerald-700" />
                <h2 className="font-display text-lg font-semibold text-navy-950">Claims by type</h2>
                <span className="ml-auto badge-slate">{a?.source === "python-service" ? "Live service" : "Fallback"}</span>
              </div>
              {analytics.loading ? (
                <Spinner />
              ) : a?.byType.length ? (
                <div className="mt-4 space-y-3">
                  {a.byType.map((type) => (
                    <Bar key={type.type} label={humanize(type.type)} value={type.count} max={maxType} />
                  ))}
                </div>
              ) : (
                <p className="mt-3 text-sm text-slate-500">No claim data available.</p>
              )}
            </Card>
          </div>

          {a ? (
            <div className="mt-6 grid gap-6 lg:grid-cols-3">
              <Card>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Average decision time</p>
                <p className="mt-1 font-display text-3xl font-semibold text-navy-950">{a.averageDecisionHours}h</p>
                <p className="mt-1 text-xs text-slate-500">
                  p50 {a.p50DecisionHours ?? "—"}h · p90 {a.p90DecisionHours ?? "—"}h
                </p>
              </Card>
              <Card>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Approval rate</p>
                <p className="mt-1 font-display text-3xl font-semibold text-navy-950">{a.approvalRate ?? 0}%</p>
                <p className="mt-1 text-xs text-slate-500">Based on {a.totalClaims} claims</p>
              </Card>
              <Card>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Anomaly indicators</p>
                <p className="mt-1 font-display text-3xl font-semibold text-navy-950">{a.anomalyIndicators.length}</p>
                <p className="mt-1 text-xs text-slate-500">Advisory flags for review</p>
              </Card>
            </div>
          ) : null}

          {a?.anomalyIndicators.length ? (
            <Card className="mt-6">
              <h2 className="font-display text-lg font-semibold text-navy-950">Flags for review</h2>
              <ul className="mt-3 space-y-2">
                {a.anomalyIndicators.slice(0, 10).map((flag, index) => (
                  <li key={index} className="flex items-center justify-between rounded-xl bg-cream/60 px-3 py-2 text-sm">
                    <span className="font-medium text-navy-900">{humanize(flag.indicator)}</span>
                    <span className="text-xs text-slate-500">
                      {flag.claimId ?? ""} {flag.amountCents ? `· ${formatMoney(flag.amountCents)}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}

          <p className="mt-6 text-xs text-slate-400">
            Analytics are generated from synthetic data and are advisory only. No automated underwriting or claim decisions
            are made.
          </p>
        </>
      ) : null}
    </div>
  );
}

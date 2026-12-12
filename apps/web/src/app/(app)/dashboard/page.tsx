"use client";

import Link from "next/link";
import { ArrowRight, CalendarClock, FileText, Plus, ShieldCheck, TriangleAlert } from "lucide-react";
import { Card, PageHeader, Spinner, Stat, StatusBadge, ErrorBanner } from "@/components/ui";
import { claimsApi, dashboardApi, policiesApi } from "@/lib/api";
import { useAuth, ROLE_LABELS } from "@/lib/auth";
import { formatDate, formatMoney } from "@/lib/format";
import { useAsync } from "@/lib/use-async";
import type { Claim, DashboardSummary, Paginated, Policy } from "@/lib/types";

export default function DashboardPage() {
  const { user } = useAuth();
  const summary = useAsync<DashboardSummary>(() => dashboardApi.me(), []);
  const policies = useAsync<Paginated<Policy>>(() => policiesApi.list("pageSize=4"), []);
  const claims = useAsync<Paginated<Claim>>(() => claimsApi.list("pageSize=5"), []);

  if (!user) return null;

  const isPolicyholder = user.role === "policyholder";
  const s = summary.data;

  return (
    <div>
      <PageHeader
        eyebrow={ROLE_LABELS[user.role]}
        title={`Good day, ${user.fullName.split(" ")[0]}`}
        description={
          isPolicyholder
            ? "Your coverage, claims and renewals at a glance."
            : "Operational queues and the latest activity across the platform."
        }
        actions={
          isPolicyholder ? (
            <>
              <Link href="/quotes/new" className="btn-primary">
                <Plus size={16} /> New quote
              </Link>
              <Link href="/claims/new" className="btn-outline">
                File a claim
              </Link>
            </>
          ) : (
            <Link href="/analytics" className="btn-outline">
              View analytics <ArrowRight size={16} />
            </Link>
          )
        }
      />

      <ErrorBanner message={summary.error} onDismiss={summary.reload} />

      {summary.loading && !s ? (
        <Spinner label="Loading your summary…" />
      ) : s ? (
        isPolicyholder ? (
          <div className="grid gap-4 sm:grid-cols-3">
            <Stat label="Active policies" value={s.activePolicies ?? 0} hint="Currently in force" />
            <Stat label="Total claims" value={s.totalClaims ?? 0} accent="navy" hint="All time" />
            <Stat label="Open claims" value={s.openClaims ?? 0} accent="gold" hint="In review or appealed" />
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Underwriting referrals" value={s.quotesAwaitingUnderwriting ?? 0} hint="Quotes awaiting decision" />
            <Stat label="Claims awaiting review" value={s.claimsAwaitingReview ?? 0} accent="navy" hint="Submitted or under review" />
            <Stat label="Approved to settle" value={s.approvedAwaitingSettlement ?? 0} accent="gold" hint="Ready for finance" />
            <Stat label="Appeals pending" value={s.appealsPending ?? 0} accent="red" hint="Awaiting a decision" />
          </div>
        )
      ) : null}

      {isPolicyholder && s?.renewalsDue && s.renewalsDue.length > 0 ? (
        <Card className="mt-6 border-gold-500/30 bg-gold-100/40">
          <div className="flex items-start gap-3">
            <CalendarClock className="mt-0.5 text-amber-700" size={20} />
            <div>
              <p className="font-display text-lg font-semibold text-navy-950">Renewals due soon</p>
              <ul className="mt-2 space-y-1 text-sm text-navy-800">
                {s.renewalsDue.map((renewal) => (
                  <li key={renewal.policyNumber}>
                    <span className="font-semibold">{renewal.policyNumber}</span> expires {formatDate(renewal.expiryDate)}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Card>
      ) : null}

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <Card>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-display text-xl font-semibold text-navy-950">Recent policies</h2>
            <Link href="/policies" className="text-xs font-semibold text-emerald-700 hover:underline">
              View all
            </Link>
          </div>
          {policies.loading ? (
            <Spinner label="Loading policies…" />
          ) : policies.data?.data.length ? (
            <ul className="divide-y divide-navy-900/5">
              {policies.data.data.map((policy) => (
                <li key={policy.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <Link href={`/policies/${policy.id}`} className="block truncate font-mono text-sm font-semibold text-navy-900 hover:text-emerald-700">
                      {policy.policyNumber}
                    </Link>
                    <p className="mt-0.5 truncate text-xs text-slate-500">
                      {policy.product?.name ?? "Policy"} · {formatDate(policy.effectiveDate)} → {formatDate(policy.expiryDate)}
                    </p>
                  </div>
                  <StatusBadge status={policy.status} />
                </li>
              ))}
            </ul>
          ) : (
            <div className="rounded-xl bg-cream/60 px-4 py-8 text-center">
              <ShieldCheck className="mx-auto text-slate-300" size={28} />
              <p className="mt-2 text-sm text-slate-500">No policies yet. Start with a quote.</p>
              <Link href="/quotes/new" className="btn-primary btn-sm mt-3">
                Get a quote
              </Link>
            </div>
          )}
        </Card>

        <Card>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-display text-xl font-semibold text-navy-950">Recent claims</h2>
            <Link href="/claims" className="text-xs font-semibold text-emerald-700 hover:underline">
              View all
            </Link>
          </div>
          {claims.loading ? (
            <Spinner label="Loading claims…" />
          ) : claims.data?.data.length ? (
            <ul className="divide-y divide-navy-900/5">
              {claims.data.data.map((claim) => (
                <li key={claim.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <Link href={`/claims/${claim.id}`} className="block truncate font-mono text-sm font-semibold text-navy-900 hover:text-emerald-700">
                      {claim.claimNumber}
                    </Link>
                    <p className="mt-0.5 truncate text-xs text-slate-500">
                      {claim.claimType} · {formatMoney(claim.amountClaimedCents)}
                    </p>
                  </div>
                  <StatusBadge status={claim.status} />
                </li>
              ))}
            </ul>
          ) : (
            <div className="rounded-xl bg-cream/60 px-4 py-8 text-center">
              <FileText className="mx-auto text-slate-300" size={28} />
              <p className="mt-2 text-sm text-slate-500">No claims have been filed.</p>
            </div>
          )}
        </Card>
      </div>

      {!isPolicyholder && s?.claimsByStatus ? (
        <Card className="mt-6">
          <h2 className="font-display text-xl font-semibold text-navy-950">Claims pipeline</h2>
          <div className="mt-4 flex flex-wrap gap-2">
            {Object.entries(s.claimsByStatus).length === 0 ? (
              <p className="text-sm text-slate-500">No claims recorded.</p>
            ) : (
              Object.entries(s.claimsByStatus).map(([status, count]) => (
                <span key={status} className="inline-flex items-center gap-2 rounded-full bg-cream px-3 py-1.5 text-xs ring-1 ring-navy-900/10">
                  <StatusBadge status={status} />
                  <span className="font-semibold text-navy-900">{count}</span>
                </span>
              ))
            )}
          </div>
          {s.claimsAwaitingReview ? (
            <div className="mt-5 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              <TriangleAlert size={16} />
              {s.claimsAwaitingReview} claim(s) require an assessment decision.
              <Link href="/claims?status=under_review" className="ml-auto font-semibold underline">
                Open queue
              </Link>
            </div>
          ) : null}
        </Card>
      ) : null}
    </div>
  );
}

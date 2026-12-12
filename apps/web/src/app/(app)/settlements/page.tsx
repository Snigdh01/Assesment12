"use client";

import Link from "next/link";
import { Banknote, ShieldCheck } from "lucide-react";
import { Card, EmptyState, ErrorBanner, PageHeader, Spinner, Stat, StatusBadge } from "@/components/ui";
import { settlementsApi } from "@/lib/api";
import { formatDateTime, formatMoney } from "@/lib/format";
import { useAsync } from "@/lib/use-async";
import type { Settlement } from "@/lib/types";

export default function SettlementsPage() {
  const { data, loading, error } = useAsync<Settlement[]>(() => settlementsApi.list(), []);
  const paid = (data ?? []).filter((settlement) => settlement.status === "paid");
  const total = paid.reduce((sum, settlement) => sum + settlement.amountCents, 0);

  return (
    <div>
      <PageHeader
        eyebrow="Finance"
        title="Settlements"
        description="Approved claims are paid exactly once. Each settlement carries an idempotency key and a sandbox payment reference."
      />

      <ErrorBanner message={error} />

      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Paid settlements" value={paid.length} hint="Completed payments" />
        <Stat label="Total paid" value={formatMoney(total)} accent="navy" hint="Across all policies" />
        <Stat label="Pending" value={(data ?? []).filter((s) => s.status === "pending").length} accent="gold" hint="Awaiting completion" />
      </div>

      <div className="mt-6">
        {loading ? (
          <Spinner label="Loading settlements…" />
        ) : !data?.length ? (
          <EmptyState title="No settlements" description="Approved claims awaiting finance will be settled here." />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Settlement</th>
                  <th>Claim</th>
                  <th>Policy</th>
                  <th>Amount</th>
                  <th>Payment ref</th>
                  <th>Approved by</th>
                  <th>Status</th>
                  <th>Paid at</th>
                </tr>
              </thead>
              <tbody>
                {data.map((settlement) => (
                  <tr key={settlement.id}>
                    <td className="font-mono text-xs font-semibold text-navy-900">{settlement.settlementNumber}</td>
                    <td>
                      <Link href={`/claims/${settlement.claimId}`} className="font-mono text-xs text-emerald-700 hover:underline">
                        {settlement.claimNumber}
                      </Link>
                    </td>
                    <td className="font-mono text-xs text-slate-600">{settlement.policyNumber}</td>
                    <td className="font-semibold text-navy-900">{formatMoney(settlement.amountCents)}</td>
                    <td className="font-mono text-[10px] text-slate-500">{settlement.paymentReference ?? "—"}</td>
                    <td className="text-xs text-slate-500">{settlement.approvedByName}</td>
                    <td>
                      <StatusBadge status={settlement.status} />
                    </td>
                    <td className="text-xs text-slate-500">{formatDateTime(settlement.paidAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Card className="mt-6 bg-navy-950 text-white">
        <div className="flex items-start gap-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-emerald-600/20 text-emerald-300">
            <ShieldCheck size={20} />
          </div>
          <div>
            <p className="font-display text-lg font-semibold">Double-payment protection</p>
            <p className="mt-1 text-sm text-white/60">
              A unique constraint on <span className="font-mono text-xs text-gold-300">settlements.claim_id</span> plus the
              required <span className="font-mono text-xs text-gold-300">Idempotency-Key</span> header makes every payment
              replay-safe. Retrying the same request returns the original settlement; a different key is rejected.
            </p>
            <p className="mt-2 flex items-center gap-2 text-xs text-white/40">
              <Banknote size={13} /> Sandbox payments only — no real money moves.
            </p>
          </div>
        </div>
      </Card>
    </div>
  );
}

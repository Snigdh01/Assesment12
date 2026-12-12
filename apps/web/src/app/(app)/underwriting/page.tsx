"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, FileSearch } from "lucide-react";
import { Card, EmptyState, ErrorBanner, PageHeader, Spinner, Stat } from "@/components/ui";
import { quotesApi, reportsApi } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useAsync } from "@/lib/use-async";
import type { Quote } from "@/lib/types";

export default function UnderwritingPage() {
  const { hasRole } = useAuth();
  const reports = useAsync(() => reportsApi.underwriting(), []);
  const quotes = useAsync(() => quotesApi.list("status=quoted&pageSize=50"), []);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const canDecide = hasRole("underwriter", "admin");

  async function decide(quote: Quote, decision: string) {
    setBusy(quote.id);
    setError(null);
    try {
      await quotesApi.underwrite(quote.id, { decision, notes: `Decision recorded from underwriting queue (${decision}).` });
      reports.reload();
      quotes.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Decision failed");
    } finally {
      setBusy(null);
    }
  }

  const referred = (quotes.data?.data ?? []).filter((q) => q.underwritingStatus !== "approved");
  const dist = reports.data?.riskDistribution ?? {};

  return (
    <div>
      <PageHeader
        eyebrow="Underwriting"
        title="Referral queue"
        description="Quotes and endorsements that exceeded the automatic risk threshold require a human decision."
      />

      <ErrorBanner message={error || reports.error} onDismiss={() => setError(null)} />

      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Open referrals" value={referred.length} hint="Awaiting a decision" />
        <Stat label="High risk" value={dist.high ?? 0} accent="red" hint="Risk score ≥ 65" />
        <Stat label="Medium risk" value={dist.medium ?? 0} accent="gold" hint="Risk score 40–64" />
      </div>

      <Card className="mt-6">
        <h2 className="font-display text-lg font-semibold text-navy-950">Referred quotes</h2>
        {quotes.loading || reports.loading ? (
          <Spinner />
        ) : referred.length === 0 ? (
          <EmptyState title="No open referrals" description="Quotes that need manual underwriting will appear here." />
        ) : (
          <div className="mt-4 table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Quote</th>
                  <th>Customer</th>
                  <th>Product</th>
                  <th>Risk</th>
                  <th>Premium</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {referred.map((quote) => (
                  <tr key={quote.id}>
                    <td>
                      <Link href={`/quotes/${quote.id}`} className="font-mono text-xs font-semibold text-emerald-700 hover:underline">
                        {quote.quoteNumber}
                      </Link>
                    </td>
                    <td className="font-medium text-navy-900">{quote.customerName}</td>
                    <td>{quote.product.name}</td>
                    <td>
                      <span className={quote.riskScore >= 65 ? "font-semibold text-red-600" : "font-semibold text-amber-600"}>{quote.riskScore}</span>
                    </td>
                    <td className="font-semibold text-navy-900">₹{(quote.totalPremiumCents / 100).toLocaleString("en-IN")}</td>
                    <td>
                      {canDecide ? (
                        <div className="flex gap-2">
                          <button type="button" className="btn-primary btn-sm" disabled={busy === quote.id} onClick={() => decide(quote, "approved")}>
                            Approve
                          </button>
                          <button type="button" className="btn-outline btn-sm" disabled={busy === quote.id} onClick={() => decide(quote, "declined")}>
                            Decline
                          </button>
                        </div>
                      ) : (
                        <Link href={`/quotes/${quote.id}`} className="link inline-flex items-center gap-1 text-xs">
                          Review <ArrowUpRight size={13} />
                        </Link>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="mt-6 bg-cream/60">
        <div className="flex items-center gap-2">
          <FileSearch size={18} className="text-emerald-700" />
          <p className="text-sm font-semibold text-navy-900">How referral works</p>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-slate-500">
          Risk scores are calculated from age, prior claims and claim-free years. Scores of 65 or above are automatically
          referred. Approval is required before the customer can accept the quote and issue a policy.
        </p>
      </Card>
    </div>
  );
}

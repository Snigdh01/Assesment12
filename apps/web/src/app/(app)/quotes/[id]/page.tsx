"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { ChevronLeft, FileCheck2, ShieldCheck } from "lucide-react";
import { Card, DetailRow, ErrorBanner, PageHeader, Spinner, StatusBadge, SuccessBanner } from "@/components/ui";
import { quotesApi } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDate, formatMoney, humanize } from "@/lib/format";
import { useAsync } from "@/lib/use-async";
import type { Quote } from "@/lib/types";

export default function QuoteDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { hasRole } = useAuth();
  const { data: quote, loading, error, reload } = useAsync<Quote>(() => quotesApi.get(params.id), [params.id]);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [decision, setDecision] = useState("approved");
  const [note, setNote] = useState("");

  async function run(action: () => Promise<unknown>, message: string) {
    setBusy(true);
    setActionError(null);
    try {
      await action();
      setSuccess(message);
      reload();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Action failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleAccept() {
    setBusy(true);
    setActionError(null);
    try {
      const result = await quotesApi.accept(params.id);
      router.push(`/policies/${result.policy.id}`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Unable to accept quote");
      setBusy(false);
    }
  }

  if (loading) return <Spinner label="Loading quote…" />;
  if (error) return <ErrorBanner message={error} />;
  if (!quote) return null;

  const canUnderwrite = hasRole("underwriter", "admin") && quote.status === "quoted" && quote.underwritingStatus !== "approved";
  const canAccept = quote.status === "quoted" && quote.underwritingStatus === "approved";
  const canDecline = quote.status === "quoted" && hasRole("policyholder", "agent", "admin");

  return (
    <div>
      <Link href="/quotes" className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-navy-800/60 hover:text-emerald-700">
        <ChevronLeft size={14} /> Back to quotes
      </Link>
      <PageHeader
        eyebrow="Quote"
        title={quote.quoteNumber}
        description={`${quote.product.name} for ${quote.customerName}`}
        actions={
          <div className="flex items-center gap-2">
            <StatusBadge status={quote.status} />
            <StatusBadge status={quote.underwritingStatus} />
          </div>
        }
      />

      <ErrorBanner message={actionError} onDismiss={() => setActionError(null)} />
      <SuccessBanner message={success} />

      <div className="grid gap-6 lg:grid-cols-[1.4fr_0.6fr]">
        <div className="space-y-6">
          <Card>
            <h2 className="font-display text-lg font-semibold text-navy-950">Premium breakdown</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl bg-cream/70 p-4">
                <p className="text-[10px] uppercase tracking-wider text-slate-400">Sum insured</p>
                <p className="mt-1 font-display text-xl font-semibold text-navy-950">{formatMoney(quote.sumInsuredCents)}</p>
              </div>
              <div className="rounded-xl bg-navy-950 p-4 text-white">
                <p className="text-[10px] uppercase tracking-wider text-white/50">Total premium</p>
                <p className="mt-1 font-display text-xl font-semibold text-gold-300">{formatMoney(quote.totalPremiumCents)}</p>
                <p className="text-[10px] text-white/40">incl. tax</p>
              </div>
            </div>
            <dl className="mt-4">
              <DetailRow label="Base premium" value={formatMoney(quote.basePremiumCents)} />
              <DetailRow label="Add-on premium" value={formatMoney(quote.addonPremiumCents)} />
              <DetailRow label="Taxes" value={formatMoney(quote.taxesCents)} />
              <DetailRow label="Deductible" value={formatMoney(quote.deductibleCents)} />
              <DetailRow label="Risk score" value={quote.riskScore} />
              <DetailRow label="Rating engine" value={quote.ratingEngine ?? "versioned engine"} />
              <DetailRow label="Rule version" value={<span className="font-mono text-xs">{quote.ruleVersion}</span>} />
            </dl>
          </Card>

          <Card>
            <h2 className="font-display text-lg font-semibold text-navy-950">Coverage schedule</h2>
            {quote.coverages.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">No coverage lines recorded.</p>
            ) : (
              <div className="mt-4 space-y-2">
                {quote.coverages.map((coverage) => (
                  <div key={coverage.code} className="flex items-start justify-between gap-4 rounded-xl bg-cream/60 p-3 ring-1 ring-navy-900/5">
                    <div>
                      <p className="text-sm font-semibold text-navy-900">{coverage.name}</p>
                      <p className="mt-0.5 text-xs text-slate-500">{coverage.description}</p>
                      <p className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        {humanize(coverage.coverageType)} · limit {formatMoney(coverage.limitCents ?? 0)}
                      </p>
                    </div>
                    <span className="shrink-0 text-sm font-semibold text-navy-900">{formatMoney(coverage.premiumCents ?? 0)}</span>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card>
            <h2 className="font-display text-lg font-semibold text-navy-950">Quote details</h2>
            <dl className="mt-3">
              <DetailRow label="Customer" value={quote.customerName} />
              <DetailRow label="Agent" value={quote.agentName ?? "Direct"} />
              <DetailRow label="Product" value={`${quote.product.name} (${quote.product.code})`} />
              <DetailRow label="Term" value={`${quote.termMonths} months`} />
              <DetailRow label="Valid until" value={formatDate(quote.validUntil)} />
              <DetailRow label="Created" value={formatDate(quote.createdAt)} />
              <DetailRow label="Notes" value={quote.notes ?? "—"} />
            </dl>
            {quote.policy ? (
              <div className="mt-4 flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
                <FileCheck2 size={16} /> Policy issued:
                <Link href={`/policies/${quote.policy.id}`} className="font-semibold underline">
                  {quote.policy.policyNumber}
                </Link>
              </div>
            ) : null}
          </Card>
        </div>

        <div className="space-y-4">
          {canAccept || canDecline ? (
            <Card>
              <h2 className="font-display text-lg font-semibold text-navy-950">Next step</h2>
              {canAccept ? (
                <>
                  <p className="mt-2 text-sm text-slate-500">
                    Accepting this quote issues an active policy effective today for {quote.termMonths} months.
                  </p>
                  <button type="button" className="btn-primary mt-4 w-full" onClick={handleAccept} disabled={busy}>
                    {busy ? "Issuing policy…" : "Accept & issue policy"}
                  </button>
                </>
              ) : (
                <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  Underwriting must approve this quote before it can be accepted.
                </p>
              )}
              {canDecline ? (
                <button
                  type="button"
                  className="btn-outline mt-2 w-full"
                  disabled={busy}
                  onClick={() => run(() => quotesApi.decline(params.id), "Quote declined")}
                >
                  Decline quote
                </button>
              ) : null}
            </Card>
          ) : null}

          {canUnderwrite ? (
            <Card>
              <h2 className="font-display text-lg font-semibold text-navy-950">Underwriting decision</h2>
              <p className="mt-1 text-xs text-slate-500">Risk score {quote.riskScore} — referred for manual review.</p>
              <div className="mt-4 space-y-3">
                <select className="input" value={decision} onChange={(e) => setDecision(e.target.value)}>
                  <option value="approved">Approve</option>
                  <option value="declined">Decline</option>
                  <option value="referred">Keep referred</option>
                </select>
                <textarea
                  className="input min-h-[90px]"
                  placeholder="Decision notes for the audit trail…"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
                <button
                  type="button"
                  className="btn-navy w-full"
                  disabled={busy}
                  onClick={() => run(() => quotesApi.underwrite(params.id, { decision, notes: note || undefined }), "Underwriting decision recorded")}
                >
                  {busy ? "Saving…" : "Record decision"}
                </button>
              </div>
            </Card>
          ) : null}

          <Card className="bg-cream/60">
            <div className="flex items-center gap-2 text-navy-900">
              <ShieldCheck size={18} className="text-emerald-700" />
              <p className="text-sm font-semibold">Why this matters</p>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-500">
              Every quote stores its rating rule version, risk score and underwriting outcome so the premium can be
              reconstructed and audited later.
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}

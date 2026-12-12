"use client";

import Link from "next/link";
import { useState } from "react";
import { Gavel } from "lucide-react";
import { EmptyState, ErrorBanner, Field, PageHeader, Spinner, StatusBadge } from "@/components/ui";
import { appealsApi, claimsApi } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDate, humanize } from "@/lib/format";
import { useAsync } from "@/lib/use-async";
import type { Appeal } from "@/lib/types";
import { cn } from "@/lib/cn";

export default function AppealsPage() {
  const { hasRole } = useAuth();
  const { data, loading, error, reload } = useAsync<Appeal[]>(() => appealsApi.list(), []);
  const [selected, setSelected] = useState<string | null>(null);
  const [form, setForm] = useState({ decision: "overturned", notes: "", amount: "" });
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const canDecide = hasRole("claims_officer", "underwriter", "admin");
  const pending = data?.filter((appeal) => appeal.status === "pending") ?? [];

  async function submit(appeal: Appeal) {
    setBusy(true);
    setActionError(null);
    try {
      await claimsApi.decideAppeal(appeal.id, {
        decision: form.decision,
        notes: form.notes,
        ...(form.decision === "overturned" && form.amount ? { approvedAmountCents: Math.round(Number(form.amount) * 100) } : {})
      });
      setSelected(null);
      setForm({ decision: "overturned", notes: "", amount: "" });
      reload();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Appeal decision failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Disputes"
        title="Appeals"
        description="Review appeals lodged against claim decisions. An overturned appeal approves the claim for settlement."
        actions={<span className="badge-amber">{pending.length} pending</span>}
      />

      <ErrorBanner message={actionError || error} onDismiss={() => setActionError(null)} />

      {loading ? (
        <Spinner label="Loading appeals…" />
      ) : !data?.length ? (
        <EmptyState title="No appeals" description="Appeals lodged by policyholders will appear here." />
      ) : (
        <div className="space-y-4">
          {data.map((appeal) => (
            <div key={appeal.id} className="card p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <Gavel size={16} className="text-navy-800" />
                    <span className="font-mono text-xs font-semibold text-navy-900">{appeal.appealNumber}</span>
                    <StatusBadge status={appeal.status} />
                  </div>
                  <p className="mt-1 text-sm text-slate-500">
                    Claim{" "}
                    <Link href={`/claims/${appeal.claimId}`} className="link">
                      {appeal.claimNumber}
                    </Link>{" "}
                    · {appeal.submittedByName} · {formatDate(appeal.createdAt)}
                  </p>
                </div>
                {canDecide && appeal.status === "pending" ? (
                  <button type="button" className="btn-navy btn-sm" onClick={() => setSelected(selected === appeal.id ? null : appeal.id)}>
                    {selected === appeal.id ? "Close" : "Decide"}
                  </button>
                ) : null}
              </div>
              <p className="mt-3 rounded-xl bg-cream/60 p-3 text-sm text-navy-900">{appeal.reason}</p>
              {appeal.decisionNotes ? <p className="mt-2 text-xs text-slate-500">Decision: {appeal.decisionNotes}</p> : null}

              {selected === appeal.id ? (
                <div className={cn("mt-4 grid gap-3 border-t border-navy-900/10 pt-4 sm:grid-cols-2")}>
                  <Field label="Decision">
                    <select className="input" value={form.decision} onChange={(e) => setForm({ ...form, decision: e.target.value })}>
                      <option value="overturned">Overturn — approve claim</option>
                      <option value="upheld">Uphold original decision</option>
                      <option value="rejected">Reject appeal</option>
                    </select>
                  </Field>
                  {form.decision === "overturned" ? (
                    <Field label="Approved amount (₹, optional)">
                      <input className="input" type="number" min={1} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="Defaults to approved amount" />
                    </Field>
                  ) : null}
                  <div className="sm:col-span-2">
                    <Field label="Decision notes (min 5 characters)">
                      <textarea className="input min-h-[80px]" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Reason for the appeal decision…" />
                    </Field>
                  </div>
                  <div className="sm:col-span-2">
                    <button type="button" className="btn-primary w-full" disabled={busy || form.notes.trim().length < 5} onClick={() => submit(appeal)}>
                      {busy ? "Recording…" : `Record ${humanize(form.decision)}`}
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

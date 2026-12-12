"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { CheckCircle2, ChevronLeft, CircleAlert, Download, FileText, Upload, XCircle } from "lucide-react";
import { Card, DetailRow, ErrorBanner, Field, PageHeader, Spinner, StatusBadge, SuccessBanner, Tabs } from "@/components/ui";
import { claimsApi } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatBytes, formatDate, formatDateTime, formatMoney, humanize } from "@/lib/format";
import { useAsync } from "@/lib/use-async";
import type { Claim } from "@/lib/types";
import { cn } from "@/lib/cn";

const TABS = [
  { value: "overview", label: "Overview" },
  { value: "evidence", label: "Evidence" },
  { value: "assessment", label: "Assessment" },
  { value: "history", label: "History" },
  { value: "resolution", label: "Appeals & settlement" }
];

const CATEGORIES = ["claim_form", "invoice", "medical_report", "police_report", "photograph", "other"];

function readFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? "");
      resolve(result.includes(",") ? result.slice(result.indexOf(",") + 1) : result);
    };
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

export default function ClaimDetailPage() {
  const params = useParams<{ id: string }>();
  const { hasRole } = useAuth();
  const claim = useAsync<Claim>(() => claimsApi.get(params.id), [params.id]);
  const [tab, setTab] = useState("overview");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [assessForm, setAssessForm] = useState({ findings: "", coverageEligible: true, recommended: "", exclusions: "" });
  const [decisionForm, setDecisionForm] = useState({ decision: "approved", amount: "", notes: "" });
  const [appealReason, setAppealReason] = useState("");
  const [appealDecision, setAppealDecision] = useState({ decision: "overturned", notes: "", amount: "" });
  const [docCategory, setDocCategory] = useState("claim_form");
  const [settleNote, setSettleNote] = useState("");

  async function run(action: () => Promise<unknown>, message: string) {
    setBusy(true);
    setError(null);
    try {
      await action();
      setSuccess(message);
      claim.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed");
    } finally {
      setBusy(false);
    }
  }

  if (claim.loading) return <Spinner label="Loading claim…" />;
  if (claim.error) return <ErrorBanner message={claim.error} />;
  if (!claim.data) return null;
  const c = claim.data;

  const officer = hasRole("claims_officer", "admin");
  const finance = hasRole("finance_officer", "admin");
  const claimantSide = hasRole("policyholder", "agent", "admin");
  const canAssess = officer && c.status === "under_review";
  const canDecide = officer && c.status === "under_review";
  const canWithdraw = claimantSide && ["submitted", "incomplete", "under_review"].includes(c.status);
  const canAppeal = claimantSide && ["rejected", "approved", "settled", "closed"].includes(c.status);
  const canSettle = finance && c.status === "approved";
  const canUpload = ["submitted", "incomplete", "under_review"].includes(c.status);
  const pendingAppeal = c.appeals.find((a) => a.status === "pending");
  const cap = Math.max(0, c.amountClaimedCents - c.deductibleCents);

  async function handleUpload(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    setError(null);
    try {
      for (const file of Array.from(files)) {
        if (!["application/pdf", "image/png", "image/jpeg", "text/plain"].includes(file.type)) {
          throw new Error(`${file.name}: only PDF, PNG, JPEG or TXT are accepted`);
        }
        await claimsApi.addDocument(c.id, {
          fileName: file.name,
          mimeType: file.type,
          category: docCategory,
          contentBase64: await readFile(file)
        });
      }
      setSuccess("Evidence uploaded and audited");
      claim.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setBusy(false);
    }
  }

  async function download(documentId: string, fileName: string) {
    try {
      const blob = await claimsApi.downloadDocument(documentId);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = fileName;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Download failed");
    }
  }

  return (
    <div>
      <Link href="/claims" className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-navy-800/60 hover:text-emerald-700">
        <ChevronLeft size={14} /> Back to claims
      </Link>
      <PageHeader
        eyebrow={`Claim · ${humanize(c.claimType)}`}
        title={c.claimNumber}
        description={`${c.claimantName} · Policy ${c.policy.policyNumber}`}
        actions={
          <div className="flex items-center gap-2">
            <StatusBadge status={c.status} />
            <span className="text-xs text-slate-500">v{c.version}</span>
          </div>
        }
      />

      <ErrorBanner message={error} onDismiss={() => setError(null)} />
      <SuccessBanner message={success} />

      <div className="mb-6">
        <Tabs options={TABS} value={tab} onChange={setTab} />
      </div>

      {tab === "overview" ? (
        <div className="grid gap-6 lg:grid-cols-[1.4fr_0.6fr]">
          <div className="space-y-6">
            <Card>
              <h2 className="font-display text-lg font-semibold text-navy-950">Claim summary</h2>
              <dl className="mt-3">
                <DetailRow label="Claimant" value={c.claimantName} />
                <DetailRow label="Policy" value={<span className="font-mono text-xs">{c.policy.policyNumber}</span>} />
                <DetailRow label="Product" value={c.product.name} />
                <DetailRow label="Incident date" value={formatDate(c.incidentDate)} />
                <DetailRow label="Reported date" value={formatDate(c.reportedDate)} />
                <DetailRow label="Amount claimed" value={formatMoney(c.amountClaimedCents)} />
                <DetailRow label="Deductible" value={formatMoney(c.deductibleCents)} />
                <DetailRow label="Maximum payable" value={formatMoney(cap)} />
                <DetailRow label="Approved amount" value={c.approvedAmountCents ? formatMoney(c.approvedAmountCents) : "—"} />
                <DetailRow label="Assigned officer" value={c.assignedOfficerName ?? "Unassigned"} />
              </dl>
              <div className="mt-4 rounded-xl bg-cream/70 p-4">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Description</p>
                <p className="mt-1 text-sm leading-relaxed text-navy-900">{c.description}</p>
              </div>
            </Card>

            {c.completeness?.checks ? (
              <Card>
                <h2 className="font-display text-lg font-semibold text-navy-950">Eligibility checks</h2>
                <ul className="mt-3 space-y-2">
                  {c.completeness.checks.map((check) => (
                    <li key={check.code} className="flex items-start gap-2.5 rounded-xl bg-cream/60 px-3 py-2.5 text-sm">
                      {check.passed ? (
                        <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-600" />
                      ) : (
                        <XCircle size={16} className="mt-0.5 shrink-0 text-red-500" />
                      )}
                      <span>
                        <span className="font-medium text-navy-900">{check.label ?? humanize(check.code)}</span>
                        {check.detail ? <span className="block text-xs text-slate-500">{check.detail}</span> : null}
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            ) : null}
          </div>

          <div className="space-y-4">
            <Card className="bg-navy-950 text-white">
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-gold-300">Documents</p>
              <p className="mt-2 font-display text-3xl font-semibold">{c.documents.length}</p>
              <p className="mt-1 text-xs text-white/50">
                {c.completeness?.complete === false ? `Missing: ${(c.completeness.missing ?? []).join(", ")}` : "All required evidence received"}
              </p>
              <button type="button" className="btn mt-4 w-full border border-white/20 bg-white/5 text-white hover:bg-white/10" onClick={() => setTab("evidence")}>
                Review evidence
              </button>
            </Card>
            {canWithdraw ? (
              <button type="button" className="btn-outline w-full" disabled={busy} onClick={() => run(() => claimsApi.withdraw(c.id), "Claim withdrawn")}>
                Withdraw claim
              </button>
            ) : null}
            {canSettle ? (
              <Card>
                <h2 className="font-display text-lg font-semibold text-navy-950">Settle claim</h2>
                <p className="mt-1 text-sm text-slate-500">
                  Pay {formatMoney(c.approvedAmountCents ?? cap)} once. Settlement is idempotent and cannot be repeated.
                </p>
                <input className="input mt-3" placeholder="Optional settlement note" value={settleNote} onChange={(e) => setSettleNote(e.target.value)} />
                <button
                  type="button"
                  className="btn-primary mt-3 w-full"
                  disabled={busy}
                  onClick={() => run(() => claimsApi.settle(c.id, { note: settleNote || undefined }), "Settlement paid")}
                >
                  {busy ? "Processing…" : "Pay settlement"}
                </button>
              </Card>
            ) : null}
          </div>
        </div>
      ) : null}

      {tab === "evidence" ? (
        <div className="grid gap-6 lg:grid-cols-[1.3fr_0.7fr]">
          <Card>
            <h2 className="font-display text-lg font-semibold text-navy-950">Evidence register</h2>
            {c.documents.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">No documents uploaded.</p>
            ) : (
              <ul className="mt-4 space-y-2">
                {c.documents.map((doc) => (
                  <li key={doc.id} className="flex items-center justify-between gap-3 rounded-xl bg-cream/60 px-3 py-3 ring-1 ring-navy-900/5">
                    <div className="flex min-w-0 items-center gap-3">
                      <FileText size={18} className="shrink-0 text-emerald-700" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-navy-900">{doc.fileName}</p>
                        <p className="text-[10px] uppercase tracking-wider text-slate-400">
                          {humanize(doc.category)} · {formatBytes(doc.sizeBytes)} · {formatDate(doc.createdAt)}
                        </p>
                        <p className="mt-0.5 truncate font-mono text-[9px] text-slate-400">sha256 {doc.sha256.slice(0, 16)}…</p>
                      </div>
                    </div>
                    <button type="button" className="btn-outline btn-sm" onClick={() => download(doc.id, doc.fileName)}>
                      <Download size={14} /> Download
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {canUpload ? (
            <Card>
              <h2 className="font-display text-lg font-semibold text-navy-950">Add evidence</h2>
              <p className="mt-1 text-xs text-slate-500">Uploads are authorised and recorded in the audit trail.</p>
              <Field label="Document type">
                <select className="input mt-1" value={docCategory} onChange={(e) => setDocCategory(e.target.value)}>
                  {CATEGORIES.map((category) => (
                    <option key={category} value={category}>
                      {humanize(category)}
                    </option>
                  ))}
                </select>
              </Field>
              <label className="btn-outline mt-3 w-full cursor-pointer">
                <Upload size={16} /> Upload file
                <input
                  type="file"
                  className="hidden"
                  accept=".pdf,.png,.jpg,.jpeg,.txt"
                  onChange={(e) => {
                    handleUpload(e.target.files);
                    e.target.value = "";
                  }}
                />
              </label>
            </Card>
          ) : null}
        </div>
      ) : null}

      {tab === "assessment" ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <h2 className="font-display text-lg font-semibold text-navy-950">Assessment history</h2>
            {c.assessments.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">No assessment recorded.</p>
            ) : (
              <div className="mt-3 space-y-3">
                {c.assessments.map((assessment) => (
                  <div key={assessment.id} className="rounded-xl border border-navy-900/10 p-4">
                    <div className="flex items-center justify-between">
                      <StatusBadge status={assessment.coverageEligible ? "approved" : "rejected"} />
                      <span className="text-xs text-slate-400">{formatDateTime(assessment.createdAt)}</span>
                    </div>
                    <p className="mt-2 text-sm text-navy-900">{assessment.findings}</p>
                    <p className="mt-2 text-xs text-slate-500">Recommended {formatMoney(assessment.recommendedAmountCents)}</p>
                    {assessment.exclusions.length ? <p className="text-xs text-red-600">Exclusions: {assessment.exclusions.join(", ")}</p> : null}
                  </div>
                ))}
              </div>
            )}
            {c.decisionNotes ? (
              <div className="mt-4 rounded-xl bg-cream/70 p-4 text-sm text-navy-900">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Decision notes</p>
                <p className="mt-1">{c.decisionNotes}</p>
              </div>
            ) : null}
          </Card>

          {canAssess ? (
            <Card>
              <h2 className="font-display text-lg font-semibold text-navy-950">Record assessment</h2>
              <div className="mt-3 space-y-3">
                <Field label="Findings">
                  <textarea className="input min-h-[90px]" value={assessForm.findings} onChange={(e) => setAssessForm({ ...assessForm, findings: e.target.value })} placeholder="Damage verified against evidence…" />
                </Field>
                <label className="flex items-center gap-2 text-sm text-navy-900">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-emerald-600"
                    checked={assessForm.coverageEligible}
                    onChange={(e) => setAssessForm({ ...assessForm, coverageEligible: e.target.checked })}
                  />
                  Coverage applies to this loss
                </label>
                <Field label={`Recommended amount (₹, max ${formatMoney(cap)})`}>
                  <input className="input" type="number" min={0} max={cap / 100} value={assessForm.recommended} onChange={(e) => setAssessForm({ ...assessForm, recommended: e.target.value })} />
                </Field>
                <Field label="Exclusions (comma separated)">
                  <input className="input" value={assessForm.exclusions} onChange={(e) => setAssessForm({ ...assessForm, exclusions: e.target.value })} placeholder="e.g. cosmetic damage" />
                </Field>
                <button
                  type="button"
                  className="btn-primary w-full"
                  disabled={busy || assessForm.findings.trim().length < 10}
                  onClick={() =>
                    run(
                      () =>
                        claimsApi.assess(c.id, {
                          findings: assessForm.findings,
                          coverageEligible: assessForm.coverageEligible,
                          recommendedAmountCents: Math.round(Number(assessForm.recommended || 0) * 100),
                          exclusions: assessForm.exclusions ? assessForm.exclusions.split(",").map((s) => s.trim()).filter(Boolean) : []
                        }),
                      "Assessment recorded"
                    )
                  }
                >
                  Save assessment
                </button>
              </div>
            </Card>
          ) : null}

          {canDecide ? (
            <Card className={cn("lg:col-span-2", canAssess && "lg:col-span-2")}>
              <h2 className="font-display text-lg font-semibold text-navy-950">Claim decision</h2>
              <p className="mt-1 text-xs text-slate-500">
                A decision is final and concurrency-protected. An assessment is required before approval.
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <Field label="Decision">
                  <select className="input" value={decisionForm.decision} onChange={(e) => setDecisionForm({ ...decisionForm, decision: e.target.value })}>
                    <option value="approved">Approve</option>
                    <option value="rejected">Reject</option>
                  </select>
                </Field>
                {decisionForm.decision === "approved" ? (
                  <Field label={`Approved amount (₹, max ${formatMoney(cap)})`}>
                    <input className="input" type="number" min={1} max={cap / 100} value={decisionForm.amount} onChange={(e) => setDecisionForm({ ...decisionForm, amount: e.target.value })} />
                  </Field>
                ) : null}
              </div>
              <div className="mt-3">
                <Field label="Decision notes (min 5 characters)">
                  <textarea className="input min-h-[80px]" value={decisionForm.notes} onChange={(e) => setDecisionForm({ ...decisionForm, notes: e.target.value })} placeholder="Reason for the decision…" />
                </Field>
              </div>
              <button
                type="button"
                className={cn("mt-3 w-full", decisionForm.decision === "approved" ? "btn-primary" : "btn-danger")}
                disabled={busy || decisionForm.notes.trim().length < 5}
                onClick={() =>
                  run(
                    () =>
                      claimsApi.decide(c.id, {
                        decision: decisionForm.decision,
                        ...(decisionForm.decision === "approved" ? { approvedAmountCents: Math.round(Number(decisionForm.amount) * 100) } : {}),
                        notes: decisionForm.notes
                      }),
                    `Claim ${decisionForm.decision}`
                  )
                }
              >
                Confirm {decisionForm.decision === "approved" ? "approval" : "rejection"}
              </button>
            </Card>
          ) : null}
        </div>
      ) : null}

      {tab === "history" ? (
        <Card>
          <h2 className="font-display text-lg font-semibold text-navy-950">Status history</h2>
          <ol className="mt-4 space-y-4">
            {c.history.map((entry, index) => (
              <li key={index} className="relative border-l-2 border-emerald-600/20 pl-4">
                <span className="absolute -left-[5px] top-1.5 h-2 w-2 rounded-full bg-emerald-600" />
                <div className="flex flex-wrap items-center gap-2">
                  {entry.fromStatus ? <StatusBadge status={entry.fromStatus} /> : null}
                  <span className="text-xs text-slate-400">→</span>
                  <StatusBadge status={entry.toStatus} />
                  <span className="text-xs text-slate-400">{formatDateTime(entry.createdAt)}</span>
                </div>
                <p className="mt-1 text-sm text-navy-900">{entry.notes ?? "—"}</p>
                <p className="text-xs text-slate-400">{entry.actorName ?? "System"}</p>
              </li>
            ))}
          </ol>
        </Card>
      ) : null}

      {tab === "resolution" ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <h2 className="font-display text-lg font-semibold text-navy-950">Appeals</h2>
            {c.appeals.length === 0 ? <p className="mt-3 text-sm text-slate-500">No appeals lodged.</p> : (
              <div className="mt-3 space-y-3">
                {c.appeals.map((appeal) => (
                  <div key={appeal.id} className="rounded-xl border border-navy-900/10 p-4">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-semibold text-navy-900">{appeal.appealNumber}</span>
                      <StatusBadge status={appeal.status} />
                    </div>
                    <p className="mt-2 text-sm text-navy-900">{appeal.reason}</p>
                    {appeal.decisionNotes ? <p className="mt-1 text-xs text-slate-500">{appeal.decisionNotes}</p> : null}
                  </div>
                ))}
              </div>
            )}

            {canAppeal && !pendingAppeal ? (
              <div className="mt-4 border-t border-navy-900/10 pt-4">
                <Field label="Appeal reason (min 20 characters)">
                  <textarea className="input min-h-[80px]" value={appealReason} onChange={(e) => setAppealReason(e.target.value)} placeholder="Explain why the decision should be reviewed…" />
                </Field>
                <button
                  type="button"
                  className="btn-navy mt-3 w-full"
                  disabled={busy || appealReason.trim().length < 20}
                  onClick={() => run(() => claimsApi.appeal(c.id, appealReason), "Appeal lodged")}
                >
                  Lodge appeal
                </button>
              </div>
            ) : null}

            {pendingAppeal && (hasRole("claims_officer", "underwriter", "admin")) ? (
              <div className="mt-4 rounded-xl bg-amber-50 p-4 ring-1 ring-amber-200">
                <p className="flex items-center gap-2 text-sm font-semibold text-amber-800">
                  <CircleAlert size={16} /> Appeal {pendingAppeal.appealNumber} awaiting decision
                </p>
                <div className="mt-3 space-y-2">
                  <select className="input" value={appealDecision.decision} onChange={(e) => setAppealDecision({ ...appealDecision, decision: e.target.value })}>
                    <option value="overturned">Overturn (approve claim)</option>
                    <option value="upheld">Uphold original decision</option>
                    <option value="rejected">Reject appeal</option>
                  </select>
                  {appealDecision.decision === "overturned" ? (
                    <input className="input" type="number" placeholder={`Amount (max ₹${(cap / 100).toLocaleString("en-IN")})`} value={appealDecision.amount} onChange={(e) => setAppealDecision({ ...appealDecision, amount: e.target.value })} />
                  ) : null}
                  <textarea className="input min-h-[70px]" placeholder="Decision notes…" value={appealDecision.notes} onChange={(e) => setAppealDecision({ ...appealDecision, notes: e.target.value })} />
                  <button
                    type="button"
                    className="btn-primary w-full"
                    disabled={busy || appealDecision.notes.trim().length < 5}
                    onClick={() =>
                      run(
                        () =>
                          claimsApi.decideAppeal(pendingAppeal.id, {
                            decision: appealDecision.decision,
                            notes: appealDecision.notes,
                            ...(appealDecision.decision === "overturned" && appealDecision.amount ? { approvedAmountCents: Math.round(Number(appealDecision.amount) * 100) } : {})
                          }),
                        "Appeal decided"
                      )
                    }
                  >
                    Record appeal decision
                  </button>
                </div>
              </div>
            ) : null}
          </Card>

          <Card>
            <h2 className="font-display text-lg font-semibold text-navy-950">Settlement</h2>
            {c.settlement ? (
              <dl className="mt-3">
                <DetailRow label="Settlement" value={<span className="font-mono text-xs">{c.settlement.settlementNumber}</span>} />
                <DetailRow label="Amount" value={formatMoney(c.settlement.amountCents)} />
                <DetailRow label="Status" value={<StatusBadge status={c.settlement.status} />} />
                <DetailRow label="Payment reference" value={<span className="font-mono text-xs">{c.settlement.paymentReference}</span>} />
                <DetailRow label="Paid at" value={formatDateTime(c.settlement.paidAt)} />
              </dl>
            ) : (
              <div className="mt-3 rounded-xl bg-cream/60 px-4 py-8 text-center text-sm text-slate-500">
                {c.status === "approved"
                  ? "Approved and awaiting settlement by finance."
                  : "Settlement becomes available once the claim is approved."}
              </div>
            )}
            {canSettle ? (
              <button
                type="button"
                className="btn-primary mt-4 w-full"
                disabled={busy}
                onClick={() => run(() => claimsApi.settle(c.id, {}), "Settlement paid")}
              >
                Pay {formatMoney(c.approvedAmountCents ?? cap)} now
              </button>
            ) : null}
          </Card>
        </div>
      ) : null}
    </div>
  );
}

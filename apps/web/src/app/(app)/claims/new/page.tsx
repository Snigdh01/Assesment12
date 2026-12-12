"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, FileText, Trash2, Upload } from "lucide-react";
import { Card, ErrorBanner, Field, PageHeader, Spinner } from "@/components/ui";
import { claimsApi, policiesApi } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatMoney, todayDate } from "@/lib/format";
import { useAsync } from "@/lib/use-async";
import type { Paginated, Policy } from "@/lib/types";

const CLAIM_TYPES = [
  "accident",
  "theft",
  "hospitalisation",
  "critical_illness",
  "flood",
  "fire",
  "baggage",
  "trip_cancellation",
  "other"
];

const DOCUMENT_CATEGORIES = [
  { value: "claim_form", label: "Claim form" },
  { value: "invoice", label: "Invoice / bill" },
  { value: "medical_report", label: "Medical report" },
  { value: "police_report", label: "Police report" },
  { value: "photograph", label: "Photograph" },
  { value: "other", label: "Other supporting document" }
];

interface UploadDoc {
  fileName: string;
  mimeType: string;
  category: string;
  contentBase64: string;
  sizeBytes: number;
}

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

export default function NewClaimPage() {
  const router = useRouter();
  const params = useSearchParams();
  const { hasRole } = useAuth();
  const policies = useAsync<Paginated<Policy>>(() => policiesApi.list("pageSize=100"), []);
  const [policyId, setPolicyId] = useState(params.get("policy") ?? "");
  const [incidentDate, setIncidentDate] = useState(todayDate());
  const [claimType, setClaimType] = useState("accident");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [coverageCode, setCoverageCode] = useState("");
  const [docs, setDocs] = useState<UploadDoc[]>([]);
  const [category, setCategory] = useState("claim_form");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const policy = useMemo(() => policies.data?.data.find((p) => p.id === policyId), [policies.data, policyId]);
  const coverages = policy?.coverages ?? [];
  const requiresMedical = Number(amount || 0) * 100 > 5_000_000;
  const present = new Set(docs.map((d) => d.category));
  const missing = ["claim_form", "invoice", ...(requiresMedical ? ["medical_report"] : [])].filter((c) => !present.has(c));

  useEffect(() => {
    if (!policyId && policies.data?.data.length) {
      const active = policies.data.data.find((p) => p.status === "active");
      if (active) setPolicyId(active.id);
    }
  }, [policies.data, policyId]);

  async function addFiles(files: FileList | null) {
    if (!files?.length) return;
    setError(null);
    try {
      const uploaded: UploadDoc[] = [];
      for (const file of Array.from(files)) {
        if (!["application/pdf", "image/png", "image/jpeg", "text/plain"].includes(file.type)) {
          throw new Error(`${file.name}: only PDF, PNG, JPEG or TXT are accepted`);
        }
        if (file.size > 5 * 1024 * 1024) throw new Error(`${file.name} exceeds the 5 MB limit`);
        uploaded.push({
          fileName: file.name,
          mimeType: file.type,
          category,
          contentBase64: await readFile(file),
          sizeBytes: file.size
        });
      }
      setDocs((current) => [...current, ...uploaded]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to read file");
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!policyId) {
      setError("Select a policy");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const claim = await claimsApi.create({
        policyId,
        incidentDate,
        claimType,
        description,
        amountClaimedCents: Math.round(Number(amount) * 100),
        ...(coverageCode ? { coverageCode } : {}),
        documents: docs.map(({ fileName, mimeType, category: docCategory, contentBase64 }) => ({
          fileName,
          mimeType,
          category: docCategory,
          contentBase64
        }))
      });
      router.push(`/claims/${claim.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to submit claim");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <Link href="/claims" className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-navy-800/60 hover:text-emerald-700">
        <ChevronLeft size={14} /> Back to claims
      </Link>
      <PageHeader
        eyebrow="Claims"
        title="File a claim"
        description="Provide the incident details and supporting evidence. Eligibility is checked against your policy before the claim is accepted."
      />

      <ErrorBanner message={error || policies.error} onDismiss={() => setError(null)} />

      {policies.loading ? (
        <Spinner label="Loading policies…" />
      ) : !policies.data?.data.length ? (
        <Card>
          <p className="text-sm text-slate-600">
            You have no policies eligible for a claim.{" "}
            <Link href="/quotes/new" className="link">
              Get a quote first
            </Link>
            .
          </p>
        </Card>
      ) : (
        <form onSubmit={handleSubmit} className="grid gap-6 lg:grid-cols-[1.3fr_0.7fr]">
          <div className="space-y-6">
            <Card>
              <h2 className="font-display text-lg font-semibold text-navy-950">Incident details</h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <Field label="Policy">
                  <select className="input" required value={policyId} onChange={(e) => { setPolicyId(e.target.value); setCoverageCode(""); }}>
                    <option value="">Select policy…</option>
                    {policies.data.data.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.policyNumber} — {p.product?.name} ({p.status})
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Incident date">
                  <input className="input" type="date" required max={todayDate()} value={incidentDate} onChange={(e) => setIncidentDate(e.target.value)} />
                </Field>
                <Field label="Claim type">
                  <select className="input" value={claimType} onChange={(e) => setClaimType(e.target.value)}>
                    {CLAIM_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {type.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Coverage (optional)">
                  <select className="input" value={coverageCode} onChange={(e) => setCoverageCode(e.target.value)}>
                    <option value="">Auto-detect from policy</option>
                    {coverages.map((coverage) => (
                      <option key={coverage.code} value={coverage.code}>
                        {coverage.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Amount claimed (₹)" hint={requiresMedical ? "Claims above ₹50,000 also require a medical report." : undefined}>
                  <input className="input" type="number" required min={1} step={100} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="45000" />
                </Field>
              </div>
              <div className="mt-4">
                <Field label="What happened?">
                  <textarea
                    className="input min-h-[110px]"
                    required
                    minLength={10}
                    maxLength={2000}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Describe the incident, damage and circumstances…"
                  />
                </Field>
              </div>
              {policy ? (
                <p className="mt-3 rounded-lg bg-cream/70 px-3 py-2 text-xs text-slate-500">
                  Policy period {policy.effectiveDate} → {policy.expiryDate} · Sum insured {formatMoney(policy.sumInsuredCents)} · Deductible{" "}
                  {formatMoney(policy.deductibleCents)}
                </p>
              ) : null}
            </Card>

            <Card>
              <h2 className="font-display text-lg font-semibold text-navy-950">Supporting evidence</h2>
              <p className="mt-1 text-xs text-slate-500">
                Required: claim form and invoice. A medical report is required for claims above ₹50,000. Accepted formats: PDF, PNG, JPEG, TXT (max 5 MB).
              </p>
              <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
                <Field label="Document type">
                  <select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
                    {DOCUMENT_CATEGORIES.map((item) => (
                      <option key={item.value} value={item.value}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </Field>
                <label className="btn-outline cursor-pointer">
                  <Upload size={16} /> Choose files
                  <input
                    type="file"
                    className="hidden"
                    multiple
                    accept=".pdf,.png,.jpg,.jpeg,.txt"
                    onChange={(e) => {
                      addFiles(e.target.files);
                      e.target.value = "";
                    }}
                  />
                </label>
              </div>

              {docs.length > 0 ? (
                <ul className="mt-4 space-y-2">
                  {docs.map((doc, index) => (
                    <li key={`${doc.fileName}-${index}`} className="flex items-center justify-between gap-3 rounded-xl bg-cream/60 px-3 py-2 ring-1 ring-navy-900/5">
                      <div className="flex min-w-0 items-center gap-2">
                        <FileText size={16} className="shrink-0 text-emerald-700" />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-navy-900">{doc.fileName}</p>
                          <p className="text-[10px] uppercase tracking-wider text-slate-400">
                            {doc.category.replace(/_/g, " ")} · {(doc.sizeBytes / 1024).toFixed(0)} KB
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="text-slate-400 hover:text-red-600"
                        onClick={() => setDocs((current) => current.filter((_, i) => i !== index))}
                        aria-label={`Remove ${doc.fileName}`}
                      >
                        <Trash2 size={16} />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-4 rounded-xl border border-dashed border-navy-900/15 px-4 py-8 text-center text-sm text-slate-400">
                  No documents attached yet.
                </p>
              )}

              {missing.length > 0 ? (
                <p className="mt-3 text-xs text-amber-700">
                  Still required: {missing.map((m) => m.replace(/_/g, " ")).join(", ")}
                </p>
              ) : null}
            </Card>
          </div>

          <div>
            <div className="sticky top-6 space-y-4">
              <Card className="bg-navy-950 text-white">
                <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-gold-300">Claim summary</p>
                <dl className="mt-3 space-y-2 text-sm">
                  <div className="flex justify-between text-white/60">
                    <dt>Policy</dt>
                    <dd className="font-mono text-xs text-white">{policy?.policyNumber ?? "—"}</dd>
                  </div>
                  <div className="flex justify-between text-white/60">
                    <dt>Amount</dt>
                    <dd className="font-semibold text-white">{amount ? formatMoney(Math.round(Number(amount) * 100)) : "—"}</dd>
                  </div>
                  <div className="flex justify-between text-white/60">
                    <dt>Documents</dt>
                    <dd className="font-semibold text-white">{docs.length}</dd>
                  </div>
                </dl>
                <p className="mt-4 rounded-lg bg-white/5 p-3 text-[11px] leading-relaxed text-white/50">
                  The deductible is applied during assessment. A duplicate claim for the same incident, type and amount will
                  be rejected.
                </p>
                <button type="submit" className="btn-gold mt-5 w-full" disabled={submitting}>
                  {submitting ? "Submitting…" : "Submit claim"}
                </button>
              </Card>
              {hasRole("claims_officer") ? (
                <p className="text-xs text-slate-400">Claims officers cannot submit claims on behalf of customers.</p>
              ) : null}
            </div>
          </div>
        </form>
      )}
    </div>
  );
}

"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { ChevronLeft, FilePlus2, RefreshCw, ShieldCheck } from "lucide-react";
import { Card, DetailRow, ErrorBanner, Field, PageHeader, Spinner, StatusBadge, SuccessBanner, Tabs } from "@/components/ui";
import { claimsApi, policiesApi } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDate, formatMoney, humanize, todayDate } from "@/lib/format";
import { useAsync } from "@/lib/use-async";
import type { Claim, Endorsement, Paginated, Policy, Renewal } from "@/lib/types";

const TABS = [
  { value: "overview", label: "Overview" },
  { value: "coverage", label: "Coverage" },
  { value: "parties", label: "Insured parties" },
  { value: "endorsements", label: "Endorsements" },
  { value: "renewals", label: "Renewals" },
  { value: "claims", label: "Claims" }
];

export default function PolicyDetailPage() {
  const params = useParams<{ id: string }>();
  const { hasRole } = useAuth();
  const policy = useAsync<Policy>(() => policiesApi.get(params.id), [params.id]);
  const [tab, setTab] = useState("overview");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const endorsements = useAsync<Endorsement[]>(() => policiesApi.endorsements(params.id), [params.id]);
  const renewals = useAsync<Renewal[]>(() => policiesApi.renewals(params.id), [params.id]);
  const claims = useAsync<Paginated<Claim>>(() => claimsApi.list(`pageSize=50`), []);

  const [endorsementType, setEndorsementType] = useState("add_insured");
  const [fullName, setFullName] = useState("");
  const [relationship, setRelationship] = useState("spouse");
  const [coverageCode, setCoverageCode] = useState("");
  const [insuredPartyId, setInsuredPartyId] = useState("");

  const policyClaims = useMemo(
    () => (claims.data?.data ?? []).filter((claim) => claim.policyId === params.id),
    [claims.data, params.id]
  );

  async function run(action: () => Promise<unknown>, message: string, reloads: Array<() => void> = []) {
    setBusy(true);
    setError(null);
    try {
      await action();
      setSuccess(message);
      reloads.forEach((reload) => reload());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed");
    } finally {
      setBusy(false);
    }
  }

  if (policy.loading) return <Spinner label="Loading policy…" />;
  if (policy.error) return <ErrorBanner message={policy.error} />;
  if (!policy.data) return null;
  const p = policy.data;

  const canService = hasRole("policyholder", "agent", "admin");
  const isActive = p.status === "active";

  async function requestEndorsement(event: React.FormEvent) {
    event.preventDefault();
    const details: Record<string, unknown> =
      endorsementType === "add_insured"
        ? { fullName, relationship }
        : endorsementType === "change_coverage"
          ? { coverageCode }
          : endorsementType === "remove_insured"
            ? { insuredPartyId }
            : { note: "Address or vehicle update requested in console" };
    await run(
      () => policiesApi.requestEndorsement(params.id, { type: endorsementType, effectiveDate: todayDate(), details }),
      "Endorsement requested and sent to underwriting",
      [endorsements.reload]
    );
    setFullName("");
  }

  return (
    <div>
      <Link href="/policies" className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-navy-800/60 hover:text-emerald-700">
        <ChevronLeft size={14} /> Back to policies
      </Link>
      <PageHeader
        eyebrow="Policy schedule"
        title={p.policyNumber}
        description={`${p.product.name} · ${p.customerName}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={p.status} />
            {isActive ? (
              <Link href={`/claims/new?policy=${p.id}`} className="btn-primary btn-sm">
                File a claim
              </Link>
            ) : null}
          </div>
        }
      />

      <ErrorBanner message={error} onDismiss={() => setError(null)} />
      <SuccessBanner message={success} />

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <Tabs options={TABS} value={tab} onChange={setTab} />
        {p.daysToExpiry <= 30 && p.daysToExpiry >= 0 ? (
          <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">
            Expires in {p.daysToExpiry} days
          </span>
        ) : null}
      </div>

      {tab === "overview" ? (
        <div className="grid gap-6 lg:grid-cols-[1.4fr_0.6fr]">
          <Card>
            <h2 className="font-display text-lg font-semibold text-navy-950">Policy summary</h2>
            <dl className="mt-3">
              <DetailRow label="Policyholder" value={p.customerName} />
              <DetailRow label="Email" value={p.customerEmail ?? "—"} />
              <DetailRow label="Agent" value={p.agentName ?? "Direct"} />
              <DetailRow label="Product" value={`${p.product.name} (${p.product.code})`} />
              <DetailRow label="Effective date" value={formatDate(p.effectiveDate)} />
              <DetailRow label="Expiry date" value={formatDate(p.expiryDate)} />
              <DetailRow label="Sum insured" value={formatMoney(p.sumInsuredCents)} />
              <DetailRow label="Deductible" value={formatMoney(p.deductibleCents)} />
              <DetailRow label="Annual premium" value={formatMoney(p.annualPremiumCents)} />
              <DetailRow label="Waiting period" value={`${p.product.waitingPeriodDays} days`} />
              <DetailRow label="Rule version" value={<span className="font-mono text-xs">{p.ruleVersion}</span>} />
            </dl>
          </Card>
          <Card className="bg-navy-950 text-white">
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-gold-300">Claim activity</p>
            <div className="mt-4 space-y-2">
              {Object.keys(p.claimCounts).length === 0 ? (
                <p className="text-sm text-white/50">No claims on this policy.</p>
              ) : (
                Object.entries(p.claimCounts).map(([status, count]) => (
                  <div key={status} className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-2 text-sm">
                    <StatusBadge status={status} />
                    <span className="font-semibold">{count}</span>
                  </div>
                ))
              )}
            </div>
            <div className="mt-6 rounded-xl border border-white/10 p-4">
              <p className="flex items-center gap-2 text-sm font-semibold">
                <ShieldCheck size={16} className="text-emerald-400" /> Continuous cover
              </p>
              <p className="mt-1 text-xs leading-relaxed text-white/50">
                Keep your policy active to remain eligible for claims. Renewals can be requested before expiry.
              </p>
            </div>
          </Card>
        </div>
      ) : null}

      {tab === "coverage" ? (
        <Card>
          <h2 className="font-display text-lg font-semibold text-navy-950">Coverage schedule</h2>
          <div className="mt-4 space-y-2">
            {p.coverages.map((coverage) => (
              <div key={coverage.code} className="flex items-start justify-between gap-4 rounded-xl bg-cream/60 p-4 ring-1 ring-navy-900/5">
                <div>
                  <p className="text-sm font-semibold text-navy-900">{coverage.name}</p>
                  <p className="mt-0.5 text-xs text-slate-500">{coverage.description}</p>
                  <p className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    {humanize(coverage.coverageType)}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-sm font-semibold text-navy-900">{formatMoney(coverage.limitCents)}</p>
                  <p className="text-[10px] text-slate-400">deductible {formatMoney(coverage.deductibleCents)}</p>
                </div>
              </div>
            ))}
          </div>
        </Card>
      ) : null}

      {tab === "parties" ? (
        <Card>
          <h2 className="font-display text-lg font-semibold text-navy-950">Insured parties</h2>
          <div className="mt-4 table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Relationship</th>
                  <th>Date of birth</th>
                  <th>ID reference</th>
                </tr>
              </thead>
              <tbody>
                {p.insuredParties.map((party) => (
                  <tr key={party.id}>
                    <td className="font-medium text-navy-900">{party.fullName}</td>
                    <td>{humanize(party.relationship)}</td>
                    <td>{party.dateOfBirth ? formatDate(party.dateOfBirth) : "—"}</td>
                    <td className="font-mono text-xs">{party.idReferenceMasked ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}

      {tab === "endorsements" ? (
        <div className="grid gap-6 lg:grid-cols-[1.3fr_0.7fr]">
          <Card>
            <h2 className="font-display text-lg font-semibold text-navy-950">Endorsement history</h2>
            {endorsements.loading ? (
              <Spinner />
            ) : endorsements.data?.length ? (
              <div className="mt-4 space-y-2">
                {endorsements.data.map((endorsement) => (
                  <div key={endorsement.id} className="rounded-xl border border-navy-900/10 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-mono text-xs font-semibold text-navy-900">{endorsement.endorsementNumber}</p>
                        <p className="mt-0.5 text-sm font-medium text-navy-900">{humanize(endorsement.type)}</p>
                        <p className="text-xs text-slate-500">Effective {formatDate(endorsement.effectiveDate)}</p>
                      </div>
                      <StatusBadge status={endorsement.status} />
                    </div>
                    <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                      <span>Premium delta {formatMoney(endorsement.premiumDeltaCents)}</span>
                      <span>{endorsement.requesterName ?? "—"}</span>
                    </div>
                    {hasRole("underwriter", "admin") && endorsement.status === "pending" ? (
                      <div className="mt-3 flex gap-2">
                        <button
                          type="button"
                          className="btn-primary btn-sm"
                          disabled={busy}
                          onClick={() => run(() => policiesApi.decideEndorsement(endorsement.id, { decision: "approved" }), "Endorsement approved", [endorsements.reload, policy.reload])}
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          className="btn-outline btn-sm"
                          disabled={busy}
                          onClick={() => run(() => policiesApi.decideEndorsement(endorsement.id, { decision: "rejected" }), "Endorsement rejected", [endorsements.reload])}
                        >
                          Reject
                        </button>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-sm text-slate-500">No endorsements requested.</p>
            )}
          </Card>

          {canService && isActive ? (
            <Card>
              <h2 className="font-display text-lg font-semibold text-navy-950">Request an endorsement</h2>
              <form onSubmit={requestEndorsement} className="mt-4 space-y-3">
                <Field label="Endorsement type">
                  <select className="input" value={endorsementType} onChange={(e) => setEndorsementType(e.target.value)}>
                    <option value="add_insured">Add insured party</option>
                    <option value="remove_insured">Remove insured party</option>
                    <option value="change_coverage">Change coverage</option>
                    <option value="change_address">Change address</option>
                    <option value="change_vehicle">Change vehicle</option>
                  </select>
                </Field>
                {endorsementType === "add_insured" ? (
                  <>
                    <Field label="Full name">
                      <input className="input" required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Synthetic Spouse" />
                    </Field>
                    <Field label="Relationship">
                      <select className="input" value={relationship} onChange={(e) => setRelationship(e.target.value)}>
                        <option value="spouse">Spouse</option>
                        <option value="child">Child</option>
                        <option value="parent">Parent</option>
                        <option value="family">Family</option>
                      </select>
                    </Field>
                  </>
                ) : null}
                {endorsementType === "change_coverage" ? (
                  <Field label="Coverage">
                    <select className="input" required value={coverageCode} onChange={(e) => setCoverageCode(e.target.value)}>
                      <option value="">Select coverage…</option>
                      {p.coverages.map((coverage) => (
                        <option key={coverage.code} value={coverage.code}>
                          {coverage.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                ) : null}
                {endorsementType === "remove_insured" ? (
                  <Field label="Insured party">
                    <select className="input" required value={insuredPartyId} onChange={(e) => setInsuredPartyId(e.target.value)}>
                      <option value="">Select party…</option>
                      {p.insuredParties.map((party) => (
                        <option key={party.id} value={party.id}>
                          {party.fullName}
                        </option>
                      ))}
                    </select>
                  </Field>
                ) : null}
                <button type="submit" className="btn-primary w-full" disabled={busy}>
                  Submit for approval
                </button>
              </form>
            </Card>
          ) : null}
        </div>
      ) : null}

      {tab === "renewals" ? (
        <div className="grid gap-6 lg:grid-cols-[1.3fr_0.7fr]">
          <Card>
            <h2 className="font-display text-lg font-semibold text-navy-950">Renewal history</h2>
            {renewals.loading ? (
              <Spinner />
            ) : renewals.data?.length ? (
              <div className="mt-4 space-y-2">
                {renewals.data.map((renewal) => (
                  <div key={renewal.id} className="rounded-xl border border-navy-900/10 p-4">
                    <div className="flex items-center justify-between">
                      <p className="font-mono text-xs font-semibold text-navy-900">{renewal.renewalNumber}</p>
                      <StatusBadge status={renewal.status} />
                    </div>
                    <p className="mt-1 text-sm text-navy-900">
                      {formatDate(renewal.effectiveDate)} → {formatDate(renewal.expiryDate)}
                    </p>
                    <p className="text-xs text-slate-500">New premium {formatMoney(renewal.newPremiumCents)}</p>
                    {renewal.status === "offered" && canService ? (
                      <button
                        type="button"
                        className="btn-primary btn-sm mt-3"
                        disabled={busy}
                        onClick={() => run(() => policiesApi.acceptRenewal(renewal.id), "Renewal accepted", [policy.reload, renewals.reload])}
                      >
                        Accept renewal
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-sm text-slate-500">No renewals offered.</p>
            )}
          </Card>
          {canService ? (
            <Card>
              <RefreshCw size={20} className="text-emerald-700" />
              <h2 className="mt-2 font-display text-lg font-semibold text-navy-950">Renew this policy</h2>
              <p className="mt-1 text-sm text-slate-500">
                Generate a renewal offer at 5% above the current annual premium, extending the term by 12 months.
              </p>
              <button
                type="button"
                className="btn-primary mt-4 w-full"
                disabled={busy || !["active", "expired", "lapsed"].includes(p.status)}
                onClick={() => run(() => policiesApi.offerRenewal(params.id), "Renewal offer created", [renewals.reload])}
              >
                <FilePlus2 size={16} /> Generate renewal offer
              </button>
            </Card>
          ) : null}
        </div>
      ) : null}

      {tab === "claims" ? (
        <Card>
          <h2 className="font-display text-lg font-semibold text-navy-950">Claims on this policy</h2>
          {claims.loading ? (
            <Spinner />
          ) : policyClaims.length ? (
            <div className="mt-4 table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Claim</th>
                    <th>Incident</th>
                    <th>Type</th>
                    <th>Claimed</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {policyClaims.map((claim) => (
                    <tr key={claim.id}>
                      <td>
                        <Link href={`/claims/${claim.id}`} className="font-mono text-xs font-semibold text-emerald-700 hover:underline">
                          {claim.claimNumber}
                        </Link>
                      </td>
                      <td>{formatDate(claim.incidentDate)}</td>
                      <td>{humanize(claim.claimType)}</td>
                      <td>{formatMoney(claim.amountClaimedCents)}</td>
                      <td>
                        <StatusBadge status={claim.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="mt-3 text-sm text-slate-500">No claims filed against this policy.</p>
          )}
        </Card>
      ) : null}
    </div>
  );
}

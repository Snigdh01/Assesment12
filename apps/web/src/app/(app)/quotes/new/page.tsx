"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, ChevronLeft, ShieldCheck } from "lucide-react";
import { Card, ErrorBanner, Field, PageHeader, Spinner } from "@/components/ui";
import { adminApi, productsApi, quotesApi } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatMoney } from "@/lib/format";
import { useAsync } from "@/lib/use-async";
import type { Customer, Product } from "@/lib/types";
import { cn } from "@/lib/cn";

export default function NewQuotePage() {
  const router = useRouter();
  const params = useSearchParams();
  const { user, hasRole } = useAuth();
  const products = useAsync<Product[]>(() => productsApi.list(), []);
  const staff = hasRole("agent", "admin");
  const customers = useAsync<Customer[]>(() => (staff ? adminApi.customers() : Promise.resolve([])), [staff]);

  const [productId, setProductId] = useState(params.get("product") ?? "");
  const [customerId, setCustomerId] = useState("");
  const [sumInsured, setSumInsured] = useState("");
  const [deductible, setDeductible] = useState("");
  const [selectedAddons, setSelectedAddons] = useState<string[]>([]);
  const [age, setAge] = useState("35");
  const [priorClaims, setPriorClaims] = useState("0");
  const [claimFreeYears, setClaimFreeYears] = useState("0");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const product = useMemo(() => products.data?.find((p) => p.id === productId), [products.data, productId]);
  const optionalCoverages = product?.coverages.filter((c) => c.coverageType === "optional") ?? [];

  useEffect(() => {
    if (product && !sumInsured) {
      // sensible default: mid-point of the product range in rupees
      const mid = Math.round((product.minSumInsuredCents + product.maxSumInsuredCents) / 2 / 100);
      setSumInsured(String(mid));
    }
  }, [product, sumInsured]);

  useEffect(() => {
    setSelectedAddons([]);
    setSumInsured("");
    setDeductible("");
  }, [productId]);

  function toggleAddon(code: string) {
    setSelectedAddons((current) => (current.includes(code) ? current.filter((c) => c !== code) : [...current, code]));
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!product) {
      setError("Select a product first");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const sumInsuredCents = Math.round(Number(sumInsured) * 100);
      const quote = await quotesApi.create({
        productId: product.id,
        ...(staff && customerId ? { customerId } : {}),
        sumInsuredCents,
        coverageCodes: selectedAddons,
        ...(deductible ? { deductibleCents: Math.round(Number(deductible) * 100) } : {}),
        riskFactors: {
          ageYears: Number(age || 0),
          priorClaims: Number(priorClaims || 0),
          claimFreeYears: Number(claimFreeYears || 0)
        },
        ...(notes ? { notes } : {})
      });
      router.push(`/quotes/${quote.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to create quote");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <Link href="/quotes" className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-navy-800/60 hover:text-emerald-700">
        <ChevronLeft size={14} /> Back to quotes
      </Link>
      <PageHeader
        eyebrow="New business"
        title="Request a quote"
        description="Choose a product, set the sum insured and add optional cover. The premium is calculated by the versioned rating engine."
      />

      <ErrorBanner message={error || products.error} onDismiss={() => setError(null)} />

      {products.loading ? (
        <Spinner label="Loading products…" />
      ) : (
        <form onSubmit={handleSubmit} className="grid gap-6 lg:grid-cols-[1.3fr_0.7fr]">
          <div className="space-y-6">
            <Card>
              <h2 className="font-display text-lg font-semibold text-navy-950">1. Choose a product</h2>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {products.data?.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setProductId(item.id)}
                    className={cn(
                      "rounded-xl border p-4 text-left transition",
                      productId === item.id ? "border-emerald-600 bg-emerald-50 ring-2 ring-emerald-600/15" : "border-navy-900/10 bg-white hover:border-emerald-500/50"
                    )}
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-gold-500">{item.code}</p>
                        <p className="mt-0.5 font-display text-lg font-semibold text-navy-950">{item.name}</p>
                      </div>
                      {productId === item.id ? <CheckCircle2 size={18} className="text-emerald-600" /> : null}
                    </div>
                    <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-500">{item.description}</p>
                  </button>
                ))}
              </div>
            </Card>

            {product ? (
              <Card>
                <h2 className="font-display text-lg font-semibold text-navy-950">2. Cover details</h2>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  {staff ? (
                    <Field label="Customer" hint="Select the policyholder this quote is for">
                      <select className="input" required value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
                        <option value="">Select a customer…</option>
                        {customers.data?.map((customer) => (
                          <option key={customer.id} value={customer.id}>
                            {customer.fullName} — {customer.email}
                          </option>
                        ))}
                      </select>
                    </Field>
                  ) : user ? (
                    <Field label="Customer">
                      <input className="input" value={`${user.fullName} (${user.email})`} readOnly />
                    </Field>
                  ) : null}

                  <Field
                    label="Sum insured (₹)"
                    hint={`Allowed: ${formatMoney(product.minSumInsuredCents)} – ${formatMoney(product.maxSumInsuredCents)}`}
                  >
                    <input
                      className="input"
                      type="number"
                      required
                      min={product.minSumInsuredCents / 100}
                      max={product.maxSumInsuredCents / 100}
                      step={1000}
                      value={sumInsured}
                      onChange={(e) => setSumInsured(e.target.value)}
                    />
                  </Field>

                  <Field label="Deductible (₹, optional)" hint="A higher deductible can reduce the base premium">
                    <input className="input" type="number" min={0} step={500} value={deductible} onChange={(e) => setDeductible(e.target.value)} placeholder="e.g. 25000" />
                  </Field>
                </div>

                {optionalCoverages.length > 0 ? (
                  <div className="mt-5">
                    <p className="label">Optional add-ons</p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {optionalCoverages.map((coverage) => (
                        <label
                          key={coverage.code}
                          className={cn(
                            "flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm transition",
                            selectedAddons.includes(coverage.code) ? "border-emerald-600 bg-emerald-50" : "border-navy-900/10 hover:bg-cream/60"
                          )}
                        >
                          <input
                            type="checkbox"
                            className="mt-0.5 h-4 w-4 accent-emerald-600"
                            checked={selectedAddons.includes(coverage.code)}
                            onChange={() => toggleAddon(coverage.code)}
                          />
                          <span>
                            <span className="block font-semibold text-navy-900">{coverage.name}</span>
                            <span className="mt-0.5 block text-xs text-slate-500">{coverage.description}</span>
                            <span className="mt-1 block text-[10px] font-semibold uppercase tracking-wider text-emerald-700">
                              Cover {formatMoney(coverage.limitCents)} · +{((coverage.premiumBps ?? 0) / 100).toFixed(2)}%
                            </span>
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>
                ) : null}
              </Card>
            ) : null}

            {product ? (
              <Card>
                <h2 className="font-display text-lg font-semibold text-navy-950">3. Risk information</h2>
                <div className="mt-4 grid gap-4 sm:grid-cols-3">
                  <Field label="Age (years)">
                    <input className="input" type="number" min={0} max={120} value={age} onChange={(e) => setAge(e.target.value)} />
                  </Field>
                  <Field label="Prior claims">
                    <input className="input" type="number" min={0} max={20} value={priorClaims} onChange={(e) => setPriorClaims(e.target.value)} />
                  </Field>
                  <Field label="Claim-free years">
                    <input className="input" type="number" min={0} max={50} value={claimFreeYears} onChange={(e) => setClaimFreeYears(e.target.value)} />
                  </Field>
                </div>
                <div className="mt-4">
                  <Field label="Notes (optional)">
                    <textarea className="input min-h-[80px]" maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Anything the underwriter should know?" />
                  </Field>
                </div>
              </Card>
            ) : null}
          </div>

          <div>
            <div className="sticky top-6 space-y-4">
              <Card className="bg-navy-950 text-white">
                <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-gold-300">Quote summary</p>
                <p className="mt-2 font-display text-2xl font-semibold">{product ? product.name : "Select a product"}</p>
                <dl className="mt-4 space-y-2 text-sm">
                  <div className="flex justify-between text-white/60">
                    <dt>Sum insured</dt>
                    <dd className="font-medium text-white">{sumInsured ? formatMoney(Math.round(Number(sumInsured) * 100)) : "—"}</dd>
                  </div>
                  <div className="flex justify-between text-white/60">
                    <dt>Add-ons</dt>
                    <dd className="font-medium text-white">{selectedAddons.length}</dd>
                  </div>
                  <div className="flex justify-between text-white/60">
                    <dt>Rule version</dt>
                    <dd className="font-mono text-xs text-white">{product?.ruleVersion ?? "—"}</dd>
                  </div>
                </dl>
                <p className="mt-4 rounded-lg bg-white/5 p-3 text-[11px] leading-relaxed text-white/50">
                  The final premium, taxes and risk score are calculated when the quote is created. Quotes are valid for 30
                  days.
                </p>
                <button type="submit" className="btn-gold mt-5 w-full" disabled={submitting || !product}>
                  {submitting ? "Calculating…" : "Calculate premium"}
                </button>
                <p className="mt-3 flex items-center justify-center gap-1.5 text-[10px] text-white/40">
                  <ShieldCheck size={12} /> Deterministic, auditable pricing
                </p>
              </Card>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}

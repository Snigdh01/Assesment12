import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  Banknote,
  Building2,
  Car,
  CheckCircle2,
  ClipboardCheck,
  FileSearch,
  HeartPulse,
  Home,
  Lock,
  Plane,
  ScrollText,
  ShieldCheck,
  Sparkles,
  Users
} from "lucide-react";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";

const products = [
  {
    icon: Car,
    code: "AUTO-SECURE",
    name: "Auto Secure",
    blurb: "Comprehensive private-car cover with zero depreciation and roadside assistance.",
    highlight: "Own damage · Third party · Add-ons"
  },
  {
    icon: Home,
    code: "HOME-SHIELD",
    name: "Home Shield",
    blurb: "Protection for structure and contents against fire, flood, theft and accidental damage.",
    highlight: "Structure · Contents · Liability"
  },
  {
    icon: HeartPulse,
    code: "HEALTH-PLUS",
    name: "Health Plus",
    blurb: "Hospitalisation, day-care and critical illness cover with a 30-day waiting period.",
    highlight: "In-patient · Day care · Critical illness"
  },
  {
    icon: Plane,
    code: "TRAVEL-GUARD",
    name: "Travel Guard",
    blurb: "Worldwide travel protection for medical emergencies, baggage and trip cancellation.",
    highlight: "Medical · Baggage · Cancellation"
  }
];

const workflow = [
  { icon: FileSearch, title: "Quote & rate", text: "Deterministic, versioned pricing rules with underwriting referral for higher risk." },
  { icon: ClipboardCheck, title: "Underwrite", text: "Human review of referred quotes, endorsements and appeals with full notes." },
  { icon: ShieldCheck, title: "Issue policy", text: "Coverage schedules, insured parties and effective dates captured immutably." },
  { icon: BadgeCheck, title: "Assess claim", text: "Eligibility checks against dates, coverage, exclusions and documented rules." },
  { icon: Banknote, title: "Settle once", text: "Idempotent settlement with sandbox payment references and duplicate protection." },
  { icon: ScrollText, title: "Audit everything", text: "Append-only audit trail records every decision and document access." }
];

const roles = [
  { icon: Users, label: "Policyholder", text: "Quotes, policies, claims and evidence." },
  { icon: Building2, label: "Agent", text: "Customer quoting and policy servicing." },
  { icon: FileSearch, label: "Underwriter", text: "Risk referral and endorsement decisions." },
  { icon: ClipboardCheck, label: "Claims officer", text: "Assessment and claim decisions." },
  { icon: Banknote, label: "Finance officer", text: "Settlement and payment reconciliation." },
  { icon: Lock, label: "Administrator", text: "Users, products, integrations and audit." }
];

export default function LandingPage() {
  return (
    <div className="min-h-screen">
      <SiteHeader />

      {/* Hero */}
      <section className="relative overflow-hidden bg-navy-950 text-white">
        <div className="absolute inset-0 bg-hero-grid" />
        <div className="absolute -right-24 top-10 h-72 w-72 rounded-full border border-white/10" />
        <div className="absolute -right-10 top-32 h-40 w-40 rounded-full border border-gold-400/25" />
        <div className="container-page relative grid gap-12 py-20 lg:grid-cols-[1.1fr_0.9fr] lg:py-28">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-gold-400/30 bg-white/5 px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-gold-300">
              <Sparkles size={13} /> Digital insurance, end to end
            </span>
            <h1 className="mt-6 font-display text-5xl font-semibold leading-[1.05] tracking-tight sm:text-6xl">
              Insurance, engineered around <span className="text-gold-300">trust.</span>
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-white/70">
              Quote, underwrite, issue and settle with one audit-ready platform. Every premium is rule-versioned, every
              claim is eligibility-checked, and no claim can ever be approved or paid twice.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/register" className="btn-gold">
                Request a quote <ArrowRight size={16} />
              </Link>
              <Link href="/login" className="btn inline-flex border border-white/20 bg-white/5 text-white hover:bg-white/10">
                Sign in to the console
              </Link>
            </div>
            <dl className="mt-12 grid max-w-lg grid-cols-3 gap-6 border-t border-white/10 pt-6">
              <div>
                <dt className="text-xs uppercase tracking-wider text-white/45">Claim decisions</dt>
                <dd className="mt-1 font-display text-2xl font-semibold text-white">Single</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wider text-white/45">Audit trail</dt>
                <dd className="mt-1 font-display text-2xl font-semibold text-white">Append-only</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wider text-white/45">Settlement</dt>
                <dd className="mt-1 font-display text-2xl font-semibold text-white">Idempotent</dd>
              </div>
            </dl>
          </div>

          {/* Policy preview card */}
          <div className="relative">
            <div className="rounded-3xl border border-white/15 bg-white/[0.06] p-2 shadow-lift backdrop-blur">
              <div className="rounded-2xl bg-cream p-6 text-slateink">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-emerald-700">Policy schedule</p>
                    <p className="mt-1 font-display text-2xl font-semibold text-navy-950">Health Plus</p>
                  </div>
                  <span className="badge-green">Active</span>
                </div>
                <div className="mt-6 grid grid-cols-2 gap-4">
                  <div className="rounded-xl bg-white p-3 ring-1 ring-navy-900/5">
                    <p className="text-[10px] uppercase tracking-wider text-slate-400">Policy no.</p>
                    <p className="mt-1 font-mono text-sm font-semibold text-navy-900">POL-DEMO-0001</p>
                  </div>
                  <div className="rounded-xl bg-white p-3 ring-1 ring-navy-900/5">
                    <p className="text-[10px] uppercase tracking-wider text-slate-400">Sum insured</p>
                    <p className="mt-1 text-sm font-semibold text-navy-900">₹10,00,000</p>
                  </div>
                  <div className="rounded-xl bg-white p-3 ring-1 ring-navy-900/5">
                    <p className="text-[10px] uppercase tracking-wider text-slate-400">Premium</p>
                    <p className="mt-1 text-sm font-semibold text-navy-900">₹18,540 / yr</p>
                  </div>
                  <div className="rounded-xl bg-white p-3 ring-1 ring-navy-900/5">
                    <p className="text-[10px] uppercase tracking-wider text-slate-400">Waiting period</p>
                    <p className="mt-1 text-sm font-semibold text-navy-900">30 days</p>
                  </div>
                </div>
                <div className="mt-5 space-y-2">
                  {[
                    ["Hospitalisation", "Covered up to ₹5,00,000"],
                    ["Day-care procedures", "Covered"],
                    ["Pre-existing conditions", "After 24 months"]
                  ].map(([label, value]) => (
                    <div key={label} className="flex items-center justify-between rounded-lg bg-white/70 px-3 py-2 text-xs ring-1 ring-navy-900/5">
                      <span className="flex items-center gap-2 font-medium text-navy-800">
                        <CheckCircle2 size={14} className="text-emerald-600" /> {label}
                      </span>
                      <span className="text-slate-500">{value}</span>
                    </div>
                  ))}
                </div>
                <div className="mt-5 flex items-center justify-between rounded-xl bg-navy-950 px-4 py-3 text-white">
                  <span className="text-xs text-white/60">Claims status</span>
                  <span className="text-xs font-semibold text-gold-300">Under review · 2 documents</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Trust bar */}
      <section className="border-b border-navy-900/10 bg-white">
        <div className="container-page flex flex-wrap items-center justify-between gap-6 py-6 text-xs font-semibold uppercase tracking-[0.18em] text-navy-800/45">
          <span>Versioned rating rules</span>
          <span>Role-based access</span>
          <span>Document authorization</span>
          <span>Concurrency-safe decisions</span>
          <span>Sandbox payments</span>
        </div>
      </section>

      {/* Products */}
      <section id="products" className="container-page py-20">
        <div className="mb-10 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="eyebrow">Cover designed for real life</p>
            <h2 className="section-title mt-2">Four pillars of protection</h2>
          </div>
          <p className="max-w-sm text-sm text-slate-500">
            Each product carries its own coverage schedule, limits, deductibles and waiting period — applied consistently
            at quote, policy and claim time.
          </p>
        </div>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {products.map((product) => (
            <div key={product.code} className="card group flex flex-col p-6 transition hover:-translate-y-1 hover:shadow-lift">
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/10">
                <product.icon size={22} />
              </span>
              <h3 className="mt-4 font-display text-xl font-semibold text-navy-950">{product.name}</h3>
              <p className="mt-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-gold-500">{product.code}</p>
              <p className="mt-3 flex-1 text-sm leading-relaxed text-slate-600">{product.blurb}</p>
              <p className="mt-4 border-t border-navy-900/5 pt-3 text-xs text-slate-400">{product.highlight}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Platform workflow */}
      <section id="platform" className="bg-navy-950 py-20 text-white">
        <div className="container-page">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-gold-300">The InsureCore platform</p>
            <h2 className="mt-3 font-display text-4xl font-semibold tracking-tight">From first quote to final settlement</h2>
            <p className="mt-4 text-white/60">
              A single workflow with explicit state transitions, business rules and audit evidence at every step.
            </p>
          </div>
          <div className="mt-12 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {workflow.map((step, index) => (
              <div key={step.title} className="rounded-2xl border border-white/10 bg-white/[0.04] p-6">
                <div className="flex items-center justify-between">
                  <span className="grid h-10 w-10 place-items-center rounded-lg bg-emerald-600/15 text-emerald-300">
                    <step.icon size={19} />
                  </span>
                  <span className="font-display text-2xl text-white/20">{String(index + 1).padStart(2, "0")}</span>
                </div>
                <h3 className="mt-4 font-display text-lg font-semibold">{step.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-white/55">{step.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Roles */}
      <section className="container-page py-20">
        <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr]">
          <div>
            <p className="eyebrow">Built for every desk</p>
            <h2 className="section-title mt-2">Six roles, one source of truth</h2>
            <p className="mt-4 text-sm leading-relaxed text-slate-600">
              Access is enforced at the API with JWT tokens and role-based rules. Policyholders only see their own records;
              staff see the queues they are responsible for.
            </p>
            <Link href="/register" className="btn-navy mt-6">
              Open an account <ArrowRight size={16} />
            </Link>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {roles.map((role) => (
              <div key={role.label} className="card flex items-start gap-3 p-4">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-navy-900/5 text-navy-800">
                  <role.icon size={17} />
                </span>
                <div>
                  <p className="text-sm font-semibold text-navy-950">{role.label}</p>
                  <p className="mt-0.5 text-xs text-slate-500">{role.text}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Security */}
      <section id="security" className="bg-white py-20">
        <div className="container-page grid gap-12 lg:grid-cols-2">
          <div>
            <p className="eyebrow">Controls that hold up</p>
            <h2 className="section-title mt-2">Designed for the claim that must not be paid twice</h2>
            <p className="mt-4 text-sm leading-relaxed text-slate-600">
              The capstone rule is enforced in the database and the API: a claim cannot be approved twice, settled twice,
              or paid twice. Concurrent decisions are rejected; settlement requires an idempotency key; the audit log is
              append-only.
            </p>
            <ul className="mt-6 space-y-3 text-sm text-navy-900">
              {[
                "Conditional updates prevent concurrent double approval",
                "Unique settlement per claim blocks duplicate payment",
                "Payment webhooks verified with HMAC-SHA256 signatures",
                "Evidence access is authorized and audited per document",
                "Audit triggers reject any update or delete"
              ].map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-emerald-600" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              { icon: Lock, title: "JWT + RBAC", text: "Short-lived access tokens, rotated refresh tokens." },
              { icon: ScrollText, title: "Append-only audit", text: "Every action, actor, entity and change captured." },
              { icon: FileSearch, title: "Eligibility engine", text: "Dates, coverage, exclusions and waiting periods." },
              { icon: Banknote, title: "Idempotent money", text: "Integer paise, unique settlement, signed webhooks." }
            ].map((item) => (
              <div key={item.title} className="card-muted p-5">
                <item.icon size={20} className="text-emerald-700" />
                <p className="mt-3 font-display text-lg font-semibold text-navy-950">{item.title}</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">{item.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="container-page py-20">
        <div className="relative overflow-hidden rounded-3xl bg-emerald-700 px-8 py-14 text-white sm:px-14">
          <div className="absolute inset-0 bg-hero-grid opacity-60" />
          <div className="relative max-w-2xl">
            <h2 className="font-display text-4xl font-semibold tracking-tight">Ready to see the full lifecycle?</h2>
            <p className="mt-3 text-white/75">
              Create a policyholder account, request a quote, and walk a claim through assessment, decision and settlement.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/register" className="btn bg-white text-emerald-800 hover:bg-cream">
                Create an account <ArrowRight size={16} />
              </Link>
              <Link href="/login" className="btn border border-white/30 bg-transparent text-white hover:bg-white/10">
                Explore demo accounts
              </Link>
            </div>
          </div>
        </div>
      </section>

      <SiteFooter />
    </div>
  );
}

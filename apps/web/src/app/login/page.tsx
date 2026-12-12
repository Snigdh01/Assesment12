"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight, LockKeyhole, Mail, ShieldCheck } from "lucide-react";
import { Logo } from "@/components/logo";
import { ErrorBanner, Field } from "@/components/ui";
import { useAuth } from "@/lib/auth";

const demoAccounts = [
  { email: "customer@insurecore.test", password: "Customer@12345", label: "Policyholder" },
  { email: "agent@insurecore.test", password: "Agent@12345", label: "Agent" },
  { email: "underwriter@insurecore.test", password: "Underwriter@12345", label: "Underwriter" },
  { email: "claims@insurecore.test", password: "Claims@12345", label: "Claims officer" },
  { email: "finance@insurecore.test", password: "Finance@12345", label: "Finance officer" },
  { email: "admin@insurecore.test", password: "Admin@12345", label: "Administrator" }
];

export default function LoginPage() {
  const router = useRouter();
  const { user, loading, login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!loading && user) router.replace("/dashboard");
  }, [loading, user, router]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await login(email, password);
      router.push("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to sign in");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-[1fr_1.05fr]">
      <div className="relative hidden flex-col justify-between overflow-hidden bg-navy-950 p-12 text-white lg:flex">
        <div className="absolute inset-0 bg-hero-grid" />
        <div className="relative">
          <Logo variant="light" />
        </div>
        <div className="relative max-w-md">
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-gold-300">Secure console</p>
          <h1 className="mt-4 font-display text-4xl font-semibold leading-tight">
            Every policy, claim and decision — in one accountable place.
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-white/60">
            Sign in to manage quotes, underwriting referrals, claims assessment, settlements and the audit trail.
          </p>
          <div className="mt-8 space-y-3">
            {[
              "Role-based access with JWT authentication",
              "Concurrency-safe claim decisions",
              "Append-only audit history"
            ].map((item) => (
              <div key={item} className="flex items-center gap-2.5 text-sm text-white/70">
                <ShieldCheck size={16} className="text-emerald-400" />
                {item}
              </div>
            ))}
          </div>
        </div>
        <p className="relative text-xs text-white/35">Demonstration platform · Synthetic data only</p>
      </div>

      <div className="flex items-center justify-center bg-cream px-5 py-12">
        <div className="w-full max-w-md">
          <div className="mb-8 lg:hidden">
            <Logo />
          </div>
          <p className="eyebrow">Welcome back</p>
          <h2 className="mt-2 font-display text-3xl font-semibold text-navy-950">Sign in to InsureCore</h2>
          <p className="mt-2 text-sm text-slate-500">
            New here?{" "}
            <Link href="/register" className="link">
              Create a policyholder account
            </Link>
          </p>

          <form onSubmit={handleSubmit} className="mt-8 space-y-4">
            <ErrorBanner message={error} onDismiss={() => setError(null)} />
            <Field label="Email address">
              <div className="relative">
                <Mail size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  className="input pl-10"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                />
              </div>
            </Field>
            <Field label="Password">
              <div className="relative">
                <LockKeyhole size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  className="input pl-10"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Your password"
                />
              </div>
            </Field>
            <button type="submit" className="btn-primary w-full" disabled={submitting}>
              {submitting ? "Signing in…" : "Sign in"}
              {!submitting ? <ArrowRight size={16} /> : null}
            </button>
          </form>

          <div className="mt-8 rounded-2xl border border-navy-900/10 bg-white p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-navy-800/55">Demo accounts</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {demoAccounts.map((account) => (
                <button
                  key={account.email}
                  type="button"
                  onClick={() => {
                    setEmail(account.email);
                    setPassword(account.password);
                    setError(null);
                  }}
                  className="rounded-lg border border-navy-900/10 px-2.5 py-2 text-left text-xs transition hover:border-emerald-600 hover:bg-emerald-50"
                >
                  <span className="block font-semibold text-navy-900">{account.label}</span>
                  <span className="mt-0.5 block truncate text-[10px] text-slate-400">{account.email}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

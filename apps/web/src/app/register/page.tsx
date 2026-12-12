"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight, CheckCircle2, ShieldCheck } from "lucide-react";
import { Logo } from "@/components/logo";
import { ErrorBanner, Field } from "@/components/ui";
import { useAuth } from "@/lib/auth";

export default function RegisterPage() {
  const router = useRouter();
  const { user, loading, register } = useAuth();
  const [form, setForm] = useState({ fullName: "", email: "", phone: "", password: "", confirm: "" });
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!loading && user) router.replace("/dashboard");
  }, [loading, user, router]);

  function update(key: keyof typeof form, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (form.password !== form.confirm) {
      setError("Passwords do not match");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await register({
        fullName: form.fullName,
        email: form.email,
        phone: form.phone || undefined,
        password: form.password
      });
      router.push("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to create account");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <div className="flex items-center justify-center bg-cream px-5 py-12">
        <div className="w-full max-w-md">
          <div className="mb-8">
            <Logo />
          </div>
          <p className="eyebrow">Get covered</p>
          <h2 className="mt-2 font-display text-3xl font-semibold text-navy-950">Create your account</h2>
          <p className="mt-2 text-sm text-slate-500">
            Already registered?{" "}
            <Link href="/login" className="link">
              Sign in
            </Link>
          </p>

          <form onSubmit={handleSubmit} className="mt-8 space-y-4">
            <ErrorBanner message={error} onDismiss={() => setError(null)} />
            <Field label="Full name">
              <input
                className="input"
                required
                minLength={2}
                autoComplete="name"
                value={form.fullName}
                onChange={(e) => update("fullName", e.target.value)}
                placeholder="Asha Raman"
              />
            </Field>
            <Field label="Email address">
              <input
                className="input"
                type="email"
                required
                autoComplete="email"
                value={form.email}
                onChange={(e) => update("email", e.target.value)}
                placeholder="you@example.com"
              />
            </Field>
            <Field label="Phone (optional)">
              <input
                className="input"
                type="tel"
                autoComplete="tel"
                value={form.phone}
                onChange={(e) => update("phone", e.target.value)}
                placeholder="+91 98765 43210"
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Password" hint="Min 10 chars, 1 uppercase, 1 number">
                <input
                  className="input"
                  type="password"
                  required
                  minLength={10}
                  autoComplete="new-password"
                  value={form.password}
                  onChange={(e) => update("password", e.target.value)}
                  placeholder="••••••••••"
                />
              </Field>
              <Field label="Confirm password">
                <input
                  className="input"
                  type="password"
                  required
                  minLength={10}
                  autoComplete="new-password"
                  value={form.confirm}
                  onChange={(e) => update("confirm", e.target.value)}
                  placeholder="••••••••••"
                />
              </Field>
            </div>
            <button type="submit" className="btn-primary w-full" disabled={submitting}>
              {submitting ? "Creating account…" : "Create account"}
              {!submitting ? <ArrowRight size={16} /> : null}
            </button>
            <p className="text-center text-xs text-slate-400">
              By creating an account you agree that this is a synthetic demonstration environment.
            </p>
          </form>
        </div>
      </div>

      <div className="relative hidden flex-col justify-between overflow-hidden bg-navy-950 p-12 text-white lg:flex">
        <div className="absolute inset-0 bg-hero-grid" />
        <div className="relative">
          <Logo variant="light" />
        </div>
        <div className="relative max-w-md">
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-gold-300">What you can do</p>
          <h1 className="mt-4 font-display text-4xl font-semibold leading-tight">
            Your cover, your claims, your evidence — under one roof.
          </h1>
          <ul className="mt-8 space-y-3 text-sm text-white/70">
            {[
              "Request quotes with transparent, itemised premiums",
              "Accept a policy and download your schedule",
              "Submit a claim with supporting evidence",
              "Track assessment, decisions, appeals and settlement",
              "See exactly which documents were accessed and when"
            ].map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-400" />
                {item}
              </li>
            ))}
          </ul>
        </div>
        <div className="relative flex items-center gap-2 text-xs text-white/35">
          <ShieldCheck size={14} /> Synthetic data · No real identity documents
        </div>
      </div>
    </div>
  );
}

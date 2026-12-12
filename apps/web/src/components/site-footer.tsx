import Link from "next/link";
import { Logo } from "./logo";

export function SiteFooter() {
  return (
    <footer className="border-t border-navy-900/10 bg-navy-950 text-white/70">
      <div className="container-page grid gap-10 py-14 md:grid-cols-4">
        <div className="md:col-span-2">
          <Logo variant="light" />
          <p className="mt-4 max-w-sm text-sm leading-relaxed">
            A digital insurance policy, underwriting and claims platform. Built with synthetic data for demonstration and
            assessment purposes only.
          </p>
          <p className="mt-4 text-xs text-white/40">
            InsureCore does not sell real insurance. No real payments or identity documents are processed.
          </p>
        </div>
        <div>
          <p className="mb-3 text-xs font-semibold uppercase tracking-[0.2em] text-gold-300">Platform</p>
          <ul className="space-y-2 text-sm">
            <li>
              <Link href="/login" className="hover:text-white">
                Sign in
              </Link>
            </li>
            <li>
              <Link href="/register" className="hover:text-white">
                Create an account
              </Link>
            </li>
            <li>
              <a href="/#products" className="hover:text-white">
                Insurance products
              </a>
            </li>
          </ul>
        </div>
        <div>
          <p className="mb-3 text-xs font-semibold uppercase tracking-[0.2em] text-gold-300">Support</p>
          <ul className="space-y-2 text-sm">
            <li>claims@insurecore.test</li>
            <li>Mon–Fri, 09:00–18:00 IST</li>
            <li>Bengaluru · Mumbai</li>
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10 py-5">
        <div className="container-page flex flex-col gap-2 text-xs text-white/40 sm:flex-row sm:items-center sm:justify-between">
          <span>© {new Date().getFullYear()} InsureCore. Demonstration platform.</span>
          <span>Synthetic data · Sandbox payments · Audit-ready workflows</span>
        </div>
      </div>
    </footer>
  );
}

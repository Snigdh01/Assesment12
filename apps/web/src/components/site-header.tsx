"use client";

import Link from "next/link";
import { useState } from "react";
import { Menu, X } from "lucide-react";
import { Logo } from "./logo";
import { useAuth } from "@/lib/auth";

const links = [
  { href: "/#products", label: "Products" },
  { href: "/#platform", label: "Platform" },
  { href: "/#security", label: "Security" }
];

export function SiteHeader() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-navy-900/10 bg-cream/90 backdrop-blur">
      <div className="container-page flex h-16 items-center justify-between">
        <Logo />
        <nav className="hidden items-center gap-8 md:flex">
          {links.map((link) => (
            <a key={link.href} href={link.href} className="text-sm font-medium text-navy-800 hover:text-emerald-700">
              {link.label}
            </a>
          ))}
        </nav>
        <div className="hidden items-center gap-3 md:flex">
          {user ? (
            <Link href="/dashboard" className="btn-primary">
              Go to dashboard
            </Link>
          ) : (
            <>
              <Link href="/login" className="btn-ghost">
                Sign in
              </Link>
              <Link href="/register" className="btn-primary">
                Get a quote
              </Link>
            </>
          )}
        </div>
        <button
          type="button"
          className="btn-ghost md:hidden"
          aria-label="Toggle navigation"
          onClick={() => setOpen((value) => !value)}
        >
          {open ? <X size={20} /> : <Menu size={20} />}
        </button>
      </div>
      {open ? (
        <div className="border-t border-navy-900/10 bg-cream md:hidden">
          <div className="container-page flex flex-col gap-1 py-4">
            {links.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setOpen(false)}
                className="rounded-lg px-3 py-2 text-sm font-medium text-navy-800 hover:bg-white"
              >
                {link.label}
              </a>
            ))}
            {user ? (
              <Link href="/dashboard" className="btn-primary mt-2">
                Go to dashboard
              </Link>
            ) : (
              <div className="mt-2 grid grid-cols-2 gap-2">
                <Link href="/login" className="btn-outline">
                  Sign in
                </Link>
                <Link href="/register" className="btn-primary">
                  Get a quote
                </Link>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </header>
  );
}

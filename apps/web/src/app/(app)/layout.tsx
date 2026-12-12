"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  BarChart3,
  ClipboardCheck,
  ClipboardList,
  FileSearch,
  FileText,
  Gavel,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  ScrollText,
  ShieldCheck,
  Users,
  Wallet,
  X
} from "lucide-react";
import { Logo } from "@/components/logo";
import { Spinner } from "@/components/ui";
import { ROLE_LABELS, useAuth } from "@/lib/auth";
import { cn } from "@/lib/cn";
import type { Role } from "@/lib/types";

interface NavItem {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  roles?: Role[];
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

const GROUPS: NavGroup[] = [
  {
    label: "Overview",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
      { href: "/products", label: "Products", icon: Package }
    ]
  },
  {
    label: "Policy servicing",
    items: [
      { href: "/quotes", label: "Quotes", icon: FileText },
      { href: "/policies", label: "Policies", icon: ShieldCheck },
      { href: "/claims", label: "Claims", icon: ClipboardList }
    ]
  },
  {
    label: "Operations",
    items: [
      { href: "/underwriting", label: "Underwriting", icon: FileSearch, roles: ["underwriter", "admin"] },
      { href: "/appeals", label: "Appeals", icon: Gavel, roles: ["claims_officer", "underwriter", "admin"] },
      { href: "/settlements", label: "Settlements", icon: Wallet, roles: ["finance_officer", "claims_officer", "admin"] },
      { href: "/analytics", label: "Analytics", icon: BarChart3, roles: ["agent", "underwriter", "claims_officer", "finance_officer", "admin"] },
      { href: "/customers", label: "Customers", icon: Users, roles: ["agent", "underwriter", "admin"] }
    ]
  },
  {
    label: "Administration",
    items: [
      { href: "/users", label: "Users & roles", icon: Users, roles: ["admin"] },
      { href: "/audit", label: "Audit trail", icon: ScrollText, roles: ["admin"] },
      { href: "/integrations", label: "Integrations", icon: ClipboardCheck, roles: ["admin", "finance_officer"] }
    ]
  }
];

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, loading, logout, hasRole } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [loading, user, router]);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  if (loading) {
    return (
      <div className="grid min-h-screen place-items-center bg-cream">
        <Spinner label="Loading your workspace…" />
      </div>
    );
  }

  if (!user) return null;

  const visibleGroups = GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => !item.roles || hasRole(...item.roles))
  })).filter((group) => group.items.length > 0);

  return (
    <div className="min-h-screen bg-cream">
      {/* Mobile top bar */}
      <div className="sticky top-0 z-40 flex items-center justify-between border-b border-navy-900/10 bg-cream/95 px-4 py-3 backdrop-blur lg:hidden">
        <Logo />
        <button type="button" className="btn-ghost" onClick={() => setOpen((value) => !value)} aria-label="Toggle menu">
          {open ? <X size={20} /> : <Menu size={20} />}
        </button>
      </div>

      <div className="flex">
        {/* Sidebar */}
        <aside
          className={cn(
            "fixed inset-y-0 left-0 z-50 w-72 overflow-y-auto border-r border-white/10 bg-navy-950 px-4 py-6 text-white transition-transform lg:static lg:translate-x-0",
            open ? "translate-x-0" : "-translate-x-full"
          )}
        >
          <div className="hidden px-2 lg:block">
            <Logo variant="light" />
          </div>
          <div className="mt-6 rounded-xl border border-white/10 bg-white/[0.04] p-3">
            <p className="truncate text-sm font-semibold text-white">{user.fullName}</p>
            <p className="mt-0.5 text-[11px] font-medium uppercase tracking-wider text-gold-300">
              {ROLE_LABELS[user.role]}
            </p>
            <p className="mt-1 truncate text-[11px] text-white/40">{user.email}</p>
          </div>

          <nav className="mt-6 space-y-6">
            {visibleGroups.map((group) => (
              <div key={group.label}>
                <p className="px-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/35">{group.label}</p>
                <ul className="mt-2 space-y-0.5">
                  {group.items.map((item) => {
                    const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          className={cn(
                            "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition",
                            active ? "bg-emerald-600 font-semibold text-white" : "text-white/65 hover:bg-white/10 hover:text-white"
                          )}
                        >
                          <item.icon size={17} />
                          {item.label}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </nav>

          <div className="mt-8 border-t border-white/10 pt-4">
            <button
              type="button"
              onClick={() => logout()}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-white/60 transition hover:bg-white/10 hover:text-white"
            >
              <LogOut size={17} />
              Sign out
            </button>
            <p className="mt-4 px-2.5 text-[10px] leading-relaxed text-white/25">
              InsureCore demonstration · synthetic data only
            </p>
          </div>
        </aside>

        {open ? <div className="fixed inset-0 z-40 bg-navy-950/40 lg:hidden" onClick={() => setOpen(false)} /> : null}

        {/* Main */}
        <main className="min-w-0 flex-1">
          <div className="mx-auto w-full max-w-6xl px-5 py-8 sm:px-8 lg:py-10">{children}</div>
        </main>
      </div>
    </div>
  );
}

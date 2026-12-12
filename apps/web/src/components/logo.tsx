import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { cn } from "@/lib/cn";

export function Logo({ variant = "dark", className }: { variant?: "dark" | "light"; className?: string }) {
  return (
    <Link href="/" className={cn("inline-flex items-center gap-2.5", className)}>
      <span className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-600 text-white shadow-sm">
        <ShieldCheck size={20} strokeWidth={2.2} />
      </span>
      <span className="flex flex-col leading-none">
        <span className={cn("font-display text-xl font-semibold tracking-tight", variant === "light" ? "text-white" : "text-navy-950")}>
          InsureCore
        </span>
        <span className={cn("mt-0.5 text-[9px] font-semibold uppercase tracking-[0.24em]", variant === "light" ? "text-white/55" : "text-navy-800/45")}>
          Insurance Platform
        </span>
      </span>
    </Link>
  );
}

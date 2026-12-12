import { cn } from "@/lib/cn";
import { humanize } from "@/lib/format";

const STATUS_STYLES: Record<string, string> = {
  active: "badge-green",
  approved: "badge-green",
  paid: "badge-green",
  settled: "badge-green",
  complete: "badge-green",
  quoted: "badge-blue",
  offered: "badge-blue",
  submitted: "badge-blue",
  under_review: "badge-blue",
  referred: "badge-amber",
  pending: "badge-amber",
  incomplete: "badge-amber",
  appealed: "badge-gold",
  rejected: "badge-red",
  declined: "badge-red",
  suspended: "badge-red",
  expired: "badge-red",
  lapsed: "badge-red",
  withdrawn: "badge-slate",
  closed: "badge-slate",
  accepted: "badge-green",
  overturned: "badge-green",
  upheld: "badge-slate"
};

export function StatusBadge({ status, className }: { status: string | null | undefined; className?: string }) {
  const key = (status ?? "").toLowerCase();
  return <span className={cn(STATUS_STYLES[key] ?? "badge-slate", className)}>{humanize(status)}</span>;
}

export function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("card p-6", className)}>{children}</div>;
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow ? <p className="eyebrow mb-2">{eyebrow}</p> : null}
        <h1 className="font-display text-3xl font-semibold tracking-tight text-navy-950 sm:text-4xl">{title}</h1>
        {description ? <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function Stat({
  label,
  value,
  hint,
  accent = "emerald"
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  accent?: "emerald" | "navy" | "gold" | "red";
}) {
  const bar = {
    emerald: "bg-emerald-600",
    navy: "bg-navy-800",
    gold: "bg-gold-500",
    red: "bg-red-500"
  }[accent];
  return (
    <div className="card relative overflow-hidden p-5">
      <span className={cn("absolute inset-x-0 top-0 h-1", bar)} />
      <p className="text-[11px] font-semibold uppercase tracking-wider text-navy-800/55">{label}</p>
      <p className="mt-2 font-display text-3xl font-semibold text-navy-950">{value}</p>
      {hint ? <p className="mt-1 text-xs text-slate-500">{hint}</p> : null}
    </div>
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex items-center gap-3 py-10 text-sm text-slate-500">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-emerald-600 border-t-transparent" />
      {label ?? "Loading…"}
    </div>
  );
}

export function EmptyState({ title, description, action }: { title: string; description?: string; action?: React.ReactNode }) {
  return (
    <div className="card-muted flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
      <p className="font-display text-lg font-semibold text-navy-900">{title}</p>
      {description ? <p className="max-w-md text-sm text-slate-500">{description}</p> : null}
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}

export function ErrorBanner({ message, onDismiss }: { message: string | null; onDismiss?: () => void }) {
  if (!message) return null;
  return (
    <div className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
      <span>{message}</span>
      {onDismiss ? (
        <button type="button" onClick={onDismiss} className="text-xs font-semibold uppercase tracking-wide hover:underline">
          Dismiss
        </button>
      ) : null}
    </div>
  );
}

export function SuccessBanner({ message }: { message: string | null }) {
  if (!message) return null;
  return <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{message}</div>;
}

export function Field({
  label,
  hint,
  error,
  children
}: {
  label: string;
  hint?: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {hint && !error ? <span className="mt-1 block text-xs text-slate-400">{hint}</span> : null}
      {error ? <span className="mt-1 block text-xs font-medium text-red-600">{error}</span> : null}
    </label>
  );
}

export function Tabs({ options, value, onChange }: { options: Array<{ value: string; label: string; count?: number }>; value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          className={cn(
            "rounded-full px-3.5 py-1.5 text-xs font-semibold transition",
            value === option.value ? "bg-navy-900 text-white" : "bg-white text-navy-800 ring-1 ring-navy-900/10 hover:bg-cream"
          )}
        >
          {option.label}
          {option.count !== undefined ? <span className="ml-1.5 opacity-70">{option.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-navy-900/5 py-2.5 last:border-0">
      <dt className="text-xs font-semibold uppercase tracking-wide text-navy-800/50">{label}</dt>
      <dd className="text-right text-sm font-medium text-navy-900">{value}</dd>
    </div>
  );
}

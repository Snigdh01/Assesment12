"use client";

import { Bell, Webhook } from "lucide-react";
import { Card, EmptyState, ErrorBanner, PageHeader, Spinner, StatusBadge } from "@/components/ui";
import { adminApi } from "@/lib/api";
import { formatDateTime, humanize } from "@/lib/format";
import { useAsync } from "@/lib/use-async";

export default function IntegrationsPage() {
  const { data, loading, error } = useAsync(() => adminApi.integrations(), []);

  return (
    <div>
      <PageHeader
        eyebrow="Platform"
        title="Integrations"
        description="Outbound notifications and inbound payment webhook events. All external providers run in sandbox mode."
      />

      <ErrorBanner message={error} />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <div className="flex items-center gap-2">
            <Webhook size={18} className="text-emerald-700" />
            <h2 className="font-display text-lg font-semibold text-navy-950">Webhook events</h2>
          </div>
          {loading ? (
            <Spinner />
          ) : data?.events.length ? (
            <ul className="mt-4 space-y-2">
              {data.events.map((event) => (
                <li key={event.id} className="rounded-xl border border-navy-900/10 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-navy-900">{event.eventType}</span>
                    <StatusBadge status={event.status} />
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {event.provider} · {event.externalId} · attempts {event.attempts}
                  </p>
                  <p className="text-[10px] text-slate-400">{formatDateTime(event.createdAt)}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-slate-500">No webhook events recorded.</p>
          )}
        </Card>

        <Card>
          <div className="flex items-center gap-2">
            <Bell size={18} className="text-emerald-700" />
            <h2 className="font-display text-lg font-semibold text-navy-950">Notifications</h2>
          </div>
          {loading ? (
            <Spinner />
          ) : data?.notifications.length ? (
            <ul className="mt-4 space-y-2">
              {data.notifications.map((notification) => (
                <li key={notification.id} className="rounded-xl border border-navy-900/10 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-navy-900">{humanize(notification.template)}</span>
                    <StatusBadge status={notification.status} />
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {notification.channel} → {notification.recipient}
                  </p>
                  <p className="text-[10px] text-slate-400">{formatDateTime(notification.createdAt)}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-slate-500">No notifications recorded.</p>
          )}
        </Card>
      </div>

      <Card className="mt-6 bg-cream/60">
        <p className="text-sm font-semibold text-navy-900">Sandbox integration policy</p>
        <p className="mt-1 text-xs leading-relaxed text-slate-500">
          Payments, identity checks and notifications are simulated deterministically. Payment callbacks are validated with
          an HMAC-SHA256 signature over the raw request body and de-duplicated by provider reference. No real payment
          networks or identity documents are used.
        </p>
      </Card>
    </div>
  );
}

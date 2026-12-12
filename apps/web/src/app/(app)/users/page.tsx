"use client";

import { useState } from "react";
import { ShieldAlert, UserCheck, UserX } from "lucide-react";
import { ErrorBanner, PageHeader, Spinner, StatusBadge, SuccessBanner } from "@/components/ui";
import { adminApi } from "@/lib/api";
import { ROLE_LABELS } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { useAsync } from "@/lib/use-async";
import type { StaffUser } from "@/lib/types";

export default function UsersPage() {
  const { data, loading, error, reload } = useAsync<StaffUser[]>(() => adminApi.users(), []);
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function toggle(user: StaffUser) {
    setBusy(user.id);
    setActionError(null);
    try {
      await adminApi.setUserStatus(user.id, user.status === "active" ? "suspended" : "active");
      setSuccess(`${user.fullName} is now ${user.status === "active" ? "suspended" : "active"}`);
      reload();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Unable to update user");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Administration"
        title="Users & roles"
        description="All platform accounts across the six roles. Suspending an account immediately blocks sign-in and API access."
      />

      <ErrorBanner message={actionError || error} onDismiss={() => setActionError(null)} />
      <SuccessBanner message={success} />

      {loading ? (
        <Spinner label="Loading users…" />
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>User</th>
                <th>Role</th>
                <th>Phone</th>
                <th>Status</th>
                <th>Created</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {data?.map((user) => (
                <tr key={user.id}>
                  <td>
                    <p className="font-medium text-navy-900">{user.fullName}</p>
                    <p className="text-xs text-slate-500">{user.email}</p>
                  </td>
                  <td>
                    <span className="badge-blue">{ROLE_LABELS[user.role] ?? user.role}</span>
                  </td>
                  <td className="text-xs text-slate-500">{user.phone ?? "—"}</td>
                  <td>
                    <StatusBadge status={user.status} />
                  </td>
                  <td className="text-xs text-slate-500">{formatDate(user.createdAt)}</td>
                  <td>
                    <button
                      type="button"
                      className={user.status === "active" ? "btn-outline btn-sm" : "btn-primary btn-sm"}
                      disabled={busy === user.id}
                      onClick={() => toggle(user)}
                    >
                      {user.status === "active" ? (
                        <>
                          <UserX size={13} /> Suspend
                        </>
                      ) : (
                        <>
                          <UserCheck size={13} /> Reactivate
                        </>
                      )}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-5 flex items-start gap-2 rounded-xl bg-cream/70 px-4 py-3 text-xs text-slate-500">
        <ShieldAlert size={16} className="mt-0.5 shrink-0 text-amber-600" />
        You cannot change your own account status. Role assignment for new staff is performed through the admin staff
        creation endpoint and is fully audited.
      </div>
    </div>
  );
}

"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "@/lib/api";

const ROLES = ["reviewee", "admin"] as const;
const MAX_SELECTED_USERS = 100;
type Role = (typeof ROLES)[number];

export default function AdminUsersClient() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [accountActionUserId, setAccountActionUserId] = useState<string | null>(
    null,
  );
  const [requestFeedback, setRequestFeedback] = useState<string | null>(null);
  const [userActionFeedback, setUserActionFeedback] = useState<string | null>(
    null,
  );

  const { data: me } = useQuery({
    queryKey: ["auth", "me"],
    queryFn: async () => {
      const res = await api.GET("/auth/me");
      return res.data ?? null;
    },
  });

  const { data: portalAccess, isError: portalAccessError } = useQuery({
    queryKey: ["auth", "portal-access"],
    queryFn: async () => {
      const res = await api.GET("/auth/portal-access");
      if (res.error) throw new Error("Failed to load portal access");
      return res.data;
    },
  });
  const capabilities = portalAccess?.capabilities ?? [];
  const isAdmin = me?.role === "admin";
  const canViewUsers =
    isAdmin ||
    capabilities.includes("users.view") ||
    capabilities.includes("users.manage_sessions");
  const canManageSessions =
    isAdmin || capabilities.includes("users.manage_sessions");
  const canViewProgramChanges =
    isAdmin ||
    capabilities.includes("program_changes.view") ||
    capabilities.includes("program_changes.decide");
  const canDecideProgramChanges =
    isAdmin || capabilities.includes("program_changes.decide");

  const {
    data: users = [],
    isLoading,
    isError: usersError,
  } = useQuery({
    queryKey: ["admin", "users"],
    enabled: canViewUsers,
    queryFn: async () => {
      const res = await api.GET("/admin/users");
      if (res.error) throw new Error("Failed to load users");
      return res.data ?? [];
    },
  });
  const accountActionUser =
    users.find((user) => user.id === accountActionUserId) ?? null;

  const {
    data: programChangeRequests = [],
    isError: programChangeRequestsError,
  } = useQuery({
    queryKey: ["admin", "program-change-requests"],
    enabled: canViewProgramChanges,
    queryFn: async () => {
      const res = await api.GET("/admin/program-change-requests");
      if (res.error) throw new Error("Failed to load Program change requests");
      return res.data ?? [];
    },
  });

  const approveProgramChange = useMutation({
    mutationFn: async (requestId: string) => {
      const res = await api.POST(
        "/admin/program-change-requests/{requestId}/approve",
        { params: { path: { requestId } } },
      );
      if (res.error) throw new Error("Failed to approve Program change");
    },
    onSuccess: () => {
      setRequestFeedback("Program change approved.");
      void queryClient.invalidateQueries({
        queryKey: ["admin", "program-change-requests"],
      });
      void queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
    },
  });

  const rejectProgramChange = useMutation({
    mutationFn: async ({
      requestId,
      reason,
    }: {
      requestId: string;
      reason?: string;
    }) => {
      const res = await api.POST(
        "/admin/program-change-requests/{requestId}/reject",
        {
          params: { path: { requestId } },
          body: { reason },
        },
      );
      if (res.error) throw new Error("Failed to reject Program change");
    },
    onSuccess: () => {
      setRequestFeedback("Program change rejected.");
      void queryClient.invalidateQueries({
        queryKey: ["admin", "program-change-requests"],
      });
    },
  });

  const updateRole = useMutation({
    mutationFn: async ({ userId, role }: { userId: string; role: Role }) => {
      const res = await api.PATCH("/admin/users/{userId}/role", {
        params: { path: { userId } },
        body: { role },
      });
      if (res.error) throw new Error("Failed to update role");
      return res.data;
    },
    onSuccess: () => {
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
    },
    onError: (err) => {
      setError(err instanceof Error ? err.message : "Failed to update role");
    },
  });

  const updateUserStatus = useMutation({
    mutationFn: async ({
      userId,
      isActive,
    }: {
      userId: string;
      fullName: string;
      isActive: boolean;
    }) => {
      const res = await api.PATCH("/admin/users/{userId}/status", {
        params: { path: { userId } },
        body: { isActive },
      });
      if (res.error || !res.data) {
        throw new Error("Failed to update user account status");
      }
      return res.data;
    },
    onSuccess: (_, { fullName, isActive }) => {
      setError(null);
      setUserActionFeedback(
        `${fullName}'s account was ${isActive ? "unbanned" : "banned"}.`,
      );
      setAccountActionUserId(null);
      void queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
    },
    onError: (err) => {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to update user account status",
      );
    },
  });

  const deleteUserAccount = useMutation({
    mutationFn: async ({ userId }: { userId: string; fullName: string }) => {
      const res = await api.DELETE("/admin/users/{userId}", {
        params: { path: { userId } },
      });
      if (res.error) {
        throw new Error("Failed to permanently delete user account");
      }
    },
    onSuccess: (_, { fullName }) => {
      setError(null);
      setAccountActionUserId(null);
      setUserActionFeedback(
        `${fullName}'s account and related data were permanently deleted.`,
      );
      void queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
    },
    onError: (err) => {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to permanently delete user account",
      );
    },
  });

  const revokeUserSubscriptions = useMutation({
    mutationFn: async (userId: string) => {
      const res = await api.DELETE("/admin/users/{userId}/subscriptions", {
        params: { path: { userId } },
      });
      if (res.error || !res.data) {
        throw new Error("Failed to revoke user Subscriptions");
      }
      return res.data;
    },
    onSuccess: ({ revokedCount }) => {
      setError(null);
      setUserActionFeedback(
        revokedCount === 0
          ? "No active Subscriptions were found for this User."
          : `Revoked ${revokedCount} active Subscription${revokedCount === 1 ? "" : "s"}.`,
      );
      void queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
    },
    onError: (err) => {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to revoke user Subscriptions",
      );
    },
  });

  const updateMultipleSessionLogin = useMutation({
    mutationFn: async (allowMultipleSessions: boolean) => {
      const res = await api.PATCH("/admin/users/multi-device-login", {
        body: { userIds: selectedUserIds, allowMultipleSessions },
      });
      if (res.error) throw new Error("Failed to update multi-device login");
      return res.data;
    },
    onSuccess: () => {
      setError(null);
      setSelectedUserIds([]);
      void queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
    },
    onError: (err) => {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to update multi-device login",
      );
    },
  });

  const filtered = users.filter(
    (u) =>
      u.email.toLowerCase().includes(search.toLowerCase()) ||
      u.fullName.toLowerCase().includes(search.toLowerCase()),
  );

  if (portalAccessError) {
    return (
      <p role="alert" className="rounded-2xl bg-surface p-6 text-sm text-red-700">
        Portal permissions could not be loaded. Refresh and try again.
      </p>
    );
  }

  return (
    <div className="rounded-3xl bg-surface border border-[var(--border-subtle)] p-6 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-lg font-bold text-ink">
          Users &amp; Role Assignment
        </h1>
        {canViewUsers && <input
          type="search"
          placeholder="Search name or email..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-1.5 text-xs text-ink"
        />}
      </div>

      {canViewProgramChanges && (
        <section className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-canvas p-4">
          <div>
            <h2 className="text-sm font-bold text-ink">
              Program Change Requests
            </h2>
            <p className="mt-1 text-xs text-ink-secondary">
              Pending requests do not affect the Reviewee until approved.
            </p>
          </div>
          {requestFeedback && (
            <p role="status" className="text-xs text-ink-secondary">
              {requestFeedback}
            </p>
          )}
          {programChangeRequestsError ? (
            <p role="alert" className="text-xs text-red-700">
              Program change requests could not be loaded.
            </p>
          ) : programChangeRequests.filter(
            (request) => request.status === "pending",
          ).length === 0 ? (
            <p className="text-xs text-ink-muted">
              No pending Program change requests.
            </p>
          ) : (
            <div className="space-y-2">
              {programChangeRequests
                .filter((request) => request.status === "pending")
                .map((request) => (
                  <div
                    key={request.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-surface px-3 py-3"
                  >
                    <div className="text-xs text-ink-secondary">
                      <p className="font-semibold text-ink">
                        {request.userFullName} · {request.userEmail}
                      </p>
                      <p className="mt-1">
                        {request.currentProgramCode} -{" "}
                        {request.currentProgramName}
                        {" → "}
                        {request.requestedProgramCode} -{" "}
                        {request.requestedProgramName}
                      </p>
                      <p className="mt-1">
                        Target exam date: {request.targetExamDate}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      {canDecideProgramChanges && (
                        <button
                          type="button"
                          disabled={approveProgramChange.isPending}
                          onClick={() =>
                            approveProgramChange.mutate(request.id)
                          }
                          className="rounded-lg bg-accent px-3 py-2 text-xs font-bold text-white disabled:opacity-60"
                        >
                          Approve
                        </button>
                      )}
                      {canDecideProgramChanges && (
                        <button
                          type="button"
                          disabled={rejectProgramChange.isPending}
                          onClick={() => {
                            const reason = window.prompt(
                              "Optional rejection reason:",
                            );
                            if (reason !== null) {
                              rejectProgramChange.mutate({
                                requestId: request.id,
                                reason: reason.trim() || undefined,
                              });
                            }
                          }}
                          className="rounded-lg border border-red-200 px-3 py-2 text-xs font-bold text-red-700"
                        >
                          Reject
                        </button>
                      )}
                    </div>
                  </div>
                ))}
            </div>
          )}
        </section>
      )}

      {canManageSessions && canViewUsers && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 text-xs text-ink-secondary">
            {selectedUserIds.length} selected (max {MAX_SELECTED_USERS})
          </span>
          <button
            type="button"
            disabled={
              selectedUserIds.length === 0 ||
              updateMultipleSessionLogin.isPending
            }
            onClick={() => updateMultipleSessionLogin.mutate(true)}
            className="rounded-xl border border-[var(--border-subtle)] bg-surface px-3 py-1.5 text-xs font-semibold text-ink disabled:opacity-50"
          >
            Enable multi-device login
          </button>
          <button
            type="button"
            disabled={
              selectedUserIds.length === 0 ||
              updateMultipleSessionLogin.isPending
            }
            onClick={() => updateMultipleSessionLogin.mutate(false)}
            className="rounded-xl border border-[var(--border-subtle)] bg-surface px-3 py-1.5 text-xs font-semibold text-ink disabled:opacity-50"
          >
            Disable multi-device login
          </button>
        </div>
      )}

      {error && (
        <p role="alert" className="text-xs text-red-700">
          {error}
        </p>
      )}
      {userActionFeedback && (
        <p role="status" className="text-xs text-ink-secondary">
          {userActionFeedback}
        </p>
      )}

      {!canViewUsers ? (
        <p className="text-xs text-ink-secondary">
          You can review Program change requests but do not have permission to
          view the full User directory.
        </p>
      ) : usersError ? (
        <p role="alert" className="text-xs text-red-700">
          The User directory could not be loaded.
        </p>
      ) : isLoading ? (
        <p className="text-xs text-ink-secondary">Loading users...</p>
      ) : (
        <div className="divide-y divide-[var(--border-subtle)] rounded-2xl border border-[var(--border-subtle)] bg-canvas">
          {filtered.map((u) => {
            const isSelf = me?.id === u.id;
            return (
              <div
                key={u.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
              >
                <div>
                  <label className="mb-1 flex items-center gap-2 text-ink-secondary">
                    {canManageSessions && (
                      <input
                        type="checkbox"
                        aria-label={`Select ${u.email}`}
                        disabled={
                          !selectedUserIds.includes(u.id) &&
                          selectedUserIds.length >= MAX_SELECTED_USERS
                        }
                        checked={selectedUserIds.includes(u.id)}
                        onChange={(e) =>
                          setSelectedUserIds((current) =>
                            e.target.checked
                              ? [...current, u.id]
                              : current.filter((id) => id !== u.id),
                          )
                        }
                      />
                    )}
                    <span>
                      {u.fullName} {isSelf ? "(you)" : ""}
                    </span>
                  </label>
                  <div className="text-ink-muted">{u.email}</div>
                  {canManageSessions && (
                    <div className="mt-1 text-[10px] text-ink-secondary">
                      Multi-device login:{" "}
                      {u.allowMultipleSessions ? "Enabled" : "Disabled"}
                    </div>
                  )}
                </div>
                {isAdmin && (
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label={`Role for ${u.email}`}
                      disabled={isSelf || updateRole.isPending}
                      value={u.role}
                      onChange={(e) =>
                        updateRole.mutate({
                          userId: u.id,
                          role: e.target.value as Role,
                        })
                      }
                      className="rounded-xl border border-[var(--border-subtle)] bg-surface px-3 py-1.5 text-xs font-semibold text-ink disabled:opacity-60"
                    >
                      {ROLES.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                    <span className="text-[10px] text-ink-secondary">
                      {u.isActive ? "Account active" : "Banned"}
                    </span>
                    <button
                      type="button"
                      aria-label={`Delete or ban account for ${u.email}`}
                      disabled={
                        updateUserStatus.isPending ||
                        deleteUserAccount.isPending ||
                        isSelf
                      }
                      onClick={() => setAccountActionUserId(u.id)}
                      className="rounded-xl border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-semibold text-ink disabled:opacity-50"
                    >
                      Delete account
                    </button>
                    <button
                      type="button"
                      aria-label={`Revoke licenses for ${u.email}`}
                      disabled={revokeUserSubscriptions.isPending}
                      onClick={() => {
                        if (
                          window.confirm(
                            `Revoke all active Subscriptions for ${u.email}? This removes their program licenses but preserves payment and learning history.`,
                          )
                        ) {
                          revokeUserSubscriptions.mutate(u.id);
                        }
                      }}
                      className="rounded-xl border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700 disabled:opacity-50"
                    >
                      Revoke licenses
                    </button>
                  </div>
                )}

              </div>
            );
          })}
        </div>
      )}
      {accountActionUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onMouseDown={(event) => {
            if (
              event.target === event.currentTarget &&
              !updateUserStatus.isPending &&
              !deleteUserAccount.isPending
            ) {
              setAccountActionUserId(null);
            }
          }}
          onKeyDown={(event) => {
            if (
              event.key === "Escape" &&
              !updateUserStatus.isPending &&
              !deleteUserAccount.isPending
            ) {
              setAccountActionUserId(null);
            }
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="account-actions-title"
            aria-describedby="account-actions-description"
            className="w-full max-w-lg space-y-5 rounded-3xl border border-[var(--border-subtle)] bg-surface p-6 shadow-2xl"
          >
            <header className="flex items-start justify-between gap-4">
              <div>
                <h2
                  id="account-actions-title"
                  className="font-display text-lg font-bold text-ink"
                >
                  Account actions
                </h2>
                <p
                  id="account-actions-description"
                  className="mt-1 text-xs text-ink-secondary"
                >
                  Choose how to handle {accountActionUser.fullName} (
                  {accountActionUser.email}). Banning blocks sign-in but keeps
                  their data and can be reversed. Permanent deletion removes
                  their account data and requires a fresh sign-up.
                </p>
              </div>
              <button
                type="button"
                autoFocus
                aria-label="Close account actions"
                disabled={
                  updateUserStatus.isPending || deleteUserAccount.isPending
                }
                onClick={() => setAccountActionUserId(null)}
                className="rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-xs font-semibold text-ink-secondary disabled:opacity-50"
              >
                Close
              </button>
            </header>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                disabled={
                  updateUserStatus.isPending || deleteUserAccount.isPending
                }
                onClick={() =>
                  updateUserStatus.mutate({
                    userId: accountActionUser.id,
                    fullName: accountActionUser.fullName,
                    isActive: !accountActionUser.isActive,
                  })
                }
                className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-semibold text-ink disabled:opacity-50"
              >
                {accountActionUser.isActive ? "Ban account" : "Unban account"}
              </button>
              <button
                type="button"
                disabled={
                  updateUserStatus.isPending || deleteUserAccount.isPending
                }
                onClick={() => {
                  if (
                    window.confirm(
                      `Permanently delete ${accountActionUser.fullName} (${accountActionUser.email}) and all related data, including learning history, Subscriptions, payment proofs, and uploaded images? This cannot be undone. They will need to sign up again, and their previous data will not be restored.`,
                    )
                  ) {
                    deleteUserAccount.mutate({
                      userId: accountActionUser.id,
                      fullName: accountActionUser.fullName,
                    });
                  }
                }}
                className="rounded-xl border border-red-200 px-4 py-2 text-xs font-semibold text-red-700 disabled:opacity-50"
              >
                Delete completely
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

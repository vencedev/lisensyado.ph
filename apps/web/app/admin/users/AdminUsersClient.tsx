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
  const [subscriptionGrantUserId, setSubscriptionGrantUserId] = useState<
    string | null
  >(null);
  const [subscriptionPlanId, setSubscriptionPlanId] = useState("");
  const [programChangeUserId, setProgramChangeUserId] = useState<string | null>(
    null,
  );
  const [assignedProgramId, setAssignedProgramId] = useState("");
  const [targetExamDate, setTargetExamDate] = useState("");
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
    data: availablePrograms = [],
    isLoading: availableProgramsLoading,
    isError: availableProgramsError,
  } = useQuery({
    queryKey: ["admin", "available-programs"],
    enabled: isAdmin,
    queryFn: async () => {
      const res = await api.GET("/programs");
      if (res.error) throw new Error("Failed to load Programs");
      return res.data ?? [];
    },
  });

  const {
    data: subscriptionPlans = [],
    isLoading: subscriptionPlansLoading,
    isError: subscriptionPlansError,
  } = useQuery({
    queryKey: ["admin", "subscription-plans"],
    enabled: isAdmin,
    queryFn: async () => {
      const res = await api.GET("/payments/plans");
      if (res.error) throw new Error("Failed to load Subscription plans");
      return res.data ?? [];
    },
  });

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
  const programChangeUser =
    users.find((user) => user.id === programChangeUserId) ?? null;
  const subscriptionGrantUser =
    users.find((user) => user.id === subscriptionGrantUserId) ?? null;
  const {
    data: currentProgramRegistrations = [],
    isLoading: currentProgramRegistrationsLoading,
    isError: currentProgramRegistrationsError,
  } = useQuery({
    queryKey: ["admin", "user-programs", programChangeUserId],
    enabled: isAdmin && programChangeUserId !== null,
    queryFn: async () => {
      if (!programChangeUserId) {
        throw new Error("No Reviewee selected");
      }
      const res = await api.GET("/admin/users/{userId}/programs", {
        params: { path: { userId: programChangeUserId } },
      });
      if (res.error) throw new Error("Failed to load current Programs");
      return res.data ?? [];
    },
  });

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

  const grantUserSubscription = useMutation({
    mutationFn: async ({
      userId,
      planId,
    }: {
      userId: string;
      planId: string;
      fullName: string;
      planName: string;
    }) => {
      const res = await api.POST("/admin/users/{userId}/subscriptions", {
        params: { path: { userId } },
        body: { planId },
      });
      if (res.error) throw new Error("Failed to add Subscription");
    },
    onSuccess: (_, { fullName, planName }) => {
      setError(null);
      setUserActionFeedback(
        `Added ${planName} Subscription for ${fullName}.`,
      );
      setSubscriptionGrantUserId(null);
    },
    onError: (err) => {
      setError(
        err instanceof Error ? err.message : "Failed to add Subscription",
      );
    },
  });

  const changeUserProgram = useMutation({
    mutationFn: async ({
      userId,
      programId,
      targetExamDate,
    }: {
      userId: string;
      programId: string;
      targetExamDate: string;
      fullName: string;
      programName: string;
    }) => {
      const res = await api.PATCH("/admin/users/{userId}/program", {
        params: { path: { userId } },
        body: { programId, targetExamDate },
      });
      if (res.error) throw new Error("Failed to change the user's Program");
    },
    onSuccess: (_, { fullName, programName, targetExamDate }) => {
      setError(null);
      setUserActionFeedback(
        `Changed ${fullName}'s Program to ${programName} (${targetExamDate}).`,
      );
      setProgramChangeUserId(null);
      void queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
      void queryClient.invalidateQueries({
        queryKey: ["admin", "program-change-requests"],
      });
    },
    onError: (err) => {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to change the user's Program",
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
  const pendingProgramChanges = programChangeRequests.filter(
    (request) => request.status === "pending",
  );

  if (portalAccessError) {
    return (
      <p
        role="alert"
        className="rounded-3xl border border-red-200 bg-surface p-5 text-sm text-red-700 shadow-sm"
      >
        Portal permissions could not be loaded. Refresh and try again.
      </p>
    );
  }

  return (
    <div className="min-w-0 space-y-5">
      <header className="flex min-w-0 flex-col gap-4 rounded-3xl border border-[var(--border-subtle)] bg-surface p-5 shadow-sm sm:flex-row sm:items-end sm:justify-between sm:p-6">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wide text-accent">
            Admin workspace
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-ink sm:text-3xl">
            Users &amp; Role Assignment
          </h1>
          <p className="mt-1.5 text-sm leading-6 text-ink-secondary">
            Manage accounts, roles, and Reviewee access.
          </p>
        </div>
        {canViewUsers && (
          <label className="block w-full sm:max-w-sm">
            <span className="sr-only">Search name or email...</span>
            <input
              type="search"
              placeholder="Search name or email..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="min-h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-canvas px-4 text-sm text-ink placeholder:text-ink-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
            />
          </label>
        )}
      </header>

      {canViewProgramChanges && (
        <section className="min-w-0 space-y-4 rounded-3xl border border-[var(--border-subtle)] bg-surface p-4 shadow-sm sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-wide text-accent">
                Reviewee requests
              </p>
              <h2 className="mt-1 font-display text-lg font-bold text-ink">
                Program Change Requests
              </h2>
              <p className="mt-1 text-sm leading-6 text-ink-secondary">
              Pending requests do not affect the Reviewee until approved.
              </p>
            </div>
            <span className="inline-flex min-h-9 w-fit items-center rounded-full border border-[var(--border-subtle)] bg-canvas px-3 text-xs font-semibold text-ink-secondary">
              {pendingProgramChanges.length} pending
            </span>
          </div>
          {requestFeedback && (
            <p
              role="status"
              className="rounded-xl bg-canvas p-3 text-sm text-ink-secondary"
            >
              {requestFeedback}
            </p>
          )}
          {programChangeRequestsError ? (
            <p
              role="alert"
              className="rounded-xl border border-red-200 bg-canvas p-3 text-sm text-red-700"
            >
              Program change requests could not be loaded.
            </p>
          ) : pendingProgramChanges.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-canvas p-4">
              <p className="text-sm font-semibold text-ink">You&apos;re all caught up</p>
              <p className="mt-1 text-sm text-ink-secondary">
                No pending Program change requests.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {pendingProgramChanges.map((request) => (
                  <div
                    key={request.id}
                    className="flex min-w-0 flex-col gap-4 rounded-2xl border border-[var(--border-subtle)] bg-canvas p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 text-sm text-ink-secondary">
                      <p className="break-words font-semibold text-ink">
                        {request.userFullName} · {request.userEmail}
                      </p>
                      <p className="mt-2 break-words leading-6">
                        {request.currentProgramCode} -{" "}
                        {request.currentProgramName}
                        {" → "}
                        {request.requestedProgramCode} -{" "}
                        {request.requestedProgramName}
                      </p>
                      <p className="mt-1 text-xs">
                        Target exam date: {request.targetExamDate}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap gap-2">
                      {canDecideProgramChanges && (
                        <button
                          type="button"
                          disabled={approveProgramChange.isPending}
                          onClick={() =>
                            approveProgramChange.mutate(request.id)
                          }
                          className="min-h-11 rounded-xl bg-accent px-4 text-sm font-bold text-white transition hover:bg-accent-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-60"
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
                          className="min-h-11 rounded-xl border border-red-200 px-4 text-sm font-bold text-red-700 transition hover:bg-red-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700"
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
        <section className="flex min-w-0 flex-col gap-4 rounded-3xl border border-[var(--border-subtle)] bg-surface p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-accent">
              Bulk controls
            </p>
            <h2 className="mt-1 font-display text-lg font-bold text-ink">
              Multi-device login
            </h2>
            <p className="mt-1 text-sm text-ink-secondary">
              Apply a sign-in setting to selected users.
            </p>
          </div>
          <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
            <span className="inline-flex min-h-10 w-fit items-center rounded-full border border-[var(--border-subtle)] bg-canvas px-3 text-xs font-semibold text-ink-secondary">
              {selectedUserIds.length} of {MAX_SELECTED_USERS} selected
            </span>
            <button
              type="button"
              disabled={
                selectedUserIds.length === 0 ||
                updateMultipleSessionLogin.isPending
              }
              onClick={() => updateMultipleSessionLogin.mutate(true)}
              className="min-h-11 rounded-xl border border-[var(--border-subtle)] bg-canvas px-4 text-sm font-semibold text-ink transition hover:border-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50"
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
              className="min-h-11 rounded-xl border border-[var(--border-subtle)] bg-canvas px-4 text-sm font-semibold text-ink transition hover:border-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50"
            >
              Disable multi-device login
            </button>
          </div>
        </section>
      )}

      {error && (
        <p
          role="alert"
          className="rounded-2xl border border-red-200 bg-surface p-4 text-sm text-red-700"
        >
          {error}
        </p>
      )}
      {userActionFeedback && (
        <p
          role="status"
          className="rounded-2xl border border-[var(--border-subtle)] bg-surface p-4 text-sm text-ink-secondary"
        >
          {userActionFeedback}
        </p>
      )}

      <section aria-label="User directory" className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-accent">
              People
            </p>
            <h2 className="mt-1 font-display text-xl font-bold text-ink">
              User directory
            </h2>
          </div>
          {canViewUsers && !isLoading && !usersError && (
            <p className="text-sm text-ink-secondary">
              {filtered.length} of {users.length} users
            </p>
          )}
        </div>
        {!canViewUsers ? (
          <p className="rounded-2xl border border-[var(--border-subtle)] bg-surface p-5 text-sm leading-6 text-ink-secondary">
            You can review Program change requests but do not have permission
            to view the full User directory.
          </p>
        ) : usersError ? (
          <p
            role="alert"
            className="rounded-2xl border border-red-200 bg-surface p-5 text-sm text-red-700"
          >
            The User directory could not be loaded.
          </p>
        ) : isLoading ? (
          <p
            role="status"
            className="rounded-2xl border border-[var(--border-subtle)] bg-surface p-5 text-sm text-ink-secondary"
          >
            Loading users...
          </p>
        ) : filtered.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-[var(--border-subtle)] bg-surface p-6 text-center shadow-sm">
            <h3 className="font-display text-base font-bold text-ink">
              {search
                ? `No results for "${search}"`
                : "No users to display yet"}
            </h3>
            <p className="mt-1 text-sm text-ink-secondary">
              {search
                ? "Try another name or email address."
                : "Users will appear here when available."}
            </p>
          </div>
        ) : (
          <div className="grid min-w-0 gap-3">
            {filtered.map((u) => {
              const isSelf = me?.id === u.id;
              const userIdentity = (
                <>
                  <span className="break-words font-display text-base font-bold text-ink">
                    {u.fullName}
                  </span>
                  {isSelf && (
                    <span className="rounded-full bg-soft px-2.5 py-1 text-[11px] font-bold text-accent">
                      You
                    </span>
                  )}
                </>
              );
              return (
                <article
                  key={u.id}
                  className="grid min-w-0 gap-4 rounded-3xl border border-[var(--border-subtle)] bg-surface p-4 shadow-sm transition hover:border-accent/50 sm:p-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] xl:items-center"
                >
                  <div className="min-w-0">
                    {canManageSessions ? (
                      <label className="flex min-w-0 cursor-pointer items-center gap-3">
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
                          className="h-4 w-4 shrink-0 accent-accent"
                        />
                        <span className="flex min-w-0 flex-wrap items-center gap-2">
                          {userIdentity}
                        </span>
                      </label>
                    ) : (
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        {userIdentity}
                      </div>
                    )}
                    <p className="mt-1 break-all text-sm text-ink-secondary">
                      {u.email}
                    </p>
                    {canManageSessions && (
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <span className="text-xs text-ink-muted">
                          Multi-device login
                        </span>
                        <span className="rounded-full border border-[var(--border-subtle)] bg-canvas px-2.5 py-1 text-xs font-semibold text-ink-secondary">
                          {u.allowMultipleSessions ? "Enabled" : "Disabled"}
                        </span>
                      </div>
                    )}
                  </div>
                  {isAdmin && (
                    <div className="grid min-w-0 grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center sm:justify-end">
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
                        className="col-span-2 min-h-11 w-full rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 text-sm font-semibold text-ink disabled:opacity-60 sm:col-span-1 sm:w-auto"
                      >
                        {ROLES.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                      <span
                        className={`col-span-2 inline-flex min-h-10 w-fit items-center rounded-full border px-3 text-xs font-semibold sm:col-span-1 ${
                          u.isActive
                            ? "border-accent/20 bg-soft text-accent"
                            : "border-red-200 bg-red-50 text-red-700"
                        }`}
                      >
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
                        className="min-h-11 rounded-xl border border-[var(--border-subtle)] px-3 text-sm font-semibold text-ink transition hover:border-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50"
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
                        className="min-h-11 rounded-xl border border-red-200 px-3 text-sm font-semibold text-red-700 transition hover:bg-red-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-700 disabled:opacity-50"
                      >
                        Revoke licenses
                      </button>
                      {u.role === "reviewee" && (
                        <>
                          <button
                            type="button"
                            aria-label={`Change Program for ${u.email}`}
                            disabled={availableProgramsLoading}
                            onClick={() => {
                              setAssignedProgramId(
                                availablePrograms[0]?.id ?? "",
                              );
                              setTargetExamDate("");
                              setProgramChangeUserId(u.id);
                            }}
                            className="min-h-11 rounded-xl border border-[var(--border-subtle)] px-3 text-sm font-semibold text-ink transition hover:border-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50"
                          >
                            Change Program
                          </button>
                          <button
                            type="button"
                            aria-label={`Add subscription for ${u.email}`}
                            disabled={subscriptionPlansLoading}
                            onClick={() => {
                              setSubscriptionPlanId(
                                subscriptionPlans[0]?.id ?? "",
                              );
                              setSubscriptionGrantUserId(u.id);
                            }}
                            className="min-h-11 rounded-xl border border-[var(--border-subtle)] px-3 text-sm font-semibold text-ink transition hover:border-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50"
                          >
                            Add subscription
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
      {programChangeUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onMouseDown={(event) => {
            if (
              event.target === event.currentTarget &&
              !changeUserProgram.isPending
            ) {
              setProgramChangeUserId(null);
            }
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape" && !changeUserProgram.isPending) {
              setProgramChangeUserId(null);
            }
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="program-change-title"
            className="w-full max-w-lg space-y-5 rounded-3xl border border-[var(--border-subtle)] bg-surface p-6 shadow-2xl"
          >
            <header className="flex items-start justify-between gap-4">
              <div>
                <h2
                  id="program-change-title"
                  className="font-display text-lg font-bold text-ink"
                >
                  Change Reviewee Program
                </h2>
                <p className="mt-1 text-xs text-ink-secondary">
                  This replaces all existing Program registrations for{" "}
                  {programChangeUser.fullName}. Any pending Program change
                  request will be rejected as superseded.
                </p>
                <p className="mt-1 text-xs text-ink-secondary">
                  Currently registered:{" "}
                  {currentProgramRegistrationsLoading
                    ? "Loading..."
                    : currentProgramRegistrationsError
                      ? "Could not load"
                      : currentProgramRegistrations.length > 0
                        ? currentProgramRegistrations
                            .map((registration) => registration.name)
                            .join(", ")
                        : "None"}
                </p>
              </div>
              <button
                type="button"
                autoFocus
                aria-label="Close Program change"
                disabled={changeUserProgram.isPending}
                onClick={() => setProgramChangeUserId(null)}
                className="rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-xs font-semibold text-ink-secondary disabled:opacity-50"
              >
                Close
              </button>
            </header>
            {availableProgramsError ? (
              <p role="alert" className="text-xs text-red-700">
                Programs could not be loaded.
              </p>
            ) : availablePrograms.length === 0 ? (
              <p className="text-xs text-ink-secondary">
                There are no active Programs to assign.
              </p>
            ) : (
              <>
                <label className="block space-y-2 text-xs font-semibold text-ink">
                  Program
                  <select
                    required
                    value={assignedProgramId}
                    onChange={(event) =>
                      setAssignedProgramId(event.currentTarget.value)
                    }
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-xs font-normal text-ink"
                  >
                    {availablePrograms.map((program) => (
                      <option key={program.id} value={program.id}>
                        {program.code} · {program.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-2 text-xs font-semibold text-ink">
                  New target exam date
                  <input
                    type="date"
                    required
                    value={targetExamDate}
                    onChange={(event) =>
                      setTargetExamDate(event.currentTarget.value)
                    }
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-xs font-normal text-ink"
                  />
                </label>
              </>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                disabled={
                  !assignedProgramId ||
                  !targetExamDate ||
                  availableProgramsError ||
                  availablePrograms.length === 0 ||
                  currentProgramRegistrationsLoading ||
                  currentProgramRegistrationsError ||
                  changeUserProgram.isPending
                }
                onClick={() => {
                  const program = availablePrograms.find(
                    (item) => item.id === assignedProgramId,
                  );
                  if (!program) return;
                  changeUserProgram.mutate({
                    userId: programChangeUser.id,
                    fullName: programChangeUser.fullName,
                    programId: program.id,
                    programName: program.name,
                    targetExamDate,
                  });
                }}
                className="rounded-xl bg-accent px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
              >
                {changeUserProgram.isPending
                  ? "Changing..."
                  : "Change Program"}
              </button>
            </div>
          </section>
        </div>
      )}
      {subscriptionGrantUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onMouseDown={(event) => {
            if (
              event.target === event.currentTarget &&
              !grantUserSubscription.isPending
            ) {
              setSubscriptionGrantUserId(null);
            }
          }}
          onKeyDown={(event) => {
            if (
              event.key === "Escape" &&
              !grantUserSubscription.isPending
            ) {
              setSubscriptionGrantUserId(null);
            }
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="subscription-grant-title"
            className="w-full max-w-lg space-y-5 rounded-3xl border border-[var(--border-subtle)] bg-surface p-6 shadow-2xl"
          >
            <header className="flex items-start justify-between gap-4">
              <div>
                <h2
                  id="subscription-grant-title"
                  className="font-display text-lg font-bold text-ink"
                >
                  Add a Subscription
                </h2>
                <p className="mt-1 text-xs text-ink-secondary">
                  Choose a plan to grant to {subscriptionGrantUser.fullName}.
                  Access starts immediately. No payment is taken or recorded.
                </p>
              </div>
              <button
                type="button"
                autoFocus
                aria-label="Close subscription grant"
                disabled={grantUserSubscription.isPending}
                onClick={() => setSubscriptionGrantUserId(null)}
                className="rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-xs font-semibold text-ink-secondary disabled:opacity-50"
              >
                Close
              </button>
            </header>
            {subscriptionPlansError ? (
              <p role="alert" className="text-xs text-red-700">
                Subscription plans could not be loaded.
              </p>
            ) : subscriptionPlans.length === 0 ? (
              <p className="text-xs text-ink-secondary">
                There are no active Subscription plans to grant.
              </p>
            ) : (
              <label className="block space-y-2 text-xs font-semibold text-ink">
                Subscription plan
                <select
                  required
                  value={subscriptionPlanId}
                  onChange={(event) =>
                    setSubscriptionPlanId(event.currentTarget.value)
                  }
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-xs font-normal text-ink"
                >
                  {subscriptionPlans.map((plan) => (
                    <option key={plan.id} value={plan.id}>
                      {plan.programCode} · {plan.name} ·{" "}
                      {plan.durationType === "seasonal"
                        ? `Until Board Exam · ${plan.seasonalBoardExamDate}`
                        : `${plan.durationDays} days`}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                disabled={
                  !subscriptionPlanId ||
                  subscriptionPlansError ||
                  subscriptionPlans.length === 0 ||
                  grantUserSubscription.isPending
                }
                onClick={() => {
                  const plan = subscriptionPlans.find(
                    (item) => item.id === subscriptionPlanId,
                  );
                  if (!plan) return;
                  grantUserSubscription.mutate({
                    userId: subscriptionGrantUser.id,
                    fullName: subscriptionGrantUser.fullName,
                    planId: plan.id,
                    planName: plan.name,
                  });
                }}
                className="rounded-xl bg-accent px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
              >
                {grantUserSubscription.isPending
                  ? "Adding..."
                  : "Grant subscription"}
              </button>
            </div>
          </section>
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

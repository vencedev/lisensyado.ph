"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "@/lib/api";

const ROLES = ["reviewee", "instructor", "admin"] as const;
const MAX_SELECTED_USERS = 100;
type Role = (typeof ROLES)[number];

export default function AdminUsersClient() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [requestFeedback, setRequestFeedback] = useState<string | null>(null);

  const { data: me } = useQuery({
    queryKey: ["auth", "me"],
    queryFn: async () => {
      const res = await api.GET("/auth/me");
      return res.data ?? null;
    },
  });

  const { data: users = [], isLoading } = useQuery({
    queryKey: ["admin", "users"],
    queryFn: async () => {
      const res = await api.GET("/admin/users");
      if (res.error) throw new Error("Failed to load users");
      return res.data ?? [];
    },
  });

  const { data: programChangeRequests = [] } = useQuery({
    queryKey: ["admin", "program-change-requests"],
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

  return (
    <div className="rounded-3xl bg-surface border border-[var(--border-subtle)] p-6 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-lg font-bold text-ink">
          Users &amp; Role Assignment
        </h1>
        <input
          type="search"
          placeholder="Search name or email..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-1.5 text-xs text-ink"
        />
      </div>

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
        {programChangeRequests.filter((request) => request.status === "pending").length === 0 ? (
          <p className="text-xs text-ink-muted">No pending Program change requests.</p>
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
                      {request.currentProgramCode} - {request.currentProgramName}
                      {" → "}
                      {request.requestedProgramCode} - {request.requestedProgramName}
                    </p>
                    <p className="mt-1">
                      Target exam date: {request.targetExamDate}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={approveProgramChange.isPending}
                      onClick={() => approveProgramChange.mutate(request.id)}
                      className="rounded-lg bg-accent px-3 py-2 text-xs font-bold text-white disabled:opacity-60"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={rejectProgramChange.isPending}
                      onClick={() => {
                        const reason = window.prompt("Optional rejection reason:");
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
                  </div>
                </div>
              ))}
          </div>
        )}
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 text-xs text-ink-secondary">
          {selectedUserIds.length} selected (max {MAX_SELECTED_USERS})
        </span>
        <button
          type="button"
          disabled={
            selectedUserIds.length === 0 || updateMultipleSessionLogin.isPending
          }
          onClick={() => updateMultipleSessionLogin.mutate(true)}
          className="rounded-xl border border-[var(--border-subtle)] bg-surface px-3 py-1.5 text-xs font-semibold text-ink disabled:opacity-50"
        >
          Enable multi-device login
        </button>
        <button
          type="button"
          disabled={
            selectedUserIds.length === 0 || updateMultipleSessionLogin.isPending
          }
          onClick={() => updateMultipleSessionLogin.mutate(false)}
          className="rounded-xl border border-[var(--border-subtle)] bg-surface px-3 py-1.5 text-xs font-semibold text-ink disabled:opacity-50"
        >
          Disable multi-device login
        </button>
      </div>

      {error && (
        <p role="alert" className="text-xs text-red-700">
          {error}
        </p>
      )}

      {isLoading ? (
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
                    <span>
                      {u.fullName} {isSelf ? "(you)" : ""}
                    </span>
                  </label>
                  <div className="text-ink-muted">{u.email}</div>
                  <div className="mt-1 text-[10px] text-ink-secondary">
                    Multi-device login:{" "}
                    {u.allowMultipleSessions ? "Enabled" : "Disabled"}
                  </div>
                </div>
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
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

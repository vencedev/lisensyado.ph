"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "@/lib/api";

const ROLES = ["reviewee", "instructor", "admin"] as const;
type Role = (typeof ROLES)[number];

export default function AdminUsersClient() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);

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
                  <div className="font-semibold text-ink">
                    {u.fullName} {isSelf ? "(you)" : ""}
                  </div>
                  <div className="text-ink-muted">{u.email}</div>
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

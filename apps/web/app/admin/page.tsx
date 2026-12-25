"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { AdminOverviewReport } from "@/components/admin/AdminOverviewReport";
import { useActivePortalId } from "@/lib/active-portal";
import { api } from "@/lib/api";

export default function AdminIndexPage() {
  const activePortalId = useActivePortalId();

  const userQuery = useQuery({
    queryKey: ["auth", "me"],
    queryFn: async () => {
      const res = await api.GET("/auth/me");
      if (res.error || !res.data) throw new Error("Unable to load your account.");
      return res.data;
    },
  });
  const portalAccessQuery = useQuery({
    queryKey: ["auth", "portal-access"],
    enabled: Boolean(userQuery.data),
    queryFn: async () => {
      const res = await api.GET("/auth/portal-access");
      if (res.error || !res.data) {
        throw new Error("Unable to load your assigned roles.");
      }
      return res.data;
    },
  });

  const staffRoles = portalAccessQuery.data?.staffRoles ?? [];
  const activeStaffRole =
    staffRoles.find((role) => role.id === activePortalId) ??
    (userQuery.data?.role === "admin" ? undefined : staffRoles[0]);
  const isAdminPortal =
    userQuery.data?.role === "admin" && !activeStaffRole;

  const capabilitiesQuery = useQuery({
    queryKey: ["admin", "staff-role-capabilities"],
    enabled: isAdminPortal,
    queryFn: async () => {
      const res = await api.GET("/admin/staff-roles/capabilities");
      if (res.error) throw new Error("Unable to load portal navigation.");
      return res.data ?? [];
    },
  });

  const reportQuery = useQuery({
    queryKey: [
      "admin",
      "overview",
      "report",
      isAdminPortal ? "admin" : activeStaffRole?.id ?? "none",
    ],
    enabled: Boolean(userQuery.data) && (isAdminPortal || Boolean(activeStaffRole)),
    queryFn: async () => {
      const res = await api.GET("/admin/overview/report", {
        params: {
          query: activeStaffRole ? { staffRoleId: activeStaffRole.id } : undefined,
        },
      });
      if (
        res.error ||
        !res.data ||
        typeof res.data !== "object" ||
        !("summary" in res.data)
      ) {
        return null;
      }
      return res.data;
    },
  });

  const navigation = isAdminPortal
    ? (capabilitiesQuery.data ?? [])
        .filter((item) =>
          portalAccessQuery.data?.capabilities.includes(item.key),
        )
        .map((item) => ({
          href: item.href,
          label: item.navigationLabel,
          description: item.description,
        }))
    : (activeStaffRole?.navigation ?? []).map((item) => ({
        ...item,
        description: `Open ${item.label.toLowerCase()} for your assigned role.`,
      }));
  const portalName = isAdminPortal ? "Admin" : (activeStaffRole?.name ?? "Staff");
  const deduplicatedWorkspaces = navigation.filter(
    (item, index, list) =>
      list.findIndex((candidate) => candidate.href === item.href) === index,
  );

  if (
    userQuery.isLoading ||
    portalAccessQuery.isLoading ||
    (isAdminPortal && capabilitiesQuery.isLoading)
  ) {
    return (
      <p className="rounded-2xl bg-surface p-6 text-sm text-ink-secondary">
        Loading your portal overview...
      </p>
    );
  }

  if (
    userQuery.isError ||
    portalAccessQuery.isError ||
    (isAdminPortal && capabilitiesQuery.isError)
  ) {
    return (
      <p role="alert" className="rounded-2xl bg-surface p-6 text-sm text-red-700">
        Unable to load your portal overview. Please refresh and try again.
      </p>
    );
  }

  if (reportQuery.isLoading) {
    return (
      <div className="min-w-0 space-y-4 sm:space-y-5">
        <header className="rounded-3xl border border-[var(--border-subtle)] bg-surface p-5 shadow-sm sm:p-6">
          <p className="text-xs font-bold uppercase tracking-wide text-accent">
            {portalName} portal
          </p>
          <h1 className="mt-1.5 font-display text-3xl font-bold text-ink">
            Overview
          </h1>
          <p className="mt-1.5 text-sm text-ink-secondary">
            Loading your role overview and statistics...
          </p>
        </header>
        <div className="grid min-w-0 grid-cols-1 gap-3 min-[360px]:grid-cols-2 sm:gap-4 xl:grid-cols-4">
          {[0, 1, 2, 3].map((slot) => (
            <div
              key={slot}
              className="h-28 animate-pulse rounded-2xl border border-[var(--border-subtle)] bg-surface"
            />
          ))}
        </div>
      </div>
    );
  }

  if (reportQuery.data) {
    return (
      <AdminOverviewReport
        report={reportQuery.data}
        workspaces={deduplicatedWorkspaces}
      />
    );
  }

  return (
    <div className="space-y-5">
      <header className="rounded-3xl border border-[var(--border-subtle)] bg-surface p-5 shadow-sm sm:p-6">
        <p className="text-xs font-bold uppercase tracking-wide text-accent">
          {portalName} portal
        </p>
        <h1 className="mt-2 font-display text-2xl font-bold text-ink">
          Overview
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-ink-secondary">
          {isAdminPortal
            ? "Manage Lisensyado operations from the workspaces available to your Admin account."
            : `Your ${portalName} overview is based on the Capabilities assigned to this Staff Role.`}
        </p>
        {activeStaffRole && (
          <p className="mt-3 text-xs text-ink-muted">
            {activeStaffRole.programScope === "all"
              ? "All Programs are available in this portal."
              : `${activeStaffRole.programIds.length} assigned Program${activeStaffRole.programIds.length === 1 ? "" : "s"}.`}
          </p>
        )}
      </header>

      <section
        aria-label={`${portalName} workspaces`}
        className="grid min-w-0 grid-cols-1 gap-3 min-[360px]:grid-cols-2 sm:gap-4 xl:grid-cols-3"
      >
        {isAdminPortal && (
          <Link
            href="/admin/roles"
            className="rounded-2xl border border-[var(--border-subtle)] bg-surface p-5 shadow-sm transition hover:border-accent"
          >
            <h2 className="font-display text-base font-bold text-ink">
              Roles &amp; Access
            </h2>
            <p className="mt-2 text-sm text-ink-secondary">
              Assign Staff Roles and manage their Capabilities.
            </p>
            <span className="mt-4 block text-xs font-bold text-accent">
              Open workspace →
            </span>
          </Link>
        )}
        {navigation.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="rounded-2xl border border-[var(--border-subtle)] bg-surface p-5 shadow-sm transition hover:border-accent"
          >
            <h2 className="font-display text-base font-bold text-ink">
              {item.label}
            </h2>
            <p className="mt-2 text-sm text-ink-secondary">
              {item.description}
            </p>
            <span className="mt-4 block text-xs font-bold text-accent">
              Open workspace →
            </span>
          </Link>
        ))}
        {navigation.length === 0 && !isAdminPortal && (
          <p className="rounded-2xl border border-[var(--border-subtle)] bg-surface p-5 text-sm text-ink-secondary">
            No workspaces are assigned to this Staff Role yet.
          </p>
        )}
      </section>
    </div>
  );
}

"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  AwardIcon,
  BadgeCheckIcon,
  BankCard2Icon,
  MailIcon,
} from "pulsoicon-react";
import type { ReactNode } from "react";
import { api } from "@/lib/api";
import { THEMES } from "@/lib/theme";

export default function AdminLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();

  const { data: user, isLoading } = useQuery({
    queryKey: ["auth", "me"],
    queryFn: async () => {
      const res = await api.GET("/auth/me");
      if (res.error) return null;
      return res.data ?? null;
    },
  });

  const logout = useMutation({
    mutationFn: async () => {
      await api.POST("/auth/logout");
    },
    onSuccess: () => {
      queryClient.setQueryData(["auth", "me"], null);
      router.replace("/login");
    },
  });

  if (isLoading) {
    return (
      <main className="min-h-screen flex items-center justify-center p-6">
        <p className="text-sm text-ink-secondary">Checking admin access...</p>
      </main>
    );
  }

  if (!user || user.role !== "admin") {
    return (
      <main className="min-h-screen flex items-center justify-center p-6">
        <div className="max-w-md rounded-3xl bg-surface border border-[var(--border-subtle)] p-8 text-center space-y-4 shadow-sm">
          <h1 className="font-display text-xl font-bold text-ink">
            Admin access required
          </h1>
          <p className="text-sm text-ink-secondary">
            You must be signed in as an Admin to view this area.
          </p>
          <Link
            href="/"
            className="inline-block rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-white hover:bg-accent-hover"
          >
            Back to Reviewee App
          </Link>
        </div>
      </main>
    );
  }

  const navItems = [
    { href: "/admin/payments", label: "Payment Proofs", Icon: BankCard2Icon },
    { href: "/admin/messages", label: "Messages", Icon: MailIcon },
    { href: "/admin/users", label: "Users & Roles", Icon: BadgeCheckIcon },
    { href: "/admin/leaderboards", label: "Leaderboards", Icon: AwardIcon },
  ];

  const theme = THEMES.light;

  return (
    <div
      style={{
        fontFamily:
          "'Plus Jakarta Sans', 'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
        backgroundColor: theme.canvas,
        backgroundImage:
          "radial-gradient(rgba(62, 95, 68, 0.11) 1px, transparent 1px)",
        backgroundSize: "20px 20px",
        color: theme.textPrimary,
      }}
      className="min-h-screen flex flex-col md:flex-row gap-4 sm:gap-6 p-3.5 sm:p-5"
    >
      <aside
        style={{
          backgroundColor: theme.sidebar,
          borderColor: theme.border,
          boxShadow: theme.shadow,
        }}
        className="w-full md:w-60 shrink-0 rounded-[26px] border p-4 flex flex-col justify-between gap-4"
      >
        <div className="space-y-6">
          <div className="flex items-center gap-2.5 px-2">
            <span className="h-9 w-9 rounded-xl bg-accent text-white flex items-center justify-center">
              <AwardIcon size={18} />
            </span>
            <div>
              <div className="font-display text-sm font-bold text-ink">
                Lisensyado Admin
              </div>
              <div className="text-[11px] text-ink-muted">{user.email}</div>
            </div>
          </div>

          <nav aria-label="Admin" className="space-y-1.5">
            {navItems.map(({ href, label, Icon }) => {
              const active = pathname.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                    active
                      ? "bg-accent text-white"
                      : "text-ink-secondary hover:bg-surface-soft hover:text-ink"
                  }`}
                >
                  <Icon size={16} />
                  <span>{label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <button
          type="button"
          onClick={() => logout.mutate()}
          disabled={logout.isPending}
          className="rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-center text-xs font-semibold text-ink hover:bg-surface-soft cursor-pointer"
        >
          {logout.isPending ? "Signing out..." : "Sign out"}
        </button>
      </aside>

      <main className="flex-1 min-w-0">{children}</main>
    </div>
  );
}

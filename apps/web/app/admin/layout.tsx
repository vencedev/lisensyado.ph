"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import gsap from "gsap";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  AwardIcon,
  BadgeCheckIcon,
  BankCard2Icon,
  MailIcon,
  BookOpenIcon,
} from "pulsoicon-react";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { api } from "@/lib/api";
import {
  REVIEWEE_PORTAL_ID,
  storeActivePortal,
  useActivePortalId,
} from "@/lib/active-portal";
import type { components } from "@/lib/api.types";
import { THEMES } from "@/lib/theme";

type PortalAccess = components["schemas"]["UserPortalAccessDto"];
type StaffPortal = NonNullable<PortalAccess["staffRoles"]>[number];
const EMPTY_STAFF_PORTALS: StaffPortal[] = [];
const ADMIN_NAVIGATION_ORDER = [
  "/admin",
  "/admin/payments",
  "/admin/messages",
  "/admin/content",
  "/admin/mock-exams",
  "/admin/users",
  "/admin/leaderboards",
  "/admin/rewards",
  "/admin/roles",
];

function PortalIcon({ href, size }: { href: string; size: number }) {
  if (href.endsWith("/payments")) return <BankCard2Icon size={size} />;
  if (href.endsWith("/messages")) return <MailIcon size={size} />;
  if (href.endsWith("/content")) return <BookOpenIcon size={size} />;
  if (href.endsWith("/mock-exams")) return <BadgeCheckIcon size={size} />;
  if (href.endsWith("/leaderboards") || href.endsWith("/rewards")) return <AwardIcon size={size} />;
  return <BadgeCheckIcon size={size} />;
}

function shortLabel(href: string, label: string) {
  if (href.endsWith("/payments")) return "Payments";
  if (href.endsWith("/messages")) return "Messages";
  if (href.endsWith("/content")) return "Materials";
  if (href.endsWith("/mock-exams")) return "Mock Exams";
  if (href.endsWith("/leaderboards")) return "Boards";
  if (href.endsWith("/users")) return "Users";
  return label;
}

function HiddenAdminContent({ children }: { children: ReactNode }) {
  return (
    <div hidden aria-hidden="true">
      {children}
    </div>
  );
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [isCollapsed, setIsCollapsed] = useState(true);
  const [isMobileNavExpanded, setIsMobileNavExpanded] = useState(false);
  const railRef = useRef<HTMLElement>(null);
  const railSpacerRef = useRef<HTMLDivElement>(null);
  const chevronRef = useRef<SVGSVGElement>(null);

  const { data: user, isLoading } = useQuery({
    queryKey: ["auth", "me"],
    queryFn: async () => {
      const res = await api.GET("/auth/me");
      if (res.error) return null;
      return res.data ?? null;
    },
  });

  const {
    data: portalAccess,
    isLoading: isPortalAccessLoading,
    isError: isPortalAccessError,
  } = useQuery({
    queryKey: ["auth", "portal-access"],
    enabled: Boolean(user),
    queryFn: async () => {
      const res = await api.GET("/auth/portal-access");
      if (res.error || !res.data) {
        throw new Error("Unable to load portal access");
      }
      return res.data;
    },
  });

  const canManageStaffRoles = user?.role === "admin";
  const {
    data: capabilities,
    isLoading: areCapabilitiesLoading,
    isError: areCapabilitiesError,
  } = useQuery({
    queryKey: ["admin", "staff-role-capabilities"],
    enabled: canManageStaffRoles,
    queryFn: async () => {
      const res = await api.GET("/admin/staff-roles/capabilities");
      if (res.error) throw new Error("Unable to load Staff Role capabilities");
      return res.data ?? [];
    },
  });

  const selectedPortalId = useActivePortalId();

  const logout = useMutation({
    mutationFn: async () => {
      await api.POST("/auth/logout");
    },
    onSuccess: () => {
      queryClient.setQueryData(["auth", "me"], null);
      router.replace("/login");
    },
  });

  useEffect(() => {
    const rail = railRef.current;
    const spacer = railSpacerRef.current;
    if (!rail || !spacer) return;
    const width = isCollapsed ? 86 : 272;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      rail.style.width = `${width}px`;
      spacer.style.width = `${width}px`;
      return;
    }

    const timeline = gsap.timeline({
      defaults: { duration: 0.36, ease: "power2.inOut", overwrite: "auto" },
    });
    timeline.to([rail, spacer], { width });
    if (chevronRef.current) {
      timeline.to(chevronRef.current, { rotation: isCollapsed ? 0 : 180 }, 0);
    }
    return () => {
      timeline.kill();
    };
  }, [isCollapsed]);

  const rolePortals = portalAccess?.staffRoles ?? EMPTY_STAFF_PORTALS;
  const portalChoices = useMemo(
    () => [
      ...(user?.role === "admin"
        ? [
            {
              id: "admin",
              name: "Admin",
            },
          ]
        : []),
      ...rolePortals
        .filter((role): role is StaffPortal & { id: string; name: string } =>
          Boolean(role.id && role.name),
        )
        .map((role) => ({ id: role.id, name: role.name })),
      ...(user?.role === "admin" || rolePortals.length > 0
        ? [{ id: REVIEWEE_PORTAL_ID, name: "Reviewee" }]
        : []),
    ],
    [rolePortals, user?.role],
  );
  const activePortalId =
    (selectedPortalId !== REVIEWEE_PORTAL_ID
      ? portalChoices.find((portal) => portal.id === selectedPortalId)?.id
      : undefined) ??
    (user?.role === "admin" ? "admin" : (portalChoices[0]?.id ?? ""));
  const activeRolePortal =
    activePortalId === "admin"
      ? null
      : rolePortals.find((role) => role.id === activePortalId);
  const activePortalCapabilities = useMemo(
    () =>
      activePortalId === "admin"
        ? (portalAccess?.capabilities ?? [])
        : (activeRolePortal?.capabilities ?? []),
    [activePortalId, activeRolePortal, portalAccess],
  );
  const navItems = useMemo(() => {
    const portalNavigation =
      activePortalId === "admin"
        ? [
            { href: "/admin", navigationLabel: "Overview" },
            ...(user?.role === "admin"
              ? [
                  { href: "/admin/roles", navigationLabel: "Roles & Access" },
                  { href: "/admin/rewards", navigationLabel: "Rewards" },
                ]
              : []),
            ...(capabilities ?? [])
              .filter((capability) =>
                activePortalCapabilities.includes(capability.key),
              )
              .map(({ href, navigationLabel }) => ({
                href,
                navigationLabel,
              })),
          ].map(({ href, navigationLabel }) => ({
            href,
            label: navigationLabel,
          }))
        : [
            { href: "/admin", label: "Overview" },
            ...(activeRolePortal?.navigation ?? []).filter(
              (item): item is { href: string; label: string } =>
                Boolean(item.href && item.label),
            ),
          ];
    const seenNavigation = new Set<string>();
    return portalNavigation
      .filter((item) => {
        if (seenNavigation.has(item.href)) return false;
        seenNavigation.add(item.href);
        return true;
      })
      .map(({ href, label }) => ({
        href,
        label,
        shortLabel: shortLabel(href, label),
      }))
      .sort((left, right) => {
        if (activePortalId !== "admin") return 0;
        return (
          ADMIN_NAVIGATION_ORDER.indexOf(left.href) -
          ADMIN_NAVIGATION_ORDER.indexOf(right.href)
        );
      });
  }, [
    activePortalCapabilities,
    activePortalId,
    activeRolePortal,
    capabilities,
    user?.role,
  ]);
  const mobileNavItems = navItems.slice(0, 4);
  const mobileMoreItems = navItems.slice(3);

  useEffect(() => {
    if (
      portalAccess &&
      selectedPortalId &&
      !portalChoices.some((item) => item.id === selectedPortalId)
    ) {
      storeActivePortal(activePortalId);
    }
  }, [activePortalId, portalAccess, portalChoices, selectedPortalId]);

  useEffect(() => {
    if (
      isLoading ||
      isPortalAccessLoading ||
      areCapabilitiesLoading ||
      !portalAccess ||
      navItems.length === 0
    ) {
      return;
    }
    const canOpenCurrentPath = navItems.some(
      (item) =>
        pathname === item.href ||
        (item.href !== "/admin" && pathname.startsWith(`${item.href}/`)),
    );
    if (!canOpenCurrentPath) router.replace(navItems[0].href);
  }, [
    areCapabilitiesLoading,
    isLoading,
    isPortalAccessLoading,
    navItems,
    pathname,
    portalAccess,
    router,
  ]);

  if (
    isLoading ||
    isPortalAccessLoading ||
    (canManageStaffRoles && areCapabilitiesLoading)
  ) {
    return (
      <>
        <main className="min-h-screen flex items-center justify-center p-6">
          <p className="text-sm text-ink-secondary">Checking portal access...</p>
        </main>
        <HiddenAdminContent>{children}</HiddenAdminContent>
      </>
    );
  }

  if (!user || isPortalAccessError) {
    return (
      <>
        <main className="min-h-screen flex items-center justify-center p-6">
          <div className="max-w-md rounded-3xl bg-surface border border-[var(--border-subtle)] p-8 text-center space-y-4 shadow-sm">
            <h1 className="font-display text-xl font-bold text-ink">
              {isPortalAccessError
                ? "Unable to load portal access"
                : "Sign-in required"}
            </h1>
            <p className="text-sm text-ink-secondary">
              {isPortalAccessError
                ? "Please refresh and try again."
                : "Sign in to continue to the staff portal."}
            </p>
            <Link
              href="/"
              className="inline-block rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-white hover:bg-accent-hover"
            >
              Back to Reviewee App
            </Link>
          </div>
        </main>
        <HiddenAdminContent>{children}</HiddenAdminContent>
      </>
    );
  }

  if (user.role !== "admin" && rolePortals.length === 0) {
    return (
      <>
        <main className="min-h-screen flex items-center justify-center p-6">
          <div className="max-w-md rounded-3xl bg-surface border border-[var(--border-subtle)] p-8 text-center space-y-4 shadow-sm">
            <h1 className="font-display text-xl font-bold text-ink">
              Staff portal access required
            </h1>
            <p className="text-sm text-ink-secondary">
              You must have an active Staff Role to view this area.
            </p>
            <Link
              href="/"
              className="inline-block rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-white hover:bg-accent-hover"
            >
              Back to Reviewee App
            </Link>
          </div>
        </main>
        <HiddenAdminContent>{children}</HiddenAdminContent>
      </>
    );
  }

  if (areCapabilitiesError) {
    return (
      <>
        <main className="min-h-screen flex items-center justify-center p-6">
          <p role="alert" className="text-sm text-ink-secondary">
            Unable to load portal navigation. Please refresh and try again.
          </p>
        </main>
        <HiddenAdminContent>{children}</HiddenAdminContent>
      </>
    );
  }

  const theme = THEMES.light;
  const activePortalName =
    portalChoices.find((portal) => portal.id === activePortalId)?.name ??
    "Staff";

  function signOut() {
    logout.mutate();
    setIsMobileNavExpanded(false);
  }

  function changePortal(portalId: string) {
    storeActivePortal(portalId);
    setIsMobileNavExpanded(false);
    if (portalId === REVIEWEE_PORTAL_ID) {
      router.push("/");
    }
  }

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
      className="min-h-screen flex flex-col md:flex-row gap-4 sm:gap-6 p-3.5 pb-24 md:p-5"
    >
      <div
        ref={railSpacerRef}
        aria-hidden="true"
        style={{ width: 86 }}
        className="hidden md:block shrink-0"
      />
      <aside
        ref={railRef}
        style={{
          width: 86,
          backgroundColor: theme.sidebar,
          borderColor: theme.border,
          boxShadow: theme.shadow,
        }}
        className="hidden md:flex fixed left-5 top-1/2 -translate-y-1/2 shrink-0 h-fit rounded-[26px] border py-4 px-[13px] flex-col items-center gap-4 select-none z-30"
      >
        <button
          type="button"
          onClick={() => setIsCollapsed((collapsed) => !collapsed)}
          aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!isCollapsed}
          style={{
            backgroundColor: theme.toggleBtn,
            borderColor: theme.border,
            color: theme.textSecondary,
            boxShadow: "0 4px 12px rgba(24, 28, 50, 0.14)",
          }}
          className="absolute top-[44px] -right-[13px] z-40 flex h-[26px] w-[26px] cursor-pointer items-center justify-center rounded-full border transition-transform active:scale-90"
        >
          <svg
            ref={chevronRef}
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <polyline points="9 18 15 12 9 6" />
          </svg>
        </button>

        <div className="flex w-full flex-col items-center gap-6">
          <Link
            href={navItems[0]?.href ?? "/admin"}
            title={isCollapsed ? `Lisensyado ${activePortalName}` : undefined}
            className={`flex h-9 w-full items-center overflow-hidden ${
              isCollapsed ? "justify-center" : "justify-start gap-2.5 px-2"
            }`}
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent text-white">
              <AwardIcon size={18} />
            </span>
            <span
              aria-hidden={isCollapsed}
              className="overflow-hidden whitespace-nowrap transition-[max-width,opacity,transform] duration-300 ease-in-out motion-reduce:transition-none"
              style={{
                maxWidth: isCollapsed ? 0 : 180,
                opacity: isCollapsed ? 0 : 1,
                transform: isCollapsed ? "translateX(-4px)" : "translateX(0)",
              }}
            >
              <span className="block text-xs font-bold text-ink">
                Lisensyado {activePortalName}
              </span>
              <span className="block max-w-[190px] truncate text-[10px] text-ink-muted">
                {user.email}
              </span>
            </span>
          </Link>

          <nav
            aria-label={`${activePortalName} navigation`}
            className="flex w-full flex-col items-center gap-2"
          >
            {navItems.map(({ href, label }) => {
                const active =
                  href === "/admin"
                    ? pathname === href
                    : pathname === href || pathname.startsWith(`${href}/`);
              return (
                <Link
                  key={href}
                  href={href}
                  title={isCollapsed ? label : undefined}
                  aria-current={active ? "page" : undefined}
                  style={{
                    backgroundColor: active ? theme.accent : "transparent",
                    color: active ? "#E8FFD7" : theme.textSecondary,
                    boxShadow: active
                      ? "0 10px 22px -6px rgba(62, 95, 68, 0.45)"
                      : "none",
                  }}
                  className={`relative flex h-[44px] items-center whitespace-nowrap rounded-[14px] text-[13px] font-semibold transition-all duration-300 ease-in-out motion-reduce:transition-none ${
                    isCollapsed
                      ? "w-[46px] justify-center"
                      : "w-full gap-3 px-3.5"
                  }`}
                >
                  <span className="shrink-0">
                    <PortalIcon href={href} size={19} />
                  </span>
                  <span
                    aria-hidden={isCollapsed}
                    className="overflow-hidden truncate transition-[max-width,opacity,transform] duration-300 ease-in-out motion-reduce:transition-none"
                    style={{
                      maxWidth: isCollapsed ? 0 : 180,
                      opacity: isCollapsed ? 0 : 1,
                      transform: isCollapsed
                        ? "translateX(-4px)"
                        : "translateX(0)",
                    }}
                  >
                    {label}
                  </span>
                </Link>
              );
            })}
          </nav>
        </div>

        <button
          type="button"
          onClick={signOut}
          disabled={logout.isPending}
          title={isCollapsed ? "Sign out" : undefined}
          className={`flex h-10 cursor-pointer items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-canvas text-xs font-semibold text-ink hover:bg-surface-soft disabled:opacity-60 ${
            isCollapsed ? "w-10" : "w-full"
          }`}
        >
          {isCollapsed ? (
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M10 17l5-5-5-5" />
              <path d="M15 12H3" />
              <path d="M12 3h6a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3h-6" />
            </svg>
          ) : logout.isPending ? (
            "Signing out..."
          ) : (
            "Sign out"
          )}
        </button>
      </aside>

      <main className="flex-1 min-w-0">
        {portalChoices.length > 1 && (
          <header className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-[var(--border-subtle)] bg-surface px-4 py-3.5 shadow-sm sm:px-5">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-soft text-accent">
                <AwardIcon size={20} />
              </span>
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-ink-muted">
                  LisensyadoPH · Workspace
                </p>
                <p className="text-sm font-bold text-ink">
                  {activePortalId === "admin"
                    ? "Active: Admin"
                    : `Active: ${activePortalName}`}
                </p>
                {user.role === "admin" && activePortalId !== "admin" && (
                  <p className="mt-1 text-[11px] text-ink-secondary">
                    Previewing this Staff Role. Admin access remains unchanged.
                  </p>
                )}
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm font-semibold text-ink-secondary">
              <span>Portal</span>
              <select
                aria-label="Choose staff portal"
                value={activePortalId}
                onChange={(event) => changePortal(event.target.value)}
                className="min-h-11 rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm text-ink"
              >
                {portalChoices.map((portal) => (
                  <option key={portal.id} value={portal.id}>
                    {portal.name}
                  </option>
                ))}
              </select>
            </label>
          </header>
        )}
        <div className="min-w-0">{children}</div>
      </main>

      <div className="md:hidden fixed bottom-3 left-3 right-3 z-40">
        {isMobileNavExpanded && (
          <div
            id="admin-mobile-more-menu"
            role="group"
            aria-label="More admin functions"
            style={{
              backgroundColor: theme.sidebar,
              borderColor: theme.border,
              boxShadow: theme.shadow,
            }}
            className="mb-2 grid grid-cols-2 gap-1.5 rounded-[22px] border p-2"
          >
            {mobileMoreItems.map(({ href, label }) => {
              const active =
                href === "/admin"
                  ? pathname === href
                  : pathname === href || pathname.startsWith(`${href}/`);
              return (
                <Link
                  key={href}
                  href={href}
                  onClick={() => setIsMobileNavExpanded(false)}
                  aria-current={active ? "page" : undefined}
                  style={{
                    color: active ? theme.accent : theme.textSecondary,
                    backgroundColor: active ? theme.surfaceSoft : "transparent",
                  }}
                  className="flex min-w-0 items-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold"
                >
                  <span className="shrink-0">
                    <PortalIcon href={href} size={16} />
                  </span>
                  <span className="truncate">{label}</span>
                </Link>
              );
            })}
            <button
              type="button"
              onClick={signOut}
              disabled={logout.isPending}
              className="col-span-2 rounded-xl px-3 py-2.5 text-left text-xs font-semibold text-ink-secondary hover:bg-surface-soft disabled:opacity-60"
            >
              {logout.isPending ? "Signing out..." : "Sign out"}
            </button>
          </div>
        )}
        <nav
          aria-label={`${activePortalName} mobile navigation`}
          style={{
            backgroundColor: theme.sidebar,
            borderColor: theme.border,
            boxShadow: theme.shadow,
          }}
          className="flex items-center rounded-[22px] border px-1.5 py-2"
        >
          {mobileNavItems.map(({ href, shortLabel }) => {
            const active =
              href === "/admin"
                ? pathname === href
                : pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                style={{
                  color: active ? theme.accent : theme.textMuted,
                  backgroundColor: active ? theme.surfaceSoft : "transparent",
                }}
                className="flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-xl px-1 py-1.5 text-[10px] font-semibold sm:text-[11px]"
              >
                <PortalIcon href={href} size={18} />
                <span className="truncate">{shortLabel}</span>
              </Link>
            );
          })}
          <button
            type="button"
            aria-label="More navigation options"
            aria-expanded={isMobileNavExpanded}
            aria-controls="admin-mobile-more-menu"
            onClick={() => setIsMobileNavExpanded((expanded) => !expanded)}
            style={{
              color: isMobileNavExpanded ? theme.accent : theme.textMuted,
              backgroundColor: isMobileNavExpanded
                ? theme.surfaceSoft
                : "transparent",
            }}
            className="flex w-10 shrink-0 flex-col items-center gap-0.5 rounded-xl py-1.5 text-[10px] font-semibold sm:text-[11px]"
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              className={`transition-transform duration-200 motion-reduce:transition-none ${
                isMobileNavExpanded ? "rotate-180" : ""
              }`}
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
            <span>More</span>
          </button>
        </nav>
      </div>
    </div>
  );
}

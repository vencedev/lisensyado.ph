"use client";

import { SeasonXpProvider } from "@/components/profile/SeasonXp";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import gsap from "gsap";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import { usePrimaryProgram } from "@/hooks/usePrimaryProgram";
import {
  storeActivePortal,
  storePreviewProgramId,
} from "@/lib/active-portal";
import { api } from "@/lib/api";
import { MathText } from "@/components/content/MathText";
import { TaskWalkthroughGuide } from "@/components/learning/TaskWalkthroughGuide";
import { PageContentTransition } from "./PageTransition";
import {
  Admin3DIcon,
  Billing3DIcon,
  FlashCards3DIcon,
  Leaderboards3DIcon,
  Lessons3DIcon,
  MockExams3DIcon,
  Overview3DIcon,
  Planner3DIcon,
  Practice3DIcon,
  Progress3DIcon,
  QuestionBank3DIcon,
  Studio3DIcon,
} from "./NavIcons3D";
import { THEMES } from "@/lib/theme";
import { NotificationsMenu } from "./NotificationsMenu";
import { ProfileMenu, type ThemeToggleOrigin } from "./ProfileMenu";

const subscribeToNoChanges = () => () => {};
const getClientMountedSnapshot = () => true;
const getServerMountedSnapshot = () => false;

function getTimeGreeting() {
  const hr = new Date().getHours();
  if (hr < 12) return "Good Morning,";
  if (hr < 18) return "Good Afternoon,";
  return "Good Evening,";
}

function WorkspaceShellInner({
  title,
  headerRight,
  xpProgramId,
  children,
}: {
  title: string;
  headerRight?: ReactNode;
  xpProgramId?: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();

  const [isCollapsed, setIsCollapsed] = useState(true);
  const [isMobileNavExpanded, setIsMobileNavExpanded] = useState(false);
  const [isDark, setIsDark] = useState(false);
  const hasMounted = useSyncExternalStore(
    subscribeToNoChanges,
    getClientMountedSnapshot,
    getServerMountedSnapshot,
  );
  const [clock, setClock] = useState({ time: "--:--:--", date: "" });
  const [greeting, setGreeting] = useState({
    prefix: "",
    suffix: "",
  });

  const railRef = useRef<HTMLElement>(null);
  const railSpacerRef = useRef<HTMLDivElement>(null);
  const chevronRef = useRef<SVGSVGElement>(null);
  const greetingRef = useRef<HTMLDivElement>(null);
  const greetIdxRef = useRef(0);
  const userNameRef = useRef("");

  const theme = THEMES[isDark ? "dark" : "light"];

  const userQuery = useQuery({
    queryKey: ["auth", "me"],
    queryFn: async () => {
      const res = await api.GET("/auth/me");
      if (res.error) {
        if (res.response.status === 401) return null;
        throw new Error("Unable to load your account.");
      }
      return res.data ?? null;
    },
  });
  const user = userQuery.data;

  const { data: portalAccess } = useQuery({
    queryKey: ["auth", "portal-access"],
    enabled: Boolean(user),
    queryFn: async () => {
      const res = await api.GET("/auth/portal-access");
      if (res.error) throw new Error("Unable to load portal access");
      return res.data;
    },
  });

  const loginRequestsQuery = useQuery({
    queryKey: ["auth", "login-requests"],
    enabled: Boolean(user),
    queryFn: async () => {
      const res = await api.GET("/auth/login/requests");
      if (res.error) throw new Error("Unable to load sign-in requests.");
      return res.data ?? [];
    },
    refetchInterval: 5000,
    refetchOnReconnect: true,
    refetchOnWindowFocus: true,
  });
  const pendingLoginRequest = loginRequestsQuery.data?.[0] ?? null;

  const { data: chatUnread } = useQuery({
    queryKey: ["chat", "unread-count"],
    enabled: Boolean(user),
    refetchInterval: 5000,
    queryFn: async () => {
      const res = await api.GET("/chat/unread-count");
      if (res.error) return null;
      return res.data ?? null;
    },
  });
  const unreadChatCount = chatUnread?.unreadChatCount ?? 0;

  const { data: presence } = useQuery({
    queryKey: ["users", "presence"],
    enabled: Boolean(user),
    refetchInterval: 45_000,
    queryFn: async () => {
      const res = await api.GET("/users/me/presence");
      if (res.error) return null;
      return res.data ?? null;
    },
  });

  const updatePresenceMutation = useMutation({
    mutationFn: async (mode?: "online" | "focus" | "break" | "offline") => {
      const res = await api.POST("/users/me/presence", {
        body: mode ? { mode } : {},
      });
      if (res.error) return null;
      return res.data ?? null;
    },
    onSuccess: (data) => {
      if (data) {
        queryClient.setQueryData(["users", "presence"], data);
      }
    },
  });

  useEffect(() => {
    if (!user) return;
    const ping = () => {
      if (document.visibilityState === "visible") {
        void api.POST("/users/me/presence", { body: {} }).then((res) => {
          if (res.data) {
            queryClient.setQueryData(["users", "presence"], res.data);
          }
        });
      }
    };
    ping();
    const id = window.setInterval(ping, 45_000);
    return () => window.clearInterval(id);
  }, [user, queryClient]);

  const resolveLoginRequest = useMutation({
    mutationFn: async ({
      challengeId,
      decision,
    }: {
      challengeId: string;
      decision: "approve" | "deny";
    }) => {
      const body = { challengeId };
      const res =
        decision === "approve"
          ? await api.POST("/auth/login/approve", { body })
          : await api.POST("/auth/login/deny", { body });
      if (res.error) {
        throw new Error(
          decision === "approve"
            ? "Unable to approve this sign-in request."
            : "Unable to deny this sign-in request.",
        );
      }
      return decision;
    },
    onSuccess: (decision) => {
      if (decision === "approve") {
        router.replace("/login?reason=session-approved");
        return;
      }
      void queryClient.invalidateQueries({
        queryKey: ["auth", "login-requests"],
      });
    },
  });

  useEffect(() => {
    const handleSessionEnded = () => {
      window.sessionStorage.removeItem("lisensyado-session-ended");
      queryClient.setQueryData(["auth", "me"], null);
      router.replace("/login?reason=session-ended");
    };
    window.addEventListener("lisensyado:session-ended", handleSessionEnded);
    if (window.sessionStorage.getItem("lisensyado-session-ended") === "1") {
      handleSessionEnded();
    }
    return () =>
      window.removeEventListener("lisensyado:session-ended", handleSessionEnded);
  }, [queryClient, router]);

  const {
    primaryProgram,
    availablePrograms,
    isPreviewMode,
  } = usePrimaryProgram();
  const isStaffOrAdmin =
    user?.role === "admin" || (portalAccess?.staffRoles.length ?? 0) > 0;
  const returnPortalId =
    user?.role === "admin"
      ? "admin"
      : (portalAccess?.staffRoles[0]?.id ?? "admin");
  const returnPortalLabel =
    user?.role === "admin"
      ? "Admin"
      : (portalAccess?.staffRoles[0]?.name ?? "Staff");

  useEffect(() => {
    const saved = window.localStorage.getItem("lisensyado_theme");
    if (saved === "dark") {
      queueMicrotask(() => {
        setIsDark(true);
        document.documentElement.classList.add("dark");
      });
    }
  }, []);

  useEffect(() => {
    if (user === undefined) return;
    const cleanName = user?.nickname?.trim() || user?.fullName?.trim() || "";
    userNameRef.current = cleanName;
    queueMicrotask(() =>
      setGreeting({
        prefix: cleanName ? getTimeGreeting() : "",
        suffix: cleanName ? `${cleanName} !` : "",
      }),
    );
  }, [user]);

  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      setClock({
        time: now.toLocaleTimeString("en-US", {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: true,
        }),
        date: now.toLocaleDateString("en-US", {
          weekday: "short",
          month: "short",
          day: "numeric",
        }),
      });
    };
    updateClock();
    const t = setInterval(updateClock, 1000);
    return () => clearInterval(t);
  }, []);

  const cycleGreeting = useCallback(() => {
    const name = userNameRef.current;
    if (!name) return;
    const phrases = [
      { prefix: getTimeGreeting(), suffix: `${name} !` },
      { prefix: "Ready to review,", suffix: `${name}?` },
      { prefix: "Let's keep going,", suffix: `${name}!` },
      { prefix: "You can do it,", suffix: `${name}!` },
    ];
    greetIdxRef.current = (greetIdxRef.current + 1) % phrases.length;
    const chosen = phrases[greetIdxRef.current];
    const el = greetingRef.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setGreeting(chosen);
      return;
    }
    gsap.killTweensOf(el);
    gsap.to(el, {
      y: -12,
      opacity: 0,
      duration: 0.22,
      ease: "power2.in",
      onComplete: () => {
        setGreeting(chosen);
        if (greetingRef.current) {
          gsap.fromTo(
            greetingRef.current,
            { y: 12, opacity: 0 },
            { y: 0, opacity: 1, duration: 0.3, ease: "power3.out" },
          );
        }
      },
    });
  }, []);

  useEffect(() => {
    const t = setInterval(cycleGreeting, 4500);
    return () => clearInterval(t);
  }, [cycleGreeting]);

  useEffect(() => {
    const el = railRef.current;
    const spacer = railSpacerRef.current;
    if (!el || !spacer) return;
    const width = isCollapsed ? 86 : 272;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.style.width = `${width}px`;
      spacer.style.width = `${width}px`;
      return;
    }
    const tl = gsap.timeline({
      defaults: { duration: 0.36, ease: "power2.inOut", overwrite: "auto" },
    });
    tl.to([el, spacer], { width }, 0);
    if (chevronRef.current) {
      tl.to(chevronRef.current, { rotation: isCollapsed ? 0 : 180 }, 0);
    }
  }, [isCollapsed]);

  function toggleDark(origin?: ThemeToggleOrigin) {
    const next = !isDark;
    const applyTheme = () => {
      setIsDark(next);
      document.documentElement.classList.toggle("dark", next);
      window.localStorage.setItem("lisensyado_theme", next ? "dark" : "light");
    };

    const docWithTransition = document as Document & {
      startViewTransition?: (callback: () => void) => {
        ready: Promise<void>;
      };
    };

    if (
      !docWithTransition.startViewTransition ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      applyTheme();
      return;
    }

    const x = origin?.x ?? window.innerWidth - 36;
    const y = origin?.y ?? 36;
    const endRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y),
    );

    const transition = docWithTransition.startViewTransition(() => {
      flushSync(applyTheme);
    });

    void transition.ready.then(() => {
      document.documentElement.animate(
        {
          clipPath: [
            `circle(0px at ${x}px ${y}px)`,
            `circle(${endRadius}px at ${x}px ${y}px)`,
          ],
        },
        {
          duration: 620,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          pseudoElement: "::view-transition-new(root)",
        },
      );
    });
  }

  function onNavEnter(e: MouseEvent<HTMLElement>, isSelected: boolean) {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const item = e.currentTarget;
    const popout = item.querySelector(".popout-pill");
    gsap.killTweensOf([item, popout]);
    if (isCollapsed) {
      gsap.to(item, {
        scale: 1.12,
        x: 5,
        backgroundColor: isSelected ? theme.accent : theme.surfaceSoft,
        color: isSelected ? "#E8FFD7" : theme.textPrimary,
        duration: 0.22,
        ease: "back.out(2)",
      });
      if (popout) {
        gsap.to(popout, {
          opacity: 1,
          x: 0,
          scale: 1,
          duration: 0.2,
          ease: "back.out(1.7)",
        });
      }
    } else {
      gsap.to(item, {
        x: 3,
        duration: 0.18,
        ease: "power2.out",
      });
    }
  }

  function onNavLeave(e: MouseEvent<HTMLElement>) {
    const item = e.currentTarget;
    const popout = item.querySelector(".popout-pill");
    gsap.killTweensOf([item, popout]);
    gsap.to(item, {
      scale: 1,
      x: 0,
      duration: 0.18,
      ease: "power2.out",
      clearProps: "backgroundColor,color,transform",
    });
    if (popout) {
      gsap.to(popout, {
        opacity: 0,
        x: -8,
        scale: 0.92,
        duration: 0.14,
        ease: "power2.in",
      });
    }
  }

  const logout = useMutation({
    mutationFn: async () => {
      const res = await api.POST("/auth/logout");
      if (res.error) throw new Error("Unable to sign out. Please try again.");
    },
    onSuccess: () => {
      queryClient.setQueryData(["auth", "me"], null);
      router.replace("/login");
    },
  });

  const navItems = [
    { href: "/", label: "Overview", shortLabel: "Home", Icon: Overview3DIcon, active: pathname === "/" },
    {
      href: "/modules",
      label: "Subjects & Lessons",
      shortLabel: "Lessons",
      Icon: Lessons3DIcon,
      active: pathname.startsWith("/modules") || pathname.startsWith("/learn"),
    },
    {
      href: "/flash-cards",
      label: "Flash Cards",
      shortLabel: "Cards",
      Icon: FlashCards3DIcon,
      active: pathname.startsWith("/flash-cards"),
    },
    {
      href: "/practice",
      label: "Practice Center",
      shortLabel: "Practice",
      Icon: Practice3DIcon,
      active: pathname.startsWith("/practice"),
    },
    {
      href: "/question-bank",
      label: "Question Bank",
      shortLabel: "Bank",
      Icon: QuestionBank3DIcon,
      active: pathname.startsWith("/question-bank"),
    },
    {
      href: "/mock-exams",
      label: "Mock Exams",
      shortLabel: "Exams",
      Icon: MockExams3DIcon,
      active: pathname.startsWith("/mock-exams") || pathname.startsWith("/exams"),
    },
    {
      href: "/progress",
      label: "Progress",
      shortLabel: "Progress",
      Icon: Progress3DIcon,
      active: pathname.startsWith("/progress"),
    },
    {
      href: "/planner",
      label: "Study Planner",
      shortLabel: "Planner",
      Icon: Planner3DIcon,
      active: pathname.startsWith("/planner"),
    },
    {
      href: "/leaderboards",
      label: "Leaderboards",
      shortLabel: "Ranks",
      Icon: Leaderboards3DIcon,
      active: pathname.startsWith("/leaderboards"),
    },
    {
      href: "/billing",
      label: "Billing",
      shortLabel: "Billing",
      Icon: Billing3DIcon,
      active: pathname.startsWith("/billing"),
    },
    ...(hasMounted &&
    (user?.role === "admin" ||
      portalAccess?.capabilities.includes("content.manage"))
      ? [
          {
            href: "/instructor",
            label: "Instructor Studio",
            shortLabel: "Studio",
            Icon: Studio3DIcon,
            active: pathname.startsWith("/instructor"),
          },
        ]
      : []),
    ...(hasMounted && user?.role === "admin"
      ? [
          {
            href: "/admin/payments",
            label: "Admin",
            shortLabel: "Admin",
            Icon: Admin3DIcon,
            active: pathname.startsWith("/admin"),
          },
        ]
      : []),
  ];

  const mobileNavItems = [
    navItems[0],
    navItems[1],
    navItems[2],
    navItems[3],
    navItems[5],
  ];
  const mobileMoreItems = navItems.filter(
    (item) =>
      !mobileNavItems.some((mobileItem) => mobileItem.href === item.href),
  );

  return (
    <div
      data-theme={isDark ? "dark" : "light"}
      className="min-h-screen w-full overflow-x-clip transition-colors duration-300 motion-reduce:transition-none"
      style={{
        fontFamily:
          "'Plus Jakarta Sans', 'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
        backgroundColor: theme.canvas,
        backgroundImage: "radial-gradient(var(--canvas-grid-dot) 1px, transparent 1px)",
        backgroundSize: "20px 20px",
        color: theme.textPrimary,
      }}
    >
      <SeasonXpProvider
        userId={user?.role === "reviewee" && !isPreviewMode ? user.id : undefined}
        programId={xpProgramId ?? primaryProgram?.programId}
      >
      {pendingLoginRequest && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="login-approval-title"
          aria-describedby="login-approval-description"
        >
          <div
            className="w-full max-w-md rounded-3xl border p-6 shadow-2xl"
            style={{
              backgroundColor: theme.sidebar,
              borderColor: theme.border,
              color: theme.textPrimary,
            }}
          >
            <h2
              id="login-approval-title"
              className="text-lg font-extrabold"
            >
              New sign-in request
            </h2>
            <p
              id="login-approval-description"
              className="mt-2 text-sm"
              style={{ color: theme.textSecondary }}
            >
              Another device is requesting access to your account. Approving
              signs this device out and activates the new sign-in. Denying
              keeps this device signed in.
            </p>
            <p className="mt-3 text-xs" style={{ color: theme.textMuted }}>
              Requested{" "}
              {new Date(pendingLoginRequest.createdAt).toLocaleString()}
            </p>
            {resolveLoginRequest.error && (
              <p role="alert" className="mt-3 text-sm text-red-600">
                {resolveLoginRequest.error.message}
              </p>
            )}
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={resolveLoginRequest.isPending}
                onClick={() =>
                  resolveLoginRequest.mutate({
                    challengeId: pendingLoginRequest.challengeId,
                    decision: "deny",
                  })
                }
                className="rounded-xl border px-4 py-2.5 text-sm font-bold disabled:opacity-60"
                style={{ borderColor: theme.border, color: theme.textPrimary }}
              >
                Deny
              </button>
              <button
                type="button"
                disabled={resolveLoginRequest.isPending}
                onClick={() =>
                  resolveLoginRequest.mutate({
                    challengeId: pendingLoginRequest.challengeId,
                    decision: "approve",
                  })
                }
                className="rounded-xl px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60"
                style={{ backgroundColor: theme.accent }}
              >
                {resolveLoginRequest.isPending
                  ? "Processing..."
                  : "Approve and sign out"}
              </button>
            </div>
          </div>
        </div>
      )}
      <div className="flex w-full min-h-screen items-stretch p-3.5 pb-24 md:p-5 md:pb-5 gap-4 sm:gap-6">
        {/* Desktop Sidebar */}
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
          className="hidden md:flex fixed left-5 top-1/2 -translate-y-1/2 shrink-0 h-fit rounded-[26px] border py-4 px-[13px] flex-col items-center select-none z-30"
        >
          <button
            type="button"
            onClick={() => setIsCollapsed((v) => !v)}
            aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!isCollapsed}
            style={{
              backgroundColor: theme.toggleBtn,
              borderColor: theme.border,
              color: theme.textSecondary,
              boxShadow: "0 4px 12px rgba(24, 28, 50, 0.14)",
            }}
            className="absolute top-[44px] -right-[13px] w-[26px] h-[26px] rounded-full border flex items-center justify-center cursor-pointer z-40 transition-transform active:scale-90"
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

          <div className="w-full flex flex-col items-center space-y-6">
            <Link
              href="/"
              className="flex items-center justify-start px-3 h-9 w-full gap-2.5 overflow-hidden"
            >
              <svg width="32" height="32" viewBox="0 0 36 36" fill="none" className="shrink-0">
                <defs>
                  <linearGradient id="logoGradPh" x1="4" y1="4" x2="32" y2="32" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#3E5F44" />
                    <stop offset="50%" stopColor="#5E936C" />
                    <stop offset="100%" stopColor="#93DA97" />
                  </linearGradient>
                </defs>
                <path d="M18 4L6 9.5V17.5C6 25.1 11.1 31.8 18 33.5C24.9 31.8 30 25.1 30 17.5V9.5L18 4Z" fill="url(#logoGradPh)" />
                <path d="M13 18.2L16.4 21.5L23.5 14.2" stroke="#E8FFD7" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span
                aria-hidden={isCollapsed}
                className="overflow-hidden whitespace-nowrap text-[17px] font-bold tracking-tight transition-[max-width,opacity,transform] duration-300 ease-in-out motion-reduce:transition-none"
                style={{
                  maxWidth: isCollapsed ? 0 : 180,
                  opacity: isCollapsed ? 0 : 1,
                  transform: isCollapsed ? "translateX(-4px)" : "translateX(0)",
                  color: theme.textPrimary,
                }}
              >
                Lisensyado<span style={{ color: theme.accentSoft }}>PH</span>
              </span>
            </Link>

            <nav aria-label="Primary" className="w-full flex flex-col items-center gap-2">
              {navItems.map(({ href, label, Icon, active }) => (
                <Link
                  key={label}
                  href={href}
                  onMouseEnter={(e) => onNavEnter(e, active)}
                  onMouseLeave={onNavLeave}
                  style={{
                    backgroundColor: active ? theme.accent : "transparent",
                    color: active ? "#E8FFD7" : theme.textSecondary,
                    boxShadow: active
                      ? "0 10px 22px -6px rgba(62, 95, 68, 0.45)"
                      : "none",
                  }}
                  className={`relative flex items-center rounded-[14px] h-[44px] text-[13.5px] font-semibold transition-all duration-300 ease-in-out motion-reduce:transition-none whitespace-nowrap ${
                    isCollapsed ? "w-[46px] justify-center" : "w-full px-3.5 gap-3"
                  }`}
                >
                  <Icon size={24} className="shrink-0 drop-shadow-sm" />
                  <span
                    aria-hidden={isCollapsed}
                    className="truncate overflow-hidden transition-[max-width,opacity,transform] duration-300 ease-in-out motion-reduce:transition-none"
                    style={{
                      maxWidth: isCollapsed ? 0 : 180,
                      opacity: isCollapsed ? 0 : 1,
                      transform: isCollapsed ? "translateX(-4px)" : "translateX(0)",
                    }}
                  >
                    {label}
                  </span>
                  {isCollapsed && (
                    <span
                      className="popout-pill pointer-events-none opacity-0 absolute left-[58px] px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shadow-lg z-50"
                      style={{
                        backgroundColor: theme.popoutBg,
                        color: theme.popoutText,
                      }}
                    >
                      {label}
                    </span>
                  )}
                </Link>
              ))}
            </nav>
          </div>

        </aside>

        <main className="flex-1 min-w-0 flex flex-col gap-5">
          {hasMounted && isStaffOrAdmin && (
            <div
              style={{
                backgroundColor: theme.sidebar,
                borderColor: theme.border,
              }}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-2.5 text-xs"
            >
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-bold text-accent">
                  Previewing Reviewee portal
                </span>
                {isPreviewMode && availablePrograms.length > 0 && (
                  <label className="flex items-center gap-2 text-ink-secondary">
                    <span>Program</span>
                    <select
                      aria-label="Preview program"
                      value={primaryProgram?.programId ?? ""}
                      onChange={(e) => storePreviewProgramId(e.target.value)}
                      className="rounded-lg border border-[var(--border-subtle)] bg-canvas px-2.5 py-1 text-xs text-ink"
                    >
                      {availablePrograms.map((program) => (
                        <option key={program.id} value={program.id}>
                          {program.code} · {program.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  storeActivePortal(returnPortalId);
                  router.push("/admin");
                }}
                className="rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-1.5 text-xs font-semibold text-ink transition hover:border-accent cursor-pointer"
              >
                Return to {returnPortalLabel} portal →
              </button>
            </div>
          )}

          {/* TopHeader Pill */}
          <header
            style={{
              backgroundColor: `color-mix(in srgb, ${theme.headerPillBg} 88%, transparent)`,
              borderColor: theme.headerPillBorder,
              boxShadow: theme.shadow,
            }}
            className="sticky top-3.5 md:top-5 z-20 rounded-2xl sm:rounded-full border px-4 sm:px-6 py-3 flex flex-nowrap items-center justify-between gap-2 sm:gap-3 backdrop-blur-sm"
          >
            <div className="min-w-0 flex-1">
              <div ref={greetingRef} className="text-sm sm:text-lg font-extrabold tracking-tight truncate">
                {userQuery.isError ? (
                  <span role="alert">Unable to load your profile.</span>
                ) : greeting.suffix ? (
                  <>
                    {greeting.prefix}{" "}
                    <span style={{ color: theme.accentSoft }}>
                      {greeting.suffix}
                    </span>
                  </>
                ) : null}
              </div>
              <div className="truncate text-[11px] font-semibold" style={{ color: theme.textMuted }}>
                <MathText text={title} />
                {hasMounted && primaryProgram
                  ? ` • ${primaryProgram.code}`
                  : ""}
              </div>
            </div>

            <div className="relative ml-auto flex shrink-0 items-center gap-2 sm:gap-3">
              <div
                className="hidden lg:flex flex-col items-end px-3.5 py-1 rounded-2xl text-[11px]"
                style={{
                  backgroundColor: theme.surfaceSoft,
                  border: `1px solid ${theme.border}`,
                }}
              >
                <span className="font-bold tabular-nums">{clock.time}</span>
                <span style={{ color: theme.textMuted }}>{clock.date}</span>
              </div>

              {headerRight}
              {hasMounted && user && (
                <Link
                  href={pathname.startsWith("/chat") ? "/" : "/chat"}
                  aria-label={
                    pathname.startsWith("/chat")
                      ? "Close Chat Room"
                      : unreadChatCount > 0
                      ? `Open Chat Room (${unreadChatCount} unread)`
                      : "Open Chat Room"
                  }
                  title={
                    pathname.startsWith("/chat")
                      ? "Close Chat Room"
                      : "Chat Room"
                  }
                  className="relative flex h-10 w-10 items-center justify-center rounded-2xl border transition-transform active:scale-95"
                  style={{
                    backgroundColor: pathname.startsWith("/chat")
                      ? theme.accent
                      : theme.surfaceSoft,
                    borderColor: theme.border,
                    color: pathname.startsWith("/chat")
                      ? "#E8FFD7"
                      : theme.textPrimary,
                  }}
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
                  >
                    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                  </svg>
                  {unreadChatCount > 0 && (
                    <span className="absolute -top-1 -right-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-extrabold text-white shadow">
                      {unreadChatCount > 9 ? "9+" : unreadChatCount}
                    </span>
                  )}
                </Link>
              )}
              {hasMounted && user && <NotificationsMenu theme={theme} />}
              {hasMounted && user && (
                <ProfileMenu
                  user={user}
                  presenceStatus={presence?.effectiveStatus ?? "online"}
                  onChangePresenceMode={(mode) =>
                    updatePresenceMutation.mutate(mode)
                  }
                  isDark={isDark}
                  isSigningOut={logout.isPending}
                  signOutError={
                    logout.error instanceof Error ? logout.error.message : null
                  }
                  onToggleTheme={toggleDark}
                  onSignOut={() => logout.mutate()}
                />
              )}
            </div>
          </header>

          <PageContentTransition>
            <TaskWalkthroughGuide />
            {children}
          </PageContentTransition>
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <div className="md:hidden fixed bottom-3 left-3 right-3 z-40">
        {isMobileNavExpanded && (
          <div
            id="mobile-more-menu"
            role="group"
            aria-label="More app functions"
            style={{
              backgroundColor: theme.sidebar,
              borderColor: theme.border,
              boxShadow: theme.shadow,
            }}
            className="mb-2 grid grid-cols-2 gap-1.5 rounded-[22px] border p-2"
          >
            {mobileMoreItems.map(({ href, label, Icon, active }) => (
              <Link
                key={label}
                href={href}
                onClick={() => setIsMobileNavExpanded(false)}
                style={{
                  color: active ? theme.accent : theme.textSecondary,
                  backgroundColor: active ? theme.surfaceSoft : "transparent",
                }}
                className="flex min-w-0 items-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold"
              >
                <Icon size={16} className="shrink-0" />
                <span className="truncate">{label}</span>
              </Link>
            ))}
          </div>
        )}
        <nav
          aria-label="Mobile navigation"
          style={{
            backgroundColor: `color-mix(in srgb, ${theme.sidebar} 88%, transparent)`,
            borderColor: theme.border,
            boxShadow: theme.shadow,
          }}
          className="rounded-[22px] border px-1.5 py-2 flex items-center backdrop-blur-sm"
        >
          {mobileNavItems.map(({ href, label, shortLabel, Icon, active }) => (
            <Link
              key={label}
              href={href}
              onClick={() => setIsMobileNavExpanded(false)}
              style={{
                color: active ? theme.accent : theme.textMuted,
                backgroundColor: active ? theme.surfaceSoft : "transparent",
              }}
              className="flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-xl px-1 py-1.5 text-[10px] font-semibold sm:text-[11px]"
            >
              <Icon size={18} />
              <span className="truncate">{shortLabel}</span>
            </Link>
          ))}
          <button
            type="button"
            aria-label="More navigation options"
            aria-expanded={isMobileNavExpanded}
            aria-controls="mobile-more-menu"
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
      </SeasonXpProvider>
    </div>
  );
}

export function WorkspaceShell(props: {
  title: string;
  headerRight?: ReactNode;
  xpProgramId?: string;
  children: ReactNode;
}) {
  return (
    <Suspense fallback={null}>
      <WorkspaceShellInner {...props} />
    </Suspense>
  );
}

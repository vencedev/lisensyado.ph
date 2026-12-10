"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import gsap from "gsap";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  AlarmCheckIcon,
  ApiBookIcon,
  AwardIcon,
  BadgeCheckIcon,
  BankCard2Icon,
  BookOpenIcon,
  FileTextIcon,
  LayersIcon,
} from "pulsoicon-react";
import {
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";
import { api } from "@/lib/api";
import { THEMES } from "@/lib/theme";

function getTimeGreeting() {
  const hr = new Date().getHours();
  if (hr < 12) return "Good Morning,";
  if (hr < 18) return "Good Afternoon,";
  return "Good Evening,";
}

function WorkspaceShellInner({
  title,
  headerRight,
  children,
}: {
  title: string;
  headerRight?: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();

  const [isCollapsed, setIsCollapsed] = useState(true);
  const [isDark, setIsDark] = useState(false);
  const [clock, setClock] = useState({ time: "--:--:--", date: "" });
  const [greeting, setGreeting] = useState({
    prefix: "Welcome back,",
    suffix: "Reviewee !",
  });

  const railRef = useRef<HTMLElement>(null);
  const chevronRef = useRef<SVGSVGElement>(null);
  const knobRef = useRef<HTMLSpanElement>(null);
  const greetingRef = useRef<HTMLDivElement>(null);
  const greetIdxRef = useRef(0);
  const userNameRef = useRef("Reviewee");

  const theme = THEMES[isDark ? "dark" : "light"];

  const { data: user } = useQuery({
    queryKey: ["auth", "me"],
    queryFn: async () => {
      const res = await api.GET("/auth/me");
      if (res.error) return null;
      return res.data ?? null;
    },
  });

  const { data: registrations = [] } = useQuery({
    queryKey: ["programs", "registrations"],
    enabled: Boolean(user && user.role !== "admin"),
    queryFn: async () => {
      const res = await api.GET("/programs/registrations");
      return res.data ?? [];
    },
  });

  const primaryProgram = registrations[0];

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
    const cleanName = user?.fullName?.trim() || "Reviewee";
    userNameRef.current = cleanName;
    queueMicrotask(() =>
      setGreeting({ prefix: getTimeGreeting(), suffix: `${cleanName} !` }),
    );
  }, [user?.fullName]);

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
    if (!knobRef.current) return;
    gsap.to(knobRef.current, {
      x: isDark ? 20 : 0,
      backgroundColor: isDark ? "#93DA97" : "#3E5F44",
      duration: 0.34,
      ease: "back.out(1.7)",
    });
  }, [isDark]);

  useEffect(() => {
    const el = railRef.current;
    if (!el) return;
    const width = isCollapsed ? 86 : 272;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.style.width = `${width}px`;
      return;
    }
    const tl = gsap.timeline({
      defaults: { duration: 0.36, ease: "power2.inOut", overwrite: "auto" },
    });
    tl.to(el, { width }, 0);
    if (chevronRef.current) {
      tl.to(chevronRef.current, { rotation: isCollapsed ? 0 : 180 }, 0);
    }
  }, [isCollapsed]);

  function toggleDark() {
    const next = !isDark;
    setIsDark(next);
    document.documentElement.classList.toggle("dark", next);
    window.localStorage.setItem("lisensyado_theme", next ? "dark" : "light");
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
      await api.POST("/auth/logout");
    },
    onSuccess: () => {
      queryClient.setQueryData(["auth", "me"], null);
      router.replace("/login");
    },
  });

  const navItems = [
    { href: "/", label: "Overview", shortLabel: "Home", Icon: ApiBookIcon, active: pathname === "/" },
    {
      href: "/modules",
      label: "Subjects & Lessons",
      shortLabel: "Lessons",
      Icon: BookOpenIcon,
      active: pathname.startsWith("/modules") || pathname.startsWith("/learn"),
    },
    {
      href: "/flash-cards",
      label: "Flash Cards",
      shortLabel: "Cards",
      Icon: LayersIcon,
      active: pathname.startsWith("/flash-cards"),
    },
    {
      href: "/practice",
      label: "Practice Center",
      shortLabel: "Practice",
      Icon: BadgeCheckIcon,
      active: pathname.startsWith("/practice"),
    },
    {
      href: "/question-bank",
      label: "Question Bank",
      shortLabel: "Bank",
      Icon: FileTextIcon,
      active: pathname.startsWith("/question-bank"),
    },
    {
      href: "/mock-exams",
      label: "Mock Exams",
      shortLabel: "Exams",
      Icon: AlarmCheckIcon,
      active: pathname.startsWith("/mock-exams") || pathname.startsWith("/exams"),
    },
    {
      href: "/progress",
      label: "Progress",
      shortLabel: "Progress",
      Icon: AwardIcon,
      active: pathname.startsWith("/progress"),
    },
    {
      href: "/billing",
      label: "Billing & Chat",
      shortLabel: "Billing",
      Icon: BankCard2Icon,
      active: pathname.startsWith("/billing"),
    },
    ...(user?.role === "instructor" || user?.role === "admin"
      ? [
          {
            href: "/instructor",
            label: "Instructor Studio",
            shortLabel: "Studio",
            Icon: FileTextIcon,
            active: pathname.startsWith("/instructor"),
          },
        ]
      : []),
    ...(user?.role === "admin"
      ? [
          {
            href: "/admin/payments",
            label: "Admin",
            shortLabel: "Admin",
            Icon: AwardIcon,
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

  return (
    <div
      data-theme={isDark ? "dark" : "light"}
      className="min-h-screen w-full overflow-x-hidden transition-colors duration-300 motion-reduce:transition-none"
      style={{
        fontFamily:
          "'Plus Jakarta Sans', 'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
        backgroundColor: theme.canvas,
        backgroundImage: "radial-gradient(var(--canvas-grid-dot) 1px, transparent 1px)",
        backgroundSize: "20px 20px",
        color: theme.textPrimary,
      }}
    >
      <div className="flex w-full min-h-screen items-stretch p-3.5 pb-24 md:p-5 md:pb-5 gap-4 sm:gap-6">
        {/* Desktop Sidebar */}
        <aside
          ref={railRef}
          style={{
            width: 86,
            backgroundColor: theme.sidebar,
            borderColor: theme.border,
            boxShadow: theme.shadow,
          }}
          className="hidden md:flex relative shrink-0 min-h-[calc(100vh-40px)] rounded-[26px] border pt-[26px] px-[13px] pb-[22px] flex-col justify-between items-center select-none z-30"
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
                  <Icon size={19} className="shrink-0" />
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

          <button
            type="button"
            onClick={toggleDark}
            aria-label="Toggle dark mode"
            style={{
              backgroundColor: isCollapsed ? "transparent" : theme.surfaceSoft,
            }}
            className={`rounded-2xl flex items-center cursor-pointer transition-all whitespace-nowrap overflow-hidden ${
              isCollapsed ? "w-11 h-6 justify-center" : "w-full h-11 px-3.5 justify-between"
            }`}
          >
            {!isCollapsed && (
              <span className="text-xs font-semibold" style={{ color: theme.textPrimary }}>
                {isDark ? "Dark mode" : "Light mode"}
              </span>
            )}
            <span
              className="relative w-11 h-6 rounded-full p-0.5 flex items-center shrink-0"
              style={{
                backgroundColor: theme.canvas,
                border: `1px solid ${theme.border}`,
              }}
            >
              <span
                ref={knobRef}
                className="w-4 h-4 rounded-full block"
                style={{ backgroundColor: theme.accent }}
              />
            </span>
          </button>
        </aside>

        <main className="flex-1 min-w-0 flex flex-col gap-5">
          {/* TopHeader Pill */}
          <header
            style={{
              backgroundColor: theme.headerPillBg,
              borderColor: theme.headerPillBorder,
              boxShadow: theme.shadow,
            }}
            className="rounded-2xl sm:rounded-full border px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="min-w-0">
              <div ref={greetingRef} className="text-base sm:text-lg font-extrabold tracking-tight truncate">
                {greeting.prefix}{" "}
                <span style={{ color: theme.accentSoft }}>{greeting.suffix}</span>
              </div>
              <div className="text-[11px] font-semibold" style={{ color: theme.textMuted }}>
                {title}
                {primaryProgram ? ` • ${primaryProgram.code}` : ""}
              </div>
            </div>

            <div className="flex items-center gap-2.5 sm:gap-3">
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

              <button
                type="button"
                onClick={toggleDark}
                aria-label="Toggle theme"
                style={{
                  backgroundColor: theme.canvas,
                  borderColor: theme.border,
                  color: theme.textSecondary,
                }}
                className="md:hidden rounded-xl border px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
              >
                {isDark ? "☀" : "☾"}
              </button>

              {headerRight ??
                (user && (
                  <button
                    type="button"
                    onClick={() => logout.mutate()}
                    disabled={logout.isPending}
                    className="rounded-xl bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover cursor-pointer"
                  >
                    {logout.isPending ? "Signing out..." : "Sign out"}
                  </button>
                ))}
            </div>
          </header>

          <div className="flex-1">{children}</div>
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        style={{
          backgroundColor: theme.sidebar,
          borderColor: theme.border,
          boxShadow: theme.shadow,
        }}
        className="md:hidden fixed bottom-3 left-3 right-3 z-40 rounded-[22px] border px-2 py-2 flex items-center justify-around"
      >
        {mobileNavItems.map(({ href, label, shortLabel, Icon, active }) => (
          <Link
            key={label}
            href={href}
            style={{
              color: active ? theme.accent : theme.textMuted,
              backgroundColor: active ? theme.surfaceSoft : "transparent",
            }}
            className="flex flex-col items-center gap-0.5 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold"
          >
            <Icon size={18} />
            <span>{shortLabel}</span>
          </Link>
        ))}
      </nav>
    </div>
  );
}

export function WorkspaceShell(props: {
  title: string;
  headerRight?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Suspense fallback={null}>
      <WorkspaceShellInner {...props} />
    </Suspense>
  );
}

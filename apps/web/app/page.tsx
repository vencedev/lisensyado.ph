"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import gsap from "gsap";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { CalendarLeaf } from "@/components/dashboard/CalendarLeaf";
import { DailyStreakCard } from "@/components/dashboard/DailyStreakCard";
import { QuestionOfTheDayCard } from "@/components/dashboard/QuestionOfTheDayCard";
import { StudyBentoGrid } from "@/components/dashboard/StudyBentoGrid";
import { WorkspaceShell } from "@/components/shell/WorkspaceShell";
import { api } from "@/lib/api";
import { THEMES } from "@/lib/theme";

const DEFAULT_EXAM_DATE = "2027-04-20";

export default function Home() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const containerRef = useRef<HTMLDivElement>(null);
  const theme = THEMES.light;

  const [qotdResult, setQotdResult] = useState<{
    correct: boolean;
    correctAnswer: string;
    explanation: string;
  } | null>(null);
  const [countdown, setCountdown] = useState({
    days: "00",
    hours: "00",
    minutes: "00",
    seconds: "00",
  });

  const { data: user, isLoading } = useQuery({
    queryKey: ["auth", "me"],
    queryFn: async () => {
      const res = await api.GET("/auth/me");
      if (res.error) return null;
      return res.data ?? null;
    },
  });

  const { data: registrations = [], isLoading: regsLoading } = useQuery({
    queryKey: ["programs", "registrations"],
    enabled: Boolean(user && user.role !== "admin"),
    queryFn: async () => {
      const res = await api.GET("/programs/registrations");
      return res.data ?? [];
    },
  });

  const primaryProgram = registrations[0];
  const examDate = user?.targetExamDate ?? DEFAULT_EXAM_DATE;

  useEffect(() => {
    const tick = () => {
      const target = new Date(`${examDate}T08:00:00`).getTime();
      const diff = Math.max(0, target - Date.now());
      setCountdown({
        days: String(Math.floor(diff / (1000 * 60 * 60 * 24))).padStart(2, "0"),
        hours: String(Math.floor((diff / (1000 * 60 * 60)) % 24)).padStart(2, "0"),
        minutes: String(Math.floor((diff / (1000 * 60)) % 60)).padStart(2, "0"),
        seconds: String(Math.floor((diff / 1000) % 60)).padStart(2, "0"),
      });
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [examDate]);

  const { data: streak } = useQuery({
    queryKey: ["learning", "streak"],
    enabled: Boolean(user && user.role !== "admin"),
    queryFn: async () => {
      const res = await api.GET("/learning/streak");
      return res.data ?? { streakCount: 0, checkedInToday: false };
    },
  });

  const { data: subscriptions = [] } = useQuery({
    queryKey: ["payments", "subscriptions"],
    enabled: Boolean(user && user.role !== "admin"),
    queryFn: async () => {
      const res = await api.GET("/payments/subscriptions");
      return res.data ?? [];
    },
  });

  const { data: overview } = useQuery({
    queryKey: ["learning", "overview", primaryProgram?.programId],
    enabled: Boolean(primaryProgram?.programId),
    queryFn: async () => {
      const res = await api.GET("/learning/programs/{programId}/overview", {
        params: { path: { programId: primaryProgram!.programId } },
      });
      if (res.error || !res.data) throw new Error("Failed to load overview");
      return res.data;
    },
  });

  const { data: examsData } = useQuery({
    queryKey: ["exams", "program", primaryProgram?.programId],
    enabled: Boolean(primaryProgram?.programId),
    queryFn: async () => {
      const res = await api.GET("/exams/programs/{programId}", {
        params: { path: { programId: primaryProgram!.programId } },
      });
      return res.data ?? null;
    },
  });

  useEffect(() => {
    if (isLoading) return;
    if (!user) {
      router.replace("/login");
      return;
    }
    if (user.role === "admin") {
      router.replace("/admin/payments");
      return;
    }
    if (!regsLoading && (registrations.length === 0 || !user.targetExamDate)) {
      router.replace("/onboarding");
    }
  }, [isLoading, regsLoading, user, registrations.length, router]);

  useEffect(() => {
    const scope = containerRef.current;
    if (!scope || !user || user.role === "admin") return;
    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: reduce)", () => {
      gsap.set(".dash-reveal", { opacity: 1, y: 0, scale: 1 });
    });
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      gsap.fromTo(
        ".dash-reveal",
        { opacity: 0, y: 14, scale: 0.985 },
        {
          opacity: 1,
          y: 0,
          scale: 1,
          duration: 0.45,
          stagger: 0.08,
          ease: "back.out(1.18)",
          clearProps: "transform",
        },
      );
    });
    return () => mm.revert();
  }, [user]);

  const prefersReduced = () =>
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function onCardEnter(e: MouseEvent<HTMLElement>) {
    if (window.innerWidth <= 768 || prefersReduced()) return;
    gsap.to(e.currentTarget, {
      y: -8,
      scale: 1.02,
      boxShadow: theme.hoverShadow,
      duration: 0.42,
      ease: "back.out(1.2)",
      overwrite: "auto",
    });
  }

  function onCardLeave(e: MouseEvent<HTMLElement>) {
    if (window.innerWidth <= 768 || prefersReduced()) return;
    gsap.to(e.currentTarget, {
      y: 0,
      scale: 1,
      boxShadow: theme.shadow,
      duration: 0.48,
      ease: "power3.out",
      overwrite: "auto",
    });
  }

  const checkInStreak = useMutation({
    mutationFn: async () => {
      const res = await api.POST("/learning/streak/check-in");
      if (res.error || !res.data) throw new Error("Check-in failed");
      return res.data;
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(["learning", "streak"], updated);
    },
  });

  const checkQotd = useMutation({
    mutationFn: async ({
      questionId,
      answer,
    }: {
      questionId: string;
      answer: string;
    }) => {
      const res = await api.POST("/learning/practice/check", {
        body: { questionId, answer },
      });
      if (res.error || !res.data) throw new Error("Check failed");
      return res.data;
    },
    onSuccess: (res) => setQotdResult(res),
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

  if (
    isLoading ||
    !user ||
    user.role === "admin" ||
    regsLoading ||
    registrations.length === 0 ||
    !user.targetExamDate
  ) {
    return (
      <main className="min-h-screen flex items-center justify-center p-6">
        <p className="text-sm text-ink-secondary">Loading...</p>
      </main>
    );
  }

  const lessons = overview?.lessons ?? [];
  const completedLessons = lessons.filter((l) => l.completed).length;
  const totalLessons = lessons.length;

  const subjectMap = new Map<string, { done: number; total: number }>();
  for (const l of lessons) {
    const prev = subjectMap.get(l.subjectCode) ?? { done: 0, total: 0 };
    subjectMap.set(l.subjectCode, {
      done: prev.done + (l.completed ? 1 : 0),
      total: prev.total + 1,
    });
  }
  const subjectStats = Array.from(subjectMap.entries()).map(([code, c]) => ({
    code,
    pct: c.total > 0 ? Math.round((c.done / c.total) * 100) : 0,
  }));

  const activeSubs = subscriptions.filter((s) => s.status === "active");
  const qotd = overview?.practiceQuestions[0];

  const headerRight = (
    <div className="flex items-center gap-2 sm:gap-3">
      <span className="hidden sm:inline text-xs text-ink-secondary">
        <strong className="text-ink">{user.fullName}</strong> ({user.role})
      </span>
      <button
        type="button"
        onClick={() => logout.mutate()}
        disabled={logout.isPending}
        className="rounded-xl bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover cursor-pointer"
      >
        {logout.isPending ? "Signing out..." : "Sign out"}
      </button>
    </div>
  );

  return (
    <WorkspaceShell title="Overview" headerRight={headerRight}>
      <div ref={containerRef}>
        {/* Top Row: RoadmapCountdownCard + DailyStreakCard */}
        <section className="dash-reveal w-full grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_310px] gap-5 items-stretch">
          <div
            onMouseEnter={onCardEnter}
            onMouseLeave={onCardLeave}
            className="relative rounded-[26px] p-5 sm:p-7 grid grid-cols-1 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] gap-6 lg:gap-7 items-center"
            style={{
              backgroundColor: theme.sidebar,
              border: `1px solid ${theme.border}`,
              boxShadow: theme.shadow,
            }}
          >
            <div>
              <span
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-extrabold tracking-wider"
                style={{
                  backgroundColor: theme.surfaceSoft,
                  color: theme.accentSoft,
                }}
              >
                <span>
                  {primaryProgram.code} • LEARN → SOLVE → UNDERSTAND → MASTER
                </span>
              </span>

              <h2 className="mt-3.5 mb-2.5 text-[22px] sm:text-[28px] font-extrabold tracking-tight leading-snug">
                Kunti nalang{" "}
                <span
                  className="inline-block px-3.5 pt-0.5 pb-1 mx-0.5 rounded-[14px]"
                  style={{
                    background:
                      "linear-gradient(135deg, #3E5F44 0%, #5E936C 100%)",
                    color: "#E8FFD7",
                    boxShadow: "0 8px 18px -6px rgba(62, 95, 68, 0.5)",
                  }}
                >
                  {primaryProgram.code}
                </span>{" "}
                na ako !!!
              </h2>

              <p
                className="m-0 text-[13.5px] leading-relaxed max-w-[500px]"
                style={{ color: theme.textSecondary }}
              >
                Welcome back, {user.fullName}. Keep building mastery in{" "}
                {primaryProgram.name}.
              </p>
            </div>

            <div
              className="rounded-[20px] p-4 sm:p-[18px] flex flex-col gap-3.5"
              style={{
                backgroundColor: theme.surfaceSoft,
                border: `1px solid ${theme.border}`,
              }}
            >
              <div className="flex items-center justify-between gap-2.5 flex-wrap">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider opacity-60">
                    PRC Board Exam Schedule
                  </div>
                  <div className="text-sm font-bold mt-0.5">{examDate}</div>
                </div>
                <input
                  type="date"
                  aria-label="Target exam date"
                  value={examDate}
                  onChange={async (e) => {
                    const nextDate = e.target.value;
                    if (!nextDate || registrations.length === 0) return;
                    await api.POST("/programs/onboarding", {
                      body: {
                        programIds: registrations.map((r) => r.programId),
                        targetExamDate: nextDate,
                      },
                    });
                    void queryClient.invalidateQueries({
                      queryKey: ["auth", "me"],
                    });
                  }}
                  className="rounded-xl border border-[var(--border-subtle)] bg-surface-soft px-2.5 py-1 text-xs font-semibold text-ink"
                />
              </div>

              <div className="grid grid-cols-4 gap-2 sm:gap-3">
                <CalendarLeaf
                  unit="days"
                  label="Days"
                  value={countdown.days}
                  theme={theme}
                />
                <CalendarLeaf
                  unit="hours"
                  label="Hours"
                  value={countdown.hours}
                  theme={theme}
                />
                <CalendarLeaf
                  unit="minutes"
                  label="Min"
                  value={countdown.minutes}
                  theme={theme}
                />
                <CalendarLeaf
                  unit="seconds"
                  label="Sec"
                  value={countdown.seconds}
                  theme={theme}
                />
              </div>
            </div>
          </div>

          <DailyStreakCard
            theme={theme}
            streakCount={streak?.streakCount ?? 0}
            streakCheckedToday={streak?.checkedInToday ?? false}
            isPending={checkInStreak.isPending}
            onCheckIn={() => checkInStreak.mutate()}
            onCardEnter={onCardEnter}
            onCardLeave={onCardLeave}
          />
        </section>

        {/* Middle Row: StudyBentoGrid */}
        <StudyBentoGrid
          theme={theme}
          programId={primaryProgram.programId}
          programCode={primaryProgram.code}
          completedLessons={completedLessons}
          totalLessons={totalLessons}
          subjectStats={subjectStats}
          practiceCount={overview?.practiceQuestions.length ?? 0}
          flashcardCount={overview?.flashcards.length ?? 0}
          examCount={examsData?.exams.length ?? 0}
          attemptCount={examsData?.recentAttempts.length ?? 0}
          activeSubsCount={activeSubs.length}
          onCardEnter={onCardEnter}
          onCardLeave={onCardLeave}
        />

        {/* Bottom Row: Question of the Day */}
        {qotd && (
          <QuestionOfTheDayCard
            theme={theme}
            question={qotd}
            isPending={checkQotd.isPending}
            result={qotdResult}
            onVerify={(answer) =>
              checkQotd.mutate({ questionId: qotd.id, answer })
            }
            onCardEnter={onCardEnter}
            onCardLeave={onCardLeave}
          />
        )}
      </div>
    </WorkspaceShell>
  );
}

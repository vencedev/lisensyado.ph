"use client";

import { PlanXp } from "@/components/profile/SeasonXp";
import { useQueryClient } from "@tanstack/react-query";
import gsap from "gsap";
import Link from "next/link";
import { useEffect, useRef, type MouseEvent } from "react";
import { MathText } from "@/components/content/MathText";
import type { ThemeTokens } from "@/lib/theme";

function computeProgressiveGoal(masteryPct: number): number {
  const milestones = [15, 30, 45, 60, 75, 85, 100];
  for (const milestone of milestones) {
    if (masteryPct < milestone) return milestone;
  }
  return 100;
}

function formatTrailTime(iso: string): string {
  const diffMs = Math.max(0, Date.now() - new Date(iso).getTime());
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export interface TodayRecommendationItem {
  id: string;
  kind: "planner_setup" | "planner_diagnostic" | "overdue_task" | "today_task";
  title: string;
  subtitle: string;
  href: string;
  ctaLabel: string;
  subjectCode: string | null;
  scheduledDate: string | null;
  isOverdue: boolean;
}

export function StudyBentoGrid({
  theme,
  programCode,
  completedLessons,
  totalLessons,
  practiceAnsweredPct = null,
  masteryPct: masteryPctProp,
  recentTrail = [],
  subjectStats,
  practiceCount,
  overview,
  flashcardCount,
  activeSubsCount,
  todayRecommendations,
  todayLoading = false,
  todayError = false,
  onCardEnter,
  onCardLeave,
}: {
  theme: ThemeTokens;
  programId: string;
  programCode: string;
  completedLessons: number;
  totalLessons: number;
  practiceAnsweredPct?: number | null;
  masteryPct?: number;
  recentTrail?: Array<{
    id: string;
    lessonId: string | null;
    subjectCode: string | null;
    lessonTitle: string | null;
    eventType: string;
    title: string;
    message: string;
    createdAt: string;
  }>;
  subjectStats: Array<{ code: string; pct: number }>;
  practiceCount: number;
  overview?: import("@/lib/api.types").components["schemas"]["LearningOverviewDto"];
  flashcardCount: number;
  examCount: number;
  attemptCount: number;
  activeSubsCount: number;
  todayRecommendations?: {
    status: "ok" | "all_done" | "empty";
    todayDate?: string;
    items: TodayRecommendationItem[];
  } | null;
  todayLoading?: boolean;
  todayError?: boolean;
  onCardEnter: (e: MouseEvent<HTMLElement>) => void;
  onCardLeave: (e: MouseEvent<HTMLElement>) => void;
}) {
  const queryClient = useQueryClient();
  const latestTrail = recentTrail[0] ?? null;
  const resumeHref = latestTrail?.lessonId
    ? `/modules?lessonId=${encodeURIComponent(latestTrail.lessonId)}`
    : "/modules";
  const ringRef = useRef<SVGCircleElement>(null);
  const sparkRef = useRef<SVGGElement>(null);
  const sparkBurstRef = useRef<SVGGElement>(null);
  const masteryPct =
    typeof masteryPctProp === "number"
      ? Math.max(0, Math.min(100, masteryPctProp))
      : totalLessons > 0
        ? Math.round((completedLessons / totalLessons) * 100)
        : 0;
  const currentGoal = computeProgressiveGoal(masteryPct);
  const allLessonsDone = totalLessons > 0 && completedLessons >= totalLessons;
  const allPracticeQuestionsAnswered =
    practiceAnsweredPct !== null && practiceAnsweredPct >= 100;

  useEffect(() => {
    const ring = ringRef.current;
    if (!ring) return;
    const spark = sparkRef.current;
    const sparkBurst = sparkBurstRef.current;
    const circumference = 226.19;
    const offset =
      circumference - (Math.min(100, masteryPct) / 100) * circumference;
    const rotation = (masteryPct / 100) * 360;
    gsap.killTweensOf(ring);
    if (spark) gsap.killTweensOf(spark);
    if (sparkBurst) gsap.killTweensOf(sparkBurst);

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      ring.style.strokeDashoffset = String(offset);
      if (spark) {
        gsap.set(spark, { rotation, svgOrigin: "44 44", opacity: 1 });
      }
      if (sparkBurst) {
        gsap.set(sparkBurst, {
          opacity: 0,
          scale: 1,
          transformOrigin: "center center",
        });
      }
      return;
    }

    let idleAnimation: gsap.core.Tween | null = null;
    const animation = gsap.timeline({
      onComplete: () => {
        if (spark) {
          idleAnimation = gsap.to(spark, {
            opacity: 0.78,
            duration: 1.4,
            ease: "sine.inOut",
            yoyo: true,
            repeat: -1,
          });
        }
      },
    });
    animation.to(
      ring,
      { strokeDashoffset: offset, duration: 0.85, ease: "power3.out" },
      0,
    );
    if (spark) {
      animation
        .to(
          spark,
          {
            rotation,
            svgOrigin: "44 44",
            duration: 0.85,
            ease: "power3.out",
          },
          0,
        )
        .fromTo(
          spark,
          { opacity: 0.45 },
          { opacity: 1, duration: 0.28, ease: "power2.out" },
          0.32,
        );
    }
    if (sparkBurst) {
      animation.fromTo(
        sparkBurst,
        { opacity: 0.9, scale: 0.25, transformOrigin: "center center" },
        {
          opacity: 0,
          scale: 1.5,
          duration: 0.36,
          ease: "power3.out",
          repeat: 3,
          repeatDelay: 0.1,
        },
        0.12,
      );
    }
    return () => {
      animation.kill();
      idleAnimation?.kill();
    };
  }, [masteryPct]);

  const todayItems = todayRecommendations?.items ?? [];
  const visibleTodayItems = todayItems.slice(0, 5);
  const todayStatus = todayRecommendations?.status ?? "empty";
  const todayDate = todayRecommendations?.todayDate ?? null;

  const badgeForItem = (item: TodayRecommendationItem) => {
    switch (item.kind) {
      case "planner_setup":
        return "Setup";
      case "planner_diagnostic":
        return "Diagnosis";
      case "overdue_task":
        return "Overdue";
      case "today_task":
        if (todayDate && item.scheduledDate && item.scheduledDate > todayDate) {
          return item.scheduledDate.slice(5);
        }
        return "Today";
    }
  };

  return (
    <section className="dash-reveal mt-5 w-full grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
      {/* 1. Topic Mastery */}
      <article
        onMouseEnter={onCardEnter}
        onMouseLeave={onCardLeave}
        className="rounded-[26px] p-[22px] flex flex-col justify-between gap-4"
        style={{
          backgroundColor: theme.sidebar,
          border: `1px solid ${theme.border}`,
          boxShadow: theme.shadow,
        }}
      >
        <div className="flex items-center justify-between gap-2.5">
          <span
            className="text-[11px] font-extrabold uppercase tracking-wider"
            style={{ color: theme.textMuted }}
          >
            Topic Mastery
          </span>
          <span
            className="px-2.5 py-1 rounded-full text-[11px] font-bold"
            style={{
              backgroundColor: theme.surfaceSoft,
              border: `1px solid ${theme.border}`,
              color: theme.accentSoft,
            }}
          >
            Goal: {currentGoal}%{masteryPct >= 100 ? " · Mastered" : ""}
          </span>
        </div>

        <div className="flex items-center gap-4">
          <div className="relative w-[84px] h-[84px] shrink-0">
            <svg
              viewBox="0 0 88 88"
              className="w-full h-full -rotate-90 mastery-ring"
              aria-hidden="true"
            >
              <circle
                cx="44"
                cy="44"
                r="36"
                fill="none"
                stroke="rgba(94, 147, 108, 0.22)"
                strokeWidth="8"
              />
              <circle
                ref={ringRef}
                cx="44"
                cy="44"
                r="36"
                fill="none"
                stroke={theme.accentSoft}
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray="226.19"
                strokeDashoffset="226.19"
              />
              {masteryPct > 0 && (
                <g
                  ref={sparkRef}
                  className="mastery-ring-spark"
                  aria-hidden="true"
                >
                  <g ref={sparkBurstRef} opacity="0">
                    <path
                      d="M78 41.5 74 38 M78 46.5 74 50 M81.5 39.5 83 35 M84 44 88 44"
                      fill="none"
                      stroke="#FFE49A"
                      strokeLinecap="round"
                      strokeWidth="1.1"
                    />
                    <circle cx="74" cy="38" r="1" fill="#F6C453" />
                    <circle cx="74" cy="50" r="0.8" fill="#F6C453" />
                    <circle cx="83" cy="35" r="0.8" fill="#F6C453" />
                  </g>
                  <path
                    d="M80 39.5 81.2 42.8 84.5 44 81.2 45.2 80 48.5 78.8 45.2 75.5 44 78.8 42.8Z"
                    fill="#F6C453"
                  />
                  <circle cx="84" cy="38" r="1" fill="#F6C453" />
                  <circle cx="85" cy="50" r="0.8" fill="#F6C453" />
                </g>
              )}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-[19px] font-extrabold leading-none">
                {masteryPct}%
              </span>
              <span className="text-[9.5px] font-bold uppercase tracking-wider opacity-60 mt-0.5">
                Mastery
              </span>
            </div>
          </div>

          <div className="min-w-0">
            <h3 className="text-base font-bold leading-snug">
              {masteryPct >= 100
                ? "Topic Mastered"
                : completedLessons > 0 || (practiceAnsweredPct ?? 0) > 0
                  ? "Building Mastery"
                  : "Ready to Begin"}
            </h3>
            <p className="text-xs opacity-75 mt-1 leading-relaxed">
              {totalLessons > 0 ? (
                <>
                  <strong>
                    {completedLessons}/{totalLessons}
                  </strong>{" "}
                  lessons done ·{" "}
                  {practiceAnsweredPct === null ? (
                    <>No practice questions available.</>
                  ) : (
                    <>
                      <strong>{practiceAnsweredPct}%</strong> of practice
                      questions answered on average.
                    </>
                  )}
                  {masteryPct < currentGoal && (
                    <span className="block mt-0.5 text-[11px] opacity-80">
                      +{currentGoal - masteryPct}% to reach your next goal.
                    </span>
                  )}
                </>
              ) : (
                <>Complete your first {programCode} lesson to track mastery.</>
              )}
            </p>
          </div>
        </div>

        <div
          className="flex flex-col gap-2.5 p-3.5 rounded-2xl"
          style={{
            backgroundColor: theme.surfaceSoft,
            border: `1px solid ${theme.border}`,
          }}
        >
          {subjectStats.map((subj) => (
            <div key={subj.code} className="flex flex-col gap-1">
              <div className="flex justify-between text-[11px] font-bold">
                <span>{subj.code}</span>
                <span>{subj.pct}%</span>
              </div>
              <div
                className="w-full h-1.5 rounded-full overflow-hidden"
                style={{ backgroundColor: theme.sidebar }}
              >
                <div
                  className="h-full rounded-full transition-all duration-700"
                  style={{
                    width: `${subj.pct}%`,
                    background:
                      "linear-gradient(90deg, #3E5F44 0%, #5E936C 100%)",
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </article>

      {/* 2. Where I Left Off */}
      <article
        onMouseEnter={onCardEnter}
        onMouseLeave={onCardLeave}
        className="rounded-[26px] p-[22px] flex flex-col justify-between gap-4"
        style={{
          backgroundColor: theme.sidebar,
          border: `1px solid ${theme.border}`,
          boxShadow: theme.shadow,
        }}
      >
        <div className="flex items-center justify-between gap-2.5">
          <span
            className="text-[11px] font-extrabold uppercase tracking-wider"
            style={{ color: theme.textMuted }}
          >
            Where I Left Off
          </span>
          <span
            className="px-2.5 py-1 rounded-full text-[11px] font-bold"
            style={{
              backgroundColor: theme.surfaceSoft,
              border: `1px solid ${theme.border}`,
              color: theme.accentSoft,
            }}
          >
            {activeSubsCount > 0 ? "Active Pass" : "Free Preview"}
          </span>
        </div>

        <div
          className="p-4 rounded-[18px] flex flex-col gap-3.5"
          style={{
            backgroundColor: theme.surfaceSoft,
            border: `1px solid ${theme.border}`,
          }}
        >
          <div className="flex items-start gap-3">
            <div
              className="w-10 h-10 rounded-[13px] flex items-center justify-center shrink-0"
              style={{ backgroundColor: theme.accent, color: "#E8FFD7" }}
            >
              <svg
                width="19"
                height="19"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
                <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
              </svg>
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-bold opacity-70">
                {latestTrail?.subjectCode
                  ? `${latestTrail.subjectCode} · ${formatTrailTime(latestTrail.createdAt)}`
                  : `${programCode} CURRICULUM`}
              </div>
              <h3 className="text-sm font-bold leading-snug mt-0.5 truncate">
                {latestTrail?.lessonTitle ? (
                  <MathText text={latestTrail.lessonTitle} />
                ) : (
                  `${practiceCount} Practice Drills · ${flashcardCount} Flash Cards`
                )}
              </h3>
              {latestTrail && (
                <p className="text-[10.5px] opacity-70 mt-0.5 truncate">
                  {latestTrail.title}
                </p>
              )}
            </div>
          </div>

          {recentTrail.length > 1 && (
            <ul className="space-y-1 border-t pt-2" style={{ borderColor: theme.border }}>
              {recentTrail.slice(1, 3).map((entry) => (
                <li
                  key={entry.id}
                  className="flex items-center justify-between gap-2 text-[10.5px] opacity-75"
                >
                  <span className="truncate">
                    • {entry.lessonTitle || entry.message}
                  </span>
                  <span className="shrink-0 opacity-75">
                    {formatTrailTime(entry.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}

          <div>
            <div className="flex justify-between text-[11px] font-bold mb-1.5">
              <span className="opacity-75">
                {completedLessons} of {totalLessons} lessons ·{" "}
                {practiceAnsweredPct === null
                  ? "No practice sets"
                  : `${practiceAnsweredPct}% practice answered`}
              </span>
              <span>{masteryPct}%</span>
            </div>
            <div
              className="w-full h-1.5 rounded-full overflow-hidden"
              style={{ backgroundColor: theme.sidebar }}
            >
              <div
                className="h-full rounded-full transition-all duration-700"
                style={{
                  width: `${masteryPct}%`,
                  background: "linear-gradient(90deg, #3E5F44 0%, #5E936C 100%)",
                }}
              />
            </div>
          </div>
        </div>

        <Link
          href={resumeHref}
          onClick={() => {
            void queryClient.invalidateQueries({ queryKey: ["learning"] });
            void queryClient.invalidateQueries({ queryKey: ["planner"] });
          }}
          className="w-full h-10 rounded-[13px] border-none text-[12.5px] font-bold cursor-pointer flex items-center justify-center gap-2 transition-transform active:scale-95"
          style={{
            backgroundColor: theme.accent,
            color: "#E8FFD7",
            boxShadow: "0 8px 18px -6px rgba(62, 95, 68, 0.45)",
          }}
        >
          <span>
            {!allLessonsDone
              ? completedLessons > 0
                ? "Continue Learning →"
                : "Start Learning →"
                : !allPracticeQuestionsAnswered
                ? "Practice to Master →"
                : "Review Lessons →"}
          </span>
        </Link>
      </article>

      {/* 3. Recommended for Today */}
      <article
        onMouseEnter={onCardEnter}
        onMouseLeave={onCardLeave}
        className="rounded-[26px] p-[22px] flex flex-col justify-between gap-4"
        style={{
          backgroundColor: theme.sidebar,
          border: `1px solid ${theme.border}`,
          boxShadow: theme.shadow,
        }}
      >
        <div className="flex items-center justify-between gap-2.5">
          <span
            className="text-[11px] font-extrabold uppercase tracking-wider"
            style={{ color: theme.textMuted }}
          >
            Recommended Studies
          </span>
          <span
            className="px-2.5 py-1 rounded-full text-[11px] font-bold"
            style={{
              backgroundColor: theme.surfaceSoft,
              border: `1px solid ${theme.border}`,
              color: theme.accentSoft,
            }}
          >
            {todayError
              ? "Unavailable"
              : todayLoading
                ? "Loading"
                : `${visibleTodayItems.length} ${visibleTodayItems.length === 1 ? "Task" : "Tasks"}`}
          </span>
        </div>

        <div className="flex flex-col gap-2.5 max-h-[260px] overflow-y-auto pr-1">
          {todayLoading ? (
            <div className="h-24 animate-pulse rounded-[14px]" style={{ backgroundColor: theme.surfaceSoft }} />
          ) : todayError ? (
            <div
              role="alert"
              className="px-3.5 py-3 rounded-[14px] text-xs"
              style={{
                backgroundColor: theme.surfaceSoft,
                border: `1px solid ${theme.border}`,
                color: theme.textSecondary,
              }}
            >
              Unable to load recommendations right now. You can still open your full planner.
            </div>
          ) : visibleTodayItems.length > 0 ? (
            visibleTodayItems.map((item) => (
              <Link
                key={item.id}
                href={item.href}
                className="px-3 py-2.5 rounded-[14px] flex items-center justify-between gap-2.5 transition-transform active:scale-[0.98]"
                style={{
                  backgroundColor: theme.surfaceSoft,
                  border: `1px solid ${theme.border}`,
                }}
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold truncate">
                    <MathText text={item.title} />
                  </div>
                  <div className="text-[10.5px] opacity-65 mt-0.5 truncate">
                    <MathText text={item.subtitle} />
                  </div>
                  <PlanXp item={item} overview={overview} />
                </div>
                <span className="text-[10.5px] font-bold opacity-75 shrink-0">
                  {badgeForItem(item)}
                </span>
              </Link>
            ))
          ) : todayStatus === "all_done" ? (
            <div
              className="px-3.5 py-3 rounded-[14px] text-xs"
              style={{
                backgroundColor: theme.surfaceSoft,
                border: `1px solid ${theme.border}`,
                color: theme.textSecondary,
              }}
            >
              All scheduled tasks are complete. Great work!
            </div>
          ) : (
            <div
              className="px-3.5 py-3 rounded-[14px] text-xs"
              style={{
                backgroundColor: theme.surfaceSoft,
                border: `1px solid ${theme.border}`,
                color: theme.textSecondary,
              }}
            >
              No tasks scheduled yet. Open your Study Planner to set your method and complete the diagnostic.
            </div>
          )}
        </div>

        <Link
          href="/planner"
          className="text-xs font-bold hover:underline self-end"
          style={{ color: theme.accentSoft }}
        >
          Open full planner →
        </Link>
      </article>
    </section>
  );
}

"use client";

import gsap from "gsap";
import Link from "next/link";
import { useEffect, useRef, type MouseEvent } from "react";
import type { ThemeTokens } from "@/lib/theme";

export function StudyBentoGrid({
  theme,
  programId,
  programCode,
  completedLessons,
  totalLessons,
  subjectStats,
  practiceCount,
  flashcardCount,
  examCount,
  attemptCount,
  activeSubsCount,
  onCardEnter,
  onCardLeave,
}: {
  theme: ThemeTokens;
  programId: string;
  programCode: string;
  completedLessons: number;
  totalLessons: number;
  subjectStats: Array<{ code: string; pct: number }>;
  practiceCount: number;
  flashcardCount: number;
  examCount: number;
  attemptCount: number;
  activeSubsCount: number;
  onCardEnter: (e: MouseEvent<HTMLElement>) => void;
  onCardLeave: (e: MouseEvent<HTMLElement>) => void;
}) {
  const ringRef = useRef<SVGCircleElement>(null);
  const masteryPct =
    totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0;

  useEffect(() => {
    const ring = ringRef.current;
    if (!ring) return;
    const circumference = 226.19;
    const offset =
      circumference - (Math.min(100, masteryPct) / 100) * circumference;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      ring.style.strokeDashoffset = String(offset);
      return;
    }
    gsap.to(ring, { strokeDashoffset: offset, duration: 0.85, ease: "power3.out" });
  }, [masteryPct]);

  const tasks = [
    {
      id: "lessons",
      title: `Continue ${programCode} Lessons`,
      sub: `${completedLessons}/${totalLessons} completed`,
      href: "/modules",
      badge: "Learn",
    },
    {
      id: "flashcards",
      title: "Review Flash Cards",
      sub: `${flashcardCount} spaced-repetition cards`,
      href: "/flash-cards",
      badge: "Cards",
    },
    {
      id: "exams",
      title:
        attemptCount === 0
          ? "Take Baseline Mock Exam"
          : `Mock Exams (${attemptCount} taken)`,
      sub: `${examCount} timed assessment${examCount === 1 ? "" : "s"}`,
      href: "/mock-exams",
      badge: "Exam",
    },
  ];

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
            Goal: 85%
          </span>
        </div>

        <div className="flex items-center gap-4">
          <div className="relative w-[84px] h-[84px] shrink-0">
            <svg viewBox="0 0 88 88" className="w-full h-full -rotate-90">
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
              {completedLessons > 0 ? "Consistent Progress" : "Ready to Begin"}
            </h3>
            <p className="text-xs opacity-75 mt-1 leading-relaxed">
              {completedLessons > 0 ? (
                <>
                  Completed{" "}
                  <strong>
                    {completedLessons} / {totalLessons}
                  </strong>{" "}
                  {programCode} lessons.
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
                {programCode} CURRICULUM
              </div>
              <h3 className="text-sm font-bold leading-snug mt-0.5">
                {practiceCount} Practice Drills · {flashcardCount} Flash Cards
              </h3>
            </div>
          </div>

          <div>
            <div className="flex justify-between text-[11px] font-bold mb-1.5">
              <span className="opacity-75">
                {completedLessons} of {totalLessons} lessons completed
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
          href="/modules"
          className="w-full h-10 rounded-[13px] border-none text-[12.5px] font-bold cursor-pointer flex items-center justify-center gap-2 transition-transform active:scale-95"
          style={{
            backgroundColor: theme.accent,
            color: "#E8FFD7",
            boxShadow: "0 8px 18px -6px rgba(62, 95, 68, 0.45)",
          }}
        >
          <span>
            {completedLessons > 0 ? "Continue Learning →" : "Start Learning →"}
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
            Recommended for Today
          </span>
          <span
            className="px-2.5 py-1 rounded-full text-[11px] font-bold"
            style={{
              backgroundColor: theme.surfaceSoft,
              border: `1px solid ${theme.border}`,
              color: theme.accentSoft,
            }}
          >
            {tasks.length} Tasks
          </span>
        </div>

        <div className="flex flex-col gap-2.5">
          {tasks.map((task) => (
            <Link
              key={task.id}
              href={task.href}
              className="px-3 py-2.5 rounded-[14px] flex items-center justify-between gap-2.5 transition-transform active:scale-[0.98]"
              style={{
                backgroundColor: theme.surfaceSoft,
                border: `1px solid ${theme.border}`,
              }}
            >
              <div className="min-w-0">
                <div className="text-xs font-bold truncate">{task.title}</div>
                <div className="text-[10.5px] opacity-65 mt-0.5">
                  {task.sub}
                </div>
              </div>
              <span className="text-[10.5px] font-bold opacity-75 shrink-0">
                {task.badge}
              </span>
            </Link>
          ))}
        </div>
      </article>
    </section>
  );
}

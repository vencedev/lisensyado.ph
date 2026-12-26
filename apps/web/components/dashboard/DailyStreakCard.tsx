"use client";

import { TaskXp } from "@/components/profile/SeasonXp";
import gsap from "gsap";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import type { ThemeTokens } from "@/lib/theme";

export function DailyStreakCard({
  theme,
  streakCount,
  streakCheckedToday,
  isPending,
  onCheckIn,
  onCardEnter,
  onCardLeave,
}: {
  theme: ThemeTokens;
  streakCount: number;
  streakCheckedToday: boolean;
  isPending: boolean;
  onCheckIn: () => void;
  onCardEnter: (e: MouseEvent<HTMLElement>) => void;
  onCardLeave: (e: MouseEvent<HTMLElement>) => void;
}) {
  const cardRef = useRef<HTMLElement>(null);
  const flameBadgeRef = useRef<HTMLDivElement>(null);
  const [todayIdx] = useState(() => {
    const manilaDay = new Date(Date.now() + 8 * 60 * 60 * 1000).getUTCDay();
    return (manilaDay + 6) % 7;
  });

  useEffect(() => {
    const badge = flameBadgeRef.current;
    if (!badge) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const ctx = gsap.context(() => {
      const outerFlame = badge.querySelector(".flame-outer");
      const innerCore = badge.querySelector(".flame-inner");
      const glowAura = badge.querySelector(".flame-aura");
      const embers = badge.querySelectorAll(".flame-ember");

      gsap.to(outerFlame, {
        scaleY: 1.09,
        scaleX: 0.94,
        skewX: 3.5,
        transformOrigin: "50% 90%",
        duration: 0.42,
        repeat: -1,
        yoyo: true,
        ease: "sine.inOut",
      });
      gsap.to(innerCore, {
        scaleY: 1.15,
        scaleX: 0.9,
        skewX: -4,
        y: -0.8,
        transformOrigin: "50% 90%",
        duration: 0.3,
        repeat: -1,
        yoyo: true,
        ease: "sine.inOut",
      });
      gsap.to(glowAura, {
        scale: 1.32,
        opacity: 0.72,
        duration: 0.85,
        repeat: -1,
        yoyo: true,
        ease: "sine.inOut",
      });
      embers.forEach((ember, idx) => {
        gsap.fromTo(
          ember,
          { y: 4, x: 0, opacity: 0, scale: 0.5 },
          {
            y: -18 - idx * 4,
            x: idx % 2 === 0 ? 5 : -5,
            opacity: 0.95,
            scale: 1,
            duration: 1.1 + idx * 0.25,
            repeat: -1,
            delay: idx * 0.38,
            ease: "power1.out",
            onRepeat() {
              gsap.set(ember, { y: 4, opacity: 0, scale: 0.5 });
            },
          },
        );
      });
    }, cardRef);

    return () => ctx.revert();
  }, []);

  function handleCheckInClick() {
    if (streakCheckedToday || isPending) return;
    onCheckIn();
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      gsap.fromTo(
        ".flame-badge",
        { scale: 0.82, rotation: -10 },
        {
          scale: 1.16,
          rotation: 0,
          duration: 0.42,
          ease: "back.out(2.5)",
          yoyo: true,
          repeat: 1,
        },
      );
      gsap.fromTo(
        ".flame-burst-ring",
        { scale: 0.7, opacity: 0.95 },
        { scale: 1.9, opacity: 0, duration: 0.65, ease: "power2.out" },
      );
    }
  }

  return (
    <aside
      ref={cardRef}
      onMouseEnter={(e) => {
        onCardEnter(e);
        if (flameBadgeRef.current)
          gsap.to(flameBadgeRef.current, {
            scale: 1.1,
            duration: 0.3,
            ease: "back.out(2)",
          });
      }}
      onMouseLeave={(e) => {
        onCardLeave(e);
        if (flameBadgeRef.current)
          gsap.to(flameBadgeRef.current, {
            scale: 1,
            duration: 0.3,
            ease: "power2.out",
          });
      }}
      aria-label="Daily Review Streak"
      className="relative rounded-[26px] p-5 flex flex-col justify-between gap-4 overflow-hidden"
      style={{
        backgroundColor: theme.sidebar,
        border: `1px solid ${theme.border}`,
        boxShadow: theme.shadow,
      }}
    >
      <div
        className="pointer-events-none absolute -top-10 -right-10 w-36 h-36 rounded-full blur-2xl"
        style={{
          background: streakCheckedToday
            ? "radial-gradient(circle, rgba(249, 115, 22, 0.32) 0%, rgba(234, 88, 12, 0) 72%)"
            : "radial-gradient(circle, rgba(249, 115, 22, 0.18) 0%, rgba(234, 88, 12, 0) 72%)",
        }}
      />

      <div className="relative z-10 flex items-start justify-between gap-3">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider opacity-60">
            Daily Review Streak
          </div>
          <TaskXp kind="checkin" />
          <div className="flex items-baseline gap-1.5 mt-1">
            <span className="text-[32px] font-extrabold leading-none tracking-tight">
              {streakCount}
            </span>
            <span className="text-xs font-bold text-orange-500">Days</span>
          </div>
          <div className="text-[11px] font-medium opacity-65 mt-0.5">
            {streakCount > 0
              ? `Current Streak: ${streakCount} ${streakCount === 1 ? "day" : "days"}`
              : "Log a review session to start your streak"}
          </div>
        </div>

        <div
          ref={flameBadgeRef}
          className="flame-badge relative w-12 h-12 rounded-[16px] text-white flex items-center justify-center shrink-0"
          style={{
            background:
              "linear-gradient(145deg, #FB923C 0%, #EA580C 60%, #C2410C 100%)",
            boxShadow:
              "0 10px 24px -4px rgba(234, 88, 12, 0.55), inset 0 1px 1px rgba(255, 255, 255, 0.35)",
          }}
        >
          <span
            className="flame-aura pointer-events-none absolute -inset-1.5 rounded-[20px] opacity-40 blur-md"
            style={{
              background: "radial-gradient(circle, #F97316 0%, transparent 72%)",
            }}
          />
          <span className="flame-burst-ring pointer-events-none absolute inset-0 rounded-[16px] border-2 border-amber-300 opacity-0" />
          <span className="flame-ember pointer-events-none absolute top-2 left-3 w-1.5 h-1.5 rounded-full bg-amber-200 shadow-[0_0_6px_#FDE68A]" />
          <span className="flame-ember pointer-events-none absolute top-2.5 right-3 w-1 h-1 rounded-full bg-orange-200 shadow-[0_0_5px_#FED7AA]" />
          <span className="flame-ember pointer-events-none absolute top-3 left-1/2 w-1.5 h-1.5 rounded-full bg-yellow-200 shadow-[0_0_6px_#FEF08A]" />

          <svg
            width="26"
            height="26"
            viewBox="0 0 24 24"
            className="relative z-10 overflow-visible"
          >
            <defs>
              <linearGradient
                id="streakFlameOuterWin"
                x1="12"
                y1="2"
                x2="12"
                y2="21"
                gradientUnits="userSpaceOnUse"
              >
                <stop offset="0%" stopColor="#FEF08A" />
                <stop offset="45%" stopColor="#FDBA74" />
                <stop offset="100%" stopColor="#FFFFFF" />
              </linearGradient>
              <linearGradient
                id="streakFlameCoreWin"
                x1="12"
                y1="8"
                x2="12"
                y2="19"
                gradientUnits="userSpaceOnUse"
              >
                <stop offset="0%" stopColor="#FFFFFF" />
                <stop offset="100%" stopColor="#FDE047" />
              </linearGradient>
            </defs>
            <path
              className="flame-outer"
              fill="url(#streakFlameOuterWin)"
              d="M12.8 2.2c.35 2.55-.9 4.55-2.45 6.1-1.35 1.3-2.45 2.75-2.45 4.8 0 2.3 1.85 4.15 4.1 4.15s4.1-1.85 4.1-4.15c0-1.15-.45-2.15-1.15-2.95.95.3 2.65 1.55 2.65 4.5 0 4-3.15 7.15-7.1 7.15s-7.1-3.15-7.1-7.15c0-3.45 2.15-6.2 4.5-8.45 1.75-1.65 3.55-3.25 4.9-4z"
            />
            <path
              className="flame-inner"
              fill="url(#streakFlameCoreWin)"
              d="M12.1 10.2c.25 1.3-.45 2.35-1.25 3.15-.7.7-1.25 1.45-1.25 2.5 0 1.25 1 2.25 2.25 2.25s2.25-1 2.25-2.25c0-.65-.25-1.2-.65-1.65.5.2 1.35.85 1.35 2.35 0 2.05-1.65 3.65-3.65 3.65s-3.65-1.6-3.65-3.65c0-1.75 1.1-3.15 2.3-4.3.85-.85 1.75-1.65 2.3-2.05z"
            />
          </svg>
        </div>
      </div>

      <div
        className="grid grid-cols-7 gap-1.5 py-2.5 px-2.5 rounded-2xl"
        style={{
          backgroundColor: theme.surfaceSoft,
          border: `1px solid ${theme.border}`,
        }}
      >
        {["M", "T", "W", "T", "F", "S", "S"].map((dayLetter, idx) => {
          const isTodaySlot = idx === todayIdx;
          const isDone =
            streakCount > 0 &&
            (streakCheckedToday
              ? idx <= todayIdx && idx > todayIdx - streakCount
              : idx < todayIdx && idx >= todayIdx - streakCount);
          return (
            <div key={idx} className="flex flex-col items-center gap-1.5">
              <span
                className="text-[10px] font-bold"
                style={{ color: theme.textMuted }}
              >
                {dayLetter}
              </span>
              <span
                className="w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-extrabold"
                style={{
                  backgroundColor: isDone ? theme.accent : theme.sidebar,
                  border:
                    isTodaySlot && !isDone
                      ? `2px dashed ${theme.accentSoft}`
                      : `1px solid ${theme.border}`,
                  color: isDone ? "#E8FFD7" : theme.accentSoft,
                }}
              >
                {isDone ? "✓" : "•"}
              </span>
            </div>
          );
        })}
      </div>

      <button
        type="button"
        disabled={streakCheckedToday || isPending}
        onClick={handleCheckInClick}
        className="w-full h-[38px] rounded-[13px] border-none text-[12.5px] font-bold cursor-pointer flex items-center justify-center gap-2 transition-transform active:scale-95 disabled:opacity-85"
        style={{
          backgroundColor: streakCheckedToday ? theme.accentSoft : theme.accent,
          color: streakCheckedToday ? "#1B2E20" : "#E8FFD7",
          boxShadow: "0 8px 18px -6px rgba(62, 95, 68, 0.45)",
        }}
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <polyline points="20 6 9 17 4 12" />
        </svg>
        <span>
          {streakCheckedToday
            ? "Logged for Today!"
            : isPending
              ? "Logging..."
              : "Log Today's Review"}
        </span>
      </button>
    </aside>
  );
}

"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { ProfileAvatar } from "@/components/profile/ProfileAvatar";
import { WorkspaceShell } from "@/components/shell/WorkspaceShell";
import { usePrimaryProgram } from "@/hooks/usePrimaryProgram";
import { api } from "@/lib/api";
import type { components } from "@/lib/api.types";

type LeaderboardEntry = components["schemas"]["LeaderboardEntryDto"];
type BoardKey = "xp" | "averageExamScore" | "readiness" | "examActivity";
type PeriodKey = "season" | "weekly" | "monthly";
type ScopeKey = "program" | "global";

const BOARDS: Array<{ key: BoardKey; label: string }> = [
  { key: "xp", label: "XP Rankings" },
  { key: "averageExamScore", label: "Average Score" },
  { key: "readiness", label: "Readiness" },
  { key: "examActivity", label: "Exam Activity" },
];

const PERIODS: Array<{ key: PeriodKey; label: string }> = [
  { key: "season", label: "Full Season" },
  { key: "monthly", label: "Monthly" },
  { key: "weekly", label: "Weekly" },
];

function formatMetric(board: BoardKey, value: number): string {
  if (board === "xp") return `${value.toLocaleString("en-PH")} XP`;
  if (board === "examActivity") return `${value} completed`;
  return `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value)}%`;
}

function LeaderboardRows({
  entries,
  board,
}: {
  entries: LeaderboardEntry[];
  board: BoardKey;
}) {
  if (entries.length === 0) {
    return (
      <p className="rounded-2xl bg-canvas p-5 text-sm text-ink-secondary">
        {board === "xp"
          ? "Complete lessons, review flashcards, check in daily, or submit eligible exams to earn XP."
          : board === "readiness"
            ? "Complete lessons, review flashcards, or submit an eligible exam to build your readiness."
            : "No eligible completed exam attempts have been recorded for this filter."}
      </p>
    );
  }

  return (
    <ol className="space-y-2">
      {entries.map((entry, index) => (
        <li
          key={`${entry.rank}-${entry.displayName}-${index}`}
          className={`flex items-center gap-3 rounded-2xl border px-4 py-3 motion-safe:transition-colors ${
            entry.isCurrentUser
              ? "border-accent/40 bg-accent/10"
              : "border-[var(--border-subtle)] bg-canvas"
          }`}
        >
          <span className="relative size-10 shrink-0">
            <ProfileAvatar
              name={entry.displayName}
              imageUrl={entry.avatarUrl}
            />
            <span className="absolute -bottom-1 -right-1 grid min-h-4 min-w-4 place-items-center rounded-full border border-surface bg-surface px-1 text-[9px] font-bold leading-none text-accent shadow-sm">
              {entry.rank}
            </span>
          </span>
          <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">
            {entry.displayName}
            {entry.isCurrentUser && (
              <span className="ml-2 text-xs font-medium text-ink-secondary">
                You
              </span>
            )}
          </span>
          <span className="text-right text-sm font-bold text-ink tabular-nums">
            {formatMetric(board, entry.value)}
          </span>
        </li>
      ))}
    </ol>
  );
}

export default function LeaderboardsPage() {
  const [selectedBoard, setSelectedBoard] = useState<BoardKey>("xp");
  const [period, setPeriod] = useState<PeriodKey>("season");
  const [scope, setScope] = useState<ScopeKey>("program");
  const [subjectCode, setSubjectCode] = useState<string>("");
  const [showXpEarnings, setShowXpEarnings] = useState(false);

  const { primaryProgram, programId, isLoading: progLoading } =
    usePrimaryProgram();

  const leaderboards = useQuery({
    queryKey: ["leaderboards", programId, period, scope, subjectCode],
    enabled: Boolean(programId),
    queryFn: async () => {
      const res = await api.GET(
        "/progress/programs/{programId}/leaderboards/current",
        {
          params: {
            path: { programId },
            query: {
              period,
              scope,
              ...(subjectCode ? { subjectCode } : {}),
            },
          },
        },
      );
      if (res.error) throw new Error("Unable to load the leaderboard");
      return res.data;
    },
  });

  const data = leaderboards.data;
  const entries = data?.[selectedBoard] ?? [];
  const personal = data?.personalSummary ?? null;

  return (
    <WorkspaceShell title="Leaderboards">
      <div className="space-y-5">
        <section className="rounded-3xl border border-[var(--border-subtle)] bg-surface p-5 shadow-sm sm:p-7 space-y-4">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-accent">
                {scope === "global"
                  ? "Global Rankings"
                  : "Program Competition"}
              </p>
              <h1 className="mt-1.5 font-display text-2xl font-extrabold text-ink">
                Leaderboards
              </h1>
              <p className="mt-1 max-w-xl text-sm text-ink-secondary">
                Track weekly, monthly, and season rankings across XP, exam
                scores, and subject mastery.
              </p>
              {primaryProgram && (
                <p className="mt-1.5 text-xs font-semibold text-ink-secondary">
                  {primaryProgram.code} · {primaryProgram.name}
                </p>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <div
                role="group"
                aria-label="Ranking scope"
                className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-canvas p-1 text-xs font-semibold"
              >
                {(
                  [
                    ["program", "Program"],
                    ["global", "Global"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setScope(key)}
                    className={`rounded-lg px-3 py-1.5 cursor-pointer ${
                      scope === key
                        ? "bg-accent text-white"
                        : "text-ink-secondary hover:text-ink"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div
                role="group"
                aria-label="Competition period"
                className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-canvas p-1 text-xs font-semibold"
              >
                {PERIODS.map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => setPeriod(p.key)}
                    className={`rounded-lg px-3 py-1.5 cursor-pointer ${
                      period === p.key
                        ? "bg-accent text-white"
                        : "text-ink-secondary hover:text-ink"
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {data?.subjects && data.subjects.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-xs font-semibold text-ink-muted">
                Subject:
              </span>
              <button
                type="button"
                onClick={() => setSubjectCode("")}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                  subjectCode === ""
                    ? "bg-accent text-white"
                    : "border border-[var(--border-subtle)] bg-canvas text-ink-secondary"
                }`}
              >
                All Subjects
              </button>
              {data.subjects.map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setSubjectCode(code)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                    subjectCode === code
                      ? "bg-accent text-white"
                      : "border border-[var(--border-subtle)] bg-canvas text-ink-secondary"
                  }`}
                >
                  {code}
                </button>
              ))}
            </div>
          )}

          {data?.currentSeason && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl bg-canvas px-4 py-2.5 text-xs text-ink-secondary">
              <span>
                Board exam:{" "}
                <time dateTime={data.currentSeason.boardExamDate}>
                  {new Date(
                    `${data.currentSeason.boardExamDate}T12:00:00`,
                  ).toLocaleDateString()}
                </time>
              </span>
              {personal && (
                <span>
                  Participants: <strong>{personal.totalParticipants}</strong>
                </span>
              )}
            </div>
          )}
        </section>

        {personal && (
          <section
            aria-label="Your standing and progress"
            className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
          >
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-surface p-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                Your XP Rank
              </p>
              <p className="mt-1 font-display text-2xl font-extrabold text-ink tabular-nums">
                {personal.xpRank ? `#${personal.xpRank}` : "—"}
              </p>
              <p className="mt-1 text-xs text-ink-secondary">
                {personal.xpValue.toLocaleString("en-PH")} XP earned
              </p>
            </div>
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-surface p-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                Exam Score Rank
              </p>
              <p className="mt-1 font-display text-2xl font-extrabold text-ink tabular-nums">
                {personal.averageScoreRank
                  ? `#${personal.averageScoreRank}`
                  : "—"}
              </p>
              <p className="mt-1 text-xs text-ink-secondary">
                {personal.averageScoreValue !== null
                  ? `${personal.averageScoreValue}% avg`
                  : "No eligible exams yet"}
              </p>
            </div>
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-surface p-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                Readiness Rank
              </p>
              <p className="mt-1 font-display text-2xl font-extrabold text-ink tabular-nums">
                {personal.readinessRank ? `#${personal.readinessRank}` : "—"}
              </p>
              <p className="mt-1 text-xs text-ink-secondary">
                {personal.readinessValue}% overall readiness
              </p>
            </div>
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-surface p-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                Exam Activity
              </p>
              <p className="mt-1 font-display text-2xl font-extrabold text-ink tabular-nums">
                {personal.examActivityRank
                  ? `#${personal.examActivityRank}`
                  : "—"}
              </p>
              <p className="mt-1 text-xs text-ink-secondary">
                {personal.examActivityValue} completed attempt
                {personal.examActivityValue === 1 ? "" : "s"}
              </p>
            </div>
          </section>
        )}

        {progLoading || leaderboards.isLoading ? (
          <div className="h-40 animate-pulse rounded-3xl bg-surface" />
        ) : !programId ? (
          <section className="rounded-3xl border border-[var(--border-subtle)] bg-surface p-6 text-sm text-ink-secondary">
            <p>You need to register for a Program before viewing its board.</p>
            <Link
              href="/onboarding"
              className="mt-3 inline-flex rounded-xl bg-accent px-4 py-2 font-semibold text-white"
            >
              Choose a Program
            </Link>
          </section>
        ) : (
          <section className="rounded-3xl border border-[var(--border-subtle)] bg-surface p-5 shadow-sm sm:p-7 space-y-5">
            <div
              role="tablist"
              aria-label="Leaderboard categories"
              className="flex flex-wrap gap-2"
            >
              {BOARDS.map((board) => (
                <button
                  key={board.key}
                  type="button"
                  role="tab"
                  aria-selected={selectedBoard === board.key}
                  onClick={() => setSelectedBoard(board.key)}
                  className={`rounded-xl px-4 py-2 text-xs font-bold cursor-pointer ${
                    selectedBoard === board.key
                      ? "bg-accent text-white"
                      : "border border-[var(--border-subtle)] bg-canvas text-ink-secondary hover:text-ink"
                  }`}
                >
                  {board.label}
                </button>
              ))}
            </div>

            {selectedBoard === "xp" && (
              <div>
                <button
                  type="button"
                  aria-expanded={showXpEarnings}
                  aria-controls="leaderboard-xp-earnings"
                  onClick={() => setShowXpEarnings((shown) => !shown)}
                  className="rounded-lg border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-xs font-semibold text-ink-secondary hover:text-ink cursor-pointer"
                >
                  How XP is earned
                </button>
                {showXpEarnings && (
                  <section
                    id="leaderboard-xp-earnings"
                    role="region"
                    aria-label="How XP is earned"
                    className="mt-3 space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-canvas p-4 text-xs text-ink-secondary"
                  >
                    <ul className="list-disc space-y-1 pl-5">
                      <li>{data?.rewards?.lesson ?? 20} XP for a perfect Lesson Mastery Check, once per lesson in the selected period. Completion alone earns {(data?.rewards?.lesson ?? 20) / 2} XP. A perfect check brings the lesson to the full reward.</li>
                      <li>
                        {data?.rewards?.flashcard ?? 5} XP for each flashcard with a review recorded in the
                        selected period. Reviewing a card again updates its
                        record; it does not add another entry.
                      </li>
                      <li>{data?.rewards?.checkin ?? 15} XP for each daily check-in.</li>
                      <li>
                        The default award is 50 XP per eligible exam. Admins can
                        change this amount. Each correct answer on your best
                        submitted attempt adds {data?.rewards?.perCorrect ?? 5} XP.
                      </li>
                    </ul>
                    <p>
                      Only submitted Mock Board and Evaluation exams count.
                      Multi-question attempts submitted in under 10 seconds
                      are excluded; repeating an exam counts only its best
                      result.
                    </p>
                    <p>
                      XP uses the selected period: Full Season starts at the
                      current season&apos;s start, Monthly covers the current
                      calendar month, and Weekly covers the last 7 days.
                      Program/Global and Subject filters apply to learning and
                      exam activity; daily check-ins are account-wide.
                    </p>
                  </section>
                )}
              </div>
            )}

            <LeaderboardRows entries={entries} board={selectedBoard} />
          </section>
        )}

        {data?.fairPlayRules && data.fairPlayRules.length > 0 && (
          <section
            aria-label="Fair play and anti-cheating rules"
            className="rounded-3xl border border-[var(--border-subtle)] bg-surface p-5 shadow-sm space-y-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-sm font-bold text-ink">
                Anti-Cheating &amp; Fair-Scoring Rules
              </h2>
              {personal && personal.flaggedAttemptsExcluded > 0 && (
                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
                  {personal.flaggedAttemptsExcluded} invalid attempt
                  {personal.flaggedAttemptsExcluded === 1 ? "" : "s"} filtered
                </span>
              )}
            </div>
            <ul className="list-disc space-y-1 pl-5 text-xs text-ink-secondary">
              {data.fairPlayRules.map((rule, idx) => (
                <li key={idx}>{rule}</li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </WorkspaceShell>
  );
}

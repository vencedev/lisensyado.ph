"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { MathText } from "@/components/content/MathText";
import { StudyTimerWidget } from "@/components/learning/StudyTimerWidget";
import { WorkspaceShell } from "@/components/shell/WorkspaceShell";
import { usePrimaryProgram } from "@/hooks/usePrimaryProgram";
import { api } from "@/lib/api";
import type { components } from "@/lib/api.types";

type RecommendationType =
  components["schemas"]["RecommendationDto"]["recommendationType"];

function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes}m`;
  const hrs = Math.floor(minutes / 60);
  const rem = minutes % 60;
  return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
}

function formatDate(date: string): string {
  return new Date(`${date.slice(0, 10)}T12:00:00`).toLocaleDateString(
    undefined,
    { month: "short", day: "numeric" },
  );
}

function getRecommendationAction(type: RecommendationType) {
  switch (type) {
    case "lesson":
      return { href: "/modules", label: "Continue learning" };
    case "flashcards":
      return { href: "/flash-cards", label: "Review flashcards" };
    case "practice":
      return { href: "/practice", label: "Start practice" };
    case "diagnostic":
      return { href: "/planner", label: "Open Study Planner" };
    case "mixed_exam":
      return { href: "/mock-exams", label: "Take a mock exam" };
  }
}

export default function ProgressPage() {
  const {
    user,
    primaryProgram,
    isLoading: loadingProgram,
    isProgramError,
  } = usePrimaryProgram();
  const programId = primaryProgram?.programId;

  const progressQuery = useQuery({
    queryKey: ["progress", programId],
    enabled: Boolean(programId),
    queryFn: async () => {
      const res = await api.GET("/progress/programs/{programId}", {
        params: { path: { programId: programId! } },
      });
      if (res.error) throw new Error("Failed to load progress");
      return res.data;
    },
  });

  const analyticsQuery = useQuery({
    queryKey: ["analytics", "overview", programId],
    enabled: Boolean(programId),
    queryFn: async () => {
      const res = await api.GET("/progress/analytics/overview", {
        params: { query: { programId: programId! } },
      });
      if (res.error) throw new Error("Failed to load analytics");
      return res.data;
    },
  });

  const plannerQuery = useQuery({
    queryKey: ["planner", programId],
    enabled: Boolean(programId),
    queryFn: async () => {
      const res = await api.GET("/planner/programs/{programId}", {
        params: { path: { programId: programId! } },
      });
      if (res.error) throw new Error("Failed to load study technique");
      return res.data;
    },
  });

  const trendsQuery = useQuery({
    queryKey: ["analytics", "trends", programId],
    enabled: Boolean(programId),
    queryFn: async () => {
      const res = await api.GET("/progress/analytics/trends", {
        params: { query: { programId: programId!, days: 14 } },
      });
      if (res.error) throw new Error("Failed to load progress trends");
      return res.data;
    },
  });

  const timeSummaryQuery = useQuery({
    queryKey: ["learning", "time-session", "summary", programId, "review"],
    enabled: Boolean(programId),
    queryFn: async () => {
      const res = await api.GET("/learning/time-sessions/summary", {
        params: {
          query: { programId: programId!, activityType: "review" },
        },
      });
      if (res.error) throw new Error("Failed to load review time summary");
      return res.data;
    },
  });

  const progress = progressQuery.data;
  const analytics = analyticsQuery.data;
  const timeSummary = timeSummaryQuery.data;
  const pomodoroSelected = Boolean(
    plannerQuery.data?.setupCompleted &&
      plannerQuery.data.studyTechnique === "pomodoro",
  );
  const hasProgressEvidence =
    Boolean(
      progress &&
        (progress.lessonsCompleted > 0 ||
          progress.flashcardsReviewed > 0 ||
          progress.examsCompleted > 0),
    ) || (analytics?.readiness.mastery.practiceAttemptsCount ?? 0) > 0;
  const readinessScore = analytics
    ? analytics.readiness.readinessScore
    : hasProgressEvidence
      ? (progress?.overallReadinessPct ?? null)
      : null;
  const recommendation = analytics?.recommendations.find(
    (item) => item.status === "active",
  );
  const recommendationAction = recommendation
    ? getRecommendationAction(recommendation.recommendationType)
    : null;
  const readinessPoints = (trendsQuery.data ?? []).flatMap((point) =>
    point.readinessScore === null
      ? []
      : [{ date: point.snapshotDate, score: point.readinessScore }],
  );
  const trendLine = readinessPoints
    .map((point, index) => {
      const x =
        readinessPoints.length < 2
          ? 140
          : (index / (readinessPoints.length - 1)) * 280;
      const y = 82 - (point.score / 100) * 70;
      return `${x},${y}`;
    })
    .join(" ");
  const subjectsByCode = new Map(
    (analytics?.subjects ?? []).map((subject) => [subject.subjectCode, subject]),
  );
  const subjects = [...(progress?.subjects ?? [])].sort((a, b) => {
    const aNeedsAttention = subjectsByCode.get(a.subjectCode)?.needsAttention;
    const bNeedsAttention = subjectsByCode.get(b.subjectCode)?.needsAttention;
    return Number(Boolean(bNeedsAttention)) - Number(Boolean(aNeedsAttention));
  });
  const maxDayMinutes = Math.max(
    1,
    ...(timeSummary?.byDay.map((day) => day.activeMinutes) ?? [0]),
  );

  return (
    <WorkspaceShell title="Progress & Analytics">
      <div className="space-y-5">
        {loadingProgram || progressQuery.isLoading ? (
          <div
            aria-label="Loading progress"
            className="h-56 animate-pulse rounded-[28px] bg-[#E8FFD7]/60 dark:bg-[#19281D]"
          />
        ) : isProgramError || progressQuery.isError ? (
          <div
            role="alert"
            className="rounded-3xl border border-red-200 bg-white p-6 text-sm text-red-700 dark:border-red-900 dark:bg-[#142017] dark:text-red-300"
          >
            <p className="font-bold">We couldn’t load your progress.</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-3 rounded-xl border border-current px-3 py-2 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              Reload page
            </button>
          </div>
        ) : !user || !primaryProgram ? (
          <div className="rounded-3xl border border-[var(--border-subtle)] bg-surface p-6 text-sm text-ink-secondary">
            <p>
              {user
                ? "Complete onboarding to start tracking your learning progress."
                : "Sign in to view your learning progress."}
            </p>
            <Link
              href={user ? "/onboarding" : "/login"}
              className="mt-3 inline-block font-bold text-accent underline underline-offset-2"
            >
              {user ? "Complete onboarding" : "Sign in"}
            </Link>
          </div>
        ) : !progress ? (
          <div
            role="alert"
            className="rounded-3xl border border-red-200 bg-white p-6 text-sm text-red-700 dark:border-red-900 dark:bg-[#142017] dark:text-red-300"
          >
            Progress data is unavailable. Reload the page to try again.
          </div>
        ) : (
          <>
            {analyticsQuery.isError && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100"
              >
                <span>Some learning insights couldn’t be loaded.</span>
                <button
                  type="button"
                  onClick={() => void analyticsQuery.refetch()}
                  className="font-bold underline underline-offset-2 focus-visible:outline-2"
                >
                  Retry
                </button>
              </div>
            )}

            <section
              className={
                recommendation && recommendationAction
                  ? "grid gap-4 xl:grid-cols-[1.2fr_0.8fr]"
                  : "grid gap-4"
              }
            >
              <article className="overflow-hidden rounded-[28px] bg-[#1B2E20] p-6 text-[#E8FFD7] shadow-sm sm:p-8">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#B8D7B5]">
                    {progress.programCode} · Learning journey
                  </p>
                  {analytics && (
                    <span className="rounded-full bg-white/10 px-3 py-1 text-[10px] font-bold uppercase tracking-wide text-[#E8FFD7]">
                      {analytics.readiness.confidenceLevel} confidence
                    </span>
                  )}
                </div>
                <div className="mt-5 flex flex-wrap items-end gap-x-3 gap-y-1">
                  <h2 className="text-sm font-bold text-[#D4E6D0]">
                    Readiness estimate
                  </h2>
                  <p className="text-5xl font-extrabold tracking-tight sm:text-6xl">
                    {readinessScore === null ? "—" : `${readinessScore}%`}
                  </p>
                </div>
                <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#D4E6D0]">
                  {analytics?.readiness.confidenceExplanation ??
                    (hasProgressEvidence
                      ? `${progress.programName} · Based on your recorded learning activity.`
                      : "Build your baseline with a lesson, practice set, or readiness check.")}
                </p>
                <p className="mt-5 max-w-2xl border-t border-white/15 pt-4 text-xs leading-relaxed text-[#B8D7B5]">
                  {analytics?.readiness.disclaimer ??
                    "This is a learning indicator, not a prediction that you will pass. Study time reflects consistency, not mastery."}
                </p>
              </article>

              {recommendation && recommendationAction && (
                <article className="flex flex-col justify-between rounded-[28px] border border-[var(--border-subtle)] bg-surface p-6 shadow-sm sm:p-7">
                  <div>
                    <h2 className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-ink-muted">
                      Your next best step
                    </h2>
                    <h3 className="mt-4 text-xl font-extrabold leading-snug text-ink">
                      <MathText text={recommendation.title} />
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
                      <MathText text={recommendation.description} />
                    </p>
                  </div>
                  <Link
                    href={recommendationAction.href}
                    className="mt-6 inline-flex min-h-11 w-fit items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-white transition hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent dark:text-[#0D1410]"
                  >
                    {recommendationAction.label}
                    <span aria-hidden="true">→</span>
                  </Link>
                </article>
              )}
            </section>

            <section
              aria-label="Progress summary"
              className="grid gap-3 sm:grid-cols-3"
            >
              <article className="rounded-2xl border border-[var(--border-subtle)] bg-surface p-5 shadow-sm">
                <p className="text-xs font-bold uppercase tracking-[0.12em] text-ink-muted">
                  Learning coverage
                </p>
                <p className="mt-3 text-2xl font-extrabold text-ink">
                  {progress.lessonsCompleted}/{progress.lessonsTotal}
                  <span className="ml-1 text-sm font-semibold text-ink-secondary">
                    lessons
                  </span>
                </p>
                <p className="mt-1 text-sm text-ink-secondary">
                  {progress.flashcardsReviewed}/{progress.flashcardsTotal} flashcards reviewed
                </p>
              </article>

              <article className="rounded-2xl border border-[var(--border-subtle)] bg-surface p-5 shadow-sm">
                <p className="text-xs font-bold uppercase tracking-[0.12em] text-ink-muted">
                  Practice accuracy
                </p>
                <p className="mt-3 text-2xl font-extrabold text-ink">
                  {analytics?.readiness.mastery.practiceAveragePct == null
                    ? "—"
                    : `${analytics.readiness.mastery.practiceAveragePct}%`}
                </p>
                <p className="mt-1 text-sm text-ink-secondary">
                  {analytics?.readiness.mastery.practiceAttemptsCount ?? 0} practice attempts
                  {progress.averageExamPct === null
                    ? ""
                    : ` · Exam average ${progress.averageExamPct}%`}
                </p>
              </article>

              <article className="rounded-2xl border border-[var(--border-subtle)] bg-surface p-5 shadow-sm">
                <p className="text-xs font-bold uppercase tracking-[0.12em] text-ink-muted">
                  Study consistency · 7 days
                </p>
                <p className="mt-3 text-2xl font-extrabold text-ink">
                  {timeSummary ? `${timeSummary.activeDaysCount}/7` : "—"}
                  <span className="ml-1 text-sm font-semibold text-ink-secondary">
                    active days
                  </span>
                </p>
                <p className="mt-1 text-sm text-ink-secondary">
                  {timeSummary ? formatMinutes(timeSummary.weekActiveMinutes) : "Study time unavailable"}
                  {` · ${progress.streakCount} day streak`}
                </p>
              </article>
            </section>

            <section className="grid gap-4 xl:grid-cols-[1.2fr_0.8fr]">
              <article className="rounded-[26px] border border-[var(--border-subtle)] bg-surface p-5 shadow-sm sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-extrabold text-ink">
                      Topic progress
                    </h2>
                    <p className="mt-1 text-sm text-ink-secondary">
                      Coverage across your Civil Engineering Topics
                    </p>
                  </div>
                  <Link
                    href="/modules"
                    className="text-sm font-bold text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    Browse lessons
                  </Link>
                </div>

                {subjects.length === 0 ? (
                  <p className="mt-6 rounded-2xl bg-surface-soft p-4 text-sm text-ink-secondary">
                    Topic progress will appear here as learning activity is recorded.
                  </p>
                ) : (
                  <div className="mt-5 space-y-5">
                    {subjects.map((subject) => {
                      const subjectAnalytics = subjectsByCode.get(
                        subject.subjectCode,
                      );
                      return (
                        <div key={subject.subjectCode}>
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <p className="font-bold text-ink">
                                <span className="mr-2 text-accent">
                                  {subject.subjectCode}
                                </span>
                                <MathText text={subject.subjectName} />
                              </p>
                              {subjectAnalytics?.needsAttention &&
                                subjectAnalytics.attentionReason && (
                                  <p className="mt-1 text-xs font-medium text-amber-700 dark:text-amber-300">
                                    <MathText
                                      text={subjectAnalytics.attentionReason}
                                    />
                                  </p>
                                )}
                            </div>
                            <p className="text-right text-xs font-semibold text-ink-secondary">
                              {subject.lessonsCompleted}/{subject.lessonsTotal} lessons
                              <span aria-hidden="true"> · </span>
                              {subject.flashcardsReviewed}/{subject.flashcardsTotal} cards
                              {subjectAnalytics?.mastery.practiceAveragePct == null
                                ? ""
                                : ` · Practice ${subjectAnalytics.mastery.practiceAveragePct}%`}
                            </p>
                          </div>
                          <div
                            className="mt-2 h-2.5 overflow-hidden rounded-full bg-surface-soft"
                            role="progressbar"
                            aria-label={`${subject.subjectCode} learning coverage`}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-valuenow={subject.masteryPct}
                          >
                            <div
                              className="h-full rounded-full bg-accent transition-[width] duration-500"
                              style={{ width: `${subject.masteryPct}%` }}
                            />
                          </div>
                          <p className="mt-1 text-right text-[11px] font-semibold text-ink-muted">
                            {subject.masteryPct}% covered
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </article>

              <article className="rounded-[26px] border border-[var(--border-subtle)] bg-surface p-5 shadow-sm sm:p-6">
                <div>
                  <h2 className="text-lg font-extrabold text-ink">
                    Readiness trend
                  </h2>
                  <p className="mt-1 text-sm text-ink-secondary">
                    Recorded estimates over the last 14 days
                  </p>
                </div>
                {trendsQuery.isError ? (
                  <div role="alert" className="mt-5 text-sm text-red-700 dark:text-red-300">
                    <p>Progress history couldn’t be loaded.</p>
                    <button
                      type="button"
                      onClick={() => void trendsQuery.refetch()}
                      className="mt-2 font-bold underline underline-offset-2 focus-visible:outline-2"
                    >
                      Retry
                    </button>
                  </div>
                ) : readinessPoints.length > 1 ? (
                  <>
                    <svg
                      className="mt-6 h-32 w-full overflow-visible text-accent"
                      viewBox="0 0 280 90"
                      preserveAspectRatio="none"
                      role="img"
                      aria-label={`Readiness trend from ${readinessPoints[0].score}% to ${readinessPoints[readinessPoints.length - 1].score}%`}
                    >
                      <line
                        x1="0"
                        y1="82"
                        x2="280"
                        y2="82"
                        stroke="currentColor"
                        strokeOpacity="0.15"
                      />
                      <polyline
                        points={trendLine}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="3"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                    <div className="flex justify-between text-xs font-semibold text-ink-secondary">
                      <span>
                        {formatDate(readinessPoints[0].date)} · {readinessPoints[0].score}%
                      </span>
                      <span>
                        {formatDate(readinessPoints[readinessPoints.length - 1].date)} ·{" "}
                        {readinessPoints[readinessPoints.length - 1].score}%
                      </span>
                    </div>
                  </>
                ) : (
                  <p className="mt-6 rounded-2xl bg-surface-soft p-4 text-sm leading-relaxed text-ink-secondary">
                    Your trend will appear after more progress snapshots have been recorded.
                  </p>
                )}
              </article>
            </section>

            <section className="grid gap-4 xl:grid-cols-2">
              <article className="rounded-[26px] border border-[var(--border-subtle)] bg-surface p-5 shadow-sm sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-extrabold text-ink">
                      Review time
                    </h2>
                    <p className="mt-1 text-sm text-ink-secondary">
                      {pomodoroSelected
                        ? "Automatically synced with your Pomodoro timer (starts on Focus, saves at Break, pauses on Pause)."
                        : "Manual mode: start, pause, or save your review timer below."}
                    </p>
                  </div>
                  {timeSummary && (
                    <p className="text-sm font-bold text-ink">
                      {formatMinutes(timeSummary.weekActiveMinutes)} this week
                    </p>
                  )}
                </div>
                {plannerQuery.isError && (
                  <p
                    role="alert"
                    className="mt-3 text-xs text-amber-800 dark:text-amber-200"
                  >
                    Study technique couldn’t be checked. If you use Pomodoro,
                    start this review timer once; its breaks save tracked time.
                    <button
                      type="button"
                      onClick={() => void plannerQuery.refetch()}
                      className="ml-1 font-bold underline underline-offset-2 focus-visible:outline-2"
                    >
                      Retry
                    </button>
                  </p>
                )}

                {timeSummaryQuery.isError ? (
                  <div
                    role="alert"
                    className="mt-5 text-sm text-red-700 dark:text-red-300"
                  >
                    <p>Review time couldn’t be loaded.</p>
                    <button
                      type="button"
                      onClick={() => void timeSummaryQuery.refetch()}
                      className="mt-2 font-bold underline underline-offset-2 focus-visible:outline-2"
                    >
                      Retry
                    </button>
                  </div>
                ) : timeSummary?.byDay.some((day) => day.activeMinutes > 0) ? (
                  <div className="mt-5 grid h-32 grid-cols-7 items-end gap-2">
                    {timeSummary.byDay.map((day) => {
                      const heightPct =
                        day.activeMinutes > 0
                          ? Math.max(
                              10,
                              Math.round(
                                (day.activeMinutes / maxDayMinutes) * 100,
                              ),
                            )
                          : 4;
                      return (
                        <div
                          key={day.date}
                          className="flex h-full flex-col items-center justify-end gap-2"
                          aria-label={`${formatDate(day.date)}: ${day.activeMinutes} minutes`}
                          title={`${formatDate(day.date)}: ${day.activeMinutes} minutes`}
                        >
                          <div
                            className={`w-full max-w-8 rounded-t-lg ${
                              day.activeMinutes > 0
                                ? "bg-accent"
                                : "bg-surface-soft"
                            }`}
                            style={{ height: `${heightPct}%` }}
                          />
                          <span className="text-[10px] text-ink-muted">
                            {new Date(`${day.date}T12:00:00`).toLocaleDateString(
                              undefined,
                              { weekday: "short" },
                            )}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                ) : timeSummary ? (
                  <p className="mt-5 rounded-2xl bg-surface-soft p-4 text-sm text-ink-secondary">
                    No tracked review time this week yet.
                  </p>
                ) : (
                  <p className="mt-5 text-sm text-ink-muted">
                    Loading tracked review time…
                  </p>
                )}

                <div className="mt-5">
                  <StudyTimerWidget programId={programId} compact />
                </div>
              </article>

              <article className="rounded-[26px] border border-[var(--border-subtle)] bg-surface p-5 shadow-sm sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-extrabold text-ink">
                      Recent exam results
                    </h2>
                    <p className="mt-1 text-sm text-ink-secondary">
                      Completed assessments in your Program
                    </p>
                  </div>
                  <Link
                    href="/mock-exams"
                    className="text-sm font-bold text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    Browse exams
                  </Link>
                </div>
                {progress.recentExams.length === 0 ? (
                  <p className="mt-5 rounded-2xl bg-surface-soft p-4 text-sm text-ink-secondary">
                    Completed exam results will appear here.
                  </p>
                ) : (
                  <div className="mt-4 divide-y divide-[var(--border-subtle)]">
                    {progress.recentExams.slice(0, 4).map((exam) => (
                      <Link
                        key={exam.attemptId}
                        href={`/exams/${exam.attemptId}`}
                        className="flex items-center justify-between gap-4 py-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-ink">
                            <MathText text={exam.examTitle} />
                          </p>
                          <p className="mt-1 text-xs text-ink-muted">
                            {exam.submittedAt
                              ? formatDate(exam.submittedAt)
                              : "Submission date unavailable"}
                          </p>
                        </div>
                        <p className="shrink-0 text-sm font-extrabold text-accent">
                          {exam.score === null
                            ? "Score unavailable"
                            : `${exam.score}/${exam.totalItems} · ${exam.accuracyPct}%`}
                        </p>
                      </Link>
                    ))}
                  </div>
                )}
              </article>
            </section>
          </>
        )}
      </div>
    </WorkspaceShell>
  );
}

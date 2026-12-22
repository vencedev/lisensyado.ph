"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { MathText } from "@/components/content/MathText";
import { StudyTimerWidget } from "@/components/learning/StudyTimerWidget";
import { WorkspaceShell } from "@/components/shell/WorkspaceShell";
import { usePrimaryProgram } from "@/hooks/usePrimaryProgram";
import { api } from "@/lib/api";

function getRecommendationHref(rec: {
  targetType: string;
  targetId: string;
  programId: string;
}): string {
  switch (rec.targetType) {
    case "lesson":
      return `/learn/${rec.programId}?lessonId=${encodeURIComponent(rec.targetId)}`;
    case "flashcards":
      return "/flash-cards";
    case "exam":
      return `/exams/${rec.targetId}`;
    case "subject":
      return `/learn/${rec.programId}`;
    case "practice":
      return "/practice";
    default:
      return "/mock-exams";
  }
}

function formatReasonLabel(code: string): string {
  return code
    .toLowerCase()
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes}m`;
  const hrs = Math.floor(minutes / 60);
  const rem = minutes % 60;
  return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
}

export default function ProgressPage() {
  const queryClient = useQueryClient();
  const { primaryProgram, isLoading: loadingProgram } = usePrimaryProgram();
  const programId = primaryProgram?.programId;

  const { data: progress, isLoading: loadingProgress } = useQuery({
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

  const { data: analytics } = useQuery({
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

  const { data: timeSummary } = useQuery({
    queryKey: ["learning", "time-session", "summary", programId],
    enabled: Boolean(programId),
    queryFn: async () => {
      const res = await api.GET("/learning/time-sessions/summary", {
        params: { query: { programId: programId! } },
      });
      if (res.error) throw new Error("Failed to load study time summary");
      return res.data;
    },
  });

  const dismissMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await api.POST("/progress/recommendations/{id}/dismiss", {
        params: { path: { id } },
      });
      if (res.error) throw new Error("Failed to dismiss recommendation");
      return res.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["analytics", "overview", programId],
      });
    },
  });

  const completeMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await api.POST("/progress/recommendations/{id}/complete", {
        params: { path: { id } },
      });
      if (res.error) throw new Error("Failed to complete recommendation");
      return res.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["analytics", "overview", programId],
      });
    },
  });

  const feedbackMutation = useMutation({
    mutationFn: async ({
      id,
      feedback,
    }: {
      id: string;
      feedback: "useful" | "not_useful";
    }) => {
      const res = await api.POST("/progress/recommendations/{id}/feedback", {
        params: { path: { id } },
        body: { feedback },
      });
      if (res.error) throw new Error("Failed to submit feedback");
      return res.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["analytics", "overview", programId],
      });
    },
  });

  const confidenceBadge =
    analytics?.readiness.confidenceLevel === "high"
      ? "bg-[#E8FFD7] text-[#264D2D] dark:bg-[#1E3B25] dark:text-[#93DA97]"
      : analytics?.readiness.confidenceLevel === "medium"
        ? "bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
        : "bg-[#EEF5EA] text-[#5E7463] dark:bg-[#1F2F23] dark:text-[#9BB59E]";

  const maxDayMinutes = Math.max(
    1,
    ...(timeSummary?.byDay.map((d) => d.activeMinutes) ?? [0]),
  );

  return (
    <WorkspaceShell title="Progress & Analytics">
      <div className="space-y-6">
        {loadingProgram || loadingProgress ? (
          <div className="h-44 animate-pulse rounded-[24px] bg-[#E8FFD7]/60 dark:bg-[#19281D]" />
        ) : !progress ? (
          <div className="rounded-[24px] border border-[#DCEAD5] bg-white p-6 text-sm text-[#5E7463] dark:border-[#273B2B] dark:bg-[#142017] dark:text-[#9BB59E]">
            Complete onboarding to track your subject mastery, study time, and mock exam readiness.
          </div>
        ) : (
          <>
            <StudyTimerWidget programId={programId} />

            {/* Separate Engagement, Coverage, Mastery, Readiness */}
            <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-[24px] border border-[#DCEAD5] bg-white p-5 shadow-sm dark:border-[#273B2B] dark:bg-[#142017]">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-bold tracking-[0.14em] text-[#5E7463] uppercase dark:text-[#9BB59E]">
                    Readiness Estimate
                  </p>
                  {analytics && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${confidenceBadge}`}
                    >
                      {analytics.readiness.confidenceLevel} conf.
                    </span>
                  )}
                </div>
                <p className="mt-2 text-3xl font-extrabold text-[#1E3524] dark:text-[#E8FFD7]">
                  {analytics
                    ? analytics.readiness.readinessScore !== null
                      ? `${analytics.readiness.readinessScore}%`
                      : "—"
                    : `${progress.overallReadinessPct}%`}
                </p>
                <p className="mt-1 text-xs text-[#5E7463] dark:text-[#9BB59E]">
                  {analytics?.readiness.confidenceExplanation ??
                    `${progress.programCode} · ${progress.programName}`}
                </p>
              </div>

              <div className="rounded-[24px] border border-[#DCEAD5] bg-white p-5 shadow-sm dark:border-[#273B2B] dark:bg-[#142017]">
                <p className="text-[11px] font-bold tracking-[0.14em] text-[#5E7463] uppercase dark:text-[#9BB59E]">
                  Coverage
                </p>
                <p className="mt-2 text-3xl font-extrabold text-[#1E3524] dark:text-[#E8FFD7]">
                  {progress.lessonsCompleted} / {progress.lessonsTotal}
                </p>
                <p className="mt-1 text-xs text-[#5E7463] dark:text-[#9BB59E]">
                  Lessons completed · {progress.flashcardsReviewed}/{progress.flashcardsTotal} flashcards
                </p>
              </div>

              <div className="rounded-[24px] border border-[#DCEAD5] bg-white p-5 shadow-sm dark:border-[#273B2B] dark:bg-[#142017]">
                <p className="text-[11px] font-bold tracking-[0.14em] text-[#5E7463] uppercase dark:text-[#9BB59E]">
                  Mastery
                </p>
                <p className="mt-2 text-3xl font-extrabold text-[#1E3524] dark:text-[#E8FFD7]">
                  {progress.averageExamPct !== null ? `${progress.averageExamPct}%` : "—"}
                </p>
                <p className="mt-1 text-xs text-[#5E7463] dark:text-[#9BB59E]">
                  Exam avg ({progress.examsCompleted} completed)
                  {analytics?.readiness.mastery.practiceAveragePct !== null &&
                  analytics?.readiness.mastery.practiceAveragePct !== undefined
                    ? ` · Practice ${analytics.readiness.mastery.practiceAveragePct}%`
                    : ""}
                </p>
              </div>

              <div className="rounded-[24px] border border-[#DCEAD5] bg-white p-5 shadow-sm dark:border-[#273B2B] dark:bg-[#142017]">
                <p className="text-[11px] font-bold tracking-[0.14em] text-[#5E7463] uppercase dark:text-[#9BB59E]">
                  Engagement (7d)
                </p>
                <p className="mt-2 text-3xl font-extrabold text-[#1E3524] dark:text-[#E8FFD7]">
                  {formatMinutes(timeSummary?.weekActiveMinutes ?? 0)}
                </p>
                <p className="mt-1 text-xs text-[#5E7463] dark:text-[#9BB59E]">
                  Today: {formatMinutes(timeSummary?.todayActiveMinutes ?? 0)} · Streak: {progress.streakCount}d
                </p>
              </div>
            </section>

            {analytics?.readiness.disclaimer && (
              <p className="px-1 text-[11px] text-[#5E7463] dark:text-[#9BB59E]">
                {analytics.readiness.disclaimer} Study time reflects engagement and consistency, not mastery.
              </p>
            )}

            {/* Personalized Recommendations */}
            {analytics && analytics.recommendations.length > 0 && (
              <section className="rounded-[24px] border border-[#DCEAD5] bg-white p-6 shadow-sm dark:border-[#273B2B] dark:bg-[#142017]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-[#1E3524] dark:text-[#E8FFD7]">
                    Recommended Next Actions
                  </h2>
                  <span className="text-[11px] font-semibold text-[#5E7463] dark:text-[#9BB59E]">
                    Rules v{analytics.readiness.algorithmVersion}
                  </span>
                </div>
                <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
                  {analytics.recommendations.map((rec) => (
                    <div
                      key={rec.id}
                      className="flex flex-col justify-between rounded-2xl border border-[#DCEAD5] bg-[#F7FCF4] p-4 dark:border-[#273B2B] dark:bg-[#19281D]"
                    >
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="rounded-full bg-[#E8FFD7] px-2.5 py-0.5 text-[10px] font-bold text-[#264D2D] uppercase dark:bg-[#1E3B25] dark:text-[#93DA97]">
                            {formatReasonLabel(rec.reasonCode)}
                          </span>
                          <span className="text-[10px] font-semibold text-[#5E7463] uppercase dark:text-[#9BB59E]">
                            {rec.recommendationType.replace("_", " ")}
                          </span>
                        </div>
                        <h3 className="mt-2 text-sm font-bold text-[#1E3524] dark:text-[#E8FFD7]">
                          <MathText text={rec.title} />
                        </h3>
                        <p className="mt-1 text-xs text-[#5E7463] dark:text-[#9BB59E]">
                          <MathText text={rec.description} />
                        </p>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pt-2">
                        <Link
                          href={getRecommendationHref(rec)}
                          className="rounded-xl bg-[#3E5F44] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-[#2F4A34] dark:bg-[#93DA97] dark:text-[#142017]"
                        >
                          Open activity
                        </Link>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              feedbackMutation.mutate({
                                id: rec.id,
                                feedback: "useful",
                              })
                            }
                            className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                              rec.feedback === "useful"
                                ? "bg-[#3E5F44] text-white dark:bg-[#93DA97] dark:text-[#142017]"
                                : "border border-[#DCEAD5] text-[#5E7463] hover:bg-white dark:border-[#273B2B] dark:text-[#9BB59E]"
                            }`}
                          >
                            Useful
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              feedbackMutation.mutate({
                                id: rec.id,
                                feedback: "not_useful",
                              })
                            }
                            className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                              rec.feedback === "not_useful"
                                ? "bg-amber-600 text-white"
                                : "border border-[#DCEAD5] text-[#5E7463] hover:bg-white dark:border-[#273B2B] dark:text-[#9BB59E]"
                            }`}
                          >
                            Not useful
                          </button>
                          <button
                            type="button"
                            onClick={() => completeMutation.mutate(rec.id)}
                            className="rounded-lg border border-[#DCEAD5] px-2 py-1 text-[11px] font-semibold text-[#3E5F44] hover:bg-white dark:border-[#273B2B] dark:text-[#93DA97]"
                          >
                            Done
                          </button>
                          <button
                            type="button"
                            onClick={() => dismissMutation.mutate(rec.id)}
                            className="rounded-lg px-2 py-1 text-[11px] font-semibold text-[#5E7463] hover:text-red-600 dark:text-[#9BB59E]"
                          >
                            Dismiss
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Study Time Breakdown */}
            {timeSummary && (
              <section className="rounded-[24px] border border-[#DCEAD5] bg-white p-6 shadow-sm dark:border-[#273B2B] dark:bg-[#142017]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-[#1E3524] dark:text-[#E8FFD7]">
                    Daily Study Time (Last 7 Days)
                  </h2>
                  <p className="text-xs text-[#5E7463] dark:text-[#9BB59E]">
                    {timeSummary.totalSessions} session{timeSummary.totalSessions === 1 ? "" : "s"} · Avg {formatMinutes(timeSummary.averageSessionMinutes)}
                  </p>
                </div>

                <div className="mt-4 grid grid-cols-7 gap-2 items-end h-28">
                  {timeSummary.byDay.map((day) => {
                    const heightPct =
                      day.activeMinutes > 0
                        ? Math.max(12, Math.round((day.activeMinutes / maxDayMinutes) * 100))
                        : 4;
                    return (
                      <div key={day.date} className="flex flex-col items-center gap-1 h-full justify-end">
                        <span className="text-[10px] font-semibold text-[#5E7463] dark:text-[#9BB59E]">
                          {day.activeMinutes > 0 ? `${day.activeMinutes}m` : ""}
                        </span>
                        <div
                          className={`w-full max-w-[36px] rounded-t-lg transition-all ${
                            day.activeMinutes > 0
                              ? "bg-[#3E5F44] dark:bg-[#93DA97]"
                              : "bg-[#E8FFD7] dark:bg-[#1E3122]"
                          }`}
                          style={{ height: `${heightPct}%` }}
                          title={`${day.date}: ${day.activeMinutes} min`}
                        />
                        <span className="text-[10px] text-[#5E7463] dark:text-[#9BB59E]">
                          {day.date.slice(5)}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {timeSummary.byActivityType.length > 0 && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {timeSummary.byActivityType.map((item) => (
                      <span
                        key={item.activityType}
                        className="rounded-full bg-[#F7FCF4] border border-[#DCEAD5] px-3 py-1 text-xs font-semibold text-[#1E3524] dark:border-[#273B2B] dark:bg-[#19281D] dark:text-[#E8FFD7]"
                      >
                        {item.activityType}: {formatMinutes(item.activeMinutes)}
                      </span>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* Subject Mastery Breakdown */}
            <section className="rounded-[24px] border border-[#DCEAD5] bg-white p-6 shadow-sm dark:border-[#273B2B] dark:bg-[#142017]">
              <h2 className="text-base font-bold text-[#1E3524] dark:text-[#E8FFD7]">
                Subject Coverage & Mastery Breakdown
              </h2>
              <div className="mt-4 space-y-4">
                {progress.subjects.map((sub) => (
                  <div key={sub.subjectCode} className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                      <div>
                        <span className="font-bold text-[#1E3524] dark:text-[#E8FFD7]">
                          {sub.subjectCode}
                        </span>{" "}
                        <span className="text-[#5E7463] dark:text-[#9BB59E]">
                          {sub.subjectName}
                        </span>
                      </div>
                      <span className="text-xs font-semibold text-[#3E5F44] dark:text-[#93DA97]">
                        {sub.masteryPct}% · {sub.lessonsCompleted}/{sub.lessonsTotal} lessons ·{" "}
                        {sub.flashcardsReviewed}/{sub.flashcardsTotal} cards
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#E8FFD7] dark:bg-[#1E3122]">
                      <div
                        className="h-full rounded-full bg-[#3E5F44] transition-all duration-500 dark:bg-[#93DA97]"
                        style={{ width: `${sub.masteryPct}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Recent Mock Exam Scores */}
            <section className="rounded-[24px] border border-[#DCEAD5] bg-white p-6 shadow-sm dark:border-[#273B2B] dark:bg-[#142017]">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-base font-bold text-[#1E3524] dark:text-[#E8FFD7]">
                  Recent Mock Exam Scores
                </h2>
                <Link
                  href="/mock-exams"
                  className="text-xs font-semibold text-[#3E5F44] hover:underline dark:text-[#93DA97]"
                >
                  Take a mock exam
                </Link>
              </div>
              {progress.recentExams.length === 0 ? (
                <p className="mt-3 text-sm text-[#5E7463] dark:text-[#9BB59E]">
                  No completed mock exams yet.
                </p>
              ) : (
                <div className="mt-4 divide-y divide-[#EEF5EA] dark:divide-[#273B2B]">
                  {progress.recentExams.map((exam) => (
                    <Link
                      key={exam.attemptId}
                      href={`/exams/${exam.attemptId}`}
                      className="flex items-center justify-between gap-4 py-3 transition hover:opacity-80"
                    >
                      <div>
                        <p className="text-sm font-semibold text-[#1E3524] dark:text-[#E8FFD7]">
                          <MathText text={exam.examTitle} />
                        </p>
                        <p className="text-xs text-[#5E7463] dark:text-[#9BB59E]">
                          {exam.status.toUpperCase()} ·{" "}
                          {exam.submittedAt
                            ? new Date(exam.submittedAt).toLocaleDateString()
                            : "—"}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-bold text-[#3E5F44] dark:text-[#93DA97]">
                          {exam.score ?? 0} / {exam.totalItems} ({exam.accuracyPct}%)
                        </p>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </WorkspaceShell>
  );
}

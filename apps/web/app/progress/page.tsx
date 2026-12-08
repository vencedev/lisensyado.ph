"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { WorkspaceShell } from "@/components/shell/WorkspaceShell";
import { usePrimaryProgram } from "@/hooks/usePrimaryProgram";
import { api } from "@/lib/api";

export default function ProgressPage() {
  const { primaryProgram, isLoading: loadingProgram } = usePrimaryProgram();

  const { data: progress, isLoading: loadingProgress } = useQuery({
    queryKey: ["progress", primaryProgram?.programId],
    enabled: Boolean(primaryProgram?.programId),
    queryFn: async () => {
      const res = await api.GET("/progress/programs/{programId}", {
        params: { path: { programId: primaryProgram!.programId } },
      });
      if (res.error) throw new Error("Failed to load progress");
      return res.data;
    },
  });

  return (
    <WorkspaceShell title="Progress & Mastery">
      <div className="space-y-6">
        {loadingProgram || loadingProgress ? (
          <div className="h-44 animate-pulse rounded-[24px] bg-[#E8FFD7]/60 dark:bg-[#19281D]" />
        ) : !progress ? (
          <div className="rounded-[24px] border border-[#DCEAD5] bg-white p-6 text-sm text-[#5E7463] dark:border-[#273B2B] dark:bg-[#142017] dark:text-[#9BB59E]">
            Complete onboarding to track your subject mastery and mock exam readiness.
          </div>
        ) : (
          <>
            <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-[24px] border border-[#DCEAD5] bg-white p-5 shadow-sm dark:border-[#273B2B] dark:bg-[#142017]">
                <p className="text-[11px] font-bold tracking-[0.14em] text-[#5E7463] uppercase dark:text-[#9BB59E]">
                  Overall Readiness
                </p>
                <p className="mt-2 text-3xl font-extrabold text-[#1E3524] dark:text-[#E8FFD7]">
                  {progress.overallReadinessPct}%
                </p>
                <p className="mt-1 text-xs text-[#5E7463] dark:text-[#9BB59E]">
                  {progress.programCode} · {progress.programName}
                </p>
              </div>

              <div className="rounded-[24px] border border-[#DCEAD5] bg-white p-5 shadow-sm dark:border-[#273B2B] dark:bg-[#142017]">
                <p className="text-[11px] font-bold tracking-[0.14em] text-[#5E7463] uppercase dark:text-[#9BB59E]">
                  Lessons Completed
                </p>
                <p className="mt-2 text-3xl font-extrabold text-[#1E3524] dark:text-[#E8FFD7]">
                  {progress.lessonsCompleted} / {progress.lessonsTotal}
                </p>
                <p className="mt-1 text-xs text-[#5E7463] dark:text-[#9BB59E]">
                  Across {progress.subjects.length} board subjects
                </p>
              </div>

              <div className="rounded-[24px] border border-[#DCEAD5] bg-white p-5 shadow-sm dark:border-[#273B2B] dark:bg-[#142017]">
                <p className="text-[11px] font-bold tracking-[0.14em] text-[#5E7463] uppercase dark:text-[#9BB59E]">
                  Flashcards Reviewed
                </p>
                <p className="mt-2 text-3xl font-extrabold text-[#1E3524] dark:text-[#E8FFD7]">
                  {progress.flashcardsReviewed} / {progress.flashcardsTotal}
                </p>
                <p className="mt-1 text-xs text-[#5E7463] dark:text-[#9BB59E]">
                  Current streak: {progress.streakCount} day{progress.streakCount === 1 ? "" : "s"}
                </p>
              </div>

              <div className="rounded-[24px] border border-[#DCEAD5] bg-white p-5 shadow-sm dark:border-[#273B2B] dark:bg-[#142017]">
                <p className="text-[11px] font-bold tracking-[0.14em] text-[#5E7463] uppercase dark:text-[#9BB59E]">
                  Mock Exam Average
                </p>
                <p className="mt-2 text-3xl font-extrabold text-[#1E3524] dark:text-[#E8FFD7]">
                  {progress.averageExamPct !== null ? `${progress.averageExamPct}%` : "—"}
                </p>
                <p className="mt-1 text-xs text-[#5E7463] dark:text-[#9BB59E]">
                  {progress.examsCompleted} completed attempt{progress.examsCompleted === 1 ? "" : "s"}
                </p>
              </div>
            </section>

            <section className="rounded-[24px] border border-[#DCEAD5] bg-white p-6 shadow-sm dark:border-[#273B2B] dark:bg-[#142017]">
              <h2 className="text-base font-bold text-[#1E3524] dark:text-[#E8FFD7]">
                Subject Mastery Breakdown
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
                          {exam.examTitle}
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

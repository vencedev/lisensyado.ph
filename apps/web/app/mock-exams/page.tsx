"use client";

import { TaskXp } from "@/components/profile/SeasonXp";
import { useMutation, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { MathText } from "@/components/content/MathText";
import { ExamRequirementsCard } from "@/components/exams/ExamRequirementsCard";
import { WorkspaceShell } from "@/components/shell/WorkspaceShell";
import { usePrimaryProgram } from "@/hooks/usePrimaryProgram";
import { api } from "@/lib/api";

export default function MockExamsPage() {
  const router = useRouter();
  const [isRequirementsOpen, setIsRequirementsOpen] = useState(false);
  const { programId, isLoading: progLoading } = usePrimaryProgram();

  const { data: programs = [] } = useQuery({
    queryKey: ["programs"],
    queryFn: async () => {
      const res = await api.GET("/programs");
      if (res.error) return [];
      return res.data ?? [];
    },
  });
  const activeProgram = programs.find((p) => p.id === programId) ?? null;
  const hasExamDetails = Boolean(
    activeProgram?.examProgram ||
      activeProgram?.examGuidelines ||
      activeProgram?.examCoverage,
  );

  const { data: examsData, isLoading } = useQuery({
    queryKey: ["exams", "program", programId],
    enabled: Boolean(programId),
    queryFn: async () => {
      const res = await api.GET("/exams/programs/{programId}", {
        params: { path: { programId } },
      });
      if (res.error) throw new Error("Unable to load exams");
      return res.data;
    },
  });

  const startExam = useMutation({
    mutationFn: async (examId: string) => {
      const res = await api.POST("/exams/{examId}/attempts", {
        params: { path: { examId } },
      });
      if (res.error || !res.data) throw new Error("Unable to start exam");
      return res.data;
    },
    onSuccess: (attempt) => {
      router.push(`/exams/${attempt.id}`);
    },
  });

  useEffect(() => {
    if (!isRequirementsOpen) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setIsRequirementsOpen(false);
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isRequirementsOpen]);

  return (
    <WorkspaceShell title="Mock Exams">
      <div className="rounded-3xl bg-surface border border-[var(--border-subtle)] p-6 shadow-sm space-y-6">
        <h2 className="text-xl font-bold text-ink">Formal Mock Exams</h2>

        {activeProgram && hasExamDetails && (
          <button
            type="button"
            aria-haspopup="dialog"
            aria-expanded={isRequirementsOpen}
            onClick={() => setIsRequirementsOpen(true)}
            className="flex w-full flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-canvas p-4 text-left hover:border-accent cursor-pointer"
          >
            <span>
              <span className="block text-xs font-extrabold uppercase tracking-wider text-accent">
                Exam Requirements &amp; Coverage
              </span>
              <span className="mt-1 block text-sm text-ink-secondary">
                View exam requirements, coverage, schedule, and allowed
                calculators.
              </span>
            </span>
            <span className="text-xs font-bold text-accent">View details →</span>
          </button>
        )}

        {activeProgram && hasExamDetails && isRequirementsOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-5"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) {
                setIsRequirementsOpen(false);
              }
            }}
          >
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby="exam-requirements-dialog-title"
              className="max-h-[90vh] w-full max-w-5xl overflow-y-auto rounded-3xl border border-[var(--border-subtle)] bg-surface p-4 shadow-2xl sm:p-6"
            >
              <header className="mb-4 flex items-center justify-between gap-4">
                <h2
                  id="exam-requirements-dialog-title"
                  className="font-display text-lg font-bold text-ink"
                >
                  Exam Requirements &amp; Coverage
                </h2>
                <button
                  type="button"
                  autoFocus
                  onClick={() => setIsRequirementsOpen(false)}
                  className="shrink-0 rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-xs font-semibold text-ink-secondary hover:bg-surface-soft cursor-pointer"
                >
                  Close
                </button>
              </header>
              <ExamRequirementsCard
                examGuidelines={activeProgram.examGuidelines}
                examCoverage={activeProgram.examCoverage}
                examProgram={activeProgram.examProgram}
              />
            </section>
          </div>
        )}

        {(progLoading || isLoading) && (
          <p className="text-sm text-ink-secondary">Loading exams...</p>
        )}

        {examsData && (
          <>
            <div className="space-y-3">
              {examsData.exams.map((exam) => (
                <div
                  key={exam.id}
                  className="rounded-2xl border border-[var(--border-subtle)] bg-canvas p-5 flex flex-wrap items-center justify-between gap-4"
                >
                  <div>
                    <span className="text-xs font-semibold text-accent">
                      {exam.examType === "readiness_check"
                        ? "Readiness Check · "
                        : ""}
                      {exam.durationMinutes} min
                      {exam.isFreePreview ? " · Free Preview" : " · Subscription"}
                    </span>
                    <h3 className="mt-1 text-base font-bold text-ink">
                      <MathText text={exam.title} />
                    </h3>
                    <TaskXp kind="mock_exam" id={exam.id} />
                    <p className="mt-1 text-xs text-ink-secondary">
                      <MathText text={exam.description} />
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={startExam.isPending}
                    onClick={() => startExam.mutate(exam.id)}
                    className="rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
                  >
                    {startExam.isPending
                      ? "Starting..."
                      : exam.examType === "readiness_check"
                        ? "Start readiness check"
                        : "Start formal exam"}
                  </button>
                </div>
              ))}
            </div>

            {examsData.recentAttempts.length > 0 && (
              <div className="space-y-2 border-t border-[var(--border-subtle)] pt-4">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Recent attempts
                </h3>
                {examsData.recentAttempts.map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-canvas px-4 py-2.5 text-xs"
                  >
                    <span className="text-ink">
                      <MathText text={a.examTitle} /> · <strong>{a.status}</strong>
                      {a.score !== null ? ` (${a.score}/${a.totalItems})` : ""}
                    </span>
                    <Link
                      href={`/exams/${a.id}`}
                      className="font-semibold text-accent hover:underline"
                    >
                      {a.status === "in_progress" ? "Resume" : "View result"}
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </WorkspaceShell>
  );
}

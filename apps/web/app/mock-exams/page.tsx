"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MathText } from "@/components/content/MathText";
import { ExamRequirementsCard } from "@/components/exams/ExamRequirementsCard";
import { WorkspaceShell } from "@/components/shell/WorkspaceShell";
import { usePrimaryProgram } from "@/hooks/usePrimaryProgram";
import { api } from "@/lib/api";

export default function MockExamsPage() {
  const router = useRouter();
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

  return (
    <WorkspaceShell title="Mock Exams">
      <div className="rounded-3xl bg-surface border border-[var(--border-subtle)] p-6 shadow-sm space-y-6">
        <h2 className="text-xl font-bold text-ink">Formal Mock Exams</h2>

        {activeProgram && (
          <ExamRequirementsCard
            examGuidelines={activeProgram.examGuidelines}
            examCoverage={activeProgram.examCoverage}
            examProgram={activeProgram.examProgram}
          />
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
                      {exam.durationMinutes} min
                      {exam.isFreePreview ? " · Free Preview" : " · Subscription"}
                    </span>
                    <h3 className="mt-1 text-base font-bold text-ink">
                      <MathText text={exam.title} />
                    </h3>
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
                    {startExam.isPending ? "Starting..." : "Start formal exam"}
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

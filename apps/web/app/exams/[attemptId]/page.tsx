"use client";

import { TaskXp } from "@/components/profile/SeasonXp";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AlarmCheckIcon } from "pulsoicon-react";
import { Suspense, useEffect, useState } from "react";
import { DetailedSolutionCard } from "@/components/content/DetailedSolutionCard";
import { MathText } from "@/components/content/MathText";
import { WorkspaceShell } from "@/components/shell/WorkspaceShell";
import { api } from "@/lib/api";

type SaveState = "idle" | "saving" | "saved" | "error";

function formatRemaining(expiresAt: string, nowMs: number): string {
  const diffSec = Math.max(
    0,
    Math.floor((new Date(expiresAt).getTime() - nowMs) / 1000),
  );
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function ExamAttemptInner() {
  const { attemptId } = useParams<{ attemptId: string }>();
  const queryClient = useQueryClient();
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [saveStates, setSaveStates] = useState<Record<string, SaveState>>({});

  const { data: attempt, isLoading, isError } = useQuery({
    queryKey: ["exams", "attempt", attemptId],
    queryFn: async () => {
      const res = await api.GET("/exams/attempts/{attemptId}", {
        params: { path: { attemptId } },
      });
      if (res.error || !res.data) throw new Error("Unable to load exam attempt");
      return res.data;
    },
  });

  const { data: diagnostic } = useQuery({
    queryKey: ["exams", "attempt", attemptId, "diagnostic"],
    enabled: Boolean(attempt && attempt.status !== "in_progress"),
    queryFn: async () => {
      const res = await api.GET("/exams/attempts/{attemptId}/diagnostic", {
        params: { path: { attemptId } },
      });
      if (res.error) return null;
      return res.data ?? null;
    },
  });

  useEffect(() => {
    if (attempt?.status !== "in_progress") return;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [attempt?.status]);

  const saveAnswer = useMutation({
    mutationFn: async ({
      questionId,
      answer,
    }: {
      questionId: string;
      answer: string;
    }) => {
      setSaveStates((prev) => ({ ...prev, [questionId]: "saving" }));
      const res = await api.PUT("/exams/attempts/{attemptId}/answers", {
        params: { path: { attemptId } },
        body: { questionId, answer },
      });
      if (res.error) throw new Error("Save failed");
      return questionId;
    },
    onSuccess: (questionId) => {
      setSaveStates((prev) => ({ ...prev, [questionId]: "saved" }));
    },
    onError: (_err, vars) => {
      setSaveStates((prev) => ({ ...prev, [vars.questionId]: "error" }));
    },
  });

  const submitExam = useMutation({
    mutationFn: async () => {
      const res = await api.POST("/exams/attempts/{attemptId}/submit", {
        params: { path: { attemptId } },
      });
      if (res.error || !res.data) throw new Error("Submit failed");
      return res.data;
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(["exams", "attempt", attemptId], updated);
    },
  });

  return (
    <WorkspaceShell
      title={attempt?.examTitle ?? "Formal Exam"}
      headerRight={
        <Link href="/" className="text-xs font-semibold text-accent hover:underline">
          ← Programs
        </Link>
      }
    >
      <div className="rounded-3xl bg-surface border border-[var(--border-subtle)] p-6 shadow-sm space-y-6">
        {isLoading && (
          <p className="text-sm text-ink-secondary">Loading formal exam...</p>
        )}
        {isError && (
          <p className="text-sm text-red-700">
            Unable to load exam attempt. Please sign in and try again.
          </p>
        )}

        {attempt && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-soft px-3 py-1 text-xs font-semibold text-accent">
                  <AlarmCheckIcon size={14} />
                  {attempt.status === "in_progress"
                    ? `Time left: ${formatRemaining(attempt.expiresAt, nowMs)}`
                    : `Status: ${attempt.status}`}
                </span>
                <TaskXp kind="mock_exam" id={attempt.examId} count={attempt.totalItems} finished={attempt.status !== "in_progress"} />
                {attempt.status !== "in_progress" && attempt.score !== null && (
                  <span className="text-sm font-bold text-ink">
                    Score: {attempt.score} / {attempt.totalItems}
                  </span>
                )}
              </div>

              {attempt.status === "in_progress" && (
                <button
                  type="button"
                  disabled={submitExam.isPending}
                  onClick={() => submitExam.mutate()}
                  className="rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
                >
                  {submitExam.isPending ? "Submitting..." : "Submit formal exam"}
                </button>
              )}
            </div>

            {submitExam.isError && (
              <p role="alert" className="text-xs text-red-700">
                Submit failed. Your saved answers are safe—please retry.
              </p>
            )}

            {attempt.status !== "in_progress" &&
              attempt.subjectBreakdown.length > 0 && (
                <div className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-3">
                    {attempt.subjectBreakdown.map((sb) => {
                      const diag = diagnostic?.subjects.find(
                        (s) => s.subjectCode === sb.subjectCode,
                      );
                      const bandLabel =
                        diag?.band === "strong"
                          ? "Strong"
                          : diag?.band === "developing"
                            ? "Developing"
                            : diag?.band === "needs_review"
                              ? "Needs review"
                              : diag?.band === "not_enough_data"
                                ? "Not enough data"
                                : null;
                      return (
                        <div
                          key={sb.subjectCode}
                          className="rounded-2xl border border-[var(--border-subtle)] bg-canvas p-4"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-accent">
                              {sb.subjectCode}
                            </span>
                            {bandLabel && (
                              <span className="rounded-full bg-surface-soft px-2 py-0.5 text-[10px] font-bold text-ink-secondary">
                                {bandLabel}
                              </span>
                            )}
                          </div>
                          <div className="mt-1 text-base font-bold text-ink">
                            {sb.correct} / {sb.total}
                            {diag ? ` (${diag.accuracyPct}%)` : ""}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  {diagnostic?.examType === "readiness_check" && (
                    <p className="text-[11px] text-ink-muted">
                      {diagnostic.disclaimer} (Scoring v{diagnostic.scoringVersion})
                    </p>
                  )}
                </div>
              )}

            <div className="space-y-4">
              {attempt.items.map((item, idx) => {
                const value =
                  drafts[item.questionId] ?? item.selectedAnswer ?? "";
                const state = saveStates[item.questionId] ?? "idle";
                const locked = attempt.status !== "in_progress";

                return (
                  <div
                    key={item.questionId}
                    className="rounded-2xl border border-[var(--border-subtle)] bg-canvas p-5 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-accent">
                        Item {idx + 1} · {item.subjectCode} ·{" "}
                        {item.type.toUpperCase()}
                      </span>
                      {!locked && state !== "idle" && (
                        <span
                          className={
                            state === "error"
                              ? "text-red-700 font-semibold"
                              : "text-ink-muted"
                          }
                        >
                          {state === "saving"
                            ? "Saving..."
                            : state === "saved"
                              ? "Saved"
                              : "Save failed — retry"}
                        </span>
                      )}
                    </div>

                    <p className="text-sm font-medium text-ink">
                      <MathText text={item.prompt} />
                    </p>

                    {item.diagramSvg && (
                      <div
                        className="question-diagram rounded-xl border border-[var(--border-subtle)] bg-surface p-3 [&>svg]:mx-auto [&>svg]:max-w-full"
                        dangerouslySetInnerHTML={{ __html: item.diagramSvg }}
                      />
                    )}

                    {item.type === "mcq" ? (
                      <div className="grid gap-2 sm:grid-cols-2">
                        {item.choices.map((choice) => (
                          <button
                            key={choice}
                            type="button"
                            disabled={locked}
                            onClick={() => {
                              setDrafts((prev) => ({
                                ...prev,
                                [item.questionId]: choice,
                              }));
                              saveAnswer.mutate({
                                questionId: item.questionId,
                                answer: choice,
                              });
                            }}
                            className={`rounded-xl border px-3 py-2 text-left text-xs font-medium ${
                              value === choice
                                ? "border-accent bg-surface-soft text-ink"
                                : "border-[var(--border-subtle)] bg-surface text-ink-secondary"
                            } ${locked ? "opacity-80" : "cursor-pointer"}`}
                          >
                            <MathText text={choice} />
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          disabled={locked}
                          placeholder="Enter numerical answer"
                          value={value}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [item.questionId]: e.target.value,
                            }))
                          }
                          className="w-full max-w-xs rounded-xl border border-[var(--border-subtle)] bg-surface px-3 py-2 text-sm text-ink"
                        />
                        {!locked && (
                          <button
                            type="button"
                            disabled={!value}
                            onClick={() =>
                              saveAnswer.mutate({
                                questionId: item.questionId,
                                answer: value,
                              })
                            }
                            className="rounded-xl border border-[var(--border-subtle)] bg-surface px-3 py-2 text-xs font-semibold text-ink hover:bg-surface-soft cursor-pointer"
                          >
                            Save answer
                          </button>
                        )}
                      </div>
                    )}

                    {locked && item.correctAnswer !== null && (
                      <div className="space-y-2">
                        <p
                          className={`text-xs font-medium ${
                            item.isCorrect ? "text-accent" : "text-red-700"
                          }`}
                        >
                          {item.isCorrect
                            ? "Correct"
                            : (
                              <>
                                Incorrect · Answer:{" "}
                                <MathText text={item.correctAnswer ?? ""} />
                              </>
                            )}
                        </p>
                        <DetailedSolutionCard
                          correctAnswer={item.correctAnswer}
                          explanation={item.explanation}
                          detailedSolution={item.detailedSolution}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </WorkspaceShell>
  );
}

export default function ExamAttemptPage() {
  return (
    <Suspense fallback={null}>
      <ExamAttemptInner />
    </Suspense>
  );
}

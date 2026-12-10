"use client";

import { useMutation } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { MathText } from "@/components/content/MathText";
import { WorkspaceShell } from "@/components/shell/WorkspaceShell";
import { usePrimaryProgram } from "@/hooks/usePrimaryProgram";
import { api } from "@/lib/api";

export default function PracticePage() {
  const { overview, isLoading, isError } = usePrimaryProgram();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [results, setResults] = useState<
    Record<
      string,
      { correct: boolean; correctAnswer: string; explanation: string }
    >
  >({});

  const checkPractice = useMutation({
    mutationFn: async ({
      questionId,
      answer,
    }: {
      questionId: string;
      answer: string;
    }) => {
      const res = await api.POST("/learning/practice/check", {
        body: { questionId, answer },
      });
      if (res.error || !res.data) throw new Error("Check failed");
      return { questionId, result: res.data };
    },
    onSuccess: ({ questionId, result }) => {
      setResults((prev) => ({ ...prev, [questionId]: result }));
    },
  });

  return (
    <WorkspaceShell title="Practice Center">
      <div className="rounded-3xl bg-surface border border-[var(--border-subtle)] p-6 shadow-sm space-y-5">
        <h2 className="text-xl font-bold text-ink">Practice Drills</h2>

        {isLoading && (
          <p className="text-sm text-ink-secondary">Loading practice...</p>
        )}
        {isError && (
          <p className="text-sm text-red-700">
            Please{" "}
            <Link href="/login" className="underline font-semibold">
              sign in
            </Link>{" "}
            to access practice drills.
          </p>
        )}

        {overview && (
          <div className="space-y-4">
            {overview.practiceQuestions.map((q, idx) => {
              const res = results[q.id];
              return (
                <div
                  key={q.id}
                  className="rounded-2xl border border-[var(--border-subtle)] bg-canvas p-5 space-y-3"
                >
                  <div className="text-xs font-semibold text-accent">
                    Q{idx + 1} · {q.subjectCode} · {q.type.toUpperCase()}
                  </div>
                  <p className="text-sm font-medium text-ink">
                    <MathText text={q.prompt} />
                  </p>
                  {q.type === "mcq" ? (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {q.choices.map((choice) => (
                        <button
                          key={choice}
                          type="button"
                          onClick={() =>
                            setAnswers((prev) => ({ ...prev, [q.id]: choice }))
                          }
                          className={`rounded-xl border px-3 py-2 text-left text-xs font-medium cursor-pointer ${
                            answers[q.id] === choice
                              ? "border-accent bg-surface-soft text-ink"
                              : "border-[var(--border-subtle)] bg-surface text-ink-secondary"
                          }`}
                        >
                          <MathText text={choice} />
                        </button>
                      ))}
                    </div>
                  ) : (
                    <input
                      type="text"
                      placeholder="Enter numerical answer"
                      value={answers[q.id] ?? ""}
                      onChange={(e) =>
                        setAnswers((prev) => ({
                          ...prev,
                          [q.id]: e.target.value,
                        }))
                      }
                      className="w-full max-w-xs rounded-xl border border-[var(--border-subtle)] bg-surface px-3 py-2 text-sm text-ink"
                    />
                  )}
                  <button
                    type="button"
                    disabled={!answers[q.id] || checkPractice.isPending}
                    onClick={() =>
                      checkPractice.mutate({
                        questionId: q.id,
                        answer: answers[q.id] ?? "",
                      })
                    }
                    className="rounded-xl bg-accent px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
                  >
                    Check answer
                  </button>
                  {res && (
                    <p
                      className={`text-xs font-medium ${
                        res.correct ? "text-accent" : "text-red-700"
                      }`}
                    >
                      {res.correct ? (
                        "Correct!"
                      ) : (
                        <>
                          Answer: <MathText text={res.correctAnswer} />.
                        </>
                      )}{" "}
                      <MathText text={res.explanation} />
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </WorkspaceShell>
  );
}

"use client";

import { TaskXp } from "@/components/profile/SeasonXp";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { MathText } from "@/components/content/MathText";
import { FlashCardsDeck } from "@/components/learning/FlashCardsDeck";
import { SubjectsLessonsView } from "@/components/learning/SubjectsLessonsView";
import { WorkspaceShell } from "@/components/shell/WorkspaceShell";
import { api } from "@/lib/api";

type Tab = "lessons" | "practice" | "flashcards" | "exams";

function LearnProgramInner() {
  const { programId } = useParams<{ programId: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const initialTab = (searchParams.get("tab") as Tab | null) ?? "lessons";
  const [tabOverride, setTabOverride] = useState<Tab | null>(null);
  const tab: Tab = tabOverride ?? (["lessons", "practice", "flashcards", "exams"].includes(initialTab) ? initialTab : "lessons");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [results, setResults] = useState<
    Record<string, { correct: boolean; correctAnswer: string; explanation: string }>
  >({});

  const { data, isLoading, isError } = useQuery({
    queryKey: ["learning", "overview", programId],
    queryFn: async () => {
      const res = await api.GET("/learning/programs/{programId}/overview", {
        params: { path: { programId } },
      });
      if (res.error || !res.data) throw new Error("Sign in to access program learning");
      return res.data;
    },
  });

  const completeLesson = useMutation({
    mutationFn: async (lessonId: string) => {
      const res = await api.POST("/learning/lessons/{lessonId}/complete", {
        params: { path: { lessonId } },
      });
      if (res.error) throw new Error("Failed to mark lesson complete");
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["learning", "overview", programId],
      });
    },
  });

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

  const reviewFlashcard = useMutation({
    mutationFn: async ({
      flashcardId,
      rating,
    }: {
      flashcardId: string;
      rating: "again" | "hard" | "good" | "easy";
    }) => {
      const res = await api.POST("/learning/flashcards/{flashcardId}/review", {
        params: { path: { flashcardId } },
        body: { rating },
      });
      if (res.error) throw new Error("Failed to save review");
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["learning", "overview", programId],
      });
    },
  });

  const { data: examsData } = useQuery({
    queryKey: ["exams", "program", programId],
    enabled: tab === "exams",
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
    <WorkspaceShell
      xpProgramId={programId}
      title="Free-Preview Review"
      headerRight={
        <Link
          href="/"
          className="text-xs font-semibold text-accent hover:underline"
        >
          ← Back to Programs
        </Link>
      }
    >
      <div className="rounded-3xl bg-surface border border-[var(--border-subtle)] p-6 shadow-sm">
        <div className="flex gap-2 border-b border-[var(--border-subtle)] pb-4">
          {(["lessons", "practice", "flashcards", "exams"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTabOverride(t)}
              className={`rounded-xl px-4 py-2 text-xs font-semibold capitalize cursor-pointer transition ${
                tab === t
                  ? "bg-accent text-white"
                  : "bg-canvas text-ink-secondary hover:bg-surface-soft"
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        {isLoading && (
          <p className="mt-6 text-sm text-ink-secondary">Loading review content...</p>
        )}
        {isError && (
          <p className="mt-6 text-sm text-red-700">
            Please{" "}
            <Link href="/login" className="underline font-semibold">
              sign in
            </Link>{" "}
            to access free-preview lessons, practice, and flashcards.
          </p>
        )}

        {data && tab === "lessons" && (
          <SubjectsLessonsView
            lessons={data.lessons}
            topics={data.topics}
            isPending={completeLesson.isPending}
            onComplete={(lessonId) => completeLesson.mutate(lessonId)}
            programId={programId}
          />
        )}

        {data && tab === "practice" && (
          <div className="mt-6 space-y-5">
            {data.practiceQuestions.map((q, idx) => {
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
                        setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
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

        {data && tab === "flashcards" && (
          <FlashCardsDeck
            cards={data.flashcards}
            topics={data.topics}
            isPending={reviewFlashcard.isPending}
            onRate={(flashcardId, rating) =>
              reviewFlashcard.mutate({ flashcardId, rating })
            }
          />
        )}

        {tab === "exams" && examsData && (
          <div className="mt-6 space-y-6">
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
                    <h2 className="mt-1 font-display text-base font-bold text-ink">
                      <MathText text={exam.title} />
                    </h2>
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
          </div>
        )}
      </div>
    </WorkspaceShell>
  );
}

export default function LearnProgramPage() {
  return (
    <Suspense fallback={null}>
      <LearnProgramInner />
    </Suspense>
  );
}

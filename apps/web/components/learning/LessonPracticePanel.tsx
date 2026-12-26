"use client";

import { TaskXp } from "@/components/profile/SeasonXp";
import { practiceImageUrl } from "@/lib/lesson-asset";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Image from "next/image";
import { useEffect, useState, type ReactNode } from "react";
import { DetailedSolutionCard } from "@/components/content/DetailedSolutionCard";
import { MathText } from "@/components/content/MathText";
import { api } from "@/lib/api";
import type { components } from "@/lib/api.types";
import {
  buildProblemUnits,
  countProblemUnits,
  problemGroupKeyForQuestion,
  selectRandomProblemUnits,
} from "@/lib/practice-question-groups";
import { THEMES } from "@/lib/theme";

type DetailedSolution = components["schemas"]["DetailedSolutionDto"];
type LessonPracticeQuestion =
  components["schemas"]["LessonPracticeQuestionDto"];
type LessonPracticeGroup = NonNullable<LessonPracticeQuestion["group"]>;

type LessonPracticeProblem = {
  key: string;
  groupId: string | null;
  group: LessonPracticeGroup | null;
  questions: LessonPracticeQuestion[];
};

const DIFFICULTY_STYLES: Record<
  "easy" | "medium" | "hard",
  { label: string; className: string }
> = {
  easy: {
    label: "Easy",
    className: "bg-emerald-100 text-emerald-800 border-emerald-200",
  },
  medium: {
    label: "Medium",
    className: "bg-amber-100 text-amber-800 border-amber-200",
  },
  hard: {
    label: "Hard",
    className: "bg-rose-100 text-rose-800 border-rose-200",
  },
};

const LETTERS = ["A", "B", "C", "D", "E", "F"];

function stripChoicePrefix(choice: string, idx: number): string {
  const letter = LETTERS[idx];
  if (!letter) return choice;
  return choice.replace(new RegExp(`^${letter}[.)]\\s+`, "i"), "");
}

function buildLessonPracticeProblems(
  questions: LessonPracticeQuestion[],
): LessonPracticeProblem[] {
  return buildProblemUnits(questions).flatMap((unit) => {
    const first = unit[0];
    if (!first) return [];
    return [
      {
        key: problemGroupKeyForQuestion(first) ?? first.id,
        groupId: first.groupId ?? null,
        group: first.group ?? null,
        questions: unit,
      },
    ];
  });
}

function GroupTableValue({ value }: { value: unknown }): ReactNode {
  if (typeof value === "string" || typeof value === "number") {
    return <MathText text={String(value)} />;
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;

  const cell = value as Record<string, unknown>;
  const diagram =
    cell.diagram &&
    typeof cell.diagram === "object" &&
    !Array.isArray(cell.diagram)
      ? (cell.diagram as Record<string, unknown>)
      : null;

  return (
    <span className="space-y-1">
      {typeof cell.text === "string" && <MathText text={cell.text} />}
      {Array.isArray(cell.lines) &&
        cell.lines.map((line, index) =>
          typeof line === "string" ? (
            <span key={index} className="block">
              <MathText text={line} />
            </span>
          ) : null,
        )}
      {typeof diagram?.svg === "string" && (
        <span
          role="img"
          aria-label={typeof diagram.alt === "string" ? diagram.alt : ""}
          className="question-diagram block rounded-xl dark:p-3 [&>svg]:max-w-full"
          dangerouslySetInnerHTML={{ __html: diagram.svg }}
        />
      )}
    </span>
  );
}

type SubmitResult = {
  score: number;
  totalQuestions: number;
  percentage: number;
  perfected: boolean;
  progress: {
    attemptsCount: number;
    bestScore: number;
    totalQuestions: number;
    bestPercentage: number;
    perfected: boolean;
  };
  results: Array<{
    questionId: string;
    difficulty: "easy" | "medium" | "hard";
    correct: boolean;
    correctAnswer: string;
    explanation: string;
    detailedSolution: DetailedSolution | null;
  }>;
};

export function LessonPracticePanel({
  lessonId,
  programId,
}: {
  lessonId: string;
  programId?: string;
}) {
  const theme = THEMES.light;
  const queryClient = useQueryClient();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [submitResult, setSubmitResult] = useState<SubmitResult | null>(null);
  const [activeQuestions, setActiveQuestions] = useState<
    LessonPracticeQuestion[]
  >([]);
  const [isDialogOpen, setIsDialogOpen] = useState(false);

  useEffect(() => {
    if (!isDialogOpen) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setIsDialogOpen(false);
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isDialogOpen]);

  const practiceQuery = useQuery({
    queryKey: ["learning", "lesson-practice", lessonId],
    queryFn: async () => {
      const res = await api.GET("/learning/lessons/{lessonId}/practice", {
        params: { path: { lessonId } },
      });
      const rawError: unknown = (res as { error?: unknown }).error;
      if (res.error || !res.data) {
        const apiMessage =
          typeof rawError === "object" &&
          rawError !== null &&
          "message" in rawError &&
          typeof (rawError as { message?: unknown }).message === "string"
            ? (rawError as { message: string }).message
            : null;
        throw new Error(
          apiMessage
            ? `Unable to load lesson practice problems: ${apiMessage}`
            : "Unable to load lesson practice problems.",
        );
      }
      if (!Array.isArray(res.data.questions)) {
        throw new Error("Invalid lesson practice response.");
      }
      return res.data;
    },
  });

  const submitMutation = useMutation({
    mutationFn: async () => {
      const payload = activeQuestions.map((q) => ({
        questionId: q.id,
        answer: answers[q.id] ?? "",
      }));
      const res = await api.POST(
        "/learning/lessons/{lessonId}/practice/submit",
        {
          params: { path: { lessonId } },
          body: { answers: payload },
        },
      );
      if (res.error || !res.data) {
        throw new Error("Failed to grade lesson practice.");
      }
      return res.data as SubmitResult;
    },
    onSuccess: (data) => {
      setSubmitResult(data);
      void queryClient.invalidateQueries({
        queryKey: ["learning", "lesson-practice", lessonId],
      });
      if (programId) {
        void queryClient.invalidateQueries({
          queryKey: ["learning", "overview", programId],
        });
      }
      void queryClient.invalidateQueries({
        queryKey: ["learning", "notifications"],
      });
    },
  });

  if (practiceQuery.isLoading) {
    return (
      <p className="text-xs text-ink-secondary">
        Loading lesson practice problems...
      </p>
    );
  }

  if (
    practiceQuery.isError ||
    !practiceQuery.data ||
    !Array.isArray(practiceQuery.data.questions)
  ) {
    const errorDetail =
      practiceQuery.error instanceof Error &&
      practiceQuery.error.message !== "Unable to load lesson practice problems."
        ? practiceQuery.error.message
        : null;
    return (
      <div
        role="alert"
        className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-red-200 bg-red-50/70 p-3 text-xs text-red-700"
      >
        <div>
          <p className="font-semibold">
            Unable to load lesson practice problems. Please refresh and try
            again.
          </p>
          {errorDetail && <p className="mt-0.5 opacity-90">{errorDetail}</p>}
        </div>
        <button
          type="button"
          onClick={() => void practiceQuery.refetch()}
          className="rounded-lg border border-red-300 bg-white px-2.5 py-1 text-[11px] font-bold text-red-700 hover:bg-red-50 cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  const { questions, progress } = practiceQuery.data;
  const maxProblems = practiceQuery.data.maxProblemsPerAttempt;
  const availableProblemCount = countProblemUnits(questions);

  if (questions.length === 0) {
    return (
      <section
        aria-label="Lesson practice problems"
        className="rounded-2xl border p-4 text-xs text-ink-secondary"
        style={{
          backgroundColor: theme.surfaceSoft,
          borderColor: theme.border,
        }}
      >
        <p className="font-bold text-ink">Lesson Mastery Practice</p>
        <p className="mt-1">
          No practice problems are linked to this lesson yet. Publish or link
          Practice Questions to this Lesson to enable its mastery check.
        </p>
      </section>
    );
  }

  const resultMap = new Map(
    (submitResult?.results ?? []).map((r) => [r.questionId, r]),
  );
  const activeProblems = buildLessonPracticeProblems(activeQuestions);
  const activeProblemGroupLabel =
    activeProblems.length === 1 ? "problem group" : "problem groups";
  const allAnswered =
    activeQuestions.length > 0 &&
    activeQuestions.every((q) => (answers[q.id] ?? "").trim().length > 0);
  const displayProgress = submitResult?.progress ?? progress;

  function startMasteryCheck() {
    setActiveQuestions(selectRandomProblemUnits(questions, maxProblems));
    setAnswers({});
    setSubmitResult(null);
    setIsDialogOpen(true);
  }

  return (
    <>
      <section
        aria-label="Lesson practice problems summary"
        className="space-y-3 rounded-2xl border p-4 sm:p-5"
        style={{
          backgroundColor: theme.surfaceSoft,
          borderColor: theme.border,
        }}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-accent">
              Lesson Mastery Check · Easy, Medium &amp; Hard
            </p>
            <h4 className="mt-0.5 text-base font-bold text-ink">
              Lesson Practice Problem Groups ({availableProblemCount} available)
            </h4>
            <TaskXp kind="lesson" id={lessonId} />
            <p className="mt-0.5 text-xs text-ink-secondary">
              Each check randomly selects up to {maxProblems} problem groups
              linked to this lesson. Sub-questions in the same group stay
              together. Your best score counts directly toward Topic Mastery.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
            <span
              className="rounded-full border px-2.5 py-1"
              style={{
                backgroundColor: theme.sidebar,
                borderColor: theme.border,
              }}
            >
              Best: {displayProgress.bestPercentage}%
            </span>
            <span
              className="rounded-full border px-2.5 py-1"
              style={{
                backgroundColor: theme.sidebar,
                borderColor: theme.border,
              }}
            >
              Attempts: {displayProgress.attemptsCount}
            </span>
            {displayProgress.perfected && (
              <span className="rounded-full bg-emerald-600 px-2.5 py-1 text-white">
                Perfected ✓
              </span>
            )}
          </div>
        </div>
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={isDialogOpen}
          onClick={() => {
            if (submitResult) {
              setIsDialogOpen(true);
            } else {
              startMasteryCheck();
            }
          }}
          className="rounded-xl bg-accent px-4 py-2 text-xs font-bold text-white hover:bg-accent-hover cursor-pointer"
        >
          {submitResult ? "Review mastery check" : "Start mastery check"}
        </button>
      </section>

      {isDialogOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/55 p-3 sm:p-6"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setIsDialogOpen(false);
            }
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="lesson-mastery-check-title"
            className="max-h-[90vh] w-full max-w-5xl overflow-y-auto rounded-3xl border p-4 shadow-2xl sm:p-6"
            style={{
              backgroundColor: theme.sidebar,
              borderColor: theme.border,
            }}
          >
            <div
              className="space-y-4 rounded-2xl border p-4 sm:p-5"
              style={{
                backgroundColor: theme.surfaceSoft,
                borderColor: theme.border,
              }}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-accent">
                    Lesson Mastery Check · Easy, Medium &amp; Hard
                  </p>
                  <h2
                    id="lesson-mastery-check-title"
                    className="mt-0.5 text-base font-bold text-ink"
                  >
                    Lesson Mastery Check ({activeProblems.length}{" "}
                    {activeProblemGroupLabel})
                  </h2>
                  <TaskXp kind="lesson" id={lessonId} />
                  <p className="mt-0.5 text-xs text-ink-secondary">
                    Each check randomly selects up to {maxProblems} problem
                    groups linked to this lesson. Sub-questions in the same
                    group stay together. Your best score counts directly toward
                    Topic Mastery.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                  <span
                    className="rounded-full border px-2.5 py-1"
                    style={{
                      backgroundColor: theme.sidebar,
                      borderColor: theme.border,
                    }}
                  >
                    Best: {displayProgress.bestPercentage}%
                  </span>
                  <span
                    className="rounded-full border px-2.5 py-1"
                    style={{
                      backgroundColor: theme.sidebar,
                      borderColor: theme.border,
                    }}
                  >
                    Attempts: {displayProgress.attemptsCount}
                  </span>
                  {displayProgress.perfected && (
                    <span className="rounded-full bg-emerald-600 px-2.5 py-1 text-white">
                      Perfected ✓
                    </span>
                  )}
                  <button
                    type="button"
                    autoFocus
                    onClick={() => setIsDialogOpen(false)}
                    className="rounded-lg border px-3 py-1.5 text-xs font-semibold text-ink-secondary hover:bg-surface cursor-pointer"
                    style={{ borderColor: theme.border }}
                  >
                    Close
                  </button>
                </div>
              </div>

              {submitResult && (
                <div
                  className="rounded-xl border p-3 text-xs font-semibold flex flex-wrap items-center justify-between gap-2"
                  style={{
                    backgroundColor: submitResult.perfected
                      ? "rgba(22, 163, 74, 0.12)"
                      : "rgba(217, 119, 6, 0.12)",
                    borderColor: submitResult.perfected ? "#16A34A" : "#D97706",
                  }}
                >
                  <span>
                    {submitResult.perfected
                      ? `Perfect score! ${submitResult.score}/${submitResult.totalQuestions} (100%) — lesson practice mastered.`
                      : `You scored ${submitResult.score}/${submitResult.totalQuestions} (${submitResult.percentage}%). Review the solutions and retake to reach 100%!`}
                  </span>
                  <button
                    type="button"
                    onClick={startMasteryCheck}
                    className="rounded-lg bg-accent px-3 py-1.5 text-[11px] font-bold text-white cursor-pointer"
                  >
                    Retake Practice
                  </button>
                </div>
              )}

              <div className="space-y-4">
                {activeProblems.map((problem, problemIndex) => (
                  <section
                    key={problem.key}
                    role="group"
                    aria-label={`Problem ${problemIndex + 1}`}
                    className="space-y-3 rounded-2xl border p-4"
                    style={{
                      backgroundColor: theme.sidebar,
                      borderColor: theme.border,
                    }}
                  >
                    {problem.groupId &&
                      (problem.group ? (
                        <div className="space-y-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-full bg-accent px-2.5 py-1 text-[11px] font-bold text-white">
                              <MathText text={problem.group.label} />
                            </span>
                            {problem.group.answerSource && (
                              <span className="rounded-full border px-2.5 py-1 text-[11px] font-semibold text-ink-secondary">
                                <MathText text={problem.group.answerSource} />
                              </span>
                            )}
                            {problem.group.pastBoardExamLabel && (
                              <span className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900">
                                <MathText
                                  text={`Past Board Exam · ${problem.group.pastBoardExamLabel}`}
                                />
                              </span>
                            )}
                            <span className="text-[11px] font-semibold text-ink-muted">
                              {problem.questions.length} sub-question
                              {problem.questions.length === 1 ? "" : "s"}
                            </span>
                          </div>
                          <div className="text-sm leading-relaxed text-ink">
                            <MathText text={problem.group.stem} />
                          </div>
                          {problem.group.diagram?.svg && (
                            <figure className="question-diagram rounded-xl border p-3 text-center">
                              <div
                                role="img"
                                aria-label={
                                  problem.group.diagram.alt ||
                                  problem.group.label
                                }
                                className="[&>svg]:mx-auto [&>svg]:max-w-full"
                                dangerouslySetInnerHTML={{
                                  __html: problem.group.diagram.svg,
                                }}
                              />
                              {problem.group.diagram.caption && (
                                <figcaption className="mt-2 text-xs text-ink-muted">
                                  <MathText
                                    text={problem.group.diagram.caption}
                                  />
                                </figcaption>
                              )}
                            </figure>
                          )}
                          {problem.group.image?.url && (
                            <figure className="space-y-2">
                              <div className="relative h-72 w-full overflow-hidden rounded-xl border bg-surface">
                                <Image
                                  src={practiceImageUrl(problem.group.image.url)}
                                  alt={
                                    problem.group.image.alt ||
                                    problem.group.label
                                  }
                                  fill
                                  unoptimized
                                  sizes="(max-width: 768px) 100vw, 800px"
                                  className="object-contain"
                                />
                              </div>
                              {problem.group.image.caption && (
                                <figcaption className="text-center text-xs text-ink-muted">
                                  <MathText
                                    text={problem.group.image.caption}
                                  />
                                </figcaption>
                              )}
                            </figure>
                          )}
                          {problem.group.table && (
                            <div className="overflow-x-auto rounded-xl border">
                              <table className="min-w-full border-collapse text-xs">
                                <thead className="bg-surface-soft">
                                  <tr>
                                    {problem.group.table.headers.map(
                                      (header, index) => (
                                        <th
                                          key={index}
                                          scope="col"
                                          className="border-b px-3 py-2 text-left font-bold"
                                        >
                                          <MathText
                                            text={String(header ?? "")}
                                          />
                                        </th>
                                      ),
                                    )}
                                  </tr>
                                </thead>
                                <tbody>
                                  {problem.group.table.rows.map(
                                    (row, rowIndex) => (
                                      <tr key={rowIndex}>
                                        {(Array.isArray(row) ? row : []).map(
                                          (cell, cellIndex) => (
                                            <td
                                              key={cellIndex}
                                              className="border-t px-3 py-2"
                                            >
                                              <GroupTableValue value={cell} />
                                            </td>
                                          ),
                                        )}
                                      </tr>
                                    ),
                                  )}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="rounded-2xl border p-4 text-sm font-semibold text-ink">
                          Grouped problem
                        </div>
                      ))}
                    {problem.questions.map((question, partIndex) => {
                      const difficultyMeta =
                        DIFFICULTY_STYLES[question.difficulty] ??
                        DIFFICULTY_STYLES.medium;
                      const itemResult = resultMap.get(question.id);
                      const selected = answers[question.id] ?? "";

                      return (
                        <div
                          key={question.id}
                          className={`space-y-3 ${problem.groupId ? "border-t pt-4" : ""}`}
                          style={
                            problem.groupId
                              ? { borderColor: theme.border }
                              : undefined
                          }
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-ink-muted">
                                {problem.groupId
                                  ? `Part ${partIndex + 1}`
                                  : `Problem ${problemIndex + 1}`}
                              </span>
                              {(question.tags ?? [])
                                .filter((tag) => /past board/i.test(tag))
                                .map((tag) => (
                                  <span
                                    key={tag}
                                    className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-900"
                                  >
                                    <MathText text={tag} />
                                  </span>
                                ))}
                              <span
                                className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${difficultyMeta.className}`}
                              >
                                {difficultyMeta.label}
                              </span>
                            </div>
                            {itemResult && (
                              <span
                                className={`text-xs font-bold ${itemResult.correct ? "text-emerald-700" : "text-rose-700"}`}
                              >
                                {itemResult.correct
                                  ? "Correct"
                                  : "Needs review"}
                              </span>
                            )}
                          </div>

                          <div className="text-sm font-semibold leading-relaxed text-ink">
                            <MathText text={question.prompt} />
                          </div>

                          {question.diagramSvg && (
                            <figure className="question-diagram rounded-xl border p-3 text-center">
                              <div
                                role="img"
                                aria-label={`Reference diagram for ${question.prompt}`}
                                className="[&>svg]:mx-auto [&>svg]:max-w-full"
                                dangerouslySetInnerHTML={{
                                  __html: question.diagramSvg,
                                }}
                              />
                            </figure>
                          )}

                          {question.type === "mcq" ? (
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              {question.choices.map((choice, choiceIndex) => {
                                const isSelected = selected === choice;
                                const isCorrectChoice =
                                  Boolean(itemResult) &&
                                  choice === itemResult?.correctAnswer;
                                const isWrongChoice =
                                  Boolean(itemResult) &&
                                  isSelected &&
                                  choice !== itemResult?.correctAnswer;

                                return (
                                  <button
                                    key={choice}
                                    type="button"
                                    disabled={Boolean(submitResult)}
                                    onClick={() =>
                                      setAnswers((previous) => ({
                                        ...previous,
                                        [question.id]: choice,
                                      }))
                                    }
                                    className="flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-semibold disabled:cursor-default"
                                    style={{
                                      backgroundColor: isCorrectChoice
                                        ? "rgba(22, 163, 74, 0.14)"
                                        : isWrongChoice
                                          ? "rgba(220, 38, 38, 0.14)"
                                          : isSelected
                                            ? theme.surfaceSoft
                                            : theme.sidebar,
                                      borderColor: isCorrectChoice
                                        ? "#16A34A"
                                        : isWrongChoice
                                          ? "#DC2626"
                                          : isSelected
                                            ? theme.accent
                                            : theme.border,
                                    }}
                                  >
                                    <span
                                      className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md border text-[10px] font-extrabold"
                                      style={{
                                        borderColor: theme.border,
                                        backgroundColor: theme.surfaceSoft,
                                      }}
                                    >
                                      {LETTERS[choiceIndex] ?? choiceIndex + 1}
                                    </span>
                                    <span>
                                      <MathText
                                        text={stripChoicePrefix(
                                          choice,
                                          choiceIndex,
                                        )}
                                      />
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          ) : (
                            <input
                              type="text"
                              disabled={Boolean(submitResult)}
                              placeholder="Enter numerical answer"
                              value={selected}
                              onChange={(event) =>
                                setAnswers((previous) => ({
                                  ...previous,
                                  [question.id]: event.target.value,
                                }))
                              }
                              className="w-full max-w-xs rounded-xl border px-3 py-2 text-xs"
                              style={{
                                borderColor: theme.border,
                                backgroundColor: theme.surfaceSoft,
                              }}
                            />
                          )}

                          {itemResult && (
                            <div
                              className="space-y-2 border-t pt-3 text-xs"
                              style={{ borderColor: theme.border }}
                            >
                              <p className="font-semibold text-ink">
                                Answer:{" "}
                                <MathText text={itemResult.correctAnswer} />
                              </p>
                              <p className="text-ink-secondary">
                                <MathText text={itemResult.explanation} />
                              </p>
                              {itemResult.detailedSolution && (
                                <DetailedSolutionCard
                                  correctAnswer={itemResult.correctAnswer}
                                  explanation={itemResult.explanation}
                                  detailedSolution={itemResult.detailedSolution}
                                />
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </section>
                ))}
              </div>

              {!submitResult && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-ink-secondary">
                    Answered{" "}
                    {Object.values(answers).filter((v) => v.trim()).length} of{" "}
                    {activeQuestions.length} questions across{" "}
                    {activeProblems.length} {activeProblemGroupLabel}
                  </span>
                  <button
                    type="button"
                    disabled={!allAnswered || submitMutation.isPending}
                    onClick={() => submitMutation.mutate()}
                    className="rounded-xl bg-accent px-4 py-2 text-xs font-bold text-white disabled:opacity-55 cursor-pointer"
                  >
                    {submitMutation.isPending
                      ? "Grading..."
                      : "Submit Practice Check"}
                  </button>
                </div>
              )}
              {submitMutation.isError && (
                <p role="alert" className="text-xs font-semibold text-rose-700">
                  {submitMutation.error instanceof Error
                    ? submitMutation.error.message
                    : "Failed to grade lesson practice."}
                </p>
              )}
            </div>
          </section>
        </div>
      )}
    </>
  );
}

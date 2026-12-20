"use client";

import { useMutation } from "@tanstack/react-query";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { DetailedSolutionCard } from "@/components/content/DetailedSolutionCard";
import { MathText } from "@/components/content/MathText";
import { WorkspaceShell } from "@/components/shell/WorkspaceShell";
import { usePrimaryProgram } from "@/hooks/usePrimaryProgram";
import { api } from "@/lib/api";
import type { components } from "@/lib/api.types";

type PracticeQuestion = components["schemas"]["PracticeQuestionDto"];
type SubjectTreeNode = components["schemas"]["SubjectTreeDto"];

type PracticeSession = {
  title: string;
  questions: PracticeQuestion[];
  timed: boolean;
  durationSeconds: number;
  pastBoardOnly: boolean;
};

type PracticeResult = {
  correct: boolean;
  correctAnswer: string;
  explanation: string;
  detailedSolution?: components["schemas"]["DetailedSolutionDto"] | null;
};

function isPastBoardQuestion(q: PracticeQuestion): boolean {
  return (q.tags ?? []).some((tag) => /past board/i.test(tag));
}

function shuffleQuestions(items: PracticeQuestion[]): PracticeQuestion[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function topicSubtreeIds(topic: SubjectTreeNode): Set<string> {
  const ids = new Set<string>();
  const pending = [topic];
  while (pending.length > 0) {
    const current = pending.pop();
    if (!current) continue;
    ids.add(current.id);
    if (current.children?.length) pending.push(...current.children);
  }
  return ids;
}

function formatTimer(seconds: number): string {
  const clamped = Math.max(0, seconds);
  const hours = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function parseTimerDuration(value: string): number | null {
  const match = /^(\d+):([0-5]\d):([0-5]\d)$/.exec(value);
  if (!match) return null;
  const seconds =
    Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
  return Number.isSafeInteger(seconds) && seconds > 0 ? seconds : null;
}

function PracticeCenter() {
  const { overview, isLoading, isError } = usePrimaryProgram();
  const searchParams = useSearchParams();
  const requestedLessonId = searchParams.get("lessonId");

  const [pastBoardOnly, setPastBoardOnly] = useState(false);
  const [selectedLessonIds, setSelectedLessonIds] = useState<string[]>(() => {
    const lessonId = searchParams.get("lessonId");
    return lessonId ? [lessonId] : [];
  });
  const [lessonQuestionLimits, setLessonQuestionLimits] = useState<
    Record<string, string>
  >({});
  const [timedMode, setTimedMode] = useState(false);
  const [durationTime, setDurationTime] = useState("");
  const [generatorTopicDialogStack, setGeneratorTopicDialogStack] = useState<
    SubjectTreeNode[]
  >([]);
  const generatorTopicDialog =
    generatorTopicDialogStack[generatorTopicDialogStack.length - 1] ?? null;

  const [session, setSession] = useState<PracticeSession | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [results, setResults] = useState<Record<string, PracticeResult>>({});
  const [secondsRemaining, setSecondsRemaining] = useState(0);
  const [timedSubmitted, setTimedSubmitted] = useState(false);
  const [isScoringTimed, setIsScoringTimed] = useState(false);
  const [showUnansweredConfirmation, setShowUnansweredConfirmation] =
    useState(false);

  const allQuestions = useMemo(
    () => overview?.practiceQuestions ?? [],
    [overview?.practiceQuestions],
  );

  const filteredPool = useMemo(
    () =>
      pastBoardOnly
        ? allQuestions.filter((q) => isPastBoardQuestion(q))
        : allQuestions,
    [allQuestions, pastBoardOnly],
  );

  const lessonCards = useMemo(() => {
    const byLesson = new Map<string, PracticeQuestion[]>();
    for (const q of filteredPool) {
      const key = q.sourceLessonId ?? "unlinked";
      const list = byLesson.get(key) ?? [];
      list.push(q);
      byLesson.set(key, list);
    }

    const lessonLookup = new Map(
      (overview?.lessons ?? []).map((lesson) => [lesson.id, lesson]),
    );

    const cards: Array<{
      id: string;
      title: string;
      subjectCode: string;
      questions: PracticeQuestion[];
      pastBoardCount: number;
    }> = [];

    for (const [key, items] of byLesson.entries()) {
      const lesson = key !== "unlinked" ? lessonLookup.get(key) : undefined;
      cards.push({
        id: key,
        title:
          lesson?.title ??
          items[0]?.lessonTitle ??
          (key === "unlinked" ? "General Topic Problems" : "Lesson Problems"),
        subjectCode: lesson?.subjectCode ?? items[0]?.subjectCode ?? "",
        questions: items,
        pastBoardCount: items.filter(isPastBoardQuestion).length,
      });
    }
    return cards;
  }, [filteredPool, overview?.lessons]);

  const topicRoots = useMemo(
    () => overview?.topics ?? [],
    [overview?.topics],
  );
  const lessonById = useMemo(
    () =>
      new Map((overview?.lessons ?? []).map((lesson) => [lesson.id, lesson])),
    [overview?.lessons],
  );
  const lessonCardIdsForTopic = useCallback(
    (topic: SubjectTreeNode): string[] => {
      const subtree = topicSubtreeIds(topic);
      return lessonCards
        .filter((card) => {
          const lesson = lessonById.get(card.id);
          if (lesson) return subtree.has(lesson.subjectId);
          return card.subjectCode === topic.code;
        })
        .map((card) => card.id);
    },
    [lessonById, lessonCards],
  );

  const visibleLessonCards = requestedLessonId
    ? lessonCards.filter((card) => card.id === requestedLessonId)
    : lessonCards;
  const effectiveSelectedLessonIds = useMemo(
    () =>
      requestedLessonId ? [requestedLessonId] : selectedLessonIds,
    [requestedLessonId, selectedLessonIds],
  );

  function openGeneratorTopicDialog(topic: SubjectTreeNode) {
    setGeneratorTopicDialogStack((current) => [...current, topic]);
  }

  function closeGeneratorTopicDialog() {
    setGeneratorTopicDialogStack((current) => current.slice(0, -1));
  }

  function toggleGeneratorTopicSelection(topic: SubjectTreeNode) {
    const ids = lessonCardIdsForTopic(topic);
    if (ids.length === 0) return;
    const allSelected = ids.every((id) => selectedLessonIds.includes(id));
    setSelectedLessonIds((prev) => {
      if (allSelected) {
        const removeSet = new Set(ids);
        return prev.filter((id) => !removeSet.has(id));
      }
      const next = new Set(prev);
      ids.forEach((id) => next.add(id));
      return Array.from(next);
    });
  }

  function renderGeneratorTopic(topic: SubjectTreeNode) {
    const subtree = topicSubtreeIds(topic);
    const branchIds = lessonCardIdsForTopic(topic);
    const selectedInBranch = branchIds.filter((id) =>
      effectiveSelectedLessonIds.includes(id),
    ).length;
    const allSelected =
      branchIds.length > 0 && selectedInBranch === branchIds.length;
    const directLessons = lessonCards.filter((card) => {
      const lesson = lessonById.get(card.id);
      if (lesson) return lesson.subjectId === topic.id;
      return card.subjectCode === topic.code;
    });
    const branchQuestions = filteredPool.filter((q) =>
      subtree.has(q.subjectId),
    ).length;
    return (
      <div
        key={topic.id}
        className="rounded-2xl border border-[var(--border-subtle)] bg-canvas"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 p-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <input
              type="checkbox"
              aria-label={`Include all lessons in ${topic.code} ${topic.name}`}
              checked={allSelected}
              disabled={branchIds.length === 0}
              onChange={() => toggleGeneratorTopicSelection(topic)}
              className="h-4 w-4 accent-[#3E5F44] shrink-0"
            />
            <button
              type="button"
              onClick={() => openGeneratorTopicDialog(topic)}
              aria-haspopup="dialog"
              className="flex flex-wrap items-center gap-2 text-left cursor-pointer min-w-0"
            >
              <span className="rounded-full bg-surface-soft px-2.5 py-0.5 text-[11px] font-extrabold text-accent shrink-0">
                {topic.code}
              </span>
              <span className="text-xs font-bold text-ink truncate">
                {topic.name}
              </span>
              <span className="text-[11px] text-ink-muted shrink-0">
                {selectedInBranch}/{branchIds.length} lessons ·{" "}
                {branchQuestions} question{branchQuestions === 1 ? "" : "s"}
              </span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  function renderGeneratorTopicDialogContent(topic: SubjectTreeNode) {
    const directLessons = lessonCards.filter((card) => {
      const lesson = lessonById.get(card.id);
      if (lesson) return lesson.subjectId === topic.id;
      return card.subjectCode === topic.code;
    });

    return (
      <div className="space-y-3">
        {topic.children.length > 0 && (
          <div className="space-y-2">
            {topic.children.map((child) => renderGeneratorTopic(child))}
          </div>
        )}
        {directLessons.length > 0 && (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {directLessons.map((card, idx) => {
              const checked = effectiveSelectedLessonIds.includes(card.id);
              const rawLimit = lessonQuestionLimits[card.id] ?? "";
              return (
                <div
                  key={card.id}
                  className={`flex items-start justify-between gap-2.5 rounded-xl border p-3 text-xs ${
                    checked
                      ? "border-accent bg-surface-soft/50"
                      : "border-[var(--border-subtle)] bg-surface"
                  }`}
                >
                  <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedLessonIds((prev) =>
                          checked
                            ? prev.filter((id) => id !== card.id)
                            : [...prev, card.id],
                        )
                      }
                      className="mt-0.5 h-4 w-4 accent-[#3E5F44]"
                    />
                    <div className="min-w-0">
                      <span className="font-bold text-accent">
                        Step {idx + 1} · {card.subjectCode}
                      </span>
                      <p className="font-semibold text-ink truncate">
                        {card.title}
                      </p>
                      <p className="text-[11px] text-ink-muted">
                        {card.questions.length} question
                        {card.questions.length === 1 ? "" : "s"}
                        {card.pastBoardCount > 0
                          ? ` · ${card.pastBoardCount} past board`
                          : ""}
                      </p>
                    </div>
                  </label>
                  {checked && (
                    <label className="flex shrink-0 flex-col items-end gap-0.5 text-[10px] font-semibold text-ink-secondary">
                      Use qty
                      <input
                        type="number"
                        min={1}
                        max={card.questions.length}
                        placeholder={`All (${card.questions.length})`}
                        aria-label={`Custom question count for ${card.title}`}
                        value={rawLimit}
                        onChange={(e) =>
                          setLessonQuestionLimits((prev) => ({
                            ...prev,
                            [card.id]: e.target.value,
                          }))
                        }
                        className="w-20 rounded-lg border border-[var(--border-subtle)] bg-canvas px-2 py-1 text-right text-xs text-ink"
                      />
                    </label>
                  )}
                </div>
              );
            })}
          </div>
        )}
        {topic.children.length === 0 && directLessons.length === 0 && (
          <p className="rounded-xl border border-dashed border-[var(--border-subtle)] p-4 text-xs text-ink-secondary">
            No subtopics or lessons available.
          </p>
        )}
      </div>
    );
  }

  const generatorPool = useMemo(() => {
    if (effectiveSelectedLessonIds.length === 0) return filteredPool;
    const selectedSet = new Set(effectiveSelectedLessonIds);
    return filteredPool.filter((q) =>
      selectedSet.has(q.sourceLessonId ?? "unlinked"),
    );
  }, [effectiveSelectedLessonIds, filteredPool]);
  const selectedQuestionCount = useMemo(() => {
    if (effectiveSelectedLessonIds.length === 0) return generatorPool.length;
    const countsByLesson = new Map<string, number>();
    for (const question of generatorPool) {
      const lessonId = question.sourceLessonId ?? "unlinked";
      countsByLesson.set(lessonId, (countsByLesson.get(lessonId) ?? 0) + 1);
    }
    return Array.from(countsByLesson.entries()).reduce(
      (total, [lessonId, count]) => {
        const rawLimit = lessonQuestionLimits[lessonId]?.trim();
        const limit = rawLimit
          ? Math.min(count, Math.max(1, Number(rawLimit) || count))
          : count;
        return total + limit;
      },
      0,
    );
  }, [
    effectiveSelectedLessonIds.length,
    generatorPool,
    lessonQuestionLimits,
  ]);
  const presetDurationMinutes = Math.max(1, selectedQuestionCount * 4);
  const customDurationSeconds = durationTime
    ? parseTimerDuration(durationTime)
    : null;
  const selectedDurationSeconds = durationTime
    ? customDurationSeconds
    : presetDurationMinutes * 60;
  const invalidDurationTime =
    timedMode && selectedDurationSeconds === null;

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

  const finishTimedSession = useCallback(async () => {
    if (!session || timedSubmitted || isScoringTimed) return;
    setIsScoringTimed(true);
    try {
      const entries = await Promise.all(
        session.questions.map(async (q) => {
          const answer = answers[q.id]?.trim();
          if (!answer) return [q.id, null] as const;
          const res = await api.POST("/learning/practice/check", {
            body: { questionId: q.id, answer },
          });
          if (res.error || !res.data) return [q.id, null] as const;
          return [q.id, res.data] as const;
        }),
      );
      const nextResults: Record<string, PracticeResult> = {};
      for (const [qId, result] of entries) {
        if (result) nextResults[qId] = result;
      }
      setResults(nextResults);
      setTimedSubmitted(true);
    } finally {
      setIsScoringTimed(false);
    }
  }, [answers, isScoringTimed, session, timedSubmitted]);

  useEffect(() => {
    if (!session?.timed || timedSubmitted) return;
    const id = window.setInterval(() => {
      setSecondsRemaining((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          void finishTimedSession();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [finishTimedSession, session?.timed, timedSubmitted]);

  function startSession(next: PracticeSession) {
    setSession(next);
    setAnswers({});
    setResults({});
    setTimedSubmitted(false);
    setShowUnansweredConfirmation(false);
    setSecondsRemaining(next.timed ? next.durationSeconds : 0);
  }

  function startRandomPractice() {
    if (selectedQuestionCount === 0 || invalidDurationTime) return;

    // Respect per-lesson custom question limits when specific lessons are checked
    let candidatePool: PracticeQuestion[];
    if (effectiveSelectedLessonIds.length > 0) {
      const grouped = new Map<string, PracticeQuestion[]>();
      for (const q of generatorPool) {
        const key = q.sourceLessonId ?? "unlinked";
        const list = grouped.get(key) ?? [];
        list.push(q);
        grouped.set(key, list);
      }
      candidatePool = [];
      for (const [lessonId, qs] of grouped.entries()) {
        const raw = lessonQuestionLimits[lessonId]?.trim();
        const limit = raw
          ? Math.min(qs.length, Math.max(1, Number(raw) || qs.length))
          : null;
        if (limit !== null) {
          candidatePool.push(...shuffleQuestions(qs).slice(0, limit));
        } else {
          candidatePool.push(...qs);
        }
      }
    } else {
      candidatePool = generatorPool;
    }

    const picked = shuffleQuestions(candidatePool);
    startSession({
      title: `Random Practice (${picked.length} question${picked.length === 1 ? "" : "s"})`,
      questions: picked,
      timed: timedMode,
      durationSeconds: selectedDurationSeconds ?? presetDurationMinutes * 60,
      pastBoardOnly,
    });
  }

  const timedScore = useMemo(() => {
    if (!session || !timedSubmitted) return null;
    const correctCount = session.questions.filter(
      (q) => results[q.id]?.correct,
    ).length;
    const total = session.questions.length;
    return {
      correct: correctCount,
      total,
      pct: total > 0 ? Math.round((correctCount / total) * 100) : 0,
    };
  }, [results, session, timedSubmitted]);
  const unansweredQuestions = useMemo(
    () =>
      session?.questions.flatMap((question, index) =>
        answers[question.id]?.trim()
          ? []
          : [{ question, number: index + 1 }],
      ) ?? [],
    [answers, session],
  );

  function requestTimedFinish() {
    if (unansweredQuestions.length > 0) {
      setShowUnansweredConfirmation(true);
      return;
    }
    void finishTimedSession();
  }

  useEffect(() => {
    if (!showUnansweredConfirmation) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setShowUnansweredConfirmation(false);
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showUnansweredConfirmation]);

  return (
    <WorkspaceShell title="Practice Center">
      <div className="space-y-6">
        {isLoading && (
          <div className="rounded-3xl bg-surface border border-[var(--border-subtle)] p-6 shadow-sm">
            <p className="text-sm text-ink-secondary">Loading practice...</p>
          </div>
        )}
        {isError && (
          <div className="rounded-3xl bg-surface border border-[var(--border-subtle)] p-6 shadow-sm">
            <p className="text-sm text-red-700">
              Please{" "}
              <Link href="/login" className="underline font-semibold">
                sign in
              </Link>{" "}
              to access practice drills.
            </p>
          </div>
        )}

        {overview && !session && (
          <>
            {requestedLessonId && (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-accent/30 bg-surface-soft/60 px-4 py-3 text-sm text-ink"
              >
                <span>
                  {visibleLessonCards[0]
                    ? `Questions filtered for ${visibleLessonCards[0].title}.`
                    : "No lesson-linked practice questions are available for this Lesson."}
                </span>
                <Link
                  href="/practice"
                  onClick={() => setSelectedLessonIds([])}
                  className="text-xs font-bold text-accent underline"
                >
                  Clear lesson filter
                </Link>
              </div>
            )}
            <section className="rounded-3xl bg-surface border border-[var(--border-subtle)] p-6 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold text-ink">
                    Practice Center
                  </h2>
                  <p className="text-xs text-ink-secondary">
                    Choose a Topic or Lesson card, or generate a randomized or
                    timed board-exam simulation.
                  </p>
                </div>
                <div
                  role="group"
                  aria-label="Filter question source"
                  className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-canvas p-1 text-xs font-semibold"
                >
                  <button
                    type="button"
                    onClick={() => setPastBoardOnly(false)}
                    className={`rounded-lg px-3 py-1.5 cursor-pointer ${
                      !pastBoardOnly
                        ? "bg-accent text-white"
                        : "text-ink-secondary hover:text-ink"
                    }`}
                  >
                    All Problems ({allQuestions.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setPastBoardOnly(true)}
                    className={`rounded-lg px-3 py-1.5 cursor-pointer ${
                      pastBoardOnly
                        ? "bg-accent text-white"
                        : "text-ink-secondary hover:text-ink"
                    }`}
                  >
                    Past Board Exams Only (
                    {allQuestions.filter(isPastBoardQuestion).length})
                  </button>
                </div>
              </div>
            </section>

            <section
              aria-label="Random practice generator"
              className="rounded-3xl bg-surface border border-[var(--border-subtle)] p-6 shadow-sm space-y-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-bold text-ink">
                    Random Practice Generator
                  </h3>
                  <p className="text-xs text-ink-secondary">
                    Pick which lessons to include, set the item count, and
                    optionally enable a timed board-exam simulation.
                  </p>
                </div>
                <div className="flex gap-2">
                  {!requestedLessonId && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedLessonIds(lessonCards.map((c) => c.id))
                        }
                        className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-xs font-semibold text-ink cursor-pointer"
                      >
                        Select all
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedLessonIds([])}
                        className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-xs font-semibold text-ink-secondary cursor-pointer"
                      >
                        Clear
                      </button>
                    </>
                  )}
                </div>
              </div>

              {requestedLessonId || topicRoots.length === 0 ? (
                visibleLessonCards.length > 0 && (
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {visibleLessonCards.map((card) => {
                      const checked = effectiveSelectedLessonIds.includes(
                        card.id,
                      );
                      return (
                        <label
                          key={card.id}
                          className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-xs ${
                            checked
                              ? "border-accent bg-surface-soft/50"
                              : "border-[var(--border-subtle)] bg-canvas"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={Boolean(requestedLessonId)}
                            onChange={() =>
                              setSelectedLessonIds((prev) =>
                                checked
                                  ? prev.filter((id) => id !== card.id)
                                  : [...prev, card.id],
                              )
                            }
                            className="mt-0.5 h-4 w-4 accent-[#3E5F44]"
                          />
                          <div className="min-w-0">
                            <span className="font-bold text-accent">
                              {card.subjectCode}
                            </span>
                            <p className="font-semibold text-ink truncate">
                              {card.title}
                            </p>
                            <p className="text-[11px] text-ink-muted">
                              {card.questions.length} question
                              {card.questions.length === 1 ? "" : "s"}
                              {card.pastBoardCount > 0
                                ? ` · ${card.pastBoardCount} past board`
                                : ""}
                            </p>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )
              ) : (
                <div className="space-y-2.5">
                  {topicRoots.map((topic) => renderGeneratorTopic(topic))}
                </div>
              )}

              <div className="flex flex-wrap items-end gap-4 pt-1">
                <label className="flex items-center gap-2 py-2 text-xs font-semibold text-ink">
                  <input
                    type="checkbox"
                    checked={timedMode}
                    onChange={(e) => setTimedMode(e.target.checked)}
                    className="h-4 w-4 accent-[#3E5F44]"
                  />
                  Timed practice (Board Exam mode)
                </label>

                {timedMode && (
                  <div className="grid gap-1 text-xs font-semibold text-ink-secondary">
                    <label htmlFor="practice-timer-duration">
                      Timer (HH:MM:SS)
                    </label>
                    <input
                      id="practice-timer-duration"
                      type="text"
                      inputMode="numeric"
                      placeholder="HH:MM:SS"
                      aria-invalid={invalidDurationTime}
                      aria-describedby={
                        invalidDurationTime
                          ? "practice-timer-duration-error"
                          : undefined
                      }
                      value={
                        durationTime ||
                        formatTimer(presetDurationMinutes * 60)
                      }
                      onChange={(e) => setDurationTime(e.target.value)}
                      className="w-32 rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-xs text-ink"
                    />
                    {invalidDurationTime && (
                      <span
                        id="practice-timer-duration-error"
                        role="alert"
                        className="font-normal text-red-700"
                      >
                        Enter a valid time as HH:MM:SS.
                      </span>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  disabled={
                    selectedQuestionCount === 0 || invalidDurationTime
                  }
                  onClick={startRandomPractice}
                  className="rounded-xl bg-accent px-4 py-2.5 text-xs font-bold text-white hover:bg-accent-hover disabled:opacity-50 cursor-pointer"
                >
                  Generate Random Practice ({selectedQuestionCount})
                </button>
              </div>
            </section>

            {generatorTopicDialog && (
              <div
                className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
                onMouseDown={(event) => {
                  if (event.target === event.currentTarget) {
                    closeGeneratorTopicDialog();
                  }
                }}
                onKeyDown={(event) => {
                  if (event.key === "Escape") closeGeneratorTopicDialog();
                }}
              >
                <section
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="generator-topic-dialog-title"
                  className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-3xl border border-[var(--border-subtle)] bg-surface p-6 shadow-xl"
                >
                  <header className="mb-4 flex items-center justify-between gap-4">
                    <h2
                      id="generator-topic-dialog-title"
                      className="font-display text-lg font-bold text-ink"
                    >
                      {generatorTopicDialog.code} · {generatorTopicDialog.name}
                    </h2>
                    <button
                      type="button"
                      autoFocus
                      onClick={closeGeneratorTopicDialog}
                      className="rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-xs font-semibold text-ink"
                    >
                      Close
                    </button>
                  </header>
                  {renderGeneratorTopicDialogContent(generatorTopicDialog)}
                </section>
              </div>
            )}

            {requestedLessonId && (
              <section className="space-y-3">
                <h3 className="font-display text-base font-bold text-ink">
                  Practice by Lesson
                </h3>
                {visibleLessonCards.length === 0 ? (
                  <p className="rounded-2xl border border-[var(--border-subtle)] bg-surface p-5 text-xs text-ink-secondary">
                    No matching practice problems available.
                  </p>
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {visibleLessonCards.map((card) => (
                      <article
                        key={card.id}
                        className="flex flex-col justify-between rounded-2xl border border-[var(--border-subtle)] bg-surface p-5 shadow-sm space-y-4"
                      >
                        <div>
                          <span className="text-[11px] font-bold uppercase tracking-wider text-accent">
                            {card.subjectCode}
                          </span>
                          <h4 className="mt-1 font-display text-base font-bold text-ink">
                            {card.title}
                          </h4>
                          <p className="mt-1 text-xs text-ink-secondary">
                            {card.questions.length} problem
                            {card.questions.length === 1 ? "" : "s"}
                            {card.pastBoardCount > 0
                              ? ` · ${card.pastBoardCount} Past Board`
                              : ""}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              startSession({
                                title: card.title,
                                questions: card.questions,
                                timed: false,
                                durationSeconds: 0,
                                pastBoardOnly,
                              })
                            }
                            className="flex-1 rounded-xl bg-accent px-3 py-2 text-xs font-bold text-white hover:bg-accent-hover cursor-pointer"
                          >
                            Practice Lesson
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              startSession({
                                title: `${card.title} (Timed)`,
                                questions: shuffleQuestions(card.questions),
                                timed: true,
                                durationSeconds:
                                  Math.max(5, card.questions.length * 2) * 60,
                                pastBoardOnly,
                              })
                            }
                            className="rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-xs font-semibold text-ink hover:border-accent cursor-pointer"
                          >
                            Timed
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            )}
          </>
        )}

        {session && (
          <div className="rounded-3xl bg-surface border border-[var(--border-subtle)] p-6 shadow-sm space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
              <div>
                {(!session.timed || timedSubmitted) && (
                  <button
                    type="button"
                    onClick={() => setSession(null)}
                    className="text-xs font-semibold text-accent hover:underline cursor-pointer"
                  >
                    ← Back to Practice Center
                  </button>
                )}
                <h2 className="mt-1 text-xl font-bold text-ink">
                  {session.title}
                </h2>
                {session.pastBoardOnly && (
                  <span className="mt-1 inline-block rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
                    Past Board Exams Only
                  </span>
                )}
              </div>

              {session.timed && (
                <div className="flex items-center gap-3">
                  <span
                    className={`rounded-xl border px-3 py-1.5 font-mono text-sm font-bold tabular-nums ${
                      secondsRemaining <= 60 && !timedSubmitted
                        ? "border-red-300 bg-red-50 text-red-700"
                        : "border-[var(--border-subtle)] bg-canvas text-ink"
                    }`}
                  >
                    Time left: {formatTimer(secondsRemaining)}
                  </span>
                </div>
              )}
            </div>

            {timedScore && (
              <div
                role="status"
                className="rounded-2xl border border-accent/40 bg-surface-soft/60 p-4 text-sm font-semibold text-ink"
              >
                Timed Practice Score: {timedScore.correct} / {timedScore.total}{" "}
                ({timedScore.pct}%)
              </div>
            )}

            <div className="space-y-4">
              {session.questions.map((q, idx) => {
                const res = results[q.id];
                const locked = session.timed && timedSubmitted;
                return (
                  <div
                    key={q.id}
                    role="group"
                    aria-label={`Question ${idx + 1}`}
                    className="rounded-2xl border border-[var(--border-subtle)] bg-canvas p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-accent">
                      <span>
                        Q{idx + 1} · {q.subjectCode} · {q.type.toUpperCase()}
                      </span>
                      {(q.tags ?? []).map((tag) => (
                        <span
                          key={tag}
                          className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                    <p className="text-sm font-medium text-ink">
                      <MathText text={q.prompt} />
                    </p>
                    {q.diagramSvg && (
                      <div
                        className="rounded-xl border border-[var(--border-subtle)] bg-surface p-3 [&>svg]:mx-auto [&>svg]:max-w-full"
                        dangerouslySetInnerHTML={{ __html: q.diagramSvg }}
                      />
                    )}
                    {q.type === "mcq" ? (
                      <div className="grid gap-2 sm:grid-cols-2">
                        {q.choices.map((choice) => (
                          <button
                            key={choice}
                            type="button"
                            disabled={locked}
                            onClick={() =>
                              setAnswers((prev) => ({
                                ...prev,
                                [q.id]: choice,
                              }))
                            }
                            className={`rounded-xl border px-3 py-2 text-left text-xs font-medium cursor-pointer ${
                              answers[q.id] === choice
                                ? "border-accent bg-surface-soft text-ink"
                                : "border-[var(--border-subtle)] bg-surface text-ink-secondary"
                            } ${locked ? "opacity-80" : ""}`}
                          >
                            <MathText text={choice} />
                          </button>
                        ))}
                      </div>
                    ) : (
                      <input
                        type="text"
                        disabled={locked}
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

                    {!session.timed && (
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
                    )}

                    {res && (
                      <div className="space-y-2">
                        <p
                          className={`text-xs font-semibold ${res.correct ? "text-accent" : "text-red-700"}`}
                        >
                          {res.correct
                            ? "Correct!"
                            : `Incorrect (Answer: ${res.correctAnswer}).`}
                        </p>
                        <DetailedSolutionCard
                          correctAnswer={res.correctAnswer}
                          explanation={res.explanation}
                          detailedSolution={res.detailedSolution}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            {session.timed && !timedSubmitted && (
              <div
                role="group"
                aria-label="Timed practice actions"
                className="flex justify-end border-t border-[var(--border-subtle)] pt-4"
              >
                <button
                  type="button"
                  disabled={isScoringTimed}
                  onClick={requestTimedFinish}
                  className="rounded-xl bg-accent px-4 py-2.5 text-xs font-bold text-white hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
                >
                  {isScoringTimed ? "Scoring..." : "Finish & Score"}
                </button>
              </div>
            )}
          </div>
        )}
        {showUnansweredConfirmation && session?.timed && !timedSubmitted && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) {
                setShowUnansweredConfirmation(false);
              }
            }}
          >
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby="unanswered-confirmation-title"
              className="max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-3xl border border-[var(--border-subtle)] bg-surface p-5 shadow-2xl sm:p-6"
            >
              <h2
                id="unanswered-confirmation-title"
                className="font-display text-lg font-bold text-ink"
              >
                Unanswered questions
              </h2>
              <p className="mt-2 text-sm text-ink-secondary">
                You have {unansweredQuestions.length} unanswered question
                {unansweredQuestions.length === 1 ? "" : "s"}. Ignore them and
                proceed to finish scoring?
              </p>
              <ol className="mt-4 max-h-64 list-decimal space-y-2 overflow-y-auto pl-5 text-sm text-ink">
                {unansweredQuestions.map(({ question, number }) => (
                  <li key={question.id} className="rounded-xl bg-canvas p-3">
                    <span className="font-semibold">Q{number}</span>
                    <p className="mt-1 text-ink-secondary">
                      <MathText text={question.prompt} />
                    </p>
                  </li>
                ))}
              </ol>
              <div className="mt-5 flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  autoFocus
                  onClick={() => setShowUnansweredConfirmation(false)}
                  className="rounded-xl border border-[var(--border-subtle)] px-4 py-2.5 text-xs font-semibold text-ink-secondary hover:bg-surface-soft cursor-pointer"
                >
                  Continue answering
                </button>
                <button
                  type="button"
                  disabled={isScoringTimed}
                  onClick={() => {
                    setShowUnansweredConfirmation(false);
                    void finishTimedSession();
                  }}
                  className="rounded-xl bg-accent px-4 py-2.5 text-xs font-bold text-white hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
                >
                  Ignore unanswered and finish
                </button>
              </div>
            </section>
          </div>
        )}
      </div>
    </WorkspaceShell>
  );
}

export default function PracticePage() {
  return (
    <Suspense
      fallback={
        <WorkspaceShell title="Practice Center">
          <div className="rounded-3xl border border-[var(--border-subtle)] bg-surface p-6 shadow-sm">
            <p className="text-sm text-ink-secondary">Loading practice...</p>
          </div>
        </WorkspaceShell>
      }
    >
      <PracticeCenter />
    </Suspense>
  );
}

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
  durationMinutes: number;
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

function findTopicNode(
  topics: SubjectTreeNode[],
  topicId: string | null,
): SubjectTreeNode | null {
  if (!topicId) return null;
  const pending = [...topics];
  while (pending.length > 0) {
    const topic = pending.pop();
    if (!topic) continue;
    if (topic.id === topicId) return topic;
    if (topic.children?.length) pending.push(...topic.children);
  }
  return null;
}

function findTopicPath(
  topics: SubjectTreeNode[],
  topicId: string,
): SubjectTreeNode[] {
  const pending = topics.map((topic) => ({ topic, path: [topic] }));
  while (pending.length > 0) {
    const current = pending.pop();
    if (!current) continue;
    if (current.topic.id === topicId) return current.path;
    if (current.topic.children?.length) {
      pending.push(
        ...current.topic.children.map((topic) => ({
          topic,
          path: [...current.path, topic],
        })),
      );
    }
  }
  return [];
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
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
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
  const [questionCount, setQuestionCount] = useState("10");
  const [timedMode, setTimedMode] = useState(false);
  const [durationMinutes, setDurationMinutes] = useState("30");
  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(null);
  const [expandedGeneratorTopicIds, setExpandedGeneratorTopicIds] = useState<
    Record<string, boolean>
  >({});

  const [session, setSession] = useState<PracticeSession | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [results, setResults] = useState<Record<string, PracticeResult>>({});
  const [secondsRemaining, setSecondsRemaining] = useState(0);
  const [timedSubmitted, setTimedSubmitted] = useState(false);
  const [isScoringTimed, setIsScoringTimed] = useState(false);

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
  const selectedTopic = useMemo(
    () => findTopicNode(topicRoots, selectedTopicId),
    [topicRoots, selectedTopicId],
  );
  const selectedPath = useMemo(
    () => (selectedTopic ? findTopicPath(topicRoots, selectedTopic.id) : []),
    [topicRoots, selectedTopic],
  );
  const visibleTopics = selectedTopic ? selectedTopic.children : topicRoots;
  const currentTopicQuestions = useMemo(() => {
    if (!selectedTopic) return [];
    const subtree = topicSubtreeIds(selectedTopic);
    return filteredPool.filter((q) => subtree.has(q.subjectId));
  }, [filteredPool, selectedTopic]);
  const currentTopicLessons = useMemo(() => {
    if (!selectedTopic) return [];
    const lessonById = new Map(
      (overview?.lessons ?? []).map((lesson) => [lesson.id, lesson]),
    );
    return lessonCards.filter((card) => {
      const lesson = lessonById.get(card.id);
      if (lesson) return lesson.subjectId === selectedTopic.id;
      return card.subjectCode === selectedTopic.code;
    });
  }, [lessonCards, overview?.lessons, selectedTopic]);
  const unlinkedLessons = useMemo(() => {
    if (topicRoots.length === 0) return lessonCards;
    return lessonCards.filter((card) => card.id === "unlinked");
  }, [lessonCards, topicRoots.length]);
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

  function renderGeneratorTopic(topic: SubjectTreeNode, depth = 0) {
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
    const isExpanded = Boolean(expandedGeneratorTopicIds[topic.id]);

    return (
      <div
        key={topic.id}
        className={`rounded-2xl border border-[var(--border-subtle)] bg-canvas ${
          depth > 0 ? "ml-3 sm:ml-5" : ""
        }`}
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
              onClick={() =>
                setExpandedGeneratorTopicIds((prev) => ({
                  ...prev,
                  [topic.id]: !isExpanded,
                }))
              }
              aria-expanded={isExpanded}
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
          {(topic.children.length > 0 || directLessons.length > 0) && (
            <button
              type="button"
              onClick={() =>
                setExpandedGeneratorTopicIds((prev) => ({
                  ...prev,
                  [topic.id]: !isExpanded,
                }))
              }
              className="rounded-lg border border-[var(--border-subtle)] px-2 py-1 text-[11px] font-semibold text-ink-secondary hover:text-ink cursor-pointer"
            >
              {isExpanded ? "Hide" : "Expand"}
            </button>
          )}
        </div>

        {isExpanded && (
          <div className="space-y-2 border-t border-[var(--border-subtle)] p-3">
            {topic.children.length > 0 && (
              <div className="space-y-2">
                {topic.children.map((child) =>
                  renderGeneratorTopic(child, depth + 1),
                )}
              </div>
            )}
            {directLessons.length > 0 && (
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {directLessons.map((card, idx) => {
                  const checked = effectiveSelectedLessonIds.includes(card.id);
                  return (
                    <label
                      key={card.id}
                      className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-xs ${
                        checked
                          ? "border-accent bg-surface-soft/50"
                          : "border-[var(--border-subtle)] bg-surface"
                      }`}
                    >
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
                  );
                })}
              </div>
            )}
          </div>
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
    setSecondsRemaining(next.timed ? next.durationMinutes * 60 : 0);
  }

  function startRandomPractice() {
    if (generatorPool.length === 0) return;
    const parsedCount =
      questionCount === "all"
        ? generatorPool.length
        : Math.max(1, Number(questionCount) || 10);
    const picked = shuffleQuestions(generatorPool).slice(0, parsedCount);
    const parsedDuration = Math.max(1, Number(durationMinutes) || 30);
    startSession({
      title: `Random Practice (${picked.length} question${picked.length === 1 ? "" : "s"})`,
      questions: picked,
      timed: timedMode,
      durationMinutes: parsedDuration,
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
                <label className="grid gap-1 text-xs font-semibold text-ink-secondary">
                  Questions
                  <select
                    aria-label="Number of questions"
                    value={questionCount}
                    onChange={(e) => setQuestionCount(e.target.value)}
                    className="rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-xs text-ink"
                  >
                    <option value="5">5 questions</option>
                    <option value="10">10 questions</option>
                    <option value="20">20 questions</option>
                    <option value="all">
                      All ({generatorPool.length})
                    </option>
                  </select>
                </label>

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
                  <label className="grid gap-1 text-xs font-semibold text-ink-secondary">
                    Timer (minutes)
                    <input
                      type="number"
                      min={1}
                      max={300}
                      value={durationMinutes}
                      onChange={(e) => setDurationMinutes(e.target.value)}
                      className="w-28 rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-xs text-ink"
                    />
                  </label>
                )}

                <button
                  type="button"
                  disabled={generatorPool.length === 0}
                  onClick={startRandomPractice}
                  className="rounded-xl bg-accent px-4 py-2.5 text-xs font-bold text-white hover:bg-accent-hover disabled:opacity-50 cursor-pointer"
                >
                  Generate Random Practice ({generatorPool.length} available)
                </button>
              </div>
            </section>

            {requestedLessonId ? (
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
                                durationMinutes: 0,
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
                                durationMinutes: Math.max(
                                  5,
                                  card.questions.length * 2,
                                ),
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
            ) : (
              <section className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {selectedTopic && (
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedTopicId(selectedTopic.parentId ?? null)
                        }
                        className="rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-1.5 text-xs font-semibold text-ink-secondary hover:text-ink cursor-pointer"
                      >
                        ←{" "}
                        {selectedTopic.parentId
                          ? `Back to ${findTopicNode(topicRoots, selectedTopic.parentId)?.name ?? "Parent Topic"}`
                          : "Back to Topics"}
                      </button>
                    )}
                    <nav
                      aria-label="Practice topic breadcrumb"
                      className="flex items-center gap-1 text-xs font-semibold"
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedTopicId(null)}
                        className={`${selectedTopic ? "text-ink-secondary hover:text-accent cursor-pointer" : "text-ink"}`}
                      >
                        All Topics
                      </button>
                      {selectedPath.map((topic, idx) => (
                        <span key={topic.id} className="flex items-center gap-1">
                          <span aria-hidden="true" className="text-ink-muted">
                            /
                          </span>
                          <button
                            type="button"
                            aria-current={
                              idx === selectedPath.length - 1 ? "page" : undefined
                            }
                            onClick={() => setSelectedTopicId(topic.id)}
                            className={`${
                              idx === selectedPath.length - 1
                                ? "text-ink font-bold"
                                : "text-ink-secondary hover:text-accent cursor-pointer"
                            }`}
                          >
                            {topic.name}
                          </button>
                        </span>
                      ))}
                    </nav>
                  </div>

                  {selectedTopic && currentTopicQuestions.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          startSession({
                            title: `${selectedTopic.code} · ${selectedTopic.name}`,
                            questions: shuffleQuestions(currentTopicQuestions),
                            timed: false,
                            durationMinutes: 0,
                            pastBoardOnly,
                          })
                        }
                        className="rounded-xl bg-accent px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
                      >
                        Practice Topic ({currentTopicQuestions.length})
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          startSession({
                            title: `${selectedTopic.code} · ${selectedTopic.name} (Timed)`,
                            questions: shuffleQuestions(currentTopicQuestions),
                            timed: true,
                            durationMinutes: Math.max(
                              5,
                              currentTopicQuestions.length * 2,
                            ),
                            pastBoardOnly,
                          })
                        }
                        className="rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-1.5 text-xs font-semibold text-ink hover:border-accent cursor-pointer"
                      >
                        Timed
                      </button>
                    </div>
                  )}
                </div>

                {visibleTopics.length > 0 && (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {visibleTopics.map((topic) => {
                      const subtree = topicSubtreeIds(topic);
                      const questionsInTree = filteredPool.filter((q) =>
                        subtree.has(q.subjectId),
                      );
                      const pastBoardCount =
                        questionsInTree.filter(isPastBoardQuestion).length;
                      const lessonsInTree = (overview?.lessons ?? []).filter(
                        (lesson) => subtree.has(lesson.subjectId),
                      ).length;

                      return (
                        <button
                          key={topic.id}
                          type="button"
                          onClick={() => setSelectedTopicId(topic.id)}
                          className="flex flex-col justify-between gap-4 rounded-[24px] border border-[var(--border-subtle)] bg-surface p-5 text-left shadow-sm transition-colors hover:border-accent cursor-pointer"
                        >
                          <div className="flex w-full items-center justify-between gap-2">
                            <span className="rounded-full bg-surface-soft px-3 py-1 text-xs font-extrabold text-accent">
                              {topic.code}
                            </span>
                            <span className="text-xs font-bold text-ink-muted">
                              {topic.children.length > 0
                                ? `${topic.children.length} subtopic${topic.children.length === 1 ? "" : "s"}`
                                : `${lessonsInTree} lesson${lessonsInTree === 1 ? "" : "s"}`}
                            </span>
                          </div>
                          <div>
                            <h4 className="font-display text-base font-bold text-ink">
                              {topic.name}
                            </h4>
                            {topic.description && (
                              <p className="mt-1 text-xs text-ink-secondary line-clamp-2">
                                <MathText text={topic.description} />
                              </p>
                            )}
                          </div>
                          <p className="text-[11px] font-semibold text-ink-muted">
                            {questionsInTree.length} problem
                            {questionsInTree.length === 1 ? "" : "s"}
                            {pastBoardCount > 0
                              ? ` · ${pastBoardCount} Past Board`
                              : ""}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                )}

                {selectedTopic && currentTopicLessons.length > 0 && (
                  <div className="space-y-2.5">
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-ink-muted">
                      Lessons in {selectedTopic.code}
                    </h4>
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      {currentTopicLessons.map((card, idx) => (
                        <article
                          key={card.id}
                          className="flex flex-col justify-between rounded-2xl border border-[var(--border-subtle)] bg-surface p-5 shadow-sm space-y-4"
                        >
                          <div>
                            <span className="text-[11px] font-bold uppercase tracking-wider text-accent">
                              Step {idx + 1} · {card.subjectCode}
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
                                  durationMinutes: 0,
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
                                  durationMinutes: Math.max(
                                    5,
                                    card.questions.length * 2,
                                  ),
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
                  </div>
                )}

                {!selectedTopic && unlinkedLessons.length > 0 && (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {unlinkedLessons.map((card) => (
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
                        <button
                          type="button"
                          onClick={() =>
                            startSession({
                              title: card.title,
                              questions: card.questions,
                              timed: false,
                              durationMinutes: 0,
                              pastBoardOnly,
                            })
                          }
                          className="rounded-xl bg-accent px-3 py-2 text-xs font-bold text-white cursor-pointer"
                        >
                          Practice Lesson
                        </button>
                      </article>
                    ))}
                  </div>
                )}

                {selectedTopic &&
                  visibleTopics.length === 0 &&
                  currentTopicLessons.length === 0 && (
                    <p className="rounded-2xl border border-dashed border-[var(--border-subtle)] p-5 text-xs text-ink-secondary">
                      No matching practice problems in this Topic yet.
                    </p>
                  )}

                {!selectedTopic &&
                  visibleTopics.length === 0 &&
                  unlinkedLessons.length === 0 && (
                    <p className="rounded-2xl border border-[var(--border-subtle)] bg-surface p-5 text-xs text-ink-secondary">
                      No matching practice problems available.
                    </p>
                  )}
              </section>
            )}
          </>
        )}

        {session && (
          <div className="rounded-3xl bg-surface border border-[var(--border-subtle)] p-6 shadow-sm space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
              <div>
                <button
                  type="button"
                  onClick={() => setSession(null)}
                  className="text-xs font-semibold text-accent hover:underline cursor-pointer"
                >
                  ← Back to Practice Center
                </button>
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
                  {!timedSubmitted && (
                    <button
                      type="button"
                      disabled={isScoringTimed}
                      onClick={() => void finishTimedSession()}
                      className="rounded-xl bg-accent px-4 py-2 text-xs font-bold text-white hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
                    >
                      {isScoringTimed ? "Scoring..." : "Finish & Score"}
                    </button>
                  )}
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

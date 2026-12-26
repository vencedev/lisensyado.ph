"use client";

import { practiceImageUrl } from "@/lib/lesson-asset";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { DetailedSolutionCard } from "@/components/content/DetailedSolutionCard";
import { MathText } from "@/components/content/MathText";
import { WorkspaceShell } from "@/components/shell/WorkspaceShell";
import { usePrimaryProgram } from "@/hooks/usePrimaryProgram";
import { api } from "@/lib/api";
import type { components } from "@/lib/api.types";
import {
  buildProblemUnits,
  problemGroupKeyForQuestion,
  shuffleProblemUnits,
} from "@/lib/practice-question-groups";

type PracticeQuestion = components["schemas"]["PracticeQuestionDto"];
type PracticeAttempt = components["schemas"]["PracticeAttemptDto"];
type PracticeAttemptSummary =
  components["schemas"]["PracticeAttemptSummaryDto"];
type SubjectTreeNode = components["schemas"]["SubjectTreeDto"];

type PracticeSession = {
  attemptId: string;
  title: string;
  questions: PracticeQuestion[];
  timed: boolean;
  durationSeconds: number;
  expiresAt: string | null;
  pastBoardOnly: boolean;
  readOnly: boolean;
};
type PracticeSessionStart = Omit<
  PracticeSession,
  "attemptId" | "expiresAt" | "readOnly"
>;

type PracticeResult = {
  correct: boolean;
  correctAnswer: string;
  explanation: string;
  detailedSolution?: components["schemas"]["DetailedSolutionDto"] | null;
};

function PracticeHistoryEntry({
  attempt,
  disabled,
  onReview,
}: {
  attempt: PracticeAttemptSummary;
  disabled: boolean;
  onReview: (attemptId: string) => void;
}) {
  return (
    <article
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-canvas p-3"
    >
      <div>
        <p className="text-sm font-semibold text-ink">{attempt.sourceTitle}</p>
        <p className="text-xs text-ink-secondary">
          {new Date(attempt.startedAt).toLocaleString()} ·{" "}
          {attempt.questionCount} questions ·{" "}
          {attempt.status === "in_progress"
            ? "In progress"
            : `${attempt.correctCount ?? 0}/${attempt.questionCount} correct`}
        </p>
      </div>
      <button
        type="button"
        disabled={disabled}
        onClick={() => onReview(attempt.id)}
        className="rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-semibold text-ink hover:border-accent disabled:opacity-50 cursor-pointer"
      >
        {attempt.status === "in_progress" ? "Resume" : "Review"}
      </button>
    </article>
  );
}

function isPastBoardQuestion(q: PracticeQuestion): boolean {
  return (q.tags ?? []).some((tag) => /past board/i.test(tag));
}

type PracticeQuestionGroup = {
  id: string;
  label: string;
  answerSource?: string;
  pastBoardExamLabel?: string;
  stem: string;
  diagram?: { svg: string; alt: string; caption?: string };
  image?: { url: string; alt: string; caption?: string };
  table?: { headers: unknown[]; rows: unknown[][] };
};

function pickRandomWithGroups(items: PracticeQuestion[]): PracticeQuestion[] {
  return shuffleProblemUnits(buildProblemUnits(items)).flatMap((unit) => unit);
}

function buildDisplayEntries(items: PracticeQuestion[]): Array<
  | {
      kind: "group";
      key: string;
      group: PracticeQuestionGroup;
      entries: Array<{ question: PracticeQuestion; index: number }>;
    }
  | { kind: "standalone"; question: PracticeQuestion; index: number }
> {
  const out: Array<
    | {
        kind: "group";
        key: string;
        group: PracticeQuestionGroup;
        entries: Array<{ question: PracticeQuestion; index: number }>;
      }
    | { kind: "standalone"; question: PracticeQuestion; index: number }
  > = [];
  const groupPos = new Map<string, number>();

  items.forEach((question, index) => {
    const key = problemGroupKeyForQuestion(question);
    const group = question.group as PracticeQuestionGroup | null | undefined;
    if (!key || !group) {
      out.push({ kind: "standalone", question, index });
      return;
    }
    const existingIdx = groupPos.get(key);
    if (existingIdx !== undefined) {
      const target = out[existingIdx];
      if (target && target.kind === "group") {
        target.entries.push({ question, index });
      }
      return;
    }
    groupPos.set(key, out.length);
    out.push({
      kind: "group",
      key,
      group,
      entries: [{ question, index }],
    });
  });

  return out;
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

function practiceSessionFromAttempt(attempt: PracticeAttempt): PracticeSession {
  return {
    attemptId: attempt.id,
    title: attempt.sourceTitle,
    questions: attempt.questions.map((question) => ({
      id: question.questionId,
      subjectId: "",
      subjectCode: question.subjectCode,
      sourceLessonId: null,
      lessonTitle: null,
      type: question.type,
      prompt: question.prompt,
      diagramSvg: question.diagramSvg,
      difficulty: "medium",
      tags: [],
      choices: question.choices,
      groupId: question.groupId ?? null,
      groupOrder: question.groupOrder ?? null,
      group: question.group ?? null,
    })),
    timed: attempt.timed,
    durationSeconds: attempt.durationSeconds ?? 0,
    expiresAt: attempt.expiresAt,
    pastBoardOnly: false,
    readOnly: attempt.status !== "in_progress",
  };
}

function practiceResultsFromAttempt(
  attempt: PracticeAttempt,
): Record<string, PracticeResult> {
  const results: Record<string, PracticeResult> = {};
  for (const question of attempt.questions) {
    if (
      question.isCorrect == null ||
      question.correctAnswer == null
    ) {
      continue;
    }
    results[question.questionId] = {
      correct: question.isCorrect,
      correctAnswer: question.correctAnswer,
      explanation: question.explanation ?? "",
      detailedSolution: question.detailedSolution,
    };
  }
  return results;
}

function practiceAnswersFromAttempt(
  attempt: PracticeAttempt,
): Record<string, string> {
  return Object.fromEntries(
    attempt.questions.map((question) => [
      question.questionId,
      question.selectedAnswer ?? "",
    ]),
  );
}

function PracticeCenter() {
  const { overview, isLoading, isError, programId } = usePrimaryProgram();
  const queryClient = useQueryClient();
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
  const [showRandomPracticeModeDialog, setShowRandomPracticeModeDialog] =
    useState(false);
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
  const [showPracticeHistoryDialog, setShowPracticeHistoryDialog] =
    useState(false);
  const practiceHistoryQuery = useQuery({
    queryKey: ["learning", "practice", "attempts", programId],
    enabled: Boolean(programId),
    queryFn: async () => {
      const res = await api.GET("/learning/practice/attempts", {
        params: { query: { programId } },
      });
      if (res.error || !res.data) {
        throw new Error("Unable to load practice history.");
      }
      return res.data;
    },
  });
  const timedPracticeHistory = practiceHistoryQuery.data?.filter(
    (attempt) => attempt.timed,
  );
  const latestPracticeAttempt = timedPracticeHistory?.[0];
  const previousPracticeAttempts = timedPracticeHistory?.slice(1) ?? [];
  const activeTimedAttempt = practiceHistoryQuery.data?.find(
    (attempt) => attempt.timed && attempt.status === "in_progress",
  );
  const activeAttemptQuery = useQuery({
    queryKey: ["learning", "practice", "attempt", activeTimedAttempt?.id],
    enabled: Boolean(activeTimedAttempt),
    queryFn: async () => {
      if (!activeTimedAttempt) throw new Error("Practice attempt not found.");
      const res = await api.GET(
        "/learning/practice/attempts/{attemptId}",
        { params: { path: { attemptId: activeTimedAttempt.id } } },
      );
      if (res.error || !res.data) {
        throw new Error("Unable to restore timed practice.");
      }
      return res.data;
    },
  });
  const restoredSession = useMemo(
    () =>
      activeTimedAttempt && activeAttemptQuery.data
        ? practiceSessionFromAttempt(activeAttemptQuery.data)
        : null,
    [activeAttemptQuery.data, activeTimedAttempt],
  );
  const restoredAnswers = useMemo(
    () =>
      activeTimedAttempt && activeAttemptQuery.data
        ? practiceAnswersFromAttempt(activeAttemptQuery.data)
        : null,
    [activeAttemptQuery.data, activeTimedAttempt],
  );
  const restoredResults = useMemo(
    () =>
      activeTimedAttempt && activeAttemptQuery.data
        ? practiceResultsFromAttempt(activeAttemptQuery.data)
        : null,
    [activeAttemptQuery.data, activeTimedAttempt],
  );
  const currentSession = session ?? restoredSession;
  const currentAnswers = session ? answers : restoredAnswers ?? answers;
  const currentResults = session ? results : restoredResults ?? results;
  const currentTimedSubmitted = session
    ? timedSubmitted
    : activeTimedAttempt && activeAttemptQuery.data
      ? activeAttemptQuery.data.status !== "in_progress"
      : timedSubmitted;
  const currentSecondsRemaining = secondsRemaining;
  const isRestoringPractice =
    practiceHistoryQuery.isLoading ||
    Boolean(activeTimedAttempt && activeAttemptQuery.isLoading);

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

  function renderLessonQuestionLimit(card: (typeof lessonCards)[number]) {
    const rawLimit = lessonQuestionLimits[card.id] ?? "";
    return (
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
    );
  }

  function renderGeneratorTopic(topic: SubjectTreeNode) {
    const subtree = topicSubtreeIds(topic);
    const branchIds = lessonCardIdsForTopic(topic);
    const selectedInBranch = branchIds.filter((id) =>
      effectiveSelectedLessonIds.includes(id),
    ).length;
    const allSelected =
      branchIds.length > 0 && selectedInBranch === branchIds.length;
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
                        <MathText text={card.title} />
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
                  {checked && renderLessonQuestionLimit(card)}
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
    if (effectiveSelectedLessonIds.length === 0) return [];
    const selectedSet = new Set(effectiveSelectedLessonIds);
    return filteredPool.filter((q) =>
      selectedSet.has(q.sourceLessonId ?? "unlinked"),
    );
  }, [effectiveSelectedLessonIds, filteredPool]);
  const selectedQuestionCount = useMemo(() => {
    if (effectiveSelectedLessonIds.length === 0) return 0;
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

  function applyPracticeAttempt(attempt: PracticeAttempt) {
    const nextSession = practiceSessionFromAttempt(attempt);
    setSession(nextSession);
    setAnswers(practiceAnswersFromAttempt(attempt));
    setResults(practiceResultsFromAttempt(attempt));
    setTimedSubmitted(attempt.status !== "in_progress");
    setSecondsRemaining(
      attempt.expiresAt
        ? Math.max(
            0,
            Math.ceil((new Date(attempt.expiresAt).getTime() - Date.now()) / 1000),
          )
        : 0,
    );
    setShowUnansweredConfirmation(false);
  }

  const createPracticeAttempt = useMutation({
    mutationFn: async (next: PracticeSessionStart) => {
      if (!programId) throw new Error("Program not found.");
      const res = await api.POST("/learning/practice/attempts", {
        body: {
          sourceType: "random",
          sourceId: programId,
          questionCount: next.questions.length,
          questionIds: next.questions.map((question) => question.id),
          sourceTitle: next.title,
          timed: next.timed,
          durationSeconds: next.timed ? next.durationSeconds : undefined,
        },
      });
      if (res.error || !res.data) {
        throw new Error("Unable to start practice.");
      }
      return res.data;
    },
    onSuccess: (attempt) => {
      applyPracticeAttempt(attempt);
      void queryClient.invalidateQueries({
        queryKey: ["learning", "practice", "attempts", programId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["learning", "overview", programId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["planner"],
      });
    },
  });

  const savePracticeAnswer = useMutation({
    scope: { id: "practice-attempt-answer" },
    mutationFn: async ({
      attemptId,
      questionId,
      answer,
    }: {
      attemptId: string;
      questionId: string;
      answer: string;
    }) => {
      const res = await api.PUT(
        "/learning/practice/attempts/{attemptId}/answers",
        {
          params: { path: { attemptId } },
          body: { questionId, answer },
        },
      );
      if (res.error) throw new Error("Unable to save practice answer.");
    },
  });

  const submitPracticeAttempt = useMutation({
    mutationFn: async ({
      attemptId,
      answers: submittedAnswers,
    }: {
      attemptId: string;
      answers: Array<{ questionId: string; answer: string }>;
      leaveAfterSubmit?: boolean;
    }) => {
      const res = await api.POST(
        "/learning/practice/attempts/{attemptId}/submit",
        {
          params: { path: { attemptId } },
          body: { answers: submittedAnswers },
        },
      );
      if (res.error || !res.data) {
        throw new Error("Unable to submit practice.");
      }
      return res.data;
    },
    onSuccess: (attempt, variables) => {
      applyPracticeAttempt(attempt);
      if (variables.leaveAfterSubmit) setSession(null);
      void queryClient.invalidateQueries({
        queryKey: ["learning", "practice", "attempts", programId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["learning", "overview", programId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["planner"],
      });
    },
    onSettled: () => setIsScoringTimed(false),
  });

  const loadPracticeAttempt = useMutation({
    mutationFn: async (attemptId: string) => {
      const res = await api.GET(
        "/learning/practice/attempts/{attemptId}",
        { params: { path: { attemptId } } },
      );
      if (res.error || !res.data) {
        throw new Error("Unable to load practice history.");
      }
      return res.data;
    },
    onSuccess: applyPracticeAttempt,
  });

  function reviewPracticeAttempt(attemptId: string) {
    setShowPracticeHistoryDialog(false);
    loadPracticeAttempt.mutate(attemptId);
  }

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

  const finishTimedSession = useCallback(() => {
    if (
      !currentSession?.timed ||
      currentSession.readOnly ||
      currentTimedSubmitted ||
      isScoringTimed
    ) {
      return;
    }
    setIsScoringTimed(true);
    submitPracticeAttempt.mutate({
      attemptId: currentSession.attemptId,
      answers: currentSession.questions.map((question) => ({
        questionId: question.id,
        answer: currentAnswers[question.id] ?? "",
      })),
    });
  }, [
    currentAnswers,
    currentSession,
    currentTimedSubmitted,
    isScoringTimed,
    submitPracticeAttempt,
  ]);

  useEffect(() => {
    if (
      !currentSession?.timed ||
      currentSession.readOnly ||
      currentTimedSubmitted ||
      !currentSession.expiresAt
    ) {
      return;
    }

    const updateRemaining = () => {
      const remaining = Math.max(
        0,
        Math.ceil(
          (new Date(currentSession.expiresAt!).getTime() - Date.now()) / 1000,
        ),
      );
      setSecondsRemaining(remaining);
      if (remaining === 0) {
        window.clearInterval(id);
        finishTimedSession();
      }
    };
    const id = window.setInterval(updateRemaining, 1000);
    updateRemaining();
    return () => window.clearInterval(id);
  }, [currentSession, currentTimedSubmitted, finishTimedSession]);

  function startSession(next: PracticeSessionStart) {
    createPracticeAttempt.mutate(next);
  }

  function openRandomPracticeModeDialog() {
    setTimedMode(false);
    setShowRandomPracticeModeDialog(true);
  }

  function updateAnswer(questionId: string, answer: string) {
    if (!session && restoredSession) setSession(restoredSession);
    setAnswers((prev) => ({
      ...currentAnswers,
      ...prev,
      [questionId]: answer,
    }));
    if (currentSession && !currentSession.readOnly) {
      savePracticeAnswer.mutate({
        attemptId: currentSession.attemptId,
        questionId,
        answer,
      });
    }
  }

  function leavePracticeSession() {
    if (!currentSession) return;
    if (currentSession.readOnly) {
      setSession(null);
      return;
    }
    submitPracticeAttempt.mutate({
      attemptId: currentSession.attemptId,
      answers: currentSession.questions.map((question) => ({
        questionId: question.id,
        answer: currentAnswers[question.id] ?? "",
      })),
      leaveAfterSubmit: true,
    });
  }

  function startRandomPractice(timed: boolean) {
    if (
      selectedQuestionCount === 0 ||
      (timed && selectedDurationSeconds === null)
    ) {
      return;
    }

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

    const picked = pickRandomWithGroups(candidatePool);
    startSession({
      title: `Random Practice (${picked.length} question${picked.length === 1 ? "" : "s"})`,
      questions: picked,
      timed,
      durationSeconds: timed
        ? selectedDurationSeconds ?? presetDurationMinutes * 60
        : 0,
      pastBoardOnly,
    });
  }

  const timedScore = useMemo(() => {
    if (!currentSession?.timed || !currentTimedSubmitted) return null;
    const correctCount = currentSession.questions.filter(
      (q) => currentResults[q.id]?.correct,
    ).length;
    const total = currentSession.questions.length;
    return {
      correct: correctCount,
      total,
      pct: total > 0 ? Math.round((correctCount / total) * 100) : 0,
    };
  }, [currentResults, currentSession, currentTimedSubmitted]);
  const unansweredQuestions = useMemo(
    () =>
      currentSession?.questions.flatMap((question, index) =>
        currentAnswers[question.id]?.trim()
          ? []
          : [{ question, number: index + 1 }],
      ) ?? [],
    [currentAnswers, currentSession],
  );

  function requestTimedFinish() {
    if (unansweredQuestions.length > 0) {
      setShowUnansweredConfirmation(true);
      return;
    }
    void finishTimedSession();
  }

  useEffect(() => {
    if (
      !showUnansweredConfirmation &&
      !showPracticeHistoryDialog &&
      !showRandomPracticeModeDialog
    ) {
      return;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setShowUnansweredConfirmation(false);
        setShowPracticeHistoryDialog(false);
        setShowRandomPracticeModeDialog(false);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    showPracticeHistoryDialog,
    showRandomPracticeModeDialog,
    showUnansweredConfirmation,
  ]);

  return (
    <WorkspaceShell title="Practice Center">
      <div className="space-y-6">
        {isLoading && (
          <div className="rounded-3xl bg-surface border border-[var(--border-subtle)] p-6 shadow-sm">
            <p className="text-sm text-ink-secondary">Loading practice...</p>
          </div>
        )}
        {isRestoringPractice && !currentSession && (
          <div
            role="status"
            className="rounded-3xl border border-[var(--border-subtle)] bg-surface p-6 shadow-sm"
          >
            <p className="text-sm text-ink-secondary">
              Restoring your active timed practice...
            </p>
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
        {(practiceHistoryQuery.isError || activeAttemptQuery.isError) && (
          <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
            Unable to load your practice history or restore your active timed
            practice. Refresh to try again.
          </p>
        )}
        {(createPracticeAttempt.isError ||
          savePracticeAnswer.isError ||
          submitPracticeAttempt.isError ||
          loadPracticeAttempt.isError) && (
          <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
            {savePracticeAnswer.isError
              ? "Your latest answer could not be saved. It will be retried when you change it or finish practice."
              : submitPracticeAttempt.isError
                ? "Practice could not be submitted. Your saved answers are safe—please retry."
                : createPracticeAttempt.isError
                  ? "Unable to start practice. Please retry."
                  : "Unable to open this practice history. Please retry."}
          </p>
        )}

        {overview &&
          !currentSession &&
          !activeTimedAttempt &&
          !isRestoringPractice && (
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
            <section
              aria-label="Practice history"
              className="rounded-3xl bg-surface border border-[var(--border-subtle)] p-6 shadow-sm space-y-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-bold text-ink">
                    Practice History
                  </h3>
                  <p className="text-xs text-ink-secondary">
                    Your latest timed practice session for this Program.
                  </p>
                </div>
                {previousPracticeAttempts.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowPracticeHistoryDialog(true)}
                    className="rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-semibold text-ink hover:border-accent cursor-pointer"
                  >
                    Show more ({previousPracticeAttempts.length})
                  </button>
                )}
              </div>
              {timedPracticeHistory?.length === 0 && (
                <p className="text-sm text-ink-muted">
                  Your completed timed practice sessions will appear here.
                </p>
              )}
              {latestPracticeAttempt && (
                <PracticeHistoryEntry
                  attempt={latestPracticeAttempt}
                  disabled={loadPracticeAttempt.isPending}
                  onReview={reviewPracticeAttempt}
                />
              )}
            </section>

            {showPracticeHistoryDialog &&
              previousPracticeAttempts.length > 0 && (
                <div
                  className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
                  onMouseDown={(event) => {
                    if (event.target === event.currentTarget) {
                      setShowPracticeHistoryDialog(false);
                    }
                  }}
                >
                  <section
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="previous-practice-history-title"
                    className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-[var(--border-subtle)] bg-surface p-5 shadow-2xl sm:p-6"
                  >
                    <header className="mb-4 flex items-center justify-between gap-4">
                      <div>
                        <h2
                          id="previous-practice-history-title"
                          className="font-display text-lg font-bold text-ink"
                        >
                          Previous practice sessions
                        </h2>
                        <p className="text-xs text-ink-secondary">
                          Your other recent timed practice sessions for this Program.
                        </p>
                      </div>
                      <button
                        type="button"
                        autoFocus
                        onClick={() => setShowPracticeHistoryDialog(false)}
                        className="rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-xs font-semibold text-ink"
                      >
                        Close
                      </button>
                    </header>
                    <div className="space-y-2">
                      {previousPracticeAttempts.map((attempt) => (
                        <PracticeHistoryEntry
                          key={attempt.id}
                          attempt={attempt}
                          disabled={loadPracticeAttempt.isPending}
                          onReview={reviewPracticeAttempt}
                        />
                      ))}
                    </div>
                  </section>
                </div>
              )}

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
                    Select lessons and choose a practice mode. Each session
                    includes all available questions unless you set a lesson
                    quantity.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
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
                  <div
                    role="group"
                    aria-label="Filter question source"
                    className="flex w-full flex-col gap-1 rounded-xl border border-[var(--border-subtle)] bg-canvas p-1 text-xs font-semibold sm:inline-flex sm:w-auto sm:flex-row"
                  >
                    <button
                      type="button"
                      onClick={() => setPastBoardOnly(false)}
                      className={`w-full rounded-lg px-3 py-1.5 text-center cursor-pointer sm:w-auto ${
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
                      className={`w-full rounded-lg px-3 py-1.5 text-center cursor-pointer sm:w-auto ${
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
              </div>

              {requestedLessonId || topicRoots.length === 0 ? (
                visibleLessonCards.length > 0 && (
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {visibleLessonCards.map((card) => {
                      const checked = effectiveSelectedLessonIds.includes(
                        card.id,
                      );
                      return (
                        <div
                          key={card.id}
                          className={`flex min-w-0 items-start justify-between gap-2.5 rounded-xl border p-3 text-xs ${
                            checked
                              ? "border-accent bg-surface-soft/50"
                              : "border-[var(--border-subtle)] bg-canvas"
                          }`}
                        >
                          <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5">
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
                                <MathText text={card.title} />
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
                          {checked && renderLessonQuestionLimit(card)}
                        </div>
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
                <button
                  type="button"
                  disabled={selectedQuestionCount === 0}
                  onClick={openRandomPracticeModeDialog}
                  className="rounded-xl bg-accent px-4 py-2.5 text-xs font-bold text-white hover:bg-accent-hover disabled:opacity-50 cursor-pointer"
                >
                  Generate Random Practice ({selectedQuestionCount})
                </button>
              </div>
            </section>

            {showRandomPracticeModeDialog && (
              <div
                className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
                onMouseDown={(event) => {
                  if (event.target === event.currentTarget) {
                    setShowRandomPracticeModeDialog(false);
                  }
                }}
              >
                <section
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="random-practice-mode-title"
                  className="w-full max-w-lg rounded-3xl border border-[var(--border-subtle)] bg-surface p-5 shadow-2xl sm:p-6"
                >
                  <header className="mb-4 flex items-center justify-between gap-4">
                    <div>
                      <h2
                        id="random-practice-mode-title"
                        className="font-display text-lg font-bold text-ink"
                      >
                        Choose practice mode
                      </h2>
                      <p className="text-xs text-ink-secondary">
                        Choose normal or timed practice before you start.
                      </p>
                    </div>
                    <button
                      type="button"
                      autoFocus
                      onClick={() => setShowRandomPracticeModeDialog(false)}
                      className="rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-xs font-semibold text-ink"
                    >
                      Close
                    </button>
                  </header>
                  <fieldset className="space-y-3">
                    <legend className="sr-only">Practice mode</legend>
                    <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-[var(--border-subtle)] bg-canvas p-3 text-sm text-ink">
                      <input
                        type="radio"
                        name="random-practice-mode"
                        checked={!timedMode}
                        onChange={() => setTimedMode(false)}
                        className="mt-0.5 h-4 w-4 accent-[#3E5F44]"
                      />
                      <span>
                        <span className="block font-semibold">
                          Normal practice
                        </span>
                        <span className="text-xs text-ink-secondary">
                          Practice without a timer.
                        </span>
                      </span>
                    </label>
                    <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-[var(--border-subtle)] bg-canvas p-3 text-sm text-ink">
                      <input
                        type="radio"
                        name="random-practice-mode"
                        checked={timedMode}
                        onChange={() => setTimedMode(true)}
                        className="mt-0.5 h-4 w-4 accent-[#3E5F44]"
                      />
                      <span>
                        <span className="block font-semibold">
                          Timed practice (Board Exam mode)
                        </span>
                        <span className="text-xs text-ink-secondary">
                          Finish before the countdown expires.
                        </span>
                      </span>
                    </label>
                  </fieldset>
                  {timedMode && (
                    <div className="mt-4 grid gap-1 text-xs font-semibold text-ink-secondary">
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
                        onChange={(event) => setDurationTime(event.target.value)}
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
                  <div className="mt-5 flex flex-wrap justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowRandomPracticeModeDialog(false)}
                      className="rounded-xl border border-[var(--border-subtle)] px-4 py-2.5 text-xs font-semibold text-ink-secondary hover:bg-surface-soft cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={selectedQuestionCount === 0 || invalidDurationTime}
                      onClick={() => {
                        const timed = timedMode;
                        setShowRandomPracticeModeDialog(false);
                        startRandomPractice(timed);
                      }}
                      className="rounded-xl bg-accent px-4 py-2.5 text-xs font-bold text-white hover:bg-accent-hover disabled:opacity-50 cursor-pointer"
                    >
                      {timedMode
                        ? "Start timed practice"
                        : "Start normal practice"}
                    </button>
                  </div>
                </section>
              </div>
            )}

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

          </>
        )}

        {currentSession && (
          <div className="rounded-3xl bg-surface border border-[var(--border-subtle)] p-6 shadow-sm space-y-5">
            <div className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-surface/95 pb-4 backdrop-blur">
              <div>
                {(!currentSession.timed || currentTimedSubmitted) && (
                  <button
                    type="button"
                    onClick={leavePracticeSession}
                    className="text-xs font-semibold text-accent hover:underline cursor-pointer"
                  >
                    ← Back to Practice Center
                  </button>
                )}
                <h2 className="mt-1 text-xl font-bold text-ink">
                  <MathText text={currentSession.title} />
                </h2>
                {currentSession.pastBoardOnly && (
                  <span className="mt-1 inline-block rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
                    Past Board Exams Only
                  </span>
                )}
              </div>

              {currentSession.timed && (
                <div className="flex items-center gap-3">
                  <span
                    className={`rounded-xl border px-3 py-1.5 font-mono text-sm font-bold tabular-nums ${
                      currentSecondsRemaining <= 60 && !currentTimedSubmitted
                        ? "border-red-300 bg-red-50 text-red-700"
                        : "border-[var(--border-subtle)] bg-canvas text-ink"
                    }`}
                  >
                    Time left: {formatTimer(currentSecondsRemaining)}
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
              {buildDisplayEntries(currentSession.questions).map((entry) => {
                const renderQuestionCard = (q: PracticeQuestion, idx: number, nested = false) => {
                  const res = currentResults[q.id];
                  const locked =
                    currentSession.readOnly ||
                    (currentSession.timed && currentTimedSubmitted);
                  return (
                    <div
                      key={q.id}
                      role="group"
                      aria-label={`Question ${idx + 1}`}
                      className={
                        nested
                          ? "border-t border-[var(--border-subtle)] p-5 space-y-3 first:border-t-0"
                          : "rounded-2xl border border-[var(--border-subtle)] bg-canvas p-5 space-y-3"
                      }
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
                          className="question-diagram rounded-xl border border-[var(--border-subtle)] bg-surface p-3 [&>svg]:mx-auto [&>svg]:max-w-full"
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
                              onClick={() => updateAnswer(q.id, choice)}
                              className={`rounded-xl border px-3 py-2 text-left text-xs font-medium cursor-pointer ${
                                currentAnswers[q.id] === choice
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
                          value={currentAnswers[q.id] ?? ""}
                          onChange={(e) => updateAnswer(q.id, e.target.value)}
                          className="w-full max-w-xs rounded-xl border border-[var(--border-subtle)] bg-surface px-3 py-2 text-sm text-ink"
                        />
                      )}

                      {!currentSession.timed && !currentSession.readOnly && (
                        <button
                          type="button"
                          disabled={!currentAnswers[q.id] || checkPractice.isPending}
                          onClick={() =>
                            checkPractice.mutate({
                              questionId: q.id,
                              answer: currentAnswers[q.id] ?? "",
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
                };

                if (entry.kind === "standalone") {
                  return renderQuestionCard(entry.question, entry.index, false);
                }

                return (
                  <section
                    key={`group-${entry.key}`}
                    aria-label={entry.group.label}
                    className="overflow-hidden rounded-2xl border border-accent/40 bg-canvas"
                  >
                    <div className="border-b border-[var(--border-subtle)] bg-surface-soft/60 p-5 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-full bg-accent px-2.5 py-0.5 text-[11px] font-bold text-white">
                            <MathText text={entry.group.label} />
                          </span>
                          {entry.group.answerSource && (
                            <span className="rounded-full border border-[var(--border-subtle)] bg-surface px-2.5 py-0.5 text-[11px] font-semibold text-ink-secondary">
                              <MathText text={entry.group.answerSource} />
                            </span>
                          )}
                          {entry.group.pastBoardExamLabel && (
                            <span className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
                              <MathText
                                text={`Past Board Exam · ${entry.group.pastBoardExamLabel}`}
                              />
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] font-semibold text-ink-muted">
                          {entry.entries.length} sub-question
                          {entry.entries.length === 1 ? "" : "s"}
                        </span>
                      </div>
                      <p className="text-sm leading-relaxed text-ink">
                        <MathText text={entry.group.stem} />
                      </p>
                      {entry.group.image?.url && (
                        <figure className="mt-2 rounded-xl border border-[var(--border-subtle)] bg-surface p-3 text-center">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={practiceImageUrl(entry.group.image.url)}
                            alt={entry.group.image.alt || entry.group.label}
                            className="mx-auto max-h-64 rounded-lg object-contain"
                          />
                          {entry.group.image.caption && (
                            <figcaption className="mt-2 text-xs text-ink-muted">
                              <MathText text={entry.group.image.caption} />
                            </figcaption>
                          )}
                        </figure>
                      )}
                      {entry.group.diagram?.svg && (
                        <figure className="question-diagram mt-2 rounded-xl border border-[var(--border-subtle)] bg-surface p-3 text-center">
                          <div
                            role="img"
                            aria-label={entry.group.diagram.alt || entry.group.label}
                            className="[&>svg]:mx-auto [&>svg]:max-w-full"
                            dangerouslySetInnerHTML={{
                              __html: entry.group.diagram.svg,
                            }}
                          />
                          {entry.group.diagram.caption && (
                            <figcaption className="mt-2 text-xs text-ink-muted">
                              <MathText text={entry.group.diagram.caption} />
                            </figcaption>
                          )}
                        </figure>
                      )}
                    </div>
                    <div>
                      {entry.entries.map((sub) =>
                        renderQuestionCard(sub.question, sub.index, true),
                      )}
                    </div>
                  </section>
                );
              })}
            </div>
            {currentSession.timed && !currentTimedSubmitted ? (
              <div
                role="group"
                aria-label="Timed practice actions"
                className="flex justify-end border-t border-[var(--border-subtle)] pt-4"
              >
                <button
                  type="button"
                  disabled={isScoringTimed || submitPracticeAttempt.isPending}
                  onClick={requestTimedFinish}
                  className="rounded-xl bg-accent px-4 py-2.5 text-xs font-bold text-white hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
                >
                  {isScoringTimed ? "Scoring..." : "Finish & Score"}
                </button>
              </div>
            ) : (
              !currentSession.readOnly && (
                <div
                  role="group"
                  aria-label="Practice completion actions"
                  className="flex justify-end border-t border-[var(--border-subtle)] pt-4"
                >
                  <button
                    type="button"
                    disabled={submitPracticeAttempt.isPending}
                    onClick={leavePracticeSession}
                    className="rounded-xl bg-accent px-4 py-2.5 text-xs font-bold text-white hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
                  >
                    {submitPracticeAttempt.isPending
                      ? "Saving..."
                      : "Finish & Save Practice"}
                  </button>
                </div>
              )
            )}
          </div>
        )}
        {showUnansweredConfirmation &&
          currentSession?.timed &&
          !currentTimedSubmitted && (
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

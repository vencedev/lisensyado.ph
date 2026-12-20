"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { MathText } from "@/components/content/MathText";
import { WorkspaceShell } from "@/components/shell/WorkspaceShell";
import { usePrimaryProgram } from "@/hooks/usePrimaryProgram";
import { api } from "@/lib/api";
import type { components } from "@/lib/api.types";

type StudyMethod = "pomodoro" | "deep_work" | "active_recall" | "spaced_rep";
type Topic = components["schemas"]["SubjectTreeDto"];
type StudyPlanner = components["schemas"]["StudyPlannerDto"];

const STUDY_METHODS: Array<{
  id: StudyMethod;
  name: string;
  detail: string;
  minutesPerLesson: number;
}> = [
  {
    id: "pomodoro",
    name: "Pomodoro 25/5",
    detail: "Focus in short rounds",
    minutesPerLesson: 25,
  },
  {
    id: "deep_work",
    name: "Deep Work 50/10",
    detail: "Long, focused blocks",
    minutesPerLesson: 50,
  },
  {
    id: "active_recall",
    name: "Active Recall",
    detail: "Retrieve before rereading",
    minutesPerLesson: 30,
  },
  {
    id: "spaced_rep",
    name: "Spaced Rep",
    detail: "Revisit topics over time",
    minutesPerLesson: 25,
  },
];

function getTopicIds(topic: Topic): Set<string> {
  const ids = new Set([topic.id]);
  const visit = (node: Topic) => {
    for (const child of node.children) {
      ids.add(child.id);
      visit(child);
    }
  };
  visit(topic);
  return ids;
}

function getErrorMessage(error: unknown, fallback: string): string {
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    return error.message;
  }
  return fallback;
}

function getTopicPriority(accuracyPct: number): "High" | "Medium" | "Maintain" {
  if (accuracyPct < 60) return "High";
  if (accuracyPct < 80) return "Medium";
  return "Maintain";
}

function formatDate(date: string): string {
  return new Date(`${date}T00:00:00`).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

export default function StudyPlannerPage() {
  const queryClient = useQueryClient();
  const { primaryProgram, programId, isLoading: programLoading, overview } =
    usePrimaryProgram();
  const [studyMethod, setStudyMethod] = useState<StudyMethod>("pomodoro");
  const [selectedTopicIds, setSelectedTopicIds] = useState<string[]>([]);
  const [activeTopicCode, setActiveTopicCode] = useState("all");
  const [activeQuestionIndex, setActiveQuestionIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [planGenerated, setPlanGenerated] = useState(false);

  const plannerQuery = useQuery({
    queryKey: ["planner", programId],
    enabled: Boolean(programId),
    refetchInterval: 5 * 60 * 1000,
    refetchIntervalInBackground: false,
    queryFn: async () => {
      if (!programId) throw new Error("Program not found");
      const res = await api.GET("/planner/programs/{programId}", {
        params: { path: { programId } },
      });
      if (res.error || !res.data) {
        throw new Error("Unable to load your study plan");
      }
      return res.data;
    },
  });

  const diagnosticQuery = useQuery({
    queryKey: ["learning", "practice", "diagnostics", programId],
    enabled: Boolean(programId),
    queryFn: async () => {
      if (!programId) throw new Error("Program not found");
      const res = await api.GET(
        "/learning/practice/diagnostics/latest",
        { params: { query: { programId } } },
      );
      if (res.error) throw new Error("Unable to load your latest diagnostic");
      return res.data ?? null;
    },
  });

  const planner = plannerQuery.data;
  const attempt = diagnosticQuery.data;
  const selectedTopics = useMemo(
    () =>
      (overview?.topics ?? []).filter((topic) =>
        selectedTopicIds.includes(topic.id),
      ),
    [overview?.topics, selectedTopicIds],
  );
  const topicLessonCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const topic of overview?.topics ?? []) {
      const subjectIds = getTopicIds(topic);
      counts.set(
        topic.id,
        overview?.lessons.filter((lesson) => subjectIds.has(lesson.subjectId))
          .length ?? 0,
      );
    }
    return counts;
  }, [overview]);
  const selectedSubjectIds = useMemo(
    () => new Set(selectedTopics.flatMap((topic) => Array.from(getTopicIds(topic)))),
    [selectedTopics],
  );
  const selectedLessons =
    overview?.lessons.filter(
      (lesson) =>
        selectedSubjectIds.has(lesson.subjectId) && !lesson.locked,
    ) ?? [];
  const remainingSelectedLessons = selectedLessons.filter(
    (lesson) => !lesson.completed,
  ).length;
  const daysUntilExam = planner?.daysUntilExam ?? null;
  const method = STUDY_METHODS.find((item) => item.id === studyMethod)!;
  const practiceActivityCount =
    selectedLessons.filter(
      (lesson) =>
        !lesson.practicePerfected &&
        (overview?.practiceQuestions ?? []).some(
          (question) => question.sourceLessonId === lesson.id,
        ),
    ).length +
    selectedTopics.filter((topic) =>
      (overview?.practiceQuestions ?? []).some(
        (question) =>
          question.sourceLessonId === null &&
          getTopicIds(topic).has(question.subjectId),
      ),
    ).length;
  const flashcardActivityCount =
    selectedLessons.filter((lesson) =>
      (overview?.flashcards ?? []).some(
        (card) => card.sourceLessonId === lesson.id,
      ),
    ).length +
    selectedTopics.filter((topic) =>
      (overview?.flashcards ?? []).some(
        (card) =>
          card.sourceLessonId === null && getTopicIds(topic).has(card.subjectId),
      ),
    ).length;
  const scheduleActivityCount =
    remainingSelectedLessons + practiceActivityCount + flashcardActivityCount;
  const averageLessonsPerDay =
    remainingSelectedLessons > 0
      ? Math.ceil(
          remainingSelectedLessons / Math.max(1, daysUntilExam ?? 7),
        )
      : 0;
  const estimatedTotalMinutes =
    remainingSelectedLessons * method.minutesPerLesson +
    practiceActivityCount * 20 +
    flashcardActivityCount * 15;
  const dailyMinutes = Math.min(
    600,
    Math.max(
      30,
      Math.ceil(estimatedTotalMinutes / Math.max(1, daysUntilExam ?? 7)),
    ),
  );

  const refreshPlanner = () => {
    void queryClient.invalidateQueries({ queryKey: ["planner", programId] });
    void queryClient.invalidateQueries({
      queryKey: ["planner", "today", programId],
    });
  };

  const startDiagnostic = useMutation({
    mutationFn: async () => {
      if (!programId) throw new Error("Program not found");
      if (selectedTopicIds.length !== 3) {
        throw new Error("Select exactly three Topics to start the diagnostic.");
      }
      const res = await api.POST("/learning/practice/diagnostics", {
        body: { programId, topicIds: selectedTopicIds },
      });
      if (!res.data) {
        throw new Error(
          "Unable to start the diagnostic. Check that every selected lesson has an eligible question.",
        );
      }
      return res.data;
    },
    onSuccess: (created) => {
      queryClient.setQueryData(
        ["learning", "practice", "diagnostics", programId],
        created,
      );
      setAnswers({});
      setActiveQuestionIndex(0);
      setActiveTopicCode("all");
    },
  });

  const generatePlan = useMutation({
    mutationFn: async () => {
      if (!programId) throw new Error("Program not found");
      const res = await api.POST("/planner/programs/{programId}/setup", {
        params: { path: { programId } },
        body: { dailyMinutes },
      });
      if (!res.data) {
        throw new Error("Unable to generate your adaptive plan.");
      }
      return res.data;
    },
    onSuccess: (updated: StudyPlanner) => {
      queryClient.setQueryData(["planner", programId], updated);
      setPlanGenerated(true);
      refreshPlanner();
    },
  });

  const submitDiagnostic = useMutation({
    mutationFn: async () => {
      if (!attempt) throw new Error("Diagnostic attempt not found");
      const res = await api.POST(
        "/learning/practice/attempts/{attemptId}/submit",
        {
          params: { path: { attemptId: attempt.id } },
          body: {
            answers: attempt.questions.map((question) => ({
              questionId: question.questionId,
              answer: answers[question.questionId] ?? "",
            })),
          },
        },
      );
      if (!res.data) {
        throw new Error(
          "Unable to submit your diagnostic.",
        );
      }
      return res.data;
    },
    onSuccess: (result) => {
      queryClient.setQueryData(
        ["learning", "practice", "diagnostics", programId],
        result,
      );
      void queryClient.invalidateQueries({
        queryKey: ["learning", "practice", "diagnostics", programId],
      });
      generatePlan.mutate();
    },
  });

  const questionTopics = useMemo(
    () => Array.from(new Set(attempt?.questions.map((q) => q.subjectCode) ?? [])),
    [attempt?.questions],
  );
  const visibleQuestions = useMemo(
    () =>
      (attempt?.questions ?? []).filter(
        (question) =>
          activeTopicCode === "all" ||
          question.subjectCode === activeTopicCode,
      ),
    [activeTopicCode, attempt?.questions],
  );
  const currentQuestion = visibleQuestions[activeQuestionIndex] ?? null;
  const answeredCount = attempt?.questions.filter((question) =>
    (answers[question.questionId] ?? "").trim(),
  ).length ?? 0;
  const reportTopics = useMemo(() => {
    if (attempt?.status !== "submitted") return [];
    const results = new Map<
      string,
      { correct: number; total: number }
    >();
    for (const question of attempt.questions) {
      const result = results.get(question.subjectCode) ?? {
        correct: 0,
        total: 0,
      };
      result.total += 1;
      if (question.isCorrect) result.correct += 1;
      results.set(question.subjectCode, result);
    }
    return Array.from(results, ([subjectCode, result]) => {
      const topic = (overview?.topics ?? []).find(
        (candidate) => candidate.code === subjectCode,
      );
      return {
        subjectCode,
        subjectName: topic?.name ?? subjectCode,
        ...result,
        accuracyPct: Math.round((result.correct / result.total) * 100),
      };
    }).sort((a, b) => a.accuracyPct - b.accuracyPct);
  }, [attempt, overview?.topics]);

  const targetExamDate = planner?.boardExamDate;
  const planMatchesDiagnostic =
    attempt?.status === "submitted" &&
    Boolean(
      planner?.setupCompletedAt &&
        attempt.submittedAt &&
        Date.parse(planner.setupCompletedAt) >= Date.parse(attempt.submittedAt),
    );
  const scheduleIsReady =
    attempt?.status === "submitted" && (planGenerated || planMatchesDiagnostic);
  const activeTopic = selectedTopics.find(
    (topic) => topic.code === currentQuestion?.subjectCode,
  );
  const allQuestionsAnswered =
    Boolean(attempt) && answeredCount === (attempt?.questionCount ?? 0);

  const loading =
    programLoading || plannerQuery.isLoading || diagnosticQuery.isLoading;

  return (
    <WorkspaceShell title="Study Planner">
      <div className="space-y-5">
        <header className="rounded-3xl border border-[var(--border-subtle)] bg-surface px-5 py-5 sm:px-7">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-accent">
                Plan · Diagnose · Adapt
              </p>
              <h1 className="mt-1 font-display text-2xl font-extrabold text-ink sm:text-3xl">
                Study Planner
              </h1>
              <p className="mt-2 max-w-2xl text-sm text-ink-secondary">
                Choose how you study, check one question from every lesson in
                three Topics, then let your results shape the schedule to your
                exam date.
              </p>
            </div>
            {primaryProgram && (
              <div className="rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-xs">
                <span className="font-bold text-ink">
                  {primaryProgram.code}
                </span>
                <span className="ml-2 text-ink-secondary">
                  {primaryProgram.name}
                </span>
              </div>
            )}
          </div>
          <ol
            aria-label="Study planner steps"
            className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4"
          >
            {[
              "Setup & method",
              "Diagnostic",
              "Priority report",
              "Adaptive schedule",
            ].map((label, index) => {
              const complete =
                index === 0
                  ? selectedTopicIds.length === 3
                  : index === 1
                    ? attempt?.status === "submitted"
                    : index === 2
                      ? attempt?.status === "submitted" && scheduleIsReady
                      : scheduleIsReady;
              return (
                <li
                  key={label}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${
                    complete
                      ? "border-accent/40 bg-accent/10 text-accent"
                      : "border-[var(--border-subtle)] bg-canvas text-ink-secondary"
                  }`}
                >
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-surface text-[10px] font-extrabold">
                    {complete ? "✓" : index + 1}
                  </span>
                  {label}
                </li>
              );
            })}
          </ol>
        </header>

        {loading && (
          <div className="grid gap-4 xl:grid-cols-2">
            {[0, 1, 2, 3].map((item) => (
              <div
                key={item}
                className="h-64 animate-pulse rounded-3xl border border-[var(--border-subtle)] bg-surface"
              />
            ))}
          </div>
        )}

        {plannerQuery.isError && (
          <p role="alert" className="rounded-2xl bg-red-50 p-4 text-sm text-red-800">
            {getErrorMessage(
              plannerQuery.error,
              "Unable to load your study plan.",
            )}
          </p>
        )}
        {diagnosticQuery.isError && (
          <p role="alert" className="rounded-2xl bg-red-50 p-4 text-sm text-red-800">
            {getErrorMessage(
              diagnosticQuery.error,
              "Unable to load your latest diagnostic.",
            )}
          </p>
        )}

        {!loading && overview && planner && (
          <div className="grid items-start gap-4 xl:grid-cols-2">
            <section
              aria-labelledby="study-planner-setup-title"
              className="overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-surface shadow-sm"
            >
              <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] px-5 py-4">
                <span className="rounded-md bg-surface-soft px-2 py-1 text-[11px] font-extrabold text-ink-secondary">
                  01
                </span>
                <h2
                  id="study-planner-setup-title"
                  className="font-display text-base font-bold text-ink"
                >
                  Setup &amp; Study Method
                </h2>
                <span className="rounded-full border border-[var(--border-subtle)] px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-ink-muted">
                  Configure
                </span>
              </div>
              <div className="space-y-5 p-4 sm:p-5">
                <fieldset>
                  <legend className="mb-2 text-xs font-bold text-ink">
                    Choose your study method
                  </legend>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {STUDY_METHODS.map((option) => (
                      <button
                        key={option.id}
                        type="button"
                        aria-pressed={studyMethod === option.id}
                        onClick={() => setStudyMethod(option.id)}
                        className={`min-h-[76px] rounded-xl border px-2 py-2 text-left transition-colors ${
                          studyMethod === option.id
                            ? "border-accent bg-accent/10"
                            : "border-[var(--border-subtle)] bg-canvas hover:border-accent/60"
                        }`}
                      >
                        <span className="block text-xs font-bold text-ink">
                          {option.name}
                        </span>
                        <span className="mt-1 block text-[10px] leading-snug text-ink-secondary">
                          {option.detail}
                        </span>
                        {studyMethod === option.id && (
                          <span className="mt-1 block text-[9px] font-extrabold uppercase tracking-wide text-accent">
                            Selected
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </fieldset>

                <div>
                  <h3 className="text-xs font-bold text-ink">
                    Exam timeline &amp; lesson workload
                  </h3>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    <div className="rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2.5">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
                        Target exam date
                      </p>
                      <p className="mt-1 text-sm font-bold text-ink">
                        {targetExamDate ? formatDate(targetExamDate) : "Not set"}
                      </p>
                    </div>
                    <div className="rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2.5">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
                        Time remaining
                      </p>
                      <p className="mt-1 text-sm font-bold text-accent">
                        {daysUntilExam === null
                          ? "Set an exam date"
                          : `${daysUntilExam} days`}
                      </p>
                    </div>
                  </div>
                </div>

                <fieldset>
                  <legend className="mb-2 text-xs font-bold text-ink">
                    Select 3 Topics for your diagnostic
                  </legend>
                  {overview.topics.length < 3 ? (
                    <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
                      This Program needs at least three top-level Topics before
                      The study planner can create the requested diagnostic.
                    </p>
                  ) : (
                    <div className="grid gap-2 sm:grid-cols-3">
                      {overview.topics.map((topic) => {
                        const checked = selectedTopicIds.includes(topic.id);
                        const count = topicLessonCounts.get(topic.id) ?? 0;
                        return (
                          <label
                            key={topic.id}
                            className={`flex cursor-pointer items-start gap-2 rounded-xl border p-3 ${
                              checked
                                ? "border-accent bg-accent/10"
                                : "border-[var(--border-subtle)] bg-canvas"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={
                                attempt?.status === "in_progress" ||
                                (!checked && selectedTopicIds.length >= 3)
                              }
                              onChange={(event) => {
                                setSelectedTopicIds((current) =>
                                  event.target.checked
                                    ? current.length < 3
                                      ? [...current, topic.id]
                                      : current
                                    : current.filter((id) => id !== topic.id),
                                );
                              }}
                              className="mt-0.5 h-4 w-4 accent-[#148f83]"
                            />
                            <span className="min-w-0">
                              <span className="block truncate text-xs font-bold text-ink">
                                {topic.code} · {topic.name}
                              </span>
                              <span className="mt-1 block text-[10px] text-ink-secondary">
                                {count} {count === 1 ? "lesson" : "lessons"}
                              </span>
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                  <p className="mt-2 text-[10px] text-ink-muted">
                    One eligible question is sampled from every lesson in the
                    selected Topics. All lessons must have an available
                    question.
                  </p>
                </fieldset>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
                  <p className="text-xs text-ink-secondary">
                    {scheduleActivityCount} study activities ·{" "}
                    {selectedTopics.reduce(
                      (sum, topic) => sum + (topicLessonCounts.get(topic.id) ?? 0),
                      0,
                    )}{" "}
                    lessons · estimated {dailyMinutes} min/day
                  </p>
                  <button
                    type="button"
                    disabled={
                      selectedTopicIds.length !== 3 ||
                      startDiagnostic.isPending ||
                      attempt?.status === "in_progress"
                    }
                    onClick={() => startDiagnostic.mutate()}
                    className="rounded-xl bg-accent px-4 py-2.5 text-xs font-bold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {attempt?.status === "in_progress"
                      ? "Diagnostic in progress"
                      : startDiagnostic.isPending
                        ? "Preparing diagnostic..."
                        : attempt?.status === "submitted"
                          ? "Retake diagnostic"
                          : "Start Diagnostic →"}
                  </button>
                </div>
                {startDiagnostic.isError && (
                  <p role="alert" className="rounded-xl bg-red-50 p-3 text-xs text-red-800">
                    {getErrorMessage(
                      startDiagnostic.error,
                      "Unable to start the diagnostic.",
                    )}
                  </p>
                )}
              </div>
            </section>

            <section
              aria-labelledby="study-planner-diagnostic-title"
              className="overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-surface shadow-sm"
            >
              <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] px-5 py-4">
                <span className="rounded-md bg-surface-soft px-2 py-1 text-[11px] font-extrabold text-ink-secondary">
                  02
                </span>
                <h2
                  id="study-planner-diagnostic-title"
                  className="font-display text-base font-bold text-ink"
                >
                  Diagnostic Exam
                </h2>
                <span className="rounded-full border border-[var(--border-subtle)] px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-ink-muted">
                  Assessment
                </span>
              </div>
              {attempt?.status === "in_progress" && currentQuestion ? (
                <div className="space-y-4 p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-ink-secondary">
                      {answeredCount} / {attempt.questionCount} answered
                    </p>
                    <span className="rounded-lg border border-[var(--border-subtle)] bg-canvas px-3 py-1.5 text-xs font-semibold text-ink">
                      {attempt.questionCount} items · Untimed
                    </span>
                  </div>
                  <div
                    className="h-2 overflow-hidden rounded-full bg-surface-soft"
                    role="progressbar"
                    aria-label="Diagnostic answer progress"
                    aria-valuemin={0}
                    aria-valuemax={attempt.questionCount}
                    aria-valuenow={answeredCount}
                  >
                    <div
                      className="h-full rounded-full bg-accent transition-[width]"
                      style={{
                        width: `${(answeredCount / attempt.questionCount) * 100}%`,
                      }}
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      aria-pressed={activeTopicCode === "all"}
                      onClick={() => {
                        setActiveTopicCode("all");
                        setActiveQuestionIndex(0);
                      }}
                      className={`rounded-full border px-3 py-1.5 text-[11px] font-bold ${
                        activeTopicCode === "all"
                          ? "border-accent bg-accent/10 text-accent"
                          : "border-[var(--border-subtle)] text-ink-secondary"
                      }`}
                    >
                      All Topics
                    </button>
                    {questionTopics.map((code) => (
                      <button
                        key={code}
                        type="button"
                        aria-pressed={activeTopicCode === code}
                        onClick={() => {
                          setActiveTopicCode(code);
                          setActiveQuestionIndex(0);
                        }}
                        className={`rounded-full border px-3 py-1.5 text-[11px] font-bold ${
                          activeTopicCode === code
                            ? "border-accent bg-accent/10 text-accent"
                            : "border-[var(--border-subtle)] text-ink-secondary"
                        }`}
                      >
                        {code}
                      </button>
                    ))}
                  </div>
                  <article className="rounded-2xl border border-[var(--border-subtle)] bg-canvas p-4 sm:p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-ink-muted">
                        Question {activeQuestionIndex + 1} of{" "}
                        {visibleQuestions.length}
                      </span>
                      <span className="rounded-full bg-accent/10 px-2.5 py-1 text-[10px] font-bold text-accent">
                        {activeTopic?.code ?? currentQuestion.subjectCode}
                      </span>
                    </div>
                    <div className="mt-4 text-sm leading-relaxed text-ink">
                      <MathText text={currentQuestion.prompt} />
                    </div>
                    {currentQuestion.diagramSvg && (
                      <div
                        className="my-4 overflow-x-auto"
                        dangerouslySetInnerHTML={{
                          __html: currentQuestion.diagramSvg,
                        }}
                      />
                    )}
                    {currentQuestion.type === "mcq" ? (
                      <div
                        role="radiogroup"
                        aria-label={`Answers for question ${activeQuestionIndex + 1}`}
                        className="mt-4 grid gap-2 sm:grid-cols-2"
                      >
                        {currentQuestion.choices.map((choice) => {
                          const isSelected =
                            answers[currentQuestion.questionId] === choice;
                          return (
                            <label
                              key={`${currentQuestion.questionId}-${choice}`}
                              className={`flex cursor-pointer items-start gap-2 rounded-xl border p-3 text-xs font-semibold ${
                                isSelected
                                  ? "border-accent bg-accent/10"
                                  : "border-[var(--border-subtle)] bg-surface hover:border-accent/60"
                              }`}
                            >
                              <input
                                type="radio"
                                name={`answer-${currentQuestion.questionId}`}
                                checked={isSelected}
                                onChange={() =>
                                  setAnswers((current) => ({
                                    ...current,
                                    [currentQuestion.questionId]: choice,
                                  }))
                                }
                                className="mt-0.5 accent-[#148f83]"
                              />
                              <span className="text-ink">
                                <MathText text={choice} />
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    ) : (
                      <label className="mt-4 block max-w-sm">
                        <span className="sr-only">Numerical answer</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={answers[currentQuestion.questionId] ?? ""}
                          onChange={(event) =>
                            setAnswers((current) => ({
                              ...current,
                              [currentQuestion.questionId]: event.target.value,
                            }))
                          }
                          className="w-full rounded-xl border border-[var(--border-subtle)] bg-surface px-3 py-2.5 text-sm text-ink"
                        />
                      </label>
                    )}
                  </article>
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      disabled={activeQuestionIndex === 0}
                      onClick={() =>
                        setActiveQuestionIndex((index) => Math.max(0, index - 1))
                      }
                      className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-bold text-ink-secondary disabled:opacity-40"
                    >
                      ← Previous
                    </button>
                    {activeQuestionIndex < visibleQuestions.length - 1 ? (
                      <button
                        type="button"
                        onClick={() =>
                          setActiveQuestionIndex((index) => index + 1)
                        }
                        className="rounded-xl bg-accent px-4 py-2 text-xs font-bold text-white"
                      >
                        Next Question →
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={!allQuestionsAnswered || submitDiagnostic.isPending}
                        onClick={() => submitDiagnostic.mutate()}
                        className="rounded-xl bg-accent px-4 py-2 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {submitDiagnostic.isPending
                          ? "Scoring..."
                          : "Submit Diagnostic"}
                      </button>
                    )}
                  </div>
                  {!allQuestionsAnswered && activeQuestionIndex === visibleQuestions.length - 1 && (
                    <p className="text-right text-[11px] text-ink-muted">
                      Answer all {attempt.questionCount} questions to submit.
                    </p>
                  )}
                  {submitDiagnostic.isError && (
                    <p role="alert" className="rounded-xl bg-red-50 p-3 text-xs text-red-800">
                      {getErrorMessage(
                        submitDiagnostic.error,
                        "Unable to submit your diagnostic.",
                      )}
                    </p>
                  )}
                </div>
              ) : attempt?.status === "submitted" ? (
                <div className="space-y-4 p-5">
                  <div className="rounded-2xl bg-accent/10 p-4">
                    <p className="text-[10px] font-extrabold uppercase tracking-wide text-accent">
                      Latest diagnostic completed
                    </p>
                    <p className="mt-1 text-2xl font-extrabold text-ink">
                      {attempt.correctCount ?? 0} / {attempt.questionCount}{" "}
                      <span className="text-base text-ink-secondary">
                        ({attempt.scorePercentage ?? 0}%)
                      </span>
                    </p>
                  </div>
                  <p className="text-xs leading-relaxed text-ink-secondary">
                    Your report below ranks the selected Topics by diagnostic
                    accuracy. Generate or refresh your plan to schedule the
                    weakest Topics first.
                  </p>
                </div>
              ) : (
                <div className="flex min-h-56 flex-col items-center justify-center p-6 text-center">
                  <p className="font-semibold text-ink">
                    Your diagnostic is ready when you are.
                  </p>
                  <p className="mt-2 max-w-sm text-xs leading-relaxed text-ink-secondary">
                    Select three Topics in Setup. The diagnostic includes one
                    question from every lesson, then show your results by Topic.
                  </p>
                </div>
              )}
            </section>

            <section
              aria-labelledby="study-planner-report-title"
              className="overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-surface shadow-sm"
            >
              <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] px-5 py-4">
                <span className="rounded-md bg-surface-soft px-2 py-1 text-[11px] font-extrabold text-ink-secondary">
                  03
                </span>
                <h2
                  id="study-planner-report-title"
                  className="font-display text-base font-bold text-ink"
                >
                  Diagnostic Report
                </h2>
                <span className="rounded-full border border-[var(--border-subtle)] px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-ink-muted">
                  Results
                </span>
              </div>
              {attempt?.status === "submitted" ? (
                <div className="space-y-4 p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded-full bg-accent/10 px-3 py-1 text-[10px] font-bold text-accent">
                      Auto-weighted plan
                    </span>
                    <span className="text-xs font-bold text-ink">
                      Diagnostic score: {attempt.scorePercentage ?? 0}% avg
                    </span>
                  </div>
                  <h3 className="text-xs font-bold text-ink">
                    Topic Priority &amp; Mastery Breakdown
                  </h3>
                  <div className="space-y-4">
                    {reportTopics.map((topic) => {
                      const priority = getTopicPriority(topic.accuracyPct);
                      const color =
                        priority === "High"
                          ? "#EF4444"
                          : priority === "Medium"
                            ? "#F59E0B"
                            : "#15998C";
                      return (
                        <div
                          key={topic.subjectCode}
                          className="grid grid-cols-[52px_1fr_auto] items-center gap-2 text-[11px]"
                        >
                          <span className="font-semibold text-ink">
                            {topic.subjectCode}
                          </span>
                          <div
                            role="meter"
                            aria-label={`${topic.subjectName} diagnostic accuracy`}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-valuenow={topic.accuracyPct}
                            className="h-2.5 overflow-hidden rounded-full bg-surface-soft"
                          >
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${topic.accuracyPct}%`,
                                backgroundColor: color,
                              }}
                            />
                          </div>
                          <span
                            className="min-w-24 text-right font-bold"
                            style={{ color }}
                          >
                            {topic.accuracyPct}% · {priority}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                  {reportTopics[0] && (
                    <p className="rounded-xl border border-[var(--border-subtle)] bg-canvas p-3 text-[11px] text-ink-secondary">
                      Priority assigned to {reportTopics[0].subjectCode}:{" "}
                      {reportTopics[0].total - reportTopics[0].correct} missed
                      items across {topicLessonCounts.get(
                        selectedTopics.find(
                          (topic) => topic.code === reportTopics[0].subjectCode,
                        )?.id ?? "",
                      ) ?? reportTopics[0].total}{" "}
                      lessons.
                    </p>
                  )}
                  {generatePlan.isError && (
                    <p role="alert" className="rounded-xl bg-red-50 p-3 text-xs text-red-800">
                      {getErrorMessage(
                        generatePlan.error,
                        "Unable to generate your adaptive plan.",
                      )}
                    </p>
                  )}
                  {generatePlan.isPending && (
                    <p role="status" className="text-xs text-ink-secondary">
                      Generating your adaptive schedule from these results...
                    </p>
                  )}
                  <p className="rounded-xl bg-canvas p-3 text-xs text-ink-secondary">
                    Your schedule updates automatically after each diagnostic.
                  </p>
                </div>
              ) : (
                <div className="flex min-h-56 flex-col items-center justify-center p-6 text-center">
                  <p className="font-semibold text-ink">
                    Your topic priorities will appear here.
                  </p>
                  <p className="mt-2 max-w-sm text-xs leading-relaxed text-ink-secondary">
                    Complete the diagnostic to see accuracy and identify which
                    Topics need attention first.
                  </p>
                </div>
              )}
            </section>

            <section
              aria-labelledby="study-planner-schedule-title"
              className="overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-surface shadow-sm"
            >
              <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] px-5 py-4">
                <span className="rounded-md bg-surface-soft px-2 py-1 text-[11px] font-extrabold text-ink-secondary">
                  04
                </span>
                <h2
                  id="study-planner-schedule-title"
                  className="font-display text-base font-bold text-ink"
                >
                  Adaptive Schedule
                </h2>
                <span className="rounded-full border border-[var(--border-subtle)] px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-ink-muted">
                  Calendar
                </span>
              </div>
              {scheduleIsReady ? (
                <div className="space-y-4 p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-[10px]">
                      <span className="rounded-full border border-[var(--border-subtle)] bg-canvas px-2.5 py-1 font-semibold text-ink">
                        {averageLessonsPerDay || "—"} lessons/day
                      </span>
                      <span className="rounded-full bg-emerald-100 px-2.5 py-1 font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
                        ● Adaptive: On
                      </span>
                      <span className="rounded-full bg-surface-soft px-2.5 py-1 font-semibold text-ink-secondary">
                        {method.name}
                      </span>
                    </div>
                    <span className="text-[10px] font-semibold text-ink-secondary">
                      Target:{" "}
                      {targetExamDate ? formatDate(targetExamDate) : "Set date in profile"}
                    </span>
                  </div>
                  {planner.schedule.length > 0 ? (
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {planner.schedule.map((item) => {
                        const topic = reportTopics.find(
                          (result) => result.subjectCode === item.subjectCode,
                        );
                        const activityLabel =
                          item.itemType === "practice"
                            ? "Practice problems"
                            : item.itemType === "flashcards"
                              ? "Flashcards"
                              : item.itemType === "mock_exam"
                                ? "Mock exam"
                                : "Lesson";
                        const color =
                          topic && topic.accuracyPct < 60
                            ? "border-l-red-500 bg-red-500/10"
                            : topic && topic.accuracyPct < 80
                              ? "border-l-amber-500 bg-amber-500/10"
                              : "border-l-teal-600 bg-teal-600/10";
                        return (
                          <article
                            key={item.id}
                            className={`rounded-xl border border-[var(--border-subtle)] border-l-4 p-3 ${color}`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[10px] font-bold text-ink-secondary">
                                {formatDate(item.scheduledDate)}
                              </span>
                              <span className="flex items-center gap-1.5">
                                <span className="rounded-full bg-surface-soft px-2 py-0.5 text-[9px] font-semibold text-ink-secondary">
                                  {activityLabel}
                                </span>
                                <span className="text-[10px] font-bold text-ink">
                                  {item.subjectCode}
                                </span>
                              </span>
                            </div>
                            <p className="mt-1 text-xs font-semibold text-ink">
                              {item.title.replace(/^Study Lesson: /, "")}
                            </p>
                            <p className="mt-1 text-[10px] text-ink-secondary">
                              {item.targetMinutes} min · {method.name}
                            </p>
                          </article>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="rounded-xl border border-[var(--border-subtle)] bg-canvas p-4 text-xs text-ink-secondary">
                      No incomplete, accessible lessons are scheduled. Update
                      the plan after adding lessons or recording new results.
                    </p>
                  )}
                  <p className="rounded-xl border border-[var(--border-subtle)] bg-canvas p-3 text-[11px] text-ink-secondary">
                    The adaptive schedule updates daily at 12:05 AM Manila time,
                    and whenever your exam date or diagnostic results change.
                  </p>
                  {generatePlan.isError && (
                    <p role="alert" className="text-xs text-red-700">
                      {getErrorMessage(
                        generatePlan.error,
                        "Unable to refresh your schedule.",
                      )}
                    </p>
                  )}
                </div>
              ) : (
                <div className="flex min-h-56 flex-col items-center justify-center p-6 text-center">
                  <p className="font-semibold text-ink">
                    Your schedule will be built from your report.
                  </p>
                  <p className="mt-2 max-w-sm text-xs leading-relaxed text-ink-secondary">
                    The planner spreads remaining lessons across the days before
                    your exam, giving weaker Topics earlier priority.
                  </p>
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </WorkspaceShell>
  );
}

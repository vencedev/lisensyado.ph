"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { MathText } from "@/components/content/MathText";
import { WorkspaceShell } from "@/components/shell/WorkspaceShell";
import { usePrimaryProgram } from "@/hooks/usePrimaryProgram";
import { api } from "@/lib/api";
import type { components } from "@/lib/api.types";

type StudyMethod = "chop_suey" | "adobo";
type StudyTechnique = "pomodoro" | "normal";
type Topic = components["schemas"]["SubjectTreeDto"];
type StudyPlanner = components["schemas"]["StudyPlannerDto"];

const STUDY_METHODS: Array<{
  id: StudyMethod;
  name: string;
  detail: string;
}> = [
  {
    id: "chop_suey",
    name: "\"Chop suey\" Method",
    detail:
      "After finishing one lesson from a topic, move to the next parent topic at the same level before cycling back to the first.",
  },
  {
    id: "adobo",
    name: "\"Adobo\" Method",
    detail:
      "Focus on one topic only. Do not move to the next topic until you finish all lessons of the current topic.",
  },
];

const STUDY_TECHNIQUES: Array<{
  id: StudyTechnique;
  name: string;
  detail: string;
  minutesPerLesson: number;
}> = [
  {
    id: "pomodoro",
    name: "Pomodoro",
    detail: "Study in focused 25-minute sessions, then take a 5-minute break.",
    minutesPerLesson: 25,
  },
  {
    id: "normal",
    name: "Normal mode",
    detail: "Study at a steady pace and take breaks whenever you need them.",
    minutesPerLesson: 45,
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
  const {
    primaryProgram,
    programId,
    isLoading: programLoading,
    overview,
  } = usePrimaryProgram();
  const [studyMethod, setStudyMethod] = useState<StudyMethod>("chop_suey");
  const [studyTechnique, setStudyTechnique] =
    useState<StudyTechnique>("pomodoro");
  const [pomodoroFocusMinutes, setPomodoroFocusMinutes] = useState(25);
  const [pomodoroShortBreakMinutes, setPomodoroShortBreakMinutes] = useState(5);
  const [pomodoroLongBreakMinutes, setPomodoroLongBreakMinutes] = useState(15);
  const [pomodoroCyclesBeforeLongBreak, setPomodoroCyclesBeforeLongBreak] =
    useState(4);
  const [setupStep, setSetupStep] = useState<1 | 2 | 3>(1);
  const [selectedTopicIds, setSelectedTopicIds] = useState<string[]>([]);
  const [activeTopicCode, setActiveTopicCode] = useState("all");
  const [activeQuestionIndex, setActiveQuestionIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [planGenerated, setPlanGenerated] = useState(false);
  const [isCreatePlanOpen, setIsCreatePlanOpen] = useState(false);
  const [isSubscriptionPromptOpen, setIsSubscriptionPromptOpen] =
    useState(false);
  const createPlanButtonRef = useRef<HTMLButtonElement>(null);
  const closeDialogButtonRef = useRef<HTMLButtonElement>(null);
  const closeSubscriptionPromptButtonRef = useRef<HTMLButtonElement>(null);

  const subscriptionsQuery = useQuery({
    queryKey: ["payments", "subscriptions"],
    enabled: Boolean(programId),
    queryFn: async () => {
      const res = await api.GET("/payments/subscriptions");
      if (res.error || !res.data) {
        throw new Error("Unable to check your subscription");
      }
      return res.data;
    },
  });
  const plansQuery = useQuery({
    queryKey: ["payments", "plans", programId],
    enabled: isSubscriptionPromptOpen && Boolean(programId),
    queryFn: async () => {
      const res = await api.GET("/payments/plans", {
        params: { query: { programId } },
      });
      if (res.error || !res.data) {
        throw new Error("Unable to load subscription options");
      }
      return res.data;
    },
  });
  useEffect(() => {
    if (!isCreatePlanOpen) return;
    const createPlanButton = createPlanButtonRef.current;
    closeDialogButtonRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsCreatePlanOpen(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      createPlanButton?.focus();
    };
  }, [isCreatePlanOpen]);

  useEffect(() => {
    if (!isSubscriptionPromptOpen) return;
    const createPlanButton = createPlanButtonRef.current;
    closeSubscriptionPromptButtonRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsSubscriptionPromptOpen(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      createPlanButton?.focus();
    };
  }, [isSubscriptionPromptOpen]);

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
      const res = await api.GET("/learning/practice/diagnostics/latest", {
        params: { query: { programId } },
      });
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
    () =>
      new Set(
        selectedTopics.flatMap((topic) => Array.from(getTopicIds(topic))),
      ),
    [selectedTopics],
  );
  const selectedLessons =
    overview?.lessons.filter(
      (lesson) => selectedSubjectIds.has(lesson.subjectId) && !lesson.locked,
    ) ?? [];
  const remainingSelectedLessons = selectedLessons.filter(
    (lesson) => !lesson.completed,
  ).length;
  const daysUntilExam = planner?.daysUntilExam ?? null;
  const method = STUDY_METHODS.find((item) => item.id === studyMethod)!;
  const technique = STUDY_TECHNIQUES.find((item) => item.id === studyTechnique)!;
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
          card.sourceLessonId === null &&
          getTopicIds(topic).has(card.subjectId),
      ),
    ).length;
  const scheduleActivityCount =
    remainingSelectedLessons + practiceActivityCount + flashcardActivityCount;
  const averageLessonsPerDay =
    remainingSelectedLessons > 0
      ? Math.ceil(remainingSelectedLessons / Math.max(1, daysUntilExam ?? 7))
      : 0;
  const estimatedTotalMinutes =
    remainingSelectedLessons *
      (studyTechnique === "pomodoro"
        ? pomodoroFocusMinutes
        : technique.minutesPerLesson) +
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
      setIsCreatePlanOpen(false);
      requestAnimationFrame(() => {
        const heading = document.getElementById(
          "study-planner-diagnostic-title",
        );
        heading?.scrollIntoView({ behavior: "smooth", block: "start" });
        heading?.focus();
      });
    },
  });

  const generatePlan = useMutation({
    mutationFn: async () => {
      if (!programId) throw new Error("Program not found");
      const res = await api.POST("/planner/programs/{programId}/setup", {
        params: { path: { programId } },
        body: {
          dailyMinutes,
          studyMethod,
          studyTechnique,
          pomodoroFocusMinutes: Math.min(
            90,
            Math.max(5, Math.round(pomodoroFocusMinutes || 25)),
          ),
          pomodoroShortBreakMinutes: Math.min(
            30,
            Math.max(1, Math.round(pomodoroShortBreakMinutes || 5)),
          ),
          pomodoroLongBreakMinutes: Math.min(
            60,
            Math.max(5, Math.round(pomodoroLongBreakMinutes || 15)),
          ),
          pomodoroCyclesBeforeLongBreak: Math.min(
            10,
            Math.max(2, Math.round(pomodoroCyclesBeforeLongBreak || 4)),
          ),
        },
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
        throw new Error("Unable to submit your diagnostic.");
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
    () =>
      Array.from(new Set(attempt?.questions.map((q) => q.subjectCode) ?? [])),
    [attempt?.questions],
  );
  const visibleQuestions = useMemo(
    () =>
      (attempt?.questions ?? []).filter(
        (question) =>
          activeTopicCode === "all" || question.subjectCode === activeTopicCode,
      ),
    [activeTopicCode, attempt?.questions],
  );
  const currentQuestion = visibleQuestions[activeQuestionIndex] ?? null;
  const answeredCount =
    attempt?.questions.filter((question) =>
      (answers[question.questionId] ?? "").trim(),
    ).length ?? 0;
  const reportTopics = useMemo(() => {
    if (attempt?.status !== "submitted") return [];
    const results = new Map<string, { correct: number; total: number }>();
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
  const loading =
    programLoading || plannerQuery.isLoading || diagnosticQuery.isLoading;

  return (
    <WorkspaceShell title="Study Planner">
      <div className="space-y-5">
        <h1 className="sr-only">Study Planner</h1>
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--border-subtle)] bg-surface p-4 shadow-sm">
          <div>
            <p className="font-display text-lg font-bold text-ink">
              {primaryProgram?.code
                ? `${primaryProgram.code} Study Plan`
                : "Your Study Plan"}
            </p>
            <p className="mt-1 text-sm text-ink-secondary">
              Choose a study technique and take a diagnostic to build your
              adaptive schedule.
            </p>
          </div>
          <button
            ref={createPlanButtonRef}
            type="button"
            disabled={
              !programId ||
              subscriptionsQuery.isPending ||
              subscriptionsQuery.isError
            }
            onClick={() => {
              const hasActiveSubscription = subscriptionsQuery.data?.some(
                (subscription) =>
                  subscription.programId === programId &&
                  subscription.status === "active" &&
                  Date.parse(subscription.endsAt) > Date.now(),
              );
              if (hasActiveSubscription) {
                if (planner?.setupCompleted) {
                  setStudyMethod(planner.studyMethod);
                  setStudyTechnique(planner.studyTechnique);
                  setPomodoroFocusMinutes(planner.pomodoroFocusMinutes);
                  setPomodoroShortBreakMinutes(
                    planner.pomodoroShortBreakMinutes,
                  );
                  setPomodoroLongBreakMinutes(planner.pomodoroLongBreakMinutes);
                  setPomodoroCyclesBeforeLongBreak(
                    planner.pomodoroCyclesBeforeLongBreak,
                  );
                }
                setSetupStep(1);
                setIsCreatePlanOpen(true);
              } else {
                setIsSubscriptionPromptOpen(true);
              }
            }}
            className="rounded-xl bg-accent px-5 py-3 text-sm font-bold text-white hover:opacity-90"
          >
            Create Study Plan
          </button>
        </section>
        {subscriptionsQuery.isError && (
          <p
            role="alert"
            className="rounded-2xl bg-red-50 p-4 text-sm text-red-800"
          >
            Unable to verify your subscription. Refresh the page to try again.
          </p>
        )}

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
          <p
            role="alert"
            className="rounded-2xl bg-red-50 p-4 text-sm text-red-800"
          >
            {getErrorMessage(
              plannerQuery.error,
              "Unable to load your study plan.",
            )}
          </p>
        )}
        {diagnosticQuery.isError && (
          <p
            role="alert"
            className="rounded-2xl bg-red-50 p-4 text-sm text-red-800"
          >
            {getErrorMessage(
              diagnosticQuery.error,
              "Unable to load your latest diagnostic.",
            )}
          </p>
        )}

        {!loading && overview && planner && (
          <div className="grid items-start gap-4 xl:grid-cols-2">
            {isSubscriptionPromptOpen && (
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="planner-subscription-title"
                onClick={(event) => {
                  if (event.target === event.currentTarget) {
                    setIsSubscriptionPromptOpen(false);
                  }
                }}
                className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
              >
                <section className="max-h-[90vh] w-full max-w-xl space-y-5 overflow-y-auto rounded-3xl border border-[var(--border-subtle)] bg-surface p-5 shadow-2xl sm:p-6">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-accent">
                        Subscription options
                      </p>
                      <h2
                        id="planner-subscription-title"
                        className="mt-1 font-display text-xl font-bold text-ink"
                      >
                        Unlock your full Study Plan
                      </h2>
                      <p className="mt-1 text-sm text-ink-secondary">
                        An active {primaryProgram?.code} subscription unlocks
                        all lessons for your diagnostic and adaptive schedule.
                      </p>
                    </div>
                    <button
                      ref={closeSubscriptionPromptButtonRef}
                      type="button"
                      onClick={() => setIsSubscriptionPromptOpen(false)}
                      aria-label="Close subscription options"
                      className="rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-sm text-ink-secondary hover:bg-canvas"
                    >
                      ✕
                    </button>
                  </div>
                  {plansQuery.isLoading ? (
                    <p role="status" className="text-sm text-ink-secondary">
                      Loading subscription options...
                    </p>
                  ) : plansQuery.isError ? (
                    <p role="alert" className="text-sm text-red-700">
                      {getErrorMessage(
                        plansQuery.error,
                        "Unable to load subscription options.",
                      )}
                    </p>
                  ) : plansQuery.data?.length ? (
                    <ul className="space-y-2">
                      {plansQuery.data.map((plan) => (
                        <li
                          key={plan.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-canvas p-4"
                        >
                          <div>
                            <p className="font-semibold text-ink">
                              {plan.name}
                            </p>
                            <p className="mt-1 text-xs text-ink-secondary">
                              PHP {plan.pricePhp} ·{" "}
                              {plan.durationType === "seasonal"
                                ? `until Board Exam (${plan.seasonalBoardExamDate})`
                                : `${plan.durationDays} days`}
                            </p>
                            {plan.description && (
                              <p className="mt-1 text-xs text-ink-secondary">
                                {plan.description}
                              </p>
                            )}
                          </div>
                          <Link
                            href="/billing#billing"
                            className="rounded-lg bg-accent px-3 py-2 text-xs font-bold text-white hover:opacity-90"
                          >
                            View payment options
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-ink-secondary">
                      No subscription plans are currently available for this
                      Program.
                    </p>
                  )}
                  {overview.lessons.some(
                    (lesson) => lesson.isFreePreview && !lesson.locked,
                  ) && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsSubscriptionPromptOpen(false);
                        setSetupStep(1);
                        setIsCreatePlanOpen(true);
                      }}
                      className="w-full rounded-xl border border-[var(--border-subtle)] px-4 py-2.5 text-sm font-semibold text-ink-secondary hover:bg-canvas"
                    >
                      Continue with free lessons
                    </button>
                  )}
                </section>
              </div>
            )}
            {isCreatePlanOpen && (
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="create-study-plan-title"
                onClick={(event) => {
                  if (event.target === event.currentTarget) {
                    setIsCreatePlanOpen(false);
                  }
                }}
                className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
              >
                <section className="max-h-[90vh] w-full max-w-2xl space-y-5 overflow-y-auto rounded-3xl border border-[var(--border-subtle)] bg-surface p-5 shadow-2xl sm:p-6">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-accent">
                        Study plan setup · Step {setupStep} of 3
                      </p>
                      <h2
                        id="create-study-plan-title"
                        className="mt-1 font-display text-xl font-bold text-ink"
                      >
                        Create Study Plan
                      </h2>
                      <p className="mt-1 text-sm text-ink-secondary">
                        {setupStep === 1
                          ? "Step 1: Choose how you want to move across your topics."
                          : setupStep === 2
                            ? "Step 2: Choose your session pacing technique."
                            : "Step 3: Select three Topics before starting your diagnostic."}
                      </p>
                    </div>
                    <button
                      ref={closeDialogButtonRef}
                      type="button"
                      onClick={() => setIsCreatePlanOpen(false)}
                      aria-label="Close study plan setup"
                      className="rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-sm text-ink-secondary hover:bg-canvas"
                    >
                      ✕
                    </button>
                  </div>

                  {/* Step progress bar */}
                  <div className="flex items-center gap-2" aria-label="Setup steps">
                    {([
                      { step: 1 as const, label: "Method" },
                      { step: 2 as const, label: "Technique" },
                      { step: 3 as const, label: "Topics" },
                    ]).map((item) => {
                      const isActive = setupStep === item.step;
                      const isDone = setupStep > item.step;
                      return (
                        <button
                          key={item.step}
                          type="button"
                          onClick={() => setSetupStep(item.step)}
                          aria-current={isActive ? "step" : undefined}
                          className={`flex min-w-0 flex-1 flex-col items-center gap-1 rounded-xl border px-2 py-2 text-center text-xs font-semibold transition-colors sm:flex-row sm:items-center sm:gap-2 sm:px-3 sm:text-left ${
                            isActive
                              ? "border-accent bg-accent/10 text-ink"
                              : isDone
                                ? "border-accent/40 bg-canvas text-accent"
                                : "border-[var(--border-subtle)] bg-canvas text-ink-secondary"
                          }`}
                        >
                          <span
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                              isActive || isDone
                                ? "bg-accent text-white"
                                : "bg-surface-soft text-ink-secondary"
                            }`}
                          >
                            {isDone ? "✓" : item.step}
                          </span>
                          <span className="min-w-0 break-words">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {setupStep === 1 && (
                    <fieldset className="min-w-0">
                      <legend className="mb-2 text-xs font-bold text-ink">
                        Choose your study method
                      </legend>
                      <div className="grid gap-3 sm:grid-cols-2">
                        {STUDY_METHODS.map((option) => (
                          <button
                            key={option.id}
                            type="button"
                            aria-pressed={studyMethod === option.id}
                            onClick={() => setStudyMethod(option.id)}
                            className={`min-h-28 rounded-xl border p-4 text-left transition-colors ${
                              studyMethod === option.id
                                ? "border-accent bg-accent/10"
                                : "border-[var(--border-subtle)] bg-canvas hover:border-accent/60"
                            }`}
                          >
                            <span className="block text-xs font-bold text-ink">
                              {option.name}
                            </span>
                            <span className="mt-2 block text-xs leading-relaxed text-ink-secondary">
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
                  )}

                  {setupStep === 2 && (
                    <fieldset className="min-w-0 space-y-4">
                      <legend className="mb-2 text-xs font-bold text-ink">
                        Choose your study technique
                      </legend>
                      <div className="grid gap-3 sm:grid-cols-2">
                        {STUDY_TECHNIQUES.map((option) => (
                          <button
                            key={option.id}
                            type="button"
                            aria-pressed={studyTechnique === option.id}
                            onClick={() => setStudyTechnique(option.id)}
                            className={`min-h-28 rounded-xl border p-4 text-left transition-colors ${
                              studyTechnique === option.id
                                ? "border-accent bg-accent/10"
                                : "border-[var(--border-subtle)] bg-canvas hover:border-accent/60"
                            }`}
                          >
                            <span className="block text-xs font-bold text-ink">
                              {option.name}
                            </span>
                            <span className="mt-2 block text-xs leading-relaxed text-ink-secondary">
                              {option.detail}
                            </span>
                            {studyTechnique === option.id && (
                              <span className="mt-1 block text-[9px] font-extrabold uppercase tracking-wide text-accent">
                                Selected
                              </span>
                            )}
                          </button>
                        ))}
                      </div>

                      {studyTechnique === "pomodoro" && (
                        <div className="rounded-xl border border-[var(--border-subtle)] bg-canvas p-4 space-y-2.5">
                          <p className="text-xs font-bold text-ink">
                            Customize Pomodoro timer
                          </p>
                          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
                            <label className="grid gap-1 font-semibold text-ink-secondary">
                              Focus (min)
                              <input
                                type="number"
                                min={5}
                                max={90}
                                value={pomodoroFocusMinutes}
                                onChange={(e) =>
                                  setPomodoroFocusMinutes(
                                    Number(e.target.value),
                                  )
                                }
                                className="rounded-lg border border-[var(--border-subtle)] bg-surface px-2.5 py-1.5 text-xs text-ink"
                              />
                            </label>
                            <label className="grid gap-1 font-semibold text-ink-secondary">
                              Short break
                              <input
                                type="number"
                                min={1}
                                max={30}
                                value={pomodoroShortBreakMinutes}
                                onChange={(e) =>
                                  setPomodoroShortBreakMinutes(
                                    Number(e.target.value),
                                  )
                                }
                                className="rounded-lg border border-[var(--border-subtle)] bg-surface px-2.5 py-1.5 text-xs text-ink"
                              />
                            </label>
                            <label className="grid gap-1 font-semibold text-ink-secondary">
                              Long break
                              <input
                                type="number"
                                min={5}
                                max={60}
                                value={pomodoroLongBreakMinutes}
                                onChange={(e) =>
                                  setPomodoroLongBreakMinutes(
                                    Number(e.target.value),
                                  )
                                }
                                className="rounded-lg border border-[var(--border-subtle)] bg-surface px-2.5 py-1.5 text-xs text-ink"
                              />
                            </label>
                            <label className="grid gap-1 font-semibold text-ink-secondary">
                              Cycles / long
                              <input
                                type="number"
                                min={2}
                                max={10}
                                value={pomodoroCyclesBeforeLongBreak}
                                onChange={(e) =>
                                  setPomodoroCyclesBeforeLongBreak(
                                    Number(e.target.value),
                                  )
                                }
                                className="rounded-lg border border-[var(--border-subtle)] bg-surface px-2.5 py-1.5 text-xs text-ink"
                              />
                            </label>
                          </div>
                          <p className="text-[10px] text-ink-muted">
                            A floating heartbeat Pomodoro timer appears across your study pages when Pomodoro is active.
                          </p>
                        </div>
                      )}
                    </fieldset>
                  )}

                  {setupStep === 3 && (
                    <fieldset className="min-w-0">
                      <legend className="mb-2 text-xs font-bold text-ink">
                        Select 3 Topics for your diagnostic
                      </legend>
                      {overview.topics.length < 3 ? (
                        <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
                          This Program needs at least three top-level Topics
                          before The study planner can create the requested
                          diagnostic.
                        </p>
                      ) : (
                        <div className="grid gap-2 sm:grid-cols-3">
                          {overview.topics.map((topic) => {
                            const checked = selectedTopicIds.includes(topic.id);
                            const count = topicLessonCounts.get(topic.id) ?? 0;
                            return (
                              <label
                                key={topic.id}
                                className={`flex min-w-0 cursor-pointer items-start gap-2 rounded-xl border p-3 ${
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
                                  <span className="block break-words text-xs font-bold text-ink">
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
                        The diagnostic follows LisensyadoPH&apos;s lesson-based
                        format: one eligible question from each lesson in your
                        selected Topics. Each lesson contributes one question.
                      </p>
                    </fieldset>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
                    <div className="flex items-center gap-3">
                      {setupStep > 1 ? (
                        <button
                          type="button"
                          onClick={() =>
                            setSetupStep((s) => (s === 3 ? 2 : 1))
                          }
                          className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-semibold text-ink hover:bg-canvas"
                        >
                          ← Back
                        </button>
                      ) : (
                        <p className="text-xs text-ink-secondary">
                          {method.name} · {technique.name}
                        </p>
                      )}
                      {setupStep === 3 && (
                        <p className="text-xs text-ink-secondary">
                          {scheduleActivityCount} activities ·{" "}
                          {selectedTopics.reduce(
                            (sum, topic) =>
                              sum + (topicLessonCounts.get(topic.id) ?? 0),
                            0,
                          )}{" "}
                          lessons · ~{dailyMinutes} min/day
                        </p>
                      )}
                    </div>
                    {setupStep < 3 ? (
                      <button
                        type="button"
                        onClick={() => setSetupStep((s) => (s === 1 ? 2 : 3))}
                        className="rounded-xl bg-accent px-5 py-2.5 text-xs font-bold text-white hover:bg-accent-hover cursor-pointer"
                      >
                        Next →
                      </button>
                    ) : (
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
                            ? "Run Diagnostic Again →"
                            : "Run Diagnostic →"}
                    </button>
                    )}
                  </div>
                  {startDiagnostic.isError && (
                    <p
                      role="alert"
                      className="rounded-xl bg-red-50 p-3 text-xs text-red-800"
                    >
                      {getErrorMessage(
                        startDiagnostic.error,
                        "Unable to start the diagnostic.",
                      )}
                    </p>
                  )}
                </section>
              </div>
            )}

            <section
              aria-labelledby="study-planner-diagnostic-title"
              className="overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-surface shadow-sm"
            >
              <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] px-5 py-4">
                <h2
                  id="study-planner-diagnostic-title"
                  tabIndex={-1}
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
                        className="question-diagram my-4 overflow-x-auto rounded-xl dark:p-3"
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
                        setActiveQuestionIndex((index) =>
                          Math.max(0, index - 1),
                        )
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
                        {(answers[currentQuestion.questionId] ?? "").trim()
                          ? "Next Question →"
                          : "Skip Question →"}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={submitDiagnostic.isPending}
                        onClick={() => submitDiagnostic.mutate()}
                        className="rounded-xl bg-accent px-4 py-2 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {submitDiagnostic.isPending
                          ? "Scoring..."
                          : answeredCount < attempt.questionCount
                            ? "Submit with Skipped Questions"
                            : "Submit Diagnostic"}
                      </button>
                    )}
                  </div>
                  {answeredCount < attempt.questionCount && (
                    <p className="text-right text-[11px] text-ink-muted">
                      {attempt.questionCount - answeredCount} skipped questions
                      will count as incorrect when scored.
                    </p>
                  )}
                  {submitDiagnostic.isError && (
                    <p
                      role="alert"
                      className="rounded-xl bg-red-50 p-3 text-xs text-red-800"
                    >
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
                      items across{" "}
                      {topicLessonCounts.get(
                        selectedTopics.find(
                          (topic) => topic.code === reportTopics[0].subjectCode,
                        )?.id ?? "",
                      ) ?? reportTopics[0].total}{" "}
                      lessons.
                    </p>
                  )}
                  {generatePlan.isError && (
                    <p
                      role="alert"
                      className="rounded-xl bg-red-50 p-3 text-xs text-red-800"
                    >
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
                        {planner.schedule.length} study activities
                      </span>
                      <span className="rounded-full border border-[var(--border-subtle)] bg-canvas px-2.5 py-1 font-semibold text-ink">
                        {averageLessonsPerDay || "—"} lessons/day
                      </span>
                      <span className="rounded-full bg-emerald-100 px-2.5 py-1 font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
                        ● Adaptive: On
                      </span>
                      <span className="rounded-full bg-surface-soft px-2.5 py-1 font-semibold text-ink-secondary">
                        {planner.studyMethod === "adobo"
                          ? "\"Adobo\" Method"
                          : "\"Chop suey\" Method"}{" "}
                        ·{" "}
                        {planner.studyTechnique === "normal"
                          ? "Normal mode"
                          : `Pomodoro (${planner.pomodoroFocusMinutes}/${planner.pomodoroShortBreakMinutes}/${planner.pomodoroLongBreakMinutes}m)`}
                      </span>
                    </div>
                    <span className="text-[10px] font-semibold text-ink-secondary">
                      Target:{" "}
                      {targetExamDate
                        ? formatDate(targetExamDate)
                        : "Set date in profile"}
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
                              {item.targetMinutes} min ·{" "}
                              {planner.studyTechnique === "normal"
                                ? "Normal mode"
                                : "Pomodoro"}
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

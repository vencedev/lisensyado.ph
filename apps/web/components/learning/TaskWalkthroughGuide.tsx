"use client";

import { usePathname } from "next/navigation";
import { useState, useSyncExternalStore } from "react";

interface WalkthroughStep {
  title: string;
  detail: string;
}

interface WalkthroughConfig {
  key: string;
  badge: string;
  title: string;
  subtitle: string;
  steps: WalkthroughStep[];
}

const STORAGE_KEY = "lisensyado_walkthrough_dismissed_v1";

const WALKTHROUGHS: Array<{
  match: (pathname: string) => boolean;
  config: WalkthroughConfig;
}> = [
  {
    match: (p) => p.startsWith("/modules") || p.startsWith("/learn"),
    config: {
      key: "modules",
      badge: "Lesson Guide",
      title: "How to complete a Lesson",
      subtitle: "Follow these steps to finish a lesson and update your study plan.",
      steps: [
        {
          title: "Pick your topic & lesson",
          detail:
            "Select a subject card above, then open the next unlocked lesson in your study path.",
        },
        {
          title: "Study & activate flashcards",
          detail:
            "Read the lesson notes, formulas, and examples. Activate any helpful flashcards as you go.",
        },
        {
          title: "Mark lesson complete",
          detail:
            "Click \"Mark lesson complete\" at the bottom of the lesson to record progress and clear it from Recommended Studies.",
        },
      ],
    },
  },
  {
    match: (p) => p.startsWith("/practice"),
    config: {
      key: "practice",
      badge: "Practice Guide",
      title: "How to complete a Practice Task",
      subtitle: "Finish a practice set to record your score and clear your scheduled task.",
      steps: [
        {
          title: "Choose your source",
          detail:
            "Start the pre-selected lesson practice, pick a topic/lesson set, or build a Random Practice session.",
        },
        {
          title: "Answer the questions",
          detail:
            "Work through each item (and any grouped problems) at your own pace or in timed board-exam mode.",
        },
        {
          title: "Submit Practice",
          detail:
            "Click \"Submit\" when finished so your attempt is graded and your Practice task is automatically marked complete.",
        },
      ],
    },
  },
  {
    match: (p) => p.startsWith("/flash-cards"),
    config: {
      key: "flash-cards",
      badge: "Flashcards Guide",
      title: "How to complete Flashcards",
      subtitle: "Review and rate your active cards to log your recall session.",
      steps: [
        {
          title: "Activate cards if empty",
          detail:
            "If no cards appear for a lesson, open that lesson in Subjects & Lessons and activate flashcards first.",
        },
        {
          title: "Flip to recall",
          detail:
            "Read the prompt, try recalling the formula or concept, then flip the card to check the answer.",
        },
        {
          title: "Rate your recall",
          detail:
            "Choose Again, Hard, Good, or Easy to save your review and mark the Flashcards task complete.",
        },
      ],
    },
  },
  {
    match: (p) => p.startsWith("/mock-exams"),
    config: {
      key: "mock-exams",
      badge: "Mock Exam Guide",
      title: "How to complete a Mock Exam",
      subtitle: "Simulate board-exam conditions and save your official score.",
      steps: [
        {
          title: "Review guidelines & start",
          detail:
            "Check the exam requirements if available, then click Start on an available Mock Exam.",
        },
        {
          title: "Complete within the timer",
          detail:
            "Answer each question carefully; your progress is saved as you move through the exam.",
        },
        {
          title: "Submit exam",
          detail:
            "Submit before time runs out to generate your score breakdown and complete the Mock Exam task.",
        },
      ],
    },
  },
  {
    match: (p) => p.startsWith("/planner"),
    config: {
      key: "planner",
      badge: "Planner Guide",
      title: "How your Study Planner works",
      subtitle: "Keep your calendar and daily recommendations in sync.",
      steps: [
        {
          title: "Create your study plan",
          detail:
            "Pick Chop suey or Adobo method, choose Pomodoro or Normal mode, and run your 3-Topic diagnostic.",
        },
        {
          title: "Follow your calendar",
          detail:
            "Click any date on the calendar to inspect that day's scheduled lessons, practice sets, and flashcards.",
        },
        {
          title: "Auto & manual completion",
          detail:
            "Completed lessons, practice sets, and flashcards sync automatically — or use \"Mark done\" on any agenda card.",
        },
      ],
    },
  },
];

function readDismissedMap(): Record<string, boolean> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, boolean>)
      : {};
  } catch {
    return {};
  }
}

function writeDismissedKey(key: string): void {
  if (typeof window === "undefined") return;
  try {
    const current = readDismissedMap();
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ ...current, [key]: true }),
    );
    window.dispatchEvent(new Event("lisensyado:walkthrough-changed"));
  } catch {
    // Ignore storage errors in private browsing.
  }
}

function subscribeWalkthroughStore(onStoreChange: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", onStoreChange);
  window.addEventListener("lisensyado:walkthrough-changed", onStoreChange);
  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener("lisensyado:walkthrough-changed", onStoreChange);
  };
}

function getClientSnapshot(): string {
  if (typeof window === "undefined") return "{}";
  return window.localStorage.getItem(STORAGE_KEY) ?? "{}";
}

function getServerSnapshot(): string {
  return "{}";
}

export function TaskWalkthroughGuide() {
  const pathname = usePathname() ?? "";
  const match = WALKTHROUGHS.find((entry) => entry.match(pathname));
  const rawDismissed = useSyncExternalStore(
    subscribeWalkthroughStore,
    getClientSnapshot,
    getServerSnapshot,
  );
  const [activeStepByKey, setActiveStepByKey] = useState<Record<string, number>>(
    {},
  );
  const [minimizedByKey, setMinimizedByKey] = useState<Record<string, boolean>>(
    {},
  );

  if (!match) return null;

  const { config } = match;
  let dismissedMap: Record<string, boolean> = {};
  try {
    dismissedMap = JSON.parse(rawDismissed) as Record<string, boolean>;
  } catch {
    dismissedMap = {};
  }

  if (dismissedMap[config.key]) {
    return null;
  }

  const isMinimized = Boolean(minimizedByKey[config.key]);
  const stepIndex = Math.min(
    config.steps.length - 1,
    Math.max(0, activeStepByKey[config.key] ?? 0),
  );
  const currentStep = config.steps[stepIndex];

  if (isMinimized) {
    return (
      <div className="mb-4 flex justify-end">
        <button
          type="button"
          onClick={() =>
            setMinimizedByKey((prev) => ({ ...prev, [config.key]: false }))
          }
          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-surface px-3 py-1.5 text-xs font-bold text-accent shadow-sm transition hover:border-accent cursor-pointer"
        >
          <span aria-hidden="true">?</span>
          <span>{config.title}</span>
        </button>
      </div>
    );
  }

  return (
    <section
      aria-label={config.title}
      className="mb-5 rounded-[22px] border border-[var(--border-subtle)] bg-surface p-4 shadow-sm sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-surface-soft px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.12em] text-accent">
              {config.badge}
            </span>
            <span className="text-[11px] font-semibold text-ink-muted">
              Step {stepIndex + 1} of {config.steps.length}
            </span>
          </div>
          <h2 className="mt-1.5 text-sm font-extrabold text-ink sm:text-base">
            {config.title}
          </h2>
          <p className="text-xs text-ink-secondary">{config.subtitle}</p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              setMinimizedByKey((prev) => ({ ...prev, [config.key]: true }))
            }
            className="rounded-xl border border-[var(--border-subtle)] bg-canvas px-2.5 py-1.5 text-[11px] font-semibold text-ink-secondary hover:text-ink cursor-pointer"
          >
            Hide
          </button>
          <button
            type="button"
            onClick={() => writeDismissedKey(config.key)}
            className="rounded-xl border border-[var(--border-subtle)] bg-canvas px-2.5 py-1.5 text-[11px] font-semibold text-ink-secondary hover:border-accent hover:text-ink cursor-pointer"
          >
            Don&apos;t show again
          </button>
        </div>
      </div>

      <div className="mt-3.5 grid gap-2 sm:grid-cols-3">
        {config.steps.map((step, idx) => {
          const isActive = idx === stepIndex;
          return (
            <button
              key={step.title}
              type="button"
              onClick={() =>
                setActiveStepByKey((prev) => ({ ...prev, [config.key]: idx }))
              }
              className={`rounded-2xl border p-3 text-left transition cursor-pointer ${
                isActive
                  ? "border-accent bg-surface-soft/70 shadow-sm"
                  : "border-[var(--border-subtle)] bg-canvas/60 opacity-80 hover:opacity-100"
              }`}
            >
              <div className="flex items-center gap-2">
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-extrabold ${
                    isActive
                      ? "bg-accent text-white"
                      : "bg-surface text-ink-secondary"
                  }`}
                >
                  {idx + 1}
                </span>
                <span className="truncate text-xs font-bold text-ink">
                  {step.title}
                </span>
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-ink-secondary">
                {step.detail}
              </p>
            </button>
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
        <p className="text-xs font-semibold text-ink">
          <span className="text-accent">Step {stepIndex + 1}:</span>{" "}
          {currentStep.title}
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={stepIndex === 0}
            onClick={() =>
              setActiveStepByKey((prev) => ({
                ...prev,
                [config.key]: Math.max(0, stepIndex - 1),
              }))
            }
            className="rounded-xl border border-[var(--border-subtle)] px-3 py-1 text-xs font-semibold text-ink-secondary disabled:opacity-40 cursor-pointer"
          >
            Back
          </button>
          {stepIndex < config.steps.length - 1 ? (
            <button
              type="button"
              onClick={() =>
                setActiveStepByKey((prev) => ({
                  ...prev,
                  [config.key]: Math.min(config.steps.length - 1, stepIndex + 1),
                }))
              }
              className="rounded-xl bg-accent px-3 py-1 text-xs font-bold text-white hover:bg-accent-hover cursor-pointer"
            >
              Next →
            </button>
          ) : (
            <button
              type="button"
              onClick={() => writeDismissedKey(config.key)}
              className="rounded-xl bg-accent px-3 py-1 text-xs font-bold text-white hover:bg-accent-hover cursor-pointer"
            >
              Got it, don&apos;t show again
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

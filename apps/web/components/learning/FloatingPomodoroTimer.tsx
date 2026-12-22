"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { usePrimaryProgram } from "@/hooks/usePrimaryProgram";
import { api } from "@/lib/api";

type PomodoroPhase = "focus" | "short_break" | "long_break";

export interface PomodoroSettings {
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  cyclesBeforeLongBreak: number;
}

interface PersistedPomodoroState {
  running: boolean;
  phase: PomodoroPhase;
  endAtMs: number | null;
  pausedSecondsLeft: number | null;
  completedFocusCycles: number;
  autoStartNext: boolean;
  expanded: boolean;
}

const STORAGE_KEY = "lisensyado_pomodoro_state_v1";

const DEFAULT_POMODORO: PomodoroSettings = {
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  cyclesBeforeLongBreak: 4,
};

const DEFAULT_TIMER_STATE: PersistedPomodoroState = {
  running: false,
  phase: "focus",
  endAtMs: null,
  pausedSecondsLeft: null,
  completedFocusCycles: 0,
  autoStartNext: true,
  expanded: false,
};

const subscribeToNoChanges = () => () => {};
const getClientMountedSnapshot = () => true;
const getServerMountedSnapshot = () => false;

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function phaseLabel(phase: PomodoroPhase): string {
  if (phase === "focus") return "Focus";
  if (phase === "short_break") return "Short break";
  return "Long break";
}

function phaseDurationSeconds(
  phase: PomodoroPhase,
  settings: PomodoroSettings,
): number {
  if (phase === "focus") return settings.focusMinutes * 60;
  if (phase === "short_break") return settings.shortBreakMinutes * 60;
  return settings.longBreakMinutes * 60;
}

function isHiddenRoute(pathname: string): boolean {
  return (
    pathname.startsWith("/admin") ||
    pathname.startsWith("/login") ||
    pathname.startsWith("/register") ||
    pathname.startsWith("/onboarding")
  );
}

function readPersistedState(): PersistedPomodoroState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedPomodoroState>;
    const phase: PomodoroPhase =
      parsed.phase === "short_break" || parsed.phase === "long_break"
        ? parsed.phase
        : "focus";
    return {
      running: Boolean(parsed.running),
      phase,
      endAtMs: typeof parsed.endAtMs === "number" ? parsed.endAtMs : null,
      pausedSecondsLeft:
        typeof parsed.pausedSecondsLeft === "number"
          ? parsed.pausedSecondsLeft
          : null,
      completedFocusCycles:
        typeof parsed.completedFocusCycles === "number" &&
        parsed.completedFocusCycles >= 0
          ? Math.floor(parsed.completedFocusCycles)
          : 0,
      autoStartNext:
        typeof parsed.autoStartNext === "boolean" ? parsed.autoStartNext : true,
      expanded: Boolean(parsed.expanded),
    };
  } catch {
    return null;
  }
}

function writePersistedState(state: PersistedPomodoroState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private-browsing errors.
  }
}

function computeNextPhaseState(
  prev: PersistedPomodoroState,
  settings: PomodoroSettings,
  nowMs: number,
): { nextState: PersistedPomodoroState; notice: string } {
  if (prev.phase === "focus") {
    const nextCompleted = prev.completedFocusCycles + 1;
    const isLongBreak = nextCompleted % settings.cyclesBeforeLongBreak === 0;
    const nextPhase: PomodoroPhase = isLongBreak ? "long_break" : "short_break";
    const nextDuration = phaseDurationSeconds(nextPhase, settings);
    return {
      nextState: {
        ...prev,
        phase: nextPhase,
        completedFocusCycles: nextCompleted,
        running: prev.autoStartNext,
        endAtMs: prev.autoStartNext ? nowMs + nextDuration * 1000 : null,
        pausedSecondsLeft: prev.autoStartNext ? null : nextDuration,
      },
      notice: isLongBreak
        ? `Great work! Take a ${settings.longBreakMinutes}-min long break.`
        : `Focus complete! Take a ${settings.shortBreakMinutes}-min short break.`,
    };
  }

  const nextDuration = phaseDurationSeconds("focus", settings);
  return {
    nextState: {
      ...prev,
      phase: "focus",
      running: prev.autoStartNext,
      endAtMs: prev.autoStartNext ? nowMs + nextDuration * 1000 : null,
      pausedSecondsLeft: prev.autoStartNext ? null : nextDuration,
    },
    notice: "Break finished. Ready to focus again!",
  };
}

function getSecondsLeft(
  state: PersistedPomodoroState,
  settings: PomodoroSettings,
  nowMs: number,
): number {
  if (state.running && state.endAtMs !== null) {
    if (nowMs === 0) {
      return state.pausedSecondsLeft !== null
        ? Math.max(0, Math.floor(state.pausedSecondsLeft))
        : phaseDurationSeconds(state.phase, settings);
    }
    return Math.max(0, Math.ceil((state.endAtMs - nowMs) / 1000));
  }
  if (state.pausedSecondsLeft !== null) {
    return Math.max(0, Math.floor(state.pausedSecondsLeft));
  }
  return phaseDurationSeconds(state.phase, settings);
}

export function FloatingPomodoroTimer({
  programId: programIdProp,
}: {
  programId?: string | null;
}) {
  const hasMounted = useSyncExternalStore(
    subscribeToNoChanges,
    getClientMountedSnapshot,
    getServerMountedSnapshot,
  );
  const pathname = usePathname() ?? "";
  const queryClient = useQueryClient();
  const { primaryProgram } = usePrimaryProgram();
  const programId = programIdProp ?? primaryProgram?.programId ?? null;
  const routeHidden = isHiddenRoute(pathname);

  const plannerQuery = useQuery({
    queryKey: ["planner", programId],
    enabled: Boolean(hasMounted && programId && !routeHidden),
    queryFn: async () => {
      const res = await api.GET("/planner/programs/{programId}", {
        params: { path: { programId: programId! } },
      });
      if (res.error || !res.data) return null;
      return res.data;
    },
  });

  const planner = plannerQuery.data;
  const isPomodoroEnabled = Boolean(
    planner?.setupCompleted && planner.studyTechnique === "pomodoro",
  );

  const serverSettings: PomodoroSettings = {
    focusMinutes: planner?.pomodoroFocusMinutes ?? DEFAULT_POMODORO.focusMinutes,
    shortBreakMinutes:
      planner?.pomodoroShortBreakMinutes ?? DEFAULT_POMODORO.shortBreakMinutes,
    longBreakMinutes:
      planner?.pomodoroLongBreakMinutes ?? DEFAULT_POMODORO.longBreakMinutes,
    cyclesBeforeLongBreak:
      planner?.pomodoroCyclesBeforeLongBreak ??
      DEFAULT_POMODORO.cyclesBeforeLongBreak,
  };

  const [localSettings, setLocalSettings] = useState<PomodoroSettings | null>(
    null,
  );
  const settings = localSettings ?? serverSettings;
  const [draft, setDraft] = useState<PomodoroSettings>(serverSettings);
  const [timerState, setTimerState] = useState<PersistedPomodoroState>(
    () => readPersistedState() ?? DEFAULT_TIMER_STATE,
  );
  const [nowMs, setNowMs] = useState<number>(0);
  const [showCustomize, setShowCustomize] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const updateTimerState = (
    updater: (prev: PersistedPomodoroState) => PersistedPomodoroState,
  ) => {
    setTimerState((prev) => {
      const next = updater(prev);
      writePersistedState(next);
      return next;
    });
  };

  // Keep state synchronized across browser tabs.
  useEffect(() => {
    if (!hasMounted) return;
    const onStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY) return;
      const synced = readPersistedState();
      if (synced) {
        setTimerState(synced);
        setNowMs(Date.now());
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [hasMounted]);

  // Wall-clock tick keeps the countdown accurate across route changes, reloads, and background tabs.
  useEffect(() => {
    if (!hasMounted || !timerState.running || timerState.endAtMs === null) {
      return;
    }
    const tick = () => {
      const currentNow = Date.now();
      setNowMs(currentNow);
      if (timerState.endAtMs !== null && currentNow >= timerState.endAtMs) {
        const { nextState, notice: nextNotice } = computeNextPhaseState(
          timerState,
          settings,
          currentNow,
        );
        writePersistedState(nextState);
        setTimerState(nextState);
        setNotice(nextNotice);
      }
    };
    const initialId = window.setTimeout(tick, 0);
    const intervalId = window.setInterval(tick, 500);
    return () => {
      window.clearTimeout(initialId);
      window.clearInterval(intervalId);
    };
  }, [hasMounted, timerState, settings]);

  const saveCustomization = useMutation({
    mutationFn: async (next: PomodoroSettings) => {
      if (!programId || !planner) {
        return next;
      }
      const res = await api.POST("/planner/programs/{programId}/setup", {
        params: { path: { programId } },
        body: {
          dailyMinutes: planner.savedDailyMinutes ?? 90,
          studyMethod: planner.studyMethod ?? "chop_suey",
          studyTechnique: "pomodoro",
          pomodoroFocusMinutes: next.focusMinutes,
          pomodoroShortBreakMinutes: next.shortBreakMinutes,
          pomodoroLongBreakMinutes: next.longBreakMinutes,
          pomodoroCyclesBeforeLongBreak: next.cyclesBeforeLongBreak,
        },
      });
      if (res.error) throw new Error("Unable to save Pomodoro settings");
      return next;
    },
    onSuccess: (next) => {
      setLocalSettings(next);
      updateTimerState((prev) => ({
        ...prev,
        running: false,
        endAtMs: null,
        pausedSecondsLeft: phaseDurationSeconds(prev.phase, next),
      }));
      setShowCustomize(false);
      setNotice("Pomodoro timer updated.");
      if (programId) {
        void queryClient.invalidateQueries({ queryKey: ["planner", programId] });
        void queryClient.invalidateQueries({
          queryKey: ["planner", "today", programId],
        });
      }
    },
  });

  if (!hasMounted || routeHidden) {
    return null;
  }

  // Keep the floating timer visible across all study pages if Pomodoro is selected
  // OR if the user already started a timer session.
  const shouldShow = isPomodoroEnabled || timerState.running;
  if (!shouldShow) {
    return null;
  }

  const secondsLeft = getSecondsLeft(timerState, settings, nowMs);
  const { phase, running, completedFocusCycles, autoStartNext, expanded } =
    timerState;

  const cycleProgress = completedFocusCycles % settings.cyclesBeforeLongBreak;
  const totalPhaseSeconds = Math.max(1, phaseDurationSeconds(phase, settings));
  const progressPct = Math.round(
    ((totalPhaseSeconds - secondsLeft) / totalPhaseSeconds) * 100,
  );

  const clampedDraft = (raw: PomodoroSettings): PomodoroSettings => ({
    focusMinutes: Math.min(90, Math.max(5, Math.round(raw.focusMinutes || 25))),
    shortBreakMinutes: Math.min(
      30,
      Math.max(1, Math.round(raw.shortBreakMinutes || 5)),
    ),
    longBreakMinutes: Math.min(
      60,
      Math.max(5, Math.round(raw.longBreakMinutes || 15)),
    ),
    cyclesBeforeLongBreak: Math.min(
      10,
      Math.max(2, Math.round(raw.cyclesBeforeLongBreak || 4)),
    ),
  });

  const handleToggleRunning = () => {
    setNotice(null);
    const currentNow = Date.now();
    setNowMs(currentNow);
    if (running) {
      const remaining = getSecondsLeft(timerState, settings, currentNow);
      updateTimerState((prev) => ({
        ...prev,
        running: false,
        endAtMs: null,
        pausedSecondsLeft: remaining,
      }));
    } else {
      const remaining = getSecondsLeft(timerState, settings, currentNow);
      const safeRemaining =
        remaining > 0 ? remaining : phaseDurationSeconds(phase, settings);
      updateTimerState((prev) => ({
        ...prev,
        running: true,
        endAtMs: currentNow + safeRemaining * 1000,
        pausedSecondsLeft: null,
      }));
    }
  };

  const handleReset = () => {
    setNotice(null);
    updateTimerState((prev) => ({
      ...prev,
      running: false,
      endAtMs: null,
      pausedSecondsLeft: phaseDurationSeconds(prev.phase, settings),
    }));
  };

  const handleSkip = () => {
    const currentNow = Date.now();
    setNowMs(currentNow);
    const { nextState, notice: nextNotice } = computeNextPhaseState(
      timerState,
      settings,
      currentNow,
    );
    writePersistedState(nextState);
    setTimerState(nextState);
    setNotice(nextNotice);
  };

  return (
    <div
      className="fixed right-4 bottom-20 z-40 flex flex-col items-end gap-2 sm:right-6 sm:bottom-6"
      aria-label="Floating Pomodoro Timer"
    >
      {expanded && (
        <section className="w-[300px] rounded-2xl border border-[var(--border-subtle)] bg-surface p-4 shadow-2xl space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-accent">
                Pomodoro · {phaseLabel(phase)}
              </p>
              <p
                aria-live="polite"
                className="font-mono text-3xl font-extrabold tabular-nums text-ink"
              >
                {formatClock(secondsLeft)}
              </p>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setDraft(settings);
                  setShowCustomize((v) => !v);
                }}
                className="rounded-lg border border-[var(--border-subtle)] px-2 py-1 text-[10px] font-bold text-ink-secondary hover:text-ink cursor-pointer"
              >
                {showCustomize ? "Done" : "Customize"}
              </button>
              <button
                type="button"
                aria-label="Minimize Pomodoro timer"
                onClick={() =>
                  updateTimerState((prev) => ({ ...prev, expanded: false }))
                }
                className="rounded-lg border border-[var(--border-subtle)] px-2 py-1 text-[10px] font-bold text-ink-secondary hover:text-ink cursor-pointer"
              >
                —
              </button>
            </div>
          </div>

          <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-soft">
            <div
              className="h-full rounded-full bg-accent transition-all duration-500"
              style={{ width: `${Math.min(100, Math.max(0, progressPct))}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-[10px] font-semibold text-ink-secondary">
            <span>
              Cycle {cycleProgress + (phase === "focus" ? 1 : 0)} of{" "}
              {settings.cyclesBeforeLongBreak}
            </span>
            <div className="flex items-center gap-1" aria-hidden="true">
              {Array.from({ length: settings.cyclesBeforeLongBreak }).map(
                (_, idx) => (
                  <span
                    key={idx}
                    className={`h-2 w-2 rounded-full ${
                      idx < cycleProgress
                        ? "bg-accent"
                        : idx === cycleProgress && phase === "focus"
                          ? "bg-accent/50"
                          : "bg-surface-soft"
                    }`}
                  />
                ),
              )}
            </div>
          </div>

          {!showCustomize ? (
            <>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleToggleRunning}
                  className="flex-1 rounded-xl bg-accent px-3 py-2 text-xs font-bold text-white hover:bg-accent-hover cursor-pointer"
                >
                  {running ? "Pause" : "Start"}
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  className="rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs font-semibold text-ink hover:bg-canvas cursor-pointer"
                >
                  Reset
                </button>
                <button
                  type="button"
                  onClick={handleSkip}
                  className="rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs font-semibold text-ink-secondary hover:text-ink cursor-pointer"
                  title="Skip to next phase"
                >
                  Skip
                </button>
              </div>
              {notice && (
                <p
                  role="status"
                  className="rounded-lg bg-surface-soft px-2.5 py-1.5 text-[11px] font-semibold text-accent"
                >
                  {notice}
                </p>
              )}
            </>
          ) : (
            <form
              className="space-y-2.5 border-t border-[var(--border-subtle)] pt-2.5 text-xs"
              onSubmit={(e) => {
                e.preventDefault();
                saveCustomization.mutate(clampedDraft(draft));
              }}
            >
              <div className="grid grid-cols-2 gap-2">
                <label className="grid gap-1 font-semibold text-ink-secondary">
                  Focus (min)
                  <input
                    type="number"
                    min={5}
                    max={90}
                    value={draft.focusMinutes}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        focusMinutes: Number(e.target.value),
                      }))
                    }
                    className="rounded-lg border border-[var(--border-subtle)] bg-canvas px-2 py-1 text-xs text-ink"
                  />
                </label>
                <label className="grid gap-1 font-semibold text-ink-secondary">
                  Short break
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={draft.shortBreakMinutes}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        shortBreakMinutes: Number(e.target.value),
                      }))
                    }
                    className="rounded-lg border border-[var(--border-subtle)] bg-canvas px-2 py-1 text-xs text-ink"
                  />
                </label>
                <label className="grid gap-1 font-semibold text-ink-secondary">
                  Long break
                  <input
                    type="number"
                    min={5}
                    max={60}
                    value={draft.longBreakMinutes}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        longBreakMinutes: Number(e.target.value),
                      }))
                    }
                    className="rounded-lg border border-[var(--border-subtle)] bg-canvas px-2 py-1 text-xs text-ink"
                  />
                </label>
                <label className="grid gap-1 font-semibold text-ink-secondary">
                  Cycles / long
                  <input
                    type="number"
                    min={2}
                    max={10}
                    value={draft.cyclesBeforeLongBreak}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        cyclesBeforeLongBreak: Number(e.target.value),
                      }))
                    }
                    className="rounded-lg border border-[var(--border-subtle)] bg-canvas px-2 py-1 text-xs text-ink"
                  />
                </label>
              </div>
              <label className="flex items-center gap-2 text-[11px] font-semibold text-ink">
                <input
                  type="checkbox"
                  checked={autoStartNext}
                  onChange={(e) =>
                    updateTimerState((prev) => ({
                      ...prev,
                      autoStartNext: e.target.checked,
                    }))
                  }
                  className="h-3.5 w-3.5 accent-[#3E5F44]"
                />
                Auto-start next phase
              </label>
              <button
                type="submit"
                disabled={saveCustomization.isPending}
                className="w-full rounded-xl bg-accent px-3 py-2 text-xs font-bold text-white hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
              >
                {saveCustomization.isPending ? "Saving..." : "Save Pomodoro"}
              </button>
              {saveCustomization.isError && (
                <p role="alert" className="text-[11px] text-red-700">
                  Could not save Pomodoro settings.
                </p>
              )}
            </form>
          )}
        </section>
      )}

      {/* Floating heartbeat pill */}
      <button
        type="button"
        onClick={() =>
          updateTimerState((prev) => ({ ...prev, expanded: !prev.expanded }))
        }
        aria-expanded={expanded}
        aria-label={`Pomodoro timer ${phaseLabel(phase)} ${formatClock(secondsLeft)}${running ? " running" : ""}`}
        className={`flex items-center gap-2.5 rounded-full border border-[var(--border-subtle)] bg-accent px-4 py-2.5 text-white shadow-xl transition hover:bg-accent-hover cursor-pointer ${
          running ? "animate-pomodoro-heartbeat" : ""
        }`}
      >
        <span
          aria-hidden="true"
          className={`h-2.5 w-2.5 rounded-full ${
            phase === "focus" ? "bg-[#E8FFD7]" : "bg-amber-200"
          }`}
        />
        <span className="text-[11px] font-bold uppercase tracking-wide opacity-90">
          {phase === "focus"
            ? "Focus"
            : phase === "short_break"
              ? "Break"
              : "Long"}
        </span>
        <span className="font-mono text-sm font-extrabold tabular-nums">
          {formatClock(secondsLeft)}
        </span>
      </button>
    </div>
  );
}

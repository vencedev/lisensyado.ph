"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { usePathname } from "next/navigation";
import {
  type CSSProperties,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { usePrimaryProgram } from "@/hooks/usePrimaryProgram";
import { api } from "@/lib/api";

type PomodoroPhase = "focus" | "short_break" | "long_break";
type DockEdge = "left" | "right" | "top" | "bottom";

interface PomodoroDockPosition {
  edge: DockEdge;
  offset: number;
}

interface PomodoroBubbleDrag {
  pointerId: number;
  startX: number;
  startY: number;
  didMove: boolean;
}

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
  collapsedToDot: boolean;
  layoutPreferenceSet: boolean;
  keepScreenAwake: boolean;
  autoPausedStudySessionId: string | null;
  dockPosition: PomodoroDockPosition;
}

const STORAGE_KEY = "lisensyado_pomodoro_state_v1";
const AUTO_EXPAND_SECONDS = 15;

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
  expanded: true,
  collapsedToDot: false,
  layoutPreferenceSet: false,
  keepScreenAwake: true,
  autoPausedStudySessionId: null,
  dockPosition: { edge: "right", offset: 0.5 },
};

const subscribeToNoChanges = () => () => {};
const getClientMountedSnapshot = () => true;
const getServerMountedSnapshot = () => false;

function clampDockOffset(offset: number): number {
  return Math.min(0.94, Math.max(0.06, offset));
}

function getBubbleDockStyle(
  position: PomodoroDockPosition,
  dragPoint: { x: number; y: number } | null,
): CSSProperties {
  const base: CSSProperties = {
    position: "fixed",
    zIndex: 50,
    touchAction: "none",
  };
  if (dragPoint) {
    return {
      ...base,
      left: dragPoint.x,
      top: dragPoint.y,
      translate: "-50% -50%",
    };
  }

  const offset = `${position.offset * 100}%`;
  switch (position.edge) {
    case "left":
      return {
        ...base,
        left: 0,
        top: offset,
        translate: "-36% -50%",
      };
    case "right":
      return {
        ...base,
        right: 0,
        top: offset,
        translate: "36% -50%",
      };
    case "top":
      return {
        ...base,
        left: offset,
        top: 0,
        translate: "-50% -36%",
      };
    case "bottom":
      return {
        ...base,
        left: offset,
        bottom: 0,
        translate: "-50% 36%",
      };
  }
}

function getNearestDockPosition(x: number, y: number): PomodoroDockPosition {
  const width = window.innerWidth;
  const height = window.innerHeight;
  const distances: Record<DockEdge, number> = {
    left: x,
    right: width - x,
    top: y,
    bottom: height - y,
  };
  const edge = (Object.keys(distances) as DockEdge[]).reduce((nearest, key) =>
    distances[key] < distances[nearest] ? key : nearest,
  );
  const offset = edge === "left" || edge === "right" ? y / height : x / width;
  return { edge, offset: clampDockOffset(offset) };
}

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
    const collapsedToDot = Boolean(parsed.collapsedToDot);
    const layoutPreferenceSet = parsed.layoutPreferenceSet === true;
    const savedDockPosition = parsed.dockPosition;
    const dockEdge =
      savedDockPosition?.edge === "left" ||
      savedDockPosition?.edge === "right" ||
      savedDockPosition?.edge === "top" ||
      savedDockPosition?.edge === "bottom"
        ? savedDockPosition.edge
        : DEFAULT_TIMER_STATE.dockPosition.edge;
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
      expanded: layoutPreferenceSet
        ? Boolean(parsed.expanded)
        : !collapsedToDot,
      collapsedToDot,
      layoutPreferenceSet,
      keepScreenAwake:
        typeof parsed.keepScreenAwake === "boolean"
          ? parsed.keepScreenAwake
          : true,
      autoPausedStudySessionId:
        typeof parsed.autoPausedStudySessionId === "string"
          ? parsed.autoPausedStudySessionId
          : null,
      dockPosition: {
        edge: dockEdge,
        offset:
          typeof savedDockPosition?.offset === "number" &&
          Number.isFinite(savedDockPosition.offset)
            ? clampDockOffset(savedDockPosition.offset)
            : DEFAULT_TIMER_STATE.dockPosition.offset,
      },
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
  const [isFullscreen, setIsFullscreen] = useState(false);
  const autoExpandedForEndAtRef = useRef<number | null>(null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const bubbleDragRef = useRef<PomodoroBubbleDrag | null>(null);
  const suppressBubbleClickRef = useRef(false);
  const [bubbleDragPoint, setBubbleDragPoint] = useState<{
    x: number;
    y: number;
  } | null>(null);

  useEffect(() => {
    if (!notice) return;
    const timeoutId = window.setTimeout(() => setNotice(null), 5000);
    return () => window.clearTimeout(timeoutId);
  }, [notice]);

  const updateTimerState = useCallback(
    (updater: (prev: PersistedPomodoroState) => PersistedPomodoroState) => {
      setTimerState((prev) => {
        const next = updater(prev);
        writePersistedState(next);
        return next;
      });
    },
    [],
  );

  const finishBubbleDrag = (x: number, y: number, didMove: boolean) => {
    bubbleDragRef.current = null;
    setBubbleDragPoint(null);
    if (didMove) {
      suppressBubbleClickRef.current = true;
      updateTimerState((prev) => ({
        ...prev,
        dockPosition: getNearestDockPosition(x, y),
        layoutPreferenceSet: true,
      }));
    }
  };

  useEffect(() => {
    if (
      !hasMounted ||
      pathname.startsWith("/login") ||
      pathname.startsWith("/register")
    ) {
      return;
    }

    let cancelled = false;
    let retryTimeout: number | undefined;
    const fallbackState = {
      ...DEFAULT_TIMER_STATE,
      phase: timerState.phase,
      running: timerState.running,
      autoPausedStudySessionId: timerState.autoPausedStudySessionId,
    };
    const getCurrentState = () => readPersistedState() ?? fallbackState;

    const syncStudySession = async () => {
      if (!isPomodoroEnabled) {
        return;
      }

      const currentState = getCurrentState();
      const shouldTrackReview =
        currentState.running && currentState.phase === "focus";

      try {
        const activeResponse = await api.GET("/learning/time-sessions/active");
        if (activeResponse.error) {
          throw new Error("Unable to check the active study session.");
        }
        if (cancelled) return;

        await queryClient.cancelQueries({
          queryKey: ["learning", "time-session", "active"],
          exact: true,
        });
        if (cancelled) return;

        const activeSession = activeResponse.data;
        queryClient.setQueryData(
          ["learning", "time-session", "active"],
          activeSession,
        );

        if (!shouldTrackReview) {
          if (!activeSession) return;

          if (currentState.phase !== "focus") {
            if (
              activeSession.status !== "active" &&
              activeSession.status !== "paused"
            ) {
              return;
            }
            const breakStartedAt = new Date();
            const serverTime = Date.parse(activeSession.serverTime);
            const elapsedSinceSync = Number.isNaN(serverTime)
              ? 0
              : Math.min(
                  Math.max(
                    0,
                    Math.floor((breakStartedAt.getTime() - serverTime) / 1000),
                  ),
                  activeSession.heartbeatTimeoutSeconds ?? 150,
                );
            queryClient.setQueryData(
              ["learning", "time-session", "active"],
              {
                ...activeSession,
                status: "paused",
                pausedAt:
                  activeSession.status === "active"
                    ? breakStartedAt.toISOString()
                    : activeSession.pausedAt,
                activeSeconds:
                  activeSession.activeSeconds +
                  (activeSession.status === "active" ? elapsedSinceSync : 0),
                serverTime: breakStartedAt.toISOString(),
              },
            );
            const stopResponse = await api.POST(
              "/learning/time-sessions/{sessionId}/stop",
              { params: { path: { sessionId: activeSession.id } }, body: {} },
            );
            if (stopResponse.error) {
              if (!cancelled) {
                queryClient.setQueryData(
                  ["learning", "time-session", "active"],
                  activeSession,
                );
              }
              throw new Error("Unable to save review time at Pomodoro break.");
            }
            if (cancelled) return;

            queryClient.setQueryData(
              ["learning", "time-session", "active"],
              null,
            );
            updateTimerState((prev) => ({
              ...prev,
              autoPausedStudySessionId: null,
            }));
          } else {
            if (activeSession.status !== "active") return;

            const pauseResponse = await api.POST(
              "/learning/time-sessions/{sessionId}/pause",
              { params: { path: { sessionId: activeSession.id } }, body: {} },
            );
            if (pauseResponse.error) {
              throw new Error("Unable to pause review time when Pomodoro paused.");
            }
            if (cancelled) return;

            queryClient.setQueryData(
              ["learning", "time-session", "active"],
              pauseResponse.data,
            );
            if (pauseResponse.data.status === "paused") {
              updateTimerState((prev) => ({
                ...prev,
                autoPausedStudySessionId: pauseResponse.data.id,
              }));
            }
          }
          void queryClient.invalidateQueries({
            queryKey: ["learning", "time-session"],
          });
          void queryClient.invalidateQueries({ queryKey: ["analytics"] });
          return;
        }

        // Pomodoro Focus is running: start a new session if none, or resume if paused.
        if (!activeSession) {
          if (!programId) return;
          const idempotencyKey =
            typeof crypto !== "undefined" && crypto.randomUUID
              ? `pomodoro-${crypto.randomUUID()}`
              : undefined;
          const startingQueryKey = [
            "learning",
            "time-session",
            "pomodoro-starting",
          ] as const;
          queryClient.setQueryData(startingQueryKey, Date.now());
          const startResponse = await api
            .POST("/learning/time-sessions/start", {
              body: {
                programId,
                activityType: "review",
                idempotencyKey,
              },
            })
            .finally(() => {
              queryClient.setQueryData(startingQueryKey, null);
            });
          if (startResponse.error) {
            throw new Error("Unable to start review time for Pomodoro focus.");
          }
          if (cancelled) return;

          queryClient.setQueryData(
            ["learning", "time-session", "active"],
            startResponse.data,
          );
          updateTimerState((prev) =>
            prev.autoPausedStudySessionId
              ? { ...prev, autoPausedStudySessionId: null }
              : prev,
          );
          void queryClient.invalidateQueries({
            queryKey: ["learning", "time-session"],
          });
          void queryClient.invalidateQueries({ queryKey: ["analytics"] });
          return;
        }

        if (activeSession.status === "paused") {
          const resumeResponse = await api.POST(
            "/learning/time-sessions/{sessionId}/resume",
            { params: { path: { sessionId: activeSession.id } }, body: {} },
          );
          if (resumeResponse.error) {
            throw new Error("Unable to resume review time for Pomodoro focus.");
          }
          if (cancelled) return;

          queryClient.setQueryData(
            ["learning", "time-session", "active"],
            resumeResponse.data,
          );
          updateTimerState((prev) =>
            prev.autoPausedStudySessionId
              ? { ...prev, autoPausedStudySessionId: null }
              : prev,
          );
          void queryClient.invalidateQueries({
            queryKey: ["learning", "time-session"],
          });
          void queryClient.invalidateQueries({ queryKey: ["analytics"] });
          return;
        }

        if (currentState.autoPausedStudySessionId) {
          updateTimerState((prev) => ({
            ...prev,
            autoPausedStudySessionId: null,
          }));
        }
      } catch (error) {
        if (cancelled) return;
        setNotice(
          error instanceof Error
            ? error.message
            : "Unable to sync review time with Pomodoro.",
        );
        retryTimeout = window.setTimeout(() => {
          void syncStudySession();
        }, 15_000);
      }
    };

    if (isPomodoroEnabled) {
      void syncStudySession();
    }

    return () => {
      cancelled = true;
      if (retryTimeout !== undefined) window.clearTimeout(retryTimeout);
    };
  }, [
    hasMounted,
    pathname,
    queryClient,
    isPomodoroEnabled,
    programId,
    timerState.autoPausedStudySessionId,
    timerState.phase,
    timerState.running,
    updateTimerState,
  ]);

  // Keep screen awake via Wake Lock API while the timer is running.
  useEffect(() => {
    if (
      !hasMounted ||
      routeHidden ||
      !timerState.running ||
      !timerState.keepScreenAwake ||
      typeof navigator === "undefined" ||
      !("wakeLock" in navigator)
    ) {
      return;
    }

    let cancelled = false;
    const requestWakeLock = async () => {
      try {
        const sentinel = await navigator.wakeLock.request("screen");
        if (cancelled) {
          await sentinel.release().catch(() => {});
          return;
        }
        wakeLockRef.current = sentinel;
      } catch {
        // Ignore unsupported, low-battery, or permission errors.
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void requestWakeLock();
      }
    };

    void requestWakeLock();
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      const current = wakeLockRef.current;
      wakeLockRef.current = null;
      if (current) {
        void current.release().catch(() => {});
      }
    };
  }, [hasMounted, routeHidden, timerState.running, timerState.keepScreenAwake]);

  // Sync Pomodoro running phase with user's active study presence mode.
  useEffect(() => {
    if (!hasMounted || routeHidden) return;
    const nextMode = timerState.running
      ? timerState.phase === "focus"
        ? "focus"
        : "break"
      : "online";
    void api
      .POST("/users/me/presence", { body: { mode: nextMode } })
      .then((res) => {
        if (res.data) {
          queryClient.setQueryData(["users", "presence"], res.data);
        }
      })
      .catch(() => {});
  }, [hasMounted, routeHidden, timerState.running, timerState.phase, queryClient]);

  // Track browser fullscreen state for the Fullscreen Focus toggle.
  useEffect(() => {
    if (!hasMounted) return;
    const syncFullscreen = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    const id = window.setTimeout(syncFullscreen, 0);
    document.addEventListener("fullscreenchange", syncFullscreen);
    return () => {
      window.clearTimeout(id);
      document.removeEventListener("fullscreenchange", syncFullscreen);
    };
  }, [hasMounted]);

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
        const expandedNext = { ...nextState, collapsedToDot: false };
        writePersistedState(expandedNext);
        setTimerState(expandedNext);
        setNotice(nextNotice);
      } else if (
        timerState.endAtMs !== null &&
        timerState.collapsedToDot &&
        autoExpandedForEndAtRef.current !== timerState.endAtMs
      ) {
        const remaining = Math.ceil((timerState.endAtMs - currentNow) / 1000);
        if (remaining <= AUTO_EXPAND_SECONDS) {
          autoExpandedForEndAtRef.current = timerState.endAtMs;
          const expandedNext = { ...timerState, collapsedToDot: false };
          writePersistedState(expandedNext);
          setTimerState(expandedNext);
        }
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
  const {
    phase,
    running,
    completedFocusCycles,
    autoStartNext,
    expanded,
    collapsedToDot,
    keepScreenAwake,
  } = timerState;

  const cycleProgress = completedFocusCycles % settings.cyclesBeforeLongBreak;
  const floatingSurfaceClass = running ? "bg-accent" : "bg-[#718276]";
  const floatingHoverClass = running
    ? "hover:bg-accent-hover"
    : "hover:bg-[#65756A]";
  const phaseIndicatorClass =
    phase === "focus"
      ? running
        ? "bg-[#E8FFD7]"
        : "bg-[#DCE5DD]"
      : "bg-amber-200";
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
      if (
        typeof document !== "undefined" &&
        !document.fullscreenElement &&
        document.documentElement.requestFullscreen
      ) {
        void document.documentElement.requestFullscreen().catch(() => {});
      }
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

  const handleToggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      setNotice("Fullscreen is unavailable in this browser.");
    }
  };

  const showBreakOverlay =
    (phase === "short_break" || phase === "long_break") && running;

  return (
    <>
      {showBreakOverlay && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${phaseLabel(phase)} — Take a break`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-6 text-white backdrop-blur-xl"
        >
          <div className="flex w-full max-w-md flex-col items-center rounded-3xl border border-white/15 bg-slate-900/70 px-8 py-10 text-center shadow-2xl">
            <div className="relative mb-6 flex h-28 w-28 items-center justify-center">
              <span
                aria-hidden="true"
                className="animate-break-ring absolute inset-0 rounded-full border border-emerald-300/40"
              />
              <span
                aria-hidden="true"
                className="animate-break-ring absolute inset-2 rounded-full border border-emerald-200/30 [animation-delay:1.1s]"
              />
              <div className="animate-break-breathe flex h-20 w-20 items-center justify-center rounded-full bg-emerald-400/20 text-[#E8FFD7] ring-1 ring-emerald-300/40">
                <svg
                  width="36"
                  height="36"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path
                    className="animate-break-steam"
                    d="M8 2c0 1.5 1.5 1.5 1.5 3M12 2c0 1.5 1.5 1.5 1.5 3M16 2c0 1.5 1.5 1.5 1.5 3"
                  />
                  <path d="M17 8h1a4 4 0 1 1 0 8h-1" />
                  <path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z" />
                </svg>
              </div>
            </div>

            <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-emerald-300">
              {phaseLabel(phase)}
            </p>
            <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-white">
              Take a break
            </h2>
            <p className="mt-2 max-w-xs text-sm text-white/75">
              Step away from the screen, stretch, and rest your eyes until the
              next focus session.
            </p>

            {notice && (
              <p
                role="status"
                className="mt-4 rounded-lg bg-white/10 px-3 py-2 text-sm text-amber-100"
              >
                {notice}
              </p>
            )}

            <p
              aria-live="polite"
              className="mt-6 font-mono text-5xl font-extrabold tabular-nums text-[#E8FFD7]"
            >
              {formatClock(secondsLeft)}
            </p>

            <div className="mt-8 flex w-full flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                onClick={handleSkip}
                className="flex-1 rounded-2xl bg-accent px-5 py-3 text-sm font-bold text-white shadow-lg transition hover:bg-accent-hover cursor-pointer"
              >
                Skip break →
              </button>
              <button
                type="button"
                onClick={handleToggleRunning}
                className="rounded-2xl border border-white/20 bg-white/10 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/20 cursor-pointer"
              >
                Pause
              </button>
            </div>
          </div>
        </div>
      )}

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
                  updateTimerState((prev) => ({
                    ...prev,
                    expanded: false,
                    layoutPreferenceSet: true,
                  }))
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

          {notice && !showBreakOverlay && (
            <p
              role="status"
              className="rounded-lg border border-[var(--border-subtle)] bg-surface-soft px-2.5 py-1.5 text-[11px] font-semibold text-accent"
            >
              {notice}
            </p>
          )}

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
              <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2 text-[11px]">
                <label className="flex items-center gap-1.5 font-semibold text-ink-secondary cursor-pointer">
                  <input
                    type="checkbox"
                    checked={keepScreenAwake}
                    onChange={(e) =>
                      updateTimerState((prev) => ({
                        ...prev,
                        keepScreenAwake: e.target.checked,
                      }))
                    }
                    className="h-3.5 w-3.5 accent-[#3E5F44]"
                  />
                  Keep screen awake
                </label>
                <button
                  type="button"
                  onClick={() => {
                    void handleToggleFullscreen();
                  }}
                  className="rounded-lg border border-[var(--border-subtle)] px-2 py-1 font-semibold text-ink-secondary hover:text-ink cursor-pointer"
                >
                  {isFullscreen ? "Exit Fullscreen" : "Fullscreen Focus"}
                </button>
              </div>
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
      {!expanded && !showBreakOverlay && notice && (
        <p
          role="status"
          className="max-w-[calc(100vw-2rem)] rounded-lg border border-[var(--border-subtle)] bg-surface px-2.5 py-1.5 text-[11px] font-semibold text-accent shadow-lg"
        >
          {notice}
        </p>
      )}

      {/* Floating heartbeat dot or pill */}
      {collapsedToDot && !expanded ? (
        <button
          type="button"
          onClick={() => {
            if (suppressBubbleClickRef.current) {
              suppressBubbleClickRef.current = false;
              return;
            }
            updateTimerState((prev) => ({
              ...prev,
              expanded: true,
              collapsedToDot: false,
              layoutPreferenceSet: true,
            }));
          }}
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            bubbleDragRef.current = {
              pointerId: event.pointerId,
              startX: event.clientX,
              startY: event.clientY,
              didMove: false,
            };
          }}
          onPointerMove={(event) => {
            const drag = bubbleDragRef.current;
            if (!drag || drag.pointerId !== event.pointerId) return;
            if (
              !drag.didMove &&
              Math.hypot(
                event.clientX - drag.startX,
                event.clientY - drag.startY,
              ) < 5
            ) {
              return;
            }
            drag.didMove = true;
            setBubbleDragPoint({ x: event.clientX, y: event.clientY });
          }}
          onPointerUp={(event) => {
            const drag = bubbleDragRef.current;
            if (!drag || drag.pointerId !== event.pointerId) return;
            finishBubbleDrag(event.clientX, event.clientY, drag.didMove);
          }}
          onPointerCancel={() => {
            bubbleDragRef.current = null;
            suppressBubbleClickRef.current = false;
            setBubbleDragPoint(null);
          }}
          onKeyDown={(event) => {
            if (!event.key.startsWith("Arrow")) return;
            event.preventDefault();
            updateTimerState((prev) => {
              const { edge, offset } = prev.dockPosition;
              const verticalEdge = edge === "left" || edge === "right";
              if (event.key === "ArrowUp") {
                return {
                  ...prev,
                  dockPosition: verticalEdge
                    ? { edge, offset: clampDockOffset(offset - 0.05) }
                    : { edge: "top", offset },
                };
              }
              if (event.key === "ArrowDown") {
                return {
                  ...prev,
                  dockPosition: verticalEdge
                    ? { edge, offset: clampDockOffset(offset + 0.05) }
                    : { edge: "bottom", offset },
                };
              }
              if (event.key === "ArrowLeft") {
                return {
                  ...prev,
                  dockPosition: verticalEdge
                    ? { edge: "left", offset }
                    : { edge, offset: clampDockOffset(offset - 0.05) },
                };
              }
              return {
                ...prev,
                dockPosition: verticalEdge
                  ? { edge: "right", offset }
                  : { edge, offset: clampDockOffset(offset + 0.05) },
              };
            });
          }}
          aria-label={`Expand Pomodoro timer (${phaseLabel(phase)} ${formatClock(secondsLeft)}${running ? " running" : ""})`}
          aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight"
          title={`${phaseLabel(phase)} · ${formatClock(secondsLeft)} (drag to move, click to expand)`}
          className={`flex h-11 w-11 items-center justify-center rounded-full border border-[var(--border-subtle)] ${floatingSurfaceClass} text-white shadow-xl transition ${floatingHoverClass} cursor-pointer ${
            running ? "animate-pomodoro-heartbeat" : ""
          }`}
          style={{
            ...getBubbleDockStyle(timerState.dockPosition, bubbleDragPoint),
            cursor: bubbleDragPoint ? "grabbing" : "grab",
          }}
        >
          <span
            aria-hidden="true"
            className={`h-3 w-3 rounded-full ${phaseIndicatorClass}`}
          />
        </button>
      ) : (
        <div
          className={`flex items-center rounded-full border border-[var(--border-subtle)] ${floatingSurfaceClass} text-white shadow-xl transition ${
            running ? "animate-pomodoro-heartbeat" : ""
          }`}
        >
          <button
            type="button"
            onClick={() =>
              updateTimerState((prev) => ({
                ...prev,
                expanded: !prev.expanded,
                collapsedToDot: false,
                layoutPreferenceSet: true,
              }))
            }
            aria-expanded={expanded}
            aria-label={`Pomodoro timer ${phaseLabel(phase)} ${formatClock(secondsLeft)}${running ? " running" : ""}`}
            className={`flex items-center gap-2.5 rounded-l-full py-2.5 pl-4 pr-2.5 transition ${floatingHoverClass} cursor-pointer`}
          >
            <span
              aria-hidden="true"
              className={`h-2.5 w-2.5 rounded-full ${phaseIndicatorClass}`}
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
          <button
            type="button"
            onClick={() =>
              updateTimerState((prev) => ({
                ...prev,
                expanded: false,
                collapsedToDot: true,
                layoutPreferenceSet: true,
              }))
            }
            aria-label="Collapse timer to dot"
            title="Collapse to dot"
            className={`flex h-full items-center justify-center rounded-r-full border-l border-white/15 py-2.5 pl-2 pr-3 text-white/80 transition ${floatingHoverClass} hover:text-white cursor-pointer`}
          >
            <svg
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m13 17 5-5-5-5" />
              <path d="m6 17 5-5-5-5" />
            </svg>
          </button>
        </div>
      )}
    </div>
    </>
  );
}

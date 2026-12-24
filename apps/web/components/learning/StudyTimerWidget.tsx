"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";

function formatElapsed(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const mm = String(mins).padStart(2, "0");
  const ss = String(secs).padStart(2, "0");
  return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function StudyTimerWidget({
  programId,
  subjectId,
  lessonId,
  compact = false,
}: {
  programId?: string;
  subjectId?: string;
  lessonId?: string;
  compact?: boolean;
}) {
  const queryClient = useQueryClient();
  const [optimisticStartedAt, setOptimisticStartedAt] = useState<number | null>(
    null,
  );
  const [stoppingSeconds, setStoppingSeconds] = useState<number | null>(null);
  const [tickNow, setTickNow] = useState(() => Date.now());
  const [syncedAt, setSyncedAt] = useState(() => Date.now());
  const [lastError, setLastError] = useState<string | null>(null);

  const pomodoroStartQuery = useQuery<number | null>({
    queryKey: ["learning", "time-session", "pomodoro-starting"],
    queryFn: async () => null,
    enabled: false,
  });
  const trackingStartedAt =
    optimisticStartedAt ?? pomodoroStartQuery.data ?? null;

  const plannerQuery = useQuery({
    queryKey: ["planner", programId],
    enabled: Boolean(programId),
    queryFn: async () => {
      const res = await api.GET("/planner/programs/{programId}", {
        params: { path: { programId: programId! } },
      });
      if (res.error || !res.data) return null;
      return res.data;
    },
  });
  const isPomodoroSynced = Boolean(
    plannerQuery.data?.setupCompleted &&
      plannerQuery.data?.studyTechnique === "pomodoro",
  );

  const activeQuery = useQuery({
    queryKey: ["learning", "time-session", "active"],
    queryFn: async () => {
      const res = await api.GET("/learning/time-sessions/active");
      if (res.error) throw new Error("Failed to load active study session");
      setSyncedAt(Date.now());
      return res.data ?? null;
    },
    refetchOnWindowFocus: true,
    refetchInterval: trackingStartedAt === null ? false : 1000,
  });

  const session = activeQuery.data ?? null;

  const invalidateTimerData = () => {
    void queryClient.invalidateQueries({
      queryKey: ["learning", "time-session"],
    });
    void queryClient.invalidateQueries({ queryKey: ["analytics"] });
  };

  const startMutation = useMutation({
    mutationFn: async () => {
      setLastError(null);
      const idempotencyKey =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? `start-${crypto.randomUUID()}`
          : undefined;
      const res = await api.POST("/learning/time-sessions/start", {
        body: {
          programId,
          subjectId,
          lessonId,
          activityType: "review",
          idempotencyKey,
        },
      });
      if (res.error) throw new Error("Could not start review timer.");
      setSyncedAt(Date.now());
      return res.data;
    },
    onMutate: () => {
      const startedAt = Date.now();
      setOptimisticStartedAt(startedAt);
      setTickNow(startedAt);
      setSyncedAt(startedAt);
    },
    onSuccess: (data) => {
      setOptimisticStartedAt(null);
      queryClient.setQueryData(["learning", "time-session", "active"], data);
      invalidateTimerData();
    },
    onError: (err) => {
      setOptimisticStartedAt(null);
      setLastError((err as Error).message);
    },
  });

  const heartbeatMutation = useMutation({
    mutationFn: async (sessionId: string) => {
      const clientEventId =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? `hb-${crypto.randomUUID()}`
          : undefined;
      const res = await api.POST(
        "/learning/time-sessions/{sessionId}/heartbeat",
        {
          params: { path: { sessionId } },
          body: { clientEventId },
        },
      );
      if (res.error) throw new Error("Heartbeat failed.");
      setSyncedAt(Date.now());
      return res.data;
    },
    onSuccess: (data) => {
      queryClient.setQueryData(
        ["learning", "time-session", "active"],
        data.status === "active" || data.status === "paused" ? data : null,
      );
    },
  });

  const pauseMutation = useMutation({
    mutationFn: async (sessionId: string) => {
      setLastError(null);
      const res = await api.POST("/learning/time-sessions/{sessionId}/pause", {
        params: { path: { sessionId } },
        body: {},
      });
      if (res.error) throw new Error("Could not pause session.");
      setSyncedAt(Date.now());
      return res.data;
    },
    onSuccess: (data) => {
      queryClient.setQueryData(
        ["learning", "time-session", "active"],
        data.status === "paused" || data.status === "active" ? data : null,
      );
      invalidateTimerData();
    },
    onError: (err) => setLastError((err as Error).message),
  });

  const resumeMutation = useMutation({
    mutationFn: async (sessionId: string) => {
      setLastError(null);
      const res = await api.POST("/learning/time-sessions/{sessionId}/resume", {
        params: { path: { sessionId } },
        body: {},
      });
      if (res.error) throw new Error("Could not resume session.");
      setSyncedAt(Date.now());
      return res.data;
    },
    onSuccess: (data) => {
      queryClient.setQueryData(["learning", "time-session", "active"], data);
      invalidateTimerData();
    },
    onError: (err) => setLastError((err as Error).message),
  });

  const stopMutation = useMutation({
    mutationFn: async (sessionId: string) => {
      setLastError(null);
      const res = await api.POST("/learning/time-sessions/{sessionId}/stop", {
        params: { path: { sessionId } },
        body: {},
      });
      if (res.error) throw new Error("Could not stop session.");
      return res.data;
    },
    onSuccess: () => {
      setStoppingSeconds(null);
      queryClient.setQueryData(["learning", "time-session", "active"], null);
      invalidateTimerData();
    },
    onError: (err) => {
      setStoppingSeconds(null);
      setLastError((err as Error).message);
    },
  });

  // Local 1s display ticker between server synchronizations
  useEffect(() => {
    if (
      (!session || session.status !== "active") &&
      trackingStartedAt === null
    ) {
      return;
    }
    const id = window.setInterval(() => setTickNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [session, trackingStartedAt]);

  // Periodic server heartbeat (every recommendedHeartbeatSeconds, default 30s)
  useEffect(() => {
    if (!session || session.status !== "active") return;
    const intervalMs = Math.max(
      15_000,
      (session.recommendedHeartbeatSeconds ?? 30) * 1000,
    );
    const id = window.setInterval(() => {
      heartbeatMutation.mutate(session.id);
    }, intervalMs);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.id, session?.status, session?.recommendedHeartbeatSeconds]);

  const displayedSeconds = useMemo(() => {
    if (stoppingSeconds !== null) return stoppingSeconds;
    if (!session) {
      return trackingStartedAt === null
        ? 0
        : Math.max(0, Math.floor((tickNow - trackingStartedAt) / 1000));
    }
    if (session.status !== "active") return session.activeSeconds;
    const serverTime = Date.parse(session.serverTime);
    const syncTime = Number.isNaN(serverTime) ? syncedAt : serverTime;
    const extraSec = Math.max(0, Math.floor((tickNow - syncTime) / 1000));
    return (
      session.activeSeconds +
      Math.min(extraSec, session.heartbeatTimeoutSeconds ?? 150)
    );
  }, [session, stoppingSeconds, tickNow, syncedAt, trackingStartedAt]);

  const stopSession = (sessionId: string) => {
    setStoppingSeconds(displayedSeconds);
    stopMutation.mutate(sessionId);
  };

  const busy =
    ((startMutation.isPending || trackingStartedAt !== null) && !session) ||
    pauseMutation.isPending ||
    resumeMutation.isPending ||
    stopMutation.isPending;

  const statusLabel = session
    ? session.status.toUpperCase()
    : trackingStartedAt !== null
      ? "SYNCING"
      : "IDLE";
  const statusColor =
    session?.status === "active" || trackingStartedAt !== null
      ? "bg-[#E8FFD7] text-[#264D2D] dark:bg-[#1E3B25] dark:text-[#93DA97]"
      : session?.status === "paused"
        ? "bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
        : "bg-[#EEF5EA] text-[#5E7463] dark:bg-[#1F2F23] dark:text-[#9BB59E]";

  return (
    <div
      className={
        compact
          ? "flex flex-wrap items-center gap-3 rounded-2xl border border-[#DCEAD5] bg-white px-4 py-2.5 shadow-sm dark:border-[#273B2B] dark:bg-[#142017]"
          : "rounded-[24px] border border-[#DCEAD5] bg-white p-5 shadow-sm dark:border-[#273B2B] dark:bg-[#142017]"
      }
    >
      <div className={compact ? "flex items-center gap-3" : "flex flex-wrap items-start justify-between gap-4"}>
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold tracking-[0.14em] text-[#5E7463] uppercase dark:text-[#9BB59E]">
              Review Time
            </span>
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${statusColor}`}>
              {statusLabel}
            </span>
            <span className="rounded-full bg-[#EEF5EA] px-2 py-0.5 text-[10px] font-bold text-[#3E5F44] dark:bg-[#1F2F23] dark:text-[#93DA97]">
              {isPomodoroSynced ? "POMODORO SYNC" : "MANUAL"}
            </span>
          </div>
          <p
            aria-live="polite"
            className={
              compact
                ? "font-mono text-lg font-extrabold text-[#1E3524] dark:text-[#E8FFD7]"
                : "mt-1.5 font-mono text-3xl font-extrabold text-[#1E3524] dark:text-[#E8FFD7]"
            }
          >
            {formatElapsed(displayedSeconds)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isPomodoroSynced ? (
            <>
              <span className="rounded-xl border border-[#DCEAD5] bg-[#F7FCF4] px-3 py-2 text-xs font-semibold text-[#5E7463] dark:border-[#273B2B] dark:bg-[#19281D] dark:text-[#9BB59E]">
                Controlled by Pomodoro (Start · Break · Pause)
              </span>
              {session && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => stopSession(session.id)}
                  className="rounded-xl bg-[#1E3524] px-3.5 py-2 text-xs font-bold text-white transition hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3E5F44] disabled:opacity-50 dark:bg-[#E8FFD7] dark:text-[#142017]"
                >
                  {stopMutation.isPending ? "Saving..." : "Stop & save"}
                </button>
              )}
            </>
          ) : !session ? (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => startMutation.mutate()}
                className="rounded-xl bg-[#3E5F44] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#2F4A34] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3E5F44] disabled:opacity-50 dark:bg-[#93DA97] dark:text-[#142017] dark:hover:bg-[#7FCB84]"
              >
                {trackingStartedAt !== null
                  ? "Syncing..."
                  : "Start review timer"}
              </button>
            </>
          ) : session.status === "active" ? (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => pauseMutation.mutate(session.id)}
                className="rounded-xl border border-[#DCEAD5] bg-[#F7FCF4] px-3.5 py-2 text-xs font-bold text-[#1E3524] transition hover:bg-[#E8FFD7] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#3E5F44] disabled:opacity-50 dark:border-[#273B2B] dark:bg-[#19281D] dark:text-[#E8FFD7]"
              >
                {pauseMutation.isPending ? "Pausing..." : "Pause"}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => stopSession(session.id)}
                className="rounded-xl bg-[#1E3524] px-3.5 py-2 text-xs font-bold text-white transition hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#3E5F44] disabled:opacity-50 dark:bg-[#E8FFD7] dark:text-[#142017]"
              >
                {stopMutation.isPending ? "Saving..." : "Stop & save"}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => resumeMutation.mutate(session.id)}
                className="rounded-xl bg-[#3E5F44] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-[#2F4A34] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#3E5F44] disabled:opacity-50 dark:bg-[#93DA97] dark:text-[#142017]"
              >
                {resumeMutation.isPending ? "Resuming..." : "Resume"}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => stopSession(session.id)}
                className="rounded-xl border border-[#DCEAD5] bg-[#F7FCF4] px-3.5 py-2 text-xs font-bold text-[#1E3524] transition hover:bg-[#E8FFD7] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#3E5F44] disabled:opacity-50 dark:border-[#273B2B] dark:bg-[#19281D] dark:text-[#E8FFD7]"
              >
                {stopMutation.isPending ? "Saving..." : "Stop & save"}
              </button>
            </>
          )}
        </div>
      </div>

      {!compact && (
        <p className="mt-3 text-[11px] text-[#5E7463] dark:text-[#9BB59E]">
          Review time is calculated server-side from periodic heartbeats while active.
          Pomodoro breaks save the current session; Pause stops tracking temporarily.
          Inactive sessions may expire.
          Formal exam timers are tracked separately.
        </p>
      )}
      {lastError && (
        <p className="mt-2 text-xs font-semibold text-red-600 dark:text-red-400">
          {lastError}
        </p>
      )}
    </div>
  );
}

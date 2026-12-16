"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { WorkspaceShell } from "@/components/shell/WorkspaceShell";
import { usePrimaryProgram } from "@/hooks/usePrimaryProgram";
import { api } from "@/lib/api";

type ActivityType = "lesson" | "practice" | "flashcards" | "mock_exam";

export default function StudyPlannerPage() {
  const queryClient = useQueryClient();
  const { programId, isLoading: progLoading } = usePrimaryProgram();

  const [dailyMinutes, setDailyMinutes] = useState("90");
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [newTaskSubject, setNewTaskSubject] = useState("");
  const [newTaskDate, setNewTaskDate] = useState("");

  const [sessionSubject, setSessionSubject] = useState("");
  const [sessionType, setSessionType] = useState<ActivityType>("practice");
  const [sessionMinutes, setSessionMinutes] = useState("30");
  const [sessionNotes, setSessionNotes] = useState("");
  const [timerRunning, setTimerRunning] = useState(false);
  const [timerSeconds, setTimerSeconds] = useState(0);

  const [targetEdits, setTargetEdits] = useState<
    Record<string, { weeklyTargetMinutes: string; targetMasteryPct: string }>
  >({});

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setTimerSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  const plannerQuery = useQuery({
    queryKey: ["planner", programId],
    enabled: Boolean(programId),
    queryFn: async () => {
      const res = await api.GET("/planner/programs/{programId}", {
        params: { path: { programId } },
      });
      if (res.error || !res.data) throw new Error("Unable to load planner");
      return res.data;
    },
  });

  const refreshPlanner = () => {
    void queryClient.invalidateQueries({ queryKey: ["planner", programId] });
    void queryClient.invalidateQueries({ queryKey: ["learning", "streak"] });
  };

  const generatePlan = useMutation({
    mutationFn: async () => {
      const res = await api.POST("/planner/programs/{programId}/generate", {
        params: { path: { programId } },
        body: { dailyMinutes: Number(dailyMinutes) || 90 },
      });
      if (res.error || !res.data) {
        throw new Error("Failed to generate adaptive schedule");
      }
      return res.data;
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(["planner", programId], updated);
      refreshPlanner();
    },
  });

  const createItem = useMutation({
    mutationFn: async () => {
      const subjectCode =
        newTaskSubject ||
        plannerQuery.data?.subjectTargets[0]?.subjectCode ||
        plannerQuery.data?.programCode ||
        "GEN";
      const res = await api.POST("/planner/programs/{programId}/items", {
        params: { path: { programId } },
        body: {
          subjectCode,
          title: newTaskTitle.trim(),
          itemType: "lesson",
          scheduledDate: newTaskDate || new Date().toISOString().slice(0, 10),
          targetMinutes: 45,
        },
      });
      if (res.error) throw new Error("Failed to add study item");
    },
    onSuccess: () => {
      setNewTaskTitle("");
      refreshPlanner();
    },
  });

  const toggleItem = useMutation({
    mutationFn: async (itemId: string) => {
      const res = await api.PATCH("/planner/items/{itemId}/toggle", {
        params: { path: { itemId } },
      });
      if (res.error) throw new Error("Failed to update study item");
    },
    onSuccess: refreshPlanner,
  });

  const deleteItem = useMutation({
    mutationFn: async (itemId: string) => {
      const res = await api.DELETE("/planner/items/{itemId}", {
        params: { path: { itemId } },
      });
      if (res.error) throw new Error("Failed to delete study item");
    },
    onSuccess: refreshPlanner,
  });

  const logSession = useMutation({
    mutationFn: async (minutesOverride?: number) => {
      const subjectCode =
        sessionSubject ||
        plannerQuery.data?.subjectTargets[0]?.subjectCode ||
        plannerQuery.data?.programCode ||
        "GEN";
      const mins = Math.max(1, minutesOverride ?? (Number(sessionMinutes) || 30));
      const res = await api.POST("/planner/programs/{programId}/sessions", {
        params: { path: { programId } },
        body: {
          subjectCode,
          activityType: sessionType,
          durationMinutes: mins,
          notes: sessionNotes.trim() || undefined,
        },
      });
      if (res.error) throw new Error("Failed to log study session");
    },
    onSuccess: () => {
      setTimerRunning(false);
      setTimerSeconds(0);
      setSessionNotes("");
      refreshPlanner();
    },
  });

  const saveTarget = useMutation({
    mutationFn: async ({
      subjectCode,
      weeklyTargetMinutes,
      targetMasteryPct,
    }: {
      subjectCode: string;
      weeklyTargetMinutes: number;
      targetMasteryPct: number;
    }) => {
      const res = await api.PUT("/planner/programs/{programId}/targets", {
        params: { path: { programId } },
        body: { subjectCode, weeklyTargetMinutes, targetMasteryPct },
      });
      if (res.error) throw new Error("Failed to save subject target");
    },
    onSuccess: refreshPlanner,
  });

  const planner = plannerQuery.data;
  const completedCount =
    planner?.schedule.filter((item) => Boolean(item.completedAt)).length ?? 0;
  const totalScheduledCount = planner?.schedule.length ?? 0;

  return (
    <WorkspaceShell title="Personalized Study Planner">
      <div className="space-y-5">
        {(progLoading || plannerQuery.isLoading) && (
          <div className="h-36 animate-pulse rounded-3xl bg-surface" />
        )}

        {planner && (
          <>
            <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-surface p-5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                  Exam Countdown
                </p>
                <p className="mt-2 font-display text-3xl font-extrabold text-ink tabular-nums">
                  {planner.daysUntilExam !== null
                    ? `${planner.daysUntilExam}d`
                    : "—"}
                </p>
                <p className="mt-1 text-xs text-ink-secondary">
                  {planner.boardExamDate
                    ? `Target: ${planner.boardExamDate}`
                    : "Set target exam date in Settings"}
                </p>
              </div>

              <div className="rounded-2xl border border-[var(--border-subtle)] bg-surface p-5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                  Weekly Study Time
                </p>
                <p className="mt-2 font-display text-3xl font-extrabold text-ink tabular-nums">
                  {planner.weeklyMinutesLogged}m
                </p>
                <p className="mt-1 text-xs text-ink-secondary">
                  {planner.weeklyCompletionPct}% of{" "}
                  {planner.weeklyMinutesTarget}m weekly target
                </p>
              </div>

              <div className="rounded-2xl border border-[var(--border-subtle)] bg-surface p-5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                  Consistency (7 Days)
                </p>
                <p className="mt-2 font-display text-3xl font-extrabold text-ink tabular-nums">
                  {planner.consistencyPctLast7Days}%
                </p>
                <p className="mt-1 text-xs text-ink-secondary">
                  Current streak: {planner.streakCount} day
                  {planner.streakCount === 1 ? "" : "s"}
                </p>
              </div>

              <div className="rounded-2xl border border-[var(--border-subtle)] bg-surface p-5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                  Schedule Completion
                </p>
                <p className="mt-2 font-display text-3xl font-extrabold text-ink tabular-nums">
                  {completedCount} / {totalScheduledCount}
                </p>
                <p className="mt-1 text-xs text-ink-secondary">
                  tasks completed this week
                </p>
              </div>
            </section>

            <section className="grid gap-4 xl:grid-cols-12">
              <div className="rounded-3xl border border-[var(--border-subtle)] bg-surface p-6 space-y-4 xl:col-span-6">
                <h2 className="font-display text-base font-bold text-ink">
                  Adaptive Recommendations &amp; Weak-Topic Priority
                </h2>
                {planner.recommendations.length > 0 && (
                  <ul className="space-y-1.5 text-xs text-ink-secondary list-disc pl-5">
                    {planner.recommendations.map((rec, idx) => (
                      <li key={idx}>{rec}</li>
                    ))}
                  </ul>
                )}
                <div className="space-y-2.5 pt-2">
                  {planner.weakTopics.map((topic) => (
                    <div
                      key={topic.subjectCode}
                      className="rounded-2xl border border-[var(--border-subtle)] bg-canvas p-3.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-ink">
                          {topic.subjectCode} · {topic.subjectName}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                            topic.priority === "high"
                              ? "bg-red-100 text-red-800"
                              : topic.priority === "medium"
                                ? "bg-amber-100 text-amber-900"
                                : "bg-surface-soft text-accent"
                          }`}
                        >
                          {topic.priority} priority · {topic.masteryPct}%
                        </span>
                      </div>
                      <p className="mt-1 text-ink-secondary">{topic.reason}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-3xl border border-[var(--border-subtle)] bg-surface p-6 space-y-4 xl:col-span-6">
                <h2 className="font-display text-base font-bold text-ink">
                  Study Session Tracker
                </h2>
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-canvas p-4">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                      Live Session Timer
                    </p>
                    <p className="mt-1 font-mono text-2xl font-extrabold text-ink tabular-nums">
                      {String(Math.floor(timerSeconds / 60)).padStart(2, "0")}:
                      {String(timerSeconds % 60).padStart(2, "0")}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setTimerRunning((r) => !r)}
                      className="rounded-xl bg-accent px-3.5 py-2 text-xs font-bold text-white cursor-pointer"
                    >
                      {timerRunning ? "Pause" : "Start Timer"}
                    </button>
                    {timerSeconds > 0 && (
                      <button
                        type="button"
                        disabled={logSession.isPending}
                        onClick={() =>
                          logSession.mutate(
                            Math.max(1, Math.round(timerSeconds / 60)),
                          )
                        }
                        className="rounded-xl border border-[var(--border-subtle)] bg-surface px-3.5 py-2 text-xs font-bold text-ink cursor-pointer"
                      >
                        Log Timer Session
                      </button>
                    )}
                  </div>
                </div>

                <form
                  className="grid gap-3 sm:grid-cols-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    logSession.mutate(undefined);
                  }}
                >
                  <select
                    aria-label="Session subject"
                    value={
                      sessionSubject ||
                      planner.subjectTargets[0]?.subjectCode ||
                      planner.programCode
                    }
                    onChange={(e) => setSessionSubject(e.target.value)}
                    className="rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-xs text-ink"
                  >
                    {planner.subjectTargets.map((t) => (
                      <option key={t.subjectCode} value={t.subjectCode}>
                        {t.subjectCode}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Session activity"
                    value={sessionType}
                    onChange={(e) =>
                      setSessionType(e.target.value as ActivityType)
                    }
                    className="rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-xs text-ink"
                  >
                    <option value="lesson">Lesson</option>
                    <option value="practice">Practice</option>
                    <option value="flashcards">Flashcards</option>
                    <option value="mock_exam">Mock Exam</option>
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={600}
                    aria-label="Session minutes"
                    value={sessionMinutes}
                    onChange={(e) => setSessionMinutes(e.target.value)}
                    className="rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-xs text-ink"
                  />
                  <input
                    type="text"
                    placeholder="Notes (optional)"
                    value={sessionNotes}
                    onChange={(e) => setSessionNotes(e.target.value)}
                    className="sm:col-span-2 rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-xs text-ink"
                  />
                  <button
                    type="submit"
                    disabled={logSession.isPending}
                    className="rounded-xl bg-accent px-4 py-2 text-xs font-bold text-white cursor-pointer"
                  >
                    Log Session
                  </button>
                </form>

                {planner.recentSessions.length > 0 && (
                  <div className="space-y-1.5 pt-2">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                      Recent Sessions
                    </p>
                    {planner.recentSessions.slice(0, 4).map((s) => (
                      <div
                        key={s.id}
                        className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-xs"
                      >
                        <span className="font-semibold text-ink">
                          {s.subjectCode} · {s.activityType.replace("_", " ")}
                        </span>
                        <span className="font-bold text-accent tabular-nums">
                          {s.durationMinutes} min
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            <section className="rounded-3xl border border-[var(--border-subtle)] bg-surface p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-bold text-ink">
                    7-Day Study Schedule
                  </h2>
                  <p className="text-xs text-ink-secondary">
                    Auto-prioritizes weak subjects or add custom study blocks.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="number"
                    min={30}
                    max={600}
                    aria-label="Daily study minutes"
                    value={dailyMinutes}
                    onChange={(e) => setDailyMinutes(e.target.value)}
                    className="w-20 rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-1.5 text-xs text-ink"
                  />
                  <button
                    type="button"
                    disabled={generatePlan.isPending}
                    onClick={() => generatePlan.mutate()}
                    className="rounded-xl bg-accent px-4 py-2 text-xs font-bold text-white cursor-pointer"
                  >
                    {generatePlan.isPending
                      ? "Generating..."
                      : "Generate Adaptive 7-Day Plan"}
                  </button>
                </div>
              </div>

              <form
                className="grid gap-2 sm:grid-cols-5"
                onSubmit={(e) => {
                  e.preventDefault();
                  createItem.mutate();
                }}
              >
                <input
                  type="text"
                  required
                  placeholder="Add custom study task..."
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  className="sm:col-span-2 rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-xs text-ink"
                />
                <select
                  aria-label="Task subject"
                  value={
                    newTaskSubject ||
                    planner.subjectTargets[0]?.subjectCode ||
                    planner.programCode
                  }
                  onChange={(e) => setNewTaskSubject(e.target.value)}
                  className="rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-xs text-ink"
                >
                  {planner.subjectTargets.map((t) => (
                    <option key={t.subjectCode} value={t.subjectCode}>
                      {t.subjectCode}
                    </option>
                  ))}
                </select>
                <input
                  type="date"
                  value={newTaskDate}
                  onChange={(e) => setNewTaskDate(e.target.value)}
                  className="rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-xs text-ink"
                />
                <button
                  type="submit"
                  disabled={newTaskTitle.trim().length < 2 || createItem.isPending}
                  className="rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-xs font-bold text-ink hover:border-accent cursor-pointer"
                >
                  Add Task
                </button>
              </form>

              {planner.schedule.length === 0 ? (
                <p className="rounded-2xl border border-[var(--border-subtle)] bg-canvas p-4 text-xs text-ink-secondary">
                  No tasks scheduled for the next 7 days yet. Click{" "}
                  <strong>Generate Adaptive 7-Day Plan</strong> to build one
                  automatically.
                </p>
              ) : (
                <div className="space-y-2">
                  {planner.schedule.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-canvas px-4 py-3 text-xs"
                    >
                      <label className="flex cursor-pointer items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={Boolean(item.completedAt)}
                          onChange={() => toggleItem.mutate(item.id)}
                          className="h-4 w-4 accent-[#3E5F44]"
                        />
                        <div className="min-w-0">
                          <p
                            className={`font-semibold ${
                              item.completedAt
                                ? "line-through text-ink-muted"
                                : "text-ink"
                            }`}
                          >
                            {item.title}
                          </p>
                          <p className="text-[11px] text-ink-muted">
                            {item.scheduledDate} · {item.subjectCode} ·{" "}
                            {item.targetMinutes} min
                          </p>
                        </div>
                      </label>
                      <button
                        type="button"
                        onClick={() => deleteItem.mutate(item.id)}
                        className="text-red-700 font-semibold hover:underline cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-3xl border border-[var(--border-subtle)] bg-surface p-6 space-y-4">
              <h2 className="font-display text-base font-bold text-ink">
                Subject-Based Study Targets
              </h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {planner.subjectTargets.map((target) => {
                  const draft = targetEdits[target.subjectCode] ?? {
                    weeklyTargetMinutes: String(target.weeklyTargetMinutes),
                    targetMasteryPct: String(target.targetMasteryPct),
                  };
                  const pct =
                    target.weeklyTargetMinutes > 0
                      ? Math.min(
                          100,
                          Math.round(
                            (target.loggedMinutesThisWeek /
                              target.weeklyTargetMinutes) *
                              100,
                          ),
                        )
                      : 0;
                  return (
                    <div
                      key={target.subjectCode}
                      className="rounded-2xl border border-[var(--border-subtle)] bg-canvas p-4 space-y-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-ink">
                          {target.subjectCode} · {target.subjectName}
                        </span>
                        <span className="font-semibold text-accent tabular-nums">
                          {target.loggedMinutesThisWeek} /{" "}
                          {target.weeklyTargetMinutes}m ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-surface">
                        <div
                          className="h-full rounded-full bg-accent"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="flex flex-wrap items-end gap-2 pt-1">
                        <label className="grid gap-1 text-[11px] text-ink-muted">
                          Weekly min
                          <input
                            type="number"
                            min={30}
                            max={2500}
                            value={draft.weeklyTargetMinutes}
                            onChange={(e) =>
                              setTargetEdits((prev) => ({
                                ...prev,
                                [target.subjectCode]: {
                                  ...draft,
                                  weeklyTargetMinutes: e.target.value,
                                },
                              }))
                            }
                            className="w-24 rounded-lg border border-[var(--border-subtle)] bg-surface px-2 py-1 text-xs text-ink"
                          />
                        </label>
                        <label className="grid gap-1 text-[11px] text-ink-muted">
                          Target mastery %
                          <input
                            type="number"
                            min={50}
                            max={100}
                            value={draft.targetMasteryPct}
                            onChange={(e) =>
                              setTargetEdits((prev) => ({
                                ...prev,
                                [target.subjectCode]: {
                                  ...draft,
                                  targetMasteryPct: e.target.value,
                                },
                              }))
                            }
                            className="w-24 rounded-lg border border-[var(--border-subtle)] bg-surface px-2 py-1 text-xs text-ink"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            saveTarget.mutate({
                              subjectCode: target.subjectCode,
                              weeklyTargetMinutes:
                                Number(draft.weeklyTargetMinutes) || 180,
                              targetMasteryPct:
                                Number(draft.targetMasteryPct) || 80,
                            })
                          }
                          className="rounded-lg bg-accent px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
                        >
                          Save
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </>
        )}
      </div>
    </WorkspaceShell>
  );
}

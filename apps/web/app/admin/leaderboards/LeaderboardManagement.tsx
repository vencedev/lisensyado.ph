"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { MathText } from "@/components/content/MathText";
import { api } from "@/lib/api";
import type { components } from "@/lib/api.types";

type ExamType = components["schemas"]["UpdateExamTypeDto"]["examType"];

const EXAM_TYPE_OPTIONS: Array<{ value: ExamType; label: string }> = [
  { value: "other", label: "Other (unranked)" },
  { value: "mock_board", label: "Mock Board" },
  { value: "evaluation", label: "Evaluation" },
];

export function LeaderboardManagement() {
  const queryClient = useQueryClient();
  const [selectedProgramId, setSelectedProgramId] = useState("");
  const [boardExamDate, setBoardExamDate] = useState("");
  const [error, setError] = useState<string | null>(null);

  const programs = useQuery({
    queryKey: ["programs"],
    queryFn: async () => {
      const res = await api.GET("/programs");
      if (res.error) throw new Error("Failed to load Programs");
      return res.data ?? [];
    },
  });
  const programId = selectedProgramId || programs.data?.[0]?.id || "";
  const management = useQuery({
    queryKey: ["admin", "leaderboard-management", programId],
    enabled: Boolean(programId),
    queryFn: async () => {
      const res = await api.GET(
        "/admin/programs/{programId}/leaderboard-management",
        { params: { path: { programId } } },
      );
      if (res.error) throw new Error("Failed to load leaderboard settings");
      return res.data;
    },
  });

  const refreshManagement = () => {
    setError(null);
    void queryClient.invalidateQueries({
      queryKey: ["admin", "leaderboard-management", programId],
    });
  };
  const createSeason = useMutation({
    mutationFn: async () => {
      const res = await api.POST(
        "/admin/programs/{programId}/leaderboard-seasons",
        {
          params: { path: { programId } },
          body: {
            boardExamDate:
              boardExamDate ||
              management.data?.currentSeason?.boardExamDate ||
              "",
          },
        },
      );
      if (res.error) throw new Error("Failed to start a new season");
    },
    onSuccess: refreshManagement,
    onError: (cause) =>
      setError(cause instanceof Error ? cause.message : "Season update failed"),
  });
  const correctSchedule = useMutation({
    mutationFn: async () => {
      const res = await api.PATCH(
        "/admin/programs/{programId}/leaderboard-seasons/current",
        {
          params: { path: { programId } },
          body: { boardExamDate },
        },
      );
      if (res.error) throw new Error("Failed to correct the schedule date");
    },
    onSuccess: refreshManagement,
    onError: (cause) =>
      setError(
        cause instanceof Error ? cause.message : "Schedule update failed",
      ),
  });
  const updateExamType = useMutation({
    mutationFn: async ({
      examId,
      examType,
    }: {
      examId: string;
      examType: ExamType;
    }) => {
      const res = await api.PATCH("/admin/exams/{examId}/type", {
        params: { path: { examId } },
        body: { examType },
      });
      if (res.error) throw new Error("Failed to update exam classification");
    },
    onSuccess: refreshManagement,
    onError: (cause) =>
      setError(
        cause instanceof Error ? cause.message : "Exam classification failed",
      ),
  });

  const activeSeason = management.data?.currentSeason;
  const saving =
    createSeason.isPending ||
    correctSchedule.isPending ||
    updateExamType.isPending;

  return (
    <div className="space-y-5">
      <section className="rounded-3xl border border-[var(--border-subtle)] bg-surface p-6 shadow-sm">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-accent">
          Program settings
        </p>
        <h1 className="mt-2 font-display text-xl font-bold text-ink">
          Leaderboard seasons
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-ink-secondary">
          Schedule a board exam to start a new leaderboard season, or correct
          the active date without resetting the season. Existing exams remain
          unranked until classified.
        </p>

        {programs.isLoading ? (
          <p className="mt-5 text-sm text-ink-secondary">Loading Programs...</p>
        ) : programs.isError ? (
          <p role="alert" className="mt-5 text-sm text-red-700">
            Programs could not be loaded. Refresh the page to try again.
          </p>
        ) : programs.data?.length === 0 ? (
          <p className="mt-5 text-sm text-ink-secondary">
            No active Programs are available.
          </p>
        ) : (
          <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(12rem,0.7fr)_1fr]">
            <label className="grid content-start gap-1.5 text-xs font-semibold text-ink-secondary">
              Program
              <select
                value={programId}
                onChange={(event) => {
                  setSelectedProgramId(event.target.value);
                  setBoardExamDate("");
                  setError(null);
                }}
                className="rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2.5 text-sm text-ink"
              >
                {programs.data?.map((program) => (
                  <option key={program.id} value={program.id}>
                    {program.code} · {program.name}
                  </option>
                ))}
              </select>
            </label>

            <div className="rounded-2xl border border-[var(--border-subtle)] bg-canvas p-4">
              <h2 className="text-sm font-bold text-ink">
                Board exam schedule
              </h2>
              {management.isLoading ? (
                <p className="mt-2 text-xs text-ink-secondary">
                  Loading current schedule...
                </p>
              ) : management.isError ? (
                <p role="alert" className="mt-2 text-xs text-red-700">
                  Schedule settings could not be loaded.
                </p>
              ) : (
                <>
                  <p className="mt-1 text-xs text-ink-secondary">
                    {activeSeason
                      ? `Active since ${new Date(activeSeason.startsAt).toLocaleString()}`
                      : "No active season is scheduled."}
                  </p>
                  <label className="mt-4 grid max-w-xs gap-1.5 text-xs font-semibold text-ink-secondary">
                    Board exam date
                    <input
                      type="date"
                      required
                      value={boardExamDate || activeSeason?.boardExamDate || ""}
                      onChange={(event) => setBoardExamDate(event.target.value)}
                      className="rounded-xl border border-[var(--border-subtle)] bg-surface px-3 py-2 text-sm text-ink"
                    />
                  </label>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {activeSeason && (
                      <button
                        type="button"
                        disabled={!boardExamDate || saving}
                        onClick={() => correctSchedule.mutate()}
                        className="rounded-xl border border-[var(--border-subtle)] bg-surface px-3 py-2 text-xs font-semibold text-ink hover:bg-surface-soft disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {correctSchedule.isPending
                          ? "Saving..."
                          : "Correct schedule date"}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={
                        (!boardExamDate && !activeSeason?.boardExamDate) ||
                        saving
                      }
                      onClick={() => createSeason.mutate()}
                      className="rounded-xl bg-accent px-3 py-2 text-xs font-semibold text-white hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {createSeason.isPending
                        ? "Starting..."
                        : activeSeason
                          ? "Start new season"
                          : "Start season"}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
        {error && (
          <p role="alert" className="mt-4 text-sm text-red-700">
            {error}
          </p>
        )}
      </section>

      <section className="rounded-3xl border border-[var(--border-subtle)] bg-surface p-6 shadow-sm">
        <div>
          <h2 className="font-display text-lg font-bold text-ink">
            Exam classifications
          </h2>
          <p className="mt-1 text-xs text-ink-secondary">
            Only submitted Mock Board and Evaluation attempts count toward
            rankings.
          </p>
        </div>
        {management.isLoading ? (
          <p className="mt-4 text-sm text-ink-secondary">Loading exams...</p>
        ) : management.isError ? (
          <p className="mt-4 text-sm text-ink-secondary">
            Exam classifications are unavailable until settings load.
          </p>
        ) : management.data?.exams.length === 0 ? (
          <p className="mt-4 text-sm text-ink-secondary">
            There are no exams in this Program yet.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-[var(--border-subtle)] rounded-2xl border border-[var(--border-subtle)]">
            {management.data?.exams.map((exam) => (
              <li
                key={exam.id}
                className="flex flex-wrap items-center justify-between gap-3 p-4"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-ink">
                    <MathText text={exam.title} />
                  </p>
                  <p className="mt-0.5 text-xs text-ink-secondary">
                    {exam.isPublished ? "Published" : "Unpublished"}
                  </p>
                </div>
                <label className="grid gap-1 text-xs font-semibold text-ink-secondary">
                  Exam type
                  <select
                    aria-label={`Exam type for ${exam.title}`}
                    value={exam.examType}
                    disabled={saving}
                    onChange={(event) => {
                      const selected = EXAM_TYPE_OPTIONS.find(
                        (option) => option.value === event.target.value,
                      );
                      if (selected) {
                        updateExamType.mutate({
                          examId: exam.id,
                          examType: selected.value,
                        });
                      }
                    }}
                    className="rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm text-ink disabled:opacity-50"
                  >
                    {EXAM_TYPE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

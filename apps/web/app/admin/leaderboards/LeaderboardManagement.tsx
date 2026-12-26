"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { MathText } from "@/components/content/MathText";
import { useActivePortalId } from "@/lib/active-portal";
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
  const activePortalId = useActivePortalId();
  const [selectedProgramId, setSelectedProgramId] = useState("");
  const [boardExamDate, setBoardExamDate] = useState("");
  const [examTitle, setExamTitle] = useState("");
  const [examDescription, setExamDescription] = useState("");
  const [examDurationMinutes, setExamDurationMinutes] = useState("180");
  const [examXpAward, setExamXpAward] = useState("50");
  const [examXpAwards, setExamXpAwards] = useState<Record<string, string>>({});
  const [examType, setExamType] = useState<ExamType>("mock_board");
  const [examFreePreview, setExamFreePreview] = useState(false);
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<string[]>([]);
  const [examCreatedNotice, setExamCreatedNotice] = useState<string | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);

  const portalAccess = useQuery({
    queryKey: ["auth", "portal-access"],
    queryFn: async () => {
      const res = await api.GET("/auth/portal-access");
      if (res.error) throw new Error("Unable to load portal access");
      return res.data;
    },
  });
  const meQuery = useQuery({
    queryKey: ["auth", "me"],
    queryFn: async () => {
      const res = await api.GET("/auth/me");
      if (res.error) throw new Error("Unable to load your account");
      return res.data;
    },
  });
  const capabilities = portalAccess.data?.capabilities ?? [];
  const canManageSchedule = capabilities.includes(
    "leaderboards.manage_schedule",
  );
  const canManageClassifications = capabilities.includes(
    "exams.manage_classifications",
  );
  const canCreateMockBoards =
    capabilities.includes("exams.manage_mock_boards") ||
    canManageClassifications;

  const programs = useQuery({
    queryKey: ["programs"],
    queryFn: async () => {
      const res = await api.GET("/programs");
      if (res.error) throw new Error("Failed to load Programs");
      return res.data ?? [];
    },
  });
  const activeStaffRole =
    portalAccess.data?.staffRoles.find(
      (role) => role.id === activePortalId,
    ) ??
    (meQuery.data?.role === "admin"
      ? undefined
      : portalAccess.data?.staffRoles[0]);
  const availablePrograms =
    activeStaffRole?.programScope === "selected"
      ? (programs.data ?? []).filter((program) =>
          activeStaffRole.programIds.includes(program.id),
        )
      : (programs.data ?? []);
  const programId = availablePrograms.some(
    (program) => program.id === selectedProgramId,
  )
    ? selectedProgramId
    : (availablePrograms[0]?.id ?? "");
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

  const authoringQuery = useQuery({
    queryKey: ["content", "authoring", programId],
    enabled: Boolean(programId && canCreateMockBoards),
    queryFn: async () => {
      const res = await api.GET("/content/programs/{programId}/authoring", {
        params: { path: { programId } },
      });
      if (res.error) return null;
      return res.data ?? null;
    },
  });

  const createExam = useMutation({
    mutationFn: async () => {
      const duration = Number(examDurationMinutes);
      const res = await api.POST("/admin/programs/{programId}/exams", {
        params: { path: { programId } },
        body: {
          title: examTitle.trim(),
          description: examDescription.trim(),
          durationMinutes: Number.isFinite(duration) ? duration : 180,
          examType,
          xpAward:
            examType === "mock_board" || examType === "evaluation"
              ? Number(examXpAward)
              : 50,
          isFreePreview: examFreePreview,
          isPublished: true,
          questionIds:
            selectedQuestionIds.length > 0 ? selectedQuestionIds : undefined,
        },
      });
      if (res.error || !res.data) {
        throw new Error("Failed to create exam");
      }
      return res.data;
    },
    onSuccess: (created) => {
      setExamTitle("");
      setExamDescription("");
      setSelectedQuestionIds([]);
      setExamCreatedNotice(`Created exam "${created.title}".`);
      refreshManagement();
    },
    onError: (cause) =>
      setError(cause instanceof Error ? cause.message : "Failed to create exam"),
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
  const updateExamXpAward = useMutation({
    mutationFn: async ({
      examId,
      xpAward,
    }: {
      examId: string;
      xpAward: number;
    }) => {
      const res = await api.PATCH("/admin/exams/{examId}/xp-award", {
        params: { path: { examId } },
        body: { xpAward },
      });
      if (res.error) throw new Error("Failed to update exam XP award");
    },
    onSuccess: refreshManagement,
    onError: (cause) =>
      setError(cause instanceof Error ? cause.message : "Exam XP award failed"),
  });

  const activeSeason = management.data?.currentSeason;
  const saving =
    createSeason.isPending ||
    correctSchedule.isPending ||
    updateExamType.isPending ||
    updateExamXpAward.isPending;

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
        ) : availablePrograms.length === 0 ? (
          <p className="mt-5 text-sm text-ink-secondary">
            No active Programs are available in this portal.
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
                {availablePrograms.map((program) => (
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
                  {canManageSchedule ? (
                    <>
                      <label className="mt-4 grid max-w-xs gap-1.5 text-xs font-semibold text-ink-secondary">
                        Board exam date
                        <input
                          type="date"
                          required
                          value={
                            boardExamDate || activeSeason?.boardExamDate || ""
                          }
                          onChange={(event) =>
                            setBoardExamDate(event.target.value)
                          }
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
                  ) : (
                    <p className="mt-4 text-xs text-ink-secondary">
                      This season schedule is view-only.
                    </p>
                  )}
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
                    disabled={!canManageClassifications || saving}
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
                {(exam.examType === "mock_board" ||
                  exam.examType === "evaluation") && (
                  <div className="flex items-end gap-2">
                    <label className="grid gap-1 text-xs font-semibold text-ink-secondary">
                      XP award
                      <input
                        aria-label={`XP award for ${exam.title}`}
                        type="number"
                        min={0}
                        max={2147483647}
                        step={1}
                        required
                        value={examXpAwards[exam.id] ?? String(exam.xpAward)}
                        disabled={!canManageClassifications || saving}
                        onChange={(event) =>
                          setExamXpAwards((awards) => ({
                            ...awards,
                            [exam.id]: event.target.value,
                          }))
                        }
                        className="w-28 rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm text-ink disabled:opacity-50"
                      />
                    </label>
                    <button
                      type="button"
                      disabled={
                        !canManageClassifications ||
                        saving ||
                        !(examXpAwards[exam.id] ?? String(exam.xpAward)).trim() ||
                        !Number.isInteger(
                          Number(examXpAwards[exam.id] ?? exam.xpAward),
                        ) ||
                        Number(examXpAwards[exam.id] ?? exam.xpAward) < 0 ||
                        Number(examXpAwards[exam.id] ?? exam.xpAward) >
                          2147483647
                      }
                      onClick={() =>
                        updateExamXpAward.mutate({
                          examId: exam.id,
                          xpAward: Number(
                            examXpAwards[exam.id] ?? exam.xpAward,
                          ),
                        })
                      }
                      className="rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-xs font-semibold text-ink hover:bg-surface-soft disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Save XP award
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {!canManageClassifications && (
          <p className="mt-3 text-xs text-ink-secondary">
            Exam classifications are view-only.
          </p>
        )}
      </section>

      {canCreateMockBoards && programId && (
        <section className="rounded-3xl border border-[var(--border-subtle)] bg-surface p-6 shadow-sm space-y-4">
          <div>
            <h2 className="font-display text-lg font-bold text-ink">
              Create Mock Board Exam
            </h2>
            <p className="mt-1 text-xs text-ink-secondary">
              Assemble a timed Mock Board or Evaluation exam using questions
              from this Program&apos;s Question Bank.
            </p>
          </div>
          {examCreatedNotice && (
            <p role="status" className="text-xs font-semibold text-accent">
              {examCreatedNotice}
            </p>
          )}
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              createExam.mutate();
            }}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1 text-xs font-semibold text-ink-secondary">
                Exam title
                <input
                  value={examTitle}
                  onChange={(e) => setExamTitle(e.target.value)}
                  placeholder="CE Mock Board Exam 1"
                  required
                  className="rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm text-ink"
                />
              </label>
              <label className="grid gap-1 text-xs font-semibold text-ink-secondary">
                Duration (minutes)
                <input
                  type="number"
                  min={5}
                  max={600}
                  value={examDurationMinutes}
                  onChange={(e) => setExamDurationMinutes(e.target.value)}
                  required
                  className="rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm text-ink"
                />
              </label>
            </div>
            <label className="grid gap-1 text-xs font-semibold text-ink-secondary">
              Description
              <input
                value={examDescription}
                onChange={(e) => setExamDescription(e.target.value)}
                placeholder="Comprehensive mock board covering imported lesson problems"
                className="rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm text-ink"
              />
            </label>
            <div className="flex flex-wrap items-center gap-4">
              <label className="grid gap-1 text-xs font-semibold text-ink-secondary">
                Exam classification
                <select
                  value={examType}
                  onChange={(e) => setExamType(e.target.value as ExamType)}
                  className="rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm text-ink"
                >
                  {EXAM_TYPE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="mt-4 flex items-center gap-2 text-xs font-semibold text-ink-secondary">
                <input
                  type="checkbox"
                  checked={examFreePreview}
                  onChange={(e) => setExamFreePreview(e.target.checked)}
                  className="h-4 w-4 accent-[#3E5F44]"
                />
                Free preview
              </label>
            </div>
            {(examType === "mock_board" || examType === "evaluation") && (
              <label className="grid max-w-xs gap-1 text-xs font-semibold text-ink-secondary">
                XP award
                <input
                  type="number"
                  min={0}
                  max={2147483647}
                  step={1}
                  value={examXpAward}
                  onChange={(event) => setExamXpAward(event.target.value)}
                  required
                  className="rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm text-ink"
                />
              </label>
            )}

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-ink-secondary">
                  Select questions from Question Bank (
                  {selectedQuestionIds.length} selected · leave empty to include
                  all program questions)
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedQuestionIds(
                        (authoringQuery.data?.questions ?? []).map((q) => q.id),
                      )
                    }
                    className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-xs font-semibold text-ink cursor-pointer"
                  >
                    Select all
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedQuestionIds([])}
                    className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-xs font-semibold text-ink-secondary cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              </div>
              <div className="max-h-56 overflow-y-auto space-y-1.5 rounded-2xl border border-[var(--border-subtle)] bg-canvas p-3">
                {(authoringQuery.data?.questions ?? []).length === 0 ? (
                  <p className="text-xs text-ink-muted">
                    No questions in this Program&apos;s Question Bank yet.
                  </p>
                ) : (
                  (authoringQuery.data?.questions ?? []).map((q) => {
                    const checked = selectedQuestionIds.includes(q.id);
                    return (
                      <label
                        key={q.id}
                        className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-surface p-2.5 text-xs"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedQuestionIds((prev) =>
                              checked
                                ? prev.filter((id) => id !== q.id)
                                : [...prev, q.id],
                            )
                          }
                          className="mt-0.5 h-4 w-4 accent-[#3E5F44]"
                        />
                        <div className="min-w-0">
                          <span className="font-bold text-accent">
                            {q.subjectCode} · {q.type.toUpperCase()}
                          </span>
                          <p className="mt-0.5 text-ink line-clamp-2">
                            <MathText text={q.prompt} />
                          </p>
                        </div>
                      </label>
                    );
                  })
                )}
              </div>
            </div>

            <button
              type="submit"
              disabled={examTitle.trim().length < 3 || createExam.isPending}
              className="rounded-xl bg-accent px-4 py-2 text-xs font-bold text-white hover:bg-accent-hover disabled:opacity-50 cursor-pointer"
            >
              {createExam.isPending ? "Creating..." : "Create Mock Board Exam"}
            </button>
          </form>
        </section>
      )}
    </div>
  );
}

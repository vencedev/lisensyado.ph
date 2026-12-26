"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { MathText } from "@/components/content/MathText";
import { useActivePortalId } from "@/lib/active-portal";
import { api } from "@/lib/api";
import type { components } from "@/lib/api.types";

type ExamType = components["schemas"]["UpdateExamTypeDto"]["examType"];

const EXAM_TYPE_OPTIONS: Array<{ value: ExamType; label: string }> = [
  { value: "mock_board", label: "Mock Board Exam" },
  { value: "evaluation", label: "Evaluation Exam" },
  { value: "readiness_check", label: "Readiness Check" },
  { value: "other", label: "Other" },
];

export default function MockExamsAdminClient() {
  const queryClient = useQueryClient();
  const activePortalId = useActivePortalId();

  const [selectedProgramId, setSelectedProgramId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [durationMinutes, setDurationMinutes] = useState("180");
  const [xpAward, setXpAward] = useState("50");
  const [examType, setExamType] = useState<ExamType>("mock_board");
  const [isFreePreview, setIsFreePreview] = useState(false);
  const [isPublished, setIsPublished] = useState(true);
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<string[]>([]);
  const [questionSearch, setQuestionSearch] = useState("");
  const [subjectFilter, setSubjectFilter] = useState("all");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const meQuery = useQuery({
    queryKey: ["auth", "me"],
    queryFn: async () => {
      const res = await api.GET("/auth/me");
      if (res.error) return null;
      return res.data ?? null;
    },
  });

  const portalAccess = useQuery({
    queryKey: ["auth", "portal-access"],
    queryFn: async () => {
      const res = await api.GET("/auth/portal-access");
      if (res.error || !res.data) {
        throw new Error("Unable to load portal access");
      }
      return res.data;
    },
  });

  const activeStaffRole =
    portalAccess.data?.staffRoles.find((role) => role.id === activePortalId) ??
    (meQuery.data?.role === "admin"
      ? undefined
      : portalAccess.data?.staffRoles[0]);

  const capabilities =
    activeStaffRole?.capabilities ?? portalAccess.data?.capabilities ?? [];
  const canCreateMockBoards =
    meQuery.data?.role === "admin" ||
    capabilities.includes("exams.manage_mock_boards") ||
    capabilities.includes("exams.manage_classifications");

  const programsQuery = useQuery({
    queryKey: ["programs"],
    queryFn: async () => {
      const res = await api.GET("/programs");
      if (res.error) throw new Error("Failed to load Programs");
      return res.data ?? [];
    },
  });

  const availablePrograms = useMemo(() => {
    const all = programsQuery.data ?? [];
    if (activeStaffRole?.programScope === "selected") {
      return all.filter((program) =>
        activeStaffRole.programIds.includes(program.id),
      );
    }
    return all;
  }, [activeStaffRole, programsQuery.data]);

  const programId = availablePrograms.some(
    (program) => program.id === selectedProgramId,
  )
    ? selectedProgramId
    : (availablePrograms[0]?.id ?? "");

  const authoringQuery = useQuery({
    queryKey: ["content", "authoring", programId],
    enabled: Boolean(programId && canCreateMockBoards),
    queryFn: async () => {
      const res = await api.GET("/content/programs/{programId}/authoring", {
        params: { path: { programId } },
      });
      if (res.error) throw new Error("Unable to load Program questions.");
      return res.data ?? null;
    },
  });

  const examsQuery = useQuery({
    queryKey: ["admin", "leaderboard-management", programId],
    enabled: Boolean(programId),
    queryFn: async () => {
      const res = await api.GET(
        "/admin/programs/{programId}/leaderboard-management",
        { params: { path: { programId } } },
      );
      if (res.error) throw new Error("Failed to load Program exams.");
      return res.data ?? null;
    },
  });

  const subjects = useMemo(
    () => authoringQuery.data?.subjects ?? [],
    [authoringQuery.data],
  );
  const allQuestions = useMemo(
    () => authoringQuery.data?.questions ?? [],
    [authoringQuery.data],
  );

  const filteredQuestions = useMemo(() => {
    const query = questionSearch.trim().toLowerCase();
    return allQuestions.filter((question) => {
      if (subjectFilter !== "all" && question.subjectCode !== subjectFilter) {
        return false;
      }
      if (
        query &&
        !`${question.subjectCode} ${question.prompt}`
          .toLowerCase()
          .includes(query)
      ) {
        return false;
      }
      return true;
    });
  }, [allQuestions, questionSearch, subjectFilter]);

  const createExam = useMutation({
    mutationFn: async () => {
      if (!programId) throw new Error("Select a Program first.");
      const parsedDuration = Number(durationMinutes);
      const safeDuration = Number.isFinite(parsedDuration)
        ? Math.min(600, Math.max(5, Math.round(parsedDuration)))
        : 180;
      const res = await api.POST("/admin/programs/{programId}/exams", {
        params: { path: { programId } },
        body: {
          title: title.trim(),
          description: description.trim(),
          durationMinutes: safeDuration,
          xpAward:
            examType === "mock_board" || examType === "evaluation"
              ? Number(xpAward)
              : 50,
          examType,
          isFreePreview,
          isPublished,
          questionIds:
            selectedQuestionIds.length > 0 ? selectedQuestionIds : undefined,
        },
      });
      if (res.error || !res.data) {
        throw new Error("Failed to create mock board exam.");
      }
      return res.data;
    },
    onSuccess: (created) => {
      setError(null);
      setNotice(`Created "${created.title}" (${created.examType}).`);
      setTitle("");
      setDescription("");
      setSelectedQuestionIds([]);
      void queryClient.invalidateQueries({
        queryKey: ["admin", "leaderboard-management", programId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["exams", programId],
      });
    },
    onError: (cause) => {
      setNotice(null);
      setError(
        cause instanceof Error ? cause.message : "Failed to create exam.",
      );
    },
  });

  function toggleQuestion(questionId: string) {
    setSelectedQuestionIds((current) =>
      current.includes(questionId)
        ? current.filter((id) => id !== questionId)
        : [...current, questionId],
    );
  }

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-[var(--border-subtle)] bg-surface p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="font-display text-xl font-bold text-ink">
              Mock Board Exams
            </h1>
            <p className="mt-1 text-sm text-ink-secondary">
              Create and publish timed Mock Board, Evaluation, or Diagnostic
              exams from a Program&apos;s Question Bank.
            </p>
          </div>
          {availablePrograms.length > 0 && (
            <label className="grid gap-1 text-xs font-semibold text-ink-secondary">
              Program
              <select
                value={programId}
                onChange={(event) => {
                  setSelectedProgramId(event.target.value);
                  setSelectedQuestionIds([]);
                  setSubjectFilter("all");
                  setNotice(null);
                  setError(null);
                }}
                className="rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm text-ink"
              >
                {availablePrograms.map((program) => (
                  <option key={program.id} value={program.id}>
                    {program.code} · {program.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        {!canCreateMockBoards ? (
          <p className="mt-4 text-sm text-ink-secondary">
            You do not have permission to create mock board exams.
          </p>
        ) : !programId ? (
          <p className="mt-4 text-sm text-ink-secondary">
            {programsQuery.isLoading
              ? "Loading Programs..."
              : "No active Programs available."}
          </p>
        ) : (
          <form
            className="mt-6 space-y-5"
            onSubmit={(event) => {
              event.preventDefault();
              createExam.mutate();
            }}
          >
            {notice && (
              <p
                role="status"
                className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800"
              >
                {notice}
              </p>
            )}
            {error && (
              <p
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700"
              >
                {error}
              </p>
            )}

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <label className="grid gap-1.5 text-xs font-semibold text-ink-secondary sm:col-span-2 lg:col-span-1">
                Exam title
                <input
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="CE Mock Board Exam 1"
                  required
                  minLength={3}
                  className="rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm text-ink"
                />
              </label>

              <label className="grid gap-1.5 text-xs font-semibold text-ink-secondary">
                Classification
                <select
                  value={examType}
                  onChange={(event) =>
                    setExamType(event.target.value as ExamType)
                  }
                  className="rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm text-ink"
                >
                  {EXAM_TYPE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="grid gap-1.5 text-xs font-semibold text-ink-secondary">
                Duration (minutes)
                <input
                  type="number"
                  min={5}
                  max={600}
                  required
                  value={durationMinutes}
                  onChange={(event) => setDurationMinutes(event.target.value)}
                  className="rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm text-ink"
                />
              </label>
              {(examType === "mock_board" || examType === "evaluation") && (
                <label className="grid gap-1.5 text-xs font-semibold text-ink-secondary">
                  XP award
                  <input
                    type="number"
                    min={0}
                    max={2147483647}
                    step={1}
                    required
                    value={xpAward}
                    onChange={(event) => setXpAward(event.target.value)}
                    className="rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm text-ink"
                  />
                </label>
              )}
            </div>

            <label className="grid gap-1.5 text-xs font-semibold text-ink-secondary">
              Description &amp; instructions
              <textarea
                rows={3}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Comprehensive timed mock board simulation covering MSTE, HPGE, and PSAD."
                className="rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm text-ink"
              />
            </label>

            <div className="flex flex-wrap items-center gap-6">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-ink-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={isPublished}
                  onChange={(event) => setIsPublished(event.target.checked)}
                />
                <span>Publish immediately</span>
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-ink-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={isFreePreview}
                  onChange={(event) => setIsFreePreview(event.target.checked)}
                />
                <span>Free preview (unlocked without subscription)</span>
              </label>
            </div>

            <div className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-canvas p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-ink">
                    Select Questions ({selectedQuestionIds.length} selected)
                  </h2>
                  <p className="text-xs text-ink-muted">
                    Leave empty to auto-include eligible Program questions, or
                    pick specific items below.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={filteredQuestions.length === 0}
                    onClick={() =>
                      setSelectedQuestionIds((current) => {
                        const next = new Set(current);
                        for (const question of filteredQuestions) {
                          next.add(question.id);
                        }
                        return [...next];
                      })
                    }
                    className="rounded-lg border border-[var(--border-subtle)] bg-surface px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-accent disabled:opacity-40 cursor-pointer"
                  >
                    Select filtered
                  </button>
                  <button
                    type="button"
                    disabled={selectedQuestionIds.length === 0}
                    onClick={() => setSelectedQuestionIds([])}
                    className="rounded-lg border border-[var(--border-subtle)] bg-surface px-2.5 py-1.5 text-xs font-semibold text-ink-secondary hover:border-accent disabled:opacity-40 cursor-pointer"
                  >
                    Clear selection
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <input
                  type="search"
                  value={questionSearch}
                  onChange={(event) => setQuestionSearch(event.target.value)}
                  placeholder="Search questions..."
                  className="min-w-48 flex-1 rounded-xl border border-[var(--border-subtle)] bg-surface px-3 py-2 text-xs text-ink"
                />
                <select
                  value={subjectFilter}
                  onChange={(event) => setSubjectFilter(event.target.value)}
                  className="rounded-xl border border-[var(--border-subtle)] bg-surface px-3 py-2 text-xs text-ink"
                >
                  <option value="all">All topics</option>
                  {subjects.map((subject) => (
                    <option key={subject.id} value={subject.code}>
                      {subject.code} — {subject.name}
                    </option>
                  ))}
                </select>
              </div>

              {authoringQuery.isLoading ? (
                <p className="text-xs text-ink-secondary">
                  Loading Question Bank...
                </p>
              ) : filteredQuestions.length === 0 ? (
                <p className="text-xs text-ink-secondary">
                  No matching questions found for this Program.
                </p>
              ) : (
                <ul className="max-h-80 divide-y divide-[var(--border-subtle)] overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-surface">
                  {filteredQuestions.map((question) => {
                    const checked = selectedQuestionIds.includes(question.id);
                    return (
                      <li key={question.id}>
                        <label className="flex cursor-pointer items-start gap-3 p-3 hover:bg-surface-soft/50">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleQuestion(question.id)}
                            className="mt-1"
                          />
                          <div className="min-w-0 flex-1 text-xs">
                            <span className="font-bold text-accent">
                              {question.subjectCode} · {question.type.toUpperCase()}
                            </span>
                            <div className="mt-0.5 text-ink">
                              <MathText text={question.prompt} />
                            </div>
                          </div>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <button
              type="submit"
              disabled={createExam.isPending || title.trim().length < 3}
              className="rounded-xl bg-accent px-5 py-2.5 text-sm font-bold text-white hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              {createExam.isPending
                ? "Creating exam..."
                : "Create Mock Board Exam"}
            </button>
          </form>
        )}
      </section>

      {programId && (
        <section className="rounded-3xl border border-[var(--border-subtle)] bg-surface p-6 shadow-sm">
          <h2 className="font-display text-lg font-bold text-ink">
            Existing Exams in Program
          </h2>
          {examsQuery.isLoading ? (
            <p className="mt-3 text-sm text-ink-secondary">Loading exams...</p>
          ) : (examsQuery.data?.exams.length ?? 0) === 0 ? (
            <p className="mt-3 text-sm text-ink-secondary">
              No exams have been created for this Program yet.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-[var(--border-subtle)] rounded-2xl border border-[var(--border-subtle)]">
              {examsQuery.data?.exams.map((exam) => (
                <li
                  key={exam.id}
                  className="flex flex-wrap items-center justify-between gap-3 p-4"
                >
                  <div>
                    <p className="text-sm font-semibold text-ink">
                      <MathText text={exam.title} />
                    </p>
                    <p className="mt-0.5 text-xs text-ink-secondary">
                      {exam.examType} ·{" "}
                      {exam.isPublished ? "Published" : "Draft"}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

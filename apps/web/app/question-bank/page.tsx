"use client";

import { useMutation } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { DetailedSolutionCard } from "@/components/content/DetailedSolutionCard";
import { MathText } from "@/components/content/MathText";
import { WorkspaceShell } from "@/components/shell/WorkspaceShell";
import { usePrimaryProgram } from "@/hooks/usePrimaryProgram";
import { api } from "@/lib/api";
import type { components } from "@/lib/api.types";

type QuestionSolution = components["schemas"]["QuestionSolutionDto"];
type SubjectTree = components["schemas"]["SubjectTreeDto"];

function DetailedSolutionSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading detailed solution"
      aria-busy="true"
      className="mt-3 animate-pulse rounded-2xl border border-[var(--border-subtle)] bg-surface p-4"
    >
      <span className="sr-only">Loading detailed solution</span>
      <div aria-hidden="true" className="space-y-4">
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-3">
          <div className="h-3 w-40 rounded bg-surface-soft" />
          <div className="h-7 w-36 rounded-lg bg-surface-soft" />
        </div>
        <div className="space-y-3">
          <div className="h-3 w-full rounded bg-surface-soft" />
          <div className="h-3 w-5/6 rounded bg-surface-soft" />
          <div className="h-20 w-full rounded-xl bg-surface-soft" />
        </div>
      </div>
    </div>
  );
}

export default function QuestionBankPage() {
  const { overview, isLoading, isError } = usePrimaryProgram();
  const [subjectFilter, setSubjectFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [solutionsById, setSolutionsById] = useState<
    Record<string, QuestionSolution>
  >({});
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const loadSolution = useMutation({
    mutationFn: async (questionId: string) => {
      const res = await api.GET("/learning/questions/{questionId}/solution", {
        params: { path: { questionId } },
      });
      if (res.error || !res.data) throw new Error("Unable to load solution");
      return res.data;
    },
    onSuccess: (data) => {
      setSolutionsById((prev) => ({ ...prev, [data.questionId]: data }));
      setExpandedIds((prev) => ({ ...prev, [data.questionId]: true }));
    },
  });

  const questions = overview?.practiceQuestions ?? [];
  const rootTopicCodeById = new Map<string, string>();
  for (const rootTopic of overview?.topics ?? []) {
    const topicsToVisit: SubjectTree[] = [rootTopic];
    while (topicsToVisit.length > 0) {
      const topic = topicsToVisit.pop();
      if (!topic) continue;
      rootTopicCodeById.set(topic.id, rootTopic.code);
      topicsToVisit.push(...topic.children);
    }
  }
  const rootTopicCodesWithQuestions = new Set(
    questions
      .map((question) => rootTopicCodeById.get(question.subjectId))
      .filter((code): code is string => code !== undefined),
  );
  const subjects = [
    "ALL",
    ...(overview?.topics ?? [])
      .filter((topic) => rootTopicCodesWithQuestions.has(topic.code))
      .map((topic) => topic.code),
  ];
  const filtered = questions.filter((q) => {
    if (
      subjectFilter !== "ALL" &&
      rootTopicCodeById.get(q.subjectId) !== subjectFilter
    )
      return false;
    if (search.trim() && !q.prompt.toLowerCase().includes(search.toLowerCase()))
      return false;
    return true;
  });

  return (
    <WorkspaceShell title="Question Bank">
      <div className="rounded-3xl bg-surface border border-[var(--border-subtle)] p-6 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-ink">Question Bank</h2>
            <p className="text-xs text-ink-secondary">
              Browse unlocked board questions by subject and type.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              placeholder="Search questions..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-1.5 text-xs text-ink"
            />
            {subjects.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSubjectFilter(s)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                  subjectFilter === s
                    ? "bg-accent text-white"
                    : "bg-canvas text-ink-secondary"
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        {isLoading && (
          <p className="text-sm text-ink-secondary">Loading question bank...</p>
        )}
        {isError && (
          <p className="text-sm text-red-700">
            Please{" "}
            <Link href="/login" className="underline font-semibold">
              sign in
            </Link>{" "}
            to browse the question bank.
          </p>
        )}

        {overview && (
          <div className="space-y-3">
            {filtered.length === 0 ? (
              <p className="text-xs text-ink-secondary">
                No matching questions found.
              </p>
            ) : (
              filtered.map((q, idx) => {
                const isSolutionLoading =
                  loadSolution.isPending && loadSolution.variables === q.id;
                const rootTopicCode = rootTopicCodeById.get(q.subjectId);

                return (
                  <div
                    key={q.id}
                    className="rounded-2xl border border-[var(--border-subtle)] bg-canvas p-4 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-accent">
                          #{idx + 1} · {rootTopicCode ?? "—"} ·{" "}
                          {q.type.toUpperCase()}
                        </span>
                        {(q.tags ?? []).map((tag) => (
                          <span
                            key={tag}
                            className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                      <Link
                        href="/practice"
                        className="font-semibold text-accent hover:underline"
                      >
                        Solve in Practice →
                      </Link>
                    </div>
                    <p className="text-sm font-medium text-ink">
                      <MathText text={q.prompt} />
                    </p>
                    {q.diagramSvg && (
                      <div
                        className="question-diagram rounded-xl border border-[var(--border-subtle)] bg-surface p-3 [&>svg]:mx-auto [&>svg]:max-w-full"
                        dangerouslySetInnerHTML={{ __html: q.diagramSvg }}
                      />
                    )}
                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <button
                        type="button"
                        disabled={loadSolution.isPending && !solutionsById[q.id]}
                        aria-busy={isSolutionLoading}
                        onClick={() => {
                          if (solutionsById[q.id]) {
                            setExpandedIds((prev) => ({
                              ...prev,
                              [q.id]: !prev[q.id],
                            }));
                          } else {
                            loadSolution.mutate(q.id);
                          }
                        }}
                        className="rounded-lg border border-[var(--border-subtle)] bg-surface px-3 py-1 text-xs font-semibold text-ink hover:border-accent disabled:cursor-wait disabled:opacity-60 cursor-pointer"
                      >
                        {isSolutionLoading
                          ? "Loading..."
                          : expandedIds[q.id]
                            ? "Hide Detailed Solution"
                            : "View Detailed Solution"}
                      </button>
                    </div>
                    {isSolutionLoading && <DetailedSolutionSkeleton />}
                    {loadSolution.isError &&
                      loadSolution.variables === q.id && (
                        <p role="alert" className="text-sm text-red-700">
                          Unable to load the detailed solution. Please try
                          again.
                        </p>
                      )}
                    {expandedIds[q.id] && solutionsById[q.id] && (
                      <DetailedSolutionCard
                        correctAnswer={solutionsById[q.id].correctAnswer}
                        explanation={solutionsById[q.id].explanation}
                        detailedSolution={solutionsById[q.id].detailedSolution}
                      />
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </WorkspaceShell>
  );
}

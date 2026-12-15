"use client";

import Link from "next/link";
import { useState } from "react";
import { MathText } from "@/components/content/MathText";
import { WorkspaceShell } from "@/components/shell/WorkspaceShell";
import { usePrimaryProgram } from "@/hooks/usePrimaryProgram";

export default function QuestionBankPage() {
  const { overview, isLoading, isError } = usePrimaryProgram();
  const [subjectFilter, setSubjectFilter] = useState("ALL");
  const [search, setSearch] = useState("");

  const questions = overview?.practiceQuestions ?? [];
  const subjects = [
    "ALL",
    ...Array.from(new Set(questions.map((q) => q.subjectCode))),
  ];
  const filtered = questions.filter((q) => {
    if (subjectFilter !== "ALL" && q.subjectCode !== subjectFilter) return false;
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
              filtered.map((q, idx) => (
                <div
                  key={q.id}
                  className="rounded-2xl border border-[var(--border-subtle)] bg-canvas p-4 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-accent">
                        #{idx + 1} · {q.subjectCode} · {q.type.toUpperCase()}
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
                      className="rounded-xl border border-[var(--border-subtle)] bg-surface p-3 [&>svg]:mx-auto [&>svg]:max-w-full"
                      dangerouslySetInnerHTML={{ __html: q.diagramSvg }}
                    />
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </WorkspaceShell>
  );
}

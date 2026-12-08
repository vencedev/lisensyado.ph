"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

export function OnboardingSelector({
  selectedProgramIds,
  onToggleProgram,
  targetExamDate,
  onChangeExamDate,
}: {
  selectedProgramIds: string[];
  onToggleProgram: (programId: string) => void;
  targetExamDate: string;
  onChangeExamDate: (date: string) => void;
}) {
  const { data: programs = [], isLoading } = useQuery({
    queryKey: ["programs"],
    queryFn: async () => {
      const res = await api.GET("/programs");
      return res.data ?? [];
    },
  });

  return (
    <div className="space-y-4">
      <div>
        <span className="block text-xs font-bold uppercase tracking-wide text-ink-secondary">
          Select Program(s)
        </span>
        {isLoading ? (
          <p className="mt-1.5 text-xs text-ink-muted">Loading programs...</p>
        ) : (
          <div className="mt-1.5 grid gap-2">
            {programs.map((program) => {
              const checked = selectedProgramIds.includes(program.id);
              return (
                <button
                  key={program.id}
                  type="button"
                  onClick={() => onToggleProgram(program.id)}
                  aria-pressed={checked}
                  className={`rounded-xl border p-3 text-left transition cursor-pointer ${
                    checked
                      ? "border-accent bg-surface-soft text-ink"
                      : "border-[var(--border-subtle)] bg-canvas text-ink-secondary"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-ink">
                      {program.code} — {program.name}
                    </span>
                    <span className="text-[11px] font-semibold text-accent">
                      {checked ? "Selected ✓" : "Select"}
                    </span>
                  </div>
                  {program.subjects.length > 0 && (
                    <div className="mt-1 text-[11px] text-ink-muted">
                      {program.subjects.map((s) => s.code).join(" · ")}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div>
        <label
          htmlFor="targetExamDate"
          className="block text-xs font-bold uppercase tracking-wide text-ink-secondary"
        >
          Target Exam Schedule
        </label>
        <input
          id="targetExamDate"
          type="date"
          required
          value={targetExamDate}
          onChange={(e) => onChangeExamDate(e.target.value)}
          className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-canvas px-3.5 py-2.5 text-sm text-ink outline-none focus:border-accent"
        />
      </div>
    </div>
  );
}

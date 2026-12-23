"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";

export function OnboardingSelector({
  selectedProgramId,
  onSelectProgram,
  targetExamDate,
  onChangeExamDate,
}: {
  selectedProgramId: string | null;
  onSelectProgram: (programId: string) => void;
  targetExamDate: string;
  onChangeExamDate: (date: string) => void;
}) {
  const [isProgramPickerOpen, setIsProgramPickerOpen] = useState(false);
  const programPickerButtonRef = useRef<HTMLButtonElement>(null);
  const programPickerRef = useRef<HTMLDivElement>(null);
  const { data: programs = [], isError, isLoading } = useQuery({
    queryKey: ["programs"],
    queryFn: async () => {
      const res = await api.GET("/programs");
      if (res.error) throw new Error("Unable to load programs");
      return res.data ?? [];
    },
  });

  useEffect(() => {
    if (!isProgramPickerOpen) return;
    function closeOnOutsidePointer(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        !programPickerRef.current?.contains(event.target)
      ) {
        setIsProgramPickerOpen(false);
      }
    }
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    return () =>
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
  }, [isProgramPickerOpen]);

  function closeProgramPicker() {
    setIsProgramPickerOpen(false);
    programPickerButtonRef.current?.focus();
  }

  return (
    <div className="space-y-4">
      <div>
        <span className="block text-xs font-bold uppercase tracking-wide text-ink-secondary">
          Program
        </span>
        <div
          ref={programPickerRef}
          className="relative mt-1.5"
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              closeProgramPicker();
            }
          }}
        >
          <button
            ref={programPickerButtonRef}
            type="button"
            aria-label="Select Program"
            aria-haspopup="dialog"
            aria-expanded={isProgramPickerOpen}
            aria-controls="program-picker-options"
            onClick={() => setIsProgramPickerOpen((open) => !open)}
            className="flex w-full cursor-pointer items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-canvas px-3.5 py-3 text-left text-sm text-ink outline-none focus-visible:border-accent"
          >
            <span>
              {selectedProgramId
                ? programs.find((program) => program.id === selectedProgramId)
                    ?.name ?? "Program selected"
                : "Select Program"}
            </span>
            <span
              aria-hidden="true"
              className={`text-ink-muted transition ${isProgramPickerOpen ? "rotate-180" : ""}`}
            >
              ▾
            </span>
          </button>
          {isProgramPickerOpen && (
            <div
              id="program-picker-options"
              role="dialog"
              aria-label="Select Program"
              className="absolute left-0 right-0 z-30 mt-2 max-h-72 overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-surface p-2 shadow-xl"
            >
              {isLoading ? (
                <p className="px-3 py-2 text-xs text-ink-muted">
                  Loading programs...
                </p>
              ) : isError ? (
                <p role="alert" className="px-3 py-2 text-xs text-red-700">
                  Unable to load programs. Please try again.
                </p>
              ) : programs.length === 0 ? (
                <p className="px-3 py-2 text-xs text-ink-muted">
                  No programs are available.
                </p>
              ) : (
                <div className="grid gap-1">
                  {programs.map((program) => {
                    const checked = selectedProgramId === program.id;
                    const rootSubjects = program.subjects.filter(
                      (subject) => subject.parentId === null,
                    );
                    return (
                      <label
                        key={program.id}
                        className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition ${
                          checked
                            ? "border-accent bg-surface-soft text-ink"
                            : "border-transparent text-ink-secondary hover:border-[var(--border-subtle)] hover:bg-canvas"
                        }`}
                      >
                        <input
                          type="radio"
                          name="registration-program"
                          checked={checked}
                          onChange={() => {
                            onSelectProgram(program.id);
                            closeProgramPicker();
                          }}
                          className="mt-0.5 h-4 w-4 accent-[#3E5F44]"
                        />
                        <span className="min-w-0">
                          <span className="block text-xs font-bold text-ink">
                            {program.code} — {program.name}
                          </span>
                          {rootSubjects.length > 0 && (
                            <span className="mt-1 block text-[11px] text-ink-muted">
                              {rootSubjects.map((subject) => subject.code).join(" · ")}
                            </span>
                          )}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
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

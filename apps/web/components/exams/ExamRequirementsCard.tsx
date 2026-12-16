"use client";

import { useState } from "react";
import { MathText } from "@/components/content/MathText";

type ExamSession = {
  time_start?: string;
  time_end?: string;
  subject?: string;
  activity?: string;
  is_exam_subject?: boolean;
  relative_weight_percent?: number | null;
  topics?: string[];
};

type ExamScheduleDay = {
  day?: string;
  date?: string;
  sessions?: ExamSession[];
};

type ExamProgramDoc = {
  document_metadata?: {
    issuing_body?: string;
    regulatory_board?: string;
    location?: string;
    title?: string;
    exam_dates?: string[];
  };
  schedule?: ExamScheduleDay[];
  total_relative_weight_percent?: number;
  general_instructions?: {
    reporting_and_verification?: string[];
    dress_code?: {
      male?: string[];
      female?: string[];
    };
    required_and_allowed_items?: string[];
    exam_room_rules?: string[];
    strictly_prohibited_items?: string[];
  };
  allowed_calculators?: {
    reference?: string;
    effective_starting?: string;
    notable_ban?: string;
    brands?: Record<string, string[]>;
  };
};

export function ExamRequirementsCard({
  examGuidelines,
  examCoverage,
  examProgram,
}: {
  examGuidelines?: string | null;
  examCoverage?: string | null;
  examProgram?: Record<string, unknown> | null;
}) {
  const [tab, setTab] = useState<"requirements" | "coverage" | "calculators">(
    "requirements",
  );
  const doc = (examProgram ?? null) as ExamProgramDoc | null;

  if (!doc && !examGuidelines && !examCoverage) {
    return null;
  }

  if (!doc) {
    return (
      <section
        aria-label="Exam Requirements and Coverage"
        className="grid gap-4 rounded-2xl border border-[var(--border-subtle)] bg-canvas p-5 md:grid-cols-2"
      >
        {examGuidelines && (
          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-accent">
              Exam Requirements
            </h3>
            <p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-ink-secondary">
              <MathText text={examGuidelines} />
            </p>
          </div>
        )}
        {examCoverage && (
          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-accent">
              Exam Coverage
            </h3>
            <p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-ink-secondary">
              <MathText text={examCoverage} />
            </p>
          </div>
        )}
      </section>
    );
  }

  const meta = doc.document_metadata;
  const instructions = doc.general_instructions;
  const calcs = doc.allowed_calculators;
  const schedule = doc.schedule ?? [];

  return (
    <section
      aria-label="Exam Requirements and Coverage"
      className="rounded-2xl border border-[var(--border-subtle)] bg-canvas p-5 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-accent">
            Exam Requirements &amp; Coverage
          </span>
          <h3 className="mt-0.5 text-base font-bold text-ink">
            {meta?.title ?? "Board Examination Program"}
          </h3>
          {(meta?.regulatory_board || meta?.exam_dates?.length) && (
            <p className="mt-0.5 text-xs text-ink-secondary">
              {[
                meta.regulatory_board,
                meta.exam_dates?.length
                  ? `Dates: ${meta.exam_dates.join(", ")}`
                  : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ["requirements", "Exam Requirements"],
              ["coverage", "Coverage & Schedule"],
              ["calculators", "Allowed Calculators"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold cursor-pointer ${
                tab === key
                  ? "bg-accent text-white"
                  : "border border-[var(--border-subtle)] bg-surface text-ink-secondary hover:text-ink"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {tab === "requirements" && (
        <div className="grid gap-3 md:grid-cols-2 text-xs">
          {instructions?.reporting_and_verification?.length ? (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-surface p-3.5 space-y-1.5">
              <h4 className="font-bold text-ink">Reporting &amp; Verification</h4>
              <ul className="list-disc pl-4 space-y-1 text-ink-secondary">
                {instructions.reporting_and_verification.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {instructions?.dress_code ? (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-surface p-3.5 space-y-2">
              <h4 className="font-bold text-ink">Dress Code</h4>
              {instructions.dress_code.male?.length ? (
                <div>
                  <p className="font-semibold text-accent">Male</p>
                  <ul className="list-disc pl-4 space-y-0.5 text-ink-secondary">
                    {instructions.dress_code.male.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {instructions.dress_code.female?.length ? (
                <div>
                  <p className="font-semibold text-accent">Female</p>
                  <ul className="list-disc pl-4 space-y-0.5 text-ink-secondary">
                    {instructions.dress_code.female.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          ) : null}

          {instructions?.required_and_allowed_items?.length ? (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-surface p-3.5 space-y-1.5">
              <h4 className="font-bold text-ink">Required &amp; Allowed Items</h4>
              <ul className="list-disc pl-4 space-y-1 text-ink-secondary">
                {instructions.required_and_allowed_items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {instructions?.exam_room_rules?.length ? (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-surface p-3.5 space-y-1.5">
              <h4 className="font-bold text-ink">Exam Room Rules</h4>
              <ul className="list-disc pl-4 space-y-1 text-ink-secondary">
                {instructions.exam_room_rules.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {instructions?.strictly_prohibited_items?.length ? (
            <div className="md:col-span-2 rounded-xl border border-rose-200 bg-rose-50/70 p-3.5 space-y-1.5">
              <h4 className="font-bold text-rose-900">
                Strictly Prohibited Items
              </h4>
              <ul className="list-disc pl-4 space-y-1 text-rose-800">
                {instructions.strictly_prohibited_items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      )}

      {tab === "coverage" && (
        <div className="space-y-3">
          {schedule.map((dayItem, idx) => (
            <div
              key={`${dayItem.date ?? idx}`}
              className="rounded-xl border border-[var(--border-subtle)] bg-surface p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-accent">
                  {[dayItem.day, dayItem.date].filter(Boolean).join(" · ")}
                </h4>
              </div>
              <div className="space-y-2.5">
                {(dayItem.sessions ?? []).map((session, sIdx) => (
                  <div
                    key={`${session.time_start ?? sIdx}-${session.subject ?? session.activity ?? sIdx}`}
                    className="rounded-xl border border-[var(--border-subtle)] bg-canvas p-3 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-ink">
                        {session.time_start && session.time_end
                          ? `${session.time_start}–${session.time_end} · `
                          : ""}
                        {session.subject || session.activity}
                      </span>
                      {typeof session.relative_weight_percent === "number" && (
                        <span className="rounded-full bg-surface-soft px-2.5 py-0.5 text-[11px] font-bold text-accent">
                          {session.relative_weight_percent}% weight
                        </span>
                      )}
                    </div>
                    {session.topics && session.topics.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {session.topics.map((topic) => (
                          <span
                            key={topic}
                            className="rounded-full border border-[var(--border-subtle)] bg-surface px-2.5 py-0.5 text-[11px] text-ink-secondary"
                          >
                            {topic}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "calculators" && calcs && (
        <div className="space-y-3 text-xs">
          {(calcs.reference || calcs.effective_starting) && (
            <p className="text-ink-secondary">
              {[calcs.reference, calcs.effective_starting]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
          {calcs.notable_ban && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 font-semibold text-amber-900">
              Notable Ban: {calcs.notable_ban}
            </div>
          )}
          {calcs.brands && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {Object.entries(calcs.brands).map(([brand, models]) => (
                <div
                  key={brand}
                  className="rounded-xl border border-[var(--border-subtle)] bg-surface p-3 space-y-2"
                >
                  <h4 className="font-bold text-ink">{brand}</h4>
                  <div className="flex flex-wrap gap-1">
                    {models.map((model) => (
                      <span
                        key={model}
                        className="rounded-md border border-[var(--border-subtle)] bg-canvas px-2 py-0.5 text-[11px] text-ink-secondary"
                      >
                        {model}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

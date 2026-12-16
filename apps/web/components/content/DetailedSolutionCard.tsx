"use client";

import { MathText } from "@/components/content/MathText";
import type { components } from "@/lib/api.types";

type DetailedSolution = components["schemas"]["DetailedSolutionDto"];

export function DetailedSolutionCard({
  correctAnswer,
  explanation,
  detailedSolution,
  diagramSvg,
}: {
  correctAnswer: string;
  explanation?: string | null;
  detailedSolution?: DetailedSolution | null;
  diagramSvg?: string | null;
}) {
  return (
    <div className="mt-3 space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-surface p-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2">
        <span className="font-bold uppercase tracking-wider text-accent">
          Verified Detailed Solution
        </span>
        <span className="rounded-lg bg-surface-soft px-2.5 py-1 font-bold text-ink">
          Correct Answer: <MathText text={correctAnswer} />
        </span>
      </div>

      {diagramSvg && (
        <div
          className="rounded-xl border border-[var(--border-subtle)] bg-canvas p-3 [&>svg]:mx-auto [&>svg]:max-w-full"
          dangerouslySetInnerHTML={{ __html: diagramSvg }}
        />
      )}

      {detailedSolution ? (
        <div className="space-y-3">
          {detailedSolution.engineeringConcept && (
            <div>
              <p className="font-bold text-ink">Engineering Concept</p>
              <p className="mt-0.5 text-ink-secondary leading-relaxed">
                <MathText text={detailedSolution.engineeringConcept} />
              </p>
            </div>
          )}

          {(detailedSolution.givenValues.length > 0 ||
            detailedSolution.requiredVariables.length > 0) && (
            <div className="grid gap-3 sm:grid-cols-2">
              {detailedSolution.givenValues.length > 0 && (
                <div className="rounded-xl border border-[var(--border-subtle)] bg-canvas p-3">
                  <p className="font-bold text-ink">Given Values</p>
                  <ul className="mt-1 list-disc space-y-1 pl-4 text-ink-secondary">
                    {detailedSolution.givenValues.map((val, idx) => (
                      <li key={idx}>
                        <MathText text={val} />
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {detailedSolution.requiredVariables.length > 0 && (
                <div className="rounded-xl border border-[var(--border-subtle)] bg-canvas p-3">
                  <p className="font-bold text-ink">Required Variables</p>
                  <ul className="mt-1 list-disc space-y-1 pl-4 text-ink-secondary">
                    {detailedSolution.requiredVariables.map((val, idx) => (
                      <li key={idx}>
                        <MathText text={val} />
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {detailedSolution.formulaSelection && (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-canvas p-3">
              <p className="font-bold text-ink">Formula Selection</p>
              <p className="mt-1 text-ink-secondary">
                <MathText text={detailedSolution.formulaSelection} />
              </p>
            </div>
          )}

          {detailedSolution.steps.length > 0 && (
            <div>
              <p className="font-bold text-ink">
                Step-by-Step Solution (Substitution &amp; Computation)
              </p>
              <ol className="mt-1 list-decimal space-y-1.5 pl-5 text-ink-secondary">
                {detailedSolution.steps.map((step, idx) => (
                  <li key={idx} className="leading-relaxed">
                    <MathText text={step} />
                  </li>
                ))}
              </ol>
            </div>
          )}

          {detailedSolution.unitsAndFinalAnswer && (
            <div className="rounded-xl border border-accent/30 bg-surface-soft/50 p-3">
              <p className="font-bold text-accent">Units &amp; Final Answer</p>
              <p className="mt-0.5 font-semibold text-ink">
                <MathText text={detailedSolution.unitsAndFinalAnswer} />
              </p>
            </div>
          )}

          {detailedSolution.incorrectChoices.length > 0 && (
            <div>
              <p className="font-bold text-ink">
                Why Other Choices Are Incorrect
              </p>
              <ul className="mt-1 space-y-1 text-ink-secondary">
                {detailedSolution.incorrectChoices.map((item, idx) => (
                  <li
                    key={idx}
                    className="rounded-lg border border-[var(--border-subtle)] bg-canvas px-3 py-1.5"
                  >
                    <strong className="text-ink">
                      <MathText text={item.choice} />:
                    </strong>{" "}
                    <MathText text={item.reason} />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ) : (
        explanation && (
          <p className="text-ink-secondary leading-relaxed">
            <MathText text={explanation} />
          </p>
        )
      )}
    </div>
  );
}

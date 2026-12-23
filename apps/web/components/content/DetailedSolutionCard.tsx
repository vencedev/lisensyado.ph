"use client";

import { MathText } from "@/components/content/MathText";
import type { components } from "@/lib/api.types";

type DetailedSolution = components["schemas"]["DetailedSolutionDto"];

const LATEX_DELIMITERS = /(\\\(|\\\[|\$\$?)/;
const LATEX_SEGMENTS =
  /(\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g;
const NUMBER_WITH_UNIT =
  /[-+]?\d[\d,]*(?:\.\d+)?\s+[A-Za-z][A-Za-z0-9/.-]*(?:\^\{?\d+\}?)?/g;
const EQUATION_START =
  /[A-Za-z][A-Za-z\d_]*\s*(?:=|<=|>=|<|>|\\approx)|\\(?:frac|int|sqrt)|\d\s*[+*/=-]\s*\d/;

function splitExplanation(explanation: string) {
  return explanation
    .split(/\n+|(?<=[.!?])\s+(?=[A-Z])/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
}

function formatAnswerText(value: string) {
  if (LATEX_DELIMITERS.test(value)) return value;
  const valueWithLatexUnit = value.replace(
    /^(.+?\d)\s+([A-Za-z][A-Za-z0-9/.-]*)(\^\{?\d+\}?)?$/,
    "$1\\,\\mathrm{$2}$3",
  );
  const isMath =
    valueWithLatexUnit !== value ||
    /^\s*(?:[-+]?\d|[A-Za-z_]+\s*(?:=|<|>|\\approx))/.test(value);

  return isMath ? `\\(${valueWithLatexUnit}\\)` : value;
}

function formatCorrectAnswer(answer: string) {
  const choicePrefix = answer.match(/^[A-D][.)]\s*/)?.[0] ?? "";
  const value = answer.slice(choicePrefix.length).trim();
  if (!value) return answer;

  return (
    <>
      {choicePrefix}
      <MathText text={formatAnswerText(value)} />
    </>
  );
}

function ensureLatex(text: string, displayMode: boolean) {
  if (LATEX_DELIMITERS.test(text)) return text;
  return displayMode ? `\\[${text}\\]` : `\\(${text}\\)`;
}

function formatEquationStep(text: string) {
  if (LATEX_DELIMITERS.test(text)) return text;
  const equationStart = text.search(EQUATION_START);
  if (equationStart === -1) return text;

  const prefix = text.slice(0, equationStart);
  const equation = text.slice(equationStart).trim();
  return `${prefix}\\[${equation}\\]`;
}

function formatPlainMath(text: string) {
  return text
    .split(LATEX_SEGMENTS)
    .map((segment) => {
      if (LATEX_DELIMITERS.test(segment)) return segment;
      return segment.replace(NUMBER_WITH_UNIT, (value) =>
        formatAnswerText(value),
      );
    })
    .join("");
}

function formatSolutionText(text: string) {
  return formatPlainMath(formatEquationStep(text));
}

function renderExplanationParagraph(paragraph: string) {
  return <MathText text={formatPlainMath(paragraph)} forceDisplayMath />;
}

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
        <span className="inline-flex max-w-full flex-wrap items-baseline gap-1 rounded-lg bg-surface-soft px-2.5 py-1 font-bold text-ink">
          Correct Answer: {formatCorrectAnswer(correctAnswer)}
        </span>
      </div>

      {diagramSvg && (
        <div
          className="question-diagram rounded-xl border border-[var(--border-subtle)] bg-canvas p-3 [&>svg]:mx-auto [&>svg]:max-w-full"
          dangerouslySetInnerHTML={{ __html: diagramSvg }}
        />
      )}

      {detailedSolution ? (
        <div className="space-y-3">
          {detailedSolution.engineeringConcept && (
            <div>
              <p className="font-bold text-ink">Engineering Concept</p>
              <p className="mt-0.5 max-w-prose text-ink-secondary leading-relaxed">
                <MathText
                  text={formatSolutionText(detailedSolution.engineeringConcept)}
                  forceDisplayMath
                />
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
                        <MathText
                          text={ensureLatex(formatAnswerText(val), false)}
                          forceDisplayMath
                        />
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
                        <MathText
                          text={ensureLatex(formatAnswerText(val), false)}
                          forceDisplayMath
                        />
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
              <p className="mt-1 max-w-prose text-ink-secondary">
                <MathText
                  text={ensureLatex(
                    formatAnswerText(detailedSolution.formulaSelection),
                    true,
                  )}
                  forceDisplayMath
                />
              </p>
            </div>
          )}

          {detailedSolution.steps.length > 0 && (
            <div>
              <p className="font-bold text-ink">
                Step-by-Step Solution (Substitution &amp; Computation)
              </p>
              <ol className="mt-1 max-w-prose list-decimal space-y-1.5 pl-5 text-ink-secondary">
                {detailedSolution.steps.map((step, idx) => (
                  <li key={idx} className="leading-relaxed">
                    <MathText
                      text={formatSolutionText(step)}
                      forceDisplayMath
                    />
                  </li>
                ))}
              </ol>
            </div>
          )}

          {detailedSolution.unitsAndFinalAnswer && (
            <div className="rounded-xl border border-accent/30 bg-surface-soft/50 p-3">
              <p className="font-bold text-accent">Units &amp; Final Answer</p>
              <p className="mt-0.5 max-w-prose font-semibold text-ink">
                <MathText
                  text={formatAnswerText(
                    detailedSolution.unitsAndFinalAnswer,
                  )}
                  forceDisplayMath
                />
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
                      {formatCorrectAnswer(item.choice)}:
                    </strong>{" "}
                    <MathText
                      text={formatSolutionText(item.reason)}
                      forceDisplayMath
                    />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ) : (
        explanation && (
          <div className="max-w-prose space-y-2 text-ink-secondary leading-relaxed">
            <p className="font-bold text-ink">Solution Explanation</p>
            {splitExplanation(explanation).map((paragraph, idx) => (
              <p key={idx} className="whitespace-pre-line">
                {renderExplanationParagraph(paragraph)}
              </p>
            ))}
          </div>
        )
      )}
    </div>
  );
}

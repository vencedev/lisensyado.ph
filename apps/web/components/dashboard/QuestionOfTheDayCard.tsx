"use client";

import gsap from "gsap";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { MathText } from "@/components/content/MathText";
import type { ThemeTokens } from "@/lib/theme";

const LETTERS = ["A", "B", "C", "D"];

function stripChoicePrefix(choice: string, idx: number): string {
  const letter = LETTERS[idx];
  if (!letter) return choice;
  return choice.replace(new RegExp(`^${letter}[.)]\\s+`, "i"), "");
}

export function QuestionOfTheDayCard({
  theme,
  question,
  isPending,
  result,
  onVerify,
  onCardEnter,
  onCardLeave,
}: {
  theme: ThemeTokens;
  question: {
    id: string;
    subjectCode: string;
    type: string;
    prompt: string;
    choices: string[];
  };
  isPending: boolean;
  result: {
    correct: boolean;
    correctAnswer: string;
    explanation: string;
    firstTry: boolean;
    xpAwarded: number;
  } | null;
  onVerify: (answer: string) => void;
  onCardEnter: (e: MouseEvent<HTMLElement>) => void;
  onCardLeave: (e: MouseEvent<HTMLElement>) => void;
}) {
  const noteRef = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState("");

  useEffect(() => {
    if (!result || !noteRef.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    gsap.fromTo(
      noteRef.current,
      { opacity: 0, y: 10, scale: 0.98 },
      {
        opacity: 1,
        y: 0,
        scale: 1,
        duration: 0.38,
        ease: "back.out(1.2)",
        clearProps: "transform",
      },
    );
  }, [result]);

  return (
    <section className="dash-reveal mt-5 w-full">
      <article
        onMouseEnter={onCardEnter}
        onMouseLeave={onCardLeave}
        className="rounded-[26px] p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] gap-5 lg:gap-6 items-center"
        style={{
          backgroundColor: theme.sidebar,
          border: `1px solid ${theme.border}`,
          boxShadow: theme.shadow,
        }}
      >
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <span
              className="text-[11px] font-extrabold uppercase tracking-wider"
              style={{ color: theme.textMuted }}
            >
              Question of the Day
            </span>
            <span
              className="px-2.5 py-1 rounded-full text-[11px] font-bold"
              style={{
                backgroundColor: theme.surfaceSoft,
                border: `1px solid ${theme.border}`,
                color: theme.accentSoft,
              }}
            >
              {question.subjectCode} • {question.type.toUpperCase()}
            </span>
          </div>

          <h3 className="text-base font-bold leading-snug mt-3">
            <MathText text={question.prompt} />
          </h3>

          {result && (
            <div
              ref={noteRef}
              className="mt-3 p-3.5 rounded-[14px] text-xs leading-relaxed"
              style={{
                backgroundColor: theme.surfaceSoft,
                border: `1px solid ${theme.border}`,
                color: theme.textSecondary,
              }}
            >
              <strong className="block mb-0.5" style={{ color: theme.textPrimary }}>
                {result.correct
                  ? "Board Solution Note (Correct!):"
                  : (
                    <>
                      Board Solution Note (Answer:{" "}
                      <MathText text={result.correctAnswer} />
                      ):
                    </>
                  )}
              </strong>
              <span>
                <MathText text={result.explanation} />
              </span>
              {result.xpAwarded > 0 && (
                <strong className="mt-2 block text-amber-700">
                  +{result.xpAwarded} XP earned for a correct first try.
                </strong>
              )}
              {result.correct && result.firstTry && result.xpAwarded === 0 && (
                <strong className="mt-2 block">
                  Correct on your first try.
                </strong>
              )}
              {result.correct && !result.firstTry && (
                <strong className="mt-2 block">
                  Correct, but first-try XP was already decided by your earlier
                  answer.
                </strong>
              )}
            </div>
          )}
        </div>

        <div className="space-y-3">
          {question.type === "mcq" ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {question.choices.map((optText, idx) => {
                const isSelected = selected === optText;
                const isCorrect =
                  Boolean(result) && optText === result?.correctAnswer;
                const isWrong =
                  Boolean(result) &&
                  isSelected &&
                  optText !== result?.correctAnswer;

                let borderColor = theme.border;
                let bgColor = theme.surfaceSoft;
                if (isCorrect) {
                  borderColor = "#16A34A";
                  bgColor = "rgba(22, 163, 74, 0.16)";
                } else if (isWrong) {
                  borderColor = "#DC2626";
                  bgColor = "rgba(220, 38, 38, 0.16)";
                } else if (isSelected) {
                  borderColor = theme.accentSoft;
                }

                return (
                  <button
                    key={optText}
                    type="button"
                    disabled={Boolean(result)}
                    onClick={() => setSelected(optText)}
                    className="px-3.5 py-2.5 rounded-[14px] text-[12.5px] font-semibold text-left cursor-pointer flex items-center gap-2.5 transition-transform active:scale-[0.98]"
                    style={{
                      backgroundColor: bgColor,
                      border: `1.5px solid ${borderColor}`,
                      color: theme.textPrimary,
                    }}
                  >
                    <span
                      className="w-6 h-6 rounded-lg text-[11px] font-extrabold flex items-center justify-center shrink-0"
                      style={{
                        backgroundColor: theme.sidebar,
                        border: `1px solid ${theme.border}`,
                      }}
                    >
                      {LETTERS[idx] ?? idx + 1}
                    </span>
                    <span>
                      <MathText text={stripChoicePrefix(optText, idx)} />
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <input
              type="text"
              disabled={Boolean(result)}
              placeholder="Enter numerical answer"
              value={selected}
              onChange={(e) => setSelected(e.target.value)}
              className="w-full rounded-[14px] px-3.5 py-2.5 text-sm"
              style={{
                backgroundColor: theme.surfaceSoft,
                border: `1.5px solid ${theme.border}`,
                color: theme.textPrimary,
              }}
            />
          )}

          <button
            type="button"
            disabled={!selected || Boolean(result) || isPending}
            onClick={() => onVerify(selected)}
            className="w-full h-10 rounded-[13px] border-none text-[12.5px] font-bold cursor-pointer transition-transform active:scale-95 disabled:opacity-55"
            style={{
              backgroundColor: theme.accent,
              color: "#E8FFD7",
              boxShadow: "0 8px 18px -6px rgba(62, 95, 68, 0.45)",
            }}
          >
            {isPending
              ? "Checking..."
              : result
                ? "Verified"
                : "Verify Answer"}
          </button>
        </div>
      </article>
    </section>
  );
}

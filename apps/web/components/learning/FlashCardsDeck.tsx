"use client";

import gsap from "gsap";
import Link from "next/link";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  LayersIcon,
  RotateCwIcon,
} from "pulsoicon-react";
import { MathText } from "@/components/content/MathText";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
} from "react";
import { THEMES } from "@/lib/theme";

export type FlashcardItem = {
  id: string;
  subjectCode: string;
  front: string;
  back: string;
  lastRating: string | null;
};

export function FlashCardsDeck({
  cards,
  isPending,
  onRate,
}: {
  cards: FlashcardItem[];
  isPending: boolean;
  onRate: (flashcardId: string, rating: "again" | "hard" | "good" | "easy") => void;
}) {
  const theme = THEMES.light;
  const containerRef = useRef<HTMLElement>(null);
  const cardStageRef = useRef<HTMLDivElement>(null);
  const cardInnerRef = useRef<HTMLDivElement>(null);
  const progressFillRef = useRef<HTMLDivElement>(null);
  const flipDirectionRef = useRef<1 | -1>(1);
  const hasMountedFlipRef = useRef(false);

  const [filter, setFilter] = useState("ALL");
  const [idx, setIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [emptyPopupDismissed, setEmptyPopupDismissed] = useState(false);

  const subjectCodes = ["ALL", ...Array.from(new Set(cards.map((c) => c.subjectCode)))];
  const deck = filter === "ALL" ? cards : cards.filter((c) => c.subjectCode === filter);
  const safeIdx = deck.length > 0 ? idx % deck.length : 0;
  const card = deck[safeIdx] ?? cards[0];
  const masteredCount = deck.filter(
    (c) => c.lastRating === "good" || c.lastRating === "easy",
  ).length;
  const masteryPct =
    deck.length > 0 ? Math.round((masteredCount / deck.length) * 100) : 0;

  // Weighted 3-beat 3D flip: lift + tilt -> readable swing -> soft cushion settle.
  useEffect(() => {
    const inner = cardInnerRef.current;
    if (!inner) return;
    if (!hasMountedFlipRef.current) {
      hasMountedFlipRef.current = true;
      gsap.set(inner, { rotationY: 0, transformPerspective: 950 });
      return;
    }

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      gsap.set(inner, {
        rotationY: flipped ? 180 : 0,
        scale: 1,
        y: 0,
        rotateZ: 0,
      });
      return;
    }

    const tl = gsap.timeline({ defaults: { overwrite: "auto" } });
    tl.to(
      inner,
      {
        y: -14,
        scale: 1.04,
        rotateZ: flipped ? -1.6 : 1.6,
        duration: 0.24,
        ease: "power2.out",
      },
      0,
    )
      .to(
        inner,
        {
          rotationY: flipped ? 180 : 0,
          transformPerspective: 950,
          duration: 0.78,
          ease: "power2.inOut",
        },
        0.04,
      )
      .to(
        inner,
        {
          y: 0,
          scale: 1,
          rotateZ: 0,
          duration: 0.34,
          ease: "back.out(1.25)",
        },
        0.56,
      );

    const activeFace = containerRef.current?.querySelector(
      flipped ? ".flip-back-body" : ".flip-front-body",
    );
    if (activeFace) {
      tl.fromTo(
        activeFace,
        { opacity: 0.4, y: 8 },
        { opacity: 1, y: 0, duration: 0.3, ease: "power2.out" },
        0.48,
      );
    }

    return () => {
      tl.kill();
    };
  }, [flipped]);

  // Directional slide + fade when switching cards or filter.
  useEffect(() => {
    const stage = cardStageRef.current;
    if (!stage) return;
    const dir = flipDirectionRef.current;
    gsap.fromTo(
      stage,
      { opacity: 0.25, x: dir * 28, scale: 0.98 },
      {
        opacity: 1,
        x: 0,
        scale: 1,
        duration: 0.34,
        ease: "power2.out",
        clearProps: "transform",
      },
    );
  }, [safeIdx, filter]);

  useEffect(() => {
    if (!progressFillRef.current) return;
    gsap.to(progressFillRef.current, {
      width: `${masteryPct}%`,
      duration: 0.45,
      ease: "power2.out",
    });
  }, [masteryPct]);

  const stepCard = useCallback(
    (delta: -1 | 1) => {
      if (deck.length === 0) return;
      flipDirectionRef.current = delta;
      setFlipped(false);
      setIdx((prev) => (prev + delta + deck.length) % deck.length);
    },
    [deck.length],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.code === "Space") {
        e.preventDefault();
        setFlipped((v) => !v);
      } else if (e.code === "ArrowRight") {
        stepCard(1);
      } else if (e.code === "ArrowLeft") {
        stepCard(-1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [stepCard]);

  function handlePointerMove(e: MouseEvent<HTMLDivElement>) {
    if (!cardStageRef.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    gsap.to(cardStageRef.current, {
      rotateY: nx * 6,
      rotateX: -ny * 5,
      transformPerspective: 950,
      duration: 0.35,
      ease: "power2.out",
      overwrite: "auto",
    });
  }

  function handlePointerLeave() {
    if (!cardStageRef.current) return;
    gsap.to(cardStageRef.current, {
      rotateY: 0,
      rotateX: 0,
      duration: 0.45,
      ease: "power3.out",
      overwrite: "auto",
    });
  }

  if (!card) {
    return (
      <div className="mt-4 space-y-4">
        {!emptyPopupDismissed && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) {
                setEmptyPopupDismissed(true);
              }
            }}
          >
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby="empty-flashcards-dialog-title"
              className="w-full max-w-md space-y-4 rounded-3xl border border-[var(--border-subtle)] bg-surface p-6 shadow-xl"
            >
              <div>
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-accent">
                  Flash Cards
                </p>
                <h2
                  id="empty-flashcards-dialog-title"
                  className="mt-1 font-display text-lg font-bold text-ink"
                >
                  Activate flashcards on lessons
                </h2>
                <p className="mt-1.5 text-sm text-ink-secondary">
                  No flashcards are active in your deck yet. Open a lesson in
                  your review materials to choose and activate flashcards.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <Link
                  href="/modules"
                  className="rounded-xl bg-accent px-4 py-2.5 text-xs font-bold text-white hover:bg-accent-hover"
                >
                  Continue to materials →
                </Link>
                <button
                  type="button"
                  onClick={() => setEmptyPopupDismissed(true)}
                  className="rounded-xl border border-[var(--border-subtle)] px-4 py-2.5 text-xs font-semibold text-ink-secondary hover:bg-surface-soft cursor-pointer"
                >
                  Close
                </button>
              </div>
            </section>
          </div>
        )}

        <div className="rounded-2xl border border-[var(--border-subtle)] bg-canvas p-6 text-center space-y-3">
          <h2 className="font-display text-base font-bold text-ink">
            Activate flashcards on lessons
          </h2>
          <p className="text-xs text-ink-secondary">
            Open a lesson in your review materials and activate the flashcards
            you want to study.
          </p>
          <Link
            href="/modules"
            className="inline-block rounded-xl bg-accent px-4 py-2 text-xs font-bold text-white hover:bg-accent-hover"
          >
            Continue to materials →
          </Link>
        </div>
      </div>
    );
  }

  return (
    <section
      ref={containerRef}
      className="mt-6 w-full flex flex-col gap-5"
      aria-labelledby="flashcards-heading"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p
            className="text-[11px] font-extrabold uppercase tracking-wider flex items-center gap-1.5"
            style={{ color: theme.accentSoft }}
          >
            <LayersIcon size={14} aria-hidden="true" />
            <span>Interactive Learning Material • Spaced Repetition</span>
          </p>
          <h2 id="flashcards-heading" className="mt-1 text-2xl font-bold tracking-tight">
            Flash Cards
          </h2>
        </div>

        <div
          role="tablist"
          aria-label="Filter flash cards by subject"
          className="flex flex-wrap items-center gap-1.5 rounded-2xl border p-1"
          style={{ backgroundColor: theme.sidebar, borderColor: theme.border }}
        >
          {subjectCodes.map((key) => {
            const active = filter === key;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  flipDirectionRef.current = 1;
                  setFilter(key);
                  setIdx(0);
                  setFlipped(false);
                }}
                className="rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer"
                style={{
                  backgroundColor: active ? theme.accent : "transparent",
                  color: active ? "#E8FFD7" : theme.textSecondary,
                }}
              >
                {key}
              </button>
            );
          })}
        </div>
      </div>

      <div
        className="rounded-[22px] border p-5 sm:p-6 flex flex-col gap-5"
        style={{ backgroundColor: theme.sidebar, borderColor: theme.border }}
      >
        <div className="flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <span
                className="rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                style={{
                  backgroundColor: theme.surfaceSoft,
                  color: theme.accentSoft,
                  border: `1px solid ${theme.border}`,
                }}
              >
                {card.subjectCode}
              </span>
              {card.lastRating && (
                <span
                  className="rounded-full px-2.5 py-0.5 text-[10.5px] font-bold capitalize"
                  style={{
                    backgroundColor: "rgba(22, 163, 74, 0.14)",
                    color: "#16A34A",
                  }}
                >
                  Rated: {card.lastRating}
                </span>
              )}
            </div>

            <span
              className="font-bold tabular-nums"
              style={{ color: theme.textSecondary }}
            >
              Card {safeIdx + 1} / {deck.length} • {masteredCount} mastered
            </span>
          </div>

          <div
            className="h-1.5 w-full rounded-full overflow-hidden"
            style={{ backgroundColor: theme.surfaceSoft }}
          >
            <div
              ref={progressFillRef}
              className="h-full rounded-full"
              style={{
                width: `${masteryPct}%`,
                backgroundColor: theme.accentSoft,
              }}
            />
          </div>
        </div>

        {/* Stacked deck backdrop + interactive tilt + 3D flip stage */}
        <div
          className="relative pb-2"
          onMouseMove={handlePointerMove}
          onMouseLeave={handlePointerLeave}
        >
          <div
            aria-hidden="true"
            className="absolute inset-x-4 bottom-0 top-3 rounded-2xl border opacity-55 pointer-events-none"
            style={{
              backgroundColor: theme.surfaceSoft,
              borderColor: theme.border,
            }}
          />

          <div
            ref={cardStageRef}
            style={{ perspective: "950px", transformStyle: "preserve-3d" }}
          >
            <button
              type="button"
              onClick={() => setFlipped((prev) => !prev)}
              aria-pressed={flipped}
              aria-label={
                flipped
                  ? "Flip card back to concept prompt"
                  : "Flip card to reveal answer"
              }
              className="w-full min-h-[240px] relative cursor-pointer text-left block bg-transparent border-none p-0 focus:outline-none"
            >
              <div
                ref={cardInnerRef}
                className="w-full min-h-[240px] relative will-change-transform"
                style={{ transformStyle: "preserve-3d" }}
              >
                {/* Front face */}
                <div
                  className="absolute inset-0 rounded-2xl border p-6 sm:p-8 flex flex-col items-center justify-between text-center"
                  style={{
                    backgroundColor: theme.surfaceSoft,
                    borderColor: theme.border,
                    boxShadow: theme.shadow,
                    backfaceVisibility: "hidden",
                    WebkitBackfaceVisibility: "hidden",
                    transform: "rotateY(0deg)",
                    pointerEvents: flipped ? "none" : "auto",
                  }}
                >
                  <span
                    className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider"
                    style={{ color: theme.textMuted }}
                  >
                    <RotateCwIcon size={14} aria-hidden="true" />
                    <span>Concept Prompt</span>
                  </span>

                  <div className="flip-front-body my-auto py-3">
                    <h3
                      className="text-xl sm:text-2xl font-extrabold tracking-tight"
                      style={{ color: theme.textPrimary }}
                    >
                      <MathText text={card.front} />
                    </h3>
                  </div>

                  <span
                    className="text-[11px] font-semibold"
                    style={{ color: theme.textMuted }}
                  >
                    Click card or press Space to flip
                  </span>
                </div>

                {/* Back face */}
                <div
                  className="absolute inset-0 rounded-2xl border p-6 sm:p-8 flex flex-col items-center justify-between text-center"
                  style={{
                    backgroundColor: theme.surfaceSoft,
                    borderColor: theme.accentSoft,
                    boxShadow: theme.hoverShadow,
                    backfaceVisibility: "hidden",
                    WebkitBackfaceVisibility: "hidden",
                    transform: "rotateY(180deg)",
                    pointerEvents: flipped ? "auto" : "none",
                  }}
                >
                  <span
                    className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider"
                    style={{ color: theme.accentSoft }}
                  >
                    <RotateCwIcon size={14} aria-hidden="true" />
                    <span>Answer</span>
                  </span>

                  <div className="flip-back-body my-auto py-2 max-w-xl">
                    <p
                      className="text-base sm:text-lg font-bold leading-relaxed"
                      style={{ color: theme.textPrimary }}
                    >
                      <MathText text={card.back} />
                    </p>
                  </div>

                  <span
                    className="text-[11px] font-semibold"
                    style={{ color: theme.textMuted }}
                  >
                    Click or press Space to flip back
                  </span>
                </div>
              </div>
            </button>
          </div>
        </div>

        {/* Controls: Prev/Next + Spaced Repetition Rating */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => stepCard(-1)}
              aria-label="Previous card"
              className="rounded-xl border px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              style={{ borderColor: theme.border, color: theme.textSecondary }}
            >
              <ChevronLeftIcon size={14} />
              <span>Prev</span>
            </button>
            <button
              type="button"
              onClick={() => stepCard(1)}
              aria-label="Next card"
              className="rounded-xl border px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              style={{ borderColor: theme.border, color: theme.textSecondary }}
            >
              <span>Next</span>
              <ChevronRightIcon size={14} />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(["again", "hard", "good", "easy"] as const).map((r) => (
              <button
                key={r}
                type="button"
                disabled={isPending}
                onClick={() => onRate(card.id, r)}
                className="rounded-xl px-3 py-1.5 text-xs font-bold capitalize cursor-pointer transition active:scale-95"
                style={{
                  backgroundColor:
                    card.lastRating === r ? theme.accent : theme.surfaceSoft,
                  color: card.lastRating === r ? "#E8FFD7" : theme.textPrimary,
                  border: `1px solid ${theme.border}`,
                }}
              >
                {r}
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

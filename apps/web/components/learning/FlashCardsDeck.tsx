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
  useMemo,
  useRef,
  useState,
  type MouseEvent,
} from "react";
import { THEMES } from "@/lib/theme";

export type FlashcardItem = {
  id: string;
  subjectId: string;
  subjectCode: string;
  front: string;
  back: string;
  lastRating: string | null;
};

type FlashcardTopic = {
  id: string;
  parentId: string | null;
  code: string;
  name: string;
  children: FlashcardTopic[];
};

type FlashcardRatingFilter = "unreviewed" | "again" | "hard" | "good" | "easy";

type FlashcardFilterOption =
  | { key: "all"; kind: "all"; label: string; count: number }
  | {
      key: string;
      kind: "topic";
      label: string;
      count: number;
      topicId: string;
      depth: number;
    }
  | {
      key: string;
      kind: "rating";
      label: string;
      count: number;
      matches: (card: FlashcardItem) => boolean;
    };

const ratingFilterDefinitions: Array<{
  rating: FlashcardRatingFilter;
  label: string;
  matches: (card: FlashcardItem) => boolean;
}> = [
  {
    rating: "unreviewed",
    label: "Not reviewed",
    matches: (card) => card.lastRating === null,
  },
  {
    rating: "again",
    label: "Again",
    matches: (card) => card.lastRating === "again",
  },
  {
    rating: "hard",
    label: "Hard",
    matches: (card) => card.lastRating === "hard",
  },
  {
    rating: "good",
    label: "Good",
    matches: (card) => card.lastRating === "good",
  },
  {
    rating: "easy",
    label: "Easy",
    matches: (card) => card.lastRating === "easy",
  },
];

function shuffleCardIds(cards: FlashcardItem[]): string[] {
  const originalIds = cards.map((card) => card.id);
  const ids = [...originalIds];
  for (let index = ids.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [ids[index], ids[swapIndex]] = [ids[swapIndex]!, ids[index]!];
  }
  if (
    ids.length > 1 &&
    ids.every((id, index) => id === originalIds[index])
  ) {
    [ids[0], ids[1]] = [ids[1]!, ids[0]!];
  }
  return ids;
}

function flattenTopics(
  topics: FlashcardTopic[],
): Array<{ topic: FlashcardTopic; depth: number }> {
  const flattened: Array<{ topic: FlashcardTopic; depth: number }> = [];
  const pending = topics
    .map((topic) => ({ topic, depth: 0 }))
    .reverse();
  while (pending.length > 0) {
    const current = pending.pop();
    if (!current) continue;
    flattened.push(current);
    pending.push(
      ...current.topic.children.map((topic) => ({
        topic,
        depth: current.depth + 1,
      })).reverse(),
    );
  }
  return flattened;
}

function topicBranchIds(topic: FlashcardTopic): Set<string> {
  const ids = new Set<string>();
  const pending = [topic];
  while (pending.length > 0) {
    const current = pending.pop();
    if (!current) continue;
    ids.add(current.id);
    pending.push(...current.children);
  }
  return ids;
}

export function FlashCardsDeck({
  cards,
  topics,
  isPending,
  onRate,
}: {
  cards: FlashcardItem[];
  topics: FlashcardTopic[];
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
  const filterPickerRef = useRef<HTMLDivElement>(null);
  const filterButtonRef = useRef<HTMLButtonElement>(null);

  const [shuffledCardIds] = useState(() => shuffleCardIds(cards));
  const [filter, setFilter] = useState("all");
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [idx, setIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [emptyPopupDismissed, setEmptyPopupDismissed] = useState(false);

  const orderedCards = useMemo(() => {
    const cardsById = new Map(cards.map((card) => [card.id, card]));
    return shuffledCardIds.flatMap((id) => {
      const card = cardsById.get(id);
      return card ? [card] : [];
    });
  }, [cards, shuffledCardIds]);
  const topicOptions = useMemo(
    () =>
      flattenTopics(topics)
        .map(({ topic, depth }) => {
          const branchIds = topicBranchIds(topic);
          return {
            topic,
            depth,
            branchIds,
            count: orderedCards.filter((card) =>
              branchIds.has(card.subjectId),
            ).length,
          };
        })
        .filter((option) => option.count > 0),
    [orderedCards, topics],
  );
  const topicIdsByFilter = new Map(
    topicOptions.map((option) => [`topic:${option.topic.id}`, option.branchIds]),
  );
  const filterOptions: FlashcardFilterOption[] = [
    { key: "all", kind: "all", label: "All flashcards", count: orderedCards.length },
    ...topicOptions.map(({ topic, depth, count }) => ({
      key: `topic:${topic.id}`,
      kind: "topic" as const,
      topicId: topic.id,
      label: `${topic.code} · ${topic.name}`,
      count,
      depth,
    })),
    ...ratingFilterDefinitions.map(({ rating, label, matches }) => ({
      key: `rating:${rating}`,
      kind: "rating" as const,
      label,
      count: orderedCards.filter(matches).length,
      matches,
    })),
  ];
  const selectedFilterOption = filterOptions.find(
    (option) => option.key === filter,
  );
  const deck = selectedFilterOption?.kind === "topic"
    ? orderedCards.filter((card) =>
        topicIdsByFilter
          .get(selectedFilterOption.key)
          ?.has(card.subjectId),
      )
    : selectedFilterOption?.kind === "rating"
      ? orderedCards.filter(selectedFilterOption.matches)
      : orderedCards;
  const deckLength = deck.length;
  function selectFilter(option: FlashcardFilterOption) {
    flipDirectionRef.current = 1;
    setFilter(option.key);
    setIsFilterOpen(false);
    setIdx(0);
    setFlipped(false);
    filterButtonRef.current?.focus();
  }

  const safeIdx = deckLength > 0 ? idx % deckLength : 0;
  const card = deck[safeIdx] ?? cards[0];
  const masteredCount = deck.filter(
    (c) => c.lastRating === "good" || c.lastRating === "easy",
  ).length;
  const masteryPct =
    deckLength > 0 ? Math.round((masteredCount / deckLength) * 100) : 0;

  useEffect(() => {
    if (!isFilterOpen) return;

    function handlePointerDown(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        !filterPickerRef.current?.contains(event.target)
      ) {
        setIsFilterOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsFilterOpen(false);
        filterButtonRef.current?.focus();
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isFilterOpen]);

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
      if (deckLength === 0) return;
      flipDirectionRef.current = delta;
      setFlipped(false);
      setIdx((prev) => (prev + delta + deckLength) % deckLength);
    },
    [deckLength],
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

        <div ref={filterPickerRef} className="relative">
          <button
            ref={filterButtonRef}
            type="button"
            aria-label="Filter flash cards"
            aria-haspopup="dialog"
            aria-expanded={isFilterOpen}
            aria-controls="flashcard-filter-options"
            onClick={() => setIsFilterOpen((open) => !open)}
            className="flex min-w-48 cursor-pointer items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left text-xs font-semibold text-ink outline-none transition hover:bg-surface-soft focus-visible:border-accent"
            style={{ backgroundColor: theme.sidebar, borderColor: theme.border }}
          >
            <span className="min-w-0">
              <span className="block text-[10px] font-bold uppercase tracking-wide text-ink-muted">
                Filter flash cards
              </span>
              <span className="block truncate text-ink">
                {selectedFilterOption?.label ?? "All flashcards"}
              </span>
            </span>
            <span aria-hidden="true" className={isFilterOpen ? "rotate-180" : ""}>
              ▾
            </span>
          </button>
          {isFilterOpen && (
            <div
              id="flashcard-filter-options"
              role="dialog"
              aria-label="Flashcard filters"
              className="absolute right-0 top-full z-30 mt-2 max-h-80 w-[min(22rem,calc(100vw-2rem))] overflow-y-auto rounded-xl border bg-surface p-2 shadow-xl"
              style={{ borderColor: theme.border }}
            >
              {filterOptions
                .filter((option) => option.kind === "all")
                .map((option) => (
                  <button
                    key={option.key}
                    type="button"
                    aria-label={option.label}
                    aria-pressed={filter === option.key}
                    onClick={() => selectFilter(option)}
                    className="flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-xs font-semibold text-ink transition hover:bg-canvas"
                  >
                    <span>{option.label}</span>
                    <span className="text-ink-muted">{option.count}</span>
                  </button>
                ))}
              {topicOptions.length > 0 && (
                <div role="group" aria-label="Topics" className="mt-2 border-t pt-2">
                  <p className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wide text-ink-muted">
                    Topics
                  </p>
                  {filterOptions
                    .filter(
                      (option): option is Extract<
                        FlashcardFilterOption,
                        { kind: "topic" }
                      > => option.kind === "topic",
                    )
                    .map((option) => (
                      <button
                        key={option.key}
                        type="button"
                        aria-label={option.label}
                        aria-pressed={filter === option.key}
                        onClick={() => selectFilter(option)}
                        className="flex w-full items-center justify-between rounded-lg py-2 text-left text-xs font-semibold text-ink-secondary transition hover:bg-canvas hover:text-ink"
                        style={{
                          paddingInlineStart: `${12 + option.depth * 10}px`,
                          paddingInlineEnd: "12px",
                        }}
                      >
                        <span className="min-w-0 truncate">{option.label}</span>
                        <span className="ml-3 shrink-0 text-ink-muted">
                          {option.count}
                        </span>
                      </button>
                    ))}
                </div>
              )}
              <div role="group" aria-label="Review status" className="mt-2 border-t pt-2">
                <p className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wide text-ink-muted">
                  Review status
                </p>
                {filterOptions
                  .filter(
                    (option): option is Extract<
                      FlashcardFilterOption,
                      { kind: "rating" }
                    > => option.kind === "rating",
                  )
                  .map((option) => (
                    <button
                      key={option.key}
                      type="button"
                      aria-label={option.label}
                      aria-pressed={filter === option.key}
                      disabled={option.count === 0}
                      onClick={() => selectFilter(option)}
                      className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-semibold text-ink-secondary transition hover:bg-canvas hover:text-ink disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <span>{option.label}</span>
                      <span className="text-ink-muted">{option.count}</span>
                    </button>
                  ))}
              </div>
            </div>
          )}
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
              Card {safeIdx + 1} / {deckLength} • {masteredCount} mastered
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

"use client";

import { TaskXp } from "@/components/profile/SeasonXp";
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
): FlashcardTopic[] {
  const flattened: FlashcardTopic[] = [];
  const pending = topics
    .slice()
    .reverse();
  while (pending.length > 0) {
    const current = pending.pop();
    if (!current) continue;
    flattened.push(current);
    pending.push(...current.children.slice().reverse());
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
  const filterButtonRef = useRef<HTMLButtonElement>(null);

  const [shuffledCardIds] = useState(() => shuffleCardIds(cards));
  const [filter, setFilter] = useState("all");
  const [selectedTopicIds, setSelectedTopicIds] = useState<string[]>([]);
  const [topicCardLimits, setTopicCardLimits] = useState<Record<string, string>>(
    {},
  );
  const [subtopicPickerPath, setSubtopicPickerPath] = useState<string[]>([]);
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
        .map((topic) => {
          const branchIds = topicBranchIds(topic);
          return {
            topic,
            branchIds,
            count: orderedCards.filter((card) =>
              branchIds.has(card.subjectId),
            ).length,
          };
        })
        .filter((option) => option.count > 0),
    [orderedCards, topics],
  );
  const topicOptionsById = new Map(
    topicOptions.map((option) => [option.topic.id, option]),
  );
  const hasSubtopics = (topic: FlashcardTopic) =>
    topic.children.some((child) => topicOptionsById.has(child.id));
  const filterOptions: FlashcardFilterOption[] = [
    { key: "all", kind: "all", label: "All flashcards", count: orderedCards.length },
    ...topicOptions.map(({ topic, count }) => ({
      key: `topic:${topic.id}`,
      kind: "topic" as const,
      topicId: topic.id,
      label: `${topic.code} · ${topic.name}`,
      count,
    })),
    ...ratingFilterDefinitions.map(({ rating, label, matches }) => ({
      key: `rating:${rating}`,
      kind: "rating" as const,
      label,
      count: orderedCards.filter(matches).length,
      matches,
    })),
  ];
  const closeFilter = useCallback(() => {
    setIsFilterOpen(false);
    setSubtopicPickerPath([]);
    filterButtonRef.current?.focus();
  }, []);
  const selectedRatingFilter = ratingFilterDefinitions.find(
    ({ rating }) => filter === `rating:${rating}`,
  );
  const statusFilteredCards = selectedRatingFilter
    ? orderedCards.filter(selectedRatingFilter.matches)
    : orderedCards;
  const selectedCardIds = new Set<string>();
  for (const option of topicOptions) {
    if (!selectedTopicIds.includes(option.topic.id)) continue;
    const topicCards = statusFilteredCards.filter((card) =>
      option.branchIds.has(card.subjectId),
    );
    const rawLimit = topicCardLimits[option.topic.id]?.trim();
    const limit = rawLimit
      ? Math.min(
          topicCards.length,
          Math.max(1, Math.floor(Number(rawLimit) || topicCards.length)),
        )
      : topicCards.length;
    topicCards.slice(0, limit).forEach((card) => selectedCardIds.add(card.id));
  }
  const deck =
    selectedTopicIds.length === 0
      ? statusFilteredCards
      : statusFilteredCards.filter((card) => selectedCardIds.has(card.id));
  const deckLength = deck.length;
  function selectFilter(option: FlashcardFilterOption) {
    flipDirectionRef.current = 1;
    if (option.kind === "topic") {
      if (selectedTopicIds.includes(option.topicId)) {
        const branchIds =
          topicOptions.find(({ topic }) => topic.id === option.topicId)
            ?.branchIds ?? new Set([option.topicId]);
        setSelectedTopicIds((prev) =>
          prev.filter((topicId) => !branchIds.has(topicId)),
        );
        setSubtopicPickerPath((prev) => {
          const firstRemoved = prev.findIndex((topicId) =>
            branchIds.has(topicId),
          );
          return firstRemoved < 0 ? prev : prev.slice(0, firstRemoved);
        });
      } else {
        setSelectedTopicIds((prev) => [...prev, option.topicId]);
      }
    } else {
      setFilter(option.key);
      closeFilter();
    }
    setIdx(0);
    setFlipped(false);
  }

  function renderFilterOption(option: FlashcardFilterOption) {
    const disabled = option.kind === "rating" && option.count === 0;
    const topic = option.kind === "topic" ? option : null;
    const topicNode = topic
      ? topicOptionsById.get(topic.topicId)?.topic
      : undefined;
    const topicHasSubtopics = topicNode ? hasSubtopics(topicNode) : false;
    const checked = topic
      ? selectedTopicIds.includes(topic.topicId)
      : filter === option.key;
    return (
      <div
        key={option.key}
        className={`space-y-2 rounded-xl border p-3 text-xs ${
          checked
            ? "border-accent bg-surface-soft/50"
            : "border-[var(--border-subtle)] bg-surface"
        } ${disabled ? "opacity-45" : ""}`}
      >
        {topic && topicHasSubtopics ? (
          <div className="flex items-start gap-2.5">
            <input
              type="checkbox"
              name="flashcard-topic-filter"
              value={option.key}
              aria-label={`Select all in ${option.label}`}
              checked={checked}
              onChange={() => selectFilter(option)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-[#3E5F44]"
            />
            <button
              type="button"
              aria-label={`Open subtopics of ${option.label}`}
              aria-haspopup="dialog"
              aria-controls="flashcard-subtopic-dialog"
              aria-expanded={
                subtopicPickerPath[subtopicPickerPath.length - 1] ===
                topic.topicId
              }
              onClick={() =>
                setSubtopicPickerPath((prev) => [...prev, topic.topicId])
              }
              className="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5 text-left"
            >
              <span className="min-w-0 flex-1 font-semibold text-ink">
                {option.label}
              </span>
              <span className="flex shrink-0 items-center gap-1 text-ink-muted">
                {option.count}
                <ChevronRightIcon size={14} aria-hidden="true" />
              </span>
            </button>
          </div>
        ) : (
          <label className="flex cursor-pointer items-start gap-2.5">
            <input
              type={topic ? "checkbox" : "radio"}
              name={topic ? "flashcard-topic-filter" : "flashcard-review-filter"}
              value={option.key}
              aria-label={option.label}
              checked={checked}
              disabled={disabled}
              onChange={() => selectFilter(option)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-[#3E5F44]"
            />
            <span className="min-w-0 flex-1 font-semibold text-ink">
              {option.label}
            </span>
            <span className="shrink-0 text-ink-muted">{option.count}</span>
          </label>
        )}
        {topic && checked && (
          <label className="flex items-center justify-between gap-2 text-[10px] font-semibold text-ink-secondary">
            Show qty
            <input
              type="number"
              min={1}
              step={1}
              max={topic.count}
              aria-label={`Number of flashcards to show from ${topic.label}`}
              placeholder={`All (${topic.count})`}
              value={topicCardLimits[topic.topicId] ?? ""}
              onChange={(event) =>
                setTopicCardLimits((prev) => ({
                  ...prev,
                  [topic.topicId]: event.target.value,
                }))
              }
              className="w-20 rounded-lg border border-[var(--border-subtle)] bg-canvas px-2 py-1 text-right text-xs text-ink"
            />
          </label>
        )}
      </div>
    );
  }

  function renderTopicOption(topic: FlashcardTopic) {
    const option = filterOptions.find((candidate) =>
      candidate.kind === "topic" && candidate.topicId === topic.id,
    );
    if (!option || option.kind !== "topic") return null;
    return renderFilterOption(option);
  }

  const activeSubtopicParentId =
    subtopicPickerPath[subtopicPickerPath.length - 1];
  const activeSubtopicParent = topicOptionsById.get(
    activeSubtopicParentId ?? "",
  )?.topic;
  const activeSubtopics =
    activeSubtopicParent?.children.filter((child) =>
      topicOptionsById.has(child.id),
    ) ?? [];

  const safeIdx = deckLength > 0 ? idx % deckLength : 0;
  const card = deck[safeIdx] ?? cards[0];
  const masteredCount = deck.filter(
    (c) => c.lastRating === "good" || c.lastRating === "easy",
  ).length;
  const masteryPct =
    deckLength > 0 ? Math.round((masteredCount / deckLength) * 100) : 0;

  useEffect(() => {
    if (!isFilterOpen) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        if (subtopicPickerPath.length > 0) {
          setSubtopicPickerPath((prev) => prev.slice(0, -1));
        } else {
          closeFilter();
        }
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [closeFilter, isFilterOpen, subtopicPickerPath.length]);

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

        <button
          ref={filterButtonRef}
          type="button"
          aria-label="Filter flash cards"
          aria-haspopup="dialog"
          aria-expanded={isFilterOpen}
          aria-controls="flashcard-filter-options"
          onClick={() => setIsFilterOpen(true)}
          className="rounded-xl border px-4 py-2.5 text-xs font-semibold text-ink transition hover:bg-surface-soft focus-visible:border-accent"
          style={{ backgroundColor: theme.sidebar, borderColor: theme.border }}
        >
          Filter flash cards
        </button>
      </div>

      {isFilterOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onMouseDown={(event: MouseEvent<HTMLDivElement>) => {
            if (event.target === event.currentTarget) closeFilter();
          }}
        >
          <section
            id="flashcard-filter-options"
            role="dialog"
            aria-modal="true"
            aria-labelledby="flashcard-filter-dialog-title"
            aria-hidden={subtopicPickerPath.length > 0}
            inert={subtopicPickerPath.length > 0}
            className="max-h-[90vh] w-full max-w-3xl space-y-4 overflow-y-auto rounded-3xl border bg-surface p-5 shadow-xl"
            style={{ borderColor: theme.border }}
          >
            <header className="flex items-center justify-between gap-4">
              <h2
                id="flashcard-filter-dialog-title"
                className="font-display text-lg font-bold text-ink"
              >
                Flashcard filters
              </h2>
              <button
                type="button"
                autoFocus
                onClick={closeFilter}
                className="rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-xs font-semibold text-ink"
              >
                Close
              </button>
            </header>
            <div className="space-y-4">
              {topicOptions.length > 0 && (
                <div role="group" aria-label="Topics" className="space-y-2">
                  <h3 className="text-[10px] font-bold uppercase tracking-wide text-ink-muted">
                    Topics
                  </h3>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {topics
                      .filter((topic) =>
                        topicOptions.some(
                          (option) => option.topic.id === topic.id,
                        ),
                      )
                      .map(renderTopicOption)}
                  </div>
                </div>
              )}
              <div
                role="radiogroup"
                aria-label="Review status"
                className="space-y-2"
              >
                <h3 className="text-[10px] font-bold uppercase tracking-wide text-ink-muted">
                  Review status
                </h3>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {filterOptions
                    .filter(
                      (option) =>
                        option.kind === "all" || option.kind === "rating",
                    )
                    .map((option) => renderFilterOption(option))}
                </div>
              </div>
            </div>
          </section>
        </div>
      )}

      {isFilterOpen && activeSubtopicParent && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4"
          onMouseDown={(event: MouseEvent<HTMLDivElement>) => {
            if (event.target === event.currentTarget) {
              setSubtopicPickerPath((prev) => prev.slice(0, -1));
            }
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="flashcard-subtopic-dialog-title"
            id="flashcard-subtopic-dialog"
            className="max-h-[90vh] w-full max-w-2xl space-y-4 overflow-y-auto rounded-3xl border bg-surface p-5 shadow-xl"
            style={{ borderColor: theme.border }}
          >
            <header className="flex items-center justify-between gap-4">
              <h2
                id="flashcard-subtopic-dialog-title"
                className="font-display text-lg font-bold text-ink"
              >
                Subtopics of {activeSubtopicParent.code} ·{" "}
                {activeSubtopicParent.name}
              </h2>
              <button
                type="button"
                autoFocus
                onClick={() =>
                  setSubtopicPickerPath((prev) => prev.slice(0, -1))
                }
                className="rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-xs font-semibold text-ink"
              >
                Back
              </button>
            </header>
            <div role="group" aria-label="Subtopics" className="grid gap-2">
              {activeSubtopics.map(renderTopicOption)}
            </div>
          </section>
        </div>
      )}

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
              <TaskXp kind="flashcards" id={card.id} />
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

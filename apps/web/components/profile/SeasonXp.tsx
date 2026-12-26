"use client";

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  type ReactNode,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import gsap from "gsap";
import { buildRootProjectionIndex } from "@/lib/root-projection";
import { api } from "@/lib/api";
import type { components } from "@/lib/api.types";

type Xp = components["schemas"]["SeasonXpDto"];
type Overview = components["schemas"]["LearningOverviewDto"];
const Context = createContext<Xp | undefined>(undefined);

function lessonCredit(xp: Xp, id: string) {
  if (xp.lessonIds.includes(id)) return xp.lesson;
  return xp.completedOnlyIds?.includes(id) ? xp.lesson / 2 : 0;
}

export function SeasonXpProvider({
  userId,
  programId,
  children,
}: {
  userId?: string;
  programId?: string;
  children: ReactNode;
}) {
  const client = useQueryClient();
  const flight = useRef<HTMLSpanElement>(null);
  const announcement = useRef<HTMLSpanElement>(null);
  const { data, refetch } = useQuery({
    queryKey: ["season-xp", userId, programId],
    enabled: Boolean(userId && programId),
    staleTime: 30_000,
    queryFn: async ({ signal }) => {
      const res = await api.GET("/progress/programs/{programId}/xp", {
        params: { path: { programId: programId! } },
        signal,
      });
      if (!res.data) throw new Error("Unable to load season XP");
      return res.data;
    },
  });

  useEffect(() => {
    if (!userId || !programId) return;
    let active = true;
    let sequence = 0;
    const media = gsap.matchMedia();
    const refresh = async (event: Event) => {
      const { origin, path } = (
        event as CustomEvent<{ origin?: DOMRect; path: string }>
      ).detail;
      const key = ["season-xp", userId, programId];
      const previous = client.getQueryData<Xp>(key);
      const current = ++sequence;
      void client.invalidateQueries({ queryKey: ["leaderboards"] });
      if (!previous) await client.cancelQueries({ queryKey: key });
      const { data: next, isError } = await refetch();
      if (
        !active ||
        current !== sequence ||
        isError ||
        !next ||
        !previous ||
        next.seasonId !== previous.seasonId ||
        next.total <= previous.total
      )
        return;
      // A rules change or another session's activity is not a reward for this action.
      const lessonId = path.match(/\/lessons\/([^/]+)\//)?.[1];
      const cardId = path.match(/\/flashcards\/([^/]+)\/review$/)?.[1];
      const gain = lessonId
        ? lessonCredit(next, lessonId) - lessonCredit(previous, lessonId)
        : cardId
          ? next.flashcardIds.includes(cardId) &&
            !previous.flashcardIds.includes(cardId)
            ? next.flashcard
            : 0
          : path.endsWith("/check-in")
            ? next.checkedToday && !previous.checkedToday
              ? next.checkin
              : 0
            : next.total - previous.total;
      if (gain <= 0 || gain > next.total - previous.total) return;
      if (announcement.current) {
        announcement.current.textContent = `${gain} XP earned. Season total ${next.total} XP.`;
      }
      const badge = flight.current;
      const target =
        badge?.parentElement?.querySelector<HTMLElement>("[data-xp-target]");
      if (!badge || !target) return;
      media.revert();
      badge.textContent = "";
      const dest = target.getBoundingClientRect();
      const x = origin?.width ? origin.left + origin.width / 2 : innerWidth / 2;
      const y = origin?.height ? origin.top : innerHeight * 0.65;
      media.add("(prefers-reduced-motion: no-preference)", () => {
        const counter = { value: 0 };
        gsap
          .timeline()
          .set(badge, {
            x: gsap.utils.clamp(55, innerWidth - 55, x),
            y: Math.max(65, y),
            xPercent: -50,
            yPercent: -50,
            opacity: 1,
          })
          .to(badge, { y: "-=28", duration: 0.24, ease: "power2.out" })
          .to(
            counter,
            {
              value: gain,
              duration: 0.45,
              onUpdate: () => {
                badge.textContent = `+${Math.round(counter.value * 2) / 2} XP`;
              },
            },
            0,
          )
          .to(
            badge,
            {
              x: dest.left + dest.width / 2,
              y: dest.top + dest.height / 2,
              scale: 0.75,
              duration: 0.58,
              ease: "power2.inOut",
            },
            0.52,
          )
          .to(badge, { opacity: 0, duration: 0.13 }, "-=0.13")
          .fromTo(
            target,
            { scale: 1.13 },
            { scale: 1, duration: 0.32, ease: "back.out(1.2)" },
          );
      });
    };
    window.addEventListener("lisensyado:xp", refresh);
    return () => {
      active = false;
      media.revert();
      window.removeEventListener("lisensyado:xp", refresh);
    };
  }, [client, userId, programId, refetch]);

  return (
    <Context.Provider value={data}>
      {children}
      <span
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
        ref={announcement}
      />
      <span
        ref={flight}
        aria-hidden="true"
        className="pointer-events-none fixed left-0 top-0 z-[9999] rounded-full bg-amber-300 px-4 py-2 text-sm font-extrabold tabular-nums text-amber-950 opacity-0 shadow-lg"
      />
    </Context.Provider>
  );
}

export function ProfileXp({ compact = false }: { compact?: boolean }) {
  const xp = useContext(Context);
  if (!xp?.seasonId)
    return !compact && xp?.seasonId === null ? (
      <span className="text-xs">No active XP season</span>
    ) : null;
  return (
    <span
      data-xp-target={compact || undefined}
      title={`Current season: ${xp.total.toLocaleString("en-US")} XP`}
      className={
        compact
          ? "absolute left-1/2 top-full -translate-x-1/2 whitespace-nowrap rounded-full bg-amber-100 px-1.5 text-[10px] font-extrabold leading-[15px] tabular-nums text-amber-950 shadow-sm ring-1 ring-white"
          : "inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-100 px-2 py-1 text-xs font-bold tabular-nums text-amber-950"
      }
    >
      {!compact && "This season \u00b7 "}
      {xp.total.toLocaleString(
        "en-US",
        compact && xp.total >= 10000
          ? { notation: "compact", maximumFractionDigits: 1 }
          : {},
      )}{" "}
      XP
    </span>
  );
}

type Task = {
  kind: string;
  id?: string | null;
  questionCount?: number;
  cards?: Overview["flashcards"];
  count?: number;
  finished?: boolean;
};

export function TaskXp({
  kind,
  id,
  questionCount,
  cards,
  count,
  finished,
}: Task) {
  const xp = useContext(Context);
  if (!xp?.seasonId) return null;
  let label = "0 XP";
  const reward = (amount: number, earned: boolean) =>
    earned ? `${amount} XP earned` : `Earn ${amount} XP`;
  if (kind === "lesson") {
    const earned = id ? lessonCredit(xp, id) : 0;
    const half = xp.lesson / 2;
    if (xp.lesson && earned === xp.lesson) label = reward(earned, true);
    else if (earned)
      label =
        questionCount === 0
          ? reward(earned, true)
          : `${earned} XP earned \u00b7 +${half} XP for 100% mastery`;
    else if (xp.lesson)
      label =
        questionCount === 0
          ? `Earn ${half} XP for completion`
          : `${half} XP for completion \u00b7 ${xp.lesson} XP total for 100% mastery`;
  } else if (kind === "checkin") {
    label = reward(xp.checkin, xp.checkedToday);
  } else if (kind === "flashcards") {
    if (id) label = reward(xp.flashcard, xp.flashcardIds.includes(id));
    else if (cards?.length) {
      const reviewed = new Set(xp.flashcardIds);
      const earned =
        cards.filter((card) => reviewed.has(card.id)).length * xp.flashcard;
      const left = cards.length * xp.flashcard - earned;
      label = [earned && reward(earned, true), left && reward(left, false)]
        .filter(Boolean)
        .join(" \u00b7 ");
    } else label = `Earn ${xp.flashcard} XP per new card`;
  } else if (kind === "mock_exam") {
    const exam = xp.exams.find((entry) => entry.examId === id);
    if (exam) {
      if (finished) label = `Season best: ${exam.earned ?? 0} XP earned`;
      else if (exam.earned !== null) {
        const remaining = count
          ? Math.max(0, exam.award + count * xp.perCorrect - exam.earned)
          : null;
        label =
          reward(exam.earned, true) +
          (remaining === null
            ? ` \u00b7 +${xp.perCorrect} per additional correct answer`
            : remaining
              ? ` \u00b7 Earn up to ${remaining} more XP`
              : "");
      } else
        label = count
          ? `Earn up to ${exam.award + count * xp.perCorrect} XP`
          : `Earn ${exam.award} XP + ${xp.perCorrect} per correct answer`;
    } else if (!id && xp.exams.length) {
      const awards = xp.exams.map((entry) => entry.award);
      const low = Math.min(...awards);
      const high = Math.max(...awards);
      label = `Eligible exams: ${low === high ? low : low + "-" + high} XP + ${xp.perCorrect} per correct answer`;
    }
  }
  return (
    <span className="inline-block rounded-lg bg-amber-100 px-2 py-0.5 text-[11px] font-bold leading-4 text-amber-950">
      {label}
    </span>
  );
}

export function PlanXp({
  item,
  overview,
}: {
  item: {
    title: string;
    itemType?: string;
    href?: string;
    subjectCode: string | null;
  };
  overview?: Overview;
}) {
  const [path, search] = (item.href ?? "").split("?");
  const kind =
    item.itemType ??
    (
      {
        "/modules": "lesson",
        "/flash-cards": "flashcards",
        "/mock-exams": "mock_exam",
      } as Record<string, string>
    )[path];
  const id = new URLSearchParams(search).get("lessonId");
  const title = item.title.replace(/^(Study Lesson|Flashcards): /, "");
  const roots =
    !id && overview && (kind === "lesson" || kind === "flashcards")
      ? buildRootProjectionIndex(overview.topics ?? [])
      : undefined;
  const matchesTopic = (row: { subjectId: string; subjectCode: string }) =>
    !item.subjectCode ||
    (roots?.bySubjectId.get(row.subjectId)?.code ?? row.subjectCode) ===
      item.subjectCode;
  const lesson = overview?.lessons.find((l) =>
    id ? l.id === id : l.title === title && matchesTopic(l),
  );
  const lessonId = id ?? lesson?.id;
  const cards =
    kind === "flashcards"
      ? overview?.flashcards.filter((card) =>
          lessonId
            ? card.sourceLessonId === lessonId
            : item.title.startsWith("Topic Flashcards: ") &&
              !card.sourceLessonId &&
              matchesTopic(card),
        )
      : undefined;
  return (
    <TaskXp
      kind={kind}
      id={kind === "lesson" ? lessonId : null}
      questionCount={lesson?.practiceQuestionCount}
      cards={cards}
    />
  );
}

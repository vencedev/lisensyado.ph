"use client";

import { TaskXp } from "@/components/profile/SeasonXp";
import gsap from "gsap";
import {
  ArrowLeftIcon,
  BadgeCheckIcon,
  BookOpenIcon,
} from "pulsoicon-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { MathText } from "@/components/content/MathText";
import { EmbeddedLessonReader } from "@/components/learning/EmbeddedLessonReader";
import { LessonPracticePanel } from "@/components/learning/LessonPracticePanel";
import { api } from "@/lib/api";
import type { components } from "@/lib/api.types";
import { THEMES } from "@/lib/theme";

type LessonDocumentSearchResult =
  components["schemas"]["LessonDocumentSearchResultDto"];

export type LessonViewItem = {
  id: string;
  subjectId: string;
  subjectCode: string;
  title: string;
  summary: string;
  bodyMarkdown: string | null;
  isFreePreview: boolean;
  estimatedMinutes?: number;
  practiceAttemptsCount?: number;
  practiceBestPercentage?: number;
  practicePerfected?: boolean;
  practiceQuestionCount?: number;
  locked: boolean;
  completed: boolean;
  materials?: Array<{
    id: string;
    title: string;
    type: "pdf" | "image" | "video";
    url: string;
    contentType: string | null;
  }>;
};

export type LessonTopicViewItem = {
  id: string;
  parentId: string | null;
  code: string;
  name: string;
  description: string;
  sortOrder: number;
  children: LessonTopicViewItem[];
};

function findTopic(
  topics: LessonTopicViewItem[],
  topicId: string | null,
): LessonTopicViewItem | null {
  if (!topicId) return null;
  const pending = [...topics];
  while (pending.length > 0) {
    const topic = pending.pop();
    if (!topic) continue;
    if (topic.id === topicId) return topic;
    pending.push(...topic.children);
  }
  return null;
}

function flattenTopics(topics: LessonTopicViewItem[]): LessonTopicViewItem[] {
  const flattened: LessonTopicViewItem[] = [];
  const pending = [...topics].reverse();
  while (pending.length > 0) {
    const topic = pending.pop();
    if (!topic) continue;
    flattened.push(topic);
    pending.push(...[...topic.children].reverse());
  }
  return flattened;
}

function findTopicPath(
  topics: LessonTopicViewItem[],
  topicId: string,
): LessonTopicViewItem[] {
  const pending = topics.map((topic) => ({ topic, path: [topic] }));
  while (pending.length > 0) {
    const current = pending.pop();
    if (!current) continue;
    if (current.topic.id === topicId) return current.path;
    pending.push(
      ...current.topic.children.map((topic) => ({
        topic,
        path: [...current.path, topic],
      })),
    );
  }
  return [];
}

function topicLessonIds(topic: LessonTopicViewItem): Set<string> {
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

function lessonEstimatedMinutes(lesson: LessonViewItem): number {
  return typeof lesson.estimatedMinutes === "number" &&
    lesson.estimatedMinutes > 0
    ? lesson.estimatedMinutes
    : 20;
}

function formatEstimatedMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins === 0 ? `${hours}h` : `${hours}h ${mins}m`;
}

function buildFallbackTopics(lessons: LessonViewItem[]): LessonTopicViewItem[] {
  const bySubject = new Map<string, LessonTopicViewItem>();
  for (const lesson of lessons) {
    const id = lesson.subjectId || lesson.subjectCode;
    if (!bySubject.has(id)) {
      bySubject.set(id, {
        id,
        parentId: null,
        code: lesson.subjectCode,
        name: lesson.subjectCode,
        description: "",
        sortOrder: bySubject.size,
        children: [],
      });
    }
  }
  return Array.from(bySubject.values());
}

function buildModulePath(
  topicRoots: LessonTopicViewItem[],
  topicId: string | null,
  lessonId?: string | null,
): string {
  if (!topicId) {
    return lessonId
      ? `/modules?lessonId=${encodeURIComponent(lessonId)}`
      : "/modules";
  }
  const path = findTopicPath(topicRoots, topicId);
  const segments =
    path.length > 0
      ? path.map((topic) => encodeURIComponent(topic.id))
      : [encodeURIComponent(topicId)];
  if (lessonId) {
    segments.push(encodeURIComponent(lessonId));
  }
  return `/modules/${segments.join("/")}`;
}

export function SubjectsLessonsView({
  lessons,
  topics,
  isPending,
  onComplete,
  previewMode = false,
  programId,
  initialLessonId,
  initialTopicId,
  redirectQueryToPath = false,
}: {
  lessons: LessonViewItem[];
  topics?: LessonTopicViewItem[];
  isPending: boolean;
  onComplete: (lessonId: string) => void;
  previewMode?: boolean;
  programId?: string;
  initialLessonId?: string | null;
  initialTopicId?: string | null;
  redirectQueryToPath?: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const theme = THEMES.light;
  const queryClient = useQueryClient();
  const containerRef = useRef<HTMLDivElement>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const lessonCardRef = useRef<HTMLDivElement>(null);
  const lastVisitedLessonRef = useRef<string | null>(null);
  const initialTopicRoots =
    topics && topics.length > 0 ? topics : buildFallbackTopics(lessons);
  const initialLesson = initialLessonId
    ? lessons.find((lesson) => lesson.id === initialLessonId) ?? null
    : null;
  const initialTopic = initialLesson
    ? findTopic(initialTopicRoots, initialLesson.subjectId) ??
      findTopic(initialTopicRoots, initialLesson.subjectCode)
    : findTopic(initialTopicRoots, initialTopicId ?? null);

  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(
    initialTopic?.id ?? null,
  );
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(
    initialLesson?.id ?? null,
  );
  const [searchText, setSearchText] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [submittedSearch, setSubmittedSearch] = useState("");
  const [searchTarget, setSearchTarget] = useState<{
    lessonId: string;
    blockId: string;
    query: string;
  } | null>(() => {
    const query = searchParams.get("highlight");
    const blockId = searchParams.get("block");
    return initialLesson && query && blockId
      ? { lessonId: initialLesson.id, blockId, query }
      : null;
  });

  useEffect(() => {
    const timeout = window.setTimeout(
      () => setDebouncedSearch(searchText.trim()),
      250,
    );
    return () => window.clearTimeout(timeout);
  }, [searchText]);

  const topicRoots =
    topics && topics.length > 0 ? topics : buildFallbackTopics(lessons);
  const flattenedTopics = useMemo(
    () => flattenTopics(topicRoots),
    [topicRoots],
  );
  const normalizedSearch = searchText.trim().toLowerCase();
  const matchingTopics = normalizedSearch
    ? flattenedTopics.filter((topic) =>
        `${topic.code} ${topic.name}`
          .toLowerCase()
          .includes(normalizedSearch),
      )
    : [];
  const matchingLessons = normalizedSearch
    ? lessons.filter((lesson) =>
        lesson.title.toLowerCase().includes(normalizedSearch),
      )
    : [];
  const documentSearch = useQuery({
    queryKey: ["learning", "program-search", programId, debouncedSearch],
    enabled: Boolean(programId && debouncedSearch.length >= 2),
    queryFn: async () => {
      if (!programId) return [];
      const result = await api.GET("/learning/programs/{programId}/search", {
        params: {
          path: { programId },
          query: { q: debouncedSearch },
        },
      });
      if (result.error) {
        throw new Error("Unable to search lesson content");
      }
      return result.data ?? [];
    },
  });
  const searchQuerySettled = debouncedSearch === searchText.trim();
  const documentResults: LessonDocumentSearchResult[] =
    searchQuerySettled ? documentSearch.data ?? [] : [];
  const selectedTopic = findTopic(topicRoots, selectedTopicId);
  const selectedPath = selectedTopic
    ? findTopicPath(topicRoots, selectedTopic.id)
    : [];
  const visibleTopics = selectedTopic
    ? selectedTopic.children
    : topicRoots;
  const topicLessons = selectedTopic
    ? lessons.filter(
        (lesson) =>
          (lesson.subjectId || lesson.subjectCode) === selectedTopic.id,
      )
    : [];
  const activeLesson =
    topicLessons.find((lesson) => lesson.id === selectedLessonId) ?? null;
  const activeLessonId = activeLesson?.id;
  const previousActiveLessonIdRef = useRef(activeLessonId);

  useEffect(() => {
    if (activeLessonId && previousActiveLessonIdRef.current !== activeLessonId) {
      window.scrollTo(0, 0);
    }
    previousActiveLessonIdRef.current = activeLessonId;
  }, [activeLessonId, initialLessonId]);

  useEffect(() => {
    if (previewMode || !activeLesson || lastVisitedLessonRef.current === activeLesson.id) {
      return;
    }
    lastVisitedLessonRef.current = activeLesson.id;
    let cancelled = false;
    void api
      .POST("/learning/lessons/{lessonId}/visit", {
        params: { path: { lessonId: activeLesson.id } },
      })
      .then((res) => {
        if (cancelled || res.error) return;
        if (programId) {
          void queryClient.invalidateQueries({
            queryKey: ["learning", "overview", programId],
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activeLesson, previewMode, programId, queryClient]);

  const plannerQuery = useQuery({
    queryKey: ["planner", programId],
    enabled: !previewMode && Boolean(programId),
    queryFn: async () => {
      const res = await api.GET("/planner/programs/{programId}", {
        params: { path: { programId: programId! } },
      });
      if (res.error || !res.data) return null;
      return res.data;
    },
  });
  const activeStudyMethod = plannerQuery.data?.setupCompleted
    ? plannerQuery.data.studyMethod
    : null;
  const activeStudyTechnique = plannerQuery.data?.setupCompleted
    ? plannerQuery.data.studyTechnique
    : null;
  const pomodoroFocusMinutes = plannerQuery.data?.pomodoroFocusMinutes ?? 25;

  const guidedLessonMinutes = (lesson: LessonViewItem) => {
    const base = lessonEstimatedMinutes(lesson);
    if (activeStudyTechnique !== "pomodoro") return base;
    const focus = Math.max(5, pomodoroFocusMinutes);
    return Math.max(1, Math.round(base / focus)) * focus;
  };

  const orderedLessons = useMemo(() => {
    const topicOrder = new Map<string, number>();
    const rootTopicIdBySubjectId = new Map<string, string>();
    const registerRoot = (topic: LessonTopicViewItem, rootId: string) => {
      rootTopicIdBySubjectId.set(topic.id, rootId);
      for (const child of topic.children) {
        registerRoot(child, rootId);
      }
    };
    for (const root of topicRoots) registerRoot(root, root.id);

    flattenedTopics.forEach((topic, index) => {
      topicOrder.set(topic.id, index);
    });

    const baseSorted = [...lessons].sort((a, b) => {
      const aOrder =
        topicOrder.get(a.subjectId || a.subjectCode) ?? Number.MAX_SAFE_INTEGER;
      const bOrder =
        topicOrder.get(b.subjectId || b.subjectCode) ?? Number.MAX_SAFE_INTEGER;
      return aOrder - bOrder;
    });

    if (activeStudyMethod !== "chop_suey") {
      // "Adobo" method (or default): finish all lessons in one parent topic before moving on
      return baseSorted;
    }

    // "Chop suey" method: take one lesson per parent topic at the same level, then cycle back
    const queuesByRoot = new Map<string, LessonViewItem[]>();
    const rootOrder: string[] = [];
    for (const lesson of baseSorted) {
      const key =
        rootTopicIdBySubjectId.get(lesson.subjectId || lesson.subjectCode) ??
        lesson.subjectCode;
      let queue = queuesByRoot.get(key);
      if (!queue) {
        queue = [];
        queuesByRoot.set(key, queue);
        rootOrder.push(key);
      }
      queue.push(lesson);
    }

    const interleaved: LessonViewItem[] = [];
    let round = 0;
    let remaining = true;
    while (remaining) {
      remaining = false;
      for (const key of rootOrder) {
        const item = queuesByRoot.get(key)?.[round];
        if (item) {
          interleaved.push(item);
          remaining = true;
        }
      }
      round += 1;
    }
    return interleaved;
  }, [activeStudyMethod, flattenedTopics, lessons, topicRoots]);

  const completedCount = useMemo(
    () => orderedLessons.filter((lesson) => lesson.completed).length,
    [orderedLessons],
  );
  const totalEstimatedMinutes = useMemo(
    () =>
      orderedLessons.reduce(
        (sum, lesson) => sum + lessonEstimatedMinutes(lesson),
        0,
      ),
    [orderedLessons],
  );
  const remainingEstimatedMinutes = useMemo(
    () =>
      orderedLessons
        .filter((lesson) => !lesson.completed)
        .reduce((sum, lesson) => sum + lessonEstimatedMinutes(lesson), 0),
    [orderedLessons],
  );
  const nextRecommendedLesson = useMemo(
    () =>
      orderedLessons.find((lesson) => !lesson.completed && !lesson.locked) ??
      null,
    [orderedLessons],
  );
  const activeLessonIndex = activeLesson
    ? orderedLessons.findIndex((lesson) => lesson.id === activeLesson.id)
    : -1;
  const previousGuidedLesson =
    activeLessonIndex > 0 ? orderedLessons[activeLessonIndex - 1] : null;
  const nextGuidedLesson =
    activeLessonIndex >= 0 && activeLessonIndex < orderedLessons.length - 1
      ? orderedLessons[activeLessonIndex + 1]
      : null;

  useEffect(() => {
    if (!redirectQueryToPath || previewMode || !initialLesson) return;
    router.replace(
      buildModulePath(
        topicRoots,
        initialTopic?.id ?? null,
        initialLesson.id,
      ),
    );
  }, [initialLesson, initialTopic, previewMode, redirectQueryToPath, router, topicRoots]);

  function navigateToTopic(topicId: string | null) {
    setSelectedTopicId(topicId);
    setSelectedLessonId(null);
    setSearchTarget(null);
    if (!previewMode) {
      router.push(buildModulePath(topicRoots, topicId));
    }
  }

  function openTopic(topic: LessonTopicViewItem) {
    navigateToTopic(topic.id);
  }

  function openLesson(lesson: LessonViewItem, match?: { blockId: string; query: string }) {
    const topic =
      findTopic(topicRoots, lesson.subjectId) ??
      findTopic(topicRoots, lesson.subjectCode);
    const nextTopicId = topic?.id ?? null;
    setSelectedTopicId(nextTopicId);
    setSelectedLessonId(lesson.id);
    setSearchTarget(match ? { lessonId: lesson.id, ...match } : null);
    if (!previewMode) {
      const path = buildModulePath(topicRoots, nextTopicId, lesson.id);
      if (match) {
        const params = new URLSearchParams({ block: match.blockId, highlight: match.query });
        router.push(path + (path.includes("?") ? "&" : "?") + params, { scroll: false });
      } else {
        router.push(path);
      }
    }
  }

  function submitSearch() {
    const query = searchText.trim();
    setSubmittedSearch(query);
    setDebouncedSearch(query);
  }

  const currentSearch = searchText.trim();
  const searchPanel = (
    <section aria-label="Search Topics and Lessons" className="space-y-3">
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          submitSearch();
        }}
      >
        <input
          type="search"
          aria-label="Search Topics, lessons, and content"
          placeholder="Search Topics, lesson titles, and content"
          value={searchText}
          onChange={(event) => {
            setSearchText(event.target.value);
            setSubmittedSearch("");
            setSearchTarget(null);
          }}
          className="min-h-11 min-w-0 flex-1 rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2.5 font-sans text-sm text-ink sm:text-base"
        />
        <div className="flex shrink-0 gap-2">
          <button
            type="submit"
            className="min-h-11 rounded-xl bg-accent px-4 py-2 font-display text-sm font-bold text-white"
          >
            Search
          </button>
          {currentSearch && (
            <button
              type="button"
              onClick={() => {
                setSearchText("");
                setSubmittedSearch("");
                setDebouncedSearch("");
              }}
              className="min-h-11 rounded-xl border border-[var(--border-subtle)] px-3 py-2 font-display text-sm font-semibold text-ink-secondary"
            >
              Clear
            </button>
          )}
        </div>
      </form>

      {(submittedSearch || currentSearch) && (
        <div
          role="region"
          aria-label={submittedSearch ? "Search results" : "Search suggestions"}
          aria-live="polite"
          className="space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-canvas p-3"
        >
          <p className="text-xs font-semibold text-ink-secondary">
            {submittedSearch ? "Search results" : "Suggestions"} for “
            {submittedSearch || currentSearch}”
          </p>
          {currentSearch.length >= 2 &&
            (!searchQuerySettled || documentSearch.isFetching) && (
            <p className="text-xs text-ink-muted">Searching lesson content...</p>
          )}
          {searchQuerySettled && documentSearch.isError && (
            <p role="alert" className="text-xs text-red-700">
              Unable to search lesson content. Please try again.
            </p>
          )}
          {matchingTopics.map((topic) => (
            <button
              key={`topic-${topic.id}`}
              type="button"
              aria-label={`Topic result: ${topic.code}, ${topic.name}`}
              onClick={() => {
                openTopic(topic);
                setSubmittedSearch(currentSearch);
              }}
              className="block w-full rounded-lg px-2 py-2 text-left text-xs hover:bg-surface-soft"
            >
              <span className="font-bold text-accent">Topic · {topic.code} · </span>
              <span className="ml-2 font-semibold text-ink">
                <MathText text={topic.name} />
              </span>
            </button>
          ))}
          {matchingLessons.map((lesson) => (
            <button
              key={`lesson-${lesson.id}`}
              type="button"
              aria-label={`Lesson result: ${lesson.subjectCode}, ${lesson.title}`}
              onClick={() => {
                openLesson(lesson);
                setSubmittedSearch(currentSearch);
              }}
              className="block w-full rounded-lg px-2 py-2 text-left text-xs hover:bg-surface-soft"
            >
              <span className="font-bold text-accent">Lesson · {lesson.subjectCode} · </span>
              <span className="ml-2 font-semibold text-ink">
                <MathText text={lesson.title} />
              </span>
            </button>
          ))}
          {documentResults.map((result, index) => {
            const lesson = lessons.find((item) => item.id === result.lessonId);
            return (
              <button
                key={`${result.lessonId}-${result.blockId || "block"}-${index}`}
                type="button"
                aria-label={`Content result: ${result.subjectCode}, ${result.title}`}
                onClick={() => {
                  if (lesson) {
                    openLesson(lesson, {
                      blockId: result.blockId,
                      query: currentSearch,
                    });
                  }
                  setSubmittedSearch(currentSearch);
                }}
                disabled={!lesson}
                className="block w-full rounded-lg px-2 py-2 text-left text-xs hover:bg-surface-soft disabled:opacity-50"
              >
                <span className="font-bold text-accent">
                  Content · {result.subjectCode} ·
                </span>
                <span className="ml-2 font-semibold text-ink">
                  <MathText text={result.title} />
                </span>
                <span className="mt-1 block text-ink-muted">
                  <MathText text={result.excerpt} />
                </span>
              </button>
            );
          })}
          {currentSearch.length >= 2 &&
            searchQuerySettled &&
            !documentSearch.isFetching &&
            !documentSearch.isError &&
            matchingTopics.length === 0 &&
            matchingLessons.length === 0 &&
            documentResults.length === 0 && (
              <p className="px-2 py-1 text-xs text-ink-muted">
                No matching Topics, lessons, or content.
              </p>
            )}
          {currentSearch.length < 2 &&
            matchingTopics.length === 0 &&
            matchingLessons.length === 0 && (
              <p className="px-2 py-1 text-xs text-ink-muted">
                Keep typing to see suggestions.
              </p>
            )}
        </div>
      )}
    </section>
  );

  // Stage 1: Coverage cards entrance + animated progress bar fills.
  useEffect(() => {
    if (selectedTopicId !== null || visibleTopics.length === 0) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        ".coverage-card",
        { opacity: 0, y: 16, scale: 0.97 },
        {
          opacity: 1,
          y: 0,
          scale: 1,
          duration: 0.46,
          stagger: 0.08,
          ease: "back.out(1.2)",
          clearProps: "transform",
        },
      );
      gsap.from(".coverage-bar-fill", {
        width: 0,
        duration: 0.72,
        stagger: 0.08,
        ease: "power2.out",
        delay: 0.14,
      });
    }, containerRef);
    return () => ctx.revert();
  }, [selectedTopicId, visibleTopics.length]);

  // Stage 2: Focused subject workspace transition.
  useEffect(() => {
    if (selectedTopicId === null || !workspaceRef.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    gsap.fromTo(
      workspaceRef.current,
      { opacity: 0.35, y: 12, scale: 0.985 },
      {
        opacity: 1,
        y: 0,
        scale: 1,
        duration: 0.42,
        ease: "back.out(1.18)",
        clearProps: "transform",
      },
    );
  }, [selectedTopicId]);

  // Active lesson card settle (and scroll into view when opened via ?lessonId=...).
  useEffect(() => {
    if (!activeLessonId || !lessonCardRef.current) return;
    if (initialLessonId && activeLessonId === initialLessonId) {
      lessonCardRef.current.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
        block: "start",
      });
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    gsap.fromTo(
      lessonCardRef.current,
      { opacity: 0.45, y: 10, scale: 0.988 },
      {
        opacity: 1,
        y: 0,
        scale: 1,
        duration: 0.38,
        ease: "back.out(1.2)",
        clearProps: "transform",
      },
    );
  }, [activeLessonId, initialLessonId]);

  function onCardMove(e: MouseEvent<HTMLButtonElement>) {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    gsap.to(e.currentTarget, {
      rotateY: nx * 5.5,
      rotateX: -ny * 4.5,
      y: -4,
      transformPerspective: 950,
      duration: 0.32,
      ease: "power2.out",
      overwrite: "auto",
    });
  }

  function onCardLeave(e: MouseEvent<HTMLButtonElement>) {
    gsap.to(e.currentTarget, {
      rotateY: 0,
      rotateX: 0,
      y: 0,
      duration: 0.42,
      ease: "power3.out",
      overwrite: "auto",
    });
  }

  if (topicRoots.length === 0) {
    return (
      <div className="mt-6 space-y-4">
        {searchPanel}
        <p className="text-sm text-ink-secondary">
          No Topics or lessons have been published for this Program yet.
        </p>
      </div>
    );
  }

  const topicCards = visibleTopics.map((topic) => {
    const subtreeIds = topicLessonIds(topic);
    const topicLessonsInTree = lessons.filter((lesson) =>
      subtreeIds.has(lesson.subjectId || lesson.subjectCode),
    );
    const done = topicLessonsInTree.filter((lesson) => lesson.completed).length;
    const topicTotalMinutes = topicLessonsInTree.reduce(
      (sum, lesson) => sum + lessonEstimatedMinutes(lesson),
      0,
    );
    const topicRemainingMinutes = topicLessonsInTree
      .filter((lesson) => !lesson.completed)
      .reduce((sum, lesson) => sum + lessonEstimatedMinutes(lesson), 0);
    const isNextRecommendedTopic =
      !previewMode &&
      nextRecommendedLesson !== null &&
      subtreeIds.has(
        nextRecommendedLesson.subjectId || nextRecommendedLesson.subjectCode,
      );
    const pct =
      topicLessonsInTree.length > 0
        ? Math.round((done / topicLessonsInTree.length) * 100)
        : 0;
    return (
      <button
        key={topic.id}
        type="button"
        onClick={() => navigateToTopic(topic.id)}
        onMouseMove={onCardMove}
        onMouseLeave={onCardLeave}
        style={{
          backgroundColor: theme.sidebar,
          borderColor: isNextRecommendedTopic ? theme.accent : theme.border,
          boxShadow: theme.shadow,
        }}
        className="coverage-card rounded-[26px] border p-6 text-left flex flex-col justify-between gap-4 cursor-pointer will-change-transform"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span
              className="rounded-full px-3 py-1 text-xs font-extrabold"
              style={{
                backgroundColor: theme.surfaceSoft,
                color: theme.accent,
              }}
            >
              {topic.code}
            </span>
            {isNextRecommendedTopic && (
              <span className="rounded-full bg-accent px-2.5 py-0.5 text-[10px] font-bold text-white">
                Up Next
              </span>
            )}
          </div>
          <span className="text-xs font-bold text-ink-muted">
            {topic.children.length} subtopics
          </span>
        </div>

        <div>
          <h3 className="text-base font-bold text-ink">{topic.name}</h3>
          {topic.description && (
            <p className="mt-1 text-xs text-ink-secondary line-clamp-2">
              <MathText text={topic.description} />
            </p>
          )}
          <p className="mt-1 text-[11px] text-ink-muted">
            {topicLessonsInTree.length} lesson
            {topicLessonsInTree.length === 1 ? "" : "s"}
            {topicTotalMinutes > 0 && (
              <>
                {" · "}
                {topicRemainingMinutes > 0
                  ? `${formatEstimatedMinutes(topicRemainingMinutes)} left`
                  : "Completed"}
                {" · "}
                {formatEstimatedMinutes(topicTotalMinutes)} total
              </>
            )}
          </p>
        </div>

        <div className="space-y-1.5">
          <div className="flex justify-between text-[11px] font-bold">
            <span className="text-ink-muted">Completion</span>
            <span className="text-accent">{pct}%</span>
          </div>
          <div
            className="h-2 w-full rounded-full overflow-hidden"
            style={{ backgroundColor: theme.surfaceSoft }}
          >
            <div
              className="coverage-bar-fill h-full rounded-full"
              style={{
                width: `${pct}%`,
                background:
                  "linear-gradient(90deg, #3E5F44 0%, #5E936C 100%)",
              }}
            />
          </div>
        </div>
      </button>
    );
  });

  const lessonCards = topicLessons.map((lesson, index) => {
    const isSelected = selectedLessonId === lesson.id;
    const estMinutes = lessonEstimatedMinutes(lesson);
    const isUpNext =
      !previewMode && nextRecommendedLesson?.id === lesson.id;
    return (
      <button
        key={lesson.id}
        type="button"
        aria-pressed={isSelected}
        onClick={() => openLesson(lesson)}
        onMouseMove={onCardMove}
        onMouseLeave={onCardLeave}
        style={{
          backgroundColor: isSelected ? theme.surfaceSoft : theme.sidebar,
          borderColor: isSelected || isUpNext ? theme.accent : theme.border,
          boxShadow: theme.shadow,
        }}
        className="coverage-card flex min-h-40 flex-col justify-between gap-3 rounded-2xl border p-5 text-left cursor-pointer will-change-transform"
      >
        <div className="flex items-center justify-between gap-2 w-full">
          <span className="text-[11px] font-bold text-accent">
            Step {index + 1} · {lesson.subjectCode}
          </span>
          <div className="flex items-center gap-1.5">
            <span
              className="rounded-full px-2.5 py-0.5 text-[11px] font-bold"
              style={{
                backgroundColor: theme.surfaceSoft,
                color: theme.textSecondary,
              }}
            >
              ~{formatEstimatedMinutes(estMinutes)}
            </span>
            {!lesson.locked && <TaskXp kind="lesson" id={lesson.id} questionCount={lesson.practiceQuestionCount} />}
            {lesson.completed ? (
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                Done
              </span>
            ) : isUpNext ? (
              <span className="rounded-full bg-accent px-2 py-0.5 text-[10px] font-bold text-white">
                Up Next
              </span>
            ) : lesson.locked ? (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                Locked
              </span>
            ) : null}
          </div>
        </div>
        <div>
          <h3 className="text-base font-bold text-ink">{lesson.title}</h3>
          {lesson.summary && (
            <p className="mt-1 text-xs text-ink-secondary line-clamp-2">
              <MathText text={lesson.summary} />
            </p>
          )}
        </div>
        <div className="text-[11px] font-semibold text-ink-muted">
          {lesson.locked
            ? "Subscription required"
            : lesson.isFreePreview
              ? "Free preview"
              : "Subscription"}
        </div>
      </button>
    );
  });

  if (selectedTopic === null) {
    return (
      <div ref={containerRef} className="mt-6 space-y-5">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <p
              className="text-[11px] font-extrabold uppercase tracking-wider flex items-center gap-1.5"
              style={{ color: theme.accentSoft }}
            >
              <BookOpenIcon size={14} />
              <span>Topic Coverage • Guided Study</span>
            </p>
            <h2 className="mt-1 text-2xl font-bold tracking-tight">
              Subjects &amp; Lessons
            </h2>
          </div>
          {orderedLessons.length > 0 && (
            <div className="flex items-center gap-2 text-xs font-semibold text-ink-secondary">
              <span
                className="rounded-full px-3 py-1"
                style={{ backgroundColor: theme.surfaceSoft }}
              >
                {completedCount}/{orderedLessons.length} lessons completed
              </span>
              <span
                className="rounded-full px-3 py-1"
                style={{ backgroundColor: theme.surfaceSoft }}
              >
                {remainingEstimatedMinutes > 0
                  ? `~${formatEstimatedMinutes(remainingEstimatedMinutes)} remaining`
                  : "All lessons completed"}
                {" · "}
                {formatEstimatedMinutes(totalEstimatedMinutes)} total
              </span>
            </div>
          )}
        </div>

        {!previewMode && orderedLessons.length > 0 && (
          <section
            aria-label="Guided learning path"
            className="rounded-[24px] border p-5 flex flex-wrap items-center justify-between gap-4"
            style={{
              backgroundColor: theme.surfaceSoft,
              borderColor: theme.border,
            }}
          >
            {nextRecommendedLesson ? (
              <>
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="rounded-full bg-accent px-2.5 py-0.5 text-[11px] font-bold text-white">
                      {completedCount > 0 ? "Up Next" : "Start Here"}
                    </span>
                    <span className="text-xs font-bold text-accent">
                      {nextRecommendedLesson.subjectCode}
                    </span>
                    <span className="text-xs font-semibold text-ink-secondary">
                      · ~
                      {formatEstimatedMinutes(
                        guidedLessonMinutes(nextRecommendedLesson),
                      )}{" "}
                      estimated
                    </span>
                    {activeStudyMethod && (
                      <span className="rounded-full border border-accent/30 bg-surface px-2 py-0.5 text-[10px] font-bold text-accent">
                        {activeStudyMethod === "chop_suey"
                          ? "\"Chop suey\""
                          : "\"Adobo\""}
                        {activeStudyTechnique === "pomodoro"
                          ? ` · Pomodoro (${pomodoroFocusMinutes}m)`
                          : " · Normal"}
                      </span>
                    )}
                  </div>
                  <h3 className="text-base font-bold text-ink">
                    <MathText text={nextRecommendedLesson.title} />
                  </h3>
                  {nextRecommendedLesson.summary && (
                    <p className="text-xs text-ink-secondary line-clamp-1">
                      <MathText text={nextRecommendedLesson.summary} />
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => openLesson(nextRecommendedLesson)}
                  className="rounded-xl bg-accent px-4 py-2.5 text-xs font-bold text-white hover:opacity-95 cursor-pointer"
                >
                  {completedCount > 0
                    ? "Continue Guided Lesson →"
                    : "Start First Lesson →"}
                </button>
              </>
            ) : (
              <div className="space-y-1">
                <p className="text-xs font-bold uppercase tracking-wider text-accent">
                  Guided Path Complete
                </p>
                <p className="text-sm font-semibold text-ink">
                  You have completed all unlocked lessons in this program.
                </p>
              </div>
            )}
          </section>
        )}

        {searchPanel}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {topicCards}
        </div>
      </div>
    );
  }

  const backLabel = activeLesson
    ? `Back to ${selectedTopic.name}`
    : selectedTopic.parentId
      ? `Back to ${findTopic(topicRoots, selectedTopic.parentId)?.name ?? "parent Topic"}`
      : "Back to Topics";

  return (
    <div ref={workspaceRef} className="mt-6 space-y-5">
      {searchPanel}
      <div className="flex min-w-0 flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex w-full min-w-0 flex-col items-start gap-2 sm:w-auto sm:flex-row sm:items-center sm:gap-3">
          <button
            type="button"
            onClick={() => {
              if (activeLesson) {
                navigateToTopic(selectedTopic.id);
                return;
              }
              navigateToTopic(selectedTopic.parentId);
            }}
            aria-label={backLabel}
            className="inline-flex min-h-11 max-w-full shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2 font-display text-sm font-semibold cursor-pointer sm:min-h-0 sm:py-1.5 sm:text-xs"
            style={{ borderColor: theme.border, color: theme.textSecondary }}
          >
            <ArrowLeftIcon size={14} />
            <span className="sm:hidden">Back</span>
            <span className="hidden sm:inline">{backLabel}</span>
          </button>
          <nav
            aria-label="Topic breadcrumb"
            className="flex w-full min-w-0 flex-wrap items-center gap-x-1 gap-y-1 font-display text-sm sm:w-auto sm:text-xs"
          >
            <button
              type="button"
              onClick={() => navigateToTopic(null)}
              className="font-semibold text-ink-secondary hover:text-accent cursor-pointer"
            >
              Topics
            </button>
            {selectedPath.map((topic, index) => (
              <span key={topic.id} className="flex min-w-0 items-center gap-1">
                <span aria-hidden="true" className="text-ink-muted">
                  /
                </span>
                <button
                  type="button"
                  aria-current={
                    !activeLesson && index === selectedPath.length - 1
                      ? "page"
                      : undefined
                  }
                  onClick={() => navigateToTopic(topic.id)}
                  className="min-w-0 break-words text-left font-semibold text-ink-secondary hover:text-accent cursor-pointer"
                >
                  {topic.name}
                </button>
              </span>
            ))}
            {activeLesson && (
              <span className="flex min-w-0 items-center gap-1">
                <span aria-hidden="true" className="text-ink-muted">
                  /
                </span>
                <span
                  aria-current="page"
                  className="min-w-0 break-words font-bold text-ink"
                >
                  <MathText text={activeLesson.title} />
                </span>
              </span>
            )}
          </nav>
        </div>
        <span
          className="self-start rounded-full px-3 py-1 font-display text-xs font-extrabold sm:self-auto"
          style={{ backgroundColor: theme.surfaceSoft, color: theme.accent }}
        >
          {selectedTopic.code} • {topicLessons.length} Lesson
          {topicLessons.length === 1 ? "" : "s"}
        </span>
      </div>

      {activeLesson ? (
        <div className="grid grid-cols-1 items-start gap-5">
          <article
            ref={lessonCardRef}
            style={{ borderColor: theme.border }}
            className="min-w-0 space-y-3 rounded-none border-0 bg-transparent p-0 shadow-none sm:space-y-4 sm:rounded-[24px] sm:border sm:bg-[var(--bg-surface)] sm:p-6 sm:shadow-[var(--shadow-panel)]"
          >
            <div className="flex flex-wrap items-start justify-between gap-2 sm:gap-3">
              <div>
                <span className="text-xs font-bold text-accent">
                  {activeLesson.subjectCode}
                  {activeLesson.locked
                    ? " · Locked"
                    : activeLesson.isFreePreview
                      ? " · Free Preview"
                      : " · Subscription"}
                  {" · ~"}
                  {formatEstimatedMinutes(lessonEstimatedMinutes(activeLesson))}
                  {" estimated"}
                </span>
                <h3 className="mt-1 text-lg font-extrabold text-ink sm:text-xl">
                  <MathText text={activeLesson.title} />
                </h3>
                <p className="mt-1 text-xs text-ink-secondary">
                  <MathText text={activeLesson.summary} />
                </p>
              </div>
              {!previewMode && !activeLesson.locked && (
                <TaskXp kind="lesson" id={activeLesson.id} questionCount={activeLesson.practiceQuestionCount} />
              )}
              {!previewMode && !activeLesson.locked && (
                <button
                  type="button"
                  disabled={activeLesson.completed || isPending}
                  onClick={() => onComplete(activeLesson.id)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3.5 py-2 text-xs font-bold text-white disabled:opacity-60 cursor-pointer"
                >
                  <BadgeCheckIcon size={14} />
                  <span>
                    {activeLesson.completed ? "Completed" : "Mark complete"}
                  </span>
                </button>
              )}
            </div>

            {activeLesson.bodyMarkdown ? (
              <div
                className="rounded-2xl p-3 text-sm leading-relaxed text-ink sm:p-4"
                style={{
                  backgroundColor: theme.surfaceSoft,
                  border: `1px solid ${theme.border}`,
                }}
              >
                <MathText text={activeLesson.bodyMarkdown} />
              </div>
            ) : (
              <p className="text-xs italic text-ink-muted">
                Active subscription required to unlock full lesson.
              </p>
            )}

            {!activeLesson.locked && programId && (
              <section aria-label="Embedded lesson document" className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-bold text-ink">Lesson reader</h4>
                  {!previewMode && (
                    <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
                      <Link
                        href={`/practice?lessonId=${encodeURIComponent(activeLesson.id)}`}
                        className="w-full rounded-xl border border-accent px-3 py-2 text-center text-xs font-bold text-accent hover:bg-surface-soft sm:w-auto"
                      >
                        Go to questions
                      </Link>
                      <Link
                        href={`/flash-cards?lessonId=${encodeURIComponent(activeLesson.id)}&programId=${encodeURIComponent(programId)}`}
                        className="w-full rounded-xl border border-accent px-3 py-2 text-center text-xs font-bold text-accent hover:bg-surface-soft sm:w-auto"
                      >
                        Go to flashcards
                      </Link>
                    </div>
                  )}
                </div>
                <EmbeddedLessonReader
                  lessonId={activeLesson.id}
                  programId={programId}
                  searchTarget={searchTarget}
                  authoringPreview={previewMode}
                />
              </section>
            )}

            {!previewMode && !activeLesson.locked && (
              <LessonPracticePanel
                lessonId={activeLesson.id}
                programId={programId}
              />
            )}

            {!previewMode && (previousGuidedLesson || nextGuidedLesson) && (
              <nav
                aria-label="Guided lesson navigation"
                className="flex flex-wrap items-center justify-between gap-3 border-t pt-4"
                style={{ borderColor: theme.border }}
              >
                {previousGuidedLesson ? (
                  <button
                    type="button"
                    onClick={() => openLesson(previousGuidedLesson)}
                    className="rounded-xl border px-3.5 py-2 text-xs font-semibold text-ink-secondary hover:text-ink cursor-pointer"
                    style={{ borderColor: theme.border }}
                  >
                    ← Previous: {previousGuidedLesson.title}
                  </button>
                ) : (
                  <span />
                )}
                {nextGuidedLesson && (
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => {
                      if (!activeLesson.completed && !activeLesson.locked) {
                        onComplete(activeLesson.id);
                      }
                      openLesson(nextGuidedLesson);
                    }}
                    className="rounded-xl bg-accent px-4 py-2 text-xs font-bold text-white hover:opacity-95 disabled:opacity-60 cursor-pointer"
                  >
                    {activeLesson.completed || activeLesson.locked
                      ? `Next: ${nextGuidedLesson.title} (~${formatEstimatedMinutes(guidedLessonMinutes(nextGuidedLesson))}) →`
                      : `Complete & Next: ${nextGuidedLesson.title} (~${formatEstimatedMinutes(guidedLessonMinutes(nextGuidedLesson))}) →`}
                  </button>
                )}
              </nav>
            )}
          </article>
        </div>
      ) : topicCards.length + lessonCards.length > 0 ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {topicCards}
          {lessonCards}
        </div>
      ) : (
        <p className="rounded-2xl border border-dashed border-[var(--border-subtle)] p-4 text-sm text-ink-secondary">
          No lessons or child Topics in this Topic yet.
        </p>
      )}
    </div>
  );
}

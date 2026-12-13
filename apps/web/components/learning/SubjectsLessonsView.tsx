"use client";

import gsap from "gsap";
import {
  ArrowLeftIcon,
  BadgeCheckIcon,
  BookOpenIcon,
} from "pulsoicon-react";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { MathText } from "@/components/content/MathText";
import { EmbeddedLessonReader } from "@/components/learning/EmbeddedLessonReader";
import { THEMES } from "@/lib/theme";

export type LessonViewItem = {
  id: string;
  subjectId: string;
  subjectCode: string;
  title: string;
  summary: string;
  bodyMarkdown: string | null;
  isFreePreview: boolean;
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

export function SubjectsLessonsView({
  lessons,
  topics,
  isPending,
  onComplete,
  previewMode = false,
  programId,
}: {
  lessons: LessonViewItem[];
  topics?: LessonTopicViewItem[];
  isPending: boolean;
  onComplete: (lessonId: string) => void;
  previewMode?: boolean;
  programId?: string;
}) {
  const theme = THEMES.light;
  const containerRef = useRef<HTMLDivElement>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const lessonCardRef = useRef<HTMLDivElement>(null);

  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(null);
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(null);

  const topicRoots =
    topics && topics.length > 0 ? topics : buildFallbackTopics(lessons);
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

  // Active lesson card settle.
  useEffect(() => {
    if (!activeLessonId || !lessonCardRef.current) return;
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
  }, [activeLessonId]);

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
      <p className="mt-6 text-sm text-ink-secondary">
        No Topics or lessons have been published for this Program yet.
      </p>
    );
  }

  const topicCards = visibleTopics.map((topic) => {
    const subtreeIds = topicLessonIds(topic);
    const topicLessonsInTree = lessons.filter((lesson) =>
      subtreeIds.has(lesson.subjectId || lesson.subjectCode),
    );
    const done = topicLessonsInTree.filter((lesson) => lesson.completed).length;
    const pct =
      topicLessonsInTree.length > 0
        ? Math.round((done / topicLessonsInTree.length) * 100)
        : 0;
    return (
      <button
        key={topic.id}
        type="button"
        onClick={() => {
          setSelectedTopicId(topic.id);
          setSelectedLessonId(null);
        }}
        onMouseMove={onCardMove}
        onMouseLeave={onCardLeave}
        style={{
          backgroundColor: theme.sidebar,
          borderColor: theme.border,
          boxShadow: theme.shadow,
        }}
        className="coverage-card rounded-[26px] border p-6 text-left flex flex-col justify-between gap-4 cursor-pointer will-change-transform"
      >
        <div className="flex items-center justify-between gap-2">
          <span
            className="rounded-full px-3 py-1 text-xs font-extrabold"
            style={{
              backgroundColor: theme.surfaceSoft,
              color: theme.accent,
            }}
          >
            {topic.code}
          </span>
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
            {topicLessonsInTree.length === 1 ? "" : "s"} in this branch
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

  const lessonCards = topicLessons.map((lesson) => {
    const isSelected = selectedLessonId === lesson.id;
    return (
      <button
        key={lesson.id}
        type="button"
        aria-pressed={isSelected}
        onClick={() => setSelectedLessonId(lesson.id)}
        onMouseMove={onCardMove}
        onMouseLeave={onCardLeave}
        style={{
          backgroundColor: isSelected ? theme.surfaceSoft : theme.sidebar,
          borderColor: isSelected ? theme.accent : theme.border,
          boxShadow: theme.shadow,
        }}
        className="coverage-card flex min-h-36 flex-col items-center justify-center gap-1 rounded-2xl border p-4 pt-8 text-center cursor-pointer will-change-transform"
      >
        <span className="text-[11px] font-bold text-accent">
          {lesson.subjectCode}
          {lesson.locked
            ? " · LOCKED"
            : lesson.isFreePreview
              ? " · FREE PREVIEW"
              : " · SUBSCRIPTION"}
        </span>
        <h3 className="text-base font-bold text-ink">{lesson.title}</h3>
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
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {topicCards}
        </div>
      </div>
    );
  }

  return (
    <div ref={workspaceRef} className="mt-6 space-y-5">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (activeLesson) {
                setSelectedLessonId(null);
                return;
              }
              const parentId = selectedTopic.parentId;
              setSelectedTopicId(parentId);
              setSelectedLessonId(null);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer"
            style={{ borderColor: theme.border, color: theme.textSecondary }}
          >
            <ArrowLeftIcon size={14} />
            <span>
              {activeLesson
                ? `Back to ${selectedTopic.name}`
                : selectedTopic.parentId
                  ? `Back to ${findTopic(topicRoots, selectedTopic.parentId)?.name ?? "parent Topic"}`
                  : "Back to Topics"}
            </span>
          </button>
          <nav aria-label="Topic breadcrumb" className="flex items-center gap-1">
            {selectedPath.map((topic, index) => (
              <span key={topic.id} className="flex items-center gap-1">
                {index > 0 && (
                  <span aria-hidden="true" className="text-ink-muted">
                    /
                  </span>
                )}
                <button
                  type="button"
                  aria-current={index === selectedPath.length - 1 ? "page" : undefined}
                  onClick={() => {
                    setSelectedTopicId(topic.id);
                    setSelectedLessonId(null);
                  }}
                  className="text-xs font-semibold text-ink-secondary hover:text-accent"
                >
                  {topic.name}
                </button>
              </span>
            ))}
          </nav>
        </div>
        <span
          className="rounded-full px-3 py-1 text-xs font-extrabold"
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
                </span>
                <h3 className="mt-1 text-lg font-extrabold text-ink sm:text-xl">
                  <MathText text={activeLesson.title} />
                </h3>
                <p className="mt-1 text-xs text-ink-secondary">
                  <MathText text={activeLesson.summary} />
                </p>
              </div>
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
                <h4 className="text-sm font-bold text-ink">Lesson reader</h4>
                <EmbeddedLessonReader
                  lessonId={activeLesson.id}
                  programId={programId}
                  authoringPreview={previewMode}
                />
              </section>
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

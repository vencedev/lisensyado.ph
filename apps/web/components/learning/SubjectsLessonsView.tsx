"use client";

import gsap from "gsap";
import {
  ArrowLeftIcon,
  BadgeCheckIcon,
  BookOpenIcon,
  LockIcon,
} from "pulsoicon-react";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { MathText } from "@/components/content/MathText";
import { LessonMaterialPreview } from "@/components/learning/LessonMaterialPreview";
import { THEMES } from "@/lib/theme";

export type LessonViewItem = {
  id: string;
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

export function SubjectsLessonsView({
  lessons,
  isPending,
  onComplete,
  previewMode = false,
}: {
  lessons: LessonViewItem[];
  isPending: boolean;
  onComplete: (lessonId: string) => void;
  previewMode?: boolean;
}) {
  const theme = THEMES.light;
  const containerRef = useRef<HTMLDivElement>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const lessonCardRef = useRef<HTMLDivElement>(null);

  const [selectedSubject, setSelectedSubject] = useState<string | null>(null);
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(null);

  const subjectCodes = Array.from(new Set(lessons.map((l) => l.subjectCode)));
  const subjectLessons = selectedSubject
    ? lessons.filter((l) => l.subjectCode === selectedSubject)
    : [];
  const activeLesson =
    subjectLessons.find((l) => l.id === selectedLessonId) ?? subjectLessons[0];

  // Stage 1: Coverage cards entrance + animated progress bar fills.
  useEffect(() => {
    if (selectedSubject !== null || subjectCodes.length === 0) return;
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
  }, [selectedSubject, subjectCodes.length]);

  // Stage 2: Focused subject workspace transition.
  useEffect(() => {
    if (selectedSubject === null || !workspaceRef.current) return;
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
  }, [selectedSubject]);

  // Active lesson card settle.
  useEffect(() => {
    if (!activeLesson || !lessonCardRef.current) return;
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
  }, [activeLesson?.id]);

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

  if (lessons.length === 0) {
    return (
      <p className="mt-6 text-sm text-ink-secondary">
        No lessons published for this program yet.
      </p>
    );
  }

  if (selectedSubject === null) {
    return (
      <div ref={containerRef} className="mt-6 space-y-5">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <p
              className="text-[11px] font-extrabold uppercase tracking-wider flex items-center gap-1.5"
              style={{ color: theme.accentSoft }}
            >
              <BookOpenIcon size={14} />
              <span>Subject Coverage • Guided Study</span>
            </p>
            <h2 className="mt-1 text-2xl font-bold tracking-tight">
              Subjects &amp; Lessons
            </h2>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {subjectCodes.map((code) => {
            const list = lessons.filter((l) => l.subjectCode === code);
            const done = list.filter((l) => l.completed).length;
            const pct =
              list.length > 0 ? Math.round((done / list.length) * 100) : 0;
            return (
              <button
                key={code}
                type="button"
                onClick={() => {
                  setSelectedSubject(code);
                  setSelectedLessonId(list[0]?.id ?? null);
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
                    {code}
                  </span>
                  <span className="text-xs font-bold text-ink-muted">
                    {done}/{list.length} lessons
                  </span>
                </div>

                <div>
                  <h3 className="text-base font-bold text-ink">
                    {list[0]?.title ?? code}
                  </h3>
                  <p className="mt-1 text-xs text-ink-secondary line-clamp-2">
                    <MathText text={list[0]?.summary ?? ""} />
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
          })}
        </div>
      </div>
    );
  }

  return (
    <div ref={workspaceRef} className="mt-6 space-y-5">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <button
          type="button"
          onClick={() => setSelectedSubject(null)}
          className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer"
          style={{ borderColor: theme.border, color: theme.textSecondary }}
        >
          <ArrowLeftIcon size={14} />
          <span>Back to Subjects</span>
        </button>
        <span
          className="rounded-full px-3 py-1 text-xs font-extrabold"
          style={{ backgroundColor: theme.surfaceSoft, color: theme.accent }}
        >
          {selectedSubject} • {subjectLessons.length} Lesson
          {subjectLessons.length === 1 ? "" : "s"}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[280px_minmax(0,1fr)] items-start">
        <div className="space-y-2">
          {subjectLessons.map((lesson) => {
            const active = activeLesson?.id === lesson.id;
            return (
              <button
                key={lesson.id}
                type="button"
                onClick={() => setSelectedLessonId(lesson.id)}
                style={{
                  backgroundColor: active ? theme.surfaceSoft : theme.sidebar,
                  borderColor: active ? theme.accent : theme.border,
                }}
                className="w-full rounded-2xl border p-3.5 text-left text-xs space-y-1 cursor-pointer transition"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="min-w-0 flex-1 font-bold text-ink truncate">
                    <MathText text={lesson.title} />
                  </span>
                  {lesson.locked ? (
                    <LockIcon size={13} className="shrink-0 text-ink-muted" />
                  ) : lesson.completed ? (
                    <BadgeCheckIcon
                      size={14}
                      className="shrink-0 text-accent"
                    />
                  ) : null}
                </div>
                <div className="text-[11px] text-ink-muted">
                  {lesson.isFreePreview ? "Free Preview" : "Subscription"}
                </div>
              </button>
            );
          })}
        </div>

        {activeLesson && (
          <article
            ref={lessonCardRef}
            style={{
              backgroundColor: theme.sidebar,
              borderColor: theme.border,
              boxShadow: theme.shadow,
            }}
            className="min-w-0 rounded-[24px] border p-6 space-y-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <span className="text-xs font-bold text-accent">
                  {activeLesson.subjectCode}
                  {activeLesson.locked
                    ? " · Locked"
                    : activeLesson.isFreePreview
                      ? " · Free Preview"
                      : " · Subscription"}
                </span>
                <h3 className="mt-1 text-xl font-extrabold text-ink">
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
                className="rounded-2xl p-4 text-sm leading-relaxed text-ink"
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

            {(activeLesson.materials ?? []).length > 0 && (
              <section aria-label="Lesson materials" className="space-y-3">
                <h4 className="text-sm font-bold text-ink">Lesson materials</h4>
                <div className="grid grid-cols-1 gap-3">
                  {(activeLesson.materials ?? []).map((material) => {
                    const materialType = material.type;
                    if (materialType === "video") {
                      return (
                        <div
                          key={material.id}
                          className="min-w-0 overflow-hidden rounded-2xl border p-3"
                          style={{
                            borderColor: theme.border,
                            backgroundColor: theme.surfaceSoft,
                          }}
                        >
                          <a
                            href={material.url}
                            target="_blank"
                            rel="noreferrer"
                            className="flex min-h-14 items-center gap-2 text-sm font-semibold text-accent underline"
                          >
                            <span aria-hidden="true">▶</span>
                            <span className="min-w-0 truncate">
                              Watch: {material.title}
                            </span>
                          </a>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={material.id}
                        className="min-w-0 overflow-hidden rounded-2xl border p-3"
                        style={{
                          borderColor: theme.border,
                          backgroundColor: theme.surfaceSoft,
                        }}
                      >
                        <LessonMaterialPreview
                          material={{
                            title: material.title,
                            type: materialType,
                            url: material.url,
                          }}
                          className="min-w-0"
                          triggerClassName="rounded-lg px-2 py-3"
                        >
                          {material.title}
                        </LessonMaterialPreview>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </article>
        )}
      </div>
    </div>
  );
}

"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import {
  SubjectsLessonsView,
  type LessonTopicViewItem,
} from "@/components/learning/SubjectsLessonsView";
import { usePrimaryProgram } from "@/hooks/usePrimaryProgram";
import { api } from "@/lib/api";

function hasTopic(
  topics: LessonTopicViewItem[] | undefined,
  topicId: string,
): boolean {
  if (!topics || topics.length === 0) return false;
  const pending = [...topics];
  while (pending.length > 0) {
    const current = pending.pop();
    if (!current) continue;
    if (current.id === topicId) return true;
    pending.push(...current.children);
  }
  return false;
}

export function ModulesWorkspace({
  initialLessonId = null,
  routeSegments,
  redirectQueryToPath = false,
}: {
  initialLessonId?: string | null;
  routeSegments?: string[];
  redirectQueryToPath?: boolean;
}) {
  const queryClient = useQueryClient();
  const { programId, overview, isLoading, isError } = usePrimaryProgram();

  const completeLesson = useMutation({
    mutationFn: async (lessonId: string) => {
      const res = await api.POST("/learning/lessons/{lessonId}/complete", {
        params: { path: { lessonId } },
      });
      if (res.error) throw new Error("Failed to mark lesson complete");
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["learning", "overview", programId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["learning", "notifications"],
      });
      void queryClient.invalidateQueries({
        queryKey: ["planner"],
      });
    },
  });

  let resolvedTopicId: string | null = null;
  let resolvedLessonId: string | null = initialLessonId;
  let notFoundSegment = false;

  if (overview && routeSegments && routeSegments.length > 0) {
    const lastSegment = routeSegments[routeSegments.length - 1];
    const matchedLesson = overview.lessons.find(
      (lesson) => lesson.id === lastSegment,
    );
    if (matchedLesson) {
      resolvedLessonId = matchedLesson.id;
      resolvedTopicId =
        matchedLesson.subjectId || matchedLesson.subjectCode || null;
    } else if (
      hasTopic(overview.topics, lastSegment) ||
      overview.lessons.some(
        (lesson) => (lesson.subjectId || lesson.subjectCode) === lastSegment,
      )
    ) {
      resolvedTopicId = lastSegment;
      resolvedLessonId = null;
    } else {
      notFoundSegment = true;
    }
  }

  return (
    <div className="rounded-3xl bg-surface border border-[var(--border-subtle)] p-6 shadow-sm">
      {isLoading && (
        <p className="text-sm text-ink-secondary">Loading subjects...</p>
      )}
      {isError && (
        <p className="text-sm text-red-700">
          Please{" "}
          <Link href="/login" className="underline font-semibold">
            sign in
          </Link>{" "}
          to access subjects and lessons.
        </p>
      )}
      {notFoundSegment && (
        <div className="space-y-2 py-4">
          <p className="text-sm font-semibold text-ink">
            Module or lesson not found.
          </p>
          <Link
            href="/modules"
            className="inline-block text-xs font-bold text-accent underline"
          >
            Back to Subjects & Lessons
          </Link>
        </div>
      )}
      {overview && !notFoundSegment && (
        <SubjectsLessonsView
          key={`${resolvedTopicId ?? "all"}:${resolvedLessonId ?? "list"}`}
          lessons={overview.lessons}
          topics={overview.topics}
          isPending={completeLesson.isPending}
          onComplete={(id) => completeLesson.mutate(id)}
          programId={programId}
          initialLessonId={resolvedLessonId}
          initialTopicId={resolvedTopicId}
          redirectQueryToPath={redirectQueryToPath}
        />
      )}
    </div>
  );
}

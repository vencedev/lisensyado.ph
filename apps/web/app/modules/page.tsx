"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { SubjectsLessonsView } from "@/components/learning/SubjectsLessonsView";
import { WorkspaceShell } from "@/components/shell/WorkspaceShell";
import { usePrimaryProgram } from "@/hooks/usePrimaryProgram";
import { api } from "@/lib/api";

function ModulesContent() {
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const initialLessonId = searchParams.get("lessonId");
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
        queryKey: ["planner", "today", programId],
      });
    },
  });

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
      {overview && (
        <SubjectsLessonsView
          key={initialLessonId ?? "all"}
          lessons={overview.lessons}
          topics={overview.topics}
          isPending={completeLesson.isPending}
          onComplete={(id) => completeLesson.mutate(id)}
          programId={programId}
          initialLessonId={initialLessonId}
        />
      )}
    </div>
  );
}

export default function ModulesPage() {
  return (
    <WorkspaceShell title="Subjects & Lessons">
      <Suspense
        fallback={
          <div className="rounded-3xl bg-surface border border-[var(--border-subtle)] p-6 shadow-sm">
            <p className="text-sm text-ink-secondary">Loading subjects...</p>
          </div>
        }
      >
        <ModulesContent />
      </Suspense>
    </WorkspaceShell>
  );
}

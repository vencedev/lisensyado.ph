"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { SubjectsLessonsView } from "@/components/learning/SubjectsLessonsView";
import { WorkspaceShell } from "@/components/shell/WorkspaceShell";
import { usePrimaryProgram } from "@/hooks/usePrimaryProgram";
import { api } from "@/lib/api";

export default function ModulesPage() {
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
    },
  });

  return (
    <WorkspaceShell title="Subjects & Lessons">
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
            lessons={overview.lessons}
            topics={overview.topics}
            isPending={completeLesson.isPending}
            onComplete={(id) => completeLesson.mutate(id)}
            programId={programId}
          />
        )}
      </div>
    </WorkspaceShell>
  );
}

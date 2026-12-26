"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { ModulesWorkspace } from "@/components/learning/ModulesWorkspace";
import { WorkspaceShell } from "@/components/shell/WorkspaceShell";

function ModulesContent() {
  const searchParams = useSearchParams();
  const initialLessonId = searchParams.get("lessonId");

  return (
    <ModulesWorkspace
      initialLessonId={initialLessonId}
      redirectQueryToPath={Boolean(initialLessonId)}
    />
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

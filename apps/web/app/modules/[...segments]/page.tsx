"use client";

import { useParams } from "next/navigation";
import { Suspense } from "react";
import { ModulesWorkspace } from "@/components/learning/ModulesWorkspace";
import { WorkspaceShell } from "@/components/shell/WorkspaceShell";

function ModulesSegmentContent() {
  const params = useParams<{ segments?: string[] }>();
  const rawSegments = Array.isArray(params.segments) ? params.segments : [];
  const routeSegments = rawSegments.map((segment) => {
    try {
      return decodeURIComponent(segment);
    } catch {
      return segment;
    }
  });

  return <ModulesWorkspace routeSegments={routeSegments} />;
}

export default function ModulesSegmentPage() {
  return (
    <WorkspaceShell title="Subjects & Lessons">
      <Suspense
        fallback={
          <div className="rounded-3xl bg-surface border border-[var(--border-subtle)] p-6 shadow-sm">
            <p className="text-sm text-ink-secondary">Loading lesson...</p>
          </div>
        }
      >
        <ModulesSegmentContent />
      </Suspense>
    </WorkspaceShell>
  );
}

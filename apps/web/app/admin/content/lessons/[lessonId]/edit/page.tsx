import { Suspense } from "react";
import LessonEditorClient from "./LessonEditorClient";

async function LessonEditorContent({
  params,
  searchParams,
}: {
  params: Promise<{ lessonId: string }>;
  searchParams: Promise<{ programId?: string }>;
}) {
  const [{ lessonId }, query] = await Promise.all([params, searchParams]);
  return (
    <LessonEditorClient lessonId={lessonId} programId={query.programId ?? ""} />
  );
}

export default function LessonEditorPage({
  params,
  searchParams,
}: {
  params: Promise<{ lessonId: string }>;
  searchParams: Promise<{ programId?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <p className="rounded-2xl bg-surface p-6 text-sm text-ink-secondary">
          Loading lesson editor...
        </p>
      }
    >
      <LessonEditorContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

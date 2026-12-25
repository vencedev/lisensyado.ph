import LessonEditorClient from "./LessonEditorClient";

export default async function LessonEditorPage({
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

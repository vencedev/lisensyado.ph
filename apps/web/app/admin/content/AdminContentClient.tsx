"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import {
  SubjectsLessonsView,
  type LessonViewItem,
} from "@/components/learning/SubjectsLessonsView";
import { LessonMaterialPreview } from "@/components/learning/LessonMaterialPreview";
import { api } from "@/lib/api";

export default function AdminContentClient() {
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedProgramId, setSelectedProgramId] = useState("");
  const [selectedSubjectId, setSelectedSubjectId] = useState("");
  const [selectedLessonId, setSelectedLessonId] = useState("");
  const [lessonTitle, setLessonTitle] = useState("");
  const [lessonSummary, setLessonSummary] = useState("");
  const [lessonBody, setLessonBody] = useState("");
  const [isFreePreview, setIsFreePreview] = useState(false);
  const [materialTitle, setMaterialTitle] = useState("");
  const [materialFile, setMaterialFile] = useState<File | null>(null);
  const [videoTitle, setVideoTitle] = useState("");
  const [videoUrl, setVideoUrl] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);

  const { data: programs = [], isLoading: programsLoading } = useQuery({
    queryKey: ["programs"],
    queryFn: async () => {
      const res = await api.GET("/programs");
      if (res.error) throw new Error("Unable to load Programs.");
      return res.data ?? [];
    },
  });
  const programId = selectedProgramId || programs[0]?.id || "";

  const {
    data: authoring,
    isLoading: authoringLoading,
    isError: authoringError,
  } = useQuery({
    queryKey: ["content", "authoring", programId],
    enabled: Boolean(programId),
    queryFn: async () => {
      const res = await api.GET("/content/programs/{programId}/authoring", {
        params: { path: { programId } },
      });
      if (res.error) throw new Error("Unable to load this Program's lessons.");
      return res.data;
    },
  });

  const activeSubject =
    authoring?.subjects.find((subject) => subject.id === selectedSubjectId) ??
    authoring?.subjects[0];
  const activeLesson =
    authoring?.lessons.find((lesson) => lesson.id === selectedLessonId) ??
    (selectedLessonId ? undefined : authoring?.lessons[0]);
  const refreshAuthoring = () =>
    queryClient.invalidateQueries({
      queryKey: ["content", "authoring", programId],
    });

  const createLesson = useMutation({
    mutationFn: async () => {
      if (!activeSubject) throw new Error("Select a Subject first.");
      const res = await api.POST("/content/lessons", {
        body: {
          subjectId: activeSubject.id,
          title: lessonTitle,
          summary: lessonSummary,
          bodyMarkdown: lessonBody,
          isFreePreview,
          sortOrder: 0,
        },
      });
      if (res.error || !res.data)
        throw new Error("Unable to publish the lesson.");
      return res.data;
    },
    onSuccess: (lesson) => {
      setSelectedLessonId(lesson.id);
      setLessonTitle("");
      setLessonSummary("");
      setLessonBody("");
      setIsFreePreview(false);
      setFeedback("Lesson published. It is now available in the preview.");
      void refreshAuthoring();
    },
    onError: (error) =>
      setFeedback(
        error instanceof Error
          ? error.message
          : "Unable to publish the lesson.",
      ),
  });

  const uploadMaterial = useMutation({
    mutationFn: async () => {
      if (!activeLesson || !materialFile) {
        throw new Error("Select a lesson and a PDF or image file.");
      }
      const type = materialFile.type === "application/pdf" ? "pdf" : "image";
      const upload = await api.POST(
        "/content/lessons/{lessonId}/material-upload-url",
        {
          params: { path: { lessonId: activeLesson.id } },
          body: {
            type,
            contentType: materialFile.type,
            contentLength: materialFile.size,
          },
        },
      );
      if (upload.error || !upload.data) {
        throw new Error("Unable to prepare the material upload.");
      }

      const response = await fetch(upload.data.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": materialFile.type },
        body: materialFile,
      });
      if (!response.ok) {
        throw new Error(`Material upload failed (HTTP ${response.status}).`);
      }

      const saved = await api.POST("/content/lessons/{lessonId}/materials", {
        params: { path: { lessonId: activeLesson.id } },
        body: {
          title:
            materialTitle.trim() || materialFile.name.replace(/\.[^.]+$/, ""),
          objectKey: upload.data.objectKey,
        },
      });
      if (saved.error || !saved.data) {
        throw new Error(
          "The file uploaded but could not be attached to the lesson.",
        );
      }
      return saved.data;
    },
    onSuccess: () => {
      setMaterialTitle("");
      setMaterialFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      setFeedback("Material added to the lesson.");
      void refreshAuthoring();
    },
    onError: (error) =>
      setFeedback(
        error instanceof Error ? error.message : "Unable to upload material.",
      ),
  });

  const addVideo = useMutation({
    mutationFn: async () => {
      if (!activeLesson) throw new Error("Select a lesson first.");
      const res = await api.POST("/content/lessons/{lessonId}/video-links", {
        params: { path: { lessonId: activeLesson.id } },
        body: { title: videoTitle, videoUrl },
      });
      if (res.error || !res.data)
        throw new Error("Unable to add the video link.");
      return res.data;
    },
    onSuccess: () => {
      setVideoTitle("");
      setVideoUrl("");
      setFeedback("Video link added to the lesson.");
      void refreshAuthoring();
    },
    onError: (error) =>
      setFeedback(
        error instanceof Error ? error.message : "Unable to add video link.",
      ),
  });

  const deleteMaterial = useMutation({
    mutationFn: async (materialId: string) => {
      const res = await api.DELETE("/content/materials/{materialId}", {
        params: { path: { materialId } },
      });
      if (res.error) throw new Error("Unable to remove the lesson material.");
    },
    onSuccess: () => {
      setFeedback("Lesson material removed.");
      void refreshAuthoring();
    },
    onError: (error) =>
      setFeedback(
        error instanceof Error ? error.message : "Unable to remove material.",
      ),
  });

  const deleteLesson = useMutation({
    mutationFn: async (lessonId: string) => {
      const res = await api.DELETE("/content/lessons/{lessonId}", {
        params: { path: { lessonId } },
      });
      if (res.error) throw new Error("Unable to delete the lesson.");
    },
    onSuccess: () => {
      setSelectedLessonId("");
      setFeedback("Lesson deleted.");
      void refreshAuthoring();
    },
    onError: (error) =>
      setFeedback(
        error instanceof Error ? error.message : "Unable to delete lesson.",
      ),
  });

  const previewLessons: LessonViewItem[] = (authoring?.lessons ?? []).map(
    (lesson) => ({
      id: lesson.id,
      subjectCode: lesson.subjectCode,
      title: lesson.title,
      summary: lesson.summary,
      bodyMarkdown: lesson.bodyMarkdown,
      isFreePreview: lesson.isFreePreview,
      locked: false,
      completed: false,
      materials: lesson.materials ?? [],
    }),
  );

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[var(--border-subtle)] bg-surface p-5 shadow-sm">
        <div>
          <h1 className="font-display text-xl font-bold text-ink">
            Review Materials
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Publish lessons and preview them in the Reviewee learning view.
          </p>
        </div>
        <label className="min-w-52 text-xs font-semibold text-ink-secondary">
          Program
          <select
            value={programId}
            onChange={(event) => {
              setSelectedProgramId(event.target.value);
              setSelectedSubjectId("");
              setSelectedLessonId("");
            }}
            disabled={programsLoading || programs.length === 0}
            className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm text-ink"
          >
            {programs.map((program) => (
              <option key={program.id} value={program.id}>
                {program.code} — {program.name}
              </option>
            ))}
          </select>
        </label>
      </header>

      {feedback && (
        <p
          role="status"
          className="rounded-xl bg-surface px-4 py-3 text-sm text-ink-secondary"
        >
          {feedback}
        </p>
      )}
      {authoringError && (
        <p
          role="alert"
          className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          Unable to load this Program&apos;s lessons. Please try again.
        </p>
      )}

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(320px,0.9fr)_minmax(0,1.1fr)]">
        <div className="space-y-5">
          <section className="space-y-4 rounded-3xl border border-[var(--border-subtle)] bg-surface p-5 shadow-sm">
            <div>
              <h2 className="font-display text-base font-bold text-ink">
                Create a lesson
              </h2>
              <p className="mt-1 text-xs text-ink-muted">
                Lesson text supports Markdown and LaTeX using{" "}
                <code>\(...\)</code> or <code>\[...\]</code>.
              </p>
            </div>
            <label className="block text-xs font-semibold text-ink-secondary">
              Subject
              <select
                value={activeSubject?.id ?? ""}
                onChange={(event) => setSelectedSubjectId(event.target.value)}
                disabled={!authoring?.subjects.length}
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm text-ink"
              >
                {(authoring?.subjects ?? []).map((subject) => (
                  <option key={subject.id} value={subject.id}>
                    {subject.code} — {subject.name}
                  </option>
                ))}
              </select>
            </label>
            <input
              value={lessonTitle}
              onChange={(event) => setLessonTitle(event.target.value)}
              placeholder="Lesson title"
              aria-label="Lesson title"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm text-ink"
            />
            <input
              value={lessonSummary}
              onChange={(event) => setLessonSummary(event.target.value)}
              placeholder="Short summary"
              aria-label="Lesson summary"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm text-ink"
            />
            <textarea
              value={lessonBody}
              onChange={(event) => setLessonBody(event.target.value)}
              placeholder="Lesson content (Markdown)"
              aria-label="Lesson content"
              rows={7}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm text-ink"
            />
            <label className="flex items-center gap-2 text-xs text-ink-secondary">
              <input
                type="checkbox"
                checked={isFreePreview}
                onChange={(event) => setIsFreePreview(event.target.checked)}
              />
              Available as a free preview
            </label>
            <button
              type="button"
              disabled={
                createLesson.isPending ||
                !activeSubject ||
                lessonTitle.trim().length < 2 ||
                lessonSummary.trim().length < 2 ||
                lessonBody.trim().length < 2
              }
              onClick={() => createLesson.mutate()}
              className="w-full rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              {createLesson.isPending ? "Publishing..." : "Publish lesson"}
            </button>
            {!authoringLoading && authoring?.subjects.length === 0 && (
              <p className="text-xs text-amber-700">
                Add Subjects to this Program before creating lessons.
              </p>
            )}
          </section>

          <section className="space-y-3 rounded-3xl border border-[var(--border-subtle)] bg-surface p-5 shadow-sm">
            <h2 className="font-display text-base font-bold text-ink">
              Lessons in this Program
            </h2>
            {authoringLoading ? (
              <p className="text-sm text-ink-muted">Loading lessons...</p>
            ) : (authoring?.lessons.length ?? 0) === 0 ? (
              <p className="text-sm text-ink-secondary">
                No lessons have been published yet.
              </p>
            ) : (
              <ul className="space-y-2">
                {(authoring?.lessons ?? []).map((lesson) => (
                  <li
                    key={lesson.id}
                    className={`flex items-center gap-2 rounded-2xl border p-3 ${
                      activeLesson?.id === lesson.id
                        ? "border-accent bg-surface-soft"
                        : "border-[var(--border-subtle)]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedLessonId(lesson.id)}
                      aria-pressed={activeLesson?.id === lesson.id}
                      className="min-w-0 flex-1 text-left"
                    >
                      <span className="block text-[11px] font-bold text-accent">
                        {lesson.subjectCode}
                        {lesson.isFreePreview
                          ? " · FREE PREVIEW"
                          : " · SUBSCRIPTION"}
                      </span>
                      <span className="mt-0.5 block truncate text-sm font-semibold text-ink">
                        {lesson.title}
                      </span>
                      <span className="mt-0.5 block text-[11px] text-ink-muted">
                        {lesson.materials?.length ?? 0} attached materials
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (
                          window.confirm(
                            `Delete "${lesson.title}" and its materials?`,
                          )
                        ) {
                          deleteLesson.mutate(lesson.id);
                        }
                      }}
                      disabled={deleteLesson.isPending}
                      className="shrink-0 rounded-lg px-2 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                    >
                      Delete
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {activeLesson && (
            <section className="space-y-4 rounded-3xl border border-[var(--border-subtle)] bg-surface p-5 shadow-sm">
              <div>
                <h2 className="font-display text-base font-bold text-ink">
                  Materials for {activeLesson.title}
                </h2>
                <p className="mt-1 text-xs text-ink-muted">
                  PDFs up to 25 MB; PNG, JPEG, or WebP images up to 10 MB.
                </p>
              </div>
              <form
                className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-canvas p-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  uploadMaterial.mutate();
                }}
              >
                <h3 className="text-sm font-bold text-ink">
                  Upload PDF or image
                </h3>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
                  aria-label="PDF or image file"
                  onChange={(event) => {
                    const file = event.target.files?.[0] ?? null;
                    setMaterialFile(file);
                    if (file && !materialTitle) {
                      setMaterialTitle(file.name.replace(/\.[^.]+$/, ""));
                    }
                  }}
                  className="block w-full text-xs text-ink-secondary file:mr-3 file:rounded-lg file:border-0 file:bg-surface-soft file:px-3 file:py-2 file:text-xs file:font-semibold file:text-ink"
                />
                <input
                  value={materialTitle}
                  onChange={(event) => setMaterialTitle(event.target.value)}
                  placeholder="Material title (optional)"
                  aria-label="Material title"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-surface px-3 py-2 text-sm text-ink"
                />
                <button
                  type="submit"
                  disabled={!materialFile || uploadMaterial.isPending}
                  className="rounded-xl bg-accent px-4 py-2 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {uploadMaterial.isPending
                    ? "Uploading..."
                    : "Upload material"}
                </button>
              </form>

              <form
                className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-canvas p-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  addVideo.mutate();
                }}
              >
                <h3 className="text-sm font-bold text-ink">Add video link</h3>
                <input
                  value={videoTitle}
                  onChange={(event) => setVideoTitle(event.target.value)}
                  placeholder="Video title"
                  aria-label="Video title"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-surface px-3 py-2 text-sm text-ink"
                />
                <input
                  value={videoUrl}
                  onChange={(event) => setVideoUrl(event.target.value)}
                  placeholder="https://..."
                  aria-label="Video URL"
                  type="url"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-surface px-3 py-2 text-sm text-ink"
                />
                <button
                  type="submit"
                  disabled={
                    !videoTitle.trim() || !videoUrl.trim() || addVideo.isPending
                  }
                  className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-bold text-ink disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {addVideo.isPending ? "Adding..." : "Add video link"}
                </button>
              </form>

              {(activeLesson.materials ?? []).length > 0 && (
                <ul className="divide-y divide-[var(--border-subtle)]">
                  {(activeLesson.materials ?? []).map((material) => {
                    const materialType = material.type;
                    if (materialType === "video") {
                      return (
                        <li
                          key={material.id}
                          className="flex items-start gap-3 py-2"
                        >
                          <a
                            href={material.url}
                            target="_blank"
                            rel="noreferrer"
                            className="min-w-0 flex-1 truncate text-sm font-semibold text-accent underline"
                          >
                            VIDEO · {material.title}
                          </a>
                          <button
                            type="button"
                            onClick={() => deleteMaterial.mutate(material.id)}
                            disabled={deleteMaterial.isPending}
                            className="shrink-0 text-xs font-semibold text-red-700 hover:underline disabled:opacity-50"
                          >
                            Remove
                          </button>
                        </li>
                      );
                    }

                    return (
                      <li
                        key={material.id}
                        className="flex items-start gap-3 py-2"
                      >
                        <LessonMaterialPreview
                          material={{
                            title: material.title,
                            type: materialType,
                            url: material.url,
                          }}
                          className="min-w-0 flex-1"
                          triggerClassName="rounded-lg px-2 py-2 hover:bg-surface-soft"
                        >
                          {material.title}
                        </LessonMaterialPreview>
                        <button
                          type="button"
                          onClick={() => deleteMaterial.mutate(material.id)}
                          disabled={deleteMaterial.isPending}
                          className="shrink-0 text-xs font-semibold text-red-700 hover:underline disabled:opacity-50"
                        >
                          Remove
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}
        </div>

        <section
          aria-label="Reviewee lesson preview"
          className="min-w-0 rounded-3xl border border-[var(--border-subtle)] bg-surface p-5 shadow-sm"
        >
          <div className="mb-4">
            <h2 className="font-display text-base font-bold text-ink">
              Reviewee preview
            </h2>
            <p className="mt-1 text-xs text-ink-secondary">
              This uses the same lesson view as the Reviewee portal.
              Subscription lessons are shown unlocked here so you can inspect
              the complete content.
            </p>
          </div>
          {authoringLoading ? (
            <p className="text-sm text-ink-muted">Loading preview...</p>
          ) : (
            <SubjectsLessonsView
              lessons={previewLessons}
              isPending={false}
              onComplete={() => undefined}
              previewMode
            />
          )}
        </section>
      </div>
    </div>
  );
}

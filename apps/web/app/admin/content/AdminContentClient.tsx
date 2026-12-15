"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { components } from "@/lib/api.types";
import { EmbeddedLessonReader } from "@/components/learning/EmbeddedLessonReader";
import { AI_MASTER_PROMPT } from "@/lib/ai-master-prompt";
import { buildEmbeddedLessonHtml } from "@/lib/embedded-lesson-html";
import { useActivePortalId } from "@/lib/active-portal";
import { api } from "@/lib/api";

type AuthoringSubject = components["schemas"]["AuthoringSubjectDto"];
type AuthoringLesson = components["schemas"]["AuthoringLessonDto"];
type EmbeddedLessonImportPreview =
  components["schemas"]["EmbeddedLessonDocumentPreviewDto"];
type EmbeddedLessonImportPreviewState = {
  lessonId: string;
  sourceJson: string;
  result: EmbeddedLessonImportPreview;
};
type TopicNode = AuthoringSubject & { children: TopicNode[] };

function isJsonObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function buildTopicTree(subjects: AuthoringSubject[]): TopicNode[] {
  const nodes: TopicNode[] = subjects.map((subject) => ({
    ...subject,
    children: [],
  }));
  const nodesById = new Map(nodes.map((subject) => [subject.id, subject]));
  const roots: TopicNode[] = [];

  for (const topic of nodes) {
    const parent = topic.parentId ? nodesById.get(topic.parentId) : undefined;
    if (parent) parent.children.push(topic);
    else roots.push(topic);
  }
  return roots;
}

function findTopicPath(topics: TopicNode[], topicId: string): TopicNode[] {
  const topicsById = new Map<string, TopicNode>();
  const pending = [...topics];
  while (pending.length > 0) {
    const topic = pending.pop();
    if (!topic) continue;
    topicsById.set(topic.id, topic);
    pending.push(...topic.children);
  }

  const path: TopicNode[] = [];
  const visited = new Set<string>();
  let topic = topicsById.get(topicId);
  while (topic && !visited.has(topic.id)) {
    visited.add(topic.id);
    path.unshift(topic);
    topic = topic.parentId ? topicsById.get(topic.parentId) : undefined;
  }
  return path;
}

export default function AdminContentClient() {
  const queryClient = useQueryClient();
  const activePortalId = useActivePortalId();
  const [selectedProgramId, setSelectedProgramId] = useState("");
  const [selectedSubjectId, setSelectedSubjectId] = useState("");
  const [selectedLessonId, setSelectedLessonId] = useState("");
  const [isAddTopicOpen, setIsAddTopicOpen] = useState(false);
  const [topicParentId, setTopicParentId] = useState<string | null>(null);
  const [isCreateActionOpen, setIsCreateActionOpen] = useState(false);
  const [isCreateLessonOpen, setIsCreateLessonOpen] = useState(false);
  const [editingLessonId, setEditingLessonId] = useState<string | null>(null);
  const [topicToEditId, setTopicToEditId] = useState<string | null>(null);
  const [topicToDeleteId, setTopicToDeleteId] = useState<string | null>(null);
  const [topicCode, setTopicCode] = useState("");
  const [topicTitle, setTopicTitle] = useState("");
  const [topicDescription, setTopicDescription] = useState("");
  const [lessonTitle, setLessonTitle] = useState("");
  const [lessonSummary, setLessonSummary] = useState("");
  const [lessonBody, setLessonBody] = useState("");
  const [lessonDocumentJson, setLessonDocumentJson] = useState("");
  const [lessonJsonFileName, setLessonJsonFileName] = useState("");
  const [lessonActionLesson, setLessonActionLesson] =
    useState<AuthoringLesson | null>(null);
  const [isLessonPreviewOpen, setIsLessonPreviewOpen] = useState(false);
  const [previewTab, setPreviewTab] = useState<"reader" | "html">("html");
  const [stagedPreviewTab, setStagedPreviewTab] = useState<"reader" | "html">(
    "html",
  );
  const [previewDocument, setPreviewDocument] =
    useState<EmbeddedLessonImportPreviewState | null>(null);
  const [showAiPrompt, setShowAiPrompt] = useState(false);
  const [isFreePreview, setIsFreePreview] = useState(false);
  const [isAddProgramOpen, setIsAddProgramOpen] = useState(false);
  const [programCode, setProgramCode] = useState("");
  const [programName, setProgramName] = useState("");
  const [programDescription, setProgramDescription] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);

  const portalAccess = useQuery({
    queryKey: ["auth", "portal-access"],
    queryFn: async () => {
      const res = await api.GET("/auth/portal-access");
      if (res.error) throw new Error("Unable to load portal access.");
      return res.data;
    },
  });
  const meQuery = useQuery({
    queryKey: ["auth", "me"],
    queryFn: async () => {
      const res = await api.GET("/auth/me");
      if (res.error) throw new Error("Unable to load your account.");
      return res.data;
    },
  });
  const activeStaffRole =
    portalAccess.data?.staffRoles.find(
      (role) => role.id === activePortalId,
    ) ??
    (meQuery.data?.role === "admin"
      ? undefined
      : portalAccess.data?.staffRoles[0]);
  const capabilities =
    activeStaffRole?.capabilities ??
    (meQuery.data?.role === "admin"
      ? (portalAccess.data?.capabilities ?? [])
      : []);
  const canManagePrograms = capabilities.includes("courses.manage_programs");
  const canManageTopics = capabilities.includes("courses.manage_topics");
  const canManageContent = capabilities.includes("content.manage");
  const canViewContent =
    canManageContent || capabilities.includes("content.view");

  const aiMasterPrompt = AI_MASTER_PROMPT;

  const { data: programs = [], isLoading: programsLoading } = useQuery({
    queryKey: ["programs"],
    queryFn: async () => {
      const res = await api.GET("/programs");
      if (res.error) throw new Error("Unable to load Programs.");
      return res.data ?? [];
    },
  });
  const visiblePrograms =
    activeStaffRole?.programScope === "selected"
      ? programs.filter((program) =>
          activeStaffRole.programIds.includes(program.id),
        )
      : programs;
  const canCreateProgram =
    canManagePrograms && activeStaffRole?.programScope !== "selected";

  const createProgram = useMutation({
    mutationFn: async () => {
      const res = await api.POST("/programs", {
        body: {
          code: programCode.trim(),
          name: programName.trim(),
          description: programDescription.trim(),
        },
      });
      if (res.error || !res.data) {
        throw new Error("Unable to create this Program.");
      }
      return res.data;
    },
    onSuccess: (program) => {
      setSelectedProgramId(program.id);
      setProgramCode("");
      setProgramName("");
      setProgramDescription("");
      setIsAddProgramOpen(false);
      setFeedback("Program created.");
      void queryClient.invalidateQueries({ queryKey: ["programs"] });
    },
  });
  const programId = visiblePrograms.some(
    (program) => program.id === selectedProgramId,
  )
    ? selectedProgramId
    : visiblePrograms.length === 1
      ? visiblePrograms[0].id
      : "";
  const activeProgram = visiblePrograms.find(
    (program) => program.id === programId,
  );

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
    authoring?.subjects.find((subject) => subject.id === selectedSubjectId);
  const topicTree = buildTopicTree(authoring?.subjects ?? []);
  const activeTopicPath = activeSubject
    ? findTopicPath(topicTree, activeSubject.id)
    : [];
  const childTopics = activeTopicPath.at(-1)?.children ?? topicTree;
  const topicLessons = activeSubject
    ? authoring?.lessons.filter(
        (lesson) => lesson.subjectId === activeSubject.id,
      ) ?? []
    : [];
  const activeLesson =
    topicLessons.find((lesson) => lesson.id === selectedLessonId) ??
    topicLessons[0];
  const isEditingLesson = editingLessonId !== null;
  const refreshAuthoring = () =>
    queryClient.invalidateQueries({
      queryKey: ["content", "authoring", programId],
    });

  function openTopicEditor(subject: AuthoringSubject) {
    setTopicToEditId(subject.id);
    setTopicCode(subject.code);
    setTopicTitle(subject.name);
    setTopicDescription(subject.description);
    setFeedback(null);
    setIsAddTopicOpen(true);
  }

  function openLessonEditor(lesson: AuthoringLesson) {
    setSelectedLessonId(lesson.id);
    setEditingLessonId(lesson.id);
    setLessonTitle(lesson.title);
    setLessonSummary(lesson.summary);
    setLessonBody(lesson.bodyMarkdown);
    setFeedback(null);
    setIsCreateLessonOpen(true);
  }

  async function handleLessonJsonFile(file: File | undefined) {
    if (!file) return;
    if (
      file.type &&
      file.type !== "application/json" &&
      file.type !== "text/json"
    ) {
      setFeedback("Select a JSON file.");
      return;
    }
    if (!file.name.toLowerCase().endsWith(".json")) {
      setFeedback("Select a file with a .json extension.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setFeedback("JSON files must be 5 MB or smaller.");
      return;
    }
    try {
      const text = await file.text();
      JSON.parse(text);
      setLessonDocumentJson(text);
      setLessonJsonFileName(file.name);
      setPreviewDocument(null);
      setFeedback(`Loaded ${file.name}. Review and import it.`);
    } catch {
      setFeedback("The selected file is not valid JSON.");
    }
  }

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
      setEditingLessonId(null);
      setIsCreateLessonOpen(false);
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

  const updateLesson = useMutation({
    mutationFn: async () => {
      if (!editingLessonId) throw new Error("Select a lesson to edit.");
      const res = await api.PATCH("/content/lessons/{lessonId}", {
        params: { path: { lessonId: editingLessonId } },
        body: {
          title: lessonTitle.trim(),
          summary: lessonSummary.trim(),
          bodyMarkdown: lessonBody.trim(),
        },
      });
      if (res.error) {
        const error = (res as unknown as {
          error?: { message?: string | string[] };
        }).error;
        const message = Array.isArray(error?.message)
          ? error.message.join(" ")
          : error?.message;
        throw new Error(message || "Unable to update this lesson.");
      }
      return editingLessonId;
    },
    onSuccess: (lessonId) => {
      setSelectedLessonId(lessonId);
      setLessonTitle("");
      setLessonSummary("");
      setLessonBody("");
      setEditingLessonId(null);
      setIsCreateLessonOpen(false);
      setFeedback("Lesson updated.");
      void refreshAuthoring();
    },
    onError: (error) =>
      setFeedback(
        error instanceof Error ? error.message : "Unable to update this lesson.",
      ),
  });

  const importDocument = useMutation({
    mutationFn: async () => {
      if (!activeLesson) throw new Error("Select a lesson first.");
      if (
        !previewDocument ||
        previewDocument.lessonId !== activeLesson.id ||
        previewDocument.sourceJson !== lessonDocumentJson
      ) {
        throw new Error("Preview this Lesson's current JSON before publishing.");
      }
      let document: unknown;
      try {
        document = JSON.parse(lessonDocumentJson);
      } catch {
        throw new Error("JSON could not be parsed.");
      }
      if (!isJsonObject(document)) {
        throw new Error("The imported JSON must be an object.");
      }
      const res = await api.POST(
        "/content/lessons/{lessonId}/embedded-document",
        {
          params: { path: { lessonId: activeLesson.id } },
          body: { document },
        },
      );
      if (res.error || !res.data) {
        const responseError = (res as unknown as {
          error?: { message?: string | string[] };
        }).error;
        const message = Array.isArray(responseError?.message)
          ? responseError.message.join(" ")
          : responseError?.message;
        throw new Error(
          message ||
            "Unable to import the embedded lesson document.",
        );
      }
      return res.data;
    },
    onSuccess: (result) => {
      const distribution = `${result.questionCount} Question Bank/Practice question${result.questionCount === 1 ? "" : "s"} and ${result.flashcardCount} Flash Card${result.flashcardCount === 1 ? "" : "s"} distributed.`;
      setFeedback([
        `Embedded lesson document imported. ${distribution}`,
        ...(result.warnings ?? []),
      ].join(" "));
      void refreshAuthoring();
    },
    onError: (error) =>
      setFeedback(
        error instanceof Error
          ? error.message
          : "Unable to import document.",
      ),
  });

  const previewImport = useMutation({
    mutationFn: async ({
      lessonId,
      sourceJson,
    }: {
      lessonId: string;
      sourceJson: string;
    }) => {
      let document: unknown;
      try {
        document = JSON.parse(sourceJson);
      } catch {
        throw new Error("The selected text is not valid JSON.");
      }
      if (!isJsonObject(document)) {
        throw new Error("The imported JSON must be an object.");
      }
      const res = await api.POST(
        "/content/lessons/{lessonId}/embedded-document/preview",
        {
          params: { path: { lessonId } },
          body: { document },
        },
      );
      if (res.error || !res.data) {
        const responseError = (res as unknown as {
          error?: { message?: string | string[] };
        }).error;
        const message = Array.isArray(responseError?.message)
          ? responseError.message.join(" ")
          : responseError?.message;
        throw new Error(message || "Unable to preview the embedded lesson document.");
      }
      return { lessonId, sourceJson, result: res.data };
    },
    onSuccess: (preview) => {
      setPreviewDocument(preview);
      setFeedback(
        `Preview ready. ${preview.result.questionCount} question${preview.result.questionCount === 1 ? "" : "s"} and ${preview.result.flashcardCount} flashcard${preview.result.flashcardCount === 1 ? "" : "s"} will be distributed.`,
      );
    },
    onError: (error) =>
      setFeedback(
        error instanceof Error ? error.message : "Unable to preview import.",
      ),
  });

  const loadSavedDocument = useMutation({
    mutationFn: async (lessonId: string) => {
      const res = await api.GET(
        "/content/lessons/{lessonId}/embedded-document",
        { params: { path: { lessonId } } },
      );
      if (res.error || !res.data) {
        throw new Error("Unable to load the saved lesson document.");
      }
      const json = JSON.stringify(res.data, null, 2);
      if (!json) throw new Error("The saved lesson document is unreadable.");
      return json;
    },
    onSuccess: (json) => {
      setLessonDocumentJson(json);
      setLessonJsonFileName("");
      setPreviewDocument(null);
      setFeedback(
        "Loaded the saved JSON. Use the AI Master Prompt to draft source-grounded flashcards, then preview and publish.",
      );
    },
    onError: (error) =>
      setFeedback(
        error instanceof Error
          ? error.message
          : "Unable to load the saved lesson document.",
      ),
  });

  function previewLessonJson() {
    if (!activeLesson) {
      setFeedback("Select a lesson first.");
      return;
    }
    setPreviewDocument(null);
    previewImport.mutate({
      lessonId: activeLesson.id,
      sourceJson: lessonDocumentJson,
    });
  }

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

  const createTopic = useMutation({
    mutationFn: async () => {
      if (!programId) throw new Error("Select a Program first.");
      const res = await api.POST("/programs/{programId}/subjects", {
        params: { path: { programId } },
        body: {
          code: topicCode.trim().toUpperCase(),
          name: topicTitle.trim(),
          description: topicDescription.trim(),
          ...(topicParentId ? { parentId: topicParentId } : {}),
        },
      });
      if (res.error || !res.data) {
        const rawRes = res as unknown as {
          error?: { message?: string | string[] };
        };
        const error = rawRes.error;
        const message = Array.isArray(error?.message)
          ? error.message.join(" ")
          : error?.message;
        throw new Error(message || "Unable to add this topic.");
      }
      return res.data;
    },
    onSuccess: (subject) => {
      setSelectedSubjectId(subject.id);
      setTopicCode("");
      setTopicTitle("");
      setTopicDescription("");
      setTopicParentId(null);
      setTopicToEditId(null);
      setIsAddTopicOpen(false);
      setFeedback("Topic added.");
      void refreshAuthoring();
    },
    onError: (error) =>
      setFeedback(
        error instanceof Error ? error.message : "Unable to add this topic.",
      ),
  });

  const updateTopic = useMutation({
    mutationFn: async () => {
      if (!topicToEditId) throw new Error("Select a Topic to edit.");
      const res = await api.PATCH(
        "/programs/{programId}/subjects/{subjectId}",
        {
          params: { path: { programId, subjectId: topicToEditId } },
          body: {
            code: topicCode.trim(),
            name: topicTitle.trim(),
            description: topicDescription.trim(),
          },
        },
      );
      if (res.error || !res.data) {
        const error = (res as unknown as {
          error?: { message?: string | string[] };
        }).error;
        const message = Array.isArray(error?.message)
          ? error.message.join(" ")
          : error?.message;
        throw new Error(message || "Unable to update this topic.");
      }
      return res.data;
    },
    onSuccess: () => {
      setTopicCode("");
      setTopicTitle("");
      setTopicDescription("");
      setTopicToEditId(null);
      setIsAddTopicOpen(false);
      setFeedback("Topic updated.");
      void refreshAuthoring();
    },
    onError: (error) =>
      setFeedback(
        error instanceof Error ? error.message : "Unable to update this topic.",
      ),
  });

  const deleteTopic = useMutation({
    mutationFn: async (subjectId: string) => {
      const res = await api.DELETE(
        "/admin/programs/{programId}/subjects/{subjectId}",
        { params: { path: { programId, subjectId } } },
      );
      if (res.error) {
        const error = (res as unknown as {
          error?: { message?: string | string[] };
        }).error;
        const message = Array.isArray(error?.message)
          ? error.message.join(" ")
          : error?.message;
        throw new Error(message || "Unable to delete this topic.");
      }
    },
    onSuccess: (_, subjectId) => {
      if (selectedSubjectId === subjectId) {
        const deletedTopic = authoring?.subjects.find(
          (subject) => subject.id === subjectId,
        );
        setSelectedSubjectId(deletedTopic?.parentId ?? "");
        setSelectedLessonId("");
      }
      setTopicToDeleteId(null);
      setFeedback("Topic deleted.");
      void refreshAuthoring();
    },
    onError: (error) =>
      setFeedback(
        error instanceof Error ? error.message : "Unable to delete this topic.",
      ),
  });

  const topicToDelete = authoring?.subjects.find(
    (subject) => subject.id === topicToDeleteId,
  );
  const topicToEdit = authoring?.subjects.find(
    (subject) => subject.id === topicToEditId,
  );
  const isEditingTopic = topicToEditId !== null;
  const hasSubjectContent = (subjectId: string) =>
    Boolean(
      authoring?.lessons.some((lesson) => lesson.subjectId === subjectId) ||
        authoring?.questions.some(
          (question) => question.subjectId === subjectId,
        ) ||
        authoring?.flashcards.some(
          (flashcard) => flashcard.subjectId === subjectId,
        ),
    );
  const hasChildTopics = (subjectId: string) =>
    authoring?.subjects.some((subject) => subject.parentId === subjectId) ??
    false;
  const cannotDeleteTopic = (subjectId: string) =>
    hasSubjectContent(subjectId) || hasChildTopics(subjectId);

  const previewLesson =
    topicLessons.find((lesson) => lesson.id === selectedLessonId) ??
    topicLessons[0] ??
    null;

  const topicLessonCards = activeSubject && canViewContent
    ? topicLessons.map((lesson) => (
        <div key={lesson.id} className="relative min-h-36">
          <button
            type="button"
            onClick={() => {
              setSelectedLessonId(lesson.id);
              setLessonActionLesson(lesson);
            }}
            aria-pressed={activeLesson?.id === lesson.id}
            className={`flex min-h-36 w-full flex-col items-center justify-center rounded-2xl border p-4 pt-8 text-center transition-colors focus-visible:outline-2 focus-visible:outline-accent ${
              activeLesson?.id === lesson.id
                ? "border-accent bg-surface-soft shadow-sm"
                : "border-[var(--border-subtle)] bg-surface hover:border-accent/60 hover:bg-surface-soft/60"
            }`}
          >
            <span className="text-[11px] font-bold text-accent">
              {lesson.subjectCode}
              {lesson.isFreePreview ? " · FREE PREVIEW" : " · SUBSCRIPTION"}
            </span>
            <span className="mt-1 break-words text-base font-semibold text-ink">
              {lesson.title}
            </span>
          </button>
          {canManageContent && <div className="absolute right-2 top-2 flex items-center gap-1">
            <button
              type="button"
              aria-label={`Edit lesson ${lesson.title}`}
              onClick={() => openLessonEditor(lesson)}
              disabled={updateLesson.isPending}
              className="rounded-lg px-2 py-1 text-xs font-semibold text-accent hover:bg-surface-soft disabled:opacity-50"
            >
              Edit
            </button>
            <button
              type="button"
              onClick={() => {
                if (
                  window.confirm(`Delete "${lesson.title}" and its materials?`)
                ) {
                  deleteLesson.mutate(lesson.id);
                }
              }}
              disabled={deleteLesson.isPending}
              className="rounded-lg px-2 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
            >
              Delete
            </button>
          </div>}
        </div>
      ))
    : [];

  const currentPreview =
    previewDocument &&
    previewDocument.lessonId === activeLesson?.id &&
    previewDocument.sourceJson === lessonDocumentJson
      ? previewDocument.result
      : null;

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

      <section
        role="region"
        aria-label="Programs"
        className="space-y-4 rounded-3xl border border-[var(--border-subtle)] bg-surface p-5 shadow-sm"
      >
        <div>
          <h2 className="font-display text-base font-bold text-ink">
            Programs
          </h2>
          <p className="mt-1 text-xs text-ink-muted">
            Select a Program to manage its Topics and lessons.
          </p>
          {activeStaffRole?.programScope === "selected" && (
            <p className="mt-1 text-xs text-ink-muted">
              Showing Programs assigned to the {activeStaffRole.name} portal.
            </p>
          )}
        </div>
        {programId && (
          <button
            type="button"
            onClick={() => {
              setSelectedProgramId("");
              setSelectedSubjectId("");
              setSelectedLessonId("");
            }}
            className="text-xs font-semibold text-accent hover:underline"
          >
            Available Programs
          </button>
        )}
        {programsLoading ? (
          <p className="text-sm text-ink-muted">Loading programs...</p>
        ) : (
          visiblePrograms.length === 0 ? (
            <p className="text-sm text-ink-muted">
              No Programs are assigned to this portal.
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {(programId ? visiblePrograms.filter((program) => program.id === programId) : visiblePrograms).map((program) => {
              const isSelected = program.id === programId;
              return (
                <article
                  key={program.id}
                  className={`overflow-hidden rounded-2xl border transition-colors ${
                    isSelected
                      ? "border-[var(--border-subtle)] bg-surface lg:col-span-3"
                      : "border-[var(--border-subtle)] bg-canvas"
                  }`}
                >
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => {
                      setSelectedProgramId(program.id);
                      setSelectedSubjectId("");
                      setSelectedLessonId("");
                      setFeedback(null);
                    }}
                    className={`w-full p-4 text-left ${
                      isSelected ? "border-b border-[var(--border-subtle)]" : "hover:bg-surface-soft/60"
                    }`}
                  >
                    <span className="text-[11px] font-bold uppercase tracking-wide text-accent">
                      {program.code}
                    </span>
                    <span className="mt-2 block font-semibold text-ink">
                      {program.name}
                    </span>
                    <span className="mt-3 block text-xs text-ink-muted">
                      Topics &amp; lessons
                    </span>
                  </button>
                  {isSelected && (
                    <div className="p-4">
                      {authoringLoading ? (
                        <p className="text-sm text-ink-muted">Loading topics...</p>
                      ) : (
                        <>
                          {activeSubject && (
                            <nav aria-label="Topic breadcrumb" className="mb-4 flex flex-wrap items-center gap-2 text-xs">
                              <button type="button" onClick={() => { setSelectedSubjectId(""); setSelectedLessonId(""); }} className="font-semibold text-accent hover:underline">
                                All Topics
                              </button>
                              {activeTopicPath.map((topic, index) => (
                                <span key={topic.id} className="flex items-center gap-2">
                                  {index >= 0 && <span className="text-ink-muted">/</span>}
                                  <button type="button" onClick={() => { setSelectedSubjectId(topic.id); setSelectedLessonId(""); }} className="font-semibold text-ink-secondary hover:text-accent">
                                    {topic.name}
                                  </button>
                                </span>
                              ))}
                            </nav>
                          )}
                          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                            {childTopics.map((subject) => (
                              <div
                                key={subject.id}
                                className="rounded-2xl border border-[var(--border-subtle)] bg-canvas p-3"
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedSubjectId(subject.id);
                                    setSelectedLessonId("");
                                  }}
                                  className="min-h-20 w-full rounded-xl p-1 text-left"
                                >
                                  <span className="block text-[11px] font-bold uppercase tracking-wide text-accent">
                                    {subject.code}
                                  </span>
                                  <span className="mt-2 block font-semibold text-ink">
                                    {subject.name}
                                  </span>
                                  <span className="mt-2 block text-xs text-ink-muted">
                                    {subject.children.length} child Topics ·{" "}
                                    {authoring?.lessons.filter((lesson) => lesson.subjectId === subject.id).length ?? 0} lessons
                                  </span>
                                </button>
                                {(canManageTopics || canManageContent) && <div className="mt-2 flex flex-wrap items-center gap-2">
                                  {canManageTopics && <>
                                  <button
                                    type="button"
                                    aria-label={`Edit topic ${subject.code}`}
                                    onClick={() => openTopicEditor(subject)}
                                    className="rounded-lg px-2 py-1 text-xs font-semibold text-accent hover:bg-surface-soft"
                                  >
                                    Edit topic
                                  </button>
                                  </>}
                                  {canManageTopics && <>
                                  <button
                                    type="button"
                                    aria-label={`Delete topic ${subject.code}`}
                                    disabled={cannotDeleteTopic(subject.id) || deleteTopic.isPending}
                                    onClick={() => setTopicToDeleteId(subject.id)}
                                    className="rounded-lg px-2 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
                                  >
                                    Delete topic
                                  </button>
                                  </>}
                                </div>}
                              </div>
                            ))}
                            {topicLessonCards}
                            {(canManageTopics ||
                              (activeSubject && canManageContent)) && <button
                              type="button"
                              aria-label="Add new card"
                              onClick={() => {
                                setFeedback(null);
                                setIsCreateActionOpen(true);
                              }}
                              disabled={createTopic.isPending}
                              className="flex min-h-36 flex-col items-center justify-center rounded-2xl border border-dashed border-accent bg-canvas p-4 text-sm font-bold text-accent hover:bg-surface-soft"
                            >
                              <span aria-hidden="true" className="text-3xl leading-none">+</span>
                              <span className="mt-2">Add new card</span>
                            </button>}
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
            {!programId && canCreateProgram && <button
              type="button"
              aria-label="Add new program"
              onClick={() => setIsAddProgramOpen(true)}
              className="flex min-h-32 flex-col items-center justify-center rounded-2xl border border-dashed border-accent bg-canvas p-4 text-sm font-bold text-accent hover:bg-surface-soft"
            >
              <span aria-hidden="true" className="text-3xl leading-none">+</span>
              <span className="mt-2">Add new card</span>
            </button>}
            </div>
          )
        )}
      </section>

      <section
        role="region"
        aria-label="Topics in this Program"
        className="hidden"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-ink">
              {activeSubject
                ? activeSubject.name
                : `Topics in ${activeProgram?.code ?? "this Program"}`}
            </h2>
            <p className="mt-1 text-xs text-ink-muted">
              {activeSubject
                ? "This Topic contains its child Topics and lessons."
                : "Select a Topic to open its child Topics and lessons."}
            </p>
          </div>
        </div>
        {!programId && (
          <p className="text-sm text-ink-secondary">
            Select a Program above to view and manage its Topics.
          </p>
        )}
        <nav
          aria-label="Program and topic breadcrumb"
          className="flex flex-wrap items-center gap-2 text-xs"
        >
          <button
            type="button"
            onClick={() => {
              setSelectedProgramId("");
              setSelectedSubjectId("");
              setSelectedLessonId("");
            }}
            className="font-semibold text-accent hover:underline"
          >
            All Programs
          </button>
          {activeProgram && (
            <span className="flex items-center gap-2">
              <span aria-hidden="true" className="text-ink-muted">
                /
              </span>
              <span className="font-semibold text-ink-secondary">
                {activeProgram.code} — {activeProgram.name}
              </span>
            </span>
          )}
          {activeSubject && (
            <>
              <span aria-hidden="true" className="text-ink-muted">
                /
              </span>
            <button
              type="button"
              onClick={() => {
                setSelectedSubjectId("");
                setSelectedLessonId("");
              }}
              className="font-semibold text-accent hover:underline"
            >
              All Topics
            </button>
            {activeTopicPath.map((topic, index) => (
              <span key={topic.id} className="flex items-center gap-2">
                <span aria-hidden="true" className="text-ink-muted">
                  /
                </span>
                <button
                  type="button"
                  aria-current={
                    index === activeTopicPath.length - 1 ? "page" : undefined
                  }
                  onClick={() => {
                    setSelectedSubjectId(topic.id);
                    setSelectedLessonId("");
                  }}
                  className="font-semibold text-ink-secondary hover:text-accent"
                >
                  {topic.name}
                </button>
              </span>
            ))}
            </>
          )}
        </nav>
        {authoringLoading ? (
          <p className="text-sm text-ink-muted">Loading topics...</p>
        ) : childTopics.length === 0 ? (
          <p className="text-sm text-ink-secondary">
            {activeSubject
              ? "No child Topics. This Topic's lessons are listed below."
              : "No root Topics have been added to this Program yet."}
          </p>
        ) : null}
        {!authoringLoading && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {childTopics.map((subject) => (
              <div
                key={subject.id}
                className={`rounded-2xl border p-3 ${
                  activeSubject?.id === subject.id
                    ? "border-accent bg-surface-soft"
                    : "border-[var(--border-subtle)] bg-canvas"
                }`}
              >
                <button
                  type="button"
                  aria-pressed={activeSubject?.id === subject.id}
                  onClick={() => {
                    setSelectedSubjectId(subject.id);
                    setSelectedLessonId("");
                  }}
                  className="min-h-20 w-full rounded-xl p-1 text-left"
                >
                  <span className="block text-[11px] font-bold uppercase tracking-wide text-accent">
                    {subject.code}
                  </span>
                  <span className="mt-1 block font-semibold text-ink">
                    {subject.name}
                  </span>
                  <span className="mt-1 block text-xs text-ink-secondary">
                    {subject.description}
                  </span>
                  <span className="mt-2 block text-[11px] text-ink-muted">
                    {subject.children.length} child Topics ·{" "}
                    {
                      authoring?.lessons.filter(
                        (lesson) => lesson.subjectId === subject.id,
                      ).length
                    }{" "}
                    lessons
                  </span>
                </button>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    aria-label={`Edit topic ${subject.code}`}
                    onClick={() => openTopicEditor(subject)}
                    className="rounded-lg px-2 py-1 text-xs font-semibold text-accent hover:bg-surface-soft"
                  >
                    Edit topic
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete topic ${subject.code}`}
                    title={
                      cannotDeleteTopic(subject.id)
                        ? "Remove all content and child Topics first."
                        : undefined
                    }
                    disabled={
                      cannotDeleteTopic(subject.id) || deleteTopic.isPending
                    }
                    aria-describedby={
                      cannotDeleteTopic(subject.id)
                        ? `delete-topic-help-${subject.id}`
                        : undefined
                    }
                    onClick={() => setTopicToDeleteId(subject.id)}
                    className="rounded-lg px-2 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Delete topic
                  </button>
                </div>
                {cannotDeleteTopic(subject.id) && (
                  <p
                    id={`delete-topic-help-${subject.id}`}
                    className="mt-1 text-[10px] text-ink-muted"
                  >
                    Remove its content and child Topics to enable deletion.
                  </p>
                )}
              </div>
            ))}
            {topicLessonCards}
            <button
              type="button"
              aria-label="Add new card"
              onClick={() => {
                setFeedback(null);
                setIsCreateActionOpen(true);
              }}
              disabled={!programId || createTopic.isPending}
              className="flex min-h-36 flex-col items-center justify-center rounded-2xl border border-dashed border-accent bg-canvas p-4 text-sm font-bold text-accent hover:bg-surface-soft disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span aria-hidden="true" className="text-3xl leading-none">
                +
              </span>
              <span className="mt-2">Add new card</span>
            </button>
          </div>
        )}
      </section>

      <div className="space-y-5">
          {activeLesson && canManageContent && (
            <section
              id="embedded-json-import"
              className="space-y-4 rounded-3xl border border-[var(--border-subtle)] bg-surface p-5 shadow-sm"
            >
              <div>
                <h2 className="font-display text-base font-bold text-ink">
                  Embedded document for {activeLesson.title}
                </h2>
                <p className="mt-1 text-xs text-ink-muted">
                  Import structured JSON. Unsupported fields and blocks are
                  converted or reported as warnings.
                </p>
              </div>
              <form
                className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-canvas p-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  importDocument.mutate();
                }}
              >
                <h3 className="text-sm font-bold text-ink">
                  Embedded lesson JSON
                </h3>
                <div className="space-y-2">
                  <label
                    htmlFor="lesson-json-file"
                    className="block text-xs font-semibold text-ink-secondary"
                  >
                    Import a JSON file
                  </label>
                  <input
                    id="lesson-json-file"
                    type="file"
                    accept=".json,application/json"
                    onChange={(event) =>
                      void handleLessonJsonFile(event.target.files?.[0])
                    }
                    className="block w-full text-xs text-ink-secondary file:mr-3 file:rounded-lg file:border-0 file:bg-surface-soft file:px-3 file:py-2 file:text-xs file:font-semibold file:text-ink"
                  />
                  <button
                    type="button"
                    onClick={() => loadSavedDocument.mutate(activeLesson.id)}
                    disabled={loadSavedDocument.isPending}
                    className="rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-xs font-semibold text-ink disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {loadSavedDocument.isPending
                      ? "Loading saved JSON..."
                      : "Load saved JSON"}
                  </button>
                  {lessonJsonFileName && (
                    <p className="text-xs text-ink-muted">
                      Loaded: {lessonJsonFileName}
                    </p>
                  )}
                </div>
                <textarea
                  value={lessonDocumentJson}
                  onChange={(event) => {
                    setLessonDocumentJson(event.target.value);
                    setPreviewDocument(null);
                  }}
                  placeholder={'{"title":"Beam basics","blocks":[{"type":"heading","text":"Introduction"}],"questions":[],"flashcards":[]}'}
                  aria-label="Embedded lesson JSON"
                  className="min-h-52 w-full rounded-xl border border-[var(--border-subtle)] bg-surface px-3 py-2 font-mono text-xs text-ink"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={previewLessonJson}
                    disabled={
                      !lessonDocumentJson.trim() ||
                      previewImport.isPending
                    }
                    className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-bold text-ink disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {previewImport.isPending ? "Validating..." : "Preview JSON"}
                  </button>
                  <button
                    type="submit"
                    disabled={
                      !lessonDocumentJson.trim() ||
                      !currentPreview ||
                      previewImport.isPending ||
                      importDocument.isPending
                    }
                    className="rounded-xl bg-accent px-4 py-2 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {importDocument.isPending
                      ? "Publishing..."
                      : "Publish JSON"}
                  </button>
                </div>
              </form>
              {currentPreview && (
                <section
                  aria-label="Imported JSON preview"
                  className="rounded-2xl border border-accent/30 bg-canvas p-4"
                >
                  <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-extrabold uppercase tracking-wider text-accent">
                        Staged preview
                      </p>
                      <h3 className="mt-1 text-sm font-bold text-ink">
                        {typeof currentPreview.document.title === "string" &&
                        currentPreview.document.title
                          ? currentPreview.document.title
                          : "Imported lesson"}
                      </h3>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-surface p-1 text-xs font-semibold">
                        <button
                          type="button"
                          onClick={() => setStagedPreviewTab("html")}
                          className={`rounded-lg px-2.5 py-1 cursor-pointer ${
                            stagedPreviewTab === "html"
                              ? "bg-accent text-white"
                              : "text-ink-secondary hover:text-ink"
                          }`}
                        >
                          HTML Preview
                        </button>
                        <button
                          type="button"
                          onClick={() => setStagedPreviewTab("reader")}
                          className={`rounded-lg px-2.5 py-1 cursor-pointer ${
                            stagedPreviewTab === "reader"
                              ? "bg-accent text-white"
                              : "text-ink-secondary hover:text-ink"
                          }`}
                        >
                          Reader
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const html = buildEmbeddedLessonHtml(
                            currentPreview.document,
                            `${activeLesson.subjectCode} · Staged HTML Preview`,
                          );
                          const blob = new Blob([html], { type: "text/html" });
                          const url = URL.createObjectURL(blob);
                          window.open(url, "_blank", "noopener,noreferrer");
                        }}
                        className="rounded-xl border border-[var(--border-subtle)] bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:border-accent cursor-pointer"
                      >
                        Open HTML Preview ↗
                      </button>
                    </div>
                  </div>
                  <div className="mb-3">
                    <p className="mt-2 text-xs text-ink-secondary">
                      {currentPreview.questionCount} Question Bank/Practice
                      question{currentPreview.questionCount === 1 ? "" : "s"}{" "}
                      and {currentPreview.flashcardCount} Flash Card
                      {currentPreview.flashcardCount === 1 ? "" : "s"} will be
                      distributed to this Lesson&apos;s Subject and inherit its
                      free-preview setting.
                      {activeLesson.isFreePreview
                        ? " They will be available in free preview."
                        : " This Lesson is subscription-only; these items will not appear in a free Reviewee preview."}
                    </p>
                    <p className="mt-1 text-xs text-ink-muted">
                      Re-imports update matching item IDs; items omitted from
                      later JSON are not automatically deleted.
                    </p>
                    {currentPreview.warnings.length > 0 && (
                      <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-amber-800">
                        {currentPreview.warnings.map((warning, index) => (
                          <li key={`${index}-${warning}`}>{warning}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                  {stagedPreviewTab === "html" ? (
                    <iframe
                      title={`Staged HTML preview for ${activeLesson.title}`}
                      srcDoc={buildEmbeddedLessonHtml(
                        currentPreview.document,
                        `${activeLesson.subjectCode} · Staged HTML Preview`,
                      )}
                      sandbox="allow-scripts allow-same-origin"
                      className="h-[70vh] w-full rounded-2xl border border-[var(--border-subtle)] bg-white"
                    />
                  ) : (
                    <EmbeddedLessonReader
                      lessonId={activeLesson.id}
                      programId={programId}
                      initialDocument={currentPreview.document}
                      previewMode
                      authoringPreview
                    />
                  )}
                </section>
              )}

              <section className="rounded-2xl border border-[var(--border-subtle)] bg-canvas p-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-ink">
                      AI Master Prompt
                    </h3>
                    <p className="mt-1 text-xs text-ink-muted">
                      Tailor source material into Lisensyado JSON, then paste or
                      upload the result.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAiPrompt((visible) => !visible)}
                    className="shrink-0 rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs font-bold text-ink"
                  >
                    {showAiPrompt ? "Hide prompt" : "View prompt"}
                  </button>
                </div>
                {showAiPrompt && (
                  <div className="mt-3 space-y-2">
                    <textarea
                      readOnly
                      value={aiMasterPrompt}
                      aria-label="AI Master Prompt"
                      className="min-h-72 w-full rounded-xl border border-[var(--border-subtle)] bg-surface px-3 py-2 font-mono text-xs text-ink"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(aiMasterPrompt);
                          setFeedback("AI Master Prompt copied.");
                        } catch {
                          setFeedback(
                            "Clipboard access was blocked. Select and copy the prompt text.",
                          );
                        }
                      }}
                      className="rounded-xl bg-accent px-4 py-2 text-xs font-bold text-white"
                    >
                      Copy prompt
                    </button>
                  </div>
                )}
              </section>
            </section>
          )}
      </div>

      {lessonActionLesson && (
        <div
          className="fixed inset-0 z-[55] flex items-center justify-center bg-black/50 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setLessonActionLesson(null);
            }
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="lesson-action-dialog-title"
            className="w-full max-w-md space-y-4 rounded-3xl border border-[var(--border-subtle)] bg-surface p-6 shadow-xl"
          >
            <div>
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-accent">
                {lessonActionLesson.subjectCode}
                {lessonActionLesson.isFreePreview
                  ? " · FREE PREVIEW"
                  : " · SUBSCRIPTION"}
              </p>
              <h2
                id="lesson-action-dialog-title"
                className="mt-1 font-display text-lg font-bold text-ink"
              >
                {lessonActionLesson.title}
              </h2>
              <p className="mt-1 text-xs text-ink-secondary">
                Choose whether to view the lesson preview or import its embedded JSON document.
              </p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              <button
                type="button"
                onClick={() => {
                  setSelectedLessonId(lessonActionLesson.id);
                  setLessonActionLesson(null);
                  setPreviewTab("html");
                  setIsLessonPreviewOpen(true);
                }}
                className="flex-1 rounded-xl bg-accent px-4 py-2.5 text-xs font-bold text-white hover:bg-accent-hover cursor-pointer"
              >
                View preview
              </button>
              {canManageContent && (
                <button
                  type="button"
                  onClick={() => {
                    const targetId = lessonActionLesson.id;
                    setSelectedLessonId(targetId);
                    setLessonActionLesson(null);
                    setTimeout(() => {
                      document
                        .getElementById("embedded-json-import")
                        ?.scrollIntoView({ behavior: "smooth", block: "start" });
                    }, 50);
                  }}
                  className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-canvas px-4 py-2.5 text-xs font-bold text-ink hover:border-accent cursor-pointer"
                >
                  Import embedded JSON
                </button>
              )}
              <button
                type="button"
                onClick={() => setLessonActionLesson(null)}
                className="rounded-xl border border-[var(--border-subtle)] px-4 py-2.5 text-xs font-semibold text-ink-secondary hover:bg-surface-soft cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </section>
        </div>
      )}

      {isLessonPreviewOpen && previewLesson && (
        <LessonPreviewDialog
          lesson={previewLesson}
          programId={programId}
          previewTab={previewTab}
          onChangeTab={setPreviewTab}
          onClose={() => setIsLessonPreviewOpen(false)}
        />
      )}

      {isAddProgramOpen && canManagePrograms && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-program-title"
            className="w-full max-w-lg space-y-4 rounded-3xl border border-[var(--border-subtle)] bg-surface p-6 shadow-xl"
          >
            <div>
              <h2 id="create-program-title" className="font-display text-lg font-bold text-ink">
                Create a Program
              </h2>
              <p className="mt-1 text-xs text-ink-muted">
                Add a licensure review Program, then manage its Topics inside this card.
              </p>
            </div>
            <label className="block text-xs font-semibold text-ink-secondary">
              Program code
              <input
                value={programCode}
                onChange={(event) => setProgramCode(event.target.value)}
                aria-label="Program code"
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm text-ink"
              />
            </label>
            <label className="block text-xs font-semibold text-ink-secondary">
              Program name
              <input
                value={programName}
                onChange={(event) => setProgramName(event.target.value)}
                aria-label="Program name"
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm text-ink"
              />
            </label>
            <label className="block text-xs font-semibold text-ink-secondary">
              Program description
              <textarea
                value={programDescription}
                onChange={(event) => setProgramDescription(event.target.value)}
                aria-label="Program description"
                rows={3}
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm text-ink"
              />
            </label>
            {createProgram.isError && (
              <p role="alert" className="text-sm text-red-700">
                {createProgram.error.message}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsAddProgramOpen(false)}
                className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-sm font-semibold text-ink"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  createProgram.isPending ||
                  programCode.trim().length < 2 ||
                  programName.trim().length < 2 ||
                  programDescription.trim().length < 2
                }
                onClick={() => createProgram.mutate()}
                className="rounded-xl bg-accent px-4 py-2 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                {createProgram.isPending ? "Creating..." : "Create Program"}
              </button>
            </div>
          </div>
        </div>
      )}

      {isCreateActionOpen && (canManageTopics || canManageContent) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-from-topic-title"
            className="w-full max-w-md space-y-4 rounded-3xl border border-[var(--border-subtle)] bg-surface p-6 shadow-xl"
          >
            <div>
              <h2
                id="create-from-topic-title"
                className="font-display text-lg font-bold text-ink"
              >
                What would you like to create?
              </h2>
              <p className="mt-1 text-sm text-ink-secondary">
                {activeSubject
                  ? `Selected Topic: ${activeSubject.code} — ${activeSubject.name}`
                  : "Add a root Topic to this Program."}
              </p>
            </div>
            <div
              className={`grid gap-3 ${
                activeSubject ? "sm:grid-cols-2" : "sm:grid-cols-1"
              }`}
            >
              {canManageTopics && <button
                type="button"
                onClick={() => {
                  setIsCreateActionOpen(false);
                  setFeedback(null);
                  setTopicToEditId(null);
                  setTopicParentId(activeSubject?.id ?? null);
                  setTopicCode("");
                  setTopicTitle("");
                  setTopicDescription("");
                  setIsAddTopicOpen(true);
                }}
                className="rounded-2xl border border-[var(--border-subtle)] bg-canvas p-4 text-left font-semibold text-ink hover:border-accent"
              >
                {activeSubject ? "Create a topic" : "Create a root Topic"}
              </button>}
              {activeSubject && canManageContent && (
                <button
                  type="button"
                  onClick={() => {
                    setIsCreateActionOpen(false);
                    setEditingLessonId(null);
                    setLessonTitle("");
                    setLessonSummary("");
                    setLessonBody("");
                    setIsFreePreview(false);
                    setIsCreateLessonOpen(true);
                  }}
                  className="rounded-2xl border border-[var(--border-subtle)] bg-canvas p-4 text-left font-semibold text-ink hover:border-accent"
                >
                  Create a lesson
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => setIsCreateActionOpen(false)}
              className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-sm font-semibold text-ink"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {isCreateLessonOpen && activeSubject && canManageContent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={
              isEditingLesson ? "edit-lesson-title" : "create-lesson-title"
            }
            className="max-h-[90vh] w-full max-w-2xl space-y-4 overflow-y-auto rounded-3xl border border-[var(--border-subtle)] bg-surface p-6 shadow-xl"
          >
            <div>
              <h2
                id={isEditingLesson ? "edit-lesson-title" : "create-lesson-title"}
                className="font-display text-lg font-bold text-ink"
              >
                {isEditingLesson ? "Edit a lesson" : "Create a lesson"}
              </h2>
              <p className="mt-1 text-xs text-ink-muted">
                {isEditingLesson
                  ? `Editing ${activeSubject.code} — ${activeSubject.name}. Update the lesson title, summary, and content.`
                  : <>
                      {activeSubject.code} — {activeSubject.name}. Lesson text
                      supports Markdown and LaTeX using <code>\(...\)</code> or{" "}
                      <code>\[...\]</code>.
                    </>}
              </p>
            </div>
            <label className="block text-xs font-semibold text-ink-secondary">
              Lesson title
              <input
                value={lessonTitle}
                onChange={(event) => setLessonTitle(event.target.value)}
                aria-label="Lesson title"
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm text-ink"
              />
            </label>
            <label className="block text-xs font-semibold text-ink-secondary">
              Short summary
              <input
                value={lessonSummary}
                onChange={(event) => setLessonSummary(event.target.value)}
                aria-label="Lesson summary"
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm text-ink"
              />
            </label>
            <label className="block text-xs font-semibold text-ink-secondary">
              Lesson content (Markdown)
              <textarea
                value={lessonBody}
                onChange={(event) => setLessonBody(event.target.value)}
                aria-label="Lesson content"
                rows={7}
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm text-ink"
              />
            </label>
            {!isEditingLesson && (
              <label className="flex items-center gap-2 text-xs text-ink-secondary">
                <input
                  type="checkbox"
                  checked={isFreePreview}
                  onChange={(event) => setIsFreePreview(event.target.checked)}
                />
                Available as a free preview
              </label>
            )}
            {isEditingLesson && updateLesson.isError && (
              <p role="alert" className="text-sm text-red-700">
                {updateLesson.error.message}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={createLesson.isPending || updateLesson.isPending}
                onClick={() => {
                  setIsCreateLessonOpen(false);
                  setEditingLessonId(null);
                  setLessonTitle("");
                  setLessonSummary("");
                  setLessonBody("");
                  setIsFreePreview(false);
                }}
                className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-sm font-semibold text-ink disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  (isEditingLesson
                    ? updateLesson.isPending
                    : createLesson.isPending) ||
                  lessonTitle.trim().length < 2 ||
                  lessonSummary.trim().length < 2 ||
                  lessonBody.trim().length < 2
                }
                onClick={() => {
                  if (isEditingLesson) {
                    updateLesson.mutate();
                  } else {
                    createLesson.mutate();
                  }
                }}
                className="rounded-xl bg-accent px-4 py-2 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isEditingLesson
                  ? updateLesson.isPending
                    ? "Saving..."
                    : "Save changes"
                  : createLesson.isPending
                    ? "Publishing..."
                    : "Publish lesson"}
              </button>
            </div>
          </div>
        </div>
      )}

      {topicToDelete && canManageTopics && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-topic-title"
            className="w-full max-w-md space-y-4 rounded-3xl border border-[var(--border-subtle)] bg-surface p-6 shadow-xl"
          >
            <div>
              <h2
                id="delete-topic-title"
                className="font-display text-lg font-bold text-ink"
              >
                Delete {topicToDelete.code}?
              </h2>
              <p className="mt-1 text-sm text-ink-secondary">
                This Topic is empty and will be permanently removed.
              </p>
            </div>
            {deleteTopic.isError && (
              <p role="alert" className="text-sm text-red-700">
                {deleteTopic.error.message}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={deleteTopic.isPending}
                onClick={() => setTopicToDeleteId(null)}
                className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-sm font-semibold text-ink disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteTopic.isPending}
                onClick={() => deleteTopic.mutate(topicToDelete.id)}
                className="rounded-xl bg-red-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
              >
                {deleteTopic.isPending ? "Deleting..." : "Delete topic"}
              </button>
            </div>
          </div>
        </div>
      )}

      {isAddTopicOpen && canManageTopics && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onKeyDown={(event) => {
            if (
              event.key === "Escape" &&
              !createTopic.isPending &&
              !updateTopic.isPending
            ) {
              setIsAddTopicOpen(false);
              setTopicToEditId(null);
            }
          }}
          onMouseDown={(event) => {
            if (
              event.target === event.currentTarget &&
              !createTopic.isPending &&
              !updateTopic.isPending
            ) {
              setIsAddTopicOpen(false);
              setTopicToEditId(null);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={
              isEditingTopic ? "edit-topic-title" : "add-topic-title"
            }
            className="w-full max-w-lg space-y-4 rounded-3xl border border-[var(--border-subtle)] bg-surface p-6 shadow-xl"
          >
            <div>
              <h2
                id={isEditingTopic ? "edit-topic-title" : "add-topic-title"}
                className="font-display text-lg font-bold text-ink"
              >
                {isEditingTopic ? "Edit Topic" : "Add Topic"}
              </h2>
              <p className="mt-1 text-sm text-ink-secondary">
                {isEditingTopic
                  ? `Update the details for ${topicToEdit?.name ?? "this Topic"}.`
                  : topicParentId
                    ? `Add a child Topic under ${authoring?.subjects.find((subject) => subject.id === topicParentId)?.name ?? "the selected Topic"}.`
                    : "Add a root Topic to the selected Program."}
              </p>
            </div>
            <form
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                if (isEditingTopic) {
                  updateTopic.mutate();
                } else {
                  createTopic.mutate();
                }
              }}
            >
              <label className="block text-xs font-semibold text-ink-secondary">
                Subject code
                <input
                  autoFocus
                  required
                  minLength={2}
                  maxLength={16}
                  value={topicCode}
                  onChange={(event) => setTopicCode(event.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm text-ink"
                />
              </label>
              <label className="block text-xs font-semibold text-ink-secondary">
                Topic title
                <input
                  required
                  minLength={2}
                  maxLength={120}
                  value={topicTitle}
                  onChange={(event) => setTopicTitle(event.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm text-ink"
                />
              </label>
              <label className="block text-xs font-semibold text-ink-secondary">
                Description
                <textarea
                  required={!isEditingTopic}
                  minLength={isEditingTopic ? undefined : 2}
                  maxLength={2000}
                  rows={4}
                  value={topicDescription}
                  onChange={(event) =>
                    setTopicDescription(event.target.value)
                  }
                  className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm text-ink"
                />
              </label>
              {isEditingTopic && updateTopic.isError && (
                <p role="alert" className="text-sm text-red-700">
                  {updateTopic.error.message}
                </p>
              )}
              {!isEditingTopic && createTopic.isError && (
                <p role="alert" className="text-sm text-red-700">
                  {createTopic.error.message}
                </p>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={createTopic.isPending || updateTopic.isPending}
                  onClick={() => {
                    setIsAddTopicOpen(false);
                    setTopicToEditId(null);
                    setTopicCode("");
                    setTopicTitle("");
                    setTopicDescription("");
                  }}
                  className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-sm font-semibold text-ink disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    (isEditingTopic
                      ? updateTopic.isPending
                      : createTopic.isPending) ||
                    topicCode.trim().length < 2 ||
                    topicTitle.trim().length < 2 ||
                    (!isEditingTopic && topicDescription.trim().length < 2)
                  }
                  className="rounded-xl bg-accent px-4 py-2 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isEditingTopic
                    ? updateTopic.isPending
                      ? "Saving..."
                      : "Save changes"
                    : createTopic.isPending
                      ? "Creating..."
                      : "Create topic"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}

function LessonPreviewDialog({
  lesson,
  programId,
  previewTab,
  onChangeTab,
  onClose,
}: {
  lesson: AuthoringLesson;
  programId: string;
  previewTab: "reader" | "html";
  onChangeTab: (tab: "reader" | "html") => void;
  onClose: () => void;
}) {
  const savedDocQuery = useQuery({
    queryKey: ["content", "lesson-document", lesson.id],
    enabled: previewTab === "html",
    queryFn: async () => {
      const res = await api.GET("/learning/lessons/{lessonId}/document", {
        params: { path: { lessonId: lesson.id } },
      });
      if (res.error || !res.data) return null;
      return res.data;
    },
  });

  const htmlPreview = savedDocQuery.data
    ? buildEmbeddedLessonHtml(
        savedDocQuery.data,
        `${lesson.subjectCode} · Embedded Lesson Preview`,
      )
    : "";

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="lesson-card-preview-title"
        className="max-h-[96vh] w-[calc(100vw-2rem)] max-w-[1800px] overflow-y-auto rounded-3xl border border-[var(--border-subtle)] bg-surface p-5 shadow-xl"
      >
        <div className="mb-4 flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-accent">
              {lesson.subjectCode}
              {lesson.isFreePreview ? " · FREE PREVIEW" : " · SUBSCRIPTION"}
            </p>
            <h2
              id="lesson-card-preview-title"
              className="mt-1 font-display text-xl font-bold text-ink"
            >
              {lesson.title}
            </h2>
            {lesson.summary && (
              <p className="mt-1 text-sm text-ink-secondary">
                {lesson.summary}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-canvas p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => onChangeTab("reader")}
                className={`rounded-lg px-3 py-1.5 cursor-pointer ${
                  previewTab === "reader"
                    ? "bg-accent text-white"
                    : "text-ink-secondary hover:text-ink"
                }`}
              >
                Reader
              </button>
              <button
                type="button"
                onClick={() => onChangeTab("html")}
                className={`rounded-lg px-3 py-1.5 cursor-pointer ${
                  previewTab === "html"
                    ? "bg-accent text-white"
                    : "text-ink-secondary hover:text-ink"
                }`}
              >
                HTML Preview
              </button>
            </div>
            {previewTab === "html" && htmlPreview && (
              <button
                type="button"
                onClick={() => {
                  const blob = new Blob([htmlPreview], { type: "text/html" });
                  const url = URL.createObjectURL(blob);
                  window.open(url, "_blank", "noopener,noreferrer");
                }}
                className="rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs font-semibold text-ink hover:border-accent cursor-pointer"
              >
                Open in new tab ↗
              </button>
            )}
            <button
              type="button"
              aria-label="Close lesson preview"
              onClick={onClose}
              className="shrink-0 rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-sm font-semibold text-ink hover:bg-surface-soft cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>

        {previewTab === "reader" ? (
          <EmbeddedLessonReader
            lessonId={lesson.id}
            programId={programId}
            previewMode
            authoringPreview
          />
        ) : savedDocQuery.isLoading ? (
          <p className="rounded-2xl border border-[var(--border-subtle)] bg-canvas p-6 text-sm text-ink-secondary">
            Loading embedded HTML preview...
          </p>
        ) : !htmlPreview ? (
          <p className="rounded-2xl border border-[var(--border-subtle)] bg-canvas p-6 text-sm text-ink-secondary">
            No embedded JSON document has been imported for this lesson yet.
          </p>
        ) : (
          <iframe
            title={`HTML preview for ${lesson.title}`}
            srcDoc={htmlPreview}
            sandbox="allow-scripts allow-same-origin"
            className="h-[78vh] w-full rounded-2xl border border-[var(--border-subtle)] bg-white"
          />
        )}
      </section>
    </div>
  );
}

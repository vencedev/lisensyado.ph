"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createPortal } from "react-dom";
import type { components } from "@/lib/api.types";
import {
  AI_MASTER_PROMPT,
  EXAM_PROGRAM_AI_PROMPT,
} from "@/lib/ai-master-prompt";
import { buildEmbeddedLessonHtml } from "@/lib/embedded-lesson-html";
import { EmbeddedLessonReader } from "@/components/learning/EmbeddedLessonReader";
import { MathText } from "@/components/content/MathText";
import { normalizeMath } from "@/components/content/math-segments";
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

function buildAdminContentPath(
  programId: string,
  topicPath: TopicNode[],
  lessonId?: string,
): string {
  if (!programId) return "/admin/content";
  const segments = [
    encodeURIComponent(programId),
    ...topicPath.map((topic) => encodeURIComponent(topic.id)),
  ];
  if (lessonId) {
    segments.push(encodeURIComponent(lessonId));
  }
  return `/admin/content/${segments.join("/")}`;
}

export default function AdminContentClient({
  routeSegments,
}: {
  routeSegments?: string[];
} = {}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const activePortalId = useActivePortalId();
  const initialRouteProgramId = routeSegments?.[0] ?? "";
  const [selectedProgramId, setSelectedProgramId] = useState(
    initialRouteProgramId,
  );
  const [selectedSubjectId, setSelectedSubjectId] = useState("");
  const [selectedLessonId, setSelectedLessonId] = useState("");
  const [isAddTopicOpen, setIsAddTopicOpen] = useState(false);
  const [topicParentId, setTopicParentId] = useState<string | null>(null);
  const [isCreateActionOpen, setIsCreateActionOpen] = useState(false);
  const [isCreateLessonOpen, setIsCreateLessonOpen] = useState(false);
  const [editingLessonId, setEditingLessonId] = useState<string | null>(null);
  const [topicToEditId, setTopicToEditId] = useState<string | null>(null);
  const [topicParentEditId, setTopicParentEditId] = useState<string>("");
  const [topicToDeleteId, setTopicToDeleteId] = useState<string | null>(null);
  const [movingLesson, setMovingLesson] = useState<AuthoringLesson | null>(null);
  const [moveTargetSubjectId, setMoveTargetSubjectId] = useState("");
  const [topicCode, setTopicCode] = useState("");
  const [topicTitle, setTopicTitle] = useState("");
  const [topicDescription, setTopicDescription] = useState("");
  const [lessonTitle, setLessonTitle] = useState("");
  const [lessonSummary, setLessonSummary] = useState("");
  const [lessonBody, setLessonBody] = useState("");
  const [lessonSubjectId, setLessonSubjectId] = useState("");
  const [lessonEstimatedMinutes, setLessonEstimatedMinutes] = useState("20");
  const [createLessonJsonText, setCreateLessonJsonText] = useState("");
  const [createLessonJsonFileName, setCreateLessonJsonFileName] = useState("");
  const [lessonDocumentJson, setLessonDocumentJson] = useState("");
  const [lessonJsonFileName, setLessonJsonFileName] = useState("");
  const [lessonActionLesson, setLessonActionLesson] =
    useState<AuthoringLesson | null>(null);
  const [isLessonPreviewOpen, setIsLessonPreviewOpen] = useState(false);
  const [previewDocument, setPreviewDocument] =
    useState<EmbeddedLessonImportPreviewState | null>(null);
  const [showAiPrompt, setShowAiPrompt] = useState(false);
  const [showExamProgramPrompt, setShowExamProgramPrompt] = useState(false);
  const [isFreePreview, setIsFreePreview] = useState(false);
  const [isAddProgramOpen, setIsAddProgramOpen] = useState(false);
  const [programCode, setProgramCode] = useState("");
  const [programName, setProgramName] = useState("");
  const [programDescription, setProgramDescription] = useState("");
  const [programExamGuidelines, setProgramExamGuidelines] = useState("");
  const [programExamCoverage, setProgramExamCoverage] = useState("");
  const [isExamInfoOpen, setIsExamInfoOpen] = useState(false);
  const [isExamJsonOpen, setIsExamJsonOpen] = useState(false);
  const [examProgramJsonText, setExamProgramJsonText] = useState("");
  const [editExamGuidelines, setEditExamGuidelines] = useState("");
  const [editExamCoverage, setEditExamCoverage] = useState("");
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
          examGuidelines: programExamGuidelines.trim() || null,
          examCoverage: programExamCoverage.trim() || null,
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
      setProgramExamGuidelines("");
      setProgramExamCoverage("");
      setIsAddProgramOpen(false);
      setFeedback("Program created.");
      void queryClient.invalidateQueries({ queryKey: ["programs"] });
    },
  });

  const updateProgramExamInfo = useMutation({
    mutationFn: async (targetProgramId: string) => {
      const res = await api.PATCH("/programs/{programId}/exam-requirements", {
        params: { path: { programId: targetProgramId } },
        body: {
          examGuidelines: editExamGuidelines.trim() || null,
          examCoverage: editExamCoverage.trim() || null,
        },
      });
      if (res.error || !res.data) {
        throw new Error("Unable to save Exam Requirements & Coverage.");
      }
      return res.data;
    },
    onSuccess: () => {
      setIsExamInfoOpen(false);
      setFeedback("Exam Requirements & Coverage updated.");
      void queryClient.invalidateQueries({ queryKey: ["programs"] });
    },
    onError: (error) => {
      setFeedback(
        error instanceof Error
          ? error.message
          : "Unable to save Exam Requirements & Coverage.",
      );
    },
  });

  const importProgramExamJson = useMutation({
    mutationFn: async (targetProgramId: string) => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(examProgramJsonText);
      } catch {
        throw new Error("Exam program JSON must be valid JSON.");
      }
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("Exam program JSON must be a JSON object.");
      }
      const res = await api.POST("/programs/{programId}/exam-program-json", {
        params: { path: { programId: targetProgramId } },
        body: { document: parsed as Record<string, unknown> },
      });
      if (res.error || !res.data) {
        throw new Error("Unable to import exam program JSON.");
      }
      return res.data;
    },
    onSuccess: () => {
      setIsExamJsonOpen(false);
      setExamProgramJsonText("");
      setFeedback("Exam Program JSON imported and reflected as Exam Requirements.");
      void queryClient.invalidateQueries({ queryKey: ["programs"] });
    },
    onError: (error) => {
      setFeedback(
        error instanceof Error
          ? error.message
          : "Unable to import exam program JSON.",
      );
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

  const lastRouteSegment =
    routeSegments && routeSegments.length > 0
      ? routeSegments[routeSegments.length - 1]
      : "";
  const routeMatchedLesson =
    routeSegments && routeSegments.length >= 2
      ? authoring?.lessons.find((lesson) => lesson.id === lastRouteSegment)
      : undefined;
  const routeMatchedTopic =
    routeSegments && routeSegments.length >= 2 && !routeMatchedLesson
      ? authoring?.subjects.find((subject) => subject.id === lastRouteSegment)
      : undefined;
  const effectiveSubjectId =
    routeSegments && routeSegments.length >= 2
      ? (routeMatchedLesson?.subjectId ?? routeMatchedTopic?.id ?? "")
      : selectedSubjectId;
  const effectiveLessonId =
    routeSegments && routeSegments.length >= 2
      ? (routeMatchedLesson?.id ?? "")
      : selectedLessonId;

  const activeSubject =
    authoring?.subjects.find((subject) => subject.id === effectiveSubjectId);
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
    topicLessons.find((lesson) => lesson.id === effectiveLessonId) ??
    topicLessons[0];
  const isDedicatedLessonView = Boolean(
    routeSegments &&
      routeSegments.length >= 2 &&
      activeLesson &&
      lastRouteSegment === activeLesson.id,
  );

  function navigateToProgram(nextProgramId: string) {
    setSelectedProgramId(nextProgramId);
    setSelectedSubjectId("");
    setSelectedLessonId("");
    setFeedback(null);
    router.push(
      nextProgramId ? buildAdminContentPath(nextProgramId, []) : "/admin/content",
    );
  }

  function navigateToTopic(nextSubjectId: string) {
    setSelectedSubjectId(nextSubjectId);
    setSelectedLessonId("");
    const nextPath = nextSubjectId
      ? findTopicPath(topicTree, nextSubjectId)
      : [];
    router.push(buildAdminContentPath(programId, nextPath));
  }

  function navigateToLesson(lesson: AuthoringLesson) {
    setSelectedSubjectId(lesson.subjectId);
    setSelectedLessonId(lesson.id);
    const nextPath = findTopicPath(topicTree, lesson.subjectId);
    router.push(buildAdminContentPath(programId, nextPath, lesson.id));
  }
  const isEditingLesson = editingLessonId !== null;
  const refreshAuthoring = () =>
    queryClient.invalidateQueries({
      queryKey: ["content", "authoring", programId],
    });

  function openTopicEditor(subject: AuthoringSubject) {
    setTopicToEditId(subject.id);
    setTopicParentEditId(subject.parentId ?? "");
    setTopicCode(subject.code);
    setTopicTitle(subject.name);
    setTopicDescription(subject.description);
    setFeedback(null);
    setIsAddTopicOpen(true);
  }

  function formatTopicPath(subjectId: string): string {
    const path = findTopicPath(topicTree, subjectId);
    if (path.length === 0) return "";
    return path.map((t) => `${t.code} (${t.name})`).join(" / ");
  }

  function isTopicDescendant(
    candidateParentId: string,
    movingTopicId: string,
  ): boolean {
    if (candidateParentId === movingTopicId) return true;
    const byId = new Map(
      (authoring?.subjects ?? []).map((s) => [s.id, s.parentId]),
    );
    let cursor: string | null | undefined = candidateParentId;
    while (cursor) {
      if (cursor === movingTopicId) return true;
      cursor = byId.get(cursor) ?? null;
    }
    return false;
  }

  function openLessonEditor(lesson: AuthoringLesson) {
    router.push(
      `/admin/content/lessons/${lesson.id}/edit?programId=${encodeURIComponent(programId)}`,
    );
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

  function applyDirectLessonJson(rawText: string) {
    setCreateLessonJsonText(rawText);
    if (!rawText.trim()) return;
    try {
      const parsed = JSON.parse(rawText) as Record<string, unknown>;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return;
      }
      const extractedTitle =
        typeof parsed.title === "string"
          ? parsed.title.trim()
          : typeof parsed.lessonTitle === "string"
            ? parsed.lessonTitle.trim()
            : "";
      const extractedDescription =
        typeof parsed.description === "string"
          ? parsed.description.trim()
          : typeof parsed.summary === "string"
            ? parsed.summary.trim()
            : typeof parsed.subtitle === "string"
              ? parsed.subtitle.trim()
              : typeof parsed.overview === "string"
                ? parsed.overview.trim()
                : "";
      const extractedBody =
        typeof parsed.bodyMarkdown === "string"
          ? parsed.bodyMarkdown.trim()
          : typeof parsed.body_markdown === "string"
            ? parsed.body_markdown.trim()
            : extractedDescription || extractedTitle;
      const extractedMinutes =
        typeof parsed.estimatedMinutes === "number"
          ? parsed.estimatedMinutes
          : typeof parsed.estimated_minutes === "number"
            ? parsed.estimated_minutes
            : null;

      if (extractedTitle) setLessonTitle(extractedTitle);
      if (extractedDescription) {
        setLessonSummary(extractedDescription);
      } else if (extractedTitle) {
        setLessonSummary(extractedTitle);
      }
      if (extractedBody) setLessonBody(extractedBody);
      if (extractedMinutes && extractedMinutes > 0) {
        setLessonEstimatedMinutes(String(Math.round(extractedMinutes)));
      }
    } catch {
      // ignore incomplete JSON while typing
    }
  }

  const createLesson = useMutation({
    mutationFn: async () => {
      if (!activeSubject) throw new Error("Select a Subject first.");
      let parsedDirectJson: Record<string, unknown> | null = null;
      if (createLessonJsonText.trim()) {
        let parsed: unknown;
        try {
          parsed = JSON.parse(createLessonJsonText);
        } catch {
          throw new Error("Direct lesson JSON must be valid JSON.");
        }
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          throw new Error("Direct lesson JSON must be a JSON object.");
        }
        parsedDirectJson = parsed as Record<string, unknown>;
      }

      const effectiveTitle = lessonTitle.trim();
      const effectiveSummary = (lessonSummary.trim() || effectiveTitle).trim();
      const effectiveBody = (lessonBody.trim() || effectiveSummary).trim();

      const nextSortOrder =
        topicLessons.length > 0
          ? Math.max(...topicLessons.map((item) => item.sortOrder)) + 1
          : 0;

      const res = await api.POST("/content/lessons/drafts", {
        body: {
          subjectId: activeSubject.id,
          title: normalizeMath(effectiveTitle),
          summary: normalizeMath(effectiveSummary),
          bodyMarkdown: normalizeMath(effectiveBody),
          estimatedMinutes: Math.max(
            1,
            Number.parseInt(lessonEstimatedMinutes, 10) || 20,
          ),
          isFreePreview,
          sortOrder: nextSortOrder,
          ...(parsedDirectJson ? { document: parsedDirectJson } : {}),
        },
      });
      if (res.error || !res.data)
        throw new Error("Unable to create the lesson draft.");
      return { lessonId: res.data.lesson.id, importedJson: Boolean(parsedDirectJson) };
    },
    onSuccess: ({ lessonId, importedJson }) => {
      setSelectedLessonId(lessonId);
      setLessonTitle("");
      setLessonSummary("");
      setLessonBody("");
      setLessonEstimatedMinutes("20");
      setCreateLessonJsonText("");
      setCreateLessonJsonFileName("");
      setIsFreePreview(false);
      setEditingLessonId(null);
      setIsCreateLessonOpen(false);
      void refreshAuthoring();
      setFeedback(
        importedJson
          ? "Draft created from the JSON. Review it in the editor before publishing."
          : "Lesson draft created. Add content in the editor, then publish.",
      );
      router.push(
        `/admin/content/lessons/${lessonId}/edit?programId=${encodeURIComponent(programId)}`,
      );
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
          title: normalizeMath(lessonTitle.trim()),
          summary: normalizeMath(lessonSummary.trim()),
          bodyMarkdown: normalizeMath(lessonBody.trim()),
          ...(lessonSubjectId ? { subjectId: lessonSubjectId } : {}),
          estimatedMinutes: Math.max(
            1,
            Number.parseInt(lessonEstimatedMinutes, 10) || 20,
          ),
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
      setLessonSubjectId("");
      setLessonEstimatedMinutes("20");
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

  const moveLessonToTopic = useMutation({
    mutationFn: async ({
      lesson,
      targetSubjectId,
    }: {
      lesson: AuthoringLesson;
      targetSubjectId: string;
    }) => {
      const res = await api.PATCH("/content/lessons/{lessonId}", {
        params: { path: { lessonId: lesson.id } },
        body: {
          title: lesson.title,
          summary: lesson.summary,
          bodyMarkdown: lesson.bodyMarkdown,
          estimatedMinutes: lesson.estimatedMinutes ?? 20,
          subjectId: targetSubjectId,
        },
      });
      if (res.error) {
        throw new Error("Unable to move this lesson to the selected Topic.");
      }
      return targetSubjectId;
    },
    onSuccess: (targetSubjectId) => {
      setMovingLesson(null);
      setMoveTargetSubjectId("");
      setSelectedSubjectId(targetSubjectId);
      setFeedback("Lesson moved to the selected directory / Topic.");
      void refreshAuthoring();
    },
    onError: (error) => {
      setFeedback(
        error instanceof Error
          ? error.message
          : "Unable to move this lesson.",
      );
    },
  });

  const moveLessonOrder = useMutation({
    mutationFn: async ({
      lessonId,
      direction,
    }: {
      lessonId: string;
      direction: -1 | 1;
    }) => {
      const idx = topicLessons.findIndex((l) => l.id === lessonId);
      const targetIdx = idx + direction;
      if (idx < 0 || targetIdx < 0 || targetIdx >= topicLessons.length) {
        return;
      }
      const reordered = [...topicLessons];
      const [moved] = reordered.splice(idx, 1);
      if (!moved) return;
      reordered.splice(targetIdx, 0, moved);

      await Promise.all(
        reordered.map(async (item, sortOrder) => {
          if (item.sortOrder === sortOrder) return;
          const res = await api.PATCH("/content/lessons/{lessonId}", {
            params: { path: { lessonId: item.id } },
            body: {
              title: item.title,
              summary: item.summary,
              bodyMarkdown: item.bodyMarkdown,
              estimatedMinutes: item.estimatedMinutes ?? 20,
              sortOrder,
            },
          });
          if (res.error) {
            throw new Error("Unable to reorder lessons.");
          }
        }),
      );
    },
    onSuccess: () => {
      setFeedback("Lesson order updated.");
      void refreshAuthoring();
    },
    onError: (error) => {
      setFeedback(
        error instanceof Error ? error.message : "Unable to reorder lessons.",
      );
    },
  });

  const importDocument = useMutation({
    mutationFn: async () => {
      if (!activeLesson) throw new Error("Select a lesson first.");
      if (
        !previewDocument ||
        previewDocument.lessonId !== activeLesson.id ||
        previewDocument.sourceJson !== lessonDocumentJson
      ) {
        throw new Error("Preview this Lesson's current JSON before saving it as a draft.");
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
      const lock = await api.POST(
        "/content/lessons/{lessonId}/editor-lock",
        {
          params: { path: { lessonId: activeLesson.id } },
        },
      );
      if (lock.error || !lock.data?.acquired) {
        throw new Error(
          lock.data?.lockOwner
            ? `This lesson is being edited by ${lock.data.lockOwner}.`
            : "Unable to acquire the lesson edit lock.",
        );
      }
      const loaded = await api.GET("/content/lessons/{lessonId}/draft", {
        params: { path: { lessonId: activeLesson.id } },
      });
      if (loaded.error || !loaded.data) {
        throw new Error("Unable to load the lesson draft before importing JSON.");
      }
      const saved = await api.PUT("/content/lessons/{lessonId}/draft", {
        params: { path: { lessonId: activeLesson.id } },
        body: {
          version: loaded.data.version,
          subjectId: loaded.data.lesson.subjectId,
          title: loaded.data.lesson.title,
          summary: loaded.data.lesson.summary,
          bodyMarkdown: loaded.data.lesson.bodyMarkdown,
          isFreePreview: loaded.data.lesson.isFreePreview,
          estimatedMinutes: loaded.data.lesson.estimatedMinutes,
          sortOrder: loaded.data.lesson.sortOrder,
          document: document as Record<string, unknown>,
        },
      });
      if (saved.error || !saved.data) {
        const responseError = (saved as unknown as {
          error?: { message?: string | string[] };
        }).error;
        const message = Array.isArray(responseError?.message)
          ? responseError.message.join(" ")
          : responseError?.message;
        throw new Error(
          message || "Unable to save the imported JSON as a draft.",
        );
      }
      return saved.data.lesson.id;
    },
    onSuccess: (lessonId) => {
      setFeedback("JSON saved to the lesson draft. Review and publish it in the editor.");
      void refreshAuthoring();
      router.push(
        `/admin/content/lessons/${lessonId}/edit?programId=${encodeURIComponent(programId)}`,
      );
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
        "Loaded the saved JSON. Use the AI Master Prompt to draft source-grounded flashcards, then save the draft and publish from the editor.",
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
      if (isDedicatedLessonView) {
        navigateToTopic(activeSubject?.id ?? "");
      }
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
            parentId: topicParentEditId || null,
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
      setTopicParentEditId("");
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
    ? topicLessons.map((lesson, lessonIndex) => (
        <div key={lesson.id} className="relative min-h-36">
          <button
            type="button"
            onClick={() => navigateToLesson(lesson)}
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
              <MathText text={lesson.title} />
            </span>
          </button>
          {canManageContent && <div className="absolute right-2 top-2 flex items-center gap-1">
            {topicLessons.length > 1 && (
              <>
                <button
                  type="button"
                  aria-label={`Move ${lesson.title} earlier`}
                  title="Move earlier"
                  disabled={lessonIndex === 0 || moveLessonOrder.isPending}
                  onClick={() =>
                    moveLessonOrder.mutate({
                      lessonId: lesson.id,
                      direction: -1,
                    })
                  }
                  className="rounded-lg px-1.5 py-1 text-xs font-semibold text-ink-secondary hover:bg-surface-soft disabled:opacity-35 cursor-pointer"
                >
                  ←
                </button>
                <button
                  type="button"
                  aria-label={`Move ${lesson.title} later`}
                  title="Move later"
                  disabled={
                    lessonIndex === topicLessons.length - 1 ||
                    moveLessonOrder.isPending
                  }
                  onClick={() =>
                    moveLessonOrder.mutate({
                      lessonId: lesson.id,
                      direction: 1,
                    })
                  }
                  className="rounded-lg px-1.5 py-1 text-xs font-semibold text-ink-secondary hover:bg-surface-soft disabled:opacity-35 cursor-pointer"
                >
                  →
                </button>
              </>
            )}
            <button
              type="button"
              aria-label={`Move lesson ${lesson.title}`}
              onClick={() => {
                setMovingLesson(lesson);
                setMoveTargetSubjectId(lesson.subjectId);
              }}
              disabled={moveLessonToTopic.isPending}
              className="rounded-lg px-2 py-1 text-xs font-semibold text-ink-secondary hover:bg-surface-soft disabled:opacity-50 cursor-pointer"
            >
              Move
            </button>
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
            Build lesson drafts in the editor, then publish when they are ready.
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
            onClick={() => navigateToProgram("")}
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
                    onClick={() => navigateToProgram(program.id)}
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
                    <div className="p-4 space-y-4">
                      <div className="rounded-2xl border border-[var(--border-subtle)] bg-canvas p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h3 className="text-xs font-extrabold uppercase tracking-wider text-accent">
                              Exam Guidelines (Exam Requirements) &amp; Coverage
                            </h3>
                            <p className="text-[11px] text-ink-muted">
                              Guidelines added here appear as Exam Requirements for Reviewees.
                            </p>
                          </div>
                          {canManagePrograms && (
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setIsExamJsonOpen(true);
                                  setIsExamInfoOpen(false);
                                  if (!examProgramJsonText && program.examProgram) {
                                    setExamProgramJsonText(
                                      JSON.stringify(program.examProgram, null, 2),
                                    );
                                  }
                                }}
                                className="rounded-xl bg-accent px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
                              >
                                Import JSON
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (!isExamInfoOpen) {
                                    setEditExamGuidelines(
                                      program.examGuidelines ?? "",
                                    );
                                    setEditExamCoverage(
                                      program.examCoverage ?? "",
                                    );
                                  }
                                  setIsExamInfoOpen(true);
                                  setIsExamJsonOpen(false);
                                }}
                                className="rounded-xl border border-[var(--border-subtle)] bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:border-accent cursor-pointer"
                              >
                                {program.examGuidelines || program.examCoverage
                                  ? "Edit Text"
                                  : "Add Text"}
                              </button>
                            </div>
                          )}
                        </div>

                        {(isExamJsonOpen || isExamInfoOpen) ? (
                          createPortal(
                            <div
                              className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4"
                              onMouseDown={(event) => {
                                if (event.target === event.currentTarget) {
                                  setIsExamJsonOpen(false);
                                  setIsExamInfoOpen(false);
                                }
                              }}
                              onKeyDown={(event) => {
                                if (event.key === "Escape") {
                                  setIsExamJsonOpen(false);
                                  setIsExamInfoOpen(false);
                                }
                              }}
                            >
                              <section
                                role="dialog"
                                aria-modal="true"
                                aria-labelledby="exam-program-dialog-title"
                                className="w-full max-w-3xl max-h-[90vh] overflow-y-auto space-y-4 rounded-3xl border border-[var(--border-subtle)] bg-surface p-6 shadow-xl"
                              >
                                <div className="flex items-start justify-between gap-4">
                                  <div>
                                    <h2
                                      id="exam-program-dialog-title"
                                      className="font-display text-lg font-bold text-ink"
                                    >
                                      {isExamJsonOpen
                                        ? "Import Exam Program JSON"
                                        : "Edit Exam Requirements & Coverage"}
                                    </h2>
                                    <p className="mt-1 text-xs text-ink-secondary">
                                      {isExamJsonOpen
                                        ? "Upload or paste the Program's exam schedule and requirements."
                                        : "Update the requirements and exam coverage shown to Reviewees."}
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    autoFocus
                                    onClick={() => {
                                      setIsExamJsonOpen(false);
                                      setIsExamInfoOpen(false);
                                    }}
                                    className="shrink-0 rounded-xl border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-semibold text-ink cursor-pointer"
                                  >
                                    Close
                                  </button>
                                </div>
                                {isExamJsonOpen ? (
                                  <div className="space-y-3 pt-1">
                            <label className="block text-xs font-semibold text-ink-secondary">
                              Upload Exam Program JSON file
                              <input
                                type="file"
                                accept=".json,application/json"
                                onChange={async (event) => {
                                  const file = event.target.files?.[0];
                                  if (!file) return;
                                  try {
                                    const text = await file.text();
                                    JSON.parse(text);
                                    setExamProgramJsonText(text);
                                  } catch {
                                    setFeedback("Selected file is not valid JSON.");
                                  }
                                }}
                                className="mt-1 block w-full text-xs text-ink-secondary"
                              />
                            </label>
                            <label className="block text-xs font-semibold text-ink-secondary">
                              Or paste Exam Program JSON
                              <textarea
                                value={examProgramJsonText}
                                onChange={(e) =>
                                  setExamProgramJsonText(e.target.value)
                                }
                                aria-label="Exam Program JSON"
                                rows={8}
                                placeholder='{"document_metadata": {...}, "schedule": [...], "general_instructions": {...}, "allowed_calculators": {...}}'
                                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-surface px-3 py-2 font-mono text-xs text-ink"
                              />
                            </label>
                            <div className="rounded-xl border border-[var(--border-subtle)] bg-surface p-3 space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <div>
                                  <p className="text-xs font-bold text-ink">
                                    Exam Program AI Prompt
                                  </p>
                                  <p className="text-[11px] text-ink-muted">
                                    Convert a PRC Board Exam Program PDF/text into the JSON format above.
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setShowExamProgramPrompt((v) => !v)
                                  }
                                  className="shrink-0 rounded-xl border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-bold text-ink cursor-pointer"
                                >
                                  {showExamProgramPrompt
                                    ? "Hide prompt"
                                    : "View prompt"}
                                </button>
                              </div>
                              {showExamProgramPrompt && (
                                <div className="space-y-2 pt-1">
                                  <textarea
                                    readOnly
                                    value={EXAM_PROGRAM_AI_PROMPT}
                                    aria-label="Exam Program AI Prompt"
                                    rows={8}
                                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 font-mono text-xs text-ink"
                                  />
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      try {
                                        await navigator.clipboard.writeText(
                                          EXAM_PROGRAM_AI_PROMPT,
                                        );
                                        setFeedback(
                                          "Exam Program AI Prompt copied.",
                                        );
                                      } catch {
                                        setFeedback(
                                          "Clipboard access was blocked. Select and copy the prompt text.",
                                        );
                                      }
                                    }}
                                    className="rounded-xl bg-accent px-3.5 py-1.5 text-xs font-bold text-white cursor-pointer"
                                  >
                                    Copy prompt
                                  </button>
                                </div>
                              )}
                            </div>

                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setIsExamJsonOpen(false)}
                                className="rounded-xl border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-semibold text-ink cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={
                                  importProgramExamJson.isPending ||
                                  !examProgramJsonText.trim()
                                }
                                onClick={() =>
                                  importProgramExamJson.mutate(program.id)
                                }
                                className="rounded-xl bg-accent px-4 py-1.5 text-xs font-bold text-white disabled:opacity-60 cursor-pointer"
                              >
                                {importProgramExamJson.isPending
                                  ? "Importing..."
                                  : "Import Exam Program JSON"}
                              </button>
                            </div>
                                  </div>
                                ) : (
                                  <div className="space-y-3 pt-1">
                            <label className="block text-xs font-semibold text-ink-secondary">
                              Exam Guidelines (shown as Exam Requirements)
                              <textarea
                                value={editExamGuidelines}
                                onChange={(e) =>
                                  setEditExamGuidelines(e.target.value)
                                }
                                aria-label="Exam Guidelines (Exam Requirements)"
                                rows={4}
                                placeholder="e.g., Valid PRC calculator only; 70% passing rating; complete all 3 core subjects..."
                                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-surface px-3 py-2 text-xs text-ink"
                              />
                            </label>
                            <label className="block text-xs font-semibold text-ink-secondary">
                              Exam Coverage
                              <textarea
                                value={editExamCoverage}
                                onChange={(e) =>
                                  setEditExamCoverage(e.target.value)
                                }
                                aria-label="Exam Coverage"
                                rows={4}
                                placeholder="e.g., MSTE (35%), HGE (30%), PSAD (35%)..."
                                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-surface px-3 py-2 text-xs text-ink"
                              />
                            </label>
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setIsExamInfoOpen(false)}
                                className="rounded-xl border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-semibold text-ink cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={updateProgramExamInfo.isPending}
                                onClick={() =>
                                  updateProgramExamInfo.mutate(program.id)
                                }
                                className="rounded-xl bg-accent px-4 py-1.5 text-xs font-bold text-white disabled:opacity-60 cursor-pointer"
                              >
                                {updateProgramExamInfo.isPending
                                  ? "Saving..."
                                  : "Save Exam Requirements"}
                              </button>
                            </div>
                                  </div>
                                )}
                              </section>
                            </div>,
                            document.body,
                          )
                        ) : null}
                      </div>

                      {authoringLoading ? (
                        <p className="text-sm text-ink-muted">Loading topics...</p>
                      ) : (
                        <>
                          {activeSubject && (
                            <nav aria-label="Topic breadcrumb" className="mb-4 flex flex-wrap items-center gap-2 text-xs">
                              <button type="button" onClick={() => navigateToTopic("")} className="font-semibold text-accent hover:underline">
                                All Topics
                              </button>
                              {activeTopicPath.map((topic, index) => (
                                <span key={topic.id} className="flex items-center gap-2">
                                  {index >= 0 && <span className="text-ink-muted">/</span>}
                                  <button type="button" onClick={() => navigateToTopic(topic.id)} className="font-semibold text-ink-secondary hover:text-accent">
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
                                  onClick={() => navigateToTopic(subject.id)}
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
            onClick={() => navigateToProgram("")}
            className="font-semibold text-accent hover:underline"
          >
            All Programs
          </button>
          {activeProgram && (
            <span className="flex items-center gap-2">
              <span aria-hidden="true" className="text-ink-muted">
                /
              </span>
              <button
                type="button"
                onClick={() => navigateToProgram(activeProgram.id)}
                className="font-semibold text-ink-secondary hover:text-accent"
              >
                {activeProgram.code} — {activeProgram.name}
              </button>
            </span>
          )}
          {activeSubject && (
            <>
              <span aria-hidden="true" className="text-ink-muted">
                /
              </span>
            <button
              type="button"
              onClick={() => navigateToTopic("")}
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
                    !isDedicatedLessonView && index === activeTopicPath.length - 1
                      ? "page"
                      : undefined
                  }
                  onClick={() => navigateToTopic(topic.id)}
                  className="font-semibold text-ink-secondary hover:text-accent"
                >
                  {topic.name}
                </button>
              </span>
            ))}
            </>
          )}
          {isDedicatedLessonView && activeLesson && (
            <span className="flex items-center gap-2">
              <span aria-hidden="true" className="text-ink-muted">
                /
              </span>
              <span aria-current="page" className="font-bold text-ink">
                <MathText text={activeLesson.title} />
              </span>
            </span>
          )}
        </nav>
        {isDedicatedLessonView && activeLesson ? (
          <div className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-canvas p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => navigateToTopic(activeSubject?.id ?? "")}
                className="rounded-xl border border-[var(--border-subtle)] bg-surface px-3 py-1.5 text-xs font-semibold text-ink-secondary hover:border-accent hover:text-ink cursor-pointer"
              >
                ← Back to {activeSubject?.name ?? "Topic"}
              </button>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsLessonPreviewOpen(true)}
                  className="rounded-xl border border-[var(--border-subtle)] bg-surface px-3.5 py-2 text-xs font-bold text-ink hover:border-accent cursor-pointer"
                >
                  View preview
                </button>
                {canManageContent && (
                  <>
                    <button
                      type="button"
                      onClick={() => openLessonEditor(activeLesson)}
                      className="rounded-xl bg-accent px-3.5 py-2 text-xs font-bold text-white hover:bg-accent-hover cursor-pointer"
                    >
                      Edit content
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingLessonId(activeLesson.id);
                        setLessonTitle(activeLesson.title);
                        setLessonSummary(activeLesson.summary);
                        setLessonBody(activeLesson.bodyMarkdown ?? "");
                        setLessonSubjectId(activeLesson.subjectId);
                        setLessonEstimatedMinutes(
                          String(activeLesson.estimatedMinutes ?? 20),
                        );
                        setIsFreePreview(activeLesson.isFreePreview);
                      }}
                      className="rounded-xl border border-[var(--border-subtle)] bg-surface px-3.5 py-2 text-xs font-semibold text-ink hover:border-accent cursor-pointer"
                    >
                      Edit metadata
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMovingLesson(activeLesson);
                        setMoveTargetSubjectId(activeLesson.subjectId);
                      }}
                      className="rounded-xl border border-[var(--border-subtle)] bg-surface px-3.5 py-2 text-xs font-semibold text-ink hover:border-accent cursor-pointer"
                    >
                      Move
                    </button>
                    <button
                      type="button"
                      disabled={deleteLesson.isPending}
                      onClick={() => deleteLesson.mutate(activeLesson.id)}
                      className="rounded-xl border border-red-200 bg-surface px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 cursor-pointer"
                    >
                      Delete
                    </button>
                  </>
                )}
              </div>
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wide text-accent">
                {activeLesson.subjectCode}
                {activeLesson.isFreePreview
                  ? " · FREE PREVIEW"
                  : " · SUBSCRIPTION"}
                {" · ~"}
                {activeLesson.estimatedMinutes ?? 20} min
              </p>
              <h3 className="mt-1 font-display text-xl font-bold text-ink">
                <MathText text={activeLesson.title} />
              </h3>
              {activeLesson.summary && (
                <p className="mt-1 text-sm text-ink-secondary">
                  <MathText text={activeLesson.summary} />
                </p>
              )}
            </div>
          </div>
        ) : (
        <>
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
                  onClick={() => navigateToTopic(subject.id)}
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
        </>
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
                  Embedded document for <MathText text={activeLesson.title} />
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
                      ? "Saving draft..."
                      : "Save draft & open editor"}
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
                      <button
                        type="button"
                        onClick={() => {
                          const html = buildEmbeddedLessonHtml(
                            currentPreview.document,
                            `${activeLesson.subjectCode} · Embedded Lesson Preview`,
                          );
                          const blob = new Blob([html], { type: "text/html" });
                          const url = URL.createObjectURL(blob);
                          window.open(url, "_blank", "noopener,noreferrer");
                        }}
                        className="rounded-xl border border-[var(--border-subtle)] bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:border-accent cursor-pointer"
                      >
                        Open in new tab ↗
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
                  <iframe
                    title={`Staged HTML preview for ${activeLesson.title}`}
                    srcDoc={buildEmbeddedLessonHtml(
                      currentPreview.document,
                      `${activeLesson.subjectCode} · Embedded Lesson Preview`,
                    )}
                    sandbox="allow-scripts allow-same-origin"
                    className="h-[78vh] w-full rounded-2xl border border-[var(--border-subtle)] bg-white"
                  />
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
                <MathText text={lessonActionLesson.title} />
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
            <label className="block text-xs font-semibold text-ink-secondary">
              Exam Guidelines (optional, shown as Exam Requirements)
              <textarea
                value={programExamGuidelines}
                onChange={(event) =>
                  setProgramExamGuidelines(event.target.value)
                }
                aria-label="Exam Guidelines"
                rows={2}
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm text-ink"
              />
            </label>
            <label className="block text-xs font-semibold text-ink-secondary">
              Exam Coverage (optional)
              <textarea
                value={programExamCoverage}
                onChange={(event) => setProgramExamCoverage(event.target.value)}
                aria-label="Exam Coverage"
                rows={2}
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
            {!isEditingLesson && (
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-canvas p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-ink">
                      Create directly from Lesson JSON (optional)
                    </p>
                    <p className="text-[11px] text-ink-muted">
                      Upload or paste Lisensyado lesson JSON to auto-fill title,
                      description/summary, and start a draft with blocks, questions &amp; flashcards.
                    </p>
                  </div>
                  {createLessonJsonText.trim() && (
                    <button
                      type="button"
                      onClick={() => {
                        setCreateLessonJsonText("");
                        setCreateLessonJsonFileName("");
                      }}
                      className="text-[11px] font-semibold text-ink-secondary hover:text-ink cursor-pointer"
                    >
                      Clear JSON
                    </button>
                  )}
                </div>
                <input
                  type="file"
                  accept=".json,application/json"
                  aria-label="Upload Lesson JSON file"
                  onChange={async (event) => {
                    const file = event.target.files?.[0];
                    if (!file) return;
                    try {
                      const text = await file.text();
                      JSON.parse(text);
                      setCreateLessonJsonFileName(file.name);
                      applyDirectLessonJson(text);
                    } catch {
                      setFeedback("The selected file is not valid JSON.");
                    }
                  }}
                  className="block w-full text-xs text-ink-secondary"
                />
                {createLessonJsonFileName && (
                  <p className="text-[11px] font-semibold text-accent">
                    Loaded: {createLessonJsonFileName}
                  </p>
                )}
                <textarea
                  value={createLessonJsonText}
                  onChange={(event) => applyDirectLessonJson(event.target.value)}
                  aria-label="Direct lesson JSON"
                  rows={4}
                  placeholder='{"title": "...", "description": "...", "blocks": [...], "questions": [...], "flashcards": [...]}'
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-surface px-3 py-2 font-mono text-xs text-ink"
                />
              </div>
            )}
            {isEditingLesson && authoring?.subjects && authoring.subjects.length > 0 && (
              <label className="block text-xs font-semibold text-ink-secondary">
                Move to Topic / Subject
                <select
                  value={lessonSubjectId}
                  onChange={(event) => setLessonSubjectId(event.target.value)}
                  aria-label="Move to Topic / Subject"
                  className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm text-ink"
                >
                  {authoring.subjects.map((subj) => (
                    <option key={subj.id} value={subj.id}>
                      {formatTopicPath(subj.id) || `${subj.code} — ${subj.name}`}
                    </option>
                  ))}
                </select>
              </label>
            )}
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
              Estimated learning time (minutes)
              <input
                type="number"
                min={1}
                max={600}
                value={lessonEstimatedMinutes}
                onChange={(event) =>
                  setLessonEstimatedMinutes(event.target.value)
                }
                aria-label="Estimated learning time (minutes)"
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
                  setLessonEstimatedMinutes("20");
                  setCreateLessonJsonText("");
                  setCreateLessonJsonFileName("");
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
                    ? createLessonJsonText.trim()
                      ? "Creating draft..."
                      : "Creating draft..."
                    : createLessonJsonText.trim()
                      ? "Create draft from JSON"
                      : "Create lesson draft"}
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

      {movingLesson && authoring?.subjects && canManageContent && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !moveLessonToTopic.isPending) {
              setMovingLesson(null);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="move-lesson-title"
            className="w-full max-w-md space-y-4 rounded-3xl border border-[var(--border-subtle)] bg-surface p-6 shadow-xl"
          >
            <div>
              <h2
                id="move-lesson-title"
                className="font-display text-lg font-bold text-ink"
              >
                Move Lesson to Directory / Topic
              </h2>
              <p className="mt-1 text-xs text-ink-secondary">
                Moving <strong><MathText text={movingLesson.title} /></strong> will also move its
                linked questions and flashcards.
              </p>
            </div>
            <label className="block text-xs font-semibold text-ink-secondary">
              Destination Topic / Directory
              <select
                value={moveTargetSubjectId}
                onChange={(event) => setMoveTargetSubjectId(event.target.value)}
                aria-label="Destination Topic / Directory"
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm text-ink"
              >
                {authoring.subjects.map((subj) => (
                  <option key={subj.id} value={subj.id}>
                    {formatTopicPath(subj.id) || `${subj.code} — ${subj.name}`}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={moveLessonToTopic.isPending}
                onClick={() => setMovingLesson(null)}
                className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-semibold text-ink cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  moveLessonToTopic.isPending ||
                  !moveTargetSubjectId ||
                  moveTargetSubjectId === movingLesson.subjectId
                }
                onClick={() =>
                  moveLessonToTopic.mutate({
                    lesson: movingLesson,
                    targetSubjectId: moveTargetSubjectId,
                  })
                }
                className="rounded-xl bg-accent px-4 py-2 text-xs font-bold text-white disabled:opacity-50 cursor-pointer"
              >
                {moveLessonToTopic.isPending ? "Moving..." : "Move Lesson"}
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
              {isEditingTopic && authoring?.subjects && (
                <label className="block text-xs font-semibold text-ink-secondary">
                  Parent Directory / Topic
                  <select
                    value={topicParentEditId}
                    onChange={(event) =>
                      setTopicParentEditId(event.target.value)
                    }
                    aria-label="Parent Directory / Topic"
                    className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-2 text-sm text-ink"
                  >
                    <option value="">All Topics (Root)</option>
                    {authoring.subjects
                      .filter(
                        (subj) =>
                          topicToEditId &&
                          !isTopicDescendant(subj.id, topicToEditId),
                      )
                      .map((subj) => (
                        <option key={subj.id} value={subj.id}>
                          {formatTopicPath(subj.id) ||
                            `${subj.code} — ${subj.name}`}
                        </option>
                      ))}
                  </select>
                </label>
              )}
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
  onClose,
}: {
  lesson: AuthoringLesson;
  onClose: () => void;
}) {
  const savedDocQuery = useQuery({
    queryKey: ["content", "lesson-document", lesson.id],
    queryFn: async () => {
      const res = await api.GET(
        "/content/lessons/{lessonId}/embedded-document",
        {
          params: { path: { lessonId: lesson.id } },
        },
      );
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
              <MathText text={lesson.title} />
            </h2>
            {lesson.summary && (
              <p className="mt-1 text-sm text-ink-secondary">
                <MathText text={lesson.summary} />
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {htmlPreview && (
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

        {savedDocQuery.isLoading ? (
          <p className="rounded-2xl border border-[var(--border-subtle)] bg-canvas p-6 text-sm text-ink-secondary">
            Loading embedded lesson preview...
          </p>
        ) : !savedDocQuery.data ? (
          <p className="rounded-2xl border border-[var(--border-subtle)] bg-canvas p-6 text-sm text-ink-secondary">
            No embedded JSON document has been imported for this lesson yet.
          </p>
        ) : (
          <div className="h-[78vh] overflow-y-auto rounded-2xl border border-[var(--border-subtle)] bg-white">
            <EmbeddedLessonReader
              lessonId={lesson.id}
              programId=""
              initialDocument={savedDocQuery.data}
              previewMode
              authoringPreview
            />
          </div>
        )}
      </section>
    </div>
  );
}

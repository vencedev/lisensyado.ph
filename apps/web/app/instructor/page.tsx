"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { MathText } from "@/components/content/MathText";
import { WorkspaceShell } from "@/components/shell/WorkspaceShell";
import { api } from "@/lib/api";

type Tab = "lessons" | "questions" | "flashcards";

export default function InstructorStudioPage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>("lessons");
  const [selectedProgramId, setSelectedProgramId] = useState<string>("");

  const { data: user } = useQuery({
    queryKey: ["auth", "me"],
    queryFn: async () => {
      const res = await api.GET("/auth/me");
      return res.data ?? null;
    },
  });

  const { data: programs = [] } = useQuery({
    queryKey: ["programs"],
    queryFn: async () => {
      const res = await api.GET("/programs");
      return res.data ?? [];
    },
  });

  const programId = selectedProgramId || programs[0]?.id || "";
  const canAuthor = user?.role === "instructor" || user?.role === "admin";

  const { data: authoring, isLoading } = useQuery({
    queryKey: ["content", "authoring", programId],
    enabled: Boolean(programId) && canAuthor,
    queryFn: async () => {
      const res = await api.GET("/content/programs/{programId}/authoring", {
        params: { path: { programId } },
      });
      if (res.error) throw new Error("Failed to load authoring content");
      return res.data;
    },
  });

  const [subjectId, setSubjectId] = useState("");
  const activeSubjectId = subjectId || authoring?.subjects[0]?.id || "";

  // Lesson form
  const [lessonTitle, setLessonTitle] = useState("");
  const [lessonSummary, setLessonSummary] = useState("");
  const [lessonBody, setLessonBody] = useState("");
  const [lessonFree, setLessonFree] = useState(false);

  // Question form
  const [qType, setQType] = useState<"mcq" | "numerical">("mcq");
  const [qPrompt, setQPrompt] = useState("");
  const [qChoices, setQChoices] = useState("");
  const [qAnswer, setQAnswer] = useState("");
  const [qExplanation, setQExplanation] = useState("");
  const [qFree, setQFree] = useState(false);

  // Flashcard form
  const [fcFront, setFcFront] = useState("");
  const [fcBack, setFcBack] = useState("");
  const [fcFree, setFcFree] = useState(false);

  const [feedback, setFeedback] = useState<string | null>(null);

  const refreshAuthoring = () => {
    void queryClient.invalidateQueries({
      queryKey: ["content", "authoring", programId],
    });
  };

  const createLesson = useMutation({
    mutationFn: async () => {
      const res = await api.POST("/content/lessons", {
        body: {
          subjectId: activeSubjectId,
          title: lessonTitle,
          summary: lessonSummary,
          bodyMarkdown: lessonBody,
          isFreePreview: lessonFree,
          sortOrder: 0,
        },
      });
      if (res.error) throw new Error("Failed to create lesson");
    },
    onSuccess: () => {
      setLessonTitle("");
      setLessonSummary("");
      setLessonBody("");
      setFeedback("Lesson created.");
      refreshAuthoring();
    },
    onError: (err: Error) => setFeedback(err.message),
  });

  const deleteLesson = useMutation({
    mutationFn: async (lessonId: string) => {
      const res = await api.DELETE("/content/lessons/{lessonId}", {
        params: { path: { lessonId } },
      });
      if (res.error) throw new Error("Failed to delete lesson");
    },
    onSuccess: refreshAuthoring,
  });

  const createQuestion = useMutation({
    mutationFn: async () => {
      const choices =
        qType === "mcq"
          ? qChoices
              .split("\n")
              .map((s) => s.trim())
              .filter(Boolean)
          : undefined;
      const res = await api.POST("/content/questions", {
        body: {
          subjectId: activeSubjectId,
          type: qType,
          prompt: qPrompt,
          choices,
          answerKey: qAnswer,
          explanation: qExplanation,
          isFreePreview: qFree,
        },
      });
      if (res.error) throw new Error("Failed to create question");
    },
    onSuccess: () => {
      setQPrompt("");
      setQChoices("");
      setQAnswer("");
      setQExplanation("");
      setFeedback("Question created.");
      refreshAuthoring();
    },
    onError: (err: Error) => setFeedback(err.message),
  });

  const deleteQuestion = useMutation({
    mutationFn: async (questionId: string) => {
      const res = await api.DELETE("/content/questions/{questionId}", {
        params: { path: { questionId } },
      });
      if (res.error) throw new Error("Failed to delete question");
    },
    onSuccess: refreshAuthoring,
  });

  const createFlashcard = useMutation({
    mutationFn: async () => {
      const res = await api.POST("/content/flashcards", {
        body: {
          subjectId: activeSubjectId,
          front: fcFront,
          back: fcBack,
          isFreePreview: fcFree,
          sortOrder: 0,
        },
      });
      if (res.error) throw new Error("Failed to create flashcard");
    },
    onSuccess: () => {
      setFcFront("");
      setFcBack("");
      setFeedback("Flashcard created.");
      refreshAuthoring();
    },
    onError: (err: Error) => setFeedback(err.message),
  });

  const deleteFlashcard = useMutation({
    mutationFn: async (flashcardId: string) => {
      const res = await api.DELETE("/content/flashcards/{flashcardId}", {
        params: { path: { flashcardId } },
      });
      if (res.error) throw new Error("Failed to delete flashcard");
    },
    onSuccess: refreshAuthoring,
  });

  return (
    <WorkspaceShell title="Instructor Studio">
      {!canAuthor ? (
        <div className="rounded-[24px] border border-[#DCEAD5] bg-white p-6 text-sm text-[#5E7463] dark:border-[#273B2B] dark:bg-[#142017] dark:text-[#9BB59E]">
          Instructor or Admin role is required to author lessons, questions, and flashcards.
        </div>
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-[24px] border border-[#DCEAD5] bg-white p-5 dark:border-[#273B2B] dark:bg-[#142017]">
            <div className="flex flex-wrap items-center gap-2">
              {(["lessons", "questions", "flashcards"] as Tab[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTab(t)}
                  className={`rounded-full px-4 py-1.5 text-xs font-bold capitalize transition ${
                    tab === t
                      ? "bg-[#3E5F44] text-[#E8FFD7]"
                      : "bg-[#EEF5EA] text-[#3E5F44] dark:bg-[#1E3122] dark:text-[#9BB59E]"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
            <select
              value={programId}
              onChange={(e) => {
                setSelectedProgramId(e.target.value);
                setSubjectId("");
              }}
              className="rounded-xl border border-[#DCEAD5] bg-white px-3 py-2 text-xs font-semibold text-[#1E3524] dark:border-[#273B2B] dark:bg-[#19281D] dark:text-[#E8FFD7]"
            >
              {programs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} — {p.name}
                </option>
              ))}
            </select>
          </div>

          {feedback && (
            <div className="rounded-xl border border-[#C6E2BC] bg-[#E8FFD7]/60 px-4 py-2.5 text-xs font-semibold text-[#1E3524] dark:border-[#2E4D33] dark:bg-[#19281D] dark:text-[#93DA97]">
              {feedback}
            </div>
          )}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <section className="rounded-[24px] border border-[#DCEAD5] bg-white p-6 dark:border-[#273B2B] dark:bg-[#142017] lg:col-span-5">
              <h2 className="text-base font-bold text-[#1E3524] dark:text-[#E8FFD7]">
                New {tab.slice(0, -1)}
              </h2>
              <div className="mt-4 space-y-3 text-sm">
                <p className="text-[11px] leading-relaxed text-[#6C8A74] dark:text-[#7EB587]">
                  Use LaTeX for math throughout lessons, questions, choices,
                  answers, explanations, and flashcards: <code>\(...\)</code>{" "}
                  inline or <code>\[...\]</code> on a separate line.
                </p>
                <label className="block">
                  <span className="text-xs font-semibold text-[#5E7463] dark:text-[#9BB59E]">
                    Subject
                  </span>
                  <select
                    value={activeSubjectId}
                    onChange={(e) => setSubjectId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#DCEAD5] bg-white px-3 py-2 text-sm dark:border-[#273B2B] dark:bg-[#19281D]"
                  >
                    {(authoring?.subjects ?? []).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.code} — {s.name}
                      </option>
                    ))}
                  </select>
                </label>

                {tab === "lessons" && (
                  <>
                    <input
                      value={lessonTitle}
                      onChange={(e) => setLessonTitle(e.target.value)}
                      placeholder="Lesson title"
                      className="w-full rounded-xl border border-[#DCEAD5] px-3 py-2 dark:border-[#273B2B] dark:bg-[#19281D]"
                    />
                    <input
                      value={lessonSummary}
                      onChange={(e) => setLessonSummary(e.target.value)}
                      placeholder="Short summary"
                      className="w-full rounded-xl border border-[#DCEAD5] px-3 py-2 dark:border-[#273B2B] dark:bg-[#19281D]"
                    />
                    <textarea
                      value={lessonBody}
                      onChange={(e) => setLessonBody(e.target.value)}
                      placeholder="Lesson content (Markdown)"
                      rows={5}
                      className="w-full rounded-xl border border-[#DCEAD5] px-3 py-2 dark:border-[#273B2B] dark:bg-[#19281D]"
                    />
                    <label className="flex items-center gap-2 text-xs">
                      <input
                        type="checkbox"
                        checked={lessonFree}
                        onChange={(e) => setLessonFree(e.target.checked)}
                      />
                      Free preview
                    </label>
                    <button
                      type="button"
                      disabled={createLesson.isPending || !activeSubjectId}
                      onClick={() => createLesson.mutate()}
                      className="w-full rounded-xl bg-[#3E5F44] py-2.5 text-xs font-bold text-[#E8FFD7] disabled:opacity-50"
                    >
                      {createLesson.isPending ? "Saving..." : "Publish Lesson"}
                    </button>
                  </>
                )}

                {tab === "questions" && (
                  <>
                    <select
                      value={qType}
                      onChange={(e) =>
                        setQType(e.target.value as "mcq" | "numerical")
                      }
                      className="w-full rounded-xl border border-[#DCEAD5] bg-white px-3 py-2 dark:border-[#273B2B] dark:bg-[#19281D]"
                    >
                      <option value="mcq">Multiple Choice (MCQ)</option>
                      <option value="numerical">Numerical</option>
                    </select>
                    <textarea
                      value={qPrompt}
                      onChange={(e) => setQPrompt(e.target.value)}
                      placeholder="Question prompt"
                      rows={3}
                      className="w-full rounded-xl border border-[#DCEAD5] px-3 py-2 dark:border-[#273B2B] dark:bg-[#19281D]"
                    />
                    {qType === "mcq" && (
                      <textarea
                        value={qChoices}
                        onChange={(e) => setQChoices(e.target.value)}
                        placeholder="Choices (one per line)"
                        rows={4}
                        className="w-full rounded-xl border border-[#DCEAD5] px-3 py-2 dark:border-[#273B2B] dark:bg-[#19281D]"
                      />
                    )}
                    <input
                      value={qAnswer}
                      onChange={(e) => setQAnswer(e.target.value)}
                      placeholder="Exact answer key"
                      className="w-full rounded-xl border border-[#DCEAD5] px-3 py-2 dark:border-[#273B2B] dark:bg-[#19281D]"
                    />
                    <textarea
                      value={qExplanation}
                      onChange={(e) => setQExplanation(e.target.value)}
                      placeholder="Solution explanation"
                      rows={2}
                      className="w-full rounded-xl border border-[#DCEAD5] px-3 py-2 dark:border-[#273B2B] dark:bg-[#19281D]"
                    />
                    <label className="flex items-center gap-2 text-xs">
                      <input
                        type="checkbox"
                        checked={qFree}
                        onChange={(e) => setQFree(e.target.checked)}
                      />
                      Free preview
                    </label>
                    <button
                      type="button"
                      disabled={createQuestion.isPending || !activeSubjectId}
                      onClick={() => createQuestion.mutate()}
                      className="w-full rounded-xl bg-[#3E5F44] py-2.5 text-xs font-bold text-[#E8FFD7] disabled:opacity-50"
                    >
                      {createQuestion.isPending ? "Saving..." : "Add Question"}
                    </button>
                  </>
                )}

                {tab === "flashcards" && (
                  <>
                    <textarea
                      value={fcFront}
                      onChange={(e) => setFcFront(e.target.value)}
                      placeholder="Front prompt / formula name"
                      rows={3}
                      className="w-full rounded-xl border border-[#DCEAD5] px-3 py-2 dark:border-[#273B2B] dark:bg-[#19281D]"
                    />
                    <textarea
                      value={fcBack}
                      onChange={(e) => setFcBack(e.target.value)}
                      placeholder="Back answer / derivation"
                      rows={3}
                      className="w-full rounded-xl border border-[#DCEAD5] px-3 py-2 dark:border-[#273B2B] dark:bg-[#19281D]"
                    />
                    <p className="text-[11px] leading-relaxed text-[#6C8A74] dark:text-[#7EB587]">
                      Use LaTeX for formulas: <code>\(...\)</code> inline or{" "}
                      <code>\[...\]</code> on a separate line.
                    </p>
                    <label className="flex items-center gap-2 text-xs">
                      <input
                        type="checkbox"
                        checked={fcFree}
                        onChange={(e) => setFcFree(e.target.checked)}
                      />
                      Free preview
                    </label>
                    <button
                      type="button"
                      disabled={createFlashcard.isPending || !activeSubjectId}
                      onClick={() => createFlashcard.mutate()}
                      className="w-full rounded-xl bg-[#3E5F44] py-2.5 text-xs font-bold text-[#E8FFD7] disabled:opacity-50"
                    >
                      {createFlashcard.isPending ? "Saving..." : "Add Flashcard"}
                    </button>
                  </>
                )}
              </div>
            </section>

            <section className="rounded-[24px] border border-[#DCEAD5] bg-white p-6 dark:border-[#273B2B] dark:bg-[#142017] lg:col-span-7">
              <h2 className="text-base font-bold capitalize text-[#1E3524] dark:text-[#E8FFD7]">
                Published {tab}
              </h2>
              {isLoading ? (
                <div className="mt-4 h-40 animate-pulse rounded-xl bg-[#E8FFD7]/50 dark:bg-[#19281D]" />
              ) : (
                <div className="mt-4 divide-y divide-[#EEF5EA] dark:divide-[#273B2B]">
                  {tab === "lessons" &&
                    (authoring?.lessons ?? []).map((item) => (
                      <div
                        key={item.id}
                        className="flex items-start justify-between gap-4 py-3"
                      >
                        <div>
                          <span className="text-[11px] font-bold text-[#3E5F44] dark:text-[#93DA97]">
                            {item.subjectCode}
                            {item.isFreePreview ? " · FREE" : ""}
                          </span>
                          <p className="text-sm font-semibold">
                            <MathText text={item.title} />
                          </p>
                          <p className="text-xs text-[#5E7463] dark:text-[#9BB59E]">
                            <MathText text={item.summary} />
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => deleteLesson.mutate(item.id)}
                          className="text-xs font-semibold text-red-600 hover:underline"
                        >
                          Delete
                        </button>
                      </div>
                    ))}

                  {tab === "questions" &&
                    (authoring?.questions ?? []).map((item) => (
                      <div
                        key={item.id}
                        className="flex items-start justify-between gap-4 py-3"
                      >
                        <div>
                          <span className="text-[11px] font-bold text-[#3E5F44] dark:text-[#93DA97]">
                            {item.subjectCode} · {item.type.toUpperCase()} · v
                            {item.version}
                            {item.isFreePreview ? " · FREE" : ""}
                          </span>
                          <p className="text-sm font-semibold">
                            <MathText text={item.prompt} />
                          </p>
                          <p className="text-xs text-[#5E7463] dark:text-[#9BB59E]">
                            Answer: <MathText text={item.answerKey} />
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => deleteQuestion.mutate(item.id)}
                          className="text-xs font-semibold text-red-600 hover:underline"
                        >
                          Delete
                        </button>
                      </div>
                    ))}

                  {tab === "flashcards" &&
                    (authoring?.flashcards ?? []).map((item) => (
                      <div
                        key={item.id}
                        className="flex items-start justify-between gap-4 py-3"
                      >
                        <div>
                          <span className="text-[11px] font-bold text-[#3E5F44] dark:text-[#93DA97]">
                            {item.subjectCode}
                            {item.isFreePreview ? " · FREE" : ""}
                          </span>
                          <p className="text-sm font-semibold">
                            <MathText text={item.front} />
                          </p>
                          <p className="text-xs text-[#5E7463] dark:text-[#9BB59E]">
                            <MathText text={item.back} />
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => deleteFlashcard.mutate(item.id)}
                          className="text-xs font-semibold text-red-600 hover:underline"
                        >
                          Delete
                        </button>
                      </div>
                    ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </WorkspaceShell>
  );
}

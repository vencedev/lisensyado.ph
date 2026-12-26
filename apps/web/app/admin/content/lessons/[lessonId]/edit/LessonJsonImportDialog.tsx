"use client";

import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { MathText } from "@/components/content/MathText";
import { AI_MASTER_PROMPT } from "@/lib/ai-master-prompt";
import { buildEmbeddedLessonHtml } from "@/lib/embedded-lesson-html";
import { api } from "@/lib/api";

function isJsonObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function parseDocument(sourceJson: string): Record<string, unknown> {
  let document: unknown;
  try {
    document = JSON.parse(sourceJson);
  } catch {
    throw new Error("The selected text is not valid JSON.");
  }
  if (!isJsonObject(document)) {
    throw new Error("The imported JSON must be an object.");
  }
  return document;
}

export function LessonJsonImportDialog({
  lessonId,
  lessonTitle,
  disabled = false,
  onImport,
}: {
  lessonId: string;
  lessonTitle: string;
  disabled?: boolean;
  onImport: (document: Record<string, unknown>) => Promise<void>;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [sourceJson, setSourceJson] = useState("");
  const [fileName, setFileName] = useState("");
  const [showPrompt, setShowPrompt] = useState(false);
  const [promptMessage, setPromptMessage] = useState<string | null>(null);
  const [inputError, setInputError] = useState<string | null>(null);
  const previewImport = useMutation({
    mutationFn: async (source: string) => {
      const response = await api.POST(
        "/content/lessons/{lessonId}/embedded-document/preview",
        {
          params: { path: { lessonId } },
          body: { document: parseDocument(source) },
        },
      );
      if (response.error || !response.data) {
        const responseError = (response as unknown as {
          error?: { message?: string | string[] };
        }).error;
        const message = Array.isArray(responseError?.message)
          ? responseError.message.join(" ")
          : responseError?.message;
        throw new Error(
          message || "Unable to preview the embedded lesson document.",
        );
      }
      return { source, result: response.data };
    },
  });
  const loadSavedDocument = useMutation({
    mutationFn: async () => {
      const response = await api.GET(
        "/content/lessons/{lessonId}/embedded-document",
        { params: { path: { lessonId } } },
      );
      if (response.error || !response.data) {
        throw new Error("Unable to load the saved lesson document.");
      }
      const json = JSON.stringify(response.data, null, 2);
      if (!json) throw new Error("The saved lesson document is unreadable.");
      return json;
    },
    onSuccess: (json) => {
      setSourceJson(json);
      setFileName("");
      setInputError(null);
      previewImport.reset();
    },
  });
  const importDocument = useMutation({
    mutationFn: async () => {
      const preview = previewImport.data;
      if (!preview || preview.source !== sourceJson) {
        throw new Error("Preview this JSON before importing it.");
      }
      await onImport(parseDocument(sourceJson));
    },
    onSuccess: () => {
      setIsOpen(false);
      setSourceJson("");
      setFileName("");
      setShowPrompt(false);
      setPromptMessage(null);
      setInputError(null);
      previewImport.reset();
    },
  });
  const currentPreview =
    previewImport.data?.source === sourceJson
      ? previewImport.data.result
      : null;

  async function handleJsonFile(file: File | undefined) {
    if (!file) return;
    if (
      file.type &&
      file.type !== "application/json" &&
      file.type !== "text/json"
    ) {
      setInputError("Select a JSON file.");
      return;
    }
    if (!file.name.toLowerCase().endsWith(".json")) {
      setInputError("Select a file with a .json extension.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setInputError("JSON files must be 5 MB or smaller.");
      return;
    }
    try {
      const text = await file.text();
      parseDocument(text);
      setSourceJson(text);
      setFileName(file.name);
      setInputError(null);
      previewImport.reset();
    } catch (error) {
      setInputError(
        error instanceof Error
          ? error.message
          : "The selected file is not valid JSON.",
      );
    }
  }

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setIsOpen(true)}
        className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
      >
        Import JSON
      </button>
      {isOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-3 sm:p-4"
          onMouseDown={(event) => {
            if (
              event.target === event.currentTarget &&
              !importDocument.isPending
            ) {
              setIsOpen(false);
            }
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="lesson-json-import-title"
            className="max-h-[calc(100dvh-1.5rem)] w-full max-w-5xl space-y-4 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-xl sm:max-h-[calc(100dvh-2rem)] sm:p-6"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-indigo-600">
                  <MathText text={lessonTitle} />
                </p>
                <h2
                  id="lesson-json-import-title"
                  className="mt-1 text-lg font-bold text-slate-950"
                >
                  Import embedded JSON
                </h2>
                <p className="mt-1 text-xs text-slate-600">
                  Preview before importing. This replaces the embedded
                  document in the current draft; lesson metadata stays
                  unchanged. Items omitted from later JSON are not
                  automatically deleted.
                </p>
              </div>
              <button
                type="button"
                disabled={importDocument.isPending}
                onClick={() => setIsOpen(false)}
                aria-label="Close JSON import"
                className="rounded-lg px-2 py-1 text-sm font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-40"
              >
                Close
              </button>
            </div>

            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:p-4">
              <label
                htmlFor="lesson-json-import-file"
                className="block text-xs font-semibold text-slate-700"
              >
                Import a JSON file
              </label>
              <input
                id="lesson-json-import-file"
                type="file"
                accept=".json,application/json"
                onChange={(event) =>
                  void handleJsonFile(event.target.files?.[0])
                }
                className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-white file:px-3 file:py-2 file:text-xs file:font-semibold file:text-slate-700"
              />
              {fileName && (
                <p className="text-xs text-slate-500">Loaded: {fileName}</p>
              )}
              <button
                type="button"
                onClick={() => loadSavedDocument.mutate()}
                disabled={loadSavedDocument.isPending}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {loadSavedDocument.isPending
                  ? "Loading saved JSON..."
                  : "Load saved JSON"}
              </button>
              <textarea
                value={sourceJson}
                onChange={(event) => {
                  setSourceJson(event.target.value);
                  setInputError(null);
                  previewImport.reset();
                }}
                placeholder={'{"title":"Beam basics","blocks":[{"type":"heading","text":"Introduction"}],"questions":[],"flashcards":[]}'}
                aria-label="Embedded lesson JSON"
                className="min-h-48 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900"
              />
              {inputError && (
                <p role="alert" className="text-xs text-red-700">
                  {inputError}
                </p>
              )}
              {loadSavedDocument.error && (
                <p role="alert" className="text-xs text-red-700">
                  {loadSavedDocument.error.message}
                </p>
              )}
              {previewImport.error && (
                <p role="alert" className="text-xs text-red-700">
                  {previewImport.error.message}
                </p>
              )}
              {importDocument.error && (
                <p role="alert" className="text-xs text-red-700">
                  {importDocument.error.message}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => previewImport.mutate(sourceJson)}
                  disabled={!sourceJson.trim() || previewImport.isPending}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {previewImport.isPending ? "Validating..." : "Preview JSON"}
                </button>
                <button
                  type="button"
                  onClick={() => importDocument.mutate()}
                  disabled={
                    !currentPreview ||
                    previewImport.isPending ||
                    importDocument.isPending
                  }
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {importDocument.isPending ? "Saving draft..." : "Import into draft"}
                </button>
              </div>
            </div>

            {currentPreview && (
              <section
                aria-label="Imported JSON preview"
                className="space-y-3 rounded-xl border border-indigo-200 bg-slate-50 p-3 sm:p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-600">
                      Staged preview
                    </p>
                    <h3 className="mt-1 text-sm font-bold text-slate-900">
                      <MathText
                        text={
                          typeof currentPreview.document.title === "string" &&
                          currentPreview.document.title
                            ? currentPreview.document.title
                            : "Imported lesson"
                        }
                      />
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const html = buildEmbeddedLessonHtml(
                        currentPreview.document,
                        "Embedded Lesson Preview",
                      );
                      const url = URL.createObjectURL(
                        new Blob([html], { type: "text/html" }),
                      );
                      window.open(url, "_blank", "noopener,noreferrer");
                    }}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-indigo-400"
                  >
                    Open in new tab ↗
                  </button>
                </div>
                <p className="text-xs text-slate-700">
                  {currentPreview.questionCount} Question Bank/Practice
                  question{currentPreview.questionCount === 1 ? "" : "s"} and{" "}
                  {currentPreview.flashcardCount} Flash Card
                  {currentPreview.flashcardCount === 1 ? "" : "s"} will be
                  distributed to this Lesson&apos;s Subject and inherit its
                  free-preview setting.
                </p>
                {currentPreview.warnings.length > 0 && (
                  <ul className="list-disc space-y-1 pl-5 text-xs text-amber-800">
                    {currentPreview.warnings.map((warning, index) => (
                      <li key={`${index}-${warning}`}>{warning}</li>
                    ))}
                  </ul>
                )}
                <iframe
                  title={`Staged HTML preview for ${lessonTitle}`}
                  srcDoc={buildEmbeddedLessonHtml(
                    currentPreview.document,
                    "Embedded Lesson Preview",
                  )}
                  sandbox="allow-scripts allow-same-origin"
                  className="h-[55vh] w-full rounded-xl border border-slate-200 bg-white"
                />
              </section>
            )}

            <section className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    AI Master Prompt
                  </h3>
                  <p className="mt-1 text-xs text-slate-600">
                    Tailor source material into Lisensyado JSON, then paste or
                    upload the result.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPrompt((visible) => !visible)}
                  className="shrink-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-800"
                >
                  {showPrompt ? "Hide prompt" : "View prompt"}
                </button>
              </div>
              {showPrompt && (
                <div className="space-y-2">
                  <textarea
                    readOnly
                    value={AI_MASTER_PROMPT}
                    aria-label="AI Master Prompt"
                    className="min-h-64 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(AI_MASTER_PROMPT);
                        setPromptMessage("AI Master Prompt copied.");
                      } catch {
                        setPromptMessage(
                          "Clipboard access was blocked. Select and copy the prompt text.",
                        );
                      }
                    }}
                    className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white"
                  >
                    Copy prompt
                  </button>
                  {promptMessage && (
                    <p role="status" className="text-xs text-slate-600">
                      {promptMessage}
                    </p>
                  )}
                </div>
              )}
            </section>
          </section>
        </div>
      )}
    </>
  );
}

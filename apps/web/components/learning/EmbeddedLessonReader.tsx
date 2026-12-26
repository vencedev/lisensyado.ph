"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Fragment,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import {
  MathText,
  type MathTextHighlight,
} from "@/components/content/MathText";
import { lessonAssetUrl } from "@/lib/lesson-asset";
import { resolveLessonVideo } from "@/lib/lesson-video";
import { mathBlockText } from "@/components/content/math-segments";
import type { components } from "@/lib/api.types";
import { api } from "@/lib/api";

type LessonBlock = Record<string, unknown> & {
  id: string;
  type: string;
};

type ViewerPoint = { x: number; y: number };
type ViewerPointer = [number, ViewerPoint];
type ViewerGesture =
  | {
      kind: "pan";
      pointerId: number;
      startX: number;
      startY: number;
      startPan: ViewerPoint;
    }
  | {
      kind: "pinch";
      pointerIds: [number, number];
      startDistance: number;
      startScale: number;
      anchor: ViewerPoint;
    };

function ZoomableImageViewer({
  image,
  onClose,
}: {
  image: { url: string; alt: string; srcDoc?: string };
  onClose: () => void;
}) {
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const pointerPositionsRef = useRef(new Map<number, ViewerPoint>());
  const gestureRef = useRef<ViewerGesture | null>(null);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  function clampScale(nextScale: number) {
    return Math.min(8, Math.max(0.5, nextScale));
  }

  function changeScale(nextScale: number) {
    setScale(clampScale(nextScale));
  }

  function resetView() {
    setScale(1);
    setPan({ x: 0, y: 0 });
    pointerPositionsRef.current.clear();
    gestureRef.current = null;
  }

  function beginPan(pointerId: number, point: ViewerPoint) {
    gestureRef.current = {
      kind: "pan",
      pointerId,
      startX: point.x,
      startY: point.y,
      startPan: pan,
    };
  }

  function beginPinch(
    first: ViewerPointer,
    second: ViewerPointer,
    element: HTMLDivElement,
  ) {
    const bounds = element.getBoundingClientRect();
    const midpoint = {
      x: (first[1].x + second[1].x) / 2,
      y: (first[1].y + second[1].y) / 2,
    };
    const distance = Math.hypot(
      first[1].x - second[1].x,
      first[1].y - second[1].y,
    );

    gestureRef.current = {
      kind: "pinch",
      pointerIds: [first[0], second[0]],
      startDistance: Math.max(distance, 1),
      startScale: scale,
      anchor: {
        x: (midpoint.x - bounds.left - bounds.width / 2 - pan.x) / scale,
        y: (midpoint.y - bounds.top - bounds.height / 2 - pan.y) / scale,
      },
    };
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);

    const point = { x: event.clientX, y: event.clientY };
    const pointers = pointerPositionsRef.current;
    pointers.set(event.pointerId, point);

    if (pointers.size === 1) {
      beginPan(event.pointerId, point);
      return;
    }

    const [first, second] = Array.from(pointers.entries()).slice(0, 2);
    if (first && second) beginPinch(first, second, event.currentTarget);
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const pointers = pointerPositionsRef.current;
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

    const gesture = gestureRef.current;
    if (!gesture) return;

    if (gesture.kind === "pan") {
      if (gesture.pointerId !== event.pointerId) return;
      setPan({
        x: gesture.startPan.x + event.clientX - gesture.startX,
        y: gesture.startPan.y + event.clientY - gesture.startY,
      });
      return;
    }

    if (!gesture.pointerIds.includes(event.pointerId)) return;
    const first = pointers.get(gesture.pointerIds[0]);
    const second = pointers.get(gesture.pointerIds[1]);
    if (!first || !second) return;

    const bounds = event.currentTarget.getBoundingClientRect();
    const midpoint = {
      x: (first.x + second.x) / 2,
      y: (first.y + second.y) / 2,
    };
    const distance = Math.hypot(first.x - second.x, first.y - second.y);
    const nextScale = clampScale(
      gesture.startScale * (distance / gesture.startDistance),
    );

    setScale(nextScale);
    setPan({
      x:
        midpoint.x -
        bounds.left -
        bounds.width / 2 -
        gesture.anchor.x * nextScale,
      y:
        midpoint.y -
        bounds.top -
        bounds.height / 2 -
        gesture.anchor.y * nextScale,
    });
  }

  function handlePointerEnd(event: ReactPointerEvent<HTMLDivElement>) {
    const pointers = pointerPositionsRef.current;
    const gesture = gestureRef.current;
    pointers.delete(event.pointerId);

    if (
      !gesture ||
      (gesture.kind === "pan" && gesture.pointerId !== event.pointerId) ||
      (gesture.kind === "pinch" && !gesture.pointerIds.includes(event.pointerId))
    ) {
      return;
    }

    const remaining = Array.from(pointers.entries()).slice(0, 2);
    if (remaining.length >= 2) {
      beginPinch(remaining[0]!, remaining[1]!, event.currentTarget);
    } else if (remaining.length === 1) {
      beginPan(remaining[0]![0], remaining[0]![1]);
    } else {
      gestureRef.current = null;
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Maximized lesson image"
      className="fixed inset-0 z-[100] overflow-hidden bg-slate-950"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="absolute left-1/2 top-4 z-20 flex -translate-x-1/2 items-center gap-2 rounded-xl border border-white/20 bg-slate-900/95 p-1.5 shadow-xl">
        <button
          type="button"
          aria-label="Zoom out"
          onClick={() => changeScale(scale / 1.25)}
          className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-xl font-bold text-slate-950"
        >
          -
        </button>
        <button
          type="button"
          onClick={resetView}
          className="h-9 min-w-16 rounded-lg border border-white/20 px-2 text-xs font-bold text-white"
        >
          {Math.round(scale * 100)}%
        </button>
        <button
          type="button"
          aria-label="Zoom in"
          onClick={() => changeScale(scale * 1.25)}
          className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-xl font-bold text-slate-950"
        >
          +
        </button>
      </div>
      <button
        type="button"
        aria-label="Close maximized image"
        onClick={onClose}
        className="absolute right-4 top-4 z-20 rounded-lg bg-white px-3 py-2 text-sm font-bold text-slate-950 shadow"
      >
        Close
      </button>

      <div
        className="flex h-full w-full touch-none items-center justify-center overflow-hidden cursor-grab active:cursor-grabbing"
        onWheel={(event) => {
          event.preventDefault();
          changeScale(scale * (event.deltaY > 0 ? 0.9 : 1.1));
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onLostPointerCapture={handlePointerEnd}
      >
        {image.srcDoc ? (
          <iframe
            title={image.alt}
            sandbox=""
            srcDoc={image.srcDoc}
            className="pointer-events-none h-[calc(100vh-6rem)] w-[calc(100vw-2rem)] border-0 bg-white"
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})`,
              transformOrigin: "center",
            }}
          />
        ) : (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={image.url}
            alt={image.alt}
            crossOrigin="use-credentials"
            draggable={false}
            className="block max-h-[calc(100vh-6rem)] max-w-[calc(100vw-2rem)] select-none object-contain"
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})`,
              transformOrigin: "center",
            }}
          />
        )}
      </div>
    </div>
  );
}

type LessonAnnotation = {
  id: string;
  kind: string;
  blockId: string | null;
  startOffset: number | null;
  endOffset: number | null;
  selectedText: string | null;
  markdown: string | null;
  color: string | null;
  unavailable: boolean;
};

type TextSelectionAnchor = {
  blockId: string;
  startOffset: number;
  endOffset: number;
  selectedText: string;
  top: number;
  left: number;
};

function BlockText({ value }: { value: unknown }) {
  if (typeof value === "number") return <MathText text={String(value)} />;
  if (value && typeof value === "object") {
    const cell = value as { text?: unknown; lines?: unknown };
    return (
      <>
        {typeof cell.text === "string" && <MathText text={cell.text} />}
        {Array.isArray(cell.lines) &&
          cell.lines.map(
            (line, index) =>
              typeof line === "string" && (
                <span key={index} className="block">
                  <MathText text={line} />
                </span>
              ),
          )}
      </>
    );
  }
  return typeof value === "string" ? <MathText text={value} /> : null;
}

export function EmbeddedLessonReader({
  lessonId,
  programId,
  initialDocument,
  searchTarget,
  previewMode = false,
  authoringPreview = false,
}: {
  lessonId: string;
  programId: string;
  initialDocument?: { title?: unknown; blocks?: unknown[] } | null;
  searchTarget?: {
    lessonId: string;
    blockId: string;
    query: string;
  } | null;
  previewMode?: boolean;
  authoringPreview?: boolean;
}) {
  const [document, setDocument] = useState<{
    title?: unknown;
    blocks?: unknown[];
  } | null>(
    initialDocument ?? null,
  );
  const [error, setError] = useState<string | null>(null);
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [savedMessage, setSavedMessage] = useState<string | null>(null);
  const [annotations, setAnnotations] = useState<LessonAnnotation[]>([]);
  const [selectionAnchor, setSelectionAnchor] =
    useState<TextSelectionAnchor | null>(null);
  const [noteAnchor, setNoteAnchor] = useState<TextSelectionAnchor | null>(
    null,
  );
  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(null);
  const [previewView, setPreviewView] = useState<"preview" | "json">("preview");
  const [expandedImage, setExpandedImage] = useState<{
    url: string;
    alt: string;
    srcDoc?: string;
  } | null>(null);
  const noteInputRef = useRef<HTMLTextAreaElement>(null);
  const contentsMenuRef = useRef<HTMLDetailsElement>(null);
  const notesMenuRef = useRef<HTMLDetailsElement>(null);
  const [inlineAnswers, setInlineAnswers] = useState<Record<string, string>>({});
  const [inlineResults, setInlineResults] = useState<
    Record<string, components["schemas"]["PracticeResultDto"]>
  >({});
  const [flippedFlashcards, setFlippedFlashcards] = useState<
    Record<string, boolean>
  >({});
  const [previousLessonId, setPreviousLessonId] = useState(lessonId);
  const protectStudyContent = !authoringPreview;
  const inlinePracticeQuery = useQuery({
    queryKey: ["learning", "lesson-inline-questions", lessonId],
    enabled: Boolean(lessonId && !previewMode && !authoringPreview),
    queryFn: async () => {
      const res = await api.GET("/learning/lessons/{lessonId}/inline-questions", {
        params: { path: { lessonId } },
      });
      if (res.error) throw new Error("Unable to load inline practice questions.");
      return res.data;
    },
  });
  const inlineFlashcardsQuery = useQuery({
    queryKey: ["learning", "lesson-flashcards", lessonId],
    enabled: Boolean(lessonId && !previewMode && !authoringPreview),
    queryFn: async () => {
      const res = await api.GET("/learning/lessons/{lessonId}/flashcards", {
        params: { path: { lessonId } },
      });
      if (res.error) throw new Error("Unable to load lesson flashcards.");
      return res.data ?? [];
    },
  });
  const checkInlineAnswer = useMutation({
    mutationFn: async ({
      blockId,
      questionId,
      answer,
    }: {
      blockId: string;
      questionId: string;
      answer: string;
    }) => {
      const res = await api.POST("/learning/practice/check", {
        body: { questionId, answer },
      });
      if (res.error || !res.data) {
        throw new Error("Unable to check this answer.");
      }
      return { blockId, result: res.data };
    },
    onSuccess: ({ blockId, result }) => {
      setInlineResults((current) => ({ ...current, [blockId]: result }));
    },
  });

  function preventLessonCopy(event: {
    preventDefault: () => void;
  }) {
    if (!protectStudyContent) return;
    event.preventDefault();
    setSavedMessage("Copying lesson content is disabled.");
  }

  function preventLessonContextMenu(event: {
    preventDefault: () => void;
  }) {
    if (!protectStudyContent) return;
    event.preventDefault();
  }

  function preventLessonKeyboardCopy(event: {
    ctrlKey: boolean;
    metaKey: boolean;
    key: string;
    preventDefault: () => void;
  }) {
    if (!protectStudyContent) return;
    const key = event.key.toLowerCase();
    if (
      (event.ctrlKey || event.metaKey) &&
      (key === "c" || key === "x" || key === "p" || key === "s")
    ) {
      event.preventDefault();
      if (key === "c" || key === "x") {
        setSavedMessage("Copying lesson content is disabled.");
      }
    }
  }

  if (previousLessonId !== lessonId) {
    setPreviousLessonId(lessonId);
    setSelectionAnchor(null);
    setNoteAnchor(null);
    setSelectedTopicId(null);
  }

  useEffect(() => {
    let cancelled = false;
    if (initialDocument) {
      return () => {
        cancelled = true;
      };
    }
    const params = { params: { path: { lessonId } } };
    const documentRequest = authoringPreview
      ? api.GET("/content/lessons/{lessonId}/embedded-document", params)
      : api.GET("/learning/lessons/{lessonId}/document", params);
    documentRequest
      .then((result) => {
        if (cancelled) return;
        if (result.error) {
          setError("Unable to load the embedded lesson document.");
          return;
        }
        setDocument(result.data as { blocks?: unknown[] });
      });
    api
      .GET("/learning/lessons/{lessonId}/annotations", {
        params: { path: { lessonId } },
      })
      .then((result) => {
        if (!cancelled && !result.error) {
          setAnnotations((result.data ?? []) as typeof annotations);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [lessonId, initialDocument, authoringPreview]);

  function getTextSourceSegment(node: Node): HTMLElement | null {
    const element =
      node instanceof Element ? node : node.parentElement;
    return element?.closest<HTMLElement>("[data-source-text]") ?? null;
  }

  function getOffsetWithinSegment(
    segment: HTMLElement,
    node: Node,
    offset: number,
  ) {
    const range = window.document.createRange();
    range.selectNodeContents(segment);
    range.setEnd(node, offset);
    return range.toString().length;
  }

  function captureTextSelection() {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
      setSelectionAnchor(null);
      return;
    }

    const range = selection.getRangeAt(0);
    const startSegment = getTextSourceSegment(range.startContainer);
    const endSegment = getTextSourceSegment(range.endContainer);
    const startBlock = startSegment?.closest<HTMLElement>("[data-block-id]");
    const endBlock = endSegment?.closest<HTMLElement>("[data-block-id]");
    if (
      !startSegment ||
      !endSegment ||
      !startBlock ||
      startBlock !== endBlock
    ) {
      setSelectionAnchor(null);
      return;
    }

    const sourceText = startBlock.dataset.blockText ?? "";
    const sourceStart =
      Number(startSegment.dataset.sourceStart) +
      getOffsetWithinSegment(
        startSegment,
        range.startContainer,
        range.startOffset,
      );
    const sourceEnd =
      Number(endSegment.dataset.sourceStart) +
      getOffsetWithinSegment(endSegment, range.endContainer, range.endOffset);
    const selectedSource = sourceText.slice(sourceStart, sourceEnd);
    const selectedText = selectedSource.trim();
    if (!selectedText) {
      setSelectionAnchor(null);
      return;
    }

    const leadingWhitespace =
      selectedSource.length - selectedSource.trimStart().length;
    const startOffset = sourceStart + leadingWhitespace;
    const rect = range.getBoundingClientRect();
    setSelectedBlockId(startBlock.dataset.blockId ?? null);
    setNoteAnchor(null);
    setSelectionAnchor({
      blockId: startBlock.dataset.blockId ?? "",
      startOffset,
      endOffset: startOffset + selectedText.length,
      selectedText,
      top: Math.max(8, rect.top - 52),
      left: Math.max(8, Math.min(rect.left, window.innerWidth - 250)),
    });
  }

  async function saveAnnotation(
    kind: "highlight" | "marker" | "bookmark" | "markdown-note",
    anchor?: TextSelectionAnchor | null,
  ) {
    const textAnchor =
      anchor ?? (kind === "markdown-note" ? noteAnchor : selectionAnchor);
    const selectedText = textAnchor?.selectedText ?? "";
    const blockId = textAnchor?.blockId ?? selectedBlockId;
    if (!blockId) {
      setSavedMessage("Select a lesson block first.");
      return;
    }
    if ((kind === "highlight" || kind === "marker") && !textAnchor) {
      setSavedMessage("Select text to highlight or mark.");
      return;
    }
    if (kind === "markdown-note" && !note.trim()) {
      setSavedMessage("Write a note first.");
      return;
    }
    const result = await api.POST("/learning/lessons/{lessonId}/annotations", {
      params: { path: { lessonId } },
      body: {
        kind,
        blockId,
        startOffset: textAnchor?.startOffset,
        endOffset: textAnchor?.endOffset,
        selectedText: selectedText || undefined,
        markdown: kind === "markdown-note" ? note : undefined,
        color:
          kind === "highlight" || kind === "marker" ? "yellow" : undefined,
      },
    });
    setSavedMessage(result.error ? "Unable to save annotation." : "Annotation saved.");
    if (!result.error) {
      const listed = await api.GET("/learning/lessons/{lessonId}/annotations", {
        params: { path: { lessonId } },
      });
      if (!listed.error) {
        setAnnotations((listed.data ?? []) as LessonAnnotation[]);
      }
      if (kind === "highlight" || kind === "marker") {
        setSelectionAnchor(null);
        window.getSelection()?.removeAllRanges();
      }
      if (kind === "markdown-note") {
        setNote("");
        setNoteAnchor(null);
      }
    }
  }

  function openNoteEditor(anchor: TextSelectionAnchor) {
    setNoteAnchor(anchor);
    setSelectedBlockId(anchor.blockId);
    setSelectionAnchor(null);
    requestAnimationFrame(() => {
      if (notesMenuRef.current) {
        notesMenuRef.current.open = true;
      }
      noteInputRef.current?.focus();
    });
  }

  function highlightsForBlock(
    blockId: string,
    text?: string,
  ): MathTextHighlight[] {
    const highlights = annotations
      .filter(
        (annotation) =>
          !annotation.unavailable &&
          (annotation.kind === "highlight" || annotation.kind === "marker") &&
          annotation.blockId === blockId &&
          annotation.startOffset !== null &&
          annotation.endOffset !== null,
      )
      .map((annotation) => ({
        startOffset: annotation.startOffset!,
        endOffset: annotation.endOffset!,
      }));
    const query = searchTarget?.query.trim();
    if (
      searchTarget?.lessonId === lessonId &&
      searchTarget.blockId === blockId &&
      typeof text === "string" &&
      query
    ) {
      const startOffset = text.toLowerCase().indexOf(query.toLowerCase());
      if (startOffset >= 0) {
        highlights.push({
          startOffset,
          endOffset: startOffset + query.length,
        });
      }
    }
    return highlights;
  }

  function renderBlock(block: LessonBlock, index: number): ReactNode {
    const id = block.id;
    const isSearchTarget =
      searchTarget?.lessonId === lessonId && searchTarget.blockId === id;
    const common = {
      id,
      "data-block-id": id,
      "data-block-text":
        typeof block.text === "string" ? block.text : undefined,
      onClick: () => setSelectedBlockId(id),
      className: `scroll-mt-24 rounded-lg outline-offset-4 ${
        isSearchTarget ? "ring-2 ring-amber-400 bg-amber-50/60" : ""
      }`,
    };
    switch (block.type) {
      case "heading":
        return (
          <h2
            {...common}
            key={id || index}
            className={`${common.className} scroll-mt-28 mt-6 border-b border-[var(--border-subtle)] pb-2 text-lg leading-6 font-extrabold tracking-tight text-ink first:mt-0 sm:mt-8 sm:pb-3 sm:text-2xl sm:leading-7`}
          >
            {typeof block.text === "string" ? (
              <MathText
                text={block.text}
                highlights={highlightsForBlock(id, block.text)}
                trackSourceOffsets
              />
            ) : (
              <BlockText value={block.text} />
            )}
          </h2>
        );
      case "paragraph":
        return (
          <p
            {...common}
            key={id || index}
            className={`${common.className} mt-4 text-sm leading-5 text-ink-secondary sm:text-base sm:leading-7`}
          >
            {typeof block.text === "string" ? (
              <MathText
                text={block.text}
                highlights={highlightsForBlock(id, block.text)}
                trackSourceOffsets
              />
            ) : (
              <BlockText value={block.text} />
            )}
          </p>
        );
      case "list":
        return (
          <div
            {...common}
            key={id || index}
            className={`${common.className} my-3 rounded-xl border border-[var(--border-subtle)] bg-surface-soft/50 px-4 py-3 text-sm leading-5 sm:my-4 sm:px-5 sm:py-4 sm:text-base sm:leading-7`}
          >
            {typeof block.ordered === "boolean" && block.ordered ? (
              <ol className="ml-5 list-decimal space-y-2">
                {(Array.isArray(block.items) ? block.items : []).map((item, itemIndex) => (
                  <li key={`${typeof block.id === "string" ? block.id : "ordered"}-${itemIndex}`} className="pl-1 text-ink-secondary">
                    {typeof item === "string" ? (
                      <MathText text={item} />
                    ) : (
                      <BlockText value={item} />
                    )}
                  </li>
                ))}
              </ol>
            ) : (
              <ul className="ml-5 list-disc space-y-2">
                {(Array.isArray(block.items) ? block.items : []).map((item, itemIndex) => (
                  <li key={`${typeof block.id === "string" ? block.id : "unordered"}-${itemIndex}`} className="pl-1 text-ink-secondary">
                    {typeof item === "string" ? (
                      <MathText text={item} />
                    ) : (
                      <BlockText value={item} />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      case "math":
        return (
          <div
            {...common}
            key={id || index}
            className={`${common.className} my-4 overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-canvas px-3 py-4 text-center text-sm sm:my-5 sm:px-4 sm:py-5 sm:text-base`}
          >
            {typeof block.latex === "string" ? (
              <MathText text={mathBlockText(block.latex, block.display !== false)} />
            ) : (
              <BlockText value={block.latex} />
            )}
          </div>
        );
      case "callout":
        return (
          <aside
            {...common}
            key={id || index}
            className={`${common.className} my-4 rounded-r-xl border-l-4 border-accent bg-surface-soft px-4 py-3 text-sm leading-5 text-ink-secondary sm:my-5 sm:px-5 sm:py-4 sm:text-base sm:leading-7`}
          >
            {typeof block.text === "string" ? (
              <MathText
                text={block.text}
                highlights={highlightsForBlock(id, block.text)}
                trackSourceOffsets
              />
            ) : (
              <BlockText value={block.text} />
            )}
          </aside>
        );
      case "code":
        return (
          <div
            {...common}
            key={id || index}
            className={`${common.className} my-5 overflow-hidden rounded-xl border border-slate-800 bg-slate-950`}
          >
            {typeof block.language === "string" && block.language && (
              <div className="border-b border-slate-800 px-4 py-2 text-xs font-semibold text-slate-400">
                {block.language}
              </div>
            )}
            <pre className="overflow-x-auto p-4 text-sm text-slate-100">
              <code>{typeof block.text === "string" ? block.text : ""}</code>
            </pre>
          </div>
        );
      case "image":
        {
          const imageUrl =
            typeof block.assetId === "string"
              ? lessonAssetUrl(lessonId, block.assetId, authoringPreview)
              : typeof block.url === "string"
              ? block.url
              : typeof block.src === "string"
                ? block.src
                : typeof block.imageUrl === "string"
                  ? block.imageUrl
                  : typeof block.dataUrl === "string"
                    ? block.dataUrl
                    : typeof block.base64 === "string"
                      ? `data:image/png;base64,${block.base64}`
                      : null;
          return imageUrl ? (
          <figure
            {...common}
            key={id || index}
            className={`${common.className} my-5 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-white`}
          >
            <button
              type="button"
              aria-label={`Maximize image: ${typeof block.alt === "string" ? block.alt : "lesson image"}`}
              onClick={() =>
                setExpandedImage({
                  url: imageUrl,
                  alt: typeof block.alt === "string" ? block.alt : "Lesson image",
                })
              }
              className="relative block w-full cursor-zoom-in overflow-hidden bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={imageUrl}
                alt={typeof block.alt === "string" ? block.alt : ""}
                crossOrigin="use-credentials"
                className="block h-auto w-full"
              />
              <span className="absolute bottom-3 right-3 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-900 shadow-sm">
                Click image to view figure
              </span>
            </button>
            {typeof block.caption === "string" && block.caption && (
              <figcaption
                key={id ? `${id}-image-caption` : `image-caption-${index}`}
                className="border-t border-[var(--border-subtle)] px-4 py-3 text-center text-sm font-semibold text-slate-900"
              >
                <MathText text={block.caption} />
              </figcaption>
            )}
          </figure>
          ) : null;
        }
      case "table":
        return (
          <div
            {...common}
            key={id || index}
            className="my-5 overflow-x-auto rounded-xl border border-[var(--border-subtle)]"
          >
            <table className="w-full border-collapse text-sm">
              {Array.isArray(block.headers) && block.headers.length > 0 && (
                <thead className="bg-surface-soft">
                  <tr>
                    {block.headers.map((header, headerIndex) => (
                      <th key={`${typeof block.id === "string" ? block.id : "table"}-header-${headerIndex}`} className="border-b border-[var(--border-subtle)] px-3 py-2 text-left font-bold text-ink">
                        {typeof header === "string" ? (
                          <MathText text={header} />
                        ) : (
                          <BlockText value={header} />
                        )}
                      </th>
                    ))}
                  </tr>
                </thead>
              )}
              <tbody>
                {(Array.isArray(block.rows) ? block.rows : []).map((row, rowIndex) => (
                  <tr key={`${typeof block.id === "string" ? block.id : "table"}-row-${rowIndex}`} className="even:bg-canvas/40">
                    {(Array.isArray(row) ? row : []).map((cell, cellIndex) => (
                      <td key={`${typeof block.id === "string" ? block.id : "table"}-${rowIndex}-${cellIndex}`} className="border-b border-[var(--border-subtle)] px-3 py-2 text-ink-secondary last:border-r-0">
                        {typeof cell === "string" ? (
                          <MathText text={cell} />
                        ) : (
                          <BlockText value={cell} />
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      case "video":
        {
          const assetId =
            typeof block.assetId === "string" && block.assetId.trim()
              ? block.assetId.trim()
              : null;
          const customVideo =
            !assetId && typeof block.url === "string"
              ? resolveLessonVideo(block.url)
              : null;
          const videoSrc = assetId
            ? lessonAssetUrl(lessonId, assetId, authoringPreview)
            : customVideo?.src ?? null;
          if (!videoSrc) return null;
          const captionsAssetId =
            typeof block.captionsAssetId === "string" &&
            block.captionsAssetId.trim()
              ? block.captionsAssetId.trim()
              : null;
          return (
            <div
              {...common}
              key={id || index}
              className={`${common.className} my-5 overflow-hidden rounded-2xl border border-[var(--border-subtle)]`}
            >
              {assetId || customVideo?.kind === "video" ? (
                <video
                  key={videoSrc}
                  controls
                  playsInline
                  preload="metadata"
                  crossOrigin={assetId ? "use-credentials" : undefined}
                  aria-label={typeof block.title === "string" ? block.title : "Lesson video"}
                  className="aspect-video w-full bg-black"
                >
                  <source src={videoSrc} />
                  {captionsAssetId && (
                    <track
                      kind="captions"
                      src={lessonAssetUrl(lessonId, captionsAssetId, authoringPreview)}
                      srcLang="en"
                      label="English captions"
                      default
                    />
                  )}
                </video>
              ) : (
                <iframe
                  key={id || `video-${index}`}
                  title={typeof block.title === "string" ? block.title : "Lesson video"}
                  src={videoSrc}
                  allow="encrypted-media; picture-in-picture"
                  allowFullScreen
                  className="aspect-video w-full border-0"
                />
              )}
            </div>
          );
        }
      case "diagram":
        if (typeof block.svg !== "string") {
          const diagramId =
            typeof block.diagramId === "string" ? block.diagramId : null;
          return (
            <aside
              {...common}
              key={id || index}
              className={`${common.className} my-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900`}
            >
              Diagram SVG is missing
              {diagramId ? ` for "${diagramId}"` : ""}. Include a self-contained
              {" \"svg\""} string in this block.
            </aside>
          );
        }
        return (
          <figure
            {...common}
            key={id || index}
            className={`${common.className} my-5 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-white p-0`}
          >
            <div className="relative h-[240px] w-full overflow-hidden sm:h-[280px]">
              <iframe
                key={id || `diagram-${index}`}
                title={typeof block.alt === "string" ? block.alt : "Technical diagram"}
                sandbox=""
                srcDoc={`<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:;"><style>html,body{margin:0;width:100%;height:100%;overflow:hidden}svg{display:block;width:100%;height:100%}</style></head><body>${block.svg}</body></html>`}
                className="pointer-events-none block h-full w-full border-0 bg-white"
              />
              <button
                type="button"
                aria-label={`Maximize diagram: ${typeof block.alt === "string" ? block.alt : "technical diagram"}`}
                onClick={() =>
                  setExpandedImage({
                    url: "",
                    alt: typeof block.alt === "string" ? block.alt : "Technical diagram",
                    srcDoc: `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:;"><style>html,body{margin:0;width:100%;height:100%;overflow:hidden}svg{display:block;width:100%;height:100%}</style></head><body>${block.svg}</body></html>`,
                  })
                }
                className="absolute inset-0 cursor-zoom-in focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                <span className="absolute bottom-3 right-3 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-900 shadow-sm">
                  Click image to view figure
                </span>
              </button>
            </div>
            {typeof block.caption === "string" && (
              <figcaption
                key={id ? `${id}-diagram-caption` : `diagram-caption-${index}`}
                className="border-t border-[var(--border-subtle)] px-4 py-3 text-center text-sm font-semibold text-slate-900"
              >
                <MathText text={block.caption} />
              </figcaption>
            )}
          </figure>
        );
      case "columns":
        return (
          <div {...common} key={id || index} className="my-5 grid grid-cols-1 gap-3 md:grid-cols-2">
            {(Array.isArray(block.columns) ? block.columns : []).map((column, columnIndex) => (
              <div key={`${typeof block.id === "string" ? block.id : "columns"}-${columnIndex}`} className="rounded-xl border border-[var(--border-subtle)] bg-surface-soft/50 p-4 text-sm leading-5 text-ink-secondary sm:text-base sm:leading-7">
                {typeof column === "string" ? (
                  <MathText text={column} />
                ) : (
                  <BlockText value={column} />
                )}
              </div>
            ))}
          </div>
        );
      case "question": {
        const itemKey = typeof block.itemKey === "string" ? block.itemKey : "";
        const questionId =
          typeof block.questionId === "string"
            ? block.questionId
            : inlinePracticeQuery.data?.find(
                (question) => question.sourceItemId === itemKey,
              )?.id ?? "";
        const question = inlinePracticeQuery.data?.find(
          (item) => item.id === questionId,
        );
        const prompt =
          question?.prompt ??
          (previewMode ? (block.prompt as string | undefined) : undefined);
        const choices =
          question?.choices ??
          (previewMode && Array.isArray(block.choices)
            ? block.choices.filter(
                (choice): choice is string => typeof choice === "string",
              )
            : []);
        const answer = inlineAnswers[id] ?? "";
        const result = inlineResults[id];
        const blockAssetId =
          typeof block.assetId === "string" && block.assetId.trim()
            ? block.assetId.trim()
            : null;
        const problemImageUrl = blockAssetId
          ? lessonAssetUrl(lessonId, blockAssetId, authoringPreview)
          : null;
        const groupId =
          typeof block.groupId === "string" ? block.groupId.trim() : "";
        const rawGroups = Array.isArray(
          (displayedDocument as Record<string, unknown> | undefined)
            ?.questionGroups,
        )
          ? ((displayedDocument as Record<string, unknown>)
              .questionGroups as Array<{
              id: string;
              label?: string;
              stem?: string;
              image?: {
                assetId?: string;
                url?: string;
                alt?: string;
                caption?: string;
              };
            }>)
          : [];
        const matchedGroup = groupId
          ? rawGroups.find((g) => g.id === groupId)
          : undefined;
        const groupImageSrc = matchedGroup?.image?.assetId
          ? lessonAssetUrl(lessonId, matchedGroup.image.assetId, authoringPreview)
          : matchedGroup?.image?.url ?? null;
        return (
          <section
            {...common}
            key={id || index}
            className={`${common.className} my-5 rounded-2xl border border-indigo-200 bg-indigo-50/60 p-4 sm:p-5`}
          >
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold uppercase tracking-wide text-indigo-800">
                Practice question
              </p>
              {groupId && (
                <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold uppercase text-indigo-800">
                  <MathText text={matchedGroup?.label || groupId} />
                </span>
              )}
            </div>
            {matchedGroup && (matchedGroup.stem || groupImageSrc) && (
              <div className="mb-3 rounded-xl border border-indigo-200/80 bg-white/80 p-3 space-y-2">
                {matchedGroup.stem && (
                  <div className="text-xs leading-relaxed text-slate-700">
                    <MathText text={matchedGroup.stem} />
                  </div>
                )}
                {groupImageSrc && (
                  <figure className="overflow-hidden rounded-lg border border-slate-200 bg-white p-2 text-center">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={groupImageSrc}
                      alt={matchedGroup.image?.alt || matchedGroup.label || groupId}
                      crossOrigin={matchedGroup.image?.assetId ? "use-credentials" : undefined}
                      className="mx-auto max-h-60 object-contain"
                    />
                    {matchedGroup.image?.caption && (
                      <figcaption className="mt-1.5 text-xs text-slate-600">
                        <MathText text={matchedGroup.image.caption} />
                      </figcaption>
                    )}
                  </figure>
                )}
              </div>
            )}
            <div className="text-sm leading-6 text-ink">
              {prompt ? <MathText text={prompt} /> : <p>Loading question…</p>}
            </div>
            {problemImageUrl && (
              <figure className="mt-3 overflow-hidden rounded-xl border border-indigo-200/80 bg-white p-2.5 text-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={problemImageUrl}
                  alt={
                    typeof block.imageAlt === "string" && block.imageAlt
                      ? block.imageAlt
                      : "Problem diagram"
                  }
                  crossOrigin={blockAssetId ? "use-credentials" : undefined}
                  className="mx-auto max-h-64 object-contain"
                />
                {typeof block.imageCaption === "string" && block.imageCaption && (
                  <figcaption className="mt-1.5 text-xs text-slate-600">
                    <MathText text={block.imageCaption} />
                  </figcaption>
                )}
              </figure>
            )}
            {question?.type === "mcq" || (previewMode && choices.length > 0) ? (
              <div className="mt-3 space-y-2">
                {choices.map((choice, choiceIndex) => (
                  <button
                    key={`${id}-${choiceIndex}`}
                    type="button"
                    aria-pressed={answer === choice}
                    disabled={Boolean(result) || !questionId}
                    onClick={() =>
                      setInlineAnswers((current) => ({
                        ...current,
                        [id]: choice,
                      }))
                    }
                    className={`block w-full rounded-xl border px-3 py-2 text-left text-sm ${
                      answer === choice
                        ? "border-indigo-500 bg-white"
                        : "border-indigo-100 bg-white/70"
                    }`}
                  >
                    <MathText text={choice} />
                  </button>
                ))}
              </div>
            ) : (
              <label className="mt-3 block text-xs font-semibold text-slate-600">
                Your answer
                <input
                  value={answer}
                  disabled={Boolean(result) || !questionId}
                  onChange={(event) =>
                    setInlineAnswers((current) => ({
                      ...current,
                      [id]: event.target.value,
                    }))
                  }
                  className="mt-1 w-full rounded-xl border border-indigo-200 bg-white px-3 py-2 text-sm"
                />
              </label>
            )}
            {questionId && (
              <button
                type="button"
                disabled={!answer.trim() || Boolean(result) || checkInlineAnswer.isPending}
                onClick={() =>
                  checkInlineAnswer.mutate({
                    blockId: id,
                    questionId,
                    answer,
                  })
                }
                className="mt-3 rounded-xl bg-indigo-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-40"
              >
                {checkInlineAnswer.isPending ? "Checking…" : "Check answer"}
              </button>
            )}
            {result && (
              <div
                role="status"
                className={`mt-3 rounded-xl p-3 text-sm ${
                  result.correct
                    ? "bg-emerald-100 text-emerald-900"
                    : "bg-rose-100 text-rose-900"
                }`}
              >
                <p className="font-bold">{result.correct ? "Correct" : "Try again next time"}</p>
                <p className="mt-1"><MathText text={result.explanation} /></p>
              </div>
            )}
            {checkInlineAnswer.isError && (
              <p role="alert" className="mt-2 text-xs text-red-700">
                {checkInlineAnswer.error.message}
              </p>
            )}
          </section>
        );
      }
      case "toc": {
        const allBlocks = Array.isArray(displayedDocument?.blocks)
          ? (displayedDocument.blocks as LessonBlock[])
          : [];
        const tocItems = allBlocks
          .filter((b) => b.type === "heading" && typeof b.text === "string" && b.text.trim())
          .map((b) => ({
            blockId: b.id,
            text: (b.text as string).trim(),
            level: typeof b.level === "number" ? b.level : 2,
          }));
        const tocTitle =
          typeof block.title === "string" && block.title.trim()
            ? block.title.trim()
            : "Table of Contents";
        return (
          <nav
            {...common}
            key={id || index}
            aria-label={tocTitle}
            className={`${common.className} my-5 rounded-2xl border border-[var(--border-subtle)] bg-surface-soft/50 p-4 sm:p-5`}
          >
            <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-accent">
              <MathText text={tocTitle} />
            </p>
            {tocItems.length === 0 ? (
              <p className="mt-2 text-xs text-ink-muted">
                No section headings yet.
              </p>
            ) : (
              <ol className="mt-3 space-y-1.5 text-sm">
                {tocItems.map((item, tocIndex) => (
                  <li
                    key={`${item.blockId ?? tocIndex}`}
                    style={{
                      paddingLeft: `${Math.max(0, ((item.level ?? 2) - 2) * 14)}px`,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        const targetId = item.blockId;
                        if (!targetId) return;
                        if (selectedTopicId && !previewMode)
                          setSelectedTopicId(null);
                        window.requestAnimationFrame(() => {
                          const targetEl =
                            window.document.querySelector<HTMLElement>(
                              `[data-block-id="${CSS.escape(targetId)}"]`,
                            );
                          targetEl?.scrollIntoView({
                            behavior: window.matchMedia(
                              "(prefers-reduced-motion: reduce)",
                            ).matches
                              ? "auto"
                              : "smooth",
                            block: "start",
                          });
                        });
                      }}
                      className="text-left font-semibold text-ink hover:text-accent hover:underline cursor-pointer"
                    >
                      <MathText text={item.text ?? ""} />
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </nav>
        );
      }
      case "flashcard": {
        const itemKey = typeof block.itemKey === "string" ? block.itemKey : "";
        const cardId =
          typeof block.flashcardId === "string"
            ? block.flashcardId
            : inlineFlashcardsQuery.data?.find(
                (card) => card.sourceItemId === itemKey,
              )?.id ?? "";
        const card = inlineFlashcardsQuery.data?.find(
          (item) => item.id === cardId,
        );
        const isFlipped = flippedFlashcards[id] ?? false;
        const text = card
          ? isFlipped
            ? card.back
            : card.front
          : previewMode && typeof block.front === "string"
            ? isFlipped && typeof block.back === "string"
              ? block.back
              : block.front
            : "";
        return (
          <button
            {...common}
            key={id || index}
            type="button"
            disabled={!card && !previewMode}
            onClick={() =>
              setFlippedFlashcards((current) => ({
                ...current,
                [id]: !isFlipped,
              }))
            }
            className={`${common.className} my-5 min-h-32 w-full rounded-2xl border border-amber-200 bg-amber-50 p-5 text-left text-base font-semibold text-amber-950 shadow-sm`}
          >
            <span className="mb-3 block text-xs font-bold uppercase tracking-wide text-amber-800">
              Flashcard · {isFlipped ? "Back" : "Front"} · tap to flip
            </span>
            {text ? <MathText text={text} /> : "Loading flashcard…"}
          </button>
        );
      }
      default:
        return null;
    }
  }

  const displayedDocument = initialDocument ?? document;
  useEffect(() => {
    const query = searchTarget?.query.trim();
    if (
      !searchTarget ||
      searchTarget.lessonId !== lessonId ||
      !displayedDocument ||
      !query
    ) {
      return;
    }

    const blocks = Array.from(
      window.document.querySelectorAll<HTMLElement>("[data-block-id]"),
    );
    const normalizedQuery = query.toLowerCase();
    const targetBlock =
      blocks.find(
        (block) => block.dataset.blockId === searchTarget.blockId,
      ) ??
      blocks.find((block) =>
        block.textContent?.toLowerCase().includes(normalizedQuery),
      );
    if (!targetBlock) return;

    const matchingText = Array.from(
      targetBlock.querySelectorAll<HTMLElement>("mark"),
    ).find((mark) =>
      mark.textContent?.toLowerCase().includes(normalizedQuery),
    );
    (matchingText ?? targetBlock).scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
      block: "center",
    });
  }, [displayedDocument, lessonId, searchTarget]);

  if (error && !initialDocument)
    return <p className="text-sm text-red-700">{error}</p>;
  if (!displayedDocument)
    return <p className="text-sm text-ink-muted">Loading lesson document...</p>;

  if (previewMode) {
    const blocks = (displayedDocument.blocks ?? []) as LessonBlock[];
    const headingBlocks = blocks.filter(
      (block) => block.type === "heading" && typeof block.text === "string",
    );
    const headerInfo = blocks.find(
      (block) =>
        block.id === "header-info" && typeof block.text === "string",
    );
    const title =
      typeof displayedDocument.title === "string" &&
      displayedDocument.title
        ? displayedDocument.title
        : "Imported lesson";
    const sourceWarnings = Array.isArray(
      (displayedDocument as unknown as { warnings?: unknown }).warnings,
    )
      ? ((displayedDocument as unknown as { warnings: string[] }).warnings)
      : [];

    return (
      <>
      <div className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-white">
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-slate-950 px-4 py-3">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
            Lesson preview
          </span>
          <div className="inline-flex rounded-lg bg-slate-800 p-1" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={previewView === "preview"}
              onClick={() => setPreviewView("preview")}
              className={`rounded-md px-3 py-1.5 text-xs font-bold ${
                previewView === "preview"
                  ? "bg-white text-slate-950"
                  : "text-slate-300"
              }`}
            >
              Rendered
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={previewView === "json"}
              onClick={() => setPreviewView("json")}
              className={`rounded-md px-3 py-1.5 text-xs font-bold ${
                previewView === "json"
                  ? "bg-white text-slate-950"
                  : "text-slate-300"
              }`}
            >
              JSON source
            </button>
          </div>
        </div>

        {previewView === "json" ? (
          <pre className="max-h-[620px] overflow-auto bg-slate-950 p-5 text-xs leading-6 text-slate-200">
            {JSON.stringify(displayedDocument, null, 2)}
          </pre>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-[220px_minmax(0,1fr)]">
            {headingBlocks.length > 0 && (
              <aside className="border-b border-[var(--border-subtle)] bg-slate-50 p-4 lg:border-b-0 lg:border-r">
                <p className="mb-3 text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                  Table of contents
                </p>
                <nav aria-label="Lesson sections" className="space-y-1">
                  {headingBlocks.map((block, headingIndex) => (
                    <button
                      type="button"
                      key={typeof block.id === "string" ? block.id : `preview-heading-${headingIndex}`}
                      onClick={() =>
                        window.document
                          .getElementById(block.id)
                          ?.scrollIntoView({ behavior: "smooth" })
                      }
                      className="block w-full truncate rounded-lg px-2 py-2 text-left text-xs font-semibold text-slate-600 hover:bg-white hover:text-slate-950"
                    >
                      <MathText text={block.text as string} />
                    </button>
                  ))}
                </nav>
              </aside>
            )}
            <main className="min-w-0">
              <header className="bg-gradient-to-br from-slate-950 via-slate-800 to-slate-700 px-6 py-8 text-white sm:px-8">
                <div className="mb-3 flex flex-wrap gap-2 text-[11px] font-bold">
                  <span className="rounded-md border border-white/15 bg-white/10 px-2 py-1">
                    Embedded Lesson JSON
                  </span>
                  <span className="rounded-md border border-emerald-400/25 bg-emerald-500/20 px-2 py-1 text-emerald-100">
                    {blocks.length} blocks
                  </span>
                </div>
                <h1 className="text-2xl font-extrabold leading-tight sm:text-3xl">
                  <MathText text={title} />
                </h1>
                {headerInfo && (
                  <p className="mt-2 text-sm text-slate-300">
                    <MathText text={headerInfo.text as string} />
                  </p>
                )}
              </header>
              {sourceWarnings.length > 0 && (
                <div className="border-b border-amber-200 bg-amber-50 px-6 py-3 text-xs text-amber-900">
                  {sourceWarnings.map((warning, index) => (
                    <p key={`warning-${index}`}>{warning}</p>
                  ))}
                </div>
              )}
              <article className="space-y-1 px-6 py-7 text-slate-700 sm:px-8">
                {protectStudyContent && (
                  <p className="mb-4 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700">
                    Study material copying is disabled.
                  </p>
                )}
                {blocks
                  .filter((block) => block.id !== "header-info")
                  .map((block, index) => (
                    <Fragment
                      key={`${typeof block.id === "string" ? block.id : "block"}-${index}`}
                    >
                      {renderBlock(block, index)}
                    </Fragment>
                  ))}
              </article>
            </main>
          </div>
        )}
      </div>
      {expandedImage && (
        <ZoomableImageViewer
          image={expandedImage}
          onClose={() => setExpandedImage(null)}
        />
      )}
      </>
    );
  }

  const contentBlocks = (displayedDocument.blocks ?? []) as LessonBlock[];
  const headingBlocks = contentBlocks.filter(
    (block) => block.type === "heading" && typeof block.text === "string",
  );
  const selectedTopicIndex = contentBlocks.findIndex(
    (block) => block.id === selectedTopicId,
  );
  let visibleBlocks = contentBlocks;
  if (selectedTopicIndex >= 0) {
    const selectedTopic = contentBlocks[selectedTopicIndex]!;
    const selectedLevel =
      typeof selectedTopic.level === "number" ? selectedTopic.level : 2;
    let endIndex = contentBlocks.length;
    for (let index = selectedTopicIndex + 1; index < contentBlocks.length; index += 1) {
      const block = contentBlocks[index]!;
      if (block.type !== "heading") continue;
      const level = typeof block.level === "number" ? block.level : 2;
      if (level <= selectedLevel) {
        endIndex = index;
        break;
      }
    }
    visibleBlocks = contentBlocks.slice(selectedTopicIndex, endIndex);
  }
  const readerBlocks = visibleBlocks.filter(
    (block) => block.type !== "question" && block.type !== "flashcard",
  );

  return (
    <div className="min-h-[520px] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {headingBlocks.length > 0 && (
            <details
              key={`${lessonId}-contents`}
              ref={contentsMenuRef}
              className="relative"
            >
              <summary
                aria-controls="lesson-table-of-contents"
                className="flex cursor-pointer list-none items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-surface px-3 py-2 text-xs font-semibold text-ink-secondary"
              >
                Table of contents
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rotate-45 border-b border-r border-current"
                />
              </summary>
              <nav
                id="lesson-table-of-contents"
                aria-label="Lesson table of contents"
                className="absolute left-0 top-full z-40 mt-2 max-h-80 w-72 max-w-[calc(100vw-2rem)] space-y-1 overflow-y-auto rounded-2xl border border-[var(--border-subtle)] bg-surface p-3 shadow-xl"
              >
                <button
                  type="button"
                  aria-pressed={selectedTopicId === null}
                  onClick={() => {
                    setSelectedTopicId(null);
                    if (contentsMenuRef.current) {
                      contentsMenuRef.current.open = false;
                    }
                  }}
                  className={`block w-full rounded-lg px-2 py-2 text-left text-xs font-semibold ${
                    selectedTopicId === null
                      ? "bg-surface-soft text-ink"
                      : "text-ink-secondary hover:bg-surface-soft"
                  }`}
                >
                  All topics
                </button>
                {headingBlocks.map((block, headingIndex) => {
                  const level =
                    typeof block.level === "number" ? block.level : 2;
                  return (
                    <button
                      type="button"
                      key={typeof block.id === "string" ? block.id : `contents-heading-${headingIndex}`}
                      aria-pressed={selectedTopicId === block.id}
                      onClick={() => {
                        setSelectedTopicId(block.id);
                        if (contentsMenuRef.current) {
                          contentsMenuRef.current.open = false;
                        }
                      }}
                      style={{
                        paddingInlineStart: `${8 + (level - 1) * 10}px`,
                      }}
                      className={`block w-full rounded-lg px-2 py-2 text-left text-xs font-semibold ${
                        selectedTopicId === block.id
                          ? "bg-surface-soft text-ink"
                          : "text-ink-secondary hover:bg-surface-soft"
                      }`}
                    >
                      <MathText text={block.text as string} />
                    </button>
                  );
                })}
              </nav>
            </details>
          )}
          <details
            key={`${lessonId}-notes`}
            ref={notesMenuRef}
            className="relative"
          >
            <summary
              aria-controls="lesson-notes-and-marks"
              className="flex cursor-pointer list-none items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-surface px-3 py-2 text-xs font-semibold text-ink-secondary"
            >
              Notes &amp; marks
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 rotate-45 border-b border-r border-current"
              />
            </summary>
            <aside
              id="lesson-notes-and-marks"
              aria-label="Notes and marks"
              className="absolute right-0 top-full z-40 mt-2 max-h-[70vh] w-80 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-2xl border border-[var(--border-subtle)] bg-surface-soft p-3 shadow-xl"
            >
              <h4 className="text-sm font-bold text-ink">Notes &amp; marks</h4>
              <p className="mt-1 text-xs text-ink-muted">
                Select text to highlight, mark, or add a note.
              </p>
              <div className="mt-3">
                <button
                  type="button"
                  onClick={() => void saveAnnotation("bookmark")}
                  className="w-full rounded-lg border px-2 py-2 text-xs"
                >
                  Bookmark selected block
                </button>
              </div>
              <textarea
                ref={noteInputRef}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Markdown note..."
                aria-label="Markdown note"
                className="mt-3 min-h-28 w-full rounded-xl border border-[var(--border-subtle)] bg-canvas p-2 text-xs text-ink placeholder:text-ink-muted"
              />
              <button
                type="button"
                onClick={() => void saveAnnotation("markdown-note")}
                className="mt-2 w-full rounded-xl bg-accent px-3 py-2 text-xs font-bold text-white"
              >
                Add note
              </button>
              {savedMessage && (
                <p className="mt-2 text-xs text-ink-muted">{savedMessage}</p>
              )}
              {annotations.length > 0 && (
                <div className="mt-3 space-y-2">
                  {annotations.map((annotation) => (
                    <div
                      key={annotation.id || `annotation-${annotations.indexOf(annotation)}`}
                      className="rounded-lg border border-[var(--border-subtle)] bg-surface p-2 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-semibold capitalize">
                          {annotation.kind.replace("-", " ")}
                        </span>
                        <button
                          type="button"
                          className="text-red-700"
                          onClick={async () => {
                            await api.DELETE(
                              "/learning/annotations/{annotationId}",
                              {
                                params: {
                                  path: { annotationId: annotation.id },
                                },
                              },
                            );
                            setAnnotations((current) =>
                              current.filter(
                                (item) => item.id !== annotation.id,
                              ),
                            );
                          }}
                        >
                          Delete
                        </button>
                      </div>
                      <p className="mt-1 break-words text-ink-muted">
                        {annotation.unavailable
                          ? "Source unavailable"
                          : annotation.markdown ||
                            annotation.selectedText ||
                            "Block bookmark"}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </aside>
          </details>
        </div>
      </div>
      <div className="min-w-0">
        {protectStudyContent && (
          <p className="rounded-lg border border-[var(--border-subtle)] bg-surface-soft px-3 py-2 text-xs font-semibold text-ink-secondary">
            Study material copying is disabled.
          </p>
        )}
        <article
          onMouseUp={captureTextSelection}
          onKeyUp={captureTextSelection}
          onCopy={preventLessonCopy}
          onCut={preventLessonCopy}
          onContextMenu={preventLessonContextMenu}
          onDragStart={preventLessonCopy}
          onKeyDown={preventLessonKeyboardCopy}
          className="rounded-2xl border border-[var(--border-subtle)] bg-surface p-4 sm:p-5"
        >
          {readerBlocks.map((block, index) => (
            <Fragment
              key={`${typeof block.id === "string" ? block.id : "block"}-${index}`}
            >
              {renderBlock(block, index)}
            </Fragment>
          ))}
        </article>
        {!previewMode && (
          <LessonFlashcardActivationPanel
            lessonId={lessonId}
            programId={programId}
          />
        )}
      </div>
      {selectionAnchor && (
        <div
          role="toolbar"
          aria-label="Text annotation suggestions"
          style={{
            position: "fixed",
            top: selectionAnchor.top,
            left: selectionAnchor.left,
            zIndex: 50,
          }}
          className="flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-surface p-1.5 shadow-lg"
        >
          <span className="max-w-36 truncate px-2 text-xs text-ink-muted">
            {selectionAnchor.selectedText}
          </span>
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => void saveAnnotation("highlight", selectionAnchor)}
            className="rounded-lg bg-yellow-200 px-2.5 py-2 text-xs font-semibold text-slate-950"
          >
            Highlight
          </button>
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => void saveAnnotation("marker", selectionAnchor)}
            className="rounded-lg border px-2.5 py-2 text-xs font-semibold text-ink"
          >
            Marker
          </button>
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => openNoteEditor(selectionAnchor)}
            className="rounded-lg border px-2.5 py-2 text-xs font-semibold text-ink"
          >
            Note
          </button>
        </div>
      )}
      {expandedImage && (
        <ZoomableImageViewer
          image={expandedImage}
          onClose={() => setExpandedImage(null)}
        />
      )}
    </div>
  );
}

function LessonFlashcardActivationPanel({
  lessonId,
  programId,
}: {
  lessonId: string;
  programId: string;
}) {
  const queryClient = useQueryClient();
  const [draftSelection, setDraftSelection] = useState<string[] | null>(null);
  const [activationNotice, setActivationNotice] = useState<string | null>(null);
  const [isDialogOpen, setIsDialogOpen] = useState(false);

  const cardsQuery = useQuery({
    queryKey: ["learning", "lesson-flashcards", lessonId],
    enabled: Boolean(lessonId),
    queryFn: async () => {
      const res = await api.GET("/learning/lessons/{lessonId}/flashcards", {
        params: { path: { lessonId } },
      });
      if (res.error) return [];
      return res.data ?? [];
    },
  });

  const activateMutation = useMutation({
    mutationFn: async (flashcardIds: string[]) => {
      const res = await api.POST(
        "/learning/lessons/{lessonId}/flashcards/activate",
        {
          params: { path: { lessonId } },
          body: { flashcardIds },
        },
      );
      if (res.error || !res.data) {
        throw new Error("Unable to update flashcard activation.");
      }
      return res.data;
    },
    onSuccess: (updated) => {
      setDraftSelection(null);
      setIsDialogOpen(false);
      const count = updated.filter((c) => c.activated).length;
      setActivationNotice(
        `${count} flashcard${count === 1 ? "" : "s"} active in your Flash Cards deck.`,
      );
      void queryClient.invalidateQueries({
        queryKey: ["learning", "lesson-flashcards", lessonId],
      });
      void queryClient.invalidateQueries({
        queryKey: ["learning", "overview", programId],
      });
    },
  });

  useEffect(() => {
    if (!isDialogOpen) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !activateMutation.isPending) {
        setDraftSelection(null);
        setIsDialogOpen(false);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activateMutation.isPending, isDialogOpen]);

  const cards = cardsQuery.data ?? [];
  if (cards.length === 0) return null;

  const activeIds =
    draftSelection ?? cards.filter((c) => c.activated).map((c) => c.id);
  const activeSet = new Set(activeIds);
  const serverActiveCount = cards.filter((c) => c.activated).length;

  return (
    <section
      aria-label="Lesson flashcards activation"
      className="mt-5 space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-surface p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-base font-bold text-ink">
            Lesson flashcards
          </h3>
          <p className="text-xs text-ink-secondary">
            {serverActiveCount} of {cards.length} active in your Flash Cards
            deck.
          </p>
        </div>
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={isDialogOpen}
          onClick={() => setIsDialogOpen(true)}
          className="rounded-xl bg-accent px-3.5 py-2 text-xs font-bold text-white hover:bg-accent-hover cursor-pointer"
        >
          Choose flashcards
        </button>
      </div>

      {activationNotice && (
        <p role="status" className="text-xs font-semibold text-accent">
          {activationNotice}
        </p>
      )}

      {isDialogOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/55 p-3 sm:p-6"
          onMouseDown={(event) => {
            if (
              event.target === event.currentTarget &&
              !activateMutation.isPending
            ) {
              setDraftSelection(null);
              setIsDialogOpen(false);
            }
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="lesson-flashcards-dialog-title"
            className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-surface shadow-2xl"
          >
            <header className="space-y-3 border-b border-[var(--border-subtle)] p-4 sm:p-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2
                    id="lesson-flashcards-dialog-title"
                    className="font-display text-lg font-bold text-ink"
                  >
                    Activate Lesson Flashcards
                  </h2>
                  <p className="text-sm text-ink-secondary">
                    Choose which flashcards from this lesson appear in your
                    Flash Cards deck ({serverActiveCount} of {cards.length}{" "}
                    active).
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Close flashcard selection"
                  disabled={activateMutation.isPending}
                  onClick={() => {
                    setDraftSelection(null);
                    setIsDialogOpen(false);
                  }}
                  className="rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-sm font-semibold text-ink-secondary hover:bg-surface-soft disabled:opacity-60 cursor-pointer"
                >
                  Close
                </button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs font-semibold text-ink-secondary">
                  {activeIds.length} selected
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setDraftSelection(cards.map((c) => c.id))}
                    className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-accent cursor-pointer"
                  >
                    Select all
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraftSelection([])}
                    className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs font-semibold text-ink-secondary hover:border-accent cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              </div>
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
              <div className="grid gap-2.5 sm:grid-cols-2">
                {cards.map((card) => {
                  const checked = activeSet.has(card.id);
                  return (
                    <label
                      key={card.id}
                      className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-xs transition ${
                        checked
                          ? "border-accent bg-surface-soft/50"
                          : "border-[var(--border-subtle)] bg-canvas"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          const next = checked
                            ? activeIds.filter((id) => id !== card.id)
                            : [...activeIds, card.id];
                          setDraftSelection(next);
                        }}
                        className="mt-0.5 h-4 w-4 accent-[#3E5F44]"
                      />
                      <div className="min-w-0 space-y-1">
                        <p className="font-semibold text-ink">
                          <MathText text={card.front} />
                        </p>
                        <p className="text-ink-secondary">
                          <MathText text={card.back} />
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border-subtle)] p-4 sm:p-5">
              <button
                type="button"
                disabled={activateMutation.isPending}
                onClick={() => {
                  setDraftSelection(null);
                  setIsDialogOpen(false);
                }}
                className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-semibold text-ink-secondary hover:bg-surface-soft disabled:opacity-60 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={activateMutation.isPending}
                onClick={() => activateMutation.mutate(activeIds)}
                className="rounded-xl bg-accent px-4 py-2 text-xs font-bold text-white hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
              >
                {activateMutation.isPending
                  ? "Saving..."
                  : `Activate Selected (${activeIds.length})`}
              </button>
            </footer>
          </section>
        </div>
      )}
    </section>
  );
}

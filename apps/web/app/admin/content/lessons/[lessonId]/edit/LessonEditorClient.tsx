"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  type PointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { EmbeddedLessonReader } from "@/components/learning/EmbeddedLessonReader";
import type { components } from "@/lib/api.types";
import { api } from "@/lib/api";

type Draft = components["schemas"]["LessonDraftDto"];
type DraftInput = components["schemas"]["SaveLessonDraftDto"];
type Block = Record<string, unknown> & { id: string; type: string };
type BlockType =
  | "heading"
  | "paragraph"
  | "list"
  | "math"
  | "table"
  | "image"
  | "callout"
  | "code"
  | "video"
  | "columns"
  | "diagram"
  | "question"
  | "flashcard";

const blockTypes: BlockType[] = [
  "heading",
  "paragraph",
  "list",
  "math",
  "table",
  "image",
  "callout",
  "code",
  "video",
  "columns",
  "diagram",
  "question",
  "flashcard",
];

function makeBlock(type: BlockType): Block {
  const id = crypto.randomUUID();
  switch (type) {
    case "heading":
      return { id, type, level: 2, text: "New section" };
    case "paragraph":
      return { id, type, text: "" };
    case "list":
      return { id, type, ordered: false, items: [""] };
    case "math":
      return { id, type, latex: "\\(x\\)", display: true };
    case "table":
      return { id, type, headers: ["Column 1", "Column 2"], rows: [["", ""]] };
    case "image":
      return { id, type, assetId: "", alt: "", caption: "" };
    case "callout":
      return { id, type, tone: "info", text: "" };
    case "code":
      return { id, type, language: "", text: "" };
    case "video":
      return { id, type, assetId: "", captionsAssetId: "", title: "" };
    case "columns":
      return { id, type, columns: ["", ""] };
    case "diagram":
      return {
        id,
        type,
        svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360"></svg>',
        alt: "",
        caption: "",
      };
    case "question":
      return {
        id,
        type,
        itemKey: crypto.randomUUID(),
        questionType: "mcq",
        prompt: "",
        choices: ["", ""],
        answerKey: "",
        explanation: "",
      };
    case "flashcard":
      return {
        id,
        type,
        itemKey: crypto.randomUUID(),
        front: "",
        back: "",
      };
  }
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

type DiagramPoint = { x: number; y: number };
type DiagramShape =
  | { kind: "rect"; index: number; x: number; y: number; width: number; height: number }
  | { kind: "line"; index: number; x1: number; y1: number; x2: number; y2: number }
  | { kind: "text"; index: number; x: number; y: number; text: string; fontSize: number };
type DiagramTool =
  | "select"
  | "rectangle-select"
  | "freeform-select"
  | "rectangle"
  | "line"
  | "text";
type SelectionGesture = {
  kind: "rectangle" | "freeform";
  start: DiagramPoint;
  points: DiagramPoint[];
};

function getDiagramShapes(svg: string): DiagramShape[] {
  const parsed = new DOMParser().parseFromString(svg, "image/svg+xml");
  const root = parsed.documentElement;
  if (root.localName !== "svg" || parsed.querySelector("parsererror")) return [];

  const shapes: DiagramShape[] = [];
  Array.from(root.children).forEach((element, index) => {
    const numberAttribute = (name: string, fallback = 0) => {
      const value = Number(element.getAttribute(name) ?? fallback);
      return Number.isFinite(value) ? value : fallback;
    };

    switch (element.localName) {
      case "rect":
        shapes.push({
          kind: "rect",
          index,
          x: numberAttribute("x"),
          y: numberAttribute("y"),
          width: numberAttribute("width"),
          height: numberAttribute("height"),
        });
        break;
      case "line":
        shapes.push({
          kind: "line",
          index,
          x1: numberAttribute("x1"),
          y1: numberAttribute("y1"),
          x2: numberAttribute("x2"),
          y2: numberAttribute("y2"),
        });
        break;
      case "text":
        shapes.push({
          kind: "text",
          index,
          x: numberAttribute("x"),
          y: numberAttribute("y"),
          text: element.textContent ?? "",
          fontSize: numberAttribute("font-size", 16),
        });
        break;
      default:
        break;
    }
  });
  return shapes;
}

function findDiagramShape(svg: string, point: DiagramPoint): DiagramShape | null {
  const shapes = getDiagramShapes(svg);
  for (const shape of shapes.reverse()) {
    if (shape.kind === "rect") {
      if (
        point.x >= shape.x &&
        point.x <= shape.x + shape.width &&
        point.y >= shape.y &&
        point.y <= shape.y + shape.height
      ) return shape;
    } else if (shape.kind === "line") {
      const dx = shape.x2 - shape.x1;
      const dy = shape.y2 - shape.y1;
      const lengthSquared = dx * dx + dy * dy;
      const projection = lengthSquared === 0
        ? 0
        : Math.max(0, Math.min(1, ((point.x - shape.x1) * dx + (point.y - shape.y1) * dy) / lengthSquared));
      if (Math.hypot(point.x - shape.x1 - projection * dx, point.y - shape.y1 - projection * dy) <= 12) {
        return shape;
      }
    } else {
      const width = shape.text.length * shape.fontSize * 0.6;
      if (
        point.x >= shape.x &&
        point.x <= shape.x + width &&
        point.y >= shape.y - shape.fontSize &&
        point.y <= shape.y
      ) return shape;
    }
  }
  return null;
}

function getDiagramShapeCenter(shape: DiagramShape): DiagramPoint {
  if (shape.kind === "rect") {
    return { x: shape.x + shape.width / 2, y: shape.y + shape.height / 2 };
  }
  if (shape.kind === "line") {
    return { x: (shape.x1 + shape.x2) / 2, y: (shape.y1 + shape.y2) / 2 };
  }
  return {
    x: shape.x + (shape.text.length * shape.fontSize * 0.6) / 2,
    y: shape.y - shape.fontSize / 2,
  };
}

function isPointInPolygon(point: DiagramPoint, polygon: DiagramPoint[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const current = polygon[i];
    const previous = polygon[j];
    const crosses =
      current.y > point.y !== previous.y > point.y &&
      point.x <
        ((previous.x - current.x) * (point.y - current.y)) /
          (previous.y - current.y) +
          current.x;
    if (crosses) inside = !inside;
  }
  return inside;
}

function selectDiagramShapes(
  svg: string,
  gesture: SelectionGesture,
  end: DiagramPoint,
): DiagramShape[] {
  const centers = getDiagramShapes(svg).map((shape) => ({
    shape,
    center: getDiagramShapeCenter(shape),
  }));
  if (gesture.kind === "rectangle") {
    const left = Math.min(gesture.start.x, end.x);
    const right = Math.max(gesture.start.x, end.x);
    const top = Math.min(gesture.start.y, end.y);
    const bottom = Math.max(gesture.start.y, end.y);
    return centers
      .filter(({ center }) =>
        center.x >= left &&
        center.x <= right &&
        center.y >= top &&
        center.y <= bottom
      )
      .map(({ shape }) => shape);
  }
  const polygon = [...gesture.points, end];
  if (polygon.length < 3) return [];
  return centers
    .filter(({ center }) => isPointInPolygon(center, polygon))
    .map(({ shape }) => shape);
}

function moveDiagramShapes(
  svg: string,
  shapes: DiagramShape[],
  dx: number,
  dy: number,
): string {
  const parsed = new DOMParser().parseFromString(svg, "image/svg+xml");
  for (const shape of shapes) {
    const element = parsed.documentElement.children.item(shape.index);
    if (!element) continue;
    const moveAttribute = (name: string, offset: number) => {
      const value = Number(element.getAttribute(name) ?? 0);
      if (Number.isFinite(value)) {
        element.setAttribute(name, String(value + offset));
      }
    };
    if (shape.kind === "line") {
      moveAttribute("x1", dx);
      moveAttribute("y1", dy);
      moveAttribute("x2", dx);
      moveAttribute("y2", dy);
    } else {
      moveAttribute("x", dx);
      moveAttribute("y", dy);
    }
  }
  return new XMLSerializer().serializeToString(parsed.documentElement);
}

function offsetDiagramShape(shape: DiagramShape, dx: number, dy: number): DiagramShape {
  if (shape.kind === "line") {
    return {
      ...shape,
      x1: shape.x1 + dx,
      y1: shape.y1 + dy,
      x2: shape.x2 + dx,
      y2: shape.y2 + dy,
    };
  }
  return { ...shape, x: shape.x + dx, y: shape.y + dy };
}

function removeDiagramShapes(svg: string, shapes: DiagramShape[]): string {
  const parsed = new DOMParser().parseFromString(svg, "image/svg+xml");
  for (const shape of [...shapes].sort((a, b) => b.index - a.index)) {
    parsed.documentElement.children.item(shape.index)?.remove();
  }
  return new XMLSerializer().serializeToString(parsed.documentElement);
}

function DiagramEditor({
  value,
  disabled,
  onChange,
}: {
  value: string;
  disabled: boolean;
  onChange: (svg: string) => void;
}) {
  const [tool, setTool] = useState<DiagramTool>("rectangle");
  const [label, setLabel] = useState("");
  const [start, setStart] = useState<DiagramPoint | null>(null);
  const [cursor, setCursor] = useState<DiagramPoint | null>(null);
  const [diagramError, setDiagramError] = useState<string | null>(null);
  const [moving, setMoving] = useState<{
    shapes: DiagramShape[];
    start: DiagramPoint;
  } | null>(null);
  const [selecting, setSelecting] = useState<SelectionGesture | null>(null);
  const [selectedShapes, setSelectedShapes] = useState<DiagramShape[]>([]);
  const canvasRef = useRef<SVGSVGElement>(null);

  function insertMarkup(markup: string) {
    const closingTag = /<\/svg\s*>/i.exec(value);
    if (closingTag?.index !== undefined) {
      setDiagramError(null);
      setSelectedShapes([]);
      onChange(
        `${value.slice(0, closingTag.index)}${markup}${value.slice(closingTag.index)}`,
      );
      return;
    }

    const selfClosingRoot = /<svg\b[^>]*\/\s*>/i.exec(value);
    if (selfClosingRoot?.index === undefined) {
      setDiagramError("This diagram has no valid SVG root and cannot be edited.");
      return;
    }

    setDiagramError(null);
    setSelectedShapes([]);
    const openingTag = selfClosingRoot[0].replace(/\/\s*>$/, ">");
    const end = selfClosingRoot.index + selfClosingRoot[0].length;
    onChange(
      `${value.slice(0, selfClosingRoot.index)}${openingTag}${markup}</svg>${value.slice(end)}`,
    );
  }

  function deleteSelectedShapes() {
    if (disabled || selectedShapes.length === 0) return;
    const updated = removeDiagramShapes(value, selectedShapes);
    if (updated !== value) onChange(updated);
    setSelectedShapes([]);
  }

  function getPoint(event: PointerEvent<SVGSVGElement>) {
    const bounds = canvasRef.current?.getBoundingClientRect();
    if (!bounds || bounds.width === 0 || bounds.height === 0) return null;
    return {
      x: Math.round(Math.max(0, Math.min(640, ((event.clientX - bounds.left) / bounds.width) * 640))),
      y: Math.round(Math.max(0, Math.min(360, ((event.clientY - bounds.top) / bounds.height) * 360))),
    };
  }

  function finishDrawing(event: PointerEvent<SVGSVGElement>) {
    if (!start) return;
    const end = cursor ?? getPoint(event);
    setStart(null);
    setCursor(null);
    if (!end) return;
    const markup =
      tool === "line"
        ? `<line x1="${start.x}" y1="${start.y}" x2="${end.x}" y2="${end.y}" stroke="#334155" stroke-width="4"/>`
        : `<rect x="${Math.min(start.x, end.x)}" y="${Math.min(start.y, end.y)}" width="${Math.max(2, Math.abs(end.x - start.x))}" height="${Math.max(2, Math.abs(end.y - start.y))}" fill="none" stroke="#334155" stroke-width="4"/>`;
    insertMarkup(markup);
  }

  const previewEnd = cursor ?? start;
  const moveOffset =
    moving && cursor
      ? { x: cursor.x - moving.start.x, y: cursor.y - moving.start.y }
      : null;
  const displayedSelection =
    moving && moveOffset
      ? moving.shapes.map((shape) =>
          offsetDiagramShape(shape, moveOffset.x, moveOffset.y),
        )
      : selectedShapes;
  const toolLabels: Record<DiagramTool, string> = {
    select: "Select",
    "rectangle-select": "Rectangle select",
    "freeform-select": "Freeform select",
    rectangle: "Rectangle",
    line: "Line",
    text: "Text",
  };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            "select",
            "rectangle-select",
            "freeform-select",
            "rectangle",
            "line",
            "text",
          ] as const
        ).map((item) => (
          <button
            key={item}
            type="button"
            disabled={disabled}
            aria-label={toolLabels[item]}
            aria-pressed={tool === item}
            onClick={() => setTool(item)}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold capitalize aria-pressed:border-indigo-400 aria-pressed:bg-indigo-50"
          >
            {toolLabels[item]}
          </button>
        ))}
        <button
          type="button"
          disabled={disabled || selectedShapes.length === 0}
          aria-label="Delete selected diagram objects"
          onClick={deleteSelectedShapes}
          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-red-700 disabled:opacity-40"
        >
          Delete selection
        </button>
        {selectedShapes.length > 0 && (
          <span aria-live="polite" className="text-xs text-slate-500">
            {selectedShapes.length}{" "}
            {selectedShapes.length === 1 ? "object" : "objects"} selected
          </span>
        )}
        {tool === "text" && (
          <input
            value={label}
            disabled={disabled}
            onChange={(event) => setLabel(event.target.value)}
            aria-label="Diagram text"
            placeholder="Label text"
            className="min-w-36 rounded-lg border border-slate-200 px-3 py-1.5 text-xs"
          />
        )}
      </div>
      <div className="relative aspect-video overflow-hidden rounded-xl border border-slate-200 bg-white">
        <iframe
          title="Diagram preview"
          sandbox=""
          srcDoc={`<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:;"><style>html,body{margin:0;width:100%;height:100%;overflow:hidden}svg{display:block;width:100%;height:100%}</style></head><body>${value}</body></html>`}
          className="pointer-events-none absolute inset-0 h-full w-full border-0"
        />
        <svg
          ref={canvasRef}
          viewBox="0 0 640 360"
          aria-label="Draw on the diagram canvas"
          className="absolute inset-0 h-full w-full touch-none"
          onPointerDown={(event) => {
            if (disabled || event.button !== 0) return;
            const point = getPoint(event);
            if (!point) return;
            if (tool === "select") {
              const shape = findDiagramShape(value, point);
              if (!shape) {
                setSelectedShapes([]);
                setMoving(null);
                return;
              }
              const nextSelection = selectedShapes.some(
                (selected) => selected.index === shape.index,
              )
                ? selectedShapes
                : [shape];
              setSelectedShapes(nextSelection);
              event.currentTarget.setPointerCapture(event.pointerId);
              setMoving({ shapes: nextSelection, start: point });
              setCursor(point);
              return;
            }
            if (tool === "rectangle-select" || tool === "freeform-select") {
              const kind =
                tool === "rectangle-select" ? "rectangle" : "freeform";
              setSelectedShapes([]);
              event.currentTarget.setPointerCapture(event.pointerId);
              setSelecting({ kind, start: point, points: [point] });
              setCursor(point);
              return;
            }
            if (tool === "text") {
              const escapedLabel = label
                .replace(/&/g, "&amp;")
                .replace(/</g, "&lt;")
                .replace(/>/g, "&gt;");
              insertMarkup(
                `<text x="${point.x}" y="${point.y}" font-family="sans-serif" font-size="24" fill="#334155">${escapedLabel}</text>`,
              );
              return;
            }
            event.currentTarget.setPointerCapture(event.pointerId);
            setStart(point);
            setCursor(point);
          }}
          onPointerMove={(event) => {
            const point = getPoint(event);
            if (!point) return;
            if (moving || start) setCursor(point);
            if (selecting) {
              setCursor(point);
              setSelecting((current) => {
                if (!current) return current;
                const last = current.points[current.points.length - 1];
                if (Math.hypot(point.x - last.x, point.y - last.y) < 4) {
                  return current;
                }
                return { ...current, points: [...current.points, point] };
              });
            }
          }}
          onPointerUp={(event) => {
            if (moving) {
              const end = cursor ?? moving.start;
              if (end && (end.x !== moving.start.x || end.y !== moving.start.y)) {
                const dx = end.x - moving.start.x;
                const dy = end.y - moving.start.y;
                onChange(
                  moveDiagramShapes(
                    value,
                    moving.shapes,
                    dx,
                    dy,
                  ),
                );
                setSelectedShapes(
                  moving.shapes.map((shape) =>
                    offsetDiagramShape(shape, dx, dy),
                  ),
                );
              }
              setMoving(null);
              setCursor(null);
              return;
            }
            if (selecting) {
              const end =
                selecting.points[selecting.points.length - 1] ?? selecting.start;
              const selected =
                selecting.points.length === 1
                  ? [findDiagramShape(value, end)].filter(
                      (shape): shape is DiagramShape => shape !== null,
                    )
                  : selectDiagramShapes(value, selecting, end);
              setSelectedShapes(selected);
              setSelecting(null);
              setCursor(null);
              return;
            }
            finishDrawing(event);
          }}
          onPointerCancel={() => {
            setStart(null);
            setCursor(null);
            setMoving(null);
            setSelecting(null);
          }}
          tabIndex={0}
          onKeyDown={(event) => {
            if (event.key === "Delete" || event.key === "Backspace") {
              event.preventDefault();
              deleteSelectedShapes();
            }
          }}
        >
          <rect width="640" height="360" fill="transparent" />
          {start && previewEnd && tool === "rectangle" && (
            <rect
              x={Math.min(start.x, previewEnd.x)}
              y={Math.min(start.y, previewEnd.y)}
              width={Math.max(2, Math.abs(previewEnd.x - start.x))}
              height={Math.max(2, Math.abs(previewEnd.y - start.y))}
              fill="rgba(99, 102, 241, 0.1)"
              stroke="#4f46e5"
              strokeDasharray="5 4"
              strokeWidth="2"
            />
          )}
          {start && previewEnd && tool === "line" && (
            <line
              x1={start.x}
              y1={start.y}
              x2={previewEnd.x}
              y2={previewEnd.y}
              stroke="#4f46e5"
              strokeDasharray="5 4"
              strokeWidth="2"
            />
          )}
          {selecting?.kind === "rectangle" && previewEnd && (
            <rect
              x={Math.min(selecting.start.x, previewEnd.x)}
              y={Math.min(selecting.start.y, previewEnd.y)}
              width={Math.abs(previewEnd.x - selecting.start.x)}
              height={Math.abs(previewEnd.y - selecting.start.y)}
              fill="rgba(99, 102, 241, 0.08)"
              stroke="#4f46e5"
              strokeDasharray="5 4"
              pointerEvents="none"
            />
          )}
          {selecting?.kind === "freeform" && (
            <polyline
              points={[...selecting.points, ...(cursor ? [cursor] : [])]
                .map((point) => `${point.x},${point.y}`)
                .join(" ")}
              fill="none"
              stroke="#4f46e5"
              strokeDasharray="5 4"
              strokeWidth="2"
              pointerEvents="none"
            />
          )}
          {displayedSelection.map((shape) => (
            <g key={shape.index} pointerEvents="none">
              {shape.kind === "rect" && (
                <rect
                  x={shape.x}
                  y={shape.y}
                  width={shape.width}
                  height={shape.height}
                  fill="rgba(99, 102, 241, 0.1)"
                  stroke="#4f46e5"
                  strokeDasharray="5 4"
                  strokeWidth="2"
                />
              )}
              {shape.kind === "line" && (
                <line
                  x1={shape.x1}
                  y1={shape.y1}
                  x2={shape.x2}
                  y2={shape.y2}
                  stroke="#4f46e5"
                  strokeDasharray="5 4"
                  strokeWidth="3"
                />
              )}
              {shape.kind === "text" && (
                <>
                  {moving && (
                    <text
                      x={shape.x}
                      y={shape.y}
                      fontSize={shape.fontSize}
                      fill="#4f46e5"
                    >
                      {shape.text}
                    </text>
                  )}
                  <rect
                    x={shape.x}
                    y={shape.y - shape.fontSize}
                    width={shape.text.length * shape.fontSize * 0.6}
                    height={shape.fontSize}
                    fill="rgba(99, 102, 241, 0.1)"
                    stroke="#4f46e5"
                    strokeDasharray="5 4"
                    strokeWidth="2"
                  />
                </>
              )}
            </g>
          ))}
        </svg>
      </div>
      <p className="text-[11px] text-slate-500">
        {tool === "select"
          ? "Click to select one object. Drag it to move; Delete removes selected objects."
          : tool === "rectangle-select"
            ? "Drag a rectangle around object centers to select multiple objects."
            : tool === "freeform-select"
              ? "Draw a loop around object centers to select multiple objects."
              : tool === "text"
                ? "Select Text, then click to place a label."
                : "Drag to draw a rectangle or line."}
      </p>
      {diagramError && (
        <p role="alert" className="text-xs text-red-700">
          {diagramError}
        </p>
      )}
    </div>
  );
}

function formatTopicPath(
  subjectId: string,
  subjects: Array<{
    id: string;
    parentId: string | null;
    code: string;
    name: string;
  }>,
): string {
  const subjectsById = new Map(subjects.map((subject) => [subject.id, subject]));
  const path: string[] = [];
  const visited = new Set<string>();
  let current = subjectsById.get(subjectId);
  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    path.push(`${current.code} — ${current.name}`);
    current = current.parentId ? subjectsById.get(current.parentId) : undefined;
  }
  return path.reverse().join(" / ");
}

export default function LessonEditorClient({
  lessonId,
  programId,
}: {
  lessonId: string;
  programId: string;
}) {
  const lockQuery = useQuery({
    queryKey: ["content", "lesson-lock", lessonId],
    queryFn: async () => {
      const res = await api.POST("/content/lessons/{lessonId}/editor-lock", {
        params: { path: { lessonId } },
      });
      if (res.error || !res.data) throw new Error("Unable to acquire the edit lock.");
      return res.data;
    },
    retry: false,
  });
  const draftQuery = useQuery({
    queryKey: ["content", "lesson-draft", lessonId],
    enabled: lockQuery.isSuccess,
    queryFn: async () => {
      const res = await api.GET("/content/lessons/{lessonId}/draft", {
        params: { path: { lessonId } },
      });
      if (res.error || !res.data) throw new Error("Unable to load the lesson draft.");
      return res.data;
    },
    retry: false,
  });
  const [lockOverride, setLockOverride] = useState<boolean | null>(null);
  const [lockMessage, setLockMessage] = useState<string | null>(null);
  const lockAcquired = lockOverride ?? lockQuery.data?.acquired ?? false;

  useEffect(() => {
    if (!lockAcquired) return;
    const interval = setInterval(() => {
      void api
        .PATCH("/content/lessons/{lessonId}/editor-lock", {
          params: { path: { lessonId } },
        })
        .then((res) => {
          const acquired = !res.error && Boolean(res.data?.acquired);
          setLockOverride(acquired);
          setLockMessage(
            acquired
              ? null
              : "The edit lock expired or was taken by another editor. Your current changes are read-only.",
          );
        })
        .catch(() => {
          setLockOverride(false);
          setLockMessage("Unable to renew the edit lock. Saving is paused.");
        });
    }, 60_000);
    return () => clearInterval(interval);
  }, [lessonId, lockAcquired]);

  if (lockQuery.isLoading || draftQuery.isLoading) {
    return <p className="p-8 text-sm text-slate-500">Loading lesson draft…</p>;
  }
  if (lockQuery.isError || draftQuery.isError || !draftQuery.data) {
    return (
      <p role="alert" className="p-8 text-sm text-red-700">
        {lockQuery.error?.message ??
          draftQuery.error?.message ??
          "The draft could not be loaded."}
      </p>
    );
  }
  return (
    <LessonEditorForm
      key={lessonId}
      lessonId={lessonId}
      programId={programId}
      initialDraft={draftQuery.data}
      lockAcquired={lockAcquired}
      lockOwner={lockQuery.data?.lockOwner ?? draftQuery.data.lockOwner}
      lockMessage={lockMessage}
    />
  );
}

function LessonEditorForm({
  lessonId,
  programId,
  initialDraft,
  lockAcquired,
  lockOwner,
  lockMessage,
}: {
  lessonId: string;
  programId: string;
  initialDraft: Draft;
  lockAcquired: boolean;
  lockOwner: string | null;
  lockMessage: string | null;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState(initialDraft);
  const [title, setTitle] = useState(initialDraft.lesson.title);
  const [summary, setSummary] = useState(initialDraft.lesson.summary);
  const [bodyMarkdown, setBodyMarkdown] = useState(initialDraft.lesson.bodyMarkdown);
  const [subjectId, setSubjectId] = useState(initialDraft.lesson.subjectId);
  const [isFreePreview, setIsFreePreview] = useState(initialDraft.lesson.isFreePreview);
  const [estimatedMinutes, setEstimatedMinutes] = useState(initialDraft.lesson.estimatedMinutes);
  const [sortOrder] = useState(initialDraft.lesson.sortOrder);
  const [blocks, setBlocks] = useState<Block[]>(
    Array.isArray(initialDraft.document.blocks)
      ? (initialDraft.document.blocks as Block[])
      : [],
  );
  const [activeBlockId, setActiveBlockId] = useState<string | null>(null);
  const [draggedBlockId, setDraggedBlockId] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [savePaused, setSavePaused] = useState(false);
  const [tableDrafts, setTableDrafts] = useState<Record<string, string>>({});
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const versionRef = useRef(initialDraft.version);
  const editRevisionRef = useRef(0);

  const authoringQuery = useQuery({
    queryKey: ["content", "authoring", programId],
    enabled: Boolean(programId),
    queryFn: async () => {
      const res = await api.GET("/content/programs/{programId}/authoring", {
        params: { path: { programId } },
      });
      if (res.error || !res.data) throw new Error("Unable to load Topics.");
      return res.data;
    },
  });

  const document = useMemo(
    () => ({ title: title.trim(), blocks }),
    [title, blocks],
  );
  const getDraftInput = useCallback((): DraftInput => {
    if (!draft) throw new Error("The lesson draft has not loaded.");
    return {
      version: versionRef.current,
      subjectId,
      title,
      summary,
      bodyMarkdown,
      isFreePreview,
      estimatedMinutes,
      sortOrder,
      document,
    };
  }, [
    bodyMarkdown,
    document,
    draft,
    estimatedMinutes,
    isFreePreview,
    sortOrder,
    subjectId,
    summary,
    title,
  ]);
  const saveDraft = useMutation({
    mutationFn: async ({
      input,
    }: {
      input: DraftInput;
      revision: number;
    }) => {
      const res = await api.PUT("/content/lessons/{lessonId}/draft", {
        params: { path: { lessonId } },
        body: input,
      });
      if (res.error || !res.data) throw new Error("Autosave failed. Your edits are still on this page.");
      return res.data;
    },
    onSuccess: (value, variables) => {
      setDraft(value);
      versionRef.current = value.version;
      if (variables.revision === editRevisionRef.current) {
        setDirty(false);
      } else {
        setDirty(true);
      }
      setSavePaused(false);
      setMessage(
        variables.revision === editRevisionRef.current
          ? "All changes saved."
          : "Saving the latest changes…",
      );
    },
    onError: (error) => {
      setSavePaused(true);
      setMessage(error instanceof Error ? error.message : "Autosave failed.");
    },
  });

  useEffect(() => {
    if (!dirty || !draft || !lockAcquired || saveDraft.isPending || savePaused) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      saveDraft.mutate({
        input: getDraftInput(),
        revision: editRevisionRef.current,
      });
    }, 800);
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, [
    bodyMarkdown,
    dirty,
    document,
    draft,
    estimatedMinutes,
    getDraftInput,
    isFreePreview,
    lockAcquired,
    saveDraft,
    sortOrder,
    subjectId,
    summary,
    savePaused,
    title,
  ]);

  const publish = useMutation({
    mutationFn: async () => {
      if (!draft) throw new Error("The lesson draft has not loaded.");
      if (dirty || saveDraft.isPending) throw new Error("Wait for autosave before publishing.");
      const res = await api.POST("/content/lessons/{lessonId}/draft/publish", {
        params: { path: { lessonId } },
        body: { version: draft.version, confirmSharedUpdates: true },
      });
      if (res.error) throw new Error("Unable to publish this lesson.");
    },
    onSuccess: async () => {
      setMessage("Lesson published.");
      await queryClient.invalidateQueries({ queryKey: ["content", "authoring"] });
      router.push("/admin/content");
    },
    onError: (error) =>
      setMessage(error instanceof Error ? error.message : "Unable to publish this lesson."),
  });

  function markDirty() {
    editRevisionRef.current += 1;
    setDirty(true);
    setSavePaused(false);
    setMessage("Unsaved changes…");
  }

  async function leaveEditor() {
    try {
      if (dirty) {
        if (!lockAcquired) {
          throw new Error("Your unsaved changes cannot be saved because the edit lock is unavailable.");
        }
        await saveDraft.mutateAsync({
          input: getDraftInput(),
          revision: editRevisionRef.current,
        });
      }
      const released = await api.DELETE(
        "/content/lessons/{lessonId}/editor-lock",
        { params: { path: { lessonId } } },
      );
      if (released.error) throw new Error("Unable to release the edit lock.");
      router.push("/admin/content");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to leave the editor safely.");
    }
  }

  function updateBlock(id: string, key: string, value: unknown) {
    setBlocks((current) =>
      current.map((block) => (block.id === id ? { ...block, [key]: value } : block)),
    );
    markDirty();
  }

  function moveBlock(fromId: string, toId: string) {
    setBlocks((current) => {
      const from = current.findIndex((block) => block.id === fromId);
      const to = current.findIndex((block) => block.id === toId);
      if (from < 0 || to < 0 || from === to) return current;
      const next = [...current];
      const [moved] = next.splice(from, 1);
      if (moved) next.splice(to, 0, moved);
      return next;
    });
    markDirty();
  }

  function moveByOffset(id: string, offset: number) {
    const index = blocks.findIndex((block) => block.id === id);
    const target = blocks[index + offset];
    if (target) moveBlock(id, target.id);
  }

  function appendBlock(type: BlockType) {
    const block = makeBlock(type);
    setBlocks((current) => [...current, block]);
    setActiveBlockId(block.id);
    markDirty();
  }

  function removeBlock(id: string) {
    setBlocks((current) => current.filter((block) => block.id !== id));
    if (activeBlockId === id) setActiveBlockId(null);
    markDirty();
  }

  async function uploadAssetFile(
    block: Block,
    type: "image" | "video" | "caption",
    file: File | undefined,
  ) {
    if (!file) return;
    let contentType: components["schemas"]["LessonAssetUploadRequestDto"]["contentType"];
    if (type === "caption") {
      contentType = "text/vtt";
    } else if (
      type === "image" &&
      (file.type === "image/jpeg" ||
        file.type === "image/png" ||
        file.type === "image/webp")
    ) {
      contentType = file.type;
    } else if (type === "video" && file.type === "video/mp4") {
      contentType = file.type;
    } else {
      setMessage("Choose a supported image, MP4 video, or WebVTT caption file.");
      return;
    }
    if (file.size < 1 || file.size > 2_147_483_647) {
      setMessage("This file is outside the supported upload size.");
      return;
    }
    try {
      const prepared = await api.POST(
        "/content/lessons/{lessonId}/assets/upload-url",
        {
          params: { path: { lessonId } },
          body: {
            type,
            title:
              type === "video"
                ? asString(block.title) || file.name
                : type === "caption"
                  ? `${file.name} captions`
                  : asString(block.alt) || file.name,
            contentType,
            contentLength: file.size,
          },
        },
      );
      if (prepared.error || !prepared.data) {
        throw new Error("Unable to prepare the managed media upload.");
      }
      const uploaded = await fetch(prepared.data.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": contentType },
        body: file,
      });
      if (!uploaded.ok) throw new Error("The media upload failed.");
      const key = type === "caption" ? "captionsAssetId" : "assetId";
      updateBlock(block.id, key, prepared.data.assetId);
      setMessage(`${file.name} uploaded. The draft will save automatically.`);
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Unable to upload this file.",
      );
    }
  }

  function renderBlockFields(block: Block) {
    const field = (key: string, label: string, multiline = false) => (
      <label key={key} className="block text-xs font-semibold text-slate-600">
        {label}
        {multiline ? (
          <textarea
            value={asString(block[key])}
            onChange={(event) => updateBlock(block.id, key, event.target.value)}
            rows={key === "text" || key === "prompt" || key === "explanation" ? 4 : 2}
            className="mt-1 w-full resize-y rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-normal text-slate-900"
          />
        ) : (
          <input
            value={asString(block[key])}
            onChange={(event) => updateBlock(block.id, key, event.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-normal text-slate-900"
          />
        )}
      </label>
    );

    switch (block.type) {
      case "heading":
        return (
          <div className="grid gap-3 sm:grid-cols-[120px_1fr]">
            <label className="text-xs font-semibold text-slate-600">
              Level
              <select
                value={String(block.level ?? 2)}
                onChange={(event) => updateBlock(block.id, "level", Number(event.target.value))}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                {[2, 3, 4].map((level) => <option key={level}>{level}</option>)}
              </select>
            </label>
            {field("text", "Heading")}
          </div>
        );
      case "paragraph":
      case "callout":
      case "code":
        return (
          <div className="space-y-3">
            {block.type === "code" && field("language", "Language")}
            {field("text", block.type === "code" ? "Code" : "Text", true)}
          </div>
        );
      case "math":
        return (
          <div className="space-y-3">
            {field("latex", "LaTeX", true)}
            <label className="flex items-center gap-2 text-xs text-slate-600">
              <input
                type="checkbox"
                checked={block.display !== false}
                onChange={(event) => updateBlock(block.id, "display", event.target.checked)}
              />
              Display equation
            </label>
          </div>
        );
      case "list":
      case "columns":
        return (
          <div className="space-y-2">
            {block.type === "list" && (
              <label className="flex items-center gap-2 text-xs text-slate-600">
                <input
                  type="checkbox"
                  checked={block.ordered === true}
                  onChange={(event) => updateBlock(block.id, "ordered", event.target.checked)}
                />
                Numbered list
              </label>
            )}
            {(Array.isArray(block.items) ? block.items : Array.isArray(block.columns) ? block.columns : []).map((value, index) => (
              <textarea
                key={`${block.id}-${index}`}
                value={typeof value === "string" ? value : ""}
                aria-label={`${block.type} item ${index + 1}`}
                onChange={(event) => {
                  const key = block.type === "list" ? "items" : "columns";
                  const values = Array.isArray(block[key]) ? [...(block[key] as unknown[])] : [];
                  values[index] = event.target.value;
                  updateBlock(block.id, key, values);
                }}
                rows={2}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              />
            ))}
            {block.type === "list" && (
              <button
                type="button"
                onClick={() => updateBlock(block.id, "items", [...(Array.isArray(block.items) ? block.items : []), ""])}
                className="text-xs font-bold text-indigo-700"
              >
                + Add list item
              </button>
            )}
          </div>
        );
      case "table":
        return (
          <label className="block text-xs font-semibold text-slate-600">
            Table data (JSON)
            <textarea
              value={tableDrafts[block.id] ?? JSON.stringify({ headers: block.headers ?? [], rows: block.rows ?? [] }, null, 2)}
              onChange={(event) => {
                setTableDrafts((current) => ({ ...current, [block.id]: event.target.value }));
                try {
                  const parsed = JSON.parse(event.target.value) as { headers?: unknown[]; rows?: unknown[][] };
                  setBlocks((current) => current.map((item) => item.id === block.id ? { ...item, headers: parsed.headers ?? [], rows: parsed.rows ?? [] } : item));
                  markDirty();
                } catch {
                  setMessage("Table JSON is incomplete; fix it before autosave.");
                }
              }}
              rows={7}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs"
            />
          </label>
        );
      case "image":
        return (
          <div className="space-y-3">
            <label className="block text-xs font-semibold text-slate-600">
              Upload image
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={!lockAcquired}
                onChange={(event) => void uploadAssetFile(block, "image", event.target.files?.[0])}
                className="mt-1 block w-full text-sm"
              />
            </label>
            <p className="text-[11px] text-slate-500">{asString(block.assetId) ? `Managed asset: ${asString(block.assetId)}` : "No image uploaded yet."}</p>
            {field("alt", "Alternative text")}
            {field("caption", "Caption")}
          </div>
        );
      case "video":
        return (
          <div className="space-y-3">
            {field("title", "Video title")}
            <label className="block text-xs font-semibold text-slate-600">
              Upload MP4 video
              <input
                type="file"
                accept="video/mp4,.mp4"
                disabled={!lockAcquired}
                onChange={(event) => void uploadAssetFile(block, "video", event.target.files?.[0])}
                className="mt-1 block w-full text-sm"
              />
            </label>
            <p className="text-[11px] text-slate-500">{asString(block.assetId) ? `Managed asset: ${asString(block.assetId)}` : "No video uploaded yet. Maximum file size: 2 GiB."}</p>
            <label className="block text-xs font-semibold text-slate-600">
              Optional WebVTT captions
              <input
                type="file"
                accept=".vtt,text/vtt"
                disabled={!lockAcquired}
                onChange={(event) => void uploadAssetFile(block, "caption", event.target.files?.[0])}
                className="mt-1 block w-full text-sm"
              />
            </label>
            {asString(block.captionsAssetId) && <p className="text-[11px] text-slate-500">Captions asset: {asString(block.captionsAssetId)}</p>}
          </div>
        );
      case "diagram":
        return (
          <div className="space-y-3">
            <DiagramEditor
              value={asString(block.svg)}
              disabled={!lockAcquired}
              onChange={(svg) => updateBlock(block.id, "svg", svg)}
            />
            {field("alt", "Alternative text")}
            {field("caption", "Caption")}
          </div>
        );
      case "question":
        return (
          <div className="space-y-3">
            <label className="block text-xs font-semibold text-slate-600">
              Answer type
              <select
                value={asString(block.questionType) || "mcq"}
                onChange={(event) => updateBlock(block.id, "questionType", event.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="mcq">Multiple choice</option>
                <option value="numerical">Numerical</option>
              </select>
            </label>
            {field("prompt", "Problem", true)}
            {block.questionType === "mcq" && (
              <label className="block text-xs font-semibold text-slate-600">
                Choices (one per line)
                <textarea
                  value={Array.isArray(block.choices) ? block.choices.join("\n") : ""}
                  onChange={(event) => updateBlock(block.id, "choices", event.target.value.split("\n"))}
                  rows={4}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-normal"
                />
              </label>
            )}
            {field("answerKey", "Correct answer")}
            {field("explanation", "Explanation", true)}
          </div>
        );
      case "flashcard":
        return <div className="grid gap-3 sm:grid-cols-2">{field("front", "Front", true)}{field("back", "Back", true)}</div>;
      default:
        return null;
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 text-slate-950">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <button type="button" disabled={saveDraft.isPending} onClick={() => void leaveEditor()} className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-40">
              ← Content
            </button>
            <div>
              <p className="text-sm font-bold">{title || "Lesson editor"}</p>
              <p className="text-xs text-slate-500">
                {saveDraft.isPending
                  ? "Saving…"
                  : dirty
                    ? "Unsaved changes"
                    : message || lockMessage || "Draft saved"}
                {!lockAcquired && lockOwner ? ` · Read-only: ${lockOwner} is editing` : ""}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {savePaused && lockAcquired && (
              <button
                type="button"
                onClick={() => saveDraft.mutate({
                  input: getDraftInput(),
                  revision: editRevisionRef.current,
                })}
                className="rounded-xl border border-amber-300 px-3 py-2 text-xs font-bold text-amber-800"
              >
                Retry save
              </button>
            )}
            <button type="button" onClick={() => setPreviewOpen((open) => !open)} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold">
              {previewOpen ? "Edit" : "Preview"}
            </button>
            <button
              type="button"
              disabled={!lockAcquired || dirty || saveDraft.isPending || publish.isPending || !draft}
              onClick={() => {
                if (
                  window.confirm(
                    "Publish this lesson? Learners will see it immediately. Changes to linked assessment items may also appear in other pools.",
                  )
                ) {
                  publish.mutate();
                }
              }}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-40"
            >
              {publish.isPending ? "Publishing…" : "Publish"}
            </button>
          </div>
        </div>
      </header>

      {message && <p role="status" className="mx-auto max-w-[1440px] px-4 pt-3 text-sm text-slate-600 sm:px-6">{message}</p>}
      {publish.isError && (
        <p role="alert" className="mx-auto max-w-[1440px] px-4 pt-3 text-sm text-red-700 sm:px-6">
          {publish.error.message}
        </p>
      )}
      {!lockAcquired && lockMessage && (
        <p role="status" className="mx-auto max-w-[1440px] px-4 pt-3 text-sm text-amber-800 sm:px-6">
          {lockMessage}
        </p>
      )}
      {previewOpen ? (
        <div className="mx-auto max-w-4xl px-4 py-8">
          <EmbeddedLessonReader lessonId={lessonId} programId="" initialDocument={document} previewMode authoringPreview />
        </div>
      ) : (
        <div className="mx-auto grid max-w-[1440px] gap-6 px-4 py-6 lg:grid-cols-[220px_minmax(0,1fr)] sm:px-6">
          <aside className="h-fit rounded-2xl border border-slate-200 bg-white p-4 lg:sticky lg:top-24">
            <p className="mb-3 text-xs font-bold uppercase tracking-wide text-slate-500">Add a block</p>
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-1">
              {blockTypes.map((type) => (
                <button key={type} type="button" disabled={!lockAcquired} onClick={() => appendBlock(type)} className="rounded-xl border border-slate-200 px-3 py-2 text-left text-xs font-semibold capitalize hover:border-indigo-300 hover:bg-indigo-50 disabled:opacity-40">
                  + {type}
                </button>
              ))}
            </div>
            <div className="mt-5 space-y-3 border-t border-slate-100 pt-4">
              <label className="block text-xs font-semibold text-slate-600">
                Short summary
                <input value={summary} disabled={!lockAcquired} onChange={(event) => { setSummary(event.target.value); markDirty(); }} className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-2 text-sm" />
              </label>
              {authoringQuery.data && (
                <label className="block text-xs font-semibold text-slate-600">
                  Topic
                  <select
                    value={subjectId}
                    disabled={!lockAcquired}
                    onChange={(event) => { setSubjectId(event.target.value); markDirty(); }}
                    className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-2 text-sm"
                  >
                    {authoringQuery.data.subjects.map((subject) => (
                      <option key={subject.id} value={subject.id}>
                      {formatTopicPath(subject.id, authoringQuery.data.subjects)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="block text-xs font-semibold text-slate-600">
                Estimated minutes
                <input type="number" min={1} max={600} value={estimatedMinutes} disabled={!lockAcquired} onChange={(event) => { setEstimatedMinutes(Number(event.target.value)); markDirty(); }} className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-2 text-sm" />
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-600">
                <input type="checkbox" checked={isFreePreview} disabled={!lockAcquired} onChange={(event) => { setIsFreePreview(event.target.checked); markDirty(); }} />
                Free preview
              </label>
            </div>
          </aside>

          <section className="mx-auto w-full max-w-3xl space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
              <input
                value={title}
                disabled={!lockAcquired}
                onChange={(event) => { setTitle(event.target.value); markDirty(); }}
                aria-label="Lesson title"
                placeholder="Untitled lesson"
                className="w-full border-0 bg-transparent text-2xl font-extrabold tracking-tight outline-none sm:text-4xl"
              />
              <textarea
                value={bodyMarkdown}
                disabled={!lockAcquired}
                onChange={(event) => { setBodyMarkdown(event.target.value); markDirty(); }}
                aria-label="Lesson overview"
                placeholder="Add a short introduction…"
                rows={2}
                className="mt-3 w-full resize-y border-0 bg-transparent text-sm leading-6 text-slate-500 outline-none"
              />
            </div>
            {blocks.length === 0 && (
              <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
                Add a block from the left, or drag an existing block here to start building the lesson.
              </div>
            )}
            {blocks.map((block, index) => (
              <article
                key={block.id}
                onDragOver={(event) => event.preventDefault()}
                onDrop={() => {
                  if (draggedBlockId) moveBlock(draggedBlockId, block.id);
                  setDraggedBlockId(null);
                }}
                onClick={() => setActiveBlockId(block.id)}
                className={`rounded-2xl border bg-white p-4 shadow-sm sm:p-5 ${activeBlockId === block.id ? "border-indigo-300 ring-2 ring-indigo-100" : "border-slate-200"}`}
              >
                <div className="mb-4 flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <button
                      type="button"
                      draggable={lockAcquired}
                      disabled={!lockAcquired}
                      aria-label={`Drag ${block.type} block`}
                      onDragStart={(event) => {
                        event.dataTransfer.effectAllowed = "move";
                        setDraggedBlockId(block.id);
                      }}
                      onDragEnd={() => setDraggedBlockId(null)}
                      className="cursor-grab text-slate-400 active:cursor-grabbing disabled:cursor-default"
                    >
                      ⠿
                    </button>
                    <span className="truncate text-xs font-bold uppercase tracking-wide text-slate-500">{block.type}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button type="button" aria-label="Move block up" disabled={!lockAcquired || index === 0} onClick={() => moveByOffset(block.id, -1)} className="rounded-lg px-2 py-1 text-xs font-bold text-slate-600 hover:bg-slate-100 disabled:opacity-30">↑</button>
                    <button type="button" aria-label="Move block down" disabled={!lockAcquired || index === blocks.length - 1} onClick={() => moveByOffset(block.id, 1)} className="rounded-lg px-2 py-1 text-xs font-bold text-slate-600 hover:bg-slate-100 disabled:opacity-30">↓</button>
                    <button type="button" aria-label={`Remove ${block.type} block`} disabled={!lockAcquired} onClick={() => removeBlock(block.id)} className="rounded-lg px-2 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-30">Remove</button>
                  </div>
                </div>
                <fieldset disabled={!lockAcquired} className="space-y-3">
                  {renderBlockFields(block)}
                </fieldset>
              </article>
            ))}
            <p className="px-2 text-center text-xs text-slate-400">Changes save automatically. Learners only see the last published version.</p>
          </section>
        </div>
      )}
    </main>
  );
}

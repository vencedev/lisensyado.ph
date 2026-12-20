"use client";

import { renderToString } from "katex";
import { Fragment } from "react";

const LATEX_SEGMENT =
  /(\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g;

export type MathTextHighlight = {
  startOffset: number;
  endOffset: number;
};

function renderTextSegment(
  segment: string,
  sourceOffset: number,
  highlights: readonly MathTextHighlight[],
  trackSourceOffsets: boolean,
  key: number,
) {
  if (!trackSourceOffsets && highlights.length === 0) {
    return <Fragment key={key}>{segment}</Fragment>;
  }

  const boundaries = new Set([0, segment.length]);
  for (const highlight of highlights) {
    if (
      highlight.startOffset < sourceOffset + segment.length &&
      highlight.endOffset > sourceOffset
    ) {
      boundaries.add(Math.max(0, highlight.startOffset - sourceOffset));
      boundaries.add(Math.min(segment.length, highlight.endOffset - sourceOffset));
    }
  }

  const offsets = Array.from(boundaries).sort((a, b) => a - b);
  return offsets.slice(0, -1).map((start, index) => {
    const end = offsets[index + 1]!;
    const startOffset = sourceOffset + start;
    const endOffset = sourceOffset + end;
    const text = segment.slice(start, end);
    const highlighted = highlights.some(
      (range) =>
        range.startOffset <= startOffset && range.endOffset >= endOffset,
    );
    const content = highlighted ? (
      <mark className="rounded-sm bg-yellow-200 px-0.5 text-inherit">
        {text}
      </mark>
    ) : (
      text
    );

    return trackSourceOffsets ? (
      <span
        key={`${key}-${index}`}
        data-source-text=""
        data-source-start={startOffset}
        data-source-end={endOffset}
      >
        {content}
      </span>
    ) : (
      <Fragment key={`${key}-${index}`}>{content}</Fragment>
    );
  });
}

function unwrapLatex(segment: string) {
  if (segment.startsWith("\\(") && segment.endsWith("\\)")) {
    return { latex: segment.slice(2, -2), displayMode: false };
  }
  if (segment.startsWith("\\[") && segment.endsWith("\\]")) {
    return { latex: segment.slice(2, -2), displayMode: true };
  }
  if (segment.startsWith("$$") && segment.endsWith("$$")) {
    return { latex: segment.slice(2, -2), displayMode: true };
  }
  if (segment.startsWith("$") && segment.endsWith("$")) {
    return { latex: segment.slice(1, -1), displayMode: false };
  }
  return null;
}

export function MathText({
  text,
  highlights = [],
  trackSourceOffsets = false,
  forceDisplayMath = false,
}: {
  text: string;
  highlights?: readonly MathTextHighlight[];
  trackSourceOffsets?: boolean;
  forceDisplayMath?: boolean;
}) {
  let sourceOffset = 0;

  return text.split(LATEX_SEGMENT).map((segment, index) => {
    const segmentOffset = sourceOffset;
    sourceOffset += segment.length;
    const parsed = unwrapLatex(segment);
    if (!parsed) {
      return renderTextSegment(
        segment,
        segmentOffset,
        highlights,
        trackSourceOffsets,
        index,
      );
    }

    const displayMode = forceDisplayMath || parsed.displayMode;
    const html = renderToString(parsed.latex, {
      displayMode,
      throwOnError: false,
      trust: false,
    });

    return (
      <span
        key={index}
        data-source-math={trackSourceOffsets ? "" : undefined}
        className={
          displayMode
            ? "my-3 block max-w-full overflow-x-auto"
            : "inline-block max-w-full align-middle"
        }
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  });
}

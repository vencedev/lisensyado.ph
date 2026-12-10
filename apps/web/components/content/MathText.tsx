"use client";

import { renderToString } from "katex";
import { Fragment } from "react";

const LATEX_SEGMENT = /(\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\))/g;

export function MathText({ text }: { text: string }) {
  return (
    <>
      {text.split(LATEX_SEGMENT).map((segment, index) => {
        if (!segment.startsWith("\\(") && !segment.startsWith("\\[")) {
          return <Fragment key={index}>{segment}</Fragment>;
        }

        const displayMode = segment.startsWith("\\[");
        const html = renderToString(segment.slice(2, -2), {
          displayMode,
          throwOnError: false,
          trust: false,
        });

        return (
          <span
            key={index}
            className={
              displayMode
                ? "my-3 block max-w-full overflow-x-auto"
                : "inline-block max-w-full align-middle"
            }
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
      })}
    </>
  );
}

import { renderToString } from "katex";

const explicit =
  /(```[\s\S]*?```|`[^`\n]+`|https?:\/\/\S+|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$\$[\s\S]+?\$\$|\$[^$\n]+?\$(?!\d))/g;

// A prose word, punctuation or newline ends a possible bare expression.
// Keep grouped arguments together, including spaces in \text{...}.
const tokens =
  /\\[a-zA-Z]+|\\[,;! ]|\{(?:[^{}\n]|\{[^{}\n]*\})*\}|[A-Za-z]+|\d+(?:\.\d+)?|[ \t]+|[\s\S]/gu;

type Segment = {
  source: string;
  latex?: string;
  display?: boolean;
  inlineHtml?: string;
};

function bareSegments(text: string): Segment[] {
  if (!/[\\_^=α-ωΑ-Ω]/u.test(text)) return [{ source: text }];
  const parts: Segment[] = [];
  let cursor = 0;
  let start = 0;

  function flush(end: number) {
    const raw = text.slice(start, end);
    // Don't absorb the start of a prose aside or an English article.
    const latex = raw
      .trim()
      .replace(/^[Aa]\s+(?=\\[a-zA-Z])/, "")
      .replace(/^\)+\s*/, "")
      .replace(/\s*\(+$/, "");
    if (/^[_^=]|[=^_+\-*/]$/.test(latex)) return;
    if (!/\\[a-zA-Z]|[_^]\S|\S\s*=\s*\S|[α-ωΑ-Ω]/u.test(latex)) return;
    const offset = start + raw.indexOf(latex);
    let inlineHtml: string;
    try {
      // Unknown commands and incomplete input must remain editable as plain text.
      inlineHtml = renderToString(latex, {
        trust: false,
        throwOnError: true,
        strict: "error",
      });
    } catch {
      return;
    }
    if (cursor < offset) parts.push({ source: text.slice(cursor, offset) });
    parts.push({ source: latex, latex, inlineHtml });
    cursor = offset + latex.length;
  }

  for (const token of text.matchAll(tokens)) {
    const value = token[0];
    if (/^(?:\\|\{|\d|[ \t]|[A-Za-zα-ωΑ-Ω=+*/()<>^_-]$)/u.test(value)) continue;
    if (
      /^[A-Za-z]{2,3}$/.test(value) &&
      text[token.index + value.length] === "^"
    )
      continue;
    flush(token.index);
    start = token.index + value.length;
  }
  flush(text.length);
  if (cursor < text.length) parts.push({ source: text.slice(cursor) });
  return parts;
}

export function mathSegments(text: string): Segment[] {
  return text.split(explicit).flatMap((source, i): Segment[] => {
    if (i % 2 === 0) return bareSegments(source);
    if (source.startsWith("`") || source.startsWith("http"))
      return [{ source }];
    const display = source.startsWith("\\[") || source.startsWith("$$");
    const width = source.startsWith("$") && !display ? 1 : 2;
    return [{ source, latex: source.slice(width, -width), display }];
  });
}

export function normalizeMath(text: string) {
  return mathSegments(text)
    .map(({ source, latex, display }) => {
      if (latex === undefined) return source;
      return display ? "\\[" + latex + "\\]" : "\\(" + latex + "\\)";
    })
    .join("");
}

export function mathBlockText(value: string, display: boolean) {
  const text = value.trim();
  if (
    !text ||
    text.startsWith("\\(") ||
    text.startsWith("\\[") ||
    text.startsWith("$")
  ) {
    return normalizeMath(text);
  }
  return display ? "\\[" + text + "\\]" : "\\(" + text + "\\)";
}

// Only author-facing text is eligible. Never interpret IDs, code, SVG or grading numbers.
export function normalizeLessonBlock<T extends Record<string, unknown>>(
  block: T,
) {
  if (block.type === "code") return block;
  const result: Record<string, unknown> = { ...block };
  for (const key of [
    "front",
    "back",
    "text",
    "prompt",
    "explanation",
    "caption",
    "imageCaption",
    "title",
  ]) {
    if (typeof block[key] === "string") result[key] = normalizeMath(block[key]);
  }
  if (block.type === "math" && typeof block.latex === "string") {
    result.latex = mathBlockText(block.latex, block.display !== false);
  }
  const normalizeCell = (value: unknown) => {
    if (typeof value === "string") return normalizeMath(value);
    if (!value || typeof value !== "object" || Array.isArray(value))
      return value;
    const cell = { ...value } as Record<string, unknown>;
    if (typeof cell.text === "string") cell.text = normalizeMath(cell.text);
    if (Array.isArray(cell.lines)) {
      cell.lines = cell.lines.map((line) =>
        typeof line === "string" ? normalizeMath(line) : line,
      );
    }
    return cell;
  };
  for (const key of ["items", "columns", "headers", "choices"]) {
    if (Array.isArray(block[key])) result[key] = block[key].map(normalizeCell);
  }
  if (Array.isArray(block.rows)) {
    result.rows = block.rows.map((row) =>
      Array.isArray(row) ? row.map(normalizeCell) : row,
    );
  }
  if (block.questionType === "mcq" && typeof block.answerKey === "string") {
    result.answerKey = normalizeMath(block.answerKey);
  }
  return result;
}

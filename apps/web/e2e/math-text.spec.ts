import { expect, test } from "@playwright/test";
import { resolveLessonVideo } from "../lib/lesson-video";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MathText } from "../components/content/MathText";
import {
  normalizeLessonBlock,
  normalizeMath,
} from "../components/content/math-segments";

const equilibrium = String.raw`\sum F_x = 0 \sum F_y = 0`;

test("a legacy flashcard answer renders both equilibrium equations", () => {
  const html = renderToStaticMarkup(
    createElement(MathText, { text: equilibrium }),
  );
  expect(html).toContain('class="katex"');
  expect(html.match(/∑/g)?.length).toBeGreaterThanOrEqual(2);
  expect(html).not.toContain("katex-error");
});

test("flashcard drafts save canonical math without wrapping prose twice", () => {
  const card = { type: "flashcard", front: "Find F_x.", back: equilibrium };
  const saved = normalizeLessonBlock(card);
  expect(saved.front).toBe("Find \\(F_x\\).");
  expect(saved.back).toBe("\\(" + equilibrium + "\\)");
  expect(normalizeLessonBlock(saved)).toEqual(saved);
  expect(card.back).toBe(equilibrium);
});

test("mixed text preserves punctuation, explicit math and source offsets", () => {
  expect(normalizeMath("F_x = 0 (horizontal)")).toBe(
    "\\(F_x = 0\\) (horizontal)",
  );
  expect(normalizeMath("Find a \\frac{1}{2} value")).toBe(
    "Find a \\(\\frac{1}{2}\\) value",
  );
  expect(normalizeMath("M = F(d + e)")).toBe("\\(M = F(d + e)\\)");
  const text = "Use \\(x\\) and F_y = 0.\nCheck \\frac{1}{2} now.";
  expect(normalizeMath(text)).toBe(
    "Use \\(x\\) and \\(F_y = 0\\).\nCheck \\(\\frac{1}{2}\\) now.",
  );
  const startOffset = text.indexOf("now");
  const html = renderToStaticMarkup(
    createElement(MathText, {
      text,
      trackSourceOffsets: true,
      highlights: [{ startOffset, endOffset: startOffset + 3 }],
    }),
  );
  expect(html).toContain('data-source-start="' + startOffset + '"');
  expect(html).toMatch(/<mark[^>]*>now<\/mark>/);
});

test("lesson fields keep grading values, source code and ordinary text intact", () => {
  for (const text of [
    "From $5 to $10",
    "Use `x = 1` here",
    "https://example.com/?x=2",
  ]) {
    expect(normalizeMath(text)).toBe(text);
  }
  expect(normalizeMath("Angle θ.")).toBe("Angle \\(θ\\).");
  for (const text of [
    "Card 1 / 2",
    "A beam resists bending.",
    "item_key",
    "\\unknown{a}",
    "\\frac{1}",
  ]) {
    expect(normalizeMath(text)).toBe(text);
  }
  const code = { type: "code", text: "x = 1" };
  expect(normalizeLessonBlock(code)).toEqual(code);
  expect(normalizeLessonBlock({ type: "math", latex: "x" }).latex).toBe(
    "\\[x\\]",
  );
  expect(
    normalizeLessonBlock({ type: "table", rows: [["x^2", 10]] }).rows,
  ).toEqual([["\\(x^2\\)", 10]]);
  const mcq = {
    type: "question",
    questionType: "mcq",
    choices: ["x^2"],
    answerKey: "x^2",
  };
  expect(normalizeLessonBlock(mcq)).toMatchObject({
    choices: ["\\(x^2\\)"],
    answerKey: "\\(x^2\\)",
  });
  expect(
    normalizeLessonBlock({ ...mcq, questionType: "numerical", answerKey: "10" })
      .answerKey,
  ).toBe("10");
  expect(normalizeMath("$$x^2$$ and $x$")).toBe("\\[x^2\\] and \\(x\\)");
});

test("only approved video providers become frames and direct files use the video player", () => {
  expect(resolveLessonVideo("https://vimeo.com/12345")).toEqual({
    kind: "iframe",
    src: "https://player.vimeo.com/video/12345",
  });
  expect(
    resolveLessonVideo("https://cdn.example.org/example.webm?key=abc")?.kind,
  ).toBe("video");
  expect(
    resolveLessonVideo("https://external.example.org/embed/123"),
  ).toBeNull();
  expect(
    resolveLessonVideo("https://user:secret@example.org/file.mp4"),
  ).toBeNull();
});

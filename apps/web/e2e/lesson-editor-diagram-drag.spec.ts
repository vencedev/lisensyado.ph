import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  const contentCapability = {
    key: "content.manage",
    name: "Manage Content",
    description: "Manage lesson content.",
    group: "Learning",
    href: "/admin/content",
    navigationLabel: "Review Materials",
  };
  const lesson = {
    id: "lesson-1",
    subjectId: "subject-1",
    title: "Diagram test",
    summary: "Diagram test",
    bodyMarkdown: "",
    isFreePreview: false,
    estimatedMinutes: 20,
    sortOrder: 0,
    isPublished: false,
  };
  let document = {
    title: "Diagram test",
    blocks: [
      {
        id: "diagram-1",
        type: "diagram",
        svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360"/>',
        alt: "",
        caption: "",
      },
    ],
  };
  let version = 1;

  await page.context().route("http://localhost:4000/**", async (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    let body: unknown = [];

    if (pathname === "/auth/me") {
      body = {
        id: "admin-1",
        email: "admin@example.test",
        fullName: "Admin User",
        nickname: null,
        role: "admin",
        targetExamDate: null,
        avatarUrl: null,
      };
    } else if (pathname === "/auth/portal-access") {
      body = { capabilities: ["content.manage"], staffRoles: [] };
    } else if (pathname === "/admin/staff-roles/capabilities") {
      body = [contentCapability];
    } else if (
      pathname === "/content/lessons/lesson-1/editor-lock" &&
      request.method() === "DELETE"
    ) {
      await route.fulfill({ status: 204 });
      return;
    } else if (pathname === "/content/lessons/lesson-1/editor-lock") {
      body = { acquired: true, lockOwner: null, lockExpiresAt: null };
    } else if (
      pathname === "/content/lessons/lesson-1/draft" &&
      request.method() === "PUT"
    ) {
      document = request.postDataJSON().document;
      version += 1;
      body = {
        lesson,
        document,
        version,
        updatedAt: "2026-01-01T00:00:00.000Z",
        lockAcquired: true,
        lockOwner: null,
        lockExpiresAt: null,
      };
    } else if (
      pathname ===
        "/content/lessons/lesson-1/embedded-document/preview" &&
      request.method() === "POST"
    ) {
      const input = request.postDataJSON() as {
        document: Record<string, unknown>;
      };
      body = {
        document: input.document,
        warnings: [],
        questionCount: 1,
        flashcardCount: 1,
      };
    } else if (pathname === "/content/lessons/lesson-1/draft") {
      body = {
        lesson,
        document,
        version,
        updatedAt: "2026-01-01T00:00:00.000Z",
        lockAcquired: true,
        lockOwner: null,
        lockExpiresAt: null,
      };
    } else if (pathname === "/content/programs/program-1/authoring") {
      body = {
        subjects: [
          {
            id: "subject-1",
            parentId: null,
            code: "CE",
            name: "Civil Engineering",
            description: "",
            sortOrder: 0,
          },
        ],
        lessons: [],
        questions: [],
        flashcards: [],
      };
    }

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(body),
    });
  });

  await page.goto("/admin/content/lessons/lesson-1/edit?programId=program-1");
});

test("authors preview and import JSON from the editor", async ({ page }) => {
  const imported = {
    title: "Diagram test",
    blocks: [
      {
        id: "imported-heading",
        type: "heading",
        level: 2,
        text: "Imported section",
      },
    ],
    questions: [],
    flashcards: [],
  };
  await expect(
    page.getByRole("button", { name: "← Content" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Import JSON" }).click();
  await page.getByLabel("Embedded lesson JSON").fill(JSON.stringify(imported));
  await page.getByRole("button", { name: "Preview JSON" }).click();
  const preview = page.getByRole("region", {
    name: "Imported JSON preview",
  });
  await expect(preview.locator("iframe")).toHaveAttribute(
    "srcdoc",
    /Imported section/,
  );
  await expect(preview).toContainText("1 Question Bank/Practice question");
  await expect(preview).toContainText("1 Flash Card");
  const saveRequest = page.waitForRequest(
    (request) =>
      request.method() === "PUT" &&
      request.url().endsWith("/lesson-1/draft"),
  );
  await page.getByRole("button", { name: "Import into draft" }).click();
  expect((await saveRequest).postDataJSON().document).toEqual(imported);
  await expect(
    page.getByRole("status").filter({
      hasText: "Imported JSON saved to the lesson draft.",
    }),
  ).toContainText(
    "Imported JSON saved to the lesson draft.",
  );
});

test("flashcard authors see the formula and save delimited LaTeX", async ({
  page,
}) => {
  await page.getByRole("button", { name: "+ flashcard", exact: true }).click();
  const answer = "\\sum F_x = 0 \\sum F_y = 0";
  const back = page.getByRole("textbox", { name: "Back", exact: true });
  await page
    .getByLabel("Front", { exact: true })
    .fill("Equilibrium conditions");
  const saved = page.waitForRequest(
    (request) =>
      request.method() === "PUT" &&
      request.url().endsWith("/lesson-1/draft") &&
      Boolean(request.postDataJSON().document.blocks.at(-1).back),
  );
  await back.fill(answer);
  const preview = page.getByRole("group", { name: "Back preview" });
  await expect(preview.locator(".katex")).toBeVisible();
  expect((await saved).postDataJSON().document.blocks.at(-1).back).toBe(
    "\\(" + answer + "\\)",
  );
  await expect(back).toHaveValue(answer);
});

test("authors can draw, select, move, and delete diagram objects", async ({
  page,
}) => {
  const canvas = page.getByRole("img", {
    name: "Draw on the diagram canvas",
  });
  await expect(canvas).toBeVisible();
  const getBounds = async () => {
    await canvas.scrollIntoViewIfNeeded();
    const bounds = await canvas.boundingBox();
    if (!bounds) throw new Error("Diagram canvas has no visible bounds.");
    return bounds;
  };

  const drag = async (
    startX: number,
    startY: number,
    endX: number,
    endY: number,
  ) => {
    const bounds = await getBounds();
    await page.mouse.move(
      bounds.x + bounds.width * startX,
      bounds.y + bounds.height * startY,
    );
    await page.mouse.down();
    await page.mouse.move(
      bounds.x + bounds.width * endX,
      bounds.y + bounds.height * endY,
      { steps: 5 },
    );
    await page.mouse.up();
  };

  await drag(0.2, 0.2, 0.4, 0.4);
  await drag(0.6, 0.2, 0.8, 0.4);
  const preview = page.getByTitle("Diagram preview");
  await expect(preview).toHaveAttribute("srcdoc", /<rect x="128" y="72"/);
  await expect(preview).toHaveAttribute("srcdoc", /<rect x="384" y="72"/);

  await page.getByRole("button", { name: "Pointer", exact: true }).click();
  let bounds = await getBounds();
  await page.mouse.click(
    bounds.x + bounds.width * 0.3,
    bounds.y + bounds.height * 0.3,
  );
  await expect(page.getByText("1 object selected")).toBeVisible();

  await page.getByRole("button", { name: "Rectangle select" }).click();
  await drag(0.1, 0.1, 0.9, 0.5);
  await expect(page.getByText("2 objects selected")).toBeVisible();

  await page.getByRole("button", { name: "Pointer", exact: true }).click();
  await drag(0.3, 0.3, 0.4, 0.4);
  await expect(preview).toHaveAttribute("srcdoc", /<rect x="192" y="108"/);
  await expect(preview).toHaveAttribute("srcdoc", /<rect x="448" y="108"/);

  await page.getByRole("button", { name: "Freeform select" }).click();
  bounds = await getBounds();
  await page.mouse.move(
    bounds.x + bounds.width * 0.25,
    bounds.y + bounds.height * 0.25,
  );
  await page.mouse.down();
  await page.mouse.move(
    bounds.x + bounds.width * 0.6,
    bounds.y + bounds.height * 0.25,
    { steps: 2 },
  );
  await page.mouse.move(
    bounds.x + bounds.width * 0.6,
    bounds.y + bounds.height * 0.6,
    { steps: 2 },
  );
  await page.mouse.move(
    bounds.x + bounds.width * 0.25,
    bounds.y + bounds.height * 0.6,
    { steps: 2 },
  );
  await page.mouse.move(
    bounds.x + bounds.width * 0.25,
    bounds.y + bounds.height * 0.25,
    { steps: 2 },
  );
  await page.mouse.up();
  await expect(page.getByText("1 object selected")).toBeVisible();

  const deleteButton = page.getByRole("button", {
    name: "Delete selected diagram objects",
  });
  await deleteButton.click();
  await expect(preview).not.toHaveAttribute("srcdoc", /<rect x="192" y="108"/);
  await expect(preview).toHaveAttribute("srcdoc", /<rect x="448" y="108"/);

  await page.getByRole("button", { name: "Pointer", exact: true }).click();
  bounds = await getBounds();
  await page.mouse.click(
    bounds.x + bounds.width * 0.8,
    bounds.y + bounds.height * 0.4,
  );
  await expect(page.getByText("1 object selected")).toBeVisible();
  await canvas.focus();
  await page.keyboard.press("Delete");
  await expect(preview).not.toHaveAttribute("srcdoc", /<rect x="448" y="108"/);
});

test("invalid table edits pause autosave, publishing and exit until repaired", async ({
  page,
}) => {
  const publish = page.getByRole("button", { name: "Publish", exact: true });
  await page.getByRole("button", { name: "+ table", exact: true }).click();
  await expect(publish).toBeEnabled();
  const table = page.getByLabel("Table data (JSON)");
  await table.fill('{"headers": [');
  await expect(page.locator("main").getByRole("alert")).toContainText(
    "table JSON",
  );
  await expect(publish).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Close editor" }),
  ).toBeDisabled();
  await page.getByLabel("Lesson title").fill("Edited title");
  await table.fill('{"headers":["x"],"rows":[[]]}');
  await expect(publish).toBeDisabled();
  const saving = page.waitForRequest((r) => r.method() === "PUT");
  await table.fill('{"headers":["x"],"rows":[["F_x"]]}');
  const input = (await saving).postDataJSON();
  expect(input.document.blocks.at(-1).rows).toEqual([["\\(F_x\\)"]]);
  expect(input.title).toBe("Edited title");
  await expect(publish).toBeEnabled();
});

test("leaving freezes edits until the final draft save completes", async ({
  page,
}) => {
  const title = page.getByLabel("Lesson title");
  await expect(title).toBeEditable();
  let resume!: () => void;
  const waiting = new Promise<void>((resolve) => {
    resume = resolve;
  });
  await page.route("**/lesson-1/draft", async (route) => {
    await waiting;
    await route.fallback();
  });
  await title.fill("Final version");
  const put = page.waitForRequest((r) => r.method() === "PUT");
  await page.getByRole("button", { name: "Close editor" }).click();
  expect((await put).postDataJSON().title).toBe("Final version");
  await expect(title).toBeDisabled();
  resume();
  await expect(page).toHaveURL(/\/admin\/content$/);
  await expect(
    page.getByRole("heading", { name: "Review Materials" }),
  ).toBeVisible();
});

test("a temporary lock renewal failure retries without a reload", async ({
  page,
}) => {
  await page.clock.install();
  let count = 0;
  await page.route("**/lesson-1/editor-lock", async (route) => {
    if (route.request().method() !== "PATCH") return route.fallback();
    count++;
    if (count === 1) return route.abort();
    return route.fulfill({ json: { acquired: true } });
  });
  await page.reload();
  const title = page.getByLabel("Lesson title");
  await expect(title).toBeEditable();
  await page.clock.fastForward(61000);
  await expect(title).toBeDisabled();
  await page.clock.fastForward(11000);
  await expect(title).toBeEditable();
  expect(count).toBe(2);
});

test("problem and group uploads block publish and survive preview", async ({
  page,
}) => {
  const publish = page.getByRole("button", { name: "Publish", exact: true });
  const question = page.getByRole("button", {
    name: "+ question",
    exact: true,
  });
  await question.click();
  await page.getByPlaceholder("e.g. G1").fill("G1");
  await page.getByLabel(/Shared group stem/).fill("Given F_x = 0");
  await page
    .getByLabel("Past board exam label (optional)")
    .fill("November 2024 CELE · Problem 12");
  await expect(publish).toBeEnabled();
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2NkYGD4DwABBAEAHnOcQAAAAABJRU5ErkJggg==",
    "base64",
  );
  const file = { name: "beam.png", mimeType: "image/png", buffer: png };
  let resume!: () => void;
  const waiting = new Promise<void>((resolve) => {
    resume = resolve;
  });
  let id = 0;
  await page.route("**/assets/upload-url", (route) =>
    route.fulfill({
      json: {
        assetId: "asset-" + ++id,
        uploadUrl: "http://localhost:3000/mock-upload",
      },
    }),
  );
  await page.route("**/mock-upload", async (route) => {
    await waiting;
    await route.fulfill({ status: 200 });
  });
  await page.route("**/assets/*/preview", (route) =>
    route.fulfill({
      body: png,
      contentType: "image/png",
      headers: {
        "access-control-allow-origin": "http://localhost:3000",
        "access-control-allow-credentials": "true",
      },
    }),
  );
  await page.getByLabel("Upload shared group image").setInputFiles(file);
  await expect(publish).toBeDisabled();
  await expect(page.getByText("Uploading lesson media...")).toBeVisible();
  resume();
  await expect(
    page.getByRole("button", { name: "Remove shared image" }),
  ).toBeVisible();
  await page.getByLabel("Upload image", { exact: true }).setInputFiles(file);
  await expect(
    page.getByRole("button", { name: "Remove image", exact: true }),
  ).toBeVisible();
  await question.click();
  const saving = page.waitForRequest(
    (r) =>
      r.method() === "PUT" &&
      r.url().endsWith("/draft") &&
      r.postDataJSON().document.blocks.at(-1).groupId === "G1",
  );
  await page.getByPlaceholder("e.g. G1").last().fill("G1");
  const doc = (await saving).postDataJSON().document;
  expect(doc.questionGroups[0].questionIds).toHaveLength(2);
  expect(doc.questionGroups[0].stem).toBe("Given \\(F_x = 0\\)");
  expect(doc.questionGroups[0].pastBoardExamLabel).toBe(
    "November 2024 CELE · Problem 12",
  );
  expect(doc.questionGroups[0].image.assetId).toBe("asset-1");
  expect(doc.blocks[1].assetId).toBe("asset-2");
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await expect(page.locator('img[src*="/assets/asset-1/"]')).toHaveCount(2);
  await expect(page.locator('img[src*="/assets/asset-2/"]')).toHaveCount(1);
});

test("authors can label a standalone past board question", async ({
  page,
}) => {
  await page.getByRole("button", { name: "+ question", exact: true }).click();
  const label = page.getByLabel("Past board exam label (optional)");
  const saving = page.waitForRequest(
    (request) =>
      request.method() === "PUT" &&
      request.url().endsWith("/draft") &&
      request
        .postDataJSON()
        .document.blocks.at(-1)
        .tags?.includes("Past Board Exam · November 2024 CELE · Problem 12"),
  );

  await label.fill("November 2024 CELE · Problem 12");
  const saved = await saving;
  expect(saved.postDataJSON().document.blocks.at(-1).tags).toEqual([
    "Past Board Exam · November 2024 CELE · Problem 12",
  ]);
});

test("orphaned MCQ reference exposes choices for repair", async ({ page }) => {
  await page.route("**/content/lessons/lesson-1/draft", async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    await route.fulfill({
      json: {
        lesson: {
          id: "lesson-1",
          subjectId: "subject-1",
          title: "Orphan question",
          summary: "",
          bodyMarkdown: "",
          isFreePreview: false,
          estimatedMinutes: 20,
          sortOrder: 0,
          isPublished: true,
        },
        document: {
          title: "Orphan question",
          blocks: [
            {
              id: "question-2",
              type: "question",
              itemKey: "missing-question",
              groupId: "1",
              order: 2,
            },
          ],
        },
        version: 1,
        updatedAt: "2026-01-01T00:00:00.000Z",
        lockAcquired: true,
        lockOwner: null,
        lockExpiresAt: null,
      },
    });
  });
  await page.reload();

  await expect(
    page.getByLabel(/Choices \(one per line/),
  ).toBeVisible();
});

test("custom video and heading-based contents render in preview", async ({
  page,
}) => {
  await page.route("https://www.youtube-nocookie.com/**", (route) =>
    route.fulfill({ body: "" }),
  );
  await page.getByRole("button", { name: "+ Table of Contents" }).click();
  await page.getByRole("button", { name: "+ heading", exact: true }).click();
  await page.getByLabel("Heading", { exact: true }).fill("Equilibrium F_x");
  await page.getByRole("button", { name: "+ video", exact: true }).click();
  const url = page.getByLabel(/Custom video URL/);
  await url.fill("http://example.org/video.mp4");
  await expect(page.locator("main").getByRole("alert")).toContainText("HTTPS");
  await url.fill("https://youtu.be/abcdefghijk");
  await expect(
    page.getByRole("button", { name: "Publish", exact: true }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  const contents = page.getByRole("navigation", { name: "Table of Contents" });
  await expect(contents.locator(".katex")).toBeVisible();
  await contents.getByRole("button").click();
  await expect(
    page.locator('iframe[src*="youtube-nocookie.com/embed/abcdefghijk"]'),
  ).toBeVisible();
});

test("pen draws a path and pointer can select and remove it", async ({
  page,
}) => {
  const canvas = page.getByRole("img", { name: "Draw on the diagram canvas" });
  await page
    .getByRole("group", { name: "Shapes and drawing tools" })
    .getByRole("button", { name: "Pen", exact: true })
    .click();
  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  await page.mouse.move(x - 30, y);
  await page.mouse.down();
  await page.mouse.move(x + 30, y, { steps: 10 });
  await page.mouse.up();
  const frame = page.getByTitle("Diagram preview");
  await expect(frame).toHaveAttribute("srcdoc", /<path d="M/);
  await page
    .getByRole("group", { name: "Selection tools" })
    .getByRole("button", { name: "Pointer" })
    .click();
  await canvas.click();
  await page
    .getByRole("button", { name: "Delete selected diagram objects" })
    .click();
  await expect(frame).not.toHaveAttribute("srcdoc", /<path d="M/);
});

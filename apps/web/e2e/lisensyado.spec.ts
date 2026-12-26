import { expect, test, type Page } from "@playwright/test";

async function expectCompactCenteredSidebar(page: Page) {
  const sidebar = page.locator("aside").filter({
    has: page.getByRole("button", { name: /^(Expand|Collapse) sidebar$/ }),
  });
  await expect(sidebar).toBeVisible();
  const box = await sidebar.boundingBox();
  const viewport = page.viewportSize();
  if (!box || !viewport) {
    throw new Error("Expected the desktop sidebar and viewport to be measurable.");
  }
  expect(box.height).toBeLessThan(viewport.height * 0.9);
  expect(
    Math.abs(box.y + box.height / 2 - viewport.height / 2),
  ).toBeLessThan(24);
}

test.describe("Lisensyado E2E journeys", () => {
  test("registration does not display the sign-in device approval step", async ({
    page,
  }) => {
    await page.route("http://localhost:4000/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      let data: unknown = [];
      if (pathname === "/programs") {
        data = [
          {
            id: "program-1",
            code: "CE",
            name: "Civil Engineering",
            subjects: [],
          },
        ];
      } else if (pathname === "/auth/me") {
        data = null;
      } else if (pathname === "/auth/portal-access") {
        data = { capabilities: [], staffRoles: [] };
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    });

    await page.goto("/register?approval=1");

    await expect(
      page.getByRole("heading", { name: "Create your account" }),
    ).toBeVisible();
    await expect(page.getByLabel("Full name")).toBeVisible();
    await expect(page.getByLabel("Nickname", { exact: true })).toBeVisible();
    await expect(page.getByLabel("School name", { exact: true })).toBeVisible();
    await expect(
      page.getByLabel("Nickname", { exact: true }),
    ).toHaveAttribute("required", "");
    await expect(
      page.getByLabel("School name", { exact: true }),
    ).toHaveAttribute("required", "");
    const schoolInput = page.getByLabel("School name", { exact: true });
    await schoolInput.fill("University of the Philippines-Los Baños");
    const suggestion = page.getByRole("option", {
      name: "University of the Philippines-Los Baños",
    });
    await expect(suggestion).toBeVisible();
    const inputBounds = await schoolInput.boundingBox();
    const suggestionBounds = await suggestion.boundingBox();
    if (!inputBounds || !suggestionBounds) {
      throw new Error("School input or suggestion is not visible");
    }
    expect(suggestionBounds.y).toBeGreaterThan(
      inputBounds.y + inputBounds.height,
    );
    await schoolInput.press("ArrowDown");
    await expect(suggestion).toHaveAttribute("aria-selected", "true");
    await schoolInput.press("Enter");
    await expect(schoolInput).toHaveValue(
      "University of the Philippines-Los Baños",
    );
    await expect(page.getByText("Waiting for approval...")).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Create account" }),
    ).toBeVisible();
  });

  test("Program picker opens unselected and allows one selection", async ({
    page,
  }) => {
    await page.route("http://localhost:4000/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      let body: unknown = [];
      if (pathname === "/auth/me") {
        body = null;
      } else if (pathname === "/auth/portal-access") {
        body = { capabilities: [], staffRoles: [] };
      } else if (pathname === "/programs") {
        body = [
          {
            id: "program-1",
            code: "CE",
            name: "Civil Engineering",
            subjects: [
              {
                id: "subject-root",
                parentId: null,
                code: "MSTE",
                name: "Mathematics",
                description: "",
                sortOrder: 0,
              },
              {
                id: "subject-child",
                parentId: "subject-root",
                code: "ALG",
                name: "Algebra",
                description: "",
                sortOrder: 1,
              },
            ],
          },
          {
            id: "program-2",
            code: "ME",
            name: "Mechanical Engineering",
            subjects: [],
          },
        ];
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(body),
      });
    });

    const programsLoaded = page.waitForResponse((response) =>
      new URL(response.url()).pathname === "/programs",
    );
    await page.goto("/register");
    await programsLoaded;
    const selectProgram = page.getByText("Select Program", { exact: true });
    await expect(selectProgram).toBeVisible();
    const selectProgramButton = page.getByRole("button", {
      name: "Select Program",
    });
    await selectProgramButton.click();
    await expect(
      page.getByRole("dialog", { name: "Select Program" }),
    ).toBeVisible();

    const civilEngineering = page.getByRole("radio", {
      name: /CE — Civil Engineering/,
    });
    const mechanicalEngineering = page.getByRole("radio", {
      name: /ME — Mechanical Engineering/,
    });
    const civilEngineeringOption = page
      .getByRole("dialog", { name: "Select Program" })
      .locator("label")
      .filter({ has: civilEngineering });
    await expect(civilEngineeringOption).toContainText("MSTE");
    await expect(civilEngineeringOption).not.toContainText("ALG");
    await expect(civilEngineering).not.toBeChecked();
    await expect(mechanicalEngineering).not.toBeChecked();
    await civilEngineering.click();
    await expect(selectProgramButton).toContainText("Civil Engineering");
    await expect(
      page.getByRole("dialog", { name: "Select Program" }),
    ).not.toBeVisible();

    await selectProgramButton.click();
    await expect(civilEngineering).toBeChecked();
    await mechanicalEngineering.click();
    await expect(selectProgramButton).toContainText("Mechanical Engineering");
    await selectProgramButton.click();
    await expect(civilEngineering).not.toBeChecked();
    await expect(mechanicalEngineering).toBeChecked();
  });

  test("lesson search opens content and scopes Practice; Flash Cards popup filters Topics and review status", async ({
    page,
  }) => {
    const overview = {
      topics: [
        {
          id: "topic-structures",
          parentId: null,
          code: "STR",
          name: "Structural Mechanics",
          description: "",
          sortOrder: 0,
          children: [
            {
              id: "topic-beams",
              parentId: "topic-structures",
              code: "BM",
              name: "Beam Analysis",
              description: "",
              sortOrder: 0,
              children: [],
            },
            {
              id: "topic-trusses",
              parentId: "topic-structures",
              code: "TR",
              name: "Truss Analysis",
              description: "",
              sortOrder: 1,
              children: [],
            },
          ],
        },
        {
          id: "topic-other",
          parentId: null,
          code: "OTH",
          name: "Other Topic",
          description: "",
          sortOrder: 1,
          children: [],
        },
      ],
      lessons: [
        {
          id: "lesson-1",
          subjectId: "topic-beams",
          subjectCode: "BM",
          title: "Beam Design Fundamentals",
          summary: "Learn beam design.",
          bodyMarkdown: "Beam design content.",
          isFreePreview: true,
          locked: false,
          completed: false,
          materials: [],
        },
        {
          id: "lesson-2",
          subjectId: "topic-trusses",
          subjectCode: "TR",
          title: "Truss Design Fundamentals",
          summary: "Learn truss design.",
          bodyMarkdown: "Truss design content.",
          isFreePreview: true,
          locked: false,
          completed: false,
          materials: [],
        },
      ],
      practiceQuestions: [
        {
          id: "question-1",
          subjectId: "topic-beams",
          subjectCode: "BM",
          sourceLessonId: "lesson-1",
          lessonTitle: "Beam Design Fundamentals",
          type: "mcq",
          prompt: "Beam question",
          diagramSvg: null,
          tags: [],
          choices: ["A", "B"],
        },
        {
          id: "question-2",
          subjectId: "topic-trusses",
          subjectCode: "TR",
          sourceLessonId: "lesson-2",
          lessonTitle: "Truss Design Fundamentals",
          type: "mcq",
          prompt: "Truss question",
          diagramSvg: null,
          tags: [],
          choices: ["A", "B"],
        },
      ],
      flashcards: [
        {
          id: "card-parent",
          subjectId: "topic-structures",
          subjectCode: "STR",
          sourceLessonId: null,
          front: "Parent card",
          back: "Parent answer",
          lastRating: "good",
        },
        {
          id: "card-beam-1",
          subjectId: "topic-beams",
          subjectCode: "BM",
          sourceLessonId: "lesson-1",
          front: "Beam card one",
          back: "Beam answer one",
          lastRating: "again",
        },
        {
          id: "card-beam-2",
          subjectId: "topic-beams",
          subjectCode: "BM",
          sourceLessonId: "lesson-1",
          front: "Beam card two",
          back: "Beam answer two",
          lastRating: null,
        },
        {
          id: "card-truss",
          subjectId: "topic-trusses",
          subjectCode: "TR",
          sourceLessonId: "lesson-2",
          front: "Truss card",
          back: "Truss answer",
          lastRating: "hard",
        },
        {
          id: "card-other",
          subjectId: "topic-other",
          subjectCode: "OTH",
          sourceLessonId: null,
          front: "Other card",
          back: "Other answer",
          lastRating: "easy",
        },
      ],
    };

    await page.route("http://localhost:4000/**", async (route) => {
      const url = new URL(route.request().url());
      const { pathname } = url;
      let body: unknown = [];
      if (pathname === "/auth/me") {
        body = {
          id: "reviewee-1",
          email: "reviewee@example.test",
          fullName: "Test Reviewee",
          nickname: null,
          role: "reviewee",
        };
      } else if (pathname === "/auth/portal-access") {
        body = { capabilities: [], staffRoles: [] };
      } else if (pathname === "/programs/registrations") {
        body = [
          {
            programId: "program-1",
            code: "CE",
            name: "Civil Engineering",
          },
        ];
      } else if (
        pathname === "/learning/programs/program-1/overview"
      ) {
        body = overview;
      } else if (pathname === "/learning/programs/program-1/search") {
        body =
          url.searchParams.get("q") === "moment"
            ? [
                {
                  lessonId: "lesson-1",
                  title: "Beam Design Fundamentals",
                  subjectCode: "BM",
                  blockId: "block-1",
                  excerpt: String.raw`Moment distribution in a beam. \(M_u = \phi M_n\).`,
                },
              ]
            : [];
      } else if (pathname.endsWith("/document")) {
        body = {
          title: "Beam Design Fundamentals",
          blocks: [
            ...Array.from({ length: 30 }, (_, index) => ({
              id: `intro-${index}`,
              type: "paragraph",
              text: "This introductory passage appears before the matching section and explains the lesson background in detail.",
            })),
            {
              id: "block-1",
              type: "paragraph",
              text: String.raw`Moment distribution in a beam is used to find support moments. The factored moment is \(M_u = \phi M_n\).`,
            },
          ],
        };
      }

      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(body),
      });
    });

    const overviewLoaded = page.waitForResponse((response) =>
      new URL(response.url()).pathname ===
      "/learning/programs/program-1/overview",
    );
    await page.goto("/modules");
    await overviewLoaded;
    await page.waitForLoadState("networkidle");
    const search = page.getByRole("searchbox", {
      name: "Search Topics, lessons, and content",
    });
    await search.fill("Structural Mechanics");
    await page.getByRole("button", { name: "Search", exact: true }).click();
    const topicResult = page.getByRole("button", {
      name: "Topic result: STR, Structural Mechanics",
    });
    await expect(topicResult).toBeVisible();
    await topicResult.click();
    await page.waitForURL("**/modules/*");

    await search.fill("Truss Design");
    const suggestions = page.getByRole("region", {
      name: "Search suggestions",
    });
    await expect(
      suggestions.getByRole("button", {
        name: "Lesson result: TR, Truss Design Fundamentals",
      }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Search", exact: true }).click();
    const lessonResult = page.getByRole("button", {
      name: "Lesson result: TR, Truss Design Fundamentals",
    });
    await expect(lessonResult).toBeVisible();
    await lessonResult.click();
    await page.waitForURL("**/modules/topic-structures/topic-trusses/*");
    await expect(
      page.getByRole("heading", { name: "Truss Design Fundamentals" }),
    ).toBeVisible();

    await search.fill("moment");
    await expect(search).toHaveValue("moment");
    const contentSuggestion = page
      .getByRole("region", { name: "Search suggestions" })
      .getByRole("button", {
        name: "Content result: BM, Beam Design Fundamentals",
      });
    await expect(contentSuggestion).toBeVisible();
    await expect(contentSuggestion.locator(".katex")).toBeVisible();
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await expect(search).toHaveValue("moment");
    await expect(page.getByRole("button", { name: "Clear", exact: true })).toBeVisible();
    await expect(page.getByText("Search results for “moment”")).toBeVisible();
    const contentResult = page.getByRole("button", {
      name: "Content result: BM, Beam Design Fundamentals",
    });
    await expect(contentResult).toBeVisible();
    await contentResult.click();
    await page.waitForURL("**/modules/topic-structures/topic-beams/lesson-1?**");
    await expect(
      page.getByRole("heading", { name: "Beam Design Fundamentals" }),
    ).toBeVisible();
    const matchedBlock = page.getByRole("region", { name: "Embedded lesson document" })
      .locator('[data-block-id="block-1"]');
    await expect(matchedBlock.locator("mark")).toHaveText("Moment");
    await expect(matchedBlock).toBeInViewport();
    await expect
      .poll(() => page.evaluate(() => window.scrollY))
      .toBeGreaterThan(0);
    await expect(
      page.getByRole("link", { name: "Go to flashcards" }),
    ).toHaveAttribute(
      "href",
      "/flash-cards?lessonId=lesson-1&programId=program-1",
    );
    await expect(page.getByRole("searchbox")).toHaveCount(1);
    await page.getByRole("link", { name: "Go to questions" }).click();
    await expect(page).toHaveURL(/\/practice\?lessonId=lesson-1$/);
    await expect(
      page.getByRole("status").filter({ hasText: "Questions filtered for" }),
    ).toContainText("Beam Design Fundamentals");
    await expect(
      page.getByRole("spinbutton", { name: "Custom question count for Beam Design Fundamentals" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Generate Random Practice (1)" })).toBeEnabled();
    await expect(page.getByText("Beam question")).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: "Truss Design Fundamentals" }),
    ).toHaveCount(0);

    await page.goto("/flash-cards");
    await expect(page.locator(".flip-front-body h3")).toBeVisible();
    const readDeckOrder = async (
      cardCount = overview.flashcards.length,
    ) => {
      const order: string[] = [];
      for (let index = 0; index < cardCount; index += 1) {
        order.push(
          (await page.locator(".flip-front-body h3").innerText()).trim(),
        );
        if (index < cardCount - 1) {
          await page.getByRole("button", { name: "Next card" }).click();
        }
      }
      return order;
    };
    const sourceOrder = overview.flashcards.map((card) => card.front);
    const firstOrder = await readDeckOrder();
    expect([...firstOrder].sort()).toEqual([...sourceOrder].sort());
    expect(firstOrder).not.toEqual(sourceOrder);
    const overviewReloaded = page.waitForResponse((response) =>
      new URL(response.url()).pathname ===
      "/learning/programs/program-1/overview",
    );
    await page.reload();
    await overviewReloaded;
    await page.waitForLoadState("networkidle");
    await expect(page.locator(".flip-front-body h3")).toBeVisible();
    const secondOrder = await readDeckOrder();
    expect([...secondOrder].sort()).toEqual([...sourceOrder].sort());
    expect(secondOrder).not.toEqual(sourceOrder);
    // Reading the deck leaves the last card visible. Wrap back to the first.
    await page.getByRole("button", { name: "Next card" }).click();

    const filterButton = page.getByRole("button", {
      name: "Filter flash cards",
    });
    await filterButton.click();
    const filterDialog = page.getByRole("dialog", {
      name: "Flashcard filters",
    });
    await expect(filterDialog).toBeVisible();
    await expect(filterDialog).toHaveAttribute("aria-modal", "true");
    const reviewStatusGroup = filterDialog.getByRole("radiogroup", {
      name: "Review status",
    });
    await expect(
      reviewStatusGroup.getByRole("radio", { name: "All flashcards" }),
    ).toBeChecked();
    const topicsGroup = filterDialog.getByRole("group", { name: "Topics" });
    await expect(
      topicsGroup.getByRole("checkbox", { name: /Beam Analysis/ }),
    ).toHaveCount(0);
    await expect(
      topicsGroup.getByRole("checkbox", {
        name: /Select all in STR · Structural Mechanics/,
      }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(filterDialog).not.toBeVisible();
    await expect(filterButton).toBeFocused();

    await filterButton.click();
    const activeTopics = filterDialog.getByRole("group", { name: "Topics" });
    const structuralSelectAll = activeTopics.getByRole("checkbox", {
      name: /Select all in STR · Structural Mechanics/,
    });
    const structuralTopic = activeTopics.getByRole("button", {
      name: /Open subtopics of STR · Structural Mechanics/,
    });
    const subtopicDialog = page.getByRole("dialog", {
      name: "Subtopics of STR · Structural Mechanics",
    });
    await structuralTopic.click();
    await expect(subtopicDialog).toBeVisible();
    await expect(
      page.getByText(
        new RegExp(`Card 1 \\/ ${overview.flashcards.length}`),
      ),
    ).toBeVisible();
    await subtopicDialog.getByRole("button", { name: "Back" }).click();
    await expect(structuralSelectAll).not.toBeChecked();

    await structuralSelectAll.check();
    await expect(structuralSelectAll).toBeChecked();
    await structuralTopic.click();
    await expect(subtopicDialog).toBeVisible();
    const beamTopic = subtopicDialog.getByRole("checkbox", {
      name: /Beam Analysis/,
    });
    await expect(beamTopic).toBeVisible();
    await beamTopic.check();
    await expect(beamTopic).toBeChecked();
    await beamTopic.uncheck();
    await subtopicDialog.getByRole("button", { name: "Back" }).click();
    await expect(structuralSelectAll).toBeChecked();
    await structuralSelectAll.uncheck();
    await structuralTopic.click();
    await beamTopic.check();
    await subtopicDialog
      .getByLabel(/Number of flashcards to show from BM/)
      .fill("1");
    await subtopicDialog.getByRole("button", { name: "Back" }).click();
    await activeTopics
      .getByRole("checkbox", { name: /Other Topic/ })
      .check();
    await activeTopics
      .getByLabel(/Number of flashcards to show from OTH/)
      .fill("1");
    await filterDialog.getByRole("button", { name: "Close" }).click();
    await expect(page.getByText(/Card 1 \/ 2/)).toBeVisible();

    await filterButton.click();
    await filterDialog
      .getByRole("radiogroup", { name: "Review status" })
      .getByRole("radio", { name: "Again" })
      .click();
    await expect(page.getByText(/Card 1 \/ 1/)).toBeVisible();
    await expect(page.locator(".flip-front-body h3")).toHaveText("Beam card one");

    await filterButton.click();
    await filterDialog
      .getByRole("radiogroup", { name: "Review status" })
      .getByRole("radio", { name: "Not reviewed" })
      .click();
    await expect(page.getByText(/Card 1 \/ 1/)).toBeVisible();
    await expect(page.locator(".flip-front-body h3")).toHaveText("Beam card two");

    await page.goto("/flash-cards?lessonId=lesson-1&programId=program-1");
    await expect(
      page.getByRole("status").filter({
        hasText: "Flashcards filtered for Beam Design Fundamentals.",
      }),
    ).toBeVisible();
    await expect(page.getByText(/Card 1 \/ 2/)).toBeVisible();
    const lessonDeckOrder = await readDeckOrder(2);
    expect([...lessonDeckOrder].sort()).toEqual(
      ["Beam card one", "Beam card two"].sort(),
    );
  });

  test("admin must preview imported lesson JSON before publishing", async ({
    page,
  }) => {
    let importRequests = 0;
    let previewRequests = 0;
    await page.route("https://example.test/**", (route) =>
      route.fulfill({
        status: 200,
        contentType: "image/png",
        body: Buffer.from("mock image"),
      }),
    );
    await page.route("http://localhost:4000/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      if (pathname === "/auth/me") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            id: "import-admin",
            email: "import-admin@lisensyado.ph",
            fullName: "Import Admin",
            nickname: null,
            role: "admin",
          }),
        });
        return;
      }
      if (pathname === "/auth/portal-access") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            capabilities: ["content.manage"],
            staffRoles: [],
          }),
        });
        return;
      }
      if (pathname === "/admin/staff-roles/capabilities") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([
            {
              key: "content.manage",
              name: "Manage lesson content",
              description: "Manage lesson content.",
              group: "Programs and content",
              href: "/admin/content",
              navigationLabel: "Review Materials",
            },
          ]),
        });
        return;
      }
      if (pathname === "/programs") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([
            { id: "program-1", code: "CE", name: "Civil Engineering" },
          ]),
        });
        return;
      }
      if (pathname === "/content/programs/program-1/authoring") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            subjects: [
              { id: "subject-1", code: "MSTE", name: "Mathematics" },
            ],
            lessons: [
              {
                id: "lesson-1",
                subjectId: "subject-1",
                subjectCode: "MSTE",
                title: "Beam Basics",
                summary: "",
                bodyMarkdown: "",
                isFreePreview: false,
                sortOrder: 0,
                documentObjectKey: null,
              },
            ],
            questions: [],
            flashcards: [],
          }),
        });
        return;
      }
      if (
        pathname ===
          "/content/lessons/lesson-1/embedded-document/preview" &&
        route.request().method() === "POST"
      ) {
        previewRequests += 1;
        const { document } = route.request().postDataJSON() as {
          document: Record<string, unknown>;
        };
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            document,
            warnings: [],
            questionCount: 0,
            flashcardCount: 0,
          }),
        });
        return;
      }
      if (
        pathname === "/content/lessons/lesson-1/embedded-document" &&
        route.request().method() === "POST"
      ) {
        importRequests += 1;
        await route.fulfill({
          status: 201,
          contentType: "application/json",
          body: JSON.stringify({
            objectKey: "lesson-documents/lesson-1/test.json",
            warnings: [],
            questionCount: 0,
            flashcardCount: 0,
          }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([]),
      });
    });

    await page.goto("/instructor");
    await expect(page).toHaveURL(/\/admin\/content$/);
    await page.getByRole("button", { name: /MSTE Mathematics/ }).click();
    const json = JSON.stringify({
      title: "Beam Basics",
      blocks: [
        { type: "heading", level: 2, text: "Introduction" },
        { type: "paragraph", text: "The moment is \\(M_u = 120\\text{ kN-m}\\)." },
        { type: "math", latex: "M_n = C\\left(d - \\frac{a}{2}\\right)", display: true },
        {
          type: "image",
          url: "https://example.test/beam-section.png",
          alt: "Beam cross-section",
          caption: "Figure 1 — Beam cross-section",
        },
      ],
    });
    await page
      .getByRole("textbox", { name: "Embedded lesson JSON" })
      .fill(json);

    const publishButton = page.getByRole("button", { name: "Publish JSON" });
    await expect(publishButton).toBeDisabled();
    await page.getByRole("button", { name: "Preview JSON" }).click();
    await expect(publishButton).toBeEnabled();
    await publishButton.click();
    await expect(page.getByRole("status")).toContainText(
      "Embedded lesson document imported",
    );
    expect(importRequests).toBe(1);
    expect(previewRequests).toBe(1);
  });

  test("admin creates root and nested topics from topic navigation", async ({
    page,
  }) => {
    const subjects: Array<{
      id: string;
      parentId: string | null;
      code: string;
      name: string;
      description: string;
      sortOrder: number;
    }> = [
      {
        id: "subject-1",
        parentId: null,
        code: "MSTE",
        name: "Mathematics",
        description: "Core mathematics topics.",
        sortOrder: 0,
      },
    ];
    const subjectRequests: Record<string, unknown>[] = [];
    const updateRequests: Record<string, unknown>[] = [];
    let deleteRequest = false;

    await page.route("http://localhost:4000/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      let data: unknown = [];
      let status = 200;
      if (pathname === "/auth/me") {
        data = {
          id: "topic-admin",
          email: "topic-admin@lisensyado.ph",
          fullName: "Topic Admin",
          role: "admin",
        };
      } else if (pathname === "/auth/portal-access") {
        data = {
          capabilities: ["courses.manage_topics", "content.manage"],
          staffRoles: [],
        };
      } else if (pathname === "/admin/staff-roles/capabilities") {
        data = [
          {
            key: "courses.manage_topics",
            name: "Manage Topics",
            description: "Manage Topics.",
            group: "Programs and content",
            href: "/admin/content",
            navigationLabel: "Review Materials",
          },
          {
            key: "content.manage",
            name: "Manage content",
            description: "Manage lesson content.",
            group: "Programs and content",
            href: "/admin/content",
            navigationLabel: "Review Materials",
          },
        ];
      } else if (pathname === "/programs") {
        data = [{ id: "program-1", code: "CE", name: "Civil Engineering" }];
      } else if (pathname === "/content/programs/program-1/authoring") {
        data = {
          subjects,
          lessons: [],
          questions: [],
          flashcards: [],
        };
      } else if (
        pathname === "/programs/program-1/subjects" &&
        route.request().method() === "POST"
      ) {
        const subjectRequest = route.request().postDataJSON() as {
          code: string;
          name: string;
          description: string;
          parentId?: string | null;
        };
        subjectRequests.push(subjectRequest);
        const subject = {
          id: `subject-${subjects.length + 1}`,
          code: subjectRequest.code,
          name: subjectRequest.name,
          description: subjectRequest.description,
          sortOrder: subjects.length,
          parentId: subjectRequest.parentId ?? null,
        };
        subjects.push(subject);
        data = subject;
        status = 201;
      } else if (
        pathname.startsWith("/programs/program-1/subjects/") &&
        route.request().method() === "PATCH"
      ) {
        const subjectId = pathname.split("/").at(-1);
        const update = route.request().postDataJSON() as {
          code: string;
          name: string;
          description: string;
        };
        updateRequests.push(update);
        const subject = subjects.find((item) => item.id === subjectId);
        if (subject) {
          Object.assign(subject, update);
          data = subject;
        } else {
          status = 404;
        }
      } else if (
        pathname === "/admin/programs/program-1/subjects/subject-2" &&
        route.request().method() === "DELETE"
      ) {
        deleteRequest = true;
        const index = subjects.findIndex(
          (subject) => subject.id === "subject-2",
        );
        if (index >= 0) subjects.splice(index, 1);
        status = 204;
      }

      await route.fulfill({
        status,
        contentType: "application/json",
        body: status === 204 ? "" : JSON.stringify(data),
      });
    });

    await page.goto("/admin/content");
    const programsRegion = page.getByRole("region", { name: "Programs" });
    await programsRegion
      .getByRole("button", { name: /CE Civil Engineering/ })
      .click();
    const topics = programsRegion;
    await expect(topics).toContainText("Mathematics");
    await expect(
      topics.getByRole("button", { name: "Add new card" }),
    ).toBeVisible();
    await topics.getByRole("button", { name: "Edit topic MSTE" }).click();
    const editRootDialog = page.getByRole("dialog", { name: "Edit Topic" });
    await expect(editRootDialog.getByLabel("Subject code")).toHaveValue("MSTE");
    await editRootDialog.getByLabel("Subject code").fill("MSTE2");
    await editRootDialog
      .getByLabel("Topic title")
      .fill("Mathematics and Surveying");
    await editRootDialog
      .getByLabel("Description")
      .fill("Updated core mathematics and surveying topics.");
    await editRootDialog.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Topic updated.", { exact: true })).toBeVisible();
    await expect(topics).toContainText("Mathematics and Surveying");
    expect(updateRequests[0]).toEqual({
      code: "MSTE2",
      name: "Mathematics and Surveying",
      description: "Updated core mathematics and surveying topics.",
    });

    await topics.getByRole("button", { name: /Mathematics/ }).click();
    await expect(
      topics.getByRole("button", { name: "Edit topic MSTE2" }),
    ).toHaveCount(0);
    await expect(
      topics.getByRole("button", { name: "Delete topic MSTE2" }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("dialog", { name: "What would you like to create?" }),
    ).toHaveCount(0);
    await expect(
      topics.getByRole("button", { name: "Add new card" }),
    ).toBeVisible();
    await topics.getByRole("button", { name: "Add new card" }).click();
    const createPrompt = page.getByRole("dialog", {
      name: "What would you like to create?",
    });
    await expect(createPrompt).toContainText("Selected Topic: MSTE2");
    await createPrompt.getByRole("button", { name: "Create a lesson" }).click();
    const lessonDialog = page.getByRole("dialog", {
      name: "Create a lesson",
    });
    await expect(lessonDialog).toBeVisible();
    await lessonDialog.getByRole("button", { name: "Cancel" }).click();

    await topics.getByRole("button", { name: "Add new card" }).click();
    await page
      .getByRole("dialog", { name: "What would you like to create?" })
      .getByRole("button", { name: "Create a topic" })
      .click();

    const dialog = page.getByRole("dialog", { name: "Add Topic" });
    await dialog.getByLabel("Subject code").fill("SEC2");
    await dialog.getByLabel("Topic title").fill("Advanced Structures");
    await dialog
      .getByLabel("Description")
      .fill("Advanced structural engineering topics.");
    await dialog.getByRole("button", { name: "Create topic" }).click();

    await expect(page.getByRole("status")).toContainText("Topic added.");
    await expect(topics).toContainText("Advanced Structures");
    expect(subjectRequests[0]).toMatchObject({
      code: "SEC2",
      name: "Advanced Structures",
      description: "Advanced structural engineering topics.",
      parentId: "subject-1",
    });
    await expect(
      topics.getByRole("button", { name: "Add new card" }),
    ).toBeVisible();

    await topics.getByRole("button", { name: "All Topics" }).click();
    await topics.getByRole("button", { name: /Mathematics and Surveying/ }).click();
    const addCard = topics.getByRole("button", { name: "Add new card" });
    expect(
      await addCard.evaluate(
        (element: HTMLElement) =>
          element.parentElement?.lastElementChild === element,
      ),
    ).toBe(true);
    await topics.getByRole("button", { name: "Edit topic SEC2" }).click();
    const editChildDialog = page.getByRole("dialog", { name: "Edit Topic" });
    await editChildDialog.getByLabel("Subject code").fill("SEC3");
    await editChildDialog
      .getByLabel("Topic title")
      .fill("Advanced Structural Design");
    await editChildDialog
      .getByLabel("Description")
      .fill("Updated child Topic details.");
    await editChildDialog
      .getByRole("button", { name: "Save changes" })
      .click();
    await expect(topics).toContainText("Advanced Structural Design");
    expect(updateRequests[1]).toEqual({
      code: "SEC3",
      name: "Advanced Structural Design",
      description: "Updated child Topic details.",
    });

    await topics.getByRole("button", { name: "Delete topic SEC3" }).click();
    const deleteDialog = page.getByRole("dialog", { name: "Delete SEC3?" });
    await deleteDialog.getByRole("button", { name: "Delete topic" }).click();
    await expect(page.getByRole("status")).toContainText("Topic deleted.");
    await expect(topics).not.toContainText("Advanced Structures");
    expect(deleteRequest).toBe(true);

    await topics.getByRole("button", { name: "All Topics" }).click();
    await expect(
      topics.getByRole("button", { name: "Add new card" }),
    ).toBeVisible();
    await topics.getByRole("button", { name: "Add new card" }).click();
    await page
      .getByRole("dialog", { name: "What would you like to create?" })
      .getByRole("button", { name: "Create a root Topic" })
      .click();
    const rootDialog = page.getByRole("dialog", { name: "Add Topic" });
    await rootDialog.getByLabel("Subject code").fill("CE-CORE");
    await rootDialog.getByLabel("Topic title").fill("Core Engineering");
    await rootDialog
      .getByLabel("Description")
      .fill("Root-level engineering topics.");
    await rootDialog.getByRole("button", { name: "Create topic" }).click();
    await expect(page.getByRole("status")).toContainText("Topic added.");
    expect(subjectRequests[1]).toMatchObject({
      code: "CE-CORE",
      name: "Core Engineering",
    });
    expect(subjectRequests[1]).not.toHaveProperty("parentId");
  });

  test("admin reorders root and child Topics with drag and drop", async ({
    page,
  }) => {
    const subjects = [
      {
        id: "topic-mste",
        parentId: null,
        code: "MSTE",
        name: "Mathematics",
        description: "Mathematics topics.",
        sortOrder: 0,
      },
      {
        id: "topic-hge",
        parentId: null,
        code: "HGE",
        name: "Hydraulics",
        description: "Hydraulics topics.",
        sortOrder: 1,
      },
      {
        id: "topic-hydro",
        parentId: "topic-hge",
        code: "HYDRO",
        name: "Hydrology",
        description: "Hydrology topics.",
        sortOrder: 2,
      },
      {
        id: "topic-pipes",
        parentId: "topic-hge",
        code: "PIPES",
        name: "Pipe Flow",
        description: "Pipe-flow topics.",
        sortOrder: 3,
      },
    ];
    const reorderRequests: Array<{
      parentId: string | null;
      subjectIds: string[];
    }> = [];

    await page.route("http://localhost:4000/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      const request = route.request();
      if (
        pathname === "/programs/program-1/subjects/order" &&
        request.method() === "PATCH"
      ) {
        const reorder = request.postDataJSON() as {
          parentId: string | null;
          subjectIds: string[];
        };
        reorderRequests.push(reorder);
        reorder.subjectIds.forEach((subjectId, sortOrder) => {
          const subject = subjects.find((item) => item.id === subjectId);
          if (subject) subject.sortOrder = sortOrder;
        });
        await route.fulfill({ status: 204 });
        return;
      }

      const data =
        pathname === "/auth/me"
          ? {
              id: "topic-admin",
              email: "topic-admin@lisensyado.ph",
              fullName: "Topic Admin",
              role: "admin",
            }
          : pathname === "/auth/portal-access"
            ? {
                capabilities: ["courses.manage_topics", "content.manage"],
                staffRoles: [],
              }
            : pathname === "/admin/staff-roles/capabilities"
              ? [
                  {
                    key: "courses.manage_topics",
                    name: "Manage Topics",
                    description: "Manage Topic hierarchy.",
                    group: "Programs and content",
                    href: "/admin/content",
                    navigationLabel: "Review Materials",
                  },
                  {
                    key: "content.manage",
                    name: "Manage content",
                    description: "Manage lesson content.",
                    group: "Programs and content",
                    href: "/admin/content",
                    navigationLabel: "Review Materials",
                  },
                ]
              : pathname === "/programs"
                ? [
                    {
                      id: "program-1",
                      code: "CE",
                      name: "Civil Engineering",
                      description: "CE review.",
                      subjects: [],
                    },
                  ]
                : pathname === "/content/programs/program-1/authoring"
                  ? {
                      subjects: [...subjects].sort(
                        (left, right) => left.sortOrder - right.sortOrder,
                      ),
                      lessons: [],
                      questions: [],
                      flashcards: [],
                    }
                  : [];
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    });

    const dragTopic = async (sourceName: string, targetName: string) => {
      const source = page.getByRole("button", {
        name: `Drag ${sourceName} topic`,
      });
      const target = page
        .getByRole("button", { name: new RegExp(targetName) })
        .locator("xpath=..");
      const sourceHandle = await source.elementHandle();
      const targetCard = await target.elementHandle();
      if (!sourceHandle || !targetCard) {
        throw new Error("Topic cards must be available for drag reordering.");
      }
      await page.evaluate(
        ({ source, target }) => {
          const dataTransfer = new DataTransfer();
          source.dispatchEvent(
            new DragEvent("dragstart", { bubbles: true, dataTransfer }),
          );
          target.dispatchEvent(
            new DragEvent("dragover", {
              bubbles: true,
              cancelable: true,
              clientY: 0,
              dataTransfer,
            }),
          );
          target.dispatchEvent(
            new DragEvent("drop", {
              bubbles: true,
              cancelable: true,
              clientY: 0,
              dataTransfer,
            }),
          );
          source.dispatchEvent(
            new DragEvent("dragend", { bubbles: true, dataTransfer }),
          );
        },
        { source: sourceHandle, target: targetCard },
      );
    };

    await page.goto("/admin/content");
    const topics = page.getByRole("region", { name: "Programs" });
    await topics
      .getByRole("button", { name: /CE Civil Engineering/ })
      .click();
    await dragTopic("Hydraulics", "MSTE Mathematics");
    await expect
      .poll(() => reorderRequests.length)
      .toBe(1);
    expect(reorderRequests[0]).toEqual({
      parentId: null,
      subjectIds: ["topic-hge", "topic-mste"],
    });

    await topics.getByRole("button", { name: /HGE Hydraulics/ }).click();
    await dragTopic("Pipe Flow", "HYDRO Hydrology");
    await expect
      .poll(() => reorderRequests.length)
      .toBe(2);
    expect(reorderRequests[1]).toEqual({
      parentId: "topic-hge",
      subjectIds: ["topic-pipes", "topic-hydro"],
    });
  });

  test("lesson reader navigates topics and suggests text annotations", async ({
    page,
  }) => {
    type AnnotationRequest = {
      kind: "highlight" | "marker" | "bookmark" | "markdown-note";
      blockId?: string;
      startOffset?: number;
      endOffset?: number;
      selectedText?: string;
      markdown?: string;
      color?: string;
    };
    const annotationRequests: AnnotationRequest[] = [];
    const annotations: Array<{
      id: string;
      lessonId: string;
      kind: AnnotationRequest["kind"];
      blockId: string | null;
      startOffset: number | null;
      endOffset: number | null;
      selectedText: string | null;
      markdown: string | null;
      color: string | null;
      unavailable: boolean;
    }> = [];

    await page.route("http://localhost:4000/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      const method = route.request().method();
      let data: unknown = [];
      let status = 200;
      if (pathname === "/auth/me") {
        data = {
          id: "reader-test-user",
          email: "reader-test@lisensyado.ph",
          fullName: "Reader Test",
          role: "reviewee",
        };
      } else if (pathname === "/auth/portal-access") {
        data = { capabilities: [], staffRoles: [] };
      } else if (pathname === "/programs/registrations") {
        data = [
          {
            programId: "reader-test-program",
            code: "CE",
            name: "Civil Engineering",
          },
        ];
      } else if (
        pathname === "/learning/programs/reader-test-program/overview"
      ) {
        data = {
          topics: [
            {
              id: "topic-mste",
              parentId: null,
              code: "MSTE",
              name: "Mathematics",
              description: "Core mathematics topics.",
              sortOrder: 0,
              children: [
                {
                  id: "topic-str",
                  parentId: "topic-mste",
                  code: "STR",
                  name: "Structures",
                  description: "Structural engineering.",
                  sortOrder: 0,
                  children: [],
                },
              ],
            },
          ],
          lessons: [
            {
              id: "reader-test-lesson",
              subjectId: "topic-str",
              subjectCode: "STR",
              title: "Beam Basics",
              summary: "Review beam design.",
              bodyMarkdown: "Beam design lesson.",
              isFreePreview: true,
              locked: false,
              completed: false,
              materials: [],
            },
            {
              id: "reader-test-lesson-2",
              subjectId: "topic-str",
              subjectCode: "STR",
              title: "Shear Design",
              summary: "Review shear design.",
              bodyMarkdown: "Shear design lesson.",
              isFreePreview: true,
              locked: false,
              completed: false,
              materials: [],
            },
          ],
          practiceQuestions: [],
          flashcards: [],
        };
      } else if (
        pathname === "/learning/lessons/reader-test-lesson/document"
      ) {
        data = {
          title: "Beam Basics",
          blocks: [
            { id: "first-topic", type: "heading", level: 2, text: "First Topic" },
            {
              id: "first-paragraph",
              type: "paragraph",
              text: "First topic paragraph.",
            },
            {
              id: "inline-question-block",
              type: "question",
              itemKey: "inline-question",
            },
            {
              id: "inline-flashcard-block",
              type: "flashcard",
              itemKey: "inline-flashcard",
            },
            { id: "second-topic", type: "heading", level: 2, text: "Second Topic" },
            {
              id: "second-paragraph",
              type: "paragraph",
              text: "Second topic body.",
            },
          ],
        };
      } else if (
        pathname === "/learning/lessons/reader-test-lesson/inline-questions"
      ) {
        data = [
          {
            id: "inline-question-id",
            sourceItemId: "inline-question",
            prompt: "Who is me?",
            type: "mcq",
            choices: ["a. you", "b. me", "c. they", "d. vence"],
          },
        ];
      } else if (
        pathname === "/learning/lessons/reader-test-lesson/flashcards"
      ) {
        data = [
          {
            id: "inline-flashcard-id",
            sourceItemId: "inline-flashcard",
            subjectCode: "STR",
            front: "Hidden card front",
            back: "Hidden card back",
            isFreePreview: true,
            activated: false,
          },
        ];
      } else if (
        pathname === "/learning/lessons/reader-test-lesson-2/document"
      ) {
        data = {
          title: "Shear Design",
          blocks: [
            {
              id: "shear-content",
              type: "paragraph",
              text: "Shear design content.",
            },
          ],
        };
      } else if (
        pathname === "/learning/lessons/reader-test-lesson/annotations" &&
        method === "POST"
      ) {
        const request = route.request().postDataJSON() as AnnotationRequest;
        annotationRequests.push(request);
        const annotation = {
          ...request,
          id: `annotation-${annotations.length + 1}`,
          lessonId: "reader-test-lesson",
          blockId: request.blockId ?? null,
          startOffset: request.startOffset ?? null,
          endOffset: request.endOffset ?? null,
          selectedText: request.selectedText ?? null,
          markdown: request.markdown ?? null,
          color: request.color ?? null,
          unavailable: false,
        };
        annotations.push(annotation);
        data = annotation;
        status = 201;
      } else if (
        pathname === "/learning/lessons/reader-test-lesson/annotations"
      ) {
        data = annotations;
      }

      await route.fulfill({
        status,
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    });

    await page.setViewportSize({ width: 517, height: 900 });
    await page.goto("/modules");
    await page.getByRole("button", { name: /MSTE/ }).first().click();
    await page.getByRole("button", { name: /Structures/ }).click();
    await expect(
      page.getByRole("button", { name: /Beam Basics/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Shear Design/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Add new card" }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Delete", exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("region", { name: "Embedded lesson document" }),
    ).toHaveCount(0);

    await page.getByRole("button", { name: /Beam Basics/ }).click();
    const searchPanel = page.getByRole("region", {
      name: "Search Topics and Lessons",
    });
    const searchInput = searchPanel.getByRole("searchbox", {
      name: "Search Topics, lessons, and content",
    });
    const searchButton = searchPanel.getByRole("button", {
      name: "Search",
      exact: true,
    });
    await expect(searchInput).toBeVisible();
    await expect(searchButton).toBeVisible();
    await expect(
      page.getByRole("navigation", { name: "Topic breadcrumb" }),
    ).toBeVisible();
    const reader = page.getByRole("region", {
      name: "Embedded lesson document",
    });
    const viewportWidth = page.viewportSize()?.width ?? 0;
    const documentWidth = await page
      .locator("html")
      .evaluate((element) => element.scrollWidth);
    expect(documentWidth).toBeLessThanOrEqual(viewportWidth);
    await expect(reader).toContainText("First topic paragraph.");
    await expect(reader.getByText("Who is me?", { exact: true })).toHaveCount(0);
    await expect(reader.getByText("vence", { exact: true })).toHaveCount(0);
    await expect(
      reader.getByRole("button", { name: /Flashcard ·/ }),
    ).toHaveCount(0);
    await expect(
      reader.getByRole("region", { name: "Lesson flashcards activation" }),
    ).toContainText("0 of 1 active in your Flash Cards deck.");
    await page.getByRole("button", { name: "Back to Structures" }).click();
    await page.getByRole("button", { name: /Shear Design/ }).click();
    await expect(reader).toContainText("Shear design content.");
    await expect(reader).not.toContainText("First topic paragraph.");
    await page.getByRole("button", { name: "Back to Structures" }).click();
    await page.getByRole("button", { name: /Beam Basics/ }).click();
    await expect(reader).toContainText("First topic paragraph.");

    const contentsToggle = reader.locator("summary", {
      hasText: "Table of contents",
    }).first();
    await expect(contentsToggle).toBeVisible();
    await expect(
      reader.getByRole("navigation", {
        name: "Lesson table of contents",
      }),
    ).not.toBeVisible();
    await contentsToggle.click();
    const contents = reader.getByRole("navigation", {
      name: "Lesson table of contents",
    });
    await contents.getByRole("button", { name: "Second Topic" }).click();
    await expect(reader).toContainText("Second topic body.");
    await expect(reader).not.toContainText("First topic paragraph.");
    await contentsToggle.click();
    await contents.getByRole("button", { name: "All topics" }).click();

    const paragraph = reader.getByText("First topic paragraph.", {
      exact: true,
    });
    await paragraph.selectText();
    await paragraph.dispatchEvent("mouseup");
    const toolbar = reader.getByRole("toolbar", {
      name: "Text annotation suggestions",
    });
    await expect(toolbar.getByRole("button", { name: "Highlight" })).toBeVisible();
    await expect(toolbar.getByRole("button", { name: "Marker" })).toBeVisible();
    await expect(toolbar.getByRole("button", { name: "Note" })).toBeVisible();
    await expect(
      reader.locator("summary", { hasText: "Notes & marks" }).first(),
    ).toBeVisible();
    await expect(
      reader.getByRole("complementary", { name: "Notes and marks" }),
    ).not.toBeVisible();

    await toolbar.getByRole("button", { name: "Note" }).click();
    await expect(
      reader.getByRole("complementary", { name: "Notes and marks" }),
    ).toBeVisible();
    await reader.getByPlaceholder("Markdown note...").fill("Review this note.");
    await reader.getByRole("button", { name: "Add note" }).click();
    await expect(reader.getByText("Annotation saved.")).toBeVisible();
    expect(annotationRequests[0]).toMatchObject({
      kind: "markdown-note",
      blockId: "first-paragraph",
      startOffset: 0,
      endOffset: "First topic paragraph.".length,
      selectedText: "First topic paragraph.",
      markdown: "Review this note.",
    });

    await paragraph.selectText();
    await paragraph.dispatchEvent("mouseup");
    await reader
      .getByRole("toolbar", { name: "Text annotation suggestions" })
      .getByRole("button", { name: "Highlight" })
      .click();
    await expect(
      reader.locator('[data-block-id="first-paragraph"] mark'),
    ).toContainText("First topic paragraph.");
    expect(annotationRequests[1]).toMatchObject({
      kind: "highlight",
      blockId: "first-paragraph",
      startOffset: 0,
      endOffset: "First topic paragraph.".length,
      selectedText: "First topic paragraph.",
      color: "yellow",
    });
  });

  test("admin lesson preview can load subscription documents", async ({
    page,
  }) => {
    let authoringDocumentRequests = 0;
    let learningDocumentRequests = 0;
    let assetPreviewRequests = 0;
    const authoring = {
      subjects: [{ id: "subject-1", code: "CE", name: "Civil Engineering" }],
      lessons: [
        {
          id: "lesson-1",
          subjectId: "subject-1",
          subjectCode: "CE",
          title: "Concrete Design",
          summary: "Design a beam.",
          bodyMarkdown: "",
          isFreePreview: false,
          sortOrder: 0,
          materials: [],
        },
        {
          id: "lesson-2",
          subjectId: "subject-1",
          subjectCode: "CE",
          title: "Reinforced Concrete Design",
          summary: "Design a reinforced concrete member.",
          bodyMarkdown: "",
          isFreePreview: false,
          sortOrder: 1,
          materials: [],
        },
      ],
      questions: [],
      flashcards: [],
    };

    await page.route("http://localhost:4000/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      let data: unknown = [];
      if (pathname === "/auth/me") {
        data = {
          id: "content-admin",
          email: "content-admin@lisensyado.ph",
          fullName: "Content Admin",
          role: "admin",
        };
      } else if (pathname === "/auth/portal-access") {
        data = {
          capabilities: ["content.manage"],
          staffRoles: [],
        };
      } else if (pathname === "/admin/staff-roles/capabilities") {
        data = [
          {
            key: "content.manage",
            name: "Manage content",
            description: "Manage lesson content.",
            group: "Programs and content",
            href: "/admin/content",
            navigationLabel: "Review Materials",
          },
        ];
      } else if (pathname === "/programs") {
        data = [{ id: "program-1", code: "CE", name: "Civil Engineering" }];
      } else if (pathname === "/content/programs/program-1/authoring") {
        data = authoring;
      } else if (
        pathname === "/content/lessons/lesson-1/embedded-document" &&
        route.request().method() === "GET"
      ) {
        authoringDocumentRequests += 1;
        data = {
          title: "Concrete Design",
          blocks: [
            {
              id: "published-content",
              type: "paragraph",
              text: "Published embedded lesson content.",
            },
            {
              id: "published-image",
              type: "image",
              assetId: "asset-1",
              alt: "Preview image",
            },
          ],
        };
      } else if (
        pathname === "/content/lessons/lesson-1/assets/asset-1/preview"
      ) {
        assetPreviewRequests += 1;
        await route.fulfill({
          status: 200,
          contentType: "image/png",
          headers: {
            "access-control-allow-origin": "http://localhost:3000",
            "access-control-allow-credentials": "true",
          },
          body: Buffer.from(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZsAAAAASUVORK5CYII=",
            "base64",
          ),
        });
        return;
      } else if (pathname === "/learning/lessons/lesson-1/document") {
        learningDocumentRequests += 1;
        await route.fulfill({
          status: 403,
          contentType: "application/json",
          body: JSON.stringify({ message: "Active subscription required" }),
        });
        return;
      }

      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    });

    await page.goto("/admin/content");
    const topics = page.getByRole("region", { name: "Programs" });
    await topics
      .getByRole("button", { name: /CE Civil Engineering/ })
      .first()
      .click();
    await topics
      .getByRole("button", { name: /CE Civil Engineering/ })
      .last()
      .click();
    const lessonCards = topics.getByRole("button", { name: /SUBSCRIPTION/ });
    await expect(lessonCards).toHaveCount(2);
    await expect(lessonCards.nth(1)).toContainText("Reinforced Concrete Design");
    await expect(
      topics.getByRole("heading", { name: /Lessons in/ }),
    ).toHaveCount(0);
    await expect(
      topics.getByRole("button", { name: "Delete lesson", exact: true }),
    ).toHaveCount(0);
    const addCard = topics.getByRole("button", { name: "Add new card" });
    const [addCardBox, lessonCardBox] = await Promise.all([
      addCard.boundingBox(),
      lessonCards.first().boundingBox(),
    ]);
    if (!addCardBox || !lessonCardBox) {
      throw new Error("Expected Add new card and lesson card to be visible.");
    }
    expect(lessonCardBox.y).toBe(addCardBox.y);

    await lessonCards.first().click();
    const lessonAction = page.getByRole("dialog", { name: "Concrete Design" });

    await expect(
      lessonAction.getByRole("heading", {
        name: "Concrete Design",
        exact: true,
      }),
    ).toBeVisible();
    await lessonAction.getByRole("button", { name: "View preview" }).click();
    const preview = page.getByRole("dialog", { name: "Concrete Design" });
    await expect(
      preview.getByText("Published embedded lesson content."),
    ).toBeVisible();
    const image = preview.getByRole("img", { name: "Preview image" });
    await image.scrollIntoViewIfNeeded();
    await expect(image).toBeVisible();
    await expect(image).toHaveAttribute(
      "src",
      /content\/lessons\/lesson-1\/assets\/asset-1\/preview/,
    );
    await expect(image).toHaveJSProperty("naturalWidth", 1);
    await expect.poll(() => assetPreviewRequests).toBeGreaterThan(0);
    expect(authoringDocumentRequests).toBeGreaterThan(0);
    expect(learningDocumentRequests).toBe(0);
  });

  test("admin navigation adapts to mobile and desktop layouts", async ({
    page,
  }) => {
    const instantNavigationErrors: string[] = [];
    const adminCapabilities = [
      {
        key: "content.view",
        name: "View review materials",
        description: "View content authoring data.",
        group: "Programs and content",
        href: "/admin/content",
        navigationLabel: "Review Materials",
      },
      {
        key: "leaderboards.view",
        name: "View leaderboard settings",
        description: "View leaderboard seasons and exam classifications.",
        group: "Leaderboards",
        href: "/admin/leaderboards",
        navigationLabel: "Leaderboards",
      },
      {
        key: "payments.view_proofs",
        name: "View Payment Proofs",
        description: "View submitted Payment Proofs.",
        group: "Payments and support",
        href: "/admin/payments",
        navigationLabel: "Payment Proofs",
      },
      {
        key: "support.view_threads",
        name: "View Support Chats",
        description: "View Reviewee Support Chat threads.",
        group: "Payments and support",
        href: "/admin/messages",
        navigationLabel: "Messages",
      },
    ];
    page.on("console", (message) => {
      if (
        message.type() === "error" &&
        message.text().includes("Could not validate that a segment")
      ) {
        instantNavigationErrors.push(message.text());
      }
    });

    await page.route("http://localhost:4000/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      const data =
        pathname === "/auth/me"
          ? {
              id: "admin-navigation-user",
              email: "admin-navigation@lisensyado.ph",
              fullName: "Admin Navigation",
              nickname: null,
              role: "admin",
              targetExamDate: null,
              avatarUrl: null,
            }
          : pathname === "/auth/portal-access"
            ? {
                capabilities: adminCapabilities.map(({ key }) => key),
                staffRoles: [],
              }
            : pathname === "/admin/staff-roles/capabilities"
              ? adminCapabilities
              : [];
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    });

    await page.goto("/admin/payments");
    await expect(
      page.getByRole("heading", { name: "Payment Proof Queue" }),
    ).toBeVisible();

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/admin/messages");
    const mobileNav = page.getByRole("navigation", {
      name: "Admin mobile navigation",
    });
    await expect(mobileNav).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Payments", exact: true }),
    ).toBeVisible();
    await page.getByRole("link", { name: "Materials", exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/content$/);
    await expect(
      page.getByRole("heading", { name: "Review Materials" }),
    ).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(instantNavigationErrors).toEqual([]);
    await page.getByRole("button", { name: "More navigation options" }).click();
    const moreMenu = page.getByRole("group", {
      name: "More admin functions",
    });
    await expect(
      moreMenu.getByRole("link", { name: "Leaderboards" }),
    ).toBeVisible();
    await expect(
      moreMenu.getByRole("button", { name: "Sign out" }),
    ).toBeVisible();
    await moreMenu.getByRole("link", { name: "Leaderboards" }).click();
    await expect(page).toHaveURL(/\/admin\/leaderboards$/);
    await expect(moreMenu).toBeHidden();

    await page.setViewportSize({ width: 1280, height: 800 });
    const sidebar = page.getByRole("complementary");
    await expect(mobileNav).toBeHidden();
    await expectCompactCenteredSidebar(page);

    await page.locator("main").evaluate((main) => {
      main.style.minHeight = "1600px";
    });
    await page.evaluate(() => window.scrollTo(0, 400));
    await expect
      .poll(async () => {
        const box = await sidebar.boundingBox();
        const size = page.viewportSize();
        return box && size
          ? Math.abs(box.y + box.height / 2 - size.height / 2)
          : Number.POSITIVE_INFINITY;
      })
      .toBeLessThan(24);

    const expandButton = page.getByRole("button", { name: "Expand sidebar" });
    await expandButton.click();
    await expect(
      page.getByRole("link", { name: "Payment Proofs" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Collapse sidebar" }),
    ).toHaveAttribute("aria-expanded", "true");
  });

  test("admin creates a Program-scoped role from a compact dialog", async ({
    page,
  }) => {
    const programId = "d9428888-122b-4b13-9a9b-123456789abc";
    await page.route("http://localhost:4000/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      const data =
        pathname === "/auth/me"
          ? {
              id: "role-admin",
              email: "role-admin@lisensyado.ph",
              fullName: "Role Admin",
              nickname: null,
              role: "admin",
              targetExamDate: null,
              avatarUrl: null,
            }
          : pathname === "/auth/portal-access"
            ? { capabilities: [], staffRoles: [] }
            : pathname === "/admin/staff-roles/capabilities"
              ? [
                  {
                    key: "content.view",
                    name: "View review materials",
                    description: "View content authoring data.",
                    group: "Programs and content",
                    href: "/admin/content",
                    navigationLabel: "Review Materials",
                  },
                  {
                    key: "leaderboards.view",
                    name: "View leaderboard settings",
                    description: "View leaderboard settings.",
                    group: "Leaderboards",
                    href: "/admin/leaderboards",
                    navigationLabel: "Leaderboards",
                  },
                ]
              : pathname === "/programs"
              ? [
                  {
                    id: programId,
                    code: "CE",
                    name: "Civil Engineering",
                    description: "Civil Engineering review.",
                    subjects: [],
                  },
                ]
              : [];
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    });

    await page.goto("/admin/roles");
    await page.getByRole("button", { name: "Create Staff Role" }).click();

    const dialog = page.getByRole("dialog", { name: "Create Staff Role" });
    await expect(dialog.getByLabel("Role name")).toBeVisible();
    await expect(
      dialog.getByRole("heading", { name: "Capabilities" }),
    ).toHaveCount(0);
    await dialog.getByLabel("Role name").fill("Program Reviewer");
    await dialog.getByRole("radio", { name: "Choose Programs" }).check();

    const createButton = dialog.getByRole("button", {
      name: "Create draft role",
    });
    await expect(createButton).toBeDisabled();
    await dialog.getByRole("checkbox", { name: /Civil Engineering/ }).check();
    await expect(createButton).toBeEnabled();
  });

  test("a Staff Role portal only presents its selected Programs", async ({
    page,
  }) => {
    const roleId = "9f2d13d8-1729-4c39-9a9b-0b2f3ee22d6a";
    const programId = "d9428888-122b-4b13-9a9b-123456789abc";
    await page.route("http://localhost:4000/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      const data =
        pathname === "/auth/me"
          ? {
              id: "instructor-user",
              email: "instructor@lisensyado.ph",
              fullName: "Program Instructor",
              nickname: null,
              role: "reviewee",
              targetExamDate: null,
              avatarUrl: null,
            }
          : pathname === "/auth/portal-access"
            ? {
                capabilities: ["content.view", "content.manage"],
                staffRoles: [
                  {
                    id: roleId,
                    name: "Instructor",
                    programScope: "selected",
                    programIds: [programId],
                    capabilities: ["content.view"],
                    navigationOrder: ["/admin/content"],
                    navigation: [
                      {
                        href: "/admin/content",
                        label: "Review Materials",
                      },
                    ],
                  },
                ],
              }
            : pathname === "/admin/staff-roles/capabilities"
              ? [
                  {
                    key: "content.view",
                    name: "View review materials",
                    description: "View content authoring data.",
                    group: "Programs and content",
                    href: "/admin/content",
                    navigationLabel: "Review Materials",
                  },
                  {
                    key: "leaderboards.view",
                    name: "View leaderboard settings",
                    description: "View leaderboard settings.",
                    group: "Leaderboards",
                    href: "/admin/leaderboards",
                    navigationLabel: "Leaderboards",
                  },
                ]
              : pathname === "/programs"
              ? [
                  {
                    id: programId,
                    code: "CE",
                    name: "Civil Engineering",
                    description: "Civil Engineering review.",
                    subjects: [],
                  },
                  {
                    id: "4412eaf5-45d7-46c6-b2e6-f84f816bfdef",
                    code: "ME",
                    name: "Mechanical Engineering",
                    description: "Mechanical Engineering review.",
                    subjects: [],
                  },
                ]
              : pathname === `/content/programs/${programId}/authoring`
                ? {
                    subjects: [
                      {
                        id: "instructor-topic",
                        code: "MSTE",
                        name: "Mathematics",
                        parentId: null,
                      },
                    ],
                    lessons: [
                      {
                        id: "instructor-lesson",
                        subjectId: "instructor-topic",
                        subjectCode: "MSTE",
                        title: "Beam Basics",
                        summary: "",
                        bodyMarkdown: "",
                        isFreePreview: false,
                        sortOrder: 0,
                        documentObjectKey: null,
                      },
                    ],
                    questions: [],
                    flashcards: [],
                  }
                : [];
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    });

    await page.goto("/admin/content");
    const programs = page.getByRole("region", { name: "Programs" });
    await expect(
      programs.getByRole("button", { name: /Civil Engineering/ }),
    ).toBeVisible();
    await expect(
      programs.getByRole("button", { name: /Mechanical Engineering/ }),
    ).toHaveCount(0);
    await page.getByRole("button", { name: /MSTE Mathematics/ }).click();
    await expect(
      page.getByRole("heading", { name: /Embedded document for/ }),
    ).toHaveCount(0);
  });

  test("a User with a Staff Role opens its role-based overview", async ({
    page,
  }) => {
    const roleId = "9f2d13d8-1729-4c39-9a9b-0b2f3ee22d6a";
    await page.route("http://localhost:4000/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      const data =
        pathname === "/auth/me"
          ? {
              id: "staff-overview-user",
              email: "instructor@lisensyado.ph",
              fullName: "Program Instructor",
              nickname: null,
              role: "reviewee",
              targetExamDate: null,
              avatarUrl: null,
            }
          : pathname === "/auth/portal-access"
            ? {
                capabilities: ["content.manage"],
                staffRoles: [
                  {
                    id: roleId,
                    name: "Instructor",
                    programScope: "selected",
                    programIds: ["ce-program"],
                    capabilities: ["content.manage"],
                    navigationOrder: ["/admin/content"],
                    navigation: [
                      {
                        href: "/admin/content",
                        label: "Review Materials",
                      },
                    ],
                  },
                ],
              }
            : pathname === "/auth/login/requests"
              ? []
              : [];
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    });

    await page.goto("/");

    await expect(page).toHaveURL("/admin");
    await expect(
      page.getByRole("heading", { name: "Overview" }),
    ).toBeVisible();
    await expect(page.getByText("Instructor portal")).toBeVisible();
    await expect(
      page
        .getByRole("region", { name: "Instructor workspaces" })
        .getByRole("link", { name: /Review Materials/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /Kunti nalang/ }),
    ).toHaveCount(0);
  });

  test("admins import previewed JSON in the lesson editor", async ({
    page,
  }) => {
    const lesson = {
      id: "lesson-1",
      subjectId: "subject-1",
      subjectCode: "CE",
      title: "Concrete Design",
      summary: "Design a beam using \\(M_u\\).",
      bodyMarkdown: "Use \\[M_u = \\phi M_n\\] in the design check.",
      isFreePreview: false,
      estimatedMinutes: 35,
      sortOrder: 0,
      isPublished: false,
      materials: [] as unknown[],
    };
    const authoring = {
      subjects: [
        {
          id: "subject-1",
          parentId: null,
          code: "CE",
          name: "Civil Engineering",
          description: "Civil engineering topics.",
          sortOrder: 0,
        },
      ],
      lessons: [lesson],
      questions: [] as unknown[],
      flashcards: [] as unknown[],
    };
    let updateLessonRequest: Record<string, unknown> | null = null;
    let importedDocument: unknown = null;
    let draftVersion = 1;
    await page.route("http://localhost:4000/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      const method = route.request().method();
      let data: unknown = [];
      let status = 200;
      if (pathname === "/auth/me") {
        data = {
          id: "content-admin",
          email: "content-admin@lisensyado.ph",
          fullName: "Content Admin",
          nickname: null,
          role: "admin",
          targetExamDate: null,
          avatarUrl: null,
        };
      } else if (pathname === "/auth/portal-access") {
        data = {
          capabilities: ["courses.manage_topics", "content.manage"],
          staffRoles: [],
        };
      } else if (pathname === "/admin/staff-roles/capabilities") {
        data = [
          {
            key: "courses.manage_topics",
            name: "Manage Topics",
            description: "Manage Topics.",
            group: "Programs and content",
            href: "/admin/content",
            navigationLabel: "Review Materials",
          },
          {
            key: "content.manage",
            name: "Manage content",
            description: "Manage lesson content.",
            group: "Programs and content",
            href: "/admin/content",
            navigationLabel: "Review Materials",
          },
        ];
      } else if (pathname === "/programs") {
        data = [{ id: "program-1", code: "CE", name: "Civil Engineering" }];
      } else if (pathname === "/content/programs/program-1/authoring") {
        data = authoring;
      } else if (
        pathname === "/content/lessons/lesson-1/editor-lock" &&
        method === "DELETE"
      ) {
        status = 204;
      } else if (pathname === "/content/lessons/lesson-1/editor-lock") {
        data = { acquired: true, lockOwner: null, lockExpiresAt: null };
      } else if (
        pathname === "/content/lessons/lesson-1/draft" &&
        method === "PUT"
      ) {
        const input = route.request().postDataJSON() as {
          document: Record<string, unknown>;
        };
        importedDocument = input.document;
        draftVersion += 1;
        data = {
          lesson: authoring.lessons[0],
          document: input.document,
          version: draftVersion,
          updatedAt: "2026-01-01T00:00:00.000Z",
          lockAcquired: true,
          lockOwner: null,
          lockExpiresAt: null,
        };
      } else if (pathname === "/content/lessons/lesson-1/draft") {
        data = {
          lesson: authoring.lessons[0] ?? lesson,
          document:
            importedDocument && typeof importedDocument === "object"
              ? importedDocument
              : { title: lesson.title, blocks: [] },
          version: draftVersion,
          updatedAt: "2026-01-01T00:00:00.000Z",
          lockAcquired: true,
          lockOwner: null,
          lockExpiresAt: null,
        };
      } else if (
        pathname === "/content/lessons/lesson-1" &&
        method === "PATCH"
      ) {
        const update = route.request().postDataJSON() as Record<
          string,
          unknown
        >;
        updateLessonRequest = update;
        const authoringLesson = authoring.lessons.find(
          (item) => item.id === "lesson-1",
        );
        if (authoringLesson) Object.assign(authoringLesson, update);
        status = 204;
      } else if (
        pathname === "/content/lessons/lesson-1/embedded-document" &&
        method === "GET"
      ) {
        data =
          typeof importedDocument === "object" && importedDocument
            ? importedDocument
            : {
                title: "Concrete Design",
                blocks: [],
              };
      } else if (
        pathname ===
          "/content/lessons/lesson-1/embedded-document/preview" &&
        method === "POST"
      ) {
        const body = route.request().postDataJSON() as {
          document: Record<string, unknown>;
        };
        data = {
          document: body.document,
          warnings: [],
          questionCount: 1,
          flashcardCount: 1,
        };
      }
      await route.fulfill({
        status,
        contentType: "application/json",
        body: status === 204 ? "" : JSON.stringify(data),
      });
    });

    await page.goto("/admin/content/program-1/subject-1");
    await expect(
      page.getByRole("heading", { name: "Review Materials" }),
    ).toBeVisible();
    const programs = page.getByRole("region", { name: "Programs" });
    await expect(
      page.getByRole("heading", { name: /Embedded document for/ }),
    ).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Load saved JSON" })).toHaveCount(
      0,
    );
    await page
      .getByRole("button", { name: /Concrete Design/ })
      .first()
      .click();
    const initialActions = page.getByRole("dialog", {
      name: "Concrete Design",
    });
    await initialActions.getByRole("button", { name: "Edit content" }).click();
    await expect(page).toHaveURL(
      /\/admin\/content\/lessons\/lesson-1\/edit/,
    );
    await expect(
      page.getByRole("button", { name: "← Content" }),
    ).toHaveCount(0);
    await page.getByRole("button", { name: "Import JSON" }).click();
    await expect(page).toHaveURL(
      /\/admin\/content\/lessons\/lesson-1\/edit\/import\?programId=program-1/,
    );
    await expect(
      page.getByRole("heading", { name: "Import embedded JSON" }),
    ).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByText("Add a block", { exact: true })).toBeHidden();
    await page.getByRole("button", { name: "Load saved JSON" }).click();
    await expect(page.getByLabel("Embedded lesson JSON")).toHaveValue(
      /Concrete Design/,
    );

    const document = {
      title: "Concrete Design",
      blocks: [
        { id: "design-check", type: "heading", level: 2, text: "Design check" },
        {
          id: "design-rule",
          type: "paragraph",
          text: "A beam resists bending.",
        },
      ],
      questions: [
        {
          id: "concrete-moment-question",
          type: "mcq",
          prompt: "Which load causes bending?",
          choices: ["Transverse", "Axial"],
          answerKey: "Transverse",
          explanation: "A transverse load creates a bending moment.",
        },
      ],
      flashcards: [
        {
          id: "concrete-moment-card",
          front: "What does a bending moment represent?",
          back: "The rotational effect of a force about a point.",
        },
      ],
    };
    await page
      .getByLabel("Embedded lesson JSON")
      .fill(JSON.stringify(document));
    await page.getByRole("button", { name: "Preview JSON" }).click();
    const jsonPreview = page.getByRole("region", {
      name: "Imported JSON preview",
    });
    await expect(jsonPreview).toContainText("1 Question Bank/Practice question");
    await expect(jsonPreview).toContainText("1 Flash Card");
    await expect(
      jsonPreview.locator("iframe[title*='Staged HTML preview']"),
    ).toBeVisible();
    await page.getByRole("button", { name: "Import into draft" }).click();
    await expect(page).toHaveURL(
      /\/admin\/content\/lessons\/lesson-1\/edit\?programId=program-1/,
    );
    await page.goto("/admin/content/program-1/subject-1");
    await page
      .getByRole("button", { name: /Concrete Design/ })
      .first()
      .click();
    const actionPopup = page.getByRole("dialog", { name: "Concrete Design" });
    await expect(actionPopup).toBeVisible();
    await actionPopup.getByRole("button", { name: "View preview" }).click();
    const lessonPreview = page.getByRole("dialog", {
      name: "Concrete Design",
    });
    await expect(lessonPreview).toBeVisible();
    await expect(lessonPreview).toContainText("A beam resists bending.");
    await lessonPreview
      .getByRole("button", { name: "Close lesson preview" })
      .click();
    await page
      .getByRole("button", { name: /Concrete Design/ })
      .first()
      .click();
    await page
      .getByRole("dialog", { name: "Concrete Design" })
      .getByRole("button", { name: "Edit metadata" })
      .click();
    const editLessonDialog = page.getByRole("dialog", {
      name: "Edit a lesson",
    });
    await editLessonDialog
      .getByLabel("Lesson title")
      .fill("Concrete Design Revised");
    await editLessonDialog
      .getByLabel("Lesson summary")
      .fill("Updated beam design summary.");
    await editLessonDialog
      .getByLabel("Lesson content")
      .fill("Updated Markdown lesson content.");
    await editLessonDialog
      .getByRole("button", { name: "Save changes" })
      .click();
    await expect(page.getByText("Lesson updated.", { exact: true })).toBeVisible();
    await expect(programs).toContainText("Concrete Design Revised");
    expect(updateLessonRequest).toEqual({
      title: "Concrete Design Revised",
      summary: "Updated beam design summary.",
      bodyMarkdown: "Updated Markdown lesson content.",
      subjectId: "subject-1",
      estimatedMinutes: 35,
    });
    expect(importedDocument).toEqual(document);
  });

  test("leaderboards use the primary registered Program without a picker", async ({
    page,
  }) => {
    const leaderboardRequests: string[] = [];
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));

    await page.route("https://avatar.test/**", async (route) =>
      route.fulfill({
        status: 200,
        contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><circle cx=".5" cy=".5" r=".5"/></svg>',
      }),
    );
    await page.route("http://localhost:4000/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      let data: unknown = [];
      if (pathname === "/auth/me") {
        data = {
          id: "leaderboard-test-user",
          email: "leaderboard-test@lisensyado.ph",
          fullName: "Leaderboard Test",
          nickname: null,
          role: "reviewee",
          targetExamDate: "2027-04-20",
          avatarUrl: null,
        };
      } else if (pathname === "/auth/portal-access") {
        data = { capabilities: [], staffRoles: [] };
      } else if (pathname === "/programs/registrations") {
        data = [
          {
            programId: "primary-program",
            code: "CE",
            name: "Civil Engineering",
            registeredAt: "2026-12-10T00:00:00.000Z",
          },
          {
            programId: "secondary-program",
            code: "ME",
            name: "Mechanical Engineering",
            registeredAt: "2026-12-11T00:00:00.000Z",
          },
        ];
      } else if (pathname === "/learning/programs/primary-program/overview") {
        data = { lessons: [], practiceQuestions: [], flashcards: [] };
      } else if (
        pathname === "/progress/programs/primary-program/leaderboards/current"
      ) {
        leaderboardRequests.push(pathname);
        data = {
          programId: "primary-program",
          programCode: "CE",
          programName: "Civil Engineering",
          currentSeason: { boardExamDate: "2027-04-20" },
          xp: [
            {
              rank: 1,
              displayName: "Bhea",
              avatarUrl: "https://avatar.test/bhea.svg",
              value: 50,
              isCurrentUser: true,
            },
          ],
          averageExamScore: [
            {
              rank: 1,
              displayName: "Bhea",
              avatarUrl: "https://avatar.test/bhea.svg",
              value: 50,
              isCurrentUser: true,
            },
          ],
          readiness: [],
          examActivity: [],
        };
      }

      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    });

    await page.goto("/leaderboards");

    await expect(
      page.getByRole("heading", { name: "Leaderboards", exact: true }),
    ).toBeVisible();
    const xpHelpButton = page.getByRole("button", {
      name: "How XP is earned",
    });
    await expect(xpHelpButton).toBeVisible();
    await expect(xpHelpButton).toHaveAttribute("aria-expanded", "false");
    await xpHelpButton.click();
    const xpDetails = page.getByRole("region", { name: "How XP is earned" });
    await expect(xpHelpButton).toHaveAttribute("aria-expanded", "true");
    await expect(xpDetails).toContainText("20 XP for a perfect Lesson Mastery Check");
    await expect(xpDetails).toContainText("5 XP for each flashcard");
    await expect(xpDetails).toContainText("15 XP for each daily check-in");
    await expect(xpDetails).toContainText("50 XP per eligible exam");
    await expect(xpDetails).toContainText("Full Season starts at the current season's start");
    await xpHelpButton.click();
    await expect(xpDetails).toHaveCount(0);
    await expect(page.locator("select")).toHaveCount(0);
    await expect(
      page.getByText("CE · Civil Engineering", { exact: true }),
    ).toBeVisible();
    await expect(
      page.locator('img[src="https://avatar.test/bhea.svg"]'),
    ).toBeVisible();
    await expect(
      page.getByRole("listitem").getByText("1", { exact: true }),
    ).toBeVisible();
    await expect.poll(() => leaderboardRequests.length).toBe(1);
    expect(
      pageErrors.filter((message) => message.includes("Hydration failed")),
    ).toEqual([]);
  });

  test("renders LaTeX throughout learning content", async ({ page }) => {
    const practicePrompt = String.raw`A line has a slope of \(3/4\). What is its angle?`;
    const practiceExplanation = String.raw`Use \(\arctan(3/4)\) to find the angle.`;
    const flashcardAnswer = String.raw`\((1+i)^n\) — converts present worth \(P\) to future worth \(F\) after \(n\) periods.`;

    const question = {
      id: "latex-test-question",
      subjectId: "topic-mste",
      subjectCode: "MSTE",
      sourceLessonId: "latex-test-lesson",
      lessonTitle: "Compound Interest",
      tags: [],
      type: "mcq",
      prompt: practicePrompt,
      choices: [
        String.raw`\(36.87^\circ\)`,
        "35 degrees",
        "40 degrees",
        "45 degrees",
      ],
    };
    await page.route("http://localhost:4000/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      if (
        pathname === "/learning/practice/attempts" &&
        route.request().method() === "POST"
      ) {
        await route.fulfill({
          json: {
            id: "math-attempt",
            status: "in_progress",
            timed: false,
            sourceTitle: "Random Practice",
            questions: [{ ...question, questionId: question.id }],
          },
        });
        return;
      }
      const data =
        pathname === "/auth/me"
          ? {
              id: "latex-test-user",
              email: "latex-test@lisensyado.ph",
              fullName: "LaTeX Test",
              nickname: null,
              role: "reviewee",
              targetExamDate: "2027-04-20",
              avatarUrl: null,
            }
          : pathname === "/auth/portal-access"
            ? { capabilities: [], staffRoles: [] }
            : pathname === "/programs/registrations"
              ? [
                  {
                    programId: "latex-test-program",
                    code: "CE",
                    name: "Civil Engineering",
                  },
                ]
              : pathname === "/learning/programs/latex-test-program/overview"
                ? {
                    topics: [
                      {
                        id: "topic-mste",
                        parentId: null,
                        code: "MSTE",
                        name: "Mathematics",
                        description: "",
                        sortOrder: 0,
                        children: [],
                      },
                    ],
                    lessons: [
                      {
                        id: "latex-test-lesson",
                        subjectId: "topic-mste",
                        materials: [],
                        subjectCode: "MSTE",
                        title: "Compound Interest",
                        summary: String.raw`Apply the \(F/P\) factor.`,
                        bodyMarkdown: String.raw`Equivalent value: \[F = P(1+i)^n\]`,
                        isFreePreview: true,
                        locked: false,
                        completed: false,
                      },
                    ],
                    practiceQuestions: [question],
                    flashcards: [
                      {
                        id: "latex-test-card",
                        subjectId: "topic-mste",
                        subjectCode: "MSTE",
                        front: String.raw`Compound Amount Factor \((F/P, i, n)\)`,
                        back: flashcardAnswer + "\n\\sum F_x = 0 \\sum F_y = 0",
                        lastRating: null,
                      },
                    ],
                  }
                : pathname === "/learning/practice/check"
                  ? {
                      correct: false,
                      correctAnswer: String.raw`\(36.87^\circ\)`,
                      explanation: practiceExplanation,
                    }
                  : [];

      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    });

    await page.goto("/flash-cards");
    const frontFormula = page.locator(".flip-front-body .katex");
    await expect(frontFormula).toHaveCount(1);
    await page
      .getByRole("button", { name: "Flip card to reveal answer" })
      .click();

    const renderedFormulas = page.locator(".flip-back-body .katex");
    await expect(renderedFormulas).toHaveCount(5);
    await expect(renderedFormulas.last().locator(".katex-html")).toContainText(
      "∑",
    );
    await expect(renderedFormulas.first()).toBeVisible();

    await page.goto("/practice?lessonId=latex-test-lesson");
    await page
      .getByRole("button", { name: /Generate Random Practice \(1\)/i })
      .click();
    await page.getByRole("button", { name: "Start normal practice" }).click();
    await expect(page.locator(".katex")).toHaveCount(2);
    await page
      .locator("button")
      .filter({ has: page.locator(".katex") })
      .first()
      .click();
    await page.getByRole("button", { name: "Check answer" }).click();
    await expect(page.locator(".katex")).toHaveCount(4);

    await page.goto("/question-bank");
    await expect(page.locator(".katex")).toHaveCount(1);

    await page.goto("/learn/latex-test-program?tab=lessons");
    await page.getByRole("button", { name: /MSTE/ }).first().click();
    await page
      .getByRole("button", { name: /Compound Interest/ })
      .first()
      .click();
    await expect(page.locator(".katex")).toHaveCount(2);
    await expect(page.locator(".katex-display")).toHaveCount(1);
  });

  test("lesson flashcard selection opens in a popup", async ({ page }) => {
    await page.route("http://localhost:4000/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      const data =
        pathname === "/auth/me"
          ? {
              id: "flashcard-popup-user",
              email: "flashcard-popup@lisensyado.ph",
              fullName: "Flashcard Popup",
              nickname: null,
              role: "reviewee",
              targetExamDate: null,
              avatarUrl: null,
            }
          : pathname === "/auth/portal-access"
            ? { capabilities: [], staffRoles: [] }
            : pathname === "/programs/registrations"
              ? [
                  {
                    programId: "flashcard-popup-program",
                    code: "CE",
                    name: "Civil Engineering",
                  },
                ]
              : pathname ===
                  "/learning/programs/flashcard-popup-program/overview"
                ? {
                    lessons: [
                      {
                        id: "flashcard-popup-lesson",
                        subjectCode: "MSTE",
                        title: "Popup Test Lesson",
                        summary: "A lesson for testing flashcard selection.",
                        bodyMarkdown: "Test lesson content.",
                        isFreePreview: true,
                        locked: false,
                        completed: false,
                      },
                    ],
                    practiceQuestions: [],
                    flashcards: [],
                  }
                : pathname ===
                    "/learning/lessons/flashcard-popup-lesson/flashcards"
                  ? [
                      {
                        id: "flashcard-popup-card-one",
                        front: "What is present worth?",
                        back: "The current value of a future cash flow.",
                        activated: true,
                      },
                      {
                        id: "flashcard-popup-card-two",
                        front: "What is future worth?",
                        back: "The value of a cash flow at a future date.",
                        activated: false,
                      },
                    ]
                  : [];

      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    });

    await page.goto("/learn/flashcard-popup-program?tab=lessons");
    await page.getByRole("button", { name: /MSTE/ }).first().click();
    await page.getByRole("button", { name: /Popup Test Lesson/ }).click();

    await page.getByRole("button", { name: "Choose flashcards" }).click();
    const flashcardDialog = page.getByRole("dialog", {
      name: "Activate Lesson Flashcards",
    });
    await expect(flashcardDialog).toBeVisible();
    await expect(flashcardDialog.getByRole("checkbox")).toHaveCount(2);
    await expect(
      flashcardDialog.getByText("1 selected", { exact: true }),
    ).toBeVisible();
    await flashcardDialog.getByRole("checkbox").nth(1).check();
    await expect(
      flashcardDialog.getByText("2 selected", { exact: true }),
    ).toBeVisible();
    await flashcardDialog.getByRole("button", { name: "Cancel" }).click();
    await expect(flashcardDialog).not.toBeVisible();

    await page.getByRole("button", { name: "Choose flashcards" }).click();
    await expect(
      flashcardDialog.getByText("1 selected", { exact: true }),
    ).toBeVisible();
    await flashcardDialog.getByRole("button", { name: "Select all" }).click();
    await expect(
      flashcardDialog.getByText("2 selected", { exact: true }),
    ).toBeVisible();
    await flashcardDialog.getByRole("button", { name: "Clear" }).click();
    await expect(
      flashcardDialog.getByText("0 selected", { exact: true }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(flashcardDialog).not.toBeVisible();
  });

  test("unauthenticated / redirects to /login", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/login(?:\?.*)?$/);
    await expect(
      page.getByRole("heading", { name: /Sign in to Lisensyado/i }),
    ).toBeVisible();
  });

  test("a revoked session sees a sign-out notice on its next request", async ({
    page,
  }) => {
    const authResponses: number[] = [];
    await page.route("http://localhost:4000/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      if (pathname === "/auth/me") {
        authResponses.push(401);
      }
      await route.fulfill({
        status: pathname === "/auth/me" ? 401 : 200,
        contentType: "application/json",
        body: JSON.stringify(
          pathname === "/auth/me"
            ? { statusCode: 401, message: "Invalid or expired session" }
            : [],
        ),
      });
    });

    await page.goto("/modules");
    await expect.poll(() => authResponses.length).toBeGreaterThan(0);
    await expect(page).toHaveURL(/\/login\?reason=session-ended$/);
    await expect(page.locator('p[role="alert"]')).toContainText(
      "signed out because you signed in on another device",
    );
  });

  test("mobile lesson actions and Practice filters preserve lesson scope", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 383, height: 800 });
    await page.route("http://localhost:4000/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      const data =
        pathname === "/auth/me"
          ? {
              id: "mobile-layout-user",
              email: "mobile-layout@lisensyado.ph",
              fullName: "Mobile Layout",
              nickname: null,
              role: "reviewee",
              targetExamDate: null,
              avatarUrl: null,
            }
          : pathname === "/auth/portal-access"
            ? { capabilities: [], staffRoles: [] }
          : pathname === "/programs/registrations"
            ? [
                {
                  programId: "mobile-layout-program",
                  code: "CE",
                  name: "Civil Engineering",
                },
              ]
            : pathname === "/learning/programs/mobile-layout-program/overview"
              ? {
                  lessons: [
                    {
                      id: "long-title-lesson",
                      subjectCode: "MSTE",
                      title: "Engineering Economy: Simple & Compound Interest",
                      summary: "Cash-flow equivalence formulas.",
                      bodyMarkdown: "Lesson content.",
                      isFreePreview: true,
                      locked: false,
                      completed: false,
                    },
                  ],
                  practiceQuestions: [
                    {
                      id: "mobile-practice-question",
                      subjectCode: "MSTE",
                      sourceLessonId: "long-title-lesson",
                      lessonTitle:
                        "Engineering Economy: Simple & Compound Interest",
                      type: "mcq",
                      prompt: "Mobile practice question",
                      diagramSvg: null,
                      tags: [],
                      choices: ["A", "B"],
                    },
                  ],
                  flashcards: [],
                }
              : pathname === "/learning/lessons/long-title-lesson/practice"
                ? {
                    lessonId: "long-title-lesson",
                    lessonTitle:
                      "Engineering Economy: Simple & Compound Interest",
                    subjectCode: "MSTE",
                    questions: [],
                    progress: {
                      attemptsCount: 0,
                      bestScore: 0,
                      totalQuestions: 0,
                      bestPercentage: 0,
                      perfected: false,
                    },
                  }
                : pathname === "/learning/lessons/long-title-lesson/document"
                  ? {
                      title:
                        "Engineering Economy: Simple & Compound Interest",
                      blocks: [],
                    }
              : [];

      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    });

    await page.goto("/modules");
    await page.getByRole("button", { name: /MSTE/ }).first().click();
    const lesson = page.getByRole("button", {
      name: /Engineering Economy: Simple & Compound Interest/,
    });
    const box = await lesson.boundingBox();

    if (!box) throw new Error("Lesson selector is not visible");
    expect(box.x + box.width).toBeLessThanOrEqual(384);
    await lesson.click();

    const goToQuestions = page.getByRole("link", { name: "Go to questions" });
    const goToFlashcards = page.getByRole("link", { name: "Go to flashcards" });
    const questionsBox = await goToQuestions.boundingBox();
    const flashcardsBox = await goToFlashcards.boundingBox();
    expect(
      Math.abs((flashcardsBox?.width ?? 0) - (questionsBox?.width ?? 0)),
    ).toBeLessThan(1);
    expect(flashcardsBox?.y).toBeGreaterThan(questionsBox?.y ?? 0);
    expect(
      (flashcardsBox?.x ?? 0) + (flashcardsBox?.width ?? 0),
    ).toBeLessThanOrEqual(384);

    await goToQuestions.click();
    await expect(page).toHaveURL(
      /\/practice\?lessonId=long-title-lesson$/,
    );
    await expect(
      page.getByRole("status").filter({ hasText: "Questions filtered for" }),
    ).toContainText("Engineering Economy: Simple & Compound Interest");

    const questionSourceFilter = page.getByRole("group", {
      name: "Filter question source",
    });
    const allProblemsButton = questionSourceFilter.getByRole("button", {
      name: /All Problems/,
    });
    const pastBoardButton = questionSourceFilter.getByRole("button", {
      name: /Past Board Exams Only/,
    });
    const allProblemsBox = await allProblemsButton.boundingBox();
    const pastBoardBox = await pastBoardButton.boundingBox();
    const filterBox = await questionSourceFilter.boundingBox();
    expect(
      Math.abs((pastBoardBox?.width ?? 0) - (allProblemsBox?.width ?? 0)),
    ).toBeLessThan(1);
    expect(pastBoardBox?.y).toBeGreaterThan(allProblemsBox?.y ?? 0);
    expect((filterBox?.x ?? 0) + (filterBox?.width ?? 0)).toBeLessThanOrEqual(
      384,
    );
  });

  test("mobile navigation expands to show additional app functions", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 383, height: 800 });
    await page.route("http://localhost:4000/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      const data =
        pathname === "/auth/me"
          ? {
              id: "mobile-nav-user",
              email: "mobile-nav@lisensyado.ph",
              fullName: "Mobile Navigation",
              nickname: null,
              role: "reviewee",
              targetExamDate: null,
              avatarUrl: null,
            }
          : pathname === "/auth/portal-access"
            ? { capabilities: [], staffRoles: [] }
          : [];
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    });

    await page.goto("/modules");
    const moreButton = page.getByRole("button", {
      name: "More navigation options",
    });
    await moreButton.click();

    const moreMenu = page.getByRole("group", {
      name: "More app functions",
    });
    await expect(
      moreMenu.getByRole("link", { name: "Question Bank" }),
    ).toHaveAttribute("href", "/question-bank");
    await expect(
      moreMenu.getByRole("link", { name: "Progress" }),
    ).toBeVisible();
    await expect(
      moreMenu.getByRole("link", { name: "Billing & Chat" }),
    ).toBeVisible();
    await page.getByRole("link", { name: "Practice", exact: true }).click();
    await expect(page).toHaveURL(/\/practice$/);
    await expect(moreMenu).toBeHidden();
    await expect(moreButton).toHaveAttribute("aria-expanded", "false");

    await moreButton.click();
    await expect(moreMenu).toBeVisible();
    await page.getByRole("link", { name: "Practice", exact: true }).click();
    await expect(moreMenu).toBeHidden();
    await expect(moreButton).toHaveAttribute("aria-expanded", "false");

    await moreButton.click();
    await moreMenu.getByRole("link", { name: "Question Bank" }).click();
    await expect(page).toHaveURL(/\/question-bank$/);
    await expect(moreButton).toHaveAttribute("aria-expanded", "false");
  });

  test("login waits for approval before granting access", async ({ page }) => {
    const authenticatedUser = {
      id: "approval-login-user",
      email: "approval-login@lisensyado.ph",
      fullName: "Approval Login",
      nickname: null,
      role: "reviewee",
      targetExamDate: "2027-04-20",
      avatarUrl: null,
    };
    let approved = false;
    let pendingStatusSeen = false;
    await page.route("http://localhost:4000/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      if (pathname === "/auth/login") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            requiresApproval: true,
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
          }),
        });
        return;
      }
      if (pathname === "/programs/registrations") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([
            {
              programId: "approval-program",
              code: "CE",
              name: "Civil Engineering",
              registeredAt: "2026-12-10T00:00:00.000Z",
            },
          ]),
        });
        return;
      }
      if (pathname === "/auth/portal-access") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ capabilities: [], staffRoles: [] }),
        });
        return;
      }
      if (pathname === "/auth/login/status") {
        if (!approved) pendingStatusSeen = true;
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(
            approved
              ? authenticatedUser
              : {
                  status: "pending",
                  expiresAt: new Date(
                    Date.now() + 24 * 60 * 60 * 1000,
                  ).toISOString(),
                },
          ),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(pathname === "/auth/me" ? authenticatedUser : []),
      });
    });

    await page.goto("/login");
    await page
      .getByLabel("Email", { exact: true })
      .fill("approval-login@gmail.com");
    await page.getByLabel("Password", { exact: true }).fill("correct-pass");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByText("Waiting for approval...")).toBeVisible();
    await expect.poll(() => pendingStatusSeen).toBe(true);
    await expect(page).toHaveURL(/\/login\?approval=1$/);

    approved = true;
    await expect(page).toHaveURL("/", { timeout: 10_000 });
  });

  test("an active device can approve a sign-in and is signed out", async ({
    page,
  }) => {
    const authenticatedUser = {
      id: "approval-device-user",
      email: "approval-device@lisensyado.ph",
      fullName: "Approval Device",
      nickname: null,
      role: "reviewee",
      targetExamDate: "2027-04-20",
      avatarUrl: null,
    };
    let approved = false;
    await page.route("http://localhost:4000/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      if (pathname === "/auth/me") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(authenticatedUser),
        });
        return;
      }
      if (pathname === "/auth/login/requests") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(
            approved
              ? []
              : [
                  {
                    challengeId: "a7fc60be-cf88-4ed8-b8bb-5aa9a7ceaa7d",
                    createdAt: new Date().toISOString(),
                  },
                ],
          ),
        });
        return;
      }
      if (pathname === "/auth/portal-access") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ capabilities: [], staffRoles: [] }),
        });
        return;
      }
      if (pathname === "/auth/login/approve") {
        approved = true;
        await route.fulfill({ status: 204 });
        return;
      }
      const data =
        pathname === "/programs/registrations"
          ? [
              {
                programId: "approval-device-program",
                code: "CE",
                name: "Civil Engineering",
              },
            ]
          : pathname === "/learning/streak"
            ? { streakCount: 0, checkedInToday: false }
            : pathname === "/learning/programs/approval-device-program/overview"
              ? { lessons: [], practiceQuestions: [], flashcards: [] }
              : pathname === "/exams/programs/approval-device-program"
                ? { exams: [], recentAttempts: [] }
                : [];
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    });

    await page.goto("/");
    const dialog = page.getByRole("alertdialog", {
      name: "New sign-in request",
    });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Approve and sign out" }).click();
    await expect(page).toHaveURL(/\/login\?reason=session-approved$/);
    await expect(
      page.getByText(
        "You approved a sign-in and were signed out on this device.",
      ),
    ).toBeVisible();
  });

  test("a user without the old device can verify the pending sign-in by email", async ({
    page,
  }) => {
    const authenticatedAdmin = {
      id: "email-recovery-admin",
      email: "email-recovery@lisensyado.ph",
      fullName: "Email Recovery",
      nickname: null,
      role: "admin",
      targetExamDate: null,
      avatarUrl: null,
    };
    await page.route("http://localhost:4000/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      if (pathname === "/auth/login") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            requiresApproval: true,
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
          }),
        });
        return;
      }
      if (pathname === "/auth/login/status") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            status: "pending",
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
          }),
        });
        return;
      }
      if (pathname === "/auth/login/email-code") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            email: "em***@lisensyado.ph",
            expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
          }),
        });
        return;
      }
      if (pathname === "/auth/login/email-code/verify") {
        expect(route.request().postDataJSON()).toEqual({ code: "123456" });
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(authenticatedAdmin),
        });
        return;
      }
      if (pathname === "/auth/portal-access") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ capabilities: [], staffRoles: [] }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          pathname === "/auth/me"
            ? authenticatedAdmin
            : pathname === "/admin/staff-roles/capabilities"
              ? []
              : [],
        ),
      });
    });

    await page.goto("/login");
    await page.getByLabel("Email", { exact: true }).fill("em@lisensyado.ph");
    await page.getByLabel("Password", { exact: true }).fill("correct-pass");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByText("Waiting for approval...")).toBeVisible();
    await page.getByRole("button", { name: /Send an email code/i }).click();
    await expect(
      page.getByText(/Code sent to em\*\*\*@lisensyado\.ph/),
    ).toBeVisible();
    await page.getByLabel("Email code").fill("123456");
    await page.getByRole("button", { name: "Verify email code" }).click();
    await expect(page).toHaveURL("/admin");
    await expect(
      page.getByRole("heading", { name: "Overview" }),
    ).toBeVisible();
  });

  test("dark theme covers dashboard surfaces and sidebar labels transition", async ({
    page,
  }) => {
    await page.route("http://localhost:4000/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      const data =
        pathname === "/auth/me"
          ? {
              id: "theme-test-user",
              email: "theme-test@lisensyado.ph",
              fullName: "Theme Test",
              nickname: null,
              role: "reviewee",
              targetExamDate: "2027-04-20",
              avatarUrl: null,
            }
          : pathname === "/auth/portal-access"
            ? { capabilities: [], staffRoles: [] }
          : pathname === "/programs/registrations"
            ? [
                {
                  programId: "theme-test-program",
                  code: "CE",
                  name: "Civil Engineering",
                },
              ]
            : pathname === "/learning/streak"
              ? { streakCount: 0, checkedInToday: false }
              : pathname === "/learning/programs/theme-test-program/overview"
                ? { lessons: [], practiceQuestions: [], flashcards: [] }
                : pathname === "/exams/programs/theme-test-program"
                  ? { exams: [], recentAttempts: [] }
                  : [];
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    });
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: /Kunti nalang/i }),
    ).toBeVisible();
    await expectCompactCenteredSidebar(page);

    await page
      .getByRole("button", { name: "Open profile menu for Theme Test" })
      .dispatchEvent("click");
    await page
      .getByRole("switch", { name: "Dark mode" })
      .dispatchEvent("click");
    await expect(page.locator("[data-theme]")).toHaveAttribute(
      "data-theme",
      "dark",
    );
    await expect(page.locator("article").first()).toHaveCSS(
      "background-color",
      "rgb(29, 45, 35)",
    );
    await expect(page.getByText("2027-04-20")).toBeVisible();
    await expect(
      page.getByRole("textbox", { name: "Target exam date" }),
    ).toHaveCount(0);

    await page
      .getByRole("button", { name: "Expand sidebar" })
      .dispatchEvent("click");
    const overviewLabel = page
      .getByRole("link", { name: "Overview" })
      .locator("span")
      .last();
    await page.waitForTimeout(100);
    const labelOpacity = Number(
      await overviewLabel.evaluate((el) => getComputedStyle(el).opacity),
    );
    expect(labelOpacity).toBeGreaterThan(0);
    expect(labelOpacity).toBeLessThan(1);
    await expect(overviewLabel).toHaveCSS("opacity", "1");

    await page.goto("/login");
    await expect(page.locator("html")).toHaveClass(/dark/);
    await expect(page.locator(".auth-hero-item").first()).toHaveCSS(
      "background-color",
      "rgb(29, 45, 35)",
    );
    await expect(
      page.getByRole("button", { name: /02 · Solve/ }),
    ).toHaveCSS("background-color", "rgb(40, 62, 48)");

    await page.goto("/instructor");
    await expect(page).toHaveURL(/\/admin\/content$/);
    await expect(
      page.getByRole("heading", { name: "Staff portal access required" }),
    ).toBeVisible();
  });

  test("profile menu edits settings and uploads a custom photo", async ({
    page,
  }) => {
    let profile = {
      id: "profile-test-user",
      email: "profile-test@lisensyado.ph",
      fullName: "Profile Test",
      nickname: "PT",
      role: "reviewee",
      targetExamDate: "2027-04-20",
      avatarUrl: null as string | null,
    };

    await page.route("http://localhost:4000/**", async (route) => {
      const request = route.request();
      const { pathname } = new URL(request.url());
      let data: unknown = [];
      let status = 200;

      if (pathname === "/auth/me") {
        data = profile;
      } else if (pathname === "/auth/portal-access") {
        data = { capabilities: [], staffRoles: [] };
      } else if (pathname === "/payments/support-chat") {
        data = { threadId: "profile-test-thread", messages: [] };
      } else if (pathname === "/programs/registrations") {
        data = [
          {
            programId: "profile-test-program",
            code: "CE",
            name: "Civil Engineering",
          },
        ];
      } else if (pathname === "/learning/streak") {
        data = { streakCount: 0, checkedInToday: false };
      } else if (
        pathname === "/learning/programs/profile-test-program/overview"
      ) {
        data = { lessons: [], practiceQuestions: [], flashcards: [] };
      } else if (pathname === "/exams/programs/profile-test-program") {
        data = { exams: [], recentAttempts: [] };
      } else if (pathname === "/users/me/profile") {
        profile = { ...profile, ...JSON.parse(request.postData() ?? "{}") };
        data = profile;
      } else if (pathname === "/users/me/avatar-upload-url") {
        data = {
          uploadUrl: "http://localhost:3000/profile-image-upload",
          objectKey: "profile-images/profile-test-user/avatar.png",
        };
        status = 201;
      } else if (pathname === "/users/me/avatar") {
        profile = {
          ...profile,
          avatarUrl: "http://localhost:3000/avatar.png",
        };
        data = profile;
      } else if (pathname === "/auth/logout") {
        await route.fulfill({ status: 204 });
        return;
      }

      await route.fulfill({
        status,
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    });
    await page.route("http://localhost:3000/profile-image-upload", (route) =>
      route.fulfill({ status: 200 }),
    );
    await page.goto("/");

    await expect(
      page.getByRole("textbox", { name: "Target exam date" }),
    ).toHaveCount(0);
    await expect(page.getByText("2027-04-20")).toBeVisible();

    const profileTrigger = page.getByRole("button", {
      name: "Open profile menu for PT",
    });
    await expect(profileTrigger).toBeVisible();
    await page.addLocatorHandler(
      page.getByRole("button", { name: "Close prayer" }),
      button => button.click(),
    );
    await profileTrigger.click();
    const menu = page.getByRole("dialog", { name: "Profile menu" });
    await expect(menu.getByText("PT").first()).toBeVisible();
    await expect(menu.getByText("Profile Test", { exact: true })).toHaveCount(
      0,
    );
    await expect(menu.getByText("profile-test@lisensyado.ph")).toBeVisible();
    await expect(
      menu.getByRole("link", { name: "My schedule" }),
    ).toHaveAttribute(
      "href",
      "/planner#study-planner-schedule",
    );
    await expect(menu.getByRole("link", { name: "Chat" })).toHaveCount(0);

    await page
      .getByRole("dialog", { name: "Profile menu" })
      .getByRole("link", { name: "Account settings" })
      .click();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(
      page.getByRole("textbox", {
        name: "Target exam date",
        exact: true,
      }),
    ).toHaveAttribute("type", "date");

    await page
      .getByRole("textbox", { name: /Account name/ })
      .fill("Updated Name");
    await page.getByRole("textbox", { name: "Nickname" }).fill("Ace");
    await page
      .getByRole("textbox", { name: "Target exam date" })
      .first()
      .fill("2027-05-01");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByRole("status")).toHaveText(
      "Profile settings saved.",
    );

    await page.getByLabel("Choose profile photo").setInputFiles({
      name: "avatar.png",
      mimeType: "image/png",
      buffer: Buffer.from([137, 80, 78, 71]),
    });
    await expect(page.getByRole("status")).toHaveText("Profile photo updated.");

    await page
      .getByRole("button", { name: "Open profile menu for Ace" })
      .dispatchEvent("click");
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login$/);
  });

  test("reviewee registration, program, learning, formal exam, billing chat, and admin guard", async ({
    page,
  }) => {
    const uniqueEmail = `e2e_${Date.now()}@lisensyado.ph`;

    // 1. Register (selecting Program + Target Exam Schedule)
    const programsLoaded = page.waitForResponse((response) =>
      new URL(response.url()).pathname === "/programs",
    );
    await page.goto("/register");
    await programsLoaded;
    await page.getByLabel("Full name").fill("E2E Reviewee");
    await page.getByLabel("Nickname", { exact: true }).fill("E2E");
    await page
      .getByLabel("School name", { exact: true })
      .fill("University of the Philippines - Diliman");
    await page.getByText("Select Program", { exact: true }).click();
    await page
      .getByRole("checkbox", { name: /CE — Civil Engineering/i })
      .check();
    await page.getByLabel("Target Exam Schedule").fill("2027-04-20");
    await page.getByLabel("Email").fill(uniqueEmail);
    await page.getByLabel("Password", { exact: true }).fill("password123");
    await page.getByRole("button", { name: "Create account" }).click();

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByText("Welcome back, E2E Reviewee")).toBeVisible();

    // 1b. Daily Streak check-in
    await page.getByRole("button", { name: "Log Today's Review" }).click();
    await expect(
      page.getByRole("button", { name: "Logged for Today!" }),
    ).toBeVisible();

    // 2. Open Subjects & Lessons from dashboard
    await page.getByRole("link", { name: /Start Learning/i }).click();
    await expect(page).toHaveURL(/\/modules$/);

    // 3. Subjects -> Lessons, Practice, Flashcards, Question Bank, Mock Exams
    await page.getByRole("button", { name: /MSTE/i }).first().click();
    await page.getByRole("button", { name: "Mark complete" }).first().click();
    await expect(page.getByRole("button", { name: "Completed" })).toBeVisible();

    await page.goto("/practice");
    await page.getByRole("button", { name: "PHP 11,664.00" }).click();
    await page.getByRole("button", { name: "Check answer" }).first().click();
    await expect(page.getByText(/Correct!/i)).toBeVisible();

    await page.goto("/flash-cards");
    await page
      .getByRole("button", { name: /Flip card to reveal answer/i })
      .click();
    await page.getByRole("button", { name: "good" }).first().click();

    await page.goto("/question-bank");
    await expect(page.getByText(/PHP 10,000 is invested/i)).toBeVisible();

    // 4. Formal Exam
    await page.goto("/mock-exams");
    await page
      .getByRole("button", { name: "Start formal exam" })
      .first()
      .click();
    await expect(page).toHaveURL(/\/exams\//);
    await page.getByRole("button", { name: "PHP 11,664.00" }).click();
    await expect(page.getByText("Saved")).toBeVisible();
    await page.getByRole("button", { name: "Submit formal exam" }).click();
    await expect(page.getByText(/Score: 1 \/ 2/i)).toBeVisible();

    // 5. Billing & Support Chat
    await page.goto("/billing");
    await expect(page.getByText(/PHP 1499 · 180 days/i)).toBeVisible();
    await page.getByPlaceholder("Write a message...").fill("Hello from E2E");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.getByText("Hello from E2E")).toBeVisible();

    // 6. Admin guard
    await page.goto("/admin/payments");
    await expect(
      page.getByRole("heading", { name: "Admin access required" }),
    ).toBeVisible();
  });

  test("admin overview displays impact statistics, program progress, and payment charts", async ({
    page,
  }) => {
    await page.route("http://localhost:4000/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      const data =
        pathname === "/auth/me"
          ? {
              id: "admin-1",
              email: "admin@lisensyado.ph",
              fullName: "Admin User",
              nickname: null,
              role: "admin",
              targetExamDate: null,
              avatarUrl: null,
            }
          : pathname === "/auth/portal-access"
            ? {
                capabilities: ["payments.view_proofs", "content.view"],
                staffRoles: [],
              }
            : pathname === "/admin/staff-roles/capabilities"
              ? [
                  {
                    key: "payments.view_proofs",
                    name: "View Payment Proofs",
                    description: "View submitted Payment Proofs.",
                    group: "Payments and support",
                    href: "/admin/payments",
                    navigationLabel: "Payment Proofs",
                  },
                ]
              : pathname === "/admin/overview/report"
                ? {
                    generatedAt: "2026-12-14T02:00:00.000Z",
                    scope: {
                      portalName: "Admin",
                      isFullAdmin: true,
                      programScope: "all",
                      programIds: [],
                      visibleSections: {
                        programs: true,
                        exams: true,
                        payments: true,
                        users: true,
                        support: true,
                      },
                    },
                    summary: {
                      totalReviewees: 48,
                      newRevieweesLast30Days: 12,
                      activeRevieweesLast7Days: 19,
                      activePrograms: 2,
                      totalPrograms: 2,
                      totalLessonsCompleted: 185,
                      totalExamAttemptsSubmitted: 34,
                      averageExamScorePct: 78,
                      totalRevenuePhp: 28500,
                      activeSubscriptions: 19,
                      pendingPaymentProofs: 3,
                      pendingPaymentValuePhp: 4500,
                    },
                    programs: [
                      {
                        programId: "prog-ce",
                        code: "CE",
                        name: "Civil Engineering",
                        isActive: true,
                        enrolledReviewees: 36,
                        activeSubscribers: 15,
                        revenuePhp: 22500,
                        subjectsCount: 3,
                        lessonsTotal: 12,
                        questionsTotal: 120,
                        flashcardsTotal: 45,
                        examsTotal: 4,
                        lessonCompletionsCount: 150,
                        avgLessonCompletionPct: 35,
                        flashcardReviewsCount: 220,
                        examAttemptsCount: 28,
                        averageExamScorePct: 80,
                        readinessIndexPct: 48,
                      },
                      {
                        programId: "prog-ee",
                        code: "EE",
                        name: "Electrical Engineering",
                        isActive: true,
                        enrolledReviewees: 12,
                        activeSubscribers: 4,
                        revenuePhp: 6000,
                        subjectsCount: 2,
                        lessonsTotal: 8,
                        questionsTotal: 60,
                        flashcardsTotal: 20,
                        examsTotal: 2,
                        lessonCompletionsCount: 35,
                        avgLessonCompletionPct: 36,
                        flashcardReviewsCount: 40,
                        examAttemptsCount: 6,
                        averageExamScorePct: 71,
                        readinessIndexPct: 43,
                      },
                    ],
                    payments: {
                      totalRevenuePhp: 28500,
                      activeSubscriptions: 19,
                      approvedCount: 19,
                      approvedPhp: 28500,
                      pendingCount: 3,
                      pendingPhp: 4500,
                      rejectedCount: 1,
                      rejectedPhp: 1500,
                      monthlyRevenue: [
                        { month: "2026-07", label: "Jul", revenuePhp: 1500, subscriptionsCount: 1, approvedProofsCount: 1 },
                        { month: "2026-08", label: "Aug", revenuePhp: 3000, subscriptionsCount: 2, approvedProofsCount: 2 },
                        { month: "2026-09", label: "Sep", revenuePhp: 4500, subscriptionsCount: 3, approvedProofsCount: 3 },
                        { month: "2026-10", label: "Oct", revenuePhp: 6000, subscriptionsCount: 4, approvedProofsCount: 4 },
                        { month: "2026-11", label: "Nov", revenuePhp: 6000, subscriptionsCount: 4, approvedProofsCount: 4 },
                        { month: "2026-12", label: "Dec", revenuePhp: 7500, subscriptionsCount: 5, approvedProofsCount: 5 },
                      ],
                    },
                    activityTrend: [
                      { month: "2026-07", label: "Jul", newReviewees: 4, lessonCompletions: 12, examAttempts: 2 },
                      { month: "2026-08", label: "Aug", newReviewees: 6, lessonCompletions: 24, examAttempts: 4 },
                      { month: "2026-09", label: "Sep", newReviewees: 8, lessonCompletions: 31, examAttempts: 5 },
                      { month: "2026-10", label: "Oct", newReviewees: 9, lessonCompletions: 38, examAttempts: 7 },
                      { month: "2026-11", label: "Nov", newReviewees: 9, lessonCompletions: 40, examAttempts: 7 },
                      { month: "2026-12", label: "Dec", newReviewees: 12, lessonCompletions: 40, examAttempts: 9 },
                    ],
                    support: {
                      totalThreads: 4,
                      awaitingReplyCount: 1,
                      messagesLast7Days: 9,
                    },
                  }
                : [];
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    });

    await page.goto("/admin");

    await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
    await expect(page.getByText(/3 payment proofs \(₱4,500\) awaiting verification/i)).toBeVisible();
    await expect(page.getByText("48", { exact: true })).toBeVisible();
    await expect(page.getByText("₱28,500").first()).toBeVisible();
    await expect(
      page.getByRole("img", { name: /Monthly revenue bar chart/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("img", { name: /Learning and exam activity trend/i }),
    ).toBeVisible();
    await expect(page.getByText("Civil Engineering")).toBeVisible();
    await expect(page.getByText("Electrical Engineering")).toBeVisible();
    await expect(page.getByText("48%")).toBeVisible();

    for (const width of [320, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
        `Admin overview should fit a ${width}px viewport`,
      ).toBeLessThanOrEqual(width);
    }
  });

  test("admin user directory shows empty search state and fits responsive viewports", async ({
    page,
  }) => {
    await page.route("http://localhost:4000/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      const data =
        pathname === "/auth/me"
          ? {
              id: "admin-1",
              email: "admin@lisensyado.ph",
              fullName: "Admin User",
              nickname: null,
              role: "admin",
              targetExamDate: null,
              avatarUrl: null,
            }
          : pathname === "/auth/portal-access"
            ? {
                capabilities: ["users.view", "users.manage_sessions"],
                staffRoles: [],
              }
            : pathname === "/admin/staff-roles/capabilities"
              ? [
                  {
                    key: "users.view",
                    name: "View Users",
                    description: "View the user directory.",
                    group: "Users and access",
                    href: "/admin/users",
                    navigationLabel: "Users",
                  },
                  {
                    key: "users.manage_sessions",
                    name: "Manage sessions",
                    description: "Manage user sessions.",
                    group: "Users and access",
                    href: "/admin/users",
                    navigationLabel: "Users",
                  },
                ]
              : pathname === "/admin/users"
                ? [
                  {
                    id: "reviewee-1",
                    email: "reviewee@example.com",
                    fullName: "Alex Reviewee",
                    role: "reviewee",
                    isActive: true,
                    allowMultipleSessions: false,
                  },
                  ]
                : [];

      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    });

    await page.goto("/admin/users");
    await expect(
      page.getByRole("heading", { name: "Users & Role Assignment" }),
    ).toBeVisible();
    await expect(
      page.getByRole("article").filter({ hasText: "Alex Reviewee" }),
    ).toBeVisible();

    const search = page.getByRole("searchbox");
    await search.fill("missing@example.com");
    await expect(
      page.getByText('No results for "missing@example.com"'),
    ).toBeVisible();
    await search.clear();
    await expect(
      page.getByRole("article").filter({ hasText: "Alex Reviewee" }),
    ).toBeVisible();

    for (const width of [320, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
        `Admin user directory should fit a ${width}px viewport`,
      ).toBeLessThanOrEqual(width);
    }
  });

  test("staff role overview displays role-tailored metrics without unauthorized payment data", async ({
    page,
  }) => {
    await page.route("http://localhost:4000/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      const data =
        pathname === "/auth/me"
          ? {
              id: "staff-1",
              email: "instructor@lisensyado.ph",
              fullName: "CE Instructor User",
              nickname: null,
              role: "reviewee",
              targetExamDate: null,
              avatarUrl: null,
            }
          : pathname === "/auth/portal-access"
            ? {
                capabilities: ["content.view", "content.manage"],
                staffRoles: [
                  {
                    id: "role-ce-inst",
                    name: "CE Instructor",
                    programScope: "selected",
                    programIds: ["prog-ce"],
                    capabilities: ["content.view", "content.manage"],
                    navigationOrder: ["/admin/content"],
                    navigation: [
                      { href: "/admin/content", label: "Review Materials" },
                    ],
                  },
                ],
              }
            : pathname === "/admin/overview/report"
              ? {
                  generatedAt: "2026-12-14T02:00:00.000Z",
                  scope: {
                    portalName: "CE Instructor",
                    isFullAdmin: false,
                    programScope: "selected",
                    programIds: ["prog-ce"],
                    visibleSections: {
                      programs: true,
                      exams: true,
                      payments: false,
                      users: false,
                      support: false,
                    },
                  },
                  summary: {
                    totalReviewees: 36,
                    newRevieweesLast30Days: 0,
                    activeRevieweesLast7Days: 14,
                    activePrograms: 1,
                    totalPrograms: 1,
                    totalLessonsCompleted: 150,
                    totalExamAttemptsSubmitted: 28,
                    averageExamScorePct: 80,
                    totalRevenuePhp: 0,
                    activeSubscriptions: 0,
                    pendingPaymentProofs: 0,
                    pendingPaymentValuePhp: 0,
                  },
                  programs: [
                    {
                      programId: "prog-ce",
                      code: "CE",
                      name: "Civil Engineering",
                      isActive: true,
                      enrolledReviewees: 36,
                      activeSubscribers: 0,
                      revenuePhp: 0,
                      subjectsCount: 3,
                      lessonsTotal: 12,
                      questionsTotal: 120,
                      flashcardsTotal: 45,
                      examsTotal: 4,
                      lessonCompletionsCount: 150,
                      avgLessonCompletionPct: 35,
                      flashcardReviewsCount: 220,
                      examAttemptsCount: 28,
                      averageExamScorePct: 80,
                      readinessIndexPct: 48,
                    },
                  ],
                  payments: null,
                  support: null,
                  activityTrend: [
                    { month: "2026-07", label: "Jul", newReviewees: 0, lessonCompletions: 10, examAttempts: 2 },
                    { month: "2026-08", label: "Aug", newReviewees: 0, lessonCompletions: 20, examAttempts: 4 },
                    { month: "2026-09", label: "Sep", newReviewees: 0, lessonCompletions: 25, examAttempts: 5 },
                    { month: "2026-10", label: "Oct", newReviewees: 0, lessonCompletions: 30, examAttempts: 6 },
                    { month: "2026-11", label: "Nov", newReviewees: 0, lessonCompletions: 32, examAttempts: 5 },
                    { month: "2026-12", label: "Dec", newReviewees: 0, lessonCompletions: 33, examAttempts: 6 },
                  ],
                }
              : [];
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    });

    await page.goto("/admin");

    await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
    await expect(page.getByText(/CE Instructor portal/i)).toBeVisible();
    await expect(page.getByText("Civil Engineering")).toBeVisible();
    await expect(
      page.getByRole("img", { name: /Learning and exam activity trend/i }),
    ).toBeVisible();
    await expect(page.getByText("Monthly Revenue")).toHaveCount(0);
    await expect(page.getByText("Collected Revenue")).toHaveCount(0);
  });

  test("admin and instructor can switch to Reviewee portal and return", async ({
    page,
  }) => {
    await page.route("http://localhost:4000/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      const data =
        pathname === "/auth/me"
          ? {
              id: "inst-1",
              email: "instructor@lisensyado.ph",
              fullName: "CE Instructor User",
              nickname: "Coach",
              role: "reviewee",
              targetExamDate: null,
              avatarUrl: null,
            }
          : pathname === "/auth/portal-access"
            ? {
                capabilities: ["content.view"],
                staffRoles: [
                  {
                    id: "role-ce-inst",
                    name: "CE Instructor",
                    programScope: "selected",
                    programIds: ["prog-ce"],
                    capabilities: ["content.view"],
                    navigationOrder: ["/admin/content"],
                    navigation: [
                      { href: "/admin/content", label: "Review Materials" },
                    ],
                  },
                ],
              }
            : pathname === "/admin/staff-roles/capabilities"
              ? [
                  {
                    key: "content.view",
                    name: "View review materials",
                    description: "View content authoring data.",
                    group: "Programs and content",
                    href: "/admin/content",
                    navigationLabel: "Review Materials",
                  },
                  {
                    key: "leaderboards.view",
                    name: "View leaderboard settings",
                    description: "View leaderboard settings.",
                    group: "Leaderboards",
                    href: "/admin/leaderboards",
                    navigationLabel: "Leaderboards",
                  },
                ]
              : pathname === "/programs"
              ? [
                  {
                    id: "prog-ce",
                    code: "CE",
                    name: "Civil Engineering",
                    description: "CE Board Exam",
                    isActive: true,
                  },
                ]
              : pathname === "/learning/programs/prog-ce/overview"
                ? {
                    lessons: [],
                    practiceQuestions: [],
                    flashcards: [],
                  }
                : pathname === "/learning/streak"
                  ? { streakCount: 0, checkedInToday: false }
                  : pathname === "/exams/programs/prog-ce"
                    ? { exams: [], recentAttempts: [] }
                    : [];
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    });

    await page.goto("/admin");
    await page
      .getByLabel("Choose staff portal")
      .selectOption("reviewee");

    await expect(page).toHaveURL("/");
    await expect(page.getByText("Previewing Reviewee portal")).toBeVisible();
    await expect(
      page.getByLabel("Preview program"),
    ).toHaveValue("prog-ce");

    await page
      .getByRole("button", { name: /Return to CE Instructor portal/i })
      .click();
    await expect(page).toHaveURL("/admin");
    await expect(page.getByText("CE Instructor portal")).toBeVisible();
  });

  test("lesson action popup offers management options and mock board exam creation works", async ({
    page,
  }) => {
    let createdExamPayload: Record<string, unknown> | null = null;
    let updatedExamXpAward: number | null = null;
    let examXpAward = 50;
    const authoringLessons = [
      {
        id: "lesson-calc",
        subjectId: "sub-1",
        subjectCode: "MSTE",
        title: "Integral Calculus 1",
        summary: "Areas and arc lengths",
        bodyMarkdown: "",
        isFreePreview: false,
        estimatedMinutes: 35,
        sortOrder: 0,
        materials: [],
      },
      {
        id: "lesson-diff",
        subjectId: "sub-1",
        subjectCode: "MSTE",
        title: "Differential Equations",
        summary: "First-order equations",
        bodyMarkdown: "",
        isFreePreview: false,
        estimatedMinutes: 40,
        sortOrder: 1,
        materials: [],
      },
    ];
    let submittedLessonOrder: string[] | null = null;
    await page.route("http://localhost:4000/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      const request = route.request();
      if (
        pathname === "/content/subjects/sub-1/lessons/order" &&
        request.method() === "PATCH"
      ) {
        const update = request.postDataJSON() as { lessonIds: string[] };
        submittedLessonOrder = update.lessonIds;
        update.lessonIds.forEach((lessonId, sortOrder) => {
          const lesson = authoringLessons.find((item) => item.id === lessonId);
          if (lesson) lesson.sortOrder = sortOrder;
        });
        await route.fulfill({ status: 204 });
        return;
      }
      if (
        pathname === "/admin/programs/prog-ce/exams" &&
        request.method() === "POST"
      ) {
        createdExamPayload = request.postDataJSON() as Record<
          string,
          unknown
        >;
        await route.fulfill({
          status: 201,
          contentType: "application/json",
          body: JSON.stringify({
            id: "exam-new-1",
            title: createdExamPayload.title,
            examType: "mock_board",
            isPublished: true,
            xpAward: createdExamPayload.xpAward,
          }),
        });
        return;
      }
      if (
        pathname === "/admin/exams/exam-config-1/xp-award" &&
        request.method() === "PATCH"
      ) {
        updatedExamXpAward = (
          request.postDataJSON() as { xpAward: number }
        ).xpAward;
        examXpAward = updatedExamXpAward;
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            id: "exam-config-1",
            title: "CE Evaluation 1",
            examType: "evaluation",
            isPublished: true,
            xpAward: examXpAward,
          }),
        });
        return;
      }

      const data =
        pathname === "/auth/me"
          ? {
              id: "admin-1",
              email: "admin@lisensyado.ph",
              fullName: "Admin User",
              nickname: null,
              role: "admin",
              targetExamDate: null,
              avatarUrl: null,
            }
          : pathname === "/auth/portal-access"
            ? {
                capabilities: [
                  "content.view",
                  "content.manage",
                  "leaderboards.view",
                  "exams.manage_classifications",
                  "exams.manage_mock_boards",
                ],
                staffRoles: [],
              }
            : pathname === "/admin/staff-roles/capabilities"
              ? [
                  {
                    key: "content.view",
                    name: "View review materials",
                    description: "View content authoring data.",
                    group: "Programs and content",
                    href: "/admin/content",
                    navigationLabel: "Review Materials",
                  },
                  {
                    key: "leaderboards.view",
                    name: "View leaderboard settings",
                    description: "View leaderboard settings.",
                    group: "Leaderboards",
                    href: "/admin/leaderboards",
                    navigationLabel: "Leaderboards",
                  },
                ]
              : pathname === "/programs"
              ? [
                  {
                    id: "prog-ce",
                    code: "CE",
                    name: "Civil Engineering",
                    description: "CE Review",
                    subjects: [],
                  },
                ]
              : pathname === "/content/programs/prog-ce/authoring"
                ? {
                    subjects: [
                      {
                        id: "sub-1",
                        parentId: null,
                        code: "MSTE",
                        name: "Mathematics",
                        description: "Math",
                        sortOrder: 0,
                      },
                    ],
                    lessons: [...authoringLessons].sort(
                      (left, right) => left.sortOrder - right.sortOrder,
                    ),
                    questions: [
                      {
                        id: "11111111-1111-4111-8111-111111111111",
                        subjectId: "sub-1",
                        subjectCode: "MSTE",
                        type: "mcq",
                        prompt: "Find the area bounded by y = sin x and y = cos x.",
                        choices: ["A. 3.009", "B. 2.828"],
                        answerKey: "B. 2.828",
                        explanation: "2 sqrt(2)",
                        isFreePreview: false,
                      },
                    ],
                    flashcards: [],
                  }
                : pathname === "/admin/programs/prog-ce/leaderboard-management"
                  ? {
                      currentSeason: null,
                      exams: [
                        {
                          id: "exam-config-1",
                          title: "CE Evaluation 1",
                          examType: "evaluation",
                          isPublished: true,
                          xpAward: examXpAward,
                        },
                      ],
                    }
                  : [];
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    });

    await page.goto("/admin/content");
    await page.getByRole("button", { name: /MSTE Mathematics/ }).click();
    const routeLoading = page.getByRole("status", {
      name: "Loading Lisensyado",
    });
    await expect(routeLoading).toBeVisible();
    await expect(routeLoading).toHaveCount(0);
    const calculusCard = page
      .getByRole("button", { name: /Integral Calculus 1/ })
      .first();
    const calculusDragHandle = page.getByRole("button", {
      name: "Drag Integral Calculus 1 lesson",
    });
    const differentialCard = page
      .getByRole("button", { name: /Differential Equations/ })
      .first();
    await expect(calculusCard).toBeVisible();
    await expect(calculusDragHandle).toBeVisible();
    await expect(differentialCard).toBeVisible();
    await calculusCard.click();
    const popup = page.getByRole("dialog", { name: "Integral Calculus 1" });
    await expect(
      popup.getByRole("button", { name: "View preview" }),
    ).toBeVisible();
    await expect(
      popup.getByRole("button", { name: "Edit content" }),
    ).toBeVisible();
    await expect(
      popup.getByRole("button", { name: "Edit metadata" }),
    ).toBeVisible();
    await expect(
      popup.getByRole("button", { name: "Move to Topic" }),
    ).toBeVisible();
    await expect(
      popup.getByRole("button", { name: "Delete lesson" }),
    ).toBeVisible();
    await popup.getByRole("button", { name: "Close" }).click();
    const sourceHandle = await calculusDragHandle.elementHandle();
    const targetCard = await differentialCard.elementHandle();
    if (!sourceHandle || !targetCard) {
      throw new Error("Lesson cards must be available for drag reordering.");
    }
    await page.evaluate(
      ({ source, target, targetY }) => {
        const dataTransfer = new DataTransfer();
        source.dispatchEvent(
          new DragEvent("dragstart", { bubbles: true, dataTransfer }),
        );
        target.dispatchEvent(
          new DragEvent("dragover", {
            bubbles: true,
            cancelable: true,
            clientY: targetY,
            dataTransfer,
          }),
        );
        target.dispatchEvent(
          new DragEvent("drop", {
            bubbles: true,
            cancelable: true,
            clientY: targetY,
            dataTransfer,
          }),
        );
        source.dispatchEvent(
          new DragEvent("dragend", { bubbles: true, dataTransfer }),
        );
      },
      {
        source: sourceHandle,
        target: targetCard,
        targetY: 1_000_000,
      },
    );
    await expect.poll(() => submittedLessonOrder).toEqual([
      "lesson-diff",
      "lesson-calc",
    ]);
    const lessonCardLabels = await page
      .getByRole("region", { name: "Programs" })
      .getByRole("button")
      .allTextContents();
    expect(
      lessonCardLabels.findIndex((label) =>
        label.includes("Differential Equations"),
      ),
    ).toBeLessThan(
      lessonCardLabels.findIndex((label) =>
        label.includes("Integral Calculus 1"),
      ),
    );

    await page.goto("/admin/leaderboards");
    const examXpInput = page.getByLabel("XP award for CE Evaluation 1");
    await expect(examXpInput).toHaveValue("50");
    await examXpInput.fill("120");
    await page.getByRole("button", { name: "Save XP award" }).click();
    await expect(examXpInput).toHaveValue("120");
    expect(updatedExamXpAward).toBe(120);

    await page.getByLabel("Exam title").fill("CE Mock Board 1");
    await page.getByLabel("XP award", { exact: true }).fill("75");
    await page
      .getByLabel(/Find the area bounded by y = sin x/i)
      .check();
    await page
      .getByRole("button", { name: "Create Mock Board Exam" })
      .click();
    await expect(
      page.getByText('Created exam "CE Mock Board 1".', { exact: true }),
    ).toBeVisible();
    expect(createdExamPayload).toMatchObject({
      title: "CE Mock Board 1",
      examType: "mock_board",
      xpAward: 75,
      questionIds: ["11111111-1111-4111-8111-111111111111"],
    });
  });

  test("Practice topic lesson dialog fits a mobile viewport", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const lessonTitle =
      "Civil Engineering MSTC — Definition of Terms & Past Board Exam Concepts (2011–2023)";

    await page.route("http://localhost:4000/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      const data =
        pathname === "/auth/me"
          ? {
              id: "reviewee-mobile",
              email: "reviewee@example.test",
              fullName: "Mobile Reviewee",
              nickname: null,
              role: "reviewee",
            }
          : pathname === "/auth/portal-access"
            ? { capabilities: [], staffRoles: [] }
            : pathname === "/programs/registrations"
              ? [
                  {
                    programId: "program-mobile",
                    code: "CE",
                    name: "Civil Engineering",
                  },
                ]
              : pathname ===
                  "/learning/programs/program-mobile/overview"
                ? {
                    topics: [
                      {
                        id: "topic-mste",
                        parentId: null,
                        code: "MSTE",
                        name: "Mathematics, Surveying, and Transportation Engineering",
                        description: "",
                        sortOrder: 0,
                        children: [
                          {
                            id: "topic-terms",
                            parentId: "topic-mste",
                            code: "TERMS",
                            name: "TERMS",
                            description: "",
                            sortOrder: 0,
                            children: [],
                          },
                        ],
                      },
                    ],
                    lessons: [
                      {
                        id: "lesson-terms",
                        subjectId: "topic-terms",
                        subjectCode: "TERMS",
                        title: lessonTitle,
                        summary: "",
                        bodyMarkdown: "",
                        isFreePreview: true,
                        locked: false,
                        completed: false,
                        materials: [],
                      },
                    ],
                    practiceQuestions: [
                      {
                        id: "question-terms",
                        subjectId: "topic-terms",
                        subjectCode: "TERMS",
                        sourceLessonId: "lesson-terms",
                        lessonTitle,
                        type: "mcq",
                        prompt: "Choose a term.",
                        diagramSvg: null,
                        tags: [],
                        choices: ["A. Example", "B. Example two"],
                        answerKey: "A. Example",
                        explanation: "Example.",
                        isFreePreview: true,
                      },
                    ],
                    flashcards: [],
                  }
                : [];

      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    });

    await page.goto("/practice");
    await page
      .getByRole("button", { name: /MSTE Mathematics, Surveying/ })
      .click();
    const parentDialog = page.getByRole("dialog", {
      name: /MSTE · Mathematics, Surveying/,
    });
    await expect(parentDialog).toBeVisible();
    await parentDialog.getByRole("button", { name: /TERMS/ }).click();
    const dialog = page.getByRole("dialog", { name: "TERMS · TERMS" });
    await expect(dialog).toBeVisible();
    const widths = await dialog.evaluate((element) => ({
      clientWidth: element.clientWidth,
      scrollWidth: element.scrollWidth,
    }));
    expect(widths.scrollWidth).toBeLessThanOrEqual(widths.clientWidth + 1);
  });

  test("flashcards empty state prompts to activate on lessons and practice center supports cards, past board filter, random and timed practice", async ({
    page,
  }) => {
    const questions = [
      {
        id: "q-board",
        subjectId: "sub-mste",
        subjectCode: "MSTE",
        sourceLessonId: "lesson-1",
        lessonTitle: "Integral Calculus 1",
        type: "mcq",
        prompt: "[Past CE Board Exam: Nov 2019] Area under curve?",
        diagramSvg: null,
        difficulty: "medium",
        tags: ["Past Board Exam", "CE Board - Nov 2019"],
        choices: ["A. 1.000", "B. 2.828"],
      },
      {
        id: "q-regular",
        subjectId: "sub-mste",
        subjectCode: "MSTE",
        sourceLessonId: "lesson-1",
        lessonTitle: "Integral Calculus 1",
        type: "mcq",
        prompt: "Derivative of sin x?",
        diagramSvg: null,
        difficulty: "medium",
        tags: [],
        choices: ["A. cos x", "B. -cos x"],
      },
    ];
    const savedAnswers: Record<string, string> = {};
    let activeExpiresAt = "";
    let attemptStarted = false;
    let attemptSubmitted = false;
    let attemptQuestions = questions;
    let lastGeneratedQuestionCount = 0;
    const makeAttempt = () => {
      const correctCount = attemptQuestions.filter(
        (question) =>
          savedAnswers[question.id] ===
          (question.id === "q-board" ? "B. 2.828" : "A. cos x"),
      ).length;
      return {
        id: "attempt-1",
        programId: "prog-ce",
        sourceType: "random",
        sourceId: "prog-ce",
        sourceTitle: "Random Practice (1 question)",
        requestedQuestionCount: attemptQuestions.length,
        questionCount: attemptQuestions.length,
        status: attemptSubmitted ? "submitted" : "in_progress",
        correctCount: attemptSubmitted ? correctCount : null,
        scorePercentage: attemptSubmitted
          ? Math.round((correctCount / attemptQuestions.length) * 100)
          : null,
        timed: true,
        durationSeconds: 360,
        expiresAt: activeExpiresAt,
        startedAt: new Date().toISOString(),
        submittedAt: attemptSubmitted ? new Date().toISOString() : null,
        questions: attemptQuestions.map((question) => ({
          questionId: question.id,
          subjectCode: question.subjectCode,
          type: question.type,
          prompt: question.prompt,
          diagramSvg: question.diagramSvg,
          choices: question.choices,
          selectedAnswer: savedAnswers[question.id] ?? null,
          ...(attemptSubmitted
            ? {
                isCorrect:
                  savedAnswers[question.id] ===
                  (question.id === "q-board" ? "B. 2.828" : "A. cos x"),
                correctAnswer:
                  question.id === "q-board" ? "B. 2.828" : "A. cos x",
                explanation: "Area is 2 sqrt(2).",
                detailedSolution: null,
              }
            : {}),
        })),
      };
    };

    await page.route("http://localhost:4000/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      const method = route.request().method();
      if (pathname === "/learning/practice/attempts" && method === "GET") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(
            attemptStarted
              ? [
                  {
                    id: "attempt-1",
                    sourceTitle: "Random Practice (1 question)",
                    questionCount: attemptQuestions.length,
                    status: attemptSubmitted ? "submitted" : "in_progress",
                    correctCount: attemptSubmitted ? 1 : null,
                    scorePercentage: attemptSubmitted ? 100 : null,
                    timed: true,
                    expiresAt: activeExpiresAt,
                    startedAt: new Date().toISOString(),
                    submittedAt: attemptSubmitted
                      ? new Date().toISOString()
                      : null,
                  },
                ]
              : [],
          ),
        });
        return;
      }
      if (pathname === "/learning/practice/attempts" && method === "POST") {
        const body = route.request().postDataJSON();
        lastGeneratedQuestionCount = body.questionCount;
        attemptStarted = true;
        attemptQuestions = questions.filter((question) =>
          body.questionIds.includes(question.id),
        );
        activeExpiresAt = new Date(
          Date.now() + body.durationSeconds * 1000,
        ).toISOString();
        await route.fulfill({
          status: 201,
          contentType: "application/json",
          body: JSON.stringify(makeAttempt()),
        });
        return;
      }
      if (
        pathname === "/learning/practice/attempts/attempt-1" &&
        method === "GET"
      ) {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(makeAttempt()),
        });
        return;
      }
      if (
        pathname === "/learning/practice/attempts/attempt-1/answers" &&
        method === "PUT"
      ) {
        const { questionId, answer } = route.request().postDataJSON();
        savedAnswers[questionId] = answer;
        await route.fulfill({ status: 204 });
        return;
      }
      if (
        pathname === "/learning/practice/attempts/attempt-1/submit" &&
        method === "POST"
      ) {
        const { answers } = route.request().postDataJSON();
        for (const { questionId, answer } of answers) {
          savedAnswers[questionId] = answer;
        }
        attemptSubmitted = true;
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(makeAttempt()),
        });
        return;
      }
      if (pathname === "/learning/practice/check") {
        const body = route.request().postDataJSON() as {
          questionId: string;
          answer: string;
        };
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            correct: body.answer === "B. 2.828",
            correctAnswer: "B. 2.828",
            explanation: "Area is 2 sqrt(2).",
          }),
        });
        return;
      }

      const data =
        pathname === "/auth/me"
          ? {
              id: "rev-1",
              email: "rev@lisensyado.ph",
              fullName: "Reviewee User",
              nickname: null,
              role: "reviewee",
              targetExamDate: "2027-04-20",
              avatarUrl: null,
            }
          : pathname === "/auth/portal-access"
            ? { capabilities: [], staffRoles: [] }
            : pathname === "/programs/registrations"
              ? [
                  {
                    programId: "prog-ce",
                    code: "CE",
                    name: "Civil Engineering",
                  },
                ]
              : pathname === "/learning/programs/prog-ce/overview"
                ? {
                    topics: [
                      {
                        id: "sub-mste",
                        parentId: null,
                        code: "MSTE",
                        name: "Mathematics",
                        description: "Math",
                        sortOrder: 0,
                        children: [],
                      },
                    ],
                    lessons: [
                      {
                        id: "lesson-1",
                        subjectId: "sub-mste",
                        subjectCode: "MSTE",
                        title: "Integral Calculus 1",
                        summary: "Areas",
                        bodyMarkdown: "",
                        isFreePreview: true,
                        locked: false,
                        completed: false,
                        materials: [],
                      },
                    ],
                    practiceQuestions: questions,
                    flashcards: [],
                  }
                : [];
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    });

    await page.goto("/flash-cards");
    const dialog = page.getByRole("dialog", {
      name: "Activate flashcards on lessons",
    });
    await expect(dialog).toBeVisible();
    await expect(
      dialog.getByRole("link", { name: /Continue to materials/i }),
    ).toHaveAttribute("href", "/modules");

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/practice");
    await expect(
      page.getByRole("navigation", { name: "Practice topic breadcrumb" }),
    ).toHaveCount(0);
    await page.getByRole("button", { name: /MSTE Mathematics/ }).click();
    const topicDialog = page.getByRole("dialog", {
      name: "MSTE · Mathematics",
    });
    await expect(topicDialog.getByText("Integral Calculus 1")).toBeVisible();
    await topicDialog
      .getByRole("checkbox", { name: /Step 1 · MSTE Integral Calculus 1/ })
      .check();
    await topicDialog
      .getByLabel("Custom question count for Integral Calculus 1")
      .fill("1");
    await topicDialog.getByRole("button", { name: "Close" }).click();
    await expect(topicDialog).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: /Generate Random Practice \(1\)/i }),
    ).toBeVisible();

    await page.goto("/practice?lessonId=lesson-1");
    const filteredQuestionCount = page.getByLabel(
      "Custom question count for Integral Calculus 1",
    );
    await expect(filteredQuestionCount).toBeVisible();
    await filteredQuestionCount.fill("1");
    await expect(
      page.getByRole("button", { name: /Generate Random Practice \(1\)/i }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: /Generate Random Practice \(1\)/i })
      .click();
    const filteredModeDialog = page.getByRole("dialog", {
      name: "Choose practice mode",
    });
    await filteredModeDialog
      .getByRole("radio", { name: /Timed practice \(Board Exam mode\)/i })
      .check();
    await filteredModeDialog
      .getByRole("button", { name: "Start timed practice" })
      .click();
    await expect(
      page.getByRole("heading", { name: "Random Practice (1 question)" }),
    ).toBeVisible();
    expect(lastGeneratedQuestionCount).toBe(1);
    attemptStarted = false;
    attemptSubmitted = false;
    attemptQuestions = questions;
    activeExpiresAt = "";
    await page.setViewportSize({ width: 837, height: 844 });
    await page.goto("/practice");
    await page.getByRole("button", { name: /MSTE Mathematics/ }).click();
    await expect(topicDialog).toBeVisible();
    await topicDialog
      .getByRole("checkbox", { name: /Step 1 · MSTE Integral Calculus 1/ })
      .check();
    await topicDialog
      .getByLabel("Custom question count for Integral Calculus 1")
      .fill("1");
    await topicDialog.getByRole("button", { name: "Close" }).click();

    await expect(
      page.getByRole("heading", { name: "Practice Center" }),
    ).toHaveCount(0);
    const randomPracticeRegion = page.getByRole("region", {
      name: "Random practice generator",
    });
    const questionSourceFilter = randomPracticeRegion.getByRole("group", {
      name: "Filter question source",
    });
    await expect(questionSourceFilter).toBeVisible();
    const clearButton = randomPracticeRegion.getByRole("button", {
      name: "Clear",
      exact: true,
    });
    const filterBox = await questionSourceFilter.boundingBox();
    const clearBox = await clearButton.boundingBox();
    expect(filterBox?.y).toBeLessThan(
      (clearBox?.y ?? 0) + (clearBox?.height ?? 0),
    );
    expect((filterBox?.y ?? 0) + (filterBox?.height ?? 0)).toBeGreaterThan(
      clearBox?.y ?? 0,
    );
    expect(filterBox?.x).toBeGreaterThan(
      (clearBox?.x ?? 0) + (clearBox?.width ?? 0),
    );
    await page
      .getByRole("button", { name: /Past Board Exams Only/i })
      .click();
    await expect(
      page.getByRole("button", {
        name: /Generate Random Practice \(1\)/i,
      }),
    ).toBeVisible();

    await page.locator("main").evaluate((main) => {
      main.style.minHeight = "1800px";
    });
    await page.evaluate(() => window.scrollTo(0, 600));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    await page
      .getByRole("button", { name: /Generate Random Practice/i })
      .click();
    const modeDialog = page.getByRole("dialog", {
      name: "Choose practice mode",
    });
    await expect(modeDialog).toBeVisible();
    const dialogBox = await modeDialog.boundingBox();
    const viewport = page.viewportSize();
    if (!dialogBox || !viewport) {
      throw new Error("Expected the practice dialog and viewport to be measurable.");
    }
    expect(
      Math.abs(dialogBox.y + dialogBox.height / 2 - viewport.height / 2),
    ).toBeLessThan(24);
    await modeDialog
      .getByRole("radio", { name: /Timed practice \(Board Exam mode\)/i })
      .check();
    const timerInput = modeDialog.getByLabel("Timer (HH:MM:SS)");
    await expect(timerInput).toHaveValue("00:04:00");
    await timerInput.fill("00:06:00");
    await modeDialog
      .getByRole("button", { name: "Start timed practice" })
      .click();

    await expect(page.getByText(/^Time left: 00:0[56]:\d\d$/)).toBeVisible();
    await page.getByRole("button", { name: "B. 2.828" }).click();
    await page.getByRole("button", { name: "Finish & Score" }).click();
    await expect(page.getByRole("status")).toContainText(
      "Timed Practice Score: 1 / 1 (100%)",
    );
  });

  test("leaderboards, personalized study planner, and detailed solutions work together", async ({
    page,
  }) => {
    let plannerGenerated = false;
    let submitted = false;
    const scheduledDate = new Date().toLocaleDateString("en-CA", {
      timeZone: "Asia/Manila",
    });
    await page.route("http://localhost:4000/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      if (pathname === "/learning/practice/attempts/diagnostic/submit") submitted = true;
      if (pathname === "/learning/practice/diagnostics/latest" ||
          pathname === "/learning/practice/attempts/diagnostic/submit") {
        return route.fulfill({ json: {
          id: "diagnostic",
          status: submitted ? "submitted" : "in_progress",
          questionCount: 1,
          questions: [{ questionId: "q", type: "mcq", choices: ["A", "B"],
            subjectCode: "ST", prompt: "Select a response", isCorrect: false }],
        } });
      }
      if (pathname === "/progress/programs/prog-ce/xp") {
        return route.fulfill({ json: {
          seasonId: "season", total: 240, lesson: 20, checkin: 15, flashcard: 5,
          perCorrect: 5, lessonIds: [], flashcardIds: [], exams: [], checkedToday: false,
        } });
      }
      if (pathname === "/planner/programs/prog-ce/schedule") {
        return route.fulfill({ json: plannerGenerated ? [{
          id: "plan-1", subjectCode: "ST", title: "Study Lesson: Beam Shear & Moment",
          itemType: "lesson", scheduledDate, targetMinutes: 60, completedAt: null,
          isAutoGenerated: true,
        }] : [] });
      }
      if (pathname === "/planner/programs/prog-ce/setup") {
        plannerGenerated = true;
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            programId: "prog-ce",
            programCode: "CE",
            programName: "Civil Engineering",
            boardExamDate: "2027-04-20",
            daysUntilExam: 125,
            streakCount: 3,
            consistencyPctLast7Days: 43,
            weeklyMinutesLogged: 90,
            weeklyMinutesTarget: 180,
            weeklyCompletionPct: 50,
            weakTopics: [
              {
                subjectCode: "ST",
                subjectName: "Structural Engineering",
                masteryPct: 28,
                lessonsCompleted: 1,
                lessonsTotal: 5,
                examAccuracyPct: 60,
                priority: "high",
                reason: "Low mastery (28%) — prioritize lessons.",
              },
            ],
            subjectTargets: [
              {
                subjectCode: "ST",
                subjectName: "Structural Engineering",
                weeklyTargetMinutes: 180,
                targetMasteryPct: 80,
                loggedMinutesThisWeek: 90,
                masteryPct: 28,
              },
            ],
            schedule: [
              {
                id: "plan-1",
                subjectCode: "ST",
                title: "Study Lesson: Beam Shear & Moment",
                itemType: "lesson",
                scheduledDate: "2026-12-16",
                targetMinutes: 60,
                completedAt: null,
                isAutoGenerated: true,
              },
            ],
            recentSessions: [],
            recommendations: [
              "Prioritize ST (Structural Engineering) — current mastery is 28%.",
            ],
          }),
        });
        return;
      }

      const data =
        pathname === "/auth/me"
          ? {
              id: "rev-1",
              email: "rev@lisensyado.ph",
              fullName: "Reviewee User",
              nickname: null,
              role: "reviewee",
              targetExamDate: "2027-04-20",
              avatarUrl: null,
            }
          : pathname === "/auth/portal-access"
            ? { capabilities: [], staffRoles: [] }
            : pathname === "/programs/registrations"
              ? [
                  {
                    programId: "prog-ce",
                    code: "CE",
                    name: "Civil Engineering",
                  },
                ]
              : pathname === "/learning/programs/prog-ce/overview"
                ? {
                    topics: [],
                    lessons: [],
                    practiceQuestions: [],
                    flashcards: [],
                  }
                : pathname ===
                    "/progress/programs/prog-ce/leaderboards/current"
                  ? {
                      programId: "prog-ce",
                      programCode: "CE",
                      programName: "Civil Engineering",
                      period: "weekly",
                      scope: "global",
                      subjectCode: null,
                      subjects: ["MSTE", "ST"],
                      currentSeason: {
                        id: "s1",
                        boardExamDate: "2027-04-20",
                        startsAt: "2026-12-01T00:00:00Z",
                        endsAt: null,
                      },
                      personalSummary: {
                        totalParticipants: 12,
                        xpRank: 2,
                        xpValue: 240,
                        averageScoreRank: 1,
                        averageScoreValue: 88,
                        readinessRank: 2,
                        readinessValue: 72,
                        examActivityRank: 1,
                        examActivityValue: 3,
                        flaggedAttemptsExcluded: 1,
                      },
                      fairPlayRules: [
                        "Only submitted Mock Board and Evaluation exam attempts count toward exam rankings.",
                      ],
                      xp: [
                        {
                          rank: 1,
                          displayName: "Top Reviewee",
                          avatarUrl: null,
                          value: 310,
                          isCurrentUser: false,
                        },
                        {
                          rank: 2,
                          displayName: "Reviewee User",
                          avatarUrl: null,
                          value: 240,
                          isCurrentUser: true,
                        },
                      ],
                      averageExamScore: [],
                      readiness: [],
                      examActivity: [],
                    }
                  : pathname === "/planner/programs/prog-ce"
                    ? {
                        programId: "prog-ce",
                        programCode: "CE",
                        programName: "Civil Engineering",
                        boardExamDate: "2027-04-20",
                        daysUntilExam: 125,
                        streakCount: 3,
                        consistencyPctLast7Days: 43,
                        weeklyMinutesLogged: 90,
                        weeklyMinutesTarget: 180,
                        weeklyCompletionPct: 50,
                        weakTopics: [
                          {
                            subjectCode: "ST",
                            subjectName: "Structural Engineering",
                            masteryPct: 28,
                            lessonsCompleted: 1,
                            lessonsTotal: 5,
                            examAccuracyPct: 60,
                            priority: "high",
                            reason: "Low mastery (28%) — prioritize lessons.",
                          },
                        ],
                        subjectTargets: [
                          {
                            subjectCode: "ST",
                            subjectName: "Structural Engineering",
                            weeklyTargetMinutes: 180,
                            targetMasteryPct: 80,
                            loggedMinutesThisWeek: 90,
                            masteryPct: 28,
                          },
                        ],
                        schedule: plannerGenerated
                          ? [
                              {
                                id: "plan-1",
                                subjectCode: "ST",
                                title: "Study Lesson: Beam Shear & Moment",
                                itemType: "lesson",
                                scheduledDate: "2026-12-16",
                                targetMinutes: 60,
                                completedAt: null,
                                isAutoGenerated: true,
                              },
                            ]
                          : [],
                        recentSessions: [],
                        recommendations: [
                          "Prioritize ST (Structural Engineering) — current mastery is 28%.",
                        ],
                      }
                    : [];
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    });

    await page.goto("/leaderboards");
    await expect(
      page.getByRole("heading", { name: "Leaderboards" }),
    ).toBeVisible();
    await expect(page.getByText("#2").first()).toBeVisible();
    await expect(page.getByText("240 XP earned")).toBeVisible();
    await expect(
      page.getByText(/1 invalid attempt filtered/i),
    ).toBeVisible();

    await page.goto("/planner");
    await page
      .getByRole("button", { name: "Submit with Skipped Questions" })
      .click();
    await expect(page.getByText(/0% · High/)).toBeVisible();
    const task = page.getByRole("article").filter({ hasText: "Beam Shear & Moment" });
    await expect(task.getByText(/10 XP for completion .*20 XP total for 100% mastery/)).toBeVisible();
  });

  test("guided Subjects & Lessons displays estimated learning time and step-by-step navigation", async ({
    page,
  }) => {
    await page.route("http://localhost:4000/**", async (route) => {
      const { pathname } = new URL(route.request().url());

      const data =
        pathname === "/auth/me"
          ? {
              id: "user-guided-1",
              email: "guided@lisensyado.ph",
              fullName: "Guided Reviewee",
              nickname: null,
              role: "reviewee",
              avatarUrl: null,
            }
          : pathname === "/auth/portal-access"
            ? { capabilities: [], staffRoles: [] }
            : pathname === "/programs/registrations"
              ? [
                  {
                    programId: "prog-ce",
                    code: "CE",
                    name: "Civil Engineering",
                  },
                ]
              : pathname === "/learning/programs/prog-ce/overview"
                ? {
                    topics: [
                      {
                        id: "sub-mste",
                        parentId: null,
                        code: "MSTE",
                        name: "Mathematics & Surveying",
                        description: "Core math and surveying principles.",
                        sortOrder: 0,
                        children: [],
                      },
                    ],
                    lessons: [
                      {
                        id: "les-1",
                        subjectId: "sub-mste",
                        subjectCode: "MSTE",
                        title: "Integral Calculus Foundations",
                        summary: "Antiderivatives and definite integrals.",
                        bodyMarkdown: "Review integration rules first.",
                        isFreePreview: true,
                        estimatedMinutes: 25,
                        locked: false,
                        completed: true,
                        materials: [],
                      },
                      {
                        id: "les-2",
                        subjectId: "sub-mste",
                        subjectCode: "MSTE",
                        title: "Differential Equations",
                        summary: "First-order separable equations.",
                        bodyMarkdown: "Solve dy/dx = ky step by step.",
                        isFreePreview: true,
                        estimatedMinutes: 35,
                        locked: false,
                        completed: false,
                        materials: [],
                      },
                    ],
                    practiceQuestions: [],
                    flashcards: [],
                  }
                : pathname.startsWith("/learning/lessons/")
                  ? {
                      blocks: [],
                      version: 1,
                    }
                  : null;

      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(data ?? {}),
      });
    });

    await page.goto("/modules");
    await expect(
      page.getByRole("heading", { name: "Subjects & Lessons" }),
    ).toBeVisible();
    await expect(page.getByText("1/2 lessons completed")).toBeVisible();
    await expect(page.getByText("~35 min remaining · 1h total")).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Differential Equations" }),
    ).toBeVisible();

    await page
      .getByRole("button", { name: "Continue Guided Lesson →" })
      .click();
    await expect(
      page.getByText(/MSTE · Free Preview · ~35 min estimated/),
    ).toBeVisible();
    await expect(
      page.getByRole("button", {
        name: /← Previous: Integral Calculus Foundations/,
      }),
    ).toBeVisible();
  });
});

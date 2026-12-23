import { expect, test } from "@playwright/test";

test("Question Bank shows root Topics and readable diagrams in dark mode", async ({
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
    ],
    lessons: [],
    practiceQuestions: [
      {
        id: "question-beams",
        subjectId: "topic-beams",
        subjectCode: "BM",
        sourceLessonId: null,
        lessonTitle: null,
        type: "mcq",
        prompt: "Beam child question",
        diagramSvg:
          '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="120" viewBox="0 0 240 120"><line x1="10" y1="60" x2="230" y2="60" stroke="#111" stroke-width="4"/></svg>',
        difficulty: "easy",
        tags: [],
        choices: ["A", "B"],
        groupId: null,
        groupOrder: null,
        group: null,
      },
      {
        id: "question-trusses",
        subjectId: "topic-trusses",
        subjectCode: "TR",
        sourceLessonId: null,
        lessonTitle: null,
        type: "mcq",
        prompt: "Truss child question",
        diagramSvg: null,
        difficulty: "easy",
        tags: [],
        choices: ["A", "B"],
        groupId: null,
        groupOrder: null,
        group: null,
      },
    ],
    flashcards: [],
    recentTrail: [],
    unreadNotificationsCount: 0,
  };

  await page.route("http://localhost:4000/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    let body: unknown = [];

    if (pathname === "/auth/me") {
      body = {
        id: "reviewee-1",
        email: "reviewee@example.test",
        fullName: "Reviewee",
        nickname: "Reviewee",
        role: "reviewee",
        targetExamDate: null,
        avatarUrl: null,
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
    }

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(body),
    });
  });

  const overviewLoaded = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname ===
      "/learning/programs/program-1/overview",
  );
  await page.goto("/question-bank");
  await overviewLoaded;
  await page.evaluate(() => document.documentElement.classList.add("dark"));

  const diagram = page.locator("div.rounded-xl > svg").first();
  await expect(diagram).toBeVisible();
  const diagramContrast = await diagram.evaluate((svg) => {
    const stroke = svg.querySelector("[stroke]");
    const background = svg.parentElement;
    if (!stroke || !background) {
      throw new Error("Question diagram stroke or background is missing");
    }

    const luminance = (color: string) => {
      const channels = color.match(/\d+/g)?.slice(0, 3).map(Number);
      if (!channels || channels.length !== 3) {
        throw new Error(`Unsupported computed color: ${color}`);
      }
      const [red, green, blue] = channels.map((channel) => {
        const value = channel / 255;
        return value <= 0.04045
          ? value / 12.92
          : ((value + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    };
    const strokeLuminance = luminance(getComputedStyle(stroke).stroke);
    const backgroundLuminance = luminance(
      getComputedStyle(background).backgroundColor,
    );
    const [lighter, darker] = [
      strokeLuminance,
      backgroundLuminance,
    ].sort((a, b) => b - a);
    return (lighter + 0.05) / (darker + 0.05);
  });
  expect(diagramContrast).toBeGreaterThanOrEqual(3);

  const rootTopicFilter = page.getByRole("button", {
    name: "STR",
    exact: true,
  });
  await expect(rootTopicFilter).toBeVisible();
  await expect(
    page.getByRole("button", { name: "BM", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "TR", exact: true }),
  ).toHaveCount(0);
  await expect(page.getByText(/#1 · STR · MCQ/)).toBeVisible();
  await expect(page.getByText(/· BM ·|· TR ·/)).toHaveCount(0);

  await rootTopicFilter.click();
  await expect(page.getByText("Beam child question")).toBeVisible();
  await expect(page.getByText("Truss child question")).toBeVisible();
});

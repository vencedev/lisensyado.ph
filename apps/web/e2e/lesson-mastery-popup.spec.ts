import { expect, test } from "@playwright/test";

test("lesson mastery practice opens in a popup and can be closed", async ({
  page,
}) => {
  const practiceQuestions = [
    {
      id: "practice-question-1",
      type: "mcq",
      difficulty: "easy",
      prompt: "What is the area of a 2 by 3 rectangle?",
      diagramSvg: null,
      choices: ["A. 5", "B. 6", "C. 8", "D. 9"],
    },
  ];

  const overview = {
    topics: [
      {
        id: "topic-1",
        parentId: null,
        code: "TOP",
        name: "Sample Topic",
        description: "",
        sortOrder: 0,
        children: [],
      },
    ],
    lessons: [
      {
        id: "lesson-1",
        subjectId: "topic-1",
        subjectCode: "TOP",
        title: "Lesson One",
        summary: "First lesson",
        bodyMarkdown: "Lesson one content",
        isFreePreview: true,
        estimatedMinutes: 10,
        practiceAttemptsCount: 0,
        practiceBestPercentage: 0,
        practicePerfected: false,
        practiceQuestionCount: 1,
        locked: false,
        completed: false,
        materials: [],
      },
    ],
    practiceQuestions: [],
    flashcards: [],
    recentTrail: [],
    unreadNotificationsCount: 0,
  };

  await page.route("http://localhost:4000/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    const body =
      pathname === "/auth/me"
        ? {
            id: "reviewee-1",
            email: "reviewee@example.test",
            fullName: "Test Reviewee",
            nickname: null,
            role: "reviewee",
            targetExamDate: "2027-04-20",
          }
        : pathname === "/auth/portal-access"
          ? { capabilities: [], staffRoles: [] }
          : pathname === "/programs/registrations"
            ? [
                {
                  programId: "program-1",
                  code: "CE",
                  name: "Civil Engineering",
                },
              ]
            : pathname === "/learning/programs/program-1/overview"
              ? overview
              : pathname === "/learning/lessons/lesson-1/practice"
                ? {
                    lessonId: "lesson-1",
                    lessonTitle: "Lesson One",
                    subjectCode: "TOP",
                    questions: practiceQuestions,
                    progress: {
                      attemptsCount: 0,
                      bestScore: 0,
                      totalQuestions: 1,
                      bestPercentage: 0,
                      perfected: false,
                    },
                  }
                : pathname === "/learning/lessons/lesson-1/document"
                  ? { title: "Lesson One", blocks: [] }
                  : [];

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(body),
    });
  });

  await page.goto("/modules?lessonId=lesson-1");

  const summary = page.getByRole("region", {
    name: "Lesson practice problems summary",
  });
  await expect(summary).toContainText("Lesson Practice Problems (1)");
  await expect(summary.getByText("Best: 0%")).toBeVisible();
  await expect(
    page.getByText("What is the area of a 2 by 3 rectangle?", { exact: true }),
  ).toHaveCount(0);

  await summary.getByRole("button", { name: "Start mastery check" }).click();
  const dialog = page.getByRole("dialog", {
    name: "Lesson Practice Problems (1)",
  });
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByText("What is the area of a 2 by 3 rectangle?"),
  ).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Submit Practice Check" }),
  ).toBeVisible();

  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
  await expect(summary).toBeVisible();
});

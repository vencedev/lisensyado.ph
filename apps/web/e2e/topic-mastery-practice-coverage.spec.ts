import { expect, test } from "@playwright/test";

test("Topic Mastery shows average practice-set question coverage", async ({
  page,
}) => {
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
        locked: false,
        completed: true,
        practiceQuestionCount: 4,
        practiceAnsweredQuestionCount: 2,
        materials: [],
      },
      {
        id: "lesson-2",
        subjectId: "topic-1",
        subjectCode: "TOP",
        title: "Lesson Two",
        summary: "Second lesson",
        bodyMarkdown: "Lesson two content",
        isFreePreview: true,
        locked: false,
        completed: false,
        practiceQuestionCount: 2,
        practiceAnsweredQuestionCount: 0,
        materials: [],
      },
    ],
    practiceQuestions: [],
    flashcards: [],
    recentTrail: [],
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
              : pathname === "/exams/programs/program-1"
                ? { exams: [], recentAttempts: [] }
                : pathname === "/planner/programs/program-1/today"
                  ? { status: "empty", items: [] }
                  : [];

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(body),
    });
  });

  await page.goto("/");

  const masteryCard = page
    .locator("article")
    .filter({ has: page.getByText("Topic Mastery", { exact: true }) });
  await expect(
    masteryCard.getByText("25% of practice questions answered on average."),
  ).toBeVisible();
  await expect(masteryCard.getByText(/practice sets perfected/i)).toHaveCount(0);
});

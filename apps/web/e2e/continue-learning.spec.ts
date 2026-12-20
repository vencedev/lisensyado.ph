import { expect, test } from "@playwright/test";

test("Continue Learning reopens its target after returning to the dashboard", async ({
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
        bodyMarkdown: "Lesson one content\n\n".repeat(40),
        isFreePreview: true,
        locked: false,
        completed: true,
        materials: [],
      },
      {
        id: "lesson-2",
        subjectId: "topic-1",
        subjectCode: "TOP",
        title: "Lesson Two",
        summary: "Second lesson",
        bodyMarkdown: "Lesson two content\n\n".repeat(40),
        isFreePreview: true,
        locked: false,
        completed: false,
        materials: [],
      },
    ],
    practiceQuestions: [],
    flashcards: [],
    recentTrail: [
      {
        id: "trail-1",
        lessonId: "lesson-1",
        subjectCode: "TOP",
        lessonTitle: "Lesson One",
        eventType: "lesson_visit",
        title: "Lesson One",
        message: "Visited Lesson One",
        createdAt: "2026-12-19T00:00:00.000Z",
      },
    ],
  };

  await page.route("http://localhost:4000/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    const isCompletingLesson =
      route.request().method() === "POST" &&
      pathname === "/learning/lessons/lesson-1/complete";
    if (isCompletingLesson) overview.lessons[0].completed = true;
    const body = isCompletingLesson
      ? {}
      : pathname === "/auth/me"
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
                    : pathname.endsWith("/practice")
                      ? {
                          questions: [],
                          progress: {
                            attemptsCount: 0,
                            bestScore: 0,
                            totalQuestions: 0,
                            bestPercentage: 0,
                            perfected: false,
                          },
                        }
                      : pathname.endsWith("/document")
                        ? { title: "Lesson One", blocks: [] }
                    : [];

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(body),
    });
  });

  await page.goto("/");
  const continueLink = page.getByRole("link", { name: /Continue Learning/ });
  await expect(continueLink).toHaveAttribute(
    "href",
    "/modules?lessonId=lesson-1",
  );
  const continuePrayer = page.getByRole("button", {
    name: "Amen, Continue to Review →",
  });
  if (await continuePrayer.isVisible()) await continuePrayer.click();
  await continueLink.click();
  await expect(page).toHaveURL(/\/modules\?lessonId=lesson-1$/);
  await expect(
    page.locator("article").getByRole("heading", { name: "Lesson One" }),
  ).toBeVisible();

  overview.lessons[0].completed = false;
  await page.reload();
  await expect(
    page.getByRole("button", { name: /Complete & Next: Lesson Two/ }),
  ).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  const completionRequest = page.waitForRequest(
    (request) =>
      request.method() === "POST" &&
      request.url().endsWith("/learning/lessons/lesson-1/complete"),
  );
  await page
    .getByRole("button", { name: /Complete & Next: Lesson Two/ })
    .click();
  await completionRequest;
  await expect(
    page.locator("article").getByRole("heading", { name: "Lesson Two" }),
  ).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await page.getByRole("button", { name: /Previous: Lesson One/ }).click();
  await expect(page.getByRole("button", { name: "Completed" })).toBeVisible();

  await page.getByRole("button", { name: "Back to Sample Topic" }).click();
  await page.getByRole("button", { name: /Step 2.*Lesson Two/ }).click();
  await expect(
    page.locator("article").getByRole("heading", { name: "Lesson Two" }),
  ).toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL("/");
  const documentLoad = page.waitForEvent("load", { timeout: 5000 });
  await page.getByRole("link", { name: /Continue Learning/ }).click();
  await documentLoad;
  await expect(page).toHaveURL(/\/modules\?lessonId=lesson-1$/);
  await expect(
    page.locator("article").getByRole("heading", { name: "Lesson One" }),
  ).toBeVisible();
});

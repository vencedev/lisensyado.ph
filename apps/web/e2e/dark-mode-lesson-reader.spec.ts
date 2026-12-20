import { expect, test } from "@playwright/test";

test("lesson reader surfaces use dark colors in dark mode", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("lisensyado_theme", "dark");
  });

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
        title: "Dark Mode Lesson",
        summary: "Dark mode reader fixture",
        bodyMarkdown: "Dark mode content",
        isFreePreview: true,
        locked: false,
        completed: false,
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
              : pathname.endsWith("/document")
                ? {
                    title: "Dark Mode Lesson",
                    blocks: [
                      {
                        id: "heading-1",
                        type: "heading",
                        level: 2,
                        text: "Dark mode heading",
                      },
                      {
                        id: "paragraph-1",
                        type: "paragraph",
                        text: "Dark mode lesson content.",
                      },
                    ],
                  }
                : [];

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(body),
    });
  });

  await page.goto("/modules?lessonId=lesson-1");

  const article = page.locator("article").filter({
    hasText: "Dark mode heading",
  });
  await expect(article).toBeVisible();
  const articleBackground = await article.evaluate(
    (element) => getComputedStyle(element).backgroundColor,
  );
  const contentsBackground = await page
    .locator("summary")
    .filter({ hasText: "Table of contents" })
    .evaluate((element) => getComputedStyle(element).backgroundColor);

  expect(articleBackground).not.toBe("rgb(255, 255, 255)");
  expect(contentsBackground).not.toBe("rgb(255, 255, 255)");
});

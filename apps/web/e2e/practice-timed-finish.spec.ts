import { expect, test } from "@playwright/test";

test("timed random practice confirms before finishing with unanswered questions", async ({
  page,
}) => {
  const scoreRequests: Array<{ questionId: string; answer: string }> = [];
  const questions = [
    {
      id: "question-1",
      subjectId: "topic-1",
      subjectCode: "TOP",
      sourceLessonId: null,
      lessonTitle: null,
      type: "mcq",
      prompt: "First timed question",
      diagramSvg: null,
      difficulty: "easy",
      tags: [],
      choices: ["A. Correct", "B. Incorrect"],
    },
    {
      id: "question-2",
      subjectId: "topic-1",
      subjectCode: "TOP",
      sourceLessonId: null,
      lessonTitle: null,
      type: "mcq",
      prompt: "Second timed question",
      diagramSvg: null,
      difficulty: "easy",
      tags: [],
      choices: ["A. Correct", "B. Incorrect"],
    },
  ];

  await page.route("http://localhost:4000/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/learning/practice/check") {
      scoreRequests.push(route.request().postDataJSON());
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          correct: true,
          correctAnswer: "A. Correct",
          explanation: "Correct.",
        }),
      });
      return;
    }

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
              ? {
                  topics: [],
                  lessons: [],
                  practiceQuestions: questions,
                  flashcards: [],
                }
              : [];

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(body),
    });
  });

  await page.goto("/practice");
  await page.getByLabel("Timed practice (Board Exam mode)").check();
  await page.getByRole("button", { name: /Generate Random Practice \(2\)/ }).click();

  await expect(page.getByRole("heading", { name: "Random Practice (2 questions)" })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "← Back to Practice Center" }),
  ).toHaveCount(0);

  const finishButton = page.getByRole("button", { name: "Finish & Score" });
  const finishAppearsAfterLastQuestion = await page
    .getByRole("group", { name: "Question 2" })
    .evaluate((question) => {
      const actions = document.querySelector(
        '[aria-label="Timed practice actions"]',
      );
      return Boolean(
        actions &&
          question.compareDocumentPosition(actions) &
            Node.DOCUMENT_POSITION_FOLLOWING,
      );
    });
  expect(finishAppearsAfterLastQuestion).toBe(true);

  await finishButton.click();
  const confirmation = page.getByRole("dialog", {
    name: "Unanswered questions",
  });
  await expect(confirmation).toBeVisible();
  await expect(confirmation).toContainText("Q1");
  await expect(confirmation).toContainText("First timed question");
  await expect(confirmation).toContainText("Q2");

  await confirmation
    .getByRole("button", { name: "Continue answering" })
    .click();
  await expect(confirmation).toBeHidden();

  await page.getByRole("button", { name: "A. Correct" }).first().click();
  await finishButton.click();
  await expect(confirmation).toContainText("Q2");
  await expect(confirmation).not.toContainText("Q1");
  await confirmation
    .getByRole("button", { name: "Ignore unanswered and finish" })
    .click();

  await expect(page.getByText("Timed Practice Score: 1 / 2 (50%)")).toBeVisible();
  const backButton = page.getByRole("button", {
    name: "← Back to Practice Center",
  });
  await expect(backButton).toBeVisible();
  expect(scoreRequests).toEqual([
    { questionId: "question-1", answer: "A. Correct" },
  ]);

  await backButton.click();
  await expect(
    page.getByRole("heading", { name: "Random Practice Generator" }),
  ).toBeVisible();
});

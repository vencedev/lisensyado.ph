import { expect, test } from "@playwright/test";

test("timed random practice confirms before finishing with unanswered questions", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 480 });
  const savedAnswers: Record<string, string> = {};
  const expiresAt = new Date(Date.now() + 8 * 60 * 1000).toISOString();
  const questions = [
    {
      id: "question-1",
      subjectId: "topic-1",
      subjectCode: "TOP",
      sourceLessonId: "lesson-1",
      lessonTitle: "Test Practice Lesson",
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
      sourceLessonId: "lesson-1",
      lessonTitle: "Test Practice Lesson",
      type: "mcq",
      prompt: "Second timed question",
      diagramSvg: null,
      difficulty: "easy",
      tags: [],
      choices: ["A. Correct", "B. Incorrect"],
    },
  ];
  let attemptStarted = false;
  let attemptSubmitted = false;
  const startedAt = new Date().toISOString();
  const makeAttempt = () => {
    const correctCount = Object.values(savedAnswers).filter(
      (answer) => answer === "A. Correct",
    ).length;
    return {
      id: "attempt-1",
      programId: "program-1",
      sourceType: "random",
      sourceId: "program-1",
      sourceTitle: "Random Practice (2 questions)",
      requestedQuestionCount: 2,
      questionCount: 2,
      status: attemptSubmitted ? "submitted" : "in_progress",
      correctCount: attemptSubmitted ? correctCount : null,
      scorePercentage: attemptSubmitted ? Math.round((correctCount / 2) * 100) : null,
      timed: true,
      durationSeconds: 480,
      expiresAt,
      startedAt,
      submittedAt: attemptSubmitted ? new Date().toISOString() : null,
      questions: questions.map((question) => {
        const answer = savedAnswers[question.id] ?? null;
        return {
          questionId: question.id,
          subjectCode: question.subjectCode,
          type: question.type,
          prompt: question.prompt,
          diagramSvg: null,
          choices: question.choices,
          selectedAnswer: answer,
          ...(attemptSubmitted
            ? {
                isCorrect: answer === "A. Correct",
                correctAnswer: "A. Correct",
                explanation: "Correct.",
                detailedSolution: null,
              }
            : {}),
        };
      }),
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
                  sourceTitle: "Random Practice (2 questions)",
                  questionCount: 2,
                  status: attemptSubmitted ? "submitted" : "in_progress",
                  correctCount: attemptSubmitted ? 1 : null,
                  scorePercentage: attemptSubmitted ? 50 : null,
                  timed: true,
                  expiresAt,
                  startedAt,
                  submittedAt: attemptSubmitted ? startedAt : null,
                },
                {
                  id: "attempt-previous",
                  sourceTitle: "Earlier timed practice session",
                  questionCount: 1,
                  status: "submitted",
                  correctCount: 0,
                  scorePercentage: 0,
                  timed: true,
                  expiresAt: new Date(
                    new Date(startedAt).getTime() - 23 * 60 * 60 * 1000,
                  ).toISOString(),
                  startedAt: new Date(
                    new Date(startedAt).getTime() - 24 * 60 * 60 * 1000,
                  ).toISOString(),
                  submittedAt: startedAt,
                },
                {
                  id: "attempt-untimed",
                  sourceTitle: "Untimed practice session",
                  questionCount: 1,
                  status: "submitted",
                  correctCount: 1,
                  scorePercentage: 100,
                  timed: false,
                  expiresAt: null,
                  startedAt,
                  submittedAt: startedAt,
                },
              ]
            : [],
        ),
      });
      return;
    }

    if (pathname === "/learning/practice/attempts" && method === "POST") {
      attemptStarted = true;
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
      const { answers: submittedAnswers } = route.request().postDataJSON();
      for (const { questionId, answer } of submittedAnswers) {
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
                  lessons: [
                    {
                      id: "lesson-1",
                      subjectId: "topic-1",
                      subjectCode: "TOP",
                      title: "Test Practice Lesson",
                      summary: "",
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
      body: JSON.stringify(body),
    });
  });

  await page.goto("/practice");
  const generateButton = page.getByRole("button", {
    name: /Generate Random Practice/,
  });
  await expect(generateButton).toHaveText("Generate Random Practice (0)");
  await expect(generateButton).toBeDisabled();
  await page
    .getByRole("checkbox", { name: /Test Practice Lesson/ })
    .check();
  await expect(generateButton).toHaveText("Generate Random Practice (2)");
  await expect(generateButton).toBeEnabled();
  await generateButton.click();
  const modeDialog = page.getByRole("dialog", {
    name: "Choose practice mode",
  });
  await expect(modeDialog).toBeVisible();
  await expect(
    modeDialog.getByRole("radio", { name: "Normal practice" }),
  ).toBeVisible();
  await expect(
    modeDialog.getByRole("radio", { name: "Normal practice" }),
  ).toBeChecked();
  await expect(
    modeDialog.getByRole("button", { name: "Start normal practice" }),
  ).toBeVisible();
  await expect(
    modeDialog.getByRole("radio", {
      name: /Timed practice \(Board Exam mode\)/,
    }),
  ).toBeVisible();
  await modeDialog
    .getByRole("radio", { name: /Timed practice \(Board Exam mode\)/ })
    .check();
  await modeDialog
    .getByRole("button", { name: "Start timed practice" })
    .click();

  await expect(page.getByRole("heading", { name: "Random Practice (2 questions)" })).toBeVisible();
  await expect(page.getByText(/^Time left:/)).toBeVisible();
  const stickyTimer = page.locator("div.sticky").filter({
    hasText: "Time left:",
  });
  await expect(stickyTimer).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 300));
  await expect(stickyTimer).toBeInViewport();
  expect((await stickyTimer.boundingBox())?.y).toBeLessThan(10);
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
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Random Practice (2 questions)" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "A. Correct" }).first()).toHaveClass(
    /border-accent/,
  );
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
  expect(savedAnswers).toEqual({
    "question-1": "A. Correct",
    "question-2": "",
  });

  await backButton.click();
  await expect(
    page.getByRole("heading", { name: "Random Practice Generator" }),
  ).toBeVisible();
  const practiceHistory = page.getByRole("region", {
    name: "Practice history",
  });
  await expect(practiceHistory).toContainText("Random Practice (2 questions)");
  await expect(practiceHistory).not.toContainText(
    "Earlier timed practice session",
  );
  await expect(practiceHistory).not.toContainText("Untimed practice session");
  await expect(practiceHistory.getByRole("article")).toHaveCount(1);
  await expect(
    practiceHistory.getByRole("button", { name: "Review" }),
  ).toBeVisible();
  await practiceHistory.getByRole("button", { name: /Show more/ }).click();
  const historyDialog = page.getByRole("dialog", {
    name: "Previous practice sessions",
  });
  await expect(historyDialog).toBeVisible();
  await expect(historyDialog).toContainText("Earlier timed practice session");
  await expect(historyDialog).not.toContainText("Untimed practice session");
  await expect(historyDialog.getByRole("article")).toHaveCount(1);
  await historyDialog.getByRole("button", { name: "Close" }).click();
  await expect(historyDialog).toBeHidden();
});

test("caps generated practice at the API's 50-question limit", async ({
  page,
}) => {
  const questions = Array.from({ length: 51 }, (_, index) => ({
    id: `question-${index + 1}`,
    subjectId: "topic-1",
    subjectCode: "TOP",
    sourceLessonId: "lesson-1",
    lessonTitle: "Test Practice Lesson",
    type: "mcq",
    prompt: `Question ${index + 1}`,
    diagramSvg: null,
    difficulty: "easy",
    tags: [],
    choices: ["A. Correct", "B. Incorrect"],
  }));
  let postedQuestionCount = 0;
  let postedQuestionIdsCount = 0;

  await page.route("http://localhost:4000/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    const method = route.request().method();
    if (pathname === "/learning/practice/attempts" && method === "GET") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: "[]",
      });
      return;
    }

    if (pathname === "/learning/practice/attempts" && method === "POST") {
      const request = route.request().postDataJSON() as {
        questionCount: number;
        questionIds: string[];
        sourceTitle: string;
      };
      postedQuestionCount = request.questionCount;
      postedQuestionIdsCount = request.questionIds.length;
      if (request.questionCount > 50 || request.questionIds.length > 50) {
        await route.fulfill({
          status: 400,
          contentType: "application/json",
          body: JSON.stringify({
            statusCode: 400,
            message: [
              "questionCount must not be greater than 50",
              "questionIds must contain no more than 50 elements",
            ],
          }),
        });
        return;
      }

      const questionIds = new Set(request.questionIds);
      const startedAt = new Date().toISOString();
      await route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({
          id: "attempt-cap",
          programId: "program-1",
          sourceType: "random",
          sourceId: "program-1",
          sourceTitle: request.sourceTitle,
          requestedQuestionCount: request.questionCount,
          questionCount: request.questionCount,
          status: "in_progress",
          correctCount: null,
          scorePercentage: null,
          timed: false,
          durationSeconds: null,
          expiresAt: null,
          startedAt,
          submittedAt: null,
          questions: questions
            .filter((question) => questionIds.has(question.id))
            .map((question) => ({
              questionId: question.id,
              subjectCode: question.subjectCode,
              type: question.type,
              prompt: question.prompt,
              diagramSvg: question.diagramSvg,
              choices: question.choices,
              selectedAnswer: null,
            })),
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
                  lessons: [
                    {
                      id: "lesson-1",
                      subjectId: "topic-1",
                      subjectCode: "TOP",
                      title: "Test Practice Lesson",
                      summary: "",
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
      body: JSON.stringify(body),
    });
  });

  await page.goto("/practice");
  await page
    .getByRole("checkbox", { name: /Test Practice Lesson/ })
    .check();
  const generateButton = page.getByRole("button", {
    name: /Generate Random Practice/,
  });
  await expect(generateButton).toHaveText("Generate Random Practice (50)");
  await generateButton.click();
  const modeDialog = page.getByRole("dialog", {
    name: "Choose practice mode",
  });
  await modeDialog.getByRole("button", { name: "Start normal practice" }).click();

  await expect(
    page.getByRole("heading", { name: "Random Practice (50 questions)" }),
  ).toBeVisible();
  expect(postedQuestionCount).toBe(50);
  expect(postedQuestionIdsCount).toBe(50);
});

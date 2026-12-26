import { expect, test } from "@playwright/test";

test("lesson mastery selects three random problems and keeps groups together", async ({
  page,
}) => {
  const practiceQuestions = [
    {
      id: "practice-question-1",
      sourceLessonId: "lesson-1",
      groupId: "scenario-1",
      groupOrder: 1,
      group: {
        id: "scenario-1",
        label: "Shared scenario",
        pastBoardExamLabel: "November 2024 CELE · Problem 12",
        stem: "Use the shared data below.",
        image: { url: "/learning/lessons/lesson-1/assets/shared", alt:"Shared mastery diagram" },
        table: {
          headers: [{ text: "Length" }],
          rows: [[{ text: "3 m" }]],
        },
      },
      type: "numerical",
      difficulty: "easy",
      prompt: "What is the first measurement?",
      diagramSvg:
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M1 1h8v8H1z"/></svg>',
      choices: [],
    },
    {
      id: "practice-question-2",
      sourceLessonId: "lesson-1",
      groupId: "scenario-1",
      groupOrder: 2,
      group: {
        id: "scenario-1",
        label: "Shared scenario",
        pastBoardExamLabel: "November 2024 CELE · Problem 12",
        stem: "Use the shared data below.",
        image: { url: "/learning/lessons/lesson-1/assets/shared", alt:"Shared mastery diagram" },
        table: {
          headers: [{ text: "Length" }],
          rows: [[{ text: "3 m" }]],
        },
      },
      type: "numerical",
      difficulty: "easy",
      prompt: "What is the second measurement?",
      diagramSvg: null,
      choices: [],
    },
    ...["3", "4", "5"].map((value) => ({
      id: `practice-question-${value}`,
      sourceLessonId: "lesson-1",
      groupId: null,
      groupOrder: null,
      group: null,
      tags: ["Past Board Exam · November 2024 CELE · Problem 13"],
      type: "numerical",
      difficulty: "easy",
      prompt: `What is measurement ${value}?`,
      diagramSvg: null,
      choices: [],
    })),
  ];
  const submittedQuestionIds: string[][] = [];
  let attemptCount = 0;
  let completed = false;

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
        practiceQuestionCount: 5,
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
    if (pathname === "/learning/lessons/lesson-1/complete") {
      completed = true;
      overview.lessons[0].completed = true;
      return route.fulfill({status: 204});
    }
    if (pathname === "/progress/programs/program-1/xp") {
      return route.fulfill({json: {
        seasonId: "season", total: attemptCount ? 21 : completed ? 10.5 : 0,
        lesson: 21, flashcard: 5, perCorrect: 5, checkin: 15,
        lessonIds: attemptCount ? ["lesson-1"] : [],
        completedOnlyIds: completed && !attemptCount ? ["lesson-1"] : [],
        checkedToday: false, flashcardIds: [], exams: [],
      }});
    }
    if (
      pathname === "/learning/lessons/lesson-1/practice/submit" &&
      route.request().method() === "POST"
    ) {
      const payload = route.request().postDataJSON() as {
        answers: Array<{ questionId: string; answer: string }>;
      };
      submittedQuestionIds.push(
        payload.answers.map((answer) => answer.questionId),
      );
      attemptCount += 1;
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          score: payload.answers.length,
          totalQuestions: payload.answers.length,
          percentage: 100,
          perfected: true,
          progress: {
            attemptsCount: attemptCount,
            bestScore: payload.answers.length,
            totalQuestions: payload.answers.length,
            bestPercentage: 100,
            perfected: true,
          },
          results: payload.answers.map((answer) => ({
            questionId: answer.questionId,
            difficulty: "easy",
            correct: true,
            correctAnswer: answer.answer,
            explanation: "Correct.",
            detailedSolution: null,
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
              ? overview
              : pathname === "/learning/lessons/lesson-1/inline-questions"
                ? [{id:"inline-1",sourceItemId:"beam",prompt:"Calculate F_x",type:"mcq",choices:["1","2"]}]
              : pathname === "/learning/lessons/lesson-1/practice"
                ? {
                    lessonId: "lesson-1",
                    lessonTitle: "Lesson One",
                    subjectCode: "TOP",
                    maxProblemsPerAttempt: 3,
                    questions: practiceQuestions,
                    progress: {
                      attemptsCount: 0,
                      bestScore: 0,
                      totalQuestions: 5,
                      bestPercentage: 0,
                      perfected: false,
                    },
                  }
                : pathname === "/learning/lessons/lesson-1/document"
                  ? {
                    title: "Lesson One",
                    questionGroups: [{id:"case",label:"Case",stem:"Given F_y = 0",image:{assetId:"shared",alt:"Shared beam"}}],
                    blocks: [{type:"question",id:"q",itemKey:"beam",groupId:"case",assetId:"local",imageAlt:"Individual beam"}],
                  }
                  : [];

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(body),
    });
  });

  await page.goto("/modules?lessonId=lesson-1");
  await page.waitForURL("**/modules/topic-1/lesson-1");

  const summary = page.getByRole("region", {
    name: "Lesson practice problems summary",
  });
  await expect(summary).toContainText(
    "Lesson Practice Problem Groups (4 available)",
  );
  await expect(summary).toContainText(
    "Lesson Mastery Check · Easy, Medium & Hard",
  );
  await expect(page.getByText("Calculate", { exact: false })).toHaveCount(0);
  await expect(page.getByAltText("Individual beam")).toHaveCount(0);
  await expect(page.getByAltText("Shared beam")).toHaveCount(0);
  await expect(summary.getByText("Best: 0%")).toBeVisible();
  await expect(summary).toContainText("21 XP total for 100% mastery");
  await page.getByRole("button", { name: "Mark complete" }).click();
  await expect(page.locator("[data-xp-target]:visible")).toHaveText("10.5 XP");
  await expect(summary).toContainText("10.5 XP earned");

  await expect(
    page.getByText("What is the first measurement?", { exact: true }),
  ).toHaveCount(0);

  await page.evaluate(() => {
    Math.random = () => 0.999;
  });
  await summary.getByRole("button", { name: "Start mastery check" }).click();
  const dialog = page.getByRole("dialog", {
    name: "Lesson Mastery Check (3 problem groups)",
  });
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByRole("img", {
      name: "Reference diagram for What is the first measurement?",
    }),
  ).toBeVisible();
  await expect(dialog).toContainText(
    "Answered 0 of 4 questions across 3 problem groups",
  );
  await expect(dialog.getByRole("group", { name: /^Problem / })).toHaveCount(3);
  const groupedProblem = dialog.getByRole("group", { name: "Problem 1" });
  await expect(groupedProblem).toHaveClass(/rounded-2xl border/);
  await expect(groupedProblem.locator(".rounded-2xl.border")).toHaveCount(0);
  await expect(dialog.getByText("Use the shared data below.")).toBeVisible();
  await expect(
    dialog.getByText(
      "Past Board Exam · November 2024 CELE · Problem 12",
    ),
  ).toBeVisible();
  await expect(
    dialog.getByText("Past Board Exam · November 2024 CELE · Problem 13"),
  ).toHaveCount(2);
  await expect(dialog.getByAltText("Shared mastery diagram")).toHaveAttribute("src", /:4000\/learning\/lessons\/lesson-1\/assets\/shared$/);
  await expect(
    dialog.getByText("What is the first measurement?", { exact: true }),
  ).toBeVisible();
  await expect(
    dialog.getByText("What is the second measurement?", { exact: true }),
  ).toBeVisible();
  await expect(dialog.getByText("3 m", { exact: true })).toBeVisible();

  const firstRunInputs = dialog.getByPlaceholder("Enter numerical answer");
  await expect(firstRunInputs).toHaveCount(4);
  for (let index = 0; index < 4; index += 1) {
    await firstRunInputs.nth(index).fill("1");
  }
  await dialog.getByRole("button", { name: "Submit Practice Check" }).click();
  await expect(dialog.getByText("Perfect score! 4/4")).toBeVisible();
  await expect(page.locator("[data-xp-target]:visible")).toHaveText("21 XP");
  await expect(dialog).toContainText("21 XP earned");
  await expect(page.getByText("10.5 XP earned. Season total 21 XP.")).toHaveCount(1);
  expect(submittedQuestionIds[0]).toEqual([
    "practice-question-1",
    "practice-question-2",
    "practice-question-3",
    "practice-question-4",
  ]);

  await page.evaluate(() => {
    Math.random = () => 0;
  });
  await dialog.getByRole("button", { name: "Retake Practice" }).click();
  await expect(dialog.getByRole("group", { name: /^Problem / })).toHaveCount(3);
  await expect(dialog.getByPlaceholder("Enter numerical answer")).toHaveCount(
    3,
  );
  await expect(dialog.getByText("Use the shared data below.")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
  await expect(summary).toBeVisible();
});

test("lesson mastery reports a malformed practice response without crashing", async ({
  page,
}) => {
  const runtimeErrors: string[] = [];
  page.on("pageerror", (error) => {
    if (error.message.includes("questions is not iterable")) {
      runtimeErrors.push(error.message);
    }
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
        title: "Lesson One",
        summary: "First lesson",
        bodyMarkdown: "Lesson one content",
        isFreePreview: true,
        estimatedMinutes: 10,
        practiceAttemptsCount: 0,
        practiceBestPercentage: 0,
        practicePerfected: false,
        practiceQuestionCount: 0,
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
                    maxProblemsPerAttempt: 3,
                    progress: {
                      attemptsCount: 0,
                      bestScore: 0,
                      totalQuestions: 0,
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
  await expect(
    page.getByText("Unable to load lesson practice problems."),
  ).toBeVisible();
  expect(runtimeErrors).toEqual([]);
  await expect(
    page.getByRole("dialog", { name: "Runtime TypeError" }),
  ).toHaveCount(0);
});

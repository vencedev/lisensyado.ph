import { expect, test } from "@playwright/test";
import type { components } from "../lib/api.types";

test("Study Planner completes setup, diagnostic, report, and adaptive schedule", async ({
  page,
}) => {
  const topicIds = ["topic-1", "topic-2", "topic-3"];
  const topics = topicIds.map((id, index) => ({
    id,
    parentId: null,
    code: `TOP-${index + 1}`,
    name: `Topic ${index + 1}`,
    description: "",
    sortOrder: index,
    children: [],
  }));
  const lessons = topicIds.map((subjectId, index) => ({
    id: `lesson-${index + 1}`,
    subjectId,
    subjectCode: `TOP-${index + 1}`,
    title: `Lesson ${index + 1}`,
    summary: "",
    bodyMarkdown: "",
    isFreePreview: true,
    estimatedMinutes: 30,
    practiceAttemptsCount: 0,
    practiceBestPercentage: 0,
    practicePerfected: false,
    practiceQuestionCount: 1,
    locked: false,
    completed: false,
    materials: [],
  }));
  const questions: components["schemas"]["PracticeAttemptQuestionDto"][] =
    topicIds.map((_, index) => ({
    questionId: `question-${index + 1}`,
    subjectCode: `TOP-${index + 1}`,
    type: "mcq",
    prompt: `Diagnostic question ${index + 1}`,
    diagramSvg: null,
    choices: ["A. Correct", "B. Incorrect"],
  }));
  const inProgressAttempt: components["schemas"]["PracticeAttemptDto"] = {
    id: "attempt-1",
    programId: "program-1",
    sourceType: "diagnostic",
    sourceId: "topic-1",
    sourceTitle: "Study Planner diagnostic",
    requestedQuestionCount: 3,
    questionCount: 3,
    status: "in_progress",
    correctCount: null,
    scorePercentage: null,
    startedAt: "2026-03-18T00:00:00.000Z",
    submittedAt: null,
    questions,
  };
  const planner: components["schemas"]["StudyPlannerDto"] = {
    programId: "program-1",
    programCode: "CE",
    programName: "Civil Engineering",
    boardExamDate: "2026-03-21",
    daysUntilExam: 3,
    streakCount: 0,
    consistencyPctLast7Days: 0,
    weeklyMinutesLogged: 0,
    weeklyMinutesTarget: 0,
    weeklyCompletionPct: 0,
    weakTopics: [],
    subjectTargets: [],
    schedule: [],
    recentSessions: [],
    recommendations: [],
    setupCompleted: false,
    setupCompletedAt: null,
    savedDailyMinutes: null,
    overdueCount: 0,
  };
  let latestAttempt: components["schemas"]["PracticeAttemptDto"] | null = null;
  let updatedPlanner: components["schemas"]["StudyPlannerDto"] = planner;
  let setupRequest: { dailyMinutes: number } | null = null;

  await page.route("http://localhost:4000/**", async (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    let body: unknown = [];

    if (pathname === "/auth/me") {
      body = {
        id: "reviewee-1",
        email: "reviewee@example.test",
        fullName: "Test Reviewee",
        nickname: null,
        role: "reviewee",
        targetExamDate: "2026-03-21",
      };
    } else if (pathname === "/auth/portal-access") {
      body = { capabilities: [], staffRoles: [] };
    } else if (pathname === "/programs/registrations") {
      body = [{ programId: "program-1", code: "CE", name: "Civil Engineering" }];
    } else if (pathname === "/learning/programs/program-1/overview") {
      body = {
        topics,
        lessons,
        practiceQuestions: [
          {
            id: "practice-1",
            subjectId: "topic-1",
            subjectCode: "TOP-1",
            sourceLessonId: "lesson-1",
            lessonTitle: "Lesson 1",
            type: "mcq",
            prompt: "Practice question",
            diagramSvg: null,
            difficulty: "easy",
            tags: [],
            choices: ["A", "B"],
          },
        ],
        flashcards: [
          {
            id: "flashcard-1",
            subjectId: "topic-1",
            subjectCode: "TOP-1",
            sourceLessonId: "lesson-1",
            front: "Flashcard front",
            back: "Flashcard back",
            lastRating: null,
          },
        ],
        recentTrail: [],
        unreadNotificationsCount: 0,
      };
    } else if (pathname === "/planner/programs/program-1") {
      body = updatedPlanner;
    } else if (pathname === "/learning/practice/diagnostics/latest") {
      body = latestAttempt;
    } else if (
      pathname === "/learning/practice/diagnostics" &&
      request.method() === "POST"
    ) {
      latestAttempt = inProgressAttempt;
      body = inProgressAttempt;
    } else if (
      pathname === "/learning/practice/attempts/attempt-1/submit" &&
      request.method() === "POST"
    ) {
      latestAttempt = {
        ...inProgressAttempt,
        status: "submitted",
        correctCount: 1,
        scorePercentage: 33,
        submittedAt: "2026-03-18T01:00:00.000Z",
        questions: inProgressAttempt.questions.map((question, index) => ({
          ...question,
          selectedAnswer: index === 1 ? "A. Correct" : "B. Incorrect",
          isCorrect: index === 1,
        })),
      };
      body = latestAttempt;
    } else if (
      pathname === "/planner/programs/program-1/setup" &&
      request.method() === "POST"
    ) {
      const requestBody = request.postDataJSON() as { dailyMinutes: number };
      setupRequest = requestBody;
      updatedPlanner = {
        ...planner,
        setupCompleted: true,
        setupCompletedAt: "2026-03-18T02:00:00.000Z",
        savedDailyMinutes: requestBody.dailyMinutes,
        schedule: [
          {
            id: "plan-item-1",
            subjectCode: "TOP-1",
            title: "Study Lesson: Lesson 1",
            itemType: "lesson",
            scheduledDate: "2026-03-18",
            targetMinutes: 44,
            completedAt: null,
            isAutoGenerated: true,
          },
          {
            id: "plan-item-2",
            subjectCode: "TOP-1",
            title: "Practice Problems: Lesson 1",
            itemType: "practice",
            scheduledDate: "2026-03-18",
            targetMinutes: 18,
            completedAt: null,
            isAutoGenerated: true,
          },
          {
            id: "plan-item-3",
            subjectCode: "TOP-1",
            title: "Flashcards: Lesson 1",
            itemType: "flashcards",
            scheduledDate: "2026-03-19",
            targetMinutes: 14,
            completedAt: null,
            isAutoGenerated: true,
          },
          {
            id: "plan-item-4",
            subjectCode: "TOP-3",
            title: "Study Lesson: Lesson 3",
            itemType: "lesson",
            scheduledDate: "2026-03-19",
            targetMinutes: 48,
            completedAt: null,
            isAutoGenerated: true,
          },
          {
            id: "plan-item-5",
            subjectCode: "TOP-2",
            title: "Study Lesson: Lesson 2",
            itemType: "lesson",
            scheduledDate: "2026-03-20",
            targetMinutes: 62,
            completedAt: null,
            isAutoGenerated: true,
          },
        ],
      };
      body = updatedPlanner;
    }

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(body),
    });
  });

  await page.goto("/planner");
  await expect(
    page.getByRole("heading", { name: "Study Planner" }),
  ).toBeVisible();
  await page.getByRole("button", { name: /Deep Work 50\/10/ }).click();
  for (const code of ["TOP-1", "TOP-2", "TOP-3"]) {
    await page.getByLabel(new RegExp(code)).check();
  }
  await page.getByRole("button", { name: /Start Diagnostic/ }).click();

  for (let index = 0; index < questions.length; index += 1) {
    await expect(
      page.getByText(`Diagnostic question ${index + 1}`),
    ).toBeVisible();
    await page
      .getByRole("radio", {
        name: index === 1 ? "A. Correct" : "B. Incorrect",
      })
      .check();
    if (index < questions.length - 1) {
      await page.getByRole("button", { name: /Next Question/ }).click();
    }
  }

  await page.getByRole("button", { name: "Submit Diagnostic" }).click();
  await expect(page.getByText("Diagnostic score: 33% avg")).toBeVisible();
  await expect(
    page.getByRole("meter", { name: "Topic 2 diagnostic accuracy" }),
  ).toHaveAttribute("aria-valuenow", "100");

  await expect(page.getByText("Lesson 1", { exact: true })).toBeVisible();
  await expect(page.getByText("Practice Problems: Lesson 1")).toBeVisible();
  await expect(page.getByText("Flashcards: Lesson 1")).toBeVisible();
  await expect(page.getByText("5 study activities")).toBeVisible();
  await expect(
    page.getByText(/updates daily at 12:05 AM Manila time/),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Refresh Adaptive Plan" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Update Adaptive Schedule" }),
  ).toHaveCount(0);
  expect(setupRequest).toEqual({ dailyMinutes: 62 });
});

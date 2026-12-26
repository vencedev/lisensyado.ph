import { expect, test } from "@playwright/test";
import type { components } from "../lib/api.types";

function addDays(dateString: string, days: number): string {
  const [year, month, day] = dateString.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days))
    .toISOString()
    .slice(0, 10);
}

function getMonthStart(dateString: string): string {
  return `${dateString.slice(0, 7)}-01`;
}

function addMonths(dateString: string, months: number): string {
  const date = new Date(`${getMonthStart(dateString)}T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + months);
  return date.toISOString().slice(0, 10);
}

function getCalendarGridStart(monthStart: string): string {
  const weekday = new Date(`${monthStart}T00:00:00Z`).getUTCDay();
  return addDays(monthStart, -weekday);
}

test("Study Planner completes setup, diagnostic, report, and adaptive schedule", async ({
  page,
}) => {
  const todayDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
  }).format(new Date());
  const examDate = addMonths(todayDate, 3);
  const topicIds = ["topic-1", "topic-2", "topic-3"];
  const topics = topicIds.map((id, index) => ({
    id,
    parentId: null,
    code: `TOP-${index + 1}`,
    name:
      index === 0
        ? "Mathematics, Surveying, and Transportation Engineering"
        : `Topic ${index + 1}`,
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
    timed: false,
    durationSeconds: null,
    expiresAt: null,
    startedAt: "2026-03-18T00:00:00.000Z",
    submittedAt: null,
    questions,
  };
  const planner: components["schemas"]["StudyPlannerDto"] = {
    programId: "program-1",
    programCode: "CE",
    programName: "Civil Engineering",
    boardExamDate: examDate,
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
    studyMethod: "chop_suey",
    studyTechnique: "pomodoro",
    pomodoroFocusMinutes: 25,
    pomodoroShortBreakMinutes: 5,
    pomodoroLongBreakMinutes: 15,
    pomodoroCyclesBeforeLongBreak: 4,
    overdueCount: 0,
  };
  let latestAttempt: components["schemas"]["PracticeAttemptDto"] | null = null;
  let updatedPlanner: components["schemas"]["StudyPlannerDto"] = planner;
  const scheduleRequests: Array<{ startDate: string; endDate: string }> = [];
  let setupRequest: { dailyMinutes: number } | null = null;
  let failNextToggle = false;
  let submittedAnswers: Array<{ questionId: string; answer: string }> = [];
  let subscriptions: components["schemas"]["SubscriptionDto"][] = [
    {
      id: "subscription-1",
      programId: "program-1",
      programCode: "CE",
      planName: "Review Plan",
      status: "active",
      startsAt: new Date().toISOString(),
      endsAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    },
  ];

  await page.context().route("http://localhost:4000/**", async (route) => {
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
        targetExamDate: examDate,
      };
    } else if (pathname === "/auth/portal-access") {
      body = { capabilities: [], staffRoles: [] };
    } else if (pathname === "/programs/registrations") {
      body = [
        { programId: "program-1", code: "CE", name: "Civil Engineering" },
      ];
    } else if (pathname === "/payments/subscriptions") {
      body = subscriptions;
    } else if (pathname === "/payments/plans") {
      body = [
        {
          id: "plan-1",
          programId: "program-1",
          programCode: "CE",
          name: "Review Plan",
          pricePhp: 1200,
          durationDays: 180,
          qrImageUrl: "https://example.test/qr.png",
        },
      ];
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
    } else if (pathname === "/planner/programs/program-1/schedule") {
      const requestUrl = new URL(request.url());
      const startDate = requestUrl.searchParams.get("startDate") ?? "";
      const endDate = requestUrl.searchParams.get("endDate") ?? "";
      scheduleRequests.push({ startDate, endDate });
      body = updatedPlanner.schedule.filter(
        (item) =>
          item.scheduledDate >= startDate && item.scheduledDate <= endDate,
      );
    } else if (
      pathname === "/planner/items/plan-item-2/toggle" &&
      request.method() === "PATCH"
    ) {
      if (failNextToggle) {
        failNextToggle = false;
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ message: "Toggle failed" }),
        });
        return;
      }
      const item = updatedPlanner.schedule.find(
        (candidate) => candidate.id === "plan-item-2",
      );
      if (!item) throw new Error("Practice plan item is missing from fixture");
      const updatedItem = {
        ...item,
        completedAt: item.completedAt ? null : "2026-03-18T03:00:00.000Z",
      };
      updatedPlanner = {
        ...updatedPlanner,
        schedule: updatedPlanner.schedule.map((candidate) =>
          candidate.id === updatedItem.id ? updatedItem : candidate,
        ),
      };
      body = updatedItem;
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
      submittedAnswers = (
        request.postDataJSON() as {
          answers: Array<{ questionId: string; answer: string }>;
        }
      ).answers;
      latestAttempt = {
        ...inProgressAttempt,
        status: "submitted",
        correctCount: 1,
        scorePercentage: 33,
        submittedAt: "2026-03-18T01:00:00.000Z",
        questions: inProgressAttempt.questions.map((question, index) => ({
          ...question,
          selectedAnswer: submittedAnswers[index]?.answer || null,
          isCorrect: index === 1,
        })),
      };
      body = latestAttempt;
    } else if (
      pathname === "/planner/programs/program-1/setup" &&
      request.method() === "POST"
    ) {
      const requestBody = request.postDataJSON() as {
        dailyMinutes: number;
        studyMethod: "chop_suey" | "adobo";
        studyTechnique: "pomodoro" | "normal";
      };
      setupRequest = { dailyMinutes: requestBody.dailyMinutes };
      updatedPlanner = {
        ...planner,
        setupCompleted: true,
        setupCompletedAt: "2026-03-18T02:00:00.000Z",
        savedDailyMinutes: requestBody.dailyMinutes,
        studyMethod: requestBody.studyMethod,
        studyTechnique: requestBody.studyTechnique,
        schedule: [
          {
            id: "plan-item-1",
            subjectCode: "TOP-1",
            title: "Study Lesson: Lesson 1",
            itemType: "lesson",
            scheduledDate: todayDate,
            targetMinutes: 44,
            completedAt: null,
            isAutoGenerated: true,
          },
          {
            id: "plan-item-2",
            subjectCode: "TOP-1",
            title: "Practice Problems: Lesson 1",
            itemType: "practice",
            scheduledDate: todayDate,
            targetMinutes: 18,
            completedAt: null,
            isAutoGenerated: true,
          },
          {
            id: "plan-item-3",
            subjectCode: "TOP-1",
            title: "Flashcards: Lesson 1",
            itemType: "flashcards",
            scheduledDate: addDays(todayDate, 1),
            targetMinutes: 14,
            completedAt: null,
            isAutoGenerated: true,
          },
          {
            id: "plan-item-4",
            subjectCode: "TOP-3",
            title: "Study Lesson: Lesson 3",
            itemType: "lesson",
            scheduledDate: addDays(todayDate, 1),
            targetMinutes: 48,
            completedAt: null,
            isAutoGenerated: true,
          },
          {
            id: "plan-item-5",
            subjectCode: "TOP-2",
            title: "Study Lesson: Lesson 2",
            itemType: "lesson",
            scheduledDate: addDays(todayDate, 2),
            targetMinutes: 62,
            completedAt: null,
            isAutoGenerated: true,
          },
          {
            id: "plan-item-future",
            subjectCode: "TOP-2",
            title: "Study Lesson: Future calendar lesson",
            itemType: "lesson",
            scheduledDate: addMonths(todayDate, 1),
            targetMinutes: 35,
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
  await page.reload();
  const studyPlanPrompt = page.getByRole("dialog", {
    name: "Create your Study Plan",
  });
  await expect(studyPlanPrompt).toBeVisible();
  await studyPlanPrompt
    .getByRole("button", { name: "Remind me later" })
    .click();
  await expect(studyPlanPrompt).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Study Planner", exact: true }),
  ).toBeVisible();
  for (const stepNumber of ["02", "03", "04"]) {
    await expect(page.getByText(stepNumber, { exact: true })).toHaveCount(0);
  }
  await expect(page.getByText("Plan · Diagnose · Adapt")).toHaveCount(0);
  await page.getByRole("button", { name: "Create Study Plan" }).click();
  const setupDialog = page.getByRole("dialog", { name: "Create Study Plan" });
  await expect(setupDialog).toBeVisible();
  await expect(
    setupDialog.getByText(/one lesson from a topic.*next parent topic/),
  ).toBeVisible();
  await expect(
    setupDialog.getByText(/Focus on one topic only.*finish all lessons/),
  ).toBeVisible();
  await setupDialog.getByRole("button", { name: /Adobo/ }).click();
  await setupDialog.getByRole("button", { name: /Next/ }).click();
  await expect(
    setupDialog.getByText(/25-minute sessions.*5-minute break/),
  ).toBeVisible();
  await expect(
    setupDialog.getByText(/steady pace.*whenever you need them/),
  ).toBeVisible();
  await setupDialog.getByRole("button", { name: /Normal mode/ }).click();
  await setupDialog.getByRole("button", { name: /Next/ }).click();
  await expect(
    setupDialog.getByText(/one eligible question from each lesson/),
  ).toBeVisible();
  await page.setViewportSize({ width: 370, height: 844 });
  const dialogCard = setupDialog.locator("section");
  const mobileWidths = await dialogCard.evaluate((element) => ({
    clientWidth: element.clientWidth,
    scrollWidth: element.scrollWidth,
  }));
  expect(mobileWidths.scrollWidth).toBeLessThanOrEqual(
    mobileWidths.clientWidth + 1,
  );
  const stepLabelWidths = await setupDialog
    .locator('[aria-label="Setup steps"] button > span:last-child')
    .evaluateAll((elements) =>
      elements.map((element) => element.scrollWidth - element.clientWidth),
    );
  expect(stepLabelWidths.every((width) => width <= 1)).toBe(true);
  const topicTitle = setupDialog.locator("fieldset label > span > span").first();
  const topicTitleWidth = await topicTitle.evaluate((element) => ({
    clientWidth: element.clientWidth,
    scrollWidth: element.scrollWidth,
  }));
  expect(topicTitleWidth.scrollWidth).toBeLessThanOrEqual(
    topicTitleWidth.clientWidth + 1,
  );
  await page.setViewportSize({ width: 1280, height: 720 });
  for (const code of ["TOP-1", "TOP-2", "TOP-3"]) {
    await page.getByLabel(new RegExp(code)).check();
  }
  await setupDialog.getByRole("button", { name: /Run Diagnostic/ }).click();
  await expect(setupDialog).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: /Diagnostic Exam/ }),
  ).toBeVisible();
  await expect(page.getByText("3 items · Untimed")).toBeVisible();

  for (let index = 0; index < questions.length; index += 1) {
    await expect(
      page.getByText(`Diagnostic question ${index + 1}`),
    ).toBeVisible();
    if (index === 0) {
      await page.getByRole("button", { name: "Skip Question" }).click();
      continue;
    }
    if (index === questions.length - 1) continue;
    await page
      .getByRole("radio", {
        name: index === 1 ? "A. Correct" : "B. Incorrect",
      })
      .check();
    if (index < questions.length - 1) {
      await page.getByRole("button", { name: /Next Question/ }).click();
    }
  }

  await expect(
    page.getByText("2 skipped questions will count as incorrect when scored."),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Submit with Skipped Questions" })
    .click();
  expect(submittedAnswers).toEqual([
    { questionId: "question-1", answer: "" },
    { questionId: "question-2", answer: "A. Correct" },
    { questionId: "question-3", answer: "" },
  ]);
  await expect(page.getByText("Diagnostic score: 33% avg")).toBeVisible();
  await expect(
    page.getByRole("meter", { name: "Topic 2 diagnostic accuracy" }),
  ).toHaveAttribute("aria-valuenow", "100");

  const dayAgenda = page.locator(
    'section[aria-labelledby="study-planner-schedule-title"] article',
  );
  await expect(dayAgenda.getByText("Lesson 1", { exact: true })).toBeVisible();
  const practiceTask = dayAgenda.filter({
    hasText: "Practice Problems: Lesson 1",
  });
  await expect(practiceTask).toContainText("Practice Problems: Lesson 1");
  await practiceTask.getByRole("button", { name: "Mark done" }).click();
  await expect(practiceTask.getByText("✓ Done")).toBeVisible();
  await practiceTask.getByRole("button", { name: "Undo" }).click();
  await expect(practiceTask.getByRole("button", { name: "Mark done" })).toBeVisible();

  await practiceTask.getByRole("button", { name: "Mark done" }).click();
  await expect(practiceTask.getByRole("button", { name: "Undo" })).toBeVisible();
  failNextToggle = true;
  await practiceTask.getByRole("button", { name: "Undo" }).click();
  await expect(practiceTask.getByText("✓ Done")).toBeVisible();
  await expect(
    page.getByRole("alert").filter({ hasText: "Unable to update scheduled activity" }),
  ).toBeVisible();
  await expect(page.getByText("Flashcards: Lesson 1")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Diagnostic Report" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Adaptive Schedule" }),
  ).toBeVisible();
  await expect(
    page.getByText(/"Adobo" Method · Normal mode/),
  ).toBeVisible();
  await expect(
    page.getByRole("group", { name: "Schedule calendar dates" }),
  ).toBeVisible();
  await expect(page.getByText("2 activities", { exact: true })).toBeVisible();
  const scheduleDates = page.getByRole("group", {
    name: "Schedule calendar dates",
  });
  await page.setViewportSize({ width: 370, height: 844 });
  const calendarWidths = await scheduleDates.evaluate((element) => ({
    clientWidth: element.clientWidth,
    scrollWidth: element.scrollWidth,
  }));
  expect(calendarWidths.scrollWidth).toBeLessThanOrEqual(
    calendarWidths.clientWidth + 1,
  );
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.getByRole("button", { name: "Next month" }).click();
  await expect(
    page.getByText("Future calendar lesson").first(),
  ).toBeVisible();
  const nextMonthGridStart = getCalendarGridStart(addMonths(todayDate, 1));
  expect(scheduleRequests).toContainEqual({
    startDate: nextMonthGridStart,
    endDate: addDays(nextMonthGridStart, 41),
  });
  await expect(
    page.getByText(/updates daily at 12:05 AM Manila time/),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Refresh Adaptive Plan" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Update Adaptive Schedule" }),
  ).toHaveCount(0);
  expect(setupRequest).toEqual({ dailyMinutes: 57 });

  await page.getByRole("button", { name: /Open profile menu/ }).click();
  await page
    .getByRole("dialog", { name: "Profile menu" })
    .getByRole("link", { name: "My schedule" })
    .click();
  await expect(page).toHaveURL(/\/planner#study-planner-schedule$/);
  await expect(page.locator("#study-planner-schedule")).toBeInViewport();

  subscriptions = [];
  const unsubscribedPage = await page.context().newPage();
  await unsubscribedPage.goto("/planner");
  await unsubscribedPage.getByRole("button", { name: "Create Study Plan" }).click();
  const subscriptionDialog = unsubscribedPage.getByRole("dialog", {
    name: "Unlock your full Study Plan",
  });
  await expect(subscriptionDialog).toBeVisible();
  await expect(subscriptionDialog.getByText("Review Plan")).toBeVisible();
  await expect(
    subscriptionDialog.getByRole("link", { name: "View payment options" }),
  ).toHaveAttribute("href", "/billing#billing");
  await subscriptionDialog
    .getByRole("button", { name: "Continue with free lessons" })
    .click();
  await expect(
    unsubscribedPage.getByRole("dialog", { name: "Create Study Plan" }),
  ).toBeVisible();
  await unsubscribedPage.close();
});

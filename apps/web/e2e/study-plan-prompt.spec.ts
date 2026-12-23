import { expect, test } from "@playwright/test";

test("Study Plan prompt appears on activation and refresh until setup is complete", async ({
  page,
}) => {
  let setupCompleted = false;
  let subscriptionStatus: "pending" | "active" = "pending";
  let subscriptionResponses = 0;
  const returnedStatuses: string[] = [];

  await page.route("http://localhost:4000/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    let data: unknown = [];
    let isSubscriptionResponse = false;

    if (pathname === "/auth/me") {
      data = {
        id: "reviewee-1",
        email: "reviewee@example.test",
        fullName: "Test Reviewee",
        nickname: null,
        role: "reviewee",
        targetExamDate: "2027-04-20",
      };
    } else if (pathname === "/auth/portal-access") {
      data = { capabilities: [], staffRoles: [] };
    } else if (pathname === "/programs/registrations") {
      data = [
        { programId: "program-1", code: "CE", name: "Civil Engineering" },
      ];
    } else if (pathname === "/learning/programs/program-1/overview") {
      data = { topics: [], lessons: [], practiceQuestions: [] };
    } else if (pathname === "/payments/subscriptions") {
      isSubscriptionResponse = true;
      returnedStatuses.push(subscriptionStatus);
      data = [
        {
          id: "subscription-1",
          programId: "program-1",
          status: subscriptionStatus,
          startsAt: new Date(Date.now() - 60_000).toISOString(),
          endsAt: new Date(Date.now() + 60 * 60_000).toISOString(),
        },
      ];
    } else if (pathname === "/planner/programs/program-1") {
      data = {
        programId: "program-1",
        programCode: "CE",
        programName: "Civil Engineering",
        boardExamDate: "2027-04-20",
        daysUntilExam: 0,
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
        setupCompleted,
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
    }

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(data),
    });
    if (isSubscriptionResponse) subscriptionResponses += 1;
  });

  await page.goto("/planner");
  const prompt = page.getByRole("dialog", {
    name: "Create your Study Plan",
  });

  await expect.poll(() => subscriptionResponses).toBeGreaterThan(1);
  await expect(prompt).toHaveCount(0);
  subscriptionStatus = "active";
  await expect
    .poll(() => subscriptionResponses, { timeout: 20_000 })
    .toBeGreaterThan(2);
  expect(returnedStatuses).toContain("active");
  await expect(prompt).toBeVisible({ timeout: 20_000 });
  await prompt.getByRole("button", { name: "Remind me later" }).click();
  await expect(prompt).toHaveCount(0);

  await page.reload();
  await expect(prompt).toBeVisible();

  setupCompleted = true;
  await page.reload();
  await expect(prompt).toHaveCount(0);
});

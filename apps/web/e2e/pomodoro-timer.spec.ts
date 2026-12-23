import { expect, test } from "@playwright/test";

test("Pomodoro timer starts expanded and remembers explicit collapse state", async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("lisensyado_pomodoro_state_v1")) return;
    localStorage.setItem(
      "lisensyado_pomodoro_state_v1",
      JSON.stringify({
        running: false,
        phase: "focus",
        endAtMs: null,
        pausedSecondsLeft: null,
        completedFocusCycles: 0,
        autoStartNext: true,
        expanded: false,
        collapsedToDot: false,
        keepScreenAwake: true,
      }),
    );
  });

  await page.route("http://localhost:4000/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    let data: unknown = [];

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
      data = [
        {
          id: "subscription-1",
          programId: "program-1",
          programCode: "CE",
          planName: "Review Plan",
          status: "active",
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
        daysUntilExam: 1,
        streakCount: 0,
        consistencyPctLast7Days: 0,
        weeklyMinutesLogged: 0,
        weeklyMinutesTarget: 90,
        weeklyCompletionPct: 0,
        weakTopics: [],
        subjectTargets: [],
        schedule: [],
        recentSessions: [],
        recommendations: [],
        setupCompleted: true,
        setupCompletedAt: "2026-01-01T00:00:00.000Z",
        savedDailyMinutes: 90,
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
  });

  await page.goto("/planner");
  const minimizeButton = page.getByRole("button", {
    name: "Minimize Pomodoro timer",
  });
  const compactTimer = page.getByRole("button", {
    name: /Pomodoro timer Focus/,
  });

  await expect(minimizeButton).toBeVisible();
  await minimizeButton.click();
  await expect(compactTimer).toHaveAttribute("aria-expanded", "false");

  await page.reload();
  await expect(minimizeButton).toHaveCount(0);
  await expect(compactTimer).toHaveAttribute("aria-expanded", "false");

  await compactTimer.click();
  await expect(minimizeButton).toBeVisible();
  await page.reload();
  await expect(minimizeButton).toBeVisible();
});

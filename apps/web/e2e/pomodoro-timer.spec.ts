import { expect, test } from "@playwright/test";
import type { components } from "../lib/api.types";

test("Pomodoro bubble drags, docks, and restores its edge position", async ({
  page,
}) => {
  let session: components["schemas"]["TimeSessionDto"] | null = null;
  await page.addInitScript(() => {
    if (localStorage.getItem("lisensyado_pomodoro_state_v1")) return;
    localStorage.setItem(
      "lisensyado_pomodoro_state_v1",
      JSON.stringify({
        running: true,
        phase: "focus",
        endAtMs: Date.now() + 25 * 60_000,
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

    if (pathname === "/learning/time-sessions/active") {
      data = session;
    } else if (pathname === "/learning/time-sessions/start") {
      expect(route.request().postDataJSON()).toMatchObject({
        programId: "program-1",
        activityType: "review",
      });
      const startedAt = new Date().toISOString();
      session = {
        id: "22222222-2222-4222-8222-222222222222",
        programId: "program-1",
        subjectId: null,
        lessonId: null,
        activityType: "review",
        activityId: null,
        status: "active",
        startedAt,
        lastHeartbeatAt: startedAt,
        pausedAt: null,
        endedAt: null,
        activeSeconds: 0,
        serverTime: startedAt,
        heartbeatTimeoutSeconds: 150,
        recommendedHeartbeatSeconds: 30,
      };
      data = session;
    } else if (pathname === "/auth/me") {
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

  await page.getByRole("button", { name: "Collapse timer to dot" }).click();
  const bubble = page.getByRole("button", { name: /Expand Pomodoro timer/ });
  await expect(bubble).toBeVisible();
  await expect(bubble).toHaveAttribute("aria-label", /running/);
  const pageRightEdge = await page.evaluate(
    () => document.documentElement.clientWidth,
  );
  await expect
    .poll(() => bubble.evaluate((element) => element.getBoundingClientRect().right))
    .toBeGreaterThan(pageRightEdge + 8);

  const viewport = page.viewportSize();
  const bubbleBounds = await bubble.boundingBox();
  if (!viewport || !bubbleBounds) {
    throw new Error("Pomodoro bubble should have a visible viewport position.");
  }

  await page.mouse.move(
    bubbleBounds.x + bubbleBounds.width / 2,
    bubbleBounds.y + bubbleBounds.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(1, viewport.height / 2, { steps: 8 });
  await page.mouse.up();

  await expect
    .poll(() =>
      page.evaluate(() => {
        const stored = localStorage.getItem("lisensyado_pomodoro_state_v1");
        return stored ? JSON.parse(stored).dockPosition?.edge : null;
      }),
    )
    .toBe("left");

  await page.reload();
  await expect(bubble).toBeVisible();
  const dockedBounds = await bubble.boundingBox();
  expect(dockedBounds?.x).toBeLessThan(0);
  expect(dockedBounds?.x).toBeGreaterThan(-20);

  await bubble.focus();
  await bubble.press("ArrowRight");
  await expect
    .poll(() =>
      page.evaluate(() => {
        const stored = localStorage.getItem("lisensyado_pomodoro_state_v1");
        return stored ? JSON.parse(stored).dockPosition?.edge : null;
      }),
    )
    .toBe("right");
  await expect(bubble).toHaveAttribute("aria-label", /running/);

  await bubble.click();
  await expect(minimizeButton).toBeVisible();
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await page.getByRole("button", { name: "Collapse timer to dot" }).click();

  const inactiveBubble = page.getByRole("button", {
    name: /Expand Pomodoro timer/,
  });
  await expect(inactiveBubble).toBeVisible();
  await expect(inactiveBubble).not.toHaveAttribute("aria-label", /running/);
  const inactiveAppearance = await inactiveBubble.evaluate((element) => {
    const indicator = element.querySelector("span");
    const style = getComputedStyle(element);
    return {
      backgroundColor: style.backgroundColor,
      animationName: style.animationName,
      indicatorColor: indicator ? getComputedStyle(indicator).backgroundColor : null,
    };
  });
  expect(inactiveAppearance).toEqual({
    backgroundColor: "rgb(113, 130, 118)",
    animationName: "none",
    indicatorColor: "rgb(220, 229, 221)",
  });
});

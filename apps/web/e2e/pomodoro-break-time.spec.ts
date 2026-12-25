import { expect, test, type Page } from "@playwright/test";
import type { components } from "../lib/api.types";

type SessionStatus = "active" | "paused" | "none";

async function setupPomodoroBreak(
  page: Page,
  sessionStatus: SessionStatus,
  startResponseDelayMs = 0,
  stopResponseDelayMs = 0,
  initialBreakExpired = false,
) {
  await page.addInitScript(
    ({ initialStatus, breakExpired }) => {
      if (localStorage.getItem("lisensyado_pomodoro_state_v1")) return;
      localStorage.setItem(
        "lisensyado_pomodoro_state_v1",
        JSON.stringify({
          running: true,
          phase:
            initialStatus === "paused" || breakExpired
              ? "short_break"
              : "focus",
          endAtMs:
            initialStatus === "active" || breakExpired
              ? Date.now() - 1000
              : Date.now() + 300_000,
          pausedSecondsLeft: null,
          completedFocusCycles: 0,
          autoStartNext: true,
          expanded: true,
          collapsedToDot: false,
          layoutPreferenceSet: true,
          keepScreenAwake: false,
        }),
      );
    },
    { initialStatus: sessionStatus, breakExpired: initialBreakExpired },
  );

  const sessionId = "22222222-2222-4222-8222-222222222222";
  const now = new Date().toISOString();
  let session: components["schemas"]["TimeSessionDto"] | null =
    sessionStatus === "none"
      ? null
      : {
    id: sessionId,
    programId: "program-1",
    subjectId: null,
    lessonId: null,
    activityType: "review",
    activityId: null,
    status: sessionStatus,
    startedAt: now,
    lastHeartbeatAt: now,
    pausedAt: sessionStatus === "paused" ? now : null,
    endedAt: null,
    activeSeconds: 120,
    serverTime: now,
    heartbeatTimeoutSeconds: 150,
    recommendedHeartbeatSeconds: 30,
        };
  let activeRequests = 0;
  let pauseRequests = 0;
  let resumeRequests = 0;
  let startRequests = 0;
  let stopRequests = 0;
  let stoppedActiveSeconds: number | null = null;
  let startResponseFinished = false;
  let stopResponseFinished = false;
  let releaseStartResponse: () => void = () => {};
  const startResponseGate = new Promise<void>((resolve) => {
    releaseStartResponse = resolve;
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
    } else if (
      pathname === "/learning/programs/program-1/overview"
    ) {
      data = { topics: [], lessons: [], practiceQuestions: [], flashcards: [] };
    } else if (pathname === "/progress/programs/program-1") {
      data = {
        programId: "program-1",
        programCode: "CE",
        programName: "Civil Engineering",
        streakCount: 0,
        checkedInToday: false,
        lessonsCompleted: 0,
        lessonsTotal: 0,
        flashcardsReviewed: 0,
        flashcardsTotal: 0,
        examsCompleted: 0,
        averageExamPct: null,
        overallReadinessPct: 0,
        subjects: [],
        recentExams: [],
      };
    } else if (pathname === "/progress/analytics/overview") {
      data = {
        programId: "program-1",
        programCode: "CE",
        programName: "Civil Engineering",
        readiness: {
          readinessScore: null,
          confidenceLevel: "low",
          confidenceExplanation: "Not enough data yet.",
          disclaimer: "This is not a prediction of passing.",
          mastery: { practiceAveragePct: null, practiceAttemptsCount: 0 },
        },
        subjects: [],
        recommendations: [],
      };
    } else if (pathname === "/progress/analytics/trends") {
      data = [];
    } else if (pathname === "/learning/time-sessions/summary") {
      data = {
        fromDate: "2026-12-18",
        toDate: "2026-12-24",
        todayActiveSeconds: 0,
        todayActiveMinutes: 0,
        weekActiveSeconds: 0,
        weekActiveMinutes: 0,
        totalActiveSeconds: 0,
        totalActiveMinutes: 0,
        totalSessions: 0,
        averageSessionMinutes: 0,
        activeDaysCount: 0,
        byDay: [],
        bySubject: [],
        byActivityType: [],
      };
    } else if (pathname === "/learning/time-sessions/active") {
      activeRequests += 1;
      data = session;
    } else if (
      pathname === `/learning/time-sessions/${sessionId}/pause`
    ) {
      pauseRequests += 1;
      if (!session) throw new Error("Cannot pause a missing session.");
      const pausedAt = new Date();
      session = {
        ...session,
        status: "paused",
        pausedAt: pausedAt.toISOString(),
        lastHeartbeatAt: pausedAt.toISOString(),
        activeSeconds:
          session.activeSeconds +
          Math.floor((pausedAt.getTime() - Date.parse(session.lastHeartbeatAt)) / 1000),
        serverTime: pausedAt.toISOString(),
      };
      data = session;
    } else if (
      pathname === `/learning/time-sessions/${sessionId}/resume`
    ) {
      resumeRequests += 1;
      if (!session) throw new Error("Cannot resume a missing session.");
      session = { ...session, status: "active", pausedAt: null };
      data = session;
    } else if (pathname === `/learning/time-sessions/${sessionId}/stop`) {
      stopRequests += 1;
      if (!session) throw new Error("Cannot stop a missing session.");
      const stoppedAt = new Date();
      const stoppedSession = {
        ...session,
        status: "completed",
        endedAt: stoppedAt.toISOString(),
        lastHeartbeatAt: stoppedAt.toISOString(),
        activeSeconds:
          session.activeSeconds +
          Math.floor((stoppedAt.getTime() - Date.parse(session.lastHeartbeatAt)) / 1000),
        serverTime: stoppedAt.toISOString(),
      };
      stoppedActiveSeconds = stoppedSession.activeSeconds;
      data = stoppedSession;
      if (stopResponseDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, stopResponseDelayMs));
      }
      session = null;
      stopResponseFinished = true;
    } else if (pathname === "/learning/time-sessions/start") {
      startRequests += 1;
      expect(route.request().postDataJSON()).toMatchObject({
        programId: "program-1",
        activityType: "review",
      });
      const preCommitDelay = Math.floor(startResponseDelayMs / 2);
      if (preCommitDelay > 0) {
        await new Promise((resolve) => setTimeout(resolve, preCommitDelay));
      }
      const startedAt = new Date().toISOString();
      session = {
        id: sessionId,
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
      const postCommitDelay = startResponseDelayMs - preCommitDelay;
      if (postCommitDelay > 0) {
        await startResponseGate;
      }
      startResponseFinished = true;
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
        setupCompletedAt: now,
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

  return {
    getActiveRequests: () => activeRequests,
    getPauseRequests: () => pauseRequests,
    getResumeRequests: () => resumeRequests,
    getStartRequests: () => startRequests,
    getStopRequests: () => stopRequests,
    getStoppedActiveSeconds: () => stoppedActiveSeconds,
    isStartResponseFinished: () => startResponseFinished,
    isStopResponseFinished: () => stopResponseFinished,
    releaseStartResponse: () => releaseStartResponse(),
  };
}

test("Pomodoro completion notice disappears without refreshing", async ({
  page,
}) => {
  await setupPomodoroBreak(page, "none", 0, 0, true);
  await page.goto("/progress");

  const notice = page.getByText("Break finished. Ready to focus again!", {
    exact: true,
  });
  await expect(notice).toBeVisible();
  await page.waitForTimeout(1000);
  await expect(notice).toBeVisible();
  await expect(notice).toHaveCount(0, { timeout: 7_000 });
});

test("Pomodoro breaks save review time and start a new session when focus returns", async ({
  page,
}) => {
  const requests = await setupPomodoroBreak(page, "active", 0, 2000);
  await page.goto("/progress");

  const breakDialog = page.getByRole("dialog", {
    name: "Short break — Take a break",
  });
  await expect(breakDialog).toBeVisible();
  await expect.poll(requests.getStopRequests).toBe(1);
  expect(requests.getPauseRequests()).toBe(0);
  await expect.poll(requests.getStoppedActiveSeconds).toBeGreaterThanOrEqual(120);
  const timer = page.locator('p[aria-live="polite"]').first();
  const timeAtBreak = await timer.textContent();
  await page.waitForTimeout(1200);
  expect(await timer.textContent()).toBe(timeAtBreak);
  await expect.poll(requests.isStopResponseFinished).toBe(true);

  await expect
    .poll(() =>
      page.evaluate(() => {
        const stored = localStorage.getItem("lisensyado_pomodoro_state_v1");
        return stored ? JSON.parse(stored).autoPausedStudySessionId : null;
      }),
    )
    .toBeNull();

  await page.reload();
  await expect(breakDialog).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const stored = localStorage.getItem("lisensyado_pomodoro_state_v1");
        return stored ? JSON.parse(stored).autoPausedStudySessionId : null;
      }),
    )
    .toBeNull();
  await breakDialog
    .getByRole("button", { name: "Skip break" })
    .dispatchEvent("click");
  await expect.poll(requests.getStartRequests).toBe(1);
  expect(requests.getResumeRequests()).toBe(0);
});

test("Pomodoro focus automatically starts review time without an active session", async ({
  page,
}) => {
  const requests = await setupPomodoroBreak(page, "none", 1200);
  await page.goto("/progress");

  await expect.poll(requests.getStartRequests).toBe(1);
  await expect(page.getByText("SYNCING", { exact: true })).toBeVisible();
  await expect(page.getByText("00:01", { exact: true })).toBeVisible();
  expect(requests.isStartResponseFinished()).toBe(false);
  await expect(page.getByText("ACTIVE", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Controlled by Pomodoro (Start · Break · Pause)"),
  ).toBeVisible();
  expect(requests.isStartResponseFinished()).toBe(false);
  expect(requests.getPauseRequests()).toBe(0);
  requests.releaseStartResponse();
  await expect.poll(requests.isStartResponseFinished).toBe(true);
});

test("review time counts live after start and freezes on Pomodoro pause", async ({
  page,
}) => {
  const requests = await setupPomodoroBreak(page, "none");
  await page.goto("/progress");

  const timer = page.locator('p[aria-live="polite"]').first();
  await expect.poll(requests.getStartRequests).toBe(1);
  await expect(page.getByText("ACTIVE", { exact: true })).toBeVisible();
  await expect(timer).toHaveText("00:01");

  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect.poll(requests.getPauseRequests).toBe(1);
  await expect(page.getByText("PAUSED", { exact: true })).toBeVisible();
  await expect(timer).toHaveText(/00:0[1-9]/);
  const pausedTime = await timer.textContent();

  await page.waitForTimeout(1200);
  await expect(timer).toHaveText(pausedTime ?? "");
});

test("review time freezes as soon as Stop & save is pending", async ({
  page,
}) => {
  const requests = await setupPomodoroBreak(page, "none", 0, 4000);
  await page.goto("/progress");

  const timer = page.locator('p[aria-live="polite"]').first();
  await expect(page.getByText("ACTIVE", { exact: true })).toBeVisible();
  await expect(timer).toHaveText("00:01");
  await expect(timer).toHaveText("00:02");

  await page
    .getByRole("main")
    .getByRole("button", { name: "Stop & save" })
    .click();
  await expect(page.getByRole("button", { name: "Saving..." })).toBeVisible();
  await expect.poll(requests.getStopRequests).toBe(1);
  const timeAtSave = await timer.textContent();

  await page.waitForTimeout(2200);
  const timeAfterWait = await timer.textContent();
  expect(timeAfterWait).toBe(timeAtSave);
  await expect.poll(requests.isStopResponseFinished).toBe(true);
  await expect(page.getByRole("button", { name: "Saving..." })).toHaveCount(0);
});

test("Pomodoro breaks do not resume a study session paused by the user", async ({
  page,
}) => {
  const requests = await setupPomodoroBreak(page, "paused");
  await page.goto("/planner");

  const breakDialog = page.getByRole("dialog", {
    name: "Short break — Take a break",
  });
  await expect(breakDialog).toBeVisible();
  await expect.poll(requests.getActiveRequests).toBeGreaterThan(0);
  expect(requests.getPauseRequests()).toBe(0);

  await breakDialog
    .getByRole("button", { name: "Skip break" })
    .dispatchEvent("click");
  await expect(breakDialog).toHaveCount(0);
  expect(requests.getResumeRequests()).toBe(0);
});

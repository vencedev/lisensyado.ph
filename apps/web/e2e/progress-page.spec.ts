import { expect, test } from "@playwright/test";
import type { components } from "../lib/api.types";

test("does not show an incomplete greeting while the account is loading", async ({
  page,
}) => {
  let releaseAuthResponse: () => void = () => {};
  const authResponseGate = new Promise<void>((resolve) => {
    releaseAuthResponse = resolve;
  });
  await page.route("http://localhost:4000/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    const body =
      pathname === "/auth/me"
        ? {
            id: "greeting-user",
            email: "greeting@example.test",
            fullName: "Greeting User",
            nickname: "Ganda01",
            role: "reviewee",
            targetExamDate: null,
            avatarUrl: null,
          }
        : pathname === "/auth/portal-access"
          ? { capabilities: [], staffRoles: [] }
          : [];
    if (pathname === "/auth/me") await authResponseGate;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(body),
    });
  });

  await page.goto("/progress");
  await expect(page.getByText("Welcome", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Reviewee !", { exact: true })).toHaveCount(0);
  releaseAuthResponse();
  await expect(page.getByText("Ganda01 !", { exact: true })).toBeVisible();
});

test("shows onboarding action when no Program is registered", async ({
  page,
}) => {
  await page.route("http://localhost:4000/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    const body =
      pathname === "/auth/me"
        ? {
            id: "reviewee-no-program",
            email: "reviewee@example.test",
            fullName: "Reviewee",
            nickname: "Reviewee",
            role: "reviewee",
            targetExamDate: null,
            avatarUrl: null,
          }
        : pathname === "/auth/portal-access"
          ? { capabilities: [], staffRoles: [] }
          : [];
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(body),
    });
  });

  await page.goto("/progress");
  await expect(
    page.getByText("Complete onboarding to start tracking your learning progress."),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Complete onboarding" }),
  ).toHaveAttribute("href", "/onboarding");
});

test("does not mistake account API failure for missing onboarding", async ({
  page,
}) => {
  await page.route("http://localhost:4000/**", async (route) => {
    if (new URL(route.request().url()).pathname === "/auth/me") {
      await route.abort();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: "[]",
    });
  });

  await page.goto("/progress");
  const progressError = page
    .locator('div[role="alert"]')
    .filter({ hasText: "We couldn’t load your progress." });
  await expect(progressError).toBeVisible();
  await expect(page.getByText("Unable to load your profile.")).toBeVisible();
  await expect(
    page.getByText("Complete onboarding to start tracking your learning progress."),
  ).toHaveCount(0);
});

test("shows the readiness diagnostic action without an active recommendation", async ({
  page,
}) => {
  await page.route("http://localhost:4000/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    let body: unknown = [];
    if (pathname === "/auth/me") {
      body = {
        id: "reviewee-no-recommendation",
        email: "reviewee@example.test",
        fullName: "Reviewee",
        nickname: "Reviewee",
        role: "reviewee",
        targetExamDate: null,
        avatarUrl: null,
      };
    } else if (pathname === "/auth/portal-access") {
      body = { capabilities: [], staffRoles: [] };
    } else if (pathname === "/learning/time-sessions/active") {
      body = null;
    } else if (pathname === "/programs/registrations") {
      body = [{ programId: "program-1", code: "CE", name: "Civil Engineering" }];
    } else if (pathname === "/learning/programs/program-1/overview") {
      body = { topics: [], lessons: [], practiceQuestions: [], flashcards: [] };
    } else if (pathname === "/progress/programs/program-1") {
      body = {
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
      body = {
        programId: "program-1",
        programCode: "CE",
        programName: "Civil Engineering",
        readiness: {
          readinessScore: null,
          confidenceLevel: "low",
          confidenceExplanation: "Not enough evidence yet.",
          disclaimer: "Learning indicator, not a prediction.",
          engagement: { activeMinutes7d: 0 },
          coverage: { lessonsCompleted: 0, lessonsTotal: 0 },
          mastery: { practiceAveragePct: null, practiceAttemptsCount: 0 },
        },
        subjects: [],
        recommendations: [],
      };
    } else if (pathname === "/progress/analytics/trends") {
      body = [];
    } else if (pathname === "/planner/programs/program-1") {
      body = { setupCompleted: false, studyTechnique: "normal" };
    } else if (pathname === "/learning/time-sessions/summary") {
      body = {
        fromDate: "2026-12-17",
        toDate: "2026-12-23",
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
    }

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(body),
    });
  });

  await page.goto("/progress");
  await expect(
    page.getByText("Make your next study session count"),
  ).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Your next best step" })).toHaveCount(
    0,
  );
  await expect(
    page.getByRole("link", { name: "Test readiness" }),
  ).toHaveAttribute("href", "/planner#study-planner-diagnostic-title");
});

test("progress page waits for readiness analytics and highlights Topic progress", async ({
  page,
}) => {
  let startedSession: components["schemas"]["TimeSessionDto"] | null = null;
  let startResponseFinished = false;
  let releaseAnalyticsResponse: () => void = () => {};
  const analyticsResponseGate = new Promise<void>((resolve) => {
    releaseAnalyticsResponse = resolve;
  });
  let releaseStartResponse: () => void = () => {};
  const startResponseGate = new Promise<void>((resolve) => {
    releaseStartResponse = resolve;
  });
  await page.route("http://localhost:4000/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    let body: unknown = [];

    if (pathname === "/learning/time-sessions/active") {
      body = startedSession;
    } else if (pathname === "/learning/time-sessions/start") {
      await new Promise((resolve) => setTimeout(resolve, 1200));
      const now = new Date().toISOString();
      startedSession = {
        id: "33333333-3333-4333-8333-333333333333",
        programId: "program-1",
        subjectId: null,
        lessonId: null,
        activityType: "review",
        activityId: null,
        status: "active",
        startedAt: now,
        lastHeartbeatAt: now,
        pausedAt: null,
        endedAt: null,
        activeSeconds: 0,
        serverTime: now,
        heartbeatTimeoutSeconds: 150,
        recommendedHeartbeatSeconds: 30,
      };
      body = startedSession;
      await startResponseGate;
      startResponseFinished = true;
    } else if (pathname === "/auth/me") {
      body = {
        id: "reviewee-1",
        email: "reviewee@example.test",
        fullName: "Reviewee",
        nickname: "Reviewee",
        role: "reviewee",
        targetExamDate: null,
        avatarUrl: null,
      };
    } else if (pathname === "/auth/portal-access") {
      body = { capabilities: [], staffRoles: [] };
    } else if (pathname === "/programs/registrations") {
      body = [
        {
          programId: "program-1",
          code: "CE",
          name: "Civil Engineering",
        },
      ];
    } else if (
      pathname === "/learning/programs/program-1/overview"
    ) {
      body = { topics: [], lessons: [], practiceQuestions: [], flashcards: [] };
    } else if (pathname === "/progress/programs/program-1") {
      body = {
        programId: "program-1",
        programCode: "CE",
        programName: "Civil Engineering",
        streakCount: 2,
        checkedInToday: false,
        lessonsCompleted: 1,
        lessonsTotal: 2,
        flashcardsReviewed: 2,
        flashcardsTotal: 5,
        examsCompleted: 1,
        averageExamPct: 72,
        overallReadinessPct: 28,
        subjects: [
          {
            subjectCode: "MSTE",
            subjectName: "Mathematics, Surveying, and Transportation",
            lessonsCompleted: 1,
            lessonsTotal: 2,
            flashcardsReviewed: 2,
            flashcardsTotal: 5,
            masteryPct: 43,
          },
        ],
        recentExams: [],
      };
    } else if (pathname === "/progress/analytics/overview") {
      await analyticsResponseGate;
      body = {
        programId: "program-1",
        programCode: "CE",
        programName: "Civil Engineering",
        readiness: {
          readinessScore: 32,
          confidenceLevel: "medium",
          confidenceExplanation: "Based on current activity.",
          algorithmVersion: "v2",
          mastery: {
            practiceAveragePct: 72,
            practiceAttemptsCount: 3,
          },
          disclaimer: "This is a learning indicator, not a pass prediction.",
        },
        subjects: [
          {
            subjectId: "subject-mste",
            subjectCode: "MSTE",
            subjectName: "Mathematics, Surveying, and Transportation",
            engagement: { activeMinutes7d: 40 },
            coverage: {
              lessonsCompleted: 1,
              lessonsTotal: 2,
              flashcardsReviewed: 2,
              flashcardsTotal: 5,
              coveragePct: 43,
            },
            mastery: {
              practiceAttemptsCount: 3,
              practiceAveragePct: 72,
              masteryPct: 72,
            },
            needsAttention: true,
            attentionReason: "Practice accuracy is below target.",
          },
        ],
        recommendations: [
          {
            id: "recommendation-1",
            programId: "program-1",
            recommendationType: "diagnostic",
            reasonCode: "DIAGNOSTIC_GAP",
            targetType: "program",
            targetId: "program-1",
            title: "Complete a Study Planner diagnostic",
            description: "Select three Topics in your Study Planner.",
            priority: 1,
            evidenceSnapshot: {},
            status: "active",
            feedback: null,
            algorithmVersion: "v1",
            createdAt: "2026-12-23T00:00:00.000Z",
            expiresAt: "2026-12-30T00:00:00.000Z",
          },
        ],
      };
    } else if (pathname === "/progress/analytics/trends") {
      body = [
        {
          snapshotDate: "2026-12-17",
          readinessScore: 58,
          confidenceLevel: "low",
          activeMinutes7d: 30,
          lessonsCompleted: 1,
          algorithmVersion: "v1",
        },
        {
          snapshotDate: "2026-12-23",
          readinessScore: 32,
          confidenceLevel: "medium",
          activeMinutes7d: 60,
          lessonsCompleted: 1,
          algorithmVersion: "v2",
        },
        {
          snapshotDate: "2026-12-24",
          readinessScore: 48,
          confidenceLevel: "medium",
          activeMinutes7d: 75,
          lessonsCompleted: 1,
          algorithmVersion: "v2",
        },
      ];
    } else if (pathname === "/planner/programs/program-1") {
      body = { setupCompleted: false, studyTechnique: "normal" };
    } else if (
      pathname === "/learning/time-sessions/summary"
    ) {
      body = {
        fromDate: "2026-12-17",
        toDate: "2026-12-23",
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
    }

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(body),
    });
  });

  const analyticsRequest = page.waitForRequest(
    (request) =>
      new URL(request.url()).pathname === "/progress/analytics/overview",
  );
  const analyticsLoaded = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/progress/analytics/overview",
  );
  const summaryRequestPromise = page.waitForRequest(
    (request) =>
      new URL(request.url()).pathname === "/learning/time-sessions/summary",
  );
  try {
    await page.goto("/progress");
    await analyticsRequest;
    await expect(
      page.getByRole("heading", { name: "Readiness estimate" }),
    ).toBeVisible();
    const headings = await page.getByRole("heading", { level: 2 }).allTextContents();
    expect(headings.indexOf("Review time")).toBe(
      headings.indexOf("Readiness estimate") + 1,
    );
    await expect(
      page.getByText("Loading your readiness estimate..."),
    ).toBeVisible();
    await expect(page.getByText("28%", { exact: true })).toHaveCount(0);
  } finally {
    releaseAnalyticsResponse();
  }
  await analyticsLoaded;
  await expect(page.getByText("32%", { exact: true })).toBeVisible();

  const summaryRequest = await summaryRequestPromise;
  expect(new URL(summaryRequest.url()).searchParams.get("activityType")).toBe(
    "review",
  );
  await expect(page.getByLabel("Activity type")).toHaveCount(0);
  await expect(page.getByText("Review Time", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Readiness estimate" }),
  ).toBeVisible();
  const readinessCard = page.locator("article").filter({
    has: page.getByRole("heading", { name: "Readiness estimate" }),
  });
  await expect(readinessCard.getByRole("link", { name: "Test readiness" })).toHaveAttribute(
    "href",
    "/planner#study-planner-diagnostic-title",
  );
  await expect(
    page.getByRole("heading", { name: "Readiness check" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Topic progress" }),
  ).toBeVisible();
  await expect(page.getByText("43% covered")).toBeVisible();
  await expect(
    page.getByRole("img", { name: "Readiness trend from 32% to 48%" }),
  ).toBeVisible();
  await expect(
    page.getByText(
      "Manual mode: start, pause, or save your review timer below.",
    ),
  ).toBeVisible();
  await expect(
    page.getByText("No tracked review time this week yet."),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Start review timer" }),
  ).toBeVisible();

  const startRequestPromise = page.waitForRequest(
    (request) =>
      new URL(request.url()).pathname === "/learning/time-sessions/start",
  );
  await page.getByRole("button", { name: "Start review timer" }).click();
  await startRequestPromise;
  await expect(page.getByText("SYNCING", { exact: true })).toBeVisible();
  await expect(page.getByText("00:01", { exact: true })).toBeVisible();
  expect(startResponseFinished).toBe(false);
  await expect(page.getByText("ACTIVE", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Pause" })).toBeEnabled();
  expect(startResponseFinished).toBe(false);
  releaseStartResponse();
  await expect.poll(() => startResponseFinished).toBe(true);
});

test("active review timer shows which action is pending", async ({ page }) => {
  const sessionId = "22222222-2222-4222-8222-222222222222";
  let session: components["schemas"]["TimeSessionDto"] = {
    id: sessionId,
    programId: "program-1",
    subjectId: null,
    lessonId: null,
    activityType: "review",
    activityId: null,
    status: "active",
    startedAt: "2026-12-24T08:00:00.000Z",
    lastHeartbeatAt: "2026-12-24T08:00:00.000Z",
    pausedAt: null,
    endedAt: null,
    activeSeconds: 12,
    serverTime: "2026-12-24T08:00:12.000Z",
    heartbeatTimeoutSeconds: 150,
    recommendedHeartbeatSeconds: 30,
  };

  await page.route("http://localhost:4000/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    let body: unknown = [];

    if (pathname === "/auth/me") {
      body = {
        id: "reviewee-1",
        email: "reviewee@example.test",
        fullName: "Reviewee",
        nickname: "Reviewee",
        role: "reviewee",
        targetExamDate: null,
        avatarUrl: null,
      };
    } else if (pathname === "/auth/portal-access") {
      body = { capabilities: [], staffRoles: [] };
    } else if (pathname === "/programs/registrations") {
      body = [{ programId: "program-1", code: "CE", name: "Civil Engineering" }];
    } else if (pathname === "/progress/programs/program-1") {
      body = {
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
      body = {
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
      body = [];
    } else if (pathname === "/planner/programs/program-1") {
      body = { setupCompleted: false, studyTechnique: "normal" };
    } else if (pathname === "/learning/time-sessions/summary") {
      body = {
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
      body = session;
    } else if (pathname === `/learning/time-sessions/${sessionId}/pause`) {
      await new Promise((resolve) => setTimeout(resolve, 300));
      session = {
        ...session,
        status: "paused",
        pausedAt: "2026-12-24T08:00:13.000Z",
      };
      body = session;
    }

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(body),
    });
  });

  await page.goto("/progress");
  const pauseButton = page.getByRole("button", { name: "Pause" });
  await expect(pauseButton).toBeEnabled();
  await pauseButton.click();
  await expect(page.getByRole("button", { name: "Pausing..." })).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Stop & save" }),
  ).toBeDisabled();
  await expect(page.getByRole("button", { name: "Resume" })).toBeEnabled();
});

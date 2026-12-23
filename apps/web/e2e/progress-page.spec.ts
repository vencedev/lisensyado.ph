import { expect, test } from "@playwright/test";

test("progress page omits recommendation cards", async ({ page }) => {
  await page.route("http://localhost:4000/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    let body: unknown = [];

    if (pathname === "/learning/time-sessions/active") {
      body = null;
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
        overallReadinessPct: 64,
        subjects: [],
        recentExams: [],
      };
    } else if (pathname === "/progress/analytics/overview") {
      body = {
        programId: "program-1",
        programCode: "CE",
        programName: "Civil Engineering",
        readiness: {
          readinessScore: 64,
          confidenceLevel: "medium",
          confidenceExplanation: "Based on current activity.",
          mastery: { practiceAveragePct: 72 },
          disclaimer: null,
        },
        subjects: [],
        recommendations: [
          {
            id: "recommendation-1",
            programId: "program-1",
            recommendationType: "practice",
            reasonCode: "LOW_RECENT_ACCURACY",
            targetType: "practice",
            targetId: "practice",
            title: "Try this recommended action",
            description: "Practice a weak subject.",
            priority: 1,
            status: "active",
            feedback: null,
            createdAt: "2026-12-23T00:00:00.000Z",
            updatedAt: "2026-12-23T00:00:00.000Z",
          },
        ],
      };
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

  const analyticsLoaded = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/progress/analytics/overview",
  );
  await page.goto("/progress");
  await analyticsLoaded;

  await expect(page.getByText("Readiness Estimate")).toBeVisible();
  await expect(page.getByText("Daily Study Time (Last 7 Days)")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Recommended Next Actions" }),
  ).toHaveCount(0);
  await expect(page.getByText("Try this recommended action")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Open activity" })).toHaveCount(
    0,
  );
});

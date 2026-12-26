import { expect, test } from "@playwright/test";

for (const reduced of [false, true]) {
  test(`task XP and profile feedback with reduced motion ${reduced}`, async ({
    page,
  }) => {
    await page.emulateMedia({
      reducedMotion: reduced ? "reduce" : "no-preference",
    });
    if (reduced) await page.setViewportSize({ width: 390, height: 844 });
    let logged = false;
    let reviewed = false;
    let refreshes = 0;
    let fail = true;
    await page.route("http://localhost:4000/**", async (route) => {
      const path = new URL(route.request().url()).pathname;
      let json: unknown = [];
      if (path === "/auth/me")
        json = {
          id: "u",
          role: "reviewee",
          fullName: "Test Student",
          email: "student@example.org",
          targetExamDate: "2028-04-20",
        };
      if (path === "/auth/portal-access")
        json = { capabilities: [], staffRoles: [] };
      if (path === "/programs/registrations")
        json = [{ programId: "p", code: "CE", name: "Civil Engineering" }];
      if (path === "/learning/streak/check-in") {
        if (fail) {
          fail = false;
          return route.fulfill({ status: 500, json: {} });
        }
        logged = true;
      }
      if (path.startsWith("/learning/streak"))
        json = { streakCount: Number(logged), checkedInToday: logged };
      if (path.endsWith("/overview"))
        json = {
          topics: [],
          lessons: [],
          flashcards: [
            {
              id: "old-card",
              sourceLessonId: "l",
              subjectCode: "CE",
              subjectId: "topic",
              front: "Old",
              back: "Answer",
              lastRating: "good",
            },
            {
              id: "a",
              sourceLessonId: "l",
              subjectId: "topic",
              subjectCode: "CE",
              front: "Question",
              back: "Answer",
              lastRating: reviewed ? "good" : null,
            },
          ],
          practiceQuestions: [],
        };
      if (path === "/exams/programs/p")
        json = {
          exams: [
            {
              id: "mock",
              title: "Mock board",
              description: "Review",
              durationMinutes: 90,
              examType: "mock_board",
            },
            {
              id: "unranked",
              title: "Unranked",
              description: "Review",
              durationMinutes: 90,
              examType: "other",
            },
          ],
          recentAttempts: [],
        };
      if (path === "/planner/programs/p")
        json = {
          setupCompleted: true,
          setupCompletedAt: "2026-12-02",
          boardExamDate: "2028-04-20",
          studyTechnique: "normal",
          schedule: [],
        };
      if (path === "/learning/practice/diagnostics/latest")
        json = {
          status: "submitted",
          submittedAt: "2026-12-01",
          questions: [],
        };
      if (path === "/planner/programs/p/schedule") {
        const scheduledDate = new Date().toLocaleDateString("en-CA", {
          timeZone: "Asia/Manila",
        });
        json = [
          {
            id: "schedule",
            itemType: "lesson",
            title: "Study Lesson: Statics",
            subjectCode: "CE",
            scheduledDate,
            targetMinutes: 20,
          },
        ];
      }
      if (path.endsWith("/today"))
        json = {
          status: "ok",
          items: [
            {
              id: "2",
              kind: "today_task",
              title: "Flashcards: Statics",
              subtitle: "CE",
              href: "/flash-cards?lessonId=l",
            },
            {
              id: "1",
              kind: "today_task",
              title: "Study Lesson: Statics",
              subtitle: "CE",
              href: "/modules?lessonId=l",
            },
          ],
        };
      if (path === "/learning/flashcards/a/review") reviewed = true;
      if (path === "/progress/programs/p/xp") refreshes++;
      if (path === "/progress/programs/p/xp")
        json = {
          seasonId: "s",
          total: reviewed ? 40 : logged ? 35 : 20,
          lesson: 20,
          flashcard: 5,
          checkin: 15,
          perCorrect: 5,
          checkedToday: logged,
          lessonIds: [],
          flashcardIds: reviewed ? ["old-card", "a"] : ["old-card"],
          exams: [{ examId: "mock", award: 80, earned: null }],
        };
      await route.fulfill({ json });
    });
    await page.addLocatorHandler(
      page.getByRole("button", { name: "Close prayer" }),
      (button) => button.click(),
    );
    await page.goto("/");
    const total = page.locator("[data-xp-target]");
    await expect(total).toHaveText("20 XP");
    const avatar = page.getByRole("button", { name: /open profile menu/i });
    const box = await avatar.boundingBox();
    const badgeBox = await total.boundingBox();
    expect(
      Math.abs(badgeBox!.x + badgeBox!.width / 2 - box!.x - box!.width / 2),
    ).toBeLessThan(2);
    expect(badgeBox!.y).toBeGreaterThanOrEqual(box!.y + box!.height - 3);
    await expect(total).toHaveCSS("position", "absolute");
    await expect(
      page.getByText(/10 XP for completion .*20 XP total for 100% mastery/),
    ).toBeVisible();
    await expect(page.getByText(/5 XP earned\s+.*Earn 5 XP/)).toBeVisible();
    await expect(page.getByText("Earn 15 XP", { exact: true })).toBeVisible();
    const button = page.getByRole("button", { name: /Log Today's Review/i });
    await button.click();
    await expect(button).toBeEnabled();
    await expect(total).toHaveText("20 XP");
    await button.click();
    await expect(total).toHaveText("35 XP");
    await expect(page.getByText("15 XP earned", { exact: true })).toBeVisible();
    await expect(
      page.getByText("15 XP earned. Season total 35 XP."),
    ).toHaveCount(1);
    const badge = page.getByText("+15 XP", { exact: true });
    if (reduced) await expect(badge).toHaveCount(0);
    else {
      await expect(badge).toHaveCSS("opacity", "1");
      await expect(badge).toHaveCSS("opacity", "0");
    }
    await page.getByRole("button", { name: /open profile menu/i }).click();
    await expect(page.getByText(/This season .*35 XP/)).toBeVisible();
    await page.reload();
    await expect(total).toHaveText("35 XP");
    await expect(badge).toHaveCount(0);
    await page.goto("/mock-exams");
    await expect(
      page.getByText("Earn 80 XP + 5 per correct answer"),
    ).toBeVisible();
    await expect(page.getByText("0 XP", { exact: true })).toBeVisible();
    await page.goto("/planner");
    await expect(
      page
        .getByRole("article")
        .filter({ hasText: "Statics" })
        .getByText(/10 XP for completion .*20 XP total for 100% mastery/),
    ).toBeVisible();
    await page.goto("/flash-cards?lessonId=l");
    await expect(page.locator(".flip-front-body h3")).toBeVisible();
    await expect(total).toHaveText("35 XP");
    if (await page.getByText("5 XP earned", { exact: true }).isVisible())
      await page.getByRole("button", { name: "Next card" }).click();
    await expect(page.getByText("Earn 5 XP", { exact: true })).toBeVisible();
    const rate = page.getByRole("button", { name: /^good$/i });
    await rate.click();
    await expect(total).toHaveText("40 XP");
    await expect(page.getByText("5 XP earned", { exact: true })).toBeVisible();
    await page.reload();
    await expect(total).toHaveText("40 XP");
    const before = refreshes;
    await rate.click();
    await expect.poll(() => refreshes).toBeGreaterThan(before);
    await expect(total).toHaveText("40 XP");
    await expect(page.getByText("+5 XP", { exact: true })).toHaveCount(0);
  });
}

test("admin rewards are program-specific and preview half-credit before saving", async ({
  page,
}) => {
  let rewards = { lesson: 20, flashcard: 5, checkin: 15, perCorrect: 5 };
  let award = 50;
  await page.route("http://localhost:4000/**", async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    let json: unknown = [];
    if (path === "/auth/me")
      json = {
        id: "admin",
        role: "admin",
        email: "admin@example.org",
        fullName: "Admin User",
      };
    if (path === "/auth/portal-access")
      json = {
        capabilities: ["leaderboards.view", "exams.manage_classifications"],
        staffRoles: [],
      };
    if (path === "/programs")
      json = [
        { id: "p", code: "CE", name: "Civil Engineering" },
        { id: "other", code: "EE", name: "Electrical Engineering" },
      ];
    if (path.endsWith("/leaderboard-management"))
      json = {
        currentSeason: null,
        rewards: path.includes("/other/")
          ? { ...rewards, lesson: 100 }
          : rewards,
        exams: [
          {
            id: "exam",
            title: "Board exam",
            examType: "mock_board",
            isPublished: true,
            xpAward: award,
          },
        ],
      };
    if (path === "/admin/programs/p/xp-rewards" && req.method() === "PATCH") {
      rewards = req.postDataJSON();
      json = rewards;
    }
    if (path === "/admin/exams/exam/xp-award" && req.method() === "PATCH") {
      award = req.postDataJSON().xpAward;
      json = { xpAward: award };
    }
    await route.fulfill({ json });
  });
  await page.goto("/admin/rewards");
  await expect(
    page.getByRole("link", { name: "Rewards", exact: true }).first(),
  ).toBeVisible();
  const form = page.getByRole("form", { name: "XP rewards" });
  const lesson = form.getByLabel("Perfect Lesson Mastery Check");
  await lesson.fill("21");
  await expect(form).toContainText("10.5 XP");
  await form.getByLabel("Daily check-in").fill("0");
  await form.getByLabel("First review of each flashcard").fill("3");
  await form.getByLabel("Correct answer on best exam attempt").fill("8");
  await form.getByRole("button", { name: "Save XP rewards" }).click();
  await expect(form.getByText("XP rewards saved.")).toBeVisible();
  expect(rewards).toEqual({
    lesson: 21,
    flashcard: 3,
    checkin: 0,
    perCorrect: 8,
  });
  await page.getByLabel("XP award for Board exam").fill("65");
  await page.getByRole("button", { name: "Save XP award" }).click();
  await expect(page.getByText("Award saved.")).toBeVisible();
  expect(award).toBe(65);
  await page
    .getByRole("combobox", { name: "Program", exact: true })
    .selectOption("other");
  await expect(lesson).toHaveValue("100");
  await page.reload();
  await expect(lesson).toHaveValue("21");
});

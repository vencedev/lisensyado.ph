import { expect, test } from "@playwright/test";

test.describe("Lisensyado E2E journeys", () => {
  test("unauthenticated / redirects to /login", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/login$/);
    await expect(
      page.getByRole("heading", { name: /Sign in to Lisensyado/i }),
    ).toBeVisible();
  });

  test("dark theme covers dashboard surfaces and sidebar labels transition", async ({
    page,
  }) => {
    await page.route("http://localhost:4000/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      const data =
        pathname === "/auth/me"
          ? {
              id: "theme-test-user",
              email: "theme-test@lisensyado.ph",
              fullName: "Theme Test",
              role: "reviewee",
              targetExamDate: "2027-04-20",
            }
          : pathname === "/programs/registrations"
            ? [
                {
                  programId: "theme-test-program",
                  code: "CE",
                  name: "Civil Engineering",
                },
              ]
            : pathname === "/learning/streak"
              ? { streakCount: 0, checkedInToday: false }
              : pathname === "/learning/programs/theme-test-program/overview"
                ? { lessons: [], practiceQuestions: [], flashcards: [] }
                : pathname === "/exams/programs/theme-test-program"
                  ? { exams: [], recentAttempts: [] }
                  : [];
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: /Kunti nalang/i })).toBeVisible();

    await page.getByRole("button", { name: "Toggle dark mode" }).dispatchEvent(
      "click",
    );
    await expect(page.locator("[data-theme]")).toHaveAttribute(
      "data-theme",
      "dark",
    );
    await expect(page.locator("article").first()).toHaveCSS(
      "background-color",
      "rgb(29, 45, 35)",
    );
    await expect(page.getByLabel("Target exam date")).toHaveCSS(
      "background-color",
      "rgb(40, 62, 48)",
    );

    await page.getByRole("button", { name: "Expand sidebar" }).dispatchEvent(
      "click",
    );
    const overviewLabel = page
      .getByRole("link", { name: "Overview" })
      .locator("span")
      .last();
    await page.waitForTimeout(100);
    const labelOpacity = Number(
      await overviewLabel.evaluate((el) => getComputedStyle(el).opacity),
    );
    expect(labelOpacity).toBeGreaterThan(0);
    expect(labelOpacity).toBeLessThan(1);
    await expect(overviewLabel).toHaveCSS("opacity", "1");

    await page.goto("/login");
    await expect(page.locator("html")).toHaveClass(/dark/);
    await expect(page.locator(".auth-hero-item").first()).toHaveCSS(
      "background-color",
      "rgb(29, 45, 35)",
    );

    await page.goto("/instructor");
    const roleNotice = page.getByText(
      "Instructor or Admin role is required to author lessons, questions, and flashcards.",
    );
    await expect(roleNotice).toBeVisible();
    await expect(roleNotice).toHaveCSS(
      "background-color",
      "rgb(20, 32, 23)",
    );
  });

  test("reviewee registration, program, learning, formal exam, billing chat, and admin guard", async ({
    page,
  }) => {
    const uniqueEmail = `e2e_${Date.now()}@lisensyado.ph`;

    // 1. Register (selecting Program + Target Exam Schedule)
    await page.goto("/register");
    await page.getByLabel("Full name").fill("E2E Reviewee");
    await page.getByRole("button", { name: /CE — Civil Engineering/i }).click();
    await page.getByLabel("Target Exam Schedule").fill("2027-04-20");
    await page.getByLabel("Email").fill(uniqueEmail);
    await page.getByLabel("Password", { exact: true }).fill("password123");
    await page.getByRole("button", { name: "Create account" }).click();

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByText("Welcome back, E2E Reviewee")).toBeVisible();

    // 1b. Daily Streak check-in
    await page.getByRole("button", { name: "Log Today's Review" }).click();
    await expect(
      page.getByRole("button", { name: "Logged for Today!" }),
    ).toBeVisible();

    // 2. Open Subjects & Lessons from dashboard
    await page.getByRole("link", { name: /Start Learning/i }).click();
    await expect(page).toHaveURL(/\/modules$/);

    // 3. Subjects -> Lessons, Practice, Flashcards, Question Bank, Mock Exams
    await page.getByRole("button", { name: /MSTE/i }).first().click();
    await page.getByRole("button", { name: "Mark complete" }).first().click();
    await expect(page.getByRole("button", { name: "Completed" })).toBeVisible();

    await page.goto("/practice");
    await page.getByRole("button", { name: "PHP 11,664.00" }).click();
    await page.getByRole("button", { name: "Check answer" }).first().click();
    await expect(page.getByText(/Correct!/i)).toBeVisible();

    await page.goto("/flash-cards");
    await page.getByRole("button", { name: /Flip card to reveal answer/i }).click();
    await page.getByRole("button", { name: "good" }).first().click();

    await page.goto("/question-bank");
    await expect(page.getByText(/PHP 10,000 is invested/i)).toBeVisible();

    // 4. Formal Exam
    await page.goto("/mock-exams");
    await page.getByRole("button", { name: "Start formal exam" }).first().click();
    await expect(page).toHaveURL(/\/exams\//);
    await page.getByRole("button", { name: "PHP 11,664.00" }).click();
    await expect(page.getByText("Saved")).toBeVisible();
    await page.getByRole("button", { name: "Submit formal exam" }).click();
    await expect(page.getByText(/Score: 1 \/ 2/i)).toBeVisible();

    // 5. Billing & Support Chat
    await page.goto("/billing");
    await expect(page.getByText(/PHP 1499 · 180 days/i)).toBeVisible();
    await page.getByPlaceholder("Write a message...").fill("Hello from E2E");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.getByText("Hello from E2E")).toBeVisible();

    // 6. Admin guard
    await page.goto("/admin/payments");
    await expect(
      page.getByRole("heading", { name: "Admin access required" }),
    ).toBeVisible();
  });
});

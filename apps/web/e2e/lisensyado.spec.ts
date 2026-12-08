import { expect, test } from "@playwright/test";

test.describe("Lisensyado E2E journeys", () => {
  test("unauthenticated / redirects to /login", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/login$/);
    await expect(
      page.getByRole("heading", { name: /Sign in to Lisensyado/i }),
    ).toBeVisible();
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

import { expect, test } from "@playwright/test";

test("shows the Lisensyado signature loader during page navigation", async ({
  page,
}) => {
  await page.route("http://localhost:4000/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    const body =
      pathname === "/auth/me"
        ? {
            id: "loading-user",
            email: "loading@example.test",
            fullName: "Loading User",
            nickname: "Loading User",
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

  await page.goto("/progress", { waitUntil: "domcontentloaded" });

  const loader = page.locator(".lisensyado-loading--overlay");
  await expect(loader).toBeVisible();
  await expect(loader).toBeHidden();

  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(loader).toBeVisible();
  await expect(loader).toBeHidden();

  await page.getByRole("link", { name: "Complete onboarding" }).click();

  await expect(loader).toBeVisible();
  await expect(page).toHaveURL(/\/onboarding$/);
  await expect(loader).toBeHidden();
});

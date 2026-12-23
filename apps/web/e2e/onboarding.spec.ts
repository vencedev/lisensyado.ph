import { expect, test } from "@playwright/test";

test("onboarding explains planner defaults and lets the user skip", async ({
  page,
}) => {
  let onboardingSaved = false;
  let plannerSetupRequests = 0;

  await page.route("http://localhost:4000/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    let data: unknown = [];

    if (pathname === "/auth/me") {
      data = {
        id: "onboarding-test-user",
        email: "onboarding-test@lisensyado.ph",
        fullName: "Onboarding Test",
        nickname: null,
        role: "reviewee",
        targetExamDate: onboardingSaved ? "2027-04-20" : null,
        avatarUrl: null,
      };
    } else if (pathname === "/auth/portal-access") {
      data = { capabilities: [], staffRoles: [] };
    } else if (pathname === "/programs") {
      data = [
        {
          id: "program-1",
          code: "CE",
          name: "Civil Engineering",
          subjects: [],
        },
      ];
    } else if (pathname === "/programs/registrations" && onboardingSaved) {
      data = [
        {
          programId: "program-1",
          code: "CE",
          name: "Civil Engineering",
          registeredAt: "2026-12-10T00:00:00.000Z",
        },
      ];
    } else if (pathname === "/programs/onboarding") {
      onboardingSaved = true;
    } else if (pathname.startsWith("/planner/programs/")) {
      plannerSetupRequests += 1;
    }

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(data),
    });
  });

  await page.goto("/onboarding");
  await page.getByRole("button", { name: "Select Program" }).click();
  await page
    .getByRole("radio", { name: /CE — Civil Engineering/ })
    .click();
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(
    page.getByRole("heading", { name: "Your Study Planner" }),
  ).toBeVisible();
  await expect(page.getByText("Chop suey", { exact: true })).toBeVisible();
  await expect(page.getByText("Pomodoro", { exact: true })).toBeVisible();
  await expect(page.getByText(/change them anytime in the Study Planner/)).toBeVisible();
  await expect(page.getByLabel("Daily study target (minutes)")).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Take a Readiness Check" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Go to Study Planner" }),
  ).toHaveAttribute("href", "/planner");
  expect(plannerSetupRequests).toBe(0);

  await page.getByRole("button", { name: "Skip for now" }).click();
  await expect(page).toHaveURL("/");
});

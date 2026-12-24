import { expect, test } from "@playwright/test";

test("onboarding explains planner defaults and lets the user skip", async ({
  page,
}) => {
  let onboardingSaved = false;
  let plannerSetupRequests = 0;
  let nickname: string | null = null;
  let schoolName: string | null = null;

  await page.route("http://localhost:4000/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    let data: unknown = [];

    if (pathname === "/auth/me") {
      data = {
        id: "onboarding-test-user",
        email: "onboarding-test@lisensyado.ph",
        fullName: "Onboarding Test",
        nickname,
        schoolName,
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
    } else if (pathname === "/users/me/onboarding-profile") {
      const body = route.request().postDataJSON();
      nickname = body.nickname;
      schoolName = body.schoolName;
      data = {
        id: "onboarding-test-user",
        email: "onboarding-test@lisensyado.ph",
        fullName: "Onboarding Test",
        nickname,
        schoolName,
        role: "reviewee",
        targetExamDate: null,
        avatarUrl: null,
      };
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
  await expect(page.getByLabel("Nickname", { exact: true })).toHaveAttribute(
    "required",
    "",
  );
  await expect(
    page.getByLabel("School name", { exact: true }),
  ).toHaveAttribute("required", "");
  await page.getByLabel("Nickname", { exact: true }).fill("Onboarding Test");
  const schoolInput = page.getByLabel("School name", { exact: true });
  await schoolInput.fill("University of the Philippines-Los Baños");
  const suggestion = page.getByRole("option", {
    name: "University of the Philippines-Los Baños",
  });
  await expect(suggestion).toBeVisible();
  await suggestion.click();
  await page.getByRole("button", { name: "Select Program" }).click();
  await page
    .getByRole("radio", { name: /CE — Civil Engineering/ })
    .click();
  const profileSaved = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/users/me/onboarding-profile" &&
      response.request().method() === "PATCH",
  );
  await page.getByRole("button", { name: "Continue" }).click();
  await profileSaved;
  expect(nickname).toBe("Onboarding Test");
  expect(schoolName).toBe("University of the Philippines-Los Baños");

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

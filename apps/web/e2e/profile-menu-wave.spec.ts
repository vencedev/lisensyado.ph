import { expect, test } from "@playwright/test";

test("profile avatar ripple stops after the profile menu is opened", async ({
  page,
}) => {
  const profile = {
    id: "profile-wave-test-user",
    email: "profile-wave@example.test",
    fullName: "Profile Wave",
    nickname: "PW",
    role: "reviewee",
    targetExamDate: "2027-04-20",
    avatarUrl: null,
  };

  await page.route("http://localhost:4000/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    const body =
      pathname === "/auth/me"
        ? profile
        : pathname === "/auth/portal-access"
          ? { capabilities: [], staffRoles: [] }
          : pathname === "/programs/registrations"
            ? [
                {
                  programId: "profile-wave-program",
                  code: "CE",
                  name: "Civil Engineering",
                },
              ]
            : pathname === "/learning/streak"
              ? { streakCount: 0, checkedInToday: false }
              : pathname ===
                  "/learning/programs/profile-wave-program/overview"
                ? { lessons: [], practiceQuestions: [], flashcards: [] }
                : pathname === "/exams/programs/profile-wave-program"
                  ? { exams: [], recentAttempts: [] }
                  : [];

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(body),
    });
  });

  await page.goto("/");

  const profileTrigger = page.getByRole("button", {
    name: "Open profile menu for PW",
  });
  await expect(profileTrigger).toBeVisible();
  await expect(profileTrigger.locator(".profile-menu-wave")).toHaveCount(2);
  const firstWave = profileTrigger.locator(".profile-menu-wave").first();
  await expect(firstWave).toHaveCSS("animation-name", "profile-menu-wave");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(firstWave).toHaveCSS("animation-name", "none");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(firstWave).toHaveCSS("animation-name", "profile-menu-wave");

  await profileTrigger.dispatchEvent("click");

  await expect(profileTrigger.locator(".profile-menu-wave")).toHaveCount(0);
  await expect(page.getByRole("dialog", { name: "Profile menu" })).toBeVisible();
});

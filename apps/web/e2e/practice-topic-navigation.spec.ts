import { expect, test } from "@playwright/test";

test("closing a child topic returns to its parent popup", async ({ page }) => {
  const overview = {
    topics: [
      {
        id: "topic-parent",
        parentId: null,
        code: "PARENT",
        name: "Parent Topic",
        description: "",
        sortOrder: 0,
        children: [
          {
            id: "topic-child",
            parentId: "topic-parent",
            code: "CHILD",
            name: "Child Topic",
            description: "",
            sortOrder: 0,
            children: [],
          },
        ],
      },
    ],
    lessons: [],
    practiceQuestions: [],
    flashcards: [],
  };

  await page.route("http://localhost:4000/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    const body =
      pathname === "/auth/me"
        ? {
            id: "reviewee-1",
            email: "reviewee@example.test",
            fullName: "Test Reviewee",
            nickname: null,
            role: "reviewee",
            targetExamDate: "2027-04-20",
          }
        : pathname === "/auth/portal-access"
          ? { capabilities: [], staffRoles: [] }
          : pathname === "/programs/registrations"
            ? [
                {
                  programId: "program-1",
                  code: "CE",
                  name: "Civil Engineering",
                },
              ]
            : pathname === "/learning/programs/program-1/overview"
              ? overview
              : [];

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(body),
    });
  });

  await page.goto("/practice");

  await page
    .getByRole("button", { name: /PARENT.*Parent Topic/ })
    .click();
  const parentDialog = page.getByRole("dialog", {
    name: "PARENT · Parent Topic",
  });
  await expect(parentDialog).toBeVisible();

  await parentDialog
    .getByRole("button", { name: /CHILD.*Child Topic/ })
    .click();
  await expect(
    page.getByRole("dialog", { name: "CHILD · Child Topic" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Close" }).click();
  await expect(parentDialog).toBeVisible();

  await page.getByRole("button", { name: "Close" }).click();
  await expect(parentDialog).toBeHidden();
});

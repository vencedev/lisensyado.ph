import { expect, test } from "@playwright/test";

test("exam requirements and coverage open in a dismissible popup", async ({
  page,
}) => {
  const examProgram = {
    document_metadata: {
      title: "Civil Engineers Licensure Examination",
      regulatory_board: "Professional Regulatory Board of Civil Engineering",
      exam_dates: ["2026-09-26", "2026-09-27"],
    },
    general_instructions: {
      reporting_and_verification: ["Verify your room assignment."],
    },
    schedule: [
      {
        day: "Day 1",
        date: "2026-09-26",
        sessions: [
          {
            time_start: "8:00 AM",
            time_end: "12:00 PM",
            subject: "Mathematics",
            relative_weight_percent: 30,
            topics: ["Algebra"],
          },
        ],
      },
    ],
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
            : pathname === "/programs"
              ? [
                  {
                    id: "program-1",
                    code: "CE",
                    name: "Civil Engineering",
                    description: "",
                    examGuidelines: null,
                    examCoverage: null,
                    examProgram,
                    subjects: [],
                  },
                ]
              : pathname === "/learning/programs/program-1/overview"
                ? {
                    topics: [],
                    lessons: [],
                    practiceQuestions: [],
                    flashcards: [],
                  }
                : pathname === "/exams/programs/program-1"
                  ? { exams: [], recentAttempts: [] }
                  : [];

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(body),
    });
  });

  await page.goto("/mock-exams");

  const openButton = page.getByRole("button", {
    name: /Exam Requirements & Coverage/,
  });
  await expect(openButton).toBeVisible();
  await openButton.click();

  const dialog = page.getByRole("dialog", {
    name: "Exam Requirements & Coverage",
  });
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByRole("heading", {
      name: "Civil Engineers Licensure Examination",
    }),
  ).toBeVisible();

  await dialog.getByRole("button", { name: "Coverage & Schedule" }).click();
  await expect(dialog).toContainText("Mathematics");
  await expect(
    dialog.getByRole("heading", { name: /Day 1.*2026-09-26/ }),
  ).toBeVisible();

  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
  await expect(openButton).toHaveAttribute("aria-expanded", "false");
});

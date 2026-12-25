import { expect, test } from "@playwright/test";

test("shows only plans for the Reviewee's registered Program", async ({
  page,
}) => {
  const plans = [
    {
      id: "ce-plan",
      programId: "program-ce",
      programCode: "CE",
      name: "CE Review Pass",
      description: "",
      pricePhp: 1200,
      durationType: "fixed",
      durationDays: 180,
      seasonalBoardExamDate: null,
      qrImageUrl: "https://storage.example.test/ce-qr.png",
      qrImageDownloadUrl: null,
      paymentLink: null,
    },
    {
      id: "abe-plan",
      programId: "program-abe",
      programCode: "ABE",
      name: "ABE Review Pass",
      description: "",
      pricePhp: 1200,
      durationType: "fixed",
      durationDays: 180,
      seasonalBoardExamDate: null,
      qrImageUrl: "https://storage.example.test/abe-qr.png",
      qrImageDownloadUrl: null,
      paymentLink: null,
    },
  ];

  await page.route("http://localhost:4000/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    let body: unknown = [];
    if (pathname === "/auth/me") {
      body = {
        id: "reviewee-1",
        email: "reviewee@example.test",
        fullName: "Reviewee",
        nickname: "Reviewee",
        role: "reviewee",
        targetExamDate: "2027-03-01",
        avatarUrl: null,
      };
    } else if (pathname === "/auth/portal-access") {
      body = { capabilities: [], staffRoles: [] };
    } else if (pathname === "/programs/registrations") {
      body = [
        {
          programId: "program-ce",
          code: "CE",
          name: "Civil Engineering",
          registeredAt: "2026-01-01T00:00:00.000Z",
        },
      ];
    } else if (pathname === "/payments/plans") {
      body = plans;
    } else if (pathname === "/payments/subscriptions") {
      body = [];
    } else if (pathname === "/auth/login/requests") {
      body = [];
    } else if (pathname === "/chat/unread-count") {
      body = { unreadChatCount: 0 };
    } else if (pathname === "/users/me/presence") {
      body = { mode: "online" };
    }

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(body),
    });
  });

  await page.goto("/billing");

  const planSelect = page.getByRole("combobox", { name: "Select Plan" });
  await expect(page.getByRole("heading", { name: "Choose a plan" })).toBeVisible();
  await expect(planSelect.locator("option")).toHaveCount(1);
  await expect(planSelect.locator("option").first()).toContainText(
    "CE Review Pass",
  );
  await expect(page.getByText("ABE Review Pass", { exact: true })).toHaveCount(
    0,
  );
  await expect(
    page.getByRole("img", { name: "CE Review Pass payment QR code" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Open billing support" }),
  ).toHaveAttribute("href", "/chat?channel=billing");
});

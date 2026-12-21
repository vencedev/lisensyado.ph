import { expect, test } from "@playwright/test";

test("Admin creates subscription plans with payment links or QR images", async ({
  page,
}) => {
  const plans: Array<Record<string, unknown>> = [];
  const createdPlans: Array<Record<string, unknown>> = [];
  const updatedPlans: Array<Record<string, unknown>> = [];
  const deletedPlans: string[] = [];
  let uploadedObjectKey: string | null = null;
  const managePlansCapability = {
    key: "payments.manage_plans",
    name: "Manage Subscription Plans",
    description:
      "Create subscription plans and manage their payment instructions.",
    group: "Payments and support",
    href: "/admin/payments",
    navigationLabel: "Subscription Plans",
  };

  await page.context().route("http://localhost:4000/**", async (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    let body: unknown = [];
    if (pathname === "/auth/me") {
      body = {
        id: "admin-1",
        email: "admin@example.test",
        fullName: "Admin User",
        nickname: null,
        role: "admin",
        targetExamDate: null,
        avatarUrl: null,
      };
    } else if (pathname === "/auth/portal-access") {
      body = { capabilities: ["payments.manage_plans"], staffRoles: [] };
    } else if (pathname === "/admin/staff-roles/capabilities") {
      body = [managePlansCapability];
    } else if (pathname === "/programs") {
      body = [
        {
          id: "program-1",
          code: "CE",
          name: "Civil Engineering",
          description: "",
        },
      ];
    } else if (
      pathname === "/admin/payments/programs/program-1/board-exam-date"
    ) {
      body = { boardExamDate: "2099-11-15" };
    } else if (pathname === "/payments/plans") {
      body = plans;
    } else if (pathname === "/payments/subscriptions") {
      body = [];
    } else if (pathname === "/payments/support-chat") {
      body = { threadId: "thread-1", messages: [] };
    } else if (
      pathname === "/payments/admin/plans/image-upload-url" &&
      request.method() === "POST"
    ) {
      body = {
        uploadUrl: "https://storage.example.test/upload",
        objectKey:
          "subscription-plan-images/123e4567-e89b-42d3-a456-426614174000.png",
      };
    } else if (
      pathname === "/admin/payments/plans" &&
      request.method() === "POST"
    ) {
      const requestBody = request.postDataJSON() as Record<string, unknown>;
      if (requestBody.name === "Simulated API error") {
        await route.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({
            message: "Object storage is not configured",
            statusCode: 503,
          }),
        });
        return;
      }
      createdPlans.push(requestBody);
      const createdPlan = {
        id: `plan-${createdPlans.length}`,
        programId: "program-1",
        programCode: "CE",
        name: requestBody.name,
        description: requestBody.description,
        pricePhp: requestBody.pricePhp,
        durationType: requestBody.durationType,
        durationDays: requestBody.durationDays,
        seasonalBoardExamDate:
          requestBody.durationType === "seasonal" ? "2099-11-15" : null,
        paymentLink:
          typeof requestBody.paymentLink === "string"
            ? requestBody.paymentLink
            : null,
        qrImageUrl: requestBody.imageObjectKey
          ? "https://storage.example.test/payment-image.png"
          : null,
        qrImageDownloadUrl: requestBody.imageObjectKey
          ? "https://storage.example.test/payment-image.png?download=1"
          : null,
      };
      plans.push(createdPlan);
      body = createdPlan;
    } else if (
      pathname === "/admin/payments/plans/plan-1" &&
      request.method() === "PATCH"
    ) {
      const requestBody = request.postDataJSON() as Record<string, unknown>;
      updatedPlans.push(requestBody);
      const plan = plans.find((item) => item.id === "plan-1");
      if (plan) {
        Object.assign(plan, requestBody);
        plan.paymentLink = requestBody.paymentLink ?? null;
        if (requestBody.paymentMethod === "link") plan.qrImageUrl = null;
      }
      body = plan;
    } else if (
      pathname === "/admin/payments/plans/plan-3" &&
      request.method() === "DELETE"
    ) {
      deletedPlans.push("plan-3");
      const index = plans.findIndex((item) => item.id === "plan-3");
      if (index >= 0) plans.splice(index, 1);
      await route.fulfill({ status: 204 });
      return;
    }

    await route.fulfill({
      status: pathname === "/admin/payments/plans" ? 201 : 200,
      contentType: "application/json",
      body: JSON.stringify(body),
    });
  });
  await page.route("https://storage.example.test/upload", async (route) => {
    uploadedObjectKey =
      "subscription-plan-images/123e4567-e89b-42d3-a456-426614174000.png";
    await route.fulfill({ status: 200 });
  });

  await page.goto("/admin/payments");
  await expect(
    page.getByRole("heading", { name: "Subscription Plans" }),
  ).toBeVisible();
  await expect(page.getByLabel("Plan name")).toHaveCount(0);

  const createSubscriptionButton = page.getByRole("button", {
    name: "Create a Subscription",
  });
  await createSubscriptionButton.click();
  const subscriptionDialog = page.getByRole("dialog", {
    name: "Create a Subscription",
  });
  await expect(subscriptionDialog).toBeVisible();
  await subscriptionDialog.getByLabel("Plan name").fill("CE 6-Month Review");
  await subscriptionDialog
    .getByLabel("Description")
    .fill("Access to the full Civil Engineering review program.");
  await subscriptionDialog.getByLabel("Price (PHP)").fill("1200");
  await subscriptionDialog.getByRole("button", { name: "Continue" }).click();
  await subscriptionDialog.getByLabel("Duration (days)").fill("180");
  await subscriptionDialog
    .getByLabel("HTTPS payment link")
    .fill("https://pay.example.test/ce");
  await subscriptionDialog.getByRole("button", { name: "Continue" }).click();
  await expect(subscriptionDialog.getByText("Plan preview")).toBeVisible();
  await expect(subscriptionDialog.getByText("CE 6-Month Review")).toBeVisible();
  await subscriptionDialog.getByRole("button", { name: "Create plan" }).click();
  await expect(page.getByRole("status")).toContainText(
    "CE 6-Month Review created.",
  );
  await expect(subscriptionDialog).toHaveCount(0);
  expect(createdPlans[0]).toMatchObject({
    programId: "program-1",
    name: "CE 6-Month Review",
    description: "Access to the full Civil Engineering review program.",
    pricePhp: 1200,
    durationType: "fixed",
    durationDays: 180,
    paymentLink: "https://pay.example.test/ce",
  });
  expect(createdPlans[0]).not.toHaveProperty("imageObjectKey");

  await createSubscriptionButton.click();
  await expect(subscriptionDialog).toBeVisible();
  await subscriptionDialog.getByLabel("Plan name").fill("CE QR Review");
  await subscriptionDialog
    .getByLabel("Description")
    .fill("Pay by scanning the QR image.");
  await subscriptionDialog.getByLabel("Price (PHP)").fill("800");
  await subscriptionDialog.getByRole("button", { name: "Continue" }).click();
  await subscriptionDialog.getByLabel("Duration (days)").fill("90");
  await subscriptionDialog.getByLabel("Payment method").selectOption("image");
  await subscriptionDialog.locator('input[type="file"]').setInputFiles({
    name: "payment-qr.png",
    mimeType: "image/png",
    buffer: Buffer.from("png"),
  });
  await subscriptionDialog.getByRole("button", { name: "Continue" }).click();
  await subscriptionDialog.getByRole("button", { name: "Create plan" }).click();
  await expect(page.getByRole("status")).toContainText("CE QR Review created.");
  await expect(subscriptionDialog).toHaveCount(0);
  expect(uploadedObjectKey).toBe(
    "subscription-plan-images/123e4567-e89b-42d3-a456-426614174000.png",
  );
  expect(createdPlans[1]).toMatchObject({
    programId: "program-1",
    name: "CE QR Review",
    description: "Pay by scanning the QR image.",
    pricePhp: 800,
    durationType: "fixed",
    durationDays: 90,
    imageObjectKey:
      "subscription-plan-images/123e4567-e89b-42d3-a456-426614174000.png",
  });
  expect(createdPlans[1]).not.toHaveProperty("paymentLink");

  await createSubscriptionButton.click();
  await subscriptionDialog.getByLabel("Plan name").fill("CE Exam Season");
  await subscriptionDialog
    .getByLabel("Description")
    .fill("Access through the upcoming Board Exam.");
  await subscriptionDialog.getByLabel("Price (PHP)").fill("1500");
  await subscriptionDialog.getByRole("button", { name: "Continue" }).click();
  await subscriptionDialog.getByLabel("Plan duration").selectOption("seasonal");
  await expect(subscriptionDialog.getByText("11/15/2099")).toBeVisible();
  await subscriptionDialog
    .getByLabel("HTTPS payment link")
    .fill("https://pay.example.test/season");
  await subscriptionDialog.getByRole("button", { name: "Continue" }).click();
  await expect(
    subscriptionDialog.getByText("Until Board Exam · 2099-11-15"),
  ).toBeVisible();
  await subscriptionDialog.getByRole("button", { name: "Create plan" }).click();
  await expect(page.getByRole("status")).toContainText(
    "CE Exam Season created.",
  );
  expect(createdPlans[2]).toMatchObject({
    programId: "program-1",
    name: "CE Exam Season",
    description: "Access through the upcoming Board Exam.",
    pricePhp: 1500,
    durationType: "seasonal",
    paymentLink: "https://pay.example.test/season",
  });
  expect(createdPlans[2]).not.toHaveProperty("durationDays");

  const originalPlanRow = page
    .getByRole("listitem")
    .filter({ hasText: "CE 6-Month Review" });
  await originalPlanRow.getByRole("button", { name: "Edit" }).click();
  const editDialog = page.getByRole("dialog", {
    name: "Edit Subscription Plan",
  });
  await expect(editDialog.getByLabel("Plan name")).toHaveValue(
    "CE 6-Month Review",
  );
  await editDialog.getByLabel("Plan name").fill("CE 6-Month Review Plus");
  await editDialog.getByRole("button", { name: "Continue" }).click();
  await editDialog.getByRole("button", { name: "Continue" }).click();
  await editDialog.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("status")).toContainText(
    "CE 6-Month Review Plus updated.",
  );
  expect(updatedPlans[0]).toMatchObject({
    programId: "program-1",
    name: "CE 6-Month Review Plus",
    paymentMethod: "link",
    paymentLink: "https://pay.example.test/ce",
  });

  await page.goto("/billing");
  await expect(
    page.getByText("Access to the full Civil Engineering review program."),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Open payment link" }),
  ).toHaveAttribute("href", "https://pay.example.test/ce");
  await page.getByLabel("Select Plan").selectOption("plan-2");
  await expect(
    page.getByRole("img", { name: "CE QR Review payment QR code" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "View QR image" }),
  ).toHaveAttribute("href", "https://storage.example.test/payment-image.png");
  await expect(
    page.getByRole("link", { name: "Download QR code" }),
  ).toHaveAttribute(
    "href",
    "https://storage.example.test/payment-image.png?download=1",
  );
  await expect(
    page.getByRole("link", { name: "Download QR code" }),
  ).toHaveAttribute("download", "");
  await expect(page.getByText("Pay by scanning the QR image.")).toBeVisible();

  await page.goto("/admin/payments");
  const seasonalPlanRow = page
    .getByRole("listitem")
    .filter({ hasText: "CE Exam Season" });
  page.once("dialog", (dialog) => dialog.accept());
  await seasonalPlanRow.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("status")).toContainText(
    "Subscription plan deleted.",
  );
  await expect(
    page.getByRole("listitem").filter({ hasText: "CE Exam Season" }),
  ).toHaveCount(0);
  expect(deletedPlans).toEqual(["plan-3"]);

  await page.getByRole("button", { name: "Create a Subscription" }).click();
  const failedCreateDialog = page.getByRole("dialog", {
    name: "Create a Subscription",
  });
  await failedCreateDialog.getByLabel("Plan name").fill("Simulated API error");
  await failedCreateDialog.getByLabel("Description").fill("Test API errors.");
  await failedCreateDialog.getByLabel("Price (PHP)").fill("1");
  await failedCreateDialog.getByRole("button", { name: "Continue" }).click();
  await failedCreateDialog.getByLabel("Duration (days)").fill("30");
  await failedCreateDialog
    .getByLabel("HTTPS payment link")
    .fill("https://pay.example.test/error");
  await failedCreateDialog.getByRole("button", { name: "Continue" }).click();
  await failedCreateDialog.getByRole("button", { name: "Create plan" }).click();
  await expect(failedCreateDialog.getByRole("alert")).toHaveText(
    "Object storage is not configured",
  );
});

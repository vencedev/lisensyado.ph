import { expect, test } from "@playwright/test";

test("notification menu stays inside a narrow viewport", async ({ page }) => {
  await page.setViewportSize({ width: 324, height: 674 });
  await page.route("http://localhost:4000/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    let data: unknown = [];

    if (pathname === "/auth/me") {
      data = {
        id: "notifications-test-user",
        email: "notifications@example.test",
        fullName: "Notifications Test",
        nickname: "NT",
        role: "reviewee",
        targetExamDate: "2027-04-20",
      };
    } else if (pathname === "/auth/portal-access") {
      data = { capabilities: [], staffRoles: [] };
    } else if (pathname === "/users/me/presence") {
      data = { effectiveStatus: "online" };
    } else if (pathname === "/chat/unread-count") {
      data = { unreadChatCount: 0 };
    } else if (pathname === "/learning/notifications") {
      data = { unreadCount: 0, items: [] };
    }

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(data),
    });
  });

  await page.goto("/chat");
  const trigger = page.getByRole("button", { name: /^Notifications/ });
  await expect(trigger).toBeVisible();
  await trigger.click();

  const panel = page.getByRole("dialog", { name: "Recent updates" });
  await expect(panel).toBeVisible();
  const bounds = await panel.boundingBox();
  const viewport = page.viewportSize();
  if (!bounds || !viewport) {
    throw new Error("Expected the notification panel and viewport to be measurable.");
  }

  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(viewport.width);
});

import { expect, test } from "@playwright/test";

test("global typography scales down on mobile without shrinking small text", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login");

  const heading = page.getByRole("heading", {
    name: "Licensure review, calmly structured.",
  });
  const title = page.getByRole("heading", { name: "Sign in to Lisensyado" });
  const bodyText = page.locator(".text-sm").first();
  await expect(heading).toBeVisible();
  await expect(title).toBeVisible();
  await expect(bodyText).toBeVisible();

  expect(
    await heading.evaluate((element) => getComputedStyle(element).fontSize),
  ).toBe("28px");
  expect(
    await title.evaluate((element) => getComputedStyle(element).fontSize),
  ).toBe("22px");
  expect(
    await bodyText.evaluate((element) => getComputedStyle(element).fontSize),
  ).toBe("14px");

  await page.setViewportSize({ width: 768, height: 900 });
  expect(
    await heading.evaluate((element) => getComputedStyle(element).fontSize),
  ).toBe("36px");
  expect(
    await title.evaluate((element) => getComputedStyle(element).fontSize),
  ).toBe("24px");
});

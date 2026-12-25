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

test.describe("touch device form controls", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });

  test("keeps inputs zoom-free and touch-sized without horizontal overflow", async ({
    page,
  }) => {
    await page.goto("/login");

    const inputs = page.locator(
      'input:not([type="checkbox"], [type="radio"], [type="hidden"])',
    );
    await expect(inputs.first()).toBeVisible();
    const sizes = await inputs.evaluateAll((elements) =>
      elements.map((element) => {
        const style = getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        return {
          fontSize: Number.parseFloat(style.fontSize),
          height: rect.height,
        };
      }),
    );

    for (const size of sizes) {
      expect(size.fontSize).toBeGreaterThanOrEqual(16);
      expect(size.height).toBeGreaterThanOrEqual(44);
    }

    const buttons = await page
      .locator('button:visible:not([aria-label="Open Next.js Dev Tools"])')
      .evaluateAll((elements) =>
        elements.map((element) => {
          const rect = element.getBoundingClientRect();
          return { width: rect.width, height: rect.height };
        }),
      );
    for (const button of buttons) {
      expect(button.width).toBeGreaterThanOrEqual(44);
      expect(button.height).toBeGreaterThanOrEqual(44);
    }

    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
    }
  });
});

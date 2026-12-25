import { expect, test } from "@playwright/test";

test("authors can draw, select, move, and delete diagram objects", async ({
  page,
}) => {
  const contentCapability = {
    key: "content.manage",
    name: "Manage Content",
    description: "Manage lesson content.",
    group: "Learning",
    href: "/admin/content",
    navigationLabel: "Review Materials",
  };
  const lesson = {
    id: "lesson-1",
    subjectId: "subject-1",
    title: "Diagram test",
    summary: "Diagram test",
    bodyMarkdown: "",
    isFreePreview: false,
    estimatedMinutes: 20,
    sortOrder: 0,
    isPublished: false,
  };
  let document = {
    title: "Diagram test",
    blocks: [
      {
        id: "diagram-1",
        type: "diagram",
        svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360"/>',
        alt: "",
        caption: "",
      },
    ],
  };
  let version = 1;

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
      body = { capabilities: ["content.manage"], staffRoles: [] };
    } else if (pathname === "/admin/staff-roles/capabilities") {
      body = [contentCapability];
    } else if (
      pathname === "/content/lessons/lesson-1/editor-lock" &&
      request.method() === "DELETE"
    ) {
      await route.fulfill({ status: 204 });
      return;
    } else if (
      pathname === "/content/lessons/lesson-1/editor-lock"
    ) {
      body = { acquired: true, lockOwner: null, lockExpiresAt: null };
    } else if (
      pathname === "/content/lessons/lesson-1/draft" &&
      request.method() === "PUT"
    ) {
      document = request.postDataJSON().document;
      version += 1;
      body = {
        lesson,
        document,
        version,
        updatedAt: "2026-01-01T00:00:00.000Z",
        lockAcquired: true,
        lockOwner: null,
        lockExpiresAt: null,
      };
    } else if (pathname === "/content/lessons/lesson-1/draft") {
      body = {
        lesson,
        document,
        version,
        updatedAt: "2026-01-01T00:00:00.000Z",
        lockAcquired: true,
        lockOwner: null,
        lockExpiresAt: null,
      };
    } else if (pathname === "/content/programs/program-1/authoring") {
      body = {
        subjects: [
          {
            id: "subject-1",
            parentId: null,
            code: "CE",
            name: "Civil Engineering",
            description: "",
            sortOrder: 0,
          },
        ],
        lessons: [],
        questions: [],
        flashcards: [],
      };
    }

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(body),
    });
  });

  await page.goto(
    "/admin/content/lessons/lesson-1/edit?programId=program-1",
  );
  const canvas = page.getByRole("img", {
    name: "Draw on the diagram canvas",
  });
  await expect(canvas).toBeVisible();
  const getBounds = async () => {
    const bounds = await canvas.boundingBox();
    if (!bounds) throw new Error("Diagram canvas has no visible bounds.");
    return bounds;
  };

  const drag = async (
    startX: number,
    startY: number,
    endX: number,
    endY: number,
  ) => {
    const bounds = await getBounds();
    await page.mouse.move(
      bounds.x + bounds.width * startX,
      bounds.y + bounds.height * startY,
    );
    await page.mouse.down();
    await page.mouse.move(
      bounds.x + bounds.width * endX,
      bounds.y + bounds.height * endY,
      { steps: 5 },
    );
    await page.mouse.up();
  };

  await drag(0.2, 0.2, 0.4, 0.4);
  await drag(0.6, 0.2, 0.8, 0.4);
  const preview = page.getByTitle("Diagram preview");
  await expect(preview).toHaveAttribute("srcdoc", /<rect x="128" y="72"/);
  await expect(preview).toHaveAttribute("srcdoc", /<rect x="384" y="72"/);

  await page.getByRole("button", { name: "Select", exact: true }).click();
  let bounds = await getBounds();
  await page.mouse.click(
    bounds.x + bounds.width * 0.3,
    bounds.y + bounds.height * 0.3,
  );
  await expect(page.getByText("1 object selected")).toBeVisible();

  await page.getByRole("button", { name: "Rectangle select" }).click();
  await drag(0.1, 0.1, 0.9, 0.5);
  await expect(page.getByText("2 objects selected")).toBeVisible();

  await page.getByRole("button", { name: "Select", exact: true }).click();
  await drag(0.3, 0.3, 0.4, 0.4);
  await expect(preview).toHaveAttribute("srcdoc", /<rect x="192" y="108"/);
  await expect(preview).toHaveAttribute("srcdoc", /<rect x="448" y="108"/);

  await page.getByRole("button", { name: "Freeform select" }).click();
  bounds = await getBounds();
  await page.mouse.move(
    bounds.x + bounds.width * 0.25,
    bounds.y + bounds.height * 0.25,
  );
  await page.mouse.down();
  await page.mouse.move(
    bounds.x + bounds.width * 0.6,
    bounds.y + bounds.height * 0.25,
    { steps: 2 },
  );
  await page.mouse.move(
    bounds.x + bounds.width * 0.6,
    bounds.y + bounds.height * 0.6,
    { steps: 2 },
  );
  await page.mouse.move(
    bounds.x + bounds.width * 0.25,
    bounds.y + bounds.height * 0.6,
    { steps: 2 },
  );
  await page.mouse.move(
    bounds.x + bounds.width * 0.25,
    bounds.y + bounds.height * 0.25,
    { steps: 2 },
  );
  await page.mouse.up();
  await expect(page.getByText("1 object selected")).toBeVisible();

  const deleteButton = page.getByRole("button", {
    name: "Delete selected diagram objects",
  });
  await deleteButton.click();
  await expect(preview).not.toHaveAttribute("srcdoc", /<rect x="192" y="108"/);
  await expect(preview).toHaveAttribute("srcdoc", /<rect x="448" y="108"/);

  await page.getByRole("button", { name: "Select", exact: true }).click();
  bounds = await getBounds();
  await page.mouse.click(
    bounds.x + bounds.width * 0.8,
    bounds.y + bounds.height * 0.4,
  );
  await canvas.focus();
  await page.keyboard.press("Delete");
  await expect(preview).not.toHaveAttribute("srcdoc", /<rect x="448" y="108"/);
});

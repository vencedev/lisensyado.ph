import { expect, test } from "@playwright/test";

test.describe("Lisensyado E2E journeys", () => {
  test("admin navigation adapts to mobile and desktop layouts", async ({
    page,
  }) => {
    const instantNavigationErrors: string[] = [];
    page.on("console", (message) => {
      if (
        message.type() === "error" &&
        message.text().includes("Could not validate that a segment")
      ) {
        instantNavigationErrors.push(message.text());
      }
    });

    await page.route("http://localhost:4000/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      const data =
        pathname === "/auth/me"
          ? {
              id: "admin-navigation-user",
              email: "admin-navigation@lisensyado.ph",
              fullName: "Admin Navigation",
              nickname: null,
              role: "admin",
              targetExamDate: null,
              avatarUrl: null,
            }
          : [];
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    });

    await page.goto("/admin/payments");
    await expect(
      page.getByRole("heading", { name: "Payment Proof Queue" }),
    ).toBeVisible();

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/admin/messages");
    const mobileNav = page.getByRole("navigation", {
      name: "Admin mobile navigation",
    });
    await expect(mobileNav).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Payments", exact: true }),
    ).toBeVisible();
    await page.getByRole("link", { name: "Materials", exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/content$/);
    await expect(
      page.getByRole("heading", { name: "Review Materials" }),
    ).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(instantNavigationErrors).toEqual([]);
    await page.getByRole("button", { name: "More navigation options" }).click();
    const moreMenu = page.getByRole("group", {
      name: "More admin functions",
    });
    await expect(
      moreMenu.getByRole("link", { name: "Leaderboards" }),
    ).toBeVisible();
    await expect(
      moreMenu.getByRole("button", { name: "Sign out" }),
    ).toBeVisible();
    await moreMenu.getByRole("link", { name: "Leaderboards" }).click();
    await expect(page).toHaveURL(/\/admin\/leaderboards$/);
    await expect(moreMenu).toBeHidden();

    await page.setViewportSize({ width: 1280, height: 800 });
    const sidebar = page.getByRole("complementary");
    await expect(sidebar).toBeVisible();
    await expect(mobileNav).toBeHidden();
    const expandButton = page.getByRole("button", { name: "Expand sidebar" });
    await expandButton.click();
    await expect(
      page.getByRole("link", { name: "Payment Proofs" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Collapse sidebar" }),
    ).toHaveAttribute("aria-expanded", "true");
  });

  test("admins can publish lessons, attach materials, and preview the learner view", async ({
    page,
  }) => {
    type MockMaterial = {
      id: string;
      title: string;
      type: "pdf" | "image" | "video";
      url: string;
      contentType: string | null;
    };
    type MockLesson = {
      id: "lesson-1";
      subjectId: "subject-1";
      subjectCode: "CE";
      title: "Concrete Design";
      summary: "Design a beam using \\(M_u\\).";
      bodyMarkdown: "Use \\[M_u = \\phi M_n\\] in the design check.";
      isFreePreview: boolean;
      sortOrder: number;
      materials: MockMaterial[];
    };
    const materials: MockMaterial[] = [];
    const lesson: MockLesson = {
      id: "lesson-1",
      subjectId: "subject-1",
      subjectCode: "CE",
      title: "Concrete Design",
      summary: "Design a beam using \\(M_u\\).",
      bodyMarkdown: "Use \\[M_u = \\phi M_n\\] in the design check.",
      isFreePreview: true,
      sortOrder: 0,
      materials: [],
    };
    const authoring = {
      subjects: [{ id: "subject-1", code: "CE", name: "Civil Engineering" }],
      lessons: [] as MockLesson[],
      questions: [] as unknown[],
      flashcards: [] as unknown[],
    };

    await page.route("https://materials.test/**", (route) =>
      route.fulfill({ status: 200, body: "mock PDF" }),
    );
    await page.route("https://upload.test/**", (route) =>
      route.fulfill({ status: 200 }),
    );
    await page.route("http://localhost:4000/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      let data: unknown = [];
      if (pathname === "/auth/me") {
        data = {
          id: "content-admin",
          email: "content-admin@lisensyado.ph",
          fullName: "Content Admin",
          nickname: null,
          role: "admin",
          targetExamDate: null,
          avatarUrl: null,
        };
      } else if (pathname === "/programs") {
        data = [{ id: "program-1", code: "CE", name: "Civil Engineering" }];
      } else if (pathname === "/content/programs/program-1/authoring") {
        data = authoring;
      } else if (
        pathname === "/content/lessons" &&
        route.request().method() === "POST"
      ) {
        authoring.lessons = [{ ...lesson }];
        data = lesson;
      } else if (
        pathname === "/content/lessons/lesson-1/material-upload-url" &&
        route.request().method() === "POST"
      ) {
        const { type } = route.request().postDataJSON() as { type: string };
        const extension = type === "pdf" ? "pdf" : "png";
        data = {
          uploadUrl: "https://upload.test/put",
          objectKey: `lesson-materials/lesson-1/123e4567-e89b-42d3-a456-426614174000.${extension}`,
        };
      } else if (
        pathname === "/content/lessons/lesson-1/materials" &&
        route.request().method() === "POST"
      ) {
        const { objectKey, title } = route.request().postDataJSON() as {
          objectKey: string;
          title: string;
        };
        const material: MockMaterial = objectKey.endsWith(".pdf")
          ? {
              id: "material-pdf",
              title,
              type: "pdf",
              url: "https://materials.test/beam-reference.pdf",
              contentType: "application/pdf",
            }
          : {
              id: "material-image",
              title,
              type: "image",
              url: "https://materials.test/beam-diagram.png",
              contentType: "image/png",
            };
        materials.push(material);
        lesson.materials = materials;
        authoring.lessons = [{ ...lesson }];
        data = material;
      } else if (
        pathname === "/content/lessons/lesson-1/video-links" &&
        route.request().method() === "POST"
      ) {
        const video: MockMaterial = {
          id: "material-video",
          title: "Beam design walkthrough",
          type: "video",
          url: "https://video.example/beam-design",
          contentType: null,
        };
        materials.push(video);
        lesson.materials = materials;
        authoring.lessons = [{ ...lesson }];
        data = video;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    });

    await page.goto("/admin/content");
    await expect(
      page.getByRole("heading", { name: "Review Materials" }),
    ).toBeVisible();
    await page.getByLabel("Lesson title").fill(lesson.title);
    await page.getByLabel("Lesson summary").fill(lesson.summary);
    await page.getByLabel("Lesson content").fill(lesson.bodyMarkdown);
    await page.getByRole("button", { name: "Publish lesson" }).click();
    await expect(page.getByRole("status")).toContainText("Lesson published");
    await expect(
      page.getByRole("heading", { name: /Materials for Concrete Design/ }),
    ).toBeVisible();

    await page.getByLabel("PDF or image file").setInputFiles({
      name: "beam-reference.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("sample PDF data"),
    });
    await page.getByRole("button", { name: "Upload material" }).click();
    await expect(page.getByRole("status")).toContainText("Material added");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.getByLabel("PDF or image file").setInputFiles({
      name: "beam-diagram.png",
      mimeType: "image/png",
      buffer: Buffer.from("sample PNG data"),
    });
    await page.getByRole("button", { name: "Upload material" }).click();
    await expect(page.getByRole("status")).toContainText("Material added");

    await page.getByLabel("Video title").fill("Beam design walkthrough");
    await page
      .getByLabel("Video URL")
      .fill("https://video.example/beam-design");
    await page.getByRole("button", { name: "Add video link" }).click();
    await expect(page.getByRole("status")).toContainText("Video link added");

    const adminPdfButton = page
      .getByRole("button", {
        name: /beam-reference/,
      })
      .first();
    await expect(adminPdfButton).toContainText("beam-reference");
    await expect(adminPdfButton).toContainText("View module");
    await expect(adminPdfButton).not.toContainText("PDF");
    await adminPdfButton.click();
    const adminPdfPreview = page
      .getByRole("region", { name: "PDF preview for beam-reference" })
      .first();
    await expect(adminPdfPreview).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await adminPdfButton.click();
    await expect(adminPdfPreview).toBeHidden();

    const preview = page.getByRole("region", {
      name: "Reviewee lesson preview",
    });
    await preview.getByRole("button", { name: /Concrete Design/ }).click();
    await expect(
      preview.locator("article").getByText("Use", { exact: false }),
    ).toBeVisible();
    const pdfPreviewButton = preview.getByRole("button", {
      name: /beam-reference/,
    });
    await expect(pdfPreviewButton).toHaveAttribute("aria-expanded", "false");
    await expect(pdfPreviewButton).toContainText("View module");
    await pdfPreviewButton.click();
    const pdfPreview = preview.getByRole("region", {
      name: "PDF preview for beam-reference",
    });
    await expect(pdfPreviewButton).toHaveAttribute("aria-expanded", "true");
    await expect(pdfPreview).toBeVisible();
    await expect(pdfPreviewButton).toContainText("beam-reference");
    await expect(pdfPreviewButton).toContainText("Hide module");
    await expect(
      pdfPreview.getByTitle("beam-reference PDF preview"),
    ).toBeVisible();
    await expect(pdfPreview.getByRole("link")).toHaveCount(0);
    await expect(pdfPreview.getByRole("button")).toHaveCount(0);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page).toHaveURL(/\/admin\/content$/);
    const materialBox = await preview
      .getByRole("region", { name: "Lesson materials" })
      .boundingBox();
    const pdfPreviewBox = await pdfPreview.boundingBox();
    expect(materialBox).not.toBeNull();
    expect(pdfPreviewBox).not.toBeNull();
    if (!materialBox || !pdfPreviewBox) {
      throw new Error("Lesson material preview should have a visible layout.");
    }
    expect(pdfPreviewBox.width).toBeGreaterThan(materialBox.width * 0.8);
    await pdfPreviewButton.click();
    await expect(pdfPreviewButton).toHaveAttribute("aria-expanded", "false");
    await expect(pdfPreview).toBeHidden();

    await preview.getByRole("button", { name: /beam-diagram/ }).click();
    const imagePreview = preview.getByRole("region", {
      name: "IMAGE preview for beam-diagram",
    });
    await expect(imagePreview).toBeVisible();
    await expect(
      imagePreview.getByRole("img", { name: "beam-diagram" }),
    ).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(
      preview.getByRole("link", { name: /Beam design walkthrough/ }),
    ).toBeVisible();
    await expect(
      preview.getByRole("button", { name: "Mark complete" }),
    ).toHaveCount(0);
  });

  test("leaderboards use the primary registered Program without a picker", async ({
    page,
  }) => {
    const leaderboardRequests: string[] = [];
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));

    await page.route("https://avatar.test/**", async (route) =>
      route.fulfill({
        status: 200,
        contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><circle cx=".5" cy=".5" r=".5"/></svg>',
      }),
    );
    await page.route("http://localhost:4000/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      let data: unknown = [];
      if (pathname === "/auth/me") {
        data = {
          id: "leaderboard-test-user",
          email: "leaderboard-test@lisensyado.ph",
          fullName: "Leaderboard Test",
          nickname: null,
          role: "reviewee",
          targetExamDate: "2027-04-20",
          avatarUrl: null,
        };
      } else if (pathname === "/programs/registrations") {
        data = [
          {
            programId: "primary-program",
            code: "CE",
            name: "Civil Engineering",
            registeredAt: "2026-12-10T00:00:00.000Z",
          },
          {
            programId: "secondary-program",
            code: "ME",
            name: "Mechanical Engineering",
            registeredAt: "2026-12-11T00:00:00.000Z",
          },
        ];
      } else if (pathname === "/learning/programs/primary-program/overview") {
        data = { lessons: [], practiceQuestions: [], flashcards: [] };
      } else if (
        pathname === "/progress/programs/primary-program/leaderboards/current"
      ) {
        leaderboardRequests.push(pathname);
        data = {
          programId: "primary-program",
          programCode: "CE",
          programName: "Civil Engineering",
          currentSeason: { boardExamDate: "2027-04-20" },
          averageExamScore: [
            {
              rank: 1,
              displayName: "Bhea",
              avatarUrl: "https://avatar.test/bhea.svg",
              value: 50,
              isCurrentUser: true,
            },
          ],
          readiness: [],
          examActivity: [],
        };
      }

      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    });

    await page.goto("/modules");
    await page
      .getByRole("button", { name: "Open profile menu for Leaderboard Test" })
      .click();
    await page.getByRole("link", { name: "Leaderboards" }).click();

    await expect(
      page.getByRole("heading", { name: "Leaderboards", exact: true }),
    ).toBeVisible();
    await expect(page.locator("select")).toHaveCount(0);
    await expect(
      page.getByText("CE · Civil Engineering", { exact: true }),
    ).toBeVisible();
    await expect(
      page.locator('img[src="https://avatar.test/bhea.svg"]'),
    ).toBeVisible();
    await expect(page.getByText("1", { exact: true })).toBeVisible();
    await expect.poll(() => leaderboardRequests.length).toBe(1);
    expect(
      pageErrors.filter((message) => message.includes("Hydration failed")),
    ).toEqual([]);
  });

  test("renders LaTeX throughout learning content", async ({ page }) => {
    const practicePrompt = String.raw`A line has a slope of \(3/4\). What is its angle?`;
    const practiceExplanation = String.raw`Use \(\arctan(3/4)\) to find the angle.`;
    const flashcardAnswer = String.raw`\((1+i)^n\) — converts present worth \(P\) to future worth \(F\) after \(n\) periods.`;

    await page.route("http://localhost:4000/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      const data =
        pathname === "/auth/me"
          ? {
              id: "latex-test-user",
              email: "latex-test@lisensyado.ph",
              fullName: "LaTeX Test",
              nickname: null,
              role: "reviewee",
              targetExamDate: "2027-04-20",
              avatarUrl: null,
            }
          : pathname === "/programs/registrations"
            ? [
                {
                  programId: "latex-test-program",
                  code: "CE",
                  name: "Civil Engineering",
                },
              ]
            : pathname === "/learning/programs/latex-test-program/overview"
              ? {
                  lessons: [
                    {
                      id: "latex-test-lesson",
                      subjectCode: "MSTE",
                      title: "Compound Interest",
                      summary: String.raw`Apply the \(F/P\) factor.`,
                      bodyMarkdown: String.raw`Equivalent value: \[F = P(1+i)^n\]`,
                      isFreePreview: true,
                      locked: false,
                      completed: false,
                    },
                  ],
                  practiceQuestions: [
                    {
                      id: "latex-test-question",
                      subjectCode: "MSTE",
                      type: "mcq",
                      prompt: practicePrompt,
                      choices: [
                        String.raw`\(36.87^\circ\)`,
                        "35 degrees",
                        "40 degrees",
                        "45 degrees",
                      ],
                    },
                  ],
                  flashcards: [
                    {
                      id: "latex-test-card",
                      subjectCode: "MSTE",
                      front: String.raw`Compound Amount Factor \((F/P, i, n)\)`,
                      back: flashcardAnswer,
                      lastRating: null,
                    },
                  ],
                }
              : pathname === "/learning/practice/check"
                ? {
                    correct: false,
                    correctAnswer: String.raw`\(36.87^\circ\)`,
                    explanation: practiceExplanation,
                  }
                : [];

      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    });

    await page.goto("/flash-cards");
    const frontFormula = page.locator(".flip-front-body .katex");
    await expect(frontFormula).toHaveCount(1);
    await page
      .getByRole("button", { name: "Flip card to reveal answer" })
      .click();

    const renderedFormulas = page.locator(".flip-back-body .katex");
    await expect(renderedFormulas).toHaveCount(4);
    await expect(renderedFormulas.first()).toBeVisible();

    await page.goto("/practice");
    await expect(page.locator(".katex")).toHaveCount(2);
    await page
      .locator("button")
      .filter({ has: page.locator(".katex") })
      .first()
      .click();
    await page.getByRole("button", { name: "Check answer" }).click();
    await expect(page.locator(".katex")).toHaveCount(4);

    await page.goto("/question-bank");
    await expect(page.locator(".katex")).toHaveCount(1);

    await page.goto("/learn/latex-test-program?tab=lessons");
    await page.getByRole("button", { name: /MSTE/ }).first().click();
    await expect(page.locator(".katex")).toHaveCount(2);
    await expect(page.locator(".katex-display")).toHaveCount(1);
  });

  test("unauthenticated / redirects to /login", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/login(?:\?.*)?$/);
    await expect(
      page.getByRole("heading", { name: /Sign in to Lisensyado/i }),
    ).toBeVisible();
  });

  test("a revoked session sees a sign-out notice on its next request", async ({
    page,
  }) => {
    const authResponses: number[] = [];
    await page.route("http://localhost:4000/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      if (pathname === "/auth/me") {
        authResponses.push(401);
      }
      await route.fulfill({
        status: pathname === "/auth/me" ? 401 : 200,
        contentType: "application/json",
        body: JSON.stringify(
          pathname === "/auth/me"
            ? { statusCode: 401, message: "Invalid or expired session" }
            : [],
        ),
      });
    });

    await page.goto("/modules");
    await expect.poll(() => authResponses.length).toBeGreaterThan(0);
    await expect(page).toHaveURL(/\/login\?reason=session-ended$/);
    await expect(page.locator('p[role="alert"]')).toContainText(
      "signed out because you signed in on another device",
    );
  });

  test("mobile lesson selectors remain inside the lesson panel", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 383, height: 800 });
    await page.route("http://localhost:4000/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      const data =
        pathname === "/auth/me"
          ? {
              id: "mobile-layout-user",
              email: "mobile-layout@lisensyado.ph",
              fullName: "Mobile Layout",
              nickname: null,
              role: "reviewee",
              targetExamDate: null,
              avatarUrl: null,
            }
          : pathname === "/programs/registrations"
            ? [
                {
                  programId: "mobile-layout-program",
                  code: "CE",
                  name: "Civil Engineering",
                },
              ]
            : pathname === "/learning/programs/mobile-layout-program/overview"
              ? {
                  lessons: [
                    {
                      id: "long-title-lesson",
                      subjectCode: "MSTE",
                      title: "Engineering Economy: Simple & Compound Interest",
                      summary: "Cash-flow equivalence formulas.",
                      bodyMarkdown: "Lesson content.",
                      isFreePreview: true,
                      locked: false,
                      completed: false,
                    },
                  ],
                  practiceQuestions: [],
                  flashcards: [],
                }
              : [];

      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    });

    await page.goto("/modules");
    await page.getByRole("button", { name: /MSTE/ }).first().click();
    const lesson = page.getByRole("button", {
      name: /Engineering Economy: Simple & Compound Interest Free Preview/,
    });
    const box = await lesson.boundingBox();

    if (!box) throw new Error("Lesson selector is not visible");
    expect(box.x + box.width).toBeLessThanOrEqual(384);
  });

  test("mobile navigation expands to show additional app functions", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 383, height: 800 });
    await page.route("http://localhost:4000/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      const data =
        pathname === "/auth/me"
          ? {
              id: "mobile-nav-user",
              email: "mobile-nav@lisensyado.ph",
              fullName: "Mobile Navigation",
              nickname: null,
              role: "reviewee",
              targetExamDate: null,
              avatarUrl: null,
            }
          : [];
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    });

    await page.goto("/modules");
    const moreButton = page.getByRole("button", {
      name: "More navigation options",
    });
    await moreButton.click();

    const moreMenu = page.getByRole("group", {
      name: "More app functions",
    });
    await expect(
      moreMenu.getByRole("link", { name: "Question Bank" }),
    ).toHaveAttribute("href", "/question-bank");
    await expect(
      moreMenu.getByRole("link", { name: "Progress" }),
    ).toBeVisible();
    await expect(
      moreMenu.getByRole("link", { name: "Billing & Chat" }),
    ).toBeVisible();
    await moreMenu.getByRole("link", { name: "Question Bank" }).click();
    await expect(page).toHaveURL(/\/question-bank$/);
    await expect(moreButton).toHaveAttribute("aria-expanded", "false");
  });

  test("login waits for approval before granting access", async ({ page }) => {
    const authenticatedUser = {
      id: "approval-login-user",
      email: "approval-login@lisensyado.ph",
      fullName: "Approval Login",
      nickname: null,
      role: "reviewee",
      targetExamDate: "2027-04-20",
      avatarUrl: null,
    };
    let approved = false;
    let pendingStatusSeen = false;
    await page.route("http://localhost:4000/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      if (pathname === "/auth/login") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            requiresApproval: true,
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
          }),
        });
        return;
      }
      if (pathname === "/programs/registrations") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([
            {
              programId: "approval-program",
              code: "CE",
              name: "Civil Engineering",
              registeredAt: "2026-12-10T00:00:00.000Z",
            },
          ]),
        });
        return;
      }
      if (pathname === "/auth/login/status") {
        if (!approved) pendingStatusSeen = true;
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(
            approved
              ? authenticatedUser
              : {
                  status: "pending",
                  expiresAt: new Date(
                    Date.now() + 24 * 60 * 60 * 1000,
                  ).toISOString(),
                },
          ),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(pathname === "/auth/me" ? authenticatedUser : []),
      });
    });

    await page.goto("/login");
    await page
      .getByLabel("Email", { exact: true })
      .fill("approval-login@gmail.com");
    await page.getByLabel("Password", { exact: true }).fill("correct-pass");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByText("Waiting for approval...")).toBeVisible();
    await expect.poll(() => pendingStatusSeen).toBe(true);
    await expect(page).toHaveURL(/\/login\?approval=1$/);

    approved = true;
    await expect(page).toHaveURL("/", { timeout: 10_000 });
  });

  test("an active device can approve a sign-in and is signed out", async ({
    page,
  }) => {
    const authenticatedUser = {
      id: "approval-device-user",
      email: "approval-device@lisensyado.ph",
      fullName: "Approval Device",
      nickname: null,
      role: "reviewee",
      targetExamDate: "2027-04-20",
      avatarUrl: null,
    };
    let approved = false;
    await page.route("http://localhost:4000/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      if (pathname === "/auth/me") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(authenticatedUser),
        });
        return;
      }
      if (pathname === "/auth/login/requests") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(
            approved
              ? []
              : [
                  {
                    challengeId: "a7fc60be-cf88-4ed8-b8bb-5aa9a7ceaa7d",
                    createdAt: new Date().toISOString(),
                  },
                ],
          ),
        });
        return;
      }
      if (pathname === "/auth/login/approve") {
        approved = true;
        await route.fulfill({ status: 204 });
        return;
      }
      const data =
        pathname === "/programs/registrations"
          ? [
              {
                programId: "approval-device-program",
                code: "CE",
                name: "Civil Engineering",
              },
            ]
          : pathname === "/learning/streak"
            ? { streakCount: 0, checkedInToday: false }
            : pathname === "/learning/programs/approval-device-program/overview"
              ? { lessons: [], practiceQuestions: [], flashcards: [] }
              : pathname === "/exams/programs/approval-device-program"
                ? { exams: [], recentAttempts: [] }
                : [];
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    });

    await page.goto("/");
    const dialog = page.getByRole("alertdialog", {
      name: "New sign-in request",
    });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Approve and sign out" }).click();
    await expect(page).toHaveURL(/\/login\?reason=session-approved$/);
    await expect(
      page.getByText(
        "You approved a sign-in and were signed out on this device.",
      ),
    ).toBeVisible();
  });

  test("a user without the old device can verify the pending sign-in by email", async ({
    page,
  }) => {
    const authenticatedAdmin = {
      id: "email-recovery-admin",
      email: "email-recovery@lisensyado.ph",
      fullName: "Email Recovery",
      nickname: null,
      role: "admin",
      targetExamDate: null,
      avatarUrl: null,
    };
    await page.route("http://localhost:4000/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      if (pathname === "/auth/login") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            requiresApproval: true,
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
          }),
        });
        return;
      }
      if (pathname === "/auth/login/status") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            status: "pending",
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
          }),
        });
        return;
      }
      if (pathname === "/auth/login/email-code") {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            email: "em***@lisensyado.ph",
            expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
          }),
        });
        return;
      }
      if (pathname === "/auth/login/email-code/verify") {
        expect(route.request().postDataJSON()).toEqual({ code: "123456" });
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(authenticatedAdmin),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(pathname === "/auth/me" ? authenticatedAdmin : []),
      });
    });

    await page.goto("/login");
    await page.getByLabel("Email", { exact: true }).fill("em@lisensyado.ph");
    await page.getByLabel("Password", { exact: true }).fill("correct-pass");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByText("Waiting for approval...")).toBeVisible();
    await page.getByRole("button", { name: /Send an email code/i }).click();
    await expect(
      page.getByText(/Code sent to em\*\*\*@lisensyado\.ph/),
    ).toBeVisible();
    await page.getByLabel("Email code").fill("123456");
    await page.getByRole("button", { name: "Verify email code" }).click();
    await expect(page).toHaveURL("/admin/payments");
  });

  test("dark theme covers dashboard surfaces and sidebar labels transition", async ({
    page,
  }) => {
    await page.route("http://localhost:4000/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      const data =
        pathname === "/auth/me"
          ? {
              id: "theme-test-user",
              email: "theme-test@lisensyado.ph",
              fullName: "Theme Test",
              nickname: null,
              role: "reviewee",
              targetExamDate: "2027-04-20",
              avatarUrl: null,
            }
          : pathname === "/programs/registrations"
            ? [
                {
                  programId: "theme-test-program",
                  code: "CE",
                  name: "Civil Engineering",
                },
              ]
            : pathname === "/learning/streak"
              ? { streakCount: 0, checkedInToday: false }
              : pathname === "/learning/programs/theme-test-program/overview"
                ? { lessons: [], practiceQuestions: [], flashcards: [] }
                : pathname === "/exams/programs/theme-test-program"
                  ? { exams: [], recentAttempts: [] }
                  : [];
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    });
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: /Kunti nalang/i }),
    ).toBeVisible();

    await page
      .getByRole("button", { name: "Open profile menu for Theme Test" })
      .dispatchEvent("click");
    await page
      .getByRole("switch", { name: "Dark mode" })
      .dispatchEvent("click");
    await expect(page.locator("[data-theme]")).toHaveAttribute(
      "data-theme",
      "dark",
    );
    await expect(page.locator("article").first()).toHaveCSS(
      "background-color",
      "rgb(29, 45, 35)",
    );
    await expect(page.getByText("2027-04-20")).toBeVisible();
    await expect(
      page.getByRole("textbox", { name: "Target exam date" }),
    ).toHaveCount(0);

    await page
      .getByRole("button", { name: "Expand sidebar" })
      .dispatchEvent("click");
    const overviewLabel = page
      .getByRole("link", { name: "Overview" })
      .locator("span")
      .last();
    await page.waitForTimeout(100);
    const labelOpacity = Number(
      await overviewLabel.evaluate((el) => getComputedStyle(el).opacity),
    );
    expect(labelOpacity).toBeGreaterThan(0);
    expect(labelOpacity).toBeLessThan(1);
    await expect(overviewLabel).toHaveCSS("opacity", "1");

    await page.goto("/login");
    await expect(page.locator("html")).toHaveClass(/dark/);
    await expect(page.locator(".auth-hero-item").first()).toHaveCSS(
      "background-color",
      "rgb(29, 45, 35)",
    );

    await page.goto("/instructor");
    const roleNotice = page.getByText(
      "Instructor or Admin role is required to author lessons, questions, and flashcards.",
    );
    await expect(roleNotice).toBeVisible();
    await expect(roleNotice).toHaveCSS("background-color", "rgb(20, 32, 23)");
  });

  test("profile menu edits settings and uploads a custom photo", async ({
    page,
  }) => {
    let profile = {
      id: "profile-test-user",
      email: "profile-test@lisensyado.ph",
      fullName: "Profile Test",
      nickname: "PT",
      role: "reviewee",
      targetExamDate: "2027-04-20",
      avatarUrl: null as string | null,
    };

    await page.route("http://localhost:4000/**", async (route) => {
      const request = route.request();
      const { pathname } = new URL(request.url());
      let data: unknown = [];
      let status = 200;

      if (pathname === "/auth/me") {
        data = profile;
      } else if (pathname === "/payments/support-chat") {
        data = { threadId: "profile-test-thread", messages: [] };
      } else if (pathname === "/programs/registrations") {
        data = [
          {
            programId: "profile-test-program",
            code: "CE",
            name: "Civil Engineering",
          },
        ];
      } else if (pathname === "/learning/streak") {
        data = { streakCount: 0, checkedInToday: false };
      } else if (
        pathname === "/learning/programs/profile-test-program/overview"
      ) {
        data = { lessons: [], practiceQuestions: [], flashcards: [] };
      } else if (pathname === "/exams/programs/profile-test-program") {
        data = { exams: [], recentAttempts: [] };
      } else if (pathname === "/users/me/profile") {
        profile = { ...profile, ...JSON.parse(request.postData() ?? "{}") };
        data = profile;
      } else if (pathname === "/users/me/avatar-upload-url") {
        data = {
          uploadUrl: "http://localhost:3000/profile-image-upload",
          objectKey: "profile-images/profile-test-user/avatar.png",
        };
        status = 201;
      } else if (pathname === "/users/me/avatar") {
        profile = {
          ...profile,
          avatarUrl: "http://localhost:3000/avatar.png",
        };
        data = profile;
      } else if (pathname === "/auth/logout") {
        await route.fulfill({ status: 204 });
        return;
      }

      await route.fulfill({
        status,
        contentType: "application/json",
        body: JSON.stringify(data),
      });
    });
    await page.route("http://localhost:3000/profile-image-upload", (route) =>
      route.fulfill({ status: 200 }),
    );
    await page.goto("/");

    await expect(
      page.getByRole("textbox", { name: "Target exam date" }),
    ).toHaveCount(0);
    await expect(page.getByText("2027-04-20")).toBeVisible();

    const profileTrigger = page.getByRole("button", {
      name: "Open profile menu for PT",
    });
    await expect(profileTrigger).toBeVisible();
    await profileTrigger.dispatchEvent("click");
    const menu = page.getByRole("dialog", { name: "Profile menu" });
    await expect(menu.getByText("PT").first()).toBeVisible();
    await expect(menu.getByText("Profile Test", { exact: true })).toHaveCount(
      0,
    );
    await expect(menu.getByText("profile-test@lisensyado.ph")).toBeVisible();
    await expect(menu.getByRole("link", { name: "Billing" })).toHaveAttribute(
      "href",
      "/billing#billing",
    );
    await expect(menu.getByRole("link", { name: "Chat" })).toHaveCount(0);
    await menu.getByRole("link", { name: "Billing" }).click();
    await expect(page).toHaveURL(/\/billing#billing$/);
    await expect(
      page.getByRole("heading", { name: "Subscription & QR Payment" }),
    ).toBeVisible();

    await page
      .getByRole("button", { name: "Open profile menu for PT" })
      .click();
    await page
      .getByRole("dialog", { name: "Profile menu" })
      .getByRole("link", { name: "Account settings" })
      .click();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(
      page.getByRole("textbox", { name: "Target exam date" }),
    ).toHaveAttribute("type", "date");

    await page
      .getByRole("textbox", { name: /Account name/ })
      .fill("Updated Name");
    await page.getByRole("textbox", { name: "Nickname" }).fill("Ace");
    await page
      .getByRole("textbox", { name: "Target exam date" })
      .first()
      .fill("2027-05-01");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByRole("status")).toHaveText(
      "Profile settings saved.",
    );

    await page.getByLabel("Choose profile photo").setInputFiles({
      name: "avatar.png",
      mimeType: "image/png",
      buffer: Buffer.from([137, 80, 78, 71]),
    });
    await expect(page.getByRole("status")).toHaveText("Profile photo updated.");

    await page
      .getByRole("button", { name: "Open profile menu for Ace" })
      .dispatchEvent("click");
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login$/);
  });

  test("reviewee registration, program, learning, formal exam, billing chat, and admin guard", async ({
    page,
  }) => {
    const uniqueEmail = `e2e_${Date.now()}@lisensyado.ph`;

    // 1. Register (selecting Program + Target Exam Schedule)
    await page.goto("/register");
    await page.getByLabel("Full name").fill("E2E Reviewee");
    await page.getByRole("button", { name: /CE — Civil Engineering/i }).click();
    await page.getByLabel("Target Exam Schedule").fill("2027-04-20");
    await page.getByLabel("Email").fill(uniqueEmail);
    await page.getByLabel("Password", { exact: true }).fill("password123");
    await page.getByRole("button", { name: "Create account" }).click();

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByText("Welcome back, E2E Reviewee")).toBeVisible();

    // 1b. Daily Streak check-in
    await page.getByRole("button", { name: "Log Today's Review" }).click();
    await expect(
      page.getByRole("button", { name: "Logged for Today!" }),
    ).toBeVisible();

    // 2. Open Subjects & Lessons from dashboard
    await page.getByRole("link", { name: /Start Learning/i }).click();
    await expect(page).toHaveURL(/\/modules$/);

    // 3. Subjects -> Lessons, Practice, Flashcards, Question Bank, Mock Exams
    await page.getByRole("button", { name: /MSTE/i }).first().click();
    await page.getByRole("button", { name: "Mark complete" }).first().click();
    await expect(page.getByRole("button", { name: "Completed" })).toBeVisible();

    await page.goto("/practice");
    await page.getByRole("button", { name: "PHP 11,664.00" }).click();
    await page.getByRole("button", { name: "Check answer" }).first().click();
    await expect(page.getByText(/Correct!/i)).toBeVisible();

    await page.goto("/flash-cards");
    await page
      .getByRole("button", { name: /Flip card to reveal answer/i })
      .click();
    await page.getByRole("button", { name: "good" }).first().click();

    await page.goto("/question-bank");
    await expect(page.getByText(/PHP 10,000 is invested/i)).toBeVisible();

    // 4. Formal Exam
    await page.goto("/mock-exams");
    await page
      .getByRole("button", { name: "Start formal exam" })
      .first()
      .click();
    await expect(page).toHaveURL(/\/exams\//);
    await page.getByRole("button", { name: "PHP 11,664.00" }).click();
    await expect(page.getByText("Saved")).toBeVisible();
    await page.getByRole("button", { name: "Submit formal exam" }).click();
    await expect(page.getByText(/Score: 1 \/ 2/i)).toBeVisible();

    // 5. Billing & Support Chat
    await page.goto("/billing");
    await expect(page.getByText(/PHP 1499 · 180 days/i)).toBeVisible();
    await page.getByPlaceholder("Write a message...").fill("Hello from E2E");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.getByText("Hello from E2E")).toBeVisible();

    // 6. Admin guard
    await page.goto("/admin/payments");
    await expect(
      page.getByRole("heading", { name: "Admin access required" }),
    ).toBeVisible();
  });
});

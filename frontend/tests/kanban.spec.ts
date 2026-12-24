import { expect, test, type Page } from "@playwright/test";

const signIn = async (page: Page) => {
  await page.getByLabel("Username").fill("user");
  await page.getByLabel("Password").fill("password");
  await page.getByRole("button", { name: "Sign in" }).click();
};

test("requires sign-in and rejects invalid credentials", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Sign in to your board" })
  ).toBeVisible();
  await expect(page.locator('[data-testid^="column-"]')).toHaveCount(0);

  await page.getByLabel("Username").fill("wrong-user");
  await page.getByLabel("Password").fill("password");
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(
    page.getByText("Invalid username or password.", { exact: true })
  ).toBeVisible();
  await expect(page.locator('[data-testid^="column-"]')).toHaveCount(0);

  await page.getByLabel("Username").fill("user");
  await page.getByLabel("Password").fill("incorrect");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(
    page.getByText("Invalid username or password.", { exact: true })
  ).toBeVisible();
  await expect(page.locator('[data-testid^="column-"]')).toHaveCount(0);
});

test("signs in with the demo credentials and signs out", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await expect(page.locator('[data-testid^="column-"]')).toHaveCount(5);

  await page.getByRole("button", { name: "Sign out" }).click();

  await expect(
    page.getByRole("heading", { name: "Sign in to your board" })
  ).toBeVisible();
  await expect(page.locator('[data-testid^="column-"]')).toHaveCount(0);
});

test("loads the kanban board", async ({ page }) => {
  const staticAssetStatuses: number[] = [];
  page.on("response", (response) => {
    if (response.url().includes("/_next/static/")) {
      staticAssetStatuses.push(response.status());
    }
  });

  const response = await page.goto("/");
  expect(response?.status()).toBe(200);
  await signIn(page);
  await expect(page.getByRole("heading", { name: "Kanban Studio" })).toBeVisible();
  await expect(page.locator('[data-testid^="column-"]')).toHaveCount(5);
  await page.waitForLoadState("networkidle");
  expect(staticAssetStatuses.length).toBeGreaterThan(0);
  expect(staticAssetStatuses.every((status) => status === 200)).toBe(true);

  const health = await page.request.get("/api/health");
  const hello = await page.request.get("/api/hello");
  expect(health.status()).toBe(200);
  expect(await health.json()).toEqual({ status: "ok" });
  expect(hello.status()).toBe(200);
  expect(await hello.json()).toEqual({ message: "Hello from FastAPI" });
});

test("persists rename and card create, edit, move, and delete", async ({ page }) => {
  await page.goto("/");
  await signIn(page);

  const backlog = page.getByTestId("column-col-backlog");
  const title = backlog.getByLabel("Column title");
  await title.fill("Queued for work");
  await title.press("Enter");
  await expect(title).toHaveValue("Queued for work");

  const firstColumn = page.locator('[data-testid^="column-"]').first();
  await firstColumn.getByRole("button", { name: /add a card/i }).click();
  await firstColumn.getByPlaceholder("Card title").fill("Playwright card");
  await firstColumn.getByPlaceholder("Details").fill("Added via e2e.");
  await firstColumn.getByRole("button", { name: /add card/i }).click();
  const createdCard = page.locator('[data-testid^="card-card-"]').filter({ hasText: "Playwright card" });
  await expect(createdCard).toBeVisible();
  const card = page.getByTestId((await createdCard.getAttribute("data-testid"))!);
  await card.getByRole("button", { name: "Edit" }).click();
  await card.getByLabel("Card title").fill("Edited Playwright card");
  await card.getByLabel("Card details").fill("Updated through the backend.");
  await card.getByRole("button", { name: "Save" }).click();
  await expect(card.getByText("Edited Playwright card")).toBeVisible();

  const targetColumn = page.getByTestId("column-col-review");
  const cardBox = await card.boundingBox();
  const columnBox = await targetColumn.boundingBox();
  if (!cardBox || !columnBox) throw new Error("Unable to resolve drag coordinates.");
  await page.mouse.move(cardBox.x + cardBox.width / 2, cardBox.y + cardBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(columnBox.x + columnBox.width / 2, columnBox.y + 120, { steps: 12 });
  await page.mouse.up();
  await expect(targetColumn.getByText("Edited Playwright card")).toBeVisible();

  await page.reload();
  await signIn(page);
  await expect(page.getByTestId("column-col-backlog").getByLabel("Column title")).toHaveValue("Queued for work");
  const persistedCard = page.locator('[data-testid^="card-card-"]').filter({ hasText: "Edited Playwright card" });
  await expect(persistedCard).toBeVisible();
  await expect(page.getByTestId("column-col-review").getByText("Edited Playwright card")).toBeVisible();

  await persistedCard.getByRole("button", { name: "Delete Edited Playwright card" }).click();
  await expect(persistedCard).toHaveCount(0);
  await page.reload();
  await signIn(page);
  await expect(page.getByText("Edited Playwright card")).toHaveCount(0);
});

test("moves a card between columns", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  const card = page.getByTestId("card-card-1");
  const targetColumn = page.getByTestId("column-col-review");
  const cardBox = await card.boundingBox();
  const columnBox = await targetColumn.boundingBox();
  if (!cardBox || !columnBox) {
    throw new Error("Unable to resolve drag coordinates.");
  }

  await page.mouse.move(
    cardBox.x + cardBox.width / 2,
    cardBox.y + cardBox.height / 2
  );
  await page.mouse.down();
  await page.mouse.move(
    columnBox.x + columnBox.width / 2,
    columnBox.y + 120,
    { steps: 12 }
  );
  await page.mouse.up();
  await expect(targetColumn.getByTestId("card-card-1")).toBeVisible();
});

test("shows a visible error when a board API mutation fails", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await page.route("**/api/users/user/board/columns/col-backlog", (route) =>
    route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ detail: "Service unavailable" }) })
  );
  const title = page.getByTestId("column-col-backlog").getByLabel("Column title");
  await title.fill("Temporary title");
  await title.press("Enter");
  await expect(page.locator('p[role="alert"]')).toContainText("Service unavailable");
  await expect(page.locator('[data-testid^="column-"]')).toHaveCount(5);
});

test("chat displays the assistant response and applies its board change without reload", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  const loadedBoardResponse = await page.request.get("/api/users/user/board");
  const updatedBoard = structuredClone(await loadedBoardResponse.json());
  updatedBoard.cards["card-1"].title = "AI updated roadmap card";
  let submittedBody: { message: string; history: unknown[] } | undefined;

  await page.route("**/api/ai/users/user/board", async (route) => {
    submittedBody = route.request().postDataJSON();
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ response: "I updated the roadmap card.", board: updatedBoard }),
    });
  });

  await page.getByLabel("Message the board assistant").fill("Rename the roadmap card.");
  await page.getByRole("button", { name: "Send" }).click();

  await expect(page.getByText("I updated the roadmap card.")).toBeVisible();
  await expect(page.getByTestId("card-card-1").getByText("AI updated roadmap card")).toBeVisible();
  expect(submittedBody).toEqual({ message: "Rename the roadmap card.", history: [] });
});

test("chat shows a provider error and keeps the board visible", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await page.route("**/api/ai/users/user/board", (route) =>
    route.fulfill({
      status: 502,
      contentType: "application/json",
      body: JSON.stringify({ detail: "OpenRouter returned HTTP 503" }),
    })
  );

  await page.getByLabel("Message the board assistant").fill("Summarize the board.");
  await page.getByRole("button", { name: "Send" }).click();

  await expect(page.locator("aside").getByRole("alert")).toContainText("OpenRouter returned HTTP 503");
  await expect(page.locator('[data-testid^="column-"]')).toHaveCount(5);
});

import {
  expect,
  test,
  type APIRequestContext,
  type Locator,
  type Page,
} from "@playwright/test";

const dragCardTitle = "Playwright drag card";
const testCardTitles = [
  "Playwright card",
  "Edited Playwright card",
  dragCardTitle,
];

// The suite runs against a shared board, so clear any cards a previous run
// left behind before asserting on them.
test.beforeEach(async ({ request }) => {
  await removeTestCards(request);
});

const removeTestCards = async (request: APIRequestContext) => {
  const board = await (await request.get("/api/users/user/board")).json();
  const leftovers = Object.values(
    board.cards as Record<string, { id: string; title: string }>
  ).filter((card) => testCardTitles.includes(card.title));
  for (const card of leftovers) {
    await request.delete(`/api/users/user/board/cards/${card.id}`);
  }
};

// Columns are taller than the viewport, and boundingBox() does not scroll, so
// the card must be brought into view before its coordinates mean anything. The
// drop point is the middle of the part of the target column that is on screen.
// The drag listeners live on the card's grip handle, not its body, so the
// press has to start there.
const dragCardToColumn = async (page: Page, card: Locator, column: Locator) => {
  await card.scrollIntoViewIfNeeded();
  const cardBox = await card.getByRole("button", { name: /^Drag / }).boundingBox();
  const columnBox = await column.boundingBox();
  const viewport = page.viewportSize();
  if (!cardBox || !columnBox || !viewport) {
    throw new Error("Unable to resolve drag coordinates.");
  }

  const visibleTop = Math.max(columnBox.y, 0);
  const visibleBottom = Math.min(columnBox.y + columnBox.height, viewport.height);
  if (visibleBottom - visibleTop < 50) {
    throw new Error("Target column is not visible enough to drop onto.");
  }
  const to = {
    x: columnBox.x + columnBox.width / 2,
    y: (visibleTop + visibleBottom) / 2,
  };

  await page.mouse.move(cardBox.x + cardBox.width / 2, cardBox.y + cardBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 12 });
  await page.mouse.up();
};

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
  expect(health.status()).toBe(200);
  expect(await health.json()).toEqual({ status: "ok" });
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
  const addDialog = page.getByRole("dialog", { name: "Add a card" });
  await expect(addDialog).toBeVisible();
  await addDialog.getByPlaceholder("Card title").fill("Playwright card");
  await addDialog.getByPlaceholder("Details").fill("Added via e2e.");
  await addDialog.getByRole("button", { name: "Add card", exact: true }).click();
  await expect(addDialog).toHaveCount(0);
  const createdCard = page.locator('[data-testid^="card-card-"]').filter({ hasText: "Playwright card" });
  await expect(createdCard).toBeVisible();
  const card = page.getByTestId((await createdCard.getAttribute("data-testid"))!);
  await card.getByRole("button", { name: "Edit" }).click();
  await card.getByLabel("Card title").fill("Edited Playwright card");
  await card.getByLabel("Card details").fill("Updated through the backend.");
  await card.getByRole("button", { name: "Save" }).click();
  await expect(card.getByText("Edited Playwright card")).toBeVisible();

  const targetColumn = page.getByTestId("column-col-review");
  await dragCardToColumn(page, card, targetColumn);
  await expect(targetColumn.getByText("Edited Playwright card")).toBeVisible();

  await page.reload();
  await signIn(page);
  await expect(page.getByTestId("column-col-backlog").getByLabel("Column title")).toHaveValue("Queued for work");
  const persistedCard = page.locator('[data-testid^="card-card-"]').filter({ hasText: "Edited Playwright card" });
  await expect(persistedCard).toBeVisible();
  await expect(page.getByTestId("column-col-review").getByText("Edited Playwright card")).toBeVisible();

  await persistedCard.getByRole("button", { name: "Remove Edited Playwright card" }).click();
  const deleteDialog = page.getByRole("dialog", { name: "Delete this card?" });
  await expect(deleteDialog).toContainText("Edited Playwright card");
  await deleteDialog.getByRole("button", { name: "Cancel" }).click();
  await expect(deleteDialog).toHaveCount(0);
  await expect(persistedCard).toBeVisible();

  await persistedCard.getByRole("button", { name: "Remove Edited Playwright card" }).click();
  await page.getByRole("dialog", { name: "Delete this card?" })
    .getByRole("button", { name: "Delete card" })
    .click();
  await expect(persistedCard).toHaveCount(0);
  await page.reload();
  await signIn(page);
  await expect(page.getByText("Edited Playwright card")).toHaveCount(0);
});

test("moves a card between columns", async ({ page, request }) => {
  // Bring its own card, so repeated runs do not drain the backlog.
  const created = await request.post("/api/users/user/board/cards", {
    data: { column_id: "col-backlog", title: dragCardTitle, details: "Dragged." },
  });
  expect(created.status()).toBe(201);

  await page.goto("/");
  await signIn(page);
  const card = page
    .getByTestId("column-col-backlog")
    .locator('[data-testid^="card-card-"]')
    .filter({ hasText: dragCardTitle });
  await expect(card).toBeVisible();
  const movedId = (await card.getAttribute("data-testid"))!;
  const targetColumn = page.getByTestId("column-col-review");

  await dragCardToColumn(page, card, targetColumn);
  await expect(targetColumn.getByTestId(movedId)).toBeVisible();
  await removeTestCards(request);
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

test("explains a drag that is dropped while another change is saving", async ({ page }) => {
  await page.goto("/");
  await signIn(page);

  // Hold a rename open so a save is genuinely in flight. A rename is used
  // rather than a card create because the add-card dialog stays open over the
  // board until its save returns, leaving nothing to drag.
  let releaseRename = () => {};
  const held = new Promise<void>((resolve) => {
    releaseRename = resolve;
  });
  await page.route("**/api/users/user/board/columns/col-backlog", async (route) => {
    await held;
    await route.continue();
  });

  const title = page.getByTestId("column-col-backlog").getByLabel("Column title");
  await title.fill("Saving slowly");
  await title.press("Enter");
  await expect(page.getByText("Saving…")).toBeVisible();

  const card = page
    .getByTestId("column-col-review")
    .locator('[data-testid^="card-card-"]')
    .first();
  await expect(card).toBeVisible();
  await dragCardToColumn(page, card, page.getByTestId("column-col-done"));

  await expect(page.locator('main p[role="alert"]')).toContainText(
    "Another change is still saving"
  );

  releaseRename();
  await expect(page.getByText("Saving…")).toHaveCount(0);
});

const viewports = [
  { name: "phone", width: 390, height: 844 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "laptop", width: 1280, height: 720 },
];

for (const viewport of viewports) {
  test(`lays out without horizontal overflow on a ${viewport.name}`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.goto("/");
    await signIn(page);
    await expect(page.locator('[data-testid^="column-"]')).toHaveCount(5);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    // One pixel of slack for sub-pixel rounding at fractional widths.
    expect(overflow).toBeLessThanOrEqual(1);

    // The board header and the assistant both stay on screen at every width.
    await expect(page.getByRole("heading", { name: "Kanban Studio" })).toBeVisible();
    await expect(page.getByLabel("Message the board assistant")).toBeVisible();
  });
}

test("the add-card dialog is usable at phone width", async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await signIn(page);

  const backlog = page.getByTestId("column-col-backlog");
  await backlog.scrollIntoViewIfNeeded();
  await backlog.getByRole("button", { name: /add a card/i }).click();

  const dialog = page.getByRole("dialog", { name: "Add a card" });
  await expect(dialog).toBeVisible();
  const panel = (await dialog.boundingBox())!;
  expect(panel.x).toBeGreaterThanOrEqual(0);
  expect(panel.x + panel.width).toBeLessThanOrEqual(390);
  expect(panel.height).toBeLessThanOrEqual(844);

  await dialog.getByPlaceholder("Card title").fill("Playwright card");
  await dialog.getByRole("button", { name: "Add card", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    backlog.locator('[data-testid^="card-card-"]').filter({ hasText: "Playwright card" })
  ).toBeVisible();

  await removeTestCards(request);
});

test("closes the add-card dialog on Escape and on a click outside it", async ({ page }) => {
  await page.goto("/");
  await signIn(page);

  const backlog = page.getByTestId("column-col-backlog");
  const trigger = backlog.getByRole("button", { name: /add a card/i });
  const dialog = page.getByRole("dialog", { name: "Add a card" });

  await trigger.click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);

  await trigger.click();
  await expect(dialog).toBeVisible();
  // Click the backdrop, well clear of the panel.
  await page.getByTestId("modal-overlay").click({ position: { x: 10, y: 10 } });
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('[data-testid^="column-"]')).toHaveCount(5);
});

// A column with cards is chosen by its own cards; an empty one has none, so a
// distance-based collision strategy never picks it and the card lands in a
// neighbouring column instead. Drop into an emptied column to keep that fixed.
test("moves a card into a column that has no cards", async ({ page, request }) => {
  const emptyColumnId = "col-progress";
  const board = await (await request.get("/api/users/user/board")).json();
  const parked = board.columns.find(
    (column: { id: string }) => column.id === emptyColumnId
  ).cardIds as string[];
  const park = async (cardId: string, columnId: string) =>
    request.patch(`/api/users/user/board/cards/${cardId}/move`, {
      data: { column_id: columnId, position: 0 },
    });

  for (const cardId of parked) await park(cardId, "col-done");
  const created = await request.post("/api/users/user/board/cards", {
    data: { column_id: "col-backlog", title: dragCardTitle, details: "Dropped into an empty column." },
  });
  expect(created.status()).toBe(201);

  try {
    await page.goto("/");
    await signIn(page);
    const target = page.getByTestId(`column-${emptyColumnId}`);
    await expect(target.getByText("Drop a card here")).toBeVisible();

    const card = page
      .getByTestId("column-col-backlog")
      .locator('[data-testid^="card-card-"]')
      .filter({ hasText: dragCardTitle });
    await expect(card).toBeVisible();
    const movedId = (await card.getAttribute("data-testid"))!;

    await dragCardToColumn(page, card, target);
    await expect(target.getByTestId(movedId)).toBeVisible();

    // It is really in that column, not just painted there.
    await page.reload();
    await signIn(page);
    await expect(page.getByTestId(`column-${emptyColumnId}`).getByTestId(movedId)).toBeVisible();
  } finally {
    await removeTestCards(request);
    for (const cardId of [...parked].reverse()) await park(cardId, emptyColumnId);
  }
});

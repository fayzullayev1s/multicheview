// The desktop layout: the main flows a player goes through, end to end, against trainer.py and the fake engine.
const { test, expect, open, state } = require("../fixtures");

// Click a board square by its name (the board reads the pointer position, so the centre of the square is enough).
async function clickSquare(page, sq) {
  const box = await page.locator(`#board .sq[data-sq="${sq}"]`).boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

test("history lists the games, reviewed ones with both accuracies", async ({ page }) => {
  await open(page);
  const rows = page.locator(".hrow");
  await expect(rows.first()).toBeVisible();
  expect(await rows.count()).toBeGreaterThan(5);
  await expect(page.locator(".hrow .accs").first()).toBeVisible();
  await expect(page.locator(".hrow [data-review]").first()).toBeVisible();
});

test("a reviewed game: start the review, step with the arrow keys, the eval bar follows", async ({ page }) => {
  await open(page);
  await page.locator(".hrow:has(.accs)").first().click();
  await expect(page.locator("#vBoard.view.on")).toBeVisible();
  await page.locator('[data-act="start"]').click();
  await expect.poll(() => state(page, () => R.k)).toBe(1);
  for (let i = 0; i < 6; i++) await page.keyboard.press("ArrowRight");
  await expect.poll(() => state(page, () => R.k)).toBe(7);
  await expect(page.locator(".rcard")).toBeVisible();
  await expect(page.locator("#elines")).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await expect.poll(() => state(page, () => R.k)).toBe(6);
  const h = await page.locator("#evW").evaluate((el) => el.style.height);
  expect(h).toMatch(/%$/);
});

test("an unreviewed game gets reviewed by the engine and opens", async ({ page }) => {
  test.setTimeout(120_000);
  await open(page);
  const id = await page.locator(".hrow [data-review]").first().getAttribute("data-review");
  await page.locator(`.hrow [data-review="${id}"]`).click();
  await expect(page.locator("#vBoard.view.on")).toBeVisible();
  await expect.poll(() => state(page, () => !!(R.g && !R.g.unreviewed)), { timeout: 110_000, intervals: [1000] }).toBe(true);
  await expect(page.locator('[data-act="start"]')).toBeVisible();
});

test("play a game against the bot: move, bot answers, resign", async ({ page }) => {
  await open(page, "#/play");
  await page.evaluate(() => { PL.color = "white"; PL.tc = "none"; renderPanel(); });
  await page.locator('[data-act="play"]').click();
  await expect.poll(() => state(page, () => PL.state)).toBe("playing");
  await clickSquare(page, "e2");
  await clickSquare(page, "e4");
  await expect.poll(() => state(page, () => PL.moves.length), { timeout: 15_000 }).toBeGreaterThanOrEqual(2);
  await page.locator('[data-act="resign"]').click();          // first tap asks, the second confirms
  await page.locator('[data-act="resign"][data-confirming="1"]').click();
  await expect.poll(() => state(page, () => PL.state)).toBe("over");
  await expect(page.locator('[data-act="rematch"]')).toBeVisible();
});

test("puzzles open with a position to solve", async ({ page }) => {
  await open(page, "#/puzzles");
  await expect(page.locator("#vBoard.view.on")).toBeVisible();
  await expect(page.locator("#board .pc").first()).toBeVisible();
});

test("insights show the record and the mistake types", async ({ page }) => {
  await open(page, "#/insights");
  await expect(page.locator(".cards .card").first()).toBeVisible();
  await expect(page.locator(".bars .bar").first()).toBeVisible();
});

test("settings: a board colour and the language are kept after a reload", async ({ page }) => {
  await open(page, "#/settings");
  await page.locator('[data-set-theme]:not(.on)').first().click();
  const theme = await state(page, () => Settings.theme);
  await page.locator('[data-set-tab="interface"]').click();
  await page.locator('[data-pick-lang]').click();                                  // a dropdown, like the theme's
  await page.locator('.menu.open [data-pick]', { hasText: "O‘zbekcha" }).click();
  await expect.poll(() => state(page, () => Settings.lang)).toBe("uz");
  await page.reload();
  await open(page, "#/settings");
  expect(await state(page, () => Settings.theme)).toBe(theme);
  const uz = await state(page, () => I18N.uz["nav.history"]);
  await expect(page.locator('.navi[data-route="history"] .lbl')).toHaveText(uz);
  expect(uz).not.toBe(await state(page, () => I18N.en["nav.history"]));
});

test("settings open over the page and Escape gives the same page back; the rail's marker follows the page", async ({ page }) => {
  await open(page);
  await page.locator(".hrow").first().waitFor();
  await page.locator('.navi[data-route="settings"]').click();
  await expect(page.locator("#setOverlay")).toHaveClass(/open/);
  await expect(page.locator(".hrow").first()).toBeVisible();                        // the history stays under it
  await page.keyboard.press("Escape");
  await expect(page.locator("#setOverlay")).not.toHaveClass(/open/);
  expect(await state(page, () => App.route)).toBe("history");
  expect(await page.evaluate(() => location.hash)).toBe("#/history");
  await page.locator('.navi[data-route="insights"]').click();
  await expect(page.locator('.navi[data-route="insights"]')).toHaveClass(/on/);
  await expect.poll(async () => { const g = await page.locator("#side > .glider").boundingBox(), b = await page.locator('.navi[data-route="insights"]').boundingBox(); return Math.abs(g.y - b.y) < 1; }).toBe(true);
});

test("the theme dropdown: light, dark and the system's own", async ({ page }) => {
  await open(page, "#/settings");
  await page.locator('[data-set-tab="interface"]').click();
  const pick = async (v) => { await page.locator("[data-pick-theme]").click(); await page.locator(".menu.open [data-pick]").nth(["system", "dark", "light"].indexOf(v)).click(); };
  await pick("light"); await expect(page.locator("body")).toHaveClass(/light/);
  await pick("dark"); await expect(page.locator("body")).not.toHaveClass(/light/);
  await page.emulateMedia({ colorScheme: "light" }); await pick("system");
  await expect(page.locator("body")).toHaveClass(/light/);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("body")).not.toHaveClass(/light/);
});

test("the favourite heart is on a game's page only, not on Play after it", async ({ page }) => {
  await open(page);
  await page.locator(".hrow:has(.accs)").first().click();
  await expect(page.locator("#phead .fav-btn")).toBeVisible();
  await page.locator('.navi[data-route="play"]').click();
  await expect(page.locator("#phead .ttl")).toHaveText("Play");
  await expect(page.locator("#phead .fav-btn")).toHaveCount(0);
});

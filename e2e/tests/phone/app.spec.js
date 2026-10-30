// The phone layout (the Android app's screens), end to end, at a phone's size with touch.
const { test, expect, open, state } = require("../fixtures");

// The element a finger would hit at the centre of a locator: it must be the element itself (or inside it), not something on top.
async function notCovered(page, locator) {
  const box = await locator.boundingBox();
  return page.evaluate(([x, y, sel]) => { const hit = document.elementFromPoint(x, y); const want = document.querySelector(sel); return !!(hit && want && (hit === want || want.contains(hit))); },
    [box.x + box.width / 2, box.y + box.height / 2, await locator.evaluate((el) => { el.dataset.e2e = "t"; return '[data-e2e="t"]'; })]);
}
const noSideScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test("history: rows with the result square, the nav pill and no sideways scrolling", async ({ page }) => {
  await open(page);
  await expect(page.locator(".mrow").first()).toBeVisible();
  await expect(page.locator(".mrow .mres").first()).toBeVisible();
  await expect(page.locator(".mrow .tci").first()).toBeVisible();
  await expect(page.locator(".mrow .mrvb").first()).toBeVisible();
  await expect(page.locator("#mnav")).toBeVisible();
  expect(await noSideScroll(page)).toBe(true);
});

test("history filter sheet: pick a time control, the sheet closes; Escape closes it too", async ({ page }) => {
  await open(page);
  await page.locator('[data-m="hist-filter"]').click();
  await expect(page.locator(".msheet")).toBeVisible();
  await page.locator('.msheet [data-sv="tc:blitz"], .msheet [data-sv="blitz"]').first().click();
  await expect(page.locator(".msheet-back")).toHaveCount(0);
  expect(await state(page, () => HV.tc)).toBe("blitz");
  await page.locator('[data-m="hist-filter"]').click();
  await expect(page.locator(".msheet")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".msheet-back")).toHaveCount(0);
});

test("nav pill: tabs switch screens and the round highlight lands on the tapped tab", async ({ page }) => {
  await open(page);
  for (const r of ["insights", "settings", "history"]) {
    await page.locator(`#mnav [data-mr="${r}"]`).click();
    await expect.poll(() => state(page, () => App.route)).toBe(r);
    await expect.poll(async () => {
      const b = await page.locator(`#mnav [data-mr="${r}"]`).boundingBox(), i = await page.locator("#mnav .mind").boundingBox();
      return Math.abs(b.x + b.width / 2 - (i.x + i.width / 2)) < 2;
    }).toBe(true);
  }
});

test("practice tab opens the practice sheet", async ({ page }) => {
  await open(page);
  await page.locator('#mnav [data-mr="puzzles"]').click();
  await expect(page.locator(".msheet")).toBeVisible();
  expect(await page.locator(".msheet [data-sv]").count()).toBeGreaterThan(1);
});

test("the play button's knight sits in the middle of the round button", async ({ page }) => {
  await open(page);
  const fab = await page.locator("#mnav .mfab").boundingBox(), kn = await page.locator("#mnav .mfab svg g").boundingBox();
  expect(Math.abs(fab.x + fab.width / 2 - (kn.x + kn.width / 2))).toBeLessThan(1);
  expect(Math.abs(fab.y + fab.height / 2 - (kn.y + kn.height / 2))).toBeLessThan(1);
});

test("review: floating pill (back, explain, best, next), no nav, flat eval bar, flip", async ({ page }) => {
  await open(page);
  await page.locator(".mrow:has(.macc)").first().click();
  await expect(page.locator("#vBoard.view.on")).toBeVisible();
  await page.locator('[data-act="start"]').click();
  await expect(page.locator(".rcard-actions")).toBeVisible();
  await expect(page.locator("#mnav")).toBeHidden();
  const next = page.locator('.rcard-actions [data-act="next"]');
  for (let i = 0; i < 4; i++) await next.click();
  await expect.poll(() => state(page, () => R.k)).toBe(5);
  await page.locator('.rcard-actions [data-m="rv-prev"]').click();
  await expect.poll(() => state(page, () => R.k)).toBe(4);
  await page.locator('.rcard-actions [data-act="explain"]').click();
  await expect(page.locator('.rcard-actions [data-act="explain"]')).toHaveClass(/on/);
  const ev = await page.locator("#evbar").boundingBox();
  expect(ev.width).toBeGreaterThan(ev.height * 10);
  const flip0 = await state(page, () => flipFor(R.g));
  await page.locator('.phead [data-m="flip"]').click();
  await expect.poll(() => state(page, () => flipFor(R.g))).toBe(!flip0);
  expect(await notCovered(page, next)).toBe(true);
  expect(await noSideScroll(page)).toBe(true);
});

test("play setup: no nav, a back button, the start button is not covered", async ({ page }) => {
  await open(page);
  await page.locator("#mnav .mfab").click();
  await expect.poll(() => state(page, () => App.route)).toBe("play");
  await expect(page.locator("#mnav")).toBeHidden();
  const go = page.locator(".mgo");
  await expect(page.locator('#vBoard [data-act="play"]:visible')).toHaveCount(1);   // one start button, not the desktop one too
  await go.scrollIntoViewIfNeeded();
  expect(await notCovered(page, go)).toBe(true);
  expect(await noSideScroll(page)).toBe(true);
  await page.locator('.mplay-h [data-act="back-to"]').click();
  await expect.poll(() => state(page, () => App.route)).toBe("history");
  await expect(page.locator("#mnav")).toBeVisible();
});

test("play: choose Black and 3+2, start, the board comes up and the nav stays away", async ({ page }) => {
  await open(page, "#/play");
  await page.locator('[data-pl-color="black"]').click();
  await page.locator('[data-pl-tc="3+2"]').click();
  await expect(page.locator('[data-pl-color="black"]')).toHaveClass(/on/);
  await page.locator(".mgo").click();
  await expect.poll(() => state(page, () => PL.state)).toBe("playing");
  expect(await state(page, () => PL.myWhite)).toBe(false);
  await expect(page.locator("#board")).toBeVisible();
  await expect(page.locator("#mnav")).toBeHidden();
  expect(await noSideScroll(page)).toBe(true);
});

test("insights fit the screen", async ({ page }) => {
  await open(page, "#/insights");
  await expect(page.locator(".cards .card").first()).toBeVisible();
  expect(await noSideScroll(page)).toBe(true);
});

test("settings: grouped list, same-size icons, analysis icon is the chart", async ({ page }) => {
  await open(page, "#/settings");
  await expect(page.locator(".mlnk").first()).toBeVisible();
  const sizes = await page.locator(".mlnk .mci").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width));
  expect(new Set(sizes).size).toBe(1);
  const d = await page.locator('.mlnk[data-v="analysis"] .mci path').getAttribute("d");
  expect(d).not.toContain("2.5-7 4 14");                       // not the heartbeat line
  expect(await noSideScroll(page)).toBe(true);
});

test("settings > Interface: Light theme and large text are kept after a reload; back returns to the list", async ({ page }) => {
  await open(page, "#/settings");
  await page.locator('.mlnk[data-v="interface"]').click();
  await expect(page.locator(".msbar")).toBeVisible();
  await page.locator('[data-m="theme"][data-v="light"]').click();
  await expect(page.locator("body")).toHaveClass(/light/);
  await page.locator('[data-m="text"][data-v="l"]').click();
  expect(await noSideScroll(page)).toBe(true);
  await page.reload();
  await open(page, "#/settings/interface");
  await expect(page.locator("body")).toHaveClass(/light/);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--m-text").trim())).toBe("1.1");
  await page.locator('[data-m="set-back"]').click();
  await expect(page.locator(".mlnk").first()).toBeVisible();
});

test("settings > Board & Pieces fits the screen", async ({ page }) => {
  await open(page, "#/settings/board");
  await expect(page.locator(".ap-tabs")).toBeVisible();
  expect(await noSideScroll(page)).toBe(true);
});

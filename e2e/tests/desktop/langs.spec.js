// All eight languages on the desktop: nothing is cut off, Arabic reads from right to left, the board never turns around.
const { test, expect, open, state } = require("../fixtures");
const { LANGS, walk, welcome, boardStands } = require("../langs");

const tab = (t) => (p) => p.locator(`[data-set-tab="${t}"]`).click();
const review = async (p) => {
  await p.locator(".hrow:has(.accs)").first().click();
  await p.locator('[data-act="start"]').click();
  for (let i = 0; i < 8; i++) await p.keyboard.press("ArrowRight");
  await expect(p.locator(".rcard")).toBeVisible();
};
const STEPS = [["welcome", "#/history", welcome], ["history", "#/history"], ["summary", "#/history", (p) => p.locator(".hrow:has(.accs)").first().click()], ["review", "#/history", review], ["play", "#/play"], ["insights", "#/insights"],
  ["practice", "#/practice"], ["puzzles", "#/puzzles"], ["daily", "#/daily"], ["rush", "#/rush"], ["battle", "#/battle"], ["custom", "#/custom"],
  ...["board", "gameplay", "analysis", "sound", "interface", "account", "data"].map((t) => ["set-" + t, "#/settings", tab(t)])];

test("the language list: eight, in the family's order", async ({ page }) => {
  await open(page, "#/settings");
  expect(await state(page, () => Object.keys(I18N))).toEqual(LANGS);
  await page.locator('[data-set-tab="interface"]').click();
  expect(await page.locator("[data-pick-lang] option").allTextContents()).toEqual(["O‘zbekcha", "Русский", "English", "Français", "Deutsch", "中文", "العربية", "Español"]);
});

for (const lang of LANGS) test(`${lang}: every screen fits`, async ({ page }) => {
  test.setTimeout(120_000);
  expect(await walk(page, lang, STEPS)).toEqual([]);
});

test("Arabic: the rail is on the right, the board and the notation stay as they are", async ({ page }) => {
  await open(page);
  await page.evaluate(() => { Settings.lang = "ar"; applySettings(); store.set("settings", Settings); });
  await page.reload(); await open(page);
  expect((await page.locator("#side").boundingBox()).x).toBeGreaterThan(1000);
  await review(page);
  await expect.poll(() => boardStands(page)).toBe(true);
  expect(await page.locator(".moves").first().evaluate((e) => getComputedStyle(e).direction)).toBe("ltr");
  expect((await page.locator("#nPrev").boundingBox()).x).toBeLessThan((await page.locator("#nNext").boundingBox()).x);
});

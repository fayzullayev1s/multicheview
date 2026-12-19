// All eight languages on the phone: nothing is cut off, Arabic reads from right to left, the board never turns around.
const { test, expect, open } = require("../fixtures");
const { LANGS, walk, welcome, boardStands } = require("../langs");

const page_ = (v) => (p) => p.locator(`.mlnk[data-v="${v}"]`).first().click();
const review = async (p) => {
  await p.locator(".mrow:has(.macc)").first().click();
  await p.locator('[data-act="start"]').click();
  for (let i = 0; i < 6; i++) await p.locator('.rcard-actions [data-act="next"]').click();
};
const STEPS = [["m-welcome", "#/history", welcome], ["m-history", "#/history"], ["m-summary", "#/history", (p) => p.locator(".mrow:has(.macc)").first().click()], ["m-review", "#/history", review], ["m-play", "#/play"], ["m-insights", "#/insights"],
  ["m-puzzles", "#/puzzles"], ["m-rush", "#/rush"], ["m-battle", "#/battle"], ["m-custom", "#/custom"], ["m-settings", "#/settings"],
  ...["board", "gameplay", "analysis", "interface", "data"].map((v) => ["m-set-" + v, "#/settings", page_(v)])];

for (const lang of LANGS) test(`${lang}: every screen fits`, async ({ page }) => {
  test.setTimeout(120_000);
  expect(await walk(page, lang, STEPS)).toEqual([]);
});

test("Arabic: the board stays as it is, the previous move is on the left", async ({ page }) => {
  await open(page);
  await page.evaluate(() => { Settings.lang = "ar"; applySettings(); store.set("settings", Settings); });
  await page.reload(); await open(page);
  await review(page);
  await expect.poll(() => boardStands(page)).toBe(true);
  expect((await page.locator('[data-m="rv-prev"]').boundingBox()).x).toBeLessThan((await page.locator('.rcard-actions [data-act="next"]').boundingBox()).x);
});

// Desktop features added on 2026-11-07: history pages, scroll containment, play colour icons, arcade effects for your own
// moves, several custom boards and several background photos.
const { test, expect, open, state } = require("../fixtures");

async function squareCentre(page, sq) {
  const box = await page.locator(`#board .sq[data-sq="${sq}"]`).boundingBox();
  return [box.x + box.width / 2, box.y + box.height / 2];
}
async function openBoardSettings(page, tab) {
  await open(page, "#/settings");
  await page.locator('[data-set-tab="board"]').click();
  await page.locator(`[data-ap-tab="${tab}"]`).click();
}

test("history: 30 games a page, numbered pages, jump to any page, the list scrolls in its own box", async ({ page }) => {
  await open(page);
  const rows = page.locator(".hlist.hscroll .hrow");
  await expect(rows).toHaveCount(30);
  await expect(page.locator('[data-act="hist-more"]')).toHaveCount(0);           // no "More games" button any more
  const first1 = await rows.first().getAttribute("data-game");
  await page.locator('.hpager .hp-n:not(.hp-arr)[data-hpage="2"]').click();
  await expect.poll(() => state(page, () => HV.page)).toBe(2);
  await expect(rows.first()).not.toHaveAttribute("data-game", first1);
  const pages = await state(page, () => histCount(filteredGames()).pages);
  expect(pages).toBeGreaterThanOrEqual(3);
  const input = page.locator(".hpager [data-hpage-in]");
  await input.fill(String(pages)); await input.press("Enter");
  await expect.poll(() => state(page, () => !HV.pulling && HV.page === histCount(filteredGames()).pages)).toBe(true);   // fetched what it could, then clamped
  await page.locator('.hpager .hp-n:not(.hp-arr)[data-hpage="1"]').click();
  await expect.poll(() => state(page, () => HV.page)).toBe(1);
  const box = await page.locator(".hlist.hscroll").evaluate((el) => ({ oy: getComputedStyle(el).overflowY, os: getComputedStyle(el).overscrollBehaviorY, sh: el.scrollHeight, ch: el.clientHeight, bottom: el.getBoundingClientRect().bottom }));
  expect(box.oy).toBe("auto");
  expect(box.os).toBe("contain");
  expect(box.sh).toBeGreaterThan(box.ch);                                       // 30 rows do not fit: the box scrolls
  const pager = await page.locator(".hpager").boundingBox();
  expect(pager.y + pager.height).toBeLessThanOrEqual(860);                     // the page buttons stay on screen under it
});

test("settings: the boards list keeps the wheel at its end (overscroll contained)", async ({ page }) => {
  await openBoardSettings(page, "boards");
  const os = await page.locator(".ap-list").first().evaluate((el) => getComputedStyle(el).overscrollBehaviorY);
  expect(os).toBe("contain");
});

test("play: White / Random / Black show king pictures of a fixed size, not text characters", async ({ page }) => {
  await open(page, "#/play");
  for (const c of ["white", "random", "black"]) {
    const b = page.locator(`[data-pl-color="${c}"]`);
    await expect(b.locator(".pl-ic")).toBeVisible();
    const sz = await b.locator(".pl-ic").boundingBox();
    expect(Math.round(sz.width)).toBe(22); expect(Math.round(sz.height)).toBe(22);
    expect(await b.textContent()).not.toMatch(/[♔♚⚀]/);
  }
});

test("arcade: your own dragged move draws the streak, and the last move's squares are filled, not outlined", async ({ page }) => {
  await open(page, "#/play");
  await page.evaluate(() => { Settings.anim = "arcade"; applySettings(); PL.color = "white"; PL.tc = "none"; renderPanel(); });
  await page.locator('[data-act="play"]').click();
  await expect.poll(() => state(page, () => PL.state)).toBe("playing");
  const [ax, ay] = await squareCentre(page, "e2"), [bx, by] = await squareCentre(page, "e4");
  await page.mouse.move(ax, ay); await page.mouse.down();
  await page.mouse.move((ax + bx) / 2, (ay + by) / 2, { steps: 4 }); await page.mouse.move(bx, by, { steps: 4 });
  // the bot may answer at once and move the highlight on: look at the square in the same moment as the drop
  const look = page.evaluate(() => new Promise((ok) => { const f = () => { const el = document.querySelector('#board .sq.last[data-sq="e4"]'); if (!el) return requestAnimationFrame(f); const s = getComputedStyle(el, "::after"); ok({ fresh: el.classList.contains("fresh"), bg: s.backgroundColor, sh: s.boxShadow }); }; f(); }));
  await page.mouse.up();
  const seen = await look;
  await expect(page.locator("#board .mfx .mfx-trail.cy")).toHaveCount(1, { timeout: 500 });   // blue streak behind White's piece
  expect(seen.fresh).toBe(true);
  const after = seen;
  expect(after.sh).toBe("none");
  expect(after.bg).toMatch(/^rgba\(70, 205, 255, 0\.3/);
});

test("boards: several custom boards can be added, picked, edited and deleted", async ({ page }) => {
  await openBoardSettings(page, "boards");
  for (const col of ["#e591a3", "#3f8f86"]) {
    await page.locator('[data-ap-cb="new"]').click();
    await page.locator('[data-ap-cb-sq="d"]').click();
    await page.locator(`[data-ap-cb-pal="${col}"]`).click();
    await page.locator("[data-ap-cb-save]").click();
  }
  await expect(page.locator(".ap-bt-wrap")).toHaveCount(2);
  const ids = await state(page, () => Settings.customBoards.map((b) => b.id));
  expect(ids.length).toBe(2);
  expect(await state(page, () => Settings.theme)).toBe("custom:" + ids[1]);
  expect(await state(page, () => themeDef(Settings.theme)[1])).toBe("#3f8f86");
  await page.locator(`.ap-bt-wrap [data-set-theme="custom:${ids[0]}"]`).click();               // pick the first one
  await expect.poll(() => state(page, () => Settings.theme)).toBe("custom:" + ids[0]);
  await page.locator(`.ap-bt-wrap [data-ap-cb="${ids[0]}"]`).click();                           // its pencil opens it
  await page.locator(`[data-ap-cb-del="${ids[0]}"]`).click();
  await expect(page.locator(".ap-bt-wrap")).toHaveCount(1);
  expect(await state(page, () => Settings.theme)).toBe("green");
  await page.reload(); await open(page, "#/settings");
  expect(await state(page, () => Settings.customBoards.map((b) => b.id))).toEqual([ids[1]]);
});

test("backgrounds: several photos of your own can be added, picked and deleted", async ({ page }) => {
  await openBoardSettings(page, "background");
  const jpeg = async (color) => {
    const b64 = await page.evaluate((c) => { const cv = document.createElement("canvas"); cv.width = 64; cv.height = 40; const x = cv.getContext("2d"); x.fillStyle = c; x.fillRect(0, 0, 64, 40); return cv.toDataURL("image/jpeg").split(",")[1]; }, color);
    return { name: "bg.jpg", mimeType: "image/jpeg", buffer: Buffer.from(b64, "base64") };
  };
  const before = await page.locator(".ap-bgrow-wrap").count();
  for (const c of ["#a33", "#36a"]) {
    const n = await page.locator(".ap-bgrow-wrap").count();
    await page.locator("#bgFile").setInputFiles(await jpeg(c));
    await expect(page.locator(".ap-bgrow-wrap")).toHaveCount(n + 1);
  }
  const keys = await page.locator(".ap-bgrow-wrap [data-set-bg]").evaluateAll((els) => els.map((e) => e.dataset.setBg));
  expect(await state(page, () => Settings.bg)).toBe(keys[keys.length - 1]);
  const bgImg = await page.locator("#bgLayer").evaluate((el) => el.style.background);
  expect(bgImg).toContain("/api/background?id=" + keys[keys.length - 1].slice(7));
  await page.locator(`[data-set-bg="${keys[keys.length - 2]}"]`).click();                        // pick the other photo
  await expect.poll(() => state(page, () => Settings.bg)).toBe(keys[keys.length - 2]);
  const ok = await page.evaluate(async (id) => (await fetch("/api/background?id=" + id)).status, keys[keys.length - 2].slice(7));
  expect(ok).toBe(200);
  await page.locator(`[data-bg-del="${keys[keys.length - 2].slice(7)}"]`).click();
  await page.locator(".modal-btns button").nth(1).click();
  await expect(page.locator(".ap-bgrow-wrap")).toHaveCount(before + 1);
  expect(await state(page, () => Settings.bg)).toBe("none");
});

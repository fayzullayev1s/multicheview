// The phone layout (the Android app's screens), end to end, at a phone's size with touch.
const { test, expect, open, state } = require("../fixtures");

// The element a finger would hit at the centre of a locator: it must be the element itself (or inside it), not something on top.
async function notCovered(page, locator) {
  const box = await locator.boundingBox();
  return page.evaluate(([x, y, sel]) => { const hit = document.elementFromPoint(x, y); const want = document.querySelector(sel); return !!(hit && want && (hit === want || want.contains(hit))); },
    [box.x + box.width / 2, box.y + box.height / 2, await locator.evaluate((el) => { el.dataset.e2e = "t"; return '[data-e2e="t"]'; })]);
}
const noSideScroll = (page) => page.evaluate(() => {
  if (document.documentElement.scrollWidth <= window.innerWidth) return true;
  const out = [...document.querySelectorAll("body *")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.right > window.innerWidth + 0.5; });
  return `${document.documentElement.scrollWidth} > ${window.innerWidth}: ` + out.slice(0, 8).map((e) => e.tagName + "#" + e.id + "." + e.className + " " + Math.round(e.getBoundingClientRect().right)).join(" | ");        // says what sticks out
});
// Fully on screen right now (no scrolling needed) and nothing on top of it.
async function inReach(page, locator) {
  // let the view slide in and the floating bar fade in first (endless animations, e.g. a spinner, do not count)
  await page.waitForFunction(() => !document.getAnimations().some((a) => a.playState === "running" && a.effect && a.effect.getTiming().iterations !== Infinity));
  const box = await locator.boundingBox(), vh = page.viewportSize().height;
  return !!box && box.y >= 0 && box.y + box.height <= vh && (await notCovered(page, locator));
}
// WCAG contrast ratio of an element's text against the first solid background behind it.
const contrast = (page, sel) => page.evaluate((sel) => {
  const el = document.querySelector(sel), rgb = (c) => c.match(/[\d.]+/g).map(Number);
  let bg = null; for (let e = el; e && !bg; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c.length < 4 || c[3] === 1) bg = c; }
  const L = ([r, g, b]) => [r, g, b].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  const a = L(rgb(getComputedStyle(el).color)), b = L(bg);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}, sel);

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

test("the play button's knight is optically centred and well inside the round button", async ({ page }) => {
  await open(page);
  // Paint the knight 10x larger and find where its white ink is: the box and the ink's centre of weight.
  const k = await page.locator("#mnav .mfab svg").evaluate(async (svg) => {
    const r = svg.getBoundingClientRect(), f = 10, w = Math.round(r.width * f), h = Math.round(r.height * f);
    const c = svg.cloneNode(true); c.setAttribute("xmlns", "http://www.w3.org/2000/svg"); c.setAttribute("width", w); c.setAttribute("height", h);
    const img = new Image(); img.src = "data:image/svg+xml," + encodeURIComponent(c.outerHTML); await img.decode();
    const cv = document.createElement("canvas"); cv.width = w; cv.height = h; const x = cv.getContext("2d"); x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, w, h).data; let s = 0, sx = 0, sy = 0, x0 = w, y0 = h, x1 = 0, y1 = 0;
    for (let i = 0; i < w * h; i++) { const a = d[i * 4 + 3]; if (!a) continue; const px = i % w, py = (i / w) | 0;
      s += a; sx += a * px; sy += a * py; x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py); }
    return { boxX: r.x + (x0 + x1) / 2 / f, boxY: r.y + (y0 + y1) / 2 / f, inkX: r.x + sx / s / f, inkY: r.y + sy / s / f, h: (y1 - y0) / f };
  });
  const fab = await page.locator("#mnav .mfab").boundingBox(), cx = fab.x + fab.width / 2, cy = fab.y + fab.height / 2;
  // Optical centre: 60% of the way from the box centre to the ink centre (the base and mane are heavy; the ear and nose are thin points).
  expect(Math.abs(k.boxX + 0.6 * (k.inkX - k.boxX) - cx)).toBeLessThan(0.5);
  expect(Math.abs(k.boxY + 0.6 * (k.inkY - k.boxY) - cy)).toBeLessThan(0.5);
  expect(k.h / fab.height).toBeLessThan(0.52);                  // not crowding the button (44px knight was 0.56)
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
  await page.locator("[data-pick-theme]").click();                                  // a dropdown: system, dark, light
  await page.locator(".menu.open [data-pick]").nth(2).click();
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

test("summary: Start Review is in reach without scrolling, and starting it brings the board back into view", async ({ page }) => {
  await open(page);
  await page.locator(".mrow:has(.macc)").first().click();
  const start = page.locator('#pcta [data-act="start"]');
  await expect(start).toBeVisible();
  expect(await inReach(page, start)).toBe(true);
  await page.mouse.wheel(0, 900);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100);
  expect(await inReach(page, start)).toBe(true);
  expect((await page.locator("#vBoard .phead").boundingBox()).y).toBe(0);             // the header with the back arrow stays at the top
  await start.click();
  await expect(page.locator(".rcard-actions")).toBeVisible();
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
});

test("an unreviewed game: the Review button is in reach without scrolling", async ({ page }) => {
  await open(page);
  await page.locator(".mrow:not(:has(.macc)) .mrmid").first().click();
  const btn = page.locator('#pcta [data-act="do-review"]');
  await expect(btn).toBeVisible();
  expect(await inReach(page, btn)).toBe(true);
});

test("puzzles: Hint, Solution and Skip are in reach without scrolling; the nav pill steps aside", async ({ page }) => {
  await open(page, "#/puzzles");
  const hint = page.locator('#pbody > .actions [data-act="hint"]');
  await expect(hint).toBeVisible();
  expect(await inReach(page, hint)).toBe(true);
  await expect(page.locator("#mnav")).toBeHidden();
});

test("play setup: the colour buttons show the app's own king pictures, square, not a font glyph", async ({ page }) => {
  await open(page, "#/play");
  for (const c of ["white", "random", "black"]) {
    const ic = page.locator(`[data-pl-color="${c}"] .pl-ic`);
    const b = await ic.boundingBox();
    expect(Math.abs(b.width - b.height)).toBeLessThan(1);
    expect(await ic.locator("i").first().evaluate((i) => getComputedStyle(i).backgroundImage)).toContain("url(");
  }
});

test("light theme: the review card's text reads on its card", async ({ page }) => {
  await open(page);
  await page.evaluate(() => { Settings.mTheme = "light"; applySettings(); });
  await page.locator(".mrow:has(.macc)").first().click();
  await page.locator('[data-act="start"]').click();
  await page.locator('.rcard-actions [data-act="next"]').click();
  await expect(page.locator(".rcard .head .t")).toBeVisible();
  expect(await contrast(page, ".rcard .head .t")).toBeGreaterThan(7);
});

test("a background picture: the veil follows the theme, so dark text on the light theme stays readable on a dark picture", async ({ page }) => {
  await open(page);
  const veil = () => page.evaluate(() => getComputedStyle(document.getElementById("bgLayer"), "::after").backgroundColor);
  await page.evaluate(() => { Settings.mTheme = "light"; Settings.bg = "scene:city-night"; applySettings(); });
  const [r, g, b, a] = (await veil()).match(/[\d.]+/g).map(Number);
  expect(Math.min(r, g, b)).toBeGreaterThan(220);                // a light veil
  expect(a).toBeGreaterThanOrEqual(0.7);
  await page.evaluate(() => { Settings.mTheme = "dark"; applySettings(); });
  const [r2, , , a2] = (await veil()).match(/[\d.]+/g).map(Number);
  expect(r2).toBeLessThan(40);                                    // a dark veil
  expect(a2).toBeGreaterThanOrEqual(0.5);
  await expect(page.locator(".mlist")).toHaveCSS("border-radius", "14px");   // the list sits on a panel over the picture
});

// The board reaches both screen edges: a badge on its last file must not make the page scroll sideways.
test("review: the move's badge stays on the screen on every move", async ({ page }) => {
  await open(page);
  await page.locator(".mrow:has(.macc)").first().click();
  await page.locator('[data-act="start"]').click();
  await expect(page.locator(".rcard-actions")).toBeVisible();
  const width = page.viewportSize().width, next = page.locator('.rcard-actions [data-act="next"]');
  let atEdge = 0;
  for (let i = 0; i < 70 && (await next.isVisible()) && (await next.isEnabled()); i++) {
    await next.click();
    const right = await page.evaluate(() => Math.max(0, ...[...document.querySelectorAll("#board .mbadge")].map((b) => b.offsetLeft + b.offsetWidth / 2 + b.parentElement.getBoundingClientRect().left)));
    if (right > width * 0.95) atEdge++;
    expect(right).toBeLessThanOrEqual(width);
  }
  expect(atEdge).toBeGreaterThan(0);                              // the game has such a move, or this test checks nothing
  expect(await noSideScroll(page)).toBe(true);
});

// A WebView older than 105 does not know :has() and drops every rule that mentions it, the whole selector list included.
test("light theme on an old WebView: no dark area under a short page, room for the bottom bar", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await open(page);
  await page.evaluate(() => {
    const strip = (box) => { for (let i = box.cssRules.length - 1; i >= 0; i--) { const r = box.cssRules[i]; if (r.selectorText && r.selectorText.includes(":has(")) box.deleteRule(i); else if (r.cssRules && r.cssRules.length) strip(r); } };
    [...document.styleSheets].forEach(strip);
  });
  await page.locator(`.mnb[data-mr="settings"]`).click();
  await expect(page.locator("body")).toHaveClass(/(^| )light( |$)/);
  await expect(page.locator("html")).toHaveCSS("background-color", "rgb(250, 250, 250)");
  await expect(page.locator("#page")).toHaveCSS("padding-bottom", "116px");
});

// Shared setup for every test:
// - the page is served from e2e/.out (desktop.html or phone.html, by project); everything else comes from trainer.py;
// - nothing leaves the machine (chess.com avatars, fonts and the like are blocked), so runs are repeatable;
// - page errors and console errors fail the test.
const base = require("@playwright/test");
const fs = require("fs");
const path = require("path");

const OUT = path.join(__dirname, "..", ".out");

const test = base.test.extend({
  page: async ({ page }, use, testInfo) => {
    const file = path.join(OUT, testInfo.project.name === "phone" ? "phone.html" : "desktop.html");
    const errors = [];
    page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
    page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push("console: " + m.text()); });
    await page.route("**/*", (route) => {
      const u = new URL(route.request().url());
      if (u.hostname !== "127.0.0.1" && u.hostname !== "localhost") return route.abort();
      if (u.pathname === "/" || u.pathname === "/review.html")
        return route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: fs.readFileSync(file) });
      return route.continue();
    });
    await use(page);
    base.expect(errors, "no errors in the page").toEqual([]);
  },
});

// Open a route and wait until the app has drawn it.
async function open(page, hash = "#/history") {
  await page.goto("/" + hash);
  await page.waitForFunction(() => typeof App !== "undefined" && App.route && document.querySelector(".view.on"));      // App is a script-level const, not on window
  // the view slides in; wait for it to settle so clicks land where they look
  await page.waitForFunction(() => !document.getAnimations().some((a) => a.playState === "running" && a.effect && a.effect.target && a.effect.target.classList && a.effect.target.classList.contains("view")));
}

// Read app state (the page's own globals). Used to check what the screen cannot show cheaply, e.g. the review position.
const state = (page, fn) => page.evaluate(fn);

module.exports = { test, expect: base.expect, open, state };

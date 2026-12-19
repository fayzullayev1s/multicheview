// The update notice on the phone. The download itself is Android's side (UpdateBridge.kt): here its answers are played back.
const { test, expect, open } = require("../fixtures");

test("update: the notice, the progress, and Android's question can be opened again", async ({ page }) => {
  let installs = 0, phase = null;
  const json = (o) => (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(typeof o === "function" ? o() : o) });
  await page.route("**/api/update", json({ current: "0.3.0", latest: "9.9.9", available: true, canInstall: true, error: null, notes: "- one\n- two", size: 101749888, sizeNote: "101.7 MB" }));
  await page.route("**/api/update-install", json(() => { installs++; phase = { phase: "downloading", done: 40, total: 100 }; return { ok: true }; }));
  await page.route("**/api/update-status", json(() => phase));
  await open(page);
  const toast = page.locator("#toastHost .toast:not(.out)");
  await expect(toast).toContainText("9.9.9", { timeout: 10000 });
  const go = toast.locator("[data-toast='0']");
  await expect(go).toContainText("101.7 MB");                     // a phone may be on mobile data: the size is said before the download
  await go.click();
  await expect(toast).toContainText("40%");
  phase = { phase: "confirm" };
  await expect(go).toBeVisible();                                 // the question was closed: the same button asks again
  await go.click();
  await expect.poll(() => installs).toBe(2);
  phase = { phase: "error", error: "no connection" };
  await expect(toast).toContainText("no connection");
});

// In the app the page answers its own requests (mobile/backend.js): a failed update comes back as an answer, not as an exception.
test("update: a failed download says why, in the app too", async ({ page }) => {
  await open(page);
  await page.evaluate(() => { const real = api; api = async (p, b) => p === "/api/update-install" ? { ok: true } : p === "/api/update-status" ? { phase: "error", error: "no space" } : real(p, b); installUpdate(); });
  await expect(page.locator("#toastHost .toast:not(.out)")).toContainText("no space");
});

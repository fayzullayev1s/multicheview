// Shared by the desktop and phone language tests: walk the screens in one language and report texts that do not fit.
const fs = require("fs");
const { expect, open, state } = require("./fixtures");
const LANGS = ["uz", "ru", "en", "fr", "de", "zh", "ar", "es"];
const SHOTS = process.env.LANG_SHOTS;                  // a folder: also save a picture of every screen

const misfits = () => {
  const out = [], W = document.documentElement.clientWidth;
  for (const el of document.querySelectorAll("button, .btn, h1, h2, h3, label, .chip, .set-row-k, .ttl, .lab, .mnb span, .card span, .seg *, .tbadge, p")) {
    const r = el.getBoundingClientRect(), s = getComputedStyle(el);
    if (!r.width || !r.height || s.visibility === "hidden" || el.closest(".hrow, .mrow, .lbl, [inert], .leaving, .ap-list, .board, .moves") || !el.textContent.trim()) continue;
    const id = `${el.tagName}.${el.className} "${el.textContent.trim().slice(0, 40)}"`;
    if (el.scrollWidth > el.clientWidth + 2 && s.overflowX !== "visible" && s.overflowX !== "auto" && s.display !== "inline") out.push("cut off: " + id);
    else if (el.matches("button, .btn") && el.scrollWidth > el.clientWidth + 2) out.push("spills: " + id);
    if ((r.left < -1 || r.right > W + 1) && !el.closest(".chips, .mchips, .seg, [class*=scroll]")) out.push("off screen: " + id);
  }
  for (const box of document.querySelectorAll(".langs")) if (box.scrollWidth > box.clientWidth + 1 || box.getBoundingClientRect().width > box.parentElement.getBoundingClientRect().width + 1) out.push("spills: the language buttons");
  const pen = document.createElement("canvas").getContext("2d");
  for (const el of document.querySelectorAll("select")) {        // a dropdown's chosen text, with room for its arrow
    const s = getComputedStyle(el); if (!el.offsetWidth || el.closest(".leaving")) continue;
    pen.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
    const text = el.selectedOptions[0]?.textContent || "", room = el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
    if (pen.measureText(text).width > room + 1) out.push(`cut off: select "${text}" ${Math.round(pen.measureText(text).width - room)}px`);
  }
  if (document.scrollingElement.scrollWidth > W + 1) out.push("the page scrolls sideways");
  return out;
};

// nothing moves any more: no finite animation for three looks in a row
const settled = async (page) => { await page.evaluate(() => { window.__still = 0; }); await page.waitForFunction(() => {
  const busy = document.getAnimations().some((a) => a.playState === "running" && a.effect?.getTiming().iterations !== Infinity);
  return (window.__still = busy ? 0 : (window.__still || 0) + 1) > 2 && !document.querySelector(".leaving");
}, null, { polling: 60 }); };

async function walk(page, lang, steps) {
  await open(page);
  await page.evaluate((l) => { Settings.lang = l; applySettings(); store.set("settings", Settings); }, lang);
  await page.reload();
  const bad = [];
  for (const [name, hash, act] of steps) {
    await open(page, hash);
    if (act) await act(page);
    if (hash === "#/history" && !act) await page.locator(".hrow, .mrow").first().waitFor();
    await settled(page);
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: `${SHOTS}/${name}-${lang}.png` }); }
    for (const m of await page.evaluate(misfits)) bad.push(`${name}: ${m}`);
    expect(await state(page, () => document.documentElement.dir)).toBe(lang === "ar" ? "rtl" : "ltr");
  }
  return bad;
}
// the files run from a to h (h to a for Black) from left to right, whatever the language
const boardStands = (page) => page.evaluate(() => {
  const b = document.getElementById("board").getBoundingClientRect();
  const ps = [...document.querySelectorAll("#pcs .pc[data-sq]")].filter((p) => !p.classList.contains("fade"));
  const flip = flipFor(R.g);                             // Black at the bottom
  return ps.length > 0 && ps.every((p) => { const r = p.getBoundingClientRect(), f = p.dataset.sq.charCodeAt(0) - 97; return Math.round((r.left - b.left) / r.width) === (flip ? 7 - f : f); });
});
// the first screen; the list must be in first, or its arrival would draw over it
const welcome = async (page) => {
  await page.locator(".hrow, .mrow").first().waitFor(); await settled(page);
  await page.evaluate(() => renderWelcome()); await expect(page.locator(".langs")).toBeVisible();
};
module.exports = { welcome, LANGS, walk, boardStands, settled };

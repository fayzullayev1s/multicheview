// ================================================================== motion (the same as in MultiProapp)
// Things move the way you went: a page lower in the rail comes up from below, a section to the right comes in from the
// right, a game opens from its row. What leaves fades quickly, what arrives settles in. Nothing here runs when the system
// asks for less motion.
const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
const EASE = "cubic-bezier(.2,.8,.2,1)";
// A window covered by others is not painted and its animations stand still at their first, invisible frame. So none is
// started there, and one caught half-way is brought to its end by a timer.
function move(el, frames, ms, opt = {}) {
  if (!el || !el.animate || calm.matches || document.hidden) return null;
  const a = el.animate(frames, { duration: ms, easing: EASE, ...opt });
  setTimeout(() => { if (a.playState === "running" || a.pending) a.finish(); }, ms + (opt.delay || 0) + 60);
  return a;
}
// The rows in sight arrive one after another.
const ROWS = ".hrow,.hpager,.card2,.srow,.set-group,.pz-mode-header,.pz-cards-grid,.pz-filter-sec,.empty,.mrow,.msec,.mlnk";
function enter(box, dx = 0, dy = 8) {
  if (!box || calm.matches) return;
  const end = innerHeight, list = [...box.querySelectorAll(ROWS)].filter((el) => !el.parentElement.closest(ROWS.replace(".msec,", "")));
  list.filter((el) => { const r = el.getBoundingClientRect(); return r.height && r.top < end && r.bottom > 0; }).slice(0, 18).forEach((el, i) =>
    move(el, [{ opacity: 0, transform: `translate(${dx * 26}px,${dy}px)` }, { opacity: 1, transform: "none" }], 320, { delay: i * 20, fill: "backwards" }));
}
// A still picture of `box`, laid over it, that slides away while the new content arrives underneath.
function leave(box, dx = 0, dy = 0) {
  if (!box || calm.matches || document.hidden || !box.offsetWidth) return;
  box.parentNode.querySelectorAll(":scope > .leaving").forEach((g) => g.remove());
  const g = box.cloneNode(true);
  g.removeAttribute("id"); g.querySelectorAll("[id]").forEach((n) => n.removeAttribute("id"));
  g.classList.add("leaving"); g.inert = true; g.setAttribute("aria-hidden", "true");
  Object.assign(g.style, { left: `${box.offsetLeft}px`, top: `${box.offsetTop}px`, width: `${box.offsetWidth}px`, height: `${box.offsetHeight}px`, right: "auto", bottom: "auto", margin: 0 });
  const from = [box, ...box.querySelectorAll(".page,.hlist,.pbody,.mwrap")].map((n) => n.scrollTop);
  box.parentNode.append(g);
  [g, ...g.querySelectorAll(".page,.hlist,.pbody,.mwrap")].forEach((n, i) => { if (from[i]) n.scrollTop = from[i]; });
  move(g, [{ opacity: 1, transform: "none" }, { opacity: 0, transform: dx || dy ? `translate(${-dx * 26}px,${-dy * 20}px)` : "scale(.985)" }], 150, { easing: "ease-in", fill: "forwards" });
  setTimeout(() => g.remove(), 150);
}
// Redraws `box` (a list, a settings section) while a picture of what it showed slides away.
function swap(box, draw, dx = 0, dy = 0) { leave(box, dx, dy); draw(); enter(box, dx, dx ? 0 : dy ? dy * 14 : 8); }

// ---- one highlight per group that glides to the chosen button
function glide(box, el) {
  if (!box) return;
  let g = box.querySelector(":scope > .glider");
  if (!g) { g = document.createElement("span"); g.className = "glider"; box.prepend(g); }
  if (!el || !el.offsetWidth) { g.style.opacity = 0; return; }
  const fresh = g.style.opacity !== "1";
  if (fresh) g.style.transition = "none";
  Object.assign(g.style, { opacity: 1, width: `${el.offsetWidth}px`, height: `${el.offsetHeight}px`, transform: `translate(${el.offsetLeft}px,${el.offsetTop}px)` });
  if (fresh) { void g.offsetWidth; g.style.transition = ""; }
}
// Groups that are redrawn lose their highlight with the old markup: it is put where it stood before and glides from there.
const glideAt = {};
function glideGroup(box, key) {
  const el = [...box.children].find((n) => n.matches(".on,.active"));
  if (key && !box.querySelector(":scope > .glider") && glideAt[key] && el) {
    const g = document.createElement("span"); g.className = "glider"; g.style.cssText = glideAt[key]; g.style.transition = "none"; box.prepend(g); void g.offsetWidth; g.style.transition = "";
  }
  glide(box, el);
  const g = box.querySelector(":scope > .glider"); if (key && g) glideAt[key] = g.style.cssText;
}
function glideAll() {
  glide($("side"), document.querySelector("#side > .navi.on"));
  document.querySelectorAll(".chips,.seg,.set-tabs,.ap-tabs").forEach((box) => { if (!box.closest(".leaving")) glideGroup(box, box.dataset.gl || (box.className.split(" ")[0] + (box.id || box.firstElementChild?.getAttributeNames?.().find((a) => a.startsWith("data-")) || ""))); });
}
let glideTimer = 0;
function glideSoon() { if (!glideTimer) glideTimer = requestAnimationFrame(() => { glideTimer = 0; glideAll(); }); }
window.addEventListener("resize", glideSoon);
// whatever redraws a group (there are many places) does not have to think about its highlight
new MutationObserver((list) => {
  if (list.some((m) => { const n = m.target; return n.nodeType === 1 && !n.classList.contains("glider") && (m.type === "childList" ? n.closest?.("#side,#main,#setOverlay") && !n.closest(".board,#elines,.plate") : n.matches(".navi,.chip,.btn,.ap-tab,.set-cat-btn")); })) glideAll();      // right away, before the next paint: a covered window gets no frames
}).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] });

// ---- range inputs are filled up to their thumb
const fillRange = (r) => r.style.setProperty("--fill", ((r.value - (r.min || 0)) / ((r.max || 100) - (r.min || 0) || 1)) * 100 + "%");
document.addEventListener("input", (e) => { if (e.target.type === "range") fillRange(e.target); }, true);
const fillRanges = (root = document) => root.querySelectorAll('input[type="range"]').forEach(fillRange);
new MutationObserver(() => fillRanges()).observe(document.body, { subtree: true, childList: true });

// ---- tooltips: the name of an icon button, beside the rail and under (or over) everything else
const tipEl = document.createElement("div"); tipEl.className = "tip"; document.body.appendChild(tipEl);
let tipFor = null, tipTimer = 0;
function hideTip() { clearTimeout(tipTimer); tipFor = null; tipEl.classList.remove("on"); }
document.addEventListener("pointerover", (e) => {
  if (e.pointerType === "touch") return;
  const b = e.target.closest?.("[title],[data-tip],.navi,.me"); if (b === tipFor) return;
  hideTip(); if (!b) return;
  if (b.title) { b.dataset.tip = b.title; if (!b.getAttribute("aria-label")) b.setAttribute("aria-label", b.title); b.removeAttribute("title"); }   // our own tooltip instead of the system's
  const side = !!b.closest("#side"), text = b.dataset.tip || (side && (b.querySelector(".lbl,.nm")?.textContent || "")); if (!text) return;
  tipFor = b;
  tipTimer = setTimeout(() => {
    if (!b.isConnected) return;
    tipEl.textContent = text;
    const r = b.getBoundingClientRect(), w = tipEl.offsetWidth, h = tipEl.offsetHeight, up = r.bottom + h + 12 > innerHeight;
    tipEl.dataset.from = side ? (onRight(r) ? "right" : "left") : up ? "below" : "above";
    tipEl.style.left = (side ? (onRight(r) ? r.left - w - 8 : r.right + 8) : clamp(r.left + r.width / 2 - w / 2, 8, innerWidth - w - 8)) + "px";
    tipEl.style.top = (side ? r.top + r.height / 2 - h / 2 : up ? r.top - h - 6 : r.bottom + 6) + "px";
    tipEl.classList.add("on");
  }, side ? 120 : 420);
});
document.addEventListener("pointerdown", hideTip, true);
document.addEventListener("scroll", hideTip, true);

// ---- dropdowns: every <select> opens the app's own menu, which grows from the button
let pick = null;
function placeMenu(m, r, right) {
  const w = m.offsetWidth, h = m.offsetHeight, up = r.bottom + h + 12 > innerHeight && r.top > innerHeight - r.bottom;
  m.style.left = clamp(right ? r.right - w : r.left, 8, innerWidth - w - 8) + "px";
  m.style.top = (up ? Math.max(8, r.top - h - 6) : Math.min(r.bottom + 6, innerHeight - h - 8)) + "px";
  m.style.transformOrigin = `${right ? "right" : "left"} ${up ? "bottom" : "top"}`;
}
function closePick() { if (!pick) return; const { m, s } = pick; pick = null; s.classList.remove("held"); m.classList.remove("open"); setTimeout(() => m.remove(), 220); }
function openPick(s) {
  if (pick && pick.s === s) return closePick(); closePick();
  if (s.disabled) return;
  const m = document.createElement("div"); m.className = "menu"; m.setAttribute("role", "listbox");
  m.innerHTML = [...s.options].map((o, i) => `<button type="button" role="option" aria-selected="${o.selected}" data-pick="${i}"${o.disabled ? " disabled" : ""}><span class="tk">${o.selected ? li("check") : ""}</span><span>${esc(o.textContent)}</span></button>`).join("");
  document.body.appendChild(m);
  const r = s.getBoundingClientRect(); m.style.minWidth = Math.min(320, r.width) + "px";
  placeMenu(m, r, r.left + r.width / 2 > innerWidth / 2);
  s.classList.add("held"); pick = { m, s, y: r.top };
  const on = m.querySelector('[aria-selected="true"]'); if (on) on.scrollIntoView({ block: "nearest" });
  void m.offsetWidth; m.classList.add("open"); (on || m.querySelector("button"))?.focus({ preventScroll: true });
  m.addEventListener("click", (e) => {
    const b = e.target.closest("[data-pick]"); if (!b) return; e.stopPropagation();
    const o = s.options[+b.dataset.pick], same = s.value === o.value; closePick();
    if (!same) { s.value = o.value; s.dispatchEvent(new Event("input", { bubbles: true })); s.dispatchEvent(new Event("change", { bubbles: true })); }
  });
}
document.addEventListener("mousedown", (e) => {
  const s = e.target.closest?.("select"); if (s && !s.multiple) { e.preventDefault(); openPick(s); return; }
  if (pick && !e.target.closest(".menu")) closePick();
}, true);
document.addEventListener("keydown", (e) => {
  if (pick) {
    const all = [...pick.m.querySelectorAll("button:not(:disabled)")], i = all.indexOf(document.activeElement);
    if (e.key === "Escape" || e.key === "Tab") { const s = pick.s; closePick(); s.focus(); }
    else if (e.key === "ArrowDown") all[Math.min(all.length - 1, i + 1)].focus();
    else if (e.key === "ArrowUp") all[Math.max(0, i - 1)].focus();
    else if (e.key !== "Enter" && e.key !== " ") return;
    else return e.stopPropagation();
    e.preventDefault(); e.stopPropagation();
  } else if (e.target.matches?.("select") && ["Enter", " ", "ArrowDown", "ArrowUp"].includes(e.key)) { e.preventDefault(); e.stopPropagation(); openPick(e.target); }
}, true);
window.addEventListener("resize", closePick);
// a scroll that moves the button away closes its menu; the tail of a scroll that ended before the click does not
document.addEventListener("scroll", () => { if (pick && Math.abs(pick.s.getBoundingClientRect().top - pick.y) > 3) closePick(); }, true);

// ---- the Mac app's window has no title bar: the empty parts of the page's top strip move it, a double click zooms it
if (new URLSearchParams(location.search).get("win") === "mac") {
  const root = document.documentElement, ask = (what) => { try { window.pywebview.api[what](); } catch (e) { /* the window is still starting */ } };
  root.classList.add("mac");
  const full = () => root.classList.toggle("full", innerHeight >= screen.height - 1);      // full screen: no window buttons to leave room for
  full(); window.addEventListener("resize", full);
  document.addEventListener("mousedown", (e) => {
    if (e.button || e.clientY > 58 && !e.target.closest("#side")) return;
    if (e.target.closest("button, a, input, select, textarea, label, .me, .menu, .modal, .backdrop, #board, .panel, [role=button]")) return;
    e.preventDefault(); ask(e.detail === 2 ? "zoom" : "drag");
  });
}

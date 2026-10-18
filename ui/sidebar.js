// ================================================================== Settings > Interface > Customize sidebar
// Main items can be reordered or hidden under "More"; the puzzle modes can be pinned as their own sidebar items.
const SB_MAIN = ["history", "play", "puzzles", "insights"];
const SB_PINS = ["daily", "rush", "battle", "custom"];
const sbDefault = () => ({ order: SB_MAIN.slice(), more: [], pins: [] });
function sbClean(x) {                                      // tolerate old or hand-edited settings
  const d = sbDefault(), v = x && typeof x === "object" ? x : d;
  const order = (v.order || []).filter((id) => SB_MAIN.includes(id)), more = (v.more || []).filter((id) => SB_MAIN.includes(id) && !order.includes(id));
  SB_MAIN.forEach((id) => { if (!order.includes(id) && !more.includes(id)) order.push(id); });
  return { order, more, pins: (v.pins || []).filter((id) => SB_PINS.includes(id)) };
}
let sbDraft = null;                                        // the layout being edited in Settings (saved with Save)
const sbLabel = (id) => t("nav." + id);
function sbIcon(id) {                                      // the item's own icon, taken from the sidebar markup
  const n = document.querySelector(`#side .navi[data-route="${id}"]:not(.navi-pin) svg, #side .pz-flyout-item[data-route="${id}"] svg`);
  return n ? n.outerHTML : "";
}

// ---- the sidebar itself
let sbIcons = null;
function applySidebar() {
  const side = $("side"); if (!side) return;
  if (!sbIcons) { sbIcons = {}; [...SB_MAIN, ...SB_PINS].forEach((id) => { sbIcons[id] = sbIcon(id); }); }
  const L = sbClean(Settings.sidebar), anchor = side.querySelector(".grow1"), fly = $("puzzlesFlyout");
  side.querySelectorAll(".navi-pin, #navMore, #moreFlyout").forEach((n) => n.remove());
  L.order.forEach((id) => {
    const b = side.querySelector(`.navi[data-route="${id}"]`); if (!b) return;
    b.hidden = false; side.insertBefore(b, anchor);
    if (id === "puzzles" && fly) side.insertBefore(fly, anchor);
  });
  L.pins.forEach((id) => {
    const b = document.createElement("button");
    b.className = "navi navi-pin"; b.dataset.route = id;
    b.innerHTML = (sbIcons[id] || "").replace('class="pz-flyout-ic"', "") + `<span class="lbl">${esc(sbLabel(id))}</span>`;
    side.insertBefore(b, anchor);
  });
  L.more.forEach((id) => { const b = side.querySelector(`.navi[data-route="${id}"]`); if (b) b.hidden = true; });
  if (L.more.length) {
    const m = document.createElement("button");
    m.className = "navi"; m.id = "navMore"; m.setAttribute("aria-haspopup", "true");
    m.innerHTML = `<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="2.2"/><circle cx="12" cy="12" r="2.2"/><circle cx="19" cy="12" r="2.2"/></svg><span class="lbl">${t("sb.more")}</span>`;
    side.insertBefore(m, anchor);
    const f = document.createElement("div");
    f.id = "moreFlyout"; f.className = "pz-flyout"; f.hidden = true;
    f.innerHTML = L.more.map((id) => `<button class="pz-flyout-item" data-route="${id}">${(sbIcons[id] || "").replace(/<svg /, '<svg class="pz-flyout-ic" ')}<span class="pz-flyout-lbl">${esc(sbLabel(id))}</span></button>`).join("");
    side.insertBefore(f, anchor);
  }
  if (typeof markNav === "function" && App.route) markNav(App.route);
}
function toggleMore(open) {
  const f = $("moreFlyout"), b = $("navMore"); if (!f || !b) return;
  const show = open ?? f.hidden;
  if (show) {
    const r = b.getBoundingClientRect();
    f.hidden = false; f.style.left = (window.innerWidth <= 760 ? Math.max(8, r.left) : r.right + 8) + "px";
    f.style.top = Math.max(8, Math.min(window.innerHeight - 220, r.top - 4)) + "px";
    requestAnimationFrame(() => f.classList.add("open"));
  } else { f.classList.remove("open"); f.hidden = true; }
}
document.addEventListener("click", (e) => {
  if (e.target.closest("#navMore")) { e.stopPropagation(); toggleMore(); return; }
  if (!e.target.closest("#moreFlyout")) toggleMore(false);
  else if (e.target.closest("[data-route]")) setTimeout(() => toggleMore(false), 0);
}, true);

// ---- the settings section
function sidebarSectionHTML() {
  if (!sbDraft) sbDraft = sbClean(Settings.sidebar);
  const row = (id) => `<div class="sb-row" draggable="true" data-sb-id="${id}"><span class="sb-grip">${gripIcon()}</span><span class="sb-ic">${sbIcons ? sbIcons[id] : sbIcon(id)}</span><span class="sb-name">${esc(sbLabel(id))}</span></div>`;
  const pin = (id) => `<label class="sb-pin"><input type="checkbox" data-sb-pin="${id}"${sbDraft.pins.includes(id) ? " checked" : ""}><span class="sb-ic">${(sbIcons ? sbIcons[id] : sbIcon(id)).replace('class="pz-flyout-ic"', "")}</span><span>${esc(sbLabel(id))}</span></label>`;
  const dirty = JSON.stringify(sbDraft) !== JSON.stringify(sbClean(Settings.sidebar));
  return `<div class="set-group"><div class="set-subheading">${t("sb.title")}</div><div class="set-row-d" style="margin-bottom:14px">${t("sb.desc")}</div>
    <div class="sb-wrap">
      <div class="sb-col">
        <div class="sb-list" data-sb-zone="order">${sbDraft.order.map(row).join("")}</div>
        <div class="sb-line"></div>
        <div class="sb-more${sbDraft.more.length ? " has" : ""}" data-sb-zone="more">${sbDraft.more.map(row).join("") || `<span class="sb-more-hint">${t("sb.drag_more")}</span>`}</div>
      </div>
      <div class="sb-pins"><div class="sb-pins-h">${t("sb.pin_h")}</div>${SB_PINS.map(pin).join("")}</div>
    </div>
    <div class="sb-btns"><button class="btn" data-sb-reset="1">↺ ${t("sb.reset")}</button><button class="btn" data-sb-cancel="1"${dirty ? "" : " disabled"}>${t("cancel")}</button><button class="btn green" data-sb-save="1"${dirty ? "" : " disabled"}>${t("ap.save")}</button></div>
  </div>`;
}
const gripIcon = () => `<svg viewBox="0 0 12 20" width="10" height="18" fill="currentColor"><circle cx="3" cy="4" r="1.7"/><circle cx="9" cy="4" r="1.7"/><circle cx="3" cy="10" r="1.7"/><circle cx="9" cy="10" r="1.7"/><circle cx="3" cy="16" r="1.7"/><circle cx="9" cy="16" r="1.7"/></svg>`;
function sbRefresh() {                                     // redraw only the sidebar section, keeping the page where it is
  const host = document.querySelector(".sb-wrap"); if (!host) return renderSettingsRight();
  const tmp = document.createElement("div"); tmp.innerHTML = sidebarSectionHTML();
  host.closest(".set-group").replaceWith(tmp.firstElementChild);
}
function sbClick(e) {
  if (e.target.closest("[data-sb-reset]")) { sbDraft = sbDefault(); sbRefresh(); return true; }
  if (e.target.closest("[data-sb-cancel]")) { sbDraft = sbClean(Settings.sidebar); sbRefresh(); return true; }
  if (e.target.closest("[data-sb-save]")) { Settings.sidebar = sbClean(sbDraft); store.set("settings", Settings); applySidebar(); sbRefresh(); toast(t("sb.saved")); return true; }
  return false;
}
function sbChange(e) {
  const id = e.target.dataset && e.target.dataset.sbPin; if (!id) return false;
  sbDraft.pins = SB_PINS.filter((p) => (p === id ? e.target.checked : sbDraft.pins.includes(p)));
  sbRefresh(); return true;
}
// drag and drop between the list and the "More" box
let sbDrag = null;
document.addEventListener("dragstart", (e) => {
  const r = e.target.closest && e.target.closest(".sb-row"); if (!r) return;
  sbDrag = r.dataset.sbId; r.classList.add("dragging");
  try { e.dataTransfer.setData("text/plain", sbDrag); e.dataTransfer.effectAllowed = "move"; } catch (er) { /* some webviews */ }
});
document.addEventListener("dragend", () => { sbDrag = null; document.querySelectorAll(".sb-row.dragging, .sb-over").forEach((n) => n.classList.remove("dragging", "sb-over")); });
document.addEventListener("dragover", (e) => {
  if (!sbDrag) return;
  const z = e.target.closest && e.target.closest("[data-sb-zone]"); if (!z) return;
  e.preventDefault();
  document.querySelectorAll(".sb-over").forEach((n) => n.classList.remove("sb-over"));
  (e.target.closest(".sb-row") || z).classList.add("sb-over");
});
document.addEventListener("drop", (e) => {
  if (!sbDrag) return;
  const z = e.target.closest && e.target.closest("[data-sb-zone]"); if (!z) return;
  e.preventDefault();
  const id = sbDrag, to = z.dataset.sbZone, over = e.target.closest(".sb-row");
  sbDraft.order = sbDraft.order.filter((x) => x !== id); sbDraft.more = sbDraft.more.filter((x) => x !== id);
  const list = sbDraft[to];
  let at = list.length;
  if (over && over.dataset.sbId !== id) {
    const r = over.getBoundingClientRect(), i = list.indexOf(over.dataset.sbId);
    if (i >= 0) at = e.clientY > r.top + r.height / 2 ? i + 1 : i;
  }
  list.splice(at, 0, id);
  if (!sbDraft.order.length) { sbDraft.order.push(sbDraft.more.shift()); }   // keep at least one item in the sidebar
  sbDrag = null; sbRefresh();
});

// ================================================================== routing: #/history, #/game/<id>, #/play, #/practice, #/insights, #/settings, #/welcome
function go(path, replace) { const h = "#/" + path; if (location.hash !== h) { replace ? history.replaceState(null, "", h) : history.pushState(null, "", h); } }
const isPhone = () => document.documentElement.classList.contains("mobile");
// Where each page stands: rail order is up/down, the puzzle sections go left/right, a game opens out of the history.
const PLACE = { history: [0, 0], game: [0, 0, 1], play: [0, 1], puzzles: [0, 2], practice: [0, 2], daily: [1, 2], rush: [2, 2], battle: [3, 2], custom: [4, 2], insights: [0, 3] };
let shownRoute = null, arriving = null;
function showView(id) {
  const key = id === "vWelcome" ? "welcome" : App.route, was = shownRoute;
  if (key !== was && key !== "settings") {
    const a = PLACE[was], b = PLACE[key]; shownRoute = key;
    let dx = 0, dy = 0, grow = 0;
    if (a && b) { if (a[1] !== b[1]) dy = Math.sign(b[1] - a[1]); else if (a[0] !== b[0]) dx = Math.sign(b[0] - a[0]); else grow = b[2] ? 1 : a[2] ? -1 : 0; }
    if (was && !isPhone()) leave(document.querySelector(".view.on"), dx, dy);
    arriving = { dx, dy, grow };
    setTimeout(() => { if (id === "vBoard" && arriving) arrive(); });
  }
  ["vWelcome", "vPage", "vBoard"].forEach((v) => $(v).classList.toggle("on", v === id));
  document.body.classList.toggle("welcome-on", id === "vWelcome");
  const bar = isPhone() || id === "vWelcome" ? "" : ["history", "insights"].includes(key) ? key : a_puzzle(key) ? "puzzles" : "";
  if (bar) document.body.dataset.bar = bar; else delete document.body.dataset.bar;
  document.body.dataset.route = key; drawPlayIcon();
  if (bar === "puzzles") setBar(t("nav.puzzles"));
}
const a_puzzle = (r) => ["practice", "puzzles", "daily", "rush", "battle", "custom"].includes(r);
// The page is drawn: let it come in from where it stands. A redraw of the page already on screen stays perfectly still.
function arrive() {
  const d = arriving; if (!d) return; arriving = null;
  const { dx, dy, grow } = d;
  if ($("vBoard").classList.contains("on")) {
    const from = grow ? "scale(.965)" : `translate(${dx * 26}px,${dy * 22}px)`;
    [document.querySelector("#vBoard .stage"), $("panel")].forEach((el, i) => move(el, [{ opacity: 0, transform: from }, { opacity: 1, transform: "none" }], 320, { delay: i * 40, fill: "backwards" }));
  } else if ($("vWelcome").classList.contains("on")) move(document.querySelector(".wbox"), [{ opacity: 0, transform: "translateY(14px)" }, { opacity: 1, transform: "none" }], 420);
  else enter($("page"), dx, dx ? 0 : dy ? dy * 18 : 8);
}
// The top bar: the page's name, its search or sections in the true middle, its actions on the right.
function setBar(title, mid = "", right = "") {
  const h = $("barTitle"); if (h.textContent !== title) { h.textContent = title; move(h, [{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], 240); }
  morph($("barMid"), mid); morph($("barRight"), right);
}
const findBox = (attrs, ph, value, key) => `<label class="find">${li("search")}<input type="text" ${attrs} placeholder="${esc(ph)}" value="${esc(value)}" autocomplete="off" spellcheck="false">${key ? `<kbd>${key}</kbd>` : ""}</label>`;
const MOD = /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent) ? "⌘" : "Ctrl ";
function markNav(route) {
  const isPz = ["practice", "puzzles", "daily", "rush", "battle", "custom"].includes(route) && !document.querySelector(`#side .navi-pin[data-route="${route}"]`);   // a pinned mode lights up on its own
  document.querySelectorAll("#puzzlesFlyout .chip").forEach((b) => b.classList.toggle("on", b.dataset.route === route || (route === "practice" && b.dataset.route === "puzzles")));
  document.querySelectorAll(".navi").forEach((b) => b.classList.toggle("on", (isPz && (b.dataset.route === "puzzles" || b.dataset.route === "practice")) || b.dataset.route === route || (route === "game" && b.dataset.route === "history")));
}
// ---- a small question box: askModal({ title, text, input, buttons: [{ label, value, green }] }) -> the chosen value (or { value, text })
function askModal({ title, text, input, buttons }) {
  return new Promise((resolve) => {
    const host = document.createElement("div"); host.className = "modal-back";
    host.innerHTML = `<div class="modal" role="dialog" aria-modal="true"><h3>${esc(title)}</h3>${text ? `<p>${text}</p>` : ""}${input ? `<input class="modal-in" type="text" maxlength="24" placeholder="${esc(input)}">` : ""}<div class="modal-btns">${buttons.map((b, i) => `<button class="btn${b.green ? " green" : ""}" data-i="${i}">${esc(b.label)}</button>`).join("")}</div></div>`;
    const done = (v) => {
      document.removeEventListener("keydown", onKey, true); resolve(v);
      host.classList.add("out"); setTimeout(() => host.remove(), 170);           // fade and sink away instead of vanishing
    };
    const onKey = (e) => { if (e.key === "Escape") { e.stopPropagation(); done(buttons[0].value); } };
    host.addEventListener("click", (e) => { const b = e.target.closest("[data-i]"); if (b) { const val = buttons[+b.dataset.i].value; done(input ? { value: val, text: host.querySelector(".modal-in").value } : val); } });
    document.addEventListener("keydown", onKey, true);
    document.body.appendChild(host);
    const f = host.querySelector(".modal-in") || host.querySelector(".btn.green") || host.querySelector(".btn"); if (f) f.focus();
  });
}
// A review that is running must not be left by accident: ask whether to keep it going or cancel it.
async function askLeaveReview(wantedHash) {
  if (leaveAsking) return; leaveAsking = true;
  const g = R.g; if (g) go("game/" + g.id, true);
  const v = await askModal({ title: t("leave.title"), text: t("leave.text"), buttons: [{ label: t("leave.stay"), value: "stay", green: true }, { label: t("leave.cancel"), value: "cancel" }] });
  leaveAsking = false;
  if (v === "cancel" && R.job) {
    const id = R.job.id; R.job = null;
    if (id) api("/api/job-cancel", { job: id }).catch(() => {});
    if (g && LIB.history) { const h = LIB.history.games.find((x) => x.id === g.id); if (h) h.reviewing = false; }
    location.replace(location.pathname + location.search + "#/" + wantedHash.replace(/^#?\/?/, "")); route();
  } else { showView("vBoard"); renderPanel(); }
}
let leaveAsking = false;
async function route() {
  const h = (location.hash || "").replace(/^#\/?/, ""), [name, ...rest] = h.split("/");
  if (R.job && R.g && !(name === "game" && rest.join("/") === R.g.id)) return askLeaveReview(h || "history");
  hideToastIfStale();
  if (typeof closeAccountPopup === "function") closeAccountPopup();
  if (typeof updateSrsBadges === "function") updateSrsBadges();
  if (!API.on) return renderWelcome("noapp");
  const cfg = LIB.config || (LIB.config = await api("/api/config").catch(() => ({})));
  if (typeof updateUserChip === "function") updateUserChip();
  if (!cfg.username && name !== "settings") return renderWelcome();
  if (name === "settings" && !isPhone()) return openSettings();
  if (setOpen && closeSettings(true, name || "history")) return;
  App.route = name || "history"; markNav(App.route);
  if (App.route !== "play") stopClock();
  if (App.route === "history" || !name) return renderHistory();
  if (App.route === "game") { const id = rest.join("/"); if (!R.g || R.g.id !== id) return openGame(id); showView("vBoard"); return showReview(null); }
  if (App.route === "play") { showView("vBoard"); if (PL.state === "playing" && PL.clock) PL.last = performance.now(); return showPlay(null); }
  if (App.route === "practice" || App.route === "puzzles") { showView("vBoard"); await loadAllReviews().catch(() => {}); if (!(P.source === "practice" && P.z)) { buildQueue(); P.source = "practice"; return startPuzzle(P.queue[0] || null, "practice"); } return showSolve(null); }
  if (App.route === "daily") return routeDaily();
  if (App.route === "rush") return routeRush();
  if (App.route === "battle") return routeBattle();
  if (App.route === "custom") return routeCustom();
  if (App.route === "insights") { showView("vPage"); setBar(t("nav.insights")); $("page").innerHTML = `<div class="empty"><span class="spinner"></span></div>`; await loadAllReviews().catch(() => {}); return renderInsights(); }
  if (App.route === "settings") { showView("vPage"); return renderSettings(); }
  App.route = "history"; go("history", true); renderHistory();
}
// ---- Settings is the one thing that opens over the app; the page under it stays where it was
let setOpen = false, setUnder = null, setWas = "";
const setSig = () => JSON.stringify([Settings.lang, LIB.config && LIB.config.username]);
async function openSettings() {
  if (setOpen) { renderSettings(); return; }
  if (!shownRoute || shownRoute === "welcome") { App.route = "history"; if (LIB.config && LIB.config.username) await renderHistory(); }
  setOpen = true; setUnder = { route: App.route, hash: App.route === "game" && R.g ? "game/" + R.g.id : App.route }; setWas = setSig();
  App.route = "settings"; if (setUnder.route !== "play") stopAuto();
  renderSettings();
  $("setOverlay").inert = false; $("setOverlay").classList.add("open"); document.querySelector('.navi[data-route="settings"]').classList.add("held");
}
// Closes the box. Returns true when the page under it is the one to show and only needs a refresh in place.
function closeSettings(quiet, to) {
  if (!setOpen) return false;
  setOpen = false; $("setOverlay").classList.remove("open"); $("setOverlay").inert = true; closePick();
  document.querySelector('.navi[data-route="settings"]').classList.remove("held");
  const u = setUnder; App.route = u.route; setQ = "";
  if (!quiet) go(u.hash);
  if (quiet && to !== u.route) return false;
  if (setSig() !== setWas) { LIB.config && LIB.config.username ? (shownRoute = null, quiet || route()) : renderWelcome(); return !quiet; }
  if ($("vBoard").classList.contains("on")) { Board.refresh(); rerender(); } else if (u.route === "history") renderHistory();
  markNav(u.route);
  return true;
}
$("setOverlay").addEventListener("mousedown", (e) => { if (e.target === $("setOverlay")) closeSettings(); });
let lastToastRoute = null;
function hideToastIfStale() { /* toasts survive navigation on purpose (review ready, etc.) */ }

// ================================================================== welcome (first run: ask for the chess.com username)
function renderWelcome(mode) {
  showView("vWelcome"); markNav(null);
  HV.exhausted = false;
  const langs = Object.keys(I18N).map((l) => `<button data-lang="${l}" class="btn${Settings.lang === l ? " on" : ""}">${I18N[l]["lang.name"] || l}</button>`).join("");
  $("vWelcome").innerHTML = `<div class="welcome"><div class="wbox">
    <div class="hero" style="background-image:url(${$("logoMark").src})"></div>
    <h2>${t("welcome.title")}</h2><p>${mode === "noapp" ? t("welcome.noapp") : t("welcome.sub")}</p>
    ${mode === "noapp" ? "" : `<form id="wForm"><div class="field"><span class="pre">chess.com/</span><input id="wUser" autocomplete="off" spellcheck="false" placeholder="${t("welcome.ph")}" value="${esc(store.get("username", ""))}"></div>
    <div class="werr" id="wErr"></div>
    <button class="btn green wide" id="wGo" type="submit">${t("welcome.go")}</button></form>
    <p class="small muted" style="margin:14px 0 0">${t("welcome.first30")}</p>
    <p class="small muted" style="margin:8px 0 0">${t("welcome.privacy")}</p>`}
    <div class="langs seg">${langs}</div></div></div>`;
  $("vWelcome").querySelectorAll("[data-lang]").forEach((b) => b.onclick = () => { Settings.lang = b.dataset.lang; applySettings(); applyI18n(); renderWelcome(mode); });
  arrive();
  const f = $("wForm"); if (!f) return;
  $("wUser").focus();
  f.onsubmit = async (e) => {
    e.preventDefault(); Sound.unlock();
    const u = $("wUser").value.trim(); if (!u) return;
    $("wGo").innerHTML = `<span class="spinner"></span> ${t("welcome.loading")}`; $("wGo").disabled = true; $("wErr").textContent = "";
    try {
      LIB.config = await api("/api/config", { username: u }); store.set("username", LIB.config.username);
      HV.exhausted = false;
      $("wGo").innerHTML = `<span class="spinner"></span> ${t("pull.loading")}`;
      const j = await api("/api/pull", { count: PAGE });
      LIB.history = j.history; Sound.play("start"); go("history"); route();
    } catch (err) { $("wErr").textContent = err.message; $("wGo").disabled = false; $("wGo").textContent = t("welcome.go"); Sound.play("illegal"); }
  };
}

// ================================================================== game history (like the archive page you know)
const PAGE = 30;
const HV = { tab: "all", tc: "all", sort: "new", q: "", shown: PAGE, page: 1, exhausted: false, pulling: false };
function moreBoxHTML(list) {
  const unrevealed = Math.max(0, list.length - HV.shown);
  const canPull = (HV.tab === "all" || HV.tab === "chesscom") && !HV.q && HV.tc === "all";
  if (unrevealed > 0 || (canPull && !HV.exhausted)) {
    const btnContent = HV.pulling ? `<span class="spinner"></span> ${t("hist.loading_more")}` : t("hist.more_btn");
    return `<div class="hmore"><button class="btn" data-act="hist-more"${HV.pulling ? " disabled" : ""}>${btnContent}</button><div style="width:36px;height:1px;background:var(--line);margin-top:2px"></div></div>`;
  }
  if (canPull && HV.exhausted) {
    return `<div class="hmore"><div class="small muted">${t("hist.no_more")}</div></div>`;
  }
  return "";
}
async function pullNextBatch(revealBatch) {
  HV.pulling = true;
  renderHistory();
  try {
    const j = await api("/api/pull", { count: PAGE });
    LIB.history = j.history;
    LIB.history.stale = false;
    if (j.added === 0) {
      HV.exhausted = true;
    } else {
      if (revealBatch) HV.shown += PAGE;
      Sound.play("notify");
      toast(tn("pull.added", j.added));
    }
  } catch (e) {
    toast(esc(e.message));
  } finally {
    HV.pulling = false;
    renderHistory();
  }
}
async function onHistMore() {
  if (HV.pulling) return;
  const list = filteredGames();
  const unrevealed = Math.max(0, list.length - HV.shown);
  const canPull = (HV.tab === "all" || HV.tab === "chesscom") && !HV.q && HV.tc === "all" && !HV.exhausted;
  if (unrevealed > 0) {
    HV.shown += PAGE;
    const remainingAfter = Math.max(0, list.length - HV.shown);
    if (remainingAfter < PAGE && canPull) {
      return pullNextBatch(false);
    }
    return renderHistory();
  }
  if (canPull) {
    return pullNextBatch(true);
  }
}
// ---- pages (computer layout): 30 games a page. The page count comes from how many games the player has on chess.com,
// so any page can be opened; the games a far page needs are fetched from chess.com when it is opened.
// (The phone layout keeps its "More games" button: mobile/ui.js has its own history screen.)
const histCanPull = () => (HV.tab === "all" || HV.tab === "chesscom") && !HV.q && HV.tc === "all" && HV.sort === "new";
function histCount(list) {
  if (!histCanPull() || HV.exhausted) return { total: list.length, pages: Math.max(1, Math.ceil(list.length / PAGE)) };
  const H = LIB.history || {}, all = H.games || [], cc = all.filter((g) => g.source === "chesscom").length;
  const ccTotal = Math.max(H.total || 0, cc), total = Math.max(list.length, HV.tab === "chesscom" ? ccTotal : ccTotal + all.length - cc);
  // chess.com's count leaves out unrated games, so while older games may still be there, one more page is always offered
  return { total, pages: Math.max(1, Math.ceil(Math.max(total, list.length + 1) / PAGE)) };
}
async function histGoPage(p) {
  if (HV.pulling) return;
  const { pages } = histCount(filteredGames());
  const was = HV.page; HV.page = Math.max(1, Math.min(pages, Math.round(+p) || 1)); histSlide(Math.sign(HV.page - was)); 
  if (filteredGames().length < HV.page * PAGE && histCanPull() && !HV.exhausted) {
    HV.pulling = true; renderHistory(true);
    try {
      while (filteredGames().length < HV.page * PAGE) {
        const j = await api("/api/pull", { count: Math.min(1000, HV.page * PAGE - filteredGames().length) });
        LIB.history = j.history; LIB.history.stale = false;
        if (!j.added) { HV.exhausted = true; break; }
      }
    } catch (e) { toast(esc(e.message)); }
    HV.pulling = false;
    HV.page = Math.min(HV.page, histCount(filteredGames()).pages);
  }
  renderHistory(true);
}
function pagerHTML(p, n) {
  if (n <= 1) return "";
  const nums = [...new Set([1, p - 2, p - 1, p, p + 1, p + 2, n])].filter((x) => x >= 1 && x <= n).sort((a, b) => a - b);
  let h = "", prev = 0;
  const dis = HV.pulling ? " disabled" : "";                // while a far page's games are being fetched, the buttons wait
  for (const x of nums) { if (x - prev > 1) h += `<span class="hp-gap">…</span>`; h += `<button class="hp-n${x === p ? " on" : ""}" data-hpage="${x}"${dis}>${x}</button>`; prev = x; }
  return `<div class="hpager"><button class="hp-n hp-arr" data-hpage="${p - 1}"${p <= 1 || HV.pulling ? " disabled" : ""} aria-label="‹">${li("prev")}</button>${h}` +
    `<button class="hp-n hp-arr" data-hpage="${p + 1}"${p >= n || HV.pulling ? " disabled" : ""} aria-label="›">${li("next")}</button>` +
    `<label class="hp-go">${t("hist.page")}<input type="number" min="1" max="${n}" value="${p}" data-hpage-in="1"${dis}><span>/ ${n}</span></label></div>`;
}
async function loadHistory(refresh) {
  LIB.history = await api("/api/history" + (refresh ? "?refresh=1" : ""));
  LIB.history.stale = false; return LIB.history;
}
function thumbSVG(fen, flip) {
  if (!fen) return `<svg class="thumb" viewBox="0 0 8 8"></svg>`;
  const [l, d] = themeDef(Settings.theme), b = P0(fen).b;
  let s = "";
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
    const x = flip ? 7 - f : f, y = flip ? 7 - r : r, c = b[r * 8 + f];
    s += `<rect x="${x}" y="${y}" width="1" height="1" fill="${(f + r) % 2 ? d : l}"/>` + (c ? `<image href="${PIECES[c]}" x="${x}" y="${y}" width="1" height="1"/>` : "");
  }
  return `<svg class="thumb" viewBox="0 0 8 8" shape-rendering="crispEdges">${s}</svg>`;
}
const TC_ICON = { bullet: li("bullet"), blitz: li("blitz"), rapid: li("rapid"), daily: li("sun"), bot: li("engine") };
function tcLabel(g) {
  const s = g.timeControl || ""; if (g.timeClass === "bot") return s && s !== "-" ? fmtTc(s) : t("hist.bot");
  if (s.includes("/")) return tn("days_n", Math.round(+s.split("/")[1] / 86400));
  return fmtTc(s);
}
function fmtTc(s) { const [b, inc] = s.split("+").map(Number); if (!b) return "–"; return inc ? iso(`${b >= 60 ? b / 60 : b + "s"} + ${inc}`) : b >= 60 ? t("hist.min", { n: b / 60 }) : b + "s"; }
const fmtDate = (sec) => (sec ? fmtDay(new Date(sec * 1000)) : "");
function filteredGames() {
  const all = (LIB.history && LIB.history.games) || [], q = HV.q.toLowerCase();
  let list = all.filter((g) => (HV.tab === "all" || (HV.tab === "bot" ? g.source === "played" : HV.tab === "reviewed" ? g.reviewed : g.source === "chesscom")) &&
    (HV.tc === "all" || g.timeClass === HV.tc) && (!q || ((g.white.name || "") + " " + (g.black.name || "") + " " + (g.opening || "")).toLowerCase().includes(q)));
  if (HV.sort === "old") list = list.slice().reverse();
  return list;
}
function historyRow(g, i) {
  const me = g.myWhite ? g.white : g.black, them = g.myWhite ? g.black : g.white, res = g.result;
  const p = (x, white) => `<div class="p"><span class="sq ${white ? "w" : "b"}"></span>${esc(x.name || "?")}${x.rating ? `<span class="rt">${x.rating}</span>` : ""}</div>`;
  const score = (white) => (res === "D" ? "½" : (res === "W") === (white === g.myWhite) ? "1" : "0");
  let right;
  if (g.plies === 0) right = `<div class="acol revbtn"><span class="muted" style="font-size:12px;white-space:nowrap">${t("hist.no_moves")}</span></div>`;
  else if (g.reviewed) right = `<div class="accs acol"><span class="${g.myWhite ? "mine" : ""}">${g.accW != null ? g.accW.toFixed(1) : "–"}</span><span class="${!g.myWhite ? "mine" : ""}">${g.accB != null ? g.accB.toFixed(1) : "–"}</span></div>`;
  else if (g.reviewing) right = `<div class="acol revbtn"><button class="btn sm" disabled><span class="spinner" style="width:14px;height:14px;border-width:2px"></span></button></div>`;
  else right = `<div class="acol revbtn"><button class="btn sm" data-review="${esc(g.id)}">${t("hist.review")}</button></div>`;
  const favs = store.get("fav", {}), isFav = !!(g.id && favs[g.id]);
  const favHeart = isFav ? ` <span class="bad-t favh" data-tip="${t("fav.remove")}">${li("heart")}</span>` : "";
  return `<div class="hrow" data-game="${esc(g.id)}">
    ${thumbSVG(g.fen, !g.myWhite)}
    <div class="tc">${TC_ICON[g.timeClass] || TC_ICON.rapid}<span>${esc(tcLabel(g))}</span></div>
    <div class="pl">${p(g.white, true)}${p(g.black, false)}<div class="meta">${g.opening ? `<span>${esc(g.opening)}</span>` : ""}<span>${tn("moves_n", Math.ceil((g.plies || 0) / 2))}</span><span>${esc(howEnded(g.termination) || t("end." + (g.how || "")))}</span></div></div>
    <div class="res2"><span>${score(true)}</span><span class="rb ${res}">${li(res === "W" ? "plus" : res === "L" ? "minus" : "equal")}</span><span>${score(false)}</span></div>
    ${right}<div class="hdate">${favHeart}${fmtDate(g.end)}</div></div>`;
}
// Opening the history picks up whatever was played since the last visit (once per page load and account).
async function syncNewGames() {
  const u = LIB.config && LIB.config.username;
  if (!API.on || !u || HV.syncedFor === u) return;
  HV.syncedFor = u;
  try {
    const j = await api("/api/pull", { count: 50, sync: true });
    LIB.history = j.history; LIB.history.stale = false;
    if (j.added) { toast(tn("pull.added", j.added)); Sound.play("notify"); }
  } catch (e) { /* offline or chess.com unreachable: keep showing what we already have */ }
}
// New chess.com games show up in Game History while the app stays open: check every 45 s (and when the window comes back to the front).
let autoSyncBusy = false, autoSyncAt = 0;
async function autoSync(force) {
  const u = LIB.config && LIB.config.username;
  if (!API.on || !u || autoSyncBusy || document.hidden) return;
  if (!force && Date.now() - autoSyncAt < 30000) return;
  autoSyncBusy = true; autoSyncAt = Date.now();
  try {
    const j = await api("/api/pull", { count: 50, sync: true });
    if (j.added) {
      LIB.history = j.history; LIB.history.stale = false;
      toast(tn("pull.added", j.added)); Sound.play("notify");
      if (App.route === "history") renderHistory();
    }
  } catch (e) { /* offline or chess.com unreachable: try again next time */ }
  autoSyncBusy = false;
}
setInterval(() => autoSync(false), 45000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) autoSync(false); });
window.addEventListener("focus", () => autoSync(false));
async function renderHistory(toTop) {
  showView("vPage"); markNav("history");
  const pg = $("page");
  if (HV.syncedFor !== (LIB.config && LIB.config.username)) {
    pg.innerHTML = `<div class="empty"><span class="spinner"></span><p>${t("hist.checking")}</p></div>`;
    await syncNewGames();
  }
  if (!LIB.history || LIB.history.stale) {
    if (!LIB.history) pg.innerHTML = `<div class="empty"><span class="spinner"></span><p>${t("hist.loading")}</p></div>`;
    try { await loadHistory(false); } catch (e) { pg.innerHTML = `<div class="empty">${esc(e.message)}<p><button class="btn" data-act="hist-retry">${t("retry")}</button></p></div>`; return; }
  }
  const H = LIB.history, prof = H.profile || {}, all = H.games || [], list = filteredGames();
  const cnt = { all: all.length, chesscom: all.filter((g) => g.source === "chesscom").length, bot: all.filter((g) => g.source === "played").length, reviewed: all.filter((g) => g.reviewed).length };
  const oldBox = pg.querySelector(".hlist.hscroll"), stList = oldBox ? oldBox.scrollTop : 0;
  const cnt2 = histCount(list);
  if (!HV.pulling) HV.page = Math.max(1, Math.min(HV.page, cnt2.pages));
  const from = (HV.page - 1) * PAGE;
  setBar(t("nav.history"), findBox('data-hv="q"', t("hist.search"), HV.q, MOD + "K"),
    `${H.offline ? `<span class="offl" title="${esc(t("hist.offline"))}">${li("alert")}${t("hist.offline")}</span>` : ""}<button class="iconbtn" data-act="hist-refresh" title="${esc(t("hist.refresh"))}">${li("refresh")}</button>`);
  pg.innerHTML = `<div class="hwrap"><div class="htools"><div class="chips">${["all", "chesscom", "bot", "reviewed"].map((k) => `<button class="chip${HV.tab === k ? " on" : ""}" data-htab="${k}">${t("hist.tab." + k)} <i>${cnt[k]}</i></button>`).join("")}</div>
      <select data-hv="tc">${["all", "bullet", "blitz", "rapid", "daily", "bot"].map((k) => `<option value="${k}"${HV.tc === k ? " selected" : ""}>${t("hist.tc." + k)}</option>`).join("")}</select>
      <select data-hv="sort"><option value="new"${HV.sort === "new" ? " selected" : ""}>${t("hist.sort.new")}</option><option value="old"${HV.sort === "old" ? " selected" : ""}>${t("hist.sort.old")}</option></select></div>
    <div class="hlist hscroll">${HV.pulling && from >= list.length ? `<div class="empty"><span class="spinner"></span><p>${t("hist.loading_more")}</p></div>`
      : list.length ? list.slice(from, from + PAGE).map(historyRow).join("") : `<div class="empty">${li("history")}${t("hist.empty")}</div>`}</div>
    ${pagerHTML(HV.page, cnt2.pages)}</div>`;
  const box = pg.querySelector(".hlist.hscroll");
  if (box && !toTop) box.scrollTop = stList;
  if (arriving) arrive(); else if (HV.from) { enter(pg, HV.from, 0); HV.from = 0; }
}
// a filter or page button: the old rows slide off the way you went, the new ones follow
function histSlide(dx) { const l = document.querySelector("#page .hlist"); if (l && dx) { leave(l, dx); HV.from = dx; } }

// ================================================================== insights
// ---- opening report: score, accuracy and book depth per opening family (chess.com names are very specific, so group them)
const openingFamily = (n) => {
  if (!n) return null;
  n = n.split(":")[0].replace(/\.\.\..*$/, "").trim();
  const m = n.match(/^(.*?\b(?:Opening|Game|Defense|Defence|Gambit|Attack|System|Indian)(?:\s+(?:Accepted|Declined|Refused))?)\b/);
  return (m ? m[1] : n.split(/\s+/).slice(0, 3).join(" ")).trim();
};
function openingsCard(gs) {
  const by = {};
  gs.forEach((g) => {
    const f = openingFamily(g.meta && g.meta.opening); if (!f || f === "Undefined") return;
    const o = by[f] || (by[f] = { n: 0, W: 0, D: 0, L: 0, acc: [], book: [] }), r = resultFor(g);
    o.n++; o[r]++; if (g.myAcc != null) o.acc.push(g.myAcc);
    o.book.push(Math.ceil(((g.meta && g.meta.bookPlies) || 0) / 2));
  });
  const rows = Object.entries(by).sort((a, b) => b[1].n - a[1].n).slice(0, 8);
  if (!rows.length) return "";
  const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  return `<div class="card2 opn wide"><h3>${t("ins.openings")}</h3>
    <div class="opr head"><span></span><span>${t("ins.op_games")}</span><span>${t("ins.op_score")}</span><span>${t("ins.op_acc")}</span><span>${t("ins.op_book")}</span></div>` +
    rows.map(([name, o]) => { const acc = mean(o.acc), bk = mean(o.book);
      return `<div class="opr"><b title="${esc(name)}">${esc(name)}</b><span>${o.n}</span>
        <span class="wdl" title="${o.W}–${o.D}–${o.L}"><i class="w" style="width:${(100 * o.W) / o.n}%"></i><i class="d" style="width:${(100 * o.D) / o.n}%"></i><i class="l" style="width:${(100 * o.L) / o.n}%"></i></span>
        <span>${acc != null ? acc.toFixed(1) + "%" : "–"}</span><span>${bk != null ? bk.toFixed(1) : "–"}</span></div>`; }).join("") + `</div>`;
}

function renderInsights() {
  const gs = Object.values(LIB.reviews), n = puzzles.length || 1, th = {}; puzzles.forEach((z) => { th[z.pz.theme] = (th[z.pz.theme] || 0) + 1; });
  const tt = (k) => th[k] || 0;
  if (!gs.length) { $("page").innerHTML = `<div class="empty">${li("insights")}${t("ins.empty")}</div>`; arrive(); return; }
  const W = gs.filter((g) => resultFor(g) === "W").length, L = gs.filter((g) => resultFor(g) === "L").length, D = gs.length - W - L;
  const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
  const accAll = avg(gs.map((g) => g.myAcc).filter((x) => x != null)), accWh = avg(gs.filter((g) => g.myWhite).map((g) => g.myAcc).filter((x) => x != null)), accBl = avg(gs.filter((g) => !g.myWhite).map((g) => g.myAcc).filter((x) => x != null));
  const brill = gs.reduce((c, g) => c + g.plies.filter((p) => p.mine && p.cls === "brilliant").length, 0), great = gs.reduce((c, g) => c + g.plies.filter((p) => p.mine && p.cls === "great").length, 0);
  const timeLoss = gs.filter((g) => resultFor(g) === "L" && /time/i.test(g.termination)), timeLossWin = timeLoss.filter((g) => (g.myWhite ? g.finalEv : -g.finalEv) >= 300);
  const gave = tt("hung_piece") + tt("ignored_threat") + tt("fell_for_tactic") + tt("lost_pawn") + tt("allowed_mate"), missed = tt("missed_material") + tt("missed_tactic") + tt("missed_mate");
  const L1 = [];
  [[gave, t("ins.gave", { p: Math.round((100 * gave) / n) }) + `<span class='habit'>${t("ins.gave_habit")}</span>`],
   [missed, t("ins.missed", { n: missed }) + `<span class='habit'>${t("ins.missed_habit")}</span>`]].filter(([c]) => c / n >= 0.15).sort((a, b) => b[0] - a[0]).forEach(([, x]) => L1.push(x));
  if (timeLoss.length) L1.push(t("ins.time", { a: timeLoss.length, n: L }) + (timeLossWin.length ? " " + t("ins.time_winning") : "") + `<span class='habit'>${t("ins.time_habit")}</span>`);
  if (accWh != null && accBl != null && Math.abs(accWh - accBl) >= 5) L1.push(t("ins.color", { c: t(accWh < accBl ? "color.white" : "color.black"), a: Math.min(accWh, accBl).toFixed(1), b: Math.max(accWh, accBl).toFixed(1) }) + `<span class='habit'>${t("ins.color_habit")}</span>`);
  const ph = { open: 0, mid: 0, end: 0 }; puzzles.forEach((z) => ph[z.phase]++);
  const tmax = Math.max(1, ...Object.values(th)), pmax = Math.max(1, ...Object.values(ph));
  setBar(t("nav.insights"), "", `<span class="muted">${t("ins.based", { g: gs.length, m: puzzles.length })}</span>`);
  const bars = (keys, n, max, act, label) => `<div class="bars">${keys.map((k) => `<button class="bar" data-act="${act}" data-${act}="${k}"><span>${esc(t(label + k))}</span><div class="tr"><div class="fi" style="width:${(100 * n[k]) / max}%"></div></div><b>${n[k]}</b></button>`).join("")}</div>`;
  $("page").innerHTML = `<div class="col ins-grid">
    <div class="wide cards ins-top">${[[W + "–" + L + (D ? "–" + D : ""), t("ins.record")], [accAll != null ? accAll.toFixed(1) + "%" : "–", t("ins.avg_acc")], [(accWh != null ? accWh.toFixed(0) : "–") + " / " + (accBl != null ? accBl.toFixed(0) : "–"), t("ins.wb")], [brill, clsLabel("brilliant")], [great, clsLabel("great")]]
      .map(([v, l]) => `<div class="card"><b>${v}</b><span>${l}</span></div>`).join("")}</div>
    <div class="card2 pcard2 wide"><ol class="lessons">${L1.slice(0, 4).map((x) => "<li>" + x + "</li>").join("") || `<li>${t("ins.none")}</li>`}</ol></div>
    <div class="stack"><div class="card2 pcard2"><h3>${t("ins.types")}</h3>${bars(Object.keys(THEMES).filter((k) => th[k]).sort((a, b) => th[b] - th[a]), th, tmax, "theme", "theme.")}</div>${renderWeeklyPlanCard(gs)}</div>
    <div class="stack"><div class="card2 pcard2"><h3>${t("ins.when")}</h3>${bars(PHASES, ph, pmax, "phase", "phase.")}</div>${renderTimeCard(gs)}</div>
    <div class="wide">${renderTrendsCard(gs)}</div>${openingsCard(gs)}</div>`;
  arrive();
}

// ================================================================== settings
let setTab = store.get("setTab", "board");
let setQ = "";
let cachedPieceSets = null, cachedCustom = [];
let cachedScenes = null;
let cachedCustomBgs = null;        // ids of your own photos (from /api/backgrounds), null until loaded
let setAddAccOpen = false;

const SET_CATS = ["board", "gameplay", "analysis", "puzzles", "sound", "interface", "account", "data"];

function pieceSrcFor(setId, ch) {
  if (setId === "classic") return (PIECES && PIECES[ch]) || "";
  return pieceURL(setId, ch);
}

const CAT_IC = { board: "board", gameplay: "play", analysis: "insights", puzzles: "puzzles", sound: "sound", interface: "screen", account: "user", data: "data" };
const catIcon = (cat) => li(CAT_IC[cat] || "settings");

function settingsPieceSetsHTML() {
  const sets = ["classic", "blindfold"].concat((cachedPieceSets || []).filter((s) => s !== "classic"));
  let h = sets.map((s) => {
    const name = prettySet(s);
    if (s === "blindfold") return `<div class="set-pc-wrap"><button class="set-pc-card${Settings.pieces === s ? " on" : ""}" data-set-pieces="${s}" title="${esc(t("ap.blindfold_d"))}">
      <div class="set-pc-prev set-pc-blind">${eyeOffIcon()}</div><div class="set-pc-name">${esc(name)}</div></button></div>`;
    const wN = pieceSrcFor(s, "N"), bK = pieceSrcFor(s, "k");
    const del = cachedCustom.includes(s) ? `<span class="set-pc-del" data-pieces-del="${esc(s)}" role="button" title="${esc(t("pc.delete"))}">${li("x")}</span>` : "";
    return `<div class="set-pc-wrap"><button class="set-pc-card${Settings.pieces === s ? " on" : ""}" data-set-pieces="${s}">
      <div class="set-pc-prev"><span class="set-pc-img" style="background-image:url(${wN})"></span><span class="set-pc-img" style="background-image:url(${bK})"></span></div>
      <div class="set-pc-name">${esc(name)}</div>
    </button>${del}</div>`;
  }).join("");
  h += `<div class="set-pc-wrap"><button class="set-pc-card add" data-pieces-add="1"><div class="set-pc-prev"><span class="set-pc-plus">${li("plus")}</span></div><div class="set-pc-name">${t("pc.add")}</div></button></div>`;
  h += `<div class="set-pieces-hint muted small" style="grid-column:1/-1">${t("pc.format")}<button class="pc-guide" data-pc-guide="1">${guideIcon()}${t("pc.guide")}</button></div>`;
  if (sets.length <= 1) {
    h += `<div class="set-pieces-hint muted small">${t("set.pieces_hint")}</div>`;
  }
  return h;
}

const guideIcon = () => li("book");
function settingsScenesHTML() {
  if (cachedScenes === null) {
    cachedScenes = [];
    if (API.on) {
      api("/api/backgrounds").then((res) => {
        cachedScenes = (res && res.scenes) || [];
        cachedCustomBgs = (res && res.customs) || (res && res.custom ? ["0"] : []);       // photos saved earlier (e.g. before a reinstall) show up again
        if (App.route === "settings") renderSettingsRight();
      }).catch(() => {});
    }
  }
  if (!cachedScenes || !cachedScenes.length) return "";
  return cachedScenes.map((stem) => {
    const key = "scene:" + stem;
    const isSelected = (Settings.bg || "none") === key;
    const name = t("bg.scene." + stem);
    return `<button class="bgsw scene${isSelected ? " on" : ""}" data-set-bg="${key}" title="${esc(name)}" aria-label="${esc(name)}" style="background-image:url(/backgrounds/${stem}-t.jpg)"></button>`;
  }).join("");
}

const togRow = (k, label, desc) => `
<label class="set-row set-row-toggle">
  <div class="sw2"><input type="checkbox" data-set="${k}"${Settings[k] ? " checked" : ""}><span></span></div>
  <div class="set-row-text"><div class="set-row-k">${label}</div>${desc ? `<div class="set-row-d">${desc}</div>` : ""}</div>
</label>`;

const ctlRow = (label, desc, ctl) => `
<div class="set-row set-row-2col${/class="(seg|range)|type="password"/.test(ctl) ? " wide-ctl" : ""}">
  <div class="set-row-text"><div class="set-row-k">${label}</div>${desc ? `<div class="set-row-d">${desc}</div>` : ""}</div>
  <div class="set-row-ctl">${ctl}</div>
</div>`;

// theme and language are dropdowns, like everywhere in the family
const langPick = () => `<select data-pick-lang="1">${Object.keys(I18N).map((l) => `<option value="${l}"${Settings.lang === l ? " selected" : ""}>${esc(I18N[l]["lang.name"] || l)}</option>`).join("")}</select>`;
const themeRow = () => ctlRow(t("if.theme"), "", `<select data-pick-theme="1">${["system", "dark", "light"].map((k) => `<option value="${k}"${uiTheme() === k ? " selected" : ""}>${t("if.theme." + k)}</option>`).join("")}</select>`);

function dataRowHTML(kind, label, desc) {
  return `
<div class="set-row set-row-2col">
  <div class="set-row-text"><div class="set-row-k">${label}</div><div class="set-row-d">${desc}</div></div>
  <div class="set-row-ctl">
    <button class="set-btn-danger" data-set-reset="${kind}">${t("set.reset")}</button>
  </div>
</div>`;
}

function featuresHTML() {
  const ex = figSan({ san: "Nf3", w: true });
  return `<div class="set-group"><div class="set-subheading">${t("if.features")}</div>
    ${togRow("showStreaks", t("if.streaks"), t("if.streaks_d"))}
    ${togRow("postGame", t("if.postgame"), t("if.postgame_d"))}
    ${togRow("pieceIcons", t("if.icons"), `${t("if.icons_d")} <span class="if-ex">1. e4 e5 2. ${ex}</span>`)}
  </div>`;
}
function getSearchableItems() {
  return [
    { cat: "board", id: "coords", label: t("set.coords"), desc: t("set.coords_d"), html: () => togRow("coords", t("set.coords"), t("set.coords_d")) },
    { cat: "board", id: "legal_moves", label: t("set.legal_moves"), desc: t("set.legal_moves_d"), html: () => togRow("legalMoves", t("set.legal_moves"), t("set.legal_moves_d")) },
    { cat: "board", id: "pieces", label: t("set.pieces"), desc: t("set.pieces_hint"), html: () => `<div class="set-group"><div class="set-subheading">${t("set.pieces")}</div><div class="set-piece-grid">${settingsPieceSetsHTML()}</div></div>` },
    { cat: "board", id: "board_theme", label: t("set.board_theme"), desc: t("set.theme_classic") + " " + t("set.theme_textured") + " " + t("ap.custom"), html: () => `<div class="set-group"><div class="set-subheading">${t("set.board_theme")}</div>${apBoardsHTML()}</div>` },
    { cat: "board", id: "presets", label: t("ap.tab.presets"), desc: t("ap.custom"), html: () => `<div class="set-group"><div class="set-subheading">${t("ap.tab.presets")}</div>${apPresetsHTML()}</div>` },
    { cat: "board", id: "move_method", label: t("mv.method"), desc: t("mv.title") + " " + t("mv.drag") + " " + t("mv.click"), html: () => apMoveSection() },
    { cat: "board", id: "effects", label: t("fx.title"), desc: t("fx.result") + " " + t("fx.celebrate") + " " + t("fx.anim") + " " + t("set.anim"), html: () => apEffectsSection() },

    { cat: "gameplay", id: "premoves", label: t("set.premoves"), desc: t("set.premoves_d"), html: () => togRow("premoves", t("set.premoves"), t("set.premoves_d")) },
    { cat: "gameplay", id: "auto_queen", label: t("set.auto_queen"), desc: t("set.auto_queen_d"), html: () => togRow("autoQueen", t("set.auto_queen"), t("set.auto_queen_d")) },
    { cat: "gameplay", id: "confirm_resign", label: t("set.confirm_resign"), desc: t("set.confirm_resign_d"), html: () => togRow("confirmResign", t("set.confirm_resign"), t("set.confirm_resign_d")) },

    { cat: "analysis", id: "live_feedback", label: t("set.live_feedback"), desc: t("set.live_feedback_d"), html: () => togRow("liveFeedback", t("set.live_feedback"), t("set.live_feedback_d")) },
    { cat: "analysis", id: "play_eval", label: t("set.play_eval"), desc: t("set.play_eval_d"), html: () => togRow("playEval", t("set.play_eval"), t("set.play_eval_d")) },
    { cat: "analysis", id: "arrows", label: t("set.arrows"), desc: t("set.arrows_d"), html: () => togRow("arrows", t("set.arrows"), t("set.arrows_d")) },
    { cat: "analysis", id: "engine", label: t("set.engine"), desc: t("set.engine_d"), html: () => togRow("engine", t("set.engine"), t("set.engine_d")) },
    { cat: "analysis", id: "guess_mine", label: t("set.guess_mine"), desc: t("set.guess_mine_d"), html: () => togRow("guessMine", t("set.guess_mine"), t("set.guess_mine_d")) },
    { cat: "analysis", id: "move_times", label: t("set.move_times"), desc: t("set.move_times_d"), html: () => togRow("moveTimes", t("set.move_times"), t("set.move_times_d")) },
    { cat: "analysis", id: "depth", label: t("set.depth"), desc: t("set.depth_d"), html: () => ctlRow(t("set.depth"), t("set.depth_d"), `<div class="seg">${[[14, "fast"], [16, "std"], [18, "deep"]].map(([d, k]) => `<button class="btn sm${((LIB.config && LIB.config.depth) || 16) === d ? " on" : ""}" data-depth="${d}">${t("set.depth_" + k)}</button>`).join("")}</div>`) },
    { cat: "analysis", id: "explorer", label: t("set.explorer"), desc: t("set.explorer_d"), html: () => `<label class="set-row set-row-toggle"><div class="sw2"><input type="checkbox" id="explorerOn"${LIB.config && LIB.config.explorer === false ? "" : " checked"}><span></span></div><div class="set-row-text"><div class="set-row-k">${t("set.explorer")}</div><div class="set-row-d">${t("set.explorer_d")}</div></div></label>` },
    { cat: "analysis", id: "rebook", label: t("set.rebook"), desc: t("set.rebook_d"), html: () => ctlRow(t("set.rebook"), t("set.rebook_d"), `<span class="small muted" id="rebookSt"></span><button class="btn" data-act="rebook" id="rebookBtn">${t("set.rebook_btn")}</button>`) },
    { cat: "analysis", id: "token", label: t("set.token"), desc: t("set.token_d"), html: () => ctlRow(t("set.token"), t("set.token_d") + (LIB.config && LIB.config.hasLichessToken ? " " + t("set.token_saved") : ""), `<input id="lichessTok" type="password" autocomplete="off" spellcheck="false" placeholder="lip_…" style="max-width:220px"><button class="btn" data-act="save-token">${t("set.token_save")}</button>`) },

    { cat: "puzzles", id: "puzzles_placeholder", label: t("set.cat_puzzles"), desc: t("set.puzzles_placeholder"), html: () => `<p class="muted set-puzzles-placeholder">${t("set.puzzles_placeholder")}</p>` },

    { cat: "sound", id: "sound_master", label: t("set.sound_master"), desc: t("set.sound_master_d"), html: () => `<label class="set-row set-row-toggle"><div class="sw2"><input type="checkbox" id="sndOn"${Sound.on ? " checked" : ""}><span></span></div><div class="set-row-text"><div class="set-row-k">${t("set.sound_master")}</div><div class="set-row-d">${t("set.sound_master_d")}</div></div></label>` },
    { cat: "sound", id: "sound_volume", label: t("set.sound_volume"), desc: "", html: () => ctlRow(t("set.sound_volume"), "", `<input class="range" type="range" min="0" max="1" step="0.05" value="${Sound.volume}" id="sndVol">`) },

    { cat: "interface", id: "language", label: t("set.language"), desc: t("set.language_d"), html: () => ctlRow(t("set.language"), t("set.language_d"), langPick()) },
    { cat: "board", id: "background", label: t("set.background"), desc: t("set.background_d") + " " + t("set.scenes"), html: () => `<div class="set-group"><div class="set-subheading">${t("set.background")}</div>${apBackgroundHTML()}</div>` },
    { cat: "interface", id: "dark_mode", label: t("if.theme"), desc: t("if.theme.dark") + " " + t("if.theme.light"), html: () => themeRow() },
    { cat: "interface", id: "ratings", label: t("if.ratings"), desc: t("if.ratings_d"), html: () => togRow("showRatings", t("if.ratings"), t("if.ratings_d")) },
    { cat: "interface", id: "features", label: t("if.features"), desc: t("if.streaks") + " " + t("if.postgame") + " " + t("if.icons"), html: () => featuresHTML() },
    { cat: "interface", id: "sidebar", label: t("sb.title"), desc: t("sb.desc"), html: () => sidebarSectionHTML() },
    { cat: "interface", id: "ui_blur", label: t("set.ui_blur"), desc: t("set.ui_blur_d"), html: () => ctlRow(t("set.ui_blur"), t("set.ui_blur_d"), `<input class="range" type="range" min="0" max="24" step="1" value="${Settings.uiBlur ?? 6}" data-range="uiBlur">`) },
    { cat: "board", id: "bg_dim", label: t("set.bg_dim"), desc: t("set.bg_dim_d"), html: () => ctlRow(t("set.bg_dim"), t("set.bg_dim_d"), `<input class="range" type="range" min="0" max="0.8" step="0.05" value="${Settings.bgDim ?? 0.35}" data-range="bgDim">`) },
    { cat: "interface", id: "ui_opacity", label: t("set.ui_opacity"), desc: t("set.ui_opacity_d"), html: () => ctlRow(t("set.ui_opacity"), t("set.ui_opacity_d"), `<input class="range" type="range" min="0.25" max="1" step="0.05" value="${Settings.uiOpacity ?? 1}" data-range="uiOpacity">`) },
    ...((Settings.bg || "").startsWith("custom:") ? [{ cat: "board", id: "bg_blur", label: t("set.bg_blur"), desc: t("set.bg_blur_d"), html: () => ctlRow(t("set.bg_blur"), t("set.bg_blur_d"), `<input class="range" type="range" min="0" max="16" step="1" value="${Settings.bgBlur ?? 0}" data-range="bgBlur">`) }] : []),

    { cat: "account", id: "account", label: t("set.accounts"), desc: "chess.com/" + ((LIB.config && LIB.config.username) || ""), html: () => settingsAccountsHTML() },

    { cat: "data", id: "reset_settings", label: t("set.data_reset_settings"), desc: t("set.data_reset_settings_d"), html: () => dataRowHTML("settings", t("set.data_reset_settings"), t("set.data_reset_settings_d")) },
    { cat: "data", id: "clear_fav", label: t("set.data_clear_fav"), desc: t("set.data_clear_fav_d"), html: () => dataRowHTML("fav", t("set.data_clear_fav"), t("set.data_clear_fav_d")) },
    { cat: "data", id: "reset_puzzles", label: t("set.data_reset_puzzles"), desc: t("set.data_reset_puzzles_d"), html: () => dataRowHTML("puzzles", t("set.data_reset_puzzles"), t("set.data_reset_puzzles_d")) },
  ];
}

function renderSettingsRight(resetScroll = false) {
  const el = $("setContent");
  if (!el) return;
  const keepScroll = resetScroll ? 0 : el.scrollTop;
  if (setQ) {
    const q = setQ.toLowerCase();
    const items = getSearchableItems().filter((item) => (item.label + " " + item.desc).toLowerCase().includes(q));
    if (!items.length) {
      el.innerHTML = `<div class="empty">${li("search")}${t("set.no_results")}</div>`;
      el.scrollTop = keepScroll;
      return;
    }
    const grouped = {};
    items.forEach((item) => {
      (grouped[item.cat] || (grouped[item.cat] = [])).push(item);
    });
    let h = `<h2 class="set-sec-title">${t("nav.settings")}</h2><div class="set-sec-desc">${t("set.search_ph")}</div>`;
    for (const [cat, catItems] of Object.entries(grouped)) {
      h += `<div class="set-search-group"><h3 class="set-search-heading">${t("set.cat_" + cat)}</h3><div class="set-group">${catItems.map((it) => it.html()).join("")}</div></div>`;
    }
    el.innerHTML = h;
    el.scrollTop = keepScroll;
    return;
  }

  let body = "";
  if (setTab === "board") {
    body = appearanceHTML();
  } else if (setTab === "gameplay") {
    body = `<div class="set-group">
      ${togRow("premoves", t("set.premoves"), t("set.premoves_d"))}
      ${togRow("autoQueen", t("set.auto_queen"), t("set.auto_queen_d"))}
      ${togRow("confirmResign", t("set.confirm_resign"), t("set.confirm_resign_d"))}
    </div>`;
  } else if (setTab === "analysis") {
    body = `<div class="set-group">
      ${togRow("liveFeedback", t("set.live_feedback"), t("set.live_feedback_d"))}
      ${togRow("playEval", t("set.play_eval"), t("set.play_eval_d"))}
      ${togRow("arrows", t("set.arrows"), t("set.arrows_d"))}
      ${togRow("engine", t("set.engine"), t("set.engine_d"))}
      ${togRow("guessMine", t("set.guess_mine"), t("set.guess_mine_d"))}
      ${togRow("moveTimes", t("set.move_times"), t("set.move_times_d"))}
    </div>
    <div class="set-group">${getSearchableItems().filter((i) => ["depth", "explorer", "rebook", "token"].includes(i.id)).map((i) => i.html()).join("")}</div>`;
  } else if (setTab === "puzzles") {
    body = `<p class="muted set-puzzles-placeholder">${t("set.puzzles_placeholder")}</p>`;
  } else if (setTab === "sound") {
    body = `<div class="set-group">
      <label class="set-row set-row-toggle"><div class="sw2"><input type="checkbox" id="sndOn"${Sound.on ? " checked" : ""}><span></span></div><div class="set-row-text"><div class="set-row-k">${t("set.sound_master")}</div><div class="set-row-d">${t("set.sound_master_d")}</div></div></label>
      ${ctlRow(t("set.sound_volume"), "", `<input class="range" type="range" min="0" max="1" step="0.05" value="${Sound.volume}" id="sndVol">`)}
    </div>`;
  } else if (setTab === "interface") {
    body = `<div class="set-group">
      ${ctlRow(t("set.language"), t("set.language_d"), langPick())}
      ${themeRow()}
      ${togRow("showRatings", t("if.ratings"), t("if.ratings_d"))}
      ${ctlRow(t("set.ui_blur"), t("set.ui_blur_d"), `<input class="range" type="range" min="0" max="24" step="1" value="${Settings.uiBlur ?? 6}" data-range="uiBlur">`)}
      ${ctlRow(t("set.ui_opacity"), t("set.ui_opacity_d"), `<input class="range" type="range" min="0.25" max="1" step="0.05" value="${Settings.uiOpacity ?? 1}" data-range="uiOpacity">`)}
    </div>
    ${featuresHTML()}
    ${sidebarSectionHTML()}`;
  } else if (setTab === "account") {
    body = settingsAccountsHTML();
  } else if (setTab === "data") {
    body = `<div class="set-group">
      ${dataRowHTML("settings", t("set.data_reset_settings"), t("set.data_reset_settings_d"))}
      ${dataRowHTML("fav", t("set.data_clear_fav"), t("set.data_clear_fav_d"))}
      ${dataRowHTML("puzzles", t("set.data_reset_puzzles"), t("set.data_reset_puzzles_d"))}
    </div>
    <div class="set-group">
      <div class="set-row set-row-2col">
        <div class="set-row-text"><div class="set-row-k">${t("upd.title")}</div><div class="set-row-d" id="updInfo">${t("upd.version", { v: (API.version || "") })}</div></div>
        <div class="set-row-ctl"><button class="btn" data-act="check-update" id="updBtn">${t("upd.check")}</button></div>
      </div>
      <label class="set-row set-row-toggle"><div class="sw2"><input type="checkbox" data-set="autoUpdate"${Settings.autoUpdate !== false ? " checked" : ""}><span></span></div><div class="set-row-text"><div class="set-row-k">${t("upd.auto")}</div><div class="set-row-d">${t("upd.auto_d")}</div></div></label>
    </div>
    <div class="set-group">
      <div class="set-row set-row-2col">
        <div class="set-row-text"><div class="set-row-k">${t("set.storage")}</div><div class="set-row-d" id="storageInfo">${t("set.storage_loading")}</div></div>
        <div class="set-row-ctl"><button class="btn" data-act="clean-cache" id="cleanCacheBtn">${t("set.storage_clean")}</button></div>
      </div>
    </div>`;
  }

  const apState = apBeforeRender(el);
  el.innerHTML = `<h2 class="set-sec-title">${t("set.cat_" + setTab)}</h2><div class="set-sec-desc">${t("set.cat_" + setTab + "_d")}</div>${body}`;
  el.scrollTop = keepScroll;
  if (setTab === "board") apAfterRender(el, apState);
  if (setTab === "data") loadStorage();
}

function handleResetClick(btn) {
  const kind = btn.dataset.setReset;
  if (!btn.classList.contains("confirming")) {
    btn.classList.add("confirming");
    btn.textContent = t("set.confirm");
    setTimeout(() => {
      if (btn && btn.classList.contains("confirming")) {
        btn.classList.remove("confirming");
        btn.textContent = t("set.reset");
      }
    }, 3000);
    return;
  }
  btn.classList.remove("confirming");
  btn.textContent = t("set.reset");
  if (kind === "settings") {
    try { localStorage.removeItem("cgt.settings"); } catch (e) {}
    Object.assign(Settings, {
      lang: I18N[(navigator.language || "en").slice(0, 2)] ? (navigator.language || "en").slice(0, 2) : "en",
      theme: "green", pieces: "classic", coords: true, anim: "normal", engine: true, arrows: true, guessMine: true,
      liveFeedback: true, playEval: true, legalMoves: true, premoves: true, autoQueen: false, confirmResign: true,
      bg: "none", bgDim: 0.35, bgBlur: 0, uiOpacity: 1, uiBlur: 6
    });
    store.set("settings", Settings);
    applySettings(); applyI18n(); renderSettings(); toast(t("set.reset_settings_done"));
  } else if (kind === "fav") {
    store.set("fav", []);
    try { localStorage.removeItem("cgt.fav"); } catch (e) {}
    toast(t("set.clear_fav_done"));
  } else if (kind === "puzzles") {
    solved = {};
    store.set("solved", solved);
    try { localStorage.removeItem("cgt.solved"); } catch (e) {}
    rebuildPuzzles();
    toast(t("set.reset_puzzles_done"));
  }
}

// ================================================================== multiple accounts
function settingsAccountsHTML() {
  const cfg = LIB.config || {};
  let accounts = cfg.accounts;
  if (!accounts || !accounts.length) {
    if (cfg.username) {
      accounts = [{ username: cfg.username, avatar: (cfg.profile && cfg.profile.avatar) || null }];
    } else {
      accounts = [];
    }
  }
  const curUser = (cfg.username || "").toLowerCase();
  let listHtml = "";
  if (!accounts.length) {
    listHtml = `<div class="empty muted" style="padding:16px 0">${t("set.account_none")}</div>`;
  } else {
    listHtml = `<div class="set-acc-list">` + accounts.map((acc) => {
      const u = acc.username || "";
      const isActive = u.toLowerCase() === curUser;
      const av = acc.avatar ? `<span class="avatar" style="background-image:url(${esc(acc.avatar)})"></span>` : `<span class="avatar">${esc((u || "?")[0].toUpperCase())}</span>`;
      return `<div class="set-acc-card" data-acc="${esc(u)}">
        <div class="set-user-info">
          ${av}
          <div class="set-user-meta">
            <div class="set-user-name">${esc(u || "–")}</div>
            <div class="set-user-link muted">chess.com/${esc(u || "")}</div>
          </div>
        </div>
        <div class="set-acc-actions">
          ${isActive ? `<span class="set-acc-pill">${t("set.account_active")}</span>` : `<button class="btn sm" data-act="switch-acc" data-user="${esc(u)}">${t("set.account_switch")}</button>`}
          <div class="set-acc-del-wrap" data-del-wrap="${esc(u)}">
            <button class="set-acc-del-btn" data-act="remove-acc" data-user="${esc(u)}" title="${t("set.account_remove")}" aria-label="${t("set.account_remove")}">${li("trash")}</button>
          </div>
        </div>
      </div>`;
    }).join("") + `</div>`;
  }

  let addHtml = "";
  if (setAddAccOpen) {
    addHtml = `<div class="set-acc-form">
      <div class="set-acc-form-row">
        <span class="set-acc-pre">chess.com/</span>
        <input type="text" id="addAccUser" placeholder="${t("set.account_add_ph")}" autocomplete="off" spellcheck="false" class="set-acc-input">
        <button class="btn green" id="addAccSubmit" data-act="submit-add-acc">${t("set.account_add")}</button>
        <button class="btn" data-act="cancel-add-acc">${t("set.account_cancel")}</button>
      </div>
      <div class="set-acc-err" id="addAccErr"></div>
    </div>`;
  } else {
    addHtml = `<div class="set-acc-add-wrap">
      <button class="btn" data-act="show-add-acc">${li("plus")}${t("set.account_add")}</button>
    </div>`;
  }

  return `<div class="set-group">${listHtml}${addHtml}</div>`;
}

async function switchAccount(username) {
  try {
    const cfg = await api("/api/config", { username: username.trim() });
    LIB.config = cfg;
    store.set("username", cfg.username);
    LIB.history = null;
    LIB.reviews = {};
    LIB.allLoaded = false;
    HV.exhausted = false;
    HV.shown = PAGE; HV.page = 1;
    if (typeof rebuildPuzzles === "function") rebuildPuzzles();
    updateUserChip();
    go("history");
    route();
  } catch (err) {
    toast(esc(err.message));
    throw err;
  }
}

async function removeAccount(username) {
  try {
    const wasActive = ((LIB.config && LIB.config.username) || "").toLowerCase() === username.toLowerCase();
    const cfg = await api("/api/config", { removeAccount: username });
    LIB.config = cfg;
    if (cfg.username) {
      store.set("username", cfg.username);
    } else {
      try { localStorage.removeItem("cgt.username"); } catch (e) {}
    }
    if (wasActive) {
      LIB.history = null;
      LIB.reviews = {};
      LIB.allLoaded = false;
      HV.exhausted = false;
      HV.shown = PAGE; HV.page = 1;
      if (typeof rebuildPuzzles === "function") rebuildPuzzles();
    }
    updateUserChip();
    if (!cfg.username) {
      renderWelcome();
      return;
    }
    if (App.route === "settings") {
      renderSettingsRight();
    } else {
      go("history");
      route();
    }
  } catch (err) {
    toast(esc(err.message));
  }
}

async function submitAddAccount() {
  const inp = $("addAccUser");
  const btn = $("addAccSubmit");
  const errEl = $("addAccErr");
  if (!inp || !btn) return;
  const u = inp.value.trim();
  if (!u) {
    if (errEl) errEl.textContent = t("set.account_add_ph") || "username";
    return;
  }
  btn.disabled = true;
  btn.innerHTML = `<span class="spinner"></span> ${t("set.account_adding")}`;
  if (errEl) errEl.textContent = "";
  try {
    await switchAccount(u);
    setAddAccOpen = false;
  } catch (err) {
    btn.disabled = false;
    btn.textContent = t("set.account_add");
    if (errEl) errEl.textContent = err.message;
    setAddAccOpen = true;
  }
}

function openAddAccountInSettings() {
  closeAccountPopup();
  setTab = "account";
  store.set("setTab", setTab);
  setQ = "";
  setAddAccOpen = true;
  go("settings");
  route();
  setTimeout(() => {
    const inp = $("addAccUser");
    if (inp) inp.focus();
  }, 60);
}

function updateUserChip() {
  const chip = $("meChip");
  if (!chip) return;
  const u = (LIB.config && LIB.config.username) || "", prof = (LIB.config && LIB.config.profile) || {};
  chip.innerHTML = u ? `${prof.avatar ? `<span class="avatar" style="background-image:url(${esc(prof.avatar)})"></span>` : `<span class="avatar">${esc(u[0].toUpperCase())}</span>`}<span class="nm">${esc(u)}</span>` : "";
  chip.setAttribute("role", "button");
  chip.setAttribute("tabindex", "0");
  chip.setAttribute("aria-haspopup", "menu");
  chip.setAttribute("aria-label", u || "Account");
  const pop = $("accountPopup");
  chip.setAttribute("aria-expanded", pop && !pop.hidden ? "true" : "false");
  initMeChip();
}

function getAccountPopupEl() {
  let el = $("accountPopup");
  if (!el) {
    el = document.createElement("div");
    el.id = "accountPopup";
    el.className = "acc-popup";
    el.setAttribute("role", "menu");
    el.setAttribute("aria-label", "Accounts");
    el.hidden = true;
    const side = $("side");
    const chip = $("meChip");
    if (side && chip) side.insertBefore(el, chip);
    else document.body.appendChild(el);
  }
  if (!el._hasEvents) {
    el._hasEvents = true;
    el.addEventListener("click", (e) => {
      const b = e.target.closest(".acc-pop-item");
      if (!b) return;
      if (b.dataset.act === "pop-switch-acc") {
        const u = b.dataset.user;
        closeAccountPopup();
        if (u && u.toLowerCase() !== ((LIB.config && LIB.config.username) || "").toLowerCase()) {
          switchAccount(u);
        }
      } else if (b.dataset.act === "pop-add-acc") {
        openAddAccountInSettings();
      }
    });
    el.addEventListener("keydown", (e) => {
      const items = Array.from(el.querySelectorAll(".acc-pop-item"));
      const idx = items.indexOf(document.activeElement);
      if (e.key === "ArrowDown") {
        e.preventDefault();
        const next = items[(idx + 1) % items.length];
        if (next) next.focus();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        const prev = items[(idx - 1 + items.length) % items.length];
        if (prev) prev.focus();
      } else if (e.key === "Home") {
        e.preventDefault();
        if (items[0]) items[0].focus();
      } else if (e.key === "End") {
        e.preventDefault();
        if (items[items.length - 1]) items[items.length - 1].focus();
      } else if (e.key === "Escape" || e.key === "Esc") {
        e.preventDefault();
        closeAccountPopup(true);
      }
    });
  }
  return el;
}

function positionAccountPopup() {
  const chip = $("meChip");
  const pop = $("accountPopup");
  if (!chip || !pop) return;
  const r = chip.getBoundingClientRect();
  pop.style.left = onRight(r) ? "auto" : r.right + 8 + "px"; pop.style.right = onRight(r) ? innerWidth - r.left + 8 + "px" : "auto"; pop.style.top = "auto"; pop.style.bottom = Math.max(10, innerHeight - r.bottom) + "px"; pop.style.transformOrigin = onRight(r) ? "right bottom" : "left bottom";
}

function renderAccountPopup() {
  const el = getAccountPopupEl();
  if (!el) return;
  const cfg = LIB.config || {};
  let accounts = cfg.accounts;
  if (!accounts || !accounts.length) {
    if (cfg.username) {
      accounts = [{ username: cfg.username, avatar: (cfg.profile && cfg.profile.avatar) || null }];
    } else {
      accounts = [];
    }
  }
  const curUser = (cfg.username || "").toLowerCase();
  let itemsHtml = "";
  accounts.forEach((acc) => {
    const u = acc.username || "";
    const isActive = u.toLowerCase() === curUser;
    const av = acc.avatar
      ? `<span class="avatar sm" style="background-image:url(${esc(acc.avatar)})"></span>`
      : `<span class="avatar sm">${esc((u || "?")[0].toUpperCase())}</span>`;
    const check = isActive
      ? `<span class="acc-pop-check" aria-hidden="true">${li("check")}</span>`
      : `<span class="acc-pop-check blank" aria-hidden="true"></span>`;
    itemsHtml += `<button class="acc-pop-item${isActive ? " active" : ""}" data-act="pop-switch-acc" data-user="${esc(u)}" role="menuitem" tabindex="-1">
      ${av}
      <span class="acc-pop-name">${esc(u)}</span>
      ${check}
    </button>`;
  });
  const addIcon = li("plus");
  const addHtml = `<button class="acc-pop-item acc-pop-add" data-act="pop-add-acc" role="menuitem" tabindex="-1">
    <span class="avatar sm acc-pop-add-icon">${addIcon}</span>
    <span class="acc-pop-name">${t("set.account_add")}…</span>
  </button>`;
  el.innerHTML = `<div class="acc-pop-list">${itemsHtml}</div><div class="acc-pop-sep"></div>${addHtml}`;
}

function openAccountPopup() {
  const el = getAccountPopupEl();
  if (!el) return;
  renderAccountPopup();
  el.hidden = false;
  positionAccountPopup();
  requestAnimationFrame(() => {
    el.classList.add("open");
    const chip = $("meChip");
    if (chip) chip.setAttribute("aria-expanded", "true");
    const active = el.querySelector(".acc-pop-item.active") || el.querySelector(".acc-pop-item");
    if (active) active.focus();
  });
}

function closeAccountPopup(returnFocus = false) {
  const el = $("accountPopup");
  if (!el || el.hidden) return;
  el.classList.remove("open");
  el.hidden = true; setTimeout(() => { if (!el.classList.contains("open")) el.hidden = true; }, 200);
  const chip = $("meChip");
  if (chip) {
    chip.setAttribute("aria-expanded", "false");
    if (returnFocus) chip.focus();
  }
}

function toggleAccountPopup() {
  const el = $("accountPopup");
  if (el && !el.hidden && el.classList.contains("open")) {
    closeAccountPopup();
  } else {
    openAccountPopup();
  }
}

function initMeChip() {
  const chip = $("meChip");
  if (!chip || chip._accInit) return;
  chip._accInit = true;
  chip.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleAccountPopup();
  });
  chip.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      toggleAccountPopup();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      openAccountPopup();
    }
  });
}

// A saved piece set that is no longer on disk would show broken images: fall back to the built-in set.
async function validatePieceSet() {
  if (!API.on || !Settings.pieces || Settings.pieces === "classic") return;
  try {
    const r = await api("/api/pieces");
    notePieceSets(r); cachedCustom = (r && r.custom) || [];
    if (!((r && r.sets) || []).includes(Settings.pieces)) { Settings.pieces = "classic"; applySettings(); Board.refresh(); }
    else if (PIECE_VER[Settings.pieces]) { preloadPieceSet(Settings.pieces); Board.refresh(); }     // switch to the cacheable addresses now
  } catch (e) {}
}

// A saved scene or photo that is no longer on disk would show a broken background: fall back to none.
async function validateScene() {
  if (!API.on || !Settings.bg || !(Settings.bg.startsWith("scene:") || Settings.bg.startsWith("custom:"))) return;
  try {
    const r = await api("/api/backgrounds");
    const scenes = (r && r.scenes) || [];
    cachedScenes = scenes; cachedCustomBgs = (r && r.customs) || (r && r.custom ? ["0"] : []);
    const ok = Settings.bg.startsWith("scene:") ? scenes.includes(Settings.bg.slice(6)) : cachedCustomBgs.includes(Settings.bg.slice(7));
    if (!ok) { Settings.bg = "none"; applySettings(); }
  } catch (e) {}
}

// ---- custom piece sets: pick twelve images (wK wQ wR wB wN wP bK bQ bR bB bN bP, .svg or .png), name the set, done
function addCustomPieces() {
  const inp = document.createElement("input");
  inp.type = "file"; inp.multiple = true; inp.accept = ".svg,.png,image/svg+xml,image/png";
  inp.onchange = async () => {
    const files = {}, bad = [];
    for (const f of inp.files) {
      const m = f.name.toLowerCase().match(/^([wb])([kqrbnp])\.(svg|png)$/);
      if (!m) { bad.push(f.name); continue; }
      files[m[1] + m[2].toUpperCase() + "." + m[3]] = await new Promise((res, rej) => { const rd = new FileReader(); rd.onload = () => res(rd.result); rd.onerror = rej; rd.readAsDataURL(f); });
    }
    const names = ["wK", "wQ", "wR", "wB", "wN", "wP", "bK", "bQ", "bR", "bB", "bN", "bP"];
    const ext = Object.keys(files).length ? Object.keys(files)[0].split(".")[1] : "svg";
    const missing = names.filter((n) => !files[n + "." + ext]);
    if (bad.length || missing.length) { toast(t("pc.bad", { list: esc((missing.length ? missing.map((n) => n + "." + ext) : bad).join(", ")) })); return; }
    const first = inp.files[0] && inp.files[0].webkitRelativePath ? inp.files[0].webkitRelativePath.split("/")[0] : "";
    const r = await askModal({ title: t("pc.name_title"), text: t("pc.name_text"), input: first || t("pc.name_ph"), buttons: [{ label: t("cancel"), value: "no" }, { label: t("pc.save"), value: "ok", green: true }] });
    if (!r || r.value !== "ok") return;
    try {
      const res = await api("/api/pieces-upload", { name: r.text || first || "my-set", files });
      cachedPieceSets = res.sets; cachedCustom = res.custom; notePieceSets(res);
      Settings.pieces = res.saved; preloadPieceSet(res.saved); applySettings(); Board.refresh(); renderSettingsRight();
      toast(t("pc.saved", { n: esc(res.saved) }));
    } catch (er) { toast(esc(er.message)); }
  };
  inp.click();
}
async function deleteCustomBackground(id) {
  const v = await askModal({ title: t("bg.delete_q"), text: "", buttons: [{ label: t("cancel"), value: "no", green: true }, { label: t("bg.delete"), value: "yes" }] });
  if (v !== "yes") return;
  try {
    const res = await api("/api/background-delete", { id });
    cachedCustomBgs = (res && res.customs) || (cachedCustomBgs || []).filter((x) => x !== id);
    const k = "custom:" + id;
    if (Settings.bg === k) Settings.bg = "none";
    (Settings.presets || []).forEach((p) => { if (p.bg === k) p.bg = "none"; });
    applySettings(); renderSettingsRight(); toast(t("bg.deleted"));
  } catch (er) { toast(esc(er.message)); }
}
async function deleteCustomPieces(name) {
  const v = await askModal({ title: t("pc.delete_q", { n: name }), text: "", buttons: [{ label: t("cancel"), value: "no", green: true }, { label: t("pc.delete"), value: "yes" }] });
  if (v !== "yes") return;
  try {
    const res = await api("/api/pieces-delete", { name });
    cachedPieceSets = res.sets; cachedCustom = res.custom;
    if (Settings.pieces === name) { Settings.pieces = "classic"; applySettings(); Board.refresh(); }
    renderSettingsRight();
  } catch (er) { toast(esc(er.message)); }
}

function renderSettings() {
  if (cachedPieceSets === null) {
    cachedPieceSets = [];
    if (API.on) {
      api("/api/pieces").then((res) => {
        cachedPieceSets = (res && res.sets) || [];
        notePieceSets(res); cachedCustom = (res && res.custom) || [];
        if (App.route === "settings") renderSettingsRight();
      }).catch(() => {});
    }
  }
  if (cachedScenes === null) {
    cachedScenes = [];
    if (API.on) {
      api("/api/backgrounds").then((res) => {
        cachedScenes = (res && res.scenes) || [];
        if (App.route === "settings") renderSettingsRight();
      }).catch(() => {});
    }
  }

  const host = isPhone() ? $("page") : $("setBox");
  const tabsHtml = SET_CATS.map((c) =>
    `<button class="set-cat-btn${setTab === c && !setQ ? " active" : ""}" data-set-tab="${c}"><span class="set-cat-ic">${catIcon(c)}</span><span class="set-cat-name">${t("set.cat_" + c)}</span></button>`
  ).join("");

  host.innerHTML = `
    <div class="setHead"><h2>${t("nav.settings")}</h2>${findBox('id="setSearch"', t("set.search_ph"), setQ)}<button class="iconbtn" data-act="close-settings" title="${esc(t("close"))}">${li("x")}</button></div>
    <div class="set-card"><div class="set-tabs" data-gl="settabs">${tabsHtml}</div><div class="set-content" id="setContent"></div></div>`;
  renderSettingsRight();
}

async function uploadBackground(file) {
  const img = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = URL.createObjectURL(file); });
  const scale = Math.min(1, 2560 / Math.max(img.width, img.height)), c = document.createElement("canvas");
  c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  const res = await api("/api/background", { data: c.toDataURL("image/jpeg", 0.86) });
  cachedCustomBgs = (res && res.customs) || (cachedCustomBgs || []).concat(res.id);
  Settings.bg = "custom:" + res.id; applySettings(); renderSettingsRight(); toast(t("bg.saved"));
}

// ================================================================== board-view panel
function showCurMove() {               // the move on the board stays in sight in the list
  const mw = $("mwrap"), cur = mw && mw.querySelector(".mv.cur"); if (!cur) return;
  const top = cur.getBoundingClientRect().top - mw.getBoundingClientRect().top + mw.scrollTop;
  if (top < mw.scrollTop + 4 || top > mw.scrollTop + mw.clientHeight - 36) mw.scrollTop = Math.max(0, top - mw.clientHeight / 2);
}
let lastCardHTML = null;
function renderPanel(full = true) {
  let head = "", h, split = false;
  if (App.route === "play") { head = headerHTML(t("nav.play")); h = playPanel(); }
  else if (App.route === "practice" || App.route === "puzzles") { head = headerHTML(t("nav.puzzles")); h = solvePanel(); }
  else if (App.route === "daily") { head = headerHTML(t("daily.title"), "puzzles"); h = solvePanel(); }
  else if (App.route === "rush") { head = headerHTML(t("rush.title"), "puzzles"); h = typeof rushPanel === "function" ? rushPanel() : ""; }
  else if (App.route === "battle") { head = headerHTML(t("battle.title"), "puzzles"); h = typeof battlePanel === "function" ? battlePanel() : ""; }
  else if (App.mode === "solve") { head = headerHTML(t("review.title"), "game-back"); h = solvePanel(); }
  else if (App.mode === "explore") { head = headerHTML(t("explore.title"), "game-back"); h = explorePanel(); }
  else if (App.mode === "guess") { head = headerHTML(t("guess.btn"), "game-back"); h = guessPanel(); }
  else if (R.g) { head = headerHTML(R.g.unreviewed ? t("game.title") : t("review.title")); h = reviewPanel(); split = !R.g.unreviewed ? R.k > 0 : true; }
  morph($("phead"), head);
  const body = $("pbody"), prevMw = $("mwrap"), keepMw = prevMw ? prevMw.scrollTop : 0, keepBody = body.scrollTop;
  const prevBubble = lastCardHTML;
  body.classList.toggle("split", split); morph(body, h);
  if (!split) body.scrollTop = keepBody;
  const mw = $("mwrap"), cur = mw && mw.querySelector(".mv.cur");
  if (mw) { mw.scrollTop = keepMw; if (cur) showCurMove(); else if (App.route === "play") mw.scrollTop = mw.scrollHeight; }
  // the coach card types itself in and pops only when its text really changed; a tick with the same text leaves it alone
  const cb = body.querySelector(".cbody"), cardEl = body.querySelector(".rcard") || body.querySelector(".bubble");
  lastCardHTML = cardEl ? cardEl.innerHTML : null;
  if (cardEl && lastCardHTML !== prevBubble) {
    cardEl.style.animation = "none"; void cardEl.offsetWidth; cardEl.style.animation = "";
    if (full && cb) typeIn(cb);
  }
  if (App.mode === "review" && R.g && !R.g.unreviewed && R.k === 0) countUp();
  // pinned main action, like the big green button on review pages
  let cta = "";
  if (App.route === "game" && App.mode === "review" && R.g) {
    if (!R.g.plies.length) cta = `<div class="muted" style="font-size:13px;text-align:center;padding:6px 4px">${t("review.no_moves")}</div>`;
    else if (R.g.unreviewed) cta = R.job ? "" : `<button class="btn green wide" data-act="do-review">${t("hist.review")}</button>`;
    else if (R.k === 0) cta = `<button class="btn green wide" data-act="start">${t("review.start")}</button>`;
  } else if (App.mode === "explore") cta = `<button class="btn green wide" data-act="explore-exit">${t("explore.back")}</button>`;
  else if (App.mode === "guess") cta = G.phase === "graded" && !G.busy ? `<button class="btn green wide" data-act="guess-continue">${t("review.next")}${li("right")}</button>` : G.phase === "end" ? `<button class="btn green wide" data-act="guess-stop">${t("guess.back")}</button>` : "";
  else if (App.mode === "solve" && P.done && !P.view) cta = P.source === "retry" ? `<button class="btn green wide" data-act="back">${t("prac.continue")}</button>` : P.source === "daily" ? `<button class="btn green wide" data-act="back-to" data-to="puzzles">${t("back")}</button>` : `<button class="btn green wide" data-act="next-puzzle">${t("review.next")} <span class="kbd">N</span></button>`;
  else if (App.route === "play" && API.on) {
    if (PL.state === "setup") cta = `<button class="btn green wide" data-act="play">${t("play.play")}</button>`;
    else if (PL.state === "over") cta = PL.reviewGameId ? `<button class="btn green wide" data-act="open-played">${t("play.open_review")}</button>` : `<button class="btn green wide" data-act="review-played" ${PL.submitted ? "disabled" : ""}>${PL.submitted ? t("job.title") + "…" : t("review.title")}</button>`;
  }
  morph($("pcta"), cta);
  let nav = { prev: false, next: false, play: false };
  if (App.mode === "review" && R.g) nav = { prev: R.k > 0, next: R.k < R.g.plies.length, play: true };
  else if (App.mode === "explore") nav = { prev: true, next: X.i < X.line.length };
  else if (App.mode === "solve" && P.view) nav = { prev: P.view.k > 0, next: P.view.k < P.view.frames.length - 1 };
  // the five step/play buttons belong to the move-by-move review: hidden on the summary until "Start Review" is pressed
  const summaryOnly = App.route === "game" && App.mode === "review" && R.g && !R.g.unreviewed && R.k === 0 && !R.g._started;
  document.querySelector(".pfoot .nav").hidden = !!summaryOnly || ["play", "rush", "battle"].includes(App.route);
  $("nFirst").disabled = $("nPrev").disabled = !nav.prev; $("nNext").disabled = $("nLast").disabled = !nav.next; $("nPlay").disabled = !nav.play;
}
function rerender() {
  if (App.route === "play") return showPlay(null);
  if (App.route === "rush" && typeof rerenderRush === "function") return rerenderRush();
  if (App.route === "battle" && typeof rerenderBattle === "function") return rerenderBattle();
  if (App.mode === "review") return showReview(null); if (App.mode === "explore") return showExplore(null); if (App.mode === "guess") return showGuess(null);
  if (App.mode === "solve") return showSolve(null);
}

// ================================================================== events
const onNav = (e) => {
  const b = e.target.closest("[data-route]"); if (!b) return;
  Sound.unlock();
  if (b.dataset.route === "settings" && setOpen) return closeSettings();
  go(b.dataset.route); route();
};
$("side").addEventListener("click", onNav); $("puzzlesFlyout").addEventListener("click", onNav);
window.addEventListener("popstate", route);
document.addEventListener("click", async (e) => {
  if (!e.target.closest("#accountPopup") && !e.target.closest("#meChip")) {
    closeAccountPopup();
  }
  if (!e.target.closest(".main, #setOverlay")) return;
  Sound.unlock();
  const rv = e.target.closest("[data-review]");
  if (rv) { e.stopPropagation(); await openGame(rv.dataset.review); startReview(); return; }
  const row = e.target.closest("[data-game]"); if (row) { openGame(row.dataset.game); return; }
  const hp = e.target.closest("[data-hpage]"); if (hp) { if (!hp.disabled) histGoPage(+hp.dataset.hpage); return; }
  const ht = e.target.closest("[data-htab]"); if (ht) { const order = ["all", "chesscom", "bot", "reviewed"]; histSlide(Math.sign(order.indexOf(ht.dataset.htab) - order.indexOf(HV.tab))); HV.tab = ht.dataset.htab; HV.shown = PAGE; HV.page = 1; renderHistory(); return; }
  const tb = e.target.closest("[data-set-tab]");
  if (tb) {
    setTab = tb.dataset.setTab;
    store.set("setTab", setTab);
    setQ = "";
    const si = $("setSearch");
    if (si) si.value = "";
    const tabs = [...document.querySelectorAll(".set-cat-btn")], was = tabs.findIndex((b) => b.classList.contains("active")), now = tabs.indexOf(tb);
    tabs.forEach((b) => b.classList.toggle("active", b === tb));
    const box = $("setContent"); if (box && !isPhone() && was !== now) swap(box, () => renderSettingsRight(true), 0, Math.sign(now - was)); else renderSettingsRight(true);
    return;
  }
  if (App.route === "settings" && (apClick(e) || sbClick(e))) return;
  const bgd = e.target.closest("[data-bg-del]"); if (bgd) { e.stopPropagation(); deleteCustomBackground(bgd.dataset.bgDel); return; }
  const pdel = e.target.closest("[data-pieces-del]");
  if (pdel) { e.stopPropagation(); deleteCustomPieces(pdel.dataset.piecesDel); return; }
  if (e.target.closest("[data-pieces-add]")) { addCustomPieces(); return; }
  if (e.target.closest("[data-pc-guide]")) { api("/api/piece-guide", { lang: Settings.lang }).then(() => toast(t("pc.guide_opened"))).catch((er) => toast(esc(er.message))); return; }
  const sp = e.target.closest("[data-set-pieces]");
  if (sp) {
    Settings.pieces = sp.dataset.setPieces;
    preloadPieceSet(Settings.pieces);
    applySettings();
    Board.refresh();
    renderSettingsRight();
    return;
  }
  const rst = e.target.closest("[data-set-reset]");
  if (rst) {
    handleResetClick(rst);
    return;
  }
  const lg = e.target.closest("#page [data-lang]"); if (lg) { setLang(lg.dataset.lang); return; }
  const st = e.target.closest("[data-set-theme]"); if (st) { Settings.theme = st.dataset.setTheme; applySettings(); Board.refresh(); renderSettingsRight(); return; }
  const dp = e.target.closest("[data-depth]");
  if (dp) { api("/api/config", { depth: +dp.dataset.depth }).then((c) => { LIB.config = c; renderSettingsRight(); toast(t("set.depth_saved", { d: c.depth })); }).catch((er) => toast(esc(er.message))); return; }
  const sa = e.target.closest("[data-set-anim]"); if (sa) { Settings.anim = sa.dataset.setAnim; applySettings(); renderSettingsRight(); return; }
  const sb = e.target.closest("[data-set-bg]"); if (sb) { Settings.bg = sb.dataset.setBg; applySettings(); renderSettingsRight(); return; }
  const sn = e.target.closest("[data-snd]"); if (sn) { Sound.play(sn.dataset.snd); return; }
  const mv = e.target.closest(".mv[data-k]"); if (mv) { jumpReview(+mv.dataset.k); return; }
  const ln = e.target.closest("[data-line]"); if (ln && P.view) { stepLine(+ln.dataset.line - P.view.k); return; }
  const xi = e.target.closest("[data-xi]"); if (xi) { X.i = +xi.dataset.xi; showExplore(null, "move"); return; }
  const el = e.target.closest("[data-play]"); if (el) { const pos = P0(currentFen()), m = pos.find(el.dataset.play); if (m) onExploreMove(el.dataset.play, m, false); return; }
  const gr = e.target.closest("[data-act=graph]"); if (gr && R.g) { const r = gr.getBoundingClientRect(); X.on = false; jumpReview(Math.round(((e.clientX - r.left) / r.width) * R.g.plies.length)); return; }
  const pc = e.target.closest("[data-pl-color]"); if (pc) { PL.color = pc.dataset.plColor; store.set("playColor", PL.color); renderPanel(); return; }
  const pt = e.target.closest("[data-pl-tc]"); if (pt) { PL.tc = pt.dataset.plTc; store.set("playTc", PL.tc); renderPanel(); return; }
  const b = e.target.closest("[data-act]"); if (!b) return;
  const a = b.dataset.act;
  if (a === "close-settings") closeSettings();
  else if (a === "back-to") { if (b.dataset.to === "game-back") { App.mode = "review"; showReview(null); } else { go(b.dataset.to); route(); } }
  else if (a === "srs-review-due") { if (typeof startDueSession === "function") startDueSession(); }
  else if (a === "settings") { go("settings"); route(); }
  else if (a === "do-review") startReview();
  else if (a === "start" || a === "next") { if (R.g) R.g._started = true; stepReview(1); }
  else if (a === "explain") {
    const p = R.g && R.k > 0 ? R.g.plies[R.k - 1] : null;
    const cur = R.explain !== null ? R.explain : (p ? BAD.has(p.cls) : false);
    R.explain = !cur;
    renderPanel(false);
  }
  else if (a === "best") {
    R.showBest = !R.showBest; Settings.showBest = R.showBest; store.set("settings", Settings);
    showReview(null);
  }
  else if (a === "fav") {
    if (R.g && R.g.id) {
      const favs = store.get("fav", {});
      if (favs[R.g.id]) delete favs[R.g.id];
      else favs[R.g.id] = true;
      store.set("fav", favs);
      $("phead").innerHTML = headerHTML(R.g.unreviewed ? t("game.title") : t("review.title"));
    }
  }
  else if (a === "retry") { await loadAllReviews().catch(() => {}); startPuzzle(puzzleById[pzId(R.g, R.k - 1)], "retry"); }
  else if (a === "back") { App.mode = "review"; showReview(null); }
  else if (a === "hint") { if (P.z && !P.done) { P.hint = true; showSolve(null); } }
  else if (a === "solution") solution();
  else if (a === "next-puzzle") nextPuzzle();
  else if (a === "line-best") startLine("best");
  else if (a === "line-ref") startLine("ref");
  else if (a === "line-close") { P.view = null; showSolve(null); }
  else if (a === "key-prev") keyMoment(-1);
  else if (a === "key-next") keyMoment(1);
  else if (a === "guess") startGuess();
  else if (a === "guess-continue") continueGuess();
  else if (a === "guess-skip") { G.phase = "auto"; continueGuess(); }
  else if (a === "guess-stop") { App.mode = "review"; showReview(null); }
  else if (a === "explore-exit") exitExplore();
  else if (a === "practice-game") { await loadAllReviews().catch(() => {}); P.filter = { theme: "all", phase: "all", game: R.g.id, unsolved: false }; P.source = "practice"; go("practice"); App.route = "practice"; markNav("practice"); buildQueue(); startPuzzle(P.queue[0] || null, "practice"); }
  else if (a === "theme" || a === "phase") { P.filter = { theme: a === "theme" ? b.dataset.theme : "all", phase: a === "phase" ? b.dataset.phase : "all", game: "all", unsolved: false }; P.source = "practice"; P.z = null; go("practice"); App.route = "practice"; markNav("practice"); showView("vBoard"); buildQueue(); startPuzzle(P.queue[0] || null, "practice"); }
  else if (a === "hist-refresh") { b.disabled = true; b.classList.add("spin"); try { await loadHistory(true); toast(t("hist.updated")); } catch (err) { toast(esc(err.message)); } renderHistory(); }
  else if (a === "hist-retry") renderHistory();
  else if (a === "hist-more") onHistMore();
  else if (a === "rebook") startRebook();
  else if (a === "clean-cache") cleanCache();
  else if (a === "check-update") checkUpdate(true);
  else if (a === "install-update") installUpdate();
  else if (a === "save-token") { const v = ($("lichessTok") || {}).value || ""; api("/api/config", { lichessToken: v.trim() }).then((c) => { LIB.config = c; toast(t("set.token_ok")); renderSettingsRight(); }).catch((er) => toast(esc(er.message))); }
  else if (a === "play" || a === "rematch") startGame();
  else if (a === "newgame") { PL.state = "setup"; PL.pos = null; PL.moves = []; showPlay(null); }
  else if (a === "resign") {
    if (PL.state !== "playing") return;
    if (Settings.confirmResign === false) {
      endGame(PL.myWhite ? "0-1" : "1-0", "resignation");
      return;
    }
    if (b.dataset.confirming === "1") {
      b.dataset.confirming = "0";
      endGame(PL.myWhite ? "0-1" : "1-0", "resignation");
      return;
    }
    b.dataset.confirming = "1";
    const origHtml = b.innerHTML;
    b.innerHTML = t("play.resign_confirm");
    b.classList.add("confirming");
    setTimeout(() => {
      if (b && b.dataset.confirming === "1") {
        b.dataset.confirming = "0";
        b.innerHTML = origHtml;
        b.classList.remove("confirming");
      }
    }, 3000);
  }
  else if (a === "takeback") takeback();
  else if (a === "review-played") submitReview();
  else if (a === "open-played") openGame(PL.reviewGameId);
  else if (a === "change-user") { LIB.config = Object.assign({}, LIB.config, { username: null }); LIB.history = null; HV.exhausted = false; renderWelcome(); }
  else if (a === "switch-acc") { await switchAccount(b.dataset.user); }
  else if (a === "remove-acc") {
    const wrap = b.closest(".set-acc-del-wrap");
    const u = b.dataset.user;
    if (wrap) {
      const orig = wrap.innerHTML;
      const yesText = t("yes");
      const noText = t("no");
      wrap.innerHTML = `<span class="set-acc-confirm">${t("set.account_remove_q")} <button class="btn xs danger" data-act="confirm-remove-acc" data-user="${esc(u)}">${yesText}</button><button class="btn xs" data-act="cancel-remove-acc">${noText}</button></span>`;
      setTimeout(() => {
        if (wrap && wrap.querySelector("[data-act=confirm-remove-acc]")) wrap.innerHTML = orig;
      }, 4000);
    }
  }
  else if (a === "confirm-remove-acc") { removeAccount(b.dataset.user); }
  else if (a === "cancel-remove-acc") { if (App.route === "settings") renderSettingsRight(); }
  else if (a === "show-add-acc") { setAddAccOpen = true; renderSettingsRight(); setTimeout(() => { const i = $("addAccUser"); if (i) i.focus(); }, 40); }
  else if (a === "cancel-add-acc") { setAddAccOpen = false; renderSettingsRight(); }
  else if (a === "submit-add-acc") { submitAddAccount(); }
});
function setLang(l) { Settings.lang = l; applySettings(); applyI18n(); applySidebar(); if (shownRoute && !isPhone()) setBar($("barTitle").textContent); renderSettings(); }
document.addEventListener("input", (e) => {
  if (App.route === "settings" && apInput(e)) return;
  if (e.target.id === "setSearch") {
    setQ = e.target.value.trim();
    document.querySelectorAll(".set-cat-btn").forEach((b) => b.classList.toggle("active", !setQ && b.dataset.setTab === setTab));
    renderSettingsRight();
    return;
  }
  const hv = e.target.dataset && e.target.dataset.hv;
  if (hv === "q") { HV.q = e.target.value; HV.shown = PAGE; HV.page = 1; renderHistory(); return; }
  if (e.target.dataset && e.target.dataset.pl === "level") { PL.level = +e.target.value; store.set("playLevel", PL.level); const lv = API.levels[PL.level - 1]; const host = e.target.closest(".lvl"); if (host && lv) host.querySelector(".lv span:last-child").innerHTML = `<b>${esc(lvName(lv))}</b> <span class="small muted">${esc(lvElo(lv))}</span>`; return; }
  const rg = e.target.dataset && e.target.dataset.range; if (rg) { Settings[rg] = +e.target.value; applySettings(); return; }
  if (e.target.id === "sndVol") { Sound.volume = +e.target.value; }
});
document.addEventListener("change", (e) => {
  if (App.route === "settings" && (apChange(e) || sbChange(e))) return;
  const d = e.target.dataset || {};
  if (d.pickLang) { setLang(e.target.value); return; }
  if (d.pickTheme) { setUiTheme(e.target.value); return; }
  if (d.hpageIn) { histGoPage(+e.target.value); return; }
  if (d.hv === "tc" || d.hv === "sort") { HV[d.hv] = e.target.value; HV.shown = PAGE; HV.page = 1; renderHistory(); return; }
  if (d.f) { P.filter[d.f] = e.target.type === "checkbox" ? e.target.checked : e.target.value; buildQueue(); startPuzzle(P.queue[0] || null, "practice"); return; }
  if (d.set) {
    Settings[d.set] = e.target.checked;
    applySettings();
    if (App.route === "settings") renderSettingsRight();
    else if (App.route === "play" || $("vBoard").classList.contains("on")) rerender();
    return;
  }
  if (e.target.id === "explorerOn") { api("/api/config", { explorer: e.target.checked }).then((c) => { LIB.config = c; }).catch((er) => toast(esc(er.message))); return; }
  if (e.target.id === "sndOn") { Sound.on = e.target.checked; drawSoundIcon(); if (Sound.on) Sound.play("move"); return; }
  if (e.target.id === "bgFile" && e.target.files[0]) uploadBackground(e.target.files[0]).catch((err) => toast(esc(err.message)));
});
const navStep = (d) => { Sound.unlock(); if (App.mode === "review") { stopAuto(); stepReview(d); } else if (App.mode === "explore") stepExplore(d); else if (App.mode === "solve" && P.view) stepLine(d); };
// Press once = one step; keep pressing = keeps stepping (like holding an arrow key). Click without a pointer (keyboard Enter/Space) still works.
function holdRepeat(el, fn) {
  let t = null, iv = null, fired = false;
  const stop = () => { clearTimeout(t); clearInterval(iv); t = iv = null; };
  el.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    fired = true; fn(); stop();
    t = setTimeout(() => { iv = setInterval(fn, 80); }, 380);
  });
  ["pointerup", "pointercancel", "lostpointercapture", "blur"].forEach((ev) => el.addEventListener(ev, stop));
  el.addEventListener("click", () => { if (fired) { fired = false; return; } fn(); });
}
holdRepeat($("nPrev"), () => navStep(-1));
holdRepeat($("nNext"), () => navStep(1));
$("nPlay").onclick = () => { Sound.unlock(); toggleAuto(); };
$("nFirst").onclick = () => { if (App.mode === "review") jumpReview(0); else if (App.mode === "explore") { X.i = 0; showExplore(null, "move"); } else if (P.view) stepLine(-P.view.k); };
$("nLast").onclick = () => { if (App.mode === "review" && R.g) jumpReview(R.g.plies.length); else if (App.mode === "explore") { X.i = X.line.length; showExplore(null, "move"); } else if (P.view) stepLine(P.view.frames.length - 1 - P.view.k); };
$("bFlip").onclick = () => { if (App.route === "play") { PL.flipView = !PL.flipView; showPlay(null); return; } if (R.g) { R.flip = !flipFor(R.g); rerender(); } };
$("bSound").onclick = () => { Sound.on = !Sound.on; drawSoundIcon(); if (Sound.on) { Sound.unlock(); Sound.play("move"); } };
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" || e.key === "Esc") {
    const pop = $("accountPopup");
    if (pop && !pop.hidden) {
      closeAccountPopup(true);
      e.preventDefault();
      return;
    }
  }
  if (e.target && e.target.id === "addAccUser" && e.key === "Enter") {
    e.preventDefault();
    submitAddAccount();
    return;
  }
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { const i = document.querySelector(setOpen ? "#setSearch" : '#barMid [data-hv="q"]'); if (i && i.offsetWidth) { i.focus(); i.select(); e.preventDefault(); } return; }
  if ((e.metaKey || e.ctrlKey) && e.key === ",") { e.preventDefault(); if (setOpen) closeSettings(); else { go("settings"); route(); } return; }
  if (setOpen) { if (e.key === "Escape") { e.preventDefault(); closeSettings(); } return; }
  if (e.target.closest && e.target.closest("select, input, textarea")) { if (e.key === "Escape") e.target.blur(); return; }
  if (!$("vBoard").classList.contains("on")) return;
  const k = e.key.toLowerCase();
  if (e.key === "ArrowLeft") { navStep(-1); e.preventDefault(); }
  else if (e.key === "ArrowRight") { navStep(1); e.preventDefault(); }
  else if (e.key === "Home") { $("nFirst").click(); e.preventDefault(); }
  else if (e.key === "End") { $("nLast").click(); e.preventDefault(); }
  else if (k === "f") $("bFlip").click();
  else if (k === " " && App.mode === "review") { toggleAuto(); e.preventDefault(); }
  else if (k === "escape") { if (App.mode === "explore") exitExplore(); else if (App.mode === "guess" || (App.mode === "solve" && P.source === "retry")) { App.mode = "review"; showReview(null); } }
  else if (App.mode === "solve") {
    if (k === "h" && !P.done) { P.hint = true; showSolve(null); }
    else if (k === "s") solution();
    else if ((k === "n" || k === "enter") && P.done && P.source === "practice") nextPuzzle();
  } else if (App.mode === "guess" && k === "enter" && G.phase === "graded" && !G.busy) continueGuess();
});
let rsz = null; window.addEventListener("resize", () => { clearTimeout(rsz); rsz = setTimeout(() => Board.refresh(), 60); });

// ================================================================== boot
(async function boot() {
  applySettings(); applyI18n(); applySidebar(); drawSoundIcon(); Sound.init();
  await apiInit();
  validatePieceSet();
  validateScene();
  try { LIB.config = API.on ? await api("/api/config") : {}; } catch (e) { LIB.config = {}; }
  const u = LIB.config && LIB.config.username;
  updateUserChip();
  if (!location.hash) go(u ? "history" : "welcome", true);
  route();
  if (API.on && Settings.autoUpdate !== false) setTimeout(() => checkUpdate(false), 4000);       // quiet: only speaks up when there is something new
})();

// ---- updates: the server compares its version with the public releases feed and applies the new installer
let UPD = null;
async function checkUpdate(manual) {
  const btn = $("updBtn"), info = $("updInfo");
  if (manual && btn) { btn.disabled = true; if (info) info.textContent = t("upd.checking"); }
  let j; try { j = await api("/api/update"); } catch (e) { j = { error: e.message }; }
  UPD = j;
  if (btn) btn.disabled = false;
  if (j.available) {
    if (info) info.innerHTML = t("upd.found", { v: j.latest });
    if (btn) { btn.textContent = t("upd.install"); btn.dataset.act = "install-update"; }
    // the release notes can be long: the box shows only the first three points, each cut to one short line
    const pts = String(j.notes || "").split("\n").map((s) => s.replace(/^\s*[-*•]\s*/, "").trim()).filter(Boolean).slice(0, 3);
    const notes = pts.length ? "<ul class='upd-notes'>" + pts.map((s) => "<li>" + esc(s.length > 90 ? s.slice(0, 87).trim() + "…" : s) + "</li>").join("") + "</ul>" : "";
    toast("<b>" + t("upd.found", { v: j.latest }) + "</b>" + notes, j.canInstall ? [[t("upd.install") + (j.sizeNote ? " · " + iso(j.sizeNote) : ""), installUpdate]] : null, !j.canInstall);
  } else if (manual) {
    if (info) info.textContent = j.error ? t("upd.failed") : t("upd.latest", { v: j.current });
    if (j.error) toast(t("upd.failed"));
  }
}
async function installUpdate() {
  try { await api("/api/update-install", {}); } catch (e) { toast(esc(e.message)); return; }
  const tick = async () => {
    let st; try { st = await api("/api/update-status"); } catch (e) {
      if (e instanceof TypeError) toast(t("upd.restarting"), null, true);       // no answer, the server is gone: the app is restarting
      else toast(t("upd.error", { e: esc(e.message) }));                         // the computer: api() throws the reason of a failed update
      return;
    }
    if (st.phase === "error") { toast(t("upd.error", { e: esc(st.error || "") })); return; }       // the phone: the reason is in the answer
    if (st.phase === "confirm") { toast(t("upd.confirm"), [[t("upd.install"), installUpdate]]); return; }       // phone: Android's installer is open; the button opens it again
    if (st.phase === "downloading") toast(t("upd.downloading", { p: st.total ? Math.round(st.done / st.total * 100) : 0 }), null, true);
    else toast(t("upd.installing"), null, true);
    setTimeout(tick, 500);
  };
  tick();
}

// ---- recompute book moves with the (cached) Lichess masters explorer, polling the server job
async function startRebook() {
  const btn = $("rebookBtn"); if (btn) btn.disabled = true;
  try { await api("/api/rebook", {}); } catch (e) { toast(esc(e.message)); if (btn) btn.disabled = false; return; }
  const tick = async () => {
    let st; try { st = await api("/api/rebook-status"); } catch (e) { return; }
    const el = $("rebookSt");
    if (st.running) { if (el) el.textContent = t("set.rebook_run", { done: st.done, total: st.total }); setTimeout(tick, 1000); return; }
    if (el) el.textContent = st.explorer && st.explorer.blocked ? t("set.rebook_blocked") : t("set.rebook_done", { n: st.changed });
    const b = $("rebookBtn"); if (b) b.disabled = false;
    LIB.reviews = {}; LIB.allLoaded = false; LIB.history = null;      // book depth changed: reload on next view
  };
  setTimeout(tick, 600);
}

// ---- how much room the app uses on this computer, and the button that empties the re-downloadable part
const mb = (b) => (b >= 1e6 ? (b / 1e6).toFixed(1) + " MB" : Math.max(1, Math.round(b / 1e3)) + " KB");
function showStorage(s) {
  const el = $("storageInfo"); if (!el) return;
  el.innerHTML = t("set.storage_info", { total: mb(s.total), reviews: mb(s.reviews), n: s.reviewCount, games: mb(s.games), cache: mb(s.cache) });
}
async function loadStorage() { try { showStorage(await api("/api/storage")); } catch (e) { const el = $("storageInfo"); if (el) el.textContent = e.message; } }
async function cleanCache() {
  const b = $("cleanCacheBtn"); if (b) b.disabled = true;
  try { const j = await api("/api/clean-cache", { all: true }); showStorage(j.storage); toast(t("set.storage_freed", { size: mb(j.freed) })); } catch (e) { toast(esc(e.message)); }
  if (b) b.disabled = false;
}

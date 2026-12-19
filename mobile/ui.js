// ================================================================== phone layout (Android build; build.py --phone-ui shows it in a browser)
// The desktop page stays the engine of everything; this file only changes how the screens look on a phone:
// a floating bottom bar, a list-style game history, settings as a list of pages, the review buttons in a floating bar,
// and a System / Dark / Light theme. Functions of the desktop page are wrapped by reassigning them, never edited.
document.documentElement.classList.add("mobile");

const MUI = {
  // the play button's knight: our own flat drawing (body, mane strip, base), in the button's own colour.
  // The viewBox centres it optically, not by its box: the heavy base and mane pull the eye down-right, so it sits a little up-left.
  knight: '<svg viewBox="-4.05 3.5 100 100" aria-hidden="true"><g fill="currentColor">' +
    '<path d="M24 77C25.5 66 33 58 42.5 52.5C37 55 30 57.5 22.5 60C15.5 62.5 7 61 6.5 55C6 50 9 46 13.5 41.5C19.5 35 25 27.5 29.5 20.5L31.5 8C36 10 39.5 13.5 42 17.5C56 18.5 68 29.5 70 45.5C71 57 71 67 71 77Z"/>' +
    '<path d="M46.5 9C66 10 80 24.5 81.5 44.5C82.3 55 81.3 64 78.5 73C77 63 76.3 54.5 75.5 46C74 31 63 18 47 15Z"/>' +
    '<path d="M23.5 81H76.5A5.5 5.5 0 0 1 82 86.5V92A3 3 0 0 1 79 95H21A3 3 0 0 1 18 92V86.5A5.5 5.5 0 0 1 23.5 81Z"/></g></svg>',
  // line icons, all drawn to the same 24×24 box and stroke so they read as one size
  ic: {
    hist: "M3.5 12a8.5 8.5 0 1 0 2.5-6L3.5 8.5M3.5 3.5v5h5M12 8v4.5l3 2",
    target: "M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 11.2a.8.8 0 1 0 0 1.6.8.8 0 0 0 0-1.6z",
    bars: "M5 20V13M10 20V8M15 20v-5M20 20V4M3.5 20h17",
    gear: "M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
    search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4",
    sort: "M7 4v16M3 16l4 4 4-4M14 6h7M14 12h5M14 18h3",
    refresh: "M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7",
    back: "M15 6l-6 6 6 6",
    chev: "M9 6l6 6-6 6",
    check: "M5 12l5 5 9-10",
    flip: "M7 4v16M3 8l4-4 4 4M17 20V4M13 16l4 4 4-4",
    board: "M4 4h16v16H4zM4 12h16M12 4v16M4 4h8v8H4zM12 12h8v8h-8z",
    clock: "M12 5.5a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15zM12 9.5V13l2.5 1.5M9.5 2.5h5M12 2.5v3",
    pulse: "M3.5 3.5v15a2 2 0 0 0 2 2h15M7.5 15l4-4.5 3 3 5.5-6.5",
    sound: "M4 9.5v5h3.5l5 4.5v-14l-5 4.5zM16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11",
    sliders: "M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4",
    user: "M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4.5 20.5a7.5 7.5 0 0 1 15 0",
    data: "M5 6c0-1.66 3.13-3 7-3s7 1.34 7 3-3.13 3-7 3-7-1.34-7-3zM5 6v12c0 1.66 3.13 3 7 3s7-1.34 7-3V6M5 12c0 1.66 3.13 3 7 3s7-1.34 7-3",
  },
};
const mSvg = (d, cls = "") => `<svg viewBox="0 0 24 24" aria-hidden="true"${cls ? ` class="${cls}"` : ""}><path d="${d}"/></svg>`;

// ------------------------------------------------------------------ theme: System (follows the phone) / Dark / Light
// Android tells the page the phone's mode through MCApp.night() (and calls mcThemeChanged() when it flips);
// in a browser the prefers-color-scheme query does the same job.
function mPhoneIsDark() {
  try { if (window.MCApp && MCApp.night) return MCApp.night() === "1"; } catch (e) { /* older app: fall back to the query */ }
  return !window.matchMedia || !window.matchMedia("(prefers-color-scheme: light)").matches;
}
function mApplyTheme() {
  const mode = Settings.mTheme || "system";
  Settings.darkMode = mode === "system" ? mPhoneIsDark() : mode === "dark";
  try { if (window.MCApp && MCApp.look) MCApp.look(Settings.darkMode !== false); } catch (e) { /* older app */ }      // the phone's bars follow
  const scale = { s: 0.92, m: 1, l: 1.1 }[Settings.mText || "m"] || 1;
  // in the app the WebView scales all text (textZoom); in a browser only the CSS variable can do it
  const native = !!(window.MCApp && MCApp.textZoom);
  document.documentElement.style.setProperty("--m-text", native ? 1 : scale);
  if (native && mApplyTheme.zoom !== scale) { mApplyTheme.zoom = scale; try { MCApp.textZoom(Math.round(scale * 100)); } catch (e) { /* older app */ } }
}
if (Settings.mAwake === undefined) Settings.mAwake = true;      // on until it is turned off, and the switch says so
applySettings = ((orig) => function () { mApplyTheme(); return orig.apply(this, arguments); })(applySettings);
uiTheme = () => Settings.mTheme || "system";
setUiTheme = (v) => { const draw = () => { Settings.mTheme = v; applySettings(); }; if (document.startViewTransition && !document.hidden) document.startViewTransition(draw); else draw(); };
window.mcThemeChanged = () => { if ((Settings.mTheme || "system") === "system") applySettings(); };
try { window.matchMedia("(prefers-color-scheme: light)").addEventListener("change", window.mcThemeChanged); } catch (e) { /* old WebView */ }

// ------------------------------------------------------------------ floating bottom bar
const M_TABS = [["history", "m.nav.history", MUI.ic.hist], ["puzzles", "m.nav.puzzles", MUI.ic.target], ["play"], ["insights", "m.nav.insights", MUI.ic.bars], ["settings", "m.nav.settings", MUI.ic.gear]];
function mNavHTML() {
  return `<span class="mind"></span>` + M_TABS.map(([r, k, ic]) => r === "play"
    ? `<button class="mfab" data-mr="play" aria-label="${esc(t("m.nav.play"))}">${MUI.knight}</button>`
    : `<button class="mnb" data-mr="${r}">${mSvg(ic)}<span>${esc(t(k))}</span></button>`).join("");
}
function mNavEl() {
  let n = document.getElementById("mnav");
  if (!n) { n = document.createElement("nav"); n.id = "mnav"; n.className = "mnav"; document.body.appendChild(n); }
  if (n.dataset.lang !== Settings.lang) { n.innerHTML = mNavHTML(); n.dataset.lang = Settings.lang || ""; }
  return n;
}
const M_PZ = ["practice", "puzzles", "daily", "rush", "battle", "custom"];
function mNavUpdate() {
  const n = mNavEl(), r = App.route || "history";
  const cur = r === "game" ? "history" : M_PZ.includes(r) ? "puzzles" : r;
  n.querySelectorAll("[data-mr]").forEach((b) => b.classList.toggle("on", b.dataset.mr === cur));
  const on = n.querySelector(".mnb.on"), ind = n.querySelector(".mind");
  if (on) { ind.style.opacity = 1; ind.style.transform = `translateX(${on.offsetLeft}px)`; }
  else { const fab = n.querySelector(".mfab"); ind.style.opacity = 0; ind.style.transform = `translateX(${fab.offsetLeft + 3}px) scale(.5)`; }
  // the review has its own floating bar, and a game in progress must not lose taps to the bar
  // every board screen (puzzles too) keeps its own buttons at the bottom; the header's back arrow leads out
  const board = document.getElementById("vBoard").classList.contains("on");
  const hide = !document.getElementById("vWelcome").classList.contains("on") ? (r === "game" || r === "play" || board) : true;
  n.classList.toggle("out", hide);
  document.documentElement.classList.toggle("m-nonav", hide);
}
markNav = ((orig) => function () { orig.apply(this, arguments); requestAnimationFrame(mNavUpdate); })(markNav);
showView = ((orig) => function () { orig.apply(this, arguments); requestAnimationFrame(mNavUpdate); })(showView);
document.addEventListener("click", (e) => {
  const b = e.target.closest("#mnav [data-mr]"); if (!b) return;
  Sound.unlock();
  const r = b.dataset.mr; if (r === App.route) return;
  if (r === "puzzles") return mPracticeSheet();
  go(r); route();
});
window.addEventListener("resize", () => requestAnimationFrame(mNavUpdate));

// ------------------------------------------------------------------ bottom sheets
function mSheet(inner, onClick) {
  const back = document.createElement("div"); back.className = "msheet-back";
  back.innerHTML = `<div class="msheet" role="dialog" aria-modal="true"><div class="grab"></div>${inner}</div>`;
  const close = () => { if (back.classList.contains("out")) return; back.classList.add("out"); setTimeout(() => back.remove(), 200); document.removeEventListener("keydown", onKey, true); };
  const onKey = (e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } };
  back.addEventListener("click", (e) => {
    if (e.target === back) return close();
    const it = e.target.closest("[data-sv]"); if (it && onClick(it.dataset.sv, it) !== false) close();
  });
  document.addEventListener("keydown", onKey, true);
  document.body.appendChild(back);
  return close;
}
// Practice: the desktop's puzzle menu (same modes, same icons) as a sheet above the bar
function mPracticeSheet() {
  const fly = document.getElementById("puzzlesFlyout");
  const items = fly ? [...fly.querySelectorAll(".pz-flyout-item")] : [];
  const h = `<h3>${esc(t("m.nav.puzzles"))}</h3>` + items.map((it) => {
    const icon = it.querySelector("svg").outerHTML, lbl = it.querySelector(".pz-flyout-lbl").textContent, badge = it.querySelector(".srs-badge");
    return `<button class="msh-item" data-sv="${it.dataset.route}">${icon}<span>${esc(lbl)}</span>${badge && !badge.hidden ? badge.outerHTML : ""}</button>`;
  }).join("");
  mSheet(h, (r) => { go(r); route(); });
}

// ------------------------------------------------------------------ game history: one compact row per game
const M_RES = { W: "M10 5v10M5 10h10", L: "M5 10h10", D: "M5.5 7.5h9M5.5 12.5h9" };
function mHistoryRow(g, i) {
  const them = g.myWhite ? g.black : g.white, res = g.result, acc = g.myWhite ? g.accW : g.accB;
  let right;
  if (g.plies === 0) right = `<span class="macc none">${esc(t("hist.no_moves"))}</span>`;
  else if (g.reviewed) right = `<span class="macc">${acc != null ? acc.toFixed(1) : "–"}</span>`;
  else if (g.reviewing) right = `<button class="mrvb" disabled aria-label="${esc(t("job.title"))}"><span class="spinner"></span></button>`;
  else right = `<button class="mrvb" data-review="${esc(g.id)}" aria-label="${esc(t("hist.review"))}">${li("insights")}</button>`;
  const rt = them.rating && Settings.showRatings !== false ? `<span>${them.rating}</span>` : "";
  const resName = t(res === "W" ? "res.won" : res === "L" ? "res.lost" : "res.draw");
  return `<div class="mrow" data-game="${esc(g.id)}">
    <span class="tci" title="${esc(tcLabel(g))}">${TC_ICON[g.timeClass] || TC_ICON.rapid}</span>
    ${thumbSVG(g.fen, !g.myWhite)}
    <div class="mrmid"><div class="mnm"><b>${esc(them.name || "?")}</b>${rt}</div><div class="mop">${esc(g.opening || howEnded(g.termination) || "")}</div></div>
    <svg class="mres ${res}" viewBox="0 0 20 20" role="img" aria-label="${esc(resName)}"><path d="${M_RES[res] || M_RES.D}"/></svg>
    ${right}</div>`;
}
historyRow = mHistoryRow;
renderHistory = async function () {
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
  const av = prof.avatar ? `<span class="avatar" style="background-image:url(${esc(prof.avatar)})"></span>` : `<span class="avatar">${esc((H.user || "?")[0].toUpperCase())}</span>`;
  const keep = window.scrollY || document.documentElement.scrollTop || 0;
  pg.innerHTML = `<header class="mbar">${av}<div class="mbar-t"><b>${esc(t("m.hist.title"))}</b><small>${esc(H.user || "")} · chess.com</small></div>
      <button class="mib" data-m="hist-filter" aria-label="${esc(t("m.hist.filter"))}">${mSvg(MUI.ic.sort)}</button>
      <button class="mib${HV.pulling ? " spin" : ""}" data-m="hist-refresh" aria-label="${esc(t("m.hist.refresh"))}">${mSvg(MUI.ic.refresh)}</button></header>
    ${H.offline ? `<span class="offl">${t("hist.offline")}</span>` : ""}
    <label class="msearch">${mSvg(MUI.ic.search)}<input data-hv="q" value="${esc(HV.q)}" placeholder="${esc(t("m.hist.search"))}" enterkeyhint="search"></label>
    <div class="mfgrid">${["all", "chesscom", "bot", "reviewed"].map((k) => `<button class="mfb${HV.tab === k ? " on" : ""}" data-htab="${k}">${t("hist.tab." + k)} <span>${cnt[k]}</span></button>`).join("")}</div>
    <div class="mlhead">${esc(t("m.hist.list"))}<em>${list.length}</em><span>${esc(t("m.hist.acc"))}</span></div>
    <div class="mlist">${list.length ? list.slice(0, HV.shown).map(mHistoryRow).join("") : `<div class="empty">${t("hist.empty")}</div>`}${moreBoxHTML(list)}</div>`;
  window.scrollTo(0, keep);
  if (arriving) arrive(); else if (HV.from) { enter(pg.querySelector(".mlist"), HV.from, 0); HV.from = 0; }
};
function mHistoryFilterSheet() {
  const opt = (k, v, label) => `<button class="msh-item" data-sv="${k}:${v}"><span>${esc(label)}</span>${HV[k] === v ? mSvg(MUI.ic.check, "ck") : ""}</button>`;
  const h = `<h3>${esc(t("m.hist.filter"))}</h3><div class="msh-sec">${esc(t("m.hist.sort"))}</div>` + opt("sort", "new", t("m.hist.new")) + opt("sort", "old", t("m.hist.old")) +
    `<div class="msh-sec">${esc(t("m.hist.tc"))}</div>` + ["all", "bullet", "blitz", "rapid", "daily", "bot"].map((k) => opt("tc", k, t("hist.tc." + k))).join("");
  mSheet(h, (v) => { const [k, x] = v.split(":"); HV[k] = x; HV.shown = PAGE; renderHistory(); });
}
async function mHistoryRefresh() {
  if (HV.pulling) return;
  HV.pulling = true; renderHistory();
  try { const j = await api("/api/pull", { count: 50, sync: true }); LIB.history = j.history; LIB.history.stale = false; if (j.added) { toast(tn("pull.added", j.added)); Sound.play("notify"); } }
  catch (e) { toast(esc(e.message)); }
  HV.pulling = false; if (App.route === "history") renderHistory();
}

// ------------------------------------------------------------------ settings: a list of pages (#/settings, #/settings/<page>)
// Each page shows the same controls as the desktop's settings tab, laid out as a flat list.
const M_SET = { game: [["board", MUI.ic.board], ["gameplay", MUI.ic.clock], ["analysis", MUI.ic.pulse]],
  app: [["sound", MUI.ic.sound], ["interface", MUI.ic.sliders], ["account", MUI.ic.user], ["data", MUI.ic.data]] };
function mSetValue(c) {
  if (c === "analysis") { const d = (LIB.config && LIB.config.depth) || 16; return t("set.depth_" + (d <= 14 ? "fast" : d >= 18 ? "deep" : "std")); }
  if (c === "sound") return Sound.on ? Math.round(Sound.volume * 100) + "%" : "—";
  if (c === "interface") return t("m.theme." + (Settings.mTheme || "system"));
  if (c === "account") return (LIB.config && LIB.config.username) || "";
  return "";
}
function mSetPage() { const h = (location.hash || "").replace(/^#\/?/, "").split("/"); return h[0] === "settings" && h[1] ? h[1] : null; }
renderSettingsRight = ((orig) => function () {
  const r = orig.apply(this, arguments);
  const el = $("setContent"); if (!el) return r;
  const list = document.getElementById("msetList");
  if (list) list.classList.toggle("m-hide", !!setQ);                      // searching from the list page: results replace the list
  el.classList.toggle("m-hide", !!list && !setQ);
  if (!setQ && setTab === "interface" && mSetPage() === "interface") el.innerHTML = mInterfaceHTML();
  return r;
})(renderSettingsRight);
function mSeg(name, cur, opts) {
  return `<div class="seg mseg" data-gl="m${name}">${opts.map(([v, label]) => `<button class="btn${cur === v ? " on" : ""}" data-m="${name}" data-v="${v}">${esc(label)}</button>`).join("")}</div>`;
}
function mInterfaceHTML() {
  return `<div class="set-group mtop">${themeRow()}${ctlRow(t("set.language"), "", langPick())}${ctlRow(t("m.text"), "", mSeg("text", Settings.mText || "m", [["s", t("m.text.s")], ["m", t("m.text.m")], ["l", t("m.text.l")]]))}</div>` +
    `<div class="msh">${esc(t("m.phone"))}</div><div class="set-group">${togRow("mVibe", t("m.vibe"), t("m.vibe_d"))}${togRow("mAwake", t("m.awake"), t("m.awake_d"))}</div>` +
    `<div class="msh">${esc(t("set.cat_interface"))}</div><div class="set-group">${togRow("showRatings", t("if.ratings"), t("if.ratings_d"))}` +
    ctlRow(t("set.ui_opacity"), t("set.ui_opacity_d"), `<input class="range" type="range" min="0.25" max="1" step="0.05" value="${Settings.uiOpacity ?? 1}" data-range="uiOpacity">`) + `</div>` + featuresHTML();
}
renderSettings = function () {
  if (cachedPieceSets === null) { cachedPieceSets = []; api("/api/pieces").then((res) => { cachedPieceSets = (res && res.sets) || []; notePieceSets(res); cachedCustom = (res && res.custom) || []; if (App.route === "settings") renderSettingsRight(); }).catch(() => {}); }
  if (cachedScenes === null) { cachedScenes = []; api("/api/backgrounds").then((res) => { cachedScenes = (res && res.scenes) || []; if (App.route === "settings") renderSettingsRight(); }).catch(() => {}); }
  const page = mSetPage(), keep = window.scrollY;
  if (page && (M_SET.game.concat(M_SET.app)).some((c) => c[0] === page)) {
    setTab = page; setQ = "";
    $("page").innerHTML = `<header class="msbar"><button class="mib" data-m="set-back" aria-label="${esc(t("back"))}">${mSvg(MUI.ic.back)}</button><b>${esc(t("set.cat_" + page))}</b></header>
      <div class="set-content mset" id="setContent"></div>`;
    renderSettingsRight(true); window.scrollTo(0, 0); mSettingsIn(1); return;
  }
  const u = (LIB.config && LIB.config.username) || "", prof = (LIB.history && LIB.history.profile) || {};
  const av = prof.avatar ? `<span class="avatar" style="background-image:url(${esc(prof.avatar)})"></span>` : `<span class="avatar">${esc((u || "?")[0].toUpperCase())}</span>`;
  const row = ([c, ic]) => `<button class="mlnk" data-m="set-open" data-v="${c}"><span class="mci">${mSvg(ic)}</span><span class="lab">${esc(t("set.cat_" + c))}</span><em>${esc(mSetValue(c))}</em>${mSvg(MUI.ic.chev, "chev")}</button>`;
  setQ = "";
  $("page").innerHTML = `<h1 class="mbig-t">${esc(t("nav.settings"))}</h1>
    <label class="msearch">${mSvg(MUI.ic.search)}<input type="text" id="setSearch" placeholder="${esc(t("set.search_ph"))}" autocomplete="off" spellcheck="false"></label>
    <div id="msetList">
      <div class="mins macc-card"><button class="mlnk mlnk-acc" data-m="set-open" data-v="account">${av}<span class="lab"><b>${esc(u)}</b><small>chess.com</small></span>${mSvg(MUI.ic.chev, "chev")}</button></div>
      <div class="mgh">${esc(t("m.set.group_game"))}</div><div class="mins">${M_SET.game.map(row).join("")}</div>
      <div class="mgh">${esc(t("m.set.group_app"))}</div><div class="mins">${M_SET.app.map(row).join("")}</div>
    </div>
    <div class="set-content mset m-hide" id="setContent"></div>`;
  window.scrollTo(0, keep); mSettingsIn(0);
};
// a page of settings comes in from the right, the list comes back from the left
let mSetDeep = null;
function mSettingsIn(deep) { const was = mSetDeep; mSetDeep = deep; if (arriving) arrive(); else if (was !== null && was !== deep) enter($("page"), deep ? 1 : -1, 0); }
// pages of the desktop that had their name in the top bar: on a phone it stands on the page
const mTitled = (draw, key) => function () { const r = draw.apply(this, arguments); if (!$("page").querySelector(".pz-empty-card")) $("page").insertAdjacentHTML("afterbegin", `<h1 class="mbig-t">${esc(t(key))}</h1>`); return r; };
renderInsights = mTitled(renderInsights, "nav.insights");
renderCustom = mTitled(renderCustom, "custom.title");

// ------------------------------------------------------------------ board screens (review, play, puzzles)
// Which board screen is up, so the CSS can lay each one out: data-mm on <html>.
function mBoardMode() {
  const r = App.route;
  if (r === "play") return PL.state === "setup" && API.on ? "play-setup" : "play";
  if (r === "game") return R.g && R.g.unreviewed ? "game" : App.mode === "review" ? (R.k > 0 ? "review" : "summary") : App.mode || "review";
  return r || "";
}
renderPanel = ((orig) => function () {
  const out = orig.apply(this, arguments);
  document.documentElement.dataset.mm = mBoardMode();
  // what floats at the bottom now, so the panel leaves room for it (classes, as :has() is unknown to WebViews before 105)
  const c = $("panel").classList, pr = $("nPrev");
  c.toggle("has-cta", !!document.querySelector("#pcta > *")); c.toggle("has-act", !!document.querySelector("#pbody > .actions")); c.toggle("has-line", !!pr && !pr.disabled);
  if (window.mNavUpdate) mNavUpdate();                 // a game starting or ending hides or brings back the nav
  return out;
})(renderPanel);
// The header on a phone: the settings gear is one tap away in the nav, so the corner holds the flip button instead.
headerHTML = ((orig) => function () {
  return orig.apply(this, arguments).replace(/<button class="iconbtn head-settings"[\s\S]*?<\/button>$/,
    `<button class="iconbtn mflip" data-m="flip" title="${esc(t("ft.flip"))}">${mSvg(MUI.ic.flip)}</button>`);
})(headerHTML);
// The review's floating bar gets a "back one move" button in front.
reviewPanel = ((orig) => function () {
  return orig.apply(this, arguments).replace('<div class="rcard-actions">',
    `<div class="rcard-actions"><button class="rcard-btn mprev" data-m="rv-prev" aria-label="${esc(t("m.prev"))}">${mSvg(MUI.ic.back)}</button>`);
})(reviewPanel);
// Play setup on a phone: its own page (no board), the same controls and data attributes as the desktop panel.
playPanel = ((orig) => function () {
  if (PL.state !== "setup" || !API.on) return orig.apply(this, arguments);
  const n = API.levels.length || 10, lv = API.levels[PL.level - 1] || { name: "Level " + PL.level, elo: "" };
  const tg = (k, d) => `<label class="mtg"><div><b>${esc(t(k))}</b>${d ? `<small>${esc(t(d))}</small>` : ""}</div><span class="sw2"><input type="checkbox" data-set="${k === "set.live_feedback" ? "liveFeedback" : "playEval"}"${Settings[k === "set.live_feedback" ? "liveFeedback" : "playEval"] ? " checked" : ""}><span></span></span></label>`;
  return `<header class="mplay-h"><button class="mib" data-act="back-to" data-to="history" aria-label="${esc(t("back"))}">${mSvg(MUI.ic.back)}</button><div><b>${esc(t("play.title"))}</b><small>${esc(t("play.new_sub"))}</small></div></header>` +
    `<div class="msec">${esc(t("play.strength"))}</div>` +
    `<div class="mcard lvl"><div class="lv"><span><b>${esc(lvName(lv))}</b> <span class="small muted">${esc(lvElo(lv))}</span></span></div>` +
    `<input type="range" min="1" max="${n}" value="${PL.level}" data-pl="level" style="--p:${((PL.level - 1) / Math.max(1, n - 1)) * 100}%">` +
    (n <= 10 ? `<div class="mticks">${Array.from({ length: n }, (_, i) => `<span>${i + 1}</span>`).join("")}</div>` : `<div class="mticks"><span>1</span><span>${n}</span></div>`) + `</div>` +
    `<div class="msec">${esc(t("play.i_play"))}</div>` +
    `<div class="mcolors">${["white", "random", "black"].map((c) => `<button class="mcc${PL.color === c ? " on" : ""}" data-pl-color="${c}">${plColorIcon(c)}${esc(t("color." + c))}</button>`).join("")}</div>` +
    `<div class="msec">${esc(t("play.time"))}</div>` +
    `<div class="mtgrid">${Object.keys(TCS).map((k) => `<button class="mopt${PL.tc === k ? " on" : ""}" data-pl-tc="${k}">${k === "none" ? esc(t("play.no_clock")) : k}</button>`).join("")}</div>` +
    `<div class="mcard">${tg("set.live_feedback", "set.live_feedback_d")}${tg("set.play_eval", "")}</div>` +
    `<button class="mgo" data-act="play">${esc(t("play.play"))}</button>`;
})(playPanel);
document.addEventListener("input", (e) => {
  const r = e.target; if (!r.matches || !r.matches('.mcard input[data-pl="level"]')) return;
  r.style.setProperty("--p", ((r.value - r.min) / Math.max(1, r.max - r.min)) * 100 + "%");
});
// The eval bar lies flat above the board on a phone: the same number drives its width.
setEval = ((orig) => function () {
  orig.apply(this, arguments);
  const w = $("evW"); if (w) w.style.width = w.style.height;
})(setEval);

// ------------------------------------------------------------------ phone extras: vibration and keeping the screen on
Sound.play = ((orig) => function (k) {
  const ms = { wrong: 45, illegal: 30, move: 10, capture: 16, check: 22, castle: 12, promote: 16, premove: 8, correct: 18 }[k];
  if (ms && Settings.mVibe && navigator.vibrate) { try { navigator.vibrate(ms); } catch (e) { /* not allowed */ } }
  return orig.apply(this, arguments);
})(Sound.play);
let mAwakeOn = null;
setInterval(() => {
  const want = Settings.mAwake !== false && !document.hidden && !!((typeof R !== "undefined" && R.job) || (typeof PL !== "undefined" && PL.state === "playing") || (LIB.history && LIB.history.games && LIB.history.games.some((g) => g.reviewing)));
  if (want !== mAwakeOn) { mAwakeOn = want; try { if (window.MCApp && MCApp.keepAwake) MCApp.keepAwake(want); } catch (e) { /* older app */ } }
}, 1500);

// Android back button: close a sheet first
if (typeof window.mcBack === "function") {
  window.mcBack = ((orig) => function () {
    const sh = document.querySelector(".msheet-back:not(.out)");
    if (sh) { sh.click(); return true; }
    return orig.apply(this, arguments);
  })(window.mcBack);
}

// ------------------------------------------------------------------ clicks on the phone's own controls
// Starting the review (or the game's own review) brings the board back into view: the summary above may have been scrolled.
document.addEventListener("click", (e) => {
  if (e.target.closest('[data-act="start"], [data-act="open-played"], [data-act="do-review"]')) requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: "smooth" }));
});
document.addEventListener("click", (e) => {
  const m = e.target.closest("[data-m]"); if (!m) return;
  const a = m.dataset.m;
  if (a === "hist-filter") mHistoryFilterSheet();
  else if (a === "hist-refresh") mHistoryRefresh();
  else if (a === "flip") $("bFlip").click();
  else if (a === "rv-prev") { stopAuto(); stepReview(-1); }
  else if (a === "set-open") { go("settings/" + m.dataset.v); route(); }
  else if (a === "set-back") { if (window.MOBILE && MOBILE.depth > 0) history.back(); else { go("settings", true); route(); } }
  else if (a === "text") { Settings.mText = m.dataset.v; applySettings(); renderSettingsRight(); }
});

// The desktop code applied the settings before this file loaded: apply them once more, so the phone's theme
// ("System" follows the phone) and text size are right from the first screen.
applySettings();

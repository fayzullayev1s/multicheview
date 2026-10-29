// ================================================================== server connection
const API = { on: false, engine: "", levels: [] };
async function api(path, body) {
  const r = await fetch(path, body === undefined ? { cache: "no-store" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  let j; try { j = await r.json(); } catch (e) { throw new Error(t("err.server")); }
  if (!r.ok || (j && j.error)) throw new Error((j && j.error) || r.statusText);
  return j;
}
async function apiInit() {
  if (!location.protocol.startsWith("http")) return false;
  try { const j = await api("/api/ping"); API.on = !!j.ok; API.engine = j.engine || "Stockfish"; API.version = j.version || ""; setInterval(() => { fetch("/api/alive").catch(() => {}); }, 5000); API.levels = j.levels || []; } catch (e) { API.on = false; }
  return API.on;
}

// ------------------------------------------------------------------ live engine (explore, review lines, play feedback)
const Live = { id: 0, cache: new Map(), timer: null };
async function analyseFen(fen, ms = 300, multipv = 2) {
  const key = fen + "|" + multipv, have = Live.cache.get(key);
  if (have && have.ms >= ms) return have;
  const r = await api("/api/analyse", { fen, multipv, ms }); r.ms = ms;
  if (Live.cache.size > 500) Live.cache.clear();
  Live.cache.set(key, r); Live.cache.set(fen, r);
  return r;
}
function liveTop(fen) {
  const r = Live.cache.get(fen); if (!r) return null;
  if (!r.lines.length) { const st = P0(fen).status(); if (!st) return null; return { cp: st.result === "1-0" ? 1000 : st.result === "0-1" ? -1000 : 0, mate: null }; }
  return r.lines[0];
}
function requestLive(fen, onDone) {
  if (!API.on || !Settings.engine) return;
  const id = ++Live.id; clearTimeout(Live.timer);
  const have = Live.cache.get(fen); if (have && have.deep) { onDone && onDone(fen); return; }
  Live.timer = setTimeout(async () => {
    try {
      // live: a newer request may stop this one (the phone build answers it with what it has, marked partial)
      if (!have) { const r = await api("/api/analyse", { fen, multipv: 3, ms: 160, live: true }); if (id !== Live.id) return; Live.cache.set(fen, r); onDone && onDone(fen); }
      const r2 = await api("/api/analyse", { fen, multipv: 3, ms: 1200, live: true }); r2.deep = !r2.partial; Live.cache.set(fen, r2); if (id === Live.id) onDone && onDone(fen);
    } catch (e) { /* engine busy */ }
  }, 70);
}
function linesHTML(fen, max = 3) {
  if (!API.on) return `<div class="estat">${t("engine.offline")}</div>`;
  if (!Settings.engine) return `<div class="estat">${t("engine.off")}</div>`;
  const r = Live.cache.get(fen);
  if (!r) return `<div class="estat live"><i></i>${esc(API.engine)} · ${t("engine.thinking")}</div>`;
  if (!r.lines.length) return `<div class="estat">${t("engine.gameover")}</div>`;
  return `<div class="estat live"><i></i>${esc(API.engine)} · ${t("engine.depth", { d: r.depth || "?" })}</div>` +
    r.lines.slice(0, max).map((l) => {
      const s = sanLine(fen, l.pv, 9), white = l.mate != null ? l.mate > 0 : l.cp >= 0;
      return `<div class="eline" data-play="${esc(l.pv[0])}"><span class="chip ${white ? "w" : "b"}">${l.mate != null ? signed(0, l.mate) : signed(l.cp)}</span><span class="mv-line"><b>${esc(s[0] || "")}</b> ${esc(s.slice(1).join(" "))}</span></div>`;
    }).join("");
}

// ------------------------------------------------------------------ eval bar + player plates
function setEval(ev, mate, flip, hidden) {
  const pct = hidden ? 50 : mate != null ? (mate > 0 ? 100 : 0) : winPct(ev);
  $("evW").style.height = pct + "%"; $("evbar").classList.toggle("flip", flip); $("evbar").classList.toggle("off", !!hidden);
  const L = $("evL"), whiteAhead = mate != null ? mate > 0 : ev >= 0;
  L.style.opacity = hidden ? 0 : 1; L.textContent = fmtEv(ev, mate);
  const bottom = whiteAhead === !flip;
  L.style.top = bottom ? "auto" : "5px"; L.style.bottom = bottom ? "5px" : "auto"; L.style.color = whiteAhead ? "#403d39" : "#fff";
}
function tcBase(tc) { const s = tc || ""; if (s.includes("/") || s === "-") return null; const m = /^(\d+)/.exec(s); return m ? +m[1] : null; }
function clockAt(g, k, white) { let c = tcBase(g.timeControl); for (let i = 0; i < k && i < g.plies.length; i++) { const p = g.plies[i]; if (p.w === white && p.clk != null) c = p.clk; } return c; }
const fmtClock = (s) => (s == null ? "" : s < 20 ? Math.floor(s / 60) + ":" + (Math.max(0, s) % 60).toFixed(1).padStart(4, "0") : Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0"));
function plateHTML(x) {
  return `<div class="pav ${x.white ? "w" : "b"}" style="background-image:url(${pieceSrc(x.white ? "K" : "k")})"></div>` +
    `<div class="pname">${esc(x.name)}${x.rating && Settings.showRatings !== false ? `<span class="acc">(${esc(x.rating)})</span>` : ""}${x.you ? `<span class="you">${t("you")}</span>` : ""}${x.acc != null ? `<span class="acc">${x.acc.toFixed(1)}%</span>` : ""}${x.thinking ? '<span class="think"><i></i><i></i><i></i></span>' : ""}</div>` +
    `<div class="clock ${x.white ? "w" : "b"}${x.active ? " on" : ""}${x.clock != null && x.clock < 20 ? " low" : ""}">${fmtClock(x.clock)}</div>`;
}
function setPlates(top, bottom) { $("plateTop").innerHTML = plateHTML(top); $("plateBottom").innerHTML = plateHTML(bottom); }
function gamePlates(g, k, flip, toMoveWhite, noClock) {   // noClock: speed modes (Rush, Battle) must not show the old game's clocks
  const meta = g.meta || {};
  const side = (white) => ({ white, name: white ? g.white : g.black, rating: (meta[white ? "white" : "black"] || {}).rating, you: white === g.myWhite,
    acc: g.unreviewed ? null : white ? g.accW : g.accB, clock: noClock ? null : clockAt(g, k, white), active: toMoveWhite === white });
  setPlates(side(flip), side(!flip));
}

// ------------------------------------------------------------------ toast
let toastTimer = null;
function toast(html, actions, sticky) {
  clearTimeout(toastTimer);
  const live = $("toastHost").querySelector(".toast[data-live='1']");
  if (live && sticky && !actions) { live.firstElementChild.innerHTML = html; return; }
  $("toastHost").innerHTML = `<div class="toast" data-live="${sticky && !actions ? 1 : 0}"><div style="flex:1">${html}</div>${(actions || []).map(([l], i) => `<button class="btn sm green" data-toast="${i}" style="font-size:13px;padding:7px 10px">${esc(l)}</button>`).join("")}<button class="btn sm" data-toast="x" aria-label="${t("close")}">✕</button></div>`;
  $("toastHost").onclick = (e) => { const b = e.target.closest("[data-toast]"); if (!b) return; if (b.dataset.toast === "x") hideToast(); else actions[+b.dataset.toast][1](); };
  if (!sticky && !actions) toastTimer = setTimeout(hideToast, 4500);
}
function hideToast() { $("toastHost").innerHTML = ""; }
function drawSoundIcon() {
  $("sndIcon").innerHTML = Sound.on
    ? '<path d="M4 9h4l5-4v14l-5-4H4zM16 8.5a5 5 0 0 1 0 7l-1.4-1.4a3 3 0 0 0 0-4.2zM18.5 6a8.5 8.5 0 0 1 0 12l-1.4-1.4a6.5 6.5 0 0 0 0-9.2z"/>'
    : '<path d="M4 9h4l5-4v14l-5-4H4zM16 9.4l1.4-1.4L19.5 10l2-2 1.4 1.4-2 2 2 2-1.4 1.4-2-2-2.1 2.1L16 13.5l2.1-2.1z"/>';
  $("bSound").classList.toggle("on", Sound.on);
}

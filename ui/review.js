// ================================================================== game screen: viewer, Review job, summary, move-by-move
const App = { route: "history", mode: "review" };
const R = { g: null, k: 0, flip: null, auto: null, job: null, explain: null, showBest: !!Settings.showBest };      // showBest: the Best button stays on until pressed again
const X = { on: false, baseK: 0, line: [], i: 0 };
const G = { score: 0, max: 0, n: 0, best: 0, matched: 0, phase: null, guess: null, cls: null, busy: false };
const P = { queue: [], qi: 0, z: null, tries: 0, done: false, hint: false, view: null, source: "practice", requeued: new Set(), wrong: null,
  session: { first: 0, seen: 0 }, filter: { theme: "all", phase: "all", game: "all", unsolved: false } };
const LIB = { history: null, reviews: {}, allLoaded: false };   // cached data from the server
let solved = store.get("solved", {});
const badge = (cls, sq) => ({ sq, color: CLS[cls].color, html: ICONS[cls] });
const flipFor = (g) => (R.flip === null ? !g.myWhite : R.flip);
const coach = (inner, cls = "") => `<div class="coach"><div class="cav" style="background-image:url(${PIECES.N})"></div><div class="bubble ${cls}">${inner}</div></div>`;
const evChip = (ev, mate) => `<span class="chip ${(mate != null ? mate > 0 : ev >= 0) ? "w" : "b"}">${signed(ev, mate)}</span>`;
function stopAuto() { if (R.auto) { clearInterval(R.auto); R.auto = null; } drawPlayIcon(); }
function drawPlayIcon() { $("playIcon").innerHTML = R.auto ? '<path d="M7 5h4v14H7zm6 0h4v14h-4z"/>' : '<path d="M8 5v14l11-7z"/>'; }

// ------------------------------------------------------------------ typewriter for the coach (cancelled on every new render)
let typeToken = 0;
function typeIn(root) {
  const token = ++typeToken, nodes = [];
  const walk = (n) => { for (const c of n.childNodes) { if (c.nodeType === 3 && c.textContent.trim()) nodes.push([c, c.textContent]); else if (c.nodeType === 1) walk(c); } };
  walk(root); if (!nodes.length) return;
  const total = nodes.reduce((a, [, s]) => a + s.length, 0), step = Math.max(1, Math.ceil(total / 60));
  nodes.forEach(([n]) => { n.textContent = ""; });
  root.classList.add("typing");
  let i = 0, shown = 0;
  const tick = () => {
    if (token !== typeToken) return;
    let budget = step;
    while (budget > 0 && i < nodes.length) {
      const [n, s] = nodes[i], take = Math.min(budget, s.length - n.textContent.length);
      n.textContent = s.slice(0, n.textContent.length + take); budget -= take; shown += take;
      if (n.textContent.length >= s.length) i++;
    }
    if (i < nodes.length) setTimeout(tick, 14); else root.classList.remove("typing");
  };
  tick();
}

// ------------------------------------------------------------------ loading a game
async function loadReview(id) {
  if (LIB.reviews[id]) return LIB.reviews[id];
  const r = await api("/api/review-data?id=" + encodeURIComponent(id));
  return (LIB.reviews[id] = prepareGame(r));
}
async function openGame(id, k = 0) {
  stopAuto(); X.on = false; R.job = null;
  const sum = LIB.history && LIB.history.games.find((x) => x.id === id);
  try {
    if (sum && !sum.reviewed && !LIB.reviews[id]) R.g = await api("/api/game?id=" + encodeURIComponent(id));
    else {
      // reviewed (or unknown, e.g. a reloaded link): try the saved review first, then the plain game
      try { R.g = await loadReview(id); } catch (e) { R.g = await api("/api/game?id=" + encodeURIComponent(id)); }
    }
  } catch (e) { toast(esc(e.message)); go("history", true); App.route = "history"; renderHistory(); return; }
  if (sum && !R.g.meta) R.g.meta = sum;
  R.k = k; R.flip = null; App.mode = "review"; App.route = "game";
  go("game/" + id); showView("vBoard"); markNav("game"); showReview(null);
  if (sum && sum.reviewing) startReview();
}
async function startReview() {
  const g = R.g; if (!g || !g.unreviewed) return;
  R.job = { progress: [0, g.plies.length], stage: "moves", t0: performance.now() };
  renderPanel();
  try {
    const j = await api("/api/review-game", { id: g.id });
    if (R.job) R.job.id = j.job;
    if (!j.cached) {
      let fails = 0;
      for (;;) {
        await sleep(450);
        let s = null;
        // one slow or failed status request must not end a long review: ask again (the job itself runs on the server)
        try { s = await Promise.race([api("/api/job?id=" + j.job), sleep(15000).then(() => null)]); } catch (e) { s = null; }
        if (!R.job || R.g !== g) return;                      // user left; the job keeps running on the server
        if (!s) { if (++fails > 60) throw new Error(t("err.job_lost")); continue; }
        fails = 0;
        R.job.progress = s.progress || R.job.progress; R.job.stage = s.stage;
        if (s.done) { if (s.cancelled) return; if (s.error) throw new Error(s.error); break; }
        if (!updateJobPanel()) renderPanel();            // only the numbers change: touch those, do not rebuild (and re-animate) the panel
      }
    }
    const r = await loadReview(g.id);
    r.meta = r.meta || g.meta;
    if (LIB.history) { const h = LIB.history.games.find((x) => x.id === g.id); if (h) Object.assign(h, { reviewed: true, accW: r.accW, accB: r.accB }); }
    R.job = null; R.g = r; R.k = 0; Sound.play("notify");
    showReview(null);
  } catch (e) { R.job = null; toast(t("err.review", { e: esc(e.message) })); renderPanel(); }
}

// ------------------------------------------------------------------ review rendering
function currentFen() {
  const g = R.g;
  if (App.mode === "explore") return X.i ? X.line[X.i - 1].fen : gameFen(g, X.baseK);
  if (App.mode === "solve" && P.z) return P.z.p.fen;
  if (App.mode === "play" && PL.pos) return PL.pos.fen();
  return g ? gameFen(g, R.k) : Chess.START;
}
function showReview(mot, snd) {
  App.mode = "review"; X.on = false;
  const g = R.g; if (!g) return;
  const N = g.plies.length; R.k = clamp(R.k, 0, N);
  const fen = gameFen(g, R.k), last = R.k > 0 ? g.plies[R.k - 1] : null, hl = {}, arrows = [];
  let bdg = null, burst = null;
  if (last) {
    if (last.cls) {
      const tint = "tint:" + CLS[last.cls].color; hl[last.uci.slice(0, 2)] = [tint]; hl[last.uci.slice(2, 4)] = [tint];
      bdg = badge(last.cls, last.uci.slice(2, 4));
      if (last.cls === "brilliant" && mot) burst = { sq: last.uci.slice(2, 4), color: CLS.brilliant.color };
      // With the Best button on, every move that was not the engine's choice gets the better move drawn (nothing for best moves);
      // with it off, the usual rule applies (arrows only for weaker moves, if arrows are enabled).
      const bestMove = last.best;
      if (bestMove && bestMove !== last.uci && (R.showBest || (Settings.arrows && !GOOD.has(last.cls)))) {
        arrows.push({ from: bestMove.slice(0, 2), to: bestMove.slice(2, 4), color: "#3a8fc7", op: 0.8 });
      }
    } else { hl[last.uci.slice(0, 2)] = ["last"]; hl[last.uci.slice(2, 4)] = ["last"]; }
  }
  const flip = flipFor(g);
  Board.setInteractive({ pos: P0(fen), onMove: onExploreMove });
  Board.render(Object.assign({ fen, flip, hl, arrows, badge: bdg, burst }, mot || {}));
  if (g.unreviewed) setEval(0, null, flip, true); else setEval(R.k < N ? g.plies[R.k].ev : g.finalEv, null, flip, false);
  gamePlates(g, R.k, flip, R.k < N ? g.plies[R.k].w : null);
  if (snd) Sound.play(snd);
  renderPanel(); requestLive(fen, onLive);
}
function onLive(fen) {
  if (fen !== currentFen()) return;
  const box = $("elines"); if (box) box.innerHTML = linesHTML(fen, App.mode === "review" ? 2 : 3);
  if (App.mode === "explore") { exploreEval(); const c = exploreCls(); if (c && X.i) Board.setBadge(badge(c, X.line[X.i - 1].uci.slice(2, 4))); renderPanel(false); }
}
function stepReview(d) {
  const g = R.g, N = g.plies.length;
  if (d > 0 && R.k < N) { const p = g.plies[R.k]; R.k++; showReview(plyMotion(p), plySound(p)); if (p.cls === "brilliant") setTimeout(() => Sound.play("brilliant"), 140); if (R.k === N) setTimeout(() => Sound.play("end"), 180); }
  else if (d < 0 && R.k > 0) { const p = g.plies[R.k - 1]; R.k--; showReview(plyMotion(p, true), "move"); }
  else stopAuto();
}
function jumpReview(k) { stopAuto(); R.k = k; showReview(null, k > 0 ? "move" : null); }
function toggleAuto() {
  if (R.auto) { stopAuto(); return; }
  if (App.mode !== "review" || !R.g) return;
  if (R.k >= R.g.plies.length) R.k = 0;
  R.auto = setInterval(() => { if (App.mode !== "review") return stopAuto(); stepReview(1); }, 1100);
  drawPlayIcon(); stepReview(1);
}
function keyMoment(dir) {
  const g = R.g, isKey = (p) => ["mistake", "miss", "blunder", "brilliant", "great"].includes(p.cls);
  if (dir > 0) { for (let i = R.k; i < g.plies.length; i++) if (isKey(g.plies[i])) return jumpReview(i + 1); }
  else { for (let i = R.k - 2; i >= 0; i--) if (isKey(g.plies[i])) return jumpReview(i + 1); }
  Sound.play("illegal", 0.5);
}
function figSan(p) {                            // figurine notation: piece icon + the rest of the SAN (Settings > Interface can turn it off)
  const ch = p.san[0];
  if (Settings.pieceIcons === false) return esc(p.san);
  if ("KQRBN".includes(ch)) return `<span class="fig" style="background-image:url(${pieceSrc(p.w ? ch : ch.toLowerCase())})"></span>${esc(p.san.slice(1))}`;
  return esc(p.san);
}
function fmtPlyTime(s) {
  if (s == null) return "";
  if (s < 60) return s.toFixed(1) + "s";
  const m = Math.floor(s / 60), sec = Math.floor(s % 60);
  return m + ":" + (sec < 10 ? "0" : "") + sec;
}
function plyTimeHTML(time, isWhite, maxTime) {
  if (time == null) return '<div class="mtime-line"></div>';
  const barW = maxTime > 0 ? Math.max(5, Math.min(46, Math.round(Math.sqrt(time / maxTime) * 46))) : 5;
  return `<div class="mtime-line"><span class="mtime-bar ${isWhite ? "w" : "b"}" style="width:${barW}px"></span><span class="mtime-num">${fmtPlyTime(time)}</span></div>`;
}
function moveList(g, curK) {
  const times = (Settings.moveTimes !== false && typeof moveTimes === "function") ? moveTimes(g) : null;
  const showTimes = !!times;
  let maxTime = 0;
  if (showTimes) {
    for (const t of times) {
      if (t != null && t > maxTime) maxTime = t;
    }
    if (maxTime <= 0) maxTime = 1;
  }
  let h = `<div class="moves${showTimes ? " has-times" : ""}" id="moveList">`;
  for (let i = 0; i < g.plies.length; i += 2) {
    const alt = (i / 2) % 2 ? " row-alt" : "";
    h += `<div class="n${alt}">${g.plies[i].n}.</div>`;
    [i, i + 1].forEach((j) => {
      const p = g.plies[j]; if (!p) { h += `<div class="${alt}"></div>`; return; }
      const icon = p.cls && NOTABLE.has(p.cls) ? ic(p.cls, true) : "", col = p.cls && (BAD.has(p.cls) || p.cls === "brilliant" || p.cls === "great") ? ` style="color:${CLS[p.cls].color}"` : "";
      h += `<div class="${alt}"><span class="mv${j === curK - 1 ? " cur" : ""}" data-k="${j + 1}"${col}>${icon}${figSan(p)}</span></div>`;
    });
    if (showTimes) {
      const lineW = plyTimeHTML(times[i], true, maxTime);
      const lineB = plyTimeHTML(times[i + 1], false, maxTime);
      h += `<div class="mtimes${alt}">${lineW}${lineB}</div>`;
    }
  }
  return h + "</div>";
}
function graph(g, k) {
  const N = g.plies.length, W = 400, H = 76, mid = H / 2, evs = g.plies.map((p) => p.ev).concat([g.finalEv]);
  const y = (e) => H - (winPct(e) / 100) * H, x = (i) => (N ? (i / N) * W : 0);
  const pts = evs.map((e, i) => x(i).toFixed(1) + "," + y(e).toFixed(1)).join(" ");
  let s = `<polygon class="gfill" points="0,${H} ${pts} ${W},${H}" fill="#fff"/><line x1="0" y1="${mid}" x2="${W}" y2="${mid}" stroke="#999" stroke-width="1" stroke-dasharray="2 3" vector-effect="non-scaling-stroke"/>`;
  g.plies.forEach((p, i) => { if (["mistake", "miss", "blunder", "brilliant", "great"].includes(p.cls)) s += `<circle cx="${x(i + 1).toFixed(1)}" cy="${y(evs[i + 1]).toFixed(1)}" r="3.2" fill="${CLS[p.cls].color}" stroke="#fff" stroke-width="1" vector-effect="non-scaling-stroke"/>`; });
  if (k != null) s += `<line x1="${x(k)}" y1="0" x2="${x(k)}" y2="${H}" stroke="#81b64c" stroke-width="2" vector-effect="non-scaling-stroke"/>`;
  return `<svg class="graph" data-act="graph" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${s}</svg>`;
}
function headerHTML(title, back = "history") {
  const hasGame = !!(R.g && R.g.id);
  const favs = hasGame ? store.get("fav", {}) : {};
  const isFav = hasGame && !!favs[R.g.id];
  const favSvg = isFav
    ? '<svg viewBox="0 0 24 24" fill="#e5604f"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>'
    : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>';
  const favBtn = hasGame
    ? `<button class="iconbtn fav-btn${isFav ? " on" : ""}" data-act="fav" title="${t(isFav ? "fav.remove" : "fav.add")}">${favSvg}</button>`
    : "";
  const spacer = hasGame ? '<span class="head-spacer"></span>' : "";
  const gearSvg = '<svg viewBox="0 0 24 24"><path d="M19.4 13a7.6 7.6 0 0 0 0-2l2.1-1.6-2-3.4-2.5 1a7.4 7.4 0 0 0-1.7-1L15 3.3h-4l-.4 2.7a7.4 7.4 0 0 0-1.7 1l-2.5-1-2 3.4L6.6 11a7.6 7.6 0 0 0 0 2l-2.1 1.6 2 3.4 2.5-1a7.4 7.4 0 0 0 1.7 1l.4 2.7h4l.4-2.7a7.4 7.4 0 0 0 1.7-1l2.5 1 2-3.4zM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z" transform="translate(-1 0)" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="currentColor"/></svg>';
  return `<button class="iconbtn" data-act="back-to" data-to="${back}" title="${t("back")}"><svg viewBox="0 0 24 24"><path d="M20 11H7.8l5.6-5.6L12 4l-8 8 8 8 1.4-1.4L7.8 13H20z"/></svg></button>` +
    favBtn +
    `<div class="ttl"><i><svg viewBox="0 0 24 24"><path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6L2.5 9.4l6.6-.8z"/></svg></i>${title}</div>` +
    spacer +
    `<button class="iconbtn head-settings" data-act="settings" title="${t("nav.settings")}">${gearSvg}</button>`;
}
function reviewPanel() {
  const g = R.g;
  if (g.unreviewed) return unreviewedPanel(g);
  if (R.k === 0) return summaryPanel(g);
  const p = g.plies[R.k - 1], who = p.mine ? "" : t("review.opp_prefix");
  let body = "";
  if (p.cls === "brilliant" && p.sac) body += `<p>${t(p.mine ? "review.brilliant_you" : "review.brilliant_opp", (() => { const nm = { q: "queen", r: "rook", b: "bishop", n: "knight" }[p.sac.piece.toLowerCase()] || "pawn";
    return { piece: t("piece." + nm), "piece:acc": pieceForm(nm, "acc"), n: tn("pts", p.sac.points) }; })())}</p>`;
  if (p.cls === "great") body += `<p>${t("review.great_body")}</p>`;
  if (p.cls === "book") body += `<p>${t("review.book_body")}</p>`;
  if (p.cls === "miss") body += `<p>${t("review.miss_body")}</p>`;
  if (BAD.has(p.cls)) {
    if (p.mine && p.pz) body += `<span class="tbadge" style="background:${THEMES[p.pz.theme].color}">${esc(t("theme." + p.pz.theme))}</span><p>${coachText(p.pz)}</p>`;
  }
  const nx = g.plies[R.k];
  if (!p.mine && (p.cls === "mistake" || p.cls === "blunder") && nx && nx.mine)
    body += `<p>${nx.cls === "best" || nx.cls === "excellent" || nx.cls === "great" ? t("review.punished", { san: "<b>" + esc(nx.san) + "</b>" }) : t("review.can_punish")}</p>`;
  const z = puzzleById[pzId(g, R.k - 1)], st = P0(gameFen(g, R.k)).status();
  const chip = st && st.reason === "checkmate" ? `<span class="chip ${st.result === "1-0" ? "w" : "b"}">${st.result}</span>` : evChip(p.evA);
  const showExplain = R.explain !== null ? R.explain : BAD.has(p.cls);
  const bestLine = (R.showBest && p.bestSan && p.best !== p.uci) ? `<p class="best-line">${t("review.best_was", { san: "<b>" + esc(p.bestSan) + "</b>" })}</p>` : "";
  const card = `<div class="rcard"><div class="head">${ic(p.cls)}<span class="t">${who}<b>${esc(p.san)}</b> ${t("review.is")} ${clsVerdict(p.cls)}</span>${chip}</div><div class="cbody">${showExplain ? body : ""}${bestLine}</div></div>`;
  const noBest = false;                      // the button is a switch for all moves, so it is always available
  const btnRow = `<div class="rcard-actions">` +
    `<button class="rcard-btn${showExplain ? " on" : ""}" data-act="explain" title="${t("review.explain")}"><svg viewBox="0 0 24 24"><path d="M9 21h6v-2H9v2zm3-19C7.48 2 4 5.48 4 10c0 2.76 1.38 5.2 3.5 6.67V18c0 .55.45 1 1 1h7c.55 0 1-.45 1-1v-1.33c2.12-1.47 3.5-3.91 3.5-6.67 0-4.52-3.48-8-8-8zm2.85 13.1-.85.6V17h-4v-1.3l-.85-.6A5.99 5.99 0 0 1 6 10c0-3.31 2.69-6 6-6s6 2.69 6 6c0 1.93-.92 3.65-2.15 4.7z"/></svg><span>${t("review.explain")}</span></button>` +
    `<button class="rcard-btn${R.showBest ? " on" : ""}" data-act="best" title="${t("review.best_btn")}"${noBest ? " disabled" : ""}><svg viewBox="0 0 24 24"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm3.3 14.5L12 14.4l-3.3 2.1.8-3.8-2.9-2.6 3.9-.4 1.5-3.6 1.5 3.6 3.9.4-2.9 2.6.8 3.8z"/></svg><span>${t("review.best_btn")}</span></button>` +
    `<button class="rcard-btn green" data-act="next" title="${t("review.next")}"><svg viewBox="0 0 24 24"><path d="M12 4l-1.41 1.41L16.17 11H4v2h12.17l-5.58 5.59L12 20l8-8z"/></svg><span>${t("review.next")}</span></button>` +
    `</div>`;
  const secActions = `<div class="sec-actions">${z ? `<button class="sec-btn" data-act="retry">↻ ${t("review.retry")}</button>` : ""}<button class="sec-btn" data-act="key-prev" title="${t("review.key_prev")}">◀ ${t("review.key")}</button><button class="sec-btn" data-act="key-next" title="${t("review.key_next")}">${t("review.key")} ▶</button></div>`;
  return card + btnRow +
    `<div class="elines" id="elines">${linesHTML(gameFen(g, R.k), 2)}</div><div class="mwrap" id="mwrap">${moveList(g, R.k)}</div>` + graph(g, R.k) + secActions;
}
// Update the running review's progress numbers in place. Returns false when the panel is not on screen (then the caller redraws it).
function updateJobPanel() {
  const j = R.job, txt = $("jobTxt"), bar = $("jobBar");
  if (!j || !txt || !bar || !$("jobPct")) return false;
  const [i, n] = j.progress, pct = n ? Math.round((100 * i) / n) : 0, mist = j.stage === "mistakes";
  txt.textContent = mist ? t("job.mistakes") : t("job.moves", { i, n });
  $("jobPct").textContent = (mist ? 100 : pct) + "%";
  bar.style.width = (mist ? 100 : pct) + "%";
  const s1 = $("jobS1"), s2 = $("jobS2");
  if (s1) { s1.className = i > 0 ? "ok" : ""; s1.textContent = (i > 0 ? "✓" : "○") + " " + t("job.step1"); }
  if (s2) { s2.className = mist ? "ok" : ""; s2.textContent = (mist ? "✓" : "○") + " " + t("job.step2"); }
  const el = $("jobSecs"); if (el) el.textContent = t("job.elapsed", { s: Math.max(0, Math.round((performance.now() - j.t0) / 1000)) });
  return true;
}
function unreviewedPanel(g) {
  const m = g.meta || {}, r = resultFor(g);
  if (R.job) {
    const [i, n] = R.job.progress, pct = n ? Math.round((100 * i) / n) : 0, mist = R.job.stage === "mistakes";
    const secs = Math.max(0, Math.round((performance.now() - R.job.t0) / 1000));
    return coach(`<div class="head"><span class="t"><b>${t("job.title")}</b></span></div><p>${t("job.sub", { engine: esc(API.engine || "Stockfish") })}</p>`) +
      `<div class="prog"><div class="big"><span id="jobTxt">${mist ? t("job.mistakes") : t("job.moves", { i, n })}</span><span id="jobPct">${mist ? 100 : pct}%</span></div>` +
      `<div class="pbar"><i id="jobBar" style="width:${mist ? 100 : pct}%"></i></div>` +
      `<div class="steps"><div id="jobS1" class="${i > 0 ? "ok" : ""}">${i > 0 ? "✓" : "○"} ${t("job.step1")}</div><div id="jobS2" class="${mist ? "ok" : ""}">${mist ? "✓" : "○"} ${t("job.step2")}</div><div>○ ${t("job.step3")}</div></div>` +
      `<div class="small muted" id="jobSecs">${t("job.elapsed", { s: secs })}</div></div>` + `<div class="mwrap" id="mwrap">${moveList(g, R.k)}</div>`;
  }
  return coach(`<div class="head"><span class="t"><b>${t(r === "W" ? "res.won" : r === "L" ? "res.lost" : "res.draw")}</b> ${esc(howEnded(g.termination))}</span></div>` +
      `<p>${esc(m.opening || "")}${m.opening ? " · " : ""}${tn("moves_n", Math.ceil(g.plies.length / 2))}</p><p>${t("game.not_reviewed")}</p>`) +
    `<div class="mwrap" id="mwrap">${moveList(g, R.k)}</div>`;
}
function accClass(a) { return a == null ? "good" : a >= 90 ? "best" : a >= 80 ? "excellent" : a >= 70 ? "good" : a >= 60 ? "inaccuracy" : a >= 50 ? "mistake" : "blunder"; }
// The opponent's chess.com picture is fetched once (server-side, remembered) and swapped in when it arrives.
async function ensureAvatar(name) {
  const key = String(name || "").toLowerCase();
  LIB.avatars = LIB.avatars || {};
  if (!key || key in LIB.avatars || !API.on) return;
  LIB.avatars[key] = "";                                     // asked: never twice in flight
  try {
    const j = await api("/api/avatar?u=" + encodeURIComponent(key));
    if (!j.avatar) { delete LIB.avatars[key]; return; }
    LIB.avatars[key] = j.avatar;
    document.querySelectorAll('.sum-av[data-av="' + key + '"]:not(.me)').forEach((el) => { el.style.backgroundImage = `url(${j.avatar})`; el.classList.remove("ph"); el.textContent = ""; });
  } catch (e) { delete LIB.avatars[key]; }
}
function summaryPanel(g) {
  if (!g.adv) prepareGame(g);
  const myWhite = !!g.myWhite;
  const myName = myWhite ? g.white : g.black;
  const oppName = !myWhite ? g.white : g.black;
  const myAcc = myWhite ? g.accW : g.accB;
  const oppAcc = !myWhite ? g.accW : g.accB;
  const myCounts = myWhite ? g.counts.w : g.counts.b;
  const oppCounts = !myWhite ? g.counts.w : g.counts.b;

  // a) coach speech line
  let h = coach(`<p class="sum-coach-txt">${t("sum.lets_review")}</p>`);

  // b) evaluation graph full width, height about 96px, rounded 8px
  h += `<div class="sum-graph-wrap">${graph(g, null)}</div>`;

  // c) players: names, profile pictures (yours has a green frame), then the accuracy boxes - all on the shared 4-column grid
  const prof = (LIB.config && LIB.config.profile) || {};
  const avatarOf = (name, mine) => {
    const url = mine ? prof.avatar : (LIB.avatars || {})[String(name).toLowerCase()];
    return `<span class="sum-av${mine ? " me" : ""}${url ? "" : " ph"}" data-av="${esc(String(name).toLowerCase())}"${url ? ` style="background-image:url(${esc(url)})"` : ""}>${url ? "" : esc((name || "?")[0].toUpperCase())}</span>`;
  };
  h += `<div class="sum-grid sum-acc-grid">` +
    `<span></span><span class="sum-pname" title="${esc(myName)}">${esc(myName)}</span><span></span><span class="sum-pname" title="${esc(oppName)}">${esc(oppName)}</span>` +
    `<span class="sum-lbl">${t("players")}</span><span class="sum-acc-cell">${avatarOf(myName, true)}</span><span></span><span class="sum-acc-cell">${avatarOf(oppName, false)}</span>` +
    `<span class="sum-lbl">${t("accuracy")}</span>` +
    `<span class="sum-acc-cell"><span class="sum-accbox ${myWhite ? "w" : "b"}"><span class="count" data-to="${myAcc != null ? myAcc.toFixed(1) : ""}">${myAcc != null ? myAcc.toFixed(1) : "–"}</span></span></span><span></span>` +
    `<span class="sum-acc-cell"><span class="sum-accbox ${!myWhite ? "w" : "b"}"><span class="count" data-to="${oppAcc != null ? oppAcc.toFixed(1) : ""}">${oppAcc != null ? oppAcc.toFixed(1) : "–"}</span></span></span>` +
  `</div>`;
  ensureAvatar(oppName);

  // d) class table: all 10 rows, 4-col grid: label | my | icon | opp; 16px row gaps; 0s dimmed
  h += `<div class="sum-grid sum-ctable">`;
  CLS_ORDER.forEach((k) => {
    const myC = myCounts[k] || 0;
    const oppC = oppCounts[k] || 0;
    h += `<div class="sum-crow">` +
      `<span class="sum-clbl">${clsLabel(k)}</span>` +
      `<span class="sum-ccnt my${myC === 0 ? " zero" : ""}" style="color:${CLS[k].color}">${myC}</span>` +
      `<span class="sum-cic">${ic(k)}</span>` +
      `<span class="sum-ccnt opp${oppC === 0 ? " zero" : ""}" style="color:${CLS[k].color}">${oppC}</span>` +
    `</div>`;
  });
  h += `</div>`;

  // e) thin divider + game rating row
  const myRating = gameRating(myAcc);
  const oppRating = gameRating(oppAcc);
  h += `<div class="sum-div"></div>`;
  h += `<div class="sum-grid sum-rating-grid">` +
    `<span class="sum-rating-lbl">${t("rating.title")}</span>` +
    `<span class="sum-rating-val my"><span class="sum-rbox ${myWhite ? "w" : "b"}" title="${t("rating.tip")}">${myRating != null ? myRating : "–"}</span></span>` +
    `<span class="sum-rating-sp"></span>` +
    `<span class="sum-rating-val opp"><span class="sum-rbox ${!myWhite ? "w" : "b"}" title="${t("rating.tip")}">${oppRating != null ? oppRating : "–"}</span></span>` +
  `</div>`;

  // f) thin divider + advanced stats
  h += `<div class="sum-div"></div>`;
  h += `<div class="sum-adv-title">${t("adv.title")}</div>`;
  const advCell = (val) => {
    if (val == null) return `<span class="sum-adv-dash">–</span>`;
    const c = dropClass(val);
    return `<span class="ic sum-adv-ic" style="background:${CLS[c].color}" title="${t("adv.avg_loss", { d: val.toFixed(1) })}">${ICONS[c]}</span>`;
  };
  const advCats = [
    { id: "open", k: "adv.opening" },
    { id: "tactics", k: "adv.tactics" },
    { id: "strategy", k: "adv.strategy" },
    { id: "end", k: "adv.endgame" },
  ];
  h += `<div class="sum-grid sum-adv-grid">`;
  advCats.forEach((cat) => {
    const vMy = g.adv && g.adv[cat.id] ? g.adv[cat.id][myWhite ? "w" : "b"] : null;
    const vOpp = g.adv && g.adv[cat.id] ? g.adv[cat.id][!myWhite ? "w" : "b"] : null;
    h += `<div class="sum-adv-row">` +
      `<span class="sum-adv-lbl">${t(cat.k)}</span>` +
      `<span class="sum-adv-cell my">${advCell(vMy)}</span>` +
      `<span class="sum-adv-sp"></span>` +
      `<span class="sum-adv-cell opp">${advCell(vOpp)}</span>` +
    `</div>`;
  });
  h += `</div>`;

  // g) secondary buttons
  const n = puzzles.filter((z) => z.g === g).length;
  h += `<div class="sum-btns">` +
    `<button class="btn sum-sec-btn" data-act="guess">◎ ${t("guess.btn")}</button>` +
    (n ? `<button class="btn sum-sec-btn" data-act="practice-game">${tn("practise_n", n)}</button>` : "") +
  `</div>`;

  return h;
}
function countUp() {
  document.querySelectorAll(".count[data-to]").forEach((el) => {
    const to = parseFloat(el.dataset.to); if (isNaN(to) || el._counted === to) return;     // count each number up once, not on every re-render
    el._counted = to;
    const t0 = performance.now(), dur = 900;
    const f = (now) => { const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3); el.textContent = (to * e).toFixed(1); if (k < 1) requestAnimationFrame(f); };
    requestAnimationFrame(f);
  });
}

// ------------------------------------------------------------------ explore (your own moves during a review)
function onExploreMove(uci, m, dropped) {
  stopAuto();
  const g = R.g, fen = currentFen(), pos = P0(fen), san = pos.san(m), next = pos.play(m);
  if (App.mode === "review" && R.k < g.plies.length && g.plies[R.k].uci === uci) { R.k++; showReview(dropped ? null : motion(pos, m), moveSound(pos, m)); return; }
  if (!X.on) { X.on = true; X.baseK = R.k; X.line = []; X.i = 0; }
  X.line = X.line.slice(0, X.i).concat([{ uci, san, fen: next.fen() }]); X.i++;
  showExplore(dropped ? null : motion(pos, m), moveSound(pos, m));
}
function exploreEval() { const fen = currentFen(), tp = liveTop(fen); if (tp) setEval(tp.cp, tp.mate, Board.flip, false); }
function exploreCls() {
  if (!X.i) return null;
  const g = R.g, before = X.i > 1 ? X.line[X.i - 2].fen : gameFen(g, X.baseK), after = X.line[X.i - 1].fen, tb = liveTop(before), ta = liveTop(after);
  const evB = tb ? tb.cp : X.i === 1 && !g.unreviewed ? (X.baseK < g.plies.length ? g.plies[X.baseK].ev : g.finalEv) : null;
  if (evB == null || !ta) return null;
  const rb = Live.cache.get(before), u = X.line[X.i - 1].uci;
  return judge({ fen: before, uci: u, best: rb && rb.lines[0] ? rb.lines[0].pv[0] : null, w: P0(before).white, ev: evB, evA: ta.cp,
    ev2: rb && rb.lines[1] ? rb.lines[1].cp : null }).cls;
}
function showExplore(mot, snd) {
  App.mode = "explore"; X.on = true;
  const g = R.g, fen = currentFen(), hl = {}; let bdg = null;
  if (X.i) { const u = X.line[X.i - 1].uci, c = exploreCls(); hl[u.slice(0, 2)] = [c ? "tint:" + CLS[c].color : "last"]; hl[u.slice(2, 4)] = hl[u.slice(0, 2)]; if (c) bdg = badge(c, u.slice(2, 4)); }
  Board.setInteractive({ pos: P0(fen), onMove: onExploreMove });
  Board.render(Object.assign({ fen, flip: flipFor(g), hl, badge: bdg }, mot || {}));
  const tp = liveTop(fen);
  if (tp) setEval(tp.cp, tp.mate, flipFor(g), false); else if (!X.i && !g.unreviewed) setEval(X.baseK < g.plies.length ? g.plies[X.baseK].ev : g.finalEv, null, flipFor(g), false);
  gamePlates(g, X.baseK, flipFor(g), P0(fen).white);
  if (snd) Sound.play(snd);
  renderPanel(); requestLive(fen, onLive);
}
function explorePanel() {
  const g = R.g, base = gameFen(g, X.baseK), c = exploreCls(), last = X.i ? X.line[X.i - 1] : null;
  const chips = X.line.map((m, i) => { const pos = P0(i ? X.line[i - 1].fen : base); const num = pos.white ? pos.full + ". " : i === 0 ? pos.full + "… " : "";
    return `<span data-xi="${i + 1}" class="${i + 1 === X.i ? "cur" : ""}">${esc(num + m.san)}</span>`; }).join("");
  const head = last ? (c ? `${ic(c)}<span class="t"><b>${esc(last.san)}</b> ${t("review.is")} ${clsVerdict(c)}</span>` : `<span class="t"><b>${esc(last.san)}</b>: ${t("explore.checking")}</span>`) : `<span class="t"><b>${t("explore.title")}</b></span>`;
  const tp = liveTop(currentFen());
  return coach(`<div class="head">${head}${tp ? evChip(tp.cp, tp.mate) : ""}</div><p>${t(API.on ? "explore.sub" : "explore.sub_off", { n: P0(base).full })}</p>`) +
    `<div class="line">${chips || `<span class="muted" style="background:none;cursor:default">${t("explore.empty")}</span>`}</div>` +
    `<div class="elines" id="elines">${linesHTML(currentFen())}</div>` + (g.unreviewed ? "" : graph(g, X.baseK));
}
function exitExplore() { X.on = false; R.k = X.baseK; showReview(null, null); }
function stepExplore(d) {
  const k = clamp(X.i + d, 0, X.line.length); if (k === X.i) { if (d < 0 && X.i === 0) exitExplore(); return; }
  const fenAt = (i) => (i ? X.line[i - 1].fen : gameFen(R.g, X.baseK));
  let mot = null, snd = "move";
  if (k === X.i + 1) { const pos = P0(fenAt(X.i)), m = pos.find(X.line[X.i].uci); mot = motion(pos, m); snd = moveSound(pos, m); }
  else if (k === X.i - 1) { const pos = P0(fenAt(k)), m = pos.find(X.line[k].uci); mot = motion(pos, m, true); }
  X.i = k; showExplore(mot, snd);
}

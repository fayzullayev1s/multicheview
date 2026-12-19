// ================================================================== play vs Stockfish, with live move feedback
const TCS = { none: null, "1+0": [60, 0], "3+2": [180, 2], "5+0": [300, 0], "10+0": [600, 0], "15+10": [900, 10], "30+0": [1800, 0] };
// Levels 10-13 were added between the old 9 and "full strength": a saved old level 10 meant full strength, which is now level 14
if (!store.get("playLevelV2", false)) { if (store.get("playLevel", 3) >= 10) store.set("playLevel", 14); store.set("playLevelV2", true); }
const PL = { state: "setup", color: store.get("playColor", "white"), level: store.get("playLevel", 3), tc: store.get("playTc", "10+0"),
  pos: null, moves: [], keys: [], evals: [], myWhite: true, flipView: false, premove: null, clock: null, inc: 0, last: 0, timer: null,
  thinking: false, result: null, reason: null, job: null, submitted: false, reviewGameId: null, gen: 0 };
const myName = () => (LIB.history && LIB.history.user) || store.get("username", "") || t("you_name");
// the levels come with English labels; on screen they speak the app's language (the bot's name in saved games stays as it is)
const lvName = (lv) => { const m = /^Level (\d+)$/.exec(lv.name || ""); return m ? t("play.level", { n: m[1] }) : lv.name || ""; };
const lvElo = (lv) => {
  const e = lv.elo || "", m = /^about (\d+)( \(top of the scale\))?$/.exec(e);
  if (m) return t("play.elo", { n: m[1] }) + (m[2] ? " (" + t("play.elo_top") + ")" : "");
  return e === "full strength" ? t("play.elo_full") : /^maximum/.test(e) ? t("play.elo_max") : e;
};
const botName = () => "Stockfish " + ((API.levels[PL.level - 1] || {}).name || "Level " + PL.level);
function startGame() {
  PL.myWhite = PL.color === "random" ? Math.random() < 0.5 : PL.color === "white";
  const tc = TCS[PL.tc];
  Object.assign(PL, { pos: new Position(), moves: [], keys: [], evals: [], clock: tc ? { w: tc[0], b: tc[0] } : null, inc: tc ? tc[1] : 0, state: "playing",
    result: null, reason: null, thinking: false, submitted: false, reviewGameId: null, premove: null, gen: PL.gen + 1 });
  PL.keys.push(PL.pos.key());
  App.mode = "play"; Sound.play("start"); evaluatePly(0); showPlay(); startClock();
  if (!PL.myWhite) botTurn();
}
// ---- live feedback: evaluate every position as it appears, classify each move when both sides of it are known
function fenAtPly(i) { return i === 0 ? Chess.START : PL.moves[i - 1].fen; }
async function evaluatePly(i) {
  if (!API.on || !(Settings.liveFeedback || Settings.playEval)) return;
  const gen = PL.gen, fen = fenAtPly(i);
  try {
    const r = await analyseFen(fen, 350, 2);
    if (gen !== PL.gen) return;
    const st = P0(fen).status(), l = r.lines[0], l2 = r.lines[1];
    const cp = l ? (l.mate != null ? (l.mate > 0 ? 1000 : -1000) : l.cp) : st ? (st.result === "1-0" ? 1000 : st.result === "0-1" ? -1000 : 0) : 0;
    PL.evals[i] = { cp, mate: l ? l.mate : null, best: l ? l.pv[0] : null, ev2: l2 ? (l2.mate != null ? (l2.mate > 0 ? 1000 : -1000) : l2.cp) : null };
    classifyPlayed(i); classifyPlayed(i + 1);
    if (i === PL.moves.length) refreshPlayFeedback();
  } catch (e) { /* engine busy: feedback for this move is skipped */ }
}
function classifyPlayed(i) {                    // move i-1 goes from position i-1 to position i
  const m = PL.moves[i - 1], a = PL.evals[i - 1], b = PL.evals[i];
  if (!m || !a || !b || m.cls) return;
  const prev = PL.moves[i - 2], s = m.w ? 1 : -1;
  const j = judge({ fen: fenAtPly(i - 1), uci: m.uci, best: a.best, w: m.w, ev: a.cp, evA: b.cp, ev2: a.ev2,
    prevDrop: prev && prev.drop != null ? prev.drop : 0, prevWinBefore: prev && PL.evals[i - 2] ? winPct(s * PL.evals[i - 2].cp) : 50 });
  m.cls = j.cls; m.drop = j.drop;
  if (j.cls === "brilliant" && i === PL.moves.length && Settings.liveFeedback) Sound.play("brilliant", 0.8);
}
function refreshPlayFeedback() {
  if (App.mode !== "play") return;
  const last = PL.moves[PL.moves.length - 1], flip = !PL.myWhite !== PL.flipView, ev = PL.evals[PL.moves.length];
  if (Settings.playEval && ev) setEval(ev.cp, ev.mate, flip, false);
  if (last && last.cls && Settings.liveFeedback) { if (Board.busy) Board.setBadge(badge(last.cls, last.uci.slice(2, 4))); else return showPlay(null); }
  const box = $("livefb"); if (box) morphOuter(box, liveFbHTML());
  const ml = $("playMoves"); if (ml) morphOuter(ml, playMovesHTML());
}
function startClock() { stopClock(); if (!PL.clock) return; PL.last = performance.now(); PL.timer = setInterval(tickClock, 100); }
function stopClock() { if (PL.timer) { clearInterval(PL.timer); PL.timer = null; } }
function tickClock() {
  const now = performance.now(), dt = (now - PL.last) / 1000; PL.last = now;
  if (PL.state !== "playing" || App.route !== "play" || !PL.moves.length) return;     // clocks start after the first move; paused off-screen
  const side = PL.pos.white ? "w" : "b", before = PL.clock[side];
  PL.clock[side] = Math.max(0, before - dt);
  if (side === (PL.myWhite ? "w" : "b") && PL.clock[side] < 10 && Math.ceil(before) !== Math.ceil(PL.clock[side])) Sound.play("tick", 0.7);
  if (PL.clock[side] <= 0) { endGame(side === "w" ? "0-1" : "1-0", "time"); return; }
  playPlates();
}
function playPlates() {
  const me = { white: PL.myWhite, name: myName(), you: true, clock: PL.clock ? PL.clock[PL.myWhite ? "w" : "b"] : null, active: PL.state === "playing" && PL.pos.white === PL.myWhite };
  const bot = { white: !PL.myWhite, name: botName(), clock: PL.clock ? PL.clock[PL.myWhite ? "b" : "w"] : null, active: PL.state === "playing" && PL.pos.white !== PL.myWhite, thinking: PL.thinking };
  if (PL.flipView) setPlates(me, bot); else setPlates(bot, me);
}
function showPlay(mot, snd) {
  App.mode = "play";
  const fen = PL.pos ? PL.pos.fen() : Chess.START, hl = {}, last = PL.moves[PL.moves.length - 1];
  let bdg = null;
  if (last) {
    const tint = last.cls && Settings.liveFeedback ? "tint:" + CLS[last.cls].color : "last";
    hl[last.uci.slice(0, 2)] = [tint]; hl[last.uci.slice(2, 4)] = [tint];
    if (last.cls && Settings.liveFeedback) bdg = badge(last.cls, last.uci.slice(2, 4));
  }
  if (PL.premove) { hl[PL.premove.slice(0, 2)] = ["pre"]; hl[PL.premove.slice(2, 4)] = ["pre"]; }
  const playing = PL.state === "playing", mine = playing && !PL.thinking && PL.pos.white === PL.myWhite;
  Board.setInteractive(mine ? { pos: PL.pos, onMove: (u, m, dropped) => playMove(m, dropped, false) }
    : playing && API.on && (Settings.premoves !== false) ? { premove: true, white: PL.myWhite, pos: PL.pos, hasPremove: !!PL.premove,
        onMove: (u) => { PL.premove = u; Sound.play("premove"); showPlay(); },
        onCancel: () => { PL.premove = null; showPlay(); } }
    : null);
  const flip = !PL.myWhite !== PL.flipView, ev = PL.evals[PL.moves.length];
  Board.render(Object.assign({ fen, flip, hl, badge: bdg }, mot || {}));
  if (Settings.playEval && PL.pos && ev) setEval(ev.cp, ev.mate, flip, false); else setEval(0, null, flip, !Settings.playEval || !PL.pos);
  if (PL.pos) playPlates(); else setPlates({ white: false, name: botName() }, { white: true, name: myName(), you: true });
  if (snd) Sound.play(snd);
  renderPanel();
}
function playMove(m, dropped, byBot) {
  const pos = PL.pos, san = pos.san(m), next = pos.play(m), mover = pos.white ? "w" : "b";
  if (PL.clock && PL.moves.length >= 1) PL.clock[mover] += PL.inc;
  PL.moves.push({ uci: pos.uci(m), san, fen: next.fen(), w: pos.white, clk: PL.clock ? Math.round(PL.clock[mover] * 10) / 10 : null });
  PL.pos = next; PL.keys.push(next.key());
  evaluatePly(PL.moves.length);
  showPlay(motion(pos, m, false, dropped), moveSound(pos, m));
  const st = next.status();
  if (st) return endGame(st.result, st.reason);
  if (PL.keys.filter((k) => k === next.key()).length >= 3) return endGame("1/2-1/2", "repetition");
  if (byBot && PL.premove) {                   // fire the queued premove right away if it's still legal
    const u = PL.premove; PL.premove = null;
    const pm = PL.pos.find(u) || PL.pos.find(u.slice(0, 4) + "q");
    if (pm) setTimeout(() => { if (PL.state === "playing" && PL.pos.white === PL.myWhite && !PL.thinking) playMove(pm, false, false); }, 60);
    else showPlay();
    return;
  }
  if (!byBot) botTurn();
}
async function botTurn() {
  if (!API.on) return;
  PL.thinking = true; playPlates(); const fen = PL.pos.fen(), t0 = performance.now(), gen = PL.gen;
  let uci = null;
  try { uci = (await api("/api/bot", { fen, level: PL.level })).uci; } catch (e) { toast(t("err.bot", { e: esc(e.message) })); }
  const wait = Math.max(0, 250 + Math.random() * 650 - (performance.now() - t0));
  await sleep(PL.clock ? Math.min(wait, 300) : wait);
  if (gen !== PL.gen || PL.state !== "playing" || PL.pos.fen() !== fen) return;
  PL.thinking = false;
  const m = uci && PL.pos.find(uci); if (m) playMove(m, false, true); else showPlay();
}
function endGame(result, reason) {
  PL.state = "over"; PL.result = result; PL.reason = reason; PL.thinking = false; PL.premove = null; stopClock();
  setTimeout(() => Sound.play("end"), 200); showPlay();
  setTimeout(() => Effects.gameEnd(result, PL.myWhite, PL.pos), 260);          // board effects: king glow / tip-over, win celebration
}
function termination() {
  const r = PL.result, meWon = (r === "1-0") === PL.myWhite && r !== "1/2-1/2", winner = r === "1/2-1/2" ? null : meWon ? myName() : botName();
  return winner ? `${winner} won by ${PL.reason}` : `Game drawn by ${PL.reason}`;
}
function takeback() {
  if (PL.state !== "playing" || PL.thinking || PL.clock) return;
  let n = PL.pos.white === PL.myWhite ? 2 : 1; n = Math.min(n, PL.moves.length); if (!n) return;
  PL.moves.splice(-n); PL.keys.splice(-n); PL.evals.length = PL.moves.length + 1; PL.premove = null; PL.gen++;
  PL.pos = new Position(PL.moves.length ? PL.moves[PL.moves.length - 1].fen : Chess.START);
  evaluatePly(PL.moves.length); showPlay(null, "move");
  if (PL.pos.white !== PL.myWhite) botTurn();
}
async function submitReview() {
  if (!API.on || PL.submitted || !PL.moves.length) return;
  PL.submitted = true; renderPanel();
  const tc = TCS[PL.tc];
  try {
    const j = await api("/api/review", { white: PL.myWhite ? myName() : botName(), black: PL.myWhite ? botName() : myName(), me: myName(), result: PL.result,
      termination: termination(), timeControl: tc ? tc[0] + (tc[1] ? "+" + tc[1] : "") : "", moves: PL.moves.map((m) => m.uci), clocks: PL.moves.map((m) => m.clk), level: PL.level });
    pollPlayJob(j.job, PL.moves.length);
  } catch (e) { PL.submitted = false; toast(t("err.review", { e: esc(e.message) })); renderPanel(); }
}
async function pollPlayJob(id, n) {
  PL.job = { id, progress: [0, n] };
  for (;;) {
    await sleep(600);
    let j; try { j = await api("/api/job?id=" + id); } catch (e) { continue; }
    PL.job.progress = j.progress || PL.job.progress; PL.job.stage = j.stage;
    if (j.done) {
      PL.job = null;
      if (j.error) { toast(t("err.review", { e: esc(j.error) })); renderPanel(); return; }
      const g = prepareGame(j.game); LIB.reviews[g.id] = g; PL.reviewGameId = g.id; rebuildPuzzles();
      if (LIB.history) LIB.history.stale = true;
      Sound.play("notify");
      toast(t("play.review_ready"), [[t("play.open_review"), () => { hideToast(); openGame(g.id); }]]);
      renderPanel(); return;
    }
    if (App.route === "play") renderPanel();
  }
}
function liveFbHTML() {
  const last = PL.moves[PL.moves.length - 1];
  if (!Settings.liveFeedback || !last) return '<div id="livefb"></div>';
  const mine = last.w === PL.myWhite, ev = PL.evals[PL.moves.length];
  if (!last.cls) return `<div class="livefb" id="livefb"><span class="spinner"></span><span class="t">${t("play.judging", { san: "<b>" + esc(last.san) + "</b>" })}</span></div>`;
  return `<div class="livefb" id="livefb">${ic(last.cls)}<span class="t">${mine ? "" : t("review.opp_prefix")}<b>${esc(last.san)}</b> ${t("review.is")} ${clsVerdict(last.cls)}</span>${ev ? evChip(ev.cp, ev.mate) : ""}</div>`;
}
// Settings > Interface > Show post-game feedback: the coach's short recap of your moves once the game is over
function postGameHTML() {
  const mine = PL.moves.filter((m) => m.w === PL.myWhite && m.cls);
  if (!mine.length) return "";
  const n = (c) => mine.filter((m) => c.includes(m.cls)).length;
  const groups = [["brilliant", ["brilliant"]], ["great", ["great"]], ["best", ["best", "excellent", "good", "book"]], ["inaccuracy", ["inaccuracy"]], ["mistake", ["mistake"]], ["blunder", ["blunder", "miss"]]];
  const chips = groups.map(([k, c]) => [k, n(c)]).filter(([, v]) => v).map(([k, v]) => `<span class="pg-chip">${ic(k, true)}<b>${v}</b> ${t("pg." + k)}</span>`).join("");
  const bad = n(["mistake", "blunder", "miss"]);
  return `<div class="pg"><div class="pg-h">${t("pg.title")}</div><div class="pg-chips">${chips}</div><p>${t(bad ? "pg.tip_bad" : "pg.tip_good")}</p></div>`;
}
function playMovesHTML() {
  let h = '<div class="moves" id="playMoves">';
  for (let i = 0; i < PL.moves.length; i += 2) {
    h += `<div class="n">${i / 2 + 1}.</div>`;
    [i, i + 1].forEach((j) => { const m = PL.moves[j];
      h += m ? `<div><span class="mv"${m.cls && Settings.liveFeedback && (BAD.has(m.cls) || m.cls === "brilliant" || m.cls === "great") ? ` style="color:${CLS[m.cls].color}"` : ""}>${m.cls && Settings.liveFeedback && NOTABLE.has(m.cls) ? ic(m.cls, true) : ""}${figSan(m)}</span></div>` : "<div></div>"; });
  }
  return h + "</div>";
}
function playPanel() {
  if (!API.on) return coach(`<div class="head"><span class="t"><b>${t("play.title")}</b></span></div><p>${t("play.needs_app")}</p>`);
  const lv = API.levels[PL.level - 1] || { name: "Level " + PL.level, elo: "" };
  if (PL.state === "setup") {
    return coach(`<div class="head"><span class="t"><b>${t("play.new")}</b></span></div><p>${t("play.new_sub")}</p>`) +
      `<div class="lvl"><div class="lv"><span class="small muted">${t("play.strength")}</span><span><b>${esc(lvName(lv))}</b> <span class="small muted">${esc(lvElo(lv))}</span></span></div><input type="range" min="1" max="${API.levels.length || 10}" value="${PL.level}" data-pl="level"></div>` +
      `<div><div class="flabel">${t("play.i_play")}</div><div class="seg">` + ["white", "random", "black"].map((c) => `<button class="btn${PL.color === c ? " on" : ""}" data-pl-color="${c}">${plColorIcon(c)}${t("color." + c)}</button>`).join("") + "</div></div>" +
      `<div><div class="flabel">${t("play.time")}</div><div class="seg grid4">` + Object.keys(TCS).map((k) => `<button class="btn sm${PL.tc === k ? " on" : ""}" data-pl-tc="${k}">${k === "none" ? t("play.no_clock") : k}</button>`).join("") + "</div></div>" +
      `<div class="setrow"><div><div class="k">${t("set.live_feedback")}</div><div class="d">${t("set.live_feedback_d")}</div></div><label class="sw2"><input type="checkbox" data-set="liveFeedback"${Settings.liveFeedback ? " checked" : ""}><span></span></label></div>` +
      `<div class="setrow"><div><div class="k">${t("set.play_eval")}</div></div><label class="sw2"><input type="checkbox" data-set="playEval"${Settings.playEval ? " checked" : ""}><span></span></label></div>`;
  }
  let h = "";
  if (PL.state === "playing") {
    const my = PL.pos.white === PL.myWhite;
    h += coach(`<div class="head"><span class="t"><b>${t("play.vs", { bot: esc(botName()) })}</b> <span class="small muted">${esc(lvElo(lv))}</span></span></div><p>${PL.premove ? t("play.premove", { m: `<b>${PL.premove.slice(0, 2)}→${PL.premove.slice(2, 4)}</b>` }) : PL.thinking ? t("play.thinking") : my ? (PL.pos.inCheck() ? t("play.in_check") : t("play.your_move")) : t("play.waiting")}</p>`);
    h += liveFbHTML();
    h += `<div class="actions"><button class="btn" data-act="takeback" ${PL.clock ? `disabled title="${t("play.takeback_off")}"` : ""}>${li("undo")}${t("play.takeback")}</button><button class="btn" data-act="resign">${li("flag")}${t("play.resign")}</button></div>`;
  } else {
    const r = PL.result, meWon = r !== "1/2-1/2" && (r === "1-0") === PL.myWhite;
    h += coach(`<div class="head"><span class="t"><b>${t(r === "1/2-1/2" ? "res.draw" : meWon ? "res.won" : "res.lost")}</b> ${t("end." + PL.reason)}</span></div><p>${t("play.over_sub", { n: Math.ceil(PL.moves.length / 2), bot: esc(botName()) })}</p>`);
    h += liveFbHTML();
    if (Settings.postGame !== false) h += postGameHTML();
    if (PL.job) { const [i, n] = PL.job.progress; h += `<div class="prog"><div class="big"><span>${PL.job.stage === "mistakes" ? t("job.mistakes") : t("job.moves", { i, n })}</span></div><div class="pbar"><i style="width:${n ? (100 * i) / n : 0}%"></i></div></div>`; }
    h += `<div class="actions"><button class="btn" data-act="rematch">${t("play.rematch")}</button><button class="btn" data-act="newgame">${t("play.newgame")}</button></div>`;
  }
  return h + `<div class="mwrap" id="mwrap">${playMovesHTML()}</div>`;
}

// White / Random / Black: the king drawn as a picture (the ♔ ♚ ⚀ characters came out tiny in the macOS font); Random is half of each
function plColorIcon(c) {
  const k = (ch, cls = "") => `<i class="${cls}" style="background-image:url(${PIECES[ch]})"></i>`;
  return `<span class="pl-ic">${c === "white" ? k("K") : c === "black" ? k("k") : k("K", "lh") + k("k", "rh")}</span>`;
}

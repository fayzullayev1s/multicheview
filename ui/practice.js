// ================================================================== mistake themes, practice set, guess-the-move, retry
const THEMES = {
  ignored_threat:  { color: "#c8412f" }, hung_piece: { color: "#e2493d" }, fell_for_tactic: { color: "#ec8c3a" }, allowed_mate: { color: "#a8329b" },
  lost_pawn: { color: "#c79a2e" }, missed_mate: { color: "#3d86d6" }, missed_material: { color: "#5fae7c" }, missed_tactic: { color: "#3c9d9b" },
  positional: { color: "#8a8780" },
};
const PHASES = ["open", "mid", "end"];
let puzzles = [], puzzleById = {};
const pzId = (g, pi) => g.id + ":" + pi;
function rebuildPuzzles() {
  puzzles = []; puzzleById = {};
  Object.values(LIB.reviews).forEach((g) => g.plies.forEach((p, pi) => {
    if (p.mine && p.pz && p.pz.valid && (p.cls === "mistake" || p.cls === "blunder" || p.cls === "miss")) {
      const z = { id: pzId(g, pi), g, pi, p, pz: p.pz, phase: phaseOf(p.n), myEv: p.pz.evBefore };
      puzzles.push(z); puzzleById[z.id] = z;
    }
  }));
  if (typeof updateSrsBadges === "function") updateSrsBadges();
}
async function loadAllReviews() {
  if (LIB.allLoaded) return;
  const list = await api("/api/reviews");
  list.forEach((r) => { if (!LIB.reviews[r.id]) LIB.reviews[r.id] = prepareGame(r); });
  LIB.allLoaded = true; rebuildPuzzles();
}

// ------------------------------------------------------------------ guess the move
function startGuess() {
  stopAuto(); Object.assign(G, { score: 0, max: 0, n: 0, best: 0, matched: 0, phase: null, guess: null, cls: null, busy: false });
  App.mode = "guess"; advanceGuess();
}
const guessTarget = (p) => p && (!Settings.guessMine || p.mine);
function advanceGuess() {
  if (App.mode !== "guess") return;
  const g = R.g;
  if (R.k >= g.plies.length) { G.phase = "end"; showGuess(); Sound.play("end"); return; }
  if (guessTarget(g.plies[R.k])) { G.phase = "ask"; G.guess = null; G.cls = null; showGuess(); return; }
  G.phase = "auto"; showGuess();
  setTimeout(() => { if (App.mode !== "guess" || G.phase !== "auto") return; const p = g.plies[R.k]; R.k++; showGuess(plyMotion(p), plySound(p)); setTimeout(advanceGuess, 420); }, 380);
}
function showGuess(mot, snd) {
  const g = R.g, p = g.plies[R.k], flip = flipFor(g);
  let fen = gameFen(g, R.k); const hl = {}, arrows = []; let bdg = null, burst = null;
  if (G.phase === "graded" && G.guess) {
    fen = G.guess.fen;
    const tint = G.cls ? "tint:" + CLS[G.cls].color : "last"; hl[G.guess.uci.slice(0, 2)] = [tint]; hl[G.guess.uci.slice(2, 4)] = [tint];
    if (G.cls) { bdg = badge(G.cls, G.guess.uci.slice(2, 4)); if (["brilliant", "great", "best", "excellent"].includes(G.cls)) burst = { sq: G.guess.uci.slice(2, 4), color: CLS[G.cls].color }; }
    if (p.best && p.best !== G.guess.uci) arrows.push({ from: p.best.slice(0, 2), to: p.best.slice(2, 4), color: "#81b64c" });
    if (p.uci !== G.guess.uci && p.uci !== p.best) arrows.push({ from: p.uci.slice(0, 2), to: p.uci.slice(2, 4), color: "#4aa3df" });
  } else if (R.k > 0) { const l = g.plies[R.k - 1]; hl[l.uci.slice(0, 2)] = ["last"]; hl[l.uci.slice(2, 4)] = ["last"]; }
  Board.setInteractive(G.phase === "ask" ? { pos: P0(fen), onMove: onGuessMove } : null);
  Board.render(Object.assign({ fen, flip, hl, arrows, badge: bdg, burst }, mot || {}));
  setEval(0, null, flip, true);
  gamePlates(g, R.k, flip, P0(fen).white);
  if (snd) Sound.play(snd);
  renderPanel();
}
async function onGuessMove(uci, m, dropped) {
  if (G.busy) return;
  const g = R.g, p = g.plies[R.k], pos = P0(p.fen), next = pos.play(m), sgn = p.w ? 1 : -1;
  G.busy = true; G.guess = { uci, san: pos.san(m), fen: next.fen() }; G.phase = "graded"; G.cls = null;
  showGuess(dropped ? null : motion(pos, m), moveSound(pos, m));
  let cls = null;
  if (uci === p.uci) cls = p.cls;
  else if (uci === p.best) cls = judge({ fen: p.fen, uci, best: p.best, w: p.w, ev: p.ev, evA: p.ev, ev2: p.ev2 }).cls;
  else if (API.on) {
    try {
      const r = await analyseFen(next.fen(), 400, 1), st = next.status(), l = r.lines[0];
      const evA = l ? (l.mate != null ? (l.mate > 0 ? 1000 : -1000) : l.cp) : st ? (st.result === "1-0" ? 1000 : st.result === "0-1" ? -1000 : 0) : 0;
      cls = judge({ fen: p.fen, uci, best: p.best, w: p.w, ev: p.ev, evA }).cls;
    } catch (e) { cls = null; }
  } else if (p.pz && p.pz.alts.includes(uci)) cls = "excellent";
  G.cls = cls; G.n++; G.max += 10; G.score += cls ? CLS[cls].pts : 0; if (["best", "great", "brilliant"].includes(cls)) G.best++; if (uci === p.uci) G.matched++;
  G.busy = false;
  showGuess(null, null);
  Sound.play(cls === "brilliant" ? "brilliant" : ["best", "great", "excellent"].includes(cls) ? "correct" : cls && BAD.has(cls) ? "wrong" : "notify", 0.9);
}
function continueGuess() {
  const p = R.g.plies[R.k];
  G.phase = "auto"; G.guess = null; showGuess();
  requestAnimationFrame(() => { R.k++; showGuess(plyMotion(p), plySound(p)); setTimeout(advanceGuess, 450); });
}
function guessPanel() {
  const g = R.g, p = g.plies[R.k];
  let h = `<div class="score"><div><div class="small muted">${t(Settings.guessMine ? "guess.title_mine" : "guess.title")}</div><b>${G.score} / ${G.max}</b></div><div class="small muted" style="text-align:right">${t("guess.best_found", { a: G.best, n: G.n })}<br>${t("guess.same", { a: G.matched, n: G.n })}</div></div>`;
  if (G.phase === "end") return h + coach(`<div class="head"><span class="t"><b>${t("guess.done")}</b> ${t("guess.scored", { s: G.score, m: G.max })}</span></div>`);
  if (G.phase === "ask") {
    return h + coach(`<div class="head"><span class="t"><b>${t(p.w ? "side.white_move" : "side.black_move")}</b> ${t("guess.ask")}</span></div><p>${t("guess.ask_sub", { n: p.n })}${API.on ? "" : " " + t("guess.offline")}</p>`) +
      `<div class="actions"><button class="btn" data-act="guess-skip">${t("guess.skip")}</button><button class="btn" data-act="guess-stop">${t("guess.stop")}</button></div>`;
  }
  if (G.phase === "graded" && G.guess) {
    const head = G.busy ? `<span class="t">${t("guess.checking")}</span>` : G.cls ? `${ic(G.cls)}<span class="t"><b>${esc(G.guess.san)}</b> ${t("review.is")} ${clsVerdict(G.cls)}</span><span class="chip w">+${CLS[G.cls].pts}</span>` : `<span class="t"><b>${esc(G.guess.san)}</b>: ${t("guess.cant_grade")}</span>`;
    let body = "";
    if (G.guess.uci !== p.best) body += `<p>${t("review.best_was", { san: "<b>" + esc(p.bestSan) + "</b>" })}</p>`;
    body += G.guess.uci === p.uci ? `<p>${t(p.mine ? "guess.same_you" : "guess.same_them")}</p>` : `<p>${t("guess.in_game", { san: "<b>" + esc(p.san) + "</b>" })} ${ic(p.cls, true)} ${clsLabel(p.cls)}</p>`;
    return h + coach(`<div class="head">${head}</div>${body}`);
  }
  return h + coach(`<div class="head"><span class="t">${t("guess.playing")}</span></div>`);
}

// ------------------------------------------------------------------ practice (solve) + retry
function buildQueue(front) {
  const f = P.filter;
  P.queue = puzzles.filter((z) => (f.theme === "all" || z.pz.theme === f.theme) && (f.phase === "all" || z.phase === f.phase) &&
    (f.game === "all" || z.g.id === f.game) && (!f.unsolved || !solved[z.id]));
  P.queue.sort((a, b) => (!!solved[a.id] - !!solved[b.id]) || (b.p.drop - a.p.drop));
  if (front && puzzleById[front]) { P.queue = P.queue.filter((z) => z.id !== front); P.queue.unshift(puzzleById[front]); }
  P.qi = 0; P.requeued = new Set();
}
function startPuzzle(z, source) {
  if (P.z && !P.done && P.tries > 0 && !P.srsRecorded && (P.source === "practice" || P.source === "daily")) {
    if (typeof srsRecord === "function") srsRecord(P.z, "failed");
    P.srsRecorded = true;
  }
  stopAuto(); Object.assign(P, { z, tries: 0, done: false, hint: false, view: null, wrong: null, source, result: null, srsRecorded: false }); App.mode = "solve"; showSolve(null);
}
function showSolve(mot, snd) {
  const z = P.z;
  if (!z) { Board.setInteractive(null); Board.render({ fen: "8/8/8/8/8/8/8/8 w - - 0 1", flip: false }); setEval(0, null, false, true); setPlates({ white: false, name: "" }, { white: true, name: "" }); renderPanel(); return; }
  let fen = z.p.fen, bdg = null, burst = null; const hl = {};
  const mark = (u, c) => { hl[u.slice(0, 2)] = [c]; hl[u.slice(2, 4)] = [c]; };
  if (P.view) { const fr = P.view.frames[P.view.k]; fen = fr.fen; if (fr.uci) { mark(fr.uci, fr.bad ? "tint:" + CLS.blunder.color : "last"); if (fr.bad) bdg = badge(z.p.cls, fr.uci.slice(2, 4)); } }
  else if (P.wrong) { fen = P.wrong.fen; mark(P.wrong.uci, "bad"); bdg = badge("miss", P.wrong.uci.slice(2, 4)); }
  else if (P.done) { fen = P.doneFen; const c = P.result === "best" ? "best" : P.result === "alt" ? "excellent" : null; mark(P.doneMove, c ? "tint:" + CLS[c].color : "last"); if (c) { bdg = badge(c, P.doneMove.slice(2, 4)); burst = mot ? { sq: P.doneMove.slice(2, 4), color: CLS.best.color } : null; } }
  else if (P.hint) hl[z.p.best.slice(0, 2)] = ["hint"];
  Board.setInteractive(P.done || P.view || P.wrong ? null : { pos: P0(z.p.fen), onMove: onSolveMove });
  Board.render(Object.assign({ fen, flip: !z.g.myWhite, hl, badge: bdg, burst }, mot || {}));
  const shown = P.done || P.view;
  setEval(shown ? (P.view && P.view.frames[P.view.k].ev != null ? P.view.frames[P.view.k].ev : z.p.ev) : 0, null, !z.g.myWhite, !shown);
  gamePlates(z.g, z.pi, !z.g.myWhite, z.p.w);
  if (snd) Sound.play(snd);
  renderPanel();
}
function requeue(z) { if (P.source === "practice" && !P.requeued.has(z.id)) { P.requeued.add(z.id); P.queue.splice(Math.min(P.queue.length, P.qi + 4), 0, z); } }
function onSolveMove(uci, m, dropped) {
  const z = P.z, pos = P0(z.p.fen), next = pos.play(m), mot = dropped ? null : motion(pos, m), snd = moveSound(pos, m);
  P.tries++; if (P.tries === 1) P.session.seen++;
  const bestUci = z.pz.bestLine[0] ? z.pz.bestLine[0].uci : z.p.best;
  if (z.pz.alts.includes(uci)) {
    if (P.tries === 1) { P.session.first++; solved[z.id] = (solved[z.id] || 0) + 1; store.set("solved", solved); }
    Object.assign(P, { done: true, doneMove: uci, doneFen: next.fen(), result: uci === bestUci || uci === z.p.best ? "best" : "alt" });
    if (!P.srsRecorded && (P.source === "practice" || P.source === "daily")) {
      const outcome = (P.tries === 1 && !P.hint) ? "clean" : "hinted";
      if (typeof srsRecord === "function") srsRecord(z, outcome);
      P.srsRecorded = true;
    }
    if (typeof onSolveSuccess === "function") onSolveSuccess(z, P.source);
    showSolve(mot || { anim: null }, snd); setTimeout(() => Sound.play("correct"), 150);
  } else {
    requeue(z); P.wrong = { uci, fen: next.fen() };
    showSolve(mot, snd); setTimeout(() => Sound.play("wrong"), 130);
    setTimeout(() => {
      if (P.z !== z || !P.wrong) return;
      P.wrong = null; if (P.tries >= 2) P.hint = true;
      if (P.tries >= 3) { solution(); return; }
      showSolve(motion(pos, m, true), null);
    }, 800);
  }
}
function solution() {
  const z = P.z; if (!z || P.done) return;
  if (P.tries === 0) { P.session.seen++; requeue(z); }
  const pos = P0(z.p.fen), u = z.pz.bestLine[0] ? z.pz.bestLine[0].uci : z.p.best, m = pos.find(u);
  Object.assign(P, { done: true, doneMove: u, doneFen: pos.play(m).fen(), result: "shown", wrong: null });
  if (!P.srsRecorded && (P.source === "practice" || P.source === "daily")) {
    if (typeof srsRecord === "function") srsRecord(z, "failed");
    P.srsRecorded = true;
  }
  showSolve(motion(pos, m), moveSound(pos, m));
}
function startLine(kind) {
  const z = P.z, frames = [{ fen: z.p.fen, uci: null, label: "" }];
  if (kind === "best") z.pz.bestLine.forEach((m) => frames.push({ fen: m.fen, uci: m.uci, label: m.san }));
  else {
    frames.push({ fen: gameFen(z.g, z.pi + 1), uci: z.p.uci, label: z.p.san, bad: true, ev: z.p.evA });
    z.pz.refLine.forEach((m) => frames.push({ fen: m.fen, uci: m.uci, label: m.san }));
  }
  P.view = { kind, frames, k: 0 }; stepLine(1);
}
function stepLine(d) {
  const v = P.view; if (!v) return;
  const k = clamp(v.k + d, 0, v.frames.length - 1); if (k === v.k) return;
  let mot = null, snd = "move";
  const step = (a, b, rev) => { const pos = P0(v.frames[a].fen), m = pos.find(v.frames[b].uci); if (!m) return; mot = motion(pos, m, rev); if (!rev) snd = moveSound(pos, m); };
  if (k === v.k + 1) step(v.k, k, false); else if (k === v.k - 1) step(k, v.k, true);
  v.k = k; showSolve(mot, snd);
}
function solvePanel() {
  const z = P.z, retry = P.source === "retry", daily = P.source === "daily";
  let h = "";
  if (daily && typeof dailyHeaderHTML === "function") {
    h += dailyHeaderHTML();
  } else if (!retry) {
    const total = puzzles.length, sol = puzzles.filter((q) => solved[q.id]).length;
    h += `<div style="display:flex;justify-content:space-between;align-items:baseline"><h3>${t("prac.title")}</h3><span class="small muted">${t("prac.solved", { a: sol, n: total })}</span></div>` +
      `<div class="pbar"><i style="width:${total ? (100 * sol) / total : 0}%"></i></div>` +
      (typeof srsPracticeHeaderHTML === "function" ? srsPracticeHeaderHTML() : "") +
      filtersHTML();
  }
  if (!z) return h + coach(`<div class="head"><span class="t">${t(puzzles.length ? "prac.none" : "prac.empty")}</span></div>`);
  const th = z.pz.theme, best = z.pz.bestLine[0] ? z.pz.bestLine[0].san : z.p.bestSan;
  const ctx = t("prac.ctx", { opp: esc(opp(z.g)), n: z.p.n }) + (solved[z.id] && !retry ? " · " + t("prac.solved_before") : "");
  if (P.view) {
    const chips = P.view.frames.slice(1).map((f, i) => { const pos = P0(P.view.frames[i].fen), num = pos.white ? pos.full + ". " : i === 0 ? pos.full + "… " : "";
      return `<span data-line="${i + 1}" class="${i + 1 === P.view.k ? "cur " : ""}${f.bad ? "badmove" : ""}">${esc(num + f.label)}</span>`; }).join("");
    h += coach(`<div class="head"><span class="t"><b>${P.view.kind === "best" ? t("prac.best_line") : t("prac.why_fails", { san: esc(z.p.san) })}</b></span></div><p>${P.view.kind === "best" ? t("prac.step_hint") : coachText(z.pz)}</p>`) +
      `<div class="line">${chips}</div><div class="actions"><button class="btn" data-act="line-close">${t("prac.back_pos")}</button></div>`;
  } else if (P.done) {
    const head = P.result === "best" ? `${ic("best")}<span class="t"><b>${esc(best)}</b> ${t("review.is")} ${clsVerdict("best")}</span>`
      : P.result === "alt" ? `${ic("excellent")}<span class="t">${t("prac.alt", { best: "<b>" + esc(best) + "</b>" })}</span>`
      : `<span class="t">${t("review.best_was", { san: "<b>" + esc(best) + "</b>" })}</span>`;
    h += coach(`<div class="head">${head}</div><span class="tbadge" style="background:${THEMES[th].color}">${esc(t("theme." + th))}</span>` +
      (z.pz.timeTrouble ? `<span class="tbadge" style="background:#6b6864">${t("prac.low_clock")}</span>` : "") +
      `<p>${coachText(z.pz)}</p><p>${t("prac.in_game", { san: "<b>" + esc(z.p.san) + "</b>", a: signed(z.pz.evBefore), b: signed(z.pz.evAfter) })}</p>`);
    h += `<div class="actions"><button class="btn sm" data-act="line-best">▶ ${t("prac.best_line")}</button>${z.pz.refLine.length ? `<button class="btn sm" data-act="line-ref">▶ ${t("prac.why_fails", { san: esc(z.p.san) })}</button>` : ""}</div>`;
  } else {
    const msg = P.wrong ? `<b>${t("prac.wrong")}</b>` : P.tries >= 2 ? t("prac.hinted") : P.tries === 1 ? t("prac.not_quite") : retry ? t("prac.retry_prompt", { san: "<b>" + esc(z.p.san) + "</b>" }) : t("prac.prompt");
    h += coach(`<div class="head"><span class="t"><b>${t(z.p.w ? "side.white_move" : "side.black_move")}</b></span></div><p>${msg}</p><p class="small" style="color:#77736e">${ctx}${z.myEv >= 200 ? " · " + t("prac.winning") : z.myEv <= -200 ? " · " + t("prac.worse") : ""}</p>`);
    h += `<div class="actions"><button class="btn" data-act="hint">${t("prac.hint")} <span class="kbd">H</span></button><button class="btn" data-act="solution">${t("prac.solution")} <span class="kbd">S</span></button>${retry ? `<button class="btn" data-act="back">${t("back")}</button>` : daily ? `<button class="btn" data-act="back-to" data-to="puzzles">${t("back")}</button>` : `<button class="btn" data-act="next-puzzle">${t("prac.skip")}</button>`}</div>`;
  }
  if (!retry && !daily) h += `<div class="small muted">${t("prac.session", { a: P.session.first, n: P.session.seen })}</div>`;
  return h;
}
function filtersHTML() {
  const f = P.filter, counts = {}; puzzles.forEach((z) => { counts[z.pz.theme] = (counts[z.pz.theme] || 0) + 1; });
  const opt = (v, l, cur) => `<option value="${esc(v)}"${String(cur) === String(v) ? " selected" : ""}>${esc(l)}</option>`;
  const gamesWith = [...new Set(puzzles.map((z) => z.g))];
  return '<div class="filters">' +
    `<select data-f="theme">${opt("all", t("prac.all_types"), f.theme)}${Object.keys(THEMES).filter((k) => counts[k]).map((k) => opt(k, t("theme." + k) + " (" + counts[k] + ")", f.theme)).join("")}</select>` +
    `<select data-f="phase">${opt("all", t("prac.any_phase"), f.phase)}${PHASES.map((k) => opt(k, t("phase." + k), f.phase)).join("")}</select>` +
    `<select data-f="game">${opt("all", t("prac.all_games"), f.game)}${gamesWith.map((g) => opt(g.id, t("prac.vs", { opp: opp(g) }) + " · " + (g.date || ""), f.game)).join("")}</select>` +
    `<label class="toggle"><input type="checkbox" data-f="unsolved"${f.unsolved ? " checked" : ""}> ${t("prac.unsolved")}</label></div>`;
}
function nextPuzzle() {
  if (P.z && !P.done && P.tries > 0 && !P.srsRecorded && (P.source === "practice" || P.source === "daily")) {
    if (typeof srsRecord === "function") srsRecord(P.z, "failed");
    P.srsRecorded = true;
  }
  P.qi++; startPuzzle(P.queue.length ? P.queue[P.qi % P.queue.length] : null, P.source);
}

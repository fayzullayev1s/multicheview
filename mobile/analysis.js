// ================================================================== mobile: game analysis (analyze_games.py), same numbers as the desktop
const AG = { ALT_MARGIN: 60, PUZZLE_MIN_LOSS: 100, VAL: { p: 1, n: 3, b: 3, r: 5, q: 9 } };
const COACH_EN = /*__COACH_EN__*/null;
const PIECE_NAME = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
const isW = (p) => p === p.toUpperCase();
const clampCp = (v) => Math.max(-1000, Math.min(1000, v));
const povCp = (line, white) => clampCp(white ? line.w : -line.w);    // python pov_cp(score, color)

// python-chess is_game_over(): mate, stalemate, insufficient material, the 75-move rule
function gameOver(pos) {
  if (!pos.legal().length) return true;
  return pos.insufficient() || pos.half >= 150;
}
// what Stockfish says about a finished position, without asking it
function overLine(pos) {
  if (pos.legal().length) return null;
  if (!pos.inCheck()) return { w: 0, cp: 0, mate: null, pv: [], depth: 0 };
  const w = pos.white ? -10000 : 10000;
  return { w, cp: clampCp(w), mate: 0, pv: [], depth: 0 };
}

// Finished positions go to Stockfish too (it answers at once): python-chess does the same, and skipping them would leave the
// engine's hash table one search "younger", which changes later results slightly.
async function engineLook(pos, limit, multipv, root) {
  const r = await UCI.search({ fen: pos.fen(), root, go: goArgs(limit), multipv, kind: "bg" });
  if (!r.lines.length) { const done = overLine(pos); if (done) return [done]; throw new Error("no analysis"); }
  return r.lines;
}

// ---------------------------------------------------------------- full analysis
// game: PGN.read() result. Returns the same object the desktop saves (plies with fen, san, ev, best, pv, loss ...).
AG.analyzeGame = async function (game, username, depth, o = {}) {
  const h = game.headers, white = (h.White || "").toLowerCase(), black = (h.Black || "").toLowerCase();
  if (username !== white && username !== black) return null;
  const me = white === username;                           // true = I play White
  const multipv = o.multipv || 1, total = game.moves.length;
  const limit = { depth, time: Math.max(2.0, Math.min(10.0, 300.0 / Math.max(1, total))) };
  const root = { fen: game.start.fen(), moves: [] };
  const look = async (pos, lim = limit) => {
    const at = { fen: root.fen, moves: root.moves.slice() };
    try { return await engineLook(pos, lim, multipv, at); }
    catch (e) {
      if (e.message === "cancelled") throw e;
      return engineLook(pos, { depth: 8, time: 1.5 }, multipv, at);   // a quick, shallow look rather than losing the whole review
    }
  };
  const multis = [await look(game.start)];
  const steps = [];
  for (const mv of game.moves) {
    root.moves.push(mv.uci);
    if (o.progress) o.progress(steps.length, total);
    const after = mv.pos.play(mv.m);
    steps.push({ fen: mv.fen, white: mv.w, number: mv.n, san: mv.san, uci: mv.uci, clock: mv.clk, pos: mv.pos, afterOver: gameOver(after) });
    const curLimit = Math.abs(multis[multis.length - 1][0].cp) >= 900 ? { depth: Math.min(depth, 12), time: Math.min(limit.time, 1.0) } : limit;
    multis.push(steps[steps.length - 1].afterOver ? await engineLook(after, curLimit, 1, { fen: root.fen, moves: root.moves.slice() }) : await look(after, curLimit));
  }
  const infos = multis.map((m) => m[0]);
  const plies = steps.map((s, i) => {
    const pv = infos[i].pv || [], best = pv[0] || null;
    const pvSan = PGN.line(s.pos, pv, 6).map((x) => x.san);
    const mine = s.white === me;
    let loss = null;
    if (mine) {
      const sign = s.white ? 1 : -1, before = infos[i].cp, after = infos[i + 1].cp;
      loss = s.uci === best ? 0 : Math.max(0, sign * (before - after));
    }
    const ai = infos[i + 1];
    const ply = { fen: s.fen, n: s.number, w: s.white, san: s.san, uci: s.uci, ev: infos[i].cp, best, bestSan: pvSan[0] || null, pv: pvSan,
      loss, mine, clk: s.clock, _after: !s.afterOver && ai ? { line: ai, pv: (ai.pv || []).slice(0, 8) } : null };
    if (multis[i].length > 1 && multis[i][1].pv && multis[i][1].pv.length) ply.ev2 = multis[i][1].cp;
    return ply;
  });
  let [opening, ecoBook] = ccOpening(h.ECOUrl);
  const ucis = steps.map((s) => s.uci);
  let expBook = 0;
  try { expBook = await Openings.bookPliesExplorer(ucis); } catch (e) { expBook = 0; }
  const book = Math.max(ecoBook, Openings.bookPlies(ucis), expBook);
  if (!opening) { const op = Openings.openingOf(ucis); if (op) opening = op[1]; }
  const final = game.final.fen();
  const meta = { white: { name: h.White ?? null }, black: { name: h.Black ?? null }, myWhite: me, result: h.Result ?? null,
    termination: h.Termination || "", opening: opening ?? null, eco: h.ECO ?? null, bookPlies: book, plies: plies.length, fen: final };
  return { white: h.White ?? null, black: h.Black ?? null, result: h.Result ?? null, termination: h.Termination || "", date: h.Date ?? null,
    link: h.Link || "", timeControl: h.TimeControl || "", myWhite: me, finalFen: final, finalEv: infos[infos.length - 1].cp,
    plies, meta, bookPlies: book };
};

// ---------------------------------------------------------------- board helpers (python-chess equivalents)
function material(pos, white) {
  let s = 0;
  for (const p of pos.b) if (p) { const v = AG.VAL[p.toLowerCase()] || 0; s += isW(p) === white ? v : -v; }
  return s;
}
// squares in python-chess order: a1, b1 ... h1, a2 ... h8
const PY_ORDER = (() => { const o = []; for (let r = 7; r >= 0; r--) for (let f = 0; f < 8; f++) o.push(r * 8 + f); return o; })();
const KN8 = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]], KG8 = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
const DIAG4 = [[1, 1], [1, -1], [-1, 1], [-1, -1]], ORTHO4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
// board.attacks(sq): every square the piece on sq attacks (own pieces included, sliders stop at the first piece)
function attacksFrom(pos, sq) {
  const p = pos.b[sq]; if (!p) return new Set();
  const f = sq & 7, r = sq >> 3, t = p.toLowerCase(), out = new Set();
  const add = (x, y) => { if (x >= 0 && x < 8 && y >= 0 && y < 8) out.add(y * 8 + x); };
  if (t === "p") { const dr = isW(p) ? -1 : 1; add(f - 1, r + dr); add(f + 1, r + dr); }
  else if (t === "n" || t === "k") for (const [df, dr] of t === "n" ? KN8 : KG8) add(f + df, r + dr);
  else for (const [df, dr] of t === "b" ? DIAG4 : t === "r" ? ORTHO4 : DIAG4.concat(ORTHO4)) {
    for (let x = f + df, y = r + dr; x >= 0 && x < 8 && y >= 0 && y < 8; x += df, y += dr) { out.add(y * 8 + x); if (pos.b[y * 8 + x]) break; }
  }
  return out;
}
// board.is_pinned(color, sq): the piece on sq may not leave the line between its king and an enemy slider
function isPinned(pos, white, sq) {
  const k = pos.king(white); if (k < 0 || k === sq) return false;
  const kf = k & 7, kr = k >> 3, sf = sq & 7, sr = sq >> 3;
  const df = Math.sign(sf - kf), dr = Math.sign(sr - kr);
  if (!(kf === sf || kr === sr || Math.abs(kf - sf) === Math.abs(kr - sr))) return false;
  const diag = df !== 0 && dr !== 0;
  for (let x = kf + df, y = kr + dr; x !== sf || y !== sr; x += df, y += dr) if (pos.b[y * 8 + x]) return false;
  for (let x = sf + df, y = sr + dr; x >= 0 && x < 8 && y >= 0 && y < 8; x += df, y += dr) {
    const q = pos.b[y * 8 + x]; if (!q) continue;
    if (isW(q) === white) return false;
    const t = q.toLowerCase();
    return t === "q" || (diag ? t === "b" : t === "r");
  }
  return false;
}
const attackedBy = (pos, white, sq) => pos.attacked(sq, white);

function settledMaterial(pos, moves, white) {
  let b = pos; const vals = [material(pos, white)], caps = [];
  for (const m of moves) { caps.push(!!m.capture); b = b.play(m); vals.push(material(b, white)); }
  for (let k = moves.length; k >= 0; k--) {
    if ((k === moves.length && (k === 0 || !caps[k - 1])) || (k < moves.length && !caps[k])) return vals[k];
  }
  return vals[0];
}
function forked(pos, move, victimWhite) {
  const b = pos.play(move), attacker = b.b[move.to], av = attacker ? AG.VAL[attacker.toLowerCase()] || 0 : 0;
  const hit = attacksFrom(b, move.to), out = [];
  for (const sq of PY_ORDER) {
    if (!hit.has(sq)) continue;
    const p = b.b[sq];
    if (!p || isW(p) !== victimWhite || p.toLowerCase() === "p") continue;
    if (p.toLowerCase() === "k" || AG.VAL[p.toLowerCase()] > av || !attackedBy(b, victimWhite, sq)) out.push(p);
  }
  return out.length >= 2 ? out : [];
}
// python piece_map() order: h8 ... a8, h7 ... a1
const PY_REV = PY_ORDER.slice().reverse();
function newlyPinned(pos, move, white) {
  const b = pos.play(move);
  for (const sq of PY_REV) {
    const p = b.b[sq];
    if (p && isW(p) === white && (AG.VAL[p.toLowerCase()] || 0) >= 3 && isPinned(b, white, sq) && !isPinned(pos, white, sq)) return p;
  }
  return null;
}
const pname = (p) => PIECE_NAME[p.toLowerCase()];

// ---------------------------------------------------------------- coach text (English fallback; the page renders tk/ta in its language)
function pyFmt1(v) {                                     // f"{v:+.1f}" with Python's round-half-even on exact ties
  let s = Math.abs(v * 4) % 1 === 0 && Math.abs(v * 100) % 50 !== 0 ? (() => { const x = v * 10, lo = Math.floor(x); return ((lo % 2 === 0 ? lo : lo + 1) / 10).toFixed(1); })() : v.toFixed(1);
  if (s === "-0.0" && v === 0) s = "0.0";
  return (s[0] === "-" ? "" : "+") + s;
}
function renderEn(key, args) {
  const C = COACH_EN, fmt = (k, v) => {
    if (k === "lost" || k === "gained") return C[v === 1 ? "pts.one" : "pts.other"].replace("{n}", v);
    if (k === "a" || k === "b") return pyFmt1(v);
    if (k === "pieces") return (v.length > 2 ? [v.slice(0, -1).join(", "), v[v.length - 1]] : v).join(" " + C.and + " ");
    return v;
  };
  return C["coach." + key].replace(/\{(\w+)\}/g, (_, k) => fmt(k, args[k]));
}

AG.classify = function (ply, pz, me) {
  const [theme, key, args] = explain(ply, pz, me);
  return [theme, renderEn(key, args), key, args];
};

function explain(ply, pz, me) {
  const board = new Chess.Position(ply.fen), played = board.find(ply.uci), after = board.play(played);
  const lineMoves = (pos, list) => { const out = []; for (const x of list) { const m = pos.find(x.uci); if (!m) break; out.push(m); pos = pos.play(m); } return out; };
  const best = lineMoves(board, pz.bestLine), ref = lineMoves(after, pz.refLine);
  const san = ply.san, bestSan = pz.bestLine.length ? pz.bestLine[0].san : ply.bestSan;
  const refSan = pz.refLine.length ? pz.refLine[0].san : null;
  const a = pz.evBefore / 100, b = pz.evAfter / 100;
  const m0 = material(board, me);
  const lost = ref.length ? m0 - settledMaterial(after, ref, me) : 0;
  const gained = best.length ? settledMaterial(board, best, me) - m0 : 0;
  const lastSan = (l) => l.length && l[l.length - 1].san.endsWith("#");

  if (lastSan(pz.refLine)) return ["allowed_mate", "allowed_mate", { san, n: Math.floor((pz.refLine.length + 1) / 2), line: pz.refLine.map((x) => x.san).join(" ") }];
  if (lastSan(pz.bestLine)) return ["missed_mate", "missed_mate", { n: Math.floor((pz.bestLine.length + 1) / 2), line: pz.bestLine.map((x) => x.san).join(" ") }];

  const reply = ref.length ? ref[0] : null;
  if (reply && lost >= 2) {
    const victim = after.b[reply.to], attacker = after.b[reply.from];
    if (reply.capture && victim && (AG.VAL[victim.toLowerCase()] || 0) >= 3) {
      const piece = pname(victim), sq = Chess.name(reply.to);
      const defended = attackedBy(after, me, reply.to);
      const cheaper = attacker && (AG.VAL[attacker.toLowerCase()] || 0) < AG.VAL[victim.toLowerCase()];
      if (defended && !cheaper) { /* a fair-looking capture: it's a tactic, handled below */ }
      else if (reply.to === played.to && played.capture) return ["hung_piece", "hung_grab", { san, piece, reply: refSan, lost }];
      else if (reply.to === played.to) return ["hung_piece", "hung_moved", { san, piece, sq, reply: refSan }];
      else if (board.b[reply.to] === victim && attackedBy(board, !me, reply.to)) return ["ignored_threat", "ignored_threat", { san, piece, sq, reply: refSan }];
      else return ["hung_piece", !defended ? "hung_undefended" : "hung_cheaper", { san, piece, sq, reply: refSan }];
    }
    const fork = forked(after, reply, me);
    if (fork.length) return ["fell_for_tactic", "fork", { san, reply: refSan, pieces: fork.map(pname), lost }];
    if (reply.promo) return ["fell_for_tactic", "promotion", { san, reply: refSan, lost }];
    const pinned = newlyPinned(after, reply, me);
    if (pinned) return ["fell_for_tactic", "pin", { san, reply: refSan, piece: pname(pinned), lost }];
    if (after.play(reply).inCheck()) return ["fell_for_tactic", "check_wins", { san, reply: refSan, lost }];
    if (reply.capture) return ["fell_for_tactic", "exchanges", { san, reply: refSan, lost }];
    return ["fell_for_tactic", "tactic", { san, reply: refSan, lost }];
  }
  if (best.length && gained >= 1 && best[0].capture) {
    const victim = best[0].ep ? "pawn" : pname(board.b[best[0].to]);
    return ["missed_material", "missed_capture", { best: bestSan, piece: victim, gained }];
  }
  if (best.length && gained >= 2) {
    const fork = forked(board, best[0], !me);
    if (fork.length) return ["missed_tactic", "missed_fork", { best: bestSan, pieces: fork.map(pname), gained }];
    return ["missed_tactic", "missed_tactic", { best: bestSan, gained }];
  }
  if (lost >= 1) return ["lost_pawn", "lost_pawn", { san, reply: refSan, lost, best: bestSan }];
  if (a >= 3) return ["positional", "pos_winning", { best: bestSan, san, a, b }];
  if (b <= -3 && a > -1.5) return ["positional", "pos_turned", { san, a, b, best: bestSan }];
  return ["positional", "pos_generic", { best: bestSan, a, b, san }];
}

// ---------------------------------------------------------------- puzzle enrichment
AG.enrichPly = async function (depth, ply, me) {
  const board = new Chess.Position(ply.fen), played = board.find(ply.uci);
  const limit = { depth, time: 8 };
  const multi = await engineLook(board, limit, 4);
  const top = multi[0], topScore = povCp(top, me), alts = [];
  for (const info of multi) {
    if (!info.pv || !info.pv.length) continue;
    if (povCp(info, me) >= topScore - AG.ALT_MARGIN) alts.push(info.pv[0]);
  }
  if (ply.best && !alts.includes(ply.best)) alts.unshift(ply.best);
  const after = board.play(played);
  let ref;
  if (gameOver(after)) ref = null;
  else if (ply._after) ref = { line: ply._after.line, pv: ply._after.pv };
  else { const l = (await engineLook(after, limit, 1))[0]; ref = { line: l, pv: l.pv || [] }; }
  const refScore = ref ? povCp(ref.line, me) : 0;
  const valid = !alts.includes(ply.uci) && topScore - refScore >= AG.PUZZLE_MIN_LOSS * 0.8;
  const strip = (l) => ({ san: l.san, uci: l.uci, fen: l.fen });
  const bestLine = PGN.line(board, top.pv || [], 8).map(strip), refLine = ref ? PGN.line(after, ref.pv, 8).map(strip) : [];
  const clk = ply.clk;
  const pz = { legal: board.legal().map((m) => board.uci(m)), alts, valid, bestLine, refLine, evBefore: topScore, evAfter: refScore,
    timeTrouble: clk != null && clk < 30 };
  [pz.theme, pz.text, pz.tk, pz.ta] = AG.classify(ply, pz, me);
  return pz;
};

AG.enrich = async function (game, depth, check, onStep) {
  const me = game.myWhite;
  const todo = game.plies.filter((p) => p.mine && p.loss != null && p.loss >= AG.PUZZLE_MIN_LOSS && p.best);
  try {
    let i = 0;
    for (const p of todo) {
      if (check) check();
      p.pz = await AG.enrichPly(depth, p, me);
      if (onStep) onStep(++i, todo.length);
    }
  } finally { for (const p of game.plies) delete p._after; }
};

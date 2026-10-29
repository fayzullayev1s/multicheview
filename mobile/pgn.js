// ================================================================== mobile: PGN reading (chess.com games) on top of rules.js
// Only the main line is read; comments other than the clock, variations and annotation glyphs are skipped.
const PGN = {};

PGN.headers = function (pgn) {
  const h = {}, re = /\[(\w+) "([^"]*)"\]/g;
  let m; while ((m = re.exec(pgn))) h[m[1]] = m[2];
  return h;
};

// The move text as tokens: SAN moves with the clock that followed them ({[%clk 0:02:59.9]}).
PGN.tokens = function (pgn) {
  let body = pgn.replace(/^\s*\[[^\]]*\]\s*$/gm, "");
  const out = [];
  let i = 0, depth = 0;
  const n = body.length;
  while (i < n) {
    const c = body[i];
    if (c === "{") {
      const j = body.indexOf("}", i); const txt = body.slice(i + 1, j < 0 ? n : j);
      if (!depth && out.length) { const m = /\[%clk\s+(\d+):(\d+):(\d+(?:\.\d+)?)\]/.exec(txt); if (m) out[out.length - 1].clk = +m[1] * 3600 + +m[2] * 60 + +m[3]; }
      i = j < 0 ? n : j + 1; continue;
    }
    if (c === ";") { const j = body.indexOf("\n", i); i = j < 0 ? n : j + 1; continue; }
    if (c === "(") { depth++; i++; continue; }
    if (c === ")") { depth--; i++; continue; }
    if (c === " " || c === "\n" || c === "\r" || c === "\t") { i++; continue; }
    let j = i; while (j < n && !" \n\r\t{}();".includes(body[j])) j++;
    const tok = body.slice(i, j); i = j;
    if (depth) continue;
    if (tok[0] === "$" || /^\d+\.+$/.test(tok) || tok === "*" || tok === "1-0" || tok === "0-1" || tok === "1/2-1/2") continue;
    const san = tok.replace(/^\d+\.+/, "");
    if (san) out.push({ san, clk: null });
  }
  return out;
};

// Find the legal move a SAN names without generating SAN for every legal move (that is what makes reading fast).
const SAN_RE = /^([NBRQK])?([a-h])?([1-8])?x?([a-h][1-8])(?:=?([NBRQnbrq]))?/;
PGN.move = function (pos, san) {
  const s = san.replace(/[+#?!]+$/, "");
  const legal = pos.legal(), w = pos.white;
  if (s === "O-O" || s === "0-0" || s === "O-O-O" || s === "0-0-0") {
    const side = s.length > 3 ? "q" : "k";
    return legal.find((m) => m.castle === side) || null;
  }
  const m = SAN_RE.exec(s); if (!m) return null;
  const piece = m[1] ? (w ? m[1] : m[1].toLowerCase()) : w ? "P" : "p";
  const fromF = m[2] ? "abcdefgh".indexOf(m[2]) : -1, fromR = m[3] ? 8 - +m[3] : -1;
  const to = Chess.parseSq(m[4]), promo = m[5] ? m[5].toLowerCase() : null;
  let found = null, n = 0;
  for (const mv of legal) {
    if (mv.to !== to || mv.castle || pos.b[mv.from] !== piece) continue;
    if (fromF >= 0 && (mv.from & 7) !== fromF) continue;
    if (fromR >= 0 && (mv.from >> 3) !== fromR) continue;
    if ((mv.promo || null) !== promo) continue;
    found = mv; n++;
  }
  return n === 1 ? found : n > 1 ? legal.find((mv) => pos.san(mv).replace(/[+#]$/, "") === s) || null : null;
};

// read(pgn) -> { headers, start, moves: [{ san, uci, clk, fen (before), n, w }], final, error }
// limit: stop after that many plies (the game list only needs the opening).
PGN.read = function (pgn, limit) {
  const headers = PGN.headers(pgn), toks = PGN.tokens(pgn);
  let pos = new Chess.Position(headers.SetUp === "1" && headers.FEN ? headers.FEN : Chess.START);
  const start = pos, moves = [];
  for (const t of toks) {
    if (limit != null && moves.length >= limit) break;
    const m = PGN.move(pos, t.san);
    if (!m) return { headers, start, moves, final: pos, error: "illegal move " + t.san, total: toks.length };
    const next = pos.play(m);
    moves.push({ san: PGN.san(pos, m, next), uci: pos.uci(m), clk: t.clk, fen: pos.fen(), n: pos.full, w: pos.white, m, pos });
    pos = next;
  }
  return { headers, start, moves, final: pos, total: toks.length };
};

// rules.js san(), but reusing the position after the move (its legal moves are needed next anyway)
PGN.san = function (pos, m, next) {
  const F = "abcdefgh", b = pos.b, pc = b[m.from].toUpperCase();
  let s;
  if (m.castle) s = m.castle === "k" ? "O-O" : "O-O-O";
  else if (pc === "P") s = (m.capture ? F[m.from & 7] + "x" : "") + Chess.name(m.to) + (m.promo ? "=" + m.promo.toUpperCase() : "");
  else {
    let dis = "", rivals = null;
    for (const o of pos.legal()) if (o !== m && o.to === m.to && b[o.from] === b[m.from] && !o.castle) (rivals = rivals || []).push(o);
    if (rivals) {
      const sameFile = rivals.some((o) => (o.from & 7) === (m.from & 7)), sameRank = rivals.some((o) => (o.from >> 3) === (m.from >> 3));
      dis = !sameFile ? F[m.from & 7] : !sameRank ? Chess.name(m.from)[1] : Chess.name(m.from);
    }
    s = pc + dis + (m.capture ? "x" : "") + Chess.name(m.to);
  }
  next = next || pos.play(m);
  if (next.inCheck()) s += next.legal().length ? "+" : "#";
  return s;
};

// a line of UCI moves from a position -> [{ san, uci, fen (after), m }] (python-chess play_line)
PGN.line = function (pos, ucis, limit = 8) {
  const out = [];
  for (const u of ucis.slice(0, limit)) {
    const m = pos.find(u); if (!m) break;
    const next = pos.play(m);
    out.push({ san: PGN.san(pos, m, next), uci: u, fen: next.fen(), m, pos });
    pos = next;
  }
  return out;
};

/* Chess rules for the trainer: FEN, legal moves, SAN, game-end detection.
   Squares are 0..63 with 0 = a8 and 63 = h1 (FEN order). Pieces use FEN letters. */
(function (root) {
  "use strict";
  const FILES = "abcdefgh";
  const KN = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
  const KG = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]], ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
  const name = (i) => FILES[i & 7] + (8 - (i >> 3));
  const parseSq = (s) => (8 - +s[1]) * 8 + FILES.indexOf(s[0]);
  const isWhite = (p) => p === p.toUpperCase();
  const at = (b, f, r) => (f < 0 || f > 7 || r < 0 || r > 7 ? undefined : b[r * 8 + f]);

  class Position {
    constructor(fen = START) {
      const [placement, turn, castling, ep, half, full] = fen.trim().split(/\s+/);
      this.b = [];
      for (const ch of placement) {
        if (ch === "/") continue;
        if (/\d/.test(ch)) for (let i = 0; i < +ch; i++) this.b.push(null);
        else this.b.push(ch);
      }
      if (this.b.length !== 64) throw new Error("bad FEN: " + fen);
      this.turn = turn || "w";
      this.castling = castling && castling !== "-" ? castling : "";
      this.ep = ep && ep !== "-" ? parseSq(ep) : -1;
      this.half = +(half || 0);
      this.full = +(full || 1);
    }
    clone() {
      const p = Object.create(Position.prototype);
      p.b = this.b.slice(); p.turn = this.turn; p.castling = this.castling; p.ep = this.ep; p.half = this.half; p.full = this.full;
      return p;                                   // deliberately without the cached legal-move list
    }
    get white() { return this.turn === "w"; }
    piece(sq) { return this.b[typeof sq === "string" ? parseSq(sq) : sq]; }
    king(white) { return this.b.indexOf(white ? "K" : "k"); }

    attacked(sq, byWhite) {
      const f = sq & 7, r = sq >> 3, b = this.b;
      const pr = byWhite ? r + 1 : r - 1, pawn = byWhite ? "P" : "p";
      if (at(b, f - 1, pr) === pawn || at(b, f + 1, pr) === pawn) return true;
      const N = byWhite ? "N" : "n", K = byWhite ? "K" : "k";
      for (const [df, dr] of KN) if (at(b, f + df, r + dr) === N) return true;
      for (const [df, dr] of KG) if (at(b, f + df, r + dr) === K) return true;
      const slide = (dirs, a, c) => {
        for (const [df, dr] of dirs) {
          let x = f + df, y = r + dr;
          while (x >= 0 && x < 8 && y >= 0 && y < 8) {
            const p = b[y * 8 + x];
            if (p) { if (p === a || p === c) return true; break; }
            x += df; y += dr;
          }
        }
        return false;
      };
      return slide(DIAG, byWhite ? "B" : "b", byWhite ? "Q" : "q") || slide(ORTHO, byWhite ? "R" : "r", byWhite ? "Q" : "q");
    }
    inCheck(white = this.white) { const k = this.king(white); return k >= 0 && this.attacked(k, !white); }

    pseudo() {
      const out = [], b = this.b, w = this.white;
      const add = (from, to, extra) => out.push(Object.assign({ from, to }, extra));
      for (let sq = 0; sq < 64; sq++) {
        const p = b[sq]; if (!p || isWhite(p) !== w) continue;
        const f = sq & 7, r = sq >> 3, t = p.toLowerCase();
        if (t === "p") {
          const dr = w ? -1 : 1, startRow = w ? 6 : 1, lastRow = w ? 0 : 7;
          const push = (to, extra) => {
            if ((to >> 3) === lastRow) for (const pr of "qrbn") add(sq, to, Object.assign({ promo: pr }, extra));
            else add(sq, to, extra);
          };
          const one = (r + dr) * 8 + f;
          if (r + dr >= 0 && r + dr < 8 && !b[one]) {
            push(one);
            const two = (r + 2 * dr) * 8 + f;
            if (r === startRow && !b[two]) add(sq, two, { double: true });
          }
          for (const df of [-1, 1]) {
            const x = f + df, y = r + dr; if (x < 0 || x > 7 || y < 0 || y > 7) continue;
            const to = y * 8 + x, q = b[to];
            if (q && isWhite(q) !== w) push(to, { capture: q });
            else if (to === this.ep) add(sq, to, { ep: true, capture: w ? "p" : "P" });
          }
        } else if (t === "n" || t === "k") {
          for (const [df, dr] of t === "n" ? KN : KG) {
            const x = f + df, y = r + dr; if (x < 0 || x > 7 || y < 0 || y > 7) continue;
            const to = y * 8 + x, q = b[to];
            if (!q) add(sq, to); else if (isWhite(q) !== w) add(sq, to, { capture: q });
          }
        } else {
          const dirs = t === "b" ? DIAG : t === "r" ? ORTHO : DIAG.concat(ORTHO);
          for (const [df, dr] of dirs) {
            let x = f + df, y = r + dr;
            while (x >= 0 && x < 8 && y >= 0 && y < 8) {
              const to = y * 8 + x, q = b[to];
              if (!q) add(sq, to); else { if (isWhite(q) !== w) add(sq, to, { capture: q }); break; }
              x += df; y += dr;
            }
          }
        }
      }
      // castling (king and rook on their original squares, path empty, king not passing through check)
      const row = w ? 7 : 0, K = w ? "K" : "k", R = w ? "R" : "r", e = row * 8 + 4;
      if (b[e] === K && !this.attacked(e, !w)) {
        if (this.castling.includes(w ? "K" : "k") && b[e + 3] === R && !b[e + 1] && !b[e + 2] && !this.attacked(e + 1, !w) && !this.attacked(e + 2, !w))
          add(e, e + 2, { castle: "k" });
        if (this.castling.includes(w ? "Q" : "q") && b[e - 4] === R && !b[e - 1] && !b[e - 2] && !b[e - 3] && !this.attacked(e - 1, !w) && !this.attacked(e - 2, !w))
          add(e, e - 2, { castle: "q" });
      }
      return out;
    }
    play(m) {                                   // returns a new Position
      const p = this.clone(), b = p.b, w = this.white, pc = b[m.from];
      b[m.to] = m.promo ? (w ? m.promo.toUpperCase() : m.promo) : pc; b[m.from] = null;
      if (m.ep) b[(m.from & ~7) + (m.to & 7)] = null;
      if (m.castle) { const row = m.from & ~7; if (m.castle === "k") { b[row + 5] = b[row + 7]; b[row + 7] = null; } else { b[row + 3] = b[row]; b[row] = null; } }
      let c = p.castling;
      if (pc === "K") c = c.replace(/[KQ]/g, ""); else if (pc === "k") c = c.replace(/[kq]/g, "");
      const strip = (sq) => { if (sq === 63) c = c.replace("K", ""); if (sq === 56) c = c.replace("Q", ""); if (sq === 7) c = c.replace("k", ""); if (sq === 0) c = c.replace("q", ""); };
      strip(m.from); strip(m.to);
      p.castling = c;
      p.ep = m.double ? (m.from + m.to) / 2 : -1;
      p.half = pc.toLowerCase() === "p" || m.capture ? 0 : this.half + 1;
      if (!w) p.full = this.full + 1;
      p.turn = w ? "b" : "w";
      return p;
    }
    legal() {
      if (this._legal) return this._legal;
      const w = this.white;
      return (this._legal = this.pseudo().filter((m) => !this.play(m).inCheck(w)));
    }
    uci(m) { return name(m.from) + name(m.to) + (m.promo || ""); }
    find(uci) { return this.legal().find((m) => this.uci(m) === uci) || null; }
    san(m) {
      let s;
      const pc = this.b[m.from].toUpperCase();
      if (m.castle) s = m.castle === "k" ? "O-O" : "O-O-O";
      else if (pc === "P") s = (m.capture ? FILES[m.from & 7] + "x" : "") + name(m.to) + (m.promo ? "=" + m.promo.toUpperCase() : "");
      else {
        const rivals = this.legal().filter((o) => o !== m && o.to === m.to && this.b[o.from] === this.b[m.from]);
        let dis = "";
        if (rivals.length) {
          const sameFile = rivals.some((o) => (o.from & 7) === (m.from & 7)), sameRank = rivals.some((o) => (o.from >> 3) === (m.from >> 3));
          dis = !sameFile ? FILES[m.from & 7] : !sameRank ? name(m.from)[1] : name(m.from);
        }
        s = pc + dis + (m.capture ? "x" : "") + name(m.to);
      }
      const next = this.play(m);
      if (next.inCheck()) s += next.legal().length ? "+" : "#";
      return s;
    }
    fromSan(san) { const clean = san.replace(/[+#?!]+$/, ""); return this.legal().find((m) => this.san(m).replace(/[+#]$/, "") === clean) || null; }
    epLegal() { return this.ep >= 0 && this.legal().some((m) => m.ep); }
    fen() {
      let s = "";
      for (let r = 0; r < 8; r++) {
        let empty = 0;
        for (let f = 0; f < 8; f++) { const p = this.b[r * 8 + f]; if (!p) empty++; else { if (empty) s += empty; empty = 0; s += p; } }
        if (empty) s += empty; if (r < 7) s += "/";
      }
      return s + " " + this.turn + " " + (this.castling || "-") + " " + (this.epLegal() ? name(this.ep) : "-") + " " + this.half + " " + this.full;
    }
    key() { return this.fen().split(" ").slice(0, 4).join(" "); }
    insufficient() {
      const minors = [], others = [];
      this.b.forEach((p, i) => { if (!p || p.toLowerCase() === "k") return; if ("bnBN".includes(p)) minors.push([p, i]); else others.push(p); });
      if (others.length) return false;
      if (minors.length <= 1) return true;
      if (minors.every(([p]) => p.toLowerCase() === "b")) { const c = minors.map(([, i]) => ((i & 7) + (i >> 3)) % 2); return c.every((x) => x === c[0]); }
      return false;
    }
    status() {                                   // null while the game goes on
      const n = this.legal().length;
      if (!n) return this.inCheck() ? { over: true, result: this.white ? "0-1" : "1-0", reason: "checkmate" } : { over: true, result: "1/2-1/2", reason: "stalemate" };
      if (this.insufficient()) return { over: true, result: "1/2-1/2", reason: "insufficient material" };
      if (this.half >= 100) return { over: true, result: "1/2-1/2", reason: "50-move rule" };
      return null;
    }
  }
  const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

  // Static exchange: the most material the side to move can win by starting captures on `sq`
  // (always recapturing with the cheapest piece, and free to stop when continuing would lose).
  function seeGain(pos, sq) {
    const victim = pos.b[sq]; if (!victim) return 0;
    let best = null, bv = 99;
    for (const m of pos.legal()) {
      if (m.to !== sq || !m.capture || m.ep) continue;
      const v = VAL[pos.b[m.from].toLowerCase()];
      if (v < bv) { bv = v; best = m; }
    }
    if (!best) return 0;
    const promoBonus = best.promo ? VAL[best.promo] - 1 : 0;
    return Math.max(0, VAL[victim.toLowerCase()] + promoBonus - seeGain(best ? pos.play(best) : pos, sq));
  }
  function passTurn(pos) { const p = pos.clone(); p.turn = pos.white ? "b" : "w"; p.ep = -1; return p; }

  // Material (in pawns) that move `m` offers the opponent, net of what it captures and of anything that
  // was already hanging before the move. Returns null unless at least a minor piece for a pawn (2+) is offered.
  function sacrifice(pos, m) {
    // `before` asks "what could the opponent already capture?"; still meaningful when the mover is in check,
    // because only captures on one square are explored.
    const me = pos.white, next = pos.play(m), before = passTurn(pos);
    const captured = m.capture ? VAL[m.capture.toLowerCase()] : 0;
    let worst = 0, what = null;
    next.b.forEach((pc, sq) => {
      if (!pc || isWhite(pc) !== me) return;
      const t = pc.toLowerCase(); if (t === "p" || t === "k") return;
      const gain = seeGain(next, sq); if (!gain) return;
      // a piece that was already en prise isn't being sacrificed now (covers desperado moves too)
      const origin = sq === m.to ? m.from : sq;
      const prior = before && (sq === m.to || pos.b[sq] === pc) ? seeGain(before, origin) : 0;
      if (gain - prior > worst) { worst = gain - prior; what = { sq, piece: pc }; }
    });
    const net = worst - captured;
    return net >= 2 ? { points: net, sq: name(what.sq), piece: what.piece } : null;
  }

  function perft(pos, depth) {
    if (depth === 0) return 1;
    const moves = pos.legal(); if (depth === 1) return moves.length;
    let n = 0; for (const m of moves) n += perft(pos.play(m), depth - 1); return n;
  }
  // Squares a piece could reach by its movement pattern alone (blockers ignored), for premoves.
  function premoves(pos, white) {
    const out = [], b = pos.b;
    const add = (from, f, r) => {
      if (f < 0 || f > 7 || r < 0 || r > 7) return; const to = r * 8 + f, q = b[to];
      if (q && isWhite(q) === white) return;
      const pc = b[from].toLowerCase(), last = white ? 0 : 7;
      out.push(pc === "p" && r === last ? { from, to, promo: "q" } : { from, to });
    };
    for (let sq = 0; sq < 64; sq++) {
      const p = b[sq]; if (!p || isWhite(p) !== white) continue;
      const f = sq & 7, r = sq >> 3, t = p.toLowerCase();
      if (t === "p") {
        const dr = white ? -1 : 1; add(sq, f, r + dr); add(sq, f - 1, r + dr); add(sq, f + 1, r + dr);
        if (r === (white ? 6 : 1)) add(sq, f, r + 2 * dr);
      } else if (t === "n" || t === "k") {
        for (const [df, dr] of t === "n" ? KN : KG) add(sq, f + df, r + dr);
        if (t === "k" && sq === (white ? 60 : 4)) {
          if (pos.castling.includes(white ? "K" : "k")) add(sq, 6, r);
          if (pos.castling.includes(white ? "Q" : "q")) add(sq, 2, r);
        }
      } else {
        for (const [df, dr] of t === "b" ? DIAG : t === "r" ? ORTHO : DIAG.concat(ORTHO))
          for (let x = f + df, y = r + dr; x >= 0 && x < 8 && y >= 0 && y < 8; x += df, y += dr) add(sq, x, y);
      }
    }
    return out;
  }

  const Chess = { Position, START, perft, name, parseSq, VAL, seeGain, sacrifice, premoves };
  if (typeof module !== "undefined" && module.exports) module.exports = Chess; else root.Chess = Chess;
})(this);

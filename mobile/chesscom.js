// ================================================================== mobile: chess.com client and the local store (chesscom.py)
const CC = { USER_RE: /^[A-Za-z0-9_-]{3,25}$/, TTL: 120, offline: false };

class NotFound extends Error { constructor(m) { super(m); this.notFound = true; } }

CC.json = async function (url, timeout = 15000) {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await fetch(url, { headers: { Accept: "application/json" }, signal: ctl.signal, cache: "no-store" });
    if (r.status === 404 || r.status === 410) throw new NotFound(url);
    if (!r.ok) throw new Error("HTTP " + r.status);
    return await r.json();
  } catch (e) {
    if (e.name === "AbortError") throw new Error("timed out");
    throw e;
  } finally { clearTimeout(timer); }
};

CC.profile = async function (username) {
  if (!this.USER_RE.test(username || "")) throw new Error("That doesn't look like a chess.com username.");
  let p;
  try { p = await this.json("https://api.chess.com/pub/player/" + username.toLowerCase()); }
  catch (e) { if (e.notFound) throw new NotFound(`No chess.com player called “${username}”.`); throw e; }
  return { username: p.username || username, name: p.name ?? null, avatar: p.avatar ?? null, url: p.url ?? null,
    country: (p.country || "").split("/").pop() || null };
};

// ------------------------------------------------------------------ accuracy (same fitted model as the desktop)
const CC_K = 0.0019, CC_A = 82.0, CC_B = -0.13, CC_MODEL = 2;
function ccWin(cp) { cp = Math.max(-1000, Math.min(1000, cp)); return 50 + 50 * (2 / (1 + Math.exp(-CC_K * cp)) - 1); }
function ccMoveAcc(before, after) {
  const drop = before - after;
  if (drop <= 0) return 100.0;
  return Math.max(0, Math.min(100, CC_A * Math.exp(CC_B * drop) + (99 - CC_A) + 1));
}
function pyRound1(x) { return Number(x.toFixed(1)); }
CC.accuracies = function (review) {
  const wp = review.plies.map((p) => ccWin(p.ev)).concat([ccWin(review.finalEv)]);
  if (wp.length < 2) return [null, null];
  const out = {};
  for (const color of [true, false]) {
    const acc = [];
    review.plies.forEach((p, i) => {
      if (p.w !== color) return;
      acc.push(color ? ccMoveAcc(wp[i], wp[i + 1]) : ccMoveAcc(100 - wp[i], 100 - wp[i + 1]));
    });
    out[color] = acc.length ? pyRound1(acc.length / acc.reduce((a, x) => a + 1 / Math.max(x, 1e-6), 0)) : null;
  }
  return [out[true], out[false]];
};

// ------------------------------------------------------------------ store
const DB = {
  config() {
    const cfg = Store.json("config.json", {});
    if (!("explorer" in cfg)) cfg.explorer = true;
    if (!("accounts" in cfg)) {
      const u = cfg.username;
      cfg.accounts = u ? [{ username: u, avatar: cfg.profile && typeof cfg.profile === "object" ? cfg.profile.avatar ?? null : null }] : [];
    } else cfg.accounts = cleanAccounts(cfg.accounts);
    return cfg;
  },
  saveConfig(cfg) { if ("accounts" in cfg) cfg.accounts = cleanAccounts(cfg.accounts); Store.writeJson("config.json", cfg); },

  rpath(gid) { if (!/^[A-Za-z0-9_-]{1,40}$/.test(gid || "")) throw new Error("bad game id"); return "reviews/" + gid + ".json"; },
  index() { return Store.json("reviews/index.json", {}); },
  hasReview(gid) { return Store.exists(this.rpath(gid)); },
  loadReview(gid) { return Store.json(this.rpath(gid), null); },
  saveReview(gid, review, meta) {
    const [w, b] = CC.accuracies(review);
    Store.writeJson(this.rpath(gid), review);
    const idx = this.index();
    idx[gid] = Object.assign({}, meta || {}, { accW: w, accB: b, reviewedAt: Math.floor(Date.now() / 1000) });
    Store.writeJson("reviews/index.json", idx);
  },
  refreshAccuracies() {
    if (Store.json("reviews/acc_model.json", {}).v === CC_MODEL) return 0;
    let n = 0; const idx = this.index();
    for (const [gid, meta] of Object.entries(idx)) {
      const r = Store.json(this.rpath(gid), null);
      if (r && r.plies && r.plies.length) { [meta.accW, meta.accB] = CC.accuracies(r); n++; }
    }
    Store.writeJson("reviews/index.json", idx); Store.writeJson("reviews/acc_model.json", { v: CC_MODEL });
    return n;
  },

  udir(user) { return "archives/" + user.toLowerCase(); },
  async months(user) {
    const path = this.udir(user) + "/_months.json";
    let cached = Store.json(path, null);
    if (!CC.offline && (cached == null || Date.now() - Store.mtime(path) > CC.TTL * 1000)) {
      try {
        cached = (await CC.json(`https://api.chess.com/pub/player/${user.toLowerCase()}/games/archives`)).archives;
        Store.writeJson(path, cached);
      } catch (e) {
        if (e.notFound) throw new NotFound(`No chess.com player called “${user}”.`);
        if (cached == null) throw e;
      }
    }
    if (cached == null) cached = Store.list(this.udir(user)).filter((f) => /^\d{4}-\d{2}\.json$/.test(f)).map((f) => "/" + f.slice(0, -5).replace("-", "/"));
    return cached;
  },
  async monthGames(user, url) {
    const ym = url.replace(/\/+$/, "").split("/").slice(-2).join("-"), path = this.udir(user) + "/" + ym + ".json";
    const now = new Date(), cur = now.getUTCFullYear() + "/" + String(now.getUTCMonth() + 1).padStart(2, "0");
    const mt = Store.mtime(path), current = url.endsWith(cur);
    const fresh = mt > 0 && !(current && Date.now() - mt > CC.TTL * 1000);
    if (fresh || CC.offline) return [ym, (Store.json(path, { games: [] }).games) || []];
    let data;
    try { data = await CC.json(url); Store.writeJson(path, data); }
    catch (e) { data = Store.json(path, { games: [] }); }
    return [ym, data.games || []];
  },
  pulled(user) { return Store.json(this.udir(user) + "/_pulled.json", []); },
  async pull(user, count, skipIds, onlyNewer) {
    count = Math.max(1, Math.min(50, parseInt(count, 10) || 20));
    const have = this.pulled(user), taken = new Set(have.map((p) => p.id).concat([...skipIds]));
    const cut = onlyNewer ? Math.max(0, ...have.map((p) => p.end || 0)) : 0, added = [];
    const months = await this.months(user);
    const cutYm = cut ? new Date(cut * 1000).toISOString().slice(0, 7) : "";
    for (const url of months.slice().reverse()) {
      if (onlyNewer && cutYm && url.replace(/\/+$/, "").split("/").slice(-2).join("-") < cutYm) break;
      const [ym, games] = await this.monthGames(user, url);
      for (const g of games.slice().sort((a, b) => (b.end_time || 0) - (a.end_time || 0))) {
        const gid = gameId(g);
        if (gid && !taken.has(gid) && g.pgn && (g.end_time || 0) > cut) {
          added.push({ id: gid, month: ym, end: g.end_time ?? null }); taken.add(gid);
          this.keepGame(user, g);
          if (added.length >= count) break;
        }
      }
      if (added.length >= count) break;
    }
    Store.writeJson(this.udir(user) + "/_pulled.json", have.concat(added));
    return added;
  },
  // every pulled game is also kept on its own, so the big month files are only a cache
  gameCache: new Map(),
  keepGame(user, g) { const gid = gameId(g); Store.writeJson(this.udir(user) + "/_games/" + gid + ".json", g); this.gameCache.set(user.toLowerCase() + "/" + gid, g); },
  pulledGames(user) {
    const out = [], missing = {}, u = user.toLowerCase();
    for (const p of this.pulled(user)) {
      const key = u + "/" + p.id;
      let g = this.gameCache.get(key);
      if (!g) { g = Store.json(this.udir(user) + "/_games/" + p.id + ".json", null); if (g) this.gameCache.set(key, g); }
      if (g) out.push(g); else (missing[p.month] = missing[p.month] || new Set()).add(p.id);
    }
    for (const [ym, ids] of Object.entries(missing)) {
      for (const g of (Store.json(this.udir(user) + "/" + ym + ".json", { games: [] }).games || [])) {
        if (ids.has(gameId(g))) { this.keepGame(user, g); out.push(g); }
      }
    }
    return out;
  },
  findGame(user, gid) {
    const g = this.pulledGames(user).find((x) => gameId(x) === gid);
    if (!g) throw new NotFound("game not found among your pulled games");
    return g;
  },
  cleanCache(maxAgeDays = 7) {
    let freed = 0; const cutoff = Date.now() - maxAgeDays * 86400000;
    for (const user of Store.list("archives")) {
      const udir = "archives/" + user; if (!Store.list(udir).length) continue;
      this.pulledGames(user);
      for (const f of Store.list(udir)) {
        const p = udir + "/" + f;
        if (/^\d{4}-\d{2}\.json$/.test(f) && Store.mtime(p) < cutoff) { freed += Store.size(p); Store.remove(p); }
      }
    }
    return freed;
  },
  storage() {
    let cache = 0, games = 0;
    for (const user of Store.list("archives")) {
      const udir = "archives/" + user, g = Store.size(udir + "/_games");
      games += g; cache += Store.size(udir) - g;
    }
    const total = Store.size(""), reviews = Store.size("reviews");
    const reviewCount = Store.list("reviews").filter((f) => f.endsWith(".json") && f !== "index.json" && f !== "acc_model.json").length;
    return { total, reviews, reviewCount, games, cache, other: Math.max(0, total - reviews - games - cache) };
  },
};

function cleanAccounts(list) {
  const seen = new Set(), out = [];
  for (const a of list || []) {
    if (a && typeof a === "object" && a.username) {
      const k = a.username.toLowerCase();
      if (!seen.has(k)) { seen.add(k); out.push({ username: a.username, avatar: a.avatar ?? null }); }
    }
  }
  return out;
}

// ------------------------------------------------------------------ summaries for the game list
function gameId(g) { return (g.url || "").replace(/\/+$/, "").split("/").pop() || g.uuid || ""; }

function ccOpening(ecoUrl) {
  if (!ecoUrl) return [null, 0];
  let slug = ecoUrl.replace(/\/+$/, "").split("/").pop(), book = 0;
  const m = /-(\d+)\.(\.\.)?([A-Za-z0-9+#=]+)$/.exec(slug);
  if (m) { book = 2 * (+m[1] - 1) + (m[2] ? 2 : 1); slug = slug.slice(0, m.index); }
  let name = slug.replace(/-/g, " ").replace(/Queens/g, "Queen's").replace(/Kings/g, "King's").trim();
  name = name.split(/\s\d+\./)[0].trim();
  return [name, book];
}

const RESULT_WORDS = { checkmated: "checkmate", timeout: "time", resigned: "resignation", abandoned: "abandonment",
  stalemate: "stalemate", repetition: "repetition", agreed: "agreement", insufficient: "insufficient material",
  timevsinsufficient: "timeout vs insufficient material", "50move": "50-move rule" };

// The part of a summary that only depends on the game itself is kept (memory + one file per account), so the game list
// opens without reading a hundred PGNs again.
const SUMM = { mem: new Map(), loaded: new Set(), dirty: new Set(), V: 1 };
SUMM.path = (user) => DB.udir(user) + "/_summaries.json";
SUMM.load = function (user) {
  const u = user.toLowerCase(); if (this.loaded.has(u)) return; this.loaded.add(u);
  const f = Store.json(this.path(user), null);
  if (f && f.v === this.V) for (const [k, s] of Object.entries(f.s || {})) this.mem.set(k, s);
};
SUMM.flush = function (user) {
  const u = user.toLowerCase(); if (!this.dirty.has(u)) return; this.dirty.delete(u);
  const s = {}; for (const [k, v] of this.mem) if (k.endsWith("|" + u)) s[k] = v;
  Store.writeJson(this.path(user), { v: this.V, s });
};
function baseSummary(g, user) {
  const pgn = g.pgn || "", gid = gameId(g), key = gid + "|" + pgn.length + "|" + user.toLowerCase();
  let s = SUMM.mem.get(key);
  if (s) return s;
  SUMM.dirty.add(user.toLowerCase());
  const head = PGN.headers(pgn);
  let plies = 0, ucis = [];
  try {
    const r = PGN.read(pgn, Openings.maxPlies + 1);
    ucis = r.moves.map((x) => x.uci);
    plies = r.error ? r.moves.length : r.total;
  } catch (e) { plies = 0; }
  const w = g.white || {}, b = g.black || {};
  const meWhite = (w.username || "").toLowerCase() === user.toLowerCase();
  const [mine, theirs] = meWhite ? [w, b] : [b, w];
  const res = mine.result === "win" ? "W" : theirs.result === "win" ? "L" : "D";
  const loser = res === "W" ? theirs : res === "L" ? mine : null;
  const how = loser ? RESULT_WORDS[loser.result] ?? loser.result ?? null : RESULT_WORDS[mine.result] ?? mine.result ?? null;
  let [opening, book] = ccOpening(head.ECOUrl);
  if (ucis.length) {
    book = Math.max(book, Openings.bookPlies(ucis));
    if (!opening) { const op = Openings.openingOf(ucis); if (op) opening = op[1]; }
  }
  s = { id: gid, source: "chesscom", url: g.url ?? null, end: g.end_time ?? null,
    timeClass: g.time_class ?? null, timeControl: g.time_control ?? null, rated: g.rated ?? null,
    white: { name: w.username ?? null, rating: w.rating ?? null, result: w.result ?? null },
    black: { name: b.username ?? null, rating: b.rating ?? null, result: b.result ?? null },
    myWhite: meWhite, result: res, how, termination: head.Termination || "",
    opening: opening ?? null, eco: head.ECO ?? null, bookPlies: book, plies, fen: g.fen ?? null, ccAccuracy: g.accuracies ?? null };
  SUMM.mem.set(key, s);
  return s;
}
function summarize(g, user, idx) {
  const s = Object.assign({}, baseSummary(g, user)), local = idx[s.id];
  s.reviewed = !!local; s.accW = local ? local.accW ?? null : null; s.accB = local ? local.accB ?? null : null;
  return s;
}

function summaryFromReview(gid, r) {
  if (r.meta) return Object.assign({}, r.meta, { id: gid });
  const res = r.result;
  const mine = (res === "1-0") === r.myWhite && res !== "1/2-1/2" ? "W" : res === "1/2-1/2" ? "D" : "L";
  const dm = /^(\d{4})\.(\d{2})\.(\d{2})$/.exec(r.date || "");
  const end = dm ? Math.floor(new Date(+dm[1], +dm[2] - 1, +dm[3]).getTime() / 1000) : 0;
  const tc = r.timeControl || "", b0 = tc.split("+")[0], base = /^\d+$/.test(b0) ? +b0 : 0;
  const tclass = base && base < 180 ? "bullet" : base && base < 600 ? "blitz" : base ? "rapid" : "daily";
  const ucis = (r.plies || []).filter((p) => p.uci).map((p) => p.uci);
  let opening = null, book = 0;
  if (ucis.length) { book = Math.max(0, Openings.bookPlies(ucis)); const op = Openings.openingOf(ucis); if (op) opening = op[1]; }
  return { id: gid, source: r.source || "chesscom", url: r.link ?? null, end, timeClass: tclass, timeControl: tc,
    white: { name: r.white }, black: { name: r.black }, myWhite: r.myWhite, result: mine,
    termination: r.termination || "", opening, bookPlies: book, plies: (r.plies || []).length, fen: r.finalFen ?? null };
}

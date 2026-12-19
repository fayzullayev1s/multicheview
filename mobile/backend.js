// ================================================================== mobile: the desktop server's /api/* inside the page (trainer.py)
// On the phone there is no Python server: api() is answered here, by the same rules, with Stockfish behind MCEngine and
// the data files behind MCStore. The rest of the page does not know the difference.
const MOBILE = { version: "", levels: null, jobs: new Map(), running: new Map(), reviewChain: Promise.resolve(), players: new Map(), avatars: null,
  rebook: { running: false, done: 0, total: 0, changed: 0 }, assets: { pieces: null, scenes: [] } };
MOBILE.version = UCI.device.version || "";

const LEVELS = [
  { name: "Level 1", elo: "about 400", depth: 1, multipv: 12, temp: 380, random: 0.15 },
  { name: "Level 2", elo: "about 600", depth: 1, multipv: 10, temp: 240, random: 0.07 },
  { name: "Level 3", elo: "about 800", depth: 2, multipv: 8, temp: 150, random: 0.03 },
  { name: "Level 4", elo: "about 1000", depth: 4, multipv: 6, temp: 90 },
  { name: "Level 5", elo: "about 1200", depth: 6, multipv: 5, temp: 55 },
  { name: "Level 6", elo: "about 1400", uci_elo: 1400 },
  { name: "Level 7", elo: "about 1700", uci_elo: 1700 },
  { name: "Level 8", elo: "about 2000", uci_elo: 2000 },
  { name: "Level 9", elo: "about 2400", uci_elo: 2400 },
  { name: "Level 10", elo: "about 2600", uci_elo: 2600 },
  { name: "Level 11", elo: "about 2800", uci_elo: 2800 },
  { name: "Level 12", elo: "about 3000", uci_elo: 3000 },
  { name: "Level 13", elo: "about 3190 (top of the scale)", uci_elo: 3190 },
  { name: "Level 14", elo: "full strength", full: true, time: 0.6 },
  { name: "Level 15", elo: "maximum (3 s a move)", full: true, time: 3.0 },
];
const NO_MOVES = "No moves were played in this game, so there is nothing to review.";

class ApiError extends Error { constructor(m, status) { super(m); this.status = status || 400; } }
const jcopy = (o) => (o == null ? o : JSON.parse(JSON.stringify(o)));

function reviewDepth() { const d = parseInt(DB.config().depth ?? 16, 10); return Math.max(10, Math.min(22, isNaN(d) ? 16 : d)); }
function configureExplorer(cfg) { Explorer.enabled = cfg.explorer !== false && !CC.offline; Explorer.token = cfg.lichessToken || null; }
function publicConfig(cfg) { const c = Object.assign({}, cfg); c.hasLichessToken = !!c.lichessToken; delete c.lichessToken; return c; }

// ------------------------------------------------------------------ live analysis and the bot
async function mAnalyse(fen, multipv = 3, ms = 400, live = false) {
  const pos = new Chess.Position(fen);
  if (gameOver(pos)) return { lines: [], over: true };
  multipv = Math.max(1, Math.min(parseInt(multipv, 10) || 3, 5, pos.legal().length));
  const time = Math.max(0.05, Math.min(+ms || 400, 4000) / 1000);
  const r = await UCI.search({ fen, go: goArgs({ time }), multipv, kind: live ? "live" : "fg" });
  const lines = r.lines.filter((l) => l.pv.length).map((l) => ({ cp: l.cp, mate: l.mate, pv: l.pv.slice(0, 12) }));
  return { depth: r.lines.length ? r.lines[0].depth : 0, lines, partial: r.partial || undefined };
}

function weightedChoice(items, weights) {
  const total = weights.reduce((a, b) => a + b, 0); let x = Math.random() * total;
  for (let i = 0; i < items.length; i++) { x -= weights[i]; if (x <= 0) return items[i]; }
  return items[items.length - 1];
}
async function botMove(fen, level) {
  const pos = new Chess.Position(fen), legal = pos.legal();
  if (!legal.length) return null;
  const L = LEVELS[Math.max(1, Math.min(parseInt(level, 10) || 4, LEVELS.length)) - 1];
  if (L.random && Math.random() < L.random) return pos.uci(legal[Math.floor(Math.random() * legal.length)]);
  if (L.depth) {
    const r = await UCI.search({ fen, go: "depth " + L.depth, multipv: Math.min(L.multipv, legal.length), kind: "fg" });
    const cands = r.lines.filter((l) => l.pv.length).map((l) => [l.pv[0], Math.max(-2000, Math.min(2000, pos.white ? l.w : -l.w))]);
    if (!cands.length) return pos.uci(legal[Math.floor(Math.random() * legal.length)]);
    const best = Math.max(...cands.map((c) => c[1]));
    return weightedChoice(cands.map((c) => c[0]), cands.map((c) => Math.exp((c[1] - best) / L.temp)));
  }
  let r;
  if (L.uci_elo) {
    const e = L.uci_elo, t = e < 2400 ? 0.3 : e < 2800 ? 0.6 : e < 3100 ? 1.0 : 1.5;
    r = await UCI.search({ fen, go: goArgs({ time: t }), multipv: 1, kind: "fg", options: { UCI_LimitStrength: true, UCI_Elo: e } });
  } else r = await UCI.search({ fen, go: goArgs({ time: L.time || 0.6 }), multipv: 1, kind: "fg" });
  return r.best;
}

// ------------------------------------------------------------------ reviews (one at a time, in the background)
class JobCancelled extends Error {}
function pruneJobs(keep = 12) {
  for (const [id, j] of MOBILE.jobs) { if (MOBILE.jobs.size <= keep) break; if (j.done) MOBILE.jobs.delete(id); }
}
function newJob(extra) {
  pruneJobs();
  const id = Math.random().toString(16).slice(2, 14).padEnd(12, "0");
  const job = Object.assign({ id, done: false, progress: [0, 0], stage: "moves" }, extra);
  MOBILE.jobs.set(id, job);
  return job;
}
// runs fn after the review before it has finished (python REVIEW_QUEUE)
function queued(fn) { const run = MOBILE.reviewChain.then(fn, fn); MOBILE.reviewChain = run.catch(() => {}); return run; }
const today = () => { const d = new Date(); return d.getFullYear() + "." + String(d.getMonth() + 1).padStart(2, "0") + "." + String(d.getDate()).padStart(2, "0"); };

async function bookOf(ucis) {
  let exp = 0; try { exp = await Openings.bookPliesExplorer(ucis); } catch (e) { exp = 0; }
  return Math.max(Openings.bookPlies(ucis), exp);
}

async function ccReviewJob(job, gid) {
  const depth = reviewDepth();
  const check = () => { if (job.cancel) throw new JobCancelled(); };
  let t0 = Date.now();
  try {
    const user = DB.config().username;
    if (!user) throw new Error("Set your chess.com username first.");
    const raw = DB.findGame(user, gid), game = PGN.read(raw.pgn || "");
    const total = game.moves.length;
    if (!total) throw new Error(NO_MOVES);
    job.progress = [0, total]; job.stage = "queued";
    await queued(async () => {
      job.stage = "moves"; check(); t0 = Date.now();
      const res = await AG.analyzeGame(game, user.toLowerCase(), depth, { multipv: 2, progress: (i, n) => { check(); job.progress = [i, n]; } });
      if (!res) throw new Error("This game isn't one of yours.");
      job.progress = [total, total]; job.stage = "mistakes";
      await AG.enrich(res, depth, check);
      const meta = summarize(raw, user, {}), ucis = res.plies.filter((p) => p.uci).map((p) => p.uci);
      let exp = 0; try { exp = await Openings.bookPliesExplorer(ucis); } catch (e) { exp = 0; }
      const book = Math.max(meta.bookPlies || 0, res.bookPlies || 0, exp);
      meta.bookPlies = book; res.bookPlies = book;
      Object.assign(res, { id: gid, source: "chesscom", meta, depth });
      DB.saveReview(gid, res, { source: "chesscom" });
      MOBILE.players.delete(gid);
      console.log(`[mc] review ${gid}: ${total} plies, depth ${depth}, ${Math.round((Date.now() - t0) / 1000)} s, threads ${UCI.threads}`);
    });
    Object.assign(job, { done: true, gameId: gid });
  } catch (e) {
    if (e instanceof JobCancelled || e.message === "cancelled") Object.assign(job, { done: true, cancelled: true });
    else Object.assign(job, { done: true, error: e.message || String(e) });
  } finally { MOBILE.running.delete(gid); }
}

async function playedReviewJob(job, p) {
  const depth = reviewDepth();
  const check = () => { if (job.cancel) throw new JobCancelled(); };
  try {
    const headers = { Event: "Trainer game", Site: "Local", Date: today(), White: p.white, Black: p.black, Result: p.result || "*", Termination: p.termination || "" };
    if (p.timeControl) headers.TimeControl = p.timeControl;
    let pos = new Chess.Position(Chess.START); const start = pos, moves = [], clocks = p.clocks || [];
    (p.moves || []).forEach((u, i) => {
      const m = pos.find(u); if (!m) throw new Error(`illegal move ${u} at ply ${i}`);
      const next = pos.play(m);
      moves.push({ san: PGN.san(pos, m, next), uci: u, clk: i < clocks.length && clocks[i] != null ? +clocks[i] : null, fen: pos.fen(), n: pos.full, w: pos.white, m, pos });
      pos = next;
    });
    const game = { headers, start, moves, final: pos };
    job.stage = "queued";
    let res;
    await queued(async () => {
      job.stage = "moves"; check();
      res = await AG.analyzeGame(game, String(p.me || "").toLowerCase(), depth, { progress: (i, n) => { check(); job.progress = [i, n]; } });
      if (!res) throw new Error("This game isn't one of yours.");
      job.progress = [moves.length, moves.length]; job.stage = "mistakes";
      await AG.enrich(res, depth, check);
    });
    res.source = "played"; res.id = "pl-" + job.id; res.level = p.level ?? null;
    const ucis = p.moves || [], book = await bookOf(ucis), op = Openings.openingOf(ucis);
    const summary = { id: res.id, source: "played", end: Math.floor(Date.now() / 1000), timeClass: "bot", timeControl: p.timeControl || "-",
      white: { name: p.white }, black: { name: p.black }, myWhite: res.myWhite,
      result: res.result === "1/2-1/2" ? "D" : (res.result === "1-0") === res.myWhite ? "W" : "L",
      termination: res.termination, plies: res.plies.length, fen: res.finalFen, opening: op ? op[1] : null, eco: op ? op[0] : null, bookPlies: book };
    res.meta = summary;
    DB.saveReview(res.id, res, { source: "played", summary });
    Object.assign(job, { done: true, game: res, gameId: res.id });
  } catch (e) {
    if (e instanceof JobCancelled || e.message === "cancelled") Object.assign(job, { done: true, cancelled: true });
    else Object.assign(job, { done: true, error: e.message || String(e) });
  }
}

// ------------------------------------------------------------------ game list
function players(gid, meta) {
  if (!MOBILE.players.has(gid)) {
    let names;
    if (meta.summary) names = [meta.summary.white.name, meta.summary.black.name];
    else { const r = DB.loadReview(gid) || {}; names = [r.white || "", r.black || ""]; }
    MOBILE.players.set(gid, names.map((n) => (n || "").toLowerCase()));
  }
  return MOBILE.players.get(gid);
}
const isMine = (gid, meta, user) => !!user && players(gid, meta).includes(user.toLowerCase());

function mHistory() {
  const cfg = DB.config(), user = cfg.username;
  if (!user) return { user: null, games: [] };
  const idx = DB.index(), games = [], seen = new Set();
  SUMM.load(user);
  for (const g of DB.pulledGames(user)) { const s = summarize(g, user, idx); games.push(s); seen.add(s.id); }
  for (const [gid, meta] of Object.entries(idx)) {
    if (seen.has(gid) || !isMine(gid, meta, user)) continue;
    let s;
    if (meta.source === "played" && meta.summary) s = Object.assign({}, meta.summary);
    else { const r = DB.loadReview(gid); if (!r) continue; s = summaryFromReview(gid, r); }
    Object.assign(s, { reviewed: true, accW: meta.accW ?? null, accB: meta.accB ?? null });
    games.push(s);
  }
  for (const g of games) g.reviewing = MOBILE.running.has(g.id);
  games.sort((a, b) => (b.end || 0) - (a.end || 0));
  SUMM.flush(user);
  return { user, profile: cfg.profile ?? null, offline: CC.offline, games, pulled: DB.pulled(user).length };
}

function gameMoves(gid) {
  const user = DB.config().username, raw = DB.findGame(user, gid), game = PGN.read(raw.pgn || "");
  const plies = game.moves.map((m) => ({ fen: m.fen, n: m.n, w: m.w, san: m.san, uci: m.uci, clk: m.clk }));
  const meta = summarize(raw, user, DB.index()), h = game.headers;
  return { id: gid, source: "chesscom", meta, plies, finalFen: game.final.fen(), white: h.White ?? null, black: h.Black ?? null,
    result: h.Result ?? null, termination: h.Termination || "", date: h.Date ?? null, timeControl: h.TimeControl || "", myWhite: meta.myWhite, unreviewed: true };
}

async function opponentAvatar(name) {
  if (!name || !/^[a-z0-9_-]{2,40}$/.test(name)) return null;
  if (!MOBILE.avatars) MOBILE.avatars = Store.json("avatars.json", {});
  if (name in MOBILE.avatars) return MOBILE.avatars[name];
  if (CC.offline) return null;
  let url;
  try { url = (await CC.profile(name)).avatar; } catch (e) { return null; }
  MOBILE.avatars[name] = url ?? null;
  try { Store.writeJson("avatars.json", MOBILE.avatars); } catch (e) { /* not important */ }
  return url ?? null;
}

// ------------------------------------------------------------------ settings
async function saveConfig(p) {
  const cfg = Object.assign({}, DB.config());
  if (typeof p.removeAccount === "string") {
    const rem = p.removeAccount.trim().toLowerCase();
    const remaining = (cfg.accounts || []).filter((a) => (a.username || "").toLowerCase() !== rem);
    cfg.accounts = remaining;
    if ((cfg.username || "").toLowerCase() === rem) {
      if (remaining.length) {
        const next = remaining[0].username;
        let prof; try { prof = await CC.profile(next); } catch (e) { prof = { username: next, avatar: remaining[0].avatar }; }
        cfg.username = prof.username; cfg.profile = prof; remaining[0].avatar = prof.avatar ?? null;
      } else { cfg.username = null; cfg.profile = null; }
    }
  }
  if (typeof p.username === "string" && p.username.trim()) {
    const nu = p.username.trim();
    let prof;
    try { prof = await CC.profile(nu); }
    catch (e) {
      const known = (cfg.accounts || []).find((a) => (a.username || "").toLowerCase() === nu.toLowerCase());
      if (e.notFound || e.message.startsWith("That doesn't")) throw e;
      if (known) prof = { username: known.username, avatar: known.avatar };            // no internet: switch to an account we know
      else if ((cfg.username || "").toLowerCase() === nu.toLowerCase() && cfg.profile) prof = cfg.profile;
      else throw new Error("Couldn't reach chess.com: " + e.message);
    }
    cfg.username = prof.username; cfg.profile = prof;
    const accounts = cfg.accounts || [];
    const acc = accounts.find((a) => (a.username || "").toLowerCase() === prof.username.toLowerCase());
    if (acc) { acc.username = prof.username; acc.avatar = prof.avatar ?? null; } else accounts.push({ username: prof.username, avatar: prof.avatar ?? null });
    cfg.accounts = accounts;
  }
  if ("explorer" in p) cfg.explorer = !!p.explorer;
  if ("depth" in p) cfg.depth = Math.max(10, Math.min(22, parseInt(p.depth, 10) || 16));
  if ("lichessToken" in p) { const tok = typeof p.lichessToken === "string" ? p.lichessToken.trim() : ""; if (tok) cfg.lichessToken = tok; else delete cfg.lichessToken; }
  DB.saveConfig(cfg); configureExplorer(cfg);
  return publicConfig(cfg);
}

// ------------------------------------------------------------------ piece sets and photos
const PIECE_NAMES = ["w", "b"].flatMap((c) => "KQRBNP".split("").map((p) => c + p));
function listPieceSets() {
  const base = MOBILE.assets.pieces || { sets: [], ext: {}, ver: {} };
  const ext = Object.assign({}, base.ext), ver = Object.assign({}, base.ver), custom = [];
  for (const name of Store.list("pieces")) {
    if (!/^[a-z0-9-]+$/.test(name)) continue;
    const files = new Set(Store.list("pieces/" + name));
    for (const e of ["svg", "png"]) {
      if (PIECE_NAMES.every((n) => files.has(n + "." + e))) {
        ext[name] = e; ver[name] = Math.floor(Store.mtime("pieces/" + name + "/wK." + e) / 1000); custom.push(name); break;
      }
    }
  }
  return { sets: Object.keys(ext).sort(), ext, ver, custom: custom.sort() };
}
function savePieceSet(name, files) {
  const slug = String(name).trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 24);
  if (slug.length < 2) throw new Error("Give the set a name (letters and numbers).");
  if (slug === "classic" || (MOBILE.assets.pieces && MOBILE.assets.pieces.ext[slug])) throw new Error("A built-in set already uses that name; pick another.");
  const exts = new Set(Object.keys(files).map((k) => k.split(".").pop().toLowerCase()));
  if (exts.size !== 1 || ![...exts].every((e) => e === "svg" || e === "png")) throw new Error("Use twelve .svg files or twelve .png files, not a mix.");
  const ext = [...exts][0], data = {};
  for (const [key, val] of Object.entries(files)) {
    const m = /^([wb])([kqrbnp])\.(svg|png)$/.exec(key.toLowerCase());
    if (!m) throw new Error("Unknown file name: " + key);
    const b64 = String(val).split(",").pop();
    if (b64.length * 0.75 > 1500000) throw new Error(key + " is too big (max 1.5 MB).");
    const head = atob(b64.slice(0, 5464));
    if (ext === "png" && !head.startsWith("\x89PNG\r\n\x1a\n")) throw new Error(key + " is not a PNG image.");
    if (ext === "svg" && !/<svg/i.test(head) && !/<svg/i.test(atob(b64))) throw new Error(key + " is not an SVG image.");
    data[m[1] + m[2].toUpperCase()] = b64;
  }
  const missing = PIECE_NAMES.filter((n) => !data[n]);
  if (missing.length) throw new Error("Missing: " + missing.map((n) => n + "." + ext).join(", "));
  Store.remove("pieces/" + slug);
  for (const [n, b64] of Object.entries(data)) if (!Store.writeBase64(`pieces/${slug}/${n}.${ext}`, b64)) throw new Error("Could not save the set.");
  return Object.assign(listPieceSets(), { saved: slug });
}

// ------------------------------------------------------------------ recompute book moves (rebook.py)
async function rebookAll() {
  const st = MOBILE.rebook, idx = DB.index();
  const files = Store.list("reviews").filter((f) => f.endsWith(".json") && f !== "index.json" && f !== "acc_model.json");
  Object.assign(st, { done: 0, total: files.length, changed: 0 });
  try {
    for (const f of files) {
      const gid = f.slice(0, -5), data = Store.json("reviews/" + f, null);
      if (!data) { st.done++; continue; }
      const ucis = (data.plies || []).filter((p) => p && p.uci).map((p) => p.uci);
      let nb = await Openings.bookPliesExplorer(ucis); const op = Openings.openingOf(ucis);
      let meta = data.meta; if (!meta) { meta = summaryFromReview(gid, data); data.meta = meta; }
      const old = meta.bookPlies || 0; nb = Math.max(nb, old);
      let changed = nb !== old;
      meta.bookPlies = nb; data.bookPlies = nb;
      if (!meta.opening && op) { meta.opening = op[1]; changed = true; }
      if (!meta.eco && op) { meta.eco = op[0]; changed = true; }
      if (changed) st.changed++;
      Store.writeJson("reviews/" + f, data);
      const e = idx[gid];
      if (e && typeof e === "object") {
        if (e.summary) { e.summary.bookPlies = nb; if (!e.summary.opening && op) e.summary.opening = op[1]; if (!e.summary.eco && op) e.summary.eco = op[0]; }
        if ("bookPlies" in e) e.bookPlies = nb;
      }
      st.done++;
      await sleep(0);
    }
    Store.writeJson("reviews/index.json", idx);
  } finally { st.running = false; }
}

// ------------------------------------------------------------------ updates (as updater.py on the computer; UpdateBridge.kt downloads)
const Update = {
  feed: null,
  // the feed's `key: value` lines and its `key: |` block
  parse(text) {
    const out = {}; let block = null;
    for (const line of text.split(/\r?\n/)) {
      if (block && (/^\s/.test(line) || !line)) { out[block] += line.trim() + "\n"; continue; }
      block = null;
      const m = /^(\w+):\s*(.*)$/.exec(line); if (!m) continue;
      if (m[2] === "|") { block = m[1]; out[block] = ""; } else out[m[1]] = m[2].trim().replace(/^(['"])(.*)\1$/, "$2");
    }
    return out;
  },
  newer(a, b) {
    const n = (v) => (String(v).split("-")[0].match(/\d+/g) || []).map(Number), x = n(a), y = n(b);
    for (let i = 0; i < 4; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
    return false;
  },
  async check() {
    const info = { current: MOBILE.version, available: false, canInstall: true, error: null };
    this.feed = null;
    try {
      MCUpdate.check("latest-android-" + (UCI.device.abi === "arm64-v8a" ? "arm64" : "arm32") + ".yml");
      let r; do { await new Promise((ok) => setTimeout(ok, 150)); r = JSON.parse(MCUpdate.feed()); } while (r.phase === "busy");
      if (r.phase !== "done") throw new Error(r.error);
      const f = this.parse(r.text);
      if (!f.version || !f.path || !f.sha512 || !+f.size) throw new Error("bad feed");
      Object.assign(info, { latest: f.version, notes: f.releaseNotes || "", size: +f.size, sizeNote: mb(+f.size), available: this.newer(f.version, MOBILE.version) });
      if (info.available) this.feed = f; else MCUpdate.clean();
    } catch (e) { info.error = e.message; }
    return info;
  },
  install() { if (!this.feed) throw new Error("no update to install"); MCUpdate.install(this.feed.path, this.feed.sha512, +this.feed.size); },
  status() {
    const s = JSON.parse(MCUpdate.status());
    if (s.code) s.error = t(s.code === "space" ? "upd.space" : "upd.failed");
    return s;
  },
};

// ------------------------------------------------------------------ routes
const GET = {
  "/api/ping": () => { UCI.start().then(() => { API.engine = UCI.name; }).catch(() => {}); return { ok: true, engine: UCI.name, levels: LEVELS, version: MOBILE.version }; },
  "/api/alive": () => ({ ok: true }),
  "/api/config": () => publicConfig(DB.config()),
  "/api/avatar": async (q) => ({ avatar: await opponentAvatar((q.get("u") || "").trim().toLowerCase()) }),
  "/api/storage": () => DB.storage(),
  "/api/update": () => Update.check(),
  "/api/update-status": () => Update.status(),
  "/api/rebook-status": () => Object.assign({}, MOBILE.rebook, { explorer: Explorer.status() }),
  "/api/history": () => {
    try { return mHistory(); }
    catch (e) { if (e.notFound) throw new ApiError(e.message, 404); throw new ApiError("Couldn't reach chess.com: " + e.message, 502); }
  },
  "/api/game": (q) => gameMoves(q.get("id") || ""),
  "/api/reviews": () => {
    const user = DB.config().username, out = [];
    for (const [gid, meta] of Object.entries(DB.index())) { if (!isMine(gid, meta, user)) continue; const r = DB.loadReview(gid); if (r) out.push(r); }
    return out;
  },
  "/api/review-data": (q) => { const r = DB.loadReview(q.get("id") || ""); if (!r) throw new ApiError("not reviewed yet", 404); return r; },
  "/api/played": () => Store.json("played.json", []),
  "/api/job": (q) => { const j = MOBILE.jobs.get(q.get("id") || ""); if (!j) throw new ApiError("unknown job", 404); return jcopy(j); },
  "/api/pieces": () => listPieceSets(),
  "/api/backgrounds": () => { const customs = customBgIds(); return { scenes: MOBILE.assets.scenes, custom: customs.length > 0, customs }; },
};

// your own background photos, as on the computer: custom-backgrounds/<id>.jpg, and the older single background.jpg as id "0"
const customBgFile = (id) => id === "0" ? "background.jpg" : /^[a-z0-9]{1,16}$/.test(id) ? "custom-backgrounds/" + id + ".jpg" : null;
function customBgIds() {
  const ids = Store.exists("background.jpg") ? ["0"] : [];
  return ids.concat(Store.list("custom-backgrounds").filter((f) => /^[a-z0-9]{1,16}\.jpg$/.test(f)).map((f) => f.slice(0, -4))
    .sort((a, b) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0)));
}

const POST = {
  "/api/analyse": (p) => mAnalyse(p.fen, p.multipv ?? 3, p.ms ?? 400, !!p.live),
  "/api/pieces-upload": (p) => savePieceSet(p.name || "", p.files || {}),
  "/api/pieces-delete": (p) => {
    const slug = String(p.name || "").replace(/[^a-z0-9-]+/g, "");
    if (!slug || !listPieceSets().custom.includes(slug)) throw new Error("Only sets you added yourself can be removed.");
    Store.remove("pieces/" + slug); return listPieceSets();
  },
  "/api/piece-guide": () => { throw new Error("The piece-set guide opens on the computer version for now."); },
  "/api/job-cancel": (p) => { const j = MOBILE.jobs.get(p.job || ""); if (j) j.cancel = true; return { ok: true }; },
  "/api/update-install": () => { Update.install(); return { ok: true }; },
  "/api/bot": async (p) => ({ uci: await botMove(p.fen, p.level ?? 4) }),
  "/api/config": (p) => saveConfig(p),
  "/api/background": (p) => {
    const [head, b64] = String(p.data || "").split(",");
    if (!head.startsWith("data:image/jpeg") || !b64 || b64.length > 12000000) throw new Error("Send a JPEG under 9 MB.");
    if (customBgIds().length >= 24) throw new Error("You have 24 photos already: delete one first.");
    const id = Date.now().toString(36);
    if (!Store.writeBase64(customBgFile(id), b64)) throw new Error("Could not save the photo.");
    return { ok: true, id, customs: customBgIds() };
  },
  "/api/background-delete": (p) => { const f = customBgFile(String(p.id ?? "0")); if (f) Store.remove(f); return { ok: true, customs: customBgIds() }; },
  "/api/pull": async (p) => {
    const user = DB.config().username;
    if (!user) throw new Error("Set your chess.com username first.");
    const added = await DB.pull(user, p.count ?? 20, Object.keys(DB.index()), !!p.sync);
    return { added: added.length, history: mHistory() };
  },
  "/api/review-game": (p) => {
    const gid = p.id || "";
    if (DB.hasReview(gid)) {
      const old = DB.loadReview(gid);
      if (old && !(old.plies && old.plies.length)) throw new Error(NO_MOVES);
      return { cached: true, gameId: gid };
    }
    if (MOBILE.running.has(gid)) return { job: MOBILE.running.get(gid) };
    const job = newJob({ gameId: gid });
    MOBILE.running.set(gid, job.id);
    ccReviewJob(job, gid);
    return { job: job.id };
  },
  "/api/review": (p) => { const job = newJob({ progress: [0, (p.moves || []).length] }); playedReviewJob(job, p); return { job: job.id }; },
  "/api/book": async (p) => {
    const ucis = p.ucis || [], fen = p.fen || null;
    const plies = p.explorer ? await Openings.bookPliesExplorer(ucis, fen) : Openings.bookPlies(ucis, fen);
    const op = Openings.openingOf(ucis, fen);
    return { plies, opening: op ? [op[0], op[1]] : null };
  },
  "/api/clean-cache": (p) => { const freed = DB.cleanCache(p.all ? 0 : 7); return { freed, storage: DB.storage() }; },
  "/api/rebook": () => { if (!MOBILE.rebook.running) { MOBILE.rebook.running = true; rebookAll(); } return { ok: true }; },
};

// ------------------------------------------------------------------ the page's api() and apiInit(), answered here
MOBILE.ready = (async () => {
  await Openings.load();
  try {
    const a = await fetch("/assets.json").then((r) => r.json());
    MOBILE.assets.pieces = a.pieces; MOBILE.assets.scenes = a.scenes || [];
  } catch (e) { /* no bundled sets: classic only */ }
  try { DB.refreshAccuracies(); DB.cleanCache(); } catch (e) { console.warn("[mc] start-up tidy failed", e); }
  configureExplorer(DB.config());
})();

api = async function (path, body) {
  await MOBILE.ready;
  const [p, qs] = path.split("?"), q = new URLSearchParams(qs || "");
  const fn = body === undefined ? GET[p] : POST[p];
  if (!fn) throw new Error("not found");
  try { return await fn(body === undefined ? q : body || {}); }
  catch (e) { throw new Error(e.message || String(e)); }
};

apiInit = async function () {
  try {
    const j = await api("/api/ping");
    API.on = !!j.ok; API.engine = j.engine || "Stockfish"; API.version = j.version || ""; API.levels = j.levels || [];
  } catch (e) { API.on = false; }
  return API.on;
};

// Android back button: close what is open (a question box, the account list, the menu), else go back a screen;
// on the first screen the app goes to the background
window.mcBack = function () {
  const pop = document.getElementById("accountPopup");
  if (document.querySelector(".modal-back:not(.out)") || (pop && !pop.hidden)) {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    return true;
  }
  if (document.documentElement.classList.contains("side-open")) { document.documentElement.classList.remove("side-open"); return true; }
  const h = (location.hash || "").replace(/^#\/?/, "");
  if (h && h !== "history" && h !== "welcome") {
    if (MOBILE.depth > 0) window.history.back(); else { go("history", true); route(); }
    return true;
  }
  return false;
};
MOBILE.depth = 0;                                         // screens opened since the app started (so Back never leaves the page)
(() => {
  const push = window.history.pushState.bind(window.history);
  window.history.pushState = function (...a) { MOBILE.depth++; return push(...a); };
  window.addEventListener("popstate", () => { if (MOBILE.depth > 0) MOBILE.depth--; });
})();
document.documentElement.classList.add("mobile");

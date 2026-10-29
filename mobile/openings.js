// ================================================================== mobile: opening book (openings.py)
// android/sync.py plays every line of openings/*.tsv once on the computer and ships the positions as short hashes
// (openings.json), so the phone never parses the 3000-line book. The hash is FNV-1a of the 4-field position key (EPD).
const Openings = { book: null, names: null, maxPlies: 40, loading: null };

function fnv1a(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
}

Openings.load = function () {
  if (!this.loading) this.loading = fetch("/openings.json").then((r) => r.json()).then((j) => {
    this.book = new Set(j.book); this.names = j.names; this.maxPlies = j.maxPlies || 40;
  }).catch(() => { this.book = new Set(); this.names = {}; });
  return this.loading;
};

// Plays the moves while each position is in the book; calls visit(key) for those positions. Returns [count, position, moves played].
function walkBook(ucis, startFen, visit) {
  let pos = new Chess.Position(startFen || Chess.START), count = 0;
  for (const u of ucis) {
    const m = pos.find(u); if (!m) break;
    pos = pos.play(m);
    const k = fnv1a(pos.key());
    if (!Openings.book.has(k)) return [count, pos, count + 1];
    count++; if (visit) visit(k);
  }
  return [count, pos, count];
}

Openings.bookPlies = function (ucis, startFen) { return walkBook(ucis, startFen)[0]; };

Openings.openingOf = function (ucis, startFen) {
  let deepest = null;
  walkBook(ucis, startFen, (k) => { if (this.names[k]) deepest = this.names[k]; });
  return deepest;
};

// book_plies(..., explorer=True): after the local book, keep going while the Lichess masters database has 10+ games
Openings.bookPliesExplorer = async function (ucis, startFen) {
  const local = this.bookPlies(ucis, startFen);
  if (!Explorer.usable()) return local;
  let pos = new Chess.Position(startFen || Chess.START), count = local;
  for (let i = 0; i < ucis.length; i++) {
    const m = pos.find(ucis[i]); if (!m) break;
    pos = pos.play(m);
    if (i < local) continue;
    if (count >= 40) break;
    const yes = await Explorer.isBook(pos.fen());
    if (yes) count++; else break;
  }
  return Math.max(local, count);
};

// ------------------------------------------------------------------ Lichess masters explorer (explorer.py)
const Explorer = { enabled: true, token: null, blockedUntil: 0, lastError: null, lastReq: 0, cache: null, dirty: false, chain: Promise.resolve() };
Explorer.usable = function () { return this.enabled && !(this.blockedUntil && Date.now() < this.blockedUntil); };
Explorer.load = function () { if (!this.cache) this.cache = Store.json("explorer.json", {}); return this.cache; };
Explorer.save = function () {
  if (this.dirty) return;
  this.dirty = true;
  setTimeout(() => { this.dirty = false; Store.writeJson("explorer.json", this.cache); }, 2000);
};
Explorer.cached = function (key) {
  const e = this.load()[key]; if (!e) return null;
  if (e.n > 0 || Date.now() / 1000 - e.t <= 30 * 86400) return e.n;
  return null;
};
Explorer.games = function (fen) {
  const key = new Chess.Position(fen).key(), have = this.cached(key);
  if (have != null) return Promise.resolve(have);
  if (!this.usable()) return Promise.resolve(null);
  // one request at a time, at least 1.2 s apart: Lichess rate-limits the explorer hard
  const run = this.chain.then(async () => {
    const again = this.cached(key); if (again != null) return again;
    if (!this.usable()) return null;
    const gap = Date.now() - this.lastReq; if (gap < 1200) await sleep(1200 - gap);
    this.lastReq = Date.now();
    try {
      const headers = {}; if (this.token) headers.Authorization = "Bearer " + this.token;
      const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 6000);
      const r = await fetch("https://explorer.lichess.ovh/masters?fen=" + encodeURIComponent(fen) + "&moves=0&topGames=0&recentGames=0", { headers, signal: ctl.signal });
      clearTimeout(timer);
      if (!r.ok) {
        this.lastError = "HTTP " + r.status;
        if (r.status === 429) this.blockedUntil = Date.now() + Math.max(+(r.headers.get("Retry-After") || 0), 65) * 1000;
        else if (r.status === 401 || r.status === 403) this.blockedUntil = Date.now() + 600000;
        return null;
      }
      const d = await r.json(); this.lastError = null;
      const n = (d.white || 0) + (d.draws || 0) + (d.black || 0);
      this.load()[key] = { n, t: Math.floor(Date.now() / 1000) }; this.save();
      return n;
    } catch (e) { this.lastError = String(e.message || e); return null; }
  });
  this.chain = run.catch(() => null);
  return run;
};
Explorer.isBook = async function (fen) { const g = await this.games(fen); return g == null ? null : g >= 10; };
Explorer.status = function () {
  return { enabled: this.enabled, blocked: !!(this.blockedUntil && Date.now() < this.blockedUntil), error: this.lastError, cached: Object.keys(this.load()).length };
};

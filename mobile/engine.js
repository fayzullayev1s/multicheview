// ================================================================== mobile: Stockfish over UCI (Android: MCEngine bridge)
// One engine process for everything, like the desktop. Searches run one at a time from a queue:
//  - "live"  board analysis while the user browses. A newer live request drops the queued one and stops the running one
//            (it answers with what it has, marked partial), so stepping quickly through a game never piles up work.
//  - "fg"    other things the user is waiting for (a bot move, a practice check).
//  - "bg"    a game review. It gives way: a live or fg request stops it, and the stopped position is searched again
//            right after (Stockfish's hash table still holds the work, so the second run catches up fast).
const UCI = {
  name: "Stockfish", ready: null, expect: null, cur: null, queue: [], opts: {}, threads: 1, hash: 32, seq: 0,
  device: (() => { try { return JSON.parse(window.MCApp ? MCApp.device() : "{}"); } catch (e) { return {}; } })(),
};
const MATE_SCORE = 10000, CLAMP = 1000;

function uciSettings(dev) {
  const cores = dev.cores || 4, ram = dev.ramMB || 3000;
  // leave the phone room to draw: the screen thread and the system keep at least two cores (one on small phones)
  const threads = cores <= 2 ? 1 : cores <= 4 ? cores - 1 : Math.min(6, cores - 2);
  const hash = dev.lowRam || ram < 2500 ? 32 : ram < 4500 ? 64 : 128;
  return { threads, hash };
}

UCI.send = function (s) { MCEngine.send(s); };

UCI.start = function () {
  if (this.ready) return this.ready;
  this.ready = (async () => {
    const r = MCEngine.start();
    if (r !== "ok") throw new Error(r);
    await this.wait("uci", "uciok", 15000);
    const s = uciSettings(this.device);
    this.threads = s.threads; this.hash = s.hash; this.opts = {};
    this.send("setoption name Threads value " + s.threads);
    this.send("setoption name Hash value " + s.hash);
    await this.wait("isready", "readyok", 15000);
  })();
  this.ready.catch(() => { this.ready = null; });
  return this.ready;
};

UCI.wait = function (cmd, token, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { this.expect = null; reject(new Error("Stockfish did not answer")); }, ms);
    this.expect = { token, resolve: () => { clearTimeout(timer); this.expect = null; resolve(); } };
    this.send(cmd);
  });
};

window.__mcEngineLines = function (lines) {
  for (const l of lines) UCI.line(l);
};
window.__mcEngineExit = function () {
  UCI.ready = null; UCI.expect = null;
  const job = UCI.cur; UCI.cur = null;
  if (job) {
    clearTimeout(job.timer);
    if (++job.tries < 3) UCI.queue.unshift(job); else job.reject(new Error("Stockfish keeps stopping"));
  }
  setTimeout(() => UCI.pump(), 300);
};

UCI.line = function (l) {
  if (this.expect) {
    if (l.startsWith("id name ")) this.name = l.slice(8).trim();
    if (l === this.expect.token) this.expect.resolve();
    return;
  }
  const job = this.cur; if (!job) return;
  if (l.startsWith("info ")) parseInfo(job, l);
  else if (l.startsWith("bestmove")) {
    this.cur = null; clearTimeout(job.timer);
    if (job.preempted) { job.preempted = false; job.lines = []; this.queue.splice(this.firstBg(), 0, job); }
    else job.resolve(finishJob(job, l.split(/\s+/)[1]));
    this.pump();
  }
};

function parseInfo(job, l) {
  const t = l.split(" ");
  let depth = 0, mpv = 1, cp = null, mate = null, bound = false, pv = null, nodes = 0;
  for (let i = 1; i < t.length; i++) {
    const k = t[i];
    if (k === "depth") depth = +t[++i];
    else if (k === "multipv") mpv = +t[++i];
    else if (k === "nodes") nodes = +t[++i];
    else if (k === "score") { const kind = t[++i], v = +t[++i]; if (kind === "cp") cp = v; else mate = v; }
    else if (k === "lowerbound" || k === "upperbound") bound = true;
    else if (k === "pv") { pv = t.slice(i + 1); break; }
    else if (k === "string") return;
  }
  if (cp === null && mate === null) return;
  const have = job.lines[mpv - 1];
  if (bound && have) return;                                // keep the last exact score: a bound line is only half a result
  job.lines[mpv - 1] = { multipv: mpv, depth, cp, mate, pv: pv || (have ? have.pv : []), nodes };
  if (mpv === 1) job.depth = depth;
}

// Scores from White's side, the way python-chess reports them: a mate in n is worth 10000 - n (clamped to 1000 for cp).
function whiteScore(line, whiteToMove) {
  let s = line.mate != null ? (line.mate > 0 ? MATE_SCORE - line.mate : -MATE_SCORE - line.mate) : line.cp;
  if (line.mate === 0) s = -MATE_SCORE;                     // side to move is mated
  return whiteToMove ? s : -s;
}

function finishJob(job, best) {
  const white = job.fen.split(" ")[1] !== "b";
  const lines = job.lines.filter(Boolean).map((x) => {
    const w = whiteScore(x, white);
    return { depth: x.depth, w, cp: Math.max(-CLAMP, Math.min(CLAMP, w)), mate: x.mate == null ? null : white ? x.mate : -x.mate, pv: x.pv };
  });
  return { lines, depth: job.depth || 0, best: best && best !== "(none)" ? best : null, partial: !!job.superseded, white };
}

UCI.firstBg = function () { const i = this.queue.findIndex((j) => j.kind === "bg"); return i < 0 ? this.queue.length : i; };

// search({ fen, root: { fen, moves }, go: "depth 16 movetime 3000", multipv, options, kind }) -> { lines: [{ w, cp, mate, pv, depth }], depth, best, partial }
UCI.search = function (o) {
  return new Promise((resolve, reject) => {
    const job = Object.assign({ multipv: 1, options: {}, kind: "fg", lines: [], depth: 0, tries: 0, id: ++this.seq }, o, { resolve, reject });
    if (job.kind === "live") {
      this.queue = this.queue.filter((j) => { if (j.kind !== "live") return true; j.reject(new Error("superseded")); return false; });
      if (this.cur && this.cur.kind === "live" && !this.cur.stopping) { this.cur.superseded = this.cur.stopping = true; this.send("stop"); }
    }
    if (job.kind === "bg") this.queue.push(job);
    else {
      this.queue.splice(this.firstBg(), 0, job);
      if (this.cur && this.cur.kind === "bg" && !this.cur.stopping) { this.cur.preempted = this.cur.stopping = true; this.send("stop"); }
    }
    this.pump();
  });
};

UCI.pump = async function () {
  if (this.cur || this.pumping || !this.queue.length) return;
  this.pumping = true;
  try { await this.start(); }
  catch (e) { this.pumping = false; const q = this.queue; this.queue = []; q.forEach((j) => j.reject(e)); return; }
  this.pumping = false;
  if (this.cur || !this.queue.length) return;
  const job = this.queue.shift();
  job.stopping = false; job.superseded = false;
  this.cur = job;
  const want = Object.assign({ MultiPV: job.multipv, UCI_LimitStrength: false }, job.options);
  for (const [k, v] of Object.entries(want)) {
    if (this.opts[k] !== v) { this.send(`setoption name ${k} value ${v}`); this.opts[k] = v; }
  }
  // a review sends the game from its start (like python-chess), so Stockfish knows the history and sees repetitions
  this.send(job.root ? `position fen ${job.root.fen}${job.root.moves.length ? " moves " + job.root.moves.join(" ") : ""}` : "position fen " + job.fen);
  this.send("go " + job.go);
  // watchdog: a search that runs far past its budget is stopped; if even that is ignored the process is restarted
  const ms = /movetime (\d+)/.exec(job.go);
  job.timer = setTimeout(() => {
    if (this.cur !== job) return;
    this.send("stop");
    job.timer = setTimeout(() => { if (this.cur === job && window.MCEngine.kill) MCEngine.kill(); }, 4000);
  }, (ms ? +ms[1] : 30000) + 6000);
};

UCI.stopAll = function (pred) {                              // cancel queued jobs (a cancelled review)
  this.queue = this.queue.filter((j) => { if (!pred(j)) return true; j.reject(new Error("cancelled")); return false; });
};

// python-chess style Limit -> UCI go arguments
function goArgs(limit) {
  const a = [];
  if (limit.depth) a.push("depth " + limit.depth);
  if (limit.time) a.push("movetime " + Math.max(10, Math.round(limit.time * 1000)));
  if (limit.nodes) a.push("nodes " + limit.nodes);
  return a.join(" ") || "depth 10";
}

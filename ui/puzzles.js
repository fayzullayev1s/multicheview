// ================================================================== Puzzles v2: Flyout, Daily, Rush, Battle, Custom
"use strict";

// ------------------------------------------------------------------ helpers
function localDateStr(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function yesterdayStr() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return localDateStr(d);
}

function fmtDateStr(isoDate) {
  if (!isoDate) return "";
  try {
    const [y, m, d] = isoDate.split("-").map(Number);
    const date = new Date(y, m - 1, d);
    return new Intl.DateTimeFormat(Settings.lang === "uz" ? "uz-Latn" : Settings.lang, {
      month: "short",
      day: "numeric",
      year: "numeric",
    }).format(date);
  } catch (e) {
    return isoDate;
  }
}

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function renderPuzzlesEmptyState(titleKey = "puzzles.empty_title") {
  showView("vPage");
  $("page").innerHTML = `<div class="pz-empty-card card2">
    <div class="pz-empty-icon"><svg viewBox="0 0 24 24" width="48" height="48" fill="#e69d36"><path d="M20.5 11H19V7c0-1.1-.9-2-2-2h-4V3.5a2.5 2.5 0 0 0-5 0V5H4c-1.1 0-2 .9-2 2v3.5h1.5a2.5 2.5 0 0 1 0 5H2V19c0 1.1.9 2 2 2h3.5v-1.5a2.5 2.5 0 0 1 5 0V21H17c1.1 0 2-.9 2-2v-4h1.5a2.5 2.5 0 0 0 0-5z"/></svg></div>
    <h2>${t(titleKey)}</h2>
    <p class="muted">${t("puzzles.empty_desc")}</p>
    <button class="btn green" data-act="back-to" data-to="history">${t("puzzles.go_history")}</button>
  </div>`;
}

// ------------------------------------------------------------------ 1. Flyout Navigation
let flyoutCloseTimer = null;

function positionPuzzlesFlyout() {
  const btn = $("navPuzzles");
  const flyout = $("puzzlesFlyout");
  if (!btn || !flyout) return;
  const r = btn.getBoundingClientRect();
  if (window.innerWidth <= 760) {
    flyout.style.left = Math.max(8, Math.min(window.innerWidth - 230, r.left)) + "px";
    flyout.style.top = "auto";
    flyout.style.bottom = (window.innerHeight - r.top + 8) + "px";
  } else {
    flyout.style.left = (r.right + 8) + "px";
    flyout.style.top = Math.max(8, Math.min(window.innerHeight - 260, r.top - 4)) + "px";
    flyout.style.bottom = "auto";
  }
}

function openPuzzlesFlyout() {
  clearTimeout(flyoutCloseTimer);
  const flyout = $("puzzlesFlyout");
  const btn = $("navPuzzles");
  if (!flyout || !btn) return;
  flyout.hidden = false;
  positionPuzzlesFlyout();
  requestAnimationFrame(() => {
    flyout.classList.add("open");
    btn.setAttribute("aria-expanded", "true");
  });
}

function closePuzzlesFlyout(immediate = false) {
  clearTimeout(flyoutCloseTimer);
  const flyout = $("puzzlesFlyout");
  const btn = $("navPuzzles");
  if (!flyout) return;
  if (immediate) {
    flyout.classList.remove("open");
    flyout.hidden = true;
    if (btn) btn.setAttribute("aria-expanded", "false");
    return;
  }
  flyout.classList.remove("open");
  if (btn) btn.setAttribute("aria-expanded", "false");
  flyoutCloseTimer = setTimeout(() => {
    flyout.hidden = true;
  }, 160);
}

function togglePuzzlesFlyout() {
  const flyout = $("puzzlesFlyout");
  if (!flyout || flyout.hidden || !flyout.classList.contains("open")) {
    openPuzzlesFlyout();
  } else {
    closePuzzlesFlyout(true);
  }
}

function initPuzzlesNav() {
  const btn = $("navPuzzles");
  const flyout = $("puzzlesFlyout");
  if (!btn || !flyout) return;

  btn.addEventListener("mouseenter", () => {
    if (window.innerWidth > 760) openPuzzlesFlyout();
  });
  btn.addEventListener("mouseleave", () => {
    flyoutCloseTimer = setTimeout(() => closePuzzlesFlyout(false), 150);
  });
  flyout.addEventListener("mouseenter", () => {
    clearTimeout(flyoutCloseTimer);
  });
  flyout.addEventListener("mouseleave", () => {
    flyoutCloseTimer = setTimeout(() => closePuzzlesFlyout(false), 150);
  });

  // Keyboard accessibility
  btn.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowRight") {
      e.preventDefault();
      openPuzzlesFlyout();
      const first = flyout.querySelector(".pz-flyout-item");
      if (first) first.focus();
    }
  });

  flyout.addEventListener("keydown", (e) => {
    const items = Array.from(flyout.querySelectorAll(".pz-flyout-item"));
    const idx = items.indexOf(document.activeElement);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      const next = items[(idx + 1) % items.length];
      if (next) next.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      const prev = items[(idx - 1 + items.length) % items.length];
      if (prev) prev.focus();
    } else if (e.key === "Escape") {
      closePuzzlesFlyout(true);
      btn.focus();
    }
  });
}

document.addEventListener("click", (e) => {
  const flyout = $("puzzlesFlyout");
  if (!flyout || flyout.hidden) return;
  if (!e.target.closest("#navPuzzles") && !e.target.closest("#puzzlesFlyout")) {
    closePuzzlesFlyout(true);
  }
});

// ------------------------------------------------------------------ 2. Daily Puzzle (#/daily)
function getDailyData() {
  const d = store.get("daily", {});
  return {
    lastSolved: d.lastSolved || "",
    streak: typeof d.streak === "number" ? d.streak : 0,
    done: d.done || {},
  };
}

function getDailyPuzzle() {
  if (!puzzles.length) return null;
  const today = localDateStr();
  const pick = store.get("dailyPick", null);
  if (pick && pick.date === today && pick.id && puzzleById[pick.id]) {
    return puzzleById[pick.id];
  }
  const due = typeof srsDue === "function" ? srsDue() : [];
  const news = typeof srsNew === "function" ? srsNew() : [];
  let pool = due.length ? due : (news.length ? news : puzzles);
  const sortedPool = pool.slice().sort((a, b) => a.id.localeCompare(b.id));
  let h = 0;
  for (let i = 0; i < today.length; i++) {
    h = ((h << 5) - h) + today.charCodeAt(i);
    h |= 0;
  }
  const idx = Math.abs(h) % sortedPool.length;
  const chosen = sortedPool[idx];
  store.set("dailyPick", { date: today, id: chosen.id });
  return chosen;
}

function recordDailySolved(z) {
  const daily = getDailyData();
  const today = localDateStr();
  const yest = yesterdayStr();
  if (!daily.done[today]) {
    daily.done[today] = true;
    if (daily.lastSolved === yest) {
      daily.streak = (daily.streak || 0) + 1;
    } else {
      daily.streak = 1;
    }
    daily.lastSolved = today;
    store.set("daily", daily);
  }
}

function dailyHeaderHTML() {
  const today = localDateStr();
  const daily = getDailyData();
  const isSolved = !!daily.done[today] || P.done;
  const streak = isSolved ? daily.streak : (daily.lastSolved === yesterdayStr() ? daily.streak : 0);
  const streakText = t("daily.streak", { n: streak });
  const dateFormatted = fmtDateStr(today);

  return `<div class="pz-daily-card card">
    <div class="pz-daily-row">
      <div class="pz-daily-date">
        <span class="pz-daily-badge">${t("daily.today")}</span>
        <b>${dateFormatted}</b>
      </div>
      ${Settings.showStreaks !== false ? `<div class="pz-daily-streak">
        <span class="pz-streak-flame">🔥</span>
        <b>${streakText}</b>
      </div>` : ""}
    </div>
    ${isSolved ? `<div class="pz-daily-solved">
      <span class="daily-check-icon">✓</span>
      <span class="pz-daily-solved-lbl">${t("daily.solved_today")}</span>
    </div>` : ""}
  </div>`;
}

async function routeDaily() {
  stopRush();
  stopBattle();
  showView("vBoard");
  await loadAllReviews().catch(() => {});
  if (!puzzles.length) {
    renderPuzzlesEmptyState("daily.title");
    return;
  }
  const z = getDailyPuzzle();
  P.source = "daily";
  P.z = z;
  P.tries = 0;
  P.done = false;
  P.hint = false;
  P.view = null;
  P.wrong = null;
  P.result = null;

  const today = localDateStr();
  const daily = getDailyData();
  P.srsRecorded = !!daily.done[today];
  if (daily.done[today]) {
    P.done = true;
    const bestUci = z.pz.bestLine[0] ? z.pz.bestLine[0].uci : z.p.best;
    const pos = P0(z.p.fen), m = pos.find(bestUci);
    P.doneMove = bestUci;
    P.doneFen = m ? pos.play(m).fen() : z.p.fen;
    P.result = "best";
  }
  App.mode = "solve";
  showSolve(null);
}

// Hook called by practice.js when user solves a puzzle
function onSolveSuccess(z, source) {
  if (source === "daily") {
    recordDailySolved(z);
  }
}

// ------------------------------------------------------------------ 3. Puzzle Rush (#/rush)
const Rush = {
  state: "start", // "start", "playing", "end"
  mode: "m3",     // "m3", "m5", "sv"
  duration: 180,
  timeLeft: 180,
  timerId: null,
  t0: 0,
  score: 0,
  strikes: 0,
  pool: [],
  poolIdx: 0,
  curZ: null,
  isNewBest: false,
  bestScores: { m3: 0, m5: 0, sv: 0 },
};

function getRushBest() {
  return Object.assign({ m3: 0, m5: 0, sv: 0 }, store.get("rush", {}));
}

function stopRush() {
  if (Rush.timerId) {
    clearInterval(Rush.timerId);
    Rush.timerId = null;
  }
}

async function routeRush() {
  stopRush();
  stopBattle();
  await loadAllReviews().catch(() => {});
  if (!puzzles.length) {
    renderPuzzlesEmptyState("rush.title");
    return;
  }
  if (Rush.state === "playing" && Rush.curZ) {
    showView("vBoard");
    showRushPuzzle(false);
  } else {
    Rush.state = "start";
    showView("vPage");
    renderRushStart();
  }
}

function renderRushStart() {
  const best = getRushBest();
  const poolCount = puzzles.length;
  const smallPoolNotice = poolCount < 10 ? `<div class="notice" style="margin-bottom:14px">${t("puzzles.pool_small", { n: poolCount })}</div>` : "";

  $("page").innerHTML = `<div class="pz-rush-start">
    <div class="pz-mode-header">
      <h1><svg viewBox="0 0 28 28" width="32" height="32" fill="none"><path d="M2 9h6M1 14h5M2.5 19h7" stroke="#ef4444" stroke-width="2" stroke-linecap="round"/><path d="M5 11h4M3 16.5h5" stroke="#f59e0b" stroke-width="1.8" stroke-linecap="round"/><path d="M23 13h-1.5V9a2 2 0 0 0-2-2h-4.2V5a2.4 2.4 0 1 0-4.8 0v2H11a2 2 0 0 0-2 2v4h1a2.4 2.4 0 1 1 0 4.8h-1V21a2 2 0 0 0 2 2h4.5v-1a2.4 2.4 0 1 1 4.8 0v1H20a2 2 0 0 0 2-2v-4h1a2.4 2.4 0 1 0 0-4.8z" fill="#f59e0b"/><path d="M12.5 7h4v2h-4zM20 13h2v4h-2z" fill="#fbbf24"/></svg>${t("rush.title")}</h1>
      <p class="muted">${t("rush.sub")}</p>
      ${smallPoolNotice}
    </div>
    <div class="pz-cards-grid">
      <button class="pz-mode-card" data-rush-mode="m3">
        <div class="pz-mode-top">
          <span class="pz-mode-tag">⚡ 3m</span>
          <span class="pz-mode-best">${t("rush.best", { n: best.m3 || 0 })}</span>
        </div>
        <div class="pz-mode-title">${t("rush.mode_3m")}</div>
        <div class="pz-mode-desc">${t("rush.mode_3m_desc")}</div>
      </button>
      <button class="pz-mode-card" data-rush-mode="m5">
        <div class="pz-mode-top">
          <span class="pz-mode-tag">⏱ 5m</span>
          <span class="pz-mode-best">${t("rush.best", { n: best.m5 || 0 })}</span>
        </div>
        <div class="pz-mode-title">${t("rush.mode_5m")}</div>
        <div class="pz-mode-desc">${t("rush.mode_5m_desc")}</div>
      </button>
      <button class="pz-mode-card" data-rush-mode="sv">
        <div class="pz-mode-top">
          <span class="pz-mode-tag">🛡 SV</span>
          <span class="pz-mode-best">${t("rush.best", { n: best.sv || 0 })}</span>
        </div>
        <div class="pz-mode-title">${t("rush.mode_sv")}</div>
        <div class="pz-mode-desc">${t("rush.mode_sv_desc")}</div>
      </button>
    </div>
  </div>`;
}

function startRush(mode) {
  stopRush();
  Rush.mode = mode;
  Rush.duration = mode === "m3" ? 180 : mode === "m5" ? 300 : Infinity;
  Rush.timeLeft = Rush.duration;
  Rush.t0 = performance.now();
  Rush.score = 0;
  Rush.strikes = 0;
  Rush.state = "playing";
  Rush.isNewBest = false;
  Rush.bestScores = getRushBest();
  Rush.pool = shuffle(puzzles);
  Rush.poolIdx = 0;

  Sound.play("start");
  showView("vBoard");
  showRushPuzzle(false);

  if (Rush.duration !== Infinity) {
    Rush.timerId = setInterval(() => {
      const elapsed = (performance.now() - Rush.t0) / 1000;
      Rush.timeLeft = Math.max(0, Rush.duration - elapsed);
      updateRushStage();
      if (Rush.timeLeft <= 0) {
        endRush("time");
      }
    }, 100);
  }
}

function showRushPuzzle(slideAnim = false) {
  if (Rush.poolIdx >= Rush.pool.length) {
    Rush.pool = shuffle(puzzles);
    Rush.poolIdx = 0;
  }
  const z = Rush.pool[Rush.poolIdx];
  Rush.curZ = z;
  App.mode = "rush";

  Board.setInteractive({ pos: P0(z.p.fen), onMove: onRushMove });
  Board.render({
    fen: z.p.fen,
    flip: !z.g.myWhite,
    hl: {},
    badge: null,
  });
  setEval(0, null, !z.g.myWhite, true);
  gamePlates(z.g, z.pi, !z.g.myWhite, z.p.w, true);

  if (slideAnim) {
    const b = $("board");
    if (b) {
      b.classList.remove("rush-slide");
      void b.offsetWidth;
      b.classList.add("rush-slide");
    }
  }

  renderPanel();
  updateRushStage();
}

function onRushMove(uci, m, dropped) {
  if (Rush.state !== "playing") return;
  const z = Rush.curZ;
  const pos = P0(z.p.fen);
  const next = pos.play(m);
  const mot = dropped ? null : motion(pos, m);
  const snd = moveSound(pos, m);

  if (z.pz.alts.includes(uci)) {
    // Solved!
    Sound.play(snd);
    Sound.play("correct");
    Rush.score++;
    const bestScores = getRushBest();
    if (Rush.score > (bestScores[Rush.mode] || 0)) {
      Rush.isNewBest = true;
      bestScores[Rush.mode] = Rush.score;
      store.set("rush", bestScores);
      Rush.bestScores = bestScores;
    }
    Board.setInteractive(null);
    Board.render({ fen: next.fen(), flip: !z.g.myWhite, ...mot });
    setTimeout(() => {
      if (Rush.state !== "playing") return;
      Rush.poolIdx++;
      showRushPuzzle(true);
    }, 160);
  } else {
    // Wrong! Strike and skip immediately
    Sound.play(snd);
    Sound.play("wrong");
    Rush.strikes++;
    Board.setInteractive(null);
    const hl = {};
    hl[uci.slice(0, 2)] = ["bad"];
    hl[uci.slice(2, 4)] = ["bad"];
    Board.render({ fen: next.fen(), flip: !z.g.myWhite, hl, badge: badge("miss", uci.slice(2, 4)), ...mot });
    setTimeout(() => {
      if (Rush.state !== "playing") return;
      if (Rush.strikes >= 3) {
        endRush("strikes");
      } else {
        Rush.poolIdx++;
        showRushPuzzle(true);
      }
    }, 280);
  }
}

function endRush(reason) {
  stopRush();
  Rush.state = "end";
  Sound.play("end");
  Board.setInteractive(null);
  const bestScores = getRushBest();
  if (Rush.score > (bestScores[Rush.mode] || 0)) {
    Rush.isNewBest = true;
    bestScores[Rush.mode] = Rush.score;
    store.set("rush", bestScores);
    Rush.bestScores = bestScores;
  }
  renderPanel();
}

function updateRushStage() {
  const plate = $("plateTop");
  if (!plate || Rush.state !== "playing") return;
  const pct = Rush.duration === Infinity ? 100 : Math.max(0, Math.min(100, (Rush.timeLeft / Rush.duration) * 100));
  const mm = Math.floor(Rush.timeLeft / 60);
  const ss = String(Math.floor(Rush.timeLeft % 60)).padStart(2, "0");
  const timeStr = Rush.duration === Infinity ? "∞" : `${mm}:${ss}`;

  let hearts = "";
  for (let i = 0; i < 3; i++) {
    hearts += `<span class="pz-strike ${i < Rush.strikes ? "struck" : "active"}">${i < Rush.strikes ? "✕" : "❤️"}</span>`;
  }

  plate.innerHTML = `<div class="pz-rush-topbar">
    <div class="pz-rush-score-pill">★ ${Rush.score}</div>
    <div class="pz-rush-timer-pill">${timeStr}</div>
    <div class="pz-rush-strikes">${hearts}</div>
    ${Rush.duration !== Infinity ? `<div class="pz-top-pbar"><i style="width:${pct}%"></i></div>` : ""}
  </div>`;
}

function rushPanel() {
  if (Rush.state === "end") {
    const best = Rush.bestScores[Rush.mode] || Rush.score;
    return `<div class="pz-rush-end card2">
      <div class="pz-rush-end-hero">🏁</div>
      <h2>${t("rush.over")}</h2>
      <div class="pz-rush-big-score">${Rush.score}</div>
      ${Rush.isNewBest ? `<div class="pz-new-best-badge">★ ${t("rush.new_best")}</div>` : ""}
      <p class="muted">${t("rush.best", { n: best })}</p>
      <div class="actions" style="margin-top:16px">
        <button class="btn green wide" data-act="rush-restart">${t("rush.play_again")}</button>
        <button class="btn wide" data-act="rush-menu">${t("rush.change_mode")}</button>
      </div>
    </div>`;
  }

  let hearts = "";
  for (let i = 0; i < 3; i++) {
    hearts += `<span class="pz-strike ${i < Rush.strikes ? "struck" : "active"}">${i < Rush.strikes ? "✕" : "❤️"}</span>`;
  }
  const mm = Math.floor(Rush.timeLeft / 60);
  const ss = String(Math.floor(Rush.timeLeft % 60)).padStart(2, "0");
  const timeStr = Rush.duration === Infinity ? "∞" : `${mm}:${ss}`;
  const pct = Rush.duration === Infinity ? 100 : Math.max(0, Math.min(100, (Rush.timeLeft / Rush.duration) * 100));

  return `<div class="pz-rush-panel">
    <div class="pz-rush-stats">
      <div class="pz-stat-box">
        <span class="muted small">${t("rush.score")}</span>
        <b class="pz-score-num">${Rush.score}</b>
      </div>
      <div class="pz-stat-box">
        <span class="muted small">${t("rush.strikes")}</span>
        <div class="pz-strikes-row">${hearts}</div>
      </div>
      <div class="pz-stat-box">
        <span class="muted small">${Rush.duration === Infinity ? t("rush.mode_sv") : "Time"}</span>
        <b class="pz-time-num">${timeStr}</b>
      </div>
    </div>
    ${Rush.duration !== Infinity ? `<div class="pbar" style="margin:10px 0"><i style="width:${pct}%;background:${pct < 20 ? "#e5463b" : "var(--green)"}"></i></div>` : ""}
    <div class="actions" style="margin-top:14px">
      <button class="btn" data-act="rush-menu">${t("rush.quit")}</button>
    </div>
  </div>`;
}

function rerenderRush() {
  if (Rush.state === "playing" && Rush.curZ) {
    showRushPuzzle(false);
  } else if (Rush.state === "end") {
    renderPanel();
  }
}

// ------------------------------------------------------------------ 4. Puzzle Battle (#/battle)
const Battle = {
  state: "start", // "start", "round", "game_over"
  difficulty: "medium", // "easy", "medium", "hard"
  round: 1,
  playerScore: 0,
  oppScore: 0,
  roundWinner: null,
  roundOver: false,
  oppDuration: 15,
  oppFails: false,
  oppStartTime: 0,
  oppTimerId: null,
  frozenUntil: 0,
  freezeTimerId: null,
  puzzles: [],
  curZ: null,
};

function stopBattle() {
  if (Battle.oppTimerId) {
    clearInterval(Battle.oppTimerId);
    Battle.oppTimerId = null;
  }
  if (Battle.freezeTimerId) {
    clearInterval(Battle.freezeTimerId);
    Battle.freezeTimerId = null;
  }
  const b = $("board");
  if (b) b.classList.remove("board-frozen");
}

function botDifficultyName(diff) {
  if (diff === "easy") return "Stockfish Easy";
  if (diff === "hard") return "Stockfish Hard";
  return "Stockfish Medium";
}

async function routeBattle() {
  stopRush();
  stopBattle();
  await loadAllReviews().catch(() => {});
  if (!puzzles.length) {
    renderPuzzlesEmptyState("battle.title");
    return;
  }
  if (Battle.state === "round" && Battle.curZ) {
    showView("vBoard");
    showBattleRound(false);
  } else {
    Battle.state = "start";
    showView("vPage");
    renderBattleStart();
  }
}

function renderBattleStart() {
  $("page").innerHTML = `<div class="pz-battle-start">
    <div class="pz-mode-header">
      <h1><svg viewBox="0 0 28 28" width="32" height="32" fill="none"><path d="M14 2.5c5.5 0 10.5 2 10.5 7.5 0 8.5-7 13.5-10.5 15.5C10.5 23.5 3.5 18.5 3.5 10c0-5.5 5-7.5 10.5-7.5z" fill="#10b981"/><path d="M14 4.5c4.5 0 8.5 1.6 8.5 6 0 7-5.5 11.2-8.5 13-3-1.8-8.5-6-8.5-13 0-4.4 4-6 8.5-6z" fill="#059669"/><line x1="8.5" y1="8" x2="19.5" y2="19" stroke="#f1f5f9" stroke-width="2.2" stroke-linecap="round"/><line x1="19.5" y1="8" x2="8.5" y2="19" stroke="#f1f5f9" stroke-width="2.2" stroke-linecap="round"/><line x1="7" y1="17.5" x2="10" y2="20.5" stroke="#f59e0b" stroke-width="2" stroke-linecap="round"/><line x1="21" y1="17.5" x2="18" y2="20.5" stroke="#f59e0b" stroke-width="2" stroke-linecap="round"/></svg>${t("battle.title")}</h1>
      <p class="muted">${t("battle.sub")}</p>
    </div>
    <div class="pz-cards-grid">
      <button class="pz-mode-card" data-battle-diff="easy">
        <div class="pz-mode-top"><span class="pz-mode-tag">Easy</span></div>
        <div class="pz-mode-title">${t("battle.easy")}</div>
        <div class="pz-mode-desc">${t("battle.easy_desc")}</div>
      </button>
      <button class="pz-mode-card" data-battle-diff="medium">
        <div class="pz-mode-top"><span class="pz-mode-tag">Medium</span></div>
        <div class="pz-mode-title">${t("battle.medium")}</div>
        <div class="pz-mode-desc">${t("battle.medium_desc")}</div>
      </button>
      <button class="pz-mode-card" data-battle-diff="hard">
        <div class="pz-mode-top"><span class="pz-mode-tag">Hard</span></div>
        <div class="pz-mode-title">${t("battle.hard")}</div>
        <div class="pz-mode-desc">${t("battle.hard_desc")}</div>
      </button>
    </div>
  </div>`;
}

function startBattle(diff) {
  stopBattle();
  Battle.difficulty = diff;
  Battle.round = 1;
  Battle.playerScore = 0;
  Battle.oppScore = 0;
  Battle.state = "round";
  Battle.roundOver = false;
  Battle.roundWinner = null;
  Battle.frozenUntil = 0;

  let pool = shuffle(puzzles);
  while (pool.length < 5) pool = pool.concat(shuffle(puzzles));
  Battle.puzzles = pool.slice(0, 5);

  Sound.play("start");
  showView("vBoard");
  showBattleRound(true);
}

function showBattleRound(newRound = true) {
  stopBattle();
  const z = Battle.puzzles[Battle.round - 1];
  Battle.curZ = z;
  Battle.roundOver = false;
  Battle.roundWinner = null;
  Battle.frozenUntil = 0;
  App.mode = "battle";

  // Opponent timing per difficulty:
  // Easy: 18-40s, 20% fail; Medium: 9-22s, 10% fail; Hard: 4-12s, 0% fail
  if (Battle.difficulty === "easy") {
    Battle.oppDuration = 18 + Math.random() * 22;
    Battle.oppFails = Math.random() < 0.2;
  } else if (Battle.difficulty === "medium") {
    Battle.oppDuration = 9 + Math.random() * 13;
    Battle.oppFails = Math.random() < 0.1;
  } else {
    Battle.oppDuration = 4 + Math.random() * 8;
    Battle.oppFails = false;
  }

  Board.setInteractive({ pos: P0(z.p.fen), onMove: onBattleMove });
  Board.render({
    fen: z.p.fen,
    flip: !z.g.myWhite,
    hl: {},
    badge: null,
  });
  setEval(0, null, !z.g.myWhite, true);
  gamePlates(z.g, z.pi, !z.g.myWhite, z.p.w, true);

  startOpponentTicker();
  renderPanel();
  updateBattleStage();
}

function startOpponentTicker() {
  Battle.oppStartTime = performance.now();
  Battle.oppTimerId = setInterval(() => {
    if (Battle.state !== "round" || Battle.roundOver) {
      clearInterval(Battle.oppTimerId);
      return;
    }
    const elapsed = (performance.now() - Battle.oppStartTime) / 1000;
    const progress = Math.min(1, elapsed / Battle.oppDuration);
    updateBattleOpponentProgress(progress);
    if (elapsed >= Battle.oppDuration) {
      clearInterval(Battle.oppTimerId);
      if (!Battle.oppFails) {
        oppWinsRound();
      } else {
        oppFailedRound();
      }
    }
  }, 100);
}

function updateBattleOpponentProgress(p) {
  const bar = $("oppProgressBar");
  if (bar) bar.style.width = (p * 100) + "%";
}

function oppWinsRound() {
  if (Battle.roundOver) return;
  Battle.roundOver = true;
  Battle.roundWinner = "opp";
  Battle.oppScore++;
  Sound.play("notify");
  Board.setInteractive(null);
  renderPanel();
  updateBattleStage();
}

function oppFailedRound() {
  const label = $("oppStatusLbl");
  if (label) label.textContent = t("battle.opp_failed", { name: botDifficultyName(Battle.difficulty) });
  const bar = $("oppProgressBar");
  if (bar) bar.style.background = "#e5463b";
}

function onBattleMove(uci, m, dropped) {
  if (Battle.state !== "round" || Battle.roundOver) return;
  if (Date.now() < Battle.frozenUntil) return;

  const z = Battle.curZ;
  const pos = P0(z.p.fen);
  const next = pos.play(m);
  const mot = dropped ? null : motion(pos, m);
  const snd = moveSound(pos, m);

  if (z.pz.alts.includes(uci)) {
    // Player wins round!
    clearInterval(Battle.oppTimerId);
    Battle.roundOver = true;
    Battle.roundWinner = "player";
    Battle.playerScore++;
    Sound.play(snd);
    Sound.play("correct");
    Board.setInteractive(null);
    Board.render({ fen: next.fen(), flip: !z.g.myWhite, ...mot });
    renderPanel();
    updateBattleStage();
  } else {
    // Player made a wrong move -> 5-second freeze
    Sound.play(snd);
    Sound.play("wrong");
    freezeBoard(5000);
  }
}

function freezeBoard(ms = 5000) {
  Battle.frozenUntil = Date.now() + ms;
  Board.setInteractive(null);
  const b = $("board");
  if (b) b.classList.add("board-frozen");

  renderPanel();
  clearInterval(Battle.freezeTimerId);
  Battle.freezeTimerId = setInterval(() => {
    const remainingSecs = Math.ceil((Battle.frozenUntil - Date.now()) / 1000);
    if (remainingSecs <= 0) {
      clearInterval(Battle.freezeTimerId);
      if (b) b.classList.remove("board-frozen");
      if (Battle.state === "round" && !Battle.roundOver && Battle.curZ) {
        Board.setInteractive({ pos: P0(Battle.curZ.p.fen), onMove: onBattleMove });
      }
      renderPanel();
    } else {
      const fz = $("battleFreezeMsg");
      if (fz) fz.textContent = t("battle.frozen", { s: remainingSecs });
    }
  }, 250);
}

function updateBattleStage() {
  const plate = $("plateTop");
  if (!plate || Battle.state !== "round") return;
  const oppName = botDifficultyName(Battle.difficulty);

  plate.innerHTML = `<div class="pz-battle-topbar">
    <div class="pz-battle-scores">
      <span class="pz-score-tag you">${t("you_name")}: <b>${Battle.playerScore}</b></span>
      <span class="pz-round-pill">${t("battle.round", { r: Battle.round, n: 5 })}</span>
      <span class="pz-score-tag opp">${oppName}: <b>${Battle.oppScore}</b></span>
    </div>
  </div>`;
}

function battlePanel() {
  const oppName = botDifficultyName(Battle.difficulty);

  if (Battle.state === "game_over") {
    const won = Battle.playerScore > Battle.oppScore;
    const draw = Battle.playerScore === Battle.oppScore;
    const title = won ? t("battle.win") : draw ? t("battle.draw") : t("battle.loss");
    const icon = won ? "🏆" : draw ? "🤝" : "💔";

    return `<div class="pz-battle-end card2">
      <div class="pz-rush-end-hero">${icon}</div>
      <h2>${title}</h2>
      <div class="pz-battle-final-scores">
        <div class="pz-final-box you">
          <span class="small muted">${t("you_name")}</span>
          <b>${Battle.playerScore}</b>
        </div>
        <div class="pz-final-vs">:</div>
        <div class="pz-final-box opp">
          <span class="small muted">${oppName}</span>
          <b>${Battle.oppScore}</b>
        </div>
      </div>
      <div class="actions" style="margin-top:18px">
        <button class="btn green wide" data-act="battle-rematch">${t("battle.rematch")}</button>
        <button class="btn wide" data-act="battle-menu">${t("battle.change_diff")}</button>
      </div>
    </div>`;
  }

  const isFrozen = Date.now() < Battle.frozenUntil;
  const freezeSecs = Math.max(0, Math.ceil((Battle.frozenUntil - Date.now()) / 1000));

  let roundResultHtml = "";
  if (Battle.roundOver) {
    const isPlayer = Battle.roundWinner === "player";
    roundResultHtml = `<div class="pz-round-result ${isPlayer ? "won" : "lost"}">
      <b>${isPlayer ? t("battle.you_scored") : t("battle.opp_scored", { name: oppName })}</b>
      <button class="btn green" data-act="battle-next-round" style="margin-top:8px">${Battle.round >= 5 ? t("review.next") : t("battle.next_round")}</button>
    </div>`;
  }

  return `<div class="pz-battle-panel">
    <div class="pz-battle-summary">
      <div class="pz-score-meter">
        <div class="pz-meter-row">
          <span>${t("you_name")}</span>
          <b>${Battle.playerScore}</b>
        </div>
        <div class="pbar"><i style="width:${(Battle.playerScore / 5) * 100}%;background:var(--green)"></i></div>
      </div>
      <div class="pz-score-meter">
        <div class="pz-meter-row">
          <span>${oppName}</span>
          <b>${Battle.oppScore}</b>
        </div>
        <div class="pbar"><i style="width:${(Battle.oppScore / 5) * 100}%;background:#f07a6a"></i></div>
      </div>
    </div>

    ${isFrozen ? `<div class="pz-frozen-alert" id="battleFreezeMsg">❄️ ${t("battle.frozen", { s: freezeSecs })}</div>` : ""}

    <div class="pz-opp-ticker card" style="margin:12px 0">
      <div class="small muted" id="oppStatusLbl" style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
        <span>${t("battle.opp_thinking", { name: oppName })}</span>
        <span class="spinner" style="width:12px;height:12px;border-width:2px"></span>
      </div>
      <div class="pbar"><i id="oppProgressBar" style="width:0%;background:#f59e0b;transition:width 0.1s linear"></i></div>
    </div>

    ${roundResultHtml}

    <div class="actions" style="margin-top:12px">
      <button class="btn" data-act="battle-menu">${t("battle.quit")}</button>
    </div>
  </div>`;
}

function rerenderBattle() {
  if (Battle.state === "round" && Battle.curZ) {
    showBattleRound(false);
  } else if (Battle.state === "game_over") {
    renderPanel();
  }
}

// ------------------------------------------------------------------ 5. Custom Puzzles (#/custom)
const CustomFilters = {
  theme: "all",
  phase: "all",
  colour: "all",
  cls: "all",
  game: "all",
  schedule: "all",
};

function srsFilterMatch(z, sched) {
  if (!sched || sched === "all") return true;
  const rec = typeof srsGet === "function" ? srsGet(z.id) : null;
  if (sched === "due") return !!(rec && rec.due <= Date.now());
  if (sched === "new") return !rec;
  if (sched === "learned") return !!(rec && rec.box >= 4);
  return true;
}

function filterPuzzlesBy(f) {
  return puzzles.filter((z) =>
    (f.theme === "all" || z.pz.theme === f.theme) &&
    (f.phase === "all" || z.phase === f.phase) &&
    (f.colour === "all" || (f.colour === "white" ? z.p.w : !z.p.w)) &&
    (f.cls === "all" || z.p.cls === f.cls) &&
    (f.game === "all" || z.g.id === f.game) &&
    srsFilterMatch(z, f.schedule)
  );
}

function countCustomMatches() {
  return filterPuzzlesBy(CustomFilters).length;
}

async function routeCustom() {
  stopRush();
  stopBattle();
  showView("vPage");
  await loadAllReviews().catch(() => {});
  if (!puzzles.length) {
    renderPuzzlesEmptyState("custom.title");
    return;
  }
  renderCustom();
}

function renderCustom() {
  const matchCount = countCustomMatches();
  const savedSets = store.get("pzsets", []);

  // Theme counts
  const themeCounts = {};
  puzzles.forEach((z) => { themeCounts[z.pz.theme] = (themeCounts[z.pz.theme] || 0) + 1; });

  const chip = (group, val, label, on) =>
    `<button class="pz-chip${on ? " on" : ""}" data-cf-group="${group}" data-cf-val="${val}">${esc(label)}</button>`;

  const themesChips = chip("theme", "all", t("custom.all"), CustomFilters.theme === "all") +
    Object.keys(THEMES).filter((k) => themeCounts[k]).map((k) =>
      chip("theme", k, `${t("theme." + k)} (${themeCounts[k]})`, CustomFilters.theme === k)
    ).join("");

  const phaseChips = [
    chip("phase", "all", t("custom.all"), CustomFilters.phase === "all"),
    chip("phase", "open", t("phase.open"), CustomFilters.phase === "open"),
    chip("phase", "mid", t("phase.mid"), CustomFilters.phase === "mid"),
    chip("phase", "end", t("phase.end"), CustomFilters.phase === "end"),
  ].join("");

  const colourChips = [
    chip("colour", "all", t("custom.all"), CustomFilters.colour === "all"),
    chip("colour", "white", t("custom.white"), CustomFilters.colour === "white"),
    chip("colour", "black", t("custom.black"), CustomFilters.colour === "black"),
  ].join("");

  const classChips = [
    chip("cls", "all", t("custom.all"), CustomFilters.cls === "all"),
    chip("cls", "blunder", t("cls.blunder"), CustomFilters.cls === "blunder"),
    chip("cls", "mistake", t("cls.mistake"), CustomFilters.cls === "mistake"),
    chip("cls", "miss", t("cls.miss"), CustomFilters.cls === "miss"),
    chip("cls", "inaccuracy", t("cls.inaccuracy"), CustomFilters.cls === "inaccuracy"),
  ].join("");

  const scheduleChips = [
    chip("schedule", "all", t("custom.all"), CustomFilters.schedule === "all"),
    chip("schedule", "due", t("srs.filter_due"), CustomFilters.schedule === "due"),
    chip("schedule", "new", t("srs.filter_new"), CustomFilters.schedule === "new"),
    chip("schedule", "learned", t("srs.filter_learned"), CustomFilters.schedule === "learned"),
  ].join("");

  const gamesWith = [...new Set(puzzles.map((z) => z.g))];
  const gameChips = [
    chip("game", "all", t("custom.all"), CustomFilters.game === "all"),
    ...gamesWith.map((g) =>
      chip("game", g.id, t("prac.vs", { opp: opp(g) }) + (g.date ? " · " + g.date : ""), CustomFilters.game === g.id)
    ),
  ].join("");

  // Saved sets list
  let savedSetsHtml = "";
  if (savedSets.length) {
    savedSetsHtml = savedSets.map((s, idx) => {
      const cnt = filterPuzzlesBy(s.filter || {}).length;
      return `<div class="pz-saved-row card">
        <div class="pz-saved-info">
          <b>${esc(s.name)}</b>
          <span class="small muted">${cnt} ${t("nav.puzzles").toLowerCase()}</span>
        </div>
        <div class="pz-saved-actions">
          <button class="btn sm green" data-act="custom-load-set" data-set-idx="${idx}">${t("custom.start")}</button>
          <button class="btn sm" data-act="custom-delete-set" data-set-idx="${idx}">${t("custom.delete")}</button>
        </div>
      </div>`;
    }).join("");
  } else {
    savedSetsHtml = `<div class="muted small">${t("custom.no_sets")}</div>`;
  }

  $("page").innerHTML = `<div class="pz-custom-page">
    <div class="pz-mode-header">
      <h1><svg viewBox="0 0 28 28" width="32" height="32" fill="none"><path d="M3 7.5a2 2 0 0 1 2-2h8.5v16.5H5a2 2 0 0 1-2-2V7.5z" fill="#78350f"/><path d="M25 7.5a2 2 0 0 0-2-2h-8.5v16.5H23a2 2 0 0 0 2-2V7.5z" fill="#78350f"/><path d="M4.5 7a1.5 1.5 0 0 1 1.5-1.5H13.5v15H6a1.5 1.5 0 0 1-1.5-1.5V7z" fill="#fef3c7"/><path d="M23.5 7a1.5 1.5 0 0 0-1.5-1.5H14.5v15H22a1.5 1.5 0 0 0 1.5-1.5V7z" fill="#fde68a"/><line x1="14" y1="5.5" x2="14" y2="21" stroke="#92400e" stroke-width="1.5"/></svg>${t("custom.title")}</h1>
      <p class="muted">${t("custom.sub")}</p>
    </div>

    <div class="pz-filter-card card2">
      <div class="pz-filter-sec">
        <label class="pz-filter-label">${t("custom.theme")}</label>
        <div class="pz-chips-wrap">${themesChips}</div>
      </div>
      <div class="pz-filter-sec">
        <label class="pz-filter-label">${t("custom.phase")}</label>
        <div class="pz-chips-wrap">${phaseChips}</div>
      </div>
      <div class="pz-filter-sec">
        <label class="pz-filter-label">${t("custom.colour")}</label>
        <div class="pz-chips-wrap">${colourChips}</div>
      </div>
      <div class="pz-filter-sec">
        <label class="pz-filter-label">${t("custom.class")}</label>
        <div class="pz-chips-wrap">${classChips}</div>
      </div>
      <div class="pz-filter-sec">
        <label class="pz-filter-label">${t("srs.filter_schedule")}</label>
        <div class="pz-chips-wrap">${scheduleChips}</div>
      </div>
      ${gamesWith.length ? `<div class="pz-filter-sec">
        <label class="pz-filter-label">${t("custom.game")}</label>
        <div class="pz-chips-wrap">${gameChips}</div>
      </div>` : ""}

      <div class="pz-filter-footer">
        <div class="pz-live-count">
          <span class="count-badge">${matchCount}</span>
          <b>${t("custom.count", { n: matchCount })}</b>
        </div>
        <button class="btn green" data-act="custom-start" ${matchCount === 0 ? "disabled" : ""}>${t("custom.start")}</button>
      </div>
    </div>

    <div class="pz-save-sec card2" style="margin-top:20px">
      <h3>${t("custom.save_set")}</h3>
      <div class="pz-save-form" style="display:flex;gap:8px;margin-top:10px">
        <input type="text" id="pzSetName" class="pz-name-input" placeholder="${t("custom.set_name")}" style="flex:1;background:var(--raise);border:0;color:var(--text);padding:8px 12px;border-radius:6px;font:inherit">
        <button class="btn" data-act="custom-save">${t("custom.save_btn")}</button>
      </div>
    </div>

    <div class="pz-saved-list-sec card2" style="margin-top:20px">
      <h3 style="margin-bottom:12px">${t("custom.saved_sets")}</h3>
      <div class="pz-saved-grid">${savedSetsHtml}</div>
    </div>
  </div>`;
}

function startCustomSession(filter) {
  if (filter.theme) P.filter.theme = filter.theme;
  if (filter.phase) P.filter.phase = filter.phase;
  if (filter.game) P.filter.game = filter.game;
  P.queue = filterPuzzlesBy(filter);
  P.queue.sort((a, b) => (!!solved[a.id] - !!solved[b.id]) || (b.p.drop - a.p.drop));
  P.qi = 0;
  P.requeued = new Set();
  P.source = "practice";
  go("puzzles");
  App.route = "puzzles";
  markNav("puzzles");
  showView("vBoard");
  startPuzzle(P.queue[0] || null, "practice");
}

// ------------------------------------------------------------------ Event listeners for Puzzles
document.addEventListener("click", (e) => {
  // Flyout item click
  const flyItem = e.target.closest(".pz-flyout-item");
  if (flyItem) {
    const routeName = flyItem.dataset.route;
    closePuzzlesFlyout(true);
    Sound.unlock();
    go(routeName);
    route();
    return;
  }

  // Rush start mode click
  const rushBtn = e.target.closest("[data-rush-mode]");
  if (rushBtn) {
    startRush(rushBtn.dataset.rushMode);
    return;
  }

  // Battle difficulty click
  const battleBtn = e.target.closest("[data-battle-diff]");
  if (battleBtn) {
    startBattle(battleBtn.dataset.battleDiff);
    return;
  }

  // Custom filter chips
  const chipBtn = e.target.closest("[data-cf-group]");
  if (chipBtn) {
    const grp = chipBtn.dataset.cfGroup;
    const val = chipBtn.dataset.cfVal;
    CustomFilters[grp] = val;
    renderCustom();
    return;
  }

  // Actions
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const a = b.dataset.act;

  if (a === "rush-restart") {
    startRush(Rush.mode);
  } else if (a === "rush-menu") {
    stopRush();
    Rush.state = "start";
    showView("vPage");
    renderRushStart();
  } else if (a === "battle-next-round") {
    if (Battle.round >= 5) {
      Battle.state = "game_over";
      renderPanel();
    } else {
      Battle.round++;
      showBattleRound(true);
    }
  } else if (a === "battle-rematch") {
    startBattle(Battle.difficulty);
  } else if (a === "battle-menu") {
    stopBattle();
    Battle.state = "start";
    showView("vPage");
    renderBattleStart();
  } else if (a === "custom-start") {
    startCustomSession(CustomFilters);
  } else if (a === "custom-save") {
    const input = $("pzSetName");
    const name = input ? input.value.trim() : "";
    if (!name) return;
    const sets = store.get("pzsets", []);
    sets.push({ name, filter: Object.assign({}, CustomFilters) });
    store.set("pzsets", sets);
    if (input) input.value = "";
    toast(t("custom.save_set") + " ✓");
    renderCustom();
  } else if (a === "custom-load-set") {
    const idx = +b.dataset.setIdx;
    const sets = store.get("pzsets", []);
    if (sets[idx]) startCustomSession(sets[idx].filter);
  } else if (a === "custom-delete-set") {
    const idx = +b.dataset.setIdx;
    const sets = store.get("pzsets", []);
    sets.splice(idx, 1);
    store.set("pzsets", sets);
    renderCustom();
  }
});

// Initialize flyout positioning and listeners on boot
initPuzzlesNav();
window.addEventListener("resize", () => {
  if (!$("puzzlesFlyout") || $("puzzlesFlyout").hidden) return;
  positionPuzzlesFlyout();
});

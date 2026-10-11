// ================================================================== Spaced Repetition (SRS)
"use strict";

const SRS_INTERVALS = [0, 1, 3, 7, 14, 30]; // days per box 0..5

function srsGet(id) {
  const data = store.get("srs", {});
  return data[id] || null;
}

function srsDue(now = Date.now()) {
  const data = store.get("srs", {});
  return (puzzles || []).filter((z) => {
    const entry = data[z.id];
    return entry && typeof entry.due === "number" && entry.due <= now;
  });
}

function srsNew() {
  const data = store.get("srs", {});
  return (puzzles || []).filter((z) => !data[z.id]);
}

function srsRecord(z, outcome) {
  const id = typeof z === "string" ? z : (z && z.id);
  if (!id) return null;
  const data = store.get("srs", {});
  const prev = data[id] || null;

  let box;
  if (outcome === "clean") {
    box = Math.min(5, (prev ? prev.box : 0) + 1);
  } else if (outcome === "hinted") {
    box = Math.max(1, prev ? prev.box : 1);
  } else {
    // "failed" (gave up / revealed / skipped after wrong)
    box = 0;
  }

  const seen = (prev ? (prev.seen || 0) : 0) + 1;
  const lapses = (prev ? (prev.lapses || 0) : 0) + (outcome === "failed" ? 1 : 0);
  const now = Date.now();
  const due = box === 0 ? now + 10 * 60 * 1000 : now + SRS_INTERVALS[box] * 86400 * 1000;
  const entry = { box, due, seen, lapses, last: now };

  data[id] = entry;
  store.set("srs", data);

  if (typeof updateSrsBadges === "function") {
    updateSrsBadges();
  }
  return entry;
}

function updateSrsBadges() {
  const due = typeof srsDue === "function" ? srsDue() : [];
  const n = due.length;
  const navBadge = $("srsNavBadge");
  const flyBadge = $("srsFlyoutBadge");
  [navBadge, flyBadge].forEach((b) => {
    if (!b) return;
    if (n > 0) {
      b.textContent = n > 99 ? "99+" : String(n);
      b.hidden = false;
    } else {
      b.hidden = true;
      b.textContent = "";
    }
  });
}

function startDueSession() {
  const due = typeof srsDue === "function" ? srsDue() : [];
  if (!due.length) return;
  const sorted = due.slice().sort((a, b) => {
    const ea = srsGet(a.id);
    const eb = srsGet(b.id);
    const da = ea ? ea.due : 0;
    const db = eb ? eb.due : 0;
    return da - db;
  });
  P.filter = { theme: "all", phase: "all", game: "all", unsolved: false };
  P.queue = sorted;
  P.qi = 0;
  P.requeued = new Set();
  P.source = "practice";
  go("puzzles");
  App.route = "puzzles";
  markNav("puzzles");
  showView("vBoard");
  startPuzzle(P.queue[0] || null, "practice");
}

function srsNextDueRelative(now = Date.now()) {
  const srsData = store.get("srs", {});
  let minDue = Infinity;
  for (const z of (puzzles || [])) {
    const entry = srsData[z.id];
    if (entry && typeof entry.due === "number" && entry.due > now) {
      if (entry.due < minDue) minDue = entry.due;
    }
  }
  if (!isFinite(minDue)) return null;
  const diffMs = minDue - now;
  const diffMin = Math.round(diffMs / 60000);
  const diffHours = Math.round(diffMs / 3600000);
  const diffDays = Math.round(diffMs / 86400000);

  if (diffMin < 60) {
    return tn("srs.rel_min", Math.max(1, diffMin));
  } else if (diffHours < 24) {
    return tn("srs.rel_hour", Math.max(1, diffHours));
  } else {
    return tn("srs.rel_day", Math.max(1, diffDays));
  }
}

function srsPracticeHeaderHTML() {
  if (!puzzles || !puzzles.length) return "";
  const due = srsDue();
  const dueCount = due.length;
  const counts = [0, 0, 0, 0, 0, 0];
  const srsData = store.get("srs", {});
  for (const z of puzzles) {
    const entry = srsData[z.id];
    if (entry && typeof entry.box === "number" && entry.box >= 0 && entry.box <= 5) {
      counts[entry.box]++;
    }
  }
  const maxCount = Math.max(1, ...counts);

  let caughtUpText = "";
  if (dueCount === 0) {
    const rel = srsNextDueRelative();
    caughtUpText = rel ? t("srs.caught_up_next", { time: rel }) : t("srs.caught_up");
  }

  const boxSegments = counts.map((cnt, b) => {
    const pct = maxCount > 0 ? Math.round((cnt / maxCount) * 100) : 0;
    const title = t("srs.box_title", { b, n: cnt });
    return `<div class="srs-box-seg" title="${esc(title)}">` +
      `<div class="srs-bar-track"><div class="srs-bar-fill box-${b}" style="height:${pct}%"></div></div>` +
      `<div class="srs-box-info"><span class="srs-box-cnt">${cnt}</span><span class="srs-box-num">${b}</span></div>` +
      `</div>`;
  }).join("");

  return `<div class="srs-card card">` +
    `<div class="srs-head">` +
      `<div class="srs-pill">` +
        `<span class="srs-pill-dot ${dueCount > 0 ? "active" : ""}"></span>` +
        `<span class="srs-pill-lbl">${t("srs.due_today")}</span>` +
        `<span class="srs-pill-n">${dueCount}</span>` +
      `</div>` +
      (dueCount > 0
        ? `<button class="btn green sm srs-review-btn" data-act="srs-review-due">${t("srs.review_due", { n: dueCount })}</button>`
        : `<div class="srs-calm">${esc(caughtUpText)}</div>`
      ) +
    `</div>` +
    `<div class="srs-boxes-wrap">` +
      `<div class="srs-boxes">${boxSegments}</div>` +
      `<div class="srs-legend muted small">${t("srs.legend")}</div>` +
    `</div>` +
  `</div>`;
}

// Global click delegation for SRS review button
document.addEventListener("click", (e) => {
  const btn = e.target.closest('[data-act="srs-review-due"]');
  if (btn) {
    startDueSession();
  }
});

// Update badges on hash and history changes
window.addEventListener("popstate", () => updateSrsBadges());
window.addEventListener("hashchange", () => updateSrsBadges());

// Initialize badges as soon as script runs or DOM ready
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => updateSrsBadges());
} else {
  updateSrsBadges();
}

// Fill the due badge at startup, but only load every review when something has been scheduled already.
setTimeout(() => { if (Object.keys(store.get("srs", {})).length) loadAllReviews().catch(() => {}); }, 1500);

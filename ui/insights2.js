"use strict";

var trendMetric = "acc";

function getIsoWeek(date) {
  var d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  var dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  var yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  var weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  return d.getUTCFullYear() + "-W" + String(weekNo).padStart(2, "0");
}

function getPlanState() {
  var curWeek = getIsoWeek(new Date());
  var saved = store.get("plan", null);
  if (saved && saved.week === curWeek && Array.isArray(saved.done)) {
    return saved;
  }
  var fresh = { week: curWeek, done: [] };
  store.set("plan", fresh);
  return fresh;
}

function parseTc(tc) {
  if (!tc || typeof tc !== "string" || tc.includes("/") || tc === "-") return null;
  var parts = tc.split("+");
  var base = parseInt(parts[0], 10);
  var inc = parts[1] != null ? parseInt(parts[1], 10) : 0;
  if (!Number.isFinite(base) || base <= 0) return null;
  return { base: base, inc: Number.isFinite(inc) ? inc : 0 };
}

function getHistoryMap() {
  var hMap = new Map();
  if (typeof LIB !== "undefined" && LIB.history && Array.isArray(LIB.history.games)) {
    for (var i = 0; i < LIB.history.games.length; i++) {
      var h = LIB.history.games[i];
      if (h && h.id) hMap.set(h.id, h);
    }
  }
  return hMap;
}

function getGameEndTime(g, hMap) {
  var h = hMap.get(g.id) || g.meta;
  if (h && h.end) return h.end;
  if (g.date) {
    var ms = new Date(g.date).getTime();
    if (!isNaN(ms)) return Math.floor(ms / 1000);
  }
  return 0;
}

// ================================================================== Card 1: Time Management
function renderTimeCard(gs) {
  var usableMoves = [];
  for (var i = 0; i < gs.length; i++) {
    var g = gs[i];
    var tc = parseTc(g.timeControl);
    if (!tc) continue;
    var base = tc.base;
    var inc = tc.inc;
    var prevOwnClk = base;
    var isWhite = !!g.myWhite;
    var ownMove = 0;
    var plies = g.plies || [];
    for (var j = 0; j < plies.length; j++) {
      var p = plies[j];
      var isMine = p.mine != null ? p.mine : (p.w === isWhite);
      if (!isMine) continue;
      ownMove++;
      if (p.clk == null) {
        prevOwnClk = null;
        continue;
      }
      if (prevOwnClk == null) {
        prevOwnClk = p.clk;
        continue;
      }
      var spent = Math.max(0, prevOwnClk - p.clk + inc);
      var clockBefore = prevOwnClk;
      prevOwnClk = p.clk;
      usableMoves.push({
        game: g,
        base: base,
        inc: inc,
        spent: spent,
        clockBefore: clockBefore,
        clkAfter: p.clk,
        ownMove: ownMove,
        cls: p.cls,
        isPressure: clockBefore < Math.max(10, 0.1 * base),
        isBad: p.cls === "mistake" || p.cls === "miss" || p.cls === "blunder",
        isBlunderOrMistake: p.cls === "mistake" || p.cls === "blunder"
      });
    }
  }

  // Metrics (skip when fewer than 15 usable moves in total)
  if (usableMoves.length < 15) return "";

  var pressured = [];
  var outside = [];
  var totalSpent = 0;
  for (var k = 0; k < usableMoves.length; k++) {
    var m = usableMoves[k];
    totalSpent += m.spent;
    if (m.isPressure) pressured.push(m);
    else outside.push(m);
  }

  var pBad = 0;
  for (var pb = 0; pb < pressured.length; pb++) {
    if (pressured[pb].isBad) pBad++;
  }
  var oBad = 0;
  for (var ob = 0; ob < outside.length; ob++) {
    if (outside[ob].isBad) oBad++;
  }

  var pShare = pressured.length > 0 ? (pBad / pressured.length) : 0;
  var oShare = outside.length > 0 ? (oBad / outside.length) : 0;
  var ratio = oShare > 0 ? (pShare / oShare) : (pBad > 0 && pressured.length >= 10 ? 9.9 : 1);
  var showRatio = pressured.length >= 10 && ratio >= 1.5;

  var pPct = Math.round(pShare * 100);
  var oPct = Math.round(oShare * 100);
  var conclusionHtml = showRatio
    ? `<div class="ins-conclusion bad"><b>${t("ins.time_pressure_conclusion", { n: ratio.toFixed(1) })}</b> <span class="muted">(${t("ins.time_pressure_shares", { p: pPct, o: oPct })})</span></div>`
    : `<div class="ins-conclusion">${t("ins.time_pressure_neutral")} <span class="muted">(${t("ins.time_pressure_shares", { p: pPct, o: oPct })})</span></div>`;

  // Impulsive moves: moves in < 1.5 s (when base >= 180 s) that were mistakes/blunders
  var totalMistakes180 = 0;
  var impulsiveCount = 0;
  for (var im = 0; im < usableMoves.length; im++) {
    var um = usableMoves[im];
    if (um.base >= 180 && um.isBlunderOrMistake) {
      totalMistakes180++;
      if (um.spent < 1.5) impulsiveCount++;
    }
  }
  var impulsiveShare = totalMistakes180 > 0 ? Math.round((100 * impulsiveCount) / totalMistakes180) : 0;

  // Average seconds per move: opening (first 10 own moves), middlegame, endgame
  var sumOpen = 0, cntOpen = 0;
  var sumMid = 0, cntMid = 0;
  var sumEnd = 0, cntEnd = 0;
  for (var pm = 0; pm < usableMoves.length; pm++) {
    var move = usableMoves[pm];
    if (move.ownMove <= 10) {
      sumOpen += move.spent;
      cntOpen++;
    } else if (move.ownMove <= 30) {
      sumMid += move.spent;
      cntMid++;
    } else {
      sumEnd += move.spent;
      cntEnd++;
    }
  }

  var avgOpen = cntOpen > 0 ? sumOpen / cntOpen : 0;
  var avgMid = cntMid > 0 ? sumMid / cntMid : 0;
  var avgEnd = cntEnd > 0 ? sumEnd / cntEnd : 0;
  var avgOverall = usableMoves.length > 0 ? totalSpent / usableMoves.length : 0;
  var maxPhaseAvg = Math.max(0.1, avgOpen, avgMid, avgEnd);

  // Sparkline: average clock left by move number (1..40)
  var sparkPoints = [];
  for (var mvNo = 1; mvNo <= 40; mvNo++) {
    var atM = [];
    for (var sm = 0; sm < usableMoves.length; sm++) {
      if (usableMoves[sm].ownMove === mvNo) atM.push(usableMoves[sm]);
    }
    if (!atM.length) break;
    var sumFrac = 0;
    for (var af = 0; af < atM.length; af++) {
      sumFrac += Math.max(0, Math.min(1, atM[af].clkAfter / atM[af].base));
    }
    sparkPoints.push({ m: mvNo, frac: sumFrac / atM.length });
  }

  var sparkSvg = "";
  if (sparkPoints.length >= 2) {
    var svgW = 560;
    var svgH = 80;
    var padL = 36;
    var padR = 20;
    var padT = 12;
    var padB = 22;
    var plotW = svgW - padL - padR;
    var plotH = svgH - padT - padB;
    var y10 = padT + (1 - 0.10) * plotH;

    var pathCoords = [];
    for (var spi = 0; spi < sparkPoints.length; spi++) {
      var sx = padL + (spi / (sparkPoints.length - 1)) * plotW;
      var sy = padT + (1 - sparkPoints[spi].frac) * plotH;
      pathCoords.push((spi === 0 ? "M" : "L") + " " + sx.toFixed(1) + " " + sy.toFixed(1));
    }

    var lastIdx = sparkPoints.length - 1;
    var midIdx = Math.floor(sparkPoints.length / 2);
    var midX = padL + (midIdx / lastIdx) * plotW;

    sparkSvg = `<div class="ins-spark-wrap">
      <h4>${t("ins.time_spark_title")}</h4>
      <svg viewBox="0 0 ${svgW} ${svgH}" class="ins-spark-svg">
        <line x1="${padL}" y1="${y10.toFixed(1)}" x2="${(padL + plotW).toFixed(1)}" y2="${y10.toFixed(1)}" class="ins-spark-thresh" />
        <text x="${padL - 6}" y="${(y10 + 3).toFixed(1)}" text-anchor="end" class="ins-spark-lbl" fill="#fa412d">10%</text>
        <path d="${pathCoords.join(" ")}" class="ins-spark-line" />
        <text x="${padL}" y="${svgH - 4}" class="ins-spark-lbl">1</text>
        <text x="${midX.toFixed(1)}" y="${svgH - 4}" text-anchor="middle" class="ins-spark-lbl">${sparkPoints[midIdx].m}</text>
        <text x="${(padL + plotW).toFixed(1)}" y="${svgH - 4}" text-anchor="end" class="ins-spark-lbl">${sparkPoints[lastIdx].m}</text>
      </svg>
    </div>`;
  }

  return `<div class="card2 ins2-card">
    <h3>${t("ins.time_card")}</h3>
    <div class="ins-stats">
      <div class="card">
        <b>${showRatio ? ratio.toFixed(1) + "×" : (pressured.length ? pPct + "%" : "–")}</b>
        <span>${t("ins.time_stat_pressure")}</span>
        <span class="sub">${pressured.length ? t("ins.time_pressure_shares", { p: pPct, o: oPct }) : "–"}</span>
      </div>
      <div class="card">
        <b>${impulsiveCount}</b>
        <span>${t("ins.time_stat_impulsive")}</span>
        <span class="sub">${impulsiveShare}% ${t("ins.time_stat_impulsive_sub")}</span>
      </div>
      <div class="card">
        <b>${avgOverall.toFixed(1)}s</b>
        <span>${t("ins.time_stat_avg")}</span>
        <span class="sub">${usableMoves.length} moves</span>
      </div>
    </div>
    ${conclusionHtml}
    <div class="ins-time-phase">
      <h4>${t("ins.time_phase_title")}</h4>
      <div class="ins-phase-bar">
        <span>${t("ins.time_phase_open")}</span>
        <div class="tr"><div class="fi" style="width:${Math.round((avgOpen / maxPhaseAvg) * 100)}%"></div></div>
        <b>${avgOpen.toFixed(1)}s</b>
      </div>
      <div class="ins-phase-bar">
        <span>${t("ins.time_phase_mid")}</span>
        <div class="tr"><div class="fi" style="width:${Math.round((avgMid / maxPhaseAvg) * 100)}%"></div></div>
        <b>${avgMid.toFixed(1)}s</b>
      </div>
      <div class="ins-phase-bar">
        <span>${t("ins.time_phase_end")}</span>
        <div class="tr"><div class="fi" style="width:${Math.round((avgEnd / maxPhaseAvg) * 100)}%"></div></div>
        <b>${avgEnd.toFixed(1)}s</b>
      </div>
    </div>
    ${sparkSvg}
  </div>`;
}

// ================================================================== Card 2: Trends ("Progress")
function renderTrendsCard(gs) {
  var hMap = getHistoryMap();
  gs = gs.filter(function(g) { return g.source !== "played"; });     // bot games would skew accuracy and rating trends
  var sorted = gs.slice().sort(function(a, b) {
    return getGameEndTime(a, hMap) - getGameEndTime(b, hMap);
  });

  var pts = [];
  for (var i = 0; i < sorted.length; i++) {
    var g = sorted[i];
    var h = hMap.get(g.id) || g.meta || {};
    var end = getGameEndTime(g, hMap);
    var oppName = (g.myWhite ? (g.black || (h.black && h.black.name)) : (g.white || (h.white && h.white.name))) || "?";
    if (trendMetric === "acc") {
      var acc = g.myAcc != null ? g.myAcc : (g.myWhite ? g.accW : g.accB);
      if (acc != null && !isNaN(acc)) {
        pts.push({ g: g, h: h, end: end, opp: oppName, val: acc });
      }
    } else {
      var rRaw = g.myWhite ? (h.white && h.white.rating) : (h.black && h.black.rating);
      var r = parseInt(rRaw, 10);
      if (!isNaN(r) && r > 0) {
        pts.push({ g: g, h: h, end: end, opp: oppName, val: r });
      }
    }
  }

  var chipsHtml = `<div class="ins-trend-chips">
    <button class="btn sm${trendMetric === "acc" ? " on" : ""}" data-trend="acc">${t("ins.trend_acc")}</button>
    <button class="btn sm${trendMetric === "rating" ? " on" : ""}" data-trend="rating">${t("ins.trend_rating")}</button>
  </div>`;

  if (pts.length < 3) {
    return `<div class="card2 ins2-card">
      <div class="ins-trend-head">
        <h3>${t("ins.trend_card")}</h3>
        ${chipsHtml}
      </div>
      <div class="empty muted" style="padding:28px 10px">${t("ins.trend_empty")}</div>
    </div>`;
  }

  // Moving average of the last 5 games
  for (var mi = 0; mi < pts.length; mi++) {
    var win = pts.slice(Math.max(0, mi - 4), mi + 1);
    var maSum = 0;
    for (var w = 0; w < win.length; w++) maSum += win[w].val;
    pts[mi].ma = maSum / win.length;
  }

  var firstVal = pts[0].val;
  var lastVal = pts[pts.length - 1].val;
  var delta = lastVal - firstVal;
  var deltaStr = (delta >= 0 ? "+" : "−") + (trendMetric === "acc" ? Math.abs(delta).toFixed(1) + "%" : Math.abs(Math.round(delta)));
  var firstStr = trendMetric === "acc" ? firstVal.toFixed(1) + "%" : String(Math.round(firstVal));
  var lastStr = trendMetric === "acc" ? lastVal.toFixed(1) + "%" : String(Math.round(lastVal));

  var summaryHtml = `<div class="ins-trend-summary">
    <span>${t("ins.trend_first", { v: firstStr })}</span>
    <span>${t("ins.trend_last", { v: lastStr })}</span>
    <span class="delta${delta < 0 ? " neg" : ""}">${t("ins.trend_delta", { delta: deltaStr })}</span>
  </div>`;

  var svgW = 640;
  var svgH = 220;
  var padL = 46;
  var padR = 24;
  var padT = 24;
  var padB = 34;
  var plotW = svgW - padL - padR;
  var plotH = svgH - padT - padB;

  var allVals = [];
  for (var vi = 0; vi < pts.length; vi++) {
    allVals.push(pts[vi].val);
    allVals.push(pts[vi].ma);
  }
  var minV = Math.min.apply(null, allVals);
  var maxV = Math.max.apply(null, allVals);

  var yMin, yMax;
  if (trendMetric === "acc") {
    yMin = Math.max(0, Math.floor((minV - 5) / 5) * 5);
    yMax = Math.min(100, Math.ceil((maxV + 5) / 5) * 5);
    if (yMax - yMin < 15) yMax = Math.min(100, yMin + 20);
  } else {
    yMin = Math.floor((minV - 25) / 50) * 50;
    yMax = Math.ceil((maxV + 25) / 50) * 50;
    if (yMax - yMin < 50) yMax = yMin + 100;
  }

  function getX(idx) {
    return padL + (idx / (pts.length - 1)) * plotW;
  }
  function getY(val) {
    return padT + (1 - (val - yMin) / (yMax - yMin)) * plotH;
  }

  // Grid lines
  var gridSteps = 4;
  var gridSvg = "";
  for (var step = 0; step <= gridSteps; step++) {
    var gv = yMin + (step / gridSteps) * (yMax - yMin);
    var gy = getY(gv);
    var gLabel = trendMetric === "acc" ? gv.toFixed(0) + "%" : Math.round(gv);
    gridSvg += `<line x1="${padL}" y1="${gy.toFixed(1)}" x2="${(padL + plotW).toFixed(1)}" y2="${gy.toFixed(1)}" class="ins-trend-grid" />
      <text x="${padL - 8}" y="${(gy + 4).toFixed(1)}" text-anchor="end" class="ins-trend-axis">${gLabel}</text>`;
  }

  // Moving average line
  var maPathCoords = [];
  for (var pi = 0; pi < pts.length; pi++) {
    var mx = getX(pi);
    var my = getY(pts[pi].ma);
    maPathCoords.push((pi === 0 ? "M" : "L") + " " + mx.toFixed(1) + " " + my.toFixed(1));
  }

  // Dots with native <title> tooltip
  var dotsSvg = "";
  for (var di = 0; di < pts.length; di++) {
    var point = pts[di];
    var dx = getX(di);
    var dy = getY(point.val);
    var dateStr = typeof fmtDate === "function" ? fmtDate(point.end) : new Date(point.end * 1000).toDateString();
    var valFormatted = trendMetric === "acc" ? point.val.toFixed(1) + "%" : String(Math.round(point.val));
    var tooltip = dateStr + " · " + point.opp + " · " + valFormatted;
    dotsSvg += `<circle cx="${dx.toFixed(1)}" cy="${dy.toFixed(1)}" r="3.5" class="ins-trend-dot">
      <title>${esc(tooltip)}</title>
    </circle>`;
  }

  // Bottom date labels
  var firstDate = typeof fmtDate === "function" ? fmtDate(pts[0].end) : "";
  var lastDate = typeof fmtDate === "function" ? fmtDate(pts[pts.length - 1].end) : "";
  var dateLabelsSvg = `<text x="${padL}" y="${svgH - 8}" class="ins-trend-axis">${esc(firstDate)}</text>
    <text x="${(padL + plotW).toFixed(1)}" y="${svgH - 8}" text-anchor="end" class="ins-trend-axis">${esc(lastDate)}</text>`;

  return `<div class="card2 ins2-card">
    <div class="ins-trend-head">
      <h3>${t("ins.trend_card")}</h3>
      ${chipsHtml}
    </div>
    ${summaryHtml}
    <div class="ins-trend-chart-wrap">
      <svg viewBox="0 0 ${svgW} ${svgH}" preserveAspectRatio="none" class="ins-trend-svg">
        ${gridSvg}
        <path d="${maPathCoords.join(" ")}" class="ins-trend-line" preserveAspectRatio="none" />
        ${dotsSvg}
        ${dateLabelsSvg}
      </svg>
    </div>
    <div class="ins-trend-legend">
      <span><i class="dot-sample"></i> ${t("ins.trend_dot")}</span>
      <span><i class="line-sample"></i> ${t("ins.trend_ma")}</span>
    </div>
  </div>`;
}

// ================================================================== Card 3: Weekly Plan ("This week's plan")
function renderWeeklyPlanCard(gs) {
  var planState = getPlanState();
  var doneSet = new Set(planState.done || []);

  // Compute theme counts from puzzles array
  var th = {};
  if (typeof puzzles !== "undefined" && Array.isArray(puzzles)) {
    for (var i = 0; i < puzzles.length; i++) {
      var pz = puzzles[i].pz;
      if (pz && pz.theme) {
        th[pz.theme] = (th[pz.theme] || 0) + 1;
      }
    }
  }

  var candidates = [];

  // Candidate 1: Material given away
  var matThemes = ["hung_piece", "fell_for_tactic", "ignored_threat", "lost_pawn", "allowed_mate"];
  matThemes.sort(function(a, b) { return (th[b] || 0) - (th[a] || 0); });
  if (th[matThemes[0]]) {
    var topMat = matThemes[0];
    candidates.push({
      type: "material",
      key: "theme:" + topMat,
      weight: (th[topMat] || 0) * 3,
      titleKey: "ins.plan_material_title",
      descKey: "ins.plan_material_desc",
      descVars: { theme: t("theme." + topMat) },
      actionType: "theme",
      themeArg: topMat
    });
  }

  // Candidate 2: Missed tactics
  var tacThemes = ["missed_tactic", "missed_material", "missed_mate"];
  tacThemes.sort(function(a, b) { return (th[b] || 0) - (th[a] || 0); });
  if (th[tacThemes[0]]) {
    var topTac = tacThemes[0];
    candidates.push({
      type: "tactic",
      key: "theme:" + topTac,
      weight: (th[topTac] || 0) * 2.8,
      titleKey: "ins.plan_tactic_title",
      descKey: "ins.plan_tactic_desc",
      descVars: { theme: t("theme." + topTac) },
      actionType: "theme",
      themeArg: topTac
    });
  }

  // Candidate 3: Time management habit
  var timeLosses = 0;
  for (var tl = 0; tl < gs.length; tl++) {
    if (resultFor(gs[tl]) === "L" && /time/i.test(gs[tl].termination)) timeLosses++;
  }
  candidates.push({
    type: "time",
    key: "habit:time",
    weight: timeLosses > 0 ? timeLosses * 5 + 10 : 8,
    titleKey: "ins.plan_time_title",
    descKey: "ins.plan_time_desc",
    descVars: {},
    actionType: "habit"
  });

  // Candidate 4: Worst opening family with >= 3 games
  if (typeof openingFamily === "function") {
    var openStats = {};
    for (var og = 0; og < gs.length; og++) {
      var gObj = gs[og];
      var f = openingFamily(gObj.meta && gObj.meta.opening);
      if (!f) continue;
      var o = openStats[f] || (openStats[f] = { n: 0, W: 0, D: 0, L: 0 });
      o.n++;
      var r = resultFor(gObj);
      if (r === "W") o.W++;
      else if (r === "D") o.D++;
      else o.L++;
    }
    var qualOpenings = Object.entries(openStats)
      .filter(function(entry) { return entry[1].n >= 3; })
      .map(function(entry) {
        var name = entry[0], st = entry[1];
        var scorePct = Math.round((100 * (st.W + 0.5 * st.D)) / st.n);
        return { name: name, n: st.n, score: scorePct };
      })
      .sort(function(a, b) { return a.score - b.score; });

    if (qualOpenings.length && qualOpenings[0].score < 55) {
      var wOp = qualOpenings[0];
      candidates.push({
        type: "opening",
        key: "opening:" + wOp.name,
        weight: (60 - wOp.score) * 1.5 + wOp.n,
        titleKey: "ins.plan_opening_title",
        descKey: "ins.plan_opening_desc",
        descVars: { name: wOp.name, score: wOp.score, n: wOp.n },
        actionType: "opening"
      });
    }
  }

  // Candidate 5: Colour gap
  var accWhList = [], accBlList = [];
  for (var cg = 0; cg < gs.length; cg++) {
    var cgame = gs[cg];
    if (cgame.myAcc != null) {
      if (cgame.myWhite) accWhList.push(cgame.myAcc);
      else accBlList.push(cgame.myAcc);
    }
  }
  var avgFn = function(arr) { return arr.length ? arr.reduce(function(a, b) { return a + b; }, 0) / arr.length : null; };
  var accWh = avgFn(accWhList), accBl = avgFn(accBlList);
  if (accWh != null && accBl != null && Math.abs(accWh - accBl) >= 4) {
    var weakColorKey = accWh < accBl ? "white" : "black";
    candidates.push({
      type: "color",
      key: "color:" + weakColorKey,
      weight: Math.abs(accWh - accBl) * 2,
      titleKey: "ins.plan_color_title",
      descKey: "ins.plan_color_desc",
      descVars: { color: t("color." + weakColorKey) },
      actionType: "habit"
    });
  }

  // Candidate 6: Weakest phase
  var phCounts = { open: 0, mid: 0, end: 0 };
  if (typeof puzzles !== "undefined" && Array.isArray(puzzles)) {
    for (var pzi = 0; pzi < puzzles.length; pzi++) {
      var ph = puzzles[pzi].phase;
      if (ph && phCounts[ph] != null) phCounts[ph]++;
    }
  }
  var worstPhase = Object.keys(phCounts).sort(function(a, b) { return phCounts[b] - phCounts[a]; })[0];
  if (phCounts[worstPhase] >= 3) {
    candidates.push({
      type: "phase",
      key: "phase:" + worstPhase,
      weight: phCounts[worstPhase] * 2,
      titleKey: "ins.plan_phase_title",
      descKey: "ins.plan_phase_desc",
      descVars: { phase: t("phase." + worstPhase) },
      actionType: "phase",
      phaseArg: worstPhase
    });
  }

  // Fallback candidate
  candidates.push({
    type: "blunder",
    key: "habit:blunder_check",
    weight: 1,
    titleKey: "ins.plan_blunder_title",
    descKey: "ins.plan_blunder_desc",
    descVars: {},
    actionType: "habit"
  });

  // Sort candidates by weight descending and pick unique top 3
  candidates.sort(function(a, b) { return b.weight - a.weight; });
  var chosen = [];
  var seenTypes = new Set();
  for (var ci = 0; ci < candidates.length; ci++) {
    var cand = candidates[ci];
    if (!seenTypes.has(cand.type)) {
      seenTypes.add(cand.type);
      chosen.push(cand);
      if (chosen.length === 3) break;
    }
  }

  // If still fewer than 3, add any remaining
  for (var rmi = 0; rmi < candidates.length && chosen.length < 3; rmi++) {
    if (!chosen.includes(candidates[rmi])) chosen.push(candidates[rmi]);
  }

  var doneCount = 0;
  for (var di = 0; di < chosen.length; di++) {
    if (doneSet.has(chosen[di].key)) doneCount++;
  }
  var allDone = chosen.length > 0 && doneCount === chosen.length;

  var tasksHtml = chosen.map(function(task) {
    var isDone = doneSet.has(task.key);
    var actBtn = "";
    if (task.actionType === "theme") {
      actBtn = `<button class="btn sm green" data-act="theme" data-theme="${esc(task.themeArg)}">${t("ins.plan_practice")}</button>`;
    } else if (task.actionType === "phase") {
      actBtn = `<button class="btn sm green" data-act="phase" data-phase="${esc(task.phaseArg)}">${t("ins.plan_practice")}</button>`;
    } else if (task.actionType === "opening") {
      actBtn = `<button class="btn sm" data-act="scroll-openings">${t("ins.plan_openings")}</button>`;
    } else {
      actBtn = `<span class="ins-plan-habit">${t("ins.plan_habit")}</span>`;
    }

    var title = t(task.titleKey, task.descVars);
    var desc = t(task.descKey, task.descVars);

    return `<div class="ins-plan-task${isDone ? " done" : ""}">
      <input type="checkbox" class="ins-plan-check" data-plan-task="${esc(task.key)}" ${isDone ? "checked" : ""}>
      <div class="ins-plan-body">
        <div class="ins-plan-title">${esc(title)}</div>
        <p class="ins-plan-desc">${desc}</p>
      </div>
      <div class="ins-plan-act">${actBtn}</div>
    </div>`;
  }).join("");

  var pillText = tn("ins.plan_done_tasks", doneCount, { a: doneCount, n: chosen.length });
  var allDoneBanner = allDone
    ? `<div class="ins-plan-done-banner">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="#81b64c"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>
        <span>${t("ins.plan_all_done")}</span>
      </div>`
    : "";

  return `<div class="card2 ins2-card">
    <div class="ins-plan-head">
      <h3>${t("ins.plan_card")}</h3>
      <span class="ins-plan-pill${allDone ? " all-done" : ""}">${esc(pillText)}</span>
    </div>
    <div class="ins-plan-tasks">
      ${tasksHtml}
    </div>
    ${allDoneBanner}
  </div>`;
}

// ================================================================== Main entry point
function insightsExtra(gs) {
  if (!gs || !gs.length) return "";
  var card1 = renderTimeCard(gs);
  var card2 = renderTrendsCard(gs);
  var card3 = renderWeeklyPlanCard(gs);
  return `${card1}${card2}${card3}`;
}

// ================================================================== Delegated Event Listeners
if (typeof window !== "undefined" && !window.__insights2_events_registered) {
  window.__insights2_events_registered = true;
  document.addEventListener("click", function(e) {
    var btn = e.target.closest && e.target.closest("[data-trend]");
    if (btn) {
      trendMetric = btn.dataset.trend || "acc";
      if (typeof renderInsights === "function") renderInsights();
      return;
    }
    var scrollBtn = e.target.closest && e.target.closest("[data-act=scroll-openings]");
    if (scrollBtn) {
      var op = document.querySelector(".opn");
      if (op) op.scrollIntoView({ behavior: "smooth" });
      return;
    }
  });

  document.addEventListener("change", function(e) {
    var chk = e.target.closest && e.target.closest("[data-plan-task]");
    if (chk) {
      var key = chk.dataset.planTask;
      var st = getPlanState();
      var set = new Set(st.done || []);
      if (chk.checked) set.add(key); else set.delete(key);
      st.done = Array.from(set);
      store.set("plan", st);
      if (typeof renderInsights === "function") renderInsights();
    }
  });
}

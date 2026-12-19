// ================================================================== move effects
// "dynamic": a pale streak grows behind the moving piece like its ghost, a faint ring spreads where it lands, a captured
// piece swells and fades. "arcade": the streak glows electric blue for White and red for Black, and a captured piece
// turns red inside a red burst. The layer sits under the pieces so the streak stays behind the piece.
const MoveFX = {
  on: (style) => style === "dynamic" || style === "arcade",
  // Arcade tints a piece by using its image as a CSS mask. WebKit loads a mask image in a different mode and swaps out
  // the cached piece image under the same address, so every board redraw downloaded the pieces again and they stayed
  // blank until the download finished (seconds while the engine keeps the server busy). Masks therefore use a data:
  // copy of each image, fetched once under its own address; until it arrives the ghost is drawn untinted.
  masks: new Map(),
  mask(src) {
    if (!src || src.startsWith("data:")) return src;
    const m = MoveFX.masks.get(src);
    if (m !== undefined) return m;
    MoveFX.masks.set(src, null);
    fetch(src + (src.includes("?") ? "&" : "?") + "mask").then((r) => (r.ok ? r.blob() : Promise.reject()))
      .then((b) => new Promise((ok, no) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.onerror = no; fr.readAsDataURL(b); }))
      .then((u) => MoveFX.masks.set(src, u), () => MoveFX.masks.delete(src));
    return null;
  },
  warm() { "KQRBNPkqrbnp".split("").forEach((ch) => MoveFX.mask(pieceSrc(ch))); },
  layer(host) {
    let l = host.querySelector(":scope > .mfx");
    if (!l) { l = document.createElement("div"); l.className = "mfx"; host.insertBefore(l, host.querySelector(":scope > .pcs, :scope > .dpc")); }
    return l;
  },
  // a, b: [x, y] cells from and to; n: cells per side; white: the side that moved; src: the moving piece's image;
  // cap: { at: [x, y], src } for a capture
  play(host, { a, b, n = 8, ms, style, white, src, cap }) {
    if (!MoveFX.on(style) || !ms) return;
    const L = MoveFX.layer(host), c = 100 / n, blind = host.classList.contains("blind");
    const add = (html, life) => { const tp = document.createElement("template"); tp.innerHTML = html; const e = tp.content.firstElementChild; L.appendChild(e); setTimeout(() => e.remove(), life); };
    const box = (p, cls, inner) => `<div class="mfx-sq ${cls}" style="left:${p[0] * c}%;top:${p[1] * c}%;width:${c}%;height:${c}%">${inner}</div>`;
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
    const tone = style === "arcade" ? (white ? "cy" : "rd") : "gh";
    if (len) add(`<div class="mfx-trail ${tone}" style="left:${(a[0] + 0.5) * c}%;top:${(a[1] + 0.5) * c}%;width:${len * c}%;height:${c * 0.4}%;--rot:${Math.atan2(dy, dx)}rad;--ms:${ms}ms"></div>`, ms + 450);
    // afterimages: fading copies of the piece that follow a few steps behind it (tinted blue / red in arcade)
    if (style === "arcade") MoveFX.warm();
    const mk = style === "arcade" && MoveFX.mask(src);
    if (len && src && !blind) [[0.12, 0.42], [0.24, 0.22]].forEach(([lag, op]) => {
      const look = mk ? `mfx-ghost ${tone}" style="-webkit-mask-image:url(${mk});mask-image:url(${mk});` : `mfx-ghost" style="background-image:url(${src});`;
      add(`<div class="${look}width:${c}%;height:${c}%;--ax:${a[0] * 100}%;--ay:${a[1] * 100}%;--bx:${b[0] * 100}%;--by:${b[1] * 100}%;--ms:${ms}ms;--lag:${ms * lag}ms;--op:${op}"></div>`, ms * 1.4 + 100);
    });
    if (style === "dynamic") add(box(b, "", `<i class="mfx-ring"></i>`), 500);
    if (!cap) return;
    const img = blind ? "" : `<i class="mfx-pc" style="background-image:url(${cap.src})"></i>`;
    setTimeout(() => {
      if (style === "dynamic") add(box(cap.at, "free mfx-cap-d", img), 450);
      else {                                                   // arcade: the piece goes red (its own shape filled red) inside a red burst
        const rm = !blind && MoveFX.mask(cap.src);
        const red = rm ? `<i class="mfx-pc mfx-red" style="-webkit-mask-image:url(${rm});mask-image:url(${rm})"></i>` : "";
        add(box(cap.at, "mfx-glow", ""), 900); add(box(cap.at, "free mfx-cap-a", `<b class="mfx-burst"></b><span class="mfx-cap-in">${img}${red}</span>`), 650);
      }
    }, ms * (style === "arcade" ? 0.2 : 0.3));          // the captured piece starts to go as the attacker closes in
  },
};

// ================================================================== board (pieces, arrows, drag & drop, premoves)
const Board = (() => {
  const el = $("board"), sqL = $("sqs"), pcL = $("pcs"), arL = $("arrows"), uaL = $("uarrows"), bdL = $("badges");
  let o = { fen: Chess.START, flip: false, hl: {}, arrows: [], badge: null }, pos = P0(Chess.START), key = "";
  let inter = null, sel = null, drag = null, rdown = null, promoOpen = null, lastAltKey = false, fresh = false;
  let uArrows = [], uMarks = {};
  const UCOL = { o: "rgb(255,170,0)", g: "rgb(130,190,70)", b: "rgb(72,162,255)", r: "rgb(240,72,60)" };      // drawn at 62% opacity as one group (see drawUser)
  const UMARK = { o: "rgba(235,97,80,.8)", g: "rgba(130,190,70,.8)", b: "rgba(72,162,255,.8)", r: "rgba(235,97,80,.8)" };
  const cell = (s) => { const i = Chess.parseSq(s), f = i & 7, r = i >> 3; return o.flip ? [7 - f, 7 - r] : [f, r]; };
  const moves = () => (!inter ? [] : inter.premove ? inter._pm || (inter._pm = Chess.premoves(inter.pos, inter.white)) : inter.pos.legal());
  const targets = (s) => [...new Set(moves().filter((m) => Chess.name(m.from) === s).map((m) => Chess.name(m.to)))];
  const own = (s) => { const c = pos.b[Chess.parseSq(s)]; return !!c && (c === c.toUpperCase()) === (inter.premove ? inter.white : inter.pos.white); };

  function render(opts) {
    o = Object.assign({ hl: {}, arrows: [], badge: null, anim: null, captured: null, burst: null }, opts);
    pos = P0(o.fen);
    if (Settings.anim === "arcade") MoveFX.warm();          // mask copies are ready before the first move animates
    const k = o.fen.split(" ")[0] + o.flip;
    if (k !== key) { uArrows = []; uMarks = {}; key = k; }
    sel = null; closePromo();
    fresh = !!o.anim; drawSquares(); fresh = false;          // only a new move's squares fade in (arcade), not every redraw
    let ph = "";
    pos.b.forEach((c, i) => {
      if (!c) return; const f = i & 7, r = i >> 3, [x, y] = o.flip ? [7 - f, 7 - r] : [f, r];
      ph += `<div class="pc" data-sq="${Chess.name(i)}" style="background-image:url(${pieceSrc(c)});transform:translate(${x * 100}%,${y * 100}%)"></div>`;
    });
    // dropped: the hand already carried the piece there, so it does not slide again; dynamic / arcade still draw the streak behind it
    const slide = o.anim && ANIM_MS[Settings.anim] && !o.dropped;
    if (o.captured && slide && !MoveFX.on(Settings.anim)) {      // dynamic / arcade draw their own capture
      const [x, y] = cell(o.captured.sq);
      ph += `<div class="pc fade" style="background-image:url(${pieceSrc(o.captured.piece)});--t:translate(${x * 100}%,${y * 100}%);transform:var(--t)"></div>`;
    }
    pcL.innerHTML = ph;
    el.classList.toggle("arc-b", pos.white);                 // arcade colours the last move by who made it: blue White, red Black
    if (o.anim && ANIM_MS[Settings.anim] && (slide || MoveFX.on(Settings.anim))) o.anim.forEach(({ from, to }, n) => {
      const pe = pcL.querySelector(`.pc[data-sq="${to}"]:not(.fade)`); if (!pe) return;
      const [fx, fy] = cell(from), [tx, ty] = cell(to), ms = ANIM_MS[Settings.anim];
      if (!o.dropped || n > 0) {                              // a dropped piece is already where the hand left it (a castling rook still slides)
        pe.style.transition = "none"; pe.style.transform = `translate(${fx * 100}%,${fy * 100}%)`; pe.style.zIndex = 5;
        pe.getBoundingClientRect();
        pe.style.transition = ""; pe.style.transform = `translate(${tx * 100}%,${ty * 100}%)`;
      }
      pe.classList.add("moving");
      setTimeout(() => { pe.style.zIndex = ""; pe.classList.remove("moving"); }, ms + 30);
      const c = pos.b[Chess.parseSq(to)];
      MoveFX.play(el, { a: [fx, fy], b: [tx, ty], ms, style: Settings.anim, white: !!c && c === c.toUpperCase(), src: c && pieceSrc(c),
        cap: n === 0 && o.captured ? { at: cell(o.captured.sq), src: pieceSrc(o.captured.piece) } : null });
    });
    arL.innerHTML = o.arrows.map((a) => arrow(a.from, a.to, a.color, a.op)).join("");
    drawUser();
    drawBadges();
    el.classList.toggle("interactive", !!inter);
  }
  function drawBadges() {
    let bh = "";
    if (o.badge) { const [x, y] = cell(o.badge.sq); bh += `<div class="mbadge" style="left:min(${(x + 1) * 12.5}%, var(--badge-max, 100%));top:${y * 12.5}%;background:${o.badge.color}">${o.badge.html || esc(o.badge.sym)}</div>`; }
    if (o.burst) { const [x, y] = cell(o.burst.sq); bh += `<div class="burst" style="left:${x * 12.5}%;top:${y * 12.5}%">` + Array.from({ length: 10 }, (_, i) => `<i style="--a:${i * 36}deg;background:${o.burst.color}"></i>`).join("") + "</div>"; }
    bdL.innerHTML = bh;
  }
  function drawSquares() {
    const tg = sel ? targets(sel) : [], chk = pos.inCheck() ? Chess.name(pos.king(pos.white)) : null;
    let h = "";
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const f = o.flip ? 7 - x : x, r = o.flip ? 7 - y : y, i = r * 8 + f, s = Chess.name(i);
      const marks = o.hl[s] || [], tint = marks.find((m) => m.startsWith("tint:"));
      const cls = ["sq", (f + r) % 2 === 0 ? "l" : "d"].concat(marks.filter((m) => !m.startsWith("tint:")));
      if (fresh && cls.includes("last")) cls.push("fresh");
      if (sel === s) cls.push("sel");
      if (s === chk) cls.push("check");
      if (tg.includes(s) && Settings.legalMoves !== false) cls.push(pos.b[i] ? "cap" : "dot");
      h += `<div class="${cls.join(" ")}" data-sq="${s}">` + (tint ? `<div class="tint" style="background:${tint.slice(5)}"></div>` : "") + (uMarks[s] ? `<div class="um" style="background:${UMARK[uMarks[s]]}"></div>` : "") +
        (x === 0 ? `<span class="co rk">${8 - r}</span>` : "") + (y === 7 ? `<span class="co fl">${"abcdefgh"[f]}</span>` : "") + "</div>";
    }
    sqL.innerHTML = h;
  }
  function arrow(from, to, color, op = 0.82, user = false) {
    const [x1, y1] = cell(from), [x2, y2] = cell(to);
    const ax = x1 + 0.5, ay = y1 + 0.5, bx = x2 + 0.5, by = y2 + 0.5, dx = x2 - x1, dy = y2 - y1;
    // user (right-click) arrows are slimmer than the engine's, and begin off the piece, a little way out from the square's centre
    const w = user ? 0.15 : 0.24, hw = user ? 0.2 : 0.32, hl = user ? 0.34 : 0.44;
    const knight = (Math.abs(dx) === 1 && Math.abs(dy) === 2) || (Math.abs(dx) === 2 && Math.abs(dy) === 1);
    let pts, lx, ly;                               // pts = shaft polyline, (lx, ly) = direction of the last leg
    if (knight) {
      const cx = Math.abs(dy) > Math.abs(dx) ? ax : bx, cy = Math.abs(dy) > Math.abs(dx) ? by : ay;
      pts = [[ax, ay], [cx, cy]]; lx = bx - cx; ly = by - cy;
      if (user) { const fx = cx - ax, fy = cy - ay, fl = Math.hypot(fx, fy) || 1; pts[0] = [ax + fx / fl * 0.3, ay + fy / fl * 0.3]; }
    } else { pts = [[ax, ay]]; lx = bx - ax; ly = by - ay; }
    const L = Math.hypot(lx, ly) || 1, ux = lx / L, uy = ly / L, ex = bx - ux * hl, ey = by - uy * hl;
    if (!knight) { const s0 = Math.hypot(bx - ax, by - ay), off = user ? Math.min(0.3, s0 / 3) : Math.min(0.15, s0 / 4); pts[0] = [ax + ux * off, ay + uy * off]; }
    pts.push([ex, ey]);
    const nx = -uy, ny = ux, head = [[ex + nx * hw, ey + ny * hw], [bx, by], [ex - nx * hw, ey - ny * hw]];
    const P = (p) => p.map((q) => q[0].toFixed(3) + "," + q[1].toFixed(3)).join(" ");
    return `<g opacity="${op}"><polyline points="${P(pts)}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/><polygon points="${P(head)}" fill="${color}" stroke="${color}" stroke-width="0.04" stroke-linejoin="round"/></g>`;
  }
  function drawUser() {
    uaL.innerHTML = uArrows.map((a) => arrow(a.from, a.to, UCOL[a.c], 0.62, true)).join("");
  }
  function sqAt(cx, cy) {
    const r = el.getBoundingClientRect(), x = Math.floor(((cx - r.left) / r.width) * 8), y = Math.floor(((cy - r.top) / r.height) * 8);
    if (x < 0 || x > 7 || y < 0 || y > 7) return null;
    return o.flip ? Chess.name((7 - y) * 8 + (7 - x)) : Chess.name(y * 8 + x);
  }
  function tryMove(from, to, dropped) {
    const c = moves().filter((m) => Chess.name(m.from) === from && Chess.name(m.to) === to);
    if (!c.length) return false;
    if (c.length > 1 && !inter.premove) {
      if (Settings.autoQueen && !(lastAltKey || (window.event && window.event.altKey))) {
        const q = c.find((m) => m.promo === "q") || c[0];
        commit(q, dropped);
        return true;
      }
      openPromo(c, to, dropped); return true;
    }
    commit(c[0], dropped); return true;
  }
  function commit(m, dropped) { sel = null; const i = inter; i.onMove(i.pos.uci(m), m, dropped); }
  function openPromo(cands, to, dropped) {
    const [x, y] = cell(to), down = y === 0, white = inter.pos.white;
    const host = document.createElement("div"); host.className = "promo";
    host.innerHTML = ["q", "n", "r", "b"].map((p, i) => `<div class="po" data-p="${p}" style="left:${x * 12.5}%;top:${(down ? y + i : y - i) * 12.5}%;background-image:url(${pieceSrc(white ? p.toUpperCase() : p)})"></div>`).join("");
    host.addEventListener("pointerdown", (e) => {
      e.stopPropagation(); const po = e.target.closest(".po"); closePromo();
      if (po) { const m = cands.find((c) => c.promo === po.dataset.p); if (m) commit(m, dropped); } else drawSquares();
    });
    el.appendChild(host); promoOpen = host;
  }
  function closePromo() { if (promoOpen) { promoOpen.remove(); promoOpen = null; } }
  function snapBack() { render(Object.assign({}, o, { anim: null, captured: null, burst: null, badge: o.badge })); }

  el.addEventListener("contextmenu", (e) => e.preventDefault());
  el.addEventListener("pointerdown", (e) => {
    lastAltKey = !!e.altKey;
    Sound.unlock();
    const s = sqAt(e.clientX, e.clientY); if (!s) return;
    if (e.button === 2 && inter && inter.premove && inter.hasPremove) { inter.onCancel(); return; }   // right-click cancels a premove
    if (e.button === 2) { rdown = { sq: s, c: e.shiftKey ? "g" : e.altKey ? "b" : e.ctrlKey || e.metaKey ? "r" : "o" }; return; }
    if (e.button !== 0) return;
    if (uArrows.length || Object.keys(uMarks).length) { uArrows = []; uMarks = {}; drawUser(); drawSquares(); }
    if (!inter) return;
    // Settings > Board & Pieces > Piece movement: "drag" = drag only, "click" = click the piece then its square, "both" = either
    const method = Settings.moveMethod || "both";
    if (sel && s !== sel && method !== "drag" && tryMove(sel, s, false)) return;
    if (own(s) && targets(s).length) {
      const wasSel = sel === s;
      if (method === "click") { sel = wasSel ? null : s; drawSquares(); return; }
      sel = s; drawSquares();
      drag = { s, wasSel, pe: pcL.querySelector(`.pc[data-sq="${s}"]:not(.fade)`), x0: e.clientX, y0: e.clientY, moved: false, ghost: null, vx: 0, tilt: 0, lx: e.clientX, lt: performance.now(), px: e.clientX, py: e.clientY };
      try { el.setPointerCapture(e.pointerId); } catch (err) { /* released already */ }
    } else if (sel) { sel = null; drawSquares(); }
    else if (inter.premove && inter.hasPremove) inter.onCancel();
    else if (pos.b[Chess.parseSq(s)]) Sound.play("illegal", 0.5);
  });
  // A lifted piece glides from its square to the pointer (about 140 ms), leans a little in the direction it is moved and settles when
  // you stop. The scale lives inside `transform` on purpose: the CSS `scale` property would also scale the pixel offset.
  function dragFrame() {
    const d = drag; if (!d || !d.moved || !d.pe) return;
    const r = el.getBoundingClientRect(), size = r.width / 8, now = performance.now();
    if (now - d.lt > 50) d.vx *= 0.85;                                           // pointer stopped: the lean eases back
    d.tilt += (Math.max(-9, Math.min(9, d.vx * 10)) - d.tilt) * 0.2;
    const k = Math.min(1, (now - d.t0) / 140), glide = (1 - k) * (1 - k) * (1 - k);   // 1 -> 0, easing out
    const x = d.px - r.left - size / 2 + d.ox * glide, y = d.py - r.top - size / 2 + d.oy * glide;
    d.pe.style.transform = `translate(${x}px,${y}px) rotate(${d.tilt.toFixed(2)}deg) scale(${(1 + 0.12 * Math.min(1, k * 2)).toFixed(3)})`;
    requestAnimationFrame(dragFrame);
  }
  el.addEventListener("pointermove", (e) => {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 4) return;
    const r = el.getBoundingClientRect(), size = r.width / 8, now = performance.now();
    if (!drag.moved) {
      if (drag.pe) { drag.ghost = drag.pe.cloneNode(); drag.ghost.classList.add("ghost"); pcL.appendChild(drag.ghost); drag.pe.classList.add("drag"); }
      const [cx, cy] = cell(drag.s);                                            // where the piece rests, relative to where it will be held
      drag.ox = cx * size - (e.clientX - r.left - size / 2); drag.oy = cy * size - (e.clientY - r.top - size / 2);
      drag.t0 = now; drag.lx = e.clientX; drag.lt = now; drag.moved = true;
      requestAnimationFrame(dragFrame);
    } else {
      const dt = Math.max(1, now - drag.lt);
      drag.vx = drag.vx * 0.6 + 0.4 * ((e.clientX - drag.lx) / dt); drag.lx = e.clientX; drag.lt = now;
    }
    drag.px = e.clientX; drag.py = e.clientY;
    const s = sqAt(e.clientX, e.clientY);
    sqL.querySelectorAll(".hover").forEach((n) => n.classList.remove("hover"));
    if (s) { const n = sqL.querySelector(`[data-sq="${s}"]`); if (n) n.classList.add("hover"); }
  });
  el.addEventListener("pointerup", (e) => {
    lastAltKey = !!e.altKey;
    if (e.button === 2 && rdown) {
      const s = sqAt(e.clientX, e.clientY), d = rdown; rdown = null; if (!s) return;
      if (s === d.sq) { if (uMarks[s] === d.c) delete uMarks[s]; else uMarks[s] = d.c; drawSquares(); }
      else { const i = uArrows.findIndex((a) => a.from === d.sq && a.to === s); if (i >= 0 && uArrows[i].c === d.c) uArrows.splice(i, 1); else { if (i >= 0) uArrows.splice(i, 1); uArrows.push({ from: d.sq, to: s, c: d.c }); } drawUser(); }
      return;
    }
    if (!drag) return;
    const d = drag; drag = null;
    if (!d.moved) { if (d.wasSel || Settings.moveMethod === "drag") { sel = null; drawSquares(); } return; }
    const s = sqAt(e.clientX, e.clientY);
    if (s && s !== d.s && tryMove(d.s, s, true)) { if (d.ghost) d.ghost.remove(); return; }
    snapBack(); if (s && s !== d.s) Sound.play("illegal", 0.6);
  });
  el.addEventListener("pointercancel", () => { if (drag) { drag = null; snapBack(); } });
  return {
    render, refresh: () => render(Object.assign({}, o, { anim: null, captured: null, burst: null })),
    setInteractive(i) { inter = i; sel = null; },
    setBadge(b) { o.badge = b; o.burst = null; drawBadges(); },
    get flip() { return o.flip; },
    get busy() { return !!drag || !!promoOpen; },   // don't redraw under the user's hand
  };
})();


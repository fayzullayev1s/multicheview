"use strict";
const PIECES = /*__PIECES__*/null;
const I18N = /*__I18N__*/null;
const IC = /*__IC__*/null;                                  // the line icons, ui/icons.json
const li = (name, cls) => `<svg class="i${name === "back" || name === "right" ? " turn" : ""}${cls ? " " + cls : ""}" viewBox="0 0 24 24" aria-hidden="true">${IC[name] || ""}</svg>`;
const { Position } = Chess;
const $ = (id) => document.getElementById(id);
const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem("cgt." + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem("cgt." + k, JSON.stringify(v)); } catch (e) {} },
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Patch a live element to match new markup, touching only what changed. Nodes that stay the same keep their
// running CSS animations, focus and scroll, so a panel re-rendered on every engine or job tick never flashes.
function morph(el, html) {
  const tpl = document.createElement("template"); tpl.innerHTML = html;
  morphKids(el, tpl.content);
}
function morphOuter(el, html) {                            // same, for one element swapped for new markup
  const tpl = document.createElement("template"); tpl.innerHTML = html.trim();
  const nu = tpl.content.firstElementChild;
  if (!nu || nu.nodeName !== el.nodeName || nu.id !== el.id) { el.replaceWith(...tpl.content.childNodes); return; }
  morphNode(el, nu);
}
function morphKids(a, b) {
  const an = [...a.childNodes], bn = [...b.childNodes];
  bn.forEach((y, i) => {
    const x = an[i];
    if (!x) a.appendChild(y);
    else if (x.nodeType !== y.nodeType || x.nodeName !== y.nodeName || (x.nodeType === 1 && x.id !== y.id)) a.replaceChild(y, x);
    else if (x.nodeType !== 1) { if (x.nodeValue !== y.nodeValue) x.nodeValue = y.nodeValue; }
    else if (!x.isEqualNode(y)) morphNode(x, y);
  });
  for (let i = an.length - 1; i >= bn.length; i--) an[i].remove();
}
function morphNode(x, y) {
  for (const at of [...x.attributes]) if (!y.hasAttribute(at.name)) x.removeAttribute(at.name);
  for (const at of [...y.attributes]) if (x.getAttribute(at.name) !== at.value) x.setAttribute(at.name, at.value);
  morphKids(x, y);
  const busy = document.activeElement === x;                 // never yank a value out from under the user
  if (x.nodeName === "INPUT") {
    if (x.type === "checkbox" || x.type === "radio") x.checked = y.hasAttribute("checked");
    else if (!busy && x.value !== (y.getAttribute("value") ?? "")) x.value = y.getAttribute("value") ?? "";
  } else if (x.nodeName === "SELECT" && !busy) { const o = y.querySelector("option[selected]"); if (o) x.value = o.value; }
  else if (x.nodeName === "TEXTAREA" && !busy) x.value = y.textContent;
}

// ================================================================== i18n
const Settings = Object.assign({ lang: null, theme: "green", pieces: "classic", coords: true, anim: "normal", engine: true, arrows: true, guessMine: true,
  liveFeedback: true, playEval: true, legalMoves: true, premoves: true, autoQueen: false, confirmResign: true, autoUpdate: true,
  moveMethod: "both", resultAnim: true, celebration: "confetti", animLast: "normal", customBoards: [], presets: [],
  darkMode: true, showRatings: true, showStreaks: true, postGame: true, pieceIcons: true, sidebar: null }, store.get("settings", {}));
// Older versions kept one custom board ("custom") and one photo ("custom"); now there may be several of each, named "custom:<id>".
// The old photo is the one with id "0".
(function migrateCustomLooks() {
  if (Settings.customBoard && !(Settings.customBoards || []).length) Settings.customBoards = [{ id: "1", l: Settings.customBoard.l, d: Settings.customBoard.d }];
  if (!Array.isArray(Settings.customBoards)) Settings.customBoards = [];
  delete Settings.customBoard;
  const board = (k) => k === "custom" ? (Settings.customBoards[0] ? "custom:" + Settings.customBoards[0].id : "green") : k;
  const bg = (k) => k === "custom" ? "custom:0" : k;
  Settings.theme = board(Settings.theme); Settings.bg = bg(Settings.bg);
  (Settings.presets || []).forEach((p) => { p.theme = board(p.theme); p.bg = bg(p.bg); });
})();
if (!Settings.lang || !I18N[Settings.lang]) Settings.lang = I18N[(navigator.language || "en").slice(0, 2)] ? (navigator.language || "en").slice(0, 2) : "en";
const PIECE_EXT = {};            // set name -> "svg" | "png" (custom sets may be PNG); filled from /api/pieces
const PIECE_VER = {};            // set name -> version; in the address it lets the browser keep the images (see trainer.py)
function notePieceSets(r) { Object.assign(PIECE_EXT, (r && r.ext) || {}); Object.assign(PIECE_VER, (r && r.ver) || {}); }
function pieceURL(setName, ch) {
  const color = ch === ch.toUpperCase() ? "w" : "b", v = PIECE_VER[setName];
  return `/pieces/${setName}/${color}${ch.toUpperCase()}.${PIECE_EXT[setName] || "svg"}${v ? "?v=" + v : ""}`;
}
function pieceSrc(ch) {
  if (!ch) return "";
  if (!Settings.pieces || Settings.pieces === "classic" || Settings.pieces === "blindfold") return (PIECES && PIECES[ch]) || "";
  return pieceURL(Settings.pieces, ch);
}
function preloadPieceSet(setName) {
  if (!setName || setName === "classic" || setName === "blindfold") return;
  "KQRBNPkqrbnp".split("").forEach((ch) => { new Image().src = pieceURL(setName, ch); });
}
const PR = {};
const onRight = (r) => r.left > innerWidth / 2;      // the side rail stands on the right in Arabic
const isRtl = () => Settings.lang === "ar";
// in Arabic text a move, a score or a name in Latin letters keeps its own left-to-right order (Unicode isolates)
const iso = (v) => (isRtl() && typeof v === "string" && /[A-Za-z0-9+\u2212-]/.test(v) && !/[\u0600-\u06ff]/.test(v) ? "\u2066" + v + "\u2069" : v);
function t(key, vars) {
  let s = I18N[Settings.lang] && I18N[Settings.lang][key] != null ? I18N[Settings.lang][key] : I18N.en[key] != null ? I18N.en[key] : key;
  if (vars) s = s.replace(/\{(\w+(?::\w+)?)\}/g, (m, k) => iso(vars[k] != null ? vars[k] : vars[k.split(":")[0]] != null ? vars[k.split(":")[0]] : m));
  return s;
}
function tn(base, n, vars) {                  // plural-aware: base.one / base.few / base.many / base.other
  const rules = PR[Settings.lang] || (PR[Settings.lang] = new Intl.PluralRules(Settings.lang === "uz" ? "uz" : Settings.lang));
  const k = base + "." + rules.select(n), has = (key) => (I18N[Settings.lang] && I18N[Settings.lang][key] != null) || I18N.en[key] != null;
  return t(has(k) ? k : base + ".other", Object.assign({ n }, vars));
}
const listJoin = (a) => {
  const [sep, and] = Settings.lang === "zh" ? ["、", "和"] : Settings.lang === "ar" ? ["، ", " و"] : [", ", " " + t("and") + " "];
  return a.length > 1 ? a.slice(0, -1).join(sep) + and + a[a.length - 1] : a.join("");
};
// grammatical cases for piece names (used by languages that inflect them, e.g. Russian {piece:acc})
const CASES = ["nom", "acc", "your_nom", "your_acc"];
const pieceForm = (p, c) => { const k = "piece." + p + "." + c, L = I18N[Settings.lang]; return L && L[k] != null ? L[k] : t("piece." + p); };
function coachText(pz) {
  if (!pz.tk) return esc(pz.text);
  const v = {};
  for (const [k, val] of Object.entries(pz.ta || {})) {
    if (k === "lost" || k === "gained") v[k] = tn("pts", val);
    else if (k === "a" || k === "b") v[k] = (val >= 0 ? "+" : "−") + Math.abs(val).toFixed(1);
    else if (k === "piece") { v[k] = t("piece." + val); for (const c of CASES) v[k + ":" + c] = pieceForm(val, c); }
    else if (k === "pieces") { v[k] = listJoin(val.map((x) => t("piece." + x))); for (const c of CASES) v[k + ":" + c] = listJoin(val.map((x) => pieceForm(x, c))); }
    else v[k] = "<b>" + esc(val) + "</b>";
  }
  const out = t("coach." + pz.tk, v);
  return out.charAt(0).toUpperCase() + out.slice(1);          // a sentence may start with a filled-in word
}
function applyI18n(root = document) {
  root.querySelectorAll("[data-i18n]").forEach((el) => { el.textContent = t(el.dataset.i18n); });
  root.querySelectorAll("[data-i18n-title]").forEach((el) => { el.title = t(el.dataset.i18nTitle); el.setAttribute("aria-label", t(el.dataset.i18nTitle)); });
  root.querySelectorAll("[data-i18n-ph]").forEach((el) => { el.placeholder = t(el.dataset.i18nPh); });
  document.documentElement.lang = Settings.lang; document.documentElement.dir = isRtl() ? "rtl" : "ltr";
}
const ANIM_MS = { off: 0, fast: 110, normal: 190, slow: 320, natural: 260, arcade: 250, dynamic: 200 };
// each animation style is a duration plus an easing curve (arcade overshoots and settles, dynamic lifts the piece mid-flight)
const ANIM_EASE = { natural: "cubic-bezier(.45,.05,.25,1)", arcade: "cubic-bezier(.22,1,.36,1)", dynamic: "cubic-bezier(.45,0,.55,1)" };
const svgTex = (inner, w = 120, h = 120) =>
  `url('data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}'>${inner}</svg>`).replace(/'/g, "%27")}')`;   // single quotes are safe inside style="..." attributes
const TEXTURES = {
  wood: svgTex(`<filter id='f'><feTurbulence type='fractalNoise' baseFrequency='0.02 0.14' numOctaves='3'/><feColorMatrix type='matrix' values='0 0 0 0 0.5 0 0 0 0 0.3 0 0 0 0 0.1 0.28 0 0 0 0'/></filter><rect width='100%' height='100%' filter='url(#f)' opacity='0.4'/>`),
  dark_wood: svgTex(`<filter id='f'><feTurbulence type='fractalNoise' baseFrequency='0.015 0.18' numOctaves='3'/><feColorMatrix type='matrix' values='0 0 0 0 0.2 0 0 0 0 0.1 0 0 0 0 0.05 0.4 0 0 0 0'/></filter><rect width='100%' height='100%' filter='url(#f)' opacity='0.45'/>`),
  walnut_grain: svgTex(`<filter id='f'><feTurbulence type='turbulence' baseFrequency='0.01 0.22' numOctaves='2'/><feColorMatrix type='matrix' values='0 0 0 0 0.4 0 0 0 0 0.24 0 0 0 0 0.12 0.35 0 0 0 0'/></filter><rect width='100%' height='100%' filter='url(#f)' opacity='0.38'/>`),
  burled_wood: svgTex(`<filter id='f'><feTurbulence type='fractalNoise' baseFrequency='0.07 0.07' numOctaves='4'/><feColorMatrix type='matrix' values='0 0 0 0 0.45 0 0 0 0 0.25 0 0 0 0 0.1 0.38 0 0 0 0'/></filter><rect width='100%' height='100%' filter='url(#f)' opacity='0.4'/>`),
  marble: svgTex(`<filter id='f'><feTurbulence type='turbulence' baseFrequency='0.032 0.032' numOctaves='4'/><feColorMatrix type='matrix' values='1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 5 -3 0 0 -0.5'/></filter><rect width='100%' height='100%' filter='url(#f)' opacity='0.28'/>`),
  stone: svgTex(`<filter id='f'><feTurbulence type='fractalNoise' baseFrequency='0.35 0.35' numOctaves='2'/><feColorMatrix type='matrix' values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.25 0 0 0 0'/></filter><rect width='100%' height='100%' filter='url(#f)' opacity='0.32'/>`),
  metal: svgTex(`<filter id='f'><feTurbulence type='fractalNoise' baseFrequency='0.003 0.45' numOctaves='2'/><feColorMatrix type='matrix' values='0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0.3 0 0 0 0'/></filter><rect width='100%' height='100%' filter='url(#f)' opacity='0.3'/>`),
  glass: svgTex(`<defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0%' stop-color='#fff' stop-opacity='0.45'/><stop offset='45%' stop-color='#fff' stop-opacity='0.08'/><stop offset='55%' stop-color='#000' stop-opacity='0.05'/><stop offset='100%' stop-color='#000' stop-opacity='0.25'/></linearGradient></defs><rect width='100%' height='100%' fill='url(#g)'/>`),
  neon: svgTex(`<rect width='100%' height='100%' fill='none' stroke='%2300ffcc' stroke-width='3.5' stroke-opacity='0.45'/><rect x='2' y='2' width='116' height='116' fill='none' stroke='%2338bdf8' stroke-width='1.5' stroke-opacity='0.3'/>`),
  newspaper: svgTex(`<filter id='f'><feTurbulence type='fractalNoise' baseFrequency='0.25 0.25' numOctaves='3'/><feColorMatrix type='matrix' values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.2 0 0 0 0'/></filter><rect width='100%' height='100%' filter='url(#f)' opacity='0.25'/>`),
  parchment: svgTex(`<filter id='f'><feTurbulence type='fractalNoise' baseFrequency='0.04 0.04' numOctaves='3'/><feColorMatrix type='matrix' values='0 0 0 0 0.35 0 0 0 0 0.25 0 0 0 0 0.1 0.25 0 0 0 0'/></filter><rect width='100%' height='100%' filter='url(#f)' opacity='0.32'/>`),
  sky: svgTex(`<defs><linearGradient id='g' x1='0' y1='0' x2='0' y2='1'><stop offset='0%' stop-color='%23ffffff' stop-opacity='0.4'/><stop offset='100%' stop-color='%233a7bd5' stop-opacity='0.18'/></linearGradient><filter id='c'><feTurbulence type='fractalNoise' baseFrequency='0.025 0.025' numOctaves='2'/><feColorMatrix type='matrix' values='1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0.18 0 0 0 0'/></filter></defs><rect width='100%' height='100%' fill='url(#g)'/><rect width='100%' height='100%' filter='url(#c)'/>`),
  bubblegum: svgTex(`<defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0%' stop-color='%23ff9a9e' stop-opacity='0.32'/><stop offset='50%' stop-color='%23fecfef' stop-opacity='0.2'/><stop offset='100%' stop-color='%23a1c4fd' stop-opacity='0.28'/></linearGradient></defs><rect width='100%' height='100%' fill='url(#g)'/>`),
  granite: svgTex(`<filter id='f'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='3'/><feColorMatrix type='matrix' values='0 0 0 0 0.5 0 0 0 0 0.5 0 0 0 0 0.5 2.2 0 0 0 -0.9'/></filter><rect width='100%' height='100%' filter='url(#f)' opacity='0.55'/>`),
  ice: svgTex(`<filter id='f'><feTurbulence type='turbulence' baseFrequency='0.018 0.03' numOctaves='4'/><feColorMatrix type='matrix' values='0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 4 0 0 0 -1.6'/></filter><rect width='100%' height='100%' filter='url(#f)' opacity='0.5'/>`),
  rust: svgTex(`<filter id='f'><feTurbulence type='fractalNoise' baseFrequency='0.06' numOctaves='4'/><feColorMatrix type='matrix' values='0 0 0 0 0.55 0 0 0 0 0.25 0 0 0 0 0.08 1.6 0 0 0 -0.55'/></filter><rect width='100%' height='100%' filter='url(#f)' opacity='0.6'/>`),
  sandstone: svgTex(`<filter id='f'><feTurbulence type='fractalNoise' baseFrequency='0.012 0.09' numOctaves='3'/><feColorMatrix type='matrix' values='0 0 0 0 0.45 0 0 0 0 0.32 0 0 0 0 0.18 0.5 0 0 0 0'/></filter><rect width='100%' height='100%' filter='url(#f)' opacity='0.45'/>`),
  slate: svgTex(`<filter id='f'><feTurbulence type='fractalNoise' baseFrequency='0.008 0.06' numOctaves='4'/><feColorMatrix type='matrix' values='0 0 0 0 0.9 0 0 0 0 0.9 0 0 0 0 0.95 0.35 0 0 0 0'/></filter><rect width='100%' height='100%' filter='url(#f)' opacity='0.4'/>`),
};
const THEMES_BOARD = {
  green: ["#ebecd0", "#739552"], brown: ["#f0d9b5", "#b58863"], walnut: ["#e3c7a1", "#8b5e3c"], blue: ["#dee3e6", "#8ca2ad"],
  icy: ["#dfe9ee", "#7f9fb3"], purple: ["#efeaf5", "#9c86b9"], coral: ["#f3dcc9", "#d17b5f"], sand: ["#f1e6cc", "#c9a46e"],
  tournament: ["#eaeae4", "#357653"], night: ["#9aa6b4", "#46566a"], gray: ["#dcdcdc", "#a2a2a2"], rose: ["#f6e2e6", "#c98a99"],
  wood: ["#e8c89b", "#9f6a38", "wood"], dark_wood: ["#9a704c", "#442b19", "dark_wood"], walnut_grain: ["#d8b88a", "#694324", "walnut_grain"],
  burled_wood: ["#dfad74", "#874d22", "burled_wood"], marble: ["#e8ecef", "#8395a7", "marble"], stone: ["#d5d8dc", "#717d8a", "stone"],
  metal: ["#d8dde3", "#6c7a89", "metal"], glass: ["#cfebec", "#5c9299", "glass"], neon: ["#1e293b", "#0f172a", "neon"],
  newspaper: ["#dedede", "#949494", "newspaper"], parchment: ["#f1e4c3", "#ab8d58", "parchment"], sky: ["#d9edfa", "#6fa8dc", "sky"],
  bubblegum: ["#fed6e3", "#a8c0ff", "bubblegum"],
  red: ["#e2dccf", "#c9474e"], red_black: ["#c9474e", "#2e2c2b"], dark: ["#4b5563", "#1f2937"], graphite: ["#7a7a7a", "#4a4a4a"],
  pink: ["#fdeef2", "#f3b6c6"], tangerine: ["#fde7b0", "#d8902f"], salmon: ["#f3dccb", "#cf5b4b"], light: ["#e9e9e9", "#b3b3b3"],
  azure: ["#f2f7fd", "#4c8de8"], candy: ["#f7ebee", "#e591a3"], ash: ["#d8d5d1", "#827d77"], gold: ["#fbf7e2", "#c9a55d"],
  ivory: ["#f7f4ec", "#c7a46b"], olive: ["#e5e4c8", "#7d8a4a"], teal: ["#d9eeea", "#3f8f86"], lavender: ["#ece6f6", "#8f7cc0"],
  granite: ["#9a9a9a", "#5b5b5b", "granite"], slate: ["#6b737c", "#3a4047", "slate"], icy_sea: ["#b9e0ee", "#3d8db3", "ice"],
  rust: ["#a9a9a9", "#a8622e", "rust"], sandstone: ["#dccaa6", "#a5885a", "sandstone"], dark_marble: ["#5a5a5a", "#2b2b2b", "marble"],
  light_wood: ["#f0dcb8", "#c39a5f", "wood"], cherry: ["#e7b98f", "#8e3b20", "burled_wood"],
};
// the user's own two colours (Settings > Board & Pieces > Boards > Custom); each may carry an alpha byte (#rrggbbaa)
const hexRGB = (c) => /^#[0-9a-f]{8}$/i.test(c || "") ? c.slice(0, 7) : c;
const hexAlpha = (c) => /^#[0-9a-f]{8}$/i.test(c || "") ? parseInt(c.slice(7), 16) / 255 : 1;
const withAlpha = (c, a) => a >= 1 ? hexRGB(c) : hexRGB(c) + Math.round(Math.max(0, a) * 255).toString(16).padStart(2, "0");
function themeDef(k) {
  const cb = k && k.startsWith("custom:") && (Settings.customBoards || []).find((b) => "custom:" + b.id === k);
  if (cb) return [cb.l, cb.d];
  return THEMES_BOARD[k] || THEMES_BOARD.green;
}
const BACKGROUNDS = {
  none: "", charcoal: "radial-gradient(circle at 30% 20%, #3c3835, #1b1a18)", forest: "linear-gradient(160deg, #23412f, #0d1c14)",
  midnight: "linear-gradient(160deg, #1d2747, #090e1c)", ocean: "linear-gradient(160deg, #0f3443, #2e7a73)",
  sunset: "linear-gradient(160deg, #35203a, #7a3b2e 60%, #b8703a)", slate: "linear-gradient(160deg, #2c3e50, #161f28)",
  walnut: "repeating-linear-gradient(97deg, #3b2716 0 14px, #45301b 14px 23px, #33210f 23px 41px)",
};
// one of your own photos; ids are upload times, so each address is one picture for good (the old photo "0" carries a version)
const customBgUrl = (id) => `/api/background?id=${id}&v=${id === "0" ? Settings.bgVer || 0 : id}`;
let lastLook = null;              // theme / pieces / background as last applied, to crossfade only real changes
// "29 okt 2026": Uzbek month names are our own, not every web view knows them
const UZ_MONTHS = ["yan", "fev", "mar", "apr", "may", "iyn", "iyl", "avg", "sen", "okt", "noy", "dek"];
function fmtDay(d) {
  if (Settings.lang === "uz") return `${d.getDate()}-${UZ_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  try { return new Intl.DateTimeFormat(isRtl() ? "ar-u-nu-latn" : Settings.lang, { month: "short", day: "numeric", year: "numeric" }).format(d); } catch (e) { return d.toDateString(); }
}
// ---- dark / light / as the system: Settings.darkMode is what is on screen now, Settings.uiTheme what was chosen
const darkScheme = window.matchMedia("(prefers-color-scheme: dark)");
function uiTheme() { return Settings.uiTheme || (Settings.darkMode === false ? "light" : "dark"); }
function setUiTheme(v) {
  Settings.uiTheme = v; const was = Settings.darkMode !== false;
  Settings.darkMode = v === "system" ? darkScheme.matches : v !== "light";
  const draw = () => applySettings();
  if (was !== Settings.darkMode && document.startViewTransition && !document.hidden) document.startViewTransition(draw); else draw();      // the colours melt into each other
}
darkScheme.addEventListener("change", () => { if (Settings.uiTheme === "system") setUiTheme("system"); });
// the Windows app colours its title bar like the page (app.py); after a change of the system theme once more, as pywebview resets it
function windowLook() { const api = window.pywebview && window.pywebview.api; if (api && api.look) api.look(Settings.darkMode !== false); }
window.addEventListener("pywebviewready", windowLook); darkScheme.addEventListener("change", () => setTimeout(windowLook, 400));
function applySettings() {
  const look = [Settings.theme, JSON.stringify(Settings.customBoards), Settings.pieces, Settings.bg, Settings.bgVer].join("|");
  if (lastLook && lastLook !== look) {
    const [ot, oc, op, ob, ov] = lastLook.split("|");
    if (ot !== Settings.theme || oc !== JSON.stringify(Settings.customBoards) || op !== Settings.pieces) crossfadeBoard();
    if (ob !== Settings.bg || ov !== String(Settings.bgVer)) crossfadeBackground();
  }
  lastLook = look;
  const b = $("board");
  const [l, d, texKey] = themeDef(Settings.theme);
  const tex = texKey && TEXTURES[texKey] ? TEXTURES[texKey] : "none";
  b.style.setProperty("--sq-l", l); b.style.setProperty("--sq-d", d);
  b.style.setProperty("--co-l", hexRGB(l)); b.style.setProperty("--co-d", hexRGB(d));     // coordinates stay solid on see-through squares
  b.style.setProperty("--sq-tex", tex);
  b.classList.toggle("nocoords", !Settings.coords);
  b.style.setProperty("--anim", (ANIM_MS[Settings.anim] ?? 190) + "ms");
  b.style.setProperty("--ease", ANIM_EASE[Settings.anim] || "cubic-bezier(.3, .7, .4, 1)");
  b.classList.toggle("anim-dynamic", Settings.anim === "dynamic");
  b.classList.toggle("anim-arcade", Settings.anim === "arcade");
  b.classList.toggle("blind", Settings.pieces === "blindfold");
  const bg = $("bgLayer"), key = Settings.bg || "none";
  bg.style.background = key.startsWith("custom:") ? `url(${customBgUrl(key.slice(7))}) center/cover no-repeat` : key.startsWith("scene:") ? `url(/backgrounds/${key.slice(6)}.jpg) center/cover no-repeat` : BACKGROUNDS[key] || "";
  bg.style.setProperty("--bg-dim", key === "none" ? 0 : Settings.bgDim ?? 0.35); bg.style.setProperty("--bg-blur", (key.startsWith("custom:") ? Settings.bgBlur ?? 0 : 0) + "px");
  document.body.classList.toggle("has-bg", key !== "none");
  [document.documentElement, document.body].forEach((el) => el.classList.toggle("light", Settings.darkMode === false));      // on <html> too: an old WebView has no :has()
  windowLook();
  document.body.style.setProperty("--ui-a", Settings.uiOpacity ?? 1);
  document.body.style.setProperty("--ui-blur", (Settings.uiBlur ?? 6) + "px");
  store.set("settings", Settings);
}
// Changing the board, the pieces or the background fades the old look out over the new one (a frozen copy on top, ~0.45 s).
function crossfadeBoard() {
  const b = $("board");
  if (!b || !b.offsetWidth || Settings.anim === "off") return;
  b.querySelectorAll(".xfade").forEach((n) => n.remove());
  const ov = document.createElement("div"), cs = getComputedStyle(b);
  ov.className = "xfade" + (b.classList.contains("blind") ? " blind" : "");
  ["--sq-l", "--sq-d", "--co-l", "--co-d", "--sq-tex"].forEach((v) => ov.style.setProperty(v, b.style.getPropertyValue(v) || cs.getPropertyValue(v)));
  [$("sqs"), $("pcs")].forEach((n) => { if (n) { const c = n.cloneNode(true); c.removeAttribute("id"); ov.appendChild(c); } });
  b.appendChild(ov);
  requestAnimationFrame(() => requestAnimationFrame(() => ov.classList.add("out")));
  setTimeout(() => ov.remove(), 700);
}
function crossfadeBackground() {
  const bg = $("bgLayer");
  if (!bg) return;
  document.querySelectorAll(".bg-old").forEach((n) => n.remove());
  const c = bg.cloneNode(false);
  c.removeAttribute("id"); c.classList.add("bg-old"); c.style.cssText = bg.style.cssText;
  if (!document.body.classList.contains("has-bg")) c.style.background = "var(--bg)";
  bg.after(c);
  requestAnimationFrame(() => requestAnimationFrame(() => c.classList.add("out")));
  setTimeout(() => c.remove(), 900);
}
const fmtEv = (cp, mate) => (mate != null ? "M" + Math.abs(mate) : Math.abs(cp) >= 1000 ? "10+" : (Math.abs(cp) / 100).toFixed(1));
const signed = (cp, mate) => (mate != null ? (mate > 0 ? "+" : "−") + "M" + Math.abs(mate) : Math.abs(cp) < 5 ? "0.0" : (cp > 0 ? "+" : "−") + (Math.abs(cp) >= 1000 ? "10.0" : fmtEv(cp)));

// ================================================================== positions + motion
const posCache = new Map();
function P0(fen) { let p = posCache.get(fen); if (!p) { if (posCache.size > 800) posCache.clear(); p = new Position(fen); posCache.set(fen, p); } return p; }
function motion(pos, m, reverse, dropped) {  // pos = position before move m; dropped = the hand carried the piece (the board then only draws the effects)
  const list = [{ from: Chess.name(m.from), to: Chess.name(m.to) }];
  if (m.castle) { const row = m.from & ~7, rf = m.castle === "k" ? row + 7 : row, rt = m.castle === "k" ? row + 5 : row + 3; list.push({ from: Chess.name(rf), to: Chess.name(rt) }); }
  if (reverse) return { anim: list.map((x) => ({ from: x.to, to: x.from })), captured: null };
  let captured = null;
  if (m.capture) { const c = m.ep ? (m.from & ~7) + (m.to & 7) : m.to; captured = { sq: Chess.name(c), piece: pos.b[c] }; }
  return dropped ? { anim: list, captured, dropped: true } : { anim: list, captured };
}
function moveSound(pos, m) {
  if (m.castle) return "castle";
  if (m.promo) return "promote";
  if (pos.play(m).inCheck()) return "check";
  return m.capture ? "capture" : "move";
}
function plyMotion(p, reverse) { const pos = P0(p.fen), m = pos.find(p.uci); return m ? motion(pos, m, reverse) : { anim: null }; }
function plySound(p) { const pos = P0(p.fen), m = pos.find(p.uci); return m ? moveSound(pos, m) : "move"; }
function sanLine(fen, pv, max = 10) {
  let pos = P0(fen); const out = [];
  for (const u of pv.slice(0, max)) {
    const m = pos.find(u); if (!m) break;
    out.push((pos.white ? pos.full + ". " : out.length === 0 ? pos.full + "… " : "") + pos.san(m));
    pos = pos.play(m);
  }
  return out;
}

// ================================================================== move quality
// Win chance from the evaluation. The curve is flatter than Lichess's (0.00368): fitted to chess.com's own move counts and
// accuracies for the owner's games, where the Lichess curve was too harsh on moves in already decided positions.
const WIN_K = 0.0022;
const winPct = (cp) => { cp = clamp(cp, -1000, 1000); return 50 + 50 * (2 / (1 + Math.exp(-WIN_K * cp)) - 1); };
const moveAcc = (before, after) => (after >= before ? 100 : clamp(103.1668100711649 * Math.exp(-0.04354415386753951 * (before - after)) - 3.166924740191411 + 1, 0, 100));
const baseClass = (drop) => (drop < 2 ? "excellent" : drop < 5 ? "good" : drop < 10 ? "inaccuracy" : drop < 20 ? "mistake" : "blunder");
// Order and look follow the usual review conventions; icons are drawn in ICONS below.
const CLS = {
  brilliant:  { color: "#26c2a3", pts: 10 },
  great:      { color: "#749bbf", pts: 10 },
  best:       { color: "#81b64c", pts: 10 },
  excellent:  { color: "#96bc4b", pts: 8 },
  good:       { color: "#96af8b", pts: 6 },
  book:       { color: "#d5a47d", pts: 8 },
  inaccuracy: { color: "#f7c631", pts: 3 },
  mistake:    { color: "#ffa459", pts: 1 },
  miss:       { color: "#ff7769", pts: 1 },
  blunder:    { color: "#fa412d", pts: 0 },
};
const CLS_ORDER = Object.keys(CLS);
const NOTABLE = new Set(["brilliant", "great", "best", "book", "inaccuracy", "mistake", "miss", "blunder"]);
const BAD = new Set(["inaccuracy", "mistake", "miss", "blunder"]);
const GOOD = new Set(["best", "great", "brilliant", "book", "excellent"]);
const ICONS = {
  brilliant: '<svg viewBox="0 0 24 24"><g transform="translate(12 12) scale(0.8) translate(-12 -12)"><path fill="#fff" d="M5.60 5.00a2.10 2.10 0 0 1 4.20 0l-.55 5.80a1.55 1.55 0 0 1-3.1 0z"/><circle fill="#fff" cx="7.7" cy="17.7" r="1.95"/><path fill="#fff" d="M14.20 5.00a2.10 2.10 0 0 1 4.20 0l-.55 5.80a1.55 1.55 0 0 1-3.1 0z"/><circle fill="#fff" cx="16.3" cy="17.7" r="1.95"/></g></svg>',
  great: '<svg viewBox="0 0 24 24"><g transform="translate(12 12) scale(0.8) translate(-12 -12)"><path fill="#fff" d="M9.4 5.2a2.6 2.6 0 0 1 5.2 0l-.75 8.2a1.85 1.85 0 0 1-3.7 0z"/><circle fill="#fff" cx="12" cy="18.1" r="2.35"/></g></svg>',
  best: '<svg viewBox="0 0 24 24"><path fill="#fff" stroke="#fff" stroke-width="1.6" stroke-linejoin="round" d="M12.00 5.80L13.88 10.31L18.75 10.71L15.04 13.89L16.17 18.64L12.00 16.10L7.83 18.64L8.96 13.89L5.25 10.71L10.12 10.31z"/></svg>',
  excellent: '<svg viewBox="0 0 24 24"><path fill="#fff" transform="translate(4.2 4.4) scale(.66)" d="M1 21h4V9H1v12zm22-11c0-1.1-.9-2-2-2h-6.31l.95-4.57.03-.32c0-.41-.17-.79-.44-1.06L14.17 1 7.59 7.59C7.22 7.95 7 8.45 7 9v10c0 1.1.9 2 2 2h9c.83 0 1.54-.5 1.84-1.22l3.02-7.05c.09-.23.14-.47.14-.73v-2z"/></svg>',
  good: '<svg viewBox="0 0 24 24"><g transform="translate(12 12) scale(0.84) translate(-12 -12)"><path fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round" stroke-width="3.4" d="M6 12.6l4.2 4.1 7.9-8.6"/></g></svg>',
  book: '<svg viewBox="0 0 24 24"><path fill="#fff" d="M4.3 6.9c2.7-.9 5.2-.5 7.1 1v9.4c-2-1.3-4.4-1.6-7.1-.8z"/><path fill="#fff" d="M19.7 6.9c-2.7-.9-5.2-.5-7.1 1v9.4c2-1.3 4.4-1.6 7.1-.8z"/></svg>',
  inaccuracy: '<svg viewBox="0 0 24 24"><g transform="translate(12 12) scale(0.82) translate(-12 -12)"><path fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.7" d="M4.2 8.2c0-2.2 1.7-3.5 3.7-3.5s3.7 1.2 3.7 3.1c0 2.7-3.6 2.5-3.6 5.3"/><circle fill="#fff" cx="8" cy="18.1" r="1.6"/><path fill="#fff" d="M15.20 5.00a1.70 1.70 0 0 1 3.40 0l-.55 6.30a1.55 1.55 0 0 1-3.1 0z"/><circle fill="#fff" cx="16.9" cy="18.1" r="1.7"/></g></svg>',
  mistake: '<svg viewBox="0 0 24 24"><g transform="translate(12 12) scale(0.82) translate(-12 -12)"><path fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round" stroke-width="3.2" d="M7.5 8.9c0-2.7 1.9-4.2 4.5-4.2s4.5 1.5 4.5 3.8c0 3.2-4.4 3.1-4.4 6.2"/><circle fill="#fff" cx="12.1" cy="18.5" r="2.1"/></g></svg>',
  miss: '<svg viewBox="0 0 24 24"><path fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round" stroke-width="3.6" d="M7.4 7.4l9.2 9.2M16.6 7.4l-9.2 9.2"/></svg>',
  blunder: '<svg viewBox="0 0 24 24"><g transform="translate(12 12) scale(0.78) translate(-12 -12)"><path fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M3.4 8.2c0-2.2 1.7-3.5 3.7-3.5s3.7 1.2 3.7 3.1c0 2.7-3.6 2.5-3.6 5.3"/><circle fill="#fff" cx="6.9" cy="18" r="1.5"/><path fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M13.4 8.2c0-2.2 1.7-3.5 3.7-3.5s3.7 1.2 3.7 3.1c0 2.7-3.6 2.5-3.6 5.3"/><circle fill="#fff" cx="16.9" cy="18" r="1.5"/></g></svg>',
};
const ic = (cls, sm) => `<span class="ic${sm ? " sm" : ""}" style="background:${CLS[cls].color}">${ICONS[cls]}</span>`;
const clsLabel = (c) => t("cls." + c);
const clsVerdict = (c) => t("verdict." + c);

const VAL = Chess.VAL;
function brilliantSac(fen, uci, cpBefore, cpAfter) {         // evals from the mover's point of view
  if (winPct(cpBefore) > 79 || winPct(cpAfter) < 50) return null;
  const pos = P0(fen), m = pos.find(uci); return m ? Chess.sacrifice(pos, m) : null;
}
/** Classify one move. o = { fen, uci, best, w, ev (white cp before), evA (white cp after), ev2 (2nd-best, white cp, optional),
 *  book (bool), prevDrop / prevWinBefore (the opponent's previous move, for "miss") } */
function judge(o) {
  const s = o.w ? 1 : -1, wb = winPct(s * o.ev), wa = winPct(s * o.evA), drop = Math.max(0, wb - wa);
  let cls = o.uci === o.best ? "best" : baseClass(drop), sac = null;
  if (o.book && drop < 5) return { cls: "book", drop };
  if ((cls === "best" || cls === "excellent") && (sac = brilliantSac(o.fen, o.uci, s * o.ev, s * o.evA))) return { cls: "brilliant", drop, sac };
  if (cls === "best" && o.ev2 != null && wb - winPct(s * o.ev2) >= 25 && wb >= 10) return { cls: "great", drop };
  if ((cls === "mistake" || cls === "blunder") && o.prevDrop >= 10 && wa >= o.prevWinBefore - 5) return { cls: "miss", drop };
  return { cls, drop };
}
// Accuracy model: the Lichess shape with constants fitted to the accuracies chess.com published for 144 of the owner's games
// (mean error 3.9 points; the plain Lichess constants were 7.3 off). Keep in step with ACC_* in chesscom.py.
const ACC_K = 0.0019, ACC_A = 82, ACC_B = -0.13;
const accWin = (cp) => 50 + 50 * (2 / (1 + Math.exp(-ACC_K * clamp(cp, -1000, 1000))) - 1);
const accMove = (before, after) => (after >= before ? 100 : clamp(ACC_A * Math.exp(ACC_B * (before - after)) + (99 - ACC_A) + 1, 0, 100));
function gameAccuracy(g) {                      // harmonic mean of the move scores, per side
  const wp = g.plies.map((p) => accWin(p.ev)).concat([accWin(g.finalEv)]);
  if (g.plies.length <= 0) return [null, null];
  return [true, false].map((white) => {
    const acc = [];
    g.plies.forEach((p, i) => { if (p.w === white) acc.push(white ? accMove(wp[i], wp[i + 1]) : accMove(100 - wp[i], 100 - wp[i + 1])); });
    return acc.length ? acc.length / acc.reduce((s, x) => s + 1 / Math.max(x, 1e-6), 0) : null;
  });
}
// Estimated "game rating". chess.com does not publish its formula; this table is fitted to the ratings it showed for three of the
// owner's games (accuracy -> rating: 58.7 -> 100, 67.4 -> 650, 73.9 -> 900, 74.4 -> 1000, 83.7 -> 1300) and the players' own ratings
// made no visible difference, so only the accuracy is used. Above 85% the curve is extrapolated (no data there).
function gameRating(acc) {
  if (acc == null || isNaN(acc)) return null;
  const pts = [[0, 100], [58.7, 100], [67.4, 600], [74, 950], [84, 1325], [90, 1750], [95, 2250], [100, 2900]];
  let r = pts[pts.length - 1][1];
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
    if (acc >= x0 && acc <= x1) { r = y0 + ((acc - x0) / (x1 - x0)) * (y1 - y0); break; }
  }
  return clamp(Math.round(r / 50) * 50, 100, 3000);
}
// Advanced stats grade. chess.com only ever showed four icons there (excellent, good, inaccuracy, mistake) and mostly "good",
// so the scale is compressed to those four, from the mean win% lost per move in the category.
const dropClass = (d) => (d == null ? null : d < 1.5 ? "excellent" : d < 5 ? "good" : d < 8 ? "inaccuracy" : "mistake");
const phaseOf = (n) => (n <= 10 ? "open" : n <= 30 ? "mid" : "end");
if (Settings.moveTimes === undefined) Settings.moveTimes = true;
function moveTimes(g) {
  if (!g || !g.plies || !g.plies.length) return null;
  if (g._times !== undefined) return g._times;
  if (!g.timeControl) return (g._times = null);
  const tc = String(g.timeControl).trim();
  if (tc.includes("/")) return (g._times = null);
  const parts = tc.split("+");
  const base = parseFloat(parts[0]);
  const inc = parts[1] ? parseFloat(parts[1]) : 0;
  if (isNaN(base) || isNaN(inc) || base < 0) return (g._times = null);
  let clkCount = 0;
  for (const p of g.plies) {
    if (p && p.clk != null && !isNaN(p.clk)) clkCount++;
  }
  if (clkCount < g.plies.length / 2) return (g._times = null);
  const times = [];
  let lastW = base, lastB = base;
  for (let i = 0; i < g.plies.length; i++) {
    const p = g.plies[i];
    const isW = p ? p.w !== false : i % 2 === 0;
    const prev = isW ? lastW : lastB;
    if (p && p.clk != null && !isNaN(p.clk) && prev != null) {
      const spent = Math.round(Math.max(0, prev - p.clk + inc) * 10) / 10;
      times.push(spent);
    } else {
      times.push(null);
    }
    if (p && p.clk != null && !isNaN(p.clk)) {
      if (isW) lastW = p.clk; else lastB = p.clk;
    } else {
      if (isW) lastW = null; else lastB = null;
    }
  }
  return (g._times = times);
}
function prepareGame(g) {
  const N = g.plies.length, book = (g.meta && g.meta.bookPlies) || 0;
  g.counts = { w: {}, b: {} };
  g.plies.forEach((p, i) => {
    p.evA = i + 1 < N ? g.plies[i + 1].ev : g.finalEv;
    const prev = g.plies[i - 1], s = p.w ? 1 : -1;
    const j = judge({ fen: p.fen, uci: p.uci, best: p.best, w: p.w, ev: p.ev, evA: p.evA, ev2: p.ev2, book: i < book,
      prevDrop: prev ? prev.drop : 0, prevWinBefore: prev ? winPct(s * prev.ev) : 50 });
    p.cls = j.cls; p.drop = j.drop; p.sac = j.sac || null;
    const side = p.w ? "w" : "b"; g.counts[side][p.cls] = (g.counts[side][p.cls] || 0) + 1;
  });
  [g.accW, g.accB] = gameAccuracy(g); g.myAcc = g.myWhite ? g.accW : g.accB;
  // accuracy per game phase, for the summary
  g.phases = {};
  for (const ph of ["open", "mid", "end"]) for (const white of [true, false]) {
    const sel = g.plies.filter((p) => p.w === white && phaseOf(p.n) === ph);
    if (sel.length) g.phases[ph + (white ? "W" : "B")] = sel.reduce((a, p) => a + accMove(accWin((p.w ? 1 : -1) * p.ev), accWin((p.w ? 1 : -1) * p.evA)), 0) / sel.length;
  }
  // advanced stats accuracy: open, tactics, strategy, end
  const catOf = (p) => {
    const ph = phaseOf(p.n);
    if (ph === "open") return "open";
    if (ph === "end") return "end";
    const s = p.san || "", b = p.bestSan || "";
    return (s.includes("x") || s.includes("+") || s.includes("#") || b.includes("x") || b.includes("+") || b.includes("#")) ? "tactics" : "strategy";
  };
  g.adv = { open: {}, tactics: {}, strategy: {}, end: {} };
  for (const cat of ["open", "tactics", "strategy", "end"]) for (const white of [true, false]) {
    const sel = g.plies.filter((p) => p.w === white && catOf(p) === cat);
    const side = white ? "w" : "b";
    g.adv[cat][side] = sel.length ? sel.reduce((a, p) => a + p.drop, 0) / sel.length : null;     // mean win% lost per move
  }
  return g;
}
const resultFor = (g) => (g.result === "1/2-1/2" ? "D" : (g.result === "1-0") === g.myWhite ? "W" : "L");
const opp = (g) => (g.myWhite ? g.black : g.white);
const gameFen = (g, k) => (k < g.plies.length ? g.plies[k].fen : g.finalFen);
// "X won by checkmate" / "Game drawn by repetition" / "X won on time" -> translated "by checkmate" etc.
const END_KEYS = { checkmate: "checkmate", time: "time", resignation: "resignation", abandonment: "abandonment", agreement: "agreement",
  "agreed": "agreement", repetition: "repetition", stalemate: "stalemate", "insufficient material": "insufficient material", "50-move rule": "50-move rule" };
const howEnded = (txt) => {
  const m = /(?:won|drawn)\s+(?:by|on)\s+(.*)$/i.exec(txt || ""); if (!m) return txt || "";
  const k = END_KEYS[m[1].trim().toLowerCase()]; return k ? t("end." + k) : m[0].replace(/^(won|drawn)\s+/i, "");
};

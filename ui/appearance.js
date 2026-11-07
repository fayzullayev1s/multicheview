// ================================================================== Settings > Board & Pieces: Boards / Pieces / Background / Presets tabs
// with a live preview, the custom board colours, presets (built-in and your own), piece movement and board effects.
const BOARD_ORDER = [
  "green", "brown", "walnut", "blue", "icy", "purple", "coral", "sand", "tournament", "night", "gray", "rose",
  "red", "red_black", "dark", "graphite", "pink", "tangerine", "salmon", "light", "azure", "candy", "ash", "gold", "ivory", "olive", "teal", "lavender",
  "wood", "light_wood", "dark_wood", "walnut_grain", "burled_wood", "cherry", "marble", "dark_marble", "stone", "granite", "slate", "metal", "rust",
  "glass", "icy_sea", "sandstone", "neon", "newspaper", "parchment", "sky", "bubblegum",
];
// ready-made looks: board + pieces + background in one click (a missing piece set falls back to Classic)
const PRESETS = [
  { id: "classic", theme: "green", pieces: "classic", bg: "none" },
  { id: "tournament", theme: "tournament", pieces: "merida", bg: "charcoal" },
  { id: "staunton", theme: "walnut", pieces: "maestro", bg: "scene:staunton" },
  { id: "library", theme: "dark_wood", pieces: "cooke", bg: "scene:library" },
  { id: "newsprint", theme: "newspaper", pieces: "mpchess", bg: "scene:newspaper" },
  { id: "tiger", theme: "burled_wood", pieces: "caliente", bg: "scene:tiger" },
  { id: "zen", theme: "walnut_grain", pieces: "kosal", bg: "scene:japanese-house" },
  { id: "arctic", theme: "icy_sea", pieces: "fresca", bg: "scene:icy-forest" },
  { id: "aurora", theme: "night", pieces: "celtic", bg: "scene:aurora" },
  { id: "desert", theme: "sandstone", pieces: "cardinal", bg: "scene:dunes" },
  { id: "neon_city", theme: "neon", pieces: "pixel", bg: "scene:city-night" },
  { id: "ocean", theme: "blue", pieces: "dubrovny", bg: "scene:waves" },
  { id: "sakura", theme: "rose", pieces: "rhosgfx", bg: "scene:cherry-rails" },
  { id: "candy", theme: "bubblegum", pieces: "anarcandy", bg: "sunset" },
  { id: "pawns", theme: "dark", pieces: "alpha", bg: "scene:pawns" },
  { id: "blindfold", theme: "green", pieces: "blindfold", bg: "charcoal" },
];
const CB_PALETTE = ["#ebecd0", "#739552", "#f0d9b5", "#b58863", "#dee3e6", "#8ca2ad", "#efeaf5", "#9c86b9", "#fde7b0", "#d8902f",
  "#fdeef2", "#e591a3", "#c9474e", "#2e2c2b", "#4b5563", "#1f2937", "#d9eeea", "#3f8f86", "#ffffff", "#000000"];

let apTab = store.get("apTab", "boards");
let apCB = null;        // custom board being edited: { id (null for a new one), l, d, sel }
let apPE = null;        // preset being edited: { id, name, theme, pieces, bg }

const prettySet = (s) => s === "classic" ? t("set.pieces_classic") : s === "blindfold" ? t("ap.blindfold") : s.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
// your own boards and photos are numbered in the order they were added: "Custom 1", "Custom 2", ...
const customBoardKeys = () => (Settings.customBoards || []).map((b) => "custom:" + b.id);
const customBgKeys = () => (cachedCustomBgs || []).map((id) => "custom:" + id);
function boardName(k) {
  if (k === "custom") return t("ap.custom");
  if (k.startsWith("custom:")) return t("ap.custom") + " " + (customBoardKeys().indexOf(k) + 1 || "");
  return t("theme_b." + k);
}
function bgName(k) {
  if (k.startsWith("custom:")) return t("bg.custom") + " " + (customBgKeys().indexOf(k) + 1 || "");
  return k.startsWith("scene:") ? t("bg.scene." + k.slice(6)) : t("bg." + k);
}
const presetName = (p) => p.name || t("preset." + p.id);
const hasSet = (s) => s === "classic" || s === "blindfold" || (cachedPieceSets || []).includes(s);
function apScenes() {
  if (cachedScenes === null) settingsScenesHTML();          // starts loading the list; the page re-renders when it arrives
  return cachedScenes || [];
}
function bgCss(k, thumb) {
  if (!k || k === "none") return "var(--bg)";
  if (k.startsWith("custom:")) return `url(${customBgUrl(k.slice(7))}) center/cover no-repeat`;
  if (k.startsWith("scene:")) return `url(/backgrounds/${k.slice(6)}${thumb ? "-t" : ""}.jpg) center/cover no-repeat`;
  return BACKGROUNDS[k] || "var(--bg)";
}
// a see-through colour is drawn over a checkerboard so its opacity can be seen
const swatchBg = (c) => hexAlpha(c) < 1 ? `linear-gradient(${c}, ${c}), repeating-conic-gradient(#c9c9c9 0 25%, #f2f2f2 0 50%) 0 0 / 10px 10px` : c;
function boardColors(k) { return k === "custom" && apCB ? [apCB.l, apCB.d] : themeDef(k); }
function sqStyle(k, dark) {
  const [l, d, tex] = boardColors(k);
  return `background-color:${dark ? d : l};` + (tex && TEXTURES[tex] ? `background-image:${TEXTURES[tex]};background-size:cover;background-blend-mode:overlay;` : "");
}
const pieceUrl = (set, ch) => set === "blindfold" ? "" : pieceSrcFor(hasSet(set) ? set : "classic", ch);
function apLook() {
  if (apPE) return { theme: apPE.theme, pieces: apPE.pieces, bg: apPE.bg };
  return { theme: apCB ? "custom" : Settings.theme, pieces: Settings.pieces, bg: Settings.bg || "none" };
}

// ---- live preview: three by three squares over the chosen background
function apPreviewHTML() {
  const L = apLook(), [l, d] = boardColors(L.theme);
  const layout = [["b", "q", "p"], ["", "", ""], ["N", "K", "R"]];
  let sq = "";
  for (let r = 0; r < 3; r++) for (let f = 0; f < 3; f++) {
    const dark = (r + f) % 2 === 1, ch = layout[r][f];
    sq += `<div class="ap-psq" style="${sqStyle(L.theme, dark)}">` + (f === 0 ? `<span class="ap-pco" style="color:${hexRGB(dark ? l : d)}">${8 - r}</span>` : "") +
      (ch && L.pieces !== "blindfold" ? `<span class="ap-ppc" style="background-image:url(${pieceUrl(L.pieces, ch)})"></span>` : "") + "</div>";
  }
  const blind = L.pieces === "blindfold" ? `<div class="ap-blind">${eyeOffIcon()}<span>${t("ap.blindfold")}</span></div>` : "";
  return `<div class="ap-prev" style="background:${bgCss(L.bg, true)}"><div class="ap-pboard">${sq}${blind}</div></div>`;
}
function apPreviewLabel() {
  const L = apLook();
  if (apTab === "pieces") return prettySet(L.pieces);
  if (apTab === "background") return bgName(L.bg);
  if (apTab === "presets") { if (apPE) return esc(apPE.name || ""); const p = allPresets().find(isOnPreset); return p ? esc(presetName(p)) : ""; }
  return boardName(L.theme);
}
const eyeOffIcon = () => `<svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 3l18 18"/><path d="M10.6 5.1A10.6 10.6 0 0 1 12 5c5 0 9 4.5 10 7a13 13 0 0 1-3 4.2M6.3 6.3C4.2 7.8 2.7 9.9 2 12c1 2.5 5 7 10 7 1.7 0 3.3-.5 4.7-1.3"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>`;

// Re-rendering the page would restart the preview; instead the new preview fades in over the old one.
function apRefreshPreview() {
  const wrap = document.querySelector(".ap-prev-wrap"); if (!wrap) return;
  const old = wrap.querySelector(".ap-prev"), tmp = document.createElement("div");
  tmp.innerHTML = apPreviewHTML();
  const nu = tmp.firstElementChild; nu.classList.add("in");
  wrap.querySelectorAll(".ap-prev.leaving").forEach((n) => n.remove());
  if (old) { old.classList.add("leaving"); setTimeout(() => old.remove(), 450); }
  wrap.prepend(nu);
  const lab = wrap.querySelector(".ap-prev-name"); if (lab) lab.innerHTML = apPreviewLabel();
}
// called by renderSettingsRight around its innerHTML swap: keep the list scrolled where it was and fade the preview
function apBeforeRender(root) {
  const list = root.querySelector(".ap-list"), prev = root.querySelector(".ap-prev:not(.leaving)");
  return { scroll: list ? list.scrollTop : 0, tab: apTab, prev: prev ? prev.outerHTML : null };
}
function apAfterRender(root, st) {
  const list = root.querySelector(".ap-list");
  if (list && st && st.tab === apTab) list.scrollTop = st.scroll;
  const wrap = root.querySelector(".ap-prev-wrap"), nu = wrap && wrap.querySelector(".ap-prev");
  if (nu && st && st.prev && st.prev !== nu.outerHTML) {
    const tmp = document.createElement("div"); tmp.innerHTML = st.prev;
    const old = tmp.firstElementChild; old.classList.add("leaving");
    wrap.prepend(old); setTimeout(() => old.remove(), 450);
  }
  apStartDemos(root);
}

// ---- tab contents
function apBoardsHTML() {
  if (apCB) return apCustomBoardHTML();
  const tile = (k) => {
    const on = Settings.theme === k;
    return `<button class="ap-bt${on ? " on" : ""}" data-set-theme="${k}" title="${esc(boardName(k))}" aria-label="${esc(boardName(k))}">` +
      [0, 1, 1, 0].map((dk) => `<i style="${sqStyle(k, dk)}"></i>`).join("") + (on ? checkIcon() : "") + "</button>";
  };
  let h = BOARD_ORDER.map(tile).join("");
  // your own boards: a tap picks one, the pencil opens it in the editor; the last tile adds another
  h += (Settings.customBoards || []).map((cb) => {
    const k = "custom:" + cb.id, on = Settings.theme === k, nm = esc(boardName(k));
    return `<div class="ap-bt-wrap"><button class="ap-bt ap-bt-custom${on ? " on" : ""}" data-set-theme="${k}" title="${nm}" aria-label="${nm}">` +
      [0, 1, 1, 0].map((dk) => `<i style="background:${swatchBg(dk ? cb.d : cb.l)}"></i>`).join("") + (on ? checkIcon() : "") + "</button>" +
      `<span class="ap-bt-pen" data-ap-cb="${esc(cb.id)}" role="button" title="${esc(t("ap.cb.title"))}">✎</span></div>`;
  }).join("");
  h += `<button class="ap-bt ap-bt-custom" data-ap-cb="new" title="${esc(t("ap.cb.title"))}" aria-label="${esc(t("ap.cb.title"))}"><span class="ap-bt-plus">+</span></button>`;
  return `<div class="ap-bgrid">${h}</div>`;
}
const checkIcon = () => `<span class="ap-check"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>`;
function apCustomBoardHTML() {
  const cur = apCB[apCB.sel], pct = Math.round(hexAlpha(cur) * 100);
  const sq = (k) => `<button class="ap-cb-sq${apCB.sel === k ? " on" : ""}" data-ap-cb-sq="${k}"><i style="background:${swatchBg(apCB[k])}"></i><span><b>${t("ap.cb." + (k === "l" ? "light" : "dark"))}</b><code>${apCB[k]}</code></span></button>`;
  return `<div class="ap-ed">
    <div class="ap-ed-top"><button class="ap-back" data-ap-cb-cancel="1" aria-label="${esc(t("cancel"))}">‹</button><b>${t("ap.cb.title")}</b></div>
    <div class="ap-cb-pick">${sq("l")}${sq("d")}</div>
    <div class="ap-cb-row"><input type="color" class="ap-cb-color" data-ap-cb-color="1" value="${hexRGB(cur)}"><input type="text" class="ap-cb-hex" data-ap-cb-hex="1" value="${cur}" maxlength="9" spellcheck="false" autocomplete="off"></div>
    <div class="ap-cb-alpha"><span>${t("ap.cb.opacity")}</span><input type="range" class="ap-alpha" min="0" max="100" step="1" value="${pct}" data-ap-cb-alpha="1" style="--a-col:${hexRGB(cur)}" aria-label="${esc(t("ap.cb.opacity"))}"><b data-ap-cb-pct="1">${pct}%</b></div>
    <div class="ap-cb-pal">${CB_PALETTE.map((c) => `<button data-ap-cb-pal="${c}" style="background:${c}" title="${c}"></button>`).join("")}</div>
    <div class="set-row-d">${t("ap.cb.hint")}</div>
    <div class="ap-ed-btns">${apCB.id ? `<button class="btn" data-ap-cb-del="${esc(apCB.id)}">${t("ap.pe.delete")}</button>` : ""}<button class="btn" data-ap-cb-cancel="1">${t("cancel")}</button><button class="btn green" data-ap-cb-save="1">${t("ap.save")}</button></div>
  </div>`;
}
function apPiecesHTML() { return `<div class="set-piece-grid ap-pgrid">${settingsPieceSetsHTML()}</div>`; }
function apBackgroundHTML() {
  const keys = Object.keys(BACKGROUNDS).concat(apScenes().map((s) => "scene:" + s));
  let h = keys.map((k) => `<button class="ap-bgrow${(Settings.bg || "none") === k ? " on" : ""}" data-set-bg="${k}" style="background:${bgCss(k, true)}"><span>${esc(bgName(k))}</span></button>`).join("");
  h += customBgKeys().map((k) => `<div class="ap-bgrow-wrap"><button class="ap-bgrow${Settings.bg === k ? " on" : ""}" data-set-bg="${k}" style="background:${bgCss(k)}"><span>${esc(bgName(k))}</span></button>` +
    `<span class="bgsw-del" data-bg-del="${k.slice(7)}" role="button" title="${esc(t("bg.delete"))}">✕</span></div>`).join("");
  h += `<label class="ap-bgrow ap-bgup"><span>+ ${t("bg.upload")}</span><input type="file" accept="image/*" id="bgFile" hidden></label>`;
  return `<div class="ap-bglist">${h}</div>`;
}
function apBackgroundSliders() {
  return `<div class="set-group ap-under">
    ${ctlRow(t("set.bg_dim"), t("set.bg_dim_d"), `<input class="range" type="range" min="0" max="0.8" step="0.05" value="${Settings.bgDim ?? 0.35}" data-range="bgDim" style="max-width:200px">`)}
    ${(Settings.bg || "").startsWith("custom:") ? ctlRow(t("set.bg_blur"), t("set.bg_blur_d"), `<input class="range" type="range" min="0" max="16" step="1" value="${Settings.bgBlur ?? 0}" data-range="bgBlur" style="max-width:200px">`) : ""}
  </div>`;
}
const allPresets = () => PRESETS.map((p) => Object.assign({ builtin: true }, p)).concat((Settings.presets || []).map((p) => Object.assign({}, p)));
const isOnPreset = (p) => Settings.theme === p.theme && Settings.pieces === (hasSet(p.pieces) ? p.pieces : "classic") && (Settings.bg || "none") === p.bg;
function presetMini(p) {
  const sqs = [0, 1, 1, 0].map((dk, i) => {
    const ch = i === 0 ? "n" : i === 3 ? "K" : "";
    return `<i style="${sqStyle(p.theme, dk)}">${ch && p.pieces !== "blindfold" ? `<b style="background-image:url(${pieceUrl(p.pieces, ch)})"></b>` : ""}</i>`;
  }).join("");
  return `<span class="ap-pr-prev" style="background:${bgCss(p.bg, true)}"><span class="ap-pr-mini">${sqs}</span></span>`;
}
function apPresetsHTML() {
  if (apPE) return apPresetEditorHTML();
  let h = allPresets().map((p) => {
    const key = (p.builtin ? "b:" : "c:") + p.id;
    const del = p.builtin ? "" : `<span class="ap-pr-x" data-ap-pe-del="${esc(p.id)}" role="button" title="${esc(t("ap.pe.delete"))}">✕</span>`;
    return `<div class="ap-pr-wrap"><button class="ap-pr${isOnPreset(p) ? " on" : ""}" data-ap-preset="${esc(key)}">${presetMini(p)}<span class="ap-pr-name">${esc(presetName(p))}</span></button>` +
      `<span class="ap-pr-ed" data-ap-pe-edit="${esc(key)}" role="button" title="${esc(t("ap.pe.edit"))}">✎</span>${del}</div>`;
  }).join("");
  h += `<div class="ap-pr-wrap"><button class="ap-pr ap-pr-new" data-ap-pe-new="1"><span class="ap-pr-prev"><span class="ap-bt-plus">+</span></span><span class="ap-pr-name">${t("ap.custom")}</span></button></div>`;
  return `<div class="ap-prgrid">${h}</div>`;
}
function apPresetEditorHTML() {
  const opt = (v, label, cur) => `<option value="${esc(v)}"${v === cur ? " selected" : ""}>${esc(label)}</option>`;
  const boards = BOARD_ORDER.concat(customBoardKeys()).map((k) => opt(k, boardName(k), apPE.theme)).join("");
  const sets = ["classic", "blindfold"].concat((cachedPieceSets || []).filter((s) => s !== "classic")).map((s) => opt(s, prettySet(s), apPE.pieces)).join("");
  const bgs = Object.keys(BACKGROUNDS).concat(apScenes().map((s) => "scene:" + s), customBgKeys()).map((k) => opt(k, bgName(k), apPE.bg)).join("");
  const mine = (Settings.presets || []).some((p) => p.id === apPE.id);
  return `<div class="ap-ed">
    <div class="ap-ed-top"><button class="ap-back" data-ap-pe-cancel="1" aria-label="${esc(t("cancel"))}">‹</button><b>${t(mine ? "ap.pe.title_edit" : "ap.pe.title")}</b></div>
    <label class="ap-field"><span>${t("ap.pe.name")}</span><input type="text" class="modal-in" data-ap-pe-name="1" maxlength="28" value="${esc(apPE.name)}"></label>
    <label class="ap-field"><span>${t("ap.tab.boards")}</span><select class="ap-select" data-ap-pe-field="theme">${boards}</select></label>
    <label class="ap-field"><span>${t("ap.tab.pieces")}</span><select class="ap-select" data-ap-pe-field="pieces">${sets}</select></label>
    <label class="ap-field"><span>${t("ap.tab.background")}</span><select class="ap-select" data-ap-pe-field="bg">${bgs}</select></label>
    <div class="ap-ed-btns">${mine ? `<button class="btn" data-ap-pe-del="${esc(apPE.id)}">${t("ap.pe.delete")}</button>` : ""}<button class="btn" data-ap-pe-cancel="1">${t("cancel")}</button><button class="btn green" data-ap-pe-save="1">${t("ap.save")}</button></div>
  </div>`;
}

// ---- piece movement and board effects (with small animated demos)
function demoBoardHTML(cols, rows, pieces, cls) {
  const [l, d] = themeDef(Settings.theme);
  let h = "";
  for (let r = 0; r < rows; r++) for (let f = 0; f < cols; f++) {
    const dark = (f + rows - 1 - r) % 2 === 0;                 // a1 is dark
    h += `<i class="dsq" data-c="${f},${r}" style="${sqStyle(Settings.theme, dark)}">` + (f === 0 ? `<span class="ap-pco" style="color:${hexRGB(dark ? l : d)}">${rows - r}</span>` : "") + "</i>";
  }
  const pcs = pieces.map(([ch, f, r, id]) => `<b class="dpc" ${id ? `data-id="${id}"` : ""} style="width:${100 / cols}%;height:${100 / rows}%;transform:translate(${f * 100}%,${r * 100}%);background-image:url(${pieceSrc(ch)})"></b>`).join("");
  return `<div class="ap-demo ${cls}" style="grid-template-columns:repeat(${cols},1fr)">${h}${pcs}</div>`;
}
function apMoveSection() {
  const m = Settings.moveMethod || "both";
  const demo = demoBoardHTML(4, 4, [["P", 0, 2], ["P", 1, 2], ["P", 2, 2], ["P", 3, 2], ["K", 0, 3], ["B", 1, 3], ["N", 2, 3, "n"], ["R", 3, 3]], "ap-demo-move") ;
  return `<div class="set-group ap-sec"><div class="set-subheading">${t("mv.title")}</div>
    <div class="ap-two"><div class="ap-two-l">
      <div class="set-row-k">${t("mv.method")}</div>
      <select class="ap-select" data-ap-move="1">${["drag", "click", "both"].map((k) => `<option value="${k}"${k === m ? " selected" : ""}>${t("mv." + k)}</option>`).join("")}</select>
      <div class="ap-two-d"><b>${t("mv." + m)}</b><div class="set-row-d">${t("mv." + m + "_d")}</div></div>
    </div><div class="ap-two-r" id="apMoveDemo">${demo}<span class="ap-hand">${handIcon()}</span></div></div>
  </div>`;
}
const handIcon = () => `<svg viewBox="0 0 24 24" width="100%" height="100%"><path d="M8.5 11V5.2a1.5 1.5 0 0 1 3 0V10m0-.5V3.8a1.5 1.5 0 0 1 3 0V10m0-.3V5.3a1.5 1.5 0 0 1 3 0v5.2m0-2.4a1.5 1.5 0 0 1 3 0V14c0 4.3-3 7-6.6 7H13c-2.4 0-3.9-1-5.3-2.8L4.4 13.7a1.6 1.6 0 0 1 2.5-2l1.6 1.8V11" fill="#fff" stroke="#222" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
const ANIM_STYLES = ["slow", "normal", "fast", "natural", "arcade", "dynamic"];
function apEffectsSection() {
  const on = Settings.anim !== "off", cur = on ? Settings.anim : Settings.animLast || "normal";
  const fx = demoBoardHTML(8, 8, "rnbqkbnr".split("").map((c, i) => [c, i, 0]).concat("pppppppp".split("").map((c, i) => [c, i, 1]), "PPPPPPPP".split("").map((c, i) => [c, i, 6]), "RNBQKBNR".split("").map((c, i) => [c, i, 7])), "ap-demo-fx");
  const an = demoBoardHTML(3, 3, [["P", 2, 0, "p"], ["b", 0, 2, "b"]], "ap-demo-anim");
  return `<div class="set-group ap-sec"><div class="set-subheading">${t("fx.title")}</div>
    ${togRow("resultAnim", t("fx.result"), t("fx.result_d"))}
    <div class="ap-two"><div class="ap-two-l">
      <div class="set-row-k">${t("fx.celebrate")}</div>
      <select class="ap-select" data-ap-celebrate="1">${["none", "confetti", "fireworks", "stars"].map((k) => `<option value="${k}"${k === (Settings.celebration || "confetti") ? " selected" : ""}>${t("fx.c." + k)}</option>`).join("")}</select>
      <div><button class="btn" data-ap-fx-preview="1">${t("fx.preview")}</button></div>
    </div><div class="ap-two-r" id="apFxDemo">${fx}</div></div>
    <div class="ap-two"><div class="ap-two-l">
      <label class="set-row set-row-toggle ap-flat"><div class="sw2"><input type="checkbox" data-ap-anim-on="1"${on ? " checked" : ""}><span></span></div><div class="set-row-text"><div class="set-row-k">${t("fx.anim")}</div></div></label>
      <div class="ap-radios${on ? "" : " off"}">${ANIM_STYLES.map((k) => `<label class="ap-radio"><input type="radio" name="apAnim" data-ap-anim="${k}"${k === cur ? " checked" : ""}><span>${t("anim." + k)}</span></label>`).join("")}</div>
    </div><div class="ap-two-r" id="apAnimDemo">${an}</div></div>
  </div>`;
}

function appearanceHTML() {
  const tabs = ["boards", "pieces", "background", "presets"].map((k) => `<button class="ap-tab${apTab === k ? " on" : ""}" data-ap-tab="${k}">${t("ap.tab." + k)}</button>`).join("");
  const list = apTab === "pieces" ? apPiecesHTML() : apTab === "background" ? apBackgroundHTML() : apTab === "presets" ? apPresetsHTML() : apBoardsHTML();
  return `<div class="ap-tabs" role="tablist">${tabs}</div>
    <div class="ap-body"><div class="ap-list">${list}</div><div class="ap-prev-wrap">${apPreviewHTML()}<div class="ap-prev-name">${apPreviewLabel()}</div></div></div>
    ${apTab === "background" ? apBackgroundSliders() : ""}
    ${apMoveSection()}
    ${apEffectsSection()}
    <div class="set-group">${togRow("coords", t("set.coords"), t("set.coords_d"))}${togRow("legalMoves", t("set.legal_moves"), t("set.legal_moves_d"))}</div>`;
}

// ---- demos: run while their element is on the page; a new render starts fresh ones
let apDemoGen = 0;
function apStartDemos(root) {
  const gen = ++apDemoGen, alive = (el) => gen === apDemoGen && el && el.isConnected;
  const mv = root.querySelector("#apMoveDemo");
  if (mv) (async () => {
    const board = mv.querySelector(".ap-demo"), n = board.querySelector('[data-id="n"]'), hand = mv.querySelector(".ap-hand");
    const sq = (c) => board.querySelector(`[data-c="${c}"]`);
    const place = (f, r) => { hand.style.left = (f + 0.55) * 25 + "%"; hand.style.top = (r + 0.55) * 25 + "%"; };     // fingertip over a square
    let both = 0;
    while (alive(mv)) {
      const mode = Settings.moveMethod === "both" ? (both++ % 2 ? "click" : "drag") : Settings.moveMethod || "both";
      board.querySelectorAll(".dsq").forEach((s) => s.classList.remove("hl", "dot"));
      n.style.transition = "none"; n.style.transform = "translate(200%,300%)"; n.style.opacity = 1;
      hand.style.transition = "none"; place(3.5, 4.1); hand.classList.remove("press");
      await sleep(350); if (!alive(mv)) break;
      hand.style.transition = "left .6s cubic-bezier(.4,0,.2,1), top .6s cubic-bezier(.4,0,.2,1)"; place(2, 3);
      await sleep(700); if (!alive(mv)) break;
      hand.classList.add("press"); sq("2,3").classList.add("hl");
      if (mode === "drag") {
        await sleep(200);
        n.style.transition = "transform .75s cubic-bezier(.4,0,.2,1)"; hand.style.transition = "left .75s cubic-bezier(.4,0,.2,1), top .75s cubic-bezier(.4,0,.2,1)";
        n.style.transform = "translate(100%,100%) scale(1.08)"; place(1, 1);
        await sleep(850); if (!alive(mv)) break;
        n.style.transform = "translate(100%,100%)"; hand.classList.remove("press"); sq("1,1").classList.add("hl");
      } else {
        await sleep(160); hand.classList.remove("press"); sq("1,1").classList.add("dot"); sq("3,1").classList.add("dot");
        await sleep(450); if (!alive(mv)) break;
        place(1, 1); await sleep(700); if (!alive(mv)) break;
        hand.classList.add("press"); await sleep(160); hand.classList.remove("press");
        board.querySelectorAll(".dot").forEach((s) => s.classList.remove("dot")); sq("1,1").classList.add("hl");
        n.style.transition = "transform .22s cubic-bezier(.3,.7,.4,1)"; n.style.transform = "translate(100%,100%)";
      }
      await sleep(1300); if (!alive(mv)) break;
      n.style.transition = "opacity .25s"; n.style.opacity = 0; await sleep(300);
    }
  })();
  const an = root.querySelector("#apAnimDemo");
  if (an) (async () => {
    const b = an.querySelector('[data-id="b"]'), p = an.querySelector('[data-id="p"]'), board = an.querySelector(".ap-demo");
    let there = false;
    while (alive(an)) {
      await sleep(1100); if (!alive(an)) break;
      const style = Settings.anim === "off" ? null : Settings.anim, ms = style ? ANIM_MS[style] : 0, ease = ANIM_EASE[style] || "cubic-bezier(.3,.7,.4,1)";
      board.classList.toggle("anim-arcade", style === "arcade"); board.style.setProperty("--ease", ease);
      board.querySelectorAll(".dsq").forEach((s) => s.classList.remove("hl"));
      board.querySelector(`[data-c="${there ? "2,0" : "0,2"}"]`).classList.add("hl");
      board.querySelector(`[data-c="${there ? "0,2" : "2,0"}"]`).classList.add("hl");
      b.style.transition = ms ? `transform ${ms}ms ${ease}` : "none";
      const from = there ? [2, 0] : [0, 2], to = there ? [0, 2] : [2, 0], takes = !there;      // going up the bishop takes the pawn
      if (takes) p.style.transition = p.style.opacity = "";
      if (takes && MoveFX.on(style)) p.style.opacity = 0;    // the effect draws the captured pawn itself
      else if (takes) { p.style.transition = `opacity ${ms}ms ease-in`; p.style.opacity = 0; }
      b.classList.toggle("arc", style === "arcade");
      there = !there; b.style.transform = there ? "translate(200%,0%)" : "translate(0%,200%)";
      MoveFX.play(board, { a: from, b: to, n: 3, ms, style, white: false, src: pieceSrc("b"), cap: takes ? { at: [2, 0], src: pieceSrc("P") } : null });
      setTimeout(() => b.classList.remove("arc"), ms + 30);
      if (!takes) setTimeout(() => { p.style.transition = "opacity .35s ease"; p.style.opacity = 1; }, ms + 250);    // the pawn comes back for the next round
    }
  })();
}

// ---- events (called from the settings click / change / input handlers in views.js); return true when handled
function apApplyLook(L) {
  Settings.theme = L.theme; Settings.pieces = hasSet(L.pieces) ? L.pieces : "classic"; Settings.bg = L.bg;
  if (L.bg.startsWith("custom:") && cachedCustomBgs && !cachedCustomBgs.includes(L.bg.slice(7))) Settings.bg = "none";
  if (L.theme.startsWith("custom:") && !customBoardKeys().includes(L.theme)) Settings.theme = "green";
  if (L.bg.startsWith("scene:") && cachedScenes && cachedScenes.length && !cachedScenes.includes(L.bg.slice(6))) Settings.bg = "none";
  preloadPieceSet(Settings.pieces); applySettings(); Board.refresh();
}
function apClick(e) {
  const tg = e.target.closest("[data-ap-tab]");
  if (tg) { apTab = tg.dataset.apTab; store.set("apTab", apTab); apCB = null; apPE = null; renderSettingsRight(); return true; }
  const cbo = e.target.closest("[data-ap-cb]");
  if (cbo) {                                               // "new" starts from the board in use; an id opens that board
    e.stopPropagation();
    const cb = (Settings.customBoards || []).find((b) => b.id === cbo.dataset.apCb), [l, d] = themeDef(Settings.theme);
    apCB = cb ? { id: cb.id, l: cb.l, d: cb.d, sel: "l" } : { id: null, l, d, sel: "l" };
    renderSettingsRight(); return true;
  }
  const cbd = e.target.closest("[data-ap-cb-del]");
  if (cbd) {
    const k = "custom:" + cbd.dataset.apCbDel;
    Settings.customBoards = (Settings.customBoards || []).filter((b) => b.id !== cbd.dataset.apCbDel);
    if (Settings.theme === k) Settings.theme = "green";
    (Settings.presets || []).forEach((p) => { if (p.theme === k) p.theme = "green"; });
    apCB = null; applySettings(); Board.refresh(); renderSettingsRight(); return true;
  }
  const cs = e.target.closest("[data-ap-cb-sq]");
  if (cs) { apCB.sel = cs.dataset.apCbSq; renderSettingsRight(); return true; }
  const pal = e.target.closest("[data-ap-cb-pal]");
  if (pal) { apCB[apCB.sel] = withAlpha(pal.dataset.apCbPal, hexAlpha(apCB[apCB.sel])); apSyncCB(true); return true; }
  if (e.target.closest("[data-ap-cb-cancel]")) { apCB = null; renderSettingsRight(); return true; }
  if (e.target.closest("[data-ap-cb-save]")) {
    const list = (Settings.customBoards || []).slice(), id = apCB.id || Date.now().toString(36), i = list.findIndex((b) => b.id === id);
    if (i >= 0) list[i] = { id, l: apCB.l, d: apCB.d }; else list.push({ id, l: apCB.l, d: apCB.d });
    Settings.customBoards = list; Settings.theme = "custom:" + id; apCB = null;
    applySettings(); Board.refresh(); renderSettingsRight(); return true;
  }
  const pr = e.target.closest("[data-ap-preset]");
  if (pr) { const p = findPreset(pr.dataset.apPreset); if (p) { apApplyLook(p); renderSettingsRight(); } return true; }
  const pe = e.target.closest("[data-ap-pe-edit]");
  if (pe) {
    e.stopPropagation();
    const p = findPreset(pe.dataset.apPeEdit); if (!p) return true;
    apPE = p.builtin ? { id: null, name: presetName(p) + " · " + t("ap.custom"), theme: p.theme, pieces: hasSet(p.pieces) ? p.pieces : "classic", bg: p.bg }
      : { id: p.id, name: p.name, theme: p.theme, pieces: p.pieces, bg: p.bg };
    renderSettingsRight(); return true;
  }
  if (e.target.closest("[data-ap-pe-new]")) {
    apPE = { id: null, name: t("ap.pe.new_name") + " " + ((Settings.presets || []).length + 1), theme: Settings.theme, pieces: Settings.pieces, bg: Settings.bg || "none" };
    renderSettingsRight(); return true;
  }
  if (e.target.closest("[data-ap-pe-cancel]")) { apPE = null; renderSettingsRight(); return true; }
  const pd = e.target.closest("[data-ap-pe-del]");
  if (pd) {
    e.stopPropagation();
    Settings.presets = (Settings.presets || []).filter((p) => p.id !== pd.dataset.apPeDel);
    if (apPE && apPE.id === pd.dataset.apPeDel) apPE = null;
    store.set("settings", Settings); renderSettingsRight(); return true;
  }
  if (e.target.closest("[data-ap-pe-save]")) {
    const name = (apPE.name || "").trim() || t("ap.pe.new_name");
    const item = { id: apPE.id || Date.now().toString(36), name, theme: apPE.theme, pieces: apPE.pieces, bg: apPE.bg };
    const list = (Settings.presets || []).slice(), i = list.findIndex((p) => p.id === item.id);
    if (i >= 0) list[i] = item; else list.push(item);
    Settings.presets = list; apPE = null;
    apApplyLook(item); renderSettingsRight(); toast(t("ap.pe.saved", { n: esc(name) })); return true;
  }
  const an = e.target.closest("[data-ap-anim]");
  if (an) { Settings.anim = an.dataset.apAnim; Settings.animLast = Settings.anim; applySettings(); renderSettingsRight(); return true; }
  if (e.target.closest("[data-ap-fx-preview]")) {
    const host = document.querySelector("#apFxDemo .ap-demo");
    if (host) { Effects.celebrate(host, Settings.celebration === "none" ? "confetti" : Settings.celebration); Effects.pulseWin(host); }
    return true;
  }
  return false;
}
function findPreset(key) {
  const [kind, id] = [key.slice(0, 1), key.slice(2)];
  return allPresets().find((p) => (kind === "b") === !!p.builtin && p.id === id) || null;
}
function apSyncCB(fromPalette) {                          // custom-board colour changed: update the two swatches, inputs and preview in place
  document.querySelectorAll("[data-ap-cb-sq]").forEach((b) => { const k = b.dataset.apCbSq; b.querySelector("i").style.background = swatchBg(apCB[k]); b.querySelector("code").textContent = apCB[k]; });
  const cur = apCB[apCB.sel], col = document.querySelector("[data-ap-cb-color]"), hex = document.querySelector("[data-ap-cb-hex]");
  if (col) col.value = hexRGB(cur); if (hex && (fromPalette || document.activeElement !== hex)) hex.value = cur;
  const al = document.querySelector("[data-ap-cb-alpha]"), pct = document.querySelector("[data-ap-cb-pct]"), a = Math.round(hexAlpha(cur) * 100);
  if (al) { al.style.setProperty("--a-col", hexRGB(cur)); if (document.activeElement !== al) al.value = a; }
  if (pct) pct.textContent = a + "%";
  apRefreshPreview();
}
function apInput(e) {
  const d = e.target.dataset || {};
  if (d.apCbColor) { apCB[apCB.sel] = withAlpha(e.target.value, hexAlpha(apCB[apCB.sel])); apSyncCB(false); return true; }
  if (d.apCbAlpha) { apCB[apCB.sel] = withAlpha(apCB[apCB.sel], +e.target.value / 100); apSyncCB(false); return true; }
  if (d.apCbHex) {                                          // #rgb / #rrggbb keep the current opacity, #rgba / #rrggbbaa set it
    const v = e.target.value.trim(), m = v.match(/^#?([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
    if (m) {
      let h = m[1].toLowerCase(); if (h.length <= 4) h = h.split("").map((c) => c + c).join("");
      apCB[apCB.sel] = h.length === 8 ? withAlpha("#" + h.slice(0, 6), parseInt(h.slice(6), 16) / 255) : withAlpha("#" + h, hexAlpha(apCB[apCB.sel]));
      apSyncCB(false);
    }
    return true;
  }
  if (d.apPeName) { apPE.name = e.target.value; return true; }
  return false;
}
function apChange(e) {
  const d = e.target.dataset || {};
  if (d.apPeField) { apPE[d.apPeField] = e.target.value; apRefreshPreview(); return true; }
  if (d.apMove) { Settings.moveMethod = e.target.value; store.set("settings", Settings); renderSettingsRight(); return true; }
  if (d.apCelebrate) { Settings.celebration = e.target.value; store.set("settings", Settings); return true; }
  if (d.apAnimOn) {
    if (e.target.checked) Settings.anim = Settings.animLast || "normal"; else { if (Settings.anim !== "off") Settings.animLast = Settings.anim; Settings.anim = "off"; }
    applySettings(); renderSettingsRight(); return true;
  }
  return false;
}

// ================================================================== board effects: win celebrations and the game-result animation
const Effects = (() => {
  const COLORS = ["#81b64c", "#f7c948", "#ef5350", "#42a5f5", "#ab47bc", "#ffffff", "#ff8a65"];
  function canvasOn(host) {
    host.querySelectorAll(".fx-canvas").forEach((c) => c.remove());
    const c = document.createElement("canvas"), r = host.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    c.className = "fx-canvas"; c.width = Math.max(1, r.width * dpr); c.height = Math.max(1, r.height * dpr);
    host.appendChild(c);
    const g = c.getContext("2d"); g.scale(dpr, dpr);
    return { c, g, w: r.width, h: r.height };
  }
  function star(g, x, y, R) {
    g.beginPath();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? R * 0.45 : R; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    g.closePath(); g.fill();
  }
  function celebrate(host, kind) {
    if (!host || !kind || kind === "none") return;
    const { c, g, w, h } = canvasOn(host), parts = [], T = 2600, t0 = performance.now();
    const rnd = (a, b) => a + Math.random() * (b - a), col = () => COLORS[Math.floor(Math.random() * COLORS.length)];
    if (kind === "confetti") for (let i = 0; i < 150; i++) parts.push({ x: rnd(0, w), y: rnd(-h * 0.6, -10), vx: rnd(-0.6, 0.6), vy: rnd(1.2, 3.2), r: rnd(0, 6.28), vr: rnd(-0.2, 0.2), s: rnd(5, 9), c: col() });
    if (kind === "stars") for (let i = 0; i < 46; i++) parts.push({ x: rnd(0.08, 0.92) * w, y: rnd(0.15, 1) * h, vy: rnd(-1.6, -0.6), s: rnd(5, 12), d: rnd(0, 900), c: Math.random() < 0.7 ? "#f7c948" : "#ffffff" });
    if (kind === "fireworks") for (let b = 0; b < 5; b++) {
      const cx = rnd(0.2, 0.8) * w, cy = rnd(0.18, 0.55) * h, cc = col(), d = b * 380;
      for (let i = 0; i < 46; i++) { const a = (i / 46) * 6.283, v = rnd(1.6, 3.4); parts.push({ x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v, d, c: cc, s: rnd(1.6, 2.8) }); }
    }
    function frame(now) {
      const el = now - t0; if (!c.isConnected) return;
      g.clearRect(0, 0, w, h);
      for (const p of parts) {
        if (kind === "confetti") {
          p.x += p.vx; p.y += p.vy; p.vy += 0.035; p.r += p.vr;
          g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.globalAlpha = Math.min(1, (T - el) / 500); g.fillStyle = p.c; g.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); g.restore();
        } else if (kind === "stars") {
          const k = (el - p.d) / 1500; if (k < 0) continue;
          p.y += p.vy; g.globalAlpha = Math.max(0, Math.sin(Math.min(1, k) * Math.PI)); g.fillStyle = p.c; star(g, p.x, p.y, p.s * (0.6 + 0.4 * Math.sin(k * 9)));
        } else {
          const k = el - p.d; if (k < 0) continue;
          p.x += p.vx; p.y += p.vy; p.vx *= 0.975; p.vy = p.vy * 0.975 + 0.035;
          g.globalAlpha = Math.max(0, 1 - k / 1300); g.fillStyle = p.c; g.beginPath(); g.arc(p.x, p.y, p.s, 0, 6.283); g.fill();
        }
      }
      g.globalAlpha = 1;
      if (el < T + 400) requestAnimationFrame(frame); else c.remove();
    }
    requestAnimationFrame(frame);
  }
  function pulseWin(host) { host.classList.remove("fx-win"); void host.offsetWidth; host.classList.add("fx-win"); setTimeout(() => host.classList.remove("fx-win"), 1600); }
  // end of a game against a bot: the winner's king glows, the loser's king tips over; a draw puts a soft ring on both kings
  function gameEnd(result, myWhite, pos) {
    const b = $("board"); if (!b || !pos) return;
    const won = result !== "1/2-1/2" && (result === "1-0") === myWhite;
    if (Settings.resultAnim !== false) {
      b.querySelectorAll(".fx-ring").forEach((n) => n.remove());
      const ring = (white, cls) => {
        const i = pos.king(white); if (i < 0) return;
        const f = i & 7, r = i >> 3, [x, y] = Board.flip ? [7 - f, 7 - r] : [f, r];
        const n = document.createElement("div"); n.className = "fx-ring " + cls; n.style.left = x * 12.5 + "%"; n.style.top = y * 12.5 + "%";
        b.appendChild(n); setTimeout(() => n.remove(), 4200);
        const pc = b.querySelector(`.pc[data-sq="${Chess.name(i)}"]`);
        if (pc && cls === "lose") {        // the rotation goes after the square's translate(), so the king tips over on its own square
          pc.classList.add("fx-fall"); pc.style.transform = `translate(${x * 100}%,${y * 100}%) rotate(80deg)`;
        }
      };
      if (result === "1/2-1/2") { ring(true, "draw"); ring(false, "draw"); }
      else { const whiteWon = result === "1-0"; ring(whiteWon, "win"); ring(!whiteWon, "lose"); }
    }
    if (won && Settings.celebration && Settings.celebration !== "none") celebrate(b, Settings.celebration);
  }
  return { celebrate, pulseWin, gameEnd };
})();

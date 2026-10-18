"""Light mode for Multichess (Settings > Interface > Use dark mode = off), generated from ui/styles.css at build time.

The dark theme is mostly CSS variables; light mode redefines them. Colours written directly in rules are handled here: every
neutral (grey-ish) colour in a colour property gets its lightness flipped, under `body.light`, so dark panels become light ones
and light text becomes dark. Saturated colours (green buttons, red blunders, ...) stay. The board, pieces, photos and other
parts that must look the same in both themes are left out.
"""
import colorsys
import re

LIGHT_VARS = """
body.light {
  --bg: #f1efea; --panel: #ffffff; --panel-2: #f6f5f2; --raise: #e9e7e2; --raise-2: #dedbd5; --line: #dcd9d3;
  --text: #262421; --muted: #66625c; --dim: #8b8781; color-scheme: light;
}
body.light.has-bg {
  --panel: rgb(255 255 255 / var(--ui-a, 1)); --panel-2: rgb(246 245 242 / var(--ui-a, 1)); --raise: rgb(233 231 226 / var(--ui-a, 1));
}
"""
# parts that look the same in both themes: the board and everything drawn on it, pieces, previews, photos, colour swatches
KEEP = re.compile(r"\.board|\.sq\b|\.sqs|\.pc\b|\.pcs|\.co\b|\.mbadge|\.burst|\.promo|\.po\b|\.clock|\.ev(bar|W|L)?\b|#ev|\.arrows|\.uarrows|"
                  r"\.ap-(psq|pco|ppc|blind|demo|bt|pr-mini|pr-prev|bgrow|hand|cb-sq i|cb-pal|check|pr-ed|pr-x|bt-pen)|\.dsq|\.dpc|\.fx-|\.xfade|"
                  r"\.bg-layer|\.bg-old|\.bgsw|\.thcard \.mini|\.set-pc-prev|\.set-pc-img|\.set-pc-del|\.btn\.green|\.mini\b|\.fig\b|\.pav\b|\.um\b|\.tint\b")
COLOR_PROPS = re.compile(r"^(color|background|background-color|border(-(top|right|bottom|left))?(-color)?|outline(-color)?|fill|stroke|"
                         r"text-decoration-color|caret-color|column-rule-color|scrollbar-color)$")
COLOR_RE = re.compile(r"#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b|rgba?\(([^()]|\([^()]*\))*\)")


def parse(token):
    """(r, g, b) in 0..1 and the alpha text (None = opaque, kept verbatim), or None if it is not a plain colour."""
    if token.startswith("#"):
        h = token[1:]
        if len(h) == 3:
            h = "".join(c * 2 for c in h)
        return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)), None
    inner = token[token.index("(") + 1:-1]
    alpha = None
    if "/" in inner:
        inner, alpha = inner.split("/", 1)
        alpha = alpha.strip()
    parts = [p for p in re.split(r"[\s,]+", inner.strip()) if p]
    if len(parts) == 4:
        alpha = parts[3]
    try:
        return tuple(float(p) / 255 for p in parts[:3]), alpha
    except ValueError:
        return None


def flip(token, kind="bg"):
    """The light-mode version of a neutral colour, or None when it should stay: saturated colours, and colours that already
    suit a light page (light backgrounds and borders, dark text: white cards with dark text look the same in both themes)."""
    got = parse(token)
    if not got:
        return None
    (r, g, b), alpha = got
    h, l, s = colorsys.rgb_to_hls(r, g, b)
    if s > 0.22 and 0.08 < l < 0.92:
        return None                                   # a real colour (green, red, blue ...): same in both themes
    if (kind == "text" and l <= 0.5) or (kind == "bg" and l >= 0.5 and alpha is None):
        return None
    if alpha is not None and r == g == b and r in (0.0, 1.0):
        # translucent black / white overlays: white tints on dark become dark tints on light; black shadows stay
        return None if r == 0.0 else f"rgba(0, 0, 0, {alpha})"
    nl = min(1.0, max(0.0, 1.12 - l))
    nr, ng, nb = colorsys.hls_to_rgb(h, nl, min(s, 0.12))
    hexed = "#%02x%02x%02x" % tuple(round(v * 255) for v in (nr, ng, nb))
    if alpha is not None:
        return "rgb(%d %d %d / %s)" % (round(nr * 255), round(ng * 255), round(nb * 255), alpha)
    return hexed


def convert_rule(selectors, body):
    sels = [s.strip() for s in selectors.split(",") if s.strip()]
    if not sels or any(KEEP.search(s) for s in sels) or any(s.startswith("@") or s in ("from", "to") or s.endswith("%") for s in sels):
        return ""
    decls = [d for d in body.split(";") if ":" in d]
    # a rule that sets a background we do not change (saturated, a dark overlay) keeps its light text, or it would vanish
    keep_text = False
    for d in decls:
        prop, val = d.split(":", 1)
        if prop.strip() in ("background", "background-color") and COLOR_RE.search(val):
            if any(flip(m.group(0)) is None and (parse(m.group(0)) or ((0, 0, 0), None))[1] is not None for m in COLOR_RE.finditer(val)) or \
               any(flip(m.group(0)) is None and colorsys.rgb_to_hls(*(parse(m.group(0)) or ((0, 0, 0), None))[0])[2] > 0.22 for m in COLOR_RE.finditer(val)):
                keep_text = True                      # saturated or translucent background stays, so its text stays too
    out = []
    for d in decls:
        prop, val = d.split(":", 1)
        prop = prop.strip()
        if prop.startswith("--") or not COLOR_PROPS.match(prop) or "url(" in val:
            continue
        if keep_text and prop in ("color", "fill", "stroke"):
            continue
        kind = "text" if prop in ("color", "fill", "stroke", "caret-color") else "bg"
        new = COLOR_RE.sub(lambda m: flip(m.group(0), kind) or m.group(0), val)
        if new != val:
            out.append(f"{prop}:{new.strip()}")
    if not out:
        return ""
    def scoped(s):                                # :where() adds no specificity: the light rule ties with the original and wins by order,
        if s in (":root", "html", "body"):        # while a more specific original (e.g. a :checked state) still wins over it
            return "body:where(.light)"
        if s.startswith("body"):
            return "body:where(.light)" + s[4:]
        return ":where(body.light) " + s
    return ", ".join(scoped(s) for s in sels) + " { " + "; ".join(out) + " }\n"


def convert(css):
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    out, i, n = [], 0, len(css)
    while i < n:
        j = css.find("{", i)
        if j < 0:
            break
        head = css[i:j].strip()
        depth, k = 1, j + 1                           # find the matching close brace
        while k < n and depth:
            depth += {"{": 1, "}": -1}.get(css[k], 0)
            k += 1
        inner = css[j + 1:k - 1]
        if head.startswith("@media") or head.startswith("@supports"):
            sub = convert(inner)
            if sub.strip():
                out.append(f"{head} {{\n{sub}}}\n")
        elif not head.startswith("@"):
            out.append(convert_rule(head, inner))
        i = k
    return "".join(out)


def light_css(css):
    return "\n/* ---- light mode (generated by lightmode.py) ---- */\n" + LIGHT_VARS + convert(css)


if __name__ == "__main__":
    import os
    here = os.path.dirname(os.path.abspath(__file__))
    print(light_css(open(os.path.join(here, "ui", "styles.css"), encoding="utf-8").read()))

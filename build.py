#!/usr/bin/env python3
"""Assemble review.html from ui/ (shell, css, js), rules.js, the piece images and the translations."""
import base64
import json
import os
import re

import chess.svg

HERE = os.path.dirname(os.path.abspath(__file__))
JS_ORDER = ["core.js", "motion.js", "sound.js", "board.js", "net.js", "review.js", "practice.js", "puzzles.js", "srs.js", "play.js", "insights2.js", "appearance.js", "sidebar.js", "views.js"]


def read(*p):
    with open(os.path.join(HERE, *p), encoding="utf-8") as f:
        return f.read()


def pieces():
    out = {}
    for sym, g in chess.svg.PIECES.items():
        svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 45 45">{g}</svg>'
        out[sym] = "data:image/svg+xml;base64," + base64.b64encode(svg.encode()).decode()
    return out


def icons():
    """ui/icons.json: the inside of every line icon (24 x 24). The shell names them as {{ic:name}}, the scripts as li("name")."""
    return json.loads(read("ui", "icons.json"))


def logo():
    with open(os.path.join(HERE, "assets", "logo-ui.png"), "rb") as f:
        return "data:image/png;base64," + base64.b64encode(f.read()).decode()


def translations(mobile=False):
    """mobile: i18n/mobile/<lang>.json replaces the few texts that say "computer" where the phone build means the phone."""
    coach = json.loads(read("i18n", "coach_en.json"))
    langs = {}
    for f in sorted(os.listdir(os.path.join(HERE, "i18n"))):
        if f.endswith(".json") and f != "coach_en.json" and not f.startswith("coach_"):
            code = f[:-5]
            data = json.loads(read("i18n", f))
            extra = os.path.join(HERE, "i18n", f"coach_{code}.json")
            if os.path.exists(extra):
                data = {**json.loads(read("i18n", f"coach_{code}.json")), **data}
            if mobile and os.path.exists(os.path.join(HERE, "i18n", "mobile", f)):
                data.update(json.loads(read("i18n", "mobile", f)))
            langs[code] = data
    langs["en"] = {**coach, **langs.get("en", {})}
    return {c: langs[c] for c in LANGS + sorted(set(langs) - set(LANGS)) if c in langs}


# every language picker shows them in this order, the same in all three Multi apps
LANGS = ["uz", "ru", "en", "fr", "de", "zh", "ar", "es"]

MOBILE_JS = ["store.js", "engine.js", "pgn.js", "openings.js", "chesscom.js", "analysis.js", "backend.js"]


def main(mobile=False, out=None, phone_ui=False):
    """mobile: the phone build. The server's work is done inside the page (mobile/*.js, placed right after net.js).
    The phone build also gets the phone layout (mobile/mobile.css, mobile/ui.js). phone_ui alone puts that layout on the
    desktop page, so it can be tried in a browser against trainer.py (python build.py --phone-ui --out=...)."""
    phone_ui = phone_ui or mobile
    files = [("ui", f) for f in JS_ORDER]
    if mobile:
        at = JS_ORDER.index("net.js") + 1
        files[at:at] = [("mobile", f) for f in MOBILE_JS]
    if phone_ui:
        files.append(("mobile", "ui.js"))
    js = "\n".join(read(*f) for f in files)
    if mobile:
        js = js.replace("/*__COACH_EN__*/null", read("i18n", "coach_en.json").strip())
    js = js.replace("/*__PIECES__*/null", json.dumps(pieces())).replace("/*__IC__*/null", json.dumps(icons())).replace("/*__I18N__*/null", json.dumps(translations(phone_ui), ensure_ascii=False))
    shapes = icons()
    html = re.sub(r"\{\{ic:(\w+)\}\}", lambda m: f'<svg class="i" viewBox="0 0 24 24">{shapes[m.group(1)]}</svg>', read("ui", "shell.html"))
    html = html.replace("/*__LOGO__*/", logo())
    css = read("ui", "styles.css")
    if phone_ui:
        css += read("mobile", "mobile.css")
    html = html.replace("/*__CSS__*/", css).replace("/*__RULES__*/", read("rules.js").replace("</", "<\\/"))
    html = html.replace("/*__JS__*/", js.replace("</script", "<\\/script"))
    out = out or os.path.join(HERE, "review.html")
    with open(out, "w", encoding="utf-8") as f:
        f.write(html)
    print(f"wrote {os.path.relpath(out, HERE)} ({len(html) // 1024} KB, languages: {', '.join(translations())})")


if __name__ == "__main__":
    import sys
    main(mobile="--mobile" in sys.argv, out=next((a.split("=", 1)[1] for a in sys.argv if a.startswith("--out=")), None),
         phone_ui="--phone-ui" in sys.argv)

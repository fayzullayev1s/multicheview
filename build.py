#!/usr/bin/env python3
"""Assemble review.html from ui/ (shell, css, js), rules.js, the piece images and the translations."""
import base64
import json
import os

import chess.svg

from lightmode import light_css

HERE = os.path.dirname(os.path.abspath(__file__))
JS_ORDER = ["core.js", "sound.js", "board.js", "net.js", "review.js", "practice.js", "puzzles.js", "srs.js", "play.js", "insights2.js", "appearance.js", "sidebar.js", "views.js"]


def read(*p):
    with open(os.path.join(HERE, *p), encoding="utf-8") as f:
        return f.read()


def pieces():
    out = {}
    for sym, g in chess.svg.PIECES.items():
        svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 45 45">{g}</svg>'
        out[sym] = "data:image/svg+xml;base64," + base64.b64encode(svg.encode()).decode()
    return out


def translations():
    coach = json.loads(read("i18n", "coach_en.json"))
    langs = {}
    for f in sorted(os.listdir(os.path.join(HERE, "i18n"))):
        if f.endswith(".json") and f != "coach_en.json" and not f.startswith("coach_"):
            code = f[:-5]
            data = json.loads(read("i18n", f))
            extra = os.path.join(HERE, "i18n", f"coach_{code}.json")
            if os.path.exists(extra):
                data = {**json.loads(read("i18n", f"coach_{code}.json")), **data}
            langs[code] = data
    langs["en"] = {**coach, **langs.get("en", {})}
    return langs


def main():
    js = "\n".join(read("ui", f) for f in JS_ORDER)
    js = js.replace("/*__PIECES__*/null", json.dumps(pieces())).replace("/*__I18N__*/null", json.dumps(translations(), ensure_ascii=False))
    html = read("ui", "shell.html")
    css = read("ui", "styles.css")
    html = html.replace("/*__CSS__*/", css + light_css(css)).replace("/*__RULES__*/", read("rules.js").replace("</", "<\\/"))
    html = html.replace("/*__JS__*/", js.replace("</script", "<\\/script"))
    with open(os.path.join(HERE, "review.html"), "w", encoding="utf-8") as f:
        f.write(html)
    print(f"wrote review.html ({len(html) // 1024} KB, languages: {', '.join(sorted(translations()))})")


if __name__ == "__main__":
    main()

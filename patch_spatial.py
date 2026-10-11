"""Spatial bishop: the original has a second, split tip on the mitre. Make it a single tip (the + stays).
Reads the downloaded pieces/spatial/{w,b}B.svg and writes patched copies to pieces_overrides/spatial/ and pieces/spatial/."""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "pieces", "spatial")
DST = os.path.join(HERE, "pieces_overrides", "spatial")

SECOND_TIP = "m117.425 22.286C575.5 91.664 592.86 67.063 566.311 72.27c-41.908 8.218-42.1 28.81-23.868 63.056"
NOTCH_OLD = "-35.766-79.43-81.727-137.527-102.858-177.219-14.312 18.904-31.601 41.544-49.511 66.725-28.129-35.541-52.968-65.296-67.914-89.012z"
NOTCH_NEW = "C600 230 520 140 452 98L425.018 113.04z"       # one smooth right edge up to the single tip
BACK_OLD = "M566.31 72.27c53.134-10.42-69.586 98.53-142.088 240.803C635.197 333.98 576.496 606.13 610.414 673.437c51.72-90.89 90.848-236.611 34.888-360.892C578.678 164.583 475.829 90.015 566.31 72.27"
BACK_NEW = "M470 100C450 165 434 240 424.222 313.073C635.197 333.98 576.496 606.13 610.414 673.437c51.72-90.89 90.848-236.611 34.888-360.892C615 240 540 150 470 100"


def patch(svg):
    for old, new in ((SECOND_TIP, ""), (NOTCH_OLD, NOTCH_NEW), (BACK_OLD, BACK_NEW)):
        if old not in svg:
            sys.exit("patch target not found: " + old[:40])
        svg = svg.replace(old, new, 1)
    return svg


os.makedirs(DST, exist_ok=True)
for name in ("wB.svg", "bB.svg"):
    with open(os.path.join(SRC, name), encoding="utf-8") as f:
        src = f.read()
    out = patch(src) if SECOND_TIP in src else src
    for d in (DST, SRC):
        with open(os.path.join(d, name), "w", encoding="utf-8") as f:
            f.write(out)
print("patched")

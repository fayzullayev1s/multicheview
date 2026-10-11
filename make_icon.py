#!/usr/bin/env python3
"""Draw the app icon (a white knight on a green tile) and write assets/icon.png, icon.ico and (on macOS) icon.icns.

Run once on a Mac with Pillow installed; the results are committed so the other platforms don't need to redraw it.
"""
import os
import subprocess
import sys

from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "assets")
FONTS = ["/System/Library/Fonts/Apple Symbols.ttf", "/System/Library/Fonts/Supplemental/Arial Unicode.ttf",
         "C:/Windows/Fonts/seguisym.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"]


def draw(size=1024):
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    r = int(size * 0.225)
    d.rounded_rectangle((0, 0, size - 1, size - 1), r, fill=(129, 182, 76, 255))
    d.rounded_rectangle((0, int(size * 0.5), size - 1, size - 1), r, fill=(106, 154, 60, 255))     # a darker lower half
    d.rectangle((0, int(size * 0.5), size - 1, int(size * 0.7)), fill=(106, 154, 60, 255))
    d.rounded_rectangle((0, 0, size - 1, size - 1), r, outline=(0, 0, 0, 0))
    font = next((ImageFont.truetype(f, int(size * 0.74)) for f in FONTS if os.path.exists(f)), None)
    if font is None:
        sys.exit("no font with chess symbols found")
    glyph = "\u265e"                                                                                # black knight, drawn white
    bbox = d.textbbox((0, 0), glyph, font=font)
    x = (size - (bbox[2] - bbox[0])) / 2 - bbox[0]
    y = (size - (bbox[3] - bbox[1])) / 2 - bbox[1] - size * 0.02
    d.text((x + size * 0.012, y + size * 0.016), glyph, font=font, fill=(0, 0, 0, 70))               # soft shadow
    d.text((x, y), glyph, font=font, fill=(255, 255, 255, 255))
    return img


def main():
    os.makedirs(OUT, exist_ok=True)
    img = draw()
    img.save(os.path.join(OUT, "icon.png"))
    img.save(os.path.join(OUT, "icon.ico"), sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
    if sys.platform == "darwin":
        iconset = os.path.join(OUT, "icon.iconset")
        os.makedirs(iconset, exist_ok=True)
        for s in (16, 32, 64, 128, 256, 512):
            img.resize((s, s), Image.LANCZOS).save(os.path.join(iconset, f"icon_{s}x{s}.png"))
            img.resize((s * 2, s * 2), Image.LANCZOS).save(os.path.join(iconset, f"icon_{s}x{s}@2x.png"))
        subprocess.check_call(["iconutil", "-c", "icns", iconset, "-o", os.path.join(OUT, "icon.icns")])
        for f in os.listdir(iconset):
            os.remove(os.path.join(iconset, f))
        os.rmdir(iconset)
    print("icons written to", OUT)


if __name__ == "__main__":
    main()

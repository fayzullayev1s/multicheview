#!/usr/bin/env python3
"""Draw the app icon (a white knight on the grey-to-black tile of the "Multi" apps): assets/icon.png, icon.ico, icon.icns (on macOS),
the releases page's release_repo/icon.png and the Android launcher icons.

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


# The background shared by all "Multi" apps: grey at the top to almost black at the bottom, with a thin light line inside the edge.
STOPS = [(0.0, (0x5A, 0x5A, 0x60)), (0.55, (0x24, 0x24, 0x27)), (1.0, (0x07, 0x07, 0x08))]


def shade(t):
    for (a, ca), (b, cb) in zip(STOPS, STOPS[1:]):
        if t <= b:
            return tuple(round(x + (y - x) * (t - a) / (b - a)) for x, y in zip(ca, cb)) + (255,)
    return STOPS[-1][1] + (255,)


def draw(out=1024):
    size = out * 2                                                                                  # drawn at 2x, scaled down for smooth edges
    r = int(size * 0.225)
    tile = Image.new("RGBA", (size, size))
    d = ImageDraw.Draw(tile)
    for y in range(size):
        d.line((0, y, size, y), fill=shade(y / (size - 1)))
    rim = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    ImageDraw.Draw(rim).rounded_rectangle((0, 0, size - 1, size - 1), r, outline=(255, 255, 255, 26), width=max(1, round(size * 0.008)))
    tile = Image.alpha_composite(tile, rim)
    font = next((ImageFont.truetype(f, int(size * 0.74)) for f in FONTS if os.path.exists(f)), None)
    if font is None:
        sys.exit("no font with chess symbols found")
    glyph = "\u265e"                                                                                # black knight, drawn white
    d = ImageDraw.Draw(tile)
    bbox = d.textbbox((0, 0), glyph, font=font)
    x = (size - (bbox[2] - bbox[0])) / 2 - bbox[0]
    y = (size - (bbox[3] - bbox[1])) / 2 - bbox[1] - size * 0.02
    d.text((x, y), glyph, font=font, fill=(255, 255, 255, 255))
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, size - 1, size - 1), r, fill=255)
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    img.paste(tile, (0, 0), mask)
    return img.resize((out, out), Image.LANCZOS)


def main():
    os.makedirs(OUT, exist_ok=True)
    img = draw()
    img.save(os.path.join(OUT, "icon.png"))
    img.save(os.path.join(HERE, "release_repo", "icon.png"))
    for dpi, px in (("mdpi", 48), ("hdpi", 72), ("xhdpi", 96), ("xxhdpi", 144), ("xxxhdpi", 192)):
        img.resize((px, px), Image.LANCZOS).save(os.path.join(HERE, "android", "app", "src", "main", "res", "mipmap-" + dpi, "ic_launcher.png"))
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

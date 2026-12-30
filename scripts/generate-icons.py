"""LifeVoyage app icon generator.

Master artwork: scripts/icon/lifevoyage.svg (golden sailboat inside a compass
ring that turns into a wave, heading for the star). This script renders it with
headless Edge/Chrome and writes every size the web app and Android use:
web icon, launcher icons (LifeVoyage + Northstar Dev), adaptive foregrounds
and the splash screens.

Usage:  python scripts/generate-icons.py
"""
import glob
import os
import re
import subprocess
import tempfile

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MASTER = os.path.join(ROOT, "scripts/icon/lifevoyage.svg")
NIGHT = (20, 41, 95)  # keep in sync with res/values/ic_launcher_background.xml
ORANGE = (249, 115, 22)
BROWSERS = [
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
]
DPI = [("mdpi", 48, 108), ("hdpi", 72, 162), ("xhdpi", 96, 216), ("xxhdpi", 144, 324), ("xxxhdpi", 192, 432)]


def render(svg, px=2048):
    browser = next(b for b in BROWSERS if os.path.exists(b))
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        page, out = os.path.join(tmp, "i.html"), os.path.join(tmp, "o.png")
        svg = svg.replace("<svg ", f'<svg width="{px}" height="{px}" style="display:block" ', 1)
        with open(page, "w", encoding="utf-8") as f:
            f.write(f'<body style="margin:0">{svg}')
        subprocess.run(
            [browser, "--headless=new", "--disable-gpu", f"--user-data-dir={tmp}/p", "--hide-scrollbars",
             "--force-device-scale-factor=1", "--default-background-color=00000000",
             f"--window-size={px},{px}", f"--screenshot={out}", "file:///" + page.replace("\\", "/")],
            check=True, capture_output=True, timeout=60)
        return Image.open(out).convert("RGBA").copy()


def fit(img, size):
    return img.resize((size, size), Image.LANCZOS)


def rounded(img):
    mask = Image.new("L", img.size, 0)
    ImageDraw.Draw(mask).ellipse([0, 0, img.width - 1, img.height - 1], fill=255)
    out = img.copy()
    out.putalpha(mask)
    return out


def centred(motif, w, h, side):
    layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    m = fit(motif, side)
    layer.paste(m, ((w - side) // 2, (h - side) // 2), m)
    return layer


def dev_badge(img, scale=1.0):
    """Orange DEV label so the test app can't be mistaken for the real one."""
    s = img.width
    out = img.copy()
    d = ImageDraw.Draw(out)
    x0, x1 = (0.5 - 0.3 * scale) * s, (0.5 + 0.3 * scale) * s
    y0, y1 = (0.5 + 0.17 * scale) * s, (0.5 + 0.35 * scale) * s
    d.rounded_rectangle([x0, y0, x1, y1], radius=0.05 * s * scale, fill=ORANGE)
    font = ImageFont.truetype("arialbd.ttf", int(0.14 * s * scale))
    d.text(((x0 + x1) / 2, (y0 + y1) / 2), "DEV", font=font, fill="white", anchor="mm")
    return out


def main():
    svg = open(MASTER, encoding="utf-8").read()
    full = render(svg)
    motif = render(re.sub(r'<rect width="512" height="512"[^>]*/>', "", svg))
    assert motif.getpixel((0, 0))[3] == 0, "motif must be transparent"

    fit(full, 1024).convert("RGB").save(os.path.join(ROOT, "public/icons/icon-512.png"), optimize=True)

    # Adaptive icons are cropped to the inner ~66 %, so the motif is scaled down.
    fg = centred(motif, 2048, 2048, round(2048 * 0.8))
    for flavor, f, g in [("main", full, fg), ("dev", dev_badge(full), dev_badge(fg, 0.8))]:
        for dpi, legacy, size in DPI:
            d = os.path.join(ROOT, f"android/app/src/{flavor}/res/mipmap-{dpi}")
            fit(f, legacy).save(os.path.join(d, "ic_launcher.png"))
            fit(rounded(f), legacy).save(os.path.join(d, "ic_launcher_round.png"))
            fit(g, size).save(os.path.join(d, "ic_launcher_foreground.png"))

    for path in glob.glob(os.path.join(ROOT, "android/app/src/main/res/drawable*/splash.png")):
        w, h = Image.open(path).size
        bg = Image.new("RGBA", (w, h), NIGHT + (255,))
        Image.alpha_composite(bg, centred(motif, w, h, round(min(w, h) * 0.6))).convert("RGB").save(path, optimize=True)
    print("icons written")


if __name__ == "__main__":
    main()

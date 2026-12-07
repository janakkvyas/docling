"""Icons for the iPhone app and the web app, from the same geometry as the Android launcher icon.

usage: python3 tools/make_app_icons.py

Writes into web/icons/ (android/tools/make_icon.py holds the drawing; this only renders it at other sizes):

  app-icon-1024.png        full-bleed square, no transparency: the iOS app icon (ios/ copies it)
  apple-touch-icon.png     180 px, the same square: the icon of the web app on an iPhone home screen
  icon-192.png, icon-512.png            rounded, transparent corners: web app manifest, purpose "any"
  icon-maskable-512.png    full-bleed square: web app manifest, purpose "maskable" (the lotus lies inside the
                           central 80 % that every mask keeps)
"""

from __future__ import annotations

import importlib.util
import sys
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "web" / "icons"


def launcher():
    spec = importlib.util.spec_from_file_location("make_icon", ROOT / "android" / "tools" / "make_icon.py")
    module = importlib.util.module_from_spec(spec)
    sys.modules["make_icon"] = module
    spec.loader.exec_module(module)
    return module


def square(icon, px: int, oversample: int = 2) -> Image.Image:
    """Background and lotus over the central 72 of the 108 dp canvas, as a launcher shows an adaptive icon."""
    big = px * oversample
    full = int(round(big * icon.SIZE / 72.0))
    layer = icon.render_background(full)
    layer.alpha_composite(icon.render_flower(full))
    off = (full - big) // 2
    return layer.crop((off, off, off + big, off + big)).resize((px, px), Image.LANCZOS)


def rounded(image: Image.Image, radius: float) -> Image.Image:
    px = image.size[0]
    mask = Image.new("L", (px * 4, px * 4), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, px * 4 - 1, px * 4 - 1], radius=px * 4 * radius, fill=255)
    out = Image.new("RGBA", image.size, (0, 0, 0, 0))
    out.paste(image, (0, 0), mask.resize(image.size, Image.LANCZOS))
    return out


def main() -> int:
    icon = launcher()
    OUT.mkdir(parents=True, exist_ok=True)
    master = square(icon, 1024)
    master.convert("RGB").save(OUT / "app-icon-1024.png", optimize=True)
    master.resize((180, 180), Image.LANCZOS).convert("RGB").save(OUT / "apple-touch-icon.png", optimize=True)
    master.resize((512, 512), Image.LANCZOS).convert("RGB").save(OUT / "icon-maskable-512.png", optimize=True)
    for px in (192, 512):
        rounded(master.resize((px, px), Image.LANCZOS), 0.18).save(OUT / f"icon-{px}.png", optimize=True)
    for path in sorted(OUT.glob("*.png")):
        with Image.open(path) as image:
            print(f"{path.name}: {image.size[0]} px, {image.mode}, {path.stat().st_size // 1024} KB")
    return 0


if __name__ == "__main__":
    sys.exit(main())

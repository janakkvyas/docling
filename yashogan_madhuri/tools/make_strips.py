"""Cut every page scan into two overlapping, upscaled halves that a vision model can read at full size.

Each strip carries a ruler down its left edge, labelled in percent of the page height, so that a reader can ask
tools/zoom.py for an exact band.

usage: python3 -I make_strips.py PAGES_DIR STRIPS_DIR
"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

LONG_EDGE = 1568  # larger images get downscaled by the reader, so stay at or under this
RULER = 46  # px added on the left for the ruler
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"


def ruler(height: int, top: float, bottom: float) -> Image.Image:
    strip = Image.new("RGB", (RULER, height), "white")
    draw = ImageDraw.Draw(strip)
    font = ImageFont.truetype(FONT, 15) if Path(FONT).exists() else ImageFont.load_default()
    for percent in range(int(top * 100), int(bottom * 100) + 1):
        y = round((percent / 100 - top) / (bottom - top) * height)
        if not 0 <= y < height:
            continue
        major = percent % 2 == 0
        draw.line((RULER - (14 if major else 7), y, RULER - 1, y), fill=(200, 0, 0), width=1)
        if major and 8 <= y <= height - 8:
            draw.text((2, y - 9), str(percent), fill=(200, 0, 0), font=font)
    return strip


def main(pages_dir: Path, strips_dir: Path) -> None:
    strips_dir.mkdir(parents=True, exist_ok=True)
    for page in sorted(pages_dir.glob("p-*.jpg")):
        im = Image.open(page).convert("RGB")
        w, h = im.size
        for tag, top, bottom in (("a", 0.0, 0.54), ("b", 0.46, 1.0)):
            crop = im.crop((0, int(h * top), w, int(h * bottom)))
            scale = min((LONG_EDGE - RULER) / crop.width, LONG_EDGE / crop.height)
            crop = crop.resize((round(crop.width * scale), round(crop.height * scale)), Image.LANCZOS)
            out = Image.new("RGB", (crop.width + RULER, crop.height), "white")
            out.paste(ruler(crop.height, top, bottom), (0, 0))
            out.paste(crop, (RULER, 0))
            out.save(strips_dir / f"{page.stem}_{tag}.jpg", quality=90)


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))

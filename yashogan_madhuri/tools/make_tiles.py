"""Cut every page scan into enlarged reading tiles.

A tile shows a horizontal band of the text block (about 18 % of the page height, five or six printed lines) as
two rows: the LEFT half of the band on top and the RIGHT half below, each enlarged about two and a half times. The halves
overlap in the middle of the line, and consecutive tiles overlap by more than one printed line, so every line is
whole in at least one tile. The red numbers on the left edge are percent of the page height.

usage: python3 -I make_tiles.py PAGES_DIR TILES_DIR [OFFSET]
  OFFSET  shifts the bands down by this many percent of the page height (a second, differently cut set of
          tiles for an independent reader), default 0
Prints, per page, the detected text frame and the number of tiles; writes TILES_DIR/index.tsv.
"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

LONG_EDGE = 1568
BAND = 18.0  # percent of page height
STEP = 14.5
RULER = 40
GAP = 12
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"


def frame(im: Image.Image) -> tuple[float, float, float, float]:
    """Bounds of everything printed (border included) as fractions: left, top, right, bottom."""
    grey = im.convert("L")
    small = grey.resize((grey.width // 2, grey.height // 2))
    sw, sh = small.size
    px = small.load()
    cols = [sum(1 for y in range(int(sh * 0.04), int(sh * 0.96)) if px[x, y] < 110) / sh for x in range(sw)]
    rows = [sum(1 for x in range(int(sw * 0.04), int(sw * 0.96)) if px[x, y] < 110) / sw for y in range(sh)]

    def bounds(profile: list[float], lo: float, hi: float, need: float) -> tuple[float, float]:
        n = len(profile)
        hits = [i for i in range(int(n * lo), int(n * hi)) if profile[i] > need]
        if not hits:
            return lo, hi
        return max(lo, (hits[0] - 4) / n), min(hi, (hits[-1] + 4) / n)

    left, right = bounds(cols, 0.04, 0.96, 0.03)
    top, bottom = bounds(rows, 0.02, 0.985, 0.03)
    if right - left < 0.5:
        left, right = 0.04, 0.96
    if bottom - top < 0.3:
        top, bottom = 0.02, 0.985
    return left, top, right, bottom


def ruler(height: int, top: float, bottom: float) -> Image.Image:
    strip = Image.new("RGB", (RULER, height), "white")
    draw = ImageDraw.Draw(strip)
    font = ImageFont.truetype(FONT, 14) if Path(FONT).exists() else ImageFont.load_default()
    for percent in range(int(top), int(bottom) + 1):
        y = round((percent - top) / (bottom - top) * height)
        if 8 <= y <= height - 8:
            draw.line((RULER - 10, y, RULER - 1, y), fill=(200, 0, 0), width=1)
            draw.text((2, y - 8), str(percent), fill=(200, 0, 0), font=font)
    return strip


def main(pages_dir: Path, tiles_dir: Path, offset: float) -> None:
    tiles_dir.mkdir(parents=True, exist_ok=True)
    index = []
    for page in sorted(pages_dir.glob("p-*.jpg")):
        im = Image.open(page).convert("RGB")
        w, h = im.size
        left, top, right, bottom = frame(im)
        x0, x1 = int(w * left), int(w * right)
        span = x1 - x0
        first, last = top * 100, bottom * 100
        starts = []
        start = first + offset - (STEP if offset else 0)
        while True:
            starts.append(max(first, start))
            if start + BAND >= last:
                break
            start += STEP
        for number, band_top in enumerate(starts, 1):
            band_bottom = min(last, band_top + BAND) if band_top + BAND < last else last
            band_top = max(first, min(band_top, band_bottom - BAND))
            y0, y1 = int(h * band_top / 100), int(h * band_bottom / 100)
            rows = []
            for a, b in ((0.0, 0.56), (0.44, 1.0)):
                crop = im.crop((x0 + int(span * a), y0, x0 + int(span * b), y1))
                scale = (LONG_EDGE - RULER) / crop.width
                rows.append(crop.resize((LONG_EDGE - RULER, round(crop.height * scale)), Image.LANCZOS))
            height = sum(r.height for r in rows) + GAP
            tile = Image.new("RGB", (LONG_EDGE, height), (110, 110, 110))
            y = 0
            for row in rows:
                tile.paste(ruler(row.height, band_top, band_bottom), (0, y))
                tile.paste(row, (RULER, y))
                y += row.height + GAP
            if tile.height > LONG_EDGE:
                tile = tile.resize((round(tile.width * LONG_EDGE / tile.height), LONG_EDGE), Image.LANCZOS)
            tile.save(tiles_dir / f"{page.stem}_t{number}.jpg", quality=88)
        index.append(f"{page.stem}\t{len(starts)}\t{left:.3f}\t{top:.3f}\t{right:.3f}\t{bottom:.3f}")
    (tiles_dir / "index.tsv").write_text("\n".join(index) + "\n", encoding="utf-8")
    print("\n".join(index[:3] + ["..."] + index[-2:]))


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]), float(sys.argv[3]) if len(sys.argv) > 3 else 0.0)

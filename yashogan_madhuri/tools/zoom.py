"""Enlarge part of a page scan and print the path of the crop.

usage: python3 -I zoom.py PAGE TOP BOTTOM [LEFT RIGHT]
  PAGE          pdf page number (1-318)
  TOP, BOTTOM   vertical extent in percent of the page height (the red ruler on the strips shows these)
  LEFT, RIGHT   optional horizontal extent in percent of the page width

Without LEFT/RIGHT the band is shown as two rows, its left half above its right half (they overlap in the
middle), each enlarged about 2.6 times; a band of 4-10 % of the page height (one to three printed lines) reads
best. With LEFT/RIGHT a single crop is enlarged up to 10 times: use it for one word or one akshara.
"""
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent / "scan"
LONG_EDGE = 1568


def enlarge(im: Image.Image, limit: float) -> Image.Image:
    scale = min(LONG_EDGE / im.width, limit)
    return im.resize((max(1, round(im.width * scale)), max(1, round(im.height * scale))), Image.LANCZOS)


def main(argv: list[str]) -> None:
    page = int(argv[1])
    top, bottom = sorted((float(argv[2]), float(argv[3])))
    top, bottom = max(0.0, top - 0.6), min(100.0, bottom + 0.6)  # a little margin so no line is cut
    im = Image.open(ROOT / "pages" / f"p-{page:03d}.jpg").convert("RGB")
    w, h = im.size
    y0, y1 = int(h * top / 100), int(h * bottom / 100)
    if len(argv) > 5:
        left, right = sorted((float(argv[4]), float(argv[5])))
        out_im = enlarge(im.crop((int(w * left / 100), y0, int(w * right / 100), y1)), 10.0)
        name = f"p-{page:03d}_{int(top * 10):04d}_{int(bottom * 10):04d}_{int(left * 10):04d}_{int(right * 10):04d}.jpg"
    else:
        halves = [enlarge(im.crop((int(w * a), y0, int(w * b), y1)), 5.0) for a, b in ((0.0, 0.56), (0.44, 1.0))]
        gap = 14
        out_im = Image.new("RGB", (max(x.width for x in halves), sum(x.height for x in halves) + gap), (120, 120, 120))
        y = 0
        for half in halves:
            out_im.paste(half, (0, y))
            y += half.height + gap
        name = f"p-{page:03d}_{int(top * 10):04d}_{int(bottom * 10):04d}.jpg"
    if out_im.height > LONG_EDGE:
        scale = LONG_EDGE / out_im.height
        out_im = out_im.resize((round(out_im.width * scale), LONG_EDGE), Image.LANCZOS)
    out = ROOT / "zoom" / name
    out.parent.mkdir(parents=True, exist_ok=True)
    out_im.save(out, quality=92)
    print(out)


if __name__ == "__main__":
    main(sys.argv)

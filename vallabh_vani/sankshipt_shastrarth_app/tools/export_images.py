"""Export the images the reading app shows: one scan per printed page and the seven chart spreads.

    python3 export_images.py BOOK.pdf OUT_DIR

Each PDF page of the book is a spread of two printed pages. A printed page is cropped to its print area and
saved as a 1-bit PNG under ``OUT_DIR/pages/sNNNa.png`` (left) or ``sNNNb.png`` (right), the names used by the
transcriptions and by ``book.json``. The chart spreads are saved whole under ``OUT_DIR/charts/cNNN.png``.
"""

from __future__ import annotations

import sys
from pathlib import Path

import pymupdf
from PIL import Image

CHART_PAGES = (5, 9, 10, 94, 114, 128, 149)


def content_box(im: Image.Image, pad: int) -> tuple[int, int, int, int] | None:
    """Bounding box of the print, ignoring specks: looked for on an 8x reduced copy."""
    small = im.resize((im.width // 8, im.height // 8), Image.BOX).point(
        lambda v: 255 if v < 215 else 0
    )
    bb = small.getbbox()
    if not bb:
        return None
    return (
        max(0, bb[0] * 8 - pad),
        max(0, bb[1] * 8 - pad),
        min(im.width, bb[2] * 8 + pad),
        min(im.height, bb[3] * 8 + pad),
    )


def main() -> None:
    doc = pymupdf.open(sys.argv[1])
    out = Path(sys.argv[2])
    (out / "pages").mkdir(parents=True, exist_ok=True)
    (out / "charts").mkdir(parents=True, exist_ok=True)
    for i, page in enumerate(doc, start=1):
        if i in CHART_PAGES:
            pix = page.get_pixmap(dpi=220, colorspace=pymupdf.csGRAY)
            im = Image.frombytes("L", (pix.width, pix.height), pix.samples)
            box = content_box(im, 30)
            # the page number of the facing blank page stands far below the chart: cut at the chart's last row
            im = im.crop(box) if box else im
            im.quantize(8, dither=Image.Dither.NONE).save(
                out / "charts" / f"c{i:03d}.png", optimize=True
            )
            continue
        pix = page.get_pixmap(dpi=300, colorspace=pymupdf.csGRAY)
        im = Image.frombytes("L", (pix.width, pix.height), pix.samples)
        for half, x0, x1 in (("a", 0, im.width // 2), ("b", im.width // 2, im.width)):
            side = im.crop((x0, 0, x1, im.height))
            box = content_box(side, 40)
            if not box or (box[2] - box[0] < 400 and box[3] - box[1] < 400):
                continue  # blank page, or a page that carries only its number
            side.crop(box).point(lambda v: 255 if v > 150 else 0).convert("1").save(
                out / "pages" / f"s{i:03d}{half}.png", optimize=True
            )
    print(
        len(list((out / "pages").glob("*.png"))),
        "pages,",
        len(list((out / "charts").glob("*.png"))),
        "charts",
    )


if __name__ == "__main__":
    main()

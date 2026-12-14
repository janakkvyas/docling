"""Cut the scanned book into printed pages and measure where their lines stand.

    python3 prepare_pages.py BOOK.pdf WORK_DIR [FIRST_PDF_PAGE LAST_PDF_PAGE]

Each PDF page is a spread of two printed pages. For every half this writes

* ``WORK_DIR/half/sNNNa.png`` / ``sNNNb.png``: the half spread at 300 dpi (left, right);
* ``WORK_DIR/crop/…``: the same cropped to the print area, the image a page is transcribed from
  (``SPEC_TRANSCRIBE.md``; ``zoom.py`` enlarges a strip of it);
* ``WORK_DIR/ocr/….tsv``: Tesseract's layout of the half page. Its reading of the text is too poor to use;
  ``build_book.py`` takes only the position of each line from it.

Needs ``tesseract`` with the ``hin`` and ``san`` languages.
"""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

import pymupdf
from export_images import content_box
from PIL import Image


def main() -> None:
    pdf, work = Path(sys.argv[1]), Path(sys.argv[2])
    doc = pymupdf.open(pdf)
    first, last = (
        (int(sys.argv[3]), int(sys.argv[4])) if len(sys.argv) > 4 else (1, len(doc))
    )
    for sub in ("half", "crop", "ocr"):
        (work / sub).mkdir(parents=True, exist_ok=True)
    for number in range(first, last + 1):
        pix = doc[number - 1].get_pixmap(dpi=300, colorspace=pymupdf.csGRAY)
        spread = Image.frombytes("L", (pix.width, pix.height), pix.samples)
        mid = spread.width // 2
        for side, box in (
            ("a", (0, 0, mid, spread.height)),
            ("b", (mid, 0, spread.width, spread.height)),
        ):
            name = f"s{number:03d}{side}"
            half = spread.crop(box)
            half.save(work / "half" / f"{name}.png", optimize=True)
            area = content_box(half, 40)
            if area is None:
                continue  # an empty page
            half.crop(area).save(work / "crop" / f"{name}.png", optimize=True)
            subprocess.run(
                [
                    "tesseract",
                    str(work / "half" / f"{name}.png"),
                    str(work / "ocr" / name),
                    "-l",
                    "hin+san",
                    "--psm",
                    "4",
                    "tsv",
                ],
                check=True,
                capture_output=True,
            )
    print(f"pages {first}–{last} done")


if __name__ == "__main__":
    main()

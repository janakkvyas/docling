"""Enlarge a horizontal strip of a page so that a doubtful line can be read.
usage: python3 -I zoom.py s032b 40 55   -> writes zoom/s032b_40_55.png (strip from 40% to 55% of the page height, 2x);
       python3 -I zoom.py s032b 40 48 20 60 4  -> same strip, 20%..60% of the width, 4x"""

import sys
from pathlib import Path

from PIL import Image

here = Path(__file__).resolve().parent
name, a, b = sys.argv[1], float(sys.argv[2]), float(sys.argv[3])
x0p, x1p = (
    (float(sys.argv[4]), float(sys.argv[5])) if len(sys.argv) > 5 else (0.0, 100.0)
)
scale = int(sys.argv[6]) if len(sys.argv) > 6 else 2
im = Image.open(here / "crop" / f"{name}.png")
box = (
    int(im.width * x0p / 100),
    int(im.height * a / 100),
    int(im.width * x1p / 100),
    int(im.height * b / 100),
)
strip = im.crop(box)
strip = strip.resize((strip.width * scale, strip.height * scale), Image.LANCZOS)
out = here / "zoom" / f"{name}_{int(a)}_{int(b)}_{int(x0p)}_{int(x1p)}.png"
strip.save(out)
print(out)

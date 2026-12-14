"""Line geometry for a transcribed page.

The transcription keeps the book's line breaks, so each transcribed line can be matched to a line box
found by Tesseract on the page image. The OCR text is used only to pair lines; the boxes give the
indentation and the vertical gaps from which paragraphs, verse lines and centred headings are told apart.
"""

from __future__ import annotations

import csv
import re
import unicodedata
from dataclasses import dataclass
from difflib import SequenceMatcher
from pathlib import Path


@dataclass
class Box:
    x0: int
    y0: int
    x1: int
    y1: int
    text: str


def read_tsv_lines(tsv: Path) -> list[Box]:
    """Tesseract TSV -> one Box per text line (words joined), in reading order."""
    lines: dict[tuple[int, int, int], list[tuple[int, int, int, int, str]]] = {}
    with tsv.open(encoding="utf-8") as fh:
        for row in csv.DictReader(fh, delimiter="\t", quoting=csv.QUOTE_NONE):
            if row["level"] != "5" or not row["text"].strip():
                continue
            key = (int(row["block_num"]), int(row["par_num"]), int(row["line_num"]))
            x, y, w, h = (int(row[k]) for k in ("left", "top", "width", "height"))
            lines.setdefault(key, []).append((x, y, x + w, y + h, row["text"]))
    out = []
    for words in lines.values():
        out.append(
            Box(
                min(w[0] for w in words),
                min(w[1] for w in words),
                max(w[2] for w in words),
                max(w[3] for w in words),
                " ".join(w[4] for w in words),
            )
        )
    out.sort(key=lambda b: (b.y0 + b.y1) / 2)
    return out


_STRIP = re.compile(r"[\s*‌‍^()\[\]|‹›?=.,:;'\"‘’“”-]+")


def skeleton(s: str) -> str:
    """Text reduced to what OCR and the transcription should share (letters and digits)."""
    return _STRIP.sub("", unicodedata.normalize("NFC", s))


def align(lines: list[str], boxes: list[Box]) -> list[Box | None]:
    """Pair transcribed lines with OCR line boxes by text similarity (monotone alignment)."""
    n, m = len(lines), len(boxes)
    a = [skeleton(s) for s in lines]
    b = [skeleton(x.text) for x in boxes]
    sim = [
        [SequenceMatcher(None, a[i], b[j], autojunk=False).ratio() for j in range(m)]
        for i in range(n)
    ]
    gap = -0.15
    score = [[0.0] * (m + 1) for _ in range(n + 1)]
    back = [[0] * (m + 1) for _ in range(n + 1)]
    for i in range(1, n + 1):
        score[i][0], back[i][0] = i * gap, 1
    for j in range(1, m + 1):
        score[0][j], back[0][j] = j * gap, 2
    for i in range(1, n + 1):
        for j in range(1, m + 1):
            best = (score[i - 1][j - 1] + sim[i - 1][j - 1] - 0.35, 0)
            best = max(best, (score[i - 1][j] + gap, 1), (score[i][j - 1] + gap, 2))
            score[i][j], back[i][j] = best
    out: list[Box | None] = [None] * n
    i, j = n, m
    while i > 0 or j > 0:
        step = back[i][j]
        if step == 0:
            out[i - 1] = boxes[j - 1]
            i, j = i - 1, j - 1
        elif step == 1:
            i -= 1
        else:
            j -= 1
    return out

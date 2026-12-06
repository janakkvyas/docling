"""Cross-check the body of the book against its printed index (pdf pages 5-27).

usage: python3 tools/check_index.py [PAGES_DIR] [--report FILE]

The index was set by the printer independently of the body and is transcribed by different readers, so it is an
independent witness for three things about every pada: that it exists under that number, the page it starts on,
and the wording of its first line. This tool reads the index rows from PAGES_DIR (default corpus/final), compares
them with data/book.json (run tools/build_data.py first) and lists every disagreement. Differences of spelling
between index and body are frequent in the print itself; each listed pair has to be looked at on the page images
before anything is changed.
"""

from __future__ import annotations

import difflib
import json
import re
import sys
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
GUJ_DIGITS = "૦૧૨૩૪૫૬૭૮૯"
SUB = {"અ": "a", "બ": "b", "ક": "c", "ડ": "d"}
ROW = re.compile(r"^([૦-૯]+) \| (.+) \| ([૦-૯]+)$")
SUBMARK = re.compile(r"^\(\s*([અબકડ])\s*\)\s*")
PUNCT = str.maketrans("", "", " ।॥.,;:!?'\"“”‘’()[]-–—…*૦૧૨૩૪૫૬૭૮૯")


def to_int(digits: str) -> int:
    return int("".join(str(GUJ_DIGITS.index(ch)) for ch in digits))


def letters(text: str) -> str:
    return unicodedata.normalize("NFC", text).replace("⟨?⟩", "").translate(PUNCT)


def index_rows(pages_dir: Path) -> tuple[list[dict], list[dict]]:
    rows: list[dict] = []
    sections: list[dict] = []
    for page in range(5, 28):
        path = pages_dir / f"p-{page:03d}.txt"
        if not path.exists():
            continue
        for number, line in enumerate(path.read_text(encoding="utf-8").splitlines()[1:], 2):
            if line.startswith("## "):
                title = line[3:].strip(" ★*")
                if title != "અનુક્રમણિકા":
                    sections.append({"title": title, "first": None, "page": page})
                continue
            match = ROW.match(line)
            if not match:
                continue
            text = match.group(2)
            sub = SUBMARK.match(text)
            pad_id = f"{to_int(match.group(1))}{SUB[sub.group(1)] if sub else ''}"
            if sub:
                text = text[sub.end():]
            rows.append({"id": pad_id, "text": text, "page": to_int(match.group(3)), "at": f"p-{page:03d} L{number}"})
            if sections and sections[-1]["first"] is None:
                sections[-1]["first"] = pad_id
    return rows, sections


def similarity(index_text: str, first_line: str) -> float:
    a = letters(re.sub(r"[–-]\s*ચોખરા\s*$", "", index_text))
    b = letters(first_line)
    if not a or not b:
        return 0.0
    return difflib.SequenceMatcher(a=a, b=b[: len(a) + 2], autojunk=False).ratio()


def main(argv: list[str]) -> int:
    args = [a for a in argv[1:] if not a.startswith("--")]
    pages_dir = Path(args[0]) if args else ROOT / "corpus" / "final"
    report_path = Path(argv[argv.index("--report") + 1]) if "--report" in argv else None
    book = json.loads((ROOT / "data" / "book.json").read_text(encoding="utf-8"))
    pads = {pad["id"]: pad for pad in book["pads"]}
    rows, sections = index_rows(pages_dir)
    out: list[str] = []
    seen: dict[str, int] = {}
    exact = 0
    for row in rows:
        seen[row["id"]] = seen.get(row["id"], 0) + 1
        pad = pads.get(row["id"])
        if pad is None:
            out.append(f"MISSING IN BODY  pada {row['id']} ({row['at']}): {row['text']} … page {row['page']}")
            continue
        if pad["page"] != row["page"]:
            out.append(f"PAGE  pada {row['id']} ({row['at']}): index says page {row['page']}, body starts on {pad['page']}")
        score = similarity(row["text"], pad["first"])
        if score == 1.0:
            exact += 1
        else:
            label = "FIRST LINE" if score < 0.8 else "spelling"
            out.append(f"{label} {score:.2f}  pada {row['id']} ({row['at']}, body page {pad['page']})\n"
                       f"      index: {row['text']}\n      body : {pad['first']}")
    for pad_id, count in seen.items():
        if count > 1:
            out.append(f"DUPLICATE IN INDEX  pada {pad_id} listed {count} times")
    for pad_id in pads:
        if pad_id not in seen:
            out.append(f"MISSING IN INDEX  pada {pad_id} (body page {pads[pad_id]['page']}): {pads[pad_id]['first']}")
    body_sections = [(s["title"], s["pads"][0] if s["pads"] else None) for s in book["sections"]]
    index_sections = [(s["title"], s["first"]) for s in sections]
    if [first for _, first in body_sections] != [first for _, first in index_sections]:
        out.append("SECTIONS differ\n      index: " + " · ".join(f"{t} [{f}]" for t, f in index_sections)
                   + "\n      body : " + " · ".join(f"{t} [{f}]" for t, f in body_sections))
    summary = (f"{len(rows)} index rows, {len(pads)} padas in body, {exact} first lines identical, "
               f"{sum(1 for line in out if line.startswith('spelling'))} spelling differences, "
               f"{sum(1 for line in out if not line.startswith('spelling'))} structural problems")
    text = "\n".join(out + [summary]) + "\n"
    if report_path:
        report_path.write_text(text, encoding="utf-8")
        print(summary)
    else:
        print(text, end="")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))

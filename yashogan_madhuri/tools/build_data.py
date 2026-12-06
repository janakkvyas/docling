"""Build the structured book (data/book.json, web/data/book.js) from the verified page files.

usage: python3 tools/build_data.py [PAGES_DIR] [--partial]

PAGES_DIR defaults to corpus/final. Body pages (pdf 28-317) are read in order and split into sections, padas,
stanzas and prose by the markup of TRANSCRIPTION.md; the contract of the output is in DESIGN.md. With --partial,
missing pages are skipped (for development while the corpus is still being verified); without it they are an
error. Readings still marked ⟨?⟩ are listed in data/uncertain.json and the mark is removed from the text.
"""

from __future__ import annotations

import json
import re
import sys
from dataclasses import dataclass, field
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
GUJ_DIGITS = "૦૧૨૩૪૫૬૭૮૯"
SUB = {"અ": "a", "બ": "b", "ક": "c", "ડ": "d"}
UNCERTAIN = "⟨?⟩"
BODY_PAGES = range(28, 318)
PREFACE_PAGE = 4
HEADING = re.compile(r"^પદ\s*[-–—]?\s*([૦-૯]+)\s*(?:\(\s*([અબકડ])\s*\))?\s*(.*)$")
RAGA = re.compile(r"રાગ\s*[:\-–]?\s*(.+)$")
STANZA_END = re.compile(r"॥\s*[૦-૯]*\s*॥?\s*$")
NUMBERED_END = re.compile(r"॥\s*[૦-૯]+\s*॥\s*$")
TRAILING = re.compile(r"[\s।॥૦-૯,;:.!?'\"“”‘’\-–]+$")

META = {
    "title": "શ્રી વલ્લભ યશોગાન માધુરી",
    "editor": "શ્રી વલ્લભ પાદ પદ્મ મિલિન્દ",
    "publisher": "શ્રી વલ્લભી મંડળ",
    "edition": "આવૃત્તિ ત્રીજી · વિ.સં. ૨૦૬૮ · ઈ.સ. ૨૦૧૨",
}


def to_int(digits: str) -> int:
    return int("".join(str(GUJ_DIGITS.index(ch)) for ch in digits))


@dataclass
class Pad:
    id: str
    no: str
    section: int
    heading: str
    raga: str
    page: int
    body: list[dict] = field(default_factory=list)

    def first_line(self) -> str:
        for block in self.body:
            if block["k"] == "v" and block["l"]:
                return TRAILING.sub("", block["l"][0][0])
        for block in self.body:
            if block["k"] in ("p", "c"):
                return TRAILING.sub("", block["t"])[:80]
        return ""

    def as_dict(self) -> dict:
        return {"id": self.id, "no": self.no, "section": self.section, "heading": self.heading, "raga": self.raga,
                "page": self.page, "first": self.first_line(), "body": self.body}


class Builder:
    """Turns marked-up page lines into blocks; shared by the body (padas) and the preface."""

    def __init__(self) -> None:
        self.blocks: list[dict] = []
        self.kind: str | None = None  # "v" or "p": the block still open
        self.uncertain: list[dict] = []
        self.where = ""

    def _clean(self, text: str, page: int) -> str:
        if UNCERTAIN in text:
            self.uncertain.append({"where": self.where, "page": page, "text": text})
            text = text.replace(UNCERTAIN, "")
        return re.sub(r"\s+", " ", text).strip()

    def close(self) -> None:
        self.kind = None

    def page_break(self) -> None:
        """A stanza that ended with a double daṇḍa does not run on over the page."""
        if self.kind == "v" and STANZA_END.search(self.blocks[-1]["l"][-1][0]):
            self.close()

    def verse(self, text: str, indent: int, page: int) -> None:
        if self.kind != "v":
            self.blocks.append({"k": "v", "l": []})
            self.kind = "v"
        self.blocks[-1]["l"].append([self._clean(text, page), indent])

    def prose_start(self, text: str, page: int) -> None:
        self.blocks.append({"k": "p", "t": self._clean(text, page)})
        self.kind = "p"

    def prose_more(self, text: str, page: int) -> None:
        self.blocks[-1]["t"] += " " + self._clean(text, page)

    def single(self, kind: str, text: str, page: int) -> None:
        self.blocks.append({"k": kind, "t": self._clean(text, page)})
        self.kind = None

    def feed(self, line: str, page: int) -> None:
        if not line:
            self.close()
        elif line.startswith("= "):
            self.single("c", line[2:], page)
        elif line.startswith("^ "):
            self.single("n", line[2:], page)
        elif line.startswith("¶ "):
            self.prose_start(line[2:], page)
        elif line.startswith("> "):
            self.verse(line[2:], 1, page)
        elif self.kind == "p":
            self.prose_more(line, page)
        else:
            self.verse(line, 0, page)


def split_unbroken(blocks: list[dict]) -> list[dict]:
    """A pada printed without gaps is one long block: split it after every numbered double daṇḍa."""
    verse = [b for b in blocks if b["k"] == "v"]
    if len(verse) != 1 or len(verse[0]["l"]) <= 4:
        return blocks
    out: list[dict] = []
    for block in blocks:
        if block["k"] != "v":
            out.append(block)
            continue
        current: list = []
        for line in block["l"]:
            current.append(line)
            if NUMBERED_END.search(line[0]):
                out.append({"k": "v", "l": current})
                current = []
        if current:
            out.append({"k": "v", "l": current})
    return out


def page_lines(path: Path) -> list[str]:
    lines = [line.rstrip() for line in path.read_text(encoding="utf-8").splitlines()[1:]]
    lines = [line for line in lines if not line.startswith("%%") and line != "[[ચિત્ર]]"]
    while lines and not lines[0]:
        lines.pop(0)
    while lines and not lines[-1]:
        lines.pop()
    return lines


def build(pages_dir: Path, partial: bool) -> tuple[dict, list[dict], list[str]]:
    sections: list[dict] = []
    pads: list[Pad] = []
    warnings: list[str] = []
    builder = Builder()
    current: Pad | None = None

    def finish() -> None:
        nonlocal current
        if current is not None:
            current.body = split_unbroken(builder.blocks)
            pads.append(current)
        builder.blocks = []
        builder.close()
        current = None

    for page in BODY_PAGES:
        path = pages_dir / f"p-{page:03d}.txt"
        if not path.exists():
            if partial:
                finish()
                continue
            raise SystemExit(f"missing page file {path}")
        printed = page - 27
        builder.page_break()
        for line in page_lines(path):
            if line.startswith("## "):
                finish()
                title = line[3:].strip(" ★*")
                if sections and sections[-1]["title"] == title and not sections[-1]["pads"]:
                    continue
                sections.append({"id": len(sections) + 1, "title": title, "pads": []})
            elif line.startswith("### "):
                finish()
                heading = re.sub(r"\s+", " ", line[4:]).strip()
                match = HEADING.match(heading)
                if not match:
                    warnings.append(f"p-{page:03d}: heading not understood: {heading}")
                    continue
                number, sub, rest = match.group(1), match.group(2) or "", match.group(3)
                raga = RAGA.search(rest)
                if not sections:
                    sections.append({"id": 1, "title": "", "pads": []})
                current = Pad(id=f"{to_int(number)}{SUB.get(sub, '')}", no=number + (f" ({sub})" if sub else ""),
                              section=sections[-1]["id"], heading=heading, raga=raga.group(1).strip() if raga else "",
                              page=printed)
                builder.where = f"pada {current.id}"
                sections[-1]["pads"].append(current.id)
            elif current is None:
                if line and not line.startswith("= "):
                    warnings.append(f"p-{page:03d}: text outside any pada: {line[:50]}")
            else:
                builder.feed(line, printed)
    finish()

    ids = [pad.id for pad in pads]
    for duplicate in sorted({i for i in ids if ids.count(i) > 1}):
        warnings.append(f"pada id {duplicate} occurs {ids.count(duplicate)} times")

    front: list[dict] = []
    preface = pages_dir / f"p-{PREFACE_PAGE:03d}.txt"
    if preface.exists():
        fb = Builder()
        fb.where = "preface"
        title = ""
        for line in page_lines(preface):
            if not title and line.startswith(("= ", "## ")):
                title = line.split(" ", 1)[1].strip()
                continue
            fb.feed(line, 0)
        front.append({"title": title or "પ્રાક્કથન", "body": fb.blocks})
        builder.uncertain.extend(fb.uncertain)

    book = {"meta": {**META, "padCount": len(pads)}, "sections": sections, "pads": [pad.as_dict() for pad in pads],
            "front": front}
    return book, builder.uncertain, warnings


def dump(book: dict) -> str:
    """JSON with one pada per line, so the file stays reviewable and diffs stay small."""
    compact = {"ensure_ascii": False, "separators": (",", ":")}
    parts = ['{"meta":' + json.dumps(book["meta"], **compact) + ",", '"sections":[']
    parts.append(",\n".join(json.dumps(section, **compact) for section in book["sections"]))
    parts.append('],\n"pads":[')
    parts.append(",\n".join(json.dumps(pad, **compact) for pad in book["pads"]))
    parts.append('],\n"front":' + json.dumps(book["front"], **compact) + "}")
    return "\n".join(parts) + "\n"


def main(argv: list[str]) -> None:
    args = [a for a in argv[1:] if not a.startswith("--")]
    pages_dir = Path(args[0]) if args else ROOT / "corpus" / "final"
    book, uncertain, warnings = build(pages_dir, "--partial" in argv)
    text = dump(book)
    json.loads(text)
    (ROOT / "data").mkdir(exist_ok=True)
    (ROOT / "data" / "book.json").write_text(text, encoding="utf-8")
    (ROOT / "data" / "uncertain.json").write_text(json.dumps(uncertain, ensure_ascii=False, indent=1) + "\n",
                                                  encoding="utf-8")
    (ROOT / "web" / "data").mkdir(parents=True, exist_ok=True)
    (ROOT / "web" / "data" / "book.js").write_text("window.BOOK = " + text.rstrip("\n") + ";\n", encoding="utf-8")
    for warning in warnings:
        print("WARNING", warning)
    ragas = sorted({pad["raga"] for pad in book["pads"]})
    print(f"{len(book['sections'])} sections, {len(book['pads'])} padas, {len(ragas)} distinct raga strings, "
          f"{len(uncertain)} uncertain readings, {len(warnings)} warnings")


if __name__ == "__main__":
    main(sys.argv)

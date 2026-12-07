"""Build the structured book (data/book.json, web/data/book.js) from the verified page files.

usage: python3 tools/build_data.py [PAGES_DIR] [--partial] [--fallback DIR]

PAGES_DIR defaults to corpus/final. Body pages (pdf 28-317) are read in order and split into sections, padas,
stanzas and prose by the markup of TRANSCRIPTION.md; the contract of the output is in DESIGN.md. With --partial,
missing pages are skipped (for development while the corpus is still being verified); without it they are an
error. With --fallback DIR, a page missing from PAGES_DIR is taken from DIR instead (an interim build from the
first readings); the pages taken that way are listed in data/unverified_pages.json. Readings still marked ⟨?⟩ are listed in data/uncertain.json and the mark is removed from the text.
"""

from __future__ import annotations

import difflib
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
RAGA_LINE = re.compile(r"^\(?\s*રાગ\s*[:\-–]?\s*([^()]+?)\s*\)?$")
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
    label: str = ""
    title: str = ""
    body: list[dict] = field(default_factory=list)

    def first_line(self) -> str:
        for block in self.body:
            if block["k"] == "v" and block["l"]:
                return TRAILING.sub("", block["l"][0][0])
        for block in self.body:
            if block["k"] in ("p", "c"):
                return TRAILING.sub("", block["t"])[:80]
        return ""

    def as_dict(self, groups: dict[str, str]) -> dict:
        return {"id": self.id, "no": self.no, "section": self.section, "label": self.label, "heading": self.heading,
                "raga": self.raga, "ragaGroup": groups.get(self.raga, self.raga), "title": self.title,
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


INDEX_ROW = re.compile(r"^([૦-૯]+) \| (.+) \| ([૦-૯]+)$")
INDEX_SUB = re.compile(r"^\(\s*([અબકડ])\s*\)")


INDEX_TEXT: dict[str, str] = {}  # pada id -> its first line as the printed index gives it
FALLBACK: Path | None = None
TAKEN_FROM_FALLBACK: list[int] = []


def page_path(pages_dir: Path, page: int) -> Path:
    """The file of a page: from pages_dir, or from the fallback directory when it is missing there."""
    path = pages_dir / f"p-{page:03d}.txt"
    if not path.exists() and FALLBACK is not None and (FALLBACK / path.name).exists():
        if page not in TAKEN_FROM_FALLBACK:
            TAKEN_FROM_FALLBACK.append(page)
        return FALLBACK / path.name
    return path


def index_sections(pages_dir: Path) -> list[dict]:
    """Sections as the printed index (pdf pages 5-27) gives them: title and the ids of their padas."""
    sections: list[dict] = []
    for page in range(5, 28):
        path = page_path(pages_dir, page)
        if not path.exists():
            continue
        for line in path.read_text(encoding="utf-8").splitlines()[1:]:
            if line.startswith("## "):
                title = line[3:].strip(" ★*")
                if title == "અનુક્રમણિકા":
                    continue
                if sections and not sections[-1]["listed"]:
                    sections[-1]["title"] += " · " + title  # a heading printed on two lines
                else:
                    sections.append({"id": len(sections) + 1, "title": title, "pads": [], "listed": []})
                continue
            match = INDEX_ROW.match(line.replace("⟨?⟩", ""))
            if match and sections:
                sub = INDEX_SUB.match(match.group(2))
                pad_id = f"{to_int(match.group(1))}{SUB[sub.group(1)] if sub else ''}"
                sections[-1]["listed"].append(pad_id)
                INDEX_TEXT.setdefault(pad_id, match.group(2)[sub.end():].strip() if sub else match.group(2))
    return sections


def letters_only(text: str) -> str:
    return re.sub(r"[^\u0a80-\u0aff]", "", text)


def page_lines(path: Path) -> list[str]:
    lines = [line.rstrip() for line in path.read_text(encoding="utf-8").splitlines()[1:]]
    lines = [line for line in lines if not line.startswith("%%") and line != "[[ચિત્ર]]"]
    while lines and not lines[0]:
        lines.pop(0)
    while lines and not lines[-1]:
        lines.pop()
    return lines


def build(pages_dir: Path, partial: bool) -> tuple[dict, list[dict], list[str]]:
    """Read the body pages into padas; sections come from the printed index when it is there."""
    indexed = index_sections(pages_dir)
    section_of = {pad_id: section["id"] for section in indexed for pad_id in section["listed"]}
    index_titles = [letters_only(part) for section in indexed for part in section["title"].split(" · ")]
    sections: list[dict] = indexed or []
    from_body = not indexed
    pads: list[Pad] = []
    warnings: list[str] = []
    builder = Builder()
    current: Pad | None = None
    pending_label = ""
    pending_note = ""
    last_section = 1
    last_number = 0
    used: set[str] = set()

    def finish() -> None:
        nonlocal current, pending_note
        if current is not None:
            current.body = split_unbroken(builder.blocks)
            if pending_note:
                current.body.append({"k": "n", "t": pending_note})
                pending_note = ""
            opening = current.body[0] if current.body else None
            wanted = letters_only(INDEX_TEXT.get(current.id, ""))
            if wanted and opening and opening["k"] == "v":
                flat = [line for block in current.body if block["k"] == "v" for line in block["l"]]
                if len(flat) >= 2 and not letters_only(flat[0][0]).startswith(wanted[:12]) \
                        and letters_only(flat[1][0]).startswith(wanted[:12]) and "।" not in flat[0][0]:
                    subtitle = opening["l"].pop(0)[0]  # a subtitle set like a verse line; the index starts at the next line
                    if not opening["l"]:
                        current.body.pop(0)
                    current.body.insert(0, {"k": "c", "t": subtitle})
            first = current.body[0] if current.body else None
            if not current.raga and first and first["k"] == "c":
                under = RAGA_LINE.match(first["t"])
                if under:
                    current.raga = under.group(1).strip()  # the rāga stands on its own line under the heading
            pads.append(current)
        builder.blocks = []
        builder.close()
        current = None

    for page in BODY_PAGES:
        path = page_path(pages_dir, page)
        if not path.exists():
            if partial:
                finish()
                continue
            raise SystemExit(f"missing page file {path}")
        printed = page - 27
        builder.page_break()
        for line in page_lines(path):
            if pending_label and current is not None and line and not line.startswith(("### ", "## ")):
                builder.single("c", pending_label, printed)  # text follows: the heading belongs to this pada
                pending_label = ""
            if line.startswith("## "):
                title = line[3:].strip(" ★*")
                if from_body:
                    finish()
                    sections.append({"id": len(sections) + 1, "title": title, "pads": [], "listed": []})
                elif not any(difflib.SequenceMatcher(a=letters_only(title), b=known).ratio() >= 0.8
                             for known in index_titles):
                    pending_label = title  # a display heading: over the next pada, or inside this one
                    continue
                finish()
            elif line.startswith("### "):
                finish()
                heading = re.sub(r"\s+", " ", line[4:]).strip()
                if UNCERTAIN in heading:
                    builder.uncertain.append({"where": "heading", "page": printed, "text": heading})
                    heading = re.sub(r"\s+", " ", heading.replace(UNCERTAIN, "")).strip()
                match = HEADING.match(heading)
                if not match:
                    warnings.append(f"p-{page:03d}: heading not understood: {heading}")
                    pending_label = heading
                    continue
                number, sub, rest = match.group(1), match.group(2) or "", match.group(3).strip()
                raga = RAGA.search(rest)
                pad_id = f"{to_int(number)}{SUB.get(sub, '')}"
                note = ""
                if not sub and pad_id in used and str(last_number + 1) not in used:
                    wanted = last_number + 1
                    as_printed = number
                    number = "".join(GUJ_DIGITS[int(d)] for d in str(wanted))
                    heading = heading.replace(as_printed, number, 1)
                    pad_id = str(wanted)
                    note = (f"નોંધ: છાપેલા પુસ્તકમાં આ પદના મથાળે ક્રમાંક {as_printed} છપાયો છે; ક્રમ અને અનુક્રમણિકા "
                            f"પ્રમાણે તે {number} છે.")
                    warnings.append(f"p-{page:03d}: heading number {as_printed} repeats an earlier pada; taken as {number}")
                used.add(pad_id)
                if not sub:
                    last_number = to_int(number)
                if from_body:
                    if not sections:
                        sections.append({"id": 1, "title": "", "pads": [], "listed": []})
                    section_id = sections[-1]["id"]
                else:
                    section_id = section_of.get(pad_id, last_section)
                    if pad_id not in section_of:
                        warnings.append(f"p-{page:03d}: pada {pad_id} is not in the index; kept in section {section_id}")
                last_section = section_id
                current = Pad(id=pad_id, no=number + (f" ({sub})" if sub else ""), section=section_id, heading=heading,
                              raga=raga.group(1).strip() if raga else "", page=printed, label=pending_label,
                              title="" if raga else rest)
                pending_label = ""
                pending_note = note
                builder.where = f"pada {current.id}"
                sections[section_id - 1]["pads"].append(current.id)
            elif current is None:
                if line and not line.startswith("= "):
                    warnings.append(f"p-{page:03d}: text outside any pada: {line[:50]}")
            else:
                builder.feed(line, printed)
    finish()

    ids = [pad.id for pad in pads]
    for duplicate in sorted({i for i in ids if ids.count(i) > 1}):
        warnings.append(f"pada id {duplicate} occurs {ids.count(duplicate)} times")
    for section in sections:
        for pad_id in section["listed"]:
            if pad_id not in ids:
                warnings.append(f"pada {pad_id} is in the index (section {section['id']}) but not in the body")

    front: list[dict] = []
    preface = page_path(pages_dir, PREFACE_PAGE)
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

    groups_path = ROOT / "data" / "raga_groups.json"
    groups = json.loads(groups_path.read_text(encoding="utf-8")) if groups_path.exists() else {}
    book = {"meta": {**META, "padCount": len(pads)},
            "sections": [{"id": s["id"], "title": s["title"], "pads": s["pads"]} for s in sections],
            "pads": [pad.as_dict(groups) for pad in pads], "front": front}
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
    global FALLBACK
    argv = list(argv)
    if "--fallback" in argv:
        at = argv.index("--fallback")
        FALLBACK = Path(argv[at + 1])
        del argv[at:at + 2]
    args = [a for a in argv[1:] if not a.startswith("--")]
    pages_dir = Path(args[0]) if args else ROOT / "corpus" / "final"
    book, uncertain, warnings = build(pages_dir, "--partial" in argv)
    text = dump(book)
    json.loads(text)
    (ROOT / "data").mkdir(exist_ok=True)
    (ROOT / "data" / "book.json").write_text(text, encoding="utf-8")
    (ROOT / "data" / "uncertain.json").write_text(json.dumps(uncertain, ensure_ascii=False, indent=1) + "\n",
                                                  encoding="utf-8")
    (ROOT / "data" / "unverified_pages.json").write_text(json.dumps(sorted(TAKEN_FROM_FALLBACK)) + "\n", encoding="utf-8")
    (ROOT / "web" / "data").mkdir(parents=True, exist_ok=True)
    (ROOT / "web" / "data" / "book.js").write_text("window.BOOK = " + text.rstrip("\n") + ";\n", encoding="utf-8")
    for warning in warnings:
        print("WARNING", warning)
    ragas = sorted({pad["raga"] for pad in book["pads"]})
    print(f"{len(book['sections'])} sections, {len(book['pads'])} padas, {len(ragas)} distinct raga strings, "
          f"{len(uncertain)} uncertain readings, {len(warnings)} warnings")


if __name__ == "__main__":
    main(sys.argv)

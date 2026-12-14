"""Build the reading app's ``book.json`` from the line-faithful page transcriptions.

    python3 build_book.py TX_DIR OCR_TSV_DIR OUT_JSON

``TX_DIR`` holds one text file per printed page (see ``SPEC_TRANSCRIBE.md``); ``OCR_TSV_DIR`` holds the
Tesseract TSV of the same pages, used only for the position of each line. The transcription keeps the
book's line breaks; this script joins the lines into paragraphs, keeps verse lines apart, recognises the
labelled sections of each kārikā (अवतरणिका, कारिका, भावानुवाद, प्रकाश, अनुवाद) and records where every
printed page begins, so that the app can show the scan of the page beside the text.
"""

from __future__ import annotations

import json
import re
import sys
from dataclasses import dataclass, field
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from geometry import align, read_tsv_lines

DEV = "०१२३४५६७८९"

# Pages that carry only a page number, and the chart spreads (one figure per PDF page).
BLANK = set(
    "s006a s008b s011a s013b s033b s043b s056b s057b s066b s086b s101b s108b s113b s148b s162b s163b".split()
)
CHARTS = {
    5: "महाप्रभुविरचितसाहित्य",
    9: "साकारब्रह्मवाद",
    10: "साकारब्रह्मवाद : चतुर्वर्णाधिकारक और सर्वाधिकारक",
    94: "शरणागति",
    114: "नवरत्नोपदेशद्वारा निवर्तनीया चिन्ता",
    128: "सिद्धान्तमुक्तावली अन्तर्गत आते विषय",
    149: "भक्तिमार्गीय जीव (पांच प्रकार)",
}

LABELS = {
    "अवतरणिका": "avat",
    "कारिका": "karika",
    "भावानुवाद": "bhav",
    "प्रकाश": "prakash",
    "दीपिका": "prakash",
    "विवृति": "prakash",
    "प्रकाशमंगलाचरण": "prakash",
    "दीपिकामंगलाचरण": "prakash",
    "विवृतिमंगलाचरण": "prakash",
    "प्रकाशोपक्रमः": "prakash",
    "प्रकाशोपसंहार": "prakash",
    "अनुवाद": "anuvad",
}
LABEL_RE = re.compile(r"^(" + "|".join(LABELS) + r")\s*:$")
SANSKRIT_KINDS = {"avat", "karika", "prakash"}


@dataclass
class Part:
    id: str
    title: str
    first: str  # first scan of the part
    kind: str = "text"  # text | prose | toc | index | front
    ns: str = (
        "body"  # page-number series: front matter and body are numbered separately
    )
    key: str = ""  # short prefix of the unit ids


# The parts of the book, in order, each starting at the named page.
PARTS = [
    Part("prakashan", "प्रकाशन", "s001a", "front", "front"),
    Part("granthparichay", "ग्रन्थपरिचय", "s002a", "prose", "front", "gp"),
    Part("vishayanukram", "विषयानुक्रमणिका", "s014a", "toc", "front"),
    Part("shastrarth", "शास्त्रार्थप्रकरण", "s028a", "text", "body", "sha"),
    Part("sarvanirnay", "सर्वनिर्णयप्रकरण", "s057a", "text", "body", "sar"),
    Part("vivekadhairyashray", "विवेकधैर्याश्रय", "s086a", "text", "body", "viv"),
    Part("navaratna", "नवरत्न", "s109a", "text", "body", "nav"),
    Part("siddhantamuktavali", "सिद्धान्तमुक्तावली", "s124a", "text", "body", "sid"),
    Part("bhaktivardhini", "भक्तिवर्धिनी", "s141a", "text", "body", "bha"),
    Part("uddhrit-vachan", "उद्धृतवचनानुक्रमणिका", "s159a", "index", "body"),
]


@dataclass
class Line:
    scan: str
    text: str
    off: int  # distance of the line's left edge from the page's left text margin (300 dpi pixels)
    roff: int  # distance of its right edge from the right margin
    gap: bool  # preceded by a blank line (or first on the page)
    first: bool  # first line of its page
    page: str = ""
    w: int = 0  # printed width of the line


@dataclass
class Builder:
    part: Part
    blocks: list[dict] = field(default_factory=list)
    units: list[dict] = field(default_factory=list)
    kind: str | None = None
    fresh_unit: bool = True
    seen_body: bool = False
    ids: set[str] = field(default_factory=set)


def page_lines(tx: Path, tsv_dir: Path, scan: str) -> tuple[list[Line], str]:
    raw = (tx / f"{scan}.txt").read_text(encoding="utf-8").splitlines()
    page = ""
    texts: list[str] = []
    gaps: list[bool] = []
    gap = True
    for r in raw:
        s = r.replace("‌", "").replace("‍", "").rstrip()
        if not s.strip():
            gap = True
            continue
        m = re.fullmatch(r"\[\[(.*)\]\]", s.strip())
        if m:
            page = m.group(1).strip()
            continue
        texts.append(s.strip())
        gaps.append(gap)
        gap = False
    boxes = read_tsv_lines(tsv_dir / f"{scan}.tsv")
    al = align(texts, boxes)
    # The type area stands at the same place on every left-hand and every right-hand page, so offsets are
    # measured from fixed margins (adjusted by a few pixels to what the page shows). A block set to a narrower
    # measure then reads as indented on both sides, also across a page turn.
    side_l, side_r = (245, 1460) if scan.endswith("a") else (155, 1368)
    x0s = sorted(b.x0 for b in al if b)
    x1s = sorted((b.x1 for b in al if b), reverse=True)
    left = next(
        (
            v
            for v in x0s
            if abs(v - side_l) <= 25 and sum(1 for u in x0s if v <= u <= v + 15) >= 3
        ),
        side_l,
    )
    right = next(
        (
            v
            for v in x1s
            if abs(v - side_r) <= 25 and sum(1 for u in x1s if v - 15 <= u <= v) >= 3
        ),
        side_r,
    )
    out = []
    for i, (t, b) in enumerate(zip(texts, al)):
        off, roff = (int(b.x0 - left), int(right - b.x1)) if b else (-999, -999)
        out.append(
            Line(scan, t, off, roff, gaps[i], i == 0, page, (b.x1 - b.x0) if b else 0)
        )
    return out, page


def join(a: str, b: str) -> str:
    """Join two printed lines of one paragraph."""
    if a.endswith("¬"):
        s = a[:-1] + b
    elif a.endswith("¬**") and b.startswith("**"):
        s = a[:-3] + b[2:]
    elif a.endswith("-") and not a.endswith(" -"):
        s = a + b
    else:
        s = a + " " + b
    return s.replace("** **", " ").replace("****", "")


def tidy(s: str, strip_bold: bool = False, title: bool = False) -> str:
    if strip_bold:
        s = s.replace("**", "")
    s = re.sub(r"\(\s+(?=\S)", "(", s)
    if not title:
        s = re.sub(r"\s+([।॥])", r"\1", s)
    s = re.sub(r"[ \t]+", " ", s)
    return s.strip()


def marker(line: Line) -> str:
    return f"⟦{line.scan}|{line.page}⟧"


def unit_id(b: Builder, verse_lines: list[str]) -> tuple[str, str]:
    nums = re.findall(r"॥\s*([०-९]+(?:\s*[-–]\s*[०-९]+)?)\s*॥", " ".join(verse_lines))
    label = nums[0] if len(nums) == 1 else (f"{nums[0]}–{nums[-1]}" if nums else "")
    base = (
        b.part.key
        + "-k"
        + (
            label.translate(str.maketrans(DEV, "0123456789"))
            .replace("–", "-")
            .replace(" ", "")
            or "x"
        )
    )
    uid, n = base, 2
    while uid in b.ids:
        uid = f"{base}-{n}"
        n += 1
    b.ids.add(uid)
    return uid, label


def close_units(b: Builder) -> None:
    """Give every unit its id, verse number and title once its blocks are known."""
    cur = None
    for blk in b.blocks:
        if blk["t"] == "unit":
            cur = blk
            cur["_v"], cur["_h"] = [], ""
        elif cur is not None:
            if blk["t"] == "v" and blk.get("k") == "karika":
                cur["_v"] += blk["l"]
            elif blk["t"] == "h" and blk.get("u") and not cur["_h"]:
                cur["_h"] = blk["x"]
    for blk in b.blocks:
        if blk["t"] != "unit":
            continue
        if "id" in blk:
            blk.pop("_v"), blk.pop("_h")
            b.ids.add(blk["id"])
            b.units.append(
                {
                    "id": blk["id"],
                    "n": "",
                    "title": blk.pop("_t"),
                    "p": blk.pop("_p", ""),
                }
            )
            continue
        uid, label = unit_id(b, blk.pop("_v"))
        head = blk.pop("_h")
        first = ""
        if not head:
            vs = [x for x in b.blocks[b.blocks.index(blk) :] if x["t"] == "v"]
            if vs:
                first = re.sub(
                    r"\^\([^)]*\)|⟦[^⟧]*⟧|॥[०-९\-– ]*॥|[।॥]", "", vs[0]["l"][0]
                ).strip()
        blk["id"] = uid
        b.units.append(
            {
                "id": uid,
                "n": label,
                "title": re.sub(r"\s*:$", "", head) or first,
                "p": blk.pop("_p", ""),
            }
        )


def is_candidate_quote(ln: Line) -> bool:
    """Set in from both margins: a quotation, a list item or an indented block."""
    if ln.off == -999:
        return False
    centred = ln.off > 60 and abs(ln.off - ln.roff) < 70
    return centred or (ln.off >= 150 and ln.roff >= 90)


def starts_paragraph(
    ln: Line, prev: Line | None, last: dict | None, k: str | None, want: str
) -> bool:
    if last is None or last["t"] != want or last.get("k") != k or prev is None:
        return True
    if ln.gap and not ln.first:
        return True
    if ln.off == -999 or prev.off == -999:
        return ln.off >= 60
    if ln.off > prev.off + 35:
        return True  # first-line indent
    if ln.off >= 60 and prev.roff > 200:
        return True  # the previous line ended short: its paragraph is over
    return bool(
        want == "bh" and ln.off >= 120 and re.search(r"॥[०-९\-– ]*॥?\**$", prev.text)
    )


def flowing(lines: list[Line]) -> list[bool]:
    """Which lines belong to justified running text (as against verse or list lines, which keep their breaks).

    Two neighbouring lines that end at the same right edge are running text; so is the short line that closes
    such a paragraph. Lines printed wholly in bold are quotations set as verse even when they are justified.
    """

    def bold(ln: Line) -> bool:
        return (
            ln.text.startswith("**")
            and ln.text.endswith("**")
            and ln.text.count("**") == 2
        )

    n = len(lines)
    # bold lines standing as a block of their own (blank line before and after) are a verse
    verse = [False] * n
    i = 0
    while i < n:
        if bold(lines[i]) and lines[i].gap:
            j = i
            while (
                j + 1 < n
                and bold(lines[j + 1])
                and not lines[j + 1].gap
                and lines[j + 1].scan == lines[i].scan
            ):
                j += 1
            if j + 1 >= n or lines[j + 1].gap or lines[j + 1].scan != lines[i].scan:
                for k in range(i, j + 1):
                    verse[k] = True
            i = j + 1
        else:
            i += 1

    def pair(x: int, y: int) -> bool:
        a, c = lines[x], lines[y]
        if (
            a.scan != c.scan
            or c.gap
            or a.off == -999
            or c.off == -999
            or verse[x]
            or verse[y]
        ):
            return False
        return abs(a.roff - c.roff) <= 15 and a.roff < 200 and a.w > 500 and c.w > 500

    n = len(lines)
    core = [False] * n
    for i in range(n - 1):
        if pair(i, i + 1):
            core[i] = core[i + 1] = True
    flow = core[:]
    for i in range(1, n):
        a, c = lines[i - 1], lines[i]
        if (
            not flow[i]
            and flow[i - 1]
            and a.scan == c.scan
            and not c.gap
            and c.off != -999
            and c.off <= a.off + 15
            and not verse[i]
        ):
            flow[i] = True
    return flow


def build_text(b: Builder, lines: list[Line]) -> None:
    """Parts made of kārikā units and prose (also the introductions, which have no labels)."""
    flow = flowing(lines)
    blocks = b.blocks
    prose_part = b.part.kind == "prose"
    prev: Line | None = None  # previous text line of the running paragraph
    i = 0
    while i < len(lines):
        ln = lines[i]
        text = ln.text
        last = blocks[-1] if blocks else None
        m = LABEL_RE.match(text)
        if not m and ln.gap and text in LABELS:
            m = re.match(
                r"(.+)", text
            )  # the print leaves the colon out in a few places
        if m and ln.off < 60:
            k = LABELS[m.group(1)]
            if k in ("avat", "karika") and b.fresh_unit:
                blocks.append({"t": "unit", "_p": ln.page})
                b.fresh_unit = False
            if k in ("bhav", "prakash", "anuvad"):
                b.fresh_unit = True
            if ln.first:
                blocks.append({"t": "pg", "s": ln.scan, "n": ln.page})
            blocks.append({"t": "lab", "x": m.group(1), "k": k})
            b.kind, b.seen_body, prev = k, True, None
            i += 1
            continue
        if text.startswith("==") and text.endswith("=="):
            # an underlined heading, possibly printed over two lines
            j = i
            parts = []
            while (
                j < len(lines)
                and lines[j].text.startswith("==")
                and lines[j].text.endswith("==")
            ):
                parts.append(tidy(lines[j].text[2:-2], strip_bold=True))
                j += 1
                if parts[-1].endswith(":"):
                    break
            nxt = LABEL_RE.match(lines[j].text) if j < len(lines) else None
            opens = bool(nxt and LABELS[nxt.group(1)] in ("avat", "karika"))
            if opens and b.fresh_unit:
                blocks.append({"t": "unit", "_p": ln.page})
                b.fresh_unit = False
            if ln.first:
                blocks.append({"t": "pg", "s": ln.scan, "n": ln.page})
            blk = {"t": "h", "x": " ".join(parts)}
            if opens:
                blk["u"] = 1
            elif b.kind:
                blk["k"] = b.kind
            blocks.append(blk)
            b.seen_body, prev = True, None
            i = j
            continue
        if re.fullmatch(r"[.…· ]+", text):
            # a row of dots: the print's mark for verses left out of this abridgement
            if ln.first:
                blocks.append({"t": "pg", "s": ln.scan, "n": ln.page})
            blk = {"t": "sep"}
            if b.kind:
                blk["k"] = b.kind
            blocks.append(blk)
            prev = None
            i += 1
            continue
        centred = ln.off > 60 and abs(ln.off - ln.roff) < 70
        plain_text = text.replace("**", "")
        banner = (
            centred
            and plain_text.startswith("॥")
            and plain_text.endswith("॥")
            and b.kind not in ("karika", "bhav")
            and len(plain_text) < 70
        )
        listed = bool(
            re.match(r"[०-९]+\.\s", plain_text)
        )  # a numbered list on a title page
        verse_end = plain_text.endswith(("।", "॥")) and not plain_text.startswith("॥")
        in_title = bool(
            last
            and last["t"] == "h1"
            and last["x"] != "ग्रन्थपरिचय"
            and centred
            and not ln.first
            and len(plain_text) < 60
            and not verse_end
        )
        if not listed and (
            banner
            or in_title
            or (not b.seen_body and (centred or ln.off == -999 or ln.first))
        ):
            if ln.first:
                blocks.append({"t": "pg", "s": ln.scan, "n": ln.page})
            if plain_text == "ग्रन्थपरिचय" and b.part.kind == "text":
                # the introduction to one of the texts: listed in the contents like a kārikā
                blocks.append(
                    {
                        "t": "unit",
                        "id": b.part.key + "-parichay",
                        "_t": "ग्रन्थपरिचय",
                        "_p": ln.page,
                    }
                )
            blk = {"t": "h1", "x": tidy(text, strip_bold=True, title=True)}
            if text.startswith("("):
                blk["sub"] = 1
            blocks.append(blk)
            if banner or in_title:
                b.kind, b.fresh_unit, prev = None, True, None
            if prose_part and not plain_text.startswith("॥"):
                b.seen_body = (
                    True  # an introduction has one title; what follows is its text
                )
            i += 1
            continue
        b.seen_body = True
        k = b.kind
        if k == "karika":
            if last and last["t"] == "v":
                # one verse block per कारिका label, also when it runs on over a page turn
                last["l"].append((marker(ln) if ln.first else "") + tidy(text, True))
            else:
                if ln.first:
                    blocks.append({"t": "pg", "s": ln.scan, "n": ln.page})
                blocks.append({"t": "v", "l": [tidy(text, True)], "k": "karika"})
            i += 1
            continue
        strip = k in SANSKRIT_KINDS
        if k == "bhav":
            if starts_paragraph(ln, prev, last, k, "bh"):
                blocks.append(
                    {
                        "t": "bh",
                        "x": (marker(ln) if ln.first else "") + tidy(text, True),
                        "k": "bhav",
                    }
                )
            else:
                last["x"] = join(
                    last["x"], (marker(ln) + " " if ln.first else "") + tidy(text, True)
                )
            prev = ln
            i += 1
            continue
        lone_item = bool(re.match(r"\([कखगघचछ०-९]+\)", plain_text)) and (
            i + 1 >= len(lines)
            or lines[i + 1].gap
            or lines[i + 1].first
            or not is_candidate_quote(lines[i + 1])
        )
        if is_candidate_quote(ln) and not flow[i] and not lone_item:
            j = i + 1
            while (
                j < len(lines)
                and is_candidate_quote(lines[j])
                and not flow[j]
                and not lines[j].gap
                and not lines[j].first
                and not LABEL_RE.match(lines[j].text)
            ):
                j += 1
            group = lines[i:j]
            blk = {
                "t": "q",
                "l": [
                    (marker(g) if g.first else "") + tidy(g.text, strip) for g in group
                ],
            }
            if all(g.off > 60 and abs(g.off - g.roff) < 70 for g in group):
                blk["c"] = 1
            if k:
                blk["k"] = k
            blocks.append(blk)
            prev = None
            i = j
            continue
        if starts_paragraph(ln, prev, last, k, "p"):
            blk = {"t": "p", "x": (marker(ln) if ln.first else "") + tidy(text, strip)}
            if k:
                blk["k"] = k
            blocks.append(blk)
        else:
            last["x"] = join(
                last["x"], (marker(ln) + " " if ln.first else "") + tidy(text, strip)
            )
            if ln.off >= 60 and not ln.first:
                last["in"] = (
                    1  # a block set in from the margin (a list item, a summary)
                )
        prev = ln
        i += 1


def build_front(b: Builder, lines: list[Line]) -> None:
    """Title page and imprint: every printed line stays a line."""
    for ln in lines:
        if ln.first:
            b.blocks.append({"t": "pg", "s": ln.scan, "n": ln.page})
        if ln.scan.endswith("a"):
            b.blocks.append({"t": "h1", "x": tidy(ln.text, True, title=True)})
        elif b.blocks and b.blocks[-1]["t"] == "q" and not ln.gap:
            b.blocks[-1]["l"].append(tidy(ln.text, True))
        else:
            b.blocks.append({"t": "q", "l": [tidy(ln.text, True)]})


def build_table(b: Builder, lines: list[Line]) -> None:
    """Contents pages and the index of quotations: rows with ` | ` between the columns."""
    for ln in lines:
        if ln.first:
            b.blocks.append({"t": "pg", "s": ln.scan, "n": ln.page})
        text = ln.text
        last = b.blocks[-1] if b.blocks else None
        if " | " in text or text.startswith("| "):
            cells = [tidy(c, True) for c in re.split(r"\s*\|\s*", text)]
            if (
                text.startswith("| ")
                and len(cells) == 2
                and not re.fullmatch(r"[०-९\-– ,]+|पृष्ठ", cells[1])
            ):
                b.blocks.append({"t": "row", "c": [cells[1]], "th": 1})
            else:
                b.blocks.append({"t": "row", "c": cells})
        elif "अनुक्रमणिका" in text or "संकेतसूची" in text:
            b.blocks.append({"t": "h1", "x": tidy(text, True)})
        elif (
            b.part.kind == "index"
            and text.startswith("(")
            and last
            and last["t"] == "row"
            and not last.get("th")
        ):
            last["src"] = tidy(
                text, True
            )  # the source of the quotation, printed under it
        else:
            b.blocks.append({"t": "row", "c": [tidy(text, True)], "th": 1})


def main() -> None:
    tx, tsv_dir, out = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
    scans = [f"s{n:03d}{h}" for n in range(1, 164) for h in "ab"]
    starts = {p.first: p for p in PARTS}
    parts_out: list[dict] = []
    scan_list: list[dict] = []
    cur: Builder | None = None
    pending: list[Line] = []
    missing: list[str] = []

    def flush() -> None:
        nonlocal pending
        if cur is None:
            return
        kind = cur.part.kind
        (
            build_table
            if kind in ("toc", "index")
            else build_front
            if kind == "front"
            else build_text
        )(cur, pending)
        pending = []

    def finish() -> None:
        if cur is None:
            return
        flush()
        close_units(cur)
        mine = [s for s in scan_list if s["part"] == cur.part.id and s["n"]]
        pages = f"{mine[0]['n']}–{mine[-1]['n']}" if mine else ""
        parts_out.append(
            {
                "id": cur.part.id,
                "title": cur.part.title,
                "kind": cur.part.kind,
                "pages": pages,
                "units": cur.units,
                "blocks": cur.blocks,
            }
        )

    for scan in scans:
        if scan in starts:
            finish()
            cur = Builder(starts[scan])
        if cur is None:
            continue
        num = int(scan[1:4])
        if num in CHARTS:
            if scan.endswith("a"):
                flush()
                cur.blocks.append({"t": "fig", "s": f"c{num:03d}", "x": CHARTS[num]})
            continue
        if scan in BLANK:
            continue
        if not (tx / f"{scan}.txt").exists():
            missing.append(scan)
            continue
        lines, page = page_lines(tx, tsv_dir, scan)
        if not lines:
            continue  # a page that carries only its number
        scan_list.append({"s": scan, "n": page, "ns": cur.part.ns, "part": cur.part.id})
        pending.extend(lines)
        if cur.part.kind in ("toc", "index"):
            flush()
    finish()

    book = {
        "meta": {
            "over": "तत्त्वार्थदीपनिबन्धान्तर्गत",
            "title": "संक्षिप्तशास्त्रार्थप्रकरण",
            "by": "गोस्वामी श्याम मनोहर",
            "imprint": "प्रथम संस्करण : वि.सं.२०७०",
            "note": "यह पाठ मुद्रित ग्रन्थके पृष्ठोंसे यन्त्रद्वारा पढ़कर पंक्ति-पंक्ति उतारा गया है; इसमें भूल रह सकती है. किसी भी स्थानपर सन्देह हो तो पृष्ठ संख्या दबाकर मुद्रित पृष्ठ देख लें : प्रमाण वही है.",
        },
        "parts": parts_out,
        "scans": scan_list,
    }
    out.write_text(
        json.dumps(book, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )
    nb = sum(len(p["blocks"]) for p in parts_out)
    print(
        f"{len(parts_out)} parts, {len(scan_list)} pages, {nb} blocks, {sum(len(p['units']) for p in parts_out)} units; missing: {len(missing)}"
    )
    if missing:
        print(" ".join(missing))


if __name__ == "__main__":
    main()

"""Two repairs of Chromium's PDF output that make its text layer read exactly as printed. Neither changes what is
seen on the page (book/README.md shows how that was checked).

1. Merge /ActualText spans with the glyphs they interleave with, so that PDFium reads each cluster once.

   Chromium (Skia's PDF backend) draws one glyph per text-showing operator, each placed with `dx dy Td`, and wraps
   every cluster whose glyphs do not map one-to-one to characters (conjuncts, reph, some vowel signs) in
   `/Span <</ActualText (…)>> BDC … EMC`. PDFium, the text engine of Chrome's viewer and of Android's PDF renderer,
   sorts the text objects of a line by their origin x before it reads them, and it de-duplicates the ActualText of
   a span only while the span's objects stay adjacent in that order. A mark glyph (a vowel sign below or above, a
   reph) is placed at its attachment point, and that origin can lie a fraction of a point to the right of the
   origin of the glyph that follows the cluster (अद्भुत: the ु of द्भु sits 0.03 pt right of त; જે,: the comma
   after જે is kerned 0.7 pt left of the ે). Sorting then puts the following glyph inside the span, PDFium emits
   the span's text twice ("अद्भुतद्भु"), and the line can no longer be found in its text.

   Within each text object (BT … ET) the glyph runs are grouped so that the x ranges of consecutive groups do not
   overlap. A group of more than one unit is written as a single ActualText span whose text is the concatenation
   of its units' texts (their own ActualText, or the ToUnicode text of a plain glyph): exactly the characters those
   glyphs show, in reading order. Glyph positions and drawing are not touched.

2. Remove text that Chromium draws outside the clip rectangle of the page body.

   Chromium lays the pages out as one long strip and paints each page from it, clipped to the page's content area.
   The first line of the next page begins exactly at the page boundary, so the ink of its tall vowel signs, which
   rises above its line box, reaches into the previous page; Chromium then draws that whole line on the previous
   page as well, below the clip. Only the tip of a vowel sign is visible there (a speck at the foot of the page),
   but the whole line enters the text layer of the wrong page. A text object whose every glyph origin (baseline)
   lies outside the clip rectangle it is drawn in cannot be a line of that page, so it is removed.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field

import pymupdf

WHITESPACE = b"\x00\t\n\x0c\r "
UNKNOWN = float("inf")
DELIMS = b"()<>[]{}/%"


@dataclass
class Op:
    op: str
    operands: list
    raw: bytes  # the bytes of this operation, including the whitespace before it


def tokenize(data: bytes):
    """Yield (kind, value, start, end) for the tokens of a content stream."""
    i, n = 0, len(data)
    while i < n:
        c = data[i]
        if c in WHITESPACE:
            i += 1
            continue
        if c == 0x25:  # % comment
            j = data.find(b"\n", i)
            i = n if j < 0 else j + 1
            continue
        start = i
        if data.startswith(b"<<", i):
            yield ("dict_open", None, start, i + 2)
            i += 2
        elif data.startswith(b">>", i):
            yield ("dict_close", None, start, i + 2)
            i += 2
        elif c == 0x3C:  # <hex>
            j = data.index(b">", i)
            yield ("hex", data[i + 1:j], start, j + 1)
            i = j + 1
        elif c == 0x28:  # (literal)
            depth, j = 0, i
            while j < n:
                ch = data[j]
                if ch == 0x5C:
                    j += 2
                    continue
                if ch == 0x28:
                    depth += 1
                elif ch == 0x29:
                    depth -= 1
                    if depth == 0:
                        break
                j += 1
            yield ("lit", data[i + 1:j], start, j + 1)
            i = j + 1
        elif c in (0x5B, 0x5D, 0x7B, 0x7D):
            yield ("punct", chr(c), start, i + 1)
            i += 1
        elif c == 0x2F:  # /Name
            j = i + 1
            while j < n and data[j] not in WHITESPACE and data[j] not in DELIMS:
                j += 1
            yield ("name", data[i + 1:j].decode("latin-1"), start, j)
            i = j
        else:
            j = i
            while j < n and data[j] not in WHITESPACE and data[j] not in DELIMS:
                j += 1
            word = data[i:j].decode("latin-1")
            if re.fullmatch(r"[+-]?(\d+\.?\d*|\.\d+)", word):
                yield ("num", float(word), start, j)
            elif word in ("true", "false", "null"):
                yield ("const", word, start, j)
            else:
                yield ("op", word, start, j)
            i = j


def parse_ops(data: bytes) -> tuple[list[Op], bytes]:
    ops: list[Op] = []
    operands: list = []
    stack: list[list] = []
    last_end = 0
    for kind, value, start, end in tokenize(data):
        if kind == "op":
            if stack:  # an operator inside an array or dict: not valid content, keep it as an operand
                stack[-1].append(("op", value))
                continue
            ops.append(Op(value, operands, data[last_end:end]))
            operands = []
            last_end = end
        elif kind in ("dict_open",) or (kind == "punct" and value in "[{"):
            stack.append([("open", data[start:end])])
        elif kind == "dict_close" or (kind == "punct" and value in "]}"):
            inner = stack.pop() if stack else []
            item = ("group", inner)
            (stack[-1] if stack else operands).append(item)
        else:
            (stack[-1] if stack else operands).append((kind, value))
    return ops, data[last_end:]


def actual_text_of(op: Op) -> str | None:
    """The ActualText of a BDC operation, or None."""
    if op.op != "BDC" or len(op.operands) < 2 or op.operands[1][0] != "group":
        return None
    items = op.operands[1][1]
    for k, item in enumerate(items):
        if item == ("name", "ActualText") and k + 1 < len(items):
            kind, value = items[k + 1]
            if kind == "hex":
                raw = bytes.fromhex(re.sub(rb"\s", b"", value).decode("ascii"))
            elif kind == "lit":
                raw = unescape_literal(value)
            else:
                return None
            if raw.startswith(b"\xfe\xff"):
                return raw[2:].decode("utf-16-be", errors="replace")
            return raw.decode("latin-1")
    return None


def unescape_literal(s: bytes) -> bytes:
    out, i = bytearray(), 0
    esc = {ord("n"): 10, ord("r"): 13, ord("t"): 9, ord("b"): 8, ord("f"): 12}
    while i < len(s):
        c = s[i]
        if c == 0x5C and i + 1 < len(s):
            d = s[i + 1]
            if d in esc:
                out.append(esc[d])
                i += 2
            elif 0x30 <= d <= 0x37:
                j = i + 1
                while j < len(s) and j < i + 4 and 0x30 <= s[j] <= 0x37:
                    j += 1
                out.append(int(s[i + 1:j], 8) & 0xFF)
                i = j
            elif d in (0x0A, 0x0D):
                i += 2
            else:
                out.append(d)
                i += 2
        else:
            out.append(c)
            i += 1
    return bytes(out)


def parse_tounicode(cmap: bytes) -> dict[int, str]:
    table: dict[int, str] = {}
    text = cmap.decode("latin-1")
    for block in re.findall(r"beginbfchar(.*?)endbfchar", text, re.S):
        for src, dst in re.findall(r"<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]*)>", block):
            table[int(src, 16)] = utf16(dst)
    for block in re.findall(r"beginbfrange(.*?)endbfrange", text, re.S):
        for lo, hi, rest in re.findall(r"<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*(\[[^\]]*\]|<[0-9A-Fa-f]*>)", block):
            lo_i, hi_i = int(lo, 16), int(hi, 16)
            if rest.startswith("["):
                for k, dst in enumerate(re.findall(r"<([0-9A-Fa-f]*)>", rest)):
                    table[lo_i + k] = utf16(dst)
            else:
                base = int(rest[1:-1] or "0", 16)
                for k in range(hi_i - lo_i + 1):
                    table[lo_i + k] = utf16(f"{base + k:04X}")
    return table


def utf16(hexstr: str) -> str:
    if not hexstr:
        return ""
    s = bytes.fromhex(hexstr).decode("utf-16-be", errors="replace")
    return s.replace("\x00", "")


@dataclass
class Unit:
    ops: list[Op]  # without the span's own BDC/EMC
    text: str
    xs: list[float] = field(default_factory=list)
    span_ops: tuple[Op, Op] | None = None  # the original BDC and EMC, if this unit is a span


def rewrite_bt(ops: list[Op], fonts: dict[str, dict[int, str]]) -> tuple[list[bytes], int]:
    """Rewrite the operations of one BT … ET block; return the new raw pieces and the number of merged spans."""
    units: list[Unit | Op] = []  # Units, or barrier Ops that end a run (Tm, unknown operators, other marks)
    tm = [1.0, 0.0, 0.0, 1.0, 0.0, 0.0]
    line = [0.0, 0.0]  # start of the current line in text space, relative to the Tm
    font: dict[int, str] = {}
    pending: list[Op] = []  # operations waiting for the next glyph
    span: list | None = None  # [bdc op, inner ops, text, xs, nesting depth, sets its own Tm]

    def origin_x() -> float:
        return tm[4] + tm[0] * line[0] + tm[2] * line[1]

    def glyph_text(op: Op) -> str:
        out = []
        for kind, value in op.operands:
            if kind == "hex":
                b = bytes.fromhex(re.sub(rb"\s", b"", value).decode("ascii"))
                for k in range(0, len(b) - 1, 2):
                    out.append(font.get((b[k] << 8) | b[k + 1], ""))
        return "".join(out)

    for op in ops:
        if op.op == "Tf" and op.operands and op.operands[0][0] == "name":
            font = fonts.get(op.operands[0][1], {})
        if span is None and op.op == "BDC":
            text = actual_text_of(op)
            if text is not None:
                units.extend(pending)
                pending = []
                span = [op, [], text, [], 0, False]
                continue
        if span is not None and op.op in ("BDC", "BMC"):
            span[4] += 1
        if span is not None and op.op == "EMC":
            if span[4] == 0:
                bdc, inner, text, xs, _, new_run = span
                inner.extend(pending)
                pending = []
                if new_run:  # the span sets the text matrix itself: it starts a new run
                    units.append(Op("", [], b""))
                units.append(Unit(ops=inner, text=text, xs=xs or [UNKNOWN], span_ops=(bdc, op)))
                span = None
                continue
            span[4] -= 1
        if op.op == "Tm" and len(op.operands) == 6 and all(k == "num" for k, _ in op.operands):
            tm = [v for _, v in op.operands]
            line = [0.0, 0.0]
        elif op.op in ("Td", "TD") and len(op.operands) == 2 and all(k == "num" for k, _ in op.operands):
            line[0] += op.operands[0][1]
            line[1] += op.operands[1][1]
        if op.op == "Tj":
            pending.append(op)
            x = origin_x()
            if span is not None:
                span[1].extend(pending)
                span[3].append(x)
            else:
                units.append(Unit(ops=list(pending), text=glyph_text(op), xs=[x]))
            pending = []
            continue
        barrier = op.op not in ("Td", "TD", "Tf", "Tc", "Tw", "Tz", "TL", "Ts", "Tr", "g", "G", "rg", "RG", "k",
                                "K", "cs", "CS", "sc", "SC", "scn", "SCN", "gs", "BDC", "BMC", "EMC")
        if span is not None:
            span[1].extend(pending)
            span[1].append(op)
            pending = []
            if op.op == "Tm" and not span[3]:
                span[5] = True
            elif barrier:
                span[3].append(UNKNOWN)  # geometry this rewriter does not model: never merge this span
            continue
        if barrier or op.op in ("BDC", "BMC", "EMC"):
            units.extend(pending)
            pending = []
            units.append(op)
            continue
        pending.append(op)
    if span is not None:  # unbalanced marked content: leave the block as it is
        return [op.raw for op in ops], 0
    units.extend(pending)

    # Group the units of each run (between barriers) so that the x ranges of consecutive groups do not overlap:
    # PDFium's sort by origin x then keeps every group's objects together.
    out: list[bytes] = []
    merges = 0
    run: list[list[Unit]] = []

    def lo(g: list[Unit]) -> float:
        return min(x for u in g for x in u.xs)

    def hi(g: list[Unit]) -> float:
        return max(x for u in g for x in u.xs)

    def mergeable(g: list[Unit]) -> bool:
        return all(x != UNKNOWN for u in g for x in u.xs)

    def emit_run():
        nonlocal merges
        for g in run:
            if len(g) == 1:
                u = g[0]
                if u.span_ops:
                    out.append(u.span_ops[0].raw)
                    out.extend(o.raw for o in u.ops)
                    out.append(u.span_ops[1].raw)
                else:
                    out.extend(o.raw for o in u.ops)
                continue
            merges += 1
            text = "".join(u.text for u in g)
            hexed = ("FEFF" + text.encode("utf-16-be").hex().upper()) if text else ""
            out.append(f"\n/Span<</ActualText <{hexed}> >> BDC".encode("latin-1"))
            for u in g:
                out.extend(o.raw for o in u.ops)
            out.append(b"\nEMC")
        run.clear()

    for u in units:
        if isinstance(u, Op):
            emit_run()
            out.append(u.raw)
            continue
        run.append([u])
        while len(run) >= 2 and mergeable(run[-1]) and mergeable(run[-2]) and lo(run[-1]) < hi(run[-2]):
            last = run.pop()
            run[-1].extend(last)
    emit_run()
    return out, merges


def mat_mul(m: list[float], n: list[float]) -> list[float]:
    """m × n for PDF matrices [a b c d e f]."""
    a, b, c, d, e, f = m
    A, B, C, D, E, F = n
    return [a * A + b * C, a * B + b * D, c * A + d * C, c * B + d * D, e * A + f * C + E, e * B + f * D + F]


def apply(m: list[float], x: float, y: float) -> tuple[float, float]:
    return (m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5])


def text_origins(block: list[Op]) -> list[tuple[float, float]]:
    """Origins of the glyphs of a BT block in text space after its Tm (Chromium uses Tm, Td and Tj only)."""
    tm = [1.0, 0.0, 0.0, 1.0, 0.0, 0.0]
    line = [0.0, 0.0]
    out = []
    for op in block:
        nums = [v for k, v in op.operands if k == "num"]
        if op.op == "Tm" and len(nums) == 6:
            tm, line = nums, [0.0, 0.0]
        elif op.op in ("Td", "TD") and len(nums) == 2:
            line = [line[0] + nums[0], line[1] + nums[1]]
        elif op.op in ("Tj", "TJ"):
            out.append(apply(tm, line[0], line[1]))
        elif op.op in ("T*", "'", '"'):
            return []  # leading-based positioning is not modelled: never remove such a block
    return out


def rewrite_stream(data: bytes, fonts: dict[str, dict[int, str]], tolerance: float = 1.0) -> tuple[bytes, int, int]:
    """Rewrite one content stream: returns the new bytes, the number of merged spans and of removed text objects.

    `bound` is a device-space rectangle that contains the current clip region: rectangular clips intersect it, any
    other clip leaves it as it is (the real clip is then smaller, so text outside `bound` is still invisible).
    Without a rectangular clip there is no bound and nothing is removed.
    """
    ops, tail = parse_ops(data)
    out: list[bytes] = []
    merges = removed = 0
    block: list[Op] | None = None
    bt_raw = b""
    ctm = [1.0, 0.0, 0.0, 1.0, 0.0, 0.0]
    bound: tuple[float, float, float, float] | None = None
    stack: list[tuple[list[float], tuple[float, float, float, float] | None]] = []
    path: list[tuple[float, float, float, float]] | None = []  # rectangles of the current path; None = not rects
    pending_clip = False
    bt_ctm, bt_bound = ctm, bound
    for op in ops:
        if block is not None:
            if op.op != "ET":
                block.append(op)
                continue
            origins = [apply(bt_ctm, x, y) for x, y in text_origins(block)]
            if bt_bound is not None and origins and all(
                    not (bt_bound[0] - tolerance <= x <= bt_bound[2] + tolerance
                         and bt_bound[1] - tolerance <= y <= bt_bound[3] + tolerance) for x, y in origins):
                removed += 1  # drop BT … ET entirely; the marked content around it stays balanced
            else:
                pieces, n = rewrite_bt(block, fonts)
                out.append(bt_raw)
                out.extend(pieces)
                out.append(op.raw)
                merges += n
            block = None
            continue
        if op.op == "BT":
            block, bt_raw, bt_ctm, bt_bound = [], op.raw, ctm, bound
            continue
        out.append(op.raw)
        nums = [v for k, v in op.operands if k == "num"]
        if op.op == "q":
            stack.append((ctm, bound))
        elif op.op == "Q":
            if stack:
                ctm, bound = stack.pop()
        elif op.op == "cm" and len(nums) == 6:
            ctm = mat_mul(nums, ctm)
        elif op.op == "re" and len(nums) == 4 and path is not None:
            x, y, w, h = nums
            pts = [apply(ctm, x, y), apply(ctm, x + w, y), apply(ctm, x, y + h), apply(ctm, x + w, y + h)]
            path.append((min(p[0] for p in pts), min(p[1] for p in pts), max(p[0] for p in pts), max(p[1] for p in pts)))
        elif op.op in ("m", "l", "c", "v", "y", "h"):
            path = None
        elif op.op in ("W", "W*"):
            pending_clip = True
        elif op.op in ("n", "f", "F", "f*", "S", "s", "B", "B*", "b", "b*"):
            if pending_clip and path is not None and len(path) == 1:
                r = path[0]
                bound = r if bound is None else (max(bound[0], r[0]), max(bound[1], r[1]),
                                                  min(bound[2], r[2]), min(bound[3], r[3]))
            pending_clip = False
            path = []
    if block is not None:
        out.append(bt_raw)
        out.extend(op.raw for op in block)
    out.append(tail)
    return b"".join(out), merges, removed


def fix_document(doc: pymupdf.Document) -> dict:
    """Rewrite every page's content streams in place. Returns counts for the report."""
    cache: dict[int, dict[int, str]] = {}
    total = {"merged_spans": 0, "removed_text_objects": 0, "pages_changed": 0}
    for page in doc:
        fonts: dict[str, dict[int, str]] = {}
        for xref, _ext, _type, _base, name, _enc, *_ in page.get_fonts(full=True):
            if xref not in cache:
                kind, value = doc.xref_get_key(xref, "ToUnicode")
                table = {}
                if kind == "xref":
                    table = parse_tounicode(doc.xref_stream(int(value.split()[0])))
                cache[xref] = table
            fonts[name] = cache[xref]
        contents = page.get_contents()
        if len(contents) != 1:
            page.clean_contents()  # one stream, so that the graphics state is tracked across all of it
            contents = page.get_contents()
        changed = False
        for cx in contents:
            new, merges, removed = rewrite_stream(doc.xref_stream(cx), fonts)
            if merges or removed:
                doc.update_stream(cx, new)
                total["merged_spans"] += merges
                total["removed_text_objects"] += removed
                changed = True
        total["pages_changed"] += changed
    return total

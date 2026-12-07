"""Who made each pada: the poet's signature (chhāp, છાપ) in its closing lines, or a credit printed with it.

usage: python3 tools/poets.py [--review OUT.md] [--candidates]

The rules are in data/poets.json (what each signature looks like, credits, vetoes, doubtful cases; its "about"
says how they are read). tools/build_data.py calls attribute_all() and stores the result as pads[].poet (the
name in Gujarati, "" when no poet is identified). Nothing here changes a letter of the text.

  --review OUT.md   writes the review for the owner: each poet with the number of padas, example signature lines
                    and every pada with its line; the padas with no poet; the doubtful cases with the reason
  --candidates      the second, independent pass: for every pada with no poet, every word of its closing lines
                    that could be a name (quoted, or ending in દાસ, or a known name in another form), so that a
                    missed signature shows up; and for every pada with a poet, a check that the line given as
                    evidence is one of the pada's closing lines and holds a form of that name
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RULES = ROOT / "data" / "poets.json"
QUOTES = "“”\"‘’"


def load_rules() -> dict:
    return json.loads(RULES.read_text(encoding="utf-8"))


def closing_lines(pad: dict) -> list[str]:
    """The last stanza and what is printed after it (credits, centred lines); with a one-line last stanza, the
    stanza before it too. A prose piece: its last paragraph."""
    body = [b for b in pad["body"] if b["k"] in ("v", "c", "p", "n") and not (b["k"] == "n" and b.get("en"))]
    last_v = max((i for i, b in enumerate(body) if b["k"] == "v"), default=-1)
    lines: list[str] = []
    if last_v < 0:
        return [b["t"] for b in body[-1:]]
    start = last_v
    if len(body[last_v]["l"]) < 2:
        start = max((i for i in range(last_v) if body[i]["k"] == "v"), default=last_v)
    for b in body[start:]:
        if b["k"] == "v":
            lines.extend(text for text, _ in b["l"])
        else:
            lines.append(b["t"])
    return lines


def _compile(rules: dict) -> dict[str, list[re.Pattern]]:
    return {pid: [re.compile(p) for p in poet["patterns"]] for pid, poet in rules["poets"].items()}


def attribute(pad: dict, rules: dict, compiled: dict | None = None) -> dict:
    """{'poet': id or '', 'line': evidence, 'how': 'signature'|'credit'|'', 'doubtful': [candidate, reason] or None}"""
    compiled = compiled or _compile(rules)
    pid = pad["id"]
    if pid in rules["assign"]:
        poet, line = rules["assign"][pid]
        return {"poet": poet, "line": line, "how": "credit", "doubtful": None}
    lines = closing_lines(pad)
    found: dict[str, str] = {}
    # the last line that carries a signature decides, and within it the earliest match
    for line in reversed(lines):
        hits = []
        for poet, pats in compiled.items():
            starts = [m.start() for p in pats for m in [p.search(line)] if m]
            if starts:
                hits.append((min(starts), poet))
        if hits:
            for _, poet in sorted(hits):
                found.setdefault(poet, line)
            break
    if pid in rules["veto"]:
        return {"poet": "", "line": "", "how": "", "doubtful": [", ".join(rules["poets"][p]["gu"] for p in found) or "—",
                                                                 rules["veto"][pid]]}
    if pid in rules["doubtful"]:
        return {"poet": "", "line": "", "how": "", "doubtful": rules["doubtful"][pid]}
    if len(found) > 1:
        names = ", ".join(rules["poets"][p]["gu"] for p in found)
        raise SystemExit(f"pada {pid}: more than one signature ({names}) in one line; decide it in data/poets.json")
    if found:
        poet, line = next(iter(found.items()))
        return {"poet": poet, "line": line, "how": "signature", "doubtful": None}
    for pattern, candidate, reason in rules.get("doubtfulPatterns", []):
        for line in lines:
            if re.search(pattern, line):
                m = re.search(pattern, line)
                a = max(0, m.start() - 60)
                bit = ("…" if a else "") + line.strip()[a:a + 120] + ("…" if a + 120 < len(line.strip()) else "")
                return {"poet": "", "line": line, "how": "", "doubtful": [candidate, reason + ": '" + bit + "'"]}
    return {"poet": "", "line": "", "how": "", "doubtful": None}


def attribute_all(pads: list[dict], rules: dict | None = None) -> list[dict]:
    rules = rules or load_rules()
    compiled = _compile(rules)
    return [attribute(p, rules, compiled) for p in pads]


def poet_name(result: dict, rules: dict) -> str:
    return rules["poets"][result["poet"]]["gu"] if result["poet"] else ""


def excerpt(line: str, rules: dict, poet: str, width: int = 150) -> str:
    """The evidence as shown in the review: the whole line, or around the name when the line is a long paragraph."""
    line = line.strip()
    if len(line) <= width:
        return line
    at = 0
    names = [rules["poets"][poet]["gu"]] if poet else []
    for p in (rules["poets"][poet]["patterns"] if poet else []) + [re.escape(n) for n in names]:
        m = re.search(p, line)
        if m:
            at = m.start()
            break
    a = max(0, at - width // 2)
    return ("…" if a else "") + line[a:a + width] + ("…" if a + width < len(line) else "")


def review(book: dict, rules: dict) -> str:
    pads = book["pads"]
    res = attribute_all(pads, rules)
    by_poet: dict[str, list[tuple[dict, dict]]] = {}
    for pad, r in zip(pads, res):
        if r["poet"]:
            by_poet.setdefault(r["poet"], []).append((pad, r))
    order = sorted(by_poet, key=lambda p: (-len(by_poet[p]), rules["poets"][p]["gu"]))
    with_poet = sum(len(v) for v in by_poet.values())
    doubtful = [(pad, r) for pad, r in zip(pads, res) if r["doubtful"]]
    none = [pad for pad, r in zip(pads, res) if not r["poet"] and not r["doubtful"]]
    out = ["# Poets of the padas: review", "",
           "Śrī Vallabha Yaśogāna Mādhurī, 724 padas. Made by `tools/poets.py` from the rules in `data/poets.json`.", "",
           "**How a poet was identified.** Only from the book itself: the poet's signature (chhāp, છાપ) in the closing "
           "lines of the pada, or a credit line printed with it (\"રચયિતા …\", \"… કૃત\"). Nothing was attributed from "
           "outside knowledge, and no letter of any pada was changed. A name below is a signature as printed: two padas "
           "with the same name may be by different people of that name (the book does not say), and two names may be one "
           "person (the book does not say that either). Spelling variants and the forms with દાસ or જન are listed under "
           "one name only where the book itself shows they are one signature; each case is explained below the name.",
           "",
           "**How it was checked.** Every closing stanza was read once to write the rules; then a second, separate pass "
           "(`python3 tools/poets.py --candidates`) listed for every pada without a poet each word of its closing lines "
           "that could be a name (anything in quotes, any word ending in દાસ, any name of the list in another place), "
           "and for every pada with a poet checked that its evidence line is a closing line of that pada and holds a form "
           "of the name. The tables below give that line for every pada, so each attribution can be checked by eye.", "",
           f"**Counts.** {len(order)} poets; {with_poet} padas with a poet; {len(pads) - with_poet} without "
           f"({len(doubtful)} of them doubtful, listed with the reason; the app shows no poet for those).", "",
           "| poet | padas | how it is written |", "|---|---:|---|"]
    for p in order:
        poet = rules["poets"][p]
        out.append(f"| {poet['gu']} | {len(by_poet[p])} | {poet.get('note', '').split('.')[0] if poet.get('note') else 'as printed'} |")
    out.append("")
    for p in order:
        poet = rules["poets"][p]
        items = by_poet[p]
        out += [f"## {poet['gu']} ({len(items)} padas)", ""]
        if poet.get("note"):
            out += [poet["note"], ""]
        out += ["Examples: " + "; ".join(f"pada {pad['id']}: “{excerpt(r['line'], rules, p)}”" for pad, r in items[:3]), "",
                "| pada | evidence (" + ("signature line" if any(r["how"] == "signature" for _, r in items) else "credit") + ") |",
                "|---|---|"]
        for pad, r in items:
            out.append(f"| {pad['id']} | {excerpt(r['line'], rules, p)}{' *(credit)*' if r['how'] == 'credit' else ''} |")
        out.append("")
    out += [f"## Doubtful cases ({len(doubtful)}): no poet is shown in the app", "",
            "| pada | possible name | why it is not certain |", "|---|---|---|"]
    for pad, r in doubtful:
        out.append(f"| {pad['id']} | {r['doubtful'][0]} | {r['doubtful'][1]} |")
    out += ["", f"## Padas with no identified poet ({len(none)})", "",
            "No signature or credit in the closing lines (many are signed only 'દાસ', a servant, which is not a name), "
            "or the piece is prose or a modern hymn without a name:", "",
            ", ".join(p["id"] for p in none), ""]
    return "\n".join(out)


NAMEISH = re.compile(r"[઀-૿]+દાસ[઀-૿]*")


def candidates(book: dict, rules: dict) -> str:
    """The second pass: what could be a missed name, and a check of every evidence line."""
    pads = book["pads"]
    res = attribute_all(pads, rules)
    all_forms = [re.compile(p) for poet in rules["poets"].values() for p in poet["patterns"]]
    out = []
    for pad, r in zip(pads, res):
        lines = closing_lines(pad)
        if r["poet"]:
            if r["how"] == "signature":
                pats = [re.compile(p) for p in rules["poets"][r["poet"]]["patterns"]]
                if r["line"] not in lines or not any(p.search(r["line"]) for p in pats):
                    out.append(f"CHECK {pad['id']}: evidence is not a closing line holding the name: {r['line']}")
            else:
                text = json.dumps(pad, ensure_ascii=False)
                if r["line"] not in text:
                    out.append(f"CHECK {pad['id']}: credit not found in the pada: {r['line']}")
            continue
        words = set()
        for line in lines:
            words.update(m.group(0) for m in NAMEISH.finditer(line) if m.group(0) not in ("દાસ",))
            words.update(re.findall("[" + QUOTES + r"]\s*([^" + QUOTES + r"]{1,25}?)\s*[" + QUOTES + "]", line))
            words.update(m.group(0) for p in all_forms for m in [p.search(line)] if m)
        note = f" (doubtful: {r['doubtful'][0]})" if r["doubtful"] else ""
        if words:
            out.append(f"NAME? {pad['id']}{note}: {', '.join(sorted(words))} | {' / '.join(l.strip() for l in lines)[-160:]}")
    return "\n".join(out)


def main(argv: list[str]) -> None:
    book = json.loads((ROOT / "data" / "book.json").read_text(encoding="utf-8"))
    rules = load_rules()
    if "--review" in argv:
        path = Path(argv[argv.index("--review") + 1])
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(review(book, rules), encoding="utf-8")
        print("wrote", path)
    if "--candidates" in argv:
        print(candidates(book, rules))
    res = attribute_all(book["pads"], rules)
    n = sum(1 for r in res if r["poet"])
    print(f"{len({r['poet'] for r in res if r['poet']})} poets, {n} padas with a poet, {len(res) - n} without "
          f"({sum(1 for r in res if r['doubtful'])} doubtful)", file=sys.stderr)


if __name__ == "__main__":
    main(sys.argv)

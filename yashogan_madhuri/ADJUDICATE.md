# Adjudication brief — settling the differences between two independent readings

Every page of the book has now been read twice, blind, by different readers on differently cut images:

- `corpus/final/p-NNN.txt` — the first reading after a verifier proofread it against the page (the text that will
  be published);
- `corpus/r3/p-NNN.txt` — a second, independent blind reading. Nobody has checked it. It never gets edited.

Where the two agree, the text is taken as established. You settle the places where they differ, by looking at
the printed page. `TRANSCRIPTION.md` is the rule book for what a correct page file is (the letter-exact rule,
the characters, the markup, the images and `tools/zoom.py`); read it first.

## What you have for each page

1. The differences between the readings. Produce the list yourself, from the project directory:
   `python3 tools/compare_readings.py corpus/final corpus/r3 corpus/diff_r3 --names final second NNN [NNN …]`
   and read `corpus/diff_r3/p-NNN.md` (no file = no differences). Kinds: `WORD` (letters or digits differ, or a
   word is in one reading only), `SPACING` (same letters, divided differently), `PUNCT` (different daṇḍas,
   quotation marks, hyphens on the same word).
2. `corpus/hints/p-NNN.md`, if it exists: places where the printed index and the body of the book give the first
   line of a pada differently. The print itself is inconsistent there, so most of these are correct as
   transcribed; but a real misreading shows up in this list too. Check the words on your page only.
3. Every `⟨?⟩` still in `corpus/final/p-NNN.txt`.
4. The verifier's log `corpus/notes/p-NNN.md` (what was already examined and why), the page images
   (`scan/tiles/`, `scan/tiles_b/`, `scan/strips/`) and `tools/zoom.py`.

## Procedure

For every item of lists 1–3:

1. Find the place on the page (the tiles' red ruler gives the height in percent) and enlarge the word itself with
   `python3 -I tools/zoom.py PAGE TOP BOTTOM LEFT RIGHT` until the reading is beyond doubt — a single word can be
   enlarged ten times. Where a shape is ambiguous, compare it with the same akshara elsewhere on the same page.
2. Decide what is printed. Neither reading has authority; nor does the sense of the word, the metre, the machine
   readings or your memory of the kirtan. Odd spellings and evident misprints stay as printed.
3. If `corpus/final/p-NNN.txt` is wrong, correct it — only that word, with the Edit tool. Never touch
   `corpus/r3`. If a word present in only one reading turns out to be a whole printed line the other reader
   skipped or doubled, restore the line exactly.
4. A `⟨?⟩` is kept only where two different readings remain genuinely possible after the highest enlargement.
   Where the mark is there merely because a letter is weakly inked, a speck sits nearby or a stray stroke is
   printed, and the reading itself is not in doubt, remove the mark (a `%% ` remark under the line may stay).
5. Record every item in `corpus/notes/adjudication/p-NNN.md`:

```
# p-NNN adjudication
items: N · final corrected: M · left uncertain: U

| # | kind | final had | second has | printed | verdict | evidence |
|---|------|-----------|------------|---------|---------|----------|
| 1 | WORD | તેં | તૈં | તૈં | second | two strokes above ત; zoom 40–46 / 30–45 |
| 2 | PUNCT | યામ । | યામ ॥ | યામ । | final | one bar |
| 3 | HINT | પ્રત સમય | (index: પ્રાત સમય) | પ્રાત સમય | corrected | ા stem present; zoom … |
| 4 | UNCERTAIN | બંનેમાં⟨?⟩ | – | બંનેમાં | mark removed | weak inking only |
```

Verdicts: `final` (the published text was right; nothing changed), `second` (the second reading was right; final
corrected), `other` (both wrong; final corrected to what is printed), `open` (cannot be decided; `⟨?⟩` set),
and for hints `as printed` or `corrected`, for marks `mark removed` or `mark kept`.

Count honestly: these verdicts are how the accuracy of the published text is measured.

## What the first two rounds learned about this book

The book is set in more than one typeface, so never carry a letter shape from one page to another: compare a
doubtful akshara with clear instances of both candidates **on the same page**.

- **ઇ / ઈ** — the most frequent disagreement. Short ઇ ends in a short flick at the top; long ઈ carries a tall arc
  that bends over to the right and comes down, like the hook of ી. Both rise above the other letters.
- **Anusvāra or speck** — a real anusvāra is as large and as black as the others on its line and sits where the
  typeface puts it. A dot that is clearly smaller, greyer, higher or off to the side is a speck and is not
  transcribed. A full-size dot in the right place is transcribed even when the word is odd with it.
- **જ્જ / જજ** — a જ that has lost its rising stroke and runs into the next જ is the conjunct (નિજ્જન, વ્રજ્જન,
  લજ્જા, ઉજ્જત); two complete letters that only touch are two letters.
- **ે / ૈ and ો / ૌ** — count the strokes at the highest enlargement; the second stroke is often fine or broken.
- **ઘ / ધ** — readers describe the difference differently because it changes with the typeface. Decide only by
  comparison with sure instances on the page (ધામ, ધર, સાધન against ઘર, રઘુ, મેઘ). The print does have ધ where the
  sense wants ઘ, and the reverse: keep what is printed.
- **દૃ** — printed in several ways: a taller દ with a hooked top, a દ with a stroke below, or plainly દ (દષ્ટિ) or
  દે (દેષ્ટિ) by the printer's slip. Write the form that is there; દ્ર with its slanted stroke (દ્રઢ) is different
  again.
- **સ્ત્ર / સ્ર / શ્ર** — three different shapes in this type (સ્ત્ર has two diagonal strokes).

Two padas (438, 439) and their index entries are printed in Devanagari; both readers transliterate them letter
for letter into Gujarati characters, and so do you.

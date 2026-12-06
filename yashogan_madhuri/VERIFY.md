# Verification brief — settling the text of a page

You are the second, independent reader of pages that another reader has already transcribed blind. Your result,
`corpus/final/p-NNN.txt`, is the text that goes into the book and the app, so it has to be right akshara by
akshara. `TRANSCRIPTION.md` is the rule book for what a correct page file is (the letter-exact rule, the
characters, the markup); read it first. This brief says how to verify.

## What you have for each page

- `corpus/r2/p-NNN.txt` — the first reader's transcription. Good, not perfect: expect a handful of wrong mātrās
  per page, an occasional wrong or missing word, and layout marks to adjust.
- A comparison of that transcription with three machine (Tesseract) readings. Produce it yourself, from the
  project directory: `python3 tools/compare.py corpus/r2 corpus/diff_r2 NNN [NNN …]`, then read
  `corpus/diff_r2/p-NNN.md`. It lists every word that no machine reading confirms, with what the machines read
  there, and words the machines have that the transcription lacks.
  The machines are a different kind of witness, not an authority: they are bad at digits, at conjuncts and at
  quotation marks, and they systematically read ૈ as ે and ૌ as ો. So a listed word is often correct as
  transcribed — but every listed word must be looked at, because that is also where the first reader's real
  mistakes are. And because the machines share some of the first reader's weaknesses, **agreement between them
  proves nothing about ે/ૈ, ો/ૌ, િ/ી, ુ/ૂ or a missing anusvāra**: those you check yourself on every line.
- The page images: your reading tiles are `scan/tiles_b/p-NNN_tK.jpg` (cut at different heights from the first
  reader's set), the overview strips `scan/strips/p-NNN_a.jpg` / `_b.jpg`, and `tools/zoom.py` for anything
  (see `TRANSCRIPTION.md`, "Reading a page").

## Procedure, one page at a time

1. Run the comparison and read the report. Open the overview strips for the layout.
2. **Proofread the whole page from the images.** Go through your tiles in order. For each printed line, read the
   line from the image first — akshara by akshara, mātrā by mātrā — and only then look at the transcribed line
   and compare. Reading the transcription first makes the eye see what it expects. Check deliberately, on every
   line, the confusable pairs listed in `TRANSCRIPTION.md`, the daṇḍas and verse numbers, the quotation marks,
   and the word spacing. Check that no printed line is missing and none is doubled (tile overlaps), especially at
   the top and bottom of the page and across tile boundaries.
3. **Settle every word in the comparison report.** For each listed word, zoom until the reading is beyond doubt
   (a word-sized crop with LEFT RIGHT gives up to five times enlargement) and decide. Do the same for every
   `⟨?⟩` the first reader left and for every "possible omission".
4. **Check the layout marks**: `### ` on every pada heading and only there, `## ` on section headings, `> ` on
   exactly the lines printed indented, empty lines exactly where the print has a gap, `¶ ` at paragraph starts,
   the `@page` line's printed page number (pdf pages 28–317: printed = pdf − 27).
5. Write the settled page to `corpus/final/p-NNN.txt` and the log to `corpus/notes/p-NNN.md`.

## Rules of judgement

- The printed page is the only authority. Not the first reader, not the machines, not what the word "should" be,
  not your memory of the kirtan. If the print has an odd spelling or an evident misprint, the odd form stays in
  the text and you note it in the log under "Suspected misprints".
- Change the transcription only for what you can see. Every change needs a zoom crop that shows it.
- If, at the highest enlargement, a reading still cannot be decided, keep the more likely reading, put `⟨?⟩`
  directly after the word, and describe both possibilities in the log. An honest `⟨?⟩` is worth more than a
  confident guess; an unnecessary one costs the owner a look at the book, so do not scatter them.
- `%% ` remark lines of the first reader are dropped from the final file unless they record something a later
  reader needs (a sticker, handwriting, a printing defect); move the rest of their content into the log.

## The log, `corpus/notes/p-NNN.md`

```
# p-NNN
tiles read: K (set B) · report words examined: N · changes: M · left uncertain: U

## Changes
- L12: `તેં` → `તૈં` — two strokes above ત (zoom 40–46)

## Report words kept as transcribed
- L9 `બરનૌં`, L10 `ટારૈ`, … (a list; one line is enough when nothing needs saying)

## Suspected misprints (printed form kept)
- L5 `ભિત્` — sense wants ભીત

## Still uncertain
- L13 `વિચારે⟨?⟩` — a hook under વ that may be ૃ or a blemish
```

Line numbers are those of the final file. Empty sections are omitted. Keep it factual and short.

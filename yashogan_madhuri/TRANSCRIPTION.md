# Transcription brief — શ્રી વલ્લભ યશોગાન માધુરી

The book is a 318-page scan (3rd edition, V.S. 2068 / 2012) of kirtans in praise of Śrī Vallabhācārya: Braj-bhāṣā
padas (and, near the end, some Gujarati ones and Gujarati prose) printed in **Gujarati script**. The scan has no
text layer. The goal is a letter-exact Unicode transcription of every page, which is then verified against the
page images by other readers. Nothing is corrected, normalised, modernised or translated at this stage.

Pdf pages: 1 cover · 2 title · 3 edition · 4 preface · 5–27 index (અનુક્રમણિકા) · 28–317 body (printed pages
૧–૨૯૦, so printed page = pdf page − 27) · 318 back cover.

## Reading a page

Three kinds of image exist for every pdf page `NNN` (zero-padded):

- **Overview strips** `scan/strips/p-NNN_a.jpg` (top 54 % of the page) and `_b.jpg` (bottom 54 %): the whole width
  at low enlargement. Use them for the *layout* only: which lines are indented, where the gaps between stanzas
  are, what is centred, where a heading or a picture sits.
- **Reading tiles** `scan/tiles/p-NNN_t1.jpg`, `_t2.jpg`, … (usually six; `scan/tiles/index.tsv` gives the count
  per page): the text is read from these. A tile is one horizontal band of the page, five or six printed lines,
  enlarged about 2.5 times and shown as **two rows: the left part of the band on top, the right part of the same
  band underneath**. The two parts overlap in the middle of the line, so a few words appear in both rows; a
  printed line is read from the top row and continued in the bottom row at the same height. Consecutive tiles
  overlap by more than one printed line; transcribe each printed line once. `scan/tiles_b/` holds a second set
  cut at different heights.
- **Zoom on demand**: `python3 -I tools/zoom.py PAGE TOP BOTTOM [LEFT RIGHT]`, run from the project directory,
  enlarges any band (percent of the page height; with LEFT RIGHT also a part of the width, up to ten times) and
  prints the path of the crop to open with the Read tool. Use it for a single word or akshara that the tile
  leaves in doubt.

The red numbers down the left edge of every strip, tile and zoom crop are **percent of the page height**; they
tell you where you are on the page and what to pass to `zoom.py`.

## The letter-exact rule

Transcribe what is printed, akshara by akshara. The printer's spelling is inconsistent and stays inconsistent:
ઓર/ઔર, હે/હૈ, સુરત/સૂરત, રૂ/રુ, ઈ/ઇ, શ્રીવલ્લભ / શ્રી વલ્લભ are all kept exactly as each occurrence is printed.
Do not "fix" grammar, metre, sandhi or apparent misprints, and do not supply words from memory of a kirtan you
know: the printed page is the only authority. If you are convinced something is a misprint, still give the printed
form and add a remark line (`%% sic: …`) directly under it.

Easily confused pairs to check deliberately on every line:
િ / ી · ુ / ૂ · ે / ૈ · ો / ૌ · ં present or absent · ઃ (visarga) vs `:` (colon) · ઇ / ઈ · ઉ / ઊ ·
ર્ (reph, the hook above) present or absent · ૃ vs ્ર (કૃ / ક્ર) · દૃ (દ + ૃ, as in દૃષ્ટિ, દૃઢ) vs દ્દ vs દ્ર ·
હૃ (હ + ૃ, as in હૃદય) vs હ્ર · રુ / રૂ (the two forms of ર with u) · જ્જ vs જજ · ત્ત vs ત · દ / ઘ / ધ · પ / ષ · ભ / મ · ટ / ઢ / ડ ·
ન / ત · વ / ય · સ / રા · conjuncts (ક્ષ, જ્ઞ, ત્ત, દ્ધ, દ્વ, દ્ય, હ્ય, હ્મ, હ્ર, શ્ર, શ્વ, ષ્ટ, ષ્ઠ, સ્ત્ર, ત્ર, ક્ત, પ્ત, ન્ન, લ્લ) ·
digits ૧ ૨ ૩ ૪ ૫ ૬ ૭ ૮ ૯ ૦.

## Characters

- Unicode NFC, Gujarati block. No Devanagari letters; no ZWJ / ZWNJ.
- A visible halant at the end of a word is a plain virama: `લલિતમ્`.
- Single daṇḍa `।` (U+0964) and double daṇḍa `॥` (U+0965): never ASCII `|`. A pair of vertical bars is always one
  `॥`. Verse numbers are written as printed, in Gujarati digits: `॥૧॥`.
- Quotation marks as printed, using `“ ” ‘ ’` (the print often mixes them, e.g. `“રસિક’` — keep the mix).
- Avagraha `ઽ`. Visarga `ઃ` in words, also at the end of a word (પ્રાતઃ, દુઃખ, નમઃ); `:` only where a colon is
  punctuation.
- Two single quotation marks printed side by side are one double mark: `‘‘` → `“`, `’’` → `”`.
- Hyphen `-` for a short stroke, en dash `–` (U+2013) for any longer dash; never `—`.
- Conjunct or two letters: a half-form has lost its right-hand stem or is fused into the next letter (જ્જ, ત્ત,
  લ્લ); two complete letters that merely touch are two letters (નિજજન). Write what the shapes show.
- Ink specks, dust and show-through are not transcribed. If a speck could be an anusvāra or a mātrā, decide at
  high zoom (a real dot is as black and as large as the others on the line); if it stays open, mark `⟨?⟩`.
- A printed form that Unicode cannot spell (two vowel signs on one letter, a stray stroke inside a word) or a
  letter that did not ink fully: give the plain reading, mark `⟨?⟩`, and describe what is printed in a `%% `
  remark on the next line.
- In this typeface રુ (ર with a small hook) and રૂ (a ૩-like form with a descending curl) are distinct, as are
  ઘ (open, with a notch) and ધ (a small loop at the top left), and ઇ / ઈ; દૃ (દ with ૃ) is easily mistaken for
  દ્દ or a plain દ.
- Words are separated by one space, as printed: joined words stay joined, separated words stay separated. Extra
  spacing used only to justify a line is not reproduced. No space before `।` `॥` unless the print clearly has
  one… in doubt put a single space before the daṇḍa, as the print usually does.
- Other punctuation (`, ; ? ! - –`, brackets, `…`) as printed.

## Output: one file per page, `corpus/r2/p-NNN.txt`

First line: `@page NNN printed=P` where P is the printed page number in ASCII digits (`-` if the page has none).
Then the page from top to bottom, **one printed line per text line**, each line starting with one of these marks
or with no mark at all:

| mark | meaning |
|---|---|
| *(none)* | an ordinary line that starts at the left margin of the text block: a verse line, or a continuation line of a prose paragraph |
| `> ` | a verse line printed **indented or pushed to the right** (the second half or the continuation of the verse line above it) |
| `### ` | the heading of a pada, verbatim: `### પદ-૭ રાગ ભૈરવ` (single spaces; include everything printed in the heading line, e.g. a tāla or a title) |
| `## ` | a section heading (the bold titles such as પ્રાતઃ સ્મરણના પદો, ★ વંદનાના પદો ★ — the stars are not transcribed) |
| `= ` | any other centred or display line: invocations (`= ॥ શ્રી હરિ ॥`), the book title, a poet's name under a pada, signatures, imprint lines |
| `¶ ` | the first line of a prose paragraph (following lines of that paragraph have no mark) |
| `^ ` | a footnote line at the foot of the page |
| `[[ચિત્ર]]` | an illustration or ornament large enough to be part of the page design (line on its own) |
| `%% ` | a remark of yours; not part of the book |

**Empty lines.** Always one empty line before a `### ` or `## ` heading (unless it is the first line of the
page) and never one directly after a heading. Between verse lines, an empty line wherever the print leaves more
space than between the lines of one stanza — a small but consistent extra gap counts — and none where the
spacing is uniform. One empty line between prose paragraphs and around `= ` display lines that stand apart.
Never two empty lines in a row. `%% ` remarks go directly under the line they concern.

Index pages (pdf 5–27) are tables. Section headings as `## `; every entry as one line
`NUMBER | FIRST LINE | PAGE`, e.g. `૩૨ | (અ) શ્રી લક્ષ્મણ ભૂપકુમાર | ૧૨`. The dotted leaders are dropped; the number
and page are in Gujarati digits exactly as printed; text such as `(અ)` or `–ચોખરા` that is printed in the entry
stays in the middle field. An entry that wraps onto a second printed line is still one line.

Not transcribed: the page border and corner ornaments, scanner shadows, show-through of the reverse side (faint
mirrored text), handwriting (pen circles, stars, ticks, underlines, notes), stickers pasted on the page. Mention a
sticker or handwriting once in a `%% ` remark. The printed page number goes only in the `@page` line.

Uncertainty: if after zooming a reading is still not certain, give your best reading followed immediately by
`⟨?⟩` (e.g. `નિકામ⟨?⟩`). Never guess silently and never leave a gap.

## Example (pdf page 30, printed page 3, beginning)

```
@page 030 printed=3
### પદ-૭ રાગ ભૈરવ
શ્રી વલ્લભ નામ રટુ રસના નિત્ય રહો સૂરત જીય આઠો યામ ।
નિરખનયન સકલ સુંદરતા શ્રવણ સુનકીરતિ ગુનગ્રામ ॥૧॥

પુષ્પપ્રસાદ સુવાસ નાસિકા લેહુ ઉગાર સદા સુખ ધામ ।
સેવા કરૂં ચરણ કર મેરે, વાર વાર હું કરૂં પ્રણામ ॥૨॥

દુઃખ સંસાર છુડાવન સુખ નિધિ આનંદ કંદ ભક્ત વિશ્રામ ।
“રસિક” શિરોમણિ દીન જાનકે, શીશ બિરાજો પૂરણ કામ ॥૩॥

### પદ-૮ રાગ ભૈરવ
નમો શ્રી વલ્લભાધીશ કમલ યુગલે સદા
> વસતુ મમ હૃદયં વિવિધ ભાવરસ વલિતમ ।
```

# શ્રી વલ્લભ યશોગાન માધુરી — digital edition: plan and contracts

Source: a 318-page image-only scan of the third edition (V.S. 2068 / 2012; editor શ્રી વલ્લભ પાદ પદ્મ મિલિન્દ,
publisher શ્રી વલ્લભી મંડળ). 721 numbered padas in praise of Śrī Vallabhācārya, mostly Braj-bhāṣā printed in
Gujarati script, grouped in sections, each with a rāga heading; a 23-page index of first lines; a preface and a
closing prose piece in Gujarati.

What is being made, from one verified text:

1. **The verified text** — every page transcribed letter-exact in Unicode Gujarati and checked against the page
   images (`corpus/final/p-NNN.txt`, markup in `TRANSCRIPTION.md`).
2. **Three renderings of that one text** — Gujarati (as printed), Hindi (Devanagari) and Hinglish (plain Roman).
   These are *script conversions* (lipyantar), made by rule from the verified Gujarati; the words are never changed
   and nothing is translated or paraphrased.
3. **A searchable PDF book** in each script, typeset afresh, with contents, first-line index and bookmarks.
4. **An offline Android app (APK)** to browse, search in any of the three scripts, read, mark favourites and share a
   kirtan as text or as an image.

## Directory layout and ownership

```
yashogan_madhuri/
  TRANSCRIPTION.md    brief for the page readers
  DESIGN.md           this file
  scan/               page images (not committed)
  corpus/r1/          machine readings (Tesseract)       corpus/r2/   blind reading by an Opus agent
  corpus/final/       verified pages                     corpus/notes/ verifier logs
  tools/              python: strips, zoom, compare, build_data
  data/book.json      structured book built from corpus/final        (contract below)
  lib/translit.js     script conversion + search keys, one source of truth for app, PDF and tests
  web/                the app itself: static HTML/CSS/JS, runs from file:// with no build step
  android/            Gradle project wrapping web/ in a WebView; share bridge
  book/               PDF typesetting pipeline
  research/           notes written during research
  dist/               built APK and PDFs (not committed)
```

## Contract 1 — `data/book.json`

All text is Gujarati script exactly as printed. UTF-8, NFC.

```jsonc
{
  "meta": {
    "title": "શ્રી વલ્લભ યશોગાન માધુરી",
    "editor": "શ્રી વલ્લભ પાદ પદ્મ મિલિન્દ",
    "publisher": "શ્રી વલ્લભી મંડળ",
    "edition": "આવૃત્તિ ત્રીજી · વિ.સં. ૨૦૬૮ · ઈ.સ. ૨૦૧૨",
    "edition_hi": "…", "edition_en": "…",       // the same edition line written in Hindi and in English
    "invocation": ["શ્રી વિરહાનલ ચરણ કમલરેણુભ્યો નમઃ", "॥ શ્રી વલ્લભ યશોગાન માધુરી ॥"],
                                      // the display lines printed at the head of the body, above the first section
    "editionNotes": [ { "gu": "…", "hi": "…", "en": "…" } ],
                                      // facts about this digital text for the page about the edition, in three languages
    "padCount": 724
  },
  "sections": [                       // in book order
    { "id": 1, "title": "પ્રાતઃ સ્મરણના પદો", "sub": "", "pads": ["1", "2", "3"] }
                                      // sub: a subtitle printed under the section heading in the body; usually ""
  ],
  "pads": [                           // in book order
    {
      "id": "7",                      // unique: the pada number in ASCII, plus a/b for (અ)/(બ) sub-numbers: "32a"
      "no": "૭",                      // the number as printed, e.g. "૩૨ (અ)"
      "section": 1,                   // id of its section; sections are those of the printed index
      "label": "",                    // a display heading printed above the pada heading (e.g. "ચોખરા વધાઈ"); usually ""
      "heading": "પદ-૭ રાગ ભૈરવ",      // the printed heading, verbatim
      "raga": "ભૈરવ",                  // from the heading, as printed; "" when the heading names none
      "ragaGroup": "ભૈરવ",             // the name under which the rāga is listed for browsing (variant spellings
                                      // and tāla suffixes of one rāga share a group); "" when there is no rāga
      "title": "",                    // heading text that is not a rāga (e.g. "માહાત્મ્ય વધાઈ", "વિનંતી"); usually ""
      "page": 3,                      // printed page on which the pada begins
      "first": "શ્રી વલ્લભ નામ રટુ રસના નિત્ય રહો સૂરત જીય આઠો યામ",   // first verse line without its closing daṇḍa
      "body": [                       // blocks in reading order
        { "k": "v", "l": [ ["શ્રી વલ્લભ નામ રટુ … આઠો યામ ।", 0], ["નિરખનયન … ગુનગ્રામ ॥૧॥", 0] ] },
        { "k": "v", "l": [ ["નમો શ્રી વલ્લભાધીશ કમલ યુગલે સદા", 0], ["વસતુ મમ હૃદયં … વલિતમ ।", 1] ] },
        { "k": "c", "t": "a centred line (title, poet's name, refrain note)" },
        { "k": "p", "t": "a prose paragraph, lines joined" }
      ]
    }
  ],
  "front": [ { "title": "પ્રાક્કથન", "body": [ { "k": "p", "t": "…" } ] } ]   // preface and other prose
}
```

Other block kinds: `{"k": "n", "t": "…"}` is a footnote. An editorial note of this edition (there are two, under
the padas whose printed number is a slip) is an `n` block that also carries `"hi"` and `"en"`: its wording in
Hindi and in English, to be shown as written instead of a script conversion of the Gujarati. About a quarter of the padas have no rāga; some headings
carry a title instead; two long sākhīs run over several pages; pada 721 is prose.

A `v` block is one stanza; each line is `[text, indent]` where indent 1 means the line is printed indented as the
continuation of the line above. Consumers must tolerate any mixture of block kinds in a pada, a missing rāga, and
padas of one line or of sixty.

## Contract 2 — `lib/translit.js`

One dependency-free file in UMD form so the same source runs under Node (`require`) and as a classic
`<script src>` in a WebView opened from `file://` (global `Translit`). No ES-module syntax, no `fetch`, no build.

```
Translit.toDevanagari(gu)      Gujarati → Devanagari, exact and reversible (codepoint mapping)
Translit.toGujarati(text)      Devanagari → Gujarati (for queries typed in Hindi)
Translit.toRoman(gu)           Gujarati → Hinglish: plain ASCII Roman as Hindi speakers type kirtan lyrics
Translit.toIAST(gu)            Gujarati → IAST with diacritics (precise; optional display)
Translit.convert(gu, script)   script ∈ "gu" | "hi" | "en" | "iast"
Translit.detectScript(text)    "gu" | "hi" | "en"
Translit.searchKey(text)       text in any of the three scripts → a folded phonetic key; the same word typed in
                               Gujarati, in Hindi or in any usual Roman spelling yields the same key
```

Rules and their justification are documented in `lib/TRANSLIT.md`; tests run with `node --test lib/`.

## Contract 3 — the web app and its host

`web/index.html` must work, with every feature except native sharing, when opened directly from disk in a desktop
browser (`file://`), so it uses classic scripts only: `web/data/book.js` assigns `window.BOOK = {…}` (generated
from `data/book.json`), `web/lib/translit.js` is a copy of `lib/translit.js`, fonts are loaded by `@font-face`
from `web/fonts/`. No network requests of any kind, no analytics, no CDN.

The Android host injects `window.AndroidBridge` (absent in a browser; the app must then fall back to the Web Share
API, the clipboard API or a download):

```
AndroidBridge.shareText(text, subject)                    Android share sheet with text/plain
AndroidBridge.shareImage(base64Png, fileName, caption)    share sheet with image/png (+ caption as EXTRA_TEXT)
AndroidBridge.saveImage(base64Png, fileName)              save into Pictures via MediaStore; returns nothing
AndroidBridge.copyText(text)                              clipboard
AndroidBridge.appVersion()                                versionName string
AndroidBridge.setTheme("light"|"sepia"|"dark")            optional: system bar colours follow the page theme
AndroidBridge.setCanGoBack(bool)                          optional: the page says whether it can still go back, so the
                                                          system back gesture leaves the app from the home screen
AndroidBridge.setKeepScreenOn(bool)                       optional: keep the screen awake while a pada is open
```

Results of share, save and copy come back through `window.onAndroidResult(action, ok, message)`. The page checks
`typeof AndroidBridge.x === "function"` before calling an optional method.

The host calls `window.onAndroidBack()` on the system back gesture; the app returns `true` if it consumed it
(closed a sheet, went up one level) and `false` to let the activity finish.

## Product requirements for the app

- Browse by section (the book's own sections, in order), by rāga, by first line (alphabetical in the chosen
  script) and by pada number; favourites; recently opened.
- Search as you type across all padas, in Gujarati, Hindi or Roman, tolerant of the usual Roman spelling variation
  (shri/shree/sri, vallabh/vallabha, badhai/vadhai is *not* folded). A number finds the pada of that number.
  Results show the matching line with the match highlighted.
- Reader: the pada in the chosen script (Gujarati / Hindi / Hinglish), optional second script underneath each
  line, font size control, light / sepia / dark themes, previous / next, favourite toggle.
- Share: as text (in the script on screen, with the pada number, rāga and book title), or as an image — a
  well-designed card rendered on a canvas with the bundled fonts, previewed before sharing; also copy and save.
- Interface language follows the chosen script (Gujarati / Hindi / English labels).
- About screen credits the printed edition (title, editor, publisher, edition) and explains that Hindi and
  Hinglish are script conversions of the printed Gujarati text. No personal phone numbers or addresses from the
  book are reproduced.
- Everything works offline; nothing leaves the device unless the user shares it.

## Verification policy

Three witnesses of every page: the machine reading (Tesseract, three configurations), a blind reading by an Opus
agent, and a verifier agent that settles every disagreement on enlarged crops of the page and proofreads the whole
page. The printed index (first line, pada number and page of every pada) is transcribed separately and used as an
independent cross-check of the body. A sample of pages is read blind a second time to estimate the residual error
rate. Readings that stay uncertain are listed for the owner with page and line, never silently resolved.

## App specification (web/)

Plain HTML, CSS and JavaScript, no framework, no build step, no network. Files: `index.html`, `app.css`,
`app.js` (may be split into a few classic scripts), `lib/translit.js` (copy of `../lib/translit.js`),
`data/book.js` (generated), `fonts/` (Noto Serif Gujarati and Noto Serif Devanagari, regular and bold, with the
OFL licence text), `icons/`. Designed for a phone held upright (360–430 CSS px wide); usable on a tablet and in a
desktop browser.

Navigation (hash routes, real history entries so the system back gesture walks back):

- `#/` Home: the title, a search field, and four ways in — વિભાગ (sections), રાગ (rāgas), પ્રથમ પંક્તિ (first
  lines A–Z), પસંદ (favourites) — plus "continue reading" (the last pada opened) and recently opened padas.
- `#/section/N`, `#/raga/NAME`: lists of padas (number, first line, rāga).
- `#/pad/ID`: the reader.
- `#/search?q=…`: results while typing (debounced), each with pada number, rāga and the matching line, the match
  highlighted; a bare number offers that pada first. Empty and no-result states are designed, not blank.
- `#/about`: the printed edition's credits; how this edition was made and verified; what Hindi and Hinglish are
  (script conversions, by rule, of the printed Gujarati); licences of the fonts.

Reader: heading (pada number and rāga, both as printed), the text block by block — stanzas with their indented
continuation lines, centred lines, prose — in the chosen script; an optional second script shown smaller under
each line; controls for script (ગુજરાતી · हिन्दी · Hinglish), text size (six steps that scale the whole interface, remembered), theme (light,
sepia, dark; the phone's dark mode is followed until the reader picks one), favourite, share, previous / next pada (buttons, and a horizontal swipe). Long lines wrap with a
hanging indent; nothing is ever cut off or horizontally scrolled. The printed page number of the pada is shown
discreetly so the reader can find it in the book.

Share sheet: "Text", "Image", "Copy". Text is the pada in the script on screen, its heading, and one closing line
naming the book. Image: a card drawn on a `<canvas>` with the bundled fonts (wait for `document.fonts`), 1080 px
wide and as tall as the pada needs, text wrapped by measurement with the same hanging indent, a quiet ornamental
header and a footer naming the book and pada number; shown as a preview with a choice of two or three card styles
before it is shared, saved or cancelled. Drawing must not taint the canvas (no external images). In the Android
host the result goes through `AndroidBridge`; in a browser through the Web Share API when it can share files, and
otherwise a download.

Search follows `research/APP_RESEARCH.md` §3: phonetic keys from `Translit.searchKey`, computed at build time
for every line with word boundaries kept (`web/data/keys.js`, generated by a Node script from `data/book.json`),
a plain scan, results ranked in tiers (pada number; start of a first line; word-prefix matches in order;
substrings), whole aksharas highlighted with `Translit.matchRanges`. The reader also offers keep-screen-on and
"report a mistake" (shares pada number and line as text), as §1.3 recommends.

Settings persist in `localStorage` (script, second script, text size, theme, favourites, recents, last pada) and
the app must still work when storage is unavailable. Interface strings exist in Gujarati, Hindi and English and
follow the chosen script. All text is selectable; controls have accessible names; focus is visible; touch targets
are at least 44 px. Performance: first paint under a second on a mid-range phone; search results within a frame
or two of typing (build the folded search index once, off the first paint).

Look: dignified and warm, in the idiom of a Pushtimarg kirtan pothi — deep maroon, saffron/gold accents, cream
paper, serif type — without kitsch, stock imagery or deity pictures. Ornaments are drawn in SVG/CSS.

## Book specification (book/)

`node book/build.js` reads `data/book.json` and `lib/translit.js` and writes three PDFs to `dist/`:
Gujarati (the text as printed), Hindi (Devanagari) and Hinglish (Roman). Each has: a title page; a page about
the edition (the printed source and its credits, how the text was transcribed and verified, the note that Hindi
and Hinglish are script conversions made by rule from the printed Gujarati, the date); the preface; a table of
contents by section with page numbers; the padas in the book's order under section headings, each with its
number and rāga, stanzas kept together across page breaks where possible, indented continuation lines, the
printed page of the original in the margin or heading; an index of first lines in the alphabetical order of that
script with pada and page numbers; an index of rāgas. PDF bookmarks for sections and padas; document title,
language and metadata set; fonts embedded and subset; page size A5.

"Searchable" is a tested property, not an assumption. The generator is Chromium through Playwright
(`research/APP_RESEARCH.md` §6: WeasyPrint and PDF.js fail on Indic text). The test is the one of §6.2 and is part
of the build, for all three editions: every source line (NFC) is found in `pdftotext -raw` output and in PDFium
text with all whitespace removed from both sides; PDFium search finds the first three words of every pada;
`pdffonts` shows every font embedded, subset and with ToUnicode; the MuPDF exact-match count is reported but does
not gate. Failures are written by pada and line to `dist/pdf-text-check.txt`.

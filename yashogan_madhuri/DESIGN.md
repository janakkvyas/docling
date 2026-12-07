# શ્રી વલ્લભ યશોગાન માધુરી — digital edition: plan and contracts

Source: a 318-page image-only scan of the third edition (V.S. 2068 / 2012; editor શ્રી વલ્લભ પાદ પદ્મ મિલિન્દ,
publisher શ્રી વલ્લભી મંડળ). 721 numbered padas in praise of Śrī Vallabhācārya, mostly Braj-bhāṣā printed in
Gujarati script, grouped in sections, each with a rāga heading; a 23-page index of first lines; a preface and a
closing prose piece in Gujarati.

What is being made, from one verified text:

1. **The verified text** — every page transcribed letter-exact in Unicode Gujarati and checked against the page
   images (`corpus/final/p-NNN.txt`, markup in `TRANSCRIPTION.md`).
2. **Four renderings of that one text** — Gujarati (as printed), Hindi (Devanagari), Hinglish (plain Roman, as
   people type it: `Shri vallabh sukhakaari`) and English (IAST, the international scholarly spelling with its
   marks: `śrī vallabha sukhakārī`). These are *script conversions* (lipyantar), made by rule from the verified
   Gujarati; the words are never changed and nothing is translated or paraphrased.
3. **A searchable PDF book** in each script, typeset afresh, with contents, first-line index and bookmarks.
4. **An offline Android app (APK)** to browse, search in any of the scripts, read, mark favourites and share a
   kirtan as text or as an image.
5. **The same app on iPhone and iPad**, two ways (contract 4): as a web app that is opened once in Safari, added to
   the home screen and then works offline; and as a native Xcode project for TestFlight and the App Store.
6. **A reader who knows only English letters** (someone raised in England, say) can use all of it: the owner asked
   for "English as in IAST", so the fourth rendering is IAST and is called "English"; the app starts in it on an
   English phone, a short guide says how its letters (and the Hinglish spellings) are pronounced, and there is a
   PDF book in it.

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
  ios/                Xcode project wrapping web/ in a WKWebView; the same bridge; built and tested on GitHub's macOS
                      runners (.github/workflows/yashogan-ios.yml at the repository root; tools/ci.py follows a run)
  lib/roman-guide.json  how the Roman spellings are pronounced (one source for the app and the Hinglish PDF)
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
      "poet": "રસિકદાસ",              // the poet as the pada's own signature (chhāp) or printed credit names them, in
                                      // Gujarati; "" when the book names no one or the reading is doubtful
                                      // (data/poets.json, tools/poets.py; see "Poets" below)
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
Translit.searchKey(text)       text in any script (IAST included) → a folded phonetic key; the same word typed in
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
`typeof AndroidBridge.x === "function"` before calling an optional method. A failure (`ok` false) is shown as
"<failed> (<message>)" for about 6 s (a confirmation about 2.6 s); `message` "cancelled" is silent, and
"photos-denied" or "photos-denied|<the app's name as Settings lists it>" (the iOS host when adding to Photos is not
allowed) gives the translated message `photosDenied` ("Photos access is off. Turn it on in Settings › {app} › Photos,
then save again."), with "Yashogan" when no name follows. A message is placed where it covers no control: the lowest
free place above the foot of the screen; with a sheet open only the sheet's controls count, so it sits above the
sheet's buttons; where no place is free it stays at the foot unless another place hides at most half as much
(js/app.js `placeToast`).

The host calls `window.onAndroidBack()` on the system back gesture; the app returns `true` if it consumed it
(closed a sheet, went up one level) and `false` to let the activity finish.

## Contract 4 — iPhone: the installed web app and the native host

One web app (`web/`), four hosts. Nothing in `web/js` may assume which one it runs in beyond these tests.

| host | how the page knows | sharing, saving, copying |
|---|---|---|
| Android app (`android/`) | `window.AndroidBridge` exists | the bridge (contract 3) |
| iOS app (`ios/`) | `window.AndroidBridge` exists (the iOS host injects an object of that name with the same methods; the name is historical) | the bridge (contract 3) |
| a browser, or the web app on a home screen | no bridge; `location.protocol` is `https:` (or `http:` on localhost) | Web Share API (text; files when `navigator.canShare` says so), clipboard API, download |
| a file opened from disk | no bridge; `file:` | as a browser, without the service worker |

**The site.** `node web/build.js --site DIR` (default `dist/site`) writes the folder that is put on a web server:
every runtime file of `web/` (what the APK bundles: no `test/`, no `*.md`, no `build.js`), plus
`manifest.webmanifest`, the PNG icons of `web/icons/` (made by `tools/make_app_icons.py` from the geometry of the
Android launcher icon: 180 px apple-touch-icon, 192, 512, 512 maskable, and the 1024 px master that `ios/` uses),
`sw.js` (a service worker that precaches every file of the site under a cache named after a hash of
their content, serves cache-first, and replaces the cache when a new version is deployed) and `_headers`
(Cloudflare Pages format: the security headers, and no long-lived HTTP caching of anything, since file names carry
no hash). The service worker is registered only when the page is served over `https:` or from `localhost` and no
bridge exists. The site makes no request to any other origin; there are no analytics. The site also has
`privacy.html` (written by `build.js`, not part of `web/`, so the apps do not carry it, and not linked from the
reader): the privacy statement in English, Gujarati and Hindi — About's web wording, that Cloudflare Pages delivers
the site and handles the technical details of each request (such as the IP address), and the apps' wording. It is
the address an App Store listing gives as its privacy policy. About's privacy paragraph follows the host: inside
the apps (and from a file) "does not use the internet"; on the web that the site only sends the book, has no
accounts, advertising, trackers or cookies, and that favourites, recent padas and settings stay in the browser.

A waiting service worker of the same version as the one in charge is not a new version: the page asks both for
their version, lets a waiting one of the same version take over quietly (no notice, no reload), and announces only
a different version or a worker that does not answer (web/README.md, "A waiting worker of the same version"; real
Safari installs a byte-identical `sw.js` as a new worker when it came over a connection with another certificate
chain). The name Safari offers for the Home Screen icon follows the reading language in force, on the site and in
a browser on iOS only: યશોગાન માધુરી (Gujarati), यशोगान माधुरी (Hindi), Yashogan (Hinglish and English), through
`apple-mobile-web-app-title`, `application-name` and the manifest link (`manifest.webmanifest`, and the site-only
`manifest-hi.webmanifest` and `manifest-en.webmanifest` written by `build.js`: the same app, other names). WebKit
reads the manifest once per load, from the first manifest link, so `js/boot.js` puts the language's link in front
of index.html's own and a choice of a language of another name reloads the page. Chrome and
Android keep the Gujarati manifest. The published site answers `/privacy` and `/privacy.html` with the privacy page.

After one complete load the site must work with the network off, in Chromium and in WebKit: every screen, search,
both fonts, the share card. On iPhone it must be usable from the home screen (`display: standalone`), where there
is no browser bar: every screen has its own way back, the top bar and the bottom sheets keep clear of the notch,
the Dynamic Island and the home indicator (`env(safe-area-inset-*)`), focusing the search field does not zoom the
page, and nothing depends on hover, on a hardware back button or on `beforeinstallprompt`.

Installing. Safari offers no install prompt, so the page shows its own instruction, once and dismissibly, when it
runs in Safari on iPhone or iPad and not from the home screen; the same instruction stays reachable from the
settings sheet and About. The wording must match the Safari of the iOS version in use (the Share button moved
between iOS versions). In a browser that can prompt (`beforeinstallprompt`), an Install button is offered instead.
Inside an in-app browser that cannot add to the home screen, the instruction says to open the page in Safari.

**The iOS host** (`ios/`): Swift, UIKit, one `WKWebView`. The bundle carries a copy of `web/` made by a build phase
from `../web` (the same exclusions as the APK, and without `sw.js`), served to the web view through a
`WKURLSchemeHandler` on a private scheme with correct MIME types; the web view can load nothing else, and links
that leave the app do not exist. At document start the host injects

```
window.AndroidBridge = { shareText, shareImage, saveImage, copyText, appVersion, setTheme, setCanGoBack,
                         setKeepScreenOn }      // same arguments as contract 3; appVersion() returns synchronously
```

whose methods post to `window.webkit.messageHandlers.<name>`; results come back through
`window.onAndroidResult(action, ok, message)` exactly as on Android. `shareText` and `shareImage` present the
system share sheet (anchored on iPad); `saveImage` adds the picture to Photos with add-only access; `copyText`
writes the pasteboard; `setTheme` colours the status bar and the area behind the page; `setKeepScreenOn` sets the
idle timer; `setCanGoBack(true)` arms a swipe from the left edge that calls `window.onAndroidBack()`. No tracking,
no network entitlement use, a privacy manifest that declares no collected data. Bundle id
`in.pushti.yashoganmadhuri`, version 1.0.0. The project must build with no signing identity for the simulator;
signing (the owner's Apple ID or developer team) is chosen in Xcode and never committed.

Verification. There is no Mac here: the iOS host is compiled, unit-tested and UI-tested in an iPhone simulator on
GitHub's macOS runners, and the site is opened in the simulator's Safari and photographed there. The WebKit build
that Playwright ships is used locally for the site (same engine family, not the same browser). None of this is a
test on a real iPhone, and the report to the owner says so.

**The English reader.** The owner's words: a person from England must be able to read it, "English as in IAST".
So the app and the books have four renderings, not three:

| id (settings, code) | label in the switch | what it is | interface language |
|---|---|---|---|
| `gu` | ગુજરાતી | the text as printed | Gujarati |
| `hi` | हिन्दी | Devanagari, `Translit.toDevanagari` | Hindi |
| `en` | Hinglish | plain Roman, `Translit.toRoman` (unchanged; existing settings keep their meaning) | English |
| `ia` | English | IAST, `Translit.toIAST`: lower case, every letter of the print represented, marks kept | English |

`lib/translit.js` already implements IAST and already reads IAST typed into the search field (its marks fold into
the same search keys). The IAST text is never simplified, capitalised or "improved". One exception, for names
only: the book's title and the editor's and publisher's names take a capital on each word in both Roman
renderings (Śrī Vallabha Yaśogāna Mādhurī; Shri Vallabh Yashogaan Maadhuri), in the app and on the title pages of
the two Roman PDFs, as a name does in English. The Latin font bundled with
the app and used by the PDF must contain every character `toIAST` produces for this book (ā ī ū ṛ ṃ ḥ ṅ ñ ṭ ḍ ṇ ś ṣ
ḷ, the combining marks of m̐ and l̥, ï ü ê ô), and a test proves that no line of the book renders a missing glyph
in the app, on the share card or in the PDF.

On first launch (no saved settings) the page is rendered for the device: Gujarati for a `gu` device, Hindi for
`hi`, otherwise English (IAST). A welcome sheet offers the four choices as large buttons, each with its name and
the first line of the first pada in that rendering, the device's own first; one tap chooses, and it can be changed
at any time in the settings. Wherever there is room the app says that English and Hinglish are the original words
in English letters, not a translation.

`#/guide` ("How to read the English letters") is built from `lib/roman-guide.json`: for every sound, the IAST
letter and the Hinglish spelling side by side, the sound described with a common British English word, and example
words that are real outputs of `Translit.toIAST` and `Translit.toRoman` for words in the book (a test checks each
one). It also says what IAST writes that speech drops (the final a of vallabha) and what an English reader gets
wrong (c is the ch of church; th and dh are never the English th). The same guide is a page of the English and of
the Hinglish PDF. Nothing in the kirtans themselves changes.

## Product requirements for the app

- Browse by section (the book's own sections, in order), by rāga, by first line (alphabetical in the chosen
  script) and by pada number; favourites; recently opened.
- Search as you type across all padas, in Gujarati, Hindi or Roman, tolerant of the usual Roman spelling variation
  (shri/shree/sri, vallabh/vallabha, badhai/vadhai is *not* folded). A number finds the pada of that number.
  Results show the matching line with the match highlighted.
- Reader: the pada in the chosen script (Gujarati / Hindi / Hinglish / English, contract 4), optional second script underneath each
  line, font size control, light / sepia / dark themes, previous / next, favourite toggle.
- Share: as text (in the script on screen, with the pada number, rāga and book title), or as an image — a
  well-designed card rendered on a canvas with the bundled fonts, previewed before sharing; also copy and save.
- Interface language follows the chosen script (Gujarati / Hindi / English labels; English for both Hinglish and
  English-IAST).
- About screen credits the printed edition (title, editor, publisher, edition) and explains that Hindi, Hinglish
  and English (IAST) are script conversions of the printed Gujarati text. No personal phone numbers or addresses from the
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

- Every screen ends in a bottom bar of four labelled tabs: Home, Search, Favourites (`#/favs`), Settings
  (`#/settings`) (the redesign of December 2026, below).
- `#/` Home: the invocation and the title, a "Go to pada number" box, "continue reading" (the last pada opened) and
  recently opened padas, and four ways in — વિભાગ (sections), રાગ (rāgas), કવિ (poets), પ્રથમ પંક્તિ (first lines
  A–Z).
- `#/section/N`, `#/raga/NAME`, `#/poets`, `#/poet/NAME`: lists of padas (number, first line, and a small line with
  section, rāga and poet).
- `#/pad/ID`: the reader.
- `#/search?q=…`: results while typing (debounced), grouped under plain headings, each one pada: its number, its
  first line, a small line with section, rāga and poet, and the matching line (the match highlighted) when it is not
  the first line; a bare number offers that pada first; a poet's name offers the poet and narrows to them. Recent
  searches before typing; empty and no-result states are designed, not blank.
- `#/about`: the printed edition's credits; how this edition was made and verified; what Hindi, Hinglish and
  English are (script conversions, by rule, of the printed Gujarati); licences of the fonts.
- `#/guide`: how to read the English letters (contract 4). Linked from the home screen when the interface is
  English, from the settings under the script switch, and from About.
- First launch: the welcome sheet of contract 4 ("How would you like to read?"), shown once.

Reader: heading (pada number and rāga, both as printed), the text block by block — stanzas with their indented
continuation lines, centred lines, prose — in the chosen script; an optional second script shown smaller under
each line; controls for script (ગુજરાતી · हिन्दी · Hinglish · English), text size (six steps that scale the whole interface, remembered), theme (light,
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

`node book/build.js` reads `data/book.json` and `lib/translit.js` and writes four PDFs to `dist/`:
Gujarati (the text as printed), Hindi (Devanagari), Hinglish (Roman) and English (IAST). The two Roman editions
also carry the guide to the English letters after the contents. Each has: a title page; a page about
the edition (the printed source and its credits, how the text was transcribed and verified, the note that Hindi,
Hinglish and English are script conversions made by rule from the printed Gujarati, the date); the preface; a table of
contents by section with page numbers; the padas in the book's order under section headings, each with its
number and rāga, stanzas kept together across page breaks where possible, indented continuation lines, the
printed page of the original in the margin or heading; an index of first lines in the alphabetical order of that
script with pada and page numbers; an index of rāgas. PDF bookmarks for sections and padas; document title,
language and metadata set; fonts embedded and subset; page size A5.

"Searchable" is a tested property, not an assumption. The generator is Chromium through Playwright
(`research/APP_RESEARCH.md` §6: WeasyPrint and PDF.js fail on Indic text). The test is the one of §6.2 and is part
of the build, for all four editions: every source line (NFC) is found in `pdftotext -raw` output and in PDFium
text with all whitespace removed from both sides; PDFium search finds the first three words of every pada;
`pdffonts` shows every font embedded, subset and with ToUnicode; the MuPDF exact-match count is reported but does
not gate. Failures are written by pada and line to `dist/pdf-text-check.txt`.

## Redesign (December 2026): elders first, a bottom bar, search that is easy to read

The owner's brief: the readers are the family, many of them elderly, on iPhones and Android phones. Look **clean and
simple** (light, very large text, few colours, big buttons); navigation by **a bottom bar always in view** (Home,
Search, Favourites, Settings); the complaint about search is that **results are confusing** (too much text, hard to
see which kirtan a result is and why it matched); and all three priorities at once: easy for elders, beautiful and
devotional, fast for regular singers in satsang (pada number, recent, favourites up front).

### What the research says (read on 2026-12-07)

Older adults on phones.
- [Gomez-Hernandez, Ferre, Moral, Villalba-Mora: *Design Guidelines of Mobile Apps for Older Adults: Systematic Review
  and Thematic Analysis*, JMIR mHealth uHealth 2023;11:e43186](https://mhealth.jmir.org/2023/1/e43186) (full text read
  through [Europe PMC, PMC10557006](https://europepmc.org/article/PMC/PMC10557006); the JMIR page itself returned
  nothing to the fetcher). 25 guidelines drawn only from usability tests with people over 60. The ones that decide
  this design: *simplify the navigation, reduce alternative paths*; *provide a safe exit in any screen*; *maintain
  focus on the current action, do not display secondary functions*; *avoid controls close to the edge of the screen*;
  *reduce the number of elements*; *add labels to icons*; *use concrete, familiar icons*; *large font sizes*; *clearly
  show which elements are touchable*; *high contrast*; *simple, familiar, unambiguous language*; *do not assume
  familiarity with conventional symbols* (a “?” or an arrow); *short messages*; *favour tapping over gestures*; *avoid
  complex gestures*; *minimise the keyboard*. On size the studies disagree (one asks for 30 pt for critical text and
  20 pt for secondary text), and the authors give no single number.
- [Amouzadeh, Dianat, Faradmal, Babamiri: *Optimizing mobile app design for older adults: systematic review of
  age-friendly design*, Aging Clin Exp Res 2025;37:248](https://pmc.ncbi.nlm.nih.gov/articles/PMC12350549/): the same
  findings from a wider set of studies: enlarged and adjustable text, larger touch targets, simple linear paths with a
  clear hierarchy, descriptive labels, high contrast, simple gestures only, error-tolerant screens. No numbers either.
- [Apple Human Interface Guidelines, Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility):
  default text 17 pt, minimum 11 pt; let people enlarge text by at least 200 %; controls 44×44 pt by default, about
  12 pt between bezelled controls; contrast at least 4.5:1 (3:1 at 18 pt or bold), checked in light and dark;
  *offer alternatives to gestures*; *prefer dismissing views with an explicit action* (no time-boxed elements).
- [Apple HIG, Tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars): a tab bar is for
  navigation, not actions; keep it visible while people move between sections; few tabs; *include tab labels*, single
  words where possible; do not hide or disable tabs; an empty section explains why it is empty; a Search tab may sit
  at the trailing end.
- [Android, Make apps more accessible](https://developer.android.com/guide/topics/ui/accessibility/apps): touch targets
  at least 48×48 dp, “larger is even better”; text contrast 4.5:1 under 18 sp (14 sp bold), 3:1 above; every control
  described by its purpose. (Material 3's own pages need JavaScript and could not be read by the fetcher.)
- WCAG 2.2: [2.5.8 Target Size (Minimum)](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) 24×24
  CSS px (AA) and 2.5.5 Enhanced 44×44 (AAA); [1.4.6 Contrast (Enhanced)](https://www.w3.org/WAI/WCAG21/Understanding/contrast-enhanced)
  7:1 for text (4.5:1 for large text), the level a reader with 20/80 vision needs.

Hymnals and song books. The hymnal apps in Apple's store that publish their features (for example
[Lift Up Your Hearts](https://apps.apple.com/us/app/-/id876555771), [Glory to God](https://apps.apple.com/us/app/-/id796668542),
[The United Methodist Hymnal](https://apps.apple.com/us/app/-/id1047720885), [Hymns Mobile](https://apps.apple.com/us/app/hymns-mobile/id1510007574))
put the same three things first: *jump immediately to a hymn by number*, one search box over first lines (and author,
topic), and favourites a tap away; text size is adjustable. Nothing comparable was found published for bhajan or
kirtan apps (the store pages found did not describe their navigation), so none is cited.

Search results.
- [NN/g, *Search No Results*](https://www.nngroup.com/articles/search-no-results-serp/): make it obvious there are no
  results; offer a path forward (the query kept in the box, similar queries or spellings, how to change it); never mock
  the user.
- [Baymard, *No Results page*](https://baymard.com/blog/no-results-page): a no-results page is a dead end only when it
  offers no way on; about half of sites fail at it; offer related categories and alternative searches, recently viewed
  items, popular content; search tips alone are not enough.
- [NN/g, *Site Search Suggestions*](https://www.nngroup.com/articles/site-search-suggestions/): style the part of a
  suggestion that differs from what was typed; on mobile keep suggestions simple.
- [U.S. ODPHP Health Literacy Online, *Display search results clearly*](https://odphp.health.gov/healthliteracyonline/simplify-navigation-and-search/display-search-results-clearly)
  (written for readers with limited literacy): most relevant first; a clear title for each result and a short plain
  description; generous space between results; large type; highlight the search terms.
- Baymard's guidance on recent searches is behind its paid tier and was not read; NN/g's on search history was not
  found. Showing recent searches before typing is therefore this project's decision, made for the satsang case (the
  same few padas looked up again and again), not a cited finding.

Gujarati and Devanagari on screen. [W3C, Gujarati Script Resources](https://www.w3.org/TR/2024/DNOTE-gujr-lreq-20240730)
and its gap analysis leave line height and size “to be confirmed”; notes such as
[Thottingal, *Web Typography*](https://docs.thottingal.in/web-typography) group Gujarati and Devanagari with the
scripts that need larger type and more line height than Latin (that page was seen only as a search engine's summary:
it redirects to a sign-in and could not be read). Nobody gives a number, so the app keeps what its own
measurements already chose (line height 1.78 for verse, a hanging indent, a daṇḍa never separated from its word) and
makes the text larger.

### The app before, measured against the brief

Screenshots of every screen at 390×844, 360×740 and 320×640 (`dist/redesign-preview/before/`, not committed) showed:
no bottom bar (Search, Favourites and Settings each reached differently: a field on Home, a tile, an "Aa" icon);
icon-only buttons in every top bar (Back arrow, Aa, ♡, share, ⓘ) whose meaning an elderly reader has to guess;
settings in a sheet behind "Aa"; text of 16–17 px for lists and 21 px for the padas by default; secondary lines in a
light gold (#b0842c on the cream cards, 3.3:1, under AA) and the other small lines in a grey-brown of 4.3:1; a deep maroon gradient header on
Home; no way to type a pada number except into search; search rows titled by the *matched* line, not the pada's
first line, so the same kirtan looked different from one search to the next and the eye could not tell which pada a
row was; the matched line, rāga and page in one block with no grouping, no recent searches, and a no-results state
of one sentence; favourites a tile among four; touch targets of 44 px.

### What follows for this app

1. **A bottom bar on every main screen**: Home, Search, Favourites, Settings, each an icon *and* a word in the reading
   language, at least 64 px tall, the screen in use marked by colour, a bar above the word and `aria-current`. It
   stays on the pada screen too (HIG: keep it visible), and the safe-area inset at the foot keeps it clear of the
   iPhone's home indicator. In landscape it lies flat (icon beside the word) to leave room for the text.
2. **Every control a big, labelled button**: 48×48 px at the least, usually 56 px tall, with space between; no
   icon-only button anywhere (the back arrow says “Back”, the pada's buttons say “Favourite”, “Share”, “Text size”);
   nothing reachable only by a gesture (swipe still turns the pada, but Previous and Next are large buttons).
3. **Larger text, one accent, strong contrast**: interface text from 18 px, pada text 24 px by default (six steps,
   19–34 px), white-cream paper, near-black ink (pada text above 7:1, AAA), one maroon accent used for the active tab,
   headings and buttons; gold only on the lotus. The muted grey-brown of secondary lines is dark enough for 4.5:1 at
   least. Dark appearance keeps the same rules. The one devotional touch is the lotus and the invocation line at the
   head of Home.
4. **Home is for singers**: a large “Go to pada number” box with the number pad first, then Continue and the recent
   padas, then four ways to browse (Sections, Ragas, Poets, First lines), the guide to the English letters for an
   English reader, and Preface and About as plain links at the foot.
5. **Search is one question and one answer per row**: a large box, focused when the Search tab is opened (inside the
   tap, so the phone's keyboard opens); recent searches before typing; a number offers that pada first; results under
   plain headings (Pada number, Poet, Raga, In the first line, Inside the pada, Similar spellings) with the count; each
   row the pada number in a fixed column, the first line as its title, one small line “section · raga · poet”, and a
   matched line only when the match is not in the first line; a no-results screen that says so plainly and offers the
   number box, a shorter spelling, and the browse lists. The cross-script engine (`js/search.js`, `lib/translit.js`)
   is unchanged.
6. **Settings is a page**, not a sheet behind “Aa”: reading language, text size with a sample line, the second
   script, colours, keep the screen on, the offline copy; About and Preface. Text size stays one tap away on the pada
   screen (“Text size” opens a small sheet with the same control).
7. **Poets** (a later request of the owner): see “Poets” below.

### Poets

The owner asked that a reader can find kirtans by whose creation they are: the poet, recognised by the signature
(chhāp, છાપ) in the last stanza. Nothing in the book's data named poets before (the printed index gives first lines,
numbers and pages only), so the attribution was made from the text itself, by these rules:

- **Only the book.** A poet is the name in the pada's own signature, or in a credit printed with it ("રચયિતા …",
  "(… કૃત)", "આ પદ … કૃત છે"). No outside knowledge: a pada signed only "દાસ" (a servant), or not signed, has no
  poet, whoever tradition says wrote it, and a signature is not turned into the person tradition gives it to
  (“રસિક” is listed as રસિકદાસ, not as anyone else).
- **Certain or nothing.** A name that is also an ordinary word or a name of the Lord (રસિક, ગોવિંદ, માધવ, પદ્મનાભ,
  પરમાનંદ, દ્વારકેશ, ગિરિધર, દાસી, દયા) is taken only where the book prints it in quotes or in a signature formula it
  also prints quoted; otherwise the pada is listed as doubtful and gets no poet in the app.
- **Forms merged only on the book's own evidence**: spelling variants of one name (સગુણદાસ/સગુનદાસ,
  દ્વારકેશ/દ્વારકેસ, છીતસ્વામી/છિતસ્વામિ, માનિકચંદ/માનેકચંદ, માધોદાસ/માધૌદાસ/માધવદાસ, હરજીવન/હરિજીવન), and the forms
  with દાસ or જન where the book itself shows them as one signature (it prints one pada twice, once signed દાસરસિક,
  once રસિકદાસ; it splits ‘ગોવિંદ’ દાસ in the run of padas signed ‘ગોવિંદ’). Not merged where it does not: રસિક is
  not joined to anyone else, સૂર stays apart from સૂરદાસ, ગોપાલ from ગોપાલદાસ, માધવ from માધોદાસ, દયા from દયારામ.
- **A name is a signature**, not an identified person: two padas with one name may be by two people of that name.
- **The text is not touched.** `data/poets.json` holds the rules (the forms of each signature as regular expressions
  over the closing lines, the credits, the vetoes and the doubtful cases with their reasons); `tools/poets.py` applies
  them and `tools/build_data.py` writes the result into `pads[].poet`. A test (`node web/test/run.js`) checks that
  every poet's page lists exactly the padas with that poet, that search finds a poet by name in Gujarati, Hindi and
  English letters, and that a pada without a poet shows no empty label; the build checks that no letter of the
  text changed.
- **Checked twice.** The closing stanza of every pada was read once to write the rules; `python3 tools/poets.py
  --candidates` is the second, separate pass (every quoted word, every word ending in દાસ and every known name in
  another place in the closing lines of the padas left without a poet; every evidence line checked to be a closing
  line holding the name), and `--review FILE` writes the review for the owner: every poet with the number of padas,
  examples and the evidence line of every pada, the doubtful cases with the reason, and the padas with no poet.

Result (2026-12-07): 49 poets; 466 padas with a poet, 258 without, 82 of them doubtful. The word in the interface is
**કવિ / कवि / Poets**, not રચયિતા: a Pushtimarg reader speaks of the *aṣṭachāpa kavi* (અષ્ટછાપ કવિ), the poets whose
*chāp* closes the kirtans, so કવિ is the word that goes with the signature; રચયિતા (author, composer) is the book's
own word only in its printed credit lines. In the app: a Poets row on Home beside Sections, Ragas and First lines;
`#/poets` (alphabetical in the chosen letters, with the count, "Poet not named" last) and `#/poet/NAME`; the poet in
the small heading line of a pada (section · raga · poet) and in the small line of every list and search row; search
offers a poet whose name matches the query first ("Poet · N padas") and a chip that narrows the results to that
poet (`#/search?q=…&by=NAME`).

# App, search, sharing and PDF research — શ્રી વલ્લભ યશોગાન માધુરી

Written 2026-12-06 for the builders of `lib/`, `web/`, `android/` and `book/`. Every external claim carries its URL. **[measured]** marks what was measured here with throw-away scripts (not committed): the Play Store listings downloaded on 2026-12-06; Google's Dakshina romanisation lexicons for Hindi and Gujarati; `lib/translit.js` as it stands; the first-reader pages in `corpus/r2/`; test PDFs made by Chrome 158, LibreOffice 24.2, WeasyPrint 70 and Typst 0.15, read back with poppler 24.02, MuPDF (PyMuPDF), PDFium 159 (pypdfium2) and PDF.js 4.10.

No kirtan text from any website was copied. The Roman words quoted below are single words that show spelling only.

## Recommendations

**Features (Q1).** Needed at release, because reviewers of similar apps punish their absence:

- search in all three scripts that tolerates spelling mistakes;
- a reader with text size, light/sepia/dark themes and keep-screen-on;
- favourites and recents stored on the phone and never lost on update;
- the rāga on every pada; browsing by the book's sections with previous/next;
- sharing as text and as an image;
- fully offline, with no account, no ads and no network.

Next: an A–Z first-line index, a rāga list, an optional second script under each line, and a "report a mistake" that shares pada number and line as text. Leave out audio, accounts and sync, calendars, mala counters and content downloads.

**Hinglish display (Q2).** Keep the scheme `lib/translit.js` already produces: long vowels doubled inside a word (aa, ee, oo) but not at its end; the final schwa dropped (Vallabh, Kamal); sh, chh, ri, gy, ksh, v, ph. For the owner to decide: a short table of fixed spellings for frequent names (Shrinathji, not Shrinaathji). Search must accept the variants in §2.3. Today the key misses seven of them **[measured]**: `z` for ઝ; a dropped final anusvāra (nahi, mai); a dropped visarga (prata); hra for હૃ; d for ળ; -er for -ar (sunder); a dropped aspirate h (vallab).

**Search (Q3).** Keep the phonetic keys and a linear scan: a query over the whole book takes 0.1–0.25 ms **[measured]**, so no index library and no Worker are needed.

- Compute the keys at build time and ship them in `book.js`. On the phone they would cost about 0.25 s of desktop time, several times more on a phone.
- Keep word boundaries in the keys.
- Rank in tiers: pada number, start of the first line, word-prefix matches in order, then substrings. Word-prefix matching cuts the lines hit for "radha" from 233 to 9 **[measured]**.
- Highlight whole aksharas with a background-only `<mark>`.

**Share image (Q4).**

- Card 1080 px wide; height follows the content, 1350–1920 px.
- Body text 46–52 px for Gujarati and Hindi, about 42 px for Hinglish; line step 1.55 em. At 46 px, 93–94 % of padas fit one 1080×1920 card **[measured]**. Longer padas: numbered cards or text.
- Light background by default.
- `await document.fonts.load()` for every face before drawing. Draw ornaments as paths, never as images.
- Share the PNG through FileProvider with `ClipData` and a read grant.

**Hosting (Q5).** Keep what `android/` does: `WebViewAssetLoader` on `https://appassets.androidplatform.net` with 404 for every other URL; no INTERNET permission; DOM storage on; file and content access off; insets padded natively. Plan targetSdk 36 for any Play release: predictive back, with the back callback enabled only while the page can go back. Keep minSdk 24 (99.4 % of devices).

**PDF (Q6).** WeasyPrint is unusable for Gujarati and Devanagari, Typst is risky, and PDF.js must not be used to check Indic text (**[measured]**, §6). Use Chrome through Playwright: the viewer's search (PDFium) found 100 % of words. LibreOffice gave the most exact text layer. The test in DESIGN.md cannot pass with any generator; replace it with the test in §6.2.

## 1. Comparable apps and the features that matter

### 1.1 What exists (Play listings fetched 2026-12-06)

| App | Installs, rating | Features |
|---|---|---|
| [PushtiMarg Kirtan](https://play.google.com/store/apps/details?id=com.pushtimargkirtan.app) | 500+, 4.2 | categories; favourites, bookmarks, notes; recents; "smart global search to find any kirtan, category, or raag"; 100 % offline; English/Gujarati/Hindi; font size; keep screen awake; light/dark; no ads |
| [Pushtimarg Satsang](https://play.google.com/store/apps/details?id=com.krishna.kalpesh.pushtimargsatsang) ([iOS](https://apps.apple.com/us/app/id1568746905)) | 10K+, 4.7 | Gujarati and English; search titles and words in both; bookmarks; text size; themes; in-app mistake report (iOS listing) |
| [Bhakti Radio](https://play.google.com/store/apps/details?id=com.PushtiBhakti) | 50K+, 4.8 | audio-first: utsav and nitya kirtans, paths, e-books; share |
| [Pushtimarg](https://play.google.com/store/apps/details?id=com.pushti) | 5K+, 4.1 | online granth library with login |
| [Kirtanavali](https://play.google.com/store/apps/details?id=org.bhujmandir.apps.kirtanavali) (Swaminarayan) | 100K+, 4.5 | 10,500+ kirtans; "three viewing modes: Gujarati only, with transliteration, or English only"; offline; bookmarks; font sizes; themes |
| [Kirtanamrut](https://play.google.com/store/apps/details?id=com.swaminarayan.kirtanamrut) | 10K+, 4.8 | 15,000 kirtans; search "not only from title but from full(whole) kirtan" |
| [Gujarati Bhajan Lyrics](https://play.google.com/store/apps/details?id=in.ajaykhatri.gujaratibhajanlyrics) | 100K+, 4.1 | offline; zoomable text; no search |
| [Sundar Gutka](https://play.google.com/store/apps/details?id=com.WahegurooNetwork.SundarGutka) | 5M+, 4.5 | romanised option; translations; font size and type; background colours; bookmarks; stay awake |
| [iGurbani](https://play.google.com/store/apps/details?id=com.akaldesign.igurbani) | 500K+, 4.4 | search by first letter (from start or from anywhere); full words in Gurmukhi or English; history; favourites |
| [Gurbani Searcher](https://play.google.com/store/apps/details?id=com.search.gurbani.ui) | 1M+, 4.6 | fuzzy search tolerant of spelling mistakes; favourites with tags, export and import |
| [Easy Shabad Finder](https://play.google.com/store/apps/details?id=com.kvs.easy_shabad_finder) | 5K+, 4.9 | type plain English transliteration; suggestions as you type; "search from the middle" |
| [Hymns](https://play.google.com/store/apps/details?id=com.sunsuninc.hymns) | 1K+, 4.7 | no account; offline; search by title, first line or number; A–Z; six text sizes; keep screen on; share as text; "Everything you save stays on your phone" |
| [YouVersion Bible](https://play.google.com/store/apps/details?id=com.sirma.mobile.bible.android) | 100M+ | "Verse Images: Create amazing bible verse images" |

The first-letter search of the Gurbani apps finds a line from the initials of its words ([sikhitothemax.org/help](https://sikhitothemax.org/help)).

### 1.2 What reviewers praise and what they complain about

| Theme | What reviewers say (quotes verbatim, typos included) |
|---|---|
| **Search** (the most requested feature) | "unable to search for song u want"; "there must have "Search" option" ([Gujarati Bhajan Lyrics](https://play.google.com/store/apps/details?id=in.ajaykhatri.gujaratibhajanlyrics)) · "missing was a search bar" ([Bhajan Lyrics Offline](https://play.google.com/store/apps/details?id=in.ajaykhatri.bhajanlyricsoffline)) · "search is not great" ([Kirtanavali](https://play.google.com/store/apps/details?id=org.bhujmandir.apps.kirtanavali)) · "the Roman script search feature is essential" ([STTM](https://play.google.com/store/apps/details?id=com.nest.sttm)) · praise for "finding Gurbani Shabads even using single words or misspelled entries" ([Easy Shabad Finder](https://play.google.com/store/apps/details?id=com.kvs.easy_shabad_finder)) |
| **Script switch and size** (praised) | "can choose either language at any time, can increase the font size"; "No adds, two languages Gujarati and english switch over extremely easy" ([Pushtimarg Satsang](https://play.google.com/store/apps/details?id=com.krishna.kalpesh.pushtimargsatsang)) |
| **Lost favourites** (the bitterest complaint) | "all my saved bookmarks disappeared" ([Kirtanavali](https://play.google.com/store/apps/details?id=org.bhujmandir.apps.kirtanavali)) · "My favourite kirtans are disappeared now" ([Kirtanamrut](https://play.google.com/store/apps/details?id=com.swaminarayan.kirtanamrut)) · "favourites are gone" ([STTM](https://play.google.com/store/apps/details?id=com.nest.sttm)) |
| **Rāga and correct text** | "It doesn't have the raga's name … so please kindly add that also"; "kirtans were cut off and wordings messed up" ([Kirtanavali](https://play.google.com/store/apps/details?id=org.bhujmandir.apps.kirtanavali)) · "Some Mistakes R There" ([Bhajan Sangrah](https://play.google.com/store/apps/details?id=hindi.lyrics.bhajansangrahoffline)) |
| **Network dependence and fragile updates** | "data is not available at all when I click" ([Pushtimarg](https://play.google.com/store/apps/details?id=com.pushti)) · "every screens are blank" ([Bhakti Radio](https://play.google.com/store/apps/details?id=com.PushtiBhakti)) · "it no longer opens offline"; "updates every 3 days?" ([SDA Hymnal](https://play.google.com/store/apps/details?id=com.crn.hymnal)) · "up to 5 minutes to load or even search" ([Hymns for Worship](https://play.google.com/store/apps/details?id=com.appleeducate.hymns_for_worship)) |
| **Sharing and themes** | a user who has "to send to everyone" asks for white pages instead of black ([Gurbani Searcher](https://play.google.com/store/apps/details?id=com.search.gurbani.ui)) · "white print in dark, very hard to read" ([STTM](https://play.google.com/store/apps/details?id=com.nest.sttm)) |
| **Ads** | "Poor advertising disturbing" ([Bhajan Lyrics Offline](https://play.google.com/store/apps/details?id=in.ajaykhatri.bhajanlyricsoffline)) |

### 1.3 Feature list for one book of 721 padas, in priority order

**P0, for release:**

1. Search as you type, in Gujarati, Devanagari or Roman, tolerant of spelling (§3). A bare number opens that pada.
2. A reader with five text sizes; light, sepia and dark themes; keep-screen-on; previous/next by button and swipe; the rāga and the printed page number shown.
3. Favourites and recents keyed by pada id (never by list position), stored in `localStorage` only and included in the backup rules (`android:dataExtractionRules`).
4. Browsing by the book's sections, in book order.
5. Sharing as text (pada, rāga and book title, in the script on screen) and as an image (§4); copy.
6. Designed empty, no-result and error states. Never a blank screen.

**P1:** an A–Z first-line index in the chosen script; a list of rāgas; an optional second script under each line; an About page saying that Hindi and Hinglish are script conversions, not translations; "report a mistake" through the share sheet; first-letter search as a fallback when 3–8 Roman consonants find nothing else.

**Leave out** audio, login and sync, calendars, mala counters, downloads, push messages and remote updates. Each is a source of the failures in §1.2, and none is in the book.

**Mistakes to avoid:** bookmarks lost on update; title-only search; blank screens; needing the network; a forced dark theme; ads; cut-off text; a missing rāga; frequent updates that change the interface.

## 2. Hinglish romanisation in practice

### 2.1 What sites and apps write

[brajrasik.org](https://www.brajrasik.org/articles/62617e2158748a0009583c94/nahin-brahm-son-kaam-kachu-humko-shri-vallabh-das-ji) romanises Braj padas without diacritics, every word in Title Case, and inconsistently within one pada ([2](https://www.brajrasik.org/articles/69ee1f9cabbd9c0004eeb262/aise-basie-braj-ki-bithini-sri-surdas-soor-sagar-1108), [3](https://www.brajrasik.org/articles/6560b8541a066e000857625c/sab-taji-bhajiye-nand-kumar-shri-surdas-sursagar)):

- ā is aa in some words (Kaam) and a in others (Braj); ī is ee (Preeti) or ii (Tiichan);
- the final schwa is usually dropped (Brahm) but kept in Janma;
- nasals are written n (Nahin, Aisen); chh for छ; ri for ṛ.

App listings lean the same way, though the sample is small (**[measured]**, visible text of the 27 listings and 4 search pages downloaded):

| Variants | Counts |
|---|---|
| Shri / Shree / Sri | 25 / 13 / 8 |
| Shrinathji / Shreenathji | 12 / 3 |
| Krishna / Krushna | 15 / 2 |
| kirtan / keertan | 77 / 10 (all ten in one Sikh listing) |
| Vaishnav / Vaishnava | 12 / 1 |

### 2.2 How native speakers type **[measured]**

The [Dakshina](https://github.com/google-research-datasets/dakshina) lexicons ([Roark et al., LREC 2020](https://aclanthology.org/2020.lrec-1.294)) list native-script words with the romanisations native speakers typed for them: Hindi 53,064 word/romanisation pairs (101,522 attestations), Gujarati 126,062 (193,414). Shares are weighted by attestation.

| Feature | Hindi typists | Gujarati typists |
|---|---|---|
| ā inside a word: a / aa | 76 / 18 % | 57 / 42 % |
| ā at word end: a / aa | 91 / 9 % | 59 / 40 % |
| ī inside: i / ee | 64 / 23 % | 59 / 37 % |
| ī at end: i / ee / y | 85 / 2 / 10 % | 59 / 36 / 2 % |
| ū inside: u / oo | 72 / 25 % | 68 / 29 % |
| short i typed ee; short u typed oo | 0 %; 2 % | **26 %; 13 %** |
| final schwa typed (-a) | 2 % | 8 % |
| medial schwa in CaCaCā words: dropped / kept (rasna / rasana) | 67 / 33 % | 59 / 41 % |
| anusvāra before p, b, m: m / n / none | 84 / 14 / 2 % | 68 / 18 / 14 % |
| anusvāra at word end: n / none | 97 / 3 % | 39 / **60 %** |
| છ: chh / ch | 87 / 13 % | 78 / 22 % |
| શ: sh / s | 90 / 4 % | 93 / 6 % |
| ષ: sh / s | 98 / 2 % | 96 / 4 % |
| જ્ઞ: gy / gn / dny | 87 / 3 / 3 % | 42 / **56** / 1 % |
| ક્ષ: ksh / x | 92 / 1 % | 88 / 9 % |
| ૃ: ri / ru / ra / r | 65 / 23 / 9 / 3 % | 5 / **76** / 6 / 11 % |
| વ: v / w | 74 / 24 % | 88 / 12 % |
| ઔ: au / o / ou | 84 / 10 / 4 % | 82 / 3 / 10 % |
| ફ: f / ph | 87 / 12 % | 79 / 21 % |
| ઝ: jh / z | 94 / 6 % | 12 / **70 %** |
| ળ (Gujarati only): l / d | — | 73 / 26 % |
| visarga: h / none | 89 / 11 % | 91 / 9 % |

Single words, with the number of typists:

| Script | Word | Romanisations |
|---|---|---|
| Gujarati | શ્રી | shri 5, shree 5, shrii 2, sree 2, sri 2 |
| Gujarati | જય | jay 5, jai 3, zai 2, zay 2 |
| Gujarati | વૃંદાવન | vrundavan 3, vrundaavan 2 |
| Gujarati | હૃદય | hraday 2 |
| Gujarati | કૃષ્ણ | krushn 2, krushna 1, krishn 1 |
| Hindi | कृष्ण | krishna 5, krishan 4 |
| Hindi | वृंदावन | vrindavan 4, vrundavan 2 |
| Hindi | नहीं | nahin 5, nahi 2 |

Informal Hindi romanisation has no standard spelling; one word appears as kyonki, kyunki or kyuunki ([MultiLingual](https://multilingual.com/localizing-user-experience-hindi-transliterations-and-spelling-variants/)).

### 2.3 What search must treat as equal

- **Vowels:** aa/a, ee/ii/i, oo/uu/u, including ee for short i and oo for short u; ai/e and au/o/ou (the print itself has હે/હૈ and ઓર/ઔર).
- **Schwa:** present or absent, at the end of a word and inside it.
- **Nasals and visarga:** n or m, or nothing at the end of a word; visarga as h or nothing.
- **Consonants:** ch/chh, sh/s, gy/gn/jn/dny, ksh/x; ri/ru/r/ra for ૃ, and hra for હૃ; v/w, ph/f, jh/z for ઝ, j/z for જ, l/d for ળ.
- **Spelling habits:** doubled consonants written single (vallabh/valabh); -er for -ar (sunder); jay/jai/jaya; diacritics removed (ā → a).

Keep b/v apart (badhai ≠ vadhai, as DESIGN.md decides) and y/j apart. Keep aspirates distinct in the first pass.

### 2.4 `searchKey` today **[measured]**

I tested 102 pairs, each an attested spelling and a Gujarati word. 81 already give the same key, among them sri/shree/shrii, krushna/krishan, gyan/gnan/jnana, laxman, valabh, rasana/rasna, fool, sampurna, vrindavan/vrundavan, syam, zai, kahie, darsan, gowardhan, krpa/krupa and kon/koun. Six differ by design: b/v (brindavan, vrindaban, chhavi, vadhai), y/j (jamuna) and an added aspirate (anandh).

Gaps to close, most frequent first:

1. **z for ઝ** (zule, zari, zulat): 70 % of Gujarati typists. Map z to the key letter of ઝ (J), and accept j in a fallback pass.
2. **Final anusvāra dropped** (nahi, nai, mai, gaau): 60 % of Gujarati typists. Strip a word-final nasal from index and query keys alike, or try the query word with and without one.
3. **Visarga dropped** (prata, praat). Treat ઃ as optional.
4. **hra for હૃ** (hraday). Let r + a after a consonant also match R.
5. **d for ળ** (gokud, kamad) and **-er for -ar** (sunder). Low priority.
6. **Aspirate dropped** (vallab finds only 4 lines). Add a last-resort pass with aspiration folded, run only when the strict passes find few results.

### 2.5 Display scheme

Keep `toRoman` as it is: Shri Vallabh, Kamal, Charan, Rasna, Jhoole, Gyaan, Lakshman, Dukh, Praatah, Shyaam, Keertan, Soor.

- Doubling long vowels inside a word helps people sing words they cannot read in the script.
- 18–42 % of typists double them themselves (§2.2), so the spelling looks familiar.
- ri for ૃ suits the Hindi readership, and search accepts ru.

Optionally, the owner may want about ten fixed spellings for frequent names: Shrinathji, Kirtan, Vrindavan, Thakur. That is a style choice and does not affect search.

## 3. Search over text typed in three ways

### 3.1 Approaches

- **Indic Soundex.** [IndicSOUNDEX](https://cdn.amazon.science/86/4e/ebc49f01492d89307dbb45d0faf2/indicsoundex-algorithm-for-text-matching.pdf) maps nine scripts to 15 codes, merging aspirates and all nasals and dropping vowels. It reports 100 % on 102 Gujarati/Hindi name pairs, but low scores (36–58 %) on near-miss tests of short strings: too coarse for short words. [libindic-soundex](https://pypi.org/project/libindic-soundex/) behaves the same way.
- **Phonetic hashing.** [IndicPhone](https://nadh.in/code/indicphone) computes three keys of decreasing strictness and keeps the anusvāra in each.
- **Script-folding consonant keys.** What `searchKey` does, and the best fit here: one key for every script and spelling, keeping vowel quality and aspiration. It needs a fallback pass for the gaps in §2.4.
- **Generic fuzzy libraries** such as [Fuse.js](https://www.fusejs.io/performance.html) or [uFuzzy](https://github.com/leeoniya/uFuzzy) know nothing of Indic phonetics, and a book this small does not need them. To tolerate typos, re-rank candidates by edit distance on the keys.

### 3.2 Measurements **[measured]**

Corpus `corpus/r2`: 288 body pages, 7,259 lines, 290 k characters; Node 22 on the build machine.

- Time for all lines: `searchKey` 229 ms, `toRoman` 182 ms, `toDevanagari` 18 ms. A phone is several times slower, so ship the keys in `web/data/book.js` (about 245 k ASCII characters with word separators).
- A linear `indexOf` scan of every line key takes 0.1–0.25 ms per query, so no index or Worker is needed. Rendering the results is what costs time, not matching.
- The key drops a/ā between consonants, so short keys are unselective. Lines hit:

| Query | Any substring | Word-prefix, in order |
|---|---|---|
| radha | 233 | 9 |
| nand | 349 | 65 |
| ras | 1234 | 606 |
| shri vallabh | 889 | 660 |
| kamal | 146 | 126 |

The print often joins words (શ્રીવલ્લભ), so keep substring matches as the last tier.

### 3.3 Algorithm

1. **Index (build time).** Per line: pada id, line number, and the key with words separated by spaces (`sR vlB nam`). Make the Devanagari and Roman forms of a result line only when it is shown.
2. **Query.** Remove punctuation. A query of digits only (ASCII, Gujarati or Devanagari) opens that pada. Otherwise take `searchKey` of each word, plus the variant keys of §2.4 (no final nasal or visarga; z as J).
3. **Tiers.** Each line gets the best of:
   1. the pada number;
   2. the query at the start of the pada's first line;
   3. query words as word-prefixes of consecutive line words, joined words included (a match may start at any word start of the spaceless key);
   4. all query words as word-prefixes in one line, in order;
   5. all query words somewhere in the pada;
   6. a substring inside a word;
   7. the aspirate-folded fallback.
4. **Order within a tier:** an exact NFC substring in the script typed; then the smaller edit distance between the query key and the matched part of the line key; then the first line before other lines; then book order. Show one row per pada (its best line); render 50 rows and more on scroll.
5. **Highlight.**
   - `matchRanges` maps key positions back to source offsets. Widen each range to whole aksharas: the consonant cluster with its virama chain, mātrās, anusvāra, candrabindu and nukta.
   - Wrap it in `<mark>` with a background colour and no margin, border or padding. Under CSS Text 3, shaping across an inline boundary breaks when spacing is applied there, and splitting a typographic character unit is undefined ([css-text-3](https://www.w3.org/TR/css-text-3/#boundary-shaping), [W3C](https://www.w3.org/International/questions/qa-indic-graphemes)).
   - Do not rely on `Intl.Segmenter` for aksharas. Conjuncts form one grapheme only under Unicode 15.1+ rules, which list U+0ACD as `InCB=Linker` ([DerivedCoreProperties](https://www.unicode.org/Public/UCD/latest/ucd/DerivedCoreProperties.txt)), and an old WebView may predate them.

## 4. Sharing a kirtan as an image

### 4.1 Size and legibility

WhatsApp sends HD only when the sender opts in, per send or in its media-quality setting ([FAQ](https://faq.whatsapp.com/759301289012856/?cms_platform=android)). In standard quality a 2160×3840 photo arrived as 1080×1920 ([Laptop Mag](https://www.laptopmag.com/news/you-can-send-hd-photos-on-whatsapp-now-but-what-was-it-doing-with-your-pics-before)). Status and story formats are 9:16 (1080×1920); portrait feed posts are 4:5 (1080×1350) ([Buffer](https://buffer.com/library/instagram-image-size)).

- **Width 1080 px.** Height follows the content, from 1350 to 1920 px. Anything taller is scaled down by WhatsApp and becomes unreadable.
- **Text size.** Measured **[measured]** with HarfBuzz on the 687 padas transcribed at the time, for a card with a 300 px header, a 160 px footer, 72 px margins and a 1.55 em line step. Share of padas that fit one card:

| Body size | Gujarati | Hindi | Hinglish |
|---|---|---|---|
| 40 px | 95 % | 95 % | 90 % |
| 46 px | 93 % | 94 % | 85 % |
| 52 px | 90 % | 91 % | 74 % |

- **Pada length:** median 6 printed lines, 15 at p90, 89 at most. For longer padas, offer numbered 1080×1920 cards ("1/3") sent with `ACTION_SEND_MULTIPLE`, or share the text.
- **Legibility.** On a 360 dp phone a full-width card is shown at one third scale, so 46 px ≈ 15 dp. Indic scripts need larger sizes than Latin ([Thottingal](https://docs.thottingal.in/web-typography)), so stay at 46 px or more for Gujarati and Devanagari.
- **Background.** Cream with dark text by default, as reviewers ask (§1.2).

### 4.2 Line spacing **[measured]**

HarfBuzz over the 7,546 corpus lines:

| Font | hhea line height | Highest ink above baseline | Lowest ink below baseline | Tallest line |
|---|---|---|---|---|
| Noto Serif Gujarati | 1.447 em | 0.94 em | 0.39 em | 1.33 em |
| Noto Serif Devanagari | 1.555 em | — | — | 1.28 em |

On canvas, step baselines by at least 1.5 em (1.55 recommended) and put the first baseline at least 0.95 em below the top of the text box. In CSS, `line-height: 1.6` is safe.

### 4.3 Canvas pitfalls

1. **Fonts.** Canvas draws with whatever font is loaded at the call and never redraws ([MDN, CSS Font Loading](https://developer.mozilla.org/docs/Web/API/CSS_Font_Loading_API); [Mozilla bug 1442074](https://bugzilla.mozilla.org/show_bug.cgi?id=1442074)). **[measured]** In Chrome 158 the same line measured 652 px before `document.fonts.load` and 589 px after. Await `document.fonts.load('46px "Noto Serif Gujarati"', sample)` for every family and weight, with the exact `@font-face` family name, then measure.
2. **Shaping.** **[measured]** Conjuncts and reph were correct in Chrome's `fillText`. Draw each row with one `fillText` call and keep `letterSpacing` at 0.
3. **Wrapping.** Canvas does not wrap; wrap at spaces with `measureText`. `।` and `॥` have line-break class BA ([LineBreak.txt](https://www.unicode.org/Public/UCD/latest/ucd/LineBreak.txt)), so the space before them is a legal break. Join the daṇḍa and verse number to the previous word with U+00A0, at layout time only, in canvas and HTML alike.
4. **Tainting.** Under `file://` any drawn image makes the canvas cross-origin, and export then throws. **[measured]** A text-only card exported from `file://` (PNG 172 KB for 9 lines at 1080×1920). Draw ornaments with `Path2D`.

### 4.4 From the WebView to the share sheet

- **Bridge.** Google calls `addJavascriptInterface` legacy and recommends `addWebMessageListener`, with an origin allow-list and binary messages instead of base64, which adds about a third ([Android](https://developer.android.com/develop/ui/views/layout/webapps/native-api-access-jsbridge)). With first-party content only and every other URL answered with 404, the existing `shareImage(base64Png, …)` is acceptable for PNGs of a few hundred KB. Decode off the main thread; refuse payloads over about 8 MB. Never put the bytes in an Intent: the binder buffer is 1 MB ([TransactionTooLargeException](https://developer.android.com/reference/android/os/TransactionTooLargeException)).
- **Share.** Write the PNG to `cacheDir/shared/` and get a `FileProvider` URI. Send `ACTION_SEND` with `EXTRA_STREAM`, `image/png`, `FLAG_GRANT_READ_URI_PERMISSION` and `ClipData` (for the preview), the caption in `EXTRA_TEXT`, through `createChooser` ([Android](https://developer.android.com/training/sharing/send)). Delete files older than a day at start-up.
- **Save.** On Android 10+ save through MediaStore (`RELATIVE_PATH`, `IS_PENDING`), which needs no permission; on Android 7–9 offer the share sheet instead. `android/` already does both.

## 5. Hosting the bundled site in a WebView

### 5.1 `file:///android_asset` versus `WebViewAssetLoader`

| | `file:///android_asset/` | `WebViewAssetLoader` (`https://appassets.androidplatform.net/`) |
|---|---|---|
| Google's advice | advises against it ([local content](https://developer.android.com/develop/ui/views/layout/webapps/load-local-content)) | recommended (same page) |
| Origin | opaque, so `fetch`/XHR fail (same page) | a normal https origin |
| ES modules | loaded in CORS mode ([HTML](https://html.spec.whatwg.org/multipage/webappapis.html#fetch-a-single-module-script)), so they fail | work; DESIGN.md uses classic scripts anyway |
| `localStorage` | behaviour for `file:` is undefined ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage)) | per origin; needs `setDomStorageEnabled(true)`, off by default ([WebSettings](https://developer.android.com/reference/android/webkit/WebSettings)) |
| File access | assets stay readable even with `setAllowFileAccess(false)`, the default from targetSdk 30 (WebSettings) | file and content access fully off |

**No INTERNET permission is needed.** Without it, `setBlockNetworkLoads` defaults to true ([WebSettings](https://developer.android.com/reference/android/webkit/WebSettings)) and WebView makes every request cache-only ([net_helpers.cc](https://chromium.googlesource.com/chromium/src/+/main/android_webview/browser/network_service/net_helpers.cc)). It still offers each request to `shouldInterceptRequest` and serves what that returns ([aw_proxying_url_loader_factory.cc](https://chromium.googlesource.com/chromium/src/+/main/android_webview/browser/network_service/aw_proxying_url_loader_factory.cc)); requests nobody intercepts fail. Google warns that an unmatched path falls through to the network ([local content](https://developer.android.com/develop/ui/views/layout/webapps/load-local-content)), so answer 404 for everything else, as `android/` does.

**Desktop `file://`** (DESIGN contract 3): Chrome loads classic scripts and `@font-face` from `file://`; Firefox has allowed font loads from `file:` since 68.0.2/70 ([bug 1565942](https://bugzilla.mozilla.org/show_bug.cgi?id=1565942)); `localStorage` may be per file there, which is acceptable.

**Safest for a release not yet tried on many devices:** the asset loader with relative URLs and 404 for everything else; no INTERNET permission; DOM storage on; file and content access off; classic scripts; nothing computed at start-up that the build can compute.

### 5.2 Android 15 and 16

**Edge-to-edge.**

- From targetSdk 35, Android 15 enforces edge-to-edge, and the status-bar colour API no longer has any effect ([Android 15 changes](https://developer.android.com/about/versions/15/behavior-changes-15)). At targetSdk 36 the opt-out is removed ([Android 16 changes](https://developer.android.com/about/versions/16/behavior-changes-16)).
- WebView passes insets to CSS `safe-area-inset-*` from M136, for full-screen WebViews only, and for all WebViews from M144. IME resizing of the visual viewport starts at M139 ([WebView insets](https://developer.android.com/develop/ui/views/layout/webapps/understand-window-insets)).
- Old WebViews therefore need native padding for `systemBars | displayCutout | ime`. Either consume the insets from the start (the documented opt-out, which `android/` uses) or pass them on as `Insets.NONE` (Google's preferred form). Never consume them after first passing them on (same page).

**Back.**

- At targetSdk 36 on Android 16, `onBackPressed` is no longer called ([Android 16 changes](https://developer.android.com/about/versions/16/behavior-changes-16)). With every callback disabled, the system plays the back-to-home animation ([predictive back](https://developer.android.com/guide/navigation/custom-back/predictive-back-gesture)).
- `window.onAndroidBack()` answers asynchronously, so a callback that is always enabled swallows every back press and loses that animation.
- Add `AndroidBridge.setCanGoBack(bool)` to the contract: the page calls it on every route or sheet change, and native enables its callback only while it is true.

**Play and minSdk.** New apps and updates on Play must target API 36 from 2026-08-31 ([Play](https://developer.android.com/google/play/requirements/target-sdk)); a sideloaded APK is not bound by this. androidx.webkit 1.16 requires minSdk 24 ([release notes](https://developer.android.com/jetpack/androidx/releases/webkit)). API 24+ covers 99.4 % of devices and API 26+ 99.0 % ([distribution, 2026-10-01](https://composables.com/android-distribution-chart)).

## 6. A PDF in which Gujarati and Devanagari stay searchable

### 6.1 Measured comparison **[measured]**

Test set: 80 Gujarati lines chosen to be difficult (55 with િ; conjuncts such as ક્ષ, જ્ઞ, દ્ધ, શ્ર) and their Devanagari conversions; Noto Serif, A5, 11 pt. Each extractor cell reads "exact / found": exact means the line appears after NFC and whitespace collapsing; found means it appears with all whitespace removed. "Words" counts how many of the 436 distinct words PDFium's own search finds; PDFium is the engine of Chrome's viewer and of Android's PDF renderer.

| Generator | Script | ActualText | pdftotext | pdftotext `-raw` | MuPDF | PDFium text | PDF.js | Words |
|---|---|---|---|---|---|---|---|---|
| Chrome 158 | gu | yes | 14/78 | 63/80 | 73/73 | 1/80 | 8/22 | 436 (100 %) |
| Chrome 158 | hi | yes | 58/78 | 64/80 | 75/75 | 1/80 | 7/20 | 436 (100 %) |
| LibreOffice 24.2 | gu | yes | 14/78 | 62/80 | **80/80** | 54/80 | 0/0 | 436 (100 %) |
| LibreOffice 24.2 | hi | yes | 58/78 | 64/80 | **80/80** | 59/80 | 0/0 | 436 (100 %) |
| Typst 0.15 | gu | yes | 9/64 | 53/66 | 17/17 | 49/66 | 0/0 | 436 (100 %) |
| Typst 0.15 | hi | yes | 53/71 | 59/73 | 40/40 | 54/73 | 0/0 | 435 (99.8 %) |
| WeasyPrint 70 | gu | **no** | 2/10 | 9/10 | 9/9 | 8/9 | 5/9 | 322 (74 %) |
| WeasyPrint 70 | hi | **no** | 3/12 | 9/12 | 11/11 | 10/11 | 5/11 | 327 (75 %) |

PDFium search for the first three words of each line finds 70 of 70 for Chrome and LibreOffice, 68–69 for Typst and 25–28 for WeasyPrint. Whole lines are found only 61 times in 80, even for Chrome and LibreOffice, because long lines wrap in the PDF. English passes everywhere (at least 76 of 80 exact).

**Failure modes:**

- **WeasyPrint** writes no ActualText, and its ToUnicode map is wrong: િ comes out as "d" or "c", and વ as વિ.
- **MuPDF** doubles a vowel sign on Chrome PDFs (6 Gujarati and 4 Hindi lines: ોો, ાા) and doubles ે on Typst PDFs.
- **pdftotext without `-raw`** puts spaces inside words. So does **PDFium text** on Chrome's PDF, though PDFium search is not affected.
- **PDF.js** loses િ and reorders clusters, because it ignores ActualText ([bug 1669335](https://bugzilla.mozilla.org/show_bug.cgi?id=1669335)).
- **The font matters.** With Noto Sans Gujarati, Chrome's MuPDF text fell to 29 found, while pdftotext `-raw` rose to 79/80. Test the book's own fonts.

**TeX** was not installed; literature only. XeTeX's Devanagari text layer was wrong and font-dependent ([2014](https://tug.org/pipermail/xetex/2014-December/025677.html)), and its ActualText generation was experimental ([2016](https://tug.org/pipermail/xetex/2016-February/026484.html)). LuaHBTeX's ActualText struggles with reordered glyphs as in Devanagari ([2020](https://tug.org/pipermail/luatex/2020-October/007410.html)).

**Why:** a ToUnicode map alone cannot express reordered Indic glyphs; the syllable cluster is the smallest unit that maps reliably ([iText](https://iTextPDF.com/sites/default/files/2018-12/PP_Advanced_typography_in_PDF-compressed.pdf); [PDF Association](https://pdfa.org/wp-content/uploads/2020/06/OctoberPDFest-2020-Support-of-complex-scripts-in-PDF-Alexey-Subach.pdf)).

### 6.2 Generator and test

**Generator.** Chromium through Playwright: `page.pdf({ format: 'A5', outline: true, tagged: true, printBackground: true })`; `outline` and `tagged` were added in v1.42 ([Playwright](https://playwright.dev/docs/api/class-page#page-pdf)). It gives full CSS layout and bookmarks, and the viewer's search found 100 % of words and of three-word line starts. If an exact MuPDF text layer becomes a hard requirement, fall back to LibreOffice from generated Flat ODT: the cleanest layer, at the cost of a second typesetting path.

**Test** (replaces the wording in DESIGN.md). Normalise every source line of each edition to NFC, then check:

1. **(gating)** The line is found in `pdftotext -raw` output with all whitespace removed from both sides.
2. **(gating)** It is found the same way in PDFium text (`pypdfium2`, `get_text_range`).
3. **(gating)** PDFium search (`textpage.search`) finds the first three words of every pada.
4. **(gating)** `pdffonts` shows every font embedded, subset and with ToUnicode.
5. **(reported, not gating)** The MuPDF exact-match count.

Do not use PDF.js as an extractor. Chrome passed checks 1–3 on all 80 lines here. Write failures, by pada and line, to `dist/pdf-text-check.txt`.

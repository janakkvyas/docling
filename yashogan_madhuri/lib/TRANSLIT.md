# lib/translit.js: script conversion and search

`translit.js` converts the Gujarati text of the book into Devanagari, Hinglish (plain ASCII Roman) and IAST, and
gives every text a **search key**: the same word typed in Gujarati, in Hindi or in any usual Roman spelling gets the
same key. On top of the keys it implements the **search of the app**: the key of every word of a line with its word
breaks (`wordKeys`), a query parsed once (`parseQuery`), the matching rule with its tiers (`matchKey`), and
**highlight ranges** for a match in any of the four display scripts (`matchRanges`).

- One dependency-free file in UMD form. Under Node: `const T = require('./lib/translit.js')`. In the WebView: a
  classic `<script src="lib/translit.js">` defines the global `Translit` (works from `file://`).
- ES2017 only: no `import`/`export`, no `fetch`, no regex lookbehind, no `\p{…}`, no `Intl.Segmenter`, no `?.`/`??`.
- The file is UTF-8 with Gujarati in its string literals: the page that loads it must be UTF-8
  (`<meta charset="utf-8">`, or `<script charset="utf-8" src=…>`), as it must be for the book text anyway.
- Tests: `node --test lib/` from the project directory. (Node 22 runs a directory argument as a module; `lib/index.js`
  only loads `translit.test.js` for that command. Do not load `lib/index.js` from the app.)
- Fixtures: `lib/fixtures/sample-lines.json`, 32 lines of pdf pages 28 and 30 with their hand-checked Devanagari,
  Hinglish and IAST.
- Measurements: `node lib/search-measure.js` (about 15 s) prints every search figure quoted below, from every line
  of `data/book.json`. The figures here are from the development build (7,167 lines, 12,239 distinct printed words);
  re-run it after the verified build replaces the data. It is not part of the app or of the tests.

## API

| function | result |
|---|---|
| `toDevanagari(gu)` | Gujarati → Devanagari, code point by code point; reversible |
| `toGujarati(text, {exact})` | Devanagari → Gujarati; folds what Hindi typing produces (see below). With `{exact: true}` the nukta is kept |
| `toRoman(gu, {capitalize})` | Gujarati → Hinglish, plain ASCII, for reading aloud and singing. `{capitalize: false}` leaves out the capitals it adds at line and sentence starts (default `true`, today's output) |
| `toIAST(gu)` | Gujarati → IAST with diacritics, inherent vowel always written |
| `convert(gu, script, opts)` | `script` ∈ `"gu"`, `"hi"`, `"en"` (Hinglish), `"iast"`; anything else throws. `opts` go to `toRoman` |
| `detectScript(text)` | `"gu"`, `"hi"` or `"en"`: the script with most letters; ties go to gu, then hi; no Indic letter → `"en"` |
| `searchKey(text)` | text in Gujarati, Devanagari, Latin or a mix → key string (empty for no letters or digits) |
| `wordKeys(text)` | text in any script → the key of every word, separated by single spaces (`"sR vlB nm"`; `""` for none) |
| `parseQuery(text)` | a query in any script, parsed once: `{text, key, words, number}` plus compiled patterns (fields starting with `_` are private) |
| `matchKey(lineKey, query, {loose})` | how `query` (text or `parseQuery` result) matches a line key from `wordKeys`: `{tier, start, end, whole, dist, mask, loose}`, or `null` |
| `matchRanges(gu, query, script, {loose})` | `[[start, end], …]` (end exclusive, UTF-16 indices) into `convert(gu, script)` to highlight; `script` defaults to `"gu"` |

Also exported: `version` (`"1.1.0"`) and `scripts` (`["gu", "hi", "en", "iast"]`). All functions accept `null` /
`undefined` as the empty string. The conversions work on whole texts: spaces, newlines, punctuation, Latin and
anything unmapped are passed through unchanged, so line structure and spacing never change. Version 1.1.0 changed
two keys: typed `z` is now keyed like ઝ (it was જ) and `hra` at the start of a word like હૃ; nothing else in
`searchKey`, and nothing in the conversions, changed.

### Using it for search (the app)

```js
// BUILD TIME (web/data/keys.js): one string per searchable line, in the order the app indexes its lines.
// About 25 µs per line here (0.2 s for the book), so do it at build time, not on the phone.
const lineKeys = lines.map((l) => Translit.wordKeys(l.gu));

// PER QUERY (debounced)
const q = Translit.parseQuery(input);           // input in Gujarati, Devanagari or Roman
if (q.number !== null) { /* offer the pada whose id is q.number ("7", "32a") and skip the text search */ }
if (!q.words.length) { /* no letters: show the empty state */ }
const hits = [];
for (let i = 0; i < lineKeys.length; i++) {
  const m = Translit.matchKey(lineKeys[i], q, { loose: true });   // strict, and loose only where strict fails
  if (m) hits.push({ line: i, m });
}
// rank per pada (below); for the rows on screen, highlight with the same query and options
const ranges = Translit.matchRanges(line.gu, q, displayScript, { loose: true });
```

Always pass the same options to `matchKey` and `matchRanges`: then a line has highlight ranges exactly when it
matches (tested), and every hit can be highlighted. `{loose: true}` is recommended for both: it never changes a
strict match, it only adds matches (flagged `m.loose`) for lines the strict pass does not find. The line keys need
no positions: `matchRanges` recomputes them from the Gujarati line, which costs nothing for the rows on screen.

**Ranking (research/APP_RESEARCH.md §3.3).** Show one row per pada, its best line, and order the padas by the first
rank that applies:

1. the pada whose id is `q.number`;
2. its first line matches at its very start: `!m.loose && m.tier === 1 && m.start === 0` on the first line;
3. a line with `m.tier === 1`: the query, all its words in order, starts at a word start (a word prefix; joined and
   apart printing both count, see "Matching rule");
4. a line with `m.tier === 2`: every query word starts a word of the line, in order, with other words between;
5. (two or more query words) the `m.mask` values of the pada's strict lines (`!m.loose`), OR-ed, cover every query
   word (`(1 << q.words.length) - 1`, up to 30 words): each word starts a word somewhere in the pada. A line with
   `m.tier === 4` is not a result by itself;
6. a line with `m.tier === 3`: the query only inside a word (the print joins many words, so keep this tier);
7. matches with `m.loose === true`, by their own tier.

Within a rank: `m.whole` (the match is whole words) first, then the smaller `m.dist`, then the first line of a pada
before its other lines, then book order. Measured over every line of the book, one query takes 3.3 ms strict and
5.2 ms with the loose pass on the build machine (a phone is several times slower), so a plain scan is enough;
render 50 rows and more on scroll.

## Research: what the scheme is based on

Studied for conventions only; no text, wording or layout was taken from any source. The only text this library is
tested on is our own transcription of the scanned book.

- **Hunterian transliteration** (the Government of India's official romanisation of Indian names; Wikipedia,
  "Hunterian transliteration"): plain ASCII, `ch`/`chh`, `sh` for both श and ष, `aa`/`ee`/`oo` optional for long
  vowels, no marking of retroflexes.
- **UNGEGN**, report on the romanisation of Hindi: Hunterian as the national system, with the observation that
  Hindi romanisation in practice drops the inherent vowel at the end of words.
- **Lyrics as Hindi and Gujarati singers write them** (studied on Braj kirtan lyric collections such as the
  brajrasik site): `shri`, `vallabh`, `naam`, `kripa`, `gyaan`, `jai`/`jay`, `mein`, `hain`, `charan`, `krishna`,
  `hriday`, `swaami`; long ā as `aa` inside words but `a` at the end (`seva`, `kripa`, `radha`); final schwa
  dropped, but kept after clusters that cannot end a word (`nitya`, `krishna`, `putra`); `ri` for ṛ.
- **IAST** and **ISO 15919** (Wikipedia, "International Alphabet of Sanskrit Transliteration", "ISO 15919"):
  `toIAST` follows IAST; for the letters IAST lacks (nukta letters, ઍ, ઑ, candrabindu) it uses ISO 15919-style
  forms.

## Exact conversion (Gujarati ↔ Devanagari)

Every Gujarati letter has its Devanagari twin at code point − 0x180 (ક U+0A95 → क U+0915). `toDevanagari` maps
exactly the ranges U+0A81–83, 85–8D, 8F–91, 93–A8, AA–B0, B2–B3, B5–B9, BC–C5, C7–C9, CB–CD, D0, E0–E3, E6–F0;
the daṇḍas `।` `॥` are shared. Unmapped characters pass through: ૱ (rupee sign), ૹ, U+0AFA–0AFF, Latin, digits of
other scripts, punctuation, `⟨?⟩`.

Nothing is "corrected" into standard Hindi spelling: the print's શ્રૃંગાર stays श्रृंगार (not शृंगार), ઓર stays
ओर (not और), કરૂં stays करूं (anusvara, not करूँ), ળ stays ळ, ઍ becomes ऍ. Consequently
`toGujarati(toDevanagari(x)) === x` for every line of the corpus, and `toGujarati(toDevanagari(x), {exact: true})
=== x` for every string over the whole Gujarati block (both tested).

`toGujarati` also accepts what Hindi keyboards produce, folded to what a Gujarati printer would set:

| Devanagari | Gujarati | why |
|---|---|---|
| क़ ख़ ग़ ज़ ड़ ढ़ फ़ य़ (precomposed U+0958–095F or letter + ़) | ક ખ ગ જ ડ ઢ ફ ય | Gujarati print has no nukta; `{exact: true}` keeps it as ઼ |
| ऩ ऱ ऴ | ન ર ળ | same |
| ँ (candrabindu) | ઁ | kept: the print has ઁ (વહાઁ, ફઁદે) |
| ऀ (inverted candrabindu) | ઁ | |
| ZWJ, ZWNJ (half-form controls: क्‍ष) | dropped | the corpus has none |
| ऄ, ऎ ऒ, ॆ ॊ, ॏ, ॲ | અ, એ ઓ, ે ો, ૌ, ઍ | nearest Gujarati letter |
| Vedic accents U+0951–0954 | dropped | |

## Hinglish (`toRoman`)

Plain ASCII, as Hindi and Gujarati speakers write kirtans, meant to be read aloud and sung. Each line starts with a
capital, and in prose so does each sentence (after `.` `?` `!`, also behind a closing bracket or quote, when a space
follows). `toRoman(gu, {capitalize: false})` adds none of these capitals, for text shown where a capital is wrong
(a line under the Gujarati, a fragment, a list entry); it changes nothing else, so the output has the same length
and `matchRanges` indices fit both. Latin letters of the source keep their case either way. Punctuation, quotation
marks, spacing and line breaks are kept; `।` → `|`, `॥` → `||`, Gujarati and Devanagari digits → ASCII (`॥૧॥` →
`||1||`).

### Letters

| Gujarati | Hinglish | | Gujarati | Hinglish |
|---|---|---|---|---|
| ક ખ ગ ઘ ઙ | k kh g gh n | | પ ફ બ ભ મ | p ph b bh m |
| ચ છ જ ઝ ઞ | **ch chh** j jh n | | ય ર લ ળ વ | y r l l v (w) |
| ટ ઠ ડ ઢ ણ | t th d dh n | | શ ષ સ હ | **sh sh** s h |
| ત થ દ ધ ન | t th d dh n | | ક્ષ, જ્ઞ | ksh, **gy** |
| અ આ | a, aa / a | | ઇ ઈ | i, ee / i |
| ઉ ઊ | u, oo / u | | ઋ (ૃ) | ri |
| એ ઐ | e, ai | | ઓ ઔ | o, au |
| ઍ ઑ | e, o | | ઌ | lri |
| ં ઁ | n / m (below) | | ઃ | h / silent (below) |
| ઽ | `'` | | ૐ | om |

Nukta letters (only in text converted from Hindi with `{exact: true}`): क़ q, ख़ kh, ग़ g, ज़ z, ड़ d, ढ़ dh, फ़ f.

- **ā, ī, ū**: `aa`, `ee`, `oo` inside a word, `a`, `i`, `u` at its end: નામ naam, સૂરત soorat, દીન deen, but
  સેવા seva, માધુરી maadhuri, હરિ hari. A one-syllable word keeps the long form (ના naa, ગા gaa), and so does a
  nasalised final ā (કહાં kahaan). ī and ū are written short before y or another vowel (આવીયા aaviya, જાઈએ jaaie,
  not jaaeee) and when written as a separate letter after a vowel (વધાઈ vadhaai). શ્રી is always `shri`
  (શ્રીનાથજી shrinaathji), because that is how everyone writes it.
- **ṛ** → `ri`: કૃપા kripa, હૃદય hriday, દૃષ્ટિ drishti, ઋષિ rishi, અમૃત amrit. The print's ર + ૃ is read once:
  શ્રૃંગાર shringaar (as શૃંગાર).
- **v** after a consonant is `w` (સ્વામી swaami, દ્વાર dwaar, ઈશ્વર eeshwar), except after ર and હ and in a
  medial દ્વ / ત્વ (તત્ત્વ tattva, શ્રીમદ્વલ્લભ shrimadvallabh).
- **Doubled aspirates** write the first one plain: વિઠ્ઠલ vitthal (not viththal), ઉદ્ધાર uddhaar.

### The inherent vowel (schwa)

Hindi readers do not pronounce the inherent vowel at the end of most words, and they write lyrics accordingly.
The rules, in order:

1. **End of word, after one consonant**: dropped (વલ્લભ vallabh, નામ naam, કમલ kamal), except after `iy`
   (જીય jiya, પિય piya: "jeey" would be misread).
2. **End of word, after a cluster**: dropped only if the cluster can end a Hindi word (a nasal + stop: અંત ant,
   કંઠ kanth; r + anything but y r l v h: ધર્મ dharm, માર્ગ maarg; a sibilant + k ṭ ṭh t th p ph: પુષ્ટ pusht;
   stop + stop: ભક્ત bhakt; kṣ: પક્ષ paksh). Every other cluster keeps it: નિત્ય nitya, કૃષ્ણ krishna,
   પુત્ર putra, બ્રહ્મ brahma, સર્વ sarva, ધન્ય dhanya, મંત્ર mantra.
3. **One-syllable words** keep it: ન na.
4. **Inside a word** the schwa is kept, with one exception: in `V C₁a C₂V₂#` the `a` is dropped when the last
   syllable is a joined suffix or second member, i.e. `C₂V₂` (with an optional anusvara) is one of મેં મૈં માં કો
   કૌ કોં કૌં કી કીં કા કાં કૈ કૈં સોં સૌં સો સૌ તેં તૈં પૈ પૈં પેં ના ની નો નું નાં નીં થી તા તાં તી તો જી જુ
   જૂ રો રૌ, or ends in ો / ૌ, or `C₂V₂C₃` is one of દાસ નાથ રાજ નામ ધામ કાર લાલ રૂપ ધર: રસના rasna, મનમેં
   manmein, સુતકો sutko, સગરો sagro, ચરચો charcho, વલ્લભજી vallabhji, વિઠ્ઠલનાથ vitthalnaath, ગિરધર girdhar.
   It is not dropped where the two consonants would merge or read differently: before ય or હ (નયન nayan, મોહન
   mohan: "mohn"), between identical or aspirate-pair consonants, g/j + n, r before ī/ū, m before a labial or v, or
   with a nukta.

The medial rule is deliberately conservative: a kept schwa is never wrong to sing (Braj singing often sustains
it), while a wrongly dropped one makes a word unreadable. The cost is spellings like `nirakhanayan`, `gunagaan`,
`praanajeevan` where singers would write "nirakh nayan", "gungaan", "praanjeevan".

### Anusvara and candrabindu

- before a consonant: `m` before p ph b bh m (અંબુજ ambuj, કુંભ kumbh, કંપ kamp) and after a short a before v
  (સંવત samvat, વારંવાર vaaramvaar); otherwise `n` (અંગ ang, પંચ panch, સુંદર sundar, સંસાર sansaar, હંસ hans,
  સંયમ sanyam, પાંવ paanv, કુંવર kunvar);
- at the end of a word: `m` after the inherent a (હૃદયં hridayam, યુગલં yugalam: Sanskrit -aṃ), `in` after e
  (મેં mein, as everyone writes it), `n` elsewhere (હૈં hain, કરૂં karun, ગાઉં gaaun, નહીં nahin); the word ઓં is
  `om`;
- candrabindu is treated like anusvara (વહાઁ vahaan).

### Visarga, avagraha, ૐ

Visarga is `h` at the end of a word (નમઃ namah, પ્રાતઃ praatah) and silent before a consonant (દુઃખ dukh,
અંતઃકરણ antakaran, નિઃસાધન nisaadhan). Avagraha is an apostrophe (સોઽહમ્ so'ham). ૐ is `om`.

## IAST (`toIAST`)

Standard IAST, lower case, inherent vowel always written: શ્રી વલ્લભ śrī vallabha, કૃપા kṛpā, ઋષિ ṛṣi, દુઃખ
duḥkha, જ્ઞાન jñāna, ક્ષમા kṣamā, ચરણ caraṇa, છબી chabī, વિઠ્ઠલ viṭhṭhala, ળ ḷ (સાંભળેલું sāṃbhaḷeluṃ).

- anusvara `ṃ` everywhere (હૃદયં hṛdayaṃ, આનંદ ānaṃda: IAST writes the sign, not its pronunciation);
  candrabindu `m̐` (વહાઁ vahām̐); visarga `ḥ`; avagraha `'`; ૐ `oṃ`; a final virama simply ends the word (લલિતમ્
  lalitam);
- a + an independent ઇ / ઉ gets a diaeresis so it cannot be read as the diphthong: ભઇ bhaï, ગઉ gaü;
- letters outside IAST, ISO 15919-style: ઍ ê, ઑ ô (ડૉ ḍô), ઌ l̥, nukta letters q k͟h ġ z ṛ ṛh f ẏ;
- `।` → `|`, `॥` → `||`, digits → ASCII, as in Hinglish. No capitals are added.

Search reads IAST typed with its marks (they fold into the same keys, below) and without them: ā ī ū ṭ ḍ ṇ ś ṣ typed
as plain letters fold the same way; ṃ typed m is accepted before a consonant (the strict rule "m for ં") and at the
end of a word (loose, "IAST typed without its marks" in the table below). The app shows IAST as the rendering
"English" (`ia` in its settings).

## Search key (`searchKey`)

Both sides, Indic text and Roman typing, are read into one phoneme alphabet and folded by the same steps. The key
alphabet: consonants `k K g G c j J t T d D n p P b B m y r l v s h` (capitals are aspirates, so that b + h (बह) is
never bh (भ)), vowels `a i u e o`, `R` (vocalic r after a consonant), digits `0-9`. Everything else (spaces,
punctuation, daṇḍas) is dropped. Devanagari is first converted with `toGujarati`; Latin is lower-cased,
NFC-normalised and read with digraphs (`chh` `ch` `kh` `gh` `jh` `th` `dh` `ph` `bh` `sh` `aa` `ee` `ii` `oo` `uu`)
and singles (`x` = ks, `w` = v, `z` = jh (ઝ), `q` = k, `f` = ph); IAST/ISO letters are folded first (ś ṣ → s, ṭ → t,
ḍ → d, ṇ ṅ ñ ṃ → n, ṛ → vocalic r, ḥ → visarga, ḷ → l, ā → a, …). The nukta letter જ઼ (ज़, z) is keyed like typed z.

Steps, applied word by word:

1. **ṛ**: after a consonant the vowel `R` (કૃપા kRp); otherwise `r i` (ઋષિ risi). The print's ર + ૃ after a
   consonant is the same `R` (શ્રૃંગાર = શૃંગાર = shringaar).
2. **visarga**: dropped before a consonant (દુઃખ = dukh), `h` elsewhere (નમઃ = namah).
3. **glide y** between a vowel and i / e is dropped: gayi = gai, gaye = gae, aayi = aai.
4. **vowel pairs**: ai = e, au = o, ei = e, ou = o, doubled vowels = one. So હૈ = હે = hai = he, ઔર = ઓર = aur =
   or, મેં = mein = men.
5. **jñ**: gy = gny = jny = dny, and gn / jn before a or at the end of a word: gyan = gnan = jnan = જ્ઞાન.
6. **vocalic r**: consonant + r + i/u, and consonant + r + consonant, become `R`: kripa = krupa = krpa = કૃપા,
   shri = sri = shree = શ્રી, hriday = hruday. At the start of a word, h + r + a is `hR` too: hraday = હૃદય (the
   book has no word in હ્ર, so this costs nothing; elsewhere r + a stays r + a, see "Kept distinct").
7. **m before a labial or v** is the anusvara `n`: sampoorn = sanpoorn, samvat = sanvat = સંવત.
8. **geminates and aspirate pairs collapse**: ll = l (vallabh = valabh), ddh = dh, tth = thth (vitthal = viththal).
9. **jay**: j + a + y (+ a) before a consonant or the end of the word is `je`: jay = jaya = jai = જય = જૈ.
10. **inherent a**: after a consonant, `a` is dropped unless a vowel or y follows: naam = nam = naama, charan =
    charana, vallabh = vallabha, dharam = dharm.

### What is folded, and why

| folded together | why |
|---|---|
| a / ā, i / ī, u / ū, e / ai, o / au | Roman typing marks length inconsistently (nam/naam) and the print itself varies (સુરત/સૂરત, હે/હૈ, ઓર/ઔર) |
| final and medial inherent a | vallabh/vallabha, charan/charana, girdhar/giridhar-type print variation |
| retroflex / dental (ṭ t, ḍ d, ṇ n), ś / ṣ / s, ch / chh | not distinguished in casual Roman typing; the print alternates ણ/ન (ચરણ/ચરન, ગુણ/ગુન) and શ/સ (શરણ/સરન) |
| ṛ / ri / ru / r + consonant after a consonant; hra at a word start | kripa/krupa/krpa; Gujarati speakers say "kru", Hindi "kri"; hraday |
| shri / sri / shree | śrī |
| jñ / gy / gn / jn | Hindi says "gy", Gujarati "gn", Sanskrit "jñ" |
| z / jh | z is how 70 % of Gujarati typists write ઝ (research §2.2); a query's z also finds જ in the loose pass |
| v / w, q / k, f / ph, x / ks | spelling habits |
| doubled consonants and aspirate pairs | vallabh/valabh, vitthal/viththal |
| anusvara / n / m before a labial or v | sampoorn/sanpoorn; the print writes either ં or a nasal letter (ચિન્તામણિ/ચિંતામણિ) |
| visarga before a consonant is silent | દુઃખ is typed and sung "dukh" |
| glide y before i / e | gaye/gae, aayi/aai |
| jai / jay / jaya | the one word-specific fold: "jai" is the usual spelling of જય |

Other typing habits are accepted by the query, not folded into the key, because folding them would merge
different printed words: see "What a query accepts".

### Kept distinct, and why

- **y / j**: યમુના yamuna ≠ જમુના jamuna, યશોદા ≠ જસોદા. They are different printed words and readers search for
  the one they know.
- **b / v**: બધાઈ badhai ≠ વધાઈ vadhai, બ્રજ braj ≠ વ્રજ vraj. Same reason; folding them would also merge many
  unrelated words.
- **aspiration** (k/kh, g/gh, j/jh, t/th, d/dh, p/ph, b/bh), except ch/chh: kaal ≠ khaal, dhan ≠ dan, bahut ≠
  bhut. Aspiration is reliably typed and carries meaning; a dropped h is accepted in the loose pass only.
- **r + a vs ṛ / r + i**: prat (પ્રત) ≠ prit (પ્રીત, keyed like પૃત); grah (ગ્રહ) ≠ grih (ગૃહ). Typed r + a for ṛ
  (krapa) is accepted in the loose pass only.
- **vowel quality**: a ≠ i ≠ u ≠ e ≠ o (gayan ≠ gyan, because the a before y is kept).

These pairs stay apart in matching too, in both passes (tested): "yamuna" hits 30 lines and "jamuna" 2, "vraj" 142
and "braj" 20, "vadhai" 60 and "badhai" 33, and none of them finds the other's lines.

### False matches the folding admits

Measured on the transcription (corpus/r2, about 10,200 distinct printed words, 8,600 distinct keys; 1,240 keys
are shared by two or more printed spellings). Most shared keys are genuine print variants of one word (ચરણ/ચરન,
ગુણ/ગુન, શરણ/સરન/શરન, પૂરણ/પૂરન/પૂર્ણ, મારગ/માર્ગ, ઓર/ઔર, હે/હૈ, કો/કૌ, નહી/નહિ/નાહી, રૂપ/રુપ). Real false
matches, by cause:

- **vowel length and the dropped a**: મન/માન, રસ/રાસ, પદ/પાદ, પર/પાર, ભાવ/ભવ, દાસ/દસ, જન/જાન, કર/કાર,
  મત/માત, તપ/તાપ, ઉદાર/ઉદર, કમલ/કમલા, કરુણા/કરૂં (karuna/karun), કર્મ/ક્રમ (karm/kram).
- **sibilants and ch/chh**: સંત/શાંત, શુદ્ધ/સુધ, ચંદ/છંદ, ચિત/છિત.
- **diphthong folds**: કે/કૈ/કઈ, પે/પાઈ/પૈ, રે/રાઈ, તે/તૈ/તાઈ, ને/નાઈ, ભઈ/ભાઈ (a + ī = ai = e).
- **the jay fold**: જય/જૈ/જે/જાય/જાઈ all key as `je`; a search for "jai" also finds "jaay" (goes).
- **vocalic r**: a consonant + r + i/u is the same as a consonant + ṛ: પ્રીત/પૃત, ક્રુદ્ધ/કૃદ્ધ.
- **gn before a**: લગ્ન (lagna) keys as lagya, so it also matches લગ્યા. (અગ્નિ, agni is unaffected: the rule
  needs a or the end of the word after the n.)
- **word-final anusvara after a** is m: નં = નામ, હૃદયં = હૃદયમ.
- **z = jh**: a word typed with z for જ (zamana) keys with J; the query still finds જ, in the loose pass.

## Search: word keys, queries and the matching rule

The search of DESIGN.md and research/APP_RESEARCH.md §3.3: keys computed at build time with their word breaks, a
plain scan, results in tiers, whole aksharas highlighted.

### Word keys (`wordKeys`)

`wordKeys(text)` is the key of every word of `text`, separated by single spaces, with no leading, trailing or
double space: `શ્રી વલ્લભ નામ રટુ રસના ।` → `sR vlB nm rtu rsn`. The text may be a Gujarati line or a query in any
script (`wordKeys("Shree Vallabha!") === wordKeys("श्री वल्लभ") === "sR vlB"`).

- A word is a run of Gujarati letters, a run of Latin letters, or a run of digits; an apostrophe between two letters
  stays inside the word (the print's elision mark: વા’લો, ‘મ’ધુર; avagraha typed as `'`: so'ham). Everything else
  separates words; a word whose key is empty is left out.
- A શ્રી printed or typed joined to the word after it is a word of its own: `શ્રીવલ્લભ` → `sR vlB`,
  `શ્રીમદ્વલ્લભ` → `sR mdvlB`, `shrinathji` → `sR nTji`. The print joins શ્રી to the word after it 497 times
  (શ્રીવલ્લભ 202 times), and the name must start a word for "vallabh" to be a word-prefix match. Only શ્રી is
  split: શૃંગાર, સૃષ્ટિ, શ્રુતિ have the same key start `sR` and stay whole. In Roman, where Hinglish writes
  શૃંગાર "shringaar" and સૃ "sri", a word is split only after sh / ś / ṣ + ri / ree / rī, and not before an
  anusvara as Hinglish writes it (n + consonant, m + labial).
- `wordKeys(x)` with its spaces removed is `searchKey(x)`, always; for one word (other than a joined શ્રી)
  `wordKeys(w) === searchKey(w)`.
- Every line of the corpus has the same word keys in Gujarati, Devanagari, Hinglish and IAST (tested), so a line
  copied from any edition and pasted as a query has the same words.
- The book's keys take about 240,000 characters; computing them takes 0.2 s on the build machine.

### Queries (`parseQuery`)

`parseQuery(text)` parses a query once; pass the result to `matchKey` and `matchRanges` for every line (a plain
string works too, but is parsed again on every call). Fields:

| field | value |
|---|---|
| `text` | the query as given |
| `key` | `searchKey(text)` |
| `words` | the query's word keys, `wordKeys(text).split(" ")`; `[]` when the query has no letters or digits |
| `number` | the pada id the query names, or `null`: digits in any script, optionally after pad / pada / પદ / पद / `#`, optionally with a sub-number: `7`, `007`, `pad 7`, `પદ-૭`, `पद ७`, `#7` → `"7"`; `32a`, `32 (a)`, `૩૨ (અ)`, `३२ ब` → `"32a"` / `"32b"`. Anything else in the query (`7 radha`, `॥૧૨॥`) gives `null` |

### The matching rule (`matchKey`)

`matchKey(lineKey, query, {loose})` matches a query against a line key from `wordKeys`.

**The pattern of a query.** Each query word becomes a pattern over the line key:

- its key letters in order, and between any two of them the line may have a word break (one space). So a word typed
  joined finds words printed apart ("shrivallabh" finds શ્રી વલ્લભ); query words are joined the same way, so a query
  typed apart finds words printed joined ("nand nandan" finds નંદનંદન). A word-start match may be a word prefix:
  "man" finds the મન of મનમેં in tier 1;
- two allowances undo what folding does to a word typed joined: a consonant may follow its own double across a word
  break (typed joined, "aajjagat" folds to one j, and finds આજ જગત; "vallabhbhavan" finds વલ્લભ ભવન), and an `a`
  kept before a vowel or y may be a word break instead ("krishnaekadashi" finds કૃષ્ણ એકાદશી, "ramayash" રામ યશ).
  Between query words, likewise, the line may have the `a` a joined print keeps ("ram yash" finds રામયશ);
- the letter classes and optional pieces of the accepted typing habits ("What a query accepts").

**Tiers.** The result for one line:

| tier | meaning | `start`, `end` |
|---|---|---|
| 1 | the query (all its words, one after another) starts at a word start of the line | the span of the best occurrence in `lineKey`; `start === 0` is the start of the line |
| 2 | two or more query words: each starts a word of the line, in the order typed, with other words between | from the first word's start to the last word's end (leftmost choice) |
| 3 | the query starts only inside a word | the span of the best occurrence |
| 4 | two or more query words: only some of them start words of the line | `-1`, `-1` |
| `null` | none of this | |

Fields: `whole` is true when a tier-1 match also ends at a word end (whole words: "naam" on નામ, not on નામદેવ).
`dist` is the edit distance between `q.key` and the matched letters (spaces removed): 0 when the line has exactly
the typed key, 1 for each variant the match needed (a tail n, a missing final ં, a doubled consonant at a join, j
for z, an aspirate for a plain letter); for tier 2 it compares the matched words, for tier 4 it is 0. `mask` has bit
`i` set when query word `i` (the first 30 words) starts a word of the line; all bits for tiers 1 and 2. `loose` says
which pass matched. Among several occurrences in a line the best is a whole word first, then the smaller `dist`,
then the leftmost.

**Two passes.** The strict pass uses the key and the habits accepted for everyone. With `{loose: true}`, a line the
strict pass does not match (or matches only in tier 4) is tried again with the loose habits, and a tier 1–3 match
there is returned with `loose: true`. A strict match is never replaced or reordered by the loose pass.

**Properties (tested).** A line whose `searchKey` contains `searchKey(query)` always matches in tier 1 or 3, so
nothing plain key containment found is lost. `matchRanges(gu, query, s, opts)` is non-empty exactly when
`matchKey(wordKeys(gu), query, opts)` is not `null`, for each display script and both passes.

**Measured** on the development build, lines hit per tier (strict) and added by the loose pass:

| query | lines containing its key | tier 1 / 2 / 3 / 4 | loose adds |
|---|---|---|---|
| radha | 227 | 9 / 0 / 218 / 0 | 0 |
| nand | 353 | 68 / 0 / 285 / 0 | 3 |
| ras | 1,211 | 602 / 0 / 609 / 0 | 0 |
| shri vallabh | 890 | 888 / 24 / 2 / 814 | 0 |
| vallabh | 1,137 | 1,122 / 0 / 15 / 0 | 0 |
| vallab | 2 | 0 / 0 / 2 / 0 | 1,137 |
| nahin | 179 | 167 / 0 / 12 / 0 | 225 |
| नहीं | 179 | 324 / 0 / 80 / 0 | 0 |
| sunder | 0 | 45 / 0 / 5 / 0 | 0 |

Word-prefix matching is what makes short keys useful: "radha" keys as `rD`, which occurs inside 218 other lines
(ગિરધર). The first three words of every pada's first line find that line at its start (tier 1, `start` 0) in 723
of 723 padas when typed in Gujarati, Devanagari, Hinglish or IAST, in Hinglish without long vowels, with the final
nasals dropped, or with z for jh and ru for ṛ; with every aspirate typed without h, in the loose pass, also 723.
All three words typed as one word: 661 of 723 (see "Known misses").

### What a query accepts

The gaps measured in research/APP_RESEARCH.md §2.3–2.4, each decided on the book: for each typing habit, the book
words written with it (distinct, with occurrences), how many the habit's spelling finds as a whole word, and the
false whole-word matches the rule adds when every book word is typed plainly (its Hinglish; its Gujarati for Indic
queries), not counting the habit's own variants. Re-run with `node lib/search-measure.js`.

| habit | example | decision | found with the rule | false matches added | why |
|---|---|---|---|---|---|
| z for ઝ | zule = ઝૂલે | **key**: z = J | 105 of 105 words (132 occ.); 0 before | (see z for જ) | 70 % of Gujarati typists write ઝ as z |
| hra for હૃ | hraday = હૃદય | **key**, at a word start | 14 of 14 (102) | 0 | the book has no word in હ્ર |
| final ં dropped | nahi = નહીં, kaha = કહાં, mai = મેં | **strict**: a query word ending in a written vowel may have n after it, in the same printed word | 811 of 818 (2,061 of 2,068) | 402 pairs, all words the query already finds as a word prefix (le = લેન, seva = સેવન): they become whole-word matches at `dist` 1 | 60 % of Gujarati typists drop it; it also lets a phrase run on: "nahi koi" finds નહીં કોઈ |
| the print lacks the query's final ં / ઃ | नहीं = નહી, कहाँ = કહા | **strict**, for Indic and IAST queries, only at the end of the printed word | 292 of 292 (4,773) | 94 (1,140), mostly -ાઉં = -ો through the au = o fold (રહાઉં = રહો) | the print has both forms of 286 words (નહી 41 / નહીં 116, કહા 61 / કહાં 14, કો 243 / કોં 57) |
| Roman final -n the print lacks | nahin = નહી | **loose** (words of two syllables or more ending in -in / -un / -en / -on) | 186 of 286 (1,699 of 4,733) | 114 (1,236): tarun = તરુ, rahaaun = રહો, motin = મોતિ | a Roman n may be a real ન (kaun ≠ કો), so not strict |
| IAST typed without its marks: final m for ં / ઁ | paum = pāuṃ = પાઉં, nahim = નહીં, jaham = જહાં | **loose**: a Roman m ending a word (after its first letter) also matches n | 863 of 878 (2,233 of 2,248) | 112 (1,966): naam = નમન, dhaam = ધન, vaam = વન | an English reader types what IAST shows, less the marks; a Roman final m is mostly a real મ (naam = નામ), so not strict. Medial ṃ typed m is the rule below |
| m for ં before a non-labial | samsar = સંસાર, hamsa = હંસ | **strict**: a Roman m after a word's first letter, before a consonant, also matches n | 1,033 of 1,068 (2,896 of 2,954) | 18 (64), even with medial schwas dropped as typists do: kaamna = કાનન, samta = સંત | cheap and common |
| -er for -ar | sunder = સુંદર | **strict**: a Roman word of two syllables or more ending in consonant + er may lack the e | 252 of 258 (695 of 705) | 1 (laher = લહર) | |
| final ઃ dropped | prata = પ્રાતઃ | **off** | 6 of 12 (7 of 17) | 75 (926): de = દેહ, ne = નેહ, le = લેહ | 17 word-final visargas in the book; "praat" still finds પ્રાતઃ as a word prefix |
| z for જ | zai = જય | **loose** | 1,300 of 1,354 | 25 (139): maanz = માંજ, zaal = જલ | most z means ઝ (research: "accept j in a fallback pass") |
| ra for ṛ | krapa = કૃપા, vrandavan | **loose**: Roman r after a consonant also matches R | 288 of 296 (1,079 of 1,096) | 35 (223): prat = પ્રીત, grah = ગૃહ | strict would merge prat/prit, grah/grih |
| aspirate typed without h | vallab = વલ્લભ, duk = દુઃખ, bakt = ભક્ત | **loose**: every Roman k g j t d p b also matches its aspirate | 3,077 of 3,150 (10,189 of 10,543) | 588 (4,018) | see below |
| the same, at the end of a word only | vallab | **off** in the strict pass | 302 of 308 (2,277 of 2,503) | 98 (885): sab = સભા, pad = પઢ, mat = મથ, sat = સાથ | the narrow rule merges the commonest short words |
| d for ળ | gokud = ગોકુળ | **off** | 92 of 92 (117) | 85 (724): pad = પલ, laad = લાલ, sada = સાલ | 117 occurrences, mostly the Gujarati prose |

**The dropped aspirate.** Folding aspiration into the key would merge kaal/khaal, dhan/dan, bahut/bhut and add 588
false whole-word matches. The narrower rule, a final aspirate only (vallab), still merges sab/સભા, pad/પઢ,
sat/સાથ, mat/મથ (98 false matches among the commonest words), so it is not in the strict pass either. The habit is
left to the ranking: the loose pass accepts any Roman unaspirated stop as the aspirate, but only for lines the
strict pass does not match, and the app lists those after every strict result. "vallab" then finds the 1,137 lines
of વલ્લભ, while "sab" keeps its own lines first and finds સભા only among the loose results.

### Known misses (false negatives)

- **duhkh**, typed with the h of the visarga, does not find દુઃખ (dukh and duḥkha do). This is also IAST typed
  without its marks (duḥkha as "duhkha"); 20 words of the book have a visarga inside them (દુઃખ, અંતઃકરણ,
  નિઃસાધન).
- **IAST without marks, an anusvara before a vowel**: "cami" does not find cāṃī (ચાંઈ); type cāṃī, chain or chami.
- **a word typed joined across a word that starts with a vowel**: folding the joined word merges the vowels (nitya
  uthi typed "nityauthi" has a + u = o; "vallabhavani" loses the a of અવની). Also a Roman join that reads as
  something else: t + h = th ("gaavathai" for ગાવત હૈ), m + p or m + v = anusvara ("tumpar"), j + n + a = jñ. Of
  the first three words of every first line typed as one word, 661 of 723 are found; typed apart, all.
- **y-glide and jay at a join**: "gaye" keys `gae` but "ga ye" keys `gye`; "jay" folds to `je` only inside its word.
- **partial queries** that stop inside an akshara whose key depends on what follows (a final a, an anusvara, a
  ṛ): "kr" finds "kar…" but not કૃ…; type a whole syllable.
- **b/v and y/j spellings** across Braj and Sanskrit forms are not merged by design: "braj" does not find the
  print's વ્રજ, "jamuna" does not find યમુના.
- **ru/rṛ at the start of a word**: "rushi" (Gujarati pronunciation) does not find ઋષિ (keyed ri-si); the book
  has six words with ઋ.
- **d for ળ** and **a dropped final visarga** (above): measured, and switched off.
- **Roman final n** for a word the print has without ં ("nahin" for નહી): loose pass only.
- **OCR-only forms**: a consonant + virama + હ (દ્હ, ત્હ) cannot be told apart from an aspirate in Roman or IAST
  (the key reads dh). The transcription brief rules them out, and the tests show none in the corpus.

## Highlight ranges (`matchRanges`)

`matchRanges(gu, query, script, {loose})` (gu: the Gujarati line; query: text or a `parseQuery` result):

1. computes the word keys of `gu`, each key letter with the source span of the letters it came from (an inherent
   vowel shares its consonant's span);
2. matches the query by the rule of `matchKey` with the same options, and takes every non-overlapping occurrence of
   the kind that gave the line its tier: tier 1, the query at word starts (not the occurrences inside words);
   tier 3, the query anywhere; tiers 2 and 4, each query word at word starts;
3. maps each occurrence back to the source span and widens it to whole aksharas;
4. for `gu` / `hi` returns those spans (Devanagari has the same UTF-16 indices); for `en` / `iast` maps them through
   the Roman output pieces (capitals change no index, so the ranges fit `toRoman` with or without them);
5. merges overlapping ranges and returns them sorted. No match, an empty query or a query with no letters → `[]`.

Highlights always cover whole aksharas: in Gujarati and Devanagari a range never splits a conjunct or separates a
vowel sign from its consonant (the browser could not shape the letters otherwise; "ram" in વિશ્રામ marks શ્રામ); in
Roman the highlight covers the Roman letters of those aksharas ("sh" highlights `Shri` / `śrī` / `શ્રી`). A tail
or a final sign matched as a variant is inside the range: "nahi" marks the whole નહીં. Overlapping ranges are
merged; adjacent ones are not.

Examples (line શ્રી વલ્લભ શ્રી વલ્લભ ધ્યાઉં નામ લેત અતિ સચુ પાઉં ।): query `shree` → gu `[[0,4],[11,15]]`
(શ્રી, શ્રી), en `Shri` and `shri`, iast `śrī` twice; query `dhyaun` → ધ્યાઉં / dhyaaun / dhyāuṃ. Line
રામ આરામ રામ, query `ram` → the two words રામ, not the રામ inside આરામ.

## Verified properties (tests)

`node --test lib/` (45 tests, 752 behavioural assertions, plus the corpus properties over every line):

- `toGujarati(toDevanagari(x)) === x` for every line of every page in `corpus/r2` and `corpus/final` (read at test
  time, `@page` and `%%` lines skipped, markup prefixes stripped);
- `searchKey(toDevanagari(x)) === searchKey(toRoman(x)) === searchKey(toIAST(x)) === searchKey(x)` for every such
  line: whatever script the reader copies from, the key is the same;
- `wordKeys(x)` without its spaces is `searchKey(x)`, has single spaces only, and is the same for the Devanagari,
  Hinglish and IAST of every such line;
- Hinglish output contains no Indic letters, combining marks or accented Latin letters; with `{capitalize: false}`
  it differs from the default only in the capitals the default adds;
- exact-mode round trip over the whole Gujarati block and 500 random strings;
- hand-checked conversions of words and of the 32 sample lines of pdf pages 28 and 30;
- the equivalence classes and distinct pairs above, in the key and in matching (both passes);
- the tiers, positions, whole words and distances of `matchKey`, words printed joined and typed apart and the
  reverse, every accepted habit, the loose pass and what it must not find, pada numbers in queries;
- the highlight ranges, and on a sample of corpus lines with 20 queries in both passes: `matchRanges` is non-empty
  exactly when `matchKey` matches, and every line containing the query's key matches in tier 1 or 3.

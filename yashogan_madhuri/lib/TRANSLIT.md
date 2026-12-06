# lib/translit.js: script conversion and search keys

`translit.js` converts the Gujarati text of the book into Devanagari, Hinglish (plain ASCII Roman) and IAST, and
gives every text a **search key**: the same word typed in Gujarati, in Hindi or in any usual Roman spelling gets the
same key. It also returns **highlight ranges** for a query in any of the four display scripts.

- One dependency-free file in UMD form. Under Node: `const T = require('./lib/translit.js')`. In the WebView: a
  classic `<script src="lib/translit.js">` defines the global `Translit` (works from `file://`).
- ES2017 only: no `import`/`export`, no `fetch`, no regex lookbehind, no `\p{…}`, no `Intl.Segmenter`, no `?.`/`??`.
- The file is UTF-8 with Gujarati in its string literals: the page that loads it must be UTF-8
  (`<meta charset="utf-8">`, or `<script charset="utf-8" src=…>`), as it must be for the book text anyway.
- Tests: `node --test lib/` from the project directory. (Node 22 runs a directory argument as a module; `lib/index.js`
  only loads `translit.test.js` for that command. Do not load `lib/index.js` from the app.)
- Fixtures: `lib/fixtures/sample-lines.json`, 32 lines of pdf pages 28 and 30 with their hand-checked Devanagari,
  Hinglish and IAST.

## API

| function | result |
|---|---|
| `toDevanagari(gu)` | Gujarati → Devanagari, code point by code point; reversible |
| `toGujarati(text, {exact})` | Devanagari → Gujarati; folds what Hindi typing produces (see below). With `{exact: true}` the nukta is kept |
| `toRoman(gu)` | Gujarati → Hinglish, plain ASCII, for reading aloud and singing |
| `toIAST(gu)` | Gujarati → IAST with diacritics, inherent vowel always written |
| `convert(gu, script)` | `script` ∈ `"gu"`, `"hi"`, `"en"` (Hinglish), `"iast"`; anything else throws |
| `detectScript(text)` | `"gu"`, `"hi"` or `"en"`: the script with most letters; ties go to gu, then hi; no Indic letter → `"en"` |
| `searchKey(text)` | text in Gujarati, Devanagari, Latin or a mix → key string (empty for no letters or digits) |
| `matchRanges(gu, query, script)` | `[[start, end], …]` (end exclusive, UTF-16 indices) into `convert(gu, script)`; `script` defaults to `"gu"` |

Also exported: `version` (`"1.0.0"`) and `scripts` (`["gu", "hi", "en", "iast"]`). All functions accept `null` /
`undefined` as the empty string. Every function works on whole texts: spaces, newlines, punctuation, Latin and
anything unmapped are passed through unchanged, so line structure and spacing never change.

### Using it for search

```js
// once, when the book is loaded (or at build time; ~25 µs per line on a desktop, a few times more on a phone)
const lineKeys = lines.map((l) => Translit.searchKey(l.gu));
// per query
const q = Translit.searchKey(userInput);          // userInput in any script
const hits = q ? lines.filter((l, i) => lineKeys[i].indexOf(q) >= 0) : [];
// highlight in the script the reader has chosen, only for the lines on screen
const ranges = Translit.matchRanges(line.gu, userInput, displayScript);
```

`matchRanges(gu, q, s).length > 0` exactly when `searchKey(gu)` contains `searchKey(q)` (tested on a sample of corpus lines).
Spaces are not part of the key, so a query matches across word boundaries ("shri vallabh" finds શ્રીવલ્લભ and
શ્રી વલ્લભ) and inside joined words ("man" finds the મન of મનમેં). Highlights always cover whole aksharas: in
Gujarati and Devanagari a range never splits a conjunct or separates a vowel sign from its consonant (the browser
could not shape the letters otherwise); in Roman the highlight covers the Roman letters of those aksharas ("sh"
highlights `Shri` / `śrī` / `શ્રી`). Overlapping ranges are merged; adjacent ones are not.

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
follows). Punctuation, quotation marks, spacing and line breaks are kept; `।` → `|`, `॥` → `||`, Gujarati and
Devanagari digits → ASCII (`॥૧॥` → `||1||`).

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

## Search key (`searchKey`)

Both sides, Indic text and Roman typing, are read into one phoneme alphabet and folded by the same steps. The key
alphabet: consonants `k K g G c j J t T d D n p P b B m y r l v s h` (capitals are aspirates, so that b + h (बह) is
never bh (भ)), vowels `a i u e o`, `R` (vocalic r after a consonant), digits `0-9`. Everything else (spaces,
punctuation, daṇḍas) is dropped. Devanagari is first converted with `toGujarati`; Latin is lower-cased,
NFC-normalised and read with digraphs (`chh` `ch` `kh` `gh` `jh` `th` `dh` `ph` `bh` `sh` `aa` `ee` `ii` `oo` `uu`)
and singles (`x` = ks, `w` = v, `z` = j, `q` = k, `f` = ph); IAST/ISO letters are folded first (ś ṣ → s, ṭ → t, ḍ →
d, ṇ ṅ ñ ṃ → n, ṛ → vocalic r, ḥ → visarga, ḷ → l, ā → a, …).

Steps, applied word by word:

1. **ṛ**: after a consonant the vowel `R` (કૃપા kRp); otherwise `r i` (ઋષિ risi). The print's ર + ૃ after a
   consonant is the same `R` (શ્રૃંગાર = શૃંગાર = shringaar).
2. **visarga**: dropped before a consonant (દુઃખ = dukh), `h` elsewhere (નમઃ = namah).
3. **glide y** between a vowel and i / e is dropped: gayi = gai, gaye = gae, aayi = aai.
4. **vowel pairs**: ai = e, au = o, ei = e, ou = o, doubled vowels = one. So હૈ = હે = hai = he, ઔર = ઓર = aur =
   or, મેં = mein = men.
5. **jñ**: gy = gny = jny = dny, and gn / jn before a or at the end of a word: gyan = gnan = jnan = જ્ઞાન.
6. **vocalic r**: consonant + r + i/u, and consonant + r + consonant, become `R`: kripa = krupa = krpa = કૃપા,
   shri = sri = shree = શ્રી, hriday = hruday.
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
| ṛ / ri / ru / r + consonant after a consonant | kripa/krupa/krpa; Gujarati speakers say "kru", Hindi "kri" |
| shri / sri / shree | śrī |
| jñ / gy / gn / jn | Hindi says "gy", Gujarati "gn", Sanskrit "jñ" |
| v / w, z / j, q / k, f / ph, x / ks | spelling habits |
| doubled consonants and aspirate pairs | vallabh/valabh, vitthal/viththal |
| anusvara / n / m before a labial or v | sampoorn/sanpoorn; the print writes either ં or a nasal letter (ચિન્તામણિ/ચિંતામણિ) |
| visarga before a consonant is silent | દુઃખ is typed and sung "dukh" |
| glide y before i / e | gaye/gae, aayi/aai |
| jai / jay / jaya | the one word-specific fold: "jai" is the usual spelling of જય |

### Kept distinct, and why

- **y / j**: યમુના yamuna ≠ જમુના jamuna, યશોદા ≠ જસોદા. They are different printed words and readers search for
  the one they know.
- **b / v**: બધાઈ badhai ≠ વધાઈ vadhai, બ્રજ braj ≠ વ્રજ vraj. Same reason; folding them would also merge many
  unrelated words.
- **aspiration** (k/kh, g/gh, j/jh, t/th, d/dh, p/ph, b/bh), except ch/chh: kaal ≠ khaal, dhan ≠ dan, bahut ≠
  bhut. Aspiration is reliably typed and carries meaning.
- **r + a vs ṛ / r + i**: prat (પ્રત) ≠ prit (પ્રીત, keyed like પૃત); grah (ગ્રહ) ≠ grih (ગૃહ).
- **vowel quality**: a ≠ i ≠ u ≠ e ≠ o (gayan ≠ gyan, because the a before y is kept).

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

### Known misses (false negatives)

- **m typed for an anusvara before a non-labial**: "samsar", "samhaar", "hamsa", "samyam" do not find સંસાર,
  સંહાર, હંસ, સંયમ (keyed with n). "sansar", "sanhaar", IAST "saṃsāra" and the Indic scripts do. Folding m → n
  there would break the many Hinglish spellings that drop a medial schwa (kamla, tumhi, ramsakha).
- **duhkh**, typed with the h of the visarga, does not find દુઃખ (dukh and duḥkha do).
- **compound joints**: the a-before-y, y-glide, jñ and jay rules work word by word, so a compound printed joined
  and typed apart (or the reverse) can differ when the joint falls inside such a sequence: joined રામયશ keys
  `rmays` (the a before y is kept) but "ram yash" keys `rmys`; "gaye" keys `gae` but "ga ye" keys `gye`.
- **partial queries** that stop inside an akshara whose key depends on what follows (a final a, an anusvara, a
  ṛ): "kr" finds "kar…" but not કૃ…; type a whole syllable.
- **b/v and y/j spellings** across Braj and Sanskrit forms are not merged by design: "braj" does not find the
  print's વ્રજ, "jamuna" does not find યમુના.
- **ru/rṛ at the start of a word**: "rushi" (Gujarati pronunciation) does not find ઋષિ (keyed ri-si).
- **OCR-only forms**: a consonant + virama + હ (દ્હ, ત્હ) cannot be told apart from an aspirate in Roman or IAST
  (the key reads dh). The transcription brief rules them out, and the tests show none in the corpus.

## Highlight ranges (`matchRanges`)

`matchRanges(gu, query, script)`:

1. computes the key tokens of `gu`, each with the source span of the letters it came from (an inherent vowel
   shares its consonant's span);
2. finds every non-overlapping occurrence of `searchKey(query)` in the line key, left to right;
3. maps each occurrence back to the source span and widens it to whole aksharas;
4. for `gu` / `hi` returns those spans (Devanagari has the same UTF-16 indices); for `en` / `iast` maps them through
   the Roman output pieces;
5. merges overlapping ranges and returns them sorted. No match, an empty query or a query with no letters → `[]`.

Examples (line શ્રી વલ્લભ શ્રી વલ્લભ ધ્યાઉં નામ લેત અતિ સચુ પાઉં ।): query `shree` → gu `[[0,4],[11,15]]`
(શ્રી, શ્રી), en `Shri` and `shri`, iast `śrī` twice; query `dhyaun` → ધ્યાઉં / dhyaaun / dhyāuṃ.

## Verified properties (tests)

`node --test lib/` (34 tests, 561 behavioural assertions, plus the corpus properties over every line):

- `toGujarati(toDevanagari(x)) === x` for every line of every page in `corpus/r2` and `corpus/final` (read at test
  time, `@page` and `%%` lines skipped, markup prefixes stripped);
- `searchKey(toDevanagari(x)) === searchKey(toRoman(x)) === searchKey(toIAST(x)) === searchKey(x)` for every such
  line: whatever script the reader copies from, the key is the same;
- Hinglish output contains no Indic letters, combining marks or accented Latin letters;
- exact-mode round trip over the whole Gujarati block and 500 random strings;
- hand-checked conversions of words and of the 32 sample lines of pdf pages 28 and 30;
- the equivalence classes and distinct pairs above, and the highlight ranges.

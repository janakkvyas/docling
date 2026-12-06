'use strict';
/*
 * Tests for lib/translit.js. Run from the project directory:  node --test lib/
 *
 * Hand-checked conversions use real words and lines of the book (corpus/r2, sample pages p-028 and p-030 in
 * lib/fixtures/sample-lines.json). The corpus properties read every transcribed line at test time.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const LIB = path.join(__dirname, 'translit.js');
const T = require(LIB);
const PROJECT = path.join(__dirname, '..');

let assertions = 0;
function eq(actual, expected, msg) {
  assertions++;
  assert.equal(actual, expected, msg);
}
function deq(actual, expected, msg) {
  assertions++;
  assert.deepEqual(actual, expected, msg);
}
test.after(() => {
  process.stdout.write('# behavioural assertions: ' + assertions + '\n');
});

/* ---------------------------------------------------------------------------------------------------------------
 * Corpus helpers
 * ------------------------------------------------------------------------------------------------------------- */

const MARKUP = /^(### |## |> |= |¶ |\^ )/;

// Every text line of every page file in a corpus directory, markup prefixes stripped; @page and %% lines skipped.
function corpusLines(dir) {
  const abs = path.join(PROJECT, 'corpus', dir);
  if (!fs.existsSync(abs)) { return []; }
  const out = [];
  for (const f of fs.readdirSync(abs).filter((n) => n.endsWith('.txt')).sort()) {
    const lines = fs.readFileSync(path.join(abs, f), 'utf8').split('\n');
    lines.forEach((raw, i) => {
      if (raw.startsWith('@page') || raw.startsWith('%%')) { return; }
      out.push({ where: f + ':' + (i + 1), text: raw.replace(MARKUP, '') });
    });
  }
  return out;
}

const CORPUS_DIRS = ['r2', 'final'];

/* ---------------------------------------------------------------------------------------------------------------
 * Loading
 * ------------------------------------------------------------------------------------------------------------- */

test('loads as a classic script and defines the global Translit (WebView from file://)', () => {
  const src = fs.readFileSync(LIB, 'utf8');
  const sandbox = { self: {} };
  sandbox.self = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox, { filename: 'translit.js' });
  eq(typeof sandbox.Translit, 'object');
  eq(sandbox.Translit.toRoman('શ્રી વલ્લભ'), 'Shri vallabh');
  eq(sandbox.Translit.toDevanagari('શ્રી વલ્લભ'), 'श्री वल्लभ');
});

test('the source keeps to ES2017 and the classic-script contract', () => {
  const src = fs.readFileSync(LIB, 'utf8');
  // no modules, no lookbehind, no Unicode property escapes, no fetch, no Intl.Segmenter, no ?. or ??
  for (const bad of [/^\s*(import|export)\s/m, /\(\?<[=!]/, /\\p\{/, /\bfetch\s*\(/, /Intl\.Segmenter/, /\?\.[A-Za-z_(]/, /\?\?/]) {
    assertions++;
    assert.doesNotMatch(src, bad);
  }
  deq(Object.keys(T).filter((k) => typeof T[k] === 'function').sort(),
    ['convert', 'detectScript', 'matchRanges', 'searchKey', 'toDevanagari', 'toGujarati', 'toIAST', 'toRoman']);
});

/* ---------------------------------------------------------------------------------------------------------------
 * toDevanagari: exact codepoint conversion, nothing "corrected"
 * ------------------------------------------------------------------------------------------------------------- */

test('toDevanagari converts letter by letter (hand-checked)', () => {
  const cases = [
    ['શ્રી', 'श्री'],
    ['વલ્લભ', 'वल्लभ'],
    ['કૃપા', 'कृपा'],
    ['હૃદય', 'हृदय'],
    ['દૃષ્ટિ', 'दृष्टि'],
    ['શ્રૃંગાર', 'श्रृंगार'],          // the print's spelling, not the standard शृंगार
    ['ધર્મ', 'धर्म'],                  // reph
    ['કીર્તન', 'कीर्तन'],
    ['ક્ષમા', 'क्षमा'],
    ['જ્ઞાન', 'ज्ञान'],
    ['સ્ત્રી', 'स्त्री'],
    ['વિઠ્ઠલ', 'विठ्ठल'],
    ['દુઃખ', 'दुःख'],                  // visarga
    ['નમઃ', 'नमः'],
    ['સોઽહમ્', 'सोऽहम्'],              // avagraha, final virama
    ['લલિતમ્', 'ललितम्'],
    ['ફઁદે', 'फँदे'],                  // candrabindu
    ['કરૂં', 'करूं'],                  // anusvara stays anusvara (not करूँ)
    ['ઓર', 'ओर'],                      // not corrected to और
    ['ડૉ', 'डॉ'],
    ['ૐ', 'ॐ'],
    ['સાંભળેલું', 'सांभळेलुं'],        // ળ → ळ
    ['ઍ', 'ऍ'],
    ['॥૧॥', '॥१॥'],
    ['૧૨૩૪૫૬૭૮૯૦', '१२३४५६७८९०'],
    ['પદ-૭ રાગ ભૈરવ', 'पद-७ राग भैरव'],
    ['“રસિક” શિરોમણિ દીન જાનકે,', '“रसिक” शिरोमणि दीन जानके,'],
    ['નિકામ⟨?⟩', 'निकाम⟨?⟩'],
    ['Mumbai ૪૦૦ ૦૦૧', 'Mumbai ४०० ००१'],
    ['ભોર ભયો\nનામ', 'भोर भयो\nनाम'],
    ['૱', '૱'],                        // Gujarati rupee sign: no Devanagari counterpart, passes through
    ['શ્રી વલ્લભ નામ રટુ રસના નિત્ય રહો સૂરત જીય આઠો યામ ।',
      'श्री वल्लभ नाम रटु रसना नित्य रहो सूरत जीय आठो याम ।'],
  ];
  for (const [gu, hi] of cases) { eq(T.toDevanagari(gu), hi, gu); }
  eq(T.toDevanagari(null), '');
  eq(T.toDevanagari(undefined), '');
});

/* ---------------------------------------------------------------------------------------------------------------
 * toGujarati: inverse, plus folding of what Hindi typing produces
 * ------------------------------------------------------------------------------------------------------------- */

test('toGujarati is the inverse of toDevanagari (hand-checked)', () => {
  const cases = [
    ['श्री वल्लभ', 'શ્રી વલ્લભ'],
    ['कृपा', 'કૃપા'],
    ['हृदयं', 'હૃદયં'],
    ['दुःख', 'દુઃખ'],
    ['सोऽहम्', 'સોઽહમ્'],
    ['॥२॥', '॥૨॥'],
    ['Hari हरि', 'Hari હરિ'],
  ];
  for (const [hi, gu] of cases) { eq(T.toGujarati(hi), gu, hi); }
});

test('toGujarati folds Hindi typing the way the Gujarati print would set it', () => {
  const cases = [
    ['ज़', 'જ'],           // precomposed ज़
    ['ज़', 'જ'],     // ज + combining nukta
    ['फ़', 'ફ'],           // फ़
    ['ड़', 'ડ'],           // ड़
    ['ढ़', 'ઢ'],           // ढ़
    ['क़', 'ક'],           // क़
    ['य़', 'ય'],           // य़
    ['ऩ', 'ન'],           // ऩ
    ['ऱ', 'ર'],           // ऱ
    ['ऴ', 'ળ'],           // ऴ
    ['वहाँ', 'વહાઁ'],          // candrabindu is kept: the print has ઁ
    ['मैं', 'મૈં'],
    ['क्‍ष', 'ક્ષ'],      // ZWJ dropped
    ['र्‌य', 'ર્ય'],      // ZWNJ dropped
    ['ऎ', 'એ'],           // short e
    ['ऒ', 'ઓ'],           // short o
    ['कॆ', 'કે'],
    ['अ॑', 'અ'],          // Vedic accent dropped
    ['ॲ', 'ઍ'],           // candra a
    ['ज़माना', 'જમાના'],
  ];
  for (const [hi, gu] of cases) { eq(T.toGujarati(hi), gu, JSON.stringify(hi)); }
});

test('toGujarati exact mode keeps the nukta', () => {
  eq(T.toGujarati('ज़', { exact: true }), 'જ઼');
  eq(T.toGujarati('ज़', { exact: true }), 'જ઼');
  eq(T.toGujarati('फ़', { exact: true }), 'ફ઼');
  eq(T.toGujarati('क्‍ष', { exact: true }), 'ક્ષ');
});

test('toGujarati(toDevanagari(x), {exact}) is the identity on the whole Gujarati block', () => {
  let s = '';
  for (let cp = 0x0A80; cp <= 0x0AFF; cp++) { s += String.fromCharCode(cp); }
  eq(T.toGujarati(T.toDevanagari(s), { exact: true }), s);
  // and on random strings of Gujarati, Latin, digits, daṇḍas and spaces (seeded, reproducible)
  let seed = 12345;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  const pool = s + ' ।॥abcXYZ0123,.-“”‘’⟨?⟩\n';
  let bad = 0;
  for (let k = 0; k < 500; k++) {
    let x = '';
    for (let j = 0, n = 1 + rnd(40); j < n; j++) { x += pool[rnd(pool.length)]; }
    if (T.toGujarati(T.toDevanagari(x), { exact: true }) !== x) { bad++; }
  }
  eq(bad, 0);
});

for (const dir of CORPUS_DIRS) {
  test('round trip toGujarati(toDevanagari(x)) === x for every line of corpus/' + dir, (t) => {
    const lines = corpusLines(dir);
    if (!lines.length) { t.skip('corpus/' + dir + ' has no pages yet'); return; }
    const fails = lines.filter((l) => T.toGujarati(T.toDevanagari(l.text)) !== l.text);
    deq(fails.map((l) => l.where), []);
    t.diagnostic(lines.length + ' lines');
  });
}

/* ---------------------------------------------------------------------------------------------------------------
 * toRoman (Hinglish)
 * ------------------------------------------------------------------------------------------------------------- */

const ROMAN_WORDS = {
  'long vowels: aa inside a word, a at the end; ee / oo inside, i / u at the end': [
    ['નામ', 'Naam'], ['સેવા', 'Seva'], ['ગંગા', 'Ganga'], ['માધુરી', 'Maadhuri'], ['સૂરત', 'Soorat'],
    ['દીન', 'Deen'], ['ભૂખે', 'Bhookhe'], ['સ્વામી', 'Swaami'], ['ના', 'Naa'], ['કહાં', 'Kahaan'],
    ['ઠાકુર', 'Thaakur'],
  ],
  'final schwa dropped after one consonant and after a legal coda, kept after other clusters': [
    ['વલ્લભ', 'Vallabh'], ['કમલ', 'Kamal'], ['મન', 'Man'], ['ન', 'Na'], ['નિત્ય', 'Nitya'],
    ['કૃષ્ણ', 'Krishna'], ['પુત્ર', 'Putra'], ['બ્રહ્મ', 'Brahma'], ['સર્વ', 'Sarva'], ['ધન્ય', 'Dhanya'],
    ['મંત્ર', 'Mantra'], ['ધર્મ', 'Dharm'], ['ભક્ત', 'Bhakt'], ['માર્ગ', 'Maarg'], ['ઉદ્ધાર', 'Uddhaar'],
    ['લક્ષ્મણ', 'Lakshman'], ['જીય', 'Jiya'],
  ],
  'medial schwa: dropped only before a joined suffix, otherwise kept': [
    ['રસના', 'Rasna'], ['મનમેં', 'Manmein'], ['સુતકો', 'Sutko'], ['સગરો', 'Sagro'], ['ચરચો', 'Charcho'],
    ['ગિરધર', 'Girdhar'], ['દેહધર', 'Dehdhar'], ['વિઠ્ઠલનાથ', 'Vitthalnaath'], ['નયન', 'Nayan'],
    ['મોહન', 'Mohan'], ['ગિરિધર', 'Giridhar'], ['નિશદિના', 'Nishadina'],
  ],
  'consonants: c → ch, ch → chh, ś / ṣ → sh, kṣ → ksh, jñ → gy, ḷ → l, v → w after a consonant': [
    ['ચરણ', 'Charan'], ['છબી', 'Chhabi'], ['શીશ', 'Sheesh'], ['દોષ', 'Dosh'], ['ક્ષમા', 'Kshama'],
    ['જ્ઞાન', 'Gyaan'], ['યજ્ઞ', 'Yagya'], ['આજ્ઞા', 'Aagya'], ['દ્વાર', 'Dwaar'], ['તત્ત્વ', 'Tattva'],
    ['વિઠ્ઠલ', 'Vitthal'], ['ઝાંખી', 'Jhaankhi'], ['સાંભળેલું', 'Saambhalelun'], ['ઈશ્વર', 'Eeshwar'],
  ],
  'vocalic r (ૃ) → ri': [
    ['કૃપા', 'Kripa'], ['હૃદય', 'Hriday'], ['દૃષ્ટિ', 'Drishti'], ['ઋષિ', 'Rishi'], ['અમૃત', 'Amrit'],
    ['વૃંદાવન', 'Vrindaavan'], ['શૃંગાર', 'Shringaar'], ['શ્રૃંગાર', 'Shringaar'],
  ],
  'anusvara: m before labials, n elsewhere, m / ein / n at the end of a word': [
    ['અંગ', 'Ang'], ['પંચ', 'Panch'], ['કંઠ', 'Kanth'], ['સુંદર', 'Sundar'], ['કંપ', 'Kamp'],
    ['અંબુજ', 'Ambuj'], ['કુંભ', 'Kumbh'], ['સંવત', 'Samvat'], ['કુંવર', 'Kunvar'], ['પાંવ', 'Paanv'],
    ['સંસાર', 'Sansaar'], ['હંસ', 'Hans'], ['સંયમ', 'Sanyam'], ['હૃદયં', 'Hridayam'], ['યુગલં', 'Yugalam'],
    ['મેં', 'Mein'], ['હૈં', 'Hain'], ['કરૂં', 'Karun'], ['ગાઉં', 'Gaaun'], ['નહીં', 'Nahin'],
    ['વહાઁ', 'Vahaan'],
  ],
  'visarga → h at the end, silent before a consonant; avagraha → apostrophe; ૐ → om': [
    ['દુઃખ', 'Dukh'], ['દુઃખી', 'Dukhi'], ['નમઃ', 'Namah'], ['પ્રાતઃ', 'Praatah'], ['અંતઃકરણ', 'Antakaran'],
    ['નિઃસાધન', 'Nisaadhan'], ['સોઽહમ્', "So'ham"], ['ૐ', 'Om'], ['ઓં', 'Om'],
  ],
  'diphthongs, Shri, and ī / ū written short before a vowel or y': [
    ['ભૈરવ', 'Bhairav'], ['ઔર', 'Aur'], ['ઓર', 'Or'], ['શ્રી', 'Shri'], ['શ્રીનાથજી', 'Shrinaathji'],
    ['જાઈએ', 'Jaaie'], ['બધાઈ', 'Badhaai'], ['વધાઈ', 'Vadhaai'], ['આવીયા', 'Aaviya'],
  ],
};

for (const [rule, cases] of Object.entries(ROMAN_WORDS)) {
  test('toRoman words: ' + rule, () => {
    for (const [gu, en] of cases) { eq(T.toRoman(gu), en, gu); }
  });
}

test('toRoman lines: punctuation, digits, daṇḍas, capitals, line structure', () => {
  const cases = [
    ['॥૧॥', '||1||'],
    ['પદ-૭ રાગ ભૈરવ', 'Pad-7 raag bhairav'],
    ['ભોર ભયો\nનામ લેત', 'Bhor bhayo\nNaam let'],
    ['  નામ  લેત ।', '  Naam  let |'],
    ['સેવા કરો. નામ લો', 'Seva karo. Naam lo'],
    ['આવે છે.) તે જ સમયે', 'Aave chhe.) Te ja samaye'],
    ['કરે.....ઈતિ. શ્રી', 'Kare.....eeti. Shri'],
    ['“રસિક” શિરોમણિ', '“Rasik” shiromani'],
    ['‘રસિકન’ કછુ', '‘Rasikan’ kachhu'],
    ['Mumbai ૪૦૦ ૦૦૧', 'Mumbai 400 001'],
    ['નિકામ⟨?⟩', 'Nikaam⟨?⟩'],
    ['ૐ નમઃ', 'Om namah'],
    ['દુઃખ સંસાર છુડાવન સુખ નિધિ આનંદ કંદ ભક્ત વિશ્રામ ।',
      'Dukh sansaar chhudaavan sukh nidhi aanand kand bhakt vishraam |'],
  ];
  for (const [gu, en] of cases) { eq(T.toRoman(gu), en, gu); }
  // a word typed in Hindi and converted keeps its nukta reading
  eq(T.toRoman(T.toGujarati('ज़माना', { exact: true })), 'Zamaana');
});

/* ---------------------------------------------------------------------------------------------------------------
 * toIAST
 * ------------------------------------------------------------------------------------------------------------- */

test('toIAST: standard IAST, inherent vowel always written (hand-checked)', () => {
  const cases = [
    ['શ્રી વલ્લભ', 'śrī vallabha'],
    ['કૃપા', 'kṛpā'],
    ['ઋષિ', 'ṛṣi'],
    ['હૃદયં', 'hṛdayaṃ'],
    ['દુઃખ', 'duḥkha'],
    ['સોઽહમ્', "so'ham"],
    ['જ્ઞાન', 'jñāna'],
    ['ક્ષમા', 'kṣamā'],
    ['છબી', 'chabī'],
    ['ચરણ', 'caraṇa'],
    ['વિઠ્ઠલ', 'viṭhṭhala'],
    ['વહાઁ', 'vahām̐'],
    ['ૐ', 'oṃ'],
    ['ડૉ', 'ḍô'],
    ['ભૈરવ', 'bhairava'],
    ['ભઇ', 'bhaï'],                    // a + independent i: diaeresis, so it cannot be read as ai
    ['ગઉ', 'gaü'],
    ['સાંભળેલું', 'sāṃbhaḷeluṃ'],
    ['॥૧॥', '||1||'],
    ['પદ-૭ રાગ ભૈરવ', 'pada-7 rāga bhairava'],
  ];
  for (const [gu, ia] of cases) { eq(T.toIAST(gu), ia, gu); }
});

/* ---------------------------------------------------------------------------------------------------------------
 * Fixture lines from sample pages p-028 and p-030
 * ------------------------------------------------------------------------------------------------------------- */

test('sample lines of p-028 and p-030 convert as hand-checked', () => {
  const lines = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'sample-lines.json'), 'utf8'));
  assert.ok(lines.length >= 30);
  for (const l of lines) {
    eq(T.toDevanagari(l.gu), l.hi, l.gu);
    eq(T.toRoman(l.gu), l.en, l.gu);
    eq(T.toIAST(l.gu), l.iast, l.gu);
    eq(T.toGujarati(l.hi), l.gu, l.hi);
  }
});

/* ---------------------------------------------------------------------------------------------------------------
 * convert, detectScript
 * ------------------------------------------------------------------------------------------------------------- */

test('convert dispatches on the script code and rejects unknown codes', () => {
  const gu = 'શ્રી વલ્લભ ॥૧॥';
  eq(T.convert(gu, 'gu'), gu);
  eq(T.convert(gu, 'hi'), 'श्री वल्लभ ॥१॥');
  eq(T.convert(gu, 'en'), 'Shri vallabh ||1||');
  eq(T.convert(gu, 'iast'), 'śrī vallabha ||1||');
  assertions++;
  assert.throws(() => T.convert(gu, 'ta'), /unknown script/);
});

test('detectScript', () => {
  const cases = [
    ['શ્રી વલ્લભ', 'gu'],
    ['श्री वल्लभ', 'hi'],
    ['shri vallabh', 'en'],
    ['śrī vallabha', 'en'],
    ['', 'en'],
    ['॥ १ ॥', 'hi'],
    ['shri વલ્લભ', 'gu'],
    ['vallabh श्री', 'en'],
    ['123', 'en'],
  ];
  for (const [text, s] of cases) { eq(T.detectScript(text), s, text); }
});

test('Hinglish output is plain ASCII apart from the punctuation of the source', (t) => {
  const lines = [].concat(...CORPUS_DIRS.map(corpusLines));
  if (!lines.length) { t.skip('no corpus'); return; }
  // allowed non-ASCII: quotation marks, dashes, ellipsis, the uncertainty marker, other symbols printed in the book
  const bad = lines.filter((l) => /[À-ɏ̀-ͯऀ-૿Ḁ-ỿ]/.test(T.toRoman(l.text)));
  deq(bad.map((l) => l.where), []);
});

/* ---------------------------------------------------------------------------------------------------------------
 * searchKey
 * ------------------------------------------------------------------------------------------------------------- */

const SAME_KEY = [
  ['shri', 'shree', 'sri', 'shrI', 'SHRI', 'Shree', 'श्री', 'શ્રી', 'śrī', 'Śrī'],
  ['vallabh', 'vallabha', 'walabh', 'wallabh', 'valabh', 'वल्लभ', 'વલ્લભ', 'vallabhā'],
  ['naam', 'nam', 'naama', 'नाम', 'નામ', 'nāma'],
  ['kripa', 'krupa', 'krpa', 'kṛpā', 'कृपा', 'કૃપા'],
  ['gyan', 'gnan', 'jnan', 'gyaan', 'gnaan', 'jñāna', 'ज्ञान', 'જ્ઞાન'],
  ['aashray', 'ashray', 'ashraya', 'aashraya', 'āśraya', 'आश्रय', 'આશ્રય'],
  ['charan', 'charana', 'caraṇa', 'चरण', 'ચરણ', 'ચરન'],
  ['badhai', 'badhaai', 'badhaee', 'badhāī', 'बधाई', 'બધાઈ', 'બધાઇ'],
  ['jai', 'jay', 'jaya', 'जय', 'જય', 'જૈ'],
  ['krishna', 'krushna', 'krishn', 'krsna', 'kṛṣṇa', 'कृष्ण', 'કૃષ્ણ'],
  ['vitthal', 'viththal', 'vithal', 'vitthala', 'विठ्ठल', 'વિઠ્ઠલ'],
  ['hriday', 'hruday', 'hridaya', 'hṛdaya', 'हृदय', 'હૃદય'],
  ['dukh', 'dukha', 'duḥkha', 'दुःख', 'દુઃખ'],
  ['sansar', 'sansaar', 'saṃsāra', 'संसार', 'સંસાર'],
  ['shringaar', 'shringar', 'shrungar', 'śṛṅgāra', 'શૃંગાર', 'શ્રૃંગાર'],
  ['kunvar', 'kunwar', 'kumvar', 'kuṃvara', 'કુંવર'],
  ['prabhu', 'prabhoo', 'प्रभु', 'પ્રભુ'],
  ['soorat', 'surat', 'સૂરત', 'સુરત'],
  ['chhabi', 'chabi', 'chhabee', 'chabī', 'છબી'],
  ['shyam', 'shyaam', 'syam', 'śyāma', 'શ્યામ'],
  ['kshama', 'xama', 'kṣamā', 'ક્ષમા'],
  ['mein', 'men', 'meṃ', 'में', 'મેં'],
  ['om', 'aum', 'oṃ', 'ॐ', 'ૐ', 'ઓં'],
  ['hridayam', 'hṛdayaṃ', 'હૃદયં', 'હૃદયમ'],
  ['govardhan', 'gowardhan', 'govardhana', 'ગોવર્ધન'],
  ['shri vallabh', 'shrivallabh', 'શ્રીવલ્લભ', 'શ્રી વલ્લભ', 'श्री-वल्लभ'],
];

test('searchKey: spellings of one word share a key', () => {
  for (const cls of SAME_KEY) {
    const k = T.searchKey(cls[0]);
    assert.ok(k.length > 0);
    for (const w of cls.slice(1)) { eq(T.searchKey(w), k, cls[0] + ' ~ ' + w); }
  }
});

test('searchKey: words that must stay apart', () => {
  const pairs = [
    ['yamuna', 'jamuna'], ['યમુના', 'જમુના'], ['badhai', 'vadhai'], ['બધાઈ', 'વધાઈ'], ['braj', 'vraj'],
    ['prit', 'prat'], ['bahut', 'bhut'], ['gayan', 'gyan'], ['kaal', 'khaal'], ['dhan', 'dan'],
    ['sukh', 'suk'], ['yashoda', 'jashoda'], ['charan', 'karan'], ['ram', 'raj'], ['krishna', 'trishna'],
    ['bhakt', 'bhagat'], ['nand', 'naad'],
  ];
  for (const [a, b] of pairs) {
    assertions++;
    assert.notEqual(T.searchKey(a), T.searchKey(b), a + ' vs ' + b);
  }
});

test('searchKey: admitted false matches are what TRANSLIT.md says they are', () => {
  // length of a / ā, s / ś / ṣ, ch / chh and n / ṇ are folded, so these pairs share a key (documented)
  eq(T.searchKey('મન'), T.searchKey('માન'));
  eq(T.searchKey('સંત'), T.searchKey('શાંત'));
  eq(T.searchKey('ચંદ'), T.searchKey('છંદ'));
  eq(T.searchKey('ગુણ'), T.searchKey('ગુન'));
});

test('searchKey: digits, punctuation, spacing and case do not matter', () => {
  eq(T.searchKey('॥૧॥'), '1');
  eq(T.searchKey('॥१॥'), '1');
  eq(T.searchKey('||1||'), '1');
  eq(T.searchKey('“રસિક”,'), T.searchKey('rasik'));
  eq(T.searchKey('Shri  Vallabh!'), T.searchKey('shri vallabh'));
  eq(T.searchKey(''), '');
  eq(T.searchKey('   ।  '), '');
  eq(T.searchKey(null), '');
});

for (const dir of CORPUS_DIRS) {
  test('every line of corpus/' + dir + ' has the same key in Gujarati, Devanagari, Hinglish and IAST', (t) => {
    const lines = corpusLines(dir);
    if (!lines.length) { t.skip('corpus/' + dir + ' has no pages yet'); return; }
    const fails = { hi: [], en: [], iast: [] };
    for (const l of lines) {
      const k = T.searchKey(l.text);
      if (T.searchKey(T.toDevanagari(l.text)) !== k) { fails.hi.push(l.where); }
      if (T.searchKey(T.toRoman(l.text)) !== k) { fails.en.push(l.where); }
      if (T.searchKey(T.toIAST(l.text)) !== k) { fails.iast.push(l.where); }
    }
    deq(fails, { hi: [], en: [], iast: [] });
  });
}

/* ---------------------------------------------------------------------------------------------------------------
 * matchRanges (highlighting)
 * ------------------------------------------------------------------------------------------------------------- */

function marked(gu, query, script) {
  const out = T.convert(gu, script);
  return T.matchRanges(gu, query, script).map(([s, e]) => out.slice(s, e));
}

test('matchRanges: one word, queried in every script, shown in every script', () => {
  const line = 'શ્રી વલ્લભ નામ રટુ રસના નિત્ય રહો સૂરત જીય આઠો યામ ।';
  for (const q of ['vallabh', 'वल्लभ', 'વલ્લભ', 'vallabha', 'walabh']) {
    deq(T.matchRanges(line, q, 'gu'), [[5, 10]], q);
    deq(T.matchRanges(line, q, 'hi'), [[5, 10]], q);
    deq(marked(line, q, 'en'), ['vallabh'], q);
    deq(marked(line, q, 'iast'), ['vallabha'], q);
  }
  deq(T.matchRanges(line, 'vallabh'), [[5, 10]]);          // display script defaults to gu
  deq(marked(line, 'nitya', 'en'), ['nitya']);
  deq(marked(line, 'નિત્ય', 'iast'), ['nitya']);
  deq(marked(line, 'jiya', 'gu'), ['જીય']);
  deq(marked(line, 'jiya', 'en'), ['jiya']);
});

test('matchRanges: a match across a space, several matches, inside a joined word', () => {
  const line = 'શ્રી વલ્લભ તજ અનત ન જાઉ ઓર કાજ મનમેં ન લાઉં ॥';
  deq(marked(line, 'shri vallabh', 'gu'), ['શ્રી વલ્લભ']);
  deq(marked(line, 'shrivallabh', 'en'), ['Shri vallabh']);
  deq(marked(line, 'man', 'gu'), ['મન']);
  deq(marked(line, 'man', 'en'), ['man']);
  deq(marked(line, 'mein', 'gu'), ['મેં']);
  deq(marked(line, 'mein', 'en'), ['mein']);
  deq(marked(line, 'kaj', 'en'), ['kaaj']);
  const two = 'શ્રી વલ્લભ શ્રી વલ્લભ ધ્યાઉં નામ લેત અતિ સચુ પાઉં ।';
  deq(T.matchRanges(two, 'shree', 'gu'), [[0, 4], [11, 15]]);
  deq(marked(two, 'shree', 'en'), ['Shri', 'shri']);
  deq(marked(two, 'shree', 'iast'), ['śrī', 'śrī']);
  deq(marked(two, 'dhyaun', 'gu'), ['ધ્યાઉં']);
});

test('matchRanges: highlights cover whole aksharas', () => {
  const line = 'શ્રી વલ્લભ નામ રટુ રસના નિત્ય રહો સૂરત જીય આઠો યામ ।';
  // "sh" matches the ś of શ્રી: the highlight takes the whole conjunct with its vowel sign
  deq(marked(line, 'sh', 'gu')[0], 'શ્રી');
  deq(marked(line, 'sh', 'en')[0], 'Shri');
  // "labh" starts inside the conjunct લ્લ: the highlight starts with the conjunct
  deq(marked(line, 'labh', 'gu'), ['લ્લભ']);
  deq(marked('દુઃખ સંસાર', 'dukh', 'gu'), ['દુઃખ']);
  deq(marked('દુઃખ સંસાર', 'dukh', 'iast'), ['duḥkha']);
  deq(marked('મનમેં', 'manme', 'gu'), ['મનમેં']);
});

test('matchRanges: no match, empty query, unknown script', () => {
  const line = 'શ્રી વલ્લભ નામ';
  deq(T.matchRanges(line, 'xyz', 'gu'), []);
  deq(T.matchRanges(line, '', 'gu'), []);
  deq(T.matchRanges(line, '॥', 'en'), []);
  deq(T.matchRanges(line, 'yamuna', 'en'), []);
  assertions++;
  assert.throws(() => T.matchRanges(line, 'shri', 'ta'), /unknown script/);
});

test('matchRanges agrees with searchKey containment on a sample of corpus lines', (t) => {
  const lines = corpusLines('r2').filter((l, i) => i % 7 === 0);
  if (!lines.length) { t.skip('no corpus'); return; }
  const queries = ['shri', 'vallabh', 'krishna', 'charan', 'naam', 'kripa', 'gyan', 'jamuna', 'hari'];
  let bad = 0;
  for (const l of lines) {
    const k = T.searchKey(l.text);
    for (const q of queries) {
      const hit = k.indexOf(T.searchKey(q)) >= 0;
      if (hit !== (T.matchRanges(l.text, q, 'en').length > 0)) { bad++; }
    }
  }
  eq(bad, 0);
});

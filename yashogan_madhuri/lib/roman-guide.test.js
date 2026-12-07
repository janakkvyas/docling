'use strict';
/*
 * Tests for lib/roman-guide.json (version 2), the data of the screen "How to read the English letters"
 * (DESIGN.md contract 4, "The English reader"). Run from the project directory:  node --test lib/
 *
 * The guide describes the two Roman renderings of lib/translit.js as they are, for this book: English (IAST,
 * Translit.toIAST) and Hinglish (Translit.toRoman). Each row is one sound, with its IAST letter and its usual Hinglish
 * spelling side by side.
 *   - every example and listed word is a real word of data/book.json; its iast is exactly Translit.toIAST(gu) and its
 *     roman exactly Translit.toRoman(gu, {capitalize: false});
 *   - every Gujarati letter and sign that occurs in the book is in exactly one row (or in EXCEPTIONS below);
 *   - no row lists a letter, sign or spelling that the book does not use;
 *   - every letter or mark that Translit.toIAST produces for the book is explained by a row or a caution.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const T = require('./translit.js');
const PROJECT = path.join(__dirname, '..');
const GUIDE = JSON.parse(fs.readFileSync(path.join(__dirname, 'roman-guide.json'), 'utf8'));
const BOOK = JSON.parse(fs.readFileSync(path.join(PROJECT, 'data', 'book.json'), 'utf8'));

// Gujarati characters of the book that are deliberately in no row.
const EXCEPTIONS = {
  '્': 'virama: it has no sound of its own; it joins two consonants (વલ્લભ vallabha) and is shown by the spelling',
  '૦': 'digit, shown as 0', '૧': 'digit, shown as 1', '૨': 'digit, shown as 2', '૩': 'digit, shown as 3',
  '૪': 'digit, shown as 4', '૫': 'digit, shown as 5', '૬': 'digit, shown as 6', '૭': 'digit, shown as 7',
  '૮': 'digit, shown as 8', '૯': 'digit, shown as 9',
};

// Every string in the book (pads, sections, front matter, meta).
function allStrings(o, out) {
  if (typeof o === 'string') { out.push(o); } else if (Array.isArray(o)) { o.forEach((x) => allStrings(x, out)); } else if (o && typeof o === 'object') { Object.keys(o).forEach((k) => allStrings(o[k], out)); }
  return out;
}
const TEXTS = allStrings(BOOK, []);
const isGujarati = (ch) => ch >= '઀' && ch <= '૿';
// The strings that carry Gujarati text (meta also holds Hindi and English notes, which are not converted).
const GU_TEXTS = TEXTS.filter((s) => [...s].some(isGujarati));
// a Gujarati word: letters, vowel signs, nasal signs, visarga, virama, nukta, joiners (no digits)
const WORD = /[ઁ-ૣૹ-૿‌‍]+/g;

const BOOK_CHARS = new Set();
const BOOK_WORDS = new Set();
for (const s of TEXTS) {
  for (const ch of s) { if (isGujarati(ch)) { BOOK_CHARS.add(ch); } }
  for (const m of s.match(WORD) || []) { BOOK_WORDS.add(m); }
}
const BOOK_ROMAN = [...BOOK_WORDS].map((w) => T.toRoman(w, { capitalize: false }));
const BOOK_IAST = [...BOOK_WORDS].map((w) => T.toIAST(w));

const ROWS = GUIDE.groups.flatMap((g) => g.rows);
const EXAMPLES = ROWS.flatMap((r) => r.examples);
const isSingle = (entry) => [...entry].length === 1;
const label = (r) => r.iast + ' / ' + r.roman;

test('the guide has the agreed shape', () => {
  assert.deepEqual(Object.keys(GUIDE).sort(), ['cautions', 'groups', 'intro', 'title', 'version', 'words']);
  assert.equal(GUIDE.version, 2);
  assert.deepEqual(Object.keys(GUIDE.title).sort(), ['en', 'gu', 'hi']);
  for (const lang of ['en', 'gu', 'hi']) { assert.ok(typeof GUIDE.title[lang] === 'string' && GUIDE.title[lang].length > 0, 'title.' + lang); }
  assert.equal(GUIDE.title.en, 'How to read the English letters');
  assert.ok(Array.isArray(GUIDE.intro) && GUIDE.intro.length >= 1 && GUIDE.intro.length <= 4);
  GUIDE.intro.forEach((p) => assert.ok(typeof p === 'string' && p.length > 0));
  assert.ok(Array.isArray(GUIDE.groups) && GUIDE.groups.length > 0);
  for (const g of GUIDE.groups) {
    assert.deepEqual(Object.keys(g).filter((k) => !['title', 'note', 'rows'].includes(k)), [], g.title);
    assert.ok(typeof g.title === 'string' && g.title.length > 0);
    assert.ok(g.note === undefined || (typeof g.note === 'string' && g.note.length > 0), g.title);
    assert.ok(Array.isArray(g.rows) && g.rows.length > 0, g.title);
    for (const r of g.rows) {
      assert.deepEqual(Object.keys(r).sort(), ['examples', 'gu', 'iast', 'roman', 'sound'], label(r));
      assert.equal(r.iast, r.iast.normalize('NFC'), label(r) + ': iast is NFC');
      assert.match(r.iast, /^[a-zāīūṛṃḥṅñṭḍṇśṣḷ̐]+$/, label(r) + ': an IAST letter is lower case');
      assert.match(r.roman, /^[a-z]+$/, label(r) + ': a Hinglish spelling is plain lower-case ASCII');
      assert.ok(Array.isArray(r.gu) && r.gu.length > 0, label(r));
      r.gu.forEach((x) => assert.ok(typeof x === 'string' && [...x].every(isGujarati), label(r) + ': ' + x));
      assert.ok(typeof r.sound === 'string' && r.sound.length > 0, label(r));
      assert.ok(Array.isArray(r.examples) && r.examples.length > 0, label(r));
      r.examples.forEach((e) => assert.deepEqual(Object.keys(e).sort(), ['gu', 'iast', 'roman'], label(r)));
    }
  }
  assert.ok(Array.isArray(GUIDE.cautions) && GUIDE.cautions.length > 0);
  GUIDE.cautions.forEach((c) => assert.ok(typeof c === 'string' && c.length > 0 && c.length <= 200, 'a caution is one or two short sentences: ' + c));
  assert.ok(Array.isArray(GUIDE.words) && GUIDE.words.length > 0 && GUIDE.words.length <= 10);
  for (const w of GUIDE.words) {
    assert.deepEqual(Object.keys(w).sort(), ['gu', 'iast', 'meaning', 'roman']);
    assert.ok(w.meaning.length > 0 && w.meaning.length <= 80, w.iast + ': a meaning is a few words');
  }
});

test('each row is one sound: no IAST letter is listed twice', () => {
  const seen = new Set();
  for (const r of ROWS) {
    assert.ok(!seen.has(r.iast), r.iast + ' is in two rows');
    seen.add(r.iast);
  }
});

test('every example and every listed word is a whole word of the book, exact in both spellings', () => {
  for (const e of EXAMPLES.concat(GUIDE.words)) {
    assert.ok(BOOK_WORDS.has(e.gu), e.gu + ' is not a word of data/book.json');
    assert.equal(e.iast, T.toIAST(e.gu), e.gu + ': iast');
    assert.equal(e.roman, T.toRoman(e.gu, { capitalize: false }), e.gu + ': roman');
  }
});

test('every Gujarati letter and sign of the book is in exactly one row, or a listed exception', () => {
  const rowsOf = {};
  ROWS.forEach((r, i) => r.gu.filter(isSingle).forEach((ch) => { (rowsOf[ch] = rowsOf[ch] || []).push(i); }));
  const conjuncts = ROWS.flatMap((r) => r.gu.filter((x) => !isSingle(x)));
  for (const ch of BOOK_CHARS) {
    const n = (rowsOf[ch] || []).length;
    if (EXCEPTIONS[ch]) {
      assert.equal(n, 0, ch + ' is an exception and in a row');
      continue;
    }
    if (n === 0) {
      // a letter that never stands alone may be covered by the conjuncts it occurs in (ઞ only in જ્ઞ)
      const bare = TEXTS.map((s) => conjuncts.reduce((t, c) => t.split(c).join(''), s)).join('');
      assert.ok(!bare.includes(ch), ch + ' (U+' + ch.codePointAt(0).toString(16).toUpperCase() + ') is in no row');
    } else {
      assert.equal(n, 1, ch + ' is in ' + n + ' rows');
    }
  }
  for (const ch of Object.keys(EXCEPTIONS)) { assert.ok(BOOK_CHARS.has(ch), 'exception ' + ch + ' is not in the book'); }
});

test('no row lists a letter, sign or spelling the book does not use', () => {
  for (const r of ROWS) {
    for (const x of r.gu) {
      assert.ok(isSingle(x) ? BOOK_CHARS.has(x) : TEXTS.some((s) => s.includes(x)), label(r) + ': ' + x + ' is not in the book');
    }
    assert.ok(BOOK_IAST.some((w) => w.includes(r.iast)), r.iast + ' is not in the IAST rendering of the book');
    assert.ok(BOOK_ROMAN.some((w) => w.includes(r.roman)), r.roman + ' is not in the Hinglish rendering of the book');
    // each row's Gujarati letters, said alone, give its IAST letter (the inherent a of a consonant aside)
    for (const x of r.gu) {
      const iast = T.toIAST(x).replace(/a$/, r.iast.endsWith('a') ? 'a' : '');
      // a vowel sign, or a nasal sign or visarga, is read on a carrier consonant ક (and its a, for the signs)
      let got = iast;
      if (/^[ા-ૌૢૣ]$/.test(x)) { got = T.toIAST('ક' + x).replace(/^k/, ''); }
      if (/^[ઁ-ઃ]$/.test(x)) { got = T.toIAST('ક' + x).replace(/^ka/, ''); }
      assert.equal(got, r.iast, label(r) + ': ' + x + ' is ' + got + ' in IAST');
    }
    // at least one example shows the row in both spellings
    assert.ok(r.examples.some((e) => r.gu.some((x) => e.gu.includes(x)) && e.iast.includes(r.iast) && e.roman.includes(r.roman)),
      label(r) + ' (' + r.gu.join(' ') + ') has no example that shows it');
  }
});

test('every letter and mark that toIAST writes for the book is explained by a row or a caution', () => {
  const explained = ROWS.map((r) => r.iast).join(' ') + ' ' + GUIDE.cautions.join(' ');
  const produced = new Set();
  for (const s of GU_TEXTS) { for (const ch of T.toIAST(s)) { produced.add(ch); } }
  for (const ch of produced) {
    const hex = 'U+' + ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0');
    if (/[\p{L}\p{M}]/u.test(ch)) {
      assert.ok(explained.includes(ch), ch + ' (' + hex + ') is written by toIAST but explained by no row or caution');
    } else {
      // punctuation, spaces and digits: passed through from the print, digits from Gujarati digits, | and || from dandas
      assert.ok(/\p{Nd}/u.test(ch) || GU_TEXTS.some((s) => s.includes(ch)) || GUIDE.cautions.some((c) => c.includes(ch)),
        ch + ' (' + hex + ') is written by toIAST and is neither in the print nor in a caution');
    }
  }
});

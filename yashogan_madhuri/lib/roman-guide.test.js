'use strict';
/*
 * Tests for lib/roman-guide.json, the data of the screen "How to read the English letters" (DESIGN.md contract 4).
 * Run from the project directory:  node --test lib/roman-guide.test.js
 *
 * The guide must describe the Roman rendering of lib/translit.js as it is, for this book:
 *   - every example is a real word of data/book.json and its roman is exactly Translit.toRoman(gu, {capitalize:false});
 *   - every Gujarati letter and sign that occurs in the book is in exactly one row (or in EXCEPTIONS below);
 *   - no row lists a letter, sign or spelling that the book does not use.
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
  '્': 'virama: it has no sound of its own; it joins two consonants (વલ્લભ vallabh) and is shown by the spelling',
  '૦': 'digit, shown as 0', '૧': 'digit, shown as 1', '૨': 'digit, shown as 2', '૩': 'digit, shown as 3',
  '૪': 'digit, shown as 4', '૫': 'digit, shown as 5', '૬': 'digit, shown as 6', '૭': 'digit, shown as 7',
  '૮': 'digit, shown as 8', '૯': 'digit, shown as 9',
};

// Every string in the book (pads, sections, front matter, meta), in Gujarati or not.
function allStrings(o, out) {
  if (typeof o === 'string') { out.push(o); } else if (Array.isArray(o)) { o.forEach((x) => allStrings(x, out)); } else if (o && typeof o === 'object') { Object.keys(o).forEach((k) => allStrings(o[k], out)); }
  return out;
}
const TEXTS = allStrings(BOOK, []);
const isGujarati = (ch) => ch >= '઀' && ch <= '૿';
// a Gujarati word: letters, vowel signs, nasal signs, visarga, virama, nukta, joiners (no digits)
const WORD = /[ઁ-ૣૹ-૿‌‍]+/g;

const BOOK_CHARS = new Set();
const BOOK_WORDS = new Set();
for (const s of TEXTS) {
  for (const ch of s) { if (isGujarati(ch)) { BOOK_CHARS.add(ch); } }
  for (const m of s.match(WORD) || []) { BOOK_WORDS.add(m); }
}
const BOOK_ROMAN = new Set([...BOOK_WORDS].map((w) => T.toRoman(w, { capitalize: false })));

const ROWS = GUIDE.groups.flatMap((g) => g.rows);
const EXAMPLES = ROWS.flatMap((r) => r.examples);
const isSingle = (entry) => [...entry].length === 1;

test('the guide has the agreed shape', () => {
  assert.equal(GUIDE.version, 1);
  for (const lang of ['en', 'gu', 'hi']) {
    assert.equal(typeof GUIDE.title[lang], 'string');
    assert.ok(GUIDE.title[lang].length > 0, 'title.' + lang);
  }
  assert.equal(GUIDE.title.en, 'How to read the English letters');
  assert.ok(Array.isArray(GUIDE.intro) && GUIDE.intro.length >= 1 && GUIDE.intro.length <= 2);
  GUIDE.intro.forEach((p) => assert.ok(typeof p === 'string' && p.length > 0));
  assert.ok(Array.isArray(GUIDE.groups) && GUIDE.groups.length > 0);
  for (const g of GUIDE.groups) {
    assert.ok(typeof g.title === 'string' && g.title.length > 0);
    assert.ok(g.note === undefined || (typeof g.note === 'string' && g.note.length > 0), g.title);
    assert.ok(Array.isArray(g.rows) && g.rows.length > 0, g.title);
    for (const r of g.rows) {
      assert.deepEqual(Object.keys(r).sort(), ['examples', 'gu', 'roman', 'sound'], r.roman);
      assert.match(r.roman, /^[a-z]+$/, 'a roman spelling is plain lower-case ASCII');
      assert.ok(Array.isArray(r.gu) && r.gu.length > 0, r.roman);
      r.gu.forEach((x) => assert.ok(typeof x === 'string' && [...x].every(isGujarati), r.roman + ': ' + x));
      assert.ok(typeof r.sound === 'string' && r.sound.length > 0, r.roman);
      assert.ok(Array.isArray(r.examples) && r.examples.length > 0, r.roman);
      r.examples.forEach((e) => assert.deepEqual(Object.keys(e).sort(), ['gu', 'roman'], r.roman));
    }
  }
  assert.ok(Array.isArray(GUIDE.cautions) && GUIDE.cautions.length > 0);
  GUIDE.cautions.forEach((c) => assert.ok(typeof c === 'string' && c.length > 0));
  assert.ok(Array.isArray(GUIDE.words) && GUIDE.words.length > 0 && GUIDE.words.length <= 10);
  for (const w of GUIDE.words) {
    assert.deepEqual(Object.keys(w).sort(), ['gu', 'meaning', 'roman']);
    assert.ok(w.meaning.length > 0 && w.meaning.length <= 80, w.roman + ': a meaning is a few words');
  }
  assert.deepEqual(Object.keys(GUIDE).sort(), ['cautions', 'groups', 'intro', 'title', 'version', 'words']);
});

test('every example and every listed word is a whole word of the book, with its exact Roman rendering', () => {
  for (const e of EXAMPLES.concat(GUIDE.words)) {
    assert.ok(BOOK_WORDS.has(e.gu), e.gu + ' is not a word of data/book.json');
    assert.equal(e.roman, T.toRoman(e.gu, { capitalize: false }), e.gu);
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
      assert.ok(isSingle(x) ? BOOK_CHARS.has(x) : TEXTS.some((s) => s.includes(x)), r.roman + ': ' + x + ' is not in the book');
    }
    assert.ok([...BOOK_ROMAN].some((w) => w.includes(r.roman)), r.roman + ' is not in the Roman rendering of the book');
    // at least one example shows the row: its Gujarati has one of the row's letters and its Roman has the spelling
    assert.ok(r.examples.some((e) => r.gu.some((x) => e.gu.includes(x)) && e.roman.includes(r.roman)),
      r.roman + ' (' + r.gu.join(' ') + ') has no example that shows it');
  }
});

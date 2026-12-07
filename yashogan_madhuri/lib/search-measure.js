'use strict';
/*
 * Measures the search rules of lib/translit.js on every text line of data/book.json and prints the figures quoted in
 * lib/TRANSLIT.md ("What a query accepts"). Re-run after the book data changes:
 *
 *   node lib/search-measure.js            (from the project directory; about 15 s)
 *
 * For each typing habit: how many book words (distinct, and their occurrences) the habit's spelling finds as a whole
 * word with the rule and without it, and how many whole-word matches the rule adds for plain typing (the Hinglish of
 * every book word; the Gujarati for rules on Indic queries) that are not the habit's own variants. Then lines hit by
 * tier for sample queries, recall of every pada's opening words in several spellings, and the time per query.
 * Nothing here is part of the app or of the tests.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const PROJECT = path.join(__dirname, '..');
const BOOK = path.join(PROJECT, 'data', 'book.json');

// Load translit.js with its internal RULES reachable, so that each rule can be switched for the measurement.
function loadWithRules() {
  const src = fs.readFileSync(path.join(__dirname, 'translit.js'), 'utf8');
  const hook = 'return {\n    version:';
  if (src.indexOf(hook) < 0) { throw new Error('search-measure: translit.js no longer ends with "' + hook + '"'); }
  const sandbox = { module: { exports: {} } };
  sandbox.self = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(src.replace(hook, 'return {\n    _rules: RULES,\n    version:'), sandbox, { filename: 'translit.js' });
  return sandbox.module.exports;
}
const T = loadWithRules();
const R = T._rules;

// Every text line of the book: verse lines, centred lines, prose, notes, headings, labels, titles, front matter.
function bookLines(book) {
  const out = [];
  const blocks = (body) => {
    for (const bl of body || []) {
      if (bl.k === 'v') { for (const l of bl.l || []) { out.push(String(l[0])); } }
      else if (bl.t !== undefined) { for (const t of String(bl.t).split('\n')) { out.push(t); } }
    }
  };
  for (const p of book.pads || []) {
    for (const f of ['heading', 'label', 'title']) { if (p[f]) { out.push(p[f]); } }
    blocks(p.body);
  }
  for (const f of book.front || []) { if (f.title) { out.push(f.title); } blocks(f.body); }
  for (const s of book.sections || []) { if (s.title) { out.push(s.title); } }
  return out;
}

const book = JSON.parse(fs.readFileSync(BOOK, 'utf8'));
const lines = bookLines(book);
const lineKeys = lines.map((l) => T.wordKeys(l));

// distinct printed words with their occurrences; the universe of distinct key words behind them
const wordCount = new Map();
for (const l of lines) {
  for (const w of l.split(/[^ઁ-૥૰-૿]+/).filter(Boolean)) { wordCount.set(w, (wordCount.get(w) || 0) + 1); }
}
const words = [...wordCount.keys()];
const printedOf = new Map();
for (const [w, c] of wordCount) {
  for (const k of T.wordKeys(w).split(' ').filter(Boolean)) {
    if (!printedOf.has(k)) { printedOf.set(k, new Map()); }
    printedOf.get(k).set(w, (printedOf.get(k).get(w) || 0) + c);
  }
}
const byFirst = new Map();
for (const k of printedOf.keys()) {
  if (!byFirst.has(k[0])) { byFirst.set(k[0], []); }
  byFirst.get(k[0]).push(k);
}
const occ = (k) => [...printedOf.get(k).values()].reduce((a, b) => a + b, 0);
const show = (k) => [...printedOf.get(k).keys()].slice(0, 2).join('/');
const roman = (w) => T.toRoman(w, { capitalize: false });
const keyOf = (w) => T.wordKeys(w).split(' ').pop();

function withRules(over, fn) {
  const saved = Object.assign({}, R);
  Object.assign(R, over);
  try { return fn(); } finally { Object.assign(R, saved); }
}

// The distinct key words a one-word query matches as a whole word (strict pass, or strict and loose).
function wholeMatches(text, loose) {
  const q = T.parseQuery(text);
  if (q.words.length !== 1 && !(q.words.length === 2 && q.words[0] === 'sR')) { return new Set(); }
  T.matchKey('-', q, { loose: true });                // compiles both passes
  const out = new Set();
  for (const P of loose ? [q._strict, q._loose] : [q._strict]) {
    const src = P.start.source.slice('(?:^| )'.length);
    const re = new RegExp('^(?:' + src + ')$');
    const first = /^\(\?:(\[[^\]]+\]|.)/.exec(src);
    for (const f of new Set(first ? first[1].replace(/[[\]]/g, '') : '')) {
      for (const k of byFirst.get(f) || []) { if (re.test(k)) { out.add(k); } }
    }
  }
  return out;
}

const sum = (ws) => ws.reduce((n, w) => n + wordCount.get(w), 0);
const hasPrinted = (k, pred) => [...printedOf.get(k).keys()].some(pred);

function measure(name, rule, loose, habit, plain, isVariant) {
  const found = [[], []];
  for (const [w, typed] of habit) {
    const k = keyOf(w);
    [false, true].forEach((on, i) => {
      if (withRules({ [rule]: on }, () => wholeMatches(typed, loose)).has(k)) { found[i].push(w); }
    });
  }
  let pairs = 0;
  let occs = 0;
  const ex = [];
  for (const [w, typed] of plain) {
    const off = withRules({ [rule]: false }, () => wholeMatches(typed, loose));
    for (const k of withRules({ [rule]: true }, () => wholeMatches(typed, loose))) {
      if (off.has(k) || k === keyOf(w) || (isVariant && isVariant(w, k))) { continue; }
      pairs++;
      occs += occ(k);
      if (ex.length < 6) { ex.push(typed + ' = ' + show(k)); }
    }
  }
  console.log('| ' + name + (loose ? ' (loose)' : '') + ' | ' + (R[rule] ? 'on' : 'off') + ' | ' + habit.length + ' (' +
    sum(habit.map((h) => h[0])) + ') | ' + found[0].length + ' (' + sum(found[0]) + ') | ' + found[1].length + ' (' +
    sum(found[1]) + ') | ' + pairs + ' (' + occs + ') | ' + ex.join(', ') + ' |');
}

console.log('data/book.json: ' + lines.length + ' lines, ' + words.length + ' distinct printed words, ' + printedOf.size +
  ' distinct key words\n');
console.log('| habit, rule | state | book words with the habit (occurrences) | found without the rule | found with it |' +
  ' false whole-word matches added (occurrences) | examples of false matches |');
console.log('|---|---|---|---|---|---|---|');

const VOWEL_END = /[ાિીુૂૃેૈોૌઅઆઇઈઉઊએઐઓઔ]$/;
const plainAll = words.map((w) => [w, roman(w)]);
const plainVowelEnd = words.filter((w) => VOWEL_END.test(w)).map((w) => [w, roman(w)]);
const finalSign = (w) => /[ંઁઃ]$/.test(w);

measure('ં dropped at the end (nahi = નહીં)', 'tailN', false,
  words.filter((w) => /[ાિીુૂૃેૈોૌ][ંઁ]$/.test(w)).map((w) => [w, roman(w.slice(0, -1))]), plainVowelEnd,
  (w, k) => hasPrinted(k, (p) => p === w + 'ં' || p === w + 'ઁ'));
measure('ઃ dropped at the end (prata = પ્રાતઃ)', 'tailH', false,
  words.filter((w) => /ઃ$/.test(w)).map((w) => [w, roman(w.slice(0, -1))]), plainVowelEnd,
  (w, k) => hasPrinted(k, (p) => p === w + 'ઃ'));
measure('Indic query with ં / ઃ, print without (नहीं = નહી)', 'optFinal', false,
  words.filter((w) => finalSign(w) && wordCount.has(w.slice(0, -1))).map((w) => [w.slice(0, -1), w]),
  words.filter(finalSign).map((w) => [w, w]), (w, k) => hasPrinted(k, (p) => p === w.slice(0, -1)));
measure('Roman final n, print without ં (nahin = નહી)', 'looseFinalN', true,
  words.filter((w) => /[ંઁ]$/.test(w) && wordCount.has(w.slice(0, -1))).map((w) => [w.slice(0, -1), roman(w)]),
  plainAll.filter(([, r]) => /[iueo]n$/.test(r)), (w, k) => hasPrinted(k, (p) => p + 'ં' === w || p + 'ઁ' === w));
{
  // IAST typed without its marks (ṃ and m̐ become m): pāuṃ "paum", nahīṃ "nahim", jahāṃ "jaham"
  const bare = (w) => T.toIAST(w).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  measure('IAST without marks, final m for ં / ઁ (paum = પાઉં)', 'looseFinalM', true,
    words.filter((w) => /[ંઁ]$/.test(w) && !/m$/.test(keyOf(w))).map((w) => [w, bare(w)]),
    plainAll.filter(([, r]) => /m$/.test(r)), (w, k) => hasPrinted(k, (p) => /[ંઁ]$/.test(p)));
}
{
  const C = '[bcdfghjklmnpqrstvwyz]';
  const dropSchwa = (r) => r.replace(new RegExp('(' + C + ')a(?=' + C + '[aeiou])', 'g'), '$1');
  const nonLabial = 'કખગઘચછજઝટઠડઢતથદધનયરલશષસહ';
  measure('m for ં before a non-labial (samsar = સંસાર)', 'mn', false,
    words.filter((w) => new RegExp('ં[' + nonLabial + ']').test(w))
      .map((w) => [w, roman(w.replace(new RegExp('ં(?=[' + nonLabial + '])', 'g'), 'મ્'))]),
    words.map((w) => [w, dropSchwa(roman(w))]).filter(([, r]) => /m[kgcjtdnyrlsh]/.test(r)), null);
}
measure('-er for -ar (sunder = સુંદર)', 'er', false,
  plainAll.filter(([, r]) => /[aeiou].*[^aeiou]ar$/.test(r)).map(([w, r]) => [w, r.replace(/ar$/, 'er')]),
  plainAll.filter(([, r]) => /er$/.test(r)), null);
measure('final aspirate without h, strict (vallab = વલ્લભ)', 'finalAsp', false,
  plainAll.filter(([, r]) => /[kgjtdpb]h$/.test(r) && !/chh$/.test(r)).map(([w, r]) => [w, r.replace(/h$/, '')]),
  plainAll.filter(([, r]) => /[kgjtdpb]$/.test(r)), null);
{
  const unasp = (r) => r.replace(/chh/g, 'C').replace(/([kgjtdpb])h/g, '$1').replace(/C/g, 'chh');
  measure('any aspirate without h (vallab, dukh = દુઃખ)', 'looseAsp', true,
    plainAll.filter(([, r]) => /[kgjtdpb]h/.test(r.replace(/chh/g, 'C'))).map(([w, r]) => [w, unasp(r)]),
    plainAll.filter(([, r]) => /[kgjtdpb](?!h)/.test(r)), null);
}
measure('ra for ṛ (krapa = કૃપા)', 'looseRa', true,
  words.filter((w) => /[ક-હ]ૃ/.test(w)).map((w) => [w, roman(w.replace(/ૃ/g, '્ર'))]),
  plainAll.filter(([, r]) => /[^aeiou]ra/.test(r)), null);
measure('z for જ (zai = જય)', 'looseZ', true,
  plainAll.filter(([w]) => /જ/.test(w)).map(([w, r]) => [w, r.replace(/j(?!h)/g, 'z')]),
  words.filter((w) => /ઝ/.test(w)).map((w) => [w, roman(w).replace(/jh/g, 'z')]), null);
measure('d for ળ (gokud = ગોકુળ)', 'looseD', true,
  words.filter((w) => /ળ/.test(w)).map((w) => [w, roman(w.replace(/ળ/g, 'ડ'))]),
  plainAll.filter(([, r]) => /[aeiou]d/.test(r)), null);
measure('hra for હૃ (hraday = હૃદય; a key fold)', 'hra', false,
  words.filter((w) => /^હૃ/.test(w)).map((w) => [w, roman(w).replace(/^hri/, 'hra')]),
  plainAll.filter(([, r]) => /^hr/.test(r)), null);
{
  // z for ઝ is a key fold (z = jh = J), not a switch: report it directly
  const habit = words.filter((w) => /ઝ/.test(w)).map((w) => [w, roman(w).replace(/jh/g, 'z')]);
  const found = habit.filter(([w, typed]) => wholeMatches(typed, false).has(keyOf(w))).map((h) => h[0]);
  console.log('| z for ઝ (zule = ઝૂલે; a key fold, z = J) | on | ' + habit.length + ' (' + sum(habit.map((h) => h[0])) +
    ') | 0 (0) before 1.1.0 | ' + found.length + ' (' + sum(found) + ') | see "z for જ" | |');
}

// lines hit, by tier, for sample queries
console.log('\n| query | lines containing searchKey(query) | strict: tier 1 / 2 / 3 / 4 | added by the loose pass |');
console.log('|---|---|---|---|');
const flat = lineKeys.map((k) => k.replace(/ /g, ''));
for (const text of ['radha', 'nand', 'ras', 'kamal', 'shri vallabh', 'vallabh', 'vallab', 'nahi', 'nahin', 'नहीं', 'sunder',
  'samsar', 'krapa', 'yamuna', 'jamuna', 'vraj', 'braj', 'vadhai', 'badhai']) {
  const q = T.parseQuery(text);
  const tiers = [0, 0, 0, 0];
  let loose = 0;
  for (const k of lineKeys) {
    const m = T.matchKey(k, q, { loose: true });
    if (!m) { continue; }
    if (m.loose) { loose++; } else { tiers[m.tier - 1]++; }
  }
  console.log('| ' + text + ' | ' + flat.filter((f) => f.indexOf(q.key) >= 0).length + ' | ' + tiers.join(' / ') + ' | ' +
    loose + ' |');
}

// every pada's opening words found at the start of its first line (tier 1, key offset 0)
console.log('\n| first three words of every first line, typed as | found at the start of the line |');
console.log('|---|---|');
const spellings = {
  'Gujarati': (s) => s,
  'Devanagari': (s) => T.toDevanagari(s),
  'Hinglish (toRoman)': roman,
  'IAST': (s) => T.toIAST(s),
  'Hinglish without long vowels': (s) => roman(s).replace(/aa/g, 'a').replace(/ee/g, 'i').replace(/oo/g, 'u'),
  'Hinglish, final nasal dropped': (s) => roman(s).replace(/([aeiou])n\b/g, '$1'),
  'Hinglish, z for jh, ru for ṛ': (s) => roman(s.replace(/ૃ/g, '્રુ')).replace(/jh/g, 'z'),
  'Hinglish, all three words joined': (s) => roman(s).replace(/ /g, ''),
  'Hinglish, aspirates without h (loose pass)': (s) => roman(s).replace(/chh/g, 'C').replace(/([kgjtdpb])h/g, '$1')
    .replace(/C/g, 'chh'),
};
for (const [name, f] of Object.entries(spellings)) {
  let ok = 0;
  let n = 0;
  for (const p of book.pads || []) {
    const first = (p.body || []).find((b) => b.k === 'v' && b.l && b.l.length);
    if (!first) { continue; }
    const line = String(first.l[0][0]);
    const opening = line.split(/\s+/).filter((w) => /[ઁ-૯]/.test(w)).slice(0, 3).join(' ');
    if (!opening) { continue; }
    n++;
    const m = T.matchKey(T.wordKeys(line), f(opening), { loose: /loose/.test(name) });
    if (m && m.tier === 1 && m.start === 0) { ok++; }
  }
  console.log('| ' + name + ' | ' + ok + ' / ' + n + ' |');
}

// time per query over every line, with the library as the app loads it
const Tapp = require('./translit.js');
const sample = ['radha', 'shri vallabh', 'nand nandan', 'ras', 'kripa', 'vallab', 'krishna', 'man', 'jamuna', 'nahi koi'];
for (const opts of [{}, { loose: true }]) {
  const t0 = process.hrtime.bigint();
  for (let r = 0; r < 5; r++) {
    for (const text of sample) {
      const q = Tapp.parseQuery(text);
      for (const k of lineKeys) { Tapp.matchKey(k, q, opts); }
    }
  }
  const ms = Number(process.hrtime.bigint() - t0) / 1e6 / (5 * sample.length);
  console.log('\nmatchKey over all ' + lines.length + ' lines' + (opts.loose ? ', strict and loose' : ', strict') + ': ' +
    ms.toFixed(1) + ' ms per query (this machine)');
}

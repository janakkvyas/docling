#!/usr/bin/env node
/*
 * web/build.js: prepares everything web/ needs besides data/book.js (which tools/build_data.py writes).
 *
 *   node web/build.js                 (from the project directory or from anywhere)
 *   node web/build.js --site [DIR]    the same, then writes the deployable web site into DIR (default dist/site)
 *
 * 1. copies ../lib/translit.js to lib/translit.js;
 * 2. copies Noto Serif Gujarati and Noto Serif Devanagari (Regular, Bold) into fonts/, and Noto Serif (Latin,
 *    Regular and Bold; subset to Latin and punctuation when Python's fontTools is available, else copied whole),
 *    because the Gujarati and Devanagari fonts carry no Latin letters and Hinglish and IAST must be drawn with the
 *    bundled fonts too (share card). The subset also keeps every character that Translit.toIAST and toRoman write
 *    for any text of ../data/book.json (computed here), and the build fails if the source font or the bundled copy
 *    lacks one of them; then fonts/OFL.txt (the copyright notices read from the fonts themselves, then the
 *    SIL Open Font License 1.1);
 * 3. writes data/keys.js: the search key (Translit.wordKeys, word breaks kept) of every line of every pada of
 *    ../data/book.json, in the order of js/lines.js, loaded by the page after its first paint; and data/guide.js:
 *    window.YM_GUIDE = ../lib/roman-guide.json, the screen "How to read the English letters" (#/guide);
 *
 * 4. with --site: the folder put on a web server (DESIGN.md contract 4, "The site"): every runtime file of web/
 *    (what the APK bundles: no test/, no *.md, no build.js), index.html marked for the service worker, sw.js
 *    (precaches every file under a cache named after a hash of their content) and _headers (Cloudflare Pages).
 *
 * Re-run after the data or lib/translit.js changes. Fonts are looked for in $YM_FONT_DIR, then in the usual
 * system directories; if none is found and fonts/ already holds them, they are kept.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const WEB = __dirname;
const ROOT = path.resolve(WEB, '..');
const FONT_FILES = [
  'NotoSerifGujarati-Regular.ttf',
  'NotoSerifGujarati-Bold.ttf',
  'NotoSerifDevanagari-Regular.ttf',
  'NotoSerifDevanagari-Bold.ttf'
];
// Latin serif for Hinglish, IAST and English interface text: [source name, bundled name].
const LATIN_FONTS = [
  ['NotoSerif-Regular.ttf', 'NotoSerifLatin-Regular.ttf'],
  ['NotoSerif-Bold.ttf', 'NotoSerifLatin-Bold.ttf']
];
const LATIN_UNICODES = 'U+0020-007E,U+00A0-017F,U+0300-036F,U+1E00-1EFF,U+2000-206F,U+20B9,U+2190-2193,U+25CC';
const FONT_DIRS = [
  process.env.YM_FONT_DIR,
  '/usr/share/fonts/truetype/noto',
  '/usr/share/fonts/noto',
  '/usr/share/fonts/google-noto',
  '/usr/share/fonts/opentype/noto',
  '/usr/local/share/fonts',
  path.join(process.env.HOME || '', '.local/share/fonts'),
  '/Library/Fonts',
  path.join(process.env.HOME || '', 'Library/Fonts'),
  'C:\\Windows\\Fonts'
].filter(Boolean);
const OFL_SOURCES = [
  process.env.YM_OFL_FILE,
  '/usr/share/doc/fonts-noto-core/copyright',
  '/usr/share/doc/fonts-noto/copyright',
  '/usr/share/licenses/google-noto-fonts-common/OFL.txt',
  '/usr/share/licenses/google-noto-serif-gujarati-fonts/OFL.txt'
].filter(Boolean);

function log(msg) {
  process.stdout.write(msg + '\n');
}

function mkdirp(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function writeIfChanged(file, content) {
  const buf = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
  if (fs.existsSync(file) && fs.readFileSync(file).equals(buf)) return false;
  fs.writeFileSync(file, buf);
  return true;
}

/* 1. translit.js ------------------------------------------------------------------------------------------- */

function copyTranslit() {
  const src = path.join(ROOT, 'lib', 'translit.js');
  const dst = path.join(WEB, 'lib', 'translit.js');
  mkdirp(path.dirname(dst));
  const changed = writeIfChanged(dst, fs.readFileSync(src));
  log('lib/translit.js ' + (changed ? 'copied' : 'up to date') + ' (version ' + require(src).version + ')');
}

/* 2. fonts and licence ------------------------------------------------------------------------------------- */

// The copyright string (name ID 0) of a TrueType/OpenType font, read from its 'name' table.
function fontCopyright(buf) {
  const numTables = buf.readUInt16BE(4);
  for (let t = 0; t < numTables; t++) {
    const rec = 12 + 16 * t;
    if (buf.toString('latin1', rec, rec + 4) !== 'name') continue;
    const off = buf.readUInt32BE(rec + 8);
    const count = buf.readUInt16BE(off + 2);
    const strings = off + buf.readUInt16BE(off + 4);
    for (let i = 0; i < count; i++) {
      const r = off + 6 + 12 * i;
      const platform = buf.readUInt16BE(r);
      const nameId = buf.readUInt16BE(r + 6);
      const len = buf.readUInt16BE(r + 8);
      const start = strings + buf.readUInt16BE(r + 10);
      if (nameId !== 0) continue;
      if (platform === 3 || platform === 0) {
        let s = '';
        for (let j = 0; j < len; j += 2) s += String.fromCharCode(buf.readUInt16BE(start + j));
        return s;
      }
      if (platform === 1) return buf.toString('latin1', start, start + len);
    }
  }
  return '';
}

// The OFL 1.1 text from a licence file, or from a Debian copyright file ("License: OFL-1.1" paragraph).
function oflText() {
  for (const file of OFL_SOURCES) {
    if (!fs.existsSync(file)) continue;
    const text = fs.readFileSync(file, 'utf8');
    if (/^License: OFL-1\.1\s*$/m.test(text)) {
      const lines = text.split('\n');
      let i = lines.findIndex((l) => /^License: OFL-1\.1\s*$/.test(l) && true);
      // the stand-alone licence paragraph is the last "License: OFL-1.1" followed by indented lines
      for (let j = lines.length - 1; j >= 0; j--) {
        if (/^License: OFL-1\.1\s*$/.test(lines[j]) && lines[j + 1] && /^ /.test(lines[j + 1])) { i = j; break; }
      }
      const out = [];
      for (let j = i + 1; j < lines.length && /^ /.test(lines[j]); j++) {
        const l = lines[j].slice(1);
        out.push(l === '.' ? '' : l);
      }
      if (out.join('\n').indexOf('SIL OPEN FONT LICENSE') >= 0 || out.join('\n').indexOf('Open Font License') >= 0) {
        return 'SIL OPEN FONT LICENSE Version 1.1\n\n' + out.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
      }
    } else if (text.indexOf('SIL OPEN FONT LICENSE') >= 0) {
      return text.slice(text.indexOf('SIL OPEN FONT LICENSE')).trim() + '\n';
    }
  }
  return null;
}

// Every text of the book that the app shows converted from the print: the lines of every pada and of the front
// matter (js/lines.js), headings, labels, titles, rāgas, section titles and subtitles, the book's credits.
function bookTexts() {
  const Lines = require(path.join(WEB, 'js', 'lines.js'));
  const book = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'book.json'), 'utf8'));
  const out = [];
  const add = (x) => { if (typeof x === 'string' && x) out.push(x); };
  for (const p of book.pads || []) {
    ['heading', 'label', 'title', 'raga', 'ragaGroup', 'first', 'no'].forEach((k) => add(p[k]));
    Lines.padLines(p).forEach((l) => add(l.t));
  }
  for (const f of book.front || []) {
    add(f.title);
    Lines.padLines(f).forEach((l) => add(l.t));
  }
  for (const s of book.sections || []) { add(s.title); add(s.sub); }
  const m = book.meta || {};
  ['title', 'editor', 'publisher', 'edition'].forEach((k) => add(m[k]));
  (m.invocation || []).forEach(add);
  (m.editionNotes || []).forEach((n) => add(n && n.gu));
  return out;
}

// The characters the Latin font must hold for the book in IAST and in Hinglish: whatever Translit.toIAST and
// Translit.toRoman write for any text of the book (letters with macrons and dots, ṃ ḥ ṅ ñ ś ṣ ḷ, the combining
// candrabindu of m̐, ü …), as code points; computed, never typed in.
function romanChars() {
  const Translit = require(path.join(ROOT, 'lib', 'translit.js'));
  const set = new Set();
  for (const text of bookTexts()) {
    for (const out of [Translit.toIAST(text), Translit.toRoman(text), Translit.toRoman(text, { capitalize: false })]) {
      for (const ch of out) {
        const cp = ch.codePointAt(0);
        if (cp >= 0x20 && !(cp >= 0x0900 && cp <= 0x0aff)) set.add(cp); // Indic letters left in a line are not Latin
      }
    }
  }
  return [...set].sort((a, b) => a - b);
}
function hex(cp) { return 'U+' + cp.toString(16).toUpperCase().padStart(4, '0'); }

// The code points a TrueType/OpenType font maps (its 'cmap' table: format 4 or 12 subtables).
function fontCodepoints(buf) {
  const numTables = buf.readUInt16BE(4);
  let cmap = -1;
  for (let i = 0; i < numTables; i++) {
    const rec = 12 + 16 * i;
    if (buf.toString('latin1', rec, rec + 4) === 'cmap') cmap = buf.readUInt32BE(rec + 8);
  }
  if (cmap < 0) throw new Error('font without a cmap table');
  const out = new Set();
  const n = buf.readUInt16BE(cmap + 2);
  for (let i = 0; i < n; i++) {
    const off = cmap + buf.readUInt32BE(cmap + 4 + 8 * i + 4);
    const format = buf.readUInt16BE(off);
    if (format === 4) {
      const segX2 = buf.readUInt16BE(off + 6);
      const ends = off + 14;
      const starts = ends + segX2 + 2;
      const deltas = starts + segX2;
      const ranges = deltas + segX2;
      for (let k = 0; k < segX2 / 2; k++) {
        const end = buf.readUInt16BE(ends + 2 * k);
        const start = buf.readUInt16BE(starts + 2 * k);
        const delta = buf.readInt16BE(deltas + 2 * k);
        const ro = buf.readUInt16BE(ranges + 2 * k);
        for (let c = start; c <= end && c !== 0xffff; c++) {
          let g;
          if (ro === 0) g = (c + delta) & 0xffff;
          else {
            const at = ranges + 2 * k + ro + 2 * (c - start);
            g = buf.readUInt16BE(at);
            if (g) g = (g + delta) & 0xffff;
          }
          if (g) out.add(c);
        }
      }
    } else if (format === 12) {
      const groups = buf.readUInt32BE(off + 12);
      for (let k = 0; k < groups; k++) {
        const g = off + 16 + 12 * k;
        const start = buf.readUInt32BE(g);
        const end = buf.readUInt32BE(g + 4);
        const glyph = buf.readUInt32BE(g + 8);
        for (let c = start; c <= end; c++) if (glyph + (c - start)) out.add(c);
      }
    }
  }
  return out;
}

// Fails the build when a font lacks a character the book needs in Roman.
function requireChars(file, label, cps) {
  const have = fontCodepoints(fs.readFileSync(file));
  const missing = cps.filter((cp) => !have.has(cp));
  if (missing.length) {
    throw new Error(label + ' lacks ' + missing.length + ' character(s) that IAST or Hinglish writes for the book: ' +
      missing.map((cp) => hex(cp) + ' ' + String.fromCodePoint(cp)).join(', '));
  }
}

function copyFonts() {
  const dstDir = path.join(WEB, 'fonts');
  mkdirp(dstDir);
  const notices = [];
  for (const name of FONT_FILES) {
    const dst = path.join(dstDir, name);
    const dir = FONT_DIRS.find((d) => fs.existsSync(path.join(d, name)));
    if (dir) {
      const changed = writeIfChanged(dst, fs.readFileSync(path.join(dir, name)));
      log('fonts/' + name + ' ' + (changed ? 'copied from ' + dir : 'up to date'));
    } else if (fs.existsSync(dst)) {
      log('fonts/' + name + ': no source found, keeping the copy in web/fonts/');
    } else {
      throw new Error(name + ' not found in ' + FONT_DIRS.join(', ') + ' (set YM_FONT_DIR)');
    }
    const c = fontCopyright(fs.readFileSync(dst));
    if (c && notices.indexOf(c) < 0) notices.push(c);
  }
  const roman = romanChars();
  const extra = roman.filter((cp) => cp > 0x7e);
  log('Roman characters of the book (IAST and Hinglish): ' + roman.length + ', beyond ASCII: ' +
    extra.map((cp) => String.fromCodePoint(cp === 0x0310 ? 0x25cc : cp) + (cp === 0x0310 ? '\u0310' : '')).join(' '));
  for (const pair of LATIN_FONTS) {
    const dst = path.join(dstDir, pair[1]);
    const dir = FONT_DIRS.find((d) => fs.existsSync(path.join(d, pair[0])));
    if (dir) {
      requireChars(path.join(dir, pair[0]), pair[0] + ' (' + dir + ')', roman);
      const how = latinSubset(path.join(dir, pair[0]), dst, roman);
      log('fonts/' + pair[1] + ' ' + how);
    } else if (fs.existsSync(dst)) {
      log('fonts/' + pair[1] + ': no source found, keeping the copy in web/fonts/');
    } else {
      throw new Error(pair[0] + ' not found in ' + FONT_DIRS.join(', ') + ' (set YM_FONT_DIR)');
    }
    requireChars(dst, 'fonts/' + pair[1], roman);
    const c = fontCopyright(fs.readFileSync(dst));
    if (c && notices.indexOf(c) < 0) notices.push(c);
  }
  const licence = oflText();
  const oflFile = path.join(dstDir, 'OFL.txt');
  if (licence) {
    const head = 'Noto Serif Gujarati, Noto Serif Devanagari and Noto Serif (Latin subset), Regular and Bold, ' +
      'as bundled in fonts/:\n\n' +
      notices.map((n) => n.trim()).join('\n') + '\n\n' +
      'This Font Software is licensed under the SIL Open Font License, Version 1.1.\n' +
      'This license is copied below, and is also available with a FAQ at: https://openfontlicense.org\n\n' +
      '-----------------------------------------------------------\n';
    const changed = writeIfChanged(oflFile, head + licence);
    log('fonts/OFL.txt ' + (changed ? 'written' : 'up to date'));
  } else if (fs.existsSync(oflFile)) {
    log('fonts/OFL.txt: no licence source found, keeping the existing file');
  } else {
    throw new Error('the OFL licence text was not found (set YM_OFL_FILE to an OFL.txt)');
  }
}

// Subset a Latin font with fontTools (python3 -m fontTools.subset) into dst, keeping LATIN_UNICODES and the code
// points of the book in Roman (romanChars); copy it whole if that is unavailable.
function latinSubset(src, dst, roman) {
  const cp = require('child_process');
  const tmp = dst + '.tmp';
  const unicodes = LATIN_UNICODES + ',' + roman.map(hex).join(',');
  const r = cp.spawnSync('python3', ['-I', '-m', 'fontTools.subset', src, '--unicodes=' + unicodes,
    '--layout-features=*', '--no-hinting', '--output-file=' + tmp], { encoding: 'utf8' });
  let buf;
  let how;
  if (r.status === 0 && fs.existsSync(tmp)) {
    buf = fs.readFileSync(tmp);
    fs.unlinkSync(tmp);
    how = 'subset to Latin (' + (buf.length / 1024).toFixed(0) + ' KB)';
  } else {
    if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
    buf = fs.readFileSync(src);
    how = 'copied whole (fontTools not available)';
  }
  return (writeIfChanged(dst, buf) ? '' : 'up to date, ') + how;
}

/* 3. search keys ------------------------------------------------------------------------------------------- */

function writeKeys() {
  const Translit = require(path.join(ROOT, 'lib', 'translit.js'));
  const Lines = require(path.join(WEB, 'js', 'lines.js'));
  const book = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'book.json'), 'utf8'));
  const pads = Array.isArray(book.pads) ? book.pads : [];
  const t0 = Date.now();
  const keys = [];
  const sigs = [];
  let lineCount = 0;
  let chars = 0;
  for (const pad of pads) {
    const lines = Lines.padLines(pad);
    const k = lines.map((l) => Translit.wordKeys(l.t));
    if (k.some((s) => s.indexOf('\n') >= 0)) throw new Error('a key contains a newline (pada ' + pad.id + ')');
    keys.push(k.join('\n'));
    sigs.push(Lines.signature(lines));
    lineCount += lines.length;
    chars += k.join('\n').length;
  }
  const payload = {
    format: Lines.KEYS_FORMAT,
    translit: Translit.version,
    pads: pads.length,
    sig: sigs,
    keys: keys
  };
  const js = '/* Generated by web/build.js from data/book.json: search keys of every line (js/lines.js order). */\n' +
    'window.BOOK_KEYS = ' + JSON.stringify(payload) + ';\n';
  const file = path.join(WEB, 'data', 'keys.js');
  mkdirp(path.dirname(file));
  const changed = writeIfChanged(file, js);
  log('data/keys.js ' + (changed ? 'written' : 'up to date') + ': ' + pads.length + ' padas, ' + lineCount +
    ' lines, ' + chars + ' key characters, ' + (js.length / 1024).toFixed(0) + ' KB, ' + (Date.now() - t0) + ' ms');
}

// data/guide.js: the guide to the English letters (lib/roman-guide.json, DESIGN.md contract 4) as a classic script,
// so that the page reads it from file:// too. Its content is checked by lib/roman-guide.test.js (node --test lib/).
function writeGuide() {
  const src = path.join(ROOT, 'lib', 'roman-guide.json');
  const guide = JSON.parse(fs.readFileSync(src, 'utf8'));
  if (guide.version !== 2 || !Array.isArray(guide.groups) || !guide.title || !guide.title.en) {
    throw new Error('lib/roman-guide.json: not a version 2 guide');
  }
  const js = '/* Generated by web/build.js from lib/roman-guide.json: the guide to the English letters (#/guide). */\n' +
    'window.YM_GUIDE = ' + JSON.stringify(guide) + ';\n';
  const file = path.join(WEB, 'data', 'guide.js');
  mkdirp(path.dirname(file));
  const changed = writeIfChanged(file, js);
  const rows = guide.groups.reduce((n, g) => n + g.rows.length, 0);
  log('data/guide.js ' + (changed ? 'written' : 'up to date') + ': ' + guide.groups.length + ' groups, ' + rows + ' rows, ' +
    guide.cautions.length + ' cautions, ' + guide.words.length + ' words');
}

/* 4. the web site ------------------------------------------------------------------------------------------- */

// Files of web/ that are not part of the app: tests, notes, this script, dot files, editor and package litter.
function isRuntime(rel) {
  const parts = rel.split('/');
  if (parts.some((x) => x.startsWith('.') || x === 'node_modules' || x === 'test' || x === 'tests')) return false;
  if (rel === 'build.js' || /\.(md|map)$/i.test(rel)) return false;
  return true;
}

function runtimeFiles() {
  const out = [];
  const walk = (dir, rel) => {
    for (const name of fs.readdirSync(dir).sort()) {
      const full = path.join(dir, name);
      const r = rel ? rel + '/' + name : name;
      if (fs.statSync(full).isDirectory()) {
        if (isRuntime(r + '/x')) walk(full, r);
      } else if (isRuntime(r)) {
        out.push(r);
      }
    }
  };
  walk(WEB, '');
  return out;
}

// The page's Content-Security-Policy, read from index.html so that the meta tag and _headers never disagree.
function pageCsp(html) {
  const m = /<meta http-equiv="Content-Security-Policy" content="([^"]+)">/.exec(html);
  if (!m) throw new Error('index.html has no Content-Security-Policy meta tag');
  return m[1];
}

function headersFile(csp) {
  // Cloudflare Pages format: a path pattern, then indented "Name: value" lines (at most 100 rules, lines under
  // 2,000 characters). File names carry no hash, so nothing is cached for long: every load revalidates, and the
  // service worker keeps the offline copy. sw.js in particular must never come from an HTTP cache.
  const lines = [
    '# Written by web/build.js --site. Cloudflare Pages headers (https://developers.cloudflare.com/pages/configuration/headers/).',
    '# X-Robots-Tag keeps the site out of search engines; delete that line (and the robots meta tag in',
    '# web/index.html) to let it be listed.',
    '/*',
    '  Content-Security-Policy: ' + csp + "; frame-ancestors 'none'",
    '  X-Content-Type-Options: nosniff',
    '  Referrer-Policy: no-referrer',
    '  X-Frame-Options: DENY',
    '  Cross-Origin-Opener-Policy: same-origin',
    '  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    '  X-Robots-Tag: noindex, nofollow',
    '  Cache-Control: no-cache',
    ''
  ];
  const long = lines.filter((l) => l.length >= 2000);
  if (long.length) throw new Error('_headers: a line is 2,000 characters or longer');
  return lines.join('\n');
}

function serviceWorker(version, files) {
  return `/*
 * sw.js: written by web/build.js --site; do not edit. The offline copy of the site (DESIGN.md contract 4).
 *
 * install   fetches every file of this version (bypassing the HTTP cache) into the cache "ym-${version}";
 *           a file that fails, or that comes back as an HTML page under another name (a host's not-found
 *           fallback), fails the install, and the version in use stays.
 * activate  deletes the caches of other versions; the first version also takes control of the open page.
 * fetch     cache first: a page load gets the cached page ("./", never a redirected response), any other
 *           file of the site its cached copy; the network only for what the cache lacks. A page that began
 *           loading under an older worker whose cache is gone gets the files of the newer cache (offline too).
 * update    a new version waits until the page asks it to take over (message "SKIP_WAITING", see js/app.js)
 *           or until every page of the site is closed.
 */
'use strict';
var VERSION = '${version}';
var CACHE = 'ym-' + VERSION;
var FILES = ${JSON.stringify(files, null, 0).replace(/","/g, '",\n  "').replace(/^\[/, '[\n  ').replace(/\]$/, '\n]')};

function store(cache, file) {
  return fetch(new Request(file, { cache: 'reload' })).then(function (res) {
    if (!res.ok) throw new Error(file + ': HTTP ' + res.status);
    var type = res.headers.get('Content-Type') || '';
    if (file !== './' && /^text\\/html/i.test(type)) throw new Error(file + ': served as an HTML page');
    if (!res.redirected) return cache.put(file, res);
    // a redirected response must never answer a page load (Safari refuses it): store a plain copy
    return res.blob().then(function (body) {
      return cache.put(file, new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers }));
    });
  });
}

self.addEventListener('install', function (event) {
  event.waitUntil(caches.open(CACHE).then(function (cache) {
    return Promise.all(FILES.map(function (f) { return store(cache, f); }));
  }).catch(function (err) {
    return caches.delete(CACHE).then(function () { throw err; });
  }));
});

self.addEventListener('activate', function (event) {
  // Drop the other versions' caches. Only the first version takes over the page that installed it (so that page
  // works offline at once). A new version does not: the page reloads itself once it is active (js/app.js), and in
  // WebKit a claim while that page reloads leaves the worker "activating" for good, so that no later version
  // could ever install.
  event.waitUntil(caches.keys().then(function (keys) {
    var old = keys.filter(function (k) { return k.indexOf('ym-') === 0 && k !== CACHE; });
    return Promise.all(old.map(function (k) { return caches.delete(k); })).then(function () {
      if (!old.length) return self.clients.claim();
    });
  }));
});

self.addEventListener('message', function (event) {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

// This version's cache, or, when a newer version has replaced it while a page loaded under this worker was still
// asking for its files, whatever cache of the site is left. Never caches.open(CACHE) here: that would make an
// empty cache of the deleted name, and an offline page would then find nothing.
function lookup(req) {
  return caches.has(CACHE).then(function (own) {
    return own ? caches.open(CACHE).then(function (c) { return c.match(req, { ignoreSearch: true }); }) : undefined;
  }).then(function (hit) {
    return hit || caches.match(req, { ignoreSearch: true });
  });
}

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  var page = new URL('./', self.registration.scope).href;
  event.respondWith(lookup(req).then(function (hit) {
    if (req.mode === 'navigate' && (!hit || /\\/(index\\.html)?$/.test(url.pathname))) {
      return lookup(page).then(function (p) { return p || fetch(req); });
    }
    return hit || fetch(req);
  }));
});
`;
}

function buildSite(outArg) {
  const crypto = require('crypto');
  const out = path.resolve(outArg || path.join(ROOT, 'dist', 'site'));
  // the site may not be written over the app itself (web/test/ is fine: the tests build into web/test/out/site)
  const inWeb = out === WEB || (out.startsWith(WEB + path.sep) && !out.startsWith(path.join(WEB, 'test') + path.sep));
  if (inWeb || out === ROOT) throw new Error('--site: ' + out + ' is not a separate folder');
  if (fs.existsSync(out)) {
    const left = fs.readdirSync(out);
    if (left.length && !left.includes('sw.js') && !left.includes('index.html')) {
      throw new Error('--site: ' + out + ' holds other files; give an empty or earlier site folder');
    }
    fs.rmSync(out, { recursive: true, force: true });
  }
  const files = runtimeFiles();
  for (const need of ['index.html', 'manifest.webmanifest', 'data/book.js', 'data/keys.js', 'data/guide.js', 'icons/apple-touch-icon.png']) {
    if (!files.includes(need)) throw new Error('--site: web/' + need + ' is missing');
  }
  let html = fs.readFileSync(path.join(WEB, 'index.html'), 'utf8');
  const csp = pageCsp(html);
  // the service worker is registered only by a page that says where it is (js/app.js startServiceWorker)
  if (html.indexOf('name="ym-sw"') < 0) {
    html = html.replace('<meta name="viewport"', '<meta name="ym-sw" content="sw.js">\n<meta name="viewport"');
  }
  const hash = crypto.createHash('sha256');
  let bytes = 0;
  for (const rel of files) {
    const dst = path.join(out, rel);
    mkdirp(path.dirname(dst));
    const buf = rel === 'index.html' ? Buffer.from(html, 'utf8') : fs.readFileSync(path.join(WEB, rel));
    fs.writeFileSync(dst, buf);
    hash.update(rel + '\0').update(buf).update('\0');
    bytes += buf.length;
  }
  const version = hash.digest('hex').slice(0, 12);
  // the page is cached as "./": a host may answer index.html with a redirect to "/" (Cloudflare Pages does)
  const precache = ['./'].concat(files.filter((f) => f !== 'index.html'));
  fs.writeFileSync(path.join(out, 'sw.js'), serviceWorker(version, precache));
  fs.writeFileSync(path.join(out, '_headers'), headersFile(csp));
  log('site written to ' + out + ': ' + (files.length + 2) + ' files, ' + (bytes / 1048576).toFixed(1) + ' MB, version ' + version);
  return { out, version, files: precache };
}

function main() {
  if (!fs.existsSync(path.join(WEB, 'data', 'book.js'))) {
    log('warning: web/data/book.js is missing; run python3 tools/build_data.py first');
  }
  copyTranslit();
  copyFonts();
  writeKeys();
  writeGuide();
  const at = process.argv.indexOf('--site');
  if (at >= 0) {
    const dir = process.argv[at + 1] && !process.argv[at + 1].startsWith('--') ? process.argv[at + 1] : '';
    buildSite(dir);
  }
}

if (require.main === module) {
  try {
    main();
  } catch (e) {
    process.stderr.write('web/build.js: ' + (e && e.message ? e.message : e) + '\n');
    process.exit(1);
  }
}

module.exports = { buildSite, runtimeFiles, bookTexts, romanChars, fontCodepoints };

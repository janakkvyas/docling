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
 *    because the Gujarati and Devanagari fonts carry no Latin letters and Hinglish must be drawn with the bundled
 *    fonts too (share card); then fonts/OFL.txt (the copyright notices read from the fonts themselves, then the
 *    SIL Open Font License 1.1);
 * 3. writes data/keys.js: the search key (Translit.wordKeys, word breaks kept) of every line of every pada of
 *    ../data/book.json, in the order of js/lines.js, loaded by the page after its first paint.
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
// Latin serif for Hinglish and English interface text: [source name, bundled name].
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
  for (const pair of LATIN_FONTS) {
    const dst = path.join(dstDir, pair[1]);
    const dir = FONT_DIRS.find((d) => fs.existsSync(path.join(d, pair[0])));
    if (dir) {
      const how = latinSubset(path.join(dir, pair[0]), dst);
      log('fonts/' + pair[1] + ' ' + how);
    } else if (fs.existsSync(dst)) {
      log('fonts/' + pair[1] + ': no source found, keeping the copy in web/fonts/');
    } else {
      throw new Error(pair[0] + ' not found in ' + FONT_DIRS.join(', ') + ' (set YM_FONT_DIR)');
    }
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

// Subset a Latin font with fontTools (python3 -m fontTools.subset) into dst; copy it whole if that is unavailable.
function latinSubset(src, dst) {
  const cp = require('child_process');
  const tmp = dst + '.tmp';
  const r = cp.spawnSync('python3', ['-I', '-m', 'fontTools.subset', src, '--unicodes=' + LATIN_UNICODES,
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
 * activate  deletes the caches of other versions and takes control of open pages.
 * fetch     cache first: a page load gets the cached page ("./", never a redirected response), any other
 *           file of the site its cached copy; the network only for what the cache lacks.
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
  event.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf('ym-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('message', function (event) {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(caches.open(CACHE).then(function (cache) {
    return cache.match(req, { ignoreSearch: true }).then(function (hit) {
      if (req.mode === 'navigate' && (!hit || /\\/(index\\.html)?$/.test(url.pathname))) {
        return cache.match('./').then(function (page) { return page || fetch(req); });
      }
      return hit || fetch(req);
    });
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
  for (const need of ['index.html', 'manifest.webmanifest', 'data/book.js', 'data/keys.js', 'icons/apple-touch-icon.png']) {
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

module.exports = { buildSite, runtimeFiles };

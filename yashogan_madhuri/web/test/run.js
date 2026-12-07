#!/usr/bin/env node
/*
 * web/test/run.js: end-to-end tests of the app in Chromium (Playwright), from file:// and from a local static
 * server, in a phone-sized context (412×915) and a desktop one (1280×900). Every expectation is computed from
 * data/book.json and lib/translit.js, never written in by hand, so the test stays valid when the data changes.
 *
 *   node web/test/run.js              all checks and screenshots (web/test/screens/), report in web/test/out/
 *   node web/test/run.js --quick      skips the per-pada sweeps in Hindi and Hinglish and most screenshots, and
 *                                     checks fewer widths and text sizes on the iPhone
 *   node web/test/run.js --site-only  only the published site (WebKit iPhone and iPad, Chromium), see test/site.js
 *   node web/test/run.js --english-only  only the checks of the English (IAST) rendering, in Chromium and WebKit
 *   node web/test/run.js --welcome-only  only the first launch (welcome sheet) and the guide to the English letters
 *   node web/test/run.js --messages-only  only where messages sit, what they say and how long they stay
 *
 * window.AndroidBridge is mocked (calls recorded); every network request that is not the page's own file or the
 * local server fails the run; console errors, page errors and CSP violations fail it too.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');
const zlib = require('zlib');
const { chromium, webkit, devices } = require('playwright');
const Site = require('./site.js');
const { openSettings, closeSheet } = Site;

const WEB = path.resolve(__dirname, '..');
const ROOT = path.resolve(WEB, '..');
const SCREENS = path.join(__dirname, 'screens');
const OUT = path.join(__dirname, 'out');
const QUICK = process.argv.includes('--quick');
const SITE_ONLY = process.argv.includes('--site-only');
const ENGLISH_ONLY = process.argv.includes('--english-only');
const WELCOME_ONLY = process.argv.includes('--welcome-only');
const MESSAGES_ONLY = process.argv.includes('--messages-only');
const REDESIGN_ONLY = process.argv.includes('--redesign-only');
const FLOWS_ONLY = process.argv.includes('--flows-only');
const ONLY = process.argv.includes('--only');
const T = require(path.join(WEB, 'lib', 'translit.js'));
const Lines = require(path.join(WEB, 'js', 'lines.js'));

fs.mkdirSync(SCREENS, { recursive: true });
fs.mkdirSync(path.join(SCREENS, 'cards'), { recursive: true });
fs.mkdirSync(OUT, { recursive: true });

/* ---- expectations from the data ----------------------------------------------------------------------- */

// Expectations are computed from the book the page actually loaded (window.BOOK), read back from the page at the
// start of each flow: the data may be rebuilt while the tests run.
let BOOK = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'book.json'), 'utf8'));
let pads, uids, sectionIds, sectionCounts, ragaNames, bodyLines, longest, proseOnly, withLabel, mid;
function useBook(book) {
  BOOK = book;
  pads = BOOK.pads;
  uids = [];
  const seen = {};
  pads.forEach((p, i) => {
    const id = String(p.id || i + 1);
    seen[id] = (seen[id] || 0) + 1;
    uids.push(seen[id] === 1 ? id : id + '~' + seen[id]);
  });
  sectionIds = [];
  (BOOK.sections || []).forEach((s) => { if (!sectionIds.includes(String(s.id))) sectionIds.push(String(s.id)); });
  pads.forEach((p) => { if (!sectionIds.includes(String(p.section))) sectionIds.push(String(p.section)); });
  sectionCounts = sectionIds.map((id) => pads.filter((p) => String(p.section) === id).length);
  ragaNames = [...new Set(pads.map((p) => String(p.ragaGroup || '').trim()).filter(Boolean))];
  bodyLines = pads.map((p) => Lines.padLines(p).filter((l) => l.k !== 'h'));
  longest = bodyLines.reduce((best, ls, i) => (ls.length > bodyLines[best].length ? i : best), 0);
  proseOnly = pads.findIndex((p) => !(p.body || []).some((b) => b.k === 'v'));
  withLabel = pads.findIndex((p) => p.label);
  mid = Math.floor(pads.length / 2);
}
useBook(BOOK);
async function useBookOf(page) {
  useBook(await page.evaluate(() => window.BOOK));
}
function firstLine(i) {
  if (pads[i].first) return pads[i].first;
  const ls = Lines.padLines(pads[i]);
  return ls.length ? ls[Lines.firstLineIndex(ls)].t : '';
}

function gd(n) { return String(n).replace(/[0-9]/g, (c) => '૦૧૨૩૪૫૬૭૮૯'[c]); }
function clean(s) { return String(s).replace(/[ ]/g, ' ').replace(/⁠/g, '').replace(/\s+/g, ' ').trim(); }
// the app's script ids: gu, hi, en (Hinglish), ia (English, IAST; 'iast' in lib/translit.js)
function conv(gu, sc, plain) { return sc === 'gu' ? gu : T.convert(gu, sc === 'ia' ? 'iast' : sc, sc === 'en' ? { capitalize: !plain } : undefined); }
// A name (the book's title, its editor and publisher) as the app shows it: in English letters every word takes a capital
function nameOf(gu, sc) {
  if (sc !== 'ia' && sc !== 'en') return conv(gu, sc);
  return conv(gu, sc, true).replace(/(^|[\s(\-\u2013])([^\s(\-\u2013])/g, (m, a, b) => a + b.toUpperCase());
}
// IAST with its marks folded away, as an English reader types it without them and as the app sorts it
function bare(s) { return String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }

/* ---- results ------------------------------------------------------------------------------------------ */

const results = [];
let failures = 0;
function check(name, ok, detail) {
  results.push({ name, ok: !!ok, detail: detail === undefined ? '' : detail });
  if (!ok) failures++;
  process.stdout.write((ok ? 'ok   ' : 'FAIL ') + name + (detail !== undefined && detail !== '' ? '  — ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : '') + '\n');
}
const metrics = {};

/* ---- static server ------------------------------------------------------------------------------------ */

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.ttf': 'font/ttf', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8', '.png': 'image/png', '.json': 'application/json' };
function startServer() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const u = decodeURIComponent(req.url.split('?')[0]);
      const file = path.join(WEB, u.endsWith('/') ? u + 'index.html' : u);
      if (!file.startsWith(WEB) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
        res.writeHead(404);
        res.end();
        return;
      }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
      fs.createReadStream(file).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}

/* ---- PNG helpers -------------------------------------------------------------------------------------- */

function pngInfo(buf) {
  const sig = buf.slice(0, 8).toString('hex') === '89504e470d0a1a0a';
  return { sig, width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

/* ---- page setup --------------------------------------------------------------------------------------- */

const BRIDGE_MOCK = `
  window.__calls = [];
  window.AndroidBridge = {};
  ['shareText','shareImage','saveImage','copyText','setTheme','setCanGoBack','setKeepScreenOn'].forEach(function (n) {
    window.AndroidBridge[n] = function () {
      var a = Array.prototype.slice.call(arguments);
      window.__calls.push({ fn: n, args: a.map(function (x) { return typeof x === 'string' && x.length > 400 ? x.slice(0, 400) + '…[' + x.length + ']' : x; }) });
      if (n === 'shareImage' || n === 'saveImage') window.__lastImage = a[0];
      if (n === 'shareText' || n === 'copyText') window.__lastText = a[0];
    };
  });
  window.AndroidBridge.appVersion = function () { return '1.0.0-test'; };
`;
const CSP_WATCH = `
  window.__csp = [];
  document.addEventListener('securitypolicyviolation', function (e) { window.__csp.push(e.violatedDirective + ' ' + e.blockedURI); });
`;

// A reader who has used the app before: the page finds saved settings (empty ones, '{}', when the test saved none),
// so it opens in Gujarati (the default for saved settings without a script) and the welcome sheet of the first
// launch does not appear. Every flow starts this way except the first-launch tests (welcome(), opts.firstRun).
// Done by answering the read, never by writing: an init script that writes localStorage races with what the test
// saves next in Chromium's file:// pages.
const RETURNING = `(function () { try { var get = Storage.prototype.getItem; Storage.prototype.getItem = function (k) { var v = get.call(this, k); if (v === null && k === 'ym.prefs.v1' && get.call(this, 'ym.welcome.v1') === null) return '{}'; return v; }; } catch (e) { /* no storage */ } }());`;

async function newPage(browser, opts) {
  const ctx = await browser.newContext(Object.assign({ deviceScaleFactor: 1 }, opts.ctx));
  if (!opts.firstRun) await ctx.addInitScript(RETURNING);
  if (opts.bridge) await ctx.addInitScript(BRIDGE_MOCK);
  if (opts.noStorage) {
    await ctx.addInitScript(`Object.defineProperty(window, 'localStorage', { get: function () { throw new Error('storage denied'); } });`);
  }
  await ctx.addInitScript(CSP_WATCH);
  const page = await ctx.newPage();
  const log = { errors: [], requests: [], offsite: [] };
  page.on('console', (m) => {
    if (m.type() === 'error') log.errors.push('console: ' + m.text());
  });
  page.on('pageerror', (e) => log.errors.push('pageerror: ' + e.message));
  page.on('request', (r) => {
    const u = r.url();
    log.requests.push(u);
    if (!(u.startsWith('file://') || u.startsWith('data:') || u.startsWith('blob:') || (opts.origin && u.startsWith(opts.origin)))) {
      log.offsite.push(u);
    }
  });
  await page.route('**/*', (route) => {
    const u = route.request().url();
    if (u.startsWith('file://') || u.startsWith('data:') || u.startsWith('blob:') || (opts.origin && u.startsWith(opts.origin))) {
      if (opts.blockBook && /data\/book\.js$/.test(u)) return route.abort();
      return route.continue();
    }
    return route.abort();
  });
  return { ctx, page, log };
}

async function goto(page, base, hash, fresh) {
  if (fresh) await page.goto('about:blank');
  await page.goto(base + (hash || ''));
  await page.waitForFunction(() => document.querySelector('#app .bar, #app .hero, #app .fatal'));
}
async function hashTo(page, hash) {
  await page.evaluate((h) => new Promise((res) => {
    if (location.hash === h) return res();
    window.addEventListener('hashchange', function f() { window.removeEventListener('hashchange', f); setTimeout(res, 0); });
    location.hash = h;
  }), hash);
}
async function noHScroll(page, label) {
  const w = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, bw: document.body.scrollWidth, iw: window.innerWidth }));
  return { ok: w.sw <= w.iw && w.bw <= w.iw, w, label };
}
async function shot(page, name, full) {
  await page.waitForTimeout((await page.locator('.sheet').count()) ? 400 : 80);
  await page.screenshot({ path: path.join(SCREENS, name + '.png'), fullPage: !!full });
}
async function setPrefs(page, base, prefs) {
  await page.evaluate((p) => { try { localStorage.setItem('ym.prefs.v1', JSON.stringify(p)); } catch (e) { /* none */ } }, prefs);
}

/* ---- the flows ---------------------------------------------------------------------------------------- */

async function flows(browser, mode, base, origin) {
  const tag = '[' + mode + '] ';
  const P = { ctx: { viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true }, bridge: true, origin };
  const { ctx, page, log } = await newPage(browser, P);
  const shots = mode === 'http' && !QUICK;

  // first paint
  await goto(page, base, '');
  await useBookOf(page);
  const perf = await page.evaluate(() => {
    const fcp = performance.getEntriesByName('first-contentful-paint')[0];
    return { fcp: fcp ? fcp.startTime : null, render: window.YM_PERF && window.YM_PERF.firstRender };
  });
  metrics[mode + '.firstContentfulPaint_ms'] = perf.fcp && +perf.fcp.toFixed(1);
  metrics[mode + '.firstRender_ms'] = perf.render && +perf.render.toFixed(1);
  check(tag + 'home renders the title', await page.locator('.hero h1').innerText() === BOOK.meta.title);
  await page.waitForFunction(() => window.BOOK_KEYS, null, { timeout: 5000 });
  metrics[mode + '.keysLoaded_ms'] = await page.evaluate(() => +window.YM_PERF.keysLoaded.toFixed(1));
  const tiles = await page.locator('.tile small').allInnerTexts();
  check(tag + 'home tile counts the sections', tiles[0].includes(gd(sectionIds.length)), tiles[0]);
  check(tag + 'home tile counts the rāgas', tiles[1].includes(gd(ragaNames.length)), tiles[1]);
  check(tag + 'home shows the number of padas', (await page.locator('.hero .sub').innerText()).includes(gd(pads.length)));
  if (shots) await shot(page, 'phone-home-empty-gu-light');

  // back at home with nothing open: leave the app
  check(tag + 'onAndroidBack at home returns false', (await page.evaluate(() => window.onAndroidBack())) === false);

  // sections
  await hashTo(page, '#/sections');
  const secRows = await page.locator('.list .row').count();
  check(tag + 'sections list has every section', secRows === sectionIds.length, secRows + ' / ' + sectionIds.length);
  const secCounts = await page.locator('.list .row .ct').allInnerTexts();
  const expCounts = sectionCounts.map(gd);
  check(tag + 'section counts match the data', JSON.stringify(secCounts) === JSON.stringify(expCounts), secCounts.join(','));
  if (shots) await shot(page, 'phone-sections-gu-light');
  let allSectionsOk = true;
  for (let i = 0; i < sectionIds.length; i++) {
    await hashTo(page, '#/section/' + encodeURIComponent(sectionIds[i]));
    const n = await page.locator('.list .row').count();
    if (n !== sectionCounts[i]) allSectionsOk = false;
  }
  check(tag + 'every section page lists its padas', allSectionsOk);
  await hashTo(page, '#/section/' + encodeURIComponent(sectionIds[0]));
  if (shots) await shot(page, 'phone-section-gu-light');

  // rāgas
  await hashTo(page, '#/ragas');
  const ragaRows = await page.locator('.list .row').count();
  const hasNone = pads.some((p) => !String(p.ragaGroup || '').trim());
  check(tag + 'rāga list: one row per ragaGroup (+ none)', ragaRows === ragaNames.length + (hasNone ? 1 : 0), ragaRows);
  if (shots) await shot(page, 'phone-ragas-gu-light');
  const topRaga = ragaNames.map((r) => [r, pads.filter((p) => p.ragaGroup === r).length]).sort((a, b) => b[1] - a[1])[0];
  await hashTo(page, '#/raga/' + encodeURIComponent(topRaga[0]));
  check(tag + 'rāga page lists its padas', (await page.locator('.list .row').count()) === topRaga[1]);
  if (shots) await shot(page, 'phone-raga-gu-light');

  // first lines
  await hashTo(page, '#/first');
  check(tag + 'first lines: every pada once', (await page.locator('.list .row').count()) === pads.length);
  check(tag + 'first lines: letter index present', (await page.locator('.letters a').count()) > 5);
  if (shots) await shot(page, 'phone-first-gu-light');

  // every pada opens (Gujarati)
  const sweep = async (sc) => page.evaluate(async (arg) => {
    const fails = [];
    const t0 = performance.now();
    for (let i = 0; i < arg.uids.length; i++) {
      const h = '#/pad/' + encodeURIComponent(arg.uids[i]);
      if (location.hash !== h) {
        await new Promise((res) => {
          window.addEventListener('hashchange', function f() { window.removeEventListener('hashchange', f); res(); });
          location.hash = h;
        });
      }
      const els = document.querySelectorAll('#reader .pad-body [data-li]');
      const exp = arg.expect[i];
      if (!document.getElementById('reader')) { fails.push(arg.uids[i] + ': no reader'); continue; }
      if (els.length !== exp.n) { fails.push(arg.uids[i] + ': ' + els.length + ' lines, expected ' + exp.n); continue; }
      if (exp.n) {
        const got = els[0].firstChild ? (els[0].childNodes.length && els[0].querySelector('.ln2') ? els[0].firstChild.textContent : els[0].textContent) : '';
        const norm = (s) => s.replace(/ /g, ' ').replace(/⁠/g, '').replace(/\s+/g, ' ').trim();
        if (norm(got) !== exp.first) fails.push(arg.uids[i] + ': first line "' + norm(got) + '" ≠ "' + exp.first + '"');
      }
      if (document.documentElement.scrollWidth > window.innerWidth) fails.push(arg.uids[i] + ': horizontal overflow');
    }
    return { fails, ms: performance.now() - t0 };
  }, {
    uids,
    expect: bodyLines.map((ls) => ({ n: ls.length, first: ls.length ? clean(conv(ls[0].t, sc)) : '' }))
  });
  const errsBefore = log.errors.length;
  const sw = await sweep('gu');
  check(tag + 'every pada opens and renders its lines (gu, ' + pads.length + ' padas, ' + Math.round(sw.ms) + ' ms)', !sw.fails.length && log.errors.length === errsBefore, sw.fails.slice(0, 5).join('; '));
  metrics[mode + '.sweepPerPada_ms'] = +(sw.ms / pads.length).toFixed(2);

  // script switching in the reader
  await hashTo(page, '#/pad/' + encodeURIComponent(uids[0]));
  if (shots) await shot(page, 'phone-pad-gu-light');
  await openSettings(page);
  if (shots) await shot(page, 'phone-sheet-settings-gu-light');
  await page.click('[data-act="set-script"][data-v="hi"]');
  await closeSheet(page);
  const hiFirst = clean(await page.locator('#reader .pad-body [data-li]').first().innerText());
  check(tag + 'script switch to Hindi converts the text', hiFirst === clean(T.toDevanagari(bodyLines[0][0].t)), hiFirst);
  check(tag + 'interface follows the script (Hindi)', (await page.locator('.bar .ttl span').innerText()).startsWith('पद'));
  if (shots) await shot(page, 'phone-pad-hi-light');
  if (!QUICK) {
    const swHi = await sweep('hi');
    check(tag + 'every pada renders in Hindi', !swHi.fails.length, swHi.fails.slice(0, 5).join('; '));
  }
  await hashTo(page, '#/pad/' + encodeURIComponent(uids[0]));
  await openSettings(page);
  await page.click('[data-act="set-script"][data-v="en"]');
  await closeSheet(page);
  const enFirst = clean(await page.locator('#reader .pad-body [data-li]').first().innerText());
  check(tag + 'script switch to Hinglish converts the text', enFirst === clean(T.toRoman(bodyLines[0][0].t)), enFirst);
  check(tag + 'interface follows the script (English)', (await page.locator('.bar .ttl span').innerText()).startsWith('Pada'));
  if (shots) await shot(page, 'phone-pad-en-light');
  if (!QUICK) {
    const swEn = await sweep('en');
    check(tag + 'every pada renders in Hinglish', !swEn.fails.length, swEn.fails.slice(0, 5).join('; '));
  }
  await hashTo(page, '#/pad/' + encodeURIComponent(uids[0]));
  await openSettings(page);
  await page.click('[data-act="set-script"][data-v="ia"]');
  await closeSheet(page);
  const iaFirst = clean(await page.locator('#reader .pad-body [data-li]').first().innerText());
  check(tag + 'script switch to English (IAST) converts the text, unchanged and lower case', iaFirst === clean(T.toIAST(bodyLines[0][0].t)), iaFirst);
  check(tag + 'interface follows the script (English for IAST)', (await page.locator('.bar .ttl span').innerText()).startsWith('Pada'));
  if (shots) await shot(page, 'phone-pad-ia-light');
  if (!QUICK) {
    const swIa = await sweep('ia');
    check(tag + 'every pada renders in English (IAST)', !swIa.fails.length, swIa.fails.slice(0, 5).join('; '));
  }

  // second script under each line
  await hashTo(page, '#/pad/' + encodeURIComponent(uids[mid]));
  await openSettings(page);
  await page.click('[data-act="set-second"][data-v="gu"]');
  await closeSheet(page);
  const n2 = await page.locator('#reader .ln2').count();
  check(tag + 'second script shown under each line', n2 === bodyLines[mid].length, n2 + ' / ' + bodyLines[mid].length);
  if (shots) await shot(page, 'phone-pad-en-second-gu-light');
  await openSettings(page);
  await page.click('[data-act="set-second"][data-v=""]');
  await page.click('[data-act="set-script"][data-v="gu"]');
  await closeSheet(page);

  // search in three scripts, spelling variants, numbers, highlights
  const target = 0;
  const words = firstLine(target).split(/\s+/).slice(0, 3).join(' ');
  const searchCases = [
    ['gu', words],
    ['hi', T.toDevanagari(words)],
    ['en', T.toRoman(words, { capitalize: false })],
    ['ia', T.toIAST(words)],
    ['ia', bare(T.toIAST(words))]
  ];
  const lat = [];
  for (const [sc, q] of searchCases) {
    await hashTo(page, '#/');
    await page.click('.tab[data-v="search"]');
    const focused = await page.evaluate(() => document.activeElement && document.activeElement.id);
    if (sc === 'gu') check(tag + 'search field is focused when opened', focused === 'q');
    await page.fill('#q', '');
    await page.type('#q', q, { delay: 10 });
    await page.waitForFunction((qq) => window.YM_PERF.lastSearch && window.YM_PERF.lastSearch.q === qq, q);
    const firstHref = await page.locator('#rlist .row').first().getAttribute('href');
    check(tag + 'search "' + q + '" (' + sc + ') finds pada ' + uids[target] + ' first', firstHref && firstHref.startsWith('#/pad/' + encodeURIComponent(uids[target]) + '?'), firstHref);
    const marks = await page.locator('#rlist .row').first().locator('mark').count();
    check(tag + 'search "' + q + '": match highlighted', marks > 0, marks);
    lat.push(await page.evaluate(() => window.YM_PERF.lastSearch));
  }
  if (shots) await shot(page, 'phone-search-results-en');
  // spelling variants, derived from the book's most frequent name
  const variantPairs = [['shri vallabh', 'shree vallabha'], ['shri vallabh', 'sri valabh'], ['vallabh', 'vallabha']];
  for (const [a, b] of variantPairs) {
    const ra = (await page.evaluate((q) => window.YM_TEST.search(q), a)).sort();
    const rb = (await page.evaluate((q) => window.YM_TEST.search(q), b)).sort();
    await runQuery(page, b);
    check(tag + 'spelling variants "' + a + '" and "' + b + '" give the same padas', ra.length > 0 && JSON.stringify(ra) === JSON.stringify(rb), ra.length + ' / ' + rb.length);
    lat.push(await page.evaluate(() => window.YM_PERF.lastSearch));
  }
  // b and v stay apart
  {
    const rv = await runQuery(page, 'vadhai');
    const rb = await runQuery(page, 'badhai');
    check(tag + 'b/v kept apart (vadhai ≠ badhai)', rv.length && rb.length && JSON.stringify(rv.slice(0, 10)) !== JSON.stringify(rb.slice(0, 10)), rv.length + ' / ' + rb.length);
  }
  // a pada number (in three digit systems)
  for (const qn of [pads[mid].id, T.toDevanagari(String(pads[mid].no || pads[mid].id)), pads[mid].no]) {
    if (!qn || /[^0-9૦-૯०-९]/.test(String(qn).replace(/\s/g, ''))) continue;
    const r = await runQuery(page, String(qn));
    check(tag + 'number query "' + qn + '" offers pada ' + pads[mid].id, r[0] === '#/pad/' + encodeURIComponent(pads[mid].id), r[0]);
  }
  // no results, empty state
  await page.fill('#q', 'qqqqxxxzzz');
  await page.waitForFunction(() => window.YM_PERF.lastSearch && window.YM_PERF.lastSearch.q === 'qqqqxxxzzz');
  check(tag + 'no-result state is designed', (await page.locator('#results .empty h2').count()) === 1);
  if (shots) await shot(page, 'phone-search-none-gu');
  await page.click('[data-act="clear-q"]');
  check(tag + 'empty search state with examples', (await page.locator('#results .empty .chip').count()) >= 3);
  if (shots) await shot(page, 'phone-search-empty-gu');
  // search latency over a spread of queries (match + render of the first 50 rows)
  for (const q of ['radha', 'nand', 'ras', 'श्याम', 'ગોવર્ધન', 'krishna', 'vallab', 'kamal nayan']) {
    await runQuery(page, q);
    lat.push(await page.evaluate(() => window.YM_PERF.lastSearch));
  }
  metrics[mode + '.search'] = lat.map((l) => ({ q: l.q, rows: l.rows, match_ms: +l.match.toFixed(1), total_ms: +l.total.toFixed(1) }));
  // a result opens the reader with the match highlighted
  await runQuery(page, 'shri vallabh');
  await page.locator('#rlist .row').nth(2).click();
  await page.waitForSelector('#reader');
  check(tag + 'opening a result highlights the match in the reader', (await page.locator('#reader mark').count()) > 0);
  check(tag + 'back from the reader returns to the results', await page.evaluate(() => window.onAndroidBack()) === true);
  await page.waitForSelector('#results');
  check(tag + 'results kept after back', (await page.locator('#q').inputValue()) === 'shri vallabh');

  // favourites and settings persist across reload
  await hashTo(page, '#/pad/' + encodeURIComponent(uids[mid]));
  await page.click('[data-act="fav"]');
  await openSettings(page);
  await page.click('[data-act="set-theme"][data-v="sepia"]');
  await page.click('[data-act="size"][data-v="1"]');
  await page.click('[data-act="keep-on"]');
  await closeSheet(page);
  await page.reload();
  await page.waitForSelector('#reader');
  const st = await page.evaluate(() => ({ cls: document.documentElement.className, rs: document.documentElement.style.getPropertyValue('--rs'), fav: document.querySelector('[data-act="fav"]').getAttribute('aria-pressed') }));
  check(tag + 'theme, size and favourite survive a reload', /(^| )t-sepia( |$)/.test(st.cls) && st.rs === '27px' && st.fav === 'true', st);
  const calls = await page.evaluate(() => window.__calls.map((c) => c.fn + ':' + JSON.stringify(c.args)));
  check(tag + 'AndroidBridge.setTheme and setKeepScreenOn called', calls.includes('setTheme:["sepia"]') && calls.includes('setKeepScreenOn:[true]'), calls.filter((c) => !c.startsWith('setCanGoBack')).slice(-4).join(' '));
  await hashTo(page, '#/favs');
  check(tag + 'favourites list shows the pada', (await page.locator('.list .row').first().getAttribute('href')) === '#/pad/' + encodeURIComponent(uids[mid]));
  if (shots) await shot(page, 'phone-favs-sepia');
  await hashTo(page, '#/');
  if (shots) await shot(page, 'phone-home-used-gu-sepia');
  await hashTo(page, '#/recent');
  check(tag + 'recently read lists opened padas', (await page.locator('.list .row').count()) >= 2);
  if (shots) await shot(page, 'phone-recent-sepia');
  await openSettings(page);
  await page.click('[data-act="set-theme"][data-v="light"]');
  await page.click('[data-act="size"][data-v="-1"]');
  await page.click('[data-act="keep-on"]');
  await closeSheet(page);

  // reader scroll position survives a reload at the same route
  await hashTo(page, '#/pad/' + encodeURIComponent(uids[longest]));
  await page.evaluate(() => window.scrollTo(0, 1500));
  await page.waitForTimeout(450);
  await page.reload();
  await page.waitForSelector('#reader');
  await page.waitForTimeout(250);
  const y = await page.evaluate(() => window.pageYOffset);
  check(tag + 'reader scroll position survives a reload', Math.abs(y - 1500) <= 4, y);

  // continue reading
  await hashTo(page, '#/');
  const cont = await page.locator('.cont').getAttribute('href');
  check(tag + 'continue reading points at the last pada', cont === '#/pad/' + encodeURIComponent(uids[longest]) + '?at=last', cont);
  await page.click('.cont');
  await page.waitForSelector('#reader');
  await page.waitForTimeout(200);
  check(tag + 'continue reading restores the place', Math.abs((await page.evaluate(() => window.pageYOffset)) - 1500) <= 4);

  // share as text
  const sharePad = withLabel >= 0 ? withLabel : 0;
  await hashTo(page, '#/pad/' + encodeURIComponent(uids[sharePad]));
  await page.click('[data-act="share"]');
  if (shots) await shot(page, 'phone-sheet-share-gu');
  await page.click('.sheet [data-act="share-text"]');
  const shared = await page.evaluate(() => window.__lastText);
  const expLines = bodyLines[sharePad].map((l) => l.t);
  const sharedOk = shared && shared.includes(pads[sharePad].heading) && expLines.every((l) => shared.includes(l)) &&
    shared.trim().split('\n').pop().includes(BOOK.meta.title) && (!pads[sharePad].label || shared.startsWith(pads[sharePad].label));
  check(tag + 'share as text: heading, every line, closing line naming the book', sharedOk, shared && shared.slice(0, 80));
  fs.writeFileSync(path.join(OUT, 'share-text-' + mode + '.txt'), shared || '');
  // copy
  await page.click('[data-act="share"]');
  await page.click('.sheet [data-act="copy"]');
  check(tag + 'copy goes through AndroidBridge.copyText', (await page.evaluate(() => window.__calls.some((c) => c.fn === 'copyText'))));

  // report a mistake
  await page.click('[data-act="report"]');
  await page.locator('.sheet [data-act="pick-line"]').nth(2).click();
  await page.fill('#note', 'test note');
  if (shots) await shot(page, 'phone-sheet-report-gu');
  await page.click('[data-act="report-send"]');
  const rep = await page.evaluate(() => window.__lastText);
  check(tag + 'report a mistake shares pada, page, line and note', rep.includes(bodyLines[sharePad][1].t) && rep.includes('test note') && rep.includes('id ' + pads[sharePad].id), rep.split('\n').slice(0, 3).join(' / '));

  // back handling
  await hashTo(page, '#/pad/' + encodeURIComponent(uids[1]));
  await page.click('[data-act="share"]');
  const b1 = await page.evaluate(() => window.onAndroidBack());
  check(tag + 'back closes an open sheet (true)', b1 === true && (await page.locator('.sheet').count()) === 0);
  await page.goto('about:blank');
  await goto(page, base, '#/pad/' + encodeURIComponent(uids[1]));
  const b2 = await page.evaluate(() => window.onAndroidBack());
  await page.waitForFunction(() => location.hash.indexOf('#/section/') === 0);
  check(tag + 'back from a pada opened directly goes up to its section (true)', b2 === true, await page.evaluate(() => location.hash));
  const b3 = await page.evaluate(() => window.onAndroidBack());
  await page.waitForFunction(() => location.hash === '#/sections');
  const b4 = await page.evaluate(() => window.onAndroidBack());
  await page.waitForFunction(() => location.hash === '#/' || location.hash === '');
  const b5 = await page.evaluate(() => window.onAndroidBack());
  check(tag + 'back walks up section → sections → home, then leaves (false)', b3 === true && b4 === true && b5 === false);
  const cgb = await page.evaluate(() => window.__calls.filter((c) => c.fn === 'setCanGoBack').map((c) => c.args[0]));
  check(tag + 'setCanGoBack reported (true inside, false at home)', cgb.includes(true) && cgb[cgb.length - 1] === false);

  // swipe to the next pada
  await hashTo(page, '#/pad/' + encodeURIComponent(uids[5]));
  await page.evaluate(() => {
    const el = document.getElementById('reader');
    const mk = (x, y) => new Touch({ identifier: 1, target: el, clientX: x, clientY: y });
    el.dispatchEvent(new TouchEvent('touchstart', { touches: [mk(330, 400)], changedTouches: [mk(330, 400)], bubbles: true }));
    el.dispatchEvent(new TouchEvent('touchmove', { touches: [mk(200, 405)], changedTouches: [mk(200, 405)], bubbles: true }));
    el.dispatchEvent(new TouchEvent('touchend', { touches: [], changedTouches: [mk(120, 410)], bubbles: true }));
  });
  await page.waitForFunction((u) => location.hash === '#/pad/' + encodeURIComponent(u), uids[6]);
  check(tag + 'swipe left opens the next pada', true);
  await page.click('[data-act="prev"]');
  await page.waitForFunction((u) => location.hash === '#/pad/' + encodeURIComponent(u), uids[5]);
  check(tag + 'previous button opens the previous pada', true);

  // share image: every script, a long pada, three styles
  const cardCases = [['gu', mid, 'pothi'], ['hi', mid, 'maroon'], ['en', mid, 'plain'], ['gu', longest, 'pothi'], ['en', longest, 'pothi'],
    ['ia', mid, 'pothi'], ['ia', mid, 'maroon'], ['ia', mid, 'plain'], ['ia', longest, 'maroon']];
  if (proseOnly >= 0) cardCases.push(['gu', proseOnly, 'pothi']);
  for (const [sc, pi, style] of cardCases) {
    await setScript(page, sc);
    await hashTo(page, '#/pad/' + encodeURIComponent(uids[pi]));
    await page.click('[data-act="share"]');
    await page.click('.sheet [data-act="share-image"]');
    await page.click('[data-act="card-style"][data-v="' + style + '"]');
    await page.waitForFunction((stl) => window.YM_LAST_CARD && document.getElementById('cardimg') && window.YM_PERF.lastCard, style, { timeout: 15000 });
    await page.waitForTimeout(100);
    const info = await page.evaluate(() => {
      const r = window.YM_LAST_CARD;
      const out = { n: r.cards.length, size: r.size, W: r.width, H: r.height, margin: r.margin, clipped: [], ink: [] };
      r.cards.forEach((c, ci) => {
        c.rows.forEach((row) => {
          if (row.x < r.margin - 1 || row.x + row.w > r.width - r.margin + 1 || row.y > c.height - 40 || row.y < 0) out.clipped.push(ci + ': ' + row.text);
        });
        const ctx = c.canvas.getContext('2d');
        const d = ctx.getImageData(0, 300, c.width, c.height - 500).data;
        const bg = [d[0], d[1], d[2]];
        let diff = 0;
        for (let i = 0; i < d.length; i += 16) if (Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]) > 60) diff++;
        out.ink.push(diff);
      });
      return out;
    });
    const label = sc + ' pada ' + uids[pi] + ' (' + bodyLines[pi].length + ' lines) ' + style;
    check(tag + 'card ' + label + ': ' + info.n + ' card(s) at ' + info.size + ' px, ' + info.W + '×' + info.H + ', no row outside the margins', info.W === 1080 && info.H >= 1350 && info.H <= 1920 && !info.clipped.length, info.clipped.slice(0, 3).join(' | '));
    check(tag + 'card ' + label + ': not blank', info.ink.every((n) => n > 500), info.ink.join(','));
    if (pi === longest && bodyLines[longest].length > 40) check(tag + 'long pada split into numbered cards', info.n > 1, info.n);
    if (shots || mode === 'http') {
      const urls = await page.evaluate(() => window.YM_LAST_CARD.cards.slice(0, 3).map((c) => c.canvas.toDataURL('image/png')));
      urls.forEach((u, i) => fs.writeFileSync(path.join(SCREENS, 'cards', 'card-' + sc + '-' + uids[pi] + '-' + style + '-' + (i + 1) + '.png'), Buffer.from(u.split(',')[1], 'base64')));
    }
    if (shots && pi === mid) await shot(page, 'phone-sheet-image-' + sc + '-' + style);
    if (pi === longest && sc === 'gu' && shots) await shot(page, 'phone-sheet-image-long-gu');
    await page.click('[data-act="card-share"]');
    const img = await page.evaluate(() => window.__lastImage);
    const buf = Buffer.from(img.split(',')[1], 'base64');
    const pi2 = pngInfo(buf);
    check(tag + 'card ' + label + ': shareImage got a PNG ' + pi2.width + '×' + pi2.height + ' (' + Math.round(buf.length / 1024) + ' KB)', pi2.sig && pi2.width === 1080);
    await page.evaluate(() => window.onAndroidBack());
  }
  metrics[mode + '.card_ms'] = await page.evaluate(() => window.YM_PERF.lastCard);
  await setScript(page, 'gu');

  // about, preface, not found
  await hashTo(page, '#/about');
  const about = await page.locator('main').innerText();
  check(tag + 'about credits the printed edition', about.includes(BOOK.meta.editor) && about.includes(BOOK.meta.publisher) && about.includes('1.0.0-test'));
  if (shots) await shot(page, 'phone-about-gu', true);
  if ((BOOK.front || []).length) {
    await hashTo(page, '#/front/0');
    check(tag + 'preface renders', (await page.locator('#app .pad-body [data-li]').count()) > 0);
    if (shots) await shot(page, 'phone-preface-gu');
  }
  await hashTo(page, '#/pad/does-not-exist');
  check(tag + 'unknown pada shows a designed not-found state', (await page.locator('.empty h2').count()) === 1);
  if (shots) await shot(page, 'phone-notfound-gu');

  // horizontal overflow on every screen, every script
  const overflow = [];
  for (const sc of ['gu', 'hi', 'en', 'ia']) {
    await setScript(page, sc);
    for (const h of ['#/', '#/sections', '#/ragas', '#/first', '#/favs', '#/recent', '#/search?q=' + encodeURIComponent(words), '#/about',
      '#/pad/' + encodeURIComponent(uids[longest]), '#/pad/' + encodeURIComponent(uids[mid]), '#/front/0']) {
      await hashTo(page, h);
      const r = await noHScroll(page, sc + ' ' + h);
      if (!r.ok) overflow.push(r.label + ' ' + JSON.stringify(r.w));
    }
  }
  check(tag + 'no horizontal scrolling on any screen (4 scripts)', !overflow.length, overflow.slice(0, 3).join('; '));
  await setScript(page, 'gu');

  // the record
  const csp = await page.evaluate(() => window.__csp);
  check(tag + 'no CSP violations', !csp.length, csp.slice(0, 3).join('; '));
  check(tag + 'no console errors or page errors', !log.errors.length, log.errors.slice(0, 3).join('; '));
  check(tag + 'no request left the page', !log.offsite.length, log.offsite.slice(0, 3).join('; '));
  metrics[mode + '.requests'] = log.requests.filter((u) => !u.startsWith('data:')).length;
  await ctx.close();
}

async function runQuery(page, q) {
  if (!(await page.locator('#q').count())) {
    await hashTo(page, '#/search');
  }
  await page.fill('#q', q);
  await page.waitForFunction((qq) => window.YM_PERF.lastSearch && window.YM_PERF.lastSearch.q === qq, q);
  return page.locator('#rlist .row').evaluateAll((els) => els.map((e) => e.getAttribute('href').split('?')[0]));
}
async function setScript(page, sc) {
  const cur = await page.evaluate(() => document.body.className);
  if (cur === 's-' + sc) return;
  await openSettings(page).catch(async () => {
    await hashTo(page, '#/');
    await openSettings(page);
  });
  await page.click('[data-act="set-script"][data-v="' + sc + '"]');
  await closeSheet(page);
}

/* ---- themes × scripts screenshots, desktop, robustness ------------------------------------------------ */

async function gallery(browser, base, origin) {
  const { ctx, page, log } = await newPage(browser, { ctx: { viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true }, bridge: true, origin });
  await goto(page, base, '');
  await useBookOf(page);
  const padLabel = withLabel >= 0 ? withLabel : mid;
  for (const theme of ['light', 'sepia', 'dark']) {
    for (const sc of ['gu', 'hi', 'en', 'ia']) {
      await setPrefs(page, base, { script: sc, theme, size: 2 });
      await goto(page, base, '#/pad/' + encodeURIComponent(uids[padLabel]), true);
      await shot(page, 'theme-' + theme + '-pad-' + sc);
      if (sc === 'gu' || theme === 'light') {
        await goto(page, base, '#/', true);
        await shot(page, 'theme-' + theme + '-home-' + sc);
        await goto(page, base, '#/search?q=' + encodeURIComponent(T.toRoman(firstLine(3).split(' ').slice(0, 2).join(' '), { capitalize: false })), true);
        await page.waitForSelector('#rlist, .empty');
        await shot(page, 'theme-' + theme + '-search-' + sc);
      }
    }
    await setPrefs(page, base, { script: 'gu', theme, size: 2 });
    await goto(page, base, '#/pad/' + encodeURIComponent(uids[mid]), true);
    await openSettings(page);
    await shot(page, 'theme-' + theme + '-settings-gu');
  }
  for (const s of [0, SIZE_MAX]) {
    await setPrefs(page, base, { script: 'gu', theme: 'light', size: s });
    await goto(page, base, '#/pad/' + encodeURIComponent(uids[mid]), true);
    await shot(page, 'size-' + s + '-pad-gu');
  }
  await setPrefs(page, base, { script: 'gu', theme: 'light', size: 2 });
  if (proseOnly >= 0) {
    await goto(page, base, '#/pad/' + encodeURIComponent(uids[proseOnly]), true);
    await shot(page, 'phone-pad-prose-gu');
  }
  await goto(page, base, '#/pad/' + encodeURIComponent(uids[longest]), true);
  await shot(page, 'phone-pad-long-gu');
  check('[gallery] no console errors while shooting themes', !log.errors.length, log.errors.slice(0, 3).join('; '));
  await ctx.close();
}

async function desktop(browser, mode, base, origin) {
  const tag = '[' + mode + ' desktop] ';
  const { ctx, page, log } = await newPage(browser, { ctx: { viewport: { width: 1280, height: 900 } }, bridge: false, origin });
  await goto(page, base, '');
  await useBookOf(page);
  check(tag + 'home renders', (await page.locator('.tile').count()) === 4);
  if (mode === 'http') await shot(page, 'desktop-home');
  await goto(page, base, '#/pad/' + encodeURIComponent(uids[mid]));
  check(tag + 'reader renders', (await page.locator('#reader .pad-body [data-li]').count()) === bodyLines[mid].length);
  if (mode === 'http') await shot(page, 'desktop-pad');
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction((u) => location.hash === '#/pad/' + encodeURIComponent(u), uids[mid + 1]);
  check(tag + 'arrow key opens the next pada', true);
  // without a bridge: share image falls back to a download (Chromium headless has no Web Share with files)
  await page.click('[data-act="share"]');
  await page.click('.sheet [data-act="share-image"]');
  await page.waitForSelector('#cardimg', { timeout: 15000 });
  if (mode === 'http') await shot(page, 'desktop-sheet-image');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }).catch(() => null), page.click('[data-act="card-save"]')]);
  check(tag + 'save image without a bridge downloads a PNG', !!dl && /\.png$/.test(dl.suggestedFilename()), dl && dl.suggestedFilename());
  await page.keyboard.press('Escape');
  check(tag + 'Escape closes the sheet', (await page.locator('.sheet').count()) === 0);
  await goto(page, base, '#/search?q=' + encodeURIComponent('shri vallabh'));
  await page.waitForSelector('#rlist');
  if (mode === 'http') await shot(page, 'desktop-search');
  const csp = await page.evaluate(() => window.__csp);
  check(tag + 'no CSP violations, console errors or off-page requests', !csp.length && !log.errors.length && !log.offsite.length, [csp, log.errors, log.offsite].map((x) => x.slice(0, 2)).join(' | '));
  await ctx.close();
}

async function robustness(browser, base, origin, canBlock) {
  // localStorage unavailable
  {
    const { ctx, page, log } = await newPage(browser, { ctx: { viewport: { width: 412, height: 915 } }, bridge: false, origin, noStorage: true });
    await goto(page, base, '');
    check('[no storage] home renders with a note', (await page.locator('.hero h1').count()) === 1 && (await page.locator('.foot .lead').count()) === 1);
    await goto(page, base, '#/pad/' + encodeURIComponent(uids[0]));
    await page.click('[data-act="fav"]');
    await hashTo(page, '#/favs');
    check('[no storage] favourites work for the session', (await page.locator('.list .row').count()) === 1);
    await hashTo(page, '#/search?q=radha');
    await page.waitForSelector('#rlist, .empty');
    check('[no storage] search works', (await page.locator('#rlist .row').count()) > 0);
    check('[no storage] no errors', !log.errors.length, log.errors.slice(0, 3).join('; '));
    await ctx.close();
  }
  // the data fails to load (request interception needs the http origin)
  if (canBlock) {
    const { ctx, page } = await newPage(browser, { ctx: { viewport: { width: 412, height: 915 } }, bridge: true, origin, blockBook: true });
    await page.goto(base);
    await page.waitForSelector('.fatal', { timeout: 5000 }).catch(() => null);
    const txt = await page.locator('#app').innerText();
    check('[no data] a visible message instead of a blank screen', txt.includes('પુસ્તક ખૂલ્યું નહીં') && txt.includes('The book did not open'));
    check('[no data] back leaves the app', (await page.evaluate(() => window.onAndroidBack())) === false);
    await shot(page, 'phone-fatal');
    await ctx.close();
  }
}

/* ---- regressions found in review (2026-12-07) ---------------------------------------------------------- */

async function regressions(browser, mode, base, origin) {
  const tag = '[' + mode + ' review] ';
  const P = { ctx: { viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true }, bridge: true, origin };
  const { ctx, page, log } = await newPage(browser, P);
  await goto(page, base, '');
  await useBookOf(page);
  await page.waitForFunction(() => window.BOOK_KEYS, null, { timeout: 5000 });

  // 1. second script under a centred line: it was an inline <span>, so it ran on after the main text on the same line
  const withC = pads.findIndex((p) => (p.body || []).some((b) => b.k === 'c' && String(b.t || '').trim()));
  if (withC >= 0) {
    await setPrefs(page, base, { script: 'hi', second: 'gu', size: 2 });
    await goto(page, base, '#/pad/' + encodeURIComponent(uids[withC]), true);
    const bad = await page.evaluate(() => [...document.querySelectorAll('.pad-body .cl, .pad-body .pr, .pad-body .fn')].filter((p) => {
      const s = p.querySelector('.ln2');
      if (!s) return true;
      const r = document.createRange();
      r.setStart(p.firstChild, 0);
      r.setEnd(p.firstChild, 1);
      return s.getBoundingClientRect().top < r.getBoundingClientRect().bottom - 1;
    }).map((p) => p.textContent.slice(0, 30)));
    check(tag + 'second script under a centred/prose line starts on a line of its own (pada ' + uids[withC] + ')', !bad.length, bad.slice(0, 3).join(' | '));
    await setPrefs(page, base, { script: 'gu', second: '', size: 2 });
    await goto(page, base, '#/', true);
  }

  // 2. split share cards: a centred line (a heading like "- છંદ -") was left at the foot of a card, apart from the
  //    stanza it introduces; and the later cards were centred vertically, leaving a gap at the top
  const splitCands = pads.map((p, i) => i).filter((i) => {
    const b = pads[i].body || [];
    return b.some((x, j) => x.k === 'c' && j > 0 && j < b.length - 1) && bodyLines[i].length >= 20 && bodyLines[i].length <= 70;
  }).slice(0, 4);
  let splitSeen = 0;
  const orphans = [];
  const tops = [];
  for (const pi of splitCands) {
    await hashTo(page, '#/pad/' + encodeURIComponent(uids[pi]));
    await page.click('.r-actions [data-act="share-image"]');
    await page.waitForFunction(() => window.YM_LAST_CARD && document.getElementById('cardimg'), null, { timeout: 15000 });
    const r = await page.evaluate(() => window.YM_LAST_CARD.cards.map((c) => c.rows.filter((x) => x.k).map((x) => ({ k: x.k, y: x.y }))));
    if (r.length > 1) {
      splitSeen++;
      r.slice(0, -1).forEach((rows, ci) => { if (rows.length && rows[rows.length - 1].k === 'c') orphans.push(uids[pi] + ' card ' + (ci + 1)); });
      const firstYs = r.map((rows) => (rows[0] ? Math.round(rows[0].y) : 0));
      if (Math.max.apply(null, firstYs) - Math.min.apply(null, firstYs) > 2) tops.push(uids[pi] + ': ' + firstYs.join(','));
    }
    await page.evaluate(() => window.onAndroidBack());
    await page.evaluate(() => { window.YM_LAST_CARD = null; });
  }
  check(tag + 'split cards keep a centred line with the block after it (' + splitSeen + ' split padas)', !orphans.length, orphans.join('; '));
  check(tag + 'split cards start their text at the same height', !tops.length, tops.join('; '));

  // 3. typing and going back within the search debounce rewrote the home entry into a search address
  await hashTo(page, '#/');
  await page.tap('.tab[data-v="search"]');
  await page.waitForSelector('#q');
  await page.evaluate(() => { const i = document.getElementById('q'); i.value = 'val'; i.dispatchEvent(new Event('input')); window.onAndroidBack(); });
  await page.waitForTimeout(300);
  const after = await page.evaluate(() => ({ hash: location.hash, home: !!document.querySelector('.hero') }));
  check(tag + 'back right after typing leaves the address of the screen shown', after.home && (after.hash === '#/' || after.hash === ''), JSON.stringify(after));

  // 4. turning the phone keeps the reader on the same line, not the same pixel offset
  await hashTo(page, '#/pad/' + encodeURIComponent(uids[longest]));
  await page.evaluate(() => window.scrollTo(0, 2400));
  await page.waitForTimeout(450);
  const topLine = () => page.evaluate(() => {
    const b = document.querySelector('.bar').getBoundingClientRect().bottom;
    const e = [...document.querySelectorAll('#reader [data-li]')].find((x) => x.getBoundingClientRect().bottom > b + 4);
    return e ? e.getAttribute('data-li') : null;
  });
  const before = await topLine();
  await page.setViewportSize({ width: 915, height: 412 });
  await page.waitForTimeout(250);
  const land = await topLine();
  await page.waitForTimeout(400);
  await page.setViewportSize({ width: 412, height: 915 });
  await page.waitForTimeout(250);
  const back = await topLine();
  check(tag + 'rotation keeps the line at the top of the reader', before === land && land === back, [before, land, back].join(' → '));

  // 5. focus rings: none on a tapped control, visible after keyboard navigation (WebView < 86 lacks :focus-visible)
  await page.tap('[data-act="textsize"]');
  await page.tap('.sheet [data-act="size"][data-v="1"]');
  const tapRing = await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
  await page.keyboard.press('Tab');
  const kbRing = await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
  check(tag + 'no focus ring after a tap, a ring after Tab', tapRing === 'none' && kbRing !== 'none', tapRing + ' / ' + kbRing);
  await page.tap('.sheet [data-act="size"][data-v="-1"]');
  await page.evaluate(() => window.onAndroidBack());

  // 6. a query typed before data/keys.js has loaded says the search is being prepared, then shows results
  if (origin) {
    const c2 = await newPage(browser, P);
    let release;
    const gate = new Promise((r) => { release = r; });
    await c2.page.route('**/data/keys.js', async (route) => { await gate; await route.continue(); });
    await c2.page.goto(base + '#/', { waitUntil: 'domcontentloaded' });
    await c2.page.waitForSelector('.tab[data-v="search"]');
    await c2.page.tap('.tab[data-v="search"]');
    await c2.page.fill('#q', 'shri vallabh');
    await c2.page.waitForSelector('#searchwait', { timeout: 3000 }).catch(() => null);
    const waiting = await c2.page.locator('#searchwait').count();
    release();
    await c2.page.waitForSelector('#rlist', { timeout: 5000 }).catch(() => null);
    check(tag + 'a query before the search keys load shows "preparing", then results', waiting === 1 && (await c2.page.locator('#rlist .row').count()) > 0);
    await c2.ctx.close();
  }

  // 8. an editorial note that carries its own Hindi and English wording (DESIGN.md contract 1) is shown in the reader
  //    as written, not as a script conversion of the Gujarati; it is not part of the pada, so the shared text and the
  //    card leave it out (last pass, item 4)
  const notePi = pads.findIndex((p) => (p.body || []).some((b) => b.k === 'n' && typeof b.hi === 'string' && typeof b.en === 'string'));
  if (notePi >= 0) {
    const nb = pads[notePi].body.find((b) => b.k === 'n' && typeof b.hi === 'string');
    const bad = [];
    for (const sc of ['hi', 'en']) {
      await setPrefs(page, base, { script: sc, size: 2 });
      await goto(page, base, '#/pad/' + encodeURIComponent(uids[notePi]), true);
      const shown = clean(await page.locator('.pad-body .fn').first().innerText());
      if (shown !== clean(nb[sc])) bad.push(sc + ' reader: ' + shown.slice(0, 40));
    }
    check(tag + 'an editorial note is shown in the reader in its own Hindi / English wording (pada ' + uids[notePi] + ')', !bad.length, bad.join('; '));
    await setPrefs(page, base, { script: 'gu', size: 2 });
    await goto(page, base, '#/', true);
  }
  if (BOOK.meta && BOOK.meta.edition_en) {
    await setPrefs(page, base, { script: 'en', size: 2 });
    await goto(page, base, '#/about', true);
    const ab = await page.locator('main').innerText();
    const notes = (BOOK.meta.editionNotes || []).every((n) => !n.en || ab.includes(n.en));
    check(tag + 'about in English shows the English edition line and notes on this edition', ab.includes(BOOK.meta.edition_en) && notes);
    await setPrefs(page, base, { script: 'gu', size: 2 });
    await goto(page, base, '#/', true);
  }

  // 7. on a small phone the sheet's buttons (Share the card, Send the report) were below the fold of the sheet
  {
    const c3 = await newPage(browser, { ctx: { viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true }, bridge: true, origin });
    await goto(c3.page, base, '#/pad/' + encodeURIComponent(uids[longest]));
    const inView = (sel) => c3.page.evaluate((q) => { const b = document.querySelector(q).getBoundingClientRect(); return b.top >= 0 && b.bottom <= window.innerHeight; }, sel);
    await c3.page.click('.r-actions [data-act="share-image"]');
    await c3.page.waitForSelector('#cardimg', { timeout: 20000 });
    await c3.page.waitForTimeout(350);
    const shareVis = await inView('.sheet [data-act="card-share"]');
    await c3.page.evaluate(() => window.onAndroidBack());
    await c3.page.click('.r-actions [data-act="report"]');
    await c3.page.waitForTimeout(350); // the sheet slides up for 0.22 s
    const sendVis = await inView('.sheet [data-act="report-send"]');
    check(tag + '320×640: Share (image) and Send (report) are in view without scrolling the sheet', shareVis && sendVis, 'share ' + shareVis + ', send ' + sendVis);
    await c3.ctx.close();
  }

  check(tag + 'no console errors or page errors', !log.errors.length, log.errors.slice(0, 3).join('; '));
  await ctx.close();
}

/* ---- last pass of the review (2026-12-07): size, dark mode, copy, editorial notes, invocation, search cap ---- */

const SIZE_MAX = 5; // the sixth reading step (js/app.js SIZE_STEPS)

// Layout faults on the screen shown: text cut off inside its box, boxes of one row / bar / grid overlapping, touch
// targets under 48 px, horizontal scrolling. Ellipsis on purpose (bar subtitles, two-line clamps) is not a fault;
// the bar's main title on a pada screen (the pada number) must be whole.
async function layoutFaults(page, label) {
  return page.evaluate((lab) => {
    const out = [];
    const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
    const name = (e) => (e.className && typeof e.className === 'string' ? '.' + e.className.split(' ')[0] : e.tagName.toLowerCase()) + ' "' + (e.textContent || '').trim().slice(0, 16) + '"';
    if (document.documentElement.scrollWidth > window.innerWidth || document.body.scrollWidth > window.innerWidth) out.push(lab + ': horizontal scroll');
    const textBoxes = '.tile b, .tile small, .seg button, .act, .btn, .letters a, .row .no, .row .ct, .row .sn, .chip, .themes button, .r-actions button, .tog, .sheet .sh h2, .hero .inv, .hero h1, .sec-sub, .row .sub, .grp, .szb, .szb .sl, #reader .pad-head h1, .tab span, .tl, .ib.back, .gh, .empty h2, .goto h2, .cont .no';
    document.querySelectorAll(textBoxes).forEach((e) => {
      if (vis(e) && e.scrollWidth > e.clientWidth + 1) out.push(lab + ': text cut off in ' + name(e) + ' (' + e.scrollWidth + ' > ' + e.clientWidth + ')');
    });
    const padTitle = document.querySelector('#reader') && document.querySelector('.bar .ttl > span');
    if (padTitle) {
      const r = document.createRange();
      r.selectNodeContents(padTitle);
      if (r.getBoundingClientRect().width > padTitle.parentNode.clientWidth + 1) out.push(lab + ': pada number cut off in the bar');
    }
    const overlap = (a, b) => { const x = a.getBoundingClientRect(); const y = b.getBoundingClientRect(); return x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1; };
    const groups = [];
    document.querySelectorAll('.bar, .row, .tiles, .actions, .seg, .themes, .sizes, .btnrow, .pn, .tabbar, .tools, .gotorow, .cont').forEach((g) => groups.push([...g.children].filter(vis)));
    document.querySelectorAll('.tile').forEach((t) => groups.push([t.querySelector('.ti'), t.querySelector('.tt'), t.querySelector('.chev')].filter(Boolean)));
    groups.forEach((kids) => {
      for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++) if (overlap(kids[i], kids[j])) out.push(lab + ': ' + name(kids[i]) + ' overlaps ' + name(kids[j]));
    });
    // 48 px since the redesign (DESIGN.md "Redesign" 2; Android's 48 dp)
    const targets = '.bar button, .bar a, .bar input, .tile, .list .row, .letters a, .sheet button, .r-actions button, .pn a, .foot .links a, .sect-h a, .chip, .more, .tab, .tl, #goto, .goto .btn, .cont, .szb, .seg button, .themes button, .tog';
    document.querySelectorAll(targets).forEach((e) => {
      if (!vis(e)) return;
      const r = e.getBoundingClientRect();
      if (r.height < 48 - 0.5 || r.width < 48 - 0.5) out.push(lab + ': touch target ' + name(e) + ' ' + Math.round(r.width) + '×' + Math.round(r.height));
    });
    return out;
  }, label);
}

async function lastPass(browser, mode, base, origin) {
  const tag = '[' + mode + ' last pass] ';
  const P = { ctx: { viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true }, bridge: true, origin };
  const { ctx, page, log } = await newPage(browser, P);
  await goto(page, base, '');
  await useBookOf(page);
  await page.waitForFunction(() => window.BOOK_KEYS, null, { timeout: 5000 });
  const fsz = (sel) => page.evaluate((q) => { const e = document.querySelector(q); return e ? parseFloat(getComputedStyle(e).fontSize) : null; }, sel);

  // 1. text size scales the whole interface; the default looks as before; a sixth, larger step for the reader
  {
    // the redesign's sizes (css/app.css; DESIGN.md "Redesign" 3): larger than before at the default step
    const probes = [['#/sections', '.list .row .fl', 19], ['#/sections', '.bar .ttl', 20], ['#/sections', '.row .mt', 15.5], ['#/', '.tile b', 20],
      ['#/', '#goto', 26], ['#/', '.goto h2', 19], ['#/first', '.letters a', 19], ['#/search?q=radha', '.bar .sf input', 20]];
    const atDefault = [];
    const atMax = [];
    for (const [size, list] of [[2, atDefault], [SIZE_MAX, atMax]]) {
      await setPrefs(page, base, { script: 'gu', theme: 'light', size });
      await goto(page, base, '#/', true);
      for (const [h, sel, px] of probes) {
        await hashTo(page, h);
        list.push({ sel, px, got: await fsz(sel) });
      }
    }
    const offDefault = atDefault.filter((x) => Math.abs(x.got - x.px) > 0.01);
    check(tag + 'default size: interface font sizes as designed (' + probes.length + ' probes)', !offDefault.length, offDefault.map((x) => x.sel + ' ' + x.got).join('; '));
    const k = 34 / 24;
    const offMax = atMax.filter((x) => Math.abs(x.got - x.px * k) > 0.05);
    check(tag + 'largest size: lists, index, search, tiles, bar scale by 34/24', !offMax.length, offMax.map((x) => x.sel + ' ' + x.got + ' ≠ ' + (x.px * k).toFixed(2)).join('; '));
    await setPrefs(page, base, { script: 'en', theme: 'light', size: SIZE_MAX });
    await goto(page, base, '#/pad/' + encodeURIComponent(uids[mid]), true);
    const rs = await page.evaluate(() => ({ gu: getComputedStyle(document.documentElement).getPropertyValue('--rs').trim(), en: parseFloat(getComputedStyle(document.getElementById('reader')).fontSize) }));
    await openSettings(page);
    const dots = await page.locator('.settings .sizes .dots i').count();
    const maxed = await page.locator('.settings [data-act="size"][data-v="1"]').isDisabled();
    await closeSheet(page);
    check(tag + 'sixth reading size: 34 px (Hinglish ' + rs.en.toFixed(1) + ' px), six steps, "larger" disabled at the last', rs.gu === '34px' && Math.abs(rs.en - 31.62) < 0.05 && dots === 6 && maxed, JSON.stringify({ rs, dots, maxed }));

    // every screen and sheet at 320 px and at 412 px, at the two largest sizes, in three scripts
    const c2 = await newPage(browser, { ctx: { viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true }, bridge: true, origin });
    const faults = [];
    const secWithSub = (BOOK.sections || []).find((x) => x.sub) || BOOK.sections[0];
    let screens = 0;
    for (const width of [320, 412]) {
      await c2.page.setViewportSize({ width, height: width === 320 ? 640 : 915 });
      for (const size of [SIZE_MAX - 1, SIZE_MAX]) {
        for (const sc of ['gu', 'hi', 'en', 'ia']) {
          if (width === 412 && size !== SIZE_MAX) continue;
          await goto(c2.page, base, '', true);
          await setPrefs(c2.page, base, { script: sc, theme: 'light', size });
          await c2.page.evaluate((u) => { localStorage.setItem('ym.recent.v1', JSON.stringify(u)); localStorage.setItem('ym.last.v1', JSON.stringify({ uid: u[0], y: 0 })); }, [uids[mid], uids[0], uids[longest]]);
          await goto(c2.page, base, '#/', true);
          const lab = width + ' ' + sc + ' size ' + size + ' ';
          for (const h of ['#/', '#/sections', '#/section/' + encodeURIComponent(secWithSub.id), '#/ragas', '#/first', '#/favs', '#/recent', '#/about',
            '#/search?q=' + encodeURIComponent('shri vallabh'), '#/search', '#/search?q=qqqqxxxzzz', '#/pad/' + encodeURIComponent(uids[mid]), '#/pad/' + encodeURIComponent(uids[longest]), '#/front/0',
            '#/settings', '#/poets', '#/search?q=' + encodeURIComponent('surdas')]) {
            await hashTo(c2.page, h);
            await c2.page.waitForTimeout(20);
            faults.push(...(await layoutFaults(c2.page, lab + h)));
            screens++;
          }
          await hashTo(c2.page, '#/pad/' + encodeURIComponent(uids[withLabel >= 0 ? withLabel : mid]));
          for (const [open, name] of [['.tools [data-act="textsize"]', 'text size'], ['.tools [data-act="share"]', 'share'], ['.r-actions [data-act="share-image"]', 'image'], ['.r-actions [data-act="report"]', 'report']]) {
            await c2.page.click(open);
            if (name === 'image') await c2.page.waitForSelector('#cardimg', { timeout: 20000 });
            await c2.page.waitForTimeout(260);
            faults.push(...(await layoutFaults(c2.page, lab + 'sheet ' + name)));
            screens++;
            await c2.page.evaluate(() => window.onAndroidBack());
          }
        }
      }
    }
    if (mode === 'http' && !QUICK) {
      await c2.page.setViewportSize({ width: 320, height: 640 });
      for (const sc of ['gu', 'en']) {
        await setPrefs(c2.page, base, { script: sc, theme: sc === 'gu' ? 'light' : 'dark', size: SIZE_MAX });
        for (const [n, h] of [['home', '#/'], ['section', '#/section/' + encodeURIComponent(secWithSub.id)], ['search', '#/search?q=shri%20vallabh'], ['pad', '#/pad/' + encodeURIComponent(uids[mid])]]) {
          await goto(c2.page, base, h, true);
          await shot(c2.page, 'size-5-320-' + n + '-' + sc);
        }
        await openSettings(c2.page);
        await shot(c2.page, 'size-5-320-settings-' + sc);
      }
    }
    check(tag + 'two largest sizes, 320 and 412 px, 4 scripts (' + screens + ' screens and sheets): no horizontal scroll, cut-off text, overlap or target under 48 px', !faults.length, faults.slice(0, 4).join('; '));
    check(tag + 'no errors at the large sizes', !c2.log.errors.length, c2.log.errors.slice(0, 3).join('; '));
    await c2.ctx.close();
  }

  // 2. the phone's dark mode on first use; the reader's own choice wins afterwards
  {
    // every class the root element takes, from before js/boot.js runs (the observer is on the document, whose root
    // element the parser has not created yet when init scripts run)
    const watch = `window.__cls = []; new MutationObserver(function (ms) { ms.forEach(function (m) {
        if (m.target === document.documentElement) window.__cls.push(m.target.className); }); })
      .observe(document, { attributes: true, attributeFilter: ['class'], subtree: true });`;
    const c3 = await newPage(browser, { ctx: { viewport: { width: 412, height: 915 }, colorScheme: 'dark' }, bridge: true, origin });
    await c3.ctx.addInitScript(watch); // added after the page exists: it applies from the next navigation on
    await goto(c3.page, base, '#/');
    const first = await c3.page.evaluate(() => ({ cls: window.__cls.slice(), calls: window.__calls.filter((c) => c.fn === 'setTheme').map((c) => c.args[0]) }));
    check(tag + 'never chose a theme + phone in dark mode: dark from the first frame, never light; host told "dark"',
      first.cls.length && first.cls.every((c) => /\bt-dark\b/.test(c)) && first.calls.length && first.calls.every((c) => c === 'dark'), JSON.stringify(first));
    await openSettings(c3.page);
    const pressed = await c3.page.locator('.settings [data-act="set-theme"][aria-pressed="true"]').getAttribute('data-v');
    await c3.page.click('.settings [data-act="set-theme"][data-v="light"]');
    await c3.page.reload();
    await c3.page.waitForSelector('#app .bar, #app .hero');
    const after = await c3.page.evaluate(() => ({ cls: window.__cls.slice(), calls: window.__calls.filter((c) => c.fn === 'setTheme').map((c) => c.args[0]) }));
    check(tag + 'once the reader picks light, it stays light in dark mode (no dark frame either)', pressed === 'dark' && after.cls.every((c) => /\bt-light\b/.test(c)) && after.calls.every((c) => c === 'light'), JSON.stringify({ pressed, after }));
    await c3.ctx.close();
    const c4 = await newPage(browser, { ctx: { viewport: { width: 412, height: 915 }, colorScheme: 'light' }, bridge: true, origin });
    await goto(c4.page, base, '#/');
    await c4.page.evaluate(() => localStorage.setItem('ym.prefs.v1', JSON.stringify({ script: 'gu', theme: 'sepia', size: 2 })));
    await goto(c4.page, base, '#/', true);
    const lightPhone = await c4.page.evaluate(() => document.documentElement.className);
    await c4.page.emulateMedia({ colorScheme: 'dark' });
    await c4.page.waitForTimeout(50);
    const keptSepia = await c4.page.evaluate(() => document.documentElement.className);
    await c4.page.evaluate(() => localStorage.setItem('ym.prefs.v1', JSON.stringify({ script: 'gu', size: 2 })));
    await c4.page.emulateMedia({ colorScheme: 'light' });
    await goto(c4.page, base, '#/', true);
    await c4.page.emulateMedia({ colorScheme: 'dark' });
    await c4.page.waitForTimeout(50);
    const followed = await c4.page.evaluate(() => document.documentElement.className);
    check(tag + 'a chosen sepia ignores dark mode; with no choice the app follows the phone switching to dark', /t-sepia/.test(lightPhone) && /t-sepia/.test(keptSepia) && /t-dark/.test(followed), [lightPhone, keptSepia, followed].join(' / '));
    if (mode === 'http' && !QUICK) await shot(c4.page, 'theme-system-dark-home-gu');
    await c4.ctx.close();
  }

  // 3. copy in the Android app: Android 13+ confirms it itself, so no "Copied" message there; elsewhere one
  {
    const toastFor = async (ua, bridge) => {
      const c = await newPage(browser, { ctx: { viewport: { width: 412, height: 915 }, userAgent: ua }, bridge, origin });
      await goto(c.page, base, '#/');
      const r = await c.page.evaluate(() => {
        window.onAndroidResult('copyText', true, '');
        const copied = document.querySelector('.toast') ? document.querySelector('.toast').textContent : '';
        window.onAndroidResult('saveImage', true, '');
        const saved = document.querySelector('.toast') ? document.querySelector('.toast').textContent : '';
        return { copied, saved };
      });
      await c.ctx.close();
      return r;
    };
    const ua = (v) => 'Mozilla/5.0 (Linux; Android ' + v + '; Pixel) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.0.0 Mobile Safari/537.36';
    const a14 = await toastFor(ua('14'), true);
    const a13 = await toastFor(ua('13'), true);
    const a12 = await toastFor(ua('12'), true);
    const copiedGu = 'નકલ થઈ ગઈ';
    check(tag + 'copy via the bridge: no page message on Android 13 and 14, the message on Android 12; other results still shown',
      a14.copied === '' && a13.copied === '' && a12.copied === copiedGu && !!a14.saved, JSON.stringify({ a14, a13, a12 }));
    if (mode === 'http') {
      const c = await newPage(browser, { ctx: { viewport: { width: 412, height: 915 }, userAgent: ua('14'), permissions: ['clipboard-read', 'clipboard-write'] }, bridge: false, origin });
      await goto(c.page, base, '#/pad/' + encodeURIComponent(uids[0]));
      await c.page.click('[data-act="share"]');
      await c.page.click('.sheet [data-act="copy"]');
      await c.page.waitForSelector('.toast', { timeout: 3000 }).catch(() => null);
      const msg = await c.page.locator('.toast').count() ? await c.page.locator('.toast').innerText() : '';
      check(tag + 'copy without the bridge (a browser on Android 14) still says "copied"', msg === copiedGu, msg);
      await c.ctx.close();
    }
  }

  // 4. an editorial note is not part of the pada: out of the shared text, the copied text and the card; a footnote of
  //    the printed book (an "n" block without hi/en) stays in all three
  const notePi = pads.findIndex((p) => (p.body || []).some((b) => b.k === 'n' && typeof b.hi === 'string' && typeof b.en === 'string'));
  if (notePi >= 0) {
    const nb = pads[notePi].body.find((b) => b.k === 'n' && typeof b.hi === 'string');
    const bad = [];
    for (const sc of ['gu', 'hi', 'en', 'ia']) {
      await setPrefs(page, base, { script: sc, size: 2 });
      await goto(page, base, '#/pad/' + encodeURIComponent(uids[notePi]), true);
      const words = { gu: nb.t, hi: nb.hi, en: nb.en, ia: nb.en }[sc];
      // the note carries its own English wording: shown as written for Hinglish and for IAST alike
      if (sc !== 'gu' && !clean(await page.locator('.pad-body .fn').first().innerText()).includes(clean(words))) bad.push(sc + ': the note is not its own wording');
      if (!(await page.locator('.pad-body .fn').count())) bad.push(sc + ': note not in the reader');
      await page.click('.r-actions [data-act="share-text"]');
      const txt = await page.evaluate(() => window.__lastText);
      if (txt.includes(words.slice(0, 20))) bad.push(sc + ' shared text has the note');
      if (!bodyLines[notePi].filter((l) => l.k === 'v').every((l) => txt.includes(conv(l.t, sc)))) bad.push(sc + ' shared text lost a verse line');
      await page.click('[data-act="share"]');
      await page.click('.sheet [data-act="copy"]');
      const cp = await page.evaluate(() => window.__lastText);
      if (cp.includes(words.slice(0, 20))) bad.push(sc + ' copied text has the note');
      await page.click('.r-actions [data-act="share-image"]');
      await page.waitForFunction(() => window.YM_LAST_CARD && document.getElementById('cardimg'), null, { timeout: 15000 });
      const nrows = await page.evaluate(() => window.YM_LAST_CARD.cards.reduce((n, c) => n + c.rows.filter((r) => r.k === 'n').length, 0));
      if (nrows) bad.push(sc + ' card has ' + nrows + ' note rows');
      await page.evaluate(() => { window.onAndroidBack(); window.YM_LAST_CARD = null; });
    }
    check(tag + 'editorial note (pada ' + uids[notePi] + ') left out of shared text, copied text and card, kept in the reader', !bad.length, bad.join('; '));
    await setPrefs(page, base, { script: 'gu', size: 2 });
  }
  if (origin) {
    // a printed footnote: the data has none today, so one is added to a pada of the served book
    const src = fs.readFileSync(path.join(WEB, 'data', 'book.js'), 'utf8');
    const box = {};
    new Function('window', src)(box);
    const fnPi = mid;
    const footnote = 'પાદટીપ: આ પાનાની નીચે છાપેલી ટીપ';
    box.BOOK.pads[fnPi].body.push({ k: 'n', t: footnote });
    const c5 = await newPage(browser, P);
    await c5.page.route('**/data/book.js', (route) => route.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: 'window.BOOK = ' + JSON.stringify(box.BOOK) + ';\n' }));
    await goto(c5.page, base, '#/pad/' + encodeURIComponent(uids[fnPi]));
    const inReader = (await c5.page.locator('.pad-body .fn').innerText()).includes(footnote);
    await c5.page.click('.r-actions [data-act="share-text"]');
    const txt = await c5.page.evaluate(() => window.__lastText);
    await c5.page.click('[data-act="share"]');
    await c5.page.click('.sheet [data-act="copy"]');
    const cp = await c5.page.evaluate(() => window.__lastText);
    await c5.page.click('.r-actions [data-act="share-image"]');
    await c5.page.waitForFunction(() => window.YM_LAST_CARD && document.getElementById('cardimg'), null, { timeout: 15000 });
    const card = await c5.page.evaluate(() => window.YM_LAST_CARD.cards.map((c) => c.rows.filter((r) => r.k === 'n').map((r) => r.text).join(' ')).join(' '));
    check(tag + 'a footnote of the printed book stays in the reader, the shared and copied text and the card', inReader && txt.includes(footnote) && cp.includes(footnote) && clean(card) === clean(footnote), JSON.stringify({ inReader, card }));
    await c5.ctx.close();
  }

  // 5. the invocation on the home screen; a section's subtitle on its screen and in the sections list
  {
    const inv = BOOK.meta && Array.isArray(BOOK.meta.invocation) ? BOOK.meta.invocation : [];
    const bad = [];
    for (const sc of ['gu', 'hi', 'en', 'ia']) {
      await setPrefs(page, base, { script: sc, size: 2 });
      await goto(page, base, '#/', true);
      const shown = await page.locator('.hero .inv').count() ? clean(await page.locator('.hero .inv').innerText()) : '';
      if (inv.length && shown !== clean(conv(inv[0], sc))) bad.push(sc + ': "' + shown + '"');
      const h1 = await page.locator('.hero h1').evaluate((e) => e.getBoundingClientRect().top);
      const it = await page.locator('.hero .inv').evaluate((e) => e.getBoundingClientRect().bottom).catch(() => 0);
      if (inv.length && !(it <= h1)) bad.push(sc + ': not above the title');
    }
    check(tag + 'home shows the invocation (meta.invocation[0]) above the title, in the chosen script', inv.length > 0 && !bad.length, bad.join('; '));
    const subs = (BOOK.sections || []).filter((x) => x.sub);
    const bad2 = [];
    for (const sc of ['gu', 'en', 'ia']) {
      await setPrefs(page, base, { script: sc, size: 2 });
      for (const x of subs) {
        await goto(page, base, '#/section/' + encodeURIComponent(x.id), true);
        const shown = await page.locator('.sec-sub').count() ? clean(await page.locator('.sec-sub').innerText()) : '';
        if (shown !== clean(conv(x.sub, sc))) bad2.push(sc + ' section ' + x.id + ': "' + shown + '"');
        await hashTo(page, '#/sections');
        const row = page.locator('.list .row[href="#/section/' + encodeURIComponent(x.id) + '"]');
        const rs = await row.locator('.sub').count() ? clean(await row.locator('.sub').innerText()) : '';
        if (rs !== clean(conv(x.sub, sc))) bad2.push(sc + ' list: "' + rs + '"');
      }
      const extra = await page.locator('.list .row .sub').count();
      if (extra !== subs.length) bad2.push(sc + ': ' + extra + ' subtitles in the list, ' + subs.length + ' in the data');
    }
    check(tag + 'section subtitles (' + subs.length + ') under the title on the section screen and in the sections list', subs.length > 0 && !bad2.length, bad2.join('; '));
    await setPrefs(page, base, { script: 'gu', size: 2 });
  }

  // 6. a long pasted verse is matched on its first 12 words
  {
    await goto(page, base, '#/search', true);
    await page.waitForFunction(() => window.BOOK_KEYS, null, { timeout: 5000 });
    const verse = bodyLines[longest].map((l) => l.t).join(' ');
    const words = verse.split(/\s+/);
    const long = T.toRoman(words.slice(0, 60).join(' '), { capitalize: false });
    const first12 = long.split(/\s+/).slice(0, 12).join(' ');
    const r = await page.evaluate((a) => ({ long: window.YM_TEST.search(a[0]), short: window.YM_TEST.search(a[1]) }), [long, first12]);
    await page.fill('#q', long);
    await page.waitForFunction((qq) => window.YM_PERF.lastSearch && window.YM_PERF.lastSearch.q === qq, long);
    const perf = await page.evaluate(() => window.YM_PERF.lastSearch);
    const hl = await page.locator('#rlist .row').first().getAttribute('href');
    const kept = await page.inputValue('#q');
    check(tag + 'a pasted verse of ' + long.split(/\s+/).length + ' words is matched on its first 12 (same results, pada ' + uids[longest] + ' first, ' + perf.total.toFixed(1) + ' ms)',
      r.long.length > 0 && JSON.stringify(r.long) === JSON.stringify(r.short) && r.long[0] === uids[longest] && kept === long && decodeURIComponent(hl.split('?hl=')[1] || '').split(/\s+/).length <= 12,
      r.long.length + ' / ' + r.short.length + ' ' + hl);
    metrics[mode + '.pastedVerse_ms'] = +perf.total.toFixed(1);
  }

  // 7. wording: the first-lines tile names the letter the index begins with; About does not point at a file
  {
    const bad = [];
    for (const sc of ['gu', 'hi', 'en', 'ia']) {
      await setPrefs(page, base, { script: sc, size: 2 });
      await goto(page, base, '#/', true);
      const sub = await page.locator('.tile[href="#/first"] small').innerText();
      await hashTo(page, '#/first');
      const firstLetter = await page.locator('.letters a').first().innerText();
      if (!sub.startsWith(firstLetter)) bad.push(sc + ': tile "' + sub + '", index starts with "' + firstLetter + '"');
      await hashTo(page, '#/about');
      const about = await page.locator('main').innerText();
      if (about.includes('OFL.txt') || !about.includes('SIL Open Font License 1.1') || !about.includes('Noto Serif')) bad.push(sc + ': about fonts');
    }
    check(tag + 'first-lines tile starts with the index\'s first letter; About names Noto Serif and the OFL 1.1 without a file path', !bad.length, bad.join('; '));
    await setPrefs(page, base, { script: 'gu', size: 2 });
  }

  check(tag + 'no console errors or page errors', !log.errors.length, log.errors.slice(0, 3).join('; '));
  await ctx.close();
}

/* ---- the fourth rendering: English (IAST), DESIGN.md contract 4 "The English reader" ---------------------- */

// In a browser without the app bridge (WebKit as an iPhone): the share sheet and the clipboard, recorded.
const SHARE_RECORDER = `
  window.__shared = [];
  Object.defineProperty(navigator, 'share', { configurable: true, value: function (d) {
    window.__shared.push(d);
    if (d && typeof d.text === 'string') window.__lastText = d.text;
    return Promise.resolve();
  } });
  Object.defineProperty(navigator, 'canShare', { configurable: true, value: function () { return true; } });
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: function (t) { window.__lastText = t; window.__copied = t; return Promise.resolve(); } } });
`;
const UI_LANG = { gu: 'gu', hi: 'hi', en: 'en', ia: 'en' };
const TEXT_LANG = { gu: 'gu', hi: 'hi', en: 'en', ia: 'gu-Latn' };
const I18N_STRINGS = (() => { const sb = {}; new Function('self', fs.readFileSync(path.join(WEB, 'js', 'i18n.js'), 'utf8'))(sb); return sb.YMI18n.strings; })();
const isMarkChar = (c) => /[\u0300-\u036f]/.test(c || '');
const letters = (s) => bare(s).replace(/[^a-z0-9]/g, '');

// The rows of the first-lines index or of the rāga list, read from the page.
async function listRows(page) {
  return page.evaluate(() => [...document.querySelectorAll('main .list .row .fl')].map((e) => e.textContent.replace(/\u2060/g, '')));
}

// Mark checks on rows of search results: the highlight never separates a letter from its mark (the m of m̐), and it falls on
// the letters of the query (folded: ā = a, ś = s …). Rows of the loose pass (after its heading) are not checked.
async function resultMarks(page, n) {
  return page.evaluate((max) => {
    const out = [];
    for (const li of [...document.querySelectorAll('#rlist > li')].slice(0, max)) {
      // the headings of the groups (DESIGN.md "Redesign" 5); the loose pass ("similar spellings") is not checked
      if (li.classList.contains('sep') || li.getAttribute('data-g') === 'loose') break;
      if (li.classList.contains('gh-li')) continue;
      // the match is marked in the first line, or in the matched line under it
      const fl = li.querySelector('.ex') || li.querySelector('.fl');
      const ms = [...fl.querySelectorAll('mark')];
      out.push({ text: fl.textContent, marks: ms.map((m) => m.textContent), after: ms.map((m) => (m.nextSibling ? (m.nextSibling.textContent || '').charAt(0) : '')) });
    }
    return out;
  }, n);
}
function markFaults(rows, q) {
  const bad = [];
  const qw = q.split(/\s+/).map(letters).filter(Boolean);
  rows.forEach((r) => {
    if (!r.marks.length) { bad.push('no highlight in "' + r.text + '"'); return; }
    if (r.marks.some((m) => isMarkChar(m.charAt(0))) || r.after.some(isMarkChar)) bad.push('a mark split from its letter in "' + r.text + '"');
    const joined = letters(r.marks.join(''));
    const miss = qw.filter((w) => !joined.includes(w));
    if (miss.length) bad.push('highlight ' + JSON.stringify(r.marks) + ' lacks ' + miss.join(',') + ' in "' + r.text + '"');
  });
  return bad;
}

async function english(browserType, label, base, origin, opts) {
  const tag = '[' + label + ' English/IAST] ';
  const wk = !!opts.webkit;
  const ctxOpts = wk ? Object.assign({}, devices['iPhone 15']) : { viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true };
  const { ctx, page, log } = await newPage(browserType, { ctx: ctxOpts, bridge: !wk, origin });
  if (wk) await ctx.addInitScript(SHARE_RECORDER);
  const shots = !QUICK && wk;
  const name = (s) => (wk ? 'ios-' : 'phone-') + s;
  await goto(page, base, '');
  await useBookOf(page);
  await page.waitForFunction(() => window.BOOK_KEYS, null, { timeout: 8000 });
  const open = async (prefs, hash) => {
    await setPrefs(page, base, prefs);
    await goto(page, base, hash, true);
  };
  const L = bodyLines[mid];

  // 1. settings saved by earlier versions keep their meaning; the new id works; unknown ids fall back
  {
    const bad = [];
    const cases = [
      [{ script: 'en', second: 'hi', theme: 'sepia', size: 3, keepOn: true }, 'en', 'hi'],   // saved before IAST existed
      [{ script: 'hi', second: 'en', size: 2 }, 'hi', 'en'],
      [{ script: 'ia', second: 'gu', size: 2 }, 'ia', 'gu'],
      [{ script: 'gu', second: 'ia', size: 2 }, 'gu', 'ia'],
      [{ script: 'iast', second: 'English', size: 2 }, 'gu', ''],
      [{ script: 'ia', second: 'ia', size: 2 }, 'ia', '']
    ];
    for (const [p, sc, sec] of cases) {
      await open(p, '#/pad/' + encodeURIComponent(uids[mid]));
      const r = await page.evaluate(() => {
        const first = document.querySelector('#reader .pad-body [data-li]');
        const c = first.cloneNode(true);
        c.querySelectorAll('.ln2').forEach((x) => x.remove());
        const l2 = document.querySelector('#reader .ln2');
        return { body: document.body.className, html: document.documentElement.lang, art: document.querySelector('#reader .pad-body').getAttribute('lang'),
          first: c.textContent, n2: document.querySelectorAll('#reader .ln2').length, second: l2 ? l2.textContent : '', lang2: l2 ? l2.getAttribute('lang') : '',
          theme: document.documentElement.className };
      });
      const want = { body: 's-' + sc, html: UI_LANG[sc], art: TEXT_LANG[sc], first: clean(conv(L[0].t, sc)), n2: sec ? L.length : 0,
        second: sec ? clean(conv(L[0].t, sec, true)) : '', lang2: sec ? TEXT_LANG[sec] : '' };
      const got = { body: r.body, html: r.html, art: r.art, first: clean(r.first), n2: r.n2, second: clean(r.second), lang2: r.lang2 || '' };
      if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(JSON.stringify(p) + ' → ' + JSON.stringify(got) + ' ≠ ' + JSON.stringify(want));
      if (p.theme === 'sepia' && !/t-sepia/.test(r.theme)) bad.push('sepia lost');
    }
    check(tag + 'saved settings: "en" is still Hinglish, "ia" is IAST, as script and as second script; unknown ids fall back; lang: page "en", IAST text "gu-Latn"', !bad.length, bad.slice(0, 2).join(' | '));
  }

  // 2. the reader in IAST: heading, label, title, section, printed page, stanzas, prose, size, neighbours
  {
    const bad = [];
    const pis = [mid, withLabel, proseOnly, longest, 0].filter((x) => x >= 0);
    for (const size of [0, SIZE_MAX]) {
      for (const pi of pis) {
        await open({ script: 'ia', size }, '#/pad/' + encodeURIComponent(uids[pi]));
        const p = pads[pi];
        const r = await page.evaluate(() => {
          const q = (s) => { const e = document.querySelector(s); return e ? e.textContent : null; };
          const rd = document.getElementById('reader');
          return { h1: q('.pad-head h1'), lbl: q('.pad-head .lbl'), meta: q('.pad-head .meta'), bar: q('.bar .ttl span'), sub: q('.bar .ttl small'),
            lines: [...document.querySelectorAll('#reader .pad-body [data-li]')].map((e) => e.textContent), fs: parseFloat(getComputedStyle(rd).fontSize),
            rs: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--rs')), next: q('.pn .nx .f') };
        });
        const lab = 'pada ' + uids[pi] + ' size ' + size + ': ';
        if (p.heading && clean(r.h1) !== clean(conv(p.heading, 'ia'))) bad.push(lab + 'heading "' + r.h1 + '"');
        if (p.label && clean(r.lbl) !== clean(conv(p.label, 'ia'))) bad.push(lab + 'label "' + r.lbl + '"');
        if (p.page && !clean(r.meta).includes(I18N_STRINGS.en.pageRef.replace('{n}', p.page))) bad.push(lab + 'printed page "' + r.meta + '"');
        if (!r.bar.startsWith('Pada ')) bad.push(lab + 'bar "' + r.bar + '"');
        if (p.raga && clean(r.sub) !== clean(conv(p.raga, 'ia'))) bad.push(lab + 'rāga "' + r.sub + '"');
        const exp = bodyLines[pi].map((l) => clean(l.tr && l.tr.en ? l.tr.en : conv(l.t, 'ia')));
        const got = r.lines.map(clean);
        if (JSON.stringify(got) !== JSON.stringify(exp)) bad.push(lab + 'lines differ, first: ' + got.find((g, i) => g !== exp[i]));
        if (Math.abs(r.fs - r.rs * 0.93) > 0.05) bad.push(lab + 'size ' + r.fs + ' ≠ 0.93 × ' + r.rs);
        if (r.next !== null && /[\u0900-\u0aff]/.test(r.next)) bad.push(lab + 'next pada not in IAST: "' + r.next + '"');
      }
    }
    check(tag + 'reader in IAST: heading, label, rāga, printed page, every line exactly Translit.toIAST (notes in their own English), 0.93 of the reading size, at the smallest and largest size', !bad.length, bad.slice(0, 3).join(' | '));
  }

  // 3. lists: sections (with subtitles), rāgas, first lines with their order and letter index, favourites, recent
  {
    const bad = [];
    await open({ script: 'ia', size: 2 }, '#/sections');
    const secs = await page.evaluate(() => [...document.querySelectorAll('.list .row')].map((r) => ({ t: r.querySelector('.fl').textContent, s: r.querySelector('.sub') ? r.querySelector('.sub').textContent : '' })));
    (BOOK.sections || []).forEach((x, i) => {
      if (x.title && (!secs[i] || clean(secs[i].t) !== clean(conv(x.title, 'ia')))) bad.push('section ' + x.id + ' "' + (secs[i] && secs[i].t) + '"');
      if (x.sub && (!secs[i] || clean(secs[i].s) !== clean(conv(x.sub, 'ia')))) bad.push('section ' + x.id + ' subtitle');
    });
    const inv = (BOOK.meta.invocation || [])[0];
    await hashTo(page, '#/');
    if (inv && clean(await page.locator('.hero .inv').innerText()) !== clean(conv(inv, 'ia'))) bad.push('invocation');
    if (clean(await page.locator('.hero h1').innerText()) !== clean(nameOf(BOOK.meta.title, 'ia'))) bad.push('title');
    if (nameOf(BOOK.meta.title, 'ia') !== 'Śrī Vallabha Yaśogāna Mādhurī' || nameOf(BOOK.meta.title, 'en') !== 'Shri Vallabh Yashogaan Maadhuri') bad.push('the title in English letters is ' + nameOf(BOOK.meta.title, 'ia') + ' / ' + nameOf(BOOK.meta.title, 'en'));
    check(tag + 'sections, subtitles, invocation and title in IAST', !bad.length, bad.slice(0, 3).join(' | '));

    // order: the English alphabet with the marks folded (ā with a, ś with s, ṭ with t), plain before marked
    const sortedOk = async (rows) => page.evaluate((rs) => {
      const col = new Intl.Collator('en');
      const fold = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      const key = (s) => s.replace(/^[^A-Za-z0-9\u00c0-\u024f\u1e00-\u1eff]+/, '');
      const out = [];
      for (let i = 1; i < rs.length; i++) {
        const a = key(rs[i - 1]);
        const b = key(rs[i]);
        const c = col.compare(fold(a), fold(b)) || col.compare(a, b);
        if (c > 0) out.push('"' + rs[i - 1] + '" before "' + rs[i] + '"');
      }
      return out;
    }, rows);
    await hashTo(page, '#/first');
    const rows = await listRows(page);
    const idx = await page.locator('.letters a').allInnerTexts();
    const groups = await page.evaluate(() => [...document.querySelectorAll('h2.grp')].map((h) => ({ k: h.textContent, rows: [...h.nextElementSibling.querySelectorAll('.row .fl')].map((e) => e.textContent.replace(/\u2060/g, '')) })));
    const bad2 = await sortedOk(rows);
    const lead = (s) => bare(s.replace(/^[^A-Za-z0-9\u00c0-\u024f\u1e00-\u1eff]+/, '')).charAt(0).toUpperCase();
    groups.forEach((g) => { g.rows.forEach((r) => { if (lead(r) !== g.k) bad2.push('"' + r + '" under ' + g.k); }); });
    const expIdx = [...new Set(rows.map(lead))];
    if (JSON.stringify(idx) !== JSON.stringify(expIdx)) bad2.push('index ' + idx.join('') + ' ≠ ' + expIdx.join(''));
    if (rows.length !== pads.length) bad2.push(rows.length + ' rows');
    const marked = rows.filter((r) => /^[^a-z]/.test(r.replace(/^[^A-Za-z0-9\u00c0-\u024f\u1e00-\u1eff]+/, '')));
    const sGroup = groups.find((g) => g.k === 'S');
    const sHasBoth = sGroup && sGroup.rows.some((r) => /^ś/.test(r)) && sGroup.rows.some((r) => /^s/.test(r));
    check(tag + 'first lines in IAST: ' + rows.length + ' rows in English alphabetical order with the marks folded, index ' + idx.join(' ') + ' (' + marked.length + ' lines start with a marked letter, filed under its plain letter: śrī under S)',
      !bad2.length && sHasBoth !== false, bad2.slice(0, 3).join(' | '));
    if (shots) {
      await page.evaluate(() => window.scrollTo(0, 0));
      await shot(page, name('first-ia-light'));
      const sg = groups.findIndex((g) => g.k === 'S');
      if (sg >= 0) {
        await page.click('.letters a[data-to="g' + sg + '"]');
        await shot(page, name('first-ia-s-light'));
      }
    }
    await hashTo(page, '#/ragas');
    const rg = await listRows(page);
    const named = rg.filter((x) => x !== I18N_STRINGS.en.noRaga);
    const bad3 = await sortedOk(named.map((x) => x.toLowerCase()));
    if (named.length !== ragaNames.length) bad3.push(named.length + ' rāgas');
    check(tag + 'rāgas in IAST, in the same folded order', !bad3.length, bad3.slice(0, 3).join(' | '));

    // favourites and recent show IAST rows
    await page.evaluate((u) => { localStorage.setItem('ym.favs.v1', JSON.stringify(u)); localStorage.setItem('ym.recent.v1', JSON.stringify(u)); }, [uids[mid], uids[0]]);
    const bad4 = [];
    for (const h of ['#/favs', '#/recent']) {
      await goto(page, base, h, true);
      const fl = (await listRows(page)).map(clean);
      const want = [mid, 0].map((pi) => clean(conv(pads[pi].first || firstLine(pi), 'ia')));
      if (JSON.stringify(fl.map((x) => x.slice(0, 12))) !== JSON.stringify(want.map((x) => x.slice(0, 12)))) bad4.push(h + ': ' + fl.join(' / '));
    }
    check(tag + 'favourites and recently read list their padas in IAST', !bad4.length, bad4.join(' | '));
  }

  // 4. search: IAST typed with its marks and without them finds the pada; the highlight falls on the right letters
  {
    const step = Math.max(1, Math.floor(pads.length / 30));
    const bad = [];
    let firstWith = 0;
    let firstBare = 0;
    let n = 0;
    for (let pi = 0; pi < pads.length; pi += step) {
      const w = clean(conv(firstLine(pi), 'ia')).split(' ').filter((x) => /[a-zāīūṛṃḥṅñṭḍṇśṣḷ]/.test(x)).slice(0, 3).join(' ');
      if (!w) continue;
      n++;
      const r = await page.evaluate((qs) => qs.map((q) => window.YM_TEST.search(q)), [w, bare(w)]);
      if (!r[0].includes(uids[pi])) bad.push('"' + w + '" misses pada ' + uids[pi]);
      if (!r[1].includes(uids[pi])) bad.push('"' + bare(w) + '" misses pada ' + uids[pi]);
      if (r[0][0] === uids[pi]) firstWith++;
      if (r[1][0] === uids[pi]) firstBare++;
    }
    // the habits of typing IAST without marks: ṃ as m at the end of a word and inside it, ā as a, ś as s, ṭ as t
    const habit = [];
    for (let pi = 0; pi < pads.length && habit.length < 6; pi++) {
      for (const l of bodyLines[pi]) {
        const word = conv(l.t, 'ia').split(/\s+/).find((x) => /[iīuūeo]ṃ$/.test(x) && x.length > 3);
        if (word && !habit.some((h) => h[0] === bare(word))) { habit.push([bare(word), pi]); break; }
      }
    }
    for (const [q, pi] of habit) {
      const r = await page.evaluate((qq) => window.YM_TEST.search(qq), q);
      if (!r.includes(uids[pi])) bad.push('"' + q + '" (a final ṃ typed m) misses pada ' + uids[pi]);
    }
    check(tag + 'search: the first three words of ' + n + ' first lines in IAST find their pada with the marks (' + firstWith + ' first) and without them (' + firstBare + ' first); final ṃ typed m: ' + habit.map((h) => h[0]).join(', '),
      !bad.length, bad.slice(0, 4).join(' | '));

    // highlights on screen, IAST with and without marks
    const bad2 = [];
    const queries = [clean(conv(firstLine(0), 'ia')).split(' ').slice(0, 3).join(' '), 'śrī vallabha', 'sri vallabha', clean(conv(firstLine(mid), 'ia')).split(' ').slice(1, 3).join(' ')];
    queries.push(bare(queries[3]));
    const cand = bodyLines.findIndex((ls) => ls.some((l) => /m\u0310/.test(conv(l.t, 'ia'))));
    if (cand >= 0) {
      const ln = bodyLines[cand].find((l) => /m\u0310/.test(conv(l.t, 'ia')));
      queries.push(conv(ln.t, 'ia').split(/\s+/).find((x) => /m\u0310/.test(x)).replace(/[^a-zāīūṛṃḥṅñṭḍṇśṣḷü\u0310]/g, ''));
    }
    await open({ script: 'ia', size: 2 }, '#/search');
    await page.waitForFunction(() => window.BOOK_KEYS, null, { timeout: 8000 });
    for (const q of queries) {
      await runQuery(page, q);
      const rows = await resultMarks(page, 40);
      if (!rows.length) bad2.push('"' + q + '": no rows');
      bad2.push(...markFaults(rows, q).map((x) => '"' + q + '": ' + x));
    }
    if (shots) await shot(page, name('search-ia-light'));
    check(tag + 'search highlights in IAST rows (' + queries.join(' · ') + '): on the query\'s letters, never splitting a letter from its mark', !bad2.length, bad2.slice(0, 3).join(' | '));

    // the reader opened from a result: highlight in IAST, and in the second script under it
    const bad3 = [];
    await open({ script: 'ia', second: 'gu', size: 2 }, '#/search?q=' + encodeURIComponent('sri vallabha'));
    await page.waitForSelector('#rlist .row');
    await page.locator('#rlist .row').first().click();
    await page.waitForSelector('#reader mark');
    const rm = await page.evaluate(() => ({ main: [...document.querySelectorAll('#reader .pad-body [data-li] > mark, #reader .ln > mark, #reader .cl > mark')].map((m) => [m.textContent, m.nextSibling ? (m.nextSibling.textContent || '').charAt(0) : '']),
      second: document.querySelectorAll('#reader .ln2 mark').length }));
    if (!rm.main.length) bad3.push('no highlight');
    rm.main.forEach(([m, a]) => { if (letters(m) !== 'srivallabha' && !letters(m).includes('srivallabha') && !/^(sri|vallabha)/.test(letters(m))) bad3.push('mark "' + m + '"'); if (isMarkChar(a) || isMarkChar(m.charAt(0))) bad3.push('split "' + m + '"'); });
    if (!rm.second) bad3.push('no highlight in the Gujarati under it');
    check(tag + 'a result opens the reader with the IAST highlighted, and the Gujarati line under it too', !bad3.length, bad3.slice(0, 3).join(' | '));
  }

  // 5. share text, copy, report a mistake in IAST
  {
    const bad = [];
    const pi = withLabel >= 0 ? withLabel : mid;
    await open({ script: 'ia', size: 2 }, '#/pad/' + encodeURIComponent(uids[pi]));
    await page.click('.r-actions [data-act="share-text"]');
    await page.waitForFunction(() => window.__lastText, null, { timeout: 3000 });
    const txt = await page.evaluate(() => { const t = window.__lastText; window.__lastText = null; return t; });
    const p = pads[pi];
    const lines = txt.split('\n');
    if (p.label && lines[0] !== conv(p.label, 'ia')) bad.push('label "' + lines[0] + '"');
    if (!lines.includes(padHeadingOf(pi, 'ia'))) bad.push('heading');
    bodyLines[pi].filter((l) => !(l.k === 'n' && l.tr)).forEach((l) => { if (!lines.some((x) => x.trim() === conv(l.t, 'ia'))) bad.push('line "' + conv(l.t, 'ia') + '"'); });
    if (!lines[lines.length - 1].includes(nameOf(BOOK.meta.title, 'ia')) || !lines[lines.length - 1].includes('Pada ' + conv(String(p.no || p.id), 'ia'))) bad.push('closing "' + lines[lines.length - 1] + '"');
    if (/[\u0900-\u0aff]/.test(txt)) bad.push('Indic letters in the text');
    fs.writeFileSync(path.join(OUT, 'share-text-ia-' + label.replace(/\W+/g, '-') + '.txt'), txt);
    await page.click('[data-act="share"]');
    await page.click('.sheet [data-act="copy"]');
    await page.waitForFunction(() => window.__lastText, null, { timeout: 3000 });
    const cp = await page.evaluate(() => { const t = window.__lastText; window.__lastText = null; return t; });
    if (cp !== txt) bad.push('copied text differs from the shared text');
    await page.click('.r-actions [data-act="report"]');
    await page.locator('.sheet [data-act="pick-line"]').nth(2).click();
    const picked = clean(await page.locator('.sheet [data-act="pick-line"]').nth(2).innerText());
    await page.fill('#note', 'IAST note');
    await page.click('[data-act="report-send"]');
    await page.waitForFunction(() => window.__lastText, null, { timeout: 3000 });
    const rep = await page.evaluate(() => window.__lastText);
    const ln = bodyLines[pi][1];
    if (picked !== clean(conv(ln.t, 'ia'))) bad.push('report offers "' + picked + '"');
    if (!rep.includes(ln.t) || !rep.includes(conv(ln.t, 'ia')) || !rep.includes('IAST note') || !rep.includes('Pada ')) bad.push('report "' + rep.split('\n').slice(0, 4).join(' / ') + '"');
    check(tag + 'share as text and copy: label, heading, every line exactly in IAST, closing line naming the book; report a mistake: the printed Gujarati and the IAST line', !bad.length, bad.slice(0, 3).join(' | '));
  }

  // 6. the share card in IAST, three styles: only the bundled Latin font, and no mark cut off or touching a row
  {
    const bad = [];
    let cards = 0;
    let rowsN = 0;
    for (const [pi, style] of [[mid, 'pothi'], [mid, 'maroon'], [mid, 'plain'], [withLabel >= 0 ? withLabel : 0, 'pothi'], [longest, 'plain']]) {
      await open({ script: 'ia', size: 2, cardStyle: style }, '#/pad/' + encodeURIComponent(uids[pi]));
      await page.evaluate(() => { window.YM_LAST_CARD = null; });
      await page.click('.r-actions [data-act="share-image"]');
      await page.waitForFunction(() => window.YM_LAST_CARD && document.getElementById('cardimg'), null, { timeout: 20000 });
      const r = await page.evaluate(() => {
        const res = window.YM_LAST_CARD;
        const out = { faults: [], rows: 0, cards: res.cards.length, fam: '' };
        const ctx = document.createElement('canvas').getContext('2d');
        res.cards.forEach((c, ci) => {
          const ink = [];
          c.rows.forEach((row) => {
            out.rows++;
            ctx.font = row.font;
            const m = ctx.measureText(row.text);
            const fam = row.font.replace(/^.*?px\s*/, '');
            out.fam = fam;
            if (!/^"?YM Latin"?,/.test(fam)) out.faults.push('font ' + row.font);   // WebKit gives the families unquoted
            ctx.font = row.weight + ' ' + row.size + 'px "YM Latin", monospace';
            const w2 = ctx.measureText(row.text).width;
            if (Math.abs(w2 - m.width) > 0.01) out.faults.push('card ' + ci + ': fallback in "' + row.text + '" (' + m.width + ' / ' + w2 + ')');
            ink.push({ text: row.text, top: row.y - m.actualBoundingBoxAscent, bottom: row.y + m.actualBoundingBoxDescent });
          });
          ink.sort((a, b) => a.top - b.top);
          ink.forEach((x, i) => {
            if (x.top < 60 || x.bottom > c.height - 60) out.faults.push('card ' + ci + ': "' + x.text + '" outside the frame');
            if (i && x.top < ink[i - 1].bottom) out.faults.push('card ' + ci + ': "' + ink[i - 1].text + '" and "' + x.text + '" touch (' + ink[i - 1].bottom.toFixed(1) + ' > ' + x.top.toFixed(1) + ')');
          });
        });
        return out;
      });
      cards += r.cards;
      rowsN += r.rows;
      bad.push(...r.faults.map((f) => uids[pi] + ' ' + style + ': ' + f));
      if (!wk || pi === mid) {
        const urls = await page.evaluate(() => window.YM_LAST_CARD.cards.slice(0, 2).map((c) => c.canvas.toDataURL('image/png')));
        urls.forEach((u, i) => fs.writeFileSync(path.join(SCREENS, 'cards', 'card-ia-' + (wk ? 'webkit-' : '') + uids[pi] + '-' + style + '-' + (i + 1) + '.png'), Buffer.from(u.split(',')[1], 'base64')));
      }
      if (shots && pi === mid && style === 'pothi') await shot(page, name('image-sheet-ia-light'));
      await page.evaluate(() => window.onAndroidBack());
    }
    check(tag + 'share card in IAST, three styles (' + cards + ' cards, ' + rowsN + ' rows): every row in the bundled Latin font with nothing from another font, inside the frame, no row\'s marks touching the next', !bad.length, bad.slice(0, 3).join(' | '));
  }

  // 7. every IAST text of the book is drawn by the bundled Latin font, Regular and Bold: on the page (the app's own
  //    font stack for IAST) and on the card (its canvas font), nothing falls back to another font or to a box
  {
    const B = require(path.join(WEB, 'build.js'));
    const texts = [...new Set(B.bookTexts().map((x) => T.toIAST(x)))];
    const cardFam = '"YM Latin", "YM Gujarati", "YM Devanagari"';
    const r = await page.evaluate(async ([ts, cardFamily]) => {
      const sample = ts.join(' ').slice(0, 4000);
      await document.fonts.load('400 20px "YM Latin"', sample);
      await document.fonts.load('700 20px "YM Latin"', sample);
      const bad = [];
      const make = (weight, family, cls) => {
        const d = document.createElement('div');
        d.setAttribute('aria-hidden', 'true');
        if (cls) d.className = cls;
        d.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden;white-space:pre;font-size:20px;line-height:1;font-weight:' + weight + ';' + (family ? 'font-family:' + family + ';' : '');
        ts.forEach((t) => { const s = document.createElement('span'); s.textContent = t; d.appendChild(s); d.appendChild(document.createElement('br')); });
        document.body.appendChild(d);
        return d;
      };
      let spans = 0;
      for (const w of [400, 700]) {
        const app = make(w, '', 's-ia');
        const mono = make(w, '"YM Latin", monospace');
        const serif = make(w, '"YM Latin", serif');
        const a = app.querySelectorAll('span');
        const b = mono.querySelectorAll('span');
        const c = serif.querySelectorAll('span');
        for (let i = 0; i < a.length; i++) {
          spans++;
          const wa = a[i].getBoundingClientRect().width;
          const wb = b[i].getBoundingClientRect().width;
          const wc = c[i].getBoundingClientRect().width;
          if (Math.abs(wa - wb) > 0.02 || Math.abs(wb - wc) > 0.02) bad.push('page ' + w + ': "' + ts[i] + '" ' + [wa, wb, wc].map((x) => x.toFixed(2)).join('/'));
        }
        [app, mono, serif].forEach((d) => d.remove());
      }
      const ctx = document.createElement('canvas').getContext('2d');
      let drawn = 0;
      for (const w of [400, 700]) {
        for (const t of ts) {
          drawn++;
          ctx.font = w + ' 44px ' + cardFamily;
          const x = ctx.measureText(t).width;
          ctx.font = w + ' 44px "YM Latin", monospace';
          const y = ctx.measureText(t).width;
          if (Math.abs(x - y) > 0.01) bad.push('card ' + w + ': "' + t + '" ' + x + ' / ' + y);
        }
      }
      // no character of the set draws as the box of a character no font has (U+E000)
      const chars = [...new Set(ts.join(''))].filter((ch) => ch.trim());
      for (const w of [400, 700]) {
        for (const fam of ['"YM Latin", monospace', '"YM Latin", serif']) {
          ctx.font = w + ' 44px ' + fam;
          const box = ctx.measureText('\ue000').width;
          const boxM = ctx.measureText('m\ue000').width;
          chars.forEach((ch) => {
            const comb = /[\u0300-\u036f]/.test(ch);
            const wd = ctx.measureText(comb ? 'm' + ch : ch).width;
            if (comb ? Math.abs(wd - boxM) < 0.01 : (wd <= 0 || Math.abs(wd - box) < 0.01)) bad.push('box ' + w + ' ' + fam + ': U+' + ch.charCodeAt(0).toString(16));
          });
        }
      }
      return { bad, spans, drawn, chars: chars.length };
    }, [texts, cardFam]);
    check(tag + 'font: ' + texts.length + ' IAST texts of the book (every line, heading, rāga, title; ' + r.chars + ' characters) drawn in YM Latin Regular and Bold on the page (' + r.spans + ' spans) and on the card canvas (' + r.drawn + '): no fallback, no missing-glyph box',
      !r.bad.length, r.bad.slice(0, 3).join(' | '));
  }

  // 8. the four-way switch and the line under it: at 320 px and every width up to 600, at every text size
  {
    const faults = [];
    const notes = [];
    let sheets = 0;
    const widths = QUICK ? [320, 390, 480] : [320, 360, 375, 390, 412, 430, 480, 600];
    const sizes = QUICK ? [0, 2, SIZE_MAX] : [0, 2, 3, 4, SIZE_MAX];
    for (const w of widths) {
      await page.setViewportSize({ width: w, height: w <= 375 ? 640 : 860 });
      for (const size of sizes) {
        await open({ script: 'gu', size }, '#/pad/' + encodeURIComponent(uids[mid]));
        for (const sc of ['gu', 'hi', 'en', 'ia']) {
          if (!(await page.locator('.page.settings').count())) await openSettings(page);
          await page.click('.settings [data-act="set-script"][data-v="' + sc + '"]');
          await page.waitForTimeout(30);
          const lab = w + ' px size ' + size + ' ' + sc + ' ';
          faults.push(...(await layoutFaults(page, lab + 'settings')));
          const geo = await page.evaluate(() => [...document.querySelectorAll('.settings .seg.s4')].map((g) => {
            const bs = [...g.children].map((b) => b.getBoundingClientRect());
            const tops = [...new Set(bs.map((b) => Math.round(b.top)))];
            const cut = [...g.children].filter((b) => b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1).map((b) => b.textContent);
            return { n: bs.length, rows: tops.length, cut, lang: [...g.children].map((b) => b.getAttribute('lang') || '').join(',') };
          }));
          geo.forEach((g, gi) => {
            if (g.n !== 4 || !(g.rows === 1 || g.rows === 2) || g.cut.length) faults.push(lab + 'switch ' + gi + ': ' + JSON.stringify(g));
          });
          const note = await page.evaluate(() => { const e = document.getElementById('scriptnote'); return e ? e.textContent : ''; });
          const wantNote = sc === 'ia' ? I18N_STRINGS.en.scriptNoteIa : (sc === 'en' ? I18N_STRINGS.en.scriptNoteEn : '');
          if (note !== wantNote) notes.push(lab + 'note "' + note + '"');
          sheets++;
          if (shots && size === SIZE_MAX && w === 320 && sc === 'ia') await shot(page, name('settings-ia-320-size5'));
          if (shots && size === 2 && w === 320 && sc === 'gu') await shot(page, name('settings-gu-320'));
        }
        await page.evaluate(() => window.onAndroidBack());
      }
    }
    // the line under the second-script switch, in Gujarati and Hindi
    for (const [sc, sec, key] of [['gu', 'ia', 'scriptNoteIa'], ['gu', 'en', 'scriptNoteEn'], ['hi', 'ia', 'scriptNoteIa'], ['hi', 'en', 'scriptNoteEn']]) {
      await open({ script: sc, second: sec, size: 2 }, '#/pad/' + encodeURIComponent(uids[mid]));
      await openSettings(page);
      const note = await page.evaluate(() => { const e = document.getElementById('secondnote'); return e ? e.textContent : ''; });
      if (note !== I18N_STRINGS[sc][key]) notes.push(sc + ' + ' + sec + ': second note "' + note + '"');
      await page.evaluate(() => window.onAndroidBack());
    }
    await page.setViewportSize(ctxOpts.viewport);
    check(tag + 'script switch ગુજરાતી · हिन्दी · Hinglish · English and the second-script switch: four choices, whole, in one row or two, at ' + widths.join('/') + ' px and sizes ' + sizes.join('/') + ' (' + sheets + ' sheets): no layout fault',
      !faults.length, faults.slice(0, 3).join(' | '));
    check(tag + 'the line under the switch: IAST and Hinglish explained, not a translation (English; Gujarati and Hindi under the second-script switch)', !notes.length, notes.slice(0, 3).join(' | '));
  }

  // 9. About: the four renderings in each interface language; the edition line and notes in their own English
  {
    const bad = [];
    for (const sc of ['gu', 'hi', 'en', 'ia']) {
      await open({ script: sc, size: 2 }, '#/about');
      const txt = await page.locator('main').innerText();
      const S = I18N_STRINGS[UI_LANG[sc]];
      if (!txt.includes(S.aboutScriptsTitle) || !txt.includes(S.aboutScripts)) bad.push(sc + ': renderings');
      if (!['Hinglish', 'English', 'IAST'].every((x) => S.aboutScripts.includes(x))) bad.push(sc + ': the text does not name all four');
      if (UI_LANG[sc] === 'en') {
        if (!txt.includes(BOOK.meta.edition_en)) bad.push(sc + ': edition line');
        (BOOK.meta.editionNotes || []).forEach((nn) => { if (nn.en && !txt.includes(nn.en)) bad.push(sc + ': edition note'); });
      }
      if ((sc === 'ia' || sc === 'en') && !(txt.includes(nameOf(BOOK.meta.editor, sc)) && txt.includes(nameOf(BOOK.meta.publisher, sc)) && txt.includes(nameOf(BOOK.meta.title, sc)))) bad.push(sc + ': title, editor or publisher');
    }
    check(tag + 'About explains the four renderings in Gujarati, Hindi and English; for IAST the edition line and the notes are their own English wording', !bad.length, bad.join(' | '));
  }

  // 10. screenshots to look at: a pada in IAST with Gujarati under it and the other way round, light and dark
  if (shots) {
    const pi = withLabel >= 0 ? withLabel : mid;
    for (const theme of ['light', 'dark']) {
      for (const [sc, sec] of [['ia', 'gu'], ['gu', 'ia'], ['ia', '']]) {
        await open({ script: sc, second: sec, size: 2, theme, themeChosen: true }, '#/pad/' + encodeURIComponent(uids[pi]));
        await shot(page, name('pad-' + sc + (sec ? '-second-' + sec : '') + '-' + theme));
      }
    }
    await open({ script: 'ia', size: 2, theme: 'light', themeChosen: true }, '#/');
    await shot(page, name('home-ia-light'));
  }
  // (WebKit reports Playwright's own screenshot stylesheet as refused by the page's CSP; test/site.js ignores it too)
  const errs = log.errors.filter((x) => !/^console: Refused to apply a stylesheet/.test(x));
  check(tag + 'no console errors or page errors', !errs.length, errs.slice(0, 3).join('; '));
  check(tag + 'no request left the page', !log.offsite.length, log.offsite.slice(0, 3).join('; '));
  await ctx.close();
}
/* ---- the English reader: first launch, the guide to the English letters (DESIGN.md contract 4) ----------- */

const GUIDE = JSON.parse(fs.readFileSync(path.join(ROOT, 'lib', 'roman-guide.json'), 'utf8'));
const SCRIPT_LABEL = { gu: 'ગુજરાતી', hi: 'हिन्दी', en: 'Hinglish', ia: 'English' };
// The order of the welcome sheet's buttons for a device language: its own first; English first and Hinglish second
// on any other device.
const WELCOME_ORDER = { gu: ['gu', 'hi', 'ia', 'en'], hi: ['hi', 'gu', 'ia', 'en'], ia: ['ia', 'en', 'gu', 'hi'] };
// The first line of the first pada as the app takes it (js/app.js firstLineOf: the printed index line, else the
// first line of the text without its closing daṇḍa and number).
function firstLineOfFirst() {
  if (pads[0].first) return pads[0].first;
  return firstLine(0).replace(/\s*[।॥][\s।॥૦-૯]*$/, '');
}
const languagesInit = (list) => `Object.defineProperty(Navigator.prototype, 'languages', { configurable: true, get: function () { return ${JSON.stringify(list)}; } });
Object.defineProperty(Navigator.prototype, 'language', { configurable: true, get: function () { return ${JSON.stringify(list[0])}; } });`;

// What the welcome sheet shows, read from the page.
async function welcomeState(page) {
  return page.evaluate(() => {
    const sh = document.querySelector('.sheet.welcome');
    let store = {};
    try { store = { prefs: localStorage.getItem('ym.prefs.v1'), welcome: localStorage.getItem('ym.welcome.v1') }; } catch (e) { store = {}; }
    return {
      open: !!sh,
      body: document.body.className,
      lang: document.documentElement.lang,
      title: sh ? sh.querySelector('.sh h2').textContent : '',
      buttons: sh ? [...sh.querySelectorAll('[data-act="welcome"]')].map((b) => ({
        v: b.getAttribute('data-v'), label: b.getAttribute('aria-label'), pressed: b.getAttribute('aria-pressed'), mine: b.classList.contains('mine'),
        name: b.querySelector('.wn').textContent, tag: b.querySelector('.wtag') ? b.querySelector('.wtag').textContent : '',
        sample: (b.querySelector('.ws') || { textContent: '' }).textContent.replace(/⁠/g, ''),
        sampleLang: b.querySelector('.ws') ? b.querySelector('.ws').getAttribute('lang') : '',
        h: Math.round(b.getBoundingClientRect().height)
      })) : [],
      invite: !!document.getElementById('invite'),
      store
    };
  });
}

async function welcome(browserType, label, base, origin, opts) {
  const tag = '[' + label + ' first launch] ';
  const wk = !!opts.webkit;
  const device = wk ? devices['iPhone 15'] : { viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true };
  const name = (s) => (wk ? 'ios-' : 'phone-') + s;
  const fl = firstLineOfFirst();
  // the device's script for a list of languages, as the contract says: the first entry that is gu or hi decides
  const expectFor = (list) => {
    for (const l of list) { if (/^gu([-_]|$)/i.test(l)) return 'gu'; if (/^hi([-_]|$)/i.test(l)) return 'hi'; }
    return 'ia';
  };
  const fresh = async (list, extra) => {
    const P = await newPage(browserType, { ctx: Object.assign({}, device, { locale: list[0] }, extra && extra.ctx), bridge: !wk, origin, firstRun: true });
    await P.ctx.addInitScript(languagesInit(list));
    if (extra && extra.init) await P.ctx.addInitScript(extra.init);
    return P;
  };
  const errors = [];

  // 1. a device in English (England), Gujarati, Hindi and French: the page in the device's rendering, the sheet
  //    with four large buttons in the right order, the device's own first and marked, each with its name and the
  //    first line of the first pada in that rendering; one tap chooses, closes, and is kept
  const cases = [
    [['en-GB'], 'en'],     // choose Hinglish on an English device
    [['gu-IN'], 'ia'],     // choose English on a Gujarati device
    [['hi-IN'], 'hi'],     // keep the device's own
    [['fr-FR'], 'gu'],     // choose Gujarati on a French device
    [['en-GB', 'gu-IN'], 'gu']
  ];
  for (const [list, choose] of cases) {
    const want = expectFor(list);
    const P = await fresh(list);
    const { page } = P;
    await goto(page, base, '');
    await page.waitForSelector('.sheet.welcome');
    const st = await welcomeState(page);
    const bad = [];
    if (!st.body.includes('s-' + want)) bad.push('page rendered as ' + st.body + ', not s-' + want);
    if (st.lang !== UI_LANG[want]) bad.push('html lang ' + st.lang);
    if (st.title !== I18N_STRINGS[UI_LANG[want]].welcomeTitle) bad.push('title "' + st.title + '"');
    const order = st.buttons.map((b) => b.v);
    if (JSON.stringify(order) !== JSON.stringify(WELCOME_ORDER[want])) bad.push('order ' + order.join(','));
    st.buttons.forEach((b, i) => {
      if (b.name !== SCRIPT_LABEL[b.v] || b.label !== SCRIPT_LABEL[b.v]) bad.push(b.v + ': name "' + b.name + '" label "' + b.label + '"');
      const mine = b.v === want;
      if (mine !== b.mine || String(mine) !== b.pressed || (mine ? b.tag !== I18N_STRINGS[UI_LANG[want]].welcomeDevice : b.tag !== '')) bad.push(b.v + ': mark ' + JSON.stringify([b.mine, b.pressed, b.tag]));
      if (mine && i !== 0) bad.push('the device\'s own is not first');
      const exp = conv(fl, b.v);
      if (clean(b.sample) !== clean(exp)) bad.push(b.v + ': sample "' + b.sample + '" ≠ "' + exp + '"');
      if (b.sampleLang !== TEXT_LANG[b.v]) bad.push(b.v + ': sample lang ' + b.sampleLang);
      if (b.h < 88) bad.push(b.v + ': button only ' + b.h + ' px high');
    });
    if (want === 'ia' && (order[0] !== 'ia' || order[1] !== 'en')) bad.push('English device: English then Hinglish');
    if (!st.buttons.length || clean(st.buttons.find((b) => b.v === 'ia').sample) !== clean(T.toIAST(fl))) bad.push('the English sample is not Translit.toIAST of the first line');
    check(tag + list.join(',') + ': the page in ' + SCRIPT_LABEL[want] + '; four buttons ' + order.map((v) => SCRIPT_LABEL[v]).join(' · ') + ', the device\'s own first and marked, each with the first line of pada 1 from the library', !bad.length, bad.join(' | '));
    if (!QUICK && list.length === 1) await shot(page, name('welcome-' + list[0]));
    await page.click('.sheet [data-act="welcome"][data-v="' + choose + '"]');
    await page.waitForFunction(() => !document.querySelector('.sheet'));
    const after = await welcomeState(page);
    const saved = JSON.parse(after.store.prefs || '{}');
    const w = JSON.parse(after.store.welcome || '{}');
    const ok1 = after.body.includes('s-' + choose) && saved.script === choose && w.done === true &&
      (await page.locator('.hero h1').innerText()) === nameOf(BOOK.meta.title, choose);
    await goto(page, base, '#/pad/' + encodeURIComponent(uids[mid]), true);
    const again = await welcomeState(page);
    const line = await page.evaluate(() => document.querySelector('#reader .pad-body [data-li]').textContent.replace(/⁠/g, ''));
    const ok2 = !again.open && again.body.includes('s-' + choose) && clean(line).startsWith(clean(conv(bodyLines[mid][0].t, choose)).slice(0, 12));
    check(tag + list.join(',') + ': one tap on ' + SCRIPT_LABEL[choose] + ' chooses it, closes the sheet, is saved, and the sheet never comes back', ok1 && ok2,
      JSON.stringify({ body: after.body, saved, w, again: again.open, line: line.slice(0, 30) }));
    errors.push(...P.log.errors.filter((x) => !/Refused to apply a stylesheet/.test(x)), ...P.log.offsite);
    await P.ctx.close();
  }

  // 2. closing it without a choice (the close button, the back gesture) keeps the device's rendering, and it is not
  //    shown again; the back gesture of the apps closes it first
  {
    const P = await fresh(['fr-FR']);
    const { page } = P;
    await goto(page, base, '');
    await page.waitForSelector('.sheet.welcome');
    let backOk = true;
    if (!wk) {
      const canBack = await page.evaluate(() => window.__calls.filter((c) => c.fn === 'setCanGoBack').map((c) => c.args[0]).pop());
      const consumed = await page.evaluate(() => window.onAndroidBack());
      backOk = canBack === true && consumed === true;
    } else {
      await closeSheet(page);
    }
    await page.waitForFunction(() => !document.querySelector('.sheet'));
    const st = await welcomeState(page);
    await goto(page, base, '', true);
    const st2 = await welcomeState(page);
    check(tag + (wk ? 'the close button' : 'the back gesture') + ' closes the sheet, keeps English (the device\'s rendering), and it is not shown again',
      backOk && JSON.parse(st.store.prefs || '{}').script === 'ia' && !st2.open && st2.body.includes('s-ia'), JSON.stringify({ backOk, st: st.store, again: st2.open }));
    errors.push(...P.log.errors.filter((x) => !/Refused to apply a stylesheet/.test(x)));
    await P.ctx.close();
  }

  // 2b. the Home Screen app on an iPhone (navigator.standalone): the same welcome
  if (wk) {
    const P = await fresh(['en-GB'], { init: "Object.defineProperty(Navigator.prototype, 'standalone', { configurable: true, get: function () { return true; } });" });
    const { page } = P;
    await goto(page, base, '');
    await page.waitForSelector('.sheet.welcome');
    const st = await welcomeState(page);
    await page.click('.sheet [data-act="welcome"][data-v="ia"]');
    await page.waitForFunction(() => !document.querySelector('.sheet'));
    check(tag + 'from the Home Screen (standalone): the same welcome, English first; one tap closes it', st.open && st.buttons[0].v === 'ia' && st.body.includes('s-ia'), JSON.stringify(st.buttons.map((x) => x.v)));
    await P.ctx.close();
  }

  // 3. not shown to someone with saved settings: prefs; a reader of an earlier version with only favourites, recents
  //    and a last pada (Gujarati, the old default); shown again if the app was closed while it was open
  {
    const bad = [];
    const P = await fresh(['en-GB']);
    const { page } = P;
    await page.goto(base);
    await page.waitForSelector('.sheet.welcome');
    const variants = [
      ['saved settings (Hindi)', { 'ym.prefs.v1': { script: 'hi', size: 2 } }, false, 'hi'],
      ['saved settings without a script', { 'ym.prefs.v1': { size: 3 } }, false, 'gu'],
      ['an earlier version\'s reader (recents, last pada, favourites)', { 'ym.recent.v1': [uids[0]], 'ym.last.v1': { uid: uids[0], y: 0 }, 'ym.favs.v1': [uids[0]] }, false, 'gu'],
      ['the app closed while the welcome was open', { 'ym.welcome.v1': { done: false }, 'ym.recent.v1': [uids[0]] }, true, 'ia']
    ];
    for (const [what, store, shown, sc] of variants) {
      await page.goto('about:blank');
      await page.goto(base);
      await page.evaluate((s) => { localStorage.clear(); Object.keys(s).forEach((k) => localStorage.setItem(k, JSON.stringify(s[k]))); }, store);
      await page.goto('about:blank');
      await goto(page, base, '');
      await page.waitForTimeout(150);
      const st = await welcomeState(page);
      if (st.open !== shown || !st.body.includes('s-' + sc)) bad.push(what + ': ' + JSON.stringify({ open: st.open, body: st.body }));
    }
    check(tag + 'not shown with saved settings or to a reader of an earlier version (who keeps Gujarati); shown again if the app was closed with it open', !bad.length, bad.join(' | '));
    errors.push(...P.log.errors.filter((x) => !/Refused to apply a stylesheet/.test(x)));
    await P.ctx.close();
  }

  // 4. the install invitation waits for the welcome: a browser that offers to install (beforeinstallprompt) while
  //    the welcome is open shows the invitation only once it is answered, in the language chosen
  if (!wk && /^http/.test(base)) {
    const P = await newPage(browserType, { ctx: Object.assign({}, device, { locale: 'en-GB' }), bridge: false, origin, firstRun: true });
    await P.ctx.addInitScript(languagesInit(['en-GB']));
    const { page } = P;
    await goto(page, base, '');
    await page.waitForSelector('.sheet.welcome');
    await page.evaluate(() => {
      const e = new Event('beforeinstallprompt', { cancelable: true });
      e.prompt = function () { return Promise.resolve(); };
      e.userChoice = new Promise(function () {});
      window.dispatchEvent(e);
    });
    await page.waitForTimeout(100);
    const during = await welcomeState(page);
    await page.click('.sheet [data-act="welcome"][data-v="gu"]');
    await page.waitForSelector('#invite');
    const inv = await page.locator('#invite b').innerText();
    check(tag + 'the install invitation waits until the welcome is answered, then appears in the language chosen', during.open && !during.invite && inv === I18N_STRINGS.gu.installApp, inv);
    await P.ctx.close();
  }

  // 5. layout: the welcome sheet at 320, 375 and 412 px, at the smallest, default and largest text size, for each
  //    device language, light and dark: no fault, nothing cut off, every button reachable by scrolling the sheet
  {
    const faults = [];
    let n = 0;
    const widths = QUICK ? [320, 412] : [320, 375, 412];
    const sizes = QUICK ? [2, SIZE_MAX] : [0, 2, SIZE_MAX];
    for (const list of [['en-GB'], ['gu-IN'], ['hi-IN']]) {
      const P = await fresh(list, { ctx: { viewport: { width: 320, height: 640 } } });
      const { page } = P;
      await page.goto(base);
      await page.waitForSelector('.sheet.welcome');
      for (const w of widths) {
        await page.setViewportSize({ width: w, height: w === 320 ? 568 : 760 });
        for (const size of sizes) {
          for (const theme of ['light', 'dark']) {
            // a welcome still to be answered, with a text size and theme saved: the sheet comes back at that size
            await page.evaluate(([z, th]) => { localStorage.clear(); localStorage.setItem('ym.welcome.v1', '{"done":false}'); localStorage.setItem('ym.prefs.v1', JSON.stringify({ size: z, theme: th, themeChosen: true })); }, [size, theme]);
            await page.goto('about:blank');
            await goto(page, base, '');
            await page.waitForSelector('.sheet.welcome');
            await page.waitForTimeout(320); // the sheet slides up for 0.22 s
            const lab = list[0] + ' ' + w + ' px size ' + size + ' ' + theme + ' ';
            faults.push(...(await layoutFaults(page, lab + 'welcome')));
            const g = await page.evaluate(() => {
              const sh = document.querySelector('.sheet.welcome');
              const out = [];
              sh.querySelectorAll('.wl, .wl > span, .wl-note, .wl-lead').forEach((e) => {
                if (e.scrollWidth > e.clientWidth + 1) out.push('cut: ' + e.className + ' "' + e.textContent.slice(0, 20) + '"');
                const r = e.getBoundingClientRect();
                if (r.right > window.innerWidth + 0.5 || r.left < -0.5) out.push('outside: ' + e.className);
              });
              const last = [...sh.querySelectorAll('.wl')].pop();
              last.scrollIntoView({ block: 'end' });
              const r = last.getBoundingClientRect();
              if (r.bottom > window.innerHeight + 1) out.push('the last button cannot be reached');
              sh.scrollTop = 0;
              return out;
            });
            g.forEach((x) => faults.push(lab + x));
            n++;
            if (!QUICK && wk && w === 320 && size === SIZE_MAX && theme === 'light' && list[0] === 'en-GB') await shot(page, name('welcome-320-size5'));
            if (!QUICK && wk && w === 320 && size === SIZE_MAX && theme === 'dark' && list[0] === 'gu-IN') await shot(page, name('welcome-gu-320-size5-dark'));
          }
        }
      }
      errors.push(...P.log.errors.filter((x) => !/Refused to apply a stylesheet/.test(x)));
      await P.ctx.close();
    }
    check(tag + 'the welcome sheet at ' + widths.join('/') + ' px, sizes ' + sizes.join('/') + ', light and dark, in three device languages (' + n + ' sheets): no layout fault, nothing cut off, every button reachable',
      !faults.length, faults.slice(0, 4).join(' | '));
  }
  check(tag + 'no console errors, page errors or requests leaving the page', !errors.length, errors.slice(0, 3).join('; '));
}

// The guide to the English letters (#/guide): built from lib/roman-guide.json; every example equal to the library's
// output in both spellings; the reader's own spelling leads; title translated, body English; linked from home
// (English interface), the settings sheet and About; layout at 320 px at every text size in three themes.
async function guide(browserType, label, base, origin, opts) {
  const tag = '[' + label + ' guide] ';
  const wk = !!opts.webkit;
  const device = wk ? devices['iPhone 15'] : { viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true };
  const name = (s) => (wk ? 'ios-' : 'phone-') + s;
  const { ctx, page, log } = await newPage(browserType, { ctx: device, bridge: !wk, origin });
  await goto(page, base, '');
  await useBookOf(page);
  const open = async (prefs, hash) => {
    await setPrefs(page, base, prefs);
    await goto(page, base, hash, true);
  };
  const ROWS = GUIDE.groups.flatMap((g) => g.rows);
  const EXAMPLES = ROWS.flatMap((r) => r.examples);

  // 1. every group, row and example, in both spellings, equal to the library's output; the order of the columns
  for (const sc of ['ia', 'en']) {
    await open({ script: sc, size: 2 }, '#/guide');
    await page.waitForSelector('.guide');
    const got = await page.evaluate(() => ({
      groups: [...document.querySelectorAll('.guide .g-grp h2')].map((e) => e.textContent),
      heads: [...document.querySelectorAll('.g-row')].map((r) => ({
        letters: [...r.querySelectorAll('.g-head .g-l b')].map((b) => b.textContent),
        caps: [...r.querySelectorAll('.g-head .g-l small')].map((b) => b.textContent),
        gu: r.querySelector('.g-head .g-gu').textContent,
        sound: r.querySelector('.g-sound').textContent,
        ex: [...r.querySelectorAll('.g-ex tbody tr')].map((tr) => [...tr.children].map((td) => td.textContent))
      })),
      intro: [...document.querySelectorAll('.guide > [lang="en"] > p')].map((p) => p.textContent),
      cautions: [...document.querySelectorAll('.g-cautions li')].map((e) => e.textContent),
      words: [...document.querySelectorAll('.g-words dt')].map((dt) => [...dt.children].filter((x) => !x.classList.contains('g-sep')).map((x) => x.textContent)),
      meanings: [...document.querySelectorAll('.g-words dd')].map((e) => e.textContent)
    }));
    const bad = [];
    const iFirst = sc === 'ia';
    const order = (iast, roman) => (iFirst ? [iast, roman] : [roman, iast]);
    if (got.heads.length !== ROWS.length) bad.push(got.heads.length + ' rows on the page, ' + ROWS.length + ' in the guide');
    let exN = 0;
    ROWS.forEach((r, i) => {
      const h = got.heads[i];
      if (!h) return;
      if (JSON.stringify(h.letters) !== JSON.stringify(order(r.iast, r.roman))) bad.push('row ' + r.iast + ': letters ' + h.letters.join(' '));
      if (JSON.stringify(h.caps) !== JSON.stringify(order('English', 'Hinglish'))) bad.push('row ' + r.iast + ': captions');
      if (h.gu !== r.gu.join(' ') || h.sound !== r.sound) bad.push('row ' + r.iast + ': Gujarati letters or sound');
      if (h.ex.length !== r.examples.length) bad.push('row ' + r.iast + ': ' + h.ex.length + ' examples');
      r.examples.forEach((x, k) => {
        const cells = h.ex[k] || [];
        const iast = T.toIAST(x.gu);
        const roman = T.toRoman(x.gu, { capitalize: false });
        if (iast !== x.iast || roman !== x.roman) bad.push('the guide\'s ' + x.gu + ' is not the library\'s output (' + iast + ', ' + roman + ')');
        if (JSON.stringify(cells) !== JSON.stringify(order(iast, roman).concat([x.gu]))) bad.push(x.gu + ': cells ' + JSON.stringify(cells));
        exN++;
      });
    });
    if (JSON.stringify(got.groups.slice(0, GUIDE.groups.length)) !== JSON.stringify(GUIDE.groups.map((g) => g.title))) bad.push('groups ' + got.groups.join(', '));
    if (JSON.stringify(got.intro) !== JSON.stringify(GUIDE.intro)) bad.push('intro');
    if (JSON.stringify(got.cautions) !== JSON.stringify(GUIDE.cautions)) bad.push('cautions');
    GUIDE.words.forEach((w, k) => {
      const iast = T.toIAST(w.gu);
      const roman = T.toRoman(w.gu, { capitalize: false });
      if (iast !== w.iast || roman !== w.roman) bad.push('word ' + w.gu + ' is not the library\'s output');
      if (JSON.stringify(got.words[k]) !== JSON.stringify(order(iast, roman).concat([w.gu])) || got.meanings[k] !== w.meaning) bad.push('word ' + w.gu + ': ' + JSON.stringify(got.words[k]));
    });
    check(tag + (iFirst ? 'English' : 'Hinglish') + ' leads: ' + ROWS.length + ' rows in ' + GUIDE.groups.length + ' groups, all ' + exN + ' examples and ' + GUIDE.words.length + ' words equal to Translit.toIAST and Translit.toRoman in both spellings, intro and ' + GUIDE.cautions.length + ' cautions',
      !bad.length && exN === EXAMPLES.length, bad.slice(0, 4).join(' | '));
  }

  // 2. the title in the interface language, the body English in every language
  {
    const bad = [];
    for (const sc of ['gu', 'hi', 'en', 'ia']) {
      await open({ script: sc, size: 2 }, '#/guide');
      await page.waitForSelector('.guide');
      const r = await page.evaluate(() => ({
        h1: document.querySelector('.guide .cap h1').textContent, bar: document.querySelector('.bar .ttl > span').textContent, title: document.title,
        body: document.querySelector('.guide > [lang="en"]') ? document.querySelector('.guide > [lang="en"]').textContent : '',
        note: document.querySelector('.g-lang') ? document.querySelector('.g-lang').textContent : ''
      }));
      const want = GUIDE.title[UI_LANG[sc]];
      if (r.h1 !== want || r.bar !== I18N_STRINGS[UI_LANG[sc]].guideShort || r.title !== want) bad.push(sc + ': title ' + JSON.stringify([r.h1, r.bar, r.title]));
      if (!GUIDE.intro.every((p) => r.body.includes(p)) || !r.body.includes(GUIDE.groups[0].rows[0].sound)) bad.push(sc + ': the body is not the English of the guide');
      if (UI_LANG[sc] !== 'en' && r.note !== I18N_STRINGS[sc].guideInEnglish) bad.push(sc + ': no note that the page is in English');
    }
    check(tag + 'title in Gujarati, Hindi and English; the body English in every interface language', !bad.length, bad.join(' | '));
  }

  // 3. the links: home in an English interface only; settings under the script switch and About in every language;
  //    back from the guide returns where the reader was; opened directly, back goes home
  {
    const bad = [];
    for (const sc of ['gu', 'hi', 'en', 'ia']) {
      await open({ script: sc, size: 2 }, '#/');
      const home = await page.locator('main .glink[href="#/guide"]').count();
      if (home !== (UI_LANG[sc] === 'en' ? 1 : 0)) bad.push(sc + ': ' + home + ' links on home');
      await openSettings(page);
      const placed = await page.evaluate(() => {
        const l = document.querySelector('.settings .glink[href="#/guide"]');
        const seg = document.querySelector('.settings .seg[role="group"]');
        return !!l && !!seg && seg.parentNode === l.parentNode && !!(seg.compareDocumentPosition(l) & Node.DOCUMENT_POSITION_FOLLOWING) &&
          l.parentNode.querySelectorAll('.seg').length === 1;
      });
      if (!placed) bad.push(sc + ': no link under the script switch');
      if (sc === 'hi') {
        await page.click('.settings .glink');
        await page.waitForSelector('.guide');
        if (await page.locator('.sheet').count()) bad.push('the sheet stays open over the guide');
        // back from the guide returns to the Settings page it was opened from
        await page.click('.bar [data-act="back"]');
        await page.waitForSelector('.page.settings');
        await closeSheet(page);
      } else {
        await closeSheet(page);
      }
      await hashTo(page, '#/about');
      await page.waitForSelector('.prose');
      if ((await page.locator('.prose .glink[href="#/guide"]').count()) !== 1) bad.push(sc + ': no link in About');
      if (sc === 'ia') {
        await page.click('.prose .glink');
        await page.waitForSelector('.guide');
        await page.click('.bar [data-act="back"]');
        await page.waitForSelector('.prose:not(.guide)');
        if (!/#\/about$/.test(page.url())) bad.push('back from the guide did not return to About: ' + page.url());
      }
    }
    await open({ script: 'ia', size: 2 }, '#/guide');
    await page.waitForSelector('.guide');
    await page.click('.bar [data-act="back"]');
    await page.waitForSelector('.hero');
    check(tag + 'linked from home (English interface only), from the Settings page under the script switch and from About in every language; back returns; opened directly, back goes home', !bad.length, bad.join(' | '));
  }

  // 4. layout at 320 px, every text size, three themes, three scripts (and 375/412 at the largest): no horizontal
  //    scroll, no box past the edge, the big letters, the Gujarati letters and every example whole, no overlap
  {
    const faults = [];
    let n = 0;
    const runs = [];
    for (const size of (QUICK ? [0, 2, SIZE_MAX] : [0, 1, 2, 3, 4, SIZE_MAX])) for (const theme of ['light', 'sepia', 'dark']) runs.push([320, size, theme]);
    runs.push([375, SIZE_MAX, 'light'], [412, SIZE_MAX, 'dark']);
    for (const [w, size, theme] of runs) {
      await page.setViewportSize({ width: w, height: 700 });
      for (const sc of ['ia', 'en', 'gu']) {
        await open({ script: sc, size, theme, themeChosen: true }, '#/guide');
        await page.waitForSelector('.guide');
        const lab = w + ' px size ' + size + ' ' + theme + ' ' + sc + ' ';
        faults.push(...(await layoutFaults(page, lab)));
        const g = await page.evaluate(() => {
          const out = [];
          const W = window.innerWidth;
          document.querySelectorAll('.guide *').forEach((e) => {
            const r = e.getBoundingClientRect();
            if (r.width && (r.right > W + 0.5 || r.left < -0.5) && !e.closest('.vh')) out.push('outside: ' + e.tagName + '.' + e.className + ' "' + e.textContent.slice(0, 12) + '"');
          });
          document.querySelectorAll('.g-l b, .g-head .g-gu, .g-ex td, .g-words dt, .g-cautions li, .guide .cap h1').forEach((e) => {
            if (e.scrollWidth > e.clientWidth + 1) out.push('cut: ' + e.className + ' "' + e.textContent.slice(0, 16) + '"');
          });
          // a word of an example broken across two lines
          document.querySelectorAll('.g-ex td > span').forEach((s) => {
            if (!/\s/.test(s.textContent.trim()) && s.getClientRects().length > 1) out.push('a word broken: "' + s.textContent + '"');
          });
          const ov = (a, b) => { const x = a.getBoundingClientRect(); const y = b.getBoundingClientRect(); return x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1; };
          document.querySelectorAll('.g-head').forEach((h) => {
            const k = [...h.children];
            for (let i = 0; i < k.length; i++) for (let j = i + 1; j < k.length; j++) if (ov(k[i], k[j])) out.push('overlap in the row of "' + h.textContent.slice(0, 10) + '"');
          });
          return out;
        });
        g.slice(0, 5).forEach((x) => faults.push(lab + x));
        n++;
        if (wk && !QUICK && w === 320 && ((size === SIZE_MAX && sc === 'ia') || (size === 2 && sc === 'en'))) {
          await shot(page, name('guide-' + sc + '-320-size' + size + '-' + theme));
          await page.evaluate(() => { const e = document.querySelectorAll('.g-grp')[4]; if (e) e.scrollIntoView(); });
          await shot(page, name('guide-' + sc + '-320-size' + size + '-' + theme + '-b'));
        }
      }
    }
    await page.setViewportSize(device.viewport);
    check(tag + 'layout at 320 px at every text size in light, sepia and night, and at 375/412 px at the largest, in three scripts (' + n + ' pages): no horizontal scroll, nothing cut off, no word of an example broken, no overlap',
      !faults.length, faults.slice(0, 4).join(' | '));
  }
  if (wk && !QUICK) {
    await open({ script: 'ia', size: 2, theme: 'light', themeChosen: true }, '#/');
    await shot(page, name('home-ia-guide-link'));
    await openSettings(page);
    await shot(page, name('settings-ia-guide-link'));
  }
  const errs = log.errors.filter((x) => !/^console: Refused to apply a stylesheet/.test(x));
  check(tag + 'no console errors or page errors; no request left the page', !errs.length && !log.offsite.length, errs.concat(log.offsite).slice(0, 3).join('; '));
  await ctx.close();
}

/* ---- messages: where they sit, what they say, how long they stay ------------------------------------------ */

// The message's box and the boxes of the controls a reader could tap at that moment: with a sheet open the sheet's
// (the page behind is dimmed), otherwise every control on screen (bar, reader's buttons, next-pada card).
async function toastFaults(page) {
  return page.evaluate(() => {
    const el = document.querySelector('.toast');
    if (!el) return { faults: ['no message on screen'] };
    const r = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const sheet = document.querySelector('.sheet');
    const scope = sheet || document;
    const faults = [];
    const sel = 'button, a[href], input, textarea, select, [role="button"], .notice';
    let n = 0;
    scope.querySelectorAll(sel).forEach((c) => {
      if (el.contains(c)) return;
      const b = c.getBoundingClientRect();
      if (b.width < 2 || b.height < 2 || b.bottom <= 0 || b.top >= vh) return;
      n++;
      const x = Math.min(r.right, b.right) - Math.max(r.left, b.left);
      const y = Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top);
      if (x > 0.5 && y > 0.5) faults.push('covers ' + (c.getAttribute('data-act') || c.getAttribute('aria-label') || c.className || c.tagName) + ' ' + Math.round(x) + '×' + Math.round(y));
    });
    if (r.top < 0 || r.bottom > vh || r.left < 0 || r.right > vw) faults.push('off screen ' + JSON.stringify([r.left, r.top, r.right, r.bottom].map(Math.round)));
    if (r.width > vw * 0.87) faults.push('wider than 86 % of the screen');
    if (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1) faults.push('text cut off');
    const bar = !sheet && document.querySelector('#app .bar');
    if (bar && r.top < bar.getBoundingClientRect().bottom) faults.push('under the top bar');
    return { faults, text: el.textContent, box: [r.left, r.top, r.width, r.height].map(Math.round), controls: n };
  });
}

async function messages(browserType, label, base, origin, opts) {
  const tag = '[' + label + ' messages] ';
  const wk = !!opts.webkit;
  // the iOS app and the Android app both have the bridge; WebKit as the iPhone (393 pt), Chromium as an Android phone
  const ctxOpts = wk ? Object.assign({}, devices['iPhone 15']) : { viewport: { width: opts.width || 412, height: opts.height || 915 }, hasTouch: true, isMobile: true };
  const { ctx, page, log } = await newPage(browserType, { ctx: ctxOpts, bridge: true, origin });
  await goto(page, base, '');
  await useBookOf(page);
  const S = I18N_STRINGS;
  const LONG = 'The image could not be written because the storage of this device is full or not available at the moment';
  const bad = [];
  const seen = [];
  const measure = async (what) => {
    await page.waitForSelector('.toast');
    // a sheet slides up for 0.22 s; the message is placed again when that ends (and after a scroll or a picture loads)
    await page.waitForTimeout(350);
    // the card's pager can appear later still (WebKit draws the first card slowly): a fault must outlast 1.5 s
    let m = await toastFaults(page);
    for (let i = 0; i < 6 && m.faults.length; i++) {
      await page.waitForTimeout(250);
      m = await toastFaults(page);
    }
    seen.push(what + ': ' + JSON.stringify(m.box) + ' ' + m.controls + ' controls');
    if (m.faults.length) bad.push(what + ': ' + m.faults.join(', ') + ' [' + m.text + ']');
    return m;
  };
  const hide = () => page.evaluate(() => { const e = document.querySelector('.toast'); if (e) e.remove(); });
  for (const sc of ['gu', 'ia']) {
    const lang = UI_LANG[sc];
    for (const size of [2, SIZE_MAX]) {
      const at = sc + ' size ' + size;
      await setPrefs(page, base, { script: sc, size });
      // 1. the card sheet: "Image saved", the Photos refusal and a long failure from the host
      await goto(page, base, '#/pad/' + encodeURIComponent(uids[mid]), true);
      await page.click('.r-actions [data-act="share-image"]');
      await page.waitForSelector('#cardimg', { timeout: 30000 });
      await page.evaluate(() => window.onAndroidResult('saveImage', true, ''));
      const m1 = await measure(at + ' card sheet, saved');
      if (m1.text !== S[lang].saved) bad.push(at + ': saved said ' + m1.text);
      if (!QUICK && size === 2) await shot(page, (wk ? 'ios' : 'phone') + '-msg-saved-' + sc);
      await hide();
      await page.evaluate(() => window.onAndroidResult('saveImage', false, 'photos-denied|યશોગાન'));
      const m2 = await measure(at + ' card sheet, Photos refused');
      if (m2.text !== S[lang].photosDenied.replace('{app}', 'યશોગાન')) bad.push(at + ': Photos refusal said ' + m2.text);
      if (!QUICK && size === 2) await shot(page, (wk ? 'ios' : 'phone') + '-msg-photos-' + sc);
      await hide();
      await page.evaluate((l) => window.onAndroidResult('saveImage', false, l), LONG);
      const m3 = await measure(at + ' card sheet, long failure');
      if (m3.text !== S[lang].failed + ' (' + LONG + ')') bad.push(at + ': failure said ' + m3.text);
      if (!QUICK && size === SIZE_MAX) await shot(page, (wk ? 'ios' : 'phone') + '-msg-long-' + sc + '-size' + size);
      await hide();
      // 2. "Copied" at the end of a pada, where the reader's buttons and the next-pada card are
      await page.evaluate(() => window.onAndroidBack());
      await page.waitForFunction(() => !document.querySelector('.sheet'));
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await page.waitForTimeout(80);
      await page.evaluate(() => window.onAndroidResult('copyText', true, ''));
      const m4 = await measure(at + ' end of the pada, copied');
      if (m4.text !== S[lang].copied) bad.push(at + ': copy said ' + m4.text);
      if (!QUICK && size === 2) await shot(page, (wk ? 'ios' : 'phone') + '-msg-copied-' + sc);
      // the long failure there too
      await page.evaluate((l) => window.onAndroidResult('shareText', false, l), LONG);
      await measure(at + ' end of the pada, long failure');
      await hide();
    }
  }
  check(tag + 'no message covers a control: "saved", the Photos refusal and a long failure over the card sheet, "copied" and a long failure at the end of a pada; Gujarati and English, default and largest text; on screen, under the bar, at most 86 % wide, nothing cut off (' + seen.length + ' placements)',
    !bad.length, bad.slice(0, 4).join(' | '));

  // 2b. a message already on screen is placed again: when the page scrolls the reader's buttons and the next-pada card
  // under it, and when a sheet slides up over it. On a list of rows, where no place is free, it keeps its own place
  // at the foot of the screen (it once jumped to the top of the list, still over a row).
  {
    const wrong = [];
    await setPrefs(page, base, { script: 'gu', size: 2 });
    await goto(page, base, '#/pad/' + encodeURIComponent(uids[mid]), true);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(80);
    await page.evaluate(() => window.onAndroidResult('shareText', false, 'io-error'));
    await page.waitForSelector('.toast');
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const scrolled = await measure('gu scrolled to the end under a message');
    if (scrolled.faults.length) wrong.push('after a scroll: ' + scrolled.faults.join(', '));
    await hide();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.evaluate(() => window.onAndroidResult('copyText', true, ''));
    await page.waitForSelector('.toast');
    await page.click('#app .tools [data-act="share"]');
    await page.waitForSelector('.sheet');
    const opened = await measure('gu share sheet opened under a message');
    if (opened.faults.length) wrong.push('a sheet opened: ' + opened.faults.join(', '));
    await hide();
    await page.evaluate(() => window.onAndroidBack());
    await page.waitForFunction(() => !document.querySelector('.sheet'));
    await goto(page, base, '#/ragas', true);
    await page.evaluate(() => window.onAndroidResult('shareText', false, 'io-error'));
    await page.waitForSelector('.toast');
    // its own place is just above the bottom bar (css/app.css .toast)
    const foot = await page.evaluate(() => Math.round(document.querySelector('.tabbar').getBoundingClientRect().top - document.querySelector('.toast').getBoundingClientRect().bottom));
    if (foot > 30 || foot < 0) wrong.push('on the list of ragas the message is ' + foot + ' px above the bottom bar');
    await hide();
    check(tag + 'a message is placed again when the page scrolls under it and when a sheet opens; on a list of rows it stays at its place just above the bottom bar',
      !wrong.length, wrong.join(' | '));
  }

  // 3. what the Photos refusal says in each language, with the app's name or without it; other failures as before
  {
    const wrong = [];
    for (const sc of ['gu', 'hi', 'en', 'ia']) {
      await setPrefs(page, base, { script: sc, size: 2 });
      await goto(page, base, '#/', true);
      const lang = UI_LANG[sc];
      const say = async (msg) => {
        await hide();
        await page.evaluate((m) => window.onAndroidResult('saveImage', false, m), msg);
        return page.evaluate(() => { const e = document.querySelector('.toast'); return e ? e.textContent : ''; });
      };
      const named = await say('photos-denied|યશોગાન');
      const bare = await say('photos-denied');
      const other = await say('io-error');
      await hide();
      const cancelled = await say('cancelled');
      const want = S[lang].photosDenied;
      if (named !== want.replace('{app}', 'યશોગાન')) wrong.push(sc + ' named: ' + named);
      if (bare !== want.replace('{app}', 'Yashogan')) wrong.push(sc + ' bare: ' + bare);
      if (other !== S[lang].failed + ' (io-error)') wrong.push(sc + ' other: ' + other);
      if (cancelled !== '') wrong.push(sc + ' cancelled: ' + cancelled);
    }
    const frag = { gu: 'પરવાનગી બંધ છે', hi: 'अनुमति बंद है', en: 'Photos access is off' };
    Object.keys(frag).forEach((l) => { if (S[l].photosDenied.indexOf(frag[l]) < 0) wrong.push(l + ' lacks the fragment the iOS test looks for'); });
    check(tag + '"photos-denied|<name>" from the host: the translated message naming the app (Yashogan without a name) in Gujarati, Hindi, Hinglish and English; other failures keep "<failed> (<message>)"; a cancel says nothing',
      !wrong.length, wrong.slice(0, 4).join(' | '));
  }

  // About inside the apps (the bridge) keeps the apps' statement: they do not use the internet
  {
    const said = [];
    for (const sc of ['gu', 'hi', 'ia']) {
      await setPrefs(page, base, { script: sc, size: 2 });
      await goto(page, base, '#/about', true);
      said.push([await page.locator('#privacy').innerText(), S[UI_LANG[sc]].aboutPrivacy]);
    }
    check(tag + 'About inside the app: the apps\' privacy statement (no internet) in Gujarati, Hindi and English', said.every((x) => x[0] === x[1]), said.map((x) => x[0].slice(0, 30)).join(' | '));
  }

  // 4. how long: a failure stays about 6 s, a confirmation about 2.6 s
  if (!wk) {
    await goto(page, base, '#/', true);
    const t0 = await page.evaluate(() => { window.onAndroidResult('saveImage', false, 'photos-denied|X'); return Date.now(); });
    await page.waitForTimeout(4500);
    const failAt45 = await page.locator('.toast').count();
    await page.waitForFunction(() => !document.querySelector('.toast'), null, { timeout: 8000 });
    const failGone = (await page.evaluate(() => Date.now())) - t0;
    const t1 = await page.evaluate(() => { window.onAndroidResult('saveImage', true, ''); return Date.now(); });
    await page.waitForFunction(() => !document.querySelector('.toast'), null, { timeout: 5000 });
    const okGone = (await page.evaluate(() => Date.now())) - t1;
    check(tag + 'a failure stays about 6 s (' + failGone + ' ms), a confirmation about 2.6 s (' + okGone + ' ms)',
      failAt45 === 1 && failGone >= 5800 && failGone < 7000 && okGone >= 2500 && okGone < 3500);
  }
  const errs = log.errors.filter((x) => !/^console: Refused to apply a stylesheet/.test(x));
  check(tag + 'no console errors or page errors; no request left the page', !errs.length && !log.offsite.length, errs.concat(log.offsite).slice(0, 3).join('; '));
  await ctx.close();
}

// The heading of a pada in a script, as js/app.js padHeading builds it.
function padHeadingOf(pi, sc) {
  const p = pads[pi];
  if (p.heading) return conv(p.heading, sc);
  return conv('પદ-' + (p.no || p.id) + (p.raga ? ' રાગ ' + p.raga : ''), sc);
}

/* ---- the redesign: bottom bar, targets, number entry, search, poets, contrast, sizes (DESIGN.md "Redesign") ---- */

// WCAG relative luminance contrast of two CSS colours (rgb()/rgba() over the colour behind)
function contrastOf(fg, bg) {
  const rgb = (s) => (s.match(/[\d.]+/g) || []).map(Number);
  const [r1, g1, b1, a1] = rgb(fg);
  const [r2, g2, b2] = rgb(bg);
  const a = a1 === undefined ? 1 : a1;
  const mix = [r1 * a + r2 * (1 - a), g1 * a + g2 * (1 - a), b1 * a + b2 * (1 - a)];
  const lum = (c) => { const v = c.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const L1 = lum(mix);
  const L2 = lum([r2, g2, b2]);
  return (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
}
// the text colour of the first element a selector finds and the colour of the first opaque box behind it
async function colours(page, sel) {
  return page.evaluate((q) => {
    const e = document.querySelector(q);
    if (!e) return null;
    let b = e;
    let bg = 'rgba(0, 0, 0, 0)';
    while (b) {
      const c = getComputedStyle(b).backgroundColor;
      if (c && !/rgba\(.*, 0\)$/.test(c) && c !== 'transparent') { bg = c; break; }
      b = b.parentElement;
    }
    if (!b) bg = getComputedStyle(document.documentElement).backgroundColor;
    return { fg: getComputedStyle(e).color, bg };
  }, sel);
}
// every control on screen at least 48×48 CSS px (inline text links in running text are WCAG 2.5.8's exception)
async function smallTargets(page) {
  return page.evaluate(() => {
    const out = [];
    document.querySelectorAll('button, a[href], input, textarea, [role="button"]').forEach((e) => {
      const r = e.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || getComputedStyle(e).visibility === 'hidden') return;
      if (e.closest('.prose p, .prose dd, .pad-head .meta, .privacy, .vh, .sheet')) return;
      if (e.classList.contains('vh')) return;
      if (r.width < 47.5 || r.height < 47.5) out.push((e.className || e.tagName) + ' "' + (e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 18) + '" ' + Math.round(r.width) + '×' + Math.round(r.height));
    });
    return out;
  });
}

async function redesign(browserType, label, base, origin, opts) {
  const tag = '[' + label + ' redesign] ';
  const W = opts.width || 390;
  const H = opts.height || 844;
  const ctxOpts = opts.webkit ? Object.assign({}, devices['iPhone 15'], { deviceScaleFactor: 1 }) : { viewport: { width: W, height: H }, hasTouch: true, isMobile: true };
  const { ctx, page, log } = await newPage(browserType, { ctx: ctxOpts, bridge: !opts.webkit, origin });
  await goto(page, base, '');
  await useBookOf(page);
  await page.waitForFunction(() => window.BOOK_KEYS, null, { timeout: 8000 });
  const S = I18N_STRINGS;
  const poetOf = (i) => String(pads[i].poet || '');
  const poetNames = [...new Set(pads.map((p) => String(p.poet || '')).filter(Boolean))];

  // 1. the bottom bar on every main screen, in four renderings: four tabs, their words, the screen marked
  const screens = [['#/', 'home'], ['#/search', 'search'], ['#/favs', 'favs'], ['#/settings', 'settings'], ['#/sections', 'home'], ['#/ragas', 'home'],
    ['#/poets', 'home'], ['#/first', 'home'], ['#/about', 'home'], ['#/pad/' + encodeURIComponent(uids[mid]), 'home']];
  const barFaults = [];
  for (const sc of ['gu', 'hi', 'en', 'ia']) {
    await setPrefs(page, base, { script: sc, theme: 'light', size: 2 });
    await goto(page, base, '#/', true);
    const L = S[UI_LANG[sc]];
    const want = [L.tabHome, L.tabSearch, L.tabFavs, L.tabSettings];
    for (const [h, tab] of screens) {
      await hashTo(page, h);
      // the field the Search tab focuses is let go first: while typing on a phone the bar steps aside for the keyboard
      const bar = await page.evaluate(() => {
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
        const nav = document.querySelector('#app .tabbar');
        if (!nav) return null;
        const r = nav.getBoundingClientRect();
        return { words: [...nav.querySelectorAll('.tab span')].map((s) => s.textContent), current: [...nav.querySelectorAll('.tab[aria-current="page"]')].map((a) => a.getAttribute('data-v')),
          bottom: Math.round(r.bottom), vh: window.innerHeight, fixed: getComputedStyle(nav).position, cut: [...nav.querySelectorAll('.tab span')].some((s) => s.scrollWidth > s.clientWidth + 1 || s.scrollHeight > s.clientHeight + 1),
          icons: nav.querySelectorAll('.tab svg').length };
      });
      if (!bar || JSON.stringify(bar.words) !== JSON.stringify(want) || bar.current.join() !== tab || bar.bottom !== bar.vh || bar.fixed !== 'fixed' || bar.cut || bar.icons !== 4) {
        barFaults.push(sc + ' ' + h + ' ' + JSON.stringify(bar));
      }
    }
  }
  check(tag + 'bottom bar on ' + screens.length + ' screens × 4 renderings: Home, Search, Favourites, Settings in the reading language, icon and word, fixed at the foot, the screen marked', !barFaults.length, barFaults.slice(0, 3).join(' | '));

  // 2. targets: every control on the main screens at least 48×48 px, at the default and the largest size
  await setPrefs(page, base, { script: 'gu', theme: 'light', size: 2 });
  const tFaults = [];
  for (const size of [2, SIZE_MAX]) {
    await setPrefs(page, base, { script: size === 2 ? 'gu' : 'ia', theme: 'light', size });
    await goto(page, base, '#/', true);
    for (const h of ['#/', '#/search?q=' + encodeURIComponent('shri vallabh'), '#/favs', '#/settings', '#/sections', '#/poets', '#/first', '#/pad/' + encodeURIComponent(uids[mid])]) {
      await hashTo(page, h);
      await page.waitForTimeout(30);
      (await smallTargets(page)).forEach((x) => tFaults.push(size + ' ' + h + ': ' + x));
    }
  }
  check(tag + 'every control on 8 screens at least 48×48 px (default and largest size)', !tFaults.length, tFaults.slice(0, 4).join(' | '));

  // 3. Go to pada number: the number pad, Enter opens the pada at once, any digits, a number not in the book says so
  await setPrefs(page, base, { script: 'gu', theme: 'light', size: 2 });
  await goto(page, base, '#/', true);
  const im = await page.getAttribute('#goto', 'inputmode');
  check(tag + 'number box asks the phone for its number pad (inputmode=numeric)', im === 'numeric', im);
  await page.fill('#goto', pads[mid].id);
  await page.press('#goto', 'Enter');
  await page.waitForFunction((u) => location.hash === '#/pad/' + encodeURIComponent(u), uids[mid]);
  check(tag + 'typing ' + pads[mid].id + ' and Enter opens pada ' + uids[mid], true);
  await hashTo(page, '#/');
  await page.fill('#goto', gd(pads[mid].id));
  await page.click('[data-act="goto"]');
  await page.waitForFunction((u) => location.hash === '#/pad/' + encodeURIComponent(u), uids[mid]);
  check(tag + 'Gujarati digits and the Open button open the same pada', true);
  await hashTo(page, '#/');
  await page.waitForSelector('#goto');
  await page.fill('#goto', '9999');
  await page.click('[data-act="goto"]');
  await page.waitForTimeout(100);
  const msg = await page.locator('#gotomsg').innerText();
  check(tag + 'a number not in the book stays on Home and says which padas there are', (await page.evaluate(() => location.hash)) === '#/' && msg.includes(gd(pads.length)) === false && msg.length > 10, msg);
  if (opts.shots) {
    await page.fill('#goto', '');
    await page.focus('#goto');
    await page.type('#goto', '123');
    await shot(page, 'redesign-goto-' + label.replace(/\W+/g, '-'));
  }

  // 4. search: rows, groups, number first, recent searches, no results, back restores the same place
  await hashTo(page, '#/');
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  const typingHides = await page.evaluate(() => {
    const i = document.getElementById('goto');
    i.focus();
    const hidden = getComputedStyle(document.querySelector('.tabbar')).display === 'none';
    i.blur();
    return { hidden, back: getComputedStyle(document.querySelector('.tabbar')).display !== 'none', coarse: matchMedia('(pointer: coarse)').matches };
  });
  check(tag + 'while a field is typed into on a touch screen the bottom bar steps aside, and comes back after', typingHides.coarse ? typingHides.hidden && typingHides.back : !typingHides.hidden, JSON.stringify(typingHides));
  await page.click('.tab[data-v="search"]');
  check(tag + 'the Search tab focuses the search field (inside the tap)', await page.evaluate(() => document.activeElement && document.activeElement.id === 'q'));
  // Back from the Search screen while its field has the keyboard (the edge swipe on an iPhone, the system back on
  // Android): WebKit sends no focusout when the field goes away with its screen, and the bar stayed hidden on Home
  await page.evaluate(() => history.back());
  await page.waitForFunction(() => document.getElementById('goto'));
  const barBack = await page.evaluate(() => ({ typing: document.documentElement.hasAttribute('data-typing'),
    shown: getComputedStyle(document.querySelector('.tabbar')).display !== 'none' }));
  check(tag + 'Back from Search while its field is focused: the bottom bar is back on Home', !barBack.typing && barBack.shown, JSON.stringify(barBack));
  await page.click('.tab[data-v="search"]');
  const words = firstLine(0).split(/\s+/).slice(0, 2).join(' ');
  await runQuery(page, words);
  const shape = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('#rlist .row')];
    const heads = [...document.querySelectorAll('#rlist .gh')].map((h) => h.textContent);
    return { heads, n: rows.length, count: (document.getElementById('rcount') || {}).textContent || '',
      bad: rows.filter((r) => !r.querySelector('.no') || !r.querySelector('.fl') || r.querySelectorAll('.ex').length > 1).length,
      exInFirst: rows.filter((r) => r.querySelector('.fl mark') && r.querySelector('.ex')).length,
      noMeta: rows.filter((r) => !r.querySelector('.mt')).length };
  });
  const gL = S[UI_LANG.gu];
  check(tag + 'results under plain headings, first-line matches first, a count', shape.heads[0] === gL.grpFirst && shape.heads.every((h) => [gL.grpNumber, gL.grpFirst, gL.grpInside, gL.grpLoose].includes(h)) && /[૦-૯]/.test(shape.count), JSON.stringify(shape.heads) + ' ' + shape.count);
  check(tag + 'each result one row: number, first line, one small line, at most one matched line, none when the first line matched', shape.n > 0 && !shape.bad && !shape.exInFirst && !shape.noMeta, JSON.stringify(shape));
  const inside = await page.evaluate(() => [...document.querySelectorAll('#rlist .row')].filter((r) => r.querySelector('.ex')).map((r) => ({ ex: !!r.querySelector('.ex mark'), fl: !!r.querySelector('.fl mark') })));
  check(tag + 'a match inside the pada: the first line as title, the matched line under it with the match marked', inside.length > 0 && inside.every((x) => x.ex && !x.fl), inside.length);
  if (opts.shots) await shot(page, 'redesign-search-gu-' + label.replace(/\W+/g, '-'));
  // a number: that pada first, under "Pada number"
  const rn = await runQuery(page, pads[mid].id);
  const nh = await page.locator('#rlist .gh').first().innerText();
  check(tag + 'a number offers that pada first, under "' + gL.grpNumber + '"', rn[0] === '#/pad/' + encodeURIComponent(uids[mid]) && nh === gL.grpNumber, rn[0] + ' ' + nh);
  // no results
  await runQuery(page, 'qqzzxxkk');
  const none = await page.evaluate(() => ({ h: (document.querySelector('#results .empty.none h2') || {}).textContent, tries: document.querySelectorAll('#results .tries li').length, links: document.querySelectorAll('#results .empty a[href="#/first"]').length, chips: document.querySelectorAll('#results .empty .chip').length }));
  check(tag + 'no results: says so with the query, three things to try, a way to the first lines, examples', none.h && none.h.includes('qqzzxxkk') && none.tries === 3 && none.links === 1 && none.chips >= 3, JSON.stringify(none));
  // back restores the results and the place
  await runQuery(page, 'shri vallabh');
  const total = await page.evaluate(() => document.querySelectorAll('#rlist .row').length);
  await page.evaluate(() => { const r = document.querySelectorAll('#rlist .row'); r[Math.min(r.length - 1, 30)].scrollIntoView(); window.scrollBy(0, -120); });
  await page.waitForTimeout(50);
  const yBefore = await page.evaluate(() => Math.round(window.pageYOffset));
  const hrefBefore = await page.evaluate(() => { const r = document.querySelectorAll('#rlist .row'); return r[Math.min(r.length - 1, 30)].getAttribute('href'); });
  await page.evaluate(() => document.querySelectorAll('#rlist .row')[30].click());
  await page.waitForSelector('#reader');
  await page.evaluate(() => window.onAndroidBack());
  await page.waitForSelector('#rlist');
  await page.waitForTimeout(200);
  const after = await page.evaluate(() => ({ y: Math.round(window.pageYOffset), q: document.getElementById('q').value, n: document.querySelectorAll('#rlist .row').length, focus: document.activeElement && document.activeElement.id }));
  check(tag + 'Back from a result: the same query, the same rows, the same place, keyboard closed', after.q === 'shri vallabh' && after.n === total && Math.abs(after.y - yBefore) <= 4 && after.focus !== 'q', JSON.stringify({ yBefore, after, hrefBefore }));
  // further: past the first 50 rows, back draws as many again
  await page.evaluate(() => { const b = document.getElementById('more'); if (b) b.click(); });
  await page.waitForFunction(() => document.querySelectorAll('#rlist .row').length > 50);
  await page.evaluate(() => { const r = document.querySelectorAll('#rlist .row'); r[70].scrollIntoView(); });
  await page.waitForTimeout(50);
  const y2 = await page.evaluate(() => Math.round(window.pageYOffset));
  // tapped where it is (Playwright's own click would first scroll the row out from under the sticky search field)
  await page.evaluate(() => document.querySelectorAll('#rlist .row')[70].click());
  await page.waitForSelector('#reader');
  await page.evaluate(() => window.onAndroidBack());
  await page.waitForSelector('#rlist');
  await page.waitForTimeout(200);
  const y3 = await page.evaluate(() => ({ y: Math.round(window.pageYOffset), n: document.querySelectorAll('#rlist .row').length }));
  check(tag + 'Back to a row past the first fifty: drawn again, same place', y3.n > 70 && Math.abs(y3.y - y2) <= 4, JSON.stringify({ y2, y3 }));
  // recent searches before typing
  await page.click('[data-act="clear-q"]');
  const recent = await page.locator('#results .rq .fl').allInnerTexts();
  check(tag + 'recent searches shown before typing (the opened query first)', recent[0] === 'shri vallabh', recent.slice(0, 3).join(' | '));
  if (opts.shots) await shot(page, 'redesign-search-recent-' + label.replace(/\W+/g, '-'));
  await page.locator('#results .rq').first().click();
  await page.waitForFunction(() => window.YM_PERF.lastSearch && window.YM_PERF.lastSearch.q === 'shri vallabh');
  check(tag + 'a recent search runs again when tapped', (await page.locator('#q').inputValue()) === 'shri vallabh');
  await page.click('[data-act="clear-q"]');
  await page.click('[data-act="clear-searches"]');
  check(tag + 'recent searches can be cleared', (await page.locator('#results .rq').count()) === 0);

  // 5. poets: the list, each poet's page, the heading line of a pada, search by name in three scripts, narrowing
  await hashTo(page, '#/poets');
  const poetRows = await page.locator('.list .row').count();
  const hasNoPoet = pads.some((p) => !p.poet);
  check(tag + 'Poets: one row per poet (' + poetNames.length + ') and one for "not named"', poetRows === poetNames.length + (hasNoPoet ? 1 : 0), poetRows);
  const pageFaults = [];
  for (const name of poetNames) {
    await hashTo(page, '#/poet/' + encodeURIComponent(name));
    const n = await page.locator('.list .row').count();
    const want = pads.filter((p) => p.poet === name).length;
    if (n !== want) pageFaults.push(name + ' ' + n + '/' + want);
  }
  check(tag + 'every poet\'s page lists exactly the padas with that poet', !pageFaults.length, pageFaults.slice(0, 4).join('; '));
  const withP = pads.findIndex((p) => p.poet);
  const withoutP = pads.findIndex((p) => !p.poet);
  await hashTo(page, '#/pad/' + encodeURIComponent(uids[withP]));
  const metaP = await page.locator('.pad-head .meta .po').innerText();
  check(tag + 'a pada with a poet names them in its heading line (section · raga · poet)', metaP === pads[withP].poet, metaP);
  await hashTo(page, '#/pad/' + encodeURIComponent(uids[withoutP]));
  const metaN = await page.evaluate(() => ({ po: document.querySelectorAll('.pad-head .meta .po').length, text: document.querySelector('.pad-head .meta').textContent }));
  check(tag + 'a pada without a poet shows no poet label and no empty place for one', metaN.po === 0 && !/·\s*·|·\s*$/.test(metaN.text.trim()), JSON.stringify(metaN));
  await hashTo(page, '#/section/' + encodeURIComponent(String(pads[withoutP].section)));
  const emptyPo = await page.evaluate(() => [...document.querySelectorAll('.row .mt')].filter((m) => /·\s*·|·\s*$|^\s*·/.test(m.textContent)).length + document.querySelectorAll('.row .mt .po:empty').length);
  check(tag + 'list rows of padas without a poet show no empty label', emptyPo === 0, emptyPo);
  const topPoet = poetNames.map((n) => [n, pads.filter((p) => p.poet === n).length]).sort((a, b) => b[1] - a[1]);
  const surName = poetNames.find((n) => /^સ[ૂુ]રદાસ$/.test(n)) || topPoet[0][0];
  for (const q of [surName, T.toDevanagari(surName), T.toRoman(surName, { capitalize: false })]) {
    await runQuery(page, q);
    const first = await page.evaluate(() => { const a = document.querySelector('#results .sgrp .row'); return a ? { href: a.getAttribute('href'), text: a.textContent } : null; });
    check(tag + 'search "' + q + '" offers the poet first ("' + surName + '")', first && first.href === '#/poet/' + encodeURIComponent(surName), JSON.stringify(first));
  }
  await page.click('[data-act="by"][data-v="' + surName + '"]');
  await page.waitForFunction(() => /by=/.test(location.hash));
  const narrowed = await page.evaluate(() => [...document.querySelectorAll('#rlist .row')].map((a) => decodeURIComponent(a.getAttribute('href').split('?')[0].replace('#/pad/', ''))));
  const uidPoet = {};
  pads.forEach((p, i) => { uidPoet[uids[i]] = p.poet; });
  check(tag + 'the results narrowed to the poet: only their padas', narrowed.length > 0 && narrowed.every((u) => uidPoet[u] === surName), narrowed.length);
  const rowPoet = await page.locator('#rlist .row .mt .po').first().innerText();
  check(tag + 'result rows name the poet in the small line', rowPoet === surName, rowPoet);
  if (opts.shots) await shot(page, 'redesign-search-poet-' + label.replace(/\W+/g, '-'));

  // 6. contrast: text against what is behind it, light, sepia and dark
  const cFaults = [];
  for (const theme of ['light', 'sepia', 'dark']) {
    await setPrefs(page, base, { script: 'gu', theme, size: 2 });
    await goto(page, base, '#/search?q=' + encodeURIComponent(words), true);
    await page.waitForSelector('#rlist .row');
    const pairs = [['#rlist .row .fl', 4.5], ['#rlist .row .mt', 4.5], ['#rlist .row .no', 4.5], ['#rlist .gh', 4.5], ['#rlist mark', 4.5], ['.tab:not(.on) span', 4.5], ['.tab.on span', 4.5], ['.sf input', 4.5]];
    for (const [sel, min] of pairs) {
      const c = await colours(page, sel);
      const r = c ? contrastOf(c.fg, c.bg) : 0;
      if (r < min) cFaults.push(theme + ' ' + sel + ' ' + r.toFixed(2));
    }
    await hashTo(page, '#/pad/' + encodeURIComponent(uids[mid]));
    for (const [sel, min] of [['#reader .pad-body .ln', 7], ['#reader .pad-head h1', 4.5], ['#reader .pad-head .meta', 4.5], ['.tl', 4.5], ['.bar .ttl span', 4.5], ['.pn .k', 4.5]]) {
      const c = await colours(page, sel);
      const r = c ? contrastOf(c.fg, c.bg) : 0;
      if (r < min) cFaults.push(theme + ' ' + sel + ' ' + r.toFixed(2));
    }
    await hashTo(page, '#/');
    for (const [sel, min] of [['.hero h1', 4.5], ['.hero .sub', 4.5], ['.goto h2', 4.5], ['.goto .btn', 4.5], ['.tile b', 4.5], ['.tile small', 4.5], ['.foot .links a', 4.5]]) {
      const c = await colours(page, sel);
      const r = c ? contrastOf(c.fg, c.bg) : 0;
      if (r < min) cFaults.push(theme + ' ' + sel + ' ' + r.toFixed(2));
    }
  }
  check(tag + 'contrast in three themes: pada text 7:1 or more (AAA), every other text 4.5:1 or more (AA)', !cFaults.length, cFaults.join('; '));

  // 7. the largest text size on a 320 px phone: nothing cut off, nothing overlapping, no sideways scroll
  if (!opts.webkit) {
    const small = await newPage(browserType, { ctx: { viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true }, bridge: true, origin });
    await goto(small.page, base, '');
    await small.page.waitForFunction(() => window.BOOK_KEYS, null, { timeout: 8000 });
    const lf = [];
    for (const sc of ['gu', 'hi', 'en', 'ia']) {
      await setPrefs(small.page, base, { script: sc, theme: 'light', size: SIZE_MAX });
      await goto(small.page, base, '#/', true);
      for (const h of ['#/', '#/search?q=' + encodeURIComponent(conv(words, sc, true)), '#/search?q=' + encodeURIComponent(surName), '#/favs', '#/settings', '#/poets', '#/sections', '#/pad/' + encodeURIComponent(uids[longest])]) {
        await hashTo(small.page, h);
        await small.page.waitForTimeout(30);
        (await layoutFaults(small.page, sc + ' ' + h)).forEach((x) => lf.push(x));
      }
      await hashTo(small.page, '#/pad/' + encodeURIComponent(uids[mid]));
      await small.page.click('[data-act="textsize"]');
      (await layoutFaults(small.page, sc + ' text size sheet')).forEach((x) => lf.push(x));
      await closeSheet(small.page);
    }
    check(tag + 'largest size at 320 px, 4 renderings, 9 screens: nothing cut off or overlapping, no sideways scroll', !lf.length, lf.slice(0, 4).join(' | '));
    await small.ctx.close();
  }

  // 8. dark appearance from the phone; the safe-area insets in the style sheet; the bar stays clear of the toolbar
  {
    const dk = await newPage(browserType, { ctx: Object.assign({}, ctxOpts, { colorScheme: 'dark' }), bridge: !opts.webkit, origin });
    await goto(dk.page, base, '');
    const d = await dk.page.evaluate(() => ({ cls: document.documentElement.className, bg: getComputedStyle(document.body).backgroundColor, tab: getComputedStyle(document.querySelector('.tabbar')).backgroundColor }));
    check(tag + 'dark appearance followed from the phone: dark page and dark bottom bar', /t-dark/.test(d.cls) && contrastOf('rgb(255,255,255)', d.bg) > 12 && contrastOf('rgb(255,255,255)', d.tab) > 12, JSON.stringify(d));
    if (opts.shots) {
      await shot(dk.page, 'redesign-dark-home-' + label.replace(/\W+/g, '-'));
    }
    await dk.ctx.close();
    const css = fs.readFileSync(path.join(WEB, 'css', 'app.css'), 'utf8');
    const rule = (sel) => { const m = css.match(new RegExp('\\n' + sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' \\{([^}]*)\\}')); return m ? m[1] : ''; };
    const safe = ['.tabbar', '.bar', '.hero', '.sheet', '.notice'].filter((sel) => !/safe-area-inset/.test(rule(sel)));
    const pageBottom = /var\(--tabh\)[^;]*safe-area-inset-bottom/.test(rule('.page, .reader, .prose'));
    check(tag + 'safe areas: the bottom bar, top bar, home header, sheets and notice keep clear of the notch and the home indicator; pages end above the bar', !safe.length && pageBottom, safe.join(' ') + ' ' + pageBottom);
  }
  // the last row of a long list can be scrolled clear of the bottom bar
  await setPrefs(page, base, { script: 'gu', theme: 'light', size: 2 });
  await goto(page, base, '#/first', true);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(80);
  const clear = await page.evaluate(() => { const rows = document.querySelectorAll('.list .row'); const last = rows[rows.length - 1].getBoundingClientRect(); const bar = document.querySelector('.tabbar').getBoundingClientRect(); return { last: Math.round(last.bottom), bar: Math.round(bar.top) }; });
  check(tag + 'the last row of a list scrolls clear of the bottom bar', clear.last <= clear.bar, JSON.stringify(clear));
  // the reader: labelled Favourite, Share and Text size, and Text size changes the reading size
  await hashTo(page, '#/pad/' + encodeURIComponent(uids[mid]));
  const tools = await page.locator('.tools .tl').allInnerTexts();
  const L = S.gu;
  check(tag + 'pada screen: Favourite, Share and Text size, each with its word', tools.map((x) => x.trim()).join('|') === [L.favShort, L.share, 'Aa\n' + L.textSizeBtn].join('|') || tools.length === 3 && tools[0].includes(L.favShort) && tools[1].includes(L.share) && tools[2].includes(L.textSizeBtn), tools.join(' | '));
  const rs0 = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--rs').trim());
  await page.click('[data-act="textsize"]');
  await page.click('.sheet [data-act="size"][data-v="1"]');
  const rs1 = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--rs').trim());
  await closeSheet(page);
  check(tag + 'Text size on the pada screen makes the text larger (' + rs0 + ' → ' + rs1 + ')', rs0 === '24px' && rs1 === '27px', rs0 + ' ' + rs1);
  const errs = log.errors;
  check(tag + 'no console errors, page errors or requests leaving the page', !errs.length && !log.offsite.length, errs.concat(log.offsite).slice(0, 3).join('; '));
  await ctx.close();
}

/* ---- ES2017 ------------------------------------------------------------------------------------------- */

function es2017() {
  let acorn = null;
  try { acorn = require('acorn'); } catch (e) { acorn = null; }
  const files = ['js/boot.js', 'js/env.js', 'js/lines.js', 'js/i18n.js', 'js/search.js', 'js/card.js', 'js/app.js', 'lib/translit.js'];
  if (!acorn) {
    check('ES2017 syntax (acorn not installed: npm install --prefix web/test acorn)', true, 'skipped');
    return;
  }
  const bad = [];
  files.forEach((f) => {
    try { acorn.parse(fs.readFileSync(path.join(WEB, f), 'utf8'), { ecmaVersion: 2017, sourceType: 'script' }); } catch (e) { bad.push(f + ': ' + e.message); }
  });
  check('all scripts parse as ES2017 (acorn)', !bad.length, bad.join('; '));
  const src = files.map((f) => fs.readFileSync(path.join(WEB, f), 'utf8')).join('\n');
  const apis = ['.replaceAll(', '.flat(', '.flatMap(', 'Object.fromEntries', '.at(-', 'structuredClone', 'Promise.allSettled', '.finally('];
  const I18N = (() => { const sb = { self: {} }; new Function('self', fs.readFileSync(path.join(WEB, 'js', 'i18n.js'), 'utf8'))(sb.self); return sb.self.YMI18n.strings; })();
  const missing = [];
  ['gu', 'hi', 'en'].forEach((l) => ['gu', 'hi', 'en'].forEach((o) => Object.keys(I18N[o]).forEach((k) => { if (!(k in I18N[l])) missing.push(l + '.' + k); })));
  check('every interface string exists in Gujarati, Hindi and English', !missing.length, missing.join(' '));
  check('no post-ES2017 library calls', !apis.some((a) => src.includes(a)), apis.filter((a) => src.includes(a)).join(' '));
}

/* ---- main --------------------------------------------------------------------------------------------- */

(async () => {
  const t0 = Date.now();
  es2017();
  Site.envUnit(check, require(path.join(WEB, 'js', 'env.js')));
  const srv = await startServer();
  const origin = 'http://127.0.0.1:' + srv.address().port;
  const browser = await chromium.launch();
  try {
    const fileBase = 'file://' + path.join(WEB, 'index.html');
    const httpBase = origin + '/index.html';
    if (SITE_ONLY) throw new Error('site only');
    if (WELCOME_ONLY) {
      await welcome(browser, 'chromium', httpBase, origin, {});
      await guide(browser, 'chromium', httpBase, origin, {});
      const wkb = await webkit.launch();
      try {
        await welcome(wkb, 'webkit iPhone 15', httpBase, origin, { webkit: true });
        await guide(wkb, 'webkit iPhone 15', httpBase, origin, { webkit: true });
      } finally { await wkb.close(); }
      throw new Error('welcome only');
    }
    if (MESSAGES_ONLY) {
      await messages(browser, 'chromium', httpBase, origin, {});
      await messages(browser, 'chromium 360', httpBase, origin, { width: 360, height: 740 });
      const wkb = await webkit.launch();
      try { await messages(wkb, 'webkit iPhone 15', httpBase, origin, { webkit: true }); } finally { await wkb.close(); }
      throw new Error('messages only');
    }
    if (FLOWS_ONLY) {
      await flows(browser, 'file', fileBase, null);
      throw new Error('flows only');
    }
    // --only NAME[,NAME]: one or more groups, in Chromium from the local server (for working on a test)
    const only = process.argv.indexOf('--only') > 0 ? process.argv[process.argv.indexOf('--only') + 1].split(',') : null;
    if (only) {
      const groups = { flows, regressions, lastPass, desktop };
      for (const g of only) {
        if (groups[g]) await groups[g](browser, 'http', httpBase, origin);
        else if (g === 'robustness') await robustness(browser, httpBase, origin, true);
        else if (g === 'redesign-file') await redesign(browser, 'chromium file', fileBase, null, {});
        else if ({ english, welcome, guide, messages, redesign }[g]) await { english, welcome, guide, messages, redesign }[g](browser, 'chromium', httpBase, origin, {});
      }
      throw new Error('flows only');
    }
    if (REDESIGN_ONLY) {
      await redesign(browser, 'chromium', httpBase, origin, { shots: true });
      const wkb = await webkit.launch();
      try { await redesign(wkb, 'webkit iPhone 15', httpBase, origin, { webkit: true }); } finally { await wkb.close(); }
      throw new Error('redesign only');
    }
    if (ENGLISH_ONLY) {
      await english(browser, 'chromium', httpBase, origin, {});
      const wkb = await webkit.launch();
      try { await english(wkb, 'webkit iPhone 15', httpBase, origin, { webkit: true }); } finally { await wkb.close(); }
      throw new Error('english only');
    }
    await flows(browser, 'file', fileBase, null);
    await flows(browser, 'http', httpBase, origin);
    await regressions(browser, 'file', fileBase, null);
    await regressions(browser, 'http', httpBase, origin);
    await lastPass(browser, 'file', fileBase, null);
    await lastPass(browser, 'http', httpBase, origin);
    await redesign(browser, 'chromium', httpBase, origin, { shots: !QUICK });
    await redesign(browser, 'chromium file', fileBase, null, {});
    await english(browser, 'chromium', httpBase, origin, {});
    await welcome(browser, 'chromium', httpBase, origin, {});
    await welcome(browser, 'chromium file', fileBase, null, {});
    await guide(browser, 'chromium', httpBase, origin, {});
    {
      const wkb = await webkit.launch();
      try {
        await redesign(wkb, 'webkit iPhone 15', httpBase, origin, { webkit: true });
        await english(wkb, 'webkit iPhone 15', httpBase, origin, { webkit: true });
        await welcome(wkb, 'webkit iPhone 15', httpBase, origin, { webkit: true });
        await guide(wkb, 'webkit iPhone 15', httpBase, origin, { webkit: true });
        await messages(wkb, 'webkit iPhone 15', httpBase, origin, { webkit: true });
      } finally { await wkb.close(); }
    }
    await messages(browser, 'chromium', httpBase, origin, {});
    await messages(browser, 'chromium 360', httpBase, origin, { width: 360, height: 740 });
    await desktop(browser, 'file', fileBase, null);
    await desktop(browser, 'http', httpBase, origin);
    await robustness(browser, httpBase, origin, true);
    await robustness(browser, fileBase, null, false);
    if (!QUICK) await gallery(browser, httpBase, origin);
  } catch (e) {
    if (!SITE_ONLY && !(ENGLISH_ONLY && e.message === 'english only') && !(WELCOME_ONLY && e.message === 'welcome only') && !(MESSAGES_ONLY && e.message === 'messages only') && !(REDESIGN_ONLY && e.message === 'redesign only') && !((FLOWS_ONLY || ONLY) && e.message === 'flows only')) check('test run completed', false, e.stack);
  } finally {
    await browser.close();
    srv.close();
  }
  // the published site: built into test/out/site, served like Cloudflare Pages, in WebKit (iPhone, iPad) and Chromium
  if (!ENGLISH_ONLY && !WELCOME_ONLY && !MESSAGES_ONLY && !REDESIGN_ONLY && !FLOWS_ONLY && !ONLY) await Site.siteTests({
    check, QUICK, layoutFaults, SCREENS, OUT, WEB, webkit, chromium, devices,
    buildSite: (dir) => require(path.join(WEB, 'build.js')).buildSite(dir),
    I18N: (() => { const sb = {}; new Function('self', fs.readFileSync(path.join(WEB, 'js', 'i18n.js'), 'utf8'))(sb); return sb.YMI18n.strings; })(),
    data: () => ({ title: BOOK.meta.title, uids, mid, longest, withLabel, sectionIds, ragaNames })
  }).catch((e) => check('site tests completed', false, e.stack));
  const report = { date: new Date().toISOString(), pads: pads.length, failures, seconds: Math.round((Date.now() - t0) / 1000), metrics, results };
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
  process.stdout.write('\n' + JSON.stringify(metrics, null, 1) + '\n');
  process.stdout.write('\n' + (results.length - failures) + ' passed, ' + failures + ' failed, ' + report.seconds + ' s\n');
  process.exit(failures ? 1 : 0);
})();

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

const WEB = path.resolve(__dirname, '..');
const ROOT = path.resolve(WEB, '..');
const SCREENS = path.join(__dirname, 'screens');
const OUT = path.join(__dirname, 'out');
const QUICK = process.argv.includes('--quick');
const SITE_ONLY = process.argv.includes('--site-only');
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
function conv(gu, sc, plain) { return sc === 'gu' ? gu : T.convert(gu, sc, sc === 'en' ? { capitalize: !plain } : undefined); }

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

async function newPage(browser, opts) {
  const ctx = await browser.newContext(Object.assign({ deviceScaleFactor: 1 }, opts.ctx));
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
  await page.click('[data-act="settings"]');
  if (shots) await shot(page, 'phone-sheet-settings-gu-light');
  await page.click('[data-act="set-script"][data-v="hi"]');
  await page.click('.sheet [data-act="close-sheet"]');
  const hiFirst = clean(await page.locator('#reader .pad-body [data-li]').first().innerText());
  check(tag + 'script switch to Hindi converts the text', hiFirst === clean(T.toDevanagari(bodyLines[0][0].t)), hiFirst);
  check(tag + 'interface follows the script (Hindi)', (await page.locator('.bar .ttl span').innerText()).startsWith('पद'));
  if (shots) await shot(page, 'phone-pad-hi-light');
  if (!QUICK) {
    const swHi = await sweep('hi');
    check(tag + 'every pada renders in Hindi', !swHi.fails.length, swHi.fails.slice(0, 5).join('; '));
  }
  await hashTo(page, '#/pad/' + encodeURIComponent(uids[0]));
  await page.click('[data-act="settings"]');
  await page.click('[data-act="set-script"][data-v="en"]');
  await page.click('.sheet [data-act="close-sheet"]');
  const enFirst = clean(await page.locator('#reader .pad-body [data-li]').first().innerText());
  check(tag + 'script switch to Hinglish converts the text', enFirst === clean(T.toRoman(bodyLines[0][0].t)), enFirst);
  check(tag + 'interface follows the script (English)', (await page.locator('.bar .ttl span').innerText()).startsWith('Pada'));
  if (shots) await shot(page, 'phone-pad-en-light');
  if (!QUICK) {
    const swEn = await sweep('en');
    check(tag + 'every pada renders in Hinglish', !swEn.fails.length, swEn.fails.slice(0, 5).join('; '));
  }

  // second script under each line
  await hashTo(page, '#/pad/' + encodeURIComponent(uids[mid]));
  await page.click('[data-act="settings"]');
  await page.click('[data-act="set-second"][data-v="gu"]');
  await page.click('.sheet [data-act="close-sheet"]');
  const n2 = await page.locator('#reader .ln2').count();
  check(tag + 'second script shown under each line', n2 === bodyLines[mid].length, n2 + ' / ' + bodyLines[mid].length);
  if (shots) await shot(page, 'phone-pad-en-second-gu-light');
  await page.click('[data-act="settings"]');
  await page.click('[data-act="set-second"][data-v=""]');
  await page.click('[data-act="set-script"][data-v="gu"]');
  await page.click('.sheet [data-act="close-sheet"]');

  // search in three scripts, spelling variants, numbers, highlights
  const target = 0;
  const words = firstLine(target).split(/\s+/).slice(0, 3).join(' ');
  const searchCases = [
    ['gu', words],
    ['hi', T.toDevanagari(words)],
    ['en', T.toRoman(words, { capitalize: false })]
  ];
  const lat = [];
  for (const [sc, q] of searchCases) {
    await hashTo(page, '#/');
    await page.click('[data-act="open-search"]');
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
  await page.click('[data-act="settings"]');
  await page.click('[data-act="set-theme"][data-v="sepia"]');
  await page.click('[data-act="size"][data-v="1"]');
  await page.click('[data-act="keep-on"]');
  await page.click('.sheet [data-act="close-sheet"]');
  await page.reload();
  await page.waitForSelector('#reader');
  const st = await page.evaluate(() => ({ cls: document.documentElement.className, rs: document.documentElement.style.getPropertyValue('--rs'), fav: document.querySelector('[data-act="fav"]').getAttribute('aria-pressed') }));
  check(tag + 'theme, size and favourite survive a reload', /(^| )t-sepia( |$)/.test(st.cls) && st.rs === '23.5px' && st.fav === 'true', st);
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
  await page.click('[data-act="settings"]');
  await page.click('[data-act="set-theme"][data-v="light"]');
  await page.click('[data-act="size"][data-v="-1"]');
  await page.click('[data-act="keep-on"]');
  await page.click('.sheet [data-act="close-sheet"]');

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
  const cardCases = [['gu', mid, 'pothi'], ['hi', mid, 'maroon'], ['en', mid, 'plain'], ['gu', longest, 'pothi'], ['en', longest, 'pothi']];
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
  for (const sc of ['gu', 'hi', 'en']) {
    await setScript(page, sc);
    for (const h of ['#/', '#/sections', '#/ragas', '#/first', '#/favs', '#/recent', '#/search?q=' + encodeURIComponent(words), '#/about',
      '#/pad/' + encodeURIComponent(uids[longest]), '#/pad/' + encodeURIComponent(uids[mid]), '#/front/0']) {
      await hashTo(page, h);
      const r = await noHScroll(page, sc + ' ' + h);
      if (!r.ok) overflow.push(r.label + ' ' + JSON.stringify(r.w));
    }
  }
  check(tag + 'no horizontal scrolling on any screen (3 scripts)', !overflow.length, overflow.slice(0, 3).join('; '));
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
  await page.click('[data-act="settings"]').catch(async () => {
    await hashTo(page, '#/');
    await page.click('[data-act="settings"]');
  });
  await page.click('[data-act="set-script"][data-v="' + sc + '"]');
  await page.click('.sheet [data-act="close-sheet"]');
}

/* ---- themes × scripts screenshots, desktop, robustness ------------------------------------------------ */

async function gallery(browser, base, origin) {
  const { ctx, page, log } = await newPage(browser, { ctx: { viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true }, bridge: true, origin });
  await goto(page, base, '');
  await useBookOf(page);
  const padLabel = withLabel >= 0 ? withLabel : mid;
  for (const theme of ['light', 'sepia', 'dark']) {
    for (const sc of ['gu', 'hi', 'en']) {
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
    await page.click('[data-act="settings"]');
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
  await page.tap('.search-cta');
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
  await page.tap('.bar [data-act="settings"]');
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
    await c2.page.waitForSelector('.search-cta');
    await c2.page.tap('.search-cta');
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
// targets under 44 px, horizontal scrolling. Ellipsis on purpose (bar subtitles, two-line clamps) is not a fault;
// the bar's main title on a pada screen (the pada number) must be whole.
async function layoutFaults(page, label) {
  return page.evaluate((lab) => {
    const out = [];
    const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
    const name = (e) => (e.className && typeof e.className === 'string' ? '.' + e.className.split(' ')[0] : e.tagName.toLowerCase()) + ' "' + (e.textContent || '').trim().slice(0, 16) + '"';
    if (document.documentElement.scrollWidth > window.innerWidth || document.body.scrollWidth > window.innerWidth) out.push(lab + ': horizontal scroll');
    const textBoxes = '.tile b, .tile small, .seg button, .act, .btn, .letters a, .row .no, .row .ct, .row .sn, .chip, .themes button, .r-actions button, .tog, .sheet .sh h2, .hero .inv, .hero h1, .sec-sub, .row .sub, .grp, .sizes .ib, #reader .pad-head h1';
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
    document.querySelectorAll('.bar, .row, .tiles, .actions, .seg, .themes, .sizes, .btnrow, .pn, .hero .top').forEach((g) => groups.push([...g.children].filter(vis)));
    document.querySelectorAll('.tile').forEach((t) => groups.push([t.querySelector('.ti'), t.querySelector('b'), t.querySelector('small')].filter(Boolean)));
    groups.forEach((kids) => {
      for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++) if (overlap(kids[i], kids[j])) out.push(lab + ': ' + name(kids[i]) + ' overlaps ' + name(kids[j]));
    });
    const targets = '.bar button, .bar a, .bar input, .hero .ib, .search-cta, .tile, .list .row, .letters a, .sheet button, .r-actions button, .pn a, .foot .links a, .sect-h a, .chip, .more';
    document.querySelectorAll(targets).forEach((e) => {
      if (!vis(e)) return;
      const r = e.getBoundingClientRect();
      if (r.height < 44 - 0.5 || r.width < 44 - 0.5) out.push(lab + ': touch target ' + name(e) + ' ' + Math.round(r.width) + '×' + Math.round(r.height));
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
    const probes = [['#/sections', '.list .row .fl', 17], ['#/sections', '.bar .ttl', 18], ['#/sections', '.row .mt', 13.5], ['#/', '.tile b', 17],
      ['#/', '.search-cta', 16], ['#/', '.hero h1', 27], ['#/first', '.letters a', 17], ['#/search?q=radha', '.bar .sf input', 17]];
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
    check(tag + 'default size: interface font sizes as before (' + probes.length + ' probes)', !offDefault.length, offDefault.map((x) => x.sel + ' ' + x.got).join('; '));
    const k = 30 / 21;
    const offMax = atMax.filter((x) => Math.abs(x.got - x.px * k) > 0.05);
    check(tag + 'largest size: lists, index, search, tiles, bar scale by 30/21', !offMax.length, offMax.map((x) => x.sel + ' ' + x.got + ' ≠ ' + (x.px * k).toFixed(2)).join('; '));
    await setPrefs(page, base, { script: 'en', theme: 'light', size: SIZE_MAX });
    await goto(page, base, '#/pad/' + encodeURIComponent(uids[mid]), true);
    const rs = await page.evaluate(() => ({ gu: getComputedStyle(document.documentElement).getPropertyValue('--rs').trim(), en: parseFloat(getComputedStyle(document.getElementById('reader')).fontSize) }));
    await page.click('[data-act="settings"]');
    const dots = await page.locator('.sheet .sizes .dots i').count();
    const maxed = await page.locator('.sheet [data-act="size"][data-v="1"]').isDisabled();
    await page.evaluate(() => window.onAndroidBack());
    check(tag + 'sixth reading size: 30 px (Hinglish ' + rs.en.toFixed(1) + ' px), six steps, "larger" disabled at the last', rs.gu === '30px' && Math.abs(rs.en - 27.9) < 0.05 && dots === 6 && maxed, JSON.stringify({ rs, dots, maxed }));

    // every screen and sheet at 320 px and at 412 px, at the two largest sizes, in three scripts
    const c2 = await newPage(browser, { ctx: { viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true }, bridge: true, origin });
    const faults = [];
    const secWithSub = (BOOK.sections || []).find((x) => x.sub) || BOOK.sections[0];
    let screens = 0;
    for (const width of [320, 412]) {
      await c2.page.setViewportSize({ width, height: width === 320 ? 640 : 915 });
      for (const size of [SIZE_MAX - 1, SIZE_MAX]) {
        for (const sc of ['gu', 'hi', 'en']) {
          if (width === 412 && size !== SIZE_MAX) continue;
          await goto(c2.page, base, '', true);
          await setPrefs(c2.page, base, { script: sc, theme: 'light', size });
          await c2.page.evaluate((u) => { localStorage.setItem('ym.recent.v1', JSON.stringify(u)); localStorage.setItem('ym.last.v1', JSON.stringify({ uid: u[0], y: 0 })); }, [uids[mid], uids[0], uids[longest]]);
          await goto(c2.page, base, '#/', true);
          const lab = width + ' ' + sc + ' size ' + size + ' ';
          for (const h of ['#/', '#/sections', '#/section/' + encodeURIComponent(secWithSub.id), '#/ragas', '#/first', '#/favs', '#/recent', '#/about',
            '#/search?q=' + encodeURIComponent('shri vallabh'), '#/search', '#/search?q=qqqqxxxzzz', '#/pad/' + encodeURIComponent(uids[mid]), '#/pad/' + encodeURIComponent(uids[longest]), '#/front/0']) {
            await hashTo(c2.page, h);
            await c2.page.waitForTimeout(20);
            faults.push(...(await layoutFaults(c2.page, lab + h)));
            screens++;
          }
          await hashTo(c2.page, '#/pad/' + encodeURIComponent(uids[withLabel >= 0 ? withLabel : mid]));
          for (const [open, name] of [['.bar [data-act="settings"]', 'settings'], ['.bar [data-act="share"]', 'share'], ['.r-actions [data-act="share-image"]', 'image'], ['.r-actions [data-act="report"]', 'report']]) {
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
        await c2.page.click('.bar [data-act="settings"]');
        await shot(c2.page, 'size-5-320-settings-' + sc);
      }
    }
    check(tag + 'two largest sizes, 320 and 412 px, 3 scripts (' + screens + ' screens and sheets): no horizontal scroll, cut-off text, overlap or target under 44 px', !faults.length, faults.slice(0, 4).join('; '));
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
    await c3.page.click('[data-act="settings"]');
    const pressed = await c3.page.locator('.sheet [data-act="set-theme"][aria-pressed="true"]').getAttribute('data-v');
    await c3.page.click('.sheet [data-act="set-theme"][data-v="light"]');
    await c3.page.reload();
    await c3.page.waitForSelector('.hero');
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
    for (const sc of ['gu', 'hi', 'en']) {
      await setPrefs(page, base, { script: sc, size: 2 });
      await goto(page, base, '#/pad/' + encodeURIComponent(uids[notePi]), true);
      const words = { gu: nb.t, hi: nb.hi, en: nb.en }[sc];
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
    for (const sc of ['gu', 'hi', 'en']) {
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
    for (const sc of ['gu', 'en']) {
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
    for (const sc of ['gu', 'hi', 'en']) {
      await setPrefs(page, base, { script: sc, size: 2 });
      await goto(page, base, '#/', true);
      const sub = (await page.locator('.tile small').allInnerTexts())[2];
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
    await flows(browser, 'file', fileBase, null);
    await flows(browser, 'http', httpBase, origin);
    await regressions(browser, 'file', fileBase, null);
    await regressions(browser, 'http', httpBase, origin);
    await lastPass(browser, 'file', fileBase, null);
    await lastPass(browser, 'http', httpBase, origin);
    await desktop(browser, 'file', fileBase, null);
    await desktop(browser, 'http', httpBase, origin);
    await robustness(browser, httpBase, origin, true);
    await robustness(browser, fileBase, null, false);
    if (!QUICK) await gallery(browser, httpBase, origin);
  } catch (e) {
    if (!SITE_ONLY) check('test run completed', false, e.stack);
  } finally {
    await browser.close();
    srv.close();
  }
  // the published site: built into test/out/site, served like Cloudflare Pages, in WebKit (iPhone, iPad) and Chromium
  await Site.siteTests({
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

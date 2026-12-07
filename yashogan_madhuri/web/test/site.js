/*
 * web/test/site.js: tests of the published web site (DESIGN.md contract 4), run by web/test/run.js.
 *
 *   serveSite(dir)   a small static server that behaves like static Cloudflare Pages hosting (what
 *                    `wrangler pages deploy` publishes) for what matters here: it applies the site's _headers file,
 *                    answers /index.html with a 308 redirect to /, /privacy.html with one to /privacy (which is
 *                    answered with privacy.html), and answers a missing path with the root page and status 200.
 *                    That is the harder host for the service worker. The published site is not served this way:
 *                    tools/deploy_site.py publishes a worker that answers /index.html and /privacy.html directly
 *                    (200), and a missing path, /privacy included, with 404 (checked live: web/README.md).
 *                    srv.offline = true drops every connection, which is how the tests take the network away
 *                    (Playwright WebKit's setOffline(true) also breaks pages served by the service worker,
 *                    research/IOS_RESEARCH.md §3); srv.state.drop(path) drops the connections of some paths only.
 *   envUnit(check)   js/env.js on fixed user-agent strings of real browsers (Playwright's iPhone presets send user
 *                    agents no iPhone sends, so the branches are tested here).
 *   siteTests(ctx)   the built site in WebKit with iPhone and iPad emulation, and in Chromium.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.ttf': 'font/ttf', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8', '.png': 'image/png',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json' };

/* ---- the Cloudflare-like server ----------------------------------------------------------------------- */

// _headers rules: [{re, set: [[name, value]], detach: [name]}] (Cloudflare Pages format).
function parseHeaders(text) {
  const rules = [];
  let cur = null;
  text.split('\n').forEach((line) => {
    if (!line.trim() || /^\s*#/.test(line)) return;
    if (!/^\s/.test(line)) {
      const pat = line.trim();
      const re = new RegExp('^' + pat.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/:[A-Za-z]\w*/g, '[^/]+') + '$');
      cur = { pattern: pat, re, set: [], detach: [] };
      rules.push(cur);
      return;
    }
    const l = line.trim();
    if (l.startsWith('!')) cur.detach.push(l.slice(1).trim().toLowerCase());
    else {
      const i = l.indexOf(':');
      cur.set.push([l.slice(0, i).trim(), l.slice(i + 1).trim()]);
    }
  });
  return rules;
}

function serveSite(dir) {
  const rules = parseHeaders(fs.readFileSync(path.join(dir, '_headers'), 'utf8'));
  const state = { offline: false, hits: [], offlineHits: [] };
  const srv = http.createServer((req, res) => {
    const u = decodeURIComponent(req.url.split('?')[0]);
    if (state.offline) {
      state.offlineHits.push(u);
      req.socket.destroy();
      return;
    }
    state.hits.push(u);
    if (state.drop && state.drop(u)) {
      req.socket.destroy();
      return;
    }
    if (u === '/index.html' || u === '/index') {
      res.writeHead(308, { Location: '/' });
      res.end();
      return;
    }
    // static Cloudflare Pages hosting: /name.html is redirected to /name, and /name is answered with name.html
    if (/\.html$/.test(u) && fs.existsSync(path.join(dir, u))) {
      res.writeHead(308, { Location: u.replace(/\.html$/, '') });
      res.end();
      return;
    }
    let file = path.join(dir, u.endsWith('/') ? u + 'index.html' : (/\/[^/.]+$/.test(u) && fs.existsSync(path.join(dir, u + '.html')) ? u + '.html' : u));
    if (!file.startsWith(dir) || path.basename(file) === '_headers' || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      file = path.join(dir, 'index.html'); // no 404.html: the root page, status 200, as static Pages hosting does
    }
    const headers = {};
    rules.forEach((r) => {
      if (!r.re.test(u)) return;
      r.detach.forEach((n) => { Object.keys(headers).forEach((k) => { if (k.toLowerCase() === n) delete headers[k]; }); });
      r.set.forEach(([n, v]) => { headers[n] = headers[n] ? headers[n] + ', ' + v : v; });
    });
    headers['Content-Type'] = MIME[path.extname(file)] || 'application/octet-stream';
    res.writeHead(200, headers);
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => srv.listen(0, '127.0.0.1', () => {
    srv.state = state;
    resolve(srv);
  }));
}

function fetchRaw(origin, p) {
  return new Promise((resolve, reject) => {
    http.get(origin + p, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    }).on('error', reject);
  });
}

/* ---- user agents ---------------------------------------------------------------------------------------- */

const UA = {
  // Safari on iOS 26 freezes the OS token (18_6); only Version/26 tells it from 27
  safari26: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1',
  safari27: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.1 Mobile/15E148 Safari/604.1',
  safari17: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  ipadDesktop: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15',
  ipad17: 'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  chromeIOS: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
  firefoxIOS: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/133.0 Mobile/15E148 Safari/605.1.15',
  edgeIOS: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 EdgiOS/131.2903.68 Mobile/15E148 Safari/605.1.15',
  instagram: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 361.0.0.35.82 (iPhone14,5; iOS 18_6; en_GB; en-GB; scale=3.00; 1170x2532; 674117118) NW/3',
  facebook: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/490.0.0.40.109;FBBV/671234567;FBDV/iPhone14,5;FBMD/iPhone;FBSN/iOS;FBSV/18.6;FBSS/3;FBID/phone;FBLC/en_GB;FBOP/5]',
  googleApp: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) GSA/350.0.698229410 Mobile/15E148 Safari/604.1',
  androidChrome: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  macSafari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15'
};

function envUnit(check, Env) {
  const web = { protocol: 'https:', hostname: 'yashogan.pages.dev', maxTouchPoints: 5 };
  const d = (ua, more) => Env.detect(Object.assign({ ua }, web, more || {}));
  const cases = [
    ['Safari 26 on iPhone (frozen OS token 18_6)', d(UA.safari26), { ios: true, ipad: false, safari: 26, install: 'ios-safari', standalone: false, secure: true }],
    ['Safari 27 on iPhone', d(UA.safari27), { safari: 27, install: 'ios-safari' }],
    ['Safari 17 on iPhone', d(UA.safari17), { safari: 17, install: 'ios-safari' }],
    ['iPad in desktop mode (Mac UA, touch)', d(UA.ipadDesktop), { ios: true, ipad: true, safari: 26, install: 'ios-safari' }],
    ['iPad with an iPad UA', d(UA.ipad17), { ios: true, ipad: true, safari: 17 }],
    ['a Mac (Mac UA, no touch)', d(UA.macSafari, { maxTouchPoints: 0 }), { ios: false, install: 'none' }],
    ['Chrome on iPhone', d(UA.chromeIOS), { otherBrowser: 'chrome', safari: 0, install: 'ios-other' }],
    ['Firefox on iPhone', d(UA.firefoxIOS), { otherBrowser: 'firefox', install: 'ios-other' }],
    ['Edge on iPhone', d(UA.edgeIOS), { otherBrowser: 'edge', install: 'ios-other' }],
    ['Instagram in-app browser', d(UA.instagram), { inApp: true, install: 'in-app', safari: 0 }],
    ['Facebook in-app browser', d(UA.facebook), { inApp: true, install: 'in-app' }],
    ['Google app', d(UA.googleApp), { inApp: true, install: 'in-app' }],
    ['Home Screen app: navigator.standalone', d(UA.safari26, { standalone: true }), { standalone: true, install: 'none' }],
    ['Home Screen app: display-mode fullscreen (iOS, WebKit bug 264218)', d(UA.safari26, { displayFullscreen: true }), { standalone: true, install: 'none' }],
    ['Home Screen app: display-mode standalone', d(UA.safari27, { displayStandalone: true }), { standalone: true, install: 'none' }],
    ['Chrome on Android', d(UA.androidChrome), { ios: false, install: 'none', secure: true }],
    ['inside the app (bridge)', d(UA.safari26, { bridge: true }), { host: 'bridge', secure: false, install: 'none' }],
    ['a file from disk', d(UA.safari26, { protocol: 'file:', hostname: '' }), { host: 'file', secure: false, install: 'none' }],
    ['http on localhost', d(UA.safari26, { protocol: 'http:', hostname: 'localhost' }), { secure: true }],
    ['http on 127.0.0.1', d(UA.safari26, { protocol: 'http:', hostname: '127.0.0.1' }), { secure: true }],
    ['http on a LAN address', d(UA.safari26, { protocol: 'http:', hostname: '192.168.1.5' }), { secure: false }]
  ];
  const bad = [];
  cases.forEach(([name, got, exp]) => {
    Object.keys(exp).forEach((k) => { if (got[k] !== exp[k]) bad.push(name + ': ' + k + ' = ' + got[k] + ', expected ' + exp[k]); });
  });
  check('[env] where the page runs, on ' + cases.length + ' fixed user agents (Safari 17/26/27, iPad, Chrome/Firefox/Edge on iOS, in-app, Home Screen, bridge, file)', !bad.length, bad.join('; '));
}

/* ---- the site in WebKit and Chromium ------------------------------------------------------------------ */

// Recorded instead of the system share sheet and clipboard: what they were given, and whether the tap's
// activation was still there at the call (Safari refuses a share without it).
const STUBS = `
  window.__shares = [];
  window.__clip = [];
  window.__downloads = [];
  window.__csp = [];
  document.addEventListener('securitypolicyviolation', function (e) { window.__csp.push(e.violatedDirective + ' ' + e.blockedURI); });
  var active = function () { return navigator.userActivation ? navigator.userActivation.isActive : null; };
  Object.defineProperty(navigator, 'share', { configurable: true, value: function (data) {
    window.__shares.push({ title: data.title, text: data.text, active: active(),
      files: (data.files || []).map(function (f) { return { name: f.name, type: f.type, size: f.size }; }) });
    window.__lastFiles = data.files || [];
    return Promise.resolve();
  } });
  Object.defineProperty(navigator, 'canShare', { configurable: true, value: function (data) {
    return !(data && data.files && window.__noFileShare);
  } });
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: function (t) {
    window.__clip.push({ text: t, active: active() });
    return Promise.resolve();
  } } });
  var click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (this.hasAttribute('download')) { window.__downloads.push(this.getAttribute('download')); return; }
    return click.call(this);
  };
`;
const NO_FILE_SHARE = 'window.__noFileShare = true;';
const STANDALONE = "Object.defineProperty(Navigator.prototype, 'standalone', { configurable: true, get: function () { return true; } });";
const touchPoints = (n) => "Object.defineProperty(Navigator.prototype, 'maxTouchPoints', { configurable: true, get: function () { return " + n + '; } });';

async function siteTests(c) {
  const { check, QUICK, layoutFaults, SCREENS, webkit, chromium, devices, buildSite } = c;
  const D = c.data();
  const t0 = Date.now();
  const dir = path.join(c.OUT, 'site');
  const built = buildSite(dir);
  const srv = await serveSite(dir);
  const origin = 'http://127.0.0.1:' + srv.address().port;
  const base = origin + '/';

  /* the folder and the headers */
  {
    const listed = [];
    const walk = (d, rel) => fs.readdirSync(d).forEach((n) => {
      const f = path.join(d, n);
      const r = rel ? rel + '/' + n : n;
      if (fs.statSync(f).isDirectory()) walk(f, r); else listed.push(r);
    });
    walk(dir, '');
    const leaked = listed.filter((f) => /(^|\/)test\/|\.md$|^build\.js$|(^|\/)\./.test(f));
    check('[site] no tests, notes or build script in the site (' + listed.length + ' files)', !leaked.length, leaked.join(' '));
    const expectPrecache = ['./'].concat(listed.filter((f) => f !== 'index.html' && f !== 'sw.js' && f !== '_headers')).sort();
    check('[site] sw.js precaches every file of the site (index.html as ./)', JSON.stringify(built.files.slice().sort()) === JSON.stringify(expectPrecache),
      expectPrecache.filter((f) => !built.files.includes(f)).join(' '));
    const ht = fs.readFileSync(path.join(dir, '_headers'), 'utf8');
    const rules = parseHeaders(ht);
    check('[site] _headers: ' + rules.length + ' rules (≤ 100), every line < 2,000 characters', rules.length <= 100 && ht.split('\n').every((l) => l.length < 2000));
    const home = await fetchRaw(origin, '/');
    const html = home.body.toString('utf8');
    const meta = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)[1];
    check('[site] CSP header = the page\'s meta CSP + frame-ancestors', home.headers['content-security-policy'] === meta + "; frame-ancestors 'none'", home.headers['content-security-policy']);
    check('[site] noindex: X-Robots-Tag header and robots meta', /noindex/.test(home.headers['x-robots-tag'] || '') && /<meta name="robots" content="noindex/.test(html));
    const swr = await fetchRaw(origin, '/sw.js');
    check('[site] sw.js is sent with Cache-Control: no-cache', swr.headers['cache-control'] === 'no-cache', swr.headers['cache-control']);
    check('[site] the site page registers the worker (meta ym-sw); web/index.html does not', /<meta name="ym-sw" content="sw.js">/.test(html) &&
      !/ym-sw/.test(fs.readFileSync(path.join(c.WEB, 'index.html'), 'utf8')));
    {
      // privacy.html: three languages, the statement of About on the web and of the apps, noindex, a link back
      const I = c.I18N;
      const red2 = await fetchRaw(origin, '/privacy.html');
      const pr = await fetchRaw(origin, '/privacy');
      const ph = pr.body.toString('utf8');
      const unesc = (x) => x.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
      const sec = (l) => { const m = new RegExp('<section lang="' + l + '"[^>]*>([\\s\\S]*?)</section>').exec(ph); return m ? unesc(m[1]) : ''; };
      const bad = [];
      ['en', 'gu', 'hi'].forEach((l) => {
        const t = sec(l);
        if (!t) bad.push(l + ' missing');
        if (t.indexOf(I[l].aboutPrivacyWeb) < 0) bad.push(l + ': not the web statement');
        if (t.indexOf(I[l].aboutPrivacy) < 0) bad.push(l + ': not the apps\' statement');
        if (!/Cloudflare Pages/.test(t) || !/IP/.test(t)) bad.push(l + ': no word on the host');
        if (!/<a href="\.\/">/.test(t)) bad.push(l + ': no link back to the book');
      });
      if (!/<meta name="robots" content="noindex/.test(ph) || !/noindex/.test(pr.headers['x-robots-tag'] || '')) bad.push('not noindex');
      if (/@|mailto:|https?:\/\/|TODO|XXX|\[[A-Za-z ]+\]/.test(ph.replace(/<meta http-equiv[^>]+>/, ''))) bad.push('an address, contact or placeholder');
      if (pr.headers['content-security-policy'] !== home.headers['content-security-policy']) bad.push('another CSP');
      if (fs.existsSync(path.join(c.WEB, 'privacy.html'))) bad.push('web/privacy.html exists (the apps would carry it)');
      if (/privacy\.html/.test(fs.readFileSync(path.join(c.WEB, 'js', 'app.js'), 'utf8'))) bad.push('the reader links to it');
      if (!built.files.includes('privacy.html')) bad.push('not saved by the worker');
      check('[site] privacy.html: English, Gujarati and Hindi, the web and the apps\' statements and the host, a link back, noindex, no address or placeholder, saved by the worker, not in web/ (as static Pages hosting: ' + red2.status + ' to ' + red2.headers.location + ')',
        !bad.length && red2.status === 308 && pr.status === 200, bad.join('; '));
    }
    await workerRoutes(c, dir);
    const red = await fetchRaw(origin, '/index.html');
    check('[site] test server behaves like static Cloudflare Pages hosting (308 for /index.html, root page for a missing path)', red.status === 308 && (await fetchRaw(origin, '/nope.js')).status === 200);
  }

  const browser = await webkit.launch();
  const wk = (device, opts) => newSitePage(browser, Object.assign({}, devices[device], opts && opts.ctx), origin, opts);
  const allLogs = [];
  try {
    /* 1. iPhone 15, Safari 26: offline after one load */
    {
      const P = await wk('iPhone 15', { ctx: { userAgent: UA.safari26 } });
      allLogs.push(P.log);
      const { page } = P;
      await open(page, base);
      const t1 = Date.now();
      await page.waitForFunction(() => window.YM_SW.state === 'ready', null, { timeout: 60000 });
      const sw = await page.evaluate(async () => ({ controlled: !!navigator.serviceWorker.controller, caches: await caches.keys(),
        cached: (await (await caches.open((await caches.keys())[0])).keys()).length }));
      check('[webkit iPhone] the service worker installs and controls the first page (' + (Date.now() - t1) + ' ms): ' + sw.cached + ' files cached',
        sw.controlled && sw.caches.length === 1 && sw.cached === built.files.length, JSON.stringify(sw));
      const toastSeen = await page.evaluate(() => { const e = document.querySelector('.toast'); return e ? e.textContent : ''; });
      check('[webkit iPhone] "ready to use offline" is said once the worker is active', /ઇન્ટરનેટ વિના/.test(toastSeen), toastSeen);

      srv.state.offline = true;
      srv.state.offlineHits = [];
      await page.reload();
      await page.waitForSelector('.hero', { timeout: 15000 });
      const routes = ['#/sections', '#/section/' + encodeURIComponent(D.sectionIds[0]), '#/ragas', '#/raga/' + encodeURIComponent(D.ragaNames[0]),
        '#/first', '#/favs', '#/recent', '#/about', '#/front/0', '#/pad/' + encodeURIComponent(D.uids[D.mid]),
        '#/pad/' + encodeURIComponent(D.uids[D.longest]), '#/search?q=' + encodeURIComponent('shri vallabh')];
      const bad = [];
      for (const h of routes) {
        await page.goto(base + h);
        await page.waitForSelector('#app .bar', { timeout: 10000 }).catch(() => bad.push(h));
        if (h.startsWith('#/search')) {
          await page.waitForSelector('#rlist .row', { timeout: 10000 }).catch(() => bad.push(h + ' (no results)'));
        }
        if (await page.locator('.empty h2').count() && !/favs|recent/.test(h)) bad.push(h + ' (empty)');
      }
      check('[webkit iPhone, offline] every route loads from the cache (' + routes.length + ' screens, search with results)', !bad.length, bad.join(' '));
      {
        // About in a browser: the web statement, not the apps' "does not use the internet"
        await page.goto(base + '#/about');
        await page.waitForSelector('#privacy');
        const about = await page.locator('#privacy').innerText();
        const I = c.I18N;
        const got = [];
        for (const p of ['privacy.html', 'privacy']) {
          await page.goto(base + p);
          got.push(await page.locator('section[lang="hi"] p').first().innerText().catch(() => ''));
        }
        check('[webkit iPhone, offline] About in the browser gives the web statement; privacy.html (and /privacy) open from the cache',
          about === I.gu.aboutPrivacyWeb && got.every((x) => x === I.hi.aboutPrivacyWeb), JSON.stringify([about.slice(0, 40)].concat(got.map((x) => x.slice(0, 30)))));
      }
      const fonts = await page.evaluate(async () => {
        await Promise.all(['YM Gujarati', 'YM Devanagari', 'YM Latin'].map((f) => document.fonts.load('400 20px "' + f + '"', f === 'YM Devanagari' ? 'क' : (f === 'YM Gujarati' ? 'ક' : 'A'))));
        return [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/"/g, '') + ' ' + f.weight);
      });
      check('[webkit iPhone, offline] Gujarati, Devanagari and Latin fonts load from the cache', ['YM Gujarati 400', 'YM Devanagari 400', 'YM Latin 400'].every((f) => fonts.includes(f)), fonts.join(', '));
      await page.goto(base + '#/pad/' + encodeURIComponent(D.uids[D.mid]));
      await page.waitForSelector('#reader');
      await page.click('.r-actions [data-act="share-image"]');
      await page.waitForSelector('#cardimg', { timeout: 30000 });
      const card = await page.evaluate(() => ({ w: window.YM_LAST_CARD.width, h: window.YM_LAST_CARD.height }));
      check('[webkit iPhone, offline] the share card is drawn (' + card.w + '×' + card.h + ')', card.w === 1080 && card.h >= 1350);
      const hits = srv.state.offlineHits.filter((u) => u !== '/sw.js');
      check('[webkit iPhone, offline] nothing but the worker\'s own update check asked the network', !hits.length, hits.join(' '));
      srv.state.offline = false;
      await P.ctx.close();
    }

    /* 1b. a new deployment: the update waits, a reload offline still opens the book, the switch is whole */
    {
      const dir2 = path.join(c.OUT, 'site-update');
      fs.rmSync(dir2, { recursive: true, force: true });
      fs.cpSync(dir, dir2, { recursive: true });
      // the reader starts from a version without privacy.html (as the one published before it was added, 91090b3f687b)
      const swFile = path.join(dir2, 'sw.js');
      fs.rmSync(path.join(dir2, 'privacy.html'));
      // ... and with a worker published before the page asked workers for their version: it answers nothing, so the
      // first update below is announced after the page's short wait for an answer
      fs.writeFileSync(swFile, withoutVersionAnswer(fs.readFileSync(swFile, 'utf8')).replace(/,\n  "privacy\.html"/, '').replace(/VERSION = '\w+'/, "VERSION = '000000000001'"));
      const srv2 = await serveSite(dir2);
      const origin2 = 'http://127.0.0.1:' + srv2.address().port;
      const base2 = origin2 + '/';
      const P = await newSitePage(browser, Object.assign({}, devices['iPhone 15'], { userAgent: UA.safari26 }), origin2);
      allLogs.push(P.log);
      const { page } = P;
      // a deployment: one file changes, and with it the version of sw.js (every occurrence, as build.js writes it)
      const deploy = (tag, change) => {
        change();
        const swPath = path.join(dir2, 'sw.js');
        const sw = fs.readFileSync(swPath, 'utf8');
        const v = /VERSION = '(\w+)'/.exec(sw)[1];
        fs.writeFileSync(swPath, sw.split(v).join(tag));
      };
      const state = () => page.evaluate(async () => ({ v2: !!window.__V2, sw: window.YM_SW.state, notice: !!document.querySelector('.notice'),
        hero: !!document.querySelector('.hero'), caches: (await caches.keys()).sort(),
        privacy: !!(await caches.match(new URL('privacy.html', location.href).href)) }));
      try {
        await open(page, base2);
        await page.waitForFunction(() => window.YM_SW.state === 'ready', null, { timeout: 60000 });
        const s0 = await state();
        // the next deployment changes a file and adds privacy.html, as the one that brought it did
        deploy('000000000002', () => {
          fs.appendFileSync(path.join(dir2, 'js', 'i18n.js'), '\nwindow.__V2 = 1;\n');
          fs.copyFileSync(path.join(dir, 'privacy.html'), path.join(dir2, 'privacy.html'));
          // today's sw.js (it answers the version question, and lists privacy.html), under the old version for deploy()
          fs.writeFileSync(swFile, fs.readFileSync(path.join(dir, 'sw.js'), 'utf8').replace(/VERSION = '\w+'/, "VERSION = '000000000001'"));
        });
        await page.reload();
        await page.waitForSelector('.hero');
        await page.waitForFunction(() => window.YM_SW.state === 'update', null, { timeout: 30000 });
        const s1 = await state();
        check('[webkit update] a new deployment installs in the background and waits: the page keeps the version it opened with and offers Reload (the worker in use, of an earlier kind, answers no version question)',
          !s1.v2 && s1.notice && s1.caches.length === 2, JSON.stringify(s1));
        // the notice sits over the bottom of the screen: the last thing on a page must still come out from under it
        await page.goto(base2 + '#/pad/' + encodeURIComponent(D.uids[D.mid]));
        await page.waitForSelector('#reader');
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        await page.waitForTimeout(200);
        const under = await page.evaluate(() => {
          const n = document.querySelector('.notice').getBoundingClientRect();
          const next = document.querySelector('#app [data-act="next"]').getBoundingClientRect();
          return { noticeTop: Math.round(n.top), nextBottom: Math.round(next.bottom) };
        });
        check('[webkit update] with the update notice shown, the next-pada button at the end of a pada scrolls clear of it',
          under.nextBottom <= under.noticeTop, JSON.stringify(under));
        await page.goto(base2 + '#/');
        await page.waitForSelector('.hero');
        // the reader reloads, or reopens the Home Screen app, with no signal (once a worker that was replaced during
        // the page load made WebKit fetch every file from the network: "The book did not open")
        srv2.state.offline = true;
        srv2.state.offlineHits = [];
        await page.reload({ waitUntil: 'commit' }).catch(() => null);
        const opened = await page.waitForSelector('.hero', { timeout: 15000 }).then(() => true, () => false);
        const hits = srv2.state.offlineHits.filter((u) => u !== '/sw.js');
        check('[webkit update, offline] with an update waiting, a reload without network opens the book from the cache',
          opened && !hits.length, 'opened ' + opened + '; asked the network for ' + hits.join(' '));
        srv2.state.offline = false;
        for (let i = 0; i < 2; i++) {
          await page.reload();
          await page.waitForSelector('.hero');
        }
        await page.waitForFunction(() => window.YM_SW.state === 'update', null, { timeout: 30000 });
        const s2 = await state();
        check('[webkit update] two more reloads: still one whole version (the old), the notice still offered', !s2.v2 && s2.notice, JSON.stringify(s2));
        // the reader puts the app aside and iOS freezes the page at once; an hour later the reader comes back
        await page.evaluate(() => {
          let hidden = true;
          Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
          document.dispatchEvent(new Event('visibilitychange'));
          hidden = false;
          const real = Date.now;
          Date.now = () => real() + 61 * 60 * 1000;
          document.dispatchEvent(new Event('visibilitychange'));
        });
        await page.waitForFunction(() => !!window.__V2, null, { timeout: 20000 }).catch(() => null);
        await page.waitForSelector('.hero');
        await page.waitForFunction(() => window.YM_SW.state === 'ready', null, { timeout: 30000 }).catch(() => null);
        const s3 = await state();
        check('[webkit update] back after an hour (the page was frozen when put aside): the new version is loaded, one cache left, no notice; privacy.html, new in it, is saved',
          !s0.privacy && s3.v2 && !s3.notice && s3.caches.length === 1 && s3.caches[0] === 'ym-000000000002' && s3.privacy, JSON.stringify(s3));
        // another deployment; this time the page is put aside and not frozen: the switch happens off screen
        deploy('000000000004', () => fs.appendFileSync(path.join(dir2, 'js', 'i18n.js'), '\nwindow.__V4 = 1;\n'));
        await page.reload();
        await page.waitForSelector('.hero');
        await page.waitForFunction(() => window.YM_SW.state === 'update', null, { timeout: 30000 });
        await page.evaluate(() => {
          Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
          document.dispatchEvent(new Event('visibilitychange'));
        });
        await page.waitForFunction(() => !!window.__V4, null, { timeout: 20000 }).catch(() => null);
        await page.waitForSelector('.hero');
        const s3b = await state();
        const v4 = await page.evaluate(() => !!window.__V4);
        check('[webkit update] put aside, the page switches to the new version by itself: one cache left, no notice',
          v4 && !s3b.notice && s3b.caches.length === 1 && s3b.caches[0] === 'ym-000000000004', JSON.stringify(s3b));
        // a deployment caught half-way (a file not there yet: the host answers with its root page)
        deploy('000000000003', () => {
          fs.appendFileSync(path.join(dir2, 'js', 'i18n.js'), '\nwindow.__V3 = 1;\n');
          fs.rmSync(path.join(dir2, 'js', 'search.js'));
        });
        await page.reload();
        await page.waitForSelector('.hero');
        await page.waitForTimeout(3000);
        const s4 = await state();
        const v3 = await page.evaluate(() => !!window.__V3);
        await page.click('.tab[data-v="search"]');
        await page.fill('#q', 'shri vallabh');
        const found = await page.waitForSelector('#rlist .row', { timeout: 10000 }).then(() => true, () => false);
        check('[webkit update] a half-deployed version (a file missing) is refused: the version in use stays whole, no notice, search works',
          s4.v2 && !v3 && !s4.notice && s4.caches.length === 1 && s4.caches[0] === 'ym-000000000004' && found, JSON.stringify(s4) + ' v3 ' + v3);
        fs.copyFileSync(path.join(dir, 'js', 'search.js'), path.join(dir2, 'js', 'search.js'));
        await page.goto(base2 + '#/');
        await page.waitForSelector('.hero');
        // privacy.html missing: static hosting answers it with the book's page (status 200, HTML), which must not be saved
        deploy('000000000005', () => {
          fs.appendFileSync(path.join(dir2, 'js', 'i18n.js'), '\nwindow.__V5 = 1;\n');
          fs.rmSync(path.join(dir2, 'privacy.html'));
        });
        await page.reload();
        await page.waitForSelector('.hero');
        await page.waitForTimeout(3000);
        const s5 = await state();
        const v5 = await page.evaluate(() => !!window.__V5);
        check('[webkit update] a version whose privacy.html is missing (the host sends the book\'s page instead) is refused: the version in use stays whole, no notice',
          !v5 && !s5.notice && s5.caches.length === 1 && s5.caches[0] === 'ym-000000000004' && s5.privacy, JSON.stringify(s5) + ' v5 ' + v5);
        // the connection is lost half-way through an update (privacy.html never arrives); online again, it installs
        fs.copyFileSync(path.join(dir, 'privacy.html'), path.join(dir2, 'privacy.html'));
        deploy('000000000006', () => fs.appendFileSync(path.join(dir2, 'js', 'i18n.js'), '\nwindow.__V6 = 1;\n'));
        srv2.state.drop = (u) => /^\/privacy(\.html)?$/.test(u);
        await page.reload();
        await page.waitForSelector('.hero');
        await page.waitForTimeout(3000);
        const s6 = await state();
        srv2.state.drop = null;
        await page.reload();
        await page.waitForSelector('.hero');
        const waited = await page.waitForFunction(() => window.YM_SW.state === 'update', null, { timeout: 30000 }).then(() => true, () => false);
        const s7 = await state();
        const fresh = await page.evaluate(async () => !!(await (await caches.open('ym-000000000006')).match(new URL('privacy.html', location.href).href)));
        check('[webkit update] the connection lost half-way through an update: nothing half-installed, the version in use stays; online again the whole new version installs and waits',
          !s6.notice && s6.caches.length === 1 && s6.caches[0] === 'ym-000000000004' && waited && s7.notice && s7.caches.join() === 'ym-000000000004,ym-000000000006' && fresh,
          JSON.stringify([s6, s7, fresh]));
      } catch (e) {
        check('[webkit update] update test run completed', false, e.stack);
      }
      await P.ctx.close();
      srv2.close();
    }

    /* 1c. a waiting worker of the same version (WebKit on Apple systems installs one when sw.js comes over a
       connection with another certificate): no notice, no reload; a later real version is still announced */
    await sameVersionTest(c, browser, '[webkit same version]', Object.assign({}, devices['iPhone 15'], { userAgent: UA.safari26 }), dir);

    /* 1d. the name Safari offers for the Home Screen icon, in the reading language in force */
    await homeScreenNames(c, browser, origin, built, srv, allLogs);

    /* 2. iPhone 15: the main flows, sharing, copying (navigator.share recorded) */
    {
      const P = await wk('iPhone 15', { ctx: { userAgent: UA.safari26 } });
      allLogs.push(P.log);
      const { page } = P;
      await open(page, base);
      check('[webkit iPhone] home renders the title', (await page.locator('.hero h1').innerText()) === D.title);
      check('[webkit iPhone] Safari 26: the install invitation is on the home screen', (await page.locator('#invite').count()) === 1);
      await page.click('.tile[href="#/sections"]');
      await page.click('.list .row >> nth=0');
      await page.click('.list .row >> nth=0');
      await page.waitForSelector('#reader');
      const onPad = await page.evaluate(() => location.hash);
      await page.click('.bar [data-act="back"]');
      await page.waitForFunction(() => /#\/section\//.test(location.hash));
      await page.click('.bar [data-act="back"]');
      await page.waitForFunction(() => location.hash === '#/sections');
      await page.click('.bar [data-act="back"]');
      await page.waitForSelector('.hero');
      check('[webkit iPhone] sections → section → pada and back with the bar\'s own button to home', /#\/pad\//.test(onPad));
      await page.click('.tab[data-v="search"]');
      const focused = await page.evaluate(() => document.activeElement && document.activeElement.id);
      await page.fill('#q', 'shri vallabh');
      await page.waitForSelector('#rlist .row');
      const n = await page.locator('#rlist .row').count();
      check('[webkit iPhone] search: the field is focused inside the tap, results as you type (' + n + ' rows)', focused === 'q' && n > 0);
      await page.click('#rlist .row >> nth=0');
      await page.waitForSelector('#reader mark');
      check('[webkit iPhone] a result opens the pada with the match highlighted', true);
      await page.click('.tools [data-act="fav"]');
      await page.click('.tools [data-act="share"]');
      await page.click('.sheet [data-act="share-text"]');
      const s1 = await page.evaluate(() => window.__shares[0]);
      check('[webkit iPhone] share as text: navigator.share with the pada text, inside the tap', !!s1 && /યશોગાન/.test(s1.text) && s1.active !== false && !s1.files.length, s1 && JSON.stringify({ active: s1.active, len: s1.text.length }));
      await page.click('.tools [data-act="share"]');
      await page.click('.sheet [data-act="copy"]');
      await page.waitForSelector('.toast');
      const c1 = await page.evaluate(() => window.__clip[0]);
      check('[webkit iPhone] copy: the clipboard API inside the tap, then "copied"', !!c1 && /યશોગાન/.test(c1.text) && c1.active !== false);
      await page.click('.r-actions [data-act="share-image"]');
      await page.waitForSelector('#cardimg', { timeout: 30000 });
      const labels = await page.locator('.sheet .btnrow .btn').allInnerTexts();
      const help = await page.locator('#cardhelp').innerText().catch(() => '');
      check('[webkit iPhone] image sheet: Save is "Photos માં સાચવો" and says to tap Save Image', labels.some((l) => /Photos/.test(l)) && /Save Image/.test(help), labels.join(' | '));
      await page.click('.sheet [data-act="card-share"]');
      const s2 = await page.evaluate(() => window.__shares[window.__shares.length - 1]);
      const cardsN = await page.evaluate(() => window.YM_LAST_CARD.cards.length);
      check('[webkit iPhone] share image: navigator.share with ' + cardsN + ' PNG file(s) and no text, inside the tap',
        s2.files.length === cardsN && s2.files.every((f) => f.type === 'image/png' && /\.png$/.test(f.name) && f.size > 20000) && !s2.text && s2.active !== false, JSON.stringify(s2));
      const png = await page.evaluate(async () => { const b = new Uint8Array(await window.__lastFiles[0].arrayBuffer()); return [b[0], b[1], b[2], b[3], (b[16] << 24) | (b[17] << 16) | (b[18] << 8) | b[19]]; });
      check('[webkit iPhone] the shared file is a 1080 px wide PNG', png[0] === 137 && png[1] === 80 && png[4] === 1080, png.join(','));
      await page.click('.sheet [data-act="card-save"]');
      const s3 = await page.evaluate(() => ({ n: window.__shares.length, d: window.__downloads.length, last: window.__shares[window.__shares.length - 1] }));
      check('[webkit iPhone] "Save to Photos" opens the share sheet with the PNG (no download)', s3.n === 3 && s3.d === 0 && s3.last.files.length === cardsN, JSON.stringify(s3));
      // another card style, and Share and Save tapped before the new card is drawn: never a download on an iPhone
      // (it traps a Home Screen app), never the previous style's picture; the reader is told to wait
      const early = await page.evaluate(() => {
        document.querySelector('.sheet [data-act="card-style"][data-v="maroon"]').click();
        document.querySelector('.sheet [data-act="card-share"]').click();
        document.querySelector('.sheet [data-act="card-save"]').click();
        const toastEl = document.querySelector('.toast');
        return { shares: window.__shares.length, toast: toastEl ? toastEl.textContent : '', preparing: document.querySelector('.sheet .busy') ? 1 : 0 };
      });
      await page.waitForTimeout(1500);
      early.downloads = await page.evaluate(() => window.__downloads.length);
      check('[webkit iPhone] Share or Save tapped while a new card style is drawn: no download, no old picture, a "preparing" message',
        early.shares === 3 && early.downloads === 0 && /…$/.test(early.toast), JSON.stringify(early));
      await page.evaluate(() => window.onAndroidBack());
      // theme-color follows the theme
      await openSettings(page);
      await page.click('[data-act="set-theme"][data-v="dark"]');
      const tc = await page.evaluate(() => document.querySelector('meta[name="theme-color"]').content);
      await page.click('[data-act="set-theme"][data-v="sepia"]');
      const tc2 = await page.evaluate(() => document.querySelector('meta[name="theme-color"]').content);
      check('[webkit iPhone] theme-color follows the theme (night, sepia)', tc === '#24120f' && tc2 === '#5b2816', tc + ' ' + tc2);
      await page.click('[data-act="set-theme"][data-v="light"]');
      await P.ctx.close();
    }

    /* 3. pictures without file sharing (an in-app browser, an old iPhone): touch and hold */
    {
      const P = await wk('iPhone 15', { ctx: { userAgent: UA.instagram }, init: NO_FILE_SHARE });
      allLogs.push(P.log);
      const { page } = P;
      await open(page, base + '#/pad/' + encodeURIComponent(D.uids[D.mid]));
      await page.click('.r-actions [data-act="share-image"]');
      await page.waitForSelector('#cardimg', { timeout: 30000 });
      const st = await page.evaluate(() => ({ mode: window.YM_TEST.cardMode(), share: !!document.querySelector('.sheet [data-act="card-share"]'),
        save: !!document.querySelector('.sheet [data-act="card-save"]'), help: (document.getElementById('cardhelp') || {}).textContent || '',
        callout: getComputedStyle(document.getElementById('cardimg')).webkitTouchCallout }));
      check('[webkit iPhone] no file sharing: "touch and hold the picture" and no download button', st.mode === 'hold' && !st.share && !st.save && /Save to Photos/.test(st.help) && st.callout !== 'none', JSON.stringify(st));
      await P.ctx.close();
    }

    /* 4. the Home Screen app (standalone, emulated) */
    {
      const P = await wk('iPhone 15', { ctx: { userAgent: UA.safari26 }, init: STANDALONE });
      allLogs.push(P.log);
      const { page } = P;
      await open(page, base);
      const inv = await page.locator('#invite').count();
      await openSettings(page);
      const inSettings = await page.locator('.settings [data-act="install"]').count();
      await page.evaluate(() => window.onAndroidBack());
      await page.goto(base + '#/about');
      await page.waitForSelector('.prose');
      const inAbout = await page.locator('.prose [data-act="install"]').count();
      check('[webkit standalone] from the Home Screen: no invitation, nothing to install in settings or About', inv === 0 && inSettings === 0 && inAbout === 0, [inv, inSettings, inAbout].join(','));
      const noBack = [];
      for (const h of ['#/sections', '#/section/' + encodeURIComponent(D.sectionIds[1] || D.sectionIds[0]), '#/ragas', '#/raga/' + encodeURIComponent(D.ragaNames[1] || D.ragaNames[0]), '#/first', '#/favs', '#/recent', '#/about', '#/front/0', '#/search', '#/pad/' + encodeURIComponent(D.uids[3]), '#/pad/nosuch']) {
        await page.goto(base + h);
        await page.waitForSelector('#app .bar');
        // the tab screens (Favourites, Search) are left by the bottom bar, every other screen by its own Back button
        const tabRoot = (h === '#/favs' || h === '#/search') && (await page.locator('#app .tabbar .tab').count()) === 4;
        if (!tabRoot && !(await page.locator('.bar [data-act="back"]').count())) noBack.push(h);
      }
      // opened straight on a pada (no history): back goes up to its section, then to the sections, then home
      await page.goto('about:blank');
      await page.goto(base + '#/pad/' + encodeURIComponent(D.uids[3]));
      await page.waitForSelector('#reader');
      const ups = [];
      for (let i = 0; i < 3; i++) {
        await page.click('.bar [data-act="back"]');
        await page.waitForTimeout(60);
        ups.push(await page.evaluate(() => location.hash));
      }
      check('[webkit standalone] every screen has its own Back button (the tab screens the bottom bar); up from a pada reaches home', !noBack.length && /^#\/section\//.test(ups[0]) && ups[1] === '#/sections' && ups[2] === '#/',
        noBack.join(' ') + ' ' + ups.join(' > '));
      await page.goto(base + '#/pad/' + encodeURIComponent(D.uids[D.mid]));
      await page.click('.r-actions [data-act="share-image"]');
      await page.waitForSelector('#cardimg', { timeout: 30000 });
      await page.click('.sheet [data-act="card-save"]');
      const st = await page.evaluate(() => ({ shares: window.__shares.length, downloads: window.__downloads.length }));
      check('[webkit standalone] saving a card uses the share sheet, never a download (WebKit bug 290847)', st.shares === 1 && st.downloads === 0, JSON.stringify(st));
      await P.ctx.close();
    }

    /* 5. the install instruction in each situation */
    {
      const cases = [
        ['Safari 26', 'iPhone 15', UA.safari26, '', 'ios-safari', ['installMore26', 'installAdd', 'installWebApp']],
        ['Safari 27', 'iPhone 15', UA.safari27, '', 'ios-safari', ['installMenu27', 'installAdd', 'installWebApp']],
        ['Safari 17', 'iPhone SE (3rd gen)', UA.safari17, '', 'ios-safari', ['installShare', 'installAdd', 'installAddTap']],
        ['iPad, Safari 17', 'iPad (gen 7)', UA.ipad17, '', 'ios-safari', ['installShareIpad', 'installAdd', 'installAddTap']],
        ['iPad in desktop mode, Safari 26', 'iPad (gen 7)', UA.ipadDesktop, touchPoints(5), 'ios-safari', ['installMore26', 'installAdd', 'installWebApp']],
        ['Chrome on iOS', 'iPhone 15', UA.chromeIOS, '', 'ios-other', ['installOther']],
        ['Instagram in-app browser', 'iPhone 15', UA.instagram, '', 'in-app', ['installInApp', 'installInApp2']],
        ['Home Screen app', 'iPhone 15', UA.safari26, STANDALONE, 'none', []]
      ];
      const S = c.I18N;
      const bad = [];
      let shotDone = false;
      for (const [name, dev, ua, init, mode, steps] of cases) {
        const P = await wk(dev, { ctx: { userAgent: ua }, init });
        allLogs.push(P.log);
        const { page } = P;
        await open(page, base);
        const got = await page.evaluate(() => window.YM_TEST.installMode());
        if (got !== mode) { bad.push(name + ': mode ' + got); await P.ctx.close(); continue; }
        const inv = await page.locator('#invite').count();
        if (mode === 'none') {
          if (inv) bad.push(name + ': invitation shown');
          await P.ctx.close();
          continue;
        }
        if (!inv) bad.push(name + ': no invitation');
        await page.click('#invite [data-act="install"]');
        await page.waitForSelector('.sheet .install');
        const texts = await page.locator('.sheet .steps li p').allInnerTexts();
        const want = steps.map((k) => S.gu[k].replace(/\{\w+\}/g, '').replace(/\s+/g, ' ').trim());
        const norm = (x) => x.replace(/\s+/g, ' ').trim();
        if (texts.length !== want.length || texts.some((x, i) => norm(x).replace(/ /g, '') !== want[i].replace(/ /g, ''))) bad.push(name + ': steps ' + JSON.stringify(texts));
        const glyphs = await page.locator('.sheet .steps .gl svg').count();
        if (glyphs < 1) bad.push(name + ': no glyphs');
        if (mode !== 'ios-safari') {
          await page.click('.sheet [data-act="copy-address"]');
          const clip = await page.evaluate(() => (window.__clip[0] || {}).text);
          if (clip !== base) bad.push(name + ': copied address ' + clip);
        }
        if (!shotDone && name === 'Safari 26') {
          await shotPage(page, SCREENS, 'ios-install-sheet-gu-light');
          shotDone = true;
        }
        await page.evaluate(() => window.onAndroidBack());
        // the same instruction from the settings sheet and About
        await openSettings(page);
        if (!(await page.locator('.settings [data-act="install"]').count())) bad.push(name + ': not in settings');
        await page.evaluate(() => window.onAndroidBack());
        await page.goto(base + '#/about');
        await page.waitForSelector('.prose');
        if (!(await page.locator('.prose [data-act="install"]').count())) bad.push(name + ': not in About');
        // dismissed, it stays away
        await page.goto(base + '#/');
        await page.click('#invite [data-act="invite-dismiss"]');
        await page.reload();
        await page.waitForSelector('.hero');
        if (await page.locator('#invite').count()) bad.push(name + ': came back after dismissal');
        await P.ctx.close();
      }
      check('[webkit install] the instruction fits the browser: Safari 26 (More), 27 (Page Menu), 17 (Share), iPad, Chrome on iOS, in-app (open in Safari), Home Screen (nothing); also in settings and About; dismissible', !bad.length, bad.join('; '));
    }

    /* 6. layout on iPhones at every text size, and no zoom when the search field takes focus */
    {
      const P = await wk('iPhone 15', { ctx: { userAgent: UA.safari26 } });
      allLogs.push(P.log);
      const { page } = P;
      const widths = QUICK ? [320, 390] : [320, 375, 390, 430];
      const sizes = QUICK ? [0, 2, 5] : [0, 1, 2, 3, 4, 5];
      const faults = [];
      const zoom = [];
      let screens = 0;
      await open(page, base);
      for (const w of widths) {
        await page.setViewportSize({ width: w, height: w === 320 ? 568 : (w === 375 ? 667 : (w === 390 ? 664 : 739)) });
        for (const size of sizes) {
          for (const sc of (size === 5 || size === 0 ? ['gu', 'hi', 'en', 'ia'] : ['gu'])) {
            await page.evaluate(([s, z, u]) => { localStorage.setItem('ym.prefs.v1', JSON.stringify({ script: s, theme: 'light', size: z })); localStorage.setItem('ym.last.v1', JSON.stringify({ uid: u, y: 0 })); localStorage.removeItem('ym.invite.v1'); }, [sc, size, D.uids[D.mid]]);
            const lab = 'iPhone ' + w + ' ' + sc + ' size ' + size + ' ';
            for (const h of ['#/', '#/pad/' + encodeURIComponent(D.uids[D.withLabel >= 0 ? D.withLabel : D.mid]), '#/sections', '#/search?q=' + encodeURIComponent('shri vallabh'), '#/about']) {
              await page.goto(base + h);
              await page.waitForSelector('#app .bar, #app .hero');
              faults.push(...(await layoutFaults(page, lab + h)));
              screens++;
            }
            await page.goto(base + '#/');
            await page.waitForSelector('.hero');
            await page.click('#invite [data-act="install"]');
            await page.waitForSelector('.sheet .install');
            await page.waitForTimeout(240);
            faults.push(...(await layoutFaults(page, lab + 'install sheet')));
            await page.evaluate(() => window.onAndroidBack());
            await openSettings(page);
            await page.waitForTimeout(240);
            faults.push(...(await layoutFaults(page, lab + 'settings page')));
            await closeSheet(page);
            await page.waitForSelector('.hero');
            screens += 2;
            // the search field: 16 px or more, and focusing it does not zoom the page
            await page.click('.tab[data-v="search"]');
            await page.waitForSelector('#q');
            const z = await page.evaluate(() => ({ fs: parseFloat(getComputedStyle(document.getElementById('q')).fontSize), scale: window.visualViewport ? window.visualViewport.scale : 1, focus: document.activeElement.id }));
            if (z.fs < 16 || Math.abs(z.scale - 1) > 0.001 || z.focus !== 'q') zoom.push(lab + JSON.stringify(z));
          }
        }
      }
      check('[webkit iPhone] layout at ' + widths.join(', ') + ' px and text sizes ' + sizes.join(',') + ': no text cut off, overlap, small target or sideways scroll (' + screens + ' screens and sheets)', !faults.length, faults.slice(0, 8).join('; '));
      check('[webkit iPhone] the search field is 16 px or more and focusing it does not zoom, at every size', !zoom.length, zoom.slice(0, 4).join('; '));
      // the share sheet and image sheet at the narrowest phone, largest size
      await page.setViewportSize({ width: 320, height: 568 });
      await page.evaluate(() => localStorage.setItem('ym.prefs.v1', JSON.stringify({ script: 'gu', theme: 'light', size: 5 })));
      await page.goto(base + '#/pad/' + encodeURIComponent(D.uids[D.mid]));
      await page.waitForSelector('#reader');
      const f2 = [];
      await page.click('.tools [data-act="share"]');
      await page.waitForTimeout(240);
      f2.push(...(await layoutFaults(page, '320 share sheet')));
      await page.click('.sheet [data-act="share-image"]');
      await page.waitForSelector('#cardimg', { timeout: 30000 });
      await page.waitForTimeout(240);
      f2.push(...(await layoutFaults(page, '320 image sheet')));
      check('[webkit iPhone 320] share and image sheets at the largest size', !f2.length, f2.slice(0, 6).join('; '));
      await P.ctx.close();
    }

    /* 7. iPad */
    {
      const P = await wk('iPad (gen 7)', { ctx: { userAgent: UA.ipadDesktop }, init: touchPoints(5) });
      allLogs.push(P.log);
      const { page } = P;
      await open(page, base);
      const faults = [];
      for (const h of ['#/', '#/sections', '#/pad/' + encodeURIComponent(D.uids[D.mid]), '#/search?q=' + encodeURIComponent('radha'), '#/about']) {
        await page.goto(base + h);
        await page.waitForSelector('#app .bar, #app .hero');
        faults.push(...(await layoutFaults(page, 'iPad ' + h)));
      }
      const env = await page.evaluate(() => window.YM_TEST.env);
      check('[webkit iPad] a desktop-mode iPad is an iPad; screens lay out at 810 px', env.ipad && !faults.length, faults.slice(0, 4).join('; '));
      await P.ctx.close();
    }

    /* 8. screenshots for a person to look at: home, pada, install sheet, image sheet, light and dark */
    for (const theme of ['light', 'dark']) {
      const P = await wk('iPhone 15', { ctx: { userAgent: UA.safari26, colorScheme: theme } });
      allLogs.push(P.log);
      const { page } = P;
      await open(page, base);
      await page.evaluate((u) => { localStorage.setItem('ym.recent.v1', JSON.stringify(u)); localStorage.setItem('ym.last.v1', JSON.stringify({ uid: u[0], y: 0 })); }, [D.uids[D.mid], D.uids[3]]);
      await page.reload();
      await page.waitForSelector('.hero');
      await page.waitForTimeout(300);
      await shotPage(page, SCREENS, 'ios-home-gu-' + theme);
      await page.goto(base + '#/pad/' + encodeURIComponent(D.uids[D.withLabel >= 0 ? D.withLabel : D.mid]));
      await page.waitForSelector('#reader');
      await shotPage(page, SCREENS, 'ios-pad-gu-' + theme);
      await page.goto(base + '#/');
      await page.click('#invite [data-act="install"]');
      await page.waitForSelector('.sheet .install');
      await shotPage(page, SCREENS, 'ios-install-' + theme);
      await page.evaluate(() => window.onAndroidBack());
      // the English reader: interface in English, the kirtans in Roman letters
      await page.evaluate(() => localStorage.setItem('ym.prefs.v1', JSON.stringify({ script: 'en', size: 2 })));
      await page.goto('about:blank');
      await open(page, base);
      await shotPage(page, SCREENS, 'ios-home-en-' + theme);
      await page.goto(base + '#/pad/' + encodeURIComponent(D.uids[D.mid]));
      await page.waitForSelector('#reader');
      await shotPage(page, SCREENS, 'ios-pad-en-' + theme);
      await page.click('.r-actions [data-act="share-image"]');
      await page.waitForSelector('#cardimg', { timeout: 30000 });
      await shotPage(page, SCREENS, 'ios-image-sheet-en-' + theme);
      await closeSheet(page);
      await page.click('.tools [data-act="share"]');
      await shotPage(page, SCREENS, 'ios-share-sheet-en-' + theme);
      await page.evaluate(() => window.onAndroidBack());
      await openSettings(page).catch(() => null);
      await P.ctx.close();
    }
  } catch (e) {
    check('[webkit] site test run completed', false, e.stack);
  } finally {
    await browser.close();
  }

  const errs = [];
  allLogs.forEach((l) => errs.push(...l.errors, ...l.offsite.map((u) => 'off-site request ' + u)));
  check('[webkit] no console errors, page errors, CSP violations or requests to another origin', !errs.length, errs.slice(0, 5).join('; '));

  /* 9. Chromium: the same site offline, and the browser's own install prompt */
  {
    const cb = await chromium.launch();
    try {
      const P = await newSitePage(cb, { viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, userAgent: UA.androidChrome }, origin, {});
      const { page } = P;
      await open(page, base);
      await page.waitForFunction(() => window.YM_SW.state === 'ready', null, { timeout: 30000 });
      srv.state.offline = true;
      await page.reload();
      await page.waitForSelector('.hero', { timeout: 15000 });
      await page.goto(base + '#/pad/' + encodeURIComponent(D.uids[D.longest]));
      await page.waitForSelector('#reader');
      await page.goto(base + '#/search?q=' + encodeURIComponent('radha'));
      await page.waitForSelector('#rlist .row');
      check('[chromium] offline after one load: home, a pada and search from the cache', true);
      srv.state.offline = false;
      check('[chromium] no install invitation until the browser offers to install', (await page.evaluate(() => window.YM_TEST.installMode())) === 'none');
      await page.goto(base + '#/');
      await page.waitForSelector('.hero');
      await page.evaluate(() => {
        const e = new Event('beforeinstallprompt', { cancelable: true });
        window.__prompted = 0;
        e.prompt = function () { window.__prompted++; return Promise.resolve(); };
        e.userChoice = Promise.resolve({ outcome: 'accepted' });
        window.dispatchEvent(e);
      });
      await page.waitForSelector('#invite');
      const label = await page.locator('#invite b').innerText();
      await page.click('#invite [data-act="install"]');
      await page.waitForFunction(() => !document.getElementById('invite'));
      check('[chromium] beforeinstallprompt: an Install button that calls prompt(), gone once accepted', (await page.evaluate(() => window.__prompted)) === 1 && /ઇન્સ્ટૉલ/.test(label), label);
      const errs2 = P.log.errors.concat(P.log.offsite);
      check('[chromium site] no console errors or requests to another origin', !errs2.length, errs2.slice(0, 4).join('; '));
      await P.ctx.close();
      await sameVersionTest(c, cb, '[chromium same version]', { viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, userAgent: UA.androidChrome }, dir);
    } catch (e) {
      check('[chromium] site test run completed', false, e.stack);
    } finally {
      await cb.close();
    }
  }
  srv.close();
  check('[site] tests took ' + Math.round((Date.now() - t0) / 1000) + ' s', true);
}

// sw.js as the workers published before the page asked a worker for its version (2d5b151c9c93 and earlier): the
// message handler knows SKIP_WAITING only
function withoutVersionAnswer(sw) {
  const out = sw.replace(/\n  \/\/ the page asks which version[^\n]*\n[^\n]*\n  else if \(event\.data && event\.data\.type === 'VERSION'[^\n]*/, '');
  if (out === sw) throw new Error('sw.js: the version answer was not found');
  return out;
}

/* A worker of the same version waits behind the one in charge. Real Safari installs one when sw.js comes back
   byte for byte but over a connection with another certificate chain (WebKit's SWServerJobQueue::scriptFetchFinished
   compares the certificates too, on Apple systems only); here the second fetch gets the same sw.js with a comment
   added, which every engine installs as a new worker of the same VERSION. */
async function sameVersionTest(c, browser, tag, ctxOpts, dir) {
  const { check } = c;
  const dir3 = path.join(c.OUT, 'site-same-' + tag.replace(/\W+/g, '-'));
  fs.rmSync(dir3, { recursive: true, force: true });
  fs.cpSync(dir, dir3, { recursive: true });
  const srv3 = await serveSite(dir3);
  const origin3 = 'http://127.0.0.1:' + srv3.address().port;
  const base3 = origin3 + '/';
  const swFile = path.join(dir3, 'sw.js');
  const files = JSON.parse(/var FILES = (\[[\s\S]*?\]);/.exec(fs.readFileSync(swFile, 'utf8'))[1]);
  const P = await newSitePage(browser, ctxOpts, origin3);
  const { page } = P;
  let page2 = null;
  const state = (pg) => pg.evaluate(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    const keys = await caches.keys();
    return { mark: window.__mark || 0, sw: window.YM_SW.state, quiet: window.YM_SW.quiet, notice: !!document.querySelector('.notice'),
      hero: !!document.querySelector('.hero'), controlled: !!navigator.serviceWorker.controller,
      waiting: !!(reg && reg.waiting), installing: !!(reg && reg.installing), caches: keys.sort(),
      cached: keys.length ? (await (await caches.open(keys[0])).keys()).length : 0 };
  });
  const lookAgain = (pg) => pg.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  try {
    await open(page, base3);
    await page.waitForFunction(() => window.YM_SW.state === 'ready', null, { timeout: 60000 });
    // a second page of the site open at the same time (another tab)
    page2 = await P.ctx.newPage();
    await open(page2, base3 + '#/sections');
    await page2.waitForFunction(() => window.YM_SW.state === 'ready', null, { timeout: 30000 });
    await page.evaluate(() => { window.__mark = 1; });
    await page2.evaluate(() => { window.__mark = 1; });
    // the second fetch of sw.js: the same version, other bytes; the page looks for an update on its return
    fs.appendFileSync(swFile, '\n// the same version, other bytes\n');
    await lookAgain(page);
    let switched = false;
    for (let i = 0; i < 200 && !switched; i++) {
      switched = await page.evaluate(async () => {
        const reg = await navigator.serviceWorker.getRegistration();
        return window.YM_SW.quiet === 1 && !!reg && !reg.waiting && !reg.installing && !!reg.active && reg.active.state === 'activated';
      });
      if (!switched) await page.waitForTimeout(100);
    }
    await page.waitForTimeout(2500); // a notice or a reload would come within this
    const s1 = await state(page);
    const t1 = await state(page2);
    check(tag + ' a waiting worker of the version in use takes over quietly: no notice and no reload, in this page and in another open one; one whole cache (' + s1.cached + ' files)',
      switched && s1.mark === 1 && !s1.notice && s1.sw === 'ready' && s1.controlled && !s1.waiting && s1.caches.length === 1 && s1.cached === files.length &&
      t1.mark === 1 && !t1.notice && t1.controlled, JSON.stringify([switched, s1, t1]));
    // the page keeps working, and a reload (online, then without network) opens the book from the cache
    await page.goto(base3 + '#/search?q=' + encodeURIComponent('shri vallabh'));
    const found = await page.waitForSelector('#rlist .row', { timeout: 10000 }).then(() => true, () => false);
    await page.goto(base3 + '#/');
    await page.reload();
    await page.waitForSelector('.hero');
    await page.waitForTimeout(2000);
    const s2 = await state(page);
    srv3.state.offline = true;
    srv3.state.offlineHits = [];
    await page.reload({ waitUntil: 'commit' }).catch(() => null);
    const opened = await page.waitForSelector('.hero', { timeout: 15000 }).then(() => true, () => false);
    const hits = srv3.state.offlineHits.filter((u) => u !== '/sw.js');
    srv3.state.offline = false;
    check(tag + ' after it: search works, a reload shows no notice, and a reload without network opens the book from the cache',
      found && !s2.notice && !s2.waiting && s2.caches.length === 1 && opened && !hits.length, JSON.stringify([found, s2, opened, hits]));
    // a real new version later is still found and announced, and Reload switches to it
    await page.waitForSelector('.hero');
    fs.appendFileSync(path.join(dir3, 'js', 'i18n.js'), '\nwindow.__V9 = 1;\n');
    const sw = fs.readFileSync(swFile, 'utf8');
    fs.writeFileSync(swFile, sw.split(/VERSION = '(\w+)'/.exec(sw)[1]).join('000000000009'));
    await lookAgain(page);
    const announced = await page.waitForFunction(() => window.YM_SW.state === 'update' && !!document.querySelector('.notice'), null, { timeout: 30000 }).then(() => true, () => false);
    await page.click('.notice [data-act="sw-reload"]').catch(() => null);
    const v9 = await page.waitForFunction(() => !!window.__V9, null, { timeout: 20000 }).then(() => true, () => false);
    await page.waitForSelector('.hero');
    await page.waitForTimeout(500);
    const s3 = await state(page);
    check(tag + ' a later real version is still announced, and Reload loads it whole (one cache)',
      announced && v9 && !s3.notice && s3.caches.length === 1 && s3.caches[0] === 'ym-000000000009', JSON.stringify([announced, v9, s3]));
    const errs = P.log.errors.concat(P.log.offsite);
    check(tag + ' no console errors or requests to another origin', !errs.length, errs.slice(0, 4).join('; '));
  } catch (e) {
    check(tag + ' test run completed', false, e.stack);
  }
  await P.ctx.close();
  srv3.close();
}

/* The name Safari offers for the Home Screen icon (js/boot.js YMSiteName): head elements at first paint for three
   device languages, after each language change, after a reload; the manifests served, valid, of one app, offline. */
async function homeScreenNames(c, browser, origin, built, srv, allLogs) {
  const { check, devices } = c;
  const base = origin + '/';
  const SM = require(path.join(c.WEB, 'build.js')).SITE_MANIFESTS;
  const WANT = {
    gu: ['યશોગાન માધુરી', 'શ્રી વલ્લભ યશોગાન માધુરી', 'manifest.webmanifest'],
    hi: ['यशोगान माधुरी', 'श्री वल्लभ यशोगान माधुरी', 'manifest-hi.webmanifest'],
    en: ['Yashogan', 'Vallabh Yashogan Madhuri', 'manifest-en.webmanifest']
  };
  WANT.ia = WANT.en;
  // the manifests: served with the manifest type, valid JSON, one app (same id, start_url, scope, icons, colours)
  {
    const bad = [];
    const gu = JSON.parse((await fetchRaw(origin, '/manifest.webmanifest')).body.toString('utf8'));
    for (const l of ['gu', 'hi', 'en']) {
      const r = await fetchRaw(origin, '/' + WANT[l][2]);
      let m = null;
      try { m = JSON.parse(r.body.toString('utf8')); } catch (e) { bad.push(l + ': not JSON'); continue; }
      if (r.status !== 200 || !/^application\/manifest\+json/.test(r.headers['content-type'] || '')) bad.push(l + ': ' + r.status + ' ' + r.headers['content-type']);
      if (m.short_name !== WANT[l][0] || m.name !== WANT[l][1]) bad.push(l + ': ' + m.short_name + ' / ' + m.name);
      if (m.lang !== l) bad.push(l + ': lang ' + m.lang);
      if (l !== 'gu' && (SM[l].short_name !== m.short_name || SM[l].name !== m.name)) bad.push(l + ': not build.js SITE_MANIFESTS');
      for (const k of ['id', 'start_url', 'scope', 'display', 'background_color', 'theme_color', 'icons', 'dir']) {
        if (JSON.stringify(m[k]) !== JSON.stringify(gu[k])) bad.push(l + ': ' + k + ' differs');
      }
      if (!built.files.includes(WANT[l][2])) bad.push(l + ': not saved by the worker');
    }
    const web = JSON.parse(fs.readFileSync(path.join(c.WEB, 'manifest.webmanifest'), 'utf8'));
    if (web.short_name !== WANT.gu[0] || web.name !== WANT.gu[1]) bad.push('web/manifest.webmanifest is no longer the Gujarati one');
    const extra = fs.readdirSync(c.WEB).filter((f) => /^manifest-/.test(f));
    if (extra.length) bad.push('in web/: ' + extra.join(' '));
    check('[site] three web app manifests (Gujarati as before, Hindi, English): served as manifests, valid JSON, one app (same id, start_url, scope, icons, colours), saved by the worker, not in web/',
      !bad.length, bad.join('; '));
  }
  const early = `(function () {
    window.__early = null;
    var read = function () {
      var q = function (s, a) { var e = document.querySelector(s); return e ? e.getAttribute(a) : null; };
      // the title tags, the first manifest link of the head (the one WebKit reads), every manifest link in order,
      // and the first manifest link that came into the document (WebKit starts loading that one at once)
      return [q('meta[name="apple-mobile-web-app-title"]', 'content'), q('meta[name="application-name"]', 'content'), q('link[rel="manifest"]', 'href'),
        Array.prototype.map.call(document.querySelectorAll('link[rel="manifest"]'), function (l) { return l.getAttribute('href'); }).join(' '), window.__firstManifest];
    };
    window.__firstManifest = null;
    // the first script of the body: the head (and js/boot.js in it) has run, the page has not been drawn from the data
    new MutationObserver(function (list, obs) {
      list.forEach(function (r) {
        Array.prototype.forEach.call(r.addedNodes, function (n) {
          if (!window.__firstManifest && n.nodeName === 'LINK' && n.getAttribute('rel') === 'manifest') window.__firstManifest = n.getAttribute('href');
        });
      });
      if (document.querySelector('script[src="lib/translit.js"]') && !window.__early) { window.__early = read(); obs.disconnect(); }
    }).observe(document, { childList: true, subtree: true });
    window.__names = read;
  }());`;
  const langs = (list) => `Object.defineProperty(Navigator.prototype, 'languages', { configurable: true, get: function () { return ${JSON.stringify(list)}; } });`;
  const names = (page) => page.evaluate(() => window.__names());
  // the head: apple-mobile-web-app-title and application-name carry the short name, the first manifest link (put in
  // front of index.html's own by js/boot.js, and the first to come into the document) the manifest of the language
  // in force at load. `atLoad`: the language whose manifest WebKit read in this load (once per load), if not `l`.
  const same = (a, l, atLoad) => !!a && JSON.stringify(a.slice(0, 2)) === JSON.stringify([WANT[l][0], WANT[l][0]]) &&
    a[2] === WANT[atLoad || l][2] && a[3] === WANT[atLoad || l][2] + ' manifest.webmanifest' && a[4] === WANT[atLoad || l][2];
  const iphone = Object.assign({}, devices['iPhone 15'], { userAgent: UA.safari26 });
  const firstVisit = [];
  for (const [list, l] of [[['en-GB'], 'ia'], [['gu-IN'], 'gu'], [['hi-IN'], 'hi'], [['fr-FR', 'en-US'], 'ia']]) {
    const P = await newSitePage(browser, iphone, origin, { firstRun: true, init: langs(list) + early });
    allLogs.push(P.log);
    await open(P.page, base);
    await P.page.waitForSelector('.sheet.welcome');
    const e = await P.page.evaluate(() => window.__early);
    const now = await names(P.page);
    firstVisit.push(list[0] + ': ' + (e && e[0]));
    if (!same(e, l) || !same(now, l)) firstVisit.push('WRONG ' + JSON.stringify([e, now]));
    if (list[0] === 'en-GB') {
      // English device: Hinglish in the welcome sheet, then Gujarati, Hindi, English and Hinglish in the settings.
      // The title tags follow at once; the manifest WebKit reads is that of the load, so a choice of another name
      // loads the page again (js/app.js reloadForSiteName) and one of the same name (Hinglish after English) does not.
      const seen = [];
      const change = async (sel, l, want) => {
        const loaded = P.page.waitForEvent('load', { timeout: want ? 10000 : 2500 }).then(() => true, () => false);
        await P.page.click(sel);
        const again = await loaded;
        if (again) await P.page.waitForSelector('#app .bar, #app .hero');
        seen.push([l, again ? 'reloaded' : 'same load', again === want,
          again ? await P.page.evaluate(() => window.__early) : null, await names(P.page)]);
      };
      await change('.sheet [data-act="welcome"][data-v="en"]', 'en', false);
      await P.page.waitForFunction(() => !document.querySelector('.sheet.welcome'), null, { timeout: 5000 }).catch(() => null);
      for (const [l, want] of [['gu', true], ['hi', true], ['en', true], ['ia', false]]) {
        await openSettings(P.page);
        await change('.settings [data-act="set-script"][data-v="' + l + '"]', l, want);
      }
      const badSeen = seen.filter(([l, how, ok, early, now]) => !ok || !same(now, l) || (early && !same(early, l)));
      check('[webkit iPhone names] after a choice in the welcome sheet (Hinglish) and each change in the settings (Gujarati, Hindi, English, Hinglish) the Home Screen name and manifest follow, the page loading again for another name (' +
        seen.map(([l, how, , , now]) => l + ' ' + how + ' ' + (now && now[0])).join(', ') + ')', !badSeen.length, JSON.stringify(badSeen));
      await openSettings(P.page);
      await change('.settings [data-act="set-script"][data-v="hi"]', 'hi', true);
      await P.page.reload();
      await P.page.waitForSelector('#app .bar, #app .hero');
      const early = await P.page.evaluate(() => window.__early);
      check('[webkit iPhone names] a later load starts with the Hindi name and manifest (' + (early && early[0]) + ')', same(early, 'hi'), JSON.stringify(early));
      // the manifests come from the worker's cache without network
      srv.state.offline = true;
      const off = await P.page.evaluate(async (files) => {
        const out = [];
        for (const f of files) {
          try { const r = await fetch(f); out.push(r.ok ? (await r.json()).short_name : 'HTTP ' + r.status); } catch (e) { out.push('failed ' + e.message); }
        }
        return out;
      }, ['gu', 'hi', 'en'].map((k) => WANT[k][2]));
      srv.state.offline = false;
      check('[webkit iPhone names, offline] the three manifests are read from the cache (' + off.join(', ') + ')',
        off.join() === [WANT.gu[0], WANT.hi[0], WANT.en[0]].join(), off.join(' | '));
    }
    await P.ctx.close();
  }
  check('[webkit iPhone names] first visit: the name and manifest of the device\'s language are in the head before the body is read, and stay while the welcome sheet is open (' + firstVisit.join('; ') + ')',
    !firstVisit.some((x) => /^WRONG/.test(x)), firstVisit.join(' | '));
  // a returning reader of Gujarati (no saved choice, favourites from an earlier version): Gujarati; saved Hindi: Hindi
  {
    const res = [];
    for (const [store, l] of [[{ 'ym.favs.v1': '[]' }, 'gu'], [{ 'ym.prefs.v1': '{"script":"hi"}', 'ym.welcome.v1': '{"done":true}' }, 'hi'], [{ 'ym.prefs.v1': '{"script":"en"}' }, 'en']]) {
      const seed = 'try { if (!sessionStorage.getItem("seeded")) { sessionStorage.setItem("seeded", "1"); ' +
        Object.keys(store).map((k) => 'localStorage.setItem(' + JSON.stringify(k) + ', ' + JSON.stringify(store[k]) + ');').join(' ') + ' } } catch (e) {}';
      const P = await newSitePage(browser, iphone, origin, { firstRun: true, init: langs(['en-GB']) + seed + early });
      allLogs.push(P.log);
      await open(P.page, base);
      const e = await P.page.evaluate(() => window.__early);
      res.push([l, e, await names(P.page)]);
      await P.ctx.close();
    }
    const bad = res.filter(([l, e, n]) => !same(e, l) || !same(n, l));
    check('[webkit iPhone names] a returning reader on an English device: earlier version\'s reader Gujarati, saved Hindi Hindi, saved Hinglish English, from the start of the load',
      !bad.length, JSON.stringify(bad));
  }
  // not on other hosts: Chrome on Android, the iPhone Home Screen app; and never in web/ served as it is
  {
    const res = [];
    const cases = [
      ['android chrome', { viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, userAgent: UA.androidChrome }, ''],
      ['home screen app', iphone, STANDALONE]
    ];
    for (const [name, opts, init] of cases) {
      const P = await newSitePage(browser, opts, origin, { firstRun: true, init: langs(['en-GB']) + init + early });
      allLogs.push(P.log);
      await open(P.page, base);
      const e = await P.page.evaluate(() => window.__early);
      const n = await names(P.page);
      res.push([name, e, n]);
      await P.ctx.close();
    }
    // index.html's own names and its one manifest link, untouched
    const untouched = (a) => JSON.stringify(a) === JSON.stringify([WANT.gu[0], WANT.gu[0], WANT.gu[2], WANT.gu[2], WANT.gu[2]]);
    const bad = res.filter(([, e, n]) => !untouched(e) || !untouched(n));
    check('[webkit names] Android Chrome and the Home Screen app keep the Gujarati names and manifest.webmanifest (no other manifest link) on an English device', !bad.length, JSON.stringify(bad));
  }
}

/* tools/deploy_site.py's worker (the published site), run in Node on the built site: the page at / and /index.html,
   every file at its name, /privacy as privacy.html, anything else 404. */
async function workerRoutes(c, dir) {
  const { check } = c;
  const out = path.join(c.OUT, 'worker-bundle');
  fs.rmSync(out, { recursive: true, force: true });
  const py = require('child_process').spawnSync('python3', [path.join(c.WEB, '..', 'tools', 'deploy_site.py'), '--site', dir, '--bundle-only', out], { encoding: 'utf8' });
  if (py.status !== 0) {
    check('[site] the published worker routes', false, py.stderr || py.stdout);
    return;
  }
  const src = fs.readFileSync(path.join(out, 'index.js'), 'utf8')
    .replace(/^import (f\d+) from '\.\/(f\d+\.bin)';$/gm, (m, v, f) => 'const ' + v + ' = __read(' + JSON.stringify(f) + ');')
    .replace(/^export default /m, 'module.exports = ');
  const mod = { exports: {} };
  new Function('module', '__read', src)(mod, (f) => new Uint8Array(fs.readFileSync(path.join(out, f))));
  const got = [];
  for (const p of ['/', '/index.html', '/privacy.html', '/privacy', '/manifest-en.webmanifest', '/sw.js', '/nope', '/privacy/', '/sw', '/js']) {
    const r = await mod.exports.fetch(new Request('https://example.test' + p));
    const body = r.status === 200 ? await r.text() : '';
    got.push([p, r.status, (r.headers.get('content-type') || '').split(';')[0],
      /<meta name="ym-sw" content="sw.js">/.test(body) ? 'book' : (/<section lang="hi"/.test(body) ? 'privacy' : '')]);
  }
  const want = { '/': [200, 'text/html', 'book'], '/index.html': [200, 'text/html', 'book'], '/privacy.html': [200, 'text/html', 'privacy'],
    '/privacy': [200, 'text/html', 'privacy'], '/manifest-en.webmanifest': [200, 'application/manifest+json', ''], '/sw.js': [200, 'text/javascript', ''],
    '/nope': [404, 'text/plain', ''], '/privacy/': [404, 'text/plain', ''], '/sw': [404, 'text/plain', ''], '/js': [404, 'text/plain', ''] };
  const bad = got.filter(([p, s, t, k]) => JSON.stringify([s, t, k]) !== JSON.stringify(want[p]));
  check('[site] the published worker (tools/deploy_site.py): / and /index.html the book, /privacy and /privacy.html the privacy page, manifests as manifests, a missing path 404',
    !bad.length, JSON.stringify(bad));
}

// Settings are a page of the bottom bar since the redesign (DESIGN.md "Redesign"), no longer a sheet behind "Aa":
// these open it from wherever a test is and come back, so a test reads as before.
async function openSettings(page) {
  if (await page.locator('.sheet').count()) await page.evaluate(() => window.onAndroidBack());
  if (!(await page.locator('.page.settings').count())) {
    await page.click('.tab[data-v="settings"]');
    await page.waitForSelector('.page.settings [data-act="set-script"]');
  }
}
// A sheet's close button, or back from the settings page to the screen it was opened from
async function closeSheet(page) {
  if (await page.locator('.sheet').count()) return page.click('.sheet [data-act="close-sheet"] >> nth=0');
  if (await page.locator('.page.settings').count()) {
    await page.evaluate(() => new Promise((res) => {
      window.addEventListener('hashchange', function f() { window.removeEventListener('hashchange', f); setTimeout(res, 0); });
      history.back();
    }));
    await page.waitForSelector('#app .bar, #app .hero');
  }
  return null;
}

async function newSitePage(browser, ctxOpts, origin, opts) {
  const ctx = await browser.newContext(Object.assign({}, ctxOpts));
  // a reader who has used the app before (saved settings, '{}' when none are saved; see RETURNING in run.js):
  // Gujarati, and no welcome sheet of the first launch
  if (!(opts && opts.firstRun)) await ctx.addInitScript(`(function () { try { var get = Storage.prototype.getItem; Storage.prototype.getItem = function (k) { var v = get.call(this, k); if (v === null && k === 'ym.prefs.v1' && get.call(this, 'ym.welcome.v1') === null) return '{}'; return v; }; } catch (e) { /* no storage */ } }());`);
  await ctx.addInitScript(STUBS);
  if (opts && opts.init) await ctx.addInitScript(opts.init);
  const page = await ctx.newPage();
  const log = { errors: [], offsite: [] };
  // a Playwright screenshot in WebKit injects an inline style sheet, which the page's CSP refuses: those
  // refusals, while a screenshot is taken, are the test tool's, not the page's
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    if (log.shooting && /^Refused to apply a stylesheet/.test(m.text())) return;
    log.errors.push('console: ' + m.text());
  });
  page.on('pageerror', (e) => log.errors.push('pageerror: ' + e.message));
  ctx.on('request', (r) => {
    const u = r.url();
    if (!(u.startsWith(origin) || u.startsWith('data:') || u.startsWith('blob:') || u === 'about:blank')) log.offsite.push(u);
  });
  page.on('close', () => null);
  const csp = async () => {
    try { return await page.evaluate(() => window.__csp || []); } catch (e) { return []; }
  };
  page.on('framenavigated', async () => { /* CSP violations are read before each navigation below */ });
  const origGoto = page.goto.bind(page);
  page.goto = async (u, o) => {
    (await csp()).forEach((v) => log.errors.push('CSP: ' + v));
    return origGoto(u, o);
  };
  page.__log = log;
  page.__csp = csp;
  return { ctx, page, log };
}

async function open(page, url) {
  await page.goto(url);
  await page.waitForSelector('#app .bar, #app .hero', { timeout: 20000 });
}

async function shotPage(page, dir, name) {
  await page.waitForTimeout((await page.locator('.sheet').count()) ? 400 : 120);
  const log = page.__log;
  (await page.__csp()).forEach((v) => log.errors.push('CSP: ' + v));
  log.shooting = true;
  await page.screenshot({ path: path.join(dir, name + '.png'), caret: 'initial' });
  await page.waitForTimeout(100);
  await page.evaluate(() => { window.__csp = []; });
  log.shooting = false;
}

module.exports = { openSettings, closeSheet, serveSite, fetchRaw, parseHeaders, envUnit, siteTests, sameVersionTest, homeScreenNames, workerRoutes, newSitePage, UA, MIME };

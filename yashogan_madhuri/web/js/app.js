/*
 * app.js: the Vallabh Yashogan Madhuri reader (DESIGN.md "App specification", contract 3).
 * Classic script, ES2017, no dependencies besides the globals loaded before it:
 *   Translit (lib/translit.js), YMLines (js/lines.js), YMI18n (js/i18n.js), YMSearch (js/search.js),
 *   YMCard (js/card.js), BOOK (data/book.js). data/keys.js (BOOK_KEYS) is loaded after the first paint.
 *
 * Routes (hash, real history entries): #/ · #/sections · #/section/N · #/ragas · #/raga/NAME · #/poets · #/poet/NAME ·
 * #/first · #/favs · #/recent · #/settings · #/search?q=…[&by=POET] · #/pad/ID[?hl=query] · #/about · #/front/N ·
 * #/guide (how to read the English letters). Home, Search, Favourites and Settings are the four tabs of the bottom bar.  A pada id that occurs twice in the data
 * gets "~2" for its second occurrence (#/pad/229~2), so every pada has an address.
 */
(function () {
  'use strict';

  var T = window.Translit;
  var Lines = window.YMLines;
  var I18n = window.YMI18n;
  var YMSearch = window.YMSearch;
  var YMCard = window.YMCard;
  var BOOK = window.BOOK;
  var app = document.getElementById('app');
  var PERF = window.YM_PERF = { navStart: 0 };
  var bridge = window.AndroidBridge || null;
  // where the page runs (js/env.js, DESIGN.md contract 4); without env.js the page behaves as a plain browser page
  var env = window.YMEnv ? window.YMEnv.detect(window.YMEnv.facts()) :
    { host: bridge ? 'bridge' : 'web', secure: false, ios: false, ipad: false, standalone: false, inApp: false, otherBrowser: '', safari: 0, install: 'none' };

  function bridgeHas(name) {
    return !!bridge && typeof bridge[name] === 'function';
  }

  /* ---- helpers ------------------------------------------------------------------------------------------ */

  function str(x) { return x === null || x === undefined ? '' : String(x); }
  function esc(s) {
    return str(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function enc(s) { return encodeURIComponent(s); }
  function dec(s) {
    try { return decodeURIComponent(s); } catch (e) { return s; }
  }
  function now() { return (window.performance && performance.now) ? performance.now() : Date.now(); }

  /* ---- storage (works without localStorage) ------------------------------------------------------------- */

  var store = (function () {
    var mem = {};
    var ok = false;
    try {
      window.localStorage.setItem('ym.test', '1');
      window.localStorage.removeItem('ym.test');
      ok = true;
    } catch (e) {
      ok = false;
    }
    return {
      ok: ok,
      get: function (k) {
        if (ok) {
          try {
            var v = window.localStorage.getItem(k);
            if (v !== null) return JSON.parse(v);
          } catch (e) {
            /* unreadable value: fall through to memory */
          }
        }
        return mem[k] === undefined ? null : mem[k];
      },
      set: function (k, v) {
        mem[k] = v;
        if (!ok) return;
        try {
          window.localStorage.setItem(k, JSON.stringify(v));
        } catch (e) {
          /* full or forbidden: memory only */
        }
      }
    };
  }());

  // Reading sizes in px (Gujarati and Hindi; Hinglish is drawn at 0.93 of these, css/app.css). The interface scales
  // with the chosen size in proportion to the default step (uiScale), never below 0.9 of its default. The redesign
  // for elderly readers (DESIGN.md "Redesign") made every step larger: the default was 21 px, it is 24 px.
  var SIZE_STEPS = [19, 21, 24, 27, 30, 34];
  var SIZE_DEFAULT = 2;
  // The four renderings (DESIGN.md contract 4, "The English reader"): the print, Devanagari, plain Roman (Hinglish)
  // and IAST ("English"). Their order is the order of the switch.
  var SCRIPTS = [['gu', 'ગુજરાતી'], ['hi', 'हिन्दी'], ['en', 'Hinglish'], ['ia', 'English']];
  var SCRIPT_RE = /^(gu|hi|en|ia)$/;

  // First launch (DESIGN.md contract 4, "The English reader"): with no saved settings the page is rendered for the
  // device, the first of navigator.languages that is Gujarati (gu) or Hindi (hi) deciding, otherwise English (IAST),
  // and a welcome sheet offers the four renderings. A reader of an earlier version who never opened the settings has
  // no saved prefs but has favourites, recents or a last pada: they keep Gujarati, the old default, and see no
  // welcome. ym.welcome.v1 is written when the welcome is first shown ({done: false}) and when it is answered
  // ({done: true}), so an app closed with the welcome still open shows it again, whatever else it saved meanwhile.
  function deviceScript() {
    var list = [];
    try {
      if (navigator.languages && navigator.languages.length) list = Array.prototype.slice.call(navigator.languages);
      else if (navigator.language) list = [navigator.language];
    } catch (e) {
      list = [];
    }
    for (var i = 0; i < list.length; i++) {
      var l = String(list[i] || '').toLowerCase();
      if (/^gu([-_]|$)/.test(l)) return 'gu';
      if (/^hi([-_]|$)/.test(l)) return 'hi';
    }
    return 'ia';
  }
  var DEVICE_SCRIPT = deviceScript();
  var welcome = (function () {
    var w = store.get('ym.welcome.v1');
    if (w && typeof w === 'object') return w.done ? 'done' : 'pending';
    if (store.get('ym.prefs.v1')) return 'done';
    var used = ['ym.favs.v1', 'ym.recent.v1', 'ym.last.v1'].some(function (k) { return store.get(k) !== null; });
    return used ? 'earlier' : 'new';
  }());
  // the welcome sheet is offered only where the answer can be kept (without storage it would come back every time)
  var welcomeDue = store.ok && (welcome === 'new' || welcome === 'pending');
  var prefs = (function () {
    var p = store.get('ym.prefs.v1') || {};
    var theme = /^(light|sepia|dark)$/.test(p.theme) ? p.theme : '';
    // themeChosen: the reader picked a theme in the settings; until then the app follows the phone's dark mode.
    // Prefs saved before this flag existed hold "light" by default, so only sepia or dark counts as a choice there.
    var chosen = typeof p.themeChosen === 'boolean' ? p.themeChosen && !!theme : (theme === 'sepia' || theme === 'dark');
    return {
      // 'en' keeps its meaning from earlier versions (Hinglish); 'ia' (English, IAST) is new
      script: SCRIPT_RE.test(p.script) ? p.script : (welcome === 'new' || welcome === 'pending' ? DEVICE_SCRIPT : 'gu'),
      second: SCRIPT_RE.test(p.second) ? p.second : '',
      size: typeof p.size === 'number' && p.size >= 0 && p.size < SIZE_STEPS.length ? Math.round(p.size) : SIZE_DEFAULT,
      theme: chosen ? theme : 'light',
      themeChosen: chosen,
      keepOn: !!p.keepOn,
      cardStyle: /^(pothi|maroon|plain)$/.test(p.cardStyle) ? p.cardStyle : 'pothi'
    };
  }());
  function savePrefs() { store.set('ym.prefs.v1', prefs); }

  var favs = (store.get('ym.favs.v1') || []).filter(function (x) { return typeof x === 'string'; });
  var recents = (store.get('ym.recent.v1') || []).filter(function (x) { return typeof x === 'string'; });
  var last = store.get('ym.last.v1');
  if (!last || typeof last.uid !== 'string') last = null;

  /* ---- text in the chosen script ------------------------------------------------------------------------ */

  // The app's script ids and what they mean elsewhere: lib/translit.js calls IAST 'iast'; the interface language,
  // and the wording the data carries for editorial notes and the edition (fields hi, en), are English for both
  // Roman renderings; lang attributes name the language of the text (IAST: the printed Gujarati in Latin letters).
  function libScript(script) { return script === 'ia' ? 'iast' : script; }
  function ownKey(script) { return script === 'ia' ? 'en' : script; }
  function uiLang(script) { return script === 'ia' ? 'en' : script; }
  function textLang(script) { return script === 'ia' ? 'gu-Latn' : script; }
  // A sort key with the marks folded away (ā → a, ś → s, ṭ → t, m̐ → m), for the alphabetical lists in IAST.
  function foldMarks(s) {
    return (s.normalize ? s.normalize('NFD') : s).replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }

  var cvCache = {};
  function cv(gu, script, plain) {
    gu = str(gu);
    script = script || prefs.script;
    if (script === 'gu' || !gu) return gu;
    var key = script + (plain ? '0' : '1') + gu;
    var hit = cvCache[key];
    if (hit !== undefined) return hit;
    // IAST is never capitalised; Hinglish capitalises the start of a line unless the text is a fragment (plain)
    var out = T.convert(gu, libScript(script), script === 'en' ? { capitalize: !plain } : undefined);
    if (gu.length < 400) cvCache[key] = out;
    return out;
  }
  // A line in a script: its own wording when the data gives one (editorial notes), else the script conversion.
  function lineText(ln, script, plain) {
    script = script || prefs.script;
    if (script !== 'gu' && ln.tr && ln.tr[ownKey(script)]) return ln.tr[ownKey(script)];
    return cv(ln.t, script, plain);
  }
  function lang() { return uiLang(prefs.script); }
  function t(key, values) { return I18n.t(lang(), key, values); }
  var DIGITS = { gu: '૦૧૨૩૪૫૬૭૮૯', hi: '०१२३४५६७८९' };
  function num(n, script) {
    var s = String(n);
    var d = DIGITS[script || prefs.script];
    if (!d) return s;
    return s.replace(/[0-9]/g, function (c) { return d.charAt(+c); });
  }
  // Keep a daṇḍa and its verse number with the word before them (layout only; same length).
  function glue(s) { return s.replace(/ ([।॥|])/g, ' $1'); }
  // HTML of a line with the highlight ranges marked. A daṇḍa is glued to the word before it, and a word joiner
  // (U+2060) after a daṇḍa that a verse number follows keeps "॥૧॥" whole (the daṇḍa is a break opportunity).
  function marked(s, ranges) {
    s = glue(s);
    var pieces = [];
    var at = 0;
    (ranges || []).forEach(function (r) {
      var a = Math.max(at, r[0]);
      var b = Math.min(s.length, r[1]);
      if (b <= a) return;
      if (a > at) pieces.push([s.slice(at, a), false]);
      pieces.push([s.slice(a, b), true]);
      at = b;
    });
    if (at < s.length) pieces.push([s.slice(at), false]);
    var out = '';
    for (var i = 0; i < pieces.length; i++) {
      var txt = pieces[i][0];
      var next = i + 1 < pieces.length ? pieces[i + 1][0].charAt(0) : '';
      txt = txt.replace(/([\u0964\u0965|])(?=[^\s\u0964\u0965|])/g, '$1\u2060');
      if (/[\u0964\u0965|]$/.test(txt) && next && !/[\s\u0964\u0965|]/.test(next)) txt += '\u2060';
      out += pieces[i][1] ? '<mark>' + esc(txt) + '</mark>' : esc(txt);
    }
    return out;
  }

  /* ---- the book model ----------------------------------------------------------------------------------- */

  var pads = [];
  var uids = [];
  var ids = [];
  var byUid = {};
  var linesCache = [];
  var sections = [];
  var secById = {};
  var ragaGroups = [];
  var ragaByName = {};
  // poets (pads[].poet: the signature or credit the book prints, data/poets.json; "" when none is identified)
  var poetGroups = [];
  var poetByName = {};

  function buildModel() {
    pads = Array.isArray(BOOK.pads) ? BOOK.pads.filter(function (p) { return p && typeof p === 'object'; }) : [];
    var seen = {};
    pads.forEach(function (p, i) {
      var id = str(p.id) || String(i + 1);
      var n = (seen[id] || 0) + 1;
      seen[id] = n;
      var uid = n === 1 ? id : id + '~' + n;
      uids.push(uid);
      ids.push(id);
      byUid[uid] = i;
    });
    (Array.isArray(BOOK.sections) ? BOOK.sections : []).forEach(function (s) {
      if (!s || secById[str(s.id)]) return;
      var sec = { id: str(s.id), title: str(s.title), sub: str(s.sub).trim(), pis: [] };
      secById[sec.id] = sec;
      sections.push(sec);
    });
    pads.forEach(function (p, i) {
      var sid = str(p.section);
      var sec = secById[sid];
      if (!sec) {
        sec = { id: sid, title: '', sub: '', pis: [] };
        secById[sid] = sec;
        sections.push(sec);
      }
      sec.pis.push(i);
    });
    pads.forEach(function (p, i) {
      var g = str(p.ragaGroup).trim();
      var grp = ragaByName[g];
      if (!grp) {
        grp = { name: g, pis: [] };
        ragaByName[g] = grp;
        ragaGroups.push(grp);
      }
      grp.pis.push(i);
    });
    pads.forEach(function (p, i) {
      var name = str(p.poet).trim();
      var grp = poetByName[name];
      if (!grp) {
        grp = { name: name, pis: [] };
        poetByName[name] = grp;
        poetGroups.push(grp);
      }
      grp.pis.push(i);
    });
  }

  function linesOf(pi) {
    if (!linesCache[pi]) linesCache[pi] = Lines.padLines(pads[pi]);
    return linesCache[pi];
  }
  function firstLineOf(pi) {
    var p = pads[pi];
    if (p.first) return str(p.first);
    var ls = linesOf(pi);
    if (!ls.length) return '';
    return ls[Lines.firstLineIndex(ls)].t.replace(/\s*[।॥][\s।॥૦-૯]*$/, '');
  }
  function padNo(pi, script) {
    var p = pads[pi];
    return cv(str(p.no) || str(p.id), script);
  }
  function padHeading(pi, script) {
    var p = pads[pi];
    if (p.heading) return cv(p.heading, script);
    var h = 'પદ-' + (str(p.no) || str(p.id));
    if (p.raga) h += ' રાગ ' + p.raga;
    return cv(h, script);
  }
  function ragaName(g, script) {
    return g ? cv(g, script) : t('noRaga');
  }
  // A poet's name in the chosen letters: a name, so in English letters each word takes a capital (cvName below)
  function poetName(name, script) {
    return name ? cvName(name, script) : t('noPoet');
  }
  function sectionTitle(sec, script) {
    return sec.title ? cv(sec.title, script) : (t('section') + ' ' + num(sec.id, script));
  }
  // A name (the book's title, its editor and publisher): in English letters each word takes a capital, as a name
  // does in English. The text of the book itself is never capitalised in IAST.
  function nameCase(s) {
    return s.replace(/(^|[\s(\-\u2013])([^\s(\-\u2013])/g, function (m, a, b) { return a + b.toUpperCase(); });
  }
  function cvName(gu, script) {
    script = script || prefs.script;
    return script === 'ia' || script === 'en' ? nameCase(cv(gu, script, true)) : cv(gu, script);
  }
  function bookTitle(script) {
    return cvName(str(BOOK.meta && BOOK.meta.title) || 'શ્રી વલ્લભ યશોગાન માધુરી', script);
  }
  // The title of a piece of front matter: with the interface in English, the preface is called by its English name
  // in links and in the top bar (its own heading on the page stays as printed, in the chosen letters).
  function frontLabel(f, script) {
    var own = str(f && f.title);
    if (lang() === 'en' && (!own || own === 'પ્રાક્કથન')) return t('preface');
    return cv(own || t('preface'), script);
  }
  function rangeOf(pis, script) {
    if (!pis.length) return '';
    var a = padNo(pis[0], script);
    var b = padNo(pis[pis.length - 1], script);
    return a === b ? t('pada') + ' ' + a : t('padRange', { a: a, b: b });
  }

  /* ---- search ------------------------------------------------------------------------------------------- */

  var keysState = 'none';
  var keysWaiters = [];
  function loadKeys() {
    if (keysState === 'ready' || keysState === 'failed') return Promise.resolve();
    return new Promise(function (resolve) {
      keysWaiters.push(resolve);
      if (keysState === 'loading') return;
      keysState = 'loading';
      var s = document.createElement('script');
      s.src = 'data/keys.js';
      var done = function (ok) {
        keysState = ok && window.BOOK_KEYS ? 'ready' : 'failed';
        PERF.keysLoaded = now();
        var w = keysWaiters;
        keysWaiters = [];
        w.forEach(function (f) { f(); });
      };
      s.onload = function () { done(true); };
      s.onerror = function () { done(false); };
      document.body.appendChild(s);
    });
  }
  function keysSource(pi) {
    var K = window.BOOK_KEYS;
    if (!K || K.format !== Lines.KEYS_FORMAT || K.translit !== T.version || !K.keys || !K.sig) return null;
    if (typeof K.keys[pi] !== 'string' || K.sig[pi] !== Lines.signature(linesOf(pi))) return null;
    return K.keys[pi].split('\n');
  }
  var searcher = null;
  function getSearcher() {
    if (!searcher) {
      var all = [];
      for (var i = 0; i < pads.length; i++) all.push(linesOf(i));
      searcher = YMSearch.create(T, all, keysSource);
    }
    return searcher;
  }
  var ragaKeys = null;
  function ragaMatches(q) {
    if (!q.words.length || q.number !== null) return [];
    if (!ragaKeys) ragaKeys = ragaGroups.map(function (g) { return T.wordKeys(g.name); });
    var out = [];
    ragaGroups.forEach(function (g, i) {
      if (!g.name) return;
      var m = T.matchKey(ragaKeys[i], q);
      if (m && m.tier === 1 && m.start === 0) out.push(g);
    });
    return out.slice(0, 6);
  }

  var poetKeys = null;
  function poetMatches(q) {
    if (!q.words.length || q.number !== null) return [];
    if (!poetKeys) poetKeys = poetGroups.map(function (g) { return T.wordKeys(g.name); });
    var out = [];
    poetGroups.forEach(function (g, i) {
      if (!g.name) return;
      var m = T.matchKey(poetKeys[i], q);
      if (m && m.tier === 1 && m.start === 0) out.push(g);
    });
    out.sort(function (a, b) { return b.pis.length - a.pis.length; });
    return out.slice(0, 4);
  }

  /* ---- icons and ornaments ------------------------------------------------------------------------------ */

  var ICONS = {
    back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    heart: '<path d="M12 20s-7-4.4-9.2-9C1.4 8 3.2 4.6 6.6 4.6c2.2 0 3.6 1.3 5.4 3.3 1.8-2 3.2-3.3 5.4-3.3 3.4 0 5.2 3.4 3.8 6.4C19 15.6 12 20 12 20z"/>',
    share: '<circle cx="18" cy="5.5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="18.5" r="2.5"/><path d="M8.2 10.8l7.6-4.1M8.2 13.2l7.6 4.1"/>',
    chevR: '<path d="M9 6l6 6-6 6"/>',
    chevL: '<path d="M15 6l-6 6 6 6"/>',
    book: '<path d="M4 5.5c2.5-1 5.5-1 8 .5 2.5-1.5 5.5-1.5 8-.5V19c-2.5-1-5.5-1-8 .5-2.5-1.5-5.5-1.5-8-.5z"/><path d="M12 6v13.5"/>',
    music: '<path d="M9 17.5V6.5l10-2.2v11"/><circle cx="7" cy="17.5" r="2.2"/><circle cx="17" cy="15.3" r="2.2"/>',
    lines: '<path d="M5 6.5h14M5 11.5h10M5 16.5h12"/>',
    clock: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4.2l2.8 1.8"/>',
    info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.2M12 7.8v.1"/>',
    flag: '<path d="M6 21V4.5M6 4.5h11l-2.2 4 2.2 4H6"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5.5 15V6a1.5 1.5 0 011.5-1.5h9"/>',
    image: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M20.5 16l-5-5-8.5 8"/>',
    text: '<path d="M6 7h12M6 11h12M6 15h8"/>',
    download: '<path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/>',
    home: '<path d="M4 11l8-7 8 7M6.5 9.5V20h11V9.5"/>',
    preface: '<path d="M7 4h8l3 3v13H7z"/><path d="M10 10h5M10 13.5h5M10 17h3"/>',
    phone: '<rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M12 7.5v7M8.8 11.3l3.2 3.2 3.2-3.2M10.5 18.5h3"/>',
    settings: '<path d="M4 7h9M18 7h2M4 17h3M12 17h8"/><circle cx="15.5" cy="7" r="2.5"/><circle cx="9.5" cy="17" r="2.5"/>',
    poet: '<path d="M19.5 4.5C13 5.5 8.5 10 6.5 17.5L5.5 20"/><path d="M7.5 15c3.5-.3 6.6-2 8.6-5.2M10.5 11h5"/>',
    hash: '<path d="M10 4L8 20M16 4l-2 16M5 9h15M4 15h15"/>'
  };
  // Glyphs of Safari's buttons, drawn in the steps of the install instruction ({share} … in js/i18n.js).
  var GLYPHS = {
    share: '<path d="M12 3.5v11M8 7.2l4-3.9 4 3.9"/><path d="M8.5 10H6.5v10.5h11V10h-2"/>',
    more: '<circle cx="12" cy="12" r="9"/><circle cx="7.8" cy="12" r="1.1" class="dot"/><circle cx="12" cy="12" r="1.1" class="dot"/><circle cx="16.2" cy="12" r="1.1" class="dot"/>',
    menu: '<rect x="4" y="4.5" width="16" height="15" rx="3"/><path d="M8 9.5h8M8 12.5h8M8 15.5h5"/>',
    add: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.5v7M8.5 12h7"/>',
    toggle: '<rect x="2.5" y="7" width="19" height="10" rx="5" class="on"/><circle cx="16.5" cy="12" r="3.6" class="knob"/>'
  };
  function glyphs(html) {
    return html.replace(/\{(share|more|menu|add|toggle)\}/g, function (all, g) {
      return '<span class="gl gl-' + g + '"><svg viewBox="0 0 24 24" aria-hidden="true">' + GLYPHS[g] + '</svg></span>';
    });
  }
  function icon(name, cls) {
    return '<svg class="ico' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" aria-hidden="true">' + ICONS[name] + '</svg>';
  }
  var LOTUS = '<svg class="lotus" viewBox="0 0 64 40" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M32 3c6 8 7 19 0 30c-7-11-6-22 0-30z"/><path d="M32 33c-3-9-9-16-17-19c1 9 7 16 17 19z"/><path d="M32 33c3-9 9-16 17-19c-1 9-7 16-17 19z"/><path d="M32 33c-8-3-17-4-26-1c7 4 17 5 26 1z"/><path d="M32 33c8-3 17-4 26-1c-7 4-17 5-26 1z"/><path d="M14 37h36"/></g></svg>';
  function orn(end) {
    if (end) {
      return '<div class="orn end" aria-hidden="true"><svg viewBox="0 0 30 30"><g fill="none" stroke="currentColor" stroke-width="1.3"><path d="M15 4c3.5 4.5 3.5 11 0 17c-3.5-6-3.5-12.5 0-17z"/><path d="M15 21c-2-5-6-8.5-10.5-9.5c.8 5 4.8 8.6 10.5 9.5zM15 21c2-5 6-8.5 10.5-9.5c-.8 5-4.8 8.6-10.5 9.5z"/></g><circle cx="15" cy="26" r="1.5" fill="currentColor"/></svg></div>';
    }
    return '<div class="orn" aria-hidden="true"><svg viewBox="0 0 46 14"><path d="M23 1.5l5.5 5.5-5.5 5.5-5.5-5.5z" fill="currentColor"/><circle cx="10" cy="7" r="1.7" fill="currentColor"/><circle cx="36" cy="7" r="1.7" fill="currentColor"/><circle cx="3" cy="7" r="1" fill="currentColor"/><circle cx="43" cy="7" r="1" fill="currentColor"/></svg></div>';
  }
  /* ---- routing and history ------------------------------------------------------------------------------ */

  var route = { name: 'home' };
  var depth = 0;
  var replacing = false;
  var firstRender = true;
  var slideDir = '';

  function parseRoute() {
    var h = location.hash.replace(/^#/, '');
    var qi = h.indexOf('?');
    var path = qi >= 0 ? h.slice(0, qi) : h;
    var query = {};
    if (qi >= 0) {
      h.slice(qi + 1).split('&').forEach(function (kv) {
        if (!kv) return;
        var j = kv.indexOf('=');
        query[dec(j >= 0 ? kv.slice(0, j) : kv)] = dec(j >= 0 ? kv.slice(j + 1).replace(/\+/g, ' ') : '');
      });
    }
    var parts = path.split('/').filter(function (x) { return x; }).map(dec);
    return { name: parts[0] || 'home', arg: parts.length > 1 ? parts.slice(1).join('/') : '', query: query, hash: '#' + h };
  }

  function go(hash, opts) {
    opts = opts || {};
    if (!opts.replace && !firstRender && !sheet) {
      clearTimeout(scrollTimer);
      saveScroll();
    }
    if (opts.replace) {
      replacing = true;
      location.replace(hash);
    } else {
      location.hash = hash;
    }
  }

  function parentOf(r) {
    if (r.name === 'pad') {
      var pi = byUid[r.arg];
      if (pi !== undefined && secById[str(pads[pi].section)]) return '#/section/' + enc(str(pads[pi].section));
      return '#/';
    }
    if (r.name === 'section') return '#/sections';
    if (r.name === 'raga') return '#/ragas';
    return '#/';
  }

  // The answer to the system back gesture and to the bar's back arrow.
  function handleBack(fromBar) {
    clearTimeout(searchTimer); // a search still waiting for its debounce must not rewrite the entry we go back to
    if (sheet) {
      closeSheet();
      return true;
    }
    if (route.name === 'home') return false;
    if (depth > 0) {
      history.back();
      return true;
    }
    go(parentOf(route), { replace: true });
    return true;
  }
  window.onAndroidBack = function () {
    try {
      return handleBack(false);
    } catch (e) {
      return false;
    }
  };

  function syncCanGoBack() {
    if (bridgeHas('setCanGoBack')) {
      try { bridge.setCanGoBack(!!sheet || route.name !== 'home'); } catch (e) { /* host without it */ }
    }
  }

  var renderedHash = null;
  function onHashChange() {
    var st = history.state;
    if (renderedHash === location.hash && st && typeof st.d === 'number' && !replacing) return;
    if (!st || typeof st.d !== 'number') {
      var d = replacing ? depth : (firstRender ? 0 : depth + 1);
      try { history.replaceState({ d: d }, ''); } catch (e) { /* ignore */ }
      st = { d: d };
    }
    replacing = false;
    depth = st.d;
    if (sheet) closeSheet(true);
    render();
  }

  /* ---- scroll position (survives reload: history.state, then storage) ----------------------------------- */

  var scrollTimer = 0;
  // the line at the top of the reader, so that turning the phone (a resize: the host handles rotation itself)
  // keeps the reader on the same line instead of the same pixel offset into a reflowed text
  var placeAnchor = null;
  var lastWidth = window.innerWidth;
  function saveScroll() {
    scrollTimer = 0;
    var y = Math.round(window.pageYOffset || 0);
    placeAnchor = (route.name === 'pad' || route.name === 'front') && y > 0 ? findAnchor() : null;
    var st = history.state || {};
    var keep = { d: typeof st.d === 'number' ? st.d : depth, y: y };
    // the number of search results drawn, so that Back from a pada draws as many again and lands on the same row
    if (route.name === 'search' && lastShown) keep.n = lastShown.shown;
    try { history.replaceState(keep, ''); } catch (e) { /* ignore */ }
    store.set('ym.scroll.v1', { hash: location.hash, y: y });
    if (route.name === 'pad' && last && last.uid === route.arg) {
      last.y = y;
      store.set('ym.last.v1', last);
    }
  }
  window.addEventListener('scroll', function () {
    if (!scrollTimer) scrollTimer = setTimeout(saveScroll, 300);
  }, { passive: true });
  window.addEventListener('pagehide', saveScroll);
  window.addEventListener('resize', function () {
    var w = window.innerWidth;
    if (w === lastWidth) return; // the keyboard opening or closing changes only the height
    lastWidth = w;
    if (placeAnchor && placeAnchor.li !== null && !sheet) restoreAnchor(placeAnchor);
  });
  document.addEventListener('visibilitychange', function () { if (document.hidden) saveScroll(); });

  // The late scrolls (after the fonts, 120 ms) apply only while the same screen is shown: a screen left meanwhile
  // (Back to a list, then at once a pada) must not be pulled back to the list's place.
  var restoreSeq = 0;
  function restoreScroll(y) {
    window.scrollTo(0, y);
    var userMoved = false;
    var seq = ++restoreSeq;
    var hash = location.hash;
    var mark = function () { userMoved = true; };
    var still = function () { return !userMoved && seq === restoreSeq && location.hash === hash; };
    window.addEventListener('touchstart', mark, { once: true, passive: true });
    window.addEventListener('wheel', mark, { once: true, passive: true });
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () { if (still()) window.scrollTo(0, y); });
    }
    setTimeout(function () { if (still() && Math.abs(window.pageYOffset - y) > 2) window.scrollTo(0, y); }, 120);
  }

  /* ---- theme, script, size ------------------------------------------------------------------------------ */

  var THEME_BAR = { light: '#6c1826', sepia: '#5b2816', dark: '#24120f' };
  var darkQuery = null;
  try { darkQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null; } catch (e) { darkQuery = null; }
  // the theme on screen: the reader's choice, else the phone's dark mode (js/boot.js decides the same way)
  function themeNow() {
    if (prefs.themeChosen) return prefs.theme;
    return darkQuery && darkQuery.matches ? 'dark' : 'light';
  }
  function uiScale() {
    return Math.max(0.9, SIZE_STEPS[prefs.size] / SIZE_STEPS[SIZE_DEFAULT]);
  }
  var lookTheme = '';
  function applyLook() {
    var theme = themeNow();
    var ui = uiScale();
    var root = document.documentElement;
    root.className = 't-' + theme + (ui > 1.05 ? ' ui-m' : '') + (ui >= 1.2 ? ' ui-l' : '');
    root.lang = uiLang(prefs.script);
    root.style.setProperty('--rs', SIZE_STEPS[prefs.size] + 'px');
    root.style.setProperty('--ui', String(Math.round(ui * 10000) / 10000));
    document.body.className = 's-' + prefs.script;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', THEME_BAR[theme]);
    // the name Safari offers under the Home Screen icon, in the reading language now in force (js/boot.js: only on
    // the site in a browser on iOS; Gujarati, Hindi, or English for both Roman renderings)
    if (window.YMSiteName) {
      try { window.YMSiteName.set(prefs.script); } catch (e) { /* the names stay */ }
    }
    lookTheme = theme;
    if (bridgeHas('setTheme')) {
      try { bridge.setTheme(theme); } catch (e) { /* ignore */ }
    }
  }
  // Safari reads the page's web app manifest, which gives the name it offers for the Home Screen, once per page
  // load (js/boot.js): after the reader has chosen a reading language of another name, the page is loaded again
  // (on the site in a browser on iOS only; the choice is saved and the address keeps the screen). Not while the
  // phone is offline with no service worker in control: the page could not load again.
  function reloadForSiteName() {
    var s = window.YMSiteName;
    if (!s || typeof s.stale !== 'function' || !s.stale(prefs.script)) return;
    var sw = navigator.serviceWorker;
    if (!(sw && sw.controller) && navigator.onLine === false) return;
    setTimeout(function () { location.reload(); }, 0);
  }
  // the phone switches between light and dark while the app is open: follow it unless the reader chose a theme
  function onSchemeChange() {
    if (!prefs.themeChosen && themeNow() !== lookTheme) {
      applyLook();
      refreshSettingsSheet();
    }
  }
  if (darkQuery) {
    if (typeof darkQuery.addEventListener === 'function') darkQuery.addEventListener('change', onSchemeChange);
    else if (typeof darkQuery.addListener === 'function') darkQuery.addListener(onSchemeChange);
  }

  var wakeLock = null;
  function setKeepOn(on) {
    if (bridgeHas('setKeepScreenOn')) {
      try { bridge.setKeepScreenOn(!!on); } catch (e) { /* ignore */ }
      return;
    }
    if (on && !wakeLock && navigator.wakeLock && navigator.wakeLock.request) {
      navigator.wakeLock.request('screen').then(function (l) { wakeLock = l; }).catch(function () { wakeLock = null; });
    } else if (!on && wakeLock) {
      try { wakeLock.release(); } catch (e) { /* ignore */ }
      wakeLock = null;
    }
  }
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && route.name === 'pad' && prefs.keepOn && !bridgeHas('setKeepScreenOn')) {
      wakeLock = null;
      setKeepOn(true);
    }
  });

  /* ---- toasts ------------------------------------------------------------------------------------------- */

  var toastEl = null;
  var toastTimer = 0;
  var TOAST_MS = 2600;
  var TOAST_FAIL_MS = 6000;   // a failure says what to do: time to read it
  function toast(msg, ms) {
    if (!msg) return;
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'toast';
      toastEl.setAttribute('role', 'status');
      toastEl.setAttribute('aria-live', 'polite');
    }
    toastEl.textContent = msg;
    if (!toastEl.parentNode) document.body.appendChild(toastEl);
    placeToast();
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { if (toastEl.parentNode) toastEl.parentNode.removeChild(toastEl); }, ms || TOAST_MS);
  }
  // Where a message goes: the lowest place on the screen where it covers no control (button, link, field, the
  // update notice), starting from its own place above the foot of the screen. With a sheet open only the sheet's
  // controls count (the page behind it is dimmed), so a message rises above the sheet's buttons, and above the
  // sheet when there is room; without a sheet it rises above the reader's buttons and the next-pada card when they
  // are in view. It never goes under the top bar or the status bar. If no place is free (a sheet as tall as the
  // screen, a list of rows), it stays at its own place unless another hides at most half as much; what a place hides
  // is counted as the share of each control it covers, so a small button (a sheet's Close) hidden whole counts as
  // much as a whole row. Placed again when the page or a sheet scrolls, the window resizes, an animation (a sheet
  // sliding up) ends, a picture loads or the card's pager appears.
  var CONTROLS = 'button, a[href], input, textarea, select, [role="button"], .notice';
  function placeToast() {
    var el = toastEl;
    if (!el || !el.parentNode) return;
    el.style.bottom = '';
    var vh = window.innerHeight || document.documentElement.clientHeight;
    var r = el.getBoundingClientRect();
    var h = r.height;
    var gap = 8;
    // the status bar's height: the toast's margin-top is env(safe-area-inset-top) (css/app.css)
    var ceil = gap + (parseFloat(getComputedStyle(el).marginTop) || 0);
    var bar = sheet ? null : document.querySelector('#app .bar');
    if (bar) ceil = Math.max(ceil, bar.getBoundingClientRect().bottom + gap);
    var boxes = [];
    var nodes = (sheet ? sheet.el : document).querySelectorAll(CONTROLS);
    for (var i = 0; i < nodes.length; i++) {
      var b = nodes[i].getBoundingClientRect();
      if (b.width < 2 || b.height < 2 || b.bottom <= 0 || b.top >= vh || b.right <= r.left || b.left >= r.right) continue;
      boxes.push(b);
    }
    var cover = function (y) {
      var a = 0;
      boxes.forEach(function (b) {
        var dy = Math.min(y + gap, b.bottom) - Math.max(y - h - gap, b.top);
        if (dy > 0) a += Math.min(dy, b.height) * (Math.min(r.right, b.right) - Math.max(r.left, b.left)) / (b.width * b.height);
      });
      return a;
    };
    var ys = [r.bottom];
    boxes.forEach(function (b) { if (b.top - gap < r.bottom) ys.push(b.top - gap); });
    ys.sort(function (a, b) { return b - a; });
    var best = r.bottom;
    var least = Infinity;
    var own = -1;
    for (var k = 0; k < ys.length; k++) {
      if (ys[k] - h < ceil) break;
      var c = cover(ys[k]);
      if (own < 0) own = c;
      if (c < least) { least = c; best = ys[k]; }
      if (!c) break;
    }
    // nowhere free: moving is worth it only where the message hides at most half as much
    if (least > 0 && least * 2 > own) best = r.bottom;
    if (best !== r.bottom) el.style.bottom = Math.round(vh - best) + 'px';
  }
  var placeQueued = false;
  function placeToastSoon() {
    if (placeQueued || !toastEl || !toastEl.parentNode) return;
    placeQueued = true;
    (window.requestAnimationFrame || function (f) { return setTimeout(f, 16); })(function () { placeQueued = false; placeToast(); });
  }
  window.addEventListener('scroll', placeToastSoon, true);
  window.addEventListener('resize', placeToastSoon);
  document.addEventListener('animationend', placeToastSoon, true);   // a sheet that was still sliding up
  document.addEventListener('load', placeToastSoon, true);           // the card's picture, which sets its height
  // A host reports the result of a share, copy or save. "photos-denied|<the app's name in Settings>" (iOS: adding to
  // Photos is not allowed) gets its own message saying where to allow it; other failures name the host's message.
  window.onAndroidResult = function (action, ok, message) {
    var m = message === undefined || message === null ? '' : String(message);
    if (!ok) {
      if (m === 'cancelled') return;
      if (m === 'photos-denied' || m.indexOf('photos-denied|') === 0) {
        toast(t('photosDenied', { app: m.slice('photos-denied|'.length).trim() || 'Yashogan' }), TOAST_FAIL_MS);
        return;
      }
      toast(t('failed') + (m ? ' (' + m + ')' : ''), TOAST_FAIL_MS);
      return;
    }
    // Android 13 and later confirm a copy themselves; a second message would repeat theirs
    if (action === 'copyText') { if (!systemConfirmsCopy()) toast(t('copied')); }
    else if (action === 'saveImage') toast(t('saved'));
  };

  // Inside the Android app on Android 13 or later the system shows its own confirmation of a copy.
  function systemConfirmsCopy() {
    if (!bridge) return false;
    var m = /Android (\d+)/.exec(navigator.userAgent || '');
    return !!m && +m[1] >= 13;
  }

  /* ---- views -------------------------------------------------------------------------------------------- */

  // The bar at the top of a screen: a labelled Back button (never an icon alone: DESIGN.md "Redesign"), the title,
  // and on a few screens one more labelled button. The four main screens are reached from the bottom bar instead.
  function bar(title, sub, actions, noBack) {
    var h = '<header class="bar">';
    if (!noBack) h += '<button class="ib back" data-act="back" aria-label="' + esc(t('back')) + '">' + icon('back') + '<span class="bl">' + esc(t('back')) + '</span></button>';
    h += '<div class="ttl' + (noBack ? ' solo' : '') + '"><span>' + esc(title) + '</span>' + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</div>';
    h += actions || '';
    h += '</header>';
    return h;
  }

  // The bottom bar (DESIGN.md "Redesign" 1): Home, Search, Favourites, Settings, each an icon and a word, on every
  // screen. The tab of the screen on view is marked; a pada keeps the tab it was opened from.
  var TABS = [['home', '#/', 'home', 'tabHome'], ['search', '#/search', 'search', 'tabSearch'],
    ['favs', '#/favs', 'heart', 'tabFavs'], ['settings', '#/settings', 'settings', 'tabSettings']];
  var lastTab = 'home';
  var lastQuery = '';
  function tabOf(r) {
    if (r.name === 'search' || r.name === 'favs' || r.name === 'settings') return r.name;
    if (r.name === 'pad') return lastTab;
    return 'home';
  }
  function tabbar(active) {
    var h = '<nav class="tabbar" aria-label="' + esc(t('tabHome') + ', ' + t('tabSearch') + ', ' + t('tabFavs') + ', ' + t('tabSettings')) + '">';
    TABS.forEach(function (tb) {
      var href = tb[0] === 'search' && lastQuery ? '#/search?q=' + enc(lastQuery) : tb[1];
      h += '<a class="tab' + (tb[0] === active ? ' on' : '') + '" href="' + href + '" data-act="tab" data-v="' + tb[0] + '"' +
        (tb[0] === active ? ' aria-current="page"' : '') + '>' + icon(tb[2]) + '<span>' + esc(t(tb[3])) + '</span></a>';
    });
    return h + '</nav>';
  }

  // One pada in a list: its number in a fixed column, its first line as the title, one small line naming its
  // section, raga and poet (what the list itself already says is left out), and, in search results, the matched
  // line when it is not the first line.
  function padRow(pi, opts) {
    opts = opts || {};
    var sc = prefs.script;
    var p = pads[pi];
    var text = opts.html !== undefined ? opts.html : esc(glue(cv(firstLineOf(pi), sc)));
    var meta = [];
    if (opts.section) {
      var sec = secById[str(p.section)];
      if (sec) meta.push(esc(sectionTitle(sec, sc)));
    }
    if (!opts.noRaga) {
      if (p.raga) meta.push('<span class="rg">' + esc(cv(p.raga, sc, true)) + '</span>');
      else if (p.title) meta.push('<span class="rg">' + esc(cv(p.title, sc, true)) + '</span>');
    }
    if (!opts.noPoet && p.poet) meta.push('<span class="po">' + esc(poetName(str(p.poet), sc)) + '</span>');
    var href = '#/pad/' + enc(uids[pi]) + (opts.hl ? '?hl=' + enc(opts.hl) : '');
    return '<li><a class="row" href="' + href + '"><span class="no">' + esc(padNo(pi, sc)) + '</span><span class="tx">' +
      '<span class="fl' + (opts.noClamp ? '' : ' clamp') + '">' + text + '</span>' +
      (meta.length ? '<span class="mt">' + meta.join(' · ') + '</span>' : '') +
      (opts.ex ? '<span class="ex">' + opts.ex + '</span>' : '') + '</span></a></li>';
  }

  function emptyState(ic, title, help, extra) {
    return '<div class="empty"><div class="ei">' + icon(ic) + '</div><h2>' + esc(title) + '</h2>' + (help ? '<p>' + esc(help) + '</p>' : '') + (extra || '') + '</div>';
  }

  // The box that opens a pada by its number, at once (Home; DESIGN.md "Redesign" 4). The phone shows its number pad.
  function gotoBox() {
    return '<section class="goto" aria-labelledby="goto-h"><h2 id="goto-h">' + esc(t('gotoTitle')) + '</h2>' +
      '<div class="gotorow"><input id="goto" type="text" inputmode="numeric" pattern="[0-9]*" enterkeyhint="go" autocomplete="off" ' +
      'aria-label="' + esc(t('gotoLabel')) + '" placeholder="' + esc(num(ids.length ? 1 : 0) + ' – ' + padNo(pads.length - 1)) + '">' +
      '<button class="btn" data-act="goto">' + esc(t('gotoBtn')) + '</button></div>' +
      '<p class="gotomsg" id="gotomsg" role="status" aria-live="polite"></p></section>';
  }
  // A typed number in any digits (0-9, Gujarati, Devanagari), with an optional a/b: the pada's address, or null
  function padFromNumber(text) {
    var s = str(text).trim().replace(/[૦-૯]/g, function (c) { return String(c.charCodeAt(0) - 0xAE6); })
      .replace(/[०-९]/g, function (c) { return String(c.charCodeAt(0) - 0x966); }).replace(/\s+/g, '').toLowerCase();
    if (!/^[0-9]+[a-d]?$/.test(s)) return null;
    s = s.replace(/^0+(?=[0-9])/, '');
    return byUid[s] !== undefined ? s : null;
  }
  function gotoPad() {
    var input = document.getElementById('goto');
    var msg = document.getElementById('gotomsg');
    if (!input) return;
    var v = input.value.trim();
    var uid = padFromNumber(v);
    if (uid) {
      input.blur();
      lastTab = 'home';
      go('#/pad/' + enc(uid));
      return;
    }
    if (msg) {
      msg.textContent = !v ? t('gotoEmpty') : (/[0-9૦-૯०-९]/.test(v) ? t('noPad', { n: v }) + '. ' : '') +
        t('gotoRange', { a: padNo(0), b: padNo(pads.length - 1) });
    }
    try { input.focus(); } catch (e) { /* ignore */ }
  }

  function viewHome() {
    var sc = prefs.script;
    var nRagas = ragaGroups.filter(function (g) { return g.name; }).length;
    var nPoets = poetGroups.filter(function (g) { return g.name; }).length;
    var h = '<header class="hero">' + LOTUS + invocation(sc) + '<h1>' + esc(bookTitle(sc)) + '</h1><p class="sub">' + esc(t('padas', { n: num(pads.length) })) +
      (BOOK.meta && BOOK.meta.editor ? ' · ' + esc(cvName(BOOK.meta.editor, sc)) : '') + '</p></header>';
    h += '<main class="page home">';
    h += gotoBox();
    h += inviteHtml();
    if (last && byUid[last.uid] !== undefined) {
      var pi = byUid[last.uid];
      h += '<a class="cont" href="#/pad/' + enc(last.uid) + '?at=last"><span class="no">' + esc(padNo(pi, sc)) + '</span><span class="tx"><span class="k">' + esc(t('cont')) + '</span>' +
        '<span class="f">' + esc(glue(cv(firstLineOf(pi), sc))) + '</span></span>' + icon('chevR', 'chev') + '</a>';
    }
    var rec = recents.filter(function (u) { return byUid[u] !== undefined && (!last || u !== last.uid); }).slice(0, 3);
    if (rec.length) {
      h += '<div class="sect-h"><h2>' + esc(t('recent')) + '</h2><a href="#/recent">' + esc(t('seeAll')) + '</a></div>';
      h += '<ul class="list">' + rec.map(function (u) { return padRow(byUid[u]); }).join('') + '</ul>';
    }
    h += '<div class="sect-h"><h2>' + esc(t('browse')) + '</h2></div>';
    h += '<nav class="tiles" aria-label="' + esc(t('browse')) + '">' +
      tile('#/sections', 'book', t('sections'), t('sectionCount', { n: num(sections.length) })) +
      tile('#/ragas', 'music', t('ragas'), t('ragaCount', { n: num(nRagas) })) +
      tile('#/poets', 'poet', t('poets'), t('poetCount', { n: num(nPoets) })) +
      tile('#/first', 'lines', t('firstLines'), t('firstLinesSub')) +
      '</nav>';
    if (lang() === 'en') h += guideLink('glink');
    var fronts = Array.isArray(BOOK.front) ? BOOK.front : [];
    h += '<footer class="foot"><h2 class="vh">' + esc(t('more')) + '</h2><div class="links">';
    fronts.forEach(function (f, i) {
      if (f && f.title) h += '<a href="#/front/' + i + '">' + esc(frontLabel(f, sc)) + '</a>';
    });
    h += '<a href="#/about">' + esc(t('about')) + '</a>';
    h += '</div>';
    if (!store.ok) h += '<p class="lead">' + esc(t('noStorage')) + '</p>';
    h += '</footer></main>';
    return { html: h, title: bookTitle(sc), after: afterHome };
  }
  function afterHome() {
    var input = document.getElementById('goto');
    if (!input) return false;
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); gotoPad(); }
    });
    input.addEventListener('input', function () {
      var msg = document.getElementById('gotomsg');
      if (msg && msg.textContent) msg.textContent = '';
    });
    return false;
  }
  function tile(href, ic, label, sub) {
    return '<a class="tile" href="' + href + '"><span class="ti">' + icon(ic) + '</span><span class="tt"><b>' + esc(label) + '</b><small>' + esc(sub) + '</small></span>' + icon('chevR', 'chev') + '</a>';
  }
  // The invocation printed at the head of the book's body (meta.invocation[0]; the second line repeats the title).
  function invocation(sc) {
    var inv = BOOK.meta && Array.isArray(BOOK.meta.invocation) ? str(BOOK.meta.invocation[0]).trim() : '';
    return inv ? '<p class="inv">' + esc(cv(inv, sc)) + '</p>' : '';
  }

  function viewSections() {
    var sc = prefs.script;
    var h = bar(t('sections'), t('padas', { n: num(pads.length) }));
    h += '<main class="page"><ul class="list">';
    sections.forEach(function (s, i) {
      h += '<li><a class="row" href="#/section/' + enc(s.id) + '"><span class="sn">' + esc(num(i + 1)) + '</span><span class="tx">' +
        '<span class="fl">' + esc(sectionTitle(s, sc)) + '</span>' + (s.sub ? '<span class="sub">' + esc(cv(s.sub, sc)) + '</span>' : '') + '<span class="mt">' + esc(rangeOf(s.pis, sc)) + '</span></span>' +
        '<span class="ct">' + esc(num(s.pis.length)) + '</span></a></li>';
    });
    h += '</ul></main>';
    return { html: h, title: t('sections') };
  }

  function viewSection(id) {
    var s = secById[id];
    if (!s) return viewNotFound();
    var sc = prefs.script;
    var h = bar(sectionTitle(s, sc), t('padas', { n: num(s.pis.length) }) + ' · ' + rangeOf(s.pis, sc));
    h += '<main class="page">' + (s.sub ? '<p class="sec-sub">' + esc(cv(s.sub, sc)) + '</p>' : '') +
      '<ul class="list">' + s.pis.map(function (pi) { return padRow(pi); }).join('') + '</ul></main>';
    return { html: h, title: sectionTitle(s, sc) };
  }

  function collator() {
    try { return new Intl.Collator(uiLang(prefs.script)); } catch (e) { return null; }
  }
  // the text from its first letter on (Latin letters with marks count as letters: ā, ś, ṛ …)
  function sortText(s) {
    return s.replace(/^[^A-Za-z0-9\u00c0-\u024f\u1e00-\u1eff઀-૿ऀ-ॿ]+/, '');
  }
  function compareFn() {
    var col = collator();
    return function (a, b) {
      if (col) return col.compare(a, b);
      return a < b ? -1 : (a > b ? 1 : 0);
    };
  }
  // Alphabetical order of two sort texts in the chosen script. Gujarati and Hindi: the collation of their language.
  // Hinglish: English order, case ignored. IAST: the English alphabet with the marks folded (ā with a, ś and ṣ with
  // s, ṭ with t, ṛ with r), as an English reader looks for a word; where two texts differ only in their marks, the
  // plain letter comes first (sa, śa, ṣa), then the collation decides.
  function sortCompare(sc) {
    var cmp = compareFn();
    if (sc === 'ia') {
      return function (a, b) { return cmp(foldMarks(a), foldMarks(b)) || cmp(a, b); };
    }
    if (sc === 'en') return function (a, b) { return cmp(a.toLowerCase(), b.toLowerCase()); };
    return cmp;
  }

  function viewRagas() {
    var sc = prefs.script;
    var cmp = sortCompare(sc);
    var named = ragaGroups.filter(function (g) { return g.name; }).map(function (g) { return { g: g, label: cv(g.name, sc) }; });
    named.sort(function (a, b) { return cmp(sortText(a.label).toLowerCase(), sortText(b.label).toLowerCase()); });
    var h = bar(t('ragas'), t('ragaCount', { n: num(named.length) }));
    h += '<main class="page"><ul class="list">';
    named.forEach(function (x) {
      h += ragaRow(x.g, x.label);
    });
    h += '</ul>';
    var none = ragaByName[''];
    if (none) h += '<ul class="list">' + ragaRow(none, t('noRaga')) + '</ul>';
    h += '</main>';
    return { html: h, title: t('ragas') };
  }
  function ragaRow(g, label) {
    return '<li><a class="row" href="#/raga/' + enc(g.name || '-') + '"><span class="tx"><span class="fl">' + esc(label) + '</span></span>' +
      '<span class="ct">' + esc(num(g.pis.length)) + '</span>' + icon('chevR', 'chev') + '</a></li>';
  }

  function viewRaga(name) {
    var g = ragaByName[name === '-' ? '' : name];
    if (!g) return viewNotFound();
    var sc = prefs.script;
    var title = ragaName(g.name, sc);
    var h = bar(title, t('padas', { n: num(g.pis.length) }));
    h += '<main class="page"><ul class="list">' + g.pis.map(function (pi) { return padRow(pi, { section: true, noRaga: true }); }).join('') + '</ul></main>';
    return { html: h, title: title };
  }

  // Poets (DESIGN.md "Poets"): every name the book signs or credits, alphabetical in the chosen letters, with the
  // number of padas; the padas whose poet is not named last.
  function viewPoets() {
    var sc = prefs.script;
    var cmp = sortCompare(sc);
    var named = poetGroups.filter(function (g) { return g.name; }).map(function (g) { return { g: g, label: poetName(g.name, sc) }; });
    named.sort(function (a, b) { return cmp(sortText(a.label).toLowerCase(), sortText(b.label).toLowerCase()); });
    var h = bar(t('poets'), t('poetCount', { n: num(named.length) }));
    h += '<main class="page"><p class="lead note">' + esc(t('poetNote')) + '</p><ul class="list">';
    named.forEach(function (x) { h += poetRow(x.g, x.label); });
    h += '</ul>';
    var none = poetByName[''];
    if (none) h += '<ul class="list">' + poetRow(none, t('noPoet')) + '</ul>';
    h += '</main>';
    return { html: h, title: t('poets') };
  }
  function poetRow(g, label) {
    return '<li><a class="row" href="#/poet/' + enc(g.name || '-') + '"><span class="tx"><span class="fl">' + esc(label) + '</span></span>' +
      '<span class="ct">' + esc(num(g.pis.length)) + '</span>' + icon('chevR', 'chev') + '</a></li>';
  }
  function viewPoet(name) {
    var g = poetByName[name === '-' ? '' : name];
    if (!g) return viewNotFound();
    var sc = prefs.script;
    var title = poetName(g.name, sc);
    var h = bar(title, t('padas', { n: num(g.pis.length) }));
    h += '<main class="page"><ul class="list">' + g.pis.map(function (pi) { return padRow(pi, { section: true, noPoet: true }); }).join('') + '</ul></main>';
    return { html: h, title: title };
  }

  // The letter a first line is filed under in the index: Hinglish and IAST under the capital of the plain letter
  // (IAST "śrī" under S, "ānanda" under A; a heading of the index, not part of the text).
  function initialOf(s) {
    var c = s.charAt(0);
    if (prefs.script === 'ia') return foldMarks(c).toUpperCase();
    if (prefs.script === 'en') return c.toUpperCase();
    return c;
  }
  function viewFirst() {
    var sc = prefs.script;
    var cmp = sortCompare(sc);
    var items = pads.map(function (p, pi) {
      var text = cv(firstLineOf(pi), sc);
      return { pi: pi, text: text, key: sortText(text) };
    });
    items.sort(function (a, b) {
      return cmp(a.key, b.key) || a.pi - b.pi;
    });
    var groups = [];
    var cur = null;
    items.forEach(function (it) {
      var k = initialOf(it.key) || '·';
      if (!cur || cur.k !== k) {
        cur = { k: k, items: [] };
        groups.push(cur);
      }
      cur.items.push(it);
    });
    var h = bar(t('firstLines'), t('padas', { n: num(pads.length) }));
    h += '<main class="page"><nav class="letters" aria-label="' + esc(t('firstLines')) + '">';
    groups.forEach(function (g, i) {
      h += '<a href="#/first" data-act="jump" data-to="g' + i + '">' + esc(g.k) + '</a>';
    });
    h += '</nav>';
    groups.forEach(function (g, i) {
      h += '<h2 class="grp" id="g' + i + '">' + esc(g.k) + '</h2><ul class="list">';
      g.items.forEach(function (it) { h += padRow(it.pi, { html: esc(glue(it.text)) }); });
      h += '</ul>';
    });
    h += '</main>';
    return { html: h, title: t('firstLines') };
  }

  function viewList(kind) {
    var list = (kind === 'favs' ? favs : recents).filter(function (u) { return byUid[u] !== undefined; });
    var title = kind === 'favs' ? t('favs') : t('recent');
    var h = bar(title, list.length ? t('padas', { n: num(list.length) }) : '', '', kind === 'favs');
    h += '<main class="page">';
    if (!list.length) {
      h += kind === 'favs' ? emptyState('heart', t('favEmpty'), t('favEmptyHelp')) : emptyState('clock', t('recentEmpty'), t('recentEmptyHelp'));
    } else {
      h += '<ul class="list">' + list.map(function (u) { return padRow(byUid[u], { section: true }); }).join('') + '</ul>';
      if (kind === 'recent') h += '<div class="btnrow"><button class="btn ghost" data-act="clear-recent">' + esc(t('clearRecent')) + '</button></div>';
    }
    h += '</main>';
    return { html: h, title: title };
  }

  // Blocks of a pada (or of a front-matter piece) as reader HTML.
  function bodyHtml(lines, q, hitLines) {
    var sc = prefs.script;
    var sec2 = prefs.second && prefs.second !== sc ? prefs.second : '';
    var opts = { loose: true };
    function lineHtml(ln) {
      var main = lineText(ln, sc);
      var own = main !== cv(ln.t, sc); // written wording, not a conversion: the highlight ranges do not apply
      var r = q && !own ? T.matchRanges(ln.t, q, libScript(sc), opts) : null;
      if (r && r.length) hitLines.push(ln.li);
      var out = marked(main, r);
      var second = '';
      if (sec2) {
        var text2 = lineText(ln, sec2, true);
        var r2 = q && text2 === cv(ln.t, sec2, true) ? T.matchRanges(ln.t, q, libScript(sec2), opts) : null;
        second = marked(text2, r2);
      }
      return { main: out, second: second, hit: !!(r && r.length) };
    }
    var h = '';
    var i = 0;
    while (i < lines.length) {
      var ln = lines[i];
      if (ln.k === 'h') { i++; continue; }
      if (ln.k === 'c' || ln.k === 'p' || ln.k === 'n') {
        var x = lineHtml(ln);
        var cls = ln.k === 'c' ? 'cl' : (ln.k === 'p' ? 'pr' : 'fn');
        h += '<p class="' + cls + (x.hit ? ' hit' : '') + '" id="L' + ln.li + '" data-li="' + ln.li + '">' + x.main +
          (x.second ? '<span class="ln2 s-' + sec2 + '" lang="' + textLang(sec2) + '">' + x.second + '</span>' : '') + '</p>';
        i++;
        continue;
      }
      // a stanza: consecutive lines of one block
      var b = ln.b;
      h += '<div class="st">';
      while (i < lines.length && lines[i].b === b && lines[i].k !== 'h' && lines[i].k !== 'c' && lines[i].k !== 'p' && lines[i].k !== 'n') {
        var l2 = lines[i];
        var y = lineHtml(l2);
        h += '<p class="ln' + (l2.ind ? ' ind' : '') + (y.hit ? ' hit' : '') + '" id="L' + l2.li + '" data-li="' + l2.li + '">' + y.main + '</p>';
        if (y.second) h += '<p class="ln2 s-' + sec2 + (l2.ind ? ' ind' : '') + '" lang="' + textLang(sec2) + '">' + y.second + '</p>';
        i++;
      }
      h += '</div>';
    }
    return h;
  }
  function numbered(lines) {
    return lines.map(function (l, i) { return { t: l.t, k: l.k, b: l.b, i: l.i, ind: l.ind, tr: l.tr, li: i }; });
  }

  function isFav(uid) { return favs.indexOf(uid) >= 0; }

  function viewPad(uid, query) {
    var pi = byUid[uid];
    if (pi === undefined) return viewNotFound();
    var p = pads[pi];
    var sc = prefs.script;
    var lines = numbered(linesOf(pi));
    var q = query.hl ? T.parseQuery(query.hl) : null;
    if (q && !q.words.length) q = null;
    var hits = [];
    var body = bodyHtml(lines, q, hits);
    var heading = padHeading(pi, sc);
    var sec = secById[str(p.section)];
    var fav = isFav(uid);
    var ragaSub = p.raga ? cv(p.raga, sc) : (p.title ? cv(p.title, sc) : (sec ? sectionTitle(sec, sc) : ''));
    var h = bar(t('pada') + ' ' + padNo(pi, sc), ragaSub);
    h += '<main class="reader s-' + sc + (slideDir ? ' slide-' + slideDir : '') + '" id="reader" data-pi="' + pi + '">';
    h += '<header class="pad-head">';
    if (p.label) h += '<div class="lbl">' + esc(cv(p.label, sc)) + '</div>';
    h += '<h1>' + esc(heading) + '</h1>';
    if (p.title && str(p.heading).indexOf(str(p.title)) < 0) h += '<p class="ttl2">' + esc(cv(p.title, sc)) + '</p>';
    // section · raga · poet (each a link to its list) · the printed page
    var meta = [];
    if (sec) meta.push('<a href="#/section/' + enc(sec.id) + '">' + esc(sectionTitle(sec, sc)) + '</a>');
    if (p.raga && ragaByName[str(p.ragaGroup).trim()]) meta.push('<a class="rg" href="#/raga/' + enc(str(p.ragaGroup).trim()) + '">' + esc(cv(p.raga, sc, true)) + '</a>');
    if (p.poet && poetByName[str(p.poet)]) meta.push('<a class="po" href="#/poet/' + enc(str(p.poet)) + '">' + esc(poetName(str(p.poet), sc)) + '</a>');
    if (p.page) meta.push('<span class="pg">' + esc(t('pageRef', { n: num(p.page) })) + '</span>');
    if (meta.length) h += '<p class="meta">' + meta.join(' · ') + '</p>';
    h += '</header>';
    // the pada's own buttons, each with its word (DESIGN.md "Redesign" 2)
    h += '<div class="tools"><button class="tl" data-act="fav" aria-pressed="' + fav + '">' + icon('heart') + '<span>' + esc(t('favShort')) + '</span></button>' +
      '<button class="tl" data-act="share">' + icon('share') + '<span>' + esc(t('share')) + '</span></button>' +
      '<button class="tl" data-act="textsize"><span class="aa" aria-hidden="true">A<small>a</small></span><span>' + esc(t('textSizeBtn')) + '</span></button></div>';
    h += orn();
    h += '<article class="pad-body" lang="' + textLang(sc) + '">' + body + '</article>';
    h += orn(true);
    h += '<div class="r-actions"><button data-act="share-text">' + icon('text') + esc(t('asText')) + '</button>' +
      '<button data-act="share-image">' + icon('image') + esc(t('asImage')) + '</button>' +
      '<button data-act="report">' + icon('flag') + esc(t('report')) + '</button></div>';
    h += '<nav class="pn">';
    if (pi > 0) {
      h += '<a class="pv" href="#/pad/' + enc(uids[pi - 1]) + '" data-act="prev" rel="prev"><span class="k">' + icon('chevL') + esc(t('prev')) + '</span>' +
        '<span class="f">' + esc(padNo(pi - 1, sc)) + ' · ' + esc(cv(firstLineOf(pi - 1), sc)) + '</span></a>';
    } else h += '<span class="sp"></span>';
    if (pi < pads.length - 1) {
      h += '<a class="nx" href="#/pad/' + enc(uids[pi + 1]) + '" data-act="next" rel="next"><span class="k">' + esc(t('next')) + icon('chevR') + '</span>' +
        '<span class="f">' + esc(padNo(pi + 1, sc)) + ' · ' + esc(cv(firstLineOf(pi + 1), sc)) + '</span></a>';
    } else h += '<span class="sp"></span>';
    h += '</nav></main>';
    return {
      html: h,
      title: t('pada') + ' ' + padNo(pi, sc) + ' · ' + bookTitle(sc),
      after: function () { afterPad(pi, uid, query, hits); }
    };
  }

  function afterPad(pi, uid, query, hits) {
    // recents and continue reading
    recents = [uid].concat(recents.filter(function (u) { return u !== uid; })).slice(0, 30);
    store.set('ym.recent.v1', recents);
    var keepY = last && last.uid === uid ? last.y : 0;
    last = { uid: uid, y: keepY || 0 };
    store.set('ym.last.v1', last);
    setKeepOn(prefs.keepOn);
    var reader = document.getElementById('reader');
    if (reader) attachSwipe(reader, pi);
    if (query.at === 'last' && keepY && !(history.state && typeof history.state.y === 'number')) {
      restoreScroll(keepY);
      return true;
    }
    if (hits.length && !(history.state && typeof history.state.y === 'number')) {
      var el = document.getElementById('L' + hits[0]);
      if (el) {
        var r = el.getBoundingClientRect();
        var y = Math.max(0, window.pageYOffset + r.top - window.innerHeight * 0.3);
        window.scrollTo(0, y);
        return true;
      }
    }
    return false;
  }

  function attachSwipe(el, pi) {
    var sx = 0;
    var sy = 0;
    var st = 0;
    var tracking = false;
    el.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 1) { tracking = false; return; }
      sx = e.touches[0].clientX;
      // a swipe from the very edge belongs to the system (on an iPhone it goes back), not to previous / next
      if (sx < 24 || sx > window.innerWidth - 24) { tracking = false; return; }
      sy = e.touches[0].clientY;
      st = Date.now();
      tracking = true;
    }, { passive: true });
    el.addEventListener('touchmove', function (e) {
      if (tracking && e.touches.length !== 1) tracking = false;
    }, { passive: true });
    el.addEventListener('touchend', function (e) {
      if (!tracking) return;
      tracking = false;
      var tch = e.changedTouches[0];
      var dx = tch.clientX - sx;
      var dy = tch.clientY - sy;
      if (Math.abs(dx) < 64 || Math.abs(dx) < 1.8 * Math.abs(dy) || Date.now() - st > 900) return;
      var sel = window.getSelection ? String(window.getSelection()) : '';
      if (sel) return;
      stepPad(pi, dx < 0 ? 1 : -1);
    }, { passive: true });
  }
  function stepPad(pi, dir) {
    var to = pi + dir;
    if (to < 0 || to >= pads.length) return;
    slideDir = dir > 0 ? 'l' : 'r';
    go('#/pad/' + enc(uids[to]), { replace: true });
  }

  // Search (DESIGN.md "Redesign" 5): one large field, focused when the tab is opened; recent searches before typing;
  // then the results under plain headings, one pada per row.
  function viewSearch(query) {
    var text = query.q || '';
    var h = '<header class="bar sbar"><div class="sf" role="search">' + icon('search', 'sfi') +
      '<input id="q" type="search" inputmode="search" enterkeyhint="search" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" ' +
      'aria-label="' + esc(t('searchLabel')) + '" placeholder="' + esc(t('searchPh')) + '" value="' + esc(text) + '">' +
      '<button class="ib clr" data-act="clear-q" aria-label="' + esc(t('clear')) + '"' + (text ? '' : ' hidden') + '>' + icon('close') + '<span class="vh">' + esc(t('clear')) + '</span></button></div></header>';
    h += '<main class="page search" id="results" aria-live="polite"></main>';
    return {
      html: h,
      title: t('search'),
      after: function () { return afterSearch(text, query.by || ''); }
    };
  }

  var searchTimer = 0;
  var lastShown = null;
  var searchBy = '';
  function afterSearch(text, by) {
    var input = document.getElementById('q');
    if (!input) return false;
    searchBy = by && poetByName[by] ? by : '';
    var clr = document.querySelector('[data-act="clear-q"]');
    input.addEventListener('input', function () {
      if (clr) clr.hidden = !input.value;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(function () {
        // only while this field is still on screen: otherwise replaceState would put a search address on the
        // history entry of the screen the reader has moved to
        if (route.name === 'search' && document.getElementById('q') === input) runSearch(input.value, true);
      }, 70);
    });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        clearTimeout(searchTimer);
        runSearch(input.value, true);
        rememberSearch(input.value);
        input.blur();
      }
    });
    var st = history.state;
    var back = !!(st && typeof st.y === 'number');
    runSearch(text, false, back && typeof st.n === 'number' ? st.n : 0);
    // coming back to the results (Back from a pada) leaves the keyboard closed; opening the tab brings it up
    if (!back && (!text || firstRenderFocus)) {
      try { input.focus(); } catch (e) { /* ignore */ }
    }
    firstRenderFocus = false;
    return false;
  }
  var firstRenderFocus = false;

  // Recent searches (ym.searches.v1): a query is kept when the reader opens a result, presses Enter or picks it
  var SEARCHES_MAX = 8;
  var searches = (store.get('ym.searches.v1') || []).filter(function (x) { return typeof x === 'string' && x.trim(); });
  function rememberSearch(text) {
    var q = str(text).trim();
    if (!q) return;
    searches = [q].concat(searches.filter(function (x) { return x !== q; })).slice(0, SEARCHES_MAX);
    store.set('ym.searches.v1', searches);
  }

  function searchHash(text, by) {
    var parts = [];
    if (text) parts.push('q=' + enc(text));
    if (by) parts.push('by=' + enc(by));
    return '#/search' + (parts.length ? '?' + parts.join('&') : '');
  }
  function runSearch(text, fromTyping, rows) {
    lastQuery = text.trim() ? text : '';
    if (fromTyping) {
      var st = history.state || { d: depth };
      try { history.replaceState({ d: typeof st.d === 'number' ? st.d : depth }, '', searchHash(text, searchBy)); } catch (e) { /* ignore */ }
      route = parseRoute();
      renderedHash = location.hash;
      var tab = document.querySelector('.tab[data-v="search"]');
      if (tab) tab.setAttribute('href', searchHash(lastQuery, ''));
    }
    var box = document.getElementById('results');
    if (!box) return;
    if (keysState !== 'ready' && keysState !== 'failed' && text.trim()) {
      // the search keys (data/keys.js) are still loading: say so rather than leave the previous screen up
      box.innerHTML = '<p class="status" id="searchwait">' + esc(t('searchLoading')) + '</p>';
      loadKeys().then(function () {
        var input = document.getElementById('q');
        if (input && input.value === text) runSearch(text, false, rows);
      });
      return;
    }
    var t0 = now();
    var res = getSearcher().run(text, ids);
    var t1 = now();
    lastShown = { text: text, res: res, list: groupRows(res), shown: 0 };
    box.innerHTML = resultsHtml(text, res, rows || 0);
    PERF.lastSearch = { q: text, match: t1 - t0, total: now() - t0, rows: res.rows.length };
    observeMore();
  }

  // The result rows in the order they are shown: under plain headings (DESIGN.md "Redesign" 5), the best first in
  // each; with a poet chosen (by=), only that poet's padas
  function groupRows(res) {
    var groups = { num: [], first: [], inside: [], loose: [] };
    var by = searchBy ? poetByName[searchBy] : null;
    res.rows.forEach(function (row) {
      if (by && str(pads[row.pi].poet) !== by.name) return;
      var ls = linesOf(row.pi);
      var g = row.rank === 1 ? 'num' : (row.rank === 7 ? 'loose' : (row.li === YMSearch.firstLineIndex(ls) ? 'first' : 'inside'));
      groups[g].push({ row: row, g: g });
    });
    return groups.num.concat(groups.first, groups.inside, groups.loose);
  }
  var GROUP_KEY = { num: 'grpNumber', first: 'grpFirst', inside: 'grpInside', loose: 'grpLoose' };

  function examples() {
    if (!pads.length) return [];
    var first = firstLineOf(0).split(/\s+/).slice(0, 2).join(' ');
    var out = [];
    if (first) {
      out.push(first);
      out.push(T.toDevanagari(first));
      out.push(T.toRoman(first, { capitalize: false }));
      var iast = T.toIAST(first);
      if (out.indexOf(iast) < 0) out.push(iast);
    }
    var mid = pads[Math.floor(pads.length / 3)];
    if (mid && mid.id) out.push(str(mid.id));
    return out;
  }
  function exampleChips() {
    var ex = examples().map(function (e) {
      return '<button class="chip" data-act="example" data-q="' + esc(e) + '">' + esc(e) + '</button>';
    }).join('');
    return ex ? '<div class="chips">' + ex + '</div>' : '';
  }

  var PAGE = 50;
  function resultsHtml(text, res, wanted) {
    var q = res.q;
    var sc = prefs.script;
    if (!text.trim() || (!q.words.length && q.number === null)) {
      // before typing: the recent searches, then what can be typed
      var h0 = '';
      if (searches.length) {
        h0 += '<section class="recent-q" aria-labelledby="rq-h"><div class="sect-h"><h2 id="rq-h">' + esc(t('recentSearches')) + '</h2></div><ul class="list">';
        searches.forEach(function (x) {
          h0 += '<li><button class="row rq" data-act="example" data-q="' + esc(x) + '">' + icon('clock', 'rqi') + '<span class="tx"><span class="fl">' + esc(x) + '</span></span></button></li>';
        });
        h0 += '</ul><div class="btnrow left"><button class="btn ghost" data-act="clear-searches">' + esc(t('clearSearches')) + '</button></div></section>';
      }
      return h0 + emptyState('search', t('searchEmpty'), t('searchHelp'), exampleChips());
    }
    if (q.number !== null && !res.rows.length) {
      return emptyState('hash', t('noPad', { n: num(q.number) }), t('gotoRange', { a: padNo(0), b: padNo(pads.length - 1) }));
    }
    var h = '';
    var list = lastShown.list;
    var pm = poetMatches(q);
    var rg = ragaMatches(q);
    var by = searchBy ? poetByName[searchBy] : null;
    if (pm.length || by) {
      h += '<section class="sgrp"><h2 class="gh">' + esc(t('grpPoet')) + '</h2><ul class="list">';
      (by && pm.indexOf(by) < 0 ? [by].concat(pm) : pm).forEach(function (g) {
        h += '<li><a class="row big" href="#/poet/' + enc(g.name) + '">' + icon('poet', 'ri') + '<span class="tx"><span class="fl">' + esc(poetName(g.name, sc)) + '</span>' +
          '<span class="mt">' + esc(t('padas', { n: num(g.pis.length) })) + '</span></span>' + icon('chevR', 'chev') + '</a></li>';
      });
      h += '</ul>';
      // narrow the results to one poet, or show them all again
      var g0 = by || pm[0];
      h += '<div class="chips left">' +
        '<a class="chip" href="' + esc(searchHash(text, '')) + '" data-act="by" data-v="" aria-pressed="' + !by + '">' + esc(t('allPadas')) + '</a>' +
        '<a class="chip" href="' + esc(searchHash(text, g0.name)) + '" data-act="by" data-v="' + esc(g0.name) + '" aria-pressed="' + !!by + '">' + esc(t('poetOnly', { p: poetName(g0.name, sc) })) + '</a></div></section>';
    }
    if (rg.length) {
      h += '<section class="sgrp"><h2 class="gh">' + esc(t('grpRaga')) + '</h2><ul class="list">';
      rg.forEach(function (g) {
        h += '<li><a class="row big" href="#/raga/' + enc(g.name) + '">' + icon('music', 'ri') + '<span class="tx"><span class="fl">' + esc(cv(g.name)) + '</span>' +
          '<span class="mt">' + esc(t('padas', { n: num(g.pis.length) })) + '</span></span>' + icon('chevR', 'chev') + '</a></li>';
      });
      h += '</ul></section>';
    }
    if (!list.length) {
      return h + noResults(text);
    }
    h += '<p class="status" id="rcount">' + esc(list.length === 1 ? t('result1') : t('results', { n: num(list.length) })) + '</p>';
    var upto = Math.max(PAGE, wanted || 0);
    h += '<ul class="list results" id="rlist">' + rowsHtml(list, res.q, 0, upto) + '</ul>';
    lastShown.shown = Math.min(upto, list.length);
    if (list.length > lastShown.shown) h += '<button class="more" id="more" data-act="more">' + esc(t('moreResults')) + '</button>';
    return h;
  }
  function noResults(text) {
    return '<div class="empty none"><div class="ei">' + icon('search') + '</div><h2>' + esc(t('noResultsFor', { q: text.trim() })) + '</h2>' +
      '<p>' + esc(t('noResultsTry')) + '</p><ul class="tries"><li>' + esc(t('tryShorter')) + '</li><li>' + esc(t('tryOther')) + '</li><li>' + esc(t('tryNumber')) + '</li></ul>' +
      '<div class="btnrow center"><a class="btn ghost" href="#/first">' + icon('lines') + esc(t('tryBrowse')) + '</a></div>' + exampleChips() + '</div>';
  }
  // Rows from..to of the shown list, a heading before the first row of each group
  function rowsHtml(list, q, from, to) {
    var sc = prefs.script;
    var out = '';
    var opts = { loose: true };
    for (var i = from; i < Math.min(to, list.length); i++) {
      var it = list[i];
      var row = it.row;
      if (i === 0 || list[i - 1].g !== it.g) {
        out += '<li class="gh-li" data-g="' + it.g + '" role="presentation"><h2 class="gh">' + esc(t(GROUP_KEY[it.g])) + '</h2></li>';
      }
      var ls = linesOf(row.pi);
      var fi = YMSearch.firstLineIndex(ls);
      var first = esc(glue(cv(firstLineOf(row.pi), sc)));
      var ex = '';
      if (q.number === null) {
        var hitLn = ls[row.li];
        var markedLine = function (ln, plainFirst) {
          if (lineText(ln, sc) !== cv(ln.t, sc)) return esc(lineText(ln, sc));
          var txt = plainFirst ? cv(firstLineOf(row.pi), sc) : cv(ln.t, sc);
          return marked(txt, T.matchRanges(plainFirst ? firstLineOf(row.pi) : ln.t, q, libScript(sc), opts));
        };
        if (row.li === fi && hitLn) first = markedLine(hitLn, true);
        else if (hitLn) ex = markedLine(hitLn, false);
      }
      // a first line that holds the match is shown whole, so that the marked words are never cut off
      out += padRow(row.pi, { html: first, hl: q.number === null ? q.text : '', section: true, ex: ex, noClamp: row.li === fi && q.number === null });
    }
    return out;
  }
  var moreObserver = null;
  function observeMore() {
    var btn = document.getElementById('more');
    if (!btn || typeof IntersectionObserver !== 'function') return;
    if (moreObserver) moreObserver.disconnect();
    moreObserver = new IntersectionObserver(function (entries) {
      if (entries.some(function (e) { return e.isIntersecting; })) showMore();
    }, { rootMargin: '400px' });
    moreObserver.observe(btn);
  }
  function showMore() {
    if (!lastShown) return;
    var list = document.getElementById('rlist');
    if (!list) return;
    var from = lastShown.shown;
    var to = from + PAGE;
    list.insertAdjacentHTML('beforeend', rowsHtml(lastShown.list, lastShown.res.q, from, to));
    lastShown.shown = Math.min(to, lastShown.list.length);
    if (lastShown.shown >= lastShown.list.length) {
      var btn = document.getElementById('more');
      if (btn) btn.parentNode.removeChild(btn);
      if (moreObserver) moreObserver.disconnect();
    }
  }

  function viewAbout() {
    var sc = prefs.script;
    var m = BOOK.meta || {};
    var h = bar(t('about'), bookTitle(sc));
    h += '<main class="prose"><div class="cap">' + LOTUS + '<h1>' + esc(bookTitle(sc)) + '</h1></div>';
    h += '<h2>' + esc(t('aboutEdTitle')) + '</h2><dl>';
    if (m.editor) h += '<dt>' + esc(t('aboutEditor')) + '</dt><dd>' + esc(cvName(m.editor, sc)) + '</dd>';
    if (m.publisher) h += '<dt>' + esc(t('aboutPublisher')) + '</dt><dd>' + esc(cvName(m.publisher, sc)) + '</dd>';
    // the edition line and the notes on this digital text carry their own Hindi and English wording (contract 1)
    var ek = 'edition_' + ownKey(sc);
    var edition = sc !== 'gu' && typeof m[ek] === 'string' && m[ek] ? m[ek] : cv(m.edition, sc);
    if (m.edition) h += '<dt>' + esc(t('aboutEdition')) + '</dt><dd>' + esc(edition) + '</dd>';
    h += '<dt>' + esc(t('aboutPadas')) + '</dt><dd>' + esc(num(pads.length)) + ' · ' + esc(t('sectionCount', { n: num(sections.length) })) + '</dd>';
    h += '</dl>';
    [['aboutMadeTitle', 'aboutMade'], ['aboutScriptsTitle', 'aboutScripts'], ['aboutSearchTitle', 'aboutSearch'],
      ['aboutErrorsTitle', 'aboutErrors'], ['aboutPrivacyTitle', 'aboutPrivacy'], ['aboutFontsTitle', 'aboutFonts']].forEach(function (k) {
      // privacy: inside the Android and iOS apps (and from a file) nothing is fetched; a web page is sent by the site
      var body = k[1] === 'aboutPrivacy' && env.host === 'web' ? 'aboutPrivacyWeb' : k[1];
      h += '<h2>' + esc(t(k[0])) + '</h2><p' + (k[1] === 'aboutPrivacy' ? ' id="privacy"' : '') + '>' + esc(t(body)) + '</p>';
      if (k[0] === 'aboutScriptsTitle') h += guideLink('glink');
      if (k[0] === 'aboutMadeTitle' && Array.isArray(m.editionNotes)) {
        m.editionNotes.forEach(function (n) {
          var own = n ? n[ownKey(sc)] : '';
          var txt = n && (sc !== 'gu' && typeof own === 'string' && own ? own : (n.gu ? cv(n.gu, sc) : ''));
          if (txt) h += '<p>' + esc(txt) + '</p>';
        });
      }
    });
    var ver = '';
    if (bridgeHas('appVersion')) {
      try { ver = str(bridge.appVersion()); } catch (e) { ver = ''; }
    }
    if (installMode() !== 'none' || swState !== 'none') {
      h += '<h2 id="offline">' + esc(t('offlineTitle')) + '</h2>';
      if (swState !== 'none') h += '<p class="sw-state">' + esc(swState === 'ready' || swState === 'update' ? t('offlineYes') : t('offlineNot')) + '</p>';
      if (installMode() !== 'none') {
        h += '<p>' + esc(installMode() === 'prompt' ? t('installPrompt') : t('inviteSub')) + '</p>' +
          '<p><button class="btn ghost" data-act="install">' + icon('phone') + esc(installLabel()) + '</button></p>';
      }
    }
    h += orn(true) + '<p class="muted cap"><small>' + esc(ver ? t('version') + ' ' + ver : t('versionWeb')) + ' · Translit ' + esc(T.version) + '</small></p>';
    h += '</main>';
    return { html: h, title: t('about') };
  }

  function viewFront(i) {
    var fronts = Array.isArray(BOOK.front) ? BOOK.front : [];
    var f = fronts[+i];
    if (!f) return viewNotFound();
    var sc = prefs.script;
    var title = cv(f.title || t('preface'), sc);
    var h = bar(frontLabel(f, sc), bookTitle(sc));
    h += '<main class="reader s-' + sc + '"><header class="pad-head"><h1>' + esc(title) + '</h1></header>' + orn();
    h += '<article class="pad-body" lang="' + textLang(sc) + '">' + bodyHtml(numbered(Lines.padLines(f)), null, []) + '</article>' + orn(true) + '</main>';
    return { html: h, title: title };
  }

  /* ---- the guide to the English letters (#/guide, lib/roman-guide.json via data/guide.js) ------------------ */

  // Its title follows the interface language; its body is English in every language (DESIGN.md contract 4).
  function guideTitle() {
    var G = window.YM_GUIDE;
    var titles = G && G.title ? G.title : {};
    return str(titles[lang()] || titles.en || 'How to read the English letters');
  }
  function guideLink(cls) {
    return '<a class="' + cls + '" href="#/guide"><span class="ti" aria-hidden="true"><b>ā</b></span><span class="tt"><b>' +
      esc(guideTitle()) + '</b><small>' + esc(t('guideLink')) + '</small></span>' + icon('chevR', 'chev') + '</a>';
  }
  function viewGuide() {
    var G = window.YM_GUIDE;
    if (!G || !Array.isArray(G.groups)) return viewNotFound();
    var E = I18n.guide;
    var title = guideTitle();
    // the spelling of the reader's own choice leads: Hinglish for Hinglish, English (IAST) for everyone else
    var hiFirst = prefs.script === 'en';
    var cols = hiFirst ? [['roman', E.hinglish, 'g-en'], ['iast', E.english, 'g-ia']] : [['iast', E.english, 'g-ia'], ['roman', E.hinglish, 'g-en']];
    var latin = function (k, s) { return '<span class="' + (k === 'iast' ? 'g-ia' : 'g-en') + '" lang="' + (k === 'iast' ? 'gu-Latn' : 'en') + '">' + esc(s) + '</span>'; };
    var h = bar(t('guideShort'), bookTitle());
    h += '<main class="prose guide' + (hiFirst ? ' hl-first' : '') + '"><div class="cap"><h1>' + esc(title) + '</h1>' +
      (lang() === 'en' ? '' : '<p class="g-lang">' + esc(t('guideInEnglish')) + '</p>') + '</div>';
    h += '<div lang="en">';
    (G.intro || []).forEach(function (p) { h += '<p>' + esc(p) + '</p>'; });
    G.groups.forEach(function (g, gi) {
      h += '<section class="g-grp" aria-labelledby="gg' + gi + '"><h2 id="gg' + gi + '">' + esc(g.title) + '</h2>';
      if (g.note) h += '<p class="g-note">' + esc(g.note) + '</p>';
      h += '<ul class="g-rows">';
      (g.rows || []).forEach(function (r) {
        h += '<li class="g-row"><div class="g-head">';
        cols.forEach(function (c) {
          h += '<span class="g-l ' + c[2] + '"><b lang="' + (c[0] === 'iast' ? 'gu-Latn' : 'en') + '">' + esc(r[c[0]]) + '</b><small>' + esc(c[1]) + '</small></span>';
        });
        h += '<span class="g-gu" lang="gu" aria-label="' + esc(E.gujarati) + '">' + (r.gu || []).map(esc).join(' ') + '</span></div>';
        h += '<p class="g-sound">' + esc(r.sound) + '</p>';
        if (r.examples && r.examples.length) {
          h += '<table class="g-ex"><caption class="vh">' + esc(E.examples) + '</caption><thead class="vh"><tr>' +
            cols.map(function (c) { return '<th scope="col">' + esc(c[1]) + '</th>'; }).join('') + '<th scope="col">' + esc(E.gujarati) + '</th></tr></thead><tbody>';
          r.examples.forEach(function (x) {
            h += '<tr>' + cols.map(function (c) { return '<td>' + latin(c[0], x[c[0]]) + '</td>'; }).join('') +
              '<td><span class="g-gu" lang="gu">' + esc(x.gu) + '</span></td></tr>';
          });
          h += '</tbody></table>';
        }
        h += '</li>';
      });
      h += '</ul></section>';
    });
    if (G.cautions && G.cautions.length) {
      h += '<section class="g-grp"><h2>' + esc(E.cautions) + '</h2><ul class="g-cautions">' +
        G.cautions.map(function (c) { return '<li>' + esc(c) + '</li>'; }).join('') + '</ul></section>';
    }
    if (G.words && G.words.length) {
      h += '<section class="g-grp"><h2>' + esc(E.words) + '</h2><dl class="g-words">';
      G.words.forEach(function (w) {
        h += '<dt>' + cols.map(function (c) { return latin(c[0], w[c[0]]); }).join('<span class="g-sep" aria-hidden="true"> · </span>') +
          '<span class="g-sep" aria-hidden="true"> · </span><span class="g-gu" lang="gu">' + esc(w.gu) + '</span></dt><dd>' + esc(w.meaning) + '</dd>';
      });
      h += '</dl></section>';
    }
    h += '</div>' + orn(true) + '</main>';
    return { html: h, title: title };
  }

  function viewNotFound() {
    var h = bar(bookTitle(), '', '');
    h += '<main class="page">' + emptyState('book', t('notFound'), t('notFoundHelp'),
      '<div class="btnrow"><a class="btn" href="#/">' + icon('home') + esc(t('goHome')) + '</a></div>') + '</main>';
    return { html: h, title: t('notFound') };
  }

  /* ---- render ------------------------------------------------------------------------------------------- */

  var keepAnchor = null;
  function render() {
    clearTimeout(searchTimer);
    restoreSeq++;
    placeAnchor = null;
    route = parseRoute();
    renderedHash = location.hash;
    var r = route;
    var v;
    switch (r.name) {
      case 'home': v = viewHome(); break;
      case 'sections': v = viewSections(); break;
      case 'section': v = viewSection(r.arg); break;
      case 'ragas': v = viewRagas(); break;
      case 'raga': v = viewRaga(r.arg); break;
      case 'poets': v = viewPoets(); break;
      case 'poet': v = viewPoet(r.arg); break;
      case 'settings': v = viewSettings(); break;
      case 'first': v = viewFirst(); break;
      case 'favs': v = viewList('favs'); break;
      case 'recent': v = viewList('recent'); break;
      case 'search': v = viewSearch(r.query); break;
      case 'pad': v = viewPad(r.arg, r.query); break;
      case 'about': v = viewAbout(); break;
      case 'front': v = viewFront(r.arg); break;
      case 'guide': v = viewGuide(); break;
      default: v = viewNotFound();
    }
    if (r.name !== 'pad') setKeepOn(false);
    var tab = tabOf(r);
    // a pada keeps the tab it was opened from: Search or Favourites, else Home
    if (r.name !== 'pad') lastTab = tab === 'settings' ? 'home' : tab;
    app.innerHTML = v.html + tabbar(tab);
    document.title = v.title;
    var handled = v.after ? v.after() : false;
    // the field that had the keyboard may have gone with the old screen (Back from Search while typing): WebKit
    // sends no focusout then, and the bottom bar would stay hidden (html[data-typing], css/app.css)
    var focused = document.activeElement;
    typing(!!focused && (focused.tagName === 'INPUT' || focused.tagName === 'TEXTAREA'));
    slideDir = '';
    var st = history.state;
    if (keepAnchor) {
      restoreAnchor(keepAnchor);
      keepAnchor = null;
    } else if (!handled) {
      if (st && typeof st.y === 'number') {
        restoreScroll(st.y);
      } else if (firstRender) {
        var saved = store.get('ym.scroll.v1');
        if (saved && saved.hash === location.hash && typeof saved.y === 'number') restoreScroll(saved.y);
        else window.scrollTo(0, 0);
      } else {
        window.scrollTo(0, 0);
      }
    }
    if (firstRender) {
      firstRender = false;
      PERF.firstRender = now();
      afterFirstPaint();
    }
    syncCanGoBack();
  }

  // Re-render in place (script or size changed) keeping the line at the top of the screen where it was.
  function rerenderKeepingPlace() {
    keepAnchor = findAnchor();
    render();
  }
  function findAnchor() {
    var barEl = document.querySelector('.bar');
    var top = barEl ? barEl.getBoundingClientRect().bottom : 0;
    var els = document.querySelectorAll('[data-li]');
    for (var i = 0; i < els.length; i++) {
      var r = els[i].getBoundingClientRect();
      if (r.bottom > top + 4) return { li: els[i].getAttribute('data-li'), off: r.top - top, y: window.pageYOffset };
    }
    return { li: null, y: window.pageYOffset };
  }
  function restoreAnchor(a) {
    if (a.li !== null) {
      var el = document.getElementById('L' + a.li);
      var barEl = document.querySelector('.bar');
      if (el) {
        var top = barEl ? barEl.getBoundingClientRect().bottom : 0;
        window.scrollTo(0, Math.max(0, window.pageYOffset + el.getBoundingClientRect().top - top - a.off));
        return;
      }
    }
    window.scrollTo(0, a.y);
  }

  function afterFirstPaint() {
    var startKeys = function () { loadKeys(); };
    if (window.requestAnimationFrame) {
      requestAnimationFrame(function () { setTimeout(startKeys, 0); });
    } else {
      setTimeout(startKeys, 30);
    }
  }

  /* ---- sheets ------------------------------------------------------------------------------------------- */

  var sheet = null;
  function openSheet(title, inner, onClose) {
    closeSheet(true);
    var scrim = document.createElement('div');
    scrim.className = 'scrim';
    scrim.setAttribute('data-act', 'close-sheet');
    var el = document.createElement('div');
    el.className = 'sheet s-' + prefs.script;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', title);
    el.innerHTML = '<div class="grab" aria-hidden="true"></div><div class="sh"><h2>' + esc(title) + '</h2>' +
      '<button class="ib" data-act="close-sheet" aria-label="' + esc(t('close')) + '">' + icon('close') + '</button></div>' + inner;
    document.body.appendChild(scrim);
    document.body.appendChild(el);
    sheet = { el: el, scrim: scrim, onClose: onClose, focus: document.activeElement };
    placeToastSoon();
    var f = el.querySelector('[aria-pressed="true"], button, a, textarea, input');
    if (f) {
      try { f.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    }
    syncCanGoBack();
    return el;
  }
  function closeSheet(silent) {
    if (!sheet) return;
    var s = sheet;
    sheet = null;
    if (s.el.parentNode) s.el.parentNode.removeChild(s.el);
    if (s.scrim.parentNode) s.scrim.parentNode.removeChild(s.scrim);
    if (s.onClose) s.onClose();
    if (!silent && s.focus && s.focus.focus && document.body.contains(s.focus)) {
      try { s.focus.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    }
    syncCanGoBack();
    placeToastSoon();
  }

  // The text-size control: smaller and larger, each with its word, the six steps between them, and a sample line in
  // the reading size (on the Settings page and in the reader's Text size sheet).
  function sizeControl() {
    var sample = pads.length ? glue(cv(firstLineOf(0), prefs.script)) : '';
    var h = '<div class="sizes"><button class="szb" data-act="size" data-v="-1" aria-label="' + esc(t('smaller')) + '"' + (prefs.size <= 0 ? ' disabled' : '') + '>' +
      '<span class="aa sm" aria-hidden="true">A−</span><span class="sl">' + esc(t('smaller')) + '</span></button><span class="dots" aria-hidden="true">';
    for (var i = 0; i < SIZE_STEPS.length; i++) h += '<i' + (i === prefs.size ? ' class="on"' : '') + '></i>';
    h += '</span><button class="szb" data-act="size" data-v="1" aria-label="' + esc(t('larger')) + '"' + (prefs.size >= SIZE_STEPS.length - 1 ? ' disabled' : '') + '>' +
      '<span class="aa lg" aria-hidden="true">A+</span><span class="sl">' + esc(t('larger')) + '</span></button></div>';
    if (sample) h += '<p class="sample s-' + prefs.script + '" lang="' + textLang(prefs.script) + '">' + esc(sample) + '</p>';
    return h;
  }
  // Settings (DESIGN.md "Redesign" 6): a page of the bottom bar, no longer a sheet behind "Aa"
  function viewSettings() {
    var sc = prefs.script;
    var sec2 = prefs.second && prefs.second !== sc ? prefs.second : '';
    var h = bar(t('settingsTitle'), '', '', true);
    h += '<main class="page settings">';
    // four choices in each switch: in one row where they fit, else two rows of two (css/app.css .seg.s4)
    h += '<section class="opt"><h2 class="lab">' + esc(t('script')) + '</h2><div class="seg s4" role="group" aria-label="' + esc(t('script')) + '">';
    SCRIPTS.forEach(function (s) {
      h += '<button class="s-' + s[0] + '" data-act="set-script" data-v="' + s[0] + '" aria-pressed="' + (sc === s[0]) + '" lang="' + uiLang(s[0]) + '">' + s[1] + '</button>';
    });
    h += '</div>' + scriptNote(sc, 'scriptnote') + guideLink('glink in-sheet') + '</section>';
    h += '<section class="opt"><h2 class="lab">' + esc(t('size')) + '</h2>' + sizeControl() + '</section>';
    h += '<section class="opt"><h2 class="lab">' + esc(t('theme')) + '</h2><div class="themes" role="group" aria-label="' + esc(t('theme')) + '">';
    ['light', 'sepia', 'dark'].forEach(function (th) {
      h += '<button class="sw-' + th + '" data-act="set-theme" data-v="' + th + '" aria-pressed="' + (themeNow() === th) + '"><i></i>' + esc(t(th)) + '</button>';
    });
    h += '</div></section>';
    h += '<section class="opt"><h2 class="lab">' + esc(t('second')) + '</h2><div class="seg s4" role="group" aria-label="' + esc(t('second')) + '">';
    h += '<button data-act="set-second" data-v="" aria-pressed="' + !sec2 + '">' + esc(t('none')) + '</button>';
    SCRIPTS.forEach(function (s) {
      if (s[0] === sc) return;
      h += '<button class="s-' + s[0] + '" data-act="set-second" data-v="' + s[0] + '" aria-pressed="' + (sec2 === s[0]) + '" lang="' + uiLang(s[0]) + '">' + s[1] + '</button>';
    });
    h += '</div>' + scriptNote(sec2, 'secondnote') + '</section>';
    h += '<section class="opt"><button class="tog" role="switch" data-act="keep-on" aria-checked="' + prefs.keepOn + '"><span>' + esc(t('keepOn')) +
      '<small>' + esc(t('keepOnSub')) + '</small></span><span class="sw" aria-hidden="true"></span></button></section>';
    if (installMode() !== 'none') {
      h += '<section class="opt"><button class="act wide" data-act="install">' + icon('phone') + '<span>' + esc(installLabel()) +
        '<small>' + esc(installMode() === 'in-app' ? t('inviteInAppSub') : t('inviteSub')) + '</small></span></button></section>';
    }
    var fronts = Array.isArray(BOOK.front) ? BOOK.front : [];
    h += '<section class="opt"><h2 class="lab">' + esc(t('more')) + '</h2><ul class="list">';
    fronts.forEach(function (f, i) {
      if (f && f.title) h += '<li><a class="row" href="#/front/' + i + '">' + icon('preface', 'ri') + '<span class="tx"><span class="fl">' + esc(frontLabel(f, sc)) + '</span></span>' + icon('chevR', 'chev') + '</a></li>';
    });
    h += '<li><a class="row" href="#/about">' + icon('info', 'ri') + '<span class="tx"><span class="fl">' + esc(t('about')) + '</span></span>' + icon('chevR', 'chev') + '</a></li></ul></section>';
    h += '</main>';
    return { html: h, title: t('settingsTitle') };
  }
  // The reader's Text size sheet: the same control, and the way to every other setting
  function textSizeSheet() {
    openSheet(t('size'), '<div class="opt">' + sizeControl() + '</div><div class="btnrow"><a class="btn ghost" href="#/settings" data-act="all-settings">' +
      icon('settings') + esc(t('moreSettings')) + '</a><button class="btn" data-act="close-sheet">' + esc(t('close')) + '</button></div>');
    sheet.el.className += ' tsize';
  }
  // One quiet line under a switch on which a Roman rendering is chosen: what it is, and that it is not a translation.
  function scriptNote(script, id) {
    var key = script === 'ia' ? 'scriptNoteIa' : (script === 'en' ? 'scriptNoteEn' : '');
    return key ? '<p class="seg-note" id="' + id + '">' + esc(t(key)) + '</p>' : '';
  }
  // A setting changed: the Settings page is drawn again where it was; the Text size sheet too
  function refreshSettingsSheet() {
    if (sheet && sheet.el.className.indexOf('tsize') >= 0) {
      var y = sheet.el.scrollTop;
      textSizeSheet();
      sheet.el.scrollTop = y;
    } else if (route.name === 'settings' && !sheet) {
      var py = window.pageYOffset;
      var focusAct = document.activeElement && document.activeElement.getAttribute ? document.activeElement.getAttribute('data-act') : null;
      var focusV = focusAct ? document.activeElement.getAttribute('data-v') : null;
      render();
      window.scrollTo(0, py);
      if (focusAct) {
        var el = document.querySelector('[data-act="' + focusAct + '"]' + (focusV !== null ? '[data-v="' + focusV + '"]' : ''));
        if (el) { try { el.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
      }
    }
  }

  // The welcome sheet of the first launch: the four renderings as large buttons, each with its name and the first
  // line of the first pada in it (from the data, through lib/translit.js), the device's own first and marked
  // (English first and Hinglish second on any other device). One tap chooses and closes it; closing it any other way
  // (the close button, back, Escape, the scrim) keeps the rendering on screen. Either way it is not shown again.
  var WELCOME_ORDER = { gu: ['gu', 'hi', 'ia', 'en'], hi: ['hi', 'gu', 'ia', 'en'], ia: ['ia', 'en', 'gu', 'hi'] };
  var WELCOME_DESC = { gu: 'welcomeGu', hi: 'welcomeHi', ia: 'welcomeIa', en: 'welcomeEn' };
  var afterWelcome = [];
  function scriptLabel(sc) {
    for (var i = 0; i < SCRIPTS.length; i++) if (SCRIPTS[i][0] === sc) return SCRIPTS[i][1];
    return sc;
  }
  function welcomeSheet() {
    var first = pads.length ? firstLineOf(0) : '';
    var h = '<p class="lead wl-lead">' + esc(t('welcomeLead')) + '</p><div class="wl-list" role="group" aria-label="' + esc(t('welcomeTitle')) + '">';
    (WELCOME_ORDER[DEVICE_SCRIPT] || WELCOME_ORDER.ia).forEach(function (sc) {
      var mine = sc === DEVICE_SCRIPT;
      h += '<button class="wl' + (mine ? ' mine' : '') + '" data-act="welcome" data-v="' + sc + '" aria-pressed="' + mine + '" aria-label="' + esc(scriptLabel(sc)) + '">' +
        '<span class="wn s-' + sc + '" lang="' + uiLang(sc) + '">' + esc(scriptLabel(sc)) + '</span>' +
        (mine ? '<span class="wtag">' + esc(t('welcomeDevice')) + '</span>' : '') +
        '<span class="wd">' + esc(t(WELCOME_DESC[sc])) + '</span>' +
        (first ? '<span class="ws s-' + sc + '" lang="' + textLang(sc) + '">' + esc(glue(cv(first, sc))) + '</span>' : '') + '</button>';
    });
    h += '</div><p class="wl-note">' + esc(t('welcomeNote')) + '</p>';
    var el = openSheet(t('welcomeTitle'), h, function () { finishWelcome(); });
    el.className += ' welcome';
    store.set('ym.welcome.v1', { done: false });
  }
  function finishWelcome(choice) {
    if (!welcomeDue) return;
    welcomeDue = false;
    var changed = !!choice && choice !== prefs.script;
    if (choice && SCRIPT_RE.test(choice)) prefs.script = choice;
    if (prefs.second === prefs.script) prefs.second = '';
    savePrefs();
    store.set('ym.welcome.v1', { done: true, script: prefs.script });
    if (changed) applyLook();
    rerenderKeepingPlace();
    var w = afterWelcome;
    afterWelcome = [];
    w.forEach(function (f) { f(); });
    if (changed) reloadForSiteName();
  }
  window.YM_TEST_WELCOME = { device: DEVICE_SCRIPT, state: welcome };

  /* ---- sharing ------------------------------------------------------------------------------------------ */

  function currentPi() {
    if (route.name !== 'pad') return -1;
    var pi = byUid[route.arg];
    return pi === undefined ? -1 : pi;
  }

  // An editorial note of this edition (an "n" block with its own Hindi and English wording, contract 1) is shown in
  // the reader but is not part of the pada: it stays out of the shared and copied text and the image card. A footnote
  // of the printed book (an "n" block without them) is part of the page and goes with it.
  function isEditorial(ln) {
    return ln.k === 'n' && !!ln.tr;
  }

  function padText(pi, script) {
    var p = pads[pi];
    var out = [];
    if (p.label) out.push(cv(p.label, script));
    out.push(padHeading(pi, script));
    if (p.title && str(p.heading).indexOf(str(p.title)) < 0) out.push(cv(p.title, script));
    out.push('');
    var lines = linesOf(pi);
    var prevB = null;
    lines.forEach(function (ln) {
      if (ln.k === 'h' || isEditorial(ln)) return;
      if (prevB !== null && ln.b !== prevB) out.push('');
      prevB = ln.b;
      out.push((ln.ind ? '    ' : '') + lineText(ln, script));
    });
    out.push('');
    out.push(t('bookLine', { t: bookTitle(script) + ' · ' + t('pada') + ' ' + padNo(pi, script) }));
    return out.join('\n');
  }

  function shareText(text, subject) {
    if (bridgeHas('shareText')) {
      bridge.shareText(text, subject || '');
      return;
    }
    // A browser (an iPhone among them): the Web Share API, called at once inside the tap, since the share consumes
    // the tap's activation (research/IOS_RESEARCH.md §2). If it is refused (no activation left, or no share sheet),
    // the text goes to the clipboard instead.
    if (navigator.share) {
      navigator.share({ title: subject || '', text: text }).catch(function (e) {
        if (e && e.name === 'AbortError') return;
        copyText(text);
      });
      return;
    }
    copyText(text);
  }

  // Copy: the clipboard API inside the tap; where it is missing or refused, a selected text area and execCommand
  // (selected with setSelectionRange too, which iOS needs). A copy that fails says so: on iOS before 27.2 the first
  // copy can fail (research §2), and a second tap then works.
  function copyText(text) {
    if (bridgeHas('copyText')) {
      bridge.copyText(text);
      return;
    }
    var fallback = function () {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.className = 'vh copybox';
      document.body.appendChild(ta);
      var ok = false;
      try {
        ta.select();
        ta.setSelectionRange(0, text.length);
        ok = document.execCommand('copy');
      } catch (e) {
        ok = false;
      }
      document.body.removeChild(ta);
      toast(ok ? t('copied') : t('copyFailed'));
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      var p;
      try { p = navigator.clipboard.writeText(text); } catch (e) { p = null; }
      if (p && p.then) p.then(function () { toast(t('copied')); }, fallback);
      else fallback();
    } else {
      fallback();
    }
  }
  // for web/test/run.js: the full result list of a query (uids in rank order)
  window.YM_TEST = {
    search: function (q) { return getSearcher().run(q, ids).rows.map(function (r) { return uids[r.pi]; }); },
    env: env,
    installMode: function () { return installMode(); },
    cardMode: function () { return cardMode(); }
  };

  function shareSheet() {
    var pi = currentPi();
    if (pi < 0) return;
    var h = '<div class="actions">' +
      act('share-text', 'text', t('asText'), t('asTextSub')) +
      act('share-image', 'image', t('asImage'), t('asImageSub')) +
      act('copy', 'copy', t('copy'), t('copySub')) +
      act('report', 'flag', t('report'), t('reportSub')) + '</div>';
    openSheet(t('shareTitle'), h);
  }
  function act(a, ic, label, sub) {
    return '<button class="act" data-act="' + a + '">' + icon(ic) + '<span>' + esc(label) + '<small>' + esc(sub) + '</small></span></button>';
  }

  var cardState = null;
  function cardSpec(pi, style) {
    var sc = prefs.script;
    var p = pads[pi];
    var blocks = [];
    var cur = null;
    linesOf(pi).forEach(function (ln) {
      if (ln.k === 'h' || isEditorial(ln)) return;
      var k = ln.k === 'c' || ln.k === 'p' || ln.k === 'n' ? ln.k : 'v';
      if (!cur || cur.b !== ln.b || k !== 'v') {
        cur = { k: k, b: ln.b, lines: [] };
        blocks.push(cur);
      }
      cur.lines.push({ t: lineText(ln, sc), ind: ln.ind });
    });
    return {
      script: sc,
      style: style,
      label: p.label ? cv(p.label, sc) : '',
      heading: padHeading(pi, sc),
      title: p.title && str(p.heading).indexOf(str(p.title)) < 0 ? cv(p.title, sc) : '',
      blocks: blocks,
      footer: bookTitle(sc) + '   ·   ' + t('pada') + ' ' + padNo(pi, sc),
      counter: function (a, b) { return t('cardOf', { a: num(a, sc), b: num(b, sc) }); }
    };
  }
  // How a card leaves the page: 'bridge' (the Android or iOS app); 'share' (the Web Share API can take PNG files:
  // Safari on iOS 14 and later, Chrome on Android); 'hold' (an iPhone or iPad that cannot share files, such as some
  // in-app browsers: the reader touches and holds the picture, which offers Save to Photos and Share); 'download'.
  var canShareFiles = null;
  function cardMode() {
    if (bridgeHas('shareImage')) return 'bridge';
    if (canShareFiles === null) {
      canShareFiles = false;
      try {
        if (navigator.share && navigator.canShare && typeof File === 'function') {
          canShareFiles = !!navigator.canShare({ files: [new File([new Uint8Array([137, 80, 78, 71])], 'card.png', { type: 'image/png' })] });
        }
      } catch (e) {
        canShareFiles = false;
      }
    }
    if (canShareFiles) return 'share';
    return env.ios ? 'hold' : 'download';
  }
  function imageSheet() {
    var pi = currentPi();
    if (pi < 0) return;
    var mode = cardMode();
    cardState = { pi: pi, style: prefs.cardStyle, idx: 0, result: null, urls: [], files: [], mode: mode };
    var h = '<div class="seg" role="group" aria-label="' + esc(t('cardStyle')) + '">';
    [['pothi', 'stylePothi'], ['maroon', 'styleMaroon'], ['plain', 'stylePlain']].forEach(function (s) {
      h += '<button data-act="card-style" data-v="' + s[0] + '" aria-pressed="' + (cardState.style === s[0]) + '">' + esc(t(s[1])) + '</button>';
    });
    h += '</div><div class="preview" id="preview"><span class="busy">' + esc(t('preparing')) + '</span></div>' +
      '<div class="pager" id="pager" hidden></div><p class="cardnote" id="cardnote" hidden></p>';
    // what Save does, said on the button: into the phone's pictures through the app; on an iPhone through the share
    // sheet's "Save Image" (a web page cannot write to Photos, and downloads from a Home Screen app are broken,
    // research §2); elsewhere a download
    var save = '';
    if (mode === 'bridge') save = '<button class="btn ghost" data-act="card-save">' + icon('download') + esc(t('save')) + '</button>';
    else if (mode === 'share' && env.ios) save = '<button class="btn ghost" data-act="card-save">' + icon('download') + esc(t('savePhotos')) + '</button>';
    else if (mode !== 'hold') save = '<button class="btn ghost" data-act="card-save">' + icon('download') + esc(t('download')) + '</button>';
    if (mode === 'share' && env.ios) h += '<p class="cardhelp" id="cardhelp">' + esc(t('savePhotosNote')) + '</p>';
    if (mode === 'hold') h += '<p class="cardhelp" id="cardhelp">' + esc(t('holdToSave')) + '</p>';
    h += '<div class="btnrow"><button class="btn ghost" data-act="close-sheet">' + esc(t('cancel')) + '</button>' + save +
      (mode === 'hold' ? '' : '<button class="btn" data-act="card-share">' + icon('share') + esc(t('shareImg')) + '</button>') + '</div>';
    openSheet(t('asImage'), h, function () { cardState = null; });
    drawCards();
  }
  function drawCards() {
    var cs = cardState;
    if (!cs) return;
    var mine = cs;
    var t0 = now();
    cs.result = null;
    cs.urls = [];
    cs.files = [];
    YMCard.make(cardSpec(cs.pi, cs.style)).then(function (res) {
      if (cardState !== mine) return;
      cs.result = res;
      cs.urls = res.cards.map(function (c) { return c.canvas.toDataURL('image/png'); });
      // the PNG files are made now, before the tap on Share: the share must start inside the tap (research §2)
      if (cs.mode === 'share') {
        var n = cs.urls.length;
        cs.files = cs.urls.map(function (u, i) { return new File([dataUrlToBlob(u)], cardFileName(i, n), { type: 'image/png' }); });
      }
      cs.idx = Math.min(cs.idx, cs.urls.length - 1);
      PERF.lastCard = { ms: now() - t0, cards: res.cards.length, size: res.size, height: res.height };
      window.YM_LAST_CARD = res;
      showCard();
    }).catch(function (e) {
      var pv = document.getElementById('preview');
      if (pv) pv.innerHTML = '<span class="busy">' + esc(t('failed')) + '</span>';
      if (window.console) console.warn('card', e);
    });
  }
  function showCard() {
    var cs = cardState;
    if (!cs || !cs.result) return;
    var pv = document.getElementById('preview');
    if (!pv) return;
    var n = cs.urls.length;
    pv.innerHTML = '<img id="cardimg" alt="' + esc(padHeading(cs.pi)) + '" src="' + cs.urls[cs.idx] + '">';
    var pager = document.getElementById('pager');
    var note = document.getElementById('cardnote');
    if (n > 1) {
      pager.hidden = false;
      pager.innerHTML = '<button class="ib" data-act="card-prev" aria-label="' + esc(t('prev')) + '"' + (cs.idx === 0 ? ' disabled' : '') + '>' + icon('chevL') + '</button>' +
        '<span>' + esc(t('cardOf', { a: num(cs.idx + 1), b: num(n) })) + '</span>' +
        '<button class="ib" data-act="card-next" aria-label="' + esc(t('next')) + '"' + (cs.idx === n - 1 ? ' disabled' : '') + '>' + icon('chevR') + '</button>';
      note.hidden = false;
      note.textContent = t('cardsNote', { n: num(n) });
    } else {
      pager.hidden = true;
      note.hidden = true;
    }
    placeToastSoon();
  }
  function cardFileName(i, n) {
    var p = pads[cardState.pi];
    var base = 'yashogan-pada-' + str(p.id).replace(/[^0-9A-Za-z]+/g, '') + (uids[cardState.pi].indexOf('~') > 0 ? '-b' : '');
    return base + (n > 1 ? '-' + (i + 1) + 'of' + n : '') + '.png';
  }
  function dataUrlToBlob(url) {
    var parts = url.split(',');
    var bin = atob(parts[1]);
    var arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: 'image/png' });
  }
  function download(url, name) {
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.className = 'vh';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }
  // A tap on Share or Save while the card is still being drawn (first open, or another style chosen): say so, and
  // never act on the previous style's pictures
  function cardReady(cs) {
    if (!cs) return false;
    if (cs.result && cs.urls.length) return true;
    toast(t('preparing'));
    return false;
  }
  function cardShare() {
    var cs = cardState;
    if (!cardReady(cs)) return;
    var n = cs.urls.length;
    if (cs.mode === 'bridge') {
      bridge.shareImage(cs.urls[cs.idx], cardFileName(cs.idx, n), padHeading(cs.pi) + ' — ' + bookTitle());
      return;
    }
    if (cs.mode === 'share' && cs.files.length) {
      shareFiles(cs.files);
      return;
    }
    cardSave(true);
  }
  // Files only, no text beside them: text and an image in one share have failed on iOS (WebKit bug 244408).
  function shareFiles(files) {
    var p;
    try { p = navigator.share({ files: files }); } catch (e) { p = Promise.reject(e); }
    p.catch(function (e) {
      if (e && e.name === 'AbortError') return;
      // the tap's activation was used up or the sheet could not open: a new tap is needed
      if (env.ios) toast(t('holdToSave'));
      else toast(t('tapAgain'));
    });
  }
  function cardSave(all) {
    var cs = cardState;
    if (!cardReady(cs)) return;
    var n = cs.urls.length;
    if (cs.mode === 'bridge' && bridgeHas('saveImage')) {
      var which = all ? cs.urls.map(function (u, i) { return i; }) : [cs.idx];
      which.forEach(function (i) { bridge.saveImage(cs.urls[i], cardFileName(i, n)); });
      return;
    }
    // an iPhone: the share sheet, whose "Save Image" puts the pictures into Photos
    if (cs.mode === 'share' && env.ios && cs.files.length) {
      shareFiles(cs.files);
      return;
    }
    // never a download on an iPhone or iPad: it traps a Home Screen app (research §2)
    if (cs.mode === 'hold' || env.ios) {
      toast(t('holdToSave'));
      return;
    }
    cs.urls.forEach(function (u, k) {
      setTimeout(function () { download(u, cardFileName(k, n)); }, k * 250);
    });
    toast(t('downloaded'));
  }

  function reportSheet() {
    var pi = currentPi();
    if (pi < 0) return;
    var sc = prefs.script;
    var lines = numbered(linesOf(pi)).filter(function (l) { return l.k !== 'h'; });
    var h = '<p class="lead">' + esc(t('reportHelp')) + '</p><div class="pick" role="group">';
    h += '<button data-act="pick-line" data-li="-1" aria-pressed="true">' + esc(t('reportWhole')) + '</button>';
    lines.forEach(function (l, n) {
      h += '<button data-act="pick-line" data-li="' + l.li + '" data-n="' + (n + 1) + '" aria-pressed="false"' + (l.ind ? ' class="ind"' : '') + '>' + esc(glue(lineText(l, sc))) + '</button>';
    });
    h += '</div><textarea class="note" id="note" aria-label="' + esc(t('reportNote')) + '" placeholder="' + esc(t('reportNote')) + '"></textarea>' +
      '<div class="btnrow"><button class="btn ghost" data-act="close-sheet">' + esc(t('cancel')) + '</button>' +
      '<button class="btn" data-act="report-send">' + icon('share') + esc(t('reportSend')) + '</button></div>';
    openSheet(t('reportTitle'), h);
  }
  function reportText() {
    var pi = currentPi();
    var p = pads[pi];
    var sc = prefs.script;
    var picked = sheet && sheet.el.querySelector('[data-act="pick-line"][aria-pressed="true"]');
    var li = picked ? +picked.getAttribute('data-li') : -1;
    var noteEl = document.getElementById('note');
    var note = noteEl ? noteEl.value.trim() : '';
    var out = [t('reportHead') + ': ' + bookTitle(sc)];
    var where = t('pada') + ' ' + padNo(pi, sc) + ' (id ' + str(p.id) + ')';
    if (p.page) where += ' · ' + t('page') + ' ' + num(p.page, sc);
    if (li >= 0) where += ' · ' + t('reportLine', { n: num(picked.getAttribute('data-n'), sc) });
    out.push(where);
    if (li >= 0) {
      var ln = linesOf(pi)[li];
      out.push(ln.t);
      if (sc !== 'gu') out.push(lineText(ln, sc));
    } else {
      out.push(padHeading(pi, 'gu'));
    }
    if (note) out.push(t('reportFix') + ': ' + note);
    var ver = '';
    if (bridgeHas('appVersion')) {
      try { ver = str(bridge.appVersion()); } catch (e) { ver = ''; }
    }
    out.push('(' + (ver ? 'app ' + ver + ', ' : '') + 'translit ' + T.version + ')');
    return out.join('\n');
  }

  /* ---- the web app: installing, offline copy, updates (DESIGN.md contract 4) ---------------------------- */

  // A browser that can install the page itself (Chrome, Edge) fires beforeinstallprompt: keep it for the Install
  // button. Safari never fires it.
  var installEvent = null;
  window.addEventListener('beforeinstallprompt', function (e) {
    if (env.host !== 'web' || env.standalone) return;
    e.preventDefault();
    installEvent = e;
    if (route.name === 'home' || route.name === 'about') render();
  });
  window.addEventListener('appinstalled', function () {
    installEvent = null;
    if (route.name === 'home' || route.name === 'about') render();
  });

  // 'none' (the Android or iOS app, a file, a Home Screen app, a browser with nothing to offer), 'prompt' (the
  // browser's own install), 'ios-safari', 'ios-other' (Chrome, Firefox, Edge on an iPhone), 'in-app'.
  function installMode() {
    if (env.host !== 'web' || env.standalone) return 'none';
    if (installEvent) return 'prompt';
    return env.install;
  }
  function installLabel() {
    var m = installMode();
    if (m === 'prompt') return t('installApp');
    if (m === 'in-app') return t('inviteInApp');
    return t('installTitle');
  }
  function inviteHtml() {
    var m = installMode();
    // the welcome sheet comes first: the invitation appears once it is answered, in the language chosen
    if (m === 'none' || welcomeDue || (store.get('ym.invite.v1') || {}).dismissed) return '';
    var title = m === 'prompt' ? t('installApp') : (m === 'in-app' ? t('inviteInApp') : t('installTitle'));
    var sub = m === 'in-app' ? t('inviteInAppSub') : t('inviteSub');
    return '<div class="invite" id="invite"><button class="it" data-act="install"><span class="ti">' + icon('phone') + '</span>' +
      '<span class="tt"><b>' + esc(title) + '</b><small>' + esc(sub) + '</small></span></button>' +
      '<button class="ib" data-act="invite-dismiss" aria-label="' + esc(t('dismiss')) + '">' + icon('close') + '</button></div>';
  }

  // The address to open in Safari: the site's own page, without the screen's route.
  function siteAddress() {
    return location.href.split('#')[0].replace(/index\.html$/, '');
  }

  function installSheet() {
    var m = installMode();
    if (m === 'none') return;
    if (m === 'prompt') {
      var ev = installEvent;
      try {
        ev.prompt();
        if (ev.userChoice && ev.userChoice.then) {
          ev.userChoice.then(function (c) {
            if (c && c.outcome === 'accepted') {
              installEvent = null;
              if (route.name === 'home' || route.name === 'about') render();
            }
          }, function () { /* nothing */ });
        }
      } catch (e) {
        toast(t('failed'));
      }
      return;
    }
    var steps = [];
    var notes = [];
    if (m === 'in-app') {
      steps = ['installInApp', 'installInApp2'];
    } else if (m === 'ios-other') {
      steps = ['installOther'];
      notes = ['installOtherSafari', 'installSeparate'];
    } else if (env.safari >= 27) {
      steps = ['installMenu27', 'installAdd', 'installWebApp'];
      notes = ['installSeparate'];
    } else if (env.safari === 26) {
      steps = ['installMore26', 'installAdd', 'installWebApp'];
      notes = ['installSeparate'];
    } else {
      steps = [env.ipad ? 'installShareIpad' : 'installShare', 'installAdd', 'installAddTap'];
      notes = ['installSeparate'];
    }
    var h = '<p class="lead">' + esc(m === 'in-app' ? t('inviteInAppSub') : t('installWhy')) + '</p><ol class="steps">';
    steps.forEach(function (k, i) {
      h += '<li><span class="n" aria-hidden="true">' + esc(num(i + 1)) + '</span><p>' + glyphs(esc(t(k))) + '</p></li>';
    });
    h += '</ol>';
    notes.forEach(function (k) { h += '<p class="note">' + esc(t(k)) + '</p>'; });
    if (m === 'in-app' || m === 'ios-other') {
      h += '<p class="note">' + esc(t('installCopyHelp')) + '</p><p class="addr" lang="en">' + esc(siteAddress()) + '</p>' +
        '<div class="btnrow"><button class="btn ghost" data-act="close-sheet">' + esc(t('close')) + '</button>' +
        '<button class="btn" data-act="copy-address">' + icon('copy') + esc(t('copyAddress')) + '</button></div>';
    }
    openSheet(installLabel(), '<div class="install s-' + prefs.script + '" data-mode="' + m + '" data-safari="' + env.safari + '">' + h + '</div>');
  }

  // Service worker (sw.js, written by "node web/build.js --site"): only on the published site (index.html there
  // carries <meta name="ym-sw">), over https or on localhost, and never inside the Android or iOS app.
  // Update flow: a new version installs in the background and waits; the page then offers "Reload" and also
  // switches over by itself when the reader leaves the app (the page is hidden), so an open page never mixes files
  // of two versions.
  var swState = 'none';
  // the page is being left (closed, reloaded): it never reloads itself then, which would cancel that load
  var leaving = false;
  window.addEventListener('pagehide', function () { leaving = true; });
  window.addEventListener('pageshow', function () { leaving = false; });
  var swReg = null;
  var swReloading = false;
  var noticeEl = null;
  window.YM_SW = { state: 'none' };
  function setSw(state) {
    swState = state;
    window.YM_SW.state = state;
  }
  function notice(msg, btnLabel, act) {
    closeNotice();
    noticeEl = document.createElement('div');
    noticeEl.className = 'notice';
    noticeEl.setAttribute('role', 'status');
    noticeEl.innerHTML = '<p>' + esc(msg) + '</p><button class="btn" data-act="' + act + '">' + esc(btnLabel) + '</button>' +
      '<button class="ib" data-act="notice-close" aria-label="' + esc(t('close')) + '">' + icon('close') + '</button>';
    document.body.appendChild(noticeEl);
    noticeRoom();
  }
  // the notice is fixed at the bottom: the page gets as much room below it, so its last row (the next pada, the
  // last list row) can still be scrolled into view and tapped
  function noticeRoom() {
    document.body.style.paddingBottom = noticeEl ? noticeEl.offsetHeight + 'px' : '';
  }
  window.addEventListener('resize', function () { if (noticeEl) noticeRoom(); });
  function closeNotice() {
    if (noticeEl && noticeEl.parentNode) noticeEl.parentNode.removeChild(noticeEl);
    noticeEl = null;
    noticeRoom();
  }
  function applyUpdate() {
    // the new version already controls the page (it took over while this page was open): load it
    if (swReloading && (!swReg || !swReg.waiting)) { location.reload(); return; }
    if (!swReg || !swReg.waiting) return;
    swReloading = true;
    // the new version does not take over this page (sw.js): load the page again once it is active
    var w = swReg.waiting;
    w.addEventListener('statechange', function () {
      if (w.state === 'activated' && !leaving) location.reload();
    });
    w.postMessage('SKIP_WAITING');
  }
  function updateFound() {
    setSw('update');
    notice(t('updateReady'), t('reload'), 'sw-reload');
  }
  // A waiting worker is not always a new version. WebKit on Apple systems installs a byte-identical sw.js as a new
  // worker when it came over a connection with another certificate chain (web/README.md, "A notice for no new
  // version"). So before the notice the page asks the waiting worker and the one in charge which version each is
  // (sw.js answers {type: 'VERSION'} through a MessagePort). The same version: the waiting worker takes over at once
  // and quietly (its cache is the one in use), with no notice and no reload, so that no worker is left waiting (in
  // WebKit an update check while one waits stalls the registration). Another version, or no answer within 1.2 s (a
  // worker published before this question existed answers nothing): a real update, as before.
  var swQuiet = null;
  var pageVersion = '';
  var swAsking = null;
  window.YM_SW.quiet = 0;
  function askVersion(worker) {
    return new Promise(function (resolve) {
      if (!worker || typeof MessageChannel !== 'function') { resolve(''); return; }
      var done = false;
      var ch = new MessageChannel();
      var finish = function (v) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        try { ch.port1.close(); } catch (e) { /* closed */ }
        resolve(v);
      };
      var timer = setTimeout(function () { finish(''); }, 1200);
      ch.port1.onmessage = function (e) { finish(e.data && typeof e.data.version === 'string' ? e.data.version : ''); };
      try { worker.postMessage({ type: 'VERSION' }, [ch.port2]); } catch (e) { finish(''); }
    });
  }
  function waitingFound() {
    var sw = navigator.serviceWorker;
    var reg = swReg;
    var w = reg && reg.waiting;
    var ctl = sw.controller;
    if (!w || !ctl || swAsking === w || swState === 'update') return;
    swAsking = w;
    Promise.all([askVersion(w), askVersion(ctl)]).then(function (v) {
      swAsking = null;
      if (reg.waiting !== w) return; // taken over or replaced meanwhile; a newer one brings its own event
      if (v[0] && v[0] === v[1]) {
        // the same files: let it take over now, unless the page is being left (the next page load asks again)
        if (leaving) return;
        swQuiet = w;
        window.YM_SW.quiet++;
        w.addEventListener('statechange', function () {
          // the controllerchange that this switch causes is not an update; forget it once the switch is over
          if (w.state === 'redundant' || w.state === 'activated') setTimeout(function () { if (swQuiet === w) swQuiet = null; }, 1000);
        });
        w.postMessage('SKIP_WAITING');
        return;
      }
      updateFound();
      // found while the reader had already put the page aside: switch off screen, as below
      if (document.hidden) {
        setTimeout(function () { if (document.hidden && !leaving && swReg && swReg.waiting) applyUpdate(); }, 250);
      }
    });
  }
  function startServiceWorker() {
    var meta = document.querySelector('meta[name="ym-sw"]');
    if (!meta || !env.secure || bridge || !('serviceWorker' in navigator)) return;
    var sw = navigator.serviceWorker;
    var hadController = !!sw.controller;
    setSw('installing');
    // A page that is being left (closed, reloaded) never reloads itself: the reload would cancel the reader's own
    // page load. A page that was already controlled and finds a new worker in charge may hold files of two
    // versions: it reloads when asked (Reload), or at once while it is not on screen, else offers Reload.
    var hiddenAt = 0;
    var wasControlled = hadController;
    // the version of the files this page runs: its controller's at load (on a first visit, the first worker's)
    if (sw.controller) askVersion(sw.controller).then(function (v) { if (!pageVersion) pageVersion = v; });
    sw.addEventListener('controllerchange', function () {
      var mixed = wasControlled;
      wasControlled = true;
      // a waiting worker of this very version took over (waitingFound): nothing changed for the reader
      if (swQuiet && !swReloading) {
        swQuiet = null;
        return;
      }
      if (!mixed && !swReloading) {
        // the first worker took charge of this page; one that already waits behind it is looked at now
        askVersion(sw.controller).then(function (v) { if (!pageVersion) pageVersion = v; });
        if (swReg && swReg.waiting) setTimeout(waitingFound, 0);
        return;
      }
      var changed = function () {
        if (leaving) return;
        if (swReloading || document.hidden) {
          location.reload();
        } else {
          setSw('update');
          swReloading = true;
          notice(t('updateReady'), t('reload'), 'sw-reload');
        }
      };
      // another page of the site let a worker of this same version take over (its own waitingFound): nothing
      // changed for this one either. A worker that does not answer counts as another version.
      if (!swReloading && pageVersion) {
        askVersion(sw.controller).then(function (v) { if (v !== pageVersion) changed(); });
      } else {
        changed();
      }
    });
    sw.register(meta.getAttribute('content') || 'sw.js', { scope: './' }).then(function (reg) {
      swReg = reg;
      if (reg.waiting && sw.controller) waitingFound();
      reg.addEventListener('updatefound', function () {
        var w = reg.installing;
        if (!w) return;
        w.addEventListener('statechange', function () {
          if (w.state === 'installed' && sw.controller && reg.waiting) waitingFound();
        });
      });
      return sw.ready;
    }).then(function () {
      // the worker is active, so its install (every file in the cache) has finished
      if (swState === 'installing') setSw('ready');
      if (!hadController && !store.get('ym.offline.v1')) {
        if (welcomeDue) afterWelcome.push(function () { toast(t('offlineReady')); });
        else toast(t('offlineReady'));
      }
      store.set('ym.offline.v1', true);
      if (route.name === 'about') {
        var p = document.querySelector('.sw-state');
        if (p) p.textContent = t('offlineYes');
      }
      // ask the browser to keep the offline copy (granted by heuristics; WebKit favours Home Screen apps)
      if (navigator.storage && navigator.storage.persist && env.standalone) navigator.storage.persist().catch(function () { return false; });
    }).catch(function (e) {
      setSw('none');
      if (window.console) console.warn('service worker', e && e.message);
    });
    document.addEventListener('visibilitychange', function () {
      if (!swReg) return;
      if (document.hidden) {
        // Not at once: a page being closed or reloaded is hidden first, and a switch that starts then leaves the
        // next page load with a worker that is gone (WebKit then fetches its files from the network, and offline the
        // book does not open). A page that is only put aside is still hidden a moment later; one being left is not
        // there any more (pagehide comes in the same task as this event).
        hiddenAt = Date.now();
        // only a real update (announced) is switched to here; a waiting worker of the same version is handled
        // by waitingFound, never with a reload
        if (swState === 'update' && swReg.waiting && sw.controller) {
          setTimeout(function () {
            if (document.hidden && !leaving && swReg.waiting) applyUpdate();
          }, 250);
        }
      } else {
        // iOS may freeze a page as soon as it is put aside, before the switch above: a reader who comes back after
        // a long while gets the new version then (the reload keeps the screen and the place on it)
        if (swState === 'update' && swReg.waiting && sw.controller && hiddenAt && Date.now() - hiddenAt > 30 * 60 * 1000) {
          applyUpdate();
          return;
        }
        // look for a new version, unless one already waits: in WebKit a check then stalls the registration, and
        // after the switch the page could not register again nor see any later version
        if (swState !== 'update' && !swReg.waiting) swReg.update().catch(function () { /* offline */ });
        else if (swState !== 'update' && sw.controller) waitingFound();
      }
    });
  }

  /* ---- actions ------------------------------------------------------------------------------------------ */

  function toggleFav() {
    var pi = currentPi();
    if (pi < 0) return;
    var uid = uids[pi];
    var on;
    if (isFav(uid)) {
      favs = favs.filter(function (u) { return u !== uid; });
      on = false;
    } else {
      favs = [uid].concat(favs);
      on = true;
    }
    store.set('ym.favs.v1', favs);
    var b = document.querySelector('[data-act="fav"]');
    if (b) {
      b.setAttribute('aria-pressed', String(on));
    }
    toast(on ? t('favAdded') : t('favRemoved'));
  }

  // Leaving a screen by a link keeps its place now, not 300 ms later (the scroll handler's pace), so that Back finds
  // the same row (a reader who scrolls and taps at once)
  document.addEventListener('click', function (e) {
    var link = e.target && e.target.closest ? e.target.closest('a[href^="#"]') : null;
    if (link && !sheet) {
      clearTimeout(scrollTimer);
      saveScroll();
    }
  }, true);
  document.addEventListener('click', function (e) {
    // a search result opened: keep the query among the recent searches
    var res = e.target && e.target.closest ? e.target.closest('#results a.row') : null;
    if (res && route.name === 'search') {
      var qv = document.getElementById('q');
      if (qv) rememberSearch(qv.value);
    }
    var el = e.target && e.target.closest ? e.target.closest('[data-act]') : null;
    if (!el) return;
    var a = el.getAttribute('data-act');
    var v = el.getAttribute('data-v');
    switch (a) {
      case 'back': e.preventDefault(); handleBack(true); break;
      case 'settings': go('#/settings'); break;
      case 'textsize': textSizeSheet(); break;
      case 'all-settings': closeSheet(true); break;
      case 'tab':
        // the Search tab: drawn inside the tap, so that the focused field brings up the phone's keyboard
        if (v === 'search') {
          e.preventDefault();
          if (route.name === 'search') {
            var qi = document.getElementById('q');
            window.scrollTo(0, 0);
            if (qi) { try { qi.focus(); } catch (err) { /* ignore */ } }
            break;
          }
          firstRenderFocus = true;
          location.hash = el.getAttribute('href');
          onHashChange();
        } else if (route.name === v || (v === 'home' && route.name === 'home')) {
          e.preventDefault();
          window.scrollTo(0, 0);
        }
        break;
      case 'goto': gotoPad(); break;
      case 'clear-searches':
        searches = [];
        store.set('ym.searches.v1', searches);
        runSearch('', false);
        break;
      case 'by':
        e.preventDefault();
        searchBy = v || '';
        var qb = document.getElementById('q');
        runSearch(qb ? qb.value : '', true);
        break;
      case 'close-sheet': closeSheet(); break;
      case 'open-search':
        // render synchronously inside the tap, so the focused field brings up the keyboard on a phone
        firstRenderFocus = true;
        location.hash = '#/search';
        onHashChange();
        break;
      case 'clear-q': {
        var input = document.getElementById('q');
        if (input) {
          input.value = '';
          el.hidden = true;
          searchBy = '';
          runSearch('', true);
          input.focus();
        }
        break;
      }
      case 'example': {
        var inp = document.getElementById('q');
        if (inp) {
          inp.value = el.getAttribute('data-q');
          var cl = document.querySelector('[data-act="clear-q"]');
          if (cl) cl.hidden = !inp.value;
          runSearch(inp.value, true);
          window.scrollTo(0, 0);
        }
        break;
      }
      case 'more': showMore(); break;
      case 'jump': {
        e.preventDefault();
        var target = document.getElementById(el.getAttribute('data-to'));
        if (target) {
          var barEl = document.querySelector('.bar');
          var top = barEl ? barEl.getBoundingClientRect().height : 0;
          window.scrollTo(0, window.pageYOffset + target.getBoundingClientRect().top - top - 8);
        }
        break;
      }
      case 'fav': toggleFav(); break;
      case 'share': shareSheet(); break;
      case 'share-text': {
        var pi = currentPi();
        if (pi >= 0) {
          closeSheet(true);
          shareText(padText(pi, prefs.script), padHeading(pi) + ' — ' + bookTitle());
        }
        break;
      }
      case 'copy': {
        var pj = currentPi();
        if (pj >= 0) {
          closeSheet(true);
          copyText(padText(pj, prefs.script));
        }
        break;
      }
      case 'share-image': imageSheet(); break;
      case 'report': reportSheet(); break;
      case 'pick-line': {
        var all = sheet ? sheet.el.querySelectorAll('[data-act="pick-line"]') : [];
        for (var i = 0; i < all.length; i++) all[i].setAttribute('aria-pressed', String(all[i] === el));
        break;
      }
      case 'report-send': {
        var text = reportText();
        closeSheet(true);
        shareText(text, t('reportHead'));
        break;
      }
      case 'card-style':
        if (cardState) {
          cardState.style = v;
          prefs.cardStyle = v;
          savePrefs();
          var bs = sheet.el.querySelectorAll('[data-act="card-style"]');
          for (var j = 0; j < bs.length; j++) bs[j].setAttribute('aria-pressed', String(bs[j] === el));
          drawCards();
        }
        break;
      case 'card-prev': if (cardState && cardState.idx > 0) { cardState.idx--; showCard(); } break;
      case 'card-next': if (cardState && cardState.idx < cardState.urls.length - 1) { cardState.idx++; showCard(); } break;
      case 'card-share': cardShare(); break;
      case 'card-save': cardSave(false); break;
      case 'install': installSheet(); break;
      case 'invite-dismiss': {
        store.set('ym.invite.v1', { dismissed: true });
        var inv = document.getElementById('invite');
        if (inv && inv.parentNode) inv.parentNode.removeChild(inv);
        break;
      }
      case 'copy-address': copyText(siteAddress()); break;
      case 'sw-reload': closeNotice(); applyUpdate(); break;
      case 'notice-close': closeNotice(); break;
      case 'clear-recent':
        recents = [];
        store.set('ym.recent.v1', recents);
        render();
        break;
      case 'prev':
      case 'next': {
        e.preventDefault();
        var cp = currentPi();
        if (cp >= 0) stepPad(cp, a === 'next' ? 1 : -1);
        break;
      }
      case 'welcome':
        if (sheet) sheet.onClose = null; // the choice is made here, not by closing
        closeSheet(true);
        finishWelcome(v);
        break;
      case 'set-script':
        if (prefs.script !== v) {
          prefs.script = v;
          if (prefs.second === v) prefs.second = '';
          savePrefs();
          applyLook();
          rerenderKeepingPlace();
          refreshSettingsSheet();
          reloadForSiteName();
        }
        break;
      case 'set-second':
        prefs.second = v;
        savePrefs();
        rerenderKeepingPlace();
        refreshSettingsSheet();
        break;
      case 'size': {
        var ns = Math.max(0, Math.min(SIZE_STEPS.length - 1, prefs.size + (+v)));
        if (ns !== prefs.size) {
          var anchor = findAnchor();
          prefs.size = ns;
          savePrefs();
          applyLook();
          restoreAnchor(anchor);
          refreshSettingsSheet();
        }
        break;
      }
      case 'set-theme':
        prefs.theme = v;
        prefs.themeChosen = true;
        savePrefs();
        applyLook();
        refreshSettingsSheet();
        break;
      case 'keep-on':
        prefs.keepOn = !prefs.keepOn;
        savePrefs();
        el.setAttribute('aria-checked', String(prefs.keepOn));
        if (route.name === 'pad') setKeepOn(prefs.keepOn);
        break;
      default:
        break;
    }
  });

  // keyboard focus rings (css/app.css, for WebViews without :focus-visible): on after a navigation key, off on touch
  function setKb(on) {
    var root = document.documentElement;
    if (on && !root.hasAttribute('data-kb')) root.setAttribute('data-kb', '');
    else if (!on && root.hasAttribute('data-kb')) root.removeAttribute('data-kb');
  }
  document.addEventListener('mousedown', function () { setKb(false); }, true);
  // While a field is being typed into on a touch screen the bottom bar steps aside, so that on Android (where the
  // keyboard shrinks the page) it does not ride on top of the keyboard and hide the results (css/app.css).
  var coarse = false;
  try { coarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches); } catch (e) { coarse = false; }
  function typing(on) {
    if (!coarse) return;
    var root = document.documentElement;
    if (on) root.setAttribute('data-typing', '');
    else root.removeAttribute('data-typing');
  }
  document.addEventListener('focusin', function (e) {
    var tg = e.target && e.target.tagName;
    typing(tg === 'INPUT' || tg === 'TEXTAREA');
  });
  document.addEventListener('focusout', function () { typing(false); });
  document.addEventListener('touchstart', function () { setKb(false); }, { capture: true, passive: true });

  document.addEventListener('keydown', function (e) {
    if (/^(Tab|Arrow|Enter$| $|Escape$|Home$|End$|Page)/.test(e.key || '')) setKb(true);
    if (e.key === 'Escape' && sheet) {
      closeSheet();
      return;
    }
    var tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || sheet || e.altKey || e.ctrlKey || e.metaKey) return;
    var pi = currentPi();
    if (pi >= 0 && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
      stepPad(pi, e.key === 'ArrowRight' ? 1 : -1);
    }
  });

  /* ---- start -------------------------------------------------------------------------------------------- */

  function fatal() {
    var langs = ['gu', 'hi', 'en'];
    var h = '<div class="fatal" role="alert">' + LOTUS;
    langs.forEach(function (l) {
      h += '<h1 class="s-' + l + '">' + esc(I18n.t(l, 'fatal')) + '</h1><p class="s-' + l + '">' + esc(I18n.t(l, 'fatalHelp')) + '</p>';
    });
    h += '</div>';
    app.innerHTML = h;
    if (bridgeHas('setCanGoBack')) {
      try { bridge.setCanGoBack(false); } catch (e) { /* ignore */ }
    }
  }

  function start() {
    if (!T || !Lines || !I18n || !YMSearch || !YMCard || !BOOK || typeof BOOK !== 'object' || !Array.isArray(BOOK.pads) || !BOOK.pads.length) {
      fatal();
      window.onAndroidBack = function () { return false; };
      return;
    }
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    buildModel();
    applyLook();
    window.addEventListener('hashchange', onHashChange);
    onHashChange();
    if (welcomeDue) welcomeSheet();
    if (document.readyState === 'complete') startServiceWorker();
    else window.addEventListener('load', startServiceWorker);
  }

  try {
    start();
  } catch (e) {
    if (window.console) console.error(e);
    try { fatal(); } catch (e2) { /* nothing more to do */ }
  }
}());

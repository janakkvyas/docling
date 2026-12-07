/*
 * boot.js: runs in <head> before the first paint, so the saved theme and script apply from the first frame
 * (no flash of the light theme for a reader who chose dark, or whose phone is in dark mode). Storage may be
 * unavailable: then the defaults stay. The theme is decided as in app.js themeNow(): the reader's choice
 * (prefs.themeChosen; in prefs saved before that flag, a stored sepia or dark), else the phone's dark mode.
 * On the published site in a browser on iOS it also sets the name offered for the Home Screen icon (below).
 */
(function () {
  'use strict';
  var prefs = null;
  try {
    var raw = window.localStorage.getItem('ym.prefs.v1');
    if (raw) prefs = JSON.parse(raw);
  } catch (e) {
    prefs = null;
  }
  var saved = prefs && /^(light|sepia|dark)$/.test(prefs.theme) ? prefs.theme : '';
  var chosen = prefs && typeof prefs.themeChosen === 'boolean' ? prefs.themeChosen && !!saved : (saved === 'sepia' || saved === 'dark');
  var theme = chosen ? saved : 'light';
  if (!chosen) {
    try {
      if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) theme = 'dark';
    } catch (e) {
      theme = 'light';
    }
  }
  document.documentElement.className = 't-' + theme;
  // the browser's bar (and an installed web app's status bar) take the colour of the app's own bar from the start;
  // app.js THEME_BAR holds the same colours
  var bar = { light: '#6c1826', sepia: '#5b2816', dark: '#24120f' }[theme];
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', bar);

  // The name Safari offers under the Home Screen icon, on an iPhone or iPad, in the reading language in force, so
  // that a reader of English can read it (the native apps follow the device language the same way). Safari takes it
  // from the page's web app manifest, which WebKit fetches once per page load, from the first manifest link of the
  // head, as soon as that link is in the document (WebCore DocumentLoader::loadApplicationManifest; a later change
  // of the link's href, or a new link element, is not read again: Safari 26 offered the Gujarati name after this
  // script had pointed the link at the English manifest). So this script runs before index.html's own manifest
  // link and puts a link to the manifest of the language in force in front of it; when the reader chooses another
  // language, app.js reloads the page (YMSiteName.stale) so that Safari reads the new one. The title tags follow at
  // once too. Only on the published site (index.html there carries <meta name="ym-sw">; the other manifests exist
  // only there), only in Safari or another browser on iOS and not from the Home Screen: Chrome and Android keep
  // the Gujarati manifest.webmanifest untouched (Chrome re-reads the manifest of an installed web app and could
  // offer a change of name), and nothing changes in the Android or iOS app or from a file.
  var NAMES = {
    gu: ['યશોગાન માધુરી', 'શ્રી વલ્લભ યશોગાન માધુરી', 'manifest.webmanifest'],
    hi: ['यशोगान माधुरी', 'श्री वल्लभ यशोगान माधुरी', 'manifest-hi.webmanifest'],
    en: ['Yashogan', 'Vallabh Yashogan Madhuri', 'manifest-en.webmanifest']
  };
  var nav = window.navigator || {};
  var ua = String(nav.userAgent || '');
  // iPhone, iPod or iPad (an iPad in desktop mode sends a Mac user agent; it is told by touch), as js/env.js
  var ios = /\b(iPhone|iPod|iPad)\b/.test(ua) || (/\bMacintosh\b/.test(ua) && (+nav.maxTouchPoints || 0) > 1);
  var on = ios && nav.standalone !== true && !window.AndroidBridge && /^https?:$/.test(location.protocol) &&
    !!document.querySelector('meta[name="ym-sw"]');
  // the manifest WebKit reads in this page load (set below, before index.html's own link is parsed)
  var loaded = '';
  function names(script) {
    return NAMES[script === 'en' || script === 'ia' ? 'en' : (script === 'hi' ? 'hi' : 'gu')];
  }
  function nameSet(script) {
    if (!on) return;
    var n = names(script);
    var apple = document.querySelector('meta[name="apple-mobile-web-app-title"]');
    var app = document.querySelector('meta[name="application-name"]');
    if (apple) apple.setAttribute('content', n[0]);
    if (app) app.setAttribute('content', n[0]);
    var link = document.querySelector('link[rel="manifest"]');
    if (!loaded && document.head) {
      // the first manifest link of the head, ahead of index.html's own (parsed after this script)
      link = document.createElement('link');
      link.rel = 'manifest';
      link.setAttribute('href', n[2]);
      document.head.insertBefore(link, document.head.querySelector('link[rel="manifest"]'));
      loaded = n[2];
    } else if (link && link.getAttribute('href') !== n[2]) {
      link.setAttribute('href', n[2]);
    }
  }
  // whether Safari would offer a name other than that of `script`: the manifest it read in this page load is
  // another language's (app.js then reloads the page)
  function stale(script) {
    return on && !!loaded && loaded !== names(script)[2];
  }
  // the reading language in force, decided as app.js does: the saved choice; else, on a first visit (or with the
  // welcome sheet still open), the device's language (Gujarati or Hindi, otherwise English); else Gujarati, the
  // default of earlier versions for a reader who has favourites, recents or a last pada but no saved settings
  function scriptNow() {
    if (prefs && /^(gu|hi|en|ia)$/.test(prefs.script)) return prefs.script;
    var fresh = true;
    try {
      var ls = window.localStorage;
      var w = JSON.parse(ls.getItem('ym.welcome.v1') || 'null');
      if (w && typeof w === 'object') fresh = !w.done;
      else if (prefs) fresh = false;
      else fresh = !['ym.favs.v1', 'ym.recent.v1', 'ym.last.v1'].some(function (k) { return ls.getItem(k) !== null; });
    } catch (e) {
      fresh = true;
    }
    if (!fresh) return 'gu';
    var list = nav.languages && nav.languages.length ? nav.languages : [nav.language || ''];
    for (var i = 0; i < list.length; i++) {
      var l = String(list[i] || '').toLowerCase();
      if (/^gu([-_]|$)/.test(l)) return 'gu';
      if (/^hi([-_]|$)/.test(l)) return 'hi';
    }
    return 'ia';
  }
  try {
    nameSet(scriptNow());
  } catch (e) {
    /* the static Gujarati names stay */
  }
  window.YMSiteName = { on: on, set: nameSet, stale: stale, names: NAMES };
}());

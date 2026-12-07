/*
 * boot.js: runs in <head> before the first paint, so the saved theme and script apply from the first frame
 * (no flash of the light theme for a reader who chose dark, or whose phone is in dark mode). Storage may be
 * unavailable: then the defaults stay. The theme is decided as in app.js themeNow(): the reader's choice
 * (prefs.themeChosen; in prefs saved before that flag, a stored sepia or dark), else the phone's dark mode.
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
}());

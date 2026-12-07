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
}());

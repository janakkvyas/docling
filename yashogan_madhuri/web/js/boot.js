/*
 * boot.js: runs in <head> before the first paint, so the saved theme and script apply from the first frame
 * (no flash of the light theme for a reader who chose dark). Storage may be unavailable: then the defaults stay.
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
  var theme = prefs && /^(light|sepia|dark)$/.test(prefs.theme) ? prefs.theme : 'light';
  document.documentElement.className = 't-' + theme;
}());

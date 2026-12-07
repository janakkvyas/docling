/*
 * env.js: where the page runs (DESIGN.md contract 4), decided from plain facts so that it can be tested in Node on
 * fixed user-agent strings (research/IOS_RESEARCH.md §1.4: Playwright's iPhone presets send user agents no real
 * iPhone sends). UMD, ES2017, global YMEnv.
 *
 *   YMEnv.detect(facts) → {
 *     host:       'bridge' | 'file' | 'web'      the Android or iOS app, a file opened from disk, a web page
 *     secure:     true when a service worker may be registered (https:, or http: on localhost)
 *     ios:        iPhone, iPod or iPad (an iPad in desktop mode sends a Mac user agent; it is told by touch)
 *     ipad:       iPad
 *     standalone: opened from the Home Screen (navigator.standalone, or display-mode standalone or fullscreen:
 *                 iOS reports fullscreen for a manifest that asks for standalone, WebKit bug 264218)
 *     inApp:      inside another app's browser (Facebook, Instagram, WhatsApp, Google app, LinkedIn, TikTok,
 *                 Snapchat, Line); it cannot add the page to the Home Screen
 *     otherBrowser: 'chrome' | 'firefox' | 'edge' | 'opera' | ''   a browser other than Safari on iOS
 *     safari:     the major number of Safari's Version/NN token (26, 27, 17 ...), 0 when unknown. From iOS 26
 *                 Safari freezes the iOS number in its user agent, so only this tells 26 from 27.
 *     install:    'none' | 'ios-safari' | 'ios-other' | 'in-app'   which install instruction applies (a browser that
 *                 fires beforeinstallprompt is handled by app.js when the event arrives)
 *   }
 *
 *   facts = { ua, maxTouchPoints, standalone (navigator.standalone), displayStandalone, displayFullscreen,
 *             protocol, hostname, bridge (an AndroidBridge exists) }
 *   YMEnv.facts() reads them from the browser.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.YMEnv = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var IN_APP = /\bFB[\w_]+\/|FBAN|FBAV|\bInstagram\b|\bGSA\/|\b(WAiOS|WA4A)\/|WhatsApp|LinkedInApp|musical_ly|Bytedance|Snapchat|\bLine\//i;

  function detect(f) {
    var ua = String(f.ua || '');
    var protocol = String(f.protocol || '');
    var hostname = String(f.hostname || '');
    var ipad = /\biPad\b/.test(ua) || (/\bMacintosh\b/.test(ua) && (+f.maxTouchPoints || 0) > 1);
    var ios = /\b(iPhone|iPod)\b/.test(ua) || ipad;
    var standalone = f.standalone === true || !!f.displayStandalone || !!f.displayFullscreen;
    var inApp = ios && IN_APP.test(ua);
    var other = '';
    if (ios && !inApp) {
      if (/\bCriOS\//.test(ua)) other = 'chrome';
      else if (/\bFxiOS\//.test(ua)) other = 'firefox';
      else if (/\bEdgiOS\//.test(ua)) other = 'edge';
      else if (/\bOPiOS\/|\bOPT\//.test(ua)) other = 'opera';
    }
    var m = /\bVersion\/(\d+)/.exec(ua);
    var safari = ios && !inApp && !other && m ? +m[1] : 0;
    var local = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]' || /\.localhost$/.test(hostname);
    var host = f.bridge ? 'bridge' : (protocol === 'file:' ? 'file' : 'web');
    var secure = host === 'web' && (protocol === 'https:' || (protocol === 'http:' && local));
    var install = 'none';
    if (host === 'web' && ios && !standalone) {
      if (inApp) install = 'in-app';
      else if (other) install = 'ios-other';
      else install = 'ios-safari';
    }
    return { host: host, secure: secure, ios: ios, ipad: ipad, standalone: standalone, inApp: inApp,
      otherBrowser: other, safari: safari, install: install };
  }

  function media(q) {
    try { return !!(window.matchMedia && window.matchMedia(q).matches); } catch (e) { return false; }
  }

  function facts() {
    var nav = window.navigator || {};
    return {
      ua: nav.userAgent || '',
      maxTouchPoints: nav.maxTouchPoints || 0,
      standalone: nav.standalone,
      displayStandalone: media('(display-mode: standalone)'),
      displayFullscreen: media('(display-mode: fullscreen)'),
      protocol: location.protocol,
      hostname: location.hostname,
      bridge: !!window.AndroidBridge
    };
  }

  return { detect: detect, facts: facts };
}));

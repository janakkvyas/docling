"""Probe pages for the name Safari offers in its Add to Home Screen dialog (an experiment, not part of the book).

usage: python3 ios/ci/probes.py SITE_DIR      writes SITE_DIR/probe/ (pages p0..p8, their manifests, probe.js)

Deploy them with the preview site only (node web/build.js --site, then this, then tools/deploy_site.py --project
yashogan-madhuri-preview); the yashogan-safari workflow opens each page in Safari when dispatched with probes=true
(SafariUITests.test10ProbeHomeScreenName) before any page of the book, so that the book's service worker, which
answers every page of its scope with the book, is not yet installed. Every source of a name carries its own marker,
so the name Safari offers tells where it came from: META<n>-… the apple-mobile-web-app-title tag, SHORT<n>-… a
manifest's short_name, NAME<n>-… its name, TITLE<n>-… the document's title. -gu is the name the page starts with,
-en the one it changes to. A page shows "PROBE-READY p<n>" once it has done what it tests.

  p0  as the site before: static manifest link (gu) and meta, then a script changes the meta and the link's href
  p1  a script before the static link (gu) inserts a link to the en manifest first; the meta set to en
  p2  no static link, no meta: a script in the head inserts the en manifest link (short_name or name?)
  p3  static link (gu); a script after it removes it and inserts a new element with the en manifest
  p4  no manifest; static meta (gu), set to META4-en by the script at once and to META4-late 1.5 s after load
  p5  no manifest, no meta; the title changed by the script to TITLE5-en
  p6  no static link; the script inserts the gu manifest, then reloads the page once, which inserts the en one
  p7  no link while loading; the script inserts the en manifest 3 s after the load event
  p8  static link and static meta, nothing changed (which of the two wins)
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

PROBE_JS = r"""// probe.js: what each probe page tests (see ios/ci/probes.py). Runs where the page puts it in the head.
(function () {
  'use strict';
  var p = document.documentElement.getAttribute('data-probe');
  var n = p.slice(1);
  function link(lang) {
    var l = document.createElement('link');
    l.rel = 'manifest';
    l.href = 'm' + n + '-' + lang + '.webmanifest';
    document.head.appendChild(l);
    return l;
  }
  function meta(v) {
    var m = document.querySelector('meta[name="apple-mobile-web-app-title"]');
    if (m) m.setAttribute('content', v);
  }
  function show(text) {
    var go = function () {
      var d = document.createElement('p');
      d.className = 'ready';
      d.textContent = text;
      document.body.appendChild(d);
      var s = document.getElementById('state');
      if (s) s.textContent = 'links: ' + Array.prototype.map.call(document.querySelectorAll('link[rel="manifest"]'),
        function (e) { return e.getAttribute('href'); }).join(', ') + ' | meta: ' +
        ((document.querySelector('meta[name="apple-mobile-web-app-title"]') || {}).content || 'none') +
        ' | title: ' + document.title;
    };
    if (document.body) go(); else document.addEventListener('DOMContentLoaded', go);
  }
  function afterLoad(ms, f) {
    var run = function () { setTimeout(f, ms); };
    if (document.readyState === 'complete') run(); else window.addEventListener('load', run);
  }
  var ready = function () { show('PROBE-READY ' + p); };
  switch (p) {
    case 'p0': {
      meta('META0-en');
      var l0 = document.querySelector('link[rel="manifest"]');
      l0.setAttribute('href', 'm0-en.webmanifest');
      afterLoad(1500, ready);
      break;
    }
    case 'p1':
      link('en');
      meta('META1-en');
      afterLoad(1500, ready);
      break;
    case 'p2':
      link('en');
      afterLoad(1500, ready);
      break;
    case 'p3': {
      var old = document.querySelector('link[rel="manifest"]');
      old.parentNode.removeChild(old);
      link('en');
      afterLoad(1500, ready);
      break;
    }
    case 'p4':
      meta('META4-en');
      afterLoad(1500, function () { meta('META4-late'); ready(); });
      break;
    case 'p5':
      document.title = 'TITLE5-en';
      afterLoad(1500, ready);
      break;
    case 'p6': {
      var again = false;
      try { again = sessionStorage.getItem('probe.p6') === '1'; } catch (e) { again = false; }
      if (!again) {
        link('gu');
        afterLoad(1500, function () {
          try { sessionStorage.setItem('probe.p6', '1'); } catch (e) { /* no reload then */ }
          location.reload();
        });
      } else {
        try { sessionStorage.removeItem('probe.p6'); } catch (e) { /* ignore */ }
        link('en');
        afterLoad(1500, ready);
      }
      break;
    }
    case 'p7':
      afterLoad(3000, function () { link('en'); setTimeout(ready, 1500); });
      break;
    case 'p8':
      afterLoad(1500, ready);
      break;
  }
}());
"""

# n: (static meta?, static link?, script before the static link?, title)
PAGES = {
    0: (True, True, False),
    1: (True, True, True),
    2: (False, False, True),
    3: (False, True, False),
    4: (True, False, True),
    5: (False, False, True),
    6: (False, False, True),
    7: (False, False, True),
    8: (True, True, True),
}


def page(n: int) -> str:
    meta, static_link, script_first = PAGES[n]
    head = [
        '<meta charset="utf-8">',
        '<meta name="viewport" content="width=device-width, initial-scale=1">',
        '<meta name="robots" content="noindex, nofollow">',
        '<meta name="apple-mobile-web-app-capable" content="yes">',
    ]
    if meta:
        head.append(f'<meta name="apple-mobile-web-app-title" content="META{n}-gu">')
    head.append(f"<title>TITLE{n}-gu</title>")
    head.append('<link rel="apple-touch-icon" href="../icons/apple-touch-icon.png">')
    script = '<script src="probe.js"></script>'
    if script_first:
        head.append(script)
    if static_link:
        head.append(f'<link rel="manifest" href="m{n}-gu.webmanifest">')
    if not script_first:
        head.append(script)
    body = (
        f'<h1 style="font:600 28px system-ui;margin:24px">Probe p{n}</h1>\n'
        f'<p id="state" style="font:15px system-ui;margin:24px"></p>'
    )
    return (
        '<!DOCTYPE html>\n<html lang="en" data-probe="p'
        + str(n)
        + '">\n<head>\n'
        + "\n".join(head)
        + '\n</head>\n<body style="font:20px system-ui;margin:24px">\n'
        + body
        + "\n</body>\n</html>\n"
    )


def manifest(n: int, lang: str) -> str:
    return (
        json.dumps(
            {
                "name": f"NAME{n}-{lang}",
                "short_name": f"SHORT{n}-{lang}",
                "lang": lang,
                "id": f"./p{n}.html",
                "start_url": f"./p{n}.html",
                "scope": "./",
                "display": "standalone",
                "background_color": "#6c1826",
                "theme_color": "#6c1826",
                "icons": [
                    {
                        "src": "../icons/icon-192.png",
                        "sizes": "192x192",
                        "type": "image/png",
                    }
                ],
            },
            indent=2,
        )
        + "\n"
    )


def main() -> int:
    if len(sys.argv) != 2:
        print(__doc__)
        return 2
    out = Path(sys.argv[1]) / "probe"
    out.mkdir(parents=True, exist_ok=True)
    (out / "probe.js").write_text(PROBE_JS, encoding="utf-8")
    for n in PAGES:
        (out / f"p{n}.html").write_text(page(n), encoding="utf-8")
        for lang in ("gu", "en"):
            (out / f"m{n}-{lang}.webmanifest").write_text(
                manifest(n, lang), encoding="utf-8"
            )
    print(f"probe pages p0..p{max(PAGES)} written to {out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

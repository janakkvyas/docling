/*
 * lines.js: the lines of a pada in reading order, one definition shared by the app (search, reader, report a
 * mistake) and by web/build.js (the precomputed search keys in data/keys.js). UMD: under Node
 * require('./js/lines.js'); in the page the global YMLines. ES2017, no dependencies.
 *
 * A line is {t: text (Gujarati, as in data/book.json), k: kind, b: block index, i: line index in the block,
 * ind: indent (0 or 1)}. Kinds: "v" verse line, "c" centred line, "p" prose paragraph, "n" footnote, and one last
 * line "h" holding the pada's label and title (searchable, not drawn as body text). Any other block kind with a
 * text is kept with its own kind; a block with neither text nor lines is skipped. A block that carries its own
 * wording in Hindi and English (an editorial note: {"k": "n", "t", "hi", "en"}, DESIGN.md contract 1) gives its
 * line tr = {hi, en}, to be shown as written instead of a script conversion of t.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module && module.exports) {
    module.exports = api;
  } else {
    root.YMLines = api;
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var KEYS_FORMAT = 1;

  function str(x) {
    return x === null || x === undefined ? '' : String(x);
  }

  function padLines(pad) {
    var out = [];
    var body = (pad && Array.isArray(pad.body)) ? pad.body : [];
    for (var b = 0; b < body.length; b++) {
      var block = body[b];
      if (!block || typeof block !== 'object') continue;
      if (Array.isArray(block.l)) {
        for (var i = 0; i < block.l.length; i++) {
          var ln = block.l[i];
          var text = Array.isArray(ln) ? ln[0] : ln;
          var ind = Array.isArray(ln) && ln[1] ? 1 : 0;
          out.push({ t: str(text), k: block.k === undefined ? 'v' : str(block.k), b: b, i: i, ind: ind });
        }
      } else if (block.t !== undefined && block.t !== null) {
        var line = { t: str(block.t), k: str(block.k || 'p'), b: b, i: 0, ind: 0 };
        if (typeof block.hi === 'string' || typeof block.en === 'string') line.tr = { hi: str(block.hi), en: str(block.en) };
        out.push(line);
      }
    }
    var meta = [];
    if (pad && pad.label) meta.push(str(pad.label));
    if (pad && pad.title && meta.indexOf(str(pad.title)) < 0) meta.push(str(pad.title));
    if (meta.length) out.push({ t: meta.join(' · '), k: 'h', b: -1, i: 0, ind: 0 });
    return out;
  }

  // The pada's first line: its first verse line, else its first body line of any kind, else 0.
  function firstLineIndex(lines) {
    var i;
    for (i = 0; i < lines.length; i++) if (lines[i].k === 'v') return i;
    for (i = 0; i < lines.length; i++) if (lines[i].k !== 'h') return i;
    return 0;
  }

  // A cheap fingerprint of a pada's lines, so the app can tell whether data/keys.js was built from this data.
  function signature(lines) {
    var n = 0;
    var h = 0;
    for (var i = 0; i < lines.length; i++) {
      var t = lines[i].t;
      n += t.length;
      for (var j = 0; j < t.length; j += 7) h = (h * 31 + t.charCodeAt(j)) % 1000003;
    }
    return lines.length + '.' + n + '.' + h;
  }

  return { padLines: padLines, firstLineIndex: firstLineIndex, signature: signature, KEYS_FORMAT: KEYS_FORMAT };
}));

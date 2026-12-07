/*
 * search.js: the app's search over every line of every pada (research/APP_RESEARCH.md §3.3, lib/TRANSLIT.md
 * "Ranking"). UMD: global YMSearch in the page, require('./js/search.js') under Node. ES2017, no dependencies
 * besides the Translit object passed in.
 *
 *   var s = YMSearch.create(Translit, padLinesArray, keysSource)
 *     padLinesArray[pi]  the lines of pada pi (js/lines.js padLines), in book order
 *     keysSource(pi)     the word keys of those lines (array of strings), or null to compute them here
 *   s.run(text)  → { q, number, words, rows: [{pi, li, rank, sub, m}], ms }
 *
 * Ranks (lower is better): 1 pada number; 2 first line starts with the query; 3 a line has the query at word
 * starts; 4 every query word starts a word of one line, in order; 5 every query word starts a word somewhere in
 * the pada; 6 the query inside a word; 7 the loose pass (sub = its tier). Within a rank: whole words first, then
 * the smaller edit distance, then the first line before other lines, then the earlier line, then book order.
 *
 * A long pasted query (a whole verse) is matched on its first MAX_WORDS words only, so that the work per keystroke
 * stays bounded on a slow phone; the result's q is the parsed shortened query (used for the highlights too).
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else root.YMSearch = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function firstLineIndex(lines) {
    var i;
    for (i = 0; i < lines.length; i++) if (lines[i].k === 'v') return i;
    for (i = 0; i < lines.length; i++) if (lines[i].k !== 'h') return i;
    return 0;
  }

  // < 0 when a ranks before b; the last criterion is the line within a pada, or book order across padas
  function cmp(a, b, withinPad) {
    if (a.rank !== b.rank) return a.rank - b.rank;
    if (a.sub !== b.sub) return a.sub - b.sub;
    var aw = a.m && a.m.whole ? 0 : 1;
    var bw = b.m && b.m.whole ? 0 : 1;
    if (aw !== bw) return aw - bw;
    var ad = a.m ? a.m.dist : 0;
    var bd = b.m ? b.m.dist : 0;
    if (ad !== bd) return ad - bd;
    if (a.first !== b.first) return a.first ? -1 : 1;
    return withinPad ? a.li - b.li : a.pi - b.pi;
  }

  var MAX_WORDS = 12;
  // the query cut to its first MAX_WORDS words (runs of non-space), or unchanged when it is shorter
  function capWords(text) {
    var s = String(text || '');
    var re = /\S+/g;
    var n = 0;
    var m;
    while ((m = re.exec(s)) !== null) {
      n++;
      if (n === MAX_WORDS) return re.lastIndex < s.replace(/\s+$/, '').length ? s.slice(0, re.lastIndex) : s;
    }
    return s;
  }

  function bits(x) {
    var n = 0;
    while (x) { n += x & 1; x = x >>> 1; }
    return n;
  }

  function create(T, padLines, keysSource) {
    var cache = [];

    function keysOf(pi) {
      if (cache[pi]) return cache[pi];
      var k = keysSource ? keysSource(pi) : null;
      var lines = padLines[pi];
      if (!k || k.length !== lines.length) {
        k = [];
        for (var i = 0; i < lines.length; i++) k.push(T.wordKeys(lines[i].t));
      }
      cache[pi] = k;
      return k;
    }

    function run(text, ids) {
      var t0 = Date.now();
      var q = T.parseQuery(capWords(text));
      var out = { q: q, number: q.number, words: q.words.length, rows: [], ms: 0 };
      if (q.number !== null) {
        for (var p = 0; p < padLines.length; p++) {
          if (ids && ids[p] === q.number) out.rows.push({ pi: p, li: firstLineIndex(padLines[p]), rank: 1, sub: 0, m: null });
        }
        out.ms = Date.now() - t0;
        return out;
      }
      if (!q.words.length) {
        out.ms = Date.now() - t0;
        return out;
      }
      var full = q.words.length >= 30 ? 0x3fffffff : (1 << q.words.length) - 1;
      var opts = { loose: true };
      for (var pi = 0; pi < padLines.length; pi++) {
        var lines = padLines[pi];
        var keys = keysOf(pi);
        var fl = firstLineIndex(lines);
        var best = null;
        var mask = 0;
        var maskLine = -1;
        var maskBits = -1;
        var maskM = null;
        for (var li = 0; li < keys.length; li++) {
          var m = T.matchKey(keys[li], q, opts);
          if (!m) continue;
          var rank;
          if (!m.loose) {
            if (m.mask) {
              mask |= m.mask;
              var nb = bits(m.mask);
              if (nb > maskBits) { maskBits = nb; maskLine = li; maskM = m; }
            }
            if (m.tier === 1) rank = (li === fl && m.start === 0) ? 2 : 3;
            else if (m.tier === 2) rank = 4;
            else if (m.tier === 3) rank = 6;
            else continue; // tier 4: not a result by itself
          } else {
            rank = 7;
          }
          var cand = { pi: pi, li: li, rank: rank, sub: m.loose ? m.tier : 0, m: m, first: li === fl };
          if (!best || cmp(cand, best, true) < 0) best = cand;
        }
        if (q.words.length >= 2 && (mask & full) === full && (!best || best.rank > 5)) {
          best = { pi: pi, li: maskLine, rank: 5, sub: 0, m: maskM, first: maskLine === fl };
        }
        if (best) out.rows.push(best);
      }
      out.rows.sort(function (a, b) { return cmp(a, b, false); });
      out.ms = Date.now() - t0;
      return out;
    }

    return { run: run, keysOf: keysOf, firstLineIndex: firstLineIndex };
  }

  return { create: create, firstLineIndex: firstLineIndex, capWords: capWords, MAX_WORDS: MAX_WORDS };
}));

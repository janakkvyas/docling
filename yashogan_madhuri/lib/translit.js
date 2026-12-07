/*
 * translit.js: script conversion and search keys for શ્રી વલ્લભ યશોગાન માધુરી.
 *
 * One dependency-free file in UMD form. Under Node it is loaded with require(); in a WebView it is a classic
 * <script src> defining the global `Translit`. ES2017 only: no modules, no lookbehind, no Unicode property escapes.
 *
 *   Translit.toDevanagari(gu)         Gujarati → Devanagari, exact codepoint mapping (reversible)
 *   Translit.toGujarati(text[, opts]) Devanagari → Gujarati; folds Hindi typing (nukta, ZWJ/ZWNJ, short e/o …)
 *   Translit.toRoman(gu[, opts])      Gujarati → "Hinglish": plain ASCII Roman for reading aloud and singing;
 *                                     {capitalize: false} leaves out the capitals at line and sentence starts
 *   Translit.toIAST(gu)               Gujarati → IAST with diacritics, inherent vowel always written
 *   Translit.convert(gu, script[, opts])  script ∈ "gu" | "hi" | "en" | "iast" (opts go to toRoman)
 *   Translit.detectScript(text)       "gu" | "hi" | "en"
 *   Translit.searchKey(text)          text in any script → folded phonetic key (string)
 *   Translit.wordKeys(text)           text in any script → the key of every word, separated by single spaces
 *   Translit.parseQuery(text)         a query, parsed once: {text, key, words, number, …}
 *   Translit.matchKey(lineKey, query[, {loose}])
 *                                     how a query matches a line's wordKeys: {tier, start, end, whole, dist, mask,
 *                                     loose} or null
 *   Translit.matchRanges(gu, query, script[, {loose}])
 *                                     [[start, end], …] ranges of convert(gu, script) to highlight for that match
 *
 * Every rule, with its reason and examples, is documented in lib/TRANSLIT.md.
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module && module.exports) {
    module.exports = api;
  } else {
    root.Translit = api;
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ------------------------------------------------------------------------------------------------------------
   * Character classes
   * ---------------------------------------------------------------------------------------------------------- */

  var OFFSET = 0x180;                 // Gujarati code point = Devanagari code point + 0x180 for every mapped letter
  var VIRAMA = 0x0ACD;
  var NUKTA = 0x0ABC;
  var ANUSVARA = 0x0A82;
  var CANDRABINDU = 0x0A81;
  var VISARGA = 0x0A83;
  var AVAGRAHA = 0x0ABD;
  var OM = 0x0AD0;

  // Gujarati code points that have a Devanagari counterpart at (cp - 0x180).
  var GU_MAPPED = [
    [0x0A81, 0x0A83], [0x0A85, 0x0A8D], [0x0A8F, 0x0A91], [0x0A93, 0x0AA8], [0x0AAA, 0x0AB0], [0x0AB2, 0x0AB3],
    [0x0AB5, 0x0AB9], [0x0ABC, 0x0AC5], [0x0AC7, 0x0AC9], [0x0ACB, 0x0ACD], [0x0AD0, 0x0AD0], [0x0AE0, 0x0AE3],
    [0x0AE6, 0x0AF0]
  ];
  var GU2DE = {};
  var DE2GU = {};
  (function () {
    for (var r = 0; r < GU_MAPPED.length; r++) {
      for (var cp = GU_MAPPED[r][0]; cp <= GU_MAPPED[r][1]; cp++) {
        GU2DE[cp] = String.fromCharCode(cp - OFFSET);
        DE2GU[cp - OFFSET] = String.fromCharCode(cp);
      }
    }
  }());

  // Devanagari characters with no Gujarati counterpart: what Hindi typing produces and the Gujarati print never has.
  // Values are [folded, exact]: `folded` is what a Gujarati printer would set (default); `exact` keeps the nukta.
  var G = function (cp) { return String.fromCharCode(cp); };
  var NK = G(NUKTA);
  var DE_FOLD = {
    0x0958: ['ક', 'ક' + NK], 0x0959: ['ખ', 'ખ' + NK], 0x095A: ['ગ', 'ગ' + NK], 0x095B: ['જ', 'જ' + NK],
    0x095C: ['ડ', 'ડ' + NK], 0x095D: ['ઢ', 'ઢ' + NK], 0x095E: ['ફ', 'ફ' + NK], 0x095F: ['ય', 'ય' + NK],
    0x0929: ['ન', 'ન' + NK], 0x0931: ['ર', 'ર' + NK], 0x0934: ['ળ', 'ળ' + NK],
    0x093C: ['', NK],                                   // combining nukta
    0x0900: ['ઁ', 'ઁ'],                                 // inverted candrabindu
    0x0904: ['અ', 'અ'],                                 // short a
    0x090E: ['એ', 'એ'], 0x0912: ['ઓ', 'ઓ'],             // short e, short o (Dravidian)
    0x0946: ['ે', 'ે'], 0x094A: ['ો', 'ો'],
    0x094F: ['ૌ', 'ૌ'],                                 // aw sign (Kashmiri)
    0x0972: ['ઍ', 'ઍ'],                                 // candra a (Marathi)
    0x0951: ['', ''], 0x0952: ['', ''], 0x0953: ['', ''], 0x0954: ['', ''],   // Vedic accents
    0x200C: ['', ''], 0x200D: ['', '']                  // ZWNJ, ZWJ
  };

  function guClass(cp) {
    if (cp >= 0x0A95 && cp <= 0x0AB9) {
      return (cp === 0x0AA9 || cp === 0x0AB1 || cp === 0x0AB4) ? '' : 'C';
    }
    if (cp === 0x0AF9) { return 'C'; }
    if ((cp >= 0x0A85 && cp <= 0x0A94 && cp !== 0x0A8E && cp !== 0x0A92) || cp === 0x0AE0 || cp === 0x0AE1) {
      return 'V';
    }
    if ((cp >= 0x0ABE && cp <= 0x0AC5) || (cp >= 0x0AC7 && cp <= 0x0AC9) || cp === 0x0ACB || cp === 0x0ACC ||
        cp === 0x0AE2 || cp === 0x0AE3) {
      return 'M';
    }
    if (cp === VIRAMA) { return 'H'; }
    if (cp === NUKTA || (cp >= 0x0AFA && cp <= 0x0AFF)) { return 'K'; }
    if (cp === ANUSVARA || cp === CANDRABINDU) { return 'N'; }
    if (cp === VISARGA) { return 'S'; }
    if (cp === AVAGRAHA) { return 'A'; }
    if (cp === OM) { return 'O'; }
    if (cp >= 0x0AE6 && cp <= 0x0AEF) { return 'D'; }
    if (cp === 0x200C || cp === 0x200D) { return 'Z'; }
    return '';
  }

  // Combining marks of an akshara (used to keep highlights on whole aksharas).
  function isGuMark(cp) {
    return (cp >= 0x0A81 && cp <= 0x0A83) || cp === NUKTA || (cp >= 0x0ABE && cp <= 0x0ACD) ||
      cp === 0x0AE2 || cp === 0x0AE3 || (cp >= 0x0AFA && cp <= 0x0AFF) || cp === 0x200C || cp === 0x200D;
  }

  var MATRA_VOWEL = {
    'ા': 'આ', 'િ': 'ઇ', 'ી': 'ઈ', 'ુ': 'ઉ', 'ૂ': 'ઊ', 'ૃ': 'ઋ', 'ૄ': 'ૠ', 'ૅ': 'ઍ', 'ે': 'એ', 'ૈ': 'ઐ',
    'ૉ': 'ઑ', 'ો': 'ઓ', 'ૌ': 'ઔ', 'ૢ': 'ઌ', 'ૣ': 'ૡ'
  };

  /* ------------------------------------------------------------------------------------------------------------
   * Exact script conversion
   * ---------------------------------------------------------------------------------------------------------- */

  function str(x) {
    return x === null || x === undefined ? '' : String(x);
  }

  function toDevanagari(gu) {
    gu = str(gu);
    var out = '';
    for (var i = 0; i < gu.length; i++) {
      var d = GU2DE[gu.charCodeAt(i)];
      out += d === undefined ? gu[i] : d;
    }
    return out;
  }

  function toGujarati(text, opts) {
    text = str(text);
    var exact = !!(opts && opts.exact);
    var out = '';
    for (var i = 0; i < text.length; i++) {
      var cp = text.charCodeAt(i);
      var f = DE_FOLD[cp];
      if (f !== undefined) {
        out += exact ? f[1] : f[0];
      } else {
        var g = DE2GU[cp];
        out += g === undefined ? text[i] : g;
      }
    }
    return out;
  }

  /* ------------------------------------------------------------------------------------------------------------
   * Parsing Gujarati into phoneme units
   *
   *   {t:'C', c, nukta, vir, s, e}   consonant (vir: written with a virama, i.e. no vowel of its own)
   *   {t:'V', v, inh, ind, s, e}     vowel; v is the independent letter (અ for the inherent vowel); inh: inherent;
   *                                  ind: written as an independent letter
   *   {t:'N', c, s, e}               anusvara ં or candrabindu ઁ
   *   {t:'H', s, e}                  visarga
   *   {t:'A', s, e}                  avagraha
   *   {t:'O', s, e}                  ૐ
   * s, e: source span (UTF-16 indices). An inherent vowel shares the span of its consonant.
   * ---------------------------------------------------------------------------------------------------------- */

  function parseWord(s0, from, to) {
    var u = [];
    var i = from;
    while (i < to) {
      var cp = s0.charCodeAt(i);
      var ch = s0[i];
      var cls = guClass(cp);
      if (cls === 'C') {
        var c = { t: 'C', c: ch, nukta: false, vir: false, s: i, e: i + 1 };
        i++;
        while (i < to && guClass(s0.charCodeAt(i)) === 'K') { c.nukta = true; i++; }
        while (i < to && guClass(s0.charCodeAt(i)) === 'Z') { i++; }
        c.e = i;
        u.push(c);
        var nc = i < to ? guClass(s0.charCodeAt(i)) : '';
        if (nc === 'H') {
          c.vir = true;
          i++;
          while (i < to && guClass(s0.charCodeAt(i)) === 'Z') { i++; }
          c.e = i;
        } else if (nc === 'M') {
          u.push({ t: 'V', v: MATRA_VOWEL[s0[i]], inh: false, ind: false, s: i, e: i + 1 });
          i++;
        } else {
          u.push({ t: 'V', v: 'અ', inh: true, ind: false, s: c.s, e: c.e });
        }
      } else if (cls === 'V') {
        u.push({ t: 'V', v: ch, inh: false, ind: true, s: i, e: i + 1 });
        i++;
      } else if (cls === 'M') {                       // a vowel sign with no consonant: read as the vowel
        u.push({ t: 'V', v: MATRA_VOWEL[ch], inh: false, ind: true, s: i, e: i + 1 });
        i++;
      } else if (cls === 'N') {
        u.push({ t: 'N', c: ch, s: i, e: i + 1 });
        i++;
      } else if (cls === 'S') {
        u.push({ t: 'H', s: i, e: i + 1 });
        i++;
      } else if (cls === 'A') {
        u.push({ t: 'A', s: i, e: i + 1 });
        i++;
      } else if (cls === 'O') {
        u.push({ t: 'O', s: i, e: i + 1 });
        i++;
      } else {
        i++;                                          // stray virama, nukta or joiner
      }
    }
    return u;
  }

  // Split into Gujarati words ({w: units}) and everything else ({x: text}); digits are never part of a word.
  function segment(s0) {
    var segs = [];
    var n = s0.length;
    var i = 0;
    while (i < n) {
      var cls = guClass(s0.charCodeAt(i));
      var j = i + 1;
      if (cls && cls !== 'D' && cls !== 'Z') {
        while (j < n) {
          var c2 = guClass(s0.charCodeAt(j));
          if (!c2 || c2 === 'D') { break; }
          j++;
        }
        segs.push({ w: parseWord(s0, i, j), s: i, e: j });
      } else {
        while (j < n) {
          var c3 = guClass(s0.charCodeAt(j));
          if (c3 && c3 !== 'D' && c3 !== 'Z') { break; }
          j++;
        }
        segs.push({ x: s0.slice(i, j), s: i, e: j });
      }
      i = j;
    }
    return segs;
  }

  /* ------------------------------------------------------------------------------------------------------------
   * Tables
   * ---------------------------------------------------------------------------------------------------------- */

  var R_CONS = {
    'ક': 'k', 'ખ': 'kh', 'ગ': 'g', 'ઘ': 'gh', 'ઙ': 'n', 'ચ': 'ch', 'છ': 'chh', 'જ': 'j', 'ઝ': 'jh', 'ઞ': 'n',
    'ટ': 't', 'ઠ': 'th', 'ડ': 'd', 'ઢ': 'dh', 'ણ': 'n', 'ત': 't', 'થ': 'th', 'દ': 'd', 'ધ': 'dh', 'ન': 'n',
    'પ': 'p', 'ફ': 'ph', 'બ': 'b', 'ભ': 'bh', 'મ': 'm', 'ય': 'y', 'ર': 'r', 'લ': 'l', 'ળ': 'l', 'વ': 'v',
    'શ': 'sh', 'ષ': 'sh', 'સ': 's', 'હ': 'h', 'ૹ': 'zh'
  };
  var R_NUKTA = { 'ક': 'q', 'ખ': 'kh', 'ગ': 'g', 'જ': 'z', 'ડ': 'd', 'ઢ': 'dh', 'ફ': 'f', 'ય': 'y' };
  var UNASPIRATED = {
    'ખ': 'k', 'ઘ': 'g', 'છ': 'ch', 'ઝ': 'j', 'ઠ': 't', 'ઢ': 'd', 'થ': 't', 'ધ': 'd', 'ફ': 'p', 'ભ': 'b'
  };

  var I_CONS = {
    'ક': 'k', 'ખ': 'kh', 'ગ': 'g', 'ઘ': 'gh', 'ઙ': 'ṅ', 'ચ': 'c', 'છ': 'ch', 'જ': 'j', 'ઝ': 'jh', 'ઞ': 'ñ',
    'ટ': 'ṭ', 'ઠ': 'ṭh', 'ડ': 'ḍ', 'ઢ': 'ḍh', 'ણ': 'ṇ', 'ત': 't', 'થ': 'th', 'દ': 'd', 'ધ': 'dh', 'ન': 'n',
    'પ': 'p', 'ફ': 'ph', 'બ': 'b', 'ભ': 'bh', 'મ': 'm', 'ય': 'y', 'ર': 'r', 'લ': 'l', 'ળ': 'ḷ', 'વ': 'v',
    'શ': 'ś', 'ષ': 'ṣ', 'સ': 's', 'હ': 'h', 'ૹ': 'ẓ'
  };
  var I_NUKTA = { 'ક': 'q', 'ખ': 'k͟h', 'ગ': 'ġ', 'જ': 'z', 'ડ': 'ṛ', 'ઢ': 'ṛh', 'ફ': 'f', 'ય': 'ẏ' };
  var I_VOW = {
    'અ': 'a', 'આ': 'ā', 'ઇ': 'i', 'ઈ': 'ī', 'ઉ': 'u', 'ઊ': 'ū', 'ઋ': 'ṛ', 'ૠ': 'ṝ', 'ઌ': 'l̥', 'ૡ': 'l̥̄',
    'ઍ': 'ê', 'એ': 'e', 'ઐ': 'ai', 'ઑ': 'ô', 'ઓ': 'o', 'ઔ': 'au'
  };

  // Search-key letters. Aspirates are single capitals so that b+h (बह) never looks like bh (भ).
  var KEY_C = {
    'ક': 'k', 'ખ': 'K', 'ગ': 'g', 'ઘ': 'G', 'ઙ': 'n', 'ચ': 'c', 'છ': 'c', 'જ': 'j', 'ઝ': 'J', 'ઞ': 'n',
    'ટ': 't', 'ઠ': 'T', 'ડ': 'd', 'ઢ': 'D', 'ણ': 'n', 'ત': 't', 'થ': 'T', 'દ': 'd', 'ધ': 'D', 'ન': 'n',
    'પ': 'p', 'ફ': 'P', 'બ': 'b', 'ભ': 'B', 'મ': 'm', 'ય': 'y', 'ર': 'r', 'લ': 'l', 'ળ': 'l', 'વ': 'v',
    'શ': 's', 'ષ': 's', 'સ': 's', 'હ': 'h', 'ૹ': 'j'
  };
  var VOCALIC_R = 'Ṛ';           // internal marker for ṛ before it is resolved
  var KEY_V = {
    'અ': 'a', 'આ': 'a', 'ઇ': 'i', 'ઈ': 'i', 'ઉ': 'u', 'ઊ': 'u', 'ઋ': VOCALIC_R, 'ૠ': VOCALIC_R, 'ઌ': 'l', 'ૡ': 'l',
    'ઍ': 'e', 'એ': 'e', 'ઐ': 'e', 'ઑ': 'o', 'ઓ': 'o', 'ઔ': 'o'
  };
  var KEY_CONSONANTS = 'kKgGcjJtTdDnpPbBmyrlvsh';
  var ASPIRATE = { k: 'K', g: 'G', j: 'J', t: 'T', d: 'D', p: 'P', b: 'B' };
  var LABIAL_OR_V = { p: 1, P: 1, b: 1, B: 1, m: 1, v: 1 };

  var STOPS = 'કખગઘચછજઝટઠડઢતથદધપફબભ';
  var NASALS = 'નણમઙઞ';
  var SIBILANTS = 'શષસ';

  var GU_DIGIT_0 = 0x0AE6;

  /* ------------------------------------------------------------------------------------------------------------
   * Hinglish (toRoman)
   * ---------------------------------------------------------------------------------------------------------- */

  // A word-final cluster after which Hindi drops the inherent vowel ("dharm", "bhakt", "kasht", "ant", "paksh").
  // Every other final cluster keeps it ("nitya", "krishna", "putra", "brahma", "janma", "vishva", "kaarya").
  function legalCoda(c1, c2) {
    if (NASALS.indexOf(c1) >= 0 && STOPS.indexOf(c2) >= 0) { return true; }
    if (c1 === 'ર') { return 'યરલવહ'.indexOf(c2) < 0; }
    if (SIBILANTS.indexOf(c1) >= 0 && 'કટઠતથપફ'.indexOf(c2) >= 0) { return true; }
    if (STOPS.indexOf(c1) >= 0 && STOPS.indexOf(c2) >= 0) { return true; }
    if (c1 === 'ક' && c2 === 'ષ') { return true; }
    return false;
  }

  function isFinalIn(u, i) {
    for (var j = i + 1; j < u.length; j++) {
      if (u[j].t !== 'N' && u[j].t !== 'A') { return false; }
    }
    return true;
  }

  function isVowelUnit(x) {
    return x.t === 'V' || x.t === 'O';
  }

  var MATRA_OF = {};
  (function () {
    for (var m in MATRA_VOWEL) {
      if (Object.prototype.hasOwnProperty.call(MATRA_VOWEL, m)) { MATRA_OF[MATRA_VOWEL[m]] = m; }
    }
  }());

  function wordSet(list) {
    var o = {};
    var a = list.split(' ');
    for (var i = 0; i < a.length; i++) { o[a[i]] = true; }
    return o;
  }

  // Final syllables printed joined to the word before them (postpositions, the Gujarati genitive, participle and
  // -nā endings, the honorific -jī) and a few one-syllable second members of names and compounds. Only before
  // these is the medial inherent vowel left out: મનમેં → manmein, સુતકો → sutko, રસના → rasna, વલ્લભજી → vallabhji,
  // દામોદરદાસ → daamodardaas. Any final syllable in -o / -au also qualifies (Braj ચરચો → charcho, સગરો → sagro).
  var OPEN_SUFFIX = wordSet('મેં મૈં માં કો કૌ કોં કૌં કી કીં કા કાં કૈ કૈં સોં સૌં સો સૌ તેં તૈં પૈ પૈં પેં ' +
    'ના ની નો નું નાં નીં થી તા તાં તી તો જી જુ જૂ રો રૌ');
  // A closed second member may also have the inherent vowel: ગિરધર → girdhar, દેહધર → dehdhar.
  var CLOSED_SUFFIX = wordSet('દાસ નાથ રાજ નામ ધામ કાર લાલ રૂપ ધર');

  // Which inherent vowels of a word are not written in Hinglish. Returns {index: true}.
  function schwaDrops(u) {
    var drop = {};
    var vIdx = [];
    var i;
    for (i = 0; i < u.length; i++) {
      if (isVowelUnit(u[i])) { vIdx.push(i); }
    }
    var nV = vIdx.length;
    if (nV < 2) { return drop; }               // one-akshara words keep their vowel: ન → "na"

    // 1. word-final inherent vowel: dropped after one consonant (નામ → naam), kept after "iy" (જીય → jiya,
    //    પિય → piya) and after a cluster that cannot end a Hindi word (નિત્ય → nitya, કૃષ્ણ → krishna)
    var lv = vIdx[nV - 1];
    if (lv === u.length - 1 && u[lv].inh) {
      var k = 0;
      for (i = lv - 1; i >= 0 && u[i].t === 'C'; i--) { k++; }
      if (k === 1) {
        var before = u[lv - 2];
        var iy = u[lv - 1].c === 'ય' && before && before.t === 'V' && (before.v === 'ઇ' || before.v === 'ઈ');
        if (!iy) { drop[lv] = true; }
      } else if (legalCoda(u[lv - 2].c, u[lv - 1].c)) {
        drop[lv] = true;
      }
    }

    // 2. at most one medial inherent vowel: V C1 a C2 V2 # where C2 V2 is a joined suffix (see OPEN_SUFFIX)
    var p = drop[lv] ? vIdx[nV - 2] : lv;
    if (p - 4 >= 0) {
      var V2 = u[p];
      var C2 = u[p - 1];
      var S = u[p - 2];
      var C1 = u[p - 3];
      var V1 = u[p - 4];
      if (V2.t === 'V' && C2.t === 'C' && S.t === 'V' && S.inh && C1.t === 'C' && isVowelUnit(V1) &&
          joinedSuffix(u, p, drop) && medialPairOk(C1, C2, V2)) {
        drop[p - 2] = true;
      }
    }
    return drop;
  }

  function joinedSuffix(u, p, drop) {
    var V2 = u[p];
    var C2 = u[p - 1];
    var j = p + 1;
    var nas = '';
    if (u[j] && u[j].t === 'N') {
      nas = 'ં';
      j++;
    }
    var syl = C2.c + (MATRA_OF[V2.v] || '');
    if (j === u.length && !V2.inh) {
      return !!OPEN_SUFFIX[syl + nas] || V2.v === 'ઓ' || V2.v === 'ઔ';
    }
    if (!nas && j + 2 === u.length && u[j].t === 'C' && u[j + 1].t === 'V' && drop[j + 1]) {
      return !!CLOSED_SUFFIX[syl + u[j].c];
    }
    return false;
  }

  // Pairs around a medial schwa that must not be brought together (they would change how the word reads or
  // make its Roman spelling fold to a different search key).
  function medialPairOk(c1, c2, v2) {
    if (c1.nukta || c2.nukta) { return false; }
    var a = KEY_C[c1.c];
    var b = KEY_C[c2.c];
    if (b === 'y' || b === 'h') { return false; }       // k+h would read as kh, b+h as bh
    if (a === b || ASPIRATE[a] === b) { return false; }
    if (b === 'n' && (a === 'g' || a === 'j')) { return false; }
    if (b === 'r' && (v2.v === 'ઈ' || v2.v === 'ઊ')) { return false; }
    if (a === 'm' && LABIAL_OR_V[b]) { return false; }
    return true;
  }

  // final: nothing but a nasal sign follows in the word; nasal: an anusvara/candrabindu follows directly
  function hinglishVowel(v, final, mono, shortI, nasal) {
    switch (v) {
      case 'અ': return 'a';
      case 'આ': return final && !mono && !nasal ? 'a' : 'aa';
      case 'ઇ': return 'i';
      case 'ઈ': return final || shortI ? 'i' : 'ee';
      case 'ઉ': return 'u';
      case 'ઊ': return final || shortI ? 'u' : 'oo';
      case 'ઋ': case 'ૠ': return 'ri';
      case 'ઌ': case 'ૡ': return 'lri';
      case 'ઍ': case 'એ': return 'e';
      case 'ઐ': return 'ai';
      case 'ઑ': case 'ઓ': return 'o';
      case 'ઔ': return 'au';
    }
    return '';
  }

  function hinglishWord(u) {
    var drop = schwaDrops(u);
    var nV = 0;
    var i;
    for (i = 0; i < u.length; i++) {
      if (isVowelUnit(u[i])) { nV++; }
    }
    // શ્રી is "shri" wherever it stands (શ્રીનાથજી → shrinaathji, not shreenaathji).
    var shortI = {};
    for (i = 0; i + 2 < u.length; i++) {
      if (u[i].t === 'C' && u[i].c === 'શ' && u[i].vir && u[i + 1].t === 'C' && u[i + 1].c === 'ર' &&
          u[i + 2].t === 'V' && u[i + 2].v === 'ઈ' && !u[i + 2].ind) {
        shortI[i + 2] = true;
      }
    }
    var out = [];
    for (i = 0; i < u.length; i++) {
      var x = u[i];
      var prev = u[i - 1];
      var next = u[i + 1];
      var o = '';
      if (x.t === 'C') {
        if (x.c === 'જ' && x.vir && next && next.t === 'C' && next.c === 'ઞ') {
          o = 'g';                                                  // જ્ઞ → gy
        } else if (x.c === 'ઞ' && prev && prev.t === 'C' && prev.c === 'જ') {
          o = 'y';
        } else if (x.nukta && R_NUKTA[x.c]) {
          o = R_NUKTA[x.c];
        } else if (x.c === 'વ' && prev && prev.t === 'C' && prev.c !== 'ર' && prev.c !== 'હ' &&
                   !((prev.c === 'દ' || prev.c === 'ત') && i > 1)) {
          // સ્વામી → swaami, દ્વાર → dwaar, ઈશ્વર → eeshwar; but medial દ્વ / ત્વ stay v: તત્ત્વ → tattva,
          // શ્રીમદ્વલ્લભ → shrimadvallabh
          o = 'w';
        } else if (x.vir && next && next.t === 'C' && next.c === x.c && UNASPIRATED[x.c]) {
          o = UNASPIRATED[x.c];                                     // ઠ્ઠ → tth (વિઠ્ઠલ → vitthal), ધ્ધ → ddh
        } else {
          o = R_CONS[x.c] || '';
        }
      } else if (x.t === 'V') {
        if (!drop[i]) {
          // ī / ū before y or before another vowel are written short: આવીયા → aaviya, જાઈએ → jaaie (not jaaeee)
          var beforeY = x.v === 'ઈ' && next && next.t === 'C' && next.c === 'ય';
          var beforeV = !!next && isVowelUnit(next);
          var afterV = x.ind && !!prev && isVowelUnit(prev);         // વધાઈના → vadhaaina, not vadhaaeena
          o = hinglishVowel(x.v, isFinalIn(u, i), nV === 1, !!shortI[i] || beforeY || beforeV || afterV,
            !!next && next.t === 'N');
          if ((x.v === 'ઋ' || x.v === 'ૠ') && !x.ind && prev && prev.c === 'ર') { o = 'i'; }   // શ્રૃંગાર → shringaar
        }
      } else if (x.t === 'N') {
        if (next && next.t === 'C') {
          // m before a labial (ambuj, kumbh, sompi) and in sam- before v (samvat); a nasalised vowel before v is
          // written n (paanv, kunvar, saanvari)
          o = ('પફબભમ'.indexOf(next.c) >= 0 || (next.c === 'વ' && prev && prev.t === 'V' && prev.inh)) ? 'm' : 'n';
        } else if (isFinalIn(u, i) && prev && prev.t === 'V') {
          o = (prev.v === 'અ' || (prev.v === 'ઓ' && i === 1)) ? 'm' : (prev.v === 'એ' || prev.v === 'ઍ') ? 'in' : 'n';
        } else {
          o = 'n';
        }
      } else if (x.t === 'H') {
        o = next && next.t === 'C' ? '' : 'h';
      } else if (x.t === 'A') {
        o = '\'';
      } else if (x.t === 'O') {
        o = 'om';
      }
      out.push({ o: o, s: x.s, e: x.e });
    }
    return out;
  }

  function iastWord(u) {
    var out = [];
    for (var i = 0; i < u.length; i++) {
      var x = u[i];
      var prev = u[i - 1];
      var o = '';
      if (x.t === 'C') {
        o = (x.nukta && I_NUKTA[x.c]) || I_CONS[x.c] || '';
      } else if (x.t === 'V') {
        o = I_VOW[x.v] || '';
        // a + independent i/u is written with a diaeresis so that it cannot be read as the diphthong ai/au
        if (x.ind && prev && prev.t === 'V' && prev.v === 'અ') {
          if (x.v === 'ઇ') { o = 'ï'; } else if (x.v === 'ઉ') { o = 'ü'; }
        }
      } else if (x.t === 'N') {
        o = x.c === 'ઁ' ? 'm̐' : 'ṃ';
      } else if (x.t === 'H') {
        o = 'ḥ';
      } else if (x.t === 'A') {
        o = '\'';
      } else if (x.t === 'O') {
        o = 'oṃ';
      }
      out.push({ o: o, s: x.s, e: x.e });
    }
    return out;
  }

  function romanOtherChar(ch) {
    var cp = ch.charCodeAt(0);
    if (cp >= GU_DIGIT_0 && cp <= GU_DIGIT_0 + 9) { return String.fromCharCode(48 + cp - GU_DIGIT_0); }
    if (cp >= 0x0966 && cp <= 0x096F) { return String.fromCharCode(48 + cp - 0x0966); }
    if (ch === '।') { return '|'; }
    if (ch === '॥') { return '||'; }
    if (ch === '૰' || ch === '॰') { return '.'; }
    if (cp === 0x200C || cp === 0x200D) { return ''; }
    return ch;
  }

  // Convert to Roman ('en' or 'iast'), returning the text and pieces {o, s, e, os, oe} that map output to source.
  // caps: add the Hinglish capitals (line and sentence starts); only for 'en'.
  function romanize(gu, mode, caps) {
    gu = str(gu);
    var segs = segment(gu);
    var pieces = [];
    var k;
    for (var si = 0; si < segs.length; si++) {
      var sg = segs[si];
      if (sg.w) {
        var ws = mode === 'en' ? hinglishWord(sg.w) : iastWord(sg.w);
        for (k = 0; k < ws.length; k++) { pieces.push(ws[k]); }
      } else {
        for (k = 0; k < sg.x.length; k++) {
          pieces.push({ o: romanOtherChar(sg.x[k]), s: sg.s + k, e: sg.s + k + 1 });
        }
      }
    }
    if (mode === 'en' && caps) {
      // capitalise the first letter of every line, and of every sentence in prose (after . ? ! and a space)
      var capNext = true;
      for (k = 0; k < pieces.length; k++) {
        var o = pieces[k].o;
        if (o === '\n' || o === '\r') { capNext = true; continue; }
        if (o === '.' || o === '?' || o === '!') {
          var j = k + 1;
          while (pieces[j] && /^[)\]"'”’]$/.test(pieces[j].o)) { j++; }    // "…છે.) તે" → "… chhe.) Te"
          if (pieces[j] && /^\s/.test(pieces[j].o)) { capNext = true; }
          continue;
        }
        if (!capNext) { continue; }
        var m = /[A-Za-z]/.exec(o);
        if (m) {
          pieces[k].o = o.slice(0, m.index) + o[m.index].toUpperCase() + o.slice(m.index + 1);
          capNext = false;
        }
      }
    }
    var text = '';
    for (k = 0; k < pieces.length; k++) {
      pieces[k].os = text.length;
      text += pieces[k].o;
      pieces[k].oe = text.length;
    }
    return { text: text, pieces: pieces };
  }

  // opts.capitalize (default true): false leaves every letter lower case, for text shown inside a sentence or a
  // fragment of a line (only the capitals change; the length and the matchRanges indices stay the same).
  function wantCaps(opts) {
    return !(opts && opts.capitalize === false);
  }

  function toRoman(gu, opts) {
    return romanize(gu, 'en', wantCaps(opts)).text;
  }

  function toIAST(gu) {
    return romanize(gu, 'iast', false).text;
  }

  function convert(gu, script, opts) {
    switch (script) {
      case 'gu': return str(gu);
      case 'hi': return toDevanagari(gu);
      case 'en': return toRoman(gu, opts);
      case 'iast': return toIAST(gu);
    }
    throw new Error('Translit.convert: unknown script "' + script + '" (expected gu, hi, en or iast)');
  }

  /* ------------------------------------------------------------------------------------------------------------
   * Script detection
   * ---------------------------------------------------------------------------------------------------------- */

  function isLatinLetterCode(cp) {
    return (cp >= 0x41 && cp <= 0x5A) || (cp >= 0x61 && cp <= 0x7A) ||
      (cp >= 0xC0 && cp <= 0x24F && cp !== 0xD7 && cp !== 0xF7) || (cp >= 0x1E00 && cp <= 0x1EFF);
  }

  function detectScript(text) {
    text = str(text);
    var gu = 0;
    var hi = 0;
    var en = 0;
    for (var i = 0; i < text.length; i++) {
      var cp = text.charCodeAt(i);
      if (cp >= 0x0A80 && cp <= 0x0AFF) {
        gu++;
      } else if (cp >= 0x0900 && cp <= 0x097F && cp !== 0x0964 && cp !== 0x0965) {
        hi++;
      } else if (isLatinLetterCode(cp)) {
        en++;
      }
    }
    if (gu === 0 && hi === 0) { return 'en'; }
    if (gu >= hi && gu >= en) { return 'gu'; }
    if (hi >= en) { return 'hi'; }
    return 'en';
  }

  /* ------------------------------------------------------------------------------------------------------------
   * Search keys
   *
   * Both sides, Indic text and Roman typing, are first read into one phoneme alphabet, then folded by the same
   * steps (fold()). Key alphabet: consonants k K g G c j J t T d D n p P b B m y r l v s h (capitals are the
   * aspirates; c is च and छ; typed z is J, ઝ), vowels a i u e o, R (vocalic r after a consonant), digits 0-9.
   * ---------------------------------------------------------------------------------------------------------- */

  // A key token: letter c, source span [s, e), and flags f that only the query patterns use (the key ignores them).
  var F_Z = 1;                        // typed "z" (Roman): keyed J (ઝ), and a query also accepts j (જ)
  var F_NAS = 2;                      // an anusvara or candrabindu (Indic ં ઁ, IAST ṃ m̐)
  var F_VIS = 4;                      // a visarga (Indic ઃ, IAST ḥ)
  var F_INH = 8;                      // the inherent vowel of an Indic consonant (not written, so not "typed")

  function tk(c, s, e, f) {
    var t = { c: c, s: s, e: e };
    if (f) { t.f = f; }
    return t;
  }

  function isKeyCons(c) {
    return c.length === 1 && KEY_CONSONANTS.indexOf(c) >= 0;
  }

  function isKeyVowel(c) {
    return c === 'a' || c === 'i' || c === 'u' || c === 'e' || c === 'o' || c === 'R';
  }

  var VOWEL_PAIRS = { ai: 'e', au: 'o', ei: 'e', ou: 'o', aa: 'a', ii: 'i', uu: 'u', ee: 'e', oo: 'o' };

  // info (optional) receives fv: whether the word ends in a written vowel (Roman "kaha", "nahi", Gujarati નહી,
  // કહા), not in a consonant ("kahan", "naam", નામ, whose inherent vowel is not written); and nv: the number of
  // vowels before the inherent a is dropped (about the number of syllables: nahin 2, sundar 2, naam 2).
  function fold(t, info) {
    var r;
    var i;
    var x;
    var p;
    // 1. ṛ: after a consonant it is the vowel R (कृपा k-R-p-a); elsewhere it is read r + i (ऋषि r-i-s-i)
    r = [];
    for (i = 0; i < t.length; i++) {
      x = t[i];
      if (x.c === VOCALIC_R) {
        if (r.length && r[r.length - 1].c === 'r') {
          // ર + ૃ (શ્રૃંગાર) is read "ri": after a consonant it is the same R as શૃ / shri, else plain r + i
          if (r.length > 1 && isKeyCons(r[r.length - 2].c)) {
            r[r.length - 1] = tk('R', r[r.length - 1].s, x.e);
          } else {
            r.push(tk('i', x.s, x.e));
          }
        } else if (r.length && isKeyCons(r[r.length - 1].c)) {
          r.push(tk('R', x.s, x.e));
        } else {
          r.push(tk('r', x.s, x.e));
          r.push(tk('i', x.s, x.e));
        }
      } else {
        r.push(x);
      }
    }
    t = r;
    // 2. visarga: silent before a consonant (दुःख = dukh), h elsewhere (प्रातः = pratah)
    r = [];
    for (i = 0; i < t.length; i++) {
      x = t[i];
      if (x.c === 'H') {
        if (t[i + 1] && isKeyCons(t[i + 1].c)) { continue; }
        r.push(tk('h', x.s, x.e, F_VIS));
      } else {
        r.push(x);
      }
    }
    t = r;
    // 3. a glide y between a vowel and i/e is not written by everyone: gayi = gai, gaye = gae, aayi = aai
    r = [];
    for (i = 0; i < t.length; i++) {
      x = t[i];
      if (x.c === 'y' && r.length && isKeyVowel(r[r.length - 1].c) && t[i + 1] &&
          (t[i + 1].c === 'i' || t[i + 1].c === 'e')) {
        continue;
      }
      r.push(x);
    }
    t = r;
    // 4. vowel sequences: ai = e, au = o (हे/है, ओर/और), ei = e (mein), ou = o, doubled vowels = one
    r = [];
    for (i = 0; i < t.length; i++) {
      x = t[i];
      p = r[r.length - 1];
      if (p && VOWEL_PAIRS[p.c + x.c]) {
        r[r.length - 1] = tk(VOWEL_PAIRS[p.c + x.c], p.s, Math.max(p.e, x.e));
        continue;
      }
      r.push(x);
    }
    t = r;
    // 5. ज्ञ: gy = gn = jn (+a or end of word) = dny = gny = jny
    r = [];
    for (i = 0; i < t.length; i++) {
      x = t[i];
      var n1 = t[i + 1];
      var n2 = t[i + 2];
      if ((x.c === 'g' || x.c === 'j' || x.c === 'd') && n1 && n1.c === 'n' && n2 && n2.c === 'y') {
        r.push(tk('g', x.s, x.e));
        r.push(tk('y', n1.s, n2.e));
        i += 2;
        continue;
      }
      if ((x.c === 'g' || x.c === 'j') && n1 && n1.c === 'n' && (!n2 || n2.c === 'a')) {
        r.push(tk('g', x.s, x.e));
        r.push(tk('y', n1.s, n1.e));
        i += 1;
        continue;
      }
      r.push(x);
    }
    t = r;
    // 6. vocalic r after a consonant: kri = kru = kr+consonant = kṛ (kripa, krupa, krpa); shri = sri = shree;
    //    and hra at the start of a word is hṛ (hraday = hriday = હૃદય: the book has no word in હ્ર)
    r = [];
    for (i = 0; i < t.length; i++) {
      x = t[i];
      if (x.c === 'r' && r.length && isKeyCons(r[r.length - 1].c) && t[i + 1]) {
        var nx = t[i + 1].c;
        if (nx === 'i' || nx === 'u' || (RULES.hra && nx === 'a' && r.length === 1 && r[0].c === 'h')) {
          r.push(tk('R', x.s, t[i + 1].e));
          i++;
          continue;
        }
        if (isKeyCons(nx)) {
          r.push(tk('R', x.s, x.e));
          continue;
        }
      }
      r.push(x);
    }
    t = r;
    // 7. m before a labial or v is the anusvara: sampoorn = sanpoorn = संपूर्ण, samvat = संवत
    for (i = 0; i + 1 < t.length; i++) {
      if (t[i].c === 'm' && LABIAL_OR_V[t[i + 1].c]) { t[i] = tk('n', t[i].s, t[i].e); }
    }
    // 8. geminates: ll = l (vallabh = valabh), ddh = dh, chchh = chh
    r = [];
    for (i = 0; i < t.length; i++) {
      x = t[i];
      p = r[r.length - 1];
      if (p && isKeyCons(p.c) && isKeyCons(x.c) && (p.c === x.c || ASPIRATE[p.c] === x.c)) {
        r[r.length - 1] = tk(x.c, p.s, x.e);
        continue;
      }
      r.push(x);
    }
    t = r;
    // 9. jay = jaya = jai = jai (जय, जै): the one word-specific fold
    r = [];
    for (i = 0; i < t.length; i++) {
      x = t[i];
      if (x.c === 'j' && t[i + 1] && t[i + 1].c === 'a' && t[i + 2] && t[i + 2].c === 'y') {
        var n3 = t[i + 3];
        var n4 = t[i + 4];
        if (!n3 || isKeyCons(n3.c)) {
          r.push(x);
          r.push(tk('e', t[i + 1].s, t[i + 2].e));
          i += 2;
          continue;
        }
        if (n3.c === 'a' && (!n4 || isKeyCons(n4.c))) {
          r.push(x);
          r.push(tk('e', t[i + 1].s, n3.e));
          i += 3;
          continue;
        }
      }
      r.push(x);
    }
    t = r;
    if (info) {
      x = t[t.length - 1];
      info.fv = !!x && isKeyVowel(x.c) && !(x.f & F_INH);
      info.nv = 0;
      for (i = 0; i < t.length; i++) {
        if (isKeyVowel(t[i].c)) { info.nv++; }
      }
    }
    // 10. a after a consonant is dropped unless a vowel or y follows: naam = nam, vallabh = vallabha,
    //     charan = charana, dharam = dharm, nirakh nayan = નિરખનયન
    r = [];
    for (i = 0; i < t.length; i++) {
      x = t[i];
      if (x.c === 'a' && i > 0 && isKeyCons(t[i - 1].c)) {
        var nn = t[i + 1];
        if (!nn || (isKeyCons(nn.c) && nn.c !== 'y')) { continue; }
      }
      r.push(x);
    }
    return r;
  }

  function indicKeyTokens(u) {
    var t = [];
    for (var i = 0; i < u.length; i++) {
      var x = u[i];
      var prev = u[i - 1];
      var next = u[i + 1];
      if (x.t === 'C') {
        if (x.c === 'જ' && x.vir && next && next.t === 'C' && next.c === 'ઞ') {
          t.push(tk('g', x.s, x.e));
        } else if (x.c === 'ઞ' && prev && prev.t === 'C' && prev.c === 'જ' && prev.vir) {
          t.push(tk('y', x.s, x.e));
        } else if (x.c === 'જ' && x.nukta) {
          t.push(tk('J', x.s, x.e));                  // જ઼ (ज़) is z, keyed like typed z: J
        } else if (KEY_C[x.c]) {
          t.push(tk(KEY_C[x.c], x.s, x.e));
        }
      } else if (x.t === 'V') {
        // ઐ and ઔ enter as a+i and a+u, exactly as Roman "ai" and "au" do, and are folded by the same steps
        if (x.v === 'ઐ') {
          t.push(tk('a', x.s, x.e));
          t.push(tk('i', x.s, x.e));
        } else if (x.v === 'ઔ') {
          t.push(tk('a', x.s, x.e));
          t.push(tk('u', x.s, x.e));
        } else if (KEY_V[x.v]) {
          t.push(tk(KEY_V[x.v], x.s, x.e, x.inh ? F_INH : 0));
        }
      } else if (x.t === 'N') {
        // a word-final anusvara after a is the Sanskrit m (હૃદયં = hridayam = હૃદયમ), and so is the one of the
        // word ઓં (= ૐ, "om"); elsewhere it is a nasal, n
        var finalM = prev && prev.t === 'V' && isFinalIn(u, i) && (prev.v === 'અ' || (prev.v === 'ઓ' && i === 1));
        t.push(tk(finalM ? 'm' : 'n', x.s, x.e, F_NAS));
      } else if (x.t === 'H') {
        t.push(tk('H', x.s, x.e));
      } else if (x.t === 'O') {
        t.push(tk('o', x.s, x.e));
        t.push(tk('m', x.s, x.e));
      }
    }
    return t;
  }

  // Latin letters with diacritics as they occur in IAST / ISO 15919 / casual typing.
  var LATIN_FOLD = {
    'ā': 'a', 'á': 'a', 'à': 'a', 'â': 'a', 'ä': 'a', 'ã': 'a', 'å': 'a', 'ă': 'a',
    'ī': 'i', 'í': 'i', 'ì': 'i', 'î': 'i', 'ï': 'i', 'ĭ': 'i',
    'ū': 'u', 'ú': 'u', 'ù': 'u', 'û': 'u', 'ü': 'u', 'ŭ': 'u',
    'ē': 'e', 'é': 'e', 'è': 'e', 'ê': 'e', 'ë': 'e', 'ĕ': 'e',
    'ō': 'o', 'ó': 'o', 'ò': 'o', 'ô': 'o', 'ö': 'o', 'ŏ': 'o',
    'ṛ': VOCALIC_R, 'ṝ': VOCALIC_R, 'ḷ': 'l', 'ḹ': 'l', 'ḻ': 'l',
    'ṃ': 'N', 'ṁ': 'N', 'ṅ': 'n', 'ñ': 'n', 'ṇ': 'n', 'ṉ': 'n',
    'ś': 'S', 'ṣ': 'S', 'š': 'S', 'ṡ': 'S', 'ç': 's',          // S: a sibilant that never starts the digraph "sh"
    'ṭ': 't', 'ḍ': 'd', 'ḏ': 'd', 'ṯ': 't', 'ḥ': 'H', 'ẖ': 'h',
    'ẏ': 'y', 'ġ': 'g', 'ḳ': 'k', 'ẓ': 'j', 'ż': 'j', 'ž': 'j'
  };
  var DIGRAPHS = {
    ch: 'c', kh: 'K', gh: 'G', jh: 'J', th: 'T', dh: 'D', ph: 'P', bh: 'B', sh: 's',
    aa: 'a', ee: 'i', ii: 'i', oo: 'u', uu: 'u'
  };
  // Upper-case letters are internal: H visarga (ḥ), S a sibilant that never starts "sh" (ś ṣ), N and M an IAST
  // anusvara read n or m (ṃ ṁ m̐).
  var SINGLES = {
    a: 'a', e: 'e', i: 'i', o: 'o', u: 'u', b: 'b', c: 'c', d: 'd', f: 'P', g: 'g', h: 'h', j: 'j', k: 'k',
    l: 'l', m: 'm', n: 'n', p: 'p', q: 'k', r: 'r', s: 's', t: 't', v: 'v', w: 'v', x: 'ks', y: 'y', z: 'J',
    H: 'H', S: 's', N: 'n', M: 'm'
  };
  SINGLES[VOCALIC_R] = VOCALIC_R;
  var SINGLE_FLAGS = { z: F_Z, N: F_NAS, M: F_NAS };

  // An IAST anusvara at s0[i] that ends the word right after a short a: Sanskrit -aṃ, read m (as in Gujarati);
  // likewise the word oṃ (ૐ).
  function finalAfterA(s0, i, from, to) {
    var j = i + 1;
    while (j < to && s0.charCodeAt(j) >= 0x0300 && s0.charCodeAt(j) <= 0x036F) { j++; }
    if (j < to || i - 1 < from) { return false; }
    var v = s0[i - 1];
    return v === 'a' || v === 'A' || (i - 1 === from && (v === 'o' || v === 'O'));
  }

  // One Latin word (letters, combining marks, inner apostrophes) → raw key tokens.
  function romanKeyTokens(s0, from, to) {
    var ns = '';
    var idx = [];
    var i;
    for (i = from; i < to; i++) {
      var ch = s0[i];
      var cp = s0.charCodeAt(i);
      if (cp >= 0x0300 && cp <= 0x036F) {               // a combining mark left over after NFC
        var last = ns[ns.length - 1];
        if (last === 'r' && (cp === 0x0325 || cp === 0x0323)) {
          ns = ns.slice(0, -1) + VOCALIC_R;
        } else if (last === 'm' && (cp === 0x0310 || cp === 0x0307 || cp === 0x0323)) {
          ns = ns.slice(0, -1) + (finalAfterA(s0, i - 1, from, to) ? 'M' : 'N');
        } else if (last === 'h' && cp === 0x0323) {
          ns = ns.slice(0, -1) + 'H';
        }
        continue;
      }
      var lc = ch === 'H' ? 'h' : ch.toLowerCase();
      if (lc === 'ñ' && ns[ns.length - 1] === 'j') {    // jñ → gy
        ns = ns.slice(0, -1) + 'g';
        ns += 'y';
        idx.push(i);
        continue;
      }
      var f = LATIN_FOLD[lc];
      if ((lc === 'ṃ' || lc === 'ṁ') && finalAfterA(s0, i, from, to)) { f = 'M'; }
      var m = f !== undefined ? f : lc;
      if (m.length === 1 && (SINGLES[m] !== undefined)) {
        ns += m;
        idx.push(i);
      }
    }
    var t = [];
    var n = ns.length;
    i = 0;
    while (i < n) {
      var L = 1;
      var out;
      if (ns.substr(i, 3) === 'chh') {
        out = 'c';
        L = 3;
      } else if (DIGRAPHS[ns.substr(i, 2)] !== undefined && i + 1 < n) {
        out = DIGRAPHS[ns.substr(i, 2)];
        L = 2;
      } else {
        out = SINGLES[ns[i]];
      }
      var s = idx[i];
      var e = i + L < n ? idx[i + L] : to;
      var fl = L === 1 ? SINGLE_FLAGS[ns[i]] : 0;
      for (var k = 0; k < out.length; k++) { t.push(tk(out[k], s, e, fl)); }
      i += L;
    }
    return t;
  }

  function isLatinWordChar(s0, i) {
    var cp = s0.charCodeAt(i);
    return isLatinLetterCode(cp) || (cp >= 0x0300 && cp <= 0x036F);
  }

  function isApostrophe(cp) {
    return cp === 0x27 || cp === 0x2019 || cp === 0x2BC;
  }

  function isGuLetter(cp) {
    var c = guClass(cp);
    return !!c && c !== 'D' && c !== 'Z';
  }

  function digitValue(cp) {
    if (cp >= 0x30 && cp <= 0x39) { return cp - 0x30; }
    if (cp >= GU_DIGIT_0 && cp <= GU_DIGIT_0 + 9) { return cp - GU_DIGIT_0; }
    if (cp >= 0x0966 && cp <= 0x096F) { return cp - 0x0966; }
    return -1;
  }

  // The words of a text (Gujarati and/or Latin; Devanagari must already be converted to Gujarati), each with its
  // folded key tokens: [{t: tokens, roman: typed in Latin letters, fv, nv: see fold(), s, e: source span}]. A word
  // is a run of Gujarati letters or of Latin letters, either with inner apostrophes (the print's elision mark:
  // વા’લો, ‘મ’ધુર; IAST vā’lo; avagraha so'ham), or a run of digits; everything else separates words. Words whose
  // key is empty are left out.
  function keyWordList(s0) {
    var words = [];
    var n = s0.length;
    var i = 0;
    var j;
    var t;
    var info;
    while (i < n) {
      var cp = s0.charCodeAt(i);
      var cls = guClass(cp);
      info = { fv: false, nv: 0 };
      if (cls && cls !== 'D' && cls !== 'Z') {
        j = i + 1;
        while (j < n) {
          var c2 = guClass(s0.charCodeAt(j));
          if (!c2 || c2 === 'D') {
            if (!(isApostrophe(s0.charCodeAt(j)) && j + 1 < n && isGuLetter(s0.charCodeAt(j + 1)))) { break; }
          }
          j++;
        }
        t = fold(indicKeyTokens(parseWord(s0, i, j)), info);
        if (t.length) { words.push({ t: t, roman: false, fv: info.fv, nv: info.nv, s: i, e: j }); }
        i = j;
      } else if (digitValue(cp) >= 0) {
        t = [];
        for (j = i; j < n && digitValue(s0.charCodeAt(j)) >= 0; j++) {
          t.push(tk(String(digitValue(s0.charCodeAt(j))), j, j + 1));
        }
        words.push({ t: t, roman: false, fv: false, nv: 0, s: i, e: j });
        i = j;
      } else if (isLatinLetterCode(cp)) {
        j = i + 1;
        while (j < n && (isLatinWordChar(s0, j) ||
               (isApostrophe(s0.charCodeAt(j)) && j + 1 < n && isLatinLetterCode(s0.charCodeAt(j + 1))))) {
          j++;
        }
        t = fold(romanKeyTokens(s0, i, j), info);
        if (t.length) { words.push({ t: t, roman: true, fv: info.fv, nv: info.nv, s: i, e: j }); }
        i = j;
      } else {
        i++;
      }
    }
    return words;
  }

  // Key tokens of a whole text, all words run together.
  function keyTokens(s0) {
    var all = [];
    var words = keyWordList(s0);
    for (var w = 0; w < words.length; w++) {
      for (var k = 0; k < words[w].t.length; k++) { all.push(words[w].t[k]); }
    }
    return all;
  }

  function prepareQuery(text) {
    text = str(text);
    if (typeof text.normalize === 'function') { text = text.normalize('NFC'); }
    if (/[ऀ-ॣ०-ॿ]/.test(text)) { text = toGujarati(text); }
    return text;
  }

  function searchKey(text) {
    var t = keyTokens(prepareQuery(text));
    var out = '';
    for (var i = 0; i < t.length; i++) { out += t[i].c; }
    return out;
  }

  /* ------------------------------------------------------------------------------------------------------------
   * Word keys
   * ---------------------------------------------------------------------------------------------------------- */

  // The R of a word-initial શ્રી, as printed or typed: ર + ી / િ, or r + i / ii / ee / ī. Not ૃ and not ru, which
  // give the same key sR in શૃંગાર, સૃષ્ટિ and શ્રુતિ.
  var SHRI_R = /^(?:ર[ીિ]|r(?:i+|ee|ī|í|ì|î|ï))$/;
  // In Roman the same letters can spell શૃ / સૃ: Hinglish writes શ્રી "shri" but સૃ "sri" (srishti, srijat), and
  // શૃં "shrin" (shringaar). A Roman word is split only after sh / ś / ṣ + R, and not before an anusvara as Hinglish
  // writes it (n before a consonant, m before a labial or v).
  var ROMAN_SH = /^(?:sh|ś|ṣ)$/;
  var NASAL_CLUSTER = /^(?:n[^aeiouāīūṛyrw]|m[pbmvw]|[ṅñṃṁ])/;

  // The key words of a text, in order: [{t: folded tokens, roman: typed in Latin letters, fv, nv}]. A શ્રી joined
  // to the word after it (શ્રીવલ્લભ, શ્રીવિઠ્ઠલ, typed "shrivallabh") is a word of its own, so that the name after
  // it starts a word.
  function keyWords(s0) {
    var words = keyWordList(s0);
    var out = [];
    for (var w = 0; w < words.length; w++) {
      var x = words[w];
      var t = x.t;
      if (t.length > 2 && t[0].c === 's' && t[1].c === 'R' && SHRI_R.test(s0.slice(t[1].s, t[1].e).toLowerCase()) &&
          (!x.roman || (ROMAN_SH.test(s0.slice(t[0].s, t[0].e).toLowerCase()) &&
                        !NASAL_CLUSTER.test(s0.slice(t[1].e, x.e).toLowerCase())))) {
        out.push({ t: t.slice(0, 2), roman: x.roman, fv: false, nv: 1 });
        out.push({ t: t.slice(2), roman: x.roman, fv: x.fv, nv: x.nv - 1 });
      } else {
        out.push(x);
      }
    }
    return out;
  }

  function tokensKey(t) {
    var k = '';
    for (var i = 0; i < t.length; i++) { k += t[i].c; }
    return k;
  }

  // A text's word keys separated by single spaces (key), with the token behind every character of key (tok: an
  // index into toks, -1 for a space).
  function keyMap(s0) {
    var words = keyWords(s0);
    var key = '';
    var tok = [];
    var toks = [];
    for (var w = 0; w < words.length; w++) {
      if (w > 0) {
        key += ' ';
        tok.push(-1);
      }
      for (var k = 0; k < words[w].t.length; k++) {
        key += words[w].t[k].c;
        tok.push(toks.length);
        toks.push(words[w].t[k]);
      }
    }
    return { key: key, tok: tok, toks: toks };
  }

  function wordKeys(text) {
    return keyMap(prepareQuery(text)).key;
  }

  /* ------------------------------------------------------------------------------------------------------------
   * Queries and the matching rule (lib/TRANSLIT.md, "Search")
   * ---------------------------------------------------------------------------------------------------------- */

  // Typing habits a query accepts beyond its key. Each was measured on every line of the book (lib/TRANSLIT.md,
  // "What a query accepts", re-run with lib/search-measure.js); habits that also merge different printed words are
  // accepted in the loose pass only, and those that cost more than they find are switched off.
  var RULES = {
    hra: true,          // key: hra at the start of a word = hṛ (hraday = હૃદય)
    tailN: true,        // a query word ending in a written vowel may be printed with ં after it (nahi = નહીં)
    tailH: false,       // … or with ઃ after it (prata = પ્રાતઃ): off, 6 hits against 75 false ones (de = દેહ)
    optFinal: true,     // the final ં / ઃ of an Indic (or IAST) query word may be missing in the print (नहीं = નહી)
    mn: true,           // Roman m before a consonant may be an anusvara (samsar = સંસાર)
    er: true,           // Roman -er at the end of a longer word may be -ar (sunder = સુંદર)
    finalAsp: false,    // strict: a final unaspirated stop may be the aspirate (vallab): off, sab = સભા, pad = પઢ
    looseAsp: true,     // loose: any Roman unaspirated stop may be the aspirate (vallab = વલ્લભ, dukh = દુઃખ)
    looseRa: true,      // loose: Roman r + a after a consonant may be ṛ (krapa = કૃપા)
    looseZ: true,       // loose: z (keyed J, ઝ) also finds j (જ: zai = જય)
    looseFinalN: true,  // loose: Roman -in / -un / -en / -on ending a longer word may lack the ં (nahin = નહી)
    looseD: false,      // loose: Roman d may be ળ (gokud = ગોકુળ): off, pad = પલ, sada = સાલ
    // IAST typed without its marks: ṃ becomes m, ḥ becomes h
    looseFinalM: true   // loose: IAST typed without its marks, a Roman m ending a word may be a final ં or ઁ
                        // (paum = pāuṃ = પાઉં, nahim = nahīṃ = નહીં, jaham = jahāṃ = જહાં)
  };

  // The letters a query letter may match in a line key: the letter itself or a character class.
  function letterClass(w, i, loose) {
    var t = w.t;
    var c = t[i].c;
    var n = t.length;
    if (!w.roman) { return c; }
    var set = c;
    if (loose && RULES.looseZ && (t[i].f & F_Z)) { set += 'j'; }
    if (RULES.mn && c === 'm' && i > 0 && t[i + 1] && isKeyCons(t[i + 1].c)) { set += 'n'; }
    if (ASPIRATE[c] && ((loose && RULES.looseAsp) || (RULES.finalAsp && i === n - 1 && n > 1))) {
      set += ASPIRATE[c];
    }
    if (loose && RULES.looseRa && c === 'r' && i > 0 && isKeyCons(t[i - 1].c)) { set += 'R'; }
    if (loose && RULES.looseD && c === 'd' && i > 0) { set += 'l'; }
    if (loose && RULES.looseFinalM && c === 'm' && i === n - 1 && i > 0 && !(t[i].f & F_NAS)) { set += 'n'; }
    return set.length > 1 ? '[' + set + ']' : set;
  }

  // The letters of a line key that fold step 8 would have merged into the letters of cls: the same letter, and
  // the unaspirated partner of an aspirate (d + dh = dh).
  function collapseClass(cls) {
    var set = cls.replace(/[\[\]]/g, '');
    for (var u in ASPIRATE) {
      if (set.indexOf(ASPIRATE[u]) >= 0 && set.indexOf(u) < 0) { set += u; }
    }
    return set.length > 1 ? '[' + set + ']' : set;
  }

  // The regular expression (source) of one query word over line keys: its letters with an optional single space
  // between any two of them (a word typed joined finds words printed apart, and the reverse), the letter classes
  // of letterClass, and the optional pieces of RULES. Two allowances undo what folding a joined word does at a
  // word join: an a kept before a vowel or y (krishnaekadashi, ramayash) may be a word break instead (કૃષ્ણ
  // એકાદશી, રામ યશ), and a consonant may follow its own double across a break (aajjagat = આજ જગત, vallabhbhavan
  // = વલ્લભ ભવન), because a doubled consonant typed in one word collapses into one.
  function wordPattern(w, loose) {
    var t = w.t;
    var n = t.length;
    var last = t[n - 1];
    var out = '';
    var glue = false;
    // the query's own final anusvara or visarga may be missing in the line (the print has both નહી and નહીં);
    // in the loose pass, so may a Roman final n after i, u, e, o in a word of two syllables or more
    var optLast = n > 1 && ((RULES.optFinal && !!(last.f & (F_NAS | F_VIS))) ||
      (loose && RULES.looseFinalN && w.roman && last.c === 'n' && 'iueo'.indexOf(t[n - 2].c) >= 0 && w.nv > 1));
    for (var i = 0; i < n; i++) {
      var c = t[i].c;
      var next = t[i + 1];
      if (c === 'a' && i > 0 && isKeyCons(t[i - 1].c) && next && (next.c === 'y' || isKeyVowel(next.c))) {
        out += '(?: ?a ?| )';
        glue = false;
        continue;
      }
      var cls = letterClass(w, i, loose);
      if (i === n - 1 && optLast) {
        // present (in the same printed word), or absent at the end of the printed word: नहीं finds નહીં and
        // નહી, but no word that merely starts with નહી
        out += '(?:' + cls + '|(?= |$))';
      } else if (RULES.er && w.roman && c === 'e' && i === n - 2 && t[n - 1].c === 'r' && i > 0 &&
                 isKeyCons(t[i - 1].c) && w.nv > 1) {
        out += '(?:' + (glue ? ' ?' : '') + 'e)?';     // sunder: -er typed for -ar
      } else if (glue && isKeyCons(c)) {
        out += '(?: |' + collapseClass(cls) + ' ?){0,1}?' + cls;   // lazy: never take the next word's letter
      } else {
        out += (glue ? ' ?' : '') + cls;
      }
      glue = true;
    }
    // a word typed ending in a vowel may be printed with an anusvara after it (nahi = નહીં, kaha = કહાં); the n
    // belongs to the same printed word
    var tail = w.fv && !optLast ? (RULES.tailN ? 'n' : '') + (RULES.tailH ? 'h' : '') : '';
    if (tail) { out += (tail.length > 1 ? '[' + tail + ']' : tail) + '?'; }
    return out;
  }

  // What may stand between two query words in the line: a word break or nothing; after a word ending in a
  // consonant, before one starting with a vowel or y, also the a that a joined print keeps there (કૃષ્ણ એકાદશી =
  // કૃષ્ણએકાદશી, રામ યશ = રામયશ).
  function joinPattern(a, b) {
    var b0 = b.t[0].c;
    return isKeyCons(a.t[a.t.length - 1].c) && (b0 === 'y' || isKeyVowel(b0)) ? '(?: ?a)? ?' : ' ?';
  }

  function compilePatterns(words, loose) {
    var each = [];
    var phrase = '';
    for (var i = 0; i < words.length; i++) {
      var p = wordPattern(words[i], loose);
      each.push(new RegExp('(?:^| )(?:' + p + ')', 'g'));
      phrase += (i > 0 ? joinPattern(words[i - 1], words[i]) : '') + p;
    }
    return {
      any: new RegExp(phrase, 'g'),                       // the query anywhere, also inside a word
      start: new RegExp('(?:^| )(?:' + phrase + ')', 'g'), // the query starting at a word start
      each: each,                                         // each query word starting at a word start
      loose: loose
    };
  }

  // A query typed as a pada number: digits in any of the three scripts, optionally after pad / pada / પદ / पद or
  // #, optionally with a sub-number (32a, 32 (a), ૩૨ (અ), ३२ ब). Returns the pada id form ("32a") or null.
  var NUMBER_RE = new RegExp('^\\s*(?:pada?|પદ|पद)?[\\s.:#-]*([0-9૦-૯०-९]+)\\s*' +
    '(?:\\(\\s*([abAB]|અ|બ|अ|ब)\\s*\\)|([abAB]|અ|બ|अ|ब))?\\s*[.।॥]*\\s*$', 'i');

  function numberOf(text) {
    var m = NUMBER_RE.exec(text);
    if (!m) { return null; }
    var d = '';
    for (var i = 0; i < m[1].length; i++) { d += String(digitValue(m[1].charCodeAt(i))); }
    d = d.replace(/^0+(?=\d)/, '');
    var sub = (m[2] || m[3] || '').toLowerCase();
    if (sub === 'અ' || sub === 'अ') { sub = 'a'; }
    if (sub === 'બ' || sub === 'ब') { sub = 'b'; }
    return d + sub;
  }

  function parseQuery(text) {
    var raw = str(text);
    var words = keyWords(prepareQuery(raw));
    var keys = [];
    for (var i = 0; i < words.length; i++) { keys.push(tokensKey(words[i].t)); }
    return {
      text: raw,
      key: keys.join(''),               // === searchKey(text)
      words: keys,                      // === wordKeys(text).split(' ') (none for a query without letters)
      number: numberOf(raw),            // the pada id the query names, or null
      _w: words,
      _strict: null,
      _loose: null
    };
  }

  function asQuery(query) {
    if (query && typeof query === 'object' && query._w) { return query; }
    return parseQuery(query);
  }

  function patternsOf(q, loose) {
    if (loose) {
      if (!q._loose) { q._loose = compilePatterns(q._w, true); }
      return q._loose;
    }
    if (!q._strict) { q._strict = compilePatterns(q._w, false); }
    return q._strict;
  }

  // Non-overlapping matches of re (global) in L, from position from on: [[start, end], …]. A leading space (of the
  // (?:^| ) of a word-start pattern) is not part of the match.
  function scan(re, L, from, max) {
    var out = [];
    var m;
    re.lastIndex = from || 0;
    while ((m = re.exec(L)) !== null) {
      var s = m.index;
      var e = s + m[0].length;
      if (e === s) {
        re.lastIndex++;
        continue;
      }
      if (L.charCodeAt(s) === 32) { s++; }
      out.push([s, e]);
      if (max && out.length >= max) { break; }
    }
    re.lastIndex = 0;
    return out;
  }

  function editDistance(a, b) {
    var prev = [];
    var cur;
    var i;
    var j;
    for (j = 0; j <= b.length; j++) { prev.push(j); }
    for (i = 1; i <= a.length; i++) {
      cur = [i];
      for (j = 1; j <= b.length; j++) {
        cur.push(Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
      }
      prev = cur;
    }
    return prev[b.length];
  }

  function isWordEnd(L, e) {
    return e === L.length || L.charCodeAt(e) === 32;
  }

  // The best of several spans of one tier: a whole word first, then the smaller distance, then the leftmost.
  function bestSpan(L, q, spans, tier, mask, loose) {
    var best = null;
    for (var i = 0; i < spans.length; i++) {
      var s = spans[i][0];
      var e = spans[i][1];
      var whole = tier === 1 && isWordEnd(L, e);
      var dist = editDistance(q.key, L.slice(s, e).replace(/ /g, ''));
      if (!best || (whole && !best.whole) || (whole === best.whole && dist < best.dist)) {
        best = { tier: tier, start: s, end: e, whole: whole, dist: dist, mask: mask, loose: loose };
      }
    }
    return best;
  }

  // One pass (strict or loose) of the matching rule over a line key. Tiers: 1 the query (all its words, one after
  // the other) starting at a word start; 2 every query word at a word start, in order, with other words between;
  // 3 the query starting inside a word; 4 some query words at word starts (mask: which; bit i for query word i, the
  // first 30 words; dist 0).
  function matchPass(L, q, P) {
    var n = q._w.length;
    var all = (1 << Math.min(n, 30)) - 1;
    // the query anywhere is the superset of tiers 1 and 3: one test rejects most lines
    P.any.lastIndex = 0;
    var anywhere = P.any.test(L);
    P.any.lastIndex = 0;
    if (anywhere) {
      var hits = scan(P.start, L);
      if (hits.length) { return bestSpan(L, q, hits, 1, all, P.loose); }
    }
    if (n === 1) { return anywhere ? bestSpan(L, q, scan(P.any, L), 3, 1, P.loose) : null; }
    // each query word at a word start: in order (greedy from the left), and which words occur at all
    var mask = 0;
    var inOrder = true;
    var from = 0;
    var start = -1;
    var found = '';
    for (var i = 0; i < n; i++) {
      var h = scan(P.each[i], L, inOrder ? from : 0, 1);
      if (inOrder) {
        if (h.length) {
          if (i === 0) { start = h[0][0]; }
          from = h[0][1];
          found += L.slice(h[0][0], from).replace(/ /g, '');
        } else {
          inOrder = false;
          if (from > 0) { h = scan(P.each[i], L, 0, 1); }
        }
      }
      if (h.length && i < 30) { mask |= 1 << i; }
    }
    if (inOrder) {
      return { tier: 2, start: start, end: from, whole: false, dist: editDistance(q.key, found), mask: all,
        loose: P.loose };
    }
    if (anywhere) { return bestSpan(L, q, scan(P.any, L), 3, mask, P.loose); }
    if (mask) { return { tier: 4, start: -1, end: -1, whole: false, dist: 0, mask: mask, loose: P.loose }; }
    return null;
  }

  // The match matchKey reports, with the patterns that produced it (matchRanges highlights with the same ones).
  function bestMatch(L, q, opts) {
    if (!q._w.length || !L) { return null; }
    var P = patternsOf(q, false);
    var r = matchPass(L, q, P);
    if (opts && opts.loose && (!r || r.tier === 4)) {
      var P2 = patternsOf(q, true);
      var r2 = matchPass(L, q, P2);
      if (r2 && r2.tier < 4) {
        r = r2;
        P = P2;
      }
    }
    return r ? { r: r, P: P } : null;
  }

  function matchKey(lineKey, query, opts) {
    var b = bestMatch(str(lineKey), asQuery(query), opts);
    return b ? b.r : null;
  }

  /* ------------------------------------------------------------------------------------------------------------
   * Highlight ranges
   * ---------------------------------------------------------------------------------------------------------- */

  // Widen a source range to whole aksharas: a highlight must never split a consonant from its vowel sign or a
  // conjunct from its parts, or the browser cannot shape the letters.
  function wholeAksharas(s0, s, e) {
    var n = s0.length;
    while (s > 0 && (isGuMark(s0.charCodeAt(s)) ||
           (s0.charCodeAt(s - 1) === VIRAMA && guClass(s0.charCodeAt(s)) === 'C'))) {
      s--;
    }
    while (e < n && (isGuMark(s0.charCodeAt(e)) ||
           (s0.charCodeAt(e - 1) === VIRAMA && guClass(s0.charCodeAt(e)) === 'C'))) {
      e++;
    }
    return [s, e];
  }

  function mergeRanges(rs) {
    rs.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    var out = [];
    for (var i = 0; i < rs.length; i++) {
      var last = out[out.length - 1];
      if (last && rs[i][0] < last[1]) {
        if (rs[i][1] > last[1]) { last[1] = rs[i][1]; }
      } else if (rs[i][1] > rs[i][0]) {
        out.push([rs[i][0], rs[i][1]]);
      }
    }
    return out;
  }

  // Key spans → source ranges widened to whole aksharas.
  function sourceRanges(gu, km, spans, out) {
    for (var i = 0; i < spans.length; i++) {
      var S = -1;
      var E = -1;
      for (var k = spans[i][0]; k < spans[i][1]; k++) {
        var ti = km.tok[k];
        if (ti < 0) { continue; }
        var x = km.toks[ti];
        if (S < 0 || x.s < S) { S = x.s; }
        if (x.e > E) { E = x.e; }
      }
      if (S >= 0) { out.push(wholeAksharas(gu, S, E)); }
    }
  }

  function matchRanges(gu, query, script, opts) {
    gu = str(gu);
    script = script || 'gu';
    if (script !== 'gu' && script !== 'hi' && script !== 'en' && script !== 'iast') {
      throw new Error('Translit.matchRanges: unknown script "' + script + '"');
    }
    var q = asQuery(query);
    var km = keyMap(gu);
    var b = bestMatch(km.key, q, opts);
    if (!b) { return []; }
    // highlight every occurrence of the kind that gave the line its tier
    var src = [];
    var i;
    if (b.r.tier === 1) {
      sourceRanges(gu, km, scan(b.P.start, km.key), src);
    } else if (b.r.tier === 3) {
      sourceRanges(gu, km, scan(b.P.any, km.key), src);
    } else {
      for (i = 0; i < b.P.each.length; i++) { sourceRanges(gu, km, scan(b.P.each[i], km.key), src); }
    }
    if (!src.length) { return []; }
    if (script === 'gu' || script === 'hi') {         // Devanagari has the same code unit indices
      return mergeRanges(src);
    }
    var out = [];
    var pieces = romanize(gu, script, false).pieces;
    for (i = 0; i < src.length; i++) {
      var S = src[i][0];
      var E = src[i][1];
      var lo = -1;
      var hi = -1;
      for (var k = 0; k < pieces.length; k++) {
        var p = pieces[k];
        if (p.o === '' || p.s >= E || p.e <= S) { continue; }
        if (lo < 0 || p.os < lo) { lo = p.os; }
        if (p.oe > hi) { hi = p.oe; }
      }
      if (lo >= 0) { out.push([lo, hi]); }
    }
    return mergeRanges(out);
  }

  return {
    version: '1.1.0',
    scripts: ['gu', 'hi', 'en', 'iast'],
    toDevanagari: toDevanagari,
    toGujarati: toGujarati,
    toRoman: toRoman,
    toIAST: toIAST,
    convert: convert,
    detectScript: detectScript,
    searchKey: searchKey,
    wordKeys: wordKeys,
    parseQuery: parseQuery,
    matchKey: matchKey,
    matchRanges: matchRanges
  };
}));

/*
 * card.js: the share-image card (research/APP_RESEARCH.md §4). Global YMCard. ES2017.
 *
 *   YMCard.make(spec) → Promise<{cards: [{canvas, width, height, size, rows}], size, split}>
 *     rows: every text drawn, {text, x, w, y (baseline), size, weight, font}, body rows also k (their block kind)
 *
 *   spec = {
 *     script: 'gu' | 'hi' | 'en' | 'ia',   the script of the text (chooses the bundled font; en Hinglish, ia IAST)
 *     style: 'pothi' | 'maroon' | 'plain',
 *     label, heading, title: strings (already in the script; '' for none)
 *     blocks: [{k: 'v'|'c'|'p'|'n', lines: [{t, ind}]}]   the pada's text in the script
 *     footer: string (book title · pada number), counter: function (i, n) → "1 / 3"
 *   }
 *
 * The card is 1080 px wide and 1350–1920 px tall. Text is wrapped by measurement with the reader's hanging
 * indent (a continuation row hangs deeper than an indented line starts); the daṇḍa and verse number stay with the
 * word before them. Long padas: the body size steps down from 50 px (Gujarati, Devanagari; 44 px Hinglish and IAST) to
 * 46 px (40 px) to fit one card; a pada that still does not fit is split, at stanza boundaries where possible,
 * into numbered cards of at most 1920 px drawn at 48 px (42 px), top-aligned, a centred line kept with the block
 * after it. Ornaments are paths; nothing is drawn from an
 * image, so the canvas is never tainted (exports work from file:// too).
 */
(function (root) {
  'use strict';

  var W = 1080;
  var H_MIN = 1350;
  var H_MAX = 1920;
  var MARGIN = 104;
  var FAMILY = {
    gu: '"YM Gujarati", "YM Latin"',
    hi: '"YM Devanagari", "YM Latin"',
    en: '"YM Latin", "YM Gujarati", "YM Devanagari"',
    ia: '"YM Latin", "YM Gujarati", "YM Devanagari"'
  };
  var SIZES = {
    gu: { base: 50, min: 46, split: 48, head: 40, label: 30, foot: 28 },
    hi: { base: 50, min: 46, split: 48, head: 40, label: 30, foot: 28 },
    en: { base: 44, min: 40, split: 42, head: 38, label: 28, foot: 27 },
    // IAST: the same Latin font and, on average, the same number of letters per line as Hinglish (53 for both); its
    // marks lie inside the font's ascender and descender, so the 1.55 em step leaves them clear of the next row
    ia: { base: 44, min: 40, split: 42, head: 38, label: 28, foot: 27 }
  };
  var STEP = 1.55;          // baseline step in em (research §4.2)
  var STANZA_GAP = 0.6;     // extra space between stanzas, em
  var IND = 1.0;            // indented line start, em
  var HANG = 2.0;           // continuation rows of a wrapped line, em

  var LOTUS = [
    'M32 3c6 8 7 19 0 30c-7-11-6-22 0-30z',
    'M32 33c-3-9-9-16-17-19c1 9 7 16 17 19z',
    'M32 33c3-9 9-16 17-19c-1 9-7 16-17 19z',
    'M32 33c-8-3-17-4-26-1c7 4 17 5 26 1z',
    'M32 33c8-3 17-4 26-1c-7 4-17 5-26 1z'
  ];

  var STYLES = {
    pothi: {
      bg: '#fbf3e2', bg2: '#f3e6c9', ink: '#2a1a13', head: '#7a1e2c', label: '#9a6f22', gold: '#b0842c',
      frame: '#7a1e2c', foot: '#6d5646', muted: '#8a7462'
    },
    maroon: {
      bg: '#6a1826', bg2: '#4a0f1b', ink: '#f8ecd4', head: '#e6c27a', label: '#e6c27a', gold: '#d6b064',
      frame: '#d6b064', foot: '#ecd9b2', muted: '#d9bf8e'
    },
    plain: {
      bg: '#ffffff', bg2: '#ffffff', ink: '#1f1a17', head: '#7a1e2c', label: '#9a6f22', gold: '#b0842c',
      frame: '#7a1e2c', foot: '#5d4a3c', muted: '#7d6a5a'
    }
  };

  function font(script, weight, size) {
    return (weight || 400) + ' ' + size + 'px ' + FAMILY[script];
  }

  // Wait for every face the card uses; canvas never redraws when a font arrives later (research §4.3).
  function loadFonts(script, sample) {
    if (!document.fonts || !document.fonts.load) return Promise.resolve();
    var fams = { gu: ['YM Gujarati', 'YM Latin'], hi: ['YM Devanagari', 'YM Latin'], en: ['YM Latin'], ia: ['YM Latin'] }[script];
    var latin = script === 'en' || script === 'ia';
    var jobs = [];
    fams.forEach(function (f) {
      [400, 700].forEach(function (w) {
        // the Latin face is asked for with the card's own letters when the card is in Roman (IAST marks among them)
        var s = f === 'YM Latin' ? (latin && sample ? sample : 'Aa 1') : sample;
        jobs.push(document.fonts.load(w + ' 48px "' + f + '"', s).catch(function () { return null; }));
      });
    });
    return Promise.all(jobs);
  }

  function isMark(c) {
    var x = c.charCodeAt(0);
    return (x >= 0x0900 && x <= 0x0903) || (x >= 0x093a && x <= 0x094f) || (x >= 0x0951 && x <= 0x0957) ||
      (x >= 0x0962 && x <= 0x0963) || (x >= 0x0a81 && x <= 0x0a83) || (x >= 0x0abc && x <= 0x0acd && x !== 0x0abd) ||
      (x >= 0x0ae2 && x <= 0x0ae3) || x === 0x200c || x === 0x200d || (x >= 0x0300 && x <= 0x036f);
  }
  function isVirama(c) { return c === '्' || c === '્'; }

  // Break one over-long word into pieces that fit, never inside an akshara.
  function breakWord(ctx, word, width) {
    var out = [];
    var cur = '';
    for (var i = 0; i < word.length; i++) {
      var c = word.charAt(i);
      var canBreak = cur.length > 0 && !isMark(c) && !isVirama(cur.charAt(cur.length - 1));
      if (canBreak && ctx.measureText(cur + c).width > width) {
        out.push(cur);
        cur = c;
      } else {
        cur += c;
      }
    }
    if (cur) out.push(cur);
    return out;
  }

  // Collapse spaces, then glue a daṇḍa (or Roman |, ||) to the word before it with U+00A0. (Order matters: \s
  // matches U+00A0 too.)
  function glueText(text) {
    return String(text).replace(/[ \t\r\n]+/g, ' ').trim().replace(/ ([\u0964\u0965|])/g, '\u00a0$1');
  }

  // Rows of one source line: [{text, x, w}] with x relative to the block's left edge.
  function wrapLine(ctx, text, ind, size, width) {
    var glued = glueText(text);
    var words = glued ? glued.split(' ') : [];
    var rows = [];
    var x0 = ind ? IND * size : 0;
    var xh = HANG * size;
    var cur = '';
    var curX = x0;
    for (var i = 0; i < words.length; i++) {
      var w = words[i];
      var avail = width - curX;
      var trial = cur ? cur + ' ' + w : w;
      if (ctx.measureText(trial).width <= avail) {
        cur = trial;
        continue;
      }
      if (cur) {
        rows.push({ text: cur, x: curX });
        curX = xh;
        avail = width - curX;
      }
      if (ctx.measureText(w).width > avail) {
        var parts = breakWord(ctx, w, avail);
        for (var j = 0; j < parts.length - 1; j++) {
          rows.push({ text: parts[j], x: curX });
          curX = xh;
        }
        cur = parts[parts.length - 1];
      } else {
        cur = w;
      }
    }
    if (cur || !rows.length) rows.push({ text: cur, x: curX });
    rows.forEach(function (r, i) { r.w = ctx.measureText(r.text).width; r.cont = i > 0; });
    return rows;
  }

  // Lay the body out at one size: units (one per block) of rows with y offsets from the body top.
  function layoutBody(ctx, spec, size) {
    var width = W - 2 * MARGIN;
    ctx.font = font(spec.script, 400, size);
    var units = [];
    spec.blocks.forEach(function (b) {
      var rows = [];
      var kind = b.k;
      var sz = kind === 'n' ? Math.round(size * 0.8) : size;
      if (sz !== size) ctx.font = font(spec.script, 400, sz);
      b.lines.forEach(function (ln) {
        var r;
        if (kind === 'p') {
          r = wrapProse(ctx, ln.t, sz, width);
        } else if (kind === 'c' || kind === 'n') {
          r = wrapProse(ctx, ln.t, sz, width, true);
        } else {
          r = wrapLine(ctx, ln.t, ln.ind, sz, width);
        }
        r.forEach(function (row) { row.size = sz; row.center = kind === 'c'; rows.push(row); });
      });
      if (sz !== size) ctx.font = font(spec.script, 400, size);
      if (rows.length) units.push({ k: kind, rows: rows });
    });
    return units;
  }

  function wrapProse(ctx, text, size, width, centred) {
    var words = glueText(text).split(' ');
    var rows = [];
    var cur = '';
    var first = !centred;
    var indent = first ? 1.2 * size : 0;
    for (var i = 0; i < words.length; i++) {
      var w = words[i];
      var avail = width - (rows.length === 0 ? indent : 0);
      var trial = cur ? cur + ' ' + w : w;
      if (ctx.measureText(trial).width <= avail) { cur = trial; continue; }
      if (cur) rows.push(cur);
      if (ctx.measureText(w).width > width) {
        var parts = breakWord(ctx, w, width);
        for (var j = 0; j < parts.length - 1; j++) rows.push(parts[j]);
        cur = parts[parts.length - 1];
      } else {
        cur = w;
      }
    }
    if (cur || !rows.length) rows.push(cur);
    return rows.map(function (t, i) {
      return { text: t, x: (!centred && i === 0) ? indent : 0, w: ctx.measureText(t).width, cont: i > 0 };
    });
  }

  function unitHeight(u, size) {
    var h = 0;
    u.rows.forEach(function (r) { h += STEP * r.size; });
    return h;
  }

  // Header block: label, heading (wrapped, centred), title; returns {rows, height}.
  function layoutHeader(ctx, spec) {
    var s = SIZES[spec.script];
    var rows = [];
    var y = 0;
    var width = W - 2 * MARGIN;
    if (spec.label) {
      ctx.font = font(spec.script, 700, s.label);
      wrapProse(ctx, spec.label, s.label, width, true).forEach(function (r) {
        rows.push({ text: r.text, w: r.w, y: y + 1.05 * s.label, size: s.label, weight: 700, role: 'label' });
        y += STEP * s.label;
      });
      y += 6;
    }
    if (spec.heading) {
      ctx.font = font(spec.script, 700, s.head);
      wrapProse(ctx, spec.heading, s.head, width, true).forEach(function (r) {
        rows.push({ text: r.text, w: r.w, y: y + 1.05 * s.head, size: s.head, weight: 700, role: 'head' });
        y += STEP * s.head;
      });
    }
    if (spec.title) {
      ctx.font = font(spec.script, 400, s.label);
      wrapProse(ctx, spec.title, s.label, width, true).forEach(function (r) {
        rows.push({ text: r.text, w: r.w, y: y + 1.05 * s.label, size: s.label, weight: 400, role: 'title' });
        y += STEP * s.label;
      });
    }
    return { rows: rows, height: y };
  }

  var TOP = 96;              // top of the lotus
  var LOTUS_H = 58;
  var AFTER_LOTUS = 18;
  var AFTER_HEAD = 34;       // to the divider
  var DIVIDER = 30;          // divider height incl. space under it
  var FOOT = 190;            // footer band (divider, book title, counter) incl. bottom margin

  function plan(ctx, spec) {
    var s = SIZES[spec.script];
    var head = layoutHeader(ctx, spec);
    var bodyTop = TOP + LOTUS_H + AFTER_LOTUS + head.height + AFTER_HEAD + DIVIDER;
    var room = H_MAX - bodyTop - FOOT;
    var size;
    for (size = s.base; size >= s.min; size -= 2) {
      var units = layoutBody(ctx, spec, size);
      var h = bodyHeight(units, size);
      if (h <= room) return { head: head, bodyTop: bodyTop, cards: [{ units: units, h: h }], size: size, split: false };
    }
    // split into numbered cards at a comfortable size
    size = s.split;
    var all = layoutBody(ctx, spec, size);
    var cards = [];
    var cur = [];
    var curH = 0;
    var gap = STANZA_GAP * size;
    all.forEach(function (u) {
      var uh = unitHeight(u, size);
      var need = (cur.length ? gap : 0) + uh;
      if (curH + need <= room) { cur.push(u); curH += need; return; }
      // a card holding only centred lines (the credit or heading lines at the top of a pada) is not closed on its
      // own, nearly empty: the block that follows is cut across the cards instead (below)
      var onlyCentred = cur.length > 0 && cur.every(function (x) { return x.k === 'c'; });
      if (uh <= room && !onlyCentred) {
        // a centred line (a heading such as "- છંદ -") goes to the next card with the block it introduces
        var carry = [];
        while (cur.length > 1 && cur[cur.length - 1].k === 'c') carry.unshift(cur.pop());
        if (carry.length && bodyHeight(carry.concat([u]), size) > room) {
          cur = cur.concat(carry);
          carry = [];
        }
        if (cur.length) cards.push({ units: cur, h: bodyHeight(cur, size) });
        cur = carry.concat([u]);
        curH = bodyHeight(cur, size);
        return;
      }
      // a block taller than a card: cut it by rows, preferring a cut after a row that ends a line
      var rows = u.rows.slice();
      while (rows.length) {
        var avail = room - (cur.length ? curH + gap : 0);
        var take = [];
        var th = 0;
        while (rows.length && th + STEP * rows[0].size <= avail) { th += STEP * rows[0].size; take.push(rows.shift()); }
        if (!take.length) {
          if (cur.length) { cards.push({ units: cur, h: curH }); cur = []; curH = 0; continue; }
          take.push(rows.shift()); th = STEP * take[0].size;
        }
        // keep a hanging continuation row with its line when possible
        while (rows.length && take.length > 1 && rows[0].cont) { rows.unshift(take.pop()); th -= STEP * rows[0].size; }
        cur.push({ k: u.k, rows: take });
        curH += (cur.length > 1 ? gap : 0) + th;
        if (rows.length) { cards.push({ units: cur, h: curH }); cur = []; curH = 0; }
      }
    });
    if (cur.length) cards.push({ units: cur, h: curH });
    return { head: head, bodyTop: bodyTop, cards: cards, size: size, split: cards.length > 1 };
  }

  function bodyHeight(units, size) {
    var h = 0;
    units.forEach(function (u, i) { h += (i ? STANZA_GAP * size : 0) + unitHeight(u, size); });
    return h;
  }

  function drawLotus(ctx, cx, top, h, color) {
    var k = h / 40;
    ctx.save();
    ctx.translate(cx - 32 * k, top);
    ctx.scale(k, k);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.7;
    ctx.lineJoin = 'round';
    LOTUS.forEach(function (d) { ctx.stroke(new Path2D(d)); });
    ctx.beginPath();
    ctx.moveTo(14, 37);
    ctx.lineTo(50, 37);
    ctx.stroke();
    ctx.restore();
  }

  function drawDivider(ctx, cy, color, half) {
    var cx = W / 2;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 1.5;
    var g1 = ctx.createLinearGradient(cx - half, 0, cx - 16, 0);
    g1.addColorStop(0, 'rgba(0,0,0,0)');
    g1.addColorStop(1, color);
    ctx.strokeStyle = g1;
    ctx.beginPath(); ctx.moveTo(cx - half, cy); ctx.lineTo(cx - 18, cy); ctx.stroke();
    var g2 = ctx.createLinearGradient(cx + 16, 0, cx + half, 0);
    g2.addColorStop(0, color);
    g2.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.strokeStyle = g2;
    ctx.beginPath(); ctx.moveTo(cx + 18, cy); ctx.lineTo(cx + half, cy); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, cy - 8); ctx.lineTo(cx + 8, cy); ctx.lineTo(cx, cy + 8); ctx.lineTo(cx - 8, cy); ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawCorner(ctx, x, y, sx, sy, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(sx, sy);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(0, 34); ctx.lineTo(0, 0); ctx.lineTo(34, 0); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(12, 12); ctx.lineTo(19, 5); ctx.lineTo(26, 12); ctx.lineTo(19, 19); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(5, 19); ctx.lineTo(12, 12); ctx.lineTo(19, 19); ctx.lineTo(12, 26); ctx.closePath(); ctx.stroke();
    ctx.restore();
  }

  function drawFrame(ctx, st, style, H) {
    if (style === 'plain') {
      ctx.fillStyle = st.frame;
      ctx.fillRect(0, 0, W, 14);
      ctx.fillStyle = st.gold;
      ctx.fillRect(0, 14, W, 3);
      ctx.fillStyle = st.frame;
      ctx.fillRect(0, H - 10, W, 10);
      return;
    }
    var o = style === 'pothi' ? 34 : 36;
    var i = style === 'pothi' ? 50 : 50;
    ctx.save();
    ctx.strokeStyle = st.frame;
    ctx.lineWidth = style === 'pothi' ? 5 : 2.5;
    ctx.strokeRect(o, o, W - 2 * o, H - 2 * o);
    ctx.strokeStyle = st.gold;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(i, i, W - 2 * i, H - 2 * i);
    ctx.restore();
    var c = i + 10;
    drawCorner(ctx, c, c, 1, 1, st.gold);
    drawCorner(ctx, W - c, c, -1, 1, st.gold);
    drawCorner(ctx, c, H - c, 1, -1, st.gold);
    drawCorner(ctx, W - c, H - c, -1, -1, st.gold);
  }

  function drawCard(spec, pl, card, index, count, H) {
    var st = STYLES[spec.style] || STYLES.pothi;
    var canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    var ctx = canvas.getContext('2d');
    // background
    if (st.bg === st.bg2) {
      ctx.fillStyle = st.bg;
    } else {
      var g = ctx.createRadialGradient(W / 2, H * 0.35, 80, W / 2, H * 0.5, H * 0.85);
      g.addColorStop(0, st.bg);
      g.addColorStop(1, st.bg2);
      ctx.fillStyle = g;
    }
    ctx.fillRect(0, 0, W, H);
    drawFrame(ctx, st, spec.style, H);

    ctx.textBaseline = 'alphabetic';
    var placed = [];
    // header
    drawLotus(ctx, W / 2, TOP, LOTUS_H, st.gold);
    var hy = TOP + LOTUS_H + AFTER_LOTUS;
    // Centred text is placed by its measured width, left-aligned: Safari before 27 misplaces complex-shaped text
    // (Gujarati, Devanagari) drawn with textAlign 'center' (research/IOS_RESEARCH.md §2).
    ctx.textAlign = 'left';
    pl.head.rows.forEach(function (r) {
      ctx.font = font(spec.script, r.weight, r.size);
      ctx.fillStyle = r.role === 'head' ? st.head : (r.role === 'label' ? st.label : st.muted);
      var w = ctx.measureText(r.text).width;
      ctx.fillText(r.text, W / 2 - w / 2, hy + r.y);
      placed.push({ text: r.text, x: W / 2 - w / 2, w: w, y: hy + r.y, size: r.size, weight: r.weight, font: ctx.font });
    });
    var divY = hy + pl.head.height + AFTER_HEAD;
    drawDivider(ctx, divY, st.gold, 170);

    // body: centred as a block (rows left-aligned inside it), vertically centred in the room when short
    var size = pl.size;
    var room = H - pl.bodyTop - FOOT;
    // a single card is centred in its room; the cards of a split pada start at the top, like pages
    var top = pl.bodyTop + (count > 1 ? 0 : Math.max(0, Math.floor((room - card.h) / 2)));
    var maxW = 0;
    card.units.forEach(function (u) {
      u.rows.forEach(function (r) { if (!r.center && r.x + r.w > maxW) maxW = r.x + r.w; });
    });
    var left = Math.max(MARGIN, Math.round((W - maxW) / 2));
    if (card.units.some(function (u) { return u.k === 'p'; })) left = MARGIN;
    var y = top;
    ctx.fillStyle = st.ink;
    card.units.forEach(function (u, ui) {
      if (ui) y += STANZA_GAP * size;
      u.rows.forEach(function (r) {
        var baseline = y + 1.05 * r.size;
        y += STEP * r.size;
        ctx.font = font(spec.script, 400, r.size);
        ctx.fillStyle = u.k === 'c' ? st.head : (u.k === 'n' ? st.muted : st.ink);
        var x;
        if (r.center) {
          x = W / 2 - ctx.measureText(r.text).width / 2;
          ctx.fillText(r.text, x, baseline);
          placed.push({ text: r.text, x: x, w: r.w, y: baseline, size: r.size, weight: 400, font: ctx.font, k: u.k });
        } else {
          x = left + r.x;
          ctx.fillText(r.text, x, baseline);
          placed.push({ text: r.text, x: x, w: r.w, y: baseline, size: r.size, weight: 400, font: ctx.font, k: u.k });
        }
      });
    });

    // footer
    var fy = H - FOOT + 46;
    drawDivider(ctx, fy, st.gold, 120);
    var s = SIZES[spec.script];
    ctx.fillStyle = st.foot;
    ctx.font = font(spec.script, 700, s.foot);
    var foot = spec.footer || '';
    if (count > 1 && spec.counter) foot += '   ·   ' + spec.counter(index + 1, count);
    var fw = ctx.measureText(foot).width;
    if (fw > W - 2 * MARGIN) {
      ctx.font = font(spec.script, 700, Math.floor(s.foot * (W - 2 * MARGIN) / fw));
      fw = ctx.measureText(foot).width;
    }
    ctx.fillText(foot, W / 2 - fw / 2, fy + 62);
    placed.push({ text: foot, x: W / 2 - fw / 2, w: fw, y: fy + 62, size: s.foot, weight: 700, font: ctx.font });
    return { canvas: canvas, width: W, height: H, size: size, rows: placed };
  }

  function make(spec) {
    var sample = '';
    spec.blocks.forEach(function (b) { b.lines.forEach(function (l) { if (sample.length < 60) sample += l.t + ' '; }); });
    return loadFonts(spec.script, sample || spec.heading || 'ક').then(function () {
      var probe = document.createElement('canvas').getContext('2d');
      var pl = plan(probe, spec);
      var H = H_MIN;
      pl.cards.forEach(function (c) {
        var need = pl.bodyTop + c.h + FOOT;
        if (need > H) H = need;
      });
      H = Math.min(H_MAX, Math.ceil(H));
      var cards = pl.cards.map(function (c, i) { return drawCard(spec, pl, c, i, pl.cards.length, H); });
      return { cards: cards, size: pl.size, split: pl.split, width: W, height: H, margin: MARGIN };
    });
  }

  root.YMCard = { make: make, WIDTH: W, H_MIN: H_MIN, H_MAX: H_MAX, MARGIN: MARGIN, STYLES: Object.keys(STYLES) };
}(typeof self !== 'undefined' ? self : this));

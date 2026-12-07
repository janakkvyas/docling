'use strict';
// Builds the HTML of one edition from data/book.json, and the manifest that the text-layer test reads.
// Nothing here knows the content of the book: every string printed from the book comes from the data, and the
// editorial wording comes from editions.js.
//
// Anchors (each becomes a PDF named destination because a link points at it):
//   part-KEY   the h1 of a part (KEY: about, front0…, contents, guide, g1…, ix1, ix2); page numbers in the contents
//              link here
//   ps-KEY     the section element of a part (the titles in the contents link here)
//   pd-IDX     the h2 heading of a pada (IDX = position in BOOK.pads); page numbers in both indexes link here
//   pa-IDX     the article of a pada (the first lines in the indexes link here)
//   ixl-N      a letter group of the index of first lines (the letter strip links here)

const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { fontFaces, GUIDE_WORDING } = require('./editions.js');

// The guide to the English letters (DESIGN.md contract 4), printed in the Roman editions; never typed in here.
const GUIDE_FILE = path.join(__dirname, '..', '..', 'lib', 'roman-guide.json');

const UNCERTAIN = /⟨\?⟩/g; // transcription markup; build_data.py removes it, but tolerate leftovers

// Page geometry in mm. The text-layer test crops to the body area, so running head and folio stay out of it.
const PAGE = { width: 148, height: 210, top: 16, bottom: 17, inner: 15, outer: 15 };

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function cssString(s) {
  return '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, ' ') + '"';
}
function clean(s) {
  return String(s == null ? '' : s).replace(UNCERTAIN, '').normalize('NFC');
}
function squash(s) {
  return String(s).replace(/\s+/g, ' ').trim();
}

// A token made only of daṇḍas, verse numbers and closing punctuation: it must never begin a line on its own.
const TAIL_TOKEN = /^[।॥|0-9૦-૯०-९()[\].,;:!?’”'"–-]*[।॥|][।॥|0-9૦-૯०-९()[\].,;:!?’”'"–-]*$/;

// Verse text with each daṇḍa group bound to the word before it (a nowrap span; the space itself is kept, so the
// text layer is unchanged).
function verseHTML(text) {
  const parts = text.split(/( +)/); // word, space, word, space, …, word
  const words = [];
  for (let i = 0; i < parts.length; i += 2) words.push({ w: parts[i], s: parts[i + 1] || '' });
  const out = [];
  let i = 0;
  while (i < words.length) {
    let j = i;
    while (j + 1 < words.length && words[j + 1].w && TAIL_TOKEN.test(words[j + 1].w)) j++;
    if (j > i && words[i].w) {
      let group = esc(words[i].w) + words[i].s;
      for (let k = i + 1; k <= j; k++) group += '<span class="vn">' + esc(words[k].w) + '</span>' + (k < j ? words[k].s : '');
      out.push('<span class="nw">' + group + '</span>' + words[j].s);
    } else {
      for (let k = i; k <= j; k++) out.push(esc(words[k].w) + words[k].s);
    }
    i = j + 1;
  }
  return out.join('');
}

// Ornaments: inline SVG, graphics only, so nothing enters the text layer.
const GOLD = '#a87a2a';
function ornament(widthMm, cls) {
  return `<svg class="orn${cls ? ' ' + cls : ''}" aria-hidden="true" width="${widthMm}mm" height="${(widthMm / 16).toFixed(2)}mm" ` +
    'viewBox="0 0 640 40">' +
    `<line x1="30" y1="20" x2="270" y2="20" stroke="${GOLD}" stroke-width="1.6"/>` +
    `<line x1="370" y1="20" x2="610" y2="20" stroke="${GOLD}" stroke-width="1.6"/>` +
    `<circle cx="283" cy="20" r="3.2" fill="${GOLD}"/><circle cx="357" cy="20" r="3.2" fill="${GOLD}"/>` +
    `<path d="M320 4 L336 20 L320 36 L304 20 Z" fill="none" stroke="${GOLD}" stroke-width="2.2"/>` +
    `<path d="M320 12 L328 20 L320 28 L312 20 Z" fill="${GOLD}"/></svg>`;
}
function lotus() {
  return '<svg class="lotus" aria-hidden="true" width="24mm" height="13mm" viewBox="0 0 220 120">' +
    `<g fill="none" stroke="${GOLD}" stroke-width="3" stroke-linejoin="round">` +
    '<path d="M110 12 C128 40 128 74 110 104 C92 74 92 40 110 12 Z"/>' +
    '<path d="M104 104 C76 92 58 66 56 36 C80 46 98 68 106 96"/>' +
    '<path d="M116 104 C144 92 162 66 164 36 C140 46 122 68 114 96"/>' +
    '<path d="M100 106 C66 108 34 92 14 66 C46 64 76 80 98 100"/>' +
    '<path d="M120 106 C154 108 186 92 206 66 C174 64 144 80 122 100"/>' +
    `</g><line x1="30" y1="114" x2="190" y2="114" stroke="${GOLD}" stroke-width="2.4"/></svg>`;
}

// ---------------------------------------------------------------------------------------------------------------
// Model: groups of padas in book order (a new group starts wherever the section changes, so a pada filed under
// the wrong section in the data still prints where the data puts it).

function buildModel(book, sample) {
  const sections = new Map();
  for (const s of book.sections || []) sections.set(s.id, s);
  let pads = (book.pads || []).map((p, idx) => Object.assign({}, p, { idx }));
  if (sample) pads = pads.slice(0, sample);
  const groups = [];
  for (const p of pads) {
    const last = groups[groups.length - 1];
    if (!last || last.section !== p.section) {
      const s = sections.get(p.section);
      groups.push({ n: groups.length + 1, section: p.section, title: s ? clean(s.title) : '', sub: s ? clean(s.sub) : '',
        pads: [] });
    }
    groups[groups.length - 1].pads.push(p);
  }
  const warnings = [];
  const unknown = pads.filter((p) => !sections.has(p.section)).map((p) => p.id);
  if (unknown.length) warnings.push(`padas with a section id not in BOOK.sections: ${unknown.join(', ')}`);
  const seen = new Map();
  for (const p of pads) seen.set(p.id, (seen.get(p.id) || 0) + 1);
  const dups = [...seen].filter(([, n]) => n > 1).map(([id]) => id);
  if (dups.length) warnings.push(`pada ids that occur more than once (all are printed): ${dups.join(', ')}`);
  const split = new Map();
  for (const g of groups) split.set(g.section, (split.get(g.section) || 0) + 1);
  const splitIds = [...split].filter(([, n]) => n > 1).map(([id]) => id);
  if (splitIds.length) warnings.push(`sections whose padas are not contiguous (printed as separate runs): ${splitIds.join(', ')}`);
  return { pads, groups, front: book.front || [], meta: book.meta || {}, warnings };
}

// The printed heading split into the pada number part ("પદ-૭") and the rest, both converted.
function splitHeading(ed, p) {
  const heading = squash(clean(p.heading));
  const no = squash(clean(p.no));
  if (!heading) {
    const n = squash(ed.convert(no || p.id || ''));
    return { whole: n, num: n, rest: '' };
  }
  const whole = squash(ed.convert(heading));
  const prefix = 'પદ-' + no;
  if (no && heading.startsWith(prefix)) {
    const cp = squash(ed.convert(prefix));
    if (whole.startsWith(cp)) return { whole, num: cp, rest: whole.slice(cp.length).trim() };
  }
  return { whole, num: '', rest: whole };
}

function firstLine(ed, p) {
  let first = clean(p.first);
  if (!squash(first)) {
    // tolerate a pada without "first": take its first text
    for (const b of p.body || []) {
      if (b && Array.isArray(b.l) && b.l.length) { first = clean(b.l[0][0]); break; }
      if (b && b.t) { first = clean(b.t); break; }
    }
  }
  return squash(ed.convert(first));
}

// Sorting key: the first line without leading quotation marks and punctuation.
function sortText(s) {
  return s.replace(/^[\s“”‘’"'(\[–\-.,:;!?।॥|]+/, '');
}
function initialOf(ed, s) {
  const t = sortText(s);
  if (!t) return '–';
  if (ed.roman) {
    // the letter with its marks folded (ā → A, ś → S), as the collator sorts it
    const base = t.normalize('NFD')[0];
    return /[A-Za-z]/.test(base) ? base.toUpperCase() : '–';
  }
  return t[0];
}
function truncate(s, n) {
  if (s.length <= n) return s;
  const cut = s.lastIndexOf(' ', n);
  return s.slice(0, cut > n * 0.6 ? cut : n) + ' …';
}

// The text a block prints in this edition. An editorial note of this edition (an "n" block that carries "hi"
// and "en") is printed as written in the Hindi and the two Roman editions (ed.own); every other text is a script
// conversion.
function blockText(ed, b) {
  if (b && b.k === 'n' && ed.own && typeof b[ed.own] === 'string' && squash(clean(b[ed.own]))) {
    return squash(clean(b[ed.own]));
  }
  return squash(ed.convert(clean(b ? b.t : '')));
}

// The edition line of the printed book in this edition's language: meta.edition_hi / meta.edition_en when the
// data has them, otherwise the script conversion of the Gujarati line.
function editionLine(ed, meta) {
  const own = ed.own ? meta['edition_' + ed.own] : null;
  if (typeof own === 'string' && squash(clean(own))) return squash(clean(own));
  return squash(ed.convert(clean(meta.edition || '')));
}

// The notes of meta.editionNotes in this edition's language (a note without that language is converted from "gu").
function editionNotes(ed, meta) {
  const notes = Array.isArray(meta.editionNotes) ? meta.editionNotes : [];
  return notes.map((n) => {
    if (!n || typeof n !== 'object') return '';
    const own = ed.own && typeof n[ed.own] === 'string' ? squash(clean(n[ed.own])) : '';
    return own || squash(ed.convert(clean(n.gu || '')));
  }).filter(Boolean);
}

// Estimated rendered height, in body lines of the edition being built. Pagination decisions use these estimates,
// not counts of printed source lines, because Roman lines turn over far more often than Gujarati ones.
// ed.charsPerLine: characters of a full text line; ed.charsPerEm: characters per em (for the indents).
function verseLines(ed, text, indent) {
  const first = ed.charsPerLine - (indent ? 2 : 0) * ed.charsPerEm; // a printed indent is 2 em
  const next = ed.charsPerLine - (indent ? 5.5 : 3.5) * ed.charsPerEm; // the hanging indent of a turned line
  const n = text.length;
  return n <= first ? 1 : 1 + Math.ceil((n - first) / next);
}
function stanzaLines(ed, b) {
  return b.l.filter((l) => Array.isArray(l) && squash(clean(l[0])))
    .reduce((a, l) => a + verseLines(ed, squash(ed.convert(clean(l[0]))), Number(l[1]) > 0), 0);
}
function padaWeight(ed, p, label) {
  let w = 2 + (label ? 1 : 0); // heading and its rule
  for (const b of p.body || []) {
    if (!blockHasText(b)) continue;
    if (Array.isArray(b.l)) w += stanzaLines(ed, b) + 0.4;
    else w += Math.max(1, Math.ceil(blockText(ed, b).length / ed.charsPerLine)) + 0.3;
  }
  return w;
}
// Body lines on one page: the height of the body area over the line height of the edition's text.
function pageLines(ed) {
  const linePt = parseFloat(ed.sizes.body) * ed.sizes.lineHeight;
  return ((PAGE.height - PAGE.top - PAGE.bottom) * 72 / 25.4) / linePt;
}
const KEEP_WHOLE = 10; // body lines: padas of up to three couplets are never split
const OPENING_MAX = 22; // body lines: the unsplittable opening of a pada is at most most of a page
const LONG_STANZA = 10; // body lines: a stanza taller than this may break across pages
const TALL = 2 / 3; // of a page: a pada taller than this may break between any two stanzas
function isLongStanza(ed, b) {
  return !!b && Array.isArray(b.l) && stanzaLines(ed, b) > LONG_STANZA;
}

// ---------------------------------------------------------------------------------------------------------------

function render(book, ed, opts) {
  const pages = opts.pages || {}; // page of each anchor from the previous pass: { 'pd-IDX': n, 'part-KEY': n }
  const model = buildModel(book, opts.sample);
  const S = ed.s;
  const conv = (t) => squash(ed.convert(clean(t)));
  const num = (n) => ed.num(n);
  const pageOf = (anchor) => (pages[anchor] ? num(pages[anchor]) : num(888)); // pass 1: a placeholder of usual width
  const lines = []; // every printed source line, for the text-layer test
  const addLine = (where, text) => { if (text && text.trim()) lines.push({ where, text }); };
  const meta = model.meta;
  const bookTitle = conv(meta.title || '');

  const parts = []; // level-1 bookmarks, in order: { key, title, group? }
  const out = [];

  // ---- title page
  out.push('<section class="cover">');
  out.push(`<div class="cover-top">${lotus()}</div>`);
  out.push(`<div class="cover-title">${esc(ed.displayTitle(bookTitle))}</div>`);
  out.push(ornament(52));
  if (meta.editor) {
    out.push(`<div class="cover-ed"><div class="lbl">${esc(S.editedBy)}</div>${esc(ed.displayName(conv(meta.editor)))}</div>`);
  }
  out.push(`<div class="cover-foot"><div class="cover-script">${esc(S.scriptLine)}</div>` +
    `<div class="cover-date">${esc(S.month)}</div></div>`);
  out.push('</section>');

  // ---- about this edition
  parts.push({ key: 'about', title: S.about });
  out.push('<section class="front about" id="ps-about">');
  out.push(`<h1 id="part-about">${esc(S.about)}</h1>`);
  addLine('about: heading', S.about);
  out.push(`<div class="credits-head">${esc(S.creditsHead)}</div>`);
  out.push('<table class="credits">');
  for (const k of ['title', 'editor', 'publisher', 'edition']) {
    if (!meta[k]) continue;
    const v = k === 'edition' ? editionLine(ed, meta) : ed.displayName(conv(meta[k]));
    out.push(`<tr><th>${esc(S.creditLabels[k])}</th><td>${esc(v)}</td></tr>`);
    addLine(`about: credits, ${k}`, v);
  }
  out.push('</table>');
  const aboutParas = S.aboutParas(opts.verificationText);
  const notes = editionNotes(ed, meta);
  // the notes about this digital text follow the paragraph on spelling
  if (notes.length) aboutParas.splice(Math.min(2, aboutParas.length), 0, [S.notesHead, notes.join(' ')]);
  aboutParas.forEach(([head, text], i) => {
    out.push(`<p><span class="run">${esc(head)}.</span> ${esc(text)}</p>`);
    addLine(`about: paragraph ${i + 1}`, `${head}. ${text}`);
  });
  out.push(`<p class="date">${esc(S.month)}</p>`);
  out.push('</section>');

  // ---- preface and any other front matter from the data
  model.front.forEach((f, i) => {
    const title = conv(f.title || '') || S.prefaceFallback;
    const key = 'front' + i;
    parts.push({ key, title });
    addLine(`front ${i + 1}: title`, title);
    out.push(`<section class="front preface" id="ps-${key}">`);
    out.push(`<h1 id="part-${key}">${esc(title)}</h1>`);
    (f.body || []).forEach((b, j) => out.push(blockHTML(ed, b, `front ${i + 1}: block ${j + 1}`, addLine)));
    out.push('</section>');
  });

  // ---- contents
  parts.push({ key: 'contents', title: S.contents });
  const tocRows = [];
  out.push('<section class="front contents" id="ps-contents">');
  out.push(`<h1 id="part-contents">${esc(S.contents)}</h1>`);
  out.push('<div class="toc">');
  const tocRow = (key, labelHTML, cls) => {
    out.push(`<div class="toc-row ${cls}"><a class="toc-t" href="#ps-${key}">${labelHTML}</a><span class="toc-lead"></span>` +
      `<a class="toc-pg" href="#part-${key}">${pageOf('part-' + key)}</a></div>`);
  };
  const guide = ed.guideLead ? JSON.parse(fs.readFileSync(GUIDE_FILE, 'utf8')) : null;
  const guideTitle = guide ? guide.title.en : '';
  for (const p of parts) {
    if (p.key === 'contents') continue;
    tocRow(p.key, esc(p.title), 'toc-front');
    tocRows.push({ key: p.key, title: p.title });
  }
  if (guide) {
    tocRow('guide', esc(guideTitle), 'toc-front');
    tocRows.push({ key: 'guide', title: guideTitle });
  }
  const groupTitle = (g) => {
    const t = g.title.split(/\s+·\s+/).map(conv).filter(Boolean);
    return t.length ? t : [bookTitle];
  };
  for (const g of model.groups) {
    const titleParts = groupTitle(g);
    const first = g.pads[0];
    const last = g.pads[g.pads.length - 1];
    const range = S.padaRange(conv(first.no), conv(last.no));
    const label = titleParts.map((t, i) => (i < titleParts.length - 1 ? `<span class="toc-pre">${esc(t)}</span> ` : esc(t))).join('') +
      ` <span class="toc-range">${esc(range)}</span>`;
    tocRow('g' + g.n, label, 'toc-sec');
    tocRows.push({ key: 'g' + g.n, title: titleParts.join(' '), group: g.n, firstPada: first.idx });
  }
  tocRow('ix1', esc(S.firstLines), 'toc-front toc-ix');
  tocRows.push({ key: 'ix1', title: S.firstLines });
  tocRow('ix2', esc(S.ragas), 'toc-front');
  tocRows.push({ key: 'ix2', title: S.ragas });
  out.push('</div></section>');

  // ---- the guide to the English letters (Roman editions): after the contents, before the first section
  if (guide) {
    parts.push({ key: 'guide', title: guideTitle });
    out.push(guideHTML(ed, guide, addLine));
  }

  // ---- the padas, under their section headings
  const padInfo = [];
  for (const g of model.groups) {
    const titleParts = groupTitle(g);
    const key = 'g' + g.n;
    // the display lines printed at the head of the body, above the first section
    const invocation = g === model.groups[0] && Array.isArray(meta.invocation)
      ? meta.invocation.map((t) => conv(t)).filter(Boolean) : [];
    // lead: what the first page of the part prints before its title (the test looks for lead + title)
    parts.push({ key, title: titleParts.join(' '), group: g.n, lead: invocation.join(' ') });
    out.push(`<section class="group" id="ps-${key}" style="page: ${key}">`);
    out.push('<header class="sec-head">');
    if (invocation.length) {
      out.push('<div class="invocation">' + invocation.map((t) => `<div class="inv">${esc(t)}</div>`).join('') + '</div>');
      invocation.forEach((t, i) => addLine(`invocation: line ${i + 1}`, t));
    }
    // in the order printed: the invocation above the section title
    titleParts.forEach((t, i) => addLine(`section ${g.section}: title ${i + 1}`, t));
    out.push(ornament(46));
    out.push(`<h1 id="part-${key}">` + titleParts.map((t, i) => (i < titleParts.length - 1
      ? `<span class="pre">${esc(t)}</span> ` : `<span class="main">${esc(t)}</span>`)).join('') + '</h1>');
    const sub = conv(g.sub);
    if (sub) {
      out.push(`<div class="sec-sub">${esc(sub)}</div>`);
      addLine(`section ${g.section}: subtitle`, sub);
    }
    out.push(ornament(26, 'small'));
    out.push('</header>');
    for (const p of g.pads) {
      const where = `pada ${p.id} (#${p.idx + 1}, printed p. ${p.page})`;
      const h = splitHeading(ed, p);
      const label = conv(p.label || '');
      addLine(where + ': label', label);
      addLine(where + ': heading', h.whole);
      const blocks = (p.body || []).filter((b) => blockHasText(b));
      const weight = padaWeight(ed, p, label);
      const keep = weight <= KEEP_WHOLE;
      // A pada taller than two thirds of a page may break between any two stanzas (one against two); a shorter
      // one keeps at least two stanzas on each side of a break.
      const tall = weight > TALL * pageLines(ed);
      // The opening of the pada (heading, leading centred lines and the first stanza or paragraph) is one block
      // that is never split, so a heading can never end a page alone.
      let open = blocks.findIndex((b) => Array.isArray(b.l) || (b.k !== 'c' && b.k !== 'n'));
      if (open < 0) open = blocks.length - 1;
      while (open >= 0 && padaWeight(ed, { body: blocks.slice(0, open + 1) }, label) > OPENING_MAX) open--;
      // A long stanza may break (blockHTML keeps its first two lines together), so it stays out of the opening:
      // inside the opening it could not break, and its whole height would be pushed to the next page.
      if (open >= 0 && isLongStanza(ed, blocks[open])) open--;
      const opening = blocks.slice(0, open + 1);
      const rest = blocks.slice(open + 1);
      out.push(`<article class="pada${keep ? ' keep' : ''}" id="pa-${p.idx}">`);
      const twoEach = !keep && !tall && rest.length >= 2;
      const holdNext = twoEach || (rest.length > 0 && (opening.length === 0 || isLongStanza(ed, rest[0])));
      out.push(`<div class="opening${holdNext ? ' ba' : ''}">`);
      out.push('<header class="pada-head">');
      if (label) out.push(`<div class="plabel">${esc(label)}</div>`);
      const orig = p.page ? `<span class="orig">${esc(S.orig(num(p.page)))}</span>` : '';
      out.push(`<div class="ph"><h2 id="pd-${p.idx}">` + (h.num ? `<span class="pno">${esc(h.num)}</span>${h.rest ? ' ' : ''}` : '') +
        (h.rest ? `<span class="prest">${esc(h.rest)}</span>` : '') + `</h2>${orig}</div>`);
      out.push('</header>');
      opening.forEach((b, j) => out.push(blockHTML(ed, b, `${where}: block ${j + 1}`, addLine)));
      out.push('</div>');
      // Blocks that must stay together: a centred line with the block after it, and, in a pada that keeps two
      // stanzas on each side of a break, the last block with the one before it. Each such run is wrapped in one
      // unbreakable element: Chromium does not resolve a chain of break-after/break-before "avoid" across three
      // or more siblings (it moves the whole pada to the next page instead of breaking before the chain).
      // A run that holds a long stanza stays unwrapped, so that the stanza can still break.
      const bindNext = rest.map((b, j) => j + 1 < rest.length && (b.k === 'c' || (twoEach && j === rest.length - 2)));
      for (let j = 0; j < rest.length;) {
        let k = j;
        while (bindNext[k]) k++;
        const run = rest.slice(j, k + 1);
        const html = run.map((b, i) => blockHTML(ed, b, `${where}: block ${opening.length + j + i + 1}`, addLine,
          // in a pada that keeps two stanzas on each side of a break, the last block stays with the one before it
          twoEach && j + i === rest.length - 1 && i > 0 ? 'bb' : ''));
        if (run.length > 1 && !run.some((b) => isLongStanza(ed, b))) out.push(`<div class="bind">${html.join('')}</div>`);
        else out.push(...html);
        j = k + 1;
      }
      out.push('</article>');
      const first = firstLine(ed, p);
      padInfo.push({ idx: p.idx, id: p.id, no: conv(p.no) || h.num, heading: h.whole, num: h.num,
        orig: p.page ? S.orig(num(p.page)) : '',
        first, first3: first.split(/\s+/).slice(0, 3).join(' '), group: g.n, where });
    }
    out.push('</section>');
  }

  // ---- index of first lines
  parts.push({ key: 'ix1', title: S.firstLines });
  const entries = model.pads.map((p) => {
    const first = firstLine(ed, p);
    return { p, first, sort: sortText(first) };
  });
  entries.sort((a, b) => ed.collator.compare(a.sort, b.sort) || a.p.idx - b.p.idx);
  const letters = [];
  for (const e of entries) {
    const ini = initialOf(ed, e.first);
    if (!letters.length || letters[letters.length - 1].ini !== ini) letters.push({ ini, entries: [] });
    letters[letters.length - 1].entries.push(e);
  }
  const ix1 = [];
  out.push('<section class="index ix1" id="ps-ix1" style="page: ix1">');
  out.push(`<h1 id="part-ix1">${esc(S.firstLines)}</h1>`);
  out.push(`<p class="ix-note">${esc(S.firstLinesNote)}</p>`);
  addLine('index of first lines: note', S.firstLinesNote);
  out.push('<nav class="ix-strip">' + letters.map((l, n) => `<a href="#ixl-${n}">${esc(l.ini)}</a>`).join(' ') + '</nav>');
  letters.forEach((l, n) => {
    out.push(`<div class="ix-group"><h2 class="ix-letter" id="ixl-${n}">${esc(l.ini)}</h2>`);
    for (const e of l.entries) {
      out.push(ixRow(e.p.idx, e.first, conv(e.p.no), pageOf('pd-' + e.p.idx)));
      ix1.push({ padaIdx: e.p.idx, no: conv(e.p.no) });
    }
    out.push('</div>');
  });
  out.push('</section>');

  // ---- index of rāgas (by ragaGroup)
  parts.push({ key: 'ix2', title: S.ragas });
  const groupsByRaga = new Map();
  for (const p of model.pads) {
    const g = squash(clean(p.ragaGroup || ''));
    if (!g) continue;
    if (!groupsByRaga.has(g)) groupsByRaga.set(g, []);
    groupsByRaga.get(g).push(p);
  }
  const ragaList = [...groupsByRaga.entries()].map(([g, ps]) => ({ name: conv(g), ps }));
  ragaList.sort((a, b) => ed.collator.compare(sortText(a.name), sortText(b.name)));
  const ix2 = [];
  out.push('<section class="index ix2" id="ps-ix2" style="page: ix2">');
  out.push(`<h1 id="part-ix2">${esc(S.ragas)}</h1>`);
  out.push(`<p class="ix-note">${esc(S.ragasNote)}</p>`);
  addLine('index of rāgas: note', S.ragasNote);
  for (const r of ragaList) {
    out.push(`<div class="ix-group raga"><h2 class="ix-raga">${esc(r.name)} <span class="cnt">${esc(num(r.ps.length))}</span></h2>`);
    for (const p of r.ps) {
      const printed = conv(p.raga || '');
      const extra = printed && printed !== r.name ? ` <span class="ix-var">(${esc(printed)})</span>` : '';
      out.push(ixRow(p.idx, firstLine(ed, p), conv(p.no), pageOf('pd-' + p.idx), extra));
      ix2.push({ padaIdx: p.idx, no: conv(p.no) });
    }
    out.push('</div>');
  }
  out.push('</section>');

  const runningHeads = { front: ed.displayTitle(bookTitle), ix1: S.firstLines, ix2: S.ragas };
  if (guide) runningHeads.guide = guideTitle;
  for (const g of model.groups) {
    const t = groupTitle(g);
    runningHeads['g' + g.n] = t[t.length - 1];
  }
  const html = '<!doctype html>\n<html lang="' + ed.lang + '"><head><meta charset="utf-8">' +
    `<title>${esc(bookTitle)} · ${esc(S.editionName)}</title><style>${css(ed, runningHeads)}</style></head>` +
    `<body class="ed-${ed.code}">\n` + out.join('\n') + '\n</body></html>\n';

  return { html, model, parts, lines, padInfo, tocRows, ix1, ix2, letters: letters.map((l) => l.ini), runningHeads,
    ragaCount: ragaList.length };
}

function ixRow(idx, first, no, page, extra) {
  return `<div class="ix-row"><a class="ix-fl" href="#pa-${idx}">${esc(first)}${extra || ''}</a>` +
    `<span class="ix-no">${esc(no)}</span><a class="ix-pg" href="#pd-${idx}">${page}</a></div>`;
}

// The guide (lib/roman-guide.json) as pages of the book. Each row: the leading spelling large (IAST in the English
// edition, Hinglish in the Hinglish one), the other spelling and the Gujarati letters under it; the sound and the
// example words beside it. A Gujarati vowel sign is shown on a dotted circle, as letter tables print it.
function guideHTML(ed, G, addLine) {
  const lead = ed.guideLead;
  const other = lead === 'iast' ? 'roman' : 'iast';
  const W = GUIDE_WORDING;
  const latin = (k, t) => `<span class="g-${k}">${esc(t)}</span>`;
  const guLetter = (x) => (/^[\u0A81-\u0A83\u0ABC-\u0ACD\u0AE2\u0AE3]/.test(x) ? '\u25CC' + x : x);
  const out = [];
  const title = G.title.en;
  out.push(`<section class="front guide" id="ps-guide" style="page: guide">`);
  out.push(`<h1 id="part-guide">${esc(title)}</h1>`);
  addLine('guide: title', title);
  G.intro.forEach((p, i) => { out.push(`<p class="g-intro">${esc(p)}</p>`); addLine(`guide: intro ${i + 1}`, p); });
  // A heading is bound to the note and the first entry under it in one unbreakable element (Chromium does not
  // chain break-after: avoid across siblings), so it never ends a page alone.
  const headed = (head, items) => (items.length
    ? [`<div class="g-first">${head}${items[0]}</div>`, ...items.slice(1)] : [head]);
  for (const g of G.groups) {
    addLine('guide: group', g.title);
    if (g.note) addLine(`guide: ${g.title}: note`, g.note);
    const rows = g.rows.map((r) => {
      const where = `guide: row ${r.iast} / ${r.roman}`;
      const gu = r.gu.map(guLetter).join(' ');
      const ex = r.examples.map((x) => `${x[lead]} (${x[other]})`);
      addLine(where + ': letter', r[lead]);
      addLine(where + ': other spelling', `${W[other]} ${r[other]}`);
      addLine(where + ': Gujarati', gu);
      addLine(where + ': sound', r.sound);
      addLine(where + ': examples', ex.join(' · '));
      return '<div class="g-row"><div class="g-k">' +
        `<div class="g-lead">${latin(lead, r[lead])}</div>` +
        `<div class="g-alt"><span class="g-lbl">${esc(W[other])}</span> ${latin(other, r[other])}</div>` +
        `<div class="g-gu" lang="gu">${esc(gu)}</div></div>` +
        `<div class="g-d"><p class="g-sound">${esc(r.sound)}</p>` +
        `<p class="g-ex">${r.examples.map((x) => latin(lead, x[lead]) + ' <span class="g-par">(' + latin(other, x[other]) + ')</span>').join('<span class="g-sep"> · </span>')}</p>` +
        '</div></div>';
    });
    const head = `<h2 class="g-h">${esc(g.title)}</h2>` + (g.note ? `<p class="g-note">${esc(g.note)}</p>` : '');
    out.push('<div class="g-grp">', ...headed(head, rows), '</div>');
  }
  addLine('guide: cautions', W.cautions);
  const cautions = G.cautions.map((c, i) => { addLine(`guide: caution ${i + 1}`, c); return `<p class="g-c">${esc(c)}</p>`; });
  out.push('<div class="g-grp g-cautions">', ...headed(`<h2 class="g-h">${esc(W.cautions)}</h2>`, cautions), '</div>');
  addLine('guide: words', W.words);
  const words = G.words.map((w) => {
    addLine(`guide: word ${w.iast}`, `${w[lead]} (${w[other]}) ${w.gu} – ${w.meaning}`);
    return `<div class="g-w"><span class="g-wt">${latin(lead, w[lead])}</span> <span class="g-par">(${latin(other, w[other])})</span>` +
      ` <span class="g-gu" lang="gu">${esc(w.gu)}</span> – <span class="g-m">${esc(w.meaning)}</span></div>`;
  });
  out.push('<div class="g-grp">', ...headed(`<h2 class="g-h">${esc(W.words)}</h2>`, words), '</div>');
  out.push('</section>');
  return out.join('\n');
}

function blockHasText(b) {
  if (!b || typeof b !== 'object') return false;
  if (Array.isArray(b.l)) return b.l.some((l) => Array.isArray(l) && squash(clean(l[0])));
  return !!squash(clean(b.t || ''));
}

function blockHTML(ed, b, where, addLine, extraClass) {
  const conv = (t) => squash(ed.convert(clean(t)));
  if (!blockHasText(b)) return '';
  const xc = extraClass ? ' ' + extraClass : '';
  if (Array.isArray(b.l)) {
    const ls = b.l.filter((l) => Array.isArray(l) && squash(clean(l[0])));
    const long = isLongStanza(ed, b);
    const rows = ls.map((l, i) => {
      const text = conv(l[0]);
      addLine(`${where} line ${i + 1}`, text);
      const indent = Number(l[1]) > 0 ? ' i1' : '';
      // a long stanza may break, but never after its first line, before its last, or before an indented line
      // (which continues the printed line above it)
      const nextIndented = i + 1 < ls.length && Number(ls[i + 1][1]) > 0;
      const avoid = long && (i === 0 || i === ls.length - 2 || nextIndented) ? ' ba' : '';
      return `<div class="ln${indent}${avoid}">${verseHTML(text)}</div>`;
    });
    return `<div class="st${long ? ' long' : ''}${xc}">${rows.join('')}</div>`;
  }
  const text = blockText(ed, b);
  addLine(where, text);
  if (b.k === 'c') return `<div class="cl${xc}">${esc(text)}</div>`;
  if (b.k === 'n') return `<div class="fn${xc}">${esc(text)}</div>`;
  return `<p class="pr${xc}">${esc(text)}</p>`; // "p" and any unknown kind with text
}

// ---------------------------------------------------------------------------------------------------------------

function css(ed, runningHeads) {
  const faces = fontFaces(ed).map((f) =>
    `@font-face{font-family:"${f.family}";font-weight:${f.weight};font-style:${f.style};` +
    `src:url("${pathToFileURL(f.file).href}") format("truetype");font-display:block` +
    (f.adjust ? `;size-adjust:${f.adjust}` : '') + '}').join('\n');
  const z = ed.sizes;
  const folioFont = `font-family:${ed.fontStack};font-size:9pt;color:#5c4a3a;`;
  const headFont = `font-family:${ed.fontStack};font-size:7.8pt;color:#8a7050;` +
    'vertical-align:bottom;padding-bottom:3.6mm;';
  const pageRules = Object.entries(runningHeads).map(([name, head]) =>
    `@page ${name}{@top-center{content:${cssString(head)};${headFont}}}`);
  return `
${faces}
@page{size:A5;margin:${PAGE.top}mm ${PAGE.outer}mm ${PAGE.bottom}mm ${PAGE.inner}mm;
  @bottom-center{content:counter(page, ${ed.counterStyle});${folioFont}vertical-align:top;padding-top:4.2mm}}
@page cover{@bottom-center{content:none}@top-center{content:none}}
${pageRules.join('\n')}
:root{--maroon:#7b1e1e;--ink:#1f1a17;--soft:#5b4636;--muted:#8a7050;--gold:${GOLD};--rule:#dcc9a0}
html{font-family:${ed.fontStack};font-size:${z.body};line-height:${z.lineHeight};color:var(--ink);
  font-kerning:normal;-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0}
a{color:inherit;text-decoration:none}
h1,h2{font-weight:700;margin:0}
section.cover{page:cover;height:176mm;display:flex;flex-direction:column;align-items:center;text-align:center}
.cover-top{margin-top:20mm}
.cover-title{font-size:25pt;line-height:1.5;font-weight:700;color:var(--maroon);margin:7mm 4mm 4mm;text-wrap:balance}
.cover-ed{margin-top:8mm;font-size:12.5pt;color:var(--soft);line-height:1.6}
.cover-ed .lbl{font-size:9.5pt;color:var(--muted)}
.cover-foot{margin-top:auto;font-size:10pt;color:var(--soft);line-height:1.6}
.cover-script{font-size:11pt;color:var(--maroon)}
section.front{page:front;break-before:page}
section.front h1,section.index h1{font-size:16pt;color:var(--maroon);text-align:center;margin:1mm 0 5mm;line-height:1.45}
.about{font-size:${ed.roman ? '9.5pt' : '10pt'};line-height:1.55}
.about h1{margin-bottom:3mm}
.credits-head{text-align:center;font-size:0.9em;color:var(--muted);margin-bottom:1mm}
table.credits{border-collapse:collapse;margin:0 auto 4.5mm;font-size:1em}
table.credits th{text-align:right;font-weight:400;color:var(--muted);padding:0.2mm 3mm 0.2mm 0;vertical-align:baseline;white-space:nowrap}
table.credits td{text-align:left;padding:0.2mm 0;vertical-align:baseline}
.about p{margin:0 0 2mm;text-align:justify}
.about .run{font-weight:700;color:var(--maroon)}
.about .date{text-align:right;margin-top:3mm;color:var(--soft)}
.preface .pr{text-align:justify;text-indent:1.6em}
.preface .cl{margin:1mm 0 2.5mm}
.contents .toc{margin-top:1mm;font-size:0.92em;line-height:1.5}
.toc-row{display:flex;align-items:last baseline;margin:0 0 1.2mm;break-inside:avoid}
.toc-t{flex:0 1 auto;padding-right:1.5mm}
.toc-lead{flex:1 0 6mm;border-bottom:0.8pt dotted #b59c74;margin:0 1.5mm 0 0.5mm}
.toc-pg{flex:0 0 auto;min-width:1.6em;text-align:right;white-space:nowrap}
.toc-pre{display:block;font-size:0.82em;color:var(--soft)}
.toc-range{font-size:0.78em;color:var(--muted);white-space:nowrap}
.toc-front{color:var(--maroon)}
.toc-ix{margin-top:5mm}
section.group{break-before:page}
.sec-head{text-align:center;margin:4mm 0 7mm;break-after:avoid;break-inside:avoid}
.sec-head h1{font-size:17pt;line-height:1.5;color:var(--maroon);margin:3mm 3mm 2.5mm;text-wrap:balance}
.sec-head .pre{display:block;font-size:10.5pt;font-weight:400;color:var(--soft);margin-bottom:1mm}
.sec-head .main{display:block}
.sec-sub{font-size:10.5pt;color:var(--soft);margin:-1mm 4mm 2.5mm;line-height:1.5;text-wrap:balance}
.invocation{color:var(--maroon);margin:2mm 0 8mm;line-height:1.7}
.invocation .inv{font-size:12.5pt;font-weight:700;letter-spacing:0.01em}
.invocation .inv + .inv{margin-top:1.5mm}
svg.orn{display:block;margin:0 auto}
svg.orn.small{opacity:0.8}
svg.lotus{display:block;margin:0 auto}
.pada{margin:0 0 5.5mm}
.pada.keep{break-inside:avoid}
.opening{break-inside:avoid}
.pada-head{margin-bottom:1.8mm}
.plabel{text-align:center;color:var(--maroon);font-size:0.95em;margin-bottom:0.8mm}
.ph{display:flex;align-items:baseline;border-bottom:0.6pt solid var(--rule);padding-bottom:0.3mm}
.ph h2{flex:1 1 auto;font-size:1em;line-height:1.5;color:var(--maroon)}
.ph .pno{font-weight:700}
.ph .prest{font-weight:400;color:var(--soft)}
.ph .orig{flex:0 0 auto;font-size:${z.small};color:#9a8566;padding-left:3mm;white-space:nowrap}
.st{margin:0 0 2.4mm;break-inside:avoid}
.st.long{break-inside:auto}
.ba{break-after:avoid}
.bb{break-before:avoid}
.bind{break-inside:avoid}
.ln{padding-left:3.5em;text-indent:-3.5em;text-align:left}
.ln.i1{padding-left:5.5em;text-indent:-3.5em}
.ed-en .vn,.ed-ia .vn{letter-spacing:-0.14em}
.nw{white-space:nowrap}
.cl{text-align:center;color:var(--soft);margin:0.6mm 0 1.8mm;break-inside:avoid}
.cl:not(:last-child){break-after:avoid}
.pr{margin:0 0 2.2mm;text-align:justify;text-indent:1.6em;orphans:2;widows:2}
.fn{font-size:0.86em;color:var(--soft);border-top:0.5pt solid var(--rule);margin-top:1mm;padding-top:0.8mm}
.guide{font-size:9.2pt;line-height:1.5}
.guide h1{margin-bottom:3.5mm}
.g-intro{margin:0 0 1.8mm;text-align:justify}
.g-grp{margin-top:4mm}
h2.g-h{font-size:1.15em;color:var(--maroon);border-bottom:0.6pt solid var(--rule);padding-bottom:0.3mm;margin:0 0 1.2mm;
  break-after:avoid;line-height:1.5}
.g-note{color:var(--soft);font-style:italic;margin:0 0 1.5mm;break-after:avoid}
.g-row{display:flex;gap:3mm;padding:1.1mm 0 1.2mm;border-bottom:0.4pt solid #eadfc6;break-inside:avoid}
.g-k{flex:0 0 17mm;text-align:center;line-height:1.35}
.g-lead{font-size:1.75em;font-weight:700;color:var(--maroon);line-height:1.45}
.g-alt{font-size:0.95em}
.g-lbl{font-size:0.78em;color:var(--muted)}
.g-k .g-gu{font-size:0.95em;color:var(--soft)}
.g-d{flex:1 1 auto}
.g-sound{margin:0 0 0.6mm}
.g-ex{margin:0;color:var(--ink)}
.g-ex .g-${ed.guideLead || 'iast'},.g-wt{font-weight:700}
.g-par{color:var(--soft)}
.g-sep{color:var(--muted)}
.g-first{break-inside:avoid}
.g-c{margin:0 0 1.2mm;padding-left:2.5mm;border-left:1.2pt solid var(--rule);break-inside:avoid}
.g-w{margin:0 0 1mm;padding-left:4mm;text-indent:-4mm;break-inside:avoid}
.g-w .g-gu{color:var(--soft)}
.g-m{color:var(--ink)}
section.index{break-before:page;font-size:${z.index};line-height:1.45}
.ix-note{text-align:center;color:var(--soft);font-size:0.88em;margin:-2mm 3mm 3mm;line-height:1.45}
.ix-strip{text-align:center;color:var(--maroon);font-weight:700;margin:0 2mm 4mm;line-height:1.9;word-spacing:0.15em}
.ix-group{margin-bottom:2mm}
h2.ix-letter,h2.ix-raga{font-size:1.12em;color:var(--maroon);margin:2.5mm 0 1mm;break-after:avoid;
  border-bottom:0.6pt solid var(--rule);padding-bottom:0.2mm;line-height:1.5}
h2.ix-raga .cnt{font-weight:400;font-size:0.72em;color:#9a8566}
.ix-row{display:flex;align-items:last baseline;break-inside:avoid;margin:0 0 0.6mm}
.ix-fl{flex:1 1 auto;padding-left:1.4em;text-indent:-1.4em;padding-right:2mm}
.ix-var{color:#9a8566;font-size:0.9em}
.ix-no{flex:0 0 auto;min-width:3.4em;text-align:right;white-space:nowrap;color:var(--soft);padding-right:1.2em}
.ix-pg{flex:0 0 auto;min-width:1.8em;text-align:right;white-space:nowrap}
`;
}

function writeHTML(file, html) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, html, 'utf8');
}

module.exports = { render, writeHTML, PAGE, clean, squash, buildModel, truncate, editionLine };

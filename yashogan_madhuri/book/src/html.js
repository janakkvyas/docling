'use strict';
// Builds the HTML of one edition from data/book.json, plus the manifest the text-layer test reads.
// Nothing here knows the content of the book: every string printed from the book comes from the data.

const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { fontFaces } = require('./editions.js');

const UNCERTAIN = /⟨\?⟩/g; // transcription markup; build_data.py removes it from the text, but tolerate leftovers

// Page geometry (mm). The text-layer test crops to the body area, so the folio and running head stay out of it.
const PAGE = { width: 148, height: 210, top: 17, bottom: 18, inner: 15, outer: 15 };
// Index tables: widths of the number columns, in em of the index font size.
const IX_COLS = { no: 4.4, pg: 2.9 };
const TOC_COLS = { pg: 2.9 };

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
  return s.replace(/\s+/g, ' ').trim();
}

// A token that is only daṇḍas, verse numbers and closing punctuation: it must not start a line on its own.
const TAIL_TOKEN = /^[।॥|0-9૦-૯०-९()\[\].,;:!?’”'"–-]*[।॥|][।॥|0-9૦-૯०-९()\[\].,;:!?’”'"–-]*$/;

// Verse text with each daṇḍa group bound to the word before it (nowrap span; the space itself is kept).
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
      let group = '';
      for (let k = i; k <= j; k++) group += esc(words[k].w) + (k < j ? words[k].s : '');
      out.push('<span class="nw">' + group + '</span>' + words[j].s);
    } else {
      for (let k = i; k <= j; k++) out.push(esc(words[k].w) + words[k].s);
    }
    i = j + 1;
  }
  return out.join('');
}

// Inline SVG ornaments (graphics only: nothing enters the text layer).
const GOLD = '#a87a2a';
function ornament(width) {
  const w = width || 64;
  return `<svg class="orn" aria-hidden="true" width="${w}mm" height="4mm" viewBox="0 0 640 40">` +
    `<line x1="20" y1="20" x2="268" y2="20" stroke="${GOLD}" stroke-width="1.6"/>` +
    `<line x1="372" y1="20" x2="620" y2="20" stroke="${GOLD}" stroke-width="1.6"/>` +
    `<circle cx="280" cy="20" r="3.2" fill="${GOLD}"/><circle cx="360" cy="20" r="3.2" fill="${GOLD}"/>` +
    `<path d="M320 4 L336 20 L320 36 L304 20 Z" fill="none" stroke="${GOLD}" stroke-width="2.2"/>` +
    `<path d="M320 12 L328 20 L320 28 L312 20 Z" fill="${GOLD}"/></svg>`;
}
function lotus() {
  // a small stylised lotus for the title page
  return `<svg class="lotus" aria-hidden="true" width="22mm" height="12mm" viewBox="0 0 220 120">` +
    `<g fill="none" stroke="${GOLD}" stroke-width="3" stroke-linejoin="round">` +
    `<path d="M110 12 C128 40 128 74 110 104 C92 74 92 40 110 12 Z"/>` +
    `<path d="M104 104 C76 92 58 66 56 36 C80 46 98 68 106 96"/>` +
    `<path d="M116 104 C144 92 162 66 164 36 C140 46 122 68 114 96"/>` +
    `<path d="M100 106 C66 108 34 92 14 66 C46 64 76 80 98 100"/>` +
    `<path d="M120 106 C154 108 186 92 206 66 C174 64 144 80 122 100"/>` +
    `</g><line x1="30" y1="114" x2="190" y2="114" stroke="${GOLD}" stroke-width="2.4"/></svg>`;
}

// ---------------------------------------------------------------------------------------------------------------
// Model: groups of padas in book order (a new group starts wherever the section changes).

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
      groups.push({ n: groups.length + 1, section: p.section, title: s ? clean(s.title) : '', pads: [] });
    }
    groups[groups.length - 1].pads.push(p);
  }
  const unknown = pads.filter((p) => !sections.has(p.section)).map((p) => p.id);
  return { pads, groups, front: book.front || [], meta: book.meta || {}, warnings: unknown.length
    ? [`padas with a section id not in BOOK.sections: ${unknown.join(', ')}`] : [] };
}

// Split a printed heading into the pada number part ("પદ-૭") and the rest, both converted.
function splitHeading(ed, p) {
  const heading = clean(p.heading);
  const whole = squash(ed.convert(heading));
  const prefix = 'પદ-' + clean(p.no);
  if (heading.startsWith(prefix)) {
    const cp = ed.convert(prefix);
    if (whole.startsWith(cp)) return { whole, num: cp, rest: whole.slice(cp.length).trim() };
  }
  return { whole, num: '', rest: whole };
}

function firstLine(ed, p) {
  let first = clean(p.first);
  if (!first) {
    // tolerate a pada without "first": take its first text
    for (const b of p.body || []) {
      if (b.l && b.l.length) { first = clean(b.l[0][0]); break; }
      if (b.t) { first = clean(b.t); break; }
    }
  }
  return squash(ed.convert(first));
}

// Sorting key: the first line without leading quotation marks and punctuation.
function sortText(s) {
  return s.replace(/^[\s“”‘’"'(\[–\-.,।॥|]+/, '');
}
function initialOf(ed, s) {
  const t = sortText(s);
  if (!t) return '';
  if (ed.code === 'en') return t[0].toUpperCase();
  return t[0];
}

// ---------------------------------------------------------------------------------------------------------------

function render(book, ed, opts) {
  const pages = opts.pages || {}; // filled from the previous pass: { 'pada:IDX': n, 'part:KEY': n }
  const model = buildModel(book, opts.sample);
  const S = ed.s;
  const conv = (t) => squash(ed.convert(clean(t)));
  const num = (n) => ed.num(n);
  const pageOf = (key) => (pages[key] ? num(pages[key]) : num(888)); // placeholder of typical width in pass 1
  const lines = []; // source lines for the text-layer test
  const addLine = (where, text) => { if (text && text.trim()) lines.push({ where, text }); };
  const meta = model.meta;
  const bookTitle = conv(meta.title || '');

  const parts = []; // level-1 bookmarks in order: { key, title }
  const out = [];

  // ---- title page
  out.push('<section class="cover">');
  out.push(`<div class="cover-top">${lotus()}</div>`);
  out.push(`<div class="cover-title">${esc(ed.displayTitle(bookTitle))}</div>`);
  out.push(ornament(52));
  if (meta.editor) {
    out.push(`<div class="cover-ed"><span class="lbl">${esc(S.editedBy)}</span><br>${esc(ed.displayName(conv(meta.editor)))}</div>`);
  }
  out.push(`<div class="cover-foot"><div class="cover-script">${esc(S.scriptLine)}</div><div class="cover-date">${esc(S.month)}</div></div>`);
  out.push('</section>');

  // ---- about this edition
  parts.push({ key: 'about', title: S.about });
  out.push('<section class="front about">');
  out.push(`<h1>${esc(S.about)}</h1>`);
  out.push('<table class="credits">');
  for (const k of ['title', 'editor', 'publisher', 'edition']) {
    if (!meta[k]) continue;
    const v = conv(meta[k]);
    out.push(`<tr><th>${esc(S.creditLabels[k])}</th><td>${esc(k === 'edition' ? v : ed.displayName(v))}</td></tr>`);
  }
  out.push('</table>');
  for (const [head, text] of S.aboutParas(opts.verificationText)) {
    out.push(`<p><span class="run">${esc(head)}.</span> ${esc(text)}</p>`);
  }
  out.push(`<p class="date">${esc(S.month)}</p>`);
  out.push('</section>');

  // ---- preface and other front matter from the data
  model.front.forEach((f, i) => {
    const title = conv(f.title || '') || S.prefaceFallback;
    parts.push({ key: 'front' + i, title });
    addLine(`front ${i + 1} title`, title);
    out.push('<section class="front preface">');
    out.push(`<h1>${esc(title)}</h1>`);
    (f.body || []).forEach((b, j) => out.push(blockHTML(ed, b, `front ${i + 1} block ${j + 1}`, addLine)));
    out.push('</section>');
  });

  // ---- contents
  parts.push({ key: 'contents', title: S.contents });
  const tocRows = [];
  out.push('<section class="front contents">');
  out.push(`<h1>${esc(S.contents)}</h1>`);
  out.push('<div class="toc">');
  const tocRow = (key, labelHTML, cls) => {
    out.push(`<div class="toc-row ${cls || ''}"><span class="toc-t">${labelHTML}</span><span class="toc-lead"></span>` +
      `<span class="toc-pg">${pageOf('part:' + key)}</span></div>`);
  };
  for (const p of parts) {
    if (p.key === 'contents') continue;
    tocRow(p.key, esc(p.title), 'toc-front');
    tocRows.push({ key: p.key, title: p.title });
  }
  for (const g of model.groups) {
    const titleParts = g.title.split(/\s+·\s+/).map(conv).filter(Boolean);
    const first = g.pads[0];
    const last = g.pads[g.pads.length - 1];
    const range = S.padaRange(conv(first.no), conv(last.no));
    const label = titleParts.map((t, i) => (i < titleParts.length - 1 ? `<span class="toc-pre">${esc(t)}</span> ` : esc(t))).join('') +
      ` <span class="toc-range">${esc(range)}</span>`;
    tocRow('g' + g.n, label, 'toc-sec');
    tocRows.push({ key: 'g' + g.n, title: titleParts.join(' '), group: g.n });
  }
  tocRow('ix1', esc(S.firstLines), 'toc-front toc-ix');
  tocRows.push({ key: 'ix1', title: S.firstLines });
  tocRow('ix2', esc(S.ragas), 'toc-front');
  tocRows.push({ key: 'ix2', title: S.ragas });
  out.push('</div></section>');

  // ---- the padas
  const padInfo = [];
  for (const g of model.groups) {
    const titleParts = g.title.split(/\s+·\s+/).map(conv).filter(Boolean);
    parts.push({ key: 'g' + g.n, title: titleParts.join(' '), group: g.n });
    titleParts.forEach((t, i) => addLine(`section ${g.section} title`, t));
    out.push(`<section class="group" style="page: g${g.n}">`);
    out.push('<header class="sec-head">');
    out.push(ornament(46));
    out.push('<h1>' + titleParts.map((t, i) => (i < titleParts.length - 1 ? `<span class="pre">${esc(t)}</span> ` : `<span class="main">${esc(t)}</span>`)).join('') + '</h1>');
    out.push(ornament(30).replace('class="orn"', 'class="orn small"'));
    out.push('</header>');
    for (const p of g.pads) {
      const where = `pada ${p.id} (#${p.idx + 1}, p. ${p.page})`;
      const h = splitHeading(ed, p);
      const label = conv(p.label || '');
      addLine(where + ' label', label);
      addLine(where + ' heading', h.whole);
      const nLines = (p.body || []).reduce((a, b) => a + (b.l ? b.l.length : (b.t ? Math.ceil(b.t.length / 55) : 0)), 0);
      const weight = nLines + (p.body || []).length * 0.35 + 2.5 + (label ? 1 : 0);
      const keep = weight <= 17;
      out.push(`<article class="pada${keep ? ' keep' : ''}" id="pd-${p.idx}">`);
      out.push('<header class="pada-head">');
      if (label) out.push(`<div class="plabel">${esc(label)}</div>`);
      const orig = p.page ? `<span class="orig">${esc(S.orig(num(p.page)))}</span>` : '';
      out.push('<div class="ph"><h2>' + (h.num ? `<span class="pno">${esc(h.num)}</span>${h.rest ? ' ' : ''}` : '') +
        (h.rest ? `<span class="prest">${esc(h.rest)}</span>` : '') + `</h2>${orig}</div>`);
      out.push('</header>');
      (p.body || []).forEach((b, j) => out.push(blockHTML(ed, b, `${where} block ${j + 1}`, addLine)));
      out.push('</article>');
      const first = firstLine(ed, p);
      padInfo.push({ idx: p.idx, id: p.id, no: conv(p.no), heading: h.whole, origNote: p.page ? S.orig(num(p.page)) : '',
        first3: first.split(/\s+/).slice(0, 3).join(' '), group: g.n, where });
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
  const ix1 = [];
  out.push('<section class="index ix1" style="page: ix1">');
  out.push(`<h1>${esc(S.firstLines)}</h1>`);
  out.push(`<p class="ix-note">${esc(S.firstLinesNote)}</p>`);
  let current = null;
  for (const e of entries) {
    const ini = initialOf(ed, e.first);
    if (ini !== current) {
      if (current !== null) out.push('</div>');
      current = ini;
      out.push(`<div class="ix-group"><h2 class="ix-letter">${esc(ini || '–')}</h2>`);
    }
    out.push(ixRow(e.first, conv(e.p.no), pageOf('pada:' + e.p.idx)));
    ix1.push({ padaIdx: e.p.idx, no: conv(e.p.no) });
  }
  if (current !== null) out.push('</div>');
  out.push('</section>');

  // ---- index of rāgas
  parts.push({ key: 'ix2', title: S.ragas });
  const groupsByRaga = new Map();
  for (const p of model.pads) {
    const g = clean(p.ragaGroup || '').trim();
    if (!g) continue;
    if (!groupsByRaga.has(g)) groupsByRaga.set(g, []);
    groupsByRaga.get(g).push(p);
  }
  const ragaList = [...groupsByRaga.entries()].map(([g, ps]) => ({ name: conv(g), ps }));
  ragaList.sort((a, b) => ed.collator.compare(sortText(a.name), sortText(b.name)));
  const ix2 = [];
  out.push('<section class="index ix2" style="page: ix2">');
  out.push(`<h1>${esc(S.ragas)}</h1>`);
  out.push(`<p class="ix-note">${esc(S.ragasNote)}</p>`);
  for (const r of ragaList) {
    out.push(`<div class="ix-group raga"><h2 class="ix-raga">${esc(r.name)} <span class="cnt">${esc(num(r.ps.length))}</span></h2>`);
    for (const p of r.ps) {
      const printed = conv(p.raga || '');
      const extra = printed && printed !== r.name ? ` <span class="ix-var">(${esc(printed)})</span>` : '';
      out.push(ixRow(firstLine(ed, p), conv(p.no), pageOf('pada:' + p.idx), extra));
      ix2.push({ padaIdx: p.idx, no: conv(p.no) });
    }
    out.push('</div>');
  }
  out.push('</section>');

  const html = '<!doctype html>\n<html lang="' + ed.lang + '"><head><meta charset="utf-8">' +
    `<title>${esc(bookTitle)} · ${esc(S.editionName)}</title><style>${css(ed, model, parts, bookTitle)}</style></head>` +
    `<body class="ed-${ed.code}">\n` + out.join('\n') + '\n</body></html>\n';

  return { html, model, parts, lines, padInfo, tocRows, ix1, ix2, ragaCount: ragaList.length };
}

function ixRow(first, no, page, extra) {
  return `<div class="ix-row"><span class="ix-fl">${esc(first)}${extra || ''}</span>` +
    `<span class="ix-no">${esc(no)}</span><span class="ix-pg">${page}</span></div>`;
}

function blockHTML(ed, b, where, addLine) {
  const conv = (t) => squash(ed.convert(clean(t)));
  if (!b || typeof b !== 'object') return '';
  if (Array.isArray(b.l)) {
    const ls = b.l.filter((l) => Array.isArray(l) && clean(l[0]).trim());
    if (!ls.length) return '';
    const long = ls.length > 10;
    const rows = ls.map((l, i) => {
      const text = conv(l[0]);
      addLine(`${where} line ${i + 1}`, text);
      const indent = Number(l[1]) > 0 ? ' i1' : '';
      // in a long stanza that may break, keep the first two and the last two lines together
      const avoid = long && (i === 0 || i === ls.length - 2) ? ' ba' : '';
      return `<div class="ln${indent}${avoid}">${verseHTML(text)}</div>`;
    });
    return `<div class="st${long ? ' long' : ''}">${rows.join('')}</div>`;
  }
  const text = conv(b.t || '');
  if (!text) return '';
  addLine(where, text);
  if (b.k === 'c') return `<div class="cl">${esc(text)}</div>`;
  if (b.k === 'n') return `<div class="fn">${esc(text)}</div>`;
  return `<p class="pr">${esc(text)}</p>`; // "p" and any unknown kind with text
}

// ---------------------------------------------------------------------------------------------------------------

function css(ed, model, parts, bookTitle) {
  const faces = fontFaces(ed).map((f) =>
    `@font-face{font-family:"${f.family}";font-weight:${f.weight};font-style:${f.style};` +
    `src:url("${pathToFileURL(f.file).href}") format("truetype");font-display:block}`).join('\n');
  const z = ed.sizes;
  const folioFont = `font-family:${ed.fontStack};font-size:9pt;color:#5c4a3a;`;
  const headFont = `font-family:${ed.fontStack};font-size:8pt;color:#8a7050;`;
  const pageRules = [];
  pageRules.push(`@page front{@top-center{content:${cssString(ed.displayTitle(bookTitle))};${headFont}}}`);
  for (const g of model.groups) {
    const titleParts = g.title.split(/\s+·\s+/).map((t) => squash(ed.convert(t))).filter(Boolean);
    const head = titleParts[titleParts.length - 1] || ed.displayTitle(bookTitle);
    pageRules.push(`@page g${g.n}{@top-center{content:${cssString(head)};${headFont}}}`);
  }
  pageRules.push(`@page ix1{@top-center{content:${cssString(ed.s.firstLines)};${headFont}}}`);
  pageRules.push(`@page ix2{@top-center{content:${cssString(ed.s.ragas)};${headFont}}}`);
  const pgW = TOC_COLS.pg;
  return `
${faces}
@page{size:A5;margin:${PAGE.top}mm ${PAGE.outer}mm ${PAGE.bottom}mm ${PAGE.inner}mm;
  @bottom-center{content:counter(page, ${ed.counterStyle});${folioFont}vertical-align:middle}}
@page cover{@bottom-center{content:none}@top-center{content:none}}
${pageRules.join('\n')}
:root{--maroon:#7b1e1e;--ink:#1f1a17;--soft:#5b4636;--gold:${GOLD};--rule:#dcc9a0}
html{font-family:${ed.fontStack};font-size:${z.body};line-height:${z.lineHeight};color:var(--ink);
  font-kerning:normal;text-rendering:optimizeLegibility;-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0}
h1,h2{font-weight:700;margin:0}
section.cover{page:cover;height:174mm;display:flex;flex-direction:column;align-items:center;text-align:center}
.cover-top{margin-top:16mm}
.cover-title{font-size:26pt;line-height:1.45;font-weight:700;color:var(--maroon);margin:8mm 4mm 5mm}
.cover-ed{margin-top:7mm;font-size:12.5pt;color:var(--soft);line-height:1.6}
.cover-ed .lbl{font-size:9.5pt;color:#8a7050}
.cover-foot{margin-top:auto;font-size:10pt;color:var(--soft)}
.cover-script{font-size:11pt;color:var(--maroon);margin-bottom:1.5mm}
section.front{page:front;break-before:page}
section.front h1,section.index h1{font-size:16pt;color:var(--maroon);text-align:center;margin:2mm 0 5mm;line-height:1.4}
.about{font-size:${ed.code === 'en' ? '9.6pt' : '9.8pt'};line-height:1.5}
.about h1{margin-bottom:3.5mm}
.about p{margin:0 0 2.2mm;text-align:justify;hyphens:manual}
.about .run{font-weight:700;color:var(--maroon)}
.about .date{text-align:right;margin-top:3mm;color:var(--soft)}
table.credits{border-collapse:collapse;margin:0 auto 4mm;font-size:1em}
table.credits th{text-align:right;font-weight:400;color:#8a7050;padding:0.3mm 3mm 0.3mm 0;vertical-align:baseline;white-space:nowrap}
table.credits td{text-align:left;padding:0.3mm 0;vertical-align:baseline}
.preface .pr{text-align:justify}
.toc{margin-top:2mm}
.toc-row{display:flex;align-items:baseline;margin:0 0 1.6mm;break-inside:avoid}
.toc-t{flex:0 1 auto;padding-right:1.5mm}
.toc-lead{flex:1 0 6mm;border-bottom:0.7pt dotted #b59c74;margin-right:1.5mm;transform:translateY(-0.25em)}
.toc-pg{flex:0 0 ${pgW}em;text-align:right;white-space:nowrap}
.toc-sec .toc-t{font-weight:400}
.toc-pre{display:block;font-size:0.82em;color:var(--soft)}
.toc-range{font-size:0.78em;color:#8a7050;white-space:nowrap}
.toc-front{color:var(--maroon)}
.toc-ix{margin-top:4mm}
section.group{break-before:page}
.sec-head{text-align:center;margin:3mm 0 7mm;break-after:avoid;break-inside:avoid}
.sec-head h1{font-size:17pt;line-height:1.45;color:var(--maroon);margin:3mm 2mm 2mm}
.sec-head .pre{display:block;font-size:11pt;font-weight:400;color:var(--soft);margin-bottom:1mm}
.sec-head .main{display:block}
svg.orn{display:block;margin:0 auto}
svg.orn.small{opacity:0.8}
svg.lotus{display:block;margin:0 auto}
.pada{margin:0 0 5.5mm}
.pada.keep{break-inside:avoid}
.pada-head{break-inside:avoid;break-after:avoid;margin-bottom:1.6mm}
.plabel{text-align:center;color:var(--maroon);font-size:0.95em;margin-bottom:0.6mm}
.ph{display:flex;align-items:baseline;border-bottom:0.6pt solid var(--rule);padding-bottom:0.4mm}
.ph h2{flex:1 1 auto;font-size:1em;line-height:1.45;color:var(--maroon)}
.ph .pno{font-weight:700}
.ph .prest{font-weight:400;color:var(--soft)}
.ph .orig{flex:0 0 auto;font-size:${z.small};color:#9a8566;padding-left:3mm;white-space:nowrap}
.st{margin:0 0 2.2mm;break-inside:avoid}
.st.long{break-inside:auto}
.ln{padding-left:2.6em;text-indent:-2.6em;text-align:left}
.ln.i1{padding-left:4.4em}
.ln.ba{break-after:avoid}
.nw{white-space:nowrap}
.cl{text-align:center;color:var(--soft);margin:0.6mm 0 1.6mm;break-after:avoid}
.pr{margin:0 0 2.2mm;text-align:justify;text-indent:1.6em;hyphens:manual;orphans:2;widows:2}
.fn{font-size:0.86em;color:var(--soft);border-top:0.5pt solid var(--rule);margin-top:1mm;padding-top:0.8mm}
section.index{break-before:page;font-size:${z.index};line-height:1.42}
.ix-note{text-align:center;color:var(--soft);font-size:0.9em;margin:-2mm 4mm 4mm}
.ix-group{margin-bottom:2.5mm}
h2.ix-letter,h2.ix-raga{font-size:1.15em;color:var(--maroon);margin:2.5mm 0 1mm;break-after:avoid;
  border-bottom:0.6pt solid var(--rule);padding-bottom:0.3mm}
h2.ix-raga .cnt{font-weight:400;font-size:0.75em;color:#9a8566}
.ix-row{display:flex;align-items:baseline;break-inside:avoid;margin:0 0 0.5mm}
.ix-fl{flex:1 1 auto;padding-left:1.2em;text-indent:-1.2em;padding-right:2mm}
.ix-var{color:#9a8566;font-size:0.9em}
.ix-no{flex:0 0 ${IX_COLS.no}em;text-align:right;white-space:nowrap;color:var(--soft)}
.ix-pg{flex:0 0 ${IX_COLS.pg}em;text-align:right;white-space:nowrap}
`;
}

function writeHTML(file, html) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, html, 'utf8');
}

module.exports = { render, writeHTML, PAGE, IX_COLS, TOC_COLS, clean, squash, buildModel };

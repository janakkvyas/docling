#!/usr/bin/env node
'use strict';
// Typesets the four searchable PDF editions of the book with Chromium (Playwright) and tests their text layer.
//
//   node book/build.js                      all four editions, full book, then the text-layer test
//   node book/build.js --edition gu         one edition (gu, hi, en, ia; a comma list is allowed)
//   node book/build.js --sample 40          only the first 40 padas, written to dist/sample/ (fast iteration)
//   node book/build.js --no-check           skip the text-layer test
//   node book/build.js --keep-html          also copy the HTML of each edition to dist/ (for inspection)
//   node book/build.js --data F --out D     read another book.json and write to another directory (for tests)
//
// Outputs: dist/Vallabh-Yashogan-Madhuri-{Gujarati,Hindi,Hinglish,English-IAST}.pdf and dist/pdf-text-check.txt.
// Exit status 1 when a gating check fails, 2 when the build itself fails. See book/README.md.

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { pathToFileURL } = require('url');

const ROOT = path.resolve(__dirname, '..');
const { EDITIONS, FONT_DIR, fontFaces } = require('./src/editions.js');
const { render, writeHTML, PAGE, squash, truncate, editionLine } = require('./src/html.js');

const MAX_PASSES = 6;
const MM = 72 / 25.4;

function parseArgs(argv) {
  const opts = { editions: ['gu', 'hi', 'en', 'ia'], sample: 0, check: true, keepHtml: false,
    data: path.join(ROOT, 'data', 'book.json'), out: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--edition' || a === '-e') opts.editions = String(argv[++i] || '').split(',').map((s) => s.trim()).filter(Boolean);
    else if (a.startsWith('--edition=')) opts.editions = a.slice(10).split(',').map((s) => s.trim()).filter(Boolean);
    else if (a === '--sample' || a === '-n') opts.sample = parseInt(argv[++i], 10);
    else if (a.startsWith('--sample=')) opts.sample = parseInt(a.slice(9), 10);
    else if (a === '--no-check') opts.check = false;
    else if (a === '--keep-html') opts.keepHtml = true;
    else if (a === '--data') opts.data = path.resolve(argv[++i]);
    else if (a === '--out') opts.out = path.resolve(argv[++i]);
    else if (a === '--help' || a === '-h') {
      console.log(fs.readFileSync(__filename, 'utf8').split('\n').slice(2, 14).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
      process.exit(0);
    } else throw new Error(`unknown argument ${a}`);
  }
  if (!opts.editions.length) throw new Error('no edition given');
  for (const e of opts.editions) if (!EDITIONS[e]) throw new Error(`unknown edition ${e} (use gu, hi, en, ia)`);
  if (Number.isNaN(opts.sample) || opts.sample < 0) throw new Error('--sample needs a positive number');
  return opts;
}

// Counts from the Summary of VERIFICATION.md, if the file exists (never typed in by hand).
function readVerification() {
  const file = path.join(ROOT, 'VERIFICATION.md');
  if (!fs.existsSync(file)) return { found: false };
  const text = fs.readFileSync(file, 'utf8');
  const summary = text.split(/^## /m).find((s) => /^Summary\b/.test(s)) || '';
  const int = (s) => Number(String(s).replace(/[,\s]/g, ''));
  const one = (re) => { const m = summary.match(re); return m ? int(m[1]) : null; };
  const pages = summary.match(/Pages settled:\s*\**\s*([\d,]+)\s*\**\s*of\s*\**\s*([\d,]+)/i);
  const counts = {
    pages: pages ? int(pages[1]) : null,
    ofPages: pages ? int(pages[2]) : null,
    words: one(/words in the settled text:\s*\**\s*([\d,]+)/i),
    uncertain: one(/Readings still marked uncertain[^:]*:\s*\**\s*([\d,]+)/i),
  };
  const missing = Object.entries(counts).filter(([, v]) => v === null || Number.isNaN(v)).map(([k]) => k);
  return { found: true, counts, missing };
}

function verificationSentence(ed, ver) {
  if (!ver.found || ver.missing.length) return '';
  const c = ver.counts;
  const fmt = (v) => ed.num(ed.group(v));
  return ed.s.verification({ all: c.pages === c.ofPages, pages: fmt(c.pages), ofPages: fmt(c.ofPages),
    words: fmt(c.words), uncertain: fmt(c.uncertain), uncertainN: c.uncertain });
}

function python(args) {
  const r = spawnSync('python3', [path.join(__dirname, 'pdftool.py'), ...args],
    { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (r.error) throw r.error;
  return r;
}

function readDests(pdf) {
  const r = python(['dests', pdf]);
  if (r.status !== 0) throw new Error(`pdftool dests: ${r.stderr}`);
  return JSON.parse(r.stdout);
}

// The page of every anchor, from the named destinations Chromium wrote (one per link target). The contents page
// has no link pointing at it: it is the first page that carries the contents' links.
function pagesFromDests(info, rendered) {
  const pages = {};
  const missing = [];
  for (const part of rendered.parts) {
    const name = 'part-' + part.key;
    if (part.key === 'contents') {
      const lp = info.linkPages.part || [];
      if (lp.length) pages[name] = lp[0];
      else missing.push(name);
    } else if (info.dests[name]) pages[name] = info.dests[name].page;
    else missing.push(name);
  }
  for (const p of rendered.padInfo) {
    const name = 'pd-' + p.idx;
    if (info.dests[name]) pages[name] = info.dests[name].page;
    else missing.push(name);
  }
  if (missing.length) throw new Error(`no named destination for ${missing.slice(0, 10).join(', ')}` +
    (missing.length > 10 ? ` and ${missing.length - 10} more` : ''));
  return pages;
}

function samePages(a, b) {
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => a[k] === b[k]);
}

// y of a named destination, from the top of the page. Chromium's destinations leave out the page margin.
function destTop(info, name) {
  const d = info.dests[name];
  if (!d) return PAGE.top * MM;
  return Math.max(0, info.pageHeight - d.y + PAGE.top * MM - 2);
}

function outlineSpec(ed, rendered, pages, info) {
  const items = [];
  for (const part of rendered.parts) {
    const page = pages['part-' + part.key];
    const isSection = part.group != null;
    const children = isSection ? rendered.padInfo.filter((p) => p.group === part.group) : [];
    const letters = part.key === 'ix1' ? rendered.letters : [];
    items.push({ level: 1, title: part.title, page, top: PAGE.top * MM, part: part.key,
      collapse: children.length > 0 || letters.length > 0 });
    for (const p of children) {
      const label = p.num || p.no;
      items.push({ level: 2, title: `${label} · ${truncate(p.first, 60)}`, page: pages['pd-' + p.idx],
        top: destTop(info, 'pd-' + p.idx), pada: p.idx });
    }
    letters.forEach((l, n) => {
      const name = 'ixl-' + n;
      items.push({ level: 2, title: l, page: info.dests[name] ? info.dests[name].page : page, top: destTop(info, name) });
    });
  }
  return items;
}

// How many of Chromium's own pada bookmarks were wrong (for the report; the outline is replaced).
function chromiumOutlineNote(info, rendered, pages) {
  const level2 = [];
  let inSection = false;
  const sectionTitles = new Set(rendered.parts.filter((p) => p.group != null).map((p) => p.title.replace(/\s+/g, '')));
  for (const [lvl, title, page] of info.outline) {
    if (lvl === 1) inSection = sectionTitles.has(String(title).replace(/\s+/g, ''));
    else if (lvl === 2 && inSection) level2.push({ title, page });
  }
  if (level2.length !== rendered.padInfo.length) {
    return `Chromium's own outline (replaced): ${level2.length} pada bookmarks for ${rendered.padInfo.length} padas.`;
  }
  let wrongPage = 0;
  let wrongTitle = 0;
  rendered.padInfo.forEach((p, i) => {
    if (level2[i].page !== pages['pd-' + p.idx]) wrongPage++;
    if (String(level2[i].title).replace(/\s+/g, '') !== p.heading.replace(/\s+/g, '')) wrongTitle++;
  });
  return `Chromium's own outline (replaced by finalize): ${wrongPage} of ${level2.length} pada bookmarks on a ` +
    `different page from the pada's named destination, ${wrongTitle} with a garbled title.`;
}

async function buildEdition(browser, book, ed, opts, ver, dirs) {
  const verText = verificationSentence(ed, ver);
  const tag = ed.code + (opts.sample ? '-sample' : '');
  const htmlFile = path.join(dirs.work, `${tag}.html`);
  const passPdf = path.join(dirs.work, `${tag}.pass.pdf`);
  const outPdf = path.join(dirs.out, ed.fileName + (opts.sample ? '-sample' : '') + '.pdf');
  let pages = {};
  let rendered = null;
  let info = null;
  let converged = false;
  const page = await browser.newPage();
  for (let pass = 1; pass <= MAX_PASSES; pass++) {
    const t0 = Date.now();
    rendered = render(book, ed, { pages, sample: opts.sample, verificationText: verText });
    writeHTML(htmlFile, rendered.html);
    await page.goto(pathToFileURL(htmlFile).href, { waitUntil: 'load' });
    await page.evaluate(async (faces) => {
      await Promise.all(faces.map((f) => document.fonts.load(`${f.style} ${f.weight} 12pt "${f.family}"`)));
      await document.fonts.ready;
    }, fontFaces(ed).map((f) => ({ family: f.family, weight: f.weight, style: f.style })));
    const failed = await page.evaluate(() => [...document.fonts].filter((f) => f.status === 'error').map((f) => f.family));
    if (failed.length) throw new Error(`fonts did not load: ${failed.join(', ')} (font directory ${FONT_DIR})`);
    await page.pdf({ path: passPdf, preferCSSPageSize: true, printBackground: true, outline: true, tagged: true });
    info = readDests(passPdf);
    const next = pagesFromDests(info, rendered);
    console.log(`  ${ed.code} pass ${pass}: ${info.pages} pages, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    if (pass > 1 && samePages(next, pages)) { converged = true; pages = next; break; }
    pages = next;
  }
  await page.close();
  if (!converged) throw new Error(`${ed.code}: page numbers did not settle after ${MAX_PASSES} passes`);
  fs.copyFileSync(passPdf, outPdf);
  if (opts.keepHtml) fs.copyFileSync(htmlFile, path.join(dirs.out, ed.fileName + (opts.sample ? '-sample' : '') + '.html'));

  // metadata and outline
  const conv = (t) => squash(ed.convert(String(t || '').replace(/⟨\?⟩/g, '')));
  const meta = book.meta || {};
  const title = ed.displayTitle(conv(meta.title));
  const author = ed.displayName(conv(meta.editor));
  const outline = outlineSpec(ed, rendered, pages, info);
  const specFile = path.join(dirs.work, `${tag}.finalize.json`);
  fs.writeFileSync(specFile, JSON.stringify({
    meta: {
      title: `${title} (${ed.s.editionName})`,
      author,
      subject: [ed.s.scriptLine, ed.displayName(conv(meta.publisher)), editionLine(ed, meta)].filter(Boolean).join(' · '),
      keywords: [title, author, ed.displayName(conv(meta.publisher)), ed.s.editionName].filter(Boolean).join('; '),
      creator: 'yashogan_madhuri/book/build.js (Chromium via Playwright)',
      lang: ed.lang,
    },
    left: PAGE.inner * MM,
    outline: outline.map((o) => [o.level, o.title, o.page, o.top, !!o.collapse]),
  }), 'utf8');
  const fin = python(['finalize', outPdf, specFile]);
  if (fin.status !== 0) throw new Error(`finalize: ${fin.stderr}`);
  const finInfo = JSON.parse(fin.stdout.trim().split('\n').pop());

  // manifest for the test
  const manifest = {
    roman: !!ed.roman,
    probes: searchProbes(rendered.lines),
    edition: `${ed.s.editionName} (${ed.code})`,
    pdf: outPdf,
    lang: ed.lang,
    geometry: PAGE,
    partPages: Object.fromEntries(rendered.parts.map((p) => [p.key, pages['part-' + p.key]])),
    parts: rendered.parts.map((p) => ({ key: p.key, title: p.title, group: p.group == null ? null : p.group,
      lead: p.lead || '' })),
    tocRows: rendered.tocRows,
    lines: rendered.lines,
    padas: rendered.padInfo,
    ix1: rendered.ix1,
    ix2: rendered.ix2,
    outline: outline.map((o) => ({ level: o.level, title: o.title, page: o.page, part: o.part, pada: o.pada })),
    runningHeads: rendered.runningHeads,
    digits: ed.num('0123456789'),
    chromiumOutline: chromiumOutlineNote(info, rendered, pages),
    finalize: `finalize (book/pdffix.py): ${finInfo.mergedSpans} ActualText groups merged, ` +
      `${finInfo.removedTextObjects} text objects outside the body clip removed (${finInfo.pagesChanged} pages ` +
      `changed); ${finInfo.degenerateLinksRemoved} zero-height link fragments removed.`,
  };
  const manifestFile = path.join(dirs.work, `${tag}.manifest.json`);
  fs.writeFileSync(manifestFile, JSON.stringify(manifest), 'utf8');
  return { ed, outPdf, manifestFile, pages, rendered };
}

// Words a reader would search for, read from the printed verse lines (nothing here knows the book): the most
// frequent pair of words, and the first word that holds each letter beyond ASCII (for IAST: ā ś ṃ m̐ ḥ ṛ …), as NFC.
// The test searches the PDF for each with PDFium, as typed: precomposed letters, combining marks only where
// Unicode has no precomposed letter.
function searchProbes(lines) {
  const verse = lines.filter((l) => / line \d+$/.test(l.where)).map((l) => l.text.normalize('NFC'));
  const pairs = new Map();
  const byLetter = new Map();
  for (const text of verse) {
    const words = text.split(/\s+/).filter((w) => /^[\p{L}\p{M}]+$/u.test(w));
    words.forEach((w, i) => {
      if (i + 1 < words.length) pairs.set(w + ' ' + words[i + 1], (pairs.get(w + ' ' + words[i + 1]) || 0) + 1);
      // a letter: a base character with the combining marks that follow it
      for (const letter of w.match(/\p{L}\p{M}*/gu) || []) {
        if (/[^\x00-\x7f]/.test(letter) && !byLetter.has(letter)) byLetter.set(letter, w);
      }
    });
  }
  const top = [...pairs].sort((a, b) => b[1] - a[1])[0];
  // Gujarati and Devanagari letters are many; the probes are for the Roman letters with marks
  const marked = [...byLetter].filter(([letter]) => /^[\p{Script=Latin}]/u.test(letter)).map(([, w]) => w);
  return [...new Set((top ? [top[0]] : []).concat(marked))];
}

// The tools the build and the test need, with what to do when one is missing.
function preflight() {
  const problems = [];
  const py = spawnSync('python3', ['-c', 'import pymupdf, pypdfium2'], { encoding: 'utf8' });
  if (py.error || py.status !== 0) problems.push('Python packages missing: pip install pymupdf pypdfium2');
  for (const tool of ['pdftotext', 'pdffonts']) {
    const r = spawnSync(tool, ['-v'], { encoding: 'utf8' });
    if (r.error) problems.push(`${tool} not found: install poppler-utils`);
  }
  try {
    require.resolve('playwright');
  } catch (e) {
    problems.push('Node module playwright not found (npm install playwright; npx playwright install chromium)');
  }
  if (problems.length) throw new Error(problems.join('\n'));
  const v = python(['versions']);
  return v.status === 0 ? JSON.parse(v.stdout) : {};
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const versions = preflight();
  const book = JSON.parse(fs.readFileSync(opts.data, 'utf8'));
  const ver = readVerification();
  const warnings = [];
  if (!ver.found) warnings.push('VERIFICATION.md not found: the about page gives no verification counts');
  else if (ver.missing.length) warnings.push(`VERIFICATION.md: could not read ${ver.missing.join(', ')} from its Summary; the about page gives no counts`);
  for (const f of Object.values(EDITIONS).flatMap((e) => fontFaces(e))) {
    if (!fs.existsSync(f.file)) throw new Error(`font file missing: ${f.file} (set YM_FONT_DIR)`);
  }
  const dirs = {
    out: opts.out || path.join(ROOT, 'dist', opts.sample ? 'sample' : ''),
    work: opts.out ? path.join(opts.out, 'work') : path.join(__dirname, 'build'),
  };
  fs.mkdirSync(dirs.out, { recursive: true });
  fs.mkdirSync(dirs.work, { recursive: true });

  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  versions.chromium = `Chromium ${browser.version()} (Playwright ${require('playwright/package.json').version})`;
  const built = [];
  try {
    for (const code of opts.editions) {
      console.log(`${EDITIONS[code].fileName}${opts.sample ? ` (sample: first ${opts.sample} padas)` : ''}`);
      const r = await buildEdition(browser, book, EDITIONS[code], opts, ver, dirs);
      for (const w of r.rendered.model.warnings) if (!warnings.includes(w)) warnings.push(w);
      built.push(r);
      console.log(`  -> ${path.relative(ROOT, r.outPdf)} (${(fs.statSync(r.outPdf).size / 1048576).toFixed(2)} MB)`);
    }
  } finally {
    await browser.close();
  }

  if (!opts.check) {
    for (const w of warnings) console.warn('warning: ' + w);
    return 0;
  }
  const reportFile = path.join(dirs.out, 'pdf-text-check.txt');
  const sections = [
    'Text-layer and page-number test of the PDF editions (book/build.js, book/pdftool.py)',
    `Built ${new Date().toISOString().replace('T', ' ').slice(0, 16)} UTC from ${path.relative(ROOT, opts.data)}` +
      (opts.sample ? ` — SAMPLE of the first ${opts.sample} padas` : '') + '.',
    'Gating checks of DESIGN.md / research/APP_RESEARCH.md §6.2: 1 pdftotext -raw, 2 PDFium text, 3 PDFium search,',
    '4 pdffonts; 5 (MuPDF) is reported only. Also gating: every pada heading and every part found where the build',
    'put it; every page number printed in the contents and in both indexes read back from the PDF and checked',
    'against the page on which that heading is found; bookmarks; metadata; page size; typography checks.',
    `Tools: ${[versions.chromium, versions.poppler, versions.pdfium, versions.pymupdf].filter(Boolean).join('; ')}.`,
    '',
  ];
  if (warnings.length) sections.push('Warnings:', ...warnings.map((w) => '  - ' + w), '');
  let ok = true;
  const summaries = [];
  for (const b of built) {
    const part = path.join(dirs.work, `${b.ed.code}${opts.sample ? '-sample' : ''}.report.txt`);
    console.log(`checking ${path.relative(ROOT, b.outPdf)} …`);
    const r = python(['check', b.manifestFile, part]);
    if (r.status !== 0 && r.status !== 1) throw new Error(`check crashed for ${b.ed.code}:\n${r.stderr}`);
    const summary = JSON.parse(r.stdout.trim().split('\n').pop());
    summaries.push(summary);
    ok = ok && summary.ok;
    sections.push(fs.readFileSync(part, 'utf8'));
    for (const [name, c] of Object.entries(summary.checks)) {
      console.log(`  ${c.ok ? 'PASS' : (c.gating ? 'FAIL' : 'note')} ${name}: ${c.passed}/${c.total}`);
    }
    console.log(`  ${summary.pages} pages, ${(summary.bytes / 1048576).toFixed(2)} MB`);
  }
  sections.push(ok ? 'OVERALL: all gating checks passed for every edition built.'
    : 'OVERALL: A GATING CHECK FAILED (see above).');
  fs.writeFileSync(reportFile, sections.join('\n') + '\n', 'utf8');
  console.log(`report: ${path.relative(ROOT, reportFile)}`);
  for (const s of summaries) console.log(`  ${path.basename(s.pdf)}: ${s.pages} pages, ${(s.bytes / 1048576).toFixed(2)} MB, ${s.ok ? 'pass' : 'FAIL'}`);
  for (const w of warnings) console.warn('warning: ' + w);
  if (!ok) console.error('A gating check failed.');
  return ok ? 0 : 1;
}

main().then((code) => process.exit(code), (err) => { console.error(err.stack || String(err)); process.exit(2); });

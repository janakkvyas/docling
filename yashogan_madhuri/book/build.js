#!/usr/bin/env node
'use strict';
// Typesets the three searchable PDF editions of the book with Chromium (Playwright) and tests their text layer.
//
//   node book/build.js                      all three editions, full book, then the text-layer test
//   node book/build.js --edition gu         one edition (gu, hi, en; a comma list is allowed)
//   node book/build.js --sample 40          only the first 40 padas, written to dist/sample/ (fast iteration)
//   node book/build.js --no-check           skip the text-layer test (the build still exits 0)
//
// Outputs: dist/Vallabh-Yashogan-Madhuri-{Gujarati,Hindi,Hinglish}.pdf and dist/pdf-text-check.txt.
// Exit status 1 when a gating check fails. See book/README.md.

const fs = require('fs');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const { pathToFileURL } = require('url');

const ROOT = path.resolve(__dirname, '..');
const { EDITIONS, FONT_DIR, fontFaces } = require('./src/editions.js');
const { render, writeHTML, PAGE, IX_COLS, TOC_COLS, squash } = require('./src/html.js');

const MAX_PASSES = 5;

function parseArgs(argv) {
  const opts = { editions: ['gu', 'hi', 'en'], sample: 0, check: true, keep: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--edition' || a === '-e') opts.editions = argv[++i].split(',').map((s) => s.trim()).filter(Boolean);
    else if (a.startsWith('--edition=')) opts.editions = a.slice(10).split(',');
    else if (a === '--sample' || a === '-n') opts.sample = parseInt(argv[++i], 10);
    else if (a.startsWith('--sample=')) opts.sample = parseInt(a.slice(9), 10);
    else if (a === '--no-check') opts.check = false;
    else if (a === '--help' || a === '-h') {
      console.log(fs.readFileSync(__filename, 'utf8').split('\n').slice(2, 11).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
      process.exit(0);
    } else throw new Error(`unknown argument ${a}`);
  }
  for (const e of opts.editions) if (!EDITIONS[e]) throw new Error(`unknown edition ${e} (use gu, hi, en)`);
  if (Number.isNaN(opts.sample) || opts.sample < 0) throw new Error('--sample needs a positive number');
  return opts;
}

// Counts from the Summary of VERIFICATION.md, if the file exists (never typed in by hand).
function readVerification() {
  const file = path.join(ROOT, 'VERIFICATION.md');
  if (!fs.existsSync(file)) return { found: false };
  const text = fs.readFileSync(file, 'utf8');
  const summary = (text.split(/^## /m).find((s) => /^Summary\b/.test(s)) || '');
  const n = (re) => { const m = summary.match(re); return m ? Number(m[1].replace(/,/g, '')) : null; };
  const pages = summary.match(/Pages settled:\s*\**\s*([\d,]+)\s*\**\s*of\s*\**\s*([\d,]+)/i);
  const counts = {
    pages: pages ? Number(pages[1].replace(/,/g, '')) : null,
    ofPages: pages ? Number(pages[2].replace(/,/g, '')) : null,
    words: n(/words in the settled text:\s*\**\s*([\d,]+)/i),
    uncertain: n(/Readings still marked uncertain[^:]*:\s*\**\s*([\d,]+)/i),
  };
  const missing = Object.entries(counts).filter(([, v]) => v === null).map(([k]) => k);
  return { found: true, counts, missing };
}

function verificationSentence(ed, ver) {
  if (!ver.found || ver.missing.length) return '';
  const fmt = (v) => ed.num(new Intl.NumberFormat('en-IN').format(v));
  const c = ver.counts;
  return ed.s.verification({ pages: fmt(c.pages), ofPages: fmt(c.ofPages), words: fmt(c.words), uncertain: fmt(c.uncertain) });
}

function python(args, opts) {
  const r = spawnSync('python3', [path.join(__dirname, 'pdftool.py'), ...args], Object.assign({ encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024 }, opts || {}));
  if (r.error) throw r.error;
  return r;
}

function readOutline(pdf) {
  const r = python(['outline', pdf]);
  if (r.status !== 0) throw new Error(`outline: ${r.stderr}`);
  return JSON.parse(r.stdout);
}

// Map the PDF outline of a pass to the page of every part and pada.
function pagesFromOutline(outline, rendered) {
  const toc = outline.toc;
  const level1 = toc.map((t, i) => [i, t]).filter(([, t]) => t[0] === 1);
  const parts = rendered.parts;
  const norm = (s) => String(s).replace(/\s+/g, '');
  if (level1.length !== parts.length || level1.some(([, t], k) => norm(t[1]) !== norm(parts[k].title))) {
    throw new Error('the outline does not match the parts of the book:\n  outline: ' +
      level1.map(([, t]) => t[1]).join(' | ') + '\n  parts:   ' + parts.map((p) => p.title).join(' | '));
  }
  const pages = {};
  level1.forEach(([i, t], k) => {
    const part = parts[k];
    pages['part:' + part.key] = t[2];
    if (part.group == null) return;
    const children = [];
    for (let j = i + 1; j < toc.length && toc[j][0] !== 1; j++) if (toc[j][0] === 2) children.push(toc[j]);
    const padas = rendered.padInfo.filter((p) => p.group === part.group);
    if (children.length !== padas.length) {
      throw new Error(`section ${part.title}: ${children.length} pada bookmarks for ${padas.length} padas`);
    }
    padas.forEach((p, n) => {
      if (norm(children[n][1]) !== norm(p.heading)) {
        throw new Error(`bookmark “${children[n][1]}” does not match heading “${p.heading}” (${p.where})`);
      }
      pages['pada:' + p.idx] = children[n][2];
    });
  });
  return pages;
}

function samePages(a, b) {
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => a[k] === b[k]);
}

async function buildEdition(browser, book, ed, opts, ver, dirs) {
  const verText = verificationSentence(ed, ver);
  const htmlFile = path.join(dirs.work, `${ed.code}${opts.sample ? '-sample' : ''}.html`);
  const passPdf = path.join(dirs.work, `${ed.code}${opts.sample ? '-sample' : ''}.pass.pdf`);
  const outPdf = path.join(dirs.out, ed.fileName + (opts.sample ? '-sample' : '') + '.pdf');
  let pages = {};
  let rendered = null;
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
    const failed = await page.evaluate(() => [...document.fonts].filter((f) => f.status !== 'loaded').map((f) => f.family));
    if (failed.length) throw new Error(`fonts did not load: ${failed.join(', ')} (font directory ${FONT_DIR})`);
    await page.pdf({ path: passPdf, preferCSSPageSize: true, printBackground: true, outline: true, tagged: true });
    const outline = readOutline(passPdf);
    const next = pagesFromOutline(outline, rendered);
    console.log(`  ${ed.code} pass ${pass}: ${outline.pages} pages, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    if (pass > 1 && samePages(next, pages)) { converged = true; break; }
    pages = next;
  }
  await page.close();
  if (!converged) throw new Error(`${ed.code}: page numbers did not settle after ${MAX_PASSES} passes`);
  fs.copyFileSync(passPdf, outPdf);

  // metadata (title, author, subject, keywords, language) by an incremental update
  const conv = (t) => squash(ed.convert(String(t || '').replace(/⟨\?⟩/g, '')));
  const meta = book.meta || {};
  const title = ed.displayTitle(conv(meta.title));
  const metaFile = path.join(dirs.work, `${ed.code}.meta.json`);
  fs.writeFileSync(metaFile, JSON.stringify({
    title: `${title} (${ed.s.editionName})`,
    author: ed.displayName(conv(meta.editor)),
    subject: [ed.s.scriptLine, conv(meta.publisher), conv(meta.edition)].filter(Boolean).join(' · '),
    keywords: [title, ed.displayName(conv(meta.editor)), ed.displayName(conv(meta.publisher)), ed.s.editionName]
      .filter(Boolean).join('; '),
    creator: 'yashogan_madhuri/book/build.js (Chromium via Playwright)',
    lang: ed.lang,
  }), 'utf8');
  const fin = python(['finalize', outPdf, metaFile]);
  if (fin.status !== 0) throw new Error(`finalize: ${fin.stderr}`);

  // manifest for the text-layer test
  const em = (pt) => pt; // helper for readability below
  const mmToPt = 72 / 25.4;
  const right = (PAGE.width - PAGE.outer) * mmToPt;
  const ixEm = parseFloat(ed.sizes.index);
  const bodyEm = parseFloat(ed.sizes.body);
  const firstPadaOf = {};
  for (const p of rendered.padInfo) if (firstPadaOf[p.group] == null) firstPadaOf[p.group] = p.idx;
  const manifest = {
    edition: `${ed.s.editionName} (${ed.code})`,
    pdf: outPdf,
    lang: ed.lang,
    geometry: PAGE,
    bodyStart: pages['part:g1'] || 1,
    outlineParts: Object.fromEntries(rendered.parts.map((p) => [p.key, pages['part:' + p.key]])),
    parts: rendered.parts.map((p) => ({ key: p.key, title: p.title, group: p.group == null ? null : p.group })),
    tocRows: rendered.tocRows.map((r) => ({ title: r.title, firstPada: r.group == null ? null : firstPadaOf[r.group] })),
    columns: {
      toc: { pg: [right - em(TOC_COLS.pg * bodyEm) - 1, right + 2] },
      ix: {
        no: [right - (IX_COLS.pg + IX_COLS.no) * ixEm - 1, right - IX_COLS.pg * ixEm - 1],
        pg: [right - IX_COLS.pg * ixEm - 1, right + 2],
      },
    },
    lines: rendered.lines,
    padas: rendered.padInfo,
    ix1: rendered.ix1,
    ix2: rendered.ix2,
  };
  const manifestFile = path.join(dirs.work, `${ed.code}${opts.sample ? '-sample' : ''}.manifest.json`);
  fs.writeFileSync(manifestFile, JSON.stringify(manifest), 'utf8');
  return { ed, outPdf, manifestFile, pages, rendered };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const book = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'book.json'), 'utf8'));
  const ver = readVerification();
  const warnings = [];
  if (!ver.found) warnings.push('VERIFICATION.md not found: the about page gives no verification counts');
  else if (ver.missing.length) warnings.push(`VERIFICATION.md: could not read ${ver.missing.join(', ')} from its Summary; the about page gives no counts`);
  for (const f of Object.values(EDITIONS).flatMap((e) => fontFaces(e))) {
    if (!fs.existsSync(f.file)) throw new Error(`font file missing: ${f.file} (set YM_FONT_DIR)`);
  }
  const dirs = {
    out: path.join(ROOT, 'dist', opts.sample ? 'sample' : ''),
    work: path.join(__dirname, 'build'),
  };
  fs.mkdirSync(dirs.out, { recursive: true });
  fs.mkdirSync(dirs.work, { recursive: true });

  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const built = [];
  try {
    for (const code of opts.editions) {
      console.log(`${EDITIONS[code].fileName}${opts.sample ? ` (sample: first ${opts.sample} padas)` : ''}`);
      const r = await buildEdition(browser, book, EDITIONS[code], opts, ver, dirs);
      for (const w of r.rendered.model.warnings) warnings.push(`${code}: ${w}`);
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
    `Built ${new Date().toISOString().replace('T', ' ').slice(0, 16)} UTC from data/book.json` +
      (opts.sample ? ` — SAMPLE of the first ${opts.sample} padas` : '') + '.',
    'Gating checks (DESIGN.md, research/APP_RESEARCH.md §6.2): 1 pdftotext -raw, 2 PDFium text, 3 PDFium search,',
    '4 pdffonts; plus the page numbers of the contents and both indexes read back from the PDF, the bookmarks and',
    'the metadata. Check 5 (MuPDF) is reported only.',
    '',
  ];
  if (warnings.length) sections.push('Warnings:', ...warnings.map((w) => '  - ' + w), '');
  let ok = true;
  for (const b of built) {
    const part = path.join(dirs.work, `${b.ed.code}.report.txt`);
    console.log(`checking ${path.relative(ROOT, b.outPdf)} …`);
    const r = python(['check', b.manifestFile, part]);
    if (r.status !== 0 && r.status !== 1) {
      throw new Error(`check crashed for ${b.ed.code}:\n${r.stderr}`);
    }
    const summary = JSON.parse(r.stdout.trim().split('\n').pop());
    ok = ok && summary.ok;
    sections.push(fs.readFileSync(part, 'utf8'));
    for (const [name, c] of Object.entries(summary.checks)) {
      console.log(`  ${c.ok ? 'PASS' : (c.gating ? 'FAIL' : 'note')} ${name}: ${c.passed}/${c.total}`);
    }
    console.log(`  ${summary.pages} pages, ${(summary.bytes / 1048576).toFixed(2)} MB; widowed headings: ${summary.widowed}`);
  }
  sections.push(ok ? 'OVERALL: all gating checks passed for every edition built.'
    : 'OVERALL: A GATING CHECK FAILED (see above).');
  fs.writeFileSync(reportFile, sections.join('\n') + '\n', 'utf8');
  console.log(`report: ${path.relative(ROOT, reportFile)}`);
  for (const w of warnings) console.warn('warning: ' + w);
  if (!ok) console.error('A gating check failed.');
  return ok ? 0 : 1;
}

main().then((code) => process.exit(code), (err) => { console.error(err.stack || String(err)); process.exit(2); });

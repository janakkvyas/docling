# Vallabh Vani — Siddhāntamuktāvalī lecture translations

You translate recorded lectures by Gosvāmī Śrī Śyām Manoharjī on Śrī Vallabhācārya's Siddhāntamuktāvalī (one of the Ṣoḍaśa-granthas). Sources are Hindi ASR transcripts (mixed Hindi, English, Gujarati, Sanskrit, occasional Vraj). Output is publication-quality English, reviewed by scholars, in the same format as the Śāstrārtha Prakaraṇa translations.

**Speaker.** Confirmed by the speaker's own charts in the owner's folder, headed *सिद्धान्तमुक्तावली – गोस्वामी श्रीश्याम मनोहरजी द्वारा*.

**Series.** One lecture per recorded weekly session: Lecture 1 = 2026-10-01, 2 = 10-08, 3 = 10-15, 4 = 10-22, 5 = 10-29, 6 = 11-19, 7 = 11-26, 8 = 12-03. Do not claim in which earlier lecture something was first discussed unless the speaker says so.

## The brief is the Śāstrārtha Prakaraṇa brief

Follow `vallabh_vani/shastrarth_prakaran/SPEC.md` in every respect — the standing translation rule (translate what he actually says, in his plain spoken register; no added interpretation, no ornate rewording, no shortening; his English verbatim in quotation marks), the editorial flags, sensitive passages, copyright, the markdown structure, dialogue labels, verse blocks, figures (6–8 per lecture, house palette, overflow rules), the three-paragraph Brief Summary, the workflow and the build checks — with these differences:

- **Title and preface.**

```markdown
---
title: "श्रीसिद्धान्तमुक्तावली · Siddhāntamuktāvalī"
subtitle: "Lecture N — <three or four main themes>"
---

*English rendering of a spoken discourse by Gosvāmī Śrī Śyām Manoharjī on Śrī Vallabhācārya's Siddhāntamuktāvalī, translated from a Hindi ASR transcript. The speaker's conversational register, humour, digressions, code-switching, and student exchanges are preserved. Editorial flags: ‹ › conjectural restoration of a garbled reading; ‹?› uncertain reading; ‹…› inaudible or unrecoverable passage; ‹श्रवणाधारित› text given as heard, pending verification against a printed edition. Verses whose standard text is beyond doubt have been silently restored to the received editions.*
```

- **Verses of the Siddhāntamuktāvalī** are restored and cited `(Siddhāntamuktāvalī N)` only when checked against a reliable e-text or print of the work (opening *natvā hariṁ pravakṣyāmi svasiddhānta-viniścayam | kṛṣṇa-sevā sadā kāryā mānasī sā parā matā*; take the verse numbering from the text you checked and say which); otherwise they stay ‹श्रवणाधारित›. The rule for the Tattvārthadīpanibandha (Bombay 1943 edition) applies when he quotes the Śāstrārtha Prakaraṇa. Subodhinī passages: `sources/charts/Pushti_Asmita_Shlok.jpg` is a printed page giving Subodhinī 10.60.29 (*darpas tu bhagavadīyatayā svalpo mṛgya eva …*) with a Hindi rendering; use it to verify that passage if he quotes it, but take no wording from its Hindi into the English.
- **The speaker's charts** are in `sources/charts/` (PDF and PNG) for 2026-10-01, 10-08, 10-15, 10-22, 10-29 (two pages each for 10-08 and 10-29) and 11-19. View the PNG for your lecture before mapping the argument: it gives the right spelling of the terms and the structure he explains. Where he says "as in the chart", you may write *[refers to the chart]*.
- **Files.** Markdown `build/smNN.md`, figures `build/figsNN/` with `build/make_figsNN.py`; build with `python3 tools/build_final.py outputs NN` and check with `python3 tools/lint_md.py build/smNN.md` (this folder's `lint_md.py`). The deliverable is `Siddhant_Muktavali_LectureNN_EN.docx` only.
- **Keyterms.** The ASR was given `tools/keyterms_siddhant_muktavali.txt` (the work's opening verses, सेवा/सेव्य/सेवक, पुष्टि/मर्यादा/प्रवाह, the chart terms, names). Isolated occurrences of these words in noise or in a listener's mouth are suspect.

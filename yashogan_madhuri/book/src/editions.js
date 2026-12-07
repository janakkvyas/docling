'use strict';
// The four editions: script conversion, digits, sorting, fonts, and the editorial wording written for each
// edition in its own language. Kirtan text never appears here: it comes only from data/book.json through
// lib/translit.js.

const path = require('path');
const T = require('../../lib/translit.js');

const FONT_DIR = process.env.YM_FONT_DIR || '/usr/share/fonts/truetype/noto';

// @font-face families. Private names, so that no installed font of the same name is ever picked up instead.
const FONTS = {
  gu: { family: 'YM Gujarati', regular: 'NotoSerifGujarati-Regular.ttf', bold: 'NotoSerifGujarati-Bold.ttf',
    name: 'Noto Serif Gujarati' },
  hi: { family: 'YM Devanagari', regular: 'NotoSerifDevanagari-Regular.ttf', bold: 'NotoSerifDevanagari-Bold.ttf',
    name: 'Noto Serif Devanagari' },
  la: { family: 'YM Latin', regular: 'NotoSerif-Regular.ttf', bold: 'NotoSerif-Bold.ttf',
    italic: 'NotoSerif-Italic.ttf', name: 'Noto Serif' },
};

function digitsIn(zero) {
  return (value) => String(value).replace(/[0-9]/g, (d) => String.fromCharCode(zero + Number(d)));
}

// Title case for the book title and names on the title page of the Hinglish edition (never for kirtan text).
function titleCase(text) {
  return text.replace(/(^|[\s(“‘"'–-])(\p{Ll})/gu, (m, pre, ch) => pre + ch.toUpperCase());
}

const GROUPED = (locale) => (n) => new Intl.NumberFormat(locale, { useGrouping: true }).format(n);

const EDITIONS = {
  gu: {
    code: 'gu',
    lang: 'gu',
    own: null, // the language of the data's own notes and edition line printed as written (meta.edition_hi …)
    roman: false,
    guideLead: null, // the editions that carry the guide to the English letters, and the spelling that leads in it
    fileName: 'Vallabh-Yashogan-Madhuri-Gujarati',
    convert: (gu) => gu,
    num: digitsIn(0x0ae6),
    group: GROUPED('en-IN'),
    counterStyle: 'gujarati',
    collator: new Intl.Collator('gu'),
    fonts: [FONTS.gu, FONTS.la],
    latinSizeAdjust: '88%',
    fontStack: '"YM Gujarati", "YM Latin", serif',
    sizes: { body: '12pt', small: '8.6pt', index: '10.2pt', lineHeight: 1.6 },
    // characters of a full text line and per em, for estimating rendered heights (measured in Chromium: verse
    // lines of up to 74 characters never turn over)
    charsPerLine: 72,
    charsPerEm: 2.6,
    displayTitle: (t) => t,
    displayName: (t) => t,
    s: {
      editionName: 'ગુજરાતી',
      scriptLine: 'ગુજરાતી લિપિ',
      editedBy: 'સંપાદક',
      about: 'આ આવૃત્તિ વિશે',
      contents: 'અનુક્રમ',
      firstLines: 'પ્રથમ પંક્તિની અનુક્રમણિકા',
      ragas: 'રાગ અનુક્રમણિકા',
      prefaceFallback: 'પ્રાક્કથન',
      orig: (n) => `મૂળ પૃ. ${n}`,
      padaRange: (a, b) => (a === b ? `પદ ${a}` : `પદ ${a}–${b}`),
      firstLinesNote: 'દરેક પ્રથમ પંક્તિ પછી પદનો ક્રમાંક અને આ પુસ્તકનું પાનું આપેલાં છે.',
      ragasNote: 'રાગ પ્રમાણે પદો, પુસ્તકના ક્રમમાં. જે પદના શીર્ષકમાં રાગનું નામ નથી તે આ અનુક્રમણિકામાં નથી. ' +
        'કૌંસમાં રાગનું નામ શીર્ષકમાં છપાયું છે તે પ્રમાણે છે.',
      creditsHead: 'છાપેલું પુસ્તક',
      notesHead: 'નોંધ',
      creditLabels: { title: 'પુસ્તક', editor: 'સંપાદક', publisher: 'પ્રકાશક', edition: 'આવૃત્તિ' },
      month: 'ડિસેમ્બર ૨૦૨૬',
      aboutParas: (v) => [
        ['પાઠ', 'આ પુસ્તકનો પાઠ ઉપર જણાવેલી આવૃત્તિની સ્કેન કરેલી નકલ પરથી ઉતાર્યો છે. દરેક પાનું સ્વતંત્ર ' +
          'વાચકોએ પાનાંની છબીઓ સાથે મેળવીને તપાસ્યું છે, અને છાપેલા પુસ્તકની પ્રથમ પંક્તિની અનુક્રમણિકાનો ' +
          'ઉપયોગ વધારાની ચકાસણી માટે કર્યો છે.' + (v ? ' ' + v : '')],
        ['જોડણી', 'જોડણી છાપેલા પુસ્તક પ્રમાણે છે, તેની અસંગતિઓ સહિત; કશું સુધાર્યું કે એકસરખું કર્યું નથી.'],
        ['ચાર આવૃત્તિઓ', 'આ પુસ્તક ચાર રૂપમાં તૈયાર થયું છે: ગુજરાતી (છાપેલો પાઠ), હિન્દી (દેવનાગરી), ' +
          'હિંગ્લિશ (સાદી રોમન જોડણી) અને English (IAST, ચિહ્નો સાથેની વિદ્વાનોની રોમન જોડણી). બાકીની ત્રણ ' +
          'આવૃત્તિઓ છાપેલા ગુજરાતી પાઠનું નિયમ આધારિત લિપ્યંતર છે, અનુવાદ નથી.'],
        ['મૂળ પાનું', 'દરેક પદના શીર્ષકની જમણી બાજુએ ઝીણા અક્ષરે આપેલો આંક (મૂળ પૃ.) છાપેલા પુસ્તકનું એ પાનું છે ' +
          'જ્યાંથી પદ શરૂ થાય છે.'],
        ['અક્ષર', 'Noto Serif Gujarati અને Noto Serif (SIL Open Font License).'],
      ],
      verification: ({ all, pages, ofPages, words, uncertain, uncertainN }) =>
        (all
          ? `ચકાસણીના અહેવાલ પ્રમાણે સ્કેનનાં બધાં ${ofPages} પાનાં ચકાસાયાં છે (કુલ ${words} શબ્દો); `
          : `ચકાસણીના અહેવાલ પ્રમાણે આ આવૃત્તિ તૈયાર થઈ ત્યારે સ્કેનનાં ${ofPages} પાનાંમાંથી ${pages} ચકાસાયાં હતાં ` +
            `(કુલ ${words} શબ્દો); `) +
        (uncertainN === 0 ? 'એ અહેવાલમાં કોઈ પાઠ અનિશ્ચિત તરીકે નોંધાયેલો નથી.'
          : uncertainN === 1 ? `એ અહેવાલમાં ${uncertain} પાઠ હજી અનિશ્ચિત તરીકે નોંધાયેલો છે.`
            : `એ અહેવાલમાં ${uncertain} પાઠ હજી અનિશ્ચિત તરીકે નોંધાયેલા છે.`),
    },
  },
  hi: {
    code: 'hi',
    lang: 'hi',
    own: 'hi',
    roman: false,
    guideLead: null,
    fileName: 'Vallabh-Yashogan-Madhuri-Hindi',
    convert: (gu) => T.toDevanagari(gu),
    num: digitsIn(0x0966),
    group: GROUPED('en-IN'),
    counterStyle: 'devanagari',
    collator: new Intl.Collator('hi'),
    fonts: [FONTS.hi, FONTS.la, FONTS.gu],
    latinSizeAdjust: '88%',
    fontStack: '"YM Devanagari", "YM Latin", "YM Gujarati", serif',
    sizes: { body: '11.8pt', small: '8.5pt', index: '10pt', lineHeight: 1.6 },
    charsPerLine: 74, // as gu
    charsPerEm: 2.6,
    displayTitle: (t) => t,
    displayName: (t) => t,
    s: {
      editionName: 'हिन्दी',
      scriptLine: 'देवनागरी लिपि',
      editedBy: 'संपादक',
      about: 'इस संस्करण के बारे में',
      contents: 'विषय-सूची',
      firstLines: 'प्रथम पंक्ति अनुक्रमणिका',
      ragas: 'राग अनुक्रमणिका',
      prefaceFallback: 'प्राक्कथन',
      orig: (n) => `मूल पृ. ${n}`,
      padaRange: (a, b) => (a === b ? `पद ${a}` : `पद ${a}–${b}`),
      firstLinesNote: 'हर प्रथम पंक्ति के बाद पद की संख्या और इस पुस्तक का पृष्ठ दिया गया है।',
      ragasNote: 'राग के अनुसार पद, पुस्तक के क्रम में। जिन पदों के शीर्षक में राग का नाम नहीं है, वे इस ' +
        'अनुक्रमणिका में नहीं हैं। कोष्ठक में राग का नाम वैसा है जैसा शीर्षक में छपा है।',
      creditsHead: 'मुद्रित पुस्तक',
      notesHead: 'टिप्पणी',
      creditLabels: { title: 'पुस्तक', editor: 'संपादक', publisher: 'प्रकाशक', edition: 'संस्करण' },
      month: 'दिसंबर २०२६',
      aboutParas: (v) => [
        ['पाठ', 'इस पुस्तक का पाठ ऊपर बताए गए संस्करण की स्कैन की गई प्रति से उतारा गया है। हर पृष्ठ को ' +
          'स्वतंत्र पाठकों ने पृष्ठों की छवियों से मिलाकर जाँचा है, और मुद्रित पुस्तक की प्रथम पंक्ति अनुक्रमणिका ' +
          'का उपयोग अतिरिक्त जाँच के लिए किया गया है।' + (v ? ' ' + v : '')],
        ['वर्तनी', 'वर्तनी मुद्रित पुस्तक के अनुसार है, उसकी असंगतियों सहित; कुछ भी सुधारा या एकरूप नहीं किया ' +
          'गया है।'],
        ['चार संस्करण', 'यह पुस्तक चार रूपों में तैयार की गई है: गुजराती (मुद्रित पाठ), हिन्दी (देवनागरी), ' +
          'हिंग्लिश (सादी रोमन वर्तनी) और English (IAST, चिह्नों सहित विद्वानों की रोमन वर्तनी)। बाकी तीनों ' +
          'संस्करण मुद्रित गुजराती पाठ का नियम-आधारित लिप्यंतरण हैं, अनुवाद नहीं। प्राक्कथन और गद्य गुजराती ' +
          'भाषा में हैं; उनकी भी केवल लिपि बदली गई है।'],
        ['मूल पृष्ठ', 'हर पद के शीर्षक की दाईं ओर छोटे अक्षरों में दी गई संख्या (मूल पृ.) मुद्रित पुस्तक का वह ' +
          'पृष्ठ है जहाँ से पद आरंभ होता है।'],
        ['टाइप', 'Noto Serif Devanagari और Noto Serif (SIL Open Font License)।'],
      ],
      verification: ({ all, pages, ofPages, words, uncertain, uncertainN }) =>
        (all
          ? `सत्यापन रिपोर्ट के अनुसार स्कैन के सभी ${ofPages} पृष्ठ जाँचे गए हैं (कुल ${words} शब्द); `
          : `सत्यापन रिपोर्ट के अनुसार यह संस्करण बनाते समय स्कैन के ${ofPages} पृष्ठों में से ${pages} जाँचे जा ` +
            `चुके थे (कुल ${words} शब्द); `) +
        (uncertainN === 0 ? 'उस रिपोर्ट में कोई पाठ अनिश्चित के रूप में चिह्नित नहीं है।'
          : `उस रिपोर्ट में ${uncertain} पाठ अभी भी अनिश्चित के रूप में चिह्नित ${uncertainN === 1 ? 'है' : 'हैं'}।`),
    },
  },
  en: {
    code: 'en',
    lang: 'en',
    own: 'en',
    roman: true,
    guideLead: 'roman',
    fileName: 'Vallabh-Yashogan-Madhuri-Hinglish',
    convert: (gu) => T.toRoman(gu),
    num: (v) => String(v),
    group: GROUPED('en-IN'),
    counterStyle: 'decimal',
    collator: new Intl.Collator('en', { sensitivity: 'base', numeric: true }),
    fonts: [FONTS.la, FONTS.hi, FONTS.gu],
    latinSizeAdjust: null,
    fontStack: '"YM Latin", "YM Devanagari", "YM Gujarati", serif',
    sizes: { body: '11pt', small: '8pt', index: '9.6pt', lineHeight: 1.6 },
    charsPerLine: 57, // measured: verse lines turn over from about 55-60 characters
    charsPerEm: 1.9,
    displayTitle: titleCase,
    displayName: titleCase,
    s: {
      editionName: 'Hinglish',
      scriptLine: 'Roman script (Hinglish)',
      editedBy: 'Edited by',
      about: 'About this edition',
      contents: 'Contents',
      firstLines: 'Index of first lines',
      ragas: 'Index of rāgas',
      prefaceFallback: 'Preface',
      orig: (n) => `orig. p. ${n}`,
      padaRange: (a, b) => (a === b ? `pada ${a}` : `padas ${a}–${b}`),
      firstLinesNote: 'Each first line is followed by the number of the pada and the page of this book.',
      ragasNote: 'Padas by rāga, in the order of the book. Padas whose heading names no rāga are not listed. ' +
        'A name in brackets is the rāga as printed in the heading.',
      creditsHead: 'The printed book',
      notesHead: 'Notes',
      creditLabels: { title: 'Title', editor: 'Editor', publisher: 'Publisher', edition: 'Edition' },
      month: 'December 2026',
      aboutParas: (v) => [
        ['The text', 'The text of this book was transcribed from a scan of the edition named above. Every page ' +
          'was checked against the page images by independent readers, and the printed index of first lines was ' +
          'used as a cross-check.' + (v ? ' ' + v : '')],
        ['Spelling', 'The spelling follows the printed book, including its inconsistencies; nothing has been ' +
          'corrected or made uniform.'],
        ['Four editions', 'This book is made in four forms: Gujarati (the text as printed), Hindi (Devanagari), ' +
          'Hinglish (plain Roman) and English (IAST, the exact scholarly spelling). The other three are rule-based ' +
          'script conversions of the printed Gujarati text, not translations. The preface and the prose pieces ' +
          'are in the Gujarati language, only converted to Roman script. The pages after the contents explain how ' +
          'to say the letters.'],
        ['Original page', 'The small number at the right of each pada heading (orig. p.) is the page of the ' +
          'printed book on which the pada begins.'],
        ['Type', 'Noto Serif and Noto Serif Gujarati (SIL Open Font License).'],
      ],
      verification: ({ all, pages, ofPages, words, uncertain, uncertainN }) =>
        (all
          ? `According to the verification report, all ${ofPages} pages of the scan were checked (${words} words ` +
            'in all); '
          : `According to the verification report, ${pages} of the ${ofPages} pages of the scan had been checked ` +
            `when this edition was made (${words} words in all); `) +
        (uncertainN === 0 ? 'no reading is marked uncertain in that report.'
          : `${uncertain} ${uncertainN === 1 ? 'reading is' : 'readings are'} still marked uncertain in that report.`),
    },
  },
  ia: {
    code: 'ia',
    lang: 'en',
    own: 'en',
    roman: true,
    guideLead: 'iast',
    fileName: 'Vallabh-Yashogan-Madhuri-English-IAST',
    convert: (gu) => T.toIAST(gu),
    num: (v) => String(v),
    group: GROUPED('en-IN'),
    counterStyle: 'decimal',
    // English alphabetical order with the marks folded: ā sorts with a, ś and ṣ with s, ṭ with t, ṃ and m̐ with m;
    // lines that differ only by a mark keep the plain letter first (ICU secondary strength); ch is c + h.
    collator: new Intl.Collator('en', { sensitivity: 'accent', numeric: true }),
    fonts: [FONTS.la, FONTS.gu],
    latinSizeAdjust: null,
    fontStack: '"YM Latin", "YM Gujarati", serif',
    sizes: { body: '11pt', small: '8pt', index: '9.6pt', lineHeight: 1.6 },
    charsPerLine: 57, // as en: the same font and size
    charsPerEm: 1.9,
    // the text is never capitalised in IAST; the book's title and the names in its credits are, as in English
    displayTitle: titleCase,
    displayName: titleCase,
    s: {
      editionName: 'English',
      scriptLine: 'English letters (IAST)',
      editedBy: 'Edited by',
      about: 'About this edition',
      contents: 'Contents',
      firstLines: 'Index of first lines',
      ragas: 'Index of rāgas',
      prefaceFallback: 'Preface',
      orig: (n) => `orig. p. ${n}`,
      padaRange: (a, b) => (a === b ? `pada ${a}` : `padas ${a}–${b}`),
      firstLinesNote: 'In English alphabetical order, with a letter that has a mark sorted as the plain letter ' +
        '(ā with a, ś and ṣ with s, ṭ with t). Each first line is followed by the number of the pada and the page ' +
        'of this book.',
      ragasNote: 'Padas by rāga, in the order of the book. Padas whose heading names no rāga are not listed. ' +
        'A name in brackets is the rāga as printed in the heading.',
      creditsHead: 'The printed book',
      notesHead: 'Notes',
      creditLabels: { title: 'Title', editor: 'Editor', publisher: 'Publisher', edition: 'Edition' },
      month: 'December 2026',
      aboutParas: (v) => [
        ['The text', 'The text of this book was transcribed from a scan of the edition named above. Every page ' +
          'was checked against the page images by independent readers, and the printed index of first lines was ' +
          'used as a cross-check.' + (v ? ' ' + v : '')],
        ['Spelling', 'The spelling follows the printed book, including its inconsistencies; nothing has been ' +
          'corrected or made uniform.'],
        ['English letters', 'This edition is in IAST, the international scholarly spelling of Indian languages, ' +
          'with its marks (ā, ṭ, ś, ṃ …): a script conversion of the printed Gujarati made by rule, not a ' +
          'translation. Every letter of the print is written, also the final a that speech drops; nothing is ' +
          'capitalised. The preface and the prose are in Gujarati, only converted. The pages after the contents ' +
          'explain how to say the letters.'],
        ['Original page', 'The small number at the right of each pada heading (orig. p.) is the page of the ' +
          'printed book on which the pada begins.'],
        ['Type', 'Noto Serif and Noto Serif Gujarati (SIL Open Font License).'],
      ],
      verification: (x) => EDITIONS.en.s.verification(x),
    },
  },
};

// Wording of the guide pages (the guide itself is lib/roman-guide.json): as the app's (web/js/i18n.js).
const GUIDE_WORDING = {
  cautions: 'Easy to get wrong',
  words: 'Words you will meet',
  iast: 'English',
  roman: 'Hinglish',
  examples: 'Words from the book',
};

function fontFaces(edition) {
  const faces = [];
  for (const f of edition.fonts) {
    const adjust = f === FONTS.la ? edition.latinSizeAdjust : null;
    faces.push({ family: f.family, weight: 400, style: 'normal', file: path.join(FONT_DIR, f.regular), adjust });
    faces.push({ family: f.family, weight: 700, style: 'normal', file: path.join(FONT_DIR, f.bold), adjust });
    if (f.italic) {
      faces.push({ family: f.family, weight: 400, style: 'italic', file: path.join(FONT_DIR, f.italic), adjust });
    }
  }
  return faces;
}

module.exports = { EDITIONS, FONTS, FONT_DIR, GUIDE_WORDING, fontFaces, titleCase };

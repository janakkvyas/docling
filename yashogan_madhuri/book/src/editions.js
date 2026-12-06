'use strict';
// The three editions: script conversion, digits, sorting, fonts and the editorial wording written for each.
// Kirtan text never appears here: it comes only from data/book.json through lib/translit.js.

const path = require('path');
const T = require('../../lib/translit.js');

const FONT_DIR = process.env.YM_FONT_DIR || '/usr/share/fonts/truetype/noto';

// @font-face families (private names so that no system font of the same name is picked up by accident).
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

// English title case for names in the editorial matter of the Hinglish edition (never applied to kirtan text).
function titleCase(text) {
  return text.replace(/(^|[\s(“‘"'–-])([a-z])/g, (m, pre, ch) => pre + ch.toUpperCase());
}

const MONTH = { gu: 'ડિસેમ્બર ૨૦૨૬', hi: 'दिसंबर २०२६', en: 'December 2026' };

const EDITIONS = {
  gu: {
    code: 'gu',
    lang: 'gu',
    fileName: 'Vallabh-Yashogan-Madhuri-Gujarati',
    convert: (gu) => gu,
    num: digitsIn(0x0ae6),
    counterStyle: 'gujarati',
    collator: new Intl.Collator('gu'),
    fonts: [FONTS.gu, FONTS.la],
    fontStack: '"YM Gujarati", "YM Latin", serif',
    sizes: { body: '12pt', small: '9pt', index: '10.5pt', lineHeight: 1.62 },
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
      colPada: 'પદ',
      colPage: 'પાનું',
      orig: (n) => `મૂળ પૃ. ${n}`,
      padaRange: (a, b) => (a === b ? `પદ ${a}` : `પદ ${a}–${b}`),
      firstLinesNote: 'પ્રથમ પંક્તિ પછી પદનો ક્રમાંક અને આ પુસ્તકનું પાનું આપેલાં છે.',
      ragasNote: 'રાગ પ્રમાણે પદો, પુસ્તકના ક્રમમાં. જે પદના શીર્ષકમાં રાગનું નામ નથી તે આ અનુક્રમણિકામાં નથી.',
      creditLabels: { title: 'પુસ્તક', editor: 'સંપાદક', publisher: 'પ્રકાશક', edition: 'આવૃત્તિ' },
      month: MONTH.gu,
      aboutParas: (v) => [
        ['મૂળ', 'ઉપર જણાવેલા છાપેલા પુસ્તકનો પાઠ આ પુસ્તકમાં નવેસરથી ગોઠવીને છાપ્યો છે.'],
        ['પાઠ', 'પાઠ એ આવૃત્તિની સ્કેન કરેલી નકલ પરથી ઉતાર્યો છે. દરેક પાનું સ્વતંત્ર વાચકોએ પાનાંની છબીઓ સાથે ' +
          'મેળવીને તપાસ્યું છે, અને છાપેલા પુસ્તકની અનુક્રમણિકાનો ઉપયોગ વધારાની ચકાસણી માટે કર્યો છે.' +
          (v ? ' ' + v : '')],
        ['જોડણી', 'જોડણી છાપેલા પુસ્તક પ્રમાણે જ છે, તેની અસંગતિઓ સહિત; કશું સુધાર્યું કે એકસરખું કર્યું નથી.'],
        ['ત્રણ આવૃત્તિઓ', 'આ પુસ્તક ત્રણ લિપિમાં તૈયાર થયું છે: ગુજરાતી (છાપેલો પાઠ), હિન્દી (દેવનાગરી) અને ' +
          'હિંગ્લિશ (રોમન). હિન્દી અને હિંગ્લિશ આવૃત્તિઓ છાપેલા ગુજરાતી પાઠનું નિયમ આધારિત લિપ્યંતર છે, ' +
          'અનુવાદ નથી. હિંગ્લિશ જોડણી ફક્ત વાંચવામાં મદદ માટે છે.'],
        ['મૂળ પાનું', 'દરેક પદના શીર્ષકની બાજુમાં ઝીણા અક્ષરે આપેલો આંક છાપેલા પુસ્તકનું એ પાનું છે જ્યાંથી પદ ' +
          'શરૂ થાય છે.'],
        ['અક્ષર', 'Noto Serif Gujarati અને Noto Serif (SIL Open Font License).'],
      ],
      verification: ({ pages, ofPages, words, uncertain }) =>
        `ચકાસણીના અહેવાલ મુજબ ${ofPages}માંથી ${pages} પાનાં ચકાસાઈ ગયાં છે, જેમાં ${words} શબ્દો છે; ` +
        (uncertain === '૦' ? 'કોઈ પાઠ અનિશ્ચિત તરીકે નોંધાયેલો રહ્યો નથી.'
          : `${uncertain} પાઠ હજી અનિશ્ચિત તરીકે નોંધાયેલા છે.`),
    },
  },
  hi: {
    code: 'hi',
    lang: 'hi',
    fileName: 'Vallabh-Yashogan-Madhuri-Hindi',
    convert: (gu) => T.toDevanagari(gu),
    num: digitsIn(0x0966),
    counterStyle: 'devanagari',
    collator: new Intl.Collator('hi'),
    fonts: [FONTS.hi, FONTS.la, FONTS.gu],
    fontStack: '"YM Devanagari", "YM Latin", "YM Gujarati", serif',
    sizes: { body: '11.5pt', small: '8.8pt', index: '10pt', lineHeight: 1.62 },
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
      colPada: 'पद',
      colPage: 'पृष्ठ',
      orig: (n) => `मूल पृ. ${n}`,
      padaRange: (a, b) => (a === b ? `पद ${a}` : `पद ${a}–${b}`),
      firstLinesNote: 'प्रथम पंक्ति के बाद पद की संख्या और इस पुस्तक का पृष्ठ दिया गया है।',
      ragasNote: 'राग के अनुसार पद, पुस्तक के क्रम में। जिन पदों के शीर्षक में राग का नाम नहीं है, वे इस अनुक्रमणिका में नहीं हैं।',
      creditLabels: { title: 'पुस्तक', editor: 'संपादक', publisher: 'प्रकाशक', edition: 'आवृत्ति' },
      month: MONTH.hi,
      aboutParas: (v) => [
        ['स्रोत', 'ऊपर बताई गई मुद्रित पुस्तक का पाठ इस पुस्तक में नए सिरे से टाइपसेट किया गया है।'],
        ['पाठ', 'पाठ उस आवृत्ति की स्कैन की गई प्रति से उतारा गया है। हर पृष्ठ को स्वतंत्र पाठकों ने पृष्ठों की ' +
          'छवियों से मिलाकर जाँचा है, और मुद्रित पुस्तक की अनुक्रमणिका का उपयोग अतिरिक्त जाँच के लिए किया गया है।' +
          (v ? ' ' + v : '')],
        ['वर्तनी', 'वर्तनी मुद्रित पुस्तक के अनुसार ही है, उसकी असंगतियों सहित; कुछ भी सुधारा या एकरूप नहीं किया गया है।'],
        ['तीन संस्करण', 'यह पुस्तक तीन लिपियों में तैयार की गई है: गुजराती (मुद्रित पाठ), हिन्दी (देवनागरी) और ' +
          'हिंग्लिश (रोमन)। हिन्दी और हिंग्लिश संस्करण मुद्रित गुजराती पाठ का नियम-आधारित लिप्यंतरण हैं, अनुवाद ' +
          'नहीं। हिंग्लिश वर्तनी केवल पढ़ने में सहायता के लिए है। प्राक्कथन और गद्य गुजराती भाषा में हैं; उनकी भी ' +
          'केवल लिपि बदली गई है।'],
        ['मूल पृष्ठ', 'प्रत्येक पद के शीर्षक के पास छोटे अक्षरों में दी गई संख्या मुद्रित पुस्तक का वह पृष्ठ है जहाँ से ' +
          'पद आरंभ होता है।'],
        ['टाइपफ़ेस', 'Noto Serif Devanagari और Noto Serif (SIL Open Font License)।'],
      ],
      verification: ({ pages, ofPages, words, uncertain }) =>
        `सत्यापन रिपोर्ट के अनुसार ${ofPages} में से ${pages} पृष्ठ जाँचे जा चुके हैं, जिनमें ${words} शब्द हैं; ` +
        (uncertain === '०' ? 'कोई पाठ अनिश्चित के रूप में चिह्नित नहीं रहा।'
          : `${uncertain} पाठ अभी भी अनिश्चित के रूप में चिह्नित हैं।`),
    },
  },
  en: {
    code: 'en',
    lang: 'en',
    fileName: 'Vallabh-Yashogan-Madhuri-Hinglish',
    convert: (gu) => T.toRoman(gu),
    num: (v) => String(v),
    counterStyle: 'decimal',
    collator: new Intl.Collator('en', { sensitivity: 'base' }),
    fonts: [FONTS.la, FONTS.hi, FONTS.gu],
    fontStack: '"YM Latin", "YM Devanagari", "YM Gujarati", serif',
    sizes: { body: '11pt', small: '8.5pt', index: '9.6pt', lineHeight: 1.58 },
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
      colPada: 'Pada',
      colPage: 'Page',
      orig: (n) => `orig. p. ${n}`,
      padaRange: (a, b) => (a === b ? `pada ${a}` : `padas ${a}–${b}`),
      firstLinesNote: 'Each first line is followed by the number of the pada and the page of this book.',
      ragasNote: 'Padas by rāga, in the order of the book. Padas whose heading names no rāga are not listed.',
      creditLabels: { title: 'Title', editor: 'Editor', publisher: 'Publisher', edition: 'Edition' },
      month: MONTH.en,
      aboutParas: (v) => [
        ['Source', 'This book is a new typesetting of the text of the printed book described above.'],
        ['The text', 'The text was transcribed from a scan of that edition. Every page was checked against the ' +
          'page images by independent readers, and the printed index was used as a cross-check.' + (v ? ' ' + v : '')],
        ['Spelling', 'The spelling follows the printed book, including its inconsistencies; nothing has been ' +
          'corrected or standardised.'],
        ['Three editions', 'This book is made in three scripts: Gujarati (the text as printed), Hindi (Devanagari) ' +
          'and Hinglish (Roman). The Hindi and Hinglish editions are rule-based script conversions of the printed ' +
          'Gujarati text, not translations. The Hinglish spelling is a reading aid, not a scholarly ' +
          'transliteration. The preface and the prose pieces are in the Gujarati language; they too are only ' +
          'converted to Roman script.'],
        ['Original page', 'The small number beside each pada heading is the page of the printed book on which the ' +
          'pada begins.'],
        ['Type', 'Noto Serif (SIL Open Font License).'],
      ],
      verification: ({ pages, ofPages, words, uncertain }) =>
        `According to the verification report, ${pages} of ${ofPages} pages have been checked, with ${words} ` +
        `words; ` + (uncertain === '0' ? 'no reading remains marked as uncertain.'
          : `${uncertain} ${uncertain === '1' ? 'reading remains' : 'readings remain'} marked as uncertain.`),
    },
  },
};

function fontFaces(edition) {
  const faces = [];
  for (const f of edition.fonts) {
    faces.push({ family: f.family, weight: 400, style: 'normal', file: path.join(FONT_DIR, f.regular) });
    faces.push({ family: f.family, weight: 700, style: 'normal', file: path.join(FONT_DIR, f.bold) });
    if (f.italic) faces.push({ family: f.family, weight: 400, style: 'italic', file: path.join(FONT_DIR, f.italic) });
  }
  return faces;
}

module.exports = { EDITIONS, FONTS, FONT_DIR, fontFaces, titleCase };

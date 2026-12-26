import {
  NUMBER_SPEECH_STYLE,
  convertEnglishNumberWordsToDevanagariPhonetic,
  convertNumbersAndMathSpeechToEnglish,
  type TtsNumberMode,
} from '../shared/teachingRules.ts';

export type TtsLanguage = 'English' | 'Nepali';
export type { TtsNumberMode };

/**
 * Phonetic pronunciation substitutions for Nepali TTS (Gemini TTS, Edge-TTS ne-NP, gTTS ne)
 * and English-word number safety normalization for all languages.
 * Applied strictly right before TTS audio synthesis so on-screen captions and generated Python
 * code keep clean mathematical spelling while spoken audio reads letters, numbers, and terms consistently.
 */
export const NEPALI_LATIN_LETTER_PHONETICS: Record<string, string> = {
  A: 'ए',
  B: 'बी',
  C: 'सी',
  D: 'डी',
  E: 'ई',
  F: 'एफ',
  G: 'जी',
  H: 'एच',
  I: 'आई',
  J: 'जे',
  K: 'के',
  L: 'एल',
  M: 'एम',
  N: 'एन',
  O: 'ओ',
  P: 'पी',
  Q: 'क्यू',
  R: 'आर',
  S: 'एस',
  T: 'टी',
  U: 'यू',
  V: 'भी',
  W: 'डब्ल्यू',
  X: 'एक्स',
  Y: 'वाई',
  Z: 'जेड',
};

export interface NepaliPronunciationRule {
  unit:
    | 'phrases_and_abbreviations'
    | 'unit1_sets'
    | 'unit2_arithmetic'
    | 'unit3_mensuration'
    | 'unit4_algebra'
    | 'unit5_geometry'
    | 'unit6_statistics_probability'
    | 'unit7_trigonometry';
  source: string;
  spoken: string;
  asciiWord?: boolean;
}

/**
 * Curriculum-wide Class 10 Compulsory Mathematics phonetic lexicon (all 7 CDC units + loanword phrases).
 * Longer phrases are sorted ahead of shorter substrings during replacement.
 */
export const NEPALI_MATH_PRONUNCIATION_RULES: NepaliPronunciationRule[] = [
  // ---- Mixed loanwords, probability connectors & math abbreviations ----
  { unit: 'phrases_and_abbreviations', source: 'विदआउट रिप्लेसमेन्ट', spoken: 'विद आउट रिप्लेसमेन्ट' },
  { unit: 'phrases_and_abbreviations', source: 'विथआउट रिप्लेसमेन्ट', spoken: 'विद आउट रिप्लेसमेन्ट' },
  { unit: 'phrases_and_abbreviations', source: 'विदआउट रिप्लेसमेंट', spoken: 'विद आउट रिप्लेसमेन्ट' },
  { unit: 'phrases_and_abbreviations', source: 'विथआउट रिप्लेसमेंट', spoken: 'विद आउट रिप्लेसमेन्ट' },
  { unit: 'phrases_and_abbreviations', source: 'विथ रिप्लेसमेन्ट', spoken: 'विथ रिप्लेसमेन्ट' },
  { unit: 'phrases_and_abbreviations', source: 'विद रिप्लेसमेन्ट', spoken: 'विथ रिप्लेसमेन्ट' },
  { unit: 'phrases_and_abbreviations', source: 'विदआउट', spoken: 'विद आउट' },
  { unit: 'phrases_and_abbreviations', source: 'विथआउट', spoken: 'विद आउट' },
  { unit: 'phrases_and_abbreviations', source: 'without replacement', spoken: 'विद आउट रिप्लेसमेन्ट', asciiWord: true },
  { unit: 'phrases_and_abbreviations', source: 'with replacement', spoken: 'विथ रिप्लेसमेन्ट', asciiWord: true },
  { unit: 'phrases_and_abbreviations', source: 'म.स.', spoken: 'म स' },
  { unit: 'phrases_and_abbreviations', source: 'म. स.', spoken: 'म स' },
  { unit: 'phrases_and_abbreviations', source: 'ल.स.', spoken: 'ल स' },
  { unit: 'phrases_and_abbreviations', source: 'ल. स.', spoken: 'ल स' },
  { unit: 'phrases_and_abbreviations', source: 'प्र.श.', spoken: 'प्रतिशत' },
  { unit: 'phrases_and_abbreviations', source: 'HCF', spoken: 'एच सी एफ', asciiWord: true },
  { unit: 'phrases_and_abbreviations', source: 'LCM', spoken: 'एल सी एम', asciiWord: true },
  { unit: 'phrases_and_abbreviations', source: 'TSA', spoken: 'टी एस ए', asciiWord: true },
  { unit: 'phrases_and_abbreviations', source: 'CSA', spoken: 'सी एस ए', asciiWord: true },
  { unit: 'phrases_and_abbreviations', source: 'LSA', spoken: 'एल एस ए', asciiWord: true },
  { unit: 'phrases_and_abbreviations', source: 'NPR', spoken: 'एन पी आर', asciiWord: true },
  { unit: 'phrases_and_abbreviations', source: 'USD', spoken: 'यु एस डी', asciiWord: true },
  { unit: 'phrases_and_abbreviations', source: 'CDC', spoken: 'सी डी सी', asciiWord: true },
  { unit: 'phrases_and_abbreviations', source: 'SEE', spoken: 'एस ई ई', asciiWord: true },
  { unit: 'phrases_and_abbreviations', source: 'CI', spoken: 'सी आई', asciiWord: true },
  { unit: 'phrases_and_abbreviations', source: 'SI', spoken: 'एस आई', asciiWord: true },
  { unit: 'phrases_and_abbreviations', source: 'MP', spoken: 'एम पी', asciiWord: true },
  { unit: 'phrases_and_abbreviations', source: 'SP', spoken: 'एस पी', asciiWord: true },
  { unit: 'phrases_and_abbreviations', source: 'CP', spoken: 'सी पी', asciiWord: true },
  { unit: 'phrases_and_abbreviations', source: 'VAT', spoken: 'भ्याट', asciiWord: true },

  // ---- Unit 1: Sets (समुच्चय) ----
  { unit: 'unit1_sets', source: 'सर्वव्यापक समुच्चय', spoken: 'सर्व व्यापक समुच्चय' },
  { unit: 'unit1_sets', source: 'सार्भव्यापक समुच्चय', spoken: 'सर्व व्यापक समुच्चय' },
  { unit: 'unit1_sets', source: 'असम्पृक्त समुच्चय', spoken: 'असंपृक्त समुच्चय' },
  { unit: 'unit1_sets', source: 'अतिव्यापी समुच्चय', spoken: 'अति व्यापी समुच्चय' },
  { unit: 'unit1_sets', source: 'उपसमुच्चय', spoken: 'उप समुच्चय' },
  { unit: 'unit1_sets', source: 'पूरक समुच्चय', spoken: 'पूरक समुच्चय' },
  { unit: 'unit1_sets', source: 'सम्पूरक', spoken: 'संपूरक' },
  { unit: 'unit1_sets', source: 'भेन्चित्र', spoken: 'भेन चित्र' },
  { unit: 'unit1_sets', source: 'भेनचित्र', spoken: 'भेन चित्र' },
  { unit: 'unit1_sets', source: 'सङ्केत', spoken: 'संकेत' },
  { unit: 'unit1_sets', source: 'गणनात्मकता', spoken: 'गणनात्मकता' },
  { unit: 'unit1_sets', source: 'venn diagram', spoken: 'भेन डायग्राम', asciiWord: true },
  { unit: 'unit1_sets', source: 'universal set', spoken: 'युनिभर्सल सेट', asciiWord: true },
  { unit: 'unit1_sets', source: 'cardinality', spoken: 'कार्डिनालिटी', asciiWord: true },

  // ---- Unit 2: Arithmetic (अंकगणित) ----
  { unit: 'unit2_arithmetic', source: 'चक्रिय मिश्रधन', spoken: 'चक्रीय मिश्रधन' },
  { unit: 'unit2_arithmetic', source: 'चक्रिय ब्याज', spoken: 'चक्रीय ब्याज' },
  { unit: 'unit2_arithmetic', source: 'अर्धवार्षिक', spoken: 'अर्ध वार्षिक' },
  { unit: 'unit2_arithmetic', source: 'त्रैमासिक', spoken: 'त्रै मासिक' },
  { unit: 'unit2_arithmetic', source: 'चौमासिक', spoken: 'चौमासिक' },
  { unit: 'unit2_arithmetic', source: 'जनसङ्ख्या वृद्धि', spoken: 'जन संख्या वृद्धि' },
  { unit: 'unit2_arithmetic', source: 'जनसंख्या वृद्धि', spoken: 'जन संख्या वृद्धि' },
  { unit: 'unit2_arithmetic', source: 'जनसङ्ख्या', spoken: 'जन संख्या' },
  { unit: 'unit2_arithmetic', source: 'ह्रासकट्टी', spoken: 'ह्रास कट्टी' },
  { unit: 'unit2_arithmetic', source: 'ह्रास मूल्य', spoken: 'ह्रास मूल्य' },
  { unit: 'unit2_arithmetic', source: 'मुद्रा विनिमय', spoken: 'मुद्रा विनिमय' },
  { unit: 'unit2_arithmetic', source: 'compound interest', spoken: 'कम्पाउन्ड इन्ट्रेस्ट', asciiWord: true },
  { unit: 'unit2_arithmetic', source: 'simple interest', spoken: 'सिम्पल इन्ट्रेस्ट', asciiWord: true },
  { unit: 'unit2_arithmetic', source: 'semi-annual', spoken: 'सेमी एनुअल', asciiWord: true },
  { unit: 'unit2_arithmetic', source: 'semiannual', spoken: 'सेमी एनुअल', asciiWord: true },
  { unit: 'unit2_arithmetic', source: 'tri-annual', spoken: 'ट्राई एनुअल', asciiWord: true },
  { unit: 'unit2_arithmetic', source: 'triannual', spoken: 'ट्राई एनुअल', asciiWord: true },
  { unit: 'unit2_arithmetic', source: 'depreciation', spoken: 'डिप्रिसिएसन', asciiWord: true },

  // ---- Unit 3: Mensuration (क्षेत्रमिति) ----
  { unit: 'unit3_mensuration', source: 'वक्र सतहको क्षेत्रफल', spoken: 'वक्र सतहको क्षेत्रफल' },
  { unit: 'unit3_mensuration', source: 'पूरा सतहको क्षेत्रफल', spoken: 'पूरा सतहको क्षेत्रफल' },
  { unit: 'unit3_mensuration', source: 'छड्के उचाई', spoken: 'छड्के उचाइ' },
  { unit: 'unit3_mensuration', source: 'संयुक्त ठोस', spoken: 'संयुक्त ठोस' },
  { unit: 'unit3_mensuration', source: 'अर्धगोला', spoken: 'अर्ध गोला' },
  { unit: 'unit3_mensuration', source: 'शङ्कु', spoken: 'शंकु' },
  { unit: 'unit3_mensuration', source: 'वर्गाकार आधार', spoken: 'वर्गाकार आधार' },
  { unit: 'unit3_mensuration', source: 'curved surface area', spoken: 'कर्भ्ड सर्फेस एरिया', asciiWord: true },
  { unit: 'unit3_mensuration', source: 'total surface area', spoken: 'टोटल सर्फेस एरिया', asciiWord: true },
  { unit: 'unit3_mensuration', source: 'slant height', spoken: 'स्ल्यान्ट हाइट', asciiWord: true },
  { unit: 'unit3_mensuration', source: 'hemisphere', spoken: 'हेमिस्फियर', asciiWord: true },
  { unit: 'unit3_mensuration', source: 'pyramid', spoken: 'पिरामिड', asciiWord: true },
  { unit: 'unit3_mensuration', source: 'cylinder', spoken: 'सिलिन्डर', asciiWord: true },

  // ---- Unit 4: Algebra (बीजगणित) ----
  { unit: 'unit4_algebra', source: 'समानान्तर श्रेणी', spoken: 'समानान्तर श्रेनी' },
  { unit: 'unit4_algebra', source: 'समान्तर श्रेणी', spoken: 'समानान्तर श्रेनी' },
  { unit: 'unit4_algebra', source: 'समानान्तर श्रेणि', spoken: 'समानान्तर श्रेनी' },
  { unit: 'unit4_algebra', source: 'गुणोत्तर श्रेणी', spoken: 'गुणोत्तर श्रेनी' },
  { unit: 'unit4_algebra', source: 'गुणोत्तर श्रेणि', spoken: 'गुणोत्तर श्रेनी' },
  { unit: 'unit4_algebra', source: 'वर्ग समीकरण', spoken: 'वर्ग समीकरण' },
  { unit: 'unit4_algebra', source: 'पूर्ण वर्ग', spoken: 'पूर्ण वर्ग' },
  { unit: 'unit4_algebra', source: 'गुणनखण्ड', spoken: 'गुणन खण्ड' },
  { unit: 'unit4_algebra', source: 'घाताङ्क', spoken: 'घातांक' },
  { unit: 'unit4_algebra', source: 'बीजीय भिन्न', spoken: 'बीजीय भिन्न' },
  { unit: 'unit4_algebra', source: 'विवेचक', spoken: 'विवेचक' },
  { unit: 'unit4_algebra', source: 'arithmetic sequence', spoken: 'अर्थमेटिक सिक्वेन्स', asciiWord: true },
  { unit: 'unit4_algebra', source: 'geometric sequence', spoken: 'ज्योमेट्रिक सिक्वेन्स', asciiWord: true },
  { unit: 'unit4_algebra', source: 'quadratic equation', spoken: 'क्वाड्राटिक इक्वेसन', asciiWord: true },
  { unit: 'unit4_algebra', source: 'discriminant', spoken: 'डिस्क्रिमिनेन्ट', asciiWord: true },
  { unit: 'unit4_algebra', source: 'coefficient', spoken: 'कोइफिसिएन्ट', asciiWord: true },

  // ---- Unit 5: Geometry (ज्यामिति) ----
  { unit: 'unit5_geometry', source: 'चक्रिय चतुर्भुज', spoken: 'चक्रीय चतुर् भुज' },
  { unit: 'unit5_geometry', source: 'चक्रीय चतुर्भुज', spoken: 'चक्रीय चतुर् भुज' },
  { unit: 'unit5_geometry', source: 'समानान्तर चतुर्भुज', spoken: 'समानान्तर चतुर् भुज' },
  { unit: 'unit5_geometry', source: 'समान्तर चतुर्भुज', spoken: 'समानान्तर चतुर् भुज' },
  { unit: 'unit5_geometry', source: 'समद्विबाहु त्रिभुज', spoken: 'सम द्विबाहु त्रिभुज' },
  { unit: 'unit5_geometry', source: 'समबाहु त्रिभुज', spoken: 'सम बाहु त्रिभुज' },
  { unit: 'unit5_geometry', source: 'समकोण त्रिभुज', spoken: 'समकोण त्रिभुज' },
  { unit: 'unit5_geometry', source: 'केन्द्रिय कोण', spoken: 'केन्द्रीय कोण' },
  { unit: 'unit5_geometry', source: 'स्पर्शरेखा', spoken: 'स्पर्श रेखा' },
  { unit: 'unit5_geometry', source: 'अर्धव्यास', spoken: 'अर्ध व्यास' },
  { unit: 'unit5_geometry', source: 'cyclic quadrilateral', spoken: 'साइक्लिक क्वाड्रिल्याटरल', asciiWord: true },
  { unit: 'unit5_geometry', source: 'inscribed angle', spoken: 'इन्स्क्राइब्ड एङ्गल', asciiWord: true },
  { unit: 'unit5_geometry', source: 'central angle', spoken: 'सेन्ट्रल एङ्गल', asciiWord: true },
  { unit: 'unit5_geometry', source: 'parallelogram', spoken: 'प्यारालेलोग्राम', asciiWord: true },
  { unit: 'unit5_geometry', source: 'circumference', spoken: 'सर्कम्फरेन्स', asciiWord: true },
  { unit: 'unit5_geometry', source: 'hypotenuse', spoken: 'हाइपोटेनस', asciiWord: true },
  { unit: 'unit5_geometry', source: 'pythagoras theorem', spoken: 'पाइथागोरस थ्योरम', asciiWord: true },

  // ---- Unit 6: Statistics & Probability (तथ्याङ्कशास्त्र र सम्भाव्यता) ----
  { unit: 'unit6_statistics_probability', source: 'सम्भाव्यता', spoken: 'संभाव्यता' },
  { unit: 'unit6_statistics_probability', source: 'सञ्चित बारम्बारता', spoken: 'सन्चित बारम्बारता' },
  { unit: 'unit6_statistics_probability', source: 'तथ्याङ्कशास्त्र', spoken: 'तथ्यांक शास्त्र' },
  { unit: 'unit6_statistics_probability', source: 'तथ्याङ्क', spoken: 'तथ्यांक' },
  { unit: 'unit6_statistics_probability', source: 'चतुर्थांश', spoken: 'चतुर्थांस' },
  { unit: 'unit6_statistics_probability', source: 'प्रथम चतुर्थांश', spoken: 'प्रथम चतुर्थांस' },
  { unit: 'unit6_statistics_probability', source: 'तृतीय चतुर्थांश', spoken: 'तृतीय चतुर्थांस' },
  { unit: 'unit6_statistics_probability', source: 'अनाश्रित घटना', spoken: 'अनाश्रित घटना' },
  { unit: 'unit6_statistics_probability', source: 'आश्रित घटना', spoken: 'आश्रित घटना' },
  { unit: 'unit6_statistics_probability', source: 'वर्गान्तर', spoken: 'वर्गान्तर' },
  { unit: 'unit6_statistics_probability', source: 'मध्यिका', spoken: 'मध्यिका' },
  { unit: 'unit6_statistics_probability', source: 'बहुलक', spoken: 'बहुलक' },
  { unit: 'unit6_statistics_probability', source: 'probability tree', spoken: 'प्रोब्याबिलिटी ट्री', asciiWord: true },
  { unit: 'unit6_statistics_probability', source: 'probability', spoken: 'प्रोब्याबिलिटी', asciiWord: true },
  { unit: 'unit6_statistics_probability', source: 'cumulative frequency', spoken: 'क्युमुलेटिभ फ्रिक्वेन्सी', asciiWord: true },
  { unit: 'unit6_statistics_probability', source: 'sample space', spoken: 'स्याम्पल स्पेस', asciiWord: true },
  { unit: 'unit6_statistics_probability', source: 'histogram', spoken: 'हिस्टोग्राम', asciiWord: true },
  { unit: 'unit6_statistics_probability', source: 'quartile', spoken: 'क्वार्टाइल', asciiWord: true },
  { unit: 'unit6_statistics_probability', source: 'ogive', spoken: 'ओजाइभ', asciiWord: true },

  // ---- Unit 7: Trigonometry (त्रिकोणमिति) ----
  { unit: 'unit7_trigonometry', source: 'उन्नतांश कोण', spoken: 'उन्नतांस कोण' },
  { unit: 'unit7_trigonometry', source: 'उन्नतांश', spoken: 'उन्नतांस' },
  { unit: 'unit7_trigonometry', source: 'अवनमन कोण', spoken: 'अव नमन कोण' },
  { unit: 'unit7_trigonometry', source: 'त्रिकोणमिति', spoken: 'त्रि कोण मिति' },
  { unit: 'unit7_trigonometry', source: 'उचाइ र दूरी', spoken: 'उचाइ र दूरी' },
  { unit: 'unit7_trigonometry', source: 'angle of elevation', spoken: 'एङ्गल अफ एलिभेसन', asciiWord: true },
  { unit: 'unit7_trigonometry', source: 'angle of depression', spoken: 'एङ्गल अफ डिप्रेसन', asciiWord: true },
  { unit: 'unit7_trigonometry', source: 'trigonometry', spoken: 'ट्रिगोनोमेट्री', asciiWord: true },
];

const SORTED_PRONUNCIATION_RULES = [...NEPALI_MATH_PRONUNCIATION_RULES].sort(
  (a, b) => b.source.length - a.source.length
);

const GEOMETRY_VERTEX_WORDS = new Set([
  'AB', 'BC', 'CA', 'CD', 'DA', 'AD', 'BD', 'AC', 'AE', 'BE', 'CE', 'DE',
  'OA', 'OB', 'OC', 'OD', 'OE', 'OP', 'OQ', 'OR',
  'PQ', 'QR', 'RP', 'PR', 'PS', 'QS', 'RS', 'XY', 'YZ', 'XZ', 'ZX',
  'ABC', 'ABD', 'ACD', 'BCD', 'ABE', 'ADE', 'BCE', 'CDE',
  'AOB', 'AOC', 'BOC', 'AOD', 'BOD', 'COD', 'ACB', 'ADB', 'AEB',
  'PQR', 'XYZ', 'OAB', 'OBC', 'OAC', 'ABCD', 'PQRS', 'WXYZ',
]);

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function spellLatinGroup(letters: string): string {
  return letters
    .toUpperCase()
    .split('')
    .map((ch) => NEPALI_LATIN_LETTER_PHONETICS[ch] || ch)
    .join(' ');
}

/**
 * Normalizes lesson scripts before TTS synthesis:
 * - Converts any remaining digits (49, 2083, 0.5, -7, 3/5, 25%, Rs 500, 7^2, 7^x, 45°) AND old Nepali
 *   number words (एक, दुई, सात, उनन्चास, पचास...) into English words BEFORE other rules run (both English & Nepali paths)
 * - Optionally converts English number words to phonetic Devanagari (सेभेन, फोर्टी नाइन) for TTS engines when ttsNumberMode === 'devanagari_phonetic'
 * - In Nepali mode: expands function/set/probability expressions (P(B), n(A∪B)), standalone Latin letters, vertex groups, units, and Class 10 terms.
 */
export function normalizeTextForTts(
  text: string,
  voiceoverLanguage?: TtsLanguage,
  ttsNumberMode: TtsNumberMode = 'latin'
): string {
  const cleaned = String(text || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';

  let out = cleaned;

  // 0. Always normalize numbers & Nepali number words into English words first when NUMBER_SPEECH_STYLE === 'english_words'
  if (NUMBER_SPEECH_STYLE === 'english_words') {
    out = convertNumbersAndMathSpeechToEnglish(out);
  }

  const hasDevanagari = /[\u0900-\u097F]/.test(out);
  if (voiceoverLanguage !== 'Nepali' && !hasDevanagari) {
    // English path: expand bare square/cube units if present, then apply optional phonetic number mode
    out = out
      .replace(/(?<![A-Za-z])cm²\b/gi, 'centimetre square')
      .replace(/(?<![A-Za-z])cm³\b/gi, 'centimetre cube')
      .replace(/(?<![A-Za-z])m²\b/gi, 'metre square')
      .replace(/(?<![A-Za-z])m³\b/gi, 'metre cube')
      .replace(/√/g, ' square root ');
    if (ttsNumberMode === 'devanagari_phonetic') {
      out = convertEnglishNumberWordsToDevanagariPhonetic(out);
    }
    return out.replace(/\s+/g, ' ').replace(/\s+([,।.?!:;])/g, '$1').trim();
  }

  // 1. Expand currency & metric units (numbers may already be English words from step 0)
  out = out
    .replace(/\bRs\.?\s*(?=\d)/gi, 'rupees ')
    .replace(/(?<![A-Za-z])रु\.?\s*(?=\d)/g, 'rupees ')
    .replace(/(?<![A-Za-z])cm²(?![A-Za-z])/gi, ' सेन्टिमिटर स्क्वायर')
    .replace(/(?<![A-Za-z])cm³(?![A-Za-z])/gi, ' सेन्टिमिटर क्युब')
    .replace(/(?<![A-Za-z])cm(?![A-Za-z])/gi, ' सेन्टिमिटर')
    .replace(/(?<![A-Za-z])m²(?![A-Za-z])/gi, ' मिटर स्क्वायर')
    .replace(/(?<![A-Za-z])m³(?![A-Za-z])/gi, ' मिटर क्युब')
    .replace(/(?<![A-Za-z])km(?![A-Za-z])/gi, ' किलोमिटर')
    .replace(/(?<![A-Za-z])mm(?![A-Za-z])/gi, ' मिलिमिटर')
    .replace(/(\d+(?:\.\d+)?)\s*°/g, '$1 डिग्री')
    .replace(/(\d+(?:\.\d+)?)\s*%/g, '$1 प्रतिशत');

  // 2. Apply multi-word & unit-wide dictionary replacements (longest first)
  for (const rule of SORTED_PRONUNCIATION_RULES) {
    const escaped = escapeRegExp(rule.source);
    const re = rule.asciiWord
      ? new RegExp(`(?<![A-Za-z])${escaped}(?![A-Za-z])`, 'gi')
      : new RegExp(escaped, 'g');
    out = out.replace(re, rule.spoken);
  }

  // 3. Function & probability/set expressions: P(A), P(B|W), n(A∪B), f(x)
  out = out.replace(
    /(?<![A-Za-z])([PnfnFgh])\s*\(\s*([A-Za-z])\s*\|\s*([A-Za-z])\s*\)/g,
    (_m, fn: string, a: string, b: string) =>
      ` ${spellLatinGroup(fn)} अफ ${spellLatinGroup(a)} गिभन ${spellLatinGroup(b)} `
  );
  out = out.replace(
    /(?<![A-Za-z])([PnfnFgh])\s*\(\s*([A-Za-z])\s*([∪∩])\s*([A-Za-z])\s*\)/g,
    (_m, fn: string, a: string, op: string, b: string) => {
      const opWord = op === '∪' ? 'युनियन' : 'इन्टरसेक्सन';
      return ` ${spellLatinGroup(fn)} अफ ${spellLatinGroup(a)} ${opWord} ${spellLatinGroup(b)} `;
    }
  );
  out = out.replace(
    /(?<![A-Za-z])([PnfnFgh])\s*\(\s*([A-Za-z])\s*\)/g,
    (_m, fn: string, arg: string) => ` ${spellLatinGroup(fn)} अफ ${spellLatinGroup(arg)} `
  );

  // 4. Math / geometry symbols
  out = out
    .replace(/∪/g, ' युनियन ')
    .replace(/∩/g, ' इन्टरसेक्सन ')
    .replace(/∠\s*([A-Z]{2,4})/g, (_m, pts: string) => ` कोण ${spellLatinGroup(pts)} `)
    .replace(/△\s*([A-Z]{3})/g, (_m, pts: string) => ` त्रिभुज ${spellLatinGroup(pts)} `)
    .replace(/∠/g, ' कोण ')
    .replace(/△/g, ' त्रिभुज ')
    .replace(/²/g, ' स्क्वायर ')
    .replace(/³/g, ' क्युब ')
    .replace(/√/g, ' स्क्वायर रुट ')
    .replace(/≠/g, ' बराबर होइन ')
    .replace(/≤/g, ' सानो वा बराबर ')
    .replace(/≥/g, ' ठूलो वा बराबर ')
    .replace(/×/g, ' गुणा ')
    .replace(/÷/g, ' भाग ')
    .replace(/(?<=[\dA-Za-z\u0900-\u097F\s])\s*=\s*(?=[\dA-Za-z\u0900-\u097F\s-])/g, ' बराबर ');

  // 5. Known multi-letter geometry vertex labels (AB, AOB, ACB, PQR, ...)
  out = out.replace(/(?<![A-Za-z])([A-Z]{2,4})(?![A-Za-z])/g, (full, tok: string) => {
    if (GEOMETRY_VERTEX_WORDS.has(tok)) {
      return ` ${spellLatinGroup(tok)} `;
    }
    return full;
  });

  // 6. Standalone uppercase Latin letters (e.g. B -> बी, W -> डब्ल्यू, N -> एन)
  out = out.replace(/(?<![A-Za-z])([A-Z])(?![A-Za-z])/g, (full, ch: string, offset: number, src: string) => {
    // Preserve English indefinite article "A" or pronoun "I" ONLY in purely non-Devanagari sentences
    if (!hasDevanagari && (ch === 'A' || ch === 'I')) {
      const after = src.slice(offset + 1);
      if (/^\s+[a-z]{2,}/.test(after) || (ch === 'I' && /^'m\b|^'ve\b/.test(after))) {
        return full;
      }
    }
    const phonetic = NEPALI_LATIN_LETTER_PHONETICS[ch];
    return phonetic ? ` ${phonetic} ` : full;
  });

  // 7. Standalone lowercase variable letters in Nepali/math context (x, y, z, or attached to digits/Nepali)
  out = out.replace(/(?<=\d)([xyzabcrtknpq])(?![A-Za-z])/g, (_m, ch: string) => {
    const phonetic = NEPALI_LATIN_LETTER_PHONETICS[ch.toUpperCase()];
    return phonetic ? ` ${phonetic}` : ch;
  });
  out = out.replace(/(?<![A-Za-z])([xyz])(?![A-Za-z])/g, (_m, ch: string) => {
    const phonetic = NEPALI_LATIN_LETTER_PHONETICS[ch.toUpperCase()];
    return phonetic ? ` ${phonetic} ` : ch;
  });
  out = out.replace(/(?<![A-Za-z])([abcdnrhpqkmt])(?=\s*(?:बराबर|को|मा|ले|बाट|र|गर्दा|हुन्छ))/g, (_m, ch: string) => {
    const phonetic = NEPALI_LATIN_LETTER_PHONETICS[ch.toUpperCase()];
    return phonetic ? ` ${phonetic}` : ch;
  });

  // 8. Optional phonetic Devanagari mapping for English number words (only when sending to TTS in devanagari_phonetic mode)
  if (ttsNumberMode === 'devanagari_phonetic') {
    out = convertEnglishNumberWordsToDevanagariPhonetic(out);
  }

  return out.replace(/\s+/g, ' ').replace(/\s+([,।.?!:;])/g, '$1').trim();
}

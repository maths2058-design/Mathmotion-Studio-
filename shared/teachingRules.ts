export type NumberSpeechStyle = 'english_words' | 'nepali_words';

/**
 * Master switch controlling how numbers are written and spoken in narration.
 * 'english_words' keeps technical terms, operations, and every number in English words (Latin letters).
 */
export const NUMBER_SPEECH_STYLE: NumberSpeechStyle = 'english_words';

export type TtsNumberMode = 'latin' | 'devanagari_phonetic';
export const DEFAULT_TTS_NUMBER_MODE: TtsNumberMode = 'latin';

export function normalizeTtsNumberMode(raw: unknown): TtsNumberMode {
  return raw === 'devanagari_phonetic' ? 'devanagari_phonetic' : 'latin';
}

export const ENGLISH_WORD_NUMBERS_RULE =
  'Write every number as English words in Latin letters (one, two, seven, forty nine, fifty, three over five, point five, minus seven). Never use digits and never use Nepali number words in the narration.';

export const NO_SUBTITLES_RULE =
  'Never show the narration or subtitles on the video. On-screen text is limited to maths, labels, step titles (max 40 characters, max 6 words) and formula/rule cards. Never copy a spoken sentence onto the screen.';

export const WATERMARK_AUTOMATIC_RULE =
  'A subtle corner watermark ("@math\'s stuff by Prem sir") is added automatically on the final video by the studio renderer (bottom-right and top-left corners only). Never draw your own watermark or write "@math" or "Prem sir" inside any Text(...) object, and on 9:16 keep top-left (y > 6.9) and bottom-right (y < -6.6) clear.';

export const HOOK_ACT0_SPEC = `ACT 0 — FOCUS CATCHER (first 8–12 seconds, NO title card yet):
- Open with motion in the FIRST second (a transforming shape, slider, pulsing question card, real-world cutout, or number riddle — NEVER start on a static title card).
- Voice-over block 0 is the hook and must be 1–3 concise spoken sentences ending in one clear curiosity question.
- Show a visible curiosity gap on screen (a bold "?" card, 3-2-1 countdown ring, a surprising mismatch, or a guessing challenge).
- Only AFTER the hook question is planted (around ~8–10 seconds), fade in the concise lesson title (<= 30 characters) and a tiny chapter strip.`;

const ONES = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
];

const TENS = [
  '',
  '',
  'twenty',
  'thirty',
  'forty',
  'fifty',
  'sixty',
  'seventy',
  'eighty',
  'ninety',
];

function integerBelow1000ToWords(n: number): string {
  const parts: string[] = [];
  if (n >= 100) {
    parts.push(ONES[Math.floor(n / 100)], 'hundred');
    n = n % 100;
  }
  if (n >= 20) {
    parts.push(TENS[Math.floor(n / 10)]);
    const rem = n % 10;
    if (rem > 0) parts.push(ONES[rem]);
  } else if (n > 0 || parts.length === 0) {
    parts.push(ONES[n]);
  }
  return parts.join(' ');
}

export function intToEnglishWords(numInput: number | string): string {
  const raw = String(numInput).replace(/,/g, '').trim();
  if (!/^-?\d+$/.test(raw)) return raw;
  const neg = raw.startsWith('-');
  let n = Number.parseInt(neg ? raw.slice(1) : raw, 10);
  if (!Number.isFinite(n)) return raw;
  if (n === 0) return 'zero';
  if (n > 999_999_999_999) return raw;

  const scales: Array<[number, string]> = [
    [1_000_000_000, 'billion'],
    [1_000_000, 'million'],
    [1_000, 'thousand'],
  ];
  const parts: string[] = [];
  for (const [unit, name] of scales) {
    if (n >= unit) {
      const q = Math.floor(n / unit);
      parts.push(integerBelow1000ToWords(q), name);
      n = n % unit;
    }
  }
  if (n > 0) {
    parts.push(integerBelow1000ToWords(n));
  }
  const joined = parts.join(' ');
  return neg ? `minus ${joined}` : joined;
}

export function numberToEnglishWords(numInput: number | string): string {
  const s = String(numInput).replace(/,/g, '').trim();
  if (!s) return '';
  const m = s.match(/^(-?)(\d+)(?:\.(\d+))?$/);
  if (!m) return s;
  const sign = m[1] ? 'minus ' : '';
  const intPart = intToEnglishWords(m[2]);
  if (!m[3]) return `${sign}${intPart}`.trim();
  const fracDigits = m[3]
    .split('')
    .map((d) => ONES[Number.parseInt(d, 10)] || d)
    .join(' ');
  return `${sign}${intPart} point ${fracDigits}`.trim();
}

const DEVANAGARI_DIGITS: Record<string, string> = {
  '०': '0',
  '१': '1',
  '२': '2',
  '३': '3',
  '४': '4',
  '५': '5',
  '६': '6',
  '७': '7',
  '८': '8',
  '९': '9',
};

export function replaceDevanagariDigits(text: string): string {
  return String(text || '').replace(/[०-९]/g, (ch) => DEVANAGARI_DIGITS[ch] ?? ch);
}

/**
 * Exhaustive Nepali number words (0–100 + common spelling variants) plus scale multipliers.
 */
export const NEPALI_NUMBER_WORD_VALUES: Record<string, number> = {
  'शून्य': 0,
  'सून्य': 0,
  'सुन्ना': 0,
  'एक': 1,
  'दुई': 2,
  'दुइ': 2,
  'तीन': 3,
  'तिन': 3,
  'चार': 4,
  'पाँच': 5,
  'पाच': 5,
  'छ': 6,
  'सात': 7,
  'आठ': 8,
  'नौ': 9,
  'दस': 10,
  'दश': 10,
  'एघार': 11,
  'बाह्र': 12,
  'तेह्र': 13,
  'चौध': 14,
  'पन्ध्र': 15,
  'सोह्र': 16,
  'सत्र': 17,
  'अठार': 18,
  'उन्नाइस': 19,
  'उनाइस': 19,
  'बीस': 20,
  'बिस': 20,
  'एक्काइस': 21,
  'एक्काईस': 21,
  'बाइस': 22,
  'बाईस': 22,
  'तेइस': 23,
  'तेईस': 23,
  'चौबीस': 24,
  'चौबिस': 24,
  'पच्चीस': 25,
  'पच्चिस': 25,
  'छब्बीस': 26,
  'छब्बिस': 26,
  'सत्ताइस': 27,
  'सत्ताईस': 27,
  'अट्ठाइस': 28,
  'अट्ठाईस': 28,
  'उनन्तीस': 29,
  'उनन्तिस': 29,
  'उन्तीस': 29,
  'तीस': 30,
  'तिस': 30,
  'एकतीस': 31,
  'एकतिस': 31,
  'बत्तीस': 32,
  'बत्तिस': 32,
  'तेत्तीस': 33,
  'तेत्तिस': 33,
  'चौँतीस': 34,
  'चौतीस': 34,
  'पैंतीस': 35,
  'पैंतिस': 35,
  'छत्तीस': 36,
  'छत्तिस': 36,
  'सैंतीस': 37,
  'सैंतिस': 37,
  'अठतीस': 38,
  'अठ्तीस': 38,
  'उनन्चालीस': 39,
  'उनन्चालिस': 39,
  'चालीस': 40,
  'चालिस': 40,
  'एकचालीस': 41,
  'एकचालिस': 41,
  'बयालीस': 42,
  'बयालिस': 42,
  'त्रिचालीस': 43,
  'त्रिचालिस': 43,
  'चवालीस': 44,
  'चवालिस': 44,
  'पैंतालीस': 45,
  'पैंतालिस': 45,
  'छयालीस': 46,
  'छयालिस': 46,
  'सतचालीस': 47,
  'सतचालिस': 47,
  'अठचालीस': 48,
  'अठचालिस': 48,
  'उनन्चास': 49,
  'उनान्चास': 49,
  'पचास': 50,
  'एकाउन्न': 51,
  'बाउन्न': 52,
  'त्रिपन्न': 53,
  'चउन्न': 54,
  'चौवन्न': 54,
  'पचपन्न': 55,
  'छपन्न': 56,
  'सन्ताउन्न': 57,
  'अन्ठाउन्न': 58,
  'उनन्साठी': 59,
  'उनान्साठी': 59,
  'साठी': 60,
  'एकसट्ठी': 61,
  'एकसठी': 61,
  'बयसट्ठी': 62,
  'त्रिसट्ठी': 63,
  'चौंसट्ठी': 64,
  'पैंसट्ठी': 65,
  'छयसट्ठी': 66,
  'सतसट्ठी': 67,
  'अठसट्ठी': 68,
  'उनन्सत्तरी': 69,
  'उनान्सत्तरी': 69,
  'सत्तरी': 70,
  'एकहत्तर': 71,
  'बहत्तर': 72,
  'त्रिहत्तर': 73,
  'चौहत्तर': 74,
  'पचहत्तर': 75,
  'छयहत्तर': 76,
  'सतहत्तर': 77,
  'अठहत्तर': 78,
  'उनासी': 79,
  'असी': 80,
  'एकासी': 81,
  'बयासी': 82,
  'त्रियासी': 83,
  'चौरासी': 84,
  'पचासी': 85,
  'छयासी': 86,
  'सतासी': 87,
  'अठासी': 88,
  'उनान्नब्बे': 89,
  'नब्बे': 90,
  'एकानब्बे': 91,
  'बयानब्बे': 92,
  'त्रियानब्बे': 93,
  'चौरानब्बे': 94,
  'पन्चानब्बे': 95,
  'छयानब्बे': 96,
  'सन्तानब्बे': 97,
  'अन्ठानब्बे': 98,
  'उनान्सय': 99,
  'सय': 100,
};

const NEPALI_SCALE_WORDS: Record<string, number> = {
  'सय': 100,
  'हजार': 1000,
  'लाख': 100_000,
};

const ALL_NEPALI_NUM_TOKENS = Array.from(
  new Set([...Object.keys(NEPALI_NUMBER_WORD_VALUES), ...Object.keys(NEPALI_SCALE_WORDS)])
).sort((a, b) => b.length - a.length);

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const SINGLE_NEPALI_NUM_RE = new RegExp(
  `(?<![\\u0900-\\u097F])(${ALL_NEPALI_NUM_TOKENS.map(escapeRe).join('|')})(?![\\u0900-\\u097F])`,
  'g'
);

const COMPOUND_NEPALI_NUM_RE = new RegExp(
  `(?<![\\u0900-\\u097F])((?:(?:${ALL_NEPALI_NUM_TOKENS.map(escapeRe).join('|')})(?:\\s+(?:${ALL_NEPALI_NUM_TOKENS.map(escapeRe).join('|')}))*))(?![\\u0900-\\u097F])`,
  'g'
);

function evaluateNepaliNumberSequence(tokens: string[]): number | null {
  if (tokens.length === 0) return null;
  let total = 0;
  let current = 0;
  for (const tok of tokens) {
    if (tok in NEPALI_SCALE_WORDS) {
      const scale = NEPALI_SCALE_WORDS[tok];
      if (scale === 100) {
        current = (current === 0 ? 1 : current) * 100;
      } else {
        total += (current === 0 ? 1 : current) * scale;
        current = 0;
      }
    } else if (tok in NEPALI_NUMBER_WORD_VALUES) {
      current += NEPALI_NUMBER_WORD_VALUES[tok];
    } else {
      return null;
    }
  }
  return total + current;
}

export function findNepaliNumberWords(text: string): string[] {
  const matches = String(text || '').match(SINGLE_NEPALI_NUM_RE);
  return matches ? Array.from(new Set(matches)) : [];
}

export function replaceNepaliNumberWordsWithEnglish(text: string): string {
  return String(text || '').replace(COMPOUND_NEPALI_NUM_RE, (full) => {
    const tokens = full.trim().split(/\s+/);
    // Avoid merging unrelated comma/list items (already separated by punctuation); only space-separated phrases match here
    if (tokens.length === 1) {
      const t = tokens[0];
      if (t in NEPALI_NUMBER_WORD_VALUES) {
        return intToEnglishWords(NEPALI_NUMBER_WORD_VALUES[t]);
      }
      if (t === 'हजार') return 'thousand';
      if (t === 'लाख') return 'lakh';
      return full;
    }
    // Check if sequence contains at least one scale word or represents a valid multi-word Nepali number
    const hasScale = tokens.some((t) => t in NEPALI_SCALE_WORDS);
    if (hasScale) {
      const val = evaluateNepaliNumberSequence(tokens);
      if (val !== null) return intToEnglishWords(val);
    }
    return tokens
      .map((t) =>
        t in NEPALI_NUMBER_WORD_VALUES
          ? intToEnglishWords(NEPALI_NUMBER_WORD_VALUES[t])
          : t
      )
      .join(' ');
  });
}

function speakPower(baseRaw: string, expRaw: string): string {
  const baseWords = numberToEnglishWords(baseRaw);
  const expClean = expRaw.replace(/^[{(]+|[})]+$/g, '').trim();
  if (expClean === '2' || expClean === '²') return `${baseWords} square`;
  if (expClean === '3' || expClean === '³') return `${baseWords} cube`;
  if (expClean.startsWith('-')) {
    const rest = expClean.slice(1).trim();
    const spokenRest = /^\d+(?:\.\d+)?$/.test(rest) ? numberToEnglishWords(rest) : rest;
    return `${baseWords} to the power minus ${spokenRest}`;
  }
  const spokenExp = /^\d+(?:\.\d+)?$/.test(expClean) ? numberToEnglishWords(expClean) : expClean;
  return `${baseWords} to the power ${spokenExp}`;
}

/**
 * Converts digits, Nepali number words, currency, degrees, percentages, powers, fractions,
 * and basic math expressions (+, -, =) into clean English spoken words in Latin script.
 * Works identically for both English and Nepali narration paths.
 */
export function convertNumbersAndMathSpeechToEnglish(text: string): string {
  let out = String(text || '').trim();
  if (!out) return '';

  // 1. Devanagari digits -> ASCII digits first
  out = replaceDevanagariDigits(out);

  // 2. Old Nepali number words -> English words
  out = replaceNepaliNumberWordsWithEnglish(out);

  // 3. Currency (Rs 500, Rs. 500, रु 500, रु. 500) -> rupees five hundred
  out = out.replace(/(?<![A-Za-z])(?:Rs\.?|रु\.?)\s*(\d+(?:,\d{3})*(?:\.\d+)?)/gi, (_m, n: string) => {
    return `rupees ${numberToEnglishWords(n)}`;
  });

  // 4. Fractions with powers in numerator or denominator (e.g. 1/7^x -> one over seven to the power x)
  out = out.replace(
    /(-?\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)\s*\^\s*(\{[^}]+\}|\([^)]+\)|[A-Za-z0-9+-]+)/g,
    (_m, num: string, denBase: string, exp: string) => {
      return `${numberToEnglishWords(num)} over ${speakPower(denBase, exp)}`;
    }
  );
  out = out.replace(
    /(\d+(?:\.\d+)?)\s*\^\s*(\{[^}]+\}|\([^)]+\)|[A-Za-z0-9+-]+)\s*\/\s*(\d+(?:\.\d+)?)/g,
    (_m, numBase: string, exp: string, den: string) => {
      return `${speakPower(numBase, exp)} over ${numberToEnglishWords(den)}`;
    }
  );

  // 5. Standalone percentages & degrees before generic digits
  out = out.replace(/(\d+(?:,\d{3})*(?:\.\d+)?)\s*%/g, (_m, n: string) => `${numberToEnglishWords(n)} percent`);
  out = out.replace(/(\d+(?:,\d{3})*(?:\.\d+)?)\s*°/g, (_m, n: string) => `${numberToEnglishWords(n)} degrees`);

  // 6. Numeric powers: 7^2 -> seven square, 7^3 -> seven cube, 7^x -> seven to the power x
  out = out.replace(
    /(\d+(?:\.\d+)?)\s*\^\s*(\{[^}]+\}|\([^)]+\)|[A-Za-z0-9+-]+)/g,
    (_m, base: string, exp: string) => speakPower(base, exp)
  );
  out = out.replace(/(\d+(?:\.\d+)?)\s*²/g, (_m, n: string) => `${numberToEnglishWords(n)} square`);
  out = out.replace(/(\d+(?:\.\d+)?)\s*³/g, (_m, n: string) => `${numberToEnglishWords(n)} cube`);

  // 7. Numeric fractions (e.g. 3/5 -> three over five, 50/7 -> fifty over seven)
  out = out.replace(
    /(?<![A-Za-z0-9])(-?\d+(?:\.\d+)?)\s*\/\s*(-?\d+(?:\.\d+)?)(?![A-Za-z0-9])/g,
    (_m, num: string, den: string) => `${numberToEnglishWords(num)} over ${numberToEnglishWords(den)}`
  );

  // 8. Negative numbers (-7 -> minus seven) when minus attaches directly to digits
  out = out.replace(/(?<![A-Za-z0-9)])-(\d+(?:,\d{3})*(?:\.\d+)?)/g, (_m, n: string) => {
    return `minus ${numberToEnglishWords(n)}`;
  });

  // 9. Math operators (+, -, =) with spaces so hyphenated English words like mid-term stay intact
  out = out.replace(/(?<=[\dA-Za-z\u0900-\u097F\s)])\s*\+\s*(?=[\dA-Za-z\u0900-\u097F\s(])/g, ' plus ');
  out = out.replace(/(?<=[\dA-Za-z\u0900-\u097F\s)])\s*=\s*(?=[\dA-Za-z\u0900-\u097F\s(-])/g, ' equals ');
  out = out.replace(/\s+-\s+/g, ' minus ');

  // 10. All remaining integers/decimals (49 -> forty nine, 2083 -> two thousand eighty three, 0.5 -> zero point five, 3x -> three x)
  out = out.replace(/(?<![A-Za-z0-9])(\d+(?:,\d{3})*(?:\.\d+)?)(?=[A-Za-z])/g, (_m, n: string) => {
    return `${numberToEnglishWords(n)} `;
  });
  out = out.replace(/(?<![A-Za-z0-9])(\d+(?:,\d{3})*(?:\.\d+)?)(?![A-Za-z0-9])/g, (_m, n: string) => {
    return numberToEnglishWords(n);
  });

  return out.replace(/\s+/g, ' ').replace(/\s+([,।.?!:;])/g, '$1').trim();
}

const ENGLISH_NUMBER_TO_DEVANAGARI_PHONETIC: Record<string, string> = {
  zero: 'जिरो',
  one: 'वन',
  two: 'टु',
  three: 'थ्री',
  four: 'फोर',
  five: 'फाइभ',
  six: 'सिक्स',
  seven: 'सेभेन',
  eight: 'एट',
  nine: 'नाइन',
  ten: 'टेन',
  eleven: 'इलेभेन',
  twelve: 'ट्वेल्भ',
  thirteen: 'थर्टिन',
  fourteen: 'फोर्टिन',
  fifteen: 'फिफटिन',
  sixteen: 'सिक्स्टिन',
  seventeen: 'सेभेन्टिन',
  eighteen: 'एटिन',
  nineteen: 'नाइन्टिन',
  twenty: 'ट्वेन्टी',
  thirty: 'थर्टी',
  forty: 'फोर्टी',
  fifty: 'फिफ्टी',
  sixty: 'सिक्स्टी',
  seventy: 'सेभेन्टी',
  eighty: 'एटी',
  ninety: 'नाइन्टी',
  hundred: 'हन्ड्रेड',
  thousand: 'थाउजेन्ड',
  million: 'मिलियन',
  billion: 'बिलियन',
};

const ENGLISH_NUM_WORD_RE = new RegExp(
  `\\b(${Object.keys(ENGLISH_NUMBER_TO_DEVANAGARI_PHONETIC).join('|')})\\b`,
  'gi'
);

/**
 * Maps English number words (seven, forty, nine, ...) to phonetic Devanagari (सेभेन, फोर्टी, नाइन, ...)
 * right before sending text to the TTS engine when ttsNumberMode === 'devanagari_phonetic'.
 */
export function convertEnglishNumberWordsToDevanagariPhonetic(text: string): string {
  return String(text || '').replace(ENGLISH_NUM_WORD_RE, (full) => {
    const key = full.toLowerCase();
    return ENGLISH_NUMBER_TO_DEVANAGARI_PHONETIC[key] || full;
  });
}

export const TTS_NUMBER_MODE_TEST_PHRASE =
  'seven plus forty nine equals fifty six, three over five';

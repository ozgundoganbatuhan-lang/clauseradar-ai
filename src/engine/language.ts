/**
 * Language guard. The rule engine only understands English; without this check a Turkish or German contract
 * would produce an empty (and therefore falsely reassuring) result.
 * Method: share of very common function words per language among the document's word tokens, plus a script
 * check for non-Latin alphabets. Deliberately simple and deterministic; it only has to tell "English" from "not".
 */
export interface LanguageGuess {
  /** ISO 639-1 code of the best guess, or "und" when the text is too short to tell. */
  code: string;
  name: string;
  english: boolean;
  /** Share of tokens that are English function words (0..1). */
  englishShare: number;
}

const STOP: Record<string, [string, string[]]> = {
  en: ['English', ['the', 'and', 'of', 'to', 'shall', 'in', 'any', 'by', 'or', 'be', 'for', 'this', 'that', 'with', 'is', 'may', 'not', 'such', 'its', 'party']],
  tr: ['Turkish', ['ve', 'bir', 'bu', 'ile', 'için', 'veya', 'olarak', 'tarafından', 'her', 'olan', 'de', 'da', 'madde', 'taraf', 'işbu', 'sözleşme', 'gün', 'içinde', 'eder', 'kabul']],
  de: ['German', ['der', 'die', 'das', 'und', 'des', 'den', 'dem', 'ist', 'nicht', 'oder', 'für', 'von', 'mit', 'wird', 'werden', 'ein', 'eine', 'dieser', 'vertrag', 'kann']],
  fr: ['French', ['le', 'la', 'les', 'des', 'du', 'et', 'est', 'dans', 'pour', 'par', 'une', 'que', 'ou', 'au', 'aux', 'sera', 'présent', 'contrat', 'toute', 'ne']],
  es: ['Spanish', ['el', 'la', 'los', 'las', 'del', 'que', 'en', 'por', 'para', 'una', 'con', 'se', 'será', 'presente', 'contrato', 'cualquier', 'no', 'su', 'al', 'partes']],
  it: ['Italian', ['il', 'la', 'di', 'che', 'del', 'della', 'per', 'con', 'una', 'non', 'presente', 'contratto', 'sono', 'gli', 'dei', 'delle', 'nel', 'alla', 'ogni', 'parti']],
  nl: ['Dutch', ['de', 'het', 'een', 'van', 'en', 'in', 'is', 'dat', 'op', 'te', 'voor', 'met', 'niet', 'door', 'deze', 'overeenkomst', 'zal', 'worden', 'partij', 'of']],
};

const SCRIPTS: [string, string, RegExp][] = [
  ['ar', 'Arabic', /[؀-ۿ]/g],
  ['ru', 'Russian (Cyrillic)', /[Ѐ-ӿ]/g],
  ['zh', 'Chinese / Japanese', /[぀-ヿ一-鿿]/g],
  ['el', 'Greek', /[Ͱ-Ͽ]/g],
  ['he', 'Hebrew', /[֐-׿]/g],
];

export function detectLanguage(text: string): LanguageGuess {
  const letters = text.replace(/[^\p{L}]/gu, '').length;
  for (const [code, name, re] of SCRIPTS) {
    const n = (text.match(re) ?? []).length;
    if (letters > 40 && n / letters > 0.3) return { code, name, english: false, englishShare: 0 };
  }
  const tokens = text.toLocaleLowerCase('en').match(/\p{L}+/gu) ?? [];
  if (tokens.length < 40) return { code: 'und', name: 'Unknown', english: true, englishShare: 0 };
  const shares = Object.entries(STOP).map(([code, [name, words]]) => {
    const set = new Set(words);
    return { code, name, share: tokens.filter((t) => set.has(t)).length / tokens.length };
  });
  const en = shares.find((s) => s.code === 'en')!;
  const best = shares.reduce((a, b) => (b.share > a.share ? b : a));
  // English legal text sits around 0.25-0.35; anything under 0.12 with another language ahead is not English.
  if (best.code !== 'en' && en.share < 0.12) return { code: best.code, name: best.name, english: false, englishShare: en.share };
  if (en.share < 0.06) return { code: 'und', name: 'an unrecognised language', english: false, englishShare: en.share };
  return { code: 'en', name: 'English', english: true, englishShare: en.share };
}

export const languageWarning = (g: LanguageGuess): string | null =>
  g.english
    ? null
    : `This document looks like it is written in ${g.name}, not English. ClauseRadar's rules only read English, so a short or empty list of findings here does not mean the contract is safe. Use an English version, or have it reviewed by someone who reads the language.`;

export type InputLanguage = 'vi' | 'en' | 'mixed' | 'unknown';

// Closed sets of common conversational words. An unfamiliar name, code token
// or emoji supplies no evidence for either language.
const VI_WORDS = new Set(
  'xin chao minh toi khong giup voi duoc hom khoe ngon ngu biet muon nao vay nhe chua cung oi'.split(' '),
);
const EN_WORDS = new Set(
  'hello hi hey thanks thank please yes you your i we my me it the this that is are can could would should have how what why when where with for and of help explain write review good morning evening today understand'.split(' '),
);
// Accented words must also fit a Vietnamese syllable. Borrowed words such as
// 'café' and 'résumé' in an English message otherwise look like Vietnamese.
const VI_SYLLABLE = /^(?:ngh|ng|nh|ch|gh|kh|ph|th|tr|qu|[bcdđghklmnpqrstvx])?[aăâeêioôơuưyàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]+(?:ch|ng|nh|[cmnpt])?$/u;
const VI_PHRASES = /(?:^|[^\p{L}])(?:cam on|lam on|ban oi)(?!\p{L})/u;

/** Lightweight vi/en detection used as a hint in automatic reply mode. */
export function detectInputLanguage(text: string): InputLanguage {
  const normalized = text.normalize('NFC').toLowerCase();
  let vi = VI_PHRASES.test(normalized);
  let en = false;
  for (const [word] of normalized.matchAll(/\p{L}+/gu)) {
    if (VI_WORDS.has(word) || (/[^a-z]/u.test(word) && VI_SYLLABLE.test(word))) vi = true;
    if (EN_WORDS.has(word)) en = true;
    if (vi && en) return 'mixed';
  }
  if (vi) return 'vi';
  if (en) return 'en';
  return 'unknown';
}

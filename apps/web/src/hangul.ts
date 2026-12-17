// 한글 자소 검색. apps/api/src/hangul.ts와 같은 코드다(두 앱이 코드를 공유하지 않아 복사해 두었다). 고치면 둘 다 고친다.
const INITIALS = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const VOWELS = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
const FINALS = ['', ...'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ'];
/** 겹모음·겹받침은 홑자소로 풀어, 치다 만 글자("ㅗ", "ㄹ")도 맞게 한다. */
const SPLIT: Record<string, string> = {
  ㅘ: 'ㅗㅏ', ㅙ: 'ㅗㅐ', ㅚ: 'ㅗㅣ', ㅝ: 'ㅜㅓ', ㅞ: 'ㅜㅔ', ㅟ: 'ㅜㅣ', ㅢ: 'ㅡㅣ',
  ㄳ: 'ㄱㅅ', ㄵ: 'ㄴㅈ', ㄶ: 'ㄴㅎ', ㄺ: 'ㄹㄱ', ㄻ: 'ㄹㅁ', ㄼ: 'ㄹㅂ', ㄽ: 'ㄹㅅ', ㄾ: 'ㄹㅌ', ㄿ: 'ㄹㅍ', ㅀ: 'ㄹㅎ', ㅄ: 'ㅂㅅ',
};
const split = (jamo: string) => SPLIT[jamo] ?? jamo;

function syllable(char: string) {
  const code = char.charCodeAt(0) - 0xac00;
  return code >= 0 && code <= 11171 ? { initial: INITIALS[Math.floor(code / 588)], vowel: VOWELS[Math.floor((code % 588) / 28)], final: FINALS[code % 28] } : null;
}

/** 글자를 자소로 푼다: "스마트" → "ㅅㅡㅁㅏㅌㅡ" */
const toJamo = (text: string) =>
  [...text].map((c) => { const s = syllable(c); return s ? s.initial + split(s.vowel) + split(s.final) : split(c); }).join('');

/** 글자마다 첫 자음만 남긴다: "스마트 스토어" → "ㅅㅁㅌㅅㅌㅇ" (공백 제외) */
const toInitials = (text: string) => [...text].filter((c) => c.trim()).map((c) => syllable(c)?.initial ?? c).join('');

/** 대소문자를 가리지 않는 부분 일치에 더해, 자소 단위와 초성 일치도 허용한다. 빈 검색어는 모두 맞는다. */
export function matchesText(text: string, query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const t = text.toLowerCase();
  if (t.includes(q) || toJamo(t).includes(toJamo(q))) return true;
  const compact = q.replace(/\s/g, '');
  return [...compact].every((c) => INITIALS.includes(c)) && toInitials(t).includes(compact);
}

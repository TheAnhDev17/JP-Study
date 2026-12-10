/** Pure helpers that clean the cells of the source Excel. */

const PICTO = /\p{Extended_Pictographic}️?|[0-9#*]️?⃣|️/gu;
const JP = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u;
const KANA_ONLY = /^[\p{Script=Hiragana}\p{Script=Katakana}ー・～〜\s]+$/u;

export const hasJapanese = (s: string) => JP.test(s);

/** Mostly Japanese (not a Vietnamese / English line quoting a word). */
export function looksJapanese(s: string): boolean {
  const jp = [...s].filter((c) => JP.test(c)).length;
  const latin = (s.match(/\p{Script=Latin}/gu) ?? []).length;
  return jp >= 2 && latin <= jp;
}

/** Normalise line breaks, drop emoji / keycaps, trim each line. */
export function clean(s: string | null | undefined): string {
  if (!s) return '';
  return s
    .replace(/\r\n?/g, '\n')
    .replace(PICTO, '')
    .split('\n')
    .map((l) => l.replace(/[ \t　]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export interface Headword {
  word: string;
  reading: string | null;
  meaning_en: string | null;
  meaning_vi: string | null;
}

/**
 * `1️⃣ 洗い出す（あらいだす）- Liệt kê` / `3. フォールバック（Fallback）` / `撤収 /てっしゅう/` / `CI/CD`.
 */
export function parseHeadword(raw: string): Headword | null {
  let s = clean(raw).replace(/\n+/g, ' ').trim();
  s = s.replace(/^\d+\s*[.)、．]\s*/, '').trim();
  if (!s) return null;
  let meaning_vi: string | null = null;
  // trailing "- meaning" (only when the dash follows the reading or a Japanese word)
  const dash = /^(.*?[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}）)])\s*[-–—]\s*(.+)$/u.exec(s);
  if (dash) {
    s = dash[1].trim();
    meaning_vi = dash[2].trim() || null;
  }
  let word = s;
  let paren: string | null = null;
  const p = /^(.+?)\s*[（(]\s*([^）)]+?)\s*[）)]\s*$/u.exec(s);
  const sl = /^(.+?)\s*[/／]\s*([^/／]+?)\s*[/／]\s*$/u.exec(s);
  if (p) {
    word = p[1].trim();
    paren = p[2].trim();
  } else if (sl && hasJapanese(sl[1])) {
    word = sl[1].trim();
    paren = sl[2].trim();
  }
  let reading: string | null = null;
  let meaning_en: string | null = null;
  if (paren) {
    if (KANA_ONLY.test(paren) && !/[～〜~]/.test(paren)) reading = paren.replace(/\s+/g, '');
    else if (!hasJapanese(paren)) meaning_en = paren;
  }
  if (!word) return null;
  return { word, reading, meaning_en, meaning_vi };
}

export interface Example {
  jp: string;
  vi: string | null;
}

const BULLET = /^[•・●◆◇■□▪︎\-–*]+\s*/u;
const SPEAKER = /^([^:：\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]{1,20})[:：]\s*/u;

/** Example cell: `🔹 JP\n(VN)` blocks or `💬 Khách hàng: JP\n(VN)` dialogues. */
export function parseExamples(raw: string | null | undefined): Example[] {
  const out: Example[] = [];
  let pending: Example | null = null;
  for (const line0 of clean(raw).split('\n')) {
    let line = line0.trim();
    if (!line) continue;
    const vi = /^[（(](.*?)[）)]?[.。]?$/su.exec(line);
    if (vi && !hasJapanese(vi[1])) {
      if (pending && !pending.vi) pending.vi = vi[1].trim();
      continue;
    }
    line = line.replace(BULLET, '').replace(SPEAKER, '').trim();
    if (!line || !hasJapanese(line)) continue;
    if (!looksJapanese(line)) continue; // a Vietnamese line quoting one word
    pending = { jp: line, vi: null };
    out.push(pending);
  }
  return out;
}

/** Split a reading that may hold several alternatives; keep the first kana one. */
export function cleanReading(raw: string | null | undefined): string | null {
  const s = clean(raw).split(/[\n,、/／]/)[0]?.trim() ?? '';
  return s && KANA_ONLY.test(s) && !/[～〜~]/.test(s) ? s.replace(/\s+/g, '') : null;
}

/** Plain text cell (meaning / usage / note): cleaned, `null` if empty. */
export function text(raw: string | null | undefined): string | null {
  const s = clean(raw);
  return s ? s : null;
}

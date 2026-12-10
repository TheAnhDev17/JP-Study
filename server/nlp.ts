import kuromoji from 'kuromoji';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { FuriSeg, Span } from '../shared/types';

const require = createRequire(import.meta.url);

export interface RawToken {
  surface: string;
  start: number;
  end: number;
  reading: string | null;
  base: string;
  pos: string;
  posDetail: string;
}

let tokenizer: Promise<kuromoji.Tokenizer<kuromoji.IpadicFeatures>> | null = null;

function getTokenizer() {
  tokenizer ??= new Promise((resolve, reject) => {
    const dicPath = path.join(path.dirname(require.resolve('kuromoji/package.json')), 'dict');
    kuromoji.builder({ dicPath }).build((err, t) => (err ? reject(err) : resolve(t)));
  });
  return tokenizer;
}

export const kataToHira = (s: string) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));

const KANJI = /[\p{Script=Han}々〆ヶ]/u;
export const hasKanji = (s: string) => KANJI.test(s);

/** Whole-token readings IPADIC gets wrong in everyday business Japanese. */
const READING_FIX: Record<string, string> = { この間: 'このあいだ', その間: 'そのあいだ', あの間: 'あのあいだ' };

/**
 * Context fixes on top of IPADIC: a standalone 間 after の / an adjective / 連体詞 is あいだ, not ま
 * (実装の間で, 長い間, 会議の間は). Compounds (間に合う, 間違い, 担当者間) are separate tokens and untouched.
 */
export function fixReadings(toks: RawToken[]): RawToken[] {
  return toks.map((t, i) => {
    const fixed = READING_FIX[t.surface];
    if (fixed) return { ...t, reading: fixed };
    const prev = toks[i - 1];
    if (t.surface === '間' && t.reading === 'ま' && prev && ['助詞', '形容詞', '連体詞'].includes(prev.pos)) return { ...t, reading: 'あいだ' };
    return t;
  });
}

export async function tokenize(text: string): Promise<RawToken[]> {
  const t = await getTokenizer();
  return fixReadings(t.tokenize(text).map((k) => {
    const start = k.word_position - 1;
    return {
      surface: k.surface_form,
      start,
      end: start + k.surface_form.length,
      reading: k.reading && k.reading !== '*' ? kataToHira(k.reading) : null,
      base: k.basic_form && k.basic_form !== '*' ? k.basic_form : k.surface_form,
      pos: k.pos,
      posDetail: k.pos_detail_1,
    };
  }));
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Put the reading only over the kanji runs: 洗い出して/あらいだして → 洗(あら)い出(だ)して. */
export function furigana(surface: string, reading: string | null): FuriSeg[] {
  if (!reading || !hasKanji(surface)) return [{ text: surface }];
  const parts = surface.match(/[\p{Script=Han}々〆ヶ]+|[^\p{Script=Han}々〆ヶ]+/gu) ?? [surface];
  const re = new RegExp(`^${parts.map((p) => (hasKanji(p) ? '(.+?)' : `(${escapeRe(kataToHira(p))})`)).join('')}$`, 'u');
  const m = re.exec(reading);
  if (!m) return [{ text: surface, rt: reading }];
  return parts.map((p, i) => (hasKanji(p) ? { text: p, rt: m[i + 1] } : { text: p }));
}

/**
 * Where the headword sits in a sentence (for a cloze card): exact text, then a token whose
 * dictionary form is the word (conjugated verb), then the longest prefix of ≥2 chars (整合を取る → 整合).
 */
export function findSpan(sentence: string, word: string, tokens: RawToken[]): Span | null {
  const i = sentence.indexOf(word);
  if (i >= 0) return { start: i, end: i + word.length };
  const tok = tokens.find((t) => t.base === word);
  if (tok) return { start: tok.start, end: tok.end };
  // compound verbs split by kuromoji: 洗い出す → 洗い + 出し
  for (let k = 0; k < tokens.length; k++) {
    let acc = '';
    for (let j = k; j < tokens.length && acc.length < word.length + 4; j++) {
      const last = tokens[j];
      if (acc + last.base === word) return { start: tokens[k].start, end: last.end };
      acc += last.surface;
    }
  }
  for (let len = word.length - 1; len >= 2; len--) {
    const p = word.slice(0, len);
    const at = sentence.indexOf(p);
    if (at >= 0) return { start: at, end: at + p.length };
  }
  return null;
}

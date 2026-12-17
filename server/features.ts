/** P2 features: writing check, AI enrich / add word, sentence mining. */
import type { MineWord, Note, Sentence, WriteGrade } from '../shared/types';
import { hasVi } from '../shared/vi';
import { autofill, type GlossItem, glossVi, gradeWriting } from './ai';
import type { DB } from './db';
import { wordKey } from './db';
import { tokenize } from './nlp';
import { recordMistakes, recordScore } from './mistakes';
import { looksJapanese } from './parse';
import { addNote, ensureWriteCards, getNote, sentencesOf } from './study';

/** Drop imported "example sentences" that are not Japanese (e.g. a Vietnamese meaning in the example column). */
export function cleanSentences(db: DB): number {
  const rows = db.prepare('SELECT id, jp FROM sentences').all() as { id: number; jp: string }[];
  const del = db.prepare('DELETE FROM sentences WHERE id = ? AND id NOT IN (SELECT sentence_id FROM cards WHERE sentence_id IS NOT NULL)');
  let n = 0;
  db.transaction(() => {
    for (const r of rows) if (!looksJapanese(r.jp)) n += del.run(r.id).changes;
  })();
  return n;
}

const PUNCT = /[\s。、，,．.！!？?「」『』（）()・…〜~：:；;"'“”‘’]/gu;
export const normalizeJp = (s: string) => s.normalize('NFKC').replace(PUNCT, '');

async function kana(s: string) {
  return (await tokenize(normalizeJp(s))).map((t) => t.reading ?? t.surface).join('');
}

/** Check a writing card answer: exact / same reading → no AI call; otherwise Claude grades. */
export async function checkWriting(db: DB, aiDir: string, cardId: number, answer: string): Promise<WriteGrade> {
  const row = db.prepare("SELECT note_id, sentence_id FROM cards WHERE id = ? AND type = 'write'").get(cardId) as
    | { note_id: number; sentence_id: number }
    | undefined;
  if (!row) throw new Error('Không tìm thấy thẻ viết.');
  const s = db.prepare('SELECT * FROM sentences WHERE id = ?').get(row.sentence_id) as Sentence | undefined;
  const note = getNote(db, row.note_id);
  if (!s || !note) throw new Error('Thẻ viết thiếu câu mẫu.');
  const g = await gradeTranslation(db, aiDir, { vi: s.vi ?? '', model: s.jp, word: note.word, answer });
  logAttempt(db, s.id, answer, g, 'card');
  return g;
}

/** Keep each graded translation (answer + AI verdict) for "Xem lại bài dịch". */
export function logAttempt(db: DB, sentenceId: number, answer: string, g: WriteGrade | null, via: 'translate' | 'card' = 'translate') {
  const grade = g ? JSON.stringify({ verdict: g.verdict, corrected: g.corrected, natural: g.natural, issues: g.issues, comment: g.comment, exact: !!g.exact }) : null;
  db.prepare('INSERT INTO translate_attempts (sentence_id, answer, score, grade, via) VALUES (?, ?, ?, ?, ?)').run(sentenceId, answer.trim().slice(0, 300), g?.score ?? 0, grade, via);
}

/** VN→JP answer: exact / same reading → no AI call; otherwise Claude grades. Logs the score and the mistakes. */
export async function gradeTranslation(db: DB, aiDir: string, a: { vi: string; model: string; word: string; answer: string }): Promise<WriteGrade> {
  const ans = a.answer.trim().slice(0, 300);
  if (!ans) throw new Error('Chưa nhập câu trả lời.');
  const base = { meaning_ok: true, uses_target: true, corrected: a.model, natural: a.model, issues: [], exact: true };
  if (normalizeJp(ans) === normalizeJp(a.model)) {
    recordScore(db, 'write', 100);
    return { ...base, verdict: 'correct', score: 100, comment: 'Chính xác như câu mẫu.', suggested: 3 };
  }
  if ((await kana(ans)) === (await kana(a.model))) {
    recordScore(db, 'write', 95);
    return { ...base, verdict: 'correct', score: 95, comment: 'Đúng — chỉ khác cách viết (kana/kanji) so với câu mẫu.', suggested: 3 };
  }
  const g = await gradeWriting(db, aiDir, { vi: a.vi, model: a.model, word: a.word, answer: ans });
  recordScore(db, 'write', g.score);
  if (g.verdict !== 'correct') {
    const issues = g.issues.length ? g.issues : g.corrected ? [{ part: ans, fix: g.corrected, why: g.comment }] : [];
    recordMistakes(db, 'write', `${a.vi} → ${a.model}`, issues);
  }
  return { ...g, exact: false };
}

/** Put a Vietnamese meaning where there is none; an English text that sat in meaning_vi moves to meaning_en. */
function setMeaningVi(db: DB, n: Note, vi: string) {
  if (hasVi(n.meaning_vi)) return;
  const old = n.meaning_vi && /[a-z]{2}/i.test(n.meaning_vi) ? n.meaning_vi : null;
  db.prepare('UPDATE notes SET meaning_vi = ?, meaning_en = COALESCE(meaning_en, ?) WHERE id = ?').run(vi, old, n.id);
}

/** Vietnamese meanings for words on screen that have none. Words of the bank keep the result. */
export async function glossWords(db: DB, aiDir: string, items: GlossItem[], gloss: typeof glossVi = glossVi): Promise<Record<string, string>> {
  const r = await gloss(db, aiDir, items);
  db.transaction(() => {
    for (const [word, vi] of Object.entries(r)) {
      const n = vi ? (db.prepare('SELECT * FROM notes WHERE key = ?').get(wordKey(word)) as Note | undefined) : undefined;
      if (n) setMeaningVi(db, n, vi);
    }
  })();
  return r;
}

/** Fill missing fields of a note with AI and add example sentences when it has fewer than 2. */
export async function enrichNote(db: DB, aiDir: string, id: number): Promise<Note & { sentences: Sentence[] }> {
  const note = getNote(db, id);
  if (!note) throw new Error('Không tìm thấy từ.');
  const before = sentencesOf(db, id);
  const ctx = before.find((s) => s.source === 'mine')?.jp ?? '';
  const a = await autofill(db, aiDir, note.word, ctx);
  db.transaction(() => {
    if (hasVi(a.meaning_vi)) setMeaningVi(db, note, a.meaning_vi);
    db.prepare(
      `UPDATE notes SET reading = COALESCE(reading, NULLIF(?, '')), han_viet = COALESCE(han_viet, NULLIF(?, '')),
         meaning_vi = COALESCE(meaning_vi, NULLIF(?, '')), meaning_en = COALESCE(meaning_en, NULLIF(?, '')),
         usage = COALESCE(usage, NULLIF(?, '')) WHERE id = ?`,
    ).run(a.reading, a.han_viet, a.meaning_vi, a.meaning_en, a.usage, id);
    if (before.filter((s) => s.vi).length < 2) {
      const ins = db.prepare("INSERT OR IGNORE INTO sentences (note_id, jp, vi, source, ai) VALUES (?, ?, ?, 'ai', 1)");
      for (const x of a.examples.slice(0, 3)) ins.run(id, x.jp, x.vi || null);
    }
  })();
  if (note.introduced_at) ensureWriteCards(db);
  return { ...getNote(db, id)!, sentences: sentencesOf(db, id) };
}

/**
 * A dictionary gloss (English) saved as the Vietnamese meaning → move it to meaning_en, so AI fills the real one.
 * Runs at every start: the other machine may still have a version that saves it that way.
 */
export function fixGlossMeanings(db: DB): number {
  const rows = db
    .prepare(
      `SELECT n.id, d.reading, d.word = n.word same FROM notes n JOIN dict d ON d.word = n.word AND d.gloss = n.meaning_vi WHERE n.source = 'mine'
       UNION SELECT n.id, d.reading, 0 FROM notes n JOIN dict d ON d.reading = n.word AND d.gloss = n.meaning_vi WHERE n.source = 'mine'`,
    )
    .all() as { id: number; reading: string; same: number }[];
  // the saved reading was the one of the inflected form (基づい → もとづい): take the dictionary's
  const up = db.prepare('UPDATE notes SET meaning_en = COALESCE(meaning_en, meaning_vi), meaning_vi = NULL, reading = COALESCE(?, reading) WHERE id = ? AND meaning_vi IS NOT NULL');
  return db.transaction(() => rows.reduce((n, r) => n + up.run(r.same ? r.reading : null, r.id).changes, 0))();
}

const RETRY_MS = 10 * 60_000;
const triedAt = new Map<number, number>();
let filling: Promise<void> | null = null;

/** Background: AI meaning / usage / examples for picked or learnt words without a Vietnamese meaning, and picked own words without usage. One at a time. */
export function fillMissing(db: DB, aiDir: string, fill: (id: number) => Promise<unknown> = (id) => enrichNote(db, aiDir, id)): Promise<void> {
  const next = () =>
    (
      db
        .prepare(
          `SELECT id, meaning_vi, source = 'mine' AND wanted_at IS NOT NULL AND usage IS NULL bare FROM notes WHERE wanted_at IS NOT NULL OR introduced_at IS NOT NULL
           ORDER BY COALESCE(wanted_at, introduced_at) DESC`,
        )
        .all() as { id: number; meaning_vi: string | null; bare: number }[]
    ).find((r) => (!hasVi(r.meaning_vi) || r.bare) && Date.now() - (triedAt.get(r.id) ?? 0) > RETRY_MS);
  const run = async () => {
    for (let n = next(); n; n = next()) {
      triedAt.set(n.id, Date.now());
      await fill(n.id).catch((e) => console.error('fill:', (e as Error).message));
    }
  };
  filling ??= run()
    .catch((e) => console.error('fill:', (e as Error).message)) // DB closed by a restart
    .finally(() => (filling = null));
  return filling;
}

/** Add a word typed by the user (fields already filled / edited in the dialog). */
export function addFullNote(
  db: DB,
  b: { word: string; reading?: string; han_viet?: string; meaning_vi?: string; meaning_en?: string; usage?: string; examples?: { jp: string; vi?: string; ai?: boolean }[] },
): Note {
  const n = addNote(db, { word: b.word, reading: b.reading, han_viet: b.han_viet, meaning_vi: b.meaning_vi, usage: b.usage, want: true });
  db.transaction(() => {
    if (b.meaning_en) db.prepare('UPDATE notes SET meaning_en = COALESCE(meaning_en, ?) WHERE id = ?').run(b.meaning_en, n.id);
    const ins = db.prepare("INSERT OR IGNORE INTO sentences (note_id, jp, vi, source, ai) VALUES (?, ?, ?, 'mine', ?)");
    for (const x of (b.examples ?? []).slice(0, 10)) if (x.jp?.trim()) ins.run(n.id, x.jp.trim(), x.vi?.trim() || null, x.ai ? 1 : 0);
  })();
  return getNote(db, n.id)!;
}

/** POS worth learning (IPADIC): nouns (not numbers / suffix / pronoun), verbs, adjectives, adverbs. */
function learnable(pos: string, detail: string, surface: string, base: string) {
  if (!['名詞', '動詞', '形容詞', '副詞', '形容動詞'].includes(pos)) return false;
  if (pos === '名詞' && ['数', '代名詞', '非自立', '接尾'].includes(detail)) return false;
  if (pos === '動詞' && ['非自立', '接尾'].includes(detail)) return false;
  if (/^[\p{Script=Hiragana}ー]{1,2}$/u.test(base)) return false; // する, ある, こと…
  if (/^[0-9０-９A-Za-zＡ-Ｚａ-ｚ\s]+$/u.test(surface)) return false;
  return true;
}

export const splitSentences = (text: string) =>
  text
    .replace(/\r/g, '')
    .split(/(?<=[。！？!?])|\n+/u)
    .map((s) => s.trim())
    .filter(Boolean);

/** Pasted work text → candidate words with bank status and JMdict gloss. */
export async function mine(db: DB, text: string): Promise<{ sentences: string[]; words: MineWord[] }> {
  const sentences = splitSentences(text.slice(0, 20_000));
  const byKey = new Map<string, MineWord>();
  for (const sentence of sentences) {
    for (const t of await compounds(db, sentence)) {
      if (!learnable(t.pos, t.detail, t.surface, t.base)) continue;
      const k = wordKey(t.base);
      const cur = byKey.get(k);
      if (cur) cur.count++;
      else
        byKey.set(k, {
          base: t.base,
          surface: t.surface,
          reading: t.surface === t.base ? t.reading : null,
          pos: t.pos,
          count: 1,
          sentence,
          status: 'unknown',
          gloss: null,
          meaning: null,
          noteId: null,
        });
    }
  }
  const words = [...byKey.values()];
  if (words.length) {
    const keys = words.map((w) => wordKey(w.base));
    const q = keys.map(() => '?').join(',');
    const notes = db.prepare(`SELECT id, key, introduced_at, meaning_vi FROM notes WHERE key IN (${q})`).all(...keys) as {
      id: number;
      key: string;
      introduced_at: string | null;
      meaning_vi: string | null;
    }[];
    const nm = new Map(notes.map((n) => [n.key, n]));
    const bases = words.map((w) => w.base);
    const dict = db.prepare(`SELECT word, reading, gloss FROM dict WHERE word IN (${bases.map(() => '?').join(',')}) ORDER BY id`).all(...bases) as {
      word: string;
      reading: string;
      gloss: string;
    }[];
    const dm = new Map<string, { reading: string; gloss: string }>();
    for (const d of dict) if (!dm.has(d.word)) dm.set(d.word, d);
    for (const w of words) {
      const n = nm.get(wordKey(w.base));
      if (n) {
        w.noteId = n.id;
        w.meaning = n.meaning_vi;
        w.status = n.introduced_at ? 'learned' : 'queued';
      }
      const d = dm.get(w.base);
      if (d) {
        w.gloss = d.gloss;
        w.reading ??= d.reading;
      }
    }
  }
  const order = { unknown: 0, queued: 1, learned: 2 };
  words.sort((a, b) => order[a.status] - order[b.status] || b.count - a.count);
  return { sentences, words };
}

/**
 * kuromoji splits compounds (切り戻し → 切り + 戻し, 洗い出して → 洗い + 出し + て).
 * Re-join 2–4 consecutive content tokens when the result is a word of the bank or JMdict (longest match first).
 */
export async function compounds(db: DB, text: string) {
  const toks = (await tokenize(text)).map((t) => ({ ...t, detail: t.posDetail }));
  const content = (t: (typeof toks)[number]) => ['名詞', '動詞', '接頭詞', '形容詞'].includes(t.pos);
  const cands = new Map<string, { i: number; j: number; surface: string; base: string }[]>();
  const all = new Set<string>();
  for (let i = 0; i < toks.length; i++) {
    for (let j = i + 1; j < Math.min(toks.length, i + 4); j++) {
      const seg = toks.slice(i, j + 1);
      if (!seg.every(content)) break;
      const surface = seg.map((t) => t.surface).join('');
      const base = seg.slice(0, -1).map((t) => t.surface).join('') + seg[seg.length - 1].base;
      const list = cands.get(String(i)) ?? [];
      list.push({ i, j, surface, base });
      cands.set(String(i), list);
      all.add(surface);
      all.add(base);
    }
  }
  if (!all.size) return toks;
  const words = [...all];
  const q = words.map(() => '?').join(',');
  const known = new Set<string>([
    ...(db.prepare(`SELECT DISTINCT word FROM dict WHERE word IN (${q})`).all(...words) as { word: string }[]).map((r) => r.word),
    ...(db.prepare(`SELECT word FROM notes WHERE key IN (${q})`).all(...words.map(wordKey)) as { word: string }[]).map((r) => wordKey(r.word)),
  ]);
  const has = (w: string) => known.has(w) || known.has(wordKey(w));
  const out: typeof toks = [];
  for (let i = 0; i < toks.length; i++) {
    const hit = (cands.get(String(i)) ?? []).sort((a, b) => b.j - a.j).find((c) => has(c.base) || has(c.surface));
    if (!hit) {
      out.push(toks[i]);
      continue;
    }
    const seg = toks.slice(hit.i, hit.j + 1);
    const base = has(hit.base) ? hit.base : hit.surface;
    out.push({
      ...seg[0],
      surface: hit.surface,
      end: seg[seg.length - 1].end,
      base,
      reading: base === hit.surface && seg.every((t) => t.reading) ? seg.map((t) => t.reading).join('') : null,
      pos: seg[seg.length - 1].pos === '動詞' && base !== hit.surface ? '動詞' : '名詞',
      detail: '一般',
    });
    i = hit.j;
  }
  return out;
}

/** Add mined words to the front of the queue (with the sentence they came from). */
export function addMined(db: DB, items: { base: string; reading?: string | null; gloss?: string | null; sentence?: string }[]): number {
  let n = 0;
  for (const it of items.slice(0, 200)) {
    if (!it.base?.trim()) continue;
    const note = addNote(db, { word: it.base, reading: it.reading ?? undefined, sentence: it.sentence });
    if (it.gloss) db.prepare('UPDATE notes SET meaning_en = COALESCE(meaning_en, ?) WHERE id = ?').run(it.gloss, note.id);
    n++;
  }
  return n;
}

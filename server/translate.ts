/** VN → JP translation practice: bank sentences (learned words first) or AI-made sentences by topic. */
import type { TranslateItem, TranslateReview, TranslateSource, WriteGrade } from '../shared/types';
import { AiError, arr, askJson, str } from './ai';
import type { DB } from './db';
import { cachedWriteGrade } from './ai';
import { gradeTranslation, logAttempt } from './features';
import { looksJapanese } from './parse';

type Row = { id: number; vi: string; jp: string; word: string | null; reading: string | null; meaning_vi: string | null; hints: string | null; attempts: number; best: number | null };

const COLS = `s.id, s.vi, s.jp, n.word, n.reading, n.meaning_vi, NULL hints,
  (SELECT COUNT(*) FROM translate_attempts t WHERE t.sentence_id = s.id) attempts,
  (SELECT MAX(score) FROM translate_attempts t WHERE t.sentence_id = s.id) best`;

const toItem = (r: Row): TranslateItem => ({
  id: r.id,
  vi: r.vi,
  jp: r.jp,
  hints: r.hints ? (JSON.parse(r.hints) as TranslateItem['hints']) : r.word ? [{ jp: r.word, reading: r.reading, vi: r.meaning_vi }] : [],
  attempts: r.attempts,
  best: r.best,
});

/** Never-tried first, then the weakest; shuffled inside each group. */
export function translateQueue(db: DB, source: Exclude<TranslateSource, 'ai'>, limit = 10): TranslateItem[] {
  const where = source === 'learned' ? 'AND n.introduced_at IS NOT NULL' : '';
  const rows = db
    .prepare(
      `SELECT ${COLS} FROM sentences s JOIN notes n ON n.id = s.note_id
       WHERE s.vi IS NOT NULL AND s.vi != '' AND length(s.jp) <= 80 ${where}
       ORDER BY (attempts > 0), (best >= 90), best, random() LIMIT ?`,
    )
    .all(Math.min(30, Math.max(1, limit))) as Row[];
  return rows.filter((r) => looksJapanese(r.jp)).map(toItem);
}

const learnedWords = (db: DB) =>
  (db.prepare('SELECT word FROM notes WHERE introduced_at IS NOT NULL ORDER BY introduced_at DESC LIMIT 20').all() as { word: string }[]).map((r) => r.word);

/** AI writes new practice sentences (stored as sentences with source 'ai-translate'). */
export async function aiTranslateSet(db: DB, aiDir: string, topic: string, level: 'short' | 'medium' | 'long' = 'medium'): Promise<TranslateItem[]> {
  const t = topic.trim().slice(0, 200);
  if (!t) throw new Error('Chọn hoặc nhập chủ đề.');
  const words = learnedWords(db);
  const len = level === 'short' ? 'ngắn (1 mệnh đề, 10–20 chữ)' : level === 'long' ? 'dài (2–3 mệnh đề, có lý do / điều kiện, 40–70 chữ)' : 'vừa (20–40 chữ)';
  const prompt = [
    'Tạo 6 câu luyện dịch Việt → Nhật cho BrSE/Comtor người Việt làm dự án phần mềm với khách Nhật.',
    `Chủ đề: ${t}`,
    `Độ dài câu tiếng Nhật: ${len}. Tiếng Nhật business tự nhiên (です・ます / kính ngữ khi nói với khách), đúng như người Nhật viết trong công việc thật.`,
    words.length ? `Ưu tiên dùng tự nhiên một số từ người học đã học: ${words.join('、')}` : '',
    'Câu tiếng Việt phải là tiếng Việt tự nhiên (không dịch word-by-word từ tiếng Nhật), có thể giữ thuật ngữ IT tiếng Anh như người Việt hay nói.',
    'Các câu khác nhau về mẫu ngữ pháp (〜ておく, 〜ため, 〜次第, 〜ていただけますか, bị động, sai khiến…).',
    'Trả về JSON: {"items": [{vi, jp, hints: 1–3 từ / mẫu khó trong câu, mỗi cái {jp, reading (hiragana), vi_note (nghĩa tiếng Việt ngắn)}}]}',
  ]
    .filter(Boolean)
    .join('\n');
  const j = await askJson(prompt, aiDir, (x) => (Array.isArray(x.items) ? x.items.map((i) => (i as Record<string, unknown>).vi) : []), 120_000);
  const items = arr(
    j.items,
    (x) => ({
      vi: str(x.vi),
      jp: str(x.jp),
      hints: arr(x.hints, (h) => ({ jp: str(h.jp), reading: str(h.reading) || null, vi: str(h.vi_note ?? h.vi) || null }), 3).filter((h) => h.jp),
    }),
    8,
  ).filter((x) => x.vi && x.jp && looksJapanese(x.jp));
  if (!items.length) throw new AiError('Claude không tạo được câu.');
  const ins = db.prepare("INSERT INTO sentences (note_id, jp, vi, source, ai) VALUES (NULL, ?, ?, 'ai-translate', 1)");
  return db.transaction(() =>
    items.map((x) => {
      const id = Number(ins.run(x.jp, x.vi).lastInsertRowid);
      return { id, vi: x.vi, jp: x.jp, hints: x.hints, attempts: 0, best: null };
    }),
  )();
}

export async function checkTranslation(db: DB, aiDir: string, sentenceId: number, answer: string): Promise<WriteGrade & { model: string }> {
  const r = db.prepare(`SELECT ${COLS} FROM sentences s LEFT JOIN notes n ON n.id = s.note_id WHERE s.id = ?`).get(sentenceId) as Row | undefined;
  if (!r || !r.vi) throw new Error('Không tìm thấy câu.');
  const g = await gradeTranslation(db, aiDir, { vi: r.vi, model: r.jp, word: r.word ?? '', answer });
  logAttempt(db, sentenceId, answer, g);
  return { ...g, model: r.jp };
}

/** "Chịu" — counted as a 0 attempt so the sentence comes back first. */
export function giveUp(db: DB, sentenceId: number) {
  db.prepare("INSERT INTO translate_attempts (sentence_id, answer, score) VALUES (?, '', 0)").run(sentenceId);
}

export function translateStats(db: DB) {
  return db.prepare('SELECT COUNT(*) n, COUNT(DISTINCT sentence_id) sentences, AVG(score) avg FROM translate_attempts').get() as { n: number; sentences: number; avg: number | null };
}

export type ReviewFilter = 'all' | 'weak' | 'giveup';

/** Past translations, newest first: answer vs corrected / natural / model, with the AI notes. */
export function translateHistory(db: DB, filter: ReviewFilter = 'all', offset = 0, limit = 30): { total: number; items: TranslateReview[] } {
  const where = filter === 'weak' ? "t.answer != '' AND t.score < 80" : filter === 'giveup' ? "t.answer = ''" : '1';
  const total = (db.prepare(`SELECT COUNT(*) n FROM translate_attempts t WHERE ${where}`).get() as { n: number }).n;
  const rows = db
    .prepare(
      `SELECT t.id, t.sentence_id, t.answer, t.score, t.grade, t.via, t.created_at, s.vi, s.jp, n.word
       FROM translate_attempts t JOIN sentences s ON s.id = t.sentence_id LEFT JOIN notes n ON n.id = s.note_id
       WHERE ${where} ORDER BY t.created_at DESC, t.id DESC LIMIT ? OFFSET ?`,
    )
    .all(Math.min(100, limit), Math.max(0, offset)) as {
    id: number; sentence_id: number; answer: string; score: number; grade: string | null; via: string; created_at: string; vi: string | null; jp: string; word: string | null;
  }[];
  const items = rows.map((r): TranslateReview => {
    let g = r.grade ? (JSON.parse(r.grade) as Partial<WriteGrade>) : null;
    if (!g && r.answer) g = cachedWriteGrade(db, { vi: r.vi ?? '', model: r.jp, word: r.word ?? '', answer: r.answer });
    const exact = !!g?.exact || (!g && r.score >= 95);
    return {
      id: r.id,
      sentenceId: r.sentence_id,
      at: r.created_at,
      via: r.via === 'card' ? 'card' : 'translate',
      vi: r.vi ?? '',
      model: r.jp,
      answer: r.answer,
      score: r.score,
      verdict: g?.verdict ?? (r.answer ? (r.score >= 80 ? 'correct' : r.score >= 50 ? 'acceptable' : 'wrong') : 'wrong'),
      corrected: exact ? '' : g?.corrected ?? '',
      natural: exact ? '' : g?.natural ?? '',
      issues: g?.issues ?? [],
      comment: g?.comment ?? '',
    };
  });
  return { total, items };
}

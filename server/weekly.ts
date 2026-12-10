/** P4 weekly dialogue: one AI dialogue that reuses the words learned this week, plus a short quiz. */
import type { Weekly } from '../shared/types';
import { AiError, arr, askJson, cached, pluck, str } from './ai';
import type { DB } from './db';
import { getSettings, studyDay } from './study';

const DAY = 86_400_000;

export function weekWords(db: DB, now = new Date()) {
  const { start } = studyDay(now, getSettings(db).dayStartHour);
  const since = new Date(start.getTime() - 6 * DAY).toISOString();
  type W = { id: number; word: string; reading: string | null; meaning_vi: string | null };
  let rows = db
    .prepare('SELECT id, word, reading, meaning_vi FROM notes WHERE introduced_at >= ? ORDER BY introduced_at DESC LIMIT 12')
    .all(since) as W[];
  if (rows.length < 4) rows = db.prepare('SELECT id, word, reading, meaning_vi FROM notes WHERE introduced_at IS NOT NULL ORDER BY introduced_at DESC LIMIT 8').all() as W[];
  return { since: since.slice(0, 10), rows };
}

export async function weekly(db: DB, aiDir: string, variant = 0, now = new Date()): Promise<Weekly & { week: string; variant: number }> {
  const { since, rows } = weekWords(db, now);
  if (!rows.length) throw new Error('Học vài từ trước — hội thoại tuần dùng chính các từ bạn đã học.');
  const words = rows.map((r) => ({ word: r.word, reading: r.reading, meaning_vi: r.meaning_vi }));
  const key = `weekly:v1\n${since}\n${rows.map((r) => r.id).join(',')}\n${variant}`;
  const w = await cached(db, key, async () => {
    const prompt = [
      'Viết một đoạn hội thoại ôn tập cuối tuần cho BrSE/Comtor người Việt.',
      `Từ đã học tuần này (dùng được càng nhiều càng tốt, đúng nghĩa, có thể chia động từ): ${rows
        .map((r) => `${r.word}${r.reading ? `（${r.reading}）` : ''}${r.meaning_vi ? ` = ${r.meaning_vi}` : ''}`)
        .join('; ')}`,
      variant ? `Đây là phiên bản thứ ${variant + 1}: chọn bối cảnh khác hẳn các bản trước.` : '',
      'Bối cảnh: dự án phần mềm với khách Nhật (họp, chat, điện thoại, review…). Hai người: một người Nhật phía khách và BrSE người Việt (tên グエン).',
      'Tiếng Nhật business tự nhiên, 8–12 lượt, mỗi lượt 1–2 câu.',
      '',
      'Trả về JSON với các khoá:',
      '- title_vi: tên bài ngắn',
      '- situation_vi: 1 câu mô tả bối cảnh',
      '- lines: [{speaker (tên người nói, tiếng Nhật, vd 田中 / グエン), jp, vi}]',
      '- questions: 3 câu hỏi đọc hiểu bằng tiếng Việt, mỗi câu {q, options: 3–4 lựa chọn tiếng Việt, answer: chỉ số đáp án đúng (bắt đầu từ 0), explain: giải thích ngắn tiếng Việt, trích câu trong hội thoại}',
    ]
      .filter(Boolean)
      .join('\n');
    const j = await askJson(prompt, aiDir, (x) => [x.situation_vi, ...pluck(x.questions, 'explain')], 120_000);
    const lines = arr(j.lines, (x) => ({ speaker: str(x.speaker), jp: str(x.jp), vi: str(x.vi) }), 16).filter((l) => l.jp);
    if (lines.length < 3) throw new AiError('Claude không tạo được hội thoại.');
    const questions = arr(
      j.questions,
      (x) => {
        const options = Array.isArray(x.options) ? x.options.map(str).filter(Boolean).slice(0, 4) : [];
        const answer = Math.round(Number(x.answer));
        return { q: str(x.q), options, answer: answer >= 0 && answer < options.length ? answer : -1, explain: str(x.explain) };
      },
      4,
    ).filter((q) => q.q && q.options.length >= 2 && q.answer >= 0);
    return { title: str(j.title_vi), situation: str(j.situation_vi), lines, questions };
  });
  return { ...w, words, week: since, variant };
}

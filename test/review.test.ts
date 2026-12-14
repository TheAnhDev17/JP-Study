import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { writeKey } from '../server/ai';
import { openDb } from '../server/db';
import { logAttempt } from '../server/features';
import { giveUp, translateHistory } from '../server/translate';
import { diffChars } from '../src/components/Diff';
import type { WriteGrade } from '../shared/types';

const grade = (score: number, corrected: string): WriteGrade => ({
  verdict: score >= 80 ? 'correct' : 'wrong', score, meaning_ok: true, uses_target: true, corrected, natural: corrected, issues: [{ part: 'を', fix: 'が', why: 'tự động từ' }], comment: 'nhận xét', suggested: 2,
});

describe('Xem lại bài dịch', () => {
  it('lists attempts newest first with the stored AI verdict; filters weak / give-up', () => {
    const db = openDb(':memory:');
    const sid = Number(db.prepare("INSERT INTO sentences (note_id, jp, vi, source, ai) VALUES (NULL, '障害が発生しました。', 'Đã xảy ra sự cố.', 'x', 0)").run().lastInsertRowid);
    logAttempt(db, sid, '障害を発生しました。', grade(60, '障害が発生しました。'));
    logAttempt(db, sid, '障害が発生しました。', grade(100, '障害が発生しました。'), 'card');
    giveUp(db, sid);
    const all = translateHistory(db);
    expect(all.total).toBe(3);
    const weak = translateHistory(db, 'weak').items;
    expect(weak).toMatchObject([{ answer: '障害を発生しました。', corrected: '障害が発生しました。', score: 60, verdict: 'wrong', via: 'translate' }]);
    expect(weak[0].issues[0]).toEqual({ part: 'を', fix: 'が', why: 'tự động từ' });
    expect(translateHistory(db, 'giveup').items).toMatchObject([{ answer: '' }]);
  });

  it('older attempts (no grade column) get their verdict back from the AI cache', () => {
    const db = openDb(':memory:');
    const sid = Number(db.prepare("INSERT INTO sentences (note_id, jp, vi, source, ai) VALUES (NULL, 'A。', 'a', 'x', 0)").run().lastInsertRowid);
    db.prepare("INSERT INTO translate_attempts (sentence_id, answer, score) VALUES (?, 'B。', 50)").run(sid);
    const k = crypto.createHash('sha256').update(writeKey({ vi: 'a', model: 'A。', word: '', answer: 'B。' })).digest('hex');
    db.prepare('INSERT INTO ai_cache (key, value) VALUES (?, ?)').run(k, JSON.stringify(grade(50, 'C。')));
    expect(translateHistory(db).items[0]).toMatchObject({ corrected: 'C。', comment: 'nhận xét' });
  });

  it('char diff marks what to drop and what to add', () => {
    expect(diffChars('障害を発生', '障害が発生')).toEqual([
      { t: 'same', s: '障害' },
      { t: 'del', s: 'を' },
      { t: 'ins', s: 'が' },
      { t: 'same', s: '発生' },
    ]);
  });
});

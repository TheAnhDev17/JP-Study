import { describe, expect, it } from 'vitest';
import { hasVi } from '../shared/vi';
import { openDb } from '../server/db';
import { pruneHistory, putSettings } from '../server/study';
import { drillHistory, logDrill, regradeDrill } from '../server/drills';

describe('Bài học › Lịch sử', () => {
  it('keeps right and wrong answers, filters them, and takes the AI verdict of a second look', () => {
    const db = openDb(':memory:');
    const base = { prompt: 'Mail cho khách: server đang dừng để bảo trì.', model: 'サーバーが停止しております。', explain: 'vì sao' };
    logDrill(db, { ...base, drill: 'nuance', grp: 'Bị động vs tự động từ', answer: base.model, result: 'correct' });
    const id = logDrill(db, { ...base, drill: 'transform', answer: 'サーバーを停止されております。', result: 'wrong' });
    logDrill(db, { ...base, drill: 'transform', answer: '', result: 'skip' });

    expect(drillHistory(db, '', 'all')).toMatchObject({ all: 3, right: 1, wrong: 2 });
    expect(drillHistory(db, 'nuance', 'all').items).toMatchObject([{ ...base, result: 'correct', grp: 'Bị động vs tự động từ', issues: [] }]);
    expect(drillHistory(db, '', 'wrong').items.map((x) => x.result)).toEqual(['skip', 'wrong']);

    regradeDrill(db, id, { result: 'acceptable', comment: 'Được', issues: [{ part: 'を', fix: 'が', why: 'chủ ngữ' }] });
    const t = drillHistory(db, 'transform', 'right');
    expect(t).toMatchObject({ all: 2, right: 1, wrong: 1 });
    expect(t.items[0]).toMatchObject({ result: 'acceptable', model: base.model, explain: 'vì sao', comment: 'Được' });
    expect(() => logDrill(db, { ...base, drill: 'x' as 'nuance', answer: 'a', result: 'wrong' })).toThrow();
  });

  it('deletes old history only when the setting asks for it', () => {
    const db = openDb(':memory:');
    const b = { drill: 'nuance' as const, prompt: 'p', answer: 'a', model: 'm', result: 'correct' as const };
    const old = logDrill(db, b);
    db.prepare("UPDATE drill_attempts SET created_at = '2026-11-01T00:00:00.000Z' WHERE id = ?").run(old);
    db.prepare("UPDATE drill_attempts SET created_at = '2026-12-10T00:00:00.000Z' WHERE id = ?").run(logDrill(db, b));
    const now = new Date('2026-12-17T00:00:00Z');
    expect(pruneHistory(db, now)).toBe(0); // default: keep all
    expect(putSettings(db, { historyDays: 5 }).historyDays).toBe(0); // not an offered value
    putSettings(db, { historyDays: 30 });
    expect(pruneHistory(db, now)).toBe(1);
    expect(drillHistory(db, '', 'all').all).toBe(1);
  });
});

import { fill, QUIZ } from '../src/data/grammar';
import { NUANCE } from '../src/data/nuance';
it('every quiz sentence has a Vietnamese meaning', () => {
  for (const q of [...QUIZ, ...NUANCE]) expect(hasVi(q.vi), q.vi).toBe(true);
  expect(new Set(QUIZ.map((q) => fill(q.q, q.options[q.answer]))).size).toBe(QUIZ.length);
});

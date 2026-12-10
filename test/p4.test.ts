import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { openDb } from '../server/db';
import { checkKeigo, keigoForms, listLessons, readLessons, saveLessons } from '../server/lessons';
import { listMistakes, practiceMistake, recordMistakes, relearn, weakWords } from '../server/mistakes';
import { listRoleplays } from '../server/roleplay';
import { statsDetail } from '../server/statsDetail';
import { addNote, gradeCard, introduce } from '../server/study';

describe('mistake notebook', () => {
  it('same mistake again → count + 1 and re-opened; no-op corrections skipped', () => {
    const db = openDb(':memory:');
    expect(recordMistakes(db, 'write', 'ctx', [{ part: '確認する', fix: '確認いたします', why: 'khiêm nhường' }, { part: 'です', fix: 'です。', why: '' }])).toBe(1);
    const [m] = listMistakes(db, { status: 'open' });
    db.prepare("UPDATE mistakes SET resolved_at = '2026-01-01' WHERE id = ?").run(m.id);
    expect(listMistakes(db, { status: 'open' })).toHaveLength(0);
    recordMistakes(db, 'write', 'ctx2', [{ part: '確認する', fix: '確認いたします', why: '' }]);
    const [again] = listMistakes(db, { status: 'open' });
    expect(again.count).toBe(2);
    expect(again.why).toBe('khiêm nhường'); // empty why keeps the old explanation
    expect(again.context).toBe('ctx2');
  });

  it('retyping the fix (same reading) resolves it; a wrong retype counts as another miss', async () => {
    const db = openDb(':memory:');
    recordMistakes(db, 'keigo', 'ctx', [{ part: '言う', fix: '申し上げる', why: '' }]);
    const id = listMistakes(db, {})[0].id;
    const bad = await practiceMistake(db, id, '言います');
    expect(bad.ok).toBe(false);
    expect(bad.mistake.count).toBe(2);
    const ok = await practiceMistake(db, id, 'もうしあげる');
    expect(ok.ok).toBe(true);
    expect(ok.mistake.resolved_at).not.toBeNull();
  });

  it('weak words = rated "Quên" twice or more; relearn makes every card due now', async () => {
    const db = openDb(':memory:');
    const n = addNote(db, { word: '洗い出す', meaning_vi: 'liệt kê' });
    await introduce(db, n.id);
    const card = db.prepare("SELECT id FROM cards WHERE note_id = ? AND type = 'recognize'").get(n.id) as { id: number };
    gradeCard(db, card.id, 1);
    expect(weakWords(db)).toHaveLength(0);
    gradeCard(db, card.id, 1);
    expect(weakWords(db)[0]).toMatchObject({ word: '洗い出す', fails: 2 });
    db.prepare("UPDATE cards SET due = '2099-01-01T00:00:00.000Z'").run();
    expect(relearn(db, n.id)).toBeGreaterThan(0);
    const due = db.prepare('SELECT MAX(due) d FROM cards WHERE note_id = ?').get(n.id) as { d: string };
    expect(due.d < '2099').toBe(true);
  });
});

async function workbook() {
  const wb = new ExcelJS.Workbook();
  const k = wb.addWorksheet('尊敬語');
  k.addRow(['よく使う敬語30']);
  k.addRow(['基本形', '尊敬語', '謙譲語', '丁寧語']);
  k.addRow(['言う', 'おっしゃる、言われる', '申す、申し上げる', '言います']);
  k.addRow(['会社', '貴社（きしゃ） 御社（おんしゃ）', '弊社（へいしゃ）', '–']);
  k.addRow([]);
  k.addRow(['×', '○']);
  k.addRow(['了解しました', '承知しました、かしこまりました']);
  const m = wb.addWorksheet('MailPresentation');
  m.addRow(['✳️ご多忙の中', '■ Nghĩa: lúc bận\n●ご多忙の中恐縮ですが']);
  m.addRow([null, '■ Ví dụ thêm\n●ご多忙のところ']);
  m.addRow(['【Các cụm dùng thay thế trong câu】', '🔶はじめまして (lần đầu)\n●はじめてご連絡いたします。']);
  const t = wb.addWorksheet('Bố cục email');
  for (let i = 1; i < 16; i++) t.addRow(['x']);
  const r16 = t.getRow(16);
  r16.getCell(3).value = '報告';
  r16.getCell(6).value = '進歩の報告';
  r16.getCell(11).value = '「」の進歩状況につきまして、報告いたします。';
  t.getRow(17).getCell(11).value = 'ご確認お願いいたします。';
  return wb;
}

describe('lessons', () => {
  it('reads keigo table, ×/○ pairs, merged mail articles and fixes template typos', async () => {
    const rows = readLessons(await workbook());
    const keigo = rows.filter((r) => r.kind === 'keigo');
    expect(keigo.map((r) => r.title)).toEqual(['言う', '会社']);
    expect(keigo[1].category).toBe('Danh từ');
    expect(JSON.parse(keigo[1].body).teinei).toBe('');
    expect(rows.find((r) => r.kind === 'keigo-fix')?.body).toContain('承知しました');
    const arts = rows.filter((r) => r.kind === 'mail-article');
    expect(arts[0].title).toBe('ご多忙の中');
    expect(arts[0].body).toContain('ご多忙のところ'); // continuation row merged
    expect(arts[1].title).toBe('はじめまして (lần đầu)');
    const tpl = rows.find((r) => r.kind === 'mail-template')!;
    expect(tpl.title).toBe('進捗の報告');
    expect(tpl.body).toBe('「」の進捗状況につきまして、報告いたします。\nご確認お願いいたします。');
  });

  it('keigo forms: split, drop notes, keep readings', () => {
    expect(keigoForms('（自分が一方的に行う行為の場合）いたす')).toEqual(['いたす']);
    expect(keigoForms('貴社（きしゃ） 御社（おんしゃ）')).toEqual(['貴社', 'きしゃ', '御社', 'おんしゃ']);
    expect(keigoForms('弊紙（へいし）・小紙（しょうし）')).toEqual(['弊紙', 'へいし', '小紙', 'しょうし']);
  });

  it('keigo drill: any listed form (or its reading) is right; a miss goes to the notebook', async () => {
    const db = openDb(':memory:');
    saveLessons(db, readLessons(await workbook()));
    const iu = listLessons(db).find((l) => l.title === '言う')!;
    expect((await checkKeigo(db, iu.id, 'kenjo', '申し上げる')).ok).toBe(true);
    expect((await checkKeigo(db, iu.id, 'kenjo', 'もうす')).ok).toBe(true);
    const r = await checkKeigo(db, iu.id, 'sonkei', '申す');
    expect(r.ok).toBe(false);
    expect(listMistakes(db, { kind: 'keigo' })[0]).toMatchObject({ wrong: '申す', fix: 'おっしゃる' });
    const fix = listLessons(db).find((l) => l.kind === 'keigo-fix')!;
    expect((await checkKeigo(db, fix.id, 'right', 'かしこまりました')).ok).toBe(true);
  });
});

describe('stats detail', () => {
  it('buckets reviews per study day and forecasts due cards', async () => {
    const db = openDb(':memory:');
    const now = new Date('2026-12-10T10:00:00');
    const n = addNote(db, { word: '確認', meaning_vi: 'xác nhận' });
    await introduce(db, n.id, now);
    const c = db.prepare("SELECT id FROM cards WHERE type = 'recognize'").get() as { id: number };
    gradeCard(db, c.id, 3, now);
    db.prepare('INSERT INTO speech_attempts (text, transcript, score, created_at) VALUES (?, ?, ?, ?)').run('a', 'a', 80, now.toISOString());
    const s = statsDetail(db, now, 30);
    expect(s.days).toHaveLength(30);
    const today = s.days[s.days.length - 1];
    expect(today).toMatchObject({ day: '2026-12-10', reviews: 1, newWords: 1, speak: 1 });
    expect(s.forecast).toHaveLength(14);
    const total = (db.prepare('SELECT COUNT(*) n FROM cards').get() as { n: number }).n;
    expect(s.forecast.reduce((a, d) => a + d.due, 0)).toBe(total); // all due within 14 days
    expect(s.speakAvg30).toBe(80);
    expect(s.cards.learning + s.cards.new + s.cards.young + s.cards.mature).toBe(total);
  });

  it('role-play list summarises turns and score', () => {
    const db = openDb(':memory:');
    db.prepare('INSERT INTO roleplays (scenario, title, messages, summary) VALUES (?, ?, ?, ?)').run(
      'bug',
      'Bug',
      JSON.stringify([{ role: 'ai', jp: 'a' }, { role: 'me', jp: 'b' }, { role: 'ai', jp: 'c' }]),
      JSON.stringify({ score: 70, strengths: [], improve: [], phrases: [] }),
    );
    expect(listRoleplays(db)[0]).toMatchObject({ turns: 1, score: 70 });
  });
});

describe('grammar lesson data', async () => {
  const { QUIZ, fill } = await import('../src/data/grammar');
  it('every question has exactly one blank and a valid answer', () => {
    for (const q of QUIZ) {
      expect(q.q.split('（　）')).toHaveLength(2);
      expect(q.answer).toBeGreaterThanOrEqual(0);
      expect(q.answer).toBeLessThan(q.options.length);
      expect(new Set(q.options).size).toBe(q.options.length);
    }
    expect(fill(QUIZ[0].q, 'が')).not.toContain('（　）');
  });
  it('grammar misses go to the notebook as full sentences', () => {
    const db = openDb(':memory:');
    recordMistakes(db, 'grammar', 'が/を', [{ part: '不具合を発生しました。', fix: '不具合が発生しました。', why: 'tự động từ' }]);
    expect(listMistakes(db, { kind: 'grammar' })[0]).toMatchObject({ fix: '不具合が発生しました。' });
  });
});

describe('translation practice', async () => {
  const { checkTranslation, giveUp, translateQueue } = await import('../server/translate');
  const seed = async () => {
    const db = openDb(':memory:');
    const a = addNote(db, { word: '洗い出す', meaning_vi: 'liệt kê' });
    const b = addNote(db, { word: '棚卸し', meaning_vi: 'rà soát' });
    const ins = db.prepare("INSERT INTO sentences (note_id, jp, vi, source) VALUES (?, ?, ?, 'test')");
    const s1 = Number(ins.run(a.id, '影響範囲を洗い出します。', 'Tôi sẽ liệt kê phạm vi ảnh hưởng.').lastInsertRowid);
    ins.run(b.id, '課題を棚卸しします。', 'Rà soát các vấn đề.');
    ins.run(a.id, 'no vietnamese', null);
    await introduce(db, a.id);
    return { db, s1 };
  };

  it('learned source only uses introduced words; hint = the word', async () => {
    const { db } = await seed();
    const q = translateQueue(db, 'learned');
    expect(q.map((x) => x.jp)).toEqual(['影響範囲を洗い出します。']);
    expect(q[0].hints[0]).toMatchObject({ jp: '洗い出す', vi: 'liệt kê' });
    expect(translateQueue(db, 'bank')).toHaveLength(2);
  });

  it('exact answer is graded without AI, logged, and tried sentences go to the back', async () => {
    const { db, s1 } = await seed();
    const g = await checkTranslation(db, '', s1, '影響範囲を洗い出します');
    expect(g).toMatchObject({ verdict: 'correct', score: 100, model: '影響範囲を洗い出します。' });
    const same = await checkTranslation(db, '', s1, 'えいきょうはんいをあらいだします。');
    expect(same.score).toBe(95);
    expect(translateQueue(db, 'bank')[0].jp).toBe('課題を棚卸しします。');
    giveUp(db, s1);
    expect(translateQueue(db, 'bank').find((x) => x.id === s1)).toMatchObject({ attempts: 3, best: 100 });
  });
});

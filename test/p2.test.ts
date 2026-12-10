import { describe, expect, it } from 'vitest';
import { openDb } from '../server/db';
import { addMined, checkWriting, mine, normalizeJp, splitSentences } from '../server/features';
import { saveEntries } from '../server/importExcel';
import { commit, decodeText, parseCsv, preview } from '../server/importFile';
import { ensureWriteCards, introduce, nextCard, putSettings, stats } from '../server/study';

const entry = (word: string, rank: number, ex: { jp: string; vi: string | null }[] = []) => ({
  word, reading: null, han_viet: null, meaning_vi: `nghĩa ${word}`, meaning_en: null, usage: null, note: null,
  source: 'it-core', rank, examples: ex,
});
const NOW = new Date('2026-12-10T03:00:00Z');
const DAY = 86_400_000;

describe('writing cards', () => {
  it('created on introduce (due the next day), skipping sentences without translation', async () => {
    const db = openDb(':memory:');
    saveEntries(db, [
      entry('洗い出す', 1, [{ jp: '影響範囲を洗い出してから決めます。', vi: 'Liệt kê phạm vi ảnh hưởng rồi quyết định.' }]),
      entry('照合', 2, [{ jp: 'データを照合します。', vi: null }]),
    ]);
    await introduce(db, 1, NOW);
    await introduce(db, 2, NOW);
    const w = db.prepare("SELECT note_id, due FROM cards WHERE type = 'write'").all() as { note_id: number; due: string }[];
    expect(w.map((x) => x.note_id)).toEqual([1]);
    expect(new Date(w[0].due).getTime()).toBeGreaterThan(NOW.getTime() + 12 * 3600_000);
    const later = new Date(NOW.getTime() + 2 * DAY);
    db.prepare("UPDATE cards SET due = ? WHERE type != 'write'").run(new Date(later.getTime() + DAY).toISOString());
    const c = (await nextCard(db, null, later))!;
    expect(c.type).toBe('write');
    expect(c.write?.vi).toBe('Liệt kê phạm vi ảnh hưởng rồi quyết định.');
    // turned off → hidden from the queue and the counts
    putSettings(db, { practiceWrite: false });
    expect(await nextCard(db, null, later)).toBeNull();
    expect(stats(db, later).dueNow).toBe(0);
  });

  it('backfill for notes learned before writing cards existed', async () => {
    const db = openDb(':memory:');
    saveEntries(db, [entry('洗い出す', 1, [{ jp: '影響範囲を洗い出します。', vi: 'Liệt kê.' }])]);
    await introduce(db, 1, NOW);
    db.prepare("DELETE FROM cards WHERE type = 'write'").run();
    expect(ensureWriteCards(db, NOW)).toBe(1);
    expect(ensureWriteCards(db, NOW)).toBe(0);
  });

  it('exact / same-reading answers are graded without AI', async () => {
    const db = openDb(':memory:');
    saveEntries(db, [entry('洗い出す', 1, [{ jp: '影響範囲を洗い出します。', vi: 'Liệt kê phạm vi ảnh hưởng.' }])]);
    await introduce(db, 1, NOW);
    const id = (db.prepare("SELECT id FROM cards WHERE type = 'write'").get() as { id: number }).id;
    expect(await checkWriting(db, 'unused', id, '影響範囲を洗い出します')).toMatchObject({ verdict: 'correct', score: 100, exact: true });
    expect(await checkWriting(db, 'unused', id, 'えいきょうはんいをあらいだします。')).toMatchObject({ verdict: 'correct', exact: true });
    await expect(checkWriting(db, 'unused', id, '  ')).rejects.toThrow();
    expect(normalizeJp('Ａ　B。')).toBe('AB');
  });
});

describe('mining', () => {
  it('splits sentences and finds learnable words with bank status', async () => {
    expect(splitSentences('確認しました。修正します！\n明日リリース')).toEqual(['確認しました。', '修正します！', '明日リリース']);
    const db = openDb(':memory:');
    saveEntries(db, [entry('修正', 1)]);
    const r = await mine(db, '影響範囲を洗い出してから、修正方針を決めましょう。サーバーが落ちました。');
    const bases = r.words.map((w) => w.base);
    expect(bases).toEqual(expect.arrayContaining(['影響', '範囲', '修正', '方針', 'サーバー']));
    expect(bases).not.toContain('を');
    expect(r.words.find((w) => w.base === '修正')?.status).toBe('queued');
    expect(r.words[0].status).toBe('unknown'); // unknown words first
    expect(addMined(db, [{ base: '方針', reading: 'ほうしん', sentence: r.sentences[0] }])).toBe(1);
    const n = db.prepare("SELECT id, reading FROM notes WHERE word = '方針'").get() as { id: number; reading: string };
    expect(n.reading).toBe('ほうしん');
    expect(db.prepare('SELECT jp FROM sentences WHERE note_id = ?').get(n.id)).toEqual({ jp: r.sentences[0] });
  });
});

describe('import any file', () => {
  it('csv parser: quotes, embedded newline, tsv', () => {
    expect(parseCsv('a,b\n"x, y","line1\nline2"\n')).toEqual([['a', 'b'], ['x, y', 'line1\nline2']]);
    expect(parseCsv('語彙\t意味\n照合\tđối chiếu')).toEqual([['語彙', '意味'], ['照合', 'đối chiếu']]);
  });
  it('decodes Shift_JIS csv', () => {
    const sjis = Buffer.from([0x8f, 0xc6, 0x8d, 0x87]); // 照合
    expect(decodeText(sjis)).toBe('照合');
    expect(decodeText(Buffer.from('﻿照合', 'utf8'))).toBe('照合');
  });
  it('preview → mapping → commit merges into the bank', async () => {
    const db = openDb(':memory:');
    saveEntries(db, [entry('照合', 1)]);
    const csv = '語彙,意味,例文\n照合（しょうごう）,đối chiếu,"🔹 データを照合します。\n(Đối chiếu dữ liệu.)"\n差分（さぶん）,phần chênh lệch,\n';
    const p = await preview(Buffer.from(csv, 'utf8'), 'my words.csv');
    expect(p.sheets[0].rows).toBe(3);
    expect(() => commit(db, { id: p.id, sheet: p.sheets[0].name, header: true, mapping: { 1: 'meaning_vi' }, tag: 'x' })).toThrow(/Từ/);
    const r = commit(db, { id: p.id, sheet: p.sheets[0].name, header: true, mapping: { 0: 'word', 1: 'meaning_vi', 2: 'examples' }, tag: 'My Words!' });
    expect(r).toMatchObject({ rows: 2, added: 1, merged: 1, sentences: 1, tag: 'my-words-' });
    expect(db.prepare("SELECT reading, tags FROM notes WHERE word = '照合'").get()).toEqual({ reading: 'しょうごう', tags: 'it-core,my-words-' });
    // new words go after the existing queue
    const ranks = db.prepare('SELECT word, rank FROM notes ORDER BY rank').all() as { word: string }[];
    expect(ranks.map((x) => x.word)).toEqual(['照合', '差分']);
    expect(() => commit(db, { id: p.id, sheet: p.sheets[0].name, header: true, mapping: { 0: 'word' }, tag: 'x' })).toThrow(/hết hạn/);
  });
});

describe('compound re-joining', () => {
  it('joins tokens into a bank / dictionary word', async () => {
    const { compounds } = await import('../server/features');
    const db = openDb(':memory:');
    saveEntries(db, [entry('切り戻し', 1), entry('洗い出す', 2)]);
    const t = await compounds(db, '切り戻しを実施し、影響範囲を洗い出してから連絡します。');
    const bases = t.map((x) => x.base);
    expect(bases).toContain('切り戻し');
    expect(bases).toContain('洗い出す');
    expect(bases).not.toContain('戻す');
  });
});

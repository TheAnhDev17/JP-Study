import { describe, expect, it } from 'vitest';
import { openDb } from '../server/db';
import { fillMissing, fixGlossMeanings } from '../server/features';
import { saveEntries } from '../server/importExcel';
import { addNote, getNote, gradeCard, introduce, newNotes, putSettings, stats, unwantNote, wantedList, wantNote } from '../server/study';

const entry = (word: string, rank: number) => ({
  word, reading: null, han_viet: null, meaning_vi: 'nghĩa', meaning_en: null, usage: null, note: null, source: 'it-core', rank, examples: [],
});

describe('Cần học hôm nay', () => {
  it('picked words are learnt today on top of the quota and do not use it up', async () => {
    const db = openDb(':memory:');
    putSettings(db, { newPerDay: 1 });
    saveEntries(db, [entry('照合', 1), entry('洗い出す', 2)]);
    const now = new Date('2026-12-10T03:00:00Z');
    const n = addNote(db, { word: '冗長化', sentence: 'サーバーを冗長化して、障害時のリスクを軽減します。', want: true }, now);
    expect(stats(db, now).newRemaining).toBe(2); // 1 picked + quota 1
    expect(newNotes(db, now).map((x) => x.word)).toEqual(['冗長化', '照合']);
    expect(wantedList(db, now)).toMatchObject([{ word: '冗長化', status: 'new' }]);

    await introduce(db, n.id, now);
    expect(stats(db, now)).toMatchObject({ newRemaining: 1, newToday: 0 });
    expect(wantedList(db, now)).toMatchObject([{ word: '冗長化', status: 'learned' }]);
  });

  it('a learnt word goes back to review today; unpicking removes it from the list', async () => {
    const db = openDb(':memory:');
    saveEntries(db, [entry('照合', 1)]);
    const day1 = new Date('2026-12-10T03:00:00Z');
    await introduce(db, 1, day1);
    const card = db.prepare('SELECT id FROM cards WHERE note_id = 1').get() as { id: number };
    gradeCard(db, card.id, 4, day1); // due days later
    const day2 = new Date('2026-12-11T03:00:00Z');
    expect(stats(db, day2).dueNow).toBe(0);
    wantNote(db, 1, day2);
    expect(stats(db, day2).dueNow).toBe(1);
    expect(stats(db, day2).dueRepeat).toBe(0); // graded Easy: not in a learning step
    expect(wantedList(db, day2)).toMatchObject([{ word: '照合', status: 'review', due: 1 }]);
    // next day, an already-learnt pick drops off the list
    expect(wantedList(db, new Date('2026-12-12T03:00:00Z'))).toEqual([]);
    unwantNote(db, 1);
    expect(wantedList(db, day2)).toEqual([]);
  });

  it('an unlearnt pick carries over to the next days until learnt', () => {
    const db = openDb(':memory:');
    const now = new Date('2026-12-10T03:00:00Z');
    addNote(db, { word: '軽減', want: true }, now);
    addNote(db, { word: '障害' }, now); // plain add (mining): not on the list
    expect(wantedList(db, new Date('2026-12-13T03:00:00Z')).map((x) => x.word)).toEqual(['軽減']);
  });
});

describe('nghĩa tiếng Việt cho từ tự thêm', () => {
  it('a JMdict gloss saved as the Vietnamese meaning is moved, then filled in the background', async () => {
    const db = openDb(':memory:');
    db.prepare('INSERT INTO dict (word, reading, gloss) VALUES (?, ?, ?)').run('基づく', 'もとづく', 'to be based (on)');
    const a = addNote(db, { word: '基づく', reading: 'もとづい', meaning_vi: 'to be based (on)', want: true });
    const b = addNote(db, { word: '致命的', meaning_vi: 'chí mạng', want: true });
    expect(fixGlossMeanings(db)).toBe(1);
    expect(getNote(db, a.id)).toMatchObject({ reading: 'もとづく', meaning_vi: null, meaning_en: 'to be based (on)' });
    expect(getNote(db, b.id)!.meaning_vi).toBe('chí mạng');
    expect(wantedList(db).map((x) => x.vi)).toEqual([false, true]);

    const asked: number[] = [];
    const fill = async (id: number) => {
      asked.push(id);
      throw new Error('offline');
    };
    await fillMissing(db, '', fill);
    await fillMissing(db, '', fill); // failed a moment ago → not asked again yet
    expect(asked).toEqual([a.id]);
  });
});

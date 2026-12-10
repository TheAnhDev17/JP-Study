import { describe, expect, it } from 'vitest';
import { openDb } from '../server/db';
import { saveEntries } from '../server/importExcel';
import { findSpan, furigana, tokenize } from '../server/nlp';
import { cleanReading, parseExamples, parseHeadword } from '../server/parse';
import { addNote, gradeCard, introduce, nextCard, stats, studyDay } from '../server/study';

describe('parseHeadword', () => {
  it('keycap + word + reading + meaning', () => {
    expect(parseHeadword('1️⃣ 洗い出す（あらいだす）- Liệt kê, làm rõ')).toEqual({
      word: '洗い出す',
      reading: 'あらいだす',
      meaning_en: null,
      meaning_vi: 'Liệt kê, làm rõ',
    });
  });
  it('english in parentheses is not a reading', () => {
    expect(parseHeadword('3. フォールバック（Fallback）')).toMatchObject({ word: 'フォールバック', reading: null, meaning_en: 'Fallback' });
  });
  it('slash reading; partial reading dropped', () => {
    expect(parseHeadword('撤収  /てっしゅう/')).toMatchObject({ word: '撤収', reading: 'てっしゅう' });
    expect(parseHeadword('赤字補填 /～ほてん/')).toMatchObject({ word: '赤字補填', reading: null });
  });
  it('plain latin term with slash stays whole', () => {
    expect(parseHeadword('5️⃣ CI/CD ')).toMatchObject({ word: 'CI/CD', reading: null });
  });
  it('empty → null', () => expect(parseHeadword('  ')).toBeNull());
});

describe('parseExamples', () => {
  it('bullet blocks with translation', () => {
    const cell = '🔹 影響範囲を洗い出してから、修正方針を決めましょう。\n(Sau khi liệt kê phạm vi ảnh hưởng.)\n\n🔹 逆算してスケジュールを組み直します。\n(Tôi sẽ tính ngược.).';
    expect(parseExamples(cell)).toEqual([
      { jp: '影響範囲を洗い出してから、修正方針を決めましょう。', vi: 'Sau khi liệt kê phạm vi ảnh hưởng.' },
      { jp: '逆算してスケジュールを組み直します。', vi: 'Tôi sẽ tính ngược.' },
    ]);
  });
  it('dialogue with speaker labels, JP on the next line', () => {
    const cell = '💬 Khách hàng: この機能、仕様通りに動いていますか？\n(Chức năng này có đúng spec không?)\n\n💬 Tuôi:\n現在の挙動は仕様から逸脱しています。\n(Đang sai lệch so với spec.)';
    expect(parseExamples(cell)).toEqual([
      { jp: 'この機能、仕様通りに動いていますか？', vi: 'Chức năng này có đúng spec không?' },
      { jp: '現在の挙動は仕様から逸脱しています。', vi: 'Đang sai lệch so với spec.' },
    ]);
  });
  it('skips vietnamese lines quoting one word', () => {
    expect(parseExamples('Nếu khách nói "引き継ぎ" thì là bàn giao')).toEqual([]);
  });
});

describe('cleanReading', () => {
  it('first kana alternative', () => expect(cleanReading('しゅうやく、まとめ')).toBe('しゅうやく'));
  it('non kana → null', () => expect(cleanReading('shuuyaku')).toBeNull());
});

describe('nlp', () => {
  it('furigana only over kanji', () => {
    expect(furigana('洗い出して', 'あらいだして')).toEqual([{ text: '洗', rt: 'あら' }, { text: 'い' }, { text: '出', rt: 'だ' }, { text: 'して' }]);
    expect(furigana('サーバー', 'さーばー')).toEqual([{ text: 'サーバー' }]);
  });
  it('cloze span: conjugated verb, phrase prefix, none', async () => {
    const s1 = '影響範囲を洗い出してから、修正方針を決めましょう。';
    const sp1 = findSpan(s1, '洗い出す', await tokenize(s1))!;
    expect(s1.slice(sp1.start, sp1.end)).toBe('洗い出し');
    const s2 = '設計と実装の間で整合が取れているか確認してください。';
    const sp2 = findSpan(s2, '整合を取る', await tokenize(s2))!;
    expect(s2.slice(sp2.start, sp2.end)).toBe('整合');
    const s3 = 'サーバーが落ちました。';
    expect(findSpan(s3, '照合', await tokenize(s3))).toBeNull();
  });
});

describe('study flow', () => {
  const entry = (word: string, rank: number, jp?: string) => ({
    word, reading: null, han_viet: null, meaning_vi: `nghĩa ${word}`, meaning_en: null, usage: null, note: null,
    source: 'it-core', rank, examples: jp ? [{ jp, vi: 'dịch' }] : [],
  });

  it('import merges duplicates and fills empty fields', () => {
    const db = openDb(':memory:');
    saveEntries(db, [entry('照合', 1)]);
    const r = saveEntries(db, [{ ...entry('照合', 2), source: 'bjt', reading: 'しょうごう' }]);
    expect(r).toMatchObject({ added: 0, merged: 1 });
    expect(db.prepare('SELECT reading, tags FROM notes').get()).toEqual({ reading: 'しょうごう', tags: 'it-core,bjt' });
  });

  it('new words → cards → grading moves the card into the future', async () => {
    const db = openDb(':memory:');
    saveEntries(db, [entry('洗い出す', 1, '影響範囲を洗い出してから決めます。'), entry('照合', 2)]);
    const now = new Date('2026-12-10T03:00:00Z');
    expect(stats(db, now).newRemaining).toBe(2);
    expect(await introduce(db, 1, now)).toEqual({ cards: 3 }); // recognize + cloze + write (tomorrow)
    expect(await introduce(db, 2, now)).toEqual({ cards: 1 }); // no sentence → recognize only
    expect(stats(db, now)).toMatchObject({ newToday: 2, newRemaining: 0, dueToday: 3 });

    const c = (await nextCard(db, null, now))!;
    expect(c.type).toBe('recognize');
    expect(c.previews[1]).toBe('1 phút');
    const g = gradeCard(db, c.id, 4, now);
    expect(new Date(g.due).getTime()).toBeGreaterThan(now.getTime() + 86_400_000);
    // the next card avoids the same note when possible
    const c2 = (await nextCard(db, c.note.id, now))!;
    expect(c2.note.id).not.toBe(c.note.id);
    expect(stats(db, now).reviewsToday).toBe(1);
    expect(() => gradeCard(db, c.id, 7, now)).toThrow();
  });

  it('cloze card carries the span', async () => {
    const db = openDb(':memory:');
    saveEntries(db, [entry('洗い出す', 1, '影響範囲を洗い出してから決めます。')]);
    const now = new Date('2026-12-10T03:00:00Z');
    await introduce(db, 1, now);
    const recognize = (await nextCard(db, null, now))!;
    gradeCard(db, recognize.id, 4, now);
    const cloze = (await nextCard(db, null, new Date(now.getTime() + 5000)))!;
    expect(cloze.type).toBe('cloze');
    expect(cloze.cloze!.jp.slice(cloze.cloze!.span.start, cloze.cloze!.span.end)).toBe('洗い出し');
  });

  it('added word goes to the front of the new queue', () => {
    const db = openDb(':memory:');
    saveEntries(db, [entry('照合', 1), entry('差分', 2)]);
    const n = addNote(db, { word: '巻き取る', meaning_vi: 'tiếp nhận', sentence: 'この作業は私が巻き取ります。' });
    const first = db.prepare('SELECT id FROM notes WHERE introduced_at IS NULL ORDER BY rank LIMIT 1').get() as { id: number };
    expect(first.id).toBe(n.id);
    expect(() => addNote(db, { word: ' ' })).toThrow();
  });

  it('study day rolls over at dayStartHour', () => {
    const d = studyDay(new Date(2026, 11, 10, 2, 0), 4);
    expect(d.start.getDate()).toBe(9);
    expect(d.start.getHours()).toBe(4);
  });
});

describe('reading fixes', () => {
  it('間 after の / adjective reads あいだ; compounds untouched', async () => {
    const r = async (s: string) => (await tokenize(s)).map((t) => t.reading).join('');
    expect(await r('設計と実装の間で')).toBe('せっけいとじっそうのあいだで');
    expect(await r('長い間')).toBe('ながいあいだ');
    expect(await r('この間は')).toBe('このあいだは');
    expect(await r('間に合う')).toBe('まにあう');
    expect(await r('担当者間で')).toBe('たんとうしゃかんで');
  });
});
